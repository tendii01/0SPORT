import { NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { OnboardingAnswerValue } from '@/types';

const ALLOWED_UPGRADE_TARGETS = ['brisk_walking', 'slow_jogging'] as const;
type UpgradeTarget = (typeof ALLOWED_UPGRADE_TARGETS)[number];

export async function POST(request: Request) {
  let body: { targetPersonaId?: string };
  try {
    body = (await request.json()) as { targetPersonaId?: string };
  } catch {
    return NextResponse.json({ error: '無效的 JSON 請求' }, { status: 400 });
  }

  const target = body.targetPersonaId as UpgradeTarget | undefined;
  if (!target || !ALLOWED_UPGRADE_TARGETS.includes(target)) {
    return NextResponse.json(
      { error: '僅支援升級為「健走族」或「超慢跑族」' },
      { status: 400 }
    );
  }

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
    weekly_days: prevAnswers.weekly_days ?? '3',
    comfort_duration: Math.max(
      Number(prevAnswers.comfort_duration ?? 20),
      target === 'brisk_walking' ? 30 : 20
    ),
    ...(target === 'brisk_walking'
      ? { walk_stage: 'regular_walker', primary_goal: 'daily_habit' }
      : {
          slow_jog_stage: 'regular_slow_jogger',
          slow_jog_surface:
            prevAnswers.starter_preference === 'outdoor_walk'
              ? 'outdoor'
              : 'indoor_shoes',
        }),
    upgraded_from: 'wellness_starter',
  };

  const { error } = await supabase
    .from('profiles')
    .update({
      persona_id: target,
      onboarding_answers: mergedAnswers,
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (error) {
    return NextResponse.json(
      { error: `升級失敗：${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    personaId: target,
    onboardingAnswers: mergedAnswers,
  });
}
