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

/** Dạng trả về FE. Giá là number (Prisma Decimal được chuyển ở API). */
export const AiModelView = z.object({
  id: z.string().uuid(),
  providerId: z.string().uuid(),
  modelId: z.string(),
  tier: ModelTier,
  costInPer1m: z.number(),
  costOutPer1m: z.number(),
  contextWindow: z.number().int(),
  supportsStructuredOutput: z.boolean(),
  enabled: z.boolean(),
});
export type AiModelView = z.infer<typeof AiModelView>;

export const TaskName = z.enum([
  'intent',
  'sql_generate',
  'sql_repair',
  'plan_deep',
  'chart_pick',
  'summarize',
]);
export type TaskName = z.infer<typeof TaskName>;

/** Tier mặc định theo task — spec mục "AI provider, model và model routing", Lớp 3. */
export const TASK_DEFAULT_TIER: Record<TaskName, ModelTier> = {
  intent: 'fast',
  sql_generate: 'strong',
  sql_repair: 'strong',
  plan_deep: 'strong',
  chart_pick: 'fast',
  summarize: 'fast',
};

export const TaskRouting = z.object({
  task: TaskName,
  /** null = mặc định cho mọi dự án. */
  projectId: z.string().uuid().nullable(),
  primaryModelId: z.string().uuid(),
  fallbackModelIds: z.array(z.string().uuid()).default([]),
});
export type TaskRouting = z.infer<typeof TaskRouting>;

/** POST /admin/task-routing/apply-defaults — routing mặc định theo tier gợi ý và giá. */
export const ApplyDefaultRouting = z.object({
  /** false: chỉ điền task chưa cấu hình. true: ghi đè cả task đã cấu hình. */
  overwrite: z.boolean().default(false),
});
export type ApplyDefaultRouting = z.infer<typeof ApplyDefaultRouting>;

export const ApplyDefaultRoutingResult = z.object({
  applied: z.array(TaskRouting),
  skipped: z.array(z.object({ task: TaskName, reason: z.string() })),
  warnings: z.array(z.string()),
});
export type ApplyDefaultRoutingResult = z.infer<typeof ApplyDefaultRoutingResult>;

export const ConnectionTestResult = z.object({
  ok: z.boolean(),
  latencyMs: z.number().int().nonnegative(),
  /** Thông báo lỗi đã lọc, không chứa key hay mật khẩu. */
  error: z.string().optional(),
  /** Kết nối được nhưng có điểm cần sửa, ví dụ user DB có quyền ghi. */
  warnings: z.array(z.string()).default([]),
});
export type ConnectionTestResult = z.infer<typeof ConnectionTestResult>;
