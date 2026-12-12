import crypto from 'node:crypto';
import { isValidUuid } from '../social/friends.ts';

export const GDRIVE_PATH_PREFIX = 'gdrive/';
const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

export interface GoogleDriveConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  folderId: string;
}

export interface ParsedGoogleDriveMediaPath {
  ownerId: string;
  kind: 'photo' | 'certificate';
  fileId: string;
}

let cachedAccessToken: { token: string; expiresAtMs: number; key: string } | null =
  null;

/**
 * 讀取 Google Drive 儲存設定（未設定時回傳 null，系統將優雅退回 Supabase Storage）
 */
export function getGoogleDriveConfig(): GoogleDriveConfig | null {
  const clientId =
    process.env.GOOGLE_DRIVE_CLIENT_ID?.trim() ||
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    '';
  const clientSecret =
    process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim() ||
    '';
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim() || '';
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || '';

  if (!clientId || !clientSecret || !refreshToken || !folderId) {
    return null;
  }

  return { clientId, clientSecret, refreshToken, folderId };
}

export function isGoogleDriveConfigured(): boolean {
  return Boolean(getGoogleDriveConfig());
}

export function isGoogleDriveMediaPath(path: unknown): path is string {
  return typeof path === 'string' && path.trim().startsWith(GDRIVE_PATH_PREFIX);
}

export function buildGoogleDriveMediaPath(
  userId: string,
  kind: 'photo' | 'certificate',
  fileId: string
): string {
  return `${GDRIVE_PATH_PREFIX}${userId}/${kind}/${fileId}`;
}

export function parseGoogleDriveMediaPath(
  raw: unknown
): ParsedGoogleDriveMediaPath | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(GDRIVE_PATH_PREFIX) || trimmed.includes('..')) {
    return null;
  }
  const rest = trimmed.slice(GDRIVE_PATH_PREFIX.length);
  const parts = rest.split('/');
  if (parts.length !== 3) return null;

  const [ownerId, kind, fileId] = parts;
  if (!isValidUuid(ownerId)) return null;
  if (kind !== 'photo' && kind !== 'certificate') return null;
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) return null;

  return { ownerId, kind, fileId };
}

/**
 * 統一驗證圖片儲存路徑是否屬於指定使用者（同時相容舊版 Supabase 路徑與新版 Google Drive 路徑）
 */
export function sanitizeOwnedRaceMediaPath(
  raw: unknown,
  userId: string
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300 || trimmed.includes('..')) {
    return null;
  }

  if (trimmed.startsWith(GDRIVE_PATH_PREFIX)) {
    const parsed = parseGoogleDriveMediaPath(trimmed);
    if (!parsed || parsed.ownerId !== userId) return null;
    return trimmed;
  }

  if (trimmed.startsWith(`${userId}/`)) {
    return trimmed;
  }

  return null;
}

function getProxySigningSecret(secretOverride?: string): string | null {
  if (secretOverride) return secretOverride;
  const config = getGoogleDriveConfig();
  if (!config) return null;
  return crypto
    .createHash('sha256')
    .update(`${config.clientSecret}:${config.refreshToken}:runsense-gdrive-proxy`)
    .digest('hex');
}

function computeProxySignature(
  secret: string,
  viewerId: string,
  path: string,
  exp: number
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${viewerId}|${path}|${exp}`)
    .digest('base64url');
}

/**
 * 簽發綁定「觀看者身份 + 路徑 + 有效期限」的同源圖片代理網址
 * （確保只有本人或已雙重授權的好友可以透過伺服器讀取私密 Google Drive 圖片）
 */
export function createSignedDriveProxyUrl(params: {
  path: string;
  viewerId: string;
  ttlSeconds?: number;
  nowSec?: number;
  secretOverride?: string;
}): string | null {
  const parsed = parseGoogleDriveMediaPath(params.path);
  if (!parsed || !isValidUuid(params.viewerId)) return null;

  const secret = getProxySigningSecret(params.secretOverride);
  if (!secret) return null;

  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const exp = nowSec + (params.ttlSeconds ?? 3600);
  const sig = computeProxySignature(secret, params.viewerId, params.path, exp);

  const search = new URLSearchParams({
    path: params.path,
    exp: String(exp),
    sig,
  });
  return `/api/races/media?${search.toString()}`;
}

export function verifySignedDriveProxyUrl(params: {
  path: string;
  viewerId: string;
  expRaw: string | null;
  sigRaw: string | null;
  nowSec?: number;
  secretOverride?: string;
}): boolean {
  const parsed = parseGoogleDriveMediaPath(params.path);
  if (!parsed || !isValidUuid(params.viewerId)) return false;
  if (!params.expRaw || !params.sigRaw) return false;

  const exp = Number(params.expRaw);
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(exp) || exp < nowSec) return false;

  const secret = getProxySigningSecret(params.secretOverride);
  if (!secret) return false;

  const expected = computeProxySignature(
    secret,
    params.viewerId,
    params.path,
    exp
  );
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(params.sigRaw.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function getGoogleDriveAccessToken(
  config: GoogleDriveConfig
): Promise<string> {
  const cacheKey = `${config.clientId}:${config.refreshToken.slice(-8)}`;
  const now = Date.now();
  if (
    cachedAccessToken &&
    cachedAccessToken.key === cacheKey &&
    cachedAccessToken.expiresAtMs - 120_000 > now
  ) {
    return cachedAccessToken.token;
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errText = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`Google Drive token exchange failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error('Google Drive token response missing access_token');
  }

  const expiresInSec =
    typeof data.expires_in === 'number' && data.expires_in > 60
      ? data.expires_in
      : 3600;
  cachedAccessToken = {
    token: data.access_token,
    expiresAtMs: now + expiresInSec * 1000,
    key: cacheKey,
  };
  return data.access_token;
}

/**
 * 將已驗證之圖片 Buffer 上傳至管理者指定之 Google Drive 資料夾（保持完全私密，不設公開連結）
 */
export async function uploadBufferToGoogleDrive(params: {
  buffer: Uint8Array;
  mimeType: string;
  fileName: string;
}): Promise<{ fileId: string; bytes: number }> {
  const config = getGoogleDriveConfig();
  if (!config) {
    throw new Error('尚未設定 Google Drive 儲存環境變數');
  }

  const accessToken = await getGoogleDriveAccessToken(config);
  const boundary = `runsense_${crypto.randomBytes(16).toString('hex')}`;
  const metadataJson = JSON.stringify({
    name: params.fileName,
    parents: [config.folderId],
  });

  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadataJson}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${params.mimeType}\r\n\r\n`,
    'utf8'
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([preamble, Buffer.from(params.buffer), epilogue]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(body.byteLength),
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(20_000),
    }
  );

  if (!res.ok) {
    const errText = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`Google Drive upload failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id || !DRIVE_FILE_ID_REGEX.test(data.id)) {
    throw new Error('Google Drive upload returned invalid file id');
  }

  return { fileId: data.id, bytes: params.buffer.byteLength };
}

/**
 * 透過 Google Drive API 下載私密圖片位元組，供後端驗證後安全回傳給瀏覽器
 */
export async function downloadGoogleDriveFile(fileId: string): Promise<{
  ok: boolean;
  status: number;
  contentType: string;
  buffer?: Uint8Array;
}> {
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    return { ok: false, status: 400, contentType: 'application/octet-stream' };
  }

  const config = getGoogleDriveConfig();
  if (!config) {
    return { ok: false, status: 503, contentType: 'application/octet-stream' };
  }

  const accessToken = await getGoogleDriveAccessToken(config);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(15_000),
    }
  );

  if (!res.ok) {
    return { ok: false, status: res.status, contentType: 'application/octet-stream' };
  }

  const arrayBuf = await res.arrayBuffer();
  const rawType = res.headers.get('content-type') || 'image/jpeg';
  const contentType = rawType.startsWith('image/') ? rawType : 'image/jpeg';

  return {
    ok: true,
    status: 200,
    contentType,
    buffer: new Uint8Array(arrayBuf),
  };
}

/**
 * 刪除 Google Drive 上的圖片檔案（404 視為已刪除，不報錯）
 */
export async function deleteGoogleDriveFile(fileId: string): Promise<boolean> {
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) return false;

  const config = getGoogleDriveConfig();
  if (!config) return false;

  const accessToken = await getGoogleDriveAccessToken(config);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(10_000),
    }
  );

  return res.ok || res.status === 404;
}
