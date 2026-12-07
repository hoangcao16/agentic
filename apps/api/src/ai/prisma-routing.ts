import { Injectable } from '@nestjs/common';
import type { TaskName } from '@arp/contracts';
import { PrismaService } from '../prisma/prisma.service';
import type { ResolvedModel, RoutingSource, UsageRecord, UsageSink } from './model-router';

/** Routing theo dự án nếu có, không thì dùng routing mặc định (project_id = null). */
@Injectable()
export class PrismaRoutingSource implements RoutingSource {
  constructor(private readonly prisma: PrismaService) {}

  async candidates(task: TaskName, projectId: string | null): Promise<ResolvedModel[]> {
    const routing =
      (projectId &&
        (await this.prisma.taskRouting.findFirst({ where: { task, projectId } }))) ||
      (await this.prisma.taskRouting.findFirst({ where: { task, projectId: null } }));
    if (!routing) return [];

    const ids = [routing.primaryModelId, ...routing.fallbackModelIds];
    const rows = await this.prisma.aiModel.findMany({
      where: { id: { in: ids }, enabled: true, provider: { enabled: true } },
      include: { provider: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => {
      const r = byId.get(id);
      if (!r) return [];
      return [
        {
          id: r.id,
          modelId: r.modelId,
          providerId: r.providerId,
          providerType: r.provider.type,
          isLocal: r.provider.isLocal,
          costInPer1m: r.costInPer1m.toNumber(),
          costOutPer1m: r.costOutPer1m.toNumber(),
        },
      ];
    });
  }
}

@Injectable()
export class PrismaUsageSink implements UsageSink {
  constructor(private readonly prisma: PrismaService) {}

  async record(u: UsageRecord): Promise<void> {
    await this.prisma.llmUsage.create({
      data: {
        task: u.task,
        projectId: u.projectId,
        questionId: u.questionId,
        modelId: u.modelId,
        tokensIn: u.tokensIn,
        tokensOut: u.tokensOut,
        costUsd: u.costUsd,
        latencyMs: u.latencyMs,
        ok: u.ok,
        error: u.error ?? null,
      },
    });
  }
}
