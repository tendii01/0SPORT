'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface CollapsibleSectionProps {
  id?: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

/**
 * 統一風格的輕量化可收合面板：
 * 預設僅顯示一行精簡標題、關鍵狀態徽章與摘要，點擊時再流暢展開詳細內容。
 */
export function CollapsibleSection({
  id,
  title,
  subtitle,
  icon,
  badge,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className = '',
  bodyClassName = '',
  children,
}: CollapsibleSectionProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <section
      id={id}
      className={`rounded-2xl bg-white border border-slate-200 overflow-hidden transition ${className}`}
    >
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        className="w-full flex items-center justify-between gap-2.5 px-4 py-3.5 text-left hover:bg-slate-50/80 active:bg-slate-100/70 transition"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && <span className="shrink-0">{icon}</span>}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{title}</p>
            {subtitle && (
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {badge}
          {isOpen ? (
            <ChevronUp className="w-5 h-5 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
          )}
        </div>
      </button>

      {isOpen && (
        <div
          className={`px-4 pb-4 pt-1 border-t border-slate-100 space-y-3 ${bodyClassName}`}
        >
          {children}
        </div>
      )}
    </section>
  );
}
