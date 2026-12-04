-- ============================================================
-- RunSense AI — Supabase 無痛升級腳本 v2（新增運動新手、健走、超慢跑 + 步數欄位）
-- 請於 Supabase Dashboard -> SQL Editor 貼上執行（不影響既有資料）
-- ============================================================

-- 1. 擴充 profiles.persona_id 允許的 6 大族群
alter table public.profiles
  drop constraint if exists profiles_persona_id_check;

alter table public.profiles
  add constraint profiles_persona_id_check
  check (
    persona_id in (
      'wellness_starter',
      'brisk_walking',
      'slow_jogging',
      'beginner_returner',
      'advanced_runner',
      'yoga_mindful'
    )
  );

-- 2. 擴充 workout_logs.intensity 允許健走與超慢跑強度，並新增選填「步數」欄位
alter table public.workout_logs
  add column if not exists steps integer check (steps >= 0);

alter table public.workout_logs
  drop constraint if exists workout_logs_intensity_check;

alter table public.workout_logs
  add constraint workout_logs_intensity_check
  check (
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
  );
