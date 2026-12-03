import { MobileShell } from '@/components/layout/MobileShell';
import { LoginCard } from '@/components/auth/LoginCard';

export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const useDirectGoogleOAuth = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );

  return (
    <MobileShell>
      <LoginCard
        initialError={params.error}
        useDirectGoogleOAuth={useDirectGoogleOAuth}
      />
    </MobileShell>
  );
}
