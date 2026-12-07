import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: 'AI Report Platform' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <header className="topbar">
          <a href="/" className="brand">
            AI Report Platform
          </a>
          <nav>
            <a href="/admin/projects">Dự án</a>
            <a href="/settings" style={{ marginLeft: 16 }}>
              Cài đặt AI
            </a>
          </nav>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
