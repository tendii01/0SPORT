import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  GOOGLE_NONCE_COOKIE,
  GOOGLE_STATE_COOKIE,
  PENDING_INVITE_COOKIE,
} from '@/lib/supabase/env';
import { sanitizeInviteCode } from '@/lib/social/friends';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

interface GoogleTokenResponse {
  id_token?: string;
  access_token?: string;
  error?: string;
  error_description?: string;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  const isProd = process.env.NODE_ENV !== 'development';
  const baseOrigin = isProd && forwardedHost ? `https://${forwardedHost}` : origin;

  const clearTempCookies = (res: NextResponse) => {
    res.cookies.set(GOOGLE_STATE_COOKIE, '', { path: '/', maxAge: 0 });
    res.cookies.set(GOOGLE_NONCE_COOKIE, '', { path: '/', maxAge: 0 });
    res.cookies.set(PENDING_INVITE_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
  };

  const oauthError =
    searchParams.get('error_description') || searchParams.get('error');
  if (oauthError) {
    // 使用者主動點「取消」時，優雅回到登入頁而不顯示嚇人的紅色錯誤訊息
    if (searchParams.get('error') === 'access_denied') {
      return clearTempCookies(NextResponse.redirect(`${baseOrigin}/login`));
    }
    return clearTempCookies(
      NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          `Google 授權失敗：${oauthError}`
        )}`
      )
    );
  }

  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(GOOGLE_STATE_COOKIE)?.value;
  const rawNonce = cookieStore.get(GOOGLE_NONCE_COOKIE)?.value;

  if (!code || !returnedState || !expectedState || returnedState !== expectedState) {
    return clearTempCookies(
      NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          '登入驗證狀態已過期或無效，請重新點選 Google 登入'
        )}`
      )
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret || !isServerSupabaseConfigured()) {
    return clearTempCookies(
      NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          'Google 登入環境變數設定不完整'
        )}`
      )
    );
  }

  try {
    const redirectUri = `${baseOrigin.replace(/\/$/, '')}/api/auth/google/callback`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = (await tokenRes.json()) as GoogleTokenResponse;

    if (!tokenRes.ok || !tokenData.id_token) {
      return clearTempCookies(
        NextResponse.redirect(
          `${baseOrigin}/login?error=${encodeURIComponent(
            tokenData.error_description || '向 Google 交換登入憑證失敗，請再試一次'
          )}`
        )
      );
    }

    const supabase = await createServerSupabaseClient();
    const { data: authData, error: signInError } =
      await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: tokenData.id_token,
        nonce: rawNonce,
      });

    if (signInError || !authData.user) {
      return clearTempCookies(
        NextResponse.redirect(
          `${baseOrigin}/login?error=${encodeURIComponent(
            signInError?.message || '建立帳號登入階段失敗，請稍後再試'
          )}`
        )
      );
    }

    const pendingInviteCode = sanitizeInviteCode(
      cookieStore.get(PENDING_INVITE_COOKIE)?.value
    );
    let inviteConnected = false;

    if (pendingInviteCode) {
      try {
        const { data: inviteRes } = await supabase.rpc('accept_friend_invite', {
          p_invite_code: pendingInviteCode,
        });
        if (
          inviteRes &&
          typeof inviteRes === 'object' &&
          'ok' in inviteRes &&
          Boolean((inviteRes as { ok?: unknown }).ok)
        ) {
          inviteConnected = true;
        }
      } catch {
        // 若邀請碼失效或資料庫尚未套用 v3 遷移，不中斷正常登入流程
      }
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('onboarding_completed')
      .eq('id', authData.user.id)
      .maybeSingle();

    const targetPath = profile?.onboarding_completed
      ? inviteConnected
        ? '/dashboard?tab=profile&joined=1'
        : '/dashboard'
      : '/onboarding';

    return clearTempCookies(
      NextResponse.redirect(`${baseOrigin}${targetPath}`)
    );
  } catch {
    return clearTempCookies(
      NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          'Google 登入連線逾時，請再試一次'
        )}`
      )
    );
  }
}
