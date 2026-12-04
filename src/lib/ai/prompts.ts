import { getBodyPartLabel, getPersonaConfig } from '@/config/personas';
import type { ExtendedDailyDecision } from '@/lib/rules-engine/evaluate';
import { getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type { DailyCheckin, UserProfile, WorkoutLog } from '@/types';

export interface AiPromptContext {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  decision: ExtendedDailyDecision;
  datesNext7Days: { dayOffset: number; dayLabel: string; date: string }[];
}

export function buildSystemInstruction(profile: UserProfile): string {
  const persona = getPersonaConfig(profile.personaId);
  const isYoga = profile.personaId === 'yoga_mindful';
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';
  const isStarter = profile.personaId === 'wellness_starter';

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
    : '使用者是跑者，sevenDayPlan 的 intensity 只能從 ["rest", "run_walk", "easy", "steady", "tempo", "interval", "long_run"] 選擇。';

  return [
    '你是 RunSense AI 的第二層專屬復盤教練（運作於 TypeScript 安全紅線引擎之上）。',
    '【最高原則】輸入資料中的 `HARD_SAFETY_CONSTRAINTS` 是不可違背的硬性醫療與安全紅線，你絕對不可提高第一層規則引擎已降階或封鎖的課表強度，也不可鼓吹帶傷硬撐。',
    '【前後一致原則】`dailyReview`（今日復盤）必須與 `sevenDayPlan[0]`（今天）的課表強度一致；`tomorrowAdjustment`（明日微調方向）必須與 `sevenDayPlan[1]`（明天）的課表名稱、時長與強度完全一致，不可自相矛盾！',
    `【語氣設定】${toneRule}`,
    `【詞彙規範】${jargonRule}`,
    `【族群限制】${domainRule}`,
    '【輸出格式】請一律使用繁體中文（台灣慣用語），嚴格回傳合法 JSON 物件，不要加上 markdown code fence 或多餘說明，欄位如下：',
    JSON.stringify({
      coachHeadline: '15–22 字精煉復盤標題',
      dailyReview: '2–3 句整合今日局部痠痛、睡眠／生活壓力與近期紀錄的個人化復盤',
      injuryPreventionTip: '1–2 句具體可執行的防受傷／關節照護或伸展建議',
      tomorrowAdjustment: '1–2 句明日課表微調說明，嚴格遵守安全紅線',
      sevenDayPlan: [
        {
          dayOffset: 0,
          dayLabel: '對應傳入的 dayLabel',
          date: 'YYYY-MM-DD',
          intensity: '合法強度代碼',
          title: '精簡課表名稱（12字內）',
          durationMinutes: 30,
          focus: '一句話練習重點（20字內）',
          isAdjustedByRedLine: false,
        },
      ],
    }),
  ].join('\n');
}

export function buildUserPrompt(ctx: AiPromptContext): string {
  const { profile, todayCheckin, recentWorkouts, decision, datesNext7Days } = ctx;
  const persona = getPersonaConfig(profile.personaId);

  const painSummary = todayCheckin
    ? Object.entries(todayCheckin.painMap)
        .filter(([, score]) => typeof score === 'number' && score > 0)
        .map(([part, score]) => `${getBodyPartLabel(part)}: ${score}/5`)
    : [];

  const payload = {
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
    NEXT_7_DAYS_DATES: datesNext7Days,
  };

  return `請根據以下使用者狀態與不可違背的安全紅線，產出今日 AI 復盤與未來 7 天動態課表（sevenDayPlan 必須剛好 7 筆，完整對應 NEXT_7_DAYS_DATES）：\n${JSON.stringify(
    payload,
    null,
    2
  )}`;
}
