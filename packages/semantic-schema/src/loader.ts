import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { SemanticFile } from './schema.js';

export interface LoadedSemantic {
  semantic: SemanticFile;
  /** sha256 của nội dung YAML, dùng làm phiên bản và khoá cache. */
  hash: string;
}

export class SemanticValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Semantic không hợp lệ:\n- ${issues.join('\n- ')}`);
    this.name = 'SemanticValidationError';
  }
}

const TIME_TYPES = new Set(['date', 'datetime']);
const FIXED_DATE = /'\d{4}-\d{2}-\d{2}/;

/** Parse YAML, kiểm tra schema và các tham chiếu chéo (bảng, cột, join, metric). */
export function loadSemantic(yamlText: string): LoadedSemantic {
  const raw: unknown = parse(yamlText);
  const result = SemanticFile.safeParse(raw);
  if (!result.success) {
    throw new SemanticValidationError(
      result.error.issues.map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`),
    );
  }
  const semantic = result.data;
  const issues = crossCheck(semantic);
  if (issues.length > 0) throw new SemanticValidationError(issues);
  return { semantic, hash: createHash('sha256').update(yamlText).digest('hex') };
}

function crossCheck(s: SemanticFile): string[] {
  const issues: string[] = [];
  const hasColumn = (table: string, column: string): boolean =>
    s.tables[table]?.columns[column] !== undefined;

  for (const [name, table] of Object.entries(s.tables)) {
    if (table.time_column) {
      const col = table.columns[table.time_column];
      if (!col) issues.push(`tables.${name}.time_column: không có cột ${table.time_column}`);
      else if (!TIME_TYPES.has(col.type))
        issues.push(`tables.${name}.time_column: cột ${table.time_column} không phải kiểu thời gian`);
    }
  }

  s.joins.forEach((join, i) => {
    for (const side of join.split('=')) {
      const [table = '', column = ''] = side.trim().split('.');
      if (!hasColumn(table, column)) issues.push(`joins[${i}]: không có ${table}.${column}`);
    }
  });

  for (const [name, metric] of Object.entries(s.metrics)) {
    if (!s.tables[metric.base_table]) {
      issues.push(`metrics.${name}.base_table: không có bảng ${metric.base_table}`);
    }
    const [tTable = '', tCol = ''] = metric.time_column.split('.');
    if (!hasColumn(tTable, tCol)) issues.push(`metrics.${name}.time_column: không có ${metric.time_column}`);
    for (const dim of metric.dimensions) {
      const isTimeGrain = ['day', 'week', 'month', 'quarter', 'year'].includes(dim);
      if (!isTimeGrain && !hasColumn(metric.base_table, dim)) {
        issues.push(`metrics.${name}.dimensions: ${dim} không phải cột của ${metric.base_table}`);
      }
    }
  }

  s.examples.forEach((ex, i) => {
    if (FIXED_DATE.test(ex.sql)) {
      issues.push(`examples[${i}]: SQL dùng ngày cố định, phải dùng NOW()/CURDATE() hoặc tham số`);
    }
  });

  return issues;
}
