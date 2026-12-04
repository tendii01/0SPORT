const VALID_BODY_PARTS = new Set([
  'knee',
  'shin',
  'calf',
  'achilles',
  'plantar',
  'hip_glute',
  'wrist',
  'lower_back',
  'neck_shoulder',
  'hamstring',
]);

// 伺服器端滑動視窗限流記錄（含自動過期清理避免記憶體洩漏）
const rateLimitStore = new Map<string, number[]>();
const MAX_RATE_LIMIT_KEYS = 2000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs: number = Date.now()
): RateLimitResult {
  // 超過鍵數上限時清理已完全過期的紀錄
  if (rateLimitStore.size > MAX_RATE_LIMIT_KEYS) {
    for (const [k, timestamps] of rateLimitStore.entries()) {
      const fresh = timestamps.filter((t) => nowMs - t < windowMs);
      if (fresh.length === 0) {
        rateLimitStore.delete(k);
      } else {
        rateLimitStore.set(k, fresh);
      }
    }
  }

  const existing = rateLimitStore.get(key) ?? [];
  const withinWindow = existing.filter((t) => nowMs - t < windowMs);

  if (withinWindow.length >= maxRequests) {
    const oldest = withinWindow[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((windowMs - (nowMs - oldest)) / 1000)
    );
    rateLimitStore.set(key, withinWindow);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  withinWindow.push(nowMs);
  rateLimitStore.set(key, withinWindow);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - withinWindow.length),
    retryAfterSec: 0,
  };
}

export function clearRateLimitStoreForTests(): void {
  rateLimitStore.clear();
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

/**
 * 防跨站偽造請求（CSRF / Cross-Site Protection）
 * 檢查 Origin、Referer 與 Sec-Fetch-Site，阻擋外部網站直接呼叫本系統寫入／AI API
 */
export function checkSameOrigin(request: Request): {
  ok: boolean;
  reason?: string;
} {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return { ok: false, reason: '禁止跨站請求 (cross-site)' };
  }

  const expectedHost = (
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    ''
  )
    .toLowerCase()
    .trim();

  if (!expectedHost) {
    return { ok: true };
  }

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== expectedHost) {
        return { ok: false, reason: '來源網域不符 (Origin mismatch)' };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: '無效的 Origin 標頭' };
    }
  }

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (refHost !== expectedHost) {
        return { ok: false, reason: '來源網域不符 (Referer mismatch)' };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: '無效的 Referer 標頭' };
    }
  }

  return { ok: true };
}

/**
 * 含大小上限保護的 JSON 解析器（防惡意灌入巨型 Payload 撐爆記憶體或 AI Token）
 */
export async function parseJsonWithLimit<T>(
  request: Request,
  maxBytes: number
): Promise<
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; error: string }
> {
  const contentLength = request.headers.get('content-length');
  if (contentLength) {
    const parsedLen = Number(contentLength);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: '請求內容過大，已拒絕處理',
      };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: '無法讀取請求內容' };
  }

  const byteSize = new TextEncoder().encode(rawText).length;
  if (byteSize > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: '請求內容過大，已拒絕處理',
    };
  }

  try {
    const parsed = JSON.parse(rawText) as T;
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: '無效的 JSON 格式' };
  }
}

export function clampString(
  value: unknown,
  maxLength: number
): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

export function sanitizePainMap(
  raw: unknown
): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_BODY_PARTS.has(key)) continue;
    const score = Number(val);
    if (Number.isFinite(score) && score >= 0 && score <= 5) {
      result[key] = Math.round(score);
    }
  }
  return result;
}
