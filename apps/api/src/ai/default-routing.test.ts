import { describe, expect, it } from 'vitest';
import { planDefaultRouting, type RoutableModel } from './default-routing';

/** Spec mục "AI provider, model và model routing", Lớp 3. CHECKLIST mục 0.B. */

const m = (id: string, providerId: string, tier: 'fast' | 'strong', cost: number, enabled = true): RoutableModel => ({
  id,
  providerId,
  tier,
  costInPer1m: cost,
  costOutPer1m: cost * 5,
  enabled,
});

const TASKS = ['intent', 'sql_generate', 'sql_repair', 'plan_deep', 'chart_pick', 'summarize'];

describe('planDefaultRouting', () => {
  const models = [
    m('fastA', 'anthropic', 'fast', 1),
    m('fastO', 'openai', 'fast', 0.5),
    m('strongA', 'anthropic', 'strong', 3),
    m('strongO', 'openai', 'strong', 2.5),
    m('strongG', 'google', 'strong', 1.25),
  ];

  it('đủ 6 task, theo đúng tier gợi ý', () => {
    const plan = planDefaultRouting(models, [], { overwrite: false });
    expect(plan.routings.map((r) => r.task).sort()).toEqual([...TASKS].sort());
    const byTask = Object.fromEntries(plan.routings.map((r) => [r.task, r]));
    expect(['fastA', 'fastO']).toContain(byTask.intent!.primaryModelId);
    expect(['strongA', 'strongO', 'strongG']).toContain(byTask.sql_generate!.primaryModelId);
  });

  it('model chính là model rẻ nhất của tier', () => {
    const plan = planDefaultRouting(models, [], { overwrite: false });
    const byTask = Object.fromEntries(plan.routings.map((r) => [r.task, r]));
    expect(byTask.intent!.primaryModelId).toBe('fastO');
    expect(byTask.sql_generate!.primaryModelId).toBe('strongG');
  });

  it('dự phòng cùng tier, ưu tiên khác provider với model chính, tối đa 2', () => {
    const plan = planDefaultRouting(models, [], { overwrite: false });
    const sql = plan.routings.find((r) => r.task === 'sql_generate')!;
    expect(sql.fallbackModelIds).toEqual(['strongO', 'strongA']);
    const intent = plan.routings.find((r) => r.task === 'intent')!;
    expect(intent.fallbackModelIds).toEqual(['fastA']);
  });

  it('dự phòng cùng provider chỉ được dùng khi không còn provider khác', () => {
    const plan = planDefaultRouting(
      [m('s1', 'anthropic', 'strong', 1), m('s2', 'anthropic', 'strong', 2), m('s3', 'openai', 'strong', 3)],
      [],
      { overwrite: false },
    );
    expect(plan.routings.find((r) => r.task === 'sql_generate')!.fallbackModelIds).toEqual(['s3', 's2']);
  });

  it('routing mặc định là routing chung (projectId null)', () => {
    const plan = planDefaultRouting(models, [], { overwrite: false });
    expect(plan.routings.every((r) => r.projectId === null)).toBe(true);
  });

  it('task đã cấu hình được giữ nguyên, trừ khi overwrite', () => {
    const keep = planDefaultRouting(models, ['intent', 'sql_generate'], { overwrite: false });
    expect(keep.routings.map((r) => r.task)).not.toContain('intent');
    expect(keep.skipped).toEqual([
      { task: 'intent', reason: 'Đã cấu hình, giữ nguyên' },
      { task: 'sql_generate', reason: 'Đã cấu hình, giữ nguyên' },
    ]);
    const over = planDefaultRouting(models, ['intent'], { overwrite: true });
    expect(over.routings.map((r) => r.task)).toContain('intent');
  });

  it('bỏ qua model đang tắt', () => {
    const plan = planDefaultRouting([m('fastOff', 'x', 'fast', 0.1, false), ...models], [], { overwrite: false });
    expect(JSON.stringify(plan.routings)).not.toContain('fastOff');
  });

  it('thiếu model tier strong → dùng tạm fast và cảnh báo', () => {
    const plan = planDefaultRouting([m('f1', 'a', 'fast', 1), m('f2', 'b', 'fast', 2)], [], { overwrite: false });
    expect(plan.routings.find((r) => r.task === 'sql_generate')!.primaryModelId).toBe('f1');
    expect(plan.warnings.join(' ')).toMatch(/strong/);
  });

  it('chỉ có một provider → cảnh báo dự phòng không cứu được khi provider đó gián đoạn', () => {
    const plan = planDefaultRouting([m('f1', 'a', 'fast', 1), m('s1', 'a', 'strong', 2)], [], { overwrite: false });
    expect(plan.warnings.join(' ')).toMatch(/một provider/);
  });

  it('chưa có model nào → không tạo routing, báo cần thêm model', () => {
    const plan = planDefaultRouting([], [], { overwrite: false });
    expect(plan.routings).toEqual([]);
    expect(plan.warnings.join(' ')).toMatch(/Chưa có model/);
  });

  it('cùng đầu vào cho cùng kết quả', () => {
    expect(planDefaultRouting(models, [], { overwrite: false })).toEqual(
      planDefaultRouting([...models].reverse(), [], { overwrite: false }),
    );
  });
});
