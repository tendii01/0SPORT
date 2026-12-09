'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Footprints,
  HeartHandshake,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AcademyEntryCard } from '@/components/academy/AcademyEntryCard';
import { AiCoachSection } from '@/components/ai/AiCoachSection';
import { MetronomeWidget } from '@/components/tools/MetronomeWidget';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { getBodyPartLabel, getPersonaConfig } from '@/config/personas';
import type { ExtendedDailyDecision } from '@/lib/rules-engine/evaluate';
import { getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type { DailyCheckin, UserProfile, WorkoutLog } from '@/types';

interface WellnessDashboardProps {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  decision: ExtendedDailyDecision;
  onGoToCheckin: () => void;
  onGoToWorkouts: () => void;
  onUpgradeStarter?: (target: 'brisk_walking' | 'slow_jogging') => Promise<void>;
  onOpenAcademy?: () => void;
  onGoToProfileBio?: () => void;
  friendsSummarySlot?: React.ReactNode;
}

export function WellnessDashboard({
  profile,
  todayCheckin,
  recentWorkouts,
  decision,
  onGoToCheckin,
  onGoToWorkouts,
  onUpgradeStarter,
  onOpenAcademy,
  onGoToProfileBio,
  friendsSummarySlot,
}: WellnessDashboardProps) {
  const persona = getPersonaConfig(profile.personaId);
  const isStarter = profile.personaId === 'wellness_starter';
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';

  const [upgradingTarget, setUpgradingTarget] = useState<
    'brisk_walking' | 'slow_jogging' | null
  >(null);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const weeklyTargetDays = Number(profile.onboardingAnswers.weekly_days ?? 3);
  const pastDiscomfort = Array.isArray(profile.onboardingAnswers.past_discomfort)
    ? (profile.onboardingAnswers.past_discomfort as string[])
    : [];

  const isRestingToday = decision.recommendedIntensity === 'rest';
  const recommendedLabel = getIntensityLabel(
    decision.recommendedIntensity,
    true
  );

  const starterUpgrade = decision.starterUpgrade;

  const badgeColors = isSlowJog
    ? 'bg-teal-50 border-teal-200 text-teal-800'
    : isWalking
    ? 'bg-sky-50 border-sky-200 text-sky-800'
    : 'bg-amber-50 border-amber-200 text-amber-800';

  const guardrailColors = isSlowJog
    ? 'bg-teal-50/90 border-teal-200 text-teal-950'
    : isWalking
    ? 'bg-sky-50/90 border-sky-200 text-sky-950'
    : 'bg-amber-50/90 border-amber-200 text-amber-950';

  const primaryCtaColors = isSlowJog
    ? 'bg-teal-500 hover:bg-teal-400 text-slate-950'
    : isWalking
    ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
    : 'bg-amber-400 hover:bg-amber-300 text-slate-950';

  const sessionDetail = isRestingToday
    ? '今天先讓膝蓋、足底與小腿休息，做 10 分鐘溫和伸展或溫水泡腳放鬆。'
    : isSlowJog
    ? `開啟下方 180 節拍器，以不喘可聊天的微笑步速練習約 ${decision.recommendedDurationMinutes} 分鐘（可拆成早晚兩段完成）。`
    : isWalking
    ? `抬頭挺胸、自然擺臂平地健走約 ${decision.recommendedDurationMinutes} 分鐘，微出汗即可，不需刻意衝刺。`
    : starterUpgrade?.recommendedTarget === 'slow_jogging'
    ? `推薦先從超慢跑＋踏步交替起步，輕鬆動約 ${decision.recommendedDurationMinutes} 分鐘，平安完成就滿分！`
    : `推薦先從零騰空平地健走起步，輕鬆動約 ${decision.recommendedDurationMinutes} 分鐘，平安完成就滿分！`;

  const handleUpgradeClick = async (
    target: 'brisk_walking' | 'slow_jogging'
  ) => {
    if (!onUpgradeStarter || upgradingTarget) return;
    setUpgradeError(null);
    setUpgradingTarget(target);
    try {
      await onUpgradeStarter(target);
    } catch (err) {
      setUpgradeError(
        err instanceof Error ? err.message : '升級失敗，請稍後再試'
      );
      setUpgradingTarget(null);
    }
  };

  return (
    <div className="space-y-4 px-5 py-5">
      {/* Greeting */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500">
            你好，{profile.fullName ?? '朋友'}
          </p>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
            {isRestingToday
              ? '今天安心休養也是進步'
              : isSlowJog
              ? '不痠不喘，微笑開跑！'
              : isWalking
              ? '輕鬆邁開健康步伐！'
              : '無痛動起來，累積好習慣'}
          </h2>
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold shrink-0 ${badgeColors}`}
        >
          {persona.shortName}
        </span>
      </div>

      {/* Starter Upgrade Milestone Card (ONLY for wellness_starter) */}
      {isStarter && starterUpgrade && (
        <div
          className={`rounded-3xl border-2 p-4 space-y-3 ${
            starterUpgrade.isEligible
              ? 'bg-amber-50 border-amber-400 shadow-sm'
              : 'bg-white border-amber-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-600 shrink-0" />
              <span className="text-base font-bold text-slate-900">
                {starterUpgrade.isEligible
                  ? '🎉 恭喜達標！可以升級專屬族群了'
                  : '新手養成升級進度'}
              </span>
            </div>
            <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-xs font-bold shrink-0">
              {Math.min(
                starterUpgrade.completedSessions,
                starterUpgrade.targetSessions
              )}{' '}
              / {starterUpgrade.targetSessions} 次
            </span>
          </div>

          {/* Progress Bar */}
          <div className="h-2.5 w-full rounded-full bg-amber-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-500 transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  (starterUpgrade.completedSessions /
                    starterUpgrade.targetSessions) *
                    100
                )}%`,
              }}
            />
          </div>

          <p className="text-xs text-slate-700 leading-relaxed">
            <strong>系統優先推薦入門：</strong>
            {starterUpgrade.recommendedTarget === 'slow_jogging'
              ? '超慢跑族'
              : '健走族'}
            ——{starterUpgrade.recommendedReason}
          </p>

          {starterUpgrade.isEligible ? (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-semibold text-amber-900">
                已完成 6 次無痛練習且體感輕鬆，點下方按鈕一鍵升級（歷史紀錄完整保留）：
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={upgradingTarget !== null}
                  onClick={() => handleUpgradeClick('slow_jogging')}
                  className="inline-flex items-center justify-center gap-1 rounded-2xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 py-3 px-3 text-xs font-bold text-white transition"
                >
                  {upgradingTarget === 'slow_jogging' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpRight className="w-4 h-4" />
                  )}
                  <span>升級超慢跑族</span>
                </button>
                <button
                  type="button"
                  disabled={upgradingTarget !== null}
                  onClick={() => handleUpgradeClick('brisk_walking')}
                  className="inline-flex items-center justify-center gap-1 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 py-3 px-3 text-xs font-bold text-white transition"
                >
                  {upgradingTarget === 'brisk_walking' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpRight className="w-4 h-4" />
                  )}
                  <span>升級健走族</span>
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              達成條件：累積 {starterUpgrade.targetSessions} 次運動、近期平均喘累度 ≤ 6 分、無 ≥ 4 分關節不適，即解鎖一鍵升級為「超慢跑族」或「健走族」。
            </p>
          )}

          {upgradeError && (
            <p className="text-xs text-rose-600 font-medium">{upgradeError}</p>
          )}
        </div>
      )}

      {/* Safety Red-Line Banner */}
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
        <div className={`rounded-2xl border p-4 space-y-1.5 ${guardrailColors}`}>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="text-xs font-bold">
              {isSlowJog
                ? '超慢跑護足與「不喘紅線」運作中'
                : isWalking
                ? '零騰空膝蓋／足底安全紅線運作中'
                : '新手前 2 週單次 ≤ 20 分鐘溫和保護中'}
            </span>
          </div>
          <p className="text-xs leading-relaxed opacity-90">
            {isSlowJog
              ? '若足底、阿基里斯腱或小腿痠痛 ≥ 4 分，或前次體感太喘 (≥ 7 分)，系統將自動降階護足。'
              : isWalking
              ? '若足底筋膜或膝蓋達 ≥ 4 分，系統會強制提醒休息伸展，避免走出慢性發炎。'
              : '先用健走或超慢跑輕鬆建立習慣，不追求速度與距離，無痛持續最重要。'}
          </p>
        </div>
      )}

      {/* Today's Recommended Session Card */}
      <div
        className={`rounded-3xl p-5 space-y-4 shadow-sm text-white ${
          isRestingToday ? 'bg-rose-950' : 'bg-slate-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 text-white px-2.5 py-1 text-xs font-semibold">
            <Footprints className="w-3.5 h-3.5" />
            <span>{isRestingToday ? '安全紅線保護中' : '今日安全推薦'}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-300">
            <Clock className="w-3.5 h-3.5" />
            {isRestingToday
              ? '建議休養'
              : `約 ${decision.recommendedDurationMinutes} 分鐘`}
          </span>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-bold tracking-tight">
            {recommendedLabel}
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            {sessionDetail}
          </p>
        </div>

        <div className="rounded-2xl bg-white/10 p-3 text-xs text-slate-200 flex items-start gap-2">
          <HeartHandshake className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          <span>
            防受傷提醒：全程以「能輕鬆完整說話」為原則，只要腳底或膝蓋出現刺痛就立刻停下來改為伸展。
          </span>
        </div>

        <button
          type="button"
          onClick={onGoToWorkouts}
          className={`w-full rounded-2xl active:scale-[0.99] transition py-3.5 text-sm font-bold ${primaryCtaColors}`}
        >
          {isWalking
            ? '紀錄今日健走（時間 ＋ 輕鬆度 ＋ 選填步數）'
            : isSlowJog
            ? '紀錄今日超慢跑（時間 ＋ 喘累度）'
            : '紀錄今日運動（累積升級次數）'}
        </button>
      </div>

      {/* Built-in 180 BPM Metronome for Slow Jogging & Starter (Collapsible) */}
      {(isSlowJog || isStarter) && (
        <CollapsibleSection
          title="180 步頻超慢跑節拍器"
          subtitle="打開跟著節拍輕踏，不喘微笑跑"
          icon={<Footprints className="w-4 h-4 text-teal-600" />}
          badge={
            <span className="rounded-full bg-teal-50 text-teal-700 px-2.5 py-0.5 text-xs font-bold">
              180 BPM
            </span>
          }
          defaultOpen={false}
        >
          <div className="pt-2">
            <MetronomeWidget defaultBpm={180} />
          </div>
        </CollapsibleSection>
      )}

      {/* Weekly Completion & Optional Steps Card (Collapsible) */}
      <CollapsibleSection
        title={persona.ui.primaryMetricLabel}
        subtitle={
          (isWalking || isStarter) && decision.weeklySteps > 0
            ? `本週已累積 ${decision.weeklySteps.toLocaleString()} 步`
            : '點此查看本週打卡天數進度'
        }
        icon={<CalendarCheck2 className="w-4 h-4 text-emerald-600" />}
        badge={
          <span className="rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-xs font-bold">
            {decision.weeklySessionCount} / {weeklyTargetDays} 天
          </span>
        }
        defaultOpen={false}
      >
        <div className="space-y-3 pt-2">
          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${Math.min(weeklyTargetDays, 4)}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: Math.min(weeklyTargetDays, 4) }).map((_, idx) => {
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

          {(isWalking || isStarter) && decision.weeklySteps > 0 && (
            <div className="rounded-xl bg-sky-50 border border-sky-200/80 px-3 py-2 text-xs text-sky-900 font-semibold flex items-center justify-between">
              <span>本週已紀錄累積步數</span>
              <span className="text-sm font-extrabold text-sky-700">
                {decision.weeklySteps.toLocaleString()} 步
              </span>
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* Body Check-in Summary (Collapsible) */}
      <CollapsibleSection
        title={todayCheckin ? '今日身體狀態已回報' : '今日 10 秒身體檢查'}
        subtitle={
          todayCheckin
            ? `最高痠痛 ${decision.maxPainScore}/5 • 睡眠 ${todayCheckin.sleepQuality}/5 • 壓力 ${todayCheckin.lifeStress}/5`
            : '出發前花 10 秒標記足底、膝蓋與睡眠'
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
            {todayCheckin ? '已同步' : '尚未回報'}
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
              出發前花 10 秒標記足底、膝蓋與昨晚睡眠狀況，讓系統幫你把關防受傷。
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
