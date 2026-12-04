import { NextResponse } from 'next/server';
import {
  PERSONAL_BIO_KEY,
  sanitizePersonalBio,
  serializePersonalBio,
} from '@/lib/profile/bio';
import {
  checkRateLimit,
  checkSameOrigin,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { OnboardingAnswerValue, PersonalBioProfile } from '@/types';

export async function POST(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: '不允許跨站請求' }, { status: 403 });
  }

  const parsedBody = await parseJsonWithLimit<{
    bio?: Partial<PersonalBioProfile>;
  }>(request, 16 * 1024);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  if (!body?.bio || typeof body.bio !== 'object') {
    return NextResponse.json({ error: '缺少個人身體與作息資料' }, { status: 400 });
  }

  const sanitized = sanitizePersonalBio(body.bio);

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase 尚未設定' }, { status: 503 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const rate = checkRateLimit(`profile:${user.id}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `操作過於頻繁，請稍候 ${rate.retryAfterSec} 秒再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { data: existing } = await supabase
    .from('profiles')
    .select('onboarding_answers')
    .eq('id', user.id)
    .maybeSingle();

  const prevAnswers =
    (existing?.onboarding_answers as Record<string, OnboardingAnswerValue>) ??
    {};

  const mergedAnswers: Record<string, OnboardingAnswerValue> = {
    ...prevAnswers,
    [PERSONAL_BIO_KEY]: serializePersonalBio(sanitized),
  };

  const { error } = await supabase
    .from('profiles')
    .update({
      onboarding_answers: mergedAnswers,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (error) {
    return NextResponse.json(
      { error: `儲存個人檔案失敗：${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    bio: sanitized,
    onboardingAnswers: mergedAnswers,
  });
}
