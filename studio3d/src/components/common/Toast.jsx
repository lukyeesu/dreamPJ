import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';

const TONE_STYLES = {
  success: {
    icon: CheckCircle2,
    border: 'border-emerald-400/30',
    iconColor: 'text-emerald-400',
    glow: 'shadow-emerald-950/50',
  },
  info: {
    icon: Info,
    border: 'border-violet-400/30',
    iconColor: 'text-violet-300',
    glow: 'shadow-violet-950/50',
  },
  warning: {
    icon: AlertTriangle,
    border: 'border-amber-400/35',
    iconColor: 'text-amber-300',
    glow: 'shadow-amber-950/50',
  },
  error: {
    icon: XCircle,
    border: 'border-rose-400/35',
    iconColor: 'text-rose-400',
    glow: 'shadow-rose-950/50',
  },
};

function ToastItem({ item, onDismiss }) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.duration ?? 3200);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    remainingRef.current = item.duration ?? 3200;
  }, [item.id, item.duration]);

  useEffect(() => {
    if (paused) return undefined;
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onDismiss?.(item.id);
    }, Math.max(200, remainingRef.current));

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [paused, item.id, onDismiss]);

  const tone = TONE_STYLES[item.tone] || TONE_STYLES.info;
  const Icon = tone.icon;

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border ${tone.border} bg-[#1a1624]/92 px-3.5 py-2.5 text-sm text-slate-100 shadow-xl ${tone.glow} backdrop-blur-xl transition-all duration-200 max-w-[min(92vw,380px)]`}
    >
      <Icon className={`h-4 w-4 shrink-0 ${tone.iconColor}`} aria-hidden="true" />
      <p className="flex-1 leading-snug text-[13px] font-medium text-slate-100">
        {item.message}
      </p>
      <button
        type="button"
        onClick={() => onDismiss?.(item.id)}
        aria-label="ปิดการแจ้งเตือน"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export default function Toast({ toasts = [], toast = null, onDismiss }) {
  const list = toast ? [toast] : toasts;
  if (!list || list.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed left-1/2 top-[8.4rem] z-[70] flex -translate-x-1/2 flex-col items-center gap-2 px-3 lg:top-[4.25rem]"
    >
      {list.map((item) => (
        <ToastItem key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
