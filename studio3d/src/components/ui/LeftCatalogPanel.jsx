import React, { useRef, useState } from 'react';
import {
  ImagePlus,
  Cake,
  Flower2,
  Box,
  Sun,
  Layers,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Copy,
  Trash2,
  Sparkles,
  Grid,
  Plus,
  Lightbulb,
  LightbulbOff,
  Check,
  Move,
  X,
  GripVertical,
  Link2,
  Loader2,
} from 'lucide-react';
import {
  FLORAL_PALETTES,
  isTableShape,
  resolveLightWatts,
} from '../../constants/studioCatalog.js';
import {
  CATALOG_DRAG_MIME,
  PLACEHOLDER_BOARD_ITEM,
  CAKE_CATALOG_ITEMS,
  FLORAL_CATALOG_ITEMS,
  PRIMITIVE_CATALOG_ITEMS,
  TABLE_CATALOG_ITEMS,
  LIGHT_CATALOG_ITEMS,
  buildCatalogObject,
  setActiveCatalogDrag,
  clearActiveCatalogDrag,
} from '../../utils/catalogItems.js';
import { useSceneStore } from '../../store/useSceneStore.js';
import CatalogPolygonPreview from './CatalogPolygonPreview.jsx';

function getObjectIcon(type) {
  switch (type) {
    case 'png_board':
      return ImagePlus;
    case 'money_cake':
      return Cake;
    case 'floral':
      return Flower2;
    case 'light':
      return Sun;
    default:
      return Box;
  }
}

function getObjectSizeSummary(obj) {
  const p = obj.props || {};
  if (obj.type === 'png_board') {
    return `${Math.round(p.widthCm || 0)}×${Math.round(p.heightCm || 0)} ซม.`;
  }
  if (obj.type === 'money_cake') {
    const tiers = Array.isArray(p.tiers) ? p.tiers : [];
    const baseD = tiers[0]?.diameterCm || 0;
    return `Ø${Math.round(baseD)} • ${tiers.length} ชั้น`;
  }
  if (obj.type === 'floral') {
    return `${Math.round(p.widthCm || 0)}×${Math.round(p.heightCm || 0)} ซม.`;
  }
  if (obj.type === 'primitive') {
    if (p.shape === 'cylinder' || isTableShape(p.shape)) {
      return `Ø${Math.round(p.diameterCm || 0)}×${Math.round(p.heightCm || 0)}`;
    }
    return `${Math.round(p.widthCm || 0)}×${Math.round(p.heightCm || 0)}`;
  }
  if (obj.type === 'light') {
    const w = resolveLightWatts(p, p.lightType);
    if (p.enabled === false) {
      return `ปิดไฟอยู่ • ${w}W`;
    }
    return `เปิดไฟ • ${w}W`;
  }
  return '';
}

export default function LeftCatalogPanel({
  forcedTab = null, // 'catalog' | 'layers' | null
  onUploadPngFile,
  onImportDriveLink,
  onNotify,
  onAfterAction,
  className = '',
}) {
  const [internalTab, setInternalTab] = useState('catalog');
  const activeTab = forcedTab || internalTab;
  const [drivePanelOpen, setDrivePanelOpen] = useState(false);
  const [driveLinkInput, setDriveLinkInput] = useState('');
  const [importingDrive, setImportingDrive] = useState(false);

  const objects = useSceneStore((s) => s.objects);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedIds = useSceneStore((s) => s.selectedIds);
  const addObject = useSceneStore((s) => s.addObject);
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelectObject = useSceneStore((s) => s.toggleSelectObject);
  const selectObjectsRange = useSceneStore((s) => s.selectObjectsRange);
  const setSelectedIds = useSceneStore((s) => s.setSelectedIds);
  const clearSelection = useSceneStore((s) => s.clearSelection);
  const setTransformMode = useSceneStore((s) => s.setTransformMode);
  const updateObject = useSceneStore((s) => s.updateObject);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);
  const toggleLightEnabled = useSceneStore((s) => s.toggleLightEnabled);
  const setAllLightsEnabled = useSceneStore((s) => s.setAllLightsEnabled);
  const applyFloralPalette = useSceneStore((s) => s.applyFloralPalette);
  const setColorPalette = useSceneStore((s) => s.setColorPalette);
  const colorPalette = useSceneStore((s) => s.colorPalette);

  const activeSelectedIds = Array.isArray(selectedIds)
    ? selectedIds
    : selectedId
      ? [selectedId]
      : [];

  const lightObjects = objects.filter((o) => o && o.type === 'light');
  const backlitBoardObjects = objects.filter(
    (o) =>
      o &&
      o.type === 'png_board' &&
      (o.props?.backlitLed?.enabled || o.props?.backlitLed?._restorable)
  );
  const totalLightCount = lightObjects.length + backlitBoardObjects.length;
  const activeLightCount =
    lightObjects.filter((o) => o.props?.enabled !== false).length +
    backlitBoardObjects.filter((o) => o.props?.backlitLed?.enabled).length;
  const anyLightOn = activeLightCount > 0;

  const fileInputRef = useRef(null);

  const handlePngInputChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await onUploadPngFile?.(file, { createNew: true });
    onAfterAction?.();
  };

  const handleSubmitDriveLink = async () => {
    const url = driveLinkInput.trim();
    if (!url || importingDrive) return;
    setImportingDrive(true);
    try {
      const res = await onImportDriveLink?.(url, { createNew: true });
      if (res?.ok !== false) {
        setDriveLinkInput('');
        setDrivePanelOpen(false);
        onAfterAction?.();
      }
    } finally {
      setImportingDrive(false);
    }
  };

  const handleAddCatalogItem = (catalogId) => {
    const res = buildCatalogObject(catalogId, null);
    if (!res?.obj) return;
    addObject(res.obj, { select: true });
    if (res.toastMessage) {
      onNotify?.(res.toastMessage, 'success');
    }
    onAfterAction?.();
  };

  const getCatalogDragProps = (item) => ({
    draggable: true,
    'data-catalog-id': item.id,
    onDragStart: (e) => {
      setActiveCatalogDrag(item);
      try {
        e.dataTransfer.setData(CATALOG_DRAG_MIME, item.id);
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.effectAllowed = 'copy';
      } catch {
        // ignore dataTransfer restrictions
      }
    },
    onDragEnd: () => {
      clearActiveCatalogDrag();
    },
    onClick: () => handleAddCatalogItem(item.id),
  });

  const handleApplyPalette = (palette) => {
    applyFloralPalette(palette);
    setColorPalette([palette.primary, palette.secondary, palette.accent, palette.leafColor]);
    onNotify?.(`เปลี่ยนโทนสีดอกไม้ทั้งหมดเป็น ${palette.name}`, 'success');
  };

  return (
    <aside
      className={`flex h-full flex-col bg-[#171420] text-slate-100 ${className}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/webp"
        onChange={handlePngInputChange}
        className="hidden"
      />

      {/* Top Tabs (shown when not overridden by MobileBottomSheet) */}
      {!forcedTab ? (
        <div className="grid shrink-0 grid-cols-2 gap-1 border-b border-white/10 p-2">
          <button
            type="button"
            onClick={() => setInternalTab('catalog')}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
              activeTab === 'catalog'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span>คลังชิ้นงาน</span>
          </button>
          <button
            type="button"
            onClick={() => setInternalTab('layers')}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
              activeTab === 'layers'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>เลเยอร์ ({objects.length})</span>
          </button>
        </div>
      ) : null}

      {/* Scrollable Body */}
      <div className="studio-scroll flex-1 overflow-y-auto p-3 space-y-4">
        {activeTab === 'catalog' ? (
          <>
            {/* Drag-to-place hint banner */}
            <div className="flex items-center gap-1.5 rounded-xl border border-violet-400/20 bg-violet-500/10 px-2.5 py-1.5 text-[11px] font-medium text-violet-200/90">
              <GripVertical className="h-3.5 w-3.5 shrink-0 text-violet-300" />
              <span className="leading-snug">
                คลิกเพื่อวาง หรือ ลากชิ้นงานไปวางบนพื้น 3D ได้เลย
              </span>
            </div>

            {/* Section 1: แผ่นไดคัท PNG */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                <ImagePlus className="h-3.5 w-3.5 text-violet-400" />
                <span>แผ่นไดคัท PNG</span>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-violet-400/35 bg-violet-600/20 px-3.5 py-2.5 text-left transition-colors hover:border-violet-400/60 hover:bg-violet-600/30 active:scale-[0.99]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/25 text-violet-200">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white">
                    อัปโหลด PNG พื้นหลังใส
                  </div>
                  <div className="text-[11px] text-violet-200/80">
                    ขึ้นแผ่นโฟมไดคัท 3D ตามทรงทันที
                  </div>
                </div>
              </button>

              {onImportDriveLink ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setDrivePanelOpen((v) => !v)}
                    aria-expanded={drivePanelOpen}
                    className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                      drivePanelOpen
                        ? 'border-sky-400/45 bg-sky-500/18 text-sky-100'
                        : 'border-white/12 bg-white/[0.04] text-slate-200 hover:border-sky-400/35 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span>นำเข้าจากลิงก์ Google Drive</span>
                  </button>

                  {drivePanelOpen ? (
                    <div className="space-y-2 rounded-xl border border-sky-400/25 bg-[#120f1a] p-2.5">
                      <input
                        type="text"
                        value={driveLinkInput}
                        onChange={(e) => setDriveLinkInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSubmitDriveLink();
                          } else if (e.key === 'Escape') {
                            setDrivePanelOpen(false);
                          }
                        }}
                        disabled={importingDrive}
                        placeholder="วางลิงก์ Google Drive ของไฟล์ภาพ..."
                        aria-label="ลิงก์ Google Drive"
                        className="h-8 w-full rounded-lg border border-white/12 bg-black/35 px-2.5 text-[11px] text-white placeholder:text-slate-500 outline-none focus:border-sky-400"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleSubmitDriveLink}
                          disabled={importingDrive || !driveLinkInput.trim()}
                          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
                        >
                          {importingDrive ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : null}
                          <span>{importingDrive ? 'กำลังนำเข้า...' : 'นำเข้า'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDrivePanelOpen(false);
                            setDriveLinkInput('');
                          }}
                          disabled={importingDrive}
                          className="h-8 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <button
                type="button"
                {...getCatalogDragProps(PLACEHOLDER_BOARD_ITEM)}
                className="group flex w-full cursor-grab items-center gap-2.5 rounded-xl border border-dashed border-white/15 bg-white/[0.03] p-1.5 pr-2.5 text-left transition-colors hover:border-violet-400/45 hover:bg-white/[0.07] active:cursor-grabbing"
              >
                <div className="pointer-events-none flex h-[44px] w-[56px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/6 bg-[#100d17]">
                  <CatalogPolygonPreview
                    itemId={PLACEHOLDER_BOARD_ITEM.id}
                    palette={colorPalette}
                    className="h-full w-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-slate-200 group-hover:text-white">
                    วางแผ่นร่างเปล่า
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
                    ใส่รูป PNG ทีหลัง
                  </div>
                </div>
                <Plus className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-violet-300" />
              </button>
            </section>

            {/* Section 2: เค้กโฟม & เค้กเงิน */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                <Cake className="h-3.5 w-3.5 text-amber-300" />
                <span>เค้กโฟม &amp; เค้กเงิน</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {CAKE_CATALOG_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    {...getCatalogDragProps(item)}
                    className="group flex w-full cursor-grab items-center gap-2.5 rounded-xl border border-white/8 bg-white/[0.04] p-1.5 pr-2.5 text-left transition-colors hover:border-amber-300/40 hover:bg-white/[0.08] active:cursor-grabbing"
                  >
                    <div className="pointer-events-none flex h-[52px] w-[64px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/6 bg-[#100d17]">
                      <CatalogPolygonPreview
                        itemId={item.id}
                        palette={colorPalette}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-slate-100">
                        {item.label}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-slate-400">
                        {item.desc}
                      </div>
                    </div>
                    <Plus className="h-4 w-4 shrink-0 text-amber-300/80 transition-colors group-hover:text-amber-300" />
                  </button>
                ))}
              </div>
            </section>

            {/* Section 3: ดอกไม้ 3D เปลี่ยนสีได้ */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                <Flower2 className="h-3.5 w-3.5 text-pink-300" />
                <span>ดอกไม้ 3D เปลี่ยนสีได้</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {FLORAL_CATALOG_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    {...getCatalogDragProps(item)}
                    className="group flex cursor-grab flex-col rounded-xl border border-white/8 bg-white/[0.04] p-1.5 text-left transition-colors hover:border-pink-300/40 hover:bg-white/[0.08] active:cursor-grabbing"
                  >
                    <div className="pointer-events-none mb-1.5 flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border border-white/6 bg-[#100d17]">
                      <CatalogPolygonPreview
                        itemId={item.id}
                        palette={colorPalette}
                        className="h-full w-full"
                      />
                    </div>
                    <span className="truncate px-0.5 text-[11px] font-semibold leading-tight text-slate-100">
                      {item.label}
                    </span>
                    <span className="mt-0.5 truncate px-0.5 text-[10px] leading-tight text-slate-400">
                      {item.desc}
                    </span>
                  </button>
                ))}
              </div>

              {/* Quick Theme Palette Swatches */}
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5">
                <div className="mb-2 flex items-center gap-1 text-[11px] font-medium text-slate-300">
                  <Sparkles className="h-3 w-3 text-violet-300" />
                  <span>สลับโทนสีดอกไม้ทั้งฉากในคลิกเดียว</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {FLORAL_PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => handleApplyPalette(pal)}
                      title={`ใช้โทน ${pal.name} กับดอกไม้ทุกกอ`}
                      className="group flex flex-col items-start gap-1 rounded-lg border border-white/8 bg-black/25 p-1.5 text-left transition-colors hover:border-violet-400/50 hover:bg-white/10"
                    >
                      <div className="flex w-full items-center gap-0.5">
                        <span
                          className="h-3.5 flex-1 rounded-sm"
                          style={{ backgroundColor: pal.primary }}
                        />
                        <span
                          className="h-3.5 flex-1 rounded-sm"
                          style={{ backgroundColor: pal.secondary }}
                        />
                        <span
                          className="h-3.5 flex-1 rounded-sm"
                          style={{ backgroundColor: pal.accent }}
                        />
                      </div>
                      <span className="w-full truncate text-[10px] font-medium text-slate-300 group-hover:text-white">
                        {pal.name.split(' (')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Section 4: โครงสร้างโฟม & พร็อพ */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                <Box className="h-3.5 w-3.5 text-sky-300" />
                <span>โครงสร้างโฟม &amp; พร็อพ</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PRIMITIVE_CATALOG_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    {...getCatalogDragProps(item)}
                    className="group flex cursor-grab flex-col rounded-xl border border-white/8 bg-white/[0.04] p-1.5 text-left transition-colors hover:border-sky-300/40 hover:bg-white/[0.08] active:cursor-grabbing"
                  >
                    <div className="pointer-events-none mb-1.5 flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border border-white/6 bg-[#100d17]">
                      <CatalogPolygonPreview
                        itemId={item.id}
                        palette={colorPalette}
                        className="h-full w-full"
                      />
                    </div>
                    <span className="px-0.5 text-[11px] font-medium leading-tight text-slate-200 group-hover:text-white">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Section 4b: โต๊ะ & พร็อพวางโชว์ */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                <span>โต๊ะ &amp; พร็อพวางโชว์</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {TABLE_CATALOG_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    {...getCatalogDragProps(item)}
                    className="group flex cursor-grab flex-col rounded-xl border border-white/8 bg-white/[0.04] p-1.5 text-left transition-colors hover:border-emerald-300/40 hover:bg-white/[0.08] active:cursor-grabbing"
                  >
                    <div className="pointer-events-none mb-1.5 flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border border-white/6 bg-[#100d17]">
                      <CatalogPolygonPreview
                        itemId={item.id}
                        palette={colorPalette}
                        className="h-full w-full"
                      />
                    </div>
                    <span className="px-0.5 text-[11px] font-medium leading-tight text-slate-200 group-hover:text-white">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Section 5: ไฟจัดฉาก */}
            <section className="space-y-2 pb-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                <Sun className="h-3.5 w-3.5 text-yellow-300" />
                <span>ไฟจัดฉาก</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {LIGHT_CATALOG_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    {...getCatalogDragProps(item)}
                    className="group flex cursor-grab flex-col items-center rounded-xl border border-white/8 bg-white/[0.04] p-1.5 text-center transition-colors hover:border-yellow-300/40 hover:bg-white/[0.08] active:cursor-grabbing"
                  >
                    <div className="pointer-events-none mb-1.5 flex h-12 w-full items-center justify-center overflow-hidden rounded-lg border border-white/6 bg-[#100d17]">
                      <CatalogPolygonPreview
                        itemId={item.id}
                        palette={colorPalette}
                        className="h-full w-full"
                      />
                    </div>
                    <span className="text-[10px] font-medium leading-tight text-slate-200 group-hover:text-white">
                      {item.shortLabel || item.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </>
        ) : (
          /* Layers Tab */
          <div className="space-y-1.5">
            {totalLightCount > 0 ? (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-400/20 bg-amber-500/10 px-2.5 py-2">
                <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-amber-100">
                  {anyLightOn ? (
                    <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  ) : (
                    <LightbulbOff className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span className="truncate">
                    ไฟในฉาก (เปิด {activeLightCount}/{totalLightCount})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAllLightsEnabled(!anyLightOn);
                    onNotify?.(
                      anyLightOn ? 'ปิดไฟทั้งหมดในฉากแล้ว' : 'เปิดไฟทั้งหมดในฉากแล้ว',
                      'info'
                    );
                  }}
                  className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                    anyLightOn
                      ? 'bg-amber-500/25 text-amber-100 hover:bg-amber-500/35'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {anyLightOn ? 'ปิดไฟทั้งหมด' : 'เปิดไฟทั้งหมด'}
                </button>
              </div>
            ) : null}
            {objects.length > 0 ? (
              activeSelectedIds.length > 1 ? (
                <div className="rounded-xl border border-violet-400/35 bg-violet-600/20 px-2.5 py-1.5 flex items-center justify-between gap-1.5">
                  <span className="truncate text-[11px] font-semibold text-violet-100">
                    เลือกอยู่ {activeSelectedIds.length} ชิ้น
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTransformMode('translate')}
                      className="inline-flex items-center gap-1 rounded-lg bg-violet-500 px-2 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-violet-400"
                    >
                      <Move className="h-3 w-3" />
                      <span>เลื่อนกลุ่ม</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => clearSelection()}
                      className="inline-flex items-center gap-0.5 rounded-lg bg-white/10 px-1.5 py-1 text-[10px] font-semibold text-slate-200 transition-colors hover:bg-white/20 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                      <span>ล้าง</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-1.5 px-1 pb-0.5 text-[10px] text-slate-400">
                  <span className="truncate">
                    ติ๊กกล่องหน้าชื่อ หรือ Ctrl/Shift เพื่อเลือกหลายชิ้น
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(objects.filter((o) => !o.locked).map((o) => o.id))
                    }
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-violet-300 transition-colors hover:bg-violet-500/20 hover:text-violet-200"
                  >
                    เลือกทั้งหมด
                  </button>
                </div>
              )
            ) : null}
            {objects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8 text-center">
                <p className="text-xs font-medium text-slate-300">ยังไม่มีชิ้นงานในฉาก</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  เลือกเพิ่มชิ้นงานจากแท็บคลังชิ้นงานได้เลย
                </p>
              </div>
            ) : (
              objects.map((obj) => {
                const Icon = getObjectIcon(obj.type);
                const selected = activeSelectedIds.includes(obj.id);
                const sizeText = getObjectSizeSummary(obj);

                return (
                  <div
                    key={obj.id}
                    onClick={(e) => {
                      if (e.shiftKey) {
                        selectObjectsRange(obj.id);
                      } else if (e.ctrlKey || e.metaKey) {
                        toggleSelectObject(obj.id);
                      } else {
                        selectObject(obj.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (e.shiftKey) {
                          selectObjectsRange(obj.id);
                        } else if (e.ctrlKey || e.metaKey) {
                          toggleSelectObject(obj.id);
                        } else {
                          selectObject(obj.id);
                        }
                      }
                    }}
                    className={`group flex min-h-[44px] items-center gap-1.5 rounded-xl border px-2 py-1.5 transition-colors cursor-pointer ${
                      selected
                        ? 'border-violet-400/50 bg-violet-500/18 text-white'
                        : 'border-white/6 bg-white/[0.03] text-slate-200 hover:border-white/15 hover:bg-white/[0.06]'
                    } ${obj.visible === false ? 'opacity-50' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectObject(obj.id);
                      }}
                      aria-label={selected ? 'ยกเลิกเลือกชิ้นนี้' : 'เลือกชิ้นนี้เพิ่ม'}
                      aria-pressed={selected}
                      className={`h-[18px] w-[18px] shrink-0 rounded-[5px] border flex items-center justify-center transition-colors ${
                        selected
                          ? 'border-violet-400 bg-violet-500 text-white'
                          : 'border-white/25 bg-black/30 hover:border-violet-400/60'
                      }`}
                    >
                      {selected ? <Check className="h-3 w-3" /> : null}
                    </button>

                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                        selected
                          ? 'bg-violet-500/30 text-violet-200'
                          : 'bg-white/6 text-slate-400'
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-medium leading-tight">
                        {obj.name}
                      </div>
                      {sizeText ? (
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          {sizeText}
                        </div>
                      ) : null}
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {obj.type === 'light' ? (
                        <button
                          type="button"
                          onClick={() => toggleLightEnabled(obj.id)}
                          title={obj.props?.enabled === false ? 'เปิดไฟดวงนี้' : 'ปิดไฟดวงนี้'}
                          aria-label={obj.props?.enabled === false ? 'เปิดไฟดวงนี้' : 'ปิดไฟดวงนี้'}
                          className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                            obj.props?.enabled === false
                              ? 'text-slate-500 hover:bg-white/10 hover:text-slate-200'
                              : 'text-amber-300 hover:bg-amber-500/20 hover:text-amber-200'
                          }`}
                        >
                          {obj.props?.enabled === false ? (
                            <LightbulbOff className="h-3.5 w-3.5" />
                          ) : (
                            <Lightbulb className="h-3.5 w-3.5" />
                          )}
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() =>
                          updateObject(obj.id, { visible: obj.visible === false ? true : false })
                        }
                        title={obj.visible === false ? 'แสดงชิ้นงาน' : 'ซ่อนชิ้นงาน'}
                        aria-label={obj.visible === false ? 'แสดงชิ้นงาน' : 'ซ่อนชิ้นงาน'}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        {obj.visible === false ? (
                          <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => updateObject(obj.id, { locked: !obj.locked })}
                        title={obj.locked ? 'ปลดล็อกตำแหน่ง' : 'ล็อกตำแหน่ง'}
                        aria-label={obj.locked ? 'ปลดล็อกตำแหน่ง' : 'ล็อกตำแหน่ง'}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        {obj.locked ? (
                          <Lock className="h-3.5 w-3.5 text-amber-300" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          duplicateObject(obj.id);
                          onNotify?.(`ทำสำเนา ${obj.name} แล้ว`, 'info');
                        }}
                        title="ทำซ้ำ"
                        aria-label="ทำซ้ำ"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          removeObject(obj.id);
                          onNotify?.(`ลบ ${obj.name} แล้ว`, 'info');
                        }}
                        title="ลบชิ้นงาน"
                        aria-label="ลบชิ้นงาน"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
