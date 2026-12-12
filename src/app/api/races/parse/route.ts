import { NextResponse } from 'next/server';
import {
  buildCatalogDedupeKey,
  extractCandidateRaceNameFromText,
  normalizeRaceNameForKey,
  normalizeRaceUrlForLookup,
} from '@/lib/races/catalog';
import {
  extractReadableTextFromHtml,
  isHumanVerificationOrBlockedPage,
  parseRaceInfoWithGemini,
  type RaceParseImageInput,
} from '@/lib/races/parser';
import { isSafePublicFetchUrl } from '@/lib/races/races';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { RaceCategory, RaceParseDraft } from '@/types';

export const maxDuration = 30;
export const preferredRegion = ['hnd1', 'sin1', 'iad1'];

const MAX_BODY_BYTES = 3 * 1024 * 1024; // 支援最多 3 張壓縮簡章截圖供 AI 看圖辨識
const MAX_FETCH_HTML_BYTES = 500 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface ParseRaceBody {
  url?: string;
  rawText?: string;
  raceNameHint?: string;
  forceRefresh?: boolean;
  images?: Array<{ mimeType?: string; data?: string }>;
}

function sanitizeParseImages(raw: unknown): RaceParseImageInput[] {
  if (!Array.isArray(raw)) return [];
  const out: RaceParseImageInput[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { mimeType?: unknown; data?: unknown };
    const mimeType =
      typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
    const data = typeof obj.data === 'string' ? obj.data.trim() : '';
    if (
      !ALLOWED_IMAGE_MIMES.has(mimeType) ||
      !data ||
      data.length > 1_200_000 ||
      !/^[A-Za-z0-9+/=]+$/.test(data)
    ) {
      continue;
    }
    out.push({
      mimeType: mimeType as RaceParseImageInput['mimeType'],
      data,
    });
  }
  return out;
}

interface CatalogMatchRow {
  id: string;
  official_url: string | null;
  name: string;
  race_date: string | null;
  start_time: string | null;
  category: RaceCategory;
  distance_km: number | string | null;
  venue_name: string | null;
  venue_address: string | null;
  parking_info: string | null;
  logistics_notes: string | null;
}

function catalogRowToDraft(row: CatalogMatchRow): RaceParseDraft {
  return {
    name: row.name,
    raceDate: row.race_date ?? undefined,
    startTime: row.start_time ?? undefined,
    category: row.category,
    distanceKm:
      row.distance_km !== null && row.distance_km !== undefined
        ? Number(row.distance_km)
        : null,
    officialUrl: row.official_url ?? undefined,
    venueName: row.venue_name ?? undefined,
    venueAddress: row.venue_address ?? undefined,
    parkingInfo: row.parking_info ?? undefined,
    logisticsNotes: row.logistics_notes ?? undefined,
  };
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
    return NextResponse.json(
      { error: '請先登入帳號後再使用 AI 智慧整理賽事資訊' },
      { status: 401 }
    );
  }

  const parsed = await parseJsonWithLimit<ParseRaceBody>(
    request,
    MAX_BODY_BYTES
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const rawUrl = clampString(parsed.data.url, 600);
  const pastedText = clampString(parsed.data.rawText, 24000);
  const raceNameHint = clampString(parsed.data.raceNameHint, 80);
  const forceRefresh = Boolean(parsed.data.forceRefresh);
  const parsedImages = sanitizeParseImages(parsed.data.images);

  if (!rawUrl && !pastedText && !raceNameHint && parsedImages.length === 0) {
    return NextResponse.json(
      { error: '請貼上賽事官網網址、簡章文字，或上傳官網簡章截圖讓 AI 整理' },
      { status: 400 }
    );
  }

  let safeUrl: string | undefined;
  let normalizedUrl: string | null = null;

  if (rawUrl) {
    const urlCheck = isSafePublicFetchUrl(rawUrl);
    if (!urlCheck.ok || !urlCheck.url) {
      return NextResponse.json(
        { error: urlCheck.reason || '網址格式不正確' },
        { status: 400 }
      );
    }
    safeUrl = urlCheck.url;
    normalizedUrl = normalizeRaceUrlForLookup(safeUrl);
  }

  // =========================================================================
  // 第一優先：在抓取外部網站與呼叫 Gemini AI 之前，先查共用賽事資料庫！
  // 若資料庫已有記載且未要求強制重抓，直接回傳資料庫標準內容（0 爬蟲、0 AI 額度）
  // =========================================================================
  if (!forceRefresh && parsedImages.length === 0) {
    try {
      let cachedRow: CatalogMatchRow | null = null;

      // 1A. 優先以正規化網址精準比對
      if (normalizedUrl) {
        const { data } = await supabase
          .from('race_catalog')
          .select(
            'id, official_url, name, race_date, start_time, category, distance_km, venue_name, venue_address, parking_info, logistics_notes'
          )
          .eq('normalized_url', normalizedUrl)
          .limit(1)
          .maybeSingle();

        if (data) {
          cachedRow = data as CatalogMatchRow;
        }
      }

      // 1B. 若未命中網址，改以候選賽事名稱比對資料庫
      if (!cachedRow) {
        const candidateName =
          raceNameHint || extractCandidateRaceNameFromText(pastedText);
        const normName = normalizeRaceNameForKey(candidateName);
        if (normName.length >= 4) {
          const { data } = await supabase
            .from('race_catalog')
            .select(
              'id, official_url, name, race_date, start_time, category, distance_km, venue_name, venue_address, parking_info, logistics_notes'
            )
            .eq('normalized_name', normName)
            .order('race_date', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (data) {
            cachedRow = data as CatalogMatchRow;
          }
        }
      }

      if (cachedRow) {
        // 紀錄資料庫命中次數（不阻塞回應）
        await supabase.rpc('touch_race_catalog_usage', {
          p_catalog_id: cachedRow.id,
        });

        return NextResponse.json({
          ok: true,
          source: 'catalog_cache',
          cached: true,
          savedToCatalog: true,
          catalogId: cachedRow.id,
          draft: catalogRowToDraft(cachedRow),
        });
      }
    } catch {
      // 若尚未執行 v4 資料庫遷移，優雅略過並繼續走 AI 解析流程
    }
  }

  // =========================================================================
  // 資料庫未收錄（或使用者手動要求重抓更新）-> 才啟動限流、抓取官網與 AI 整理
  // =========================================================================
  const burst = checkRateLimit(`races:parse:burst:${user.id}`, 6, 60_000);
  if (!burst.allowed) {
    return NextResponse.json(
      { error: `AI 整理請求過於頻繁，請 ${burst.retryAfterSec} 秒後再試` },
      { status: 429, headers: { 'Retry-After': String(burst.retryAfterSec) } }
    );
  }

  const hourly = checkRateLimit(
    `races:parse:hourly:${user.id}`,
    25,
    60 * 60_000
  );
  if (!hourly.allowed) {
    return NextResponse.json(
      { error: '本小時 AI 賽事整理次數已達保護上限，請稍後再試' },
      { status: 429, headers: { 'Retry-After': String(hourly.retryAfterSec) } }
    );
  }

  let fetchedText = '';
  let fetchWarning: string | undefined;
  let needsManualInput = false;

  if (safeUrl && parsedImages.length === 0) {
    try {
      const res = await fetch(safeUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; RunSenseRaceHelper/1.0; +https://sports.wsm.com.tw)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.5',
        },
        signal: AbortSignal.timeout(9000),
      });

      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (
          contentType.includes('text/') ||
          contentType.includes('html') ||
          contentType.includes('xml') ||
          contentType.includes('json')
        ) {
          const reader = res.body?.getReader();
          const chunks: Uint8Array[] = [];
          let totalBytes = 0;
          if (reader) {
            while (totalBytes < MAX_FETCH_HTML_BYTES) {
              const { done, value } = await reader.read();
              if (done || !value) break;
              chunks.push(value);
              totalBytes += value.byteLength;
            }
            try {
              await reader.cancel();
            } catch {
              // ignore cancel error
            }
          }
          const combined = new Uint8Array(totalBytes);
          let offset = 0;
          for (const chunk of chunks) {
            combined.set(chunk, offset);
            offset += chunk.byteLength;
          }
          const html = new TextDecoder('utf-8', { fatal: false }).decode(
            combined
          );

          if (isHumanVerificationOrBlockedPage(html, res.url)) {
            needsManualInput = true;
            fetchWarning =
              '此報名網站設有「人機安全驗證」（例如伊貝特報名網），無法由系統直接自動抓取；請直接點下方「📸 上傳官網簡章截圖（最多 3 張）」讓 AI 看圖辨識，或複製簡章文字貼上！只要整理成功一次，系統就會存入共用賽事資料庫，之後免再重抓。';
          } else {
            fetchedText = extractReadableTextFromHtml(html);
          }
        } else {
          needsManualInput = true;
          fetchWarning =
            '此網址為檔案或圖片格式，建議直接上傳截圖或複製簡章文字讓 AI 整理。';
        }
      } else {
        needsManualInput = true;
        fetchWarning =
          '該賽事官網設有防護或需動態載入，建議直接上傳官網簡章截圖（最多 3 張）或複製簡章文字貼在下方讓 AI 整理！';
      }
    } catch {
      needsManualInput = true;
      fetchWarning =
        '暫時無法直接讀取該官網內容，建議直接上傳官網簡章截圖或複製文字貼在下方，AI 立刻為您整理！';
    }
  }

  const combinedText = [
    pastedText ? `【使用者貼上的簡章文字】\n${pastedText}` : '',
    fetchedText ? `【賽事官網擷取內容】\n${fetchedText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (combinedText.trim().length < 15 && parsedImages.length === 0) {
    return NextResponse.json(
      {
        error:
          fetchWarning ||
          '無法從此網址擷取足夠文字（可能是人機驗證、純圖片或動態網頁），請上傳官網簡章截圖或貼上簡章文字讓 AI 整理！',
        needsManualInput: true,
      },
      { status: 422 }
    );
  }

  const { draft, source } = await parseRaceInfoWithGemini({
    rawText: combinedText,
    officialUrl: safeUrl,
    images: parsedImages,
  });

  // =========================================================================
  // AI 整理完成後，自動寫入共用賽事資料庫（race_catalog），下次直接調用免重複爬取！
  // =========================================================================
  let savedToCatalog = false;
  let catalogId: string | undefined;

  const finalName = draft.name?.trim();
  const finalNormUrl = normalizeRaceUrlForLookup(draft.officialUrl ?? safeUrl);
  const dedupeKey = buildCatalogDedupeKey({
    normalizedUrl: finalNormUrl,
    name: finalName,
    raceDate: draft.raceDate,
  });

  if (finalName && finalName.length >= 2 && dedupeKey) {
    try {
      const { data: upsertRes } = await supabase.rpc(
        'upsert_race_catalog_entry',
        {
          p_dedupe_key: dedupeKey,
          p_normalized_url: finalNormUrl,
          p_official_url: draft.officialUrl ?? safeUrl ?? null,
          p_name: finalName,
          p_normalized_name: normalizeRaceNameForKey(finalName),
          p_race_date: draft.raceDate ?? null,
          p_start_time: draft.startTime ?? null,
          p_category: draft.category ?? 'half_marathon',
          p_distance_km: draft.distanceKm ?? null,
          p_venue_name: draft.venueName ?? null,
          p_venue_address: draft.venueAddress ?? null,
          p_parking_info: draft.parkingInfo ?? null,
          p_logistics_notes: draft.logisticsNotes ?? null,
          p_source: 'ai_parse',
          p_force_overwrite: forceRefresh,
        }
      );

      if (
        upsertRes &&
        typeof upsertRes === 'object' &&
        'ok' in upsertRes &&
        Boolean((upsertRes as { ok?: unknown }).ok)
      ) {
        savedToCatalog = true;
        catalogId = String((upsertRes as { id?: unknown }).id ?? '');
      }
    } catch {
      // 若尚未套用 v4 SQL 升級，不中斷 AI 整理回傳
    }
  }

  return NextResponse.json({
    ok: true,
    source,
    cached: false,
    savedToCatalog,
    catalogId,
    draft,
    needsManualInput,
    warning: pastedText || parsedImages.length > 0 ? undefined : fetchWarning,
  });
}
