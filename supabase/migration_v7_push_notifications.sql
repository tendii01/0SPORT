-- ============================================================
-- RunSense AI — Supabase 無痛升級腳本 v7（PWA 手機推播通知 ＋ 可隨時自由選擇不提醒）
-- 請於 Supabase Dashboard -> SQL Editor 開啟「全新空白分頁 (+)」貼上執行（完全不影響既有資料）
-- ============================================================

-- 1. 在 profiles 新增推播開關（讓使用者能隨時切換「開啟／不提醒」）
alter table public.profiles
  add column if not exists notify_cheers boolean not null default true;

-- 2. 使用者裝置推播訂閱表（每台手機／瀏覽器各自一筆，嚴格僅本人可管理）
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users can manage own push subscriptions" on public.push_subscriptions;
create policy "Users can manage own push subscriptions"
  on public.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. 安全 RPC：當已確認好友送出加油時，僅在「對方開啟 notify_cheers」時回傳推播目標供伺服器端發送
--    （前端絕不會收到這些端點資料，且未成為好友或對方設為不提醒時回傳空陣列）
create or replace function public.get_friend_push_targets(p_receiver_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  is_friend boolean;
  allow_notify boolean;
  targets_json jsonb := '[]'::jsonb;
begin
  if me is null or p_receiver_id is null or me = p_receiver_id then
    return '[]'::jsonb;
  end if;

  select exists(
    select 1 from public.friendships
     where user_a = least(me, p_receiver_id)
       and user_b = greatest(me, p_receiver_id)
  ) into is_friend;

  if not is_friend then
    return '[]'::jsonb;
  end if;

  select coalesce(notify_cheers, true)
    into allow_notify
    from public.profiles
   where id = p_receiver_id;

  if not coalesce(allow_notify, false) then
    return '[]'::jsonb;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', ps.id,
        'endpoint', ps.endpoint,
        'p256dh', ps.p256dh,
        'auth', ps.auth
      )
    ),
    '[]'::jsonb
  )
  into targets_json
  from public.push_subscriptions ps
  where ps.user_id = p_receiver_id;

  return targets_json;
end;
$$;

grant execute on function public.get_friend_push_targets(uuid) to authenticated;

-- 4. 安全 RPC：若推播服務回報 404/410（裝置已撤銷通知或移除 App），自動清理失效訂閱
create or replace function public.prune_expired_push_subscription(p_subscription_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  owner_id uuid;
begin
  if me is null or p_subscription_id is null then
    return;
  end if;

  select user_id into owner_id
    from public.push_subscriptions
   where id = p_subscription_id;

  if owner_id is null then
    return;
  end if;

  -- 僅允許本人或已確認好友在發送失敗時協助清理失效端點
  if owner_id = me or exists (
    select 1 from public.friendships
     where user_a = least(me, owner_id)
       and user_b = greatest(me, owner_id)
  ) then
    delete from public.push_subscriptions where id = p_subscription_id;
  end if;
end;
$$;

grant execute on function public.prune_expired_push_subscription(uuid) to authenticated;
