'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Lock,
  Sparkles,
  Users,
} from 'lucide-react';
import { getPersonaConfig } from '@/config/personas';
import type { InviterPreview } from '@/types';

interface InviteLandingCardProps {
  inviteCode: string | null;
  inviter: InviterPreview;
  isLoggedIn: boolean;
  currentUserName?: string;
  isSelfInvite: boolean;
}

export function InviteLandingCard({
  inviteCode,
  inviter,
  isLoggedIn,
  currentUserName,
  isSelfInvite,
}: InviteLandingCardProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [acceptedMsg, setAcceptedMsg] = useState<string | null>(null);

  const inviterPersona = inviter.personaId
    ? getPersonaConfig(inviter.personaId)
    : null;

  const handleAccept = async () => {
    if (!inviteCode || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/friends/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '加入失敗，請稍後再試');
        setSubmitting(false);
        return;
      }

      setAcceptedMsg(
        data.alreadyFriends
          ? `你和 ${data.fullName ?? '這位朋友'} 已經是運動夥伴囉！`
          : `太棒了！已和 ${data.fullName ?? '這位朋友'} 成為運動夥伴！`
      );
      setTimeout(() => {
        router.push('/dashboard?tab=profile&joined=1');
      }, 900);
    } catch {
      setErrorMsg('網路連線異常，請稍後再試');
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center px-5 py-8">
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-6">
        {/* Brand Badge */}
        <div className="flex items-center justify-center gap-2 text-xs font-bold text-emerald-700">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1">
            <Users className="w-4 h-4 text-emerald-600" />
            <span>最懂你的運動大師 • 運動夥伴邀請</span>
          </span>
        </div>

        {!inviteCode || !inviter.found ? (
          <div className="text-center space-y-4 py-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
              <Users className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-900">
                找不到這組邀請連結
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                請確認連結是否完整，或請朋友從「我的」頁面重新複製邀請連結給您。
              </p>
            </div>
            <Link
              href={isLoggedIn ? '/dashboard' : '/login'}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white py-3.5 text-sm font-bold transition"
            >
              <span>{isLoggedIn ? '回到我的主頁' : '前往登入首頁'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <>
            {/* Inviter Profile Card */}
            <div className="flex flex-col items-center text-center space-y-3">
              {inviter.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={inviter.avatarUrl}
                  alt={inviter.fullName ?? '邀請人頭像'}
                  className="w-20 h-20 rounded-full object-cover border-4 border-emerald-100 shadow-sm"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-emerald-600 text-white text-2xl font-bold flex items-center justify-center border-4 border-emerald-100 shadow-sm">
                  {(inviter.fullName ?? '夥').slice(0, 1)}
                </div>
              )}

              <div className="space-y-1">
                <h1 className="text-xl font-bold text-slate-900 leading-snug">
                  {inviter.fullName} 邀請你一起動起來！
                </h1>
                {inviterPersona && (
                  <p className="text-xs font-semibold text-emerald-700">
                    目前族群：{inviterPersona.name}
                  </p>
                )}
              </div>

              <p className="text-sm text-slate-600 leading-relaxed">
                不管你是零基礎新手、健走、超慢跑、跑步還是瑜珈，都可以各自挑選適合自己的步調，並在夥伴近況牆互相加油打氣！
              </p>
            </div>

            {/* Privacy Reassurance Box */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2 text-xs text-slate-700">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>你的隱私完全由你自己決定</span>
              </div>
              <ul className="space-y-1.5 leading-relaxed">
                <li className="flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>可獨立開關「運動近況」、「今日狀態燈號」、「完賽統計」</span>
                </li>
                <li className="flex items-start gap-2">
                  <HeartHandshake className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>詳細痠痛部位、體重與私人筆記絕不對外公開</span>
                </li>
              </ul>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {errorMsg}
              </div>
            )}

            {acceptedMsg ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-1.5">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                <p className="text-sm font-bold text-emerald-950">{acceptedMsg}</p>
                <p className="text-xs text-emerald-800">正在為你開啟夥伴近況牆...</p>
              </div>
            ) : isSelfInvite ? (
              <div className="space-y-3">
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 leading-relaxed text-center">
                  這是你自己目前的專屬邀請連結喔！把這段網址透過 LINE 傳給朋友或同學，對方登入後就會自動出現在你的夥伴名單。
                </div>
                <Link
                  href="/dashboard?tab=profile"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white py-3.5 text-sm font-bold transition"
                >
                  <span>回到夥伴近況牆</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ) : isLoggedIn ? (
              <div className="space-y-2.5">
                <p className="text-xs text-center text-slate-500">
                  目前登入帳號：<strong>{currentUserName ?? '使用者'}</strong>
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleAccept}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white py-3.5 text-sm font-bold shadow-sm transition active:scale-[0.99]"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <HeartHandshake className="w-4 h-4" />
                  )}
                  <span>
                    {submitting
                      ? '連線中...'
                      : `接受邀請，和 ${inviter.fullName} 成為夥伴`}
                  </span>
                </button>
                <Link
                  href="/dashboard"
                  className="block w-full text-center py-2 text-xs font-semibold text-slate-500 hover:text-slate-700"
                >
                  先回我的主頁
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                <a
                  href={`/api/auth/google/login?invite=${encodeURIComponent(inviteCode)}`}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white py-4 px-4 text-sm font-bold shadow-sm transition active:scale-[0.99]"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  <span>使用 Google 帳號登入並成為運動夥伴</span>
                </a>
                <p className="text-xs text-center text-slate-500">
                  登入後會自動配對成為夥伴；若為新朋友，會引導完成 30 秒專屬族群設定。
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
