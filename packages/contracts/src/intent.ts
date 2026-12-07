import { z } from 'zod';

/** Khoảng thời gian tương đối, ví dụ "30 ngày gần nhất". Không dùng ngày cố định. */
export const RelativeTimeRange = z.object({
  unit: z.enum(['day', 'week', 'month', 'quarter', 'year']),
  last: z.number().int().positive(),
  includeCurrent: z.boolean().default(true),
});
export type RelativeTimeRange = z.infer<typeof RelativeTimeRange>;

export const IntentFilter = z.object({
  field: z.string(),
  op: z.enum(['=', '!=', 'in', 'not_in']),
  values: z.array(z.union([z.string(), z.number(), z.boolean()])).min(1),
});
export type IntentFilter = z.infer<typeof IntentFilter>;

/** Đầu ra của intent router (model fast). */
export const Intent = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('metric'),
    metric: z.string(),
    dimension: z.string().optional(),
    filters: z.array(IntentFilter).default([]),
    timeRange: RelativeTimeRange.optional(),
  }),
  z.object({
    type: z.literal('free_sql'),
    timeRange: RelativeTimeRange.optional(),
  }),
  z.object({
    type: z.literal('clarify'),
    questionToUser: z.string(),
    /** 2–3 lựa chọn bấm nhanh. */
    options: z.array(z.string()).min(2).max(3),
  }),
  z.object({
    type: z.literal('out_of_scope'),
    reason: z.string(),
  }),
]);
export type Intent = z.infer<typeof Intent>;
