'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  ClipboardCheck,
  Home,
  Loader2,
  LogOut,
  SlidersHorizontal,
  User,
  X,
} from 'lucide-react';
import { AppUpdateBanner } from '@/components/layout/AppUpdateBanner';
import { clearClientGuestSession } from '@/lib/mock-auth';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export type NavTabId = 'dashboard' | 'checkin' | 'workouts' | 'trends' | 'profile';

interface MobileShellProps {
  children: React.ReactNode;
  showNav?: boolean;
  activeTab?: NavTabId;
  onTabSelect?: (tab: NavTabId) => void;
  headerTitle?: string;
  headerSubtitle?: string;
  isGuest?: boolean;
  showHeaderActions?: boolean;
  cancelHref?: string;
}

export function MobileShell({
  children,
  showNav = false,
  activeTab = 'dashboard',
  onTabSelect,
  headerTitle,
  headerSubtitle,
  isGuest = false,
  showHeaderActions = false,
  cancelHref,
}: MobileShellProps) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<
    'settings' | 'cancel' | 'logout' | null
  >(null);

  // 預載常用切換頁面，降低點擊後的等待停頓感
  useEffect(() => {
    if (showHeaderActions) {
      router.prefetch('/onboarding?edit=1');
    }
    if (cancelHref) {
      router.prefetch(cancelHref);
    }
  }, [router, showHeaderActions, cancelHref]);

  const handleOpenSettings = () => {
    if (pendingAction) return;
    setPendingAction('settings');
    router.push('/onboarding?edit=1');
  };

  const handleCancel = () => {
    if (pendingAction || !cancelHref) return;
    setPendingAction('cancel');
    router.push(cancelHref);
  };

  const handleLogout = async () => {
    if (pendingAction) return;
    setPendingAction('logout');
    clearClientGuestSession();
    if (!isGuest && isSupabaseConfigured()) {
      try {
        const supabase = createClient();
        await supabase.auth.signOut();
      } catch {
        // Fallback redirect even if signOut fails
      }
    }
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="runsense-shell-outer min-h-dvh w-full bg-slate-100 sm:py-6 sm:px-4 flex justify-center">
      <div className="runsense-shell-frame relative flex flex-col w-full max-w-md min-h-dvh sm:min-h-[calc(100dvh-3rem)] bg-white sm:rounded-[30px] sm:shadow-xl sm:shadow-slate-200/70 sm:border sm:border-slate-200/80 overflow-hidden">
        <AppUpdateBanner />
        {headerTitle && (
          <header className="runsense-shell-header sticky top-0 z-20 flex items-center justify-between gap-3 bg-white/90 backdrop-blur-md border-b border-slate-100 px-5 py-3.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 truncate">
                  {headerTitle}
                </h1>
                {isGuest && (
                  <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-700">
                    訪客模式
                  </span>
                )}
              </div>
              {headerSubtitle && (
                <p className="runsense-shell-subtitle text-xs text-slate-500 truncate mt-0.5">
                  {headerSubtitle}
                </p>
              )}
            </div>

            {showHeaderActions ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenSettings}
                  disabled={pendingAction !== null}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200/80 active:scale-95 disabled:opacity-70 transition px-3 py-1.5 text-xs font-medium text-slate-700"
                  title="修改建檔設定或切換族群"
                >
                  {pendingAction === 'settings' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                  ) : (
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  )}
                  <span>{pendingAction === 'settings' ? '開啟中' : '設定'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={pendingAction !== null}
                  className="inline-flex items-center justify-center rounded-full bg-slate-100 hover:bg-rose-50 hover:text-rose-600 active:scale-95 disabled:opacity-70 transition p-2 text-slate-600"
                  title="登出"
                  aria-label="登出"
                >
                  {pendingAction === 'logout' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ) : cancelHref ? (
              <button
                type="button"
                onClick={handleCancel}
                disabled={pendingAction !== null}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200/80 active:scale-95 disabled:opacity-70 transition px-3 py-1.5 text-xs font-semibold text-slate-700 shrink-0"
              >
                {pendingAction === 'cancel' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <X className="w-4 h-4" />
                )}
                <span>{pendingAction === 'cancel' ? '返回中' : '取消'}</span>
              </button>
            ) : null}
          </header>
        )}

        <main className={`runsense-shell-main flex-1 flex flex-col ${showNav ? 'pb-20' : ''}`}>
          {children}
        </main>

        {showNav && (
          <nav
            aria-label="主導覽列"
            className="runsense-shell-nav sticky bottom-0 z-20 grid grid-cols-5 bg-white/95 backdrop-blur-md border-t border-slate-100 px-1.5 py-2"
          >
            {[
              { id: 'dashboard' as const, label: '今日', icon: Home },
              { id: 'checkin' as const, label: '體感', icon: ClipboardCheck },
              { id: 'workouts' as const, label: '紀錄', icon: Activity },
              { id: 'trends' as const, label: '趨勢', icon: BarChart3 },
              { id: 'profile' as const, label: '檔案', icon: User },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabSelect?.(item.id)}
                  className={`runsense-shell-nav-btn flex flex-col items-center justify-center gap-1 py-1 rounded-xl transition ${
                    active
                      ? 'text-slate-900 font-semibold'
                      : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
                  />
                  <span className="text-xs">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
