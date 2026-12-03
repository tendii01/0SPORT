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
      headerTitle={profile.onboardingCompleted ? '修改個人設定' : '個人狀態建檔'}
      headerSubtitle={
        profile.onboardingCompleted
          ? '可隨時取消返回，原本資料不會遺失'
          : '約 30 秒完成，系統將套用對應安全紅線'
      }
      isGuest={isGuest}
      cancelHref={profile.onboardingCompleted ? '/dashboard' : undefined}
    >
      <OnboardingFlow initialProfile={profile} isGuest={isGuest} />
    </MobileShell>
  );
}
