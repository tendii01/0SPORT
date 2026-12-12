-- ============================================================
-- RunSense AI — Supabase 無痛升級腳本 v8（瑜珈／伸展私密日記與個人 Google Drive 影音相簿）
-- 請於 Supabase Dashboard -> SQL Editor 開啟「全新空白分頁 (+)」貼上執行（完全不影響既有資料）
-- ============================================================
-- 隱私設計原則：
-- 1. 照片與影片由使用者瀏覽器直接上傳至「使用者自己的 Google 雲端硬碟」，絕不經過站長空間或 Supabase Storage。
-- 2. 本資料表僅儲存文字筆記與使用者自己的雲端檔案編號，嚴格啟用僅本人可讀寫的 RLS，絕不對好友公開。
-- 3. 資料庫絕不儲存任何使用者的 Google Drive 存取權杖（Token）。

create table if not exists public.yoga_journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  practice_date date not null default current_date,
  time_slot text,
  duration_minutes integer not null default 30 check (duration_minutes >= 1 and duration_minutes <= 600),
  style text not null default 'vinyasa',
  title text not null,
  location_or_teacher text,
  focus_areas jsonb not null default '[]'::jsonb,
  key_poses text,
  props_used jsonb not null default '[]'::jsonb,
  mood_before text,
  mood_after text,
  body_awareness text,
  notes text,
  media_items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists yoga_journal_entries_user_date_idx
  on public.yoga_journal_entries (user_id, practice_date desc, created_at desc);

alter table public.yoga_journal_entries enable row level security;

drop policy if exists "Users can manage own yoga journal entries" on public.yoga_journal_entries;
create policy "Users can manage own yoga journal entries"
  on public.yoga_journal_entries for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
