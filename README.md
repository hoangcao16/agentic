# AI Report Platform

Leader hỏi bằng ngôn ngữ tự nhiên về từng dự án, nhận về biểu đồ và số liệu lấy trực tiếp từ DB của
dự án đó.

| File | Dùng để |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Quy tắc cho người và AI agent. Đọc đầu tiên |
| [`CHECKLIST.md`](CHECKLIST.md) | Tiến độ, việc đang làm dở, nhật ký bàn giao |
| [`docs/KE-HOACH-TONG-THE.md`](docs/KE-HOACH-TONG-THE.md) | Spec đầy đủ |

## Chạy lần đầu (máy BE)

Cần Node 22+, pnpm 9, Docker Desktop.

```bash
pnpm install
pnpm infra:up                                   # postgres+pgvector :5432, mysql mẫu :3306, redis :6379
cp apps/api/.env.example apps/api/.env          # rồi điền MASTER_KEY và JWT_SECRET
pnpm --filter @arp/api prisma:generate
pnpm db:migrate                                 # tạo 16 bảng của app
pnpm build --filter @arp/contracts --filter @arp/semantic-schema
pnpm --filter @arp/api dev                      # http://<IP máy BE>:4000/api/v1/health
```

Tạo `MASTER_KEY` (32 byte base64) và `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Máy FE

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local    # NEXT_PUBLIC_API_URL trỏ tới IP máy BE
pnpm --filter @arp/web dev                      # http://<IP máy FE>:3000
```

Trên máy BE, đặt `WEB_ORIGIN` trong `apps/api/.env` bằng địa chỉ máy FE để CORS cho phép.

## Đăng nhập khi dev

`AUTH_MODE=dev`: nhập email bất kỳ ở trang `/login`. Email nằm trong `DEV_ADMIN_EMAILS` được làm admin
và vào được trang Cài đặt AI. authOM thay vào sau qua `AuthomAuthAdapter`.

## Kiểm tra

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm --filter @arp/semantic-schema build && pnpm --filter @arp/semantic-schema validate
```

## Trạng thái

Giai đoạn 0 (nền tảng). Xem `docs/architecture.md`.
