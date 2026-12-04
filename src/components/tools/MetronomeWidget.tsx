'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, RotateCcw, Volume2 } from 'lucide-react';

interface MetronomeWidgetProps {
  defaultBpm?: number;
}

export function MetronomeWidget({ defaultBpm = 180 }: MetronomeWidgetProps) {
  const [bpm, setBpm] = useState<number>(defaultBpm);
  const [running, setRunning] = useState<boolean>(false);
  const [beatIndex, setBeatIndex] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const beatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const beatCountRef = useRef<number>(0);

  const playClick = (accent: boolean) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1050 : 780, now);

    gain.gain.setValueAtTime(accent ? 0.35 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.05);
  };

  const stopMetronome = () => {
    if (beatIntervalRef.current) {
      clearInterval(beatIntervalRef.current);
      beatIntervalRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    setRunning(false);
  };

  // 當 BPM 變動且正在播放時，無縫切換頻率
  useEffect(() => {
    if (!running) return;
    if (beatIntervalRef.current) {
      clearInterval(beatIntervalRef.current);
    }
    const intervalMs = Math.round(60000 / bpm);
    beatIntervalRef.current = setInterval(() => {
      beatCountRef.current = (beatCountRef.current + 1) % 4;
      const isAccent = beatCountRef.current === 0;
      playClick(isAccent);
      setBeatIndex(beatCountRef.current);
    }, intervalMs);

    return () => {
      if (beatIntervalRef.current) {
        clearInterval(beatIntervalRef.current);
      }
    };
  }, [bpm, running]);

  // 離開頁面時自動關閉音效避免背景持續響
  useEffect(() => {
    return () => {
      stopMetronome();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleToggle = () => {
    if (running) {
      stopMetronome();
      return;
    }

    // iOS Safari 規定必須在點擊事件內建立並 resume AudioContext
    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    if (!audioCtxRef.current && AudioCtxClass) {
      audioCtxRef.current = new AudioCtxClass();
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }

    beatCountRef.current = 0;
    setBeatIndex(0);
    playClick(true);
    setRunning(true);

    timerIntervalRef.current = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
  };

  const handleResetTimer = () => {
    stopMetronome();
    setElapsedSec(0);
    setBeatIndex(0);
  };

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="rounded-3xl bg-teal-50/90 border border-teal-200 p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Volume2 className="w-5 h-5 text-teal-700 shrink-0" />
          <span className="text-base font-bold text-teal-950">
            超慢跑 180 節拍器
          </span>
        </div>
        <span className="rounded-full bg-white border border-teal-200 px-2.5 py-0.5 text-xs font-bold text-teal-800">
          計時 {mins}:{secs}
        </span>
      </div>

      {/* BPM Control + Visual Beat Dots */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white border border-teal-200/80 px-3.5 py-3">
        <button
          type="button"
          onClick={() => setBpm((v) => Math.max(160, v - 5))}
          className="rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 p-2.5 text-slate-700"
          aria-label="減少 5 BPM"
        >
          <Minus className="w-4 h-4" />
        </button>

        <div className="text-center">
          <div className="text-2xl font-extrabold tracking-tight text-slate-900">
            {bpm}{' '}
            <span className="text-xs font-semibold text-slate-500">BPM</span>
          </div>
          <div className="flex items-center justify-center gap-1.5 mt-1.5">
            {[0, 1, 2, 3].map((dot) => (
              <span
                key={dot}
                className={`h-2.5 w-2.5 rounded-full transition-transform ${
                  running && beatIndex === dot
                    ? dot === 0
                      ? 'bg-teal-600 scale-125'
                      : 'bg-teal-400 scale-110'
                    : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setBpm((v) => Math.min(200, v + 5))}
          className="rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 p-2.5 text-slate-700"
          aria-label="增加 5 BPM"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggle}
          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold transition active:scale-[0.99] ${
            running
              ? 'bg-rose-600 hover:bg-rose-700 text-white'
              : 'bg-teal-600 hover:bg-teal-700 text-white'
          }`}
        >
          {running ? (
            <>
              <Pause className="w-4 h-4" />
              <span>暫停節拍器</span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              <span>開始 180 步頻節拍</span>
            </>
          )}
        </button>

        {elapsedSec > 0 && (
          <button
            type="button"
            onClick={handleResetTimer}
            className="rounded-2xl border border-teal-200 bg-white hover:bg-teal-50 p-3 text-teal-800"
            title="重設計時"
            aria-label="重設計時"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
      </div>

      <p className="text-xs text-teal-900/80 leading-relaxed">
        口訣：前腳掌輕落地、膝蓋微彎不僵硬、保持微笑不喘氣（iPhone 請確認側邊靜音鍵已關閉）。
      </p>
    </div>
  );
}
