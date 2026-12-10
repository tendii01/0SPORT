'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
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
  endpoints?: string[];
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

async function getCurrentLocalEndpoint(): Promise<string | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg =
      (await navigator.serviceWorker.getRegistration('/')) ??
      (await navigator.serviceWorker.getRegistration());
    if (!reg || !('pushManager' in reg)) return null;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export function PushNotificationCard() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<PushStatusResponse | null>(null);
  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);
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

    void Promise.all([
      fetch('/api/push/subscribe', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      getCurrentLocalEndpoint(),
    ])
      .then(([data, endpoint]: [PushStatusResponse | null, string | null]) => {
        if (data) setStatus(data);
        setLocalEndpoint(endpoint);
      })
      .finally(() => setLoading(false));
  }, []);

  const subscribeCurrentDevice = async () => {
    if (busy || !status) return;
    setNotice(null);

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
          ? 'iPhone 須先點 Safari 底部「分享」→「加入主畫面」，再從主畫面圖示開啟即可綁定推播。'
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
          text: '尚未取得系統通知權限（目前為拒絕或關閉）；請到手機「設定 → 通知」允許運動大師通知後再試一次。',
        });
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
      });
      await registration.update().catch(() => {});
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const existingKey = arrayBufferToBase64Url(
          subscription.options?.applicationServerKey ?? null
        );
        if (existingKey && existingKey !== status.vapidPublicKey) {
          await subscription.unsubscribe().catch(() => {});
          subscription = null;
        }
      }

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

      setLocalEndpoint(subscription.endpoint);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              notifyCheers: true,
              deviceCount: data.deviceCount ?? 1,
              endpoints: Array.isArray(data.endpoints)
                ? data.endpoints
                : [subscription.endpoint],
            }
          : prev
      );
      setNotice({
        type: 'ok',
        text: '這台裝置已成功綁定手機推播！建議立刻點下方「測試推播」確認橫幅會跳出。',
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

  const handleTogglePush = async () => {
    if (busy || !status) return;
    setNotice(null);

    // 關閉推播（設為「不提醒」）
    if (status.notifyCheers) {
      setBusy(true);
      try {
        if ('serviceWorker' in navigator) {
          const reg =
            (await navigator.serviceWorker.getRegistration('/')) ??
            (await navigator.serviceWorker.getRegistration());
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

        setLocalEndpoint(null);
        setStatus((prev) =>
          prev
            ? { ...prev, notifyCheers: false, deviceCount: 0, endpoints: [] }
            : prev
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

    await subscribeCurrentDevice();
  };

  const handleTestPush = async () => {
    if (testing) return;
    setTesting(true);
    setNotice(null);
    try {
      const currentEp = localEndpoint ?? (await getCurrentLocalEndpoint());
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: currentEp ?? undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '測試通知傳送失敗');
      }

      if (currentEp && data.currentDeviceDelivered === false) {
        setNotice({
          type: 'err',
          text: '測試通知已送到其他裝置，但目前這台裝置尚未成功接收！請點上方「綁定這台裝置」後再測試。',
        });
      } else {
        setNotice({
          type: 'ok',
          text: '已成功送到手機推播伺服器！若螢幕未跳出橫幅，請檢查手機「設定 → 通知 → 運動大師」是否允許橫幅，以及勿擾／專注模式是否關閉。',
        });
      }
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
  const endpoints = status?.endpoints ?? [];
  const thisDeviceBound = Boolean(
    enabled &&
      localEndpoint &&
      envFlags.permission === 'granted' &&
      endpoints.includes(localEndpoint)
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              thisDeviceBound
                ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                : enabled
                ? 'bg-amber-50 text-amber-600 border border-amber-200'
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
                  thisDeviceBound
                    ? 'bg-emerald-100 text-emerald-800'
                    : enabled
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {thisDeviceBound
                  ? '本機已開啟'
                  : enabled
                  ? '本機未綁定'
                  : '目前不提醒'}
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

      {envFlags.isIosBrowser && !thisDeviceBound && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-start gap-2 text-xs text-amber-900 leading-relaxed">
          <Smartphone className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            iPhone 須先點 Safari 底部「分享」→「加入主畫面」，再從<strong>主畫面圖示</strong>打開 App 才能接收手機推播（直接用 Safari 分頁開啟無法推播）。
          </span>
        </div>
      )}

      {enabled && !thisDeviceBound && !envFlags.isIosBrowser && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2">
          <div className="flex items-start gap-2 text-xs text-amber-900 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              您的帳號雖已綁定其他裝置（{status?.deviceCount ?? 1} 台），但<strong>目前這台裝置尚未綁定推播</strong>，所以加油通知不會跳到這支手機。
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void subscribeCurrentDevice()}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-3 py-2 text-xs font-bold text-white transition disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Bell className="w-3.5 h-3.5" />
            )}
            <span>立即綁定這台裝置接收通知</span>
          </button>
        </div>
      )}

      {enabled && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-xs text-slate-500">
            {thisDeviceBound
              ? `本機已綁定（共 ${status?.deviceCount ?? 1} 台裝置）`
              : `已綁定其他 ${status?.deviceCount ?? 1} 台裝置`}
          </span>
          <button
            type="button"
            disabled={testing || busy}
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
