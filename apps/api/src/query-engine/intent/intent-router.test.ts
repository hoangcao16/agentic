import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Intent } from '@arp/contracts';
import { loadSemantic } from '@arp/semantic-schema';
import { describe, expect, it } from 'vitest';
import type { RouteRequest } from '../../ai/model-router';
import { IntentRouter, type IntentModel } from './intent-router';

/** Spec mục "Query engine / 1. Intent router". CHECKLIST mục 1.E. */

const { semantic, hash } = loadSemantic(
  readFileSync(join(__dirname, '../../../../../semantic/payment-gateway.yaml'), 'utf8'),
);
const PROJECT = 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e';
const NOW = new Date('2026-12-08T03:00:00Z');

function setup(answer: Intent) {
  const calls: RouteRequest<never>[] = [];
  const model: IntentModel = {
    generate: async (req) => {
      calls.push(req as RouteRequest<never>);
      return {
        object: answer,
        model: { id: 'm1', modelId: 'fast-model', providerId: 'p1', providerType: 'openai', isLocal: false, costInPer1m: 0, costOutPer1m: 0 },
        tokensIn: 900,
        tokensOut: 40,
        costUsd: 0.0002,
        latencyMs: 350,
        fallbacksUsed: 0,
      } as never;
    },
  };
  const router = new IntentRouter(
    { getActive: async () => ({ projectId: PROJECT, version: 3, yamlHash: hash, semantic }) },
    model,
    () => NOW,
  );
  const route = (question = 'Doanh số 7 ngày qua', localOnly = false) =>
    router.route({ projectId: PROJECT, question, questionId: 'q1', localOnly });
  return { route, calls };
}

describe('IntentRouter — gọi model', () => {
  it('dùng task intent, truyền projectId, questionId, localOnly và schema Intent', async () => {
    const { route, calls } = setup({ type: 'out_of_scope', reason: 'x' });
    await route('câu hỏi', true);
    expect(calls[0]).toMatchObject({ task: 'intent', projectId: PROJECT, questionId: 'q1', localOnly: true });
  });

  it('câu hỏi chỉ nằm trong prompt người dùng, bọc thẻ <user_question>', async () => {
    const { route, calls } = setup({ type: 'out_of_scope', reason: 'x' });
    await route('Doanh số tuần này theo kênh');
    expect(calls[0]!.prompt).toContain('<user_question>\nDoanh số tuần này theo kênh\n</user_question>');
    expect(calls[0]!.system).not.toContain('Doanh số tuần này theo kênh');
  });

  it('trả kèm thông tin model, token, chi phí, độ trễ và phiên bản semantic', async () => {
    const { route } = setup({ type: 'out_of_scope', reason: 'x' });
    const r = await route();
    expect(r.usage).toEqual({ model: 'fast-model', tokens: 940, costUsd: 0.0002, latencyMs: 350 });
    expect(r.semantic).toEqual({ version: 3, yamlHash: hash });
  });
});

describe('IntentRouter — metric', () => {
  it('metric hợp lệ → ghép SQL certified, không cần sinh SQL', async () => {
    const { route } = setup({
      type: 'metric',
      metric: 'successful_revenue',
      dimension: 'channel',
      filters: [],
      timeRange: { unit: 'day', last: 7, includeCurrent: true },
    });
    const r = await route();
    expect(r.kind).toBe('metric');
    if (r.kind !== 'metric') return;
    expect(r.plan.certified).toBe(true);
    expect(r.plan.metric).toBe('successful_revenue');
    expect(r.plan.sql).toContain('SUM(amount) AS value');
    expect(r.plan.sql).toContain('CURDATE() - INTERVAL 6 DAY');
  });

  it('metric không tồn tại (model bịa) → chuyển sang free_sql, ghi lý do', async () => {
    const { route } = setup({ type: 'metric', metric: 'profit_margin', filters: [] });
    const r = await route();
    expect(r.kind).toBe('free_sql');
    if (r.kind !== 'free_sql') return;
    expect(r.downgradedFrom).toMatch(/profit_margin/);
  });

  it('dimension không cho phép → free_sql', async () => {
    const { route } = setup({ type: 'metric', metric: 'new_registrations', dimension: 'status', filters: [] });
    expect((await route()).kind).toBe('free_sql');
  });

  it('lọc cột metric đã cố định (status = failed trên doanh số thành công) → free_sql, không ra số 0', async () => {
    const { route } = setup({
      type: 'metric',
      metric: 'successful_revenue',
      filters: [{ field: 'status', op: '=', values: ['failed'] }],
    });
    expect((await route()).kind).toBe('free_sql');
  });

  it('lọc cột PII → out_of_scope, không chuyển sang SQL tự do', async () => {
    const { route } = setup({
      type: 'metric',
      metric: 'new_registrations',
      filters: [{ field: 'email', op: '=', values: ['a@example.com'] }],
    });
    const r = await route();
    expect(r.kind).toBe('out_of_scope');
  });

  it('khoảng thời gian của free_sql được giữ lại khi chuyển hướng', async () => {
    const { route } = setup({
      type: 'metric',
      metric: 'profit_margin',
      filters: [],
      timeRange: { unit: 'month', last: 1, includeCurrent: false },
    });
    const r = await route();
    if (r.kind !== 'free_sql') throw new Error('expected free_sql');
    expect(r.timeRange).toEqual({ unit: 'month', last: 1, includeCurrent: false });
  });
});

describe('IntentRouter — các loại khác', () => {
  it('free_sql giữ nguyên timeRange', async () => {
    const { route } = setup({ type: 'free_sql', timeRange: { unit: 'week', last: 2, includeCurrent: true } });
    const r = await route();
    expect(r).toMatchObject({ kind: 'free_sql', timeRange: { unit: 'week', last: 2, includeCurrent: true } });
  });

  it('clarify trả câu hỏi lại và các lựa chọn', async () => {
    const { route } = setup({ type: 'clarify', questionToUser: 'Bạn muốn xem khoảng thời gian nào?', options: ['7 ngày qua', 'Tháng này'] });
    const r = await route('Doanh số thế nào?');
    expect(r).toMatchObject({ kind: 'clarify', questionToUser: 'Bạn muốn xem khoảng thời gian nào?', options: ['7 ngày qua', 'Tháng này'] });
  });

  it('out_of_scope trả lý do', async () => {
    const { route } = setup({ type: 'out_of_scope', reason: 'Câu hỏi không liên quan dữ liệu dự án' });
    expect(await route('Thời tiết hôm nay?')).toMatchObject({ kind: 'out_of_scope', reason: 'Câu hỏi không liên quan dữ liệu dự án' });
  });
});
