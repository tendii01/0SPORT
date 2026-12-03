import { NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocalEnv = process.env.NODE_ENV === 'development';
  const baseOrigin =
    !isLocalEnv && forwardedHost ? `https://${forwardedHost}` : origin;
  const code = searchParams.get('code');
  const oauthError =
    searchParams.get('error_description') || searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent('Supabase 環境變數尚未設定')}`
    );
  }

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('onboarding_completed')
          .eq('id', user.id)
          .maybeSingle();

        const targetPath = profile?.onboarding_completed
          ? '/dashboard'
          : '/onboarding';

        return NextResponse.redirect(`${baseOrigin}${targetPath}`);
      }
    }
  }

  return NextResponse.redirect(
    `${baseOrigin}/login?error=${encodeURIComponent('Google 登入驗證失敗，請再試一次')}`
  );
}
