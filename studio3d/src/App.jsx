import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UploadCloud, Loader2 } from 'lucide-react';
import StudioCanvas from './components/scene/StudioCanvas.jsx';
import TopBar from './components/ui/TopBar.jsx';
import LeftCatalogPanel from './components/ui/LeftCatalogPanel.jsx';
import RightInspectorPanel from './components/ui/RightInspectorPanel.jsx';
import MobileBottomSheet from './components/ui/MobileBottomSheet.jsx';
import PricingSummaryModal from './components/ui/PricingSummaryModal.jsx';
import ExportModal from './components/ui/ExportModal.jsx';
import VideoStudioOverlay from './components/ui/VideoStudioOverlay.jsx';
import ConfirmDialog from './components/common/ConfirmDialog.jsx';
import Toast from './components/common/Toast.jsx';
import {
  buildStarterTemplate,
  createPngBoardObject,
  roundCm,
} from './constants/studioCatalog.js';
import { useSceneStore } from './store/useSceneStore.js';
import { processUploadedPngFile } from './utils/imageProcessor.js';
import { calculateSceneBom } from './utils/bomPricingCalculator.js';
import { CATALOG_DRAG_MIME } from './utils/catalogItems.js';
import {
  loadSceneFromCloud,
  saveSceneToCloud,
} from './services/sceneSyncService.js';
import {
  extractDriveFileId,
  fetchDriveAsset,
} from './services/mediaCacheService.js';
import {
  getCurrentStudioUserLabel,
  resolveStudioCloudConfig,
} from './services/studioCloudConfig.js';

function useIsMobileViewport() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 1023px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 1023px)');
    const update = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return isMobile;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'range',
  'color',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
]);

const VALID_STARTER_TEMPLATES = new Set([
  'blank_studio',
  'midnight_backdrop',
  'money_cake_giftbox',
  'combo_giant_cake_booth',
]);

function isTextInputElement(target) {
  if (!target) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA') return true;
  if (target.isContentEditable) return true;
  if (tag === 'INPUT') {
    const type = (target.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

function getBomProductionTotal(bom) {
  if (!bom) return 0;
  const totals = bom.totals || {};
  return Number(
    bom.productionTotal ??
      bom.totalProductionCost ??
      bom.estimatedProductionTotal ??
      bom.productionCost ??
      totals.productionTotal ??
      totals.productionCost ??
      0
  );
}

function sanitizeReturnUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\\]/.test(trimmed)) return '';
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return '';
    return trimmed;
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

function toSafeUserMessage(err, fallback) {
  const raw = typeof err === 'string' ? err : err?.message || '';
  const hasTechnical =
    /(supabase|postgres|pgrst|sql|indexeddb|zero-egress|rpc|relation|column|constraint|schema cache|\.sql)/i.test(
      raw
    );
  const hasThai = /[\u0E00-\u0E7F]/.test(raw);
  if (hasThai && !hasTechnical) {
    return raw.trim();
  }
  return fallback;
}

export default function App() {
  const isMobile = useIsMobileViewport();
  const exportBridgeRef = useRef(null);
  const dragCounterRef = useRef(0);
  const savingCloudRef = useRef(false);
  const completedUrlKeyRef = useRef(null);
  const loadingCloudSceneRef = useRef(false);

  const [returnUrl] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return sanitizeReturnUrl(params.get('returnUrl') || '');
  });

  const [pricingOpen, setPricingOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [videoStudioOpen, setVideoStudioOpen] = useState(false);
  const [pendingTemplate, setPendingTemplate] = useState(null);
  const [pendingCloudConflict, setPendingCloudConflict] = useState(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploadingPng, setUploadingPng] = useState(false);
  const [loadingCloudScene, setLoadingCloudScene] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [toasts, setToasts] = useState([]);

  const meta = useSceneStore((s) => s.meta);
  const environment = useSceneStore((s) => s.environment);
  const colorPalette = useSceneStore((s) => s.colorPalette);
  const objects = useSceneStore((s) => s.objects);
  const pricingRates = useSceneStore((s) => s.pricingRates);
  const cloudMeta = useSceneStore((s) => s.cloudMeta);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedIds = useSceneStore((s) => s.selectedIds);
  const transformMode = useSceneStore((s) => s.transformMode);

  const addObject = useSceneStore((s) => s.addObject);
  const replaceBoardAsset = useSceneStore((s) => s.replaceBoardAsset);
  const setSelectedIds = useSceneStore((s) => s.setSelectedIds);
  const clearSelection = useSceneStore((s) => s.clearSelection);
  const setTransformMode = useSceneStore((s) => s.setTransformMode);
  const removeObject = useSceneStore((s) => s.removeObject);
  const removeObjects = useSceneStore((s) => s.removeObjects);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const duplicateObjects = useSceneStore((s) => s.duplicateObjects);
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);
  const loadTemplate = useSceneStore((s) => s.loadTemplate);
  const setMeta = useSceneStore((s) => s.setMeta);
  const setCloudMeta = useSceneStore((s) => s.setCloudMeta);
  const applyUploadedAssetRefs = useSceneStore((s) => s.applyUploadedAssetRefs);
  const importSceneJson = useSceneStore((s) => s.importSceneJson);
  const exportSceneJson = useSceneStore((s) => s.exportSceneJson);
  const triggerCameraCommand = useSceneStore((s) => s.triggerCameraCommand);
  const saveDraftToLocal = useSceneStore((s) => s.saveDraftToLocal);

  const notify = useCallback((message, tone = 'info', duration = 3200) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone, duration }]);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const bom = useMemo(() => {
    try {
      return calculateSceneBom(objects, pricingRates);
    } catch {
      return null;
    }
  }, [objects, pricingRates]);

  const estimatedTotal = useMemo(() => getBomProductionTotal(bom), [bom]);

  const selectedObj = useMemo(
    () => objects.find((item) => item.id === selectedId) || null,
    [objects, selectedId]
  );

  const placeProcessedPngBoard = useCallback(
    (assetData, fallbackName, { createNew = false, replaceObjectId = null } = {}) => {
      const state = useSceneStore.getState();
      const currentSelected = state.objects.find((o) => o.id === state.selectedId);

      const targetReplaceId =
        replaceObjectId ||
        (!createNew && currentSelected?.type === 'png_board'
          ? currentSelected.id
          : null);

      if (targetReplaceId) {
        replaceBoardAsset(targetReplaceId, assetData, { preserveHeight: true });
        notify('อัปเดตรูป PNG บนแผ่นไดคัทเรียบร้อยแล้ว', 'success');
        return;
      }

      const aspect =
        Number(assetData?.aspectRatio) > 0.05 && Number(assetData?.aspectRatio) < 20
          ? Number(assetData.aspectRatio)
          : 0.65;

      const baseHeight = aspect >= 1.25 ? 180 : 165;
      let widthCm = roundCm(baseHeight * aspect, 1);
      let heightCm = baseHeight;
      if (widthCm > 380) {
        widthCm = 380;
        heightCm = Math.max(20, roundCm(widthCm / aspect, 1));
      }

      const cleanName =
        (assetData?.fileName || fallbackName || 'แผ่นไดคัท PNG')
          .replace(/\.(png|webp|jpe?g)$/i, '')
          .trim() || 'แผ่นไดคัท PNG';

      const board = createPngBoardObject({
        name: cleanName,
        positionCm: [0, 0, 22],
        props: {
          widthCm,
          heightCm,
          thicknessMm: 10,
          materialType: 'foam',
          standType: 'none',
          isPlaceholder: false,
          asset: assetData,
        },
      });

      addObject(board, { select: true });
      notify(`สร้างแผ่นไดคัท 3D "${cleanName}" เรียบร้อยแล้ว`, 'success');
    },
    [addObject, notify, replaceBoardAsset]
  );

  // Unified PNG / WebP upload & drop handler
  const handleUploadPngFile = useCallback(
    async (file, { createNew = false, replaceObjectId = null } = {}) => {
      if (!file) return;
      const isSupportedImage =
        file.type === 'image/png' ||
        file.type === 'image/webp' ||
        /\.(png|webp)$/i.test(file.name || '');

      if (!isSupportedImage) {
        notify('รองรับไฟล์ภาพพื้นหลังใสแบบ .png หรือ .webp เท่านั้น', 'warning');
        return;
      }

      setUploadingPng(true);
      try {
        const assetData = await processUploadedPngFile(file);
        placeProcessedPngBoard(assetData, file.name, { createNew, replaceObjectId });
      } catch {
        notify('ไม่สามารถอ่านไฟล์ภาพ PNG นี้ได้ กรุณาลองไฟล์อื่น', 'error');
      } finally {
        setUploadingPng(false);
      }
    },
    [notify, placeProcessedPngBoard]
  );

  // Import PNG board from a Google Drive link or file ID
  const handleImportDriveLink = useCallback(
    async (linkOrId, { createNew = true, replaceObjectId = null } = {}) => {
      const cleaned = String(linkOrId || '').trim();
      if (!cleaned) {
        notify('กรุณาวางลิงก์ Google Drive ก่อนนำเข้า', 'warning');
        return { ok: false };
      }

      const parsedDriveId = extractDriveFileId(cleaned);
      if (!parsedDriveId) {
        notify('ลิงก์ Google Drive ไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่', 'warning');
        return { ok: false };
      }

      setUploadingPng(true);
      try {
        const config = await resolveStudioCloudConfig();
        const res = await fetchDriveAsset(cleaned, {
          mediaScriptUrl: config.mediaScriptUrl,
          folderId: config.imageFolderId,
        });

        if (!res?.blob) {
          notify(
            'ไม่สามารถดึงรูปภาพจากลิงก์นี้ได้ กรุณาตรวจสอบสิทธิ์การแชร์ไฟล์แล้วลองใหม่',
            'error'
          );
          return { ok: false };
        }

        const fileName = res.fileName || 'drive-image.png';
        const mimeType = res.mimeType || res.blob.type || 'image/png';
        const file = new File([res.blob], fileName, { type: mimeType });
        const processed = await processUploadedPngFile(file);
        const assetData = {
          ...processed,
          driveFileId: res.driveFileId || parsedDriveId,
          mimeType,
          fileName: processed?.fileName || fileName,
        };

        placeProcessedPngBoard(assetData, fileName, { createNew, replaceObjectId });
        return { ok: true };
      } catch (err) {
        notify(
          toSafeUserMessage(
            err,
            'ไม่สามารถนำเข้าไฟล์ภาพจากลิงก์นี้ได้ กรุณาลองใหม่อีกครั้ง'
          ),
          'error'
        );
        return { ok: false };
      } finally {
        setUploadingPng(false);
      }
    },
    [notify, placeProcessedPngBoard]
  );

  // Save scene locally and sync to cloud
  const handleSaveCloud = useCallback(
    async ({ forceOverwrite = false } = {}) => {
      if (loadingCloudSceneRef.current) {
        notify('กำลังโหลดแบบงาน กรุณารอสักครู่ก่อนบันทึก', 'warning');
        return { ok: false };
      }
      if (savingCloudRef.current) return { ok: false };
      savingCloudRef.current = true;
      setSavingCloud(true);

      // Always save local draft first
      saveDraftToLocal();

      try {
        const state = useSceneStore.getState();
        if (!state.cloudMeta?.id && typeof window !== 'undefined') {
          const urlSceneId = (new URLSearchParams(window.location.search).get('sceneId') || '').trim();
          if (urlSceneId) {
            notify('ยังโหลดข้อมูลแบบงานเดิมไม่เสร็จ กรุณารอสักครู่หรือรีเฟรชหน้าก่อนบันทึก', 'warning');
            return { ok: false };
          }
        }
        const sceneJson = exportSceneJson();
        if (sceneJson?.meta) {
          const linkedId = sceneJson.meta.linkedProjectId || sceneJson.meta.projectId || null;
          sceneJson.meta.linkedProjectId = linkedId;
          sceneJson.meta.projectId = linkedId;
        }

        const userLabel = await getCurrentStudioUserLabel();
        const res = await saveSceneToCloud({
          sceneJson,
          pricingRates: state.pricingRates,
          exportBridge: exportBridgeRef.current,
          cloudMeta: state.cloudMeta,
          userLabel,
          forceOverwrite,
        });

        if (res?.conflict) {
          setPendingCloudConflict({
            latestVersion: res.latestVersion,
            latestUpdatedBy: res.latestUpdatedBy || '',
          });
          return res;
        }

        if (res?.ok) {
          if (Array.isArray(res.uploadedAssetRefs) && res.uploadedAssetRefs.length > 0) {
            applyUploadedAssetRefs(res.uploadedAssetRefs);
          }
          if (res.scene?.scene_code && res.scene.scene_code !== state.meta?.sceneCode) {
            setMeta({ sceneCode: res.scene.scene_code });
          }
          if (res.cloudMeta) {
            setCloudMeta(res.cloudMeta);
          }

          saveDraftToLocal();

          if (typeof window !== 'undefined' && res.cloudMeta?.id) {
            try {
              const nextParams = new URLSearchParams();
              nextParams.set('sceneId', String(res.cloudMeta.id));
              if (returnUrl) {
                nextParams.set('returnUrl', returnUrl);
              }
              const nextUrl = `${window.location.pathname}?${nextParams.toString()}${window.location.hash || ''}`;
              window.history.replaceState(null, '', nextUrl);
              completedUrlKeyRef.current = `?${nextParams.toString()}`;
            } catch {
              // Ignore history API restrictions
            }
          }

          if (res.thumbnailSkipped) {
            notify('บันทึกงานเรียบร้อยแล้ว แต่ไม่สามารถอัปเดตภาพตัวอย่างได้ในขณะนี้', 'warning', 4200);
          } else {
            notify('บันทึกงานขึ้นระบบเรียบร้อยแล้ว', 'success');
          }
          return res;
        }

        if (res?.reason === 'auth_required' || res?.reason === 'unconfigured') {
          notify('บันทึกร่างในเครื่องเรียบร้อยแล้ว', 'success');
          return res;
        }

        notify(
          toSafeUserMessage(res?.message, 'บันทึกร่างในเครื่องเรียบร้อยแล้ว'),
          'warning'
        );
        return res;
      } catch (err) {
        notify(
          toSafeUserMessage(
            err,
            'บันทึกร่างในเครื่องแล้ว แต่ยังไม่สามารถบันทึกขึ้นระบบได้ในขณะนี้'
          ),
          'error'
        );
        return { ok: false };
      } finally {
        savingCloudRef.current = false;
        setSavingCloud(false);
      }
    },
    [
      applyUploadedAssetRefs,
      exportSceneJson,
      notify,
      returnUrl,
      saveDraftToLocal,
      setCloudMeta,
      setMeta,
    ]
  );

  // Hydrate cloud scene or start clean linked scene from URL query params on mount
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const urlSearch = window.location.search || '';
    if (completedUrlKeyRef.current === urlSearch) return undefined;

    const params = new URLSearchParams(urlSearch);
    const sceneIdParam = (params.get('sceneId') || '').trim();
    const sceneCodeParam = (params.get('sceneCode') || '').trim();
    const projectIdParam = (params.get('projectId') || '').trim();
    const projectNameParam = (params.get('projectName') || '').trim();
    const actionParam = (params.get('action') || '').trim().toLowerCase();
    const titleParam = (params.get('title') || '').trim();
    const templateParam = (params.get('template') || '').trim();
    const notesParam = (params.get('notes') || '').trim();
    const resolvedTemplate = VALID_STARTER_TEMPLATES.has(templateParam)
      ? templateParam
      : 'blank_studio';

    if (sceneIdParam || sceneCodeParam) {
      let cancelled = false;
      loadingCloudSceneRef.current = true;
      setLoadingCloudScene(true);

      loadSceneFromCloud(sceneIdParam || sceneCodeParam)
        .then((res) => {
          if (cancelled) return;
          completedUrlKeyRef.current = urlSearch;
          if (res?.ok && res.sceneData) {
            if (!res.sceneData.meta || typeof res.sceneData.meta !== 'object') {
              res.sceneData.meta = {};
            }
            const linkedId =
              res.sceneData.meta.linkedProjectId ||
              res.sceneData.meta.projectId ||
              projectIdParam ||
              null;
            res.sceneData.meta.linkedProjectId = linkedId;
            res.sceneData.meta.projectId = linkedId;
            if (titleParam && !res.sceneData.meta.title) {
              res.sceneData.meta.title = titleParam;
            }
            if (notesParam && !res.sceneData.meta.notes) {
              res.sceneData.meta.notes = notesParam;
            }
            let populatedStarterObjects = false;
            if (!Array.isArray(res.sceneData.objects) || res.sceneData.objects.length === 0) {
              const starterId = VALID_STARTER_TEMPLATES.has(templateParam)
                ? templateParam
                : VALID_STARTER_TEMPLATES.has(res.sceneData.meta?.starterTemplate)
                  ? res.sceneData.meta.starterTemplate
                  : 'blank_studio';
              const tpl = buildStarterTemplate(starterId);
              res.sceneData.objects = tpl.objects;
              populatedStarterObjects = Array.isArray(tpl.objects) && tpl.objects.length > 0;
              if (!res.sceneData.environment) {
                res.sceneData.environment = tpl.environment;
              }
              if (
                !Array.isArray(res.sceneData.colorPalette) ||
                res.sceneData.colorPalette.length === 0
              ) {
                res.sceneData.colorPalette = tpl.colorPalette;
              }
            }
            importSceneJson(res.sceneData, {
              cloudMeta: populatedStarterObjects
                ? { ...res.cloudMeta, syncStatus: 'dirty' }
                : res.cloudMeta,
            });
            if (res.missingAssetsCount > 0) {
              notify(
                `เปิดงานเรียบร้อยแล้ว แต่มีรูปภาพ ${res.missingAssetsCount} รูปที่โหลดไม่สำเร็จ`,
                'warning',
                4200
              );
            }
          } else {
            notify(
              toSafeUserMessage(res?.message, 'ไม่พบแบบงานที่ต้องการเปิด'),
              'warning',
              4000
            );
          }
        })
        .catch((err) => {
          if (cancelled) return;
          notify(
            toSafeUserMessage(err, 'ไม่สามารถโหลดแบบงานได้ กรุณาลองใหม่อีกครั้ง'),
            'error',
            4200
          );
        })
        .finally(() => {
          if (!cancelled) {
            loadingCloudSceneRef.current = false;
            setLoadingCloudScene(false);
          }
        });

      return () => {
        cancelled = true;
      };
    }

    completedUrlKeyRef.current = urlSearch;

    if (actionParam === 'new' || projectIdParam) {
      loadTemplate(resolvedTemplate);
      setCloudMeta({
        id: null,
        version: 1,
        thumbnailDriveId: null,
        syncStatus: 'local',
        lastSyncedAt: null,
      });
      setMeta({
        sceneCode: '',
        title: titleParam || projectNameParam || 'แบบจำลอง 3D ใหม่',
        linkedProjectId: projectIdParam || null,
        projectId: projectIdParam || null,
        ...(notesParam ? { notes: notesParam } : {}),
      });
    }

    return undefined;
  }, [importSceneJson, loadTemplate, notify, setCloudMeta, setMeta]);

  // Debounced auto-save draft to localStorage
  useEffect(() => {
    if (loadingCloudScene) return undefined;
    const timer = window.setTimeout(() => {
      saveDraftToLocal();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [objects, meta, environment, colorPalette, loadingCloudScene, saveDraftToLocal]);

  // Standard desktop keyboard shortcuts (works on BOTH English & Thai keyboard layouts via event.code)
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (pricingOpen || exportOpen || pendingTemplate || pendingCloudConflict || videoStudioOpen) return;

      const isText = isTextInputElement(event.target);
      const isSelect = event.target?.tagName === 'SELECT';
      const key = (event.key || '').toLowerCase();
      const code = event.code || '';
      const hasMod = event.ctrlKey || event.metaKey;

      if (hasMod && !event.altKey) {
        if (isText) return;

        if (code === 'KeyZ' || key === 'z') {
          event.preventDefault();
          if (event.shiftKey) {
            redo();
          } else {
            undo();
          }
          return;
        }

        if (code === 'KeyY' || key === 'y') {
          event.preventDefault();
          redo();
          return;
        }

        if (code === 'KeyS' || key === 's') {
          event.preventDefault();
          handleSaveCloud();
          return;
        }

        if (code === 'KeyA' || key === 'a') {
          event.preventDefault();
          const unlockedIds = objects.filter((o) => o && !o.locked).map((o) => o.id);
          setSelectedIds(unlockedIds);
          return;
        }

        const activeSelectedIds = Array.isArray(selectedIds) ? selectedIds : [];
        if (code === 'KeyD' || key === 'd') {
          if (activeSelectedIds.length > 1) {
            event.preventDefault();
            duplicateObjects(activeSelectedIds);
            notify(`ทำสำเนากลุ่ม ${activeSelectedIds.length} ชิ้นแล้ว`, 'info');
          } else if (selectedId) {
            event.preventDefault();
            duplicateObject(selectedId);
            notify('ทำสำเนาชิ้นงานแล้ว', 'info');
          }
          return;
        }
        return;
      }

      if (isText || isSelect || event.altKey) return;

      const activeSelectedIds = Array.isArray(selectedIds) ? selectedIds : [];

      if (code === 'KeyG' || key === 'g') {
        event.preventDefault();
        setTransformMode('translate');
        return;
      }

      if (code === 'KeyR' || key === 'r') {
        event.preventDefault();
        setTransformMode('rotate');
        return;
      }

      if (code === 'KeyS' || key === 's') {
        event.preventDefault();
        setTransformMode('scale');
        return;
      }

      if (code === 'KeyF' || key === 'f') {
        event.preventDefault();
        triggerCameraCommand('fit');
        return;
      }

      if (key === 'escape' || code === 'Escape') {
        event.preventDefault();
        if (transformMode !== 'orbit') {
          setTransformMode('orbit');
        } else if (activeSelectedIds.length > 0 || selectedId) {
          clearSelection();
        }
        return;
      }

      if (key === 'delete' || key === 'backspace' || code === 'Delete' || code === 'Backspace') {
        if (activeSelectedIds.length > 1) {
          event.preventDefault();
          removeObjects(activeSelectedIds);
          notify('ลบกลุ่มชิ้นงานแล้ว (กด Ctrl+Z เพื่อย้อนกลับ)', 'info');
        } else if (selectedObj) {
          event.preventDefault();
          if (selectedObj.locked) {
            notify('ชิ้นงานนี้ถูกล็อกอยู่ กรุณาปลดล็อกก่อนลบ', 'warning');
            return;
          }
          const removedName = selectedObj.name;
          removeObject(selectedObj.id);
          notify(`ลบ "${removedName}" แล้ว (กด Ctrl+Z เพื่อย้อนกลับ)`, 'info');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    pricingOpen,
    exportOpen,
    videoStudioOpen,
    pendingTemplate,
    pendingCloudConflict,
    objects,
    selectedId,
    selectedIds,
    selectedObj,
    transformMode,
    undo,
    redo,
    setSelectedIds,
    handleSaveCloud,
    duplicateObject,
    duplicateObjects,
    setTransformMode,
    triggerCameraCommand,
    clearSelection,
    removeObject,
    removeObjects,
    notify,
  ]);

  // Global drag-and-drop PNG handlers
  const handleDragEnter = (e) => {
    e.preventDefault();
    if (!e.dataTransfer?.types?.includes('Files')) return;
    dragCounterRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = async (e) => {
    const types = e.dataTransfer?.types ? Array.from(e.dataTransfer.types) : [];
    const hasFiles = Boolean(e.dataTransfer?.files && e.dataTransfer.files.length > 0);
    if (types.includes(CATALOG_DRAG_MIME) && !hasFiles) {
      return;
    }
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await handleUploadPngFile(file, { createNew: false });
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#121016] text-slate-100 select-none"
    >
      {/* Top Bar */}
      {!videoStudioOpen ? (
        <TopBar
          estimatedTotal={estimatedTotal}
          returnUrl={returnUrl}
          cloudMeta={cloudMeta}
          savingCloud={savingCloud}
          loadingCloudScene={loadingCloudScene}
          onSaveCloud={() => handleSaveCloud()}
          onOpenPricing={() => setPricingOpen(true)}
          onOpenVideoStudio={() => setVideoStudioOpen(true)}
          onOpenExport={() => setExportOpen(true)}
          onRequestLoadTemplate={(tpl) => setPendingTemplate(tpl)}
        />
      ) : null}

      {/* Subtle Cloud Scene Loading Banner */}
      {loadingCloudScene ? (
        <div className="pointer-events-none fixed left-1/2 top-16 z-[60] -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-violet-400/30 bg-[#1b1726]/95 px-4 py-2 text-xs font-semibold text-violet-100 shadow-xl backdrop-blur-md">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />
            <span>กำลังโหลดแบบงาน 3 มิติ...</span>
          </div>
        </div>
      ) : null}

      {/* Main Studio Workspace */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Sidebar */}
        {!isMobile && !videoStudioOpen ? (
          <LeftCatalogPanel
            onUploadPngFile={handleUploadPngFile}
            onImportDriveLink={handleImportDriveLink}
            onNotify={notify}
            className="w-72 shrink-0 border-r border-white/10"
          />
        ) : null}

        {/* Center 3D Viewport */}
        <div className="relative min-w-0 flex-1 overflow-hidden bg-[#121016]">
          <StudioCanvas
            exportBridgeRef={exportBridgeRef}
            isMobile={isMobile}
            onNotify={notify}
            onDropPngFile={(file) => handleUploadPngFile(file, { createNew: false })}
          />
        </div>

        {/* Desktop Right Sidebar */}
        {!isMobile && !videoStudioOpen ? (
          <RightInspectorPanel
            mode="auto"
            onUploadPngFile={handleUploadPngFile}
            onNotify={notify}
            className="w-[336px] shrink-0 border-l border-white/10"
          />
        ) : null}

        {/* Mobile / Tablet Floating Controls + Collapsible Bottom Sheet */}
        {isMobile && !videoStudioOpen ? (
          <MobileBottomSheet
            onUploadPngFile={handleUploadPngFile}
            onNotify={notify}
          />
        ) : null}
      </main>

      {/* Global PNG Drag-and-Drop Overlay */}
      {isDraggingFile ? (
        <div className="pointer-events-none fixed inset-0 z-[65] flex items-center justify-center bg-[#121016]/80 p-6 backdrop-blur-sm">
          <div className="flex max-w-md flex-col items-center rounded-3xl border-2 border-dashed border-violet-400 bg-[#1d182b]/95 px-8 py-10 text-center shadow-2xl">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-300">
              <UploadCloud className="h-8 w-8" />
            </div>
            <p className="text-base font-bold text-white">
              {selectedObj?.type === 'png_board'
                ? `วางไฟล์ PNG เพื่อแทนที่รูปบน "${selectedObj.name}"`
                : 'วางไฟล์ PNG พื้นหลังใสที่นี่'}
            </p>
            <p className="mt-1.5 text-xs text-slate-300">
              ระบบจะสร้างแผ่นไดคัท 3D ตามรูปทรงให้อัตโนมัติ
            </p>
          </div>
        </div>
      ) : null}

      {/* Processing PNG Indicator */}
      {uploadingPng ? (
        <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/55 backdrop-blur-xs">
          <div className="flex items-center gap-3 rounded-2xl border border-violet-400/30 bg-[#1b1726] px-5 py-3.5 shadow-2xl">
            <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
            <span className="text-sm font-semibold text-white">
              กำลังขึ้นรูปแผ่นไดคัท 3D จากไฟล์ PNG...
            </span>
          </div>
        </div>
      ) : null}

      {/* Pricing Summary Modal */}
      <PricingSummaryModal
        open={pricingOpen}
        onClose={() => setPricingOpen(false)}
        exportBridgeRef={exportBridgeRef}
        cloudMeta={cloudMeta}
        onSavedCloud={() => handleSaveCloud()}
        onNotify={notify}
      />

      {/* Export & 4-View Spec Sheet Modal */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        exportBridgeRef={exportBridgeRef}
        bom={bom}
        onNotify={notify}
      />

      {/* Live 3D Cinema & Keyframe Video Studio Overlay */}
      <VideoStudioOverlay
        open={videoStudioOpen}
        onClose={() => setVideoStudioOpen(false)}
        exportBridgeRef={exportBridgeRef}
        onNotify={notify}
      />

      {/* Confirm Dialog for Switching Starter Template */}
      <ConfirmDialog
        open={Boolean(pendingTemplate)}
        title={`เปิดฉากเริ่มต้น "${pendingTemplate?.label || ''}"?`}
        description="ชิ้นงานในฉากปัจจุบันจะถูกแทนที่ด้วยฉากเริ่มต้นใหม่ (หากต้องการเก็บงานเดิมไว้ แนะนำให้กดส่งออกไฟล์ .json ก่อน)"
        confirmLabel="เปลี่ยนฉากเริ่มต้น"
        cancelLabel="ยกเลิก"
        tone="warning"
        onCancel={() => setPendingTemplate(null)}
        onConfirm={() => {
          if (pendingTemplate?.id) {
            loadTemplate(pendingTemplate.id, { preserveIdentity: Boolean(cloudMeta?.id) });
            notify(`โหลดฉาก "${pendingTemplate.label}" เรียบร้อยแล้ว`, 'success');
          }
          setPendingTemplate(null);
        }}
      />

      {/* Confirm Dialog for Cloud Version Conflict */}
      <ConfirmDialog
        open={Boolean(pendingCloudConflict)}
        title="พบเวอร์ชันใหม่กว่าจากเครื่องอื่น"
        description={
          pendingCloudConflict?.latestUpdatedBy
            ? `งานนี้ถูกบันทึกเวอร์ชันใหม่จากเครื่องอื่นแล้ว (${pendingCloudConflict.latestUpdatedBy}) ต้องการบันทึกทับหรือไม่?`
            : 'งานนี้ถูกบันทึกเวอร์ชันใหม่จากเครื่องอื่นแล้ว ต้องการบันทึกทับหรือไม่?'
        }
        confirmLabel="บันทึกทับ"
        cancelLabel="ยกเลิก"
        tone="warning"
        onCancel={() => setPendingCloudConflict(null)}
        onConfirm={() => {
          setPendingCloudConflict(null);
          handleSaveCloud({ forceOverwrite: true });
        }}
      />

      {/* Floating Toast Notification */}
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
