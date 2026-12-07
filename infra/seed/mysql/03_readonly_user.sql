-- User chỉ đọc mà executor dùng. Chỉ có SELECT trên các bảng đã khai báo trong semantic.
-- Mật khẩu này chỉ dùng cho DB mẫu local.
CREATE USER IF NOT EXISTS 'arp_reader'@'%' IDENTIFIED BY 'reader_dev_password';
GRANT SELECT ON sample_shop.branches TO 'arp_reader'@'%';
GRANT SELECT ON sample_shop.users TO 'arp_reader'@'%';
GRANT SELECT ON sample_shop.transactions TO 'arp_reader'@'%';
FLUSH PRIVILEGES;
