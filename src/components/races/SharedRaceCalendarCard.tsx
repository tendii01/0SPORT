'use client';

import React from 'react';
import Link from 'next/link';
import {
  Calendar,
  CalendarPlus,
  Clock,
  Download,
  ExternalLink,
  Flag,
  MapPin,
} from 'lucide-react';
import {
  buildGoogleCalendarUrl,
  buildRaceIcsContent,
  type CalendarShareableRace,
} from '@/lib/races/calendar';
import {
  buildGoogleMapsVenueUrl,
  getRaceCategoryShortLabel,
} from '@/lib/races/races';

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

export function SharedRaceCalendarCard({
  race,
}: {
  race: CalendarShareableRace | null;
}) {
  const handleDownloadIcs = () => {
    if (!race) return;
    const ics = buildRaceIcsContent(race);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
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

  if (!race) {
    return (
      <main className="min-h-dvh bg-slate-50 flex items-center justify-center px-5 py-8">
        <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-4 shadow-sm">
          <Flag className="w-8 h-8 text-slate-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">
            這組行事曆分享連結已失效
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            請確認連結是否完整，或請朋友重新從「最懂你的運動大師」分享賽事。
          </p>
          <Link
            href="/"
            className="inline-flex w-full items-center justify-center rounded-2xl bg-slate-900 text-white py-3 text-sm font-bold"
          >
            前往首頁
          </Link>
        </div>
      </main>
    );
  }

  const gcalUrl = buildGoogleCalendarUrl(race);
  const mapsUrl = buildGoogleMapsVenueUrl(race.venueName, race.venueAddress);

  return (
    <main className="min-h-dvh bg-slate-50 flex items-center justify-center px-5 py-8">
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 p-6 space-y-5 shadow-sm">
        <div className="flex items-center justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
            <Flag className="w-3.5 h-3.5 text-emerald-600" />
            <span>賽事行程分享 • 最懂你的運動大師</span>
          </span>
        </div>

        <div className="text-center space-y-2">
          <span className="inline-block rounded-full bg-amber-100 text-amber-900 px-3 py-0.5 text-xs font-bold">
            {getRaceCategoryShortLabel(race.category)}
            {race.distanceKm ? ` • ${race.distanceKm}K` : ''}
          </span>
          <h1 className="text-xl font-bold text-slate-900 leading-snug">
            {race.name}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-slate-700 font-medium">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-4 h-4 text-emerald-600" />
              {formatDateWithWeekday(race.raceDate)}
            </span>
            {race.startTime && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-4 h-4 text-indigo-600" />
                {race.startTime}
              </span>
            )}
          </div>
          {race.venueName && (
            <div className="pt-1">
              {mapsUrl ? (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-emerald-50 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-800 transition"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{race.venueName}</span>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                </a>
              ) : (
                <p className="text-xs text-slate-600">📍 {race.venueName}</p>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          <a
            href={gcalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white py-3.5 px-4 text-sm font-bold shadow-sm transition active:scale-[0.99]"
          >
            <CalendarPlus className="w-5 h-5 shrink-0" />
            <span>一鍵加入 Google 行事曆</span>
          </a>

          <button
            type="button"
            onClick={handleDownloadIcs}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 py-3 px-4 text-sm font-bold transition active:scale-[0.99]"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>加入 Apple／手機行事曆（.ics 含提醒）</span>
          </button>
        </div>

        <p className="text-xs text-center text-slate-500 leading-relaxed">
          若在 LINE 內建瀏覽器無法自動開啟 Google 行事曆，可點右上角「用預設瀏覽器開啟」，或直接點下方「.ics 含提醒」加入手機行事曆。
        </p>
      </div>
    </main>
  );
}
