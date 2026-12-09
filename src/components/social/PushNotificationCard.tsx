'use client';

import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Loader2,
  Send,
  Smartphone,
} from 'lucide-react';

interface PushStatusResponse {
  configured: boolean;
  vapidPublicKey: string | null;
  notifyCheers: boolean;
  deviceCount: number;
  schemaReady: boolean;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function PushNotificationCard() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<PushStatusResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'ok' | 'err' | 'info';
    text: string;
  } | null>(null);
  const [envFlags, setEnvFlags] = useState({
    supported: false,
    isIosBrowser: false,
    permission: 'default' as NotificationPermission,
  });

  useEffect(() => {
    const hasSw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    const hasPush = typeof window !== 'undefined' && 'PushManager' in window;
    const hasNotif = typeof window !== 'undefined' && 'Notification' in window;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        Boolean(
          (window.navigator as unknown as { standalone?: boolean }).standalone
        ));

    setEnvFlags({
      supported: hasSw && hasPush && hasNotif,
      isIosBrowser: isIos && !isStandalone,
      permission: hasNotif ? Notification.permission : 'default',
    });

    void fetch('/api/push/subscribe', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PushStatusResponse | null) => {
        if (data) setStatus(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleTogglePush = async () => {
    if (busy || !status) return;
    setNotice(null);

    // 關閉推播（設為「不提醒」）
    if (status.notifyCheers) {
      setBusy(true);
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration('/sw.js');
          const existing = await reg?.pushManager.getSubscription();
          if (existing) {
            await existing.unsubscribe().catch(() => {});
          }
        }

        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notifyCheers: false }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || '關閉通知失敗');
        }

        setStatus((prev) =>
          prev ? { ...prev, notifyCheers: false, deviceCount: 0 } : prev
        );
        setNotice({
          type: 'info',
          text: '已切換為「不提醒」模式，夥伴加油時不會再跳出手機推播（開啟 App 時仍可看到）。',
        });
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : '操作失敗，請稍後再試',
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    // 開啟推播
    if (!status.configured || !status.vapidPublicKey) {
      setNotice({
        type: 'info',
        text: '伺服器尚未設定推播金鑰，設定完成後即可啟用手機推播通知。',
      });
      return;
    }
    if (!status.schemaReady) {
      setNotice({
        type: 'info',
        text: '推播資料表尚未更新，完成資料庫升級後即可啟用。',
      });
      return;
    }
    if (!envFlags.supported) {
      setNotice({
        type: 'info',
        text: envFlags.isIosBrowser
          ? 'iPhone 請先點 Safari 底部「分享」→「加入主畫面」，再從主畫面圖示開啟即可開啟推播。'
          : '此瀏覽器目前不支援手機推播通知。',
      });
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setEnvFlags((prev) => ({ ...prev, permission }));

      if (permission !== 'granted') {
        setNotice({
          type: 'info',
          text: '已尊重您的選擇維持「不提醒」；未來若想開啟，可於瀏覽器／手機通知設定中允許。',
        });
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
      });
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(status.vapidPublicKey),
        });
      }

      const p256dh = arrayBufferToBase64Url(subscription.getKey('p256dh'));
      const auth = arrayBufferToBase64Url(subscription.getKey('auth'));

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notifyCheers: true,
          subscription: {
            endpoint: subscription.endpoint,
            keys: { p256dh, auth },
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '啟用推播失敗，請稍後再試');
      }

      setStatus((prev) =>
        prev
          ? {
              ...prev,
              notifyCheers: true,
              deviceCount: data.deviceCount ?? 1,
            }
          : prev
      );
      setNotice({
        type: 'ok',
        text: '已開啟手機推播！之後夥伴按讚加油時會即時通知你（隨時可切回不提醒）。',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : '啟用推播時發生問題，請確認已允許通知權限',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTestPush = async () => {
    if (testing) return;
    setTesting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/push/test', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '測試通知傳送失敗');
      }
      setNotice({
        type: 'ok',
        text: '已發送測試推播！請留意手機上方或鎖定畫面的通知跳出。',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : '測試通知失敗',
      });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return null;
  }

  const enabled = Boolean(status?.notifyCheers);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              enabled
                ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}
          >
            {enabled ? (
              <Bell className="w-4 h-4" />
            ) : (
              <BellOff className="w-4 h-4" />
            )}
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-sm font-bold text-slate-900">
                夥伴加油手機推播
              </p>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                  enabled
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {enabled ? '已開啟提醒' : '目前不提醒'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              可自由選擇是否接收夥伴按讚加油的手機推播；保持關閉即為「不提醒」，完全不打擾。
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="切換夥伴加油手機推播提醒"
          disabled={busy}
          onClick={() => void handleTogglePush()}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none mt-0.5 ${
            enabled ? 'bg-emerald-600' : 'bg-slate-300'
          } ${busy ? 'opacity-60' : ''}`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {envFlags.isIosBrowser && !enabled && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-start gap-2 text-xs text-amber-900 leading-relaxed">
          <Smartphone className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            iPhone 須先點 Safari 底部「分享」→「加入主畫面」，再從主畫面圖示打開 App 才能開啟鎖定畫面推播。
          </span>
        </div>
      )}

      {enabled && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-xs text-slate-500">
            已綁定 {status?.deviceCount ?? 1} 台裝置（隨時可關閉）
          </span>
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestPush()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-800 transition"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>測試推播</span>
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl px-3 py-2 text-xs font-semibold leading-relaxed flex items-start gap-1.5 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
              : notice.type === 'err'
              ? 'bg-rose-50 border border-rose-200 text-rose-800'
              : 'bg-slate-50 border border-slate-200 text-slate-700'
          }`}
        >
          {notice.type === 'ok' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}
    </div>
  );
}
