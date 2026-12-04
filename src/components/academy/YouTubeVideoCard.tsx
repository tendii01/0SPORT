'use client';

import React, { useState } from 'react';
import { ExternalLink, Play, Trash2 } from 'lucide-react';
import {
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  getYouTubeWatchUrl,
} from '@/lib/academy/videos';
import type { AcademyVideoItem } from '@/types';

interface YouTubeVideoCardProps {
  video: AcademyVideoItem;
  onRemove?: (video: AcademyVideoItem) => void;
  removing?: boolean;
}

export function YouTubeVideoCard({
  video,
  onRemove,
  removing = false,
}: YouTubeVideoCardProps) {
  const [playing, setPlaying] = useState(false);

  return (
    <article className="rounded-3xl bg-white border border-slate-200 overflow-hidden shadow-sm">
      {/* 16:9 輕量點擊載入 YouTube 播放器 */}
      <div className="relative aspect-video w-full bg-slate-900">
        {playing ? (
          <iframe
            src={getYouTubeEmbedUrl(video.youtubeId)}
            title={video.title}
            className="absolute inset-0 h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="group relative h-full w-full block text-left"
            aria-label={`播放影片：${video.title}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={getYouTubeThumbnailUrl(video.youtubeId)}
              alt={video.title}
              loading="lazy"
              className="h-full w-full object-cover opacity-90 group-hover:opacity-100 transition"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/15 to-transparent" />

            {/* 中央播放鍵 */}
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-rose-600/95 text-white shadow-lg group-hover:scale-105 transition">
                <Play className="w-6 h-6 fill-current ml-0.5" />
              </span>
            </div>

            {/* 左上角精選／自訂標記，右下角時長 */}
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold backdrop-blur-sm ${
                  video.isCustom
                    ? 'bg-indigo-600/90 text-white'
                    : 'bg-slate-900/75 text-white'
                }`}
              >
                {video.isCustom ? '自訂收藏' : '精選教學'}
              </span>
            </div>

            {video.durationLabel && (
              <span className="absolute bottom-2.5 right-2.5 rounded-lg bg-slate-950/80 px-2 py-0.5 text-xs font-bold text-white">
                {video.durationLabel}
              </span>
            )}
          </button>
        )}
      </div>

      {/* 影片資訊與操作列 */}
      <div className="p-3.5 space-y-2">
        <div className="space-y-1">
          <h4 className="text-sm font-bold text-slate-900 leading-snug">
            {video.title}
          </h4>
          <p className="text-xs font-semibold text-slate-500">
            頻道：{video.channel}
          </p>
        </div>

        {video.description && (
          <p className="text-xs text-slate-600 leading-relaxed">
            {video.description}
          </p>
        )}

        <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
          <a
            href={getYouTubeWatchUrl(video.youtubeId)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>在 YouTube 開啟</span>
          </a>

          {onRemove && (
            <button
              type="button"
              disabled={removing}
              onClick={() => onRemove(video)}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-rose-50 hover:text-rose-700 px-2.5 py-1 text-xs font-semibold text-slate-600 transition disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>移除</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
