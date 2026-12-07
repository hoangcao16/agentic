/**
 * Chạy `fn` cho từng phần tử, tối đa `limit` việc cùng lúc; phần còn lại xếp hàng.
 * Kết quả giữ đúng thứ tự đầu vào; một việc lỗi không làm dừng việc khác.
 * Dùng cho render dashboard: spec giới hạn tối đa 6 query chạy đồng thời cho mỗi dashboard.
 */
export async function runLimited<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('limit phải là số nguyên ≥ 1');
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: 'fulfilled', value: await fn(items[i]!, i) };
      } catch (reason) {
        results[i] = { status: 'rejected', reason };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
