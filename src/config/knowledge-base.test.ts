import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PERSONA_LIST } from './personas.ts';
import { getPersonaKnowledgeBase } from './knowledge-base.ts';
import { buildFallbackAiReview } from '../lib/ai/gemini.ts';
import { evaluateDailyDecision } from '../lib/rules-engine/evaluate.ts';
import type { UserProfile } from '../types/index.ts';

test('訓練學院知識庫：六大族群皆具備 Canva 核心圖卡檔案、精選 YouTube 影片、訓練教學、伸展清單、生理學、台灣外食與迷思破解', () => {
  assert.equal(PERSONA_LIST.length, 6);

  for (const persona of PERSONA_LIST) {
    const kb = getPersonaKnowledgeBase(persona.id);
    assert.equal(kb.personaId, persona.id);
    assert.ok(kb.intro.length > 10);
    assert.ok(kb.visualGuideImage.startsWith('/images/academy/'));
    const diskPath = path.join(process.cwd(), 'public', kb.visualGuideImage);
    assert.ok(fs.existsSync(diskPath), `Missing Canva image file: ${diskPath}`);
    assert.ok(kb.featuredVideos.length >= 1, `${persona.id} featuredVideos`);
    for (const v of kb.featuredVideos) {
      assert.match(v.youtubeId, /^[a-zA-Z0-9_-]{11}$/);
    }
    assert.ok(kb.trainingGuides.length >= 3, `${persona.id} trainingGuides`);
    assert.ok(kb.postWorkoutStretches.length >= 4, `${persona.id} stretches`);
    assert.ok(kb.physiologyConcepts.length >= 3, `${persona.id} physiology`);
    assert.ok(kb.nutritionGuide.taiwanQuickCombos.length >= 3, `${persona.id} combos`);
    assert.ok(kb.nutritionGuide.myths.length >= 3, `${persona.id} myths`);
  }
});

test('動態今日飲食建議：每個族群在規則引擎復盤時皆產出專屬飲食與補水建議', () => {
  for (const persona of PERSONA_LIST) {
    const profile: UserProfile = {
      id: `u-${persona.id}`,
      personaId: persona.id,
      onboardingCompleted: true,
      onboardingAnswers: { current_weekly_km: 40 },
      planStartDate: '2026-11-01',
      stravaConnected: false,
      isGuest: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-12-04T00:00:00Z',
    };

    const decision = evaluateDailyDecision({
      profile,
      todayCheckin: null,
      recentWorkouts: [],
    });

    const review = buildFallbackAiReview(
      profile,
      null,
      [],
      decision,
      new Date('2026-12-04T00:00:00Z'),
      '2026-12-04'
    );

    assert.ok(
      review.dailyNutritionTip && review.dailyNutritionTip.length >= 20,
      `${persona.id} should have dailyNutritionTip`
    );
  }
});

test('動態今日飲食建議：局部痠痛 >= 4 分時自動切換為抗發炎修復營養提醒', () => {
  const profile: UserProfile = {
    id: 'u-pain',
    personaId: 'advanced_runner',
    onboardingCompleted: true,
    onboardingAnswers: { current_weekly_km: 50 },
    baselineWeeklyKm: 50,
    planStartDate: '2026-10-01',
    stravaConnected: false,
    isGuest: false,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-12-04T00:00:00Z',
  };

  const checkin = {
    id: 'c1',
    userId: 'u-pain',
    checkinDate: '2026-12-04',
    painMap: { achilles: 4 },
    sleepQuality: 4,
    lifeStress: 2,
    watchHrvMs: 70,
  };

  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: checkin,
    recentWorkouts: [],
    plannedIntensity: 'tempo',
  });

  const review = buildFallbackAiReview(
    profile,
    checkin,
    [],
    decision,
    new Date('2026-12-04T00:00:00Z'),
    '2026-12-04'
  );

  assert.ok(review.dailyNutritionTip?.includes('修復'));
  assert.ok(review.dailyNutritionTip?.includes('Omega-3'));
});
