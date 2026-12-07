import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import {
  CreateDashboard,
  PinWidget,
  UpdateLayout,
  type DashboardRender,
  type DashboardSummary,
  type DashboardView,
  type WidgetView,
} from '@arp/contracts';
import { CurrentUser, SessionUser } from '../auth/decorators';
import { ZodBody } from '../common/zod-body.pipe';
import { WidgetUserError, type WidgetRunner } from './dashboard-logic';
import { DashboardsService, WIDGET_RUNNER } from './dashboards.service';

/** Spec "API chính": CRUD /projects/:id/dashboards, GET /dashboards/:id/render. */
@Controller('projects/:projectId/dashboards')
class DashboardsController {
  constructor(private readonly svc: DashboardsService) {}

  @Get()
  list(@Param('projectId', ParseUUIDPipe) projectId: string): Promise<DashboardSummary[]> {
    return this.svc.list(projectId);
  }

  @Post()
  create(
    @CurrentUser() u: SessionUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body(new ZodBody(CreateDashboard)) body: CreateDashboard,
  ): Promise<DashboardView> {
    return this.svc.create(u, projectId, body);
  }

  @Get(':id')
  get(
    @CurrentUser() u: SessionUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DashboardView> {
    return this.svc.get(u, projectId, id);
  }

  @Patch(':id')
  rename(
    @CurrentUser() u: SessionUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBody(CreateDashboard)) body: CreateDashboard,
  ): Promise<DashboardView> {
    return this.svc.rename(u, projectId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() u: SessionUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.svc.remove(u, projectId, id);
  }

  @Post(':id/widgets')
  pin(
    @CurrentUser() u: SessionUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBody(PinWidget)) body: PinWidget,
  ): Promise<WidgetView> {
    return this.svc.pin(u, projectId, id, body);
  }

  @Put(':id/layout')
  @HttpCode(204)
  layout(
    @CurrentUser() u: SessionUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBody(UpdateLayout)) body: UpdateLayout,
  ): Promise<void> {
    return this.svc.updateLayout(u, projectId, id, body);
  }

  @Delete(':id/widgets/:widgetId')
  @HttpCode(204)
  removeWidget(
    @CurrentUser() u: SessionUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('widgetId', ParseUUIDPipe) widgetId: string,
  ): Promise<void> {
    return this.svc.removeWidget(u, projectId, id, widgetId);
  }
}

@Controller('dashboards')
class DashboardRenderController {
  constructor(private readonly svc: DashboardsService) {}

  @Get(':id/render')
  render(@Param('id', ParseUUIDPipe) id: string): Promise<DashboardRender> {
    return this.svc.render(id);
  }
}

/**
 * Tạm thời: chưa có SQL Guard (1.C) và executor (1.D) nên chưa chạy lại được SQL.
 * Khi có, thay bằng runner thật: SqlPlan (áp timeRange) → guard → cache → executor → ChartSpec.
 */
const pendingRunner: WidgetRunner = async () => {
  throw new WidgetUserError('Chưa tải được số liệu: phần chạy truy vấn đang được xây dựng');
};

@Module({
  controllers: [DashboardsController, DashboardRenderController],
  providers: [DashboardsService, { provide: WIDGET_RUNNER, useValue: pendingRunner }],
  exports: [DashboardsService],
})
export class DashboardsModule {}
