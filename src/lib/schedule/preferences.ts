import type {
  RunnerPaceZones,
  RunnerSchedulePreferences,
  RunnerSpecialDateEvent,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '../../types/index.ts';

export const SCHEDULE_PREFS_KEY = 'runner_schedule_prefs';

export const WEEKDAY_OPTIONS: { value: number; short: string; full: string }[] = [
  { value: 1, short: '一', full: '週一' },
  { value: 2, short: '二', full: '週二' },
  { value: 3, short: '三', full: '週三' },
  { value: 4, short: '四', full: '週四' },
  { value: 5, short: '五', full: '週五' },
  { value: 6, short: '六', full: '週六' },
  { value: 0, short: '日', full: '週日' },
];

export const DEFAULT_RUNNER_SCHEDULE_PREFS: RunnerSchedulePreferences = {
  fixedRestWeekdays: [],
  longRunWeekday: null,
  qualityWeekdays: [],
  specialEvents: [],
  easyPaceSecPerKm: null,
  racePaceSecPerKm: null,
};

function roundToFiveSec(sec: number): number {
  const clamped = Math.max(180, Math.min(660, sec));
  return Math.round(clamped / 5) * 5;
}

export function formatSecToPace(sec: number | null | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return '';
  const rounded = Math.round(sec);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatPaceRange(minSec: number, maxSec: number): string {
  const lo = Math.min(minSec, maxSec);
  const hi = Math.max(minSec, maxSec);
  if (lo === hi) return `${formatSecToPace(lo)} /km`;
  return `${formatSecToPace(lo)}–${formatSecToPace(hi)} /km`;
}

/**
 * 解析使用者輸入的配速文字（支援 "5:30"、"5:30/km"、"5'30"、"05:30"）
 * 回傳 秒/公里；格式無效或超出合理範圍 (2:40–12:00) 回傳 null
 */
export function parsePaceStringToSec(raw: string): number | null {
  const trimmed = raw.trim().replace(/\/km$/i, '').trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d{1,2})\s*[:：'′]\s*(\d{1,2})$/);
  if (!match) return null;

  const min = Number(match[1]);
  const sec = Number(match[2]);
  if (!Number.isInteger(min) || !Number.isInteger(sec) || sec < 0 || sec >= 60) {
    return null;
  }

  const total = min * 60 + sec;
  if (total < 160 || total > 720) return null;
  return total;
}

function sanitizeWeekdays(arr: unknown): number[] {
  if (!Array.isArray(arr)) return [];
  const valid = arr
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return Array.from(new Set(valid));
}

function sanitizeSpecialEvents(arr: unknown): RunnerSpecialDateEvent[] {
  if (!Array.isArray(arr)) return [];
  const result: RunnerSpecialDateEvent[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const date = typeof raw.date === 'string' ? raw.date.trim() : '';
    const type = raw.type === 'race' || raw.type === 'blocked_rest' ? raw.type : null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !type) continue;

    const label =
      typeof raw.label === 'string' && raw.label.trim()
        ? raw.label.trim().slice(0, 30)
        : type === 'race'
        ? '路跑賽事'
        : '臨時休跑';

    const dist =
      type === 'race' && raw.distanceKm !== undefined && raw.distanceKm !== null
        ? Number(raw.distanceKm)
        : null;

    result.push({
      id:
        typeof raw.id === 'string' && raw.id.trim()
          ? raw.id
          : `${date}_${type}_${result.length}`,
      date,
      type,
      label,
      distanceKm:
        dist !== null && Number.isFinite(dist) && dist > 0 && dist <= 200
          ? Math.round(dist * 10) / 10
          : type === 'race'
          ? 21.1
          : null,
    });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

export function sanitizeRunnerSchedulePreferences(
  input: Partial<RunnerSchedulePreferences> | null | undefined
): RunnerSchedulePreferences {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_RUNNER_SCHEDULE_PREFS };
  }

  const fixedRestWeekdays = sanitizeWeekdays(input.fixedRestWeekdays);
  const rawLongRun =
    input.longRunWeekday === null || input.longRunWeekday === undefined
      ? null
      : Number(input.longRunWeekday);
  const longRunWeekday =
    rawLongRun !== null &&
    Number.isInteger(rawLongRun) &&
    rawLongRun >= 0 &&
    rawLongRun <= 6 &&
    !fixedRestWeekdays.includes(rawLongRun)
      ? rawLongRun
      : null;

  const qualityWeekdays = sanitizeWeekdays(input.qualityWeekdays)
    .filter((d) => !fixedRestWeekdays.includes(d) && d !== longRunWeekday)
    .slice(0, 2);

  const easyPace =
    typeof input.easyPaceSecPerKm === 'number' &&
    input.easyPaceSecPerKm >= 160 &&
    input.easyPaceSecPerKm <= 720
      ? Math.round(input.easyPaceSecPerKm)
      : null;

  const racePace =
    typeof input.racePaceSecPerKm === 'number' &&
    input.racePaceSecPerKm >= 160 &&
    input.racePaceSecPerKm <= 720
      ? Math.round(input.racePaceSecPerKm)
      : null;

  return {
    fixedRestWeekdays,
    longRunWeekday,
    qualityWeekdays,
    specialEvents: sanitizeSpecialEvents(input.specialEvents),
    easyPaceSecPerKm: easyPace,
    racePaceSecPerKm: racePace,
  };
}

export function readRunnerSchedulePreferences(
  profile: UserProfile
): RunnerSchedulePreferences {
  const raw = profile.onboardingAnswers?.[SCHEDULE_PREFS_KEY];
  if (!raw) return { ...DEFAULT_RUNNER_SCHEDULE_PREFS };

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Partial<RunnerSchedulePreferences>;
      return sanitizeRunnerSchedulePreferences(parsed);
    } catch {
      return { ...DEFAULT_RUNNER_SCHEDULE_PREFS };
    }
  }

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return sanitizeRunnerSchedulePreferences(
      raw as unknown as Partial<RunnerSchedulePreferences>
    );
  }

  return { ...DEFAULT_RUNNER_SCHEDULE_PREFS };
}

export function serializeRunnerSchedulePreferences(
  prefs: RunnerSchedulePreferences
): string {
  return JSON.stringify(sanitizeRunnerSchedulePreferences(prefs));
}

export function hasAnySchedulePreferences(
  prefs: RunnerSchedulePreferences
): boolean {
  return (
    prefs.fixedRestWeekdays.length > 0 ||
    prefs.longRunWeekday !== null ||
    prefs.qualityWeekdays.length > 0 ||
    prefs.specialEvents.length > 0 ||
    Boolean(prefs.easyPaceSecPerKm) ||
    Boolean(prefs.racePaceSecPerKm)
  );
}

/**
 * 計算進階跑者的五大強度配速區間
 * 優先順序：使用者自填（輕鬆跑＋賽事目標／單填其一） -> 近 14 天訓練紀錄推算 -> 預設基準
 */
export function computeRunnerPaceZones(
  profile: UserProfile,
  recentWorkouts: WorkoutLog[],
  prefs: RunnerSchedulePreferences
): RunnerPaceZones {
  const targetRace = String(
    profile.onboardingAnswers?.target_race ?? 'half_marathon'
  );

  // 依據備賽距離決定 賽事配速 與 輕鬆跑配速 的合理差距（秒/公里）
  const easyOffsetFromRace =
    targetRace === '10k'
      ? 60
      : targetRace === 'full_marathon'
      ? 35
      : 48; // half_marathon / base_building

  let easyCenter: number;
  let raceCenter: number;
  let source: RunnerPaceZones['source'];
  let sourceLabel: string;

  if (prefs.easyPaceSecPerKm && prefs.racePaceSecPerKm) {
    easyCenter = prefs.easyPaceSecPerKm;
    raceCenter = prefs.racePaceSecPerKm;
    source = 'user_both';
    sourceLabel = `依自訂輕鬆跑 ${formatSecToPace(easyCenter)} 與目標賽事 ${formatSecToPace(raceCenter)} /km 換算`;
  } else if (prefs.easyPaceSecPerKm) {
    easyCenter = prefs.easyPaceSecPerKm;
    raceCenter = Math.max(190, easyCenter - easyOffsetFromRace);
    source = 'user_easy';
    sourceLabel = `依自訂輕鬆跑配速 ${formatSecToPace(easyCenter)} /km 推算`;
  } else if (prefs.racePaceSecPerKm) {
    raceCenter = prefs.racePaceSecPerKm;
    easyCenter = raceCenter + easyOffsetFromRace;
    source = 'user_race';
    sourceLabel = `依自訂目標賽事配速 ${formatSecToPace(raceCenter)} /km 推算`;
  } else {
    // 自動從近期有配速紀錄的跑步活動推算
    const pacedWorkouts = recentWorkouts
      .filter(
        (w) =>
          typeof w.avgPaceSecPerKm === 'number' &&
          w.avgPaceSecPerKm >= 180 &&
          w.avgPaceSecPerKm <= 660
      )
      .slice(0, 6);

    if (pacedWorkouts.length > 0) {
      const normalizedEasyPaces = pacedWorkouts.map((w) => {
        const pace = w.avgPaceSecPerKm!;
        if (w.intensity === 'interval') return pace + 75;
        if (w.intensity === 'tempo') return pace + 48;
        if (w.intensity === 'steady') return pace + 20;
        return pace;
      });
      const avgEasy =
        normalizedEasyPaces.reduce((a, b) => a + b, 0) /
        normalizedEasyPaces.length;
      easyCenter = roundToFiveSec(avgEasy);
      raceCenter = Math.max(190, easyCenter - easyOffsetFromRace);
      source = 'recent_workouts';
      sourceLabel = `依近期 ${pacedWorkouts.length} 筆跑步紀錄自動推算`;
    } else {
      easyCenter = 345; // 5:45 /km
      raceCenter = easyCenter - easyOffsetFromRace;
      source = 'default';
      sourceLabel = '尚未設定配速基準，先以預設區間估算（可於上方自訂）';
    }
  }

  // 確保合理順序：interval < tempo <= steady < easy
  const effectiveEasy = Math.max(easyCenter, raceCenter + 20);

  const easyMin = roundToFiveSec(effectiveEasy - 5);
  const easyMax = roundToFiveSec(effectiveEasy + 15);

  const longMin = roundToFiveSec(Math.max(raceCenter + 15, effectiveEasy - 15));
  const longMax = roundToFiveSec(effectiveEasy + 5);

  const steadyMid = Math.round((effectiveEasy + raceCenter) / 2);
  const steadyMin = roundToFiveSec(steadyMid - 5);
  const steadyMax = roundToFiveSec(steadyMid + 10);

  const tempoCenter =
    targetRace === 'full_marathon'
      ? raceCenter - 15
      : targetRace === '10k'
      ? raceCenter + 10
      : raceCenter - 5;
  const tempoMin = roundToFiveSec(tempoCenter - 5);
  const tempoMax = roundToFiveSec(tempoCenter + 10);

  const intervalMin = roundToFiveSec(tempoMin - 25);
  const intervalMax = roundToFiveSec(tempoMin - 10);

  const raceMin = roundToFiveSec(raceCenter - 5);
  const raceMax = roundToFiveSec(raceCenter + 5);

  return {
    source,
    sourceLabel,
    easy: { minSec: easyMin, maxSec: easyMax, label: formatPaceRange(easyMin, easyMax) },
    steady: {
      minSec: steadyMin,
      maxSec: steadyMax,
      label: formatPaceRange(steadyMin, steadyMax),
    },
    longRun: {
      minSec: longMin,
      maxSec: longMax,
      label: formatPaceRange(longMin, longMax),
    },
    tempo: {
      minSec: tempoMin,
      maxSec: tempoMax,
      label: formatPaceRange(tempoMin, tempoMax),
    },
    interval: {
      minSec: intervalMin,
      maxSec: intervalMax,
      label: formatPaceRange(intervalMin, intervalMax),
    },
    race: {
      minSec: raceMin,
      maxSec: raceMax,
      label: formatPaceRange(raceMin, raceMax),
    },
  };
}

export function getPaceZoneForIntensity(
  zones: RunnerPaceZones,
  intensity: WorkoutIntensity
): { minSec: number; maxSec: number; label: string } | null {
  switch (intensity) {
    case 'easy':
    case 'run_walk':
      return zones.easy;
    case 'steady':
      return zones.steady;
    case 'long_run':
      return zones.longRun;
    case 'tempo':
      return zones.tempo;
    case 'interval':
      return zones.interval;
    default:
      return null;
  }
}

export function estimateDistanceKm(
  durationMinutes: number,
  intensity: WorkoutIntensity,
  zones: RunnerPaceZones
): number | null {
  if (durationMinutes <= 0 || intensity === 'rest') return null;
  const zone = getPaceZoneForIntensity(zones, intensity);
  if (!zone) return null;
  const midPace = (zone.minSec + zone.maxSec) / 2;
  const rawKm = (durationMinutes * 60) / midPace;
  return Math.max(2, Math.round(rawKm * 2) / 2); // 四捨五入至 0.5 km
}

export function estimateDurationFromDistance(
  distanceKm: number,
  zone: { minSec: number; maxSec: number }
): number {
  const midPace = (zone.minSec + zone.maxSec) / 2;
  return Math.max(15, Math.round((distanceKm * midPace) / 60));
}

function diffCalendarDays(fromDateStr: string, toDateStr: string): number {
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export type DayScheduleConstraint =
  | { kind: 'race'; event: RunnerSpecialDateEvent }
  | { kind: 'blocked_rest'; event: RunnerSpecialDateEvent }
  | { kind: 'post_race_rest'; event: RunnerSpecialDateEvent; daysAfter: number }
  | { kind: 'post_race_easy'; event: RunnerSpecialDateEvent; daysAfter: number }
  | { kind: 'fixed_rest' }
  | { kind: 'pre_race_taper'; event: RunnerSpecialDateEvent; daysUntil: number }
  | { kind: 'preferred_long_run' }
  | { kind: 'preferred_quality' }
  | { kind: 'none' };

/**
 * 判斷指定日期的排課硬性／偏好條件（賽事日 > 臨時休跑 > 賽後休跑 > 固定休息日 > 賽前減量 > 長距離日 > 品質課表日）
 */
export function getDateScheduleConstraint(
  date: string,
  weekday: number,
  prefs: RunnerSchedulePreferences
): DayScheduleConstraint {
  // 1. 精準日期事件：路跑賽事優先（就算落在固定休息日週日，當天依然是賽事日！）
  const exactRace = prefs.specialEvents.find(
    (e) => e.date === date && e.type === 'race'
  );
  if (exactRace) {
    return { kind: 'race', event: exactRace };
  }

  // 2. 精準日期事件：臨時休跑
  const exactBlocked = prefs.specialEvents.find(
    (e) => e.date === date && e.type === 'blocked_rest'
  );
  if (exactBlocked) {
    return { kind: 'blocked_rest', event: exactBlocked };
  }

  // 3. 檢查是否落在任一場賽事的「賽後恢復期」
  const races = prefs.specialEvents.filter((e) => e.type === 'race');
  for (const race of races) {
    const daysAfter = diffCalendarDays(race.date, date);
    const raceDist = race.distanceKm ?? 21.1;
    if (daysAfter === 1) {
      return { kind: 'post_race_rest', event: race, daysAfter };
    }
    if (daysAfter === 2 && raceDist >= 15) {
      return { kind: 'post_race_easy', event: race, daysAfter };
    }
  }

  // 4. 每週固定休息日
  if (prefs.fixedRestWeekdays.includes(weekday)) {
    return { kind: 'fixed_rest' };
  }

  // 5. 檢查是否落在賽事「賽前減量期 (Taper)」
  for (const race of races) {
    const daysUntil = diffCalendarDays(date, race.date);
    const raceDist = race.distanceKm ?? 21.1;
    if (daysUntil === 1 || (daysUntil === 2 && raceDist >= 15)) {
      return { kind: 'pre_race_taper', event: race, daysUntil };
    }
  }

  // 6. 每週偏好長距離 LSD 日
  if (prefs.longRunWeekday !== null && prefs.longRunWeekday === weekday) {
    return { kind: 'preferred_long_run' };
  }

  // 7. 每週固定品質課表日（間歇／節奏）
  if (prefs.qualityWeekdays.includes(weekday)) {
    return { kind: 'preferred_quality' };
  }

  return { kind: 'none' };
}

export function formatWeekdayZh(weekday: number): string {
  const names = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  return names[weekday] ?? '';
}
