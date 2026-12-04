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
  StarterUpgradeProgress,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '../../types/index.ts';

export interface EvaluateDecisionInput {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  plannedIntensity?: WorkoutIntensity;
  plannedDurationMinutes?: number;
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
  weeklySteps: number;
  maxPainScore: number;
  hrvOverriddenByPain: boolean;
  starterUpgrade?: StarterUpgradeProgress;
}

function lowerIntensity(
  current: WorkoutIntensity,
  target: WorkoutIntensity
): WorkoutIntensity {
  return INTENSITY_RANK[target] < INTENSITY_RANK[current] ? target : current;
}

/**
 * 計算「想動一動・運動新手 (wellness_starter)」的推薦入門路徑與升級進度（6 次無痛練習 + 近期平均 RPE <= 6 + 今日無傷痛紅線）
 */
export function evaluateStarterUpgradeProgress(
  profile: UserProfile,
  recentWorkouts: WorkoutLog[],
  maxPainScore: number
): StarterUpgradeProgress {
  const pref = String(profile.onboardingAnswers.starter_preference ?? 'both');
  const pastDiscomfort = Array.isArray(profile.onboardingAnswers.past_discomfort)
    ? (profile.onboardingAnswers.past_discomfort as string[])
    : [];

  const hasJointSensitivity =
    pastDiscomfort.includes('knee') ||
    pastDiscomfort.includes('plantar') ||
    pastDiscomfort.includes('achilles');

  const activeWorkouts = recentWorkouts.filter(
    (w) => w.intensity !== 'rest' && w.durationMinutes > 0
  );
  const completedSessions = activeWorkouts.length;
  const targetSessions = 6;

  const lastThree = activeWorkouts.slice(0, 3);
  const recentAvgRpe =
    lastThree.length > 0
      ? Math.round(
          (lastThree.reduce((sum, w) => sum + w.rpe, 0) / lastThree.length) * 10
        ) / 10
      : null;

  const rpeComfortable = recentAvgRpe === null ? true : recentAvgRpe <= 6;
  const painFreeToday = maxPainScore < 4;

  // 若近期有記錄偏好，優先參考實際最常做的運動；否則依建檔偏好與關節敏感度推薦
  const slowJogCount = activeWorkouts.filter(
    (w) => w.intensity === 'slow_jog' || w.intensity === 'slow_jog_interval'
  ).length;
  const walkCount = activeWorkouts.filter(
    (w) =>
      w.intensity === 'walk_easy' ||
      w.intensity === 'walk_brisk' ||
      w.intensity === 'walk_power'
  ).length;

  let recommendedTarget: 'brisk_walking' | 'slow_jogging' = 'brisk_walking';
  let recommendedReason =
    '零騰空低衝擊、對膝蓋與足底最溫和，適合先穩健建立日常活動習慣。';

  if (slowJogCount > walkCount && !hasJointSensitivity) {
    recommendedTarget = 'slow_jogging';
    recommendedReason =
      '你近期最常練超慢跑且節奏穩定，升級為「超慢跑族」可解鎖專屬 180 步頻與護足課表！';
  } else if (walkCount > slowJogCount) {
    recommendedTarget = 'brisk_walking';
    recommendedReason =
      '你近期以健走為主且累積穩定，升級為「健走族」可追蹤步數目標與專屬健走進度！';
  } else if (pref === 'indoor_tv' && !hasJointSensitivity) {
    recommendedTarget = 'slow_jogging';
    recommendedReason =
      '你在室內就能跟著 180 節拍器輕鬆起步，不需出門、不喘不累最容易持續！';
  } else if (hasJointSensitivity) {
    recommendedTarget = 'brisk_walking';
    recommendedReason =
      '考量你有膝蓋或足底敏感紀錄，先從零騰空的「健走」入門最安全護關節。';
  } else if (pref === 'both') {
    recommendedTarget = 'slow_jogging';
    recommendedReason =
      '室內超慢跑搭配戶外健走彈性最高，建議先從超慢跑＋踏步交替輕鬆感受節奏。';
  }

  return {
    completedSessions,
    targetSessions,
    recentAvgRpe,
    rpeComfortable,
    painFreeToday,
    isEligible:
      completedSessions >= targetSessions && rpeComfortable && painFreeToday,
    recommendedTarget,
    recommendedReason,
  };
}

/**
 * 第一層確定性安全紅線規則引擎（Pure TypeScript，無副作用）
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
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';
  const isStarter = profile.personaId === 'wellness_starter';

  const currentWeek = getWeeksSinceStart(profile.planStartDate, referenceDate);
  const weekStats = calculateCurrentWeekStats(recentWorkouts, referenceDate);
  const { maxScore: maxPainScore, alertParts } = extractHighestPain(
    todayCheckin?.painMap
  );

  const starterUpgrade = isStarter
    ? evaluateStarterUpgradeProgress(profile, recentWorkouts, maxPainScore)
    : undefined;

  const runnerStage = String(
    profile.onboardingAnswers.runner_stage ?? 'pure_beginner'
  );
  const preferredYogaStyle = (String(
    profile.onboardingAnswers.preferred_yoga_style ?? 'yoga_hatha'
  ) || 'yoga_hatha') as WorkoutIntensity;

  const defaultComfort = isYoga
    ? 60
    : isWalking
    ? 35
    : isSlowJog
    ? 20
    : isStarter
    ? 15
    : 25;
  const comfortDuration = Number(
    profile.onboardingAnswers.comfort_duration ?? defaultComfort
  );

  // 預設原定課表強度與時長
  const defaultPlannedIntensity: WorkoutIntensity = isYoga
    ? preferredYogaStyle
    : isWalking
    ? 'walk_brisk'
    : isSlowJog
    ? String(profile.onboardingAnswers.slow_jog_stage ?? 'new_slow_jogger') ===
      'new_slow_jogger' && currentWeek <= 2
      ? 'slow_jog_interval'
      : 'slow_jog'
    : isStarter
    ? starterUpgrade?.recommendedTarget === 'slow_jogging'
      ? 'slow_jog_interval'
      : 'walk_brisk'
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
  // 紅線 2b：健走族／超慢跑族／運動新手 前 2 週防過量與「不喘紅線」
  // =========================================================================
  if (isWalking || isSlowJog || isStarter) {
    const protectionWeeks = redLines.initialProtectionWeeks ?? 2;
    const maxInitMins = redLines.initialWeeksMaxDurationMinutes;
    const isNewbieStage =
      isStarter ||
      (isWalking &&
        String(profile.onboardingAnswers.walk_stage ?? 'new_walker') ===
          'new_walker') ||
      (isSlowJog &&
        String(profile.onboardingAnswers.slow_jog_stage ?? 'new_slow_jogger') ===
          'new_slow_jogger');

    if (isNewbieStage && currentWeek <= protectionWeeks && maxInitMins) {
      if (isWalking && recommendedIntensity === 'walk_power') {
        recommendedIntensity = 'walk_brisk';
        triggeredRedLines.push({
          ruleId: 'walking_initial_protection',
          severity: 'downgrade',
          title: '健走新手前 2 週防足底過勞保護',
          reason: `目前為第 ${currentWeek} 週，一開始就快步或爬坡易引發足底筋膜與膝蓋發炎。`,
          actionTaken: `先以「規律平地健走」為主，單次控制在 ${maxInitMins} 分鐘以內。`,
        });
      }
      if (recommendedDurationMinutes > maxInitMins) {
        recommendedDurationMinutes = maxInitMins;
        triggeredRedLines.push({
          ruleId: isSlowJog
            ? 'slow_jog_initial_duration_cap'
            : isStarter
            ? 'starter_initial_duration_cap'
            : 'walking_initial_duration_cap',
          severity: 'warning',
          title: `入門前 ${protectionWeeks} 週單次時長保護（≤ ${maxInitMins} 分鐘）`,
          reason: isSlowJog
            ? '超慢跑常因邊看電視不知不覺跑太久，初期超過 30 分鐘容易引發足底或小腿緊繃。'
            : '入門階段先讓關節與足底適應，拆成早晚分段累積更安全有效。',
          actionTaken: `已貼心將今日單次上限調整為 ${maxInitMins} 分鐘。`,
        });
      }
    }

    // 超慢跑 & 運動新手「不喘紅線」：前次紀錄 RPE >= 7 代表跑太快或太勉強
    const latestActive = recentWorkouts.find(
      (w) => w.intensity !== 'rest' && w.durationMinutes > 0
    );
    if (
      (isSlowJog || isStarter) &&
      latestActive &&
      latestActive.rpe >= 7 &&
      recommendedIntensity !== 'rest'
    ) {
      if (isSlowJog || recommendedIntensity === 'slow_jog') {
        recommendedIntensity = 'slow_jog_interval';
      } else {
        recommendedIntensity = 'walk_easy';
      }
      recommendedDurationMinutes = Math.min(recommendedDurationMinutes, 20);
      triggeredRedLines.push({
        ruleId: 'slow_jog_no_panting_rpe_guard',
        severity: 'downgrade',
        title: '「不喘紅線」啟動（前次體感偏累）',
        reason: `你上一次紀錄的喘累程度達 ${latestActive.rpe}/10，已超過「微笑步速・能輕鬆聊天」的理想區間 (3–5 分)。`,
        actionTaken: isSlowJog
          ? '今日改為「超慢跑 5 分＋原地踏步 1 分交替（上限 20 分鐘）」，放慢步幅找回輕鬆感。'
          : '今日改為「輕鬆散步舒壓（20 分鐘內）」，不求快、不勉強！',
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
  // 紅線 4（核心定位）：任一部位痠痛 >= 4 分強制降階或休養
  // =========================================================================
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
    } else if (isSlowJog) {
      const hitForefootTrio = highPainParts.some((p) =>
        ['plantar', 'achilles', 'calf'].includes(p.part)
      );
      const isBarefoot =
        String(profile.onboardingAnswers.slow_jog_surface ?? '') ===
        'indoor_barefoot';

      recommendedIntensity = 'rest';
      recommendedDurationMinutes = 0;

      triggeredRedLines.push({
        ruleId: hitForefootTrio
          ? 'slow_jog_forefoot_protection'
          : 'local_pain_override_hrv',
        severity: 'block',
        title: hitForefootTrio
          ? '超慢跑護足紅線（足底／阿基里斯腱／小腿）'
          : `局部不適 ≥ ${painThreshold} 分休養保護`,
        reason: hitForefootTrio
          ? `回報部位 ${partSummary} 已達警戒值。超慢跑若墊腳尖過高${
              isBarefoot ? '加上赤腳或墊子偏薄' : ''
            }，極易引起足底筋膜或阿基里斯腱發炎。`
          : `回報部位 ${partSummary} 已達警戒值，應先停跑讓關節恢復。`,
        actionTaken:
          '系統已強制切換為「安心休息與小腿／足底伸展」，建議下次改穿緩震運動鞋或加厚瑜珈墊並減少踮腳高度。',
      });
    } else if (isWalking || isStarter) {
      const hitKneeOrPlantar = highPainParts.some(
        (p) => p.part === 'knee' || p.part === 'plantar'
      );
      if (maxPainScore >= 5 || hitKneeOrPlantar || isStarter) {
        recommendedIntensity = 'rest';
        recommendedDurationMinutes = 0;
      } else {
        recommendedIntensity = 'walk_easy';
        recommendedDurationMinutes = 15;
      }

      triggeredRedLines.push({
        ruleId: hitKneeOrPlantar
          ? 'walking_joint_protection'
          : 'local_pain_override_hrv',
        severity: recommendedIntensity === 'rest' ? 'block' : 'downgrade',
        title: hitKneeOrPlantar
          ? '膝蓋／足底關節安全紅線觸發'
          : `局部不適 ≥ ${painThreshold} 分降階保護`,
        reason: `回報部位 ${partSummary} 達警戒值，繼續快走或負重容易加劇發炎。`,
        actionTaken:
          recommendedIntensity === 'rest'
            ? '系統已改為「今日安心休養＋輕柔伸展」，先冰敷或泡溫水放鬆。'
            : '系統已降階為「15 分鐘緩步散步」，不追求步數與速度。',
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
          : `系統已無視手錶數據，強制將課表降階為「${getIntensityLabel(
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
  // 紅線 5：生活高壓 + 睡眠不足複合負荷保護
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
    } else if (isWalking || isSlowJog || isStarter) {
      recommendedDurationMinutes = Math.max(
        10,
        Math.round(recommendedDurationMinutes * 0.8)
      );
      if (isWalking) recommendedIntensity = 'walk_easy';
      if (isSlowJog) recommendedIntensity = 'slow_jog_interval';
      triggeredRedLines.push({
        ruleId: 'lifestyle_stress_sleep_guard',
        severity: 'warning',
        title: '高壓 × 缺眠・輕鬆減量舒壓',
        reason: `昨晚睡眠僅 ${todayCheckin.sleepQuality}/5 且今日壓力 ${todayCheckin.lifeStress}/5，不宜再給身體過多負擔。`,
        actionTaken: `已貼心縮短為 ${recommendedDurationMinutes} 分鐘「${getIntensityLabel(
          recommendedIntensity,
          true
        )}」，動一動紓壓就好。`,
      });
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
  // 紅線 5b（進階跑者）：手錶 HRV 偏低 (< 45 ms) 或連續兩日高強度保護
  // =========================================================================
  if (
    profile.personaId === 'advanced_runner' &&
    recommendedIntensity !== 'rest' &&
    (recommendedIntensity === 'interval' ||
      recommendedIntensity === 'tempo' ||
      recommendedIntensity === 'long_run')
  ) {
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
      : isSlowJog || isWalking || isStarter
      ? '已啟動護關節保護：今天先安心休養'
      : '已啟動防傷保護：強制降階／休跑';
    subtext = triggeredRedLines[0]?.actionTaken ?? '請優先讓身體恢復。';
  } else if (statusLevel === 'amber') {
    headline = isYoga
      ? '安全護欄微調：切換為溫和修復瑜珈'
      : isSlowJog || isWalking || isStarter
      ? '安全紅線微調：以更輕鬆的節奏完成'
      : '安全紅線微調：建議降階執行';
    subtext = triggeredRedLines[0]?.actionTaken ?? '已依今日狀態調降負荷。';
  } else if (!todayCheckin) {
    headline = isYoga
      ? '尚未回報今日體感，先維持溫和練習節奏'
      : isSlowJog
      ? '準備好 180 步頻，用不喘的微笑步速輕鬆動！'
      : isWalking
      ? '今天也用輕鬆步伐，平安累積健康活力！'
      : isStarter
      ? '不用勉強，花 15 分鐘無痛動起來就很棒！'
      : hideJargon
      ? '尚未填寫今日體感，先以安全基礎課表為主'
      : '等待今日 10 秒體感回報以完成雙層校驗';
    subtext = isYoga
      ? '花 10 秒標記手腕、下背與睡眠狀態，AI 會為你調整最適合的瑜珈強度。'
      : hideJargon
      ? '花 10 秒告訴我們身體感覺，系統會幫你把關今天要動多久或先休息。'
      : '完成局部痠痛與睡眠／壓力回報後，規則引擎將立即檢核今日課表是否需降階。';
  } else {
    headline = isYoga
      ? '身心狀態很穩定，享受今天的呼吸與伸展吧！'
      : isSlowJog
      ? '狀態綠燈！跟著 180 節拍器微笑開跑吧'
      : isWalking
      ? '身體狀態很棒，出發享受無壓健走吧！'
      : isStarter
      ? '狀態很不錯，朝升級門檻再邁進一步！'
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
    weeklySteps: weekStats.weeklySteps,
    maxPainScore,
    hrvOverriddenByPain,
    starterUpgrade,
  };
}
