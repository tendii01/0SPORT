import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  GOOGLE_NONCE_COOKIE,
  GOOGLE_STATE_COOKIE,
  PENDING_INVITE_COOKIE,
} from '@/lib/supabase/env';
import { sanitizeInviteCode } from '@/lib/social/friends';

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  const isProd = process.env.NODE_ENV !== 'development';
  const baseOrigin = isProd && forwardedHost ? `https://${forwardedHost}` : origin;
  const pendingInviteCode = sanitizeInviteCode(searchParams.get('invite'));

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(
        '尚未設定 GOOGLE_CLIENT_ID 與 GOOGLE_CLIENT_SECRET 環境變數'
      )}`
    );
  }

  const state = crypto.randomBytes(24).toString('hex');
  const rawNonce = crypto.randomBytes(24).toString('hex');
  // Supabase signInWithIdToken 會將傳入的 rawNonce 做 SHA-256 hex 後，與 Google id_token 內的 nonce 比對
  const hashedNonce = crypto
    .createHash('sha256')
    .update(rawNonce)
    .digest('hex');

  const redirectUri = `${baseOrigin.replace(/\/$/, '')}/api/auth/google/callback`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('nonce', hashedNonce);
  authUrl.searchParams.set('prompt', 'select_account');

  const response = NextResponse.redirect(authUrl.toString());
  const cookieOpts = {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 600,
  };

  response.cookies.set(GOOGLE_STATE_COOKIE, state, cookieOpts);
  response.cookies.set(GOOGLE_NONCE_COOKIE, rawNonce, cookieOpts);
  if (pendingInviteCode) {
    response.cookies.set(PENDING_INVITE_COOKIE, pendingInviteCode, cookieOpts);
  }

  return response;
}
