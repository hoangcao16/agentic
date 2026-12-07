import { ProjectView } from '@arp/contracts';
import { Prisma, type Project } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { toProjectView } from './projects.service';

const project: Project = {
  id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
  name: 'Payment Gateway',
  slug: 'payment-gateway',
  localOnly: false,
  monthlyBudgetUsd: new Prisma.Decimal('150.50'),
  createdAt: new Date('2026-12-01T00:00:00Z'),
};

describe('toProjectView', () => {
  it('có datasource đã đồng bộ → dataAsOf là thời điểm đồng bộ', () => {
    const v = toProjectView({ ...project, datasource: { lastSyncedAt: new Date('2026-12-08T01:00:00Z') } });
    expect(v.hasDatasource).toBe(true);
    expect(v.dataAsOf).toBe('2026-12-08T01:00:00.000Z');
    expect(v.monthlyBudgetUsd).toBe(150.5);
    expect(ProjectView.safeParse(v).success).toBe(true);
  });

  it('có datasource chưa đồng bộ lần nào → dataAsOf null', () => {
    const v = toProjectView({ ...project, datasource: { lastSyncedAt: null } });
    expect(v.hasDatasource).toBe(true);
    expect(v.dataAsOf).toBeNull();
  });

  it('chưa có datasource, không có ngân sách', () => {
    const v = toProjectView({ ...project, monthlyBudgetUsd: null, datasource: null });
    expect(v.hasDatasource).toBe(false);
    expect(v.dataAsOf).toBeNull();
    expect(v.monthlyBudgetUsd).toBeNull();
  });
});
