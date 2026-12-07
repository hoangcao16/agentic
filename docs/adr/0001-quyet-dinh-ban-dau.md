# ADR 0001 — Các quyết định ban đầu

Ngày: 2026-12-08 · Trạng thái: đã chốt

| Chủ đề | Quyết định | Hệ quả |
| --- | --- | --- |
| DB dự án | MySQL 8.0+. Bản demo dùng bản clone chạy local | Guard, executor, semantic viết cho dialect MySQL |
| DB của app | PostgreSQL + pgvector | Prisma; embedding lưu cột `vector` |
| Đăng nhập | authOM của công ty, chỉ xác thực và cấp token | `AuthAdapter`: bản giả lập khi dev, thay bằng authOM khi có thông tin tích hợp |
| Phân quyền | Bỏ qua ở bản demo | `ProjectAccessGuard` có sẵn, mặc định cho phép |
| Triển khai | 2 máy trong LAN: máy FE, máy BE | API nghe `0.0.0.0`, CORS theo `WEB_ORIGIN` |
| LLM | Vercel AI SDK, nhiều provider, routing theo task | Mọi lời gọi qua `ModelRouter` |
| Semantic | YAML trong git là nguồn duy nhất | App chỉ nạp lại, không sửa YAML |
| Phát triển | Team 4 người, code do AI viết | `CLAUDE.md`, test trước, review từng dòng vùng nhạy cảm |
