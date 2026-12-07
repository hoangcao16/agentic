import { describe, expect, it } from 'vitest';
import { analyzeGrants, checkVersion } from './mysql-checks';

/** Spec mục "Executor" và "Các lớp bảo vệ dữ liệu": user DB chỉ có SELECT; bản clone cần MySQL 8.0+. */

describe('analyzeGrants', () => {
  it('chỉ SELECT trên từng bảng của DB dự án → không cảnh báo', () => {
    expect(
      analyzeGrants([
        "GRANT USAGE ON *.* TO `arp_reader`@`%`",
        "GRANT SELECT ON `sample_shop`.`users` TO `arp_reader`@`%`",
        "GRANT SELECT ON `sample_shop`.`transactions` TO `arp_reader`@`%`",
      ]),
    ).toEqual([]);
  });

  it('SELECT trên cả database → không cảnh báo quyền ghi', () => {
    expect(analyzeGrants(["GRANT SELECT ON `sample_shop`.* TO `arp_reader`@`%`"])).toEqual([]);
  });

  it('SELECT cấp cột → không cảnh báo', () => {
    expect(analyzeGrants(['GRANT SELECT (`id`, `status`) ON `sample_shop`.`users` TO `r`@`%`'])).toEqual([]);
  });

  it.each(['INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'CREATE', 'INDEX', 'TRIGGER', 'EXECUTE', 'LOCK TABLES'])(
    'có quyền %s → cảnh báo quyền ghi',
    (priv) => {
      const w = analyzeGrants([`GRANT SELECT, ${priv} ON \`sample_shop\`.* TO \`r\`@\`%\``]);
      expect(w).toHaveLength(1);
      expect(w[0]).toContain(priv);
      expect(w[0]).toMatch(/chỉ được có quyền SELECT/);
    },
  );

  it('ALL PRIVILEGES → cảnh báo', () => {
    const w = analyzeGrants(['GRANT ALL PRIVILEGES ON `sample_shop`.* TO `r`@`%`']);
    expect(w.join(' ')).toContain('ALL PRIVILEGES');
  });

  it('quyền hệ thống trên *.* (FILE, SUPER, PROCESS) → cảnh báo', () => {
    const w = analyzeGrants(['GRANT SELECT, FILE, PROCESS ON *.* TO `r`@`%`']);
    expect(w.join(' ')).toContain('FILE');
    expect(w.join(' ')).toContain('PROCESS');
  });

  it('quyền động của MySQL 8 (…_ADMIN) → cảnh báo', () => {
    const w = analyzeGrants(['GRANT SYSTEM_VARIABLES_ADMIN,BACKUP_ADMIN ON *.* TO `r`@`%`']);
    expect(w.join(' ')).toContain('SYSTEM_VARIABLES_ADMIN');
  });

  it('WITH GRANT OPTION → cảnh báo', () => {
    const w = analyzeGrants(['GRANT SELECT ON `sample_shop`.* TO `r`@`%` WITH GRANT OPTION']);
    expect(w.join(' ')).toContain('GRANT OPTION');
  });

  it('SELECT trên *.* (đọc được mọi database) → cảnh báo nên giới hạn', () => {
    const w = analyzeGrants(['GRANT SELECT ON *.* TO `r`@`%`']);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/mọi database/);
  });

  it('được gán role → cảnh báo cần kiểm tra quyền của role', () => {
    const w = analyzeGrants(['GRANT `app_writer`@`%` TO `r`@`%`']);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('app_writer');
  });

  it('không phân biệt hoa thường', () => {
    expect(analyzeGrants(['grant select, insert on `db`.* to `r`@`%`'])[0]).toContain('INSERT');
  });

  it('mỗi quyền chỉ cảnh báo một lần dù xuất hiện ở nhiều dòng', () => {
    const w = analyzeGrants([
      'GRANT SELECT, INSERT ON `db`.`a` TO `r`@`%`',
      'GRANT SELECT, INSERT ON `db`.`b` TO `r`@`%`',
    ]);
    expect(w).toHaveLength(1);
  });
});

describe('checkVersion', () => {
  it.each(['8.0.36', '8.4.3', '9.1.0', '8.0.40-log'])('%s → không cảnh báo', (v) => {
    expect(checkVersion(v)).toEqual([]);
  });

  it('5.7 → cảnh báo cần 8.0 trở lên', () => {
    expect(checkVersion('5.7.44-log')[0]).toMatch(/8\.0/);
  });

  it('MariaDB → cảnh báo chưa được hỗ trợ', () => {
    expect(checkVersion('10.11.6-MariaDB')[0]).toMatch(/MariaDB/);
  });

  it('chuỗi lạ → cảnh báo không xác định được phiên bản', () => {
    expect(checkVersion('unknown')).toHaveLength(1);
  });
});
