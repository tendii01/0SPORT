-- ============================================================
-- RunSense AI — Supabase 無痛升級腳本 v3（一次到位：好友邀請與近況牆 + 賽事資訊 + 完賽百馬紀錄與私密相簿）
-- 請於 Supabase Dashboard -> SQL Editor 開啟「全新空白分頁 (+)」貼上執行（完全不影響既有資料）
-- ============================================================

-- 1. 產生易讀 8 碼邀請碼函式（避開易混淆的 0/O/1/I）
create or replace function public.generate_invite_code()
returns text
language plpgsql
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
begin
  for i in 1..8 loop
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  end loop;
  return result;
end;
$$;

-- 2. 擴充 profiles：個人邀請碼與項目級好友分享隱私設定
alter table public.profiles
  add column if not exists invite_code text;

alter table public.profiles
  add column if not exists social_privacy jsonb not null default '{
    "shareWorkouts": true,
    "shareStatusLight": true,
    "shareRaceStats": true,
    "shareRaceMedia": false
  }'::jsonb;

-- 為既有使用者自動補發不重複邀請碼
do $$
declare
  rec record;
  candidate text;
begin
  for rec in select id from public.profiles where invite_code is null or trim(invite_code) = '' loop
    loop
      candidate := public.generate_invite_code();
      exit when not exists (select 1 from public.profiles where invite_code = candidate);
    end loop;
    update public.profiles set invite_code = candidate where id = rec.id;
  end loop;
end;
$$;

create unique index if not exists profiles_invite_code_uidx
  on public.profiles (upper(invite_code))
  where invite_code is not null;

-- 更新新使用者建檔 Trigger：註冊時自動配發專屬邀請碼
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  candidate text;
begin
  loop
    candidate := public.generate_invite_code();
    exit when not exists (select 1 from public.profiles where upper(invite_code) = upper(candidate));
  end loop;

  insert into public.profiles (id, email, full_name, avatar_url, invite_code)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url',
    candidate
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 3. 運動夥伴關聯表（無向雙向好友，以 user_a < user_b 正規化防重複）
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint friendships_ordered_pair check (user_a < user_b),
  unique (user_a, user_b)
);

alter table public.friendships enable row level security;

drop policy if exists "Users can view own friendships" on public.friendships;
create policy "Users can view own friendships"
  on public.friendships for select
  using (auth.uid() = user_a or auth.uid() = user_b);

drop policy if exists "Users can delete own friendships" on public.friendships;
create policy "Users can delete own friendships"
  on public.friendships for delete
  using (auth.uid() = user_a or auth.uid() = user_b);

-- 4. 每日加油擊掌互動表（每位夥伴每日一次）
create table if not exists public.friend_cheers (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  cheer_date date not null default current_date,
  emoji text not null default '👏',
  created_at timestamptz not null default now(),
  constraint friend_cheers_not_self check (sender_id <> receiver_id),
  unique (sender_id, receiver_id, cheer_date)
);

alter table public.friend_cheers enable row level security;

drop policy if exists "Users can view own cheers" on public.friend_cheers;
create policy "Users can view own cheers"
  on public.friend_cheers for select
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "Users can send cheers to friends" on public.friend_cheers;
create policy "Users can send cheers to friends"
  on public.friend_cheers for insert
  with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.friendships f
      where (f.user_a = least(sender_id, receiver_id) and f.user_b = greatest(sender_id, receiver_id))
    )
  );

drop policy if exists "Users can remove own cheers" on public.friend_cheers;
create policy "Users can remove own cheers"
  on public.friend_cheers for delete
  using (auth.uid() = sender_id);

-- 5. 賽事資訊與完賽百馬紀錄表（供功能 2 與功能 3 共用，一次到位）
create table if not exists public.race_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'upcoming' check (status in ('upcoming', 'completed')),
  name text not null,
  race_date date not null,
  start_time text,
  category text not null default 'half_marathon' check (
    category in (
      'full_marathon',
      'half_marathon',
      'ultra_marathon',
      '10k',
      '5k',
      'trail',
      'walk_fun',
      'other'
    )
  ),
  distance_km numeric(6, 2),
  official_url text,
  venue_name text,
  venue_address text,
  parking_info text,
  logistics_notes text,
  sync_to_ai_plan boolean not null default true,
  finish_time_seconds integer check (finish_time_seconds >= 0),
  bib_number text,
  rank_note text,
  reflection_note text,
  certificate_path text,
  photo_paths jsonb not null default '[]'::jsonb,
  external_album_url text,
  share_with_friends boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists race_events_user_date_idx
  on public.race_events (user_id, status, race_date desc);

alter table public.race_events enable row level security;

drop policy if exists "Users can manage own race events" on public.race_events;
create policy "Users can manage own race events"
  on public.race_events for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. 私有賽事照片與成績證明儲存桶（限圖片、單檔 <= 2 MB、僅本人資料夾可讀寫）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'race-media',
  'race-media',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "Users can upload own race media" on storage.objects;
create policy "Users can upload own race media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'race-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can view own race media" on storage.objects;
create policy "Users can view own race media"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'race-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own race media" on storage.objects;
create policy "Users can delete own race media"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'race-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 7. 安全 RPC 1：公開邀請預覽（僅回傳邀請人暱稱、頭像與族群，絕不洩漏個資）
create or replace function public.lookup_inviter_by_code(p_invite_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  cleaned text := upper(trim(coalesce(p_invite_code, '')));
  inviter record;
begin
  if length(cleaned) < 4 or length(cleaned) > 16 then
    return jsonb_build_object('found', false);
  end if;

  select id, full_name, avatar_url, persona_id
    into inviter
    from public.profiles
   where upper(invite_code) = cleaned
   limit 1;

  if inviter.id is null then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'fullName', coalesce(inviter.full_name, '運動夥伴'),
    'avatarUrl', inviter.avatar_url,
    'personaId', coalesce(inviter.persona_id, 'wellness_starter')
  );
end;
$$;

grant execute on function public.lookup_inviter_by_code(text) to anon, authenticated;

-- 8. 安全 RPC 2：接受邀請並建立雙向運動夥伴關係
create or replace function public.accept_friend_invite(p_invite_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cleaned text := upper(trim(coalesce(p_invite_code, '')));
  inviter record;
  u_a uuid;
  u_b uuid;
  already_exists boolean;
begin
  if me is null then
    return jsonb_build_object('ok', false, 'error', '請先登入帳號');
  end if;

  if length(cleaned) < 4 or length(cleaned) > 16 then
    return jsonb_build_object('ok', false, 'error', '邀請碼格式不正確');
  end if;

  select id, full_name, avatar_url, persona_id
    into inviter
    from public.profiles
   where upper(invite_code) = cleaned
   limit 1;

  if inviter.id is null then
    return jsonb_build_object('ok', false, 'error', '找不到此邀請碼，請確認是否輸入正確');
  end if;

  if inviter.id = me then
    return jsonb_build_object('ok', false, 'error', '不能輸入自己的邀請碼喔！請把這組邀請碼分享給朋友');
  end if;

  u_a := least(me, inviter.id);
  u_b := greatest(me, inviter.id);

  select exists(
    select 1 from public.friendships where user_a = u_a and user_b = u_b
  ) into already_exists;

  if not already_exists then
    insert into public.friendships (user_a, user_b, invited_by)
    values (u_a, u_b, inviter.id)
    on conflict (user_a, user_b) do nothing;
  end if;

  return jsonb_build_object(
    'ok', true,
    'alreadyFriends', already_exists,
    'friendId', inviter.id,
    'fullName', coalesce(inviter.full_name, '運動夥伴'),
    'avatarUrl', inviter.avatar_url,
    'personaId', coalesce(inviter.persona_id, 'wellness_starter')
  );
end;
$$;

grant execute on function public.accept_friend_invite(text) to authenticated;

-- 9. 安全 RPC 3：取得運動夥伴近況牆（嚴格依每位夥伴自訂的 social_privacy 項目過濾）
create or replace function public.get_friends_activity_feed(p_today date default current_date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  week_start date := p_today - ((extract(isodow from p_today)::int) - 1);
  friends_json jsonb := '[]'::jsonb;
  cheers_received_json jsonb := '[]'::jsonb;
  rec record;
  share_workouts boolean;
  share_status boolean;
  share_race_stats boolean;
  share_race_media boolean;
  w_sessions integer;
  w_minutes integer;
  w_distance numeric;
  latest_w jsonb;
  c_row record;
  max_pain integer;
  status_light text;
  r_stats jsonb;
  i_cheered boolean;
  cheers_count integer;
begin
  if me is null then
    return jsonb_build_object('friends', '[]'::jsonb, 'receivedCheersToday', '[]'::jsonb);
  end if;

  -- 今日收到的加油打氣
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'senderId', fc.sender_id,
        'senderName', coalesce(p.full_name, '運動夥伴'),
        'senderAvatarUrl', p.avatar_url,
        'emoji', fc.emoji
      )
      order by fc.created_at desc
    ),
    '[]'::jsonb
  )
  into cheers_received_json
  from public.friend_cheers fc
  join public.profiles p on p.id = fc.sender_id
  where fc.receiver_id = me
    and fc.cheer_date = p_today;

  -- 逐一彙整已確認好友的公開摘要（絕不外洩未授權欄位）
  for rec in
    select
      case when f.user_a = me then f.user_b else f.user_a end as friend_id,
      f.created_at as connected_at,
      p.full_name,
      p.avatar_url,
      p.persona_id,
      coalesce(p.social_privacy, '{}'::jsonb) as social_privacy
    from public.friendships f
    join public.profiles p
      on p.id = (case when f.user_a = me then f.user_b else f.user_a end)
    where f.user_a = me or f.user_b = me
    order by f.created_at desc
  loop
    share_workouts := coalesce((rec.social_privacy ->> 'shareWorkouts')::boolean, true);
    share_status := coalesce((rec.social_privacy ->> 'shareStatusLight')::boolean, true);
    share_race_stats := coalesce((rec.social_privacy ->> 'shareRaceStats')::boolean, true);
    share_race_media := coalesce((rec.social_privacy ->> 'shareRaceMedia')::boolean, false);

    w_sessions := null;
    w_minutes := null;
    w_distance := null;
    latest_w := null;

    if share_workouts then
      select
        count(*)::int,
        coalesce(sum(duration_minutes), 0)::int,
        round(coalesce(sum(distance_km), 0)::numeric, 1)
      into w_sessions, w_minutes, w_distance
      from public.workout_logs
      where user_id = rec.friend_id
        and intensity <> 'rest'
        and workout_date >= week_start
        and workout_date <= p_today;

      select jsonb_build_object(
        'workoutDate', wl.workout_date,
        'intensity', wl.intensity,
        'durationMinutes', wl.duration_minutes,
        'distanceKm', wl.distance_km,
        'steps', wl.steps
      )
      into latest_w
      from public.workout_logs wl
      where wl.user_id = rec.friend_id
      order by wl.workout_date desc, wl.created_at desc
      limit 1;
    end if;

    status_light := null;
    if share_status then
      select pain_map, sleep_quality, life_stress
        into c_row
        from public.daily_checkins
       where user_id = rec.friend_id
         and checkin_date = p_today
       limit 1;

      if found then
        select coalesce(max((val)::int), 0)
          into max_pain
          from jsonb_each_text(coalesce(c_row.pain_map, '{}'::jsonb)) as kv(k, val)
         where val ~ '^[0-9]+$';

        if max_pain >= 5 or (max_pain >= 4 and (c_row.life_stress >= 4 or c_row.sleep_quality <= 2)) then
          status_light := 'red';
        elsif max_pain >= 4 or (c_row.life_stress >= 4 and c_row.sleep_quality <= 2) then
          status_light := 'amber';
        else
          status_light := 'green';
        end if;
      else
        status_light := 'none';
      end if;
    end if;

    r_stats := null;
    if share_race_stats then
      select jsonb_build_object(
        'fullCount', count(*) filter (where category = 'full_marathon')::int,
        'halfCount', count(*) filter (where category = 'half_marathon')::int,
        'ultraCount', count(*) filter (where category = 'ultra_marathon')::int,
        'otherCount', count(*) filter (where category not in ('full_marathon', 'half_marathon', 'ultra_marathon'))::int,
        'totalCompleted', count(*)::int
      )
      into r_stats
      from public.race_events
      where user_id = rec.friend_id
        and status = 'completed';
    end if;

    select exists(
      select 1 from public.friend_cheers
       where sender_id = me and receiver_id = rec.friend_id and cheer_date = p_today
    ) into i_cheered;

    select count(*)::int
      into cheers_count
      from public.friend_cheers
     where receiver_id = rec.friend_id and cheer_date = p_today;

    friends_json := friends_json || jsonb_build_array(
      jsonb_build_object(
        'friendId', rec.friend_id,
        'fullName', coalesce(rec.full_name, '運動夥伴'),
        'avatarUrl', rec.avatar_url,
        'personaId', coalesce(rec.persona_id, 'wellness_starter'),
        'connectedAt', rec.connected_at,
        'privacy', jsonb_build_object(
          'shareWorkouts', share_workouts,
          'shareStatusLight', share_status,
          'shareRaceStats', share_race_stats,
          'shareRaceMedia', share_race_media
        ),
        'weeklySessions', w_sessions,
        'weeklyMinutes', w_minutes,
        'weeklyDistanceKm', w_distance,
        'latestWorkout', latest_w,
        'statusLight', status_light,
        'raceStats', r_stats,
        'iCheeredToday', i_cheered,
        'cheersTodayCount', cheers_count
      )
    );
  end loop;

  return jsonb_build_object(
    'friends', friends_json,
    'receivedCheersToday', cheers_received_json
  );
end;
$$;

grant execute on function public.get_friends_activity_feed(date) to authenticated;
