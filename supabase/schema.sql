-- ============================================================
-- RunSense AI — Supabase PostgreSQL Schema (MVP Phase 1-4)
-- 請於 Supabase Dashboard -> SQL Editor 貼上並執行
-- ============================================================

-- 1. 使用者檔案表 (連結 auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  persona_id text check (
    persona_id in (
      'wellness_starter',
      'brisk_walking',
      'slow_jogging',
      'beginner_returner',
      'advanced_runner',
      'yoga_mindful'
    )
  ),
  onboarding_completed boolean not null default false,
  onboarding_answers jsonb not null default '{}'::jsonb,
  plan_start_date date not null default current_date,
  strava_connected boolean not null default false,
  baseline_weekly_km numeric(6, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. 每日 10 秒體感回報表 (Phase 2 使用，預留手錶 HRV 欄位)
create table if not exists public.daily_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  checkin_date date not null default current_date,
  pain_map jsonb not null default '{}'::jsonb, -- e.g. {"knee": 4, "calf": 2} (0-5 分)
  sleep_quality smallint not null check (sleep_quality between 1 and 5),
  life_stress smallint not null check (life_stress between 1 and 5),
  readiness_note text,
  watch_hrv_ms integer,
  resting_hr_bpm integer,
  created_at timestamptz not null default now(),
  unique (user_id, checkin_date)
);

-- 3. 訓練紀錄表 (Phase 2 使用，支援新手時間+RPE 與 進階跑者 Strava 欄位)
create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  workout_date date not null default current_date,
  intensity text not null check (
    intensity in (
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
      'yoga_flow'
    )
  ),
  duration_minutes integer not null check (duration_minutes >= 0),
  rpe smallint not null check (rpe between 1 and 10),
  steps integer check (steps >= 0),
  -- Strava / 運動手錶預留欄位
  distance_km numeric(6, 2),
  avg_pace_sec_per_km integer,
  avg_heart_rate integer,
  strava_activity_id text,
  notes text,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security (RLS) Policies
-- ============================================================
alter table public.profiles enable row level security;
alter table public.daily_checkins enable row level security;
alter table public.workout_logs enable row level security;

-- Profiles policies
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Daily Checkins policies
create policy "Users can manage own daily checkins"
  on public.daily_checkins for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Workout Logs policies
create policy "Users can manage own workout logs"
  on public.workout_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. 穿戴裝置與平台 OAuth 連線表 (Phase 4：支援 Strava / Garmin / COROS)
create table if not exists public.wearable_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('strava', 'garmin', 'coros')),
  provider_athlete_id text,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

alter table public.wearable_connections enable row level security;

create policy "Users can manage own wearable connections"
  on public.wearable_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Trigger: 新 Google OAuth 使用者建立時自動初始化 profile 列
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
