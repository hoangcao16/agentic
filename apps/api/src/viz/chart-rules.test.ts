import { describe, expect, it } from 'vitest';
import { pickChart, type ResultColumn } from './chart-rules';

const day = (name = 'day'): ResultColumn => ({ name, role: 'time' });
const cat = (name: string): ResultColumn => ({ name, role: 'category' });
const num = (name: string, unit?: string): ResultColumn => ({ name, role: 'measure', unit });

/** Sinh n dòng với giá trị danh mục khác nhau. */
const rowsWith = (field: string, n: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: n }, (_, i) => ({ [field]: `g${i}`, value: i, ...extra }));

describe('pickChart — spec mục "Visualization và dashboard", 9 loại MVP', () => {
  it('1 dòng, 1 chỉ số → KPI', () => {
    const r = pickChart([num('value')], [{ value: 42 }]);
    expect(r.type).toBe('kpi');
    expect(r.y).toEqual([{ field: 'value' }]);
  });

  it('thời gian + 1 chỉ số → line', () => {
    const r = pickChart([day(), num('value')], rowsWith('day', 30));
    expect(r.type).toBe('line');
    expect(r.x).toEqual({ field: 'day', kind: 'time' });
  });

  it('thời gian + 2 chỉ số khác đơn vị → combo, chỉ số thứ hai trục phải', () => {
    const r = pickChart([day(), num('count'), num('rate', '%')], rowsWith('day', 30));
    expect(r.type).toBe('combo');
    expect(r.y).toEqual([
      { field: 'count', axis: 'left' },
      { field: 'rate', axis: 'right' },
    ]);
  });

  it('thời gian + nhiều chỉ số cùng đơn vị → line nhiều series', () => {
    const r = pickChart([day(), num('a', 'VND'), num('b', 'VND')], rowsWith('day', 10));
    expect(r.type).toBe('line');
    expect(r.y).toHaveLength(2);
  });

  it('thời gian + danh mục ≤ 5 nhóm → line, danh mục làm series', () => {
    const rows = ['app', 'web', 'pos'].flatMap((c) => rowsWith('day', 7, { channel: c }));
    const r = pickChart([day(), cat('channel'), num('value')], rows);
    expect(r.type).toBe('line');
    expect(r.series).toEqual({ field: 'channel' });
    expect(r.candidates).toContain('stacked_bar');
  });

  it('thời gian + danh mục > 5 nhóm → stacked bar', () => {
    const rows = Array.from({ length: 8 }, (_, i) => rowsWith('day', 3, { branch: `b${i}` })).flat();
    const r = pickChart([day(), cat('branch'), num('value')], rows);
    expect(r.type).toBe('stacked_bar');
  });

  it('danh mục + 1 chỉ số, ≤ 5 nhóm → bar, donut là lựa chọn thay thế', () => {
    const r = pickChart([cat('channel'), num('value')], rowsWith('channel', 3));
    expect(r.type).toBe('bar');
    expect(r.candidates).toEqual(['bar', 'donut', 'table']);
  });

  it('danh mục + 1 chỉ số, 6–8 nhóm → bar, không gợi ý donut', () => {
    const r = pickChart([cat('branch'), num('value')], rowsWith('branch', 7));
    expect(r.type).toBe('bar');
    expect(r.candidates).not.toContain('donut');
  });

  it('danh mục + 1 chỉ số, > 8 nhóm → bar ngang', () => {
    const r = pickChart([cat('province'), num('value')], rowsWith('province', 12));
    expect(r.type).toBe('bar_horizontal');
  });

  it('cột địa lý được xử lý như danh mục ở phiên bản đầu', () => {
    const r = pickChart([{ name: 'province', role: 'geo' }, num('value')], rowsWith('province', 4));
    expect(r.type).toBe('bar');
    expect(r.x?.kind).toBe('category');
  });

  it('2 danh mục + 1 chỉ số → grouped bar, stacked bar là lựa chọn thay thế', () => {
    const rows = ['a', 'b'].flatMap((s) => rowsWith('channel', 3, { status: s }));
    const r = pickChart([cat('channel'), cat('status'), num('value')], rows);
    expect(r.type).toBe('grouped_bar');
    expect(r.series).toEqual({ field: 'status' });
    expect(r.candidates).toContain('stacked_bar');
  });

  it('không có chỉ số → table', () => {
    expect(pickChart([cat('name'), cat('province')], rowsWith('name', 5)).type).toBe('table');
  });

  it('không có dòng nào → table', () => {
    expect(pickChart([day(), num('value')], []).type).toBe('table');
  });

  it('quá nhiều cột không khớp rule nào → table', () => {
    const cols = [cat('a'), cat('b'), cat('c'), num('x')];
    expect(pickChart(cols, rowsWith('a', 5)).type).toBe('table');
  });

  it('mọi kết quả chỉ chứa loại MVP và luôn có table làm lựa chọn cuối', () => {
    const mvp = ['kpi', 'line', 'combo', 'bar', 'bar_horizontal', 'grouped_bar', 'stacked_bar', 'donut', 'table'];
    const cases = [
      pickChart([num('v')], [{ v: 1 }]),
      pickChart([day(), num('v')], rowsWith('day', 5)),
      pickChart([cat('c'), num('v')], rowsWith('c', 3)),
    ];
    for (const r of cases) {
      expect(r.candidates.every((t) => mvp.includes(t))).toBe(true);
      expect(r.candidates.at(-1)).toBe('table');
      expect(r.candidates[0]).toBe(r.type);
    }
  });
});
