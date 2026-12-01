import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { ThemeProvider } from '@/components/ThemeProvider';
import { Header } from '@/components/Header';
import { OtpModal } from '@/components/OtpModal';

export const metadata: Metadata = {
  title: 'YourTube — multilingual video platform',
  description: 'Watch, translate, download and host watch parties with plan-based access.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <AuthProvider>
          <ThemeProvider>
            <Header />
            <OtpModal />
            <main className="app-main">{children}</main>
            <footer className="app-footer">
              <span>YourTube internship project</span>
              <span>Firebase Auth · Express · Cloudinary · Razorpay · Brevo</span>
            </footer>
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
