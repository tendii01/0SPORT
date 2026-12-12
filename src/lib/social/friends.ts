import type {
  FriendStatusLight,
  SocialPrivacySettings,
} from '../../types/index.ts';

export const DEFAULT_SOCIAL_PRIVACY: SocialPrivacySettings = {
  shareWorkouts: true,
  shareStatusLight: true,
  shareRaceStats: true,
  shareRaceMedia: false,
};

const INVITE_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * 清理並驗證邀請碼：去除空白、連字號與網址前綴，轉為大寫英數字 (4~16 碼)
 */
export function sanitizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;

  // 若使用者直接貼上完整邀請連結（如 https://sports.wsm.com.tw/invite/ABCD1234），自動擷取末尾代碼
  const invitePathMatch = value.match(/\/invite\/([a-zA-Z0-9_-]+)/i);
  if (invitePathMatch?.[1]) {
    value = invitePathMatch[1];
  }

  const cleaned = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (cleaned.length < 4 || cleaned.length > 16) {
    return null;
  }
  return cleaned;
}

/**
 * 產生備用 8 碼易讀邀請碼（避開易混淆字元 0/O/1/I）
 */
export function generateFallbackInviteCode(): string {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    const idx = Math.floor(Math.random() * INVITE_CODE_CHARS.length);
    code += INVITE_CODE_CHARS[idx];
  }
  return code;
}

/**
 * 淨化並補齊 4 項好友分享隱私開關，未傳入的項目套用安全預設值
 */
export function sanitizeSocialPrivacy(raw: unknown): SocialPrivacySettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SOCIAL_PRIVACY };
  }
  const obj = raw as Record<string, unknown>;
  return {
    shareWorkouts:
      typeof obj.shareWorkouts === 'boolean'
        ? obj.shareWorkouts
        : DEFAULT_SOCIAL_PRIVACY.shareWorkouts,
    shareStatusLight:
      typeof obj.shareStatusLight === 'boolean'
        ? obj.shareStatusLight
        : DEFAULT_SOCIAL_PRIVACY.shareStatusLight,
    shareRaceStats:
      typeof obj.shareRaceStats === 'boolean'
        ? obj.shareRaceStats
        : DEFAULT_SOCIAL_PRIVACY.shareRaceStats,
    shareRaceMedia:
      typeof obj.shareRaceMedia === 'boolean'
        ? obj.shareRaceMedia
        : DEFAULT_SOCIAL_PRIVACY.shareRaceMedia,
  };
}

export function buildInviteUrl(origin: string, inviteCode: string): string {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const code = sanitizeInviteCode(inviteCode) ?? inviteCode.trim().toUpperCase();
  return `${normalizedOrigin}/invite/${encodeURIComponent(code)}`;
}

export function buildInviteShareText(
  inviterName: string | undefined,
  inviteUrl: string
): string {
  const displayName = inviterName?.trim() || '你的運動夥伴';
  return `${displayName} 邀請你一起加入「最懂你的運動大師」！無論是健走、超慢跑、跑步或瑜珈，用 Google 帳號登入就能互相加油、看運動近況：\n${inviteUrl}`;
}

export function getStatusLightMeta(light: FriendStatusLight | null): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  switch (light) {
    case 'green':
      return {
        label: '今日狀態綠燈',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500',
      };
    case 'amber':
      return {
        label: '今日減量保護中',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500',
      };
    case 'red':
      return {
        label: '今日安心休養中',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotClass: 'bg-rose-500',
      };
    case 'none':
      return {
        label: '今日尚未回報',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        dotClass: 'bg-slate-400',
      };
    default:
      return {
        label: '未公開狀態燈號',
        badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
        dotClass: 'bg-slate-300',
      };
  }
}

export function getTaipeiTodayDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function isValidUuid(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

/**
 * 淨化使用者自訂的運動夥伴排序 ID 陣列（去重、驗證 UUID、上限 200 人）
 */
export function sanitizeFriendOrder(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (!isValidUuid(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= 200) break;
  }
  return out;
}

/**
 * 依據使用者自訂的 friendOrder 排序夥伴名單：
 * - 有在自訂名單內者照指定順序排在前段
 * - 尚未排序過的新夥伴依加入時間由先到後（最先加入不會掉到最下面）接續排列
 */
export function sortFriendsByCustomOrder<
  T extends { friendId: string; connectedAt?: string }
>(friends: T[], customOrder: string[]): T[] {
  if (friends.length <= 1) return [...friends];
  const rankMap = new Map<string, number>();
  customOrder.forEach((id, idx) => rankMap.set(id, idx));

  return [...friends].sort((a, b) => {
    const rankA = rankMap.get(a.friendId);
    const rankB = rankMap.get(b.friendId);
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return (a.connectedAt || '').localeCompare(b.connectedAt || '');
  });
}
