import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  GUEST_PROFILE_COOKIE,
  GUEST_SESSION_COOKIE,
  isGuestModeEnabled,
  parseGuestProfile,
} from '@/lib/mock-auth';
import {
  getNormalizedSupabaseAnonKey,
  getNormalizedSupabaseUrl,
} from '@/lib/supabase/env';
import { isServerSupabaseConfigured } from '@/lib/supabase/server';

const PROTECTED_PATHS = ['/onboarding', '/dashboard'];

export async function updateSessionAndProtectRoutes(request: NextRequest) {
  // 0. 預留獨立網域一鍵無縫轉址機制（未來啟用新網域時，只需設定環境變數 CANONICAL_REDIRECT_URL）
  const canonicalUrlRaw = process.env.CANONICAL_REDIRECT_URL?.trim();
  if (canonicalUrlRaw && process.env.NODE_ENV !== 'development') {
    try {
      const canonical = new URL(canonicalUrlRaw);
      const currentHost =
        request.headers.get('x-forwarded-host') ||
        request.headers.get('host') ||
        request.nextUrl.host;
      const isLocalHost =
        currentHost.startsWith('localhost') ||
        currentHost.startsWith('127.0.0.1');

      if (
        !isLocalHost &&
        currentHost.toLowerCase() !== canonical.host.toLowerCase()
      ) {
        const target = new URL(
          request.nextUrl.pathname + request.nextUrl.search,
          canonical.origin
        );
        return NextResponse.redirect(target, 308);
      }
    } catch {
      // Ignore malformed CANONICAL_REDIRECT_URL
    }
  }

  let response = NextResponse.next({
    request,
  });

  const { pathname, searchParams } = request.nextUrl;

  let isAuthenticated = false;
  let onboardingCompleted = false;

  // 1. 優先檢查 Supabase 真實 Session
  if (isServerSupabaseConfigured()) {
    const supabase = createServerClient(
      getNormalizedSupabaseUrl()!,
      getNormalizedSupabaseAnonKey()!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(
            cookiesToSet: {
              name: string;
              value: string;
              options: CookieOptions;
            }[]
          ) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            response = NextResponse.next({
              request,
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      isAuthenticated = true;
      const { data: profile } = await supabase
        .from('profiles')
        .select('onboarding_completed')
        .eq('id', user.id)
        .maybeSingle();

      onboardingCompleted = Boolean(profile?.onboarding_completed);
    }
  }

  // 2. 若未登入 Supabase，僅於明確開啟訪客模式時才允許檢查 Mock User Cookie
  if (!isAuthenticated && isGuestModeEnabled()) {
    const hasGuestSession =
      request.cookies.get(GUEST_SESSION_COOKIE)?.value === '1';
    if (hasGuestSession) {
      isAuthenticated = true;
      const guestProfile = parseGuestProfile(
        request.cookies.get(GUEST_PROFILE_COOKIE)?.value
      );
      onboardingCompleted = Boolean(guestProfile?.onboardingCompleted);
    }
  }

  const isProtected = PROTECTED_PATHS.some((path) => pathname.startsWith(path));
  const isEditOnboarding = pathname.startsWith('/onboarding') && searchParams.get('edit') === '1';

  // 未登入者訪問受保護路由 -> 導回 /login
  if (!isAuthenticated && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }

  // 首頁分流
  if (pathname === '/') {
    const url = request.nextUrl.clone();
    url.search = '';
    if (!isAuthenticated) {
      url.pathname = '/login';
    } else {
      url.pathname = onboardingCompleted ? '/dashboard' : '/onboarding';
    }
    return NextResponse.redirect(url);
  }

  // 已登入者訪問 /login -> 自動依建檔狀態導向 /dashboard 或 /onboarding
  if (isAuthenticated && pathname.startsWith('/login')) {
    const url = request.nextUrl.clone();
    url.pathname = onboardingCompleted ? '/dashboard' : '/onboarding';
    url.search = '';
    return NextResponse.redirect(url);
  }

  // 已登入但尚未完成建檔者訪問 /dashboard -> 導向 /onboarding
  if (isAuthenticated && !onboardingCompleted && pathname.startsWith('/dashboard')) {
    const url = request.nextUrl.clone();
    url.pathname = '/onboarding';
    url.search = '';
    return NextResponse.redirect(url);
  }

  // 已完成建檔者直接訪問 /onboarding（非編輯模式） -> 導向 /dashboard
  if (
    isAuthenticated &&
    onboardingCompleted &&
    pathname.startsWith('/onboarding') &&
    !isEditOnboarding
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return response;
}
