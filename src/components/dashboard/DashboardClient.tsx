'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  Loader2,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Watch,
} from 'lucide-react';
import { MobileShell, type NavTabId } from '@/components/layout/MobileShell';
import { ManualUpdateCheckRow } from '@/components/layout/AppUpdateBanner';
import { BeginnerDashboard } from '@/components/dashboard/BeginnerDashboard';
import { AdvancedDashboard } from '@/components/dashboard/AdvancedDashboard';
import { YogaDashboard } from '@/components/dashboard/YogaDashboard';
import { WellnessDashboard } from '@/components/dashboard/WellnessDashboard';
import { DailyCheckinForm } from '@/components/checkin/DailyCheckinForm';
import { WorkoutLogForm } from '@/components/workouts/WorkoutLogForm';
import { WorkoutHistoryList } from '@/components/workouts/WorkoutHistoryList';
import { WearableHub } from '@/components/integrations/WearableHub';
import { TrendsPanel } from '@/components/analytics/TrendsPanel';
import { TrainingAcademyPanel } from '@/components/academy/TrainingAcademyPanel';
import { PersonalBioCard } from '@/components/profile/PersonalBioCard';
import { FriendsHubPanel } from '@/components/social/FriendsHubPanel';
import { FriendsSummaryCard } from '@/components/social/FriendsSummaryCard';
import { RaceCenterPanel } from '@/components/races/RaceCenterPanel';
import { RacesSummaryCard } from '@/components/races/RacesSummaryCard';
import { SocialShareStudioModal } from '@/components/share/SocialShareStudioModal';
import { YogaJournalPanel } from '@/components/yoga/YogaJournalPanel';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { getPersonaConfig } from '@/config/personas';
import {
  deleteGuestWorkout,
  getGuestTodayCheckin,
  loadGuestCheckins,
  loadGuestPlannedIntensity,
  loadGuestWorkouts,
  saveGuestPlannedIntensity,
} from '@/lib/guest-data';
import { updateClientGuestProfile } from '@/lib/mock-auth';
import {
  ACADEMY_VIDEOS_KEY,
  serializeUserAcademyVideoPrefs,
} from '@/lib/academy/videos';
import {
  PERSONAL_BIO_KEY,
  serializePersonalBio,
} from '@/lib/profile/bio';
import { evaluateDailyDecision } from '@/lib/rules-engine/evaluate';
import {
  SCHEDULE_PREFS_KEY,
  serializeRunnerSchedulePreferences,
} from '@/lib/schedule/preferences';
import { DEFAULT_SOCIAL_PRIVACY } from '@/lib/social/friends';
import type { ShareCardMode } from '@/lib/share/social-card';
import type {
  DailyCheckin,
  FriendActivityItem,
  FriendCheerReceived,
  FriendUpcomingRace,
  FriendsFeedResponse,
  OnboardingAnswerValue,
  PersonaId,
  PersonalBioProfile,
  RaceEvent,
  RunnerSchedulePreferences,
  SocialPrivacySettings,
  UserAcademyVideoPrefs,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

interface DashboardClientProps {
  profile: UserProfile;
  isGuest: boolean;
  initialTodayCheckin: DailyCheckin | null;
  initialRecentCheckins: DailyCheckin[];
  initialWorkouts: WorkoutLog[];
}

export function DashboardClient({
  profile: initialProfile,
  isGuest,
  initialTodayCheckin,
  initialRecentCheckins,
  initialWorkouts,
}: DashboardClientProps) {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [trendsSubTab, setTrendsSubTab] = useState<'analytics' | 'academy'>(
    'analytics'
  );
  const [workoutsSubTab, setWorkoutsSubTab] = useState<
    'logs' | 'races' | 'yoga'
  >(initialProfile.personaId === 'yoga_mindful' ? 'yoga' : 'logs');
  const [racesInitialSubTab, setRacesInitialSubTab] = useState<
    'upcoming' | 'completed'
  >('upcoming');
  const [racesLoading, setRacesLoading] = useState(!isGuest);
  const [races, setRaces] = useState<RaceEvent[]>([]);
  const [shareStudioMode, setShareStudioMode] = useState<ShareCardMode | null>(
    null
  );
  const [showPostWorkoutShareBanner, setShowPostWorkoutShareBanner] =
    useState(false);
  const [openBioOnProfile, setOpenBioOnProfile] = useState(false);
  const [openFriendsOnProfile, setOpenFriendsOnProfile] = useState(false);
  const [workoutEntryMode, setWorkoutEntryMode] = useState<
    'none' | 'import' | 'manual'
  >('none');
  const [openingProfileEdit, setOpeningProfileEdit] = useState(false);
  const [todayCheckin, setTodayCheckin] = useState<DailyCheckin | null>(
    initialTodayCheckin
  );
  const [recentCheckins, setRecentCheckins] = useState<DailyCheckin[]>(
    initialRecentCheckins
  );
  const [workouts, setWorkouts] = useState<WorkoutLog[]>(initialWorkouts);
  const [plannedIntensity, setPlannedIntensity] = useState<WorkoutIntensity>(
    initialProfile.personaId === 'advanced_runner'
      ? 'tempo'
      : initialProfile.personaId === 'yoga_mindful'
      ? ((String(
          initialProfile.onboardingAnswers.preferred_yoga_style ?? 'yoga_hatha'
        ) || 'yoga_hatha') as WorkoutIntensity)
      : 'run_walk'
  );

  // 運動夥伴近況牆狀態（全 6 大族群皆可使用）
  const [friendsLoading, setFriendsLoading] = useState(!isGuest);
  const [friendsSchemaReady, setFriendsSchemaReady] = useState(true);
  const [inviteCode, setInviteCode] = useState<string | null>(
    initialProfile.inviteCode ?? null
  );
  const [socialPrivacy, setSocialPrivacy] = useState<SocialPrivacySettings>(
    initialProfile.socialPrivacy ?? { ...DEFAULT_SOCIAL_PRIVACY }
  );
  const [friends, setFriends] = useState<FriendActivityItem[]>([]);
  const [receivedCheersToday, setReceivedCheersToday] = useState<
    FriendCheerReceived[]
  >([]);
  const [justJoinedFriend, setJustJoinedFriend] = useState(false);

  const loadFriendsFeed = useCallback(async () => {
    if (isGuest) {
      setFriendsLoading(false);
      return;
    }
    setFriendsLoading(true);
    try {
      const res = await fetch('/api/friends', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as FriendsFeedResponse;
      setInviteCode(data.inviteCode ?? null);
      if (data.privacy) setSocialPrivacy(data.privacy);
      setFriends(Array.isArray(data.friends) ? data.friends : []);
      setReceivedCheersToday(
        Array.isArray(data.receivedCheersToday) ? data.receivedCheersToday : []
      );
      setFriendsSchemaReady(data.schemaReady !== false);
    } catch {
      // 網路暫時異常時保持既有畫面不崩潰
    } finally {
      setFriendsLoading(false);
    }
  }, [isGuest]);

  const loadRaces = useCallback(async () => {
    if (isGuest) {
      setRacesLoading(false);
      return;
    }
    setRacesLoading(true);
    try {
      const res = await fetch('/api/races', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { races?: RaceEvent[] };
      setRaces(Array.isArray(data.races) ? data.races : []);
    } catch {
      // ignore transient network failure
    } finally {
      setRacesLoading(false);
    }
  }, [isGuest]);

  useEffect(() => {
    void loadFriendsFeed();
    void loadRaces();
  }, [loadFriendsFeed, loadRaces]);

  // 處理從邀請連結完成登入／接受邀請導回時的頁籤與歡迎提示
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const joinedParam = params.get('joined');
    if (
      tabParam === 'profile' ||
      tabParam === 'checkin' ||
      tabParam === 'workouts' ||
      tabParam === 'trends'
    ) {
      setActiveTab(tabParam);
    }
    if (joinedParam === '1') {
      setJustJoinedFriend(true);
      setOpenFriendsOnProfile(true);
      setActiveTab('profile');
    }
    if (tabParam || joinedParam) {
      window.history.replaceState({}, '', '/dashboard');
    }
  }, []);

  // 訪客模式於 client mount 後從 localStorage 載入體感與訓練紀錄
  useEffect(() => {
    if (!isGuest) return;
    setTodayCheckin(getGuestTodayCheckin());
    setRecentCheckins(loadGuestCheckins());
    setWorkouts(loadGuestWorkouts());
    const storedPlanned = loadGuestPlannedIntensity();
    if (storedPlanned) {
      setPlannedIntensity(storedPlanned);
    }
  }, [isGuest]);

  const persona = getPersonaConfig(profile.personaId);

  const liveDecision = useMemo(() => {
    return evaluateDailyDecision({
      profile,
      todayCheckin,
      recentWorkouts: workouts,
      plannedIntensity:
        profile.personaId === 'advanced_runner' ||
        profile.personaId === 'yoga_mindful'
          ? plannedIntensity
          : undefined,
    });
  }, [profile, todayCheckin, workouts, plannedIntensity]);

  const handlePlannedIntensityChange = (next: WorkoutIntensity) => {
    setPlannedIntensity(next);
    if (isGuest) {
      saveGuestPlannedIntensity(next);
    }
  };

  const handleCheckinSaved = (saved: DailyCheckin) => {
    setTodayCheckin(saved);
    setRecentCheckins((prev) => [
      saved,
      ...prev.filter((c) => c.checkinDate !== saved.checkinDate),
    ]);
    setActiveTab('dashboard');
  };

  const handleWorkoutAdded = (
    workout: WorkoutLog,
    updatedGuestList?: WorkoutLog[]
  ) => {
    if (updatedGuestList) {
      setWorkouts(updatedGuestList);
    } else {
      setWorkouts((prev) =>
        [workout, ...prev].sort((a, b) =>
          b.workoutDate.localeCompare(a.workoutDate)
        )
      );
    }
    setShowPostWorkoutShareBanner(true);
  };

  const handleWearableImported = (
    added: WorkoutLog[],
    fullGuestList?: WorkoutLog[]
  ) => {
    if (fullGuestList) {
      setWorkouts(fullGuestList);
      setShowPostWorkoutShareBanner(true);
      return;
    }
    if (added.length > 0) {
      setWorkouts((prev) =>
        [...added, ...prev].sort((a, b) =>
          b.workoutDate.localeCompare(a.workoutDate)
        )
      );
      setShowPostWorkoutShareBanner(true);
    }
  };

  const handleWorkoutDelete = async (id: string) => {
    if (isGuest) {
      setWorkouts(deleteGuestWorkout(id));
      return;
    }

    const prev = workouts;
    setWorkouts((list) => list.filter((w) => w.id !== id));
    try {
      const res = await fetch(`/api/workouts?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setWorkouts(prev);
      }
    } catch {
      setWorkouts(prev);
    }
  };

  // 「運動新手」達標一鍵升級為「健走族」或「超慢跑族」（完整保留歷史紀錄）
  const handleUpgradeStarter = async (
    target: 'brisk_walking' | 'slow_jogging'
  ) => {
    if (isGuest) {
      const updated = updateClientGuestProfile({
        personaId: target,
        onboardingCompleted: true,
        onboardingAnswers: {
          ...profile.onboardingAnswers,
          upgraded_from: 'wellness_starter',
          ...(target === 'brisk_walking'
            ? { walk_stage: 'regular_walker' }
            : { slow_jog_stage: 'regular_slow_jogger' }),
        },
      });
      setProfile(updated);
      router.refresh();
      return;
    }

    const res = await fetch('/api/profile/upgrade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetPersonaId: target }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '升級失敗，請稍後再試');
    }

    setProfile((prev) => ({
      ...prev,
      personaId: target,
      onboardingAnswers: data.onboardingAnswers ?? prev.onboardingAnswers,
    }));
    router.refresh();
  };

  // 進階跑者儲存排課條件與配速基準（存入 profiles.onboarding_answers，免資料庫遷移）
  const handleSaveSchedulePreferences = async (
    prefs: RunnerSchedulePreferences
  ) => {
    const serialized = serializeRunnerSchedulePreferences(prefs);

    if (isGuest) {
      const updated = updateClientGuestProfile({
        onboardingAnswers: {
          ...profile.onboardingAnswers,
          [SCHEDULE_PREFS_KEY]: serialized,
        },
      });
      setProfile(updated);
      return;
    }

    const res = await fetch('/api/profile/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferences: prefs }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '儲存排課條件失敗，請稍後再試');
    }

    setProfile((prev) => ({
      ...prev,
      onboardingAnswers: data.onboardingAnswers ?? {
        ...prev.onboardingAnswers,
        [SCHEDULE_PREFS_KEY]: serialized,
      },
    }));
  };

  const handleOpenAcademy = () => {
    setTrendsSubTab('academy');
    setActiveTab('trends');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleGoToProfileBio = () => {
    setOpenBioOnProfile(true);
    setActiveTab('profile');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenFriendsHub = () => {
    setOpenFriendsOnProfile(true);
    setActiveTab('profile');
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        const el = document.getElementById('friends-hub');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 60);
    }
  };

  const handleUpdateSocialPrivacy = async (next: SocialPrivacySettings) => {
    const prev = socialPrivacy;
    setSocialPrivacy(next);
    const res = await fetch('/api/friends/privacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ privacy: next }),
    });
    const data = await res.json();
    if (!res.ok) {
      setSocialPrivacy(prev);
      throw new Error(data.error || '儲存隱私設定失敗，請稍後再試');
    }
    if (data.privacy) {
      setSocialPrivacy(data.privacy as SocialPrivacySettings);
    }
  };

  const handleAcceptInviteCode = async (code: string) => {
    const res = await fetch('/api/friends/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteCode: code }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '無法使用此邀請碼');
    }
    await loadFriendsFeed();
    return {
      alreadyFriends: Boolean(data.alreadyFriends),
      fullName: String(data.fullName ?? '運動夥伴'),
    };
  };

  const handleToggleCheer = async (friendId: string) => {
    const prev = friends;
    setFriends((list) =>
      list.map((f) => {
        if (f.friendId !== friendId) return f;
        const nextCheered = !f.iCheeredToday;
        return {
          ...f,
          iCheeredToday: nextCheered,
          cheersTodayCount: Math.max(
            0,
            f.cheersTodayCount + (nextCheered ? 1 : -1)
          ),
        };
      })
    );

    try {
      const res = await fetch('/api/friends/cheer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ friendId }),
      });
      if (!res.ok) {
        setFriends(prev);
        return;
      }
      const data = (await res.json()) as {
        cheered?: boolean;
        cheerMessage?: { emoji: string; title: string; message: string };
      };
      return {
        cheered: Boolean(data.cheered),
        cheerMessage: data.cheerMessage,
      };
    } catch {
      setFriends(prev);
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    const prev = friends;
    setFriends((list) => list.filter((f) => f.friendId !== friendId));
    try {
      const res = await fetch(
        `/api/friends?friendId=${encodeURIComponent(friendId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        setFriends(prev);
      }
    } catch {
      setFriends(prev);
    }
  };

  const handleReorderFriends = async (nextFriends: FriendActivityItem[]) => {
    const prev = friends;
    setFriends(nextFriends);
    try {
      const res = await fetch('/api/friends', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          friendOrder: nextFriends.map((f) => f.friendId),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setFriends(prev);
        throw new Error(data.error || '儲存夥伴排序失敗');
      }
    } catch (err) {
      setFriends(prev);
      throw err;
    }
  };

  const handleOpenRaces = (subTab: 'upcoming' | 'completed') => {
    setRacesInitialSubTab(subTab);
    setWorkoutsSubTab('races');
    setActiveTab('workouts');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleRaceSaved = (saved: RaceEvent) => {
    setRaces((prev) => {
      const others = prev.filter((r) => r.id !== saved.id);
      return [saved, ...others];
    });
    // 若同步到進階跑者 AI 排課，重新刷新伺服器狀態讓排課條件保持最新
    if (saved.syncToAiPlan) {
      router.refresh();
    }
  };

  const handleRaceDeleted = async (raceId: string) => {
    const prev = races;
    setRaces((list) => list.filter((r) => r.id !== raceId));
    try {
      const res = await fetch(`/api/races?id=${encodeURIComponent(raceId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setRaces(prev);
      } else {
        router.refresh();
      }
    } catch {
      setRaces(prev);
    }
  };

  // 從運動夥伴近況牆一鍵「我也要跑」：複製該場公開賽事到自己的即將參賽清單
  const handleJoinFriendRace = async (friendRace: FriendUpcomingRace) => {
    const res = await fetch('/api/races', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'upcoming',
        name: friendRace.name,
        raceDate: friendRace.raceDate,
        startTime: friendRace.startTime ?? null,
        category: friendRace.category,
        distanceKm: friendRace.distanceKm ?? null,
        officialUrl: friendRace.officialUrl ?? null,
        venueName: friendRace.venueName ?? null,
        venueAddress: friendRace.venueAddress ?? null,
        parkingInfo: friendRace.parkingInfo ?? null,
        logisticsNotes: friendRace.logisticsNotes ?? null,
        syncToAiPlan: true,
        shareWithFriends: false,
      }),
    });
    const data = await res.json();
    if (res.ok && data.race) {
      handleRaceSaved(data.race as RaceEvent);
    }
  };

  const friendsSummarySlot = !isGuest ? (
    <div className="space-y-3">
      <RacesSummaryCard
        races={races}
        loading={racesLoading}
        onOpenRaces={handleOpenRaces}
      />
      <FriendsSummaryCard
        friends={friends}
        receivedCheersToday={receivedCheersToday}
        loading={friendsLoading}
        onOpenFriendsHub={handleOpenFriendsHub}
      />
    </div>
  ) : null;

  // 全族群選填：儲存個人身體與作息檔案（免資料庫遷移）
  const handleSavePersonalBio = async (bio: PersonalBioProfile) => {
    const serialized = serializePersonalBio(bio);

    if (isGuest) {
      const updated = updateClientGuestProfile({
        onboardingAnswers: {
          ...profile.onboardingAnswers,
          [PERSONAL_BIO_KEY]: serialized,
        },
      });
      setProfile(updated);
      return;
    }

    const res = await fetch('/api/profile/bio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bio }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '儲存個人檔案失敗，請稍後再試');
    }

    setProfile((prev) => ({
      ...prev,
      onboardingAnswers: data.onboardingAnswers ?? {
        ...prev.onboardingAnswers,
        [PERSONAL_BIO_KEY]: serialized,
      },
    }));
  };

  // 訓練學院：新增或移除 YouTube 跟練影片（存入 profiles.onboarding_answers，免資料庫遷移）
  const handleSaveAcademyVideos = async (videoPrefs: UserAcademyVideoPrefs) => {
    const serialized = serializeUserAcademyVideoPrefs(videoPrefs);

    if (isGuest) {
      const updated = updateClientGuestProfile({
        onboardingAnswers: {
          ...profile.onboardingAnswers,
          [ACADEMY_VIDEOS_KEY]: serialized,
        },
      });
      setProfile(updated);
      return;
    }

    const res = await fetch('/api/profile/videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoPrefs }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '儲存影片清單失敗，請稍後再試');
    }

    setProfile((prev) => ({
      ...prev,
      onboardingAnswers: data.onboardingAnswers ?? {
        ...prev.onboardingAnswers,
        [ACADEMY_VIDEOS_KEY]: serialized,
      },
    }));
  };

  // 訪客模式下提供一鍵切換三大族群預覽
  const handleQuickSwitchGuestPersona = (targetId: PersonaId) => {
    if (!isGuest || targetId === profile.personaId) return;
    const presetAnswers: Record<string, OnboardingAnswerValue> =
      targetId === 'advanced_runner'
        ? {
            current_weekly_km: 40,
            target_race: 'half_marathon',
            watch_platform: 'garmin',
            strava_ready: 'yes',
            pain_watch_areas: ['knee', 'achilles'],
          }
        : targetId === 'yoga_mindful'
        ? {
            weekly_days: '2',
            preferred_yoga_style: 'yoga_hatha',
            comfort_duration: 60,
            past_discomfort: ['wrist', 'lower_back', 'neck_shoulder'],
            primary_goal: 'release_tension',
          }
        : {
            runner_stage: 'pure_beginner',
            weekly_days: '3',
            comfort_duration: 25,
            past_discomfort: ['knee'],
            primary_goal: 'habit',
          };

    const updated = updateClientGuestProfile({
      personaId: targetId,
      onboardingCompleted: true,
      baselineWeeklyKm: targetId === 'advanced_runner' ? 40 : undefined,
      onboardingAnswers: presetAnswers,
    });
    setProfile(updated);
    if (targetId === 'advanced_runner') {
      setPlannedIntensity('tempo');
    } else if (targetId === 'yoga_mindful') {
      setPlannedIntensity('yoga_hatha');
    } else {
      setPlannedIntensity('run_walk');
    }
    router.refresh();
  };

  return (
    <MobileShell
      showNav
      activeTab={activeTab}
      onTabSelect={setActiveTab}
      headerTitle="最懂你的運動大師"
      headerSubtitle={`${persona.name} • ${persona.badge}`}
      isGuest={isGuest}
      showHeaderActions
    >
      {/* Guest Quick Persona Switcher Bar */}
      {isGuest && activeTab === 'dashboard' && (
        <div className="bg-amber-50/80 border-b border-amber-200/70 px-4 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-900">
            <ArrowRightLeft className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>預覽切換族群：</span>
          </div>
          <div className="flex items-center gap-1 flex-wrap justify-end">
            <button
              type="button"
              onClick={() => handleQuickSwitchGuestPersona('beginner_returner')}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                profile.personaId === 'beginner_returner'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              新手・回鍋
            </button>
            <button
              type="button"
              onClick={() => handleQuickSwitchGuestPersona('advanced_runner')}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                profile.personaId === 'advanced_runner'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              進階跑者
            </button>
            <button
              type="button"
              onClick={() => handleQuickSwitchGuestPersona('yoga_mindful')}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                profile.personaId === 'yoga_mindful'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              瑜珈・伸展
            </button>
          </div>
        </div>
      )}

      {activeTab === 'dashboard' &&
        (profile.personaId === 'beginner_returner' ? (
          <BeginnerDashboard
            profile={profile}
            todayCheckin={todayCheckin}
            recentWorkouts={workouts}
            decision={liveDecision}
            onGoToCheckin={() => setActiveTab('checkin')}
            onGoToWorkouts={() => {
              setWorkoutsSubTab('logs');
              setActiveTab('workouts');
            }}
            onOpenAcademy={handleOpenAcademy}
            onGoToProfileBio={handleGoToProfileBio}
            friendsSummarySlot={friendsSummarySlot}
          />
        ) : profile.personaId === 'yoga_mindful' ? (
          <YogaDashboard
            profile={profile}
            todayCheckin={todayCheckin}
            recentWorkouts={workouts}
            decision={liveDecision}
            plannedIntensity={plannedIntensity}
            onGoToCheckin={() => setActiveTab('checkin')}
            onGoToWorkouts={() => {
              setWorkoutsSubTab('logs');
              setActiveTab('workouts');
            }}
            onOpenAcademy={handleOpenAcademy}
            onGoToProfileBio={handleGoToProfileBio}
            friendsSummarySlot={friendsSummarySlot}
          />
        ) : profile.personaId === 'wellness_starter' ||
          profile.personaId === 'brisk_walking' ||
          profile.personaId === 'slow_jogging' ? (
          <WellnessDashboard
            profile={profile}
            todayCheckin={todayCheckin}
            recentWorkouts={workouts}
            decision={liveDecision}
            onGoToCheckin={() => setActiveTab('checkin')}
            onGoToWorkouts={() => {
              setWorkoutsSubTab('logs');
              setActiveTab('workouts');
            }}
            onUpgradeStarter={handleUpgradeStarter}
            onOpenAcademy={handleOpenAcademy}
            onGoToProfileBio={handleGoToProfileBio}
            friendsSummarySlot={friendsSummarySlot}
          />
        ) : (
          <AdvancedDashboard
            profile={profile}
            todayCheckin={todayCheckin}
            recentWorkouts={workouts}
            decision={liveDecision}
            plannedIntensity={plannedIntensity}
            onGoToCheckin={() => setActiveTab('checkin')}
            onGoToWorkouts={() => {
              setWorkoutsSubTab('logs');
              setWorkoutEntryMode('none');
              setActiveTab('workouts');
            }}
            onOpenStravaNotice={() => {
              setWorkoutsSubTab('logs');
              setWorkoutEntryMode('import');
              setActiveTab('workouts');
            }}
            onSaveSchedulePreferences={handleSaveSchedulePreferences}
            onOpenAcademy={handleOpenAcademy}
            onGoToProfileBio={handleGoToProfileBio}
            friendsSummarySlot={friendsSummarySlot}
          />
        ))}

      {activeTab === 'checkin' && (
        <DailyCheckinForm
          key={profile.personaId}
          profile={profile}
          isGuest={isGuest}
          existingCheckin={todayCheckin}
          recentWorkouts={workouts}
          plannedIntensity={plannedIntensity}
          onPlannedIntensityChange={handlePlannedIntensityChange}
          onSaved={handleCheckinSaved}
        />
      )}

      {activeTab === 'workouts' && (
        <div className="px-5 py-5 space-y-4">
          {/* 運動紀錄 / 賽事與百馬 / 瑜珈私密相簿 三分頁切換器（全族群皆可使用） */}
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1.5">
            <button
              type="button"
              onClick={() => setWorkoutsSubTab('logs')}
              className={`flex items-center justify-center gap-1 rounded-xl py-2.5 text-xs font-bold transition ${
                workoutsSubTab === 'logs'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>運動紀錄</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkoutsSubTab('races')}
              className={`flex items-center justify-center gap-1 rounded-xl py-2.5 text-xs font-bold transition ${
                workoutsSubTab === 'races'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>賽事百馬</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkoutsSubTab('yoga')}
              className={`flex items-center justify-center gap-1 rounded-xl py-2.5 text-xs font-bold transition ${
                workoutsSubTab === 'yoga'
                  ? 'bg-white text-rose-700 shadow-sm'
                  : 'text-slate-600 hover:text-rose-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span>瑜珈私密</span>
            </button>
          </div>

          {workoutsSubTab === 'yoga' ? (
            <YogaJournalPanel isGuest={isGuest} />
          ) : workoutsSubTab === 'races' ? (
            <RaceCenterPanel
              key={racesInitialSubTab}
              isGuest={isGuest}
              loading={racesLoading}
              races={races}
              initialSubTab={racesInitialSubTab}
              onRaceSaved={handleRaceSaved}
              onRaceDeleted={handleRaceDeleted}
            />
          ) : (
            <>
              {profile.personaId === 'advanced_runner' ? (
                <div className="space-y-2.5">
                  <div className="space-y-0.5 px-0.5">
                    <h2 className="text-lg font-bold tracking-tight text-slate-900">
                      紀錄跑步訓練
                    </h2>
                    <p className="text-xs text-slate-600">
                      以下兩種方式<strong>擇一紀錄即可</strong>，不需同時填寫：
                    </p>
                  </div>

                  {/* 選項 1：單行文字選項 — 穿戴裝置匯入 */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setWorkoutEntryMode((prev) =>
                          prev === 'import' ? 'none' : 'import'
                        )
                      }
                      className={`w-full flex items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3.5 text-left transition active:scale-[0.99] ${
                        workoutEntryMode === 'import'
                          ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-900'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 text-sm font-bold truncate">
                        <Watch className="w-5 h-5 text-orange-500 shrink-0" />
                        <span className="truncate">
                          穿戴裝置匯入（Garmin / COROS）
                        </span>
                      </span>
                      {workoutEntryMode === 'import' ? (
                        <ChevronDown className="w-5 h-5 text-indigo-600 shrink-0" />
                      ) : (
                        <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {workoutEntryMode === 'import' && (
                      <WearableHub
                        profile={profile}
                        isGuest={isGuest}
                        onWorkoutsImported={handleWearableImported}
                      />
                    )}
                  </div>

                  {/* 選項 2：單行文字選項 — 手動新增跑步訓練紀錄 */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setWorkoutEntryMode((prev) =>
                          prev === 'manual' ? 'none' : 'manual'
                        )
                      }
                      className={`w-full flex items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3.5 text-left transition active:scale-[0.99] ${
                        workoutEntryMode === 'manual'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-900'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 text-sm font-bold truncate">
                        <Edit3
                          className={`w-5 h-5 shrink-0 ${
                            workoutEntryMode === 'manual'
                              ? 'text-emerald-400'
                              : 'text-emerald-600'
                          }`}
                        />
                        <span className="truncate">手動新增跑步訓練紀錄</span>
                      </span>
                      {workoutEntryMode === 'manual' ? (
                        <ChevronDown className="w-5 h-5 text-white shrink-0" />
                      ) : (
                        <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {workoutEntryMode === 'manual' && (
                      <WorkoutLogForm
                        key={profile.personaId}
                        profile={profile}
                        isGuest={isGuest}
                        recentWorkouts={workouts}
                        onWorkoutAdded={handleWorkoutAdded}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <CollapsibleSection
                  title="新增今日運動紀錄"
                  subtitle="點擊展開填寫運動時間、輕鬆度與步數"
                  icon={<Edit3 className="w-4 h-4 text-emerald-600" />}
                  defaultOpen={false}
                >
                  <div className="pt-2">
                    <WorkoutLogForm
                      key={profile.personaId}
                      profile={profile}
                      isGuest={isGuest}
                      recentWorkouts={workouts}
                      onWorkoutAdded={handleWorkoutAdded}
                    />
                  </div>
                </CollapsibleSection>
              )}

              {/* 剛匯入或完成紀錄後的即時社群分享提示 */}
              {showPostWorkoutShareBanner && (
                <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-emerald-950">
                        🎉 運動數據已紀錄！要分享鼓勵親友動起來嗎？
                      </p>
                      <p className="text-xs text-emerald-900/90">
                        自動生成六維雷達統計圖卡＋寫好 Threads／臉書貼文，一鍵就能發出！
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPostWorkoutShareBanner(false);
                        setShareStudioMode('latest_workout');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-3 text-xs font-bold transition"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>單次完訓圖卡</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPostWorkoutShareBanner(false);
                        setShareStudioMode('weekly_radar');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white py-2.5 px-3 text-xs font-bold transition"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>本週雷達圖卡</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 常駐一鍵生成雷達統計圖卡入口 */}
              {workouts.length > 0 && !showPostWorkoutShareBanner && (
                <button
                  type="button"
                  onClick={() => setShareStudioMode('weekly_radar')}
                  className="w-full inline-flex items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-slate-900 to-emerald-900 hover:opacity-95 text-white px-4 py-3.5 text-left shadow-xs transition active:scale-[0.99]"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Sparkles className="w-5 h-5 text-emerald-300 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold truncate">
                        生成雷達統計圖卡（分享 Threads / 臉書）
                      </span>
                      <span className="block text-xs text-emerald-200/90 truncate">
                        自動繪圖＋撰寫鼓勵貼文，免切換免重打
                      </span>
                    </span>
                  </span>
                  <Share2 className="w-4 h-4 text-emerald-300 shrink-0" />
                </button>
              )}

              <WorkoutHistoryList
                personaId={profile.personaId}
                workouts={workouts}
                isGuest={isGuest}
                onDelete={handleWorkoutDelete}
                onWorkoutUpdated={(updated) => {
                  setWorkouts((prev) =>
                    prev.map((w) => (w.id === updated.id ? updated : w))
                  );
                }}
              />
            </>
          )}
        </div>
      )}

      {activeTab === 'trends' && (
        <div className="px-5 py-5 space-y-4">
          {/* 數據趨勢 / 訓練學院 雙分頁切換器（維持底欄 5 個分頁不擁擠） */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5">
            <button
              type="button"
              onClick={() => setTrendsSubTab('analytics')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                trendsSubTab === 'analytics'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>數據趨勢</span>
            </button>
            <button
              type="button"
              onClick={() => setTrendsSubTab('academy')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                trendsSubTab === 'academy'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>訓練學院</span>
            </button>
          </div>

          {trendsSubTab === 'analytics' ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    訓練負荷與傷痛趨勢
                  </h2>
                  <p className="text-xs text-slate-500">
                    整合近 4 週累積負荷、近 7 天局部痠痛熱度與 RPE 變化曲線
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShareStudioMode('weekly_radar')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 text-xs font-bold shrink-0 transition"
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>輸出雷達圖</span>
                </button>
              </div>
              <TrendsPanel
                profile={profile}
                checkins={recentCheckins}
                workouts={workouts}
              />
            </>
          ) : (
            <TrainingAcademyPanel
              profile={profile}
              onSaveAcademyVideos={handleSaveAcademyVideos}
            />
          )}
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="px-5 py-5 space-y-4">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500">目前帳號資訊</p>
            <p className="text-base font-bold text-slate-900">
              {profile.fullName ?? '使用者'}
            </p>
            <p className="text-xs text-slate-600">
              {profile.email ?? '未提供 Email'}
            </p>
            <div className="pt-1 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-slate-900 text-white px-2.5 py-0.5 text-xs font-semibold">
                {persona.name}
              </span>
              <span className="rounded-full bg-white border border-slate-200 text-slate-600 px-2.5 py-0.5 text-xs">
                開始日期：{profile.planStartDate}
              </span>
            </div>
          </div>

          {/* 運動夥伴近況牆 ＋ 邀請連結 ＋ 隱私與推播設定（可收合） */}
          <CollapsibleSection
            id="friends-hub"
            title="運動夥伴近況牆與推播設定"
            subtitle={
              receivedCheersToday.length > 0
                ? `👏 今天收到 ${receivedCheersToday.length} 位夥伴加油！點擊查看`
                : friends.length > 0
                ? `${friends.length} 位夥伴 • 查看近況、邀請連結、隱私與推播`
                : '邀請親友加入、調整隱私開關與推播通知'
            }
            icon={<Users className="w-4 h-4 text-emerald-600" />}
            badge={
              friends.length > 0 ? (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                  {friends.length} 位夥伴
                </span>
              ) : undefined
            }
            open={openFriendsOnProfile}
            onOpenChange={setOpenFriendsOnProfile}
            bodyClassName="px-2 pb-2 pt-2"
          >
            <FriendsHubPanel
              profile={profile}
              isGuest={isGuest}
              loading={friendsLoading}
              schemaReady={friendsSchemaReady}
              inviteCode={inviteCode}
              privacy={socialPrivacy}
              friends={friends}
              receivedCheersToday={receivedCheersToday}
              justJoined={justJoinedFriend}
              onRefresh={loadFriendsFeed}
              onUpdatePrivacy={handleUpdateSocialPrivacy}
              onAcceptInviteCode={handleAcceptInviteCode}
              onToggleCheer={handleToggleCheer}
              onRemoveFriend={handleRemoveFriend}
              onReorderFriends={handleReorderFriends}
              onJoinFriendRace={handleJoinFriendRace}
            />
          </CollapsibleSection>

          {/* 選填：個人身體與作息檔案（全族群共用，讓 AI 復盤與飲食更精準） */}
          <PersonalBioCard
            profile={profile}
            defaultOpen={openBioOnProfile}
            onSaveBio={handleSavePersonalBio}
          />

          {/* PWA Add to Home Screen Tip (Collapsible) */}
          <CollapsibleSection
            title="支援 PWA 安裝至手機主畫面"
            subtitle="像原生 App 一樣全螢幕開啟與接收推播"
            icon={<Smartphone className="w-4 h-4 text-emerald-600" />}
            defaultOpen={false}
          >
            <p className="text-xs leading-relaxed text-slate-700 pt-2">
              iPhone Safari 點選底部「分享」→「加入主畫面」；Android Chrome 點選右上選單「安裝應用程式」，即可像原生 App 一樣全螢幕開啟每日 10 秒回報並支援鎖定畫面推播。
            </p>
          </CollapsibleSection>

          {/* 中文白話「我的安全保護規則摘要」(Collapsible) */}
          <CollapsibleSection
            title="我的安全保護規則摘要"
            subtitle="查看系統為您把關的防受傷安全紅線"
            icon={<ShieldCheck className="w-4 h-4 text-emerald-600" />}
            badge={
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold shrink-0 ${
                  liveDecision.statusLevel === 'red'
                    ? 'bg-rose-100 text-rose-700'
                    : liveDecision.statusLevel === 'amber'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {liveDecision.statusLevel === 'red'
                  ? '休養保護中'
                  : liveDecision.statusLevel === 'amber'
                  ? '降階保護中'
                  : '安全綠燈'}
              </span>
            }
            defaultOpen={false}
          >
            <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed pt-2">
              {profile.personaId === 'advanced_runner' ? (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-1" />
                    <span>
                      <strong>週跑量安全上限</strong>：本週最多{' '}
                      <strong>{liveDecision.maxSafeWeeklyKm ?? 44} 公里</strong>
                      （依基準週跑量 +10% 計算，已累積 {liveDecision.weeklyDistanceKm} 公里）
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-1" />
                    <span>
                      <strong>傷痛優先於手錶</strong>：任一部位痠痛達 4 分以上，即使手錶 HRV 極佳也強制降階為輕鬆跑或休跑
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-1" />
                    <span>
                      <strong>生活壓力保護</strong>：壓力偏高且睡眠不足時，自動調降強度課表避免累積疲勞
                    </span>
                  </li>
                </>
              ) : profile.personaId === 'yoga_mindful' ? (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-rose-500 shrink-0 mt-1" />
                    <span>
                      <strong>每週溫和節奏</strong>：設定每週練習{' '}
                      <strong>{String(profile.onboardingAnswers.weekly_days ?? '2')} 天</strong>
                      ，不看里程與配速
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-rose-500 shrink-0 mt-1" />
                    <span>
                      <strong>手腕與下背保護</strong>：手腕、下背或肩頸不適達 4 分以上，自動避開撐體流瑜珈，切換為修復／陰瑜珈
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-rose-500 shrink-0 mt-1" />
                    <span>
                      <strong>身心壓力照顧</strong>：生活高壓且睡不好時，改為溫和伸展與深層呼吸助眠
                    </span>
                  </li>
                </>
              ) : profile.personaId === 'brisk_walking' ? (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0 mt-1" />
                    <span>
                      <strong>零騰空防過量</strong>：健走新手前 2 週單次上限 40 分鐘並避開硬走爬坡
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0 mt-1" />
                    <span>
                      <strong>膝蓋與足底優先</strong>：足底筋膜或膝蓋不適達 4 分以上，強制休養伸展
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0 mt-1" />
                    <span>
                      <strong>本週步數與天數</strong>：每週目標{' '}
                      <strong>{String(profile.onboardingAnswers.weekly_days ?? '4')} 天</strong>
                      {liveDecision.weeklySteps > 0
                        ? `（本週已紀錄 ${liveDecision.weeklySteps.toLocaleString()} 步）`
                        : ''}
                    </span>
                  </li>
                </>
              ) : profile.personaId === 'slow_jogging' ? (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-1" />
                    <span>
                      <strong>180 步頻與不喘紅線</strong>：若前次體感 RPE ≥ 7 分，自動降階回「超慢跑＋踏步交替」
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-1" />
                    <span>
                      <strong>前腳掌護足紅線</strong>：足底、阿基里斯腱或小腿達 4 分以上，強制護足休養
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-1" />
                    <span>
                      <strong>新手防看劇超時</strong>：前 2 週單次上限 30 分鐘，可拆成早晚各 15 分鐘
                    </span>
                  </li>
                </>
              ) : profile.personaId === 'wellness_starter' ? (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-1" />
                    <span>
                      <strong>新手溫和起步</strong>：前 2 週單次上限 20 分鐘，從超慢跑或健走無痛入門
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-1" />
                    <span>
                      <strong>升級門檻進度</strong>：已完成{' '}
                      <strong>
                        {liveDecision.starterUpgrade?.completedSessions ?? 0} / 6 次
                      </strong>
                      ，達標後即可一鍵升級「超慢跑族」或「健走族」
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-1" />
                    <span>
                      <strong>局部不適保護</strong>：任一部位痠痛達 4 分以上，系統直接安排休養伸展
                    </span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                    <span>
                      <strong>關節適應保護期</strong>：
                      {String(profile.onboardingAnswers.runner_stage ?? 'pure_beginner') ===
                      'pure_beginner'
                        ? '純新手前 2 週強制跑走交替，建立膝蓋與肌腱耐受度'
                        : '回鍋族前 4 週禁止間歇跑，預防舊傷復發'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                    <span>
                      <strong>每週完成目標</strong>：每週輕鬆運動{' '}
                      <strong>{String(profile.onboardingAnswers.weekly_days ?? '3')} 天</strong>
                      ，不需手錶、平安完成即滿分
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                    <span>
                      <strong>局部不適保護</strong>：任一部位痠痛達 4 分以上，自動改為安心休息或舒緩伸展
                    </span>
                  </li>
                </>
              )}
            </ul>
          </CollapsibleSection>

          <ManualUpdateCheckRow />

          <button
            type="button"
            disabled={openingProfileEdit}
            onClick={() => {
              setOpeningProfileEdit(true);
              router.push('/onboarding?edit=1');
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-70 text-white py-3.5 text-sm font-semibold transition"
          >
            {openingProfileEdit ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <SlidersHorizontal className="w-4 h-4" />
            )}
            <span>{openingProfileEdit ? '開啟設定中...' : '修改族群與個人設定'}</span>
          </button>
        </div>
      )}
      {shareStudioMode && (
        <SocialShareStudioModal
          profile={profile}
          recentWorkouts={workouts}
          recentCheckins={recentCheckins}
          decision={liveDecision}
          inviteCode={inviteCode}
          initialMode={shareStudioMode}
          isGuest={isGuest}
          onClose={() => setShareStudioMode(null)}
        />
      )}
    </MobileShell>
  );
}
