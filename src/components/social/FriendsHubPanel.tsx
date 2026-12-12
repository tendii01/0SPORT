'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpToLine,
  Award,
  CalendarPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileBadge2,
  Flag,
  HandMetal,
  HeartHandshake,
  Loader2,
  Lock,
  MapPin,
  Medal,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getPersonaConfig } from '@/config/personas';
import { PushNotificationCard } from '@/components/social/PushNotificationCard';
import { buildGoogleCalendarUrl } from '@/lib/races/calendar';
import {
  buildGoogleMapsVenueUrl,
  formatAverageRacePace,
  formatFinishTime,
  getDaysUntilRace,
  getRaceCategoryLabel,
  getRaceCategoryShortLabel,
} from '@/lib/races/races';
import { getIntensityLabel } from '@/lib/rules-engine/red-lines';
import {
  buildInviteShareText,
  buildInviteUrl,
  getStatusLightMeta,
  getTaipeiTodayDateString,
} from '@/lib/social/friends';
import type {
  FriendActivityItem,
  FriendCheerReceived,
  FriendSharedCompletedRace,
  FriendUpcomingRace,
  SocialPrivacySettings,
  UserProfile,
} from '@/types';

interface FriendsHubPanelProps {
  profile: UserProfile;
  isGuest: boolean;
  loading: boolean;
  schemaReady: boolean;
  inviteCode: string | null;
  privacy: SocialPrivacySettings;
  friends: FriendActivityItem[];
  receivedCheersToday: FriendCheerReceived[];
  justJoined?: boolean;
  onRefresh: () => Promise<void>;
  onUpdatePrivacy: (next: SocialPrivacySettings) => Promise<void>;
  onAcceptInviteCode: (code: string) => Promise<{
    alreadyFriends: boolean;
    fullName: string;
  }>;
  onToggleCheer: (friendId: string) => Promise<{
    cheered: boolean;
    cheerMessage?: { emoji: string; title: string; message: string };
  } | void>;
  onRemoveFriend: (friendId: string) => Promise<void>;
  onReorderFriends?: (nextFriends: FriendActivityItem[]) => Promise<void>;
  onJoinFriendRace?: (race: FriendUpcomingRace) => Promise<void>;
}

const PRIVACY_ITEMS: Array<{
  key: keyof SocialPrivacySettings;
  title: string;
  description: string;
}> = [
  {
    key: 'shareWorkouts',
    title: '公開本週運動近況',
    description: '顯示本週運動次數、總時間（或里程）與最近一次運動項目。',
  },
  {
    key: 'shareStatusLight',
    title: '公開今日身體狀態燈號',
    description:
      '僅顯示紅／黃／綠燈摘要，讓夥伴知道你今天適合加油還是該休養（絕不公開痠痛部位與筆記）。',
  },
  {
    key: 'shareRaceStats',
    title: '公開累積完賽次數統計',
    description: '顯示全馬、半馬與總完賽場次（例如百馬累積進度）。',
  },
  {
    key: 'shareRaceMedia',
    title: '允許夥伴點看我勾選公開的完賽紀錄與照片',
    description:
      '預設關閉；開啟後，夥伴可展開查看您在各場完賽紀錄中手動勾選「開放夥伴看此場」的成績、心得與照片。',
  },
];

function formatShortDate(dateStr: string): string {
  const parts = dateStr.slice(0, 10).split('-');
  if (parts.length !== 3) return dateStr;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function FriendsHubPanel({
  profile,
  isGuest,
  loading,
  schemaReady,
  inviteCode,
  privacy,
  friends,
  receivedCheersToday,
  justJoined = false,
  onRefresh,
  onUpdatePrivacy,
  onAcceptInviteCode,
  onToggleCheer,
  onRemoveFriend,
  onReorderFriends,
  onJoinFriendRace,
}: FriendsHubPanelProps) {
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showManualInput, setShowManualInput] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinFeedback, setJoinFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [savingPrivacyKey, setSavingPrivacyKey] = useState<
    keyof SocialPrivacySettings | null
  >(null);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);
  const [cheeringId, setCheeringId] = useState<string | null>(null);
  const [sortingFriends, setSortingFriends] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const [sentCheerBanner, setSentCheerBanner] = useState<{
    friendName: string;
    emoji: string;
    message: string;
  } | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [joiningRaceId, setJoiningRaceId] = useState<string | null>(null);
  const [joinedRaceIds, setJoinedRaceIds] = useState<string[]>([]);
  const [expandedRacesByFriend, setExpandedRacesByFriend] = useState<
    Record<string, boolean>
  >({});
  const [loadingRacesByFriend, setLoadingRacesByFriend] = useState<
    Record<string, boolean>
  >({});
  const [sharedRacesByFriend, setSharedRacesByFriend] = useState<
    Record<string, FriendSharedCompletedRace[]>
  >({});
  const [sharedRacesErrorByFriend, setSharedRacesErrorByFriend] = useState<
    Record<string, string | null>
  >({});
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    caption: string;
  } | null>(null);

  const todayStr = useMemo(() => getTaipeiTodayDateString(), []);

  const handleToggleFriendCompletedRaces = async (friendId: string) => {
    const currentlyOpen = Boolean(expandedRacesByFriend[friendId]);
    if (currentlyOpen) {
      setExpandedRacesByFriend((prev) => ({ ...prev, [friendId]: false }));
      return;
    }

    setExpandedRacesByFriend((prev) => ({ ...prev, [friendId]: true }));
    if (sharedRacesByFriend[friendId]) return;

    setLoadingRacesByFriend((prev) => ({ ...prev, [friendId]: true }));
    setSharedRacesErrorByFriend((prev) => ({ ...prev, [friendId]: null }));
    try {
      const res = await fetch(
        `/api/friends/races?friendId=${encodeURIComponent(friendId)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        allowed?: boolean;
        races?: FriendSharedCompletedRace[];
        error?: string;
      };
      if (!res.ok) {
        setSharedRacesErrorByFriend((prev) => ({
          ...prev,
          [friendId]: data.error || '暫時無法讀取夥伴公開賽事',
        }));
        return;
      }
      setSharedRacesByFriend((prev) => ({
        ...prev,
        [friendId]: Array.isArray(data.races) ? data.races : [],
      }));
    } catch {
      setSharedRacesErrorByFriend((prev) => ({
        ...prev,
        [friendId]: '網路連線異常，請稍後再試',
      }));
    } finally {
      setLoadingRacesByFriend((prev) => ({ ...prev, [friendId]: false }));
    }
  };

  const handleJoinFriendRaceClick = async (race: FriendUpcomingRace) => {
    if (!onJoinFriendRace || joiningRaceId || joinedRaceIds.includes(race.id)) {
      return;
    }
    setJoiningRaceId(race.id);
    try {
      await onJoinFriendRace(race);
      setJoinedRaceIds((prev) => [...prev, race.id]);
    } finally {
      setJoiningRaceId(null);
    }
  };

  const inviteUrl = useMemo(() => {
    if (!inviteCode) return '';
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://sports.wsm.com.tw';
    return buildInviteUrl(origin, inviteCode);
  }, [inviteCode]);

  const handleCopy = async (text: string, type: 'link' | 'code') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard API fallback
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    }
  };

  const handleNativeShare = async () => {
    if (!inviteUrl) return;
    const shareText = buildInviteShareText(profile.fullName, inviteUrl);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '一起加入「最懂你的運動大師」',
          text: shareText,
          url: inviteUrl,
        });
        return;
      } catch {
        // 使用者取消系統分享或瀏覽器拒絕時，不顯示錯誤
        return;
      }
    }

    await handleCopy(shareText, 'link');
  };

  const handleManualJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || joining) return;
    setJoining(true);
    setJoinFeedback(null);
    try {
      const res = await onAcceptInviteCode(codeInput);
      setJoinFeedback({
        type: 'ok',
        text: res.alreadyFriends
          ? `你和 ${res.fullName} 已經是運動夥伴囉！`
          : `已成功和 ${res.fullName} 成為運動夥伴！`,
      });
      setCodeInput('');
    } catch (err) {
      setJoinFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '無法加入，請檢查邀請碼',
      });
    } finally {
      setJoining(false);
    }
  };

  const handleTogglePrivacy = async (key: keyof SocialPrivacySettings) => {
    if (savingPrivacyKey) return;
    setSavingPrivacyKey(key);
    setPrivacyNotice(null);
    const next: SocialPrivacySettings = {
      ...privacy,
      [key]: !privacy[key],
    };
    try {
      await onUpdatePrivacy(next);
      setPrivacyNotice('已即時更新夥伴分享隱私設定');
      setTimeout(() => setPrivacyNotice(null), 2000);
    } catch (err) {
      setPrivacyNotice(
        err instanceof Error ? err.message : '儲存隱私設定失敗，請稍後再試'
      );
    } finally {
      setSavingPrivacyKey(null);
    }
  };

  const handleApplyFriendOrder = async (
    nextList: FriendActivityItem[],
    toastMsg: string
  ) => {
    if (!onReorderFriends || savingOrder) return;
    setSavingOrder(true);
    setOrderNotice(null);
    try {
      await onReorderFriends(nextList);
      setOrderNotice(toastMsg);
    } catch (err) {
      setOrderNotice(
        err instanceof Error ? err.message : '儲存排序失敗，請稍後再試'
      );
    } finally {
      setSavingOrder(false);
    }
  };

  const handleMoveFriend = (index: number, direction: 'top' | 'up' | 'down') => {
    if (index < 0 || index >= friends.length) return;
    const next = [...friends];
    const [target] = next.splice(index, 1);
    if (direction === 'top') {
      next.unshift(target);
    } else if (direction === 'up' && index > 0) {
      next.splice(index - 1, 0, target);
    } else if (direction === 'down' && index < friends.length - 1) {
      next.splice(index + 1, 0, target);
    } else {
      return;
    }
    void handleApplyFriendOrder(
      next,
      direction === 'top'
        ? `已將「${target.fullName}」置頂並儲存排序`
        : '已更新夥伴順序並自動儲存'
    );
  };

  const handleCheerClick = async (friendId: string) => {
    if (cheeringId) return;
    setCheeringId(friendId);
    try {
      const result = await onToggleCheer(friendId);
      if (result && result.cheered && result.cheerMessage) {
        const targetFriend = friends.find((f) => f.friendId === friendId);
        setSentCheerBanner({
          friendName: targetFriend?.fullName || '夥伴',
          emoji: result.cheerMessage.emoji,
          message: result.cheerMessage.message,
        });
      }
    } finally {
      setCheeringId(null);
    }
  };

  const handleRemoveConfirm = async (friendId: string) => {
    if (removingId) return;
    setRemovingId(friendId);
    try {
      await onRemoveFriend(friendId);
      setConfirmRemoveId(null);
    } finally {
      setRemovingId(null);
    }
  };

  const handleRefreshClick = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const sharedCount = Object.values(privacy).filter(Boolean).length;

  return (
    <section
      id="friends-hub"
      className="rounded-3xl bg-white border border-slate-200 p-4 space-y-4 shadow-sm"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-600 shrink-0" />
            <h3 className="text-base font-bold text-slate-900">
              運動夥伴近況牆
            </h3>
            {friends.length > 0 && (
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-bold text-emerald-700">
                {friends.length} 位夥伴
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            全族群皆可互加好友——健走、超慢跑、跑步或瑜珈夥伴都能一起互相加油！
          </p>
        </div>

        {!isGuest && schemaReady && (
          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={refreshing || loading}
            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-2 text-slate-600 transition shrink-0"
            title="重新整理夥伴近況"
            aria-label="重新整理夥伴近況"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing || loading ? 'animate-spin' : ''}`}
            />
          </button>
        )}
      </div>

      {/* Just Joined Celebration */}
      {justJoined && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-2.5 text-xs font-semibold text-emerald-900">
          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>歡迎加入運動夥伴圈！你可以隨時在下方調整想公開的分享項目。</span>
        </div>
      )}

      {/* Guest Mode Notice */}
      {isGuest ? (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 leading-relaxed space-y-1.5">
          <p className="font-bold">訪客預覽模式暫不支援雲端好友連線</p>
          <p>
            使用 Google 帳號登入後，即可產生專屬邀請連結傳給親友或同學，在夥伴近況牆互相打氣！
          </p>
        </div>
      ) : !schemaReady && !loading ? (
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 leading-relaxed space-y-1">
          <p className="font-bold text-slate-900">夥伴近況牆準備中</p>
          <p>
            系統資料表完成更新後，即可產生您的專屬邀請碼並開始邀請朋友加入。
          </p>
        </div>
      ) : (
        <>
          {/* Today's Received Cheers */}
          {receivedCheersToday.length > 0 && (
            <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                <span className="text-base leading-none">
                  {receivedCheersToday[0].emoji || '👏'}
                </span>
                <span>
                  今天收到 {receivedCheersToday.length} 位夥伴的每日專屬加油！
                </span>
              </div>
              <div className="space-y-2">
                {receivedCheersToday.map((c) => (
                  <div
                    key={c.senderId}
                    className="rounded-xl bg-white/95 border border-amber-200/80 px-3 py-2 space-y-1"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                      <span>{c.emoji || '👏'}</span>
                      <span>{c.senderName}</span>
                    </div>
                    {c.message && (
                      <p className="text-xs text-amber-900 leading-relaxed">
                        「{c.message}」
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {sentCheerBanner && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-900">
                <span>
                  {sentCheerBanner.emoji} 已送給 {sentCheerBanner.friendName} 今日專屬加油！
                </span>
                <button
                  type="button"
                  onClick={() => setSentCheerBanner(null)}
                  className="text-emerald-700 hover:text-emerald-900 text-xs font-semibold"
                >
                  關閉
                </button>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                「{sentCheerBanner.message}」
              </p>
            </div>
          )}

          {/* Invite Link & Code Box */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-sm font-bold text-slate-900">
                  邀請朋友或同學加入
                </span>
              </div>
              {inviteCode && (
                <button
                  type="button"
                  onClick={() => handleCopy(inviteCode, 'code')}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 hover:border-slate-300 px-2.5 py-1 text-xs font-mono font-bold text-slate-800 transition"
                  title="點擊複製邀請碼"
                >
                  <span>{inviteCode}</span>
                  {copiedType === 'code' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              )}
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              把專屬連結傳到 LINE 給家人、朋友或同學，對方用 Google 帳號登入就會自動和你成為運動夥伴。
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!inviteUrl}
                onClick={handleNativeShare}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-2.5 px-3 text-xs font-bold transition active:scale-[0.99]"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>分享邀請連結</span>
              </button>
              <button
                type="button"
                disabled={!inviteUrl}
                onClick={() => handleCopy(inviteUrl, 'link')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-50 text-slate-800 py-2.5 px-3 text-xs font-bold transition active:scale-[0.99]"
              >
                {copiedType === 'link' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-emerald-700">已複製連結</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>複製邀請連結</span>
                  </>
                )}
              </button>
            </div>

            {/* Manual Invite Code Entry Toggle */}
            <div className="pt-1 border-t border-slate-200/80">
              <button
                type="button"
                onClick={() => setShowManualInput((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 py-1"
              >
                <span>已有朋友的邀請碼或連結？點此手動輸入</span>
                {showManualInput ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {showManualInput && (
                <form onSubmit={handleManualJoin} className="mt-2 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="輸入 8 碼邀請碼或貼上邀請連結"
                      className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={joining || !codeInput.trim()}
                      className="rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-3.5 py-2 text-xs font-bold shrink-0 transition"
                    >
                      {joining ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        '加入'
                      )}
                    </button>
                  </div>
                  {joinFeedback && (
                    <p
                      className={`text-xs font-semibold ${
                        joinFeedback.type === 'ok'
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }`}
                    >
                      {joinFeedback.text}
                    </p>
                  )}
                </form>
              )}
            </div>
          </div>

          {/* Collapsible Granular Privacy Settings */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPrivacy((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left hover:bg-slate-50 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-sm font-bold text-slate-900 truncate">
                  我的分享隱私開關
                </span>
                <span className="rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 text-xs font-semibold shrink-0">
                  已開 {sharedCount}/4 項
                </span>
              </div>
              {showPrivacy ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {showPrivacy && (
              <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-100 space-y-3">
                <div className="rounded-xl bg-slate-50 p-2.5 flex items-start gap-2 text-xs text-slate-600">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    你可以隨時自由決定公開哪些項目；詳細痠痛部位、私人體感筆記、身高體重與 HRV 永遠保密不對外顯示。
                  </span>
                </div>

                <div className="space-y-2.5">
                  {PRIVACY_ITEMS.map((item) => {
                    const checked = privacy[item.key];
                    const busy = savingPrivacyKey === item.key;
                    return (
                      <div
                        key={item.key}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3"
                      >
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-slate-900">
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          disabled={savingPrivacyKey !== null}
                          onClick={() => handleTogglePrivacy(item.key)}
                          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none ${
                            checked ? 'bg-emerald-600' : 'bg-slate-300'
                          } ${busy ? 'opacity-60' : ''}`}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                              checked ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {privacyNotice && (
                  <p className="text-xs font-semibold text-emerald-700 text-center">
                    {privacyNotice}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Optional Phone Push Notification Switch (User Can Opt-Out Anytime) */}
          <PushNotificationCard />

          {/* Friends Activity Feed */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">夥伴近期動態</h4>
              <div className="flex items-center gap-2">
                {friends.length > 1 && onReorderFriends ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSortingFriends((prev) => !prev);
                      setOrderNotice(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold border transition ${
                      sortingFriends
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>{sortingFriends ? '完成排序' : '調整排序'}</span>
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">
                    每日可互相擊掌加油 1 次
                  </span>
                )}
              </div>
            </div>

            {sortingFriends && friends.length > 1 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-700">
                    點卡片上方「置頂／↑／↓」自由排名：
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingOrder}
                      onClick={() => {
                        const oldestFirst = [...friends].sort((a, b) =>
                          (a.connectedAt || '').localeCompare(b.connectedAt || '')
                        );
                        void handleApplyFriendOrder(
                          oldestFirst,
                          '已改為「最先加入在前」並儲存'
                        );
                      }}
                      className="rounded-lg bg-white border border-slate-300 hover:bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700 disabled:opacity-60"
                    >
                      最先加入在前
                    </button>
                    <button
                      type="button"
                      disabled={savingOrder}
                      onClick={() => {
                        const newestFirst = [...friends].sort((a, b) =>
                          (b.connectedAt || '').localeCompare(a.connectedAt || '')
                        );
                        void handleApplyFriendOrder(
                          newestFirst,
                          '已改為「最新加入在前」並儲存'
                        );
                      }}
                      className="rounded-lg bg-white border border-slate-300 hover:bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700 disabled:opacity-60"
                    >
                      最新加入在前
                    </button>
                  </div>
                </div>
                {orderNotice && (
                  <p className="text-xs font-semibold text-emerald-700">
                    {orderNotice}
                  </p>
                )}
              </div>
            )}

            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>載入夥伴近況中...</span>
              </div>
            ) : friends.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center space-y-2">
                <HeartHandshake className="w-7 h-7 text-emerald-500 mx-auto" />
                <p className="text-sm font-bold text-slate-800">
                  還沒有運動夥伴，快邀請第一位朋友吧！
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  不管是家人、跑友還是同學，點上方「分享邀請連結」傳給對方，一起養成無痛運動習慣。
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {friends.map((friend, friendIdx) => {
                  const fPersona = getPersonaConfig(friend.personaId);
                  const statusMeta = friend.privacy.shareStatusLight
                    ? getStatusLightMeta(friend.statusLight)
                    : null;
                  const isCheering = cheeringId === friend.friendId;
                  const isConfirmingRemove = confirmRemoveId === friend.friendId;
                  const isRemoving = removingId === friend.friendId;
                  const showsAnything =
                    friend.privacy.shareWorkouts ||
                    friend.privacy.shareStatusLight ||
                    (friend.privacy.shareRaceStats &&
                      (friend.raceStats?.totalCompleted ?? 0) > 0) ||
                    (friend.upcomingRaces && friend.upcomingRaces.length > 0);

                  return (
                    <div
                      key={friend.friendId}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3"
                    >
                      {/* Reorder Bar (shown when sortingFriends is active) */}
                      {sortingFriends && friends.length > 1 && (
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                          <span className="inline-flex items-center rounded-full bg-slate-900 text-white px-2.5 py-0.5 text-xs font-bold">
                            第 {friendIdx + 1} 位
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={savingOrder || friendIdx === 0}
                              onClick={() => handleMoveFriend(friendIdx, 'top')}
                              className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 px-2 py-1 text-xs font-bold text-slate-800"
                              title="移到最上方"
                            >
                              <ArrowUpToLine className="w-3.5 h-3.5" />
                              <span>置頂</span>
                            </button>
                            <button
                              type="button"
                              disabled={savingOrder || friendIdx === 0}
                              onClick={() => handleMoveFriend(friendIdx, 'up')}
                              className="inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 p-1.5 text-slate-800"
                              aria-label="往上移一位"
                              title="往上移一位"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                savingOrder || friendIdx === friends.length - 1
                              }
                              onClick={() => handleMoveFriend(friendIdx, 'down')}
                              className="inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 p-1.5 text-slate-800"
                              aria-label="往下移一位"
                              title="往下移一位"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Top Row: Avatar + Name + Persona + Cheer Button */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {friend.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={friend.avatarUrl}
                              alt={friend.fullName}
                              className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-full bg-slate-900 text-white text-sm font-bold flex items-center justify-center shrink-0">
                              {friend.fullName.slice(0, 1)}
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {friend.fullName}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-xs font-semibold">
                                {fPersona.shortName}
                              </span>
                              {statusMeta && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                                >
                                  <span
                                    className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`}
                                  />
                                  <span>{statusMeta.label}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Cheer Button */}
                        <button
                          type="button"
                          disabled={isCheering}
                          onClick={() => handleCheerClick(friend.friendId)}
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold border transition shrink-0 active:scale-[0.97] ${
                            friend.iCheeredToday
                              ? 'bg-amber-100 border-amber-300 text-amber-900'
                              : 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50 text-slate-700'
                          }`}
                        >
                          {isCheering ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <span>👏</span>
                          )}
                          <span>{friend.iCheeredToday ? '已加油' : '加油'}</span>
                          {friend.cheersTodayCount > 0 && (
                            <span className="ml-0.5 text-xs opacity-80">
                              {friend.cheersTodayCount}
                            </span>
                          )}
                        </button>
                      </div>

                      {/* Shared Weekly Workouts */}
                      {friend.privacy.shareWorkouts && (
                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                            <span className="font-semibold text-slate-600">
                              本週運動累積
                            </span>
                            <span className="font-bold text-slate-900">
                              {friend.weeklySessions ?? 0} 次 •{' '}
                              {friend.weeklyMinutes ?? 0} 分鐘
                              {(friend.weeklyDistanceKm ?? 0) > 0
                                ? ` • ${friend.weeklyDistanceKm} km`
                                : ''}
                            </span>
                          </div>

                          {friend.latestWorkout ? (
                            <p className="text-xs text-slate-600">
                              最近一次：{formatShortDate(friend.latestWorkout.workoutDate)}{' '}
                              <strong>
                                {getIntensityLabel(
                                  friend.latestWorkout.intensity,
                                  true
                                )}
                              </strong>{' '}
                              {friend.latestWorkout.durationMinutes} 分鐘
                              {friend.latestWorkout.distanceKm
                                ? `（${friend.latestWorkout.distanceKm} km）`
                                : friend.latestWorkout.steps
                                ? `（${friend.latestWorkout.steps.toLocaleString()} 步）`
                                : ''}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-500">
                              最近還沒有運動紀錄，幫他點個加油鼓勵出發吧！
                            </p>
                          )}

                          {friend.recentSharedWorkoutPhotos &&
                            friend.recentSharedWorkoutPhotos.length > 0 && (
                              <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                                <p className="inline-flex items-center gap-1 text-xs font-bold text-slate-700">
                                  <Camera className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>
                                    分享的運動日常照片（
                                    {friend.recentSharedWorkoutPhotos.length} 張）
                                  </span>
                                </p>
                                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                                  {friend.recentSharedWorkoutPhotos.map(
                                    (photo, idx) => (
                                      <button
                                        key={`${photo.path}-${idx}`}
                                        type="button"
                                        onClick={() =>
                                          setLightboxImage({
                                            url: photo.signedUrl,
                                            caption: `${friend.fullName}・${formatShortDate(
                                              photo.workoutDate
                                            )} ${getIntensityLabel(
                                              photo.intensity,
                                              true
                                            )}`,
                                          })
                                        }
                                        className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={photo.signedUrl}
                                          alt={`${friend.fullName} 運動照片 ${idx + 1}`}
                                          className="w-full h-full object-cover"
                                        />
                                      </button>
                                    )
                                  )}
                                </div>
                              </div>
                            )}
                        </div>
                      )}

                      {/* Shared Race Stats + Expandable Shared Completed Races & Photos */}
                      {((friend.privacy.shareRaceStats &&
                        friend.raceStats &&
                        friend.raceStats.totalCompleted > 0) ||
                        (friend.privacy.shareRaceMedia &&
                          (friend.sharedCompletedCount ?? 0) > 0)) && (
                        <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold text-indigo-900">
                              <Medal className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>完賽紀錄累積</span>
                            </span>
                            {friend.raceStats &&
                              friend.raceStats.totalCompleted > 0 && (
                                <span className="font-bold text-indigo-800">
                                  共 {friend.raceStats.totalCompleted} 場
                                  {friend.raceStats.fullCount > 0
                                    ? `（全馬 ${friend.raceStats.fullCount}）`
                                    : friend.raceStats.halfCount > 0
                                    ? `（半馬 ${friend.raceStats.halfCount}）`
                                    : ''}
                                </span>
                              )}
                          </div>

                          {friend.privacy.shareRaceMedia &&
                            (friend.sharedCompletedCount ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleFriendCompletedRaces(
                                    friend.friendId
                                  )
                                }
                                className="w-full inline-flex items-center justify-between gap-2 rounded-lg bg-white hover:bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-900 transition"
                              >
                                <span>
                                  查看公開賽事與照片（
                                  {friend.sharedCompletedCount} 場）
                                </span>
                                {expandedRacesByFriend[friend.friendId] ? (
                                  <ChevronUp className="w-4 h-4 text-indigo-600 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-indigo-600 shrink-0" />
                                )}
                              </button>
                            )}

                          {expandedRacesByFriend[friend.friendId] && (
                            <div className="space-y-2.5 pt-1">
                              {loadingRacesByFriend[friend.friendId] ? (
                                <div className="flex items-center justify-center gap-1.5 py-3 text-indigo-700">
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>讀取公開賽事與照片中...</span>
                                </div>
                              ) : sharedRacesErrorByFriend[friend.friendId] ? (
                                <p className="text-rose-600 font-semibold">
                                  {sharedRacesErrorByFriend[friend.friendId]}
                                </p>
                              ) : (sharedRacesByFriend[friend.friendId] ?? [])
                                  .length === 0 ? (
                                <p className="text-slate-600">
                                  夥伴目前沒有勾選公開的完賽場次。
                                </p>
                              ) : (
                                (sharedRacesByFriend[friend.friendId] ?? []).map(
                                  (sr) => {
                                    const srPace = formatAverageRacePace(
                                      sr.finishTimeSeconds,
                                      sr.distanceKm
                                    );
                                    const srVenueMap = buildGoogleMapsVenueUrl(
                                      sr.venueName,
                                      sr.venueAddress
                                    );
                                    const hasSrPhotos =
                                      Boolean(sr.certificateUrl) ||
                                      sr.photoUrls.length > 0;

                                    return (
                                      <div
                                        key={sr.id}
                                        className="rounded-xl bg-white border border-indigo-200/70 p-3 space-y-2"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0 space-y-0.5">
                                            <p className="font-bold text-slate-900 leading-snug">
                                              {sr.name}
                                            </p>
                                            <p className="text-xs text-slate-500">
                                              {sr.raceDate} •{' '}
                                              {getRaceCategoryLabel(sr.category)}
                                            </p>
                                          </div>
                                          {sr.finishTimeSeconds && (
                                            <div className="rounded-lg bg-slate-900 text-white px-2.5 py-1 text-right shrink-0">
                                              <p className="font-mono font-bold text-xs text-amber-300">
                                                {formatFinishTime(
                                                  sr.finishTimeSeconds
                                                )}
                                              </p>
                                              {srPace && (
                                                <p className="text-[11px] text-slate-300">
                                                  {srPace}
                                                </p>
                                              )}
                                            </div>
                                          )}
                                        </div>

                                        {(sr.rankNote || srVenueMap) && (
                                          <div className="flex flex-wrap gap-1.5">
                                            {sr.rankNote && (
                                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 font-semibold">
                                                <Award className="w-3 h-3" />
                                                <span>{sr.rankNote}</span>
                                              </span>
                                            )}
                                            {srVenueMap && (
                                              <a
                                                href={srVenueMap}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-700 px-2 py-0.5 font-semibold"
                                              >
                                                <MapPin className="w-3 h-3 text-emerald-600" />
                                                <span className="truncate max-w-[160px]">
                                                  {sr.venueName ||
                                                    sr.venueAddress}
                                                </span>
                                              </a>
                                            )}
                                          </div>
                                        )}

                                        {sr.reflectionNote && (
                                          <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                                            {sr.reflectionNote}
                                          </p>
                                        )}

                                        {hasSrPhotos && (
                                          <div className="grid grid-cols-4 gap-1.5">
                                            {sr.certificateUrl && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setLightboxImage({
                                                    url: sr.certificateUrl!,
                                                    caption: `${friend.fullName} • ${sr.name}（成績證明）`,
                                                  })
                                                }
                                                className="relative aspect-square rounded-lg overflow-hidden border-2 border-amber-300 bg-amber-50"
                                              >
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                  src={sr.certificateUrl}
                                                  alt="成績證明"
                                                  className="w-full h-full object-cover"
                                                />
                                                <span className="absolute bottom-0 inset-x-0 bg-amber-600/90 text-white text-[10px] font-bold py-0.5 flex items-center justify-center gap-0.5">
                                                  <FileBadge2 className="w-2.5 h-2.5" />
                                                  證明
                                                </span>
                                              </button>
                                            )}
                                            {sr.photoUrls.map((p, idx) => (
                                              <button
                                                key={p.path}
                                                type="button"
                                                onClick={() =>
                                                  setLightboxImage({
                                                    url: p.signedUrl,
                                                    caption: `${friend.fullName} • ${sr.name}（照片 ${idx + 1}）`,
                                                  })
                                                }
                                                className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
                                              >
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                  src={p.signedUrl}
                                                  alt={`照片 ${idx + 1}`}
                                                  className="w-full h-full object-cover"
                                                />
                                              </button>
                                            ))}
                                          </div>
                                        )}

                                        {sr.externalAlbums.length > 0 && (
                                          <div className="flex flex-wrap gap-1.5">
                                            {sr.externalAlbums.map(
                                              (alb, idx) => (
                                                <a
                                                  key={`${alb.url}-${idx}`}
                                                  href={alb.url}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1 text-xs font-bold text-indigo-800"
                                                >
                                                  <ExternalLink className="w-3 h-3" />
                                                  <span>{alb.label}</span>
                                                </a>
                                              )
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  }
                                )
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Shared Upcoming Races (with 1-tap Google Calendar, Maps, and Join!) */}
                      {friend.upcomingRaces && friend.upcomingRaces.length > 0 && (
                        <div className="space-y-2">
                          {friend.upcomingRaces.map((uRace) => {
                            const daysLeft = getDaysUntilRace(
                              uRace.raceDate,
                              todayStr
                            );
                            const venueMap = buildGoogleMapsVenueUrl(
                              uRace.venueName,
                              uRace.venueAddress
                            );
                            const alreadyJoined = joinedRaceIds.includes(
                              uRace.id
                            );
                            const isJoiningThis = joiningRaceId === uRace.id;

                            return (
                              <div
                                key={uRace.id}
                                className="rounded-xl bg-amber-50/75 border border-amber-200/80 p-3 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 space-y-0.5">
                                    <p className="inline-flex items-center gap-1 text-xs font-bold text-amber-950">
                                      <Flag className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                      <span className="truncate">
                                        即將參賽：{uRace.name}
                                      </span>
                                    </p>
                                    <p className="text-xs text-amber-900/90">
                                      {uRace.raceDate}
                                      {uRace.startTime
                                        ? ` ${uRace.startTime}`
                                        : ''}{' '}
                                      • {getRaceCategoryShortLabel(uRace.category)}
                                      {uRace.distanceKm
                                        ? ` ${uRace.distanceKm}K`
                                        : ''}
                                    </p>
                                    {(uRace.venueName || uRace.venueAddress) && (
                                      <p className="text-xs text-slate-600 truncate">
                                        📍 {uRace.venueName || uRace.venueAddress}
                                      </p>
                                    )}
                                  </div>
                                  {daysLeft !== null && daysLeft >= 0 && (
                                    <span className="rounded-full bg-amber-600 text-white px-2 py-0.5 text-xs font-bold shrink-0">
                                      {daysLeft === 0
                                        ? '今天'
                                        : `倒數 ${daysLeft} 天`}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap gap-1.5">
                                  <a
                                    href={buildGoogleCalendarUrl(uRace)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg bg-white hover:bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 text-xs font-bold text-indigo-800 transition"
                                  >
                                    <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                                    <span>加 Google 行事曆</span>
                                  </a>

                                  {venueMap && (
                                    <a
                                      href={venueMap}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-xs font-bold text-emerald-800 transition"
                                    >
                                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                                      <span>會場地圖</span>
                                    </a>
                                  )}

                                  {onJoinFriendRace && (
                                    <button
                                      type="button"
                                      disabled={isJoiningThis || alreadyJoined}
                                      onClick={() =>
                                        void handleJoinFriendRaceClick(uRace)
                                      }
                                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                                        alreadyJoined
                                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                                      }`}
                                    >
                                      {isJoiningThis ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : alreadyJoined ? (
                                        <Check className="w-3.5 h-3.5" />
                                      ) : (
                                        <Plus className="w-3.5 h-3.5" />
                                      )}
                                      <span>
                                        {alreadyJoined
                                          ? '已加入我的賽事'
                                          : '我也要跑'}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Low-profile privacy note */}
                      {!showsAnything && (
                        <div className="rounded-xl bg-slate-50 px-3 py-2 flex items-center gap-2 text-xs text-slate-500">
                          <HandMetal className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            夥伴目前選擇不公開運動細節，仍可每日互送加油打氣！
                          </span>
                        </div>
                      )}

                      {/* Footer: Remove Friend 2-Step */}
                      <div className="flex items-center justify-end pt-0.5">
                        {isConfirmingRemove ? (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-500">
                              確定解除夥伴關係？
                            </span>
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => handleRemoveConfirm(friend.friendId)}
                              className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-xs font-bold transition"
                            >
                              {isRemoving ? '處理中...' : '確認解除'}
                            </button>
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => setConfirmRemoveId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(friend.friendId)}
                            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600 transition"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                            <span>解除夥伴</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Full-Screen Photo Lightbox for Shared Friend Race Photos */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 rounded-full bg-white/15 hover:bg-white/25 text-white p-2.5"
            aria-label="關閉預覽"
          >
            <X className="w-5 h-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxImage.url}
            alt={lightboxImage.caption}
            className="max-w-full max-h-[82dvh] rounded-2xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
          <p className="mt-3 text-sm font-semibold text-white text-center">
            {lightboxImage.caption}
          </p>
        </div>
      )}
    </section>
  );
}
