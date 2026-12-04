'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Gauge,
  Loader2,
  SlidersHorizontal,
  Trophy,
  X,
} from 'lucide-react';
import { getTodayDateString } from '@/lib/guest-data';
import {
  WEEKDAY_OPTIONS,
  computeRunnerPaceZones,
  formatSecToPace,
  formatWeekdayZh,
  hasAnySchedulePreferences,
  parsePaceStringToSec,
  readRunnerSchedulePreferences,
} from '@/lib/schedule/preferences';
import type {
  RunnerSchedulePreferences,
  RunnerSpecialDateEvent,
  SpecialDateEventType,
  UserProfile,
  WorkoutLog,
} from '@/types';

interface SchedulePreferencesPanelProps {
  profile: UserProfile;
  recentWorkouts: WorkoutLog[];
  onSavePreferences: (prefs: RunnerSchedulePreferences) => Promise<void>;
}

const RACE_DISTANCE_PRESETS = [
  { label: '10K', value: 10 },
  { label: '半馬 21.1K', value: 21.1 },
  { label: '全馬 42.2K', value: 42.2 },
];

export function SchedulePreferencesPanel({
  profile,
  recentWorkouts,
  onSavePreferences,
}: SchedulePreferencesPanelProps) {
  const savedPrefs = useMemo(
    () => readRunnerSchedulePreferences(profile),
    [profile]
  );

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RunnerSchedulePreferences>(savedPrefs);
  const [easyPaceInput, setEasyPaceInput] = useState(
    formatSecToPace(savedPrefs.easyPaceSecPerKm)
  );
  const [racePaceInput, setRacePaceInput] = useState(
    formatSecToPace(savedPrefs.racePaceSecPerKm)
  );
  const [paceError, setPaceError] = useState<string | null>(null);

  // 新增單日事件表單狀態
  const [newEventType, setNewEventType] =
    useState<SpecialDateEventType>('race');
  const [newEventDate, setNewEventDate] = useState(() => getTodayDateString());
  const [newEventLabel, setNewEventLabel] = useState('');
  const [newEventDist, setNewEventDist] = useState<string>('21.1');

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(savedPrefs);
    setEasyPaceInput(formatSecToPace(savedPrefs.easyPaceSecPerKm));
    setRacePaceInput(formatSecToPace(savedPrefs.racePaceSecPerKm));
  }, [savedPrefs]);

  // 即時預覽換算出的配速區間
  const previewPrefs = useMemo<RunnerSchedulePreferences>(() => {
    const parsedEasy = easyPaceInput.trim()
      ? parsePaceStringToSec(easyPaceInput)
      : null;
    const parsedRace = racePaceInput.trim()
      ? parsePaceStringToSec(racePaceInput)
      : null;
    return {
      ...draft,
      easyPaceSecPerKm: parsedEasy,
      racePaceSecPerKm: parsedRace,
    };
  }, [draft, easyPaceInput, racePaceInput]);

  const previewZones = useMemo(
    () => computeRunnerPaceZones(profile, recentWorkouts, previewPrefs),
    [profile, recentWorkouts, previewPrefs]
  );

  const toggleFixedRest = (weekday: number) => {
    setDraft((prev) => {
      const exists = prev.fixedRestWeekdays.includes(weekday);
      const nextRest = exists
        ? prev.fixedRestWeekdays.filter((d) => d !== weekday)
        : [...prev.fixedRestWeekdays, weekday];
      return {
        ...prev,
        fixedRestWeekdays: nextRest,
        longRunWeekday:
          !exists && prev.longRunWeekday === weekday
            ? null
            : prev.longRunWeekday,
        qualityWeekdays: !exists
          ? prev.qualityWeekdays.filter((d) => d !== weekday)
          : prev.qualityWeekdays,
      };
    });
  };

  const toggleLongRunDay = (weekday: number) => {
    if (draft.fixedRestWeekdays.includes(weekday)) return;
    setDraft((prev) => {
      const nextLong = prev.longRunWeekday === weekday ? null : weekday;
      return {
        ...prev,
        longRunWeekday: nextLong,
        qualityWeekdays:
          nextLong !== null
            ? prev.qualityWeekdays.filter((d) => d !== nextLong)
            : prev.qualityWeekdays,
      };
    });
  };

  const toggleQualityDay = (weekday: number) => {
    if (
      draft.fixedRestWeekdays.includes(weekday) ||
      draft.longRunWeekday === weekday
    ) {
      return;
    }
    setDraft((prev) => {
      const exists = prev.qualityWeekdays.includes(weekday);
      if (exists) {
        return {
          ...prev,
          qualityWeekdays: prev.qualityWeekdays.filter((d) => d !== weekday),
        };
      }
      // 最多同時選 2 天品質課表日，避免過度訓練
      const next = [...prev.qualityWeekdays, weekday].slice(-2);
      return { ...prev, qualityWeekdays: next };
    });
  };

  const handleAddEvent = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newEventDate)) return;
    const distNum =
      newEventType === 'race' ? Number(newEventDist) || 21.1 : null;
    const defaultLabel =
      newEventType === 'race'
        ? distNum === 42.2
          ? '全馬路跑賽事'
          : distNum === 21.1
          ? '半馬路跑賽事'
          : `${distNum}K 路跑賽事`
        : '臨時休跑';

    const newItem: RunnerSpecialDateEvent = {
      id: `${newEventDate}_${newEventType}_${Date.now()}`,
      date: newEventDate,
      type: newEventType,
      label: newEventLabel.trim() || defaultLabel,
      distanceKm: distNum,
    };

    setDraft((prev) => ({
      ...prev,
      specialEvents: [
        ...prev.specialEvents.filter((e) => e.date !== newEventDate),
        newItem,
      ].sort((a, b) => a.date.localeCompare(b.date)),
    }));
    setNewEventLabel('');
  };

  const handleRemoveEvent = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      specialEvents: prev.specialEvents.filter((e) => e.id !== id),
    }));
  };

  const handleSave = async () => {
    setPaceError(null);
    setSaveError(null);
    setSaveMessage(null);

    let easySec: number | null = null;
    if (easyPaceInput.trim()) {
      easySec = parsePaceStringToSec(easyPaceInput);
      if (!easySec) {
        setPaceError('輕鬆跑配速格式請輸入「分:秒」，例如 5:40');
        return;
      }
    }

    let raceSec: number | null = null;
    if (racePaceInput.trim()) {
      raceSec = parsePaceStringToSec(racePaceInput);
      if (!raceSec) {
        setPaceError('目標賽事配速格式請輸入「分:秒」，例如 4:50');
        return;
      }
    }

    const payload: RunnerSchedulePreferences = {
      ...draft,
      easyPaceSecPerKm: easySec,
      racePaceSecPerKm: raceSec,
    };

    setSaving(true);
    try {
      await onSavePreferences(payload);
      setSaveMessage('已儲存！點擊上方「更新」或「產生課表」立即生效');
      setTimeout(() => {
        setOpen(false);
        setSaveMessage(null);
      }, 900);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '儲存失敗，請稍後再試');
    } finally {
      setSaving(false);
    }
  };

  // 收合時顯示的精簡摘要
  const summaryParts: string[] = [];
  if (savedPrefs.fixedRestWeekdays.length > 0) {
    summaryParts.push(
      `固定休 ${savedPrefs.fixedRestWeekdays.map(formatWeekdayZh).join('、')}`
    );
  }
  if (savedPrefs.longRunWeekday !== null) {
    summaryParts.push(`長距離 ${formatWeekdayZh(savedPrefs.longRunWeekday)}`);
  }
  if (savedPrefs.qualityWeekdays.length > 0) {
    summaryParts.push(
      `品質 ${savedPrefs.qualityWeekdays.map(formatWeekdayZh).join('、')}`
    );
  }
  if (savedPrefs.specialEvents.length > 0) {
    summaryParts.push(`${savedPrefs.specialEvents.length} 筆賽事／行程`);
  }
  if (savedPrefs.easyPaceSecPerKm || savedPrefs.racePaceSecPerKm) {
    summaryParts.push('已自訂配速');
  }

  return (
    <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-indigo-50/80 transition"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>排課條件與配速基準設定</span>
          </div>
          <p className="text-xs text-slate-600 truncate">
            {hasAnySchedulePreferences(savedPrefs)
              ? summaryParts.join(' · ')
              : '設定固定休息日、品質／長距離日、路跑賽事與配速基準'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-700 shrink-0">
          <span>{open ? '收合' : '設定'}</span>
          {open ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-indigo-200/70 bg-white p-3.5 space-y-4">
          {/* 1. 每週固定休息日 */}
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-900">
              1. 每週固定休息日（可複選）
            </p>
            <p className="text-xs text-slate-500">
              第一層系統硬鎖，所選星期幾一律排完全休跑（除非當天有標記路跑賽事）
            </p>
            <div className="grid grid-cols-7 gap-1.5 pt-1">
              {WEEKDAY_OPTIONS.map((w) => {
                const active = draft.fixedRestWeekdays.includes(w.value);
                return (
                  <button
                    key={w.value}
                    type="button"
                    onClick={() => toggleFixedRest(w.value)}
                    className={`rounded-xl py-2 text-xs font-bold border transition ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {w.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 每週偏好長距離 LSD 日 */}
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-900">
              2. 每週長距離日（單選，再點一次可取消）
            </p>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAY_OPTIONS.map((w) => {
                const isRest = draft.fixedRestWeekdays.includes(w.value);
                const active = draft.longRunWeekday === w.value;
                return (
                  <button
                    key={w.value}
                    type="button"
                    disabled={isRest}
                    onClick={() => toggleLongRunDay(w.value)}
                    className={`rounded-xl py-2 text-xs font-bold border transition ${
                      isRest
                        ? 'bg-slate-100 text-slate-300 border-slate-100 cursor-not-allowed'
                        : active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {w.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. 每週固定品質課表日 */}
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-900">
              3. 每週固定品質課表日（節奏／間歇，最多選 2 天）
            </p>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAY_OPTIONS.map((w) => {
                const disabled =
                  draft.fixedRestWeekdays.includes(w.value) ||
                  draft.longRunWeekday === w.value;
                const active = draft.qualityWeekdays.includes(w.value);
                return (
                  <button
                    key={w.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleQualityDay(w.value)}
                    className={`rounded-xl py-2 text-xs font-bold border transition ${
                      disabled
                        ? 'bg-slate-100 text-slate-300 border-slate-100 cursor-not-allowed'
                        : active
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {w.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. 配速基準（兩者皆選填） */}
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-indigo-600" />
              <p className="text-xs font-bold text-slate-900">
                4. 配速基準（皆為選填，留空則依近期紀錄推算）
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600 block">
                  平常輕鬆跑 (/km)
                </span>
                <input
                  type="text"
                  inputMode="text"
                  placeholder="例如 5:40"
                  value={easyPaceInput}
                  onChange={(e) => {
                    setEasyPaceInput(e.target.value);
                    setPaceError(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600 block">
                  目標賽事配速 (/km)
                </span>
                <input
                  type="text"
                  inputMode="text"
                  placeholder="例如 4:50"
                  value={racePaceInput}
                  onChange={(e) => {
                    setRacePaceInput(e.target.value);
                    setPaceError(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>

            {paceError && (
              <p className="text-xs font-semibold text-rose-600">{paceError}</p>
            )}

            {/* 即時換算配速帶預覽 */}
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-1.5">
              <p className="text-xs text-slate-500">{previewZones.sourceLabel}</p>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <div className="rounded-lg bg-white px-2 py-1 border border-slate-200/60">
                  <span className="text-slate-500">輕鬆跑 </span>
                  <strong className="text-slate-900">
                    {previewZones.easy.label}
                  </strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 border border-slate-200/60">
                  <span className="text-slate-500">長距離 </span>
                  <strong className="text-slate-900">
                    {previewZones.longRun.label}
                  </strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 border border-slate-200/60">
                  <span className="text-slate-500">節奏跑 </span>
                  <strong className="text-indigo-700">
                    {previewZones.tempo.label}
                  </strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 border border-slate-200/60">
                  <span className="text-slate-500">間歇跑 </span>
                  <strong className="text-rose-700">
                    {previewZones.interval.label}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* 5. 近期路跑賽事／臨時休跑日 */}
          <div className="space-y-2.5 pt-1 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-600" />
              <p className="text-xs font-bold text-slate-900">
                5. 近期路跑賽事／臨時休跑日
              </p>
            </div>
            <p className="text-xs text-slate-500">
              標記賽事後，系統會自動鎖定賽前 1–2 天減量與賽後 1–2 天恢復休跑
            </p>

            {/* 已加入的特殊日期列表 */}
            {draft.specialEvents.length > 0 && (
              <div className="space-y-1.5">
                {draft.specialEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                      ev.type === 'race'
                        ? 'bg-amber-50 border-amber-200 text-amber-950'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-bold">{ev.date}</span>
                      <span className="mx-1.5">·</span>
                      <span className="font-semibold">
                        {ev.type === 'race' ? '🏆 ' : '🚫 '}
                        {ev.label}
                        {ev.type === 'race' && ev.distanceKm
                          ? ` (${ev.distanceKm} km)`
                          : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveEvent(ev.id)}
                      aria-label="刪除行程"
                      className="rounded-lg p-1 text-slate-400 hover:text-rose-600 hover:bg-white transition shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 新增特殊日期表單 */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setNewEventType('race')}
                  className={`rounded-xl py-2 text-xs font-bold border transition ${
                    newEventType === 'race'
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  🏆 路跑賽事
                </button>
                <button
                  type="button"
                  onClick={() => setNewEventType('blocked_rest')}
                  className={`rounded-xl py-2 text-xs font-bold border transition ${
                    newEventType === 'blocked_rest'
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  🚫 臨時休跑日
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs text-slate-600 block">日期</span>
                  <input
                    type="date"
                    value={newEventDate}
                    onChange={(e) => setNewEventDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-slate-600 block">
                    {newEventType === 'race' ? '賽事名稱（選填）' : '原因（選填）'}
                  </span>
                  <input
                    type="text"
                    placeholder={
                      newEventType === 'race' ? '例：台北半馬' : '例：出差休跑'
                    }
                    value={newEventLabel}
                    onChange={(e) => setNewEventLabel(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
              </div>

              {newEventType === 'race' && (
                <div className="space-y-1.5">
                  <span className="text-xs text-slate-600 block">賽事距離 (km)</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {RACE_DISTANCE_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setNewEventDist(String(preset.value))}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition ${
                          Number(newEventDist) === preset.value
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={200}
                      step={0.1}
                      value={newEventDist}
                      onChange={(e) => setNewEventDist(e.target.value)}
                      className="w-20 rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleAddEvent}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 py-2 text-xs font-bold text-indigo-700 transition"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>加入這一天到排課清單</span>
              </button>
            </div>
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

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white py-3 text-xs font-bold transition disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>儲存條件中...</span>
              </>
            ) : (
              <span>儲存排課條件與配速基準</span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
