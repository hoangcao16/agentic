import {
  ChartSpec,
  Intent,
  SqlPlan,
  type ChartType,
  type RelativeTimeRange,
  type RenderedWidget,
  type StoredChartSpec,
} from '@arp/contracts';
import { runLimited } from '../common/run-limited';

/**
 * Logic dashboard không phụ thuộc DB — spec mục "Dashboard nhiều biểu đồ". CHECKLIST mục 1.I.
 */

/** Spec: BE giới hạn tối đa 6 query chạy đồng thời cho mỗi dashboard. */
export const MAX_CONCURRENT_WIDGETS = 6;

export interface StoredWidget {
  id: string;
  sqlPlan: SqlPlan;
  chart: StoredChartSpec;
  timeRange: RelativeTimeRange | null;
}

export class PinError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PinError';
  }
}

/** Câu hỏi đã lưu trong bảng questions (các cột JSON chưa được kiểm tra kiểu). */
export interface StoredQuestion {
  projectId: string;
  status: string;
  sqlPlan: unknown;
  chartSpec: unknown;
  intent: unknown;
}

/**
 * Tạo widget từ câu hỏi đã chạy xong. SqlPlan lấy từ server, không nhận từ trình duyệt.
 * Widget chỉ lưu SqlPlan và ChartSpec không có data: số liệu luôn tính lại khi mở dashboard.
 */
export function widgetFromQuestion(
  q: StoredQuestion,
  projectId: string,
  overrides: { chartType?: ChartType; title?: string },
): Omit<StoredWidget, 'id'> {
  if (q.projectId !== projectId) throw new PinError('Câu hỏi không thuộc dự án của dashboard này');
  if (q.status !== 'done') throw new PinError('Câu hỏi chưa có kết quả, chưa ghim được');

  const plan = SqlPlan.safeParse(q.sqlPlan);
  const spec = ChartSpec.safeParse(q.chartSpec);
  if (!plan.success || !spec.success) throw new PinError('Kết quả câu hỏi không hợp lệ, hãy hỏi lại rồi ghim');

  const { data: _data, meta: _meta, ...chart } = spec.data;
  return {
    sqlPlan: plan.data,
    chart: {
      ...chart,
      ...(overrides.chartType ? { type: overrides.chartType } : {}),
      ...(overrides.title ? { title: overrides.title } : {}),
    },
    timeRange: timeRangeOf(q.intent),
  };
}

function timeRangeOf(intent: unknown): RelativeTimeRange | null {
  const parsed = Intent.safeParse(intent);
  if (!parsed.success) return null;
  const i = parsed.data;
  return i.type === 'metric' || i.type === 'free_sql' ? (i.timeRange ?? null) : null;
}

/** Chạy lại SQL của một widget (qua guard + executor + cache) và trả ChartSpec có data. */
export type WidgetRunner = (widget: StoredWidget) => Promise<ChartSpec>;

/** Lỗi người xem tự xử lý được (ví dụ thu hẹp khoảng thời gian): hiện nguyên văn. */
export class WidgetUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WidgetUserError';
  }
}

const GENERIC_ERROR = 'Không tải được biểu đồ này. Thử lại sau.';

/** Render song song, tối đa 6 cùng lúc, mỗi widget thành công hay lỗi độc lập. */
export async function renderWidgets(widgets: StoredWidget[], run: WidgetRunner): Promise<RenderedWidget[]> {
  const settled = await runLimited(widgets, MAX_CONCURRENT_WIDGETS, run);
  return settled.map((r, i): RenderedWidget => {
    const widgetId = widgets[i]!.id;
    if (r.status === 'fulfilled') return { widgetId, status: 'ok', chart: r.value };
    // Lỗi nội bộ (DB, guard, model) không hiện chi tiết cho người xem; chi tiết nằm trong log/audit.
    const message = r.reason instanceof WidgetUserError ? r.reason.message : GENERIC_ERROR;
    return { widgetId, status: 'error', message };
  });
}
