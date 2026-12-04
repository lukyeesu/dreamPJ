import React, { useState, useEffect, useRef, useId } from 'react';
import { ShieldAlert, Clock, AlertTriangle } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

function formatCountdown(bannedUntil, nowMs) {
  if (!bannedUntil) return '';
  const target = new Date(bannedUntil).getTime();
  const diff = target - nowMs;

  if (diff <= 0) {
    return 'หมดระยะเวลาระงับแล้ว (กรุณาลองเข้าสู่ระบบใหม่อีกครั้ง)';
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);

  const parts = [];
  if (days > 0) parts.push(`${days} วัน`);
  if (hours > 0 || days > 0) parts.push(`${hours} ชั่วโมง`);
  parts.push(`${minutes} นาที`);
  parts.push(`${seconds} วินาที`);

  return parts.join(' ');
}

export default function BannedUserModal({
  isOpen,
  onClose,
  bannedUntil = null,
  isPermanent = false,
  reason = 'โปรดติดต่อหัวหน้างานหรือผู้ดูแลระบบ'
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useFocusTrap(dialogRef, isOpen);

  useEffect(() => {
    if (!isOpen || isPermanent || !bannedUntil) return undefined;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [isOpen, bannedUntil, isPermanent]);

  const timeLeftStr = !isOpen || isPermanent || !bannedUntil ? '' : formatCountdown(bannedUntil, nowMs);

  if (!isOpen) return null;

  const formattedEndDate = bannedUntil
    ? new Date(bannedUntil).toLocaleDateString('th-TH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }) + ' น.'
    : null;

  return (
    <div className="fixed inset-0 z-[300] bg-slate-900/70 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl sm:rounded-3xl p-6 sm:p-7 shadow-2xl border border-rose-100 text-center space-y-5 animate-scaleUp"
      >
        {/* Ban Icon Header */}
        <div className="mx-auto w-16 h-16 rounded-3xl bg-rose-50 text-rose-600 flex items-center justify-center ring-8 ring-rose-50/50 shadow-inner">
          <ShieldAlert className="w-8 h-8" aria-hidden="true" />
        </div>

        <div>
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black ${
            isPermanent ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
          }`}>
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            {isPermanent ? 'ระงับการใช้งานถาวร' : 'ระงับการใช้งานชั่วคราว'}
          </span>
          <h2 id={titleId} className="text-xl sm:text-2xl font-black text-slate-900 mt-2">
            บัญชีผู้ใช้ถูกระงับการใช้งาน
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 font-medium">
            ท่านถูกนำออกจากระบบและไม่สามารถเข้าใช้งานได้ในขณะนี้
          </p>
        </div>

        {/* Details Box */}
        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 text-left space-y-3 text-xs sm:text-sm">
          {!isPermanent && formattedEndDate && (
            <div>
              <span className="text-slate-600 font-bold block text-xs">สิ้นสุดการระงับเมื่อ:</span>
              <span className="font-bold text-slate-800 tabular-nums">{formattedEndDate}</span>
            </div>
          )}

          {!isPermanent && timeLeftStr && (
            <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200/60 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs font-bold text-amber-800 block">ระยะเวลาคงเหลือ:</span>
                <span className="font-black text-amber-900 font-mono tabular-nums text-xs">{timeLeftStr}</span>
              </div>
            </div>
          )}

          <div>
            <span className="text-slate-600 font-bold block text-xs">เหตุผลการระงับ:</span>
            <span className="font-bold text-rose-700 block mt-0.5">
              {reason || 'โปรดติดต่อหัวหน้างานหรือผู้ดูแลระบบเพื่อขอข้อมูลเพิ่มเติม'}
            </span>
          </div>

          <div className="text-xs text-slate-500 pt-2 border-t border-slate-200/60">
            💡 หากต้องการขอเปิดใช้งานบัญชี หรือมีข้อสงสัย กรุณาติดต่อหัวหน้างานหรือผู้ดูแลระบบร้าน
          </div>
        </div>

        {/* Dismiss Button */}
        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 px-5 bg-slate-900 hover:bg-slate-800 border border-transparent active:scale-[0.98] text-white rounded-xl font-bold text-sm transition shadow-sm cursor-pointer inline-flex items-center justify-center"
        >
          รับทราบ
        </button>
      </div>
    </div>
  );
}
