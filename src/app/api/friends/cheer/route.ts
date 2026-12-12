import { NextResponse } from 'next/server';
import {
  getVapidConfig,
  sendWebPushNotification,
  type WebPushSubscriptionRecord,
} from '@/lib/push/web-push';
import {
  checkRateLimit,
  checkSameOrigin,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  getTaipeiTodayDateString,
  isValidUuid,
} from '@/lib/social/friends';
import { getDailyCheerMessage } from '@/lib/social/cheer-messages';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

const MAX_BODY_BYTES = 2 * 1024;

interface CheerBody {
  friendId?: string;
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

  const rate = checkRateLimit(`friends:cheer:${user.id}`, 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '操作過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<CheerBody>(request, MAX_BODY_BYTES);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const friendId = parsed.data.friendId;
  if (!isValidUuid(friendId) || friendId === user.id) {
    return NextResponse.json({ error: '無效的夥伴編號' }, { status: 400 });
  }

  const today = getTaipeiTodayDateString();

  // 檢查今天是否已幫這位夥伴加油（有則取消，無則送出 👏）
  const { data: existing, error: selectErr } = await supabase
    .from('friend_cheers')
    .select('id')
    .eq('sender_id', user.id)
    .eq('receiver_id', friendId)
    .eq('cheer_date', today)
    .maybeSingle();

  if (selectErr) {
    return NextResponse.json(
      { error: '無法更新加油紀錄，請稍後再試' },
      { status: 500 }
    );
  }

  if (existing?.id) {
    const { error: deleteErr } = await supabase
      .from('friend_cheers')
      .delete()
      .eq('id', existing.id);

    if (deleteErr) {
      return NextResponse.json(
        { error: '取消加油失敗，請稍後再試' },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, cheered: false });
  }

  const { data: senderRow } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', user.id)
    .maybeSingle();

  const senderName =
    (typeof senderRow?.full_name === 'string' && senderRow.full_name.trim()) ||
    '你的運動夥伴';

  const dailyCheer = getDailyCheerMessage({
    dateStr: today,
    senderId: user.id,
    receiverId: friendId,
    senderName,
  });

  const { error: insertErr } = await supabase.from('friend_cheers').insert({
    sender_id: user.id,
    receiver_id: friendId,
    cheer_date: today,
    emoji: dailyCheer.emoji,
  });

  if (insertErr) {
    return NextResponse.json(
      { error: '送出加油失敗，請確認對方仍在您的夥伴名單中' },
      { status: 400 }
    );
  }

  // 若對方有開啟手機推播（未設為「不提醒」），於背景安全發送 Web Push 通知
  let pushSent = false;
  if (getVapidConfig()) {
    try {
      const { data: targetsRaw, error: rpcErr } = await supabase.rpc(
        'get_friend_push_targets',
        { p_receiver_id: friendId }
      );

      if (rpcErr) {
        console.error('[cheer-push] get_friend_push_targets error:', rpcErr.code, rpcErr.message);
      }

      const targets = Array.isArray(targetsRaw)
        ? (targetsRaw as WebPushSubscriptionRecord[])
        : [];

      if (targets.length > 0) {
        const cheerTag = `runsense-cheer-${today}-${Date.now()}`;
        const results = await Promise.allSettled(
          targets.map(async (target) => {
            const sendRes = await sendWebPushNotification(target, {
              title: dailyCheer.title,
              body: dailyCheer.body,
              url: '/dashboard?tab=profile',
              tag: cheerTag,
            });
            if (!sendRes.ok) {
              console.error('[cheer-push] send failed:', sendRes.status, sendRes.error);
            }
            if (sendRes.expired && target.id) {
              await supabase.rpc('prune_expired_push_subscription', {
                p_subscription_id: target.id,
              });
            }
            return sendRes.ok;
          })
        );

        pushSent = results.some(
          (r) => r.status === 'fulfilled' && r.value === true
        );
      }
    } catch (err) {
      console.error('[cheer-push] unexpected error:', err instanceof Error ? err.message : err);
    }
  }

  return NextResponse.json({
    ok: true,
    cheered: true,
    pushSent,
    cheerMessage: {
      emoji: dailyCheer.emoji,
      title: dailyCheer.title,
      message: dailyCheer.shortLine,
    },
  });
}
