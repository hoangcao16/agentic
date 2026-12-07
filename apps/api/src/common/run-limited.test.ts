import { describe, expect, it } from 'vitest';
import { runLimited } from './run-limited';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('runLimited', () => {
  it('không bao giờ chạy quá giới hạn cùng lúc', async () => {
    let running = 0;
    let peak = 0;
    await runLimited(Array.from({ length: 20 }, (_, i) => i), 6, async () => {
      running++;
      peak = Math.max(peak, running);
      await sleep(5);
      running--;
    });
    expect(peak).toBe(6);
  });

  it('giữ đúng thứ tự kết quả theo đầu vào, dù xong theo thứ tự khác', async () => {
    const res = await runLimited([30, 10, 20], 3, async (ms) => {
      await sleep(ms);
      return ms;
    });
    expect(res.map((r) => (r.status === 'fulfilled' ? r.value : null))).toEqual([30, 10, 20]);
  });

  it('một việc lỗi không làm dừng các việc khác', async () => {
    const res = await runLimited([1, 2, 3], 2, async (n) => {
      if (n === 2) throw new Error('hỏng');
      return n;
    });
    expect(res.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  });

  it('danh sách rỗng → kết quả rỗng', async () => {
    expect(await runLimited([], 6, async () => 1)).toEqual([]);
  });

  it('giới hạn không hợp lệ → lỗi', async () => {
    await expect(runLimited([1], 0, async () => 1)).rejects.toThrow();
  });
});
