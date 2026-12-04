'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  HeartPulse,
  Loader2,
  Lock,
  UserRound,
} from 'lucide-react';
import { getPersonaConfig } from '@/config/personas';
import {
  GENDER_OPTIONS,
  LIFESTYLE_OPTIONS,
  WORKOUT_TIME_OPTIONS,
  computePersonalBioMetrics,
  getGenderLabel,
  getLifestyleLabel,
  getWorkoutTimeLabel,
  hasAnyPersonalBio,
  readPersonalBio,
  sanitizePersonalBio,
} from '@/lib/profile/bio';
import type {
  GenderOption,
  LifestylePattern,
  PersonalBioProfile,
  PreferredWorkoutTime,
  UserProfile,
} from '@/types';

interface PersonalBioCardProps {
  profile: UserProfile;
  defaultOpen?: boolean;
  onSaveBio: (bio: PersonalBioProfile) => Promise<void>;
}

export function PersonalBioCard({
  profile,
  defaultOpen = false,
  onSaveBio,
}: PersonalBioCardProps) {
  const persona = getPersonaConfig(profile.personaId);
  const savedBio = useMemo(() => readPersonalBio(profile), [profile]);

  const [open, setOpen] = useState(defaultOpen);
  const [ageInput, setAgeInput] = useState(savedBio.age ? String(savedBio.age) : '');
  const [heightInput, setHeightInput] = useState(
    savedBio.heightCm ? String(savedBio.heightCm) : ''
  );
  const [weightInput, setWeightInput] = useState(
    savedBio.weightKg ? String(savedBio.weightKg) : ''
  );
  const [gender, setGender] = useState<GenderOption | null>(
    savedBio.gender ?? null
  );
  const [lifestyle, setLifestyle] = useState<LifestylePattern | null>(
    savedBio.lifestyle ?? null
  );
  const [preferredWorkoutTime, setPreferredWorkoutTime] =
    useState<PreferredWorkoutTime | null>(
      savedBio.preferredWorkoutTime ?? null
    );

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultOpen) {
      setOpen(true);
    }
  }, [defaultOpen]);

  useEffect(() => {
    setAgeInput(savedBio.age ? String(savedBio.age) : '');
    setHeightInput(savedBio.heightCm ? String(savedBio.heightCm) : '');
    setWeightInput(savedBio.weightKg ? String(savedBio.weightKg) : '');
    setGender(savedBio.gender ?? null);
    setLifestyle(savedBio.lifestyle ?? null);
    setPreferredWorkoutTime(savedBio.preferredWorkoutTime ?? null);
  }, [savedBio]);

  const draftBio = useMemo(
    () =>
      sanitizePersonalBio({
        age: ageInput.trim() ? Number(ageInput) : null,
        heightCm: heightInput.trim() ? Number(heightInput) : null,
        weightKg: weightInput.trim() ? Number(weightInput) : null,
        gender,
        lifestyle,
        preferredWorkoutTime,
      }),
    [ageInput, heightInput, weightInput, gender, lifestyle, preferredWorkoutTime]
  );

  const metrics = useMemo(() => computePersonalBioMetrics(draftBio), [draftBio]);
  const savedMetrics = useMemo(
    () => computePersonalBioMetrics(savedBio),
    [savedBio]
  );

  const summaryItems: string[] = [];
  if (savedBio.age) summaryItems.push(`${savedBio.age} 歲`);
  if (savedBio.gender && savedBio.gender !== 'unspecified') {
    summaryItems.push(getGenderLabel(savedBio.gender));
  }
  if (savedBio.heightCm) summaryItems.push(`${savedBio.heightCm} cm`);
  if (savedBio.weightKg) summaryItems.push(`${savedBio.weightKg} kg`);
  if (savedBio.lifestyle) summaryItems.push(getLifestyleLabel(savedBio.lifestyle));
  if (savedBio.preferredWorkoutTime) {
    summaryItems.push(getWorkoutTimeLabel(savedBio.preferredWorkoutTime));
  }

  const handleSave = async () => {
    setSaveError(null);
    setSaveMessage(null);

    if (ageInput.trim() && !draftBio.age) {
      setSaveError('年齡請輸入 12–99 之間的合理數字');
      return;
    }
    if (heightInput.trim() && !draftBio.heightCm) {
      setSaveError('身高請輸入 100–230 cm 之間的數字');
      return;
    }
    if (weightInput.trim() && !draftBio.weightKg) {
      setSaveError('體重請輸入 30–200 kg 之間的數字');
      return;
    }

    setSaving(true);
    try {
      await onSaveBio(draftBio);
      setSaveMessage('已儲存！下次產生 AI 復盤將自動套用專屬補水與恢復建議');
      setTimeout(() => {
        setOpen(false);
        setSaveMessage(null);
      }, 1100);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '儲存失敗，請稍後再試');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setAgeInput('');
    setHeightInput('');
    setWeightInput('');
    setGender(null);
    setLifestyle(null);
    setPreferredWorkoutTime(null);
    setSaveError(null);
    setSaving(true);
    try {
      await onSaveBio({});
      setSaveMessage('已清空個人身體與作息資料');
      setTimeout(() => setSaveMessage(null), 1200);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '清空失敗，請稍後再試');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full p-4 flex items-start justify-between gap-2 text-left hover:bg-slate-50/70 transition"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <UserRound className="w-4 h-4 text-indigo-600 shrink-0" />
            <p className="text-sm font-bold text-slate-900">
              個人身體與作息檔案（選填）
            </p>
          </div>
          {hasAnyPersonalBio(savedBio) ? (
            <div className="space-y-1">
              <p className="text-xs text-slate-700 leading-relaxed">
                {summaryItems.join(' · ')}
              </p>
              {savedMetrics.dailyWaterMinMl && savedMetrics.dailyWaterMaxMl && (
                <p className="text-xs font-semibold text-sky-700">
                  建議日飲水 {savedMetrics.dailyWaterMinMl.toLocaleString()}–
                  {savedMetrics.dailyWaterMaxMl.toLocaleString()} ml
                  {!persona.ui.hideTechnicalJargon && savedMetrics.estimatedMaxHr
                    ? ` · 預估最大心率 ${savedMetrics.estimatedMaxHr} bpm`
                    : ''}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 leading-relaxed">
              補充年齡、身高體重與作息，讓 AI 精準估算飲水量、蛋白質與伸展建議
            </p>
          )}
        </div>

        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 shrink-0">
          <span>{open ? '收合' : hasAnyPersonalBio(savedBio) ? '編輯' : '填寫'}</span>
          {open ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-100 p-4 space-y-4 bg-slate-50/40">
          {/* 數字基本資料（全選填） */}
          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700 block">
                年齡（歲）
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={12}
                max={99}
                placeholder="例如 42"
                value={ageInput}
                onChange={(e) => setAgeInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700 block">
                身高 (cm)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={100}
                max={230}
                step={0.5}
                placeholder="例如 172"
                value={heightInput}
                onChange={(e) => setHeightInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700 block">
                體重 (kg)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={30}
                max={200}
                step={0.5}
                placeholder="例如 68"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400"
              />
            </label>
          </div>

          {/* 性別（選填） */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">性別（選填）</p>
            <div className="grid grid-cols-3 gap-1.5">
              {GENDER_OPTIONS.map((opt) => {
                const active = gender === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setGender(active ? null : opt.value)}
                    className={`rounded-xl py-2 text-xs font-bold border transition ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 日常生活作息型態 */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">
              日常生活作息型態（選填）
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {LIFESTYLE_OPTIONS.map((opt) => {
                const active = lifestyle === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLifestyle(active ? null : opt.value)}
                    className={`rounded-xl px-3 py-2 text-left border transition ${
                      active
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                        : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 習慣運動時段 */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">
              平常最常運動的時段（選填）
            </p>
            <div className="flex flex-wrap gap-1.5">
              {WORKOUT_TIME_OPTIONS.map((opt) => {
                const active = preferredWorkoutTime === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setPreferredWorkoutTime(active ? null : opt.value)
                    }
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 即時計算預覽 */}
          {(metrics.dailyWaterMinMl || metrics.estimatedMaxHr) && (
            <div className="rounded-xl bg-sky-50/80 border border-sky-200/80 p-3 space-y-1.5 text-xs text-sky-950">
              <p className="font-bold">AI 教練將自動套用的參考基準：</p>
              {metrics.dailyWaterMinMl && metrics.dailyWaterMaxMl && (
                <div className="flex items-center gap-1.5">
                  <Droplets className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>
                    每日建議飲水：
                    <strong>
                      {metrics.dailyWaterMinMl.toLocaleString()}–
                      {metrics.dailyWaterMaxMl.toLocaleString()} ml
                    </strong>
                    （蛋白質約 {metrics.dailyProteinMinG}–
                    {metrics.dailyProteinMaxG} g／日）
                  </span>
                </div>
              )}
              {!persona.ui.hideTechnicalJargon && metrics.estimatedMaxHr && (
                <div className="flex items-center gap-1.5">
                  <HeartPulse className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>
                    推估最大心率：<strong>{metrics.estimatedMaxHr} bpm</strong>
                    （Tanaka 公式參考）
                  </span>
                </div>
              )}
            </div>
          )}

          {/* 隱私提醒 */}
          <div className="flex items-start gap-1.5 text-xs text-slate-500 leading-relaxed">
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              以上欄位皆為選填，僅用於您的個人化 AI 復盤與飲食補水計算，不會公開分享，隨時可修改或清空。
            </span>
          </div>

          {saveError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
              {saveError}
            </div>
          )}

          {saveMessage && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{saveMessage}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white py-3 text-xs font-bold transition disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>儲存中...</span>
                </>
              ) : (
                <span>儲存個人檔案</span>
              )}
            </button>

            {hasAnyPersonalBio(savedBio) && (
              <button
                type="button"
                disabled={saving}
                onClick={handleClear}
                className="rounded-2xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 px-3.5 py-3 text-xs font-semibold text-slate-600 transition"
              >
                清空
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
