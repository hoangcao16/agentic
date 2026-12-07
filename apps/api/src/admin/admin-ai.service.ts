import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AiModelView,
  ApplyDefaultRoutingResult,
  AiProviderView,
  ConnectionTestResult,
  CreateAiProvider,
  TaskName,
  TaskRouting,
  UpdateAiProvider,
  UpsertAiModel,
} from '@arp/contracts';
import type { AiModel, AiProvider } from '@prisma/client';
import { keyHint } from '../common/crypto/secret-box';
import { SecretBoxService } from '../common/crypto/secret-box.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiSdkModelCaller } from '../ai/ai-sdk';
import { planDefaultRouting } from '../ai/default-routing';
import { safeErrorMessage } from '../ai/model-router';

const TEST_TIMEOUT_MS = 10_000;

/** Trang Settings (chỉ admin): provider, model, routing theo task. Mọi thay đổi ghi audit log. */
@Injectable()
export class AdminAiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
    private readonly caller: AiSdkModelCaller,
  ) {}

  // ── Provider ──

  async listProviders(): Promise<AiProviderView[]> {
    const rows = await this.prisma.aiProvider.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map(toProviderView);
  }

  async createProvider(actorId: string, input: CreateAiProvider): Promise<AiProviderView> {
    const row = await this.prisma.aiProvider.create({
      data: {
        name: input.name,
        type: input.type,
        baseUrl: input.baseUrl ?? null,
        encryptedKey: this.secrets.encrypt(input.apiKey),
        keyHint: keyHint(input.apiKey),
        isLocal: input.isLocal,
      },
    });
    await this.audit(actorId, 'ai_provider.create', { id: row.id, type: row.type, name: row.name });
    return toProviderView(row);
  }

  async updateProvider(actorId: string, id: string, input: UpdateAiProvider): Promise<AiProviderView> {
    await this.mustFindProvider(id);
    const row = await this.prisma.aiProvider.update({
      where: { id },
      data: {
        name: input.name,
        baseUrl: input.baseUrl,
        enabled: input.enabled,
        ...(input.apiKey
          ? { encryptedKey: this.secrets.encrypt(input.apiKey), keyHint: keyHint(input.apiKey) }
          : {}),
      },
    });
    await this.audit(actorId, 'ai_provider.update', {
      id,
      fields: Object.keys(input).filter((k) => k !== 'apiKey'),
      keyRotated: !!input.apiKey,
    });
    return toProviderView(row);
  }

  async deleteProvider(actorId: string, id: string): Promise<void> {
    await this.mustFindProvider(id);
    await this.prisma.aiProvider.delete({ where: { id } });
    await this.audit(actorId, 'ai_provider.delete', { id });
  }

  /** Gọi một request nhỏ tới model đầu tiên của provider (hoặc modelId chỉ định). */
  async testProvider(id: string, modelId?: string): Promise<ConnectionTestResult> {
    const provider = await this.mustFindProvider(id);
    const model = await this.prisma.aiModel.findFirst({
      where: { providerId: id, ...(modelId ? { modelId } : {}) },
    });
    if (!model) throw new BadRequestException('Thêm ít nhất một model cho provider này trước khi test');

    const started = Date.now();
    try {
      await this.caller.ping(
        {
          id: model.id,
          modelId: model.modelId,
          providerId: provider.id,
          providerType: provider.type,
          isLocal: provider.isLocal,
          costInPer1m: 0,
          costOutPer1m: 0,
        },
        AbortSignal.timeout(TEST_TIMEOUT_MS),
      );
      return { ok: true, latencyMs: Date.now() - started, warnings: [] };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - started, error: safeErrorMessage(err), warnings: [] };
    }
  }

  // ── Model ──

  async listModels(): Promise<AiModelView[]> {
    const rows = await this.prisma.aiModel.findMany({ orderBy: [{ providerId: 'asc' }, { modelId: 'asc' }] });
    return rows.map(toModelView);
  }

  async upsertModel(actorId: string, input: UpsertAiModel): Promise<AiModelView> {
    await this.mustFindProvider(input.providerId);
    const row = await this.prisma.aiModel.upsert({
      where: { providerId_modelId: { providerId: input.providerId, modelId: input.modelId } },
      create: input,
      update: input,
    });
    await this.audit(actorId, 'ai_model.upsert', { id: row.id, modelId: row.modelId, tier: row.tier });
    return toModelView(row);
  }

  async deleteModel(actorId: string, id: string): Promise<void> {
    const inUse = await this.prisma.taskRouting.count({
      where: { OR: [{ primaryModelId: id }, { fallbackModelIds: { has: id } }] },
    });
    if (inUse > 0) throw new BadRequestException('Model đang được dùng trong routing, gỡ khỏi routing trước');
    await this.prisma.aiModel.delete({ where: { id } });
    await this.audit(actorId, 'ai_model.delete', { id });
  }

  // ── Routing ──

  async listRouting(): Promise<TaskRouting[]> {
    const rows = await this.prisma.taskRouting.findMany({ orderBy: [{ task: 'asc' }] });
    return rows.map((r) => ({
      task: r.task as TaskName,
      projectId: r.projectId,
      primaryModelId: r.primaryModelId,
      fallbackModelIds: r.fallbackModelIds,
    }));
  }

  async putRouting(actorId: string, input: TaskRouting): Promise<TaskRouting> {
    const ids = [input.primaryModelId, ...input.fallbackModelIds];
    const found = await this.prisma.aiModel.count({ where: { id: { in: ids } } });
    if (found !== new Set(ids).size) throw new BadRequestException('Có model không tồn tại trong routing');

    const existing = await this.prisma.taskRouting.findFirst({
      where: { task: input.task, projectId: input.projectId },
    });
    const data = {
      task: input.task,
      projectId: input.projectId,
      primaryModelId: input.primaryModelId,
      fallbackModelIds: input.fallbackModelIds,
    };
    if (existing) await this.prisma.taskRouting.update({ where: { id: existing.id }, data });
    else await this.prisma.taskRouting.create({ data });
    await this.audit(actorId, 'task_routing.put', data);
    return input;
  }

  /** Điền routing mặc định cho 6 task (spec Lớp 3). Mặc định không đụng task đã cấu hình. */
  async applyDefaultRouting(actorId: string, overwrite: boolean): Promise<ApplyDefaultRoutingResult> {
    const models = (await this.prisma.aiModel.findMany()).map(toModelView);
    const existing = await this.prisma.taskRouting.findMany({ where: { projectId: null }, select: { task: true } });
    const plan = planDefaultRouting(
      models,
      existing.map((r) => r.task),
      { overwrite },
    );
    await this.prisma.$transaction(async (tx) => {
      for (const r of plan.routings) {
        const data = {
          task: r.task,
          projectId: null,
          primaryModelId: r.primaryModelId,
          fallbackModelIds: r.fallbackModelIds,
        };
        const found = await tx.taskRouting.findFirst({ where: { task: r.task, projectId: null } });
        if (found) await tx.taskRouting.update({ where: { id: found.id }, data });
        else await tx.taskRouting.create({ data });
      }
    });
    await this.audit(actorId, 'task_routing.apply_defaults', {
      overwrite,
      applied: plan.routings.map((r) => r.task),
      skipped: plan.skipped.map((s) => s.task),
    });
    return { applied: plan.routings, skipped: plan.skipped, warnings: plan.warnings };
  }

  // ── helpers ──

  private async mustFindProvider(id: string): Promise<AiProvider> {
    const p = await this.prisma.aiProvider.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Không tìm thấy provider');
    return p;
  }

  private async audit(actorId: string, action: string, payload: object): Promise<void> {
    await this.prisma.auditLog.create({ data: { actorId, action, payload } });
  }
}

/** Không bao giờ trả encryptedKey về FE. */
export function toProviderView(p: AiProvider): AiProviderView {
  return {
    id: p.id,
    name: p.name,
    type: p.type,
    baseUrl: p.baseUrl,
    keyHint: p.keyHint,
    isLocal: p.isLocal,
    enabled: p.enabled,
  };
}

/** Prisma Decimal → number: JSON của Decimal là chuỗi, FE cần số. */
export function toModelView(m: AiModel): AiModelView {
  return {
    id: m.id,
    providerId: m.providerId,
    modelId: m.modelId,
    tier: m.tier,
    costInPer1m: m.costInPer1m.toNumber(),
    costOutPer1m: m.costOutPer1m.toNumber(),
    contextWindow: m.contextWindow,
    supportsStructuredOutput: m.supportsStructuredOutput,
    enabled: m.enabled,
  };
}
