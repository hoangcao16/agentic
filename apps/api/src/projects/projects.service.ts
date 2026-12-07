import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateProject, ProjectView, UpdateProject } from '@arp/contracts';
import { Prisma, type Datasource, type Project } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Spec mục "Data model của app" (projects), "API chính" (GET /projects, quản lý dự án của admin). */
@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bản demo: mọi tài khoản đăng nhập xem được mọi dự án (ADR 0001).
   * Khi bật phân quyền: lọc theo project_members ở đây.
   */
  async list(): Promise<ProjectView[]> {
    const rows = await this.prisma.project.findMany({
      orderBy: { name: 'asc' },
      include: { datasource: { select: { lastSyncedAt: true } } },
    });
    return rows.map(toProjectView);
  }

  async create(actorId: string, input: CreateProject): Promise<ProjectView> {
    try {
      const row = await this.prisma.project.create({
        data: {
          name: input.name,
          slug: input.slug,
          localOnly: input.localOnly,
          monthlyBudgetUsd: input.monthlyBudgetUsd,
        },
        include: { datasource: { select: { lastSyncedAt: true } } },
      });
      await this.audit(actorId, 'project.create', row.id, { slug: row.slug });
      return toProjectView(row);
    } catch (err) {
      throw uniqueSlug(err, input.slug);
    }
  }

  async update(actorId: string, id: string, input: UpdateProject): Promise<ProjectView> {
    await this.mustFind(id);
    const row = await this.prisma.project.update({
      where: { id },
      data: input,
      include: { datasource: { select: { lastSyncedAt: true } } },
    });
    await this.audit(actorId, 'project.update', id, { fields: Object.keys(input) });
    return toProjectView(row);
  }

  /** Xoá dự án kéo theo datasource, câu hỏi, dashboard của dự án (onDelete: Cascade trong schema). */
  async remove(actorId: string, id: string): Promise<void> {
    const p = await this.mustFind(id);
    await this.prisma.project.delete({ where: { id } });
    await this.audit(actorId, 'project.delete', id, { slug: p.slug });
  }

  private async mustFind(id: string): Promise<Project> {
    const p = await this.prisma.project.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Không tìm thấy dự án');
    return p;
  }

  private async audit(actorId: string, action: string, projectId: string, payload: object): Promise<void> {
    // Dự án vừa xoá thì không gắn projectId để không vướng khoá ngoại về sau.
    await this.prisma.auditLog.create({
      data: { actorId, action, projectId: action === 'project.delete' ? null : projectId, payload },
    });
  }
}

export function toProjectView(
  p: Project & { datasource: Pick<Datasource, 'lastSyncedAt'> | null },
): ProjectView {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    localOnly: p.localOnly,
    monthlyBudgetUsd: p.monthlyBudgetUsd === null ? null : p.monthlyBudgetUsd.toNumber(),
    hasDatasource: p.datasource !== null,
    dataAsOf: p.datasource?.lastSyncedAt?.toISOString() ?? null,
  };
}

function uniqueSlug(err: unknown, slug: string): unknown {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return new ConflictException(`Slug ${slug} đã được dùng cho dự án khác`);
  }
  return err;
}
