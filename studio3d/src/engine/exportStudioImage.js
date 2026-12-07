import * as THREE from 'three';
import { EXPORT_ASPECT_RATIOS, cmToM, roundCm } from '../constants/studioCatalog.js';
import { getObjectBoundsCm } from './snapEngine.js';

const STUDIO_FIT_MARGIN = 1.28;
const MAX_CAPTURE_EDGE_PX = 3840;
const SPEC_SHEET_WIDTH = 2400;
const SPEC_SHEET_HEIGHT = 1500;
const FONT_FAMILY = '"Noto Sans Thai", "Sarabun", "Prompt", "Segoe UI", system-ui, sans-serif';

const VIEW_DIRECTIONS = {
  // Subtle elevation keeps floor carpet & front proportions crisp
  front: new THREE.Vector3(0, 0.06, 1).normalize(),
  // Left 3/4 isometric (azimuth -36 deg, elevation 20 deg)
  leftIso: new THREE.Vector3(
    -Math.sin((36 * Math.PI) / 180) * Math.cos((20 * Math.PI) / 180),
    Math.sin((20 * Math.PI) / 180),
    Math.cos((36 * Math.PI) / 180) * Math.cos((20 * Math.PI) / 180)
  ).normalize(),
  // Right 3/4 isometric (azimuth +36 deg, elevation 20 deg)
  rightIso: new THREE.Vector3(
    Math.sin((36 * Math.PI) / 180) * Math.cos((20 * Math.PI) / 180),
    Math.sin((20 * Math.PI) / 180),
    Math.cos((36 * Math.PI) / 180) * Math.cos((20 * Math.PI) / 180)
  ).normalize(),
  // Hero 3/4 studio framing
  iso: new THREE.Vector3(
    Math.sin((26 * Math.PI) / 180) * Math.cos((17 * Math.PI) / 180),
    Math.sin((17 * Math.PI) / 180),
    Math.cos((26 * Math.PI) / 180) * Math.cos((17 * Math.PI) / 180)
  ).normalize(),
  // Clean studio fit (slightly angled front-right hero shot)
  fit: new THREE.Vector3(
    Math.sin((18 * Math.PI) / 180) * Math.cos((13 * Math.PI) / 180),
    Math.sin((13 * Math.PI) / 180),
    Math.cos((18 * Math.PI) / 180) * Math.cos((13 * Math.PI) / 180)
  ).normalize(),
  // Overhead top-down plan view (slight +Z tilt keeps world +Y up valid & front at bottom)
  top: new THREE.Vector3(0, 0.996, 0.088).normalize(),
};

function normalizeBoundsM(boundsM) {
  const b = boundsM || {};
  const hasValid =
    Number.isFinite(b.minX) &&
    Number.isFinite(b.maxX) &&
    Number.isFinite(b.minY) &&
    Number.isFinite(b.maxY) &&
    Number.isFinite(b.minZ) &&
    Number.isFinite(b.maxZ);

  if (!hasValid) {
    return { minX: -2.0, maxX: 2.0, minY: 0, maxY: 2.4, minZ: -0.8, maxZ: 0.8 };
  }

  return {
    minX: Math.min(b.minX, b.maxX),
    maxX: Math.max(b.minX, b.maxX),
    minY: Math.min(b.minY, b.maxY),
    maxY: Math.max(b.minY, b.maxY),
    minZ: Math.min(b.minZ, b.maxZ),
    maxZ: Math.max(b.minZ, b.maxZ),
  };
}

/**
 * Computes exact camera pose { position, target, up, distance } so the entire
 * 3D bounding box fits inside the viewport with ~1.28x studio margin on ANY
 * aspect ratio (16:9 PC, 4:3 iPad, 1:1 square, 9:16 Mobile).
 */
export function computeCameraPoseForView(viewName = 'fit', boundsM = null, aspect = 16 / 9, fovDeg = 42) {
  const b = normalizeBoundsM(boundsM);
  const safeAspect = THREE.MathUtils.clamp(Number(aspect) || 16 / 9, 0.25, 4.0);
  const safeFov = THREE.MathUtils.clamp(Number(fovDeg) || 42, 15, 95);

  const cx = (b.minX + b.maxX) * 0.5;
  const cy = (b.minY + b.maxY) * 0.5;
  const cz = (b.minZ + b.maxZ) * 0.5;

  const hx = Math.max(0.15, (b.maxX - b.minX) * 0.5);
  const hy = Math.max(0.15, (b.maxY - b.minY) * 0.5);
  const hz = Math.max(0.15, (b.maxZ - b.minZ) * 0.5);

  const forward = (VIEW_DIRECTIONS[viewName] || VIEW_DIRECTIONS.fit).clone();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, forward).normalize();
  const camUp = new THREE.Vector3().crossVectors(forward, right).normalize();

  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(safeFov * 0.5));
  const tanHalfH = tanHalfV * safeAspect;

  let requiredDistance = 0.65;
  const corner = new THREE.Vector3();

  // Project all 8 corners of the AABB to account for perspective foreshortening accurately
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        corner.set(sx * hx, sy * hy, sz * hz);
        const xCam = Math.abs(corner.dot(right));
        const yCam = Math.abs(corner.dot(camUp));
        const zCam = corner.dot(forward);

        const distForY = zCam + (yCam * STUDIO_FIT_MARGIN) / tanHalfV;
        const distForX = zCam + (xCam * STUDIO_FIT_MARGIN) / tanHalfH;
        requiredDistance = Math.max(requiredDistance, distForY, distForX);
      }
    }
  }

  return {
    position: [
      cx + forward.x * requiredDistance,
      cy + forward.y * requiredDistance,
      cz + forward.z * requiredDistance,
    ],
    target: [cx, cy, cz],
    up: [0, 1, 0],
    distance: requiredDistance,
  };
}

function resolveCaptureDimensions(gl, aspectId, scale) {
  const preset =
    EXPORT_ASPECT_RATIOS.find((item) => item.id === aspectId) || EXPORT_ASPECT_RATIOS[0];
  const safeScale = THREE.MathUtils.clamp(Number(scale) || 1, 0.25, 3);

  let width = Math.round(preset.width * safeScale);
  let height = Math.round(preset.height * safeScale);

  // Respect both MAX_CAPTURE_EDGE_PX (3840) and device GPU renderbuffer limit
  let maxEdge = MAX_CAPTURE_EDGE_PX;
  try {
    const ctx = gl?.getContext?.();
    if (ctx) {
      const maxRb = ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE);
      if (Number.isFinite(maxRb) && maxRb > 0) {
        maxEdge = Math.min(maxEdge, maxRb);
      }
    }
  } catch {
    // Fallback cleanly to MAX_CAPTURE_EDGE_PX
  }

  const longest = Math.max(width, height);
  if (longest > maxEdge) {
    const ratio = maxEdge / longest;
    width = Math.max(64, Math.round(width * ratio));
    height = Math.max(64, Math.round(height * ratio));
  }

  return { width, height, preset };
}

/**
 * Captures a single locked-aspect high-resolution PNG DataURL from a WebGLRenderer,
 * always restoring original renderer size, pixelRatio, and camera pose in a finally block.
 */
export function captureSingleView({
  gl,
  scene,
  camera,
  aspectId = '16:9',
  scale = 1,
  viewName = null,
  boundsM = null,
  controls = null,
}) {
  if (!gl || !scene || !camera) {
    throw new Error('captureSingleView requires gl, scene, and camera');
  }

  const prevSize = new THREE.Vector2();
  gl.getSize(prevSize);
  const prevPixelRatio = gl.getPixelRatio();
  const prevAspect = camera.aspect;
  const prevPos = camera.position.clone();
  const prevQuat = camera.quaternion.clone();
  const prevUp = camera.up.clone();
  const prevNear = camera.near;
  const prevFar = camera.far;
  const prevControlTarget = controls?.target ? controls.target.clone() : null;

  try {
    const { width, height } = resolveCaptureDimensions(gl, aspectId, scale);
    const outAspect = width / height;

    gl.setPixelRatio(1);
    gl.setSize(width, height, false);

    camera.aspect = outAspect;
    if (viewName && boundsM) {
      const pose = computeCameraPoseForView(viewName, boundsM, outAspect, camera.fov || 42);
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      camera.up.set(0, 1, 0);
      camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      camera.far = Math.max(prevFar, pose.distance * 4 + 25);
    }

    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    if (gl.shadowMap) gl.shadowMap.needsUpdate = true;
    gl.render(scene, camera);

    return gl.domElement.toDataURL('image/png');
  } finally {
    camera.position.copy(prevPos);
    camera.quaternion.copy(prevQuat);
    camera.up.copy(prevUp);
    camera.aspect = prevAspect;
    camera.near = prevNear;
    camera.far = prevFar;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    if (prevControlTarget && controls?.target) {
      controls.target.copy(prevControlTarget);
      if (typeof controls.update === 'function') {
        controls.update();
      }
    }

    gl.setPixelRatio(prevPixelRatio);
    gl.setSize(prevSize.x, prevSize.y, false);
    try {
      if (gl.shadowMap) gl.shadowMap.needsUpdate = true;
      gl.render(scene, camera);
    } catch {
      // Avoid masking original error if WebGL context was lost during capture
    }
  }
}

/**
 * Sequentially captures all 4 showcase views (หน้าตรง, มุมเฉียงซ้าย, มุมเฉียงขวา, มุมบน)
 * and returns { front, leftIso, rightIso, top } PNG DataURLs.
 */
export function captureFourViewShowcase({
  gl,
  scene,
  camera,
  boundsM,
  aspectId = '16:9',
  scale = 0.75,
  controls = null,
}) {
  const views = ['front', 'leftIso', 'rightIso', 'top'];
  const result = {};

  for (let i = 0; i < views.length; i += 1) {
    const viewName = views[i];
    result[viewName] = captureSingleView({
      gl,
      scene,
      camera,
      aspectId,
      scale,
      viewName,
      boundsM,
      controls,
    });
  }

  return result;
}

const HELPER_SCENE_NAMES = [
  'studio-dimension-guides',
  'studio-human-reference',
  'studio-rotate-pivot',
  'studio-group-pivot',
  'studio-floor-grid',
  'studio-venue-architecture',
];

function formatPieceDimText(obj) {
  const props = obj?.props || {};
  if (obj?.type === 'primitive') {
    const shape = props.shape || 'box';
    if (shape === 'cylinder') {
      const dia = Math.max(0, Number(props.diameterCm) || 50);
      const h = Math.max(0, Number(props.heightCm) || 75);
      const circ = roundCm(Math.PI * dia, 1);
      return `Ø${roundCm(dia, 0)}×ส.${roundCm(h, 0)} ซม. • รอบวง ${circ} ซม.`;
    }
    const w = Math.max(0, Number(props.widthCm) || 60);
    const h = Math.max(0, Number(props.heightCm) || 80);
    const d = Math.max(0, Number(props.depthCm) || 60);
    if (shape === 'carpet') {
      return `${roundCm(w, 0)}×${roundCm(d, 0)} ซม.`;
    }
    if (shape === 'box') {
      const perimeter = roundCm(2 * (w + d), 1);
      return `${roundCm(w, 0)}×${roundCm(h, 0)}×${roundCm(d, 0)} ซม. • รอบ 4 ด้าน ${perimeter} ซม.`;
    }
    return `${roundCm(w, 0)}×${roundCm(h, 0)}×${roundCm(d, 0)} ซม.`;
  }

  if (obj?.type === 'money_cake') {
    const tiers = Array.isArray(props.tiers) ? props.tiers : [];
    const tierCount = tiers.length;
    let maxDia = 0;
    let totalH = 0;
    tiers.forEach((t) => {
      maxDia = Math.max(maxDia, Number(t.diameterCm) || 0);
      totalH += Number(t.heightCm) || 0;
    });
    const baseDia = tiers[0] ? Number(tiers[0].diameterCm) || maxDia : maxDia;
    const baseCirc = roundCm(Math.PI * Math.max(0, baseDia), 1);
    return `${tierCount} ชั้น • Ø${roundCm(maxDia, 0)}×ส.${roundCm(totalH, 0)} ซม. • รอบฐาน ${baseCirc} ซม.`;
  }

  if (obj?.type === 'png_board') {
    const w = Math.max(0, Number(props.widthCm) || 100);
    const h = Math.max(0, Number(props.heightCm) || 190);
    return `${roundCm(w, 0)}×${roundCm(h, 0)} ซม.`;
  }

  if (obj?.type === 'floral') {
    const w = Math.max(0, Number(props.widthCm) || 55);
    const h = Math.max(0, Number(props.heightCm) || 48);
    return `${roundCm(w, 0)}×${roundCm(h, 0)} ซม.`;
  }

  const b = getObjectBoundsCm(obj);
  return `${roundCm(b.widthCm, 0)}×${roundCm(b.heightCm, 0)}×${roundCm(b.depthCm, 0)} ซม.`;
}

/**
 * Captures isolated per-object studio showcase photos for every visible non-light
 * object in the scene, always restoring every visibility flag in a finally block.
 */
export function capturePerObjectShowcase({
  gl,
  scene,
  camera,
  objects = [],
  aspectId = '1:1',
  scale = 0.5,
  controls = null,
}) {
  if (!gl || !scene || !camera) {
    throw new Error('capturePerObjectShowcase requires gl, scene, and camera');
  }

  const allObjects = Array.isArray(objects) ? objects : [];
  const targets = allObjects.filter((o) => o && o.visible !== false && o.type !== 'light');
  if (targets.length === 0) return [];

  const savedVisibility = new Map();
  const groupById = new Map();

  for (const obj of allObjects) {
    if (!obj?.id) continue;
    const grp = scene.getObjectByName(obj.id);
    if (grp) {
      groupById.set(obj.id, grp);
      if (!savedVisibility.has(grp)) {
        savedVisibility.set(grp, grp.visible);
      }
    }
  }

  const helperNodes = [];
  for (const helperName of HELPER_SCENE_NAMES) {
    const node = scene.getObjectByName(helperName);
    if (node) {
      helperNodes.push(node);
      if (!savedVisibility.has(node)) {
        savedVisibility.set(node, node.visible);
      }
    }
  }

  const results = [];

  try {
    // Hide guides, human reference, gizmo pivots, and all scene object groups
    for (const node of helperNodes) {
      node.visible = false;
    }
    for (const grp of groupById.values()) {
      grp.visible = false;
    }

    for (const target of targets) {
      const targetGroup = groupById.get(target.id) || scene.getObjectByName(target.id);
      if (!targetGroup) continue;

      targetGroup.visible = true;

      const b = getObjectBoundsCm(target);
      const targetBoundsM = {
        minX: cmToM(b.minX),
        maxX: cmToM(b.maxX),
        minY: cmToM(b.minY),
        maxY: cmToM(b.maxY),
        minZ: cmToM(b.minZ),
        maxZ: cmToM(b.maxZ),
      };

      const dataUrl = captureSingleView({
        gl,
        scene,
        camera,
        aspectId,
        scale,
        viewName: 'fit',
        boundsM: targetBoundsM,
        controls,
      });

      targetGroup.visible = false;

      results.push({
        id: target.id,
        name: target.name || 'ชิ้นงาน',
        type: target.type,
        dimText: formatPieceDimText(target),
        dataUrl,
      });
    }
  } finally {
    for (const [node, prevVis] of savedVisibility.entries()) {
      node.visible = prevVis;
    }
    try {
      if (gl.shadowMap) gl.shadowMap.needsUpdate = true;
      gl.render(scene, camera);
    } catch {
      // Avoid masking original error if WebGL context was lost
    }
  }

  return results;
}

function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function drawRoundedRect(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitTextEllipsis(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let end = str.length;
  while (end > 1 && ctx.measureText(`${str.slice(0, end)}…`).width > maxWidth) {
    end -= 1;
  }
  return `${str.slice(0, end)}…`;
}

function formatBaht(value) {
  const num = Number(value) || 0;
  return `฿${Math.round(num).toLocaleString('th-TH')}`;
}

function formatThaiDate(isoOrDate) {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const yearBe = d.getFullYear() + 543;
  return `${day}/${month}/${yearBe}`;
}

function extractOverallDimensions(meta, bom) {
  const src =
    bom?.overallDimCm ||
    bom?.overallDimensionsCm ||
    bom?.dimensionsCm ||
    bom?.boundsCm ||
    meta?.overallDimensionsCm ||
    meta ||
    {};

  const w = Number(src.widthCm ?? src.w ?? 0);
  const h = Number(src.heightCm ?? src.h ?? 0);
  const d = Number(src.depthCm ?? src.d ?? 0);

  if (w > 0 || h > 0 || d > 0) {
    return `กว้าง ${roundCm(w, 0)} × สูง ${roundCm(h, 0)} × ลึก ${roundCm(d, 0)} cm`;
  }
  return null;
}

function formatItemDimension(item) {
  if (item.dimText) return item.dimText;
  if (item.dimensionsLabel) return item.dimensionsLabel;
  if (item.sizeLabel) return item.sizeLabel;
  if (item.dimensions) return item.dimensions;
  if (Number.isFinite(item.diameterCm) && Number.isFinite(item.heightCm)) {
    return `Ø${roundCm(item.diameterCm, 0)} × สูง ${roundCm(item.heightCm, 0)} cm`;
  }
  const w = Number(item.widthCm);
  const h = Number(item.heightCm);
  const d = Number(item.depthCm);
  if (w > 0 && h > 0 && d > 0) {
    return `${roundCm(w, 0)} × ${roundCm(h, 0)} × ${roundCm(d, 0)} cm`;
  }
  if (w > 0 && h > 0) {
    return `${roundCm(w, 0)} × ${roundCm(h, 0)} cm`;
  }
  return item.spec || item.detail || '';
}

function extractBudgetTotals(bom) {
  const totals = bom?.totals || {};
  const banknoteTotal = Number(
    bom?.banknoteTotal ??
      bom?.totalBanknoteValue ??
      bom?.cashTotal ??
      totals.banknoteTotal ??
      totals.cashTotal ??
      0
  );
  const banknoteCount = Number(
    bom?.banknoteCount ??
      bom?.totalBanknoteCount ??
      totals.totalBanknoteCount ??
      totals.banknoteCount ??
      0
  );
  const productionTotal = Number(
    bom?.productionTotal ??
      bom?.totalProductionCost ??
      bom?.productionCost ??
      totals.productionTotal ??
      totals.productionCost ??
      0
  );
  const grandTotal = Number(
    bom?.grandTotal ?? totals.grandTotal ?? banknoteTotal + productionTotal
  );

  return { banknoteTotal, banknoteCount, productionTotal, grandTotal };
}

/**
 * Composes a luxury dark-studio 2400x1500 Presentation Spec Sheet PNG DataURL
 * combining the 2x2 3D showcase grid, overall dimensions, itemized BOM,
 * separated Banknote vs Production totals, and Color Palette swatches.
 */
export async function composeSpecSheetDataUrl({
  shots = {},
  meta = {},
  bom = {},
  colorPalette = [],
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = SPEC_SHEET_WIDTH;
  canvas.height = SPEC_SHEET_HEIGHT;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Unable to initialize 2D canvas for spec sheet');
  }

  try {
    // 1. Luxury dark-studio gradient backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, SPEC_SHEET_WIDTH, SPEC_SHEET_HEIGHT);
    bgGrad.addColorStop(0, '#120e16');
    bgGrad.addColorStop(0.55, '#191320');
    bgGrad.addColorStop(1, '#100c14');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, SPEC_SHEET_WIDTH, SPEC_SHEET_HEIGHT);

    // Subtle top gold accent hairline
    const accentGrad = ctx.createLinearGradient(0, 0, SPEC_SHEET_WIDTH, 0);
    accentGrad.addColorStop(0, '#821A27');
    accentGrad.addColorStop(0.4, '#C99B68');
    accentGrad.addColorStop(0.8, '#F5D7C0');
    accentGrad.addColorStop(1, '#821A27');
    ctx.fillStyle = accentGrad;
    ctx.fillRect(0, 0, SPEC_SHEET_WIDTH, 5);

    // 2. Top Header Bar
    const padX = 44;
    ctx.fillStyle = '#E3BE91';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText('FLOWER2U STUDIO 3D  •  PRESENTATION SPEC SHEET', padX, 50);

    const sceneCode = meta?.sceneCode ? `#${meta.sceneCode}` : '#0001';
    drawRoundedRect(ctx, padX, 66, 114, 42, 10);
    ctx.fillStyle = 'rgba(201, 155, 104, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 155, 104, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#F5D7C0';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(sceneCode, padX + 57, 95);
    ctx.textAlign = 'left';

    const titleText = meta?.title || 'แบบจำลอง 3 มิติ Flower2U Studio';
    ctx.fillStyle = '#FAF6F2';
    ctx.font = `700 36px ${FONT_FAMILY}`;
    ctx.fillText(fitTextEllipsis(ctx, titleText, 1280), padX + 132, 99);

    // Right side of header: overall dimensions pill + Thai date
    const dimsText = extractOverallDimensions(meta, bom);
    const dateText = formatThaiDate(meta?.updatedAt);

    ctx.textAlign = 'right';
    if (dimsText) {
      ctx.font = `600 23px ${FONT_FAMILY}`;
      const pillW = Math.min(620, ctx.measureText(dimsText).width + 52);
      const pillX = SPEC_SHEET_WIDTH - padX - pillW;
      drawRoundedRect(ctx, pillX, 52, pillW, 52, 14);
      ctx.fillStyle = 'rgba(245, 215, 192, 0.1)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(201, 155, 104, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#F5D7C0';
      ctx.fillText(dimsText, SPEC_SHEET_WIDTH - padX - 26, 86);
    }

    if (dateText) {
      ctx.fillStyle = 'rgba(245, 215, 192, 0.58)';
      ctx.font = `500 18px ${FONT_FAMILY}`;
      ctx.fillText(`อัปเดต ${dateText}`, SPEC_SHEET_WIDTH - padX, 128);
    }
    ctx.textAlign = 'left';

    // Header separator line
    ctx.strokeStyle = 'rgba(201, 155, 104, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, 142);
    ctx.lineTo(SPEC_SHEET_WIDTH - padX, 142);
    ctx.stroke();

    // 3. 2x2 Showcase Views Grid (Left section)
    const gridX = padX;
    const gridY = 166;
    const gap = 22;
    const cellW = 796;
    const cellH = 634;

    const viewCards = [
      { key: 'front', label: 'มุมหน้าตรง', sub: 'Front View', col: 0, row: 0 },
      { key: 'leftIso', label: 'มุมเฉียงซ้าย', sub: 'Left 3/4 View', col: 1, row: 0 },
      { key: 'rightIso', label: 'มุมเฉียงขวา', sub: 'Right 3/4 View', col: 0, row: 1 },
      { key: 'top', label: 'มุมบน Top View', sub: 'Top Plan View', col: 1, row: 1 },
    ];

    const loadedImages = await Promise.all(
      viewCards.map((card) => loadImageFromDataUrl(shots[card.key]))
    );

    for (let i = 0; i < viewCards.length; i += 1) {
      const card = viewCards[i];
      const img = loadedImages[i];
      const cx = gridX + card.col * (cellW + gap);
      const cy = gridY + card.row * (cellH + gap);

      ctx.save();
      drawRoundedRect(ctx, cx, cy, cellW, cellH, 18);
      ctx.fillStyle = '#0d0a11';
      ctx.fill();
      ctx.clip();

      if (img && img.width > 0 && img.height > 0) {
        // Fit whole image inside frame (contain) so no edge of the booth/cake is ever cropped
        const scale = Math.min(cellW / img.width, cellH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const drawX = cx + (cellW - drawW) * 0.5;
        const drawY = cy + (cellH - drawH) * 0.5;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      } else {
        ctx.fillStyle = 'rgba(245, 215, 192, 0.35)';
        ctx.font = `500 24px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.fillText(`ไม่มีภาพ${card.label}`, cx + cellW * 0.5, cy + cellH * 0.5);
        ctx.textAlign = 'left';
      }

      // Frosted dark badge for Thai view label
      ctx.font = `700 21px ${FONT_FAMILY}`;
      const badgeLabel = card.label;
      const badgeW = ctx.measureText(badgeLabel).width + 38;
      drawRoundedRect(ctx, cx + 18, cy + 18, badgeW, 42, 11);
      ctx.fillStyle = 'rgba(18, 13, 22, 0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(201, 155, 104, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = '#F8EBDD';
      ctx.fillText(badgeLabel, cx + 37, cy + 46);

      ctx.restore();

      // Frame border
      drawRoundedRect(ctx, cx, cy, cellW, cellH, 18);
      ctx.strokeStyle = 'rgba(201, 155, 104, 0.3)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 4. Right Sidebar Panel (BOM, Totals & Color Palette)
    const sideX = gridX + cellW * 2 + gap + 26;
    const sideY = gridY;
    const sideW = SPEC_SHEET_WIDTH - padX - sideX;
    const sideH = cellH * 2 + gap;

    drawRoundedRect(ctx, sideX, sideY, sideW, sideH, 20);
    ctx.fillStyle = 'rgba(28, 21, 34, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 155, 104, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const innerX = sideX + 28;
    const innerW = sideW - 56;
    let cursorY = sideY + 46;

    // Section A: Itemized Pieces + Dimensions
    ctx.fillStyle = '#E3BE91';
    ctx.font = `700 24px ${FONT_FAMILY}`;
    ctx.fillText('รายการชิ้นงานและขนาด (cm)', innerX, cursorY);
    cursorY += 16;

    ctx.strokeStyle = 'rgba(201, 155, 104, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerX, cursorY);
    ctx.lineTo(innerX + innerW, cursorY);
    ctx.stroke();
    cursorY += 26;

    const rawItems = Array.isArray(bom?.items)
      ? bom.items
      : Array.isArray(bom?.rows)
      ? bom.rows
      : Array.isArray(bom?.lines)
      ? bom.lines
      : [];

    // Reserve fixed space at bottom of sidebar for Totals + Color Palette
    const paletteSectionH = 158;
    const totalsSectionH = 224;
    const listMaxY = sideY + sideH - paletteSectionH - totalsSectionH - 26;
    const rowHeight = 56;
    const maxVisibleRows = Math.max(1, Math.floor((listMaxY - cursorY) / rowHeight));
    const displayItems = rawItems.slice(0, maxVisibleRows);

    if (displayItems.length === 0) {
      ctx.fillStyle = 'rgba(245, 215, 192, 0.5)';
      ctx.font = `400 20px ${FONT_FAMILY}`;
      ctx.fillText('ยังไม่มีรายการชิ้นงานในฉาก', innerX, cursorY + 12);
    } else {
      for (let i = 0; i < displayItems.length; i += 1) {
        const item = displayItems[i] || {};
        const name = item.name || item.label || item.title || `ชิ้นงาน ${i + 1}`;
        const dimStr = formatItemDimension(item);
        const qtyStr = item.qty > 1 || item.quantity > 1 ? ` ×${item.qty || item.quantity}` : '';
        const rowCost = Number(
          item.estPrice ?? item.productionCost ?? item.cost ?? item.subtotal ?? item.totalCost ?? 0
        );

        // Subtle alternating row backdrop
        if (i % 2 === 0) {
          drawRoundedRect(ctx, innerX - 10, cursorY - 22, innerW + 20, rowHeight - 6, 10);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
          ctx.fill();
        }

        ctx.fillStyle = '#FAF6F2';
        ctx.font = `600 20px ${FONT_FAMILY}`;
        const costReserve = rowCost > 0 ? 132 : 0;
        ctx.fillText(
          fitTextEllipsis(ctx, `${i + 1}. ${name}${qtyStr}`, innerW - costReserve),
          innerX,
          cursorY
        );

        if (rowCost > 0) {
          ctx.textAlign = 'right';
          ctx.fillStyle = '#E3BE91';
          ctx.font = `600 19px ${FONT_FAMILY}`;
          ctx.fillText(formatBaht(rowCost), innerX + innerW, cursorY);
          ctx.textAlign = 'left';
        }

        if (dimStr) {
          ctx.fillStyle = 'rgba(245, 215, 192, 0.66)';
          ctx.font = `400 17px ${FONT_FAMILY}`;
          ctx.fillText(fitTextEllipsis(ctx, dimStr, innerW - 20), innerX + 20, cursorY + 23);
        }

        cursorY += rowHeight;
      }

      if (rawItems.length > displayItems.length) {
        const hiddenCount = rawItems.length - displayItems.length;
        ctx.fillStyle = 'rgba(227, 190, 145, 0.78)';
        ctx.font = `500 18px ${FONT_FAMILY}`;
        ctx.fillText(`+ อีก ${hiddenCount} รายการในโปรเจกต์`, innerX + 8, cursorY + 2);
      }
    }

    // Section B: Separated Banknote vs Production Totals
    const totalsY = sideY + sideH - paletteSectionH - totalsSectionH - 12;
    drawRoundedRect(ctx, innerX - 6, totalsY, innerW + 12, totalsSectionH, 16);
    ctx.fillStyle = 'rgba(16, 12, 21, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 155, 104, 0.35)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const { banknoteTotal, banknoteCount, productionTotal, grandTotal } =
      extractBudgetTotals(bom);

    let ty = totalsY + 38;
    ctx.fillStyle = '#E3BE91';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText('สรุปงบประมาณโดยประมาณ', innerX + 14, ty);

    ty += 38;
    const bankLabel =
      banknoteCount > 0
        ? `ยอดธนบัตรเงินสด (${banknoteCount.toLocaleString('th-TH')} ใบ)`
        : 'ยอดธนบัตรเงินสดในงาน';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 19px ${FONT_FAMILY}`;
    ctx.fillText(bankLabel, innerX + 14, ty);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#86EFAC';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText(formatBaht(banknoteTotal), innerX + innerW - 10, ty);
    ctx.textAlign = 'left';

    ty += 36;
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 19px ${FONT_FAMILY}`;
    ctx.fillText('ค่าผลิตและอุปกรณ์ตกแต่ง', innerX + 14, ty);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F5D7C0';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText(formatBaht(productionTotal), innerX + innerW - 10, ty);
    ctx.textAlign = 'left';

    ty += 22;
    ctx.strokeStyle = 'rgba(201, 155, 104, 0.25)';
    ctx.beginPath();
    ctx.moveTo(innerX + 14, ty);
    ctx.lineTo(innerX + innerW - 10, ty);
    ctx.stroke();

    ty += 38;
    ctx.fillStyle = '#FAF6F2';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText('รวมประมาณการทั้งหมด', innerX + 14, ty);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F5D7C0';
    ctx.font = `700 28px ${FONT_FAMILY}`;
    ctx.fillText(formatBaht(grandTotal), innerX + innerW - 10, ty);
    ctx.textAlign = 'left';

    // Section C: Color Palette Swatches + HEX Codes
    const palY = sideY + sideH - paletteSectionH + 10;
    ctx.fillStyle = '#E3BE91';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText('โทนสีหลัก (Color Palette)', innerX, palY + 18);

    const normalizedPalette = (Array.isArray(colorPalette) ? colorPalette : [])
      .map((entry) => (typeof entry === 'string' ? entry : entry?.hex || entry?.color || null))
      .filter(Boolean)
      .slice(0, 6);

    if (normalizedPalette.length > 0) {
      const cols = Math.min(normalizedPalette.length, 3);
      const chipGap = 12;
      const chipW = (innerW - chipGap * (cols - 1)) / cols;
      const chipH = 52;

      for (let i = 0; i < normalizedPalette.length; i += 1) {
        const hex = String(normalizedPalette[i]).toUpperCase();
        const col = i % cols;
        const row = Math.floor(i / cols);
        const sx = innerX + col * (chipW + chipGap);
        const sy = palY + 34 + row * (chipH + 10);

        drawRoundedRect(ctx, sx, sy, chipW, chipH, 11);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Color swatch square
        drawRoundedRect(ctx, sx + 9, sy + 9, 34, 34, 8);
        ctx.fillStyle = hex;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // HEX text
        ctx.fillStyle = '#F3EAE2';
        ctx.font = `600 16px ui-monospace, "Cascadia Code", Consolas, monospace`;
        ctx.fillText(fitTextEllipsis(ctx, hex, chipW - 58), sx + 52, sy + 32);
      }
    } else {
      ctx.fillStyle = 'rgba(245, 215, 192, 0.48)';
      ctx.font = `400 18px ${FONT_FAMILY}`;
      ctx.fillText('ไม่ได้ระบุโทนสี', innerX, palY + 56);
    }

    return canvas.toDataURL('image/png');
  } finally {
    // Release large offscreen bitmap memory immediately (critical on iOS Safari)
    canvas.width = 0;
    canvas.height = 0;
  }
}

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(',');
  const header = parts[0] || '';
  const base64 = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Triggers a browser file download from a PNG DataURL, using a temporary Blob URL
 * when available for reliable large-image downloads across desktop and mobile Safari.
 */
export function downloadDataUrl(dataUrl, fileName = 'flower2u-studio3d.png') {
  if (!dataUrl || typeof document === 'undefined') return false;

  let href = dataUrl;
  let blobUrl = null;
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = dataUrlToBlob(dataUrl);
      blobUrl = URL.createObjectURL(blob);
      href = blobUrl;
    }
  } catch {
    href = dataUrl;
  }

  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (blobUrl) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore cleanup failure
      }
    }, 5000);
  }
  return true;
}

/**
 * Shares a PNG DataURL using the Web Share API with File attachment on supported
 * mobile devices (iOS/Android), gracefully falling back to file download on desktop.
 */
export async function shareDataUrlOrDownload(
  dataUrl,
  fileName = 'flower2u-studio3d.png',
  title = 'Flower2U Studio 3D'
) {
  if (!dataUrl) {
    return { shared: false, downloaded: false };
  }

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const blob = dataUrlToBlob(dataUrl);
      const file = new File([blob], fileName, { type: blob.type || 'image/png' });
      const shareData = { title, files: [file] };

      if (typeof navigator.canShare !== 'function' || navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return { shared: true, downloaded: false };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { shared: false, downloaded: false, cancelled: true };
      }
      // Any non-cancel error falls through gracefully to download
    }
  }

  const downloaded = downloadDataUrl(dataUrl, fileName);
  return { shared: false, downloaded };
}
