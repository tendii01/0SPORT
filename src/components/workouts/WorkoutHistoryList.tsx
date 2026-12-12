'use client';

import React, { useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Clock,
  Flame,
  Footprints,
  Gauge,
  History,
  Loader2,
  Plus,
  Route,
  Trash2,
  X,
} from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { getPersonaConfig } from '@/config/personas';
import { compressRaceImage } from '@/lib/races/image-compress';
import { formatPace, getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type { PersonaId, RaceMediaItem, WorkoutLog } from '@/types';

const MAX_WORKOUT_PHOTOS = 10;

interface WorkoutHistoryListProps {
  personaId: PersonaId;
  workouts: WorkoutLog[];
  isGuest?: boolean;
  onDelete: (id: string) => void;
  onWorkoutUpdated?: (updated: WorkoutLog) => void;
}

export function WorkoutHistoryList({
  personaId,
  workouts,
  isGuest = false,
  onDelete,
  onWorkoutUpdated,
}: WorkoutHistoryListProps) {
  const persona = getPersonaConfig(personaId);
  const hideJargon = persona.ui.hideTechnicalJargon;

  const [uploadingWorkoutId, setUploadingWorkoutId] = useState<string | null>(
    null
  );
  const [uploadStatus, setUploadStatus] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const activeTargetWorkoutRef = useRef<WorkoutLog | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenPhotoPicker = (workout: WorkoutLog) => {
    if (isGuest || uploadingWorkoutId) return;
    activeTargetWorkoutRef.current = workout;
    fileInputRef.current?.click();
  };

  const handleAttachPhotosToWorkout = async (files: File[]) => {
    const workout = activeTargetWorkoutRef.current;
    if (!workout || files.length === 0) return;

    const currentPaths = workout.photoPaths ?? [];
    const remaining = MAX_WORKOUT_PHOTOS - currentPaths.length;
    if (remaining <= 0) {
      setUploadStatus((prev) => ({
        ...prev,
        [workout.id]: `此筆紀錄已達最多 ${MAX_WORKOUT_PHOTOS} 張照片上限`,
      }));
      return;
    }

    const batch = files.slice(0, remaining);
    setUploadingWorkoutId(workout.id);
    setUploadStatus((prev) => ({
      ...prev,
      [workout.id]: `正在壓縮並上傳 ${batch.length} 張照片...`,
    }));

    const uploadedItems: RaceMediaItem[] = [];
    let lastErr = '';

    try {
      for (let i = 0; i < batch.length; i += 1) {
        if (batch.length > 1) {
          setUploadStatus((prev) => ({
            ...prev,
            [workout.id]: `正在上傳第 ${i + 1} / ${batch.length} 張照片...`,
          }));
        }
        try {
          const compressed = await compressRaceImage(batch[i], {
            maxDimension: 1920,
            quality: 0.86,
          });
          const formData = new FormData();
          formData.append('file', compressed.file);
          formData.append('kind', 'workout');

          const res = await fetch('/api/races/media', {
            method: 'POST',
            body: formData,
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || '照片上傳失敗');
          uploadedItems.push({ path: data.path, signedUrl: data.signedUrl });
        } catch (err) {
          lastErr = err instanceof Error ? err.message : '部分照片上傳失敗';
        }
      }

      if (uploadedItems.length > 0) {
        const nextPaths = [
          ...currentPaths,
          ...uploadedItems.map((u) => u.path),
        ].slice(0, MAX_WORKOUT_PHOTOS);

        const patchRes = await fetch('/api/workouts', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: workout.id, photoPaths: nextPaths }),
        });
        const patchData = await patchRes.json();
        if (!patchRes.ok || !patchData.workout) {
          // 清理未寫入成功的暫存檔
          for (const item of uploadedItems) {
            void fetch(
              `/api/races/media?path=${encodeURIComponent(item.path)}`,
              { method: 'DELETE' }
            );
          }
          throw new Error(patchData.error || '更新照片清單失敗');
        }

        onWorkoutUpdated?.(patchData.workout as WorkoutLog);
        setUploadStatus((prev) => ({
          ...prev,
          [workout.id]: `✅ 已新增 ${uploadedItems.length} 張照片（社群發文時 AI 會同步參考！）`,
        }));
      } else if (lastErr) {
        setUploadStatus((prev) => ({
          ...prev,
          [workout.id]: lastErr,
        }));
      }
    } catch (err) {
      setUploadStatus((prev) => ({
        ...prev,
        [workout.id]: err instanceof Error ? err.message : '照片更新失敗',
      }));
    } finally {
      setUploadingWorkoutId(null);
      activeTargetWorkoutRef.current = null;
    }
  };

  const handleRemoveSavedPhoto = async (
    workout: WorkoutLog,
    pathToRemove: string
  ) => {
    if (isGuest || uploadingWorkoutId) return;
    const nextPaths = (workout.photoPaths ?? []).filter(
      (p) => p !== pathToRemove
    );
    const nextShared = (workout.sharedPhotoPaths ?? []).filter(
      (p) => p !== pathToRemove
    );
    setUploadingWorkoutId(workout.id);
    try {
      const res = await fetch('/api/workouts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: workout.id,
          photoPaths: nextPaths,
          sharedPhotoPaths: nextShared,
        }),
      });
      const data = await res.json();
      if (res.ok && data.workout) {
        onWorkoutUpdated?.(data.workout as WorkoutLog);
      }
    } finally {
      setUploadingWorkoutId(null);
    }
  };

  const handleTogglePhotoShare = async (
    workout: WorkoutLog,
    photoPath: string
  ) => {
    if (isGuest || uploadingWorkoutId) return;
    const currentShared = workout.sharedPhotoPaths ?? [];
    const willShare = !currentShared.includes(photoPath);
    const nextShared = willShare
      ? [...currentShared, photoPath]
      : currentShared.filter((p) => p !== photoPath);

    setUploadingWorkoutId(workout.id);
    setUploadStatus((prev) => ({ ...prev, [workout.id]: '' }));
    try {
      const res = await fetch('/api/workouts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: workout.id,
          sharedPhotoPaths: nextShared,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.workout) {
        throw new Error(data.error || '更新照片分享設定失敗');
      }
      onWorkoutUpdated?.(data.workout as WorkoutLog);
      setUploadStatus((prev) => ({
        ...prev,
        [workout.id]: willShare
          ? '👥 已將該張照片設為分享給運動夥伴'
          : '🔒 已將該張照片改回僅自己可見',
      }));
    } catch (err) {
      setUploadStatus((prev) => ({
        ...prev,
        [workout.id]: err instanceof Error ? err.message : '更新失敗',
      }));
    } finally {
      setUploadingWorkoutId(null);
    }
  };

  if (workouts.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-1">
        <p className="text-xs font-semibold text-slate-600">尚無運動紀錄</p>
        <p className="text-xs text-slate-400">
          完成上方紀錄後，本週完成度與安全紅線會自動即時計算。
        </p>
      </div>
    );
  }

  const latest = workouts[0];

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (list.length > 0) void handleAttachPhotosToWorkout(list);
        }}
      />

      <CollapsibleSection
        title={`近期運動紀錄（共 ${workouts.length} 筆）`}
        subtitle={
          latest
            ? `最近：${latest.workoutDate} ${getIntensityLabel(
                latest.intensity,
                hideJargon
              )} ${latest.durationMinutes} 分${
                (latest.photoUrls?.length ?? 0) > 0
                  ? `・📸 ${latest.photoUrls?.length} 張`
                  : ''
              }`
            : undefined
        }
        icon={<History className="w-4 h-4 text-slate-600" />}
        badge={
          <span className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-bold">
            {workouts.length} 筆
          </span>
        }
        defaultOpen={false}
      >
        <div className="space-y-2.5 pt-2">
          {workouts.map((w) => {
            const photoUrls = w.photoUrls ?? [];
            const photoCount = Math.max(
              photoUrls.length,
              w.photoPaths?.length ?? 0
            );
            const isBusy = uploadingWorkoutId === w.id;
            const statusText = uploadStatus[w.id];

            return (
              <div
                key={w.id}
                className="rounded-2xl bg-slate-50/70 border border-slate-200/80 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">
                        {getIntensityLabel(w.intensity, hideJargon)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Calendar className="w-3 h-3" />
                        {w.workoutDate}
                      </span>
                    </div>
                    {w.notes && (
                      <p className="text-xs text-slate-500 mt-1">{w.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isGuest && photoCount < MAX_WORKOUT_PHOTOS && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenPhotoPicker(w)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 px-2 py-1 text-xs font-bold text-slate-700 transition disabled:opacity-60"
                        title="新增今日運動照片（最多 10 張）"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                        ) : (
                          <Plus className="w-3 h-3 text-emerald-600" />
                        )}
                        <Camera className="w-3 h-3 text-emerald-600" />
                        <span>{photoCount}/{MAX_WORKOUT_PHOTOS}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(w.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                      title="刪除此筆紀錄"
                      aria-label="刪除紀錄"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200/80 px-2 py-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {w.durationMinutes} 分鐘
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200/80 px-2 py-1">
                    <Flame className="w-3 h-3 text-amber-500" />
                    RPE {w.rpe}/10
                  </span>
                  {w.steps !== null && w.steps !== undefined && w.steps > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 px-2 py-1 font-medium">
                      <Footprints className="w-3 h-3" />
                      {w.steps.toLocaleString()} 步
                    </span>
                  )}
                  {!hideJargon &&
                    w.distanceKm !== null &&
                    w.distanceKm !== undefined && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 px-2 py-1 font-medium">
                        <Route className="w-3 h-3" />
                        {w.distanceKm} km
                      </span>
                    )}
                  {!hideJargon && w.avgPaceSecPerKm && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200/80 px-2 py-1">
                      <Gauge className="w-3 h-3 text-slate-400" />
                      {formatPace(w.avgPaceSecPerKm)}
                    </span>
                  )}
                </div>

                {/* Workout Photos Grid (Per-Photo Share Toggle) */}
                {photoUrls.length > 0 && (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="grid grid-cols-3 gap-2">
                      {photoUrls.map((photo, idx) => {
                        const isShared = (w.sharedPhotoPaths ?? []).includes(
                          photo.path
                        );
                        return (
                          <div
                            key={photo.path}
                            className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-white"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  url: photo.signedUrl,
                                  caption: `${w.workoutDate} ${getIntensityLabel(
                                    w.intensity,
                                    hideJargon
                                  )} — 照片 ${idx + 1}`,
                                })
                              }
                              className="w-full h-full block"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={photo.signedUrl}
                                alt={`${w.workoutDate} 運動照片 ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            {!isGuest && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleRemoveSavedPhoto(w, photo.path)
                                  }
                                  className="absolute top-1 right-1 rounded-full bg-slate-900/75 text-white p-0.5"
                                  aria-label="移除照片"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleTogglePhotoShare(w, photo.path)
                                  }
                                  className={`absolute bottom-0 inset-x-0 py-1 text-[11px] font-bold text-center transition disabled:opacity-60 ${
                                    isShared
                                      ? 'bg-emerald-600/95 text-white'
                                      : 'bg-slate-900/75 text-slate-100'
                                  }`}
                                  title="點擊個別切換是否分享給運動夥伴"
                                >
                                  {isShared ? '👥 已分享' : '🔒 僅自己'}
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {statusText && (
                  <p className="text-xs font-semibold text-emerald-700">
                    {statusText}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </CollapsibleSection>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-4 gap-3"
          onClick={() => setLightbox(null)}
        >
          <div
            className="w-full max-w-lg space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 text-white">
              <p className="text-sm font-bold truncate">{lightbox.caption}</p>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="rounded-full bg-white/15 hover:bg-white/25 p-1.5 text-white"
                aria-label="關閉大圖"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox.url}
              alt={lightbox.caption}
              className="w-full max-h-[75dvh] object-contain rounded-2xl bg-black"
            />
          </div>
        </div>
      )}
    </>
  );
}
