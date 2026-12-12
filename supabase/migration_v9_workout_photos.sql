-- ============================================================
-- RunSense AI — Supabase 無痛升級腳本 v9（每日運動紀錄最多 10 張照片 ＋ 社群發文照片潤飾）
-- 請於 Supabase Dashboard -> SQL Editor 開啟「全新空白分頁 (+)」貼上執行（完全不影響既有資料）
-- ============================================================

alter table public.workout_logs
  add column if not exists photo_paths jsonb not null default '[]'::jsonb;
