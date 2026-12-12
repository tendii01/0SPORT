import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
} from '@/lib/security/guard';
import { getTaipeiTodayDateString } from '@/lib/social/friends';
import {
  buildGoogleDriveMediaPath,
  createSignedDriveProxyUrl,
  deleteGoogleDriveFile,
  downloadGoogleDriveFile,
  isGoogleDriveConfigured,
  isGoogleDriveMediaPath,
  parseGoogleDriveMediaPath,
  sanitizeOwnedRaceMediaPath,
  uploadBufferToGoogleDrive,
  verifySignedDriveProxyUrl,
} from '@/lib/storage/google-drive';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

const RACE_MEDIA_BUCKET = 'race-media';
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB 上限（前端 1920px 高清壓縮後通常約 400~700 KB）
const SIGNED_URL_TTL_SECONDS = 3600;

function detectImageTypeFromMagicBytes(
  bytes: Uint8Array
): { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF .... WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

/**
 * 安全代理讀取存放在私密 Google Drive 的賽事圖片（驗證登入者身份 + 短期 HMAC 簽章）
 */
export async function GET(request: Request) {
  if (!isServerSupabaseConfigured()) {
    return new NextResponse('Service unavailable', { status: 503 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const rate = checkRateLimit(`races:media:get:${user.id}`, 120, 60_000);
  if (!rate.allowed) {
    return new NextResponse('Too many requests', {
      status: 429,
      headers: { 'Retry-After': String(rate.retryAfterSec) },
    });
  }

  const { searchParams } = new URL(request.url);
  const path = searchParams.get('path')?.trim() ?? '';
  const expRaw = searchParams.get('exp');
  const sigRaw = searchParams.get('sig');

  const parsed = parseGoogleDriveMediaPath(path);
  if (!parsed) {
    return new NextResponse('Invalid path', { status: 400 });
  }

  const verified = verifySignedDriveProxyUrl({
    path,
    viewerId: user.id,
    expRaw,
    sigRaw,
  });

  if (!verified) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  try {
    const fileRes = await downloadGoogleDriveFile(parsed.fileId);
    if (!fileRes.ok || !fileRes.buffer) {
      return new NextResponse('Image not found', {
        status: fileRes.status === 404 ? 404 : 502,
      });
    }

    return new NextResponse(new Uint8Array(fileRes.buffer), {
      status: 200,
      headers: {
        'Content-Type': fileRes.contentType,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error(
      '[races/media] Google Drive download failed:',
      err instanceof Error ? err.message : err
    );
    return new NextResponse('Failed to load image', { status: 502 });
  }
}

export async function POST(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與檔案儲存環境' },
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

  const rate = checkRateLimit(`races:media:upload:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '上傳過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: '無效的上傳格式' }, { status: 400 });
  }

  const file = formData.get('file');
  const rawKind = formData.get('kind');
  const isWorkoutPhoto = rawKind === 'workout';
  const kind: 'certificate' | 'photo' =
    rawKind === 'certificate' ? 'certificate' : 'photo';
  const fileTag = isWorkoutPhoto ? 'workout' : kind;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: '請選擇要上傳的圖片檔案' }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: '圖片大小超過 3 MB 上限，請重新選擇或壓縮後上傳' },
      { status: 413 }
    );
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageTypeFromMagicBytes(buffer);
  if (!detected) {
    return NextResponse.json(
      { error: '僅支援 JPG、PNG 或 WebP 圖片格式' },
      { status: 400 }
    );
  }

  // 優先存入管理者指定的 3TB Google Drive 專屬資料夾（若已設定環境變數）
  if (isGoogleDriveConfigured()) {
    try {
      const today = getTaipeiTodayDateString();
      const shortId = crypto.randomUUID().slice(0, 8);
      const fileName = `${today}_${user.id.slice(0, 8)}_${fileTag}_${shortId}.${detected.ext}`;

      const uploaded = await uploadBufferToGoogleDrive({
        buffer,
        mimeType: detected.mime,
        fileName,
      });

      const storagePath = buildGoogleDriveMediaPath(
        user.id,
        kind,
        uploaded.fileId
      );
      const signedUrl =
        createSignedDriveProxyUrl({
          path: storagePath,
          viewerId: user.id,
          ttlSeconds: SIGNED_URL_TTL_SECONDS,
        }) ?? '';

      return NextResponse.json({
        ok: true,
        path: storagePath,
        signedUrl,
        bytes: uploaded.bytes,
        storage: 'google_drive',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[races/media] Google Drive upload failed:', msg);
      let hint = '請確認雲端硬碟授權設定或稍後再試';
      if (msg.includes('invalid_grant') || msg.includes('401')) {
        hint = '授權憑證已失效或不符（請確認 GOOGLE_DRIVE_CLIENT_SECRET 與 REFRESH_TOKEN 是否為同一組）';
      } else if (msg.includes('403')) {
        hint = 'Google Drive API 權限不足或尚未啟用（403）';
      } else if (msg.includes('404')) {
        hint = '找不到指定的 Google Drive 資料夾（請檢查 GOOGLE_DRIVE_FOLDER_ID）';
      }
      return NextResponse.json(
        { error: `上傳至 Google Drive 失敗：${hint}` },
        { status: 502 }
      );
    }
  }

  // 未設定 Google Drive 時，向下相容原本的 Supabase Storage
  const storagePath = `${user.id}/${kind}/${crypto.randomUUID()}.${detected.ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(RACE_MEDIA_BUCKET)
    .upload(storagePath, buffer, {
      contentType: detected.mime,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: '上傳圖片失敗，請稍後再試' },
      { status: 500 }
    );
  }

  const { data: signed } = await supabase.storage
    .from(RACE_MEDIA_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

  return NextResponse.json({
    ok: true,
    path: storagePath,
    signedUrl: signed?.signedUrl ?? '',
    bytes: buffer.byteLength,
    storage: 'supabase',
  });
}

export async function DELETE(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與檔案儲存環境' },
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

  const rate = checkRateLimit(`races:media:delete:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '操作過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawPath = searchParams.get('path')?.trim() ?? '';
  const path = sanitizeOwnedRaceMediaPath(rawPath, user.id);
  if (!path) {
    return NextResponse.json({ error: '無效的圖片路徑' }, { status: 400 });
  }

  if (isGoogleDriveMediaPath(path)) {
    const parsed = parseGoogleDriveMediaPath(path);
    if (!parsed) {
      return NextResponse.json({ error: '無效的圖片路徑' }, { status: 400 });
    }
    try {
      await deleteGoogleDriveFile(parsed.fileId);
      return NextResponse.json({ ok: true });
    } catch (err) {
      console.error(
        '[races/media] Google Drive delete failed:',
        err instanceof Error ? err.message : err
      );
      return NextResponse.json(
        { error: '刪除圖片失敗，請稍後再試' },
        { status: 500 }
      );
    }
  }

  const { error } = await supabase.storage
    .from(RACE_MEDIA_BUCKET)
    .remove([path]);

  if (error) {
    return NextResponse.json(
      { error: '刪除圖片失敗，請稍後再試' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
