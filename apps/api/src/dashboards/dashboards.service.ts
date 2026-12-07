import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  RelativeTimeRange,
  SqlPlan,
  StoredChartSpec,
  WidgetPosition,
  type CreateDashboard,
  type DashboardRender,
  type DashboardSummary,
  type DashboardView,
  type PinWidget,
  type UpdateLayout,
  type WidgetView,
} from '@arp/contracts';
import { Prisma, type Dashboard, type DashboardWidget } from '@prisma/client';
import type { SessionUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { PinError, renderWidgets, widgetFromQuestion, type StoredWidget, type WidgetRunner } from './dashboard-logic';

export const WIDGET_RUNNER = Symbol('WIDGET_RUNNER');

/**
 * Dashboard và widget — spec "Dashboard nhiều biểu đồ", "API chính". CHECKLIST mục 1.I.
 * Bản demo: mọi người đăng nhập xem được dashboard của mọi dự án; chỉ chủ dashboard hoặc admin sửa/xoá.
 */
@Injectable()
export class DashboardsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(WIDGET_RUNNER) private readonly runWidget: WidgetRunner,
  ) {}

  async list(projectId: string): Promise<DashboardSummary[]> {
    await this.mustFindProject(projectId);
    const rows = await this.prisma.dashboard.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { widgets: true } } },
    });
    return rows.map((d) => ({
      id: d.id,
      projectId: d.projectId,
      name: d.name,
      ownerId: d.ownerId,
      widgetCount: d._count.widgets,
    }));
  }

  async get(user: SessionUser, projectId: string, id: string): Promise<DashboardView> {
    const d = await this.mustFind(projectId, id);
    const widgets = await this.prisma.dashboardWidget.findMany({ where: { dashboardId: id } });
    return {
      id: d.id,
      projectId: d.projectId,
      name: d.name,
      ownerId: d.ownerId,
      canEdit: canEdit(user, d),
      widgets: widgets.map(toWidgetView),
    };
  }

  async create(user: SessionUser, projectId: string, input: CreateDashboard): Promise<DashboardView> {
    await this.mustFindProject(projectId);
    const d = await this.prisma.dashboard.create({ data: { projectId, ownerId: user.id, name: input.name } });
    await this.audit(user.id, 'dashboard.create', projectId, { id: d.id });
    return { id: d.id, projectId, name: d.name, ownerId: d.ownerId, canEdit: true, widgets: [] };
  }

  async rename(user: SessionUser, projectId: string, id: string, input: CreateDashboard): Promise<DashboardView> {
    await this.mustEdit(user, projectId, id);
    await this.prisma.dashboard.update({ where: { id }, data: { name: input.name } });
    return this.get(user, projectId, id);
  }

  async remove(user: SessionUser, projectId: string, id: string): Promise<void> {
    await this.mustEdit(user, projectId, id);
    await this.prisma.dashboard.delete({ where: { id } });
    await this.audit(user.id, 'dashboard.delete', projectId, { id });
  }

  /** Ghim kết quả một câu hỏi. SqlPlan lấy từ bảng questions, không nhận từ trình duyệt. */
  async pin(user: SessionUser, projectId: string, id: string, input: PinWidget): Promise<WidgetView> {
    await this.mustEdit(user, projectId, id);
    const q = await this.prisma.question.findUnique({ where: { id: input.questionId } });
    if (!q) throw new NotFoundException('Không tìm thấy câu hỏi');
    let widget: Omit<StoredWidget, 'id'>;
    try {
      widget = widgetFromQuestion(q, projectId, { chartType: input.chartType, title: input.title });
    } catch (err) {
      if (err instanceof PinError) throw new BadRequestException(err.message);
      throw err;
    }
    const row = await this.prisma.dashboardWidget.create({
      data: {
        dashboardId: id,
        sqlPlan: widget.sqlPlan as Prisma.InputJsonValue,
        chartSpec: widget.chart as Prisma.InputJsonValue,
        timeRange: widget.timeRange === null ? Prisma.JsonNull : (widget.timeRange as Prisma.InputJsonValue),
        position: input.position as Prisma.InputJsonValue,
      },
    });
    await this.audit(user.id, 'dashboard.pin', projectId, { dashboardId: id, widgetId: row.id, questionId: q.id });
    return toWidgetView(row);
  }

  /** Lưu vị trí sau khi kéo thả / đổi kích thước. Mọi widget phải thuộc dashboard này. */
  async updateLayout(user: SessionUser, projectId: string, id: string, input: UpdateLayout): Promise<void> {
    await this.mustEdit(user, projectId, id);
    const own = await this.prisma.dashboardWidget.findMany({ where: { dashboardId: id }, select: { id: true } });
    const ownIds = new Set(own.map((w) => w.id));
    const foreign = input.widgets.find((w) => !ownIds.has(w.id));
    if (foreign) throw new BadRequestException('Có widget không thuộc dashboard này');
    await this.prisma.$transaction(
      input.widgets.map((w) =>
        this.prisma.dashboardWidget.update({
          where: { id: w.id },
          data: { position: w.position as Prisma.InputJsonValue },
        }),
      ),
    );
  }

  async removeWidget(user: SessionUser, projectId: string, id: string, widgetId: string): Promise<void> {
    await this.mustEdit(user, projectId, id);
    const { count } = await this.prisma.dashboardWidget.deleteMany({ where: { id: widgetId, dashboardId: id } });
    if (count === 0) throw new NotFoundException('Không tìm thấy widget');
  }

  /** GET /dashboards/:id/render — chạy lại SQL của mọi widget, tối đa 6 cùng lúc, mỗi widget độc lập. */
  async render(id: string): Promise<DashboardRender> {
    const d = await this.prisma.dashboard.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Không tìm thấy dashboard');
    const rows = await this.prisma.dashboardWidget.findMany({ where: { dashboardId: id } });
    const widgets: StoredWidget[] = rows.map((r) => {
      const v = toWidgetView(r);
      return { id: v.id, sqlPlan: v.sqlPlan, chart: v.chart, timeRange: v.timeRange };
    });
    return { dashboardId: id, widgets: await renderWidgets(widgets, this.runWidget) };
  }

  private async mustFindProject(projectId: string): Promise<void> {
    const p = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!p) throw new NotFoundException('Không tìm thấy dự án');
  }

  private async mustFind(projectId: string, id: string): Promise<Dashboard> {
    const d = await this.prisma.dashboard.findFirst({ where: { id, projectId } });
    if (!d) throw new NotFoundException('Không tìm thấy dashboard');
    return d;
  }

  private async mustEdit(user: SessionUser, projectId: string, id: string): Promise<Dashboard> {
    const d = await this.mustFind(projectId, id);
    if (!canEdit(user, d)) throw new ForbiddenException('Chỉ người tạo dashboard hoặc admin được sửa');
    return d;
  }

  private async audit(actorId: string, action: string, projectId: string, payload: object): Promise<void> {
    await this.prisma.auditLog.create({ data: { actorId, action, projectId, payload } });
  }
}

function canEdit(user: SessionUser, d: Pick<Dashboard, 'ownerId'>): boolean {
  return user.role === 'admin' || d.ownerId === user.id;
}

/** Cột JSON đọc từ DB được kiểm tra lại bằng schema trong contracts. */
export function toWidgetView(r: DashboardWidget): WidgetView {
  return {
    id: r.id,
    sqlPlan: SqlPlan.parse(r.sqlPlan),
    chart: StoredChartSpec.parse(r.chartSpec),
    timeRange: r.timeRange === null ? null : RelativeTimeRange.nullable().parse(r.timeRange),
    position: WidgetPosition.parse(r.position),
  };
}
