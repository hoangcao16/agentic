import type { ChartType } from '@arp/contracts';

/**
 * Chọn loại biểu đồ bằng rule, theo spec mục "Visualization và dashboard".
 * Rule xét từ cụ thể → tổng quát, dừng ở rule đầu tiên khớp.
 * Khi nhiều loại cùng hợp lệ, `candidates` liệt kê đủ; model `fast` chỉ được chọn trong danh sách này
 * (task `chart_pick`). Phiên bản đầu chỉ dùng 9 loại MVP.
 */

/** Vai trò của một cột trong kết quả, lấy từ semantic (ColumnRole) hoặc từ SqlPlan.expectedShape. */
export type ResultRole = 'time' | 'category' | 'geo' | 'measure' | 'other';

export interface ResultColumn {
  name: string;
  role: ResultRole;
  unit?: string;
}

export interface ChartPick {
  type: ChartType;
  /** Mọi loại hợp lệ, loại được chọn đứng đầu, `table` luôn đứng cuối. */
  candidates: ChartType[];
  x?: { field: string; kind: 'time' | 'category' };
  y: { field: string; axis?: 'left' | 'right' }[];
  series?: { field: string };
}

/** Ngưỡng theo spec. */
const MAX_SERIES = 5; // line: 1–5 series; donut: tối đa 5 nhóm
const MAX_VERTICAL_BARS = 8; // trên 8 nhóm thì bar ngang

export function pickChart(columns: ResultColumn[], rows: Record<string, unknown>[]): ChartPick {
  const times = columns.filter((c) => c.role === 'time');
  // Phiên bản đầu chưa có bản đồ: cột địa lý xử lý như danh mục.
  const cats = columns.filter((c) => c.role === 'category' || c.role === 'geo');
  const measures = columns.filter((c) => c.role === 'measure');
  const others = columns.filter((c) => c.role === 'other');
  const y = measures.map((m) => ({ field: m.name }));

  if (rows.length === 0 || measures.length === 0 || others.length > 0) return table(y);

  // 1 dòng, 1 chỉ số, không có chiều nào → KPI
  if (rows.length === 1 && measures.length === 1 && times.length === 0 && cats.length === 0) {
    return pick('kpi', ['kpi'], { y });
  }

  // Có đúng 1 cột thời gian → xu hướng
  if (times.length === 1) {
    const time = times[0]!;
    const x = { field: time.name, kind: 'time' as const };

    if (cats.length === 0) {
      if (measures.length === 2 && measures[0]!.unit !== measures[1]!.unit) {
        return pick('combo', ['combo', 'line'], {
          x,
          y: [
            { field: measures[0]!.name, axis: 'left' },
            { field: measures[1]!.name, axis: 'right' },
          ],
        });
      }
      if (measures.length <= MAX_SERIES) return pick('line', ['line', 'bar'], { x, y });
      return table(y);
    }

    if (cats.length === 1 && measures.length === 1) {
      const series = { field: cats[0]!.name };
      return distinct(rows, series.field) <= MAX_SERIES
        ? pick('line', ['line', 'stacked_bar'], { x, y, series })
        : pick('stacked_bar', ['stacked_bar', 'line'], { x, y, series });
    }
    return table(y);
  }

  if (times.length > 1) return table(y);

  // Không có thời gian, 1 danh mục, 1 chỉ số → so sánh / cơ cấu
  if (cats.length === 1 && measures.length === 1) {
    const x = { field: cats[0]!.name, kind: 'category' as const };
    const groups = distinct(rows, x.field);
    if (groups > MAX_VERTICAL_BARS) return pick('bar_horizontal', ['bar_horizontal', 'bar'], { x, y });
    if (groups <= MAX_SERIES) return pick('bar', ['bar', 'donut', 'bar_horizontal'], { x, y }, true);
    return pick('bar', ['bar', 'bar_horizontal'], { x, y });
  }

  // 2 danh mục, 1 chỉ số → grouped bar
  if (cats.length === 2 && measures.length === 1) {
    return pick('grouped_bar', ['grouped_bar', 'stacked_bar'], {
      x: { field: cats[0]!.name, kind: 'category' },
      y,
      series: { field: cats[1]!.name },
    });
  }

  return table(y);
}

function pick(
  type: ChartType,
  candidates: ChartType[],
  fields: Omit<ChartPick, 'type' | 'candidates'>,
  dropHorizontal = false,
): ChartPick {
  // Với ≤ 5 nhóm, bar ngang không thêm gì so với bar dọc: không đưa vào danh sách.
  const list = dropHorizontal ? candidates.filter((c) => c !== 'bar_horizontal') : candidates;
  return { type, candidates: [...list.filter((c) => c !== 'table'), 'table'], ...fields };
}

function table(y: ChartPick['y']): ChartPick {
  return { type: 'table', candidates: ['table'], y };
}

function distinct(rows: Record<string, unknown>[], field: string): number {
  return new Set(rows.map((r) => r[field])).size;
}
