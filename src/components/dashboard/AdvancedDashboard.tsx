'use client';

import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Gauge,
  HeartPulse,
  Link2,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { AcademyEntryCard } from '@/components/academy/AcademyEntryCard';
import { AiCoachSection } from '@/components/ai/AiCoachSection';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { getBodyPartLabel, getPersonaConfig } from '@/config/personas';
import type { ExtendedDailyDecision } from '@/lib/rules-engine/evaluate';
import { formatPace, getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type {
  DailyCheckin,
  RunnerSchedulePreferences,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

interface AdvancedDashboardProps {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  decision: ExtendedDailyDecision;
  plannedIntensity?: WorkoutIntensity;
  onGoToCheckin: () => void;
  onGoToWorkouts: () => void;
  onOpenStravaNotice: () => void;
  onSaveSchedulePreferences?: (prefs: RunnerSchedulePreferences) => Promise<void>;
  onOpenAcademy?: () => void;
  onGoToProfileBio?: () => void;
  friendsSummarySlot?: React.ReactNode;
}

const RACE_LABELS: Record<string, string> = {
  '10k': '10K 速度突破',
  half_marathon: '半馬 21K 備賽',
  full_marathon: '全馬 42K 備賽',
  base_building: '有氧基礎堆量',
};

const WATCH_LABELS: Record<string, string> = {
  garmin: 'Garmin',
  coros: 'COROS',
  apple_watch: 'Apple Watch',
  other: '穿戴裝置',
};

export function AdvancedDashboard({
  profile,
  todayCheckin,
  recentWorkouts,
  decision,
  plannedIntensity,
  onGoToCheckin,
  onGoToWorkouts,
  onOpenStravaNotice,
  onSaveSchedulePreferences,
  onOpenAcademy,
  onGoToProfileBio,
  friendsSummarySlot,
}: AdvancedDashboardProps) {
  const persona = getPersonaConfig('advanced_runner');
  const baselineKm =
    profile.baselineWeeklyKm ??
    Number(profile.onboardingAnswers.current_weekly_km ?? 40);
  const maxSafeWeeklyKm =
    decision.maxSafeWeeklyKm ?? Math.round(baselineKm * 1.1 * 10) / 10;
  const currentWeekKm = decision.weeklyDistanceKm;

  const targetRace = String(
    profile.onboardingAnswers.target_race ?? 'base_building'
  );
  const watchPlatform = String(
    profile.onboardingAnswers.watch_platform ?? 'garmin'
  );
  const watchAreas = Array.isArray(profile.onboardingAnswers.pain_watch_areas)
    ? (profile.onboardingAnswers.pain_watch_areas as string[])
    : [];

  const latestWorkout = recentWorkouts[0] ?? null;
  const volumeRatioPct = Math.min(100, (currentWeekKm / maxSafeWeeklyKm) * 100);
  const volumeOverCap = currentWeekKm >= maxSafeWeeklyKm;
  const volumeNearCap = currentWeekKm >= baselineKm && !volumeOverCap;

  return (
    <div className="space-y-4 px-5 py-5">
      {/* Header Summary */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {profile.fullName ?? '進階跑者'} •{' '}
            {RACE_LABELS[targetRace] ?? '進階訓練'}
          </p>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
            訓練負荷與傷痛紅線總覽
          </h2>
        </div>
        <span className="inline-flex items-center rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-700 shrink-0">
          {WATCH_LABELS[watchPlatform] ?? '手錶'} 補強模式
        </span>
      </div>

      {/* Live Rules-Engine Hero Card: Watch HRV vs Local Soreness */}
      <div
        className={`rounded-3xl text-white p-5 space-y-4 shadow-sm ${
          decision.statusLevel === 'red'
            ? 'bg-rose-950'
            : decision.statusLevel === 'amber'
            ? 'bg-slate-900 ring-2 ring-amber-400/70'
            : 'bg-slate-900'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              decision.statusLevel === 'red'
                ? 'bg-rose-500/25 text-rose-200'
                : decision.statusLevel === 'amber'
                ? 'bg-amber-500/25 text-amber-200'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {decision.statusLevel === 'green' ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            <span>
              {decision.statusLevel === 'red'
                ? '安全紅線強制介入'
                : decision.statusLevel === 'amber'
                ? '紅線降階調整中'
                : todayCheckin
                ? '雙層校驗綠燈'
                : '等待今日體感回報'}
            </span>
          </span>
          <span className="text-xs text-slate-400">
            {todayCheckin ? `已回報 ${todayCheckin.checkinDate}` : '尚未回報'}
          </span>
        </div>

        {/* Original vs Recommended Decision Comparison */}
        <div className="rounded-2xl bg-white/10 p-3.5 space-y-2">
          <p className="text-xs text-slate-300">今日安全紅線檢核結果</p>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                decision.wasDowngraded
                  ? 'bg-white/10 text-slate-400 line-through'
                  : 'bg-emerald-500/20 text-emerald-200'
              }`}
            >
              {decision.wasDowngraded
                ? `原定：${getIntensityLabel(decision.originalIntensity, false)}`
                : `安全上限：${getIntensityLabel(decision.recommendedIntensity, false)}`}
            </span>
            {decision.wasDowngraded && (
              <>
                <ArrowRight className="w-3.5 h-3.5 text-amber-300" />
                <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950">
                  調整為：
                  {getIntensityLabel(decision.recommendedIntensity, false)}
                </span>
              </>
            )}
          </div>
          <p className="text-xs text-slate-200 leading-relaxed">
            {decision.subtext}
          </p>
        </div>

        {/* Side-by-side Watch HRV vs Local Soreness */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white/10 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-slate-300">
              <HeartPulse className="w-3.5 h-3.5 text-emerald-400" />
              <span>手錶心肺 / HRV</span>
            </div>
            <p className="text-base font-bold text-white">
              {todayCheckin?.watchHrvMs
                ? `${todayCheckin.watchHrvMs} ms`
                : '-- ms'}
            </p>
            <p className="text-xs text-slate-300">
              {todayCheckin?.watchHrvMs
                ? todayCheckin.watchHrvMs >= 60
                  ? '手錶判定：心肺狀態極佳'
                  : '手錶判定：心肺偏疲勞'
                : '可於體感回報手動填入'}
            </p>
          </div>

          <div
            className={`rounded-2xl p-3 space-y-1 ${
              decision.maxPainScore >= 4
                ? 'bg-rose-500/30 border border-rose-400/50'
                : 'bg-white/10'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs text-slate-200">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              <span>局部痠痛最高分</span>
            </div>
            <p className="text-base font-bold text-white">
              {todayCheckin ? `${decision.maxPainScore} / 5` : '-- / 5'}
            </p>
            <p className="text-xs text-amber-200">
              {decision.hrvOverriddenByPain
                ? '已覆蓋手錶 HRV 綠燈！'
                : `≥ ${persona.safetyRedLines.painDowngradeThreshold} 分強制降階課表`}
            </p>
          </div>
        </div>

        {decision.triggeredRedLines.length > 0 && (
          <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 p-3 space-y-1.5 text-xs text-amber-100 leading-relaxed">
            {decision.triggeredRedLines.map((rule) => (
              <div key={rule.ruleId}>
                <strong className="text-white">• {rule.title}：</strong>
                {rule.reason}
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onGoToCheckin}
            className="rounded-2xl bg-indigo-500 hover:bg-indigo-400 active:scale-[0.99] transition py-3 text-xs font-bold text-white"
          >
            {todayCheckin ? '更新今日體感' : '10 秒體感回報'}
          </button>
          <button
            type="button"
            onClick={onGoToWorkouts}
            className="rounded-2xl bg-white/15 hover:bg-white/25 active:scale-[0.99] transition py-3 text-xs font-bold text-white"
          >
            新增訓練紀錄
          </button>
        </div>
      </div>

      {/* Weekly Mileage Safety Band (10% Rule - Collapsible) */}
      <CollapsibleSection
        title={`${persona.ui.primaryMetricLabel}（≤ 10% 紅線）`}
        subtitle={`本週已累積 ${currentWeekKm} km • 基準 ${baselineKm} km`}
        icon={
          <TrendingUp
            className={`w-4 h-4 ${
              volumeOverCap
                ? 'text-rose-600'
                : volumeNearCap
                ? 'text-amber-500'
                : 'text-indigo-600'
            }`}
          />
        }
        badge={
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              volumeOverCap
                ? 'bg-rose-100 text-rose-700'
                : 'bg-indigo-50 text-indigo-700'
            }`}
          >
            {currentWeekKm}/{maxSafeWeeklyKm} km
          </span>
        }
        defaultOpen={false}
      >
        <div className="space-y-1.5 pt-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-500">
              本週已累積{' '}
              <strong
                className={volumeOverCap ? 'text-rose-600' : 'text-slate-900'}
              >
                {currentWeekKm} km
              </strong>
            </span>
            <span className="text-slate-500">基準週跑量 {baselineKm} km</span>
          </div>

          <div className="relative h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                volumeOverCap
                  ? 'bg-rose-500'
                  : volumeNearCap
                  ? 'bg-amber-500'
                  : 'bg-indigo-600'
              }`}
              style={{ width: `${volumeRatioPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-slate-400"
              style={{ left: '90.9%' }}
              title="基準週跑量"
            />
          </div>

          <div className="flex justify-between text-xs text-slate-400">
            <span>0 km</span>
            <span>基準 {baselineKm} km</span>
            <span className="text-rose-500 font-semibold">
              +10% 紅線 {maxSafeWeeklyKm} km
            </span>
          </div>
        </div>
      </CollapsibleSection>

      {/* Wearable Metrics Card (Collapsible) */}
      <CollapsibleSection
        title="穿戴裝置數據欄位"
        subtitle={`配速 ${formatPace(latestWorkout?.avgPaceSecPerKm)} • 心率 ${
          latestWorkout?.avgHeartRate ? `${latestWorkout.avgHeartRate} bpm` : '--'
        }`}
        icon={<Activity className="w-4 h-4 text-orange-500" />}
        defaultOpen={false}
      >
        <div className="space-y-3 pt-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenStravaNotice}
              className="inline-flex items-center gap-1 rounded-full bg-orange-50 hover:bg-orange-100 border border-orange-200 px-3 py-1 text-xs font-semibold text-orange-700 transition"
            >
              <Link2 className="w-3 h-3" />
              <span>匯入 Garmin / COROS 活動檔</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {[
              {
                label: '最近配速',
                value: formatPace(latestWorkout?.avgPaceSecPerKm),
                icon: Gauge,
              },
              {
                label: '最近心率',
                value: latestWorkout?.avgHeartRate
                  ? `${latestWorkout.avgHeartRate} bpm`
                  : '-- bpm',
                icon: HeartPulse,
              },
              {
                label: '清晨 HRV',
                value: todayCheckin?.watchHrvMs
                  ? `${todayCheckin.watchHrvMs} ms`
                  : '-- ms',
                icon: Activity,
              },
              {
                label: '本週跑量',
                value: `${currentWeekKm} km`,
                icon: TrendingUp,
              },
            ].map((metric) => {
              const Icon = metric.icon;
              return (
                <div
                  key={metric.label}
                  className="rounded-xl bg-slate-50 border border-slate-200/80 p-3"
                >
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Icon className="w-3.5 h-3.5 text-slate-400" />
                    <span>{metric.label}</span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 mt-1">
                    {metric.value}
                  </p>
                </div>
              );
            })}
          </div>

          {watchAreas.length > 0 && !watchAreas.includes('none') && (
            <div className="pt-1 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">重點盯防部位：</span>
              {watchAreas.map((part) => (
                <span
                  key={part}
                  className="rounded-full bg-slate-50 border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700"
                >
                  {getBodyPartLabel(part)}
                </span>
              ))}
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* Phase 3 AI Coach Review & 7-Day Dynamic Plan */}
      <AiCoachSection
        profile={profile}
        todayCheckin={todayCheckin}
        recentWorkouts={recentWorkouts}
        plannedIntensity={plannedIntensity}
        onSaveSchedulePreferences={onSaveSchedulePreferences}
        onGoToProfileBio={onGoToProfileBio}
      />

      {/* 族群專屬訓練學院快速入口 */}
      {onOpenAcademy && (
        <AcademyEntryCard
          personaId={profile.personaId}
          onOpenAcademy={onOpenAcademy}
        />
      )}

      {friendsSummarySlot}
    </div>
  );
}
