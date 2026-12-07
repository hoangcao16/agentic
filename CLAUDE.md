# Hướng dẫn cho AI agent làm việc trong repo này

Repo này được viết chủ yếu bởi AI. Đọc hết file này trước mỗi phiên làm việc.

## Dự án

AI Report Platform: leader hỏi bằng ngôn ngữ tự nhiên về một dự án, hệ thống sinh SQL, kiểm tra,
chạy trên DB dự án (read-only) và trả biểu đồ. **Số đúng quan trọng hơn trả lời nhanh**: mọi con số
lấy từ DB, AI không tự tính.

- **Spec:** [`docs/KE-HOACH-TONG-THE.md`](docs/KE-HOACH-TONG-THE.md) (bản sao của Claude Doc gốc).
- **Tiến độ:** [`CHECKLIST.md`](CHECKLIST.md). Đọc mục "Đang làm" trước khi bắt đầu.

Mỗi task phải chỉ ra mục spec nó thực hiện. Không làm ngoài spec; thấy spec thiếu hoặc mâu thuẫn thì
dừng và hỏi, không tự đoán.

## Bắt đầu và kết thúc mỗi phiên

- **Bắt đầu:** đọc file này → `CHECKLIST.md` (mục "Đang làm") → mục spec liên quan. Chạy
  `pnpm typecheck && pnpm test` để biết trạng thái thật.
- **Kết thúc hoặc sắp hết token:** cập nhật `CHECKLIST.md` *trước* khi dừng: tick task đã xong và đã
  nghiệm thu, ghi task đang dở vào "Đang làm" (đã làm gì, còn gì, file nào, lỗi nào), thêm một dòng
  "Nhật ký bàn giao". Người hoặc AI tiếp theo chỉ dựa vào file này để làm tiếp.

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `apps/api` | NestJS. Giữ toàn bộ logic, key, kết nối DB và LLM |
| `apps/web` | Next.js. Chỉ hiển thị; không bao giờ gọi LLM hay DB dự án |
| `packages/contracts` | zod schema dùng chung FE/BE/AI. Sửa ở đây trước, rồi mới sửa code dùng nó |
| `packages/semantic-schema` | zod schema + loader cho file YAML semantic |
| `semantic/` | YAML semantic layer từng dự án. Git là nguồn duy nhất |
| `eval/` | Golden questions |
| `infra/` | docker-compose (postgres+pgvector, mysql mẫu, redis), seed |
| `docs/adr/` | Quyết định kiến trúc. Đọc trước khi đổi kiến trúc; quyết định mới thì thêm ADR |

## Lệnh

```bash
pnpm install
pnpm infra:up              # postgres, mysql mẫu, redis
cp apps/api/.env.example apps/api/.env
pnpm db:migrate            # Prisma migrate cho DB của app
pnpm dev                   # api :4000, web :3000
pnpm typecheck && pnpm lint && pnpm test
```

## Quy tắc bắt buộc

1. **Test là tiêu chí nghiệm thu.** Test do người viết hoặc duyệt trước. Không bao giờ sửa, xoá hay
   `skip` test để code qua. Test sai thì báo lại cho người.
2. **Contracts trước.** Đổi format dữ liệu giữa FE/BE/LLM thì sửa `packages/contracts` trước.
3. **Vùng nhạy cảm** — mọi thay đổi phải có test đi kèm và người review từng dòng:
   - `apps/api/src/query-engine/guard/**` (SQL Guard)
   - `apps/api/src/query-engine/executor/**`
   - `apps/api/src/common/crypto/**` (mã hoá key)
   - `apps/api/src/auth/**`
4. **Không bao giờ** đưa credential, API key, dữ liệu thật vào code, test, log hay prompt. Chỉ dùng DB mẫu.
5. **SQL dự án chỉ chạy qua SQL Guard** rồi executor; không dùng ORM cho DB dự án.
6. Mọi lời gọi LLM đi qua `ModelRouter` (`apps/api/src/ai`), `temperature = 0`, structured output theo zod.
7. API key và credential DB lưu dạng mã hoá (`SecretBox`); API không bao giờ trả chúng về FE,
   chỉ trả `keyHint` dạng `sk-…abcd`.
8. PR nhỏ, một PR một mục spec. Chạy `pnpm typecheck && pnpm lint && pnpm test` trước khi xong.

## Quy ước code

- TypeScript strict, không dùng `any`. ESM ở packages, CommonJS ở `apps/api` (mặc định NestJS).
- Tên bảng/cột DB của app: snake_case qua `@@map` / `@map` trong Prisma.
- Thông báo lỗi trả cho người dùng bằng tiếng Việt; log và tên biến bằng tiếng Anh.
- Thời gian: lưu UTC trong DB của app; DB dự án dùng múi giờ khai báo trong semantic.
