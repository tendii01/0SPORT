import { NextResponse } from 'next/server';
import { isStravaOAuthConfigured } from '@/lib/integrations/providers';
import {
  createAdminSupabaseClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/admin';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

interface StravaTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: {
    id: number;
    firstname?: string;
    lastname?: string;
    username?: string;
    profile?: string;
    profile_medium?: string;
  };
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  const baseOrigin =
    process.env.NODE_ENV !== 'development' && forwardedHost
      ? `https://${forwardedHost}`
      : origin;

  const code = searchParams.get('code');
  const oauthError = searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(
        `Strava 授權取消或失敗：${oauthError}`
      )}`
    );
  }

  if (
    !code ||
    !isStravaOAuthConfigured() ||
    !isServerSupabaseConfigured() ||
    !isSupabaseAdminConfigured()
  ) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(
        'Strava 登入設定尚未完成，請確認環境變數'
      )}`
    );
  }

  try {
    // 1. 以 authorization code 向 Strava 交換 Access Token 與運動員資料
    const tokenRes = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: process.env.STRAVA_CLIENT_ID,
        client_secret: process.env.STRAVA_CLIENT_SECRET,
        code,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          '無法向 Strava 驗證授權碼，請再試一次'
        )}`
      );
    }

    const tokenData = (await tokenRes.json()) as StravaTokenResponse;
    const athlete = tokenData.athlete;

    if (!athlete?.id) {
      return NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          '無法取得 Strava 運動員帳號資訊'
        )}`
      );
    }

    const stravaEmail = `strava_${athlete.id}@strava.runsense.local`;
    const fullName =
      [athlete.firstname, athlete.lastname].filter(Boolean).join(' ').trim() ||
      athlete.username ||
      `Strava 跑者 #${athlete.id}`;
    const avatarUrl = athlete.profile || athlete.profile_medium || null;

    // 2. 透過 Supabase Admin Client 確保對應帳號存在（已存在則沿用）
    const admin = createAdminSupabaseClient();
    await admin.auth.admin.createUser({
      email: stravaEmail,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        avatar_url: avatarUrl,
        auth_provider: 'strava',
        strava_athlete_id: String(athlete.id),
      },
    });

    // 3. 產生一次性驗證 Token，並用 SSR Client 建立正式 Supabase Session Cookie
    const { data: linkData, error: linkError } =
      await admin.auth.admin.generateLink({
        type: 'magiclink',
        email: stravaEmail,
      });

    const tokenHash = linkData?.properties?.hashed_token;
    const userId = linkData?.user?.id;

    if (linkError || !tokenHash || !userId) {
      return NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          '建立系統登入階段失敗，請稍後再試'
        )}`
      );
    }

    const supabase = await createServerSupabaseClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: 'magiclink',
    });

    if (verifyError) {
      return NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(
          `驗證登入 Session 失敗：${verifyError.message}`
        )}`
      );
    }

    // 4. 順便自動寫入 Strava OAuth Token 與更新 profile，登入同時即完成 Strava 同步連結！
    const expiresAtIso = new Date(tokenData.expires_at * 1000).toISOString();

    await admin.from('wearable_connections').upsert(
      {
        user_id: userId,
        provider: 'strava',
        provider_athlete_id: String(athlete.id),
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token,
        expires_at: expiresAtIso,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,provider' }
    );

    const { data: existingProfile } = await admin
      .from('profiles')
      .select('onboarding_completed')
      .eq('id', userId)
      .maybeSingle();

    await admin.from('profiles').upsert(
      {
        id: userId,
        email: stravaEmail,
        full_name: fullName,
        avatar_url: avatarUrl,
        strava_connected: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    const targetPath = existingProfile?.onboarding_completed
      ? '/dashboard'
      : '/onboarding';

    return NextResponse.redirect(`${baseOrigin}${targetPath}`);
  } catch {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(
        'Strava 登入過程發生連線逾時，請稍後再試'
      )}`
    );
  }
}
