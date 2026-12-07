import { TASK_DEFAULT_TIER, TaskName, type ModelTier, type TaskRouting } from '@arp/contracts';

/**
 * Lập routing mặc định cho 6 task — spec mục "AI provider, model và model routing", Lớp 3.
 * CHECKLIST mục 0.B. Hàm thuần: nhận danh sách model, trả routing cần ghi.
 *
 * - Model chính: model rẻ nhất của tier gợi ý cho task.
 * - Dự phòng: tối đa 2 model cùng tier, ưu tiên khác provider (khi provider chính gián đoạn).
 * - Thiếu tier gợi ý thì dùng tạm tier còn lại và cảnh báo.
 */

export interface RoutableModel {
  id: string;
  providerId: string;
  tier: ModelTier;
  costInPer1m: number;
  costOutPer1m: number;
  enabled: boolean;
}

export interface RoutingPlan {
  routings: TaskRouting[];
  skipped: { task: TaskName; reason: string }[];
  warnings: string[];
}

const MAX_FALLBACKS = 2;

export function planDefaultRouting(
  models: RoutableModel[],
  configuredTasks: string[],
  opts: { overwrite: boolean },
): RoutingPlan {
  const usable = models
    .filter((m) => m.enabled)
    // Rẻ trước; hoà giá thì theo id để kết quả không phụ thuộc thứ tự đầu vào.
    .sort((a, b) => cost(a) - cost(b) || a.id.localeCompare(b.id));

  if (usable.length === 0) {
    return { routings: [], skipped: [], warnings: ['Chưa có model nào đang bật. Thêm model ở mục 2 trước'] };
  }

  const warnings = new Set<string>();
  if (new Set(usable.map((m) => m.providerId)).size === 1) {
    warnings.add('Chỉ có một provider: model dự phòng không cứu được khi provider đó gián đoạn');
  }

  const routings: TaskRouting[] = [];
  const skipped: RoutingPlan['skipped'] = [];

  for (const task of TaskName.options) {
    if (configuredTasks.includes(task) && !opts.overwrite) {
      skipped.push({ task, reason: 'Đã cấu hình, giữ nguyên' });
      continue;
    }
    const tier = TASK_DEFAULT_TIER[task];
    let pool = usable.filter((m) => m.tier === tier);
    if (pool.length === 0) {
      pool = usable;
      warnings.add(`Chưa có model tier ${tier}: tạm dùng model tier khác cho các task cần ${tier}`);
    }
    const [primary, ...rest] = pool;
    routings.push({
      task,
      projectId: null,
      primaryModelId: primary!.id,
      fallbackModelIds: pickFallbacks(primary!, rest),
    });
  }

  return { routings, skipped, warnings: [...warnings] };
}

/** Ưu tiên mỗi provider khác một model (rẻ trước), rồi mới tới model cùng provider. */
function pickFallbacks(primary: RoutableModel, rest: RoutableModel[]): string[] {
  const chosen: RoutableModel[] = [];
  const providers = new Set([primary.providerId]);
  for (const m of rest) {
    if (chosen.length === MAX_FALLBACKS) break;
    if (!providers.has(m.providerId)) {
      chosen.push(m);
      providers.add(m.providerId);
    }
  }
  for (const m of rest) {
    if (chosen.length === MAX_FALLBACKS) break;
    if (!chosen.includes(m)) chosen.push(m);
  }
  return chosen.map((m) => m.id);
}

function cost(m: RoutableModel): number {
  return m.costInPer1m + m.costOutPer1m;
}
