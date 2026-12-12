import { cookies } from 'next/headers';
import {
  GUEST_PROFILE_COOKIE,
  GUEST_SESSION_COOKIE,
  createInitialGuestProfile,
  isGuestModeEnabled,
  parseGuestProfile,
} from '@/lib/mock-auth';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import { sanitizeSocialPrivacy } from '@/lib/social/friends';
import {
  createSignedDriveProxyUrl,
  isGoogleDriveMediaPath,
} from '@/lib/storage/google-drive';
import type {
  BodyPart,
  DailyCheckin,
  OnboardingAnswerValue,
  PersonaId,
  RaceMediaItem,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

export interface ActiveSessionProfile {
  profile: UserProfile | null;
  isGuest: boolean;
}

export async function getActiveServerProfile(): Promise<ActiveSessionProfile> {
  // 1. 優先讀取 Supabase 真實使用者檔案
  if (isServerSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: row } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      const now = new Date().toISOString();
      const profile: UserProfile = {
        id: user.id,
        email: row?.email ?? user.email ?? undefined,
        fullName:
          row?.full_name ??
          user.user_metadata?.full_name ??
          user.user_metadata?.name ??
          '跑者',
        avatarUrl: row?.avatar_url ?? user.user_metadata?.avatar_url ?? undefined,
        personaId: (row?.persona_id as PersonaId) || 'beginner_returner',
        onboardingCompleted: Boolean(row?.onboarding_completed),
        onboardingAnswers:
          (row?.onboarding_answers as Record<string, OnboardingAnswerValue>) ?? {},
        planStartDate: row?.plan_start_date ?? now.slice(0, 10),
        stravaConnected: Boolean(row?.strava_connected),
        baselineWeeklyKm:
          typeof row?.baseline_weekly_km === 'number'
            ? row.baseline_weekly_km
            : row?.baseline_weekly_km
            ? Number(row.baseline_weekly_km)
            : undefined,
        inviteCode:
          typeof row?.invite_code === 'string' && row.invite_code.trim()
            ? row.invite_code.trim().toUpperCase()
            : undefined,
        socialPrivacy: sanitizeSocialPrivacy(row?.social_privacy),
        isGuest: false,
        createdAt: row?.created_at ?? now,
        updatedAt: row?.updated_at ?? now,
      };

      return { profile, isGuest: false };
    }
  }

  // 2. 僅於明確開啟訪客模式時才回退檢查 Mock User
  if (isGuestModeEnabled()) {
    const cookieStore = await cookies();
    const hasGuestSession =
      cookieStore.get(GUEST_SESSION_COOKIE)?.value === '1';

    if (hasGuestSession) {
      const parsed = parseGuestProfile(
        cookieStore.get(GUEST_PROFILE_COOKIE)?.value
      );
      return {
        profile: parsed ?? createInitialGuestProfile(),
        isGuest: true,
      };
    }
  }

  return { profile: null, isGuest: false };
}

export async function getServerDashboardData(
  profile: UserProfile,
  isGuest: boolean
): Promise<{
  todayCheckin: DailyCheckin | null;
  recentCheckins: DailyCheckin[];
  recentWorkouts: WorkoutLog[];
}> {
  if (isGuest || !isServerSupabaseConfigured()) {
    return { todayCheckin: null, recentCheckins: [], recentWorkouts: [] };
  }

  const supabase = await createServerSupabaseClient();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const today = `${parts.find((p) => p.type === 'year')?.value ?? '2026'}-${
    parts.find((p) => p.type === 'month')?.value ?? '01'
  }-${parts.find((p) => p.type === 'day')?.value ?? '01'}`;

  const [checkinsRes, workoutsRes] = await Promise.all([
    supabase
      .from('daily_checkins')
      .select('*')
      .eq('user_id', profile.id)
      .order('checkin_date', { ascending: false })
      .limit(14),
    supabase
      .from('workout_logs')
      .select('*')
      .eq('user_id', profile.id)
      .order('workout_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(40),
  ]);

  const recentCheckins: DailyCheckin[] = (checkinsRes.data ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    checkinDate: row.checkin_date,
    painMap: (row.pain_map as Partial<Record<BodyPart, number>>) ?? {},
    sleepQuality: row.sleep_quality,
    lifeStress: row.life_stress,
    readinessNote: row.readiness_note ?? undefined,
    watchHrvMs: row.watch_hrv_ms ?? null,
    restingHrBpm: row.resting_hr_bpm ?? null,
  }));

  const todayCheckin =
    recentCheckins.find((c) => c.checkinDate.slice(0, 10) === today) ?? null;

  const rawWorkoutRows = workoutsRes.data ?? [];
  const allWorkoutPhotoPaths = new Set<string>();
  for (const row of rawWorkoutRows) {
    if (Array.isArray(row.photo_paths)) {
      for (const p of row.photo_paths) {
        if (typeof p === 'string' && p.trim()) allWorkoutPhotoPaths.add(p.trim());
      }
    }
  }

  const workoutPhotoUrlMap = new Map<string, string>();
  const supabasePhotoPaths: string[] = [];
  for (const p of allWorkoutPhotoPaths) {
    if (isGoogleDriveMediaPath(p)) {
      const proxyUrl = createSignedDriveProxyUrl({
        path: p,
        viewerId: profile.id,
        ttlSeconds: 3600,
      });
      if (proxyUrl) workoutPhotoUrlMap.set(p, proxyUrl);
    } else {
      supabasePhotoPaths.push(p);
    }
  }
  if (supabasePhotoPaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from('race-media')
      .createSignedUrls(supabasePhotoPaths, 3600);
    if (Array.isArray(signedList)) {
      for (const item of signedList) {
        if (item.path && item.signedUrl) {
          workoutPhotoUrlMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  const recentWorkouts: WorkoutLog[] = rawWorkoutRows.map((row) => {
    const photoPaths: string[] = Array.isArray(row.photo_paths)
      ? row.photo_paths.filter((p: unknown): p is string => typeof p === 'string')
      : [];
    const pathSet = new Set(photoPaths);
    const sharedPhotoPaths: string[] = Array.isArray(row.shared_photo_paths)
      ? row.shared_photo_paths.filter(
          (p: unknown): p is string => typeof p === 'string' && pathSet.has(p)
        )
      : [];
    const photoUrls: RaceMediaItem[] = photoPaths
      .map((path: string) => ({
        path,
        signedUrl: workoutPhotoUrlMap.get(path) ?? '',
      }))
      .filter((item: RaceMediaItem) => Boolean(item.signedUrl));

    return {
      id: row.id,
      userId: row.user_id,
      workoutDate: row.workout_date,
      intensity: row.intensity as WorkoutIntensity,
      durationMinutes: row.duration_minutes,
      rpe: row.rpe,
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
      stravaActivityId: row.strava_activity_id ?? null,
      notes: row.notes ?? undefined,
      photoPaths,
      sharedPhotoPaths,
      photoUrls,
    };
  });

  return { todayCheckin, recentCheckins, recentWorkouts };
}
