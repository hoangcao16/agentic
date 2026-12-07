import { z } from 'zod';
import { ChartSpec, ChartType, StoredChartSpec } from './chart-spec.js';
import { RelativeTimeRange } from './intent.js';
import { SqlPlan } from './sql-plan.js';

/** Spec mục "Dashboard nhiều biểu đồ", "API chính". */

export const GRID_COLUMNS = 12;

/** Vị trí widget trên lưới 12 cột (react-grid-layout). */
export const WidgetPosition = z
  .object({
    x: z.number().int().min(0).max(GRID_COLUMNS - 1),
    y: z.number().int().min(0).max(1000),
    w: z.number().int().min(1).max(GRID_COLUMNS),
    h: z.number().int().min(1).max(40),
  })
  .refine((p) => p.x + p.w <= GRID_COLUMNS, { message: 'Widget vượt quá 12 cột', path: ['w'] });
export type WidgetPosition = z.infer<typeof WidgetPosition>;

export const CreateDashboard = z.object({ name: z.string().trim().min(1).max(200) });
export type CreateDashboard = z.infer<typeof CreateDashboard>;

export const UpdateDashboard = CreateDashboard;
export type UpdateDashboard = CreateDashboard;

/**
 * Ghim kết quả một câu hỏi thành widget.
 * Chỉ nhận questionId: SqlPlan lấy từ câu hỏi đã chạy trên server, không bao giờ nhận SQL từ trình duyệt.
 */
export const PinWidget = z.object({
  questionId: z.string().uuid(),
  position: WidgetPosition,
  /** Đổi loại biểu đồ so với lúc hỏi (người dùng đã chọn loại khác). */
  chartType: ChartType.optional(),
  title: z.string().trim().min(1).max(200).optional(),
});
export type PinWidget = z.infer<typeof PinWidget>;

export const UpdateLayout = z.object({
  widgets: z.array(z.object({ id: z.string().uuid(), position: WidgetPosition })).min(1).max(50),
});
export type UpdateLayout = z.infer<typeof UpdateLayout>;

export const WidgetView = z.object({
  id: z.string().uuid(),
  sqlPlan: SqlPlan,
  /** ChartSpec không có data và meta: dashboard không lưu số liệu. */
  chart: StoredChartSpec,
  timeRange: RelativeTimeRange.nullable(),
  position: WidgetPosition,
});
export type WidgetView = z.infer<typeof WidgetView>;

export const DashboardSummary = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  name: z.string(),
  ownerId: z.string().uuid(),
  widgetCount: z.number().int(),
});
export type DashboardSummary = z.infer<typeof DashboardSummary>;

export const DashboardView = DashboardSummary.omit({ widgetCount: true }).extend({
  widgets: z.array(WidgetView),
  /** Người đang xem sửa được (chủ dashboard hoặc admin). */
  canEdit: z.boolean(),
});
export type DashboardView = z.infer<typeof DashboardView>;

/** Kết quả render từng widget: độc lập, một widget lỗi không làm hỏng cả trang. */
export const RenderedWidget = z.discriminatedUnion('status', [
  z.object({ widgetId: z.string().uuid(), status: z.literal('ok'), chart: ChartSpec }),
  z.object({ widgetId: z.string().uuid(), status: z.literal('error'), message: z.string() }),
]);
export type RenderedWidget = z.infer<typeof RenderedWidget>;

export const DashboardRender = z.object({
  dashboardId: z.string().uuid(),
  widgets: z.array(RenderedWidget),
});
export type DashboardRender = z.infer<typeof DashboardRender>;
