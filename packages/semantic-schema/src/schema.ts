import { z } from 'zod';

const Identifier = z.string().regex(/^[a-z_][a-z0-9_]*$/, 'Chỉ dùng chữ thường, số và _');

/** Vai trò của cột, dùng cho rule chọn biểu đồ. */
export const ColumnRole = z.enum(['time', 'category', 'geo', 'measure', 'target', 'id']);

export const ColumnDef = z.object({
  type: z.enum([
    'uuid',
    'text',
    'smallint',
    'int',
    'bigint',
    'numeric',
    'boolean',
    'date',
    'datetime',
  ]),
  description: z.string().optional(),
  /** Cột nhạy cảm: guard chỉ cho phép COUNT hoặc IS NULL. Mặc định bị chặn. */
  pii: z.boolean().default(false),
  role: ColumnRole.optional(),
  unit: z.string().optional(),
  enum: z.union([z.array(z.string()), z.record(z.string(), z.string())]).optional(),
});
export type ColumnDef = z.infer<typeof ColumnDef>;

export const TableDef = z.object({
  description: z.string(),
  time_column: Identifier.optional(),
  columns: z.record(Identifier, ColumnDef),
});
export type TableDef = z.infer<typeof TableDef>;

/** Ví dụ "transactions.user_id = users.id". */
const JoinDef = z
  .string()
  .regex(
    /^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\s*=\s*[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/,
    'Join phải có dạng bang_a.cot = bang_b.cot',
  );

export const MetricDef = z.object({
  label: z.string(),
  description: z.string().optional(),
  /** Biểu thức tổng hợp, ví dụ COUNT(*) hoặc SUM(amount). */
  measure: z.string().min(1),
  base_table: Identifier,
  /** Điều kiện ghép bằng AND. */
  filters: z.array(z.string()).default([]),
  /** Dạng bang.cot. */
  time_column: z.string().regex(/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/),
  dimensions: z.array(z.string()).default([]),
  unit: z.string().optional(),
});
export type MetricDef = z.infer<typeof MetricDef>;

export const ExampleDef = z.object({
  q: z.string(),
  sql: z.string(),
});

export const SemanticFile = z.object({
  project: z.string().regex(/^[a-z0-9-]+$/),
  dialect: z.literal('mysql'),
  timezone: z.string(),
  /** Tuỳ chọn. Bản demo không dùng. */
  row_filter: z.string().optional(),
  tables: z.record(Identifier, TableDef),
  joins: z.array(JoinDef).default([]),
  metrics: z.record(Identifier, MetricDef).default({}),
  glossary: z.record(z.string(), z.string()).default({}),
  examples: z.array(ExampleDef).default([]),
});
export type SemanticFile = z.infer<typeof SemanticFile>;
