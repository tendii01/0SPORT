import { getBodyPartLabel, getPersonaConfig } from '../../config/personas.ts';
import {
  INTENSITY_RANK,
  calculateCurrentWeekStats,
  extractHighestPain,
  getIntensityLabel,
  getWeeksSinceStart,
} from './red-lines.ts';
import type {
  DailyCheckin,
  DailyDecision,
  RedLineViolation,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '../../types/index.ts';

export interface EvaluateDecisionInput {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  /** 原定明日（或今日）課表強度；若未提供則依族群自動給定基準課表 */
  plannedIntensity?: WorkoutIntensity;
  /** 原定課表時長（分鐘） */
  plannedDurationMinutes?: number;
  /** 進階跑者原定明日課表距離（km），用於試算是否超過 +10% 紅線 */
  plannedDistanceKm?: number;
  referenceDate?: Date;
}

export interface ExtendedDailyDecision extends DailyDecision {
  statusLevel: 'green' | 'amber' | 'red';
  headline: string;
  subtext: string;
  currentWeek: number;
  weeklyDistanceKm: number;
  maxSafeWeeklyKm: number | null;
  weeklySessionCount: number;
  maxPainScore: number;
  hrvOverriddenByPain: boolean;
}

function lowerIntensity(
  current: WorkoutIntensity,
  target: WorkoutIntensity
): WorkoutIntensity {
  return INTENSITY_RANK[target] < INTENSITY_RANK[current] ? target : current;
}

/**
 * 第一層確定性安全紅線規則引擎（Pure TypeScript，無副作用）
 * -----------------------------------------------------------------
 * 所有結果皆為不可妥協之硬性安全護欄；Phase 3 的 Gemini API 僅能在
 * 本引擎輸出的 `recommendedIntensity` 與 `recommendedDurationMinutes`
 * 範圍內進行語氣潤飾與個人化復盤建議。
 */
export function evaluateDailyDecision(
  input: EvaluateDecisionInput
): ExtendedDailyDecision {
  const { profile, todayCheckin, recentWorkouts } = input;
  const referenceDate = input.referenceDate ?? new Date();
  const persona = getPersonaConfig(profile.personaId);
  const redLines = persona.safetyRedLines;
  const hideJargon = persona.ui.hideTechnicalJargon;
  const isYoga = profile.personaId === 'yoga_mindful';

  const currentWeek = getWeeksSinceStart(profile.planStartDate, referenceDate);
  const weekStats = calculateCurrentWeekStats(recentWorkouts, referenceDate);

  const runnerStage = String(
    profile.onboardingAnswers.runner_stage ?? 'pure_beginner'
  );
  const preferredYogaStyle = (String(
    profile.onboardingAnswers.preferred_yoga_style ?? 'yoga_hatha'
  ) || 'yoga_hatha') as WorkoutIntensity;

  const comfortDuration = Number(
    profile.onboardingAnswers.comfort_duration ?? (isYoga ? 60 : 25)
  );

  // 預設原定課表強度與時長
  const defaultPlannedIntensity: WorkoutIntensity = isYoga
    ? preferredYogaStyle
    : profile.personaId === 'beginner_returner'
    ? runnerStage === 'pure_beginner'
      ? 'run_walk'
      : 'easy'
    : 'tempo';

  const originalIntensity = input.plannedIntensity ?? defaultPlannedIntensity;
  const originalDuration =
    input.plannedDurationMinutes ??
    (profile.personaId === 'advanced_runner' ? 45 : comfortDuration);

  let recommendedIntensity: WorkoutIntensity = originalIntensity;
  let recommendedDurationMinutes: number = originalDuration;
  const triggeredRedLines: RedLineViolation[] = [];

  // =========================================================================
  // 紅線 1：零基礎純新手前 2 週強制跑走交替
  // =========================================================================
  if (
    profile.personaId === 'beginner_returner' &&
    runnerStage === 'pure_beginner' &&
    redLines.pureBeginnerRunWalkOnlyWeeks &&
    currentWeek <= redLines.pureBeginnerRunWalkOnlyWeeks
  ) {
    if (INTENSITY_RANK[recommendedIntensity] > INTENSITY_RANK.run_walk) {
      recommendedIntensity = 'run_walk';
      recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 30);
      triggeredRedLines.push({
        ruleId: 'pure_beginner_run_walk_only',
        severity: 'downgrade',
        title: `純新手前 ${redLines.pureBeginnerRunWalkOnlyWeeks} 週強制跑走交替`,
        reason: `目前為計畫第 ${currentWeek} 週，肌腱與關節仍在適應跑步衝擊，暫不適合連續慢跑或高強度訓練。`,
        actionTaken: '系統已將課表鎖定為「跑走交替」，確保無痛建立習慣。',
      });
    }
  }

  // =========================================================================
  // 紅線 2：回鍋族前 4 週禁止間歇跑
  // =========================================================================
  if (
    profile.personaId === 'beginner_returner' &&
    runnerStage === 'returner' &&
    redLines.returnerNoIntervalsWeeks &&
    currentWeek <= redLines.returnerNoIntervalsWeeks
  ) {
    if (
      recommendedIntensity === 'interval' ||
      recommendedIntensity === 'tempo'
    ) {
      recommendedIntensity = 'easy';
      triggeredRedLines.push({
        ruleId: 'returner_no_intervals',
        severity: 'block',
        title: `回鍋族前 ${redLines.returnerNoIntervalsWeeks} 週禁止間歇跑`,
        reason: `停跑回鍋的第 ${currentWeek} 週心肺常比肌腱恢復得快，過早加入間歇衝刺極易引發小腿或膝蓋拉傷。`,
        actionTaken: '系統已封鎖高強度間歇，強制降階為「無壓輕鬆慢跑」。',
      });
    }
  }

  // =========================================================================
  // 紅線 3：進階跑者週跑量增幅不可超過 10%
  // =========================================================================
  let maxSafeWeeklyKm: number | null = null;
  if (
    profile.personaId === 'advanced_runner' &&
    redLines.maxWeeklyVolumeIncreasePct
  ) {
    const baselineKm =
      profile.baselineWeeklyKm ??
      Number(profile.onboardingAnswers.current_weekly_km ?? 40);
    maxSafeWeeklyKm =
      Math.round(
        baselineKm * (1 + redLines.maxWeeklyVolumeIncreasePct / 100) * 10
      ) / 10;

    const plannedKm = input.plannedDistanceKm ?? 8;
    const projectedKm =
      Math.round((weekStats.weeklyDistanceKm + plannedKm) * 10) / 10;

    if (weekStats.weeklyDistanceKm >= maxSafeWeeklyKm) {
      recommendedIntensity = lowerIntensity(recommendedIntensity, 'rest');
      recommendedDurationMinutes = 0;
      triggeredRedLines.push({
        ruleId: 'weekly_volume_cap_exceeded',
        severity: 'block',
        title: `週跑量已達 +${redLines.maxWeeklyVolumeIncreasePct}% 安全上限`,
        reason: `本週已累積 ${weekStats.weeklyDistanceKm} km，超過以基準 ${baselineKm} km 計算的安全上限 ${maxSafeWeeklyKm} km。`,
        actionTaken: '強制安排完全休跑或核心伸展，防止累積性疲勞傷病。',
      });
    } else if (projectedKm > maxSafeWeeklyKm) {
      const remainingSafeKm = Math.max(
        0,
        Math.round((maxSafeWeeklyKm - weekStats.weeklyDistanceKm) * 10) / 10
      );
      recommendedIntensity = lowerIntensity(recommendedIntensity, 'easy');
      recommendedDurationMinutes = Math.max(
        15,
        Math.min(recommendedDurationMinutes, Math.round(remainingSafeKm * 6))
      );
      triggeredRedLines.push({
        ruleId: 'weekly_volume_cap_projected',
        severity: 'downgrade',
        title: `明日課表將觸碰週跑量 +${redLines.maxWeeklyVolumeIncreasePct}% 紅線`,
        reason: `若執行原定 ${plannedKm} km，本週總跑量將達 ${projectedKm} km（上限 ${maxSafeWeeklyKm} km）。`,
        actionTaken: `將課表降階為輕鬆跑，並建議將距離收斂在 ${remainingSafeKm} km 以內。`,
      });
    }
  }

  // =========================================================================
  // 紅線 4（核心定位）：任一部位痠痛 >= 4 分強制降階或休跑（含瑜珈手腕／下背保護）
  // =========================================================================
  const { maxScore: maxPainScore, alertParts } = extractHighestPain(
    todayCheckin?.painMap
  );
  const painThreshold = redLines.painDowngradeThreshold;
  const highPainParts = alertParts.filter((item) => item.score >= painThreshold);
  const watchHrv = todayCheckin?.watchHrvMs ?? null;
  const watchLooksOptimal = watchHrv !== null && watchHrv >= 60;
  let hrvOverriddenByPain = false;

  if (highPainParts.length > 0) {
    const partSummary = highPainParts
      .map((p) => `${getBodyPartLabel(p.part)} (${p.score}/5)`)
      .join('、');

    const severeFatigue =
      (todayCheckin?.sleepQuality ?? 3) <= 2 ||
      (todayCheckin?.lifeStress ?? 3) >= 4;

    if (isYoga) {
      const weightBearingParts = redLines.yogaWeightBearingAvoidParts ?? [
        'wrist',
        'lower_back',
        'neck_shoulder',
      ];
      const hitWeightBearing = highPainParts.some((p) =>
        weightBearingParts.includes(p.part)
      );

      if (maxPainScore >= 5 || severeFatigue) {
        recommendedIntensity = 'rest';
        recommendedDurationMinutes = 15;
      } else {
        recommendedIntensity = 'yoga_restorative';
        recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 35);
      }

      triggeredRedLines.push({
        ruleId: hitWeightBearing
          ? 'yoga_weight_bearing_protection'
          : 'local_pain_override_hrv',
        severity: recommendedIntensity === 'rest' ? 'block' : 'downgrade',
        title: hitWeightBearing
          ? '瑜珈撐體／脊椎安全紅線觸發'
          : `局部不適 ≥ ${painThreshold} 分降階保護`,
        reason: hitWeightBearing
          ? `回報部位 ${partSummary} 達警戒值，若繼續下犬式、平板撐或深度後彎容易造成關節壓迫與代償受傷。`
          : `回報部位 ${partSummary} 已達警戒值，建議避開深度拉伸與高負重體式。`,
        actionTaken:
          recommendedIntensity === 'rest'
            ? '系統已改為「15 分鐘純呼吸靜坐或完全休息」，讓緊繃關節先充分放鬆。'
            : `系統已封鎖流瑜珈／負重撐體，降階為「修復／陰瑜珈（無手腕撐地，約 ${recommendedDurationMinutes} 分鐘）」。`,
      });
    } else {
      if (maxPainScore >= 5 || profile.personaId === 'beginner_returner') {
        recommendedIntensity = 'rest';
        recommendedDurationMinutes = 0;
      } else if (severeFatigue) {
        recommendedIntensity = 'rest';
        recommendedDurationMinutes = 0;
      } else {
        recommendedIntensity = lowerIntensity(recommendedIntensity, 'easy');
        recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 30);
      }

      if (watchLooksOptimal) {
        hrvOverriddenByPain = true;
      }

      const hrvOverrideClause = watchLooksOptimal
        ? `即使手錶清晨 HRV 達 ${watchHrv} ms（心肺恢復極佳），本系統絕不允許 HRV 覆蓋局部傷痛警訊。`
        : '局部組織已出現明確負荷警訊，強行訓練將大幅提高拉傷或發炎風險。';

      const actionText =
        recommendedIntensity === 'rest'
          ? '系統已強制將課表改為「完全休跑／舒緩伸展」，請優先冰敷或觀察不適變化。'
          : `系統已無視手錶數據，強制將明日課表降階為「${getIntensityLabel(
              recommendedIntensity,
              hideJargon
            )}（上限 ${recommendedDurationMinutes} 分鐘）」。`;

      triggeredRedLines.push({
        ruleId: 'local_pain_override_hrv',
        severity: recommendedIntensity === 'rest' ? 'block' : 'downgrade',
        title: `局部痠痛 ≥ ${painThreshold} 分安全紅線觸發`,
        reason: `回報部位 ${partSummary} 已達警戒值。${hrvOverrideClause}`,
        actionTaken: actionText,
      });
    }
  }

  // =========================================================================
  // 紅線 5：生活高壓 + 睡眠不足複合負荷保護（補足手錶盲區）
  // =========================================================================
  if (
    todayCheckin &&
    todayCheckin.lifeStress >= 4 &&
    todayCheckin.sleepQuality <= 2 &&
    recommendedIntensity !== 'rest'
  ) {
    if (isYoga) {
      if (recommendedIntensity !== 'yoga_restorative') {
        recommendedIntensity = 'yoga_restorative';
        recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 40);
        triggeredRedLines.push({
          ruleId: 'lifestyle_stress_sleep_guard',
          severity: 'downgrade',
          title: '高壓 × 睡眠不足・修復引導',
          reason: `今日生活壓力 ${todayCheckin.lifeStress}/5 且睡眠品質僅 ${todayCheckin.sleepQuality}/5，交感神經處於緊繃狀態。`,
          actionTaken:
            '已自動將練習切換為「修復／陰瑜珈與深層呼吸」，幫身體切換回副交感修復模式。',
        });
      }
    } else if (INTENSITY_RANK[recommendedIntensity] > INTENSITY_RANK.easy) {
      recommendedIntensity = 'easy';
      recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 35);
      triggeredRedLines.push({
        ruleId: 'lifestyle_stress_sleep_guard',
        severity: 'downgrade',
        title: '生活高壓 × 睡眠不足複合疲勞保護',
        reason: `今日生活壓力 ${todayCheckin.lifeStress}/5 且睡眠品質僅 ${todayCheckin.sleepQuality}/5，神經系統與修復能力偏低。`,
        actionTaken: '系統已將高強度課表降階為輕鬆有氧，讓身體先恢復元氣。',
      });
    } else if (profile.personaId === 'beginner_returner') {
      recommendedDurationMinutes = Math.max(
        15,
        Math.round(recommendedDurationMinutes * 0.8)
      );
      triggeredRedLines.push({
        ruleId: 'lifestyle_stress_sleep_guard',
        severity: 'warning',
        title: '生活疲勞微調提醒',
        reason: '昨晚睡眠偏少加上今日壓力較大，建議不要勉強自己撐完原定時間。',
        actionTaken: `已貼心將今日建議時間縮短為 ${recommendedDurationMinutes} 分鐘，動一動紓壓即可。`,
      });
    }
  }

  // =========================================================================
  // 紅線 5b（進階跑者）：手錶 HRV 偏低 (< 45 ms) 或連續兩日高強度保護（Hard/Easy 原則）
  // =========================================================================
  if (
    profile.personaId === 'advanced_runner' &&
    recommendedIntensity !== 'rest' &&
    (recommendedIntensity === 'interval' ||
      recommendedIntensity === 'tempo' ||
      recommendedIntensity === 'long_run')
  ) {
    // 檢查昨日或今日是否剛完成高強度課表
    const refMs = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    ).getTime();
    const recentHardRun = recentWorkouts.find((w) => {
      if (
        w.intensity !== 'tempo' &&
        w.intensity !== 'interval' &&
        w.intensity !== 'long_run'
      ) {
        return false;
      }
      const wDate = new Date(`${w.workoutDate.slice(0, 10)}T00:00:00`).getTime();
      const diffDays = Math.round((refMs - wDate) / (1000 * 60 * 60 * 24));
      return diffDays === 0 || diffDays === 1;
    });

    if (recentHardRun) {
      recommendedIntensity = 'easy';
      recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 40);
      triggeredRedLines.push({
        ruleId: 'consecutive_quality_guard',
        severity: 'downgrade',
        title: '高強度／恢復交替原則保護',
        reason: `近期（${recentHardRun.workoutDate}）剛完成「${getIntensityLabel(
          recentHardRun.intensity,
          false
        )}」，連續兩日執行高強度課表易降低訓練吸收率並累積疲勞。`,
        actionTaken: '系統已自動調整為「輕鬆恢復跑（約 40 分鐘）」，讓身體完整吸收訓練刺激。',
      });
    } else if (watchHrv !== null && watchHrv < 45) {
      recommendedIntensity = 'easy';
      recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 40);
      triggeredRedLines.push({
        ruleId: 'low_hrv_fatigue_guard',
        severity: 'downgrade',
        title: '清晨 HRV 偏低・心肺恢復保護',
        reason: `手錶清晨 HRV 為 ${watchHrv} ms（偏保守疲勞區間），顯示自律神經與心肺仍在代謝前次負荷。`,
        actionTaken: '系統已將今日高強度課表調整為「輕鬆跑（約 40 分鐘）」促進循環修復。',
      });
    }
  }

  const wasDowngraded =
    INTENSITY_RANK[recommendedIntensity] < INTENSITY_RANK[originalIntensity] ||
    triggeredRedLines.some(
      (r) => r.severity === 'block' || r.severity === 'downgrade'
    );

  const hasBlock = triggeredRedLines.some((r) => r.severity === 'block');
  const statusLevel: 'green' | 'amber' | 'red' = hasBlock
    ? 'red'
    : triggeredRedLines.length > 0
    ? 'amber'
    : 'green';

  let headline = '';
  let subtext = '';

  if (statusLevel === 'red') {
    headline = isYoga
      ? '已啟動關節保護：建議改為純呼吸休息'
      : '已啟動防傷保護：強制降階／休跑';
    subtext = triggeredRedLines[0]?.actionTaken ?? '請優先讓身體恢復。';
  } else if (statusLevel === 'amber') {
    headline = isYoga
      ? '安全護欄微調：切換為溫和修復瑜珈'
      : '安全紅線微調：建議降階執行';
    subtext = triggeredRedLines[0]?.actionTaken ?? '已依今日狀態調降負荷。';
  } else if (!todayCheckin) {
    headline = isYoga
      ? '尚未回報今日體感，先維持溫和練習節奏'
      : hideJargon
      ? '尚未填寫今日體感，先以安全基礎課表為主'
      : '等待今日 10 秒體感回報以完成雙層校驗';
    subtext = isYoga
      ? '花 10 秒標記手腕、下背與睡眠狀態，AI 會為你調整最適合的瑜珈強度。'
      : hideJargon
      ? '花 10 秒告訴我們身體感覺，系統會即時調整今天該跑還是該休。'
      : '完成局部痠痛與睡眠／壓力回報後，規則引擎將立即檢核明日課表是否需降階。';
  } else {
    headline = isYoga
      ? '身心狀態很穩定，享受今天的呼吸與伸展吧！'
      : hideJargon
      ? '身體狀態很棒，安心照計畫完成吧！'
      : '身心與週跑量皆在安全綠燈帶內';
    subtext = isYoga
      ? `今日適合「${getIntensityLabel(recommendedIntensity, true)}」約 ${recommendedDurationMinutes} 分鐘，留意不聳肩、不勉強壓關節。`
      : hideJargon
      ? `今日建議「${getIntensityLabel(recommendedIntensity, true)}」約 ${recommendedDurationMinutes} 分鐘，平安完成就是滿分。`
      : `安全紅線全部通過，今日最高可負荷「${getIntensityLabel(
          recommendedIntensity,
          false
        )}」；實際安排請參考下方 AI 教練整合建議。`;
  }

  return {
    originalIntensity,
    recommendedIntensity,
    wasDowngraded,
    triggeredRedLines,
    recommendedDurationMinutes,
    statusLevel,
    headline,
    subtext,
    currentWeek,
    weeklyDistanceKm: weekStats.weeklyDistanceKm,
    maxSafeWeeklyKm,
    weeklySessionCount: weekStats.weeklySessionCount,
    maxPainScore,
    hrvOverriddenByPain,
  };
}
