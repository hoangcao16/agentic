/**
 * Kiểm tra datasource khi bấm "Test connection" — spec mục "Executor", "Các lớp bảo vệ dữ liệu".
 * Hàm thuần: nhận kết quả `SHOW GRANTS` và `SELECT VERSION()`, trả danh sách cảnh báo tiếng Việt.
 * Cảnh báo không chặn lưu datasource, nhưng admin phải thấy rõ.
 */

/** Quyền cho phép ghi dữ liệu, đổi cấu trúc, chạy code hoặc chạm hệ thống. */
const DANGEROUS = [
  'ALL PRIVILEGES',
  'ALL',
  'INSERT',
  'UPDATE',
  'DELETE',
  'CREATE',
  'CREATE VIEW',
  'CREATE ROUTINE',
  'CREATE TEMPORARY TABLES',
  'CREATE USER',
  'CREATE TABLESPACE',
  'CREATE ROLE',
  'DROP',
  'DROP ROLE',
  'ALTER',
  'ALTER ROUTINE',
  'INDEX',
  'REFERENCES',
  'TRIGGER',
  'EVENT',
  'EXECUTE',
  'LOCK TABLES',
  'FILE',
  'SUPER',
  'PROCESS',
  'RELOAD',
  'SHUTDOWN',
  'REPLICATION SLAVE',
  'REPLICATION CLIENT',
];

const GRANT_ON = /^GRANT\s+(.+?)\s+ON\s+(\S+)\s+TO\s+/i;
const GRANT_ROLE = /^GRANT\s+(`[^`]+`@`[^`]+`(?:\s*,\s*`[^`]+`@`[^`]+`)*)\s+TO\s+/i;

export function analyzeGrants(grants: string[]): string[] {
  const dangerous = new Set<string>();
  const warnings: string[] = [];
  let grantOption = false;
  let selectAllDatabases = false;

  for (const raw of grants) {
    const line = raw.trim();
    if (/WITH\s+GRANT\s+OPTION/i.test(line)) grantOption = true;

    const on = GRANT_ON.exec(line);
    if (on) {
      const target = on[2] ?? '';
      for (const priv of splitPrivileges(on[1] ?? '')) {
        if (priv === 'USAGE') continue;
        if (priv === 'SELECT') {
          if (target === '*.*') selectAllDatabases = true;
          continue;
        }
        if (priv === 'GRANT OPTION') grantOption = true;
        else if (DANGEROUS.includes(priv) || priv.endsWith('_ADMIN')) dangerous.add(priv);
      }
      continue;
    }

    const role = GRANT_ROLE.exec(line);
    if (role) {
      warnings.push(
        `User được gán role ${role[1]?.replace(/`/g, '')}: kiểm tra role này cũng chỉ có quyền SELECT`,
      );
    }
  }

  if (dangerous.size > 0) {
    warnings.unshift(
      `User DB có quyền ${[...dangerous].join(', ')}. User dùng cho AI Report chỉ được có quyền SELECT trên các bảng đã khai báo`,
    );
  }
  if (grantOption) warnings.push('User DB có GRANT OPTION (cấp quyền cho người khác): nên thu hồi');
  if (selectAllDatabases) {
    warnings.push('User DB đọc được mọi database (SELECT ON *.*): nên giới hạn theo database hoặc từng bảng');
  }
  return warnings;
}

/** "SELECT (`id`, `status`), INSERT" → ["SELECT", "INSERT"]; bỏ danh sách cột trong ngoặc. */
function splitPrivileges(list: string): string[] {
  return list
    .replace(/\([^)]*\)/g, '')
    .split(',')
    .map((p) => p.trim().replace(/\s+/g, ' ').toUpperCase())
    .filter(Boolean);
}

export function checkVersion(version: string): string[] {
  if (/mariadb/i.test(version)) {
    return [`Phát hiện ${version}: MariaDB chưa được hỗ trợ, guard và executor viết cho MySQL 8.0 trở lên`];
  }
  const m = /^(\d+)\.(\d+)/.exec(version);
  if (!m) return [`Không xác định được phiên bản MySQL (${version}). Cần MySQL 8.0 trở lên`];
  if (Number(m[1]) < 8) {
    return [`MySQL ${version} quá cũ. Cần 8.0 trở lên (CTE, window function, max_execution_time)`];
  }
  return [];
}
