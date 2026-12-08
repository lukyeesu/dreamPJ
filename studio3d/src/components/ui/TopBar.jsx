import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Undo2,
  Redo2,
  Orbit,
  Move,
  RotateCw,
  Scaling,
  Ruler,
  User,
  Grid3x3,
  Lock,
  Magnet,
  Maximize2,
  Calculator,
  Camera,
  Film,
  ChevronDown,
  Check,
  Pencil,
  Lightbulb,
  LightbulbOff,
  Save,
  Loader2,
  MoreHorizontal,
  X,
} from 'lucide-react';
import { useSceneStore } from '../../store/useSceneStore.js';
import VenueScenePickerButton from './VenueScenePickerButton.jsx';

const STARTER_TEMPLATES = [
  { id: 'midnight_backdrop', label: 'Backdrop บูธ 400×240', subtitle: 'ฉากหลัง + สแตนดี้ + ซุ้มโค้ง + ไฟ' },
  { id: 'money_cake_giftbox', label: 'เค้กเงินกล่องใส', subtitle: 'เค้กแบงค์ 100 2 ชั้น + กล่องอะคริลิก' },
  { id: 'combo_giant_cake_booth', label: 'บูธ + เค้กเงินยักษ์', subtitle: 'Backdrop 4 ม. + เค้กเงิน 6 ชั้น' },
  { id: 'blank_studio', label: 'ห้องเปล่า', subtitle: 'พรมบูธ + ไฟสตูดิโอ เริ่มจัดเอง' },
];

const TRANSFORM_MODES = [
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

function formatBaht(amount) {
  const num = Math.round(Number(amount) || 0);
  return `฿${num.toLocaleString('th-TH')}`;
}

function resolveSafeReturnUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\\]/.test(trimmed)) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? '' : trimmed;
  }
  if (typeof window === 'undefined') return '';
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (
      parsed.origin === window.location.origin &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:')
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    return '';
  }
  return '';
}

export default function TopBar({
  estimatedTotal = 0,
  returnUrl = '',
  cloudMeta = null,
  savingCloud = false,
  loadingCloudScene = false,
  onSaveCloud,
  onOpenPricing,
  onOpenVideoStudio,
  onOpenExport,
  onRequestLoadTemplate,
}) {
  const meta = useSceneStore((s) => s.meta);
  const environment = useSceneStore((s) => s.environment);
  const objects = useSceneStore((s) => s.objects);
  const transformMode = useSceneStore((s) => s.transformMode);
  const lockFloorY = useSceneStore((s) => s.lockFloorY);
  const snapEnabled = useSceneStore((s) => s.snapEnabled);
  const undoCount = useSceneStore((s) => s.undoStack.length);
  const redoCount = useSceneStore((s) => s.redoStack.length);

  const setMeta = useSceneStore((s) => s.setMeta);
  const setEnvironment = useSceneStore((s) => s.setEnvironment);
  const setTransformMode = useSceneStore((s) => s.setTransformMode);
  const setLockFloorY = useSceneStore((s) => s.setLockFloorY);
  const setSnapEnabled = useSceneStore((s) => s.setSnapEnabled);
  const setAllLightsEnabled = useSceneStore((s) => s.setAllLightsEnabled);
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);
  const triggerCameraCommand = useSceneStore((s) => s.triggerCameraCommand);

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

  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftCode, setDraftCode] = useState(meta?.sceneCode || '0001');
  const [draftTitle, setDraftTitle] = useState(meta?.title || '');

  const menuRef = useRef(null);
  const mobileMenuRef = useRef(null);

  useEffect(() => {
    setDraftCode(meta?.sceneCode || '0001');
    setDraftTitle(meta?.title || '');
  }, [meta?.sceneCode, meta?.title]);

  useEffect(() => {
    if (!templateMenuOpen) return undefined;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setTemplateMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setTemplateMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [templateMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const handleOutside = (e) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target)) {
        setMobileMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [mobileMenuOpen]);

  const handleBack = () => {
    if (typeof window === 'undefined') return;
    const safeReturnUrl = resolveSafeReturnUrl(returnUrl);
    if (safeReturnUrl) {
      window.location.href = safeReturnUrl;
      return;
    }
    window.location.href = '/studio3d';
  };

  const commitTitleEdit = () => {
    const cleanCode = draftCode.trim() || '0001';
    const cleanTitle = draftTitle.trim() || 'โปรเจกต์สตูดิโอ 3D';
    setMeta({ sceneCode: cleanCode, title: cleanTitle });
    setEditingTitle(false);
  };

  const hasUnsavedChanges = !loadingCloudScene && cloudMeta?.syncStatus !== 'synced';

  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center justify-between gap-1.5 border-b border-white/10 bg-[#16131e]/96 px-2 lg:backdrop-blur-xl sm:gap-2 sm:px-2.5 lg:h-14 lg:px-3.5">
      {/* Left Section: Back + Editable Title + Template Switcher */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:flex-none sm:overflow-visible lg:gap-2">
        <button
          type="button"
          onClick={handleBack}
          title="กลับไปหน้าหลัก"
          className="flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white sm:w-auto sm:px-2 lg:px-2.5"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">กลับ</span>
        </button>

        {/* Editable Scene Code & Title Chip */}
        {editingTitle ? (
          <div className="absolute inset-0 z-50 flex items-center gap-1.5 bg-[#16131e] px-2 sm:static sm:inset-auto sm:z-auto sm:rounded-xl sm:border sm:border-violet-400/40 sm:bg-[#221e2e] sm:px-1.5 sm:py-1">
            <input
              type="text"
              value={draftCode}
              onChange={(e) => setDraftCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitleEdit();
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              aria-label="รหัสงาน"
              className="h-8 w-14 shrink-0 rounded-lg bg-black/35 px-2 text-xs font-semibold text-violet-200 outline-none sm:h-auto sm:w-12 sm:rounded-md sm:px-1.5 sm:py-0.5"
              placeholder="0001"
            />
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitleEdit();
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              autoFocus
              aria-label="ชื่อโปรเจกต์"
              className="h-8 min-w-0 flex-1 rounded-lg bg-black/35 px-2 text-xs text-white outline-none sm:h-auto sm:w-40 sm:flex-none sm:rounded-md sm:px-1.5 sm:py-0.5"
              placeholder="ชื่อโปรเจกต์"
            />
            <button
              type="button"
              onClick={commitTitleEdit}
              aria-label="บันทึกชื่อโปรเจกต์"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white hover:bg-violet-500 sm:h-6 sm:w-6 sm:rounded-md"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditingTitle(false)}
              aria-label="ยกเลิกการแก้ไขชื่อ"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 sm:hidden"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            title="แตะเพื่อแก้ไขรหัสและชื่อโปรเจกต์"
            className="group flex h-9 min-w-0 flex-1 items-center gap-1.5 overflow-hidden rounded-xl border border-white/8 bg-white/[0.04] px-2 text-left transition-colors hover:border-white/15 hover:bg-white/[0.08] sm:h-auto sm:flex-none sm:max-w-[175px] sm:py-1.5 2xl:max-w-[240px]"
          >
            <span className="shrink-0 rounded-md bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-violet-200">
              #{meta?.sceneCode || '0001'}
            </span>
            <span className="truncate text-xs font-medium text-slate-200 group-hover:text-white">
              {meta?.title || 'โปรเจกต์สตูดิโอ 3D'}
            </span>
            <Pencil className="hidden h-3 w-3 shrink-0 text-slate-500 group-hover:text-slate-300 sm:block" />
          </button>
        )}

        {/* Starter Template Switcher */}
        <div ref={menuRef} className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => setTemplateMenuOpen((v) => !v)}
            aria-expanded={templateMenuOpen}
            className="flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-white/10 bg-white/5 px-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white lg:px-2.5"
          >
            <span className="hidden sm:inline">เทมเพลต</span>
            <span className="sm:hidden">แบบ</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>

          {templateMenuOpen ? (
            <div className="absolute left-0 top-11 z-50 w-64 overflow-hidden rounded-2xl border border-white/12 bg-[#1c1826]/98 p-1.5 shadow-2xl backdrop-blur-xl">
              <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400">
                เลือกฉากเริ่มต้น
              </div>
              {STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setTemplateMenuOpen(false);
                    onRequestLoadTemplate?.(tpl);
                  }}
                  className="flex w-full flex-col rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-violet-500/15"
                >
                  <span className="text-xs font-semibold text-slate-100">{tpl.label}</span>
                  <span className="mt-0.5 text-[11px] text-slate-400">{tpl.subtitle}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Pinned Desktop Undo / Redo (Always Visible — Never Clipped by Center Scroll) */}
      <div className="hidden shrink-0 items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5 lg:flex">
        <button
          type="button"
          onClick={undo}
          disabled={undoCount === 0}
          title="ย้อนกลับ (Ctrl+Z)"
          aria-label="ย้อนกลับ (Ctrl+Z)"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={redoCount === 0}
          title="ทำซ้ำ (Ctrl+Y / Ctrl+Shift+Z)"
          aria-label="ทำซ้ำ (Ctrl+Y / Ctrl+Shift+Z)"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Center Section: Desktop Controls */}
      <div className="hidden min-w-0 flex-1 items-center overflow-x-auto no-scrollbar lg:flex">
        <div className="flex w-max items-center gap-1.5 2xl:mx-auto">
        {/* Transform Mode Pills */}
        <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
          {TRANSFORM_MODES.map((mode) => {
            const Icon = mode.icon;
            const active = transformMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setTransformMode(mode.id)}
                className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Toggles */}
        <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
          <button
            type="button"
            onClick={() => setEnvironment({ showDimensions: !environment?.showDimensions })}
            title="แสดง/ซ่อนเส้นบอกขนาด"
            aria-label="แสดง/ซ่อนเส้นบอกขนาด"
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
              environment?.showDimensions
                ? 'bg-violet-500/25 text-violet-200'
                : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
            }`}
          >
            <Ruler className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden 2xl:inline">เส้นขนาด</span>
          </button>
          <button
            type="button"
            onClick={() => setEnvironment({ showHumanRef: !environment?.showHumanRef })}
            title="แสดง/ซ่อนหุ่นคนเทียบสเกล"
            aria-label="แสดง/ซ่อนหุ่นคนเทียบสเกล"
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
              environment?.showHumanRef
                ? 'bg-violet-500/25 text-violet-200'
                : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
            }`}
          >
            <User className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden 2xl:inline">หุ่นคน</span>
          </button>
          <button
            type="button"
            onClick={() => setEnvironment({ showGrid: !environment?.showGrid })}
            title="แสดง/ซ่อนเส้นตารางพื้น"
            aria-label="แสดง/ซ่อนเส้นตารางพื้น"
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
              environment?.showGrid
                ? 'bg-violet-500/25 text-violet-200'
                : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden 2xl:inline">ตาราง</span>
          </button>
          <VenueScenePickerButton variant="topbar" />
          <button
            type="button"
            onClick={() => setLockFloorY(!lockFloorY)}
            title="ล็อกให้อยู่ติดพื้นเวลาลากย้าย"
            aria-label="ล็อกให้อยู่ติดพื้นเวลาลากย้าย"
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
              lockFloorY
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
            }`}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
          </button>
          {hasAnyLightControl ? (
            <button
              type="button"
              onClick={() => setAllLightsEnabled(!anyLightOn)}
              title={anyLightOn ? 'ปิดไฟทั้งหมดในฉาก' : 'เปิดไฟทั้งหมดในฉาก'}
              aria-label={anyLightOn ? 'ปิดไฟทั้งหมดในฉาก' : 'เปิดไฟทั้งหมดในฉาก'}
              className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
                anyLightOn
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
              }`}
            >
              {anyLightOn ? (
                <Lightbulb className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <LightbulbOff className="h-3.5 w-3.5 shrink-0" />
              )}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setSnapEnabled(!snapEnabled)}
            title="เปิด/ปิดระบบดูดแนวอัตโนมัติ (Snap)"
            aria-label="เปิด/ปิดระบบดูดแนวอัตโนมัติ (Snap)"
            className={`hidden h-8 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors xl:flex ${
              snapEnabled
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Camera Presets */}
        <div className="flex shrink-0 items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
          {CAMERA_PRESETS.map((cam) => {
            const Icon = cam.icon;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => triggerCameraCommand(cam.id)}
                className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white 2xl:px-2"
              >
                {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
                <span>{cam.label}</span>
              </button>
            );
          })}
        </div>
        </div>
      </div>

      {/* Right Section: Save + Pricing + Video + Export CTA */}
      <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
        <button
          type="button"
          onClick={onSaveCloud}
          disabled={savingCloud || loadingCloudScene}
          title={
            savingCloud
              ? 'กำลังบันทึกงาน...'
              : hasUnsavedChanges
                ? 'มีการแก้ไขที่ยังไม่ได้บันทึก (กดเพื่อบันทึก • Ctrl+S)'
                : 'บันทึกงานล่าสุดแล้ว (กดเพื่อบันทึกอีกครั้ง • Ctrl+S)'
          }
          className="relative flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-400/25 bg-sky-500/12 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/20 disabled:opacity-60 sm:w-auto sm:px-2.5 lg:px-3"
        >
          {savingCloud ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
          ) : (
            <Save className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          )}
          <span className="hidden sm:inline">{savingCloud ? 'กำลังบันทึก' : 'บันทึก'}</span>
          {!savingCloud && hasUnsavedChanges ? (
            <span
              data-testid="save-unsaved-dot"
              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 sm:static"
              aria-hidden="true"
            />
          ) : null}
        </button>

        <button
          type="button"
          onClick={onOpenPricing}
          className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-400/25 bg-emerald-500/12 px-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 sm:flex lg:px-3"
        >
          <Calculator className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span>คิดราคา</span>
          {estimatedTotal > 0 ? (
            <span className="hidden rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-100 2xl:inline">
              {formatBaht(estimatedTotal)}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={onOpenVideoStudio}
          title="สตูดิโอวิดีโอ 3D"
          className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-pink-400/25 bg-pink-500/12 px-2.5 text-xs font-semibold text-pink-200 transition-colors hover:bg-pink-500/20 sm:flex lg:px-3"
        >
          <Film className="h-3.5 w-3.5 shrink-0 text-pink-300" />
          <span className="hidden sm:inline">วิดีโอ</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-violet-600 px-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-950/50 transition-colors hover:bg-violet-500 sm:px-3 lg:px-3.5"
        >
          <Camera className="h-3.5 w-3.5 shrink-0" />
          <span className="sm:hidden">รูป</span>
          <span className="hidden sm:inline">บันทึกรูป</span>
        </button>

        {/* Mobile More Menu Popover (< sm) */}
        <div ref={mobileMenuRef} className="relative sm:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="เมนูเพิ่มเติม"
            aria-expanded={mobileMenuOpen}
            aria-haspopup="menu"
            data-testid="mobile-topbar-more"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-slate-200 transition-colors hover:bg-white/10 active:bg-white/15"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {mobileMenuOpen ? (
            <div
              role="menu"
              className="absolute right-0 top-11 z-50 w-64 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-white/12 bg-[#1c1826]/98 p-1.5 shadow-2xl backdrop-blur-xl"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenPricing?.();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-emerald-500/15"
              >
                <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-100">
                  <Calculator className="h-4 w-4 shrink-0 text-emerald-300" />
                  <span className="truncate">คิดราคาและใบสรุป</span>
                </span>
                {estimatedTotal > 0 ? (
                  <span className="shrink-0 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-emerald-200">
                    {formatBaht(estimatedTotal)}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenVideoStudio?.();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-pink-500/15"
              >
                <Film className="h-4 w-4 shrink-0 text-pink-300" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-100">
                    สตูดิโอวิดีโอ 3D
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    สร้างคลิปพรีเซนต์ 360°
                  </span>
                </span>
              </button>

              <div className="my-1.5 border-t border-white/10" />
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                เปลี่ยนฉากเริ่มต้น
              </div>

              {STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onRequestLoadTemplate?.(tpl);
                  }}
                  className="flex w-full flex-col rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-violet-500/15"
                >
                  <span className="text-xs font-semibold text-slate-100">{tpl.label}</span>
                  <span className="mt-0.5 text-[11px] text-slate-400">{tpl.subtitle}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
