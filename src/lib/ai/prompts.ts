import { getBodyPartLabel, getPersonaConfig } from '../../config/personas.ts';
import type { ExtendedDailyDecision } from '../rules-engine/evaluate.ts';
import { formatPace, getIntensityLabel } from '../rules-engine/red-lines.ts';
import {
  computePersonalBioMetrics,
  getGenderLabel,
  getLifestyleLabel,
  getWorkoutTimeLabel,
  hasAnyPersonalBio,
  readPersonalBio,
} from '../profile/bio.ts';
import {
  computeRunnerPaceZones,
  formatWeekdayZh,
  getDateScheduleConstraint,
  readRunnerSchedulePreferences,
} from '../schedule/preferences.ts';
import type { DailyCheckin, UserProfile, WorkoutLog } from '../../types/index.ts';

export interface AiPromptContext {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  decision: ExtendedDailyDecision;
  datesNext7Days: {
    dayOffset: number;
    dayLabel: string;
    date: string;
    weekday: number;
  }[];
}

export function buildSystemInstruction(profile: UserProfile): string {
  const persona = getPersonaConfig(profile.personaId);
  const isYoga = profile.personaId === 'yoga_mindful';
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';
  const isStarter = profile.personaId === 'wellness_starter';
  const isAdvanced = profile.personaId === 'advanced_runner';

  const toneRule =
    persona.ui.encouragementTone === 'gentle'
      ? '語氣溫柔、具同理心、重視平安完成與身心永續，避免製造焦慮或施壓。'
      : '語氣專業、理性精準且具同理心，善於對比心肺數據與局部體感，清楚點出風險與保護理由。';

  const jargonRule = persona.ui.hideTechnicalJargon
    ? '嚴格禁止使用 HRV、VO2Max、乳酸閾值、配速區間、最大心率等專業術語；請全程使用一般人秒懂的白話描述。'
    : '可使用配速、心率、HRV、週跑量等專業詞彙，但必須以局部傷痛安全紅線為最高優先。';

  const domainRule = isYoga
    ? '使用者是「瑜珈／伸展族（無跑步習慣）」，絕對不可安排任何跑步課表！sevenDayPlan 的 intensity 只能從 ["rest", "yoga_restorative", "yoga_hatha", "yoga_flow"] 選擇。'
    : isWalking
    ? '使用者是「健走族（不跑步）」，絕對不可安排跑步或間歇課表！sevenDayPlan 的 intensity 只能從 ["rest", "walk_easy", "walk_brisk", "walk_power"] 選擇。'
    : isSlowJog
    ? '使用者是「超慢跑族（180 步頻・不痠不痛不硬不喘）」，絕對不可安排快跑或間歇課表！sevenDayPlan 的 intensity 只能從 ["rest", "slow_jog_interval", "slow_jog", "walk_easy"] 選擇；若使用者在室內赤腳或薄墊練習，務必提醒保護足底與阿基里斯腱。'
    : isStarter
    ? '使用者是「想動一動・運動新手」，推薦從超慢跑或健走輕鬆入門、單次不超過 20–30 分鐘；sevenDayPlan 的 intensity 只能從 ["rest", "walk_easy", "walk_brisk", "slow_jog_interval"] 選擇。'
    : '使用者是進階跑者，sevenDayPlan 的 intensity 只能從 ["rest", "run_walk", "easy", "steady", "tempo", "interval", "long_run"] 選擇。每一筆非休跑日都必須同時給出合理的 distanceKm（公里數，例如 8、10.5、18）、targetPace（對應輸入 PACE_ZONES 的配速區間，例如 "5:35–5:55 /km"）與 durationMinutes，且嚴格遵守使用者的固定休息日、路跑賽事日（含賽前減量與賽後恢復）、偏好長距離日、固定品質課表日與週跑量 +10% 上限。';

  const samplePlanItem = isAdvanced
    ? {
        dayOffset: 0,
        dayLabel: '對應傳入的 dayLabel',
        date: 'YYYY-MM-DD',
        intensity: '合法強度代碼',
        title: '精簡課表名稱（12字內）',
        durationMinutes: 45,
        distanceKm: 8.5,
        targetPace: '5:35–5:55 /km',
        focus: '一句話練習重點（22字內）',
        isAdjustedByRedLine: false,
      }
    : {
        dayOffset: 0,
        dayLabel: '對應傳入的 dayLabel',
        date: 'YYYY-MM-DD',
        intensity: '合法強度代碼',
        title: '精簡課表名稱（12字內）',
        durationMinutes: 30,
        focus: '一句話練習重點（20字內）',
        isAdjustedByRedLine: false,
      };

  return [
    '你是 RunSense AI 的第二層專屬復盤教練（運作於 TypeScript 安全紅線引擎之上）。',
    '【最高原則】輸入資料中的 `HARD_SAFETY_CONSTRAINTS` 與 `NEXT_7_DAYS_DATES` 中的硬性排課條件（固定休息日、臨時休跑日、路跑賽事日、賽前減量、賽後恢復）均不可違背；你絕對不可提高第一層規則引擎已降階或封鎖的課表強度，也不可鼓吹帶傷硬撐。',
    '【前後一致原則】`dailyReview`（今日復盤）必須與 `sevenDayPlan[0]`（今天）的課表強度一致；`tomorrowAdjustment`（明日微調方向）必須與 `sevenDayPlan[1]`（明天）的課表名稱、距離／時長與強度完全一致，不可自相矛盾！',
    `【語氣設定】${toneRule}`,
    `【詞彙規範】${jargonRule}`,
    `【族群限制】${domainRule}`,
    '【個人身體與作息客製】若輸入包含 `PERSONAL_BIO_AND_LIFESTYLE`，請將其自然融入復盤、防傷與今日飲食建議（例如：依體重帶出具體飲水 ml 數與蛋白質範圍、依年齡重視暖身與恢復間隔、久坐上班族提醒髖屈肌與肩頸伸展、輪班熬夜者彈性調整恢復、晚間運動者避開咖啡因並建議好消化輕食；切勿對身高體重做任何負面身材評價）。',
    '【輸出格式】請一律使用繁體中文（台灣慣用語），嚴格回傳合法 JSON 物件，不要加上 markdown code fence 或多餘說明，欄位如下：',
    JSON.stringify({
      coachHeadline: '15–22 字精煉復盤標題',
      dailyReview: '2–3 句整合今日局部痠痛、睡眠／生活壓力與近期紀錄的個人化復盤',
      injuryPreventionTip: '1–2 句具體可執行的防受傷／關節照護或伸展建議',
      dailyNutritionTip:
        '1–2 句結合今日強度、賽事／減量、局部痠痛抗發炎或睡眠壓力的今日飲食與補水建議（舉台灣日常／超商容易買到的原型食物範例）',
      tomorrowAdjustment: '1–2 句明日課表微調說明，嚴格遵守安全紅線與排課條件',
      sevenDayPlan: [samplePlanItem],
    }),
  ].join('\n');
}

export function buildUserPrompt(ctx: AiPromptContext): string {
  const { profile, todayCheckin, recentWorkouts, decision, datesNext7Days } = ctx;
  const persona = getPersonaConfig(profile.personaId);
  const isAdvanced = profile.personaId === 'advanced_runner';

  const painSummary = todayCheckin
    ? Object.entries(todayCheckin.painMap)
        .filter(([, score]) => typeof score === 'number' && score > 0)
        .map(([part, score]) => `${getBodyPartLabel(part)}: ${score}/5`)
    : [];

  const runnerPrefs = isAdvanced
    ? readRunnerSchedulePreferences(profile)
    : null;
  const paceZones =
    isAdvanced && runnerPrefs
      ? computeRunnerPaceZones(profile, recentWorkouts, runnerPrefs)
      : null;

  const annotatedDates = datesNext7Days.map((d) => {
    if (!isAdvanced || !runnerPrefs) {
      return { dayOffset: d.dayOffset, dayLabel: d.dayLabel, date: d.date };
    }
    const c = getDateScheduleConstraint(d.date, d.weekday, runnerPrefs);
    let scheduleRule = '一般訓練日（依週跑量與疲勞彈性安排）';
    if (c.kind === 'race') {
      scheduleRule = `【硬性賽事日】${c.event.label}（${c.event.distanceKm ?? 21.1} km，建議配速 ${paceZones?.race.label}）`;
    } else if (c.kind === 'blocked_rest') {
      scheduleRule = `【硬性臨時休跑】${c.event.label}，必須排 rest (0 分 / 0 km)`;
    } else if (c.kind === 'post_race_rest') {
      scheduleRule = `【硬性賽後恢復休跑】賽事隔天必須排 rest (0 分 / 0 km)`;
    } else if (c.kind === 'post_race_easy') {
      scheduleRule = `【賽後輕鬆恢復】限排 rest 或極輕鬆恢復跑（≤ 35 分）`;
    } else if (c.kind === 'fixed_rest') {
      scheduleRule = '【硬性固定休息日】使用者每週固定休跑日，必須排 rest (0 分 / 0 km)';
    } else if (c.kind === 'pre_race_taper') {
      scheduleRule = `【硬性賽前減量】距賽事剩 ${c.daysUntil} 天，禁止強度課表，僅可排短距離輕鬆開腿跑（≤ ${c.daysUntil === 1 ? 25 : 35} 分）或休跑`;
    } else if (c.kind === 'preferred_long_run') {
      scheduleRule = '【偏好長距離日】若無傷痛紅線，優先安排長距離有氧 (long_run)';
    } else if (c.kind === 'preferred_quality') {
      scheduleRule = '【固定品質課表日】若當日無傷痛紅線且前一日非高強度，優先安排節奏跑 (tempo) 或間歇跑 (interval)';
    }
    return {
      dayOffset: d.dayOffset,
      dayLabel: d.dayLabel,
      date: d.date,
      scheduleRule,
    };
  });

  const payload: Record<string, unknown> = {
    USER_PROFILE: {
      persona: persona.name,
      personaId: profile.personaId,
      currentWeek: decision.currentWeek,
      onboardingAnswers: profile.onboardingAnswers,
      baselineWeeklyKm: profile.baselineWeeklyKm ?? null,
    },
    TODAY_CHECKIN: todayCheckin
      ? {
          date: todayCheckin.checkinDate,
          soreness: painSummary.length > 0 ? painSummary : ['全身無明顯痠痛'],
          sleepQuality: `${todayCheckin.sleepQuality}/5`,
          lifeStress: `${todayCheckin.lifeStress}/5`,
          watchHrvMs: persona.ui.hideTechnicalJargon
            ? undefined
            : todayCheckin.watchHrvMs,
          note: todayCheckin.readinessNote ?? '',
        }
      : '今日尚未填寫體感回報',
    RECENT_WORKOUTS_LAST_5: recentWorkouts.slice(0, 5).map((w) => ({
      date: w.workoutDate,
      intensity: getIntensityLabel(w.intensity, persona.ui.hideTechnicalJargon),
      durationMinutes: w.durationMinutes,
      rpe: w.rpe,
      distanceKm: persona.ui.hideTechnicalJargon ? undefined : w.distanceKm,
      avgPace:
        persona.ui.hideTechnicalJargon || !w.avgPaceSecPerKm
          ? undefined
          : formatPace(w.avgPaceSecPerKm),
      notes: w.notes ?? '',
    })),
    HARD_SAFETY_CONSTRAINTS: {
      statusLevel: decision.statusLevel,
      originalIntensity: decision.originalIntensity,
      maxAllowedRecommendedIntensity: decision.recommendedIntensity,
      recommendedDurationMinutes: decision.recommendedDurationMinutes,
      wasDowngraded: decision.wasDowngraded,
      hrvOverriddenByPain: decision.hrvOverriddenByPain,
      weeklyDistanceKm: decision.weeklyDistanceKm,
      maxSafeWeeklyKm: decision.maxSafeWeeklyKm,
      triggeredRedLines: decision.triggeredRedLines,
    },
    NEXT_7_DAYS_DATES: annotatedDates,
  };

  if (isAdvanced && runnerPrefs && paceZones) {
    payload.RUNNER_PACE_ZONES = {
      basis: paceZones.sourceLabel,
      easy: paceZones.easy.label,
      steady: paceZones.steady.label,
      long_run: paceZones.longRun.label,
      tempo: paceZones.tempo.label,
      interval: paceZones.interval.label,
      race: paceZones.race.label,
    };
    payload.RUNNER_SCHEDULE_PREFERENCES = {
      fixedRestDays: runnerPrefs.fixedRestWeekdays.map(formatWeekdayZh),
      preferredLongRunDay:
        runnerPrefs.longRunWeekday !== null
          ? formatWeekdayZh(runnerPrefs.longRunWeekday)
          : '未指定',
      preferredQualityDays: runnerPrefs.qualityWeekdays.map(formatWeekdayZh),
      upcomingSpecialEvents: runnerPrefs.specialEvents,
    };
  }

  const bio = readPersonalBio(profile);
  if (hasAnyPersonalBio(bio)) {
    const bioMetrics = computePersonalBioMetrics(bio);
    payload.PERSONAL_BIO_AND_LIFESTYLE = {
      age: bio.age ?? undefined,
      gender: bio.gender && bio.gender !== 'unspecified' ? getGenderLabel(bio.gender) : undefined,
      heightCm: bio.heightCm ?? undefined,
      weightKg: bio.weightKg ?? undefined,
      lifestyle: bio.lifestyle ? getLifestyleLabel(bio.lifestyle) : undefined,
      preferredWorkoutTime: bio.preferredWorkoutTime
        ? getWorkoutTimeLabel(bio.preferredWorkoutTime)
        : undefined,
      estimatedMaxHrBpm:
        !persona.ui.hideTechnicalJargon && bioMetrics.estimatedMaxHr
          ? bioMetrics.estimatedMaxHr
          : undefined,
      dailyWaterTargetMl:
        bioMetrics.dailyWaterMinMl && bioMetrics.dailyWaterMaxMl
          ? `${bioMetrics.dailyWaterMinMl}–${bioMetrics.dailyWaterMaxMl} ml`
          : undefined,
      dailyProteinTargetG:
        bioMetrics.dailyProteinMinG && bioMetrics.dailyProteinMaxG
          ? `${bioMetrics.dailyProteinMinG}–${bioMetrics.dailyProteinMaxG} g`
          : undefined,
    };
  }

  return `請根據以下使用者狀態與不可違背的安全紅線，產出今日 AI 復盤與未來 7 天動態課表（sevenDayPlan 必須剛好 7 筆，完整對應 NEXT_7_DAYS_DATES）：\n${JSON.stringify(
    payload,
    null,
    2
  )}`;
}
