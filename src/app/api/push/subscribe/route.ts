import { NextResponse } from 'next/server';
import {
  base64UrlDecode,
  getVapidConfig,
  isValidPushEndpoint,
} from '@/lib/push/web-push';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

const MAX_BODY_BYTES = 8 * 1024;

interface SubscribeBody {
  notifyCheers?: boolean;
  subscription?: {
    endpoint?: string;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  } | null;
}

function validatePushKeys(
  p256dh: unknown,
  auth: unknown
): { p256dh: string; auth: string } | null {
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  const cleanP256dh = p256dh.trim();
  const cleanAuth = auth.trim();
  if (!cleanP256dh || !cleanAuth || cleanP256dh.length > 200 || cleanAuth.length > 80) {
    return null;
  }
  try {
    const pub = base64UrlDecode(cleanP256dh);
    const secret = base64UrlDecode(cleanAuth);
    if (pub.length !== 65 || pub[0] !== 0x04 || secret.length !== 16) {
      return null;
    }
    return { p256dh: cleanP256dh, auth: cleanAuth };
  } catch {
    return null;
  }
}

export async function GET() {
  const vapid = getVapidConfig();

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({
      configured: Boolean(vapid),
      vapidPublicKey: vapid?.publicKey ?? null,
      notifyCheers: false,
      deviceCount: 0,
      endpoints: [],
      schemaReady: false,
    });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`push:status:${user.id}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '查詢過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const [{ data: profileRow, error: profErr }, { data: subRows, error: subErr }] =
    await Promise.all([
      supabase
        .from('profiles')
        .select('notify_cheers')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('push_subscriptions')
        .select('endpoint')
        .eq('user_id', user.id),
    ]);

  if (
    (profErr && profErr.code === '42703') ||
    (subErr && subErr.code === '42P01')
  ) {
    return NextResponse.json({
      configured: Boolean(vapid),
      vapidPublicKey: vapid?.publicKey ?? null,
      notifyCheers: false,
      deviceCount: 0,
      endpoints: [],
      schemaReady: false,
    });
  }

  const endpoints = (subRows ?? [])
    .map((r) => (typeof r.endpoint === 'string' ? r.endpoint : ''))
    .filter(Boolean);

  return NextResponse.json({
    configured: Boolean(vapid),
    vapidPublicKey: vapid?.publicKey ?? null,
    notifyCheers: Boolean(profileRow?.notify_cheers) && endpoints.length > 0,
    deviceCount: endpoints.length,
    endpoints,
    schemaReady: true,
  });
}

export async function POST(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與資料同步環境' },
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

  const rate = checkRateLimit(`push:sub:${user.id}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '操作過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<SubscribeBody>(
    request,
    MAX_BODY_BYTES
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const notifyCheers = Boolean(parsed.data.notifyCheers);

  // 關閉推播（選擇不提醒）：立即關閉開關並清空此帳號的推播訂閱
  if (!notifyCheers) {
    const { error: profErr } = await supabase
      .from('profiles')
      .update({ notify_cheers: false })
      .eq('id', user.id);

    if (profErr && profErr.code === '42703') {
      return NextResponse.json(
        { error: '推播資料表尚未啟用，請先執行資料庫升級腳本' },
        { status: 503 }
      );
    }

    await supabase.from('push_subscriptions').delete().eq('user_id', user.id);

    return NextResponse.json({
      ok: true,
      notifyCheers: false,
      deviceCount: 0,
    });
  }

  // 開啟推播：驗證並儲存瀏覽器推播訂閱
  const vapid = getVapidConfig();
  if (!vapid) {
    return NextResponse.json(
      { error: '伺服器尚未設定推播金鑰，請先於部署環境設定推播金鑰' },
      { status: 503 }
    );
  }

  const sub = parsed.data.subscription;
  if (!sub || !isValidPushEndpoint(sub.endpoint)) {
    return NextResponse.json({ error: '無效的推播訂閱端點' }, { status: 400 });
  }

  const keys = validatePushKeys(sub.keys?.p256dh, sub.keys?.auth);
  if (!keys) {
    return NextResponse.json({ error: '無效的推播加密金鑰' }, { status: 400 });
  }

  const ua = clampString(request.headers.get('user-agent'), 240);

  const { error: upsertErr } = await supabase
    .from('push_subscriptions')
    .upsert(
      {
        user_id: user.id,
        endpoint: sub.endpoint.trim(),
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: ua,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,endpoint' }
    );

  if (upsertErr) {
    if (upsertErr.code === '42P01') {
      return NextResponse.json(
        { error: '推播資料表尚未啟用，請先執行資料庫升級腳本' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: '儲存推播訂閱失敗，請稍後再試' },
      { status: 500 }
    );
  }

  await supabase
    .from('profiles')
    .update({ notify_cheers: true })
    .eq('id', user.id);

  const { data: updatedSubs } = await supabase
    .from('push_subscriptions')
    .select('endpoint')
    .eq('user_id', user.id);

  const endpoints = (updatedSubs ?? [])
    .map((r) => (typeof r.endpoint === 'string' ? r.endpoint : ''))
    .filter(Boolean);

  return NextResponse.json({
    ok: true,
    notifyCheers: true,
    deviceCount: endpoints.length || 1,
    endpoints,
  });
}
