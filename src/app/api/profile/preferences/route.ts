import { NextResponse } from 'next/server';
import {
  SCHEDULE_PREFS_KEY,
  sanitizeRunnerSchedulePreferences,
  serializeRunnerSchedulePreferences,
} from '@/lib/schedule/preferences';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { OnboardingAnswerValue, RunnerSchedulePreferences } from '@/types';

export async function POST(request: Request) {
  let body: { preferences?: Partial<RunnerSchedulePreferences> };
  try {
    body = (await request.json()) as {
      preferences?: Partial<RunnerSchedulePreferences>;
    };
  } catch {
    return NextResponse.json({ error: '無效的 JSON 請求' }, { status: 400 });
  }

  if (!body?.preferences || typeof body.preferences !== 'object') {
    return NextResponse.json({ error: '缺少排課條件設定內容' }, { status: 400 });
  }

  const sanitized = sanitizeRunnerSchedulePreferences(body.preferences);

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
    [SCHEDULE_PREFS_KEY]: serializeRunnerSchedulePreferences(sanitized),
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
      { error: `儲存排課條件失敗：${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    preferences: sanitized,
    onboardingAnswers: mergedAnswers,
  });
}
