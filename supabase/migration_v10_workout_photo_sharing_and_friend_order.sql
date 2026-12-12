-- ============================================================
-- RunSense AI — Supabase 無痛升級腳本 v10（每日運動照片逐張分享給夥伴 ＋ 夥伴自由排序）
-- 請於 Supabase Dashboard -> SQL Editor 開啟「全新空白分頁 (+)」貼上執行（完全不影響既有資料）
-- ============================================================

-- 1. 每日運動紀錄新增「逐張分享給夥伴」的照片路徑清單（預設空陣列＝僅自己可見，絕不自動外流）
alter table public.workout_logs
  add column if not exists photo_paths jsonb not null default '[]'::jsonb;

alter table public.workout_logs
  add column if not exists shared_photo_paths jsonb not null default '[]'::jsonb;

-- 2. 使用者個人檔案新增「運動夥伴自訂排序」清單（跨裝置記憶夥伴顯示順序）
alter table public.profiles
  add column if not exists friend_order jsonb not null default '[]'::jsonb;

-- 3. 更新 Storage RLS：除既有賽事照片授權外，也允許已確認好友讀取對方明確勾選分享的每日運動照片（相容舊 Supabase Storage 圖片）
drop policy if exists "Friends can view shared race media" on storage.objects;
create policy "Friends can view shared race media"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'race-media'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and (
      exists (
        select 1
        from public.friendships f
        join public.profiles owner_p
          on owner_p.id = ((storage.foldername(name))[1])::uuid
        join public.race_events re
          on re.user_id = owner_p.id
        where f.user_a = least(auth.uid(), owner_p.id)
          and f.user_b = greatest(auth.uid(), owner_p.id)
          and coalesce((owner_p.social_privacy ->> 'shareRaceMedia')::boolean, false) = true
          and re.status = 'completed'
          and re.share_with_friends = true
          and (
            re.certificate_path = name
            or (jsonb_typeof(re.photo_paths) = 'array' and re.photo_paths ? name)
          )
      )
      or exists (
        select 1
        from public.friendships f
        join public.profiles owner_p
          on owner_p.id = ((storage.foldername(name))[1])::uuid
        join public.workout_logs wl
          on wl.user_id = owner_p.id
        where f.user_a = least(auth.uid(), owner_p.id)
          and f.user_b = greatest(auth.uid(), owner_p.id)
          and coalesce((owner_p.social_privacy ->> 'shareWorkouts')::boolean, true) = true
          and jsonb_typeof(wl.shared_photo_paths) = 'array'
          and wl.shared_photo_paths ? name
      )
    )
  );

-- 4. 更新好友近況牆 RPC：附帶每位夥伴近期「明確勾選分享」的每日運動照片清單（最多 10 張）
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
  shared_w_photos jsonb;
  c_row record;
  max_pain integer;
  status_light text;
  r_stats jsonb;
  shared_completed_cnt integer;
  upcoming_r jsonb;
  i_cheered boolean;
  cheers_count integer;
begin
  if me is null then
    return jsonb_build_object('friends', '[]'::jsonb, 'receivedCheersToday', '[]'::jsonb);
  end if;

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
    order by f.created_at asc
  loop
    share_workouts := coalesce((rec.social_privacy ->> 'shareWorkouts')::boolean, true);
    share_status := coalesce((rec.social_privacy ->> 'shareStatusLight')::boolean, true);
    share_race_stats := coalesce((rec.social_privacy ->> 'shareRaceStats')::boolean, true);
    share_race_media := coalesce((rec.social_privacy ->> 'shareRaceMedia')::boolean, false);

    w_sessions := null;
    w_minutes := null;
    w_distance := null;
    latest_w := null;
    shared_w_photos := '[]'::jsonb;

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

      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'path', sub.photo_path,
            'workoutDate', sub.workout_date,
            'intensity', sub.intensity
          )
        ),
        '[]'::jsonb
      )
      into shared_w_photos
      from (
        select
          elem as photo_path,
          wl.workout_date,
          wl.intensity
        from public.workout_logs wl,
             jsonb_array_elements_text(coalesce(wl.shared_photo_paths, '[]'::jsonb)) as elem
        where wl.user_id = rec.friend_id
          and jsonb_typeof(wl.shared_photo_paths) = 'array'
          and jsonb_array_length(wl.shared_photo_paths) > 0
          and jsonb_typeof(wl.photo_paths) = 'array'
          and wl.photo_paths ? elem
        order by wl.workout_date desc, wl.created_at desc
        limit 10
      ) sub;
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

    shared_completed_cnt := 0;
    if share_race_media then
      select count(*)::int
        into shared_completed_cnt
        from public.race_events
       where user_id = rec.friend_id
         and status = 'completed'
         and share_with_friends = true;
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', sub.id,
          'name', sub.name,
          'raceDate', sub.race_date,
          'startTime', sub.start_time,
          'category', sub.category,
          'distanceKm', sub.distance_km,
          'officialUrl', sub.official_url,
          'venueName', sub.venue_name,
          'venueAddress', sub.venue_address,
          'parkingInfo', sub.parking_info,
          'logisticsNotes', sub.logistics_notes
        )
        order by sub.race_date asc
      ),
      '[]'::jsonb
    )
    into upcoming_r
    from (
      select
        re.id,
        re.name,
        re.race_date,
        re.start_time,
        re.category,
        re.distance_km,
        re.official_url,
        re.venue_name,
        re.venue_address,
        re.parking_info,
        re.logistics_notes
      from public.race_events re
      where re.user_id = rec.friend_id
        and re.status = 'upcoming'
        and re.share_with_friends = true
        and re.race_date >= p_today
      order by re.race_date asc
      limit 3
    ) sub;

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
        'recentSharedWorkoutPhotos', shared_w_photos,
        'statusLight', status_light,
        'raceStats', r_stats,
        'sharedCompletedCount', shared_completed_cnt,
        'upcomingRaces', upcoming_r,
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
