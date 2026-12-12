'use client';

/**
 * 使用者本人專屬 Google Drive 前端直連工具（零伺服器中轉、100% 物理隔離隱私）
 * - 使用 Google Identity Services (GIS) 僅申請 `drive.file` 最小權限（僅能讀寫本 App 建立的私密資料夾）
 * - 存取權杖（Access Token）僅存於使用者自己的瀏覽器記憶體中，絕不傳送或儲存至網站伺服器／資料庫
 * - 照片與大檔影片皆直接從手機瀏覽器續傳至使用者自己的 Google 雲端硬碟
 */

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const YOGA_FOLDER_NAME = '運動大師-瑜珈私密相簿';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleOAuth2Global {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        hint?: string;
        callback: (response: GisTokenResponse) => void;
        error_callback?: (err: { type?: string; message?: string }) => void;
      }) => GisTokenClient;
    };
  };
}

let cachedToken: { token: string; expiresAtMs: number; clientId: string } | null =
  null;
let cachedFolderId: string | null = null;
const blobUrlCache = new Map<string, string>();
let gisLoadPromise: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('僅支援在瀏覽器環境使用'));
  }
  const win = window as unknown as { google?: GoogleOAuth2Global };
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('無法載入 Google 授權元件，請確認網路連線')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('無法載入 Google 授權元件，請確認網路連線'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export function hasActiveOwnDriveToken(): boolean {
  return Boolean(cachedToken && cachedToken.expiresAtMs - 60_000 > Date.now());
}

export function clearOwnDriveSession(): void {
  cachedToken = null;
  cachedFolderId = null;
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();
}

export async function requestOwnDriveAccessToken(params: {
  clientId: string;
  loginHint?: string;
  interactive?: boolean;
}): Promise<string> {
  if (
    cachedToken &&
    cachedToken.clientId === params.clientId &&
    cachedToken.expiresAtMs - 60_000 > Date.now()
  ) {
    return cachedToken.token;
  }

  await loadGisScript();
  const win = window as unknown as { google?: GoogleOAuth2Global };
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google 雲端硬碟授權服務初始化失敗，請重新整理頁面');
  }

  return await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: params.clientId,
      scope: DRIVE_SCOPE,
      ...(params.loginHint ? { hint: params.loginHint } : {}),
      callback: (res) => {
        if (res.error || !res.access_token) {
          reject(
            new Error(
              res.error === 'access_denied'
                ? '您已取消 Google 雲端硬碟授權'
                : res.error_description || 'Google 雲端硬碟授權未完成，請再試一次'
            )
          );
          return;
        }
        const expiresIn =
          typeof res.expires_in === 'number' && res.expires_in > 60
            ? res.expires_in
            : 3500;
        cachedToken = {
          token: res.access_token,
          expiresAtMs: Date.now() + expiresIn * 1000,
          clientId: params.clientId,
        };
        resolve(res.access_token);
      },
      error_callback: (err) => {
        if (err?.type === 'popup_closed') {
          reject(new Error('已關閉 Google 授權視窗'));
        } else if (err?.type === 'popup_failed_to_open') {
          reject(new Error('瀏覽器阻擋了授權彈窗，請允許彈出式視窗後再試一次'));
        } else {
          reject(new Error(err?.message || '開啟 Google 授權視窗失敗'));
        }
      },
    });

    client.requestAccessToken({
      prompt: params.interactive === false ? '' : 'consent',
    });
  });
}

async function ensureOwnYogaFolder(accessToken: string): Promise<string> {
  if (cachedFolderId) return cachedFolderId;

  const q = `name='${YOGA_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (searchRes.ok) {
    const data = (await searchRes.json()) as {
      files?: Array<{ id?: string }>;
    };
    const existingId = data.files?.[0]?.id;
    if (existingId) {
      cachedFolderId = existingId;
      return existingId;
    }
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: YOGA_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  if (!createRes.ok) {
    const errText = (await createRes.text().catch(() => '')).slice(0, 160);
    throw new Error(`無法在您的 Google 雲端硬碟建立專屬資料夾（${createRes.status}）：${errText}`);
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('建立雲端資料夾回應異常');
  }
  cachedFolderId = created.id;
  return created.id;
}

/**
 * 將圖片或影片直傳至使用者「自己的」Google Drive（使用 Resumable Upload，支援大檔影片與即時百分比進度）
 */
export async function uploadFileToOwnDrive(params: {
  clientId: string;
  loginHint?: string;
  file: File;
  fileName: string;
  onProgress?: (percent: number) => void;
}): Promise<{ driveFileId: string; sizeBytes: number; mimeType: string }> {
  const accessToken = await requestOwnDriveAccessToken({
    clientId: params.clientId,
    loginHint: params.loginHint,
  });
  const folderId = await ensureOwnYogaFolder(accessToken);
  const mimeType = params.file.type || 'application/octet-stream';

  // Step 1: 啟動 Google Drive Resumable Upload session
  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(params.file.size),
      },
      body: JSON.stringify({
        name: params.fileName,
        parents: [folderId],
      }),
    }
  );

  if (!initRes.ok) {
    if (initRes.status === 401) {
      cachedToken = null;
    }
    throw new Error(`無法啟動雲端上傳（HTTP ${initRes.status}），請重新連結您的 Google 雲端硬碟`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google 雲端硬碟未回傳上傳位址');
  }

  // Step 2: 使用 XMLHttpRequest 上傳檔案並即時回報進度
  const uploaded = await new Promise<{
    id?: string;
    size?: string;
    mimeType?: string;
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        params.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        params.onProgress?.(100);
        try {
          resolve(JSON.parse(xhr.responseText || '{}'));
        } catch {
          reject(new Error('上傳回應解析失敗'));
        }
      } else {
        reject(new Error(`上傳至您的雲端硬碟失敗（HTTP ${xhr.status}）`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('上傳連線中斷，請確認網路狀態後重試'));
    };

    xhr.send(params.file);
  });

  if (!uploaded.id) {
    throw new Error('Google 雲端硬碟未回傳檔案編號');
  }

  return {
    driveFileId: uploaded.id,
    sizeBytes: params.file.size,
    mimeType: uploaded.mimeType || mimeType,
  };
}

/**
 * 透過使用者自己的 Google Drive 權限讀取私密照片或影片並轉為本機 Blob URL 供預覽／播放
 */
export async function fetchOwnDriveBlobUrl(params: {
  driveFileId: string;
  clientId: string;
  loginHint?: string;
  interactive?: boolean;
}): Promise<string> {
  const existing = blobUrlCache.get(params.driveFileId);
  if (existing) return existing;

  const accessToken = await requestOwnDriveAccessToken({
    clientId: params.clientId,
    loginHint: params.loginHint,
    interactive: params.interactive,
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    if (res.status === 401) {
      cachedToken = null;
    }
    throw new Error(
      res.status === 404
        ? '此檔案已從您的 Google 雲端硬碟刪除'
        : `讀取雲端影音失敗（HTTP ${res.status}）`
    );
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  blobUrlCache.set(params.driveFileId, objectUrl);
  return objectUrl;
}

/**
 * 刪除使用者自己 Google Drive 上的指定私密照片或影片（若未授權或已刪除則靜默忽略）
 */
export async function deleteFileFromOwnDrive(driveFileId: string): Promise<boolean> {
  if (!cachedToken || cachedToken.expiresAtMs - 30_000 <= Date.now()) {
    return false;
  }
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${cachedToken.token}` },
      }
    );
    const cachedUrl = blobUrlCache.get(driveFileId);
    if (cachedUrl) {
      URL.revokeObjectURL(cachedUrl);
      blobUrlCache.delete(driveFileId);
    }
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export function buildOwnDriveViewUrl(driveFileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(driveFileId)}/view`;
}
