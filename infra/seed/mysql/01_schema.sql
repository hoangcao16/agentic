-- DB dự án mẫu "payment-gateway" để phát triển và test khi chưa có DB dự án thật.
-- Khớp với semantic/payment-gateway.yaml.
USE sample_shop;

CREATE TABLE branches (
  id         INT PRIMARY KEY AUTO_INCREMENT,
  name       VARCHAR(100) NOT NULL,
  province   VARCHAR(100) NOT NULL
);

CREATE TABLE users (
  id          CHAR(36) PRIMARY KEY,
  email       VARCHAR(255) NOT NULL,
  phone       VARCHAR(20),
  status      SMALLINT NOT NULL COMMENT '1=pending, 2=verified, 3=locked',
  is_test     BOOLEAN NOT NULL DEFAULT FALSE,
  branch_id   INT NOT NULL,
  created_at  DATETIME NOT NULL,
  CONSTRAINT fk_users_branch FOREIGN KEY (branch_id) REFERENCES branches(id),
  INDEX idx_users_created_at (created_at)
);

CREATE TABLE transactions (
  id           BIGINT PRIMARY KEY AUTO_INCREMENT,
  user_id      CHAR(36) NOT NULL,
  amount       DECIMAL(18, 0) NOT NULL COMMENT 'VND',
  channel      VARCHAR(20) NOT NULL COMMENT 'app, web, pos',
  status       VARCHAR(20) NOT NULL COMMENT 'success, failed, pending',
  fail_reason  VARCHAR(50),
  created_at   DATETIME NOT NULL,
  CONSTRAINT fk_tx_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_tx_created_at (created_at),
  INDEX idx_tx_status (status)
);
