import React from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';

const LoadingOverlay = ({ message, submessage = 'กรุณารอสักครู่...' } = {}) => {
  if (typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={message || 'กำลังบันทึกข้อมูล'}
      className="fixed inset-0 z-[100] bg-white/60 backdrop-blur-[2px] flex items-center justify-center animate-in fade-in duration-200"
    >
      <div className="flex flex-col items-center gap-3.5 bg-white px-8 py-7 rounded-3xl shadow-2xl border border-slate-100">
        <Loader2
          aria-hidden="true"
          className="w-10 h-10 text-indigo-600 animate-spin"
        />
        <div className="text-center">
          <p className="text-slate-800 font-bold text-base">
            {message || 'กำลังประมวลผล'}
          </p>
          {submessage && (
            <p className="text-slate-500 text-sm mt-0.5">{submessage}</p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default LoadingOverlay;
