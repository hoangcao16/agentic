'use client';

import type { AiModelView, AiProviderView, TaskRouting } from '@arp/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { ModelsSection } from './models-section';
import { ProvidersSection } from './providers-section';
import { RoutingSection } from './routing-section';

export interface SettingsData {
  providers: AiProviderView[];
  models: AiModelView[];
  routing: TaskRouting[];
}

/**
 * Trang Settings (chỉ admin) — spec mục "AI provider, model và model routing".
 * Lớp 1 provider → Lớp 2 model → Lớp 3 routing theo task. Key không bao giờ hiển thị lại: FE chỉ thấy keyHint.
 */
export default function SettingsPage() {
  const router = useRouter();
  const [data, setData] = useState<SettingsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [providers, models, routing] = await Promise.all([
        api<AiProviderView[]>('/admin/ai-providers'),
        api<AiModelView[]>('/admin/ai-models'),
        api<TaskRouting[]>('/admin/task-routing'),
      ]);
      setData({ providers, models, routing });
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      setError(err instanceof Error ? err.message : 'Không tải được cấu hình');
    }
  }, [router]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <>
      <h1>Cài đặt AI</h1>
      {error && <p className="error">{error}</p>}
      {!data ? (
        !error && <p className="muted">Đang tải…</p>
      ) : (
        <>
          <ProvidersSection providers={data.providers} onChanged={reload} />
          <ModelsSection providers={data.providers} models={data.models} onChanged={reload} />
          <RoutingSection
            providers={data.providers}
            models={data.models}
            routing={data.routing}
            onChanged={reload}
          />
        </>
      )}
    </>
  );
}
