import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import {
  getNormalizedSupabaseAnonKey,
  getNormalizedSupabaseUrl,
} from '@/lib/supabase/env';

export function isServerSupabaseConfigured(): boolean {
  return Boolean(getNormalizedSupabaseUrl() && getNormalizedSupabaseAnonKey());
}

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  const url = getNormalizedSupabaseUrl()!;
  const anonKey = getNormalizedSupabaseAnonKey()!;

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options: CookieOptions }[]
      ) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is not allowed.
          // Middleware handles session cookie refresh.
        }
      },
    },
  });
}
