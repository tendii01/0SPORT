export type PersonaId =
  | 'wellness_starter'
  | 'brisk_walking'
  | 'slow_jogging'
  | 'beginner_returner'
  | 'advanced_runner'
  | 'yoga_mindful';

export type BeginnerSubType = 'pure_beginner' | 'returner';

export type BodyPart =
  | 'knee'
  | 'shin'
  | 'calf'
  | 'achilles'
  | 'plantar'
  | 'hip_glute'
  | 'wrist'
  | 'lower_back'
  | 'neck_shoulder'
  | 'hamstring';

export type WorkoutIntensity =
  | 'rest'
  | 'walk_easy'
  | 'walk_brisk'
  | 'walk_power'
  | 'slow_jog_interval'
  | 'slow_jog'
  | 'run_walk'
  | 'easy'
  | 'steady'
  | 'tempo'
  | 'interval'
  | 'long_run'
  | 'yoga_restorative'
  | 'yoga_hatha'
  | 'yoga_flow';

export interface SafetyRedLinesConfig {
  /** 純新手強制跑走交替週數 */
  pureBeginnerRunWalkOnlyWeeks?: number;
  /** 回鍋族禁止間歇跑週數 */
  returnerNoIntervalsWeeks?: number;
  /** 週跑量最大增幅百分比 (e.g. 10 代表 10%) */
  maxWeeklyVolumeIncreasePct?: number;
  /** 瑜珈高負重撐體避開部位 */
  yogaWeightBearingAvoidParts?: BodyPart[];
  /** 健走／超慢跑／運動新手前 2 週單次時間上限（分鐘） */
  initialWeeksMaxDurationMinutes?: number;
  /** 前幾週適用防過量保護 */
  initialProtectionWeeks?: number;
  /** 超慢跑／新手「不喘紅線」RPE 警戒值（前次達此值即提醒放慢） */
  maxComfortableRpe?: number;
  /** 任一部位痠痛達此分數（含）強制降階或休養 (0-5 分) */
  painDowngradeThreshold: number;
  /** 是否允許高 HRV 覆蓋局部傷痛警告（核心定位：永遠為 false） */
  allowHrvOverridePain: false;
}

export type QuestionInputType =
  | 'single_select'
  | 'multi_select'
  | 'number'
  | 'slider';

export interface OnboardingOption {
  value: string;
  label: string;
  description?: string;
}

export interface OnboardingQuestion {
  id: string;
  fieldKey: string;
  title: string;
  subtitle?: string;
  type: QuestionInputType;
  required: boolean;
  options?: OnboardingOption[];
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number | string;
  unit?: string;
  showWhen?: {
    fieldKey: string;
    equals: string;
  };
}

export interface PersonaUiConfig {
  /** 是否隱藏 HRV、VO2Max、配速區間等進階術語 */
  hideTechnicalJargon: boolean;
  /** 是否顯示 Strava 數據同步與欄位預留區 */
  showStravaIntegration: boolean;
  primaryMetricLabel: string;
  encouragementTone: 'gentle' | 'analytical';
  accentColor: 'emerald' | 'indigo' | 'rose' | 'sky' | 'teal' | 'amber';
}

export interface PersonaConfig {
  id: PersonaId;
  name: string;
  shortName: string;
  badge: string;
  tagline: string;
  description: string;
  highlights: string[];
  requiresWatch: boolean;
  watchLabel: string;
  workoutInputMode:
    | 'duration_rpe'
    | 'strava_and_checkin'
    | 'yoga_rpe'
    | 'walking_rpe'
    | 'slow_jog_rpe';
  /** 此族群於建檔與每日回報重點監測的身體部位 */
  monitoredBodyParts: BodyPart[];
  safetyRedLines: SafetyRedLinesConfig;
  ui: PersonaUiConfig;
  onboardingQuestions: OnboardingQuestion[];
}

export type OnboardingAnswerValue = string | number | string[];

export interface UserProfile {
  id: string;
  email?: string;
  fullName?: string;
  avatarUrl?: string;
  personaId: PersonaId;
  onboardingCompleted: boolean;
  onboardingAnswers: Record<string, OnboardingAnswerValue>;
  planStartDate: string;
  stravaConnected?: boolean;
  baselineWeeklyKm?: number;
  isGuest?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DailyCheckin {
  id: string;
  userId: string;
  checkinDate: string;
  painMap: Partial<Record<BodyPart, number>>;
  sleepQuality: number;
  lifeStress: number;
  readinessNote?: string;
  watchHrvMs?: number | null;
  restingHrBpm?: number | null;
}

export interface WorkoutLog {
  id: string;
  userId: string;
  workoutDate: string;
  intensity: WorkoutIntensity;
  durationMinutes: number;
  rpe: number;
  steps?: number | null;
  distanceKm?: number | null;
  avgPaceSecPerKm?: number | null;
  avgHeartRate?: number | null;
  stravaActivityId?: string | null;
  notes?: string;
}

export interface RedLineViolation {
  ruleId: string;
  severity: 'block' | 'downgrade' | 'warning';
  title: string;
  reason: string;
  actionTaken: string;
}

export interface DailyDecision {
  originalIntensity: WorkoutIntensity;
  recommendedIntensity: WorkoutIntensity;
  wasDowngraded: boolean;
  triggeredRedLines: RedLineViolation[];
  recommendedDurationMinutes: number;
  aiSummary?: string;
}

export interface StarterUpgradeProgress {
  completedSessions: number;
  targetSessions: number;
  recentAvgRpe: number | null;
  rpeComfortable: boolean;
  painFreeToday: boolean;
  isEligible: boolean;
  recommendedTarget: 'brisk_walking' | 'slow_jogging';
  recommendedReason: string;
}

export interface SevenDayPlanItem {
  dayOffset: number;
  dayLabel: string;
  date: string;
  intensity: WorkoutIntensity;
  title: string;
  durationMinutes: number;
  focus: string;
  isAdjustedByRedLine: boolean;
}

export interface AiCoachReview {
  source: 'gemini' | 'rule_engine_fallback';
  modelName: string;
  generatedAt: string;
  coachHeadline: string;
  dailyReview: string;
  injuryPreventionTip: string;
  tomorrowAdjustment: string;
  sevenDayPlan: SevenDayPlanItem[];
}

export type WearableProviderId = 'strava' | 'garmin' | 'coros';

export interface WearableProviderMeta {
  id: WearableProviderId;
  name: string;
  tagline: string;
  directOAuthStatus: 'ready' | 'partner_approval_required';
  supportsFileImport: boolean;
  supportedExtensions: string[];
  bridgeNote: string;
}

export interface ParsedWearableActivity {
  source: WearableProviderId | 'file_import';
  workoutDate: string;
  intensity: WorkoutIntensity;
  durationMinutes: number;
  distanceKm: number | null;
  avgPaceSecPerKm: number | null;
  avgHeartRate: number | null;
  rpe: number;
  externalId?: string;
  notes: string;
}
