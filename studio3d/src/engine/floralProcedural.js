import * as THREE from 'three';

const CM_PER_METER = 100;
const BASE_BLOOM_RADIUS_M = 0.045; // 4.5 cm radius (~9 cm bloom diameter)
const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Deterministic 32-bit PRNG (Mulberry32) so floral clusters render identically
 * across PC, iPad, and Mobile for any given seed.
 */
export function mulberry32(seed = 1337) {
  let state = normalizeSeed(seed);
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.floor(seed) >>> 0) || 1337;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) || 1337;
  }
  return 1337;
}

/**
 * Lightweight self-contained BufferGeometry merger (position + normal).
 * Normalizes every input to non-indexed, computes missing normals, merges into
 * a single BufferGeometry, and disposes all input/temporary geometries.
 */
export function mergeGeometries(geometries) {
  const validParts = [];
  const tempToDispose = [];

  for (let i = 0; i < geometries.length; i += 1) {
    const raw = geometries[i];
    if (!raw) continue;
    tempToDispose.push(raw);

    const posAttr = raw.getAttribute('position');
    if (!posAttr || posAttr.count === 0) continue;

    let part = raw;
    if (raw.index) {
      part = raw.toNonIndexed();
      tempToDispose.push(part);
    }

    if (!part.getAttribute('normal')) {
      part.computeVertexNormals();
    }

    validParts.push(part);
  }

  const totalVertices = validParts.reduce(
    (sum, part) => sum + part.getAttribute('position').count,
    0
  );

  const merged = new THREE.BufferGeometry();
  if (totalVertices > 0) {
    const positions = new Float32Array(totalVertices * 3);
    const normals = new Float32Array(totalVertices * 3);

    let offset = 0;
    for (let i = 0; i < validParts.length; i += 1) {
      const part = validParts[i];
      const pos = part.getAttribute('position');
      const norm = part.getAttribute('normal');
      const count = pos.count;

      for (let v = 0; v < count; v += 1) {
        const idx = (offset + v) * 3;
        positions[idx] = pos.getX(v);
        positions[idx + 1] = pos.getY(v);
        positions[idx + 2] = pos.getZ(v);

        normals[idx] = norm.getX(v);
        normals[idx + 1] = norm.getY(v);
        normals[idx + 2] = norm.getZ(v);
      }

      offset += count;
    }

    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
  }

  const disposed = new Set();
  for (let i = 0; i < tempToDispose.length; i += 1) {
    const g = tempToDispose[i];
    if (g && !disposed.has(g)) {
      disposed.add(g);
      g.dispose();
    }
  }

  return merged;
}

/**
 * Turns a single-sided curved surface into a thin double-faced shell so petals
 * and leaves remain visible and cleanly shaded from every camera angle, even
 * under default THREE.FrontSide materials.
 */
function makeThinDoubleFaced(frontGeo, thickness = 0.001) {
  const nonIdx = frontGeo.index ? frontGeo.toNonIndexed() : frontGeo.clone();
  if (!nonIdx.getAttribute('normal')) {
    nonIdx.computeVertexNormals();
  }

  const pos = nonIdx.getAttribute('position');
  const norm = nonIdx.getAttribute('normal');
  const vertexCount = pos.count;

  const backPos = new Float32Array(vertexCount * 3);
  const backNorm = new Float32Array(vertexCount * 3);

  // Reverse triangle winding (a, b, c) -> (a, c, b) and offset slightly along -normal
  for (let i = 0; i < vertexCount; i += 3) {
    const order = [i, i + 2, i + 1];
    for (let k = 0; k < 3; k += 1) {
      const src = order[k];
      const dst = (i + k) * 3;
      const nx = norm.getX(src);
      const ny = norm.getY(src);
      const nz = norm.getZ(src);

      backPos[dst] = pos.getX(src) - nx * thickness;
      backPos[dst + 1] = pos.getY(src) - ny * thickness;
      backPos[dst + 2] = pos.getZ(src) - nz * thickness;

      backNorm[dst] = -nx;
      backNorm[dst + 1] = -ny;
      backNorm[dst + 2] = -nz;
    }
  }

  const backGeo = new THREE.BufferGeometry();
  backGeo.setAttribute('position', new THREE.BufferAttribute(backPos, 3));
  backGeo.setAttribute('normal', new THREE.BufferAttribute(backNorm, 3));

  frontGeo.dispose();
  return mergeGeometries([nonIdx, backGeo]);
}

/**
 * Builds a single cupped botanical petal oriented upright from base y=0 to tip y=length,
 * curving inward toward -Z (flower center) with optional top-edge reflex curl or ruffle.
 */
function createCuppedPetal({
  width,
  length,
  cupDepth = 0.006,
  curlOut = 0.005,
  ruffleAmp = 0,
  ruffleFreq = 3,
  tipTaper = 0.88,
  widthSegs = 3,
  lengthSegs = 3,
}) {
  const geo = new THREE.PlaneGeometry(width, length, widthSegs, lengthSegs);
  const pos = geo.getAttribute('position');
  const halfW = width * 0.5;

  for (let i = 0; i < pos.count; i += 1) {
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);
    const u = halfW > 0 ? THREE.MathUtils.clamp(rawX / halfW, -1, 1) : 0; // [-1, 1]
    const v = THREE.MathUtils.clamp((rawY + length * 0.5) / length, 0, 1); // [0, 1] base -> tip

    // Obovate petal silhouette: narrow stem attachment, lush broad upper blade
    const lobe = Math.max(0, Math.sin(v * Math.PI * tipTaper + 0.14));
    const basePinch = 0.24 + 0.76 * Math.pow(lobe, 0.72);
    const x = rawX * basePinch;

    // Slight notched or rounded upper contour + optional carnation serration
    const serration =
      ruffleAmp > 0
        ? Math.pow(v, 1.8) * ruffleAmp * 0.65 * Math.sin(u * Math.PI * ruffleFreq)
        : 0;
    const tipDip = v > 0.85 ? -0.0014 * (1 - u * u) * ((v - 0.85) / 0.15) : 0;
    const y = v * length + tipDip + Math.abs(serration) * 0.35;

    // Transverse cupping (concave toward flower center -Z) + outer lip curl (+Z)
    const transverseCup = -cupDepth * (1 - u * u) * Math.sin(v * Math.PI);
    const lipCurl = curlOut * Math.pow(v, 2.35) * (0.6 + 0.4 * (1 - u * u));
    const edgeRuffle =
      ruffleAmp > 0
        ? ruffleAmp * Math.pow(v, 1.45) * Math.cos(u * Math.PI * ruffleFreq)
        : 0;

    const z = transverseCup + lipCurl + edgeRuffle;
    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return makeThinDoubleFaced(geo, 0.0008);
}

/**
 * Procedural 3D Rose geometry (base radius ~0.045m):
 * Inner tight spiral bud + 3 concentric rings of tilted, cupped, reflex-curled petals.
 */
export function createRoseGeometry() {
  const parts = [];
  const goldenAngle = 2.39996323;

  // Innermost rosebud core (tightly rolled spiral cone)
  const core = new THREE.ConeGeometry(0.0085, 0.026, 7, 1);
  core.translate(0, 0.018, 0);
  parts.push(core);

  // Tightly wrapped bud petals (4 petals)
  const budCount = 4;
  for (let i = 0; i < budCount; i += 1) {
    const angle = i * goldenAngle + 0.2;
    const petal = createCuppedPetal({
      width: 0.017,
      length: 0.028,
      cupDepth: 0.006,
      curlOut: 0.0018,
      widthSegs: 3,
      lengthSegs: 3,
    });
    petal.rotateX(0.2); // tight upright bud cup
    petal.translate(0, 0.005, 0.0065);
    petal.rotateY(angle);
    parts.push(petal);
  }

  // 3 concentric rings of tilted curved cupped petals (total bloom radius ~0.045m)
  const rings = [
    { count: 5, radius: 0.0105, width: 0.024, length: 0.032, tilt: 0.38, cup: 0.0068, curl: 0.0038, yOff: 0.004, phase: 0.5 },
    { count: 7, radius: 0.0155, width: 0.030, length: 0.035, tilt: 0.68, cup: 0.0074, curl: 0.0062, yOff: 0.002, phase: 1.15 },
    { count: 8, radius: 0.0195, width: 0.034, length: 0.036, tilt: 0.98, cup: 0.0072, curl: 0.0082, yOff: 0.0, phase: 1.9 },
  ];

  for (let r = 0; r < rings.length; r += 1) {
    const ring = rings[r];
    for (let i = 0; i < ring.count; i += 1) {
      const azimuth = ring.phase + (i / ring.count) * Math.PI * 2 + (i % 2) * 0.09;
      const petal = createCuppedPetal({
        width: ring.width,
        length: ring.length,
        cupDepth: ring.cup,
        curlOut: ring.curl,
        widthSegs: 3,
        lengthSegs: 3,
      });
      // Tilt outward around base X, slight organic roll, push to ring radius, spin around Y
      petal.rotateZ(((i % 3) - 1) * 0.06);
      petal.rotateX(ring.tilt + (i % 2) * 0.05);
      petal.translate(0, ring.yOff, ring.radius);
      petal.rotateY(azimuth);
      parts.push(petal);
    }
  }

  return mergeGeometries(parts);
}

/**
 * Builds a single 4-petal hydrangea floret centered at origin facing +Y.
 */
function createHydrangeaFloret(floretRadius) {
  const parts = [];
  const petalLen = floretRadius;
  const petalW = floretRadius * 0.92;

  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2 + 0.39;
    const petal = createCuppedPetal({
      width: petalW,
      length: petalLen,
      cupDepth: floretRadius * 0.16,
      curlOut: floretRadius * 0.08,
      tipTaper: 0.92,
      widthSegs: 2,
      lengthSegs: 2,
    });
    petal.rotateX(1.34); // open flat-cupped floret
    petal.translate(0, 0, floretRadius * 0.16);
    petal.rotateY(angle);
    parts.push(petal);
  }

  const center = new THREE.OctahedronGeometry(floretRadius * 0.2, 0);
  center.translate(0, floretRadius * 0.08, 0);
  parts.push(center);

  return mergeGeometries(parts);
}

/**
 * Procedural 3D Hydrangea geometry (base radius ~0.045m):
 * Lush rounded dome composed of 16 tightly nestled 4-petal florets.
 */
export function createHydrangeaGeometry() {
  const parts = [];
  const floretCount = 16;
  const domeRadius = BASE_BLOOM_RADIUS_M * 0.78;
  const goldenAngle = 2.39996323;
  const q = new THREE.Quaternion();
  const dir = new THREE.Vector3();
  const rollQ = new THREE.Quaternion();
  const mat = new THREE.Matrix4();

  // Subtle solid inner cushion so no empty gaps show inside the dome
  const innerCore = new THREE.IcosahedronGeometry(domeRadius * 0.58, 1);
  innerCore.scale(1, 0.78, 1);
  innerCore.translate(0, domeRadius * 0.36, 0);
  parts.push(innerCore);

  for (let i = 0; i < floretCount; i += 1) {
    // Fibonacci hemisphere distribution (polar angle 0 to ~102 deg for full rounded head)
    const frac = (i + 0.5) / floretCount;
    const polar = Math.acos(THREE.MathUtils.clamp(1 - frac * 1.18, -1, 1));
    const azimuth = i * goldenAngle;

    const sinP = Math.sin(polar);
    const cosP = Math.cos(polar);
    dir.set(sinP * Math.cos(azimuth), cosP, sinP * Math.sin(azimuth)).normalize();

    const floretR = 0.0145 + (i % 3) * 0.0014;
    const floret = createHydrangeaFloret(floretR);

    q.setFromUnitVectors(UP_AXIS, dir);
    rollQ.setFromAxisAngle(UP_AXIS, azimuth * 1.7);
    q.multiply(rollQ);

    const pos = new THREE.Vector3(
      dir.x * domeRadius,
      Math.max(0.004, dir.y * domeRadius * 0.85 + domeRadius * 0.38),
      dir.z * domeRadius
    );
    mat.compose(pos, q, new THREE.Vector3(1, 1, 1));
    floret.applyMatrix4(mat);
    parts.push(floret);
  }

  return mergeGeometries(parts);
}

/**
 * Procedural 3D Carnation geometry (base radius ~0.045m):
 * Ruffled multi-layer serrated rosette petals with dense pom-pom volume.
 */
export function createCarnationGeometry() {
  const parts = [];
  const layers = [
    { count: 5, radius: 0.0055, width: 0.018, length: 0.026, tilt: 0.2, ruffle: 0.0038, yOff: 0.008, phase: 0.1 },
    { count: 8, radius: 0.010, width: 0.022, length: 0.028, tilt: 0.5, ruffle: 0.0045, yOff: 0.006, phase: 0.7 },
    { count: 9, radius: 0.014, width: 0.026, length: 0.030, tilt: 0.82, ruffle: 0.0052, yOff: 0.003, phase: 1.3 },
    { count: 10, radius: 0.0175, width: 0.028, length: 0.031, tilt: 1.12, ruffle: 0.0048, yOff: 0.0, phase: 2.0 },
  ];

  for (let l = 0; l < layers.length; l += 1) {
    const layer = layers[l];
    for (let i = 0; i < layer.count; i += 1) {
      const azimuth = layer.phase + (i / layer.count) * Math.PI * 2 + (i % 2) * 0.12;
      const petal = createCuppedPetal({
        width: layer.width,
        length: layer.length,
        cupDepth: 0.004,
        curlOut: 0.005,
        ruffleAmp: layer.ruffle,
        ruffleFreq: 3.5,
        tipTaper: 0.85,
        widthSegs: 4,
        lengthSegs: 2,
      });
      petal.rotateZ(((i % 2) * 2 - 1) * 0.12);
      petal.rotateX(layer.tilt + ((i % 3) - 1) * 0.06);
      petal.translate(0, layer.yOff, layer.radius);
      petal.rotateY(azimuth);
      parts.push(petal);
    }
  }

  // Calyx base cup under the ruffled rosette
  const calyx = new THREE.ConeGeometry(0.011, 0.016, 7);
  calyx.rotateX(Math.PI);
  calyx.translate(0, -0.003, 0);
  parts.push(calyx);

  return mergeGeometries(parts);
}

/**
 * Builds a pointed botanical eucalyptus/ruscus leaf blade from base y=0 to tip y=length.
 */
function createLeafBlade(width, length) {
  const geo = new THREE.PlaneGeometry(width, length, 2, 4);
  const pos = geo.getAttribute('position');
  const halfW = width * 0.5;

  for (let i = 0; i < pos.count; i += 1) {
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);
    const u = halfW > 0 ? THREE.MathUtils.clamp(rawX / halfW, -1, 1) : 0; // [-1, 1]
    const v = THREE.MathUtils.clamp((rawY + length * 0.5) / length, 0, 1); // [0, 1]

    // Pointed lanceolate/oval leaf contour
    const profile = Math.sin(v * Math.PI);
    const taper = Math.pow(Math.max(0, profile), 0.78) * (1 - 0.15 * v);
    const x = rawX * taper;
    const y = v * length;

    // Gentle V-fold along midrib + graceful backward arch toward tip
    const vFold = Math.abs(u) * width * 0.14 * Math.sin(v * Math.PI);
    const arch = -length * 0.14 * v * v;
    const z = vFold + arch;

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return makeThinDoubleFaced(geo, 0.0007);
}

/**
 * Procedural 3D Eucalyptus / Ruscus leaf sprig geometry:
 * Graceful curved stem (~11 cm) with 5 angled pointed leaves.
 */
export function createLeafSprigGeometry() {
  const parts = [];

  // Curved thin stem along +Y arching gently toward +Z
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.002, 0.038, 0.005),
    new THREE.Vector3(-0.001, 0.078, 0.015),
    new THREE.Vector3(0.001, 0.112, 0.029),
  ]);
  const stemGeo = new THREE.TubeGeometry(stemCurve, 8, 0.0018, 5, false);
  parts.push(stemGeo);

  // 2 staggered opposite pairs + 1 terminal leaf
  const leafSpecs = [
    { t: 0.28, side: -1, width: 0.028, length: 0.052, yaw: -0.95, pitch: 0.72, roll: -0.25 },
    { t: 0.36, side: 1, width: 0.028, length: 0.052, yaw: 0.95, pitch: 0.72, roll: 0.25 },
    { t: 0.62, side: -1, width: 0.025, length: 0.048, yaw: -0.82, pitch: 0.64, roll: -0.2 },
    { t: 0.7, side: 1, width: 0.025, length: 0.048, yaw: 0.82, pitch: 0.64, roll: 0.2 },
    { t: 0.96, side: 0, width: 0.022, length: 0.044, yaw: 0, pitch: 0.42, roll: 0 },
  ];

  for (let i = 0; i < leafSpecs.length; i += 1) {
    const spec = leafSpecs[i];
    const anchor = stemCurve.getPoint(spec.t);
    const blade = createLeafBlade(spec.width, spec.length);
    blade.rotateX(spec.pitch);
    blade.rotateZ(spec.roll);
    blade.rotateY(spec.yaw);
    blade.translate(anchor.x + spec.side * 0.0015, anchor.y, anchor.z);
    parts.push(blade);
  }

  return mergeGeometries(parts);
}

// Module-level geometry cache (keyed by base botanical part so disposal never double-frees)
const geometryCache = new Map();

function getCachedBaseGeometry(key) {
  if (!geometryCache.has(key)) {
    switch (key) {
      case 'rose':
        geometryCache.set(key, createRoseGeometry());
        break;
      case 'hydrangea':
        geometryCache.set(key, createHydrangeaGeometry());
        break;
      case 'carnation':
        geometryCache.set(key, createCarnationGeometry());
        break;
      case 'leaf':
      default:
        geometryCache.set('leaf', createLeafSprigGeometry());
        return geometryCache.get('leaf');
    }
  }
  return geometryCache.get(key);
}

/**
 * Returns cached { primaryGeo, secondaryGeo, leafGeo } for a floral species.
 * For `mixed_luxury`, pairs Rose (primary) + Hydrangea (secondary) + Leaf Sprig.
 */
export function getFloralGeometries(species = 'mixed_luxury') {
  const leafGeo = getCachedBaseGeometry('leaf');
  if (species === 'rose') {
    const rose = getCachedBaseGeometry('rose');
    return { primaryGeo: rose, secondaryGeo: rose, leafGeo };
  }
  if (species === 'hydrangea') {
    const hydrangea = getCachedBaseGeometry('hydrangea');
    return { primaryGeo: hydrangea, secondaryGeo: hydrangea, leafGeo };
  }
  if (species === 'carnation') {
    const carnation = getCachedBaseGeometry('carnation');
    return { primaryGeo: carnation, secondaryGeo: carnation, leafGeo };
  }
  // Default: mixed_luxury
  return {
    primaryGeo: getCachedBaseGeometry('rose'),
    secondaryGeo: getCachedBaseGeometry('hydrangea'),
    leafGeo,
  };
}

/**
 * Disposes all cached procedural floral geometries cleanly.
 */
export function disposeFloralGeometryCache() {
  for (const geo of geometryCache.values()) {
    if (geo && typeof geo.dispose === 'function') {
      geo.dispose();
    }
  }
  geometryCache.clear();
}

// Reusable math temporaries for deterministic instance orientation & color jitter
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _rollQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _color = new THREE.Color();

function directionToEuler(dx, dy, dz, rollRad) {
  _dir.set(dx, dy, dz);
  if (_dir.lengthSq() < 1e-6) {
    _dir.set(0, 1, 0);
  } else {
    _dir.normalize();
  }

  // Handle anti-parallel edge case safely
  if (_dir.y < -0.999) {
    _quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    _quat.setFromUnitVectors(UP_AXIS, _dir);
  }

  _rollQuat.setFromAxisAngle(UP_AXIS, rollRad);
  _quat.multiply(_rollQuat);
  _euler.setFromQuaternion(_quat, 'XYZ');
  return [_euler.x, _euler.y, _euler.z];
}

function jitterColorHex(baseHex, rand, lightnessSpread = 0.045, satSpread = 0.03) {
  try {
    _color.set(baseHex || '#821A27');
  } catch {
    _color.set('#821A27');
  }
  const hsl = { h: 0, s: 0, l: 0 };
  _color.getHSL(hsl);
  const nextL = THREE.MathUtils.clamp(hsl.l + (rand() - 0.5) * 2 * lightnessSpread, 0.06, 0.96);
  const nextS = THREE.MathUtils.clamp(hsl.s + (rand() - 0.5) * 2 * satSpread, 0.04, 1.0);
  _color.setHSL(hsl.h, nextS, nextL);
  return `#${_color.getHexString()}`;
}

function pickBloomColor(isPrimaryBucket, species, rand, primaryColor, secondaryColor, accentColor) {
  const r = rand();
  if (species === 'mixed_luxury') {
    if (isPrimaryBucket) {
      // Roses: mostly primary + touches of accent & secondary
      if (r < 0.72) return jitterColorHex(primaryColor, rand, 0.05);
      if (r < 0.88) return jitterColorHex(accentColor, rand, 0.04);
      return jitterColorHex(secondaryColor, rand, 0.04);
    }
    // Hydrangeas: soft clouds mostly in secondary + touches of primary & accent
    if (r < 0.68) return jitterColorHex(secondaryColor, rand, 0.045);
    if (r < 0.86) return jitterColorHex(primaryColor, rand, 0.045);
    return jitterColorHex(accentColor, rand, 0.04);
  }

  if (isPrimaryBucket) {
    if (r < 0.82) return jitterColorHex(primaryColor, rand, 0.055);
    return jitterColorHex(accentColor, rand, 0.04);
  }
  if (r < 0.72) return jitterColorHex(secondaryColor, rand, 0.045);
  return jitterColorHex(accentColor, rand, 0.04);
}

/**
 * Generates deterministic instanced transforms + per-instance colors for any floral object.
 * Output coordinates are in meters (1 unit = 100 cm) with floor grounded at Y >= 0.
 */
export function generateFloralInstances({
  species = 'mixed_luxury',
  style = 'corner_cluster',
  widthCm = 55,
  heightCm = 48,
  depthCm = 42,
  bloomCount = 28,
  bloomScale = 1.0,
  seed = 1024,
  primaryColor = '#821A27',
  secondaryColor = '#F5D7C0',
  accentColor = '#C99B68',
  leafColor = '#2f4a32',
} = {}) {
  const rand = mulberry32(seed);

  const wM = Math.max(0.08, (Number(widthCm) || 55) / CM_PER_METER);
  const hM = Math.max(0.08, (Number(heightCm) || 48) / CM_PER_METER);
  const dM = Math.max(0.08, (Number(depthCm) || 42) / CM_PER_METER);
  const totalBlooms = THREE.MathUtils.clamp(Math.round(Number(bloomCount) || 28), 1, 250);
  const userScale = THREE.MathUtils.clamp(Number(bloomScale) || 1.0, 0.2, 3.0);

  const primaryBlooms = [];
  const secondaryBlooms = [];
  const leaves = [];

  const goldenAngle = 2.39996323;
  const primaryRatio = species === 'mixed_luxury' ? 0.56 : 0.65;
  const leafCount =
    style === 'single_bloom'
      ? Math.max(4, Math.min(28, Math.round(totalBlooms * 0.65)))
      : Math.max(8, Math.min(140, Math.round(totalBlooms * 0.78)));

  // Helper to place a bloom sample into primaryBlooms or secondaryBlooms
  const pushBloom = (index, pos, normal, sizeFactor) => {
    const isPrimary = rand() < primaryRatio || (totalBlooms === 1 && index === 0);
    const speciesBoost = !isPrimary && species === 'mixed_luxury' ? 1.16 : 1.0;
    const s = userScale * sizeFactor * speciesBoost * (0.84 + rand() * 0.34);
    const sY = s * (0.9 + rand() * 0.2);

    const rotation = directionToEuler(
      normal[0] + (rand() - 0.5) * 0.28,
      Math.max(0.08, normal[1] + (rand() - 0.5) * 0.22),
      normal[2] + (rand() - 0.5) * 0.28,
      rand() * Math.PI * 2
    );

    const colorHex = pickBloomColor(
      isPrimary,
      species,
      rand,
      primaryColor,
      secondaryColor,
      accentColor
    );

    const instance = {
      position: [pos[0], Math.max(0.022 * s, pos[1]), pos[2]],
      rotation,
      scale: [s, sY, s],
      colorHex,
    };

    if (isPrimary) {
      primaryBlooms.push(instance);
    } else {
      secondaryBlooms.push(instance);
    }
  };

  // Helper to place a leaf sprig radiating naturally from the arrangement
  const pushLeaf = (pos, dirVec, scaleFactor) => {
    const s = userScale * scaleFactor * (0.78 + rand() * 0.44);
    const rotation = directionToEuler(
      dirVec[0] + (rand() - 0.5) * 0.35,
      Math.max(0.04, dirVec[1] + (rand() - 0.5) * 0.25),
      dirVec[2] + (rand() - 0.5) * 0.35,
      rand() * Math.PI * 2
    );

    leaves.push({
      position: [pos[0], Math.max(0.012, pos[1]), pos[2]],
      rotation,
      scale: [s, s * (0.9 + rand() * 0.28), s],
      colorHex: jitterColorHex(leafColor, rand, 0.055, 0.04),
    });
  };

  if (style === 'cascade_cluster') {
    // Tall organic waterfall cascading diagonally from upper crest down to floor base
    for (let i = 0; i < totalBlooms; i += 1) {
      const t = totalBlooms === 1 ? 0.5 : (i + 0.35 + (rand() - 0.5) * 0.45) / totalBlooms;
      const tc = THREE.MathUtils.clamp(t, 0.02, 0.98);

      // S-curve vertical cascade spine: upper inner back -> lush lower front skirt
      const spineX = Math.sin(tc * Math.PI * 1.25 - 0.35) * wM * 0.22;
      const spineY = (1 - tc) * (hM * 0.92) + hM * 0.05;
      const spineZ = (tc - 0.42) * dM * 0.44;

      // Fuller shoulder near middle and widest skirt at floor base
      const widthEnvelope = 0.24 + 0.76 * Math.pow(tc, 0.62) + 0.14 * Math.sin(tc * Math.PI);
      const radialAngle = i * goldenAngle + (rand() - 0.5) * 0.4;
      const shellR = 0.45 + 0.55 * Math.sqrt(rand());

      const offsetX = Math.cos(radialAngle) * (wM * 0.42) * widthEnvelope * shellR;
      const offsetY = (rand() - 0.5) * hM * 0.08;
      // Bias slightly forward (+Z) so front side facing viewers is lush
      const offsetZ = (Math.sin(radialAngle) * 0.65 + 0.35) * (dM * 0.42) * widthEnvelope * shellR;

      const px = spineX + offsetX;
      const py = THREE.MathUtils.clamp(spineY + offsetY, 0.03, hM);
      const pz = spineZ + offsetZ;

      const nx = offsetX / (wM * 0.4 + 0.05);
      const ny = 0.35 + (1 - tc) * 0.55;
      const nz = 0.65 + offsetZ / (dM * 0.4 + 0.05);

      const sizeFactor = 0.78 + 0.32 * tc; // slightly tighter buds near apex, fuller blooms below
      pushBloom(i, [px, py, pz], [nx, ny, nz], sizeFactor);
    }

    for (let i = 0; i < leafCount; i += 1) {
      const tc = (i + 0.5) / leafCount;
      const spineX = Math.sin(tc * Math.PI * 1.25 - 0.35) * wM * 0.22;
      const spineY = (1 - tc) * (hM * 0.94) + hM * 0.03;
      const spineZ = (tc - 0.42) * dM * 0.44;
      const env = 0.3 + 0.75 * Math.pow(tc, 0.58);
      const ang = i * goldenAngle * 1.3;

      const ox = Math.cos(ang) * wM * 0.48 * env;
      const oz = (Math.sin(ang) * 0.7 + 0.15) * dM * 0.46 * env;
      pushLeaf(
        [spineX + ox * 0.65, Math.max(0.02, spineY), spineZ + oz * 0.65],
        [ox * 1.6, 0.25 + (1 - tc) * 0.65, oz * 1.3 + 0.25],
        0.95 + 0.25 * (1 - tc * 0.4)
      );
    }
  } else if (style === 'garland') {
    // Horizontal sweeping floral runner along the X axis
    for (let i = 0; i < totalBlooms; i += 1) {
      const frac = totalBlooms === 1 ? 0.5 : (i + 0.5 + (rand() - 0.5) * 0.45) / totalBlooms;
      const u = THREE.MathUtils.clamp(frac, 0.01, 0.99);
      const x = (u - 0.5) * wM;

      // Taper gently at left and right tips
      const endTaper = 0.42 + 0.58 * Math.sin(u * Math.PI);
      const waveZ = Math.sin(u * Math.PI * 2) * dM * 0.16;
      const arcAngle = ((i * goldenAngle) % Math.PI) - Math.PI * 0.08; // upper + front arc
      const rFactor = 0.35 + 0.65 * Math.sqrt(rand());

      const y = Math.max(0.03, Math.sin(Math.max(0.12, arcAngle)) * hM * 0.84 * endTaper * rFactor);
      const z = waveZ + Math.cos(arcAngle) * dM * 0.46 * endTaper * rFactor;

      const nx = (u - 0.5) * 0.45;
      const ny = 0.5 + Math.sin(Math.max(0.1, arcAngle)) * 0.55;
      const nz = 0.45 + Math.cos(arcAngle) * 0.55;

      pushBloom(i, [x, y, z], [nx, ny, nz], 0.78 + 0.28 * endTaper);
    }

    for (let i = 0; i < leafCount; i += 1) {
      const u = (i + 0.3) / leafCount;
      const x = (u - 0.5) * wM * 1.04;
      const endTaper = 0.45 + 0.55 * Math.sin(Math.min(1, Math.max(0, u)) * Math.PI);
      const sideSign = i % 2 === 0 ? 1 : -1;
      const y = (0.12 + rand() * 0.58) * hM * endTaper;
      const z = sideSign * (0.25 + rand() * 0.25) * dM * endTaper;
      const dirX = u < 0.2 ? -0.85 : u > 0.8 ? 0.85 : (rand() - 0.5) * 0.5;
      pushLeaf([x, y, z], [dirX, 0.35 + rand() * 0.4, sideSign * 0.75], 0.95);
    }
  } else if (style === 'single_bloom') {
    // Tight compact bouquet / accent nosegay cluster (e.g. pinned on money cake tier)
    const rx = wM * 0.42;
    const ry = hM * 0.44;
    const rz = dM * 0.42;
    const centerY = hM * 0.48;

    for (let i = 0; i < totalBlooms; i += 1) {
      if (totalBlooms === 1) {
        pushBloom(0, [0, centerY, 0], [0, 0.55, 0.85], 1.0);
        break;
      }

      const frac = (i + 0.5) / totalBlooms;
      // Tight dome biased toward front (+Z) and top (+Y)
      const polar = Math.acos(THREE.MathUtils.clamp(1 - frac * 1.15, -1, 1));
      const azimuth = i * goldenAngle;
      const radial = 0.28 + 0.72 * Math.sqrt(frac);

      const dx = Math.sin(polar) * Math.cos(azimuth);
      const dy = Math.cos(polar);
      const dz = Math.sin(polar) * Math.sin(azimuth);

      // Rotate hemisphere slightly forward toward +Z so bouquet faces camera nicely
      const px = dx * rx * radial;
      const py = centerY + (dy * 0.75 + dz * 0.25) * ry * radial;
      const pz = (dz * 0.75 + dy * 0.28) * rz * radial;

      pushBloom(i, [px, py, pz], [dx, Math.max(0.15, dy * 0.7 + 0.3), dz * 0.8 + 0.45], 0.92);
    }

    for (let i = 0; i < leafCount; i += 1) {
      const ang = (i / leafCount) * Math.PI * 2 + rand() * 0.25;
      const cx = Math.cos(ang);
      const cy = Math.sin(ang);
      const px = cx * rx * 0.55;
      const py = Math.max(0.02, centerY + cy * ry * 0.55);
      const pz = -rz * 0.12 + (rand() - 0.5) * rz * 0.25;
      pushLeaf([px, py, pz], [cx * 0.9, cy * 0.7 + 0.35, 0.35], 0.72);
    }
  } else {
    // Default: 'corner_cluster' — lush low-to-mid mound radiating outward & upward from floor Y=0
    const rx = wM * 0.48;
    const ry = hM * 0.92;
    const rz = dM * 0.48;

    for (let i = 0; i < totalBlooms; i += 1) {
      const frac = (i + 0.5) / totalBlooms;
      // Golden-spiral upper hemisphere from top peak down to floor skirt
      const elev = Math.asin(THREE.MathUtils.clamp(1 - frac * 0.92, 0.06, 0.995));
      const azimuth = i * goldenAngle + (rand() - 0.5) * 0.24;
      const cosE = Math.cos(elev);
      const sinE = Math.sin(elev);

      // Layered depth shell so inner core + outer blooms read volumetric
      const shell = 0.56 + 0.44 * Math.sqrt(0.35 + 0.65 * rand());
      const px = cosE * Math.cos(azimuth) * rx * shell;
      const py = sinE * ry * shell;
      // Shift apex slightly back (-Z) and skirt forward (+Z) like a real stage corner arrangement
      const pz = cosE * Math.sin(azimuth) * rz * shell + (1 - sinE) * dM * 0.08;

      const nx = (px / (rx + 0.02)) * 0.9;
      const ny = Math.max(0.22, sinE * 1.15);
      const nz = (pz / (rz + 0.02)) * 0.9 + 0.22;

      pushBloom(i, [px, py, pz], [nx, ny, nz], 0.95 + (1 - sinE) * 0.12);
    }

    for (let i = 0; i < leafCount; i += 1) {
      const isSkirt = i < leafCount * 0.55;
      const ang = (i * goldenAngle) + (rand() - 0.5) * 0.3;
      const elev = isSkirt ? 0.08 + rand() * 0.28 : 0.32 + rand() * 0.65;
      const cosE = Math.cos(elev);
      const sinE = Math.sin(elev);
      const shell = isSkirt ? 0.72 + rand() * 0.28 : 0.55 + rand() * 0.38;

      const px = cosE * Math.cos(ang) * rx * shell;
      const py = Math.max(0.018, sinE * ry * shell);
      const pz = cosE * Math.sin(ang) * rz * shell;

      pushLeaf(
        [px, py, pz],
        [cosE * Math.cos(ang), Math.max(0.12, sinE * 0.85), cosE * Math.sin(ang) + 0.15],
        isSkirt ? 1.12 : 0.92
      );
    }
  }

  return {
    primaryBlooms,
    secondaryBlooms,
    leaves,
  };
}
