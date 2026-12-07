/** "Dữ liệu tính đến 08/12/2026 08:00" theo giờ Việt Nam; null = chưa ghi nhận lần đồng bộ nào. */
export function formatDataAsOf(iso: string | null): string {
  if (!iso) return 'Chưa ghi nhận lần đồng bộ dữ liệu nào';
  const d = new Date(iso);
  const text = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  return `Dữ liệu tính đến ${text}`;
}
