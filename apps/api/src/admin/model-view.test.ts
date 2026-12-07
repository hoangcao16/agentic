import { AiModelView } from '@arp/contracts';
import { Prisma, type AiModel } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { toModelView } from './admin-ai.service';

const row: AiModel = {
  id: '6f1c2a5e-0c3a-4f7e-9d5b-1a2b3c4d5e6f',
  providerId: '0b9e8d7c-6a5b-4c3d-8e2f-1a0b9c8d7e6f',
  modelId: 'claude-sonnet',
  tier: 'strong',
  costInPer1m: new Prisma.Decimal('3.0000'),
  costOutPer1m: new Prisma.Decimal('15.5000'),
  contextWindow: 200000,
  supportsStructuredOutput: true,
  enabled: true,
};

describe('toModelView', () => {
  it('chuyển giá Decimal thành number', () => {
    const view = toModelView(row);
    expect(view.costInPer1m).toBe(3);
    expect(view.costOutPer1m).toBe(15.5);
  });

  it('khớp schema AiModelView trong contracts', () => {
    expect(AiModelView.safeParse(toModelView(row)).success).toBe(true);
  });

  it('JSON trả về FE có giá là số, không phải chuỗi', () => {
    const json = JSON.parse(JSON.stringify(toModelView(row))) as Record<string, unknown>;
    expect(typeof json.costInPer1m).toBe('number');
  });
});
