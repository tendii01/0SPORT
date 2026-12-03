import { redirect } from 'next/navigation';
import { getActiveServerProfile } from '@/lib/profile';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { profile } = await getActiveServerProfile();

  if (!profile) {
    redirect('/login');
  }

  if (!profile.onboardingCompleted) {
    redirect('/onboarding');
  }

  redirect('/dashboard');
}
