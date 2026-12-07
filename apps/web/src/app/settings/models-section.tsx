'use client';

import type { AiModelView, AiProviderView, ModelTier } from '@arp/contracts';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';

interface Props {
  providers: AiProviderView[];
  models: AiModelView[];
  onChanged: () => Promise<unknown>;
}

const usd = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;

/** Lớp 2 — Model: tier, giá trên 1M token, context window. */
export function ModelsSection({ providers, models, onChanged }: Props) {
  const providerName = (id: string) => providers.find((p) => p.id === id)?.name ?? '?';
  const [error, setError] = useState<string | null>(null);

  async function remove(m: AiModelView) {
    if (!window.confirm(`Xoá model ${m.modelId}?`)) return;
    setError(null);
    try {
      await api(`/admin/ai-models/${m.id}`, { method: 'DELETE' });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xoá được');
    }
  }

  return (
    <>
      <div className="card">
        <h2>2. Model</h2>
        {models.length === 0 ? (
          <p className="muted">Chưa có model nào.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Provider</th>
                <th>Model</th>
                <th>Tier</th>
                <th>Giá vào / 1M</th>
                <th>Giá ra / 1M</th>
                <th>Context</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {models.map((m) => (
                <tr key={m.id}>
                  <td>{providerName(m.providerId)}</td>
                  <td>
                    <code>{m.modelId}</code>
                    {!m.enabled && <span className="muted"> (tắt)</span>}
                  </td>
                  <td>{m.tier}</td>
                  <td>{usd(m.costInPer1m)}</td>
                  <td>{usd(m.costOutPer1m)}</td>
                  <td>{m.contextWindow.toLocaleString('vi-VN')}</td>
                  <td>
                    <button className="secondary" onClick={() => remove(m)}>
                      Xoá
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {error && <p className="error">{error}</p>}
      </div>
      {providers.length > 0 && <AddModel providers={providers} onAdded={onChanged} />}
    </>
  );
}

function AddModel({ providers, onAdded }: { providers: AiProviderView[]; onAdded: () => Promise<unknown> }) {
  const [providerId, setProviderId] = useState(providers[0]?.id ?? '');
  const [modelId, setModelId] = useState('');
  const [tier, setTier] = useState<ModelTier>('fast');
  const [costIn, setCostIn] = useState('');
  const [costOut, setCostOut] = useState('');
  const [contextWindow, setContextWindow] = useState('');
  const [structured, setStructured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/admin/ai-models', {
        method: 'POST',
        body: JSON.stringify({
          providerId,
          modelId: modelId.trim(),
          tier,
          costInPer1m: Number(costIn),
          costOutPer1m: Number(costOut),
          contextWindow: Number(contextWindow),
          supportsStructuredOutput: structured,
        }),
      });
      setModelId('');
      setCostIn('');
      setCostOut('');
      setContextWindow('');
      await onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Thêm hoặc cập nhật model</h2>
      <p className="muted">Cùng provider và cùng tên model thì ghi đè cấu hình cũ.</p>
      <div className="row">
        <div>
          <label htmlFor="m-provider">Provider</label>
          <select id="m-provider" value={providerId} onChange={(e) => setProviderId(e.target.value)}>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="m-id">Tên model (đúng như provider đặt)</label>
          <input id="m-id" required value={modelId} onChange={(e) => setModelId(e.target.value)} />
        </div>
        <div>
          <label htmlFor="m-tier">Tier</label>
          <select id="m-tier" value={tier} onChange={(e) => setTier(e.target.value as ModelTier)}>
            <option value="fast">fast — task nhẹ, rẻ</option>
            <option value="strong">strong — sinh SQL, lập kế hoạch</option>
          </select>
        </div>
      </div>
      <div className="row">
        <div>
          <label htmlFor="m-in">Giá input, USD / 1M token</label>
          <input id="m-in" type="number" min="0" step="any" required value={costIn} onChange={(e) => setCostIn(e.target.value)} />
        </div>
        <div>
          <label htmlFor="m-out">Giá output, USD / 1M token</label>
          <input id="m-out" type="number" min="0" step="any" required value={costOut} onChange={(e) => setCostOut(e.target.value)} />
        </div>
        <div>
          <label htmlFor="m-ctx">Context window (token)</label>
          <input id="m-ctx" type="number" min="1" step="1" required value={contextWindow} onChange={(e) => setContextWindow(e.target.value)} />
        </div>
      </div>
      <label>
        <input
          type="checkbox"
          style={{ width: 'auto', marginRight: 8 }}
          checked={structured}
          onChange={(e) => setStructured(e.target.checked)}
        />
        Hỗ trợ structured output
      </label>
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu model'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
