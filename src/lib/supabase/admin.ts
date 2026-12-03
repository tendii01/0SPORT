import { createClient } from '@supabase/supabase-js';
import {
  getNormalizedSupabaseServiceKey,
  getNormalizedSupabaseUrl,
} from '@/lib/supabase/env';

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(getNormalizedSupabaseUrl() && getNormalizedSupabaseServiceKey());
}

/**
 * 僅限 Server 端 Route Handler 使用之 Supabase Admin Client（用於 Strava OAuth 登入建立真實 Supabase Session）
 * 絕對不可於任何 Client Component 匯入此檔案！
 */
export function createAdminSupabaseClient() {
  const url = getNormalizedSupabaseUrl();
  const serviceKey = getNormalizedSupabaseServiceKey();

  if (!url || !serviceKey) {
    throw new Error('缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY');
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
