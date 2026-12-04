import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { WorkoutIntensity, WorkoutLog } from '@/types';

const VALID_INTENSITIES: WorkoutIntensity[] = [
  'rest',
  'walk_easy',
  'walk_brisk',
  'walk_power',
  'slow_jog_interval',
  'slow_jog',
  'run_walk',
  'easy',
  'steady',
  'tempo',
  'interval',
  'long_run',
  'yoga_restorative',
  'yoga_hatha',
  'yoga_flow',
];

interface WorkoutPayload {
  workoutDate?: string;
  intensity: WorkoutIntensity;
  durationMinutes: number;
  rpe: number;
  steps?: number | null;
  distanceKm?: number | null;
  avgPaceSecPerKm?: number | null;
  avgHeartRate?: number | null;
  notes?: string;
}

function mapRowToWorkout(row: Record<string, unknown>): WorkoutLog {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    workoutDate: String(row.workout_date),
    intensity: row.intensity as WorkoutIntensity,
    durationMinutes: Number(row.duration_minutes),
    rpe: Number(row.rpe),
    steps:
      row.steps !== null && row.steps !== undefined ? Number(row.steps) : null,
    distanceKm:
      row.distance_km !== null && row.distance_km !== undefined
        ? Number(row.distance_km)
        : null,
    avgPaceSecPerKm:
      row.avg_pace_sec_per_km !== null && row.avg_pace_sec_per_km !== undefined
        ? Number(row.avg_pace_sec_per_km)
        : null,
    avgHeartRate:
      row.avg_heart_rate !== null && row.avg_heart_rate !== undefined
        ? Number(row.avg_heart_rate)
        : null,
    stravaActivityId:
      row.strava_activity_id ? String(row.strava_activity_id) : null,
    notes: row.notes ? String(row.notes) : undefined,
  };
}

export async function GET() {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ workouts: [], mode: 'guest' });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('workout_logs')
    .select('*')
    .eq('user_id', user.id)
    .order('workout_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    workouts: (data ?? []).map((row) =>
      mapRowToWorkout(row as Record<string, unknown>)
    ),
  });
}

export async function POST(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: '不允許跨站請求' }, { status: 403 });
  }

  const parsedBody = await parseJsonWithLimit<WorkoutPayload>(request, 16 * 1024);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  if (!VALID_INTENSITIES.includes(body.intensity)) {
    return NextResponse.json({ error: '無效的課表強度類型' }, { status: 400 });
  }

  const durationMinutes = Number(body.durationMinutes);
  const rpe = Number(body.rpe);

  if (
    Number.isNaN(durationMinutes) ||
    durationMinutes < 0 ||
    durationMinutes > 600
  ) {
    return NextResponse.json({ error: '運動時間數值不合理' }, { status: 400 });
  }

  if (Number.isNaN(rpe) || rpe < 1 || rpe > 10) {
    return NextResponse.json({ error: 'RPE 需介於 1 到 10 之間' }, { status: 400 });
  }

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

  const rate = checkRateLimit(`workouts:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `操作過於頻繁，請稍候 ${rate.retryAfterSec} 秒再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const workoutDate =
    body.workoutDate?.slice(0, 10) || new Date().toISOString().slice(0, 10);

  const safeSteps =
    body.steps !== undefined && body.steps !== null && !Number.isNaN(Number(body.steps))
      ? Math.min(200_000, Math.max(0, Math.round(Number(body.steps))))
      : null;

  const safeDistanceKm =
    body.distanceKm !== undefined &&
    body.distanceKm !== null &&
    Number.isFinite(Number(body.distanceKm)) &&
    Number(body.distanceKm) >= 0 &&
    Number(body.distanceKm) <= 300
      ? Number(body.distanceKm)
      : null;

  const safePace =
    body.avgPaceSecPerKm !== undefined &&
    body.avgPaceSecPerKm !== null &&
    Number.isFinite(Number(body.avgPaceSecPerKm)) &&
    Number(body.avgPaceSecPerKm) >= 120 &&
    Number(body.avgPaceSecPerKm) <= 1800
      ? Math.round(Number(body.avgPaceSecPerKm))
      : null;

  const safeHr =
    body.avgHeartRate !== undefined &&
    body.avgHeartRate !== null &&
    Number.isFinite(Number(body.avgHeartRate)) &&
    Number(body.avgHeartRate) >= 30 &&
    Number(body.avgHeartRate) <= 230
      ? Math.round(Number(body.avgHeartRate))
      : null;

  const { data, error } = await supabase
    .from('workout_logs')
    .insert({
      user_id: user.id,
      workout_date: workoutDate,
      intensity: body.intensity,
      duration_minutes: durationMinutes,
      rpe,
      steps: safeSteps,
      distance_km: safeDistanceKm,
      avg_pace_sec_per_km: safePace,
      avg_heart_rate: safeHr,
      notes: clampString(body.notes, 500),
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    workout: mapRowToWorkout(data as Record<string, unknown>),
  });
}

export async function DELETE(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: '不允許跨站請求' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: '缺少紀錄 ID' }, { status: 400 });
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

  const rate = checkRateLimit(`workouts:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `操作過於頻繁，請稍候 ${rate.retryAfterSec} 秒再試` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { error } = await supabase
    .from('workout_logs')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deletedId: id });
}
