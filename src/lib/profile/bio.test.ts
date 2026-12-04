import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFallbackAiReview } from '../ai/gemini.ts';
import { evaluateDailyDecision } from '../rules-engine/evaluate.ts';
import {
  PERSONAL_BIO_KEY,
  computePersonalBioMetrics,
  sanitizePersonalBio,
  serializePersonalBio,
} from './bio.ts';
import type { UserProfile } from '../../types/index.ts';

test('個人身體與作息檔案：正確過濾無效數值並計算 Tanaka 最大心率、飲水量與蛋白質量', () => {
  const clean = sanitizePersonalBio({
    age: 42,
    heightCm: 172,
    weightKg: 68,
    gender: 'male',
    lifestyle: 'sedentary_office',
    preferredWorkoutTime: 'morning',
  });

  const metrics = computePersonalBioMetrics(clean);
  assert.equal(metrics.estimatedMaxHr, Math.round(208 - 0.7 * 42)); // 179 bpm
  assert.equal(metrics.dailyWaterMinMl, 2050); // 68 * 30 = 2040 -> nearest 50 = 2050
  assert.equal(metrics.dailyWaterMaxMl, 2400); // 68 * 35 = 2380 -> nearest 50 = 2400
  assert.equal(metrics.dailyProteinMinG, 82);
  assert.equal(metrics.dailyProteinMaxG, 109);

  // 拒絕不合理範圍
  const invalid = sanitizePersonalBio({ age: 5, heightCm: 300, weightKg: 10 });
  assert.equal(invalid.age, null);
  assert.equal(invalid.heightCm, null);
  assert.equal(invalid.weightKg, null);
});

test('動態飲食建議串接個人體重與運動時段：自動帶出專屬補水 ml 與晚間輕食提醒', () => {
  const profile: UserProfile = {
    id: 'u-bio',
    personaId: 'advanced_runner',
    onboardingCompleted: true,
    baselineWeeklyKm: 45,
    planStartDate: '2026-10-01',
    stravaConnected: false,
    isGuest: false,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-12-04T00:00:00Z',
    onboardingAnswers: {
      current_weekly_km: 45,
      [PERSONAL_BIO_KEY]: serializePersonalBio({
        age: 45,
        weightKg: 70,
        heightCm: 175,
        lifestyle: 'sedentary_office',
        preferredWorkoutTime: 'night',
      }),
    },
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: [],
    plannedIntensity: 'easy',
  });

  const review = buildFallbackAiReview(
    profile,
    null,
    [],
    decision,
    new Date('2026-12-04T00:00:00Z'),
    '2026-12-04'
  );

  assert.ok(review.dailyNutritionTip?.includes('2,100–2,450 ml'));
  assert.ok(review.dailyNutritionTip?.includes('84–112 g'));
  assert.ok(review.dailyNutritionTip?.includes('晚間運動'));
});
