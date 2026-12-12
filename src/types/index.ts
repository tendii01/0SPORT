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
  inviteCode?: string;
  socialPrivacy?: SocialPrivacySettings;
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
  photoPaths?: string[];
  sharedPhotoPaths?: string[];
  photoUrls?: RaceMediaItem[];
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

export type SpecialDateEventType = 'race' | 'blocked_rest';

export interface RunnerSpecialDateEvent {
  id: string;
  date: string; // YYYY-MM-DD
  type: SpecialDateEventType;
  label: string;
  distanceKm?: number | null;
}

export interface RunnerSchedulePreferences {
  /** 每週固定休息日 (0=週日, 1=週一 ... 6=週六) */
  fixedRestWeekdays: number[];
  /** 每週偏好的長距離 LSD 日 (0..6, null 表示未指定) */
  longRunWeekday: number | null;
  /** 每週固定品質課表日（例如週三間歇／節奏） (0..6) */
  qualityWeekdays: number[];
  /** 近期路跑賽事或臨時休跑日 */
  specialEvents: RunnerSpecialDateEvent[];
  /** 選填：平常輕鬆跑基準配速（秒／公里，例如 345 = 5:45/km） */
  easyPaceSecPerKm?: number | null;
  /** 選填：目標賽事配速（秒／公里，例如 290 = 4:50/km） */
  racePaceSecPerKm?: number | null;
}

export interface RunnerPaceZones {
  source: 'user_both' | 'user_easy' | 'user_race' | 'recent_workouts' | 'default';
  sourceLabel: string;
  easy: { minSec: number; maxSec: number; label: string };
  steady: { minSec: number; maxSec: number; label: string };
  longRun: { minSec: number; maxSec: number; label: string };
  tempo: { minSec: number; maxSec: number; label: string };
  interval: { minSec: number; maxSec: number; label: string };
  race: { minSec: number; maxSec: number; label: string };
}

export interface SevenDayPlanItem {
  dayOffset: number;
  dayLabel: string;
  date: string;
  intensity: WorkoutIntensity;
  title: string;
  durationMinutes: number;
  /** 進階跑者專屬：建議距離 (km) */
  distanceKm?: number | null;
  /** 進階跑者專屬：建議配速區間，例如 "5:35–5:55 /km" */
  targetPace?: string | null;
  /** 特殊排課標記，例如「固定休息日」「路跑賽事」「賽前減量」「賽後恢復」「臨時休跑」 */
  specialTag?: string | null;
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
  dailyNutritionTip?: string;
  tomorrowAdjustment: string;
  sevenDayPlan: SevenDayPlanItem[];
}

export interface TrainingGuideCard {
  id: string;
  title: string;
  tag: string;
  summary: string;
  steps: string[];
  caution?: string;
}

export interface StretchRoutineItem {
  id: string;
  name: string;
  targetArea: string;
  duration: string;
  howTo: string;
}

export interface PhysiologyConceptCard {
  id: string;
  title: string;
  badge: string;
  summary: string;
  whyItMatters: string;
  takeaway: string;
}

export interface NutritionComboItem {
  timing: string;
  example: string;
  benefit: string;
}

export interface NutritionMythCard {
  id: string;
  myth: string;
  fact: string;
}

export interface AcademyVideoItem {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  durationLabel?: string;
  description?: string;
  isCustom?: boolean;
}

export interface UserAcademyVideoPrefs {
  /** 各族群使用者自行新增的 YouTube 影片 */
  customByPersona: Partial<Record<PersonaId, AcademyVideoItem[]>>;
  /** 各族群使用者選擇移除／隱藏的預設精選影片 ID */
  hiddenDefaultIdsByPersona: Partial<Record<PersonaId, string[]>>;
}

export type GenderOption = 'male' | 'female' | 'unspecified';

export type LifestylePattern =
  | 'sedentary_office'
  | 'standing_active'
  | 'shift_or_late_night'
  | 'flexible';

export type PreferredWorkoutTime =
  | 'morning'
  | 'noon'
  | 'evening'
  | 'night'
  | 'varies';

export interface PersonalBioProfile {
  /** 年齡（歲，選填 12–99） */
  age?: number | null;
  /** 性別（選填，用於鐵質／恢復等生理參考） */
  gender?: GenderOption | null;
  /** 身高 (cm，選填 100–230) */
  heightCm?: number | null;
  /** 體重 (kg，選填 30–200) */
  weightKg?: number | null;
  /** 日常生活作息型態（選填） */
  lifestyle?: LifestylePattern | null;
  /** 習慣運動時段（選填） */
  preferredWorkoutTime?: PreferredWorkoutTime | null;
}

export interface PersonaKnowledgeBase {
  personaId: PersonaId;
  intro: string;
  /** Canva 匯出的專屬核心視覺圖卡路徑（public/images/academy/...） */
  visualGuideImage: string;
  visualGuideCaption: string;
  /** 預設精選 YouTube 教學跟練影片 */
  featuredVideos: AcademyVideoItem[];
  trainingGuides: TrainingGuideCard[];
  postWorkoutStretches: StretchRoutineItem[];
  physiologyConcepts: PhysiologyConceptCard[];
  nutritionGuide: {
    preWorkout: string;
    duringWorkout: string;
    postWorkout: string;
    hydration: string;
    taiwanQuickCombos: NutritionComboItem[];
    myths: NutritionMythCard[];
  };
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

export interface SocialPrivacySettings {
  /** 公開本週運動次數、總時間與最近一次運動項目 */
  shareWorkouts: boolean;
  /** 公開今日身體狀態燈號（僅紅／黃／綠燈，不公開痠痛部位細節與筆記） */
  shareStatusLight: boolean;
  /** 公開累積完賽次數（如全馬／半馬／總場次） */
  shareRaceStats: boolean;
  /** 允許好友檢視標記為公開的完賽照片（預設關閉） */
  shareRaceMedia: boolean;
}

export type FriendStatusLight = 'green' | 'amber' | 'red' | 'none';

export interface FriendLatestWorkout {
  workoutDate: string;
  intensity: WorkoutIntensity;
  durationMinutes: number;
  distanceKm?: number | null;
  steps?: number | null;
}

export interface FriendRaceStats {
  fullCount: number;
  halfCount: number;
  ultraCount: number;
  otherCount: number;
  totalCompleted: number;
}

export interface FriendUpcomingRace {
  id: string;
  name: string;
  raceDate: string;
  startTime?: string | null;
  category: RaceCategory;
  distanceKm?: number | null;
  officialUrl?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  parkingInfo?: string | null;
  logisticsNotes?: string | null;
}

export interface FriendSharedCompletedRace {
  id: string;
  name: string;
  raceDate: string;
  category: RaceCategory;
  distanceKm?: number | null;
  finishTimeSeconds?: number | null;
  rankNote?: string | null;
  reflectionNote?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  externalAlbums: RaceExternalAlbum[];
  certificateUrl?: string | null;
  photoUrls: RaceMediaItem[];
}

export interface FriendSharedWorkoutPhoto {
  path: string;
  signedUrl: string;
  workoutDate: string;
  intensity: WorkoutIntensity;
}

export interface FriendActivityItem {
  friendId: string;
  fullName: string;
  avatarUrl?: string | null;
  personaId: PersonaId;
  connectedAt: string;
  privacy: SocialPrivacySettings;
  weeklySessions: number | null;
  weeklyMinutes: number | null;
  weeklyDistanceKm: number | null;
  latestWorkout: FriendLatestWorkout | null;
  recentSharedWorkoutPhotos?: FriendSharedWorkoutPhoto[];
  statusLight: FriendStatusLight | null;
  raceStats: FriendRaceStats | null;
  sharedCompletedCount?: number;
  upcomingRaces?: FriendUpcomingRace[];
  iCheeredToday: boolean;
  cheersTodayCount: number;
}

export interface FriendCheerReceived {
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  emoji: string;
  title?: string;
  message?: string;
}

export interface FriendsFeedResponse {
  inviteCode: string | null;
  privacy: SocialPrivacySettings;
  friends: FriendActivityItem[];
  receivedCheersToday: FriendCheerReceived[];
  schemaReady?: boolean;
}

export interface InviterPreview {
  found: boolean;
  fullName?: string;
  avatarUrl?: string | null;
  personaId?: PersonaId;
}

export type RaceStatus = 'upcoming' | 'completed';

export type RaceCategory =
  | 'full_marathon'
  | 'half_marathon'
  | 'ultra_marathon'
  | '10k'
  | '5k'
  | 'trail'
  | 'walk_fun'
  | 'other';

export interface RaceMediaItem {
  path: string;
  signedUrl: string;
}

export interface RaceExternalAlbum {
  label: string;
  url: string;
}

export interface RaceEvent {
  id: string;
  userId: string;
  status: RaceStatus;
  name: string;
  raceDate: string; // YYYY-MM-DD
  startTime?: string | null;
  category: RaceCategory;
  distanceKm?: number | null;
  officialUrl?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  parkingInfo?: string | null;
  logisticsNotes?: string | null;
  syncToAiPlan: boolean;
  finishTimeSeconds?: number | null;
  bibNumber?: string | null;
  rankNote?: string | null;
  reflectionNote?: string | null;
  certificatePath?: string | null;
  certificateUrl?: string | null;
  photoPaths: string[];
  photoUrls?: RaceMediaItem[];
  externalAlbumUrl?: string | null;
  externalAlbums?: RaceExternalAlbum[];
  shareWithFriends: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RaceParseDraft {
  name?: string;
  raceDate?: string;
  startTime?: string;
  category?: RaceCategory;
  distanceKm?: number | null;
  officialUrl?: string;
  venueName?: string;
  venueAddress?: string;
  parkingInfo?: string;
  logisticsNotes?: string;
}

export interface RaceMilestoneStats {
  totalCompleted: number;
  fullCount: number;
  halfCount: number;
  ultraCount: number;
  otherCount: number;
  /** 計入百馬（全馬 + 超馬）總數 */
  marathonMilestoneCount: number;
  nextMilestoneTarget: number;
  totalDistanceKm: number;
  fullPbSeconds: number | null;
  halfPbSeconds: number | null;
}

export interface RaceCatalogEntry {
  id: string;
  officialUrl?: string | null;
  name: string;
  raceDate?: string | null;
  startTime?: string | null;
  category: RaceCategory;
  distanceKm?: number | null;
  venueName?: string | null;
  venueAddress?: string | null;
  parkingInfo?: string | null;
  logisticsNotes?: string | null;
  source: 'ai_parse' | 'user_verified';
  usageCount: number;
  updatedAt: string;
}

export type YogaJournalStyle =
  | 'vinyasa'
  | 'yin'
  | 'hatha'
  | 'restorative'
  | 'aerial'
  | 'pilates'
  | 'stretch'
  | 'self_practice'
  | 'other';

export type YogaTimeSlot = 'morning' | 'noon' | 'evening' | 'bedtime';

export interface YogaPrivateMediaItem {
  id: string;
  driveFileId: string;
  kind: 'photo' | 'video';
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
  caption?: string;
}

export interface YogaJournalEntry {
  id: string;
  userId: string;
  practiceDate: string; // YYYY-MM-DD
  timeSlot?: YogaTimeSlot | null;
  durationMinutes: number;
  style: YogaJournalStyle;
  title: string;
  locationOrTeacher?: string | null;
  focusAreas: string[];
  keyPoses?: string | null;
  propsUsed: string[];
  moodBefore?: string | null;
  moodAfter?: string | null;
  bodyAwareness?: string | null;
  notes?: string | null;
  mediaItems: YogaPrivateMediaItem[];
  createdAt: string;
  updatedAt: string;
}

export interface YogaJournalStats {
  totalSessions: number;
  totalHours: number;
  breakthroughCount: number;
  totalPhotos: number;
  totalVideos: number;
  topStyle: YogaJournalStyle | null;
}
