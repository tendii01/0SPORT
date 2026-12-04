'use client';

import React from 'react';
import { BookOpen, ChevronRight } from 'lucide-react';
import { getPersonaConfig } from '@/config/personas';
import type { PersonaId } from '@/types';

interface AcademyEntryCardProps {
  personaId: PersonaId;
  onOpenAcademy: () => void;
}

export function AcademyEntryCard({
  personaId,
  onOpenAcademy,
}: AcademyEntryCardProps) {
  const persona = getPersonaConfig(personaId);
  const accent = persona.ui.accentColor;

  const iconBgClass =
    accent === 'rose'
      ? 'bg-rose-100 text-rose-700'
      : accent === 'indigo'
      ? 'bg-indigo-100 text-indigo-700'
      : accent === 'sky'
      ? 'bg-sky-100 text-sky-700'
      : accent === 'teal'
      ? 'bg-teal-100 text-teal-700'
      : accent === 'amber'
      ? 'bg-amber-100 text-amber-800'
      : 'bg-emerald-100 text-emerald-700';

  return (
    <button
      type="button"
      onClick={onOpenAcademy}
      className="w-full text-left rounded-3xl bg-white border border-slate-200 hover:border-slate-300 p-4 flex items-center justify-between gap-3 shadow-sm transition active:scale-[0.99]"
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl shrink-0 ${iconBgClass}`}
        >
          <BookOpen className="w-5 h-5" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-bold text-slate-900">
            {persona.shortName}・專屬訓練學院
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            核心視覺圖卡、YouTube 跟練影片、伸展清單與飲食迷思
          </p>
        </div>
      </div>
      <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
    </button>
  );
}
