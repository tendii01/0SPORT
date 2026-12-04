import type {
  GenderOption,
  LifestylePattern,
  PersonalBioProfile,
  PreferredWorkoutTime,
  UserProfile,
} from '../../types/index.ts';

export const PERSONAL_BIO_KEY = 'personal_bio';

export const GENDER_OPTIONS: { value: GenderOption; label: string }[] = [
  { value: 'male', label: '男性' },
  { value: 'female', label: '女性' },
  { value: 'unspecified', label: '不透露' },
];

export const LIFESTYLE_OPTIONS: {
  value: LifestylePattern;
  label: string;
  description: string;
}[] = [
  {
    value: 'sedentary_office',
    label: '久坐上班族',
    description: '長時間看電腦、容易髖緊肩頸痠',
  },
  {
    value: 'standing_active',
    label: '常站立／走動工作',
    description: '白天腳部負荷較高，需顧足底小腿',
  },
  {
    value: 'shift_or_late_night',
    label: '輪班／常加班熬夜',
    description: '睡眠時間不固定，恢復節奏需彈性',
  },
  {
    value: 'flexible',
    label: '作息規律彈性',
    description: '睡眠相對穩定，可依課表節奏調整',
  },
];

export const WORKOUT_TIME_OPTIONS: {
  value: PreferredWorkoutTime;
  label: string;
}[] = [
  { value: 'morning', label: '早晨晨練' },
  { value: 'noon', label: '午間活動' },
  { value: 'evening', label: '下班傍晚' },
  { value: 'night', label: '晚間／飯後' },
  { value: 'varies', label: '時段不一定' },
];

const VALID_GENDERS = new Set<GenderOption>(['male', 'female', 'unspecified']);
const VALID_LIFESTYLES = new Set<LifestylePattern>([
  'sedentary_office',
  'standing_active',
  'shift_or_late_night',
  'flexible',
]);
const VALID_WORKOUT_TIMES = new Set<PreferredWorkoutTime>([
  'morning',
  'noon',
  'evening',
  'night',
  'varies',
]);

export function sanitizePersonalBio(
  input: Partial<PersonalBioProfile> | null | undefined
): PersonalBioProfile {
  if (!input || typeof input !== 'object') {
    return {};
  }

  const rawAge =
    input.age !== null && input.age !== undefined && input.age !== ('' as unknown)
      ? Number(input.age)
      : null;
  const age =
    rawAge !== null && Number.isFinite(rawAge) && rawAge >= 12 && rawAge <= 99
      ? Math.round(rawAge)
      : null;

  const rawHeight =
    input.heightCm !== null &&
    input.heightCm !== undefined &&
    input.heightCm !== ('' as unknown)
      ? Number(input.heightCm)
      : null;
  const heightCm =
    rawHeight !== null &&
    Number.isFinite(rawHeight) &&
    rawHeight >= 100 &&
    rawHeight <= 230
      ? Math.round(rawHeight * 10) / 10
      : null;

  const rawWeight =
    input.weightKg !== null &&
    input.weightKg !== undefined &&
    input.weightKg !== ('' as unknown)
      ? Number(input.weightKg)
      : null;
  const weightKg =
    rawWeight !== null &&
    Number.isFinite(rawWeight) &&
    rawWeight >= 30 &&
    rawWeight <= 200
      ? Math.round(rawWeight * 10) / 10
      : null;

  const gender =
    input.gender && VALID_GENDERS.has(input.gender) ? input.gender : null;
  const lifestyle =
    input.lifestyle && VALID_LIFESTYLES.has(input.lifestyle)
      ? input.lifestyle
      : null;
  const preferredWorkoutTime =
    input.preferredWorkoutTime &&
    VALID_WORKOUT_TIMES.has(input.preferredWorkoutTime)
      ? input.preferredWorkoutTime
      : null;

  return {
    age,
    gender,
    heightCm,
    weightKg,
    lifestyle,
    preferredWorkoutTime,
  };
}

export function readPersonalBio(profile: UserProfile): PersonalBioProfile {
  const raw = profile.onboardingAnswers?.[PERSONAL_BIO_KEY];
  if (!raw) return {};

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Partial<PersonalBioProfile>;
      return sanitizePersonalBio(parsed);
    } catch {
      return {};
    }
  }

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return sanitizePersonalBio(raw as unknown as Partial<PersonalBioProfile>);
  }

  return {};
}

export function serializePersonalBio(bio: PersonalBioProfile): string {
  return JSON.stringify(sanitizePersonalBio(bio));
}

export function hasAnyPersonalBio(bio: PersonalBioProfile): boolean {
  return Boolean(
    bio.age ||
      (bio.gender && bio.gender !== 'unspecified') ||
      bio.heightCm ||
      bio.weightKg ||
      bio.lifestyle ||
      bio.preferredWorkoutTime
  );
}

export interface ComputedBioMetrics {
  bmi: number | null;
  estimatedMaxHr: number | null;
  dailyWaterMinMl: number | null;
  dailyWaterMaxMl: number | null;
  dailyProteinMinG: number | null;
  dailyProteinMaxG: number | null;
}

/**
 * 依據年齡、身高、體重計算實用運動營養與心率參考指標
 * - 最大心率採用 Tanaka 公式：208 - 0.7 × 年齡（較 220 - 年齡更適合一般成人與熟齡跑者）
 * - 每日飲水基準：體重 × 30–35 ml
 * - 每日蛋白質參考（規律運動者）：體重 × 1.2–1.6 g
 */
export function computePersonalBioMetrics(
  bio: PersonalBioProfile
): ComputedBioMetrics {
  const bmi =
    bio.heightCm && bio.weightKg
      ? Math.round((bio.weightKg / Math.pow(bio.heightCm / 100, 2)) * 10) / 10
      : null;

  const estimatedMaxHr = bio.age ? Math.round(208 - 0.7 * bio.age) : null;

  const dailyWaterMinMl = bio.weightKg
    ? Math.round((bio.weightKg * 30) / 50) * 50
    : null;
  const dailyWaterMaxMl = bio.weightKg
    ? Math.round((bio.weightKg * 35) / 50) * 50
    : null;

  const dailyProteinMinG = bio.weightKg ? Math.round(bio.weightKg * 1.2) : null;
  const dailyProteinMaxG = bio.weightKg ? Math.round(bio.weightKg * 1.6) : null;

  return {
    bmi,
    estimatedMaxHr,
    dailyWaterMinMl,
    dailyWaterMaxMl,
    dailyProteinMinG,
    dailyProteinMaxG,
  };
}

export function getGenderLabel(gender: GenderOption | null | undefined): string {
  if (!gender) return '';
  return GENDER_OPTIONS.find((g) => g.value === gender)?.label ?? '';
}

export function getLifestyleLabel(
  lifestyle: LifestylePattern | null | undefined
): string {
  if (!lifestyle) return '';
  return LIFESTYLE_OPTIONS.find((l) => l.value === lifestyle)?.label ?? '';
}

export function getWorkoutTimeLabel(
  time: PreferredWorkoutTime | null | undefined
): string {
  if (!time) return '';
  return WORKOUT_TIME_OPTIONS.find((t) => t.value === time)?.label ?? '';
}
