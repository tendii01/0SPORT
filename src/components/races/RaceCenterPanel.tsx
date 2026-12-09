'use client';

import React, { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  CalendarPlus,
  Car,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileBadge2,
  Flag,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  Medal,
  Navigation,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { RaceEditorModal } from '@/components/races/RaceEditorModal';
import { parseExternalAlbums } from '@/lib/races/albums';
import {
  buildGoogleCalendarUrl,
  buildRaceIcsContent,
  buildRaceShareMessage,
} from '@/lib/races/calendar';
import {
  buildGoogleMapsParkingUrl,
  buildGoogleMapsVenueUrl,
  computeRaceMilestoneStats,
  formatAverageRacePace,
  formatFinishTime,
  getDaysUntilRace,
  getRaceCategoryLabel,
  getRaceCategoryShortLabel,
} from '@/lib/races/races';
import { getTaipeiTodayDateString } from '@/lib/social/friends';
import type { RaceCategory, RaceEvent } from '@/types';

interface RaceCenterPanelProps {
  isGuest: boolean;
  loading: boolean;
  races: RaceEvent[];
  initialSubTab?: 'upcoming' | 'completed';
  onRaceSaved: (race: RaceEvent) => void;
  onRaceDeleted: (raceId: string) => Promise<void>;
}

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

function formatDateWithWeekday(dateStr: string): string {
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const wd = WEEKDAY_NAMES[dt.getUTCDay()] ?? '';
  return `${parts[0]}/${String(parts[1]).padStart(2, '0')}/${String(
    parts[2]
  ).padStart(2, '0')}（週${wd}）`;
}

export function RaceCenterPanel({
  isGuest,
  loading,
  races,
  initialSubTab = 'upcoming',
  onRaceSaved,
  onRaceDeleted,
}: RaceCenterPanelProps) {
  const [subTab, setSubTab] = useState<'upcoming' | 'completed'>(initialSubTab);
  const [categoryFilter, setCategoryFilter] = useState<RaceCategory | 'all'>(
    'all'
  );
  const [editorState, setEditorState] = useState<{
    mode: 'create_upcoming' | 'create_completed' | 'edit' | 'complete_existing';
    race?: RaceEvent | null;
  } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedBibNotice, setCopiedBibNotice] = useState<{
    raceId: string;
    bib: string;
    fromAlbum?: boolean;
  } | null>(null);
  const [justSavedUpcomingRace, setJustSavedUpcomingRace] =
    useState<RaceEvent | null>(null);
  const [sharedNoticeId, setSharedNoticeId] = useState<string | null>(null);
  const [togglingPartnerShareId, setTogglingPartnerShareId] = useState<
    string | null
  >(null);

  const handleShareRaceExternal = async (race: RaceEvent) => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://sports.wsm.com.tw';
    const shareText = buildRaceShareMessage(race, origin);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: race.name,
          text: shareText,
        });
        return;
      } catch {
        // 使用者取消系統分享或瀏覽器阻擋，靜默返回
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setSharedNoticeId(race.id);
    setTimeout(() => {
      setSharedNoticeId((curr) => (curr === race.id ? null : curr));
    }, 3500);
  };

  const handleToggleShareWithPartners = async (race: RaceEvent) => {
    if (togglingPartnerShareId) return;
    setTogglingPartnerShareId(race.id);
    const nextValue = !race.shareWithFriends;
    try {
      const res = await fetch('/api/races', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: race.id,
          status: race.status,
          name: race.name,
          raceDate: race.raceDate,
          startTime: race.startTime,
          category: race.category,
          distanceKm: race.distanceKm,
          officialUrl: race.officialUrl,
          venueName: race.venueName,
          venueAddress: race.venueAddress,
          parkingInfo: race.parkingInfo,
          logisticsNotes: race.logisticsNotes,
          syncToAiPlan: race.syncToAiPlan,
          finishTimeSeconds: race.finishTimeSeconds ?? null,
          bibNumber: race.bibNumber ?? null,
          rankNote: race.rankNote ?? null,
          reflectionNote: race.reflectionNote ?? null,
          certificatePath: race.certificatePath ?? null,
          photoPaths: race.photoPaths ?? [],
          externalAlbums:
            race.externalAlbums && race.externalAlbums.length > 0
              ? race.externalAlbums
              : parseExternalAlbums(race.externalAlbumUrl),
          shareWithFriends: nextValue,
        }),
      });
      const data = await res.json();
      if (res.ok && data.race) {
        onRaceSaved(data.race as RaceEvent);
        if (justSavedUpcomingRace?.id === race.id) {
          setJustSavedUpcomingRace(data.race as RaceEvent);
        }
      }
    } finally {
      setTogglingPartnerShareId(null);
    }
  };

  const handleDownloadIcs = (race: RaceEvent) => {
    const icsContent = buildRaceIcsContent(race);
    const blob = new Blob([icsContent], {
      type: 'text/calendar;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeTitle = race.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    link.href = url;
    link.download = `${race.raceDate}-${safeTitle || 'race'}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copyBibNumber = async (
    raceId: string,
    bib: string,
    fromAlbum = false
  ) => {
    const clean = bib.trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = clean;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedBibNotice({ raceId, bib: clean, fromAlbum });
    setTimeout(() => {
      setCopiedBibNotice((curr) =>
        curr && curr.raceId === raceId ? null : curr
      );
    }, 4000);
  };

  const todayStr = useMemo(() => getTaipeiTodayDateString(), []);

  const upcomingRaces = useMemo(
    () =>
      races
        .filter((r) => r.status === 'upcoming')
        .sort((a, b) => a.raceDate.localeCompare(b.raceDate)),
    [races]
  );

  const completedRaces = useMemo(
    () =>
      races
        .filter((r) => r.status === 'completed')
        .sort((a, b) => b.raceDate.localeCompare(a.raceDate)),
    [races]
  );

  const filteredCompletedRaces = useMemo(() => {
    if (categoryFilter === 'all') return completedRaces;
    if (categoryFilter === 'other') {
      return completedRaces.filter(
        (r) =>
          r.category !== 'full_marathon' &&
          r.category !== 'half_marathon' &&
          r.category !== 'ultra_marathon' &&
          r.category !== '10k'
      );
    }
    return completedRaces.filter((r) => r.category === categoryFilter);
  }, [completedRaces, categoryFilter]);

  const stats = useMemo(() => computeRaceMilestoneStats(races), [races]);

  const handleConfirmDelete = async (raceId: string) => {
    if (deletingId) return;
    setDeletingId(raceId);
    try {
      await onRaceDeleted(raceId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  if (isGuest) {
    return (
      <div className="rounded-3xl bg-amber-50 border border-amber-200 p-5 space-y-2 text-xs text-amber-900 leading-relaxed">
        <p className="text-sm font-bold">
          使用 Google 帳號登入即可啟用「賽事攻略與百馬紀錄牆」
        </p>
        <p>
          登入後可由 AI 智慧整理各大路跑官網簡章、一鍵導航起跑會場與停車場，並上傳成績證明與精彩照片累積你的百馬里程碑！
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sub-tabs: Upcoming Races vs Completed / 100-Marathon Wall */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setSubTab('upcoming')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
            subTab === 'upcoming'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Flag className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>即將參賽 ({upcomingRaces.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('completed')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
            subTab === 'completed'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
          <span>完賽百馬牆 ({completedRaces.length})</span>
        </button>
      </div>

      {/* ========================== TAB 1: UPCOMING RACES ========================== */}
      {subTab === 'upcoming' && (
        <div className="space-y-3.5">
          <button
            type="button"
            onClick={() => setEditorState({ mode: 'create_upcoming' })}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white py-3.5 px-4 text-sm font-bold shadow-sm transition"
          >
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>新增參賽賽事（支援 AI 整理官網簡章）</span>
          </button>

          {/* Post-Save Quick Add to Google / Phone Calendar Banner */}
          {justSavedUpcomingRace && (
            <div className="rounded-3xl bg-emerald-50 border-2 border-emerald-300 p-4 space-y-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-emerald-950">
                    ✅ 已儲存「{justSavedUpcomingRace.name}」！
                  </p>
                  <p className="text-xs text-emerald-900/90 leading-relaxed">
                    要順手把起跑時間、會場地址與停車資訊加入自己的行事曆嗎？
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setJustSavedUpcomingRace(null)}
                  className="rounded-full p-1 text-emerald-700 hover:bg-emerald-100 shrink-0"
                  aria-label="關閉行事曆提示"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={buildGoogleCalendarUrl(justSavedUpcomingRace)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-3 text-xs font-bold transition"
                >
                  <CalendarPlus className="w-4 h-4 shrink-0" />
                  <span>加入 Google 行事曆</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleDownloadIcs(justSavedUpcomingRace)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-emerald-100/70 border border-emerald-300 text-emerald-900 py-2.5 px-3 text-xs font-bold transition"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>下載 .ics（含提醒）</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleShareRaceExternal(justSavedUpcomingRace)
                  }
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white py-2.5 px-3 text-xs font-bold transition"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>分享給家人／朋友（LINE、訊息，含行事曆連結）</span>
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>讀取賽事清單中...</span>
            </div>
          ) : upcomingRaces.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2.5">
              <Flag className="w-8 h-8 text-indigo-500 mx-auto" />
              <h3 className="text-base font-bold text-slate-900">
                把報名的賽事都收進來吧！
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                不用賽前凌晨重翻官網找起跑點和停車場！貼上賽事網址或簡章，AI 會統一整理成清楚的賽事攻略卡，出發前一鍵 Google Maps 導航。
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {upcomingRaces.map((race) => {
                const daysLeft = getDaysUntilRace(race.raceDate, todayStr);
                const mapsVenueUrl = buildGoogleMapsVenueUrl(
                  race.venueName,
                  race.venueAddress
                );
                const mapsParkingUrl = buildGoogleMapsParkingUrl(
                  race.venueName,
                  race.venueAddress
                );
                const isConfirmingDel = confirmDeleteId === race.id;
                const isDeleting = deletingId === race.id;

                return (
                  <article
                    key={race.id}
                    className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3.5 shadow-xs"
                  >
                    {/* Top Row: Countdown + Category */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                          daysLeft === null
                            ? 'bg-slate-100 text-slate-700'
                            : daysLeft < 0
                            ? 'bg-amber-100 text-amber-900'
                            : daysLeft === 0
                            ? 'bg-rose-600 text-white'
                            : daysLeft <= 7
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          {daysLeft === null
                            ? race.raceDate
                            : daysLeft < 0
                            ? `賽事日已過 ${Math.abs(daysLeft)} 天`
                            : daysLeft === 0
                            ? '🔥 就是今天！加油完賽'
                            : `倒數 ${daysLeft} 天`}
                        </span>
                      </span>

                      <span className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-1 text-xs font-bold">
                        {getRaceCategoryShortLabel(race.category)}
                        {race.distanceKm ? ` • ${race.distanceKm}K` : ''}
                      </span>
                    </div>

                    {/* Title & Date/Start Time */}
                    <div className="space-y-1">
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {race.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {formatDateWithWeekday(race.raceDate)}
                        </span>
                        {race.startTime && (
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {race.startTime}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Standardized Info Blocks */}
                    <div className="space-y-2.5">
                      {(race.venueName || race.venueAddress) && (
                        <a
                          href={mapsVenueUrl ?? '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block rounded-2xl bg-slate-50 hover:bg-emerald-50/70 border border-slate-200/80 hover:border-emerald-300 p-3 space-y-1 transition"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                              <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>起跑與集合會場</span>
                            </p>
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
                              <span>Google Maps</span>
                              <ExternalLink className="w-3 h-3" />
                            </span>
                          </div>
                          {race.venueName && (
                            <p className="text-xs font-semibold text-slate-900">
                              {race.venueName}
                            </p>
                          )}
                          {race.venueAddress && (
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {race.venueAddress}
                            </p>
                          )}
                        </a>
                      )}

                      {race.parkingInfo && (
                        <div className="rounded-2xl bg-sky-50/70 border border-sky-100 p-3 space-y-1">
                          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-950">
                            <Car className="w-4 h-4 text-sky-600 shrink-0" />
                            <span>週邊停車與交通接駁</span>
                          </p>
                          <p className="text-xs text-sky-950/90 leading-relaxed whitespace-pre-line">
                            {race.parkingInfo}
                          </p>
                        </div>
                      )}

                      {race.logisticsNotes && (
                        <div className="rounded-2xl bg-amber-50/70 border border-amber-100 p-3 space-y-1">
                          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-950">
                            <Info className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>報到、寄物與賽前提醒</span>
                          </p>
                          <p className="text-xs text-amber-950/90 leading-relaxed whitespace-pre-line">
                            {race.logisticsNotes}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* 1-Tap Google Maps Navigation Buttons */}
                    {(mapsVenueUrl || mapsParkingUrl || race.officialUrl) && (
                      <div className="grid grid-cols-2 gap-2">
                        {mapsVenueUrl && (
                          <a
                            href={mapsVenueUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-3 text-xs font-bold transition"
                          >
                            <Navigation className="w-3.5 h-3.5 shrink-0" />
                            <span>導航起跑會場</span>
                          </a>
                        )}
                        {mapsParkingUrl && (
                          <a
                            href={mapsParkingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white py-2.5 px-3 text-xs font-bold transition"
                          >
                            <Car className="w-3.5 h-3.5 shrink-0" />
                            <span>找週邊停車場</span>
                          </a>
                        )}
                        {race.officialUrl && (
                          <a
                            href={race.officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${
                              mapsVenueUrl && mapsParkingUrl ? 'col-span-2' : ''
                            } inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 py-2 px-3 text-xs font-bold transition`}
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>開啟賽事官網簡章</span>
                          </a>
                        )}
                      </div>
                    )}

                    {/* 1-Tap Google Calendar, .ics, & Share with Family/Friends/Partners */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={buildGoogleCalendarUrl(race)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 py-2 px-3 text-xs font-bold transition"
                        >
                          <CalendarPlus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>加入 Google 行事曆</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDownloadIcs(race)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 py-2 px-3 text-xs font-bold transition"
                        >
                          <Download className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                          <span>手機行事曆 (.ics)</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleShareRaceExternal(race)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white py-2 px-3 text-xs font-bold transition"
                        >
                          <Share2 className="w-3.5 h-3.5 shrink-0" />
                          <span>分享給家人／朋友</span>
                        </button>
                        <button
                          type="button"
                          disabled={togglingPartnerShareId === race.id}
                          onClick={() =>
                            void handleToggleShareWithPartners(race)
                          }
                          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 px-3 text-xs font-bold transition ${
                            race.shareWithFriends
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {togglingPartnerShareId === race.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Users className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {race.shareWithFriends
                              ? '已同步夥伴牆 ✓'
                              : '同步到夥伴牆'}
                          </span>
                        </button>
                      </div>

                      {sharedNoticeId === race.id && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>
                            已複製完整賽事行程（含地圖與 Google 行事曆連結），直接貼到 LINE 即可分享！
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Action Footer: Convert to Completed + Edit + Delete */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          setEditorState({
                            mode: 'complete_existing',
                            race,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 px-3 py-2 text-xs font-bold transition"
                      >
                        <Trophy className="w-3.5 h-3.5 text-amber-700" />
                        <span>完賽打卡（轉紀錄）</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEditorState({ mode: 'edit', race })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>編輯</span>
                        </button>

                        {isConfirmingDel ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleConfirmDelete(race.id)}
                              className="rounded-lg bg-rose-600 text-white px-2.5 py-1.5 text-xs font-bold"
                            >
                              {isDeleting ? '刪除中' : '確認'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(race.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                            aria-label="刪除賽事"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================== TAB 2: COMPLETED / 100-MARATHON WALL ========================== */}
      {subTab === 'completed' && (
        <div className="space-y-4">
          {/* 100-Marathon Milestone Hero Card */}
          <div className="rounded-3xl bg-slate-900 text-white p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="text-base font-bold">我的完賽與百馬紀錄牆</h3>
              </div>
              <span className="rounded-full bg-amber-400/20 text-amber-200 px-2.5 py-0.5 text-xs font-bold">
                累積 {stats.totalDistanceKm} km
              </span>
            </div>

            {/* 4 Key Counters */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-2xl bg-white/10 py-2.5 px-1">
                <p className="text-xl font-extrabold text-amber-300">
                  {stats.totalCompleted}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">總場次</p>
              </div>
              <div className="rounded-2xl bg-white/10 py-2.5 px-1">
                <p className="text-xl font-extrabold text-white">
                  {stats.fullCount}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">全馬</p>
              </div>
              <div className="rounded-2xl bg-white/10 py-2.5 px-1">
                <p className="text-xl font-extrabold text-white">
                  {stats.halfCount}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">半馬</p>
              </div>
              <div className="rounded-2xl bg-white/10 py-2.5 px-1">
                <p className="text-xl font-extrabold text-white">
                  {stats.ultraCount + stats.otherCount}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">超馬／其他</p>
              </div>
            </div>

            {/* Milestone Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">
                  {stats.marathonMilestoneCount > 0
                    ? `百馬進度（全馬＋超馬）`
                    : `完賽里程碑進度`}
                </span>
                <span className="font-bold text-amber-300">
                  {stats.marathonMilestoneCount > 0
                    ? stats.marathonMilestoneCount
                    : stats.totalCompleted}{' '}
                  / {stats.nextMilestoneTarget} 場
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        stats.totalCompleted > 0 ? 4 : 0,
                        ((stats.marathonMilestoneCount > 0
                          ? stats.marathonMilestoneCount
                          : stats.totalCompleted) /
                          stats.nextMilestoneTarget) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* PB Badges */}
            {(stats.fullPbSeconds || stats.halfPbSeconds) && (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                {stats.fullPbSeconds && (
                  <div className="rounded-2xl bg-white/10 px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-300">全馬 PB</span>
                    <span className="font-bold text-emerald-300">
                      {formatFinishTime(stats.fullPbSeconds)}
                    </span>
                  </div>
                )}
                {stats.halfPbSeconds && (
                  <div className="rounded-2xl bg-white/10 px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-300">半馬 PB</span>
                    <span className="font-bold text-emerald-300">
                      {formatFinishTime(stats.halfPbSeconds)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Add Past Completed Race Button */}
          <button
            type="button"
            onClick={() => setEditorState({ mode: 'create_completed' })}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 py-3.5 px-4 text-sm font-bold shadow-sm transition"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>新增完賽紀錄（上傳成績證明與精彩照片）</span>
          </button>

          {/* Category Filter Chips */}
          {completedRaces.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'full_marathon', label: '全馬' },
                  { id: 'half_marathon', label: '半馬' },
                  { id: 'ultra_marathon', label: '超馬' },
                  { id: '10k', label: '10K' },
                  { id: 'other', label: '其他' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setCategoryFilter(chip.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold shrink-0 transition ${
                    categoryFilter === chip.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          {/* Completed Race Cards */}
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>讀取完賽紀錄中...</span>
            </div>
          ) : filteredCompletedRaces.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2">
              <Medal className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-sm font-bold text-slate-900">
                {completedRaces.length === 0
                  ? '開始累積你的第一筆賽事榮耀！'
                  : '這個組別目前還沒有完賽紀錄'}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                把以前跑過的馬拉松、半馬、健走賽事與成績證明收錄進來，下次朋友問起「跑了幾馬」，打開手機一秒回答！
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredCompletedRaces.map((race) => {
                const pace = formatAverageRacePace(
                  race.finishTimeSeconds,
                  race.distanceKm
                );
                const isConfirmingDel = confirmDeleteId === race.id;
                const isDeleting = deletingId === race.id;
                const hasMedia =
                  Boolean(race.certificateUrl) ||
                  (race.photoUrls && race.photoUrls.length > 0);
                const mapsVenueUrl = buildGoogleMapsVenueUrl(
                  race.venueName,
                  race.venueAddress
                );
                const albums =
                  race.externalAlbums && race.externalAlbums.length > 0
                    ? race.externalAlbums
                    : parseExternalAlbums(race.externalAlbumUrl);
                const bibCopied = copiedBibNotice?.raceId === race.id;

                return (
                  <article
                    key={race.id}
                    className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-xs font-bold">
                            {getRaceCategoryLabel(race.category)}
                          </span>
                          <span className="text-xs text-slate-500">
                            {formatDateWithWeekday(race.raceDate)}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-slate-900 leading-snug pt-0.5">
                          {race.name}
                        </h4>
                      </div>

                      {race.finishTimeSeconds && (
                        <div className="rounded-2xl bg-slate-900 text-white px-3 py-2 text-right shrink-0">
                          <p className="text-xs text-amber-300 font-semibold">
                            完賽成績
                          </p>
                          <p className="text-sm font-extrabold font-mono">
                            {formatFinishTime(race.finishTimeSeconds)}
                          </p>
                          {pace && (
                            <p className="text-xs text-slate-300">{pace}</p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Meta Pills */}
                    {(race.bibNumber ||
                      race.rankNote ||
                      race.venueName ||
                      race.venueAddress) && (
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {race.bibNumber && (
                          <button
                            type="button"
                            onClick={() =>
                              void copyBibNumber(race.id, race.bibNumber!, false)
                            }
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 px-2.5 py-1 font-semibold transition active:scale-[0.98]"
                            title="點擊一鍵複製號碼布編號"
                          >
                            <span>號碼布：{race.bibNumber}</span>
                            {bibCopied ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-500" />
                            )}
                          </button>
                        )}
                        {race.rankNote && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-1 font-semibold">
                            <Award className="w-3.5 h-3.5" />
                            <span>{race.rankNote}</span>
                          </span>
                        )}
                        {mapsVenueUrl && (
                          <a
                            href={mapsVenueUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 px-2.5 py-1 font-semibold transition"
                          >
                            <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="truncate max-w-[200px]">
                              {race.venueName || race.venueAddress}
                            </span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        )}
                      </div>
                    )}

                    {/* Reflection */}
                    {race.reflectionNote && (
                      <p className="rounded-2xl bg-slate-50 border border-slate-100 p-3 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {race.reflectionNote}
                      </p>
                    )}

                    {/* Certificate & Photos Grid */}
                    {hasMedia && (
                      <div className="space-y-2">
                        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                          <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                          <span>成績證明與精彩回憶（點圖放大）</span>
                        </p>
                        <div className="grid grid-cols-4 gap-2">
                          {race.certificateUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: race.certificateUrl!,
                                  caption: `${race.name} — 成績證明`,
                                })
                              }
                              className="relative aspect-square rounded-xl overflow-hidden border-2 border-amber-300 bg-amber-50 group"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={race.certificateUrl}
                                alt={`${race.name} 成績證明`}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute bottom-0 inset-x-0 bg-amber-600/90 text-white text-[11px] font-bold py-0.5 text-center flex items-center justify-center gap-0.5">
                                <FileBadge2 className="w-3 h-3" />
                                證明
                              </span>
                            </button>
                          )}

                          {(race.photoUrls ?? []).map((photo, idx) => (
                            <button
                              key={photo.path}
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: photo.signedUrl,
                                  caption: `${race.name} — 精彩照片 ${idx + 1}`,
                                })
                              }
                              className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={photo.signedUrl}
                                alt={`${race.name} 照片 ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Multiple External Photo Albums + Auto-Copy Bib Number */}
                    {albums.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                            <ExternalLink className="w-3.5 h-3.5 text-indigo-600" />
                            <span>外部完整相簿（{albums.length} 組）</span>
                          </p>
                          {race.bibNumber && (
                            <span className="text-xs text-slate-500">
                              點開會自動複製號碼布
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2">
                          {albums.map((album, idx) => (
                            <a
                              key={`${album.url}-${idx}`}
                              href={album.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                if (race.bibNumber) {
                                  void copyBibNumber(
                                    race.id,
                                    race.bibNumber,
                                    true
                                  );
                                }
                              }}
                              className="w-full flex items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/50 hover:bg-indigo-50 px-3 py-2.5 text-xs font-bold text-indigo-950 transition"
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <ExternalLink className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                <span className="truncate">{album.label}</span>
                              </span>
                              <span className="text-xs font-semibold text-indigo-700 shrink-0">
                                {race.bibNumber ? '複製號碼並開啟 ↗' : '開啟相簿 ↗'}
                              </span>
                            </a>
                          ))}
                        </div>

                        {bibCopied && copiedBibNotice?.bib && (
                          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>
                              已複製號碼布「{copiedBibNotice.bib}」！
                              {copiedBibNotice.fromAlbum
                                ? '進入相簿搜尋欄直接貼上即可找照片。'
                                : ''}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Copy toast when clicked bib badge directly on a race without external albums */}
                    {albums.length === 0 && bibCopied && copiedBibNotice?.bib && (
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>已複製號碼布「{copiedBibNotice.bib}」！</span>
                      </div>
                    )}

                    {/* Footer: Share to Partners Toggle + Edit + 2-Step Delete */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        disabled={togglingPartnerShareId === race.id}
                        onClick={() => void handleToggleShareWithPartners(race)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                          race.shareWithFriends
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {togglingPartnerShareId === race.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Users className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {race.shareWithFriends
                            ? '已開放夥伴查看 ✓'
                            : '開放夥伴看此場'}
                        </span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditorState({ mode: 'edit', race })}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>編輯／補傳照片</span>
                        </button>

                        {isConfirmingDel ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleConfirmDelete(race.id)}
                              className="rounded-lg bg-rose-600 text-white px-2.5 py-1.5 text-xs font-bold"
                            >
                              {isDeleting ? '刪除中' : '確認刪除'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(race.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                            aria-label="刪除完賽紀錄"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Editor Modal */}
      {editorState && (
        <RaceEditorModal
          mode={editorState.mode}
          initialRace={editorState.race}
          onClose={() => setEditorState(null)}
          onSaved={(saved) => {
            onRaceSaved(saved);
            setSubTab(saved.status);
            if (saved.status === 'upcoming') {
              setJustSavedUpcomingRace(saved);
            } else {
              setJustSavedUpcomingRace(null);
            }
            setEditorState(null);
          }}
        />
      )}

      {/* Full-Screen Photo Lightbox */}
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
    </div>
  );
}
