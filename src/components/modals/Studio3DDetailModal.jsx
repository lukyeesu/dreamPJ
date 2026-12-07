import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Check,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  FolderKanban,
  Hammer,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Ruler,
  Tag,
  Trash2,
  User
} from 'lucide-react';
import ModalShell from '../common/ModalShell';
import ConfirmDialog from '../common/ConfirmDialog';
import DbCombobox from '../common/DbCombobox';
import Studio3DIcon from '../common/Studio3DIcon';
import { formatDate, processImageUrl } from '../../utils/formatters';
import {
  deleteStudio3DSceneSafe,
  duplicateStudio3DScene,
  formatStudio3DLineSummary,
  updateStudio3DSceneProjectLink
} from '../../services/studio3dService';
import { syncStudio3DSceneToProjectChecklist } from '../../utils/studio3dChecklistSync';

const BANKNOTE_DENOMS = [20, 50, 100, 500, 1000];

function resolveThumbUrl(rawIdOrUrl) {
  const clean = String(rawIdOrUrl || '').trim();
  if (!clean) return null;
  const resolved = /^(https?:\/\/|data:|\/)/i.test(clean)
    ? processImageUrl(clean)
    : processImageUrl(`https://drive.google.com/uc?id=${clean}`);
  if (
    resolved &&
    /^https:\/\/lh3\.googleusercontent\.com\/d\/[a-zA-Z0-9_-]+$/i.test(resolved)
  ) {
    return `${resolved}=s0`;
  }
  return resolved;
}

function formatThb(value) {
  return Math.round(Number(value) || 0).toLocaleString('en-US');
}

function formatDecimal(value, digits = 2) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '0';
  return Number(num.toFixed(digits)).toLocaleString('en-US');
}

function extractBanknoteBreakdown(totals) {
  const map = new Map();
  const raw = totals?.banknotesByDenom;

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const denom = Number(entry.denom ?? entry.denomination ?? 0);
      const count = Math.round(Number(entry.count ?? entry.quantity ?? 0));
      if (denom > 0 && count > 0) {
        map.set(denom, (map.get(denom) || 0) + count);
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      const denom = Number(k);
      const count =
        v && typeof v === 'object'
          ? Math.round(Number(v.count ?? v.quantity ?? 0))
          : Math.round(Number(v ?? 0));
      if (denom > 0 && count > 0) {
        map.set(denom, (map.get(denom) || 0) + count);
      }
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => {
      const idxA = BANKNOTE_DENOMS.indexOf(a[0]);
      const idxB = BANKNOTE_DENOMS.indexOf(b[0]);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      return a[0] - b[0];
    })
    .map(([denom, count]) => ({ denom, count }));
}

function formatItemSize(item) {
  if (!item || typeof item !== 'object') return '-';
  const parts = [];
  const dimText = String(item.dimText || '').trim();
  const circumferenceCm = Number(item.circumferenceCm || 0);
  const perimeterCm = Number(item.perimeterCm || 0);

  if (dimText && dimText !== '-') {
    parts.push(dimText);
  } else if (Number(item.diameterCm) > 0 && Number(item.heightCm) > 0) {
    parts.push(`Ø${Math.round(item.diameterCm)} × ${Math.round(item.heightCm)} ซม.`);
  } else if (Number(item.w) > 0 || Number(item.h) > 0 || Number(item.d) > 0) {
    parts.push(
      `${Math.round(Number(item.w) || 0)} × ${Math.round(Number(item.h) || 0)} × ${Math.round(Number(item.d) || 0)} ซม.`
    );
  }

  if (circumferenceCm > 0 && !parts.some((p) => p.includes('รอบวง'))) {
    parts.push(`รอบวง ${formatDecimal(circumferenceCm, 1)} ซม.`);
  } else if (perimeterCm > 0 && !parts.some((p) => p.includes('รอบ 4 ด้าน'))) {
    parts.push(`รอบ 4 ด้าน ${formatDecimal(perimeterCm, 1)} ซม.`);
  }

  return parts.length > 0 ? parts.join(' • ') : '-';
}

function formatItemQtyOrArea(item) {
  if (!item || typeof item !== 'object') return '-';
  const areaSqm = Number(item.areaSqm || 0);
  const qtyText = String(item.qtyText || '').trim();
  if (qtyText && qtyText !== '-') return qtyText;

  const parts = [];
  const qty = Number(item.quantity ?? item.qty ?? 0);
  const unit = String(item.unit || (item.type === 'light' ? 'จุด' : 'ชิ้น')).trim();
  if (qty > 0) {
    parts.push(`${Math.round(qty).toLocaleString('en-US')} ${unit}`);
  }
  if (areaSqm > 0) {
    parts.push(`${formatDecimal(areaSqm, 2)} ตร.ม.`);
  }
  return parts.length > 0 ? parts.join(' • ') : '-';
}

function resolveItemPrice(item) {
  if (!item || typeof item !== 'object') return null;
  const raw =
    item.estimatedPrice ??
    item.estPrice ??
    item.productionPrice ??
    item.totalPrice ??
    item.price ??
    item.cost;
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function deriveProductionSubtotals(summary) {
  const totals = summary?.totals || {};
  const items = Array.isArray(summary?.items) ? summary.items : [];

  let foamSqm = Number(
    totals.foamSqm ?? totals.foamAreaSqm ?? totals.totalFoamSqm ?? totals.backdropSqm ?? 0
  );
  if (!Number.isFinite(foamSqm) || foamSqm <= 0) {
    foamSqm = items.reduce((acc, item) => {
      const mat = `${item?.materialLabel || ''} ${item?.material || ''} ${item?.type || ''}`.toLowerCase();
      if (mat.includes('โฟม') || mat.includes('foam') || mat.includes('backdrop') || mat.includes('board')) {
        return acc + (Number(item?.areaSqm) || 0);
      }
      return acc;
    }, 0);
  }

  let floralCount = Number(totals.floralCount ?? totals.flowersCount ?? totals.floralQty ?? 0);
  let floralTotal = Number(totals.floralTotal ?? totals.floralPrice ?? totals.floralEstimate ?? 0);
  if (floralCount <= 0 && floralTotal <= 0) {
    for (const item of items) {
      const text = `${item?.type || ''} ${item?.category || ''} ${item?.name || ''} ${item?.materialLabel || ''}`.toLowerCase();
      if (text.includes('flower') || text.includes('floral') || text.includes('ดอกไม้')) {
        floralCount += Math.max(1, Math.round(Number(item?.quantity ?? item?.qty ?? 1) || 1));
        floralTotal += Number(resolveItemPrice(item) || 0);
      }
    }
  }

  let lightsCount = Number(totals.lightsCount ?? totals.lightCount ?? totals.lightsQty ?? 0);
  let lightsTotal = Number(totals.lightsTotal ?? totals.lightsPrice ?? totals.lightsEstimate ?? 0);
  if (lightsCount <= 0 && lightsTotal <= 0) {
    for (const item of items) {
      const text = `${item?.type || ''} ${item?.category || ''} ${item?.name || ''} ${item?.materialLabel || ''}`.toLowerCase();
      if (text.includes('light') || text.includes('ไฟ') || text.includes('neon') || text.includes('led')) {
        lightsCount += Math.max(1, Math.round(Number(item?.quantity ?? item?.qty ?? 1) || 1));
        lightsTotal += Number(resolveItemPrice(item) || 0);
      }
    }
  }

  return {
    foamSqm: Number.isFinite(foamSqm) && foamSqm > 0 ? foamSqm : 0,
    floralCount: Number.isFinite(floralCount) && floralCount > 0 ? floralCount : 0,
    floralTotal: Number.isFinite(floralTotal) && floralTotal > 0 ? floralTotal : 0,
    lightsCount: Number.isFinite(lightsCount) && lightsCount > 0 ? lightsCount : 0,
    lightsTotal: Number.isFinite(lightsTotal) && lightsTotal > 0 ? lightsTotal : 0
  };
}

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }
}

export default function Studio3DDetailModal({
  isOpen,
  scene,
  allProjects = [],
  rolePermissions,
  studio3dConfig,
  uploadScriptUrl = '',
  showToast,
  onClose,
  onOpenEditor,
  onOpenImageViewer,
  onSceneDuplicated,
  onSceneDeleted,
  onSceneUpdated
}) {
  const [linkedProjectId, setLinkedProjectId] = useState(scene?.project_id || '');
  const [projectInputText, setProjectInputText] = useState('');
  const [isLinkingProject, setIsLinkingProject] = useState(false);
  const [isSyncingChecklist, setIsSyncingChecklist] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showPickProjectHint, setShowPickProjectHint] = useState(false);
  const [copiedLine, setCopiedLine] = useState(false);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [showAllTags, setShowAllTags] = useState(false);

  const projectOptions = useMemo(
    () =>
      allProjects
        .filter((p) => p?.id)
        .map((p) => ({
          id: String(p.id),
          value: String(p.id),
          label: p.name ? String(p.name) : String(p.id),
          badge: String(p.id),
          sublabel: [
            p.artist ? `ศิลปิน: ${p.artist}` : '',
            p.customer ? `ลูกค้า: ${p.customer}` : ''
          ]
            .filter(Boolean)
            .join(' • '),
          keywords: `${p.id} ${p.name || ''} ${p.artist || ''} ${p.customer || ''}`,
          raw: p
        })),
    [allProjects]
  );

  useEffect(() => {
    setLinkedProjectId(scene?.project_id || '');
    setShowPickProjectHint(false);
    setShowDeleteConfirm(false);
    setCopiedLine(false);
    setThumbBroken(false);
    setShowAllTags(false);
  }, [scene?.id, scene?.project_id, scene?.thumbnail_drive_id, isOpen]);

  useEffect(() => {
    const cleanProjectId = scene?.project_id ? String(scene.project_id).trim() : '';
    if (!cleanProjectId) {
      setProjectInputText('');
      return;
    }
    const matched = allProjects.find((p) => p && String(p.id) === cleanProjectId);
    setProjectInputText(String(matched?.name || cleanProjectId).trim());
  }, [scene?.id, scene?.project_id, allProjects, isOpen]);

  const summary = useMemo(
    () => (scene?.summary_json && typeof scene.summary_json === 'object' ? scene.summary_json : {}),
    [scene]
  );

  const items = useMemo(
    () => (Array.isArray(summary.items) ? summary.items.filter((it) => it && typeof it === 'object') : []),
    [summary]
  );

  const totals = summary.totals || {};
  const productionTotal = Math.round(Number(totals.productionTotal) || 0);
  const banknoteTotal = Math.round(Number(totals.banknoteTotal) || 0);
  const totalBanknoteCount = Math.round(Number(totals.totalBanknoteCount) || 0);
  const banknoteBreakdown = useMemo(() => extractBanknoteBreakdown(totals), [totals]);
  const subtotals = useMemo(() => deriveProductionSubtotals(summary), [summary]);

  const tags = useMemo(() => {
    const raw = Array.isArray(summary.tags)
      ? summary.tags
      : Array.isArray(scene?.tags)
        ? scene.tags
        : [];
    return raw.map((t) => String(t || '').trim()).filter(Boolean);
  }, [summary, scene]);

  const overallDim = summary.overallDimCm || null;
  const hasOverallDim = Boolean(
    overallDim && (Number(overallDim.w) > 0 || Number(overallDim.h) > 0 || Number(overallDim.d) > 0)
  );

  const thumbUrl = useMemo(() => resolveThumbUrl(scene?.thumbnail_drive_id), [scene?.thumbnail_drive_id]);

  const linkedProject = useMemo(() => {
    if (!linkedProjectId) return null;
    return (
      allProjects.find((p) => p && String(p.id) === String(linkedProjectId)) || null
    );
  }, [allProjects, linkedProjectId]);

  const canDelete = Boolean(rolePermissions?.canDeleteProject || rolePermissions?.isAdmin);
  const effectiveUploadScriptUrl = uploadScriptUrl || studio3dConfig?.uploadScriptUrl || '';

  if (!scene) return null;

  const sceneCode = String(scene.scene_code || '').trim();
  const sceneTitle = String(scene.title || 'แบบจำลอง 3 มิติ').trim();
  const updatedByText = String(scene.updated_by || scene.created_by || '').trim();
  const updatedAtText = formatDate(scene.updated_at || scene.created_at);

  const currentSceneSnapshot = {
    ...scene,
    project_id: linkedProjectId || null
  };

  const commitProjectLink = async (nextProjectId, nextProjectName = '') => {
    const cleanNextId = nextProjectId ? String(nextProjectId).trim() : null;
    const prevProjectId = linkedProjectId;
    const prevMatched = prevProjectId
      ? allProjects.find((p) => p && String(p.id) === String(prevProjectId))
      : null;
    const prevInputText = prevProjectId ? String(prevMatched?.name || prevProjectId).trim() : '';

    setLinkedProjectId(cleanNextId || '');
    setShowPickProjectHint(false);
    setIsLinkingProject(true);

    try {
      const updated = await updateStudio3DSceneProjectLink(scene.id, cleanNextId);
      onSceneUpdated?.(updated);
      if (cleanNextId) {
        const targetProj = allProjects.find((p) => p && String(p.id) === String(cleanNextId));
        const resolvedName = String(nextProjectName || targetProj?.name || '').trim();
        showToast?.(
          resolvedName
            ? `เชื่อมโยงกับโปรเจกต์ ${resolvedName} แล้ว`
            : 'เชื่อมโยงโปรเจกต์เรียบร้อยแล้ว',
          'success'
        );
      } else {
        showToast?.('ยกเลิกการเชื่อมโยงโปรเจกต์แล้ว', 'info');
      }
    } catch (err) {
      setLinkedProjectId(prevProjectId);
      setProjectInputText(prevInputText);
      showToast?.(err?.message || 'ไม่สามารถเปลี่ยนโปรเจกต์ที่เชื่อมโยงได้', 'error');
    } finally {
      setIsLinkingProject(false);
    }
  };

  const handleCopyLineSummary = async () => {
    try {
      const text = formatStudio3DLineSummary(currentSceneSnapshot);
      await copyTextToClipboard(text);
      setCopiedLine(true);
      showToast?.('คัดลอกสรุปส่ง LINE แล้ว', 'success');
      window.setTimeout(() => setCopiedLine(false), 1800);
    } catch {
      showToast?.('ไม่สามารถคัดลอกข้อความได้ กรุณาลองใหม่อีกครั้ง', 'error');
    }
  };

  const handleSyncToChecklist = async () => {
    if (!linkedProjectId) {
      setShowPickProjectHint(true);
      showToast?.('กรุณาเลือกโปรเจกต์ด้านบนก่อนส่งเข้าเช็กลิสต์', 'warning');
      return;
    }

    setIsSyncingChecklist(true);
    try {
      const { stats } = await syncStudio3DSceneToProjectChecklist({
        scene: currentSceneSnapshot,
        projectId: linkedProjectId,
        projectName: linkedProject?.name || ''
      });

      const detailParts = [];
      if (stats?.addedCount > 0) detailParts.push(`เพิ่ม ${stats.addedCount}`);
      if (stats?.updatedCount > 0) detailParts.push(`อัปเดต ${stats.updatedCount}`);
      if (stats?.preservedCheckedCount > 0) {
        detailParts.push(`คงสถานะติ๊กเดิม ${stats.preservedCheckedCount}`);
      }
      const suffix = detailParts.length > 0 ? ` (${detailParts.join(', ')} รายการ)` : '';
      showToast?.(`ส่งข้อมูลเข้าเช็กลิสต์เรียบร้อยแล้ว${suffix}`, 'success');
    } catch (err) {
      showToast?.(err?.message || 'ไม่สามารถอัปเดตเช็กลิสต์ได้ กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      setIsSyncingChecklist(false);
    }
  };

  const handleDuplicate = async () => {
    if (isDuplicating) return;
    setIsDuplicating(true);
    try {
      const duplicated = await duplicateStudio3DScene(scene.id, {
        userLabel: updatedByText
      });
      showToast?.(
        duplicated?.scene_code
          ? `คัดลอกงานเป็น #${duplicated.scene_code} เรียบร้อยแล้ว`
          : 'คัดลอกแบบงาน 3D เรียบร้อยแล้ว',
        'success'
      );
      onSceneDuplicated?.(duplicated);
    } catch (err) {
      showToast?.(err?.message || 'ไม่สามารถคัดลอกงานได้ กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      setIsDuplicating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteStudio3DSceneSafe(scene.id, {
        uploadScriptUrl: effectiveUploadScriptUrl
      });
      setShowDeleteConfirm(false);
      showToast?.('ลบแบบงาน 3D เรียบร้อยแล้ว', 'success');
      onSceneDeleted?.(scene.id);
      onClose?.();
    } catch (err) {
      showToast?.(err?.message || 'ไม่สามารถลบแบบงาน 3D ได้ กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const footer = (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <button
        type="button"
        onClick={() => onOpenEditor?.(currentSceneSnapshot)}
        className="w-full sm:w-auto sm:order-3 h-11 px-4 sm:px-5 rounded-xl bg-[var(--theme-main,#6366f1)] hover:bg-[var(--theme-hover,#4f46e5)] text-[var(--theme-on-main,#ffffff)] text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors active:scale-[0.98] cursor-pointer"
      >
        <ExternalLink aria-hidden="true" className="w-4 h-4 shrink-0" />
        <span>เปิดแก้ไขใน Studio 3D</span>
      </button>

      <div className="flex items-center gap-2 sm:contents">
        <div className="flex items-center gap-2 flex-1 sm:flex-none sm:order-1">
          {canDelete && (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              disabled={isDeleting || isDuplicating}
              className="h-10 sm:h-11 px-3 sm:px-3.5 shrink-0 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              <Trash2 aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>ลบ</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDuplicate}
            disabled={isDuplicating || isDeleting}
            className="flex-1 sm:flex-none h-10 sm:h-11 px-3 sm:px-3.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50/70 hover:text-indigo-700 hover:border-indigo-200 text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            {isDuplicating ? (
              <Loader2 aria-hidden="true" className="w-4 h-4 shrink-0 animate-spin" />
            ) : (
              <Copy aria-hidden="true" className="w-4 h-4 shrink-0" />
            )}
            <span>คัดลอกงาน</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="sm:order-2 sm:ml-auto h-10 sm:h-11 px-4 shrink-0 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center transition-colors active:scale-[0.98] cursor-pointer"
        >
          ปิด
        </button>
      </div>
    </div>
  );

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        size="max-w-3xl"
        zIndex={110}
        title={
          <span className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
            {sceneCode && (
              <span className="self-start sm:self-auto shrink-0 inline-flex items-center px-2 py-0.5 rounded-lg bg-violet-100 text-violet-700 font-mono text-xs sm:text-sm font-extrabold">
                #{sceneCode}
              </span>
            )}
            <span className="line-clamp-2 sm:truncate">{sceneTitle}</span>
          </span>
        }
        subtitle={
          updatedAtText
            ? `อัปเดตล่าสุด ${updatedAtText}${updatedByText ? ` โดย ${updatedByText}` : ''}`
            : updatedByText
              ? `ผู้จัดทำ: ${updatedByText}`
              : 'สรุปรายละเอียดแบบจำลอง 3 มิติ'
        }
        footer={footer}
      >
        <div className="space-y-4 sm:space-y-5">
          {/* 1. Top Summary Banner */}
          <div className="rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3 sm:p-4 flex flex-col sm:flex-row gap-3 sm:gap-4">
            {/* Auto-Thumbnail */}
            <div className="shrink-0">
              {thumbUrl && !thumbBroken ? (
                <button
                  type="button"
                  onClick={() => onOpenImageViewer?.(thumbUrl)}
                  className="group relative w-full sm:w-64 aspect-video shrink-0 rounded-2xl overflow-hidden border border-slate-200 bg-[#131015] block cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500"
                  aria-label="ขยายภาพตัวอย่างแบบ 3D"
                >
                  <img
                    src={thumbUrl}
                    alt={sceneTitle}
                    referrerPolicy="no-referrer"
                    onError={() => setThumbBroken(true)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <span className="absolute bottom-2 right-2 w-8 h-8 rounded-lg bg-slate-900/65 text-white flex items-center justify-center opacity-90 group-hover:opacity-100 transition-opacity">
                    <Maximize2 aria-hidden="true" className="w-4 h-4" />
                  </span>
                </button>
              ) : (
                <div className="w-full sm:w-64 aspect-video shrink-0 rounded-2xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center gap-1.5 text-slate-400">
                  <Studio3DIcon aria-hidden="true" className="w-8 h-8 text-violet-400" />
                  <span className="text-xs font-semibold text-slate-500">ยังไม่มีภาพตัวอย่าง</span>
                </div>
              )}
            </div>

            {/* Metadata + Project Link Selector */}
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
                {hasOverallDim && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold tabular-nums">
                    <Ruler aria-hidden="true" className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                    <span>
                      กว้าง {Math.round(Number(overallDim.w) || 0)} × สูง {Math.round(Number(overallDim.h) || 0)} × ลึก {Math.round(Number(overallDim.d) || 0)} ซม.
                    </span>
                  </span>
                )}

                {updatedByText && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold">
                    <User aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{updatedByText}</span>
                  </span>
                )}

                {updatedAtText && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold tabular-nums">
                    <Clock aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{updatedAtText}</span>
                  </span>
                )}
              </div>

              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((tag, idx) => (
                    <span
                      key={tag}
                      className={`${idx >= 4 && !showAllTags ? 'hidden sm:inline-flex' : 'inline-flex'} items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200/80 text-[11px] sm:text-xs font-bold`}
                    >
                      <Tag aria-hidden="true" className="w-3 h-3 shrink-0" />
                      {tag}
                    </span>
                  ))}
                  {tags.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllTags((v) => !v)}
                      aria-expanded={showAllTags}
                      className="sm:hidden inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      {showAllTags ? 'ย่อแท็ก' : `+${tags.length - 4} แท็ก`}
                    </button>
                  )}
                </div>
              )}

              {/* Linked Project Selector */}
              <div className="space-y-1.5 pt-0.5">
                <label
                  htmlFor="studio3d-detail-project-link"
                  className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700"
                >
                  <FolderKanban aria-hidden="true" className="w-3.5 h-3.5 text-violet-600" />
                  <span>โปรเจกต์ที่เชื่อมโยง</span>
                  {isLinkingProject && (
                    <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin text-violet-600" />
                  )}
                  {linkedProjectId && (
                    <span className="ml-auto px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-bold font-mono">
                      {linkedProjectId}
                    </span>
                  )}
                </label>

                <DbCombobox
                  id="studio3d-detail-project-link"
                  dbTable="projects"
                  options={projectOptions}
                  value={projectInputText}
                  leftIcon={FolderKanban}
                  disabled={isLinkingProject}
                  placeholder="ค้นหารหัสงาน หรือชื่อโปรเจกต์เพื่อเชื่อมโยง..."
                  emptyText="ไม่พบโปรเจกต์ที่ค้นหา"
                  inputClassName={`w-full h-10 px-3 rounded-xl bg-white border text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 transition-colors disabled:opacity-60 ${
                    showPickProjectHint
                      ? 'border-amber-400 ring-2 ring-amber-200/70'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                  onChange={(val) => setProjectInputText(val)}
                  onSelectOption={(opt) => {
                    if (!opt) {
                      setProjectInputText('');
                      if (linkedProjectId) {
                        commitProjectLink('', '');
                      }
                      return;
                    }
                    const nextId = String(opt.raw?.id || opt.value || '').trim();
                    const nextName = String(opt.raw?.name || opt.label || '').trim();
                    setProjectInputText(nextName || nextId);
                    if (nextId !== linkedProjectId) {
                      commitProjectLink(nextId, nextName);
                    }
                  }}
                />

                {showPickProjectHint && !linkedProjectId && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>กรุณาเลือกโปรเจกต์ด้านบนก่อนส่งรายการเข้าเช็กลิสต์</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 2. Separated Financial Summary Cards (NEVER mix banknote cash with production cost) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
            {/* Card 1: Banknote Cash Value */}
            <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/65 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <Banknote aria-hidden="true" className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-indigo-900 truncate">
                      ยอดเงินธนบัตรในเค้กเงิน
                    </p>
                    <p className="text-[11px] font-medium text-indigo-600/90">
                      แยกจากค่าจัดทำชิ้นงาน
                    </p>
                  </div>
                </div>
                {totalBanknoteCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-extrabold tabular-nums shrink-0">
                    รวม {totalBanknoteCount.toLocaleString('en-US')} ใบ
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-indigo-950 tabular-nums">
                  {formatThb(banknoteTotal)}
                </span>
                <span className="text-xs font-bold text-indigo-700">บาท</span>
              </div>

              {banknoteBreakdown.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-indigo-200/60">
                  {banknoteBreakdown.map(({ denom, count }) => (
                    <span
                      key={denom}
                      className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white border border-indigo-200/80 text-[11px] font-bold text-indigo-800 tabular-nums"
                    >
                      แบงค์ {formatThb(denom)} × {count.toLocaleString('en-US')} ใบ
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-indigo-700/70 pt-1 border-t border-indigo-200/50">
                  ไม่มีรายการธนบัตรในแบบงานนี้
                </p>
              )}
            </div>

            {/* Card 2: Production / Craft Cost Estimate */}
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/65 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <Hammer aria-hidden="true" className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-emerald-900 truncate">
                      ยอดประเมินค่าชิ้นงาน / จัดทำ
                    </p>
                    <p className="text-[11px] font-medium text-emerald-700/85">
                      ไม่รวมยอดเงินสดธนบัตร
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold tabular-nums shrink-0">
                  {items.length} รายการ
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-emerald-950 tabular-nums">
                  {formatThb(productionTotal)}
                </span>
                <span className="text-xs font-bold text-emerald-700">บาท</span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-emerald-200/60">
                {subtotals.foamSqm > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white border border-emerald-200/80 text-[11px] font-bold text-emerald-800 tabular-nums">
                    โฟม {formatDecimal(subtotals.foamSqm, 2)} ตร.ม.
                  </span>
                )}
                {(subtotals.floralCount > 0 || subtotals.floralTotal > 0) && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white border border-emerald-200/80 text-[11px] font-bold text-emerald-800 tabular-nums">
                    ดอกไม้{' '}
                    {subtotals.floralTotal > 0
                      ? `${formatThb(subtotals.floralTotal)} บ.`
                      : `${subtotals.floralCount} จุด`}
                  </span>
                )}
                {(subtotals.lightsCount > 0 || subtotals.lightsTotal > 0) && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white border border-emerald-200/80 text-[11px] font-bold text-emerald-800 tabular-nums">
                    ไฟประดับ{' '}
                    {subtotals.lightsTotal > 0
                      ? `${formatThb(subtotals.lightsTotal)} บ.`
                      : `${subtotals.lightsCount} จุด`}
                  </span>
                )}
                {subtotals.foamSqm <= 0 &&
                  subtotals.floralCount <= 0 &&
                  subtotals.floralTotal <= 0 &&
                  subtotals.lightsCount <= 0 &&
                  subtotals.lightsTotal <= 0 && (
                    <span className="text-[11px] text-emerald-800/75">
                      ประเมินเบื้องต้นจากองค์ประกอบในแบบ 3D
                    </span>
                  )}
              </div>
            </div>
          </div>

          {/* 3. Quick Action Strip */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 p-2.5 sm:p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
            <button
              type="button"
              onClick={handleCopyLineSummary}
              className="w-full sm:w-auto h-10 px-2.5 sm:px-4 rounded-xl bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:border-emerald-300 text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors active:scale-[0.98] cursor-pointer"
            >
              {copiedLine ? (
                <Check aria-hidden="true" className="w-4 h-4 shrink-0" />
              ) : (
                <MessageSquare aria-hidden="true" className="w-4 h-4 shrink-0" />
              )}
              <span>{copiedLine ? 'คัดลอกแล้ว' : 'ก๊อปสรุปส่ง LINE'}</span>
            </button>

            <button
              type="button"
              onClick={handleSyncToChecklist}
              disabled={isSyncingChecklist}
              className="w-full sm:w-auto h-10 px-2.5 sm:px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 shadow-xs transition-colors active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            >
              {isSyncingChecklist ? (
                <Loader2 aria-hidden="true" className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <ClipboardList aria-hidden="true" className="w-4 h-4 shrink-0" />
              )}
              <span>ส่ง/อัปเดตเข้าเช็กลิสต์</span>
            </button>
          </div>

          {/* 4. Itemized BOM Table (Desktop) + Stacked Cards (Mobile) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                <Layers aria-hidden="true" className="w-4 h-4 text-violet-600" />
                <span>รายการองค์ประกอบในแบบ ({items.length})</span>
              </h3>
            </div>

            {items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 py-8 px-4 text-center">
                <p className="text-sm font-bold text-slate-600">ยังไม่มีรายการชิ้นงานในแบบจำลองนี้</p>
                <p className="text-xs text-slate-400 mt-1">
                  เปิดแก้ไขใน Studio 3D เพื่อเพิ่มองค์ประกอบและบันทึกข้อมูลสรุป
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block rounded-2xl border border-slate-200/90 overflow-hidden bg-white">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                        <th className="py-2.5 px-3.5">รายการ</th>
                        <th className="py-2.5 px-3">วัสดุ</th>
                        <th className="py-2.5 px-3">ขนาด / รอบวง</th>
                        <th className="py-2.5 px-3 text-right">จำนวน / พื้นที่</th>
                        <th className="py-2.5 px-3.5 text-right">ประเมินราคา</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {items.map((item, idx) => {
                        const key = item.id || item.objectId || item.key || idx;
                        const material = String(item.materialLabel || item.material || '-').trim() || '-';
                        const sizeText = formatItemSize(item);
                        const qtyArea = formatItemQtyOrArea(item);
                        const estPrice = resolveItemPrice(item);

                        return (
                          <tr key={key} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-2.5 px-3.5 font-bold text-slate-800">
                              <div>{item.name || item.label || 'ชิ้นงาน 3D'}</div>
                              {Array.isArray(item.tierBreakdown) && item.tierBreakdown.length > 0 && (
                                <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                                  {item.tierBreakdown
                                    .map((t) => `ชั้น ${t.tierNumber ?? ''}: Ø${t.diameterCm ?? 0}×${t.heightCm ?? 0} ซม.`)
                                    .join(' • ')}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 font-medium">{material}</td>
                            <td className="py-2.5 px-3 text-slate-600 tabular-nums">{sizeText}</td>
                            <td className="py-2.5 px-3 text-right text-slate-700 font-semibold tabular-nums">
                              {qtyArea}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                              {estPrice !== null ? `${formatThb(estPrice)} บ.` : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden space-y-2.5">
                  {items.map((item, idx) => {
                    const key = item.id || item.objectId || item.key || idx;
                    const material = String(item.materialLabel || item.material || '').trim();
                    const sizeText = formatItemSize(item);
                    const qtyArea = formatItemQtyOrArea(item);
                    const estPrice = resolveItemPrice(item);

                    return (
                      <div
                        key={key}
                        className="rounded-xl border border-slate-200/90 bg-white p-3 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-slate-900 leading-snug">
                              {item.name || item.label || 'ชิ้นงาน 3D'}
                            </p>
                            {material && (
                              <p className="text-xs font-semibold text-slate-500 mt-0.5">{material}</p>
                            )}
                          </div>
                          {estPrice !== null && (
                            <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-lg tabular-nums shrink-0">
                              {formatThb(estPrice)} บ.
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 border-t border-slate-100 tabular-nums">
                          <span>{sizeText}</span>
                          <span className="font-bold text-slate-700">{qtyArea}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </ModalShell>

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        type="danger"
        title="ยืนยันการลบแบบงาน 3D"
        message={`ต้องการลบแบบงาน "${sceneTitle}"${sceneCode ? ` (#${sceneCode})` : ''} ใช่หรือไม่? หากลบแล้วจะไม่สามารถกู้คืนได้`}
        confirmText="ลบแบบงาน"
        cancelText="ยกเลิก"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!isDeleting) setShowDeleteConfirm(false);
        }}
      />
    </>
  );
}
