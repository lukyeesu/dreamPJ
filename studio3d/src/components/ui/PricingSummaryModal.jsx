import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  X,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Ruler,
  Wallet,
  Banknote,
  Settings2,
  ClipboardList,
  ListChecks,
  Loader2,
} from 'lucide-react';
import {
  DEFAULT_PRICING_RATES,
  roundCm,
} from '../../constants/studioCatalog.js';
import { useSceneStore } from '../../store/useSceneStore.js';
import {
  calculateSceneBom,
  formatBomLineSummary,
  formatMaterialsChecklistText,
} from '../../utils/bomPricingCalculator.js';
import { getObjectBoundsCm } from '../../engine/snapEngine.js';
import {
  listProjectsForLink,
  syncStudio3DToProjectChecklist,
} from '../../services/sceneSyncService.js';
import { getStudioSupabase } from '../../services/studioCloudConfig.js';

const RATE_FIELDS = [
  { key: 'foamPerSqm', label: 'โฟมบอร์ด (บาท/ตร.ม.)' },
  { key: 'futureboardPerSqm', label: 'ฟิวเจอร์บอร์ด (บาท/ตร.ม.)' },
  { key: 'acrylicWhitePerSqm', label: 'อะคริลิกทึบ (บาท/ตร.ม.)' },
  { key: 'acrylicClearPerSqm', label: 'อะคริลิกใส (บาท/ตร.ม.)' },
  { key: 'woodPerSqm', label: 'พลาสวูด / ไม้ (บาท/ตร.ม.)' },
  { key: 'carpetPerSqm', label: 'พื้นพรมบูธ (บาท/ตร.ม.)' },
  { key: 'primitivePerSqm', label: 'โครงสร้างโฟม / แท่น (บาท/ตร.ม.)' },
  { key: 'cakeBasePerTier', label: 'ค่าฐานเค้กโฟม (บาท/ชั้น)' },
  { key: 'cakeRollFeePerNote', label: 'ค่าม้วนธนบัตร (บาท/ใบ)' },
  { key: 'cakeAcrylicBox', label: 'กล่องอะคริลิกครอบเค้ก (บาท/ใบ)' },
  { key: 'floralCluster', label: 'กอดอกไม้ 3D (บาท/กอ)' },
  { key: 'floralSingle', label: 'ช่อเล็ก / ดอกเดี่ยว (บาท/ช่อ)' },
  { key: 'lightFixture', label: 'ค่าเช่า/ติดตั้งไฟ (บาท/ดวง)' },
];

const MATERIAL_CATEGORY_BADGES = {
  board: {
    label: 'แผ่นพิมพ์',
    className: 'border-sky-400/30 bg-sky-500/15 text-sky-200',
  },
  structure: {
    label: 'โครงสร้าง',
    className: 'border-violet-400/30 bg-violet-500/15 text-violet-200',
  },
  cake: {
    label: 'เค้กโฟม',
    className: 'border-pink-400/30 bg-pink-500/15 text-pink-200',
  },
  banknote: {
    label: 'ธนบัตร',
    className: 'border-amber-400/30 bg-amber-500/15 text-amber-200',
  },
  floral: {
    label: 'ดอกไม้',
    className: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200',
  },
  light: {
    label: 'ระบบไฟ',
    className: 'border-yellow-400/30 bg-yellow-500/15 text-yellow-200',
  },
};

function formatBaht(value) {
  return `฿${Math.round(Number(value) || 0).toLocaleString('th-TH')}`;
}

function computeFallbackOverallCm(objects) {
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

  if (!found) return { widthCm: 0, heightCm: 0, depthCm: 0 };
  return {
    widthCm: roundCm(Math.max(0, maxX - minX), 0),
    heightCm: roundCm(Math.max(0, maxY - minY), 0),
    depthCm: roundCm(Math.max(0, maxZ - minZ), 0),
  };
}

function normalizeBom(bom, objects) {
  const rawItems = Array.isArray(bom?.items)
    ? bom.items
    : Array.isArray(bom?.lineItems)
      ? bom.lineItems
      : Array.isArray(bom?.rows)
        ? bom.rows
        : [];

  const items = rawItems.map((item, idx) => {
    const cost = Number(
      item.estPrice ??
        item.productionCost ??
        item.estimatedCost ??
        item.subtotal ??
        item.cost ??
        item.price ??
        item.total ??
        0
    );
    const cashValue = Number(item.banknoteAmount ?? item.banknoteValue ?? item.cashValue ?? 0);
    const noteCount = Number(item.banknoteCount ?? item.noteCount ?? 0);
    const detail =
      item.materialLabel ||
      item.detail ||
      item.spec ||
      item.description ||
      item.categoryLabel ||
      '';
    const size =
      item.dimText ||
      item.dimensionsLabel ||
      item.sizeLabel ||
      item.dimensions ||
      item.size ||
      (item.widthCm && item.heightCm
        ? `${roundCm(item.widthCm, 0)}×${roundCm(item.heightCm, 0)}${item.depthCm ? `×${roundCm(item.depthCm, 0)}` : ''} ซม.`
        : '');

    return {
      id: item.id || `bom_${idx}`,
      type: item.type || '',
      name: item.name || item.label || item.title || `ชิ้นงาน ${idx + 1}`,
      detail,
      qtyText: item.qtyText || '',
      size,
      cost,
      cashValue,
      noteCount,
      tierBreakdown: Array.isArray(item.tierBreakdown) ? item.tierBreakdown : [],
      banknoteByDenom: Array.isArray(item.banknoteByDenom) ? item.banknoteByDenom : [],
    };
  });

  const totals = bom?.totals || {};
  const productionTotal = Number(
    bom?.productionTotal ??
      bom?.totalProductionCost ??
      bom?.estimatedProductionTotal ??
      bom?.productionCost ??
      totals.productionTotal ??
      totals.productionCost ??
      items.reduce((acc, it) => acc + it.cost, 0)
  );

  const banknoteTotal = Number(
    bom?.banknoteTotal ??
      bom?.totalBanknoteValue ??
      bom?.cashTotal ??
      bom?.totalCashValue ??
      totals.banknoteTotal ??
      totals.cashTotal ??
      items.reduce((acc, it) => acc + it.cashValue, 0)
  );

  const banknoteCount = Number(
    bom?.banknoteCount ??
      bom?.totalBanknoteCount ??
      totals.totalBanknoteCount ??
      totals.banknoteCount ??
      items.reduce((acc, it) => acc + it.noteCount, 0)
  );

  const totalLightWatts = Number(totals.totalLightWatts ?? bom?.totalLightWatts ?? 0);

  const dimsSrc =
    bom?.overallDimCm ||
    bom?.overallDimensionsCm ||
    bom?.overallSizeCm ||
    bom?.dimensionsCm ||
    bom?.boundsCm ||
    null;

  let overall = {
    widthCm: roundCm(Number(dimsSrc?.widthCm ?? dimsSrc?.width ?? dimsSrc?.w ?? 0), 0),
    heightCm: roundCm(Number(dimsSrc?.heightCm ?? dimsSrc?.height ?? dimsSrc?.h ?? 0), 0),
    depthCm: roundCm(Number(dimsSrc?.depthCm ?? dimsSrc?.depth ?? dimsSrc?.d ?? 0), 0),
  };

  if (overall.widthCm === 0 && overall.heightCm === 0 && overall.depthCm === 0) {
    overall = computeFallbackOverallCm(objects);
  }

  return {
    items,
    productionTotal,
    banknoteTotal,
    banknoteCount,
    banknotesByDenom: Array.isArray(totals.banknotesByDenom) ? totals.banknotesByDenom : [],
    materialsSummary: Array.isArray(bom?.materialsSummary) ? bom.materialsSummary : [],
    totalLightWatts,
    overall,
  };
}

async function copyTextSafe(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
  return false;
}

function toFriendlySyncError(err) {
  const raw = typeof err === 'string' ? err : err?.message || '';
  const hasTechnical =
    /(supabase|postgres|pgrst|sql|indexeddb|zero-egress|rpc|relation|column|constraint|schema cache|\.sql)/i.test(
      raw
    );
  const hasThai = /[\u0E00-\u0E7F]/.test(raw);
  if (hasThai && !hasTechnical) return raw.trim();
  return 'ไม่สามารถส่งรายการเข้าเช็กลิสต์ได้ กรุณาลองใหม่อีกครั้ง';
}

export default function PricingSummaryModal({
  open,
  onClose,
  exportBridgeRef,
  cloudMeta = null,
  onSavedCloud,
  onNotify,
}) {
  const titleId = useId();
  const [ratesOpen, setRatesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedMaterials, setCopiedMaterials] = useState(false);
  const [checklistSignedIn, setChecklistSignedIn] = useState(false);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [includePerObjectPhotos, setIncludePerObjectPhotos] = useState(false);
  const [syncingChecklist, setSyncingChecklist] = useState(false);

  const meta = useSceneStore((s) => s.meta);
  const objects = useSceneStore((s) => s.objects);
  const pricingRates = useSceneStore((s) => s.pricingRates);
  const setPricingRates = useSceneStore((s) => s.setPricingRates);

  useEffect(() => {
    if (!open) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const currentMeta = useSceneStore.getState().meta;
    const initialLinked = currentMeta?.linkedProjectId || currentMeta?.projectId || '';
    setSelectedProjectId(initialLinked ? String(initialLinked) : '');

    const loadProjects = async () => {
      setProjectsLoading(true);
      try {
        const client = getStudioSupabase();
        if (!client) {
          if (!cancelled) {
            setChecklistSignedIn(false);
            setProjects([]);
          }
          return;
        }
        const { data: sessionData } = await client.auth.getSession();
        if (!sessionData?.session) {
          if (!cancelled) {
            setChecklistSignedIn(false);
            setProjects([]);
          }
          return;
        }
        const list = await listProjectsForLink();
        if (!cancelled) {
          setChecklistSignedIn(true);
          setProjects(Array.isArray(list) ? list : []);
        }
      } catch {
        if (!cancelled) {
          setChecklistSignedIn(false);
          setProjects([]);
        }
      } finally {
        if (!cancelled) {
          setProjectsLoading(false);
        }
      }
    };

    loadProjects();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const rawBom = useMemo(
    () => (open ? calculateSceneBom(objects, pricingRates) : null),
    [open, objects, pricingRates]
  );

  const summary = useMemo(
    () => (rawBom ? normalizeBom(rawBom, objects) : null),
    [rawBom, objects]
  );

  if (!open || !summary) return null;

  const handleCopyLine = async () => {
    try {
      const text = formatBomLineSummary(meta, rawBom);
      const ok = await copyTextSafe(text);
      if (ok) {
        setCopied(true);
        onNotify?.('คัดลอกสรุปขนาดและราคาสำหรับส่ง LINE เรียบร้อยแล้ว', 'success');
        window.setTimeout(() => setCopied(false), 2000);
      } else {
        onNotify?.('ไม่สามารถคัดลอกข้อความอัตโนมัติได้ กรุณาลองอีกครั้ง', 'warning');
      }
    } catch {
      onNotify?.('เกิดข้อผิดพลาดในการสร้างข้อความสรุป', 'error');
    }
  };

  const handleCopyMaterials = async () => {
    try {
      const text = formatMaterialsChecklistText(meta, rawBom);
      const ok = await copyTextSafe(text);
      if (ok) {
        setCopiedMaterials(true);
        onNotify?.('คัดลอกรายการวัสดุและเตรียมของเรียบร้อยแล้ว', 'success');
        window.setTimeout(() => setCopiedMaterials(false), 2000);
      } else {
        onNotify?.('ไม่สามารถคัดลอกรายการวัสดุอัตโนมัติได้ กรุณาลองอีกครั้ง', 'warning');
      }
    } catch {
      onNotify?.('เกิดข้อผิดพลาดในการสร้างรายการวัสดุ', 'error');
    }
  };

  const handleSelectProjectChange = (e) => {
    const nextId = e.target.value || '';
    setSelectedProjectId(nextId);
    useSceneStore.getState().setMeta({
      linkedProjectId: nextId || null,
      projectId: nextId || null,
    });
  };

  const handleSyncChecklist = async () => {
    if (!selectedProjectId || syncingChecklist) return;
    setSyncingChecklist(true);
    try {
      const targetProject = projects.find(
        (p) => String(p.id) === String(selectedProjectId)
      );
      const res = await syncStudio3DToProjectChecklist({
        projectId: selectedProjectId,
        projectName: targetProject?.name || '',
        sceneId: cloudMeta?.id || null,
        sceneCode: meta?.sceneCode || '0001',
        title: meta?.title || 'แบบจำลอง 3D',
        objects,
        pricingRates,
        exportBridge: exportBridgeRef?.current || null,
        includePerObjectPhotos,
      });

      const stats = res?.stats || {};
      const added = Number(stats.addedCount) || 0;
      const updated = Number(stats.updatedCount) || 0;
      const preserved = Number(stats.preservedCheckedCount) || 0;
      onNotify?.(
        `อัปเดตเช็กลิสต์เรียบร้อย (เพิ่ม ${added}, อัปเดต ${updated}, คงติ๊กถูกเดิม ${preserved} รายการ)`,
        'success',
        4500
      );
    } catch (err) {
      onNotify?.(toFriendlySyncError(err), 'error', 4200);
    } finally {
      setSyncingChecklist(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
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
              สรุปขนาดและประเมินราคาชิ้นงาน
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              #{meta?.sceneCode || '0001'} • {meta?.title || 'โปรเจกต์สตูดิโอ 3D'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างคิดราคา"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
          {/* 3 KPI Cards */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5">
            {/* Overall Dimensions */}
            <div className="col-span-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3 sm:col-span-1 sm:p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <Ruler className="h-3.5 w-3.5 text-sky-300" />
                <span>ขนาดรวมบูธ (กว้าง×สูง×ลึก)</span>
              </div>
              <div className="mt-1.5 text-base font-bold text-white">
                {summary.overall.widthCm} × {summary.overall.heightCm} × {summary.overall.depthCm}{' '}
                <span className="text-xs font-medium text-slate-400">ซม.</span>
              </div>
            </div>

            {/* Production Cost */}
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/12 p-3 sm:p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-200/90">
                <Wallet className="h-3.5 w-3.5 text-emerald-300" />
                <span>ค่าชิ้นงานและจัดทำ (ประเมิน)</span>
              </div>
              <div className="mt-1.5 text-lg font-bold tabular-nums text-emerald-300 sm:text-xl">
                {formatBaht(summary.productionTotal)}
              </div>
            </div>

            {/* Banknote Cash Total (Strictly Separated) */}
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/12 p-3 sm:p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200/90">
                <Banknote className="h-3.5 w-3.5 text-amber-300" />
                <span>ยอดธนบัตรในเค้กเงิน (ไม่รวมในค่าทำ)</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                <span className="text-lg font-bold tabular-nums text-amber-200 sm:text-xl">
                  {formatBaht(summary.banknoteTotal)}
                </span>
                {summary.banknoteCount > 0 ? (
                  <span className="text-[11px] font-medium text-amber-200/80">
                    ({summary.banknoteCount.toLocaleString('th-TH')} ใบ)
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Itemized List / Table */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/20">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-xs font-semibold text-slate-300">
              <span>รายการชิ้นงานทั้งหมด ({summary.items.length} รายการ)</span>
              {summary.totalLightWatts > 0 ? (
                <span className="rounded-lg border border-amber-400/30 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-200">
                  กำลังไฟรวม {summary.totalLightWatts.toLocaleString('th-TH')}W
                </span>
              ) : null}
            </div>

            {summary.items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">
                ยังไม่มีชิ้นงานที่แสดงในฉาก
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/8 bg-white/[0.02] text-[11px] text-slate-400">
                        <th className="px-4 py-2.5 font-semibold">ชื่อชิ้นงาน</th>
                        <th className="px-3 py-2.5 font-semibold">วัสดุ / รายละเอียด</th>
                        <th className="px-3 py-2.5 font-semibold">ขนาด</th>
                        <th className="px-4 py-2.5 text-right font-semibold">ราคาประเมิน</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {summary.items.map((item) => (
                        <tr key={item.id} className="hover:bg-white/[0.03]">
                          <td className="px-4 py-2.5 font-semibold text-slate-100">
                            {item.name}
                          </td>
                          <td className="px-3 py-2.5 text-slate-300">
                            <div>{item.detail || '-'}</div>
                            {item.cashValue > 0 ? (
                              <div className="mt-0.5 text-[11px] font-medium text-amber-300">
                                เงินธนบัตรในเค้ก {formatBaht(item.cashValue)}
                                {item.noteCount > 0
                                  ? ` (${item.noteCount.toLocaleString('th-TH')} ใบ)`
                                  : ''}
                              </div>
                            ) : null}
                            {item.type === 'money_cake' && item.tierBreakdown.length > 0 ? (
                              <div className="mt-1.5 space-y-0.5 rounded-lg border border-white/8 bg-white/[0.03] px-2 py-1.5 text-[10px] leading-relaxed text-slate-300">
                                {item.tierBreakdown.map((t) => (
                                  <div
                                    key={t.tierNumber}
                                    className="flex flex-wrap items-baseline justify-between gap-x-2"
                                  >
                                    <span className="tabular-nums text-slate-300">
                                      ชั้น {t.tierNumber}: Ø{t.diameterCm}×ส.{t.heightCm} (รอบวง{' '}
                                      {t.circumferenceCm} ซม.)
                                    </span>
                                    <span className="font-medium tabular-nums text-amber-200/95">
                                      {t.wrapType === 'banknote_rolled' && t.banknoteDenom
                                        ? `แบงค์ ${Number(t.banknoteDenom).toLocaleString('th-TH')} × ${Number(t.banknoteCount || 0).toLocaleString('th-TH')} ใบ (${formatBaht(t.banknoteAmount)})`
                                        : t.wrapLabel}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : null}
                            {item.type === 'money_cake' && item.banknoteByDenom.length > 0 ? (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {item.banknoteByDenom.map((d) => (
                                  <span
                                    key={d.denom}
                                    className="rounded-md border border-amber-400/25 bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200"
                                  >
                                    แบงค์ {Number(d.denom).toLocaleString('th-TH')}:{' '}
                                    {Number(d.count || 0).toLocaleString('th-TH')} ใบ
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">
                            {item.size || '-'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-bold text-emerald-300">
                            {formatBaht(item.cost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards */}
                <div className="divide-y divide-white/8 sm:hidden">
                  {summary.items.map((item) => (
                    <div key={item.id} className="space-y-1 px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          {item.name}
                        </span>
                        <span className="shrink-0 text-xs font-bold text-emerald-300">
                          {formatBaht(item.cost)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                        {item.detail ? <span>{item.detail}</span> : null}
                        {item.size ? (
                          <span className="text-slate-300">• {item.size}</span>
                        ) : null}
                      </div>
                      {item.cashValue > 0 ? (
                        <div className="text-[11px] font-medium text-amber-300">
                          ยอดธนบัตรในเค้ก: {formatBaht(item.cashValue)}
                          {item.noteCount > 0
                            ? ` (${item.noteCount.toLocaleString('th-TH')} ใบ)`
                            : ''}
                        </div>
                      ) : null}
                      {item.type === 'money_cake' && item.tierBreakdown.length > 0 ? (
                        <div className="mt-1 space-y-0.5 rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5 text-[10px] leading-relaxed text-slate-300">
                          {item.tierBreakdown.map((t) => (
                            <div
                              key={t.tierNumber}
                              className="flex flex-wrap items-baseline justify-between gap-x-2"
                            >
                              <span className="tabular-nums text-slate-300">
                                ชั้น {t.tierNumber}: Ø{t.diameterCm}×ส.{t.heightCm} (รอบวง{' '}
                                {t.circumferenceCm} ซม.)
                              </span>
                              <span className="font-medium tabular-nums text-amber-200/95">
                                {t.wrapType === 'banknote_rolled' && t.banknoteDenom
                                  ? `แบงค์ ${Number(t.banknoteDenom).toLocaleString('th-TH')} × ${Number(t.banknoteCount || 0).toLocaleString('th-TH')} ใบ (${formatBaht(t.banknoteAmount)})`
                                  : t.wrapLabel}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {item.type === 'money_cake' && item.banknoteByDenom.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {item.banknoteByDenom.map((d) => (
                            <span
                              key={d.denom}
                              className="rounded-md border border-amber-400/25 bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200"
                            >
                              แบงค์ {Number(d.denom).toLocaleString('th-TH')}:{' '}
                              {Number(d.count || 0).toLocaleString('th-TH')} ใบ
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Materials & Preparation Summary */}
          {summary.materialsSummary.length > 0 ? (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <ClipboardList className="h-4 w-4 text-sky-300" />
                  <span>
                    สรุปวัสดุและรายการเตรียมของ ({summary.materialsSummary.length} หมวด)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleCopyMaterials}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/15 px-2.5 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/25"
                >
                  {copiedMaterials ? (
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedMaterials ? 'คัดลอกแล้ว' : 'ก๊อปรายการวัสดุ'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2">
                {summary.materialsSummary.map((mat) => {
                  const badge = MATERIAL_CATEGORY_BADGES[mat.category] || {
                    label: 'วัสดุ',
                    className: 'border-white/15 bg-white/10 text-slate-200',
                  };
                  return (
                    <div
                      key={mat.key}
                      className="flex flex-col justify-between gap-1 rounded-xl border border-white/8 bg-black/25 px-3 py-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span
                            className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-xs font-semibold text-white">
                            {mat.label}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] font-bold tabular-nums text-emerald-300">
                          {mat.qtyText}
                        </span>
                      </div>
                      {mat.specText ? (
                        <div className="text-[11px] leading-snug text-slate-400">
                          {mat.specText}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Sync BOM to Project Checklist Card */}
          <div className="overflow-hidden rounded-2xl border border-violet-400/20 bg-violet-500/[0.06] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-violet-100">
                <ListChecks className="h-4 w-4 shrink-0 text-violet-300" />
                <span>ส่งเข้าเช็กลิสต์เตรียมงาน</span>
              </div>
              {projectsLoading ? (
                <span className="flex items-center gap-1 text-[11px] text-slate-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>กำลังโหลดรายการงาน...</span>
                </span>
              ) : null}
            </div>

            {!projectsLoading && !checklistSignedIn ? (
              <p className="mt-2 text-[11px] text-slate-400">
                เข้าสู่ระบบในหน้าหลักเพื่อเชื่อมรายการวัสดุและธนบัตรเข้าเช็กลิสต์เตรียมงาน
              </p>
            ) : (
              <div className="mt-2.5 space-y-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    value={selectedProjectId}
                    onChange={handleSelectProjectChange}
                    disabled={projectsLoading || syncingChecklist || projects.length === 0}
                    aria-label="เลือกงานที่ต้องการส่งเข้าเช็กลิสต์"
                    className="h-9 min-w-0 flex-1 rounded-xl border border-white/12 bg-black/35 px-3 text-xs text-white outline-none focus:border-violet-400 disabled:opacity-50"
                  >
                    <option value="" className="bg-[#181522] text-slate-300">
                      {projects.length === 0
                        ? 'ยังไม่มีงานในระบบ'
                        : '— เลือกงาน (โปรเจกต์) ที่ต้องการอัปเดต —'}
                    </option>
                    {projects.map((proj) => {
                      const extra = [proj.customer, proj.artist].filter(Boolean).join(' • ');
                      return (
                        <option
                          key={proj.id}
                          value={proj.id}
                          className="bg-[#181522] text-white"
                        >
                          {extra ? `${proj.name} (${extra})` : proj.name}
                        </option>
                      );
                    })}
                  </select>

                  <button
                    type="button"
                    onClick={handleSyncChecklist}
                    disabled={
                      !selectedProjectId ||
                      syncingChecklist ||
                      projectsLoading ||
                      objects.length === 0
                    }
                    className="flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-violet-600 px-3.5 text-xs font-semibold text-white shadow-md shadow-violet-950/40 transition-colors hover:bg-violet-500 disabled:opacity-50"
                  >
                    {syncingChecklist ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ListChecks className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {syncingChecklist ? 'กำลังอัปเดต...' : 'ส่ง/อัปเดตเข้าเช็กลิสต์'}
                    </span>
                  </button>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-300 select-none">
                  <input
                    type="checkbox"
                    checked={includePerObjectPhotos}
                    onChange={(e) => setIncludePerObjectPhotos(e.target.checked)}
                    disabled={syncingChecklist}
                    className="h-3.5 w-3.5 rounded border-white/25 bg-black/40 accent-violet-500"
                  />
                  <span>แนบรูป 3D แยกทีละชิ้นด้วย</span>
                  <span className="text-[10px] text-slate-400">
                    (ปิดไว้จะอัปเดตเสร็จใน 1 วินาที)
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* Collapsible Shop Unit Rates Editor */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setRatesOpen((v) => !v)}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Settings2 className="h-4 w-4 text-violet-300" />
                <span>ปรับเรทราคาต่อหน่วยของร้าน</span>
              </span>
              {ratesOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {ratesOpen ? (
              <div className="space-y-3 border-t border-white/10 p-4">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {RATE_FIELDS.map((field) => (
                    <label key={field.key} className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        {field.label}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={pricingRates?.[field.key] ?? DEFAULT_PRICING_RATES[field.key]}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setPricingRates({ [field.key]: val });
                        }}
                        className="h-9 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-xs font-semibold text-white outline-none focus:border-violet-400"
                      />
                    </label>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setPricingRates({ ...DEFAULT_PRICING_RATES });
                      onNotify?.('คืนค่าเรทราคามาตรฐานของร้านแล้ว', 'info');
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>คืนค่าเริ่มต้น</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Pinned Footer with Equal-Height h-11 Buttons */}
        <div className="flex shrink-0 items-center gap-2.5 border-t border-white/10 bg-[#13101a] px-4 py-3 sm:px-5 sm:py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-11 min-w-[80px] shrink-0 rounded-xl border border-white/12 bg-white/5 px-3.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 sm:min-w-[120px] sm:px-4"
          >
            ปิด
          </button>
          <button
            type="button"
            onClick={handleCopyLine}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-lg shadow-emerald-950/40 transition-colors hover:bg-emerald-500"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'คัดลอกเรียบร้อยแล้ว' : 'ก๊อปสรุปส่ง LINE'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
