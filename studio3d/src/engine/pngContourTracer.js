import * as THREE from 'three';

/**
 * Pure-JS Marching Squares Contour Tracer & 3D Extruded Cutout Board Builder
 * Works in both Browser and Node.js test environments without requiring DOM APIs.
 */

const FALLBACK_RECT = [[[0, 0], [1, 0], [1, 1], [0, 1]]];

/**
 * Marching Squares lookup table (4-bit index: tl=8, tr=4, br=2, bl=1).
 * Segments are directed so the opaque region (1) always lies on the right-hand side
 * in image Y-down coordinates. Saddle cases (5 and 10) disconnect diagonal 1s to avoid
 * self-touching pinch vertices during Three.js Shape extrusion.
 */
const MS_SEGMENTS = {
  0: [],
  1: [['L', 'B']],
  2: [['B', 'R']],
  3: [['L', 'R']],
  4: [['R', 'T']],
  5: [['L', 'B'], ['R', 'T']],
  6: [['B', 'T']],
  7: [['L', 'T']],
  8: [['T', 'L']],
  9: [['T', 'B']],
  10: [['T', 'L'], ['B', 'R']],
  11: [['T', 'R']],
  12: [['R', 'L']],
  13: [['R', 'B']],
  14: [['B', 'L']],
  15: [],
};

function clamp01(val) {
  return val < 0 ? 0 : val > 1 ? 1 : val;
}

/**
 * Signed area of a 2D polygon using the shoelace formula.
 * Positive = counter-clockwise in standard X-right / Y-up space.
 */
export function polygonSignedArea(points) {
  const n = points.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % n];
    sum += x1 * y2 - x2 * y1;
  }
  return sum * 0.5;
}

/**
 * Ray-casting point-in-polygon test.
 * @param {[number, number]} point
 * @param {Array<[number, number]>} polygon
 */
export function pointInPolygon(point, polygon) {
  const [px, py] = point;
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointToSegmentDistSq(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) {
    const ex = p[0] - a[0];
    const ey = p[1] - a[1];
    return ex * ex + ey * ey;
  }
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = a[0] + t * dx;
  const projY = a[1] + t * dy;
  const ex = p[0] - projX;
  const ey = p[1] - projY;
  return ex * ex + ey * ey;
}

function rdpOpen(points, epsSq) {
  if (points.length <= 2) return points;
  let maxDistSq = -1;
  let maxIdx = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i += 1) {
    const dSq = pointToSegmentDistSq(points[i], start, end);
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      maxIdx = i;
    }
  }

  if (maxDistSq > epsSq) {
    const left = rdpOpen(points.slice(0, maxIdx + 1), epsSq);
    const right = rdpOpen(points.slice(maxIdx), epsSq);
    return left.slice(0, -1).concat(right);
  }
  return [start, end];
}

function removeCollinearClosed(points, epsSq = 1e-9) {
  if (points.length <= 3) return points;
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const prev = out.length > 0 ? out[out.length - 1] : points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    if (pointToSegmentDistSq(curr, prev, next) > epsSq) {
      out.push(curr);
    }
  }
  return out.length >= 3 ? out : points.slice(0, 3);
}

/**
 * Closed-loop Ramer-Douglas-Peucker polygon simplification.
 * Splits at the two farthest opposite vertices so corners are preserved cleanly.
 * @param {Array<[number, number]>} points
 * @param {number} epsilon
 */
export function simplifyPolygon(points, epsilon = 1.2) {
  if (!Array.isArray(points) || points.length <= 3) {
    return points ? points.slice() : [];
  }

  const cleaned = removeCollinearClosed(points, 1e-9);
  if (cleaned.length <= 3) return cleaned;

  const eps = Math.max(0, Number(epsilon) || 0);
  if (eps === 0) return cleaned;
  const epsSq = eps * eps;

  // Find two maximally distant vertices as anchor seam points
  let idxA = 0;
  let maxD = -1;
  const p0 = cleaned[0];
  for (let i = 1; i < cleaned.length; i += 1) {
    const dx = cleaned[i][0] - p0[0];
    const dy = cleaned[i][1] - p0[1];
    const d = dx * dx + dy * dy;
    if (d > maxD) {
      maxD = d;
      idxA = i;
    }
  }

  let idxB = 0;
  maxD = -1;
  const pA = cleaned[idxA];
  for (let i = 0; i < cleaned.length; i += 1) {
    const dx = cleaned[i][0] - pA[0];
    const dy = cleaned[i][1] - pA[1];
    const d = dx * dx + dy * dy;
    if (d > maxD) {
      maxD = d;
      idxB = i;
    }
  }

  if (idxA === idxB) return cleaned;

  const lo = Math.min(idxA, idxB);
  const hi = Math.max(idxA, idxB);

  const chain1 = cleaned.slice(lo, hi + 1);
  const chain2 = cleaned.slice(hi).concat(cleaned.slice(0, lo + 1));

  const simp1 = rdpOpen(chain1, epsSq);
  const simp2 = rdpOpen(chain2, epsSq);

  const merged = simp1.slice(0, -1).concat(simp2.slice(0, -1));
  if (merged.length < 3) return cleaned.slice(0, 3);
  return removeCollinearClosed(merged, epsSq * 0.25);
}

function edgeMidpointDoubled(cx, cy, edge) {
  switch (edge) {
    case 'T':
      return [cx * 2 + 1, cy * 2];
    case 'R':
      return [cx * 2 + 2, cy * 2 + 1];
    case 'B':
      return [cx * 2 + 1, cy * 2 + 2];
    case 'L':
    default:
      return [cx * 2, cy * 2 + 1];
  }
}

function edgeCrossingSubpixel(cx, cy, edge, alphaGrid, pw, alphaThreshold) {
  let a0 = 0;
  let a1 = 0;
  let x0 = cx;
  let y0 = cy;
  let dx = 0;
  let dy = 0;

  switch (edge) {
    case 'T':
      a0 = alphaGrid[cy * pw + cx];
      a1 = alphaGrid[cy * pw + cx + 1];
      x0 = cx;
      y0 = cy;
      dx = 1;
      dy = 0;
      break;
    case 'R':
      a0 = alphaGrid[cy * pw + cx + 1];
      a1 = alphaGrid[(cy + 1) * pw + cx + 1];
      x0 = cx + 1;
      y0 = cy;
      dx = 0;
      dy = 1;
      break;
    case 'B':
      a0 = alphaGrid[(cy + 1) * pw + cx];
      a1 = alphaGrid[(cy + 1) * pw + cx + 1];
      x0 = cx;
      y0 = cy + 1;
      dx = 1;
      dy = 0;
      break;
    case 'L':
    default:
      a0 = alphaGrid[cy * pw + cx];
      a1 = alphaGrid[(cy + 1) * pw + cx];
      x0 = cx;
      y0 = cy;
      dx = 0;
      dy = 1;
      break;
  }

  const denom = a1 - a0;
  let t = 0.5;
  if (Math.abs(denom) > 1e-3) {
    t = (alphaThreshold - a0) / denom;
    if (t < 0.08) t = 0.08;
    else if (t > 0.92) t = 0.92;
  }

  // Convert padded grid coords to original image pixel space [0..w, 0..h]
  return [x0 + dx * t - 0.5, y0 + dy * t - 0.5];
}

/**
 * Zero-shrinkage corner-preserving Taubin (lambda/mu) smoothing for closed 2D polygons.
 * Pre-locks sharp convex corners and sharp concave V-notches using a windowed chord angle
 * so smooth organic curves lose Marching Squares staircase jitter with zero volume shrinkage.
 *
 * @param {Array<[number, number]>} points
 * @param {number} [passes=4]
 * @param {number} [lambda=0.45]
 * @param {number} [mu=-0.47]
 * @param {number} [cornerCosThreshold=0.55]
 * @returns {Array<[number, number]>}
 */
export function taubinSmoothClosedPolygon(
  points,
  passes = 4,
  lambda = 0.45,
  mu = -0.47,
  cornerCosThreshold = 0.55
) {
  if (!Array.isArray(points) || points.length < 6 || passes <= 0) {
    return Array.isArray(points) ? points.slice() : [];
  }

  const n = points.length;
  const k = n >= 12 ? Math.max(2, Math.min(4, Math.floor(n / 40))) : 1;
  const locked = new Uint8Array(n);

  // Pre-identify sharp convex corners and sharp concave V-notches once on input loop
  for (let i = 0; i < n; i += 1) {
    const prevK = points[(i - k + n) % n];
    const curr = points[i];
    const nextK = points[(i + k) % n];

    const dx1 = curr[0] - prevK[0];
    const dy1 = curr[1] - prevK[1];
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = nextK[0] - curr[0];
    const dy2 = nextK[1] - curr[1];
    const len2 = Math.hypot(dx2, dy2);

    if (len1 < 1e-9 || len2 < 1e-9) {
      locked[i] = 1;
      continue;
    }

    const v1x = dx1 / len1;
    const v1y = dy1 / len1;
    const v2x = dx2 / len2;
    const v2y = dy2 / len2;
    if (v1x * v2x + v1y * v2y <= cornerCosThreshold) {
      locked[i] = 1;
    }
  }

  let current = points.map(([x, y]) => [x, y]);

  for (let pass = 0; pass < passes; pass += 1) {
    // Step 1: shrink pass (factor = lambda)
    const shrunk = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const curr = current[i];
      if (locked[i]) {
        shrunk[i] = curr;
        continue;
      }
      const prev = current[(i - 1 + n) % n];
      const next = current[(i + 1) % n];
      const avgX = 0.5 * (prev[0] + next[0]);
      const avgY = 0.5 * (prev[1] + next[1]);
      shrunk[i] = [
        curr[0] + lambda * (avgX - curr[0]),
        curr[1] + lambda * (avgY - curr[1]),
      ];
    }

    // Step 2: inflate pass (factor = mu)
    const inflated = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const curr = shrunk[i];
      if (locked[i]) {
        inflated[i] = curr;
        continue;
      }
      const prev = shrunk[(i - 1 + n) % n];
      const next = shrunk[(i + 1) % n];
      const avgX = 0.5 * (prev[0] + next[0]);
      const avgY = 0.5 * (prev[1] + next[1]);
      inflated[i] = [
        curr[0] + mu * (avgX - curr[0]),
        curr[1] + mu * (avgY - curr[1]),
      ];
    }

    current = inflated;
  }

  return current;
}

/**
 * Corner-preserving Chaikin subdivision smoothing for closed 2D polygons.
 * Smooth bends (dot(v1, v2) > cornerCosThreshold) are subdivided; sharp corners are preserved verbatim.
 *
 * @param {Array<[number, number]>} points
 * @param {number} [passes=2]
 * @param {number} [cornerCosThreshold=0.65]
 * @returns {Array<[number, number]>}
 */
export function smoothClosedPolygon(points, passes = 2, cornerCosThreshold = 0.65) {
  if (!Array.isArray(points) || points.length < 3 || passes <= 0) {
    return Array.isArray(points) ? points.slice() : [];
  }

  let current = points;
  for (let pass = 0; pass < passes; pass += 1) {
    const n = current.length;
    if (n < 3) break;
    const nextPts = [];

    for (let i = 0; i < n; i += 1) {
      const prev = current[(i - 1 + n) % n];
      const curr = current[i];
      const next = current[(i + 1) % n];

      const dx1 = curr[0] - prev[0];
      const dy1 = curr[1] - prev[1];
      const len1 = Math.hypot(dx1, dy1);
      const dx2 = next[0] - curr[0];
      const dy2 = next[1] - curr[1];
      const len2 = Math.hypot(dx2, dy2);

      if (len1 < 1e-9 || len2 < 1e-9) {
        nextPts.push(curr);
        continue;
      }

      const v1x = dx1 / len1;
      const v1y = dy1 / len1;
      const v2x = dx2 / len2;
      const v2y = dy2 / len2;
      const dot = v1x * v2x + v1y * v2y;

      if (dot > cornerCosThreshold) {
        const step = 0.25 * Math.min(len1, len2);
        nextPts.push(
          [curr[0] - v1x * step, curr[1] - v1y * step],
          [curr[0] + v2x * step, curr[1] + v2y * step]
        );
      } else {
        nextPts.push(curr);
      }
    }

    current = nextPts;
  }

  return current;
}

/**
 * Extracts outer silhouette polygons and inner cutout hole polygons from raw RGBA pixel data.
 * Coordinates are normalized to [0..1]: u left->right, v bottom->top (image top Y=0 -> v=1).
 *
 * @param {Uint8Array|Uint8ClampedArray|number[]} rgbaData
 * @param {number} width
 * @param {number} height
 * @param {object} [options]
 * @returns {{ outerPolygons: Array<Array<[number, number]>>, holePolygons: Array<Array<[number, number]>> }}
 */
export function extractAlphaContours(rgbaData, width, height, options = {}) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);

  if (!rgbaData || w <= 0 || h <= 0 || rgbaData.length < w * h * 4) {
    return { outerPolygons: FALLBACK_RECT.map((p) => p.map((pt) => [...pt])), holePolygons: [] };
  }

  const alphaThreshold = options.alphaThreshold ?? 115;
  const defaultMinArea = Math.max(3, Math.min(16, w * h * 0.0008));
  const minArea = options.minArea ?? defaultMinArea;
  const baseEpsilon =
    options.epsilon ?? Math.max(0.2, Math.min(0.42, Math.max(w, h) * 0.0005));
  const maxPointsPerLoop = options.maxPointsPerLoop ?? 1600;

  // Build binary mask and raw alpha grid with 1-pixel transparent padding border
  const pw = w + 2;
  const ph = h + 2;
  const mask = new Uint8Array(pw * ph);
  const alphaGrid = new Uint8Array(pw * ph);
  let opaqueCount = 0;

  for (let y = 0; y < h; y += 1) {
    const rowOffset = (y + 1) * pw + 1;
    const rgbaRow = y * w * 4;
    for (let x = 0; x < w; x += 1) {
      const a = rgbaData[rgbaRow + x * 4 + 3];
      alphaGrid[rowOffset + x] = a;
      if (a >= alphaThreshold) {
        mask[rowOffset + x] = 1;
        opaqueCount += 1;
      }
    }
  }

  if (opaqueCount === 0) {
    return { outerPolygons: FALLBACK_RECT.map((p) => p.map((pt) => [...pt])), holePolygons: [] };
  }

  // Extract directed boundary segments using doubled integer keys + sub-pixel alpha crossings
  const stride = pw * 2 + 2;
  const nextEdgeMap = new Map();

  for (let cy = 0; cy < ph - 1; cy += 1) {
    const topRow = cy * pw;
    const botRow = (cy + 1) * pw;
    for (let cx = 0; cx < pw - 1; cx += 1) {
      const tl = mask[topRow + cx];
      const tr = mask[topRow + cx + 1];
      const br = mask[botRow + cx + 1];
      const bl = mask[botRow + cx];
      const caseId = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (caseId === 0 || caseId === 15) continue;

      const segs = MS_SEGMENTS[caseId];
      for (let s = 0; s < segs.length; s += 1) {
        const [fromEdge, toEdge] = segs[s];
        const [fx, fy] = edgeMidpointDoubled(cx, cy, fromEdge);
        const [tx, ty] = edgeMidpointDoubled(cx, cy, toEdge);
        const fromKey = fy * stride + fx;
        const toKey = ty * stride + tx;
        const [sx, sy] = edgeCrossingSubpixel(cx, cy, fromEdge, alphaGrid, pw, alphaThreshold);
        nextEdgeMap.set(fromKey, { toKey, sx, sy });
      }
    }
  }

  // Trace closed contour loops
  const visited = new Set();
  const rawLoops = [];

  for (const startKey of nextEdgeMap.keys()) {
    if (visited.has(startKey)) continue;
    const loopPx = [];
    let currKey = startKey;
    let safety = 0;
    const maxSteps = nextEdgeMap.size + 4;

    while (currKey !== undefined && !visited.has(currKey) && safety < maxSteps) {
      visited.add(currKey);
      const entry = nextEdgeMap.get(currKey);
      if (!entry) break;
      loopPx.push([entry.sx, entry.sy]);
      currKey = entry.toKey;
      safety += 1;
      if (currKey === startKey) break;
    }

    if (loopPx.length >= 3) {
      const areaPx = Math.abs(polygonSignedArea(loopPx));
      if (areaPx >= minArea) {
        const preSmoothed =
          loopPx.length >= 16
            ? taubinSmoothClosedPolygon(loopPx, 4, 0.45, -0.47, 0.55)
            : loopPx;
        let simplified = simplifyPolygon(preSmoothed, baseEpsilon);
        // Adaptively coarsen only if loop exceeds vertex budget
        let adaptiveEps = baseEpsilon;
        while (simplified.length > maxPointsPerLoop && adaptiveEps < Math.max(w, h) * 0.08) {
          adaptiveEps *= 1.35;
          simplified = simplifyPolygon(preSmoothed, adaptiveEps);
        }

        // 1 light corner-preserving Chaikin refinement pass within vertex budget
        let smoothed = simplified;
        if (smoothed.length * 2 <= maxPointsPerLoop) {
          const candidate = smoothClosedPolygon(smoothed, 1, 0.72);
          if (candidate.length <= maxPointsPerLoop) {
            smoothed = candidate;
          }
        }

        // Enforce vertex budget cap if needed
        let capEps = baseEpsilon;
        while (smoothed.length > maxPointsPerLoop && capEps < Math.max(w, h) * 0.08) {
          capEps *= 1.35;
          smoothed = simplifyPolygon(smoothed, capEps);
        }

        if (smoothed.length >= 3) {
          // Normalize to u: 0..1 (left->right), v: 0..1 (bottom->top)
          const normalized = smoothed.map(([px, py]) => [
            clamp01(px / w),
            clamp01(1 - py / h),
          ]);
          const normArea = Math.abs(polygonSignedArea(normalized));
          if (normArea > 1e-6) {
            rawLoops.push({ points: normalized, absArea: normArea });
          }
        }
      }
    }
  }

  if (rawLoops.length === 0) {
    return { outerPolygons: FALLBACK_RECT.map((p) => p.map((pt) => [...pt])), holePolygons: [] };
  }

  // Classify outer silhouettes vs inner holes via point-in-polygon nesting depth
  const outerPolygons = [];
  const holePolygons = [];

  for (let i = 0; i < rawLoops.length; i += 1) {
    const candidate = rawLoops[i];
    const probePoint = candidate.points[0];
    let depth = 0;

    for (let j = 0; j < rawLoops.length; j += 1) {
      if (i === j) continue;
      if (rawLoops[j].absArea > candidate.absArea && pointInPolygon(probePoint, rawLoops[j].points)) {
        depth += 1;
      }
    }

    const signed = polygonSignedArea(candidate.points);
    if (depth % 2 === 0) {
      // Outer contour: enforce CCW (positive signed area in u/v space)
      const ccw = signed >= 0 ? candidate.points : [...candidate.points].reverse();
      outerPolygons.push(ccw);
    } else {
      // Cutout hole: enforce CW (negative signed area in u/v space)
      const cw = signed <= 0 ? candidate.points : [...candidate.points].reverse();
      holePolygons.push(cw);
    }
  }

  if (outerPolygons.length === 0) {
    return { outerPolygons: FALLBACK_RECT.map((p) => p.map((pt) => [...pt])), holePolygons: [] };
  }

  return { outerPolygons, holePolygons };
}

/**
 * Builds a centered, floor-sitting THREE.ExtrudeGeometry from normalized alpha contours
 * with pixel-accurate UV projection for the front and back PNG faces.
 *
 * @param {Array<Array<[number, number]>>} outerPolygons
 * @param {Array<Array<[number, number]>>} holePolygons
 * @param {number} widthM - Width in Three.js meters (1 unit = 100 cm)
 * @param {number} heightM - Height in Three.js meters
 * @param {number} thicknessM - Extrusion thickness in meters
 * @returns {THREE.ExtrudeGeometry}
 */
export function buildExtrudedBoardGeometry(
  outerPolygons,
  holePolygons = [],
  widthM = 1,
  heightM = 1,
  thicknessM = 0.01
) {
  const safeW = Math.max(0.01, Number(widthM) || 1);
  const safeH = Math.max(0.01, Number(heightM) || 1);
  const safeT = Math.max(0.001, Number(thicknessM) || 0.01);

  const validOuters =
    Array.isArray(outerPolygons) && outerPolygons.length > 0
      ? outerPolygons.filter((poly) => Array.isArray(poly) && poly.length >= 3)
      : FALLBACK_RECT;

  const usableOuters = validOuters.length > 0 ? validOuters : FALLBACK_RECT;
  const validHoles = Array.isArray(holePolygons)
    ? holePolygons.filter((poly) => Array.isArray(poly) && poly.length >= 3)
    : [];

  // Map outer contours into Three.js Shapes centered on X and resting on floor Y = 0
  const shapeEntries = usableOuters.map((poly) => {
    const signed = polygonSignedArea(poly);
    const ordered = signed >= 0 ? poly : [...poly].reverse();
    const shape = new THREE.Shape();
    ordered.forEach(([u, v], idx) => {
      const x = (u - 0.5) * safeW;
      const y = v * safeH;
      if (idx === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
    return { shape, poly: ordered, absArea: Math.abs(signed) };
  });

  // Attach each hole to its smallest enclosing outer shape
  for (let hIdx = 0; hIdx < validHoles.length; hIdx += 1) {
    const holePoly = validHoles[hIdx];
    const probe = holePoly[0];
    let bestParent = null;

    for (let oIdx = 0; oIdx < shapeEntries.length; oIdx += 1) {
      const entry = shapeEntries[oIdx];
      if (pointInPolygon(probe, entry.poly)) {
        if (!bestParent || entry.absArea < bestParent.absArea) {
          bestParent = entry;
        }
      }
    }

    if (bestParent) {
      const signed = polygonSignedArea(holePoly);
      const orderedHole = signed <= 0 ? holePoly : [...holePoly].reverse();
      const holePath = new THREE.Path();
      orderedHole.forEach(([u, v], idx) => {
        const x = (u - 0.5) * safeW;
        const y = v * safeH;
        if (idx === 0) holePath.moveTo(x, y);
        else holePath.lineTo(x, y);
      });
      holePath.closePath();
      bestParent.shape.holes.push(holePath);
    }
  }

  const geometry = new THREE.ExtrudeGeometry(
    shapeEntries.map((e) => e.shape),
    {
      depth: safeT,
      bevelEnabled: false,
      steps: 1,
    }
  );

  // Center extrusion thickness along Z = 0
  geometry.translate(0, 0, -safeT / 2);

  // Split triangles into 3 clean material groups:
  // Group 0: Front face (nz > 0.85)  — PNG front artwork (normal left-to-right UV)
  // Group 1: Extruded side edge      — Solid foam/edge color
  // Group 2: Back face  (nz < -0.85) — Solid backColor OR optional 2nd back PNG (un-mirrored UV!)
  const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry;
  const srcPos = nonIndexed.attributes.position;
  const srcNorm = nonIndexed.attributes.normal;
  const vertCount = srcPos.count;

  const frontPos = [];
  const frontNorm = [];
  const frontUv = [];
  const edgePos = [];
  const edgeNorm = [];
  const edgeUv = [];
  const backPos = [];
  const backNorm = [];
  const backUv = [];

  for (let i = 0; i + 2 < vertCount; i += 3) {
    const x0 = srcPos.getX(i);
    const y0 = srcPos.getY(i);
    const z0 = srcPos.getZ(i);
    const x1 = srcPos.getX(i + 1);
    const y1 = srcPos.getY(i + 1);
    const z1 = srcPos.getZ(i + 1);
    const x2 = srcPos.getX(i + 2);
    const y2 = srcPos.getY(i + 2);
    const z2 = srcPos.getZ(i + 2);

    // Compute geometric triangle normal
    const e1x = x1 - x0;
    const e1y = y1 - y0;
    const e1z = z1 - z0;
    const e2x = x2 - x0;
    const e2y = y2 - y0;
    const e2z = z2 - z0;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    const unitNz = nz / len;

    let dstPos = edgePos;
    let dstNorm = edgeNorm;
    let dstUv = edgeUv;
    let flipU = false;

    if (unitNz > 0.85) {
      dstPos = frontPos;
      dstNorm = frontNorm;
      dstUv = frontUv;
    } else if (unitNz < -0.85) {
      dstPos = backPos;
      dstNorm = backNorm;
      dstUv = backUv;
      flipU = true;
    }

    const tri = [
      [x0, y0, z0, i],
      [x1, y1, z1, i + 1],
      [x2, y2, z2, i + 2],
    ];
    for (let k = 0; k < 3; k += 1) {
      const [vx, vy, vz, idx] = tri[k];
      dstPos.push(vx, vy, vz);
      if (srcNorm) {
        dstNorm.push(srcNorm.getX(idx), srcNorm.getY(idx), srcNorm.getZ(idx));
      } else {
        dstNorm.push(nx / len, ny / len, unitNz);
      }
      const rawU = clamp01(vx / safeW + 0.5);
      const u = flipU ? clamp01(1 - rawU) : rawU;
      const v = clamp01(vy / safeH);
      dstUv.push(u, v);
    }
  }

  const frontVertCount = frontPos.length / 3;
  const edgeVertCount = edgePos.length / 3;
  const backVertCount = backPos.length / 3;

  const finalGeo = new THREE.BufferGeometry();
  finalGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([...frontPos, ...edgePos, ...backPos], 3)
  );
  finalGeo.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute([...frontNorm, ...edgeNorm, ...backNorm], 3)
  );
  finalGeo.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute([...frontUv, ...edgeUv, ...backUv], 2)
  );
  finalGeo.clearGroups();
  if (frontVertCount > 0) finalGeo.addGroup(0, frontVertCount, 0);
  if (edgeVertCount > 0) finalGeo.addGroup(frontVertCount, edgeVertCount, 1);
  if (backVertCount > 0) finalGeo.addGroup(frontVertCount + edgeVertCount, backVertCount, 2);

  geometry.dispose();
  if (nonIndexed !== geometry) nonIndexed.dispose();

  finalGeo.computeBoundingBox();
  finalGeo.computeBoundingSphere();
  return finalGeo;
}
