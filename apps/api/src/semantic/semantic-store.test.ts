import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SemanticLoadError, SemanticStore, type SemanticRepo, type VersionRow } from './semantic-store';

/**
 * Spec mục "Semantic layer" (quy trình bước 4–5) và "Cache" (khoá theo phiên bản semantic).
 * CHECKLIST mục 1.B.
 */

const SAMPLE = readFileSync(join(__dirname, '../../../../semantic/payment-gateway.yaml'), 'utf8');
const PROJECT = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';

function setup(files: Record<string, string> = { 'payment-gateway': SAMPLE }) {
  const versions: (VersionRow & { projectId: string; active: boolean })[] = [];
  const audits: { action: string; payload: object }[] = [];
  let fileReads = 0;
  const repo: SemanticRepo = {
    projectSlug: async (id) => (id === PROJECT ? 'payment-gateway' : null),
    activeVersion: async (id) => versions.find((v) => v.projectId === id && v.active) ?? null,
    createActiveVersion: async (id, yamlHash) => {
      for (const v of versions) if (v.projectId === id) v.active = false;
      const row = {
        projectId: id,
        version: versions.filter((v) => v.projectId === id).length + 1,
        yamlHash,
        loadedAt: new Date(),
        active: true,
      };
      versions.push(row);
      return row;
    },
    audit: async (_actor, action, _projectId, payload) => void audits.push({ action, payload }),
  };
  const read = async (slug: string) => {
    fileReads++;
    const f = files[slug];
    if (f === undefined) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return f;
  };
  const store = new SemanticStore(repo, read);
  return { store, versions, audits, files, reads: () => fileReads };
}

describe('SemanticStore.reload', () => {
  it('lần đầu nạp → tạo phiên bản 1', async () => {
    const { store, versions } = setup();
    const r = await store.reload('admin', PROJECT);
    expect(r).toMatchObject({ version: 1, changed: true });
    expect(versions).toHaveLength(1);
    expect(r.yamlHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('nội dung không đổi → không tạo phiên bản mới', async () => {
    const { store, versions, audits } = setup();
    await store.reload('admin', PROJECT);
    const r = await store.reload('admin', PROJECT);
    expect(r).toMatchObject({ version: 1, changed: false });
    expect(versions).toHaveLength(1);
    expect(audits.map((a) => a.action)).toEqual(['semantic.reload']);
  });

  it('nội dung đổi → phiên bản 2, hash đổi (cache cũ tự hết hiệu lực)', async () => {
    const { store, files } = setup();
    const v1 = await store.reload('admin', PROJECT);
    files['payment-gateway'] = SAMPLE.replace('label: Số người đăng ký mới', 'label: Người đăng ký mới');
    const v2 = await store.reload('admin', PROJECT);
    expect(v2).toMatchObject({ version: 2, changed: true });
    expect(v2.yamlHash).not.toBe(v1.yamlHash);
    expect((await store.getActive(PROJECT)).semantic.metrics.new_registrations?.label).toBe('Người đăng ký mới');
  });

  it('YAML sai → báo lỗi cụ thể, phiên bản đang dùng giữ nguyên', async () => {
    const { store, files, versions } = setup();
    await store.reload('admin', PROJECT);
    files['payment-gateway'] = SAMPLE.replace('transactions.user_id = users.id', 'transactions.user_id = users.uid');
    await expect(store.reload('admin', PROJECT)).rejects.toThrow(/users\.uid/);
    expect(versions).toHaveLength(1);
    expect((await store.getActive(PROJECT)).version).toBe(1);
  });

  it('trường project trong YAML phải trùng slug dự án', async () => {
    const { store, files } = setup();
    files['payment-gateway'] = SAMPLE.replace('project: payment-gateway', 'project: other-project');
    await expect(store.reload('admin', PROJECT)).rejects.toThrow(/other-project/);
  });

  it('không có file semantic/<slug>.yaml → báo rõ tên file cần tạo', async () => {
    const { store } = setup({});
    const err = await store.reload('admin', PROJECT).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SemanticLoadError);
    expect((err as Error).message).toContain('semantic/payment-gateway.yaml');
  });

  it('dự án không tồn tại → lỗi', async () => {
    const { store } = setup();
    await expect(store.reload('admin', '00000000-0000-4000-8000-000000000000')).rejects.toThrow(/Không tìm thấy dự án/);
  });

  it('audit log ghi phiên bản và hash, không ghi nội dung YAML', async () => {
    const { store, audits } = setup();
    await store.reload('admin', PROJECT);
    const payload = JSON.stringify(audits[0]?.payload);
    expect(payload).toContain('"version":1');
    expect(payload).not.toContain('Tài khoản khách hàng');
  });
});

describe('SemanticStore.getActive', () => {
  it('chưa nạp lần nào → tự nạp', async () => {
    const { store, versions } = setup();
    const a = await store.getActive(PROJECT);
    expect(a.version).toBe(1);
    expect(a.semantic.project).toBe('payment-gateway');
    expect(versions).toHaveLength(1);
  });

  it('lần gọi sau dùng bộ nhớ, không đọc lại file', async () => {
    const { store, reads } = setup();
    await store.getActive(PROJECT);
    await store.getActive(PROJECT);
    await store.getActive(PROJECT);
    expect(reads()).toBe(1);
  });

  it('file đổi mà chưa reload → vẫn dùng phiên bản đang chạy (không đổi lặng lẽ)', async () => {
    const { store, files } = setup();
    const before = await store.getActive(PROJECT);
    files['payment-gateway'] = SAMPLE.replace('label: Số người đăng ký mới', 'label: ĐÃ ĐỔI');
    const after = await store.getActive(PROJECT);
    expect(after.yamlHash).toBe(before.yamlHash);
    expect(after.semantic.metrics.new_registrations?.label).toBe('Số người đăng ký mới');
  });
});

describe('SemanticStore.status', () => {
  it('báo file trên đĩa có khớp phiên bản đang dùng không', async () => {
    const { store, files } = setup();
    await store.reload('admin', PROJECT);
    expect((await store.status(PROJECT)).inSync).toBe(true);
    files['payment-gateway'] = SAMPLE + '\n# đổi\n';
    const s = await store.status(PROJECT);
    expect(s.inSync).toBe(false);
    expect(s).toMatchObject({ projectSlug: 'payment-gateway', version: 1, metrics: 3, tables: 3 });
  });

  it('chưa nạp phiên bản nào → version null', async () => {
    const { store } = setup();
    expect((await store.status(PROJECT)).version).toBeNull();
  });
});
