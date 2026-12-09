'use client';

import React from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Footprints,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AcademyEntryCard } from '@/components/academy/AcademyEntryCard';
import { AiCoachSection } from '@/components/ai/AiCoachSection';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { getBodyPartLabel, getPersonaConfig } from '@/config/personas';
import type { ExtendedDailyDecision } from '@/lib/rules-engine/evaluate';
import { getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type { DailyCheckin, UserProfile, WorkoutLog } from '@/types';

interface BeginnerDashboardProps {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  decision: ExtendedDailyDecision;
  onGoToCheckin: () => void;
  onGoToWorkouts: () => void;
  onOpenAcademy?: () => void;
  onGoToProfileBio?: () => void;
  friendsSummarySlot?: React.ReactNode;
}

export function BeginnerDashboard({
  profile,
  todayCheckin,
  recentWorkouts,
  decision,
  onGoToCheckin,
  onGoToWorkouts,
  onOpenAcademy,
  onGoToProfileBio,
  friendsSummarySlot,
}: BeginnerDashboardProps) {
  const persona = getPersonaConfig('beginner_returner');
  const stage = String(profile.onboardingAnswers.runner_stage ?? 'pure_beginner');
  const isPureBeginner = stage === 'pure_beginner';
  const weeklyTargetDays = Number(profile.onboardingAnswers.weekly_days ?? 3);
  const pastDiscomfort = Array.isArray(profile.onboardingAnswers.past_discomfort)
    ? (profile.onboardingAnswers.past_discomfort as string[])
    : [];

  const activeRedLineTitle = isPureBeginner
    ? `純新手保護期（第 ${decision.currentWeek} / ${persona.safetyRedLines.pureBeginnerRunWalkOnlyWeeks} 週）`
    : `回鍋族保護期（第 ${decision.currentWeek} / ${persona.safetyRedLines.returnerNoIntervalsWeeks} 週）`;

  const activeRedLineDescription = isPureBeginner
    ? '前 2 週強制採用「跑走交替」，不追求速度與距離，先讓膝蓋與腳踝安全適應。'
    : '前 4 週系統自動鎖定「禁止間歇跑」，幫你用穩定節奏找回跑感、避開回鍋拉傷期。';

  const isRestingToday = decision.recommendedIntensity === 'rest';
  const recommendedLabel = getIntensityLabel(
    decision.recommendedIntensity,
    true
  );

  const todaySessionDetail = isRestingToday
    ? '今天先把跑鞋放一旁，做 10 分鐘溫和伸展或泡腳放鬆，讓身體好好修復。'
    : decision.recommendedIntensity === 'run_walk'
    ? `快走暖身 5 分 ＋（輕鬆跑 1 分・快走 2 分循環）＋ 緩和 5 分，全程約 ${decision.recommendedDurationMinutes} 分鐘`
    : `用可以輕鬆聊天的速度慢跑約 ${decision.recommendedDurationMinutes} 分鐘，不勉強加速`;

  return (
    <div className="space-y-4 px-5 py-5">
      {/* Greeting & Week Badge */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            你好，{profile.fullName ?? '跑者'}
          </p>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
            {isRestingToday
              ? '今天安心休養也是訓練'
              : '今天只要平安完成就超棒'}
          </h2>
        </div>
        <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800">
          第 {decision.currentWeek} 週
        </span>
      </div>

      {/* Triggered Red-Line Protection Banner OR Normal Stage Guardrail */}
      {decision.triggeredRedLines.length > 0 ? (
        <div
          className={`rounded-2xl border p-4 space-y-2 ${
            decision.statusLevel === 'red'
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-xs">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                decision.statusLevel === 'red'
                  ? 'text-rose-600'
                  : 'text-amber-600'
              }`}
            />
            <span>{decision.headline}</span>
          </div>
          <ul className="space-y-1.5 text-xs leading-relaxed">
            {decision.triggeredRedLines.map((rule) => (
              <li key={rule.ruleId}>
                <strong>{rule.title}：</strong>
                {rule.actionTaken}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-2xl bg-emerald-50/90 border border-emerald-200/90 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="text-xs font-bold">{activeRedLineTitle}</span>
          </div>
          <p className="text-xs leading-relaxed text-emerald-800">
            {activeRedLineDescription}
          </p>
        </div>
      )}

      {/* Today's Live Decision Card */}
      <div
        className={`rounded-3xl p-5 space-y-4 shadow-sm text-white ${
          isRestingToday ? 'bg-rose-950' : 'bg-slate-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              isRestingToday
                ? 'bg-rose-500/25 text-rose-200'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>{isRestingToday ? '安全紅線保護中' : '今日安全推薦'}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-300">
            <Clock className="w-3.5 h-3.5" />
            {isRestingToday
              ? '建議休跑'
              : `約 ${decision.recommendedDurationMinutes} 分鐘`}
          </span>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-bold tracking-tight">
            {recommendedLabel}
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            {todaySessionDetail}
          </p>
        </div>

        <div className="rounded-2xl bg-white/10 p-3 text-xs text-slate-200 flex items-start gap-2">
          <HeartHandshake className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          <span>
            防受傷提醒：過程中若覺得太喘或關節有刺痛感，隨時改為走路，完成比撐完更重要。
          </span>
        </div>

        <button
          type="button"
          onClick={onGoToWorkouts}
          className="w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] transition py-3.5 text-sm font-bold text-slate-950"
        >
          紀錄今日運動（只需填時間 ＋ 喘的程度）
        </button>
      </div>

      {/* Weekly Completion Card (Collapsible) */}
      <CollapsibleSection
        title={persona.ui.primaryMetricLabel}
        subtitle="專心累積每一次無痛完賽的成就感"
        icon={<CalendarCheck2 className="w-4 h-4 text-emerald-600" />}
        badge={
          <span className="rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-xs font-bold">
            {decision.weeklySessionCount} / {weeklyTargetDays} 天
          </span>
        }
        defaultOpen={false}
      >
        <div
          className="grid gap-2 pt-2"
          style={{
            gridTemplateColumns: `repeat(${Math.min(weeklyTargetDays, 4)}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: weeklyTargetDays }).map((_, idx) => {
            const done = idx < decision.weeklySessionCount;
            return (
              <div
                key={idx}
                className={`rounded-xl border py-2.5 flex flex-col items-center justify-center gap-1 transition ${
                  done
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 font-bold'
                    : 'bg-slate-50 border-slate-200/80 text-slate-400'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-xs">
                  {done ? '已打卡' : `第 ${idx + 1} 次`}
                </span>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-slate-500">
          已為你隱藏配速、心率區間等複雜數字，專心累積每一次無痛完賽的成就感。
        </p>
      </CollapsibleSection>

      {/* Body Check-in Status Card (Collapsible) */}
      <CollapsibleSection
        title={todayCheckin ? '今日體感已完成回報' : '今日身體感覺如何？'}
        subtitle={
          todayCheckin
            ? `最高痠痛 ${decision.maxPainScore}/5 • 睡眠 ${todayCheckin.sleepQuality}/5 • 壓力 ${todayCheckin.lifeStress}/5`
            : '開跑前花 10 秒回報，系統即時把關'
        }
        icon={<Sparkles className="w-4 h-4 text-amber-500" />}
        badge={
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
              todayCheckin
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {todayCheckin ? '已同步' : '10 秒回報'}
          </span>
        }
        defaultOpen={false}
      >
        <div className="space-y-3 pt-2">
          {todayCheckin ? (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2">
                <p className="text-xs text-slate-500">最高痠痛</p>
                <p
                  className={`text-sm font-bold mt-0.5 ${
                    decision.maxPainScore >= 4 ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {decision.maxPainScore} / 5
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2">
                <p className="text-xs text-slate-500">睡眠品質</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {todayCheckin.sleepQuality} / 5
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2">
                <p className="text-xs text-slate-500">生活壓力</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {todayCheckin.lifeStress} / 5
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-600 leading-relaxed">
              開跑前花 10 秒標記哪裡緊繃或昨晚睡得如何，系統會即時幫你決定今天要照常動還是多休息。
            </p>
          )}

          {pastDiscomfort.length > 0 && !pastDiscomfort.includes('none') && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">關注部位：</span>
              {pastDiscomfort.map((part) => (
                <span
                  key={part}
                  className="rounded-full bg-slate-50 border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700"
                >
                  {getBodyPartLabel(part)}
                </span>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onGoToCheckin}
            className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] transition py-2.5 text-xs font-semibold text-white"
          >
            {todayCheckin ? '更新今日體感狀態' : '立即進行 10 秒體感回報'}
          </button>
        </div>
      </CollapsibleSection>

      {/* Phase 3 AI Coach Review & 7-Day Dynamic Plan */}
      <AiCoachSection
        profile={profile}
        todayCheckin={todayCheckin}
        recentWorkouts={recentWorkouts}
        onGoToProfileBio={onGoToProfileBio}
      />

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
