import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AllModelsFailedError,
  isRetryable,
  ModelCaller,
  ModelRouter,
  NoModelAvailableError,
  ResolvedModel,
  safeErrorMessage,
  UsageRecord,
} from './model-router';

const schema = z.object({ answer: z.string() });

function model(id: string, extra: Partial<ResolvedModel> = {}): ResolvedModel {
  return {
    id,
    modelId: `model-${id}`,
    providerId: `provider-${id}`,
    providerType: 'openai',
    isLocal: false,
    costInPer1m: 3,
    costOutPer1m: 15,
    ...extra,
  };
}

function httpError(statusCode: number): Error {
  return Object.assign(new Error(`HTTP ${statusCode}`), { name: 'APICallError', statusCode });
}

/** Caller giả: mỗi model trả kết quả hoặc ném lỗi theo kịch bản. */
function scriptedCaller(script: Record<string, Error | string>): ModelCaller & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async generateObject(m) {
      calls.push(m.id);
      const outcome = script[m.id];
      if (outcome instanceof Error) throw outcome;
      return { object: { answer: outcome ?? 'ok' }, tokensIn: 1000, tokensOut: 200 } as never;
    },
  };
}

function setup(models: ResolvedModel[], script: Record<string, Error | string>) {
  const usage: UsageRecord[] = [];
  const caller = scriptedCaller(script);
  const router = new ModelRouter(
    { candidates: async () => models },
    caller,
    { record: async (u) => void usage.push(u) },
    { timeoutMs: 1000 },
  );
  const run = (extra: { localOnly?: boolean } = {}) =>
    router.generate({ task: 'intent', projectId: 'p1', schema, system: 's', prompt: 'p', ...extra });
  return { run, usage, caller };
}

describe('ModelRouter', () => {
  it('dùng model chính khi chạy được', async () => {
    const { run, usage, caller } = setup([model('a'), model('b')], { a: 'from-a' });
    const res = await run();
    expect(res.object).toEqual({ answer: 'from-a' });
    expect(res.fallbacksUsed).toBe(0);
    expect(caller.calls).toEqual(['a']);
    expect(usage).toHaveLength(1);
    expect(usage[0]?.ok).toBe(true);
  });

  it('tính chi phí theo giá trên 1M token', async () => {
    const { run } = setup([model('a')], { a: 'x' });
    // 1000 * 3 / 1e6 + 200 * 15 / 1e6 = 0.003 + 0.003
    expect((await run()).costUsd).toBeCloseTo(0.006, 9);
  });

  it.each([429, 500, 503])('chuyển sang model dự phòng khi lỗi %i', async (status) => {
    const { run, usage, caller } = setup([model('a'), model('b')], { a: httpError(status), b: 'from-b' });
    const res = await run();
    expect(res.object).toEqual({ answer: 'from-b' });
    expect(res.fallbacksUsed).toBe(1);
    expect(caller.calls).toEqual(['a', 'b']);
    expect(usage.map((u) => u.ok)).toEqual([false, true]);
  });

  it('chuyển sang model dự phòng khi timeout', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    const { run } = setup([model('a'), model('b')], { a: timeout, b: 'from-b' });
    expect((await run()).object).toEqual({ answer: 'from-b' });
  });

  it('dừng ngay với lỗi không đáng thử lại (400, 401)', async () => {
    const { run, caller } = setup([model('a'), model('b')], { a: httpError(401), b: 'from-b' });
    await expect(run()).rejects.toThrow('HTTP 401');
    expect(caller.calls).toEqual(['a']);
  });

  it('báo AllModelsFailedError khi mọi model đều lỗi', async () => {
    const { run, usage } = setup([model('a'), model('b')], { a: httpError(500), b: httpError(429) });
    await expect(run()).rejects.toBeInstanceOf(AllModelsFailedError);
    expect(usage).toHaveLength(2);
    expect(usage.every((u) => !u.ok)).toBe(true);
  });

  it('báo NoModelAvailableError khi chưa cấu hình routing', async () => {
    const { run } = setup([], {});
    await expect(run()).rejects.toBeInstanceOf(NoModelAvailableError);
  });

  it('dự án local_only chỉ dùng model nội bộ', async () => {
    const { run, caller } = setup([model('cloud'), model('local', { isLocal: true })], { local: 'from-local' });
    const res = await run({ localOnly: true });
    expect(res.model.id).toBe('local');
    expect(caller.calls).toEqual(['local']);
  });

  it('dự án local_only không có model nội bộ thì báo lỗi, không gọi cloud', async () => {
    const { run, caller } = setup([model('cloud')], { cloud: 'x' });
    await expect(run({ localOnly: true })).rejects.toBeInstanceOf(NoModelAvailableError);
    expect(caller.calls).toEqual([]);
  });

  it('không ghi API key vào llm_usage.error', async () => {
    const leaky = Object.assign(new Error('bad key sk-ant-api03-SECRETSECRET'), { statusCode: 500 });
    const { run, usage } = setup([model('a'), model('b')], { a: leaky, b: 'ok' });
    await run();
    expect(usage[0]?.error).not.toContain('SECRETSECRET');
  });
});

describe('isRetryable', () => {
  it('phân loại lỗi đúng', () => {
    expect(isRetryable(httpError(429))).toBe(true);
    expect(isRetryable(httpError(502))).toBe(true);
    expect(isRetryable(httpError(400))).toBe(false);
    expect(isRetryable(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe(true);
    expect(isRetryable('not an error')).toBe(false);
  });
});

describe('safeErrorMessage', () => {
  it('che chuỗi giống API key', () => {
    expect(safeErrorMessage(new Error('key AIzaSyABCDEFGHIJ failed'))).toBe('Error: key AIza*** failed');
  });
});
