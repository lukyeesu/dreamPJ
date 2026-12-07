import React, { useEffect, useId, useState } from 'react';
import {
  X,
  Camera,
  Grid2x2,
  Download,
  Share2,
  Sparkles,
  Loader2,
  FileImage,
  Layers,
} from 'lucide-react';
import {
  EXPORT_ASPECT_RATIOS,
  cmToM,
} from '../../constants/studioCatalog.js';
import { useSceneStore } from '../../store/useSceneStore.js';
import { getObjectBoundsCm } from '../../engine/snapEngine.js';
import {
  captureSingleView,
  captureFourViewShowcase,
  capturePerObjectShowcase,
  composeSpecSheetDataUrl,
  downloadDataUrl,
  shareDataUrlOrDownload,
} from '../../engine/exportStudioImage.js';

const QUALITY_OPTIONS = [
  { scale: 1, label: 'Full HD (1×)', desc: 'ไฟล์เบา ส่ง LINE ไว' },
  { scale: 1.5, label: '2K คมชัด (1.5×)', desc: 'เหมาะนำเสนอลูกค้า' },
  { scale: 2, label: '4K สูงสุด (2×)', desc: 'คมชัดพิเศษสำหรับพิมพ์' },
];

const FOUR_VIEW_CARDS = [
  { key: 'front', label: 'หน้าตรง' },
  { key: 'leftIso', label: 'ด้านซ้าย' },
  { key: 'rightIso', label: 'ด้านขวา' },
  { key: 'top', label: 'มุมบน' },
];

function computeSceneBoundsMFromObjects(objects) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let found = false;

  (objects || []).forEach((obj) => {
    if (obj.visible === false || obj.type === 'light') return;
    try {
      const b = getObjectBoundsCm(obj);
      if (b && Number.isFinite(b.minX) && Number.isFinite(b.maxX)) {
        minX = Math.min(minX, b.minX);
        maxX = Math.max(maxX, b.maxX);
        minY = Math.min(minY, b.minY);
        maxY = Math.max(maxY, b.maxY);
        minZ = Math.min(minZ, b.minZ);
        maxZ = Math.max(maxZ, b.maxZ);
        found = true;
      }
    } catch {
      // Ignore individual object bounds error
    }
  });

  if (!found) {
    return { minX: -2.0, maxX: 2.0, minY: 0, maxY: 2.4, minZ: -0.8, maxZ: 0.8 };
  }

  return {
    minX: cmToM(minX),
    maxX: cmToM(maxX),
    minY: cmToM(minY),
    maxY: cmToM(maxY),
    minZ: cmToM(minZ),
    maxZ: cmToM(maxZ),
  };
}

function resolveBridgeContext(exportBridgeRef, objects) {
  const bridge = exportBridgeRef?.current;
  if (!bridge) return null;
  const ctx = typeof bridge.getCaptureContext === 'function' ? bridge.getCaptureContext() : bridge;
  const gl = ctx?.gl || null;
  const scene = ctx?.scene || null;
  const camera = ctx?.camera || null;
  const controls = ctx?.controls || null;
  let boundsM = null;
  if (typeof ctx?.getSceneBoundsM === 'function') {
    boundsM = ctx.getSceneBoundsM();
  } else if (typeof ctx?.getBoundsM === 'function') {
    boundsM = ctx.getBoundsM();
  } else if (ctx?.boundsM) {
    boundsM = ctx.boundsM;
  }
  if (!boundsM || !Number.isFinite(boundsM.minX)) {
    boundsM = computeSceneBoundsMFromObjects(objects);
  }
  return { gl, scene, camera, controls, boundsM };
}

export default function ExportModal({
  open,
  onClose,
  exportBridgeRef,
  bom,
  onNotify,
}) {
  const titleId = useId();
  const [activeTab, setActiveTab] = useState('single'); // 'single' | 'fourview' | 'perpiece'
  const [aspectId, setAspectId] = useState('16:9');
  const [qualityScale, setQualityScale] = useState(1);

  const [singlePreview, setSinglePreview] = useState(null);
  const [fourShots, setFourShots] = useState(null);
  const [specSheetUrl, setSpecSheetUrl] = useState(null);
  const [perPieceShots, setPerPieceShots] = useState(null);
  const [busy, setBusy] = useState(false);

  const meta = useSceneStore((s) => s.meta);
  const objects = useSceneStore((s) => s.objects);
  const colorPalette = useSceneStore((s) => s.colorPalette);

  useEffect(() => {
    if (!open) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, busy, onClose]);

  if (!open) return null;

  const safeCode = (meta?.sceneCode || '0001').replace(/[^\w-]/g, '');

  const handleCaptureSingle = async () => {
    const ctx = resolveBridgeContext(exportBridgeRef, objects);
    if (!ctx?.gl || !ctx?.scene || !ctx?.camera) {
      onNotify?.('หน้าจอ 3D กำลังเตรียมพร้อม กรุณาลองอีกครั้งในสักครู่', 'warning');
      return;
    }
    setBusy(true);
    try {
      await new Promise((r) => window.requestAnimationFrame(r));
      const dataUrl = captureSingleView({
        gl: ctx.gl,
        scene: ctx.scene,
        camera: ctx.camera,
        aspectId,
        scale: qualityScale,
        viewName: null,
        boundsM: ctx.boundsM,
        controls: ctx.controls,
      });
      setSinglePreview(dataUrl);
      onNotify?.('จับภาพพรีวิวสำเร็จแล้ว', 'success');
    } catch {
      onNotify?.('ไม่สามารถจับภาพได้ กรุณาลองลดความละเอียดแล้วลองใหม่', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureFourViews = async () => {
    const ctx = resolveBridgeContext(exportBridgeRef, objects);
    if (!ctx?.gl || !ctx?.scene || !ctx?.camera) {
      onNotify?.('หน้าจอ 3D กำลังเตรียมพร้อม กรุณาลองอีกครั้งในสักครู่', 'warning');
      return;
    }
    setBusy(true);
    try {
      await new Promise((r) => window.requestAnimationFrame(r));
      const shots = captureFourViewShowcase({
        gl: ctx.gl,
        scene: ctx.scene,
        camera: ctx.camera,
        boundsM: ctx.boundsM,
        aspectId: aspectId === '9:16' ? '4:3' : aspectId,
        scale: 0.75,
        controls: ctx.controls,
      });
      setFourShots(shots);

      const dimSrc = bom?.overallDimCm || bom?.overallDimensionsCm || null;
      const specBom = bom
        ? {
            ...bom,
            overallDimensionsCm: dimSrc
              ? {
                  widthCm: dimSrc.widthCm ?? dimSrc.w ?? 0,
                  heightCm: dimSrc.heightCm ?? dimSrc.h ?? 0,
                  depthCm: dimSrc.depthCm ?? dimSrc.d ?? 0,
                }
              : undefined,
            totals: {
              ...(bom.totals || {}),
              banknoteCount:
                bom.totals?.totalBanknoteCount ?? bom.totals?.banknoteCount ?? 0,
            },
            items: Array.isArray(bom.items)
              ? bom.items.map((it) => ({
                  ...it,
                  productionCost: it.estPrice ?? it.productionCost ?? 0,
                  dimensionsLabel: [it.materialLabel, it.dimText !== '-' ? it.dimText : '']
                    .filter(Boolean)
                    .join(' • '),
                }))
              : [],
          }
        : {};

      const sheetUrl = await composeSpecSheetDataUrl({
        shots,
        meta,
        bom: specBom,
        colorPalette,
      });
      setSpecSheetUrl(sheetUrl);
      onNotify?.('ถ่ายครบ 4 มุมและจัดทำใบสเปกเรียบร้อยแล้ว', 'success');
    } catch {
      onNotify?.('เกิดข้อผิดพลาดระหว่างถ่ายภาพ 4 มุม กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCapturePerPiece = async () => {
    const ctx = resolveBridgeContext(exportBridgeRef, objects);
    if (!ctx?.gl || !ctx?.scene || !ctx?.camera) {
      onNotify?.('หน้าจอ 3D กำลังเตรียมพร้อม กรุณาลองอีกครั้งในสักครู่', 'warning');
      return;
    }
    setBusy(true);
    try {
      await new Promise((r) => window.requestAnimationFrame(r));
      const shots = capturePerObjectShowcase({
        gl: ctx.gl,
        scene: ctx.scene,
        camera: ctx.camera,
        objects,
        aspectId: '1:1',
        scale: 0.55,
        controls: ctx.controls,
      });
      if (!shots || shots.length === 0) {
        setPerPieceShots([]);
        onNotify?.('ยังไม่มีชิ้นงานที่แสดงในฉากสำหรับถ่ายแยกชิ้น', 'warning');
      } else {
        setPerPieceShots(shots);
        onNotify?.(`ถ่ายภาพแยกชิ้นครบ ${shots.length} ชิ้นเรียบร้อยแล้ว`, 'success');
      }
    } catch {
      onNotify?.('เกิดข้อผิดพลาดระหว่างถ่ายภาพแยกทีละชิ้น กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAllPerPiece = () => {
    if (!Array.isArray(perPieceShots) || perPieceShots.length === 0) return;
    perPieceShots.forEach((shot, idx) => {
      window.setTimeout(() => {
        downloadDataUrl(
          shot.dataUrl,
          `flower2u-${safeCode}-piece-${String(idx + 1).padStart(2, '0')}.png`
        );
      }, idx * 150);
    });
    onNotify?.(`เริ่มดาวน์โหลดภาพแยกชิ้นทั้งหมด ${perPieceShots.length} รูปแล้ว`, 'success');
  };

  const handleDownloadSingle = () => {
    if (!singlePreview) return;
    downloadDataUrl(singlePreview, `flower2u-${safeCode}-${aspectId.replace(':', 'x')}.png`);
    onNotify?.('เริ่มดาวน์โหลดภาพ PNG แล้ว', 'success');
  };

  const handleShareSingle = async () => {
    if (!singlePreview) return;
    const res = await shareDataUrlOrDownload(
      singlePreview,
      `flower2u-${safeCode}.png`,
      meta?.title || 'Flower2U Studio 3D'
    );
    if (res?.shared) {
      onNotify?.('เปิดหน้าต่างแชร์รูปภาพเรียบร้อยแล้ว', 'success');
    } else if (res?.downloaded) {
      onNotify?.('ดาวน์โหลดรูปภาพลงเครื่องแล้ว พร้อมส่งต่อใน LINE', 'success');
    }
  };

  const handleDownloadSpecSheet = () => {
    if (!specSheetUrl) return;
    downloadDataUrl(specSheetUrl, `flower2u-${safeCode}-spec-sheet.png`);
    onNotify?.('เริ่มดาวน์โหลดแผ่นสเปก 4 มุมแล้ว', 'success');
  };

  const handleShareSpecSheet = async () => {
    if (!specSheetUrl) return;
    const res = await shareDataUrlOrDownload(
      specSheetUrl,
      `flower2u-${safeCode}-spec-sheet.png`,
      `ใบสเปก 3D — ${meta?.title || 'Flower2U'}`
    );
    if (res?.shared) {
      onNotify?.('เปิดหน้าต่างแชร์ใบสเปกเรียบร้อยแล้ว', 'success');
    } else if (res?.downloaded) {
      onNotify?.('ดาวน์โหลดใบสเปกลงเครื่องแล้ว พร้อมส่งต่อใน LINE', 'success');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={() => !busy && onClose?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#181522] shadow-2xl sm:max-h-[88dvh]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-bold text-white">
              บันทึกรูปพรีวิว &amp; ใบสเปกนำเสนอลูกค้า
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              #{meta?.sceneCode || '0001'} • {meta?.title || 'โปรเจกต์สตูดิโอ 3D'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !busy && onClose?.()}
            aria-label="ปิดหน้าต่างบันทึกรูป"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Tabs */}
        <div className="grid shrink-0 grid-cols-3 gap-1.5 border-b border-white/10 bg-[#14111c] px-3 py-2 sm:px-5 sm:py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('single')}
            className={`flex h-10 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:px-2 sm:text-xs ${
              activeTab === 'single'
                ? 'bg-violet-600 text-white shadow'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span className="truncate sm:hidden">มุมปัจจุบัน</span>
            <span className="hidden truncate sm:inline">ถ่ายมุมปัจจุบัน</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fourview')}
            className={`flex h-10 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:px-2 sm:text-xs ${
              activeTab === 'fourview'
                ? 'bg-violet-600 text-white shadow'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Grid2x2 className="h-4 w-4 shrink-0" />
            <span className="truncate sm:hidden">4 มุม+สเปก</span>
            <span className="hidden truncate sm:inline">4 มุม + ใบสเปก</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('perpiece')}
            className={`flex h-10 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:px-2 sm:text-xs ${
              activeTab === 'perpiece'
                ? 'bg-violet-600 text-white shadow'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span className="truncate sm:hidden">แยกทีละชิ้น</span>
            <span className="hidden truncate sm:inline">ถ่ายแยกทีละชิ้น</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
          {activeTab === 'single' ? (
            <>
              {/* Aspect Ratio Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">
                  สัดส่วนภาพ
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {EXPORT_ASPECT_RATIOS.map((ratio) => {
                    const active = aspectId === ratio.id;
                    return (
                      <button
                        key={ratio.id}
                        type="button"
                        onClick={() => setAspectId(ratio.id)}
                        className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-violet-400 bg-violet-600/20 text-white'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="text-xs font-bold">{ratio.id}</span>
                        <span className="text-[10px] text-slate-400">
                          {ratio.label.replace(`${ratio.id} `, '')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quality Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">
                  ความละเอียดภาพ
                </span>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {QUALITY_OPTIONS.map((q) => {
                    const active = qualityScale === q.scale;
                    return (
                      <button
                        key={q.scale}
                        type="button"
                        onClick={() => setQualityScale(q.scale)}
                        className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-2 py-2 text-left transition-colors sm:px-3 ${
                          active
                            ? 'border-violet-400 bg-violet-600/20 text-white'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="text-xs font-bold">{q.label}</span>
                        <span className="text-[10px] text-slate-400">{q.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Capture Trigger */}
              <button
                type="button"
                disabled={busy}
                onClick={handleCaptureSingle}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-violet-950/40 transition-colors hover:bg-violet-500 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                <span>{busy ? 'กำลังจับภาพความละเอียดสูง...' : 'จับภาพพรีวิว'}</span>
              </button>

              {/* Preview Box */}
              {singlePreview ? (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-black/30 p-3">
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0e0b13]">
                    <img
                      src={singlePreview}
                      alt="พรีวิวภาพ 3D"
                      className="mx-auto max-h-[340px] w-auto object-contain"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleDownloadSingle}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
                    >
                      <Download className="h-4 w-4" />
                      <span>ดาวน์โหลด PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareSingle}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 px-4 text-sm font-semibold text-violet-100 transition-colors hover:bg-violet-500/25"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>แชร์ส่ง LINE / แอปอื่น</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-6 py-10 text-center">
                  <FileImage className="mb-2 h-8 w-8 text-slate-500" />
                  <p className="text-xs font-medium text-slate-300">
                    กดปุ่ม &ldquo;จับภาพพรีวิว&rdquo; เพื่อเรนเดอร์ภาพจากมุมกล้องปัจจุบัน
                  </p>
                </div>
              )}
            </>
          ) : activeTab === 'fourview' ? (
            /* Tab 2: 4-View Automatic Showcase + Spec Sheet */
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleCaptureFourViews}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-violet-950/50 transition-colors hover:bg-violet-500 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {busy
                    ? 'กำลังถ่ายครบ 4 มุมและจัดทำใบสเปก...'
                    : 'ถ่ายครบ 4 มุมอัตโนมัติ (หน้าตรง / ซ้าย / ขวา / บน)'}
                </span>
              </button>

              {fourShots ? (
                <div className="space-y-4">
                  {/* 2x2 Grid of Individual Views */}
                  <div>
                    <div className="mb-2 text-xs font-semibold text-slate-300">
                      ภาพแยก 4 มุม (กดดาวน์โหลดแยกแต่ละมุมได้)
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {FOUR_VIEW_CARDS.map((card) => {
                        const url = fourShots[card.key];
                        return (
                          <div
                            key={card.key}
                            className="overflow-hidden rounded-xl border border-white/10 bg-black/35"
                          >
                            <div className="aspect-video w-full bg-[#0e0b13]">
                              {url ? (
                                <img
                                  src={url}
                                  alt={card.label}
                                  className="h-full w-full object-contain"
                                />
                              ) : null}
                            </div>
                            <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                              <span className="text-xs font-semibold text-slate-200">
                                {card.label}
                              </span>
                              <button
                                type="button"
                                disabled={!url}
                                onClick={() => {
                                  downloadDataUrl(
                                    url,
                                    `flower2u-${safeCode}-${card.key}.png`
                                  );
                                  onNotify?.(`ดาวน์โหลดมุม${card.label}แล้ว`, 'success');
                                }}
                                className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] font-medium text-slate-200 hover:bg-white/15"
                              >
                                <Download className="h-3 w-3" />
                                <span>บันทึก</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Presentation Spec Sheet Preview */}
                  {specSheetUrl ? (
                    <div className="space-y-3 rounded-2xl border border-violet-400/30 bg-violet-500/8 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-violet-100">
                          แผ่นสเปกนำเสนอ 4 มุม + รายการขนาดและงบประมาณ
                        </span>
                      </div>
                      <div className="overflow-hidden rounded-xl border border-white/12 bg-[#0e0b13]">
                        <img
                          src={specSheetUrl}
                          alt="แผ่นสเปก 4 มุม Flower2U Studio 3D"
                          className="w-full object-contain"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={handleDownloadSpecSheet}
                          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
                        >
                          <Download className="h-4 w-4" />
                          <span>ดาวน์โหลดแผ่นสเปก 4 มุม</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleShareSpecSheet}
                          className="flex h-11 items-center justify-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 px-4 text-sm font-semibold text-violet-100 transition-colors hover:bg-violet-500/25"
                        >
                          <Share2 className="h-4 w-4" />
                          <span>แชร์แผ่นสเปกส่ง LINE</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-6 py-10 text-center">
                  <Grid2x2 className="mb-2 h-8 w-8 text-slate-500" />
                  <p className="text-xs font-medium text-slate-300">
                    ระบบจะจัดเฟรมถ่ายอัตโนมัติทั้ง 4 มุมและรวมเป็นแผ่นสเปกพร้อมขนาดและราคาให้ในคลิกเดียว
                  </p>
                </div>
              )}
            </>
          ) : (
            /* Tab 3: Per-Piece Isolated Studio Photos */
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleCapturePerPiece}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-violet-950/50 transition-colors hover:bg-violet-500 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Layers className="h-4 w-4" />
                )}
                <span>
                  {busy
                    ? 'กำลังถ่ายภาพแยกทีละชิ้น...'
                    : 'ถ่ายภาพแยกทุกชิ้นในฉากอัตโนมัติ'}
                </span>
              </button>

              {Array.isArray(perPieceShots) && perPieceShots.length > 0 ? (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-300">
                    ภาพแยกชิ้นทั้งหมด ({perPieceShots.length} ชิ้น)
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {perPieceShots.map((shot, idx) => (
                      <div
                        key={shot.id}
                        className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black/35"
                      >
                        <div className="aspect-square w-full bg-[#0e0b13]">
                          <img
                            src={shot.dataUrl}
                            alt={shot.name}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {shot.name}
                            </div>
                            {shot.dimText ? (
                              <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-400">
                                {shot.dimText}
                              </div>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              downloadDataUrl(
                                shot.dataUrl,
                                `flower2u-${safeCode}-piece-${String(idx + 1).padStart(2, '0')}.png`
                              );
                              onNotify?.(`ดาวน์โหลดภาพ "${shot.name}" แล้ว`, 'success');
                            }}
                            className="flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/15"
                          >
                            <Download className="h-3 w-3" />
                            <span>บันทึก</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-6 py-10 text-center">
                  <Layers className="mb-2 h-8 w-8 text-slate-500" />
                  <p className="text-xs font-medium text-slate-300">
                    ระบบจะซ่อนชิ้นอื่นชั่วคราวและถ่ายภาพสตูดิโอเดี่ยวให้ครบทุกชิ้นในฉาก พร้อมขนาดสำหรับส่งผลิต
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pinned Footer with Equal-Height h-11 Buttons */}
        <div className="flex shrink-0 items-center gap-2.5 border-t border-white/10 bg-[#13101a] px-4 py-3 sm:px-5 sm:py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="h-11 min-w-[76px] shrink-0 rounded-xl border border-white/12 bg-white/5 px-3 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 sm:min-w-[120px] sm:px-4"
          >
            ปิด
          </button>

          {activeTab === 'single' ? (
            <button
              type="button"
              disabled={busy}
              onClick={singlePreview ? handleDownloadSingle : handleCaptureSingle}
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-60"
            >
              {singlePreview ? (
                <>
                  <Download className="h-4 w-4 shrink-0" />
                  <span className="truncate">ดาวน์โหลด PNG</span>
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4 shrink-0" />
                  <span className="truncate">จับภาพพรีวิว</span>
                </>
              )}
            </button>
          ) : activeTab === 'fourview' ? (
            <button
              type="button"
              disabled={busy}
              onClick={specSheetUrl ? handleDownloadSpecSheet : handleCaptureFourViews}
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-60"
            >
              {specSheetUrl ? (
                <>
                  <Download className="h-4 w-4 shrink-0" />
                  <span className="truncate">ดาวน์โหลดแผ่นสเปก 4 มุม</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span className="truncate">ถ่าย 4 มุม + สร้างใบสเปก</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={
                Array.isArray(perPieceShots) && perPieceShots.length > 0
                  ? handleDownloadAllPerPiece
                  : handleCapturePerPiece
              }
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-60"
            >
              {Array.isArray(perPieceShots) && perPieceShots.length > 0 ? (
                <>
                  <Download className="h-4 w-4 shrink-0" />
                  <span className="truncate">ดาวน์โหลดครบทุกชิ้น ({perPieceShots.length} รูป)</span>
                </>
              ) : (
                <>
                  <Layers className="h-4 w-4 shrink-0" />
                  <span className="truncate">ถ่ายภาพแยกทุกชิ้น</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
