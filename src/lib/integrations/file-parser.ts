import { inferRunIntensity } from './providers.ts';
import type { ParsedWearableActivity, WearableProviderId } from '../../types/index.ts';

/**
 * 將 TCX/GPX 內的 UTC ISO 時間戳轉為使用者本地時區日期 (YYYY-MM-DD)，
 * 避免台灣早上跑步（如 06:00 UTC+8 = 前一天 22:00Z）被誤判成前一天。
 */
export function formatTimestampToLocalDate(
  input: string | number,
  timeZone?: string
): string {
  const date = typeof input === 'number' ? new Date(input) : new Date(input);
  if (Number.isNaN(date.getTime())) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  }

  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function detectSourcePlatform(
  xml: string,
  filename: string
): WearableProviderId | 'file_import' {
  // 1. 移除 TCX/GPX 標準 XML Schema 網址（所有 TCX 檔包含 COROS 皆帶有 www.garmin.com/xmlschemas，不可誤判）
  const cleanedXml = xml
    .replace(/https?:\/\/www\.garmin\.com\/xmlschemas[^\s"'<>]*/gi, '')
    .replace(/xmlns(?::[a-z0-9_]+)?="[^"]*"/gi, '')
    .replace(/xsi:schemaLocation="[^"]*"/gi, '');

  // 2. 優先從 <Creator>、<Author>、<metadata> 與檔案開頭/結尾擷取品牌（COROS 常將 <Author>/<Creator> 放在檔尾）
  const creatorMatches = [
    ...cleanedXml.matchAll(/<(?:Creator|Author)\b[^>]*>[\s\S]*?<\/(?:Creator|Author)>/gi),
  ]
    .map((m) => m[0])
    .join(' ');

  const sample = `${filename} ${creatorMatches} ${cleanedXml.slice(0, 1500)} ${cleanedXml.slice(-2000)}`.toLowerCase();

  if (
    sample.includes('coros') ||
    sample.includes('pace 2') ||
    sample.includes('pace 3') ||
    sample.includes('pace pro') ||
    sample.includes('apex') ||
    sample.includes('vertix')
  ) {
    return 'coros';
  }
  if (
    sample.includes('garmin') ||
    sample.includes('forerunner') ||
    sample.includes('fenix') ||
    sample.includes('epix') ||
    sample.includes('instinct') ||
    sample.includes('venu')
  ) {
    return 'garmin';
  }
  if (sample.includes('strava')) {
    return 'strava';
  }
  return 'file_import';
}

function parseTcx(xml: string, filename: string): ParsedWearableActivity {
  const source = detectSourcePlatform(xml, filename);

  // Extract start date from <Id> or <Lap StartTime="..."> and convert UTC -> local date
  const idMatch = xml.match(/<Id>\s*([0-9T:\-.Z+]+)\s*<\/Id>/i);
  const lapStartMatch = xml.match(/<Lap[^>]*StartTime="([^"]+)"/i);
  const rawDate = idMatch?.[1] || lapStartMatch?.[1] || new Date().toISOString();
  const workoutDate = formatTimestampToLocalDate(rawDate);

  // Extract lap totals
  const lapMatches = [...xml.matchAll(/<Lap\b[\s\S]*?<\/Lap>/gi)];
  let totalTimeSec = 0;
  let totalDistanceMeters = 0;
  let weightedHrSum = 0;
  let weightedHrTime = 0;

  for (const match of lapMatches) {
    const lapXml = match[0];
    const timeMatch = lapXml.match(/<TotalTimeSeconds>\s*([0-9.]+)\s*<\/TotalTimeSeconds>/i);
    const distMatch = lapXml.match(/<DistanceMeters>\s*([0-9.]+)\s*<\/DistanceMeters>/i);
    const hrMatch = lapXml.match(
      /<AverageHeartRateBpm>[\s\S]*?<Value>\s*([0-9.]+)\s*<\/Value>[\s\S]*?<\/AverageHeartRateBpm>/i
    );

    const lapTime = timeMatch ? Number(timeMatch[1]) : 0;
    const lapDist = distMatch ? Number(distMatch[1]) : 0;
    const lapHr = hrMatch ? Number(hrMatch[1]) : null;

    if (!Number.isNaN(lapTime)) totalTimeSec += lapTime;
    if (!Number.isNaN(lapDist)) totalDistanceMeters += lapDist;
    if (lapHr !== null && !Number.isNaN(lapHr) && lapTime > 0) {
      weightedHrSum += lapHr * lapTime;
      weightedHrTime += lapTime;
    }
  }

  // Fallback: compute HR average from trackpoints if Lap AvgHR missing
  let avgHeartRate: number | null =
    weightedHrTime > 0 ? Math.round(weightedHrSum / weightedHrTime) : null;
  if (avgHeartRate === null) {
    const hrPoints = [
      ...xml.matchAll(
        /<HeartRateBpm>[\s\S]*?<Value>\s*([0-9.]+)\s*<\/Value>[\s\S]*?<\/HeartRateBpm>/gi
      ),
    ]
      .map((m) => Number(m[1]))
      .filter((n) => !Number.isNaN(n) && n > 30);
    if (hrPoints.length > 0) {
      avgHeartRate = Math.round(
        hrPoints.reduce((acc, v) => acc + v, 0) / hrPoints.length
      );
    }
  }

  if (totalTimeSec <= 0) {
    throw new Error('TCX 檔案中找不到有效的運動時間資料');
  }

  const durationMinutes = Math.max(1, Math.round(totalTimeSec / 60));
  const distanceKm =
    totalDistanceMeters > 0
      ? Math.round((totalDistanceMeters / 1000) * 100) / 100
      : null;
  const avgPaceSecPerKm =
    distanceKm && distanceKm > 0 ? Math.round(totalTimeSec / distanceKm) : null;

  const inferred = inferRunIntensity({
    distanceKm,
    durationMinutes,
    avgHeartRate,
    name: filename,
  });

  const label =
    source === 'garmin'
      ? 'Garmin TCX 匯入'
      : source === 'coros'
      ? 'COROS TCX 匯入'
      : 'TCX 活動檔匯入';

  return {
    source,
    workoutDate,
    intensity: inferred.intensity,
    durationMinutes,
    distanceKm,
    avgPaceSecPerKm,
    avgHeartRate,
    rpe: inferred.estimatedRpe,
    notes: `${label} (${filename})`,
  };
}

function parseGpx(xml: string, filename: string): ParsedWearableActivity {
  const source = detectSourcePlatform(xml, filename);
  const nameMatch = xml.match(/<name>\s*([^<]+?)\s*<\/name>/i);
  const activityName = nameMatch?.[1]?.trim() || filename;

  const trkptMatches = [
    ...xml.matchAll(
      /<trkpt\b[^>]*lat="([0-9.\-+]+)"[^>]*lon="([0-9.\-+]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi
    ),
  ];

  if (trkptMatches.length < 2) {
    throw new Error('GPX 檔案缺少足夠的 GPS 軌跡點（至少需 2 個 trkpt）');
  }

  let totalDistanceMeters = 0;
  let firstTimeMs: number | null = null;
  let lastTimeMs: number | null = null;
  let prevLat: number | null = null;
  let prevLon: number | null = null;
  const hrValues: number[] = [];

  for (const match of trkptMatches) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    const inner = match[3];

    if (prevLat !== null && prevLon !== null) {
      const seg = haversineDistanceMeters(prevLat, prevLon, lat, lon);
      if (seg >= 0 && seg < 5000) {
        totalDistanceMeters += seg;
      }
    }
    prevLat = lat;
    prevLon = lon;

    const timeMatch = inner.match(/<time>\s*([^<]+)\s*<\/time>/i);
    if (timeMatch) {
      const ts = Date.parse(timeMatch[1].trim());
      if (!Number.isNaN(ts)) {
        if (firstTimeMs === null) firstTimeMs = ts;
        lastTimeMs = ts;
      }
    }

    const hrMatch = inner.match(/<(?:[a-z0-9_]+:)?hr>\s*([0-9.]+)\s*<\/(?:[a-z0-9_]+:)?hr>/i);
    if (hrMatch) {
      const hr = Number(hrMatch[1]);
      if (!Number.isNaN(hr) && hr > 30 && hr < 240) {
        hrValues.push(hr);
      }
    }
  }

  const totalTimeSec =
    firstTimeMs !== null && lastTimeMs !== null && lastTimeMs > firstTimeMs
      ? (lastTimeMs - firstTimeMs) / 1000
      : Math.max(600, Math.round((totalDistanceMeters / 1000) * 360));

  const durationMinutes = Math.max(1, Math.round(totalTimeSec / 60));
  const distanceKm =
    totalDistanceMeters > 0
      ? Math.round((totalDistanceMeters / 1000) * 100) / 100
      : null;
  const avgPaceSecPerKm =
    distanceKm && distanceKm > 0 ? Math.round(totalTimeSec / distanceKm) : null;
  const avgHeartRate =
    hrValues.length > 0
      ? Math.round(hrValues.reduce((a, b) => a + b, 0) / hrValues.length)
      : null;

  const workoutDate = firstTimeMs
    ? formatTimestampToLocalDate(firstTimeMs)
    : formatTimestampToLocalDate(Date.now());

  const inferred = inferRunIntensity({
    distanceKm,
    durationMinutes,
    avgHeartRate,
    name: activityName,
  });

  const label =
    source === 'garmin'
      ? 'Garmin GPX 匯入'
      : source === 'coros'
      ? 'COROS GPX 匯入'
      : 'GPX 活動檔匯入';

  return {
    source,
    workoutDate,
    intensity: inferred.intensity,
    durationMinutes,
    distanceKm,
    avgPaceSecPerKm,
    avgHeartRate,
    rpe: inferred.estimatedRpe,
    notes: `${label}：${activityName}`,
  };
}

/**
 * 解析 Garmin Connect / COROS / Strava 匯出的 .tcx 或 .gpx 活動檔案
 */
export function parseWearableActivityFile(
  filename: string,
  content: string
): ParsedWearableActivity {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error('檔案內容為空');
  }

  const lowerName = filename.toLowerCase();
  if (lowerName.endsWith('.fit') || lowerName.endsWith('.zip')) {
    throw new Error(
      '偵測到 .fit / .zip 壓縮檔，請於 Garmin Connect 或 COROS 匯出時選擇「TCX」或「GPX」格式檔案'
    );
  }
  if (lowerName.endsWith('.tcx') || trimmed.includes('<TrainingCenterDatabase')) {
    return parseTcx(trimmed, filename);
  }
  if (lowerName.endsWith('.gpx') || trimmed.includes('<gpx')) {
    return parseGpx(trimmed, filename);
  }

  throw new Error('目前僅支援 Garmin / COROS 匯出的 .tcx 或 .gpx 檔案');
}
