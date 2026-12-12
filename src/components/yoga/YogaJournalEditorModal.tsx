'use client';

import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Film,
  Loader2,
  Lock,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { compressRaceImage, formatFileSize } from '@/lib/races/image-compress';
import { getTaipeiTodayDateString } from '@/lib/social/friends';
import {
  MAX_YOGA_PHOTOS,
  MAX_YOGA_VIDEOS,
  MAX_YOGA_VIDEO_BYTES,
  YOGA_FOCUS_AREAS,
  YOGA_MOODS_AFTER,
  YOGA_MOODS_BEFORE,
  YOGA_PROPS,
  YOGA_STYLES,
  YOGA_TIME_SLOTS,
} from '@/lib/yoga/journal';
import {
  deleteFileFromOwnDrive,
  hasActiveOwnDriveToken,
  requestOwnDriveAccessToken,
  uploadFileToOwnDrive,
} from '@/lib/yoga/own-drive';
import type {
  YogaJournalEntry,
  YogaJournalStyle,
  YogaPrivateMediaItem,
  YogaTimeSlot,
} from '@/types';

interface YogaJournalEditorModalProps {
  initialEntry?: YogaJournalEntry | null;
  googleClientId: string | null;
  userEmail?: string | null;
  onDriveConnected?: () => void;
  onSaved: (entry: YogaJournalEntry) => void;
  onClose: () => void;
}

interface EditableMediaItem extends YogaPrivateMediaItem {
  localPreviewUrl?: string;
}

export function YogaJournalEditorModal({
  initialEntry,
  googleClientId,
  userEmail,
  onDriveConnected,
  onSaved,
  onClose,
}: YogaJournalEditorModalProps) {
  const [practiceDate, setPracticeDate] = useState(
    initialEntry?.practiceDate ?? getTaipeiTodayDateString()
  );
  const [durationMinutes, setDurationMinutes] = useState(
    String(initialEntry?.durationMinutes ?? 45)
  );
  const [timeSlot, setTimeSlot] = useState<YogaTimeSlot | ''>(
    initialEntry?.timeSlot ?? ''
  );
  const [style, setStyle] = useState<YogaJournalStyle>(
    initialEntry?.style ?? 'vinyasa'
  );
  const [title, setTitle] = useState(initialEntry?.title ?? '');
  const [locationOrTeacher, setLocationOrTeacher] = useState(
    initialEntry?.locationOrTeacher ?? ''
  );
  const [focusAreas, setFocusAreas] = useState<string[]>(
    initialEntry?.focusAreas ?? []
  );
  const [keyPoses, setKeyPoses] = useState(initialEntry?.keyPoses ?? '');
  const [propsUsed, setPropsUsed] = useState<string[]>(
    initialEntry?.propsUsed ?? []
  );
  const [moodBefore, setMoodBefore] = useState(initialEntry?.moodBefore ?? '');
  const [moodAfter, setMoodAfter] = useState(initialEntry?.moodAfter ?? '');
  const [bodyAwareness, setBodyAwareness] = useState(
    initialEntry?.bodyAwareness ?? ''
  );
  const [notes, setNotes] = useState(initialEntry?.notes ?? '');

  const [mediaItems, setMediaItems] = useState<EditableMediaItem[]>(
    () => (initialEntry?.mediaItems ?? []).map((m) => ({ ...m }))
  );
  const [removedSavedDriveIds, setRemovedSavedDriveIds] = useState<string[]>(
    []
  );
  const [newlyUploadedDriveIds, setNewlyUploadedDriveIds] = useState<string[]>(
    []
  );

  const [uploadingKind, setUploadingKind] = useState<'photo' | 'video' | null>(
    null
  );
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const photos = mediaItems.filter((m) => m.kind === 'photo');
  const videos = mediaItems.filter((m) => m.kind === 'video');

  const toggleTag = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    value: string
  ) => {
    setter((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  };

  const ensureDriveReady = async (): Promise<string> => {
    if (!googleClientId) {
      throw new Error('系統尚未設定 Google 用戶端編號，請稍後再試');
    }
    const token = await requestOwnDriveAccessToken({
      clientId: googleClientId,
      loginHint: userEmail ?? undefined,
    });
    onDriveConnected?.();
    return token;
  };

  const handleUploadPhotos = async (files: File[]) => {
    if (uploadingKind || files.length === 0) return;
    const remaining = MAX_YOGA_PHOTOS - photos.length;
    if (remaining <= 0) {
      setErrorMsg(`單筆練習最多可上傳 ${MAX_YOGA_PHOTOS} 張私密照片`);
      return;
    }

    setErrorMsg(null);
    setUploadingKind('photo');
    setUploadPercent(0);

    try {
      await ensureDriveReady();
      const batch = files.slice(0, remaining);
      let okCount = 0;

      for (let i = 0; i < batch.length; i += 1) {
        const rawFile = batch[i];
        setUploadStatus(`正在壓縮並直傳第 ${i + 1} / ${batch.length} 張照片至您的 Google 雲端硬碟...`);
        setUploadPercent(10);

        const compressed = await compressRaceImage(rawFile, {
          maxDimension: 1920,
          quality: 0.86,
        });

        const safeName = `${practiceDate}_yoga_photo_${Date.now()}_${i + 1}.jpg`;
        const uploaded = await uploadFileToOwnDrive({
          clientId: googleClientId!,
          loginHint: userEmail ?? undefined,
          file: compressed.file,
          fileName: safeName,
          onProgress: (pct) => setUploadPercent(pct),
        });

        const localPreviewUrl = URL.createObjectURL(compressed.file);
        const newItem: EditableMediaItem = {
          id: uploaded.driveFileId,
          driveFileId: uploaded.driveFileId,
          kind: 'photo',
          fileName: safeName,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          caption: '',
          localPreviewUrl,
        };

        setMediaItems((prev) => [...prev, newItem]);
        setNewlyUploadedDriveIds((prev) => [...prev, uploaded.driveFileId]);
        okCount += 1;
      }

      setUploadStatus(
        `✅ 已直傳 ${okCount} 張高清照片至您的個人 Google 雲端硬碟！別忘了幫照片寫句備註喔`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '照片上傳至您的 Google 雲端硬碟失敗'
      );
      setUploadStatus(null);
    } finally {
      setUploadingKind(null);
      setUploadPercent(0);
    }
  };

  const handleUploadVideos = async (files: File[]) => {
    if (uploadingKind || files.length === 0) return;
    const remaining = MAX_YOGA_VIDEOS - videos.length;
    if (remaining <= 0) {
      setErrorMsg(`單筆練習最多可上傳 ${MAX_YOGA_VIDEOS} 部私密影片`);
      return;
    }

    setErrorMsg(null);
    setUploadingKind('video');
    setUploadPercent(0);

    try {
      await ensureDriveReady();
      const batch = files.slice(0, remaining);
      let okCount = 0;

      for (let i = 0; i < batch.length; i += 1) {
        const videoFile = batch[i];
        if (!videoFile.type.startsWith('video/')) {
          setErrorMsg('請選擇影片檔案（MP4、MOV 等格式）');
          continue;
        }
        if (videoFile.size > MAX_YOGA_VIDEO_BYTES) {
          setErrorMsg(
            `影片「${videoFile.name}」超過 200 MB 上限，建議先剪短精華片段再上傳`
          );
          continue;
        }

        setUploadStatus(
          `正在直傳第 ${i + 1} / ${batch.length} 部影片（${formatFileSize(
            videoFile.size
          )}）至您的 Google 雲端硬碟...`
        );
        setUploadPercent(1);

        const extMatch = /\.([a-zA-Z0-9]{2,5})$/.exec(videoFile.name);
        const ext = extMatch?.[1]?.toLowerCase() || 'mp4';
        const safeName = `${practiceDate}_yoga_video_${Date.now()}_${i + 1}.${ext}`;

        const uploaded = await uploadFileToOwnDrive({
          clientId: googleClientId!,
          loginHint: userEmail ?? undefined,
          file: videoFile,
          fileName: safeName,
          onProgress: (pct) => setUploadPercent(pct),
        });

        const newItem: EditableMediaItem = {
          id: uploaded.driveFileId,
          driveFileId: uploaded.driveFileId,
          kind: 'video',
          fileName: videoFile.name || safeName,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          caption: '',
        };

        setMediaItems((prev) => [...prev, newItem]);
        setNewlyUploadedDriveIds((prev) => [...prev, uploaded.driveFileId]);
        okCount += 1;
      }

      if (okCount > 0) {
        setUploadStatus(
          `✅ 已直傳 ${okCount} 部影片至您的個人 Google 雲端硬碟！可於下方幫每部影片寫備註`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '影片上傳至您的 Google 雲端硬碟失敗'
      );
      setUploadStatus(null);
    } finally {
      setUploadingKind(null);
      setUploadPercent(0);
    }
  };

  const handleUpdateCaption = (driveFileId: string, caption: string) => {
    setMediaItems((prev) =>
      prev.map((m) =>
        m.driveFileId === driveFileId ? { ...m, caption } : m
      )
    );
  };

  const handleRemoveMedia = (item: EditableMediaItem) => {
    if (item.localPreviewUrl) {
      URL.revokeObjectURL(item.localPreviewUrl);
    }
    setMediaItems((prev) =>
      prev.filter((m) => m.driveFileId !== item.driveFileId)
    );

    // 若是本次剛新上傳尚未存資料庫的檔案，立刻從個人 Drive 刪除；已存檔的則等按下儲存才刪
    if (newlyUploadedDriveIds.includes(item.driveFileId)) {
      setNewlyUploadedDriveIds((prev) =>
        prev.filter((id) => id !== item.driveFileId)
      );
      void deleteFileFromOwnDrive(item.driveFileId);
    } else {
      setRemovedSavedDriveIds((prev) => [...prev, item.driveFileId]);
    }
  };

  const handleCancel = () => {
    // 取消編輯時，順手清掉剛剛還沒存進資料庫的新上傳暫存檔
    for (const m of mediaItems) {
      if (m.localPreviewUrl) URL.revokeObjectURL(m.localPreviewUrl);
    }
    for (const fileId of newlyUploadedDriveIds) {
      void deleteFileFromOwnDrive(fileId);
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploadingKind) return;

    const finalTitle =
      title.trim() ||
      `${YOGA_STYLES.find((s) => s.value === style)?.label ?? '瑜珈練習'}`;

    setSaving(true);
    setErrorMsg(null);
    try {
      const cleanMedia: YogaPrivateMediaItem[] = mediaItems.map((m) => ({
        id: m.id,
        driveFileId: m.driveFileId,
        kind: m.kind,
        fileName: m.fileName,
        mimeType: m.mimeType,
        ...(m.sizeBytes ? { sizeBytes: m.sizeBytes } : {}),
        ...(m.caption?.trim() ? { caption: m.caption.trim() } : {}),
      }));

      const res = await fetch('/api/yoga-journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: initialEntry?.id,
          practiceDate,
          timeSlot: timeSlot || null,
          durationMinutes: Number(durationMinutes) || 30,
          style,
          title: finalTitle,
          locationOrTeacher: locationOrTeacher.trim() || null,
          focusAreas,
          keyPoses: keyPoses.trim() || null,
          propsUsed,
          moodBefore: moodBefore.trim() || null,
          moodAfter: moodAfter.trim() || null,
          bodyAwareness: bodyAwareness.trim() || null,
          notes: notes.trim() || null,
          mediaItems: cleanMedia,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.entry) {
        throw new Error(data.error || '儲存練習紀錄失敗，請稍後再試');
      }

      // 儲存成功後，同步刪除使用者編輯時移除的舊雲端檔案
      if (removedSavedDriveIds.length > 0 && hasActiveOwnDriveToken()) {
        await Promise.allSettled(
          removedSavedDriveIds.map((id) => deleteFileFromOwnDrive(id))
        );
      }

      onSaved(data.entry as YogaJournalEntry);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存失敗，請稍後再試');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-rose-500" />
            <h3 className="text-base font-bold text-slate-900">
              {initialEntry ? '編輯瑜珈私密日記' : '新增瑜珈私密練習日記'}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="關閉"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* 1. 基本時間與風格 */}
          <div className="space-y-3">
            <p className="text-xs font-bold text-rose-700">1. 練習時間與課程資訊</p>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">練習日期 *</span>
                <input
                  type="date"
                  value={practiceDate}
                  onChange={(e) => setPracticeDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>

              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">練習時長（分鐘）*</span>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">瑜珈風格</span>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as YogaJournalStyle)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white"
                >
                  {YOGA_STYLES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">練習時段</span>
                <select
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value as YogaTimeSlot | '')}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white"
                >
                  <option value="">不指定</option>
                  {YOGA_TIME_SLOTS.map((slot) => (
                    <option key={slot.value} value={slot.value}>
                      {slot.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">
                課程主題／練習名稱（留空將自動帶入風格名稱）
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例：週六晨間開髖流瑜珈、睡前下背舒緩"
                maxLength={100}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">
                練習地點或老師（選填）
              </span>
              <input
                type="text"
                value={locationOrTeacher}
                onChange={(e) => setLocationOrTeacher(e.target.value)}
                placeholder="例：居家墊上、會館 A 教室 / Amy 老師"
                maxLength={80}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          {/* 2. 練習重點與體式突破 */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <p className="text-xs font-bold text-rose-700">2. 練習重點與體式突破</p>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">
                今日練習重點（可複選）
              </span>
              <div className="flex flex-wrap gap-1.5">
                {YOGA_FOCUS_AREAS.map((area) => {
                  const active = focusAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => toggleTag(focusAreas, setFocusAreas, area)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                        active
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-rose-50'
                      }`}
                    >
                      {active ? '✓ ' : ''}
                      {area}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">
                今日重點體式／進步小突破（選填）
              </span>
              <input
                type="text"
                value={keyPoses}
                onChange={(e) => setKeyPoses(e.target.value)}
                placeholder="例：下犬式腳跟貼地、烏鴉式穩住 5 秒、輪式胸口打開"
                maxLength={300}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">
                使用輔具（選填，紀錄進步軌跡）
              </span>
              <div className="flex flex-wrap gap-1.5">
                {YOGA_PROPS.map((prop) => {
                  const active = propsUsed.includes(prop);
                  return (
                    <button
                      key={prop}
                      type="button"
                      onClick={() => toggleTag(propsUsed, setPropsUsed, prop)}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {prop}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. 練前 vs 練後身心感受 */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <p className="text-xs font-bold text-rose-700">3. 練前 → 練後身心狀態對比</p>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">練習前感受</span>
              <div className="flex flex-wrap gap-1.5">
                {YOGA_MOODS_BEFORE.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMoodBefore((prev) => (prev === m ? '' : m))}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition ${
                      moodBefore === m
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">練習後感受</span>
              <div className="flex flex-wrap gap-1.5">
                {YOGA_MOODS_AFTER.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMoodAfter((prev) => (prev === m ? '' : m))}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition ${
                      moodAfter === m
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">
                身體覺察／下次保護提醒（選填）
              </span>
              <input
                type="text"
                value={bodyAwareness}
                onChange={(e) => setBodyAwareness(e.target.value)}
                placeholder="例：左腕微緊要墊折疊毛巾、腿後側緊先微彎膝蓋"
                maxLength={400}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          {/* 4. 私密照片與影片（直傳自己的 Google Drive） */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="rounded-2xl bg-rose-50/80 border border-rose-200 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                <Lock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>4. 私密照片與影片（直存您自己的 Google 雲端硬碟）</span>
              </div>
              <p className="text-xs text-rose-800 leading-relaxed">
                檔案由手機直接加密傳進您本人的「運動大師-瑜珈私密相簿」資料夾，不經站長空間、永遠僅您自己看得到。
              </p>
            </div>

            {/* Photos Section (up to 10) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Camera className="w-4 h-4 text-rose-600" />
                  <span>練習照片（{photos.length} / {MAX_YOGA_PHOTOS} 張）</span>
                </span>
                {photos.length < MAX_YOGA_PHOTOS && (
                  <button
                    type="button"
                    disabled={uploadingKind !== null}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 disabled:opacity-60"
                  >
                    {uploadingKind === 'photo' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>上傳照片（可多選）</span>
                  </button>
                )}
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (list.length > 0) void handleUploadPhotos(list);
                  }}
                />
              </div>

              {photos.length > 0 && (
                <div className="space-y-2">
                  {photos.map((photo, idx) => (
                    <div
                      key={photo.driveFileId}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex items-start gap-2.5"
                    >
                      <div className="w-14 h-14 rounded-lg overflow-hidden bg-slate-200 shrink-0 flex items-center justify-center">
                        {photo.localPreviewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photo.localPreviewUrl}
                            alt={`照片 ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Camera className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700 truncate">
                            照片 {idx + 1}
                            {photo.sizeBytes ? `（${formatFileSize(photo.sizeBytes)}）` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveMedia(photo)}
                            className="text-xs font-semibold text-rose-600 hover:text-rose-700 shrink-0"
                          >
                            移除
                          </button>
                        </div>
                        <input
                          type="text"
                          value={photo.caption ?? ''}
                          onChange={(e) =>
                            handleUpdateCaption(photo.driveFileId, e.target.value)
                          }
                          placeholder="寫下這張照片的體式備註或角度提醒..."
                          maxLength={300}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Videos Section (up to 10) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Film className="w-4 h-4 text-purple-600" />
                  <span>練習影片（{videos.length} / {MAX_YOGA_VIDEOS} 部）</span>
                </span>
                {videos.length < MAX_YOGA_VIDEOS && (
                  <button
                    type="button"
                    disabled={uploadingKind !== null}
                    onClick={() => videoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 disabled:opacity-60"
                  >
                    {uploadingKind === 'video' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>上傳影片（單部上限 200MB）</span>
                  </button>
                )}
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (list.length > 0) void handleUploadVideos(list);
                  }}
                />
              </div>

              {videos.length > 0 && (
                <div className="space-y-2">
                  {videos.map((video, idx) => (
                    <div
                      key={video.driveFileId}
                      className="rounded-xl border border-purple-200/80 bg-purple-50/40 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Film className="w-4 h-4 text-purple-600 shrink-0" />
                          <span className="text-xs font-bold text-slate-800 truncate">
                            影片 {idx + 1}：{video.fileName}
                            {video.sizeBytes ? `（${formatFileSize(video.sizeBytes)}）` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveMedia(video)}
                          className="text-xs font-semibold text-rose-600 hover:text-rose-700 shrink-0"
                        >
                          移除
                        </button>
                      </div>
                      <input
                        type="text"
                        value={video.caption ?? ''}
                        onChange={(e) =>
                          handleUpdateCaption(video.driveFileId, e.target.value)
                        }
                        placeholder="寫下影片重點備註（例：第 15 秒核心要內收、呼吸穩住）..."
                        maxLength={300}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {uploadStatus && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 space-y-1.5">
                <p className="text-xs font-semibold text-emerald-900">
                  {uploadStatus}
                </p>
                {uploadingKind && uploadPercent > 0 && (
                  <div className="w-full h-2 rounded-full bg-emerald-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-200"
                      style={{ width: `${uploadPercent}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 5. 課後心得 */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-rose-700">
                5. 練習心得與下次小目標（選填）
              </span>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="記下今天的呼吸節奏、內心感受，或下次想再微調的地方..."
                maxLength={2000}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center gap-2.5 pt-2 pb-2">
            <button
              type="button"
              onClick={handleCancel}
              className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving || uploadingKind !== null}
              className="flex-[1.6] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 py-3 text-sm font-bold text-white shadow-sm"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{saving ? '儲存中...' : initialEntry ? '儲存更新' : '儲存私密日記'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
