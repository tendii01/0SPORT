import { NextResponse } from 'next/server';
import { isStravaOAuthConfigured } from '@/lib/integrations/providers';

export async function GET(request: Request) {
  const { origin } = new URL(request.url);

  if (!isStravaOAuthConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        message:
          '尚未設定 STRAVA_CLIENT_ID 與 STRAVA_CLIENT_SECRET。請至 https://www.strava.com/settings/api 申請並填入 .env.local，或先使用「模擬 Strava 同步」與「Garmin / COROS 檔案匯入」體驗。',
      },
      { status: 503 }
    );
  }

  const clientId = process.env.STRAVA_CLIENT_ID!;
  const forwardedHost = request.headers.get('x-forwarded-host');
  const dynamicOrigin =
    process.env.NODE_ENV !== 'development' && forwardedHost
      ? `https://${forwardedHost}`
      : origin;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || dynamicOrigin;
  const redirectUri = `${siteUrl.replace(/\/$/, '')}/api/integrations/strava/callback`;

  const authUrl = new URL('https://www.strava.com/oauth/authorize');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('approval_prompt', 'auto');
  authUrl.searchParams.set('scope', 'read,activity:read_all');

  return NextResponse.redirect(authUrl.toString());
}
