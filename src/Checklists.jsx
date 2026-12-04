import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FolderKanban,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  User,
  Wrench
} from 'lucide-react';
import HeaderFilterPortal from './components/common/HeaderFilterPortal';
import ConfirmDialog from './components/common/ConfirmDialog';
import ProjectChecklistModal from './components/modals/ProjectChecklistModal';
import { processImageUrl, formatDate } from './utils/formatters';
import {
  loadChecklistDocumentsLocalFirst,
  loadChecklistDocumentsPage,
  deleteChecklistDocumentSync,
  subscribeChecklistRealtime
} from './services/checklistService';

const PAGE_SIZE = 20;

const ChecklistDocumentCard = React.memo(function ChecklistDocumentCard({
  doc,
  fallbackProjectImage,
  onOpen,
  onDelete
}) {
  const totalMain = Number(doc.total_main_items || 0);
  const missingMain = Number(doc.missing_main_items || 0);
  const progressPct = Number(doc.progress_pct || 0);
  const unreturnedTools = Number(doc.unreturned_tools_count || 0);
  const isComplete = totalMain > 0 && progressPct === 100;
  const rawCoverUrl =
    doc.metadata?.cover_image_url ||
    doc.primary_image_url ||
    fallbackProjectImage ||
    '';
  const coverThumb = rawCoverUrl ? processImageUrl(rawCoverUrl) : null;
  const isLinked = Boolean(doc.project_id);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(doc.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(doc.id);
        }
      }}
      className="group bg-white rounded-2xl border border-slate-200/85 hover:border-violet-300/90 hover:shadow-md transition-all p-4 flex flex-col md:flex-row md:items-center gap-4 cursor-pointer"
    >
      {/* Left + Middle: Cover Thumbnail & Title/Metadata */}
      <div className="flex items-start gap-3.5 min-w-0 flex-1">
        {coverThumb ? (
          <div className="w-14 h-14 rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100 shrink-0">
            <img
              src={coverThumb}
              alt={doc.title || ''}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </div>
        ) : (
          <div
            className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${
              isLinked
                ? 'bg-violet-50/80 border-violet-200/70 text-violet-600'
                : 'bg-slate-50 border-slate-200/80 text-slate-500'
            }`}
          >
            <ClipboardCheck className="w-6 h-6" />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {isLinked ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200/80 text-[11px] font-extrabold">
                <FolderKanban className="w-3 h-3" />
                {doc.project_id}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/80 text-[11px] font-bold">
                ลิสต์ทั่วไป
              </span>
            )}

            {doc.doc_number && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100/90 text-slate-600 border border-slate-200/80 text-[11px] font-mono font-bold">
                {doc.doc_number}
              </span>
            )}

            {unreturnedTools > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/90 text-[11px] font-bold tabular-nums">
                <Wrench className="w-3 h-3 shrink-0" />
                รอคืนเครื่องมือ {unreturnedTools} ชิ้น
              </span>
            )}
          </div>

          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 group-hover:text-violet-700 transition-colors truncate">
            {doc.title || doc.project_name || 'ลิสรายการเช็กลิสต์'}
          </h3>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            {isLinked ? (
              <>
                {doc.delivery_date_display && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{doc.delivery_date_display}</span>
                  </span>
                )}
                {doc.artist_name && (
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate max-w-[160px]">{doc.artist_name}</span>
                  </span>
                )}
                {doc.location_name && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate max-w-[200px]">{doc.location_name}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>อัปเดตล่าสุด {formatDate(doc.updated_at || doc.created_at) || '-'}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right: Progress Bar + Delete Button */}
      <div className="flex items-center justify-between md:justify-end gap-3.5 pt-2.5 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
        <div className="w-[164px] sm:w-[184px] shrink-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span
              className={`font-extrabold tabular-nums ${
                isComplete ? 'text-emerald-700' : 'text-slate-800'
              }`}
            >
              สำเร็จ {progressPct}%
            </span>
            {isComplete ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                <CheckCircle2 className="w-3.5 h-3.5" />
                ครบ 100%
              </span>
            ) : totalMain === 0 ? (
              <span className="text-[11px] font-medium text-slate-400">
                ยังไม่มีรายการ
              </span>
            ) : (
              <span className="text-[11px] font-bold text-amber-700 tabular-nums">
                ขาดอีก {missingMain} รายการ
              </span>
            )}
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isComplete ? 'bg-emerald-500' : 'theme-logo-bg'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(doc);
            }}
            className="min-w-11 min-h-11 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
            title="ลบลิสรายการนี้"
            aria-label="ลบลิสรายการนี้"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
});

function ChecklistCardSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 p-4 flex flex-col md:flex-row md:items-center gap-4">
      {/* Left + Middle: Cover placeholder & title/metadata bars */}
      <div className="flex items-start gap-3.5 min-w-0 flex-1">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="h-5 w-20 rounded-full bg-slate-100" />
            <div className="h-5 w-28 rounded-full bg-slate-100" />
          </div>
          <div className="h-5 w-3/4 max-w-[260px] rounded-md bg-slate-100" />
          <div className="flex flex-wrap items-center gap-3">
            <div className="h-3.5 w-24 rounded bg-slate-100" />
            <div className="h-3.5 w-28 rounded bg-slate-100" />
          </div>
        </div>
      </div>

      {/* Right: Progress bar + action button placeholders */}
      <div className="flex items-center justify-between md:justify-end gap-3.5 pt-2.5 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
        <div className="w-[164px] sm:w-[184px] shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="h-3.5 w-16 rounded bg-slate-100" />
            <div className="h-3.5 w-20 rounded bg-slate-100" />
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100" />
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-slate-100" />
        </div>
      </div>
    </div>
  );
}

export default function Checklists({
  activities = [],
  allProjects = [],
  userProfile = null,
  checklistDriveFolderId = '',
  driveUploadUrl = '',
  isActive = false,
  showToast,
  shopInfo = {}
}) {
  const [documents, setDocuments] = useState([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'in_progress' | 'done' | 'unreturned_tools'
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Modal state
  const [modalState, setModalState] = useState({
    isOpen: false,
    documentId: null,
    initialMode: 'view'
  });

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const mountedRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const documentsRef = useRef(documents);
  const loadMoreSentinelRef = useRef(null);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const createdDocInModalRef = useRef(false);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset visible slice when search or filter tab changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchQuery, activeFilter]);

  // Load checklists (0ms cache first, then authoritative sync) — stable ref, zero spurious re-fetches
  const refreshDocuments = useCallback(async ({ silent = false } = {}) => {
    try {
      await loadChecklistDocumentsLocalFirst(
        (rows) => {
          if (!mountedRef.current) return;
          const nextRows = Array.isArray(rows) ? rows : [];
          setDocuments((prev) => {
            if (
              prev.length === nextRows.length &&
              prev.every((d, i) => {
                const n = nextRows[i];
                return (
                  n &&
                  d.id === n.id &&
                  d.version === n.version &&
                  d.progress_pct === n.progress_pct &&
                  d.total_main_items === n.total_main_items &&
                  d.missing_main_items === n.missing_main_items &&
                  d.unreturned_tools_count === n.unreturned_tools_count &&
                  d.title === n.title &&
                  d.doc_number === n.doc_number &&
                  (d.primary_image_url || '') === (n.primary_image_url || '') &&
                  (d.metadata?.cover_image_url || '') === (n.metadata?.cover_image_url || '')
                );
              })
            ) {
              return prev;
            }
            return nextRows;
          });
          if (nextRows.length > 0) {
            setIsInitialLoading(false);
          }
        },
        {
          onMeta: (meta) => {
            if (!mountedRef.current) return;
            setHasMore(Boolean(meta?.has_more));
          }
        }
      );
    } catch (err) {
      if (!mountedRef.current) return;
      setIsInitialLoading(false);
      if (!silent) {
        showToastRef.current?.(err?.message || 'ไม่สามารถโหลดรายการเช็กลิสต์ได้', 'error');
      }
    } finally {
      if (mountedRef.current) {
        setIsInitialLoading(false);
      }
    }
  }, []);

  // Load next page from server when user scrolls past currently loaded documents
  const loadMoreFromServer = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const page = await loadChecklistDocumentsPage({
        limit: PAGE_SIZE,
        offset: documentsRef.current.length
      });
      if (!mountedRef.current) return;

      const incoming = Array.isArray(page?.documents) ? page.documents : [];
      if (incoming.length > 0) {
        setDocuments((prev) => {
          const byId = new Map(prev.map((doc) => [doc.id, doc]));
          for (const row of incoming) {
            if (row?.id) byId.set(row.id, row);
          }
          return Array.from(byId.values());
        });
        setVisibleCount((prev) => prev + PAGE_SIZE);
      }
      setHasMore(Boolean(page?.has_more));
    } catch (err) {
      if (mountedRef.current) {
        showToast?.(
          err?.message || 'ไม่สามารถโหลดรายการเช็กลิสต์เพิ่มเติมได้',
          'error'
        );
      }
    } finally {
      loadingMoreRef.current = false;
      if (mountedRef.current) {
        setIsLoadingMore(false);
      }
    }
  }, [hasMore, showToast]);

  useEffect(() => {
    refreshDocuments({ silent: true });
  }, [refreshDocuments]);

  // Refresh silently whenever page becomes active again
  useEffect(() => {
    if (isActive) {
      refreshDocuments({ silent: true });
    }
  }, [isActive, refreshDocuments]);

  const modalOpenRef = useRef(false);
  modalOpenRef.current = modalState.isOpen;

  // Live Realtime updates across tabs, devices, and Inventory tool returns
  useEffect(() => {
    let timer = null;
    const unsubscribe = subscribeChecklistRealtime((evt) => {
      // Do not shuffle/re-sort the background list behind an open modal on every tick
      if (modalOpenRef.current) return;
      if (evt?.action === 'toggle_optimistic') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (modalOpenRef.current) return;
        refreshDocuments({ silent: true });
      }, 250);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [refreshDocuments]);

  // Listen for global AppBar "+ เพิ่มลิสรายการ" button event
  useEffect(() => {
    const handleTriggerCreate = () => {
      setModalState({
        isOpen: true,
        documentId: null,
        initialMode: 'edit'
      });
    };
    window.addEventListener('trigger-create-checklist', handleTriggerCreate);
    return () => window.removeEventListener('trigger-create-checklist', handleTriggerCreate);
  }, []);

  // Map project_id -> first project image for instant preview fallback
  const projectFirstImageMap = useMemo(() => {
    const map = new Map();
    const list = [
      ...(Array.isArray(allProjects) ? allProjects : []),
      ...(Array.isArray(activities) ? activities : [])
    ];
    for (const proj of list) {
      if (!proj?.id || map.has(proj.id)) continue;
      const firstImg =
        (Array.isArray(proj.images) && proj.images.find((u) => typeof u === 'string' && u.trim())) ||
        proj.primary_image_url ||
        proj.image ||
        '';
      if (firstImg) map.set(proj.id, firstImg);
    }
    return map;
  }, [allProjects, activities]);

  // Open existing checklist in View & Live-Tick Mode (stable ref so React.memo cards never re-render on modal open/close)
  const openChecklistModal = useCallback((docId) => {
    setModalState({
      isOpen: true,
      documentId: docId,
      initialMode: 'view'
    });
  }, []);

  const handleRequestDelete = useCallback((doc) => {
    setDeleteTarget(doc);
  }, []);

  // Open new checklist in Create Mode
  const openCreateModal = () => {
    setModalState({
      isOpen: true,
      documentId: null,
      initialMode: 'edit'
    });
  };

  // Confirm delete checklist
  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id) return;
    setIsDeleting(true);
    try {
      await deleteChecklistDocumentSync(deleteTarget.id);
      setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast?.('ลบลิสรายการเช็กลิสต์เรียบร้อยแล้ว', 'success');
    } catch (err) {
      showToast?.(err?.message || 'ไม่สามารถลบลิสรายการได้ กรุณาลองใหม่', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  // Filter counts
  const counts = useMemo(() => {
    let inProgress = 0;
    let done = 0;
    let unreturnedTools = 0;

    documents.forEach((doc) => {
      const total = Number(doc?.total_main_items || 0);
      const pct = Number(doc?.progress_pct || 0);
      const isDone = total > 0 && pct === 100;
      if (isDone) done += 1;
      else inProgress += 1;
      if (Number(doc?.unreturned_tools_count || 0) > 0) {
        unreturnedTools += 1;
      }
    });

    return {
      all: documents.length,
      inProgress,
      done,
      unreturnedTools
    };
  }, [documents]);

  // Filtered & searched documents
  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return documents.filter((doc) => {
      if (!doc) return false;
      const total = Number(doc.total_main_items || 0);
      const pct = Number(doc.progress_pct || 0);
      const isDone = total > 0 && pct === 100;
      const unreturned = Number(doc.unreturned_tools_count || 0);

      if (activeFilter === 'in_progress' && isDone) return false;
      if (activeFilter === 'done' && !isDone) return false;
      if (activeFilter === 'unreturned_tools' && unreturned <= 0) return false;

      if (!q) return true;
      const haystack = [
        doc.title,
        doc.doc_number,
        doc.project_id,
        doc.project_name,
        doc.artist_name,
        doc.location_name
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [documents, searchQuery, activeFilter]);

  const visibleDocuments = useMemo(
    () => filteredDocuments.slice(0, visibleCount),
    [filteredDocuments, visibleCount]
  );

  const hasMoreLocal = visibleCount < filteredDocuments.length;
  const canLoadMore = hasMoreLocal || hasMore;

  // Infinite scroll observer on bottom sentinel
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !canLoadMore) return undefined;
    if (typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (visibleCount < filteredDocuments.length) {
          setVisibleCount((prev) =>
            Math.min(prev + PAGE_SIZE, filteredDocuments.length)
          );
        } else if (hasMore && !loadingMoreRef.current) {
          loadMoreFromServer();
        }
      },
      { root: null, rootMargin: '240px', threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [canLoadMore, visibleCount, filteredDocuments.length, hasMore, loadMoreFromServer]);

  const filterTabs = [
    { key: 'all', label: 'ทั้งหมด', count: counts.all },
    { key: 'in_progress', label: 'กำลังทำ', count: counts.inProgress },
    { key: 'done', label: 'เสร็จครบ 100%', count: counts.done },
    { key: 'unreturned_tools', label: 'รอคืนเครื่องมือ', count: counts.unreturnedTools, warn: counts.unreturnedTools > 0 }
  ];

  return (
    <div className="min-h-full bg-[#F8FAFC] pb-8 md:pb-10">
      {/* Unified AppBar Search Integration */}
      <HeaderFilterPortal
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        placeholder="ค้นหาชื่อลิสต์, รหัส P-XXXX, ศิลปิน..."
        active={isActive}
      />

      <div className="w-full px-4 sm:px-8 lg:px-10 pt-4 sm:pt-5 space-y-4">
        {/* Clean Top Segmented Filter Bar (No noisy 4-KPI dashboard) */}
        {documents.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {filterTabs.map((tab) => {
              const isSelected = activeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveFilter(tab.key)}
                  className={`h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 shrink-0 border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : tab.warn
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Initial Skeleton Loading State */}
        {isInitialLoading && documents.length === 0 ? (
          <div
            className="space-y-3 animate-pulse"
            aria-busy="true"
            aria-label="กำลังโหลดลิสรายการเช็กลิสต์"
          >
            {[1, 2, 3, 4, 5].map((idx) => (
              <ChecklistCardSkeleton key={idx} />
            ))}
          </div>
        ) : documents.length === 0 ? (
          /* Clean Empty State (Zero checklists saved yet) */
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs px-6 py-14 sm:py-16 text-center max-w-lg mx-auto mt-6">
            <div className="w-16 h-16 rounded-2xl bg-violet-50 text-violet-600 border border-violet-100 flex items-center justify-center mx-auto mb-4">
              <ClipboardList className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              ยังไม่มีลิสรายการเช็กลิสต์
            </h2>
            <p className="text-sm text-slate-500 mt-1.5 max-w-sm mx-auto leading-relaxed">
              สร้างลิสต์เตรียมชิ้นงาน ธนบัตรซัพพอร์ต หรือสแกนยืมเครื่องมือสำหรับออกงานได้ทันที
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="theme-logo-bg mt-6 h-11 px-6 rounded-2xl text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.6]" />
              <span>เพิ่มลิสรายการ</span>
            </button>
          </div>
        ) : filteredDocuments.length === 0 ? (
          /* Filtered Empty State */
          <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-12 text-center space-y-2.5">
            <p className="text-sm font-bold text-slate-700">
              ไม่พบลิสรายการที่ตรงกับเงื่อนไขที่เลือก
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              แสดงลิสรายการทั้งหมด
            </button>
          </div>
        ) : (
          /* Clean Minimalist Vertical List of Memoized Checklist Cards (Zero re-render on modal open/close) */
          <div className="space-y-3">
            {visibleDocuments.map((doc) => (
              <ChecklistDocumentCard
                key={doc.id}
                doc={doc}
                fallbackProjectImage={
                  doc.project_id ? projectFirstImageMap.get(doc.project_id) || '' : ''
                }
                onOpen={openChecklistModal}
                onDelete={handleRequestDelete}
              />
            ))}

            {/* Infinite Scroll Bottom Sentinel */}
            {canLoadMore && (
              <div ref={loadMoreSentinelRef} className="h-1 w-full" aria-hidden="true" />
            )}

            {/* Infinite Scroll Bottom Loading Strip (matching Plans page) */}
            {isLoadingMore && (
              <div className="space-y-3 pt-1">
                <div className="animate-pulse">
                  <ChecklistCardSkeleton />
                </div>
                <div className="flex flex-col items-center justify-center py-6 gap-2.5 opacity-100 transition-opacity duration-300">
                  <div className="p-2.5 bg-white rounded-full shadow-md border border-slate-100">
                    <Loader2 className="w-5 h-5 text-violet-600 animate-spin" />
                  </div>
                  <span className="text-xs text-slate-500 font-bold animate-pulse">
                    กำลังโหลดข้อมูลเพิ่มเติม...
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Checklist Detail / Create / Edit Modal */}
      <ProjectChecklistModal
        isOpen={modalState.isOpen}
        onClose={() => {
          const shouldRefresh = createdDocInModalRef.current;
          createdDocInModalRef.current = false;
          setModalState((prev) => ({
            ...prev,
            isOpen: false
          }));
          if (shouldRefresh) {
            refreshDocuments({ silent: true });
          }
        }}
        documentId={modalState.documentId}
        initialMode={modalState.initialMode}
        allProjects={allProjects}
        activities={activities}
        userProfile={userProfile}
        checklistDriveFolderId={checklistDriveFolderId}
        driveUploadUrl={driveUploadUrl}
        showToast={showToast}
        shopInfo={shopInfo}
        onSaved={(res) => {
          const updatedDoc = res?.document;
          if (updatedDoc?.id) {
            setDocuments((prev) => {
              const idx = prev.findIndex((d) => d.id === updatedDoc.id);
              if (idx === -1) {
                createdDocInModalRef.current = true;
                return [updatedDoc, ...prev];
              }
              // Update in-place without shuffling card order or wiping joined project metadata/thumbnail
              const existing = prev[idx];
              const next = [...prev];
              next[idx] = {
                ...existing,
                ...updatedDoc,
                primary_image_url: updatedDoc.primary_image_url || existing.primary_image_url || null,
                project_name: updatedDoc.project_name || existing.project_name || '',
                artist_name: updatedDoc.artist_name || existing.artist_name || '',
                delivery_date_display:
                  updatedDoc.delivery_date_display || existing.delivery_date_display || '',
                location_name: updatedDoc.location_name || existing.location_name || '',
                metadata: {
                  ...(existing.metadata || {}),
                  ...(updatedDoc.metadata || {})
                }
              };
              return next;
            });
          } else {
            createdDocInModalRef.current = true;
          }
        }}
      />

      {/* Custom ConfirmDialog for Checklist Deletion (Zero window.confirm) */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="ยืนยันการลบลิสรายการ?"
        message={
          deleteTarget
            ? `ต้องการลบลิสรายการ "${deleteTarget.title || deleteTarget.doc_number}" ออกจากระบบหรือไม่? การลบนี้ไม่สามารถย้อนกลับได้`
            : ''
        }
        confirmText="ลบลิสรายการ"
        cancelText="ยกเลิก"
        type="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => !isDeleting && setDeleteTarget(null)}
      />
    </div>
  );
}
