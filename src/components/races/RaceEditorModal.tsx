'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  Database,
  ExternalLink,
  FileBadge2,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  MAX_EXTERNAL_ALBUMS,
  inferAlbumLabelFromUrl,
  parseExternalAlbums,
} from '@/lib/races/albums';
import {
  compressRaceImage,
  formatFileSize,
} from '@/lib/races/image-compress';
import {
  RACE_CATEGORIES,
  buildGoogleMapsParkingUrl,
  buildGoogleMapsVenueUrl,
  formatAverageRacePace,
  formatFinishTime,
  getDefaultDistanceForCategory,
  getRaceCategoryShortLabel,
  parseFinishTimeToSeconds,
} from '@/lib/races/races';
import { getTaipeiTodayDateString } from '@/lib/social/friends';
import type {
  RaceCatalogEntry,
  RaceCategory,
  RaceEvent,
  RaceExternalAlbum,
  RaceMediaItem,
  RaceParseDraft,
  RaceStatus,
} from '@/types';

interface RaceEditorModalProps {
  mode: 'create_upcoming' | 'create_completed' | 'edit' | 'complete_existing';
  initialRace?: RaceEvent | null;
  onClose: () => void;
  onSaved: (race: RaceEvent) => void;
}

export function RaceEditorModal({
  mode,
  initialRace,
  onClose,
  onSaved,
}: RaceEditorModalProps) {
  const defaultStatus: RaceStatus =
    mode === 'create_completed' || mode === 'complete_existing'
      ? 'completed'
      : mode === 'edit' && initialRace
      ? initialRace.status
      : 'upcoming';

  const [status, setStatus] = useState<RaceStatus>(defaultStatus);
  const [name, setName] = useState(initialRace?.name ?? '');
  const [raceDate, setRaceDate] = useState(
    initialRace?.raceDate?.slice(0, 10) ?? getTaipeiTodayDateString()
  );
  const [startTime, setStartTime] = useState(initialRace?.startTime ?? '');
  const [category, setCategory] = useState<RaceCategory>(
    initialRace?.category ?? 'half_marathon'
  );
  const [distanceKm, setDistanceKm] = useState<string>(
    initialRace?.distanceKm !== undefined && initialRace?.distanceKm !== null
      ? String(initialRace.distanceKm)
      : '21.1'
  );
  const [officialUrl, setOfficialUrl] = useState(
    initialRace?.officialUrl ?? ''
  );
  const [venueName, setVenueName] = useState(initialRace?.venueName ?? '');
  const [venueAddress, setVenueAddress] = useState(
    initialRace?.venueAddress ?? ''
  );
  const [parkingInfo, setParkingInfo] = useState(
    initialRace?.parkingInfo ?? ''
  );
  const [logisticsNotes, setLogisticsNotes] = useState(
    initialRace?.logisticsNotes ?? ''
  );
  const [syncToAiPlan, setSyncToAiPlan] = useState<boolean>(
    initialRace?.syncToAiPlan ?? true
  );

  // Completed-specific fields
  const [finishTimeInput, setFinishTimeInput] = useState<string>(
    initialRace?.finishTimeSeconds
      ? formatFinishTime(initialRace.finishTimeSeconds)
      : ''
  );
  const [bibNumber, setBibNumber] = useState(initialRace?.bibNumber ?? '');
  const [rankNote, setRankNote] = useState(initialRace?.rankNote ?? '');
  const [reflectionNote, setReflectionNote] = useState(
    initialRace?.reflectionNote ?? ''
  );
  const [externalAlbums, setExternalAlbums] = useState<RaceExternalAlbum[]>(
    () => {
      const existing =
        initialRace?.externalAlbums && initialRace.externalAlbums.length > 0
          ? initialRace.externalAlbums
          : parseExternalAlbums(initialRace?.externalAlbumUrl);
      return existing.length > 0 ? existing : [{ label: '', url: '' }];
    }
  );
  const [shareWithFriends, setShareWithFriends] = useState<boolean>(
    initialRace?.shareWithFriends ?? false
  );

  // Uploaded media state
  const [certificate, setCertificate] = useState<RaceMediaItem | null>(
    initialRace?.certificatePath && initialRace?.certificateUrl
      ? {
          path: initialRace.certificatePath,
          signedUrl: initialRace.certificateUrl,
        }
      : initialRace?.certificatePath
      ? { path: initialRace.certificatePath, signedUrl: '' }
      : null
  );
  const [photos, setPhotos] = useState<RaceMediaItem[]>(
    initialRace?.photoUrls && initialRace.photoUrls.length > 0
      ? initialRace.photoUrls
      : (initialRace?.photoPaths ?? []).map((p) => ({ path: p, signedUrl: '' }))
  );

  const [uploadingKind, setUploadingKind] = useState<
    'certificate' | 'photo' | null
  >(null);
  const [uploadNote, setUploadNote] = useState<string | null>(null);

  // Shared Race Catalog quick-search state
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogEntries, setCatalogEntries] = useState<RaceCatalogEntry[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogReady, setCatalogReady] = useState(true);
  const [appliedCatalogName, setAppliedCatalogName] = useState<string | null>(
    null
  );

  // AI Brochure Parser state
  const [showAiParser, setShowAiParser] = useState(
    mode === 'create_upcoming'
  );
  const [aiUrlInput, setAiUrlInput] = useState(initialRace?.officialUrl ?? '');
  const [aiRawText, setAiRawText] = useState('');
  const [aiScreenshots, setAiScreenshots] = useState<
    Array<{ id: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string; previewUrl: string }>
  >([]);
  const [parsingAi, setParsingAi] = useState(false);
  const [lastParseWasCached, setLastParseWasCached] = useState(false);
  const [aiMessage, setAiMessage] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const certInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const aiScreenshotInputRef = useRef<HTMLInputElement>(null);

  const fetchCatalogEntries = useCallback(async (q: string) => {
    setCatalogLoading(true);
    try {
      const url = q.trim()
        ? `/api/races/catalog?q=${encodeURIComponent(q.trim())}`
        : '/api/races/catalog';
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        entries?: RaceCatalogEntry[];
        schemaReady?: boolean;
      };
      setCatalogReady(data.schemaReady !== false);
      setCatalogEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      // ignore transient error
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  // 開啟新增視窗時先載入資料庫已收錄的賽事，並支援關鍵字即時篩選
  useEffect(() => {
    if (mode !== 'create_upcoming' && mode !== 'create_completed') return;
    const timer = setTimeout(() => {
      void fetchCatalogEntries(catalogQuery);
    }, 220);
    return () => clearTimeout(timer);
  }, [catalogQuery, mode, fetchCatalogEntries]);

  const applyDraftToForm = (d: RaceParseDraft, fallbackUrl?: string) => {
    if (d.name) setName(d.name);
    if (d.raceDate) setRaceDate(d.raceDate);
    if (d.startTime) setStartTime(d.startTime);
    if (d.category) setCategory(d.category);
    if (d.distanceKm !== undefined && d.distanceKm !== null) {
      setDistanceKm(String(d.distanceKm));
    }
    if (d.officialUrl) {
      setOfficialUrl(d.officialUrl);
      setAiUrlInput(d.officialUrl);
    } else if (fallbackUrl) {
      setOfficialUrl(fallbackUrl);
    }
    if (d.venueName) setVenueName(d.venueName);
    if (d.venueAddress) setVenueAddress(d.venueAddress);
    if (d.parkingInfo) setParkingInfo(d.parkingInfo);
    if (d.logisticsNotes) setLogisticsNotes(d.logisticsNotes);
  };

  const handleApplyCatalogEntry = (entry: RaceCatalogEntry) => {
    applyDraftToForm({
      name: entry.name,
      raceDate: entry.raceDate ?? undefined,
      startTime: entry.startTime ?? undefined,
      category: entry.category,
      distanceKm: entry.distanceKm ?? null,
      officialUrl: entry.officialUrl ?? undefined,
      venueName: entry.venueName ?? undefined,
      venueAddress: entry.venueAddress ?? undefined,
      parkingInfo: entry.parkingInfo ?? undefined,
      logisticsNotes: entry.logisticsNotes ?? undefined,
    });
    setAppliedCatalogName(entry.name);
    setShowAiParser(false);
    setAiMessage(null);
  };

  const parsedFinishSec = useMemo(
    () => parseFinishTimeToSeconds(finishTimeInput),
    [finishTimeInput]
  );
  const computedPace = useMemo(() => {
    const dist = Number(distanceKm);
    return formatAverageRacePace(parsedFinishSec, dist);
  }, [parsedFinishSec, distanceKm]);

  const handleCategoryChange = (nextCat: RaceCategory) => {
    setCategory(nextCat);
    const def = getDefaultDistanceForCategory(nextCat);
    if (def !== null) {
      setDistanceKm(String(def));
    }
  };

  const handleAddAiScreenshots = async (files: File[]) => {
    const remaining = 3 - aiScreenshots.length;
    if (remaining <= 0 || files.length === 0) return;
    setErrorMsg(null);

    const added: Array<{
      id: string;
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
      data: string;
      previewUrl: string;
    }> = [];

    for (const file of files.slice(0, remaining)) {
      try {
        const compressed = await compressRaceImage(file, {
          maxDimension: 1440,
          quality: 0.8,
        });
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = typeof reader.result === 'string' ? reader.result : '';
            const idx = res.indexOf(',');
            resolve(idx >= 0 ? res.slice(idx + 1) : res);
          };
          reader.onerror = () => reject(new Error('讀取截圖失敗'));
          reader.readAsDataURL(compressed.file);
        });
        const previewUrl = URL.createObjectURL(compressed.file);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          mimeType: 'image/jpeg',
          data: base64Data,
          previewUrl,
        });
      } catch {
        setErrorMsg('部分截圖無法讀取，請確認為 JPG／PNG 圖片');
      }
    }

    if (added.length > 0) {
      setAiScreenshots((prev) => [...prev, ...added].slice(0, 3));
    }
  };

  const handleRemoveAiScreenshot = (id: string) => {
    setAiScreenshots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((s) => s.id !== id);
    });
  };

  const handleAiParse = async (forceRefresh = false) => {
    if (
      (!aiUrlInput.trim() && !aiRawText.trim() && aiScreenshots.length === 0) ||
      parsingAi
    ) {
      return;
    }
    setParsingAi(true);
    setAiMessage(null);
    setLastParseWasCached(false);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/races/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: aiUrlInput.trim() || undefined,
          rawText: aiRawText.trim() || undefined,
          raceNameHint: name.trim() || undefined,
          forceRefresh,
          images:
            aiScreenshots.length > 0
              ? aiScreenshots.map((s) => ({
                  mimeType: s.mimeType,
                  data: s.data,
                }))
              : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        draft?: RaceParseDraft;
        warning?: string;
        error?: string;
        source?: string;
        cached?: boolean;
        savedToCatalog?: boolean;
      };

      if (!res.ok || !data.draft) {
        setAiMessage({
          type: 'err',
          text: data.error || '無法整理此賽事資訊，請試著複製簡章文字貼入下方',
        });
        return;
      }

      applyDraftToForm(data.draft, aiUrlInput.trim() || undefined);

      if (data.cached) {
        setLastParseWasCached(true);
        setAiMessage({
          type: 'ok',
          text: '⚡ 系統賽事資料庫已有這場賽事！已直接調用資料庫標準內容（免重抓官網、不重複消耗 AI）。',
        });
      } else if (data.warning) {
        setAiMessage({
          type: 'warn',
          text: `已盡力整理可用欄位（${data.warning}），請確認下方內容並補齊細節。`,
        });
      } else {
        setAiMessage({
          type: 'ok',
          text: data.savedToCatalog
            ? '✨ 已由 AI 整理為標準格式並同步收錄至系統賽事資料庫！下次查詢直接調用免重抓官網。'
            : '✨ 已由 AI 整理為標準格式！請確認下方日期、起跑地點與停車資訊無誤後點選「儲存」。',
        });
      }
    } catch {
      setAiMessage({
        type: 'err',
        text: '網路連線逾時，請稍後再試或改貼簡章文字',
      });
    } finally {
      setParsingAi(false);
    }
  };

  const MAX_RACE_PHOTOS = 10;

  const uploadSingleImageFile = async (
    file: File,
    kind: 'certificate' | 'photo'
  ): Promise<{ item: RaceMediaItem; compressed: Awaited<ReturnType<typeof compressRaceImage>>; storage: string }> => {
    const compressed = await compressRaceImage(file, {
      maxDimension: 1920,
      quality: 0.86,
    });

    const formData = new FormData();
    formData.append('file', compressed.file);
    formData.append('kind', kind);

    const res = await fetch('/api/races/media', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '上傳失敗，請稍後再試');
    }

    return {
      item: {
        path: data.path,
        signedUrl: data.signedUrl,
      },
      compressed,
      storage: typeof data.storage === 'string' ? data.storage : 'supabase',
    };
  };

  const handleImageUpload = async (
    file: File,
    kind: 'certificate' | 'photo'
  ) => {
    if (uploadingKind) return;
    if (kind === 'photo' && photos.length >= MAX_RACE_PHOTOS) {
      setErrorMsg(`單場賽事最多可上傳 ${MAX_RACE_PHOTOS} 張精彩照片，更多照片可貼外部相簿網址！`);
      return;
    }

    setUploadingKind(kind);
    setErrorMsg(null);
    setUploadNote(null);

    try {
      const { item, compressed, storage } = await uploadSingleImageFile(file, kind);

      if (kind === 'certificate') {
        // 若已有舊的成績證明，先在背景清理舊檔避免佔空間
        if (certificate?.path && certificate.path !== initialRace?.certificatePath) {
          void fetch(
            `/api/races/media?path=${encodeURIComponent(certificate.path)}`,
            { method: 'DELETE' }
          );
        }
        setCertificate(item);
      } else {
        setPhotos((prev) => [...prev, item].slice(0, MAX_RACE_PHOTOS));
      }

      const storageLabel =
        storage === 'google_drive'
          ? '（已存至 Google Drive）'
          : '（存至預設空間：尚未偵測到 Google Drive 變數）';

      setUploadNote(
        `已自動壓縮並安全上傳${storageLabel}：${formatFileSize(compressed.originalBytes)} → ${formatFileSize(
          compressed.compressedBytes
        )}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '圖片上傳失敗');
    } finally {
      setUploadingKind(null);
    }
  };

  const handleMultiplePhotosUpload = async (files: File[]) => {
    if (uploadingKind || files.length === 0) return;
    const remaining = MAX_RACE_PHOTOS - photos.length;
    if (remaining <= 0) {
      setErrorMsg(`單場賽事最多可上傳 ${MAX_RACE_PHOTOS} 張精彩照片，更多照片可貼外部相簿網址！`);
      return;
    }

    const batch = files.slice(0, remaining);
    setUploadingKind('photo');
    setErrorMsg(null);
    setUploadNote(null);

    let successCount = 0;
    let lastStorage = 'supabase';
    let lastError = '';

    try {
      for (let i = 0; i < batch.length; i += 1) {
        if (batch.length > 1) {
          setUploadNote(`正在壓縮並上傳第 ${i + 1} / ${batch.length} 張照片...`);
        }
        try {
          const { item, storage } = await uploadSingleImageFile(batch[i], 'photo');
          lastStorage = storage;
          successCount += 1;
          setPhotos((prev) => [...prev, item].slice(0, MAX_RACE_PHOTOS));
        } catch (err) {
          lastError = err instanceof Error ? err.message : '部分圖片上傳失敗';
        }
      }

      const storageLabel =
        lastStorage === 'google_drive'
          ? '（已存至 Google Drive）'
          : '（存至預設空間：尚未偵測到 Google Drive 變數）';

      if (successCount > 0) {
        setUploadNote(
          `已成功壓縮並上傳 ${successCount} 張照片${storageLabel}${
            files.length > remaining ? `（已達單場 ${MAX_RACE_PHOTOS} 張上限）` : ''
          }`
        );
      }
      if (lastError) {
        setErrorMsg(lastError);
      }
    } finally {
      setUploadingKind(null);
    }
  };

  const handleRemoveCertificate = async () => {
    if (!certificate) return;
    const pathToRemove = certificate.path;
    setCertificate(null);
    // 若是剛上傳尚未存進資料庫的檔案，立刻刪除釋放空間
    if (pathToRemove !== initialRace?.certificatePath) {
      void fetch(`/api/races/media?path=${encodeURIComponent(pathToRemove)}`, {
        method: 'DELETE',
      });
    }
  };

  const handleRemovePhoto = async (index: number) => {
    const target = photos[index];
    if (!target) return;
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
    if (!(initialRace?.photoPaths ?? []).includes(target.path)) {
      void fetch(`/api/races/media?path=${encodeURIComponent(target.path)}`, {
        method: 'DELETE',
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (!name.trim()) {
      setErrorMsg('請輸入賽事名稱');
      return;
    }
    if (!raceDate) {
      setErrorMsg('請選擇賽事日期');
      return;
    }
    if (status === 'completed' && finishTimeInput.trim() && !parsedFinishSec) {
      setErrorMsg('完賽時間格式請填「時:分:秒」（例如 3:45:20）或「分:秒」（例如 52:30）');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/races', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: initialRace?.id,
          status,
          name: name.trim(),
          raceDate,
          startTime: startTime.trim() || null,
          category,
          distanceKm: distanceKm.trim() ? Number(distanceKm) : null,
          officialUrl: officialUrl.trim() || null,
          venueName: venueName.trim() || null,
          venueAddress: venueAddress.trim() || null,
          parkingInfo: parkingInfo.trim() || null,
          logisticsNotes: logisticsNotes.trim() || null,
          syncToAiPlan,
          finishTimeSeconds:
            status === 'completed' ? parsedFinishSec : null,
          bibNumber: status === 'completed' ? bibNumber.trim() || null : null,
          rankNote: status === 'completed' ? rankNote.trim() || null : null,
          reflectionNote:
            status === 'completed' ? reflectionNote.trim() || null : null,
          certificatePath:
            status === 'completed' ? certificate?.path ?? null : null,
          photoPaths:
            status === 'completed' ? photos.map((p) => p.path) : [],
          externalAlbums:
            status === 'completed'
              ? externalAlbums
                  .map((a) => ({
                    label: a.label.trim(),
                    url: a.url.trim(),
                  }))
                  .filter((a) => Boolean(a.url))
              : [],
          shareWithFriends,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.race) {
        throw new Error(data.error || '儲存賽事失敗，請稍後再試');
      }

      onSaved(data.race as RaceEvent);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存失敗，請稍後再試');
      setSaving(false);
    }
  };

  const modalTitle =
    mode === 'complete_existing'
      ? '🏆 轉為完賽紀錄'
      : mode === 'edit'
      ? '編輯賽事資訊'
      : status === 'completed'
      ? '新增完賽紀錄'
      : '新增參賽賽事';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
        {/* Sticky Header */}
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-slate-100 shrink-0">
          <h3 className="text-base font-bold text-slate-900">{modalTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-100 hover:bg-slate-200 p-2 text-slate-600 transition"
            aria-label="關閉視窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {/* Status Switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setStatus('upcoming')}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                status === 'upcoming'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              即將參賽（賽前攻略）
            </button>
            <button
              type="button"
              onClick={() => setStatus('completed')}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                status === 'completed'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              完賽紀錄（計入百馬）
            </button>
          </div>

          {/* Shared Race Catalog Quick-Pick Box (Avoid Duplicate Scraping!) */}
          {(mode === 'create_upcoming' || mode === 'create_completed') &&
            catalogReady && (
              <div className="rounded-2xl bg-emerald-50/75 border border-emerald-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                    <Database className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>先查系統賽事資料庫（已有紀錄免重抓官網）</span>
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                    placeholder="搜尋賽事名稱或地點（例如：新竹城市、台北馬）"
                    className="w-full rounded-xl border border-emerald-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                {catalogLoading ? (
                  <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>查詢賽事資料庫中...</span>
                  </p>
                ) : catalogEntries.length > 0 ? (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                    {catalogEntries.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleApplyCatalogEntry(entry)}
                        className="w-full text-left rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200/80 px-3 py-2 flex items-center justify-between gap-2 transition"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {entry.name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {entry.raceDate || '未定日期'} •{' '}
                            {getRaceCategoryShortLabel(entry.category)}
                            {entry.venueName ? ` • ${entry.venueName}` : ''}
                          </p>
                        </div>
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-bold shrink-0">
                          一鍵套用
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-emerald-900/80">
                    {catalogQuery.trim()
                      ? '資料庫尚未收錄這場賽事，可直接用下方 AI 整理並自動寫入資料庫！'
                      : '目前資料庫尚無紀錄，用下方 AI 整理第一場賽事後就會自動收錄供大家共用。'}
                  </p>
                )}

                {appliedCatalogName && (
                  <p className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      已從賽事資料庫直接套用「{appliedCatalogName}」，可直接確認儲存！
                    </span>
                  </p>
                )}
              </div>
            )}

          {/* AI Smart Brochure Parser Box */}
          {status === 'upcoming' && (
            <div className="rounded-2xl bg-indigo-50/80 border border-indigo-200 p-3.5 space-y-3">
              <button
                type="button"
                onClick={() => setShowAiParser((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-left"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold text-indigo-950">
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>AI 智慧整理官網簡章（自動寫入資料庫）</span>
                </span>
                <span className="text-xs font-semibold text-indigo-700 shrink-0">
                  {showAiParser ? '收合' : '展開'}
                </span>
              </button>

              {showAiParser && (
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs text-indigo-900/90 leading-relaxed">
                    貼上賽事網址或簡章文字：系統會<strong>先查共用資料庫</strong>（已有就直接帶出），沒有才由 AI 整理並自動收錄！
                  </p>
                  <input
                    type="url"
                    value={aiUrlInput}
                    onChange={(e) => setAiUrlInput(e.target.value)}
                    placeholder="貼上賽事官網或報名頁網址（選填）"
                    className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                  <textarea
                    rows={3}
                    value={aiRawText}
                    onChange={(e) => setAiRawText(e.target.value)}
                    placeholder="或直接複製官網簡章／交通停車說明貼在這裡（遇到防爬蟲網站最好用！）"
                    className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />

                  {/* 手機簡章截圖辨識（遇到伊貝特等人機驗證網站時，截圖 1~3 張讓 AI 直接看圖整理！） */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-indigo-900">
                        或上傳簡章手機截圖讓 AI 看圖整理（{aiScreenshots.length} / 3 張）
                      </span>
                      {aiScreenshots.length < 3 && (
                        <button
                          type="button"
                          disabled={parsingAi}
                          onClick={() => aiScreenshotInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 shrink-0"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>選取截圖</span>
                        </button>
                      )}
                      <input
                        ref={aiScreenshotInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          const list = Array.from(e.target.files ?? []);
                          e.target.value = '';
                          if (list.length > 0) void handleAddAiScreenshots(list);
                        }}
                      />
                    </div>

                    {aiScreenshots.length > 0 && (
                      <div className="grid grid-cols-3 gap-2">
                        {aiScreenshots.map((shot, idx) => (
                          <div
                            key={shot.id}
                            className="relative aspect-[4/3] rounded-xl overflow-hidden border border-indigo-200 bg-white"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={shot.previewUrl}
                              alt={`簡章截圖 ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveAiScreenshot(shot.id)}
                              className="absolute top-1 right-1 rounded-full bg-slate-900/75 text-white p-1"
                              aria-label="移除截圖"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={
                      parsingAi ||
                      (!aiUrlInput.trim() &&
                        !aiRawText.trim() &&
                        aiScreenshots.length === 0)
                    }
                    onClick={() => void handleAiParse(false)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-2.5 text-xs font-bold transition"
                  >
                    {parsingAi ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Wand2 className="w-4 h-4" />
                    )}
                    <span>
                      {parsingAi
                        ? '查詢資料庫與 AI 整理中...'
                        : aiScreenshots.length > 0
                        ? `AI 看圖整理簡章（${aiScreenshots.length} 張截圖）`
                        : '查詢資料庫 ／ AI 整理成標準卡片'}
                    </span>
                  </button>

                  {aiMessage && (
                    <div
                      className={`rounded-xl p-2.5 text-xs font-medium leading-relaxed space-y-2 ${
                        aiMessage.type === 'ok'
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                          : aiMessage.type === 'warn'
                          ? 'bg-amber-50 border border-amber-200 text-amber-900'
                          : 'bg-rose-50 border border-rose-200 text-rose-800'
                      }`}
                    >
                      <p>{aiMessage.text}</p>
                      {lastParseWasCached && (
                        <button
                          type="button"
                          disabled={parsingAi}
                          onClick={() => void handleAiParse(true)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:text-indigo-900 underline"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>官網有最新異動？點此強制重新抓取更新</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Basic Info */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                賽事名稱 *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：2026 新竹城市馬拉松"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  賽事日期 *
                </label>
                <input
                  type="date"
                  required
                  value={raceDate}
                  onChange={(e) => setRaceDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  起跑／檢錄時間
                </label>
                <input
                  type="text"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  placeholder="例如：06:00 起跑"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  參賽組別
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    handleCategoryChange(e.target.value as RaceCategory)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {RACE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  距離（公里）
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="500"
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  placeholder="21.1"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Venue & Logistics Section */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>起跑地點、週邊停車與官網連結</span>
            </div>

            <input
              type="text"
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
              placeholder="起跑／集合主會場（例如：新竹市樹林頭公園）"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            <input
              type="text"
              value={venueAddress}
              onChange={(e) => setVenueAddress(e.target.value)}
              placeholder="詳細地址或區域（填寫地標或地址即可連動 Google Maps）"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            {(venueName.trim() || venueAddress.trim()) && (
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={buildGoogleMapsVenueUrl(venueName, venueAddress) ?? '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 px-2.5 text-xs font-bold transition"
                >
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>Google Maps 開啟起跑點</span>
                </a>
                <a
                  href={buildGoogleMapsParkingUrl(venueName, venueAddress) ?? '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white py-2 px-2.5 text-xs font-bold transition"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>搜尋週邊停車場</span>
                </a>
              </div>
            )}
            <textarea
              rows={3}
              value={parkingInfo}
              onChange={(e) => setParkingInfo(e.target.value)}
              placeholder="週邊停車場、接駁車與交通管制資訊..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            <textarea
              rows={2}
              value={logisticsNotes}
              onChange={(e) => setLogisticsNotes(e.target.value)}
              placeholder="寄物時間、物資報到方式、關門時間或賽前備忘..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            <input
              type="url"
              value={officialUrl}
              onChange={(e) => setOfficialUrl(e.target.value)}
              placeholder="賽事官網／簡章連結（選填，https://...）"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />

            {status === 'upcoming' && (
              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncToAiPlan}
                    onChange={(e) => setSyncToAiPlan(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    <strong>同步至 AI 教練 7 天排課</strong>
                    （賽事日前 1–2 天自動安排減量，賽後安排恢復休養）
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareWithFriends}
                    onChange={(e) => setShareWithFriends(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    <strong>分享參賽行程給已加入的運動夥伴</strong>
                    （夥伴可在近況牆看到這場賽事，並一鍵加入行事曆、看地圖或按「我也要跑」）
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* Completed Race Section (Finish Time, Bib, Certificate & Photos) */}
          {status === 'completed' && (
            <div className="rounded-2xl bg-amber-50/60 border border-amber-200 p-3.5 space-y-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                <Award className="w-4 h-4 text-amber-600 shrink-0" />
                <span>完賽成績、成績證明與精彩照片</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    完賽時間（時:分:秒）
                  </label>
                  <input
                    type="text"
                    value={finishTimeInput}
                    onChange={(e) => setFinishTimeInput(e.target.value)}
                    placeholder="例如：3:48:20"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-600 focus:outline-none"
                  />
                  {computedPace && (
                    <p className="text-xs font-semibold text-emerald-700 mt-1">
                      平均配速：{computedPace}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    號碼布編號
                  </label>
                  <input
                    type="text"
                    value={bibNumber}
                    onChange={(e) => setBibNumber(e.target.value)}
                    placeholder="例如：A1028"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-600 focus:outline-none"
                  />
                </div>
              </div>

              <input
                type="text"
                value={rankNote}
                onChange={(e) => setRankNote(e.target.value)}
                placeholder="分組名次或特別紀錄（例如：初半馬破 2、百馬第 18 馬）"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-600 focus:outline-none"
              />

              <textarea
                rows={2}
                value={reflectionNote}
                onChange={(e) => setReflectionNote(e.target.value)}
                placeholder="賽後心得、天氣補給記錄或想留給未來的自己..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-600 focus:outline-none"
              />

              {/* Certificate Upload (1 image) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <FileBadge2 className="w-4 h-4 text-amber-600" />
                    <span>成績證明照片（最多 1 張）</span>
                  </span>
                  <button
                    type="button"
                    disabled={uploadingKind !== null}
                    onClick={() => certInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700"
                  >
                    {uploadingKind === 'certificate' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{certificate ? '更換證明' : '上傳證明'}</span>
                  </button>
                  <input
                    ref={certInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleImageUpload(f, 'certificate');
                    }}
                  />
                </div>

                {certificate && (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-white flex items-center gap-3 p-2">
                    {certificate.signedUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={certificate.signedUrl}
                        alt="成績證明預覽"
                        className="w-16 h-16 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                        <FileBadge2 className="w-6 h-6" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-800">
                        成績證明已上傳
                      </p>
                      <p className="text-xs text-slate-500">
                        私密加密保存，儲存後可隨時點擊放大檢視
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCertificate}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label="移除成績證明"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Race Photos Upload (up to 10 images, multi-select supported) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Camera className="w-4 h-4 text-amber-600" />
                    <span>精彩照片（{photos.length} / 10 張）</span>
                  </span>
                  {photos.length < 10 && (
                    <button
                      type="button"
                      disabled={uploadingKind !== null}
                      onClick={() => photoInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700"
                    >
                      {uploadingKind === 'photo' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>新增照片（可多選）</span>
                    </button>
                  )}
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      if (files.length === 1) {
                        void handleImageUpload(files[0], 'photo');
                      } else if (files.length > 1) {
                        void handleMultiplePhotosUpload(files);
                      }
                    }}
                  />
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {photos.map((photo, idx) => (
                      <div
                        key={photo.path}
                        className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-white"
                      >
                        {photo.signedUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photo.signedUrl}
                            alt={`賽事精彩照片 ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400">
                            <Camera className="w-5 h-5" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          className="absolute top-1 right-1 rounded-full bg-slate-900/75 text-white p-1"
                          aria-label="移除照片"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-xs text-slate-600">
                  上傳時會自動將手機照片壓縮至約 150–250 KB，兼顧清晰度又超省空間！
                </p>

                {uploadNote && (
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{uploadNote}</span>
                  </p>
                )}
              </div>

              {/* Multiple External Photo Albums (0 KB) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <ExternalLink className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      外部完整相簿連結（最多 {MAX_EXTERNAL_ALBUMS} 組，不佔空間）
                    </span>
                  </label>
                  {externalAlbums.length < MAX_EXTERNAL_ALBUMS && (
                    <button
                      type="button"
                      onClick={() =>
                        setExternalAlbums((prev) => [
                          ...prev,
                          { label: '', url: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>新增相簿</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {externalAlbums.map((album, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={album.label}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExternalAlbums((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, label: val } : item
                              )
                            );
                          }}
                          placeholder={`相簿名稱（如：運動筆記、尋寶網、Google 相簿）`}
                          className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-600 focus:bg-white focus:outline-none"
                        />
                        {externalAlbums.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExternalAlbums((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                            aria-label="刪除此相簿"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <input
                        type="url"
                        value={album.url}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExternalAlbums((prev) =>
                            prev.map((item, i) => {
                              if (i !== idx) return item;
                              const nextLabel =
                                !item.label.trim() && val.trim().length > 8
                                  ? inferAlbumLabelFromUrl(val)
                                  : item.label;
                              return { label: nextLabel, url: val };
                            })
                          );
                        }}
                        placeholder="貼上相簿網址（貼入個人搜尋結果頁網址，下次點開免重輸號碼布！）"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                <p className="text-xs text-amber-900/90 leading-relaxed bg-white/80 border border-amber-200/80 rounded-xl p-2.5">
                  💡 <strong>找照片免記號碼布技巧：</strong>
                  只要在上方填好「號碼布編號」，之後點任何相簿按鈕時系統會<strong>自動複製您的號碼布</strong>，開網頁直接貼上即可！若直接貼上運動筆記／尋寶網的「個人搜尋結果網址」，更可一鍵直達自己的照片。
                </p>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareWithFriends}
                  onChange={(e) => setShareWithFriends(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  允許運動夥伴在近況牆查看這場完賽紀錄（仍會遵循您的個人隱私開關）
                </span>
              </label>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="pt-2 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 py-3 text-sm font-bold text-slate-700 transition"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving || uploadingKind !== null}
              className="flex-[2] inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 py-3 text-sm font-bold text-white transition"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? '儲存中...' : '儲存賽事資料'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
