'use client';

import type { ConnectionTestResult, DatasourceView } from '@arp/contracts';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { formatDataAsOf } from './format';

interface Props {
  projectId: string;
  datasource: DatasourceView | undefined;
  onChanged: () => Promise<unknown>;
}

/**
 * Datasource của một dự án: bản clone MySQL (sau này là read-replica), user chỉ có quyền SELECT.
 * Mật khẩu chỉ được gửi lên, không bao giờ hiển thị lại.
 */
export function DatasourcePanel({ projectId, datasource, onChanged }: Props) {
  const [editing, setEditing] = useState(false);
  const [test, setTest] = useState<ConnectionTestResult | 'running' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!datasource) {
    return (
      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Datasource</h3>
        <p className="muted">Chưa có. Khai báo kết nối tới bản clone MySQL của dự án:</p>
        <DatasourceForm projectId={projectId} onSaved={onChanged} />
      </div>
    );
  }
  const ds = datasource;

  async function runTest() {
    setTest('running');
    try {
      setTest(await api<ConnectionTestResult>(`/admin/datasources/${ds.id}/test`, { method: 'POST', body: '{}' }));
    } catch (err) {
      setTest({ ok: false, latencyMs: 0, error: err instanceof Error ? err.message : 'Lỗi', warnings: [] });
    }
  }

  async function markSynced() {
    setError(null);
    try {
      await api(`/admin/datasources/${ds.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ lastSyncedAt: new Date().toISOString() }),
      });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được');
    }
  }

  async function remove() {
    if (!window.confirm('Xoá datasource? Dự án sẽ không hỏi đáp được cho tới khi khai báo lại.')) return;
    setError(null);
    try {
      await api(`/admin/datasources/${ds.id}`, { method: 'DELETE' });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xoá được');
    }
  }

  return (
    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Datasource</h3>
      <p>
        <code>
          {ds.username}@{ds.host}:{ds.port}/{ds.database}
        </code>{' '}
        <span className="muted">· MySQL · {formatDataAsOf(ds.lastSyncedAt)}</span>
      </p>
      <div>
        <button className="secondary" disabled={test === 'running'} onClick={runTest}>
          {test === 'running' ? 'Đang kết nối…' : 'Test kết nối'}
        </button>{' '}
        <button className="secondary" onClick={markSynced} title="Ghi nhận bản clone vừa được đồng bộ từ DB thật">
          Vừa đồng bộ xong
        </button>{' '}
        <button className="secondary" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Đóng' : 'Sửa'}
        </button>{' '}
        <button className="secondary" onClick={remove}>
          Xoá
        </button>
      </div>
      {test && test !== 'running' && <TestResult result={test} />}
      {error && <p className="error">{error}</p>}
      {editing && (
        <DatasourceForm
          projectId={projectId}
          existing={ds}
          onSaved={async () => {
            setEditing(false);
            setTest(null);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}

function TestResult({ result }: { result: ConnectionTestResult }) {
  if (!result.ok) return <p className="error">Không kết nối được: {result.error}</p>;
  return (
    <div style={{ marginTop: 8 }}>
      <p className="ok" style={{ margin: 0 }}>
        Kết nối được · {result.latencyMs} ms
        {result.warnings.length === 0 && ' · user chỉ có quyền đọc, MySQL đúng phiên bản'}
      </p>
      {result.warnings.length > 0 && (
        <ul className="error" style={{ margin: '4px 0 0', paddingLeft: 20 }}>
          {result.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DatasourceForm({
  projectId,
  existing,
  onSaved,
}: {
  projectId: string;
  existing?: DatasourceView;
  onSaved: () => Promise<unknown>;
}) {
  const [host, setHost] = useState(existing?.host ?? '');
  const [port, setPort] = useState(String(existing?.port ?? 3306));
  const [database, setDatabase] = useState(existing?.database ?? '');
  const [username, setUsername] = useState(existing?.username ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = existing?.id ?? `new-${projectId}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fields = { host: host.trim(), port: Number(port), database: database.trim(), username: username.trim() };
    try {
      if (existing) {
        await api(`/admin/datasources/${existing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ ...fields, ...(password ? { password } : {}) }),
        });
      } else {
        await api('/admin/datasources', {
          method: 'POST',
          body: JSON.stringify({ projectId, ...fields, password }),
        });
      }
      setPassword('');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ marginTop: 12 }}>
      <div className="row">
        <div style={{ flex: 2 }}>
          <label htmlFor={`ds-host-${id}`}>Host (không có http://)</label>
          <input id={`ds-host-${id}`} required value={host} onChange={(e) => setHost(e.target.value)} />
        </div>
        <div style={{ flex: 1 }}>
          <label htmlFor={`ds-port-${id}`}>Port</label>
          <input
            id={`ds-port-${id}`}
            type="number"
            min="1"
            max="65535"
            required
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
        </div>
        <div style={{ flex: 2 }}>
          <label htmlFor={`ds-db-${id}`}>Database</label>
          <input id={`ds-db-${id}`} required value={database} onChange={(e) => setDatabase(e.target.value)} />
        </div>
      </div>
      <div className="row">
        <div>
          <label htmlFor={`ds-user-${id}`}>User (chỉ có quyền SELECT)</label>
          <input id={`ds-user-${id}`} required value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`ds-pass-${id}`}>Mật khẩu{existing ? ' (bỏ trống = giữ nguyên)' : ''}</label>
          <input
            id={`ds-pass-${id}`}
            type="password"
            autoComplete="new-password"
            required={!existing}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <button type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : existing ? 'Lưu datasource' : 'Thêm datasource'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
