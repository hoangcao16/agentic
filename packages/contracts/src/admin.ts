import { z } from 'zod';

export const AiProviderType = z.enum(['anthropic', 'openai', 'google', 'openai_compatible']);
export type AiProviderType = z.infer<typeof AiProviderType>;

export const CreateAiProvider = z
  .object({
    name: z.string().trim().min(1).max(100),
    type: AiProviderType,
    baseUrl: z.string().url().optional(),
    apiKey: z.string().min(8),
    /** Model chạy nội bộ: được phép cho dự án local_only. */
    isLocal: z.boolean().default(false),
  })
  .refine((v) => v.type !== 'openai_compatible' || !!v.baseUrl, {
    message: 'OpenAI-compatible cần baseUrl',
    path: ['baseUrl'],
  });
export type CreateAiProvider = z.infer<typeof CreateAiProvider>;

export const UpdateAiProvider = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  baseUrl: z.string().url().nullable().optional(),
  /** Bỏ trống nghĩa là giữ key cũ. */
  apiKey: z.string().min(8).optional(),
  enabled: z.boolean().optional(),
});
export type UpdateAiProvider = z.infer<typeof UpdateAiProvider>;

/** Dạng trả về FE: không bao giờ chứa key, chỉ keyHint "sk-…abcd". */
export const AiProviderView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: AiProviderType,
  baseUrl: z.string().nullable(),
  keyHint: z.string(),
  isLocal: z.boolean(),
  enabled: z.boolean(),
});
export type AiProviderView = z.infer<typeof AiProviderView>;

export const ModelTier = z.enum(['fast', 'strong']);
export type ModelTier = z.infer<typeof ModelTier>;

export const UpsertAiModel = z.object({
  providerId: z.string().uuid(),
  modelId: z.string().min(1),
  tier: ModelTier,
  costInPer1m: z.number().nonnegative(),
  costOutPer1m: z.number().nonnegative(),
  contextWindow: z.number().int().positive(),
  supportsStructuredOutput: z.boolean().default(true),
  enabled: z.boolean().default(true),
});
export type UpsertAiModel = z.infer<typeof UpsertAiModel>;

export const TaskName = z.enum([
  'intent',
  'sql_generate',
  'sql_repair',
  'plan_deep',
  'chart_pick',
  'summarize',
]);
export type TaskName = z.infer<typeof TaskName>;

export const TaskRouting = z.object({
  task: TaskName,
  /** null = mặc định cho mọi dự án. */
  projectId: z.string().uuid().nullable(),
  primaryModelId: z.string().uuid(),
  fallbackModelIds: z.array(z.string().uuid()).default([]),
});
export type TaskRouting = z.infer<typeof TaskRouting>;

export const ConnectionTestResult = z.object({
  ok: z.boolean(),
  latencyMs: z.number().int().nonnegative(),
  /** Thông báo lỗi đã lọc, không chứa key. */
  error: z.string().optional(),
});
export type ConnectionTestResult = z.infer<typeof ConnectionTestResult>;
