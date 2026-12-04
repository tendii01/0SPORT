import { NextResponse } from 'next/server';
import {
  ACADEMY_VIDEOS_KEY,
  sanitizeUserAcademyVideoPrefs,
  serializeUserAcademyVideoPrefs,
} from '@/lib/academy/videos';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { OnboardingAnswerValue, UserAcademyVideoPrefs } from '@/types';

export async function POST(request: Request) {
  let body: { videoPrefs?: Partial<UserAcademyVideoPrefs> };
  try {
    body = (await request.json()) as {
      videoPrefs?: Partial<UserAcademyVideoPrefs>;
    };
  } catch {
    return NextResponse.json({ error: '無效的 JSON 請求' }, { status: 400 });
  }

  if (!body?.videoPrefs || typeof body.videoPrefs !== 'object') {
    return NextResponse.json({ error: '缺少影片設定資料' }, { status: 400 });
  }

  const sanitized = sanitizeUserAcademyVideoPrefs(body.videoPrefs);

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
    [ACADEMY_VIDEOS_KEY]: serializeUserAcademyVideoPrefs(sanitized),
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
      { error: `儲存影片清單失敗：${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    videoPrefs: sanitized,
    onboardingAnswers: mergedAnswers,
  });
}
