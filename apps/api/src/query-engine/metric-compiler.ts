import type { IntentFilter, RelativeTimeRange, SqlPlan } from '@arp/contracts';
import type { ColumnDef, SemanticFile } from '@arp/semantic-schema';
import { fixedByMetric } from './intent/intent-prompt';

/**
 * Ghép SQL từ certified metric (spec mục "Semantic layer", "Intent router").
 * Measure và filters của metric do data owner viết, được duyệt qua PR: dùng nguyên văn.
 * Mọi thứ đến từ intent (dimension, filter, khoảng thời gian) được kiểm tra với semantic trước khi ghép.
 * SQL đầu ra vẫn phải qua SQL Guard như mọi SQL khác.
 */

export interface MetricRequest {
  metric: string;
  dimension?: string;
  filters?: IntentFilter[];
  timeRange?: RelativeTimeRange;
}

export class MetricCompileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MetricCompileError';
  }
}

const TIME_GRAINS = ['day', 'week', 'month', 'quarter', 'year'] as const;
type TimeGrain = (typeof TIME_GRAINS)[number];

/** Chuỗi được phép làm giá trị filter khi cột không có enum. Không có nháy, gạch chéo, chấm phẩy. */
const SAFE_TEXT = /^[\p{L}\p{N} _.@\-]{1,100}$/u;

const UNIT_LABEL: Record<RelativeTimeRange['unit'], string> = {
  day: 'ngày',
  week: 'tuần',
  month: 'tháng',
  quarter: 'quý',
  year: 'năm',
};
const CURRENT_LABEL: Record<RelativeTimeRange['unit'], string> = {
  day: 'hôm nay',
  week: 'tuần này',
  month: 'tháng này',
  quarter: 'quý này',
  year: 'năm nay',
};

export function compileMetric(semantic: SemanticFile, req: MetricRequest): SqlPlan {
  const metric = semantic.metrics[req.metric];
  if (!metric) throw new MetricCompileError(`Không có certified metric ${req.metric}`);

  const table = metric.base_table;
  const tableDef = semantic.tables[table];
  if (!tableDef) throw new MetricCompileError(`Metric ${req.metric} trỏ tới bảng không tồn tại ${table}`);
  const timeCol = metric.time_column; // dạng bang.cot, đã được loader kiểm tra

  const where: string[] = metric.filters.map((f) => `(${f})`);
  const assumptions: string[] = [];
  if (metric.description) assumptions.push(metric.description);

  for (const f of req.filters ?? []) {
    const col = tableDef.columns[f.field];
    if (!col) throw new MetricCompileError(`Không lọc được theo ${f.field}: không phải cột của bảng ${table}`);
    if (col.pii) throw new MetricCompileError(`Không lọc được theo ${f.field}: cột nhạy cảm`);
    if (fixedByMetric(metric.filters, f.field)) {
      throw new MetricCompileError(`Không lọc được theo ${f.field}: metric ${req.metric} đã cố định cột này`);
    }
    const values = f.values.map((v) => literal(f.field, col, v));
    where.push(`(${table}.${f.field} ${operator(f.op, values)})`);
    assumptions.push(`Lọc: ${f.field} ${filterLabel(f)}`);
  }

  if (req.timeRange) {
    where.push(...timeConditions(timeCol, req.timeRange));
    assumptions.push(timeLabel(timeCol, req.timeRange));
  }

  let select = `${metric.measure} AS value`;
  let tail = '';
  let shape: SqlPlan['expectedShape'] = { rows: 'one', categoryColumns: [], measureColumns: ['value'] };

  if (req.dimension) {
    if (!metric.dimensions.includes(req.dimension)) {
      throw new MetricCompileError(`Metric ${req.metric} không có dimension ${req.dimension}`);
    }
    const alias = req.dimension;
    if (isTimeGrain(alias)) {
      select = `${grainExpr(timeCol, alias)} AS ${alias}, ${select}`;
      tail = `GROUP BY ${alias} ORDER BY ${alias}`;
      shape = { rows: 'many', timeColumn: alias, categoryColumns: [], measureColumns: ['value'] };
    } else {
      select = `${table}.${alias} AS ${alias}, ${select}`;
      tail = `GROUP BY ${alias} ORDER BY value DESC`;
      shape = { rows: 'few', categoryColumns: [alias], measureColumns: ['value'] };
    }
  }

  const sql = [`SELECT ${select}`, `FROM ${table}`, where.length ? `WHERE ${where.join(' AND ')}` : '', tail]
    .filter(Boolean)
    .join('\n');

  return {
    sql,
    assumptions,
    tablesUsed: [table],
    expectedShape: shape,
    certified: true,
    metric: req.metric,
  };
}

function isTimeGrain(v: string): v is TimeGrain {
  return (TIME_GRAINS as readonly string[]).includes(v);
}

function grainExpr(col: string, grain: TimeGrain): string {
  switch (grain) {
    case 'day':
      return `DATE(${col})`;
    case 'week': // tuần bắt đầu từ thứ Hai
      return `DATE(${col}) - INTERVAL WEEKDAY(${col}) DAY`;
    case 'month':
      return `DATE_FORMAT(${col}, '%Y-%m-01')`;
    case 'quarter':
      return `MAKEDATE(YEAR(${col}), 1) + INTERVAL (QUARTER(${col}) - 1) QUARTER`;
    case 'year':
      return `MAKEDATE(YEAR(${col}), 1)`;
  }
}

/** Mốc bắt đầu kỳ hiện tại, tính trên CURDATE() để SQL không chứa ngày cố định. */
function periodStart(unit: RelativeTimeRange['unit']): string {
  switch (unit) {
    case 'day':
      return 'CURDATE()';
    case 'week':
      return 'CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY';
    case 'month':
      return "DATE_FORMAT(CURDATE(), '%Y-%m-01')";
    case 'quarter':
      return 'MAKEDATE(YEAR(CURDATE()), 1) + INTERVAL (QUARTER(CURDATE()) - 1) QUARTER';
    case 'year':
      return 'MAKEDATE(YEAR(CURDATE()), 1)';
  }
}

function timeConditions(col: string, t: RelativeTimeRange): string[] {
  const unit = t.unit.toUpperCase();
  const start = periodStart(t.unit);
  if (t.includeCurrent) {
    return [`(${col} >= ${start} - INTERVAL ${t.last - 1} ${unit})`];
  }
  return [`(${col} >= ${start} - INTERVAL ${t.last} ${unit})`, `(${col} < ${start})`];
}

function timeLabel(col: string, t: RelativeTimeRange): string {
  const current = t.includeCurrent ? `tính cả ${CURRENT_LABEL[t.unit]}` : `không tính ${CURRENT_LABEL[t.unit]}`;
  return `${t.last} ${UNIT_LABEL[t.unit]} gần nhất, ${current}, theo ${col}`;
}

function operator(op: IntentFilter['op'], values: string[]): string {
  switch (op) {
    case '=':
      return `= ${values[0]}`;
    case '!=':
      return `<> ${values[0]}`;
    case 'in':
      return `IN (${values.join(', ')})`;
    case 'not_in':
      return `NOT IN (${values.join(', ')})`;
  }
}

function filterLabel(f: IntentFilter): string {
  const list = f.values.join(', ');
  switch (f.op) {
    case '=':
      return `= ${list}`;
    case '!=':
      return `khác ${list}`;
    case 'in':
      return `thuộc ${list}`;
    case 'not_in':
      return `không thuộc ${list}`;
  }
}

/** Chuyển giá trị filter thành literal SQL an toàn, hoặc từ chối. */
function literal(field: string, col: ColumnDef, value: string | number | boolean): string {
  const reject = () => new MetricCompileError(`Giá trị ${String(value)} không hợp lệ cho ${field}`);

  if (col.type === 'boolean') {
    if (typeof value !== 'boolean') throw reject();
    return value ? 'TRUE' : 'FALSE';
  }

  if (col.enum) {
    // enum dạng map { '1': pending }: chấp nhận cả khoá lẫn nhãn, luôn ghi khoá vào SQL.
    if (!Array.isArray(col.enum)) {
      const entry = Object.entries(col.enum).find(([k, label]) => k === String(value) || label === value);
      if (!entry) throw reject();
      return isNumericType(col) ? String(Number(entry[0])) : quote(entry[0]);
    }
    if (!col.enum.includes(String(value))) throw reject();
    return quote(String(value));
  }

  if (isNumericType(col)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw reject();
    return String(value);
  }

  if (typeof value !== 'string' || !SAFE_TEXT.test(value)) throw reject();
  return quote(value);
}

function isNumericType(col: ColumnDef): boolean {
  return ['smallint', 'int', 'bigint', 'numeric'].includes(col.type);
}

/** Chỉ dùng cho chuỗi đã qua enum hoặc SAFE_TEXT, nên không chứa nháy hay gạch chéo. */
function quote(v: string): string {
  return `'${v}'`;
}
