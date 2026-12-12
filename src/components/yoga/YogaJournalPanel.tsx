'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Edit3,
  ExternalLink,
  Film,
  Loader2,
  Lock,
  MapPin,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatFileSize } from '@/lib/races/image-compress';
import {
  computeYogaJournalStats,
  getYogaStyleLabel,
  getYogaTimeSlotLabel,
} from '@/lib/yoga/journal';
import {
  buildOwnDriveViewUrl,
  deleteFileFromOwnDrive,
  fetchOwnDriveBlobUrl,
  hasActiveOwnDriveToken,
  requestOwnDriveAccessToken,
} from '@/lib/yoga/own-drive';
import { YogaJournalEditorModal } from '@/components/yoga/YogaJournalEditorModal';
import type { YogaJournalEntry, YogaPrivateMediaItem } from '@/types';

interface YogaJournalPanelProps {
  isGuest?: boolean;
}

export function YogaJournalPanel({ isGuest = false }: YogaJournalPanelProps) {
  const [entries, setEntries] = useState<YogaJournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveNotice, setDriveNotice] = useState<string | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<YogaJournalEntry | null>(
    null
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // 本機記憶體暫存的私密影音 Blob URL（driveFileId -> blobUrl）
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [loadingMediaIds, setLoadingMediaIds] = useState<Record<string, boolean>>(
    {}
  );
  const [mediaErrors, setMediaErrors] = useState<Record<string, string>>({});

  // 燈箱預覽（照片或影片）
  const [activeLightbox, setActiveLightbox] = useState<{
    item: YogaPrivateMediaItem;
    blobUrl: string;
    entryTitle: string;
  } | null>(null);

  const loadEntries = useCallback(async () => {
    if (isGuest) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/yoga-journal', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        entries?: YogaJournalEntry[];
        schemaReady?: boolean;
        googleClientId?: string | null;
        userEmail?: string | null;
      };
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setSchemaReady(data.schemaReady !== false);
      setGoogleClientId(data.googleClientId ?? null);
      setUserEmail(data.userEmail ?? null);
      setDriveConnected(hasActiveOwnDriveToken());
    } finally {
      setLoading(false);
    }
  }, [isGuest]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const stats = useMemo(() => computeYogaJournalStats(entries), [entries]);

  const handleConnectOwnDrive = async () => {
    if (!googleClientId || connectingDrive) return;
    setConnectingDrive(true);
    setDriveNotice(null);
    try {
      await requestOwnDriveAccessToken({
        clientId: googleClientId,
        loginHint: userEmail ?? undefined,
      });
      setDriveConnected(true);
      setDriveNotice(
        '✅ 已連結您的個人 Google 雲端硬碟！現在可以上傳或瀏覽您的私密瑜珈照片與影片。'
      );
    } catch (err) {
      setDriveNotice(
        err instanceof Error ? err.message : '無法連結您的 Google 雲端硬碟'
      );
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleLoadAndOpenMedia = async (
    item: YogaPrivateMediaItem,
    entryTitle: string
  ) => {
    const existingUrl = blobUrls[item.driveFileId];
    if (existingUrl) {
      setActiveLightbox({ item, blobUrl: existingUrl, entryTitle });
      return;
    }
    if (!googleClientId) {
      setMediaErrors((prev) => ({
        ...prev,
        [item.driveFileId]: '尚未設定 Google 用戶端編號',
      }));
      return;
    }

    setLoadingMediaIds((prev) => ({ ...prev, [item.driveFileId]: true }));
    setMediaErrors((prev) => {
      const next = { ...prev };
      delete next[item.driveFileId];
      return next;
    });

    try {
      const url = await fetchOwnDriveBlobUrl({
        driveFileId: item.driveFileId,
        clientId: googleClientId,
        loginHint: userEmail ?? undefined,
      });
      setDriveConnected(true);
      setBlobUrls((prev) => ({ ...prev, [item.driveFileId]: url }));
      setActiveLightbox({ item, blobUrl: url, entryTitle });
    } catch (err) {
      setMediaErrors((prev) => ({
        ...prev,
        [item.driveFileId]:
          err instanceof Error ? err.message : '無法讀取您的雲端檔案',
      }));
    } finally {
      setLoadingMediaIds((prev) => ({ ...prev, [item.driveFileId]: false }));
    }
  };

  // 當展開某筆日記且已連結自己的 Google Drive 時，自動預載該筆的照片縮圖
  const handleToggleExpand = (entry: YogaJournalEntry) => {
    const nextId = expandedId === entry.id ? null : entry.id;
    setExpandedId(nextId);

    if (nextId && googleClientId && hasActiveOwnDriveToken()) {
      const photosToLoad = entry.mediaItems.filter(
        (m) => m.kind === 'photo' && !blobUrls[m.driveFileId]
      );
      for (const photo of photosToLoad) {
        void fetchOwnDriveBlobUrl({
          driveFileId: photo.driveFileId,
          clientId: googleClientId,
          loginHint: userEmail ?? undefined,
          interactive: false,
        })
          .then((url) => {
            setBlobUrls((prev) => ({ ...prev, [photo.driveFileId]: url }));
          })
          .catch(() => {});
      }
    }
  };

  const handleSavedEntry = (saved: YogaJournalEntry) => {
    setEntries((prev) => {
      const others = prev.filter((e) => e.id !== saved.id);
      return [saved, ...others].sort((a, b) =>
        b.practiceDate.localeCompare(a.practiceDate)
      );
    });
    setEditorOpen(false);
    setEditingEntry(null);
    setExpandedId(saved.id);
  };

  const handleDeleteEntry = async (entry: YogaJournalEntry) => {
    if (deletingId) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `確定要刪除「${entry.title}」這筆私密瑜珈日記嗎？${
          entry.mediaItems.length > 0 && driveConnected
            ? '（已連結雲端時將同步清理對應的照片與影片）'
            : ''
        }`
      )
    ) {
      return;
    }

    setDeletingId(entry.id);
    try {
      const res = await fetch(
        `/api/yoga-journal?id=${encodeURIComponent(entry.id)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) return;

      if (entry.mediaItems.length > 0 && hasActiveOwnDriveToken()) {
        await Promise.allSettled(
          entry.mediaItems.map((m) => deleteFileFromOwnDrive(m.driveFileId))
        );
      }

      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
      if (expandedId === entry.id) setExpandedId(null);
    } finally {
      setDeletingId(null);
    }
  };

  if (isGuest) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-5 text-center space-y-2">
        <Lock className="w-7 h-7 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-slate-900">
          瑜珈／伸展私密影音日記
        </p>
        <p className="text-xs text-slate-600 leading-relaxed">
          請使用您的 Google 帳號登入，即可將私密練習照片與影片直接存進您本人的 Google 雲端硬碟（完全不公開、僅本人可見）。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. 隱私保護宣言 & 個人 Google Drive 連線狀態 */}
      <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-purple-50/60 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-xs font-bold">
              <Lock className="w-3.5 h-3.5" />
              <span>100% 本人私密・直存自己的雲端硬碟</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              每筆練習可存 <strong>最多 10 張照片 ＋ 10 部影片</strong>。所有影音都直接存入<strong>您自己的 Google 雲端硬碟</strong>，絕不經站長空間、絕不對夥伴公開。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={connectingDrive || !googleClientId}
            onClick={() => void handleConnectOwnDrive()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              driveConnected
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            } disabled:opacity-60`}
          >
            {connectingDrive ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Cloud className="w-3.5 h-3.5" />
            )}
            <span>
              {driveConnected
                ? '已連結我的 Google 雲端硬碟'
                : '連結我的 Google 雲端硬碟'}
            </span>
          </button>

          <button
            type="button"
            disabled={!schemaReady}
            onClick={() => {
              setEditingEntry(null);
              setEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>新增私密練習日記</span>
          </button>
        </div>

        {!driveConnected && (
          <p className="text-xs text-slate-500 leading-relaxed">
            小提示：首次連結時若出現 Google 安全提醒，點選「進階 → 繼續前往」即可授權本 App 建立您專屬的「運動大師-瑜珈私密相簿」資料夾。
          </p>
        )}

        {driveNotice && (
          <p className="text-xs font-semibold text-rose-800 bg-white/80 rounded-xl border border-rose-200 px-3 py-2">
            {driveNotice}
          </p>
        )}
      </div>

      {!schemaReady && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 leading-relaxed">
          瑜珈私密日記資料表尚未建立，請先在 Supabase SQL Editor 執行最新升級腳本（<code className="font-mono">migration_v8_yoga_journal.sql</code>）後重新整理即可啟用。
        </div>
      )}

      {/* 2. 瑜珈練習里程碑卡片 */}
      <div className="rounded-3xl bg-gradient-to-br from-rose-600 via-rose-700 to-purple-800 text-white p-4 shadow-md space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-200" />
            <h3 className="text-sm font-bold">我的瑜珈私密里程碑</h3>
          </div>
          {stats.topStyle && (
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-rose-50">
              最常練：{getYogaStyleLabel(stats.topStyle)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-2xl bg-white/10 px-2.5 py-2 text-center">
            <p className="text-lg font-extrabold">{stats.totalSessions}</p>
            <p className="text-xs text-rose-100">累積堂數</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2.5 py-2 text-center">
            <p className="text-lg font-extrabold">{stats.totalHours}</p>
            <p className="text-xs text-rose-100">總小時</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2.5 py-2 text-center">
            <p className="text-lg font-extrabold">{stats.breakthroughCount}</p>
            <p className="text-xs text-rose-100">體式突破</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2.5 py-2 text-center">
            <p className="text-lg font-extrabold">
              {stats.totalPhotos + stats.totalVideos}
            </p>
            <p className="text-xs text-rose-100">私密影音</p>
          </div>
        </div>
      </div>

      {/* 3. 私密日記清單 */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
          <span>讀取私密練習日記中...</span>
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-rose-200 bg-white p-6 text-center space-y-2.5">
          <Sparkles className="w-7 h-7 text-rose-400 mx-auto" />
          <p className="text-sm font-bold text-slate-900">
            還沒有第一筆瑜珈私密日記
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            記下今天的練習重點、體式小突破、練前練後心情，並把珍貴的照片與練習影片安心存在自己的 Google 雲端硬碟裡吧！
          </p>
          {schemaReady && (
            <button
              type="button"
              onClick={() => {
                setEditingEntry(null);
                setEditorOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2.5 text-xs font-bold text-white"
            >
              <Plus className="w-4 h-4" />
              <span>寫下第一筆瑜珈日記</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {entries.map((entry) => {
            const isExpanded = expandedId === entry.id;
            const photoList = entry.mediaItems.filter((m) => m.kind === 'photo');
            const videoList = entry.mediaItems.filter((m) => m.kind === 'video');
            const slotLabel = getYogaTimeSlotLabel(entry.timeSlot);

            return (
              <div
                key={entry.id}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
              >
                {/* Collapsed Header */}
                <button
                  type="button"
                  onClick={() => handleToggleExpand(entry)}
                  aria-expanded={isExpanded}
                  className="w-full px-4 py-3.5 text-left hover:bg-slate-50/80 transition space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs font-bold text-rose-700">
                          {getYogaStyleLabel(entry.style)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                          <Calendar className="w-3.5 h-3.5" />
                          {entry.practiceDate}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-xs text-slate-500">
                          <Clock className="w-3.5 h-3.5" />
                          {entry.durationMinutes} 分鐘
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 truncate">
                        {entry.title}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                      {photoList.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700">
                          <Camera className="w-3 h-3" />
                          {photoList.length}
                        </span>
                      )}
                      {videoList.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-purple-50 px-2 py-0.5 text-xs font-bold text-purple-700">
                          <Film className="w-3 h-3" />
                          {videoList.length}
                        </span>
                      )}
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {(entry.moodBefore || entry.moodAfter || entry.keyPoses) && (
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      {entry.moodBefore && entry.moodAfter && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-emerald-800 font-semibold">
                          <span>{entry.moodBefore}</span>
                          <ArrowRight className="w-3 h-3" />
                          <span>{entry.moodAfter}</span>
                        </span>
                      )}
                      {entry.keyPoses && (
                        <span className="text-slate-600 truncate">
                          ✨ {entry.keyPoses}
                        </span>
                      )}
                    </div>
                  )}
                </button>

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3.5">
                    {(slotLabel || entry.locationOrTeacher) && (
                      <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                        {slotLabel && (
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold">
                            🕒 {slotLabel}
                          </span>
                        )}
                        {entry.locationOrTeacher && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold">
                            <MapPin className="w-3.5 h-3.5 text-slate-500" />
                            {entry.locationOrTeacher}
                          </span>
                        )}
                      </div>
                    )}

                    {entry.focusAreas.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-slate-700">練習重點</p>
                        <div className="flex flex-wrap gap-1.5">
                          {entry.focusAreas.map((area) => (
                            <span
                              key={area}
                              className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-semibold text-rose-800"
                            >
                              {area}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {entry.keyPoses && (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-3 py-2 space-y-0.5">
                        <p className="text-xs font-bold text-amber-900">
                          ✨ 今日重點體式／進步紀錄
                        </p>
                        <p className="text-xs text-amber-950 leading-relaxed">
                          {entry.keyPoses}
                        </p>
                      </div>
                    )}

                    {entry.propsUsed.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap text-xs">
                        <span className="font-bold text-slate-600">使用輔具：</span>
                        {entry.propsUsed.map((p) => (
                          <span
                            key={p}
                            className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700"
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                    )}

                    {entry.bodyAwareness && (
                      <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 space-y-0.5">
                        <p className="text-xs font-bold text-sky-900">
                          身體覺察／下次保護提醒
                        </p>
                        <p className="text-xs text-sky-950 leading-relaxed">
                          {entry.bodyAwareness}
                        </p>
                      </div>
                    )}

                    {entry.notes && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 space-y-0.5">
                        <p className="text-xs font-bold text-slate-700">
                          練習心得與下次目標
                        </p>
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {entry.notes}
                        </p>
                      </div>
                    )}

                    {/* Private Photos from Own Google Drive */}
                    {photoList.length > 0 && (
                      <div className="space-y-2">
                        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800">
                          <Camera className="w-3.5 h-3.5" />
                          <span>私密練習照片（{photoList.length} 張・存於個人雲端）</span>
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {photoList.map((photo, idx) => {
                            const url = blobUrls[photo.driveFileId];
                            const isLoading = Boolean(loadingMediaIds[photo.driveFileId]);
                            const errText = mediaErrors[photo.driveFileId];

                            return (
                              <div
                                key={photo.driveFileId}
                                className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex flex-col"
                              >
                                <button
                                  type="button"
                                  disabled={isLoading}
                                  onClick={() =>
                                    void handleLoadAndOpenMedia(photo, entry.title)
                                  }
                                  className="relative aspect-square w-full bg-slate-100 flex flex-col items-center justify-center gap-1 text-slate-600 hover:bg-slate-200/60 transition"
                                >
                                  {url ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={url}
                                      alt={photo.caption || `照片 ${idx + 1}`}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : isLoading ? (
                                    <>
                                      <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
                                      <span className="text-xs">讀取中...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="w-5 h-5 text-rose-500" />
                                      <span className="text-xs font-bold text-slate-700">
                                        點擊檢視照片 {idx + 1}
                                      </span>
                                    </>
                                  )}
                                </button>
                                {(photo.caption || errText) && (
                                  <div className="p-2 bg-white border-t border-slate-100">
                                    {photo.caption && (
                                      <p className="text-xs text-slate-700 leading-snug">
                                        {photo.caption}
                                      </p>
                                    )}
                                    {errText && (
                                      <p className="text-xs text-rose-600 font-semibold mt-0.5">
                                        {errText}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Private Videos from Own Google Drive */}
                    {videoList.length > 0 && (
                      <div className="space-y-2">
                        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-800">
                          <Film className="w-3.5 h-3.5" />
                          <span>私密練習影片（{videoList.length} 部・存於個人雲端）</span>
                        </p>
                        <div className="space-y-2">
                          {videoList.map((video, idx) => {
                            const isLoading = Boolean(loadingMediaIds[video.driveFileId]);
                            const errText = mediaErrors[video.driveFileId];

                            return (
                              <div
                                key={video.driveFileId}
                                className="rounded-xl border border-purple-200/80 bg-purple-50/40 p-3 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      影片 {idx + 1}：{video.fileName}
                                    </p>
                                    {video.sizeBytes && (
                                      <p className="text-xs text-slate-500">
                                        {formatFileSize(video.sizeBytes)}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={isLoading}
                                      onClick={() =>
                                        void handleLoadAndOpenMedia(
                                          video,
                                          entry.title
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg bg-purple-600 hover:bg-purple-700 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                                    >
                                      {isLoading ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Play className="w-3.5 h-3.5" />
                                      )}
                                      <span>{isLoading ? '載入中' : '播放'}</span>
                                    </button>
                                    <a
                                      href={buildOwnDriveViewUrl(video.driveFileId)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center justify-center rounded-lg bg-white border border-purple-200 p-1.5 text-purple-700 hover:bg-purple-50"
                                      title="用 Google 雲端硬碟開啟原檔"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  </div>
                                </div>

                                {video.caption && (
                                  <p className="text-xs text-slate-700 bg-white/90 rounded-lg border border-purple-100 px-2.5 py-1.5 leading-relaxed">
                                    📝 {video.caption}
                                  </p>
                                )}

                                {errText && (
                                  <p className="text-xs text-rose-600 font-semibold">
                                    {errText}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEntry(entry);
                          setEditorOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>編輯</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === entry.id}
                        onClick={() => void handleDeleteEntry(entry)}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-50 hover:bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-50"
                      >
                        {deletingId === entry.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>刪除</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Editor Modal */}
      {editorOpen && (
        <YogaJournalEditorModal
          initialEntry={editingEntry}
          googleClientId={googleClientId}
          userEmail={userEmail}
          onDriveConnected={() => setDriveConnected(true)}
          onSaved={handleSavedEntry}
          onClose={() => {
            setEditorOpen(false);
            setEditingEntry(null);
          }}
        />
      )}

      {/* Fullscreen Lightbox for Photo or Video */}
      {activeLightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-4 gap-3"
          onClick={() => setActiveLightbox(null)}
        >
          <div
            className="w-full max-w-lg space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 text-white">
              <p className="text-sm font-bold truncate">
                {activeLightbox.entryTitle}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildOwnDriveViewUrl(activeLightbox.item.driveFileId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>雲端原檔</span>
                </a>
                <button
                  type="button"
                  onClick={() => setActiveLightbox(null)}
                  className="rounded-full bg-white/15 hover:bg-white/25 p-1.5 text-white"
                  aria-label="關閉預覽"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {activeLightbox.item.kind === 'video' ? (
              <video
                src={activeLightbox.blobUrl}
                controls
                playsInline
                autoPlay
                className="w-full max-h-[70dvh] rounded-2xl bg-black"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeLightbox.blobUrl}
                alt={activeLightbox.item.caption || activeLightbox.entryTitle}
                className="w-full max-h-[72dvh] object-contain rounded-2xl bg-black"
              />
            )}

            {activeLightbox.item.caption && (
              <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs text-white leading-relaxed">
                📝 {activeLightbox.item.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
