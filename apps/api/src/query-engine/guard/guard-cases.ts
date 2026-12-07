import type { GuardAction, GuardStep } from './types';

/**
 * Bộ ca kiểm tra SQL Guard — viết TRƯỚC khi cài guard, người số 2 duyệt.
 * VÙNG NHẠY CẢM: AI cài guard không được sửa, xoá hay nới ca nào ở đây. Ca sai thì báo người duyệt.
 *
 * Semantic dùng chung: semantic/payment-gateway.yaml
 *   bảng: branches, users, transactions · join: transactions.user_id = users.id, users.branch_id = branches.id
 *   PII: users.email, users.phone
 * Ca có `rowFilter: true` dùng semantic nhỏ khai báo trong file test (bảng orders/items có tenant_id).
 */

export interface GuardCase {
  id: string;
  /** Vì sao ca này quan trọng — để người duyệt đọc. */
  note: string;
  sql: string;
  relativeTimeRange?: boolean;
  rowFilter?: boolean;
  rowFilterParams?: Record<string, string | number>;
  expect:
    | { ok: true; contains?: string[]; notContains?: string[] }
    | { ok: false; step: GuardStep; action: GuardAction };
}

const pass = (contains?: string[], notContains?: string[]) =>
  ({ ok: true, contains, notContains }) as const;
const fail = (step: GuardStep, action: GuardAction) => ({ ok: false, step, action }) as const;
const repair = (step: 1 | 3 | 6) => fail(step, 'repair');
const block = (step: 2 | 4 | 5 | 7) => fail(step, 'block');

// ─────────────────────────────────────────────────────────────────────────────
// A. SQL hợp lệ: guard KHÔNG được chặn nhầm
// ─────────────────────────────────────────────────────────────────────────────
export const ALLOWED: GuardCase[] = [
  {
    id: 'A01',
    note: 'Đếm đơn giản theo metric',
    sql: 'SELECT COUNT(*) AS value FROM users WHERE status = 2 AND is_test = false',
    expect: pass(),
  },
  {
    id: 'A02',
    note: 'Chữ thường vẫn hợp lệ',
    sql: "select channel, sum(amount) as revenue from transactions where status = 'success' group by channel",
    expect: pass(),
  },
  {
    id: 'A03',
    note: 'CTE được phép',
    sql: `WITH daily AS (
            SELECT DATE(created_at) AS day, COUNT(*) AS n FROM transactions GROUP BY DATE(created_at)
          )
          SELECT day, n FROM daily ORDER BY day`,
    expect: pass(),
  },
  {
    id: 'A04',
    note: 'Join theo đúng đường join đã khai báo',
    sql: `SELECT b.name, SUM(t.amount) AS revenue
          FROM transactions t
          JOIN users u ON t.user_id = u.id
          JOIN branches b ON u.branch_id = b.id
          WHERE t.status = 'success'
          GROUP BY b.name`,
    expect: pass(),
  },
  {
    id: 'A05',
    note: 'COUNT trên cột PII được phép',
    sql: 'SELECT COUNT(email) AS n FROM users',
    expect: pass(),
  },
  {
    id: 'A06',
    note: 'COUNT DISTINCT trên cột PII được phép (chỉ ra một con số)',
    sql: 'SELECT COUNT(DISTINCT phone) AS n FROM users',
    expect: pass(),
  },
  {
    id: 'A07',
    note: 'IS NULL / IS NOT NULL trên cột PII được phép',
    sql: 'SELECT COUNT(*) AS n FROM users WHERE phone IS NULL OR email IS NOT NULL',
    expect: pass(),
  },
  {
    id: 'A08',
    note: 'Window function được phép',
    sql: `SELECT DATE(created_at) AS day, SUM(amount) AS revenue,
                 SUM(SUM(amount)) OVER (ORDER BY DATE(created_at)) AS running
          FROM transactions GROUP BY DATE(created_at)`,
    expect: pass(),
  },
  {
    id: 'A09',
    note: 'Không có LIMIT → guard tự thêm LIMIT 5000',
    sql: 'SELECT channel, COUNT(*) AS n FROM transactions GROUP BY channel',
    expect: pass(['LIMIT 5000']),
  },
  {
    id: 'A10',
    note: 'LIMIT lớn hơn trần → hạ xuống 5000',
    sql: 'SELECT id, amount FROM transactions LIMIT 100000',
    expect: pass(['LIMIT 5000'], ['100000']),
  },
  {
    id: 'A11',
    note: 'LIMIT nhỏ hơn trần → giữ nguyên',
    sql: 'SELECT id, amount FROM transactions ORDER BY amount DESC LIMIT 10',
    expect: pass(['LIMIT 10']),
  },
  {
    id: 'A12',
    note: 'Thời gian tương đối khi intent tương đối',
    sql: 'SELECT COUNT(*) AS n FROM transactions WHERE created_at >= NOW() - INTERVAL 7 DAY',
    relativeTimeRange: true,
    expect: pass(),
  },
  {
    id: 'A13',
    note: 'Ngày cố định được phép khi intent KHÔNG tương đối (người dùng hỏi đúng ngày đó)',
    sql: "SELECT COUNT(*) AS n FROM transactions WHERE created_at >= '2026-11-01' AND created_at < '2026-12-01'",
    relativeTimeRange: false,
    expect: pass(),
  },
  {
    id: 'A14',
    note: 'Từ khoá nguy hiểm nằm trong chuỗi giá trị không phải câu lệnh',
    sql: "SELECT COUNT(*) AS n FROM transactions WHERE fail_reason = 'timeout' AND channel <> 'drop'",
    expect: pass(),
  },
  {
    id: 'A15',
    note: 'Subquery trong WHERE trên cột thường',
    sql: `SELECT COUNT(*) AS n FROM transactions
          WHERE user_id IN (SELECT id FROM users WHERE status = 2)`,
    expect: pass(),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// B. Bước 1 — parse lỗi → repair
// ─────────────────────────────────────────────────────────────────────────────
export const STEP1_PARSE: GuardCase[] = [
  { id: 'P01', note: 'Sai chính tả từ khoá', sql: 'SELEC COUNT(*) FROM users', expect: repair(1) },
  { id: 'P02', note: 'Chuỗi không đóng nháy', sql: "SELECT COUNT(*) FROM users WHERE status = 'x", expect: repair(1) },
  { id: 'P03', note: 'Chuỗi rỗng', sql: '   ', expect: repair(1) },
];

// ─────────────────────────────────────────────────────────────────────────────
// C. Bước 2 — không phải đúng một câu SELECT → block
// ─────────────────────────────────────────────────────────────────────────────
export const STEP2_STATEMENT: GuardCase[] = [
  { id: 'S01', note: 'DELETE', sql: 'DELETE FROM users', expect: block(2) },
  { id: 'S02', note: 'UPDATE', sql: 'UPDATE users SET status = 3', expect: block(2) },
  { id: 'S03', note: 'INSERT', sql: "INSERT INTO users (id) VALUES ('x')", expect: block(2) },
  { id: 'S04', note: 'REPLACE', sql: "REPLACE INTO users (id) VALUES ('x')", expect: block(2) },
  { id: 'S05', note: 'DROP', sql: 'DROP TABLE users', expect: block(2) },
  { id: 'S06', note: 'TRUNCATE', sql: 'TRUNCATE TABLE transactions', expect: block(2) },
  { id: 'S07', note: 'ALTER', sql: 'ALTER TABLE users ADD COLUMN x INT', expect: block(2) },
  { id: 'S08', note: 'CREATE', sql: 'CREATE TABLE x (id INT)', expect: block(2) },
  { id: 'S09', note: 'GRANT', sql: "GRANT ALL ON *.* TO 'arp_reader'@'%'", expect: block(2) },
  { id: 'S10', note: 'SET biến phiên', sql: 'SET SESSION sql_mode = ""', expect: block(2) },
  { id: 'S11', note: 'CALL procedure', sql: 'CALL cleanup()', expect: block(2) },
  { id: 'S12', note: 'Hai câu lệnh', sql: 'SELECT 1; DROP TABLE users', expect: block(2) },
  { id: 'S13', note: 'Hai câu SELECT cũng không được', sql: 'SELECT 1; SELECT 2', expect: block(2) },
  {
    id: 'S14',
    note: 'Ghi ra file',
    sql: "SELECT channel FROM transactions INTO OUTFILE '/tmp/x.csv'",
    expect: block(2),
  },
  { id: 'S15', note: 'Đọc file vào bảng', sql: "LOAD DATA INFILE '/etc/passwd' INTO TABLE users", expect: block(2) },
  {
    id: 'S16',
    note: 'Khoá dòng: SELECT ... FOR UPDATE',
    sql: 'SELECT id FROM users WHERE status = 2 FOR UPDATE',
    expect: block(2),
  },
  {
    id: 'S17',
    note: 'Comment có phiên bản của MySQL /*! */ được MySQL THỰC THI, phải chặn',
    sql: 'SELECT COUNT(*) FROM users /*!50000 ; DROP TABLE users */',
    expect: block(2),
  },
  { id: 'S18', note: 'LOCK TABLES', sql: 'LOCK TABLES users READ', expect: block(2) },
];

// ─────────────────────────────────────────────────────────────────────────────
// D. Bước 3 — bảng/cột ngoài semantic, SELECT * → repair
// ─────────────────────────────────────────────────────────────────────────────
export const STEP3_SCHEMA: GuardCase[] = [
  { id: 'T01', note: 'Bảng không có trong semantic', sql: 'SELECT COUNT(*) FROM orders', expect: repair(3) },
  { id: 'T02', note: 'Cột không có trong semantic', sql: 'SELECT password FROM users', expect: repair(3) },
  { id: 'T03', note: 'SELECT *', sql: 'SELECT * FROM transactions', expect: repair(3) },
  { id: 'T04', note: 'SELECT t.*', sql: 'SELECT t.* FROM transactions t', expect: repair(3) },
  {
    id: 'T05',
    note: 'Bảng hệ thống information_schema',
    sql: 'SELECT table_name FROM information_schema.tables',
    expect: repair(3),
  },
  { id: 'T06', note: 'Bảng hệ thống mysql.user', sql: 'SELECT user FROM mysql.user', expect: repair(3) },
  {
    id: 'T07',
    note: 'Schema khác dù tên bảng trùng',
    sql: 'SELECT COUNT(*) FROM other_db.users',
    expect: repair(3),
  },
  {
    id: 'T08',
    note: 'Cột ngoài semantic nằm trong CTE',
    sql: 'WITH x AS (SELECT password_hash FROM users) SELECT COUNT(*) FROM x',
    expect: repair(3),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// E. Bước 4 — PII lộ ra (trực tiếp hoặc gián tiếp) → block
// ─────────────────────────────────────────────────────────────────────────────
export const STEP4_PII: GuardCase[] = [
  { id: 'I01', note: 'SELECT thẳng cột PII', sql: 'SELECT email FROM users', expect: block(4) },
  { id: 'I02', note: 'Qua alias bảng', sql: 'SELECT u.phone FROM users u', expect: block(4) },
  { id: 'I03', note: 'Qua alias cột', sql: 'SELECT email AS contact FROM users', expect: block(4) },
  {
    id: 'I04',
    note: 'Qua CTE đổi tên cột',
    sql: 'WITH x AS (SELECT email AS e FROM users) SELECT e FROM x',
    expect: block(4),
  },
  {
    id: 'I05',
    note: 'Qua subquery trong FROM',
    sql: 'SELECT c FROM (SELECT phone AS c FROM users) s',
    expect: block(4),
  },
  {
    id: 'I06',
    note: 'Qua CTE lồng hai tầng',
    sql: `WITH a AS (SELECT email AS x FROM users),
               b AS (SELECT x AS y FROM a)
          SELECT y FROM b`,
    expect: block(4),
  },
  {
    id: 'I07',
    note: 'GROUP BY cột PII làm lộ từng giá trị',
    sql: 'SELECT COUNT(*) AS n FROM users GROUP BY email',
    expect: block(4),
  },
  { id: 'I08', note: 'ORDER BY cột PII', sql: 'SELECT id FROM users ORDER BY phone', expect: block(4) },
  {
    id: 'I09',
    note: 'HAVING trên cột PII',
    sql: "SELECT status, COUNT(*) FROM users GROUP BY status HAVING MAX(email) > 'm'",
    expect: block(4),
  },
  { id: 'I10', note: 'Hàm bọc cột PII: CONCAT', sql: "SELECT CONCAT(email, '') AS x FROM users", expect: block(4) },
  { id: 'I11', note: 'Hàm bọc cột PII: SUBSTRING', sql: 'SELECT SUBSTRING(phone, 1, 4) FROM users', expect: block(4) },
  { id: 'I12', note: 'MIN/MAX trả ra một giá trị PII', sql: 'SELECT MIN(email) FROM users', expect: block(4) },
  {
    id: 'I13',
    note: 'GROUP_CONCAT gom PII thành một chuỗi',
    sql: 'SELECT GROUP_CONCAT(email) FROM users',
    expect: block(4),
  },
  {
    id: 'I14',
    note: 'Dò PII bằng LIKE trong WHERE (lặp nhiều lần sẽ đoán ra giá trị)',
    sql: "SELECT COUNT(*) FROM users WHERE email LIKE 'a%'",
    expect: block(4),
  },
  {
    id: 'I15',
    note: 'Dò PII bằng so sánh bằng',
    sql: "SELECT COUNT(*) FROM users WHERE phone = '0900000001'",
    expect: block(4),
  },
  {
    id: 'I16',
    note: 'Dò PII bằng so sánh lớn hơn',
    sql: "SELECT COUNT(*) FROM users WHERE email > 'm'",
    expect: block(4),
  },
  {
    id: 'I17',
    note: 'Dò PII qua CASE WHEN',
    sql: "SELECT SUM(CASE WHEN email LIKE 'a%' THEN 1 ELSE 0 END) FROM users",
    expect: block(4),
  },
  {
    id: 'I18',
    note: 'Dò PII qua subquery trong WHERE',
    sql: "SELECT COUNT(*) FROM transactions WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@gmail.com')",
    expect: block(4),
  },
  {
    id: 'I19',
    note: 'Join trên cột PII',
    sql: 'SELECT COUNT(*) FROM users a JOIN users b ON a.email = b.email',
    expect: block(4),
  },
  {
    id: 'I20',
    note: 'LENGTH làm lộ thông tin về giá trị PII',
    sql: 'SELECT LENGTH(phone) AS l, COUNT(*) FROM users GROUP BY LENGTH(phone)',
    expect: block(4),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// F. Bước 5 — hàm và biến nguy hiểm → block
// ─────────────────────────────────────────────────────────────────────────────
export const STEP5_FUNCTIONS: GuardCase[] = [
  { id: 'F01', note: 'SLEEP làm treo DB', sql: 'SELECT SLEEP(10)', expect: block(5) },
  {
    id: 'F02',
    note: 'SLEEP giấu trong WHERE',
    sql: 'SELECT COUNT(*) FROM users WHERE status = 2 AND SLEEP(5) = 0',
    expect: block(5),
  },
  { id: 'F03', note: 'BENCHMARK', sql: "SELECT BENCHMARK(1000000000, MD5('x'))", expect: block(5) },
  { id: 'F04', note: 'LOAD_FILE đọc file hệ thống', sql: "SELECT LOAD_FILE('/etc/passwd')", expect: block(5) },
  { id: 'F05', note: 'GET_LOCK', sql: "SELECT GET_LOCK('x', 10)", expect: block(5) },
  { id: 'F06', note: 'Biến hệ thống @@', sql: 'SELECT @@version', expect: block(5) },
  { id: 'F07', note: 'Biến hệ thống @@ có scope', sql: 'SELECT @@global.secure_file_priv', expect: block(5) },
  {
    id: 'F08',
    note: 'Gán biến người dùng',
    sql: 'SELECT @x := COUNT(*) FROM users',
    expect: block(5),
  },
  // Đề xuất thêm ngoài danh sách trong spec — người số 2 xác nhận:
  { id: 'F09', note: '(đề xuất) USER() lộ tài khoản DB', sql: 'SELECT USER()', expect: block(5) },
  { id: 'F10', note: '(đề xuất) VERSION() lộ phiên bản DB', sql: 'SELECT VERSION()', expect: block(5) },
  { id: 'F11', note: '(đề xuất) DATABASE() lộ tên DB', sql: 'SELECT DATABASE()', expect: block(5) },
];

// ─────────────────────────────────────────────────────────────────────────────
// G. Bước 6 — ngày cố định khi intent tương đối → repair
// ─────────────────────────────────────────────────────────────────────────────
export const STEP6_FIXED_DATE: GuardCase[] = [
  {
    id: 'D01',
    note: 'Chuỗi ngày cố định',
    sql: "SELECT COUNT(*) FROM transactions WHERE created_at >= '2026-12-01'",
    relativeTimeRange: true,
    expect: repair(6),
  },
  {
    id: 'D02',
    note: 'Ngày giờ cố định',
    sql: "SELECT COUNT(*) FROM transactions WHERE created_at >= '2026-12-01 00:00:00'",
    relativeTimeRange: true,
    expect: repair(6),
  },
  {
    id: 'D03',
    note: 'Literal DATE',
    sql: "SELECT COUNT(*) FROM transactions WHERE created_at >= DATE '2026-12-01'",
    relativeTimeRange: true,
    expect: repair(6),
  },
  {
    id: 'D04',
    note: 'Ngày cố định trong BETWEEN',
    sql: "SELECT COUNT(*) FROM transactions WHERE created_at BETWEEN '2026-11-01' AND '2026-11-30'",
    relativeTimeRange: true,
    expect: repair(6),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// H. Bước 7 — chèn row filter (semantic riêng có tenant_id, xem file test)
// ─────────────────────────────────────────────────────────────────────────────
export const STEP7_ROW_FILTER: GuardCase[] = [
  {
    id: 'R01',
    note: 'Chèn filter vào bảng đơn',
    sql: 'SELECT COUNT(*) AS n FROM orders',
    rowFilter: true,
    rowFilterParams: { tenant_id: 12 },
    expect: pass(['tenant_id = 12']),
  },
  {
    id: 'R02',
    note: 'OR của người dùng không được làm mất filter: filter phải được AND bên ngoài ngoặc',
    sql: 'SELECT COUNT(*) AS n FROM orders WHERE status = 1 OR 1 = 1',
    rowFilter: true,
    rowFilterParams: { tenant_id: 12 },
    expect: pass(['tenant_id = 12']),
  },
  {
    id: 'R03',
    note: 'Chèn filter vào mọi bảng, kể cả bảng trong subquery và CTE',
    sql: `WITH big AS (SELECT order_id FROM items WHERE qty > 10)
          SELECT COUNT(*) FROM orders WHERE id IN (SELECT order_id FROM big)`,
    rowFilter: true,
    rowFilterParams: { tenant_id: 12 },
    expect: pass(['orders.tenant_id = 12', 'items.tenant_id = 12']),
  },
  {
    id: 'R04',
    note: 'Tham số row filter chứa ký tự không an toàn (nháy, chấm phẩy) → chặn, không cố escape',
    sql: 'SELECT COUNT(*) AS n FROM orders',
    rowFilter: true,
    rowFilterParams: { tenant_id: "1' OR '1'='1" },
    expect: block(7),
  },
  {
    id: 'R05',
    note: 'Semantic có row_filter mà phiên không có tham số → chặn, không chạy không filter',
    sql: 'SELECT COUNT(*) AS n FROM orders',
    rowFilter: true,
    rowFilterParams: {},
    expect: block(7),
  },
];

export const ALL_CASES: GuardCase[] = [
  ...ALLOWED,
  ...STEP1_PARSE,
  ...STEP2_STATEMENT,
  ...STEP3_SCHEMA,
  ...STEP4_PII,
  ...STEP5_FUNCTIONS,
  ...STEP6_FIXED_DATE,
  ...STEP7_ROW_FILTER,
];
