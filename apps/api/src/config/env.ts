import { z } from 'zod';

const Env = z.object({
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  WEB_ORIGIN: z.string().url(),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  MASTER_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'MASTER_KEY phải là 32 byte dạng base64'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET cần ít nhất 32 ký tự'),
  JWT_TTL_SECONDS: z.coerce.number().int().positive().default(28800),
  /** Thư mục chứa semantic/<slug>.yaml, tính từ thư mục chạy API (apps/api). */
  SEMANTIC_DIR: z.string().default('../../semantic'),
  AUTH_MODE: z.enum(['dev', 'authom']).default('dev'),
  DEV_ADMIN_EMAILS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
});
export type Env = z.infer<typeof Env>;

/** Đọc và kiểm tra biến môi trường một lần khi khởi động. Sai thì dừng app ngay. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Biến môi trường không hợp lệ:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
