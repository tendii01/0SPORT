import { getBodyPartLabel, getPersonaConfig } from '../../config/personas.ts';
import { buildSystemInstruction, buildUserPrompt } from './prompts.ts';
import type { ExtendedDailyDecision } from '../rules-engine/evaluate.ts';
import {
  INTENSITY_RANK,
  extractHighestPain,
  getIntensityLabel,
} from '../rules-engine/red-lines.ts';
import {
  computePersonalBioMetrics,
  readPersonalBio,
} from '../profile/bio.ts';
import {
  computeRunnerPaceZones,
  estimateDistanceKm,
  estimateDurationFromDistance,
  getDateScheduleConstraint,
  getPaceZoneForIntensity,
  readRunnerSchedulePreferences,
} from '../schedule/preferences.ts';
import type {
  AiCoachReview,
  DailyCheckin,
  SevenDayPlanItem,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '../../types/index.ts';

const GEMINI_ATTEMPTS: { model: string; disableThinking: boolean }[] = [
  { model: 'gemini-3.8-flash', disableThinking: false },
  { model: 'gemini-3.5-flash-lite', disableThinking: false },
  { model: 'gemini-flash-latest', disableThinking: false },
  { model: 'gemini-flash-lite-latest', disableThinking: false },
];

async function discoverFallbackFlashModel(apiKey: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey
      )}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      models?: { name?: string; supportedGenerationMethods?: string[] }[];
    };
    const candidates = (data.models ?? [])
      .filter(
        (m) =>
          m.name &&
          m.name.toLowerCase().includes('flash') &&
          !m.name.toLowerCase().includes('tts') &&
          !m.name.toLowerCase().includes('image') &&
          m.supportedGenerationMethods?.includes('generateContent')
      )
      .map((m) => m.name!.replace(/^models\//, ''));
    return candidates[candidates.length - 1] ?? null;
  } catch {
    return null;
  }
}

const WEEKDAY_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

const RUNNING_INTENSITIES: WorkoutIntensity[] = [
  'rest',
  'run_walk',
  'easy',
  'steady',
  'tempo',
  'interval',
  'long_run',
];

const YOGA_INTENSITIES: WorkoutIntensity[] = [
  'rest',
  'yoga_restorative',
  'yoga_hatha',
  'yoga_flow',
];

const WALKING_INTENSITIES: WorkoutIntensity[] = [
  'rest',
  'walk_easy',
  'walk_brisk',
  'walk_power',
];

const SLOW_JOG_INTENSITIES: WorkoutIntensity[] = [
  'rest',
  'slow_jog_interval',
  'slow_jog',
  'walk_easy',
];

const STARTER_INTENSITIES: WorkoutIntensity[] = [
  'rest',
  'walk_easy',
  'walk_brisk',
  'slow_jog_interval',
];

export interface Next7DayDate {
  dayOffset: number;
  dayLabel: string;
  date: string;
  weekday: number; // 0 = 週日 .. 6 = 週六
}

function getTaipeiTodayString(referenceDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function buildNext7DaysDates(
  referenceDate: Date = new Date(),
  clientToday?: string
): Next7DayDate[] {
  const baseDateStr =
    clientToday && /^\d{4}-\d{2}-\d{2}$/.test(clientToday)
      ? clientToday
      : getTaipeiTodayString(referenceDate);

  const [baseY, baseM, baseD] = baseDateStr.split('-').map(Number);
  const result: Next7DayDate[] = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(Date.UTC(baseY, baseM - 1, baseD + i));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    const weekday = d.getUTCDay();
    const wd = WEEKDAY_ZH[weekday];
    const prefix = i === 0 ? '今天' : i === 1 ? '明天' : `${m}/${day}`;
    result.push({
      dayOffset: i,
      dayLabel: `${prefix} (${wd})`,
      date: `${y}-${m}-${day}`,
      weekday,
    });
  }
  return result;
}

function getGeminiApiKey(): string | null {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GEMINI_API_KEY ||
    ''
  ).trim();
  if (!key || key.length <= 10 || key.includes('your-gemini-api-key')) {
    return null;
  }
  return key;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

/**
 * TypeScript 安全後驗證夾鉗（雙層 AI 防線）
 * 即使生成式 AI 偶發幻覺，此函式保證 7 天課表絕不違反任何族群安全紅線與排課硬性條件，
 * 並為進階跑者補齊精準的距離 (km) 與配速區間 (/km)。
 */
export function clampSevenDayPlan(
  items: SevenDayPlanItem[],
  profile: UserProfile,
  decision: ExtendedDailyDecision,
  dates: Next7DayDate[],
  recentWorkouts: WorkoutLog[] = []
): SevenDayPlanItem[] {
  const persona = getPersonaConfig(profile.personaId);
  const isYoga = profile.personaId === 'yoga_mindful';
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';
  const isStarter = profile.personaId === 'wellness_starter';
  const isAdvanced = profile.personaId === 'advanced_runner';
  const runnerStage = String(
    profile.onboardingAnswers.runner_stage ?? 'pure_beginner'
  );
  const isPureBeginnerLocked =
    profile.personaId === 'beginner_returner' &&
    runnerStage === 'pure_beginner' &&
    decision.currentWeek <=
      (persona.safetyRedLines.pureBeginnerRunWalkOnlyWeeks ?? 2);
  const isReturnerLocked =
    profile.personaId === 'beginner_returner' &&
    runnerStage === 'returner' &&
    decision.currentWeek <=
      (persona.safetyRedLines.returnerNoIntervalsWeeks ?? 4);

  const runnerPrefs = isAdvanced
    ? readRunnerSchedulePreferences(profile)
    : null;
  const paceZones =
    isAdvanced && runnerPrefs
      ? computeRunnerPaceZones(profile, recentWorkouts, runnerPrefs)
      : null;

  const allowedSet = isYoga
    ? YOGA_INTENSITIES
    : isWalking
    ? WALKING_INTENSITIES
    : isSlowJog
    ? SLOW_JOG_INTENSITIES
    : isStarter
    ? STARTER_INTENSITIES
    : RUNNING_INTENSITIES;

  const clamped: SevenDayPlanItem[] = dates.map((d, idx) => {
    const raw = items[idx];
    let intensity: WorkoutIntensity =
      raw && allowedSet.includes(raw.intensity)
        ? raw.intensity
        : idx === 0
        ? decision.recommendedIntensity
        : 'rest';

    let title =
      raw?.title?.trim() ||
      getIntensityLabel(intensity, persona.ui.hideTechnicalJargon);
    let durationMinutes =
      typeof raw?.durationMinutes === 'number' && raw.durationMinutes >= 0
        ? Math.min(240, Math.round(raw.durationMinutes))
        : intensity === 'rest'
        ? 0
        : decision.recommendedDurationMinutes || 30;
    let distanceKm: number | null | undefined =
      isAdvanced && typeof raw?.distanceKm === 'number' && raw.distanceKm > 0
        ? Math.round(raw.distanceKm * 2) / 2
        : undefined;
    let targetPace: string | null | undefined =
      isAdvanced && typeof raw?.targetPace === 'string' && raw.targetPace.trim()
        ? raw.targetPace.trim()
        : undefined;
    let specialTag: string | null | undefined = raw?.specialTag ?? undefined;
    let focus = raw?.focus?.trim() || '傾聽身體回饋，維持穩定節奏';
    let isAdjustedByRedLine = Boolean(raw?.isAdjustedByRedLine);

    const scheduleConstraint =
      isAdvanced && runnerPrefs
        ? getDateScheduleConstraint(d.date, d.weekday, runnerPrefs)
        : { kind: 'none' as const };

    // 進階跑者硬性排課條件（固定休息日／臨時休跑／賽事日／賽前減量／賽後恢復）
    if (scheduleConstraint.kind === 'race' && paceZones) {
      const raceDist = scheduleConstraint.event.distanceKm ?? 21.1;
      intensity = raceDist <= 10 ? 'tempo' : 'long_run';
      title = `🏆 ${scheduleConstraint.event.label}`;
      distanceKm = raceDist;
      targetPace = paceZones.race.label;
      durationMinutes = estimateDurationFromDistance(raceDist, paceZones.race);
      specialTag = '路跑賽事';
      if (idx === 0 && decision.maxPainScore >= 4) {
        focus = '今日有局部傷痛警訊，賽事請務必降速保守完賽或評估棄賽';
        isAdjustedByRedLine = true;
      } else if (!raw?.focus?.trim() || raw.intensity === 'rest') {
        focus = '前段保守起跑不爆衝，後段依體感穩定巡航完賽';
      }
    } else if (scheduleConstraint.kind === 'blocked_rest') {
      intensity = 'rest';
      title = scheduleConstraint.event.label || '臨時休跑日';
      durationMinutes = 0;
      distanceKm = 0;
      targetPace = null;
      specialTag = '臨時休跑';
      focus = '已依個人行程鎖定休跑，可安排 10 分鐘伸展與補眠';
    } else if (scheduleConstraint.kind === 'post_race_rest') {
      intensity = 'rest';
      title = '賽後完全恢復休跑';
      durationMinutes = 0;
      distanceKm = 0;
      targetPace = null;
      specialTag = '賽後恢復';
      focus = `「${scheduleConstraint.event.label}」隔天強制休跑，優先補水與肌肉修復`;
      isAdjustedByRedLine = true;
    } else if (scheduleConstraint.kind === 'fixed_rest') {
      intensity = 'rest';
      title = '固定休息日（完全休跑）';
      durationMinutes = 0;
      distanceKm = 0;
      targetPace = null;
      specialTag = '固定休息日';
      focus = '每週固定休跑日，專注伸展、滾筒放鬆與充足睡眠';
    } else {
      // 非強制休跑／賽事日時，Day 0 & Day 1 強制遵守第一層規則引擎上限
      if (
        (idx === 0 || (idx === 1 && decision.wasDowngraded)) &&
        INTENSITY_RANK[intensity] > INTENSITY_RANK[decision.recommendedIntensity]
      ) {
        intensity = decision.recommendedIntensity;
        title = getIntensityLabel(intensity, persona.ui.hideTechnicalJargon);
        durationMinutes = decision.recommendedDurationMinutes;
        distanceKm = undefined;
        targetPace = undefined;
        focus = '依安全紅線自動降階，優先保護關節與修復';
        isAdjustedByRedLine = true;
      }

      // 賽前減量硬鎖：封鎖節奏／間歇／長距離，僅允許短距離輕鬆開腿或休跑
      if (scheduleConstraint.kind === 'pre_race_taper') {
        specialTag = '賽前減量';
        const maxTaperMin = scheduleConstraint.daysUntil === 1 ? 25 : 35;
        if (INTENSITY_RANK[intensity] > INTENSITY_RANK.easy) {
          intensity = 'easy';
          title =
            scheduleConstraint.daysUntil === 1
              ? '賽前開腿輕鬆跑'
              : '賽前減量輕鬆跑';
          durationMinutes = Math.min(durationMinutes || maxTaperMin, maxTaperMin);
          distanceKm = undefined;
          targetPace = undefined;
          focus = `距「${scheduleConstraint.event.label}」剩 ${scheduleConstraint.daysUntil} 天，保留下肢彈性不耗體力`;
          isAdjustedByRedLine = true;
        } else if (intensity !== 'rest' && durationMinutes > maxTaperMin) {
          durationMinutes = maxTaperMin;
          distanceKm = undefined;
        }
      }

      // 賽後第 2 天（長距離賽事）：限輕鬆恢復跑或休跑
      if (scheduleConstraint.kind === 'post_race_easy') {
        specialTag = '賽後恢復';
        if (INTENSITY_RANK[intensity] > INTENSITY_RANK.easy) {
          intensity = 'easy';
          title = '賽後極輕鬆恢復跑';
          durationMinutes = Math.min(durationMinutes || 30, 35);
          distanceKm = undefined;
          targetPace = undefined;
          focus = '以極輕鬆低心率促進下肢排酸，若有緊繃可直接改休跑';
          isAdjustedByRedLine = true;
        } else if (intensity !== 'rest' && durationMinutes > 35) {
          durationMinutes = 35;
          distanceKm = undefined;
        }
      }
    }

    // 純新手前 2 週全週鎖定 <= run_walk
    if (isPureBeginnerLocked && INTENSITY_RANK[intensity] > INTENSITY_RANK.run_walk) {
      intensity = 'run_walk';
      title = '安全跑走交替';
      durationMinutes = Math.min(durationMinutes || 25, 30);
      isAdjustedByRedLine = true;
    }

    // 回鍋族前 4 週全週封鎖間歇與節奏
    if (
      isReturnerLocked &&
      (intensity === 'interval' || intensity === 'tempo')
    ) {
      intensity = 'easy';
      title = '無壓輕鬆慢跑';
      isAdjustedByRedLine = true;
    }

    // 瑜珈族手腕／下背達紅線時，前 3 天封鎖流瑜珈
    if (
      isYoga &&
      decision.maxPainScore >= 4 &&
      idx <= 2 &&
      intensity === 'yoga_flow'
    ) {
      intensity = 'yoga_restorative';
      title = '修復／陰瑜珈（無撐體）';
      durationMinutes = Math.min(durationMinutes || 35, 35);
      focus = '避開手腕與下背負重，專注呼吸與溫和開展';
      isAdjustedByRedLine = true;
    }

    const finalDuration = intensity === 'rest' && !isYoga ? 0 : durationMinutes;

    // 進階跑者補齊精準配速區間與距離 (km)
    if (isAdvanced && paceZones) {
      if (intensity === 'rest') {
        distanceKm = 0;
        targetPace = null;
      } else if (scheduleConstraint.kind !== 'race') {
        const zone = getPaceZoneForIntensity(paceZones, intensity);
        if (zone) {
          if (!targetPace || !/\d:\d{2}/.test(targetPace)) {
            targetPace = zone.label;
          }
          if (!distanceKm || distanceKm <= 0) {
            distanceKm = estimateDistanceKm(finalDuration, intensity, paceZones);
          }
        }
      }
    }

    return {
      dayOffset: d.dayOffset,
      dayLabel: d.dayLabel,
      date: d.date,
      intensity,
      title,
      durationMinutes: finalDuration,
      ...(isAdvanced
        ? {
            distanceKm: distanceKm ?? 0,
            targetPace: targetPace ?? null,
            specialTag: specialTag ?? null,
          }
        : {}),
      focus,
      isAdjustedByRedLine,
    };
  });

  // 進階跑者：檢查 7 天課表非賽事總里程是否超出 +10% 週跑量上限，超標則自動按比例縮減
  if (isAdvanced && paceZones && decision.maxSafeWeeklyKm) {
    const trainingIndices = clamped
      .map((item, idx) => ({ item, idx }))
      .filter(
        ({ item }) =>
          item.intensity !== 'rest' &&
          item.specialTag !== '路跑賽事' &&
          (item.distanceKm ?? 0) > 0
      );

    const totalTrainingKm = trainingIndices.reduce(
      (sum, { item }) => sum + (item.distanceKm ?? 0),
      0
    );

    if (totalTrainingKm > decision.maxSafeWeeklyKm * 1.05 && trainingIndices.length > 0) {
      const scale = decision.maxSafeWeeklyKm / totalTrainingKm;
      for (const { item, idx } of trainingIndices) {
        const zone = getPaceZoneForIntensity(paceZones, item.intensity);
        const scaledKm = Math.max(
          3.5,
          Math.round((item.distanceKm ?? 0) * scale * 2) / 2
        );
        const scaledDuration = zone
          ? estimateDurationFromDistance(scaledKm, zone)
          : Math.max(20, Math.round(item.durationMinutes * scale));

        clamped[idx] = {
          ...item,
          distanceKm: scaledKm,
          durationMinutes: scaledDuration,
          isAdjustedByRedLine: true,
        };
      }
    }
  }

  return clamped;
}

function buildFallbackSevenDayPlan(
  profile: UserProfile,
  decision: ExtendedDailyDecision,
  dates: Next7DayDate[]
): SevenDayPlanItem[] {
  const comfortDuration = Number(
    profile.onboardingAnswers.comfort_duration ??
      (profile.personaId === 'yoga_mindful' ? 60 : 25)
  );
  const weeklyDays = Number(profile.onboardingAnswers.weekly_days ?? 2);

  if (profile.personaId === 'yoga_mindful') {
    const preferred = (String(
      profile.onboardingAnswers.preferred_yoga_style ?? 'yoga_hatha'
    ) || 'yoga_hatha') as WorkoutIntensity;

    // 依使用者每週練習天數安排主練習日，其餘安排 10–15 分鐘居家呼吸伸展或休息
    const practiceOffsets =
      weeklyDays <= 1
        ? [2]
        : weeklyDays === 2
        ? [1, 4]
        : weeklyDays === 3
        ? [0, 3, 5]
        : [0, 2, 4, 6];

    return dates.map((d, idx) => {
      if (idx === 0) {
        const isRest = decision.recommendedIntensity === 'rest';
        return {
          dayOffset: idx,
          dayLabel: d.dayLabel,
          date: d.date,
          intensity: decision.recommendedIntensity,
          title: isRest
            ? '靜坐呼吸放鬆'
            : getIntensityLabel(decision.recommendedIntensity, true),
          durationMinutes: isRest ? 15 : decision.recommendedDurationMinutes,
          focus: decision.wasDowngraded
            ? '避開緊繃關節負重，以修復與舒緩為主'
            : '觀察身體當下感受，順著呼吸延展',
          isAdjustedByRedLine: decision.wasDowngraded,
        };
      }

      const isMainPractice = practiceOffsets.includes(idx);
      if (isMainPractice) {
        const useRestorative = decision.maxPainScore >= 4 && idx <= 2;
        const intensity: WorkoutIntensity = useRestorative
          ? 'yoga_restorative'
          : preferred;
        return {
          dayOffset: idx,
          dayLabel: d.dayLabel,
          date: d.date,
          intensity,
          title: getIntensityLabel(intensity, true),
          durationMinutes: useRestorative ? 35 : comfortDuration,
          focus: useRestorative
            ? '關節緩衝期：以輔助磚與仰臥伸展替代撐體'
            : '主練習日：穩定核心呼吸、不聳肩不勉強壓關節',
          isAdjustedByRedLine: useRestorative,
        };
      }

      const isGentleStretch = idx === 2 || idx === 5;
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: isGentleStretch ? 'yoga_restorative' : 'rest',
        title: isGentleStretch ? '睡前 15 分肩頸下背伸展' : '完全休息日',
        durationMinutes: isGentleStretch ? 15 : 0,
        focus: isGentleStretch
          ? '釋放整天久坐緊繃，幫助夜間深層睡眠'
          : '讓肌筋膜自然修復，多補充水分',
        isAdjustedByRedLine: false,
      };
    });
  }

  if (
    profile.personaId === 'brisk_walking' ||
    profile.personaId === 'slow_jogging' ||
    profile.personaId === 'wellness_starter'
  ) {
    const isWalk = profile.personaId === 'brisk_walking';
    const isSJ = profile.personaId === 'slow_jogging';
    const baseIntensity: WorkoutIntensity = isWalk
      ? 'walk_brisk'
      : isSJ
      ? 'slow_jog'
      : decision.starterUpgrade?.recommendedTarget === 'slow_jogging'
      ? 'slow_jog_interval'
      : 'walk_brisk';
    const targetDays = Number(profile.onboardingAnswers.weekly_days ?? 3);
    const activeOffsets =
      targetDays <= 2
        ? [0, 3]
        : targetDays === 3
        ? [0, 2, 5]
        : targetDays === 4
        ? [0, 2, 4, 6]
        : [0, 1, 3, 4, 6];

    return dates.map((d, idx) => {
      if (idx === 0) {
        return {
          dayOffset: idx,
          dayLabel: d.dayLabel,
          date: d.date,
          intensity: decision.recommendedIntensity,
          title: getIntensityLabel(decision.recommendedIntensity, true),
          durationMinutes: decision.recommendedDurationMinutes,
          focus: decision.wasDowngraded
            ? '依安全紅線自動調整，先以舒適與保護關節優先'
            : isSJ
            ? '開啟 180 節拍器、前腳掌輕落地，全程不喘可聊天'
            : '抬頭挺胸自然擺臂，以微出汗不勉強的步速完成',
          isAdjustedByRedLine: decision.wasDowngraded,
        };
      }

      if (activeOffsets.includes(idx)) {
        const clamped = decision.maxPainScore >= 4 && idx === 1;
        const intensity: WorkoutIntensity = clamped ? 'rest' : baseIntensity;
        const mins = clamped
          ? 0
          : Math.min(
              comfortDuration,
              profile.personaId === 'wellness_starter'
                ? 20
                : isSJ
                ? 30
                : 40
            );
        return {
          dayOffset: idx,
          dayLabel: d.dayLabel,
          date: d.date,
          intensity,
          title: getIntensityLabel(intensity, true),
          durationMinutes: mins,
          focus: clamped
            ? '前一日局部不適達警戒，順延為安心休養日'
            : isSJ
            ? '小步高步頻、膝蓋微彎保持彈性，看劇就能完成'
            : isWalk
            ? '平地規律健走，走完記得伸展小腿與足底'
            : '無痛輕鬆動，穩定累積 6 次即可解鎖升級！',
          isAdjustedByRedLine: clamped,
        };
      }

      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: 'rest',
        title: '輕鬆伸展・足底與小腿放鬆',
        durationMinutes: 0,
        focus: '給足底筋膜與膝蓋修復時間，明天更有精神',
        isAdjustedByRedLine: false,
      };
    });
  }

  if (profile.personaId === 'beginner_returner') {
    const stage = String(
      profile.onboardingAnswers.runner_stage ?? 'pure_beginner'
    );
    const isPureBeginner = stage === 'pure_beginner';
    const baseIntensity: WorkoutIntensity = isPureBeginner
      ? 'run_walk'
      : 'easy';
    const runOffsets =
      weeklyDays <= 2 ? [1, 4] : weeklyDays === 3 ? [0, 2, 5] : [0, 2, 4, 6];

    return dates.map((d, idx) => {
      if (idx === 0) {
        return {
          dayOffset: idx,
          dayLabel: d.dayLabel,
          date: d.date,
          intensity: decision.recommendedIntensity,
          title: getIntensityLabel(decision.recommendedIntensity, true),
          durationMinutes: decision.recommendedDurationMinutes,
          focus: decision.wasDowngraded
            ? '依今日狀態啟動安全保護，不勉強撐完'
            : '維持能輕鬆聊天的節奏，平安打卡完成',
          isAdjustedByRedLine: decision.wasDowngraded,
        };
      }

      if (runOffsets.includes(idx)) {
        const clampedByPain = decision.maxPainScore >= 4 && idx === 1;
        const intensity: WorkoutIntensity = clampedByPain
          ? 'rest'
          : baseIntensity;
        return {
          dayOffset: idx,
          dayLabel: d.dayLabel,
          date: d.date,
          intensity,
          title: getIntensityLabel(intensity, true),
          durationMinutes: clampedByPain ? 0 : comfortDuration,
          focus: clampedByPain
            ? '前一日局部痠痛達紅線，順延為休養日'
            : isPureBeginner
            ? '跑 1 分走 2 分交替，建立膝蓋與腳踝耐受'
            : '穩定輕鬆慢跑，嚴禁加速衝刺',
          isAdjustedByRedLine: clampedByPain,
        };
      }

      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: 'rest',
        title: '輕鬆休跑・快走或伸展',
        durationMinutes: 0,
        focus: '跑一天休一天，讓關節與肌腱完整修復',
        isAdjustedByRedLine: false,
      };
    });
  }

  // Advanced Runner 7-day adaptive template（嚴格對應實際星期幾與使用者排課偏好）
  const runnerPrefs = readRunnerSchedulePreferences(profile);
  const preferredLongRunDay = runnerPrefs.longRunWeekday ?? 6;
  const hasExplicitQualityDays = runnerPrefs.qualityWeekdays.length > 0;
  let weekdayQualityAssigned = false;

  return dates.map((d, idx) => {
    const constraint = getDateScheduleConstraint(d.date, d.weekday, runnerPrefs);

    if (
      constraint.kind === 'fixed_rest' ||
      constraint.kind === 'blocked_rest' ||
      constraint.kind === 'post_race_rest'
    ) {
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: 'rest',
        title:
          constraint.kind === 'blocked_rest'
            ? constraint.event.label
            : constraint.kind === 'post_race_rest'
            ? '賽後完全恢復休跑'
            : '固定休息日（完全休跑）',
        durationMinutes: 0,
        focus: '依排課條件安排完全休跑，專注伸展與補眠',
        isAdjustedByRedLine: constraint.kind === 'post_race_rest',
      };
    }

    if (constraint.kind === 'race') {
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: (constraint.event.distanceKm ?? 21.1) <= 10 ? 'tempo' : 'long_run',
        title: `🏆 ${constraint.event.label}`,
        durationMinutes: 100,
        distanceKm: constraint.event.distanceKm ?? 21.1,
        focus: '前段保守起跑不爆衝，後段依體感穩定巡航',
        isAdjustedByRedLine: false,
      };
    }

    if (constraint.kind === 'pre_race_taper') {
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: 'easy',
        title:
          constraint.daysUntil === 1 ? '賽前開腿輕鬆跑' : '賽前減量輕鬆跑',
        durationMinutes: constraint.daysUntil === 1 ? 20 : 30,
        focus: `距賽事剩 ${constraint.daysUntil} 天，短程輕鬆活動保持彈性`,
        isAdjustedByRedLine: true,
      };
    }

    if (idx === 0) {
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: decision.recommendedIntensity,
        title: getIntensityLabel(decision.recommendedIntensity, false),
        durationMinutes: decision.recommendedDurationMinutes,
        focus: decision.wasDowngraded
          ? '已由安全紅線強制降階，嚴禁追加強度'
          : '依今日雙層檢核執行，維持穩定節奏',
        isAdjustedByRedLine: decision.wasDowngraded,
      };
    }

    // 偏好長距離日（預設週六；若處於紅燈或痠痛警戒則自動降量）
    if (d.weekday === preferredLongRunDay) {
      const reduced = decision.statusLevel === 'red' || decision.maxPainScore >= 4;
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: reduced ? 'easy' : 'long_run',
        title: reduced ? '降量長距離輕鬆跑' : '長距離有氧耐力跑',
        durationMinutes: reduced ? 40 : 75,
        focus: reduced
          ? '近期曾觸發紅線，長距離先以低衝擊有氧保護關節'
          : '嚴格守住 +10% 週跑量上限，穩定維持有氧配速',
        isAdjustedByRedLine: reduced,
      };
    }

    // 若使用者未自訂固定休息日，預設週日與週一為恢復休跑日
    if (
      runnerPrefs.fixedRestWeekdays.length === 0 &&
      (d.weekday === 0 || d.weekday === 1)
    ) {
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: 'rest',
        title: d.weekday === 0 ? '週日完全恢復日' : '完全休跑／滾筒放鬆',
        durationMinutes: 0,
        focus: '針對重點盯防肌群伸展與補眠，控管總里程負荷',
        isAdjustedByRedLine: false,
      };
    }

    if (idx === 1 && decision.wasDowngraded) {
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: 'easy',
        title: '降階緩衝輕鬆跑',
        durationMinutes: 30,
        focus: '觀察昨日痠痛部位是否降至 ≤ 2 分再評估恢復強度',
        isAdjustedByRedLine: true,
      };
    }

    // 固定品質課表日（或預設週二～週四排一次節奏跑）
    const isQualityDay = hasExplicitQualityDays
      ? runnerPrefs.qualityWeekdays.includes(d.weekday)
      : !weekdayQualityAssigned &&
        (d.weekday === 2 || d.weekday === 3 || d.weekday === 4);

    if (isQualityDay) {
      weekdayQualityAssigned = true;
      const blockedByPain = decision.maxPainScore >= 4;
      return {
        dayOffset: idx,
        dayLabel: d.dayLabel,
        date: d.date,
        intensity: blockedByPain ? 'easy' : 'tempo',
        title: blockedByPain ? '保守有氧輕鬆跑' : '節奏跑（閾值控制）',
        durationMinutes: 45,
        focus: blockedByPain
          ? '本週曾觸發傷痛紅線，暫緩質量課表'
          : '僅在當日體感全部位 ≤ 2 分時執行，嚴守目標配速帶',
        isAdjustedByRedLine: blockedByPain,
      };
    }

    return {
      dayOffset: idx,
      dayLabel: d.dayLabel,
      date: d.date,
      intensity: 'easy',
      title: '有氧輕鬆恢復跑',
      durationMinutes: 35,
      focus: '高步頻小步幅，促進下肢循環與有氧打底',
      isAdjustedByRedLine: false,
    };
  });
}

export function buildFallbackAiReview(
  profile: UserProfile,
  todayCheckin: DailyCheckin | null,
  recentWorkouts: WorkoutLog[],
  decision: ExtendedDailyDecision,
  referenceDate: Date = new Date(),
  clientToday?: string
): AiCoachReview {
  const dates = buildNext7DaysDates(referenceDate, clientToday);
  const { alertParts } = extractHighestPain(todayCheckin?.painMap);
  const topSorePart = alertParts[0];
  const isYoga = profile.personaId === 'yoga_mindful';
  const isBeginner = profile.personaId === 'beginner_returner';
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';
  const isStarter = profile.personaId === 'wellness_starter';

  let coachHeadline = decision.headline;
  let dailyReview = '';
  let injuryPreventionTip = '';
  const tomorrowAdjustment = decision.subtext;

  if (isYoga) {
    if (decision.wasDowngraded && topSorePart) {
      const partName = getBodyPartLabel(topSorePart.part);
      coachHeadline = `${partName}需要喘息，今天改走溫和修復`;
      dailyReview = `你今天回報${partName}不適達 ${topSorePart.score}/5 分${
        todayCheckin && todayCheckin.lifeStress >= 4 ? '，加上近期生活壓力偏高' : ''
      }。瑜珈的核心是傾聽身體而不是硬撐體式，系統已幫你避開高負重撐體，把焦點拉回舒緩與呼吸。`;
      injuryPreventionTip =
        topSorePart.part === 'wrist'
          ? '手腕照護：近期避開下犬式與平板撐，可改用「前臂海豚式」或墊毛巾／瑜珈磚減少手腕背屈壓力。'
          : topSorePart.part === 'lower_back'
          ? '下背照護：避開深度後彎與直腿前彎，前彎時務必微彎膝蓋，並可用嬰兒式搭配腹式呼吸放鬆腰椎。'
          : `照護提醒：${partName}緊繃時切忌用力拉到刺痛，停留於「微痠但不屏氣」的 6 成伸展幅度即可。`;
    } else {
      coachHeadline = '順應生活步調，溫柔維持每週練習節奏';
      dailyReview = todayCheckin
        ? `今天整體身體回饋平穩（睡眠 ${todayCheckin.sleepQuality}/5、壓力 ${todayCheckin.lifeStress}/5），本週已完成 ${decision.weeklySessionCount} 次練習。照著自己的呼吸節奏，穩定感受身體開展就很棒。`
        : `目前本週已完成 ${decision.weeklySessionCount} 次練習。練習前花 10 秒記錄手腕、下背與睡眠狀態，能幫助系統更精準避開代償疲勞。`;
      injuryPreventionTip =
        '防代償提醒：所有體式都以「肩膀遠離耳朵、呼吸順暢不憋氣」為基準，感覺緊繃就使用瑜珈磚或輔具協助。';
    }
  } else if (isSlowJog || isWalking || isStarter) {
    if (decision.wasDowngraded) {
      coachHeadline = '先保護足底與關節，輕鬆調整就是進步';
      dailyReview = `系統偵測到安全紅線提醒（${
        decision.triggeredRedLines[0]?.title ?? '身體疲勞保護'
      }）。放慢步調或休息一天，能讓足底、阿基里斯腱與膝蓋安全恢復。`;
      injuryPreventionTip = isSlowJog
        ? '超慢跑護足原則：切記不要刻意踮腳尖過高、膝蓋微彎保持彈性；室內建議穿緩震鞋或加厚瑜珈墊，結束後用網球或滾筒放鬆足底與小腿。'
        : '護關節原則：健走時採腳跟先落地再順勢推蹬，選擇吸震鞋款，若足底或膝蓋有刺痛就立即停下來伸展。';
    } else {
      coachHeadline = isSlowJog
        ? '180 步頻微笑開跑，不痠不喘最持久'
        : isWalking
        ? '穩健步伐累積活力，今天也平安打卡！'
        : `新手養成第 ${decision.starterUpgrade?.completedSessions ?? 0} / 6 次，穩穩前進！`;
      dailyReview = `目前本週已完成 ${decision.weeklySessionCount} 次練習${
        decision.weeklySteps > 0 ? `（累積 ${decision.weeklySteps.toLocaleString()} 步）` : ''
      }。保持「能輕鬆講完整句子、隔天不鐵腿」的節奏，最容易長久養成好習慣。`;
      injuryPreventionTip = isSlowJog
        ? '180 步頻口訣：小步幅、輕落地、不喘氣！若在客廳練習建議墊厚墊或穿鞋，跑完務必弓箭步伸展小腿與阿基里斯腱各 30 秒。'
        : '健走保養：收操時伸展小腿肚與大腿後側，並輕柔拉伸足底筋膜，讓隔天腳步依舊輕盈。';
    }
  } else if (isBeginner) {
    if (decision.wasDowngraded) {
      coachHeadline = '先保護關節，平安休息也是進步';
      dailyReview = `系統偵測到安全紅線提醒（${
        decision.triggeredRedLines[0]?.title ?? '身體疲勞保護'
      }）。剛建立跑步習慣時，避開受傷比多跑一天重要十倍，今天安心調整節奏就好。`;
      injuryPreventionTip = topSorePart
        ? `針對「${getBodyPartLabel(topSorePart.part)}」：今日以輕柔伸展與溫敷舒緩為主，待日常走路完全無不適再恢復跑走交替。`
        : '防受傷原則：跑步時維持小步幅、輕落地，隨時允許自己切回快走，不要跟呼吸硬拚。';
    } else {
      coachHeadline = `第 ${decision.currentWeek} 週穩健前進，完成就是滿分`;
      dailyReview = `你目前處於安全建立期，本週已完成 ${decision.weeklySessionCount} 次運動，最近 ${recentWorkouts.length} 筆紀錄都幫系統更懂你的節奏。維持輕鬆、不勉強的步調就能無痛進步。`;
      injuryPreventionTip =
        '暖身與收操：出門前先快走 5 分鐘喚醒膝蓋與小腿，結束後伸展小腿後側與大腿前側各 30 秒，大幅降低隔天鐵腿感。';
    }
  } else {
    // Advanced runner
    if (decision.hrvOverriddenByPain && topSorePart) {
      const partName = getBodyPartLabel(topSorePart.part);
      coachHeadline = `紅線攔截：${partName}警訊已覆蓋手錶高 HRV`;
      dailyReview = `雖然手錶清晨 HRV 達 ${todayCheckin?.watchHrvMs} ms 顯示心肺恢復良好，但你的${partName}痠痛達 ${topSorePart.score}/5 分。這正是純看手錶最容易帶傷爆掉的盲區，系統已強制攔截明日強度課表。`;
      injuryPreventionTip = `針對${partName}：未來 48 小時嚴禁速度與爬坡刺激，改採低衝擊循環恢復並觀察隔日晨起壓痛是否降回 ≤ 2 分。`;
    } else if (decision.wasDowngraded) {
      coachHeadline = '觸發訓練紅線，明日自動降階控管負荷';
      dailyReview = `本週已累積 ${decision.weeklyDistanceKm} km（+10% 上限 ${decision.maxSafeWeeklyKm} km），結合今日體感與生活壓力狀態，系統判定不宜執行高強度刺激，已預先幫你踩煞車。`;
      injuryPreventionTip =
        '負荷控管提醒：生活高壓與缺眠同樣消耗神經修復資源，降階輕鬆跑能保留有氧適應同時大幅降低傷病機率。';
    } else {
      coachHeadline = '心肺與局部體感同步綠燈，穩守 10% 安全帶';
      dailyReview = `目前本週累積 ${decision.weeklyDistanceKm} km，仍在 +10% 安全上限（${decision.maxSafeWeeklyKm} km）內，且未觸發局部傷痛紅線。可依規劃執行訓練，同時持續透過 10 秒體感追蹤敏感部位。`;
      injuryPreventionTip =
        '品質維持建議：課表前 10 分鐘動態暖身並檢視重點盯防部位，若熱身後不適分數不降反升，務必當場轉為輕鬆跑。';
    }
  }

  const rawPlan = buildFallbackSevenDayPlan(profile, decision, dates);
  const safePlan = clampSevenDayPlan(
    rawPlan,
    profile,
    decision,
    dates,
    recentWorkouts
  );

  const todayPlan = safePlan[0];
  const tomorrowPlan = safePlan[1];
  let dailyNutritionTip = '';

  if (decision.maxPainScore >= 4) {
    dailyNutritionTip =
      '局部痠痛修復期：今日多攝取優質蛋白（魚肉、豆腐、無糖豆漿、雞蛋）搭配富含 Omega-3（鮭魚／鯖魚）與維生素 C（芭樂、奇異果）的原型食物，減少油炸甜食並補滿水分，幫助肌腱消炎修復。';
  } else if (profile.personaId === 'advanced_runner') {
    if (todayPlan?.specialTag === '路跑賽事') {
      dailyNutritionTip =
        '賽事日補給：開跑前 2–3 小時吃低渣易消化碳水（三角飯糰或吐司）；賽中超過 75 分鐘每 40 分鐘補 1 包能量膠配水與電解質；完賽 30 分鐘內盡快補充碳水＋20–30g 蛋白質加速修復。';
    } else if (
      todayPlan?.specialTag === '賽前減量' ||
      tomorrowPlan?.specialTag === '路跑賽事'
    ) {
      dailyNutritionTip =
        '賽前補碳提醒：今明兩天可適度提高白飯、烏龍麵、地瓜等易消化碳水比例並多補水，避開生冷麻辣與過多高纖油炸，把肌肝醣穩穩存滿上起跑線。';
    } else if (
      todayPlan?.intensity === 'tempo' ||
      todayPlan?.intensity === 'interval' ||
      todayPlan?.intensity === 'long_run'
    ) {
      dailyNutritionTip =
        '強度／長距離日補給：課表前 90 分鐘可吃飯糰或香蕉補足肝醣；跑後 30 分鐘內補充「碳水＋蛋白（如無糖豆漿＋香蕉＋茶葉蛋）」與電解質水，縮短下肢修復時間。';
    } else {
      dailyNutritionTip =
        '輕鬆／恢復日飲食：以均衡原型食物與足量蛋白質為主，不必刻意暴補碳水；日常維持「體重 × 35 ml」分次補水，若睡眠偏弱可於晚餐補充深綠蔬菜與堅果（鎂）助眠。';
    }
  } else if (profile.personaId === 'yoga_mindful') {
    dailyNutritionTip =
      todayCheckin && (todayCheckin.sleepQuality <= 2 || todayCheckin.lifeStress >= 4)
        ? '舒壓助眠飲食：練習前 2 小時保持輕食不脹氣，結束後喝杯溫開水或無糖溫豆漿／洋甘菊茶，晚餐多吃深綠蔬菜、毛豆或芝麻補鎂，幫自律神經安穩入睡。'
        : '瑜珈輕盈補給：上墊前 2 小時避免大餐以免扭轉不適，練習後喝 250 ml 溫水並搭配溫熱原型食物（蒸蛋、豆腐、燙青菜），延續身心輕盈感。';
  } else if (profile.personaId === 'brisk_walking') {
    dailyNutritionTip =
      '健走控糖餐盤：正餐採「先青菜 → 再豆魚蛋肉 → 最後全穀飯」順序，飯後 15–20 分鐘出門快走穩糖最有感；走完喝白開水或無糖豆漿即可，避免含糖飲料抵銷消耗。';
  } else if (profile.personaId === 'slow_jogging') {
    dailyNutritionTip =
      '超慢跑輕補給：飯後間隔 45–60 分鐘再跑避免晃胃，室內冷氣房也記得每 15 分鐘抿口溫水；日常多吃香蕉、毛豆、深綠蔬菜補鉀與鎂，有效預防小腿緊繃抽筋。';
  } else {
    dailyNutritionTip =
      '安心入門飲食：運動前微餓可吃半根香蕉防頭暈，30 分鐘內運動喝白開水即可不需運動飲料；結束後正常吃均衡正餐或超商「無糖豆漿＋茶葉蛋」溫和修復肌肉。';
  }

  // 若使用者已選填體重或運動時段，自動加上專屬量化補水／蛋白／時段提醒
  const bio = readPersonalBio(profile);
  const bioMetrics = computePersonalBioMetrics(bio);
  const personalAddons: string[] = [];
  if (bioMetrics.dailyWaterMinMl && bioMetrics.dailyWaterMaxMl) {
    personalAddons.push(
      `依你的體重，今日建議總飲水約 ${bioMetrics.dailyWaterMinMl.toLocaleString()}–${bioMetrics.dailyWaterMaxMl.toLocaleString()} ml`
    );
  }
  if (bioMetrics.dailyProteinMinG && bioMetrics.dailyProteinMaxG) {
    personalAddons.push(
      `每日蛋白質目標約 ${bioMetrics.dailyProteinMinG}–${bioMetrics.dailyProteinMaxG} g`
    );
  }
  if (bio.preferredWorkoutTime === 'night') {
    personalAddons.push('晚間運動請避開咖啡因並以溫熱好消化輕食收尾');
  } else if (bio.preferredWorkoutTime === 'morning') {
    personalAddons.push('晨練前先喝 200 ml 溫水再出門更順暢');
  }
  if (personalAddons.length > 0) {
    dailyNutritionTip = `${dailyNutritionTip}（${personalAddons.join('；')}。）`;
  }

  return {
    source: 'rule_engine_fallback',
    modelName: 'deterministic-coach-v1',
    generatedAt: new Date().toISOString(),
    coachHeadline,
    dailyReview,
    injuryPreventionTip,
    dailyNutritionTip,
    tomorrowAdjustment,
    sevenDayPlan: safePlan,
  };
}

export async function generateAiCoachReview(params: {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  decision: ExtendedDailyDecision;
  referenceDate?: Date;
  clientToday?: string;
}): Promise<{ review: AiCoachReview; debugStatus: string }> {
  const { profile, todayCheckin, recentWorkouts, decision, clientToday } = params;
  const referenceDate = params.referenceDate ?? new Date();
  const datesNext7Days = buildNext7DaysDates(referenceDate, clientToday);

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    console.warn('[AI Review] GEMINI_API_KEY 未設定或格式無效，使用安全規則模式');
    return {
      review: buildFallbackAiReview(
        profile,
        todayCheckin,
        recentWorkouts,
        decision,
        referenceDate,
        clientToday
      ),
      debugStatus: 'missing_api_key',
    };
  }

  const systemInstruction = buildSystemInstruction(profile);
  const userPrompt = buildUserPrompt({
    profile,
    todayCheckin,
    recentWorkouts,
    decision,
    datesNext7Days,
  });

  let lastDebugStatus = 'unknown_error';
  const attempts = [...GEMINI_ATTEMPTS];
  let triedAutoDiscovery = false;

  for (let i = 0; i < attempts.length; i++) {
    const { model, disableThinking } = attempts[i];
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.4,
        responseMimeType: 'application/json',
      };
      if (disableThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemInstruction }],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: userPrompt }],
              },
            ],
            generationConfig,
          }),
          signal: AbortSignal.timeout(22000),
        }
      );

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        lastDebugStatus = `${model}_http_${response.status}`;
        console.error(
          `[AI Review] Gemini ${model} 回傳錯誤 ${response.status}:`,
          errBody.slice(0, 400)
        );
        // 若遇 Google 伺服器短暫高負載 (503)，先快速切下一個最新備援模型（如 gemini-3.5-flash-lite）
        if (i === attempts.length - 1 && !triedAutoDiscovery) {
          triedAutoDiscovery = true;
          const discovered = await discoverFallbackFlashModel(apiKey);
          if (discovered && !attempts.some((a) => a.model === discovered)) {
            attempts.push({ model: discovered, disableThinking: false });
          }
        }
        continue;
      }

      const payload = (await response.json()) as {
        candidates?: {
          content?: { parts?: { text?: string }[] };
        }[];
      };

      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        lastDebugStatus = `${model}_empty_response`;
        console.error(`[AI Review] Gemini ${model} 回傳內容為空`);
        continue;
      }

      const parsed = JSON.parse(stripJsonFences(rawText)) as Partial<AiCoachReview>;
      const fallback = buildFallbackAiReview(
        profile,
        todayCheckin,
        recentWorkouts,
        decision,
        referenceDate,
        clientToday
      );

      const safePlan = clampSevenDayPlan(
        Array.isArray(parsed.sevenDayPlan)
          ? parsed.sevenDayPlan
          : fallback.sevenDayPlan,
        profile,
        decision,
        datesNext7Days,
        recentWorkouts
      );

      return {
        review: {
          source: 'gemini',
          modelName: model,
          generatedAt: new Date().toISOString(),
          coachHeadline: parsed.coachHeadline?.trim() || fallback.coachHeadline,
          dailyReview: parsed.dailyReview?.trim() || fallback.dailyReview,
          injuryPreventionTip:
            parsed.injuryPreventionTip?.trim() || fallback.injuryPreventionTip,
          dailyNutritionTip:
            parsed.dailyNutritionTip?.trim() || fallback.dailyNutritionTip,
          tomorrowAdjustment:
            parsed.tomorrowAdjustment?.trim() || fallback.tomorrowAdjustment,
          sevenDayPlan: safePlan,
        },
        debugStatus: `ok_${model}`,
      };
    } catch (err) {
      lastDebugStatus = `${model}_exception`;
      console.error(
        `[AI Review] Gemini ${model} 呼叫例外:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  return {
    review: buildFallbackAiReview(
      profile,
      todayCheckin,
      recentWorkouts,
      decision,
      referenceDate,
      clientToday
    ),
    debugStatus: lastDebugStatus,
  };
}
