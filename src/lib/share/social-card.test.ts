import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateDailyDecision } from '../rules-engine/evaluate.ts';
import {
  buildSocialSharePost,
  buildThreadsIntentUrl,
  computeSixAxisRadarMetrics,
} from './social-card.ts';
import type {
  DailyCheckin,
  UserProfile,
  WorkoutLog,
} from '../../types/index.ts';

const baseRunnerProfile: UserProfile = {
  id: 'u1',
  fullName: '阿明',
  personaId: 'advanced_runner',
  onboardingCompleted: true,
  onboardingAnswers: {
    weekly_days: '4',
    current_weekly_km: 40,
  },
  planStartDate: '2026-01-01',
  baselineWeeklyKm: 40,
  createdAt: '',
  updatedAt: '',
};

const sampleWorkouts: WorkoutLog[] = [
  {
    id: 'w1',
    userId: 'u1',
    workoutDate: '2026-12-08',
    intensity: 'easy',
    durationMinutes: 50,
    rpe: 5,
    distanceKm: 9,
    avgPaceSecPerKm: 333,
    avgHeartRate: 146,
  },
  {
    id: 'w2',
    userId: 'u1',
    workoutDate: '2026-12-09',
    intensity: 'tempo',
    durationMinutes: 45,
    rpe: 7,
    distanceKm: 9.5,
    avgPaceSecPerKm: 284,
    avgHeartRate: 168,
  },
];

const sampleCheckins: DailyCheckin[] = [
  {
    id: 'c1',
    userId: 'u1',
    checkinDate: '2026-12-09',
    painMap: { knee: 0, calf: 1 },
    sleepQuality: 4,
    lifeStress: 2,
  },
];

test('computeSixAxisRadarMetrics outputs 6 bounded axes (15..100) for both runner and wellness personas', () => {
  const decision = evaluateDailyDecision({
    profile: baseRunnerProfile,
    todayCheckin: sampleCheckins[0],
    recentWorkouts: sampleWorkouts,
  });

  const radar = computeSixAxisRadarMetrics({
    profile: baseRunnerProfile,
    recentWorkouts: sampleWorkouts,
    recentCheckins: sampleCheckins,
    decision,
    todayStr: '2026-12-09',
  });

  assert.equal(radar.axes.length, 6);
  for (const axis of radar.axes) {
    assert.ok(axis.score >= 15 && axis.score <= 100);
    assert.ok(axis.label.length >= 2);
  }
  assert.equal(radar.weeklySessions, 2);
  assert.equal(radar.weeklyMinutes, 95);
  assert.equal(radar.weeklyDistanceKm, 18.5);

  const starterProfile: UserProfile = {
    ...baseRunnerProfile,
    personaId: 'wellness_starter',
    baselineWeeklyKm: undefined,
    onboardingAnswers: { weekly_days: '3' },
  };
  const starterRadar = computeSixAxisRadarMetrics({
    profile: starterProfile,
    recentWorkouts: [
      {
        id: 'w3',
        userId: 'u1',
        workoutDate: '2026-12-09',
        intensity: 'walk_brisk',
        durationMinutes: 25,
        rpe: 4,
        steps: 3200,
      },
    ],
    recentCheckins: sampleCheckins,
    decision,
    todayStr: '2026-12-09',
  });
  assert.equal(starterRadar.axes[2].label, '輕鬆不喘');
  assert.equal(starterRadar.weeklySteps, 3200);
});

test('buildSocialSharePost generates encouraging Threads & Facebook captions with optional invite link', () => {
  const decision = evaluateDailyDecision({
    profile: baseRunnerProfile,
    todayCheckin: sampleCheckins[0],
    recentWorkouts: sampleWorkouts,
  });
  const radar = computeSixAxisRadarMetrics({
    profile: baseRunnerProfile,
    recentWorkouts: sampleWorkouts,
    recentCheckins: sampleCheckins,
    decision,
    todayStr: '2026-12-09',
  });

  const threadsPost = buildSocialSharePost({
    profile: baseRunnerProfile,
    radar,
    latestWorkout: sampleWorkouts[0],
    mode: 'weekly_radar',
    platform: 'threads',
    tone: 'encouraging',
    includeInviteLink: true,
    inviteCode: 'AB12CD34',
    origin: 'https://sports.wsm.com.tw',
  });
  assert.ok(threadsPost.includes('https://sports.wsm.com.tw/invite/AB12CD34'));
  assert.ok(threadsPost.includes('#最懂你的運動大師'));

  const fbPost = buildSocialSharePost({
    profile: baseRunnerProfile,
    radar,
    latestWorkout: sampleWorkouts[0],
    mode: 'weekly_radar',
    platform: 'facebook',
    tone: 'encouraging',
    includeInviteLink: false,
  });
  assert.ok(fbPost.includes('六維雷達'));
  assert.equal(fbPost.includes('/invite/'), false);

  const intentUrl = buildThreadsIntentUrl(threadsPost);
  assert.ok(intentUrl.startsWith('https://www.threads.net/intent/post?text='));
});
