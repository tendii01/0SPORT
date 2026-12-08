import type { RaceExternalAlbum } from '../../types/index.ts';
import { sanitizeExternalHttpUrl } from './races.ts';

export const MAX_EXTERNAL_ALBUMS = 8;

/**
 * 依常見台灣路跑攝影與相簿網域，自動推斷易讀相簿名稱
 */
export function inferAlbumLabelFromUrl(rawUrl: string): string {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return '外部賽事相簿';
  try {
    const host = new URL(safe).hostname.toLowerCase();
    if (host.includes('biji.co')) return '運動筆記相簿';
    if (host.includes('soonnet.org')) return '尋寶網相簿';
    if (host.includes('phomi.com')) return 'Phomi 賽事相簿';
    if (host.includes('photos.app.goo.gl') || host.includes('photos.google.com')) {
      return 'Google 相簿';
    }
    if (host.includes('drive.google.com')) return 'Google 雲端相簿';
    if (host.includes('facebook.com') || host.includes('fb.com')) {
      return 'FB 賽事相簿';
    }
    if (host.includes('flickr.com') || host.includes('flic.kr')) {
      return 'Flickr 相簿';
    }
    if (host.includes('line.me')) return 'LINE 相簿';
    if (host.includes('allspots.com')) return 'AllSpots 相簿';
    return '外部賽事相簿';
  } catch {
    return '外部賽事相簿';
  }
}

/**
 * 清理並驗證多組外部相簿清單（上限 8 組、每筆網址皆須為合法 http/https）
 */
export function sanitizeExternalAlbums(raw: unknown): RaceExternalAlbum[] {
  if (!Array.isArray(raw)) return [];
  const seenUrls = new Set<string>();
  const result: RaceExternalAlbum[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const safeUrl = sanitizeExternalHttpUrl(obj.url);
    if (!safeUrl || seenUrls.has(safeUrl)) continue;
    seenUrls.add(safeUrl);

    const rawLabel = typeof obj.label === 'string' ? obj.label.trim() : '';
    const label = rawLabel
      ? rawLabel.slice(0, 40)
      : inferAlbumLabelFromUrl(safeUrl);

    result.push({ label, url: safeUrl });
    if (result.length >= MAX_EXTERNAL_ALBUMS) break;
  }

  return result;
}

/**
 * 向下相容解析資料庫的 external_album_url 欄位：
 * - 支援新版 JSON 陣列（多組相簿）
 * - 支援舊版單一網址字串（自動轉為 1 組相簿）
 */
export function parseExternalAlbums(
  stored: string | null | undefined
): RaceExternalAlbum[] {
  if (!stored || typeof stored !== 'string') return [];
  const trimmed = stored.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return sanitizeExternalAlbums(parsed);
    } catch {
      return [];
    }
  }

  const singleUrl = sanitizeExternalHttpUrl(trimmed);
  if (!singleUrl) return [];
  return [
    {
      label: inferAlbumLabelFromUrl(singleUrl),
      url: singleUrl,
    },
  ];
}

/**
 * 序列化多組外部相簿至既有 text 欄位（無須額外修改資料庫結構）
 */
export function serializeExternalAlbums(
  albums: RaceExternalAlbum[]
): string | null {
  const clean = sanitizeExternalAlbums(albums);
  if (clean.length === 0) return null;
  return JSON.stringify(clean);
}
