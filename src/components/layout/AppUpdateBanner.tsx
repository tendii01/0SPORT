'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';

const BUNDLED_VERSION = (process.env.NEXT_PUBLIC_APP_VERSION || '').trim();
const MIN_CHECK_INTERVAL_MS = 45_000; // 最短 45 秒檢查一次，避免頻繁切頁打太多請求
const PERIODIC_CHECK_MS = 10 * 60_000; // 停留超過 10 分鐘自動檢查一次

export function AppUpdateBanner() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [reloading, setReloading] = useState(false);

  const loadedVersionRef = useRef<string | null>(BUNDLED_VERSION || null);
  const lastCheckedAtRef = useRef<number>(0);

  const checkVersion = useCallback(async (force = false) => {
    if (typeof window === 'undefined') return;
    const now = Date.now();
    if (!force && now - lastCheckedAtRef.current < MIN_CHECK_INTERVAL_MS) {
      return;
    }
    lastCheckedAtRef.current = now;

    try {
      const res = await fetch(`/api/version?t=${now}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { version?: string };
      const latest = typeof data.version === 'string' ? data.version.trim() : '';
      if (!latest || latest === 'local-dev') return;

      if (!loadedVersionRef.current) {
        loadedVersionRef.current = latest;
        return;
      }

      if (latest !== loadedVersionRef.current) {
        setUpdateAvailable(true);
        setDismissed(false);
      }
    } catch {
      // 離線或網路瞬斷時靜默略過，不干擾使用者
    }
  }, []);

  useEffect(() => {
    void checkVersion(true);

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion(false);
      }
    };
    const handleFocus = () => {
      void checkVersion(false);
    };

    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleFocus);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkVersion(false);
      }
    }, PERIODIC_CHECK_MS);

    return () => {
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(intervalId);
    };
  }, [checkVersion]);

  if (!updateAvailable || dismissed) return null;

  const handleReload = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        await reg?.update().catch(() => {});
      }
    } catch {
      // ignore cache clear error
    }
    // iOS PWA 使用帶時間戳的 replace 跳轉，避免 window.location.reload() 被系統快取卡住
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_v', String(Date.now()));
    window.location.replace(nextUrl.toString());
  };

  return (
    <div className="sticky top-0 z-30 bg-indigo-600 text-white px-4 py-2.5 shadow-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 text-xs font-bold">
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="truncate">有新功能與內容已上線！</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleReload}
            disabled={reloading}
            className="inline-flex items-center gap-1 rounded-full bg-white text-indigo-700 hover:bg-indigo-50 px-3 py-1 text-xs font-bold shadow-sm transition active:scale-95 disabled:opacity-70"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`}
            />
            <span>{reloading ? '更新中' : '立即更新'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="稍後更新"
            className="rounded-full p-1 text-indigo-100 hover:bg-indigo-500/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
