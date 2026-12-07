import { z } from 'zod';

/** Spec mục "Data model của app" (projects, datasources), "API chính". */

const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang');

export const CreateProject = z.object({
  name: z.string().trim().min(1).max(200),
  slug: Slug,
  /** Chỉ được route tới model chạy nội bộ. */
  localOnly: z.boolean().default(false),
  monthlyBudgetUsd: z.number().positive().nullable().default(null),
});
export type CreateProject = z.infer<typeof CreateProject>;

export const UpdateProject = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  localOnly: z.boolean().optional(),
  monthlyBudgetUsd: z.number().positive().nullable().optional(),
});
export type UpdateProject = z.infer<typeof UpdateProject>;

export const ProjectView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  localOnly: z.boolean(),
  monthlyBudgetUsd: z.number().nullable(),
  hasDatasource: z.boolean(),
  /** Thời điểm bản clone đồng bộ gần nhất: "Dữ liệu tính đến …". null = chưa biết. */
  dataAsOf: z.string().datetime().nullable(),
});
export type ProjectView = z.infer<typeof ProjectView>;

/** Tên host hoặc IP; không chứa scheme, đường dẫn hay ký tự lạ. */
const Host = z
  .string()
  .trim()
  .min(1)
  .max(253)
  .regex(/^[A-Za-z0-9.-]+$/, 'Host chỉ gồm chữ, số, dấu chấm và gạch ngang (không có http://)');

const Identifier = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_$-]+$/, 'Chỉ gồm chữ, số, _, $ và -');

export const CreateDatasource = z.object({
  projectId: z.string().uuid(),
  host: Host,
  port: z.number().int().min(1).max(65535).default(3306),
  database: Identifier,
  username: Identifier,
  password: z.string().min(1).max(200),
});
export type CreateDatasource = z.infer<typeof CreateDatasource>;

export const UpdateDatasource = z.object({
  host: Host.optional(),
  port: z.number().int().min(1).max(65535).optional(),
  database: Identifier.optional(),
  username: Identifier.optional(),
  /** Bỏ trống nghĩa là giữ mật khẩu cũ. */
  password: z.string().min(1).max(200).optional(),
  /** Ghi nhận thời điểm bản clone vừa được đồng bộ. null = xoá mốc. */
  lastSyncedAt: z.string().datetime().nullable().optional(),
});
export type UpdateDatasource = z.infer<typeof UpdateDatasource>;

/** Dạng trả về FE: không bao giờ chứa mật khẩu hay bản mã của nó. */
export const DatasourceView = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  dialect: z.literal('mysql'),
  host: z.string(),
  port: z.number().int(),
  database: z.string(),
  username: z.string(),
  lastSyncedAt: z.string().datetime().nullable(),
});
export type DatasourceView = z.infer<typeof DatasourceView>;

/** GET /projects/:id/semantic — spec mục "Semantic layer", "API chính". */
export const SemanticStatus = z.object({
  projectSlug: z.string(),
  /** Phiên bản đang dùng; null = chưa nạp lần nào. */
  version: z.number().int().nullable(),
  yamlHash: z.string().nullable(),
  loadedAt: z.string().datetime().nullable(),
  /** Hash của file semantic/<slug>.yaml hiện trên đĩa; null = không có file. */
  fileHash: z.string().nullable(),
  /** File trên đĩa trùng phiên bản đang dùng. false = cần reload sau khi merge PR semantic. */
  inSync: z.boolean(),
  metrics: z.number().int(),
  tables: z.number().int(),
});
export type SemanticStatus = z.infer<typeof SemanticStatus>;

export const SemanticReloadResult = z.object({
  version: z.number().int(),
  yamlHash: z.string(),
  /** false = nội dung không đổi, giữ phiên bản cũ. */
  changed: z.boolean(),
});
export type SemanticReloadResult = z.infer<typeof SemanticReloadResult>;
