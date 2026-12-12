import { NextResponse } from 'next/server';
import {
  parseExternalAlbums,
  sanitizeExternalAlbums,
  serializeExternalAlbums,
} from '@/lib/races/albums';
import {
  buildCatalogDedupeKey,
  normalizeRaceNameForKey,
  normalizeRaceUrlForLookup,
} from '@/lib/races/catalog';
import {
  getDefaultDistanceForCategory,
  isValidRaceCategory,
  isValidRaceStatus,
  sanitizeExternalHttpUrl,
} from '@/lib/races/races';
import {
  SCHEDULE_PREFS_KEY,
  sanitizeRunnerSchedulePreferences,
  serializeRunnerSchedulePreferences,
} from '@/lib/schedule/preferences';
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
import type {
  RaceCategory,
  RaceEvent,
  RaceExternalAlbum,
  RaceMediaItem,
  RaceStatus,
  RunnerSchedulePreferences,
} from '@/types';

const MAX_BODY_BYTES = 24 * 1024;
const RACE_MEDIA_BUCKET = 'race-media';
const SIGNED_URL_TTL_SECONDS = 3600;

interface RaceDbRow {
  id: string;
  user_id: string;
  status: RaceStatus;
  name: string;
  race_date: string;
  start_time: string | null;
  category: RaceCategory;
  distance_km: number | string | null;
  official_url: string | null;
  venue_name: string | null;
  venue_address: string | null;
  parking_info: string | null;
  logistics_notes: string | null;
  sync_to_ai_plan: boolean;
  finish_time_seconds: number | null;
  bib_number: string | null;
  rank_note: string | null;
  reflection_note: string | null;
  certificate_path: string | null;
  photo_paths: unknown;
  external_album_url: string | null;
  share_with_friends: boolean;
  created_at: string;
  updated_at: string;
}

interface UpsertRaceBody {
  id?: string;
  status?: RaceStatus;
  name?: string;
  raceDate?: string;
  startTime?: string | null;
  category?: RaceCategory;
  distanceKm?: number | string | null;
  officialUrl?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  parkingInfo?: string | null;
  logisticsNotes?: string | null;
  syncToAiPlan?: boolean;
  finishTimeSeconds?: number | null;
  bibNumber?: string | null;
  rankNote?: string | null;
  reflectionNote?: string | null;
  certificatePath?: string | null;
  photoPaths?: string[];
  externalAlbumUrl?: string | null;
  externalAlbums?: RaceExternalAlbum[];
  shareWithFriends?: boolean;
}

function sanitizeOwnedStoragePath(
  raw: unknown,
  userId: string
): string | null {
  return sanitizeOwnedRaceMediaPath(raw, userId);
}

async function resolveMediaSignedUrlMap(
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

async function deleteOwnedMediaPaths(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  rawPaths: unknown[]
): Promise<void> {
  const supabaseToRemove: string[] = [];
  const driveFileIdsToRemove: string[] = [];

  for (const rawPath of rawPaths) {
    const owned = sanitizeOwnedStoragePath(rawPath, userId);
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
          console.error('[races] failed to delete Google Drive file:', fileId);
        }
      })
    );
  }
}

function mapRowToRaceEvent(
  row: RaceDbRow,
  signedUrlMap: Map<string, string>
): RaceEvent {
  const photoPaths = Array.isArray(row.photo_paths)
    ? row.photo_paths.filter((p): p is string => typeof p === 'string')
    : [];

  const photoUrls: RaceMediaItem[] = photoPaths
    .map((path) => ({
      path,
      signedUrl: signedUrlMap.get(path) ?? '',
    }))
    .filter((item) => Boolean(item.signedUrl));

  const externalAlbums = parseExternalAlbums(row.external_album_url);

  return {
    id: row.id,
    userId: row.user_id,
    status: row.status,
    name: row.name,
    raceDate: row.race_date,
    startTime: row.start_time,
    category: row.category,
    distanceKm:
      row.distance_km !== null && row.distance_km !== undefined
        ? Number(row.distance_km)
        : null,
    officialUrl: row.official_url,
    venueName: row.venue_name,
    venueAddress: row.venue_address,
    parkingInfo: row.parking_info,
    logisticsNotes: row.logistics_notes,
    syncToAiPlan: Boolean(row.sync_to_ai_plan),
    finishTimeSeconds: row.finish_time_seconds,
    bibNumber: row.bib_number,
    rankNote: row.rank_note,
    reflectionNote: row.reflection_note,
    certificatePath: row.certificate_path,
    certificateUrl: row.certificate_path
      ? signedUrlMap.get(row.certificate_path) ?? null
      : null,
    photoPaths,
    photoUrls,
    externalAlbumUrl: externalAlbums[0]?.url ?? null,
    externalAlbums,
    shareWithFriends: Boolean(row.share_with_friends),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * 將標記「同步至 AI 排課」的即將參賽賽事自動寫入 runner_schedule_prefs.specialEvents，
 * 讓進階跑者 7 天課表自動在賽前減量、賽後安排恢復。
 */
async function syncUpcomingRacesToAiSchedule(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string
): Promise<void> {
  try {
    const [{ data: profileRow }, { data: syncedRaces }] = await Promise.all([
      supabase
        .from('profiles')
        .select('onboarding_answers')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('race_events')
        .select('id, name, race_date, distance_km, category')
        .eq('user_id', userId)
        .eq('status', 'upcoming')
        .eq('sync_to_ai_plan', true),
    ]);

    const currentAnswers =
      (profileRow?.onboarding_answers as Record<string, unknown>) ?? {};
    let existingPrefs: Partial<RunnerSchedulePreferences> = {};
    const rawPrefs = currentAnswers[SCHEDULE_PREFS_KEY];
    if (typeof rawPrefs === 'string') {
      try {
        existingPrefs = JSON.parse(rawPrefs) as Partial<RunnerSchedulePreferences>;
      } catch {
        existingPrefs = {};
      }
    } else if (rawPrefs && typeof rawPrefs === 'object') {
      existingPrefs = rawPrefs as Partial<RunnerSchedulePreferences>;
    }

    const sanitized = sanitizeRunnerSchedulePreferences(existingPrefs);
    // 保留使用者手動新增的特殊日，僅更新由賽事中心同步的項目 (id 以 race_hub_ 開頭)
    const manualEvents = sanitized.specialEvents.filter(
      (e) => !e.id.startsWith('race_hub_')
    );

    const hubEvents = (syncedRaces ?? []).map((r) => {
      const dist =
        r.distance_km !== null && r.distance_km !== undefined
          ? Number(r.distance_km)
          : getDefaultDistanceForCategory(r.category as RaceCategory) ?? 21.1;
      return {
        id: `race_hub_${r.id}`,
        date: String(r.race_date).slice(0, 10),
        type: 'race' as const,
        label: String(r.name).slice(0, 30),
        distanceKm: dist,
      };
    });

    const nextPrefs = sanitizeRunnerSchedulePreferences({
      ...sanitized,
      specialEvents: [...manualEvents, ...hubEvents],
    });

    const nextAnswers = {
      ...currentAnswers,
      [SCHEDULE_PREFS_KEY]: serializeRunnerSchedulePreferences(nextPrefs),
    };

    await supabase
      .from('profiles')
      .update({ onboarding_answers: nextAnswers })
      .eq('id', userId);
  } catch {
    // 排課同步為加值功能，失敗不影響賽事主資料儲存
  }
}

export async function GET() {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與資料同步環境' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`races:get:${user.id}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '查詢過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { data: rows, error } = await supabase
    .from('race_events')
    .select('*')
    .eq('user_id', user.id)
    .order('race_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    if (error.code === '42P01') {
      return NextResponse.json({ races: [], schemaReady: false });
    }
    return NextResponse.json(
      { error: '讀取賽事紀錄失敗，請稍後再試' },
      { status: 500 }
    );
  }

  const typedRows = (rows ?? []) as RaceDbRow[];

  // 一次批次產生所有私有照片與成績證明的短期簽名網址（1 小時有效）
  const allPaths = new Set<string>();
  for (const row of typedRows) {
    if (row.certificate_path) allPaths.add(row.certificate_path);
    if (Array.isArray(row.photo_paths)) {
      for (const p of row.photo_paths) {
        if (typeof p === 'string' && p.trim()) allPaths.add(p);
      }
    }
  }

  const pathList = Array.from(allPaths);
  const signedUrlMap = await resolveMediaSignedUrlMap(
    supabase,
    pathList,
    user.id
  );

  const races = typedRows.map((row) => mapRowToRaceEvent(row, signedUrlMap));

  return NextResponse.json({ races, schemaReady: true });
}

export async function POST(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與資料同步環境' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`races:write:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '儲存過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<UpsertRaceBody>(
    request,
    MAX_BODY_BYTES
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const body = parsed.data;
  const name = clampString(body.name, 100);
  if (!name) {
    return NextResponse.json({ error: '請輸入賽事名稱' }, { status: 400 });
  }

  const raceDate =
    typeof body.raceDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.raceDate.trim())
      ? body.raceDate.trim()
      : null;
  if (!raceDate) {
    return NextResponse.json(
      { error: '請選擇正確的賽事日期（YYYY-MM-DD）' },
      { status: 400 }
    );
  }

  const status: RaceStatus = isValidRaceStatus(body.status)
    ? body.status
    : 'upcoming';
  const category: RaceCategory = isValidRaceCategory(body.category)
    ? body.category
    : 'half_marathon';

  const rawDist =
    body.distanceKm !== undefined &&
    body.distanceKm !== null &&
    String(body.distanceKm).trim() !== ''
      ? Number(body.distanceKm)
      : NaN;
  const distanceKm =
    Number.isFinite(rawDist) && rawDist > 0 && rawDist <= 500
      ? Math.round(rawDist * 100) / 100
      : getDefaultDistanceForCategory(category);

  const rawFinish =
    body.finishTimeSeconds !== undefined && body.finishTimeSeconds !== null
      ? Number(body.finishTimeSeconds)
      : NaN;
  const finishTimeSeconds =
    Number.isFinite(rawFinish) && rawFinish > 0 && rawFinish <= 360000
      ? Math.round(rawFinish)
      : null;

  const certificatePath = sanitizeOwnedStoragePath(
    body.certificatePath,
    user.id
  );
  const photoPaths = Array.isArray(body.photoPaths)
    ? body.photoPaths
        .map((p) => sanitizeOwnedStoragePath(p, user.id))
        .filter((p): p is string => Boolean(p))
        .slice(0, 10)
    : [];

  const normalizedAlbums = Array.isArray(body.externalAlbums)
    ? sanitizeExternalAlbums(body.externalAlbums)
    : parseExternalAlbums(body.externalAlbumUrl);

  const dbPayload = {
    user_id: user.id,
    status,
    name,
    race_date: raceDate,
    start_time: clampString(body.startTime, 80),
    category,
    distance_km: distanceKm,
    official_url: sanitizeExternalHttpUrl(body.officialUrl),
    venue_name: clampString(body.venueName, 120),
    venue_address: clampString(body.venueAddress, 200),
    parking_info: clampString(body.parkingInfo, 1200),
    logistics_notes: clampString(body.logisticsNotes, 1200),
    sync_to_ai_plan: Boolean(body.syncToAiPlan),
    finish_time_seconds: status === 'completed' ? finishTimeSeconds : null,
    bib_number: clampString(body.bibNumber, 40),
    rank_note: clampString(body.rankNote, 120),
    reflection_note: clampString(body.reflectionNote, 1200),
    certificate_path: certificatePath,
    photo_paths: photoPaths,
    external_album_url: serializeExternalAlbums(normalizedAlbums),
    share_with_friends: Boolean(body.shareWithFriends),
    updated_at: new Date().toISOString(),
  };

  let savedRow: RaceDbRow | null = null;
  let removedMediaPaths: string[] = [];

  if (body.id && isValidUuid(body.id)) {
    // 先查出舊的圖片路徑，更新成功後自動刪除已被移除或替換的 Google Drive / Supabase 檔案
    const { data: prevRow } = await supabase
      .from('race_events')
      .select('certificate_path, photo_paths')
      .eq('id', body.id)
      .eq('user_id', user.id)
      .maybeSingle();

    const { data, error } = await supabase
      .from('race_events')
      .update(dbPayload)
      .eq('id', body.id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: '更新賽事失敗，請確認賽事是否存在' },
        { status: 500 }
      );
    }
    savedRow = data as RaceDbRow;

    if (prevRow) {
      const keptSet = new Set<string>([
        ...(savedRow.certificate_path ? [savedRow.certificate_path] : []),
        ...(Array.isArray(savedRow.photo_paths)
          ? savedRow.photo_paths.filter((p): p is string => typeof p === 'string')
          : []),
      ]);
      const prevPaths: string[] = [
        ...(typeof prevRow.certificate_path === 'string'
          ? [prevRow.certificate_path]
          : []),
        ...(Array.isArray(prevRow.photo_paths)
          ? prevRow.photo_paths.filter((p): p is string => typeof p === 'string')
          : []),
      ];
      removedMediaPaths = prevPaths.filter((p) => !keptSet.has(p));
    }
  } else {
    const { data, error } = await supabase
      .from('race_events')
      .insert(dbPayload)
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: '新增賽事失敗，請稍後再試' },
        { status: 500 }
      );
    }
    savedRow = data as RaceDbRow;
  }

  // 清除編輯時被移除或替換掉的雲端圖片（Google Drive / Supabase Storage）
  if (removedMediaPaths.length > 0) {
    await deleteOwnedMediaPaths(supabase, user.id, removedMediaPaths);
  }

  // 同步更新進階跑者 AI 賽前減量排課
  await syncUpcomingRacesToAiSchedule(supabase, user.id);

  // 同步將「公開簡章欄位」收錄／補充至共用賽事資料庫（絕不寫入任何個人成績、號碼布或私密筆記）
  const hasPublicInfo = Boolean(
    savedRow.official_url ||
      savedRow.venue_name ||
      savedRow.venue_address ||
      savedRow.parking_info ||
      savedRow.logistics_notes
  );
  if (hasPublicInfo && savedRow.name.trim().length >= 2) {
    const normUrl = normalizeRaceUrlForLookup(savedRow.official_url);
    const dedupeKey = buildCatalogDedupeKey({
      normalizedUrl: normUrl,
      name: savedRow.name,
      raceDate: savedRow.race_date,
    });
    if (dedupeKey) {
      try {
        await supabase.rpc('upsert_race_catalog_entry', {
          p_dedupe_key: dedupeKey,
          p_normalized_url: normUrl,
          p_official_url: savedRow.official_url,
          p_name: savedRow.name,
          p_normalized_name: normalizeRaceNameForKey(savedRow.name),
          p_race_date: savedRow.race_date,
          p_start_time: savedRow.start_time,
          p_category: savedRow.category,
          p_distance_km:
            savedRow.distance_km !== null ? Number(savedRow.distance_km) : null,
          p_venue_name: savedRow.venue_name,
          p_venue_address: savedRow.venue_address,
          p_parking_info: savedRow.parking_info,
          p_logistics_notes: savedRow.logistics_notes,
          p_source: 'user_verified',
          p_force_overwrite: false,
        });
      } catch {
        // 若尚未套用 v4 SQL，不影響使用者個人賽事儲存
      }
    }
  }

  // 為剛存好的賽事補上簽名圖片網址
  const mediaPaths = [
    ...(savedRow.certificate_path ? [savedRow.certificate_path] : []),
    ...(Array.isArray(savedRow.photo_paths)
      ? savedRow.photo_paths.filter((p): p is string => typeof p === 'string')
      : []),
  ];
  const signedUrlMap = await resolveMediaSignedUrlMap(
    supabase,
    mediaPaths,
    user.id
  );

  return NextResponse.json({
    ok: true,
    race: mapRowToRaceEvent(savedRow, signedUrlMap),
  });
}

export async function DELETE(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與資料同步環境' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`races:delete:${user.id}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '刪除過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: '無效的賽事編號' }, { status: 400 });
  }

  // 先查出相關圖片路徑，刪除資料後一併清理 Storage 空間
  const { data: existing } = await supabase
    .from('race_events')
    .select('certificate_path, photo_paths')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  const { error } = await supabase
    .from('race_events')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json(
      { error: '刪除賽事失敗，請稍後再試' },
      { status: 500 }
    );
  }

  if (existing) {
    await deleteOwnedMediaPaths(supabase, user.id, [
      existing.certificate_path,
      ...(Array.isArray(existing.photo_paths) ? existing.photo_paths : []),
    ]);
  }

  await syncUpcomingRacesToAiSchedule(supabase, user.id);

  return NextResponse.json({ ok: true });
}
