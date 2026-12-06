import React, { useEffect, useId } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title = 'ยืนยันการทำรายการ',
  description = '',
  confirmLabel = 'ยืนยัน',
  cancelLabel = 'ยกเลิก',
  tone = 'primary', // 'primary' | 'danger' | 'warning'
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const isDanger = tone === 'danger';
  const isWarning = tone === 'warning';

  const confirmBtnClass = isDanger
    ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/40'
    : isWarning
      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg shadow-amber-950/40'
      : 'bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-950/40';

  const iconWrapClass = isDanger
    ? 'bg-rose-500/15 text-rose-400 border-rose-400/25'
    : isWarning
      ? 'bg-amber-500/15 text-amber-300 border-amber-400/25'
      : 'bg-violet-500/15 text-violet-300 border-violet-400/25';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#191622] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-start gap-3.5 px-5 pt-5 pb-4">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconWrapClass}`}
          >
            {isDanger || isWarning ? (
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            ) : (
              <HelpCircle className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-semibold text-white">
              {title}
            </h2>
            {description ? (
              <p
                id={descId}
                className="mt-1.5 text-sm leading-relaxed text-slate-300"
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="ปิดหน้าต่าง"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2.5 border-t border-white/10 bg-[#14111b] px-5 pt-3.5 pb-safe sm:pb-3.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 flex-1 rounded-xl border border-white/12 bg-white/5 px-4 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`h-11 flex-1 rounded-xl px-4 text-sm font-semibold transition-colors ${confirmBtnClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
