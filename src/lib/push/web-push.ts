import crypto from 'node:crypto';

export interface WebPushSubscriptionRecord {
  id?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface WebPushSendResult {
  ok: boolean;
  status: number;
  expired?: boolean;
  error?: string;
}

export function base64UrlEncode(input: Buffer | Uint8Array | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function base64UrlDecode(str: string): Buffer {
  const normalized = str.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

export function getVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const subject =
    process.env.VAPID_SUBJECT?.trim() || 'mailto:support@wsm.com.tw';

  if (!publicKey || !privateKey) return null;
  // 驗證公鑰為 65-byte 未壓縮 P-256 點、私鑰為 32-byte 標量
  try {
    const pubBytes = base64UrlDecode(publicKey);
    const privBytes = base64UrlDecode(privateKey);
    if (pubBytes.length !== 65 || pubBytes[0] !== 0x04 || privBytes.length !== 32) {
      return null;
    }
    return { publicKey, privateKey, subject };
  } catch {
    return null;
  }
}

export function isValidPushEndpoint(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * 依據 RFC 8292 產生標準 VAPID Authorization Header (ES256 / IEEE P1363)
 * 完全相容 Apple Safari iOS Push、Google FCM (Chrome/Android) 與 Mozilla Push
 */
export function createVapidAuthHeader(params: {
  endpoint: string;
  subject: string;
  publicKey: string;
  privateKey: string;
  nowSec?: number;
}): string {
  const { endpoint, subject, publicKey, privateKey } = params;
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const audience = new URL(endpoint).origin;

  const pubBytes = base64UrlDecode(publicKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key');
  }

  const x = base64UrlEncode(pubBytes.subarray(1, 33));
  const y = base64UrlEncode(pubBytes.subarray(33, 65));

  const privateKeyObj = crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: privateKey,
    },
    format: 'jwk',
  });

  const headerB64 = base64UrlEncode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      aud: audience,
      exp: nowSec + 12 * 3600,
      sub: subject,
    })
  );
  const signingInput = `${headerB64}.${payloadB64}`;

  const signature = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: privateKeyObj,
    dsaEncoding: 'ieee-p1363',
  });

  return `vapid t=${signingInput}.${base64UrlEncode(signature)}, k=${publicKey}`;
}

/**
 * 依據 RFC 8291 (Content-Encoding: aes128gcm) 加密推播訊息內容（零外部套件）
 */
export function encryptWebPushPayload(params: {
  payloadText: string;
  uaPublicKeyBase64Url: string;
  authSecretBase64Url: string;
  saltOverride?: Buffer;
  ephemeralPrivateKeyOverride?: Buffer;
}): Buffer {
  const uaPub = base64UrlDecode(params.uaPublicKeyBase64Url);
  const authSecret = base64UrlDecode(params.authSecretBase64Url);

  if (uaPub.length !== 65 || uaPub[0] !== 0x04) {
    throw new Error('Invalid subscriber p256dh key');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid subscriber auth secret');
  }

  const ecdh = crypto.createECDH('prime256v1');
  if (params.ephemeralPrivateKeyOverride) {
    ecdh.setPrivateKey(params.ephemeralPrivateKeyOverride);
  } else {
    ecdh.generateKeys();
  }
  const asPub = ecdh.getPublicKey(); // 65 bytes uncompressed
  const sharedSecret = ecdh.computeSecret(uaPub); // 32 bytes

  // RFC 8291 Section 3.3: IKM = HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_pub || as_pub, L=32)
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\x00', 'utf8'),
    uaPub,
    asPub,
  ]);
  const ikm = Buffer.from(
    crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32)
  );

  // RFC 8188 / RFC 8291 Section 3.4: CEK (16 bytes) & NONCE (12 bytes)
  const salt = params.saltOverride ?? crypto.randomBytes(16);
  const cek = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      ikm,
      salt,
      Buffer.from('Content-Encoding: aes128gcm\x00', 'utf8'),
      16
    )
  );
  const nonce = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      ikm,
      salt,
      Buffer.from('Content-Encoding: nonce\x00', 'utf8'),
      12
    )
  );

  // Final record delimiter byte 0x02
  const plaintext = Buffer.concat([
    Buffer.from(params.payloadText, 'utf8'),
    Buffer.from([0x02]),
  ]);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  // Content coding header: salt (16) || rs (4, BE) || idlen (1) || keyid (65)
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPub.length, 20);

  return Buffer.concat([header, asPub, encrypted]);
}

/**
 * 傳送單筆 Web Push 通知至使用者的手機推播服務
 */
export async function sendWebPushNotification(
  subscription: WebPushSubscriptionRecord,
  payload: WebPushPayload
): Promise<WebPushSendResult> {
  const vapid = getVapidConfig();
  if (!vapid) {
    return { ok: false, status: 503, error: '尚未設定推播金鑰' };
  }

  if (!isValidPushEndpoint(subscription.endpoint)) {
    return { ok: false, status: 400, error: '無效的推播端點' };
  }

  try {
    const body = encryptWebPushPayload({
      payloadText: JSON.stringify(payload),
      uaPublicKeyBase64Url: subscription.p256dh,
      authSecretBase64Url: subscription.auth,
    });

    const authHeader = createVapidAuthHeader({
      endpoint: subscription.endpoint,
      subject: vapid.subject,
      publicKey: vapid.publicKey,
      privateKey: vapid.privateKey,
    });

    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'high',
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 404 || res.status === 410) {
      return { ok: false, status: res.status, expired: true, error: `HTTP ${res.status} (訂閱已失效)` };
    }

    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.text()).trim().slice(0, 140);
      } catch {
        // ignore body read error
      }
      return {
        ok: false,
        status: res.status,
        error: detail
          ? `Push service HTTP ${res.status}: ${detail}`
          : `Push service HTTP ${res.status}`,
      };
    }

    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: err instanceof Error ? err.message : 'Push send error',
    };
  }
}
