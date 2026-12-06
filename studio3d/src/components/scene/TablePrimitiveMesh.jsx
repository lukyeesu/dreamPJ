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
 */
function buildTulipParts(R, H) {
  const pts = [];
  const baseR = 0.62 * R;
  const waistR = 0.085 * R;
  const waistY = 0.44 * H;
  const flareTopR = 0.26 * R;
  const flareTopY = H - 0.026;

  // Flat saucer underside & rounded base edge lip
  pts.push([0, 0]);
  pts.push([baseR, 0]);
  pts.push([baseR + 0.004 * R, 0.0025]);
  pts.push([baseR, 0.0055]);
  pts.push([0.606 * R, 0.0085]);

  // Smooth saucer & lower stem curving inward via cubic easing to hourglass waist (18 steps)
  const lowerSteps = 18;
  for (let i = 1; i <= lowerSteps; i += 1) {
    const t = i / lowerSteps;
    const easeR = 1 - Math.pow(1 - t, 3.15);
    const easeY = Math.pow(t, 1.55);
    const r = lerp(0.606 * R, waistR, easeR);
    const y = lerp(0.0085, waistY, easeY);
    pts.push([r, y]);
  }

  // Smooth upper trumpet flaring outward to tabletop underside (14 steps)
  const upperSteps = 14;
  for (let i = 1; i <= upperSteps; i += 1) {
    const t = i / upperSteps;
    const easeR = Math.pow(t, 2.35);
    const r = lerp(waistR, flareTopR, easeR);
    const y = lerp(waistY, flareTopY, t);
    pts.push([r, y]);
  }

  // Seamless chamfered Saarinen tabletop & subtle top fillet
  pts.push([0.48 * R, H - 0.0248]);
  pts.push([0.70 * R, H - 0.0234]);
  pts.push([0.86 * R, H - 0.022]);
  pts.push([0.935 * R, H - 0.0165]);
  pts.push([0.985 * R, H - 0.0115]);
  pts.push([R, H - 0.009]);
  pts.push([R, H - 0.004]);
  pts.push([0.996 * R, H - 0.0012]);
  pts.push([0.992 * R, H]);
  pts.push([0, H]);

  return [
    {
      key: 'tulip_body',
      geometry: createLatheFromPairs(pts, 56),
      role: 'main',
    },
  ];
}

/**
 * 2. Conical / Hourglass Bar Table (e.g. Ø60x100 cm)
 */
function buildHourglassParts(R, H) {
  const pts = [];
  const baseR = 0.42 * R;
  const waistR = 0.175 * R;
  const waistY = 0.675 * H;
  const funnelTopR = 0.45 * R;
  const funnelTopY = H - 0.022;

  // Base resting flush on floor with subtle bevel
  pts.push([0, 0]);
  pts.push([baseR, 0]);
  pts.push([0.425 * R, 0.003]);
  pts.push([0.425 * R, 0.006]);
  pts.push([baseR, 0.01]);

  // Sleek tall conical lower pedestal with subtle architectural taper
  const lowerSteps = 14;
  for (let i = 1; i <= lowerSteps; i += 1) {
    const t = i / lowerSteps;
    // Slight concave refinement while staying crisp & conical
    const curveT = t * 0.88 + Math.pow(t, 1.35) * 0.12;
    const r = lerp(baseR, waistR, curveT);
    const y = lerp(0.01, waistY, t);
    pts.push([r, y]);
  }

  // Crisp subtle horizontal collar groove/seam
  pts.push([0.172 * R, 0.678 * H]);
  pts.push([0.165 * R, 0.682 * H]);
  pts.push([0.172 * R, 0.685 * H]);
  pts.push([waistR, 0.688 * H]);
  pts.push([waistR, 0.69 * H]);

  // Flared upper funnel sweeping outward to tabletop underside
  const upperSteps = 12;
  for (let i = 1; i <= upperSteps; i += 1) {
    const t = i / upperSteps;
    const easeR = Math.pow(t, 1.45);
    const r = lerp(waistR, funnelTopR, easeR);
    const y = lerp(0.69 * H, funnelTopY, t);
    pts.push([r, y]);
  }

  // Thin crisp circular tabletop
  pts.push([0.74 * R, H - 0.0195]);
  pts.push([0.95 * R, H - 0.017]);
  pts.push([R, H - 0.016]);
  pts.push([R, H - 0.004]);
  pts.push([0.996 * R, H - 0.0012]);
  pts.push([0.99 * R, H]);
  pts.push([0, H]);

  return [
    {
      key: 'hourglass_body',
      geometry: createLatheFromPairs(pts, 56),
      role: 'main',
    },
  ];
}

/**
 * Custom BufferGeometry for the helical 3-flute twisted stem of table_twisted_tray.
 * Guarantees outward CCW winding, clean UVs, and seamless averaged normals along phi=0/2PI.
 */
function createHelicalTwistedStem(R, H) {
  const rings = 52;
  const radialSegs = 36;
  const yStart = 0.19 * H;
  const yEnd = H - 0.025;
  const stemR = Math.max(0.018, 0.125 * R);

  const stride = radialSegs + 1;
  const vertCount = (rings + 1) * stride;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let j = 0; j <= rings; j += 1) {
    const t = j / rings;
    const y = lerp(yStart, yEnd, t);
    const twistPhase = t * Math.PI * 5; // 2.5 full graceful turns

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
function buildTwistedTrayParts(R, H) {
  // Part 1: Domed Bell Pedestal Base (y = 0 to 0.21*H)
  const baseH = 0.21 * H;
  const bellPts = [
    [0, 0],
    [0.56 * R, 0],
    [0.564 * R, 0.003],
    [0.56 * R, 0.007],
  ];
  const bellSteps = 16;
  for (let i = 1; i <= bellSteps; i += 1) {
    const t = i / bellSteps;
    // Plump hemisphere/bell contour tapering cleanly into collar
    const angle = t * (Math.PI * 0.5);
    const r = lerp(0.15 * R, 0.56 * R, Math.pow(Math.cos(angle), 0.72));
    const y = lerp(0.007, baseH, Math.sin(angle));
    bellPts.push([r, y]);
  }
  bellPts.push([0, baseH]);
  const bellBase = createLatheFromPairs(bellPts, 48);

  // Part 2: Helical 3-Flute Twisted Column
  const twistedStem = createHelicalTwistedStem(R, H);

  // Part 3: Raised-Lip Tray Tabletop
  const trayPts = [
    [0, H - 0.036],
    [0.16 * R, H - 0.036],
  ];
  const bowlSteps = 8;
  for (let i = 1; i <= bowlSteps; i += 1) {
    const t = i / bowlSteps;
    const r = lerp(0.16 * R, 0.92 * R, Math.pow(t, 0.85));
    const y = lerp(H - 0.036, H - 0.026, Math.pow(t, 1.35));
    trayPts.push([r, y]);
  }
  trayPts.push([0.976 * R, H - 0.017]);
  trayPts.push([R, H - 0.006]);
  trayPts.push([0.996 * R, H - 0.0018]);
  trayPts.push([0.985 * R, H]);
  trayPts.push([0.964 * R, H - 0.0018]);
  trayPts.push([0.94 * R, H - 0.006]);
  trayPts.push([0.922 * R, H - 0.012]);
  trayPts.push([0.9 * R, H - 0.016]);
  trayPts.push([0, H - 0.016]);

  const trayTop = createLatheFromPairs(trayPts, 56);

  return [
    { key: 'twisted_bell_base', geometry: bellBase, role: 'main' },
    { key: 'twisted_spiral_stem', geometry: twistedStem, role: 'main' },
    { key: 'twisted_tray_top', geometry: trayTop, role: 'main' },
  ];
}

/**
 * 4. Nordic 3-Legged Wooden Bar Table with Mid Shelf (e.g. Ø50x88 cm)
 */
function buildNordicShelfParts(R, H) {
  // Part 1: Round Beveled Scandinavian Tabletop
  const topPts = [
    [0, H - 0.024],
    [0.915 * R, H - 0.024],
    [0.968 * R, H - 0.017],
    [R, H - 0.0085],
    [R, H - 0.003],
    [0.994 * R, H],
    [0, H],
  ];
  const tabletop = createLatheFromPairs(topPts, 48);

  // Parts 2, 3, 4: 3 Splayed Tapered Round Legs at 0°, 120°, 240°
  const rTop = 0.45 * R;
  const yTop = H - 0.02;
  const rBot = 0.84 * R;
  const yBot = 0;
  const legTopR = clamp(0.072 * R, 0.014, 0.028);
  const legBotR = legTopR * 0.68;

  const parts = [{ key: 'nordic_tabletop', geometry: tabletop, role: 'main' }];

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
    const topPad = 0.008;
    const extBot = botPt.clone().addScaledVector(dir, -botPad);
    const extTop = topPt.clone().addScaledVector(dir, topPad);
    const mid = new THREE.Vector3().addVectors(extBot, extTop).multiplyScalar(0.5);
    const extLen = baseLen + botPad + topPad;

    const legGeom = new THREE.CylinderGeometry(legTopR, legBotR, extLen, 18);
    const quat = new THREE.Quaternion().setFromUnitVectors(UP_AXIS, dir);
    const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
    legGeom.applyMatrix4(mat);
    clampGeometryY(legGeom, 0, H - 0.004);

    parts.push({ key: `nordic_leg_${idx}`, geometry: legGeom, role: 'main' });
  }

  // Part 5: Mid-Height Circular Shelf nestled cleanly between all 3 splayed legs
  const shelfT = 0.44;
  const yShelf = shelfT * H;
  const legMidR = (legTopR + legBotR) * 0.5;
  const legTAtShelf = clamp((yShelf - yBot) / Math.max(0.05, yTop - yBot), 0, 1);
  const rLegAtShelf = lerp(rBot, rTop, legTAtShelf);
  const rShelf = Math.max(0.06, rLegAtShelf - legMidR * 0.25);

  const shelfGeom = new THREE.CylinderGeometry(rShelf, rShelf, 0.018, 40);
  shelfGeom.translate(0, yShelf, 0);
  shelfGeom.computeVertexNormals();
  shelfGeom.computeBoundingBox();
  shelfGeom.computeBoundingSphere();

  parts.push({ key: 'nordic_mid_shelf', geometry: shelfGeom, role: 'main' });

  return parts;
}

/**
 * 5. Curved 3-Legged Rubberwood Vase Table (e.g. Ø45x74 cm)
 */
function buildCurvedVaseParts(R, H) {
  // Part 1: Thick Bullnose-Beveled Tabletop (y = H - 0.028 to H)
  const bullR = 0.014;
  const bullCenterR = Math.max(0.05, R - bullR);
  const bullCenterY = H - bullR;
  const topPts = [
    [0, H - 0.028],
    [bullCenterR, H - 0.028],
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
  const legThickness = clamp(0.11 * R, 0.022, 0.042);
  const yTop = H - 0.024;
  const yWaist = 0.56 * H;
  const yFoot = bevel;

  const legShape = new THREE.Shape();
  // Start at top outer edge -> pinch smoothly inward to waist -> sweep outward to floor foot
  legShape.moveTo(0.52 * R, yTop);
  legShape.quadraticCurveTo(
    0.18 * R,
    yWaist + (yTop - yWaist) * 0.55,
    0.18 * R,
    yWaist
  );
  legShape.quadraticCurveTo(
    0.18 * R,
    yWaist * 0.45,
    0.84 * R,
    yFoot
  );
  // Flat floor foot from outer to inner
  legShape.lineTo(0.70 * R, yFoot);
  // Inner edge: foot -> inward waist -> top inner edge
  legShape.quadraticCurveTo(
    0.065 * R,
    yWaist * 0.45,
    0.065 * R,
    yWaist
  );
  legShape.quadraticCurveTo(
    0.065 * R,
    yWaist + (yTop - yWaist) * 0.55,
    0.40 * R,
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

  const parts = [{ key: 'vase_tabletop', geometry: tabletop, role: 'main' }];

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

    parts.push({ key: `vase_leg_${idx}`, geometry: legGeom, role: 'main' });
  }

  // Part 5: Slim Central Waist Hub seamlessly joining all 3 curved legs at the pinch point
  const hubGeom = new THREE.CylinderGeometry(0.08 * R, 0.08 * R, 0.08 * H, 28);
  hubGeom.translate(0, yWaist, 0);
  hubGeom.computeVertexNormals();
  hubGeom.computeBoundingBox();
  hubGeom.computeBoundingSphere();

  parts.push({ key: 'vase_waist_hub', geometry: hubGeom, role: 'accent' });

  return parts;
}

/**
 * Pure Node/Vitest-testable procedural geometry builder for all 5 table silhouettes.
 * Bottom always rests flush at y = 0; top always reaches y = heightM.
 */
export function buildTableGeometries(shape, radiusM, heightM) {
  const R = Math.max(0.1, Number(radiusM) || 0.3);
  const H = Math.max(0.2, Number(heightM) || 0.73);

  let parts;
  switch (shape) {
    case 'table_hourglass':
      parts = buildHourglassParts(R, H);
      break;
    case 'table_twisted_tray':
      parts = buildTwistedTrayParts(R, H);
      break;
    case 'table_nordic_shelf':
      parts = buildNordicShelfParts(R, H);
      break;
    case 'table_curved_vase':
      parts = buildCurvedVaseParts(R, H);
      break;
    case 'table_tulip':
    default:
      parts = buildTulipParts(R, H);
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
 * High-craft 3D procedural table mesh supporting all 5 silhouettes and 4 PBR surface finishes.
 */
export default function TablePrimitiveMesh({
  shape = 'table_tulip',
  radiusM = 0.3,
  heightM = 0.73,
  color = '#ffffff',
  surfaceFinish = 'glossy',
  showGoldBorder = false,
  trimColor = '#C99B68',
}) {
  const safeR = Math.max(0.1, Number(radiusM) || 0.3);
  const safeH = Math.max(0.2, Number(heightM) || 0.73);

  const geometryBundle = useMemo(
    () => buildTableGeometries(shape, safeR, safeH),
    [shape, safeR, safeH]
  );

  useEffect(() => {
    return () => {
      geometryBundle.dispose();
    };
  }, [geometryBundle]);

  const matProps = useMemo(
    () => getSurfaceFinishMaterialProps(surfaceFinish, color),
    [surfaceFinish, color]
  );

  // Key on textured vs solid mode so Three.js cleanly recompiles USE_MAP/USE_BUMPMAP defines
  const materialShaderKey = matProps.map ? 'textured' : 'solid';
  const rimTubeR = clamp(safeR * 0.012, 0.0024, 0.0048);

  return (
    <group>
      {geometryBundle.parts.map((part) => (
        <mesh
          key={part.key}
          geometry={part.geometry}
          position={part.position}
          rotation={part.rotation}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial key={materialShaderKey} {...matProps} />
        </mesh>
      ))}

      {showGoldBorder && (
        <mesh
          position={[0, safeH - 0.012, 0]}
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
