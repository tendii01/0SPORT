import type {
  YogaJournalEntry,
  YogaJournalStats,
  YogaJournalStyle,
  YogaPrivateMediaItem,
  YogaTimeSlot,
} from '../../types/index.ts';

export const MAX_YOGA_PHOTOS = 10;
export const MAX_YOGA_VIDEOS = 10;
export const MAX_YOGA_VIDEO_BYTES = 200 * 1024 * 1024; // 200 MB（直傳個人 Google Drive，不經 Vercel）

const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

export const YOGA_STYLES: Array<{ value: YogaJournalStyle; label: string }> = [
  { value: 'vinyasa', label: '流瑜珈 Vinyasa' },
  { value: 'yin', label: '陰瑜珈 Yin' },
  { value: 'hatha', label: '哈達瑜珈 Hatha' },
  { value: 'restorative', label: '修復瑜珈' },
  { value: 'aerial', label: '空中瑜珈' },
  { value: 'pilates', label: '皮拉提斯' },
  { value: 'stretch', label: '伸展放鬆' },
  { value: 'self_practice', label: '居家自練' },
  { value: 'other', label: '其他身心練習' },
];

export const YOGA_TIME_SLOTS: Array<{ value: YogaTimeSlot; label: string }> = [
  { value: 'morning', label: '晨間練習' },
  { value: 'noon', label: '午間舒展' },
  { value: 'evening', label: '傍晚下班' },
  { value: 'bedtime', label: '睡前修復' },
];

export const YOGA_FOCUS_AREAS = [
  '開髖',
  '開肩擴胸',
  '核心穩定',
  '平衡倒立',
  '後彎伸展',
  '下背舒緩',
  '腿部放鬆',
  '呼吸冥想',
  '全身流動',
] as const;

export const YOGA_PROPS = [
  '瑜珈磚',
  '伸展帶',
  '抱枕',
  '瑜珈輪',
  '靠牆輔助',
  '徒手無輔具',
] as const;

export const YOGA_MOODS_BEFORE = [
  '肩頸緊繃',
  '疲憊想放鬆',
  '壓力雜念多',
  '剛起床僵硬',
  '肌肉痠痛',
  '精神不錯',
] as const;

export const YOGA_MOODS_AFTER = [
  '全身舒展',
  '平靜好睡',
  '神清氣爽',
  '滿滿成就感',
  '流汗超暢快',
  '身體變輕盈',
] as const;

const VALID_STYLES = new Set<string>(YOGA_STYLES.map((s) => s.value));
const VALID_SLOTS = new Set<string>(YOGA_TIME_SLOTS.map((s) => s.value));

export function isValidYogaStyle(raw: unknown): raw is YogaJournalStyle {
  return typeof raw === 'string' && VALID_STYLES.has(raw);
}

export function isValidYogaTimeSlot(raw: unknown): raw is YogaTimeSlot {
  return typeof raw === 'string' && VALID_SLOTS.has(raw);
}

export function getYogaStyleLabel(style: YogaJournalStyle): string {
  return YOGA_STYLES.find((s) => s.value === style)?.label ?? '瑜珈練習';
}

export function getYogaTimeSlotLabel(slot?: YogaTimeSlot | null): string {
  if (!slot) return '';
  return YOGA_TIME_SLOTS.find((s) => s.value === slot)?.label ?? '';
}

export function sanitizeStringTagList(
  raw: unknown,
  maxItems = 10,
  maxLen = 24
): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, maxLen);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * 嚴格驗證並淨化瑜珈私密影音項目（每筆日記最多 10 張照片 ＋ 10 部影片）
 */
export function sanitizeYogaMediaItems(raw: unknown): YogaPrivateMediaItem[] {
  if (!Array.isArray(raw)) return [];
  const out: YogaPrivateMediaItem[] = [];
  const seenFileIds = new Set<string>();
  let photoCount = 0;
  let videoCount = 0;

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const driveFileId =
      typeof obj.driveFileId === 'string' ? obj.driveFileId.trim() : '';
    if (!DRIVE_FILE_ID_REGEX.test(driveFileId) || seenFileIds.has(driveFileId)) {
      continue;
    }

    const kind = obj.kind === 'video' ? 'video' : obj.kind === 'photo' ? 'photo' : null;
    if (!kind) continue;

    if (kind === 'photo' && photoCount >= MAX_YOGA_PHOTOS) continue;
    if (kind === 'video' && videoCount >= MAX_YOGA_VIDEOS) continue;

    const id =
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim().slice(0, 80)
        : driveFileId;
    const fileName =
      typeof obj.fileName === 'string' && obj.fileName.trim().length > 0
        ? obj.fileName.trim().slice(0, 140)
        : kind === 'video'
        ? 'yoga-video.mp4'
        : 'yoga-photo.jpg';
    const rawMime =
      typeof obj.mimeType === 'string' ? obj.mimeType.trim().slice(0, 80) : '';
    const mimeType =
      kind === 'video'
        ? rawMime.startsWith('video/')
          ? rawMime
          : 'video/mp4'
        : rawMime.startsWith('image/')
        ? rawMime
        : 'image/jpeg';

    const rawSize =
      typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) && obj.sizeBytes > 0
        ? Math.round(obj.sizeBytes)
        : undefined;

    const caption =
      typeof obj.caption === 'string' && obj.caption.trim().length > 0
        ? obj.caption.trim().slice(0, 300)
        : undefined;

    seenFileIds.add(driveFileId);
    if (kind === 'photo') photoCount += 1;
    else videoCount += 1;

    out.push({
      id,
      driveFileId,
      kind,
      fileName,
      mimeType,
      ...(rawSize !== undefined ? { sizeBytes: rawSize } : {}),
      ...(caption ? { caption } : {}),
    });
  }

  return out;
}

export function computeYogaJournalStats(
  entries: YogaJournalEntry[]
): YogaJournalStats {
  let totalMinutes = 0;
  let breakthroughCount = 0;
  let totalPhotos = 0;
  let totalVideos = 0;
  const styleCounts = new Map<YogaJournalStyle, number>();

  for (const e of entries) {
    totalMinutes += Math.max(0, Number(e.durationMinutes) || 0);
    if (e.keyPoses && e.keyPoses.trim().length > 0) {
      breakthroughCount += 1;
    }
    styleCounts.set(e.style, (styleCounts.get(e.style) ?? 0) + 1);
    for (const m of e.mediaItems ?? []) {
      if (m.kind === 'photo') totalPhotos += 1;
      else if (m.kind === 'video') totalVideos += 1;
    }
  }

  let topStyle: YogaJournalStyle | null = null;
  let topCount = 0;
  for (const [style, count] of styleCounts.entries()) {
    if (count > topCount) {
      topStyle = style;
      topCount = count;
    }
  }

  return {
    totalSessions: entries.length,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    breakthroughCount,
    totalPhotos,
    totalVideos,
    topStyle,
  };
}
