'use client';

import type { LoginResponse } from '@arp/contracts';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, setToken } from '@/lib/api';

/** Đăng nhập giả lập khi dev (AUTH_MODE=dev). Thay bằng authOM khi có thông tin tích hợp. */
export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<LoginResponse>('/auth/dev-login', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setToken(res.accessToken);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 400, margin: '48px auto' }}>
      <h1>Đăng nhập</h1>
      <p className="muted">Bản phát triển: nhập email công ty, không cần mật khẩu.</p>
      <form onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <div style={{ marginTop: 16 }}>
          <button type="submit" disabled={busy}>
            {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}
