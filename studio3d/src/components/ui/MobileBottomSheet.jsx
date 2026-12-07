import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Orbit,
  Move,
  RotateCw,
  Scaling,
  Lock,
  Maximize2,
  Ruler,
  User,
  Grid3x3,
  Building2,
  PlusSquare,
  Sliders,
  Layers,
  Sun,
  Undo2,
  Redo2,
  Lightbulb,
  LightbulbOff,
} from 'lucide-react';
import { useSceneStore } from '../../store/useSceneStore.js';
import { VENUE_SCENES } from '../../constants/studioCatalog.js';
import LeftCatalogPanel from './LeftCatalogPanel.jsx';
import RightInspectorPanel from './RightInspectorPanel.jsx';

const MODE_PILLS = [
  { id: 'orbit', label: 'หมุนดู', icon: Orbit },
  { id: 'translate', label: 'เลื่อน', icon: Move },
  { id: 'rotate', label: 'หมุนแกน', icon: RotateCw },
  { id: 'scale', label: 'ย่อ-ขยาย', icon: Scaling },
];

const CAMERA_PRESETS = [
  { id: 'fit', label: 'พอดีจอ', icon: Maximize2 },
  { id: 'front', label: 'หน้าตรง' },
  { id: 'leftIso', label: 'ซ้าย' },
  { id: 'rightIso', label: 'ขวา' },
  { id: 'top', label: 'บน' },
];

const SHEET_TABS = [
  { id: 'add', label: 'เพิ่มของ', icon: PlusSquare },
  { id: 'inspect', label: 'ปรับค่า', icon: Sliders },
  { id: 'layers', label: 'เลเยอร์', icon: Layers },
  { id: 'room', label: 'ห้อง/ไฟ', icon: Sun },
];

export default function MobileBottomSheet({ onUploadPngFile, onNotify }) {
  const [detent, setDetent] = useState('closed'); // 'closed' | 'half' | 'full'
  const [activeTab, setActiveTab] = useState('add');
  const [viewportH, setViewportH] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight || 800 : 800
  );
  const [navH, setNavH] = useState(64);

  const isOpen = detent !== 'closed';
  const detentRef = useRef(detent);
  detentRef.current = detent;

  const sheetRef = useRef(null);
  const handleRef = useRef(null);
  const pillRef = useRef(null);
  const bodyRef = useRef(null);
  const navRef = useRef(null);
  const dragStateRef = useRef(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef(null);

  const transformMode = useSceneStore((s) => s.transformMode);
  const lockFloorY = useSceneStore((s) => s.lockFloorY);
  const environment = useSceneStore((s) => s.environment);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedIds = useSceneStore((s) => s.selectedIds);
  const objects = useSceneStore((s) => s.objects);
  const objectCount = objects.length;
  const undoCount = useSceneStore((s) => s.undoStack.length);
  const redoCount = useSceneStore((s) => s.redoStack.length);

  const setTransformMode = useSceneStore((s) => s.setTransformMode);
  const setLockFloorY = useSceneStore((s) => s.setLockFloorY);
  const setEnvironment = useSceneStore((s) => s.setEnvironment);
  const setAllLightsEnabled = useSceneStore((s) => s.setAllLightsEnabled);
  const triggerCameraCommand = useSceneStore((s) => s.triggerCameraCommand);
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);

  const lightItems = objects.filter((o) => o && o.visible !== false && o.type === 'light');
  const activeBoardLeds = objects.filter(
    (o) => o && o.visible !== false && o.type === 'png_board' && o.props?.backlitLed?.enabled
  );
  const activeLightsCount = lightItems.filter((o) => o.props?.enabled !== false).length;
  const anyLightOn = activeLightsCount > 0 || activeBoardLeds.length > 0;
  const hasAnyLightControl =
    lightItems.length > 0 ||
    objects.some(
      (o) =>
        o &&
        o.type === 'png_board' &&
        (o.props?.backlitLed?.enabled || o.props?.backlitLed?._restorable)
    );

  // Responsive viewport & nav bar height measurement (handles iPad rotation)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const measure = () => {
      setViewportH(window.innerHeight || 800);
      const measuredNav = navRef.current?.offsetHeight;
      if (measuredNav && measuredNav > 0) {
        setNavH(measuredNav);
      }
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, []);

  const handleH = 30;
  const fullH = Math.max(320, Math.round(viewportH * 0.82));
  const halfH = Math.max(
    navH + handleH + 140,
    Math.min(fullH - 60, Math.round(viewportH * 0.52))
  );
  const closedOffsetY = Math.max(0, fullH - (navH + handleH));
  const halfOffsetY = Math.max(0, fullH - halfH);
  const fullOffsetY = 0;
  const targetOffsetY =
    detent === 'full' ? fullOffsetY : detent === 'half' ? halfOffsetY : closedOffsetY;

  const metricsRef = useRef({
    fullH,
    halfH,
    navH,
    handleH,
    closedOffsetY,
    halfOffsetY,
    fullOffsetY,
  });
  metricsRef.current = {
    fullH,
    halfH,
    navH,
    handleH,
    closedOffsetY,
    halfOffsetY,
    fullOffsetY,
  };

  const cleanupDragListeners = useCallback((moveFn, endFn) => {
    window.removeEventListener('pointermove', moveFn);
    window.removeEventListener('pointerup', endFn);
    window.removeEventListener('pointercancel', endFn);
  }, []);

  useEffect(() => {
    return () => {
      const st = dragStateRef.current;
      if (st) {
        if (st.rafId !== null) {
          window.cancelAnimationFrame(st.rafId);
          st.rafId = null;
        }
        if (st.moveFn && st.endFn) {
          cleanupDragListeners(st.moveFn, st.endFn);
        }
      }
      dragStateRef.current = null;
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
    };
  }, [cleanupDragListeners]);

  const beginSheetDrag = useCallback(
    (source) => (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!sheetRef.current) return;

      const existing = dragStateRef.current;
      if (existing) {
        if (existing.rafId !== null) {
          window.cancelAnimationFrame(existing.rafId);
          existing.rafId = null;
        }
        if (existing.moveFn && existing.endFn) {
          cleanupDragListeners(existing.moveFn, existing.endFn);
        }
        dragStateRef.current = null;
      }

      const { closedOffsetY: startClosedY, halfOffsetY: startHalfY, fullOffsetY: startFullY } =
        metricsRef.current;
      const startDetent = detentRef.current;
      const startOffsetY =
        startDetent === 'full'
          ? startFullY
          : startDetent === 'half'
            ? startHalfY
            : startClosedY;

      if (source === 'handle') {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore if unsupported
        }
      }

      const st = {
        source,
        pointerId: e.pointerId,
        captureEl: source === 'handle' ? e.currentTarget : null,
        startX: e.clientX,
        startY: e.clientY,
        lastY: e.clientY,
        lastTime: performance.now(),
        velocityY: 0,
        startDetent,
        startOffsetY,
        currentOffsetY: startOffsetY,
        moved: false,
        threshold: source === 'handle' ? 6 : 10,
        rafId: null,
        pendingY: startOffsetY,
        moveFn: null,
        endFn: null,
      };

      const handleMove = (ev) => {
        if (ev.pointerId !== st.pointerId) return;
        const dy = ev.clientY - st.startY; // positive = dragging DOWN, negative = dragging UP
        const dx = Math.abs(ev.clientX - st.startX);

        if (!st.moved) {
          if (source === 'nav' && dx > Math.abs(dy) && dx > 10) {
            // Horizontal gesture on nav; abort vertical sheet drag cleanly
            if (st.rafId !== null) {
              window.cancelAnimationFrame(st.rafId);
              st.rafId = null;
            }
            cleanupDragListeners(handleMove, handleEnd);
            dragStateRef.current = null;
            return;
          }
          if (Math.abs(dy) < st.threshold) return;
          st.moved = true;
          suppressClickRef.current = true;
          if (suppressTimerRef.current !== null) {
            window.clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = null;
          }
          // Direct DOM mutations — zero React re-renders during drag
          if (sheetRef.current) {
            sheetRef.current.style.transition = 'none';
            sheetRef.current.style.willChange = 'transform';
          }
          if (bodyRef.current) {
            bodyRef.current.style.visibility = 'visible';
            bodyRef.current.style.pointerEvents = 'none';
          }
          if (pillRef.current) {
            pillRef.current.style.backgroundColor = 'rgba(196, 181, 253, 0.85)';
          }
        }

        const { closedOffsetY: liveClosedOffsetY } = metricsRef.current;
        const now = performance.now();
        const dt = Math.max(1, now - st.lastTime);
        st.velocityY = (ev.clientY - st.lastY) / dt; // negative = flick UP, positive = flick DOWN
        st.lastY = ev.clientY;
        st.lastTime = now;

        const nextY = Math.max(0, Math.min(liveClosedOffsetY, st.startOffsetY + dy));
        st.currentOffsetY = nextY;
        st.pendingY = nextY;

        if (st.rafId === null) {
          st.rafId = window.requestAnimationFrame(() => {
            st.rafId = null;
            if (sheetRef.current) {
              sheetRef.current.style.transform = `translate3d(0, ${Math.round(st.pendingY)}px, 0)`;
            }
          });
        }
      };

      const handleEnd = (ev) => {
        if (ev.pointerId !== st.pointerId) return;
        if (st.rafId !== null) {
          window.cancelAnimationFrame(st.rafId);
          st.rafId = null;
        }
        cleanupDragListeners(handleMove, handleEnd);
        if (st.captureEl) {
          try {
            st.captureEl.releasePointerCapture?.(st.pointerId);
          } catch {
            // Ignore
          }
        }
        dragStateRef.current = null;

        if (!st.moved) {
          if (st.source === 'handle') {
            setDetent((prev) => (prev === 'closed' ? 'half' : 'closed'));
          }
          return;
        }

        const {
          closedOffsetY: cY,
          halfOffsetY: hY,
          fullOffsetY: fY,
        } = metricsRef.current;
        const { currentOffsetY, velocityY, startDetent: fromDetent } = st;
        const midHalfFull = (hY + fY) * 0.5;
        const midClosedHalf = (cY + hY) * 0.5;
        let nextDetent = fromDetent;

        if (velocityY < -0.38) {
          // Fast flick UP
          if (currentOffsetY <= midHalfFull || fromDetent === 'half') {
            nextDetent = 'full';
          } else {
            nextDetent = 'half';
          }
        } else if (velocityY > 0.38) {
          // Fast flick DOWN
          if (fromDetent === 'full' && currentOffsetY < hY * 1.15) {
            nextDetent = 'half';
          } else {
            nextDetent = 'closed';
          }
        } else if (fromDetent === 'closed') {
          if (currentOffsetY <= midHalfFull) {
            nextDetent = 'full';
          } else if (currentOffsetY <= cY - 40) {
            nextDetent = 'half';
          } else {
            nextDetent = 'closed';
          }
        } else {
          if (currentOffsetY <= midHalfFull) {
            nextDetent = 'full';
          } else if (currentOffsetY <= midClosedHalf) {
            nextDetent = 'half';
          } else {
            nextDetent = 'closed';
          }
        }

        const snapY = nextDetent === 'full' ? fY : nextDetent === 'half' ? hY : cY;
        if (sheetRef.current) {
          sheetRef.current.style.transition = '';
          sheetRef.current.style.willChange = '';
          sheetRef.current.style.transform = `translate3d(0, ${snapY}px, 0)`;
        }
        if (bodyRef.current) {
          bodyRef.current.style.visibility = '';
          bodyRef.current.style.pointerEvents = '';
        }
        if (pillRef.current) {
          pillRef.current.style.backgroundColor = '';
        }

        setDetent(nextDetent);
        suppressTimerRef.current = window.setTimeout(() => {
          suppressClickRef.current = false;
          suppressTimerRef.current = null;
        }, 60);
      };

      st.moveFn = handleMove;
      st.endFn = handleEnd;
      dragStateRef.current = st;

      window.addEventListener('pointermove', handleMove, { passive: true });
      window.addEventListener('pointerup', handleEnd);
      window.addEventListener('pointercancel', handleEnd);
    },
    [cleanupDragListeners]
  );

  const handleTabPress = (tabId) => {
    if (suppressClickRef.current) return;
    if (isOpen && activeTab === tabId) {
      setDetent('closed');
    } else {
      setActiveTab(tabId);
      if (!isOpen) {
        setDetent('half');
      }
    }
  };

  const hasSelection = Boolean(selectedId) || (Array.isArray(selectedIds) && selectedIds.length > 0);
  const activeVenueId = VENUE_SCENES[environment?.venueScene] ? environment.venueScene : 'none';
  const isVenueOn = activeVenueId !== 'none';

  const handleToggleVenue = () => {
    if (!isVenueOn) {
      const target =
        VENUE_SCENES[environment?.lastVenueScene] && environment.lastVenueScene !== 'none'
          ? environment.lastVenueScene
          : 'hotel_ballroom';
      setEnvironment({ venueScene: target, lastVenueScene: target });
      onNotify?.(`เปิดฉาก${VENUE_SCENES[target].label}แล้ว (เปลี่ยนแบบได้ในแท็บ ห้อง/ไฟ)`, 'info');
      return;
    }
    setEnvironment({ venueScene: 'none' });
    onNotify?.('ปิดฉากห้องจัดงานแล้ว (ประหยัดการ์ดจอ)', 'info');
  };

  const renderCameraPresets = (visibilityClass) => (
    <div
      className={`${visibilityClass} shrink-0 items-center gap-0.5 rounded-xl border border-white/12 bg-[#16131f]/95 p-0.5 shadow-md`}
    >
      {CAMERA_PRESETS.map((cam) => {
        const Icon = cam.icon;
        return (
          <button
            key={cam.id}
            type="button"
            onClick={() => triggerCameraCommand(cam.id)}
            className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] sm:text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 active:bg-violet-600/35 active:text-white"
          >
            {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 text-violet-300" /> : null}
            <span>{cam.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Top Floating Touch Control Strip (Zero Horizontal Page Overflow) */}
      <div className="pointer-events-none fixed inset-x-0 top-[3.35rem] z-30 flex flex-col gap-1.5 px-2.5 lg:hidden">
        {/* Row 1: Primary Editing Strip — Transform Modes + Tablet Camera Presets + Undo/Redo */}
        <div className="pointer-events-auto flex w-full items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 min-[680px]:flex-none">
            {/* Transform Mode Segmented Pill */}
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto no-scrollbar rounded-xl border border-white/12 bg-[#16131f]/95 p-0.5 shadow-lg min-[680px]:flex-none">
              {MODE_PILLS.map((mode) => {
                const Icon = mode.icon;
                const active = transformMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setTransformMode(mode.id)}
                    className={`flex h-8 flex-auto min-[680px]:flex-none shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 sm:px-2 text-[11px] sm:text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-violet-600 text-white shadow'
                        : 'text-slate-300 active:bg-white/10'
                    }`}
                  >
                    <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tablet Camera Presets (promoted into Row 1 empty space on >= 680px) */}
            {renderCameraPresets('hidden min-[680px]:flex')}
          </div>

          {/* Quick Undo / Redo Pill */}
          <div className="flex shrink-0 items-center rounded-xl border border-white/12 bg-[#16131f]/95 p-0.5 shadow-lg">
            <button
              type="button"
              onClick={undo}
              disabled={undoCount === 0}
              title="ย้อนกลับ (Ctrl+Z)"
              aria-label="ย้อนกลับ (Ctrl+Z)"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-white/10 active:bg-violet-600/35 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={redoCount === 0}
              title="ทำซ้ำ (Ctrl+Y / Ctrl+Shift+Z)"
              aria-label="ทำซ้ำ (Ctrl+Y / Ctrl+Shift+Z)"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-white/10 active:bg-violet-600/35 disabled:opacity-40"
            >
              <Redo2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>
        </div>

        {/* Row 2: Unified Smooth-Scrollable Camera Presets (Mobile) + Quick Scene Toggles Strip */}
        <div className="pointer-events-auto flex w-full items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {/* Mobile Camera Presets (< 680px) */}
          {renderCameraPresets('flex min-[680px]:hidden')}

          {/* Floor Y-Lock Toggle */}
          <button
            type="button"
            onClick={() => setLockFloorY(!lockFloorY)}
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] sm:text-xs font-semibold shadow-md transition-colors ${
              lockFloorY
                ? 'border-emerald-400/40 bg-emerald-600/25 text-emerald-200'
                : 'border-white/12 bg-[#16131f]/95 text-slate-300'
            }`}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>ล็อกพื้น</span>
          </button>

          {/* Dimensions Toggle */}
          <button
            type="button"
            onClick={() =>
              setEnvironment({ showDimensions: !environment?.showDimensions })
            }
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] sm:text-xs font-semibold shadow-md transition-colors ${
              environment?.showDimensions
                ? 'border-violet-400/40 bg-violet-600/25 text-violet-100'
                : 'border-white/12 bg-[#16131f]/95 text-slate-300'
            }`}
          >
            <Ruler className="h-3.5 w-3.5 shrink-0" />
            <span>เส้นขนาด</span>
          </button>

          {/* Human Reference Toggle */}
          <button
            type="button"
            onClick={() =>
              setEnvironment({ showHumanRef: !environment?.showHumanRef })
            }
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] sm:text-xs font-semibold shadow-md transition-colors ${
              environment?.showHumanRef
                ? 'border-violet-400/40 bg-violet-600/25 text-violet-100'
                : 'border-white/12 bg-[#16131f]/95 text-slate-300'
            }`}
          >
            <User className="h-3.5 w-3.5 shrink-0" />
            <span>หุ่นคน</span>
          </button>

          {/* Floor Grid Toggle */}
          <button
            type="button"
            onClick={() => setEnvironment({ showGrid: !environment?.showGrid })}
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] sm:text-xs font-semibold shadow-md transition-colors ${
              environment?.showGrid
                ? 'border-violet-400/40 bg-violet-600/25 text-violet-100'
                : 'border-white/12 bg-[#16131f]/95 text-slate-300'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5 shrink-0" />
            <span>ตาราง</span>
          </button>

          {/* Venue Scene Quick ON/OFF Toggle */}
          <button
            type="button"
            onClick={handleToggleVenue}
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] sm:text-xs font-semibold shadow-md transition-colors ${
              isVenueOn
                ? 'border-violet-400/40 bg-violet-600/25 text-violet-100'
                : 'border-white/12 bg-[#16131f]/95 text-slate-300'
            }`}
          >
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            <span>{isVenueOn ? VENUE_SCENES[activeVenueId].shortLabel : 'ฉากห้อง'}</span>
          </button>

          {/* Master All Lights Toggle */}
          {hasAnyLightControl ? (
            <button
              type="button"
              onClick={() => setAllLightsEnabled(!anyLightOn)}
              title={anyLightOn ? 'ปิดไฟทั้งหมดในฉาก' : 'เปิดไฟทั้งหมดในฉาก'}
              className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] sm:text-xs font-semibold shadow-md transition-colors ${
                anyLightOn
                  ? 'border-amber-400/40 bg-amber-500/25 text-amber-100'
                  : 'border-white/12 bg-[#16131f]/95 text-slate-300'
              }`}
            >
              {anyLightOn ? (
                <Lightbulb className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <LightbulbOff className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{anyLightOn ? 'ไฟเปิด' : 'ไฟปิด'}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* GPU-Accelerated Sliding Bottom Drawer (fixed height, translate3d only, zero backdrop-blur) */}
      <div
        ref={sheetRef}
        data-sheet-detent={detent}
        style={{
          height: `${fullH}px`,
          transform: `translate3d(0, ${targetOffsetY}px, 0)`,
          contain: 'layout style paint',
        }}
        className="fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-3xl border-t border-white/15 bg-[#171420] shadow-[0_-10px_36px_rgba(0,0,0,0.65)] transition-transform duration-200 ease-out lg:hidden"
      >
        {/* Draggable Grab Handle Row (drag up/down OR tap to toggle) */}
        <div
          ref={handleRef}
          role="button"
          tabIndex={0}
          onPointerDown={beginSheetDrag('handle')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setDetent((prev) => (prev === 'closed' ? 'half' : 'closed'));
            }
          }}
          aria-label={isOpen ? 'ลากลงหรือแตะเพื่อย่อแผงควบคุม' : 'ลากขึ้นหรือแตะเพื่อขยายแผงควบคุม'}
          title="ลากขึ้น-ลง หรือแตะเพื่อเปิด-ปิดลิ้นชัก"
          className="flex h-[30px] w-full shrink-0 cursor-grab select-none touch-none items-center justify-center active:cursor-grabbing"
        >
          <span
            ref={pillRef}
            className="h-[5px] w-12 rounded-full bg-white/35 transition-colors hover:bg-white/55"
          />
        </div>

        {/* Pre-mounted Active Tab Body (zero mount freeze on drag start) */}
        <div
          ref={bodyRef}
          aria-hidden={!isOpen}
          style={{ paddingBottom: `${(detent === 'half' ? halfOffsetY : 0) + navH}px` }}
          className={`min-h-0 flex-1 overflow-hidden ${isOpen ? '' : 'invisible pointer-events-none'}`}
        >
          {activeTab === 'add' ? (
            <LeftCatalogPanel
              forcedTab="catalog"
              onUploadPngFile={onUploadPngFile}
              onNotify={onNotify}
              onAfterAction={() => setDetent('closed')}
              className="h-full bg-transparent"
            />
          ) : null}

          {activeTab === 'inspect' ? (
            <RightInspectorPanel
              mode="selected"
              onUploadPngFile={onUploadPngFile}
              onNotify={onNotify}
              className="h-full bg-transparent"
            />
          ) : null}

          {activeTab === 'layers' ? (
            <LeftCatalogPanel
              forcedTab="layers"
              onUploadPngFile={onUploadPngFile}
              onNotify={onNotify}
              className="h-full bg-transparent"
            />
          ) : null}

          {activeTab === 'room' ? (
            <RightInspectorPanel
              mode="room"
              onUploadPngFile={onUploadPngFile}
              onNotify={onNotify}
              className="h-full bg-transparent"
            />
          ) : null}
        </div>
      </div>

      {/* Pinned Bottom 4-Tab Bar (Always Visible, touch-none prevents iPad Safari rubber-band hijack) */}
      <nav
        ref={navRef}
        onPointerDown={beginSheetDrag('nav')}
        aria-label="แถบเครื่องมือสตูดิโอ"
        className="fixed inset-x-0 bottom-0 z-[35] grid select-none touch-none grid-cols-4 gap-1 border-t border-white/10 bg-[#171420] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        {SHEET_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = isOpen && activeTab === tab.id;
          const showDot = tab.id === 'inspect' && hasSelection;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabPress(tab.id)}
              className={`relative flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-2xl px-1 text-[11px] font-semibold transition-colors ${
                isActive
                  ? 'bg-violet-600/25 text-violet-200 ring-1 ring-violet-400/40'
                  : 'text-slate-300 active:bg-white/10'
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4" />
                {showDot ? (
                  <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#171420]" />
                ) : null}
              </div>
              <span className="leading-none">
                {tab.id === 'layers' ? `${tab.label} (${objectCount})` : tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
