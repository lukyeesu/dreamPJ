import {
  TABLE_SHAPE_IDS,
  degToRad,
  isTableShape,
  resolveTablePartDimensions,
  roundCm,
} from '../constants/studioCatalog.js';

/**
 * Pure-JS 3D Bounding Box & Smart Floor/Stack/Grid Snapping Engine (cm units).
 * Compatible with both Browser and Node.js test environments.
 */

const STACKABLE_PRIMITIVE_SHAPES = new Set(['box', 'cylinder', 'acrylic_box', ...TABLE_SHAPE_IDS]);

function getLocalExtentsCm(obj) {
  const props = obj?.props || {};
  switch (obj?.type) {
    case 'png_board': {
      const widthCm = Math.max(1, Number(props.widthCm) || 100);
      const heightCm = Math.max(1, Number(props.heightCm) || 190);
      const thicknessCm = Math.max(0.2, (Number(props.thicknessMm) || 10) / 10);
      return { widthCm, heightCm, depthCm: thicknessCm };
    }
    case 'money_cake': {
      const tiers = Array.isArray(props.tiers) ? props.tiers : [];
      let maxDia = 30;
      let totalH = 0;
      if (tiers.length > 0) {
        maxDia = 0;
        for (const tier of tiers) {
          maxDia = Math.max(maxDia, Number(tier.diameterCm) || 0);
          totalH += Math.max(0, Number(tier.heightCm) || 0);
        }
        if (maxDia <= 0) maxDia = 30;
        if (totalH <= 0) totalH = 15;
      } else {
        totalH = 15;
      }
      if (props.acrylicBox?.enabled) {
        const pad = Math.max(0, Number(props.acrylicBox.paddingCm) || 6);
        const extraH = Math.max(0, Number(props.acrylicBox.heightExtraCm) || 20);
        const boxSpan = maxDia + pad * 2;
        return { widthCm: boxSpan, heightCm: totalH + extraH, depthCm: boxSpan };
      }
      return { widthCm: maxDia, heightCm: totalH, depthCm: maxDia };
    }
    case 'primitive': {
      if (props.shape === 'cylinder') {
        const dia = Math.max(1, Number(props.diameterCm) || 50);
        const h = Math.max(1, Number(props.heightCm) || 75);
        return { widthCm: dia, heightCm: h, depthCm: dia };
      }
      if (isTableShape(props.shape)) {
        const dims = resolveTablePartDimensions(props.shape, props);
        const footprintDia = Math.max(dims.diameterCm, dims.baseDiameterCm);
        return { widthCm: footprintDia, heightCm: dims.heightCm, depthCm: footprintDia };
      }
      const widthCm = Math.max(1, Number(props.widthCm) || 60);
      const heightCm = Math.max(0.5, Number(props.heightCm) || 80);
      const depthCm = Math.max(1, Number(props.depthCm) || 60);
      return { widthCm, heightCm, depthCm };
    }
    case 'floral': {
      const widthCm = Math.max(5, Number(props.widthCm) || 55);
      const heightCm = Math.max(5, Number(props.heightCm) || 48);
      const depthCm = Math.max(5, Number(props.depthCm) || 42);
      return { widthCm, heightCm, depthCm };
    }
    case 'light': {
      const isSpot = props.lightType === 'overhead_spot';
      return isSpot
        ? { widthCm: 20, heightCm: 24, depthCm: 20 }
        : { widthCm: 16, heightCm: 12, depthCm: 16 };
    }
    default:
      return { widthCm: 50, heightCm: 50, depthCm: 50 };
  }
}

/**
 * Computes world-space axis-aligned bounding box (AABB) in cm for any Studio 3D object.
 */
export function getObjectBoundsCm(obj) {
  const [px = 0, py = 0, pz = 0] = Array.isArray(obj?.positionCm) ? obj.positionCm : [0, 0, 0];
  const ryDeg = Array.isArray(obj?.rotationDeg) ? Number(obj.rotationDeg[1]) || 0 : 0;
  const local = getLocalExtentsCm(obj);

  const rad = degToRad(ryDeg);
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));

  const widthCm = roundCm(local.widthCm * cos + local.depthCm * sin, 2);
  const depthCm = roundCm(local.widthCm * sin + local.depthCm * cos, 2);
  const heightCm = roundCm(local.heightCm, 2);

  const halfW = widthCm * 0.5;
  const halfD = depthCm * 0.5;

  const minX = roundCm(px - halfW, 2);
  const maxX = roundCm(px + halfW, 2);
  const minY = roundCm(py, 2);
  const maxY = roundCm(py + heightCm, 2);
  const minZ = roundCm(pz - halfD, 2);
  const maxZ = roundCm(pz + halfD, 2);

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    widthCm,
    heightCm,
    depthCm,
    topY: maxY,
  };
}

/**
 * Computes combined bounding box across all visible non-light scene objects.
 * Falls back to [-150, 150, 0, 200, -80, 80] when the scene has no visible geometry.
 */
export function getSceneBoundsCm(objects = []) {
  const list = Array.isArray(objects)
    ? objects.filter((obj) => obj && obj.visible !== false && obj.type !== 'light')
    : [];

  if (list.length === 0) {
    return {
      minX: -150,
      maxX: 150,
      minY: 0,
      maxY: 200,
      minZ: -80,
      maxZ: 80,
      widthCm: 300,
      heightCm: 200,
      depthCm: 160,
      centerX: 0,
      centerY: 100,
      centerZ: 0,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const obj of list) {
    const b = getObjectBoundsCm(obj);
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxY > maxY) maxY = b.maxY;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }

  const widthCm = roundCm(maxX - minX, 2);
  const heightCm = roundCm(maxY - minY, 2);
  const depthCm = roundCm(maxZ - minZ, 2);

  return {
    minX: roundCm(minX, 2),
    maxX: roundCm(maxX, 2),
    minY: roundCm(minY, 2),
    maxY: roundCm(maxY, 2),
    minZ: roundCm(minZ, 2),
    maxZ: roundCm(maxZ, 2),
    widthCm,
    heightCm,
    depthCm,
    centerX: roundCm((minX + maxX) * 0.5, 2),
    centerY: roundCm((minY + maxY) * 0.5, 2),
    centerZ: roundCm((minZ + maxZ) * 0.5, 2),
  };
}

function isStackableTarget(obj) {
  if (!obj || obj.visible === false) return false;
  if (obj.type === 'money_cake') return true;
  if (obj.type === 'primitive' && STACKABLE_PRIMITIVE_SHAPES.has(obj.props?.shape)) {
    return true;
  }
  return false;
}

/**
 * Computes `[x, y, z]` cm coordinates to stack `movingObj` neatly centered on `targetObj`.
 * If `targetObj` is null/undefined, snaps `movingObj` cleanly onto the floor (Y = 0).
 */
export function computeStackPositionCm(movingObj, targetObj) {
  const [mx = 0, , mz = 0] = Array.isArray(movingObj?.positionCm)
    ? movingObj.positionCm
    : [0, 0, 0];

  if (!targetObj) {
    return [roundCm(mx, 1), 0, roundCm(mz, 1)];
  }

  const targetBounds = getObjectBoundsCm(targetObj);
  const centerX = (targetBounds.minX + targetBounds.maxX) * 0.5;
  const centerZ = (targetBounds.minZ + targetBounds.maxZ) * 0.5;

  return [roundCm(centerX, 1), roundCm(targetBounds.topY, 1), roundCm(centerZ, 1)];
}

/**
 * Finds the nearest stackable support object (podium, cylinder, acrylic box, or money cake)
 * in horizontal XZ distance to `movingObj`.
 */
export function findNearestStackTarget(movingObj, otherObjects = []) {
  if (!movingObj || !Array.isArray(otherObjects)) return null;
  const [mx = 0, , mz = 0] = Array.isArray(movingObj.positionCm)
    ? movingObj.positionCm
    : [0, 0, 0];

  let nearest = null;
  let bestDistSq = Infinity;

  for (const candidate of otherObjects) {
    if (!candidate || candidate.id === movingObj.id) continue;
    if (!isStackableTarget(candidate)) continue;
    const b = getObjectBoundsCm(candidate);
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    const dx = cx - mx;
    const dz = cz - mz;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      nearest = candidate;
    }
  }

  return nearest;
}

/**
 * Applies smart floor clamping, grid snapping on X/Z, and automatic top-surface
 * stacking onto podiums / boxes / cylinders / money cakes.
 *
 * @param {object} movingObj
 * @param {[number, number, number]} candidatePosCm
 * @param {Array<object>} [otherObjects=[]]
 * @param {object} [options]
 * @returns {[number, number, number]}
 */
export function applySmartSnap(movingObj, candidatePosCm, otherObjects = [], options = {}) {
  const {
    lockFloorY = true,
    snapEnabled = true,
    gridStepCm = 5,
    stackSnapToleranceCm = 18,
  } = options;

  let x = Number(candidatePosCm?.[0]) || 0;
  let y = Number(candidatePosCm?.[1]) || 0;
  let z = Number(candidatePosCm?.[2]) || 0;

  // Grid snapping on X/Z plane
  if (snapEnabled && gridStepCm > 0) {
    x = Math.round(x / gridStepCm) * gridStepCm;
    z = Math.round(z / gridStepCm) * gridStepCm;
  }

  // Stack snapping onto podium / box / cylinder / acrylic_box / money_cake surfaces
  if (snapEnabled && Array.isArray(otherObjects) && otherObjects.length > 0 && movingObj?.type !== 'light') {
    const movingBounds = getObjectBoundsCm({ ...movingObj, positionCm: [x, y, z] });
    let bestTopY = null;

    for (const other of otherObjects) {
      if (!other || other.id === movingObj?.id) continue;
      if (!isStackableTarget(other)) continue;

      const b = getObjectBoundsCm(other);
      const insideXZ = x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
      if (!insideXZ) continue;

      const nearTopSurface = Math.abs(y - b.topY) <= stackSnapToleranceCm;
      const fitsOnSurface =
        movingBounds.widthCm <= b.widthCm * 1.25 &&
        movingBounds.depthCm <= b.depthCm * 1.25 &&
        y >= -stackSnapToleranceCm &&
        y <= b.topY + stackSnapToleranceCm;

      if (nearTopSurface || fitsOnSurface) {
        if (bestTopY === null || b.topY > bestTopY) {
          bestTopY = b.topY;
        }
      }
    }

    if (bestTopY !== null) {
      y = bestTopY;
    }
  }

  // Prevent sinking below floor when floor lock is enabled
  if (lockFloorY && y < 0) {
    y = 0;
  }

  return [roundCm(x, 1), roundCm(y, 1), roundCm(z, 1)];
}
