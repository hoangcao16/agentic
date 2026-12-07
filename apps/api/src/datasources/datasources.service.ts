import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ConnectionTestResult,
  CreateDatasource,
  DatasourceView,
  UpdateDatasource,
} from '@arp/contracts';
import { Prisma, type Datasource } from '@prisma/client';
import { safeErrorMessage } from '../ai/model-router';
import { SecretBoxService } from '../common/crypto/secret-box.service';
import { PrismaService } from '../prisma/prisma.service';
import { analyzeGrants, checkVersion } from './mysql-checks';
import { DATASOURCE_PROBE, type DatasourceProbe } from './mysql-probe';

/**
 * Datasource của từng dự án (bản clone MySQL, sau này là read-replica) — CHECKLIST mục 1.A.
 * Mật khẩu DB mã hoá bằng SecretBox như API key; API không bao giờ trả mật khẩu hay bản mã về FE.
 */
@Injectable()
export class DatasourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
    @Inject(DATASOURCE_PROBE) private readonly probe: DatasourceProbe,
  ) {}

  async list(): Promise<DatasourceView[]> {
    const rows = await this.prisma.datasource.findMany({ orderBy: { host: 'asc' } });
    return rows.map(toDatasourceView);
  }

  async create(actorId: string, input: CreateDatasource): Promise<DatasourceView> {
    const project = await this.prisma.project.findUnique({ where: { id: input.projectId } });
    if (!project) throw new NotFoundException('Không tìm thấy dự án');
    try {
      const row = await this.prisma.datasource.create({
        data: {
          projectId: input.projectId,
          dialect: 'mysql',
          host: input.host,
          port: input.port,
          database: input.database,
          username: input.username,
          encryptedPassword: this.secrets.encrypt(input.password),
        },
      });
      await this.audit(actorId, 'datasource.create', row.projectId, {
        id: row.id,
        host: row.host,
        database: row.database,
        username: row.username,
      });
      return toDatasourceView(row);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Dự án này đã có datasource. Sửa datasource hiện có thay vì tạo mới');
      }
      throw err;
    }
  }

  async update(actorId: string, id: string, input: UpdateDatasource): Promise<DatasourceView> {
    await this.mustFind(id);
    const { password, lastSyncedAt, ...plain } = input;
    const row = await this.prisma.datasource.update({
      where: { id },
      data: {
        ...plain,
        ...(password ? { encryptedPassword: this.secrets.encrypt(password) } : {}),
        ...(lastSyncedAt !== undefined ? { lastSyncedAt: lastSyncedAt === null ? null : new Date(lastSyncedAt) } : {}),
      },
    });
    await this.audit(actorId, 'datasource.update', row.projectId, {
      id,
      fields: Object.keys(plain),
      passwordChanged: !!password,
      ...(lastSyncedAt !== undefined ? { lastSyncedAt } : {}),
    });
    return toDatasourceView(row);
  }

  async remove(actorId: string, id: string): Promise<void> {
    const row = await this.mustFind(id);
    await this.prisma.datasource.delete({ where: { id } });
    await this.audit(actorId, 'datasource.delete', row.projectId, { id });
  }

  /** Kết nối thử, kiểm tra user chỉ có SELECT và MySQL 8.0+. */
  async test(id: string): Promise<ConnectionTestResult> {
    const row = await this.mustFind(id);
    const password = this.secrets.decrypt(row.encryptedPassword);
    const started = Date.now();
    try {
      const { version, grants } = await this.probe.probe({
        host: row.host,
        port: row.port,
        database: row.database,
        username: row.username,
        password,
      });
      return {
        ok: true,
        latencyMs: Date.now() - started,
        warnings: [...checkVersion(version), ...analyzeGrants(grants)],
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: redact(safeErrorMessage(err), password),
        warnings: [],
      };
    }
  }

  private async mustFind(id: string): Promise<Datasource> {
    const row = await this.prisma.datasource.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Không tìm thấy datasource');
    return row;
  }

  private async audit(actorId: string, action: string, projectId: string, payload: object): Promise<void> {
    await this.prisma.auditLog.create({ data: { actorId, action, projectId, payload } });
  }
}

/** Không bao giờ trả encryptedPassword về FE. */
export function toDatasourceView(d: Datasource): DatasourceView {
  return {
    id: d.id,
    projectId: d.projectId,
    dialect: 'mysql',
    host: d.host,
    port: d.port,
    database: d.database,
    username: d.username,
    lastSyncedAt: d.lastSyncedAt?.toISOString() ?? null,
  };
}

/** Phòng trường hợp thư viện đưa mật khẩu vào thông báo lỗi. */
function redact(message: string, password: string): string {
  return password ? message.split(password).join('***') : message;
}
