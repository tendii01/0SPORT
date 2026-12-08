'use client';

import React, { useMemo } from 'react';
import { ChevronRight, Flag, MapPin, Trophy } from 'lucide-react';
import {
  computeRaceMilestoneStats,
  getDaysUntilRace,
  getRaceCategoryShortLabel,
} from '@/lib/races/races';
import { getTaipeiTodayDateString } from '@/lib/social/friends';
import type { RaceEvent } from '@/types';

interface RacesSummaryCardProps {
  races: RaceEvent[];
  loading?: boolean;
  onOpenRaces: (subTab: 'upcoming' | 'completed') => void;
}

export function RacesSummaryCard({
  races,
  loading = false,
  onOpenRaces,
}: RacesSummaryCardProps) {
  const todayStr = useMemo(() => getTaipeiTodayDateString(), []);

  const nextUpcoming = useMemo(() => {
    const list = races
      .filter((r) => r.status === 'upcoming')
      .sort((a, b) => a.raceDate.localeCompare(b.raceDate));
    // 優先顯示今日或未來最近一場，若皆已過期則顯示最後一場提醒轉完賽紀錄
    return list.find((r) => r.raceDate >= todayStr) ?? list[0] ?? null;
  }, [races, todayStr]);

  const stats = useMemo(() => computeRaceMilestoneStats(races), [races]);
  const daysLeft = nextUpcoming
    ? getDaysUntilRace(nextUpcoming.raceDate, todayStr)
    : null;

  return (
    <button
      type="button"
      onClick={() =>
        onOpenRaces(nextUpcoming ? 'upcoming' : stats.totalCompleted > 0 ? 'completed' : 'upcoming')
      }
      className="w-full text-left rounded-2xl bg-white hover:bg-slate-50/80 border border-slate-200 p-4 space-y-2.5 transition active:scale-[0.99]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            {nextUpcoming ? (
              <Flag className="w-4 h-4 text-amber-600" />
            ) : (
              <Trophy className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">
              賽事攻略與百馬紀錄牆
            </p>
            <p className="text-xs text-slate-500 truncate">
              {loading
                ? '讀取賽事資訊中...'
                : nextUpcoming
                ? `下一場：${nextUpcoming.name}`
                : stats.totalCompleted > 0
                ? `已累積完賽 ${stats.totalCompleted} 場（全馬 ${stats.fullCount} • 半馬 ${stats.halfCount}）`
                : 'AI 整理簡章停車導航 ＋ 百馬成績照片紀錄'}
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
      </div>

      {nextUpcoming && (
        <div className="rounded-xl bg-indigo-50/80 border border-indigo-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-indigo-950 truncate">
            <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="truncate">
              {nextUpcoming.venueName || nextUpcoming.name}（
              {getRaceCategoryShortLabel(nextUpcoming.category)}）
            </span>
          </span>
          <span className="rounded-full bg-indigo-600 text-white px-2 py-0.5 text-xs font-bold shrink-0">
            {daysLeft === null
              ? nextUpcoming.raceDate
              : daysLeft < 0
              ? '可轉完賽'
              : daysLeft === 0
              ? '今天開跑'
              : `倒數 ${daysLeft} 天`}
          </span>
        </div>
      )}

      {!nextUpcoming && stats.totalCompleted > 0 && (
        <div className="flex items-center justify-between text-xs text-amber-800 bg-amber-50 border border-amber-200/70 rounded-xl px-3 py-1.5 font-semibold">
          <span>🏅 累積里程 {stats.totalDistanceKm} km</span>
          <span>查看成績證明與相簿</span>
        </div>
      )}
    </button>
  );
}
