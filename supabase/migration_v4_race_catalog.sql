-- ============================================================
-- RunSense AI — Supabase 無痛升級腳本 v4（共用賽事知識資料庫：快取與自動收錄）
-- 請於 Supabase Dashboard -> SQL Editor 開啟「全新空白分頁 (+)」貼上執行（完全不影響既有資料）
-- ============================================================

-- 1. 共用賽事標準資訊庫（僅存放公開賽事簡章資訊，絕不含任何個人成績、號碼布或隱私資料）
create table if not exists public.race_catalog (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  normalized_url text,
  official_url text,
  name text not null,
  normalized_name text not null,
  race_date date,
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
  venue_name text,
  venue_address text,
  parking_info text,
  logistics_notes text,
  source text not null default 'ai_parse' check (source in ('ai_parse', 'user_verified')),
  usage_count integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists race_catalog_normalized_url_idx
  on public.race_catalog (normalized_url)
  where normalized_url is not null;

create index if not exists race_catalog_name_date_idx
  on public.race_catalog (race_date desc, usage_count desc);

create index if not exists race_catalog_normalized_name_idx
  on public.race_catalog (normalized_name);

alter table public.race_catalog enable row level security;

-- 所有已登入使用者皆可查詢共用賽事簡章（唯讀）；寫入僅透過下方安全 RPC 函式進行，防惡意竄改或刪除
drop policy if exists "Authenticated users can read race catalog" on public.race_catalog;
create policy "Authenticated users can read race catalog"
  on public.race_catalog for select
  to authenticated
  using (true);

-- 2. 安全 RPC：寫入或補充更新共用賽事資料庫（僅接受公開簡章欄位）
create or replace function public.upsert_race_catalog_entry(
  p_dedupe_key text,
  p_normalized_url text,
  p_official_url text,
  p_name text,
  p_normalized_name text,
  p_race_date date,
  p_start_time text,
  p_category text,
  p_distance_km numeric,
  p_venue_name text,
  p_venue_address text,
  p_parking_info text,
  p_logistics_notes text,
  p_source text default 'ai_parse',
  p_force_overwrite boolean default false
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  existing_id uuid;
  clean_name text := trim(coalesce(p_name, ''));
  clean_norm_name text := lower(trim(coalesce(p_normalized_name, '')));
  clean_norm_url text := nullif(trim(coalesce(p_normalized_url, '')), '');
  clean_dedupe text := trim(coalesce(p_dedupe_key, ''));
  clean_cat text := case
    when p_category in ('full_marathon','half_marathon','ultra_marathon','10k','5k','trail','walk_fun','other')
      then p_category
    else 'half_marathon'
  end;
  clean_source text := case when p_source = 'user_verified' then 'user_verified' else 'ai_parse' end;
begin
  if me is null then
    return jsonb_build_object('ok', false, 'error', '未登入');
  end if;

  if length(clean_name) < 2 or length(clean_dedupe) < 4 then
    return jsonb_build_object('ok', false, 'error', '缺少必要賽事名稱');
  end if;

  -- 先以正規化網址比對，再以（賽事日期 + 正規化名稱）比對，避免重複建立
  if clean_norm_url is not null then
    select id into existing_id
      from public.race_catalog
     where normalized_url = clean_norm_url
     limit 1;
  end if;

  if existing_id is null and p_race_date is not null and length(clean_norm_name) >= 2 then
    select id into existing_id
      from public.race_catalog
     where race_date = p_race_date
       and normalized_name = clean_norm_name
     limit 1;
  end if;

  if existing_id is null then
    select id into existing_id
      from public.race_catalog
     where dedupe_key = clean_dedupe
     limit 1;
  end if;

  if existing_id is not null then
    if p_force_overwrite then
      update public.race_catalog
         set official_url = coalesce(nullif(trim(p_official_url), ''), official_url),
             normalized_url = coalesce(clean_norm_url, normalized_url),
             name = clean_name,
             normalized_name = clean_norm_name,
             race_date = coalesce(p_race_date, race_date),
             start_time = coalesce(nullif(trim(p_start_time), ''), start_time),
             category = clean_cat,
             distance_km = coalesce(p_distance_km, distance_km),
             venue_name = coalesce(nullif(trim(p_venue_name), ''), venue_name),
             venue_address = coalesce(nullif(trim(p_venue_address), ''), venue_address),
             parking_info = coalesce(nullif(trim(p_parking_info), ''), parking_info),
             logistics_notes = coalesce(nullif(trim(p_logistics_notes), ''), logistics_notes),
             source = clean_source,
             usage_count = usage_count + 1,
             updated_at = now()
       where id = existing_id;
    else
      -- 非強制覆寫時：保留既有已填欄位，並自動補齊原本空白的細節（例如後續有人補上停車場資訊）
      update public.race_catalog
         set official_url = coalesce(official_url, nullif(trim(p_official_url), '')),
             normalized_url = coalesce(normalized_url, clean_norm_url),
             race_date = coalesce(race_date, p_race_date),
             start_time = coalesce(start_time, nullif(trim(p_start_time), '')),
             distance_km = coalesce(distance_km, p_distance_km),
             venue_name = coalesce(venue_name, nullif(trim(p_venue_name), '')),
             venue_address = coalesce(venue_address, nullif(trim(p_venue_address), '')),
             parking_info = coalesce(parking_info, nullif(trim(p_parking_info), '')),
             logistics_notes = coalesce(logistics_notes, nullif(trim(p_logistics_notes), '')),
             usage_count = usage_count + 1,
             updated_at = now()
       where id = existing_id;
    end if;

    return jsonb_build_object('ok', true, 'id', existing_id, 'action', 'updated');
  end if;

  insert into public.race_catalog (
    dedupe_key,
    normalized_url,
    official_url,
    name,
    normalized_name,
    race_date,
    start_time,
    category,
    distance_km,
    venue_name,
    venue_address,
    parking_info,
    logistics_notes,
    source
  )
  values (
    clean_dedupe,
    clean_norm_url,
    nullif(trim(p_official_url), ''),
    clean_name,
    clean_norm_name,
    p_race_date,
    nullif(trim(p_start_time), ''),
    clean_cat,
    p_distance_km,
    nullif(trim(p_venue_name), ''),
    nullif(trim(p_venue_address), ''),
    nullif(trim(p_parking_info), ''),
    nullif(trim(p_logistics_notes), ''),
    clean_source
  )
  on conflict (dedupe_key) do update
    set usage_count = public.race_catalog.usage_count + 1,
        updated_at = now()
  returning id into existing_id;

  return jsonb_build_object('ok', true, 'id', existing_id, 'action', 'inserted');
end;
$$;

grant execute on function public.upsert_race_catalog_entry(
  text, text, text, text, text, date, text, text, numeric, text, text, text, text, text, boolean
) to authenticated;

-- 3. 安全 RPC：記錄賽事資料庫命中次數（直接調用資料庫免重抓官網時呼叫）
create or replace function public.touch_race_catalog_usage(p_catalog_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_catalog_id is null then
    return;
  end if;

  update public.race_catalog
     set usage_count = usage_count + 1
   where id = p_catalog_id;
end;
$$;

grant execute on function public.touch_race_catalog_usage(uuid) to authenticated;
