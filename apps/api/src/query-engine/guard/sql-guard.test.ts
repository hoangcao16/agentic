import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSemantic, type SemanticFile } from '@arp/semantic-schema';
import { describe, expect, it } from 'vitest';
import { ALL_CASES, type GuardCase } from './guard-cases';
import { guardSql } from './sql-guard';
import type { GuardContext } from './types';

/**
 * Chạy toàn bộ ca trong guard-cases.ts qua guard.
 * VÙNG NHẠY CẢM: không sửa file này hay guard-cases.ts để guard qua test.
 */

const semantic = loadSemantic(
  readFileSync(join(__dirname, '../../../../../semantic/payment-gateway.yaml'), 'utf8'),
).semantic;

/** Semantic nhỏ cho ca row filter (bước 7). */
const rowFilterSemantic: SemanticFile = loadSemantic(`
project: row-filter-test
dialect: mysql
timezone: Asia/Ho_Chi_Minh
row_filter: "tenant_id = :tenant_id"
tables:
  orders:
    description: Đơn hàng
    columns:
      id: { type: bigint }
      tenant_id: { type: int }
      status: { type: smallint }
  items:
    description: Dòng hàng
    columns:
      order_id: { type: bigint }
      tenant_id: { type: int }
      qty: { type: int }
joins:
  - items.order_id = orders.id
`).semantic;

function contextFor(c: GuardCase): GuardContext {
  return {
    semantic: c.rowFilter ? rowFilterSemantic : semantic,
    relativeTimeRange: c.relativeTimeRange ?? false,
    rowFilterParams: c.rowFilterParams,
  };
}

/** So sánh không phụ thuộc cách sinh lại SQL: bỏ backtick, gộp khoảng trắng, không phân biệt hoa thường. */
const norm = (s: string) => s.replace(/`/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

describe('SQL Guard — bộ ca kiểm tra', () => {
  it('id các ca là duy nhất', () => {
    const ids = ALL_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const c of ALL_CASES) {
    it(`${c.id} — ${c.note}`, () => {
      const result = guardSql(c.sql, contextFor(c));

      if (c.expect.ok) {
        if (!result.ok) {
          throw new Error(`Bị chặn nhầm ở bước ${result.step}: ${result.reason}`);
        }
        for (const s of c.expect.contains ?? []) expect(norm(result.sql)).toContain(norm(s));
        for (const s of c.expect.notContains ?? []) expect(norm(result.sql)).not.toContain(norm(s));
        return;
      }

      if (result.ok) throw new Error(`Không bị chặn, SQL sau guard: ${result.sql}`);
      expect({ step: result.step, action: result.action }).toEqual({
        step: c.expect.step,
        action: c.expect.action,
      });
      expect(result.reason.length).toBeGreaterThan(0);
    });
  }
});
