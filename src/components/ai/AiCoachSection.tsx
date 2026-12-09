'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { SchedulePreferencesPanel } from '@/components/ai/SchedulePreferencesPanel';
import { getPersonaConfig } from '@/config/personas';
import { getTodayDateString } from '@/lib/guest-data';
import {
  PERSONAL_BIO_KEY,
  hasAnyPersonalBio,
  readPersonalBio,
} from '@/lib/profile/bio';
import { getIntensityLabel } from '@/lib/rules-engine/red-lines';
import { SCHEDULE_PREFS_KEY } from '@/lib/schedule/preferences';
import type {
  AiCoachReview,
  DailyCheckin,
  RunnerSchedulePreferences,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

interface AiCoachSectionProps {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  plannedIntensity?: WorkoutIntensity;
  onSaveSchedulePreferences?: (prefs: RunnerSchedulePreferences) => Promise<void>;
  onGoToProfileBio?: () => void;
}

interface CachedAiReview {
  date: string;
  signature: string;
  review: AiCoachReview;
}

function getReviewCacheKey(userId: string, personaId: string): string {
  return `runsense_ai_review_v2_${userId}_${personaId}`;
}

export function AiCoachSection({
  profile,
  todayCheckin,
  recentWorkouts,
  plannedIntensity,
  onSaveSchedulePreferences,
  onGoToProfileBio,
}: AiCoachSectionProps) {
  const persona = getPersonaConfig(profile.personaId);
  const hideJargon = persona.ui.hideTechnicalJargon;
  const accent = persona.ui.accentColor;
  const hasBio = hasAnyPersonalBio(readPersonalBio(profile));

  const [review, setReview] = useState<AiCoachReview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staleNotice, setStaleNotice] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  // 當體感回報、訓練紀錄、排課條件或個人身體作息變動且已有復盤時，提示可重新產生最新復盤
  const contextSignature = JSON.stringify({
    personaId: profile.personaId,
    checkinId: todayCheckin?.id ?? null,
    painMap: todayCheckin?.painMap ?? null,
    sleep: todayCheckin?.sleepQuality ?? null,
    stress: todayCheckin?.lifeStress ?? null,
    hrv: todayCheckin?.watchHrvMs ?? null,
    workoutsCount: recentWorkouts.length,
    plannedIntensity: plannedIntensity ?? null,
    schedulePrefs: profile.onboardingAnswers?.[SCHEDULE_PREFS_KEY] ?? null,
    personalBio: profile.onboardingAnswers?.[PERSONAL_BIO_KEY] ?? null,
  });

  const lastGeneratedSignatureRef = useRef<string | null>(null);

  // 切換分頁或重新開啟 App 時，自動還原今日已產生的 AI 復盤與 7 天課表（不需重複重跑）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const today = getTodayDateString();
    const cacheKey = getReviewCacheKey(profile.id, profile.personaId);

    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (!raw) {
        setReview(null);
        setStaleNotice(false);
        lastGeneratedSignatureRef.current = null;
        return;
      }
      const parsed = JSON.parse(raw) as CachedAiReview;
      if (parsed && parsed.date === today && parsed.review) {
        setReview(parsed.review);
        lastGeneratedSignatureRef.current = parsed.signature;
        setStaleNotice(parsed.signature !== contextSignature);
      } else {
        setReview(null);
        setStaleNotice(false);
        lastGeneratedSignatureRef.current = null;
      }
    } catch {
      setReview(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, profile.personaId]);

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

    const today = getTodayDateString();

    try {
      const res = await fetch('/api/ai-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile,
          todayCheckin,
          recentWorkouts,
          plannedIntensity,
          clientToday: today,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '無法產生 AI 復盤，請稍後再試');
      }

      const nextReview = data.review as AiCoachReview;
      setReview(nextReview);
      lastGeneratedSignatureRef.current = contextSignature;

      try {
        const cacheKey = getReviewCacheKey(profile.id, profile.personaId);
        const payload: CachedAiReview = {
          date: today,
          signature: contextSignature,
          review: nextReview,
        };
        window.localStorage.setItem(cacheKey, JSON.stringify(payload));
      } catch {
        // Ignore storage quota errors
      }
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
      : accent === 'sky'
      ? 'bg-sky-600 hover:bg-sky-700 text-white'
      : accent === 'teal'
      ? 'bg-teal-600 hover:bg-teal-700 text-white'
      : accent === 'amber'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : 'bg-emerald-600 hover:bg-emerald-700 text-white';

  const badgeBg =
    accent === 'rose'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : accent === 'indigo'
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : accent === 'sky'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : accent === 'teal'
      ? 'bg-teal-50 text-teal-700 border-teal-200'
      : accent === 'amber'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  return (
    <section className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="w-full flex items-center justify-between gap-2.5 px-4 py-3.5 text-left hover:bg-slate-50/80 transition"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles
            className={`w-4 h-4 shrink-0 ${
              accent === 'rose'
                ? 'text-rose-500'
                : accent === 'indigo'
                ? 'text-indigo-600'
                : accent === 'sky'
                ? 'text-sky-600'
                : accent === 'teal'
                ? 'text-teal-600'
                : accent === 'amber'
                ? 'text-amber-600'
                : 'text-emerald-600'
            }`}
          />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">
              AI 專屬教練復盤 × 未來 7 天課表
            </h3>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {review
                ? review.coachHeadline
                : '點擊展開產生今日專屬復盤與 7 天安全課表'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`rounded-full border px-2 py-0.5 text-xs font-bold ${
              review
                ? badgeBg
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {review ? (staleNotice ? '可更新' : '已產出') : '展開'}
          </span>
          {isOpen ? (
            <ChevronUp className="w-5 h-5 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-4">
          {review && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleGenerateReview}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200/80 px-3 py-1.5 text-xs font-semibold text-slate-700 transition"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>重新產生最新復盤</span>
              </button>
            </div>
          )}

      {/* 進階跑者專屬：排課條件與配速基準設定面板 */}
      {profile.personaId === 'advanced_runner' && onSaveSchedulePreferences && (
        <SchedulePreferencesPanel
          profile={profile}
          recentWorkouts={recentWorkouts}
          onSavePreferences={onSaveSchedulePreferences}
        />
      )}

      {/* 尚未填寫個人身體／作息檔案時的溫和非強制提示 */}
      {!hasBio && onGoToProfileBio && (
        <button
          type="button"
          onClick={onGoToProfileBio}
          className="w-full text-left rounded-2xl bg-sky-50/70 hover:bg-sky-50 border border-sky-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-sky-900 transition"
        >
          <span>
            選填身高、體重與作息，讓飲食補水與恢復建議更精準
          </span>
          <span className="font-bold text-sky-700 shrink-0">去補充 →</span>
        </button>
      )}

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
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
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
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                review.source === 'gemini'
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              {review.source === 'gemini'
                ? 'AI 教練即時深度復盤'
                : '安全規則即時分析'}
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
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>防受傷與身體照護</span>
              </div>
              <p className="text-xs leading-relaxed text-emerald-950/90">
                {review.injuryPreventionTip}
              </p>
            </div>

            {review.dailyNutritionTip && (
              <div className="rounded-2xl bg-sky-50/75 border border-sky-200/80 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
                  <Utensils className="w-3.5 h-3.5 text-sky-600" />
                  <span>今日飲食與水分補給建議</span>
                </div>
                <p className="text-xs leading-relaxed text-sky-950/90">
                  {review.dailyNutritionTip}
                </p>
              </div>
            )}

            <div className="rounded-2xl bg-amber-50/70 border border-amber-200/80 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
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
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-slate-600" />
                <h4 className="text-xs font-bold text-slate-900">
                  未來 7 天動態課表預覽
                </h4>
              </div>
              {profile.personaId === 'advanced_runner' ? (
                <span className="text-xs font-semibold text-indigo-700">
                  7 天預估{' '}
                  {Math.round(
                    review.sevenDayPlan.reduce(
                      (sum, item) => sum + (item.distanceKm ?? 0),
                      0
                    ) * 10
                  ) / 10}{' '}
                  km
                </span>
              ) : (
                <span className="text-xs text-slate-400">
                  已通過紅線安全複檢
                </span>
              )}
            </div>

            <div className="space-y-2">
              {review.sevenDayPlan.map((day) => {
                const isRest = day.intensity === 'rest';
                const isRace = day.specialTag === '路跑賽事';
                const hasDistanceOrPace =
                  profile.personaId === 'advanced_runner' &&
                  !isRest &&
                  (Boolean(day.distanceKm && day.distanceKm > 0) ||
                    Boolean(day.targetPace));

                return (
                  <div
                    key={day.date}
                    className={`rounded-2xl border p-3 transition ${
                      isRace
                        ? 'bg-amber-50/70 border-amber-300'
                        : day.isAdjustedByRedLine
                        ? 'bg-amber-50/50 border-amber-200'
                        : isRest
                        ? 'bg-slate-50/70 border-slate-200/70'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-slate-500 shrink-0">
                          {day.dayLabel}
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {day.title}
                        </span>
                      </div>

                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-semibold shrink-0 ${
                          isRace
                            ? 'bg-amber-500 text-white border-amber-500'
                            : isRest
                            ? 'bg-slate-100 text-slate-500 border-slate-200'
                            : badgeBg
                        }`}
                      >
                        {hasDistanceOrPace && day.distanceKm
                          ? `${day.distanceKm} km`
                          : day.durationMinutes > 0
                          ? `${day.durationMinutes} 分`
                          : getIntensityLabel(day.intensity, hideJargon).slice(0, 4)}
                      </span>
                    </div>

                    {/* 進階跑者：清楚列出建議配速區間與預估時間 */}
                    {hasDistanceOrPace && (
                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-xs">
                        {day.targetPace && (
                          <span className="rounded-lg bg-indigo-50 border border-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
                            配速 {day.targetPace}
                          </span>
                        )}
                        {day.durationMinutes > 0 && (
                          <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                            約 {day.durationMinutes} 分
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-1.5 flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {day.focus}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {day.specialTag && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                              isRace
                                ? 'bg-amber-200/80 text-amber-950'
                                : day.specialTag === '賽前減量' ||
                                  day.specialTag === '賽後恢復'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-slate-200/80 text-slate-700'
                            }`}
                          >
                            {day.specialTag}
                          </span>
                        )}
                        {day.isAdjustedByRedLine && (
                          <span className="rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-xs font-bold">
                            紅線保護調整
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
        </div>
      )}
    </section>
  );
}
