import type { Metadata } from 'next';
import { InviteLandingCard } from '@/components/social/InviteLandingCard';
import { getActiveServerProfile } from '@/lib/profile';
import { sanitizeInviteCode } from '@/lib/social/friends';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { InviterPreview, PersonaId } from '@/types';

export const dynamic = 'force-dynamic';

async function fetchInviterPreview(code: string | null): Promise<InviterPreview> {
  if (!code || !isServerSupabaseConfigured()) {
    return { found: false };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc('lookup_inviter_by_code', {
      p_invite_code: code,
    });
    if (error || !data || typeof data !== 'object') {
      return { found: false };
    }

    const row = data as {
      found?: boolean;
      fullName?: string;
      avatarUrl?: string | null;
      personaId?: PersonaId;
    };

    if (!row.found) {
      return { found: false };
    }

    return {
      found: true,
      fullName: row.fullName || '運動夥伴',
      avatarUrl: row.avatarUrl ?? null,
      personaId: row.personaId ?? 'wellness_starter',
    };
  } catch {
    return { found: false };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const cleaned = sanitizeInviteCode(code);
  const inviter = await fetchInviterPreview(cleaned);

  if (inviter.found && inviter.fullName) {
    return {
      title: `${inviter.fullName} 邀請你加入運動夥伴｜最懂你的運動大師`,
      description: `和 ${inviter.fullName} 一起紀錄健走、超慢跑、跑步或瑜珈，互相加油打氣、無痛養成運動好習慣！`,
    };
  }

  return {
    title: '運動夥伴邀請｜最懂你的運動大師',
    description: '和親友同學一起加入「最懂你的運動大師」，互相加油打氣、安全累積運動好習慣。',
  };
}

export default async function InvitePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const cleanedCode = sanitizeInviteCode(code);

  const [inviter, session] = await Promise.all([
    fetchInviterPreview(cleanedCode),
    getActiveServerProfile(),
  ]);

  const isLoggedIn = Boolean(session.profile && !session.isGuest);
  const isSelfInvite = Boolean(
    isLoggedIn &&
      cleanedCode &&
      session.profile?.inviteCode?.toUpperCase() === cleanedCode
  );

  return (
    <InviteLandingCard
      inviteCode={cleanedCode}
      inviter={inviter}
      isLoggedIn={isLoggedIn}
      currentUserName={session.profile?.fullName}
      isSelfInvite={isSelfInvite}
    />
  );
}
