import type { Metadata, Viewport } from 'next';
import { PwaRegister } from '@/components/pwa/PwaRegister';
import './globals.css';

export const metadata: Metadata = {
  title: 'RunSense AI｜AI 運動訓練與狀態管理系統',
  description:
    '補足運動手錶只看心肺、忽略局部傷痛與生活壓力的盲區，讓新手、進階跑者與瑜珈族都能安全訓練。',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'RunSense AI',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0f172a',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant">
      <body className="min-h-dvh bg-slate-100 font-sans text-slate-900 antialiased selection:bg-emerald-100 selection:text-emerald-900">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
