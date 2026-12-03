import type {
  ParsedWearableActivity,
  WearableProviderId,
  WearableProviderMeta,
  WorkoutIntensity,
} from '../../types/index.ts';

export const WEARABLE_PROVIDERS: Record<
  WearableProviderId,
  WearableProviderMeta
> = {
  strava: {
    id: 'strava',
    name: 'Strava',
    tagline: '個人開發者即可開通 OAuth2，並自動承接 Garmin / COROS / Apple Watch 活動',
    directOAuthStatus: 'ready',
    supportsFileImport: true,
    supportedExtensions: ['.gpx', '.tcx'],
    bridgeNote:
      '推薦最省力做法：在 Garmin Connect 或 COROS App 開啟自動同步至 Strava，所有跑步距離、配速與心率即可一次自動匯入。',
  },
  garmin: {
    id: 'garmin',
    name: 'Garmin Connect',
    tagline: '支援 TCX / GPX 活動檔即刻匯入；直連 Health API 預留企業合作介面',
    directOAuthStatus: 'partner_approval_required',
    supportsFileImport: true,
    supportedExtensions: ['.tcx', '.gpx'],
    bridgeNote:
      'Garmin Health API 需企業商業資格審核。MVP 階段可透過「Garmin → Strava 自動同步」或直接匯入 Garmin Connect 匯出的 .tcx / .gpx 檔立即使用。',
  },
  coros: {
    id: 'coros',
    name: 'COROS',
    tagline: '支援 Training Hub 匯出之 TCX / GPX 檔即刻解析；直連 Open API 預留介面',
    directOAuthStatus: 'partner_approval_required',
    supportsFileImport: true,
    supportedExtensions: ['.tcx', '.gpx'],
    bridgeNote:
      'COROS Open API 需合作夥伴資格申請。目前可透過「COROS App → Strava 同步」或匯入 COROS 匯出的 .tcx / .gpx 檔立即帶入配速與心率。',
  },
};

export const WEARABLE_PROVIDER_LIST: WearableProviderMeta[] =
  Object.values(WEARABLE_PROVIDERS);

export function isStravaOAuthConfigured(): boolean {
  return Boolean(
    process.env.STRAVA_CLIENT_ID &&
      process.env.STRAVA_CLIENT_SECRET &&
      process.env.STRAVA_CLIENT_ID.trim().length > 0 &&
      process.env.STRAVA_CLIENT_SECRET.trim().length > 0
  );
}

export function isGarminDirectConfigured(): boolean {
  return Boolean(
    process.env.GARMIN_CONSUMER_KEY && process.env.GARMIN_CONSUMER_SECRET
  );
}

export function isCorosDirectConfigured(): boolean {
  return Boolean(
    process.env.COROS_CLIENT_ID && process.env.COROS_CLIENT_SECRET
  );
}

export function inferRunIntensity(params: {
  distanceKm: number | null;
  durationMinutes: number;
  avgHeartRate: number | null;
  name?: string;
}): { intensity: WorkoutIntensity; estimatedRpe: number } {
  const nameLower = (params.name ?? '').toLowerCase();
  if (
    nameLower.includes('interval') ||
    nameLower.includes('間歇') ||
    nameLower.includes('track') ||
    nameLower.includes('亞索')
  ) {
    return { intensity: 'interval', estimatedRpe: 8 };
  }
  if (
    nameLower.includes('tempo') ||
    nameLower.includes('節奏') ||
    nameLower.includes('閾值')
  ) {
    return { intensity: 'tempo', estimatedRpe: 7 };
  }
  if (
    (params.distanceKm !== null && params.distanceKm >= 14) ||
    params.durationMinutes >= 75 ||
    nameLower.includes('long') ||
    nameLower.includes('lsd') ||
    nameLower.includes('長距離')
  ) {
    return { intensity: 'long_run', estimatedRpe: 6 };
  }
  if (params.avgHeartRate !== null) {
    if (params.avgHeartRate >= 170) {
      return { intensity: 'tempo', estimatedRpe: 7 };
    }
    if (params.avgHeartRate >= 155) {
      return { intensity: 'steady', estimatedRpe: 6 };
    }
  }
  return { intensity: 'easy', estimatedRpe: 4 };
}

export interface StravaRawActivity {
  id: number | string;
  name?: string;
  type?: string;
  sport_type?: string;
  start_date_local?: string;
  start_date?: string;
  distance?: number; // meters
  moving_time?: number; // seconds
  elapsed_time?: number; // seconds
  average_heartrate?: number;
}

export function mapStravaActivityToWorkout(
  raw: StravaRawActivity
): ParsedWearableActivity {
  const sport = (raw.sport_type || raw.type || 'Run').toLowerCase();
  const isYoga = sport.includes('yoga');
  const durationSec = raw.moving_time ?? raw.elapsed_time ?? 0;
  const durationMinutes = Math.max(1, Math.round(durationSec / 60));
  const distanceKm =
    typeof raw.distance === 'number' && raw.distance > 0
      ? Math.round((raw.distance / 1000) * 100) / 100
      : null;
  const avgPaceSecPerKm =
    !isYoga && distanceKm && distanceKm > 0
      ? Math.round(durationSec / distanceKm)
      : null;
  const avgHeartRate =
    typeof raw.average_heartrate === 'number'
      ? Math.round(raw.average_heartrate)
      : null;

  const workoutDate = (
    raw.start_date_local ||
    raw.start_date ||
    new Date().toISOString()
  ).slice(0, 10);

  if (isYoga) {
    return {
      source: 'strava',
      workoutDate,
      intensity: 'yoga_hatha',
      durationMinutes,
      distanceKm: null,
      avgPaceSecPerKm: null,
      avgHeartRate,
      rpe: 4,
      externalId: String(raw.id),
      notes: `Strava 同步：${raw.name ?? '瑜珈練習'}`,
    };
  }

  const inferred = inferRunIntensity({
    distanceKm,
    durationMinutes,
    avgHeartRate,
    name: raw.name,
  });

  return {
    source: 'strava',
    workoutDate,
    intensity: inferred.intensity,
    durationMinutes,
    distanceKm,
    avgPaceSecPerKm,
    avgHeartRate,
    rpe: inferred.estimatedRpe,
    externalId: String(raw.id),
    notes: `Strava 同步：${raw.name ?? '跑步活動'}`,
  };
}
