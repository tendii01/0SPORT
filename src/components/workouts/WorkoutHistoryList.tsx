'use client';

import React from 'react';
import { Calendar, Clock, Flame, Footprints, Gauge, History, Route, Trash2 } from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { getPersonaConfig } from '@/config/personas';
import { formatPace, getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type { PersonaId, WorkoutLog } from '@/types';

interface WorkoutHistoryListProps {
  personaId: PersonaId;
  workouts: WorkoutLog[];
  onDelete: (id: string) => void;
}

export function WorkoutHistoryList({
  personaId,
  workouts,
  onDelete,
}: WorkoutHistoryListProps) {
  const persona = getPersonaConfig(personaId);
  const hideJargon = persona.ui.hideTechnicalJargon;

  if (workouts.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-1">
        <p className="text-xs font-semibold text-slate-600">
          尚無運動紀錄
        </p>
        <p className="text-xs text-slate-400">
          完成上方紀錄後，本週完成度與安全紅線會自動即時計算。
        </p>
      </div>
    );
  }

  const latest = workouts[0];

  return (
    <CollapsibleSection
      title={`近期運動紀錄（共 ${workouts.length} 筆）`}
      subtitle={
        latest
          ? `最近：${latest.workoutDate} ${getIntensityLabel(
              latest.intensity,
              hideJargon
            )} ${latest.durationMinutes} 分`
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
        {workouts.map((w) => (
          <div
            key={w.id}
            className="rounded-2xl bg-slate-50/70 border border-slate-200/80 p-3.5 space-y-2"
          >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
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

          <div className="flex flex-wrap gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 border border-slate-200/80 px-2 py-1">
              <Clock className="w-3 h-3 text-slate-400" />
              {w.durationMinutes} 分鐘
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 border border-slate-200/80 px-2 py-1">
              <Flame className="w-3 h-3 text-amber-500" />
              RPE {w.rpe}/10
            </span>
            {w.steps !== null && w.steps !== undefined && w.steps > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 px-2 py-1 font-medium">
                <Footprints className="w-3 h-3" />
                {w.steps.toLocaleString()} 步
              </span>
            )}
            {!hideJargon && w.distanceKm !== null && w.distanceKm !== undefined && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 px-2 py-1 font-medium">
                <Route className="w-3 h-3" />
                {w.distanceKm} km
              </span>
            )}
            {!hideJargon && w.avgPaceSecPerKm && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 border border-slate-200/80 px-2 py-1">
                <Gauge className="w-3 h-3 text-slate-400" />
                {formatPace(w.avgPaceSecPerKm)}
              </span>
            )}
            </div>
          </div>
        ))}
      </div>
    </CollapsibleSection>
  );
}
