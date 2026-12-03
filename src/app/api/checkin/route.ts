import { NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { BodyPart, DailyCheckin } from '@/types';

interface CheckinPayload {
  checkinDate?: string;
  painMap: Partial<Record<BodyPart, number>>;
  sleepQuality: number;
  lifeStress: number;
  readinessNote?: string;
  watchHrvMs?: number | null;
  restingHrBpm?: number | null;
}

export async function GET() {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ checkin: null, mode: 'guest' });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('daily_checkins')
    .select('*')
    .eq('user_id', user.id)
    .eq('checkin_date', today)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ checkin: null });
  }

  const checkin: DailyCheckin = {
    id: data.id,
    userId: data.user_id,
    checkinDate: data.checkin_date,
    painMap: (data.pain_map as Partial<Record<BodyPart, number>>) ?? {},
    sleepQuality: data.sleep_quality,
    lifeStress: data.life_stress,
    readinessNote: data.readiness_note ?? undefined,
    watchHrvMs: data.watch_hrv_ms ?? null,
    restingHrBpm: data.resting_hr_bpm ?? null,
  };

  return NextResponse.json({ checkin });
}

export async function POST(request: Request) {
  let body: CheckinPayload;
  try {
    body = (await request.json()) as CheckinPayload;
  } catch {
    return NextResponse.json({ error: '無效的 JSON 格式' }, { status: 400 });
  }

  const sleepQuality = Number(body.sleepQuality);
  const lifeStress = Number(body.lifeStress);

  if (
    Number.isNaN(sleepQuality) ||
    sleepQuality < 1 ||
    sleepQuality > 5 ||
    Number.isNaN(lifeStress) ||
    lifeStress < 1 ||
    lifeStress > 5
  ) {
    return NextResponse.json(
      { error: '睡眠品質與生活壓力需介於 1 到 5 分之間' },
      { status: 400 }
    );
  }

  const checkinDate =
    body.checkinDate?.slice(0, 10) || new Date().toISOString().slice(0, 10);

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase 尚未設定，請於訪客模式使用本地儲存' },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('daily_checkins')
    .upsert(
      {
        user_id: user.id,
        checkin_date: checkinDate,
        pain_map: body.painMap ?? {},
        sleep_quality: sleepQuality,
        life_stress: lifeStress,
        readiness_note: body.readinessNote?.trim() || null,
        watch_hrv_ms:
          body.watchHrvMs !== undefined && body.watchHrvMs !== null
            ? Number(body.watchHrvMs)
            : null,
        resting_hr_bpm:
          body.restingHrBpm !== undefined && body.restingHrBpm !== null
            ? Number(body.restingHrBpm)
            : null,
      },
      { onConflict: 'user_id,checkin_date' }
    )
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const saved: DailyCheckin = {
    id: data.id,
    userId: data.user_id,
    checkinDate: data.checkin_date,
    painMap: (data.pain_map as Partial<Record<BodyPart, number>>) ?? {},
    sleepQuality: data.sleep_quality,
    lifeStress: data.life_stress,
    readinessNote: data.readiness_note ?? undefined,
    watchHrvMs: data.watch_hrv_ms ?? null,
    restingHrBpm: data.resting_hr_bpm ?? null,
  };

  return NextResponse.json({ checkin: saved });
}
