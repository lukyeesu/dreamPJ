import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { getSurfaceFinishMaterialProps } from '../../engine/surfaceFinishTextures.js';

const UP_AXIS = new THREE.Vector3(0, 1, 0);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function positiveOpt(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Ensures any BufferGeometry (including non-indexed built-ins like ExtrudeGeometry)
 * has a valid index attribute alongside position, uv, and outward normals.
 */
function ensureIndexedGeometry(geometry) {
  if (!geometry.index && geometry.attributes.position) {
    const count = geometry.attributes.position.count;
    const indices =
      count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i += 1) {
      indices[i] = i;
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  return geometry;
}

/**
 * Clamps vertex Y positions cleanly against floor/ceiling bounds and refreshes normals.
 */
function clampGeometryY(geometry, minY = 0, maxY = Infinity) {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    if (y < minY) pos.setY(i, minY);
    else if (y > maxY) pos.setY(i, maxY);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Projects natural planar top-down UVs onto horizontal cap/tray vertices of a LatheGeometry
 * so wood grain planks and marble slab veins flow straight across tabletops without polar pinching.
 */
function applyPlanarCapUVs(geom, maxRadius) {
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const uv = geom.attributes.uv;
  if (!pos || !norm || !uv) return geom;
  const span = Math.max(0.12, Number(maxRadius || 0.3) * 2);
  for (let i = 0; i < pos.count; i += 1) {
    if (Math.abs(norm.getY(i)) > 0.72) {
      uv.setXY(i, pos.getX(i) / span + 0.5, pos.getZ(i) / span + 0.5);
    }
  }
  uv.needsUpdate = true;
  return geom;
}

/**
 * Builds a LatheGeometry from [radius, y] pairs (strictly radius >= 0, bottom-to-top).
 */
function createLatheFromPairs(pairs, segments = 56) {
  let maxR = 0.1;
  const pts = pairs.map(([r, y]) => {
    const safeR = Math.max(0, r);
    if (safeR > maxR) maxR = safeR;
    return new THREE.Vector2(safeR, y);
  });
  const geom = new THREE.LatheGeometry(pts, segments);
  geom.computeVertexNormals();
  applyPlanarCapUVs(geom, maxR);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * 1. Saarinen Minimalist Tulip Pedestal Table (e.g. Ø60x73 cm)
 * Modular 3-part lathe sharing exact boundary (r, y) rings across base, leg, and top.
 */
function buildTulipParts(R, H, opts = {}) {
  const topH = clamp(
    positiveOpt(opts.topThicknessM, 0.026),
    0.012,
    Math.min(0.1, H * 0.25)
  );
  const baseR = clamp(positiveOpt(opts.baseRadiusM, 0.62 * R), 0.07, 0.7);
  const waistR = clamp(
    positiveOpt(opts.stemRadiusM, 0.085 * R),
    0.014,
    Math.min(0.14, R * 0.65, baseR * 0.75)
  );
  const baseH = clamp(
    positiveOpt(opts.baseHeightM, Math.min(0.14 * H, 0.12)),
    0.025,
    Math.max(0.03, H - topH - 0.1)
  );

  const flareTopY = H - topH;
  const waistY = lerp(baseH, flareTopY, 0.42);
  const flareTopMinR = Math.min(waistR + 0.012, R * 0.82);
  const flareTopR = clamp(
    Math.max(waistR * 1.6, 0.26 * R),
    flareTopMinR,
    R * 0.82
  );

  const lipTopY = 0.0085;
  const lipTopR = Math.min(baseR, Math.max(waistR * 1.12, baseR * 0.978));
  const ySpan = Math.max(0.01, waistY - lipTopY);
  const ratio = clamp((baseH - lipTopY) / ySpan, 0.01, 0.99);
  const tSeam = Math.pow(ratio, 1 / 1.55);
  const rawRSeam = lerp(lipTopR, waistR, 1 - Math.pow(1 - tSeam, 3.15));
  const rSeam = clamp(rawRSeam, Math.min(baseR, waistR * 1.05), baseR);
  const deltaR = rSeam - rawRSeam;

  // Part 1: Saucer base (y = 0 .. baseH)
  const basePts = [
    [0, 0],
    [baseR, 0],
    [baseR + 0.004 * R, 0.0025],
    [baseR, 0.0055],
    [lipTopR, lipTopY],
  ];
  const baseSteps = 12;
  for (let i = 1; i <= baseSteps; i += 1) {
    if (i === baseSteps) {
      basePts.push([rSeam, baseH]);
    } else {
      const s = i / baseSteps;
      const t = s * tSeam;
      const easeR = 1 - Math.pow(1 - t, 3.15);
      const easeY = Math.pow(t, 1.55);
      const r = clamp(
        lerp(lipTopR, waistR, easeR) + deltaR * s * s,
        waistR,
        baseR
      );
      const y = lerp(lipTopY, waistY, easeY);
      basePts.push([r, y]);
    }
  }
  basePts.push([0, baseH]);

  // Part 2: Tapered stem & upper trumpet leg (y = baseH .. H - topH)
  const legPts = [
    [0, baseH],
    [rSeam, baseH],
  ];
  const legLowerSteps = 10;
  for (let i = 1; i <= legLowerSteps; i += 1) {
    if (i === legLowerSteps) {
      legPts.push([waistR, waistY]);
    } else {
      const s = i / legLowerSteps;
      const t = lerp(tSeam, 1, s);
      const easeR = 1 - Math.pow(1 - t, 3.15);
      const easeY = Math.pow(t, 1.55);
      const r = Math.max(
        waistR,
        lerp(lipTopR, waistR, easeR) + deltaR * (1 - s) * (1 - s)
      );
      const y = lerp(lipTopY, waistY, easeY);
      legPts.push([r, y]);
    }
  }
  const upperSteps = 14;
  for (let i = 1; i <= upperSteps; i += 1) {
    const t = i / upperSteps;
    const easeR = Math.pow(t, 2.35);
    const r = lerp(waistR, flareTopR, easeR);
    const y = i === upperSteps ? flareTopY : lerp(waistY, flareTopY, t);
    legPts.push([r, y]);
  }
  legPts.push([0, flareTopY]);

  // Part 3: Seamless chamfered Saarinen tabletop (y = H - topH .. H)
  const topPts = [
    [0, flareTopY],
    [flareTopR, flareTopY],
    [lerp(flareTopR, R, 0.3), H - topH * 0.95],
    [lerp(flareTopR, R, 0.6), H - topH * 0.9],
    [lerp(flareTopR, R, 0.81), H - topH * 0.85],
    [lerp(flareTopR, R, 0.91), H - topH * 0.63],
    [lerp(flareTopR, R, 0.98), H - topH * 0.44],
    [R, H - topH * 0.35],
    [R, H - Math.min(0.004, topH * 0.22)],
    [0.996 * R, H - Math.min(0.0012, topH * 0.08)],
    [0.992 * R, H],
    [0, H],
  ];

  return [
    {
      key: 'tulip_base',
      geometry: createLatheFromPairs(basePts, 56),
      role: 'base',
    },
    {
      key: 'tulip_leg',
      geometry: createLatheFromPairs(legPts, 56),
      role: 'leg',
    },
    {
      key: 'tulip_top',
      geometry: createLatheFromPairs(topPts, 56),
      role: 'top',
    },
  ];
}

/**
 * 2. Conical / Hourglass Bar Table (e.g. Ø60x100 cm)
 * Modular 3-part lathe split cleanly at the real physical waist collar groove and tabletop underside.
 */
function buildHourglassParts(R, H, opts = {}) {
  const topH = clamp(
    positiveOpt(opts.topThicknessM, 0.02),
    0.01,
    Math.min(0.1, H * 0.25)
  );
  const baseR = clamp(positiveOpt(opts.baseRadiusM, 0.42 * R), 0.07, 0.7);
  const waistR = clamp(
    positiveOpt(opts.stemRadiusM, 0.175 * R),
    0.018,
    Math.min(0.18, R * 0.68, baseR * 0.92)
  );
  const collarY = clamp(
    positiveOpt(opts.baseHeightM, 0.68 * H),
    0.1,
    Math.max(0.12, H - topH - 0.08)
  );

  const funnelTopY = H - topH;
  const funnelMinR = Math.min(waistR + 0.01, R * 0.88);
  const funnelTopR = clamp(
    Math.max(waistR * 1.35, 0.45 * R),
    funnelMinR,
    R * 0.88
  );
  const grooveR = waistR * 0.94;
  const grooveBotStep = Math.min(0.005, (collarY - 0.02) * 0.15);
  const grooveTopStep = Math.min(0.006, (funnelTopY - collarY) * 0.25);

  // Part 1: Conical lower pedestal tapering up to collar groove bottom (y = 0 .. collarY)
  const basePts = [
    [0, 0],
    [baseR, 0],
    [baseR + 0.005 * R, 0.003],
    [baseR + 0.005 * R, 0.006],
    [baseR, 0.01],
  ];
  const lowerEndY = collarY - grooveBotStep;
  const lowerSteps = 14;
  for (let i = 1; i <= lowerSteps; i += 1) {
    const t = i / lowerSteps;
    const curveT = t * 0.88 + Math.pow(t, 1.35) * 0.12;
    const r = lerp(baseR, waistR, curveT);
    const y = lerp(0.01, lowerEndY, t);
    basePts.push([r, y]);
  }
  basePts.push([waistR * 0.98, collarY - grooveBotStep * 0.45]);
  basePts.push([grooveR, collarY]);
  basePts.push([0, collarY]);

  // Part 2: Collar groove top & flared upper funnel (y = collarY .. H - topH)
  const legPts = [
    [0, collarY],
    [grooveR, collarY],
    [waistR * 0.98, collarY + grooveTopStep * 0.5],
    [waistR, collarY + grooveTopStep],
  ];
  const upperStartY = collarY + grooveTopStep;
  const upperSteps = 12;
  for (let i = 1; i <= upperSteps; i += 1) {
    const t = i / upperSteps;
    const easeR = Math.pow(t, 1.45);
    const r = lerp(waistR, funnelTopR, easeR);
    const y = i === upperSteps ? funnelTopY : lerp(upperStartY, funnelTopY, t);
    legPts.push([r, y]);
  }
  legPts.push([0, funnelTopY]);

  // Part 3: Thin crisp circular tabletop (y = H - topH .. H)
  const topPts = [
    [0, funnelTopY],
    [funnelTopR, funnelTopY],
    [lerp(funnelTopR, R, 0.52), H - topH * 0.86],
    [lerp(funnelTopR, R, 0.9), H - topH * 0.75],
    [R, H - topH * 0.7],
    [R, H - Math.min(0.004, topH * 0.35)],
    [0.996 * R, H - Math.min(0.0012, topH * 0.12)],
    [0.99 * R, H],
    [0, H],
  ];

  return [
    {
      key: 'hourglass_base',
      geometry: createLatheFromPairs(basePts, 56),
      role: 'base',
    },
    {
      key: 'hourglass_leg',
      geometry: createLatheFromPairs(legPts, 56),
      role: 'leg',
    },
    {
      key: 'hourglass_top',
      geometry: createLatheFromPairs(topPts, 56),
      role: 'top',
    },
  ];
}

/**
 * Custom BufferGeometry for the helical 3-flute twisted stem of table_twisted_tray.
 * Guarantees outward CCW winding, clean UVs, and seamless averaged normals along phi=0/2PI.
 */
function createHelicalTwistedStem(yStart, yEnd, stemR) {
  const stemLen = Math.max(0.04, yEnd - yStart);
  const turns = clamp((stemLen / 0.41) * 2.5, 1.5, 5.5);
  const rings = Math.max(52, Math.round(turns * 24));
  const radialSegs = 36;

  const stride = radialSegs + 1;
  const vertCount = (rings + 1) * stride;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let j = 0; j <= rings; j += 1) {
    const t = j / rings;
    const y = lerp(yStart, yEnd, t);
    const twistPhase = t * Math.PI * 2 * turns;

    for (let i = 0; i <= radialSegs; i += 1) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      const r = stemR * (1 + 0.2 * Math.sin(3 * theta + twistPhase));

      const idx = j * stride + i;
      positions[idx * 3] = r * Math.sin(theta);
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = r * Math.cos(theta);

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = t;
    }
  }

  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < radialSegs; i += 1) {
      const a = j * stride + i;
      const b = j * stride + i + 1;
      const c = (j + 1) * stride + i + 1;
      const d = (j + 1) * stride + i;
      // Outward-facing CCW winding (matches THREE.LatheGeometry convention)
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Average seam normals between i=0 and i=radialSegs so helical shading is completely seamless
  const normal = geometry.attributes.normal;
  for (let j = 0; j <= rings; j += 1) {
    const i0 = j * stride;
    const i1 = j * stride + radialSegs;
    const nx = normal.getX(i0) + normal.getX(i1);
    const ny = normal.getY(i0) + normal.getY(i1);
    const nz = normal.getZ(i0) + normal.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(i0, nx / len, ny / len, nz / len);
    normal.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * 3. Twisted Spiral Stem Tray Side Table (e.g. Ø38x57 cm)
 */
function buildTwistedTrayParts(R, H, opts = {}) {
  const topH = clamp(
    positiveOpt(opts.topThicknessM, 0.036),
    0.016,
    Math.min(0.1, H * 0.28)
  );
  const baseR = clamp(positiveOpt(opts.baseRadiusM, 0.56 * R), 0.07, 0.7);
  const baseH = clamp(
    positiveOpt(opts.baseHeightM, 0.21 * H),
    0.04,
    Math.max(0.05, H - topH - 0.08)
  );
  const stemR = clamp(
    positiveOpt(opts.stemRadiusM, Math.max(0.018, 0.125 * R)),
    0.012,
    Math.min(0.12, baseR * 0.68, R * 0.55)
  );

  // Part 1: Domed Bell Pedestal Base (y = 0 .. baseH)
  const collarR = Math.min(baseR * 0.92, Math.max(stemR * 1.15, 0.15 * baseR));
  const bellPts = [
    [0, 0],
    [baseR, 0],
    [baseR + 0.004 * R, 0.003],
    [baseR, 0.007],
  ];
  const bellSteps = 16;
  for (let i = 1; i <= bellSteps; i += 1) {
    const t = i / bellSteps;
    const angle = t * (Math.PI * 0.5);
    const r = lerp(collarR, baseR, Math.pow(Math.cos(angle), 0.72));
    const y = lerp(0.007, baseH, Math.sin(angle));
    bellPts.push([r, y]);
  }
  bellPts.push([0, baseH]);
  const bellBase = createLatheFromPairs(bellPts, 48);

  // Part 2: Helical 3-Flute Twisted Column
  const recessDepth = clamp(topH * 0.45, 0.008, 0.026);
  const yStart = Math.max(0.01, baseH - 0.015);
  const yEnd = Math.min(H - topH + 0.012, H - recessDepth - 0.002);
  const twistedStem = createHelicalTwistedStem(yStart, yEnd, stemR);

  // Part 3: Raised-Lip Tray Tabletop (y = H - topH .. H)
  const yBot = H - topH;
  const yRimShoulder = H - topH * 0.72;
  const yOuterMid = H - topH * 0.47;
  const yOuterTop = H - Math.min(0.006, recessDepth * 0.42);
  const yLipBevel = H - Math.min(0.0018, recessDepth * 0.14);
  const yInnerMid = H - recessDepth * 0.38;
  const yInnerLow = H - recessDepth * 0.75;
  const yFloor = H - recessDepth;
  const trayHubR = clamp(
    Math.max(stemR * 1.25, 0.16 * R),
    0.1 * R,
    0.72 * R
  );

  const trayPts = [
    [0, yBot],
    [trayHubR, yBot],
  ];
  const bowlSteps = 8;
  for (let i = 1; i <= bowlSteps; i += 1) {
    const t = i / bowlSteps;
    const r = lerp(trayHubR, 0.92 * R, Math.pow(t, 0.85));
    const y = lerp(yBot, yRimShoulder, Math.pow(t, 1.35));
    trayPts.push([r, y]);
  }
  trayPts.push([0.976 * R, yOuterMid]);
  trayPts.push([R, yOuterTop]);
  trayPts.push([0.996 * R, yLipBevel]);
  trayPts.push([0.985 * R, H]);
  trayPts.push([0.964 * R, yLipBevel]);
  trayPts.push([0.94 * R, yInnerMid]);
  trayPts.push([0.922 * R, yInnerLow]);
  trayPts.push([0.9 * R, yFloor]);
  trayPts.push([0, yFloor]);

  const trayTop = createLatheFromPairs(trayPts, 56);

  return [
    { key: 'twisted_bell_base', geometry: bellBase, role: 'base' },
    { key: 'twisted_spiral_stem', geometry: twistedStem, role: 'leg' },
    { key: 'twisted_tray_top', geometry: trayTop, role: 'top' },
  ];
}

/**
 * 4. Nordic 3-Legged Wooden Bar Table with Mid Shelf (e.g. Ø50x88 cm)
 */
function buildNordicShelfParts(R, H, opts = {}) {
  const topH = clamp(
    positiveOpt(opts.topThicknessM, 0.024),
    0.012,
    Math.min(0.1, H * 0.22)
  );
  const rBot = clamp(positiveOpt(opts.baseRadiusM, 0.84 * R), 0.08, 0.7);
  const rTop = clamp(0.45 * R, 0.05, Math.max(0.06, R * 0.75));
  const legTopR = clamp(
    positiveOpt(opts.stemRadiusM, clamp(0.072 * R, 0.014, 0.028)),
    0.01,
    0.055
  );
  const legBotR = legTopR * 0.68;
  const yShelf = clamp(
    positiveOpt(opts.baseHeightM, 0.44 * H),
    0.08,
    Math.max(0.1, H - topH - 0.08)
  );

  // Part 1: Round Beveled Scandinavian Tabletop (y = H - topH .. H)
  const topPts = [
    [0, H - topH],
    [0.915 * R, H - topH],
    [0.968 * R, H - topH * 0.71],
    [R, H - topH * 0.35],
    [R, H - Math.min(0.003, topH * 0.2)],
    [0.994 * R, H],
    [0, H],
  ];
  const tabletop = createLatheFromPairs(topPts, 48);

  // Parts 2, 3, 4: 3 Splayed Tapered Round Legs at 0°, 120°, 240°
  const yTop = H - topH + 0.004;
  const yBot = 0;

  const parts = [{ key: 'nordic_tabletop', geometry: tabletop, role: 'top' }];

  for (let idx = 0; idx < 3; idx += 1) {
    const angle = (idx * Math.PI * 2) / 3;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const topPt = new THREE.Vector3(rTop * cosA, yTop, rTop * sinA);
    const botPt = new THREE.Vector3(rBot * cosA, yBot, rBot * sinA);
    const axis = new THREE.Vector3().subVectors(topPt, botPt);
    const baseLen = axis.length();
    const dir = axis.clone().normalize();

    // Extend slightly below y=0 and into underside so bevel-cut ends sit flush after clamping
    const sinTilt = Math.sqrt(Math.max(0, 1 - dir.y * dir.y));
    const botPad = legBotR * sinTilt + 0.002;
    const topPad = Math.min(0.008, topH * 0.4);
    const extBot = botPt.clone().addScaledVector(dir, -botPad);
    const extTop = topPt.clone().addScaledVector(dir, topPad);
    const mid = new THREE.Vector3()
      .addVectors(extBot, extTop)
      .multiplyScalar(0.5);
    const extLen = baseLen + botPad + topPad;

    const legGeom = new THREE.CylinderGeometry(legTopR, legBotR, extLen, 18);
    const quat = new THREE.Quaternion().setFromUnitVectors(UP_AXIS, dir);
    const mat = new THREE.Matrix4().compose(
      mid,
      quat,
      new THREE.Vector3(1, 1, 1)
    );
    legGeom.applyMatrix4(mat);
    clampGeometryY(legGeom, 0, H - 0.004);

    parts.push({ key: `nordic_leg_${idx}`, geometry: legGeom, role: 'leg' });
  }

  // Part 5: Mid-Height Circular Shelf nestled cleanly between all 3 splayed legs
  const legMidR = (legTopR + legBotR) * 0.5;
  const legTAtShelf = clamp((yShelf - yBot) / Math.max(0.05, yTop - yBot), 0, 1);
  const rLegAtShelf = lerp(rBot, rTop, legTAtShelf);
  const rShelf = Math.max(0.06, rLegAtShelf - legMidR * 0.25);

  const shelfGeom = new THREE.CylinderGeometry(rShelf, rShelf, 0.018, 40);
  shelfGeom.translate(0, yShelf, 0);
  shelfGeom.computeVertexNormals();
  applyPlanarCapUVs(shelfGeom, rShelf);
  shelfGeom.computeBoundingBox();
  shelfGeom.computeBoundingSphere();

  parts.push({ key: 'nordic_mid_shelf', geometry: shelfGeom, role: 'base' });

  return parts;
}

/**
 * 5. Curved 3-Legged Rubberwood Vase Table (e.g. Ø45x74 cm)
 */
function buildCurvedVaseParts(R, H, opts = {}) {
  const topH = clamp(
    positiveOpt(opts.topThicknessM, 0.028),
    0.014,
    Math.min(0.1, H * 0.22)
  );
  const rFootOuter = clamp(positiveOpt(opts.baseRadiusM, 0.84 * R), 0.1, 0.7);
  const yWaist = clamp(
    positiveOpt(opts.baseHeightM, 0.56 * H),
    0.12,
    Math.max(0.14, H - topH - 0.12)
  );
  const legThickness = clamp(
    positiveOpt(opts.stemRadiusM, clamp(0.055 * R, 0.014, 0.026)) * 1.5,
    0.018,
    0.095
  );
  const ribbonBand = clamp(
    legThickness * 1.15,
    0.024,
    Math.min(0.08, R * 0.35)
  );
  const rTopOuterMax = R * 0.86;
  const rTopOuter = clamp(
    0.52 * R,
    Math.min(ribbonBand + 0.04, rTopOuterMax),
    rTopOuterMax
  );
  const rTopInner = Math.min(
    rTopOuter - 0.01,
    Math.max(0.04, rTopOuter - ribbonBand)
  );
  const rWaistInner = clamp(0.065 * R, 0.012, 0.045);
  const rWaistOuter = rWaistInner + ribbonBand * 0.9;
  const rFootInner = Math.min(
    rFootOuter - 0.015,
    Math.max(rWaistInner + 0.02, rFootOuter - ribbonBand * 1.15)
  );

  // Part 1: Thick Bullnose-Beveled Tabletop (y = H - topH .. H)
  const bullR = topH * 0.5;
  const bullCenterR = Math.max(0.05, R - bullR);
  const bullCenterY = H - bullR;
  const topPts = [
    [0, H - topH],
    [bullCenterR, H - topH],
  ];
  const bullSteps = 10;
  for (let i = 1; i <= bullSteps; i += 1) {
    const theta = -Math.PI * 0.5 + (i / bullSteps) * Math.PI;
    topPts.push([
      bullCenterR + Math.cos(theta) * bullR,
      bullCenterY + Math.sin(theta) * bullR,
    ]);
  }
  topPts.push([0, H]);
  const tabletop = createLatheFromPairs(topPts, 48);

  // Parts 2, 3, 4: 3 Inward-Curving C-Arc Ribbon Legs at 0°, 120°, 240°
  const bevel = Math.min(0.0025, 0.012 * R);
  const yTop = H - topH + 0.004;
  const yFoot = bevel;

  const legShape = new THREE.Shape();
  // Start at top outer edge -> pinch smoothly inward to waist -> sweep outward to floor foot
  legShape.moveTo(rTopOuter, yTop);
  legShape.quadraticCurveTo(
    rWaistOuter,
    yWaist + (yTop - yWaist) * 0.55,
    rWaistOuter,
    yWaist
  );
  legShape.quadraticCurveTo(
    rWaistOuter,
    yWaist * 0.45,
    rFootOuter,
    yFoot
  );
  // Flat floor foot from outer to inner
  legShape.lineTo(rFootInner, yFoot);
  // Inner edge: foot -> inward waist -> top inner edge
  legShape.quadraticCurveTo(
    rWaistInner,
    yWaist * 0.45,
    rWaistInner,
    yWaist
  );
  legShape.quadraticCurveTo(
    rWaistInner,
    yWaist + (yTop - yWaist) * 0.55,
    rTopInner,
    yTop
  );
  legShape.closePath();

  const extrudeSettings = {
    depth: legThickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 24,
  };

  const parts = [{ key: 'vase_tabletop', geometry: tabletop, role: 'top' }];

  for (let idx = 0; idx < 3; idx += 1) {
    const legGeom = new THREE.ExtrudeGeometry(legShape, extrudeSettings);
    legGeom.translate(0, 0, -legThickness * 0.5);
    legGeom.computeBoundingBox();

    // Ensure exact y = 0 floor contact regardless of bevel rounding
    if (legGeom.boundingBox && legGeom.boundingBox.min.y !== 0) {
      legGeom.translate(0, -legGeom.boundingBox.min.y, 0);
    }

    const angle = (idx * Math.PI * 2) / 3;
    legGeom.rotateY(angle);
    clampGeometryY(legGeom, 0, H - 0.004);
    ensureIndexedGeometry(legGeom);

    parts.push({ key: `vase_leg_${idx}`, geometry: legGeom, role: 'leg' });
  }

  // Part 5: Slim Central Waist Hub seamlessly joining all 3 curved legs at the pinch point
  const hubR = rWaistInner + 0.012;
  const hubH = clamp(0.08 * H, 0.03, 0.09);
  const hubGeom = new THREE.CylinderGeometry(hubR, hubR, hubH, 28);
  hubGeom.translate(0, yWaist, 0);
  hubGeom.computeVertexNormals();
  applyPlanarCapUVs(hubGeom, hubR);
  hubGeom.computeBoundingBox();
  hubGeom.computeBoundingSphere();

  parts.push({ key: 'vase_waist_hub', geometry: hubGeom, role: 'base' });

  return parts;
}

/**
 * Pure Node/Vitest-testable procedural geometry builder for all 5 table silhouettes.
 * Bottom always rests flush at y = 0; top always reaches y = heightM.
 * Every part carries role: 'top' | 'leg' | 'base' for per-part materials.
 */
export function buildTableGeometries(shape, radiusM, heightM, partOptions = {}) {
  const R = Math.max(0.1, Number(radiusM) || 0.3);
  const H = Math.max(0.2, Number(heightM) || 0.73);
  const opts =
    partOptions && typeof partOptions === 'object' ? partOptions : {};

  let parts;
  switch (shape) {
    case 'table_hourglass':
      parts = buildHourglassParts(R, H, opts);
      break;
    case 'table_twisted_tray':
      parts = buildTwistedTrayParts(R, H, opts);
      break;
    case 'table_nordic_shelf':
      parts = buildNordicShelfParts(R, H, opts);
      break;
    case 'table_curved_vase':
      parts = buildCurvedVaseParts(R, H, opts);
      break;
    case 'table_tulip':
    default:
      parts = buildTulipParts(R, H, opts);
      break;
  }

  return {
    parts,
    dispose() {
      for (const part of parts) {
        part.geometry?.dispose?.();
      }
    },
  };
}

/**
 * High-craft 3D procedural table mesh supporting all 5 silhouettes,
 * modular per-part proportions, and unified or per-part PBR surface finishes.
 */
export default function TablePrimitiveMesh({
  shape = 'table_tulip',
  radiusM = 0.3,
  heightM = 0.73,
  color = '#ffffff',
  surfaceFinish = 'glossy',
  showGoldBorder = false,
  trimColor = '#C99B68',
  partOptions = null,
  separatePartMaterials = false,
  topFinish,
  topColor,
  legFinish,
  legColor,
  baseFinish,
  baseColor,
}) {
  const safeR = Math.max(0.1, Number(radiusM) || 0.3);
  const safeH = Math.max(0.2, Number(heightM) || 0.73);

  const optTopThicknessM = partOptions?.topThicknessM;
  const optLegHeightM = partOptions?.legHeightM;
  const optStemRadiusM = partOptions?.stemRadiusM;
  const optBaseRadiusM = partOptions?.baseRadiusM;
  const optBaseHeightM = partOptions?.baseHeightM;

  const geometryBundle = useMemo(
    () =>
      buildTableGeometries(shape, safeR, safeH, {
        topThicknessM: optTopThicknessM,
        legHeightM: optLegHeightM,
        stemRadiusM: optStemRadiusM,
        baseRadiusM: optBaseRadiusM,
        baseHeightM: optBaseHeightM,
      }),
    [
      shape,
      safeR,
      safeH,
      optTopThicknessM,
      optLegHeightM,
      optStemRadiusM,
      optBaseRadiusM,
      optBaseHeightM,
    ]
  );

  useEffect(() => {
    return () => {
      geometryBundle.dispose();
    };
  }, [geometryBundle]);

  const resolvedTopFinish =
    separatePartMaterials && topFinish ? topFinish : surfaceFinish;
  const resolvedTopColor =
    separatePartMaterials && topColor ? topColor : color;
  const resolvedLegFinish =
    separatePartMaterials && legFinish ? legFinish : surfaceFinish;
  const resolvedLegColor =
    separatePartMaterials && legColor ? legColor : color;
  const resolvedBaseFinish =
    separatePartMaterials && baseFinish ? baseFinish : surfaceFinish;
  const resolvedBaseColor =
    separatePartMaterials && baseColor ? baseColor : color;

  const topMatProps = useMemo(
    () => getSurfaceFinishMaterialProps(resolvedTopFinish, resolvedTopColor),
    [resolvedTopFinish, resolvedTopColor]
  );
  const legMatProps = useMemo(
    () => getSurfaceFinishMaterialProps(resolvedLegFinish, resolvedLegColor),
    [resolvedLegFinish, resolvedLegColor]
  );
  const baseMatProps = useMemo(
    () => getSurfaceFinishMaterialProps(resolvedBaseFinish, resolvedBaseColor),
    [resolvedBaseFinish, resolvedBaseColor]
  );

  const rimTubeR = clamp(safeR * 0.012, 0.0024, 0.0048);
  const rimY =
    safeH - Math.min(0.012, positiveOpt(optTopThicknessM, 0.028) * 0.45);

  return (
    <group>
      {geometryBundle.parts.map((part) => {
        const mp =
          part.role === 'leg'
            ? legMatProps
            : part.role === 'base'
              ? baseMatProps
              : topMatProps;
        return (
          <mesh
            key={part.key}
            geometry={part.geometry}
            position={part.position}
            rotation={part.rotation}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              key={mp.map ? 'textured' : 'solid'}
              {...mp}
            />
          </mesh>
        );
      })}

      {showGoldBorder && (
        <mesh
          position={[0, rimY, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <torusGeometry args={[safeR + 0.001, rimTubeR, 12, 56]} />
          <meshStandardMaterial
            color={trimColor}
            metalness={0.88}
            roughness={0.22}
          />
        </mesh>
      )}
    </group>
  );
}
