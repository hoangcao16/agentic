import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSemantic } from '@arp/semantic-schema';
import { describe, expect, it } from 'vitest';
import { compileMetric, MetricCompileError } from './metric-compiler';

const { semantic } = loadSemantic(
  readFileSync(join(__dirname, '../../../../semantic/payment-gateway.yaml'), 'utf8'),
);

const oneLine = (sql: string) => sql.replace(/\s+/g, ' ').trim();

describe('compileMetric — spec mục "Semantic layer" và "Query engine / Intent router"', () => {
  it('metric không dimension, không thời gian → 1 con số', () => {
    const plan = compileMetric(semantic, { metric: 'new_registrations' });
    expect(oneLine(plan.sql)).toBe(
      'SELECT COUNT(*) AS value FROM users WHERE (status = 2) AND (is_test = false)',
    );
    expect(plan.certified).toBe(true);
    expect(plan.metric).toBe('new_registrations');
    expect(plan.tablesUsed).toEqual(['users']);
    expect(plan.expectedShape).toEqual({ rows: 'one', categoryColumns: [], measureColumns: ['value'] });
  });

  it('khoảng thời gian tương đối dùng CURDATE(), không dùng ngày cố định', () => {
    const plan = compileMetric(semantic, {
      metric: 'new_registrations',
      timeRange: { unit: 'day', last: 30, includeCurrent: true },
    });
    expect(oneLine(plan.sql)).toContain('AND (users.created_at >= CURDATE() - INTERVAL 29 DAY)');
    expect(plan.sql).not.toMatch(/'\d{4}-\d{2}-\d{2}/);
    expect(plan.assumptions).toContain('30 ngày gần nhất, tính cả hôm nay, theo users.created_at');
  });

  it('không tính kỳ hiện tại → có cả cận dưới và cận trên', () => {
    const plan = compileMetric(semantic, {
      metric: 'failed_transactions',
      timeRange: { unit: 'month', last: 3, includeCurrent: false },
    });
    expect(oneLine(plan.sql)).toContain(
      "transactions.created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL 3 MONTH",
    );
    expect(oneLine(plan.sql)).toContain(
      "transactions.created_at < DATE_FORMAT(CURDATE(), '%Y-%m-01')",
    );
    expect(plan.assumptions).toContain('3 tháng gần nhất, không tính tháng này, theo transactions.created_at');
  });

  it('dimension thời gian → nhóm theo ngày, sắp xếp tăng dần', () => {
    const plan = compileMetric(semantic, {
      metric: 'failed_transactions',
      dimension: 'day',
      timeRange: { unit: 'day', last: 7, includeCurrent: true },
    });
    const sql = oneLine(plan.sql);
    expect(sql).toMatch(/^SELECT DATE\(transactions\.created_at\) AS day, COUNT\(\*\) AS value FROM transactions/);
    expect(sql).toMatch(/GROUP BY day ORDER BY day$/);
    expect(plan.expectedShape).toEqual({
      rows: 'many',
      timeColumn: 'day',
      categoryColumns: [],
      measureColumns: ['value'],
    });
  });

  it('dimension tuần bắt đầu từ thứ Hai', () => {
    const plan = compileMetric(semantic, { metric: 'failed_transactions', dimension: 'week' });
    expect(oneLine(plan.sql)).toContain(
      'DATE(transactions.created_at) - INTERVAL WEEKDAY(transactions.created_at) DAY AS week',
    );
  });

  it('dimension danh mục → nhóm theo cột, sắp xếp theo giá trị giảm dần', () => {
    const plan = compileMetric(semantic, { metric: 'failed_transactions', dimension: 'fail_reason' });
    const sql = oneLine(plan.sql);
    expect(sql).toMatch(/^SELECT transactions\.fail_reason AS fail_reason, COUNT\(\*\) AS value/);
    expect(sql).toMatch(/GROUP BY fail_reason ORDER BY value DESC$/);
    expect(plan.expectedShape.rows).toBe('few');
    expect(plan.expectedShape.categoryColumns).toEqual(['fail_reason']);
  });

  it('filter theo giá trị enum được thêm vào WHERE', () => {
    const plan = compileMetric(semantic, {
      metric: 'successful_revenue',
      filters: [{ field: 'channel', op: 'in', values: ['app', 'web'] }],
    });
    expect(oneLine(plan.sql)).toContain("AND (transactions.channel IN ('app', 'web'))");
    expect(plan.assumptions).toContain('Lọc: channel thuộc app, web');
  });

  it('từ chối metric không tồn tại', () => {
    expect(() => compileMetric(semantic, { metric: 'profit' })).toThrow(MetricCompileError);
  });

  it('từ chối dimension không khai báo cho metric', () => {
    expect(() => compileMetric(semantic, { metric: 'new_registrations', dimension: 'status' })).toThrow(
      /không có dimension status/,
    );
  });

  it('từ chối filter trên cột không thuộc bảng gốc', () => {
    expect(() =>
      compileMetric(semantic, {
        metric: 'new_registrations',
        filters: [{ field: 'amount', op: '=', values: [1] }],
      }),
    ).toThrow(/amount/);
  });

  it('từ chối filter trên cột PII', () => {
    expect(() =>
      compileMetric(semantic, {
        metric: 'new_registrations',
        filters: [{ field: 'email', op: '=', values: ['a@b.com'] }],
      }),
    ).toThrow(/nhạy cảm/);
  });

  it('từ chối filter trên cột mà metric đã cố định', () => {
    expect(() =>
      compileMetric(semantic, {
        metric: 'successful_revenue',
        filters: [{ field: 'status', op: '=', values: ['failed'] }],
      }),
    ).toThrow(/đã cố định/);
  });

  it('từ chối giá trị ngoài enum', () => {
    expect(() =>
      compileMetric(semantic, {
        metric: 'successful_revenue',
        filters: [{ field: 'channel', op: '=', values: ['atm'] }],
      }),
    ).toThrow(/atm/);
  });

  it('chặn SQL injection qua giá trị filter', () => {
    const attempts = ["x' OR '1'='1", "a'; DROP TABLE users; --", 'a\\', 'x" OR 1=1'];
    for (const bad of attempts) {
      expect(() =>
        compileMetric(semantic, {
          metric: 'new_registrations',
          filters: [{ field: 'is_test', op: '=', values: [bad] }],
        }),
      ).toThrow(MetricCompileError);
    }
  });

  it('cùng đầu vào cho cùng SQL (để cache trúng)', () => {
    const input = {
      metric: 'failed_transactions',
      dimension: 'day',
      timeRange: { unit: 'day' as const, last: 7, includeCurrent: true },
    };
    expect(compileMetric(semantic, input).sql).toBe(compileMetric(semantic, input).sql);
  });
});
