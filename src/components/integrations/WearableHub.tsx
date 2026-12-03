'use client';

import React, { useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Info,
  Loader2,
  RefreshCw,
  Watch,
} from 'lucide-react';
import { parseWearableActivityFile } from '@/lib/integrations/file-parser';
import { WEARABLE_PROVIDER_LIST } from '@/lib/integrations/providers';
import { addGuestWorkout, loadGuestWorkouts } from '@/lib/guest-data';
import { formatPace } from '@/lib/rules-engine/red-lines';
import type { ParsedWearableActivity, UserProfile, WorkoutLog } from '@/types';

interface WearableHubProps {
  profile: UserProfile;
  isGuest: boolean;
  onWorkoutsImported: (added: WorkoutLog[], fullGuestList?: WorkoutLog[]) => void;
}

export function WearableHub({
  profile,
  isGuest,
  onWorkoutsImported,
}: WearableHubProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const showStrava = process.env.NEXT_PUBLIC_ENABLE_STRAVA_LOGIN === 'true';
  const [syncingStrava, setSyncingStrava] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const persistParsedActivities = async (
    items: ParsedWearableActivity[]
  ): Promise<WorkoutLog[]> => {
    const saved: WorkoutLog[] = [];

    if (isGuest) {
      const existing = loadGuestWorkouts();
      const existingExtIds = new Set(
        existing.map((w) => w.stravaActivityId).filter(Boolean)
      );

      let latestList = existing;
      for (const item of items) {
        if (item.externalId && existingExtIds.has(item.externalId)) {
          continue;
        }
        const log: WorkoutLog = {
          id: `wearable-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userId: profile.id,
          workoutDate: item.workoutDate,
          intensity: item.intensity,
          durationMinutes: item.durationMinutes,
          rpe: item.rpe,
          distanceKm: item.distanceKm,
          avgPaceSecPerKm: item.avgPaceSecPerKm,
          avgHeartRate: item.avgHeartRate,
          stravaActivityId: item.externalId ?? null,
          notes: item.notes,
        };
        latestList = addGuestWorkout(log);
        saved.push(log);
      }
      onWorkoutsImported(saved, latestList);
      return saved;
    }

    for (const item of items) {
      const res = await fetch('/api/workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workoutDate: item.workoutDate,
          intensity: item.intensity,
          durationMinutes: item.durationMinutes,
          rpe: item.rpe,
          distanceKm: item.distanceKm,
          avgPaceSecPerKm: item.avgPaceSecPerKm,
          avgHeartRate: item.avgHeartRate,
          notes: item.notes,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        saved.push(data.workout as WorkoutLog);
      }
    }

    if (saved.length > 0) {
      onWorkoutsImported(saved);
    }
    return saved;
  };

  const handleConnectStravaOAuth = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    if (isGuest) {
      setStatusMessage(
        '訪客模式不需綁定真實帳號，建議直接使用下方「模擬 Strava 同步」或「Garmin / COROS 檔案匯入」體驗完整流程！'
      );
      return;
    }

    try {
      const res = await fetch('/api/integrations/strava/connect', {
        redirect: 'manual',
      });
      if (res.status === 503) {
        const data = await res.json();
        setErrorMessage(data.message);
        return;
      }
      window.location.href = '/api/integrations/strava/connect';
    } catch {
      window.location.href = '/api/integrations/strava/connect';
    }
  };

  const handleSyncStrava = async (demo: boolean) => {
    setSyncingStrava(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/integrations/strava/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demo }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Strava 同步失敗');
      }

      const activities = (data.activities ?? []) as ParsedWearableActivity[];
      if (demo || isGuest) {
        const added = await persistParsedActivities(activities);
        if (added.length === 0) {
          setStatusMessage('模擬活動先前皆已同步過，目前資料已為最新狀態。');
        } else {
          setStatusMessage(
            `已成功同步 ${added.length} 筆模擬活動（含 Garmin 與 COROS 跑步資料），週跑量與趨勢圖已即時更新！`
          );
        }
      } else {
        setStatusMessage(
          `已完成真實 Strava 同步，共匯入 ${data.syncedCount ?? 0} 筆新活動。`
        );
        window.location.reload();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '同步過程發生錯誤');
    } finally {
      setSyncingStrava(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportingFile(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const text = await file.text();
      const parsed = parseWearableActivityFile(file.name, text);
      await persistParsedActivities([parsed]);

      const paceStr = formatPace(parsed.avgPaceSecPerKm);
      const hrStr = parsed.avgHeartRate ? `・平均心率 ${parsed.avgHeartRate} bpm` : '';
      setStatusMessage(
        `已解析 ${file.name}：${parsed.workoutDate}・${parsed.distanceKm ?? '--'} km・${parsed.durationMinutes} 分（配速 ${paceStr}${hrStr}）`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '解析檔案失敗，請確認為有效的 .tcx 或 .gpx 檔'
      );
    } finally {
      setImportingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-4 shadow-sm">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Watch className="w-4 h-4 text-orange-500" />
          <h3 className="text-sm font-bold text-slate-900">
            {showStrava
              ? '穿戴裝置同步中心（Strava × Garmin × COROS）'
              : '穿戴裝置活動檔匯入（Garmin × COROS）'}
          </h3>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          {showStrava ? (
            <>
              一條 Strava 管線即可自動承接 Garmin / COROS / Apple Watch 活動，也支援直接匯入 Garmin / COROS 匯出的 <code>.tcx</code> / <code>.gpx</code> 檔案。
            </>
          ) : (
            <>
              支援直接匯入 Garmin Connect 或 COROS 匯出的 <code>.tcx</code> / <code>.gpx</code> 活動檔，自動解析距離、配速與平均心率。
            </>
          )}
        </p>
      </div>

      {/* Strava Action Row（僅於 NEXT_PUBLIC_ENABLE_STRAVA_LOGIN=true 時顯示） */}
      {showStrava && (
        <div className="rounded-2xl bg-orange-50/70 border border-orange-200/80 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-orange-600" />
              <span className="text-xs font-bold text-orange-950">
                Strava OAuth2 串接（推薦橋接 Garmin / COROS）
              </span>
            </div>
            <span className="rounded-full bg-white border border-orange-200 px-2 py-0.5 text-xs font-semibold text-orange-700">
              {profile.stravaConnected ? '已連結' : '可立即開通'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleConnectStravaOAuth}
              disabled={syncingStrava}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 active:scale-[0.99] transition py-2.5 px-3 text-xs font-bold text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{profile.stravaConnected ? '重新授權 Strava' : '連結 Strava'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSyncStrava(true)}
              disabled={syncingStrava}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-orange-100/60 border border-orange-300 active:scale-[0.99] transition py-2.5 px-3 text-xs font-bold text-orange-900"
            >
              {syncingStrava ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>模擬同步 3 筆活動</span>
            </button>
          </div>
        </div>
      )}

      {/* Garmin / COROS Direct File Import (.tcx / .gpx) */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <FileUp className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-bold text-slate-900">
              Garmin / COROS 活動檔直接匯入（免審核立即可用）
            </span>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            .tcx / .gpx
          </span>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          從 Garmin Connect 或 COROS Training Hub 匯出 <code>.tcx</code>（含完整心率與圈數）或 <code>.gpx</code> 檔案，系統自動解析距離、配速與平均心率並寫入紀錄。
        </p>

        <label
          className={`w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] transition py-3 text-xs font-bold text-white cursor-pointer ${
            importingFile ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/octet-stream,.tcx,.gpx"
            onChange={handleFileChange}
            disabled={importingFile}
            className="sr-only"
          />
          {importingFile ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>正在解析活動檔案...</span>
            </>
          ) : (
            <>
              <FileUp className="w-4 h-4" />
              <span>選擇 Garmin / COROS 的 .tcx 或 .gpx 檔案</span>
            </>
          )}
        </label>
      </div>

      {/* Platform Status Reference Cards */}
      {showStrava && (
        <div className="space-y-2">
          {WEARABLE_PROVIDER_LIST.filter((p) => p.id !== 'strava').map((provider) => (
            <div
              key={provider.id}
              className="rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  {provider.name}
                </span>
                <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 text-xs font-medium">
                  企業 API 審核預留・支援檔案匯入
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                {provider.bridgeNote}
              </p>
            </div>
          ))}
        </div>
      )}

      {statusMessage && (
        <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 leading-relaxed">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}
    </section>
  );
}
