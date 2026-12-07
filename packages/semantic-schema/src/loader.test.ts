import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadSemantic, SemanticValidationError } from './loader.js';

const sample = readFileSync(join(__dirname, '../../../semantic/payment-gateway.yaml'), 'utf8');

describe('loadSemantic', () => {
  it('nạp được semantic mẫu', () => {
    const { semantic, hash } = loadSemantic(sample);
    expect(semantic.project).toBe('payment-gateway');
    expect(Object.keys(semantic.metrics)).toContain('new_registrations');
    expect(semantic.tables.users?.columns.email?.pii).toBe(true);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('cùng nội dung cho cùng hash', () => {
    expect(loadSemantic(sample).hash).toBe(loadSemantic(sample).hash);
  });

  it('báo lỗi khi join trỏ tới cột không tồn tại', () => {
    const bad = sample.replace('transactions.user_id = users.id', 'transactions.user_id = users.uid');
    expect(() => loadSemantic(bad)).toThrow(SemanticValidationError);
    expect(() => loadSemantic(bad)).toThrow(/users\.uid/);
  });

  it('báo lỗi khi metric dùng bảng không tồn tại', () => {
    const bad = sample.replace('base_table: users', 'base_table: customers');
    expect(() => loadSemantic(bad)).toThrow(/customers/);
  });

  it('báo lỗi khi example dùng ngày cố định', () => {
    const bad = sample.replace("NOW() - INTERVAL 7 DAY", "'2026-12-01'");
    expect(() => loadSemantic(bad)).toThrow(/ngày cố định/);
  });

  it('chỉ chấp nhận dialect mysql', () => {
    const bad = sample.replace('dialect: mysql', 'dialect: postgres');
    expect(() => loadSemantic(bad)).toThrow(SemanticValidationError);
  });
});
