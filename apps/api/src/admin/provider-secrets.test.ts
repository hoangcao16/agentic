import { randomBytes } from 'node:crypto';
import { AiProviderView } from '@arp/contracts';
import type { AiProvider } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { SecretBox } from '../common/crypto/secret-box';
import type { SecretBoxService } from '../common/crypto/secret-box.service';
import type { AiSdkModelCaller } from '../ai/ai-sdk';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminAiService, toProviderView } from './admin-ai.service';

/**
 * Cổng 1: key không lộ ra FE. Spec mục "Secrets": API không bao giờ trả credential về FE.
 * Kiểm tra trên dữ liệu thật của service (Prisma giả), không chỉ trên hàm map.
 */

const API_KEY = 'sk-ant-api03-THIS-IS-A-FAKE-TEST-KEY-9f3a';
const box = new SecretBox(randomBytes(32).toString('base64'));

function providerRow(overrides: Partial<AiProvider> = {}): AiProvider {
  return {
    id: '2c5d8e1f-3a4b-4c6d-8e9f-0a1b2c3d4e5f',
    name: 'Anthropic chính',
    type: 'anthropic',
    baseUrl: null,
    encryptedKey: box.encrypt(API_KEY),
    keyHint: 'sk-…9f3a',
    isLocal: false,
    enabled: true,
    createdAt: new Date('2026-12-08T00:00:00Z'),
    ...overrides,
  };
}

/** Prisma giả: ghi lại dữ liệu được lưu, trả lại như DB thật. */
function fakePrisma() {
  const saved: AiProvider[] = [];
  const audits: unknown[] = [];
  const prisma = {
    aiProvider: {
      findMany: async () => saved,
      findUnique: async ({ where }: { where: { id: string } }) => saved.find((p) => p.id === where.id) ?? null,
      create: async ({ data }: { data: Omit<AiProvider, 'id' | 'createdAt' | 'enabled'> }) => {
        const row = providerRow({ ...data, id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' });
        saved.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<AiProvider> }) => {
        const i = saved.findIndex((p) => p.id === where.id);
        saved[i] = { ...saved[i]!, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
        return saved[i]!;
      },
    },
    auditLog: { create: async ({ data }: { data: unknown }) => void audits.push(data) },
  };
  return { prisma: prisma as unknown as PrismaService, saved, audits };
}

function service() {
  const { prisma, saved, audits } = fakePrisma();
  const svc = new AdminAiService(prisma, box as SecretBoxService, {} as AiSdkModelCaller);
  return { svc, saved, audits };
}

/** Mọi dạng key có thể lộ: nguyên văn, phần thân, bản mã. */
function expectNoSecret(value: unknown, encrypted?: string) {
  const json = JSON.stringify(value);
  expect(json).not.toContain(API_KEY);
  expect(json).not.toContain('THIS-IS-A-FAKE-TEST-KEY');
  expect(json).not.toContain('encryptedKey');
  if (encrypted) expect(json).not.toContain(encrypted);
}

describe('toProviderView', () => {
  it('chỉ có đúng các trường của AiProviderView, không có encryptedKey', () => {
    const row = providerRow();
    const view = toProviderView(row);
    expect(Object.keys(view).sort()).toEqual(Object.keys(AiProviderView.shape).sort());
    expectNoSecret(view, row.encryptedKey);
  });
});

describe('AdminAiService — key không bao giờ quay lại FE', () => {
  it('createProvider: lưu key đã mã hoá, trả về chỉ có keyHint', async () => {
    const { svc, saved } = service();
    const view = await svc.createProvider('actor', { name: 'A', type: 'anthropic', apiKey: API_KEY, isLocal: false });

    expect(saved[0]!.encryptedKey).not.toContain(API_KEY);
    expect(box.decrypt(saved[0]!.encryptedKey)).toBe(API_KEY);
    expect(view.keyHint).toBe('sk-…9f3a');
    expectNoSecret(view, saved[0]!.encryptedKey);
  });

  it('listProviders: không trả key hay bản mã', async () => {
    const { svc, saved } = service();
    await svc.createProvider('actor', { name: 'A', type: 'anthropic', apiKey: API_KEY, isLocal: false });
    expectNoSecret(await svc.listProviders(), saved[0]!.encryptedKey);
  });

  it('updateProvider đổi key: trả về không có key mới', async () => {
    const { svc, saved } = service();
    const created = await svc.createProvider('actor', { name: 'A', type: 'anthropic', apiKey: 'sk-old-key-0000-1111', isLocal: false });
    const view = await svc.updateProvider('actor', created.id, { apiKey: API_KEY });
    expect(box.decrypt(saved[0]!.encryptedKey)).toBe(API_KEY);
    expectNoSecret(view, saved[0]!.encryptedKey);
  });

  it('audit log không chứa key, chỉ ghi là đã đổi key', async () => {
    const { svc, audits } = service();
    const created = await svc.createProvider('actor', { name: 'A', type: 'anthropic', apiKey: 'sk-old-key-0000-1111', isLocal: false });
    await svc.updateProvider('actor', created.id, { apiKey: API_KEY });
    expectNoSecret(audits);
    expect(JSON.stringify(audits)).not.toContain('sk-old-key');
    expect(JSON.stringify(audits)).toContain('"keyRotated":true');
  });
});
