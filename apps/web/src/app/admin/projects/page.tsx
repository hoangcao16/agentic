'use client';

import type { DatasourceView, ProjectView } from '@arp/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { DatasourcePanel } from './datasource-panel';
import { formatDataAsOf } from './format';

/**
 * Quản lý dự án và datasource (chỉ admin) — CHECKLIST mục 1.A.
 * Spec: "Data model của app" (projects, datasources), "Độ mới dữ liệu".
 */
export default function AdminProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectView[] | null>(null);
  const [datasources, setDatasources] = useState<DatasourceView[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [p, d] = await Promise.all([
        api<ProjectView[]>('/admin/projects'),
        api<DatasourceView[]>('/admin/datasources'),
      ]);
      setProjects(p);
      setDatasources(d);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      setError(err instanceof Error ? err.message : 'Không tải được danh sách dự án');
    }
  }, [router]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <>
      <h1>Dự án</h1>
      {error && <p className="error">{error}</p>}
      {projects === null ? (
        !error && <p className="muted">Đang tải…</p>
      ) : projects.length === 0 ? (
        <p className="muted">Chưa có dự án nào. Tạo dự án đầu tiên ở form bên dưới.</p>
      ) : (
        projects.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            datasource={datasources.find((d) => d.projectId === p.id)}
            onChanged={reload}
          />
        ))
      )}
      <CreateProject onCreated={reload} />
    </>
  );
}

function ProjectCard({
  project,
  datasource,
  onChanged,
}: {
  project: ProjectView;
  datasource: DatasourceView | undefined;
  onChanged: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    const ok = window.confirm(
      `Xoá dự án "${project.name}"? Datasource, lịch sử câu hỏi và dashboard của dự án cũng bị xoá. Không hoàn tác được.`,
    );
    if (!ok) return;
    try {
      await api(`/admin/projects/${project.id}`, { method: 'DELETE' });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xoá được');
    }
  }

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 style={{ margin: 0 }}>
          {project.name} <span className="muted">· {project.slug}</span>
        </h2>
        <div>
          <button className="secondary" onClick={() => setEditing((e) => !e)}>
            {editing ? 'Đóng' : 'Sửa'}
          </button>{' '}
          <button className="secondary" onClick={remove}>
            Xoá
          </button>
        </div>
      </div>
      <p className="muted">
        {project.localOnly ? 'Chỉ dùng model nội bộ' : 'Dùng mọi model'} ·{' '}
        {project.monthlyBudgetUsd === null ? 'Không giới hạn ngân sách' : `Ngân sách $${project.monthlyBudgetUsd}/tháng`}{' '}
        · {formatDataAsOf(project.dataAsOf)}
      </p>
      {error && <p className="error">{error}</p>}
      {editing && (
        <EditProject
          project={project}
          onSaved={async () => {
            setEditing(false);
            await onChanged();
          }}
        />
      )}
      <DatasourcePanel projectId={project.id} datasource={datasource} onChanged={onChanged} />
    </div>
  );
}

function CreateProject({ onCreated }: { onCreated: () => Promise<unknown> }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [localOnly, setLocalOnly] = useState(false);
  const [budget, setBudget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/admin/projects', {
        method: 'POST',
        body: JSON.stringify({ name, slug, localOnly, monthlyBudgetUsd: budget ? Number(budget) : null }),
      });
      setName('');
      setSlug('');
      setLocalOnly(false);
      setBudget('');
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được dự án');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Tạo dự án</h2>
      <div className="row">
        <div>
          <label htmlFor="np-name">Tên dự án</label>
          <input
            id="np-name"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!slug || slug === toSlug(name)) setSlug(toSlug(e.target.value));
            }}
          />
        </div>
        <div>
          <label htmlFor="np-slug">Slug (khớp tên file semantic/&lt;slug&gt;.yaml)</label>
          <input id="np-slug" required pattern="[a-z0-9][a-z0-9-]{1,62}" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </div>
        <div>
          <label htmlFor="np-budget">Ngân sách USD/tháng (bỏ trống = không giới hạn)</label>
          <input id="np-budget" type="number" min="0" step="any" value={budget} onChange={(e) => setBudget(e.target.value)} />
        </div>
      </div>
      <LocalOnlyCheckbox checked={localOnly} onChange={setLocalOnly} />
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={busy}>
          {busy ? 'Đang tạo…' : 'Tạo dự án'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function EditProject({ project, onSaved }: { project: ProjectView; onSaved: () => Promise<unknown> }) {
  const [name, setName] = useState(project.name);
  const [localOnly, setLocalOnly] = useState(project.localOnly);
  const [budget, setBudget] = useState(project.monthlyBudgetUsd?.toString() ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, localOnly, monthlyBudgetUsd: budget ? Number(budget) : null }),
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ borderTop: '1px solid var(--line)', paddingTop: 12, marginBottom: 12 }}>
      <div className="row">
        <div>
          <label htmlFor={`ep-name-${project.id}`}>Tên dự án</label>
          <input id={`ep-name-${project.id}`} required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`ep-budget-${project.id}`}>Ngân sách USD/tháng</label>
          <input
            id={`ep-budget-${project.id}`}
            type="number"
            min="0"
            step="any"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
        </div>
      </div>
      <LocalOnlyCheckbox checked={localOnly} onChange={setLocalOnly} />
      <p className="muted">Slug không đổi được vì gắn với file semantic và cache.</p>
      <button type="submit" disabled={busy}>
        {busy ? 'Đang lưu…' : 'Lưu'}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function LocalOnlyCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label>
      <input
        type="checkbox"
        style={{ width: 'auto', marginRight: 8 }}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      Dữ liệu nhạy cảm: chỉ dùng model chạy nội bộ (local_only)
    </label>
  );
}

/** "Payment Gateway" → "payment-gateway"; bỏ dấu tiếng Việt. */
function toSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}
