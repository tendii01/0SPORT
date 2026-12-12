'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';

const BUNDLED_VERSION = (process.env.NEXT_PUBLIC_APP_VERSION || '').trim();
const MIN_CHECK_INTERVAL_MS = 10_000; // 最短 10 秒檢查一次，回切 App 時能迅速偵測新版
const PERIODIC_CHECK_MS = 45_000; // 停留畫面每 45 秒輕量檢查一次（僅前景啟用）

async function performHardAppReload() {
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
  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('_v', String(Date.now()));
  window.location.replace(nextUrl.toString());
}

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
    await performHardAppReload();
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

export function ManualUpdateCheckRow() {
  const [checking, setChecking] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);

  const shortVersion = BUNDLED_VERSION ? BUNDLED_VERSION.slice(0, 7) : '開發版';

  const handleCheckNow = async () => {
    if (checking) return;
    setChecking(true);
    setStatusText(null);
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) throw new Error('檢查失敗');
      const data = (await res.json()) as { version?: string };
      const latest = typeof data.version === 'string' ? data.version.trim() : '';

      if (!latest || latest === 'local-dev') {
        setStatusText('目前為本機預覽版本');
        return;
      }

      if (BUNDLED_VERSION && latest !== BUNDLED_VERSION) {
        setHasUpdate(true);
        setStatusText(`偵測到最新版（${latest.slice(0, 7)}），點擊右側立即更新！`);
      } else {
        setHasUpdate(false);
        setStatusText(`目前已是最新版本（${latest.slice(0, 7)}）`);
      }
    } catch {
      setStatusText('無法連線檢查版本，請確認網路後再試');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-800">App 版本更新檢查</p>
          <p className="text-xs text-slate-500">目前版本：{shortVersion}</p>
        </div>

        {hasUpdate ? (
          <button
            type="button"
            onClick={() => void performHardAppReload()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>立即更新</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckNow()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? '檢查中...' : '檢查最新版'}</span>
          </button>
        )}
      </div>

      {statusText && (
        <p
          className={`text-xs font-semibold ${
            hasUpdate ? 'text-indigo-700' : 'text-emerald-700'
          }`}
        >
          {statusText}
        </p>
      )}
    </div>
  );
}
