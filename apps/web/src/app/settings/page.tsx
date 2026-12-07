'use client';

import type { AiProviderType, AiProviderView, ConnectionTestResult } from '@arp/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';

const TYPES: { value: AiProviderType; label: string }[] = [
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'google', label: 'Google' },
  { value: 'openai_compatible', label: 'OpenAI-compatible (Azure, vLLM, Ollama)' },
];

/** Trang Settings (chỉ admin). Key chỉ được gửi lên, không bao giờ hiển thị lại: FE chỉ thấy keyHint. */
export default function SettingsPage() {
  const router = useRouter();
  const [providers, setProviders] = useState<AiProviderView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tests, setTests] = useState<Record<string, ConnectionTestResult | 'running'>>({});

  const load = useCallback(async () => {
    try {
      setProviders(await api<AiProviderView[]>('/admin/ai-providers'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      setError(err instanceof Error ? err.message : 'Không tải được danh sách');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function test(id: string) {
    setTests((t) => ({ ...t, [id]: 'running' }));
    try {
      const res = await api<ConnectionTestResult>(`/admin/ai-providers/${id}/test`, {
        method: 'POST',
        body: '{}',
      });
      setTests((t) => ({ ...t, [id]: res }));
    } catch (err) {
      setTests((t) => ({
        ...t,
        [id]: { ok: false, latencyMs: 0, error: err instanceof Error ? err.message : 'Lỗi' },
      }));
    }
  }

  return (
    <>
      <h1>Cài đặt AI</h1>
      {error && <p className="error">{error}</p>}

      <div className="card">
        <h2>Provider</h2>
        {providers.length === 0 ? (
          <p className="muted">Chưa có provider nào.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Tên</th>
                <th>Loại</th>
                <th>Key</th>
                <th>Nội bộ</th>
                <th>Kết nối</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => {
                const t = tests[p.id];
                return (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.type}</td>
                    <td>
                      <code>{p.keyHint}</code>
                    </td>
                    <td>{p.isLocal ? 'Có' : '—'}</td>
                    <td>
                      <button className="secondary" disabled={t === 'running'} onClick={() => test(p.id)}>
                        Test
                      </button>{' '}
                      {t && t !== 'running' && (
                        <span className={t.ok ? 'ok' : 'error'}>
                          {t.ok ? `OK · ${t.latencyMs} ms` : t.error}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <AddProvider onAdded={load} />
      <p className="muted">
        Model, tier, giá và routing theo task đã có API (<code>/admin/ai-models</code>,{' '}
        <code>/admin/task-routing</code>); giao diện thêm sau.
      </p>
    </>
  );
}

function AddProvider({ onAdded }: { onAdded: () => Promise<unknown> }) {
  const [name, setName] = useState('');
  const [type, setType] = useState<AiProviderType>('anthropic');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isLocal, setIsLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/admin/ai-providers', {
        method: 'POST',
        body: JSON.stringify({ name, type, apiKey, isLocal, ...(baseUrl ? { baseUrl } : {}) }),
      });
      setName('');
      setBaseUrl('');
      setApiKey('');
      setIsLocal(false);
      await onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Thêm provider</h2>
      <div className="row">
        <div>
          <label htmlFor="name">Tên</label>
          <input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="type">Loại</label>
          <select id="type" value={type} onChange={(e) => setType(e.target.value as AiProviderType)}>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label htmlFor="baseUrl">Base URL {type === 'openai_compatible' ? '(bắt buộc)' : '(tuỳ chọn)'}</label>
      <input
        id="baseUrl"
        type="url"
        required={type === 'openai_compatible'}
        value={baseUrl}
        onChange={(e) => setBaseUrl(e.target.value)}
      />
      <label htmlFor="apiKey">API key</label>
      <input
        id="apiKey"
        type="password"
        autoComplete="off"
        required
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />
      <label>
        <input
          type="checkbox"
          style={{ width: 'auto', marginRight: 8 }}
          checked={isLocal}
          onChange={(e) => setIsLocal(e.target.checked)}
        />
        Model chạy nội bộ (được dùng cho dự án local_only)
      </label>
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
