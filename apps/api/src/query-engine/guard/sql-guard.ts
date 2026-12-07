import type { GuardFn } from './types';

/**
 * SQL Guard — CHƯA CÀI.
 * Bộ ca kiểm tra đã có ở guard-cases.ts và đang chờ người số 2 duyệt (CHECKLIST mục 1.C).
 * Khi cài: dùng node-sql-parser dialect MySQL, đáp ứng hợp đồng trong types.ts, bỏ dòng exclude
 * sql-guard.test.ts trong apps/api/vitest.config.ts, và làm toàn bộ ca xanh.
 */
export const guardSql: GuardFn = () => {
  throw new Error('SQL Guard chưa được cài — xem CHECKLIST.md mục 1.C');
};
