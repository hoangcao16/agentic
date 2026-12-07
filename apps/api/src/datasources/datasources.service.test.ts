import { randomBytes } from 'node:crypto';
import { DatasourceView } from '@arp/contracts';
import type { Datasource } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { SecretBox } from '../common/crypto/secret-box';
import type { SecretBoxService } from '../common/crypto/secret-box.service';
import type { PrismaService } from '../prisma/prisma.service';
import { DatasourcesService } from './datasources.service';
import type { DatasourceProbe, ProbeTarget } from './mysql-probe';

/** CHECKLIST mục 1.A: mật khẩu DB mã hoá bằng SecretBox, không bao giờ quay lại FE hay vào log. */

const PASSWORD = 'reader-P@ss-FAKE-test-7731';
const PROJECT_ID = '3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f6a';
const box = new SecretBox(randomBytes(32).toString('base64'));

function setup(probeImpl?: (t: ProbeTarget) => Promise<{ version: string; grants: string[] }>) {
  const rows: Datasource[] = [];
  const audits: unknown[] = [];
  const probed: ProbeTarget[] = [];
  const prisma = {
    project: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === PROJECT_ID ? { id: PROJECT_ID } : null) },
    datasource: {
      findMany: async () => rows,
      findUnique: async ({ where }: { where: { id: string } }) => rows.find((r) => r.id === where.id) ?? null,
      create: async ({ data }: { data: Omit<Datasource, 'id' | 'lastSyncedAt'> }) => {
        const row: Datasource = { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', lastSyncedAt: null, ...data };
        rows.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Datasource> }) => {
        const i = rows.findIndex((r) => r.id === where.id);
        const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
        rows[i] = { ...rows[i]!, ...clean };
        return rows[i]!;
      },
      delete: async () => undefined,
    },
    auditLog: { create: async ({ data }: { data: unknown }) => void audits.push(data) },
  } as unknown as PrismaService;
  const probe: DatasourceProbe = {
    probe: async (t) => {
      probed.push(t);
      return probeImpl ? probeImpl(t) : { version: '8.4.3', grants: ['GRANT SELECT ON `sample_shop`.* TO `r`@`%`'] };
    },
  };
  const svc = new DatasourcesService(prisma, box as SecretBoxService, probe);
  return { svc, rows, audits, probed };
}

const input = {
  projectId: PROJECT_ID,
  host: 'mysql.local',
  port: 3306,
  database: 'sample_shop',
  username: 'arp_reader',
  password: PASSWORD,
};

function expectNoPassword(value: unknown, encrypted?: string) {
  const json = JSON.stringify(value);
  expect(json).not.toContain(PASSWORD);
  expect(json).not.toContain('FAKE-test');
  expect(json.toLowerCase()).not.toContain('encryptedpassword');
  if (encrypted) expect(json).not.toContain(encrypted);
}

describe('DatasourcesService — mật khẩu', () => {
  it('create: lưu mật khẩu đã mã hoá, giải mã ra đúng', async () => {
    const { svc, rows } = setup();
    await svc.create('actor', input);
    expect(rows[0]!.encryptedPassword).not.toContain(PASSWORD);
    expect(box.decrypt(rows[0]!.encryptedPassword)).toBe(PASSWORD);
  });

  it('create/list/update: response không có mật khẩu hay bản mã, đúng schema DatasourceView', async () => {
    const { svc, rows } = setup();
    const created = await svc.create('actor', input);
    const listed = await svc.list();
    const updated = await svc.update('actor', created.id, { host: 'mysql2.local' });
    for (const v of [created, ...listed, updated]) {
      expect(DatasourceView.safeParse(v).success).toBe(true);
      expectNoPassword(v, rows[0]!.encryptedPassword);
    }
  });

  it('update không gửi password → giữ mật khẩu cũ', async () => {
    const { svc, rows } = setup();
    const created = await svc.create('actor', input);
    const before = rows[0]!.encryptedPassword;
    await svc.update('actor', created.id, { port: 3307 });
    expect(rows[0]!.encryptedPassword).toBe(before);
  });

  it('update đổi password → mã hoá lại, audit chỉ ghi passwordChanged', async () => {
    const { svc, rows, audits } = setup();
    const created = await svc.create('actor', { ...input, password: 'old-pass-1111' });
    await svc.update('actor', created.id, { password: PASSWORD });
    expect(box.decrypt(rows[0]!.encryptedPassword)).toBe(PASSWORD);
    expectNoPassword(audits);
    expect(JSON.stringify(audits)).not.toContain('old-pass');
    expect(JSON.stringify(audits)).toContain('"passwordChanged":true');
  });

  it('lastSyncedAt: ghi nhận và trả về dạng ISO', async () => {
    const { svc } = setup();
    const created = await svc.create('actor', input);
    const v = await svc.update('actor', created.id, { lastSyncedAt: '2026-12-08T01:00:00.000Z' });
    expect(v.lastSyncedAt).toBe('2026-12-08T01:00:00.000Z');
  });

  it('create cho dự án không tồn tại → lỗi', async () => {
    const { svc } = setup();
    await expect(svc.create('actor', { ...input, projectId: '00000000-0000-4000-8000-000000000000' })).rejects.toThrow(
      /Không tìm thấy dự án/,
    );
  });
});

describe('DatasourcesService.test — test kết nối', () => {
  it('giải mã mật khẩu để kết nối, không trả mật khẩu trong kết quả', async () => {
    const { svc, probed } = setup();
    const created = await svc.create('actor', input);
    const res = await svc.test(created.id);
    expect(probed[0]!.password).toBe(PASSWORD);
    expect(res.ok).toBe(true);
    expect(res.warnings).toEqual([]);
    expectNoPassword(res);
  });

  it('user có quyền ghi và MySQL 5.7 → ok nhưng có cảnh báo', async () => {
    const { svc } = setup(async () => ({
      version: '5.7.44',
      grants: ['GRANT SELECT, INSERT, DELETE ON `sample_shop`.* TO `r`@`%`'],
    }));
    const created = await svc.create('actor', input);
    const res = await svc.test(created.id);
    expect(res.ok).toBe(true);
    expect(res.warnings).toHaveLength(2);
    expect(res.warnings.join(' ')).toContain('INSERT');
  });

  it('kết nối lỗi → ok false, thông báo lỗi đã che mật khẩu', async () => {
    const { svc } = setup(async () => {
      throw new Error(`Access denied for user 'arp_reader' (using password: ${PASSWORD})`);
    });
    const created = await svc.create('actor', input);
    const res = await svc.test(created.id);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Access denied');
    expectNoPassword(res);
  });
});
