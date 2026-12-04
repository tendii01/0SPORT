import { NextResponse } from 'next/server';
import {
  PERSONAL_BIO_KEY,
  sanitizePersonalBio,
  serializePersonalBio,
} from '@/lib/profile/bio';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { OnboardingAnswerValue, PersonalBioProfile } from '@/types';

export async function POST(request: Request) {
  let body: { bio?: Partial<PersonalBioProfile> };
  try {
    body = (await request.json()) as { bio?: Partial<PersonalBioProfile> };
  } catch {
    return NextResponse.json({ error: '無效的 JSON 請求' }, { status: 400 });
  }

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
