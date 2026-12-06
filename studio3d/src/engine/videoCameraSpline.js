import * as THREE from 'three';
import { cmToM } from '../constants/studioCatalog.js';
import { getObjectBoundsCm } from './snapEngine.js';
import { computeCameraPoseForView } from './exportStudioImage.js';

/**
 * Pure-JS Blender-style Centripetal Catmull-Rom Camera Spline & Cinematic Preset Generator.
 * Safe in both Browser and Node.js unit-test environments (no DOM/window references).
 */

const VALID_EASINGS = new Set(['smooth', 'easeInOut', 'linear']);
const DEFAULT_POSE = {
  position: [0, 1.8, 6.2],
  target: [0, 1.0, 0],
  fov: 42,
  segmentIndex: 0,
};
const DEFAULT_BOUNDS_M = {
  minX: -2.0,
  maxX: 2.0,
  minY: 0,
  maxY: 2.4,
  minZ: -0.8,
  maxZ: 0.8,
};

function isFiniteVec3(vec) {
  return (
    Array.isArray(vec) &&
    vec.length >= 3 &&
    Number.isFinite(Number(vec[0])) &&
    Number.isFinite(Number(vec[1])) &&
    Number.isFinite(Number(vec[2]))
  );
}

function toVec3(vec) {
  return [Number(vec[0]), Number(vec[1]), Number(vec[2])];
}

function distVec3(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return Math.hypot(dx, dy, dz);
}

function lerpVec3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function reflectPoint(pivot, other) {
  return [
    2 * pivot[0] - other[0],
    2 * pivot[1] - other[1],
    2 * pivot[2] - other[2],
  ];
}

/**
 * Centripetal Catmull-Rom spline interpolation (alpha = 0.5) between p1 and p2
 * using Barry-Goldman formulation. Guarantees exact endpoints (u=0 -> p1, u=1 -> p2)
 * and prevents NaN or cusps even when neighboring points coincide.
 */
function evalCentripetalCatmullRom(p0Raw, p1, p2, p3Raw, u) {
  if (u <= 0) return [p1[0], p1[1], p1[2]];
  if (u >= 1) return [p2[0], p2[1], p2[2]];

  const d12 = distVec3(p1, p2);
  if (d12 < 1e-4) {
    return lerpVec3(p1, p2, u);
  }

  let p0 = p0Raw;
  let d01 = p0 ? distVec3(p0, p1) : 0;
  if (!p0 || d01 < 1e-4) {
    p0 = reflectPoint(p1, p2);
    d01 = d12;
  }

  let p3 = p3Raw;
  let d23 = p3 ? distVec3(p2, p3) : 0;
  if (!p3 || d23 < 1e-4) {
    p3 = reflectPoint(p2, p1);
    d23 = d12;
  }

  const t0 = 0;
  const t1 = t0 + Math.sqrt(d01);
  const t2 = t1 + Math.sqrt(d12);
  const t3 = t2 + Math.sqrt(d23);

  const t = t1 + u * (t2 - t1);

  const a1 = lerpVec3(p0, p1, (t - t0) / (t1 - t0));
  const a2 = lerpVec3(p1, p2, (t - t1) / (t2 - t1));
  const a3 = lerpVec3(p2, p3, (t - t2) / (t3 - t2));

  const b1 = lerpVec3(a1, a2, (t - t0) / (t2 - t0));
  const b2 = lerpVec3(a2, a3, (t - t1) / (t3 - t1));

  return lerpVec3(b1, b2, (t - t1) / (t2 - t1));
}

/**
 * C1-continuous easing curve for Blender-style smooth camera motion:
 * - Both ends paused/terminal: smoothstep (zero velocity at start and end)
 * - Start paused only: ease-in to unit velocity at exit
 * - End paused only: unit velocity at entry, ease-out to rest
 * - Intermediate pass-through: constant spline velocity (u)
 */
function computeSmoothProgress(u, easeIn, easeOut) {
  if (easeIn && easeOut) {
    return u * u * (3 - 2 * u);
  }
  if (easeIn) {
    return u * u * (2 - u);
  }
  if (easeOut) {
    return u * (1 + u - u * u);
  }
  return u;
}

/**
 * Normalizes, validates, clamps, and sorts a keyframe list into strictly monotonic timestamps.
 */
export function normalizeKeyframes(keyframes = []) {
  if (!Array.isArray(keyframes) || keyframes.length === 0) return [];

  const cleaned = [];
  for (let i = 0; i < keyframes.length; i += 1) {
    const item = keyframes[i];
    if (!item || typeof item !== 'object') continue;
    if (!isFiniteVec3(item.position) || !isFiniteVec3(item.target)) continue;

    const rawTime = item.timeSec == null ? 0 : Number(item.timeSec);
    if (!Number.isFinite(rawTime)) continue;

    const rawHold = item.holdSec == null ? 0 : Number(item.holdSec);
    const holdSec = Number.isFinite(rawHold) ? Math.max(0, rawHold) : 0;

    const rawFov = item.fov == null ? 42 : Number(item.fov);
    const fov = Number.isFinite(rawFov)
      ? THREE.MathUtils.clamp(rawFov, 18, 85)
      : 42;

    const easing = VALID_EASINGS.has(item.easing) ? item.easing : 'smooth';

    cleaned.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `kf_${i + 1}`,
      label:
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim()
          : `มุมกล้อง ${i + 1}`,
      timeSec: Math.max(0, rawTime),
      holdSec,
      easing,
      position: toVec3(item.position),
      target: toVec3(item.target),
      fov,
    });
  }

  cleaned.sort((a, b) => a.timeSec - b.timeSec);

  for (let i = 1; i < cleaned.length; i += 1) {
    if (cleaned[i].timeSec <= cleaned[i - 1].timeSec) {
      cleaned[i].timeSec = Number((cleaned[i - 1].timeSec + 0.01).toFixed(4));
    }
  }

  return cleaned;
}

/**
 * Returns total timeline playback duration in seconds (including final keyframe holdSec).
 */
export function getTimelineDurationSec(keyframes = []) {
  const norm = normalizeKeyframes(keyframes);
  if (norm.length === 0) return 0;
  const last = norm[norm.length - 1];
  return Math.max(0.5, Number((last.timeSec + (last.holdSec || 0)).toFixed(2)));
}

/**
 * Evaluates camera pose { position, target, fov, segmentIndex } at any timestamp along the keyframe spline.
 */
export function evaluateCameraAtTime(keyframes = [], timeSec = 0) {
  const norm = normalizeKeyframes(keyframes);
  if (norm.length === 0) {
    return {
      position: [...DEFAULT_POSE.position],
      target: [...DEFAULT_POSE.target],
      fov: DEFAULT_POSE.fov,
      segmentIndex: 0,
    };
  }

  const safeTime = Number.isFinite(Number(timeSec)) ? Number(timeSec) : 0;
  const first = norm[0];
  if (norm.length === 1 || safeTime <= first.timeSec) {
    return {
      position: [...first.position],
      target: [...first.target],
      fov: first.fov,
      segmentIndex: 0,
    };
  }

  const last = norm[norm.length - 1];
  if (safeTime >= last.timeSec) {
    return {
      position: [...last.position],
      target: [...last.target],
      fov: last.fov,
      segmentIndex: Math.max(0, norm.length - 2),
    };
  }

  let segIdx = 0;
  for (let i = 0; i < norm.length - 1; i += 1) {
    if (safeTime >= norm[i].timeSec && safeTime <= norm[i + 1].timeSec) {
      segIdx = i;
      break;
    }
  }

  const k0 = norm[segIdx];
  const k1 = norm[segIdx + 1];
  const hold = Math.max(0, k0.holdSec || 0);
  const moveStart = k0.timeSec + hold;

  if (safeTime <= moveStart || moveStart >= k1.timeSec) {
    return {
      position: [...k0.position],
      target: [...k0.target],
      fov: k0.fov,
      segmentIndex: segIdx,
    };
  }

  const u = THREE.MathUtils.clamp(
    (safeTime - moveStart) / Math.max(1e-5, k1.timeSec - moveStart),
    0,
    1
  );

  if (k0.easing === 'linear') {
    return {
      position: lerpVec3(k0.position, k1.position, u),
      target: lerpVec3(k0.target, k1.target, u),
      fov: THREE.MathUtils.lerp(k0.fov, k1.fov, u),
      segmentIndex: segIdx,
    };
  }

  if (k0.easing === 'easeInOut') {
    const t = u * u * (3 - 2 * u);
    return {
      position: lerpVec3(k0.position, k1.position, t),
      target: lerpVec3(k0.target, k1.target, t),
      fov: THREE.MathUtils.lerp(k0.fov, k1.fov, t),
      segmentIndex: segIdx,
    };
  }

  // Default: 'smooth' (Blender-style Centripetal Catmull-Rom curve)
  const easeIn = hold > 0 || segIdx === 0;
  const easeOut = (k1.holdSec || 0) > 0 || segIdx === norm.length - 2;
  const t = computeSmoothProgress(u, easeIn, easeOut);

  const prevPos = segIdx > 0 ? norm[segIdx - 1].position : null;
  const nextPos = segIdx + 2 < norm.length ? norm[segIdx + 2].position : null;
  const prevTarget = segIdx > 0 ? norm[segIdx - 1].target : null;
  const nextTarget = segIdx + 2 < norm.length ? norm[segIdx + 2].target : null;

  return {
    position: evalCentripetalCatmullRom(prevPos, k0.position, k1.position, nextPos, t),
    target: evalCentripetalCatmullRom(prevTarget, k0.target, k1.target, nextTarget, t),
    fov: THREE.MathUtils.lerp(k0.fov, k1.fov, t),
    segmentIndex: segIdx,
  };
}

function normalizeBoundsM(boundsM, objects = []) {
  const b = boundsM || {};
  const hasValid =
    Number.isFinite(b.minX) &&
    Number.isFinite(b.maxX) &&
    Number.isFinite(b.minY) &&
    Number.isFinite(b.maxY) &&
    Number.isFinite(b.minZ) &&
    Number.isFinite(b.maxZ);

  if (hasValid) {
    return {
      minX: Math.min(b.minX, b.maxX),
      maxX: Math.max(b.minX, b.maxX),
      minY: Math.min(b.minY, b.maxY),
      maxY: Math.max(b.minY, b.maxY),
      minZ: Math.min(b.minZ, b.maxZ),
      maxZ: Math.max(b.minZ, b.maxZ),
    };
  }

  const visible = Array.isArray(objects)
    ? objects.filter((obj) => obj && obj.visible !== false && obj.type !== 'light')
    : [];

  if (visible.length > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const obj of visible) {
      const ob = getObjectBoundsCm(obj);
      minX = Math.min(minX, cmToM(ob.minX));
      maxX = Math.max(maxX, cmToM(ob.maxX));
      minY = Math.min(minY, cmToM(ob.minY));
      maxY = Math.max(maxY, cmToM(ob.maxY));
      minZ = Math.min(minZ, cmToM(ob.minZ));
      maxZ = Math.max(maxZ, cmToM(ob.maxZ));
    }
    if (Number.isFinite(minX)) {
      return { minX, maxX, minY, maxY, minZ, maxZ };
    }
  }

  return { ...DEFAULT_BOUNDS_M };
}

function computePoseForDirection(directionVec, boundsM, aspect, fovDeg, margin = 1.26) {
  const safeAspect = THREE.MathUtils.clamp(Number(aspect) || 16 / 9, 0.25, 4.0);
  const safeFov = THREE.MathUtils.clamp(Number(fovDeg) || 42, 18, 85);

  const cx = (boundsM.minX + boundsM.maxX) * 0.5;
  const cy = (boundsM.minY + boundsM.maxY) * 0.5;
  const cz = (boundsM.minZ + boundsM.maxZ) * 0.5;

  const hx = Math.max(0.15, (boundsM.maxX - boundsM.minX) * 0.5);
  const hy = Math.max(0.15, (boundsM.maxY - boundsM.minY) * 0.5);
  const hz = Math.max(0.15, (boundsM.maxZ - boundsM.minZ) * 0.5);

  const forward = directionVec.clone().normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, forward);
  if (right.lengthSq() < 1e-6) {
    right.set(1, 0, 0);
  } else {
    right.normalize();
  }
  const camUp = new THREE.Vector3().crossVectors(forward, right).normalize();

  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(safeFov * 0.5));
  const tanHalfH = tanHalfV * safeAspect;

  let requiredDistance = 0.75;
  const corner = new THREE.Vector3();
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        corner.set(sx * hx, sy * hy, sz * hz);
        const xCam = Math.abs(corner.dot(right));
        const yCam = Math.abs(corner.dot(camUp));
        const zCam = corner.dot(forward);
        const distY = zCam + (yCam * margin) / tanHalfV;
        const distX = zCam + (xCam * margin) / tanHalfH;
        requiredDistance = Math.max(requiredDistance, distY, distX);
      }
    }
  }

  return {
    position: [
      cx + forward.x * requiredDistance,
      Math.max(0.35, cy + forward.y * requiredDistance),
      cz + forward.z * requiredDistance,
    ],
    target: [cx, cy, cz],
    distance: requiredDistance,
  };
}

function getObjectBoundsM(obj) {
  const b = getObjectBoundsCm(obj);
  return {
    minX: cmToM(b.minX),
    maxX: cmToM(b.maxX),
    minY: cmToM(b.minY),
    maxY: cmToM(b.maxY),
    minZ: cmToM(b.minZ),
    maxZ: cmToM(b.maxZ),
    centerX: cmToM((b.minX + b.maxX) * 0.5),
  };
}

function getFocalObjectsSortedLeftToRight(objects = []) {
  if (!Array.isArray(objects)) return [];
  return objects
    .filter((obj) => {
      if (!obj || obj.visible === false) return false;
      if (obj.type === 'light') return false;
      if (obj.type === 'primitive' && obj.props?.shape === 'carpet') return false;
      return true;
    })
    .map((obj) => ({ obj, boundsM: getObjectBoundsM(obj) }))
    .sort((a, b) => a.boundsM.centerX - b.boundsM.centerX);
}

function buildCloseupPoseForBounds(targetBoundsM, aspect, fovDeg, azimuthDeg = 0, elevDeg = 12) {
  const azRad = THREE.MathUtils.degToRad(azimuthDeg);
  const elRad = THREE.MathUtils.degToRad(elevDeg);
  const dir = new THREE.Vector3(
    Math.sin(azRad) * Math.cos(elRad),
    Math.sin(elRad),
    Math.cos(azRad) * Math.cos(elRad)
  );
  return computePoseForDirection(dir, targetBoundsM, aspect, fovDeg, 1.38);
}

/**
 * Generates ready-to-play Blender-style cinematic camera keyframe presets
 * calibrated automatically to the scene bounding box and objects.
 */
export function buildCinematicPresets(boundsM, objects = [], aspect = 16 / 9, fovDeg = 42) {
  const safeBounds = normalizeBoundsM(boundsM, objects);
  const safeAspect = THREE.MathUtils.clamp(Number(aspect) || 16 / 9, 0.25, 4.0);
  const safeFov = THREE.MathUtils.clamp(Number(fovDeg) || 42, 18, 85);

  const frontPose = computeCameraPoseForView('front', safeBounds, safeAspect, safeFov);
  const leftIsoPose = computeCameraPoseForView('leftIso', safeBounds, safeAspect, safeFov);
  const rightIsoPose = computeCameraPoseForView('rightIso', safeBounds, safeAspect, safeFov);
  const fitPose = computeCameraPoseForView('fit', safeBounds, safeAspect, safeFov);

  // Elevated top-front overview (~38 deg elevation, slight right angle)
  const highAngleDir = new THREE.Vector3(
    Math.sin(THREE.MathUtils.degToRad(10)) * Math.cos(THREE.MathUtils.degToRad(38)),
    Math.sin(THREE.MathUtils.degToRad(38)),
    Math.cos(THREE.MathUtils.degToRad(10)) * Math.cos(THREE.MathUtils.degToRad(38))
  );
  const elevatedPose = computePoseForDirection(highAngleDir, safeBounds, safeAspect, safeFov, 1.3);

  const focalItems = getFocalObjectsSortedLeftToRight(objects);

  // Sub-bounds fallbacks when scene has fewer than 2 focal objects
  const midX = (safeBounds.minX + safeBounds.maxX) * 0.5;
  const leftHalfBounds = { ...safeBounds, maxX: midX };
  const rightHalfBounds = { ...safeBounds, minX: midX };

  const leftFocal = focalItems.length > 0 ? focalItems[0] : null;
  const cakeFocal = focalItems.find((item) => item.obj.type === 'money_cake');
  const rightFocal =
    cakeFocal && cakeFocal !== leftFocal
      ? cakeFocal
      : focalItems.length > 1
        ? focalItems[focalItems.length - 1]
        : null;

  const leftCloseupPose = leftFocal
    ? buildCloseupPoseForBounds(leftFocal.boundsM, safeAspect, safeFov, -16, 11)
    : buildCloseupPoseForBounds(leftHalfBounds, safeAspect, safeFov, -14, 12);

  const rightCloseupPose = rightFocal
    ? buildCloseupPoseForBounds(rightFocal.boundsM, safeAspect, safeFov, 16, 12)
    : buildCloseupPoseForBounds(rightHalfBounds, safeAspect, safeFov, 14, 12);

  // 1. Cinematic Showcase (~26.5s last keyframe + 1.0s hold)
  const cinematic_showcase = normalizeKeyframes([
    {
      id: 'cs_1_front',
      label: 'เปิดฉากหน้าตรง',
      timeSec: 0,
      holdSec: 0.8,
      easing: 'smooth',
      position: frontPose.position,
      target: frontPose.target,
      fov: safeFov,
    },
    {
      id: 'cs_2_high',
      label: 'มุมสูงมองลง',
      timeSec: 4,
      holdSec: 0.5,
      easing: 'smooth',
      position: elevatedPose.position,
      target: elevatedPose.target,
      fov: safeFov,
    },
    {
      id: 'cs_3_left',
      label: 'เฉียงซ้าย',
      timeSec: 9,
      holdSec: 0.3,
      easing: 'smooth',
      position: leftIsoPose.position,
      target: leftIsoPose.target,
      fov: safeFov,
    },
    {
      id: 'cs_4_right',
      label: 'เฉียงขวา',
      timeSec: 14,
      holdSec: 0.3,
      easing: 'smooth',
      position: rightIsoPose.position,
      target: rightIsoPose.target,
      fov: safeFov,
    },
    {
      id: 'cs_5_zoom_left',
      label: 'ซูมเจาะจุดเด่นซ้าย',
      timeSec: 18.5,
      holdSec: 0.4,
      easing: 'smooth',
      position: leftCloseupPose.position,
      target: leftCloseupPose.target,
      fov: Math.max(30, safeFov - 4),
    },
    {
      id: 'cs_6_zoom_right',
      label: 'ซูมเจาะจุดเด่นขวา',
      timeSec: 22.5,
      holdSec: 0.4,
      easing: 'smooth',
      position: rightCloseupPose.position,
      target: rightCloseupPose.target,
      fov: Math.max(30, safeFov - 4),
    },
    {
      id: 'cs_7_finale',
      label: 'ปิดฉากมุมกว้าง',
      timeSec: 26.5,
      holdSec: 1.0,
      easing: 'smooth',
      position: fitPose.position,
      target: fitPose.target,
      fov: safeFov,
    },
  ]);

  // 2. Turntable 360° (16s, 9 keyframes: 0, 2, ..., 16s)
  const orbitTarget = [...fitPose.target];
  const orbitDist = Math.max(fitPose.distance, leftIsoPose.distance, rightIsoPose.distance);
  const elevRad = THREE.MathUtils.degToRad(15);
  const horizRadius = Math.max(0.8, orbitDist * Math.cos(elevRad));
  const orbitY = Math.max(0.45, orbitTarget[1] + orbitDist * Math.sin(elevRad));
  const startAzimuth = Math.atan2(
    fitPose.position[0] - orbitTarget[0],
    fitPose.position[2] - orbitTarget[2]
  );

  const turntableFrames = [];
  for (let step = 0; step <= 8; step += 1) {
    const deg = step * 45;
    // Close cleanly at exact start angle for step === 8
    const angle = step === 8 ? startAzimuth : startAzimuth + (step / 8) * Math.PI * 2;
    turntableFrames.push({
      id: `tt_${step}`,
      label: step === 8 ? 'ครบรอบ 360°' : `หมุนรอบทิศ ${deg}°`,
      timeSec: step * 2,
      holdSec: 0,
      easing: 'smooth',
      position: [
        orbitTarget[0] + Math.sin(angle) * horizRadius,
        orbitY,
        orbitTarget[2] + Math.cos(angle) * horizRadius,
      ],
      target: [...orbitTarget],
      fov: safeFov,
    });
  }
  const turntable_360 = normalizeKeyframes(turntableFrames);

  // 3. Detail Tour (Hero Front -> up to 5 focal objects L-to-R -> Fit Hero Pull-back)
  const tourStops = focalItems.slice(0, 5);
  const detailFrames = [
    {
      id: 'dt_start',
      label: 'เปิดฉากหน้าตรง',
      timeSec: 0,
      holdSec: 0.6,
      easing: 'smooth',
      position: frontPose.position,
      target: frontPose.target,
      fov: safeFov,
    },
  ];

  if (tourStops.length > 0) {
    for (let i = 0; i < tourStops.length; i += 1) {
      const { obj, boundsM: objBounds } = tourStops[i];
      const angle = i % 2 === 0 ? -12 : 12;
      const pose = buildCloseupPoseForBounds(objBounds, safeAspect, safeFov, angle, 11);
      detailFrames.push({
        id: `dt_obj_${i + 1}`,
        label: obj.name ? `เจาะรายละเอียด: ${obj.name}` : `เจาะรายละเอียดชิ้นที่ ${i + 1}`,
        timeSec: Number(((i + 1) * 3.5).toFixed(2)),
        holdSec: 0.6,
        easing: 'smooth',
        position: pose.position,
        target: pose.target,
        fov: Math.max(30, safeFov - 4),
      });
    }
  } else {
    detailFrames.push(
      {
        id: 'dt_left',
        label: 'เจาะรายละเอียดฝั่งซ้าย',
        timeSec: 3.5,
        holdSec: 0.6,
        easing: 'smooth',
        position: leftCloseupPose.position,
        target: leftCloseupPose.target,
        fov: Math.max(30, safeFov - 4),
      },
      {
        id: 'dt_right',
        label: 'เจาะรายละเอียดฝั่งขวา',
        timeSec: 7.0,
        holdSec: 0.6,
        easing: 'smooth',
        position: rightCloseupPose.position,
        target: rightCloseupPose.target,
        fov: Math.max(30, safeFov - 4),
      }
    );
  }

  const stopCount = tourStops.length > 0 ? tourStops.length : 2;
  detailFrames.push({
    id: 'dt_finale',
    label: 'ภาพรวมทั้งหมด',
    timeSec: Number(((stopCount + 1) * 3.5).toFixed(2)),
    holdSec: 0.8,
    easing: 'smooth',
    position: fitPose.position,
    target: fitPose.target,
    fov: safeFov,
  });

  const detail_tour = normalizeKeyframes(detailFrames);

  return {
    cinematic_showcase,
    turntable_360,
    detail_tour,
  };
}
