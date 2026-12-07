import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Tạm loại test SQL Guard vì guard chưa được cài (CHECKLIST mục 1.C).
    // Việc ĐẦU TIÊN khi cài guard là xoá dòng dưới; guard chỉ xong khi mọi ca trong guard-cases.ts xanh.
    exclude: ['src/query-engine/guard/sql-guard.test.ts'],
    environment: 'node',
  },
});
