import { redirect } from 'next/navigation';
import { MobileShell } from '@/components/layout/MobileShell';
import { OnboardingFlow } from '@/components/onboarding/OnboardingFlow';
import { getActiveServerProfile } from '@/lib/profile';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const { profile, isGuest } = await getActiveServerProfile();

  if (!profile) {
    redirect('/login');
  }

  return (
    <MobileShell
      headerTitle="個人狀態建檔"
      headerSubtitle="約 30 秒完成，系統將套用對應安全紅線"
      isGuest={isGuest}
    >
      <OnboardingFlow initialProfile={profile} isGuest={isGuest} />
    </MobileShell>
  );
}
