import type { SemanticFile } from '@arp/semantic-schema';

/**
 * Hợp đồng của SQL Guard (spec mục "Query engine / 3. SQL Guard").
 * VÙNG NHẠY CẢM: file này do người duyệt. AI cài guard phải đáp ứng đúng hợp đồng này, không sửa nó.
 */

export interface GuardContext {
  semantic: SemanticFile;
  /** Intent có khoảng thời gian tương đối ("7 ngày qua"): khi đó SQL không được chứa ngày cố định (bước 6). */
  relativeTimeRange: boolean;
  /** Tham số cho row_filter của dự án, lấy từ phiên đăng nhập. Bắt buộc nếu semantic có row_filter. */
  rowFilterParams?: Record<string, string | number>;
  /** Số dòng tối đa, mặc định 5000 (bước 8). */
  maxRows?: number;
}

/**
 * Bước guard dừng và cách xử lý:
 * - repair: gửi lý do về SQL generator để sửa (bước 1, 3, 6)
 * - block:  dừng ngay, ghi audit log mức cảnh báo (bước 2, 4, 5; bước 7 khi thiếu tham số row filter)
 * - user:   trả về người dùng, gợi ý thu hẹp phạm vi (bước 9, chạy EXPLAIN trên DB — không có trong unit test)
 */
export type GuardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 9;
export type GuardAction = 'repair' | 'block' | 'user';

export type GuardResult =
  | {
      ok: true;
      /** SQL đã sinh lại từ AST: đã chèn row filter (bước 7) và ép LIMIT (bước 8). */
      sql: string;
    }
  | {
      ok: false;
      step: GuardStep;
      action: GuardAction;
      /** Lý do bằng tiếng Việt; với repair thì gửi cho SQL generator, nên phải đủ cụ thể để sửa. */
      reason: string;
    };

/** Phần không cần DB của guard: bước 1–8. Bước 9 (EXPLAIN) cài ở executor và test bằng integration test. */
export type GuardFn = (sql: string, ctx: GuardContext) => GuardResult;
