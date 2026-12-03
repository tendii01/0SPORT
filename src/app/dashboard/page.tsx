import { redirect } from 'next/navigation';
import { DashboardClient } from '@/components/dashboard/DashboardClient';
import { getActiveServerProfile, getServerDashboardData } from '@/lib/profile';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const { profile, isGuest } = await getActiveServerProfile();

  if (!profile) {
    redirect('/login');
  }

  if (!profile.onboardingCompleted) {
    redirect('/onboarding');
  }

  const { todayCheckin, recentCheckins, recentWorkouts } =
    await getServerDashboardData(profile, isGuest);

  return (
    <DashboardClient
      profile={profile}
      isGuest={isGuest}
      initialTodayCheckin={todayCheckin}
      initialRecentCheckins={recentCheckins}
      initialWorkouts={recentWorkouts}
    />
  );
}
