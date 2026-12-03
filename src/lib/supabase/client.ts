import { createBrowserClient } from '@supabase/ssr';
import {
  getNormalizedSupabaseAnonKey,
  getNormalizedSupabaseUrl,
} from '@/lib/supabase/env';

export function isSupabaseConfigured(): boolean {
  return Boolean(getNormalizedSupabaseUrl() && getNormalizedSupabaseAnonKey());
}

export function createClient() {
  const url = getNormalizedSupabaseUrl();
  const anonKey = getNormalizedSupabaseAnonKey();

  if (!url || !anonKey) {
    throw new Error('Supabase 環境變數尚未設定，請參考 .env.example 建立 .env.local');
  }

  return createBrowserClient(url, anonKey);
}
