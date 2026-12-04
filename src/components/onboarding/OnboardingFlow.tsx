'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Watch,
} from 'lucide-react';
import {
  PERSONA_LIST,
  getBodyPartLabel,
  getPersonaConfig,
} from '@/config/personas';
import { updateClientGuestProfile } from '@/lib/mock-auth';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  OnboardingAnswerValue,
  OnboardingQuestion,
  PersonaId,
  UserProfile,
} from '@/types';

interface OnboardingFlowProps {
  initialProfile: UserProfile;
  isGuest: boolean;
}

export function OnboardingFlow({
  initialProfile,
  isGuest,
}: OnboardingFlowProps) {
  const router = useRouter();

  const [selectedPersonaId, setSelectedPersonaId] = useState<PersonaId>(
    initialProfile.personaId || 'beginner_returner'
  );
  // step 0 = 選擇族群；step 1..N = 動態題庫；step N+1 = 安全紅線承諾確認頁
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, OnboardingAnswerValue>>(
    initialProfile.onboardingAnswers ?? {}
  );
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const persona = useMemo(
    () => getPersonaConfig(selectedPersonaId),
    [selectedPersonaId]
  );

  // 依據 showWhen 動態過濾題目
  const activeQuestions: OnboardingQuestion[] = useMemo(() => {
    return persona.onboardingQuestions.filter((q) => {
      if (!q.showWhen) return true;
      return answers[q.showWhen.fieldKey] === q.showWhen.equals;
    });
  }, [persona, answers]);

  const totalSteps = activeQuestions.length + 2; // 族群選擇 + N 題 + 完成摘要
  const isPersonaStep = stepIndex === 0;
  const isSummaryStep = stepIndex === totalSteps - 1;
  const currentQuestion =
    !isPersonaStep && !isSummaryStep ? activeQuestions[stepIndex - 1] : null;

  const progressPct = Math.round(((stepIndex + 1) / totalSteps) * 100);

  // 取得目前題目答案（針對 slider 自動套用 defaultValue）
  const getCurrentAnswer = (q: OnboardingQuestion): OnboardingAnswerValue | undefined => {
    const existing = answers[q.fieldKey];
    if (existing !== undefined) return existing;
    if (q.type === 'slider' && q.defaultValue !== undefined) {
      return q.defaultValue;
    }
    return undefined;
  };

  const canGoNext = (): boolean => {
    if (isPersonaStep || isSummaryStep) return true;
    if (!currentQuestion) return false;
    if (!currentQuestion.required) return true;

    const val = getCurrentAnswer(currentQuestion);
    if (currentQuestion.type === 'multi_select') {
      return Array.isArray(val) && val.length > 0;
    }
    if (currentQuestion.type === 'slider' || currentQuestion.type === 'number') {
      return typeof val === 'number' && !Number.isNaN(val);
    }
    return typeof val === 'string' && val.length > 0;
  };

  const handleSelectPersona = (id: PersonaId) => {
    if (id !== selectedPersonaId) {
      setSelectedPersonaId(id);
      // 切換族群時重置該族群題目回答，避免殘留另一族群欄位
      setAnswers({});
    }
  };

  const handleSingleSelect = (fieldKey: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [fieldKey]: value }));
  };

  const handleMultiSelect = (fieldKey: string, value: string) => {
    setAnswers((prev) => {
      const current = Array.isArray(prev[fieldKey])
        ? (prev[fieldKey] as string[])
        : [];

      if (value === 'none') {
        return { ...prev, [fieldKey]: ['none'] };
      }

      const withoutNone = current.filter((item) => item !== 'none');
      const exists = withoutNone.includes(value);
      const next = exists
        ? withoutNone.filter((item) => item !== value)
        : [...withoutNone, value];

      return { ...prev, [fieldKey]: next };
    });
  };

  const handleSliderChange = (fieldKey: string, num: number) => {
    setAnswers((prev) => ({ ...prev, [fieldKey]: num }));
  };

  const handleNext = () => {
    if (currentQuestion && currentQuestion.type === 'slider') {
      const val = getCurrentAnswer(currentQuestion);
      if (typeof val === 'number' && answers[currentQuestion.fieldKey] === undefined) {
        setAnswers((prev) => ({ ...prev, [currentQuestion.fieldKey]: val }));
      }
    }
    setStepIndex((prev) => Math.min(prev + 1, totalSteps - 1));
  };

  const handleBack = () => {
    setStepIndex((prev) => Math.max(prev - 1, 0));
  };

  const handleCompleteOnboarding = async () => {
    setSaving(true);
    setSaveError(null);

    // 補齊未手動拖曳的 slider 預設值
    const normalizedAnswers: Record<string, OnboardingAnswerValue> = { ...answers };
    for (const q of activeQuestions) {
      if (
        normalizedAnswers[q.fieldKey] === undefined &&
        q.defaultValue !== undefined
      ) {
        normalizedAnswers[q.fieldKey] = q.defaultValue;
      }
    }

    // 保留進階跑者先前設定的排課條件與配速基準，避免重新調整建檔時遺失
    if (
      selectedPersonaId === 'advanced_runner' &&
      initialProfile.onboardingAnswers?.runner_schedule_prefs
    ) {
      normalizedAnswers.runner_schedule_prefs =
        initialProfile.onboardingAnswers.runner_schedule_prefs;
    }

    // 保留使用者選填的個人身體與作息檔案（全族群共用）
    if (initialProfile.onboardingAnswers?.personal_bio) {
      normalizedAnswers.personal_bio =
        initialProfile.onboardingAnswers.personal_bio;
    }

    // 保留使用者於訓練學院自訂新增／移除的 YouTube 影片設定
    if (initialProfile.onboardingAnswers?.academy_video_prefs) {
      normalizedAnswers.academy_video_prefs =
        initialProfile.onboardingAnswers.academy_video_prefs;
    }

    const baselineWeeklyKm =
      selectedPersonaId === 'advanced_runner'
        ? Number(normalizedAnswers.current_weekly_km ?? 40)
        : undefined;

    const today = new Date().toISOString().slice(0, 10);

    try {
      if (isGuest || !isSupabaseConfigured()) {
        updateClientGuestProfile({
          personaId: selectedPersonaId,
          onboardingCompleted: true,
          onboardingAnswers: normalizedAnswers,
          planStartDate: initialProfile.planStartDate || today,
          baselineWeeklyKm,
        });
      } else {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          throw new Error('登入階段已過期，請重新登入');
        }

        const { error } = await supabase.from('profiles').upsert(
          {
            id: user.id,
            email: user.email,
            full_name:
              initialProfile.fullName ??
              user.user_metadata?.full_name ??
              user.user_metadata?.name ??
              '跑者',
            avatar_url:
              initialProfile.avatarUrl ?? user.user_metadata?.avatar_url ?? null,
            persona_id: selectedPersonaId,
            onboarding_completed: true,
            onboarding_answers: normalizedAnswers,
            plan_start_date: initialProfile.planStartDate || today,
            baseline_weekly_km: baselineWeeklyKm ?? null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );

        if (error) {
          throw new Error(`儲存建檔資料失敗：${error.message}`);
        }
      }

      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : '儲存時發生錯誤，請再試一次'
      );
      setSaving(false);
    }
  };

  // 計算安全摘要資訊
  const runnerStage = String(answers.runner_stage ?? 'pure_beginner');
  const weeklyKm = Number(answers.current_weekly_km ?? 40);
  const maxSafeNextWeekKm = Math.round(weeklyKm * 1.1 * 10) / 10;
  const watchAreas = Array.isArray(
    answers.past_discomfort ?? answers.pain_watch_areas
  )
    ? ((answers.past_discomfort ?? answers.pain_watch_areas) as string[])
    : [];

  return (
    <div className="flex-1 flex flex-col justify-between px-5 py-5">
      {/* Top Progress Bar */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-500">
            步驟 {stepIndex + 1} / {totalSteps}
          </span>
          <span
            className={`font-semibold px-2.5 py-0.5 rounded-full ${
              selectedPersonaId === 'beginner_returner'
                ? 'bg-emerald-50 text-emerald-700'
                : selectedPersonaId === 'yoga_mindful'
                ? 'bg-rose-50 text-rose-700'
                : selectedPersonaId === 'brisk_walking'
                ? 'bg-sky-50 text-sky-700'
                : selectedPersonaId === 'slow_jogging'
                ? 'bg-teal-50 text-teal-700'
                : selectedPersonaId === 'wellness_starter'
                ? 'bg-amber-50 text-amber-800'
                : 'bg-indigo-50 text-indigo-700'
            }`}
          >
            {isPersonaStep ? '選擇運動族群' : persona.shortName}
          </span>
        </div>

        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              selectedPersonaId === 'beginner_returner'
                ? 'bg-emerald-500'
                : selectedPersonaId === 'yoga_mindful'
                ? 'bg-rose-500'
                : selectedPersonaId === 'brisk_walking'
                ? 'bg-sky-500'
                : selectedPersonaId === 'slow_jogging'
                ? 'bg-teal-500'
                : selectedPersonaId === 'wellness_starter'
                ? 'bg-amber-500'
                : 'bg-indigo-600'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Main Step Content */}
      <div className="flex-1 py-6">
        {isPersonaStep && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                先選擇最貼近你的運動模式
              </h2>
              <p className="text-xs leading-relaxed text-slate-500">
                系統會依族群切換專屬介面、監測對應關節部位，並自動啟用專屬安全紅線。
              </p>
            </div>

            <div className="space-y-3 pt-1">
              {PERSONA_LIST.map((item) => {
                const selected = item.id === selectedPersonaId;
                const accent = item.ui.accentColor;
                const cardSelectedClass =
                  accent === 'emerald'
                    ? 'border-emerald-500 bg-emerald-50/40 shadow-sm'
                    : accent === 'rose'
                    ? 'border-rose-500 bg-rose-50/40 shadow-sm'
                    : accent === 'sky'
                    ? 'border-sky-500 bg-sky-50/40 shadow-sm'
                    : accent === 'teal'
                    ? 'border-teal-500 bg-teal-50/40 shadow-sm'
                    : accent === 'amber'
                    ? 'border-amber-500 bg-amber-50/40 shadow-sm'
                    : 'border-indigo-600 bg-indigo-50/40 shadow-sm';
                const badgeClass =
                  accent === 'emerald'
                    ? 'bg-emerald-100 text-emerald-800'
                    : accent === 'rose'
                    ? 'bg-rose-100 text-rose-800'
                    : accent === 'sky'
                    ? 'bg-sky-100 text-sky-800'
                    : accent === 'teal'
                    ? 'bg-teal-100 text-teal-800'
                    : accent === 'amber'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-indigo-100 text-indigo-800';
                const checkBgClass =
                  accent === 'emerald'
                    ? 'bg-emerald-500 border-emerald-500 text-white'
                    : accent === 'rose'
                    ? 'bg-rose-500 border-rose-500 text-white'
                    : accent === 'sky'
                    ? 'bg-sky-500 border-sky-500 text-white'
                    : accent === 'teal'
                    ? 'bg-teal-500 border-teal-500 text-white'
                    : accent === 'amber'
                    ? 'bg-amber-500 border-amber-500 text-white'
                    : 'bg-indigo-600 border-indigo-600 text-white';
                const iconClass =
                  accent === 'emerald'
                    ? 'text-emerald-600'
                    : accent === 'rose'
                    ? 'text-rose-500'
                    : accent === 'sky'
                    ? 'text-sky-600'
                    : accent === 'teal'
                    ? 'text-teal-600'
                    : accent === 'amber'
                    ? 'text-amber-600'
                    : 'text-indigo-600';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPersona(item.id)}
                    className={`w-full text-left rounded-2xl border-2 p-4 transition active:scale-[0.99] ${
                      selected
                        ? cardSelectedClass
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-bold text-slate-900">
                            {item.name}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${badgeClass}`}
                          >
                            {item.badge}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {item.tagline}
                        </p>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                          selected
                            ? checkBgClass
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                      {item.highlights.map((h) => (
                        <div
                          key={h}
                          className="flex items-start gap-2 text-xs text-slate-600"
                        >
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${iconClass}`}
                          />
                          <span>{h}</span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 bg-slate-100/80 rounded-lg px-2.5 py-1">
                      <Watch className="w-3.5 h-3.5" />
                      <span>{item.watchLabel}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {currentQuestion && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                {currentQuestion.title}
              </h2>
              {currentQuestion.subtitle && (
                <p className="text-xs leading-relaxed text-slate-500">
                  {currentQuestion.subtitle}
                </p>
              )}
            </div>

            {currentQuestion.type === 'single_select' && currentQuestion.options && (
              <div className="space-y-2.5">
                {currentQuestion.options.map((opt) => {
                  const selected = answers[currentQuestion.fieldKey] === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        handleSingleSelect(currentQuestion.fieldKey, opt.value)
                      }
                      className={`w-full text-left rounded-2xl border-2 p-4 transition active:scale-[0.99] ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold">{opt.label}</span>
                        <div
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-emerald-400 border-emerald-400 text-slate-950'
                              : 'border-slate-300'
                          }`}
                        >
                          {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      </div>
                      {opt.description && (
                        <p
                          className={`text-xs mt-1 leading-relaxed ${
                            selected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {opt.description}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'multi_select' && currentQuestion.options && (
              <div className="grid grid-cols-1 gap-2">
                {currentQuestion.options.map((opt) => {
                  const currentList = Array.isArray(answers[currentQuestion.fieldKey])
                    ? (answers[currentQuestion.fieldKey] as string[])
                    : [];
                  const selected = currentList.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        handleMultiSelect(currentQuestion.fieldKey, opt.value)
                      }
                      className={`w-full text-left rounded-2xl border-2 px-4 py-3 transition active:scale-[0.99] ${
                        selected
                          ? 'border-slate-900 bg-slate-50'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {opt.label}
                          </p>
                          {opt.description && (
                            <p className="text-xs text-slate-500 mt-0.5">
                              {opt.description}
                            </p>
                          )}
                        </div>
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'slider' && (
              <div className="rounded-3xl bg-slate-50 border border-slate-200/80 p-6 space-y-6">
                <div className="text-center">
                  <span className="text-4xl font-extrabold tracking-tight text-slate-900">
                    {Number(
                      getCurrentAnswer(currentQuestion) ??
                        currentQuestion.defaultValue ??
                        currentQuestion.min ??
                        0
                    )}
                  </span>
                  {currentQuestion.unit && (
                    <span className="ml-1.5 text-sm font-semibold text-slate-500">
                      {currentQuestion.unit}
                    </span>
                  )}
                </div>

                <input
                  type="range"
                  className="w-full runsense-slider"
                  min={currentQuestion.min ?? 0}
                  max={currentQuestion.max ?? 100}
                  step={currentQuestion.step ?? 1}
                  value={Number(
                    getCurrentAnswer(currentQuestion) ??
                      currentQuestion.defaultValue ??
                      currentQuestion.min ??
                      0
                  )}
                  onChange={(e) =>
                    handleSliderChange(
                      currentQuestion.fieldKey,
                      Number(e.target.value)
                    )
                  }
                />

                <div className="flex justify-between text-xs font-medium text-slate-400">
                  <span>
                    {currentQuestion.min} {currentQuestion.unit}
                  </span>
                  <span>
                    {currentQuestion.max} {currentQuestion.unit}
                  </span>
                </div>

                {selectedPersonaId === 'advanced_runner' &&
                  currentQuestion.fieldKey === 'current_weekly_km' && (
                    <div className="rounded-2xl bg-indigo-50 border border-indigo-200/80 p-3.5 text-xs text-indigo-900">
                      依 <strong>10% 安全紅線</strong>，你下週跑量上限將鎖定在{' '}
                      <strong className="text-indigo-700">
                        {Math.round(
                          Number(
                            getCurrentAnswer(currentQuestion) ??
                              currentQuestion.defaultValue ??
                              40
                          ) *
                            1.1 *
                            10
                        ) / 10}{' '}
                        km
                      </strong>
                      ，避免過度堆量引發疲勞性傷害。
                    </div>
                  )}
              </div>
            )}
          </div>
        )}

        {isSummaryStep && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800">
                <Sparkles className="w-3.5 h-3.5" />
                <span>個人安全護欄已就緒</span>
              </div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 pt-1">
                你的「{persona.name}」安全紅線設定
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                以下規則將由系統安全紅線強制執行，每次 AI 課表建議都絕不違背這些底線。
              </p>
            </div>

            <div className="rounded-2xl bg-slate-900 text-white p-5 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>已啟用的不可妥協安全紅線</span>
              </div>

              {selectedPersonaId === 'beginner_returner' ? (
                <ul className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
                  {runnerStage === 'pure_beginner' ? (
                    <li className="flex items-start gap-2">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span>
                        <strong className="text-white">前 2 週強制跑走交替</strong>
                        ：循序建立肌腱與關節承受力，不安排連續長跑或速度課表。
                      </span>
                    </li>
                  ) : (
                    <li className="flex items-start gap-2">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span>
                        <strong className="text-white">前 4 週禁止間歇跑</strong>
                        ：幫回鍋跑者先重建有氧與下肢穩定度，避開最常見的回鍋拉傷期。
                      </span>
                    </li>
                  )}
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">無錶極簡紀錄模式</strong>
                      ：隱藏專業心肺術語，只需回報「運動時間 + RPE (1-10)」。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">局部不適優先保護</strong>
                      ：任一部位痠痛達 ≥ 4 分時，系統直接切換為休跑或舒緩伸展。
                    </span>
                  </li>
                </ul>
              ) : selectedPersonaId === 'yoga_mindful' ? (
                <ul className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="text-rose-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        手腕／下背／肩頸 ≥ 4 分自動保護
                      </strong>
                      ：一旦關節出現明確壓迫不適，系統強制封鎖流瑜珈與高負重撐體，切換為修復／陰瑜珈。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-rose-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        高壓 × 缺眠自動切換修復呼吸
                      </strong>
                      ：生活壓力高且睡不好時，不勉強流汗，改以副交感神經舒緩伸展為主。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-rose-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">零跑步術語・每週節奏陪伴</strong>
                      ：完全隱藏配速與里程，依你設定的每週 {String(answers.weekly_days ?? '2')} 天練習節奏規劃 7 天身心課表。
                    </span>
                  </li>
                </ul>
              ) : selectedPersonaId === 'wellness_starter' ? (
                <ul className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="text-amber-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        從「超慢跑」或「健走」無痛起步
                      </strong>
                      ：前 2 週單次上限 ≤ 20 分鐘，不強迫速度，保護膝蓋與足底。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        累積 6 次無痛練習即可一鍵升級
                      </strong>
                      ：達標後系統會推薦升級為「超慢跑族」或「健走族」，所有歷史紀錄完整保留！
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">內建 180 節拍器與選填步數</strong>
                      ：免下載其他工具，打開手機就能安心開始。
                    </span>
                  </li>
                </ul>
              ) : selectedPersonaId === 'brisk_walking' ? (
                <ul className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="text-sky-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">零騰空低衝擊保護</strong>
                      ：新手前 2 週單次 ≤ 40 分鐘並避開硬走爬坡，預防足底筋膜炎。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-sky-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">足底／膝蓋 ≥ 4 分強制休養</strong>
                      ：局部不適優先於步數目標，保護關節走得長久。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-sky-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">支援時間 + 輕鬆度 + 選填步數</strong>
                      ：零跑步術語，輕鬆追蹤每週健走天數與累積步數。
                    </span>
                  </li>
                </ul>
              ) : selectedPersonaId === 'slow_jogging' ? (
                <ul className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="text-teal-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        內建 180 BPM 節拍器・前 2 週單次 ≤ 30 分鐘
                      </strong>
                      ：避免看劇不知不覺跑太久，讓小腿與足底循序適應。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-teal-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">「不喘紅線」把關</strong>
                      ：若前次體感 RPE ≥ 7，系統自動提醒放慢回微笑步速或切回踏步交替。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-teal-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        足底／阿基里斯腱／小腿 ≥ 4 分強制護足休養
                      </strong>
                      ：針對超慢跑高風險部位即時保護與伸展提醒。
                    </span>
                  </li>
                </ul>
              ) : (
                <ul className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        週跑量增幅上限 ≤ 10%（下週上限 {maxSafeNextWeekKm} km）
                      </strong>
                      ：以基準週跑量 {weeklyKm} km 動態鎖定安全增量帶。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">
                        局部痠痛 ≥ 4 分強制降階課表
                      </strong>
                      ：即使 Garmin / COROS 的 HRV 狀態極佳，系統依然強制將明日強度課表降為輕鬆跑或休跑。
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-400 font-bold">•</span>
                    <span>
                      <strong className="text-white">穿戴數據與檔案匯入已就緒</strong>
                      ：儀表板將開啟配速、心率、HRV、週跑量與每日 10 秒體感回報區。
                    </span>
                  </li>
                </ul>
              )}
            </div>

            {watchAreas.length > 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200/80 p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  <span>重點關注部位</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {watchAreas.map((part) => (
                    <span
                      key={part}
                      className="rounded-full bg-white border border-amber-200 px-2.5 py-1 text-xs font-medium text-amber-900"
                    >
                      {getBodyPartLabel(part)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {saveError && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-700"
              >
                {saveError}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Sticky Action Buttons */}
      <div className="flex items-center gap-2.5 pt-4 border-t border-slate-100">
        {stepIndex === 0 && initialProfile.onboardingCompleted && (
          <button
            type="button"
            onClick={() => {
              setCancelling(true);
              router.push('/dashboard');
            }}
            disabled={saving || cancelling}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.99] disabled:opacity-70 transition px-4 py-3.5 text-sm font-semibold text-slate-700"
          >
            {cancelling && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{cancelling ? '返回中...' : '取消返回'}</span>
          </button>
        )}

        {stepIndex > 0 && (
          <button
            type="button"
            onClick={handleBack}
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.99] transition px-4 py-3.5 text-sm font-semibold text-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>上一步</span>
          </button>
        )}

        {!isSummaryStep ? (
          <button
            type="button"
            onClick={handleNext}
            disabled={!canGoNext()}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 active:scale-[0.99] transition px-5 py-3.5 text-sm font-semibold text-white"
          >
            <span>下一步</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCompleteOnboarding}
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 active:scale-[0.99] transition px-5 py-3.5 text-sm font-semibold text-white shadow-sm"
          >
            <span>{saving ? '正在建立你的專屬空間...' : '完成建檔，進入儀表板'}</span>
            {!saving && <ArrowRight className="w-4 h-4" />}
          </button>
        )}
      </div>
    </div>
  );
}
