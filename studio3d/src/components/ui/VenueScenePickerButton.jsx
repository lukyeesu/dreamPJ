import React, { useEffect, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Grid3x3 } from 'lucide-react';
import { useSceneStore } from '../../store/useSceneStore.js';
import { VENUE_SCENES } from '../../constants/studioCatalog.js';

export default function VenueScenePickerButton({ variant = 'topbar', onNotify }) {
  const environment = useSceneStore((s) => s.environment);
  const setEnvironment = useSceneStore((s) => s.setEnvironment);

  const activeId = VENUE_SCENES[environment?.venueScene] ? environment.venueScene : 'none';
  const activeVenue = VENUE_SCENES[activeId];
  const isVenueOn = activeId !== 'none';
  const showGrid = Boolean(environment?.showGrid);

  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 56, left: 8 });

  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      const target = e.target;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleResize = () => {
      setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [open]);

  const handleToggleOpen = () => {
    if (!open && triggerRef.current && typeof window !== 'undefined') {
      const rect = triggerRef.current.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - 264, rect.left));
      const top = Math.max(8, Math.min(window.innerHeight - 330, rect.bottom + 8));
      setMenuPos({ top, left });
    }
    setOpen((prev) => !prev);
  };

  const handleSelectVenue = (opt) => {
    if (opt.id === 'none') {
      setEnvironment({ venueScene: 'none' });
      onNotify?.('ปิดฉากห้องจัดงานแล้ว', 'info');
    } else {
      setEnvironment({ venueScene: opt.id, lastVenueScene: opt.id });
      onNotify?.(`เปลี่ยนเป็นฉาก${opt.label}แล้ว`, 'info');
    }
    setOpen(false);
  };

  const isCinema = variant === 'cinema';
  const triggerClassName = isCinema
    ? `flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
        isVenueOn
          ? 'border-violet-400/35 bg-violet-500/18 text-violet-200'
          : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-slate-200'
      }`
    : `flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
        isVenueOn
          ? 'bg-violet-500/25 text-violet-200'
          : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
      }`;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggleOpen}
        aria-haspopup="menu"
        aria-expanded={open}
        title="เลือกฉากห้องจัดงาน"
        className={triggerClassName}
      >
        <Building2 className="h-3.5 w-3.5 shrink-0" />
        <span className={isCinema ? '' : 'hidden 2xl:inline'}>
          {isVenueOn ? activeVenue.shortLabel : 'ฉากห้อง'}
        </span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="เลือกฉากห้องจัดงาน"
          style={{ top: menuPos.top, left: menuPos.left }}
          className="fixed z-[80] w-64 overflow-hidden rounded-2xl border border-white/12 bg-[#1c1826]/98 p-1.5 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-[11px] font-semibold text-slate-300">ฉากห้องจัดงาน</span>
            <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
              ปิดไว้เบาเครื่อง
            </span>
          </div>

          <div className="space-y-0.5">
            {Object.values(VENUE_SCENES).map((opt) => {
              const selected = activeId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => handleSelectVenue(opt)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'bg-violet-600/25 text-white'
                      : 'text-slate-200 hover:bg-violet-500/15'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                    style={{ backgroundColor: opt.swatch }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-slate-100">
                      {opt.label}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                      {opt.subtitle}
                    </span>
                  </span>
                  {selected ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="my-1.5 border-t border-white/10" />

          <button
            type="button"
            role="switch"
            aria-checked={showGrid}
            onClick={() => setEnvironment({ showGrid: !environment?.showGrid })}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]"
          >
            <span className="flex items-center gap-2 text-xs font-medium text-slate-200">
              <Grid3x3 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>แสดงเส้นตาราง (กริด)</span>
            </span>
            <span
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                showGrid ? 'bg-violet-600' : 'bg-white/15'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  showGrid ? 'translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        </div>
      ) : null}
    </>
  );
}
