# Kiến trúc

Spec: [`KE-HOACH-TONG-THE.md`](KE-HOACH-TONG-THE.md) (bản gốc:
[Claude Doc](https://claude.ai/artifact/BtSFStnzDdYkWxZnfqE3SC)). Tiến độ chi tiết: [`CHECKLIST.md`](../CHECKLIST.md).

## Luồng một câu hỏi

```
Câu hỏi → cache SqlPlan → intent router (fast)
  ├─ certified metric → ghép SQL từ metric
  ├─ mơ hồ → hỏi lại người dùng
  └─ free_sql → SQL generator (strong)
→ SQL Guard (AST, không AI) → executor (MySQL read-only) → cache kết quả
→ rule chọn biểu đồ → ChartSpec → FE render bằng ECharts
```

## Trạng thái theo giai đoạn

| Giai đoạn | Nội dung | Trạng thái |
| --- | --- | --- |
| 0 — Nền tảng | Monorepo, infra, DB app, auth adapter, contracts, Settings AI, ModelRouter | Đang làm |
| 1 — Metric chuẩn | Semantic, intent router, guard, executor, cache, biểu đồ, golden set | Chưa |
| 2 — SQL tự do | AI scan, SQL generator, retry, feedback, pilot | Chưa |
| 3 — Mở rộng | Nhiều dự án, agent mode, ngân sách, báo cáo định kỳ, phân quyền | Chưa |
