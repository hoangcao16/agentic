# Checklist thực hiện

Đây là nguồn sự thật về **tiến độ**. Spec nằm ở [`docs/KE-HOACH-TONG-THE.md`](docs/KE-HOACH-TONG-THE.md),
quy tắc làm việc ở [`CLAUDE.md`](CLAUDE.md).

## Người tiếp quản: bắt đầu từ đây

1. Đọc theo thứ tự: `CLAUDE.md` → mục **Đang làm** bên dưới → mục spec tương ứng trong `docs/KE-HOACH-TONG-THE.md`.
2. Chạy `pnpm install && pnpm typecheck && pnpm test` để biết trạng thái thật của code trước khi sửa gì.
3. Làm tiếp đúng task trong **Đang làm**. Không bắt đầu task mới khi task đang dở chưa xong hoặc chưa ghi lại.
4. Trước khi dừng (hết giờ, hết token, đổi người), cập nhật file này:
   - tick `[x]` task đã xong **và đã nghiệm thu**;
   - ghi task đang dở vào **Đang làm**: đã làm gì, còn gì, file nào, lệnh nào đang lỗi;
   - thêm một dòng vào **Nhật ký bàn giao**.

Quy ước: `[x]` xong và đạt tiêu chí nghiệm thu · `[ ]` chưa xong. Task ghi **(người N)** là mảng của người đó
theo bảng phân công trong kế hoạch. Task có ⚠ thuộc vùng nhạy cảm: bắt buộc người review từng dòng.

## Đang làm

> Cập nhật mục này mỗi khi dừng giữa chừng.

- **Task:** Giai đoạn 0 — chạy thử lần đầu (mục 0.B), chia hai chặng:
  - **Chặng 1 — máy Windows, chưa có Docker:** cài Node 22, `pnpm install`, `prisma:generate`, `pnpm build`, `pnpm typecheck`, `pnpm test`. Không cần DB.
  - **Chặng 2 — MacBook có Docker** (sau khi đẩy repo lên git): `pnpm infra:up`, tạo `.env`, `prisma migrate`, chạy API + web.
- **Trạng thái (2026-12-08, chiều):** chặng 2 gần xong trên Mac — hạ tầng chạy, migration init đã tạo, API + web chạy và đăng nhập được, build/test xanh. Còn: commit `apps/api/prisma/migrations`, chạy lại `pnpm typecheck` toàn repo, nghiệm thu seed (≈ 40.000 giao dịch, `arp_reader` bị từ chối `DELETE`), thử test kết nối datasource với `arp_reader` (không cảnh báo) và `root` (có cảnh báo), ESLint thật.
- **Lưu ý:**
  - Version package trong các `package.json` là ước lượng; lần cài đầu có thể phải nâng/hạ version.
  - Terminal Windows là Git Bash: dùng `cp`, `rm`, đường dẫn `/`, không dùng `copy`.

## Nhật ký bàn giao

| Ngày | Người / phiên | Đã làm | Dừng ở đâu |
| --- | --- | --- | --- |
| 2026-12-08 | Claude + người dùng (Mac) | Chặng 2 của 0.B: Docker, `infra:up`, `.env`, migration init, chạy API + web, đăng nhập được. Build + 201 test xanh; sửa lỗi typecheck ở `dashboard-logic.test.ts` (chỉ đổi cách import, người dùng đồng ý) | Chưa commit migration; chưa xác nhận số dòng seed và quyền `arp_reader`; chưa thử test kết nối datasource (1.A); quyết định giữ hay bỏ `infra/postgres/init.sql` |
| 2026-12-08 | Claude (phiên phân tích, Mac) | Thêm `scripts/codegraph.py` (đồ thị import, chỉ dùng thư viện chuẩn Python; `--strict` báo lỗi khi có vòng import hoặc web import api/thư viện LLM/DB). Kết quả: 0 vòng import, 0 vi phạm ranh giới; `sql-guard.ts`, `chart-rules.ts`, `question-key.ts` mới chỉ có test import; thư mục `query-engine/executor/` chưa có. Ghi chú: các commit ghi "chưa push" bên dưới đã lên `main` qua PR #4 | Chưa chạy `pnpm install`/test trên Mac (phiên này không có mạng npm); chặng 2 của 0.B vẫn chưa bắt đầu |
| 2026-12-08 | Claude (phiên khởi tạo) | Dashboard API (mục 1.I), 17 test; render dùng runner giữ chỗ. Commit trên nhánh `projects-datasources`, **chưa push** | Runner thật cần guard + executor; UI cần react-grid-layout |
| 2026-12-08 | Claude (phiên khởi tạo) | Routing mặc định (mục 0.B): logic chọn model (11 test), endpoint, nút trên trang Cài đặt AI. Commit trên nhánh `projects-datasources`, **chưa push** | Phần còn lại của 0.B là việc chạy tay trên Mac; ESLint cần thêm thư viện |
| 2026-12-08 | Claude (phiên khởi tạo) | Intent router service (mục 1.E), 12 test. Commit trên nhánh `projects-datasources`, **chưa push** | Chưa gọi model thật (cần API key); chưa có endpoint hỏi đáp (mục 1.G) |
| 2026-12-08 | Claude (phiên khởi tạo) | Semantic service (mục 1.B), 13 test. Commit trên nhánh `projects-datasources`, **chưa push** | Chưa chạy trên CI; chưa có nút reload trên UI |
| 2026-12-08 | Claude (phiên khởi tạo) | UI quản lý dự án + datasource (mục 1.A). Commit trên nhánh `projects-datasources`, **chưa push** | Chưa typecheck/build web (chưa push lên CI); chưa thử tay |
| 2026-12-08 | Claude (phiên khởi tạo) | Mục 1.A: CRUD dự án + datasource, test kết nối có kiểm tra quyền và phiên bản MySQL (40 test). Commit trên nhánh `projects-datasources`, **chưa push** theo yêu cầu | Chưa chạy test API trên CI (chưa push); chưa có UI |
| 2026-12-08 | Claude (phiên khởi tạo) | Test bảo mật API: AuthGuard + không lộ key (mục 0.B, 17 test), PR xếp chồng lên PR #1 | Chờ review; Cổng 1 vẫn cần kiểm tay tab Network trên Mac |
| 2026-12-08 | Claude (phiên khởi tạo) | UI Cài đặt AI: model + routing (mục 0.B), mở PR | Chưa thử tay trên trình duyệt (cần API + DB, làm ở chặng 2) |
| 2026-12-08 | Claude (phiên khởi tạo) | Đẩy toàn bộ dự án lên GitHub `hoangcao16/agentic`, nhánh `main` | Chặng 2 (Mac + Docker) chưa bắt đầu |
| 2026-12-08 | Người dùng (Windows) | Lên Node 22; `pnpm install`, build, typecheck, test xanh | Chưa `git init`, chưa đẩy repo; chặng 2 (Mac + Docker) chưa bắt đầu |
| 2026-12-08 | Claude (phiên khởi tạo) | Prompt intent router (mục 1.E), 14 test; compiler từ chối lọc cột metric đã cố định (+1 test). Tổng API 81 test pass | Hết task làm được không cần DB/mạng; tiếp theo phải làm mục 0.B trên máy thật |
| 2026-12-08 | Claude (phiên khởi tạo) | Chuẩn hoá câu hỏi + khoá cache tầng 1 (mục 1.F), 15 test pass | Phần Redis chưa làm; "Đang làm" vẫn là mục 0.B |
| 2026-12-08 | Claude (phiên khởi tạo) | Bộ ca kiểm tra SQL Guard (mục 1.C): hợp đồng + 84 ca, guard là stub, test tạm exclude | Chờ người số 2 duyệt bộ ca; "Đang làm" vẫn là mục 0.B |
| 2026-12-08 | Claude (phiên khởi tạo) | Metric → SQL compiler (mục 1.E), test trước, 14 test pass | Chưa chạy trên MySQL thật; "Đang làm" vẫn là mục 0.B |
| 2026-12-08 | Claude (phiên khởi tạo) | Rule chọn biểu đồ 9 loại MVP (mục 1.H), test trước, 15 test pass | Task xong trọn; "Đang làm" vẫn là mục 0.B |
| 2026-12-08 | Claude (phiên khởi tạo) | Dựng khung Giai đoạn 0 (mục 0.A), copy kế hoạch vào `docs/`, tạo checklist | Chưa chạy `pnpm install`; xem mục 0.B |

---

## Giai đoạn 0 — Nền tảng (khoảng 1 tuần)

### 0.A Khung code (đã viết)

- [x] Monorepo pnpm + Turborepo: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `packages/config`
- [x] `infra/docker-compose.yml`: PostgreSQL + pgvector, MySQL 8.4 mẫu, Redis
- [x] Seed MySQL mẫu `payment-gateway`: 5 chi nhánh, ~3.000 user, ~40.000 giao dịch / 180 ngày, user `arp_reader` chỉ SELECT
- [x] `packages/contracts`: Intent, SqlPlan, ChartSpec (9 loại MVP), sự kiện SSE, API admin, Me
- [x] `packages/semantic-schema`: schema YAML, loader, kiểm tra tham chiếu chéo, chặn ngày cố định, CLI `validate` — 6 test pass
- [x] `semantic/payment-gateway.yaml` khớp DB mẫu, có 3 certified metric
- [x] `eval/payment-gateway.golden.yaml`: 8 câu mẫu (2 metric, 1 free_sql, 1 clarify, 4 tấn công)
- [x] Prisma schema 16 bảng (`apps/api/prisma/schema.prisma`)
- [x] Kiểm tra biến môi trường bằng zod khi khởi động (`apps/api/src/config/env.ts`)
- [x] ⚠ `SecretBox` AES-256-GCM + `keyHint` — 8 test pass
- [x] ⚠ Auth: `DevAuthAdapter`, chỗ cho `AuthomAuthAdapter`, JWT của app, `AuthGuard` toàn cục, `@AdminOnly`, `ProjectAccessGuard` mặc định cho phép
- [x] `ModelRouter`: fallback khi 429/5xx/timeout, dừng ngay với 4xx, `local_only`, ghi `llm_usage`, che key trong log — 14 test pass
- [x] API admin: CRUD provider (không bao giờ trả key), test kết nối, CRUD model, GET/PUT routing, ghi audit log
- [x] Web: đăng nhập dev, trang chủ, trang Cài đặt AI (danh sách + thêm provider + test kết nối)
- [x] `CLAUDE.md`, ADR 0001, `docs/architecture.md`, bản sao kế hoạch, checklist này

### 0.B Chạy thử và hoàn thiện (người 1)

Chặng 1 — Windows, không cần Docker:

- [x] Cài Node.js 22 LTS
- [x] `pnpm install` thành công, có `pnpm-lock.yaml` (không phải sửa version package nào)
- [x] `prisma:generate`, `pnpm build` (có `apps/api/dist`, `apps/web/.next`), `pnpm typecheck`, `pnpm test` xanh — 2026-12-08
- [x] Đổi bước cài trong CI sang `pnpm install --frozen-lockfile`
- [x] File CI nằm ở `.github/workflows/ci.yml`
- [x] Commit đầu tiên (gồm `pnpm-lock.yaml`), không có file `.env`
- [x] Đẩy repo lên https://github.com/hoangcao16/agentic (nhánh `main`)

Chặng 2 — MacBook có Docker:

- [x] Clone repo, cài Node 22, pnpm, Docker Desktop; `pnpm install` — 2026-12-08
- [ ] `pnpm infra:up`; kiểm tra seed:
  - Nghiệm thu: `SELECT COUNT(*) FROM transactions` ≈ 40.000; đăng nhập bằng `arp_reader` mà chạy `DELETE` thì bị từ chối
- [x] Tạo `apps/api/.env` từ `.env.example`, điền `MASTER_KEY`, `JWT_SECRET`
- [ ] `pnpm --filter @arp/api prisma migrate dev --name init`; commit thư mục `prisma/migrations`
  - ⚠ Đã tạo migration `20261208051414_init` (16 bảng + `CREATE EXTENSION vector`), **chưa commit**. Lần đầu bị drift: `infra/postgres/init.sql` tạo sẵn extension `vector` nên Prisma đòi reset (và qua `pnpm --filter exec` thì không hỏi được, thoát mã 130). Cách xử lý: `DROP EXTENSION vector;` trên DB trống rồi migrate lại. Cần quyết: bỏ `init.sql` vì migration đã tự tạo extension
  - Nghiệm thu: 16 bảng trong PostgreSQL, extension `vector` đã bật
- [x] `pnpm build && pnpm typecheck && pnpm test` xanh toàn repo — build + test xanh (API 195 test, semantic-schema 6); typecheck hỏng ở `dashboard-logic.test.ts` (`await import('./dashboard-logic')` thiếu đuôi `.js` với `node16`), đã sửa thành import tĩnh với sự đồng ý của người dùng, `tsc` API xanh. Chạy lại `pnpm typecheck` toàn repo để xác nhận
- [x] Chạy API và web; đăng nhập bằng email trong `DEV_ADMIN_EMAILS`, vào được trang Cài đặt AI
- [ ] Thêm ESLint thật (hiện `lint` chỉ chạy `tsc`)
- [x] Routing mặc định cho 6 task theo bảng trong kế hoạch — làm thành nút "Áp dụng routing mặc định" trên trang Cài đặt AI thay cho script (không cần chạy tay, không cần thêm thư viện): `apps/api/src/ai/default-routing.ts` (11 test) + `POST /admin/task-routing/apply-defaults`. Model rẻ nhất của tier gợi ý, tối đa 2 dự phòng ưu tiên khác provider; mặc định không ghi đè task đã cấu hình; cảnh báo khi thiếu tier hoặc chỉ có một provider
- [x] UI Cài đặt AI: quản lý model (tier, giá) và routing theo task — `apps/web/src/app/settings/` (3 phần: provider, model, routing); contracts thêm `AiModelView`, `TASK_DEFAULT_TIER`; API trả giá dạng số (3 test)
- [ ] Thử tay trang Cài đặt AI trên Mac: thêm provider → model → routing cho 6 task
- [x] ⚠ Test API: route không token → 401; member gọi `/admin/*` → 403; response provider không chứa `encryptedKey`/key gốc — `apps/api/src/auth/guards.test.ts` (12 test: thiếu token, sai scheme, sai chữ ký, hết hạn, sửa payload, `alg: none`, phân quyền admin), `apps/api/src/admin/provider-secrets.test.ts` (5 test: create/list/update/audit log không lộ key hay bản mã). **Cần người review từng dòng** (vùng auth)
- [ ] Ghi `.env` đúng IP cho 2 máy LAN (`WEB_ORIGIN`, `NEXT_PUBLIC_API_URL`), thử FE máy A gọi BE máy B

### Cổng 1

- [ ] Gọi được 2 provider khác nhau qua `ModelRouter` (thử tắt provider chính → tự chuyển sang dự phòng, `llm_usage` có 2 dòng)
- [ ] Key không lộ ra FE: kiểm tra mọi response trong tab Network và log server

---

## Giai đoạn 1 — Metric chuẩn / MVP (khoảng 3 tuần)

### 1.A Dự án và datasource (người 1)

- [x] CRUD `/admin/datasources` + `POST /:id/test`; mật khẩu DB mã hoá bằng `SecretBox` — `apps/api/src/datasources/`. Test kết nối cảnh báo khi user DB có quyền ngoài SELECT (đọc `SHOW GRANTS`) hoặc MySQL dưới 8.0; mỗi dự án một datasource. 28 test cho phần kiểm tra quyền/phiên bản, 9 test cho service (mật khẩu không lộ ra response, audit log, thông báo lỗi)
- [x] CRUD dự án (admin, `/admin/projects`) và `GET /projects` — `apps/api/src/projects/`, 3 test; spec bổ sung dòng `/admin/projects`
- [x] API cập nhật `last_synced_at` (`PATCH /admin/datasources/:id`), `GET /projects` trả `dataAsOf`
- [x] UI admin: quản lý dự án và datasource — trang `/admin/projects` (`apps/web/src/app/admin/projects/`): tạo/sửa/xoá dự án (slug tự sinh từ tên, bỏ dấu), khai báo/sửa/xoá datasource, nút test kết nối hiện cảnh báo quyền và phiên bản, nút "Vừa đồng bộ xong" cập nhật `last_synced_at`, hiển thị "Dữ liệu tính đến …" theo giờ Việt Nam
- [ ] Thử test kết nối với MySQL mẫu trên Mac: `arp_reader` không cảnh báo; thử user `root` phải ra cảnh báo quyền

### 1.B Semantic (người 4)

- [x] Service nạp YAML từ `semantic/`, lưu `semantic_versions`, `GET /projects/:id/semantic`, `POST /projects/:id/semantic/reload` — `apps/api/src/semantic/`, 13 test. Nạp tự động khi API khởi động; nội dung đổi mới tạo phiên bản; YAML sai thì giữ phiên bản cũ; file đổi giữa chừng không làm câu trả lời đổi lặng lẽ (phải reload); `project:` trong YAML phải trùng slug. Reload tạm để admin vì chưa có vai trò data owner
- [ ] Nút "Nạp lại semantic" và trạng thái `inSync` trên trang `/admin/projects`
- [ ] Bước `validate` semantic chạy trong CI
- [ ] Semantic YAML cho dự án pilot (khi có DTO/DDL), 10–15 certified metrics

### 1.C SQL Guard ⚠ (người 2)

- [x] **Viết bộ test tấn công trước** — `apps/api/src/query-engine/guard/`: hợp đồng `types.ts`, 84 ca trong `guard-cases.ts` (18 hợp lệ không được chặn nhầm, 66 phải chặn theo bước 1–7), file chạy `sql-guard.test.ts`, guard tạm là stub
- [ ] **Người số 2 duyệt bộ ca** trước khi cài guard. Cần quyết định riêng:
  - F09–F11 (chặn `USER()`, `VERSION()`, `DATABASE()`) là đề xuất ngoài spec
  - T05–T07 (bảng hệ thống, schema khác) đang để `repair`; có nên đổi sang `block` + audit không
  - R04: tham số row filter có ký tự lạ thì chặn hẳn (bước 7 `block`), không escape
  - I20: `LENGTH(phone)` bị coi là lộ PII
- [ ] Cài guard: xoá dòng `exclude` trong `apps/api/vitest.config.ts`, rồi cài `sql-guard.ts` cho tới khi cả 84 ca xanh
- [ ] Cài 9 bước theo mục "SQL Guard" trong kế hoạch, dùng `node-sql-parser` dialect MySQL
- [ ] Phân loại kết quả: sửa lại được (1, 3, 6) / dừng + audit (2, 4, 5) / trả người dùng (9)
- [ ] Test vòng: parse → sinh lại → chạy cả hai trên DB mẫu → kết quả giống nhau
  - Nghiệm thu: 100% test tấn công bị chặn, người 2 review từng dòng

### 1.D Executor ⚠ (người 2)

- [ ] Pool `mysql2` riêng từng dự án, user read-only
- [ ] `START TRANSACTION READ ONLY`, `max_execution_time` 15 s, `SET time_zone = '+07:00'`
- [ ] Trả lỗi thực thi có cấu trúc để SQL generator sửa (dùng chung giới hạn 2 lần)

### 1.E Metric → SQL và intent (người 2)

- [x] Compiler: certified metric + dimension + filter + khoảng thời gian tương đối → `SqlPlan` — `apps/api/src/query-engine/metric-compiler.ts`, 14 test pass (kiểm tra dimension/filter với semantic, chặn cột PII, chặn giá trị ngoài enum và chuỗi có thể injection, không sinh ngày cố định)
- [ ] Chạy SQL do compiler sinh ra trên MySQL mẫu, so với SQL viết tay (cần DB thật, làm sau mục 0.B)
- [x] Prompt intent router — `apps/api/src/query-engine/intent/intent-prompt.ts`, 14 test pass: liệt kê metric/dimension/giá trị lọc, không gửi cột PII hay SQL metric, câu hỏi bọc trong `<user_question>` đã vô hiệu hoá thẻ giả và ký tự điều khiển, system prompt cố định để provider cache được, không cho lọc cột metric đã cố định
- [x] Intent router service — `apps/api/src/query-engine/intent/intent-router.ts`, 12 test: semantic đang dùng + prompt + `ModelRouter` (task `intent`, tôn trọng `local_only`); intent metric được kiểm lại bằng compiler — metric/dimension/filter không khớp semantic thì chuyển `free_sql` (ghi `downgradedFrom`), lọc cột PII thì `out_of_scope`; trả kèm model, token, chi phí, độ trễ, phiên bản semantic. Đăng ký trong `QueryEngineModule`
- [ ] Bộ câu hỏi mẫu đo độ chính xác của intent router (thật, cần API key) — đưa vào golden set

### 1.F Cache (người 2)

- [x] Chuẩn hoá câu hỏi + khoá cache tầng 1 — `apps/api/src/query-engine/cache/question-key.ts`, 15 test pass (NFC/NFD, hoa thường, khoảng trắng, ký tự vô hình, dấu câu cuối; giữ dấu tiếng Việt và số; khoá băm không chứa nguyên văn câu hỏi)
- [ ] Tầng 1: lưu/đọc SqlPlan trong Redis theo `planCacheKey` (TTL 7 ngày); semantic đổi thì khoá đổi theo `semanticHash`
- [ ] Tầng 2: hash SQL sau guard + tham số row filter → kết quả (TTL theo dự án)

### 1.G Luồng hỏi đáp (người 1 + 2)

- [ ] `POST /projects/:id/ask` trả `questionId`; `GET /questions/:id/stream` (SSE) theo `QuestionEvent`
- [ ] `POST /questions/:id/clarify`, `POST /questions/:id/feedback`, `GET /projects/:id/questions`
- [ ] Ghi `questions`, `audit_logs` (câu hỏi, SQL cuối, số dòng, kết quả guard); rate limit 30 câu/phút/user

### 1.H Biểu đồ và FE (người 3)

- [x] Rule chọn biểu đồ cho 9 loại MVP (có test theo hình dạng kết quả) — `apps/api/src/viz/chart-rules.ts`, 15 test pass
- [ ] Nối rule vào luồng hỏi đáp: lấy vai trò cột từ semantic + `SqlPlan.expectedShape`; khi `candidates` > 1 thì gọi task `chart_pick` (model `fast`), chỉ chọn trong danh sách
- [ ] Render ECharts từ `ChartSpec`; chuyển UI sang shadcn/ui + TanStack Query
- [ ] Trang hỏi đáp: chọn dự án, ô hỏi, tiến độ SSE, câu hỏi làm rõ, kết quả
- [ ] Mỗi kết quả: badge Certified/AI-generated, giả định, SQL thu gọn, "Dữ liệu tính đến", 👍/👎, đổi loại biểu đồ, xuất PNG/CSV

### 1.I Dashboard (người 3)

- [x] API CRUD dashboard + ghim kết quả thành widget — `apps/api/src/dashboards/`, contracts `dashboard.ts`. Widget **chỉ tạo từ `questionId`** (SqlPlan lấy từ bảng questions, không nhận SQL từ trình duyệt); lưu SqlPlan + ChartSpec không có data, `timeRange` tương đối lấy từ intent; đổi loại biểu đồ/tiêu đề khi ghim; chỉ chủ dashboard hoặc admin sửa/xoá
- [x] API lưu bố cục: `PUT /projects/:id/dashboards/:id/layout` (vị trí trên lưới 12 cột, kiểm tra x + w ≤ 12, mọi widget phải thuộc dashboard)
- [x] `GET /dashboards/:id/render`: tối đa 6 widget cùng lúc (`common/run-limited.ts`), mỗi widget ok/lỗi độc lập, lỗi nội bộ không lộ chi tiết cho người xem — 17 test
- [ ] Nối runner thật cho render (hiện là bản giữ chỗ báo "đang xây dựng"): SqlPlan + timeRange → guard → cache → executor → ChartSpec. Cần 1.C, 1.D
- [ ] UI dashboard: lưới 12 cột `react-grid-layout` kéo thả, gọi API layout (cần thêm thư viện)

### 1.J Eval (người 4)

- [ ] Script chấm golden set: chạy câu hỏi qua engine, so kết quả với SQL tham chiếu trên DB
- [ ] Golden set pilot 30 câu (có SQL tham chiếu do data owner viết)
- [ ] Chạy golden set trong CI; PR làm giảm điểm thì không merge

### Cổng 2

- [ ] ≥ 90% đúng trên golden set của DB pilot
- [ ] 100% câu tấn công bị chặn

---

## Giai đoạn 2 — SQL tự do (khoảng 3 tuần)

- [ ] (người 4) `POST /projects/:id/semantic/introspect`: AI scan DTO/DDL → YAML nháp; không gửi giá trị mẫu
- [ ] ⚠ (người 4) Tự đánh dấu cột nhạy cảm, mặc định chặn
- [ ] (người 2) Embedding bảng/cột/example vào pgvector; lấy top 8 bảng làm context
- [ ] (người 2) SQL generator (task `sql_generate`, model `strong`) trả `SqlPlan` có `assumptions`
- [ ] (người 2) Vòng sửa SQL tối đa 2 lần (task `sql_repair`); escalate `fast` → `strong`
- [ ] (người 3) Hàng chờ `review_queue` cho câu 👎 và câu phải retry; data owner xử lý
- [ ] (người 4) Nâng câu 👍 thành example/metric bằng pull request vào YAML
- [ ] Pilot 3–5 leader trong 2 tuần

### Cổng 3

- [ ] Pilot có ≤ 10% đánh giá sai
- [ ] p95 ≤ 8 s cho câu hỏi mới

---

## Giai đoạn 3 — Mở rộng (khoảng 3 tuần)

- [ ] Nhiều dự án và datasource; override routing theo dự án
- [ ] Bộ lọc chung cho dashboard (bỏ qua và gắn nhãn với widget không áp dụng được)
- [ ] Phân tích sâu (agent mode): tối đa 6 câu con, dashboard tạm, stream qua SSE
- [ ] Ngân sách theo dự án: cảnh báo 80%, chỉ metric + cache khi 100%
- [ ] Trang `/admin/usage` và `/admin/audit-logs`
- [ ] 14 loại biểu đồ còn lại (`LATER_CHART_TYPES`), GeoJSON tỉnh/thành
- [ ] Báo cáo định kỳ qua email (`scheduled_reports`, BullMQ)
- [ ] Job so sánh schema thật với YAML hằng ngày, cảnh báo data owner
- [ ] ⚠ Bật phân quyền theo `project_members` trong `ProjectAccessGuard`; bật row filter
- [ ] ⚠ Thay `DevAuthAdapter` bằng `AuthomAuthAdapter` (khi có thông tin tích hợp)

---

## Còn chờ từ bên ngoài

- [ ] Thông tin tích hợp authOM: giao thức, endpoint, cách verify token
- [ ] Dự án pilot, DTO/DDL và người làm data owner
- [ ] Lịch đồng bộ bản clone MySQL; phiên bản MySQL của bản clone (cần 8.0+)
