'use client';

import type { Me } from '@arp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError, setToken } from '@/lib/api';

export default function HomePage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<Me>('/me')
      .then(setMe)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) router.replace('/login');
      });
  }, [router]);

  if (!me) return <p className="muted">Đang tải…</p>;

  return (
    <div className="card">
      <h1>Xin chào, {me.name}</h1>
      <p className="muted">
        {me.email} · vai trò {me.role}
      </p>
      <p>
        Giai đoạn 0: nền tảng. Hỏi đáp và dashboard có từ giai đoạn 1.
        {me.role === 'admin' && (
          <>
            {' '}
            Cấu hình provider và model ở <a href="/settings">Cài đặt AI</a>.
          </>
        )}
      </p>
      <button
        className="secondary"
        onClick={() => {
          setToken(null);
          router.replace('/login');
        }}
      >
        Đăng xuất
      </button>
    </div>
  );
}
