import { z } from 'zod';

/** 9 loại của phiên bản đầu. Các loại khác thêm ở giai đoạn Mở rộng. */
export const MVP_CHART_TYPES = [
  'kpi',
  'line',
  'combo',
  'bar',
  'bar_horizontal',
  'grouped_bar',
  'stacked_bar',
  'donut',
  'table',
] as const;

export const LATER_CHART_TYPES = [
  'gauge',
  'area',
  'stacked_bar_100',
  'treemap',
  'funnel',
  'sankey',
  'histogram',
  'boxplot',
  'scatter',
  'bubble',
  'heatmap',
  'calendar',
  'map',
  'pivot',
] as const;

export const ChartType = z.enum([...MVP_CHART_TYPES, ...LATER_CHART_TYPES]);
export type ChartType = z.infer<typeof ChartType>;

export const ChartAxis = z.object({
  field: z.string(),
  label: z.string(),
  kind: z.enum(['time', 'category', 'number', 'geo']),
});

export const ChartMeasure = z.object({
  field: z.string(),
  label: z.string(),
  unit: z.string().optional(),
  axis: z.enum(['left', 'right']).optional(),
});

export const ChartMeta = z.object({
  sql: z.string(),
  assumptions: z.array(z.string()),
  certified: z.boolean(),
  /** Thời điểm bản clone được đồng bộ gần nhất: "Dữ liệu tính đến …". */
  dataAsOf: z.string().datetime().nullable(),
  model: z.string().optional(),
  tokens: z.number().int().nonnegative().optional(),
  costUsd: z.number().nonnegative().optional(),
  latencyMs: z.number().int().nonnegative(),
  fromCache: z.boolean().default(false),
});

export const ChartSpec = z.object({
  type: ChartType,
  title: z.string(),
  x: ChartAxis.optional(),
  y: z.array(ChartMeasure).min(1),
  series: z.object({ field: z.string() }).optional(),
  target: z.number().optional(),
  data: z.array(z.record(z.string(), z.unknown())),
  meta: ChartMeta,
});
export type ChartSpec = z.infer<typeof ChartSpec>;

/** ChartSpec lưu trong dashboard: không lưu số liệu. */
export const StoredChartSpec = ChartSpec.omit({ data: true, meta: true });
export type StoredChartSpec = z.infer<typeof StoredChartSpec>;
