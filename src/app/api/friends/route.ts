import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
} from '@/lib/security/guard';
import {
  DEFAULT_SOCIAL_PRIVACY,
  generateFallbackInviteCode,
  getTaipeiTodayDateString,
  isValidUuid,
  sanitizeSocialPrivacy,
} from '@/lib/social/friends';
import { getDailyCheerMessage } from '@/lib/social/cheer-messages';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type {
  FriendActivityItem,
  FriendCheerReceived,
  FriendsFeedResponse,
} from '@/types';

export async function GET() {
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

  const rate = checkRateLimit(`friends:get:${user.id}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '查詢過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { data: profileRow, error: profileErr } = await supabase
    .from('profiles')
    .select('invite_code, social_privacy')
    .eq('id', user.id)
    .maybeSingle();

  // 若資料庫尚未升級新增 invite_code / social_privacy 欄位，優雅回傳 schemaReady: false
  if (profileErr && profileErr.code === '42703') {
    const empty: FriendsFeedResponse = {
      inviteCode: null,
      privacy: { ...DEFAULT_SOCIAL_PRIVACY },
      friends: [],
      receivedCheersToday: [],
      schemaReady: false,
    };
    return NextResponse.json(empty);
  }

  if (profileErr) {
    return NextResponse.json(
      { error: '讀取夥伴資料時發生錯誤，請稍後再試' },
      { status: 500 }
    );
  }

  let inviteCode: string | null =
    typeof profileRow?.invite_code === 'string' && profileRow.invite_code.trim()
      ? profileRow.invite_code.trim().toUpperCase()
      : null;

  // 若既有使用者尚無邀請碼，自動補發一組並儲存
  if (!inviteCode) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateFallbackInviteCode();
      const { error: updateErr } = await supabase
        .from('profiles')
        .update({ invite_code: candidate })
        .eq('id', user.id);
      if (!updateErr) {
        inviteCode = candidate;
        break;
      }
    }
  }

  const privacy = sanitizeSocialPrivacy(profileRow?.social_privacy);
  const taipeiToday = getTaipeiTodayDateString();

  const { data: feedData, error: feedErr } = await supabase.rpc(
    'get_friends_activity_feed',
    { p_today: taipeiToday }
  );

  if (feedErr) {
    // 函式尚未建立（尚未套用 v3 升級腳本）
    if (feedErr.code === '42883' || feedErr.code === 'PGRST202') {
      const fallback: FriendsFeedResponse = {
        inviteCode,
        privacy,
        friends: [],
        receivedCheersToday: [],
        schemaReady: false,
      };
      return NextResponse.json(fallback);
    }

    return NextResponse.json(
      { error: '讀取運動夥伴近況失敗，請稍後再試' },
      { status: 500 }
    );
  }

  const parsedFeed = (feedData ?? {}) as {
    friends?: FriendActivityItem[];
    receivedCheersToday?: FriendCheerReceived[];
  };

  const rawCheers = Array.isArray(parsedFeed.receivedCheersToday)
    ? parsedFeed.receivedCheersToday
    : [];

  const enrichedCheers: FriendCheerReceived[] = rawCheers.map((c) => {
    const daily = getDailyCheerMessage({
      dateStr: taipeiToday,
      senderId: c.senderId,
      receiverId: user.id,
      senderName: c.senderName,
    });
    return {
      ...c,
      emoji: c.emoji && c.emoji !== '👏' ? c.emoji : daily.emoji,
      title: daily.title,
      message: daily.shortLine,
    };
  });

  const payload: FriendsFeedResponse = {
    inviteCode,
    privacy,
    friends: Array.isArray(parsedFeed.friends) ? parsedFeed.friends : [],
    receivedCheersToday: enrichedCheers,
    schemaReady: true,
  };

  return NextResponse.json(payload);
}

export async function DELETE(request: Request) {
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

  const rate = checkRateLimit(`friends:delete:${user.id}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '操作過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const friendId = searchParams.get('friendId');
  if (!isValidUuid(friendId)) {
    return NextResponse.json({ error: '無效的夥伴編號' }, { status: 400 });
  }

  const userA = user.id < friendId ? user.id : friendId;
  const userB = user.id < friendId ? friendId : user.id;

  const { error } = await supabase
    .from('friendships')
    .delete()
    .eq('user_a', userA)
    .eq('user_b', userB);

  if (error) {
    return NextResponse.json(
      { error: '解除夥伴關係失敗，請稍後再試' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
