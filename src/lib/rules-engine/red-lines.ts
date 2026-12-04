import type { BodyPart, WorkoutIntensity, WorkoutLog } from '@/types';

export const INTENSITY_LABELS: Record<WorkoutIntensity, string> = {
  rest: '完全休跑／舒緩伸展',
  walk_easy: '輕鬆散步舒壓',
  walk_brisk: '規律平地健走',
  walk_power: '快步／微坡健走',
  slow_jog_interval: '超慢跑＋踏步交替',
  slow_jog: '180 步頻節拍超慢跑',
  run_walk: '跑走交替',
  easy: '輕鬆跑',
  steady: '穩定有氧跑',
  tempo: '節奏跑（閾值）',
  interval: '間歇跑（高強度）',
  long_run: '長距離跑',
  yoga_restorative: '修復／陰瑜珈（無撐體）',
  yoga_hatha: '哈達／基礎伸展瑜珈',
  yoga_flow: '流瑜珈／核心負重練習',
};

export const INTENSITY_LABELS_BEGINNER: Record<WorkoutIntensity, string> = {
  rest: '安心休息或輕柔伸展',
  walk_easy: '輕鬆散步舒壓',
  walk_brisk: '規律平地健走',
  walk_power: '快步／微坡健走',
  slow_jog_interval: '超慢跑＋踏步交替',
  slow_jog: '180 步頻節拍超慢跑',
  run_walk: '跑走交替',
  easy: '無壓輕鬆慢跑',
  steady: '穩定慢跑',
  tempo: '較快節奏跑',
  interval: '高強度快跑',
  long_run: '較長時間慢跑',
  yoga_restorative: '修復／陰瑜珈（溫和伸展）',
  yoga_hatha: '哈達／基礎伸展瑜珈',
  yoga_flow: '流瑜珈／動態核心練習',
};

export const INTENSITY_RANK: Record<WorkoutIntensity, number> = {
  rest: 0,
  walk_easy: 1,
  slow_jog_interval: 1,
  run_walk: 1,
  yoga_restorative: 1,
  walk_brisk: 2,
  slow_jog: 2,
  easy: 2,
  yoga_hatha: 2,
  walk_power: 3,
  steady: 3,
  long_run: 4,
  yoga_flow: 4,
  tempo: 5,
  interval: 6,
};

export function getIntensityLabel(
  intensity: WorkoutIntensity,
  hideJargon: boolean
): string {
  return hideJargon
    ? INTENSITY_LABELS_BEGINNER[intensity]
    : INTENSITY_LABELS[intensity];
}

export function getWeeksSinceStart(
  planStartDate: string,
  referenceDate: Date = new Date()
): number {
  const start = new Date(`${planStartDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 1;
  const ref = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const diffMs = Math.max(0, ref.getTime() - start.getTime());
  return Math.floor(diffMs / (1000 * 60 * 60 * 24 * 7)) + 1;
}

/**
 * 取得指定日期所在「本週（週一為起始）」的日期範圍 YYYY-MM-DD
 */
export function getCurrentWeekDateBounds(referenceDate: Date = new Date()): {
  weekStart: string;
  weekEnd: string;
} {
  const date = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const day = date.getDay(); // 0 (Sun) .. 6 (Sat)
  const diffToMonday = day === 0 ? -6 : 1 - day;

  const monday = new Date(date);
  monday.setDate(date.getDate() + diffToMonday);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const fmt = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };

  return {
    weekStart: fmt(monday),
    weekEnd: fmt(sunday),
  };
}

export function calculateCurrentWeekStats(
  workouts: WorkoutLog[],
  referenceDate: Date = new Date()
): {
  weeklyDistanceKm: number;
  weeklySessionCount: number;
  weeklyDurationMinutes: number;
  weeklySteps: number;
} {
  const { weekStart, weekEnd } = getCurrentWeekDateBounds(referenceDate);

  let weeklyDistanceKm = 0;
  let weeklySessionCount = 0;
  let weeklyDurationMinutes = 0;
  let weeklySteps = 0;

  for (const w of workouts) {
    const d = w.workoutDate.slice(0, 10);
    if (d >= weekStart && d <= weekEnd) {
      if (w.intensity !== 'rest' && w.durationMinutes > 0) {
        weeklySessionCount += 1;
      }
      weeklyDurationMinutes += w.durationMinutes;
      if (typeof w.distanceKm === 'number' && !Number.isNaN(w.distanceKm)) {
        weeklyDistanceKm += w.distanceKm;
      }
      if (typeof w.steps === 'number' && !Number.isNaN(w.steps)) {
        weeklySteps += w.steps;
      }
    }
  }

  return {
    weeklyDistanceKm: Math.round(weeklyDistanceKm * 10) / 10,
    weeklySessionCount,
    weeklyDurationMinutes,
    weeklySteps,
  };
}

export function extractHighestPain(
  painMap: Partial<Record<BodyPart, number>> | undefined
): {
  maxScore: number;
  alertParts: { part: BodyPart; score: number }[];
} {
  if (!painMap) {
    return { maxScore: 0, alertParts: [] };
  }

  let maxScore = 0;
  const entries: { part: BodyPart; score: number }[] = [];

  for (const [part, rawScore] of Object.entries(painMap)) {
    const score = typeof rawScore === 'number' ? rawScore : 0;
    if (score > maxScore) {
      maxScore = score;
    }
    if (score > 0) {
      entries.push({ part: part as BodyPart, score });
    }
  }

  entries.sort((a, b) => b.score - a.score);
  return { maxScore, alertParts: entries };
}

export function formatPace(secPerKm: number | null | undefined): string {
  if (!secPerKm || secPerKm <= 0) return "--'--\" /km";
  const mins = Math.floor(secPerKm / 60);
  const secs = Math.round(secPerKm % 60);
  return `${mins}'${String(secs).padStart(2, '0')}" /km`;
}
