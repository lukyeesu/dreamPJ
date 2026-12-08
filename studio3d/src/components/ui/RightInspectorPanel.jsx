import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sliders,
  Upload,
  ArrowDownToLine,
  Copy,
  Lock,
  Unlock,
  Trash2,
  Plus,
  ChevronDown,
  ChevronRight,
  Save,
  Download,
  FolderUp,
  Sun,
  Sparkles,
  Link2,
  Link2Off,
  Layers,
  RotateCcw,
  Scaling,
  Lightbulb,
  LightbulbOff,
  Move,
  RotateCw,
  X,
} from 'lucide-react';
import {
  ENVIRONMENT_PRESETS,
  VENUE_SCENES,
  BOARD_MATERIALS,
  BOARD_THICKNESS_OPTIONS,
  BOARD_STANDS,
  BANKNOTE_SPECS,
  CAKE_WRAP_TYPES,
  CAKE_TRIM_TYPES,
  FLORAL_SPECIES,
  FLORAL_STYLES,
  FLORAL_PALETTES,
  LIGHT_TYPES,
  KELVIN_MIN,
  KELVIN_MAX,
  KELVIN_STEP,
  KELVIN_PRESETS,
  RGB_LIGHT_PRESETS,
  kelvinToHex,
  getKelvinLabel,
  hslToHex,
  hexToHsl,
  roundCm,
  getLightWattSpec,
  wattsToIntensity,
  wattsToLumens,
  resolveLightWatts,
  isTableShape,
  resolveTablePartDimensions,
  PRIMITIVE_SHAPES,
  SURFACE_FINISH_TYPES,
  SURFACE_FINISH_COLOR_PRESETS,
} from '../../constants/studioCatalog.js';
import { useSceneStore } from '../../store/useSceneStore.js';
import {
  estimateBanknoteTierRolls,
  computeCircumferenceCm,
  computeBoxPerimeterCm,
  scaleCakeTiersFromBase,
} from '../../utils/bomPricingCalculator.js';
import { computeStackPositionCm } from '../../engine/snapEngine.js';
import {
  processUploadedPngFile,
  processSurfaceTextureFile,
} from '../../utils/imageProcessor.js';

const BANKNOTE_DENOMS = [20, 50, 100, 500, 1000];

const BOX_FACE_SLOTS = [
  { id: 'top', label: 'ด้านบน' },
  { id: 'front', label: 'ด้านหน้า' },
  { id: 'right', label: 'ด้านขวา' },
  { id: 'back', label: 'ด้านหลัง' },
  { id: 'left', label: 'ด้านซ้าย' },
];

const ROOM_LIGHT_KELVIN_OPTIONS = [
  { kelvin: null, label: 'อัตโนมัติ' },
  { kelvin: 2700, label: '2700K' },
  { kelvin: 3000, label: '3000K' },
  { kelvin: 4000, label: '4000K' },
  { kelvin: 5600, label: '5600K' },
  { kelvin: 6500, label: '6500K' },
];

const ROOM_PRESET_LABELS = {
  dark_studio: 'สตูดิโอมืด',
  bright_hall: 'ห้องสว่าง',
  white_spec: 'พื้นขาว',
};

const TABLE_PRESET_LIST = PRIMITIVE_SHAPES.filter((s) => isTableShape(s.id));

const TABLE_DEFAULT_LABEL_SET = new Set(TABLE_PRESET_LIST.map((s) => s.label));

const TABLE_SHORT_LABELS = {
  table_tulip: 'ขาทิวลิป',
  table_hourglass: 'บาร์ทรงกรวย',
  table_twisted_tray: 'เสาเกลียว',
  table_nordic_shelf: '3 ขา มีชั้นวาง',
  table_curved_vase: 'ขาโค้ง',
};

function buildScaledTableProps(props, factor) {
  const dims = resolveTablePartDimensions(props.shape, props);
  const clampScaled = (val, min, max) => roundCm(Math.min(max, Math.max(min, val)), 1);
  const isSet = (val) => val != null && Number.isFinite(Number(val));
  const nextPatch = {
    diameterCm: clampScaled(dims.diameterCm * factor, 20, 160),
    heightCm: clampScaled(dims.heightCm * factor, 20, 220),
  };
  if (isSet(props.topThicknessCm)) {
    nextPatch.topThicknessCm = clampScaled(Number(props.topThicknessCm) * factor, 1, 10);
  }
  if (isSet(props.legHeightCm)) {
    nextPatch.legHeightCm = clampScaled(Number(props.legHeightCm) * factor, 10, 140);
  }
  if (isSet(props.stemThicknessCm)) {
    nextPatch.stemThicknessCm = clampScaled(Number(props.stemThicknessCm) * factor, 2, 28);
  }
  if (isSet(props.baseDiameterCm)) {
    nextPatch.baseDiameterCm = clampScaled(Number(props.baseDiameterCm) * factor, 14, 140);
  }
  if (isSet(props.baseHeightCm)) {
    nextPatch.baseHeightCm = clampScaled(
      Number(props.baseHeightCm) * factor,
      dims.baseContributesToHeight ? 2 : 10,
      dims.baseContributesToHeight ? 110 : 130
    );
  }
  nextPatch.heightCm = resolveTablePartDimensions(props.shape, {
    ...props,
    ...nextPatch,
  }).heightCm;
  return nextPatch;
}

const SURFACE_FINISH_SWATCH_STYLES = {
  glossy: {
    background:
      'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(226,232,240,0.75) 55%, rgba(255,255,255,0.98) 100%)',
  },
  matte: {
    background: '#cbd5e1',
  },
  wood: {
    background:
      'repeating-linear-gradient(15deg, #c99b66 0px, #d8b384 3px, #b07a44 5px, #d8b384 8px)',
  },
  marble: {
    background:
      'linear-gradient(135deg, #f5f4f0 0%, #e4e6eb 38%, #a6acb8 44%, #f5f4f0 50%, #d4d7de 78%, #f5f4f0 100%)',
  },
};

function parseTierRolls(diameterCm, denom) {
  try {
    const res = estimateBanknoteTierRolls(Number(diameterCm) || 0, Number(denom) || 100);
    if (typeof res === 'number') {
      const count = Math.max(0, Math.round(res));
      return { count, value: count * (Number(denom) || 0) };
    }
    const count = Math.max(
      0,
      Math.round(Number(res?.count ?? res?.noteCount ?? res?.rolls ?? res?.notes ?? 0))
    );
    const value = Number(
      res?.cashValue ?? res?.value ?? res?.totalValue ?? count * (Number(denom) || 0)
    );
    return { count, value };
  } catch {
    return { count: 0, value: 0 };
  }
}

const parseDraftNumber = (raw) => {
  const cleaned = String(raw ?? '').trim().replace(/,/g, '');
  if (!cleaned) return NaN;
  return parseFloat(cleaned);
};

export function NumberStepper({
  label,
  value,
  onChange,
  step = 5,
  min = -1000,
  max = 1000,
  unit = '',
  compact = false,
}) {
  const safeVal = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(() => String(safeVal));
  const inputRef = useRef(null);
  const isEditingRef = useRef(false);
  const draftRef = useRef(String(safeVal));
  const valRef = useRef(safeVal);
  const onChangeRef = useRef(onChange);
  const minRef = useRef(min);
  const maxRef = useRef(max);
  const stepRef = useRef(step);
  const holdTimeoutRef = useRef(null);
  const holdIntervalRef = useRef(null);
  const isHoldingRef = useRef(false);
  const activePointerIdRef = useRef(null);
  const activeBtnRef = useRef(null);

  valRef.current = safeVal;
  onChangeRef.current = onChange;
  minRef.current = min;
  maxRef.current = max;
  stepRef.current = step;

  const stopHold = useCallback(() => {
    if (holdTimeoutRef.current) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    if (activeBtnRef.current && activePointerIdRef.current !== null) {
      try {
        activeBtnRef.current.releasePointerCapture?.(activePointerIdRef.current);
      } catch {
        // Ignore if capture was already released
      }
    }
    activeBtnRef.current = null;
    activePointerIdRef.current = null;
    isHoldingRef.current = false;
    window.removeEventListener('pointerup', stopHold);
    window.removeEventListener('pointercancel', stopHold);
    window.removeEventListener('blur', stopHold);
  }, []);

  useEffect(() => () => stopHold(), [stopHold]);

  const applyValue = (next, opts = {}) => {
    const clamped = Math.min(maxRef.current, Math.max(minRef.current, roundCm(next, 1)));
    valRef.current = clamped;
    draftRef.current = String(clamped);
    if (isEditingRef.current) {
      setDraft(String(clamped));
    }
    onChangeRef.current(clamped, opts);
    return clamped;
  };

  const commitDraft = () => {
    if (!isEditingRef.current) return;
    isEditingRef.current = false;
    setIsEditing(false);
    const parsed = parseDraftNumber(draftRef.current);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(maxRef.current, Math.max(minRef.current, roundCm(parsed, 1)));
      draftRef.current = String(clamped);
      setDraft(String(clamped));
      if (clamped !== valRef.current) {
        valRef.current = clamped;
        onChangeRef.current(clamped, {});
      }
    } else {
      draftRef.current = String(valRef.current);
      setDraft(String(valRef.current));
    }
  };

  const cancelDraft = () => {
    isEditingRef.current = false;
    setIsEditing(false);
    draftRef.current = String(valRef.current);
    setDraft(String(valRef.current));
  };

  const startHold = (direction) => (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    stopHold();

    isHoldingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    activeBtnRef.current = e.currentTarget;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }

    window.addEventListener('pointerup', stopHold);
    window.addEventListener('pointercancel', stopHold);
    window.addEventListener('blur', stopHold);

    let baseVal = valRef.current;
    if (isEditingRef.current) {
      const parsed = parseDraftNumber(draftRef.current);
      if (Number.isFinite(parsed)) {
        baseVal = Math.min(maxRef.current, Math.max(minRef.current, roundCm(parsed, 1)));
      }
      isEditingRef.current = false;
      setIsEditing(false);
      inputRef.current?.blur();
    }

    useSceneStore.getState().recordUndoSnapshot?.();
    applyValue(baseVal + direction * stepRef.current, { continuous: true });

    let ticks = 0;
    holdTimeoutRef.current = window.setTimeout(() => {
      if (!isHoldingRef.current) return;
      holdIntervalRef.current = window.setInterval(() => {
        if (!isHoldingRef.current) {
          stopHold();
          return;
        }
        ticks += 1;
        const multiplier = ticks > 28 ? 4 : ticks > 12 ? 2 : 1;
        applyValue(valRef.current + direction * stepRef.current * multiplier, {
          continuous: true,
        });
      }, 60);
    }, 220);
  };

  const handleButtonKeyDown = (direction) => (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      applyValue(valRef.current + direction * stepRef.current);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      {label ? (
        <span className="truncate text-[11px] font-medium text-slate-400">{label}</span>
      ) : null}
      <div className="flex h-9 items-center overflow-hidden rounded-xl border border-white/10 bg-black/30">
        <button
          type="button"
          onPointerDown={startHold(-1)}
          onPointerUp={stopHold}
          onPointerCancel={stopHold}
          onKeyDown={handleButtonKeyDown(-1)}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={`ลด ${label || 'ค่า'} (กดค้างเพื่อปรับต่อเนื่อง)`}
          title="กดค้างเพื่อลดต่อเนื่อง"
          className={`flex h-full ${compact ? 'w-6' : 'w-7'} shrink-0 select-none touch-none items-center justify-center text-sm font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white active:bg-violet-500/30`}
        >
          −
        </button>
        <input
          ref={inputRef}
          type="text"
          inputMode={min < 0 ? 'text' : 'decimal'}
          aria-label={label || 'ค่าตัวเลข'}
          autoComplete="off"
          spellCheck={false}
          value={isEditing ? draft : String(safeVal)}
          onFocus={() => {
            isEditingRef.current = true;
            draftRef.current = String(valRef.current);
            setDraft(String(valRef.current));
            setIsEditing(true);
          }}
          onChange={(e) => {
            if (!isEditingRef.current) {
              isEditingRef.current = true;
              setIsEditing(true);
            }
            const nextDraft = e.target.value;
            draftRef.current = nextDraft;
            setDraft(nextDraft);
          }}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancelDraft();
              e.currentTarget.blur();
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const parsed = isEditingRef.current ? parseDraftNumber(draftRef.current) : NaN;
              const base = Number.isFinite(parsed) ? parsed : valRef.current;
              applyValue(base + (e.key === 'ArrowUp' ? 1 : -1) * stepRef.current);
            }
          }}
          className={`h-full w-full min-w-0 bg-transparent text-center font-semibold tabular-nums text-white outline-none focus:bg-white/[0.06] ${
            compact ? 'px-0 text-[11px]' : 'px-0.5 text-xs'
          }`}
        />
        {unit ? (
          <span className="pr-1 text-[10px] text-slate-500">{unit}</span>
        ) : null}
        <button
          type="button"
          onPointerDown={startHold(1)}
          onPointerUp={stopHold}
          onPointerCancel={stopHold}
          onKeyDown={handleButtonKeyDown(1)}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={`เพิ่ม ${label || 'ค่า'} (กดค้างเพื่อปรับต่อเนื่อง)`}
          title="กดค้างเพื่อเพิ่มต่อเนื่อง"
          className={`flex h-full ${compact ? 'w-6' : 'w-7'} shrink-0 select-none touch-none items-center justify-center text-sm font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white active:bg-violet-500/30`}
        >
          +
        </button>
      </div>
    </div>
  );
}

function ToggleRow({ label, checked, onChange, hint = '' }) {
  return (
    <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/6 bg-white/[0.03] px-3 py-2 transition-colors hover:bg-white/[0.06]">
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-200">{label}</div>
        {hint ? <div className="text-[10px] text-slate-400">{hint}</div> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(checked)}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-violet-600' : 'bg-white/15'
        }`}
      >
        <span
          className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}

function normalizeHexColor(val) {
  if (typeof val !== 'string') return '#ffffff';
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return '#ffffff';
}

function ColorSwatchInput({ label, value, onChange }) {
  const safeColor = normalizeHexColor(value);
  const inputRef = useRef(null);
  const hexTextRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const isDraggingRef = useRef(false);
  const historyRecordedRef = useRef(false);
  const throttleTimerRef = useRef(null);
  const pendingColorRef = useRef(safeColor);
  const lastEmitAtRef = useRef(0);

  onChangeRef.current = onChange;

  const commitFinalColor = useCallback((finalColor) => {
    if (throttleTimerRef.current) {
      window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
    }
    const nextColor = finalColor || pendingColorRef.current;
    if (hexTextRef.current && nextColor) {
      hexTextRef.current.textContent = nextColor.toUpperCase();
    }
    if (nextColor) {
      onChangeRef.current?.(nextColor, { continuous: historyRecordedRef.current });
    }
    isDraggingRef.current = false;
    historyRecordedRef.current = false;
    lastEmitAtRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (isDraggingRef.current) return;
    pendingColorRef.current = safeColor;
    if (inputRef.current && inputRef.current.value.toLowerCase() !== safeColor.toLowerCase()) {
      inputRef.current.value = safeColor;
    }
    if (hexTextRef.current) {
      hexTextRef.current.textContent = safeColor.toUpperCase();
    }
  }, [safeColor]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    const handleNativeChange = (e) => {
      commitFinalColor(e.target?.value || el.value);
    };
    el.addEventListener('change', handleNativeChange);
    return () => {
      el.removeEventListener('change', handleNativeChange);
      if (throttleTimerRef.current) {
        window.clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
    };
  }, [commitFinalColor]);

  const handleInput = (e) => {
    const nextColor = e.target.value;
    isDraggingRef.current = true;
    pendingColorRef.current = nextColor;
    if (hexTextRef.current) {
      hexTextRef.current.textContent = nextColor.toUpperCase();
    }
    if (!historyRecordedRef.current) {
      useSceneStore.getState().recordUndoSnapshot?.();
      historyRecordedRef.current = true;
    }

    const now = Date.now();
    const elapsed = now - lastEmitAtRef.current;
    const THROTTLE_MS = 90;

    if (elapsed >= THROTTLE_MS) {
      if (throttleTimerRef.current) {
        window.clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      lastEmitAtRef.current = now;
      onChangeRef.current?.(nextColor, { continuous: true });
    } else if (!throttleTimerRef.current) {
      throttleTimerRef.current = window.setTimeout(() => {
        throttleTimerRef.current = null;
        lastEmitAtRef.current = Date.now();
        if (pendingColorRef.current) {
          onChangeRef.current?.(pendingColorRef.current, { continuous: true });
        }
      }, THROTTLE_MS - elapsed);
    }
  };

  const handleBlur = (e) => {
    if (isDraggingRef.current || historyRecordedRef.current || throttleTimerRef.current) {
      commitFinalColor(e.target?.value || inputRef.current?.value);
    }
  };

  return (
    <label className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-black/25 px-2.5 py-1.5 cursor-pointer hover:border-white/20">
      <span className="truncate text-[11px] font-medium text-slate-300">{label}</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <span
          ref={hexTextRef}
          className="font-mono text-[10px] uppercase text-slate-400"
        />
        <input
          ref={inputRef}
          type="color"
          defaultValue={safeColor}
          onInput={handleInput}
          onBlur={handleBlur}
          className="h-6 w-6 cursor-pointer rounded-md border border-white/20 bg-transparent p-0"
        />
      </div>
    </label>
  );
}

function KelvinPickerBlock({
  label = 'อุณหภูมิแสง (Kelvin)',
  kelvin = 3200,
  onChange,
  onStartDrag,
}) {
  const safeK = Math.round(
    Math.min(KELVIN_MAX, Math.max(KELVIN_MIN, Number(kelvin) || 3200))
  );
  const swatchHex = kelvinToHex(safeK);
  const toneLabel = getKelvinLabel(safeK);

  return (
    <div className="space-y-2 rounded-xl border border-white/8 bg-black/25 p-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate font-medium text-slate-300">{label}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
            style={{
              backgroundColor: swatchHex,
              boxShadow: `0 0 8px ${swatchHex}`,
            }}
          />
          <span className="font-bold tabular-nums text-white">
            {safeK.toLocaleString('en-US')}K
          </span>
          <span className="text-[10px] text-slate-400">{toneLabel}</span>
        </div>
      </div>

      <div className="space-y-1">
        <input
          type="range"
          min={KELVIN_MIN}
          max={KELVIN_MAX}
          step={KELVIN_STEP}
          value={safeK}
          onPointerDown={() => onStartDrag?.()}
          onChange={(e) => onChange?.(Number(e.target.value), { continuous: true })}
          aria-label={label}
          style={{
            background:
              'linear-gradient(90deg, #ff8b2c 0%, #ffc480 28%, #fff6ec 55%, #d6e7ff 82%, #a8cbff 100%)',
          }}
          className="h-2.5 w-full cursor-pointer appearance-none rounded-full border border-white/15 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#191620] [&::-moz-range-thumb]:shadow-[0_0_0_2px_rgba(139,92,246,0.55),0_2px_6px_rgba(0,0,0,0.6)] [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#191620] [&::-webkit-slider-thumb]:shadow-[0_0_0_2px_rgba(139,92,246,0.55),0_2px_6px_rgba(0,0,0,0.6)]"
        />
        <div className="flex items-center justify-between text-[9px] text-slate-500">
          <span>1800K อุ่น</span>
          <span>4000K นวล</span>
          <span>6500K ขาว</span>
          <span>10000K ฟ้า</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {KELVIN_PRESETS.map((p) => {
          const active = Math.abs(safeK - p.kelvin) <= 150;
          const dotColor = p.color || kelvinToHex(p.kelvin);
          return (
            <button
              key={p.kelvin}
              type="button"
              onClick={() => onChange?.(p.kelvin, { continuous: false })}
              title={`${p.shortLabel || `${p.kelvin}K`} — ${p.label}`}
              className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1 text-center transition-colors ${
                active
                  ? 'border-violet-400/60 bg-violet-600/30 text-white'
                  : 'border-white/8 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1 text-[10px] font-semibold leading-tight tabular-nums">
                <span
                  className="h-2 w-2 shrink-0 rounded-full border border-white/30"
                  style={{ backgroundColor: dotColor }}
                />
                <span>{p.shortLabel || `${p.kelvin}K`}</span>
              </span>
              <span
                className={`max-w-full truncate text-[9px] leading-tight ${
                  active ? 'text-violet-200' : 'text-slate-400'
                }`}
              >
                {p.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RgbLightPickerBlock({
  label = 'สีสันไฟเวที (RGB)',
  color = '#ff5ca8',
  onChange,
  onStartDrag,
}) {
  const safeHex =
    typeof color === 'string' && color.startsWith('#') ? color : '#ff5ca8';
  const { h, s } = hexToHsl(safeHex);
  const satValue = Math.max(15, s || 85);
  const pastelPreview = hslToHex(h, 15, 75);
  const neonPreview = hslToHex(h, 100, 56);

  return (
    <div className="space-y-2 rounded-xl border border-white/8 bg-black/25 p-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate font-medium text-slate-300">{label}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
            style={{
              backgroundColor: safeHex,
              boxShadow: `0 0 8px ${safeHex}`,
            }}
          />
          <span className="font-mono font-bold uppercase text-white">
            {safeHex.toUpperCase()}
          </span>
        </div>
      </div>

      <div className="space-y-1">
        <input
          type="range"
          min={0}
          max={360}
          step={1}
          value={h}
          onPointerDown={() => onStartDrag?.()}
          onChange={(e) => {
            const nextH = Number(e.target.value);
            const nextS = Math.max(35, s || 90);
            const nextL = Math.round(78 - nextS * 0.22);
            onChange?.(hslToHex(nextH, nextS, nextL), { continuous: true });
          }}
          aria-label={`${label} เฉดสีรุ้ง`}
          style={{
            background:
              'linear-gradient(90deg, #ff2e4c 0%, #ff9d2e 17%, #ffe63b 33%, #36e275 50%, #22d3ee 67%, #3b82f6 80%, #a855f7 90%, #ff2e97 100%)',
          }}
          className="h-2.5 w-full cursor-pointer appearance-none rounded-full border border-white/15 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#191620] [&::-moz-range-thumb]:shadow-[0_0_0_2px_rgba(236,72,153,0.55),0_2px_6px_rgba(0,0,0,0.6)] [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#191620] [&::-webkit-slider-thumb]:shadow-[0_0_0_2px_rgba(236,72,153,0.55),0_2px_6px_rgba(0,0,0,0.6)]"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="text-slate-400">ความสดของสี (พาสเทล ↔ นีออน)</span>
          <span className="font-semibold tabular-nums text-pink-200">
            {Math.round(satValue)}%
          </span>
        </div>
        <input
          type="range"
          min={15}
          max={100}
          step={1}
          value={satValue}
          onPointerDown={() => onStartDrag?.()}
          onChange={(e) => {
            const nextS = Number(e.target.value);
            const nextL = Math.round(78 - nextS * 0.22);
            onChange?.(hslToHex(h, nextS, nextL), { continuous: true });
          }}
          aria-label="ความสดสี"
          style={{
            background: `linear-gradient(90deg, ${pastelPreview} 0%, ${neonPreview} 100%)`,
          }}
          className="h-2 w-full cursor-pointer appearance-none rounded-full border border-white/15 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#191620] [&::-moz-range-thumb]:shadow-[0_0_0_2px_rgba(236,72,153,0.45),0_2px_6px_rgba(0,0,0,0.6)] [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#191620] [&::-webkit-slider-thumb]:shadow-[0_0_0_2px_rgba(236,72,153,0.45),0_2px_6px_rgba(0,0,0,0.6)]"
        />
      </div>

      <div className="grid grid-cols-4 gap-1">
        {RGB_LIGHT_PRESETS.map((p) => {
          const active = safeHex.toLowerCase() === p.color.toLowerCase();
          return (
            <button
              key={p.id || p.color}
              type="button"
              onClick={() => onChange?.(p.color, { continuous: false })}
              title={`${p.label} (${p.color.toUpperCase()})`}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-center transition-colors ${
                active
                  ? 'border-pink-400/70 bg-pink-500/25 text-white'
                  : 'border-white/8 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/35"
                style={{
                  backgroundColor: p.color,
                  boxShadow: `0 0 6px ${p.color}`,
                }}
              />
              <span className="max-w-full truncate text-[9px] font-medium leading-tight">
                {p.label}
              </span>
            </button>
          );
        })}
      </div>

      <ColorSwatchInput
        label="เลือกเฉดละเอียด (RGB)"
        value={safeHex}
        onChange={onChange}
      />
    </div>
  );
}

function WattagePickerBlock({
  label = 'กำลังไฟ (วัตต์)',
  watts,
  lightType = 'floor_uplight',
  onChange,
  onStartDrag,
}) {
  const spec = getLightWattSpec(lightType);
  const safeW = Math.round(
    Math.min(spec.maxW, Math.max(1, Number(watts) || spec.defaultW))
  );
  const lumens = wattsToLumens(safeW, lightType);

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(() => String(safeW));
  const isEditingRef = useRef(false);
  const draftRef = useRef(String(safeW));
  const safeWRef = useRef(safeW);
  const maxWRef = useRef(spec.maxW);
  const onChangeRef = useRef(onChange);

  safeWRef.current = safeW;
  maxWRef.current = spec.maxW;
  onChangeRef.current = onChange;

  const commitDraft = () => {
    if (!isEditingRef.current) return;
    isEditingRef.current = false;
    setIsEditing(false);
    const parsed = parseDraftNumber(draftRef.current);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(maxWRef.current, Math.max(1, Math.round(parsed)));
      draftRef.current = String(clamped);
      setDraft(String(clamped));
      if (clamped !== safeWRef.current) {
        safeWRef.current = clamped;
        onChangeRef.current?.(clamped, { continuous: false });
      }
    } else {
      draftRef.current = String(safeWRef.current);
      setDraft(String(safeWRef.current));
    }
  };

  const cancelDraft = () => {
    isEditingRef.current = false;
    setIsEditing(false);
    draftRef.current = String(safeWRef.current);
    setDraft(String(safeWRef.current));
  };

  return (
    <div className="space-y-2 rounded-xl border border-white/8 bg-black/25 p-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1 font-medium text-slate-300">
          <Sun className="h-3 w-3 shrink-0 text-amber-300" />
          <span className="truncate">{label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="flex items-center gap-0.5">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              value={isEditing ? draft : String(safeW)}
              onFocus={() => {
                isEditingRef.current = true;
                draftRef.current = String(safeWRef.current);
                setDraft(String(safeWRef.current));
                setIsEditing(true);
              }}
              onChange={(e) => {
                if (!isEditingRef.current) {
                  isEditingRef.current = true;
                  setIsEditing(true);
                }
                const nextDraft = e.target.value;
                draftRef.current = nextDraft;
                setDraft(nextDraft);
              }}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraft();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelDraft();
                  e.currentTarget.blur();
                }
              }}
              aria-label={`${label} (วัตต์)`}
              className="h-6 w-12 rounded-md border border-white/12 bg-black/45 px-1 text-right text-[11px] font-bold tabular-nums text-amber-200 outline-none focus:border-amber-400"
            />
            <span className="text-[11px] font-bold text-amber-200">W</span>
          </span>
          <span className="text-[10px] tabular-nums text-slate-400">
            ≈ {lumens.toLocaleString('en-US')} lm
          </span>
        </span>
      </div>

      <input
        type="range"
        min={spec.minW}
        max={spec.maxW}
        step={spec.stepW}
        value={Math.min(spec.maxW, Math.max(spec.minW, safeW))}
        onPointerDown={() => onStartDrag?.()}
        onChange={(e) => onChange?.(Number(e.target.value), { continuous: true })}
        aria-label={label}
        className="studio-range w-full cursor-pointer"
      />

      <div
        className={`${
          spec.presets.length >= 6 ? 'grid-cols-6' : 'grid-cols-5'
        } grid gap-1`}
      >
        {spec.presets.map((w) => {
          const active = safeW === w;
          return (
            <button
              key={w}
              type="button"
              onClick={() => onChange?.(w, { continuous: false })}
              className={`h-7 rounded-lg border px-0.5 text-[10px] font-semibold tabular-nums transition-colors ${
                active
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                  : 'border-white/8 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white'
              }`}
            >
              {w}W
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SectionCard({ title, children, right = null }) {
  return (
    <div className="space-y-2.5 rounded-2xl border border-white/8 bg-white/[0.03] p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-slate-300">
          {title}
        </h3>
        {right}
      </div>
      {children}
    </div>
  );
}

export default function RightInspectorPanel({
  mode = 'auto', // 'auto' | 'room' | 'selected'
  onUploadPngFile,
  onNotify,
  className = '',
}) {
  const meta = useSceneStore((s) => s.meta);
  const environment = useSceneStore((s) => s.environment);
  const objects = useSceneStore((s) => s.objects);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedIds = useSceneStore((s) => s.selectedIds);
  const transformMode = useSceneStore((s) => s.transformMode);
  const renderQuality = useSceneStore((s) => s.renderQuality);

  const setMeta = useSceneStore((s) => s.setMeta);
  const setEnvironment = useSceneStore((s) => s.setEnvironment);
  const setTransformMode = useSceneStore((s) => s.setTransformMode);
  const setRenderQuality = useSceneStore((s) => s.setRenderQuality);
  const setColorPalette = useSceneStore((s) => s.setColorPalette);
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelectObject = useSceneStore((s) => s.toggleSelectObject);
  const clearSelection = useSceneStore((s) => s.clearSelection);
  const updateObject = useSceneStore((s) => s.updateObject);
  const updateObjectProps = useSceneStore((s) => s.updateObjectProps);
  const moveObjectsByDelta = useSceneStore((s) => s.moveObjectsByDelta);
  const updateObjectsBatch = useSceneStore((s) => s.updateObjectsBatch);
  const rotateObjectsAroundCenter = useSceneStore((s) => s.rotateObjectsAroundCenter);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const duplicateObjects = useSceneStore((s) => s.duplicateObjects);
  const removeObject = useSceneStore((s) => s.removeObject);
  const removeObjects = useSceneStore((s) => s.removeObjects);
  const applyFloralPalette = useSceneStore((s) => s.applyFloralPalette);
  const toggleLightEnabled = useSceneStore((s) => s.toggleLightEnabled);
  const setAllLightsEnabled = useSceneStore((s) => s.setAllLightsEnabled);
  const setAllLightsKelvin = useSceneStore((s) => s.setAllLightsKelvin);
  const setAllLightsColor = useSceneStore((s) => s.setAllLightsColor);
  const recordUndoSnapshot = useSceneStore((s) => s.recordUndoSnapshot);
  const saveDraftToLocal = useSceneStore((s) => s.saveDraftToLocal);
  const exportSceneJson = useSceneStore((s) => s.exportSceneJson);
  const importSceneJson = useSceneStore((s) => s.importSceneJson);

  const [keepAspect, setKeepAspect] = useState(true);
  const [openTierIndex, setOpenTierIndex] = useState(0);
  const [proportionalCakeBase, setProportionalCakeBase] = useState(true);
  const [lightModePref, setLightModePref] = useState(null);
  const [backlitModePref, setBacklitModePref] = useState(null);
  const [activeTablePartTab, setActiveTablePartTab] = useState('top'); // 'top' | 'leg' | 'base'

  useEffect(() => {
    setLightModePref(null);
    setBacklitModePref(null);
  }, [selectedId]);

  const replacePngInputRef = useRef(null);
  const backPngInputRef = useRef(null);
  const primitiveImgInputRef = useRef(null);
  const podiumUploadTargetRef = useRef({ kind: 'surface', face: null });
  const importJsonInputRef = useRef(null);

  const triggerPodiumUpload = (target = { kind: 'surface', face: null }) => {
    podiumUploadTargetRef.current = target;
    primitiveImgInputRef.current?.click();
  };

  const activeSelectedIds = useMemo(
    () =>
      Array.isArray(selectedIds) && selectedIds.length > 0
        ? selectedIds
        : selectedId
          ? [selectedId]
          : [],
    [selectedIds, selectedId]
  );

  const selectedObjects = useMemo(() => {
    const set = new Set(activeSelectedIds);
    return objects.filter((o) => set.has(o.id));
  }, [objects, activeSelectedIds]);

  const selectedObj = useMemo(
    () =>
      objects.find((item) => item.id === selectedId) ||
      (selectedObjects.length === 1 ? selectedObjects[0] : null),
    [objects, selectedId, selectedObjects]
  );

  const {
    lightObjects,
    backlitBoards,
    activeLightCount,
    totalLightsCount,
    anyLightOn,
    activeTotalWatts,
    allTotalWatts,
  } = useMemo(() => {
    const lights = objects.filter((o) => o && o.type === 'light');
    const backlit = objects.filter(
      (o) =>
        o &&
        o.type === 'png_board' &&
        (o.props?.backlitLed?.enabled || o.props?.backlitLed?._restorable)
    );
    const activeLightObjs = lights.filter(
      (o) => o.visible !== false && o.props?.enabled !== false
    );
    const activeBacklitObjs = backlit.filter((b) => Boolean(b.props?.backlitLed?.enabled));
    const activeWatts =
      activeLightObjs.reduce(
        (sum, o) => sum + resolveLightWatts(o.props, o.props?.lightType),
        0
      ) +
      activeBacklitObjs.reduce(
        (sum, b) => sum + resolveLightWatts(b.props?.backlitLed, 'backlit_led'),
        0
      );
    const totalWatts =
      lights.reduce(
        (sum, o) => sum + resolveLightWatts(o.props, o.props?.lightType),
        0
      ) +
      backlit.reduce(
        (sum, b) => sum + resolveLightWatts(b.props?.backlitLed, 'backlit_led'),
        0
      );
    return {
      lightObjects: lights,
      backlitBoards: backlit,
      activeLightCount: activeLightObjs.length + activeBacklitObjs.length,
      totalLightsCount: lights.length + backlit.length,
      anyLightOn: activeLightObjs.length > 0 || activeBacklitObjs.length > 0,
      activeTotalWatts: activeWatts,
      allTotalWatts: totalWatts,
    };
  }, [objects]);

  const cakeSummary = useMemo(() => {
    if (!selectedObj || selectedObj.type !== 'money_cake') return null;
    const tiers = Array.isArray(selectedObj.props?.tiers) ? selectedObj.props.tiers : [];
    let totalHeight = 0;
    let totalNotes = 0;
    let totalCash = 0;
    const denomMap = new Map();
    tiers.forEach((tier) => {
      totalHeight += Number(tier.heightCm || 0);
      if (tier.wrapType === 'banknote_rolled') {
        const denom = Number(tier.banknoteDenom) || 100;
        const info = parseTierRolls(tier.diameterCm, denom);
        totalNotes += info.count;
        totalCash += info.value;
        if (info.count > 0) {
          const prev = denomMap.get(denom) || { denom, count: 0, value: 0 };
          prev.count += info.count;
          prev.value += info.value;
          denomMap.set(denom, prev);
        }
      }
    });
    const byDenom = Array.from(denomMap.values()).sort((a, b) => a.denom - b.denom);
    const baseCircumferenceCm = tiers[0] ? computeCircumferenceCm(tiers[0].diameterCm) : 0;
    return {
      tierCount: tiers.length,
      totalHeight: roundCm(totalHeight, 1),
      totalNotes,
      totalCash,
      baseCircumferenceCm,
      byDenom,
    };
  }, [selectedObj]);

  const handleSaveDraft = () => {
    const ok = saveDraftToLocal();
    if (ok) {
      onNotify?.('บันทึกแบบร่างลงในเครื่องเรียบร้อยแล้ว', 'success');
    } else {
      onNotify?.('ไม่สามารถบันทึกแบบร่างได้ พื้นที่เก็บข้อมูลอาจเต็ม', 'error');
    }
  };

  const handleExportJson = () => {
    try {
      const payload = exportSceneJson();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const code = (meta?.sceneCode || '0001').replace(/[^\w-]/g, '');
      a.href = url;
      a.download = `flower2u-studio3d-${code}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify?.('ส่งออกไฟล์โปรเจกต์ .json เรียบร้อยแล้ว', 'success');
    } catch {
      onNotify?.('เกิดข้อผิดพลาดระหว่างส่งออกไฟล์โปรเจกต์', 'error');
    }
  };

  const handleImportJson = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      importSceneJson(parsed);
      onNotify?.('นำเข้าไฟล์โปรเจกต์สำเร็จแล้ว', 'success');
    } catch {
      onNotify?.('ไฟล์โปรเจกต์ไม่ถูกต้อง กรุณาเลือกไฟล์ .json ที่ส่งออกจากสตูดิโอ', 'error');
    }
  };

  const handleReplacePng = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selectedObj) return;
    await onUploadPngFile?.(file, { replaceObjectId: selectedObj.id });
  };

  const handleStackOnTarget = (targetId) => {
    if (!selectedObj || !targetId) return;
    const targetObj = objects.find((o) => o.id === targetId);
    if (!targetObj) return;
    try {
      const result = computeStackPositionCm(selectedObj, targetObj);
      let nextPos = null;
      if (Array.isArray(result) && result.length === 3) {
        nextPos = result;
      } else if (Array.isArray(result?.positionCm) && result.positionCm.length === 3) {
        nextPos = result.positionCm;
      } else if (
        result &&
        typeof result.x === 'number' &&
        typeof result.y === 'number' &&
        typeof result.z === 'number'
      ) {
        nextPos = [result.x, result.y, result.z];
      }
      if (nextPos) {
        updateObject(selectedObj.id, {
          positionCm: nextPos.map((n) => roundCm(n, 1)),
        });
        onNotify?.(`วางซ้อนบน "${targetObj.name}" แล้ว`, 'success');
      }
    } catch {
      onNotify?.('ไม่สามารถคำนวณตำแหน่งวางซ้อนได้', 'warning');
    }
  };

  const showRoomSettings = mode === 'room' || (mode === 'auto' && selectedObjects.length === 0);

  const renderRoomSettings = () => (
    <div className="space-y-3.5">
      <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
        <Sliders className="h-4 w-4 text-violet-300" />
        <h2 className="text-xs font-semibold text-white">ตั้งค่าห้อง &amp; โปรเจกต์</h2>
      </div>

      {/* Scene Code & Title */}
      <SectionCard title="ข้อมูลโปรเจกต์">
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-1">
            <label className="mb-1 block text-[11px] text-slate-400">รหัสงาน</label>
            <input
              type="text"
              value={meta?.sceneCode || ''}
              onChange={(e) => setMeta({ sceneCode: e.target.value })}
              className="h-9 w-full rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs font-semibold text-violet-200 outline-none focus:border-violet-400"
              placeholder="0001"
            />
          </div>
          <div className="col-span-2">
            <label className="mb-1 block text-[11px] text-slate-400">ชื่อโปรเจกต์</label>
            <input
              type="text"
              value={meta?.title || ''}
              onChange={(e) => setMeta({ title: e.target.value })}
              className="h-9 w-full rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs text-white outline-none focus:border-violet-400"
              placeholder="Backdrop บูธวันเกิด"
            />
          </div>
        </div>
      </SectionCard>

      {/* 3D Render Quality Mode */}
      <SectionCard title="โหมดประสิทธิภาพภาพ 3D">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="quality-mode-eco"
            onClick={() => {
              setRenderQuality('eco');
              onNotify?.('เปลี่ยนเป็นโหมดประหยัดเครื่องแล้ว', 'info');
            }}
            className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-colors ${
              renderQuality === 'eco'
                ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-100'
                : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
            }`}
          >
            <span className="text-xs font-semibold">ประหยัดเครื่อง</span>
            <span className="mt-0.5 text-[10px] leading-snug text-slate-400">
              ลดความร้อน ประหยัดแบต
            </span>
          </button>
          <button
            type="button"
            data-testid="quality-mode-high"
            onClick={() => {
              setRenderQuality('high');
              onNotify?.('เปลี่ยนเป็นโหมดคมชัดสูงสุดแล้ว', 'info');
            }}
            className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-colors ${
              renderQuality === 'high'
                ? 'border-violet-400/60 bg-violet-600/25 text-white'
                : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
            }`}
          >
            <span className="text-xs font-semibold">คมชัดสูงสุด</span>
            <span className="mt-0.5 text-[10px] leading-snug text-slate-400">
              เงาและความละเอียดเต็มที่
            </span>
          </button>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-400">
          การบันทึกรูปและส่งออกใบสเปกยังคงความละเอียดสูงเต็มที่ทั้งสองโหมด
        </p>
      </SectionCard>

      {/* Room Lighting Presets */}
      <SectionCard title="บรรยากาศแสงห้องสตูดิโอ">
        <div className="grid grid-cols-3 gap-1.5">
          {Object.values(ENVIRONMENT_PRESETS).map((preset) => {
            const active = environment?.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setEnvironment({ preset: preset.id })}
                className={`flex min-h-[42px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-violet-400 bg-violet-600/25 text-white'
                    : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
                }`}
              >
                <span
                  className="mb-1 h-3 w-8 rounded-full border border-white/20"
                  style={{ backgroundColor: preset.backgroundColor }}
                />
                <span>{ROOM_PRESET_LABELS[preset.id] || preset.label}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-1.5 border-t border-white/8 pt-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-slate-300">
              โทนแสงไฟห้องหลัก (Ambient/Key)
            </span>
            {environment?.roomLightColor ? (
              <span className="flex items-center gap-1 text-[10px] font-medium text-pink-200">
                <span
                  className="h-2 w-2 rounded-full border border-white/30"
                  style={{ backgroundColor: environment.roomLightColor }}
                />
                <span>RGB</span>
              </span>
            ) : typeof environment?.roomLightKelvin === 'number' ? (
              <span className="text-[10px] text-violet-200">
                {getKelvinLabel(environment.roomLightKelvin)}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400">ตามธีมห้อง</span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {ROOM_LIGHT_KELVIN_OPTIONS.map((opt) => {
              const active =
                !environment?.roomLightColor &&
                (environment?.roomLightKelvin ?? null) === opt.kelvin;
              return (
                <button
                  key={opt.kelvin ?? 'auto'}
                  type="button"
                  onClick={() =>
                    setEnvironment({ roomLightKelvin: opt.kelvin, roomLightColor: null })
                  }
                  className={`flex h-7 items-center justify-center gap-1.5 rounded-lg border px-1.5 text-[10px] font-semibold transition-colors ${
                    active
                      ? 'border-violet-400/60 bg-violet-600/30 text-white'
                      : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {typeof opt.kelvin === 'number' ? (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full border border-white/30"
                      style={{ backgroundColor: kelvinToHex(opt.kelvin) }}
                    />
                  ) : null}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 pt-0.5">
            <div className="min-w-0 flex-1">
              <ColorSwatchInput
                label="ย้อมสีไฟห้องหลัก (RGB)"
                value={environment?.roomLightColor || '#ffffff'}
                onChange={(color) =>
                  setEnvironment({ roomLightColor: color, roomLightKelvin: null })
                }
              />
            </div>
            {environment?.roomLightColor ? (
              <button
                type="button"
                onClick={() => setEnvironment({ roomLightColor: null })}
                className="h-9 shrink-0 rounded-xl border border-white/10 bg-white/[0.04] px-2 text-[10px] font-semibold text-slate-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white"
                title="ล้างสีย้อมไฟห้องหลัก"
              >
                ล้างสี
              </button>
            ) : null}
          </div>
        </div>
      </SectionCard>

      {/* Event Hall Venue Scene Selector */}
      {(() => {
        const activeVenueId = VENUE_SCENES[environment?.venueScene]
          ? environment.venueScene
          : 'none';
        const isVenueOn = activeVenueId !== 'none';
        return (
          <SectionCard title="ฉากห้องจัดงาน (เปิด/ปิดได้)">
            <ToggleRow
              label="เปิดฉากห้องจัดงาน"
              hint="ปิดไว้ตอนจัดวางชิ้นงานเพื่อประหยัดการ์ดจอ"
              checked={isVenueOn}
              onChange={(checked) => {
                if (checked) {
                  const target =
                    VENUE_SCENES[environment?.lastVenueScene] &&
                    environment.lastVenueScene !== 'none'
                      ? environment.lastVenueScene
                      : 'hotel_ballroom';
                  setEnvironment({ venueScene: target, lastVenueScene: target });
                } else {
                  setEnvironment({ venueScene: 'none' });
                }
              }}
            />

            <div className="grid grid-cols-2 gap-1.5">
              {Object.values(VENUE_SCENES).map((opt) => {
                const selected = activeVenueId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setEnvironment({
                        venueScene: opt.id,
                        ...(opt.id !== 'none' ? { lastVenueScene: opt.id } : {}),
                      })
                    }
                    className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      selected
                        ? 'border-violet-400 bg-violet-600/25 text-white'
                        : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <span
                      className="mb-1.5 h-2 w-8 rounded-full border border-white/20"
                      style={{ backgroundColor: opt.swatch }}
                    />
                    <span className="line-clamp-1 text-xs font-semibold">{opt.label}</span>
                    <span className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-400">
                      {opt.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </SectionCard>
        );
      })()}

      {/* Scene Lighting Control (Per-Light & All-Lights ON/OFF) */}
      <SectionCard
        title="ควบคุมไฟในฉาก"
        right={
          totalLightsCount > 0 ? (
            <button
              type="button"
              onClick={() => {
                const nextState = !anyLightOn;
                setAllLightsEnabled(nextState);
                onNotify?.(
                  nextState ? 'เปิดไฟทั้งหมดในฉากแล้ว' : 'ปิดไฟทั้งหมดในฉากแล้ว',
                  'info'
                );
              }}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                anyLightOn
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'border-violet-400/40 bg-violet-600/25 text-violet-100 hover:bg-violet-600/35'
              }`}
            >
              {anyLightOn ? (
                <LightbulbOff className="h-3 w-3 shrink-0" />
              ) : (
                <Lightbulb className="h-3 w-3 shrink-0" />
              )}
              <span>
                {anyLightOn
                  ? `ปิดไฟทั้งหมด (${activeLightCount}/${totalLightsCount})`
                  : 'เปิดไฟทั้งหมด'}
              </span>
            </button>
          ) : null
        }
      >
        {totalLightsCount === 0 ? (
          <p className="text-[11px] text-slate-400">
            ยังไม่มีดวงไฟในฉาก สามารถเพิ่มสปอตไลต์หรือไฟพื้นได้จากแถบด้านซ้าย
          </p>
        ) : (
          (() => {
            const allLightsMode =
              environment?.lightsColorMode === 'rgb' ? 'rgb' : 'kelvin';
            return (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-black/30 p-1">
                  <button
                    type="button"
                    onClick={() => setEnvironment({ lightsColorMode: 'kelvin' })}
                    className={`h-7 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                      allLightsMode === 'kelvin'
                        ? 'bg-violet-600/35 text-white shadow-sm ring-1 ring-violet-400/50'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                    }`}
                  >
                    เควิล (Kelvin)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnvironment({ lightsColorMode: 'rgb' })}
                    className={`h-7 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                      allLightsMode === 'rgb'
                        ? 'bg-pink-500/25 text-white shadow-sm ring-1 ring-pink-400/50'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                    }`}
                  >
                    สีสัน (RGB)
                  </button>
                </div>

                {allLightsMode === 'kelvin' ? (
                  <KelvinPickerBlock
                    label="ปรับเควิลไฟทุกดวงพร้อมกัน"
                    kelvin={environment?.lightsKelvin ?? 3200}
                    onStartDrag={() => recordUndoSnapshot?.()}
                    onChange={(k, meta) =>
                      setAllLightsKelvin(k, { recordHistory: !meta?.continuous })
                    }
                  />
                ) : (
                  <RgbLightPickerBlock
                    label="ปรับสี RGB ไฟทุกดวงพร้อมกัน"
                    color={environment?.lightsRgbColor || '#ff5ca8'}
                    onStartDrag={() => recordUndoSnapshot?.()}
                    onChange={(color, meta) =>
                      setAllLightsColor(color, { recordHistory: !meta?.continuous })
                    }
                  />
                )}

                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/15 bg-amber-500/[0.07] px-2.5 py-1.5 text-[11px]">
                  <span className="flex items-center gap-1.5 text-amber-100/90">
                    <Sun className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span>กำลังไฟที่เปิดอยู่</span>
                  </span>
                  <span className="font-bold tabular-nums text-amber-200">
                    {activeTotalWatts.toLocaleString('en-US')}W
                    {activeTotalWatts !== allTotalWatts ? (
                      <span className="ml-1 text-[10px] font-medium text-slate-400">
                        / {allTotalWatts.toLocaleString('en-US')}W
                      </span>
                    ) : null}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {lightObjects.map((item) => {
                    const isOn = item.visible !== false && item.props?.enabled !== false;
                    const color = item.props?.color || '#ffd296';
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-black/25 px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => selectObject(item.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-90"
                          title="คลิกเพื่อเลือกและปรับดวงไฟนี้"
                        >
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full border border-white/30 transition-opacity ${
                              isOn ? 'opacity-100' : 'opacity-25'
                            }`}
                            style={{
                              backgroundColor: color,
                              boxShadow: isOn ? `0 0 8px ${color}` : 'none',
                            }}
                          />
                          <span
                            className={`truncate text-[11px] font-medium ${
                              isOn ? 'text-slate-100' : 'text-slate-500'
                            }`}
                          >
                            {item.name || 'ดวงไฟจัดฉาก'}
                          </span>
                          <span className="shrink-0 rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-semibold tabular-nums text-amber-200">
                            {resolveLightWatts(item.props, item.props?.lightType)}W
                          </span>
                          {typeof item.props?.kelvin === 'number' ? (
                            <span className="shrink-0 rounded bg-white/8 px-1 py-0.5 text-[9px] font-medium tabular-nums text-slate-300">
                              {Math.round(item.props.kelvin)}K
                            </span>
                          ) : item.props?.kelvin === null ? (
                            <span className="shrink-0 rounded bg-pink-500/20 px-1 py-0.5 text-[9px] font-semibold text-pink-200">
                              RGB
                            </span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleLightEnabled(item.id)}
                          className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition-colors ${
                            isOn
                              ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                              : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-slate-200'
                          }`}
                        >
                          {isOn ? (
                            <>
                              <Lightbulb className="h-3 w-3" />
                              <span>เปิด</span>
                            </>
                          ) : (
                            <>
                              <LightbulbOff className="h-3 w-3" />
                              <span>ปิด</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}

                  {backlitBoards.map((board) => {
                    const isOn = Boolean(board.props?.backlitLed?.enabled);
                    const color = board.props?.backlitLed?.color || '#ffbf80';
                    return (
                      <div
                        key={`backlit_${board.id}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-black/25 px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => selectObject(board.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-90"
                          title="คลิกเพื่อเลือกแผ่นไดคัทนี้"
                        >
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full border border-white/30 transition-opacity ${
                              isOn ? 'opacity-100' : 'opacity-25'
                            }`}
                            style={{
                              backgroundColor: color,
                              boxShadow: isOn ? `0 0 8px ${color}` : 'none',
                            }}
                          />
                          <span
                            className={`truncate text-[11px] font-medium ${
                              isOn ? 'text-slate-100' : 'text-slate-500'
                            }`}
                          >
                            ไฟหลัง: {board.name || 'แผ่นไดคัท'}
                          </span>
                          <span className="shrink-0 rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-semibold tabular-nums text-amber-200">
                            {resolveLightWatts(board.props?.backlitLed, 'backlit_led')}W
                          </span>
                          {typeof board.props?.backlitLed?.kelvin === 'number' ? (
                            <span className="shrink-0 rounded bg-white/8 px-1 py-0.5 text-[9px] font-medium tabular-nums text-slate-300">
                              {Math.round(board.props.backlitLed.kelvin)}K
                            </span>
                          ) : board.props?.backlitLed?.kelvin === null ? (
                            <span className="shrink-0 rounded bg-pink-500/20 px-1 py-0.5 text-[9px] font-semibold text-pink-200">
                              RGB
                            </span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleLightEnabled(board.id)}
                          className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition-colors ${
                            isOn
                              ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                              : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-slate-200'
                          }`}
                        >
                          {isOn ? (
                            <>
                              <Lightbulb className="h-3 w-3" />
                              <span>เปิด</span>
                            </>
                          ) : (
                            <>
                              <LightbulbOff className="h-3 w-3" />
                              <span>ปิด</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()
        )}
      </SectionCard>

      {/* View Toggles & Human Scale */}
      <SectionCard title="ตัวช่วยวัดขนาดและมุมมอง">
        <div className="space-y-1.5">
          <ToggleRow
            label="แสดงตารางกริด (ซม.)"
            checked={environment?.showGrid}
            onChange={(val) => setEnvironment({ showGrid: val })}
          />
          <ToggleRow
            label="แสดงเส้นบอกขนาด"
            checked={environment?.showDimensions}
            onChange={(val) => setEnvironment({ showDimensions: val })}
          />
          <ToggleRow
            label="แสดงหุ่นคนเทียบสเกล"
            checked={environment?.showHumanRef}
            onChange={(val) => setEnvironment({ showHumanRef: val })}
          />
        </div>

        {environment?.showHumanRef ? (
          <div className="mt-2 rounded-xl border border-white/8 bg-black/25 p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-slate-300">ส่วนสูงหุ่นคน</span>
              <span className="font-semibold text-violet-200">
                {Math.round(environment?.humanHeightCm || 168)} ซม.
              </span>
            </div>
            <input
              type="range"
              min={150}
              max={185}
              step={1}
              value={environment?.humanHeightCm || 168}
              onChange={(e) =>
                setEnvironment({ humanHeightCm: Number(e.target.value) })
              }
              className="studio-range w-full cursor-pointer"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>150 ซม.</span>
              <span>168 ซม.</span>
              <span>185 ซม.</span>
            </div>
          </div>
        ) : null}
      </SectionCard>

      {/* Global Floral Palette */}
      <SectionCard title="เปลี่ยนโทนสีดอกไม้ทั้งฉาก (1 คลิก)">
        <div className="grid grid-cols-2 gap-1.5">
          {FLORAL_PALETTES.map((pal) => (
            <button
              key={pal.id}
              type="button"
              onClick={() => {
                applyFloralPalette(pal);
                setColorPalette([pal.primary, pal.secondary, pal.accent, pal.leafColor]);
                onNotify?.(`เปลี่ยนสีดอกไม้ทั้งฉากเป็น ${pal.name} แล้ว`, 'success');
              }}
              className="flex flex-col gap-1.5 rounded-xl border border-white/8 bg-black/25 p-2 text-left transition-colors hover:border-violet-400/50 hover:bg-white/8"
            >
              <div className="flex w-full items-center gap-1">
                <span className="h-3.5 flex-1 rounded" style={{ backgroundColor: pal.primary }} />
                <span className="h-3.5 flex-1 rounded" style={{ backgroundColor: pal.secondary }} />
                <span className="h-3.5 flex-1 rounded" style={{ backgroundColor: pal.accent }} />
                <span className="h-3.5 w-3.5 rounded" style={{ backgroundColor: pal.leafColor }} />
              </div>
              <span className="truncate text-[11px] font-medium text-slate-200">
                {pal.name}
              </span>
            </button>
          ))}
        </div>
      </SectionCard>

      {/* Project Draft & JSON Import/Export */}
      <SectionCard title="บันทึกและสำรองโปรเจกต์">
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-violet-600/25 border border-violet-400/35 px-3 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-600/35"
          >
            <Save className="h-3.5 w-3.5" />
            <span>บันทึกแบบร่างในเครื่อง</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5" />
              <span>ส่งออก .json</span>
            </button>

            <button
              type="button"
              onClick={() => importJsonInputRef.current?.click()}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
            >
              <FolderUp className="h-3.5 w-3.5" />
              <span>นำเข้า .json</span>
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  );

  const renderMultiSelectInspector = () => {
    const unlockedItems = selectedObjects.filter((o) => !o.locked);
    const lockedCount = selectedObjects.length - unlockedItems.length;
    const allLocked = selectedObjects.every((o) => o.locked);
    const refItems = unlockedItems.length > 0 ? unlockedItems : selectedObjects;
    const avgX = roundCm(
      refItems.reduce((s, o) => s + (Number(o.positionCm?.[0]) || 0), 0) / refItems.length,
      1
    );
    const minY = roundCm(
      Math.min(...refItems.map((o) => Number(o.positionCm?.[1]) || 0)),
      1
    );
    const avgZ = roundCm(
      refItems.reduce((s, o) => s + (Number(o.positionCm?.[2]) || 0), 0) / refItems.length,
      1
    );

    const nudgeGroupAxis = (axisIdx, nextTargetVal, meta) => {
      const idSet = new Set(activeSelectedIds);
      const freshUnlocked = useSceneStore
        .getState()
        .objects.filter((o) => idSet.has(o.id) && !o.locked);
      if (freshUnlocked.length === 0) return;

      let currentAnchor = 0;
      if (axisIdx === 0) {
        currentAnchor = roundCm(
          freshUnlocked.reduce((s, o) => s + (Number(o.positionCm?.[0]) || 0), 0) /
            freshUnlocked.length,
          1
        );
      } else if (axisIdx === 1) {
        currentAnchor = roundCm(
          Math.min(...freshUnlocked.map((o) => Number(o.positionCm?.[1]) || 0)),
          1
        );
      } else {
        currentAnchor = roundCm(
          freshUnlocked.reduce((s, o) => s + (Number(o.positionCm?.[2]) || 0), 0) /
            freshUnlocked.length,
          1
        );
      }

      const delta = roundCm(nextTargetVal - currentAnchor, 1);
      if (delta === 0) return;

      moveObjectsByDelta(
        activeSelectedIds,
        axisIdx === 0 ? [delta, 0, 0] : axisIdx === 1 ? [0, delta, 0] : [0, 0, delta],
        { lockFloorY: false, recordHistory: !meta?.continuous }
      );
    };

    const handleDropGroupToFloor = () => {
      if (unlockedItems.length === 0) {
        onNotify?.('ชิ้นงานที่เลือกถูกล็อกอยู่ทั้งหมด', 'warning');
        return;
      }
      const patchesById = {};
      unlockedItems.forEach((item) => {
        const curX = Number(item.positionCm?.[0]) || 0;
        const curY = Number(item.positionCm?.[1]) || 0;
        const curZ = Number(item.positionCm?.[2]) || 0;
        const patch = {
          positionCm: [roundCm(curX, 1), 0, roundCm(curZ, 1)],
        };
        if (item.type === 'light' && Array.isArray(item.props?.targetCm)) {
          const dy = -curY;
          patch.propsPatch = {
            targetCm: [
              roundCm(Number(item.props.targetCm[0]) || 0, 1),
              roundCm((Number(item.props.targetCm[1]) || 0) + dy, 1),
              roundCm(Number(item.props.targetCm[2]) || 0, 1),
            ],
          };
        }
        patchesById[item.id] = patch;
      });
      updateObjectsBatch(patchesById);
      onNotify?.('วางชิ้นงานที่เลือกติดพื้นทั้งหมดแล้ว', 'info');
    };

    const handleToggleGroupLock = () => {
      const nextLocked = !allLocked;
      const patchesById = {};
      selectedObjects.forEach((item) => {
        patchesById[item.id] = { locked: nextLocked };
      });
      updateObjectsBatch(patchesById);
      onNotify?.(
        nextLocked
          ? `ล็อกชิ้นงานทั้ง ${selectedObjects.length} ชิ้นแล้ว`
          : `ปลดล็อกชิ้นงานทั้ง ${selectedObjects.length} ชิ้นแล้ว`,
        'info'
      );
    };

    return (
      <div className="space-y-3.5 pb-4">
        {/* Multi-Select Header */}
        <div className="space-y-2.5 border-b border-white/10 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Layers className="h-4 w-4 shrink-0 text-violet-300" />
              <h2 className="truncate text-xs font-semibold text-white">
                เลือกอยู่ {selectedObjects.length} ชิ้นพร้อมกัน
              </h2>
            </div>
            <button
              type="button"
              onClick={() => clearSelection()}
              className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              ล้างการเลือก
            </button>
          </div>

          {/* 4-Button Quick Action Row */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={handleDropGroupToFloor}
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-1 py-1.5 text-[10px] font-medium leading-tight text-slate-200 transition-colors hover:bg-white/10"
              title="วางชิ้นงานที่เลือกติดพื้นทั้งหมด (Y = 0)"
            >
              <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-300" />
              <span className="text-center">ติดพื้นทั้งหมด</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const count = selectedObjects.length;
                duplicateObjects(activeSelectedIds);
                onNotify?.(`ทำสำเนา ${count} ชิ้นแล้ว`, 'info');
              }}
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-1 py-1.5 text-[10px] font-medium leading-tight text-slate-200 transition-colors hover:bg-white/10"
              title="ทำซ้ำชิ้นงานที่เลือกทั้งหมด"
            >
              <Copy className="h-3.5 w-3.5 text-sky-300" />
              <span className="text-center">ทำซ้ำกลุ่ม</span>
            </button>

            <button
              type="button"
              onClick={handleToggleGroupLock}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[10px] font-medium leading-tight transition-colors ${
                allLocked
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10'
              }`}
              title={allLocked ? 'ปลดล็อกทั้งหมด' : 'ล็อกทั้งหมด'}
            >
              {allLocked ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
              <span className="text-center">{allLocked ? 'ปลดล็อก' : 'ล็อก'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const count = selectedObjects.length;
                removeObjects(activeSelectedIds);
                onNotify?.(`ลบชิ้นงาน ${count} ชิ้นแล้ว`, 'info');
              }}
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl border border-rose-400/25 bg-rose-500/10 px-1 py-1.5 text-[10px] font-medium leading-tight text-rose-300 transition-colors hover:bg-rose-500/20"
              title="ลบชิ้นงานที่เลือกทั้งหมด"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="text-center">ลบกลุ่ม</span>
            </button>
          </div>

          {/* 3D Transform Mode Quick Switch */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setTransformMode('translate')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2 text-[11px] font-semibold transition-colors ${
                transformMode === 'translate'
                  ? 'border-violet-400/60 bg-violet-600 text-white'
                  : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10'
              }`}
              title="เปิดโหมดเลื่อนกลุ่มบนจอ 3D (คีย์ลัด G)"
            >
              <Move className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">เลื่อนกลุ่มบนจอ 3D (G)</span>
            </button>

            <button
              type="button"
              onClick={() => setTransformMode('rotate')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2 text-[11px] font-semibold transition-colors ${
                transformMode === 'rotate'
                  ? 'border-violet-400/60 bg-violet-600 text-white'
                  : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10'
              }`}
              title="เปิดโหมดหมุนกลุ่มบนจอ 3D (คีย์ลัด R)"
            >
              <RotateCw className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">หมุนกลุ่มบนจอ 3D (R)</span>
            </button>
          </div>
        </div>

        {/* Group Position Nudge */}
        <SectionCard title="ขยับตำแหน่งกลุ่มพร้อมกัน (ซม.)">
          <div className="grid grid-cols-3 gap-1.5">
            <NumberStepper
              label="ซ้าย-ขวา (X)"
              value={avgX}
              step={5}
              onChange={(v, meta) => nudgeGroupAxis(0, v, meta)}
              compact
            />
            <NumberStepper
              label="สูงจากพื้น (Y)"
              value={minY}
              step={5}
              min={0}
              onChange={(v, meta) => nudgeGroupAxis(1, v, meta)}
              compact
            />
            <NumberStepper
              label="หน้า-หลัง (Z)"
              value={avgZ}
              step={5}
              onChange={(v, meta) => nudgeGroupAxis(2, v, meta)}
              compact
            />
          </div>
          {lockedCount > 0 ? (
            <p className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              มีชิ้นงานที่ล็อกอยู่ {lockedCount} ชิ้น จะไม่ถูกขยับ
            </p>
          ) : null}
        </SectionCard>

        {/* Group Rotate Around Center */}
        <SectionCard title="หมุนกลุ่มรอบจุดกลาง (Y°)">
          <div className="grid grid-cols-4 gap-1.5">
            {[-45, 15, 45, 90].map((deg) => (
              <button
                key={deg}
                type="button"
                onClick={() => rotateObjectsAroundCenter(activeSelectedIds, deg)}
                className="h-8 rounded-lg border border-white/10 bg-black/25 text-[11px] font-semibold text-slate-200 transition-colors hover:border-violet-400/40 hover:bg-violet-500/15"
              >
                {deg > 0 ? `+${deg}°` : `${deg}°`}
              </button>
            ))}
          </div>
        </SectionCard>

        {/* Selected Items List */}
        <SectionCard title={`รายการที่เลือก (${selectedObjects.length})`}>
          <div className="studio-scroll max-h-56 space-y-1 overflow-y-auto pr-0.5">
            {selectedObjects.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-black/25 px-2.5 py-1.5 transition-colors hover:border-white/15"
              >
                <button
                  type="button"
                  onClick={() => selectObject(item.id)}
                  className="min-w-0 flex-1 truncate text-left text-xs font-medium text-slate-200 transition-colors hover:text-violet-200"
                  title="คลิกเพื่อเลือกแก้ไขเฉพาะชิ้นนี้"
                >
                  {item.name || item.id}
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  {item.locked ? (
                    <span className="inline-flex items-center gap-0.5 rounded-md border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                      <Lock className="h-2.5 w-2.5" />
                      ล็อก
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => toggleSelectObject(item.id)}
                    aria-label={`นำ ${item.name || 'ชิ้นงาน'} ออกจากการเลือก`}
                    title="นำออกจากการเลือก"
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    );
  };

  const renderSelectedObjectInspector = () => {
    if (selectedObjects.length > 1) {
      return renderMultiSelectInspector();
    }

    if (!selectedObj) {
      return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-5 py-10 text-center">
          <Sliders className="mb-2.5 h-7 w-7 text-slate-500" />
          <p className="text-sm font-semibold text-slate-200">ยังไม่ได้เลือกชิ้นงาน</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            แตะชิ้นงานบนพื้นที่ 3D หรือเลือกจากแท็บเลเยอร์เพื่อปรับขนาด สี และตำแหน่ง
          </p>
        </div>
      );
    }

    const pos = selectedObj.positionCm || [0, 0, 0];
    const rot = selectedObj.rotationDeg || [0, 0, 0];
    const props = selectedObj.props || {};

    const setPosAxis = (axisIdx, nextVal, meta) => {
      const fresh = useSceneStore
        .getState()
        .objects.find((o) => o.id === selectedObj.id);
      const basePos = fresh?.positionCm || selectedObj.positionCm || [0, 0, 0];
      const next = [...basePos];
      next[axisIdx] = roundCm(nextVal, 1);
      updateObject(
        selectedObj.id,
        { positionCm: next },
        { recordHistory: !meta?.continuous }
      );
    };

    const setRotAxis = (axisIdx, nextVal, meta) => {
      const fresh = useSceneStore
        .getState()
        .objects.find((o) => o.id === selectedObj.id);
      const baseRot = fresh?.rotationDeg || selectedObj.rotationDeg || [0, 0, 0];
      const next = [...baseRot];
      const wrapped = (((Number(nextVal) || 0) % 360) + 360) % 360;
      const clean = roundCm(wrapped, 1);
      next[axisIdx] = clean >= 360 ? 0 : clean;
      updateObject(
        selectedObj.id,
        { rotationDeg: next },
        { recordHistory: !meta?.continuous }
      );
    };

    const stackCandidates = objects.filter(
      (o) => o.id !== selectedObj.id && o.visible !== false && o.type !== 'light'
    );

    return (
      <div className="space-y-3.5 pb-4">
        {/* Object Header + Quick Actions */}
        <div className="space-y-2 border-b border-white/10 pb-3">
          <input
            type="text"
            value={selectedObj.name || ''}
            onChange={(e) =>
              updateObject(selectedObj.id, { name: e.target.value }, { recordHistory: false })
            }
            aria-label="ชื่อชิ้นงาน"
            className="h-9 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-xs font-semibold text-white outline-none focus:border-violet-400"
          />

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPosAxis(1, 0);
                onNotify?.('วางชิ้นงานติดพื้นแล้ว', 'info');
              }}
              className="flex h-9 items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/10"
              title="วางติดพื้น (Y = 0)"
            >
              <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-300" />
              <span>ติดพื้น</span>
            </button>

            <button
              type="button"
              onClick={() => {
                duplicateObject(selectedObj.id);
                onNotify?.('ทำสำเนาชิ้นงานแล้ว', 'info');
              }}
              className="flex h-9 items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/10"
              title="ทำซ้ำชิ้นงาน"
            >
              <Copy className="h-3.5 w-3.5 text-sky-300" />
              <span>ทำซ้ำ</span>
            </button>

            <button
              type="button"
              onClick={() =>
                updateObject(selectedObj.id, { locked: !selectedObj.locked })
              }
              className={`flex h-9 items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-medium transition-colors ${
                selectedObj.locked
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10'
              }`}
              title={selectedObj.locked ? 'ปลดล็อกตำแหน่ง' : 'ล็อกตำแหน่ง'}
            >
              {selectedObj.locked ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
              <span>{selectedObj.locked ? 'ล็อกอยู่' : 'ล็อก'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const name = selectedObj.name;
                removeObject(selectedObj.id);
                onNotify?.(`ลบ ${name} แล้ว`, 'info');
              }}
              className="flex h-9 items-center justify-center gap-1 rounded-xl border border-rose-400/25 bg-rose-500/10 px-1.5 text-[11px] font-medium text-rose-300 transition-colors hover:bg-rose-500/20"
              title="ลบชิ้นงาน"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>ลบ</span>
            </button>
          </div>

          {/* Quick Uniform Scale Bar (visible right at top for boards, florals, cakes, primitives!) */}
          {selectedObj.type !== 'light' ? (
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const factor = 0.9;
                  if (selectedObj.type === 'png_board') {
                    updateObjectProps(selectedObj.id, {
                      widthCm: Math.max(10, roundCm((Number(props.widthCm) || 100) * factor, 1)),
                      heightCm: Math.max(10, roundCm((Number(props.heightCm) || 180) * factor, 1)),
                    });
                  } else if (selectedObj.type === 'floral') {
                    updateObjectProps(selectedObj.id, {
                      widthCm: Math.max(10, roundCm((Number(props.widthCm) || 55) * factor, 1)),
                      heightCm: Math.max(10, roundCm((Number(props.heightCm) || 48) * factor, 1)),
                      depthCm: Math.max(10, roundCm((Number(props.depthCm) || 42) * factor, 1)),
                      bloomScale: Math.max(0.45, roundCm((Number(props.bloomScale) || 1) * factor, 2)),
                    });
                  } else if (selectedObj.type === 'primitive') {
                    if (isTableShape(props.shape)) {
                      updateObjectProps(selectedObj.id, buildScaledTableProps(props, factor));
                    } else if (props.shape === 'cylinder') {
                      updateObjectProps(selectedObj.id, {
                        diameterCm: Math.max(
                          8,
                          roundCm((Number(props.diameterCm) || 50) * factor, 1)
                        ),
                        heightCm: Math.max(
                          5,
                          roundCm((Number(props.heightCm) || 75) * factor, 1)
                        ),
                      });
                    } else if (props.shape === 'carpet') {
                      updateObjectProps(selectedObj.id, {
                        widthCm: Math.max(40, roundCm((Number(props.widthCm) || 400) * factor, 1)),
                        depthCm: Math.max(30, roundCm((Number(props.depthCm) || 140) * factor, 1)),
                      });
                    } else {
                      updateObjectProps(selectedObj.id, {
                        widthCm: Math.max(10, roundCm((Number(props.widthCm) || 80) * factor, 1)),
                        heightCm: Math.max(10, roundCm((Number(props.heightCm) || 100) * factor, 1)),
                        depthCm: Math.max(2, roundCm((Number(props.depthCm) || 40) * factor, 1)),
                      });
                    }
                  } else if (selectedObj.type === 'money_cake') {
                    const tiers = Array.isArray(props.tiers) ? props.tiers : [];
                    updateObjectProps(selectedObj.id, {
                      tiers: tiers.map((t) => ({
                        ...t,
                        diameterCm: Math.max(10, roundCm((Number(t.diameterCm) || 30) * factor, 1)),
                        heightCm: Math.max(6, roundCm((Number(t.heightCm) || 15) * factor, 1)),
                      })),
                    });
                  }
                }}
                className="flex h-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10 active:bg-violet-500/25"
              >
                ย่อ −10%
              </button>
              <button
                type="button"
                onClick={() => {
                  const factor = 1.1;
                  if (selectedObj.type === 'png_board') {
                    updateObjectProps(selectedObj.id, {
                      widthCm: Math.min(800, roundCm((Number(props.widthCm) || 100) * factor, 1)),
                      heightCm: Math.min(500, roundCm((Number(props.heightCm) || 180) * factor, 1)),
                    });
                  } else if (selectedObj.type === 'floral') {
                    updateObjectProps(selectedObj.id, {
                      widthCm: Math.min(350, roundCm((Number(props.widthCm) || 55) * factor, 1)),
                      heightCm: Math.min(280, roundCm((Number(props.heightCm) || 48) * factor, 1)),
                      depthCm: Math.min(200, roundCm((Number(props.depthCm) || 42) * factor, 1)),
                      bloomScale: Math.min(2.2, roundCm((Number(props.bloomScale) || 1) * factor, 2)),
                    });
                  } else if (selectedObj.type === 'primitive') {
                    if (isTableShape(props.shape)) {
                      updateObjectProps(selectedObj.id, buildScaledTableProps(props, factor));
                    } else if (props.shape === 'cylinder') {
                      updateObjectProps(selectedObj.id, {
                        diameterCm: Math.min(
                          400,
                          roundCm((Number(props.diameterCm) || 50) * factor, 1)
                        ),
                        heightCm: Math.min(
                          400,
                          roundCm((Number(props.heightCm) || 75) * factor, 1)
                        ),
                      });
                    } else if (props.shape === 'carpet') {
                      updateObjectProps(selectedObj.id, {
                        widthCm: Math.min(1000, roundCm((Number(props.widthCm) || 400) * factor, 1)),
                        depthCm: Math.min(600, roundCm((Number(props.depthCm) || 140) * factor, 1)),
                      });
                    } else {
                      updateObjectProps(selectedObj.id, {
                        widthCm: Math.min(800, roundCm((Number(props.widthCm) || 80) * factor, 1)),
                        heightCm: Math.min(500, roundCm((Number(props.heightCm) || 100) * factor, 1)),
                        depthCm: Math.min(500, roundCm((Number(props.depthCm) || 40) * factor, 1)),
                      });
                    }
                  } else if (selectedObj.type === 'money_cake') {
                    const tiers = Array.isArray(props.tiers) ? props.tiers : [];
                    updateObjectProps(selectedObj.id, {
                      tiers: tiers.map((t) => ({
                        ...t,
                        diameterCm: Math.min(160, roundCm((Number(t.diameterCm) || 30) * factor, 1)),
                        heightCm: Math.min(60, roundCm((Number(t.heightCm) || 15) * factor, 1)),
                      })),
                    });
                  }
                }}
                className="flex h-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10 active:bg-violet-500/25"
              >
                ขยาย +10%
              </button>
              <button
                type="button"
                onClick={() =>
                  setTransformMode(transformMode === 'scale' ? 'translate' : 'scale')
                }
                className={`flex h-9 items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-semibold transition-colors ${
                  transformMode === 'scale'
                    ? 'border-violet-400/60 bg-violet-600 text-white'
                    : 'border-violet-400/30 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'
                }`}
                title="เปิดแกนดึงย่อ-ขยายบนจอ 3D (คีย์ลัด S)"
              >
                <Scaling className="h-3.5 w-3.5 shrink-0" />
                <span>ดึง 3D</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Position & Rotation */}
        <SectionCard title="ตำแหน่ง (ซม.) และการหมุน">
          <div className="grid grid-cols-3 gap-1.5">
            <NumberStepper
              label="ซ้าย-ขวา (X)"
              value={pos[0]}
              step={5}
              onChange={(v, meta) => setPosAxis(0, v, meta)}
              compact
            />
            <NumberStepper
              label="สูงจากพื้น (Y)"
              value={pos[1]}
              step={5}
              min={0}
              onChange={(v, meta) => setPosAxis(1, v, meta)}
              compact
            />
            <NumberStepper
              label="หน้า-หลัง (Z)"
              value={pos[2]}
              step={5}
              onChange={(v, meta) => setPosAxis(2, v, meta)}
              compact
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <NumberStepper
              label="หมุนซ้าย-ขวา (Y°)"
              value={rot[1]}
              step={5}
              min={-720}
              max={720}
              onChange={(v, meta) => setRotAxis(1, v, meta)}
              compact
            />
            <NumberStepper
              label="เอียงหน้า (X°)"
              value={rot[0]}
              step={5}
              min={-720}
              max={720}
              onChange={(v, meta) => setRotAxis(0, v, meta)}
              compact
            />
            <NumberStepper
              label="เอียงข้าง (Z°)"
              value={rot[2]}
              step={5}
              min={-720}
              max={720}
              onChange={(v, meta) => setRotAxis(2, v, meta)}
              compact
            />
          </div>

          {/* Quick Rotation Buttons */}
          <div className="flex items-center gap-1.5 pt-0.5">
            {[15, 45, 90].map((deg) => (
              <button
                key={deg}
                type="button"
                onClick={() => setRotAxis(1, ((rot[1] || 0) + deg) % 360)}
                className="h-8 flex-1 rounded-lg border border-white/10 bg-black/25 text-[11px] font-semibold text-slate-200 transition-colors hover:border-violet-400/40 hover:bg-violet-500/15"
              >
                +{deg}°
              </button>
            ))}
            <button
              type="button"
              onClick={() => updateObject(selectedObj.id, { rotationDeg: [0, 0, 0] })}
              title="รีเซ็ตมุมหมุนเป็น 0°"
              className="flex h-8 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/25 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Quick Stack On Top Helper */}
          {selectedObj.type !== 'light' && stackCandidates.length > 0 ? (
            <div className="pt-1">
              <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-400">
                <Layers className="h-3 w-3" />
                <span>วางซ้อนบนชิ้นงานอื่นอัตโนมัติ</span>
              </label>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleStackOnTarget(e.target.value);
                }}
                className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-200 outline-none focus:border-violet-400"
              >
                <option value="">เลือกชิ้นงานฐานเพื่อวางซ้อนด้านบน...</option>
                {stackCandidates.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    วางบน: {cand.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </SectionCard>

        {/* TYPE-SPECIFIC: PNG BOARD */}
        {selectedObj.type === 'png_board' ? (
          <>
            <SectionCard title="รูปภาพ PNG ไดคัท">
              <button
                type="button"
                onClick={() => replacePngInputRef.current?.click()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-3 text-xs font-semibold text-white shadow-lg shadow-violet-950/40 transition-colors hover:bg-violet-500"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {props.asset?.dataUrl ? 'เปลี่ยน / แทนที่รูป PNG' : 'อัปโหลดรูป PNG พื้นหลังใส'}
                </span>
              </button>

              {props.asset?.dataUrl ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-white/8 bg-black/30 p-2">
                  <img
                    src={props.asset.dataUrl}
                    alt={selectedObj.name}
                    className="h-12 w-12 shrink-0 rounded-lg bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:10px_10px] object-contain p-1"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-200">
                      {props.asset.fileName || 'ไฟล์รูป PNG'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {props.asset.pixelWidth && props.asset.pixelHeight
                        ? `${props.asset.pixelWidth} × ${props.asset.pixelHeight} px`
                        : 'พร้อมแสดงผล 3D'}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  เมื่ออัปโหลดรูป PNG ตำแหน่งและความสูงของแผ่นร่างจะถูกรักษาไว้ตรงจุดเดิม
                </p>
              )}

              {/* 2-Sided Board Controls */}
              {(() => {
                const backMode =
                  props.backMode || (props.backAsset?.dataUrl ? 'custom' : 'solid');
                return (
                  <div className="mt-2 space-y-2 border-t border-white/8 pt-2.5">
                    <span className="block text-[11px] font-medium text-slate-300">
                      ด้านหลังแผ่น (พิมพ์ 1 ด้าน / 2 ด้าน)
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { id: 'solid', label: 'สีพื้นเรียบ' },
                        { id: 'same_front', label: '2 ด้าน (ลายหน้า)' },
                        { id: 'custom', label: '2 ด้าน (รูปแยก)' },
                      ].map((opt) => {
                        const active = backMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateObjectProps(selectedObj.id, { backMode: opt.id })
                            }
                            className={`h-8 rounded-lg border px-1 text-[10px] font-semibold transition-colors ${
                              active
                                ? 'border-violet-400/60 bg-violet-600 text-white'
                                : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {backMode === 'solid' ? (
                      <p className="text-[10px] text-slate-500">
                        ด้านหลังทึบตามสีด้านหลังที่เลือกไว้ ไม่เห็นภาพทะลุ
                      </p>
                    ) : null}

                    {backMode === 'same_front' ? (
                      <ToggleRow
                        label="กลับด้านซ้าย-ขวา (ให้อ่านตัวหนังสือตรง)"
                        hint="ปิดไว้หากขอบไดคัทซ้าย-ขวาไม่เท่ากันเพื่อให้ตรงขอบ"
                        checked={Boolean(props.backFlipX)}
                        onChange={(backFlipX) =>
                          updateObjectProps(selectedObj.id, { backFlipX })
                        }
                      />
                    ) : null}

                    {backMode === 'custom' ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => backPngInputRef.current?.click()}
                          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
                        >
                          <Upload className="h-3.5 w-3.5 text-violet-300" />
                          <span>
                            {props.backAsset?.dataUrl
                              ? 'เปลี่ยนรูปด้านหลัง'
                              : 'อัปโหลดรูปด้านหลัง (PNG/JPG/WebP)'}
                          </span>
                        </button>

                        {props.backAsset?.dataUrl ? (
                          <div className="flex items-center gap-2 rounded-xl border border-white/8 bg-black/30 p-1.5">
                            <img
                              src={props.backAsset.dataUrl}
                              alt="ด้านหลัง"
                              className="h-10 w-10 shrink-0 rounded-lg bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:10px_10px] object-contain p-0.5"
                            />
                            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">
                              {props.backAsset.fileName || 'รูปด้านหลัง'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                updateObjectProps(selectedObj.id, { backAsset: null });
                                onNotify?.('ลบรูปด้านหลังแล้ว', 'info');
                              }}
                              className="shrink-0 rounded-lg border border-rose-400/25 bg-rose-500/10 px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/20"
                            >
                              ลบ
                            </button>
                          </div>
                        ) : (
                          <p className="text-[10px] text-slate-500">
                            อัปโหลดรูปสำหรับพิมพ์ด้านหลังแยกจากด้านหน้า
                          </p>
                        )}

                        <ToggleRow
                          label="กลับด้านซ้าย-ขวาด้านหลัง"
                          checked={Boolean(props.backFlipX)}
                          onChange={(backFlipX) =>
                            updateObjectProps(selectedObj.id, { backFlipX })
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })()}
            </SectionCard>

            <SectionCard
              title="ขนาดแผ่น (ซม.)"
              right={
                <button
                  type="button"
                  onClick={() => setKeepAspect((v) => !v)}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                    keepAspect
                      ? 'bg-violet-500/25 text-violet-200'
                      : 'bg-white/5 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {keepAspect ? (
                    <Link2 className="h-3 w-3" />
                  ) : (
                    <Link2Off className="h-3 w-3" />
                  )}
                  <span>ล็อกสัดส่วน</span>
                </button>
              }
            >
              <div className="grid grid-cols-2 gap-2">
                <NumberStepper
                  label="กว้าง (ซม.)"
                  value={props.widthCm}
                  step={5}
                  min={5}
                  max={1000}
                  onChange={(nextW, meta) => {
                    const opts = { recordHistory: !meta?.continuous };
                    if (keepAspect && props.heightCm > 0) {
                      const ratio =
                        props.asset?.aspectRatio ||
                        (props.widthCm > 0 ? props.widthCm / props.heightCm : 1);
                      updateObjectProps(
                        selectedObj.id,
                        {
                          widthCm: nextW,
                          heightCm: Math.max(5, roundCm(nextW / ratio, 1)),
                        },
                        opts
                      );
                    } else {
                      updateObjectProps(selectedObj.id, { widthCm: nextW }, opts);
                    }
                  }}
                />
                <NumberStepper
                  label="สูง (ซม.)"
                  value={props.heightCm}
                  step={5}
                  min={5}
                  max={600}
                  onChange={(nextH, meta) => {
                    const opts = { recordHistory: !meta?.continuous };
                    if (keepAspect && props.widthCm > 0) {
                      const ratio =
                        props.asset?.aspectRatio ||
                        (props.heightCm > 0 ? props.widthCm / props.heightCm : 1);
                      updateObjectProps(
                        selectedObj.id,
                        {
                          heightCm: nextH,
                          widthCm: Math.max(5, roundCm(nextH * ratio, 1)),
                        },
                        opts
                      );
                    } else {
                      updateObjectProps(selectedObj.id, { heightCm: nextH }, opts);
                    }
                  }}
                />
              </div>
            </SectionCard>

            <SectionCard title="วัสดุ ความหนา และขาตั้ง">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">ชนิดวัสดุ</label>
                <select
                  value={props.materialType || 'foam'}
                  onChange={(e) => {
                    const matKey = e.target.value;
                    const mat = BOARD_MATERIALS[matKey];
                    updateObjectProps(selectedObj.id, {
                      materialType: matKey,
                      thicknessMm: mat?.defaultThicknessMm ?? props.thicknessMm,
                      edgeColor: mat?.defaultEdgeColor ?? props.edgeColor,
                    });
                  }}
                  className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-100 outline-none focus:border-violet-400"
                >
                  {Object.values(BOARD_MATERIALS).map((mat) => (
                    <option key={mat.id} value={mat.id}>
                      {mat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] text-slate-400">
                  ความหนาแผ่น (มม.)
                </span>
                <div className="grid grid-cols-7 gap-1">
                  {BOARD_THICKNESS_OPTIONS.map((mm) => {
                    const active = Number(props.thicknessMm) === mm;
                    return (
                      <button
                        key={mm}
                        type="button"
                        onClick={() => updateObjectProps(selectedObj.id, { thicknessMm: mm })}
                        className={`h-8 rounded-lg text-[11px] font-semibold transition-colors ${
                          active
                            ? 'bg-violet-600 text-white'
                            : 'border border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {mm}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <ColorSwatchInput
                  label="สีขอบข้าง"
                  value={props.edgeColor}
                  onChange={(color, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { edgeColor: color },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                />
                <ColorSwatchInput
                  label="สีด้านหลัง"
                  value={props.backColor}
                  onChange={(color, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { backColor: color },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">รูปแบบขาตั้ง</label>
                <select
                  value={props.standType || 'none'}
                  onChange={(e) =>
                    updateObjectProps(selectedObj.id, { standType: e.target.value })
                  }
                  className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-100 outline-none focus:border-violet-400"
                >
                  {BOARD_STANDS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </SectionCard>

            <SectionCard title="ไฟซ่อนขอบหลัง (Backlit LED)">
              <ToggleRow
                label="เปิดไฟเรืองแสงหลังแผ่น"
                checked={props.backlitLed?.enabled}
                onChange={(enabled) =>
                  updateObjectProps(selectedObj.id, {
                    backlitLed: {
                      color: '#ffbf80',
                      watts: 24,
                      intensity: wattsToIntensity(24, 'backlit_led'),
                      ...(props.backlitLed || {}),
                      enabled,
                    },
                  })
                }
              />
              {props.backlitLed?.enabled ? (
                (() => {
                  const activeBacklitMode =
                    backlitModePref ||
                    (props.backlitLed?.kelvin === null ? 'rgb' : 'kelvin');
                  const currentLedColor = (
                    props.backlitLed?.color || '#ffbf80'
                  ).toLowerCase();
                  return (
                    <div className="space-y-2 pt-1">
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-black/30 p-0.5">
                          <button
                            type="button"
                            onClick={() => setBacklitModePref('kelvin')}
                            className={`h-6 rounded-lg px-2 text-[10px] font-semibold transition-colors ${
                              activeBacklitMode === 'kelvin'
                                ? 'bg-violet-600/35 text-white ring-1 ring-violet-400/50'
                                : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                            }`}
                          >
                            เควิล
                          </button>
                          <button
                            type="button"
                            onClick={() => setBacklitModePref('rgb')}
                            className={`h-6 rounded-lg px-2 text-[10px] font-semibold transition-colors ${
                              activeBacklitMode === 'rgb'
                                ? 'bg-pink-500/25 text-white ring-1 ring-pink-400/50'
                                : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                            }`}
                          >
                            สีสัน RGB
                          </button>
                        </div>

                        {activeBacklitMode === 'kelvin' ? (
                          <div className="grid grid-cols-5 gap-1">
                            {KELVIN_PRESETS.filter((p) =>
                              [2700, 3000, 4000, 5600, 6500].includes(p.kelvin)
                            ).map((p) => {
                              const active =
                                typeof props.backlitLed?.kelvin === 'number' &&
                                Math.abs(props.backlitLed.kelvin - p.kelvin) <= 150;
                              const dotColor = p.color || kelvinToHex(p.kelvin);
                              return (
                                <button
                                  key={p.kelvin}
                                  type="button"
                                  title={`${p.shortLabel || `${p.kelvin}K`} — ${p.label}`}
                                  onClick={() => {
                                    const fresh = useSceneStore
                                      .getState()
                                      .objects.find((o) => o.id === selectedObj.id);
                                    const freshLed =
                                      fresh?.props?.backlitLed || props.backlitLed || {};
                                    updateObjectProps(selectedObj.id, {
                                      backlitLed: {
                                        ...freshLed,
                                        kelvin: p.kelvin,
                                        color: dotColor,
                                      },
                                    });
                                  }}
                                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-[9px] font-semibold tabular-nums transition-colors ${
                                    active
                                      ? 'border-violet-400/60 bg-violet-600/30 text-white'
                                      : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
                                  }`}
                                >
                                  <span
                                    className="h-2 w-2 rounded-full border border-white/30"
                                    style={{ backgroundColor: dotColor }}
                                  />
                                  <span>{p.shortLabel || `${p.kelvin}K`}</span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-4 gap-1">
                            {RGB_LIGHT_PRESETS.map((p) => {
                              const active =
                                props.backlitLed?.kelvin === null &&
                                currentLedColor === p.color.toLowerCase();
                              return (
                                <button
                                  key={p.id || p.color}
                                  type="button"
                                  title={`${p.label} (${p.color.toUpperCase()})`}
                                  onClick={() => {
                                    const fresh = useSceneStore
                                      .getState()
                                      .objects.find((o) => o.id === selectedObj.id);
                                    const freshLed =
                                      fresh?.props?.backlitLed || props.backlitLed || {};
                                    updateObjectProps(selectedObj.id, {
                                      backlitLed: {
                                        ...freshLed,
                                        color: p.color,
                                        kelvin: null,
                                      },
                                    });
                                  }}
                                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-center transition-colors ${
                                    active
                                      ? 'border-pink-400/70 bg-pink-500/25 text-white'
                                      : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
                                  }`}
                                >
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full border border-white/35"
                                    style={{
                                      backgroundColor: p.color,
                                      boxShadow: `0 0 6px ${p.color}`,
                                    }}
                                  />
                                  <span className="max-w-full truncate text-[9px] font-medium leading-tight">
                                    {p.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <ColorSwatchInput
                        label="สีไฟ LED"
                        value={props.backlitLed?.color || '#ffbf80'}
                        onChange={(color, meta) => {
                          const fresh = useSceneStore
                            .getState()
                            .objects.find((o) => o.id === selectedObj.id);
                          const baseLed = fresh?.props?.backlitLed || props.backlitLed || {};
                          updateObjectProps(
                            selectedObj.id,
                            { backlitLed: { ...baseLed, color, kelvin: null } },
                            { recordHistory: !meta?.continuous }
                          );
                        }}
                      />
                      <WattagePickerBlock
                        label="กำลังไฟเส้น LED (วัตต์)"
                        lightType="backlit_led"
                        watts={resolveLightWatts(props.backlitLed, 'backlit_led')}
                        onStartDrag={() => recordUndoSnapshot?.()}
                        onChange={(nextW, meta) => {
                          const fresh = useSceneStore
                            .getState()
                            .objects.find((o) => o.id === selectedObj.id);
                          const baseLed = fresh?.props?.backlitLed || props.backlitLed || {};
                          updateObjectProps(
                            selectedObj.id,
                            {
                              backlitLed: {
                                ...baseLed,
                                watts: nextW,
                                intensity: wattsToIntensity(nextW, 'backlit_led'),
                              },
                            },
                            { recordHistory: !meta?.continuous }
                          );
                        }}
                      />
                    </div>
                  );
                })()
              ) : null}
            </SectionCard>
          </>
        ) : null}

        {/* TYPE-SPECIFIC: MONEY CAKE */}
        {selectedObj.type === 'money_cake' ? (
          <>
            {/* Live Cake Summary */}
            {cakeSummary ? (
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-2.5">
                <div>
                  <div className="text-[10px] text-amber-200/80">โครงสร้างเค้ก</div>
                  <div className="text-xs font-bold text-white">
                    {cakeSummary.tierCount} ชั้น • สูง {cakeSummary.totalHeight} ซม.
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium tabular-nums text-sky-200/90">
                    รอบฐาน {cakeSummary.baseCircumferenceCm} ซม.
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-amber-200/80">
                    ธนบัตร ({cakeSummary.totalNotes.toLocaleString('th-TH')} ใบ)
                  </div>
                  <div className="text-xs font-bold tabular-nums text-amber-200">
                    ฿{cakeSummary.totalCash.toLocaleString('th-TH')}
                  </div>
                </div>
                {cakeSummary.byDenom.length > 0 ? (
                  <div className="col-span-2 mt-1 flex flex-wrap gap-1 border-t border-amber-400/15 pt-1.5">
                    {cakeSummary.byDenom.map((d) => {
                      const spec = BANKNOTE_SPECS[d.denom];
                      return (
                        <span
                          key={d.denom}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300/25 bg-black/30 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-100"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: spec?.primary || '#fde68a' }}
                          />
                          <span>
                            ฿{d.denom.toLocaleString('th-TH')} × {d.count.toLocaleString('th-TH')} ใบ
                          </span>
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Tiers Editor */}
            <SectionCard
              title="ชั้นเค้ก (ล่าง → บน)"
              right={
                <button
                  type="button"
                  onClick={() => {
                    const currentTiers = Array.isArray(props.tiers) ? props.tiers : [];
                    const topTier = currentTiers[currentTiers.length - 1] || {
                      diameterCm: 36,
                      heightCm: 15,
                      wrapType: 'banknote_rolled',
                      banknoteDenom: 100,
                      color: '#f8d7da',
                      trimTop: 'pearls',
                      ribbonEnabled: true,
                      ribbonColor: '#f4c2c2',
                    };
                    const nextTier = {
                      ...topTier,
                      diameterCm: Math.max(14, roundCm((topTier.diameterCm || 30) - 10, 0)),
                      heightCm: Math.max(10, roundCm(topTier.heightCm || 15, 0)),
                    };
                    const updated = [...currentTiers, nextTier];
                    updateObjectProps(selectedObj.id, { tiers: updated });
                    setOpenTierIndex(updated.length - 1);
                  }}
                  className="flex h-7 items-center gap-1 rounded-lg bg-violet-600 px-2 text-[11px] font-semibold text-white hover:bg-violet-500"
                >
                  <Plus className="h-3 w-3" />
                  <span>เพิ่มชั้นเค้ก</span>
                </button>
              }
            >
              <ToggleRow
                label="ปรับฐานชั้น 1 แล้วสัดส่วนทุกชั้นปรับตาม"
                hint="เปิดเพื่อย่อ-ขยายทุกชั้นตามฐาน • ปิดเพื่อปรับเฉพาะชั้น 1 (ชั้นอื่นปรับแยกได้เสมอ)"
                checked={proportionalCakeBase}
                onChange={setProportionalCakeBase}
              />

              <div className="space-y-2">
                {(props.tiers || []).map((tier, idx) => {
                  const isOpen = openTierIndex === idx;
                  const tierCircumferenceCm = computeCircumferenceCm(tier.diameterCm);
                  const rollInfo =
                    tier.wrapType === 'banknote_rolled'
                      ? parseTierRolls(tier.diameterCm, tier.banknoteDenom)
                      : null;

                  const patchTier = (tierPatch, opts = { recordHistory: true }) => {
                    const fresh = useSceneStore
                      .getState()
                      .objects.find((o) => o.id === selectedObj.id);
                    const baseTiers = Array.isArray(fresh?.props?.tiers)
                      ? fresh.props.tiers
                      : props.tiers || [];
                    const isProportionalBaseScale =
                      idx === 0 &&
                      proportionalCakeBase &&
                      (tierPatch.diameterCm !== undefined || tierPatch.heightCm !== undefined);
                    const nextTiers = isProportionalBaseScale
                      ? scaleCakeTiersFromBase(baseTiers, tierPatch, { proportional: true })
                      : baseTiers.map((t, i) => (i === idx ? { ...t, ...tierPatch } : t));
                    updateObjectProps(selectedObj.id, { tiers: nextTiers }, opts);
                  };

                  const removeTier = () => {
                    if ((props.tiers || []).length <= 1) return;
                    const nextTiers = (props.tiers || []).filter((_, i) => i !== idx);
                    updateObjectProps(selectedObj.id, { tiers: nextTiers });
                    setOpenTierIndex(Math.max(0, idx - 1));
                  };

                  return (
                    <div
                      key={idx}
                      className="overflow-hidden rounded-xl border border-white/10 bg-black/25"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenTierIndex(isOpen ? -1 : idx)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span className="text-xs font-semibold text-white">
                            ชั้นที่ {idx + 1}
                          </span>
                          <span className="truncate text-[11px] tabular-nums text-slate-400">
                            Ø{tier.diameterCm}×ส.{tier.heightCm} • รอบวง {tierCircumferenceCm} ซม.
                          </span>
                        </div>
                        <span className="shrink-0 rounded-md bg-white/8 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                          {tier.wrapType === 'banknote_rolled'
                            ? `฿${tier.banknoteDenom} (${rollInfo?.count || 0} ใบ)`
                            : tier.wrapType === 'fabric'
                              ? 'ผ้า'
                              : 'โฟม'}
                        </span>
                      </button>

                      {isOpen ? (
                        <div className="space-y-2.5 border-t border-white/8 p-2.5">
                          <div className="grid grid-cols-2 gap-2">
                            <NumberStepper
                              label="เส้นผ่านศูนย์กลาง Ø (ซม.)"
                              value={tier.diameterCm}
                              step={2}
                              min={10}
                              max={160}
                              onChange={(v, meta) =>
                                patchTier(
                                  { diameterCm: v },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                            <NumberStepper
                              label="ความสูงชั้น (ซม.)"
                              value={tier.heightCm}
                              step={1}
                              min={6}
                              max={60}
                              onChange={(v, meta) =>
                                patchTier(
                                  { heightCm: v },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-[11px]">
                            <span className="text-sky-200/85">เส้นรอบวงชั้นนี้:</span>
                            <span className="font-bold tabular-nums text-sky-200">
                              {tierCircumferenceCm} ซม.
                            </span>
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] text-slate-400">
                              ผิวหุ้มชั้นเค้ก
                            </label>
                            <select
                              value={tier.wrapType || 'banknote_rolled'}
                              onChange={(e) => patchTier({ wrapType: e.target.value })}
                              className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-100 outline-none focus:border-violet-400"
                            >
                              {CAKE_WRAP_TYPES.map((wt) => (
                                <option key={wt.id} value={wt.id}>
                                  {wt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {tier.wrapType === 'banknote_rolled' ? (
                            <div>
                              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                                <span className="text-slate-400">ชนิดธนบัตร</span>
                                <span className="font-semibold text-amber-200">
                                  ≈ {rollInfo?.count || 0} ใบ (฿
                                  {(rollInfo?.value || 0).toLocaleString('th-TH')})
                                </span>
                              </div>
                              <div className="grid grid-cols-5 gap-1">
                                {BANKNOTE_DENOMS.map((denom) => {
                                  const spec = BANKNOTE_SPECS[denom];
                                  const active = Number(tier.banknoteDenom) === denom;
                                  return (
                                    <button
                                      key={denom}
                                      type="button"
                                      onClick={() => patchTier({ banknoteDenom: denom })}
                                      className={`flex h-9 flex-col items-center justify-center rounded-lg border text-[11px] font-bold transition-colors ${
                                        active
                                          ? 'border-white bg-violet-600 text-white'
                                          : 'border-white/10 bg-black/30 text-slate-300 hover:bg-white/10'
                                      }`}
                                    >
                                      <span
                                        className="mb-0.5 h-1.5 w-4 rounded-full"
                                        style={{ backgroundColor: spec?.primary || '#fff' }}
                                      />
                                      <span>{denom}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <ColorSwatchInput
                              label="สีผิวเค้ก"
                              value={tier.color || '#f8d7da'}
                              onChange={(color, meta) =>
                                patchTier({ color }, { recordHistory: !meta?.continuous })
                              }
                            />
                          )}

                          <div>
                            <label className="mb-1 block text-[11px] text-slate-400">
                              ของแต่งขอบบนชั้นเค้ก
                            </label>
                            <select
                              value={tier.trimTop || 'none'}
                              onChange={(e) => patchTier({ trimTop: e.target.value })}
                              className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-100 outline-none focus:border-violet-400"
                            >
                              {CAKE_TRIM_TYPES.map((tr) => (
                                <option key={tr.id} value={tr.id}>
                                  {tr.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <ToggleRow
                              label="คาดริบบิ้นรอบชั้นเค้ก"
                              checked={tier.ribbonEnabled}
                              onChange={(ribbonEnabled) => patchTier({ ribbonEnabled })}
                            />
                            {tier.ribbonEnabled ? (
                              <ColorSwatchInput
                                label="สีริบบิ้น"
                                value={tier.ribbonColor || '#f4c2c2'}
                                onChange={(ribbonColor, meta) =>
                                  patchTier(
                                    { ribbonColor },
                                    { recordHistory: !meta?.continuous }
                                  )
                                }
                              />
                            ) : null}
                          </div>

                          {(props.tiers || []).length > 1 ? (
                            <button
                              type="button"
                              onClick={removeTier}
                              className="flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-rose-400/25 bg-rose-500/10 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>ลบชั้นที่ {idx + 1}</span>
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </SectionCard>

            {/* Acrylic Cover Box */}
            <SectionCard title="กล่องอะคริลิกใสครอบเค้ก">
              <ToggleRow
                label="ใส่กล่องอะคริลิกใสครอบพร้อมโบว์"
                checked={props.acrylicBox?.enabled}
                onChange={(enabled) =>
                  updateObjectProps(selectedObj.id, {
                    acrylicBox: {
                      paddingCm: 6,
                      heightExtraCm: 20,
                      baseColor: '#ffffff',
                      bowColor: '#f0c4f8',
                      ...(props.acrylicBox || {}),
                      enabled,
                    },
                  })
                }
              />
              {props.acrylicBox?.enabled ? (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <NumberStepper
                      label="ระยะเผื่อขอบข้าง (ซม.)"
                      value={props.acrylicBox?.paddingCm ?? 6}
                      step={1}
                      min={2}
                      max={20}
                      onChange={(paddingCm, meta) => {
                        const fresh = useSceneStore
                          .getState()
                          .objects.find((o) => o.id === selectedObj.id);
                        const baseBox = fresh?.props?.acrylicBox || props.acrylicBox || {};
                        updateObjectProps(
                          selectedObj.id,
                          { acrylicBox: { ...baseBox, paddingCm } },
                          { recordHistory: !meta?.continuous }
                        );
                      }}
                    />
                    <NumberStepper
                      label="เผื่อสูงด้านบน (ซม.)"
                      value={props.acrylicBox?.heightExtraCm ?? 20}
                      step={2}
                      min={4}
                      max={60}
                      onChange={(heightExtraCm, meta) => {
                        const fresh = useSceneStore
                          .getState()
                          .objects.find((o) => o.id === selectedObj.id);
                        const baseBox = fresh?.props?.acrylicBox || props.acrylicBox || {};
                        updateObjectProps(
                          selectedObj.id,
                          { acrylicBox: { ...baseBox, heightExtraCm } },
                          { recordHistory: !meta?.continuous }
                        );
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <ColorSwatchInput
                      label="สีโบว์กล่อง"
                      value={props.acrylicBox?.bowColor || '#f0c4f8'}
                      onChange={(bowColor, meta) => {
                        const fresh = useSceneStore
                          .getState()
                          .objects.find((o) => o.id === selectedObj.id);
                        const baseBox = fresh?.props?.acrylicBox || props.acrylicBox || {};
                        updateObjectProps(
                          selectedObj.id,
                          { acrylicBox: { ...baseBox, bowColor } },
                          { recordHistory: !meta?.continuous }
                        );
                      }}
                    />
                    <ColorSwatchInput
                      label="สีฐานกล่อง"
                      value={props.acrylicBox?.baseColor || '#ffffff'}
                      onChange={(baseColor, meta) => {
                        const fresh = useSceneStore
                          .getState()
                          .objects.find((o) => o.id === selectedObj.id);
                        const baseBox = fresh?.props?.acrylicBox || props.acrylicBox || {};
                        updateObjectProps(
                          selectedObj.id,
                          { acrylicBox: { ...baseBox, baseColor } },
                          { recordHistory: !meta?.continuous }
                        );
                      }}
                    />
                  </div>
                </div>
              ) : null}
            </SectionCard>
          </>
        ) : null}

        {/* TYPE-SPECIFIC: PRIMITIVE */}
        {selectedObj.type === 'primitive'
          ? (() => {
              const isTable = isTableShape(props.shape);
              const tableDims = isTable
                ? resolveTablePartDimensions(props.shape, props)
                : null;
              const presetDef = isTable
                ? (
                    TABLE_PRESET_LIST.find((p) => p.id === props.shape) ||
                    TABLE_PRESET_LIST[0]
                  ).defaultProps
                : null;
              const activeFinish = props.surfaceFinish || 'glossy';
              const activeFinishSpec =
                SURFACE_FINISH_TYPES.find((f) => f.id === activeFinish) ||
                SURFACE_FINISH_TYPES[0];
              const baseTabLabel =
                props.shape === 'table_nordic_shelf'
                  ? 'ฐาน/ชั้นวาง'
                  : props.shape === 'table_curved_vase'
                    ? 'ฐาน/เอวโค้ง'
                    : 'ฐานโต๊ะ';
              const tablePartTabs = [
                { id: 'top', label: 'หน้าบานโต๊ะ' },
                { id: 'leg', label: 'ขา/เสาโต๊ะ' },
                { id: 'base', label: baseTabLabel },
              ];
              const isSeparateMaterials = Boolean(props.separatePartMaterials);
              const partFieldMap = {
                top: { finishKey: 'topFinish', colorKey: 'topColor', label: 'หน้าบานโต๊ะ' },
                leg: { finishKey: 'legFinish', colorKey: 'legColor', label: 'ขา/เสาโต๊ะ' },
                base: { finishKey: 'baseFinish', colorKey: 'baseColor', label: baseTabLabel },
              };
              const activePartMeta = partFieldMap[activeTablePartTab] || partFieldMap.top;
              const editingFinishKey = isSeparateMaterials
                ? activePartMeta.finishKey
                : 'surfaceFinish';
              const editingColorKey = isSeparateMaterials
                ? activePartMeta.colorKey
                : 'color';
              const editingFinish =
                props[editingFinishKey] || props.surfaceFinish || 'glossy';
              const editingColor = props[editingColorKey] || props.color || '#ffffff';
              const editingColorPresets =
                SURFACE_FINISH_COLOR_PRESETS[editingFinish] ||
                SURFACE_FINISH_COLOR_PRESETS.glossy;

              return (
                <SectionCard title="ขนาดและรูปแบบโครงสร้าง">
                  {isTable ? (
                    <div className="space-y-3">
                      {/* Table Shape Switcher (5 Styles) */}
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-medium text-slate-300">
                          ทรงโต๊ะ (5 แบบ)
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {TABLE_PRESET_LIST.map((tablePreset) => {
                            const active = props.shape === tablePreset.id;
                            return (
                              <button
                                key={tablePreset.id}
                                type="button"
                                onClick={() => {
                                  updateObjectProps(selectedObj.id, {
                                    shape: tablePreset.id,
                                    diameterCm: tablePreset.defaultProps.diameterCm,
                                    heightCm: tablePreset.defaultProps.heightCm,
                                    topThicknessCm: undefined,
                                    legHeightCm: undefined,
                                    stemThicknessCm: undefined,
                                    baseDiameterCm: undefined,
                                    baseHeightCm: undefined,
                                  });
                                  if (TABLE_DEFAULT_LABEL_SET.has(selectedObj.name)) {
                                    updateObject(selectedObj.id, {
                                      name: tablePreset.label,
                                    });
                                  }
                                }}
                                className={`flex min-h-[34px] items-center justify-center rounded-xl border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                                  active
                                    ? 'border-violet-400 bg-violet-600/25 text-white'
                                    : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
                                }`}
                              >
                                {TABLE_SHORT_LABELS[tablePreset.id] || tablePreset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Summary Bar + Reset Button */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold tabular-nums text-sky-200">
                            Ø{roundCm(tableDims.diameterCm, 0)} × รวมสูง{' '}
                            {roundCm(tableDims.heightCm, 0)} ซม.
                          </span>
                          <span
                            className={
                              isSeparateMaterials
                                ? 'rounded-md border border-violet-400/35 bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-medium text-violet-200'
                                : 'text-[10px] font-medium text-emerald-200'
                            }
                          >
                            {isSeparateMaterials ? 'แยก 3 ส่วน' : activeFinishSpec.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateObjectProps(selectedObj.id, {
                              diameterCm: presetDef.diameterCm,
                              heightCm: presetDef.heightCm,
                              topThicknessCm: undefined,
                              legHeightCm: undefined,
                              stemThicknessCm: undefined,
                              baseDiameterCm: undefined,
                              baseHeightCm: undefined,
                            })
                          }
                          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-white/12 bg-black/30 px-2 text-[10px] font-semibold text-slate-200 transition-colors hover:border-violet-400/45 hover:bg-violet-500/20 hover:text-white"
                          title="คืนค่าสัดส่วนมาตรฐานของทรงโต๊ะนี้"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>รีเซ็ตสัดส่วน</span>
                        </button>
                      </div>

                      {/* 3-Segment Part Tab Bar */}
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-black/25 p-1">
                          {tablePartTabs.map((tab) => {
                            const active = activeTablePartTab === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTablePartTab(tab.id)}
                                className={`flex h-8 items-center justify-center rounded-lg px-1.5 text-[11px] font-semibold transition-colors ${
                                  active
                                    ? 'bg-violet-600 text-white shadow-sm'
                                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                <span className="truncate">{tab.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Active Part Dimension Controls */}
                        {activeTablePartTab === 'top' ? (
                          <div className="grid grid-cols-2 gap-2">
                            <NumberStepper
                              label="เส้นผ่านศูนย์กลาง Ø (ซม.)"
                              value={tableDims.diameterCm}
                              step={2}
                              min={20}
                              max={160}
                              onChange={(diameterCm, meta) =>
                                updateObjectProps(
                                  selectedObj.id,
                                  { diameterCm },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                            <NumberStepper
                              label="ความหนาหน้าโต๊ะ (ซม.)"
                              value={tableDims.topThicknessCm}
                              step={0.5}
                              min={1}
                              max={10}
                              onChange={(topThicknessCm, meta) =>
                                updateObjectProps(
                                  selectedObj.id,
                                  {
                                    topThicknessCm,
                                    legHeightCm: tableDims.legHeightCm,
                                    ...(tableDims.baseContributesToHeight
                                      ? { baseHeightCm: tableDims.baseHeightCm }
                                      : {}),
                                    heightCm: roundCm(
                                      (tableDims.baseContributesToHeight
                                        ? tableDims.baseHeightCm
                                        : 0) +
                                        tableDims.legHeightCm +
                                        topThicknessCm,
                                      1
                                    ),
                                  },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                          </div>
                        ) : activeTablePartTab === 'leg' ? (
                          <div className="grid grid-cols-2 gap-2">
                            <NumberStepper
                              label="ความสูงขา/เสา (ซม.)"
                              value={tableDims.legHeightCm}
                              step={2}
                              min={10}
                              max={140}
                              onChange={(legHeightCm, meta) =>
                                updateObjectProps(
                                  selectedObj.id,
                                  {
                                    legHeightCm,
                                    ...(tableDims.baseContributesToHeight
                                      ? { baseHeightCm: tableDims.baseHeightCm }
                                      : {}),
                                    topThicknessCm: tableDims.topThicknessCm,
                                    heightCm: roundCm(
                                      (tableDims.baseContributesToHeight
                                        ? tableDims.baseHeightCm
                                        : 0) +
                                        legHeightCm +
                                        tableDims.topThicknessCm,
                                      1
                                    ),
                                  },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                            <NumberStepper
                              label="ความหนา/ขนาดขา (ซม.)"
                              value={tableDims.stemThicknessCm}
                              step={0.5}
                              min={2}
                              max={28}
                              onChange={(stemThicknessCm, meta) =>
                                updateObjectProps(
                                  selectedObj.id,
                                  { stemThicknessCm },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <NumberStepper
                              label="ขนาดฐาน / กางขา Ø (ซม.)"
                              value={tableDims.baseDiameterCm}
                              step={2}
                              min={14}
                              max={140}
                              onChange={(baseDiameterCm, meta) =>
                                updateObjectProps(
                                  selectedObj.id,
                                  { baseDiameterCm },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                            <NumberStepper
                              label={
                                props.shape === 'table_nordic_shelf'
                                  ? 'ความสูงชั้นวาง (ซม.)'
                                  : props.shape === 'table_curved_vase'
                                    ? 'ความสูงเอวขาโค้ง (ซม.)'
                                    : 'ความสูงฐาน (ซม.)'
                              }
                              value={tableDims.baseHeightCm}
                              step={1}
                              min={tableDims.baseContributesToHeight ? 2 : 10}
                              max={
                                tableDims.baseContributesToHeight
                                  ? 110
                                  : Math.max(12, Math.floor(tableDims.legHeightCm - 8))
                              }
                              onChange={(baseHeightCm, meta) =>
                                updateObjectProps(
                                  selectedObj.id,
                                  tableDims.baseContributesToHeight
                                    ? {
                                        baseHeightCm,
                                        legHeightCm: tableDims.legHeightCm,
                                        topThicknessCm: tableDims.topThicknessCm,
                                        heightCm: roundCm(
                                          baseHeightCm +
                                            tableDims.legHeightCm +
                                            tableDims.topThicknessCm,
                                          1
                                        ),
                                      }
                                    : { baseHeightCm },
                                  { recordHistory: !meta?.continuous }
                                )
                              }
                            />
                          </div>
                        )}
                      </div>

                      {/* Surface Finish & Color Section (Unified OR Per-Part) */}
                      <div className="space-y-2.5 border-t border-white/8 pt-2.5">
                        <ToggleRow
                          label="แยกสี / พื้นผิวแต่ละส่วน"
                          checked={isSeparateMaterials}
                          onChange={(nextChecked) => {
                            if (nextChecked) {
                              const baseFinish = props.surfaceFinish || 'glossy';
                              const baseColor = props.color || '#ffffff';
                              updateObjectProps(selectedObj.id, {
                                separatePartMaterials: true,
                                topFinish: props.topFinish || baseFinish,
                                legFinish: props.legFinish || baseFinish,
                                baseFinish: props.baseFinish || baseFinish,
                                topColor: props.topColor || baseColor,
                                legColor: props.legColor || baseColor,
                                baseColor: props.baseColor || baseColor,
                              });
                            } else {
                              updateObjectProps(selectedObj.id, {
                                separatePartMaterials: false,
                              });
                            }
                          }}
                        />

                        {isSeparateMaterials ? (
                          <div className="flex items-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1.5 text-[11px] font-medium text-violet-200">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
                            <span>กำลังปรับสี/พื้นผิว: {activePartMeta.label}</span>
                          </div>
                        ) : null}

                        {/* Surface Finish / Texture (2x2) */}
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-medium text-slate-300">
                            พื้นผิว / Texture
                          </span>
                          <div className="grid grid-cols-2 gap-1.5">
                            {SURFACE_FINISH_TYPES.map((finish) => {
                              const active = editingFinish === finish.id;
                              return (
                                <button
                                  key={finish.id}
                                  type="button"
                                  onClick={() =>
                                    updateObjectProps(selectedObj.id, {
                                      [editingFinishKey]: finish.id,
                                    })
                                  }
                                  className={`flex min-h-[38px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                                    active
                                      ? 'border-violet-400 bg-violet-600/25 text-white'
                                      : 'border-white/8 bg-black/25 text-slate-300 hover:border-white/20 hover:text-white'
                                  }`}
                                >
                                  <span
                                    className="h-5 w-5 shrink-0 rounded-md border border-white/15"
                                    style={SURFACE_FINISH_SWATCH_STYLES[finish.id]}
                                  />
                                  <span className="truncate">
                                    {finish.shortLabel || finish.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Table Color Picker + 6 Quick Swatches */}
                        <div className="space-y-2">
                          <ColorSwatchInput
                            label={
                              isSeparateMaterials
                                ? `สี${activePartMeta.label} (ปรับโทนสีได้อิสระ)`
                                : 'สีชิ้นงาน (ปรับโทนสีได้อิสระ)'
                            }
                            value={editingColor}
                            onChange={(nextColor, meta) =>
                              updateObjectProps(
                                selectedObj.id,
                                { [editingColorKey]: nextColor },
                                { recordHistory: !meta?.continuous }
                              )
                            }
                          />
                          <div className="grid grid-cols-6 gap-1.5">
                            {editingColorPresets.map((preset) => {
                              const isSelectedColor =
                                String(editingColor || '').toLowerCase() ===
                                preset.color.toLowerCase();
                              return (
                                <button
                                  key={`${editingFinishKey}-${editingFinish}-${preset.color}`}
                                  type="button"
                                  title={preset.label}
                                  aria-label={preset.label}
                                  onClick={() =>
                                    updateObjectProps(selectedObj.id, {
                                      [editingColorKey]: preset.color,
                                    })
                                  }
                                  className={`h-7 w-full rounded-lg border transition-all ${
                                    isSelectedColor
                                      ? 'border-white/80 ring-2 ring-violet-400 ring-offset-1 ring-offset-[#1a1622]'
                                      : 'border-white/15 hover:scale-105 hover:border-white/40'
                                  }`}
                                  style={{ backgroundColor: preset.color }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : props.shape === 'cylinder' ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <NumberStepper
                          label="เส้นผ่านศูนย์กลาง Ø (ซม.)"
                          value={props.diameterCm}
                          step={5}
                          min={10}
                          max={400}
                          onChange={(diameterCm, meta) =>
                            updateObjectProps(
                              selectedObj.id,
                              { diameterCm },
                              { recordHistory: !meta?.continuous }
                            )
                          }
                        />
                        <NumberStepper
                          label="ความสูง (ซม.)"
                          value={props.heightCm}
                          step={5}
                          min={2}
                          max={400}
                          onChange={(heightCm, meta) =>
                            updateObjectProps(
                              selectedObj.id,
                              { heightCm },
                              { recordHistory: !meta?.continuous }
                            )
                          }
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-[11px]">
                        <span className="text-sky-100/85">
                          เส้นรอบวง{' '}
                          <strong className="font-bold tabular-nums text-sky-200">
                            {computeCircumferenceCm(props.diameterCm)} ซม.
                          </strong>
                        </span>
                        <span className="text-emerald-100/85">
                          ผิวข้าง{' '}
                          <strong className="font-bold tabular-nums text-emerald-200">
                            {roundCm(
                              (Math.PI * (Number(props.diameterCm) || 50) * (Number(props.heightCm) || 75)) /
                                10000,
                              2
                            )}{' '}
                            ตร.ม.
                          </strong>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        <NumberStepper
                          label="กว้าง (W)"
                          value={props.widthCm}
                          step={5}
                          min={5}
                          max={1000}
                          onChange={(widthCm, meta) =>
                            updateObjectProps(
                              selectedObj.id,
                              { widthCm },
                              { recordHistory: !meta?.continuous }
                            )
                          }
                          compact
                        />
                        <NumberStepper
                          label="สูง (H)"
                          value={props.heightCm}
                          step={props.shape === 'carpet' ? 0.5 : 5}
                          min={0.5}
                          max={600}
                          onChange={(heightCm, meta) =>
                            updateObjectProps(
                              selectedObj.id,
                              { heightCm },
                              { recordHistory: !meta?.continuous }
                            )
                          }
                          compact
                        />
                        <NumberStepper
                          label="ลึก (D)"
                          value={props.depthCm}
                          step={5}
                          min={2}
                          max={600}
                          onChange={(depthCm, meta) =>
                            updateObjectProps(
                              selectedObj.id,
                              { depthCm },
                              { recordHistory: !meta?.continuous }
                            )
                          }
                          compact
                        />
                      </div>
                      {props.shape === 'box' || !props.shape ? (
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-[11px]">
                          <span className="text-sky-100/85">
                            ความยาวรอบ 4 ด้าน{' '}
                            <strong className="font-bold tabular-nums text-sky-200">
                              {computeBoxPerimeterCm(props.widthCm, props.depthCm)} ซม.
                            </strong>
                          </span>
                          <span className="text-emerald-100/85">
                            สูง{' '}
                            <strong className="font-bold tabular-nums text-emerald-200">
                              {roundCm(props.heightCm || 80, 1)} ซม.
                            </strong>
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {!isTable ? (
                    <ColorSwatchInput
                      label="สีหลักชิ้นงาน"
                      value={props.color || '#f5ece0'}
                      onChange={(color, meta) =>
                        updateObjectProps(
                          selectedObj.id,
                          { color },
                          { recordHistory: !meta?.continuous }
                        )
                      }
                    />
                  ) : null}

                  {props.shape === 'arch' ? (
                    <ToggleRow
                      label="ซุ้มโค้งเจาะโปร่งตรงกลาง"
                      checked={props.hollowArch}
                      onChange={(hollowArch) =>
                        updateObjectProps(selectedObj.id, { hollowArch })
                      }
                    />
                  ) : null}

                  {props.shape === 'acrylic_box' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <ColorSwatchInput
                        label="สีโบว์ผูกกล่อง"
                        value={props.bowColor || '#f3d1f4'}
                        onChange={(bowColor, meta) =>
                          updateObjectProps(
                            selectedObj.id,
                            { bowColor },
                            { recordHistory: !meta?.continuous }
                          )
                        }
                      />
                      <ColorSwatchInput
                        label="สีฐานกล่อง"
                        value={props.baseColor || '#ffffff'}
                        onChange={(baseColor, meta) =>
                          updateObjectProps(
                            selectedObj.id,
                            { baseColor },
                            { recordHistory: !meta?.continuous }
                          )
                        }
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <ToggleRow
                        label="ตัดขอบสีทอง / คิ้วประดับ"
                        checked={props.showGoldBorder}
                        onChange={(showGoldBorder) =>
                          updateObjectProps(selectedObj.id, { showGoldBorder })
                        }
                      />
                      {props.showGoldBorder ? (
                        <ColorSwatchInput
                          label="สีเส้นขอบประดับ"
                          value={props.trimColor || '#C99B68'}
                          onChange={(trimColor, meta) =>
                            updateObjectProps(
                              selectedObj.id,
                              { trimColor },
                              { recordHistory: !meta?.continuous }
                            )
                          }
                        />
                      ) : null}
                    </div>
                  )}

                  {/* Surface Image + Text Sticker/Wrap for Podiums, Cylinders, Carpets, Arches & Curved Walls */}
                  {props.shape !== 'acrylic_box' && !isTable ? (
              <div className="mt-2 space-y-2.5 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-violet-200">
                    แปะรูปศิลปิน / ลวดลาย &amp; ตัวหนังสือ
                  </span>
                </div>

                {/* CYLINDER: Top Circle Slot + 360° Wrap / Front Side Slot */}
                {props.shape === 'cylinder' ? (
                  <div className="space-y-2.5">
                    {/* Slot 1: Top Circle Image */}
                    <div className="space-y-1.5 rounded-xl border border-white/8 bg-black/20 p-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-200">
                          รูปด้านบนวงกลม
                        </span>
                        {props.topImage?.dataUrl ? (
                          <button
                            type="button"
                            onClick={() => {
                              updateObjectProps(selectedObj.id, { topImage: null });
                              onNotify?.('ลบรูปด้านบนออกแล้ว', 'info');
                            }}
                            className="text-[10px] font-semibold text-rose-300 hover:text-rose-200"
                          >
                            ลบรูป
                          </button>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerPodiumUpload({ kind: 'top', face: null })}
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
                      >
                        <Upload className="h-3.5 w-3.5 text-violet-300" />
                        <span>
                          {props.topImage?.dataUrl
                            ? 'เปลี่ยนรูปด้านบนวงกลม'
                            : 'อัปโหลดรูปด้านบนวงกลม'}
                        </span>
                      </button>
                      {props.topImage?.dataUrl ? (
                        <>
                          <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/30 p-1.5">
                            <img
                              src={props.topImage.dataUrl}
                              alt="ด้านบนทรงกระบอก"
                              className="h-9 w-9 shrink-0 rounded-full bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:8px_8px] object-cover"
                            />
                            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">
                              {props.topImage.fileName || 'รูปด้านบน'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {[
                              { id: 'cover', label: 'เต็มวงกลม' },
                              { id: 'contain', label: 'พอดีกรอบ' },
                            ].map((fitOpt) => (
                              <button
                                key={fitOpt.id}
                                type="button"
                                onClick={() =>
                                  updateObjectProps(selectedObj.id, {
                                    topImageFit: fitOpt.id,
                                  })
                                }
                                className={`h-7 rounded-lg border text-[10px] font-semibold transition-colors ${
                                  (props.topImageFit || 'cover') === fitOpt.id
                                    ? 'border-violet-400/60 bg-violet-600 text-white'
                                    : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                                }`}
                              >
                                {fitOpt.label}
                              </button>
                            ))}
                          </div>
                        </>
                      ) : null}
                    </div>

                    {/* Slot 2: Cylinder Side Wrap / Front Image */}
                    <div className="space-y-1.5 rounded-xl border border-white/8 bg-black/20 p-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-200">
                          รูปรอบวงทรงกระบอก
                        </span>
                        {props.surfaceImage?.dataUrl ? (
                          <button
                            type="button"
                            onClick={() => {
                              updateObjectProps(selectedObj.id, { surfaceImage: null });
                              onNotify?.('ลบรูปรอบวงออกแล้ว', 'info');
                            }}
                            className="text-[10px] font-semibold text-rose-300 hover:text-rose-200"
                          >
                            ลบรูป
                          </button>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerPodiumUpload({ kind: 'surface', face: null })}
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-600/20 px-2.5 text-[11px] font-semibold text-violet-100 transition-colors hover:bg-violet-600/35"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {props.surfaceImage?.dataUrl
                            ? 'เปลี่ยนรูปรอบวงทรงกระบอก'
                            : 'อัปโหลดรูปรอบวง (PNG/JPG)'}
                        </span>
                      </button>

                      {props.surfaceImage?.dataUrl ? (
                        <>
                          <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/30 p-1.5">
                            <img
                              src={props.surfaceImage.dataUrl}
                              alt="ลายรอบวงทรงกระบอก"
                              className="h-9 w-9 shrink-0 rounded-lg bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:8px_8px] object-contain p-0.5"
                            />
                            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">
                              {props.surfaceImage.fileName || 'รูปรอบวง'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1">
                            {[
                              { id: 'wrap', label: 'หุ้มเต็มรอบ 360°' },
                              { id: 'front', label: 'แปะเฉพาะด้านหน้า' },
                            ].map((modeOpt) => (
                              <button
                                key={modeOpt.id}
                                type="button"
                                onClick={() =>
                                  updateObjectProps(selectedObj.id, {
                                    surfaceFit: modeOpt.id,
                                  })
                                }
                                className={`h-8 rounded-lg border px-1.5 text-[10px] font-semibold transition-colors ${
                                  (props.surfaceFit || 'wrap') === modeOpt.id
                                    ? 'border-violet-400/60 bg-violet-600 text-white'
                                    : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                                }`}
                              >
                                {modeOpt.label}
                              </button>
                            ))}
                          </div>

                          {(props.surfaceFit || 'wrap') === 'wrap' ? (
                            <div className="rounded-xl border border-white/8 bg-black/25 p-2">
                              <div className="mb-1 flex justify-between text-[11px]">
                                <span className="text-slate-300">หมุนตำแหน่งลายรอบวง</span>
                                <span className="font-semibold text-violet-200">
                                  {Math.round(props.sideOffsetDeg ?? 0)}°
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={360}
                                step={5}
                                value={props.sideOffsetDeg ?? 0}
                                onPointerDown={() => recordUndoSnapshot?.()}
                                onChange={(e) =>
                                  updateObjectProps(
                                    selectedObj.id,
                                    { sideOffsetDeg: Number(e.target.value) },
                                    { recordHistory: false }
                                  )
                                }
                                className="studio-range w-full cursor-pointer"
                              />
                            </div>
                          ) : (
                            <div className="rounded-xl border border-white/8 bg-black/25 p-2">
                              <div className="mb-1 flex justify-between text-[11px]">
                                <span className="text-slate-300">ขนาดรูปที่แปะ</span>
                                <span className="font-semibold text-violet-200">
                                  {Math.round((props.imageScale ?? 0.78) * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.35}
                                max={1}
                                step={0.05}
                                value={props.imageScale ?? 0.78}
                                onPointerDown={() => recordUndoSnapshot?.()}
                                onChange={(e) =>
                                  updateObjectProps(
                                    selectedObj.id,
                                    { imageScale: Number(e.target.value) },
                                    { recordHistory: false }
                                  )
                                }
                                className="studio-range w-full cursor-pointer"
                              />
                            </div>
                          )}
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* BOX PODIUM: 4-Mode Multi-Face / Continuous Wrap / Repeat / Front */}
                {props.shape === 'box'
                  ? (() => {
                      const faceImages = props.faceImages || {};
                      const boxMode =
                        props.boxTextureMode ||
                        (props.wrapStripImage?.dataUrl
                          ? 'continuous_wrap'
                          : Object.values(faceImages).some((f) => f?.dataUrl)
                            ? 'per_face'
                            : props.surfaceFit === 'wrap'
                              ? 'repeat_all'
                              : 'front');

                      const renderBoxTopSlot = () => {
                        const topFace = faceImages.top;
                        const topFit = topFace?.fit || 'cover';
                        return (
                          <div className="space-y-1.5 rounded-xl border border-white/8 bg-black/20 p-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-semibold text-slate-200">
                                รูปด้านบนแยก (ไม่บังคับ)
                              </span>
                              {topFace?.dataUrl ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateObjectProps(selectedObj.id, {
                                      faceImages: { ...faceImages, top: null },
                                    });
                                    onNotify?.('ลบรูปด้านบนออกแล้ว', 'info');
                                  }}
                                  className="text-[10px] font-semibold text-rose-300 hover:text-rose-200"
                                >
                                  ลบรูป
                                </button>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2">
                              {topFace?.dataUrl ? (
                                <img
                                  src={topFace.dataUrl}
                                  alt="ด้านบน"
                                  className="h-9 w-9 shrink-0 rounded-lg bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:8px_8px] object-cover"
                                />
                              ) : (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-white/15 bg-black/30 text-slate-500">
                                  <Upload className="h-3.5 w-3.5" />
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  triggerPodiumUpload({ kind: 'face', face: 'top' })
                                }
                                className="flex h-8 min-w-0 flex-1 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[10px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
                              >
                                <span className="truncate">
                                  {topFace?.dataUrl ? 'เปลี่ยนรูปด้านบน' : 'ใส่รูปด้านบน'}
                                </span>
                              </button>
                              {topFace?.dataUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateObjectProps(selectedObj.id, {
                                      faceImages: {
                                        ...faceImages,
                                        top: {
                                          ...topFace,
                                          fit: topFit === 'contain' ? 'cover' : 'contain',
                                        },
                                      },
                                    })
                                  }
                                  className="h-8 shrink-0 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2 text-[10px] font-semibold text-violet-200 hover:bg-violet-500/25"
                                >
                                  {topFit === 'contain' ? 'พอดี' : 'เต็มด้าน'}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      };

                      return (
                        <div className="space-y-2.5">
                          <div>
                            <span className="mb-1.5 block text-[11px] text-slate-400">
                              รูปแบบลายแท่นสี่เหลี่ยม
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {[
                                { id: 'per_face', label: 'แยกทีละด้าน' },
                                { id: 'continuous_wrap', label: 'รูปยาวหุ้มต่อกัน 4 ด้าน' },
                                { id: 'repeat_all', label: 'รูปเดียวซ้ำ 4 ด้าน' },
                                { id: 'front', label: 'แปะเฉพาะด้านหน้า' },
                              ].map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    const patch = { boxTextureMode: opt.id };
                                    if (opt.id === 'repeat_all') patch.surfaceFit = 'wrap';
                                    if (opt.id === 'front') patch.surfaceFit = 'front';
                                    updateObjectProps(selectedObj.id, patch);
                                  }}
                                  className={`h-8 rounded-lg border px-1.5 text-[10px] font-semibold transition-colors ${
                                    boxMode === opt.id
                                      ? 'border-violet-400/60 bg-violet-600 text-white'
                                      : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {boxMode === 'per_face' ? (
                            <div className="space-y-1.5">
                              {BOX_FACE_SLOTS.map((slot) => {
                                const faceObj = faceImages[slot.id];
                                const curFit = faceObj?.fit || 'cover';
                                return (
                                  <div
                                    key={slot.id}
                                    className="flex items-center gap-1.5 rounded-xl border border-white/8 bg-black/25 p-1.5"
                                  >
                                    <span className="w-12 shrink-0 rounded-md bg-white/[0.06] py-1 text-center text-[10px] font-semibold text-slate-200">
                                      {slot.label}
                                    </span>
                                    {faceObj?.dataUrl ? (
                                      <img
                                        src={faceObj.dataUrl}
                                        alt={slot.label}
                                        className="h-8 w-8 shrink-0 rounded-md bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:8px_8px] object-cover"
                                      />
                                    ) : (
                                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-dashed border-white/15 bg-black/30 text-slate-500">
                                        <Upload className="h-3.5 w-3.5" />
                                      </div>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        triggerPodiumUpload({
                                          kind: 'face',
                                          face: slot.id,
                                        })
                                      }
                                      className="h-7 min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[10px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
                                    >
                                      <span className="truncate">
                                        {faceObj?.dataUrl ? 'เปลี่ยนรูป' : 'อัปโหลด'}
                                      </span>
                                    </button>
                                    {faceObj?.dataUrl ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateObjectProps(selectedObj.id, {
                                              faceImages: {
                                                ...faceImages,
                                                [slot.id]: {
                                                  ...faceObj,
                                                  fit:
                                                    curFit === 'contain'
                                                      ? 'cover'
                                                      : 'contain',
                                                },
                                              },
                                            })
                                          }
                                          title="สลับเต็มด้าน / พอดีกรอบ"
                                          className="h-7 shrink-0 rounded-lg border border-violet-400/35 bg-violet-500/15 px-1.5 text-[10px] font-semibold text-violet-200 hover:bg-violet-500/25"
                                        >
                                          {curFit === 'contain' ? 'พอดี' : 'เต็มด้าน'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateObjectProps(selectedObj.id, {
                                              faceImages: {
                                                ...faceImages,
                                                [slot.id]: null,
                                              },
                                            })
                                          }
                                          title={`ลบรูป${slot.label}`}
                                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}

                          {boxMode === 'continuous_wrap' ? (
                            <div className="space-y-2">
                              <div className="space-y-2 rounded-xl border border-white/8 bg-black/20 p-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-semibold text-slate-200">
                                    รูปยาวหุ้มต่อเนื่อง 4 ด้าน
                                  </span>
                                  {props.wrapStripImage?.dataUrl ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateObjectProps(selectedObj.id, {
                                          wrapStripImage: null,
                                        });
                                        onNotify?.('ลบรูปยาวหุ้ม 4 ด้านออกแล้ว', 'info');
                                      }}
                                      className="text-[10px] font-semibold text-rose-300 hover:text-rose-200"
                                    >
                                      ลบรูป
                                    </button>
                                  ) : null}
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerPodiumUpload({
                                      kind: 'wrap_strip',
                                      face: null,
                                    })
                                  }
                                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-600/20 px-2.5 text-[11px] font-semibold text-violet-100 transition-colors hover:bg-violet-600/35"
                                >
                                  <Upload className="h-3.5 w-3.5" />
                                  <span>
                                    {props.wrapStripImage?.dataUrl
                                      ? 'เปลี่ยนรูปยาวหุ้ม 4 ด้าน'
                                      : 'อัปโหลดรูปยาวหุ้ม 4 ด้าน (PNG/JPG)'}
                                  </span>
                                </button>

                                {props.wrapStripImage?.dataUrl ? (
                                  <>
                                    <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/30 p-1.5">
                                      <img
                                        src={props.wrapStripImage.dataUrl}
                                        alt="รูปยาวหุ้ม 4 ด้าน"
                                        className="h-9 w-16 shrink-0 rounded bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:8px_8px] object-cover"
                                      />
                                      <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">
                                        {props.wrapStripImage.fileName || 'รูปยาวหุ้ม 4 ด้าน'}
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-1">
                                      {[
                                        { id: 'stretch', label: 'ยืดพอดีครบ 4 ด้าน' },
                                        { id: 'cover', label: 'คงสัดส่วนภาพ' },
                                      ].map((fitOpt) => (
                                        <button
                                          key={fitOpt.id}
                                          type="button"
                                          onClick={() =>
                                            updateObjectProps(selectedObj.id, {
                                              wrapFit: fitOpt.id,
                                            })
                                          }
                                          className={`h-7 rounded-lg border px-1 text-[10px] font-semibold transition-colors ${
                                            (props.wrapFit || 'stretch') === fitOpt.id
                                              ? 'border-violet-400/60 bg-violet-600 text-white'
                                              : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                                          }`}
                                        >
                                          {fitOpt.label}
                                        </button>
                                      ))}
                                    </div>

                                    <div className="space-y-1">
                                      <span className="block text-[10px] text-slate-400">
                                        จุดเริ่มต้นภาพรอบแท่น
                                      </span>
                                      <div className="grid grid-cols-1 gap-1">
                                        {[
                                          {
                                            id: 'front',
                                            label: 'เริ่มที่ด้านหน้า (หน้า→ขวา→หลัง→ซ้าย)',
                                          },
                                          {
                                            id: 'left',
                                            label: 'เริ่มที่ด้านซ้าย (ซ้าย→หน้า→ขวา→หลัง)',
                                          },
                                        ].map((startOpt) => (
                                          <button
                                            key={startOpt.id}
                                            type="button"
                                            onClick={() =>
                                              updateObjectProps(selectedObj.id, {
                                                wrapStartFace: startOpt.id,
                                              })
                                            }
                                            className={`h-7 rounded-lg border px-2 text-[10px] font-semibold transition-colors ${
                                              (props.wrapStartFace || 'front') ===
                                              startOpt.id
                                                ? 'border-violet-400/60 bg-violet-600 text-white'
                                                : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                                            }`}
                                          >
                                            {startOpt.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </>
                                ) : null}
                              </div>

                              {renderBoxTopSlot()}
                            </div>
                          ) : null}

                          {boxMode === 'repeat_all' || boxMode === 'front' ? (
                            <div className="space-y-2">
                              <div className="space-y-2 rounded-xl border border-white/8 bg-black/20 p-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-semibold text-slate-200">
                                    {boxMode === 'repeat_all'
                                      ? 'รูปเดียวซ้ำทุกด้าน'
                                      : 'รูปแปะด้านหน้าแท่น'}
                                  </span>
                                  {props.surfaceImage?.dataUrl ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateObjectProps(selectedObj.id, {
                                          surfaceImage: null,
                                        });
                                        onNotify?.('ลบรูปลวดลายออกแล้ว', 'info');
                                      }}
                                      className="text-[10px] font-semibold text-rose-300 hover:text-rose-200"
                                    >
                                      ลบรูป
                                    </button>
                                  ) : null}
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerPodiumUpload({
                                      kind: 'surface',
                                      face: null,
                                    })
                                  }
                                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-600/20 px-2.5 text-[11px] font-semibold text-violet-100 transition-colors hover:bg-violet-600/35"
                                >
                                  <Upload className="h-3.5 w-3.5" />
                                  <span>
                                    {props.surfaceImage?.dataUrl
                                      ? 'เปลี่ยนรูป / ลวดลายบนแท่น'
                                      : 'อัปโหลดรูปศิลปิน / ลวดลาย (PNG/JPG)'}
                                  </span>
                                </button>

                                {props.surfaceImage?.dataUrl ? (
                                  <>
                                    <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/30 p-1.5">
                                      <img
                                        src={props.surfaceImage.dataUrl}
                                        alt="ลายพื้นผิว"
                                        className="h-9 w-9 shrink-0 rounded-lg bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:8px_8px] object-contain p-0.5"
                                      />
                                      <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">
                                        {props.surfaceImage.fileName || 'รูปลวดลาย'}
                                      </span>
                                    </div>

                                    {boxMode === 'front' ? (
                                      <div className="rounded-xl border border-white/8 bg-black/25 p-2">
                                        <div className="mb-1 flex justify-between text-[11px]">
                                          <span className="text-slate-300">
                                            ขนาดรูปที่แปะ
                                          </span>
                                          <span className="font-semibold text-violet-200">
                                            {Math.round((props.imageScale ?? 0.78) * 100)}%
                                          </span>
                                        </div>
                                        <input
                                          type="range"
                                          min={0.35}
                                          max={1}
                                          step={0.05}
                                          value={props.imageScale ?? 0.78}
                                          onPointerDown={() => recordUndoSnapshot?.()}
                                          onChange={(e) =>
                                            updateObjectProps(
                                              selectedObj.id,
                                              { imageScale: Number(e.target.value) },
                                              { recordHistory: false }
                                            )
                                          }
                                          className="studio-range w-full cursor-pointer"
                                        />
                                      </div>
                                    ) : null}
                                  </>
                                ) : null}
                              </div>

                              {renderBoxTopSlot()}
                            </div>
                          ) : null}
                        </div>
                      );
                    })()
                  : null}

                {/* CARPET & ARCH: Classic single surfaceImage + fit + imageScale */}
                {props.shape !== 'cylinder' && props.shape !== 'box' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-end">
                      {props.surfaceImage?.dataUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            updateObjectProps(selectedObj.id, { surfaceImage: null });
                            onNotify?.('ลบรูปลวดลายออกแล้ว', 'info');
                          }}
                          className="text-[10px] font-semibold text-rose-300 hover:text-rose-200"
                        >
                          ลบรูป
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => triggerPodiumUpload({ kind: 'surface', face: null })}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-violet-400/35 bg-violet-600/20 px-3 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-600/35"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {props.surfaceImage?.dataUrl
                          ? 'เปลี่ยนรูป / ลวดลายบนชิ้นงาน'
                          : 'อัปโหลดรูปศิลปิน / ลวดลาย (PNG/JPG)'}
                      </span>
                    </button>

                    {props.surfaceImage?.dataUrl ? (
                      <>
                        <div className="flex items-center gap-2 rounded-xl border border-white/8 bg-black/30 p-1.5">
                          <img
                            src={props.surfaceImage.dataUrl}
                            alt="ลายพื้นผิว"
                            className="h-10 w-10 shrink-0 rounded-lg bg-[repeating-conic-gradient(#2d2738_0%_25%,#1e1a26_0%_50%)] bg-[length:8px_8px] object-contain p-0.5"
                          />
                          <span className="truncate text-[11px] text-slate-300">
                            {props.surfaceImage.fileName || 'รูปลวดลาย'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          {(props.shape === 'wall_curve'
                            ? [
                                { id: 'front', label: 'แปะกลางแผ่น (ย่อ-ขยาย)' },
                                { id: 'wrap', label: 'เต็มแผ่นโค้ง (ชนขอบ)' },
                              ]
                            : [
                                { id: 'front', label: 'แปะด้านหน้า (รูป/โลโก้)' },
                                { id: 'wrap', label: 'หุ้มเต็มรอบด้าน' },
                              ]
                          ).map((modeOpt) => (
                            <button
                              key={modeOpt.id}
                              type="button"
                              onClick={() =>
                                updateObjectProps(selectedObj.id, {
                                  surfaceFit: modeOpt.id,
                                })
                              }
                              className={`h-8 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                                (props.surfaceFit || 'front') === modeOpt.id
                                  ? 'border-violet-400/60 bg-violet-600 text-white'
                                  : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                              }`}
                            >
                              {modeOpt.label}
                            </button>
                          ))}
                        </div>

                        {(props.surfaceFit || 'front') === 'front' ? (
                          <div className="rounded-xl border border-white/8 bg-black/25 p-2">
                            <div className="mb-1 flex justify-between text-[11px]">
                              <span className="text-slate-300">ขนาดรูปที่แปะ</span>
                              <span className="font-semibold text-violet-200">
                                {Math.round((props.imageScale ?? 0.78) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.35}
                              max={1}
                              step={0.05}
                              value={props.imageScale ?? 0.78}
                              onPointerDown={() => recordUndoSnapshot?.()}
                              onChange={(e) =>
                                updateObjectProps(
                                  selectedObj.id,
                                  { imageScale: Number(e.target.value) },
                                  { recordHistory: false }
                                )
                              }
                              className="studio-range w-full cursor-pointer"
                            />
                          </div>
                        ) : null}
                      </>
                    ) : null}

                    {props.shape === 'wall_curve' &&
                    (props.surfaceImage?.dataUrl || props.labelText || props.labelSubText) ? (
                      <ToggleRow
                        label="แสดงรูป/ข้อความทั้ง 2 ด้าน (หน้า-หลัง)"
                        checked={Boolean(props.wallBothSides)}
                        onChange={(val) =>
                          updateObjectProps(selectedObj.id, { wallBothSides: val })
                        }
                      />
                    ) : null}
                  </div>
                ) : null}

                {/* Custom Text Overlay (works solo OR together with artist photo!) */}
                <div className="space-y-1.5 pt-0.5">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      ข้อความหลักบนแท่น (ใส่คู่กับรูปได้)
                    </label>
                    <input
                      type="text"
                      value={props.labelText || ''}
                      onChange={(e) =>
                        updateObjectProps(
                          selectedObj.id,
                          { labelText: e.target.value },
                          { recordHistory: false }
                        )
                      }
                      placeholder="เช่น Happy 30th Birthday"
                      className="h-9 w-full rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs text-white outline-none focus:border-violet-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      ข้อความรอง (ไม่บังคับ)
                    </label>
                    <input
                      type="text"
                      value={props.labelSubText || ''}
                      onChange={(e) =>
                        updateObjectProps(
                          selectedObj.id,
                          { labelSubText: e.target.value },
                          { recordHistory: false }
                        )
                      }
                      placeholder="เช่น Midnight With Ngern"
                      className="h-9 w-full rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs text-white outline-none focus:border-violet-400"
                    />
                  </div>

                  {props.labelText || props.labelSubText ? (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-3 gap-1">
                        {[
                          { id: 'top', label: 'ด้านบน' },
                          { id: 'center', label: 'ตรงกลาง' },
                          { id: 'bottom', label: 'ด้านล่าง' },
                        ].map((posOpt) => {
                          const hasFrontMedia = Boolean(
                            props.surfaceImage?.dataUrl ||
                              props.wrapStripImage?.dataUrl ||
                              props.faceImages?.front?.dataUrl
                          );
                          const curPos =
                            !props.labelPosition || props.labelPosition === 'auto'
                              ? hasFrontMedia
                                ? 'bottom'
                                : 'center'
                              : props.labelPosition;
                          return (
                            <button
                              key={posOpt.id}
                              type="button"
                              onClick={() =>
                                updateObjectProps(selectedObj.id, {
                                  labelPosition: posOpt.id,
                                })
                              }
                              className={`h-8 rounded-lg border text-[11px] font-semibold transition-colors ${
                                curPos === posOpt.id
                                  ? 'border-violet-400/60 bg-violet-600 text-white'
                                  : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                              }`}
                            >
                              {posOpt.label}
                            </button>
                          );
                        })}
                      </div>

                      <ColorSwatchInput
                        label="สีตัวหนังสือ"
                        value={props.labelColor || '#2b1a14'}
                        onChange={(labelColor, meta) =>
                          updateObjectProps(
                            selectedObj.id,
                            { labelColor },
                            { recordHistory: !meta?.continuous }
                          )
                        }
                      />

                      <div className="rounded-xl border border-white/8 bg-black/25 p-2">
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="text-slate-300">ขนาดตัวหนังสือ</span>
                          <span className="font-semibold text-violet-200">
                            {Math.round((props.labelSize ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.6}
                          max={2.0}
                          step={0.05}
                          value={props.labelSize ?? 1}
                          onPointerDown={() => recordUndoSnapshot?.()}
                          onChange={(e) =>
                            updateObjectProps(
                              selectedObj.id,
                              { labelSize: Number(e.target.value) },
                              { recordHistory: false }
                            )
                          }
                          className="studio-range w-full cursor-pointer"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
                  </div>
                ) : null}
                </SectionCard>
              );
            })()
          : null}

        {/* TYPE-SPECIFIC: FLORAL */}
        {selectedObj.type === 'floral' ? (
          <>
            <SectionCard title="ชนิดและทรงกอดอกไม้ 3D">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">พันธุ์ดอกไม้</label>
                <select
                  value={props.species || 'mixed_luxury'}
                  onChange={(e) =>
                    updateObjectProps(selectedObj.id, { species: e.target.value })
                  }
                  className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-100 outline-none focus:border-violet-400"
                >
                  {FLORAL_SPECIES.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">รูปทรงการจัดกอ</label>
                <select
                  value={props.style || 'corner_cluster'}
                  onChange={(e) =>
                    updateObjectProps(selectedObj.id, { style: e.target.value })
                  }
                  className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-100 outline-none focus:border-violet-400"
                >
                  {FLORAL_STYLES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <NumberStepper
                  label="กว้าง (W)"
                  value={props.widthCm}
                  step={5}
                  min={10}
                  max={350}
                  onChange={(widthCm, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { widthCm },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                  compact
                />
                <NumberStepper
                  label="สูง (H)"
                  value={props.heightCm}
                  step={5}
                  min={10}
                  max={280}
                  onChange={(heightCm, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { heightCm },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                  compact
                />
                <NumberStepper
                  label="ลึก (D)"
                  value={props.depthCm}
                  step={5}
                  min={10}
                  max={200}
                  onChange={(depthCm, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { depthCm },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                  compact
                />
              </div>

              {/* Bloom Count & Scale */}
              <div className="space-y-2 pt-1">
                <div className="rounded-xl border border-white/8 bg-black/25 p-2.5">
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-slate-300">ความแน่นของดอก</span>
                    <span className="font-semibold text-violet-200">
                      {Math.round(props.bloomCount || 28)} ดอก
                    </span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={80}
                    step={2}
                    value={props.bloomCount ?? 28}
                    onChange={(e) =>
                      updateObjectProps(
                        selectedObj.id,
                        { bloomCount: Number(e.target.value) },
                        { recordHistory: false }
                      )
                    }
                    className="studio-range w-full cursor-pointer"
                  />
                </div>

                <div className="rounded-xl border border-white/8 bg-black/25 p-2.5">
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-slate-300">ขนาดหัวดอก</span>
                    <span className="font-semibold text-violet-200">
                      {Math.round((props.bloomScale ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.7}
                    step={0.05}
                    value={props.bloomScale ?? 1}
                    onChange={(e) =>
                      updateObjectProps(
                        selectedObj.id,
                        { bloomScale: Number(e.target.value) },
                        { recordHistory: false }
                      )
                    }
                    className="studio-range w-full cursor-pointer"
                  />
                </div>
              </div>
            </SectionCard>

            <SectionCard title="โทนสีดอกไม้">
              <div className="grid grid-cols-2 gap-1.5">
                <ColorSwatchInput
                  label="สีกลีบหลัก"
                  value={props.primaryColor}
                  onChange={(primaryColor, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { primaryColor },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                />
                <ColorSwatchInput
                  label="สีกลีบรอง"
                  value={props.secondaryColor}
                  onChange={(secondaryColor, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { secondaryColor },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                />
                <ColorSwatchInput
                  label="สีแซม"
                  value={props.accentColor}
                  onChange={(accentColor, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { accentColor },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                />
                <ColorSwatchInput
                  label="สีใบไม้"
                  value={props.leafColor}
                  onChange={(leafColor, meta) =>
                    updateObjectProps(
                      selectedObj.id,
                      { leafColor },
                      { recordHistory: !meta?.continuous }
                    )
                  }
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {FLORAL_PALETTES.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => applyFloralPalette(pal, selectedObj.id)}
                    className="flex flex-col gap-1 rounded-lg border border-white/8 bg-black/25 p-1.5 text-left hover:border-violet-400/50"
                  >
                    <div className="flex w-full gap-0.5">
                      <span className="h-3 flex-1 rounded-sm" style={{ backgroundColor: pal.primary }} />
                      <span className="h-3 flex-1 rounded-sm" style={{ backgroundColor: pal.secondary }} />
                      <span className="h-3 flex-1 rounded-sm" style={{ backgroundColor: pal.accent }} />
                    </div>
                    <span className="truncate text-[10px] text-slate-300">
                      {pal.name.split(' (')[0]}
                    </span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  const currentPalette = {
                    primary: props.primaryColor,
                    secondary: props.secondaryColor,
                    accent: props.accentColor,
                    leafColor: props.leafColor,
                  };
                  applyFloralPalette(currentPalette);
                  setColorPalette([
                    props.primaryColor,
                    props.secondaryColor,
                    props.accentColor,
                    props.leafColor,
                  ]);
                  onNotify?.('ใช้โทนสีนี้กับดอกไม้ทุกกอในฉากแล้ว', 'success');
                }}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/15 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-500/25"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>ใช้สีนี้กับดอกไม้ทุกกอในฉาก</span>
              </button>

              <div className="pt-1">
                <label className="mb-1 block text-[11px] text-slate-400">
                  ลิงก์โมเดลดอกไม้ 3D พิเศษ (.glb) (ไม่บังคับ)
                </label>
                <input
                  type="url"
                  value={props.customGlbUrl || ''}
                  onChange={(e) =>
                    updateObjectProps(
                      selectedObj.id,
                      { customGlbUrl: e.target.value.trim() || null },
                      { recordHistory: false }
                    )
                  }
                  placeholder="วางลิงก์ไฟล์ .glb หากต้องการใช้โมเดลเฉพาะ"
                  className="h-9 w-full rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none focus:border-violet-400"
                />
              </div>
            </SectionCard>
          </>
        ) : null}

        {/* TYPE-SPECIFIC: LIGHT */}
        {selectedObj.type === 'light' ? (
          <SectionCard
            title="ตั้งค่าไฟจัดฉาก"
            right={
              totalLightsCount > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    const nextState = !anyLightOn;
                    setAllLightsEnabled(nextState);
                    onNotify?.(
                      nextState ? 'เปิดไฟทั้งหมดในฉากแล้ว' : 'ปิดไฟทั้งหมดในฉากแล้ว',
                      'info'
                    );
                  }}
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                    anyLightOn
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                      : 'border-violet-400/40 bg-violet-600/25 text-violet-100 hover:bg-violet-600/35'
                  }`}
                >
                  {anyLightOn ? (
                    <LightbulbOff className="h-3 w-3 shrink-0" />
                  ) : (
                    <Lightbulb className="h-3 w-3 shrink-0" />
                  )}
                  <span>{anyLightOn ? 'ปิดไฟทั้งหมด' : 'เปิดไฟทั้งหมด'}</span>
                </button>
              ) : null
            }
          >
            <ToggleRow
              label="เปิดใช้งานไฟดวงนี้"
              hint={
                props.enabled === false
                  ? 'ปิดไฟชั่วคราว (ตัวโคมยังอยู่เลือกย้ายได้)'
                  : 'กำลังส่องสว่างในฉาก'
              }
              checked={props.enabled !== false}
              onChange={() => toggleLightEnabled(selectedObj.id)}
            />

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">ประเภทดวงไฟ</label>
              <select
                value={props.lightType || 'floor_uplight'}
                onChange={(e) => {
                  const nextType = e.target.value;
                  const nextSpec = getLightWattSpec(nextType);
                  const curW = resolveLightWatts(
                    props,
                    props.lightType || 'floor_uplight'
                  );
                  const clampedW = Math.min(nextSpec.maxW, Math.max(nextSpec.minW, curW));
                  updateObjectProps(selectedObj.id, {
                    lightType: nextType,
                    watts: clampedW,
                    intensity: wattsToIntensity(clampedW, nextType),
                  });
                }}
                className="h-9 w-full rounded-xl border border-white/10 bg-[#14111c] px-2.5 text-xs text-slate-100 outline-none focus:border-violet-400"
              >
                {LIGHT_TYPES.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {lt.label}
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const activeLightColorMode =
                lightModePref || (props.kelvin === null ? 'rgb' : 'kelvin');
              return (
                <>
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-black/30 p-1">
                    <button
                      type="button"
                      onClick={() => setLightModePref('kelvin')}
                      className={`h-7 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                        activeLightColorMode === 'kelvin'
                          ? 'bg-violet-600/35 text-white shadow-sm ring-1 ring-violet-400/50'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                      }`}
                    >
                      เควิล (Kelvin)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightModePref('rgb')}
                      className={`h-7 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                        activeLightColorMode === 'rgb'
                          ? 'bg-pink-500/25 text-white shadow-sm ring-1 ring-pink-400/50'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                      }`}
                    >
                      สีสัน (RGB)
                    </button>
                  </div>

                  {activeLightColorMode === 'kelvin' ? (
                    <>
                      <KelvinPickerBlock
                        label="อุณหภูมิแสง (Kelvin)"
                        kelvin={props.kelvin ?? 3200}
                        onStartDrag={() => recordUndoSnapshot?.()}
                        onChange={(k, meta) =>
                          updateObjectProps(
                            selectedObj.id,
                            { kelvin: k, color: kelvinToHex(k) },
                            { recordHistory: !meta?.continuous }
                          )
                        }
                      />

                      <button
                        type="button"
                        onClick={() => {
                          const k = Math.round(props.kelvin ?? 3200);
                          setAllLightsKelvin(k);
                          onNotify?.(
                            `ปรับอุณหภูมิไฟทุกดวงเป็น ${k}K (${getKelvinLabel(k)}) แล้ว`,
                            'success'
                          );
                        }}
                        className="flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/30 bg-violet-600/15 px-2.5 text-[11px] font-semibold text-violet-200 transition-colors hover:border-violet-400/50 hover:bg-violet-600/25 hover:text-white"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                        <span className="truncate">
                          ใช้ {Math.round(props.kelvin ?? 3200)}K กับไฟทุกดวงในฉาก
                        </span>
                      </button>
                    </>
                  ) : (
                    <>
                      <RgbLightPickerBlock
                        label="สีสันไฟ (RGB)"
                        color={props.color || '#ff5ca8'}
                        onStartDrag={() => recordUndoSnapshot?.()}
                        onChange={(color, meta) =>
                          updateObjectProps(
                            selectedObj.id,
                            { color, kelvin: null },
                            { recordHistory: !meta?.continuous }
                          )
                        }
                      />

                      <button
                        type="button"
                        onClick={() => {
                          setAllLightsColor(props.color || '#ff5ca8');
                          onNotify?.(
                            'ปรับสีไฟทุกดวงในฉากเป็นสีที่เลือกแล้ว',
                            'success'
                          );
                        }}
                        className="flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-pink-400/30 bg-pink-500/15 px-2.5 text-[11px] font-semibold text-pink-200 transition-colors hover:border-pink-400/50 hover:bg-pink-500/25 hover:text-white"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-pink-300" />
                        <span className="truncate">ใช้สีนี้กับไฟทุกดวงในฉาก</span>
                      </button>
                    </>
                  )}
                </>
              );
            })()}

            <WattagePickerBlock
              label="กำลังไฟ (วัตต์)"
              lightType={props.lightType || 'floor_uplight'}
              watts={resolveLightWatts(props, props.lightType || 'floor_uplight')}
              onStartDrag={() => recordUndoSnapshot?.()}
              onChange={(nextW, meta) => {
                const lt = props.lightType || 'floor_uplight';
                updateObjectProps(
                  selectedObj.id,
                  {
                    watts: nextW,
                    intensity: wattsToIntensity(nextW, lt),
                  },
                  { recordHistory: !meta?.continuous }
                );
              }}
            />

            {props.lightType !== 'point_glow' ? (
              <div className="rounded-xl border border-white/8 bg-black/25 p-2.5">
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-300">ความกว้างลำแสง</span>
                  <span className="font-semibold text-violet-200">
                    {Math.round(props.angleDeg ?? 36)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={80}
                  step={1}
                  value={props.angleDeg ?? 36}
                  onChange={(e) =>
                    updateObjectProps(
                      selectedObj.id,
                      { angleDeg: Number(e.target.value) },
                      { recordHistory: false }
                    )
                  }
                  className="studio-range w-full cursor-pointer"
                />
              </div>
            ) : null}

            <ToggleRow
              label="แสดงลำแสงไฟฟุ้งในอากาศ"
              checked={props.showCone}
              onChange={(showCone) =>
                updateObjectProps(selectedObj.id, { showCone })
              }
            />
          </SectionCard>
        ) : null}
      </div>
    );
  };

  return (
    <aside className={`flex h-full flex-col bg-[#171420] text-slate-100 ${className}`}>
      <input
        ref={replacePngInputRef}
        type="file"
        accept="image/png,image/webp"
        onChange={handleReplacePng}
        className="hidden"
      />
      <input
        ref={backPngInputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file || !selectedObj) return;
          try {
            const processed = await processSurfaceTextureFile(file);
            updateObjectProps(selectedObj.id, {
              backMode: 'custom',
              backAsset: {
                dataUrl: processed.dataUrl,
                fileName: processed.fileName,
                pixelWidth: processed.pixelWidth,
                pixelHeight: processed.pixelHeight,
              },
            });
            onNotify?.('ใส่รูปด้านหลังเรียบร้อยแล้ว', 'success');
          } catch {
            onNotify?.('ไม่สามารถอ่านไฟล์รูปด้านหลังได้', 'error');
          }
        }}
        className="hidden"
      />
      <input
        ref={primitiveImgInputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file || !selectedObj) return;
          try {
            const processed = await processSurfaceTextureFile(file);
            const imgObj = {
              dataUrl: processed.dataUrl,
              fileName: processed.fileName,
              pixelWidth: processed.pixelWidth,
              pixelHeight: processed.pixelHeight,
            };
            const target = podiumUploadTargetRef.current || {
              kind: 'surface',
              face: null,
            };
            const freshObj = useSceneStore
              .getState()
              .objects.find((o) => o.id === selectedObj.id);
            const freshProps = freshObj?.props || selectedObj.props || {};

            if (target.kind === 'top') {
              updateObjectProps(selectedObj.id, {
                topImage: imgObj,
                topImageFit: freshProps.topImageFit || 'cover',
              });
              onNotify?.('อัปโหลดรูปด้านบนวงกลมเรียบร้อยแล้ว', 'success');
            } else if (target.kind === 'face' && target.face) {
              const prevFaces = freshProps.faceImages || {};
              const prevSlot = prevFaces[target.face] || {};
              updateObjectProps(selectedObj.id, {
                faceImages: {
                  ...prevFaces,
                  [target.face]: {
                    ...imgObj,
                    fit: prevSlot.fit || 'cover',
                  },
                },
              });
              onNotify?.('อัปโหลดรูปพื้นผิวด้านแท่นเรียบร้อยแล้ว', 'success');
            } else if (target.kind === 'wrap_strip') {
              updateObjectProps(selectedObj.id, {
                boxTextureMode: 'continuous_wrap',
                wrapStripImage: imgObj,
                wrapFit: freshProps.wrapFit || 'stretch',
                wrapStartFace: freshProps.wrapStartFace || 'front',
              });
              onNotify?.('อัปโหลดรูปยาวหุ้ม 4 ด้านเรียบร้อยแล้ว', 'success');
            } else {
              const patch = { surfaceImage: imgObj };
              if (
                (freshProps.shape === 'cylinder' || freshProps.shape === 'wall_curve') &&
                !freshProps.surfaceFit
              ) {
                patch.surfaceFit = 'wrap';
              }
              updateObjectProps(selectedObj.id, patch);
              onNotify?.('แปะรูปลงบนชิ้นงานเรียบร้อยแล้ว', 'success');
            }
          } catch {
            onNotify?.('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้', 'error');
          }
        }}
        className="hidden"
      />
      <input
        ref={importJsonInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportJson}
        className="hidden"
      />

      <div className="studio-scroll flex-1 overflow-y-auto p-3">
        {showRoomSettings ? renderRoomSettings() : renderSelectedObjectInspector()}
      </div>
    </aside>
  );
}
