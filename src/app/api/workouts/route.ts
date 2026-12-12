import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import { isValidUuid } from '@/lib/social/friends';
import {
  createSignedDriveProxyUrl,
  deleteGoogleDriveFile,
  isGoogleDriveMediaPath,
  parseGoogleDriveMediaPath,
  sanitizeOwnedRaceMediaPath,
} from '@/lib/storage/google-drive';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { RaceMediaItem, WorkoutIntensity, WorkoutLog } from '@/types';

const RACE_MEDIA_BUCKET = 'race-media';
const SIGNED_URL_TTL_SECONDS = 3600;
const MAX_WORKOUT_PHOTOS = 10;

const VALID_INTENSITIES: WorkoutIntensity[] = [
  'rest',
  'walk_easy',
  'walk_brisk',
  'walk_power',
  'slow_jog_interval',
  'slow_jog',
  'run_walk',
  'easy',
  'steady',
  'tempo',
  'interval',
  'long_run',
  'yoga_restorative',
  'yoga_hatha',
  'yoga_flow',
];

interface WorkoutPayload {
  workoutDate?: string;
  intensity: WorkoutIntensity;
  durationMinutes: number;
  rpe: number;
  steps?: number | null;
  distanceKm?: number | null;
  avgPaceSecPerKm?: number | null;
  avgHeartRate?: number | null;
  notes?: string;
  photoPaths?: unknown;
  sharedPhotoPaths?: unknown;
}

interface PatchWorkoutPhotosPayload {
  id?: string;
  photoPaths?: unknown;
  sharedPhotoPaths?: unknown;
}

async function resolveWorkoutPhotoUrlMap(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  paths: string[],
  viewerId: string
): Promise<Map<string, string>> {
  const signedMap = new Map<string, string>();
  const supabasePaths: string[] = [];

  for (const path of paths) {
    if (isGoogleDriveMediaPath(path)) {
      const proxyUrl = createSignedDriveProxyUrl({
        path,
        viewerId,
        ttlSeconds: SIGNED_URL_TTL_SECONDS,
      });
      if (proxyUrl) signedMap.set(path, proxyUrl);
    } else if (path) {
      supabasePaths.push(path);
    }
  }

  if (supabasePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from(RACE_MEDIA_BUCKET)
      .createSignedUrls(supabasePaths, SIGNED_URL_TTL_SECONDS);

    if (Array.isArray(signedList)) {
      for (const item of signedList) {
        if (item.path && item.signedUrl) {
          signedMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  return signedMap;
}

async function deleteOwnedWorkoutMedia(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  rawPaths: unknown[]
): Promise<void> {
  const supabaseToRemove: string[] = [];
  const driveFileIdsToRemove: string[] = [];

  for (const rawPath of rawPaths) {
    const owned = sanitizeOwnedRaceMediaPath(rawPath, userId);
    if (!owned) continue;
    if (isGoogleDriveMediaPath(owned)) {
      const parsed = parseGoogleDriveMediaPath(owned);
      if (parsed) driveFileIdsToRemove.push(parsed.fileId);
    } else {
      supabaseToRemove.push(owned);
    }
  }

  if (supabaseToRemove.length > 0) {
    await supabase.storage.from(RACE_MEDIA_BUCKET).remove(supabaseToRemove);
  }
  if (driveFileIdsToRemove.length > 0) {
    await Promise.allSettled(
      driveFileIdsToRemove.map(async (fileId) => {
        const ok = await deleteGoogleDriveFile(fileId);
        if (!ok) {
          console.error('[workouts] failed to delete Google Drive file:', fileId);
        }
      })
    );
  }
}

function mapRowToWorkout(
  row: Record<string, unknown>,
  signedUrlMap?: Map<string, string>
): WorkoutLog {
  const photoPaths = Array.isArray(row.photo_paths)
    ? row.photo_paths.filter((p): p is string => typeof p === 'string')
    : [];
  const pathSet = new Set(photoPaths);
  const sharedPhotoPaths = Array.isArray(row.shared_photo_paths)
    ? row.shared_photo_paths.filter(
        (p): p is string => typeof p === 'string' && pathSet.has(p)
      )
    : [];
  const photoUrls: RaceMediaItem[] = signedUrlMap
    ? photoPaths
        .map((path) => ({
          path,
          signedUrl: signedUrlMap.get(path) ?? '',
        }))
        .filter((item) => Boolean(item.signedUrl))
    : [];

  return {
    id: String(row.id),
    userId: String(row.user_id),
    workoutDate: String(row.workout_date),
    intensity: row.intensity as WorkoutIntensity,
    durationMinutes: Number(row.duration_minutes),
    rpe: Number(row.rpe),
    steps:
      row.steps !== null && row.steps !== undefined ? Number(row.steps) : null,
    distanceKm:
      row.distance_km !== null && row.distance_km !== undefined
        ? Number(row.distance_km)
        : null,
    avgPaceSecPerKm:
      row.avg_pace_sec_per_km !== null && row.avg_pace_sec_per_km !== undefined
        ? Number(row.avg_pace_sec_per_km)
        : null,
    avgHeartRate:
      row.avg_heart_rate !== null && row.avg_heart_rate !== undefined
        ? Number(row.avg_heart_rate)
        : null,
    stravaActivityId:
      row.strava_activity_id ? String(row.strava_activity_id) : null,
    notes: row.notes ? String(row.notes) : undefined,
    photoPaths,
    sharedPhotoPaths,
    photoUrls,
  };
}

export async function GET() {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ workouts: [], mode: 'guest' });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('workout_logs')
    .select('*')
    .eq('user_id', user.id)
    .order('workout_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data ?? []) as Record<string, unknown>[];
  const allPaths = new Set<string>();
  for (const r of rows) {
    if (Array.isArray(r.photo_paths)) {
      for (const p of r.photo_paths) {
        if (typeof p === 'string' && p.trim()) allPaths.add(p.trim());
      }
    }
  }
  const signedMap = await resolveWorkoutPhotoUrlMap(
    supabase,
    Array.from(allPaths),
    user.id
  );

  return NextResponse.json({
    workouts: rows.map((row) => mapRowToWorkout(row, signedMap)),
  });
}

export async function POST(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: '不允許跨站請求' }, { status: 403 });
  }

  const parsedBody = await parseJsonWithLimit<WorkoutPayload>(request, 24 * 1024);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  if (!VALID_INTENSITIES.includes(body.intensity)) {
    return NextResponse.json({ error: '無效的課表強度類型' }, { status: 400 });
  }

  const durationMinutes = Number(body.durationMinutes);
  const rpe = Number(body.rpe);

  if (
    Number.isNaN(durationMinutes) ||
    durationMinutes < 0 ||
    durationMinutes > 600
  ) {
    return NextResponse.json({ error: '運動時間數值不合理' }, { status: 400 });
  }

  if (Number.isNaN(rpe) || rpe < 1 || rpe > 10) {
    return NextResponse.json({ error: 'RPE 需介於 1 到 10 之間' }, { status: 400 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase 尚未設定，請於訪客模式使用本地儲存' },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const rate = checkRateLimit(`workouts:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `操作過於頻繁，請稍候 ${rate.retryAfterSec} 秒再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const workoutDate =
    body.workoutDate?.slice(0, 10) || new Date().toISOString().slice(0, 10);

  const safeSteps =
    body.steps !== undefined && body.steps !== null && !Number.isNaN(Number(body.steps))
      ? Math.min(200_000, Math.max(0, Math.round(Number(body.steps))))
      : null;

  const safeDistanceKm =
    body.distanceKm !== undefined &&
    body.distanceKm !== null &&
    Number.isFinite(Number(body.distanceKm)) &&
    Number(body.distanceKm) >= 0 &&
    Number(body.distanceKm) <= 300
      ? Number(body.distanceKm)
      : null;

  const safePace =
    body.avgPaceSecPerKm !== undefined &&
    body.avgPaceSecPerKm !== null &&
    Number.isFinite(Number(body.avgPaceSecPerKm)) &&
    Number(body.avgPaceSecPerKm) >= 120 &&
    Number(body.avgPaceSecPerKm) <= 1800
      ? Math.round(Number(body.avgPaceSecPerKm))
      : null;

  const safeHr =
    body.avgHeartRate !== undefined &&
    body.avgHeartRate !== null &&
    Number.isFinite(Number(body.avgHeartRate)) &&
    Number(body.avgHeartRate) >= 30 &&
    Number(body.avgHeartRate) <= 230
      ? Math.round(Number(body.avgHeartRate))
      : null;

  const safePhotoPaths = Array.isArray(body.photoPaths)
    ? body.photoPaths
        .map((p) => sanitizeOwnedRaceMediaPath(p, user.id))
        .filter((p): p is string => Boolean(p))
        .slice(0, MAX_WORKOUT_PHOTOS)
    : [];
  const safePhotoSet = new Set(safePhotoPaths);
  const safeSharedPhotoPaths = Array.isArray(body.sharedPhotoPaths)
    ? body.sharedPhotoPaths
        .map((p) => sanitizeOwnedRaceMediaPath(p, user.id))
        .filter((p): p is string => typeof p === 'string' && safePhotoSet.has(p))
        .slice(0, MAX_WORKOUT_PHOTOS)
    : [];

  const insertPayload: Record<string, unknown> = {
    user_id: user.id,
    workout_date: workoutDate,
    intensity: body.intensity,
    duration_minutes: durationMinutes,
    rpe,
    steps: safeSteps,
    distance_km: safeDistanceKm,
    avg_pace_sec_per_km: safePace,
    avg_heart_rate: safeHr,
    notes: clampString(body.notes, 500),
    photo_paths: safePhotoPaths,
    shared_photo_paths: safeSharedPhotoPaths,
  };

  let { data, error } = await supabase
    .from('workout_logs')
    .insert(insertPayload)
    .select('*')
    .single();

  // 若資料庫尚未套用 v10 或 v9 升級，優雅降級確保日常紀錄不中斷
  if (error && error.code === '42703') {
    delete insertPayload.shared_photo_paths;
    const retryV9 = await supabase
      .from('workout_logs')
      .insert(insertPayload)
      .select('*')
      .single();
    if (retryV9.error && retryV9.error.code === '42703') {
      delete insertPayload.photo_paths;
      const retryBase = await supabase
        .from('workout_logs')
        .insert(insertPayload)
        .select('*')
        .single();
      data = retryBase.data;
      error = retryBase.error;
    } else {
      data = retryV9.data;
      error = retryV9.error;
    }
  }

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message || '儲存運動紀錄失敗' },
      { status: 500 }
    );
  }

  const savedRow = data as Record<string, unknown>;
  const savedPaths = Array.isArray(savedRow.photo_paths)
    ? savedRow.photo_paths.filter((p): p is string => typeof p === 'string')
    : [];
  const signedMap = await resolveWorkoutPhotoUrlMap(supabase, savedPaths, user.id);

  return NextResponse.json({
    workout: mapRowToWorkout(savedRow, signedMap),
  });
}

/**
 * 更新既有運動紀錄的照片清單（支援最多 10 張，包含手錶匯入紀錄補傳照片；移除時同步清理 Google Drive 舊檔）
 */
export async function PATCH(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: '不允許跨站請求' }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase 尚未設定' }, { status: 503 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const rate = checkRateLimit(`workouts:patch:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `操作過於頻繁，請稍候 ${rate.retryAfterSec} 秒再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsedBody = await parseJsonWithLimit<PatchWorkoutPhotosPayload>(
    request,
    16 * 1024
  );
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }

  const id = parsedBody.data.id;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: '無效的運動紀錄編號' }, { status: 400 });
  }

  const { data: prevRow, error: prevErr } = await supabase
    .from('workout_logs')
    .select('photo_paths, shared_photo_paths')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (prevErr && prevErr.code === '42703') {
    return NextResponse.json(
      { error: '每日照片分享欄位尚未升級，請先在 Supabase 執行 migration_v10 SQL 腳本' },
      { status: 503 }
    );
  }

  const prevPaths = Array.isArray(prevRow?.photo_paths)
    ? prevRow.photo_paths.filter((p): p is string => typeof p === 'string')
    : [];
  const prevSharedPaths = Array.isArray(prevRow?.shared_photo_paths)
    ? prevRow.shared_photo_paths.filter((p): p is string => typeof p === 'string')
    : [];

  const nextPhotoPaths =
    parsedBody.data.photoPaths !== undefined
      ? Array.isArray(parsedBody.data.photoPaths)
        ? parsedBody.data.photoPaths
            .map((p) => sanitizeOwnedRaceMediaPath(p, user.id))
            .filter((p): p is string => Boolean(p))
            .slice(0, MAX_WORKOUT_PHOTOS)
        : []
      : prevPaths;

  const nextPhotoSet = new Set(nextPhotoPaths);
  const nextSharedPaths =
    parsedBody.data.sharedPhotoPaths !== undefined
      ? Array.isArray(parsedBody.data.sharedPhotoPaths)
        ? parsedBody.data.sharedPhotoPaths
            .map((p) => sanitizeOwnedRaceMediaPath(p, user.id))
            .filter(
              (p): p is string => typeof p === 'string' && nextPhotoSet.has(p)
            )
            .slice(0, MAX_WORKOUT_PHOTOS)
        : []
      : prevSharedPaths.filter((p) => nextPhotoSet.has(p));

  const { data, error } = await supabase
    .from('workout_logs')
    .update({
      photo_paths: nextPhotoPaths,
      shared_photo_paths: nextSharedPaths,
    })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error || !data) {
    if (error?.code === '42703') {
      return NextResponse.json(
        { error: '每日照片分享欄位尚未升級，請先在 Supabase 執行 migration_v10 SQL 腳本' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: '更新運動照片失敗，請稍後再試' },
      { status: 500 }
    );
  }

  // 自動清理被移除的 Google Drive / Supabase 舊照片
  const keptSet = new Set(nextPhotoPaths);
  const removedPaths = prevPaths.filter((p) => !keptSet.has(p));
  if (removedPaths.length > 0) {
    await deleteOwnedWorkoutMedia(supabase, user.id, removedPaths);
  }

  const signedMap = await resolveWorkoutPhotoUrlMap(
    supabase,
    nextPhotoPaths,
    user.id
  );

  return NextResponse.json({
    ok: true,
    workout: mapRowToWorkout(data as Record<string, unknown>, signedMap),
  });
}

export async function DELETE(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: '不允許跨站請求' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: '缺少紀錄 ID' }, { status: 400 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase 尚未設定' }, { status: 503 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const rate = checkRateLimit(`workouts:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `操作過於頻繁，請稍候 ${rate.retryAfterSec} 秒再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  // 先查出相關照片路徑，刪除紀錄後同步清理 Google Drive / Supabase 檔案
  let existingPhotoPaths: unknown[] = [];
  const { data: existingRow } = await supabase
    .from('workout_logs')
    .select('photo_paths')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (existingRow && Array.isArray(existingRow.photo_paths)) {
    existingPhotoPaths = existingRow.photo_paths;
  }

  const { error } = await supabase
    .from('workout_logs')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (existingPhotoPaths.length > 0) {
    await deleteOwnedWorkoutMedia(supabase, user.id, existingPhotoPaths);
  }

  return NextResponse.json({ deletedId: id });
}
