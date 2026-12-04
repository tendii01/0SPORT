'use client';

import React, { useMemo } from 'react';
import { BarChart3, Flame, ShieldAlert, TrendingUp } from 'lucide-react';
import {
  getBodyPartOptionsForPersona,
  getPersonaConfig,
} from '@/config/personas';
import type { DailyCheckin, UserProfile, WorkoutLog } from '@/types';

interface TrendsPanelProps {
  profile: UserProfile;
  checkins: DailyCheckin[];
  workouts: WorkoutLog[];
}

function formatShortDate(dateStr: string): string {
  return dateStr.slice(5).replace('-', '/');
}

function getMondayOfDate(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function TrendsPanel({ profile, checkins, workouts }: TrendsPanelProps) {
  const persona = getPersonaConfig(profile.personaId);
  const isAdvanced = profile.personaId === 'advanced_runner';
  const isYoga = profile.personaId === 'yoga_mindful';
  const isWalking = profile.personaId === 'brisk_walking';
  const isSlowJog = profile.personaId === 'slow_jogging';
  const isStarter = profile.personaId === 'wellness_starter';
  const bodyParts = useMemo(
    () => getBodyPartOptionsForPersona(profile.personaId),
    [profile.personaId]
  );

  // 1. 計算近 4 週統計（本週 + 前 3 週）
  const weeklySeries = useMemo(() => {
    const thisMonday = getMondayOfDate(new Date());
    const weeks: {
      label: string;
      startIso: string;
      endIso: string;
      distanceKm: number;
      sessions: number;
      durationMinutes: number;
      steps: number;
    }[] = [];

    for (let w = 3; w >= 0; w--) {
      const start = new Date(thisMonday);
      start.setDate(thisMonday.getDate() - w * 7);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);

      const startIso = toIsoDate(start);
      const endIso = toIsoDate(end);

      let distanceKm = 0;
      let sessions = 0;
      let durationMinutes = 0;
      let steps = 0;

      for (const item of workouts) {
        const d = item.workoutDate.slice(0, 10);
        if (d >= startIso && d <= endIso) {
          if (item.intensity !== 'rest' && item.durationMinutes > 0) {
            sessions += 1;
          }
          durationMinutes += item.durationMinutes;
          if (typeof item.distanceKm === 'number') {
            distanceKm += item.distanceKm;
          }
          if (typeof item.steps === 'number') {
            steps += item.steps;
          }
        }
      }

      weeks.push({
        label: w === 0 ? '本週' : `${w}週前`,
        startIso,
        endIso,
        distanceKm: Math.round(distanceKm * 10) / 10,
        sessions,
        durationMinutes,
        steps,
      });
    }
    return weeks;
  }, [workouts]);

  const baselineKm =
    profile.baselineWeeklyKm ??
    Number(profile.onboardingAnswers.current_weekly_km ?? 40);
  const maxSafeWeeklyKm = Math.round(baselineKm * 1.1 * 10) / 10;
  const maxChartKm = Math.max(
    maxSafeWeeklyKm * 1.15,
    ...weeklySeries.map((w) => w.distanceKm),
    10
  );
  const maxChartSessions = Math.max(
    Number(profile.onboardingAnswers.weekly_days ?? 3) + 1,
    ...weeklySeries.map((w) => w.sessions),
    4
  );

  // 2. 近 7 天局部痠痛熱度矩陣
  const last7Days = useMemo(() => {
    const days: { date: string; short: string; checkin: DailyCheckin | null }[] =
      [];
    const byDate = new Map(checkins.map((c) => [c.checkinDate.slice(0, 10), c]));
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - i
      );
      const iso = toIsoDate(d);
      days.push({
        date: iso,
        short: i === 0 ? '今' : formatShortDate(iso).slice(3),
        checkin: byDate.get(iso) ?? null,
      });
    }
    return days;
  }, [checkins]);

  // 3. 近 6 筆訓練 RPE 負荷曲線
  const recentRpeList = useMemo(() => {
    return workouts
      .filter((w) => w.intensity !== 'rest')
      .slice(0, 6)
      .reverse();
  }, [workouts]);

  const heatColor = (score: number | undefined) => {
    if (!score || score === 0) return 'bg-slate-100 text-slate-300';
    if (score <= 2) return 'bg-emerald-100 text-emerald-700';
    if (score === 3) return 'bg-amber-200 text-amber-900 font-bold';
    return 'bg-rose-500 text-white font-bold';
  };

  return (
    <section className="space-y-4">
      {/* Chart 1: 4-Week Volume / Completion Trend */}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <TrendingUp
              className={`w-4 h-4 ${
                isAdvanced
                  ? 'text-indigo-600'
                  : isYoga
                  ? 'text-rose-500'
                  : 'text-emerald-600'
              }`}
            />
            <h3 className="text-sm font-bold text-slate-900">
              {isAdvanced
                ? '近 4 週跑量安全帶趨勢（+10% 紅線）'
                : isYoga
                ? '近 4 週瑜珈練習頻率與時長'
                : isWalking
                ? '近 4 週健走次數與步數趨勢'
                : isSlowJog
                ? '近 4 週超慢跑完成次數趨勢'
                : isStarter
                ? '近 4 週新手養成完成次數'
                : '近 4 週每週完成次數趨勢'}
            </h3>
          </div>
          {isAdvanced && (
            <span className="text-xs font-semibold text-rose-600">
              上限 {maxSafeWeeklyKm} km
            </span>
          )}
        </div>

        <div className="relative h-36 pt-4 pb-1 flex items-end justify-between gap-3">
          {/* +10% Red Line dashed reference for Advanced Runner */}
          {isAdvanced && (
            <div
              className="absolute left-0 right-0 border-t-2 border-dashed border-rose-400/80 pointer-events-none flex justify-end"
              style={{
                bottom: `${Math.min(
                  92,
                  Math.max(12, (maxSafeWeeklyKm / maxChartKm) * 100)
                )}%`,
              }}
            >
              <span className="-mt-4 bg-rose-50 text-rose-600 text-xs font-bold px-1.5 py-0.5 rounded">
                +10% 紅線 ({maxSafeWeeklyKm} km)
              </span>
            </div>
          )}

          {weeklySeries.map((wk) => {
            const rawVal = isAdvanced ? wk.distanceKm : wk.sessions;
            const maxVal = isAdvanced ? maxChartKm : maxChartSessions;
            const heightPct = Math.max(
              rawVal > 0 ? 12 : 4,
              Math.min(100, (rawVal / maxVal) * 100)
            );
            const overCap = isAdvanced && wk.distanceKm > maxSafeWeeklyKm;

            const barColor = overCap
              ? 'bg-rose-500'
              : isAdvanced
              ? 'bg-indigo-500'
              : isYoga
              ? 'bg-rose-400'
              : isWalking
              ? 'bg-sky-500'
              : isSlowJog
              ? 'bg-teal-500'
              : isStarter
              ? 'bg-amber-500'
              : 'bg-emerald-500';

            return (
              <div
                key={wk.startIso}
                className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end z-10"
              >
                <span className="text-xs font-bold text-slate-700">
                  {isAdvanced
                    ? `${wk.distanceKm}k`
                    : `${wk.sessions}次`}
                </span>
                <div className="w-full max-w-[44px] flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-xl transition-all duration-300 ${
                      rawVal > 0 ? barColor : 'bg-slate-100'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {wk.label}
                </span>
              </div>
            );
          })}
        </div>

        {!isAdvanced && (
          <div className="space-y-1 text-xs text-slate-500">
            <p>
              近 4 週累積總運動時間：
              <strong className="text-slate-800">
                {' '}
                {weeklySeries.reduce((acc, w) => acc + w.durationMinutes, 0)} 分鐘
              </strong>
            </p>
            {(isWalking || isStarter) &&
              weeklySeries.reduce((acc, w) => acc + w.steps, 0) > 0 && (
                <p>
                  近 4 週累積紀錄步數：
                  <strong className="text-sky-700">
                    {' '}
                    {weeklySeries
                      .reduce((acc, w) => acc + w.steps, 0)
                      .toLocaleString()}{' '}
                    步
                  </strong>
                </p>
              )}
          </div>
        )}
      </div>

      {/* Chart 2: 7-Day Local Soreness Heatmap */}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            <h3 className="text-sm font-bold text-slate-900">
              近 7 天局部痠痛熱度追蹤
            </h3>
          </div>
          <span className="text-xs text-slate-400">紅格 = ≥ 4 分紅線</span>
        </div>

        <div className="space-y-1.5">
          {/* Date header row */}
          <div className="grid grid-cols-[96px_repeat(7,1fr)] gap-1 items-center text-center">
            <span className="text-xs text-left text-slate-400">
              監測部位
            </span>
            {last7Days.map((d) => (
              <span
                key={d.date}
                className="text-xs font-semibold text-slate-500"
              >
                {d.short}
              </span>
            ))}
          </div>

          {bodyParts.map((part) => (
            <div
              key={part.value}
              className="grid grid-cols-[96px_repeat(7,1fr)] gap-1 items-center"
            >
              <span className="text-xs font-medium text-slate-700 truncate pr-1">
                {part.label.replace(/（.*）/, '')}
              </span>
              {last7Days.map((d) => {
                const score = d.checkin?.painMap?.[part.value];
                return (
                  <div
                    key={`${part.value}-${d.date}`}
                    className={`h-7 rounded-md flex items-center justify-center text-xs ${heatColor(
                      score
                    )}`}
                    title={`${d.date} ${part.label}: ${score ?? 0}/5`}
                  >
                    {score && score > 0 ? score : '·'}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Chart 3: Recent RPE Load Curve */}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-slate-900">
              近期 RPE 體感負荷變化（1–10）
            </h3>
          </div>
          <BarChart3 className="w-4 h-4 text-slate-300" />
        </div>

        {recentRpeList.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">
            尚無運動紀錄，完成第一次紀錄或同步後即自動繪製 RPE 負荷曲線。
          </p>
        ) : (
          <div className="h-28 flex items-end justify-between gap-2 pt-3">
            {recentRpeList.map((w) => {
              const pct = Math.max(14, (w.rpe / 10) * 100);
              const color =
                w.rpe >= 8
                  ? 'bg-rose-500'
                  : w.rpe >= 6
                  ? 'bg-amber-400'
                  : persona.ui.accentColor === 'rose'
                  ? 'bg-rose-400'
                  : 'bg-emerald-500';
              return (
                <div
                  key={w.id}
                  className="flex-1 flex flex-col items-center gap-1 h-full justify-end"
                >
                  <span className="text-xs font-bold text-slate-700">
                    {w.rpe}
                  </span>
                  <div className="w-full max-w-[32px] flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-lg ${color}`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-400">
                    {formatShortDate(w.workoutDate)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
