'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  HeartPulse,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  createInitialGuestProfile,
  isGuestModeEnabled,
  setClientGuestSession,
} from '@/lib/mock-auth';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

interface LoginCardProps {
  initialError?: string;
  useDirectGoogleOAuth?: boolean;
}

export function LoginCard({
  initialError,
  useDirectGoogleOAuth = false,
}: LoginCardProps) {
  const router = useRouter();
  const [loadingProvider, setLoadingProvider] = useState<
    'google' | 'strava' | 'guest' | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ?? null
  );

  const supabaseReady = isSupabaseConfigured();
  const showGuestMode = isGuestModeEnabled();
  const showStravaLogin = process.env.NEXT_PUBLIC_ENABLE_STRAVA_LOGIN === 'true';

  const handleGoogleLogin = async () => {
    setErrorMessage(null);

    if (!supabaseReady) {
      setErrorMessage(
        '尚未設定 Supabase 環境變數（.env.local），請確認 NEXT_PUBLIC_SUPABASE_URL 與 NEXT_PUBLIC_SUPABASE_ANON_KEY 已正確填入。'
      );
      return;
    }

    // 做法 1：透過本站自有網域 (sports.wsm.com.tw) 直接完成 Google OAuth，畫面不出現 supabase.co 亂碼網址
    if (useDirectGoogleOAuth) {
      setLoadingProvider('google');
      window.location.href = '/api/auth/google/login';
      return;
    }

    try {
      setLoadingProvider('google');
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) {
        setErrorMessage(`Google 登入失敗：${error.message}`);
        setLoadingProvider(null);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '登入過程發生未知錯誤，請稍後再試'
      );
      setLoadingProvider(null);
    }
  };

  const handleStravaLogin = () => {
    setErrorMessage(null);
    setLoadingProvider('strava');
    window.location.href = '/api/auth/strava/login';
  };

  const handleGuestMode = () => {
    setErrorMessage(null);
    setLoadingProvider('guest');
    const mockProfile = createInitialGuestProfile();
    setClientGuestSession(mockProfile);
    router.push('/onboarding');
    router.refresh();
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-6 py-8">
      {/* Top Hero */}
      <div className="space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200/80 px-3.5 py-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-sm font-bold text-emerald-800">
            最懂你的運動大師
          </span>
        </div>

        <div className="space-y-3">
          <h1 className="text-[32px] leading-[1.3] font-bold tracking-tight text-slate-900">
            不只看手錶心率，
            <br />
            <span className="text-emerald-600">更讀懂你的局部體感</span>
          </h1>
          <p className="text-base leading-relaxed text-slate-700">
            補足運動手錶「忽略關節痠痛與生活壓力」的盲區。無論是新手、進階跑者或瑜珈練習者，都由安全紅線為你把關。
          </p>
        </div>

        {/* Feature Highlights */}
        <div className="grid grid-cols-1 gap-3 pt-1">
          <div className="flex items-start gap-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 p-4">
            <div className="rounded-xl bg-emerald-100/80 p-2.5 text-emerald-700 shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-base font-bold text-slate-900">
                安全紅線優先於手錶綠燈
              </p>
              <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                局部痠痛達警戒值，即使 HRV 極佳也強制降階防受傷
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 p-4">
            <div className="rounded-xl bg-indigo-100/80 p-2.5 text-indigo-700 shrink-0 mt-0.5">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <p className="text-base font-bold text-slate-900">
                六大運動族群動態分流
              </p>
              <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                運動新手、健走、180 超慢跑、慢跑與瑜珈各享專屬介面與安全紅線
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 p-4">
            <div className="rounded-xl bg-amber-100/80 p-2.5 text-amber-700 shrink-0 mt-0.5">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <p className="text-base font-bold text-slate-900">
                規則引擎 × Gemini 雙層 AI
              </p>
              <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                確定性規則守底線，AI 教練提供個人化復盤與 7 天動態課表
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Auth Actions */}
      <div className="space-y-3 pt-8">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Google OAuth Button */}
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loadingProvider !== null}
          className="w-full flex items-center justify-center gap-3 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 transition px-5 py-4 text-base font-bold text-white shadow-sm"
        >
          <svg
            className="w-5 h-5 shrink-0"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              fill="#EA4335"
              d="M12 5.04c1.64 0 3.12.56 4.28 1.66l3.2-3.2C17.52 1.68 14.98.6 12 .6 7.42.6 3.48 3.22 1.58 7.04l3.74 2.9C6.2 7.26 8.86 5.04 12 5.04z"
            />
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.44a5.51 5.51 0 0 1-2.39 3.61l3.68 2.85c2.15-1.98 3.76-4.9 3.76-8.65z"
            />
            <path
              fill="#FBBC05"
              d="M5.32 14.06a6.97 6.97 0 0 1 0-4.12l-3.74-2.9a11.4 11.4 0 0 0 0 9.92l3.74-2.9z"
            />
            <path
              fill="#34A853"
              d="M12 23.4c3.24 0 5.96-1.07 7.95-2.91l-3.68-2.85c-1.08.73-2.46 1.16-4.27 1.16-3.14 0-5.8-2.22-6.68-5.14l-3.74 2.9C3.48 20.38 7.42 23.4 12 23.4z"
            />
          </svg>
          <span>
            {loadingProvider === 'google'
              ? '正在前往 Google 驗證...'
              : '使用 Google 帳號登入'}
          </span>
        </button>

        {/* Strava OAuth Login Button (預設隱藏，未來開通 Strava API 後設 NEXT_PUBLIC_ENABLE_STRAVA_LOGIN=true 即可啟用) */}
        {showStravaLogin && (
          <button
            type="button"
            onClick={handleStravaLogin}
            disabled={loadingProvider !== null}
            className="w-full flex items-center justify-center gap-3 rounded-2xl bg-[#FC4C02] hover:bg-[#e34402] active:scale-[0.99] disabled:opacity-60 transition px-5 py-4 text-sm font-semibold text-white shadow-sm"
          >
            <svg
              className="w-5 h-5 shrink-0"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
            </svg>
            <span>
              {loadingProvider === 'strava'
                ? '正在前往 Strava 驗證...'
                : '使用 Strava 帳號登入'}
            </span>
          </button>
        )}

        <p className="text-center text-xs text-slate-500">
          {showStravaLogin
            ? '使用 Strava 登入將同步自動連結你的跑步紀錄；新手與瑜珈族推薦使用 Google 登入'
            : '使用 Google 帳號安全登入，跨裝置雲端同步你的狀態與訓練紀錄'}
        </p>
        <p className="text-center text-xs text-slate-400">
          登入即表示同意本服務之{' '}
          <a href="/privacy" className="underline hover:text-slate-600">
            隱私權政策
          </a>
        </p>

        {showGuestMode && (
          <>
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="mx-3 shrink-0 text-xs font-medium text-slate-400">
                本地開發專用
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              onClick={handleGuestMode}
              disabled={loadingProvider !== null}
              className="w-full flex items-center justify-between rounded-2xl bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 active:scale-[0.99] disabled:opacity-60 transition px-4 py-3.5 text-left"
            >
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-white p-2 text-emerald-600 shadow-sm">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-emerald-950">
                    訪客體驗模式（Mock User）
                  </p>
                  <p className="text-xs text-emerald-700 mt-0.5">
                    僅限本地開發預覽
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-emerald-700 shrink-0" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
