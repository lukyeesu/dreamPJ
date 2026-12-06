import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Banknote,
  Clock,
  Copy,
  FolderKanban,
  Hammer,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Ruler,
  Table2,
  Tag,
  User,
  X
} from 'lucide-react';
import HeaderFilterPortal from './components/common/HeaderFilterPortal';
import DbCombobox, { compareProjectsNewestFirst } from './components/common/DbCombobox';
import StatusDropdown from './components/common/StatusDropdown';
import Studio3DIcon from './components/common/Studio3DIcon';
import CreateStudio3DModal from './components/modals/CreateStudio3DModal';
import Studio3DDetailModal from './components/modals/Studio3DDetailModal';
import db from './services/db';
import { formatDate, processImageUrl } from './utils/formatters';
import {
  buildStudio3DEditorUrl,
  duplicateStudio3DScene,
  listStudio3DScenes
} from './services/studio3dService';

const UNLINKED_FILTER_VALUE = '__unlinked__';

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

function extractSceneTags(scene) {
  const raw = Array.isArray(scene?.summary_json?.tags)
    ? scene.summary_json.tags
    : Array.isArray(scene?.tags)
      ? scene.tags
      : [];
  return raw.map((t) => String(t || '').trim()).filter(Boolean);
}

function formatOverallDim(scene) {
  const dim = scene?.summary_json?.overallDimCm;
  if (!dim) return '-';
  const w = Math.round(Number(dim.w) || 0);
  const h = Math.round(Number(dim.h) || 0);
  const d = Math.round(Number(dim.d) || 0);
  if (w <= 0 && h <= 0 && d <= 0) return '-';
  return `${w}×${h}×${d} ซม.`;
}

function SceneThumb({ url, alt, sizeClass = 'w-24 aspect-video', variant = 'square', onZoom }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [url]);

  if (!url || broken) {
    if (variant === 'card') {
      return (
        <div className="w-full h-full bg-slate-50 flex flex-col items-center justify-center gap-1.5 text-slate-400">
          <Studio3DIcon aria-hidden="true" className="w-9 h-9" />
          <span className="text-[11px] font-semibold text-slate-400">
            แบบจำลอง 3 มิติ
          </span>
        </div>
      );
    }
    return (
      <div
        className={`${sizeClass} rounded-xl border border-slate-200/80 bg-violet-50/70 text-violet-500 flex items-center justify-center shrink-0`}
      >
        <Studio3DIcon aria-hidden="true" className="w-6 h-6" />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onZoom?.(url);
      }}
      aria-label={`ขยายภาพตัวอย่าง ${alt || 'แบบ 3D'}`}
      className={
        variant === 'card'
          ? 'w-full h-full block cursor-pointer group/thumb focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-violet-500'
          : `${sizeClass} rounded-xl overflow-hidden border border-slate-200/85 bg-[#131015] shrink-0 block cursor-pointer group/thumb focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500`
      }
    >
      <img
        src={url}
        alt={alt || ''}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform duration-300"
      />
    </button>
  );
}

export default function Studio3DHub({
  allProjects = [],
  userProfile,
  rolePermissions,
  studio3dConfig = {},
  uploadScriptUrl = '',
  isActive = true,
  showToast,
  onOpenProjectModal,
  onOpenImageViewer,
  initialProjectFilter = null,
  onClearInitialProjectFilter
}) {
  const [scenes, setScenes] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState(initialProjectFilter || '');
  const [tagFilter, setTagFilter] = useState('');
  const [viewMode, setViewMode] = useState('gallery'); // 'gallery' | 'table'
  const [headerActionSlot, setHeaderActionSlot] = useState(null);

  const [selectedScene, setSelectedScene] = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState(null);
  const [localCachedProjects, setLocalCachedProjects] = useState([]);
  const [pickedProjectsById, setPickedProjectsById] = useState({});
  const [projectFilterText, setProjectFilterText] = useState('');

  const wasActiveRef = useRef(false);
  const hasLoadedOnceRef = useRef(false);
  const lastSyncedProjectFilterRef = useRef({ filter: undefined, resolvedName: false });

  useEffect(() => {
    if (!isActive) {
      setHeaderActionSlot(null);
      return undefined;
    }
    const attach = () => {
      const el = document.getElementById('studio3d-header-action-slot');
      setHeaderActionSlot(el || null);
      return Boolean(el);
    };
    if (attach()) return undefined;
    const rafId = window.requestAnimationFrame(attach);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive]);

  useEffect(() => {
    if (!isActive) return undefined;
    let cancelled = false;
    db?.projects
      ?.toArray?.()
      .then((rows) => {
        if (!cancelled && Array.isArray(rows) && rows.length > 0) {
          setLocalCachedProjects(
            rows
              .filter((r) => r?.id)
              .map((r) => ({
                id: String(r.id),
                name: r.name || r.project || '',
                artist: r.artist || r.artist_name || '',
                customer: r.customer || r.customer_name || '',
                updated_at: r.updated_at || r.updatedAt || '',
                project_datetime: r.project_datetime || '',
                rawDateTime: r.rawDateTime || ''
              }))
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isActive]);

  const effectiveProjects = useMemo(() => {
    const seen = new Set();
    const merged = [];
    for (const list of [allProjects, localCachedProjects, Object.values(pickedProjectsById)]) {
      if (!Array.isArray(list)) continue;
      for (const proj of list) {
        if (!proj?.id) continue;
        const key = String(proj.id);
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(proj);
      }
    }
    merged.sort(compareProjectsNewestFirst);
    return merged;
  }, [allProjects, localCachedProjects, pickedProjectsById]);

  const projectsById = useMemo(() => {
    const map = new Map();
    for (const proj of effectiveProjects) {
      if (proj?.id) map.set(String(proj.id), proj);
    }
    return map;
  }, [effectiveProjects]);

  useEffect(() => {
    const prev = lastSyncedProjectFilterRef.current;
    const filterChanged = prev.filter !== projectFilter;

    if (!projectFilter) {
      if (filterChanged) {
        setProjectFilterText('');
        lastSyncedProjectFilterRef.current = { filter: '', resolvedName: false };
      }
      return;
    }

    if (projectFilter === UNLINKED_FILTER_VALUE) {
      if (filterChanged) {
        setProjectFilterText('ยังไม่เชื่อมโปรเจกต์');
        lastSyncedProjectFilterRef.current = { filter: projectFilter, resolvedName: true };
      }
      return;
    }

    const proj = projectsById.get(String(projectFilter));
    const hasResolvedName = Boolean(proj?.name && String(proj.name) !== String(proj.id));
    const nextLabel = hasResolvedName ? `${proj.id} • ${proj.name}` : String(projectFilter);

    if (filterChanged) {
      setProjectFilterText(nextLabel);
      lastSyncedProjectFilterRef.current = { filter: projectFilter, resolvedName: hasResolvedName };
    } else if (!prev.resolvedName && hasResolvedName) {
      setProjectFilterText((curr) =>
        !curr || curr === String(projectFilter) ? nextLabel : curr
      );
      lastSyncedProjectFilterRef.current = { filter: projectFilter, resolvedName: true };
    }
  }, [projectFilter, projectsById]);

  const projectFilterOptions = useMemo(
    () => [
      {
        id: '__all_projects__',
        value: '',
        label: 'ทุกโปรเจกต์',
        keywords: 'ทุกโปรเจกต์ all ทั้งหมด',
        pinned: true
      },
      {
        id: UNLINKED_FILTER_VALUE,
        value: UNLINKED_FILTER_VALUE,
        label: 'ยังไม่เชื่อมโปรเจกต์',
        keywords: 'ยังไม่เชื่อมโปรเจกต์ อิสระ unlinked ไม่มีโปรเจกต์',
        pinned: true
      },
      ...effectiveProjects
        .filter((project) => project?.id)
        .map((project) => ({
          id: String(project.id),
          value: String(project.id),
          label: project.name ? String(project.name) : String(project.id),
          badge: String(project.id),
          sublabel: [
            project.artist ? `ศิลปิน: ${project.artist}` : '',
            project.customer ? `ลูกค้า: ${project.customer}` : ''
          ]
            .filter(Boolean)
            .join(' • '),
          keywords: `${project.id} ${project.name || ''} ${[project.id, project.name].filter(Boolean).join(' • ')} ${project.artist || ''} ${project.customer || ''}`,
          raw: project
        }))
    ],
    [effectiveProjects]
  );

  const userDisplayLabel = useMemo(() => {
    return (
      userProfile?.displayName ||
      userProfile?.name ||
      userProfile?.fullName ||
      userProfile?.email ||
      ''
    );
  }, [userProfile]);

  const fetchScenes = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError('');

    try {
      const rows = await listStudio3DScenes();
      setScenes(Array.isArray(rows) ? rows : []);
    } catch (err) {
      const msg = err?.message || 'ไม่สามารถโหลดรายการแบบงาน 3 มิติได้ กรุณาลองใหม่อีกครั้ง';
      setLoadError(msg);
      showToast?.(msg, 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  // Clean leftover editor redirect query params from URL bar on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('returnUrl') || params.get('action') === 'new') {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  // Load on initial mount and refresh automatically whenever tab returns to active
  useEffect(() => {
    if (isActive && !wasActiveRef.current) {
      fetchScenes({ silent: hasLoadedOnceRef.current });
      hasLoadedOnceRef.current = true;
    }
    wasActiveRef.current = Boolean(isActive);
  }, [isActive, fetchScenes]);

  // Sync external initialProjectFilter (e.g. navigated from Project Modal's "แบบ 3D" shortcut)
  useEffect(() => {
    if (initialProjectFilter) {
      setProjectFilter(String(initialProjectFilter));
    }
  }, [initialProjectFilter]);

  const availableTags = useMemo(() => {
    const set = new Set();
    for (const scene of scenes) {
      for (const tag of extractSceneTags(scene)) {
        set.add(tag);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [scenes]);

  const filteredScenes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return scenes.filter((scene) => {
      if (!scene) return false;

      if (projectFilter === UNLINKED_FILTER_VALUE) {
        if (scene.project_id) return false;
      } else if (projectFilter) {
        if (String(scene.project_id || '') !== String(projectFilter)) return false;
      }

      const sceneTags = extractSceneTags(scene);
      if (tagFilter && !sceneTags.includes(tagFilter)) {
        return false;
      }

      if (!q) return true;

      const linkedProject = scene.project_id ? projectsById.get(String(scene.project_id)) : null;
      const haystack = [
        scene.scene_code,
        scene.scene_code ? `#${scene.scene_code}` : '',
        scene.title,
        scene.project_id,
        linkedProject?.name,
        linkedProject?.artist,
        linkedProject?.customer,
        scene.updated_by,
        scene.created_by,
        ...sceneTags
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [scenes, searchQuery, projectFilter, tagFilter, projectsById]);

  const activeFilterCount = (projectFilter ? 1 : 0) + (tagFilter ? 1 : 0);

  const handleClearProjectFilter = useCallback(() => {
    setProjectFilter('');
    setProjectFilterText('');
    onClearInitialProjectFilter?.();
  }, [onClearInitialProjectFilter]);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setProjectFilter('');
    setProjectFilterText('');
    setTagFilter('');
    onClearInitialProjectFilter?.();
  }, [onClearInitialProjectFilter]);

  const getCleanHubReturnUrl = () =>
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : undefined;

  const handleCreateNewScene = () => {
    setIsCreateModalOpen(true);
  };

  const handleCreatedAndOpen = ({
    createdScene,
    title,
    projectId,
    projectName,
    templateId,
    notes
  }) => {
    if (createdScene?.id) {
      setScenes((prev) => [createdScene, ...prev.filter((s) => s.id !== createdScene.id)]);
    }
    setIsCreateModalOpen(false);

    const url = createdScene?.id
      ? buildStudio3DEditorUrl({
          baseUrl: studio3dConfig?.studio3dAppUrl,
          sceneId: createdScene.id,
          sceneCode: createdScene.scene_code,
          title,
          template: templateId,
          projectId: projectId || undefined,
          projectName: projectName || undefined,
          notes: notes || undefined,
          returnUrl: getCleanHubReturnUrl()
        })
      : buildStudio3DEditorUrl({
          baseUrl: studio3dConfig?.studio3dAppUrl,
          action: 'new',
          title,
          template: templateId,
          projectId: projectId || undefined,
          projectName: projectName || undefined,
          notes: notes || undefined,
          returnUrl: getCleanHubReturnUrl()
        });

    if (typeof window !== 'undefined') {
      window.location.assign(url);
    }
  };

  const handleOpenEditor = (scene) => {
    if (!scene) return;
    const linkedProject = scene.project_id ? projectsById.get(String(scene.project_id)) : null;
    const url = buildStudio3DEditorUrl({
      baseUrl: studio3dConfig?.studio3dAppUrl,
      sceneId: scene.id,
      sceneCode: scene.scene_code,
      projectId: scene.project_id || undefined,
      projectName: linkedProject?.name || undefined,
      returnUrl: getCleanHubReturnUrl()
    });

    if (typeof window !== 'undefined') {
      window.location.assign(url);
    }
  };

  const handleQuickDuplicate = async (e, scene) => {
    e.stopPropagation();
    if (!scene?.id || duplicatingId) return;
    setDuplicatingId(scene.id);
    try {
      const duplicated = await duplicateStudio3DScene(scene.id, {
        userLabel: userDisplayLabel
      });
      setScenes((prev) => [duplicated, ...prev]);
      showToast?.(
        duplicated?.scene_code
          ? `คัดลอกงานเป็น #${duplicated.scene_code} เรียบร้อยแล้ว`
          : 'คัดลอกแบบงาน 3D เรียบร้อยแล้ว',
        'success'
      );
    } catch (err) {
      showToast?.(err?.message || 'ไม่สามารถคัดลอกงานได้ กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleModalSceneUpdated = (updatedScene) => {
    if (!updatedScene?.id) return;
    setScenes((prev) => prev.map((s) => (s.id === updatedScene.id ? updatedScene : s)));
    setSelectedScene(updatedScene);
  };

  const handleModalSceneDuplicated = (duplicatedScene) => {
    if (!duplicatedScene?.id) return;
    setScenes((prev) => [duplicatedScene, ...prev]);
    setSelectedScene(duplicatedScene);
  };

  const handleModalSceneDeleted = (deletedId) => {
    setScenes((prev) => prev.filter((s) => s.id !== deletedId));
    setSelectedScene(null);
  };

  const activeProjectFilterLabel = useMemo(() => {
    if (!projectFilter) return '';
    if (projectFilter === UNLINKED_FILTER_VALUE) return 'ยังไม่เชื่อมโปรเจกต์';
    const proj = projectsById.get(String(projectFilter));
    return proj?.name ? `${proj.id} • ${proj.name}` : projectFilter;
  }, [projectFilter, projectsById]);

  const effectiveUploadScriptUrl = uploadScriptUrl || studio3dConfig?.uploadScriptUrl || '';

  const headerActionPortal =
    isActive && headerActionSlot
      ? createPortal(
          <>
            {/* Mobile/Tablet (< lg): Single compact toggle button (keeps right-zone icons <= 3) */}
            <button
              type="button"
              onClick={() => setViewMode((prev) => (prev === 'gallery' ? 'table' : 'gallery'))}
              title={
                viewMode === 'table'
                  ? 'สลับเป็นมุมมองการ์ดแกลเลอรี'
                  : 'สลับเป็นมุมมองตารางงาน'
              }
              aria-label={
                viewMode === 'table'
                  ? 'สลับเป็นมุมมองการ์ดแกลเลอรี'
                  : 'สลับเป็นมุมมองตารางงาน'
              }
              className="lg:hidden w-9 h-9 md:w-10 md:h-10 rounded-full text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-main)]"
            >
              {viewMode === 'table' ? (
                <LayoutGrid aria-hidden="true" className="w-[18px] h-[18px]" />
              ) : (
                <Table2 aria-hidden="true" className="w-[18px] h-[18px]" />
              )}
            </button>

            {/* Desktop (lg+): Segmented toggle — Gallery first, Table second */}
            <div
              role="group"
              aria-label="รูปแบบการแสดงผล"
              className="hidden lg:inline-flex items-center p-1 rounded-xl bg-slate-100/90 border border-slate-200/80"
            >
              <button
                type="button"
                onClick={() => setViewMode('gallery')}
                title="การ์ดแกลเลอรี"
                aria-label="การ์ดแกลเลอรี"
                aria-pressed={viewMode === 'gallery'}
                className={`h-8 px-2.5 2xl:px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'gallery'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span className="hidden 2xl:inline">การ์ดแกลเลอรี</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="ตารางงาน"
                aria-label="ตารางงาน"
                aria-pressed={viewMode === 'table'}
                className={`h-8 px-2.5 2xl:px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span className="hidden 2xl:inline">ตารางงาน</span>
              </button>
            </div>

            {/* Refresh */}
            <button
              type="button"
              onClick={() => fetchScenes({ silent: true })}
              disabled={isLoading || isRefreshing}
              title="รีเฟรชข้อมูล"
              aria-label="รีเฟรชข้อมูล"
              className="w-9 h-9 md:w-10 md:h-10 rounded-full text-slate-700 hover:bg-slate-100 lg:bg-slate-100/90 lg:hover:bg-slate-200/75 inline-flex items-center justify-center transition active:scale-95 disabled:opacity-55 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-main)]"
            >
              <RefreshCw
                aria-hidden="true"
                className={`w-[18px] h-[18px] lg:w-4 lg:h-4 ${isLoading || isRefreshing ? 'animate-spin text-violet-600' : ''}`}
              />
            </button>

            {/* Primary CTA: Create New 3D Scene */}
            <button
              type="button"
              onClick={handleCreateNewScene}
              title="สร้างงาน 3D ใหม่"
              aria-label="สร้างงาน 3D ใหม่"
              className="w-9 h-9 md:w-10 md:h-10 lg:w-auto lg:h-10 lg:px-4 rounded-xl theme-logo-bg text-white hover:brightness-95 text-sm font-bold transition flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-main)]"
            >
              <Plus aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">สร้างงาน 3D ใหม่</span>
            </button>
          </>,
          headerActionSlot
        )
      : null;

  return (
    <div className="min-h-full bg-[#F8FAFC] pb-10">
      {headerActionPortal}
      {/* Unified AppBar Search & Filter Drawer */}
      <HeaderFilterPortal
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        placeholder="ค้นหารหัส #0001, ชื่องาน 3D, แท็ก, โปรเจกต์..."
        activeFilterCount={activeFilterCount}
        onReset={handleResetFilters}
        active={isActive}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div className="space-y-1">
            <span className="text-xs font-extrabold text-slate-600 flex items-center gap-1">
              <FolderKanban aria-hidden="true" className="w-3.5 h-3.5 text-violet-600" />
              <span>กรองตามโปรเจกต์</span>
            </span>
            <DbCombobox
              dbTable="projects"
              value={projectFilterText}
              selectedValue={projectFilter}
              options={projectFilterOptions}
              maxResults={100}
              placeholder="ทุกโปรเจกต์ (พิมพ์รหัสหรือชื่อโปรเจกต์...)"
              ariaLabel="กรองตามโปรเจกต์"
              leftIcon={FolderKanban}
              emptyText="ไม่พบโปรเจกต์ที่ตรงกับคำค้นหา"
              inputClassName="w-full h-10 px-3 py-2 bg-slate-50 border border-slate-200/80 hover:border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs sm:text-sm font-bold text-slate-700 placeholder:text-slate-400 placeholder:font-normal transition-colors"
              onChange={(nextText) => {
                setProjectFilterText(nextText);
                if (!String(nextText || '').trim()) {
                  setProjectFilter('');
                  onClearInitialProjectFilter?.();
                }
              }}
              onSelectOption={(opt) => {
                if (!opt || !opt.value) {
                  setProjectFilter('');
                  setProjectFilterText('');
                  onClearInitialProjectFilter?.();
                  return;
                }
                if (opt.value === UNLINKED_FILTER_VALUE) {
                  setProjectFilter(UNLINKED_FILTER_VALUE);
                  setProjectFilterText('ยังไม่เชื่อมโปรเจกต์');
                  return;
                }
                const pickedId = String(opt.value || opt.raw?.id || '').trim();
                const pickedName = String(opt.raw?.name || opt.label || '').trim();
                if (pickedId) {
                  setPickedProjectsById((prev) => ({
                    ...prev,
                    [pickedId]: {
                      id: pickedId,
                      name: pickedName,
                      artist: opt.raw?.artist || opt.raw?.artist_name || '',
                      customer: opt.raw?.customer || opt.raw?.customer_name || '',
                      updated_at: opt.raw?.updated_at || opt.raw?.updatedAt || '',
                      project_datetime: opt.raw?.project_datetime || '',
                      rawDateTime: opt.raw?.rawDateTime || ''
                    }
                  }));
                }
                setProjectFilter(pickedId);
                setProjectFilterText(
                  pickedName && pickedName !== pickedId ? `${pickedId} • ${pickedName}` : pickedId
                );
              }}
            />
          </div>

          <div className="space-y-1">
            <span className="text-xs font-extrabold text-slate-600 flex items-center gap-1">
              <Tag aria-hidden="true" className="w-3.5 h-3.5 text-violet-600" />
              <span>กรองตามแท็ก</span>
            </span>
            <StatusDropdown
              value={tagFilter}
              onChange={(next) => setTagFilter(next)}
              options={[
                { value: '', label: `ทุกแท็ก (${availableTags.length})` },
                ...availableTags.map((tag) => ({ value: tag, label: tag }))
              ]}
              placeholder={`ทุกแท็ก (${availableTags.length})`}
              ariaLabel="กรองตามแท็ก"
              size="sm"
              showDot={false}
              leftIcon={Tag}
              className="bg-slate-50 border-slate-200/80 hover:border-slate-300 text-slate-700"
            />
          </div>
        </div>
      </HeaderFilterPortal>

      <div className="w-full px-4 sm:px-8 lg:px-10 pt-4 sm:pt-5 space-y-4">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Count + Active Filter Chips */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="inline-flex items-center gap-2">
              <span className="text-sm font-extrabold text-slate-800">
                แบบงาน 3 มิติ
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-xs font-extrabold tabular-nums">
                {filteredScenes.length}
                {filteredScenes.length !== scenes.length ? ` / ${scenes.length}` : ''}
              </span>
            </div>

            {projectFilter && (
              <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-violet-100 text-violet-800 border border-violet-200 text-xs font-bold max-w-full">
                <FolderKanban aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[200px] sm:max-w-[280px]">
                  {activeProjectFilterLabel}
                </span>
                <button
                  type="button"
                  onClick={handleClearProjectFilter}
                  aria-label="ล้างตัวกรองโปรเจกต์"
                  className="w-5 h-5 rounded-full hover:bg-violet-200/80 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              </span>
            )}

            {tagFilter && (
              <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold">
                <Tag aria-hidden="true" className="w-3 h-3 shrink-0" />
                <span>{tagFilter}</span>
                <button
                  type="button"
                  onClick={() => setTagFilter('')}
                  aria-label="ล้างตัวกรองแท็ก"
                  className="w-5 h-5 rounded-full hover:bg-indigo-200/80 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>

          {/* Right: Fallback inline controls when header action slot is unavailable */}
          {!headerActionSlot && (
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {/* View Mode Toggle */}
              <div
                role="group"
                aria-label="รูปแบบการแสดงผล"
                className="inline-flex items-center p-1 rounded-xl bg-white border border-slate-200/90 shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('gallery')}
                  title="การ์ดแกลเลอรี"
                  aria-label="การ์ดแกลเลอรี"
                  aria-pressed={viewMode === 'gallery'}
                  className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    viewMode === 'gallery'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid aria-hidden="true" className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">การ์ดแกลเลอรี</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="ตารางงาน"
                  aria-label="ตารางงาน"
                  aria-pressed={viewMode === 'table'}
                  className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 aria-hidden="true" className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">ตารางงาน</span>
                </button>
              </div>

              {/* Refresh */}
              <button
                type="button"
                onClick={() => fetchScenes({ silent: true })}
                disabled={isLoading || isRefreshing}
                title="รีเฟรชข้อมูล"
                aria-label="รีเฟรชข้อมูล"
                className="h-10 px-3 rounded-xl bg-white border border-slate-200/90 text-slate-700 hover:bg-slate-50 hover:border-slate-300 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-55 cursor-pointer"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`w-4 h-4 ${isLoading || isRefreshing ? 'animate-spin text-violet-600' : ''}`}
                />
                <span className="hidden sm:inline">รีเฟรช</span>
              </button>

              {/* Primary CTA: Create New 3D Scene */}
              <button
                type="button"
                onClick={handleCreateNewScene}
                className="h-10 px-4 rounded-xl bg-[var(--theme-main,#6366f1)] hover:bg-[var(--theme-hover,#4f46e5)] text-[var(--theme-on-main,#ffffff)] text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 shadow-sm transition-colors active:scale-[0.98] cursor-pointer"
              >
                <Plus aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>สร้างงาน 3D ใหม่</span>
              </button>
            </div>
          )}
        </div>

        {/* Error State */}
        {loadError && !isLoading && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-rose-800">
              <AlertCircle aria-hidden="true" className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
              <p className="text-sm font-bold">{loadError}</p>
            </div>
            <button
              type="button"
              onClick={() => fetchScenes({ silent: false })}
              className="h-9 px-4 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold shrink-0 cursor-pointer"
            >
              ลองใหม่อีกครั้ง
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoading ? (
          viewMode === 'gallery' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden animate-pulse"
                >
                  <div className="aspect-video w-full bg-slate-200/70" />
                  <div className="p-4 space-y-3">
                    <div className="h-4 w-2/3 bg-slate-200 rounded-md" />
                    <div className="h-3 w-1/2 bg-slate-100 rounded-md" />
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      <div className="h-10 bg-slate-100 rounded-xl" />
                      <div className="h-10 bg-slate-100 rounded-xl" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden divide-y divide-slate-100 animate-pulse">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="p-4 flex items-center gap-4">
                  <div className="w-24 aspect-video rounded-xl bg-slate-200/75 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-1/3 bg-slate-200 rounded-md" />
                    <div className="h-3 w-1/2 bg-slate-100 rounded-md" />
                  </div>
                  <div className="hidden md:block h-6 w-24 bg-slate-100 rounded-lg" />
                  <div className="hidden md:block h-6 w-24 bg-slate-100 rounded-lg" />
                </div>
              ))}
            </div>
          )
        ) : scenes.length === 0 ? (
          /* Friendly Empty State (Zero scenes overall) */
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white py-16 px-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-violet-50 border border-violet-200/70 text-violet-600 flex items-center justify-center mx-auto">
              <Studio3DIcon aria-hidden="true" className="w-8 h-8" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-base sm:text-lg font-black text-slate-800">
                ยังไม่มีแบบงาน 3 มิติ
              </h3>
              <p className="text-sm text-slate-500 font-medium">
                ยังไม่มีแบบงาน 3 มิติ — กดปุ่มสร้างงาน 3D ใหม่เพื่อเริ่มต้น
              </p>
            </div>
            <button
              type="button"
              onClick={handleCreateNewScene}
              className="h-11 px-5 rounded-xl bg-[var(--theme-main,#6366f1)] hover:bg-[var(--theme-hover,#4f46e5)] text-[var(--theme-on-main,#ffffff)] text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-colors active:scale-[0.98] cursor-pointer"
            >
              <Plus aria-hidden="true" className="w-4 h-4" />
              <span>สร้างงาน 3D ใหม่</span>
            </button>
          </div>
        ) : filteredScenes.length === 0 ? (
          /* Filtered Empty State */
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white py-14 px-6 text-center space-y-3">
            <p className="text-base font-extrabold text-slate-700">
              ไม่พบแบบงาน 3 มิติที่ตรงกับเงื่อนไขการค้นหา
            </p>
            <p className="text-xs sm:text-sm text-slate-500">
              ลองเปลี่ยนคำค้นหาหรือล้างตัวกรองเพื่อดูแบบงานทั้งหมด
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-10 px-4 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw aria-hidden="true" className="w-4 h-4" />
              <span>ล้างตัวกรอง</span>
            </button>
          </div>
        ) : viewMode === 'table' ? (
          /* TABLE VIEW (Desktop Full Table + Mobile Compact Rows) */
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                    <th className="py-3 pl-4 pr-3">แบบงาน 3D</th>
                    <th className="py-3 px-3">โปรเจกต์</th>
                    <th className="py-3 px-3">ขนาดโดยรวม</th>
                    <th className="py-3 px-3 text-right">ค่าชิ้นงาน</th>
                    <th className="py-3 px-3 text-right">ยอดเงินธนบัตร</th>
                    <th className="py-3 px-3">อัปเดตล่าสุด</th>
                    <th className="py-3 pl-2 pr-4 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredScenes.map((scene) => {
                    const thumbUrl = resolveThumbUrl(scene.thumbnail_drive_id);
                    const linkedProject = scene.project_id
                      ? projectsById.get(String(scene.project_id))
                      : null;
                    const sceneTags = extractSceneTags(scene);
                    const totals = scene.summary_json?.totals || {};
                    const productionTotal = Math.round(Number(totals.productionTotal) || 0);
                    const banknoteTotal = Math.round(Number(totals.banknoteTotal) || 0);
                    const updatedAt = formatDate(scene.updated_at || scene.created_at);
                    const updatedBy = scene.updated_by || scene.created_by || '';

                    return (
                      <tr
                        key={scene.id}
                        onClick={() => setSelectedScene(scene)}
                        className="group hover:bg-violet-50/35 transition-colors cursor-pointer"
                      >
                        {/* Thumbnail + Code + Title + Tags */}
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex items-center gap-3 min-w-[240px]">
                            <SceneThumb
                              url={thumbUrl}
                              alt={scene.title}
                              sizeClass="w-24 aspect-video"
                              onZoom={onOpenImageViewer}
                            />
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5">
                                {scene.scene_code && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-100 text-violet-700 font-mono text-[11px] font-extrabold shrink-0">
                                    #{scene.scene_code}
                                  </span>
                                )}
                                <p className="text-sm font-extrabold text-slate-900 group-hover:text-violet-700 transition-colors truncate max-w-[260px]">
                                  {scene.title || 'แบบจำลอง 3 มิติ'}
                                </p>
                              </div>
                              {sceneTags.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1">
                                  {sceneTags.slice(0, 3).map((tag) => (
                                    <span
                                      key={tag}
                                      className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                  {sceneTags.length > 3 && (
                                    <span className="text-[10px] font-bold text-slate-400">
                                      +{sceneTags.length - 3}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Linked Project */}
                        <td className="py-3 px-3">
                          {scene.project_id ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenProjectModal?.(linkedProject || scene.project_id);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200/80 text-xs font-bold max-w-[200px] transition-colors cursor-pointer"
                              title="เปิดดูรายละเอียดโปรเจกต์"
                            >
                              <FolderKanban aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {linkedProject?.name || scene.project_id}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">ยังไม่เชื่อมโยง</span>
                          )}
                        </td>

                        {/* Overall Dimensions */}
                        <td className="py-3 px-3 text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                          {formatOverallDim(scene)}
                        </td>

                        {/* Production Cost (Separated) */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/70 text-xs font-extrabold text-emerald-800 tabular-nums">
                            {formatThb(productionTotal)} บ.
                          </span>
                        </td>

                        {/* Banknote Cash Value (Separated) */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {banknoteTotal > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200/80 text-xs font-extrabold text-indigo-800 tabular-nums">
                              {formatThb(banknoteTotal)} บ.
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-slate-400 tabular-nums">
                              0 บ.
                            </span>
                          )}
                        </td>

                        {/* Updated At / By */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="text-xs font-semibold text-slate-700 tabular-nums">
                            {updatedAt || '-'}
                          </div>
                          {updatedBy && (
                            <div className="text-[11px] text-slate-400 truncate max-w-[140px]">
                              {updatedBy}
                            </div>
                          )}
                        </td>

                        {/* Quick Duplicate */}
                        <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => handleQuickDuplicate(e, scene)}
                            disabled={duplicatingId === scene.id}
                            className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-55 cursor-pointer"
                            title="คัดลอกแบบงาน 3D"
                          >
                            {duplicatingId === scene.id ? (
                              <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                            )}
                            <span>คัดลอก</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile/Tablet List Rows inside Table Mode */}
            <div className="lg:hidden divide-y divide-slate-100">
              {filteredScenes.map((scene) => {
                const thumbUrl = resolveThumbUrl(scene.thumbnail_drive_id);
                const linkedProject = scene.project_id
                  ? projectsById.get(String(scene.project_id))
                  : null;
                const sceneTags = extractSceneTags(scene);
                const totals = scene.summary_json?.totals || {};
                const productionTotal = Math.round(Number(totals.productionTotal) || 0);
                const banknoteTotal = Math.round(Number(totals.banknoteTotal) || 0);
                const updatedAt = formatDate(scene.updated_at || scene.created_at);
                const updatedBy = scene.updated_by || scene.created_by || '';

                return (
                  <div
                    key={scene.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedScene(scene)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedScene(scene);
                      }
                    }}
                    className="p-3.5 sm:p-4 hover:bg-violet-50/30 transition-colors cursor-pointer space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <SceneThumb
                        url={thumbUrl}
                        alt={scene.title}
                        sizeClass="w-24 aspect-video"
                        onZoom={onOpenImageViewer}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {scene.scene_code && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-100 text-violet-700 font-mono text-[11px] font-extrabold shrink-0">
                                #{scene.scene_code}
                              </span>
                            )}
                            <h3 className="text-sm font-extrabold text-slate-900 truncate">
                              {scene.title || 'แบบจำลอง 3 มิติ'}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleQuickDuplicate(e, scene)}
                            disabled={duplicatingId === scene.id}
                            aria-label="คัดลอกแบบงาน"
                            className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-indigo-700 hover:border-indigo-200 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            {duplicatingId === scene.id ? (
                              <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                            )}
                            <span>คัดลอก</span>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          {scene.project_id && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenProjectModal?.(linkedProject || scene.project_id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200/80 font-bold max-w-[190px] cursor-pointer"
                            >
                              <FolderKanban aria-hidden="true" className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {linkedProject?.name || scene.project_id}
                              </span>
                            </button>
                          )}
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Ruler aria-hidden="true" className="w-3 h-3 text-slate-400" />
                            {formatOverallDim(scene)}
                          </span>
                        </div>

                        {sceneTags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {sceneTags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/70 px-2.5 py-1.5">
                        <p className="text-[10px] font-bold text-emerald-700">ค่าชิ้นงาน</p>
                        <p className="text-xs font-black text-emerald-900 tabular-nums">
                          {formatThb(productionTotal)} บาท
                        </p>
                      </div>
                      <div className="rounded-xl bg-indigo-50/80 border border-indigo-200/70 px-2.5 py-1.5">
                        <p className="text-[10px] font-bold text-indigo-700">ยอดเงินธนบัตร</p>
                        <p className="text-xs font-black text-indigo-900 tabular-nums">
                          {formatThb(banknoteTotal)} บาท
                        </p>
                      </div>
                    </div>

                    {(updatedAt || updatedBy) && (
                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                        <span className="inline-flex items-center gap-1 truncate">
                          <User aria-hidden="true" className="w-3 h-3 shrink-0" />
                          <span className="truncate">{updatedBy || '-'}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                          <Clock aria-hidden="true" className="w-3 h-3 shrink-0" />
                          <span>{updatedAt || '-'}</span>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* GALLERY CARD VIEW */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
            {filteredScenes.map((scene) => {
              const thumbUrl = resolveThumbUrl(scene.thumbnail_drive_id);
              const linkedProject = scene.project_id
                ? projectsById.get(String(scene.project_id))
                : null;
              const sceneTags = extractSceneTags(scene);
              const totals = scene.summary_json?.totals || {};
              const productionTotal = Math.round(Number(totals.productionTotal) || 0);
              const banknoteTotal = Math.round(Number(totals.banknoteTotal) || 0);
              const updatedAt = formatDate(scene.updated_at || scene.created_at);
              const updatedBy = scene.updated_by || scene.created_by || '';

              return (
                <div
                  key={scene.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedScene(scene)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedScene(scene);
                    }
                  }}
                  className="group bg-white rounded-2xl border border-slate-200/85 hover:border-violet-300 hover:shadow-md transition-all overflow-hidden flex flex-col cursor-pointer"
                >
                  {/* Card Thumbnail Header */}
                  <div
                    className={`relative aspect-video w-full border-b border-slate-100 overflow-hidden ${
                      thumbUrl ? 'bg-[#131015]' : 'bg-slate-50'
                    }`}
                  >
                    <SceneThumb
                      url={thumbUrl}
                      alt={scene.title}
                      variant="card"
                      onZoom={onOpenImageViewer}
                    />

                    {/* Scene Code Overlay Badge */}
                    {scene.scene_code && (
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-lg bg-slate-900/75 backdrop-blur-xs text-white font-mono text-xs font-extrabold">
                        #{scene.scene_code}
                      </span>
                    )}

                    {/* Quick Duplicate Button */}
                    <button
                      type="button"
                      onClick={(e) => handleQuickDuplicate(e, scene)}
                      disabled={duplicatingId === scene.id}
                      aria-label="คัดลอกแบบงาน"
                      title="คัดลอกแบบงาน"
                      className="absolute top-2.5 right-2.5 h-8 px-2.5 rounded-lg bg-white/95 hover:bg-white text-slate-700 hover:text-indigo-700 border border-slate-200/80 shadow-xs text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {duplicatingId === scene.id ? (
                        <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                      )}
                      <span>คัดลอก</span>
                    </button>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 flex-1 flex flex-col gap-3">
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-violet-700 transition-colors line-clamp-2 leading-snug">
                        {scene.title || 'แบบจำลอง 3 มิติ'}
                      </h3>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {scene.project_id ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenProjectModal?.(linkedProject || scene.project_id);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200/80 font-bold max-w-full cursor-pointer"
                          >
                            <FolderKanban aria-hidden="true" className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {linkedProject?.name || scene.project_id}
                            </span>
                          </button>
                        ) : (
                          <span className="text-slate-400 font-medium">ยังไม่เชื่อมโปรเจกต์</span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 font-semibold flex items-center gap-1 tabular-nums">
                        <Ruler aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{formatOverallDim(scene)}</span>
                      </p>

                      {sceneTags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {sceneTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold"
                            >
                              {tag}
                            </span>
                          ))}
                          {sceneTags.length > 3 && (
                            <span className="text-[10px] font-bold text-slate-400">
                              +{sceneTags.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Separated Cost & Banknote Summary */}
                    <div className="grid grid-cols-2 gap-2 mt-auto pt-2 border-t border-slate-100">
                      <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/70 px-2.5 py-2">
                        <p className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                          <Hammer aria-hidden="true" className="w-3 h-3 shrink-0" />
                          <span>ค่าชิ้นงาน</span>
                        </p>
                        <p className="text-xs font-black text-emerald-900 tabular-nums mt-0.5">
                          {formatThb(productionTotal)} บ.
                        </p>
                      </div>
                      <div className="rounded-xl bg-indigo-50/80 border border-indigo-200/70 px-2.5 py-2">
                        <p className="text-[10px] font-bold text-indigo-700 flex items-center gap-1">
                          <Banknote aria-hidden="true" className="w-3 h-3 shrink-0" />
                          <span>เงินธนบัตร</span>
                        </p>
                        <p className="text-xs font-black text-indigo-900 tabular-nums mt-0.5">
                          {formatThb(banknoteTotal)} บ.
                        </p>
                      </div>
                    </div>

                    {/* Footer Meta */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1 truncate">
                        <User aria-hidden="true" className="w-3 h-3 shrink-0" />
                        <span className="truncate">{updatedBy || '-'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                        <Clock aria-hidden="true" className="w-3 h-3 shrink-0" />
                        <span>{updatedAt || '-'}</span>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Instant 0ms Detail Modal */}
      <Studio3DDetailModal
        isOpen={Boolean(selectedScene)}
        scene={selectedScene}
        allProjects={effectiveProjects}
        rolePermissions={rolePermissions}
        studio3dConfig={studio3dConfig}
        uploadScriptUrl={effectiveUploadScriptUrl}
        showToast={showToast}
        onClose={() => setSelectedScene(null)}
        onOpenEditor={handleOpenEditor}
        onOpenImageViewer={onOpenImageViewer}
        onSceneDuplicated={handleModalSceneDuplicated}
        onSceneDeleted={handleModalSceneDeleted}
        onSceneUpdated={handleModalSceneUpdated}
      />

      {/* Create New 3D Scene Modal */}
      <CreateStudio3DModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        allProjects={effectiveProjects}
        initialProjectId={
          projectFilter && projectFilter !== UNLINKED_FILTER_VALUE ? projectFilter : ''
        }
        userDisplayLabel={userDisplayLabel}
        showToast={showToast}
        onCreatedAndOpen={handleCreatedAndOpen}
      />
    </div>
  );
}
