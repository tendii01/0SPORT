import { NextResponse } from 'next/server';
import {
  isStravaOAuthConfigured,
  mapStravaActivityToWorkout,
  type StravaRawActivity,
} from '@/lib/integrations/providers';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { ParsedWearableActivity } from '@/types';

function buildDemoActivities(): ParsedWearableActivity[] {
  const fmtOffset = (daysAgo: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const samples: StravaRawActivity[] = [
    {
      id: `demo-strava-${fmtOffset(1)}`,
      name: 'Garmin Forerunner 晨間輕鬆跑',
      sport_type: 'Run',
      start_date_local: `${fmtOffset(1)}T06:30:00Z`,
      distance: 8400,
      moving_time: 2880, // 48 min -> ~5'43"/km
      average_heartrate: 146,
    },
    {
      id: `demo-strava-${fmtOffset(3)}`,
      name: 'COROS 河濱穩定有氧跑',
      sport_type: 'Run',
      start_date_local: `${fmtOffset(3)}T19:00:00Z`,
      distance: 10200,
      moving_time: 3240, // 54 min -> ~5'18"/km
      average_heartrate: 158,
    },
    {
      id: `demo-strava-${fmtOffset(6)}`,
      name: '週末 LSD 長距離耐力跑',
      sport_type: 'Run',
      start_date_local: `${fmtOffset(6)}T07:00:00Z`,
      distance: 16500,
      moving_time: 5820, // 97 min -> ~5'53"/km
      average_heartrate: 151,
    },
  ];

  return samples.map(mapStravaActivityToWorkout);
}

export async function POST(request: Request) {
  let body: { demo?: boolean } = {};
  try {
    body = (await request.json()) as { demo?: boolean };
  } catch {
    // Allow empty body
  }

  // 開發預覽／訪客模式：回傳擬真 Garmin + COROS 經 Strava 同步之跑步資料
  if (body.demo || !isStravaOAuthConfigured() || !isServerSupabaseConfigured()) {
    return NextResponse.json({
      mode: 'demo',
      syncedCount: 3,
      activities: buildDemoActivities(),
    });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '尚未登入' }, { status: 401 });
  }

  const { data: conn } = await supabase
    .from('wearable_connections')
    .select('*')
    .eq('user_id', user.id)
    .eq('provider', 'strava')
    .maybeSingle();

  if (!conn) {
    return NextResponse.json(
      { error: '尚未連結 Strava 帳號，請先完成 OAuth 授權' },
      { status: 400 }
    );
  }

  let accessToken = String(conn.access_token);
  const expiresAtMs = conn.expires_at ? Date.parse(conn.expires_at) : 0;

  // 若 Access Token 過期則自動 Refresh
  if (expiresAtMs && expiresAtMs < Date.now() + 60_000 && conn.refresh_token) {
    const refreshRes = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: process.env.STRAVA_CLIENT_ID,
        client_secret: process.env.STRAVA_CLIENT_SECRET,
        grant_type: 'refresh_token',
        refresh_token: conn.refresh_token,
      }),
    });

    if (refreshRes.ok) {
      const refreshed = (await refreshRes.json()) as {
        access_token: string;
        refresh_token: string;
        expires_at: number;
      };
      accessToken = refreshed.access_token;
      await supabase
        .from('wearable_connections')
        .update({
          access_token: refreshed.access_token,
          refresh_token: refreshed.refresh_token,
          expires_at: new Date(refreshed.expires_at * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', conn.id);
    }
  }

  // 拉取近 14 天活動
  const afterUnix = Math.floor((Date.now() - 14 * 24 * 60 * 60 * 1000) / 1000);
  const actRes = await fetch(
    `https://www.strava.com/api/v3/athlete/activities?after=${afterUnix}&per_page=20`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!actRes.ok) {
    return NextResponse.json(
      { error: '從 Strava 讀取活動失敗，請重新授權 Strava' },
      { status: 502 }
    );
  }

  const rawList = (await actRes.json()) as StravaRawActivity[];
  const mapped = rawList.map(mapStravaActivityToWorkout);

  // 查詢已存在之 strava_activity_id 避免重複入庫
  const { data: existingRows } = await supabase
    .from('workout_logs')
    .select('strava_activity_id')
    .eq('user_id', user.id)
    .not('strava_activity_id', 'is', null);

  const existingIds = new Set(
    (existingRows ?? []).map((r) => String(r.strava_activity_id))
  );

  const toInsert = mapped.filter(
    (item) => item.externalId && !existingIds.has(item.externalId)
  );

  if (toInsert.length > 0) {
    await supabase.from('workout_logs').insert(
      toInsert.map((item) => ({
        user_id: user.id,
        workout_date: item.workoutDate,
        intensity: item.intensity,
        duration_minutes: item.durationMinutes,
        rpe: item.rpe,
        distance_km: item.distanceKm,
        avg_pace_sec_per_km: item.avgPaceSecPerKm,
        avg_heart_rate: item.avgHeartRate,
        strava_activity_id: item.externalId ?? null,
        notes: item.notes,
      }))
    );
  }

  await supabase
    .from('wearable_connections')
    .update({ last_synced_at: new Date().toISOString() })
    .eq('id', conn.id);

  return NextResponse.json({
    mode: 'live',
    syncedCount: toInsert.length,
    activities: toInsert,
  });
}
