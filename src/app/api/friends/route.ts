import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import { getDailyCheerMessage } from '@/lib/social/cheer-messages';
import {
  DEFAULT_SOCIAL_PRIVACY,
  generateFallbackInviteCode,
  getTaipeiTodayDateString,
  isValidUuid,
  sanitizeFriendOrder,
  sanitizeSocialPrivacy,
  sortFriendsByCustomOrder,
} from '@/lib/social/friends';
import {
  createSignedDriveProxyUrl,
  isGoogleDriveMediaPath,
} from '@/lib/storage/google-drive';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type {
  FriendActivityItem,
  FriendCheerReceived,
  FriendSharedWorkoutPhoto,
  FriendsFeedResponse,
  WorkoutIntensity,
} from '@/types';

const RACE_MEDIA_BUCKET = 'race-media';
const SIGNED_URL_TTL_SECONDS = 3600;

interface RawSharedWorkoutPhoto {
  path?: string;
  workoutDate?: string;
  intensity?: WorkoutIntensity;
}

interface RawFriendFeedItem extends Omit<FriendActivityItem, 'recentSharedWorkoutPhotos'> {
  recentSharedWorkoutPhotos?: RawSharedWorkoutPhoto[];
}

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

  // 同時嘗試讀取 friend_order；若資料庫尚未執行 v10 升級則優雅降級只查 invite_code 與 social_privacy
  let profileRow: {
    invite_code?: string | null;
    social_privacy?: unknown;
    friend_order?: unknown;
  } | null = null;
  let profileErr: { code?: string; message?: string } | null = null;

  const fullProfileRes = await supabase
    .from('profiles')
    .select('invite_code, social_privacy, friend_order')
    .eq('id', user.id)
    .maybeSingle();

  if (fullProfileRes.error && fullProfileRes.error.code === '42703') {
    const basicProfileRes = await supabase
      .from('profiles')
      .select('invite_code, social_privacy')
      .eq('id', user.id)
      .maybeSingle();
    profileRow = basicProfileRes.data;
    profileErr = basicProfileRes.error;
  } else {
    profileRow = fullProfileRes.data;
    profileErr = fullProfileRes.error;
  }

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
  const customFriendOrder = sanitizeFriendOrder(profileRow?.friend_order);
  const taipeiToday = getTaipeiTodayDateString();

  const { data: feedData, error: feedErr } = await supabase.rpc(
    'get_friends_activity_feed',
    { p_today: taipeiToday }
  );

  if (feedErr) {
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
    friends?: RawFriendFeedItem[];
    receivedCheersToday?: FriendCheerReceived[];
  };

  const rawFriends = Array.isArray(parsedFeed.friends) ? parsedFeed.friends : [];

  // 為每位夥伴已勾選分享的每日運動照片批次簽發短期預覽網址（相容 Google Drive HMAC 代理與舊 Supabase Storage）
  const signedPhotoMap = new Map<string, string>();
  const supabasePhotoPaths = new Set<string>();

  for (const friend of rawFriends) {
    if (!Array.isArray(friend.recentSharedWorkoutPhotos)) continue;
    for (const item of friend.recentSharedWorkoutPhotos) {
      const p = typeof item.path === 'string' ? item.path.trim() : '';
      if (!p) continue;
      if (isGoogleDriveMediaPath(p)) {
        const proxyUrl = createSignedDriveProxyUrl({
          path: p,
          viewerId: user.id,
          ttlSeconds: SIGNED_URL_TTL_SECONDS,
        });
        if (proxyUrl) signedPhotoMap.set(p, proxyUrl);
      } else {
        supabasePhotoPaths.add(p);
      }
    }
  }

  if (supabasePhotoPaths.size > 0) {
    const { data: signedList } = await supabase.storage
      .from(RACE_MEDIA_BUCKET)
      .createSignedUrls(Array.from(supabasePhotoPaths), SIGNED_URL_TTL_SECONDS);
    if (Array.isArray(signedList)) {
      for (const item of signedList) {
        if (item.path && item.signedUrl) {
          signedPhotoMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  const hydratedFriends: FriendActivityItem[] = rawFriends.map((f) => {
    const sharedPhotos: FriendSharedWorkoutPhoto[] = Array.isArray(
      f.recentSharedWorkoutPhotos
    )
      ? f.recentSharedWorkoutPhotos
          .map((item) => {
            const p = typeof item.path === 'string' ? item.path.trim() : '';
            const signedUrl = signedPhotoMap.get(p) ?? '';
            if (!p || !signedUrl) return null;
            return {
              path: p,
              signedUrl,
              workoutDate: String(item.workoutDate ?? '').slice(0, 10),
              intensity: (item.intensity || 'easy') as WorkoutIntensity,
            };
          })
          .filter((x): x is FriendSharedWorkoutPhoto => Boolean(x))
      : [];

    return {
      ...f,
      recentSharedWorkoutPhotos: sharedPhotos,
    };
  });

  // 依據使用者自訂排序（未排過者預設最先加入在前，不會被擠到最下面）
  const sortedFriends = sortFriendsByCustomOrder(
    hydratedFriends,
    customFriendOrder
  );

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
    friends: sortedFriends,
    receivedCheersToday: enrichedCheers,
    schemaReady: true,
  };

  return NextResponse.json(payload);
}

/**
 * 儲存使用者自訂的運動夥伴排序順序（跨裝置同步）
 */
export async function PATCH(request: Request) {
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

  const rate = checkRateLimit(`friends:order:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '調整排序過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<{ friendOrder?: unknown }>(
    request,
    16 * 1024
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const friendOrder = sanitizeFriendOrder(parsed.data.friendOrder);

  const { error } = await supabase
    .from('profiles')
    .update({ friend_order: friendOrder })
    .eq('id', user.id);

  if (error) {
    if (error.code === '42703') {
      return NextResponse.json(
        { error: '夥伴排序欄位尚未升級，請先執行 migration_v10 SQL 腳本' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: '儲存夥伴排序失敗，請稍後再試' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, friendOrder });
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
