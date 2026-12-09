'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  FlaskConical,
  HeartPulse,
  MessageSquareText,
  Moon,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import {
  getBodyPartOptionsForPersona,
  getPersonaConfig,
} from '@/config/personas';
import {
  getTodayDateString,
  saveGuestCheckin,
  saveGuestPlannedIntensity,
} from '@/lib/guest-data';
import { evaluateDailyDecision } from '@/lib/rules-engine/evaluate';
import { getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type {
  BodyPart,
  DailyCheckin,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

interface DailyCheckinFormProps {
  profile: UserProfile;
  isGuest: boolean;
  existingCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  plannedIntensity: WorkoutIntensity;
  onPlannedIntensityChange: (intensity: WorkoutIntensity) => void;
  onSaved: (checkin: DailyCheckin) => void;
}

const SLEEP_OPTIONS = [
  { value: 1, label: '極差', sub: '<4h / 失眠' },
  { value: 2, label: '偏少', sub: '睡不夠' },
  { value: 3, label: '普通', sub: '還算可以' },
  { value: 4, label: '良好', sub: '精神不錯' },
  { value: 5, label: '飽滿', sub: '深度好眠' },
];

const STRESS_OPTIONS = [
  { value: 1, label: '很放鬆', sub: '無壓力' },
  { value: 2, label: '輕鬆', sub: '日常節奏' },
  { value: 3, label: '普通', sub: '略微忙碌' },
  { value: 4, label: '偏高', sub: '工作緊繃' },
  { value: 5, label: '爆表', sub: '身心俱疲' },
];

const PLANNED_OPTIONS_ADVANCED: WorkoutIntensity[] = [
  'easy',
  'steady',
  'tempo',
  'interval',
  'long_run',
];

const PLANNED_OPTIONS_YOGA: WorkoutIntensity[] = [
  'yoga_restorative',
  'yoga_hatha',
  'yoga_flow',
];

const PAIN_SCORE_COLORS: Record<number, string> = {
  0: 'bg-slate-100 text-slate-600 border-slate-200',
  1: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  2: 'bg-lime-50 text-lime-700 border-lime-300',
  3: 'bg-amber-50 text-amber-800 border-amber-300',
  4: 'bg-rose-500 text-white border-rose-600 font-bold',
  5: 'bg-rose-700 text-white border-rose-800 font-bold',
};

export function DailyCheckinForm({
  profile,
  isGuest,
  existingCheckin,
  recentWorkouts,
  plannedIntensity,
  onPlannedIntensityChange,
  onSaved,
}: DailyCheckinFormProps) {
  const persona = getPersonaConfig(profile.personaId);
  const hideJargon = persona.ui.hideTechnicalJargon;
  const isYoga = profile.personaId === 'yoga_mindful';
  const bodyPartOptions = useMemo(
    () => getBodyPartOptionsForPersona(profile.personaId),
    [profile.personaId]
  );

  const watchAreas = Array.isArray(
    profile.onboardingAnswers.past_discomfort ??
      profile.onboardingAnswers.pain_watch_areas
  )
    ? ((profile.onboardingAnswers.past_discomfort ??
        profile.onboardingAnswers.pain_watch_areas) as string[])
    : [];

  const [painMap, setPainMap] = useState<Partial<Record<BodyPart, number>>>(
    existingCheckin?.painMap ?? {}
  );
  const [sleepQuality, setSleepQuality] = useState<number>(
    existingCheckin?.sleepQuality ?? 3
  );
  const [lifeStress, setLifeStress] = useState<number>(
    existingCheckin?.lifeStress ?? 2
  );
  const [watchHrvInput, setWatchHrvInput] = useState<string>(
    existingCheckin?.watchHrvMs ? String(existingCheckin.watchHrvMs) : ''
  );
  const [restingHrInput, setRestingHrInput] = useState<string>(
    existingCheckin?.restingHrBpm ? String(existingCheckin.restingHrBpm) : ''
  );
  const [readinessNote, setReadinessNote] = useState<string>(
    existingCheckin?.readinessNote ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedHrv =
    watchHrvInput.trim() !== '' && !Number.isNaN(Number(watchHrvInput))
      ? Number(watchHrvInput)
      : null;
  const parsedRestingHr =
    restingHrInput.trim() !== '' && !Number.isNaN(Number(restingHrInput))
      ? Number(restingHrInput)
      : null;

  // 即時試算安全紅線結果，讓使用者滑動／點選時就能看見決策變化
  const livePreviewDecision = useMemo(() => {
    const draftCheckin: DailyCheckin = {
      id: existingCheckin?.id ?? 'draft',
      userId: profile.id,
      checkinDate: getTodayDateString(),
      painMap,
      sleepQuality,
      lifeStress,
      readinessNote,
      watchHrvMs: hideJargon ? null : parsedHrv,
      restingHrBpm: hideJargon ? null : parsedRestingHr,
    };

    return evaluateDailyDecision({
      profile,
      todayCheckin: draftCheckin,
      recentWorkouts,
      plannedIntensity,
    });
  }, [
    existingCheckin?.id,
    profile,
    painMap,
    sleepQuality,
    lifeStress,
    readinessNote,
    hideJargon,
    parsedHrv,
    parsedRestingHr,
    recentWorkouts,
    plannedIntensity,
  ]);

  const handlePainScoreChange = (part: BodyPart, score: number) => {
    setPainMap((prev) => {
      const next = { ...prev };
      if (score === 0) {
        delete next[part];
      } else {
        next[part] = score;
      }
      return next;
    });
  };

  const applyHrvOverrideDemo = () => {
    setPainMap({ knee: 4, calf: 2 });
    setSleepQuality(4);
    setLifeStress(2);
    setWatchHrvInput('78');
    setRestingHrInput('49');
    onPlannedIntensityChange('interval');
    saveGuestPlannedIntensity('interval');
    setReadinessNote('手錶顯示 HRV 綠燈極佳，但右膝外側上下樓梯有點卡');
  };

  const applyYogaWristDemo = () => {
    setPainMap({ wrist: 4, neck_shoulder: 3 });
    setSleepQuality(3);
    setLifeStress(4);
    onPlannedIntensityChange('yoga_flow');
    saveGuestPlannedIntensity('yoga_flow');
    setReadinessNote('這週用電腦較久，右手腕撐地有點刺痛，原本想上流瑜珈');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const checkinDate = getTodayDateString();
    const draft: DailyCheckin = {
      id: existingCheckin?.id ?? `guest-checkin-${checkinDate}`,
      userId: profile.id,
      checkinDate,
      painMap,
      sleepQuality,
      lifeStress,
      readinessNote: readinessNote.trim() || undefined,
      watchHrvMs: hideJargon ? null : parsedHrv,
      restingHrBpm: hideJargon ? null : parsedRestingHr,
    };

    try {
      if (isGuest) {
        saveGuestPlannedIntensity(plannedIntensity);
        const saved = saveGuestCheckin(draft);
        onSaved(saved);
        return;
      }

      const res = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkinDate: draft.checkinDate,
          painMap: draft.painMap,
          sleepQuality: draft.sleepQuality,
          lifeStress: draft.lifeStress,
          readinessNote: draft.readinessNote,
          watchHrvMs: draft.watchHrvMs,
          restingHrBpm: draft.restingHrBpm,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '儲存體感回報失敗');
      }

      onSaved(data.checkin as DailyCheckin);
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存時發生未知錯誤');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="px-5 py-5 space-y-5">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            每日 10 秒體感回報
          </h2>
          <span className="text-xs font-medium text-slate-400">
            {getTodayDateString()}
          </span>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          {hideJargon
            ? '標記身體哪裡緊繃、昨晚睡得好不好，系統幫你守住防受傷安全線。'
            : '補足手錶盲區：任何部位痠痛 ≥ 4 分，即使 HRV 綠燈也強制將明日強度降階。'}
        </p>
      </div>

      {/* 1. Local Soreness Map (0-5) — Collapsible, auto-expanded if any pain > 0 */}
      {(() => {
        const painValues = Object.values(painMap).filter(
          (v): v is number => typeof v === 'number' && v > 0
        );
        const maxPain = painValues.length > 0 ? Math.max(...painValues) : 0;
        const activeCount = painValues.length;
        return (
          <CollapsibleSection
            title={
              isYoga
                ? '身體關節與肌群覺察（0–5 分）'
                : '局部不適／痠痛（0–5 分）'
            }
            subtitle={
              activeCount > 0
                ? `已標記 ${activeCount} 處部位 • 最高 ${maxPain} 分（≥ 4 分觸發紅線）`
                : '目前皆無不適，若哪裡緊繃再點此展開標記'
            }
            icon={<ShieldAlert className="w-4 h-4 text-rose-500" />}
            badge={
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  maxPain >= 4
                    ? 'bg-rose-100 text-rose-700'
                    : maxPain > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {maxPain > 0 ? `最高 ${maxPain} 分` : '皆無不適'}
              </span>
            }
            defaultOpen={maxPain > 0}
          >
            <div className="space-y-2 pt-2">
              {bodyPartOptions.map((part) => {
                const score = painMap[part.value] ?? 0;
                const isWatched = watchAreas.includes(part.value);

                return (
                  <div
                    key={part.value}
                    className={`rounded-2xl border p-3 transition ${
                      score >= 4
                        ? 'border-rose-300 bg-rose-50/60'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-900">
                          {part.label}
                        </span>
                        {isWatched && (
                          <span className="rounded-full bg-amber-100 text-amber-800 px-1.5 py-0.5 text-xs font-semibold shrink-0">
                            關注部位
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500 shrink-0">
                        {score === 0
                          ? '無感'
                          : score <= 2
                          ? '輕微緊繃'
                          : score === 3
                          ? '明顯痠痛'
                          : score === 4
                          ? '警戒紅線'
                          : '劇痛休跑'}
                      </span>
                    </div>

                    <div className="grid grid-cols-6 gap-1.5">
                      {[0, 1, 2, 3, 4, 5].map((val) => {
                        const active = score === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => handlePainScoreChange(part.value, val)}
                            className={`rounded-xl border py-2 text-xs font-semibold transition active:scale-95 ${
                              active
                                ? PAIN_SCORE_COLORS[val]
                                : 'bg-white text-slate-500 border-slate-200/80 hover:bg-slate-100'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </CollapsibleSection>
        );
      })()}

      {/* 2. Sleep Quality (1-5) */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Moon className="w-4 h-4 text-indigo-500" />
          <h3 className="text-sm font-bold text-slate-900">昨晚睡眠品質</h3>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {SLEEP_OPTIONS.map((opt) => {
            const active = sleepQuality === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSleepQuality(opt.value)}
                className={`rounded-2xl border py-2.5 px-1 text-center transition active:scale-95 ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-bold">{opt.value}</div>
                <div className="text-xs font-medium mt-0.5">{opt.label}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Life Stress (1-5) */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Brain className="w-4 h-4 text-amber-500" />
          <h3 className="text-sm font-bold text-slate-900">今日生活／工作壓力</h3>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {STRESS_OPTIONS.map((opt) => {
            const active = lifeStress === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setLifeStress(opt.value)}
                className={`rounded-2xl border py-2.5 px-1 text-center transition active:scale-95 ${
                  active
                    ? opt.value >= 4
                      ? 'bg-amber-600 border-amber-600 text-white shadow-sm'
                      : 'bg-slate-900 border-slate-900 text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-bold">{opt.value}</div>
                <div className="text-xs font-medium mt-0.5">{opt.label}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Advanced Runner Only: Watch HRV & Tomorrow's Planned Intensity (Collapsible) */}
      {!hideJargon && (
        <CollapsibleSection
          title="手錶指標與明日原定課表（選填）"
          subtitle={`HRV ${watchHrvInput || '--'} ms • 明日：${getIntensityLabel(
            plannedIntensity,
            false
          )}`}
          icon={<HeartPulse className="w-4 h-4 text-emerald-600" />}
          defaultOpen={false}
        >
          <div className="space-y-3.5 pt-2">
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">
                  清晨 HRV (ms)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={10}
                  max={200}
                  placeholder="例：72"
                  value={watchHrvInput}
                  onChange={(e) => setWatchHrvInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">
                  靜止心率 (bpm)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={30}
                  max={120}
                  placeholder="例：50"
                  value={restingHrInput}
                  onChange={(e) => setRestingHrInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600">
                明日原定課表強度
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PLANNED_OPTIONS_ADVANCED.map((intensity) => {
                  const active = plannedIntensity === intensity;
                  return (
                    <button
                      key={intensity}
                      type="button"
                      onClick={() => onPlannedIntensityChange(intensity)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                        active
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {getIntensityLabel(intensity, false)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </CollapsibleSection>
      )}

      {/* Yoga Only: Planned Yoga Style Selector (Collapsible) */}
      {isYoga && (
        <CollapsibleSection
          title="原本預計上的瑜珈類型（選填）"
          subtitle={`目前選擇：${getIntensityLabel(plannedIntensity, true)}`}
          icon={<HeartPulse className="w-4 h-4 text-rose-500" />}
          defaultOpen={false}
        >
          <div className="flex flex-wrap gap-1.5 pt-2">
            {PLANNED_OPTIONS_YOGA.map((intensity) => {
              const active = plannedIntensity === intensity;
              return (
                <button
                  key={intensity}
                  type="button"
                  onClick={() => onPlannedIntensityChange(intensity)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                    active
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-white border-rose-200 text-slate-700 hover:bg-rose-50'
                  }`}
                >
                  {getIntensityLabel(intensity, true)}
                </button>
              );
            })}
          </div>
        </CollapsibleSection>
      )}

      {/* Optional Note & Demo Tests (Collapsible) */}
      <CollapsibleSection
        title="備註與進階選項（選填）"
        subtitle={readinessNote.trim() ? readinessNote.trim() : '可留下今日體感備註'}
        icon={<MessageSquareText className="w-4 h-4 text-slate-500" />}
        defaultOpen={false}
      >
        <div className="space-y-3 pt-2">
          <input
            id="readiness-note"
            type="text"
            placeholder={
              hideJargon
                ? '例：今天下班有點累，但想出去走走流汗'
                : '例：昨天跑完間歇後小腿微緊、晚上加班'
            }
            value={readinessNote}
            onChange={(e) => setReadinessNote(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          />

          {!hideJargon && (
            <button
              type="button"
              onClick={applyHrvOverrideDemo}
              className="w-full flex items-center gap-2 rounded-xl bg-indigo-50 hover:bg-indigo-100/80 border border-indigo-200 px-3 py-2 text-left transition"
            >
              <FlaskConical className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="text-xs font-semibold text-indigo-950">
                體驗紅線測試：高 HRV (78 ms) × 膝蓋痠痛 4 分
              </span>
            </button>
          )}

          {isYoga && (
            <button
              type="button"
              onClick={applyYogaWristDemo}
              className="w-full flex items-center gap-2 rounded-xl bg-rose-50 hover:bg-rose-100/80 border border-rose-200 px-3 py-2 text-left transition"
            >
              <FlaskConical className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="text-xs font-semibold text-rose-950">
                體驗紅線測試：手腕痠痛 4 分 × 原定流瑜珈
              </span>
            </button>
          )}
        </div>
      </CollapsibleSection>

      {/* Live Rules-Engine Evaluation Preview */}
      <section
        className={`rounded-2xl border p-4 space-y-2 ${
          livePreviewDecision.statusLevel === 'red'
            ? 'bg-rose-50 border-rose-200 text-rose-950'
            : livePreviewDecision.statusLevel === 'amber'
            ? 'bg-amber-50 border-amber-200 text-amber-950'
            : 'bg-emerald-50 border-emerald-200 text-emerald-950'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            {livePreviewDecision.statusLevel === 'green' ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 ${
                  livePreviewDecision.statusLevel === 'red'
                    ? 'text-rose-600'
                    : 'text-amber-600'
                }`}
              />
            )}
            <span>規則引擎即時預判</span>
          </div>
          <span className="text-xs font-bold">
            建議：
            {getIntensityLabel(
              livePreviewDecision.recommendedIntensity,
              hideJargon
            )}
          </span>
        </div>

        <p className="text-xs leading-relaxed opacity-90">
          {livePreviewDecision.subtext}
        </p>

        {livePreviewDecision.triggeredRedLines.length > 0 && (
          <ul className="space-y-1 pt-1 border-t border-black/10">
            {livePreviewDecision.triggeredRedLines.map((rule) => (
              <li key={rule.ruleId} className="text-xs leading-relaxed">
                <strong>• {rule.title}</strong>：{rule.reason}
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 active:scale-[0.99] transition py-3.5 text-sm font-bold text-white shadow-sm"
      >
        <CheckCircle2 className="w-4 h-4" />
        <span>
          {saving ? '正在儲存並更新安全決策...' : '完成今日體感回報'}
        </span>
      </button>
    </form>
  );
}
