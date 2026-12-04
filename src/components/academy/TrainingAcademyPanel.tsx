'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Brain,
  CheckCircle2,
  Droplets,
  Flame,
  Info,
  Sparkles,
  Utensils,
  XCircle,
} from 'lucide-react';
import { getPersonaKnowledgeBase } from '@/config/knowledge-base';
import { PERSONA_LIST, getPersonaConfig } from '@/config/personas';
import type { PersonaId } from '@/types';

interface TrainingAcademyPanelProps {
  currentPersonaId: PersonaId;
}

type AcademyTopic = 'training' | 'physiology' | 'nutrition';

export function TrainingAcademyPanel({
  currentPersonaId,
}: TrainingAcademyPanelProps) {
  const [selectedPersonaId, setSelectedPersonaId] =
    useState<PersonaId>(currentPersonaId);
  const [activeTopic, setActiveTopic] = useState<AcademyTopic>('training');

  useEffect(() => {
    setSelectedPersonaId(currentPersonaId);
  }, [currentPersonaId]);

  const persona = getPersonaConfig(selectedPersonaId);
  const kb = getPersonaKnowledgeBase(selectedPersonaId);
  const accent = persona.ui.accentColor;

  const activePillClass =
    accent === 'rose'
      ? 'bg-rose-600 text-white border-rose-600'
      : accent === 'indigo'
      ? 'bg-indigo-600 text-white border-indigo-600'
      : accent === 'sky'
      ? 'bg-sky-600 text-white border-sky-600'
      : accent === 'teal'
      ? 'bg-teal-600 text-white border-teal-600'
      : accent === 'amber'
      ? 'bg-amber-600 text-white border-amber-600'
      : 'bg-emerald-600 text-white border-emerald-600';

  const softBadgeClass =
    accent === 'rose'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : accent === 'indigo'
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : accent === 'sky'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : accent === 'teal'
      ? 'bg-teal-50 text-teal-700 border-teal-200'
      : accent === 'amber'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            專屬訓練學院
          </h2>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold shrink-0 ${softBadgeClass}`}
          >
            {persona.shortName}
          </span>
        </div>
        <p className="text-xs text-slate-500">
          訓練教學、運動生理學、跑後伸展與台灣外食補給指南（可自由切換瀏覽其他族群）
        </p>
      </div>

      {/* 6-Persona Cross-Browse Switcher */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-700">選擇瀏覽族群</span>
          {selectedPersonaId !== currentPersonaId && (
            <button
              type="button"
              onClick={() => setSelectedPersonaId(currentPersonaId)}
              className="font-semibold text-indigo-600 hover:underline"
            >
              切回我的族群
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PERSONA_LIST.map((p) => {
            const isSelected = p.id === selectedPersonaId;
            const isMine = p.id === currentPersonaId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPersonaId(p.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                  isSelected
                    ? activePillClass
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {p.shortName}
                {isMine ? ' ★' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Persona Intro Banner */}
      <div className={`rounded-2xl border p-3.5 text-xs leading-relaxed ${softBadgeClass}`}>
        <div className="flex items-start gap-2">
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="font-medium">{kb.intro}</p>
        </div>
      </div>

      {/* 3 Topic Sub-tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1.5">
        {(
          [
            { id: 'training', label: '訓練與伸展', icon: BookOpen },
            { id: 'physiology', label: '生理學原理', icon: Brain },
            { id: 'nutrition', label: '飲食與迷思', icon: Utensils },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTopic === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTopic(tab.id)}
              className={`flex items-center justify-center gap-1 rounded-xl py-2.5 px-2 text-xs font-bold transition ${
                active
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 訓練教學 ＋ 運動後必做伸展清單 */}
      {activeTopic === 'training' && (
        <div className="space-y-4">
          <div className="space-y-3">
            {kb.trainingGuides.map((guide, idx) => (
              <article
                key={guide.id}
                className="rounded-3xl bg-white border border-slate-200 p-4 space-y-2.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 leading-snug">
                    {idx + 1}. {guide.title}
                  </h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold shrink-0 ${softBadgeClass}`}
                  >
                    {guide.tag}
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  {guide.summary}
                </p>

                <ul className="space-y-1.5 pt-1">
                  {guide.steps.map((step, stepIdx) => (
                    <li
                      key={stepIdx}
                      className="flex items-start gap-2 text-xs text-slate-800 leading-relaxed"
                    >
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700 shrink-0 mt-0.5">
                        {stepIdx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>

                {guide.caution && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-2.5 flex items-start gap-2 text-xs text-amber-950 leading-relaxed">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{guide.caution}</span>
                  </div>
                )}
              </article>
            ))}
          </div>

          {/* 運動後伸展／放鬆動作清單 */}
          <section className="rounded-3xl bg-emerald-50/60 border border-emerald-200/80 p-4 space-y-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-950">
                <Flame className="w-4 h-4 text-emerald-600" />
                <h3>運動後必做伸展／放鬆清單</h3>
              </div>
              <p className="text-xs text-emerald-900/80">
                每次結束花 3–5 分鐘溫和伸展，維持微緊但不刺痛、深慢呼吸效果最佳
              </p>
            </div>

            <div className="space-y-2.5">
              {kb.postWorkoutStretches.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white border border-emerald-200/70 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-xs font-bold text-slate-900">
                      {item.name}
                    </h4>
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-bold shrink-0">
                      {item.duration}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-emerald-700">
                    放鬆部位：{item.targetArea}
                  </p>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {item.howTo}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: 運動生理學原理 */}
      {activeTopic === 'physiology' && (
        <div className="space-y-3">
          {kb.physiologyConcepts.map((concept) => (
            <article
              key={concept.id}
              className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm"
            >
              <div className="space-y-1.5">
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${softBadgeClass}`}
                >
                  {concept.badge}
                </span>
                <h3 className="text-sm font-bold text-slate-900 leading-snug">
                  {concept.title}
                </h3>
              </div>

              <p className="text-xs text-slate-800 leading-relaxed font-medium">
                {concept.summary}
              </p>

              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
                <p className="text-xs font-bold text-slate-700">為什麼這件事很重要？</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {concept.whyItMatters}
                </p>
              </div>

              <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/80 p-3 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <p className="text-xs text-indigo-950 leading-relaxed font-semibold">
                  實戰重點：{concept.takeaway}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* TAB 3: 飲食指南、台灣外食組合 ＋ 常見營養迷思破解 */}
      {activeTopic === 'nutrition' && (
        <div className="space-y-4">
          {/* 運動前 / 中 / 後 / 補水四原則 */}
          <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm">
            <div className="flex items-center gap-1.5">
              <Utensils className="w-4 h-4 text-sky-600" />
              <h3 className="text-sm font-bold text-slate-900">
                {persona.shortName} 飲食與補水四原則
              </h3>
            </div>

            <div className="space-y-2">
              <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3 space-y-1">
                <p className="text-xs font-bold text-slate-900">運動前怎麼吃</p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {kb.nutritionGuide.preWorkout}
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3 space-y-1">
                <p className="text-xs font-bold text-slate-900">運動中補給</p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {kb.nutritionGuide.duringWorkout}
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3 space-y-1">
                <p className="text-xs font-bold text-slate-900">運動後修復</p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {kb.nutritionGuide.postWorkout}
                </p>
              </div>

              <div className="rounded-2xl bg-sky-50/80 border border-sky-200/80 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
                  <Droplets className="w-3.5 h-3.5 text-sky-600" />
                  <span>補水與電解質公式</span>
                </div>
                <p className="text-xs text-sky-950/90 leading-relaxed">
                  {kb.nutritionGuide.hydration}
                </p>
              </div>
            </div>
          </section>

          {/* 台灣超商／日常快速搭配範例 */}
          <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">
              台灣日常／超商外食搭配範例
            </h3>
            <div className="space-y-2.5">
              {kb.nutritionGuide.taiwanQuickCombos.map((combo, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl bg-emerald-50/60 border border-emerald-200/70 p-3 space-y-1"
                >
                  <p className="text-xs font-bold text-emerald-900">
                    {combo.timing}
                  </p>
                  <p className="text-xs font-bold text-slate-900">
                    {combo.example}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {combo.benefit}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 台灣常見運動營養迷思破解 */}
          <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-slate-900">
                台灣常見運動營養迷思破解
              </h3>
              <p className="text-xs text-slate-500">
                避開越吃越累、或不小心抵銷運動成果的常見誤區
              </p>
            </div>

            <div className="space-y-2.5">
              {kb.nutritionGuide.myths.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 overflow-hidden"
                >
                  <div className="bg-rose-50/80 px-3.5 py-2.5 flex items-start gap-2">
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <p className="text-xs font-bold text-rose-950 leading-snug">
                      迷思：{item.myth}
                    </p>
                  </div>
                  <div className="bg-white px-3.5 py-2.5 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-700 leading-relaxed">
                      <strong className="text-emerald-800">正解：</strong>
                      {item.fact}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 溫和營養免責提醒 */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 flex items-start gap-2 text-xs text-slate-500 leading-relaxed">
            <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              本頁與 AI 復盤之飲食建議僅供一般健康族群運動營養參考；若有糖尿病、腎臟疾病、心血管用藥或特殊醫療飲食限制，請務必遵照醫師與專業營養師指示。
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
