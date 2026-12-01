import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { ThemeProvider } from '@/components/ThemeProvider';
import { Header } from '@/components/Header';
import { OtpModal } from '@/components/OtpModal';

export const metadata: Metadata = {
  title: 'YourTube',
  description: 'Watch, upload, comment, download, and host watch parties.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <AuthProvider>
          <ThemeProvider>
            <Suspense fallback={<header className="app-header"><div className="header-inner">Loading…</div></header>}>
              <Header />
            </Suspense>
            <OtpModal />
            <main className="app-main">{children}</main>
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
