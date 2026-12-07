-- Dữ liệu giả lập, sinh bằng hàm ngẫu nhiên có seed cố định để mọi máy ra cùng một bộ số.
-- Khoảng 3.000 user và 40.000 giao dịch trải đều 180 ngày gần nhất.
USE sample_shop;

SET SESSION cte_max_recursion_depth = 100000;

INSERT INTO branches (name, province) VALUES
  ('Chi nhánh Hà Nội', 'Hà Nội'),
  ('Chi nhánh Hồ Chí Minh', 'Hồ Chí Minh'),
  ('Chi nhánh Đà Nẵng', 'Đà Nẵng'),
  ('Chi nhánh Cần Thơ', 'Cần Thơ'),
  ('Chi nhánh Hải Phòng', 'Hải Phòng');

INSERT INTO users (id, email, phone, status, is_test, branch_id, created_at)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 3000)
SELECT
  UUID(),
  CONCAT('user', n, '@example.com'),
  CONCAT('09', LPAD(n, 8, '0')),
  CASE WHEN RAND(n) < 0.75 THEN 2 WHEN RAND(n) < 0.95 THEN 1 ELSE 3 END,
  n % 50 = 0,
  1 + (n % 5),
  DATE_SUB(NOW(), INTERVAL FLOOR(RAND(n * 7) * 180 * 24 * 60) MINUTE)
FROM seq;

INSERT INTO transactions (user_id, amount, channel, status, fail_reason, created_at)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 40000),
u AS (SELECT id, ROW_NUMBER() OVER (ORDER BY created_at) AS rn FROM users)
SELECT
  u.id,
  ROUND(10000 + RAND(seq.n) * 4990000, -3),
  ELT(1 + (seq.n % 3), 'app', 'web', 'pos'),
  CASE WHEN RAND(seq.n * 3) < 0.88 THEN 'success'
       WHEN RAND(seq.n * 3) < 0.97 THEN 'failed'
       ELSE 'pending' END,
  NULL,
  DATE_SUB(NOW(), INTERVAL FLOOR(RAND(seq.n * 11) * 180 * 24 * 60) MINUTE)
FROM seq
JOIN u ON u.rn = 1 + (seq.n % 3000);

UPDATE transactions
SET fail_reason = ELT(1 + (id % 4), 'insufficient_funds', 'timeout', 'bank_rejected', 'otp_failed')
WHERE status = 'failed';
