import type {
  RaceCategory,
  RaceEvent,
  RaceMilestoneStats,
  RaceStatus,
} from '../../types/index.ts';

export const RACE_CATEGORIES: Array<{
  value: RaceCategory;
  label: string;
  shortLabel: string;
  defaultKm: number | null;
}> = [
  { value: 'full_marathon', label: '全馬 (42.195K)', shortLabel: '全馬', defaultKm: 42.2 },
  { value: 'half_marathon', label: '半馬 (21.1K)', shortLabel: '半馬', defaultKm: 21.1 },
  { value: 'ultra_marathon', label: '超馬 (>42K)', shortLabel: '超馬', defaultKm: 50 },
  { value: '10k', label: '10K 路跑', shortLabel: '10K', defaultKm: 10 },
  { value: '5k', label: '5K 歡樂跑', shortLabel: '5K', defaultKm: 5 },
  { value: 'trail', label: '越野跑', shortLabel: '越野', defaultKm: 20 },
  { value: 'walk_fun', label: '健走／趣味活動', shortLabel: '健走', defaultKm: 5 },
  { value: 'other', label: '其他距離', shortLabel: '其他', defaultKm: null },
];

const VALID_CATEGORIES = new Set<RaceCategory>(
  RACE_CATEGORIES.map((c) => c.value)
);

export function isValidRaceCategory(raw: unknown): raw is RaceCategory {
  return typeof raw === 'string' && VALID_CATEGORIES.has(raw as RaceCategory);
}

export function isValidRaceStatus(raw: unknown): raw is RaceStatus {
  return raw === 'upcoming' || raw === 'completed';
}

export function getRaceCategoryLabel(category: RaceCategory): string {
  return (
    RACE_CATEGORIES.find((c) => c.value === category)?.label ?? '其他距離'
  );
}

export function getRaceCategoryShortLabel(category: RaceCategory): string {
  return (
    RACE_CATEGORIES.find((c) => c.value === category)?.shortLabel ?? '其他'
  );
}

export function getDefaultDistanceForCategory(
  category: RaceCategory
): number | null {
  return (
    RACE_CATEGORIES.find((c) => c.value === category)?.defaultKm ?? null
  );
}

export function inferCategoryFromDistance(distanceKm: number): RaceCategory {
  if (distanceKm >= 45) return 'ultra_marathon';
  if (distanceKm >= 40) return 'full_marathon';
  if (distanceKm >= 19) return 'half_marathon';
  if (distanceKm >= 9 && distanceKm <= 12) return '10k';
  if (distanceKm >= 3 && distanceKm <= 6) return '5k';
  return 'other';
}

/**
 * 解析完賽時間字串（支援 "3:45:12"、"03:45:12"、"52:30"）為總秒數
 */
export function parseFinishTimeToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hms = trimmed.match(/^(\d{1,2})\s*[:：]\s*(\d{1,2})\s*[:：]\s*(\d{1,2})$/);
  if (hms) {
    const h = Number(hms[1]);
    const m = Number(hms[2]);
    const s = Number(hms[3]);
    if (m >= 60 || s >= 60 || h > 99) return null;
    const total = h * 3600 + m * 60 + s;
    return total > 0 ? total : null;
  }

  const ms = trimmed.match(/^(\d{1,3})\s*[:：]\s*(\d{1,2})$/);
  if (ms) {
    const m = Number(ms[1]);
    const s = Number(ms[2]);
    if (s >= 60 || m > 999) return null;
    const total = m * 60 + s;
    return total > 0 ? total : null;
  }

  return null;
}

/**
 * 將總秒數格式化為 HH:MM:SS（未滿 1 小時亦顯示 00:52:30 或 52:30）
 */
export function formatFinishTime(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '--:--:--';
  }
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatAverageRacePace(
  finishTimeSeconds: number | null | undefined,
  distanceKm: number | null | undefined
): string | null {
  if (
    typeof finishTimeSeconds !== 'number' ||
    typeof distanceKm !== 'number' ||
    finishTimeSeconds <= 0 ||
    distanceKm <= 0
  ) {
    return null;
  }
  const paceSec = Math.round(finishTimeSeconds / distanceKm);
  if (paceSec < 120 || paceSec > 1800) return null;
  const m = Math.floor(paceSec / 60);
  const s = paceSec % 60;
  return `${m}:${String(s).padStart(2, '0')} /km`;
}

/**
 * 嚴格驗證外部網址，僅允許 http / https，避免 javascript: 等 XSS 連結
 */
export function sanitizeExternalHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)
    ? `https://${trimmed}`
    : null;
  if (!withProtocol) return null;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * 伺服器端 SSRF 防護：拒絕本機、內網保留 IP 與非標準協定
 */
export function isSafePublicFetchUrl(raw: string): {
  ok: boolean;
  url?: string;
  reason?: string;
} {
  const normalized = sanitizeExternalHttpUrl(raw);
  if (!normalized) {
    return { ok: false, reason: '請輸入正確的 http:// 或 https:// 賽事官網網址' };
  }

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();

    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]'
    ) {
      return { ok: false, reason: '不允許讀取本機或內部位址' };
    }

    // 封鎖私有 IPv4 網段 (10/8, 127/8, 169.254/16, 172.16-31/12, 192.168/16, 100.64-127/10)
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (
        a === 10 ||
        a === 127 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return { ok: false, reason: '不允許讀取內網或雲端中繼位址' };
      }
    }

    // 封鎖 IPv6 link-local / unique-local
    if (host.startsWith('[fe80:') || host.startsWith('[fc') || host.startsWith('[fd')) {
      return { ok: false, reason: '不允許讀取內網 IPv6 位址' };
    }

    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, reason: '網址格式無效' };
  }
}

function buildCleanVenueQuery(
  venueName?: string | null,
  venueAddress?: string | null
): string | null {
  const name = venueName?.replace(/\s+/g, ' ').trim() ?? '';
  const addr = venueAddress?.replace(/\s+/g, ' ').trim() ?? '';
  if (!name && !addr) return null;
  if (name && addr) {
    // 避免地址已包含地標名稱（或地標已含地址）導致重複搜尋字詞
    if (addr.includes(name)) return addr;
    if (name.includes(addr)) return name;
    return `${name} ${addr}`;
  }
  return name || addr;
}

export function buildGoogleMapsVenueUrl(
  venueName?: string | null,
  venueAddress?: string | null
): string | null {
  const query = buildCleanVenueQuery(venueName, venueAddress);
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    query
  )}`;
}

export function buildGoogleMapsParkingUrl(
  venueName?: string | null,
  venueAddress?: string | null
): string | null {
  const base = buildCleanVenueQuery(venueName, venueAddress);
  if (!base) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${base} 停車場`
  )}`;
}

export function getDaysUntilRace(
  raceDate: string,
  todayStr: string
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raceDate) || !/^\d{4}-\d{2}-\d{2}$/.test(todayStr)) {
    return null;
  }
  const [y1, m1, d1] = todayStr.split('-').map(Number);
  const [y2, m2, d2] = raceDate.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function computeRaceMilestoneStats(
  races: RaceEvent[]
): RaceMilestoneStats {
  const completed = races.filter((r) => r.status === 'completed');

  let fullCount = 0;
  let halfCount = 0;
  let ultraCount = 0;
  let otherCount = 0;
  let totalDistanceKm = 0;
  let fullPbSeconds: number | null = null;
  let halfPbSeconds: number | null = null;

  for (const r of completed) {
    if (r.category === 'full_marathon') {
      fullCount += 1;
      if (
        typeof r.finishTimeSeconds === 'number' &&
        r.finishTimeSeconds > 0 &&
        (fullPbSeconds === null || r.finishTimeSeconds < fullPbSeconds)
      ) {
        fullPbSeconds = r.finishTimeSeconds;
      }
    } else if (r.category === 'half_marathon') {
      halfCount += 1;
      if (
        typeof r.finishTimeSeconds === 'number' &&
        r.finishTimeSeconds > 0 &&
        (halfPbSeconds === null || r.finishTimeSeconds < halfPbSeconds)
      ) {
        halfPbSeconds = r.finishTimeSeconds;
      }
    } else if (r.category === 'ultra_marathon') {
      ultraCount += 1;
    } else {
      otherCount += 1;
    }

    const dist =
      typeof r.distanceKm === 'number' && r.distanceKm > 0
        ? r.distanceKm
        : getDefaultDistanceForCategory(r.category) ?? 0;
    totalDistanceKm += dist;
  }

  const marathonMilestoneCount = fullCount + ultraCount;
  const totalCompleted = completed.length;

  // 百馬里程碑進度：以全馬+超馬為主（若尚未跑全馬則以總完賽場次顯示 10 場里程碑）
  const basis = marathonMilestoneCount > 0 ? marathonMilestoneCount : totalCompleted;
  const milestones = [10, 25, 50, 100, 150, 200, 300];
  const nextMilestoneTarget =
    milestones.find((m) => m > basis) ?? Math.ceil((basis + 1) / 100) * 100;

  return {
    totalCompleted,
    fullCount,
    halfCount,
    ultraCount,
    otherCount,
    marathonMilestoneCount,
    nextMilestoneTarget,
    totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
    fullPbSeconds,
    halfPbSeconds,
  };
}
