'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Footprints,
  Gauge,
  HeartPulse,
  Loader2,
  Lock,
  PlusCircle,
  Route,
  Upload,
  X,
} from 'lucide-react';
import { getPersonaConfig } from '@/config/personas';
import { addGuestWorkout, getTodayDateString } from '@/lib/guest-data';
import { compressRaceImage } from '@/lib/races/image-compress';
import {
  calculateCurrentWeekStats,
  formatPace,
  getIntensityLabel,
  getWeeksSinceStart,
} from '@/lib/rules-engine/red-lines';
import type {
  RaceMediaItem,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

interface WorkoutLogFormProps {
  profile: UserProfile;
  isGuest: boolean;
  recentWorkouts: WorkoutLog[];
  onWorkoutAdded: (workout: WorkoutLog, updatedList?: WorkoutLog[]) => void;
}

const RPE_GUIDE: { range: [number, number]; label: string; color: string }[] = [
  { range: [1, 3], label: '非常輕鬆・可以邊跑邊暢聊', color: 'text-emerald-700' },
  { range: [4, 5], label: '舒服有氧・微喘但能說完整句子', color: 'text-teal-700' },
  { range: [6, 7], label: '中等偏喘・只能講短句', color: 'text-amber-700' },
  { range: [8, 9], label: '非常吃力・接近極限負荷', color: 'text-orange-700' },
  { range: [10, 10], label: '全力衝刺・完全無法說話', color: 'text-rose-700' },
];

const RPE_GUIDE_YOGA: { range: [number, number]; label: string; color: string }[] = [
  { range: [1, 3], label: '溫和舒展・深沉呼吸非常放鬆', color: 'text-emerald-700' },
  { range: [4, 5], label: '微熱開展・肌肉有伸展與啟動感', color: 'text-teal-700' },
  { range: [6, 7], label: '核心有感・微微流汗但呼吸仍穩', color: 'text-amber-700' },
  { range: [8, 9], label: '高強度肌力・撐體與停留相當吃力', color: 'text-orange-700' },
  { range: [10, 10], label: '極限緊繃・建議下次放緩節奏', color: 'text-rose-700' },
];

function getRpeDescription(rpe: number, isYoga: boolean) {
  const guide = isYoga ? RPE_GUIDE_YOGA : RPE_GUIDE;
  return guide.find((g) => rpe >= g.range[0] && rpe <= g.range[1]) ?? guide[1];
}

export function WorkoutLogForm({
  profile,
  isGuest,
  recentWorkouts,
  onWorkoutAdded,
}: WorkoutLogFormProps) {
  const persona = getPersonaConfig(profile.personaId);
  const hideJargon = persona.ui.hideTechnicalJargon;
  const isYoga = profile.personaId === 'yoga_mindful';
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';
  const isStarter = profile.personaId === 'wellness_starter';
  const showStepsField = isWalking || isStarter;

  const runnerStage = String(
    profile.onboardingAnswers.runner_stage ?? 'pure_beginner'
  );
  const currentWeek = getWeeksSinceStart(profile.planStartDate);

  const isPureBeginnerLocked =
    profile.personaId === 'beginner_returner' &&
    runnerStage === 'pure_beginner' &&
    currentWeek <= (persona.safetyRedLines.pureBeginnerRunWalkOnlyWeeks ?? 2);

  const isReturnerIntervalLocked =
    profile.personaId === 'beginner_returner' &&
    runnerStage === 'returner' &&
    currentWeek <= (persona.safetyRedLines.returnerNoIntervalsWeeks ?? 4);

  const isWalkNewbiePowerLocked =
    isWalking &&
    String(profile.onboardingAnswers.walk_stage ?? 'new_walker') ===
      'new_walker' &&
    currentWeek <= (persona.safetyRedLines.initialProtectionWeeks ?? 2);

  const defaultIntensity: WorkoutIntensity = isYoga
    ? ((String(
        profile.onboardingAnswers.preferred_yoga_style ?? 'yoga_hatha'
      ) || 'yoga_hatha') as WorkoutIntensity)
    : isWalking
    ? 'walk_brisk'
    : isSlowJog
    ? 'slow_jog'
    : isStarter
    ? String(profile.onboardingAnswers.starter_preference ?? '') ===
      'indoor_tv'
      ? 'slow_jog_interval'
      : 'walk_brisk'
    : profile.personaId === 'beginner_returner'
    ? isPureBeginnerLocked
      ? 'run_walk'
      : 'easy'
    : 'easy';

  const [workoutDate, setWorkoutDate] = useState<string>(getTodayDateString());
  const [intensity, setIntensity] = useState<WorkoutIntensity>(defaultIntensity);
  const [durationMinutes, setDurationMinutes] = useState<number>(
    Number(
      profile.onboardingAnswers.comfort_duration ??
        (isYoga ? 60 : isWalking ? 35 : isSlowJog ? 20 : isStarter ? 15 : 25)
    )
  );
  const [rpe, setRpe] = useState<number>(4);
  const [stepsInput, setStepsInput] = useState<string>('');
  const [distanceInput, setDistanceInput] = useState<string>('6');
  const [avgHrInput, setAvgHrInput] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const parsedDistanceKm =
    !hideJargon &&
    distanceInput.trim() !== '' &&
    !Number.isNaN(Number(distanceInput))
      ? Number(distanceInput)
      : null;

  const computedPaceSec = useMemo(() => {
    if (!parsedDistanceKm || parsedDistanceKm <= 0 || durationMinutes <= 0) {
      return null;
    }
    return Math.round((durationMinutes * 60) / parsedDistanceKm);
  }, [parsedDistanceKm, durationMinutes]);

  // 進階跑者週跑量 +10% 預警試算
  const weekStats = useMemo(
    () => calculateCurrentWeekStats(recentWorkouts),
    [recentWorkouts]
  );
  const baselineKm =
    profile.baselineWeeklyKm ??
    Number(profile.onboardingAnswers.current_weekly_km ?? 40);
  const maxSafeWeeklyKm = Math.round(baselineKm * 1.1 * 10) / 10;
  const projectedWeeklyKm =
    Math.round((weekStats.weeklyDistanceKm + (parsedDistanceKm ?? 0)) * 10) / 10;
  const exceedsTenPercent =
    !hideJargon &&
    parsedDistanceKm !== null &&
    projectedWeeklyKm > maxSafeWeeklyKm;

  const intensityChoices: {
    value: WorkoutIntensity;
    locked?: boolean;
    lockHint?: string;
  }[] = isYoga
    ? [
        { value: 'yoga_restorative' },
        { value: 'yoga_hatha' },
        { value: 'yoga_flow' },
        { value: 'rest' },
      ]
    : isWalking
    ? [
        { value: 'walk_easy' },
        { value: 'walk_brisk' },
        {
          value: 'walk_power',
          locked: isWalkNewbiePowerLocked,
          lockHint: '前 2 週先以平地健走為主',
        },
        { value: 'rest' },
      ]
    : isSlowJog
    ? [
        { value: 'slow_jog_interval' },
        { value: 'slow_jog' },
        { value: 'walk_easy' },
        { value: 'rest' },
      ]
    : isStarter
    ? [
        { value: 'walk_brisk' },
        { value: 'slow_jog_interval' },
        { value: 'walk_easy' },
        { value: 'rest' },
      ]
    : hideJargon
    ? [
        { value: 'run_walk' },
        {
          value: 'easy',
          locked: isPureBeginnerLocked,
          lockHint: '前 2 週建議跑走交替',
        },
        {
          value: 'interval',
          locked: isPureBeginnerLocked || isReturnerIntervalLocked,
          lockHint: isPureBeginnerLocked
            ? '純新手前 2 週鎖定'
            : '回鍋族前 4 週禁間歇',
        },
        { value: 'rest' },
      ]
    : [
        { value: 'easy' },
        { value: 'steady' },
        { value: 'tempo' },
        { value: 'interval' },
        { value: 'long_run' },
        { value: 'rest' },
      ];

  const rpeInfo = getRpeDescription(rpe, isYoga);
  const MAX_WORKOUT_PHOTOS = 10;
  const [photos, setPhotos] = useState<RaceMediaItem[]>([]);
  const [sharedPhotoPaths, setSharedPhotoPaths] = useState<string[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const togglePendingPhotoShare = (path: string) => {
    setSharedPhotoPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleUploadWorkoutPhotos = async (files: File[]) => {
    if (isGuest || uploadingPhotos || files.length === 0) return;
    const remaining = MAX_WORKOUT_PHOTOS - photos.length;
    if (remaining <= 0) {
      setError(`單日運動紀錄最多可上傳 ${MAX_WORKOUT_PHOTOS} 張照片`);
      return;
    }

    const batch = files.slice(0, remaining);
    setUploadingPhotos(true);
    setError(null);
    setPhotoNote(null);

    let okCount = 0;
    let lastStorage = 'supabase';
    let lastErr = '';

    try {
      for (let i = 0; i < batch.length; i += 1) {
        if (batch.length > 1) {
          setPhotoNote(`正在壓縮並上傳第 ${i + 1} / ${batch.length} 張照片...`);
        }
        try {
          const compressed = await compressRaceImage(batch[i], {
            maxDimension: 1920,
            quality: 0.86,
          });
          const formData = new FormData();
          formData.append('file', compressed.file);
          formData.append('kind', 'workout');

          const res = await fetch('/api/races/media', {
            method: 'POST',
            body: formData,
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || '照片上傳失敗');
          }
          lastStorage = typeof data.storage === 'string' ? data.storage : 'supabase';
          okCount += 1;
          setPhotos((prev) =>
            [...prev, { path: data.path, signedUrl: data.signedUrl }].slice(
              0,
              MAX_WORKOUT_PHOTOS
            )
          );
        } catch (err) {
          lastErr = err instanceof Error ? err.message : '照片上傳失敗';
        }
      }

      if (okCount > 0) {
        const storageLabel =
          lastStorage === 'google_drive'
            ? '（已存至 Google Drive）'
            : '（已存至系統空間）';
        setPhotoNote(`已上傳 ${okCount} 張今日運動照片${storageLabel}，分享社群時 AI 會同步參考！`);
      }
      if (lastErr) setError(lastErr);
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleRemovePendingPhoto = (idx: number) => {
    const target = photos[idx];
    if (!target) return;
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
    setSharedPhotoPaths((prev) => prev.filter((p) => p !== target.path));
    void fetch(`/api/races/media?path=${encodeURIComponent(target.path)}`, {
      method: 'DELETE',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    const parsedHr =
      !hideJargon &&
      avgHrInput.trim() !== '' &&
      !Number.isNaN(Number(avgHrInput))
        ? Number(avgHrInput)
        : null;

    const parsedSteps =
      showStepsField &&
      stepsInput.trim() !== '' &&
      !Number.isNaN(Number(stepsInput))
        ? Math.max(0, Math.round(Number(stepsInput)))
        : null;

    const newWorkout: WorkoutLog = {
      id: `guest-workout-${Date.now()}`,
      userId: profile.id,
      workoutDate,
      intensity,
      durationMinutes: intensity === 'rest' ? 0 : durationMinutes,
      rpe: intensity === 'rest' ? 1 : rpe,
      steps: intensity === 'rest' ? null : parsedSteps,
      distanceKm: intensity === 'rest' ? 0 : parsedDistanceKm,
      avgPaceSecPerKm: intensity === 'rest' ? null : computedPaceSec,
      avgHeartRate: intensity === 'rest' ? null : parsedHr,
      notes: notes.trim() || undefined,
    };

    try {
      if (isGuest) {
        const updatedList = addGuestWorkout(newWorkout);
        onWorkoutAdded(newWorkout, updatedList);
      } else {
        const res = await fetch('/api/workouts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workoutDate: newWorkout.workoutDate,
            intensity: newWorkout.intensity,
            durationMinutes: newWorkout.durationMinutes,
            rpe: newWorkout.rpe,
            steps: newWorkout.steps,
            distanceKm: newWorkout.distanceKm,
            avgPaceSecPerKm: newWorkout.avgPaceSecPerKm,
            avgHeartRate: newWorkout.avgHeartRate,
            notes: newWorkout.notes,
            photoPaths: photos.map((p) => p.path),
            sharedPhotoPaths,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || '新增訓練紀錄失敗');
        }
        onWorkoutAdded(data.workout as WorkoutLog);
      }

      setNotes('');
      setStepsInput('');
      setPhotos([]);
      setSharedPhotoPaths([]);
      setPhotoNote(null);
      setSuccessMsg('已成功紀錄本次運動，儀表板與安全紅線已同步更新！');
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存時發生錯誤');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-3xl bg-white border border-slate-200 p-4 space-y-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PlusCircle className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-900">
            {isYoga
              ? '紀錄今日瑜珈練習'
              : isWalking
              ? '紀錄今日健走'
              : isSlowJog
              ? '紀錄今日超慢跑'
              : isStarter
              ? '紀錄今日運動（累積升級次數）'
              : hideJargon
              ? '紀錄今日運動（免手錶）'
              : '新增跑步訓練紀錄'}
          </h3>
        </div>
        <input
          type="date"
          value={workoutDate}
          onChange={(e) => setWorkoutDate(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700"
        />
      </div>

      {/* Intensity Selection */}
      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-slate-700">運動類型</span>
        <div className="grid grid-cols-2 gap-2">
          {intensityChoices.map((choice) => {
            const active = intensity === choice.value;
            return (
              <button
                key={choice.value}
                type="button"
                disabled={choice.locked}
                onClick={() => setIntensity(choice.value)}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  choice.locked
                    ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                    : active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold">
                    {getIntensityLabel(choice.value, hideJargon)}
                  </span>
                  {choice.locked && <Lock className="w-3 h-3 shrink-0" />}
                </div>
                {choice.locked && choice.lockHint && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    {choice.lockHint}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {intensity !== 'rest' && (
        <>
          {/* Duration (Minutes) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                運動時間
              </span>
              <span className="text-sm font-extrabold text-slate-900">
                {durationMinutes} 分鐘
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(isYoga ? [15, 30, 45, 60, 75, 90] : [15, 20, 25, 30, 45, 60]).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDurationMinutes(mins)}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition ${
                    durationMinutes === mins
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {mins} 分
                </button>
              ))}
            </div>

            <input
              type="range"
              className="w-full runsense-slider"
              min={5}
              max={150}
              step={5}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            />
          </div>

          {/* RPE (1-10) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {isYoga
                  ? '身體伸展與吃力程度 (RPE 1–10)'
                  : hideJargon
                  ? '喘與累的程度 (RPE 1–10)'
                  : '自覺強度 RPE (1–10)'}
              </span>
              <span className="text-sm font-extrabold text-slate-900">
                {rpe} / 10
              </span>
            </div>

            <input
              type="range"
              className="w-full runsense-slider"
              min={1}
              max={10}
              step={1}
              value={rpe}
              onChange={(e) => setRpe(Number(e.target.value))}
            />

            <p className={`text-xs font-medium ${rpeInfo.color}`}>
              {rpeInfo.label}
            </p>
            {(isSlowJog || isStarter) && rpe >= 7 && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                小提醒：體感達 {rpe}/10 代表今天有點偏喘，下次放慢到「能輕鬆聊天」(3–5 分) 效果更好也不易受傷！
              </p>
            )}
          </div>

          {/* Walking & Starter Optional Steps Field */}
          {showStepsField && (
            <label className="block space-y-1.5 rounded-2xl bg-sky-50/70 border border-sky-200/80 p-3.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-950">
                <Footprints className="w-4 h-4 text-sky-600" />
                本次或今日步數（選填）
              </span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                max="100000"
                step="100"
                value={stepsInput}
                onChange={(e) => setStepsInput(e.target.value)}
                placeholder="例：4500（手機健康 App 可查看，沒看也可留空）"
                className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </label>
          )}

          {/* Advanced Runner Only: Distance, Auto-Pace & Avg HR */}
          {!hideJargon && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                    <Route className="w-3 h-3" />
                    距離 (km)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={distanceInput}
                    onChange={(e) => setDistanceInput(e.target.value)}
                    placeholder="例：8.5"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                    <HeartPulse className="w-3 h-3" />
                    平均心率 (bpm)
                  </span>
                  <input
                    type="number"
                    min="60"
                    max="220"
                    value={avgHrInput}
                    onChange={(e) => setAvgHrInput(e.target.value)}
                    placeholder="選填 例：148"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between text-xs bg-white rounded-xl border border-slate-200/80 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <Gauge className="w-3.5 h-3.5 text-indigo-500" />
                  估算平均配速
                </span>
                <span className="font-bold text-slate-900">
                  {formatPace(computedPaceSec)}
                </span>
              </div>

              {exceedsTenPercent && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    加上本次後本週跑量將達{' '}
                    <strong>{projectedWeeklyKm} km</strong>，超過 +10% 安全上限（
                    {maxSafeWeeklyKm} km），儲存後規則引擎將自動啟動防爆量休跑保護。
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Notes */}
      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={
          hideJargon
            ? '紀錄一下今天的心得（選填）'
            : '跑感、鞋款或路況備註（選填）'
        }
        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
      />

      {/* Daily Workout Photos (up to 10, saved to 3TB Google Drive) */}
      {!isGuest && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Camera className="w-4 h-4 text-emerald-600" />
              <span>今日運動照片（{photos.length} / {MAX_WORKOUT_PHOTOS} 張）</span>
            </span>
            {photos.length < MAX_WORKOUT_PHOTOS && (
              <button
                type="button"
                disabled={uploadingPhotos || saving}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 disabled:opacity-60"
              >
                {uploadingPhotos ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>新增照片（可多選）</span>
              </button>
            )}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (list.length > 0) void handleUploadWorkoutPhotos(list);
              }}
            />
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            照片預設僅自己可見，點每張照片下方標籤可個別切換「分享給運動夥伴」；生成社群貼文時 AI 也會同步參考！
          </p>

          {photos.length > 0 && (
            <div className="space-y-2">
              {photos.length >= 2 && (
                <div className="flex items-center justify-end gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSharedPhotoPaths(photos.map((p) => p.path))}
                    className="font-bold text-emerald-700 hover:underline"
                  >
                    全部設為分享
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setSharedPhotoPaths([])}
                    className="font-semibold text-slate-600 hover:underline"
                  >
                    全部僅自己
                  </button>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo, idx) => {
                  const isShared = sharedPhotoPaths.includes(photo.path);
                  return (
                    <div
                      key={photo.path}
                      className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-white"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.signedUrl}
                        alt={`今日運動照片 ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemovePendingPhoto(idx)}
                        className="absolute top-1 right-1 rounded-full bg-slate-900/75 text-white p-0.5"
                        aria-label="移除照片"
                      >
                        <X className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePendingPhotoShare(photo.path)}
                        className={`absolute bottom-0 inset-x-0 py-1 text-[11px] font-bold text-center transition ${
                          isShared
                            ? 'bg-emerald-600/95 text-white'
                            : 'bg-slate-900/75 text-slate-100'
                        }`}
                      >
                        {isShared ? '👥 分享夥伴' : '🔒 僅自己'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {photoNote && (
            <p className="text-xs font-semibold text-emerald-700">{photoNote}</p>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="w-full rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 active:scale-[0.99] transition py-3.5 text-sm font-bold text-white"
      >
        {saving ? '儲存紀錄中...' : '儲存這次運動紀錄'}
      </button>
    </form>
  );
}
