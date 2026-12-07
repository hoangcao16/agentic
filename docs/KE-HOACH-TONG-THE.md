# AI Report Platform — Kế hoạch tổng thể

> Bản sao trong repo của tài liệu gốc (Claude Doc), chốt ngày 08/12/2026.
> Bản gốc: https://claude.ai/artifact/BtSFStnzDdYkWxZnfqE3SC
> Khi spec đổi: sửa bản gốc trước, rồi cập nhật file này trong cùng PR.
> Tiến độ thực hiện nằm ở [`CHECKLIST.md`](../CHECKLIST.md).

## Tổng quan

AI Report Platform cho leader và giám đốc hỏi bằng ngôn ngữ tự nhiên về từng dự án, rồi nhận về biểu đồ
và số liệu lấy trực tiếp từ database của dự án đó. Hệ thống ưu tiên **số đúng** hơn câu trả lời nhanh: mọi
con số đều lấy từ DB, không do AI tự tính.

**Người dùng**

- **Giám đốc / Leader**: chọn dự án, đặt câu hỏi, xem và ghim biểu đồ vào dashboard.
- **Data owner của dự án**: khai báo semantic layer, duyệt certified metrics.
- **Admin**: cấu hình datasource, AI provider, key, model routing, phân quyền.

**Tiêu chí thiết kế (theo thứ tự ưu tiên)**

| Tiêu chí | Cam kết | Cách đạt |
| --- | --- | --- |
| An toàn | Không câu hỏi nào sửa được dữ liệu hoặc đọc dự án không có quyền | DB user read-only, SQL Guard theo AST, row-level filter, RBAC |
| Chính xác | Metric chuẩn luôn cho cùng một kết quả | Semantic layer, certified metrics, hiển thị giả định, bộ eval |
| Tốc độ | Trúng cache dưới 300 ms, câu mới dưới 8 s | Cache 2 tầng, template, model routing, read-replica |
| Chi phí | Phần lớn câu hỏi lặp lại không tốn token | Template, cache, model `fast` cho task nhẹ, prompt caching |

**Phạm vi phiên bản đầu**: DB dự án MySQL (bản clone chạy local), câu hỏi dạng tổng hợp và xu hướng,
9 loại biểu đồ cốt lõi, nhiều biểu đồ trên một dashboard. Chưa làm: ghi dữ liệu, join nhiều datasource
trong một câu hỏi, dự báo (forecast).

## Kiến trúc và luồng xử lý

Một câu hỏi đi qua 3 lối tắt trước khi tốn tiền gọi model mạnh: cache, hỏi lại khi mơ hồ, và certified
metric. Dù đi lối nào, SQL cũng phải qua SQL Guard rồi mới chạm tới database.

```
Câu hỏi
  │
  ├─► Cache SqlPlan ── trúng ──────────────────────────────┐
  │                                                         │
  ▼                                                         │
Intent router (model fast)                                  │
  ├─ mơ hồ ──────► hỏi lại người dùng (2–3 lựa chọn)        │
  ├─ out_of_scope ► từ chối, giải thích                     │
  ├─ metric ─────► ghép SQL từ certified metric ────────────┤
  └─ free_sql ───► SQL generator (model strong) ────────────┤
                                                            ▼
                         SQL Guard (AST, không AI) ◄── sửa lại tối đa 2 lần
                                                            │
                         Executor (MySQL read-only) ── cache kết quả
                                                            │
                         Rule chọn biểu đồ → ChartSpec → FE render (ECharts)
```

Phía hệ thống gồm 3 khối: `apps/web` (Next.js) chỉ hiển thị, `apps/api` (NestJS) giữ toàn bộ logic, key
và kết nối, còn DB của từng dự án chỉ được đọc qua bản clone local (sau này là read-replica) bằng user
read-only.

**Độ mới dữ liệu**: bản clone được đồng bộ từ DB thật theo lịch cố định (đề xuất hằng đêm, cần chốt).
Thời điểm đồng bộ gần nhất lưu ở `datasources.last_synced_at`, và mọi kết quả trên UI hiển thị dòng
"Dữ liệu tính đến <thời điểm>" để người xem biết số liệu mới đến đâu.

## Monorepo và tech stack

Toàn bộ code nằm trong một monorepo pnpm + Turborepo. FE, BE và AI dùng chung một nguồn schema ở
`packages/contracts`, nên ba phía không thể lệch format với nhau.

```
ai-report-platform/
├── apps/
│   ├── web/                  Next.js (App Router)
│   └── api/                  NestJS
├── packages/
│   ├── contracts/            zod: AskRequest, SqlPlan, ChartSpec, Dashboard...
│   ├── semantic-schema/      zod schema + loader cho file YAML semantic
│   └── config/               tsconfig, eslint, prettier dùng chung
├── semantic/                 YAML semantic layer từng dự án (version bằng git)
├── eval/                     golden questions + script chấm điểm
├── infra/
│   ├── docker-compose.yml    postgres (app), mysql (DB dự án mẫu), redis
│   └── seed/                 dữ liệu mẫu
├── docs/                     kiến trúc, ADR
├── pnpm-workspace.yaml
└── turbo.json
```

| Lớp | Lựa chọn | Lý do |
| --- | --- | --- |
| Frontend | Next.js, TanStack Query, shadcn/ui, ECharts | ECharts render trực tiếp từ JSON spec, đủ loại chart |
| Backend | NestJS (Node.js, TypeScript) | Module, DI, Guard, Interceptor khớp với luồng RBAC → guard → executor |
| Kết nối LLM | Vercel AI SDK (`ai`) | Một interface cho nhiều provider, structured output từ zod |
| SQL parse | `node-sql-parser` | Parse AST để validate và chèn filter |
| ORM (DB của app) | Prisma | Migration, type-safe |
| Driver DB dự án | `mysql2` | Chạy SQL đã qua guard, không qua ORM |
| Cache / queue | Redis, BullMQ | Cache kết quả, job báo cáo định kỳ |
| Vector | pgvector | Tìm bảng/cột và câu hỏi mẫu liên quan |
| Auth | authOM của công ty (xác thực, cấp token) | Gắn với hệ thống đăng nhập công ty |
| Observability | OpenTelemetry, Pino | Trace từng bước của một câu hỏi |

FE không bao giờ gọi trực tiếp LLM hoặc DB dự án. Mọi API key và credential chỉ nằm ở `apps/api`.

## Semantic layer

Mỗi dự án có một file YAML mô tả ý nghĩa nghiệp vụ của dữ liệu. Đây là "kiến thức" AI dùng thay cho DTO
thuần: DTO chỉ nói có cột gì, semantic layer nói cột đó nghĩa là gì và được dùng thế nào.

File gồm 5 phần:

1. **tables**: mô tả bảng, cột, kiểu, giá trị enum, cột PII, cột thời gian mặc định.
2. **joins**: các đường join hợp lệ. AI không được join ngoài danh sách này.
3. **metrics**: certified metrics khai báo có cấu trúc (measure, bảng gốc, filter, cột thời gian,
   dimension cho phép). Hệ thống tự sinh SQL từ các phần này, nên ghép thêm dimension, bộ lọc dashboard hay
   khoảng thời gian luôn an toàn.
4. **glossary**: từ đồng nghĩa nghiệp vụ ("user", "khách", "tài khoản" → bảng `users`).
5. **examples**: câu hỏi mẫu kèm SQL đúng, dùng làm few-shot.

Ví dụ đầy đủ chạy được: [`semantic/payment-gateway.yaml`](../semantic/payment-gateway.yaml).

SQL trong example và SQL do AI sinh ra phải dùng thời gian tương đối (`NOW()`, `CURDATE()`) hoặc tham số,
không dùng ngày cố định. Nhờ vậy câu "7 ngày qua" lấy từ cache vẫn cho số đúng ở những ngày sau.

**Quy trình tạo và cập nhật**

1. Đội dự án xuất cấu trúc DB: DTO/entity, file DDL (ví dụ `mysqldump --no-data`), hoặc để hệ thống
   introspect trực tiếp qua datasource.
2. AI scan và dựng bản nháp YAML: bảng, mô tả từng trường, enum, join (từ khoá ngoại và quy ước tên như
   `user_id`), cột thời gian, cột địa lý, metric gợi ý. AI chỉ nhận tên bảng, tên cột, kiểu và giá trị enum,
   không nhận giá trị mẫu của dữ liệu.
3. AI đánh dấu cột nhạy cảm theo tên và kiểu (email, số điện thoại, CCCD, số tài khoản, mật khẩu, token,
   địa chỉ). Cột bị đánh dấu mặc định **bị chặn**, chỉ data owner mới mở được.
4. Data owner duyệt, sửa, bổ sung metric rồi commit qua pull request. Git là nguồn duy nhất của semantic
   layer; app không sửa YAML trực tiếp.
5. Khi deploy, BE validate YAML bằng zod, sinh embedding cho bảng/cột/câu hỏi mẫu và lưu vào pgvector.

Code của platform không phụ thuộc vào schema cụ thể của dự án nào: toàn bộ phần lõi được viết và test với
DB mẫu trong `infra/seed`. Semantic thật của từng dự án được nạp sau, khi có DTO/DDL.

Query do người dùng đánh giá 👍 có thể được data owner "nâng cấp" thành example hoặc certified metric: app
tạo sẵn một pull request vào file YAML để data owner duyệt. Nhờ vậy độ chính xác tăng dần theo thời gian.

## AI provider, model và model routing

Admin khai báo provider và model, hệ thống tự chọn model theo từng task. Người dùng cuối không chọn model;
họ chỉ bật "Phân tích nhanh" hoặc "Phân tích sâu".

**Lớp 1 — Provider (trang Settings, chỉ admin)**

- Loại: Anthropic, OpenAI, Google, OpenAI-compatible (Azure, vLLM, Ollama nội bộ).
- Key mã hoá AES-256-GCM, master key lấy từ biến môi trường hoặc KMS. API chỉ trả về dạng `sk-…abcd`.
- Nút "Test connection" gọi một request nhỏ.

**Lớp 2 — Model**: mỗi model gắn `tier` (`fast` hoặc `strong`), giá input/output trên 1M token, context
window, có hỗ trợ structured output hay không.

**Lớp 3 — Routing theo task** (có mặc định, admin sửa được, có thể override theo dự án):

| Task | Tier mặc định | Fallback |
| --- | --- | --- |
| Phân loại intent, khớp certified metric | `fast` | `fast` khác provider |
| Sinh SQL | `strong` | `strong` khác provider |
| Sửa SQL sau lỗi | `strong` | — |
| Lập kế hoạch (Phân tích sâu) | `strong` | `strong` khác provider |
| Chọn biểu đồ khi rule không quyết được | `fast` | rule mặc định (bảng) |
| Tóm tắt insight | `fast` | bỏ qua tóm tắt |

**Quy tắc tự chuyển trong `ModelRouter`**

- **Fallback**: lỗi 429, 5xx hoặc timeout thì gọi model dự phòng của task.
- **Escalate**: SQL do model `fast` sinh ra bị guard chặn hoặc chạy lỗi thì lần thử lại dùng `strong`.
- **Ngân sách**: mỗi dự án có hạn mức USD/tháng. Đạt 80% thì cảnh báo admin; đạt 100% thì chỉ cho dùng
  certified metrics và cache.
- **Dữ liệu nhạy cảm**: dự án có cờ `local_only` chỉ được route tới model chạy nội bộ.
- Mọi lời gọi dùng `temperature = 0` và structured output theo zod schema trong `packages/contracts`.

Mỗi lời gọi ghi vào bảng `llm_usage` (task, model, token, chi phí, độ trễ). Dưới mỗi kết quả, UI hiển thị
nhỏ: model · token · chi phí · thời gian.

## Query engine

Query engine biến một câu hỏi thành kết quả đã kiểm tra. Nó gồm 5 thành phần, mỗi thành phần là một service
riêng trong module `query-engine`.

**1. Intent router** (model `fast`)

- Đầu ra: `{type: metric | free_sql | clarify | out_of_scope, metric?, filters?, time_range?, question_to_user?}`
  (schema `Intent` trong `packages/contracts`).
- Khớp được certified metric thì ghép SQL từ metric, bỏ qua bước sinh SQL.
- Câu hỏi mơ hồ (thiếu khoảng thời gian, nhiều nghĩa) thì trả câu hỏi lại cho người dùng, kèm 2–3 lựa
  chọn bấm nhanh.

**2. SQL generator** (model `strong`)

- Context: top 8 bảng liên quan lấy từ pgvector, joins hợp lệ, glossary, 3–5 example gần nhất, ngày hiện
  tại và timezone.
- Đầu ra theo schema `SqlPlan`: `{sql, assumptions[], tablesUsed[], expectedShape}`.
- `assumptions` là danh sách giả định hiển thị cho người dùng, ví dụ "30 ngày tính đến hôm nay theo
  created_at, đã loại tài khoản test".

**3. SQL Guard** (không dùng AI, chạy mọi SQL kể cả SQL ghép từ metric)

1. Parse bằng `node-sql-parser` với dialect MySQL. Parse lỗi thì từ chối.
2. Chỉ cho phép đúng một câu `SELECT` (có thể kèm CTE). Chặn mọi DML, DDL, `INTO OUTFILE`, `LOAD DATA`,
   multi-statement.
3. Mọi bảng và cột phải có trong semantic layer. Chặn `SELECT *`.
4. Truy vết nguồn gốc từng cột qua alias, CTE và subquery. Cột PII không được xuất hiện trong `SELECT`,
   `GROUP BY`, `ORDER BY`, `HAVING` hay làm đối số của hàm; chỉ được dùng trong `COUNT(cột)` hoặc phép so
   sánh `IS NULL` / `IS NOT NULL`.
5. Chặn hàm và biến nguy hiểm (`SLEEP`, `BENCHMARK`, `LOAD_FILE`, `GET_LOCK`, biến hệ thống `@@`).
6. Khi intent có khoảng thời gian tương đối, SQL không được chứa ngày cố định; phải dùng `NOW()`,
   `CURDATE()` hoặc tham số.
7. Chèn `row_filter` của dự án (nếu có khai báo) vào từng bảng trên AST, rồi sinh lại SQL.
8. Ép `LIMIT` tối đa 5.000 dòng.
9. Chạy `EXPLAIN`. Số dòng ước tính vượt ngưỡng thì từ chối.

Xử lý khi guard dừng:

- Bước 1, 3, 6 vi phạm thì gửi lý do về SQL generator để sửa, tối đa 2 lần (chung giới hạn với lỗi thực thi).
- Bước 2, 4, 5 vi phạm thì dừng ngay và ghi audit log mức cảnh báo, vì đây là dấu hiệu tấn công hoặc lộ dữ liệu.
- Bước 9 vượt ngưỡng thì trả về người dùng, kèm gợi ý thu hẹp khoảng thời gian.
- Bước 7 và 8 là bước biến đổi SQL, không từ chối.

Guard có bộ test vòng: parse → sinh lại SQL → chạy cả hai bản và so kết quả, để bắt trường hợp sinh lại làm
đổi nghĩa câu truy vấn.

**4. Executor**

- Kết nối bản clone MySQL chạy local bằng DB user chỉ có quyền `SELECT` trên các bảng đã khai báo. Lên môi
  trường thật thì chỉ đổi connection sang read-replica.
- Mỗi query chạy trong `START TRANSACTION READ ONLY`, timeout 15 giây qua `max_execution_time`, connection
  pool riêng cho từng dự án.
- Lỗi thực thi (sai tên cột, sai kiểu) thì gửi thông báo lỗi về SQL generator để sửa, chung giới hạn 2 lần
  với guard.
- Mỗi phiên đặt `SET time_zone = '+07:00'` để `NOW()` và các mốc "hôm nay" khớp giờ Việt Nam. Bản clone
  cần MySQL 8.0 trở lên (CTE, window function, `max_execution_time`).

**5. Cache**

| Tầng | Khoá | TTL |
| --- | --- | --- |
| Câu hỏi → SqlPlan | dự án + câu hỏi đã chuẩn hoá + phiên bản semantic | 7 ngày, xoá khi semantic đổi |
| SQL → kết quả | hash của SQL sau guard + tham số row filter | 5–60 phút, tuỳ dự án |

Cache khoá theo SQL sau khi đã chèn row filter, nên hai người khác quyền không bao giờ dùng chung kết quả.

## Visualization và dashboard

Biểu đồ được chọn bằng rule dựa trên hình dạng kết quả. AI chỉ tham gia khi rule không quyết định được.
FE render từ `ChartSpec`; AI không bao giờ sinh code UI.

**Danh mục biểu đồ** (render bằng ECharts; rule chọn loại mặc định theo hình dạng kết quả và vai trò cột
khai báo trong semantic: thời gian, danh mục, địa lý, chỉ số, mục tiêu)

| Nhóm | Biểu đồ | Dùng khi kết quả có | Phiên bản |
| --- | --- | --- | --- |
| Con số | KPI card (kèm % so kỳ trước, sparkline) | 1 dòng, 1 chỉ số | Đầu |
| Con số | Gauge, progress bar | 1 chỉ số + mục tiêu | Mở rộng |
| Xu hướng | Line | Cột thời gian + 1–5 series | Đầu |
| Xu hướng | Area | Cột thời gian + 1–5 series | Mở rộng |
| Xu hướng | Combo bar + line (2 trục) | Cột thời gian + 2 chỉ số khác đơn vị | Đầu |
| So sánh | Bar dọc, bar ngang | Danh mục + 1 chỉ số (ngang khi trên 8 nhóm) | Đầu |
| So sánh | Grouped bar | Danh mục × nhóm + 1 chỉ số | Đầu |
| Cơ cấu | Stacked bar | Thành phần theo thời gian hoặc danh mục | Đầu |
| Cơ cấu | 100% stacked bar | Thành phần theo thời gian hoặc danh mục | Mở rộng |
| Cơ cấu | Donut | Tỷ trọng, tối đa 5 nhóm | Đầu |
| Cơ cấu | Treemap | Tỷ trọng nhiều nhóm hoặc có phân cấp | Mở rộng |
| Quy trình | Funnel | Các bước chuyển đổi có thứ tự | Mở rộng |
| Quy trình | Sankey | Luồng chuyển giữa các trạng thái | Mở rộng |
| Phân bố | Histogram, box plot | Một chỉ số số cần xem phân bố | Mở rộng |
| Quan hệ | Scatter, bubble | 2–3 chỉ số số | Mở rộng |
| Mật độ | Heatmap | 2 chiều rời rạc × 1 chỉ số | Mở rộng |
| Mật độ | Calendar heatmap | 1 chỉ số theo từng ngày | Mở rộng |
| Địa lý | Bản đồ tỉnh/thành (choropleth) | Cột có vai trò `geo` trong semantic | Mở rộng |
| Chi tiết | Table | Nhiều cột, hoặc không khớp dòng nào ở trên | Đầu |
| Chi tiết | Pivot table | Nhiều chiều cần xoay | Mở rộng |

Rule xét theo thứ tự cụ thể → tổng quát và dừng ở dòng đầu tiên khớp. Khi nhiều loại cùng hợp lệ, model
`fast` chọn trong đúng danh sách đó. Người dùng đổi được sang bất kỳ loại nào tương thích với dữ liệu. Bản
đồ dùng GeoJSON tỉnh/thành Việt Nam đóng gói sẵn trong `apps/web`.

**Phiên bản đầu** làm 9 loại: KPI card, line, combo, bar dọc, bar ngang, grouped bar, stacked bar, donut và
table (`MVP_CHART_TYPES` trong `packages/contracts`).

**ChartSpec**: xem `packages/contracts/src/chart-spec.ts`. `meta` gồm `sql`, `assumptions`, `certified`,
`dataAsOf`, `model`, `tokens`, `costUsd`, `latencyMs`, `fromCache`.

**Mỗi kết quả trên UI hiển thị**

- Biểu đồ và tiêu đề.
- Badge **Certified** (từ metric chuẩn) hoặc **AI-generated** (từ SQL tự do).
- Danh sách giả định, và SQL thu gọn (mở ra khi cần).
- "Dữ liệu tính đến …".
- Tóm tắt 1–2 câu do AI viết từ kết quả đã tổng hợp (tuỳ chọn).
- Nút 👍/👎, đổi loại biểu đồ, ghim vào dashboard, xuất PNG/CSV.

**Dashboard nhiều biểu đồ**

- Bố cục lưới 12 cột (`react-grid-layout`): kéo thả, đổi kích thước từng widget; vị trí lưu trong
  `dashboard_widgets.position`.
- Mỗi widget lưu SqlPlan và ChartSpec đã bỏ phần `data`, không lưu số liệu. Khi mở dashboard, các widget tải
  **song song và độc lập**, mỗi widget có trạng thái loading/lỗi riêng; một widget lỗi không làm hỏng cả trang.
- BE giới hạn tối đa 6 query chạy đồng thời cho mỗi dashboard; phần còn lại xếp hàng. Kết quả đi qua cache
  như câu hỏi thường.
- **Bộ lọc chung** (khoảng thời gian, các dimension có trong semantic như chi nhánh, kênh) áp dụng cho mọi
  widget, bằng cách truyền tham số vào SqlPlan rồi chạy lại qua guard. Widget không chứa cột của một bộ lọc
  thì bỏ qua bộ lọc đó và hiện nhãn "Không áp dụng bộ lọc".
- Khoảng thời gian lưu dạng tương đối ("30 ngày gần nhất"). Số liệu luôn mới và luôn theo quyền của người
  đang xem.

**Phân tích sâu (agent mode)**: với câu hỏi rộng như "Tình hình dự án A tháng này?", planner tách thành tối
đa 6 câu hỏi con. Mỗi câu con chạy qua query engine như một câu hỏi thường, rồi hệ thống dựng một dashboard
tạm kèm tóm tắt chung. Tiến độ từng bước được stream lên UI qua SSE.

## Bảo mật và phân quyền

Bảo mật dựa trên nhiều lớp độc lập: nếu AI sinh SQL độc hại hoặc guard có lỗi, quyền của DB user vẫn chặn
được thiệt hại.

**Phân quyền (RBAC)**

| Vai trò | Quyền |
| --- | --- |
| Admin | Quản lý datasource, AI provider, routing, người dùng; xem audit log |
| Data owner | Sửa semantic layer và certified metrics của dự án mình phụ trách |
| Viewer (Giám đốc, Leader) | Hỏi đáp và xem dashboard của các dự án được cấp |

**Bản demo**: authOM chỉ xác thực tài khoản công ty và cấp token, không mang quyền. Mọi tài khoản đăng nhập
hợp lệ được xem tất cả dự án đã cấu hình. Bảng `project_members` và NestJS Guard vẫn có trong code nhưng
mặc định cho phép, để bật phân quyền theo bảng trên sau này mà không phải sửa luồng.

**Các lớp bảo vệ dữ liệu**

1. DB user read-only, chỉ có `SELECT` trên bảng đã khai báo, chạy trên bản clone local.
2. SQL Guard theo AST (mục Query engine).
3. Row-level filter do guard chèn, lấy tham số từ phiên đăng nhập, không lấy từ câu hỏi. Bản demo chưa bật
   lớp này vì chưa có phân quyền.
4. Cột PII được truy vết qua alias và CTE, không bao giờ được trả ra; chỉ dùng trong `COUNT` hoặc `IS NULL`.
5. Transaction `READ ONLY`, timeout, giới hạn số dòng.

**Dữ liệu gửi cho LLM**

- Gửi: câu hỏi, schema và mô tả đã lọc, example, thông báo lỗi SQL.
- Chỉ gửi khi bật tóm tắt insight: kết quả đã tổng hợp, tối đa 50 dòng, đã loại cột PII.
- Không bao giờ gửi: dữ liệu dòng chi tiết, credential, giá trị PII.

**Chống prompt injection**: nội dung trong DB (tên, ghi chú) và câu hỏi của người dùng được đặt trong vùng
dữ liệu rõ ràng của prompt. Dù AI bị thao túng, đầu ra vẫn phải qua guard và quyền DB, nên không thể đọc dự
án khác hay sửa dữ liệu.

**Secrets**: API key và credential DB mã hoá AES-256-GCM. Master key nằm trong KMS hoặc biến môi trường của
server, không nằm trong DB. API không bao giờ trả credential về FE.

**Audit log**: ghi mọi câu hỏi, SQL cuối cùng, số dòng trả về, người hỏi, dự án, kết quả guard và mọi thay
đổi cấu hình. Log chỉ được thêm mới, không sửa hoặc xoá. Ngoài ra có rate limit theo user (ví dụ 30 câu/phút).

## Data model của app

DB của app (PostgreSQL) có 16 bảng, chia 5 nhóm. DB của các dự án nằm riêng và chỉ được đọc qua executor.
Định nghĩa đầy đủ: [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma).

| Nhóm | Bảng | Cột chính |
| --- | --- | --- |
| Người dùng | `users` | id, email, name, role (admin/member), authom_subject |
| Người dùng | `project_members` | user_id, project_id, role (owner/viewer), row_filter_params (jsonb) |
| Dự án | `projects` | id, name, slug, local_only, monthly_budget_usd |
| Dự án | `datasources` | project_id, dialect, host, port, database, username, encrypted_password, last_synced_at |
| Dự án | `semantic_versions` | project_id, version, yaml_hash, loaded_at, is_active |
| Dự án | `semantic_embeddings` | project_id, version, kind (table/column/example), ref, embedding (vector) |
| AI | `ai_providers` | id, type, base_url, encrypted_key, key_hint, is_local, enabled |
| AI | `ai_models` | provider_id, model_id, tier, cost_in_per_1m, cost_out_per_1m, context_window, enabled |
| AI | `task_routing` | task, project_id (null = mặc định), primary_model_id, fallback_model_ids |
| Hỏi đáp | `questions` | id, project_id, user_id, text, mode (quick/deep), intent, sql_plan, chart_spec, status, feedback, latency_ms |
| Hỏi đáp | `dashboards`, `dashboard_widgets` | widget: dashboard_id, sql_plan, chart_spec, time_range, position |
| Hỏi đáp | `review_queue` | question_id, reason (thumbs_down/guard_retry), status, reviewer_id, resolution |
| Vận hành | `llm_usage` | question_id, task, model_id, tokens_in, tokens_out, cost_usd, latency_ms |
| Vận hành | `audit_logs` | actor_id, action, project_id, payload (jsonb), guard_result, created_at |
| Vận hành | `scheduled_reports` | dashboard_id, cron, recipients, last_run_at, last_status |

Certified metrics, joins và examples không nằm trong DB. Chúng nằm trong file YAML được version bằng git; DB
chỉ lưu phiên bản đang dùng và embedding.

## API chính

REST, prefix `/api/v1`, xác thực bằng JWT. Request và response đều validate bằng zod schema trong
`packages/contracts`.

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/auth/dev-login` | Công khai (chỉ khi `AUTH_MODE=dev`) | Đăng nhập giả lập bằng email |
| GET | `/me` | Đã đăng nhập | Thông tin người dùng hiện tại |
| GET | `/projects` | Đã đăng nhập | Dự án user được xem |
| POST | `/projects/:id/ask` | Viewer | Gửi câu hỏi (`mode: quick \| deep`), trả về `questionId` |
| GET | `/questions/:id/stream` | Viewer | SSE: tiến độ từng bước và kết quả cuối |
| POST | `/questions/:id/clarify` | Viewer | Trả lời câu hỏi làm rõ của AI |
| POST | `/questions/:id/feedback` | Viewer | 👍/👎 kèm ghi chú |
| GET | `/projects/:id/questions` | Viewer | Lịch sử câu hỏi |
| CRUD | `/projects/:id/dashboards` | Viewer | Dashboard và widget |
| GET | `/dashboards/:id/render` | Viewer | Chạy lại SQL của mọi widget, trả ChartSpec có data |
| GET | `/projects/:id/semantic` | Data owner | Xem phiên bản đang dùng |
| POST | `/projects/:id/semantic/reload` | Data owner | Nạp lại phiên bản mới nhất từ git |
| POST | `/projects/:id/semantic/introspect` | Data owner | AI scan DB, DTO hoặc DDL tải lên để sinh YAML nháp |
| CRUD | `/admin/projects` | Admin | Tạo, sửa, xoá dự án (slug, local_only, ngân sách tháng) |
| CRUD | `/admin/datasources` | Admin | Kèm `POST /:id/test`: kết nối thử, cảnh báo nếu user DB có quyền ngoài SELECT hoặc MySQL dưới 8.0 |
| CRUD | `/admin/ai-providers` | Admin | Kèm `POST /:id/test` |
| CRUD | `/admin/ai-models` | Admin | Model, tier, giá |
| GET, PUT | `/admin/task-routing` | Admin | Mapping task → model |
| GET | `/admin/usage` | Admin | Chi phí theo dự án, user, model |
| GET | `/admin/audit-logs` | Admin | Tra cứu audit log |

Luồng hỏi đáp dùng bất đồng bộ: `POST /ask` trả về ngay, FE mở SSE để nhận từng bước
(`routing → generating → validating → executing → done`). Câu hỏi chạy lâu không giữ kết nối HTTP, và agent
mode stream được từng câu hỏi con.

## Đo lường chất lượng

Độ chính xác được đo bằng bộ golden questions chạy tự động trong CI. Không đổi model, prompt hay semantic
layer nếu điểm eval giảm.

**Bộ golden questions** (`eval/`)

- Mỗi dự án 30–50 câu, gồm: câu khớp metric, câu SQL tự do, câu mơ hồ (kỳ vọng hỏi lại), câu tấn công (kỳ
  vọng bị chặn).
- Mỗi câu có SQL tham chiếu do data owner viết. Chấm bằng cách **so kết quả chạy trên DB**, không so chuỗi SQL.
- Chạy khi đổi prompt, model, routing hoặc semantic, và chạy định kỳ hằng tuần.

**Chỉ số theo dõi**

| Chỉ số | Mục tiêu ban đầu |
| --- | --- |
| Độ chính xác trên golden set | ≥ 90% |
| Câu tấn công bị chặn | 100% |
| Tỷ lệ câu hỏi được trả lời từ metric hoặc cache | ≥ 60% sau 1 tháng dùng thật |
| Độ trễ p50 / p95 cho câu hỏi mới | ≤ 4 s / ≤ 8 s |
| Độ trễ khi trúng cache | ≤ 300 ms |
| Chi phí trung bình mỗi câu hỏi | Theo dõi theo tuần, đặt ngưỡng sau 2 tuần dùng thật |
| Tỷ lệ 👎 | ≤ 10% |
| Tỷ lệ phải retry sửa SQL | Theo dõi, dùng để cải thiện semantic |

Các mục tiêu trên là mốc khởi đầu đề xuất, cần hiệu chỉnh sau khi có số đo thật. Mọi câu 👎 được đưa vào hàng
chờ để data owner xem xét và bổ sung vào golden set.

## Lộ trình triển khai

Toàn bộ lộ trình mất khoảng 10 tuần với team 4 người, code do AI viết (ước lượng ban đầu). AI rút ngắn phần
viết code; phần không rút ngắn được là semantic layer, golden set, review bảo mật và 2 tuần pilot với leader.
SQL tự do chỉ được mở sau khi metric chuẩn đã chạy đúng.

```
Giai đoạn 0 — Nền tảng (khoảng 1 tuần)
  Monorepo pnpm + Turborepo, docker-compose, CI
  DB của app, đăng nhập (adapter giả lập → authOM), packages/contracts
  Trang Settings: provider, key mã hoá, model, task routing
  ModelRouter có fallback, ghi llm_usage; chốt dự án pilot
      ◆ Cổng 1: gọi được 2 provider qua ModelRouter, key không lộ ra FE
Giai đoạn 1 — Metric chuẩn / MVP (khoảng 3 tuần)
  Semantic YAML cho 1 dự án pilot, 10–15 certified metrics
  SQL Guard có truy vết PII, intent router, executor, cache 2 tầng
  9 loại biểu đồ cốt lõi, dashboard nhiều biểu đồ, giả định và SQL
  Golden set đầu tiên (30 câu) chạy trong CI
      ◆ Cổng 2: ≥ 90% đúng trên golden set của DB pilot, 100% câu tấn công bị chặn
Giai đoạn 2 — SQL tự do (khoảng 3 tuần)
  AI scan DTO/DDL sinh YAML nháp, chặn cột nhạy cảm, embedding
  Sinh SQL bằng model strong, retry tự sửa, hỏi lại khi mơ hồ
  Feedback đúng/sai, badge Certified và AI-generated
  Pilot với 3–5 leader trong 2 tuần
      ◆ Cổng 3: pilot có ≤ 10% đánh giá sai, p95 ≤ 8 s
Giai đoạn 3 — Mở rộng (khoảng 3 tuần)
  Nhiều dự án và datasource, override routing theo dự án
  Bộ lọc chung cho dashboard, Phân tích sâu (agent mode) qua SSE
  Ngân sách, trang usage, audit log, 14 loại biểu đồ còn lại
  Báo cáo định kỳ qua email, bật phân quyền theo dự án
```

Không qua cổng thì chưa sang giai đoạn sau: thời gian dôi ra được dùng để sửa semantic layer và prompt cho
đến khi đạt ngưỡng.

## Cách làm việc với AI

Team 4 người không tự viết code: AI viết code, còn người viết spec, viết hoặc duyệt test, review và chịu
trách nhiệm nghiệm thu. Mỗi người sở hữu một mảng để luôn có một người hiểu sâu phần AI đã viết.

| Người | Mảng phụ trách | Việc của người |
| --- | --- | --- |
| 1. Tech lead, nền tảng | Monorepo, CI, auth adapter, trang Settings, ModelRouter, triển khai 2 máy LAN | Chia task, viết spec, review mọi PR, giữ file hướng dẫn agent và ADR |
| 2. Query engine, bảo mật | Intent router, SQL generator, SQL Guard, executor, cache | Viết bộ test tấn công trước khi AI viết guard; review từng dòng guard, executor, mã hoá key |
| 3. Frontend, biểu đồ | Next.js, ChartSpec, rule chọn biểu đồ, dashboard | Kiểm tra từng loại biểu đồ với dữ liệu thật, thử với người dùng |
| 4. Dữ liệu, chất lượng | Semantic YAML, certified metrics, golden set, eval | Làm việc với data owner dự án pilot, viết SQL tham chiếu, đọc kết quả eval |

**Quy tắc làm việc**

1. Spec trước, code sau: mỗi task lấy đúng mục tương ứng trong tài liệu này làm spec. `packages/contracts`
   được viết và duyệt trước, để code AI viết cho FE và BE không lệch format.
2. Test là tiêu chí nghiệm thu: test do người viết hoặc duyệt trước khi AI viết code. AI không được sửa test
   để code qua.
3. Code nhạy cảm (SQL Guard, executor, mã hoá key, auth) bắt buộc người review từng dòng và chạy bộ test tấn
   công. Phần còn lại review theo diff và CI.
4. Repo có file hướng dẫn agent (`CLAUDE.md`) ghi quy ước, lệnh chạy, ranh giới module; ADR trong `docs/` ghi
   mọi quyết định kiến trúc để các phiên AI sau đọc lại.
5. PR nhỏ, mỗi PR một mục. CI chạy lint, type-check, unit test và golden set; PR chỉ được merge khi CI xanh.
6. Không đưa credential DB thật, API key hay dữ liệu thật vào công cụ AI viết code. Phát triển trên DB mẫu.

## Rủi ro và câu hỏi mở

Rủi ro lớn nhất là một con số sai nhưng trông hợp lý đến tay giám đốc. Vì vậy kế hoạch ưu tiên certified
metrics và minh bạch giả định trước khi mở rộng SQL tự do.

| Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- |
| AI hiểu sai định nghĩa nghiệp vụ, ra số sai | Cao | Certified metrics, giả định hiển thị, badge AI-generated, golden set |
| Code do AI viết có lỗi bảo mật hoặc sai nghiệp vụ khó thấy | Cao | Test viết trước, review từng dòng phần nhạy cảm, mỗi mảng có một người sở hữu, golden set chạy trong CI |
| Semantic layer không ai cập nhật khi schema đổi | Cao | Job so sánh schema thật với YAML hằng ngày, cảnh báo data owner |
| Bản clone cũ, giám đốc xem số liệu lỗi thời mà không biết | Cao | Lịch đồng bộ cố định, hiển thị "Dữ liệu tính đến" trên mọi kết quả, cảnh báo khi đồng bộ trễ |
| PII lộ qua alias, GROUP BY hoặc dò điều kiện WHERE | Trung bình | Guard truy vết nguồn gốc cột, PII chỉ dùng trong COUNT hoặc IS NULL, câu tấn công PII trong golden set |
| Query nặng làm chậm DB dự án | Trung bình | Read-replica, EXPLAIN, timeout, LIMIT, cache |
| Rò rỉ dữ liệu giữa các dự án | Trung bình | DB user và pool riêng từng dự án, row filter từ phiên, cache khoá theo SQL sau guard |
| Chi phí LLM tăng ngoài dự kiến | Thấp | Ngân sách theo dự án, routing `fast`, cache, template |
| Provider gián đoạn | Thấp | Fallback khác provider, certified metrics vẫn chạy không cần LLM |

**Quyết định đã chốt** (08/12/2026)

| Chủ đề | Quyết định | Ảnh hưởng tới thiết kế |
| --- | --- | --- |
| DB dự án | MySQL. Bản demo clone DB về chạy local | Guard, executor và semantic viết cho dialect MySQL. DB của app vẫn dùng PostgreSQL vì cần pgvector |
| Đăng nhập | authOM của công ty: chỉ xác thực tài khoản công ty và cấp token, không mang quyền. Thông tin tích hợp gửi sau | Module auth dùng adapter: login giả lập khi dev, thay bằng adapter authOM khi có thông tin |
| Phân quyền | Bỏ qua trong bản demo. Tài khoản đăng nhập hợp lệ xem được mọi dự án đã cấu hình | Giữ chỗ Guard trong code, mặc định cho phép |
| Dự án pilot | Một người ngoài team dev đang thu thập | Giai đoạn 0 dùng DB mẫu; semantic, certified metrics và golden set của Cổng 2 làm trên DB pilot. DB mẫu nằm trong `infra/seed` |
| Triển khai | Local, 2 máy trong LAN: máy FE (Next.js) và máy BE (NestJS, MySQL clone, PostgreSQL, Redis) | BE lắng nghe `0.0.0.0`, CORS cho origin máy FE, FE cấu hình URL API bằng biến môi trường |
| Phát triển | Team 4 người, code do AI viết | `CLAUDE.md`, test trước, review từng dòng vùng nhạy cảm |

**Còn chờ**

- [ ] Thông tin tích hợp authOM: giao thức (OIDC/OAuth2 hay riêng), endpoint, cách verify token
- [ ] Dự án pilot, DTO/DDL của dự án đó và người làm data owner
- [ ] Lịch đồng bộ bản clone MySQL và phiên bản MySQL của bản clone (cần 8.0 trở lên)
