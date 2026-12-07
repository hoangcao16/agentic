import { Intent, type RelativeTimeRange, type SqlPlan } from '@arp/contracts';
import type { RouteRequest, RouteResult } from '../../ai/model-router';
import type { ActiveSemantic } from '../../semantic/semantic-store';
import { compileMetric, MetricCompileError } from '../metric-compiler';
import { buildIntentPrompt } from './intent-prompt';

/**
 * Intent router — spec mục "Query engine / 1. Intent router" (model `fast`). CHECKLIST mục 1.E.
 *
 * Output của model không được tin hoàn toàn: intent "metric" được kiểm tra lại bằng compileMetric.
 * - metric/dimension/filter không khớp semantic → chuyển sang free_sql (SQL generator xử lý, có guard)
 * - filter trên cột PII → out_of_scope (không chuyển hướng để tìm đường khác tới dữ liệu cá nhân)
 */

export interface SemanticSource {
  getActive(projectId: string): Promise<ActiveSemantic>;
}

/** Phần ModelRouter mà intent router cần (dễ thay bằng bản giả khi test). */
export interface IntentModel {
  generate(req: RouteRequest<typeof Intent>): Promise<RouteResult<Intent>>;
}

export interface RouteQuestionInput {
  projectId: string;
  question: string;
  questionId?: string | null;
  /** Cờ local_only của dự án: chỉ dùng model nội bộ. */
  localOnly: boolean;
}

export interface RoutingUsage {
  model: string;
  tokens: number;
  costUsd: number;
  latencyMs: number;
}

interface Common {
  semantic: { version: number; yamlHash: string };
  usage: RoutingUsage;
}

export type RoutedQuestion = Common &
  (
    | { kind: 'metric'; intent: Extract<Intent, { type: 'metric' }>; plan: SqlPlan }
    | {
        kind: 'free_sql';
        timeRange?: RelativeTimeRange;
        /** Có khi model chọn metric nhưng không khớp semantic. Ghi lại để cải thiện semantic/prompt. */
        downgradedFrom?: string;
      }
    | { kind: 'clarify'; questionToUser: string; options: string[] }
    | { kind: 'out_of_scope'; reason: string }
  );

export class IntentRouter {
  constructor(
    private readonly semantics: SemanticSource,
    private readonly model: IntentModel,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async route(input: RouteQuestionInput): Promise<RoutedQuestion> {
    const active = await this.semantics.getActive(input.projectId);
    const { system, prompt } = buildIntentPrompt({
      semantic: active.semantic,
      question: input.question,
      now: this.now(),
    });

    const res = await this.model.generate({
      task: 'intent',
      projectId: input.projectId,
      questionId: input.questionId ?? null,
      localOnly: input.localOnly,
      schema: Intent,
      system,
      prompt,
    });

    const common: Common = {
      semantic: { version: active.version, yamlHash: active.yamlHash },
      usage: {
        model: res.model.modelId,
        tokens: res.tokensIn + res.tokensOut,
        costUsd: res.costUsd,
        latencyMs: res.latencyMs,
      },
    };
    const intent = res.object;

    switch (intent.type) {
      case 'metric':
        return this.fromMetric(intent, active, common);
      case 'free_sql':
        return { ...common, kind: 'free_sql', timeRange: intent.timeRange };
      case 'clarify':
        return { ...common, kind: 'clarify', questionToUser: intent.questionToUser, options: intent.options };
      case 'out_of_scope':
        return { ...common, kind: 'out_of_scope', reason: intent.reason };
    }
  }

  private fromMetric(
    intent: Extract<Intent, { type: 'metric' }>,
    active: ActiveSemantic,
    common: Common,
  ): RoutedQuestion {
    const piiFilter = (intent.filters ?? []).find((f) => this.isPii(active, intent.metric, f.field));
    if (piiFilter) {
      return {
        ...common,
        kind: 'out_of_scope',
        reason: `Không thể lọc theo thông tin cá nhân (${piiFilter.field})`,
      };
    }
    try {
      const plan = compileMetric(active.semantic, {
        metric: intent.metric,
        dimension: intent.dimension,
        filters: intent.filters,
        timeRange: intent.timeRange,
      });
      return { ...common, kind: 'metric', intent, plan };
    } catch (err) {
      if (!(err instanceof MetricCompileError)) throw err;
      return {
        ...common,
        kind: 'free_sql',
        timeRange: intent.timeRange,
        downgradedFrom: `metric ${intent.metric}: ${err.message}`,
      };
    }
  }

  private isPii(active: ActiveSemantic, metricName: string, field: string): boolean {
    const metric = active.semantic.metrics[metricName];
    const tables = metric ? [metric.base_table] : Object.keys(active.semantic.tables);
    return tables.some((t) => active.semantic.tables[t]?.columns[field]?.pii === true);
  }
}
