import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNext7DaysDates, clampSevenDayPlan } from '../ai/gemini.ts';
import { evaluateDailyDecision } from '../rules-engine/evaluate.ts';
import {
  SCHEDULE_PREFS_KEY,
  computeRunnerPaceZones,
  formatSecToPace,
  parsePaceStringToSec,
  serializeRunnerSchedulePreferences,
} from './preferences.ts';
import type { RunnerSchedulePreferences, SevenDayPlanItem, UserProfile, WorkoutLog } from '../../types/index.ts';

function makeAdvancedProfile(prefs?: Partial<RunnerSchedulePreferences>): UserProfile {
  return {
    id: 'test-adv-runner',
    personaId: 'advanced_runner',
    onboardingCompleted: true,
    baselineWeeklyKm: 50,
    planStartDate: '2026-10-01',
    stravaConnected: false,
    isGuest: false,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-12-04T00:00:00Z',
    onboardingAnswers: {
      current_weekly_km: 50,
      target_race: 'half_marathon',
      watch_platform: 'garmin',
      pain_watch_areas: ['knee', 'achilles'],
      ...(prefs
        ? {
            [SCHEDULE_PREFS_KEY]: serializeRunnerSchedulePreferences({
              fixedRestWeekdays: prefs.fixedRestWeekdays ?? [],
              longRunWeekday: prefs.longRunWeekday ?? null,
              qualityWeekdays: prefs.qualityWeekdays ?? [],
              specialEvents: prefs.specialEvents ?? [],
              easyPaceSecPerKm: prefs.easyPaceSecPerKm ?? null,
              racePaceSecPerKm: prefs.racePaceSecPerKm ?? null,
            }),
          }
        : {}),
    },
  };
}

test('配速解析與格式化：正確處理 5:40、4:50/km 並拒絕不合理格式', () => {
  assert.equal(parsePaceStringToSec('5:40'), 340);
  assert.equal(parsePaceStringToSec('4:50/km'), 290);
  assert.equal(parsePaceStringToSec("5'05"), 305);
  assert.equal(parsePaceStringToSec('1:30'), null);
  assert.equal(parsePaceStringToSec('5:75'), null);
  assert.equal(formatSecToPace(340), '5:40');
});

test('配速區間換算：同時設定輕鬆跑與目標賽事配速時精準產出各強度配速帶', () => {
  const profile = makeAdvancedProfile({
    easyPaceSecPerKm: 345, // 5:45
    racePaceSecPerKm: 290, // 4:50
  });
  const zones = computeRunnerPaceZones(profile, [], {
    fixedRestWeekdays: [],
    longRunWeekday: null,
    qualityWeekdays: [],
    specialEvents: [],
    easyPaceSecPerKm: 345,
    racePaceSecPerKm: 290,
  });

  assert.equal(zones.source, 'user_both');
  assert.equal(zones.easy.label, '5:40–6:00 /km');
  assert.equal(zones.race.label, '4:45–4:55 /km');
  assert.ok(zones.interval.minSec < zones.tempo.minSec);
  assert.ok(zones.tempo.minSec < zones.easy.minSec);
});

test('配速自動推算：未填基準配速時可由近期訓練紀錄自動推估', () => {
  const profile = makeAdvancedProfile();
  const workouts: WorkoutLog[] = [
    {
      id: 'w1',
      userId: 'test-adv-runner',
      workoutDate: '2026-12-02',
      intensity: 'easy',
      durationMinutes: 40,
      distanceKm: 7.3,
      avgPaceSecPerKm: 330, // 5:30
      rpe: 5,
    },
  ];
  const zones = computeRunnerPaceZones(profile, workouts, {
    fixedRestWeekdays: [],
    longRunWeekday: null,
    qualityWeekdays: [],
    specialEvents: [],
  });
  assert.equal(zones.source, 'recent_workouts');
  assert.equal(zones.easy.minSec, 325);
});

test('排課硬鎖：固定週日休息日即使 AI 誤排長距離也會被第一層強制鎖定為休跑', () => {
  const profile = makeAdvancedProfile({
    fixedRestWeekdays: [0], // 週日固定休息
    easyPaceSecPerKm: 340,
  });
  const dates = buildNext7DaysDates(new Date('2026-12-04T00:00:00Z'), '2026-12-04');
  // 2026-12-04 是週五 -> index 2 是 2026-12-06 (週日)
  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: [],
    plannedIntensity: 'easy',
  });

  const aiMockPlan: SevenDayPlanItem[] = dates.map((d) => ({
    dayOffset: d.dayOffset,
    dayLabel: d.dayLabel,
    date: d.date,
    intensity: d.weekday === 0 ? 'long_run' : 'easy',
    title: d.weekday === 0 ? '週末長距離' : '有氧輕鬆跑',
    durationMinutes: d.weekday === 0 ? 80 : 40,
    focus: '穩定巡航',
    isAdjustedByRedLine: false,
  }));

  const safePlan = clampSevenDayPlan(aiMockPlan, profile, decision, dates, []);
  const sunday = safePlan[2];

  assert.equal(sunday.date, '2026-12-06');
  assert.equal(sunday.intensity, 'rest');
  assert.equal(sunday.distanceKm, 0);
  assert.equal(sunday.durationMinutes, 0);
  assert.equal(sunday.specialTag, '固定休息日');

  // 非休跑日皆自動補齊距離與配速
  const friday = safePlan[0];
  assert.ok((friday.distanceKm ?? 0) > 0);
  assert.ok(friday.targetPace?.includes('/km'));
});

test('路跑賽事聯動：週日設定半馬賽事優先覆蓋固定休息日，並自動鎖定週六賽前減量與週一賽後休跑', () => {
  const profile = makeAdvancedProfile({
    fixedRestWeekdays: [0], // 平常週日固定休息
    racePaceSecPerKm: 295, // 4:55 /km
    easyPaceSecPerKm: 345, // 5:45 /km
    specialEvents: [
      {
        id: 'race-1',
        date: '2026-12-06', // 週日半馬
        type: 'race',
        label: '台北半馬',
        distanceKm: 21.1,
      },
    ],
  });

  // 2026-12-04 (週五) 起算 7 天：index 1 = 週六(賽前1天), index 2 = 週日(賽事), index 3 = 週一(賽後1天)
  const dates = buildNext7DaysDates(new Date('2026-12-04T00:00:00Z'), '2026-12-04');
  const decision = evaluateDailyDecision({
    profile,
    todayCheckin: null,
    recentWorkouts: [],
    plannedIntensity: 'easy',
  });

  const aiMockPlan: SevenDayPlanItem[] = dates.map((d) => ({
    dayOffset: d.dayOffset,
    dayLabel: d.dayLabel,
    date: d.date,
    intensity: 'tempo', // 故意讓 AI 每天都排高強度節奏跑，測試夾鉗防線
    title: '節奏跑',
    durationMinutes: 50,
    focus: '高強度訓練',
    isAdjustedByRedLine: false,
  }));

  const safePlan = clampSevenDayPlan(aiMockPlan, profile, decision, dates, []);

  // 週六 (賽前 1 天)：封鎖節奏跑，降為 <= 25 分輕鬆開腿
  assert.equal(safePlan[1].intensity, 'easy');
  assert.ok(safePlan[1].durationMinutes <= 25);
  assert.equal(safePlan[1].specialTag, '賽前減量');

  // 週日 (賽事當天)：即使週日原本是固定休息日，仍優先排為賽事日並帶出 21.1 km 與賽事配速
  assert.equal(safePlan[2].specialTag, '路跑賽事');
  assert.equal(safePlan[2].distanceKm, 21.1);
  assert.equal(safePlan[2].targetPace, '4:50–5:00 /km');

  // 週一 (賽後 1 天)：強制完全休跑
  assert.equal(safePlan[3].intensity, 'rest');
  assert.equal(safePlan[3].distanceKm, 0);
  assert.equal(safePlan[3].specialTag, '賽後恢復');
});
