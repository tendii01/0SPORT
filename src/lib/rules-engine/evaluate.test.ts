import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateDailyDecision } from './evaluate.ts';
import type { DailyCheckin, UserProfile, WorkoutLog } from '../../types/index.ts';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'test-user',
    personaId: 'beginner_returner',
    onboardingCompleted: true,
    onboardingAnswers: {
      runner_stage: 'pure_beginner',
      weekly_days: '3',
      comfort_duration: 25,
    },
    planStartDate: '2026-12-01',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

const REF_DATE = new Date('2026-12-03T09:00:00'); // Thursday, Week 1 from 2026-12-01

test('紅線 1：純新手前 2 週強制跑走交替', () => {
  const profile = makeProfile({
    personaId: 'beginner_returner',
    onboardingAnswers: { runner_stage: 'pure_beginner', comfort_duration: 25 },
    planStartDate: '2026-11-26', // Week 2
  });

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: [],
    plannedIntensity: 'easy',
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'run_walk');
  assert.equal(decision.wasDowngraded, true);
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'pure_beginner_run_walk_only'
    )
  );
});

test('紅線 2：回鍋族前 4 週禁止間歇跑', () => {
  const profile = makeProfile({
    personaId: 'beginner_returner',
    onboardingAnswers: { runner_stage: 'returner', comfort_duration: 30 },
    planStartDate: '2026-11-15', // Week 3
  });

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: [],
    plannedIntensity: 'interval',
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'easy');
  assert.equal(decision.wasDowngraded, true);
  assert.ok(
    decision.triggeredRedLines.some((r) => r.ruleId === 'returner_no_intervals')
  );
});

test('紅線 3：進階跑者週跑量已超過 +10% 上限時強制休跑', () => {
  const profile = makeProfile({
    personaId: 'advanced_runner',
    baselineWeeklyKm: 40, // +10% cap = 44 km
    onboardingAnswers: { current_weekly_km: 40 },
  });

  const workouts: WorkoutLog[] = [
    {
      id: 'w1',
      userId: 'test-user',
      workoutDate: '2026-12-01',
      intensity: 'easy',
      durationMinutes: 120,
      rpe: 5,
      distanceKm: 22,
    },
    {
      id: 'w2',
      userId: 'test-user',
      workoutDate: '2026-12-02',
      intensity: 'long_run',
      durationMinutes: 125,
      rpe: 7,
      distanceKm: 23,
    },
  ]; // Total this week = 45 km > 44 km

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: workouts,
    plannedIntensity: 'tempo',
    plannedDistanceKm: 10,
    referenceDate: REF_DATE,
  });

  assert.equal(decision.maxSafeWeeklyKm, 44);
  assert.equal(decision.weeklyDistanceKm, 45);
  assert.equal(decision.recommendedIntensity, 'rest');
  assert.equal(decision.statusLevel, 'red');
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'weekly_volume_cap_exceeded'
    )
  );
});

test('紅線 4（核心）：任一部位痠痛 >= 4 分，即使手錶 HRV 極佳 (78 ms) 也強制降階課表', () => {
  const profile = makeProfile({
    personaId: 'advanced_runner',
    baselineWeeklyKm: 50,
    onboardingAnswers: { current_weekly_km: 50 },
  });

  const checkin: DailyCheckin = {
    id: 'c1',
    userId: 'test-user',
    checkinDate: '2026-12-03',
    painMap: { knee: 4, calf: 1 },
    sleepQuality: 4,
    lifeStress: 2,
    watchHrvMs: 78, // 手錶 HRV 綠燈極佳
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    plannedIntensity: 'interval',
    plannedDistanceKm: 10,
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'easy');
  assert.equal(decision.wasDowngraded, true);
  assert.equal(decision.hrvOverriddenByPain, true);
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'local_pain_override_hrv'
    )
  );
});

test('紅線 4b：痠痛 4 分且伴隨高生活壓力或低睡眠時，強制降階為完全休跑', () => {
  const profile = makeProfile({
    personaId: 'advanced_runner',
    baselineWeeklyKm: 50,
    onboardingAnswers: { current_weekly_km: 50 },
  });

  const checkin: DailyCheckin = {
    id: 'c2',
    userId: 'test-user',
    checkinDate: '2026-12-03',
    painMap: { achilles: 4 },
    sleepQuality: 2,
    lifeStress: 4,
    watchHrvMs: 75,
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    plannedIntensity: 'tempo',
    plannedDistanceKm: 8,
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'rest');
  assert.equal(decision.recommendedDurationMinutes, 0);
  assert.equal(decision.statusLevel, 'red');
});

test('紅線 5：無局部傷痛但生活壓力 >= 4 且睡眠 <= 2，強度課表自動降階為輕鬆跑', () => {
  const profile = makeProfile({
    personaId: 'advanced_runner',
    baselineWeeklyKm: 50,
    onboardingAnswers: { current_weekly_km: 50 },
  });

  const checkin: DailyCheckin = {
    id: 'c3',
    userId: 'test-user',
    checkinDate: '2026-12-03',
    painMap: { knee: 1 },
    sleepQuality: 2,
    lifeStress: 5,
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    plannedIntensity: 'interval',
    plannedDistanceKm: 8,
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'easy');
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'lifestyle_stress_sleep_guard'
    )
  );
});

test('紅線 6（瑜珈族）：手腕痠痛 >= 4 分時封鎖流瑜珈，強制降階為修復／陰瑜珈', () => {
  const profile = makeProfile({
    personaId: 'yoga_mindful',
    onboardingAnswers: {
      weekly_days: '2',
      preferred_yoga_style: 'yoga_flow',
      comfort_duration: 60,
    },
  });

  const checkin: DailyCheckin = {
    id: 'c4',
    userId: 'test-user',
    checkinDate: '2026-12-03',
    painMap: { wrist: 4, lower_back: 2 },
    sleepQuality: 4,
    lifeStress: 2,
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    plannedIntensity: 'yoga_flow',
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'yoga_restorative');
  assert.equal(decision.wasDowngraded, true);
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'yoga_weight_bearing_protection'
    )
  );
});

test('紅線 6b（瑜珈族）：生活高壓 + 睡眠不足時，自動從哈達瑜珈切換為修復／陰瑜珈', () => {
  const profile = makeProfile({
    personaId: 'yoga_mindful',
    onboardingAnswers: {
      weekly_days: '2',
      preferred_yoga_style: 'yoga_hatha',
      comfort_duration: 60,
    },
  });

  const checkin: DailyCheckin = {
    id: 'c5',
    userId: 'test-user',
    checkinDate: '2026-12-03',
    painMap: { neck_shoulder: 2 },
    sleepQuality: 2,
    lifeStress: 4,
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    plannedIntensity: 'yoga_hatha',
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'yoga_restorative');
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'lifestyle_stress_sleep_guard'
    )
  );
});

test('紅線 7（進階跑者）：昨日剛完成節奏跑時，依高強度／恢復交替原則自動將今日調整為輕鬆跑', () => {
  const profile = makeProfile({
    personaId: 'advanced_runner',
    baselineWeeklyKm: 55,
    onboardingAnswers: { current_weekly_km: 55 },
  });

  const workouts: WorkoutLog[] = [
    {
      id: 'w-tempo-yesterday',
      userId: 'test-user',
      workoutDate: '2026-12-02', // REF_DATE 是 2026-12-03，即昨日
      intensity: 'tempo',
      durationMinutes: 42,
      rpe: 7,
      distanceKm: 7.3,
    },
  ];

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: workouts,
    plannedIntensity: 'tempo',
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'easy');
  assert.equal(decision.wasDowngraded, true);
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'consecutive_quality_guard'
    )
  );
});

test('紅線 8（進階跑者）：清晨 HRV 偏低 (39 ms) 時自動將高強度節奏跑降階為輕鬆跑', () => {
  const profile = makeProfile({
    personaId: 'advanced_runner',
    baselineWeeklyKm: 55,
    onboardingAnswers: { current_weekly_km: 55 },
  });

  const checkin: DailyCheckin = {
    id: 'c-low-hrv',
    userId: 'test-user',
    checkinDate: '2026-12-03',
    painMap: {},
    sleepQuality: 3,
    lifeStress: 2,
    watchHrvMs: 39,
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    plannedIntensity: 'tempo',
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'easy');
  assert.equal(decision.wasDowngraded, true);
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'low_hrv_fatigue_guard'
    )
  );
});

test('紅線 9（超慢跑族）：前次 RPE >= 7 觸發不喘紅線，自動降階為超慢跑＋踏步交替', () => {
  const profile = makeProfile({
    personaId: 'slow_jogging',
    onboardingAnswers: {
      slow_jog_stage: 'regular_slow_jogger',
      slow_jog_surface: 'indoor_shoes',
      comfort_duration: 25,
    },
  });

  const workouts: WorkoutLog[] = [
    {
      id: 'w-sj-hard',
      userId: 'test-user',
      workoutDate: '2026-12-02',
      intensity: 'slow_jog',
      durationMinutes: 25,
      rpe: 8, // 跑太喘超過不喘紅線
    },
  ];

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: workouts,
    plannedIntensity: 'slow_jog',
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'slow_jog_interval');
  assert.equal(decision.wasDowngraded, true);
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'slow_jog_no_panting_rpe_guard'
    )
  );
});

test('紅線 10（超慢跑族）：足底筋膜痠痛 >= 4 分時強制休養保護', () => {
  const profile = makeProfile({
    personaId: 'slow_jogging',
    onboardingAnswers: {
      slow_jog_stage: 'new_slow_jogger',
      slow_jog_surface: 'indoor_barefoot',
      comfort_duration: 20,
    },
  });

  const checkin: DailyCheckin = {
    id: 'c-plantar',
    userId: 'test-user',
    checkinDate: '2026-12-03',
    painMap: { plantar: 4 },
    sleepQuality: 4,
    lifeStress: 2,
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'rest');
  assert.equal(decision.statusLevel, 'red');
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'slow_jog_forefoot_protection'
    )
  );
});

test('紅線 11（健走族）：新手前 2 週封鎖快步爬坡並限制單次 <= 40 分鐘', () => {
  const profile = makeProfile({
    personaId: 'brisk_walking',
    onboardingAnswers: {
      walk_stage: 'new_walker',
      comfort_duration: 50,
    },
    planStartDate: '2026-12-01',
  });

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: [],
    plannedIntensity: 'walk_power',
    plannedDurationMinutes: 50,
    referenceDate: REF_DATE,
  });

  assert.equal(decision.recommendedIntensity, 'walk_brisk');
  assert.equal(decision.recommendedDurationMinutes, 40);
  assert.ok(
    decision.triggeredRedLines.some(
      (r) => r.ruleId === 'walking_initial_protection'
    )
  );
});

test('紅線 12（運動新手）：累積 6 次無痛練習且近期平均 RPE <= 6 時解鎖升級資格', () => {
  const profile = makeProfile({
    personaId: 'wellness_starter',
    onboardingAnswers: {
      starter_preference: 'indoor_tv',
      weekly_days: '3',
      comfort_duration: 15,
      past_discomfort: ['none'],
    },
  });

  const sixWorkouts: WorkoutLog[] = Array.from({ length: 6 }).map((_, idx) => ({
    id: `ws-${idx}`,
    userId: 'test-user',
    workoutDate: `2026-11-${String(20 + idx).padStart(2, '0')}`,
    intensity: 'slow_jog_interval',
    durationMinutes: 15,
    rpe: 4,
  }));

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: sixWorkouts,
    referenceDate: REF_DATE,
  });

  assert.ok(decision.starterUpgrade);
  assert.equal(decision.starterUpgrade?.completedSessions, 6);
  assert.equal(decision.starterUpgrade?.isEligible, true);
  assert.equal(decision.starterUpgrade?.recommendedTarget, 'slow_jogging');
});
