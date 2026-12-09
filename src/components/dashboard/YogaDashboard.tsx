'use client';

import React from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Flower2,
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
import type {
  DailyCheckin,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

interface YogaDashboardProps {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  decision: ExtendedDailyDecision;
  plannedIntensity?: WorkoutIntensity;
  onGoToCheckin: () => void;
  onGoToWorkouts: () => void;
  onOpenAcademy?: () => void;
  onGoToProfileBio?: () => void;
  friendsSummarySlot?: React.ReactNode;
}

export function YogaDashboard({
  profile,
  todayCheckin,
  recentWorkouts,
  decision,
  plannedIntensity,
  onGoToCheckin,
  onGoToWorkouts,
  onOpenAcademy,
  onGoToProfileBio,
  friendsSummarySlot,
}: YogaDashboardProps) {
  const persona = getPersonaConfig('yoga_mindful');
  const weeklyTargetDays = Number(profile.onboardingAnswers.weekly_days ?? 2);
  const pastDiscomfort = Array.isArray(profile.onboardingAnswers.past_discomfort)
    ? (profile.onboardingAnswers.past_discomfort as string[])
    : [];

  const isRestingToday = decision.recommendedIntensity === 'rest';
  const recommendedLabel = getIntensityLabel(
    decision.recommendedIntensity,
    true
  );

  const sessionGuidance = isRestingToday
    ? '今天讓手腕與脊椎充分休息，安排 15 分鐘仰臥腹式呼吸或溫和放鬆即可。'
    : decision.recommendedIntensity === 'yoga_restorative'
    ? `專注溫和伸展與副交感修復約 ${decision.recommendedDurationMinutes} 分鐘，全程避開手腕撐地與過度後彎。`
    : decision.recommendedIntensity === 'yoga_flow'
    ? `動態串聯與核心練習約 ${decision.recommendedDurationMinutes} 分鐘，下犬式與平板撐時保持指腹平均推地。`
    : `穩健的哈達伸展與體式停留約 ${decision.recommendedDurationMinutes} 分鐘，配合深慢呼吸延展緊繃肌群。`;

  return (
    <div className="space-y-4 px-5 py-5">
      {/* Greeting */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            你好，{profile.fullName ?? '練習者'}
          </p>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
            {isRestingToday
              ? '今天用呼吸溫柔照顧身體'
              : '順著呼吸，傾聽身體的界線'}
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-700">
          <Flower2 className="w-3.5 h-3.5" />
          <span>瑜珈模式</span>
        </span>
      </div>

      {/* Triggered Joint-Protection Guardrail OR Default Yoga Safety Banner */}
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
        <div className="rounded-2xl bg-rose-50/80 border border-rose-200/80 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-rose-950">
            <ShieldCheck className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="text-xs font-bold">
              手腕 × 下背關節防代償紅線已啟動
            </span>
          </div>
          <p className="text-xs leading-relaxed text-rose-900/90">
            若回報手腕、下背或肩頸不適達 ≥ 4 分，系統會自動避開撐體流瑜珈，為你切換為溫和修復／陰瑜珈。
          </p>
        </div>
      )}

      {/* Today's Recommended Yoga Practice */}
      <div
        className={`rounded-3xl p-5 space-y-4 shadow-sm text-white ${
          isRestingToday ? 'bg-rose-950' : 'bg-slate-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/25 text-rose-200 px-2.5 py-1 text-xs font-semibold">
            <Flower2 className="w-3.5 h-3.5" />
            <span>
              {decision.wasDowngraded ? '紅線溫和降階' : '今日練習建議'}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-300">
            <Clock className="w-3.5 h-3.5" />
            約 {decision.recommendedDurationMinutes} 分鐘
          </span>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-bold tracking-tight">
            {recommendedLabel}
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            {sessionGuidance}
          </p>
        </div>

        <div className="rounded-2xl bg-white/10 p-3 text-xs text-slate-200 flex items-start gap-2">
          <HeartHandshake className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
          <span>
            練習提醒：遇到刺痛或憋氣就立刻退回上一階，善用瑜珈磚與毛巾輔助，身體舒服比動作標準更重要。
          </span>
        </div>

        <button
          type="button"
          onClick={onGoToWorkouts}
          className="w-full rounded-2xl bg-rose-500 hover:bg-rose-400 active:scale-[0.99] transition py-3.5 text-sm font-bold text-white"
        >
          紀錄今日瑜珈練習（時間 ＋ 體感）
        </button>
      </div>

      {/* Weekly Practice Goal Card (Collapsible) */}
      <CollapsibleSection
        title={persona.ui.primaryMetricLabel}
        subtitle="專注在每週為自己留下的伸展與深呼吸時光"
        icon={<CalendarCheck2 className="w-4 h-4 text-rose-600" />}
        badge={
          <span className="rounded-full bg-rose-50 text-rose-700 px-2.5 py-0.5 text-xs font-bold">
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
                    ? 'bg-rose-50 border-rose-300 text-rose-700 font-bold'
                    : 'bg-slate-50 border-slate-200/80 text-slate-400'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-xs">
                  {done ? '已完成' : `第 ${idx + 1} 堂`}
                </span>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-slate-500">
          不計算里程與配速，專注在每週為自己留下的伸展與深呼吸時光。
        </p>
      </CollapsibleSection>

      {/* Body Check-in Summary (Collapsible) */}
      <CollapsibleSection
        title={todayCheckin ? '今日身體覺察已記錄' : '練習前 10 秒身體覺察'}
        subtitle={
          todayCheckin
            ? `最高不適 ${decision.maxPainScore}/5 • 睡眠 ${todayCheckin.sleepQuality}/5 • 壓力 ${todayCheckin.lifeStress}/5`
            : '快速點選今日手腕、下背與睡眠狀態'
        }
        icon={<Sparkles className="w-4 h-4 text-rose-500" />}
        badge={
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
              todayCheckin
                ? 'bg-rose-100 text-rose-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {todayCheckin ? '已同步' : '尚未回報'}
          </span>
        }
        defaultOpen={false}
      >
        <div className="space-y-3 pt-2">
          {todayCheckin ? (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2">
                <p className="text-xs text-slate-500">最高不適</p>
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
              上課前快速點選今天的手腕、下背、肩頸狀態與睡眠品質，決定要上動態流瑜珈或溫和修復。
            </p>
          )}

          {pastDiscomfort.length > 0 && !pastDiscomfort.includes('none') && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">重點照護部位：</span>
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
            {todayCheckin ? '更新今日身體覺察' : '立即進行 10 秒身體覺察'}
          </button>
        </div>
      </CollapsibleSection>

      {/* Phase 3 AI Coach Review & 7-Day Dynamic Yoga Plan */}
      <AiCoachSection
        profile={profile}
        todayCheckin={todayCheckin}
        recentWorkouts={recentWorkouts}
        plannedIntensity={plannedIntensity}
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
