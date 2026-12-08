import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import { sanitizeSocialPrivacy } from '@/lib/social/friends';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { SocialPrivacySettings } from '@/types';

const MAX_BODY_BYTES = 4 * 1024;

interface PrivacyBody {
  privacy?: Partial<SocialPrivacySettings>;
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

  const rate = checkRateLimit(`friends:privacy:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '更新過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<PrivacyBody>(request, MAX_BODY_BYTES);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const cleanPrivacy = sanitizeSocialPrivacy(parsed.data.privacy);

  const { error } = await supabase
    .from('profiles')
    .update({ social_privacy: cleanPrivacy })
    .eq('id', user.id);

  if (error) {
    if (error.code === '42703') {
      return NextResponse.json(
        { error: '隱私設定欄位尚未啟用，請先完成系統資料表升級' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: '儲存隱私設定失敗，請稍後再試' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, privacy: cleanPrivacy });
}
