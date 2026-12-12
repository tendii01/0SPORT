'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { ExtendedDailyDecision } from '@/lib/rules-engine/evaluate';
import { renderSocialShareCardPng } from '@/lib/share/render-card';
import {
  buildSocialSharePost,
  buildThreadsIntentUrl,
  computeSixAxisRadarMetrics,
  type ShareCardMode,
  type ShareCardTheme,
  type SharePlatform,
  type ShareTone,
} from '@/lib/share/social-card';
import type { DailyCheckin, UserProfile, WorkoutLog } from '@/types';

interface SocialShareStudioModalProps {
  profile: UserProfile;
  recentWorkouts: WorkoutLog[];
  recentCheckins: DailyCheckin[];
  decision: ExtendedDailyDecision;
  inviteCode?: string | null;
  initialMode?: ShareCardMode;
  isGuest?: boolean;
  onClose: () => void;
}

const TONE_ORDER: ShareTone[] = ['encouraging', 'casual', 'data_log'];
const TONE_LABELS: Record<ShareTone, string> = {
  encouraging: '溫暖鼓勵親友',
  casual: '輕鬆日常口氣',
  data_log: '專業數據戰報',
};

export function SocialShareStudioModal({
  profile,
  recentWorkouts,
  recentCheckins,
  decision,
  inviteCode,
  initialMode = 'weekly_radar',
  isGuest = false,
  onClose,
}: SocialShareStudioModalProps) {
  const latestWorkout = useMemo(
    () => recentWorkouts.find((w) => w.intensity !== 'rest') ?? null,
    [recentWorkouts]
  );

  // 收集當天（或最近一次運動當日）所有已上傳的照片供 AI 視覺潤飾貼文參考
  const referencePhotos = useMemo(() => {
    const targetDate = latestWorkout?.workoutDate;
    const seen = new Set<string>();
    const list: Array<{ path: string; signedUrl: string }> = [];

    const matchingWorkouts = targetDate
      ? recentWorkouts.filter((w) => w.workoutDate === targetDate)
      : recentWorkouts.slice(0, 1);

    for (const w of matchingWorkouts) {
      const urls = w.photoUrls ?? [];
      if (urls.length > 0) {
        for (const item of urls) {
          if (!seen.has(item.path)) {
            seen.add(item.path);
            list.push(item);
          }
        }
      } else if (w.photoPaths && w.photoPaths.length > 0) {
        for (const p of w.photoPaths) {
          if (!seen.has(p)) {
            seen.add(p);
            list.push({ path: p, signedUrl: '' });
          }
        }
      }
    }
    return list.slice(0, 10);
  }, [latestWorkout, recentWorkouts]);

  const [mode, setMode] = useState<ShareCardMode>(
    initialMode === 'latest_workout' && latestWorkout
      ? 'latest_workout'
      : 'weekly_radar'
  );
  const [theme, setTheme] = useState<ShareCardTheme>('midnight');
  const [platform, setPlatform] = useState<SharePlatform>('threads');
  const [tone, setTone] = useState<ShareTone>('encouraging');
  const [includeInviteLink, setIncludeInviteLink] = useState(
    Boolean(inviteCode)
  );

  const radar = useMemo(
    () =>
      computeSixAxisRadarMetrics({
        profile,
        recentWorkouts,
        recentCheckins,
        decision,
      }),
    [profile, recentWorkouts, recentCheckins, decision]
  );

  const autoPostText = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://sports.wsm.com.tw';
    return buildSocialSharePost({
      profile,
      radar,
      latestWorkout,
      mode,
      platform,
      tone,
      includeInviteLink,
      inviteCode,
      origin,
    });
  }, [
    profile,
    radar,
    latestWorkout,
    mode,
    platform,
    tone,
    includeInviteLink,
    inviteCode,
  ]);

  const [postText, setPostText] = useState(autoPostText);
  const [polishing, setPolishing] = useState(false);
  const [polishedByAi, setPolishedByAi] = useState(false);
  const [polishError, setPolishError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  useEffect(() => {
    setPostText(autoPostText);
    setPolishedByAi(false);
    setPolishError(null);
  }, [autoPostText]);

  const handlePolishWithPhotos = async () => {
    if (isGuest || polishing) return;
    setPolishing(true);
    setPolishError(null);
    try {
      const summaryParts: string[] = [];
      if (latestWorkout) {
        summaryParts.push(`日期：${latestWorkout.workoutDate}`);
        summaryParts.push(`運動時長：${latestWorkout.durationMinutes} 分鐘`);
        if (latestWorkout.distanceKm) {
          summaryParts.push(`距離：${latestWorkout.distanceKm} 公里`);
        }
        if (latestWorkout.steps) {
          summaryParts.push(`步數：${latestWorkout.steps.toLocaleString()} 步`);
        }
        if (latestWorkout.notes) {
          summaryParts.push(`本人心得備註：${latestWorkout.notes}`);
        }
      }

      const res = await fetch('/api/share/polish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draftText: postText,
          platform,
          tone,
          photoPaths: referencePhotos.slice(0, 4).map((p) => p.path),
          workoutSummary: summaryParts.join('｜'),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        polishedText?: string;
        analyzedPhotoCount?: number;
        error?: string;
      };
      if (!res.ok || !data.polishedText) {
        throw new Error(data.error || 'AI 潤飾失敗，請稍後再試');
      }

      setPostText(data.polishedText);
      setPolishedByAi(true);
      setActionToast(
        data.analyzedPhotoCount && data.analyzedPhotoCount > 0
          ? `✨ 已參考今日 ${data.analyzedPhotoCount} 張運動照片完成文案潤飾！`
          : '✨ 已由 AI 完成貼文語氣潤飾！'
      );
    } catch (err) {
      setPolishError(
        err instanceof Error ? err.message : 'AI 潤飾失敗，請稍後再試'
      );
    } finally {
      setPolishing(false);
    }
  };

  useEffect(() => {
    let active = true;
    setRendering(true);
    void renderSocialShareCardPng({
      profile,
      radar,
      latestWorkout,
      mode,
      theme,
    })
      .then(({ dataUrl, blob }) => {
        if (!active) return;
        setPreviewUrl(dataUrl);
        setCardBlob(blob);
      })
      .catch(() => {
        if (!active) return;
        setPreviewUrl(null);
        setCardBlob(null);
      })
      .finally(() => {
        if (active) setRendering(false);
      });

    return () => {
      active = false;
    };
  }, [profile, radar, latestWorkout, mode, theme]);

  const copyCaption = async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(postText);
      return true;
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = postText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        return true;
      } catch {
        return false;
      }
    }
  };

  const downloadImageFile = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `runsense-${mode}-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const isIosDevice =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent);

  const buildPngFile = (): File | null => {
    if (!cardBlob) return null;
    return new File(
      [cardBlob],
      `runsense-${mode}-${new Date().toISOString().slice(0, 10)}.png`,
      { type: 'image/png' }
    );
  };

  const canShareImageFile = (file: File | null): file is File => {
    if (!file || typeof navigator === 'undefined') return false;
    return (
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    );
  };

  /**
   * 儲存圖卡至手機相簿：
   * iOS / Android 若只傳 { files: [file] }（不混傳 text），系統選單會直接顯示「儲存影像」存進照片相簿！
   * 電腦版則直接下載至「下載項目」資料夾。
   */
  const handleSaveToAlbum = async () => {
    const file = buildPngFile();
    if (canShareImageFile(file)) {
      try {
        await navigator.share({ files: [file] });
        showToast('✅ 在選單點選「儲存影像」即可直接存進手機相簿！');
        return;
      } catch {
        return;
      }
    }

    downloadImageFile();
    showToast(
      isIosDevice
        ? '已存至 iPhone「檔案」App 的「下載項目」；若要存進「照片」相簿，請長按上方雷達圖並點「儲存到照片」👍'
        : '✅ 已下載高畫質 PNG 至電腦的「下載項目」資料夾！'
    );
  };

  const handleNativeShareWithImage = async () => {
    await copyCaption();
    const file = buildPngFile();
    if (canShareImageFile(file)) {
      try {
        // 僅傳遞圖片檔案，iOS 選單才會同時顯示「儲存影像」與 Threads／臉書／LINE；文案已自動複製到剪貼簿！
        await navigator.share({ files: [file] });
        showToast('✅ 貼文已複製到剪貼簿！選「儲存影像」可存相簿，或直接傳到 Threads／臉書再貼上文字');
        return;
      } catch {
        return;
      }
    }

    downloadImageFile();
    showToast('✅ 已下載圖卡至「下載項目」並複製貼文文字！打開 Threads／臉書直接貼文選圖即可');
  };

  const handlePostToThreads = async () => {
    await copyCaption();
    if (!isIosDevice) {
      downloadImageFile();
    }
    const url = buildThreadsIntentUrl(postText);
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast(
      isIosDevice
        ? '✅ 已帶入 Threads 貼文！請先長按上方圖卡（或點「存到手機相簿」）存進相簿，再於 Threads 選圖即可'
        : '✅ 已自動帶入 Threads 貼文並下載雷達圖卡至「下載項目」，在 Threads 選圖就能發出！'
    );
  };

  const handlePostToFacebook = async () => {
    await copyCaption();
    if (!isIosDevice) {
      downloadImageFile();
    }
    window.open('https://www.facebook.com/', '_blank', 'noopener,noreferrer');
    showToast(
      isIosDevice
        ? '✅ 已複製貼文！請先長按上方圖卡（或點「存到手機相簿」）存進相簿，進臉書貼上文字＋選圖即可'
        : '✅ 已複製貼文並下載雷達圖卡至「下載項目」！在臉書貼文框「貼上文字＋選圖」即可發出'
    );
  };

  const handleCycleTone = () => {
    const idx = TONE_ORDER.indexOf(tone);
    setTone(TONE_ORDER[(idx + 1) % TONE_ORDER.length]);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md max-h-[93dvh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600 shrink-0" />
            <h3 className="text-base font-bold text-slate-900">
              運動雷達圖卡與社群發文
            </h3>
          </div>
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
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Card Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('weekly_radar')}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                mode === 'weekly_radar'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              本週六維雷達圖
            </button>
            <button
              type="button"
              disabled={!latestWorkout}
              onClick={() => setMode('latest_workout')}
              className={`rounded-xl py-2 text-xs font-bold transition disabled:opacity-40 ${
                mode === 'latest_workout'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              最近單次完訓卡
            </button>
          </div>

          {/* Theme Pills */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-600">圖卡配色：</span>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'midnight', label: '夜跑黑' },
                  { id: 'sunrise', label: '晨光白' },
                  { id: 'forest', label: '森林綠' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`rounded-full px-3 py-1 text-xs font-bold border transition ${
                    theme === t.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Generated High-Res Image Preview */}
          <div className="space-y-1.5">
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 aspect-[4/5] flex items-center justify-center relative">
              {rendering || !previewUrl ? (
                <div className="flex flex-col items-center gap-2 text-slate-300 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                  <span>繪製高畫質 1080×1350 圖卡中...</span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="運動數據統計圖卡預覽"
                  className="w-full h-full object-contain"
                  style={{ WebkitTouchCallout: 'default' }}
                />
              )}
            </div>
            <p className="text-xs text-center text-slate-500">
              💡 手機直接<strong>長按上方圖卡 →「儲存到照片」</strong>，或點下方按鈕存進相簿
            </p>
          </div>

          {/* Social Post Editor (Threads / Facebook) */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5">
                <button
                  type="button"
                  onClick={() => setPlatform('threads')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    platform === 'threads'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Threads 風格
                </button>
                <button
                  type="button"
                  onClick={() => setPlatform('facebook')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    platform === 'facebook'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Facebook 風格
                </button>
              </div>

              <button
                type="button"
                onClick={handleCycleTone}
                className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-300 hover:bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 transition"
              >
                <RefreshCw className="w-3 h-3" />
                <span>語氣：{TONE_LABELS[tone]}</span>
              </button>
            </div>

            {/* Today's Workout Photos Reference + AI Photo-Aware Polish */}
            {!isGuest && (
              <div className="rounded-xl bg-white border border-emerald-200/80 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {referencePhotos.length > 0
                        ? `偵測到當日 ${referencePhotos.length} 張運動照片`
                        : '尚無當日照片（也可直接 AI 潤飾）'}
                    </span>
                  </span>

                  <div className="flex items-center gap-1.5">
                    {polishedByAi && (
                      <button
                        type="button"
                        onClick={() => {
                          setPostText(autoPostText);
                          setPolishedByAi(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2 py-1 text-xs font-semibold text-slate-700"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>還原</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={polishing}
                      onClick={() => void handlePolishWithPhotos()}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-2.5 py-1.5 text-xs font-bold text-white transition"
                    >
                      {polishing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {polishing
                          ? 'AI 看圖潤飾中...'
                          : referencePhotos.length > 0
                          ? '參考照片 AI 潤飾文案'
                          : 'AI 潤飾文案'}
                      </span>
                    </button>
                  </div>
                </div>

                {referencePhotos.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {referencePhotos.slice(0, 6).map((p, idx) =>
                      p.signedUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={p.path}
                          src={p.signedUrl}
                          alt={`當日照片 ${idx + 1}`}
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : null
                    )}
                    {referencePhotos.length > 6 && (
                      <span className="text-xs font-bold text-slate-500 px-1.5 shrink-0">
                        +{referencePhotos.length - 6}
                      </span>
                    )}
                  </div>
                )}

                {polishError && (
                  <p className="text-xs font-semibold text-rose-600">
                    {polishError}
                  </p>
                )}
              </div>
            )}

            <textarea
              rows={6}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 leading-relaxed focus:border-slate-900 focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2 flex-wrap">
              {inviteCode ? (
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={includeInviteLink}
                    onChange={(e) => setIncludeInviteLink(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>附帶我的邀請連結（揪親友動起來）</span>
                </label>
              ) : (
                <span className="text-xs text-slate-500">
                  文字可自由編修再發布
                </span>
              )}

              <button
                type="button"
                onClick={async () => {
                  await copyCaption();
                  showToast('✅ 已複製貼文文字！');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>只複製文字</span>
              </button>
            </div>
          </div>

          {actionToast && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{actionToast}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={rendering || !previewUrl}
              onClick={() => void handleNativeShareWithImage()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3.5 px-4 text-sm font-bold shadow-sm transition active:scale-[0.99]"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>分享雷達圖卡 ＋ 自動複製貼文（手機推薦）</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={rendering || !previewUrl}
                onClick={() => void handlePostToThreads()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white py-3 px-3 text-xs font-bold transition"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>帶字發 Threads</span>
              </button>
              <button
                type="button"
                disabled={rendering || !previewUrl}
                onClick={() => void handlePostToFacebook()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-3 px-3 text-xs font-bold transition"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>存圖並開 Facebook</span>
              </button>
            </div>

            <button
              type="button"
              disabled={rendering || !previewUrl}
              onClick={() => void handleSaveToAlbum()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 py-2.5 text-xs font-bold transition"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>存到手機相簿（點選「儲存影像」）／電腦下載</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
