'use client';

import {
  TASK_DEFAULT_TIER,
  TaskName,
  type AiModelView,
  type ApplyDefaultRoutingResult,
  type AiProviderView,
  type TaskRouting,
} from '@arp/contracts';
import { useState } from 'react';
import { api } from '@/lib/api';

const TASK_LABEL: Record<TaskName, string> = {
  intent: 'Phân loại câu hỏi, khớp certified metric',
  sql_generate: 'Sinh SQL',
  sql_repair: 'Sửa SQL sau lỗi',
  plan_deep: 'Lập kế hoạch (Phân tích sâu)',
  chart_pick: 'Chọn biểu đồ khi rule không quyết được',
  summarize: 'Tóm tắt insight',
};

const MAX_FALLBACKS = 2;

interface Props {
  providers: AiProviderView[];
  models: AiModelView[];
  routing: TaskRouting[];
  onChanged: () => Promise<unknown>;
}

/**
 * Lớp 3 — Routing mặc định theo task (project_id = null). Override theo dự án làm ở giai đoạn Mở rộng.
 * Fallback được gọi khi model chính lỗi 429, 5xx hoặc timeout; nên chọn khác provider.
 */
export function RoutingSection({ providers, models, routing, onChanged }: Props) {
  const enabled = models.filter((m) => m.enabled);
  const label = (m: AiModelView) =>
    `${providers.find((p) => p.id === m.providerId)?.name ?? '?'} · ${m.modelId} (${m.tier})`;

  return (
    <div className="card">
      <h2>3. Routing theo task</h2>
      {enabled.length > 0 && <ApplyDefaults onApplied={onChanged} />}
      {enabled.length === 0 ? (
        <p className="muted">Thêm ít nhất một model ở mục 2 trước.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Task</th>
              <th>Model chính</th>
              <th>Dự phòng</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {TaskName.options.map((task) => (
              <RoutingRow
                // Đổi key khi cấu hình đổi (ví dụ sau "Áp dụng mặc định") để dòng nạp lại giá trị mới.
                key={routingKey(task, routing.find((r) => r.task === task && r.projectId === null))}
                task={task}
                current={routing.find((r) => r.task === task && r.projectId === null)}
                models={enabled}
                label={label}
                onSaved={onChanged}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function RoutingRow({
  task,
  current,
  models,
  label,
  onSaved,
}: {
  task: TaskName;
  current: TaskRouting | undefined;
  models: AiModelView[];
  label: (m: AiModelView) => string;
  onSaved: () => Promise<unknown>;
}) {
  const [primary, setPrimary] = useState(current?.primaryModelId ?? '');
  const [fallbacks, setFallbacks] = useState<string[]>(current?.fallbackModelIds ?? []);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | { error: string }>('idle');

  const suggested = TASK_DEFAULT_TIER[task];
  const primaryModel = models.find((m) => m.id === primary);
  const dirty =
    primary !== (current?.primaryModelId ?? '') ||
    fallbacks.join() !== (current?.fallbackModelIds ?? []).join();

  const warnings: string[] = [];
  if (primaryModel && primaryModel.tier !== suggested) {
    warnings.push(`Spec gợi ý tier ${suggested} cho task này`);
  }
  if (primaryModel && fallbacks.some((id) => models.find((m) => m.id === id)?.providerId === primaryModel.providerId)) {
    warnings.push('Dự phòng cùng provider với model chính sẽ không cứu được khi provider đó gián đoạn');
  }

  function setFallback(index: number, id: string) {
    const next = [...fallbacks];
    if (id) next[index] = id;
    else next.splice(index, 1);
    setFallbacks(next.filter(Boolean));
    setState('idle');
  }

  async function save() {
    setState('saving');
    try {
      await api('/admin/task-routing', {
        method: 'PUT',
        body: JSON.stringify({ task, projectId: null, primaryModelId: primary, fallbackModelIds: fallbacks }),
      });
      setState('saved');
      await onSaved();
    } catch (err) {
      setState({ error: err instanceof Error ? err.message : 'Không lưu được' });
    }
  }

  const used = new Set([primary, ...fallbacks]);
  const options = (keep: string) => models.filter((m) => m.id === keep || !used.has(m.id));

  return (
    <tr>
      <td>
        {TASK_LABEL[task]}
        <div className="muted">
          <code>{task}</code> · gợi ý {suggested}
          {!current && ' · chưa cấu hình'}
        </div>
      </td>
      <td>
        <select
          aria-label={`Model chính cho ${TASK_LABEL[task]}`}
          value={primary}
          onChange={(e) => {
            setPrimary(e.target.value);
            setFallbacks((f) => f.filter((id) => id !== e.target.value));
            setState('idle');
          }}
        >
          <option value="">— chọn model —</option>
          {options(primary).map((m) => (
            <option key={m.id} value={m.id}>
              {label(m)}
            </option>
          ))}
        </select>
        {warnings.map((w) => (
          <div key={w} className="muted">
            ⚠ {w}
          </div>
        ))}
      </td>
      <td>
        {Array.from({ length: Math.min(fallbacks.length + 1, MAX_FALLBACKS) }, (_, i) => (
          <select
            key={i}
            aria-label={`Dự phòng ${i + 1} cho ${TASK_LABEL[task]}`}
            style={{ marginBottom: 4 }}
            value={fallbacks[i] ?? ''}
            disabled={!primary}
            onChange={(e) => setFallback(i, e.target.value)}
          >
            <option value="">{i === 0 ? '— không có —' : '— thêm dự phòng —'}</option>
            {options(fallbacks[i] ?? '').map((m) => (
              <option key={m.id} value={m.id}>
                {label(m)}
              </option>
            ))}
          </select>
        ))}
      </td>
      <td>
        <button disabled={!primary || !dirty || state === 'saving'} onClick={save}>
          {state === 'saving' ? 'Đang lưu…' : 'Lưu'}
        </button>
        {state === 'saved' && !dirty && <div className="ok">Đã lưu</div>}
        {typeof state === 'object' && <div className="error">{state.error}</div>}
      </td>
    </tr>
  );
}

function routingKey(task: TaskName, r: TaskRouting | undefined): string {
  return r ? `${task}:${r.primaryModelId}:${r.fallbackModelIds.join(',')}` : `${task}:none`;
}

/** Điền routing mặc định: model rẻ nhất của tier gợi ý, dự phòng ưu tiên khác provider. */
function ApplyDefaults({ onApplied }: { onApplied: () => Promise<unknown> }) {
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApplyDefaultRoutingResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function apply() {
    if (overwrite && !window.confirm('Ghi đè routing của mọi task, kể cả task đã cấu hình tay?')) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await api<ApplyDefaultRoutingResult>('/admin/task-routing/apply-defaults', {
        method: 'POST',
        body: JSON.stringify({ overwrite }),
      });
      setResult(res);
      await onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không áp dụng được');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <p className="muted">
        Tự chọn model rẻ nhất đúng tier gợi ý cho từng task, kèm tối đa 2 dự phòng ưu tiên khác provider.
      </p>
      <button className="secondary" disabled={busy} onClick={apply}>
        {busy ? 'Đang áp dụng…' : 'Áp dụng routing mặc định'}
      </button>{' '}
      <label style={{ display: 'inline' }}>
        <input
          type="checkbox"
          style={{ width: 'auto', margin: '0 6px 0 12px' }}
          checked={overwrite}
          onChange={(e) => setOverwrite(e.target.checked)}
        />
        Ghi đè cả task đã cấu hình
      </label>
      {result && (
        <div style={{ marginTop: 8 }}>
          <p className="ok" style={{ margin: 0 }}>
            Đã áp dụng cho {result.applied.length} task
            {result.skipped.length > 0 && `, giữ nguyên ${result.skipped.length} task đã cấu hình`}.
          </p>
          {result.warnings.map((w) => (
            <p key={w} className="error" style={{ margin: '4px 0 0' }}>
              ⚠ {w}
            </p>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
