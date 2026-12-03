import { MobileShell } from '@/components/layout/MobileShell';
import { LoginCard } from '@/components/auth/LoginCard';

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return (
    <MobileShell>
      <LoginCard initialError={params.error} />
    </MobileShell>
  );
}
