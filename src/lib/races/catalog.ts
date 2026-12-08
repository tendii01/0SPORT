import { sanitizeExternalHttpUrl } from './races.ts';

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'openexternalbrowser',
  'ref',
  'source',
]);

/**
 * 將賽事官網網址正規化以便精準比對快取：
 * - 轉小寫 host、移除開頭 www.
 * - 移除常見追蹤參數 (utm_*, fbclid, gclid, openExternalBrowser...)
 * - 排序其餘 query 參數、移除結尾斜線與 #hash
 */
export function normalizeRaceUrlForLookup(
  rawUrl: string | null | undefined
): string | null {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return null;

  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';

    const keptParams: Array<[string, string]> = [];
    parsed.searchParams.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.startsWith('utm_') ||
        TRACKING_QUERY_PARAMS.has(lowerKey)
      ) {
        return;
      }
      keptParams.push([key, value]);
    });
    keptParams.sort(([a], [b]) => a.localeCompare(b));

    const search =
      keptParams.length > 0
        ? `?${keptParams
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
            .join('&')}`
        : '';

    return `${host}${pathname === '/' ? '' : pathname}${search}`;
  } catch {
    return null;
  }
}

/**
 * 將賽事名稱正規化以便跨使用者比對（移除空白、符號並轉小寫）
 */
export function normalizeRaceNameForKey(name: string | null | undefined): string {
  if (!name) return '';
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s\-–—_.,，。、!！?？:：()（）【】[\]「」『』|/\\]+/g, '')
    .slice(0, 80);
}

/**
 * 產生共用賽事資料庫的唯一 dedupe_key（優先以正規化網址，否則用日期＋名稱）
 */
export function buildCatalogDedupeKey(params: {
  normalizedUrl?: string | null;
  name?: string | null;
  raceDate?: string | null;
}): string | null {
  const normUrl = params.normalizedUrl?.trim();
  if (normUrl) {
    return `url:${normUrl.slice(0, 240)}`;
  }

  const normName = normalizeRaceNameForKey(params.name);
  if (normName.length < 2) return null;

  const datePart =
    params.raceDate && /^\d{4}-\d{2}-\d{2}$/.test(params.raceDate.trim())
      ? params.raceDate.trim()
      : 'nodate';
  return `event:${datePart}:${normName}`;
}

/**
 * 從使用者貼上的簡章純文字中，嘗試擷取候選賽事名稱（供 AI 解析前先查共用資料庫）
 */
export function extractCandidateRaceNameFromText(
  rawText: string | null | undefined
): string | null {
  if (!rawText) return null;
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && l.length <= 60 && !l.startsWith('http'));

  const keywordLine = lines.find((l) =>
    /(馬拉松|路跑|半馬|全馬|超馬|越野|健走|marathon|run|trail)/i.test(l)
  );
  const candidate = (keywordLine ?? lines[0] ?? '')
    .replace(/^網頁標題[:：]\s*/, '')
    .split(/[|｜]/)[0]
    ?.trim();

  return candidate && candidate.length >= 4 ? candidate.slice(0, 60) : null;
}
