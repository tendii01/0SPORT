'use client';

import { useEffect } from 'react';

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Ignore registration failure in restricted environments
      });
    }

    // Android 主畫面安裝版（PWA standalone）嘗試自動鎖定直式，避免誤轉 90 度
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);

    if (isStandalone && typeof screen !== 'undefined' && screen.orientation) {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (lockType: string) => Promise<void>;
      };
      if (typeof orientation.lock === 'function') {
        orientation.lock('portrait-primary').catch(() => {
          // iOS Safari 或不支援鎖定的環境會自動靜默忽略，交由橫向自適應版面處理
        });
      }
    }
  }, []);

  return null;
}
