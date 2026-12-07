import type { TaskName } from '@arp/contracts';
import type { ZodTypeAny, z } from 'zod';

export interface ResolvedModel {
  /** id trong bảng ai_models. */
  id: string;
  /** Tên model của provider, ví dụ "claude-sonnet-4-5". */
  modelId: string;
  providerId: string;
  providerType: 'anthropic' | 'openai' | 'google' | 'openai_compatible';
  isLocal: boolean;
  costInPer1m: number;
  costOutPer1m: number;
}

/** Trả danh sách model cho một task: model chính trước, rồi các model dự phòng theo thứ tự. */
export interface RoutingSource {
  candidates(task: TaskName, projectId: string | null): Promise<ResolvedModel[]>;
}

export interface ModelCallRequest<S extends ZodTypeAny> {
  schema: S;
  system: string;
  prompt: string;
  abortSignal: AbortSignal;
}

export interface ModelCallResult<T> {
  object: T;
  tokensIn: number;
  tokensOut: number;
}

/** Gọi một model cụ thể. Bản thật dùng Vercel AI SDK; test dùng bản giả. */
export interface ModelCaller {
  generateObject<S extends ZodTypeAny>(
    model: ResolvedModel,
    req: ModelCallRequest<S>,
  ): Promise<ModelCallResult<z.infer<S>>>;
}

export interface UsageRecord {
  task: TaskName;
  projectId: string | null;
  questionId: string | null;
  modelId: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
  ok: boolean;
  error?: string;
}

export interface UsageSink {
  record(usage: UsageRecord): Promise<void>;
}

export interface RouteRequest<S extends ZodTypeAny> {
  task: TaskName;
  projectId: string | null;
  questionId?: string | null;
  /** Dự án local_only: chỉ được dùng model chạy nội bộ. */
  localOnly?: boolean;
  schema: S;
  system: string;
  prompt: string;
}

export interface RouteResult<T> {
  object: T;
  model: ResolvedModel;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
  /** Số model đã thử trước khi thành công (0 = model chính chạy được ngay). */
  fallbacksUsed: number;
}

export class NoModelAvailableError extends Error {
  constructor(task: TaskName, reason: string) {
    super(`Không có model khả dụng cho task ${task}: ${reason}`);
    this.name = 'NoModelAvailableError';
  }
}

export class AllModelsFailedError extends Error {
  constructor(
    task: TaskName,
    public readonly attempts: { modelId: string; error: string }[],
  ) {
    super(`Mọi model của task ${task} đều lỗi`);
    this.name = 'AllModelsFailedError';
  }
}

/**
 * Lỗi nào thì chuyển sang model dự phòng: 429, 5xx, timeout, lỗi mạng (spec mục "Quy tắc tự chuyển").
 * Lỗi khác (sai schema, 400, 401) dừng ngay vì đổi model không giải quyết được.
 */
export function isRetryable(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return true;
  const status = (err as { statusCode?: unknown }).statusCode;
  if (typeof status === 'number') return status === 429 || status >= 500;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(code);
}

/** Lọc thông báo lỗi trước khi ghi log: không để lọt chuỗi giống API key. */
export function safeErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return msg.replace(/(sk-|AIza)[A-Za-z0-9_\-]{6,}/g, '$1***').slice(0, 500);
}

export interface ModelRouterOptions {
  timeoutMs: number;
  now?: () => number;
}

/** Mọi lời gọi LLM đi qua đây: chọn model theo task, fallback, ghi llm_usage. */
export class ModelRouter {
  private readonly now: () => number;

  constructor(
    private readonly routing: RoutingSource,
    private readonly caller: ModelCaller,
    private readonly usage: UsageSink,
    private readonly options: ModelRouterOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  async generate<S extends ZodTypeAny>(req: RouteRequest<S>): Promise<RouteResult<z.infer<S>>> {
    let candidates = await this.routing.candidates(req.task, req.projectId);
    if (candidates.length === 0) throw new NoModelAvailableError(req.task, 'chưa cấu hình routing');
    if (req.localOnly) {
      candidates = candidates.filter((m) => m.isLocal);
      if (candidates.length === 0) {
        throw new NoModelAvailableError(req.task, 'dự án local_only nhưng routing không có model nội bộ');
      }
    }

    const attempts: { modelId: string; error: string }[] = [];
    for (const [index, model] of candidates.entries()) {
      const started = this.now();
      try {
        const result = await this.caller.generateObject(model, {
          schema: req.schema,
          system: req.system,
          prompt: req.prompt,
          abortSignal: AbortSignal.timeout(this.options.timeoutMs),
        });
        const latencyMs = this.now() - started;
        const costUsd = cost(model, result.tokensIn, result.tokensOut);
        await this.usage.record({
          task: req.task,
          projectId: req.projectId,
          questionId: req.questionId ?? null,
          modelId: model.id,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          costUsd,
          latencyMs,
          ok: true,
        });
        return {
          object: result.object,
          model,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          costUsd,
          latencyMs,
          fallbacksUsed: index,
        };
      } catch (err) {
        const error = safeErrorMessage(err);
        attempts.push({ modelId: model.modelId, error });
        await this.usage.record({
          task: req.task,
          projectId: req.projectId,
          questionId: req.questionId ?? null,
          modelId: model.id,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: 0,
          latencyMs: this.now() - started,
          ok: false,
          error,
        });
        if (!isRetryable(err)) throw err;
      }
    }
    throw new AllModelsFailedError(req.task, attempts);
  }
}

function cost(model: ResolvedModel, tokensIn: number, tokensOut: number): number {
  return (tokensIn * model.costInPer1m + tokensOut * model.costOutPer1m) / 1_000_000;
}
