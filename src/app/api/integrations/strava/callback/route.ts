import { NextResponse } from 'next/server';
import { isStravaOAuthConfigured } from '@/lib/integrations/providers';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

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
      `${baseOrigin}/dashboard?strava_error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!code || !isStravaOAuthConfigured() || !isServerSupabaseConfigured()) {
    return NextResponse.redirect(
      `${baseOrigin}/dashboard?strava_error=${encodeURIComponent(
        'Strava OAuth 設定未完成或缺少授權碼'
      )}`
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${baseOrigin}/login`);
  }

  try {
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
        `${baseOrigin}/dashboard?strava_error=${encodeURIComponent(
          '交換 Strava Token 失敗，請重新授權'
        )}`
      );
    }

    const tokenData = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      expires_at: number;
      athlete?: { id?: number };
    };

    const expiresAtIso = new Date(tokenData.expires_at * 1000).toISOString();

    await supabase.from('wearable_connections').upsert(
      {
        user_id: user.id,
        provider: 'strava',
        provider_athlete_id: tokenData.athlete?.id
          ? String(tokenData.athlete.id)
          : null,
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token,
        expires_at: expiresAtIso,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,provider' }
    );

    await supabase
      .from('profiles')
      .update({
        strava_connected: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    return NextResponse.redirect(`${baseOrigin}/dashboard?strava=connected`);
  } catch {
    return NextResponse.redirect(
      `${baseOrigin}/dashboard?strava_error=${encodeURIComponent(
        'Strava 授權連線逾時，請稍後再試'
      )}`
    );
  }
}
