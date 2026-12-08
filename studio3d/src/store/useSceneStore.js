import { create } from 'zustand';
import {
  buildStarterTemplate,
  createObjectId,
  DEFAULT_PRICING_RATES,
  KELVIN_MAX,
  KELVIN_MIN,
  kelvinToHex,
  roundCm,
  wattsToIntensity,
} from '../constants/studioCatalog.js';
import { loadSavedQualityMode, saveQualityMode } from '../utils/renderQuality.js';

const MAX_HISTORY = 30;
const DRAFT_STORAGE_KEY = 'flower2u_studio3d_draft_v1';

const ASSET_PAYLOAD_KEYS = new Set([
  'asset',
  'backAsset',
  'surfaceImage',
  'topImage',
  'wrapStripImage',
]);

function deepClonePlain(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(deepClonePlain);
  }
  const copy = {};
  for (const key of Object.keys(value)) {
    const child = value[key];
    if (
      key === 'faceImages' &&
      child &&
      typeof child === 'object' &&
      !Array.isArray(child)
    ) {
      const nextFaces = {};
      for (const faceKey of Object.keys(child)) {
        const faceVal = child[faceKey];
        nextFaces[faceKey] =
          faceVal && typeof faceVal === 'object' && !Array.isArray(faceVal)
            ? { ...faceVal }
            : faceVal;
      }
      copy[key] = nextFaces;
    } else if (
      ASSET_PAYLOAD_KEYS.has(key) &&
      child &&
      typeof child === 'object' &&
      !Array.isArray(child) &&
      'dataUrl' in child
    ) {
      copy[key] = { ...child };
    } else {
      copy[key] = deepClonePlain(child);
    }
  }
  return copy;
}

function cloneObjects(objects) {
  return deepClonePlain(objects);
}

function cleanZero(value) {
  return value === 0 ? 0 : value;
}

function getCurrentSelectedIds(state) {
  if (Array.isArray(state.selectedIds)) {
    return state.selectedIds;
  }
  return state.selectedId ? [state.selectedId] : [];
}

function syncSelectionWithObjects(objects, selectedIds, selectedId) {
  const existing = new Set(objects.map((o) => o.id));
  const current = Array.isArray(selectedIds)
    ? selectedIds
    : selectedId
      ? [selectedId]
      : [];
  const valid = [];
  for (const id of current) {
    if (existing.has(id) && !valid.includes(id)) {
      valid.push(id);
    }
  }
  const nextSelectedId =
    selectedId && valid.includes(selectedId)
      ? selectedId
      : valid.length > 0
        ? valid[valid.length - 1]
        : null;
  return { selectedIds: valid, selectedId: nextSelectedId };
}

function pushUndoSnapshot(state) {
  const nextUndo = [...state.undoStack, cloneObjects(state.objects)];
  if (nextUndo.length > MAX_HISTORY) {
    nextUndo.shift();
  }
  return { undoStack: nextUndo, redoStack: [] };
}

function loadInitialScene() {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search || '');
    const urlSceneId = (params.get('sceneId') || '').trim();
    const urlSceneCode = (params.get('sceneCode') || '').trim();
    const urlAction = (params.get('action') || '').trim().toLowerCase();
    const urlProjectId = (params.get('projectId') || '').trim();
    if (urlSceneId || urlSceneCode || urlAction === 'new' || urlProjectId) {
      return {
        meta: {
          sceneCode: urlSceneCode || '',
          title: (params.get('title') || params.get('projectName') || (urlSceneId || urlSceneCode ? 'กำลังโหลดแบบงาน...' : 'แบบจำลอง 3D ใหม่')).trim(),
          linkedProjectId: urlProjectId || null,
          projectId: urlProjectId || null,
          unit: 'cm',
          updatedAt: new Date().toISOString(),
        },
        environment: {
          preset: 'dark_studio',
          venueScene: 'none',
          showGrid: true,
          showDimensions: true,
          showHumanRef: false,
          humanHeightCm: 168,
        },
        colorPalette: ['#821A27', '#F5D7C0', '#C99B68', '#1D1717'],
        objects: [],
      };
    }

    try {
      const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.objects) && parsed.meta) {
          return parsed;
        }
      }
    } catch {
      // Ignore malformed local draft and fall back to starter template
    }
  }
  return buildStarterTemplate('midnight_backdrop');
}

const initialScene = loadInitialScene();

const VIEW_ONLY_ENV_KEYS = new Set(['showDimensions', 'showHumanRef', 'showGrid']);

function markCloudDirty(state) {
  if (state.cloudMeta?.syncStatus === 'synced') {
    return { cloudMeta: { ...state.cloudMeta, syncStatus: 'dirty' } };
  }
  return {};
}

export const useSceneStore = create((set, get) => ({
  meta: initialScene.meta,
  environment: initialScene.environment,
  colorPalette: initialScene.colorPalette || ['#580F1B', '#821A27', '#F5D7C0', '#C99B68'],
  objects: initialScene.objects,
  pricingRates: { ...DEFAULT_PRICING_RATES },
  cloudMeta: {
    id: null,
    version: 1,
    thumbnailDriveId: null,
    syncStatus: 'local',
    lastSyncedAt: null,
  },

  selectedId: null,
  selectedIds: [],
  transformMode: 'orbit', // 'orbit' | 'translate' | 'rotate'
  lockFloorY: true,
  snapEnabled: true,
  gridStepCm: 5,
  renderQuality: loadSavedQualityMode(),

  undoStack: [],
  redoStack: [],

  // Triggered commands consumed by StudioCanvas camera & export controllers
  cameraCommand: { type: 'fit', seq: 1 },

  setMeta: (partial, { markDirty = true } = {}) =>
    set((state) => ({
      ...(markDirty ? markCloudDirty(state) : {}),
      meta: { ...state.meta, ...partial, updatedAt: new Date().toISOString() },
    })),

  setEnvironment: (partial) =>
    set((state) => {
      const touchesScene = Object.keys(partial || {}).some((k) => !VIEW_ONLY_ENV_KEYS.has(k));
      return {
        ...(touchesScene ? markCloudDirty(state) : {}),
        environment: { ...state.environment, ...partial },
      };
    }),

  setColorPalette: (palette) =>
    set((state) => ({
      ...markCloudDirty(state),
      colorPalette: palette,
    })),

  setPricingRates: (partial) =>
    set((state) => ({
      pricingRates: { ...state.pricingRates, ...partial },
    })),

  setCloudMeta: (patch) =>
    set((state) => ({
      cloudMeta: { ...state.cloudMeta, ...(patch || {}) },
    })),

  applyUploadedAssetRefs: (refs = []) =>
    set((state) => {
      if (!Array.isArray(refs) || refs.length === 0) return state;
      const byObjectId = new Map();
      for (const ref of refs) {
        if (!ref?.objectId || !ref?.slot || !ref?.driveFileId) continue;
        const list = byObjectId.get(ref.objectId);
        if (list) list.push(ref);
        else byObjectId.set(ref.objectId, [ref]);
      }
      if (byObjectId.size === 0) return state;

      let changed = false;
      const nextObjects = state.objects.map((obj) => {
        const objRefs = byObjectId.get(obj.id);
        if (!objRefs || !obj.props) return obj;
        const nextProps = { ...obj.props };
        let objChanged = false;

        for (const ref of objRefs) {
          const patchFields = {
            driveFileId: ref.driveFileId,
            ...(ref.sha256 ? { sha256: ref.sha256 } : {}),
            ...(ref.mimeType ? { mimeType: ref.mimeType } : {}),
            ...(ref.byteSize ? { byteSize: ref.byteSize } : {}),
          };

          if (ref.slot === 'faceImages' && ref.faceKey && nextProps.faceImages?.[ref.faceKey]) {
            nextProps.faceImages = {
              ...nextProps.faceImages,
              [ref.faceKey]: {
                ...nextProps.faceImages[ref.faceKey],
                ...patchFields,
              },
            };
            objChanged = true;
          } else if (nextProps[ref.slot] && typeof nextProps[ref.slot] === 'object') {
            nextProps[ref.slot] = {
              ...nextProps[ref.slot],
              ...patchFields,
            };
            objChanged = true;
          }
        }

        if (!objChanged) return obj;
        changed = true;
        return { ...obj, props: nextProps };
      });

      return changed ? { objects: nextObjects } : state;
    }),

  selectObject: (id) => set({ selectedId: id || null, selectedIds: id ? [id] : [] }),

  toggleSelectObject: (id) =>
    set((state) => {
      if (!id) return state;
      const current = getCurrentSelectedIds(state);
      const next = current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id];
      return {
        selectedIds: next,
        selectedId: next.length > 0 ? next[next.length - 1] : null,
      };
    }),

  selectObjectsRange: (targetId) =>
    set((state) => {
      const anchorIdx = state.objects.findIndex((o) => o.id === state.selectedId);
      const targetIdx = state.objects.findIndex((o) => o.id === targetId);
      if (anchorIdx === -1 || targetIdx === -1) {
        return {
          selectedId: targetId || null,
          selectedIds: targetId ? [targetId] : [],
        };
      }
      const start = Math.min(anchorIdx, targetIdx);
      const end = Math.max(anchorIdx, targetIdx);
      const merged = [...getCurrentSelectedIds(state)];
      for (let i = start; i <= end; i += 1) {
        const oid = state.objects[i].id;
        if (!merged.includes(oid)) {
          merged.push(oid);
        }
      }
      return {
        selectedIds: merged,
        selectedId: targetId,
      };
    }),

  setSelectedIds: (ids) =>
    set((state) => {
      const existing = new Set(state.objects.map((o) => o.id));
      const valid = [];
      for (const id of Array.isArray(ids) ? ids : []) {
        if (id && existing.has(id) && !valid.includes(id)) {
          valid.push(id);
        }
      }
      return {
        selectedIds: valid,
        selectedId: valid.length > 0 ? valid[valid.length - 1] : null,
      };
    }),

  clearSelection: () => set({ selectedId: null, selectedIds: [] }),

  setTransformMode: (mode) => set({ transformMode: mode }),

  setLockFloorY: (lock) => set({ lockFloorY: Boolean(lock) }),

  setSnapEnabled: (enabled) => set({ snapEnabled: Boolean(enabled) }),

  setRenderQuality: (mode) => {
    const next = saveQualityMode(mode);
    set({ renderQuality: next });
  },

  triggerCameraCommand: (type, payload = null) =>
    set((state) => ({
      cameraCommand: { type, payload, seq: state.cameraCommand.seq + 1 },
    })),

  recordUndoSnapshot: () => set((state) => pushUndoSnapshot(state)),

  toggleLightEnabled: (id) =>
    set((state) => {
      const target = state.objects.find(
        (item) => item.id === id && (item.type === 'light' || item.type === 'png_board')
      );
      if (!target) return state;
      return {
        ...pushUndoSnapshot(state),
        ...markCloudDirty(state),
        objects: state.objects.map((item) => {
          if (item.id !== id) return item;
          if (item.type === 'light') {
            return {
              ...item,
              props: {
                ...item.props,
                enabled: item.props?.enabled === false ? true : false,
              },
            };
          }
          if (item.type === 'png_board') {
            const prevLed = item.props?.backlitLed || {};
            return {
              ...item,
              props: {
                ...item.props,
                backlitLed: {
                  color: '#ffbf80',
                  watts: 24,
                  intensity: wattsToIntensity(24, 'backlit_led'),
                  ...prevLed,
                  enabled: !prevLed.enabled,
                  _restorable: false,
                },
              },
            };
          }
          return item;
        }),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  setAllLightsEnabled: (enabled) =>
    set((state) => {
      const nextOn = Boolean(enabled);
      return {
        ...pushUndoSnapshot(state),
        ...markCloudDirty(state),
        objects: state.objects.map((item) => {
          if (item.type === 'light') {
            return {
              ...item,
              props: {
                ...item.props,
                enabled: nextOn,
              },
            };
          }
          if (item.type === 'png_board') {
            const led = item.props?.backlitLed;
            if (!nextOn && led?.enabled) {
              return {
                ...item,
                props: {
                  ...item.props,
                  backlitLed: {
                    ...led,
                    enabled: false,
                    _restorable: true,
                  },
                },
              };
            }
            if (nextOn && led?._restorable) {
              return {
                ...item,
                props: {
                  ...item.props,
                  backlitLed: {
                    ...led,
                    enabled: true,
                    _restorable: false,
                  },
                },
              };
            }
          }
          return item;
        }),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  setAllLightsKelvin: (kelvin, { recordHistory = true } = {}) =>
    set((state) => {
      const k = Math.round(Math.min(KELVIN_MAX, Math.max(KELVIN_MIN, Number(kelvin) || 3200)));
      const color = kelvinToHex(k);
      const historyPatch = recordHistory ? pushUndoSnapshot(state) : {};
      return {
        ...historyPatch,
        ...markCloudDirty(state),
        objects: state.objects.map((item) => {
          if (item.type === 'light') {
            return {
              ...item,
              props: {
                ...item.props,
                kelvin: k,
                color,
              },
            };
          }
          if (
            item.type === 'png_board' &&
            (item.props?.backlitLed?.enabled || item.props?.backlitLed?._restorable)
          ) {
            return {
              ...item,
              props: {
                ...item.props,
                backlitLed: {
                  ...item.props.backlitLed,
                  kelvin: k,
                  color,
                },
              },
            };
          }
          return item;
        }),
        environment: { ...state.environment, lightsKelvin: k, lightsColorMode: 'kelvin' },
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  setAllLightsColor: (color, { recordHistory = true } = {}) =>
    set((state) => {
      const safeColor =
        typeof color === 'string' && /^#[0-9a-f]{3,8}$/i.test(color.trim())
          ? color.trim().toLowerCase()
          : '#ff5ca8';
      const historyPatch = recordHistory ? pushUndoSnapshot(state) : {};
      return {
        ...historyPatch,
        ...markCloudDirty(state),
        objects: state.objects.map((item) => {
          if (item.type === 'light') {
            return {
              ...item,
              props: {
                ...item.props,
                color: safeColor,
                kelvin: null,
              },
            };
          }
          if (
            item.type === 'png_board' &&
            (item.props?.backlitLed?.enabled || item.props?.backlitLed?._restorable)
          ) {
            return {
              ...item,
              props: {
                ...item.props,
                backlitLed: {
                  ...item.props.backlitLed,
                  color: safeColor,
                  kelvin: null,
                },
              },
            };
          }
          return item;
        }),
        environment: {
          ...state.environment,
          lightsColorMode: 'rgb',
          lightsRgbColor: safeColor,
        },
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  addObject: (obj, { select = true } = {}) =>
    set((state) => ({
      ...pushUndoSnapshot(state),
      ...markCloudDirty(state),
      objects: [...state.objects, obj],
      selectedId: select ? obj.id : state.selectedId,
      selectedIds: select ? [obj.id] : state.selectedIds,
      meta: { ...state.meta, updatedAt: new Date().toISOString() },
    })),

  updateObject: (id, patch, { recordHistory = true } = {}) =>
    set((state) => {
      const historyPatch = recordHistory ? pushUndoSnapshot(state) : {};
      return {
        ...historyPatch,
        ...markCloudDirty(state),
        objects: state.objects.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  updateObjectProps: (id, propsPatch, { recordHistory = true } = {}) =>
    set((state) => {
      const historyPatch = recordHistory ? pushUndoSnapshot(state) : {};
      return {
        ...historyPatch,
        ...markCloudDirty(state),
        objects: state.objects.map((item) =>
          item.id === id
            ? { ...item, props: { ...item.props, ...propsPatch } }
            : item
        ),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  moveObjectsByDelta: (ids, deltaCm, { lockFloorY = false, recordHistory = true } = {}) =>
    set((state) => {
      const idSet = new Set(Array.isArray(ids) ? ids : []);
      const [rawDx = 0, rawDy = 0, rawDz = 0] = Array.isArray(deltaCm) ? deltaCm : [0, 0, 0];
      const dx = Number(rawDx) || 0;
      const dy = Number(rawDy) || 0;
      const dz = Number(rawDz) || 0;
      if (idSet.size === 0 || (dx === 0 && dy === 0 && dz === 0)) return state;

      const unlockedMatching = state.objects.filter((o) => idSet.has(o.id) && !o.locked);
      if (unlockedMatching.length === 0) return state;

      const minY = Math.min(...unlockedMatching.map((o) => Number(o.positionCm?.[1]) || 0));
      const effDy = lockFloorY ? 0 : Math.max(-minY, dy);
      if (dx === 0 && effDy === 0 && dz === 0) return state;

      const historyPatch = recordHistory ? pushUndoSnapshot(state) : {};
      return {
        ...historyPatch,
        ...markCloudDirty(state),
        objects: state.objects.map((item) => {
          if (!idSet.has(item.id) || item.locked) return item;
          const nextPos = [
            cleanZero(roundCm((Number(item.positionCm?.[0]) || 0) + dx, 1)),
            cleanZero(Math.max(0, roundCm((Number(item.positionCm?.[1]) || 0) + effDy, 1))),
            cleanZero(roundCm((Number(item.positionCm?.[2]) || 0) + dz, 1)),
          ];
          let nextProps = item.props;
          if (item.type === 'light' && Array.isArray(item.props?.targetCm)) {
            nextProps = {
              ...item.props,
              targetCm: [
                cleanZero(roundCm((Number(item.props.targetCm[0]) || 0) + dx, 1)),
                cleanZero(roundCm((Number(item.props.targetCm[1]) || 0) + effDy, 1)),
                cleanZero(roundCm((Number(item.props.targetCm[2]) || 0) + dz, 1)),
              ],
            };
          }
          return {
            ...item,
            positionCm: nextPos,
            props: nextProps,
          };
        }),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  updateObjectsBatch: (patchesById, { recordHistory = true } = {}) =>
    set((state) => {
      if (
        !patchesById ||
        typeof patchesById !== 'object' ||
        Object.keys(patchesById).length === 0
      ) {
        return state;
      }
      const historyPatch = recordHistory ? pushUndoSnapshot(state) : {};
      return {
        ...historyPatch,
        ...markCloudDirty(state),
        objects: state.objects.map((item) => {
          if (!Object.prototype.hasOwnProperty.call(patchesById, item.id) || !patchesById[item.id]) {
            return item;
          }
          const { propsPatch, ...restPatch } = patchesById[item.id];
          return {
            ...item,
            ...restPatch,
            ...(propsPatch ? { props: { ...item.props, ...propsPatch } } : {}),
          };
        }),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  rotateObjectsAroundCenter: (ids, deltaDegY, { recordHistory = true } = {}) =>
    set((state) => {
      const idSet = new Set(Array.isArray(ids) ? ids : []);
      const deg = Number(deltaDegY) || 0;
      if (idSet.size === 0 || deg === 0) return state;

      const unlockedMatching = state.objects.filter((o) => idSet.has(o.id) && !o.locked);
      if (unlockedMatching.length === 0) return state;

      let sumX = 0;
      let sumZ = 0;
      for (const o of unlockedMatching) {
        sumX += Number(o.positionCm?.[0]) || 0;
        sumZ += Number(o.positionCm?.[2]) || 0;
      }
      const cx = sumX / unlockedMatching.length;
      const cz = sumZ / unlockedMatching.length;
      const rad = (deg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);

      const historyPatch = recordHistory ? pushUndoSnapshot(state) : {};
      return {
        ...historyPatch,
        ...markCloudDirty(state),
        objects: state.objects.map((item) => {
          if (!idSet.has(item.id) || item.locked) return item;
          const ox = Number(item.positionCm?.[0]) || 0;
          const oy = Number(item.positionCm?.[1]) || 0;
          const oz = Number(item.positionCm?.[2]) || 0;
          const rx = ox - cx;
          const rz = oz - cz;
          const nextX = cleanZero(roundCm(cx + rx * cosA + rz * sinA, 1));
          const nextZ = cleanZero(roundCm(cz - rx * sinA + rz * cosA, 1));
          const prevRot = Array.isArray(item.rotationDeg) ? item.rotationDeg : [0, 0, 0];
          const rawRotY = ((Number(prevRot[1]) || 0) + deg) % 360;
          const wrappedRotY = cleanZero(roundCm(rawRotY < 0 ? rawRotY + 360 : rawRotY, 1) % 360);
          return {
            ...item,
            positionCm: [nextX, oy, nextZ],
            rotationDeg: [prevRot[0] || 0, wrappedRotY, prevRot[2] || 0],
          };
        }),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  /**
   * Replace placeholder or existing PNG on a board while keeping exact position, rotation, and scale!
   */
  replaceBoardAsset: (id, assetData, { preserveHeight = true } = {}) =>
    set((state) => {
      const target = state.objects.find((o) => o.id === id && o.type === 'png_board');
      if (!target) return state;
      const aspect = assetData?.aspectRatio || (assetData?.pixelWidth && assetData?.pixelHeight ? assetData.pixelWidth / assetData.pixelHeight : null);
      const nextProps = {
        ...target.props,
        isPlaceholder: false,
        asset: assetData,
      };
      if (aspect && aspect > 0.05 && aspect < 20) {
        if (preserveHeight) {
          nextProps.widthCm = roundCm(target.props.heightCm * aspect, 1);
        } else {
          nextProps.heightCm = roundCm(target.props.widthCm / aspect, 1);
        }
      }
      return {
        ...pushUndoSnapshot(state),
        ...markCloudDirty(state),
        objects: state.objects.map((item) =>
          item.id === id ? { ...item, props: nextProps } : item
        ),
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  /**
   * Apply a color palette to ALL floral objects (or a single floral object) in 1 click
   */
  applyFloralPalette: (palette, targetId = null) =>
    set((state) => ({
      ...pushUndoSnapshot(state),
      ...markCloudDirty(state),
      objects: state.objects.map((item) => {
        if (item.type !== 'floral') return item;
        if (targetId && item.id !== targetId) return item;
        return {
          ...item,
          props: {
            ...item.props,
            primaryColor: palette.primary,
            secondaryColor: palette.secondary,
            accentColor: palette.accent,
            leafColor: palette.leafColor,
          },
        };
      }),
      meta: { ...state.meta, updatedAt: new Date().toISOString() },
    })),

  duplicateObject: (id) =>
    set((state) => {
      const original = state.objects.find((item) => item.id === id);
      if (!original) return state;
      const copy = deepClonePlain(original);
      copy.id = createObjectId(original.type);
      copy.name = `${original.name} (สำเนา)`;
      copy.locked = false;
      copy.positionCm = [
        roundCm((original.positionCm?.[0] || 0) + 25),
        roundCm(original.positionCm?.[1] || 0),
        roundCm((original.positionCm?.[2] || 0) + 15),
      ];
      return {
        ...pushUndoSnapshot(state),
        ...markCloudDirty(state),
        objects: [...state.objects, copy],
        selectedId: copy.id,
        selectedIds: [copy.id],
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  duplicateObjects: (ids) =>
    set((state) => {
      const idSet = new Set(Array.isArray(ids) ? ids : []);
      const originals = state.objects.filter((item) => idSet.has(item.id));
      if (originals.length === 0) return state;
      const copies = originals.map((original) => {
        const copy = deepClonePlain(original);
        copy.id = createObjectId(original.type);
        copy.name = `${original.name} (สำเนา)`;
        copy.locked = false;
        copy.positionCm = [
          cleanZero(roundCm((original.positionCm?.[0] || 0) + 25)),
          cleanZero(roundCm(original.positionCm?.[1] || 0)),
          cleanZero(roundCm((original.positionCm?.[2] || 0) + 15)),
        ];
        return copy;
      });
      const newIds = copies.map((c) => c.id);
      return {
        ...pushUndoSnapshot(state),
        ...markCloudDirty(state),
        objects: [...state.objects, ...copies],
        selectedIds: newIds,
        selectedId: newIds[newIds.length - 1],
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  removeObject: (id) =>
    set((state) => {
      const nextSelectedIds = getCurrentSelectedIds(state).filter((x) => x !== id);
      const nextSelectedId =
        state.selectedId === id
          ? nextSelectedIds.length > 0
            ? nextSelectedIds[nextSelectedIds.length - 1]
            : null
          : state.selectedId;
      return {
        ...pushUndoSnapshot(state),
        ...markCloudDirty(state),
        objects: state.objects.filter((item) => item.id !== id),
        selectedIds: nextSelectedIds,
        selectedId: nextSelectedId,
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  removeObjects: (ids) =>
    set((state) => {
      const idSet = new Set(Array.isArray(ids) ? ids : []);
      if (idSet.size === 0) return state;
      const removableIds = new Set(
        state.objects
          .filter((item) => idSet.has(item.id) && !item.locked)
          .map((item) => item.id)
      );
      if (removableIds.size === 0) return state;
      const nextObjects = state.objects.filter((item) => !removableIds.has(item.id));
      const nextSelectedIds = getCurrentSelectedIds(state).filter((x) => !removableIds.has(x));
      const nextSelectedId =
        state.selectedId && !removableIds.has(state.selectedId)
          ? state.selectedId
          : nextSelectedIds.length > 0
            ? nextSelectedIds[nextSelectedIds.length - 1]
            : null;
      return {
        ...pushUndoSnapshot(state),
        ...markCloudDirty(state),
        objects: nextObjects,
        selectedIds: nextSelectedIds,
        selectedId: nextSelectedId,
        meta: { ...state.meta, updatedAt: new Date().toISOString() },
      };
    }),

  undo: () =>
    set((state) => {
      if (state.undoStack.length === 0) return state;
      const previous = state.undoStack[state.undoStack.length - 1];
      const nextUndo = state.undoStack.slice(0, -1);
      const nextRedo = [...state.redoStack, cloneObjects(state.objects)];
      const selection = syncSelectionWithObjects(previous, state.selectedIds, state.selectedId);
      return {
        ...markCloudDirty(state),
        objects: previous,
        undoStack: nextUndo,
        redoStack: nextRedo,
        ...selection,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.redoStack.length === 0) return state;
      const next = state.redoStack[state.redoStack.length - 1];
      const nextRedo = state.redoStack.slice(0, -1);
      const nextUndo = [...state.undoStack, cloneObjects(state.objects)];
      const selection = syncSelectionWithObjects(next, state.selectedIds, state.selectedId);
      return {
        ...markCloudDirty(state),
        objects: next,
        undoStack: nextUndo,
        redoStack: nextRedo,
        ...selection,
      };
    }),

  loadTemplate: (templateId, options = {}) => {
    const tpl = buildStarterTemplate(templateId);
    const preserveIdentity = Boolean(options?.preserveIdentity);
    set((state) => {
      const keepCloud = preserveIdentity && Boolean(state.cloudMeta?.id);
      return {
        meta: keepCloud
          ? { ...state.meta, updatedAt: new Date().toISOString() }
          : tpl.meta,
        environment: tpl.environment,
        colorPalette: tpl.colorPalette,
        objects: tpl.objects,
        cloudMeta: keepCloud
          ? { ...state.cloudMeta, syncStatus: 'dirty' }
          : {
              id: null,
              version: 1,
              thumbnailDriveId: null,
              syncStatus: 'local',
              lastSyncedAt: null,
            },
        selectedId: null,
        selectedIds: [],
        undoStack: [],
        redoStack: [],
        cameraCommand: { type: 'fit', seq: state.cameraCommand.seq + 1 },
      };
    });
  },

  exportSceneJson: () => {
    const { meta, environment, colorPalette, objects } = get();
    return {
      schemaVersion: 1,
      meta,
      environment,
      colorPalette,
      objects,
    };
  },

  importSceneJson: (sceneData, options = {}) => {
    if (!sceneData || !Array.isArray(sceneData.objects)) {
      throw new Error('ไฟล์โปรเจกต์ไม่ถูกต้อง');
    }
    set((state) => {
      const nextCloudMeta =
        options && options.cloudMeta && typeof options.cloudMeta === 'object'
          ? {
              id: null,
              version: 1,
              thumbnailDriveId: null,
              syncStatus: 'local',
              lastSyncedAt: null,
              ...options.cloudMeta,
            }
          : state.cloudMeta?.syncStatus === 'synced'
            ? { ...state.cloudMeta, syncStatus: 'dirty' }
            : state.cloudMeta;

      const incomingMeta = sceneData.meta && typeof sceneData.meta === 'object' ? sceneData.meta : {};
      const nextMeta = {
        sceneCode: '0001',
        title: 'แบบจำลอง 3D',
        linkedProjectId: null,
        projectId: null,
        unit: 'cm',
        ...incomingMeta,
        updatedAt: new Date().toISOString(),
      };

      return {
        meta: nextMeta,
        environment: { ...state.environment, ...(sceneData.environment || {}) },
        colorPalette: Array.isArray(sceneData.colorPalette) ? sceneData.colorPalette : state.colorPalette,
        objects: cloneObjects(sceneData.objects),
        cloudMeta: nextCloudMeta,
        selectedId: null,
        selectedIds: [],
        undoStack: [],
        redoStack: [],
        cameraCommand: { type: 'fit', seq: state.cameraCommand.seq + 1 },
      };
    });
  },

  saveDraftToLocal: () => {
    if (typeof window === 'undefined') return false;
    try {
      const payload = get().exportSceneJson();
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  },
}));
