import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Logger,
  Module,
  OnApplicationBootstrap,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type { SemanticReloadResult, SemanticStatus } from '@arp/contracts';
import { AdminOnly, CurrentUser, SessionUser } from '../auth/decorators';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { SemanticLoadError, SemanticStore, type SemanticRepo, type VersionRow } from './semantic-store';

@Injectable()
class PrismaSemanticRepo implements SemanticRepo {
  constructor(private readonly prisma: PrismaService) {}

  async projectSlug(projectId: string): Promise<string | null> {
    const p = await this.prisma.project.findUnique({ where: { id: projectId }, select: { slug: true } });
    return p?.slug ?? null;
  }

  async activeVersion(projectId: string): Promise<VersionRow | null> {
    return this.prisma.semanticVersion.findFirst({
      where: { projectId, isActive: true },
      select: { version: true, yamlHash: true, loadedAt: true },
    });
  }

  async createActiveVersion(projectId: string, yamlHash: string): Promise<VersionRow> {
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.semanticVersion.aggregate({ where: { projectId }, _max: { version: true } });
      await tx.semanticVersion.updateMany({ where: { projectId, isActive: true }, data: { isActive: false } });
      return tx.semanticVersion.create({
        data: { projectId, version: (last._max.version ?? 0) + 1, yamlHash, isActive: true },
        select: { version: true, yamlHash: true, loadedAt: true },
      });
    });
  }

  async audit(actorId: string | null, action: string, projectId: string, payload: object): Promise<void> {
    await this.prisma.auditLog.create({ data: { actorId, action, projectId, payload } });
  }
}

/**
 * Spec "API chính": GET /projects/:id/semantic, POST /projects/:id/semantic/reload.
 * Spec giao reload cho data owner; bản demo chưa có vai trò này nên tạm để admin.
 */
@Controller('projects/:id/semantic')
class SemanticController {
  constructor(private readonly store: SemanticStore) {}

  @Get()
  status(@Param('id', ParseUUIDPipe) id: string): Promise<SemanticStatus> {
    return asHttp(this.store.status(id));
  }

  @AdminOnly()
  @Post('reload')
  @HttpCode(200)
  reload(@CurrentUser() u: SessionUser, @Param('id', ParseUUIDPipe) id: string): Promise<SemanticReloadResult> {
    return asHttp(this.store.reload(u.id, id));
  }
}

/** Lỗi nạp semantic là lỗi dữ liệu do người sửa được: trả 400 kèm danh sách lỗi. */
async function asHttp<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof SemanticLoadError) {
      throw new BadRequestException({ message: err.message.split('\n')[0], issues: err.issues });
    }
    throw err;
  }
}

/** Spec quy trình bước 5: khi deploy, BE validate YAML và nạp. Một dự án lỗi không chặn cả app. */
@Injectable()
class SemanticBootstrap implements OnApplicationBootstrap {
  private readonly log = new Logger('Semantic');

  constructor(
    private readonly store: SemanticStore,
    private readonly prisma: PrismaService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const projects = await this.prisma.project.findMany({ select: { id: true, slug: true } });
    for (const p of projects) {
      try {
        const r = await this.store.reload(null, p.id);
        this.log.log(`${p.slug}: phiên bản ${r.version}${r.changed ? ' (mới)' : ''}`);
      } catch (err) {
        this.log.warn(`${p.slug}: không nạp được semantic — ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
}

@Module({
  controllers: [SemanticController],
  providers: [
    PrismaSemanticRepo,
    SemanticBootstrap,
    {
      provide: SemanticStore,
      inject: [PrismaSemanticRepo, ENV],
      useFactory: (repo: PrismaSemanticRepo, env: Env) => {
        const dir = resolve(env.SEMANTIC_DIR);
        return new SemanticStore(repo, (slug) => readFile(join(dir, `${slug}.yaml`), 'utf8'));
      },
    },
  ],
  exports: [SemanticStore],
})
export class SemanticModule {}

