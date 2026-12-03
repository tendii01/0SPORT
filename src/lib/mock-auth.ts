import type { PersonaId, UserProfile } from '@/types';

export const GUEST_SESSION_COOKIE = 'runsense_guest_session';
export const GUEST_PROFILE_COOKIE = 'runsense_guest_profile';
export const GUEST_PROFILE_STORAGE_KEY = 'runsense_guest_profile_v1';

/**
 * 預設不開放訪客試用（只接受 Google 或 Strava 登入）；僅於本地開發明確設定 NEXT_PUBLIC_ENABLE_GUEST_MODE=true 時啟用
 */
export function isGuestModeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_GUEST_MODE === 'true';
}

const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function createInitialGuestProfile(): UserProfile {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  return {
    id: 'guest-mock-user',
    email: 'guest@runsense.local',
    fullName: '訪客跑者',
    personaId: 'beginner_returner',
    onboardingCompleted: false,
    onboardingAnswers: {},
    planStartDate: today,
    stravaConnected: false,
    isGuest: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function serializeGuestProfile(profile: UserProfile): string {
  return encodeURIComponent(JSON.stringify(profile));
}

export function parseGuestProfile(raw: string | undefined | null): UserProfile | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as UserProfile;
    if (!parsed || typeof parsed !== 'object' || !parsed.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setClientGuestSession(profile: UserProfile): void {
  if (typeof document === 'undefined') return;
  const serialized = serializeGuestProfile(profile);
  document.cookie = `${GUEST_SESSION_COOKIE}=1; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
  document.cookie = `${GUEST_PROFILE_COOKIE}=${serialized}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
  try {
    window.localStorage.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

export function updateClientGuestProfile(
  patch: Partial<UserProfile> & { personaId?: PersonaId }
): UserProfile {
  const existing = getClientGuestProfile() ?? createInitialGuestProfile();
  const updated: UserProfile = {
    ...existing,
    ...patch,
    isGuest: true,
    updatedAt: new Date().toISOString(),
  };
  setClientGuestSession(updated);
  return updated;
}

export function getClientGuestProfile(): UserProfile | null {
  if (typeof document === 'undefined') return null;

  const cookieEntry = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${GUEST_PROFILE_COOKIE}=`));
  if (cookieEntry) {
    const value = cookieEntry.slice(GUEST_PROFILE_COOKIE.length + 1);
    const parsed = parseGuestProfile(value);
    if (parsed) return parsed;
  }

  try {
    const stored = window.localStorage.getItem(GUEST_PROFILE_STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored) as UserProfile;
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

export function clearClientGuestSession(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${GUEST_SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  document.cookie = `${GUEST_PROFILE_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  try {
    window.localStorage.removeItem(GUEST_PROFILE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
