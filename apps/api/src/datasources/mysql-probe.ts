import { Injectable } from '@nestjs/common';
import type { RowDataPacket } from 'mysql2';
import { createConnection } from 'mysql2/promise';

export interface ProbeTarget {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
}

export interface ProbeResult {
  version: string;
  grants: string[];
}

/** Kết nối thử datasource. Tách thành interface để test service không cần MySQL thật. */
export interface DatasourceProbe {
  probe(target: ProbeTarget): Promise<ProbeResult>;
}

export const DATASOURCE_PROBE = Symbol('DATASOURCE_PROBE');

const CONNECT_TIMEOUT_MS = 5_000;

/**
 * Chỉ chạy hai câu đọc cố định: SELECT VERSION() và SHOW GRANTS. Không chạy SQL nào từ người dùng.
 * Truy vấn dữ liệu dự án đi qua SQL Guard và executor, không qua đây.
 */
@Injectable()
export class MysqlProbe implements DatasourceProbe {
  async probe(t: ProbeTarget): Promise<ProbeResult> {
    const conn = await createConnection({
      host: t.host,
      port: t.port,
      database: t.database,
      user: t.username,
      password: t.password,
      connectTimeout: CONNECT_TIMEOUT_MS,
      multipleStatements: false,
    });
    try {
      const [versionRows] = await conn.query<RowDataPacket[]>('SELECT VERSION() AS v');
      const [grantRows] = await conn.query<RowDataPacket[]>('SHOW GRANTS FOR CURRENT_USER()');
      return {
        version: String(versionRows[0]?.v ?? ''),
        // Mỗi dòng SHOW GRANTS có đúng một cột, tên cột phụ thuộc user nên lấy giá trị đầu tiên.
        grants: grantRows.map((r) => String(Object.values(r)[0] ?? '')),
      };
    } finally {
      await conn.end().catch(() => undefined);
    }
  }
}
