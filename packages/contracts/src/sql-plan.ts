import { z } from 'zod';

export const ExpectedShape = z.object({
  /** Số dòng dự kiến: 1 (KPI), few (≤ 20), many. */
  rows: z.enum(['one', 'few', 'many']),
  timeColumn: z.string().optional(),
  categoryColumns: z.array(z.string()).default([]),
  measureColumns: z.array(z.string()).min(1),
});
export type ExpectedShape = z.infer<typeof ExpectedShape>;

/** Đầu ra của SQL generator (model strong) hoặc của certified metric. */
export const SqlPlan = z.object({
  sql: z.string().min(1),
  /** Giả định hiển thị cho người dùng, ví dụ "30 ngày tính đến hôm nay theo created_at". */
  assumptions: z.array(z.string()),
  tablesUsed: z.array(z.string()).min(1),
  expectedShape: ExpectedShape,
  /** true nếu SQL được ghép từ certified metric. */
  certified: z.boolean().default(false),
  metric: z.string().optional(),
});
export type SqlPlan = z.infer<typeof SqlPlan>;
