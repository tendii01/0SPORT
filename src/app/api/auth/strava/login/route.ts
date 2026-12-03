import { NextResponse } from 'next/server';
import { isStravaOAuthConfigured } from '@/lib/integrations/providers';
import { isSupabaseAdminConfigured } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const { origin } = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  const baseOrigin =
    process.env.NODE_ENV !== 'development' && forwardedHost
      ? `https://${forwardedHost}`
      : origin;

  if (!isStravaOAuthConfigured()) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(
        'Strava 登入尚未啟用：請設定 STRAVA_CLIENT_ID 與 STRAVA_CLIENT_SECRET'
      )}`
    );
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(
        'Strava 登入需要設定 SUPABASE_SERVICE_ROLE_KEY 環境變數'
      )}`
    );
  }

  const clientId = process.env.STRAVA_CLIENT_ID!;
  const redirectUri = `${baseOrigin.replace(/\/$/, '')}/api/auth/strava/callback`;

  const authUrl = new URL('https://www.strava.com/oauth/authorize');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('approval_prompt', 'auto');
  authUrl.searchParams.set('scope', 'read,activity:read_all');

  return NextResponse.redirect(authUrl.toString());
}
