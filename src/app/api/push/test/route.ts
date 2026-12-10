import { NextResponse } from 'next/server';
import {
  getVapidConfig,
  sendWebPushNotification,
} from '@/lib/push/web-push';
import { checkRateLimit, checkSameOrigin } from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

interface TestPushBody {
  endpoint?: string;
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

  const vapid = getVapidConfig();
  if (!vapid) {
    return NextResponse.json(
      { error: '伺服器尚未設定推播金鑰' },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`push:test:${user.id}`, 8, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `測試通知過於頻繁，請 ${rate.retryAfterSec} 秒後再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  let preferredEndpoint = '';
  try {
    const raw = (await request.json()) as TestPushBody;
    if (raw && typeof raw.endpoint === 'string') {
      preferredEndpoint = raw.endpoint.trim();
    }
  } catch {
    // 允許空 body
  }

  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', user.id);

  if (error || !subs || subs.length === 0) {
    return NextResponse.json(
      { error: '目前尚未有啟用的推播裝置，請先開啟上方通知開關' },
      { status: 400 }
    );
  }

  const testTag = `runsense-test-${Date.now()}`;
  let delivered = 0;
  let currentDeviceDelivered = false;
  let lastError = '';

  for (const sub of subs) {
    const res = await sendWebPushNotification(sub, {
      title: '👏 運動大師推播測試成功！',
      body: '以後有夥伴幫你加油按讚時，手機就會像這樣即時通知你（隨時可切換不提醒）。',
      url: '/dashboard?tab=profile',
      tag: testTag,
    });
    if (res.ok) {
      delivered += 1;
      if (preferredEndpoint && sub.endpoint === preferredEndpoint) {
        currentDeviceDelivered = true;
      }
    } else {
      lastError = res.error || `HTTP ${res.status}`;
      console.error('[push-test] send failed:', res.status, res.error);
      if (res.expired) {
        await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      }
    }
  }

  if (delivered === 0) {
    return NextResponse.json(
      {
        error: lastError
          ? `推播傳送失敗（${lastError}），請關閉開關後重新開啟以刷新裝置金鑰`
          : '推播傳送失敗，請試著關閉後再重新開啟通知開關',
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    delivered,
    total: subs.length,
    currentDeviceDelivered: preferredEndpoint ? currentDeviceDelivered : true,
  });
}
