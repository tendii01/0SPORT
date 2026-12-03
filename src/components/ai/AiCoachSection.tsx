'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { getPersonaConfig } from '@/config/personas';
import { getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type {
  AiCoachReview,
  DailyCheckin,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

interface AiCoachSectionProps {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  plannedIntensity?: WorkoutIntensity;
}

export function AiCoachSection({
  profile,
  todayCheckin,
  recentWorkouts,
  plannedIntensity,
}: AiCoachSectionProps) {
  const persona = getPersonaConfig(profile.personaId);
  const hideJargon = persona.ui.hideTechnicalJargon;
  const accent = persona.ui.accentColor;

  const [review, setReview] = useState<AiCoachReview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staleNotice, setStaleNotice] = useState(false);

  // 當族群切換時清除前一個族群的復盤結果
  const prevPersonaRef = useRef(profile.personaId);
  useEffect(() => {
    if (prevPersonaRef.current !== profile.personaId) {
      prevPersonaRef.current = profile.personaId;
      setReview(null);
      setStaleNotice(false);
    }
  }, [profile.personaId]);

  // 當體感回報或訓練紀錄變動且已有復盤時，提示可重新產生最新復盤
  const contextSignature = JSON.stringify({
    personaId: profile.personaId,
    checkinId: todayCheckin?.id ?? null,
    painMap: todayCheckin?.painMap ?? null,
    sleep: todayCheckin?.sleepQuality ?? null,
    stress: todayCheckin?.lifeStress ?? null,
    hrv: todayCheckin?.watchHrvMs ?? null,
    workoutsCount: recentWorkouts.length,
    plannedIntensity: plannedIntensity ?? null,
  });

  const lastGeneratedSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      review &&
      lastGeneratedSignatureRef.current &&
      lastGeneratedSignatureRef.current !== contextSignature
    ) {
      setStaleNotice(true);
    }
  }, [contextSignature, review]);

  const handleGenerateReview = async () => {
    setLoading(true);
    setError(null);
    setStaleNotice(false);

    try {
      const res = await fetch('/api/ai-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile,
          todayCheckin,
          recentWorkouts,
          plannedIntensity,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '無法產生 AI 復盤，請稍後再試');
      }

      setReview(data.review as AiCoachReview);
      lastGeneratedSignatureRef.current = contextSignature;
    } catch (err) {
      setError(err instanceof Error ? err.message : '連線發生錯誤');
    } finally {
      setLoading(false);
    }
  };

  const buttonClass =
    accent === 'rose'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : accent === 'indigo'
      ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
      : 'bg-emerald-600 hover:bg-emerald-700 text-white';

  const badgeBg =
    accent === 'rose'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : accent === 'indigo'
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-4 shadow-sm">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <Sparkles
              className={`w-4 h-4 ${
                accent === 'rose'
                  ? 'text-rose-500'
                  : accent === 'indigo'
                  ? 'text-indigo-600'
                  : 'text-emerald-600'
              }`}
            />
            <h3 className="text-sm font-bold text-slate-900">
              AI 雙層教練復盤 × 未來 7 天課表
            </h3>
          </div>
          <p className="text-[11px] text-slate-500">
            先由 TypeScript 鎖定安全紅線，再由 Gemini 生成個人化復盤建議
          </p>
        </div>

        {review && (
          <button
            type="button"
            onClick={handleGenerateReview}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>更新</span>
          </button>
        )}
      </div>

      {/* Initial CTA when no review generated yet */}
      {!review && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 leading-relaxed">
            系統會整合你的<strong>局部痠痛回報</strong>、
            <strong>睡眠與生活壓力</strong>及<strong>近期運動紀錄</strong>
            ，在不違背任何安全紅線的前提下，產生專屬復盤與未來 7 天動態調整課表。
          </div>

          <button
            type="button"
            onClick={handleGenerateReview}
            disabled={loading}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold transition active:scale-[0.99] disabled:opacity-60 ${buttonClass}`}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>雙層 AI 正在分析狀態與紅線...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>產生 AI 復盤與 7 天動態課表</span>
              </>
            )}
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Generated Review + 7-Day Dynamic Plan */}
      {review && (
        <div className="space-y-3.5">
          {staleNotice && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
              <span>偵測到體感或訓練紀錄已更新，建議重新產生最新復盤。</span>
              <button
                type="button"
                onClick={handleGenerateReview}
                className="font-bold underline shrink-0"
              >
                立即更新
              </button>
            </div>
          )}

          {/* Source Indicator */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                review.source === 'gemini'
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              {review.source === 'gemini'
                ? `Gemini API (${review.modelName}) 復盤`
                : '安全規則離線教練（填入 GEMINI_API_KEY 解鎖 Gemini）'}
            </span>
          </div>

          {/* Daily Review Card */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
            <h4 className="text-sm font-bold text-slate-900">
              {review.coachHeadline}
            </h4>
            <p className="text-xs leading-relaxed text-slate-700">
              {review.dailyReview}
            </p>
          </div>

          {/* Injury Prevention & Tomorrow Adjustment */}
          <div className="grid grid-cols-1 gap-2">
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>防受傷與身體照護</span>
              </div>
              <p className="text-xs leading-relaxed text-emerald-950/90">
                {review.injuryPreventionTip}
              </p>
            </div>

            <div className="rounded-2xl bg-amber-50/70 border border-amber-200/80 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                <span>明日微調方向（嚴格遵守安全紅線）</span>
              </div>
              <p className="text-xs leading-relaxed text-amber-950/90">
                {review.tomorrowAdjustment}
              </p>
            </div>
          </div>

          {/* 7-Day Dynamic Plan */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-slate-600" />
                <h4 className="text-xs font-bold text-slate-900">
                  未來 7 天動態課表預覽
                </h4>
              </div>
              <span className="text-[10px] text-slate-400">
                已通過紅線安全複檢
              </span>
            </div>

            <div className="space-y-2">
              {review.sevenDayPlan.map((day) => {
                const isRest = day.intensity === 'rest';
                return (
                  <div
                    key={day.date}
                    className={`rounded-2xl border p-3 transition ${
                      day.isAdjustedByRedLine
                        ? 'bg-amber-50/50 border-amber-200'
                        : isRest
                        ? 'bg-slate-50/70 border-slate-200/70'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 shrink-0">
                          {day.dayLabel}
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {day.title}
                        </span>
                      </div>

                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                          isRest
                            ? 'bg-slate-100 text-slate-500 border-slate-200'
                            : badgeBg
                        }`}
                      >
                        {day.durationMinutes > 0
                          ? `${day.durationMinutes} 分`
                          : getIntensityLabel(day.intensity, hideJargon).slice(0, 4)}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {day.focus}
                      </p>
                      {day.isAdjustedByRedLine && (
                        <span className="rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-[10px] font-bold shrink-0">
                          紅線保護調整
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
