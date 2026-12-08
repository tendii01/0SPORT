export const GOOGLE_STATE_COOKIE = 'runsense_google_state';
export const GOOGLE_NONCE_COOKIE = 'runsense_google_nonce';
export const PENDING_INVITE_COOKIE = 'runsense_pending_invite';

export function getNormalizedSupabaseUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw || raw.includes('your-project-id')) return null;
  try {
    // 自動去除尾端斜線或誤貼的 /rest/v1、/auth/v1 路徑，避免 Kong Gateway 報 No API key found
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

export function getNormalizedSupabaseAnonKey(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!raw || raw.includes('your-supabase-anon-key')) return null;
  return raw;
}

export function getNormalizedSupabaseServiceKey(): string | null {
  const raw = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!raw || raw.includes('your-supabase-service-role-key')) return null;
  return raw;
}
