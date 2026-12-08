import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import { sanitizeInviteCode } from '@/lib/social/friends';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

const MAX_BODY_BYTES = 2 * 1024;

interface AcceptBody {
  inviteCode?: string;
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

  // 防暴力枚舉邀請碼：每分鐘最多嘗試 12 次
  const rate = checkRateLimit(`friends:accept:${user.id}`, 12, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `嘗試次數過多，請 ${rate.retryAfterSec} 秒後再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<AcceptBody>(request, MAX_BODY_BYTES);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const cleanedCode = sanitizeInviteCode(parsed.data.inviteCode);
  if (!cleanedCode) {
    return NextResponse.json(
      { error: '請輸入正確的 8 碼邀請碼或完整邀請連結' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('accept_friend_invite', {
    p_invite_code: cleanedCode,
  });

  if (error) {
    if (error.code === '42883' || error.code === 'PGRST202') {
      return NextResponse.json(
        { error: '好友功能資料庫尚未啟用，請先完成系統資料表升級' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: '加入運動夥伴失敗，請稍後再試' },
      { status: 500 }
    );
  }

  const result = (data ?? {}) as {
    ok?: boolean;
    error?: string;
    alreadyFriends?: boolean;
    friendId?: string;
    fullName?: string;
    avatarUrl?: string | null;
    personaId?: string;
  };

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || '無法使用此邀請碼' },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    alreadyFriends: Boolean(result.alreadyFriends),
    friendId: result.friendId,
    fullName: result.fullName ?? '運動夥伴',
    avatarUrl: result.avatarUrl ?? null,
    personaId: result.personaId ?? 'wellness_starter',
  });
}
