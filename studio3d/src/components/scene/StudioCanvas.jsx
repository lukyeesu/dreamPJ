import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, TransformControls } from '@react-three/drei';
import {
  cmToM,
  degToRad,
  mToCm,
  radToDeg,
  roundCm,
} from '../../constants/studioCatalog.js';
import { useSceneStore } from '../../store/useSceneStore.js';
import { applySmartSnap, getSceneBoundsCm } from '../../engine/snapEngine.js';
import { computeCameraPoseForView } from '../../engine/exportStudioImage.js';
import {
  CATALOG_DRAG_MIME,
  buildCatalogObject,
  clearActiveCatalogDrag,
  getActiveCatalogDrag,
  getCatalogItemMeta,
} from '../../utils/catalogItems.js';
import { detectPortableDevice, resolveRenderProfile } from '../../utils/renderQuality.js';

import StudioEnvironment from './StudioEnvironment.jsx';
import PngBoardMesh from './PngBoardMesh.jsx';
import PrimitiveMesh from './PrimitiveMesh.jsx';
import MoneyCakeMesh from './MoneyCakeMesh.jsx';
import FloralClusterMesh from './FloralClusterMesh.jsx';
import LightFixtureMesh from './LightFixtureMesh.jsx';
import DimensionGuides from './DimensionGuides.jsx';

function getSceneBoundsM(objects) {
  const b = getSceneBoundsCm(objects);
  return {
    minX: cmToM(b.minX),
    maxX: cmToM(b.maxX),
    minY: cmToM(b.minY),
    maxY: cmToM(b.maxY),
    minZ: cmToM(b.minZ),
    maxZ: cmToM(b.maxZ),
  };
}

/**
 * Handles smooth responsive camera view commands (fit, front, leftIso, rightIso, top, iso)
 * and registers the export bridge onto `exportBridgeRef`.
 */
function CameraAndExportController({ orbitRef, exportBridgeRef, floorRaycastRef }) {
  const { gl, scene, camera, size, setFrameloop, invalidate } = useThree();
  const cameraCommand = useSceneStore((s) => s.cameraCommand);

  const animRef = useRef({
    active: false,
    targetPos: new THREE.Vector3(),
    targetLookAt: new THREE.Vector3(),
  });
  const lastSeqRef = useRef(0);

  const raycastFloorFromClientPoint = useCallback(
    (clientX, clientY) => {
      const dom = gl?.domElement;
      if (!dom) return null;
      const rect = dom.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;

      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);

      const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hit = new THREE.Vector3();
      const intersected = raycaster.ray.intersectPlane(floorPlane, hit);
      if (!intersected || !Number.isFinite(hit.x) || !Number.isFinite(hit.z)) {
        return null;
      }
      if (hit.length() > 14) {
        return null;
      }

      let xCm = mToCm(hit.x);
      let zCm = mToCm(hit.z);

      const { snapEnabled, gridStepCm } = useSceneStore.getState();
      if (snapEnabled && gridStepCm > 0) {
        xCm = Math.round(xCm / gridStepCm) * gridStepCm;
        zCm = Math.round(zCm / gridStepCm) * gridStepCm;
      }

      xCm = Math.max(-650, Math.min(650, xCm));
      zCm = Math.max(-380, Math.min(550, zCm));

      return [roundCm(xCm, 1), 0, roundCm(zCm, 1)];
    },
    [gl, camera]
  );

  // Register floor raycaster ref for catalog drag-and-drop
  useEffect(() => {
    if (!floorRaycastRef) return undefined;
    floorRaycastRef.current = raycastFloorFromClientPoint;
    return () => {
      if (floorRaycastRef) {
        floorRaycastRef.current = null;
      }
    };
  }, [floorRaycastRef, raycastFloorFromClientPoint]);

  // Register live Three.js references for ExportModal & VideoStudioOverlay
  useEffect(() => {
    if (!exportBridgeRef) return undefined;
    exportBridgeRef.current = {
      gl,
      scene,
      camera,
      invalidate,
      get controls() {
        return orbitRef.current;
      },
      raycastFloorFromClientPoint,
      getBoundsM: () => getSceneBoundsM(useSceneStore.getState().objects),
      getCurrentCameraPose: () => {
        const p = camera.position;
        const t = orbitRef.current?.target;
        return {
          position: [p.x, p.y, p.z],
          target: t ? [t.x, t.y, t.z] : [0, 1, 0],
          fov: camera.fov || 42,
        };
      },
      setCameraPose: ({ position, target, fov } = {}) => {
        animRef.current.active = false;
        if (Array.isArray(position) && position.length >= 3) {
          camera.position.set(
            Number(position[0]) || 0,
            Number(position[1]) || 0,
            Number(position[2]) || 0
          );
        }
        if (Number.isFinite(Number(fov)) && camera.fov !== Number(fov)) {
          camera.fov = Number(fov);
          camera.updateProjectionMatrix();
        }
        if (Array.isArray(target) && target.length >= 3) {
          const tx = Number(target[0]) || 0;
          const ty = Number(target[1]) || 0;
          const tz = Number(target[2]) || 0;
          if (orbitRef.current?.target) {
            orbitRef.current.target.set(tx, ty, tz);
            orbitRef.current.update();
          } else {
            camera.lookAt(tx, ty, tz);
          }
        }
        invalidate();
      },
      setVideoControlLock: (locked) => {
        if (locked) {
          animRef.current.active = false;
        }
        if (orbitRef.current) {
          orbitRef.current.enabled = !locked;
        }
      },
      setFrameloop: (mode) => {
        if (mode === 'never') {
          animRef.current.active = false;
        }
        setFrameloop(mode);
        if (mode !== 'never') {
          invalidate();
        }
      },
    };
    return () => {
      if (exportBridgeRef) {
        exportBridgeRef.current = null;
      }
    };
  }, [
    exportBridgeRef,
    gl,
    scene,
    camera,
    orbitRef,
    raycastFloorFromClientPoint,
    setFrameloop,
    invalidate,
  ]);

  // Cancel smooth camera lerp whenever the user manually orbits/zooms & request frames on demand
  useEffect(() => {
    const controls = orbitRef.current;
    if (!controls) return undefined;
    const handleStart = () => {
      animRef.current.active = false;
    };
    const handleChange = () => {
      invalidate();
    };
    controls.addEventListener('start', handleStart);
    controls.addEventListener('change', handleChange);
    return () => {
      controls.removeEventListener('start', handleStart);
      controls.removeEventListener('change', handleChange);
    };
  }, [orbitRef, invalidate]);

  // Consume cameraCommand from store and adapt automatically to current viewport aspect (PC / Mobile)
  useEffect(() => {
    if (!cameraCommand || cameraCommand.seq === lastSeqRef.current) return;
    const isInitial = lastSeqRef.current === 0;
    lastSeqRef.current = cameraCommand.seq;

    const objects = useSceneStore.getState().objects;
    const boundsM = getSceneBoundsM(objects);
    const aspect = size.width / Math.max(1, size.height);
    const fovDeg = camera.fov || 42;
    const pose = computeCameraPoseForView(cameraCommand.type || 'fit', boundsM, aspect, fovDeg);

    if (isInitial) {
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      if (orbitRef.current) {
        orbitRef.current.target.set(pose.target[0], pose.target[1], pose.target[2]);
        orbitRef.current.update();
      } else {
        camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      }
      animRef.current.active = false;
    } else {
      animRef.current.targetPos.set(pose.position[0], pose.position[1], pose.position[2]);
      animRef.current.targetLookAt.set(pose.target[0], pose.target[1], pose.target[2]);
      animRef.current.active = true;
    }
    invalidate();
  }, [cameraCommand, camera, orbitRef, size.width, size.height, invalidate]);

  useFrame((_, delta) => {
    if (!animRef.current.active) return;
    const step = 1 - Math.exp(-Math.min(delta, 0.05) * 9);
    camera.position.lerp(animRef.current.targetPos, step);

    if (orbitRef.current) {
      orbitRef.current.target.lerp(animRef.current.targetLookAt, step);
      orbitRef.current.update();
    } else {
      camera.lookAt(animRef.current.targetLookAt);
    }

    const posDist = camera.position.distanceTo(animRef.current.targetPos);
    const targetDist = orbitRef.current
      ? orbitRef.current.target.distanceTo(animRef.current.targetLookAt)
      : 0;

    if (posDist < 0.008 && targetDist < 0.008) {
      camera.position.copy(animRef.current.targetPos);
      if (orbitRef.current) {
        orbitRef.current.target.copy(animRef.current.targetLookAt);
        orbitRef.current.update();
      }
      animRef.current.active = false;
      invalidate();
      return;
    }

    invalidate();
  });

  return null;
}

function wrapDeg360(deg) {
  const wrapped = (((Number(deg) || 0) % 360) + 360) % 360;
  const rounded = roundCm(wrapped, 1);
  return rounded >= 360 ? 0 : rounded;
}

function snapDeg45(deg) {
  return wrapDeg360(Math.round((Number(deg) || 0) / 45) * 45);
}

function getObjectPivotOffsetLocalM(obj) {
  if (!obj) return 0;
  switch (obj.type) {
    case 'png_board':
      return cmToM(obj.props?.heightCm || 180) * 0.5;
    case 'primitive':
      return obj.props?.shape === 'carpet'
        ? 0.02
        : cmToM(obj.props?.heightCm || 80) * 0.5;
    case 'money_cake': {
      const totalHeightCm = (obj.props?.tiers || []).reduce(
        (acc, t) => acc + (Number(t.heightCm) || 0),
        0
      );
      return cmToM(totalHeightCm) * 0.5;
    }
    case 'floral':
      return cmToM(obj.props?.heightCm || 48) * 0.5;
    case 'light':
      return 0;
    default:
      return 0.4;
  }
}

function DropTargetRing({ positionCm }) {
  if (!Array.isArray(positionCm) || positionCm.length < 3) return null;
  const noRaycast = () => null;
  return (
    <group
      name="studio-drop-target-ring"
      position={[cmToM(positionCm[0]), 0.012, cmToM(positionCm[2])]}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <ringGeometry args={[0.3, 0.38, 32]} />
        <meshBasicMaterial color="#a78bfa" transparent opacity={0.9} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <circleGeometry args={[0.3, 32]} />
        <meshBasicMaterial color="#8b5cf6" transparent opacity={0.18} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <circleGeometry args={[0.04, 16]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.95} depthWrite={false} />
      </mesh>
    </group>
  );
}

/**
 * Renders all visible scene objects + smart-snapping TransformControls for the active selection.
 */
function SceneContent({
  orbitRef,
  exportBridgeRef,
  floorRaycastRef,
  dropPreview,
  isMobile,
  isDraggingRef,
  isShiftDown,
  shiftDownRef,
  renderProfile,
}) {
  const { gl, invalidate } = useThree();
  const objects = useSceneStore((s) => s.objects);
  const environment = useSceneStore((s) => s.environment);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedIds = useSceneStore((s) => s.selectedIds);
  const transformMode = useSceneStore((s) => s.transformMode);
  const lockFloorY = useSceneStore((s) => s.lockFloorY);
  const snapEnabled = useSceneStore((s) => s.snapEnabled);
  const gridStepCm = useSceneStore((s) => s.gridStepCm);
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelectObject = useSceneStore((s) => s.toggleSelectObject);
  const updateObject = useSceneStore((s) => s.updateObject);
  const updateObjectProps = useSceneStore((s) => s.updateObjectProps);
  const updateObjectsBatch = useSceneStore((s) => s.updateObjectsBatch);

  const activeSelectedIds = useMemo(
    () =>
      Array.isArray(selectedIds) && selectedIds.length > 0
        ? selectedIds
        : selectedId
          ? [selectedId]
          : [],
    [selectedIds, selectedId]
  );
  const selectedIdSet = useMemo(() => new Set(activeSelectedIds), [activeSelectedIds]);
  const movableSelected = useMemo(
    () => objects.filter((o) => selectedIdSet.has(o.id) && o.visible !== false && !o.locked),
    [objects, selectedIdSet]
  );
  const isMultiSelect = movableSelected.length > 1;

  const transformRef = useRef(null);
  const groupRefsMap = useRef(new Map());
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const isMultiSelectRef = useRef(isMultiSelect);
  isMultiSelectRef.current = isMultiSelect;
  const movableSelectedRef = useRef(movableSelected);
  movableSelectedRef.current = movableSelected;

  const pendingPatchRef = useRef(null);
  const pivotStateRef = useRef({ offsetLocal: new THREE.Vector3(0, 0, 0) });
  const groupDragStartRef = useRef(null);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [rotatePivotGroup, setRotatePivotGroup] = useState(null);
  const [groupPivotGroup, setGroupPivotGroup] = useState(null);

  const rotatePivotRef = useCallback((node) => {
    setRotatePivotGroup((prev) => (prev === node ? prev : node));
  }, []);

  const groupPivotRef = useCallback((node) => {
    setGroupPivotGroup((prev) => (prev === node ? prev : node));
  }, []);

  const registerGroupRef = useCallback((id, node) => {
    if (node) {
      groupRefsMap.current.set(id, node);
      if (id === selectedIdRef.current) {
        setSelectedGroup((prev) => (prev === node ? prev : node));
      }
    } else {
      groupRefsMap.current.delete(id);
      if (id === selectedIdRef.current) {
        setSelectedGroup(null);
      }
    }
  }, []);

  const selectedObj = useMemo(
    () => objects.find((item) => item.id === selectedId) || null,
    [objects, selectedId]
  );

  const shadowSpotLightIds = useMemo(() => {
    const limit = Math.max(0, Number(renderProfile?.maxShadowSpotLights ?? 4));
    const ids = new Set();
    if (limit === 0) return ids;
    for (const obj of objects) {
      if (ids.size >= limit) break;
      if (
        obj &&
        obj.visible !== false &&
        obj.type === 'light' &&
        obj.props?.enabled !== false &&
        obj.props?.lightType === 'overhead_spot'
      ) {
        ids.add(obj.id);
      }
    }
    return ids;
  }, [objects, renderProfile]);

  useEffect(() => {
    if (gl?.shadowMap) {
      gl.shadowMap.needsUpdate = true;
    }
    invalidate();
  }, [objects, environment, renderProfile, gl, invalidate]);

  // Sync active Three.js Group reference when selection or mode changes
  useEffect(() => {
    if (!selectedId) {
      setSelectedGroup(null);
      return;
    }
    const node = groupRefsMap.current.get(selectedId) || null;
    setSelectedGroup(node);
  }, [selectedId, transformMode, objects.length]);

  // Sync centered rotate pivot group whenever selection, object transform/size, or mode changes
  useEffect(() => {
    if (isDraggingRef.current) return;
    if (transformMode !== 'rotate' || !selectedObj || !rotatePivotGroup) return;

    const pos = selectedObj.positionCm || [0, 0, 0];
    const rot = selectedObj.rotationDeg || [0, 0, 0];
    const origPos = new THREE.Vector3(cmToM(pos[0]), cmToM(pos[1]), cmToM(pos[2]));
    const origQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(degToRad(rot[0]), degToRad(rot[1]), degToRad(rot[2]), 'XYZ')
    );
    const offsetLocal = new THREE.Vector3(0, getObjectPivotOffsetLocalM(selectedObj), 0);

    rotatePivotGroup.position.copy(origPos).add(offsetLocal.clone().applyQuaternion(origQuat));
    rotatePivotGroup.quaternion.copy(origQuat);
    rotatePivotGroup.scale.set(1, 1, 1);
    rotatePivotGroup.updateMatrixWorld();

    pivotStateRef.current = { offsetLocal };
    if (gl?.shadowMap) gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [transformMode, selectedObj, selectedGroup, rotatePivotGroup, isDraggingRef, gl, invalidate]);

  // Sync centered group pivot whenever multi-selection, transforms, or mode change
  useEffect(() => {
    if (isDraggingRef.current) return;
    if (!isMultiSelect || !groupPivotGroup) return;

    const avgX =
      movableSelected.reduce((acc, o) => acc + cmToM(o.positionCm?.[0] || 0), 0) /
      movableSelected.length;
    const avgZ =
      movableSelected.reduce((acc, o) => acc + cmToM(o.positionCm?.[2] || 0), 0) /
      movableSelected.length;
    const centerY =
      transformMode === 'rotate'
        ? movableSelected.reduce(
            (acc, o) => acc + cmToM(o.positionCm?.[1] || 0) + getObjectPivotOffsetLocalM(o),
            0
          ) / movableSelected.length
        : Math.min(...movableSelected.map((o) => cmToM(o.positionCm?.[1] || 0)));

    groupPivotGroup.position.set(avgX, centerY, avgZ);
    groupPivotGroup.quaternion.set(0, 0, 0, 1);
    groupPivotGroup.scale.set(1, 1, 1);
    groupPivotGroup.updateMatrixWorld();
    if (gl?.shadowMap) gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [isMultiSelect, transformMode, movableSelected, groupPivotGroup, isDraggingRef, gl, invalidate]);

  const activeControlObject = isMultiSelect
    ? groupPivotGroup
    : transformMode === 'rotate'
      ? rotatePivotGroup
      : selectedGroup;

  const canAttachTransform = isMultiSelect
    ? Boolean((transformMode === 'translate' || transformMode === 'rotate') && groupPivotGroup)
    : Boolean(
        selectedObj &&
          selectedObj.visible !== false &&
          !selectedObj.locked &&
          transformMode !== 'orbit' &&
          !(transformMode === 'scale' && selectedObj.type === 'light') &&
          selectedGroup &&
          activeControlObject
      );

  // Commit final transform to Zustand store with 1 clean Undo history snapshot on drag end
  const commitPendingTransform = useCallback(() => {
    const pending = pendingPatchRef.current;
    pendingPatchRef.current = null;
    if (pending) {
      if (pending.kind === 'batch') {
        updateObjectsBatch(pending.patchesById, { recordHistory: true });
        groupDragStartRef.current = null;
        if (groupPivotGroup) {
          groupPivotGroup.quaternion.set(0, 0, 0, 1);
          groupPivotGroup.updateMatrixWorld();
        }
      } else if (pending.kind === 'scale') {
        if (selectedGroup) {
          selectedGroup.scale.set(1, 1, 1);
        }
        updateObjectProps(pending.id, pending.propsPatch, { recordHistory: true });
      } else {
        updateObject(pending.id, pending.patch, { recordHistory: true });
        if (
          transformMode === 'rotate' &&
          rotatePivotGroup &&
          pending.patch?.positionCm &&
          pending.patch?.rotationDeg
        ) {
          const [px, py, pz] = pending.patch.positionCm;
          const [rx, ry, rz] = pending.patch.rotationDeg;
          const committedPos = new THREE.Vector3(cmToM(px), cmToM(py), cmToM(pz));
          const committedQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(degToRad(rx), degToRad(ry), degToRad(rz), 'XYZ')
          );
          const offsetLocal = pivotStateRef.current?.offsetLocal || new THREE.Vector3();
          rotatePivotGroup.position
            .copy(committedPos)
            .add(offsetLocal.clone().applyQuaternion(committedQuat));
          rotatePivotGroup.quaternion.copy(committedQuat);
          rotatePivotGroup.scale.set(1, 1, 1);
          rotatePivotGroup.updateMatrixWorld();
        }
      }
    } else {
      groupDragStartRef.current = null;
    }
    if (orbitRef.current) {
      orbitRef.current.enabled = true;
    }
    if (gl?.shadowMap) gl.shadowMap.needsUpdate = true;
    invalidate();
    // Defer clearing drag flag slightly so pointerMissed doesn't deselect on release
    window.setTimeout(() => {
      isDraggingRef.current = false;
    }, 60);
  }, [
    updateObject,
    updateObjectProps,
    updateObjectsBatch,
    selectedGroup,
    transformMode,
    rotatePivotGroup,
    groupPivotGroup,
    orbitRef,
    isDraggingRef,
    gl,
    invalidate,
  ]);

  // Pause OrbitControls automatically while dragging TransformControls (mouse + touch)
  useEffect(() => {
    const tc = transformRef.current;
    if (!tc) return undefined;

    const handleDraggingChanged = (event) => {
      const dragging = Boolean(event.value);
      if (dragging) {
        isDraggingRef.current = true;
        if (isMultiSelectRef.current && groupPivotGroup) {
          groupDragStartRef.current = {
            pivotStartPos: groupPivotGroup.position.clone(),
            items: movableSelectedRef.current.map((o) => ({
              id: o.id,
              type: o.type,
              startPosM: new THREE.Vector3(
                cmToM(o.positionCm?.[0] || 0),
                cmToM(o.positionCm?.[1] || 0),
                cmToM(o.positionCm?.[2] || 0)
              ),
              startQuat: new THREE.Quaternion().setFromEuler(
                new THREE.Euler(
                  degToRad(o.rotationDeg?.[0] || 0),
                  degToRad(o.rotationDeg?.[1] || 0),
                  degToRad(o.rotationDeg?.[2] || 0),
                  'XYZ'
                )
              ),
              origTargetCm: Array.isArray(o.props?.targetCm) ? [...o.props.targetCm] : null,
            })),
          };
        }
        if (orbitRef.current) {
          orbitRef.current.enabled = false;
        }
      } else {
        commitPendingTransform();
      }
    };

    tc.addEventListener('dragging-changed', handleDraggingChanged);
    return () => {
      tc.removeEventListener('dragging-changed', handleDraggingChanged);
      isDraggingRef.current = false;
      if (orbitRef.current) {
        orbitRef.current.enabled = true;
      }
    };
  }, [canAttachTransform, groupPivotGroup, orbitRef, isDraggingRef, commitPendingTransform]);

  // Apply live floor clamping & smart snapping directly to Three.js Group during drag
  const handleObjectChange = useCallback(() => {
    if (isMultiSelect) {
      const start = groupDragStartRef.current;
      const pivot = groupPivotGroup;
      if (!start || !pivot) return;

      if (transformMode === 'translate') {
        let dx = pivot.position.x - start.pivotStartPos.x;
        let dy = lockFloorY ? 0 : pivot.position.y - start.pivotStartPos.y;
        let dz = pivot.position.z - start.pivotStartPos.z;

        if (snapEnabled && gridStepCm > 0) {
          dx = cmToM(Math.round(mToCm(dx) / gridStepCm) * gridStepCm);
          dz = cmToM(Math.round(mToCm(dz) / gridStepCm) * gridStepCm);
        }

        const minStartY = Math.min(...start.items.map((it) => it.startPosM.y));
        if (minStartY + dy < 0) dy = -minStartY;

        pivot.position.set(
          start.pivotStartPos.x + dx,
          start.pivotStartPos.y + dy,
          start.pivotStartPos.z + dz
        );

        const patchesById = {};
        const dxCm = roundCm(mToCm(dx), 1);
        const dyCm = roundCm(mToCm(dy), 1);
        const dzCm = roundCm(mToCm(dz), 1);

        for (const item of start.items) {
          const nx = item.startPosM.x + dx;
          const ny = Math.max(0, item.startPosM.y + dy);
          const nz = item.startPosM.z + dz;
          const node = groupRefsMap.current.get(item.id);
          if (node) node.position.set(nx, ny, nz);
          const patch = {
            positionCm: [
              roundCm(mToCm(nx), 1),
              roundCm(mToCm(ny), 1),
              roundCm(mToCm(nz), 1),
            ],
          };
          if (item.origTargetCm) {
            patch.propsPatch = {
              targetCm: [
                roundCm(item.origTargetCm[0] + dxCm, 1),
                roundCm(item.origTargetCm[1] + dyCm, 1),
                roundCm(item.origTargetCm[2] + dzCm, 1),
              ],
            };
          }
          patchesById[item.id] = patch;
        }
        pendingPatchRef.current = { kind: 'batch', patchesById };
      } else if (transformMode === 'rotate') {
        const deltaQuat = pivot.quaternion.clone();
        const useSnap45 = Boolean(shiftDownRef?.current);
        const patchesById = {};

        for (const item of start.items) {
          const rel = item.startPosM
            .clone()
            .sub(start.pivotStartPos)
            .applyQuaternion(deltaQuat);
          const newPosM = start.pivotStartPos.clone().add(rel);
          if (newPosM.y < 0) newPosM.y = 0;
          const newQuat = deltaQuat.clone().multiply(item.startQuat);
          const node = groupRefsMap.current.get(item.id);
          if (node) {
            node.position.copy(newPosM);
            node.quaternion.copy(newQuat);
          }
          const euler = new THREE.Euler().setFromQuaternion(newQuat, 'XYZ');
          const rx = radToDeg(euler.x);
          const ry = radToDeg(euler.y);
          const rz = radToDeg(euler.z);
          patchesById[item.id] = {
            positionCm: [
              roundCm(mToCm(newPosM.x), 1),
              roundCm(mToCm(newPosM.y), 1),
              roundCm(mToCm(newPosM.z), 1),
            ],
            rotationDeg: useSnap45
              ? [snapDeg45(rx), snapDeg45(ry), snapDeg45(rz)]
              : [wrapDeg360(rx), wrapDeg360(ry), wrapDeg360(rz)],
          };
        }
        pendingPatchRef.current = { kind: 'batch', patchesById };
      }
      if (gl?.shadowMap) gl.shadowMap.needsUpdate = true;
      invalidate();
      return;
    }

    if (!selectedGroup || !selectedObj) return;

    if (transformMode === 'translate') {
      const candidateCm = [
        mToCm(selectedGroup.position.x),
        mToCm(selectedGroup.position.y),
        mToCm(selectedGroup.position.z),
      ];
      const snappedCm = applySmartSnap(selectedObj, candidateCm, objects, {
        lockFloorY,
        snapEnabled,
        gridStepCm,
      });

      selectedGroup.position.set(
        cmToM(snappedCm[0]),
        cmToM(snappedCm[1]),
        cmToM(snappedCm[2])
      );

      pendingPatchRef.current = {
        id: selectedObj.id,
        patch: { positionCm: snappedCm },
      };
    } else if (transformMode === 'rotate') {
      const pivot = rotatePivotGroup;
      if (!pivot) return;
      const offsetLocal = pivotStateRef.current?.offsetLocal || new THREE.Vector3();

      // Rotate selectedGroup around the centered pivot in quaternion space
      // without overwriting pivot.rotation mid-drag (prevents gimbal flipping).
      selectedGroup.quaternion.copy(pivot.quaternion);
      const newPos = pivot.position
        .clone()
        .sub(offsetLocal.clone().applyQuaternion(pivot.quaternion));
      if (newPos.y < 0) newPos.y = 0;
      selectedGroup.position.copy(newPos);

      const useSnap45 = Boolean(shiftDownRef?.current);
      const rx = radToDeg(selectedGroup.rotation.x);
      const ry = radToDeg(selectedGroup.rotation.y);
      const rz = radToDeg(selectedGroup.rotation.z);
      pendingPatchRef.current = {
        id: selectedObj.id,
        patch: {
          positionCm: [
            roundCm(mToCm(newPos.x), 1),
            roundCm(mToCm(newPos.y), 1),
            roundCm(mToCm(newPos.z), 1),
          ],
          rotationDeg: useSnap45
            ? [snapDeg45(rx), snapDeg45(ry), snapDeg45(rz)]
            : [wrapDeg360(rx), wrapDeg360(ry), wrapDeg360(rz)],
        },
      };
    } else if (transformMode === 'scale') {
      const sx = Math.max(0.15, Math.min(6, Math.abs(selectedGroup.scale.x || 1)));
      const sy = Math.max(0.15, Math.min(6, Math.abs(selectedGroup.scale.y || 1)));
      const sz = Math.max(0.15, Math.min(6, Math.abs(selectedGroup.scale.z || 1)));
      selectedGroup.scale.set(sx, sy, sz);

      const p = selectedObj.props || {};
      let propsPatch = null;

      if (selectedObj.type === 'png_board') {
        propsPatch = {
          widthCm: Math.max(10, Math.min(800, roundCm((Number(p.widthCm) || 100) * sx, 1))),
          heightCm: Math.max(10, Math.min(500, roundCm((Number(p.heightCm) || 180) * sy, 1))),
        };
      } else if (selectedObj.type === 'floral') {
        const avgScale = Math.cbrt(sx * sy * sz);
        propsPatch = {
          widthCm: Math.max(10, Math.min(350, roundCm((Number(p.widthCm) || 55) * sx, 1))),
          heightCm: Math.max(10, Math.min(280, roundCm((Number(p.heightCm) || 48) * sy, 1))),
          depthCm: Math.max(10, Math.min(200, roundCm((Number(p.depthCm) || 42) * sz, 1))),
          bloomScale: Math.max(0.45, Math.min(2.2, roundCm((Number(p.bloomScale) || 1) * avgScale, 2))),
        };
      } else if (selectedObj.type === 'primitive') {
        const shape = p.shape || 'box';
        if (shape === 'cylinder') {
          const radial = (sx + sz) / 2;
          propsPatch = {
            diameterCm: Math.max(8, Math.min(400, roundCm((Number(p.diameterCm) || 50) * radial, 1))),
            heightCm: Math.max(5, Math.min(400, roundCm((Number(p.heightCm) || 75) * sy, 1))),
          };
        } else if (shape === 'carpet') {
          propsPatch = {
            widthCm: Math.max(40, Math.min(1000, roundCm((Number(p.widthCm) || 400) * sx, 1))),
            depthCm: Math.max(30, Math.min(600, roundCm((Number(p.depthCm) || 140) * sz, 1))),
          };
        } else {
          propsPatch = {
            widthCm: Math.max(10, Math.min(800, roundCm((Number(p.widthCm) || 80) * sx, 1))),
            heightCm: Math.max(10, Math.min(500, roundCm((Number(p.heightCm) || 100) * sy, 1))),
            depthCm: Math.max(2, Math.min(500, roundCm((Number(p.depthCm) || 40) * sz, 1))),
          };
        }
      } else if (selectedObj.type === 'money_cake') {
        const radial = (sx + sz) / 2;
        const tiers = Array.isArray(p.tiers) ? p.tiers : [];
        propsPatch = {
          tiers: tiers.map((t) => ({
            ...t,
            diameterCm: Math.max(10, Math.min(160, roundCm((Number(t.diameterCm) || 30) * radial, 1))),
            heightCm: Math.max(6, Math.min(60, roundCm((Number(t.heightCm) || 15) * sy, 1))),
          })),
        };
      }

      if (propsPatch) {
        pendingPatchRef.current = {
          kind: 'scale',
          id: selectedObj.id,
          propsPatch,
        };
      }
    }
    if (gl?.shadowMap) gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [
    isMultiSelect,
    groupPivotGroup,
    selectedGroup,
    rotatePivotGroup,
    selectedObj,
    transformMode,
    objects,
    lockFloorY,
    snapEnabled,
    gridStepCm,
    shiftDownRef,
    gl,
    invalidate,
  ]);

  const handleSelect = useCallback(
    (id) => {
      if (shiftDownRef?.current) {
        toggleSelectObject(id);
      } else {
        selectObject(id);
      }
    },
    [selectObject, toggleSelectObject, shiftDownRef]
  );

  return (
    <>
      <StudioEnvironment renderProfile={renderProfile} />

      {/* Scene object dispatcher */}
      {objects.map((obj) => {
        if (!obj || obj.visible === false) return null;
        const isSelected = selectedIdSet.has(obj.id);
        const commonProps = {
          obj,
          isSelected,
          onSelect: handleSelect,
          registerGroupRef,
        };

        switch (obj.type) {
          case 'png_board':
            return <PngBoardMesh key={obj.id} {...commonProps} />;
          case 'primitive':
            return <PrimitiveMesh key={obj.id} {...commonProps} />;
          case 'money_cake':
            return <MoneyCakeMesh key={obj.id} {...commonProps} />;
          case 'floral':
            return <FloralClusterMesh key={obj.id} {...commonProps} />;
          case 'light':
            return (
              <LightFixtureMesh
                key={obj.id}
                {...commonProps}
                canCastShadow={shadowSpotLightIds.has(obj.id)}
              />
            );
          default:
            return null;
        }
      })}

      {/* Persistent visual-center pivot used for centered 360° rotation */}
      <group ref={rotatePivotRef} name="studio-rotate-pivot" />

      {/* Persistent group pivot used for multi-select translate & rotate */}
      <group ref={groupPivotRef} name="studio-group-pivot" />

      <DimensionGuides />

      {dropPreview?.positionCm ? (
        <DropTargetRing positionCm={dropPreview.positionCm} />
      ) : null}

      {/* Interactive TransformControls attached to active unlocked object */}
      {canAttachTransform && (
        <TransformControls
          ref={transformRef}
          object={activeControlObject}
          mode={transformMode}
          space={transformMode === 'scale' ? 'local' : 'world'}
          size={
            transformMode === 'rotate'
              ? isMobile
                ? 1.15
                : 1.02
              : isMobile
              ? 0.95
              : 0.78
          }
          rotationSnap={transformMode === 'rotate' && isShiftDown ? degToRad(45) : null}
          showY={
            transformMode === 'rotate'
              ? true
              : transformMode === 'scale'
              ? !(selectedObj?.type === 'primitive' && selectedObj?.props?.shape === 'carpet')
              : !lockFloorY
          }
          showX={true}
          showZ={
            transformMode === 'rotate'
              ? true
              : transformMode === 'scale'
              ? selectedObj?.type !== 'png_board'
              : true
          }
          onObjectChange={handleObjectChange}
          onMouseUp={commitPendingTransform}
        />
      )}

      {/* Smooth damped studio orbit controls */}
      <OrbitControls
        ref={orbitRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2 - 0.015}
        minDistance={0.4}
        maxDistance={22}
      />

      {/* Camera framing + export bridge controller */}
      <CameraAndExportController
        orbitRef={orbitRef}
        exportBridgeRef={exportBridgeRef}
        floorRaycastRef={floorRaycastRef}
      />
    </>
  );
}

export default function StudioCanvas({
  exportBridgeRef = null,
  onNotify = null,
  isMobile: isMobileProp = false,
}) {
  const selectObject = useSceneStore((s) => s.selectObject);
  const transformMode = useSceneStore((s) => s.transformMode);
  const setTransformMode = useSceneStore((s) => s.setTransformMode);
  const selectedId = useSceneStore((s) => s.selectedId);
  const selectedIds = useSceneStore((s) => s.selectedIds);
  const renderQuality = useSceneStore((s) => s.renderQuality);
  const activeSelectedCount =
    Array.isArray(selectedIds) && selectedIds.length > 0
      ? selectedIds.length
      : selectedId
        ? 1
        : 0;
  const orbitRef = useRef(null);
  const floorRaycastRef = useRef(null);
  const isDraggingRef = useRef(false);
  const cleanupContextRef = useRef(null);
  const shiftDownRef = useRef(false);

  const [isShiftDown, setIsShiftDown] = useState(false);
  const [isPortable, setIsPortable] = useState(() => detectPortableDevice());
  const isMobile = isPortable || Boolean(isMobileProp);
  const renderProfile = useMemo(
    () => resolveRenderProfile(renderQuality, isPortable),
    [renderQuality, isPortable]
  );
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const [dropPreview, setDropPreview] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleDragEnd = () => {
      setDropPreview(null);
      clearActiveCatalogDrag();
    };
    window.addEventListener('dragend', handleDragEnd);
    return () => {
      window.removeEventListener('dragend', handleDragEnd);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Shift' && !shiftDownRef.current) {
        shiftDownRef.current = true;
        setIsShiftDown(true);
      }
    };
    const onKeyUp = (e) => {
      if (e.key === 'Shift' && shiftDownRef.current) {
        shiftDownRef.current = false;
        setIsShiftDown(false);
      }
    };
    const onBlur = () => {
      if (shiftDownRef.current) {
        shiftDownRef.current = false;
        setIsShiftDown(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleResize = () => {
      setIsPortable(detectPortableDevice());
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    return () => {
      if (cleanupContextRef.current) {
        cleanupContextRef.current();
        cleanupContextRef.current = null;
      }
    };
  }, []);

  const handleCreated = useCallback(({ gl }) => {
    if (gl?.shadowMap) {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
    }
    if (cleanupContextRef.current) {
      cleanupContextRef.current();
    }
    const dom = gl.domElement;
    const onLost = (event) => {
      event.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    dom.addEventListener('webglcontextlost', onLost, false);
    dom.addEventListener('webglcontextrestored', onRestored, false);

    cleanupContextRef.current = () => {
      dom.removeEventListener('webglcontextlost', onLost);
      dom.removeEventListener('webglcontextrestored', onRestored);
    };
  }, []);

  const handlePointerMissed = useCallback(() => {
    if (isDraggingRef.current) return;
    selectObject(null);
  }, [selectObject]);

  const handleRecoverCanvas = useCallback(() => {
    setContextLost(false);
    setCanvasKey((k) => k + 1);
  }, []);

  const getCatalogDragContext = useCallback((e) => {
    const activeDrag = getActiveCatalogDrag();
    const hasCatalogMime = Boolean(
      e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes(CATALOG_DRAG_MIME)
    );
    const isCatalogDrag = Boolean(activeDrag || hasCatalogMime);
    return { activeDrag, hasCatalogMime, isCatalogDrag };
  }, []);

  const handleCanvasDragOver = useCallback(
    (e) => {
      const { activeDrag, isCatalogDrag } = getCatalogDragContext(e);
      if (!isCatalogDrag) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      const posCm = floorRaycastRef.current?.(e.clientX, e.clientY) || null;
      if (!posCm) {
        setDropPreview((prev) => (prev ? null : prev));
        return;
      }
      const id = activeDrag?.id || null;
      const label = activeDrag?.label || 'ชิ้นงาน';
      setDropPreview((prev) => {
        if (
          prev &&
          prev.id === id &&
          prev.positionCm?.[0] === posCm[0] &&
          prev.positionCm?.[2] === posCm[2]
        ) {
          return prev;
        }
        return { id, label, positionCm: posCm };
      });
    },
    [getCatalogDragContext]
  );

  const handleCanvasDragLeave = useCallback((e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDropPreview(null);
    }
  }, []);

  const handleCanvasDrop = useCallback(
    (e) => {
      const { activeDrag, isCatalogDrag } = getCatalogDragContext(e);
      if (!isCatalogDrag) return;
      e.preventDefault();
      e.stopPropagation();

      let mimeId = '';
      try {
        mimeId = e.dataTransfer?.getData(CATALOG_DRAG_MIME) || '';
      } catch {
        mimeId = '';
      }
      const catalogId = mimeId || activeDrag?.id || dropPreview?.id || null;
      const posCm =
        floorRaycastRef.current?.(e.clientX, e.clientY) ||
        dropPreview?.positionCm ||
        null;

      if (catalogId) {
        const res = buildCatalogObject(catalogId, posCm);
        if (res?.obj) {
          useSceneStore.getState().addObject(res.obj, { select: true });
          const meta = getCatalogItemMeta(catalogId);
          const message =
            res.toastMessage ||
            (meta?.label ? `วาง ${meta.label} บนฉากแล้ว` : 'เพิ่มชิ้นงานแล้ว');
          onNotify?.(message, 'success');
        }
      }

      setDropPreview(null);
      clearActiveCatalogDrag();
    },
    [getCatalogDragContext, dropPreview, onNotify]
  );

  return (
    <div
      onDragOver={handleCanvasDragOver}
      onDragLeave={handleCanvasDragLeave}
      onDrop={handleCanvasDrop}
      className="relative h-full w-full overflow-hidden bg-[#131015]"
    >
      <Canvas
        key={canvasKey}
        frameloop="demand"
        shadows
        dpr={renderProfile.dpr}
        gl={{
          preserveDrawingBuffer: false,
          antialias: renderProfile.antialias,
          powerPreference: renderProfile.powerPreference,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.15,
        }}
        camera={{ fov: 42, near: 0.05, far: 180, position: [0, 1.8, 6.2] }}
        onCreated={handleCreated}
        onPointerMissed={handlePointerMissed}
      >
        <SceneContent
          orbitRef={orbitRef}
          exportBridgeRef={exportBridgeRef}
          floorRaycastRef={floorRaycastRef}
          dropPreview={dropPreview}
          isMobile={isMobile}
          isDraggingRef={isDraggingRef}
          isShiftDown={isShiftDown}
          shiftDownRef={shiftDownRef}
          renderProfile={renderProfile}
        />
      </Canvas>

      {/* Bottom-center HUD stack: Catalog Drop Pill, Multi-Select quick pill & Desktop Rotation Shift-Snap hint */}
      {!contextLost &&
        (Boolean(dropPreview?.positionCm) ||
          activeSelectedCount > 1 ||
          (!isMobile && transformMode === 'rotate' && activeSelectedCount > 0)) && (
          <div className="pointer-events-none absolute bottom-[6.5rem] left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5 lg:bottom-3">
            {dropPreview?.positionCm && (
              <div className="whitespace-nowrap rounded-full border border-violet-400/60 bg-violet-950/92 px-3.5 py-1.5 text-xs font-semibold text-violet-100 shadow-xl backdrop-blur-md">
                ปล่อยเพื่อวาง "{dropPreview.label}" • X {dropPreview.positionCm[0]} / Z{' '}
                {dropPreview.positionCm[2]} ซม.
              </div>
            )}
            {activeSelectedCount > 1 && (
              <div className="pointer-events-auto flex items-center gap-2 whitespace-nowrap rounded-full border border-violet-400/40 bg-[#1a1529]/92 px-3.5 py-1.5 text-xs font-medium text-violet-100 shadow-xl backdrop-blur-md">
                <span>เลือกอยู่ {activeSelectedCount} ชิ้นพร้อมกัน</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setTransformMode('translate')}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                      transformMode === 'translate'
                        ? 'bg-violet-500 text-white shadow-sm'
                        : 'bg-white/10 text-slate-200 hover:bg-violet-500/35 hover:text-white'
                    }`}
                  >
                    เลื่อน (G)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransformMode('rotate')}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                      transformMode === 'rotate'
                        ? 'bg-violet-500 text-white shadow-sm'
                        : 'bg-white/10 text-slate-200 hover:bg-violet-500/35 hover:text-white'
                    }`}
                  >
                    หมุน (R)
                  </button>
                </div>
              </div>
            )}

            {!isMobile && transformMode === 'rotate' && activeSelectedCount > 0 && (
              <div
                className={`whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-xl backdrop-blur-md transition-colors ${
                  isShiftDown
                    ? 'border-amber-400/60 bg-amber-950/90 text-amber-200'
                    : 'border-white/12 bg-[#16131f]/85 text-slate-300'
                }`}
              >
                {isShiftDown
                  ? 'ล็อกมุมแม่เหล็กทีละ 45° (0° → 45° → 90° → ... → 315° → 0°)'
                  : 'ลากวงแหวนสีแดง (X) / เขียว (Y) / น้ำเงิน (Z) หรือพื้นที่กลางวงเพื่อหมุนอิสระ 360° • กด Shift ค้างเพื่อล็อกทีละ 45°'}
              </div>
            )}
          </div>
        )}

      {/* Graceful Thai fallback overlay if GPU context is lost on mobile/desktop */}
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-neutral-950/90 p-6 backdrop-blur-md">
          <div className="max-w-sm rounded-2xl border border-amber-300/25 bg-neutral-900/95 p-6 text-center shadow-2xl">
            <p className="text-base font-semibold text-amber-100">
              หน้าจอแสดงผล 3 มิติหยุดชั่วคราว
            </p>
            <p className="mt-2 text-sm text-neutral-300">
              กราฟิกของอุปกรณ์รีเซ็ตชั่วคราว ข้อมูลฉากของคุณยังอยู่ครบถ้วน กดปุ่มด้านล่างเพื่อเปิดมุมมอง 3 มิติอีกครั้ง
            </p>
            <button
              type="button"
              onClick={handleRecoverCanvas}
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-amber-400"
            >
              โหลดหน้าจอ 3 มิติใหม่
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
