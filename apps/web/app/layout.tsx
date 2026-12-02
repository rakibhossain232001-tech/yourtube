import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { ThemeProvider } from '@/components/ThemeProvider';
import { Header } from '@/components/Header';
import { OtpModal } from '@/components/OtpModal';
import { ToastProvider } from '@/components/ToastProvider';

export const metadata: Metadata = {
  title: 'YourTube',
  description: 'Watch, upload, comment, download, and host watch parties.',
};

const themeBootstrap = `
try {
  var saved = window.localStorage.getItem('yourtube_theme');
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.dataset.theme = saved;
    document.documentElement.style.colorScheme = saved;
  }
} catch (e) {}
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        <ToastProvider>
          <AuthProvider>
            <ThemeProvider>
              <Suspense fallback={<header className="app-header"><div className="header-inner">Loading…</div></header>}>
                <Header />
              </Suspense>
              <OtpModal />
              <main className="app-main">{children}</main>
            </ThemeProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
