import type { ChartSpec, SqlPlan } from '@arp/contracts';
import { describe, expect, it } from 'vitest';
import { PinError, renderWidgets, widgetFromQuestion, type StoredWidget, type WidgetRunner } from './dashboard-logic';

/** Spec mục "Dashboard nhiều biểu đồ". CHECKLIST mục 1.I. */

const PROJECT = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const plan: SqlPlan = {
  sql: 'SELECT channel, SUM(amount) AS value FROM transactions GROUP BY channel',
  assumptions: ['30 ngày gần nhất'],
  tablesUsed: ['transactions'],
  expectedShape: { rows: 'few', categoryColumns: ['channel'], measureColumns: ['value'] },
  certified: true,
  metric: 'successful_revenue',
};
const chart: ChartSpec = {
  type: 'bar',
  title: 'Doanh số theo kênh',
  x: { field: 'channel', label: 'Kênh', kind: 'category' },
  y: [{ field: 'value', label: 'Doanh số', unit: 'VND' }],
  data: [{ channel: 'app', value: 1_000_000 }],
  meta: { sql: plan.sql, assumptions: [], certified: true, dataAsOf: null, latencyMs: 120, fromCache: false },
};
const question = {
  projectId: PROJECT,
  status: 'done',
  sqlPlan: plan as unknown,
  chartSpec: chart as unknown,
  intent: { type: 'metric', metric: 'successful_revenue', filters: [], timeRange: { unit: 'day', last: 30, includeCurrent: true } } as unknown,
};

describe('widgetFromQuestion — ghim kết quả câu hỏi', () => {
  it('lấy SqlPlan từ câu hỏi, bỏ data và meta khỏi ChartSpec', () => {
    const w = widgetFromQuestion(question, PROJECT, {});
    expect(w.sqlPlan).toEqual(plan);
    expect(w.chart).not.toHaveProperty('data');
    expect(w.chart).not.toHaveProperty('meta');
    expect(JSON.stringify(w)).not.toContain('1000000');
  });

  it('khoảng thời gian lưu dạng tương đối lấy từ intent', () => {
    expect(widgetFromQuestion(question, PROJECT, {}).timeRange).toEqual({ unit: 'day', last: 30, includeCurrent: true });
  });

  it('câu hỏi không có khoảng thời gian → timeRange null', () => {
    const w = widgetFromQuestion({ ...question, intent: { type: 'free_sql' } }, PROJECT, {});
    expect(w.timeRange).toBeNull();
  });

  it('đổi loại biểu đồ và tiêu đề theo lựa chọn của người dùng', () => {
    const w = widgetFromQuestion(question, PROJECT, { chartType: 'donut', title: 'Tỷ trọng kênh' });
    expect(w.chart.type).toBe('donut');
    expect(w.chart.title).toBe('Tỷ trọng kênh');
  });

  it('câu hỏi của dự án khác → từ chối', () => {
    expect(() => widgetFromQuestion(question, '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a', {})).toThrow(PinError);
  });

  it('câu hỏi chưa chạy xong → từ chối', () => {
    expect(() => widgetFromQuestion({ ...question, status: 'running' }, PROJECT, {})).toThrow(/chưa có kết quả/);
  });

  it('câu hỏi không có SqlPlan hợp lệ (dữ liệu hỏng) → từ chối', () => {
    expect(() => widgetFromQuestion({ ...question, sqlPlan: { sql: '' } }, PROJECT, {})).toThrow(PinError);
  });
});

describe('renderWidgets — tải song song và độc lập', () => {
  const widget = (id: string): StoredWidget => ({
    id,
    sqlPlan: plan,
    chart: { type: 'bar', title: id, y: [{ field: 'value', label: 'v' }] },
    timeRange: null,
  });
  const ids = Array.from({ length: 10 }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`);

  it('tối đa 6 widget chạy cùng lúc', async () => {
    let running = 0;
    let peak = 0;
    const runner: WidgetRunner = async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return chart;
    };
    await renderWidgets(ids.map(widget), runner);
    expect(peak).toBe(6);
  });

  it('một widget lỗi → chỉ widget đó báo lỗi, giữ đúng thứ tự', async () => {
    const runner: WidgetRunner = async (w) => {
      if (w.id === ids[1]) throw new Error('Guard chặn: bảng không có trong semantic');
      return chart;
    };
    const res = await renderWidgets(ids.slice(0, 3).map(widget), runner);
    expect(res.map((r) => [r.widgetId, r.status])).toEqual([
      [ids[0], 'ok'],
      [ids[1], 'error'],
      [ids[2], 'ok'],
    ]);
  });

  it('lỗi hiển thị cho người xem là câu chung, không lộ chi tiết nội bộ', async () => {
    const runner: WidgetRunner = async () => {
      throw new Error("ER_ACCESS_DENIED_ERROR: Access denied for user 'arp_reader'@'10.0.0.5'");
    };
    const [r] = await renderWidgets([widget(ids[0]!)], runner);
    expect(r).toMatchObject({ status: 'error', message: 'Không tải được biểu đồ này. Thử lại sau.' });
  });

  it('lỗi do người dùng sửa được (WidgetUserError) → hiện đúng thông báo', async () => {
    const { WidgetUserError } = await import('./dashboard-logic');
    const runner: WidgetRunner = async () => {
      throw new WidgetUserError('Khoảng thời gian quá rộng, hãy thu hẹp lại');
    };
    const [r] = await renderWidgets([widget(ids[0]!)], runner);
    expect(r).toMatchObject({ status: 'error', message: 'Khoảng thời gian quá rộng, hãy thu hẹp lại' });
  });

  it('dashboard rỗng → không chạy gì', async () => {
    expect(await renderWidgets([], async () => chart)).toEqual([]);
  });
});
