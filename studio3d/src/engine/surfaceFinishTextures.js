import * as THREE from 'three';

export const MAX_CACHE_ENTRIES = 64;

export const SURFACE_FINISH_PRESETS = Object.freeze({
  glossy: Object.freeze({
    roughness: 0.14,
    metalness: 0.04,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    bumpScale: 0,
    usesProceduralMap: false,
  }),
  matte: Object.freeze({
    roughness: 0.72,
    metalness: 0.02,
    clearcoat: 0.05,
    clearcoatRoughness: 0.45,
    bumpScale: 0,
    usesProceduralMap: false,
  }),
  wood: Object.freeze({
    roughness: 0.54,
    metalness: 0.02,
    clearcoat: 0.24,
    clearcoatRoughness: 0.34,
    bumpScale: 0.0045,
    usesProceduralMap: true,
  }),
  marble: Object.freeze({
    roughness: 0.15,
    metalness: 0.04,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    bumpScale: 0.0022,
    usesProceduralMap: true,
  }),
});

const TEXTURE_SIZE = 512;
const textureCache = new Map();

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function mixByte(a, b, t) {
  return clampByte(a + (b - a) * t);
}

/**
 * Normalizes hex color inputs (#rgb, rgb, #rrggbb, rrggbb, #rrggbbaa) to lowercase #rrggbb.
 */
export function normalizeHexColor(hex, fallback = '#ffffff') {
  const tryParse = (value) => {
    if (typeof value !== 'string') return null;
    const raw = value.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(raw)) {
      const expanded = raw
        .split('')
        .map((ch) => ch + ch)
        .join('');
      return `#${expanded.toLowerCase()}`;
    }
    if (/^[0-9a-fA-F]{6}$/.test(raw)) {
      return `#${raw.toLowerCase()}`;
    }
    if (/^[0-9a-fA-F]{8}$/.test(raw)) {
      return `#${raw.slice(0, 6).toLowerCase()}`;
    }
    return null;
  };

  return tryParse(hex) || tryParse(fallback) || '#ffffff';
}

/**
 * Parses a hex color string into integer RGB components (0..255).
 */
export function parseHexRgb(hex) {
  const normalized = normalizeHexColor(hex, '#ffffff');
  const num = parseInt(normalized.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function computeLuminance(r, g, b) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Pure Node-safe resolver for surface finish PBR specs and luminance adaptation.
 */
export function resolveSurfaceFinishSpec(finish = 'glossy', color = '#ffffff') {
  const key = typeof finish === 'string' ? finish.trim().toLowerCase() : 'glossy';
  const resolvedFinish = Object.prototype.hasOwnProperty.call(SURFACE_FINISH_PRESETS, key)
    ? key
    : 'glossy';
  const preset = SURFACE_FINISH_PRESETS[resolvedFinish];
  const normalizedHex = normalizeHexColor(color, '#ffffff');
  const { r, g, b } = parseHexRgb(normalizedHex);
  const luminance = computeLuminance(r, g, b);

  return {
    finish: resolvedFinish,
    color: normalizedHex,
    luminance,
    isDark: luminance < 0.38,
    roughness: preset.roughness,
    metalness: preset.metalness,
    clearcoat: preset.clearcoat,
    clearcoatRoughness: preset.clearcoatRoughness,
    bumpScale: preset.bumpScale,
    usesProceduralMap: preset.usesProceduralMap,
  };
}

/**
 * Deterministic string hash (FNV-1a 32-bit) + Mulberry32 PRNG.
 */
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seedKey) {
  let a = hashString(seedKey) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvasPair() {
  if (typeof document === 'undefined') return null;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colorCanvas.width = TEXTURE_SIZE;
  colorCanvas.height = TEXTURE_SIZE;
  bumpCanvas.width = TEXTURE_SIZE;
  bumpCanvas.height = TEXTURE_SIZE;

  const colorCtx = colorCanvas.getContext('2d');
  const bumpCtx = bumpCanvas.getContext('2d');
  if (!colorCtx || !bumpCtx) return null;

  return { colorCanvas, bumpCanvas, colorCtx, bumpCtx };
}

function disposeTextureEntry(entry) {
  if (!entry) return;
  try {
    entry.map?.dispose?.();
  } catch {
    // ignore disposal error on torn-down WebGL context
  }
  try {
    entry.bumpMap?.dispose?.();
  } catch {
    // ignore disposal error on torn-down WebGL context
  }
}

export function clearProceduralFinishTextureCache() {
  for (const entry of textureCache.values()) {
    disposeTextureEntry(entry);
  }
  textureCache.clear();
}

/**
 * Generates seamless 512x512 procedural wood color + bump canvases adapted to any hex tint.
 */
function paintWoodTextures(colorCtx, bumpCtx, rgb, luminance, rng) {
  const S = TEXTURE_SIZE;
  const TAU = Math.PI * 2;

  // Compute adaptive earlywood / base / latewood palette directly from color
  let baseR = rgb.r;
  let baseG = rgb.g;
  let baseB = rgb.b;
  let darkR;
  let darkG;
  let darkB;
  let lightR;
  let lightG;
  let lightB;

  if (luminance > 0.88) {
    // Very bright (e.g. #ffffff): warm slightly into soft ash/birch wood grain
    baseR = clampByte(rgb.r - 3);
    baseG = clampByte(rgb.g - 5);
    baseB = clampByte(rgb.b - 9);
    darkR = clampByte(rgb.r - 17);
    darkG = clampByte(rgb.g - 21);
    darkB = clampByte(rgb.b - 28);
    lightR = clampByte(rgb.r);
    lightG = clampByte(rgb.g - 2);
    lightB = clampByte(rgb.b - 5);
  } else if (luminance < 0.22) {
    // Very dark (e.g. #222): lift lighter grain lines so dark walnut/ebony reads richly
    darkR = clampByte(rgb.r - 7);
    darkG = clampByte(rgb.g - 8);
    darkB = clampByte(rgb.b - 9);
    lightR = clampByte(rgb.r + 36);
    lightG = clampByte(rgb.g + 30);
    lightB = clampByte(rgb.b + 22);
  } else {
    // Midtones: rich darker latewood bands (-22%..-36%) + lighter earlywood sheen (+10%..+16%)
    darkR = clampByte(rgb.r * 0.67);
    darkG = clampByte(rgb.g * 0.65);
    darkB = clampByte(rgb.b * 0.63);
    lightR = clampByte(Math.min(255, rgb.r * 1.13 + 4));
    lightG = clampByte(Math.min(255, rgb.g * 1.12 + 3));
    lightB = clampByte(Math.min(255, rgb.b * 1.10 + 2));
  }

  const p1 = rng() * TAU;
  const p2 = rng() * TAU;
  const p3 = rng() * TAU;
  const p4 = rng() * TAU;
  const pPlank = rng() * TAU;
  const ringsPerTile = 9 + Math.floor(rng() * 4); // integer for exact vertical tiling
  const plankCount = 4;

  const colorImg = colorCtx.createImageData(S, S);
  const bumpImg = bumpCtx.createImageData(S, S);
  const cData = colorImg.data;
  const bData = bumpImg.data;

  for (let y = 0; y < S; y += 1) {
    const v = y / S;
    const vTau = v * TAU;
    // Soft seamless plank-to-plank tonal variation along Y
    const plankWave =
      Math.sin(vTau * plankCount + pPlank) * 0.55 +
      Math.sin(vTau * (plankCount * 2) + pPlank * 1.7) * 0.25;
    const plankTint = plankWave * 0.08;

    for (let x = 0; x < S; x += 1) {
      const u = x / S;
      const uTau = u * TAU;

      // Multi-frequency periodic cathedral/wave warp (strictly integer harmonics => seamless)
      const warp =
        0.34 * Math.sin(uTau * 1 + vTau * 1 + p1) +
        0.19 * Math.sin(uTau * 2 - vTau * 1 + p2) +
        0.11 * Math.cos(uTau * 1 + vTau * 2 + p3) +
        0.06 * Math.sin(uTau * 3 + vTau * 2 + p4);

      // Growth ring coordinate
      const ringPhase = (v * ringsPerTile + warp) * TAU;
      const rawRing = 0.5 + 0.5 * Math.sin(ringPhase);
      // Sharpened latewood band (narrower dark streaks, broader earlywood)
      const latewood = Math.pow(rawRing, 2.35);

      // Secondary harmonic ring for subtle grain richness
      const subRing = 0.5 + 0.5 * Math.sin(ringPhase * 2 + 0.65 * Math.sin(uTau * 2 + p2));
      const fineFiber =
        0.5 +
        0.5 *
          Math.sin(
            vTau * 58 +
              1.6 * Math.sin(uTau * 2 + p1) +
              0.7 * Math.sin(uTau * 5 + vTau * 3 + p4)
          );

      // Combined grain weight: -1 (light earlywood) .. +1 (dark latewood)
      const grainDarkness = clamp01(latewood * 0.72 + subRing * 0.16 + fineFiber * 0.12);
      const sheen = clamp01((1 - latewood) * 0.75 + (1 - fineFiber) * 0.25);

      let r;
      let g;
      let b;
      if (luminance < 0.22) {
        // On dark wood, highlight lighter grain veins prominently against deep base
        const lift = clamp01(latewood * 0.78 + fineFiber * 0.22);
        r = mixByte(baseR, lightR, lift * 0.85);
        g = mixByte(baseG, lightG, lift * 0.85);
        b = mixByte(baseB, lightB, lift * 0.85);
        const shadow = clamp01((1 - latewood) * 0.45);
        r = mixByte(r, darkR, shadow * 0.35);
        g = mixByte(g, darkG, shadow * 0.35);
        b = mixByte(b, darkB, shadow * 0.35);
      } else {
        // Blend base -> earlywood highlight -> latewood dark band
        const rMid = mixByte(baseR, lightR, sheen * 0.42);
        const gMid = mixByte(baseG, lightG, sheen * 0.42);
        const bMid = mixByte(baseB, lightB, sheen * 0.42);
        r = mixByte(rMid, darkR, grainDarkness * 0.78);
        g = mixByte(gMid, darkG, grainDarkness * 0.78);
        b = mixByte(bMid, darkB, grainDarkness * 0.78);
      }

      // Apply gentle plank tonal variation
      const shift = plankTint * 24;
      const idx = (y * S + x) * 4;
      cData[idx] = clampByte(r + shift);
      cData[idx + 1] = clampByte(g + shift * 0.92);
      cData[idx + 2] = clampByte(b + shift * 0.84);
      cData[idx + 3] = 255;

      // Matching high-contrast bump map: latewood + fine fibers slightly recessed
      const heightVal = clampByte(168 - latewood * 68 - fineFiber * 24 + subRing * 10);
      bData[idx] = heightVal;
      bData[idx + 1] = heightVal;
      bData[idx + 2] = heightVal;
      bData[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);

  // Add crisp, seamless horizontal wood pore streaks wrapped across left/right edges
  const poreCount = 260;
  colorCtx.lineCap = 'round';
  bumpCtx.lineCap = 'round';

  const poreColor =
    luminance < 0.22
      ? `rgba(${lightR}, ${lightG}, ${lightB}, 0.26)`
      : `rgba(${darkR}, ${darkG}, ${darkB}, ${luminance > 0.88 ? 0.24 : 0.32})`;

  for (let i = 0; i < poreCount; i += 1) {
    const x0 = rng() * S;
    const y0 = rng() * S;
    const len = 12 + rng() * 44;
    const w = 0.65 + rng() * 1.1;
    const dy = (rng() - 0.5) * 1.8;

    for (let ox = -S; ox <= S; ox += S) {
      if (x0 + ox + len < -4 || x0 + ox > S + 4) continue;

      colorCtx.strokeStyle = poreColor;
      colorCtx.lineWidth = w;
      colorCtx.beginPath();
      colorCtx.moveTo(x0 + ox, y0);
      colorCtx.lineTo(x0 + ox + len, y0 + dy);
      colorCtx.stroke();

      bumpCtx.strokeStyle = 'rgba(62, 62, 62, 0.42)';
      bumpCtx.lineWidth = w * 1.1;
      bumpCtx.beginPath();
      bumpCtx.moveTo(x0 + ox, y0);
      bumpCtx.lineTo(x0 + ox + len, y0 + dy);
      bumpCtx.stroke();
    }
  }
}

/**
 * Generates seamless 512x512 procedural marble color + bump canvases with adaptive veining.
 */
function paintMarbleTextures(colorCtx, bumpCtx, rgb, luminance, rng) {
  const S = TEXTURE_SIZE;
  const isDark = luminance < 0.38;

  // Fill stone base
  colorCtx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  colorCtx.fillRect(0, 0, S, S);

  bumpCtx.fillStyle = 'rgb(142, 142, 142)';
  bumpCtx.fillRect(0, 0, S, S);

  // Layer soft cloudy stone mineral patches with 3x3 toroidal wrapping for seamless edges
  const cloudCount = 26;
  for (let i = 0; i < cloudCount; i += 1) {
    const cx = rng() * S;
    const cy = rng() * S;
    const radius = 58 + rng() * 125;
    const warm = rng() > 0.48;
    const delta = isDark ? 14 + rng() * 16 : -(6 + rng() * 14);
    const cr = clampByte(rgb.r + delta + (warm ? 6 : -4));
    const cg = clampByte(rgb.g + delta + (warm ? 2 : -1));
    const cb = clampByte(rgb.b + delta + (warm ? -5 : 6));
    const alpha = 0.08 + rng() * 0.11;
    const bumpShade = clampByte(142 + (warm ? 6 : -6));

    for (let ox = -S; ox <= S; ox += S) {
      for (let oy = -S; oy <= S; oy += S) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + radius < 0 || px - radius > S || py + radius < 0 || py - radius > S) continue;

        const grad = colorCtx.createRadialGradient(px, py, radius * 0.08, px, py, radius);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        colorCtx.fillStyle = grad;
        colorCtx.beginPath();
        colorCtx.arc(px, py, radius, 0, Math.PI * 2);
        colorCtx.fill();

        const bGrad = bumpCtx.createRadialGradient(px, py, radius * 0.1, px, py, radius);
        bGrad.addColorStop(0, `rgba(${bumpShade}, ${bumpShade}, ${bumpShade}, 0.12)`);
        bGrad.addColorStop(1, `rgba(${bumpShade}, ${bumpShade}, ${bumpShade}, 0)`);
        bumpCtx.fillStyle = bGrad;
        bumpCtx.beginPath();
        bumpCtx.arc(px, py, radius, 0, Math.PI * 2);
        bumpCtx.fill();
      }
    }
  }

  // Adaptive marble vein palette
  const primaryCool = isDark
    ? { r: 232, g: 236, b: 242 }
    : {
        r: clampByte(rgb.r * 0.66 - 6),
        g: clampByte(rgb.g * 0.67 - 4),
        b: clampByte(rgb.b * 0.70),
      };
  const primaryWarm = isDark
    ? { r: 236, g: 222, b: 192 }
    : {
        r: clampByte(rgb.r * 0.72),
        g: clampByte(rgb.g * 0.68 - 4),
        b: clampByte(rgb.b * 0.62 - 8),
      };
  const deepVein = isDark
    ? { r: 248, g: 244, b: 236 }
    : {
        r: clampByte(rgb.r * 0.56 - 6),
        g: clampByte(rgb.g * 0.56 - 6),
        b: clampByte(rgb.b * 0.58 - 4),
      };

  // Helper to stroke a polyline seamlessly across toroidal tile boundaries
  const strokeTiledPath = (ctx, pts, style, width) => {
    if (pts.length < 2) return;
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let ox = -S; ox <= S; ox += S) {
      for (let oy = -S; oy <= S; oy += S) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
        for (let k = 1; k < pts.length; k += 1) {
          ctx.lineTo(pts[k].x + ox, pts[k].y + oy);
        }
        ctx.stroke();
      }
    }
  };

  // Build 6 seamless diagonal primary veins using periodic Brownian-bridge displacement
  const primaryCount = 5 + Math.floor(rng() * 3); // 5..7 veins
  const primaryAnchors = [];
  const steps = 44;

  for (let v = 0; v < primaryCount; v += 1) {
    const startX = rng() * S;
    const startY = rng() * S;
    const diagSign = rng() > 0.2 ? 1 : -1;
    const dxTotal = S;
    const dyTotal = S * diagSign;
    const normX = -diagSign / Math.SQRT2;
    const normY = 1 / Math.SQRT2;

    // Periodic harmonic + jitter displacement so end matches start modulo S
    const amp1 = 22 + rng() * 34;
    const amp2 = 10 + rng() * 18;
    const amp3 = 4 + rng() * 9;
    const ph1 = rng() * Math.PI * 2;
    const ph2 = rng() * Math.PI * 2;
    const ph3 = rng() * Math.PI * 2;
    const baseWidth = 2.5 + rng() * 3.5; // 2.5..6 px
    const tone = v % 3 === 0 ? primaryWarm : primaryCool;

    const pts = [];
    let walk = 0;
    const walkRaw = [0];
    for (let s = 1; s <= steps; s += 1) {
      walk += (rng() - 0.5) * 14;
      walkRaw.push(walk);
    }
    const endWalk = walkRaw[steps];

    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const tau = t * Math.PI * 2;
      // Subtract linear drift so walkBridge(0) === walkBridge(1) === 0
      const bridge = walkRaw[s] - endWalk * t;
      const offset =
        amp1 * Math.sin(tau + ph1) +
        amp2 * Math.sin(tau * 2 + ph2) +
        amp3 * Math.sin(tau * 4 + ph3) +
        bridge;

      const pt = {
        x: startX + dxTotal * t + normX * offset,
        y: startY + dyTotal * t + normY * offset,
      };
      pts.push(pt);
      if (s > 4 && s < steps - 4 && s % 4 === 0) {
        primaryAnchors.push({ x: ((pt.x % S) + S) % S, y: ((pt.y % S) + S) % S, diagSign });
      }
    }

    // Soft feathered mineral halo
    strokeTiledPath(
      colorCtx,
      pts,
      `rgba(${tone.r}, ${tone.g}, ${tone.b}, ${isDark ? 0.14 : 0.18})`,
      baseWidth * 3.2
    );
    // Mid mineral body
    strokeTiledPath(
      colorCtx,
      pts,
      `rgba(${tone.r}, ${tone.g}, ${tone.b}, ${isDark ? 0.36 : 0.34})`,
      baseWidth * 1.45
    );
    // Crisp inner vein core
    strokeTiledPath(
      colorCtx,
      pts,
      `rgba(${deepVein.r}, ${deepVein.g}, ${deepVein.b}, ${isDark ? 0.62 : 0.48})`,
      Math.max(1.1, baseWidth * 0.48)
    );

    // Matching subtle groove on bump canvas
    strokeTiledPath(bumpCtx, pts, 'rgba(116, 116, 116, 0.30)', baseWidth * 1.5);
    strokeTiledPath(bumpCtx, pts, 'rgba(92, 92, 92, 0.42)', Math.max(1.0, baseWidth * 0.55));
  }

  // Draw 12..16 fine branching secondary hairline veins
  const secondaryCount = 12 + Math.floor(rng() * 5);
  for (let b = 0; b < secondaryCount; b += 1) {
    const anchor =
      primaryAnchors.length > 0
        ? primaryAnchors[Math.floor(rng() * primaryAnchors.length)]
        : { x: rng() * S, y: rng() * S, diagSign: 1 };

    let curX = anchor.x;
    let curY = anchor.y;
    const baseAngle =
      (anchor.diagSign > 0 ? Math.PI * 0.25 : -Math.PI * 0.25) + (rng() - 0.5) * 1.15;
    let angle = baseAngle;
    const segs = 12 + Math.floor(rng() * 14);
    const stepLen = 7 + rng() * 10;
    const hairWidth = 0.7 + rng() * 0.9; // 0.7..1.6 px
    const tone = b % 2 === 0 ? primaryCool : primaryWarm;

    const pts = [{ x: curX, y: curY }];
    for (let s = 0; s < segs; s += 1) {
      angle += (rng() - 0.5) * 0.52;
      curX += Math.cos(angle) * stepLen;
      curY += Math.sin(angle) * stepLen;
      pts.push({ x: curX, y: curY });
    }

    strokeTiledPath(
      colorCtx,
      pts,
      `rgba(${tone.r}, ${tone.g}, ${tone.b}, ${isDark ? 0.20 : 0.22})`,
      hairWidth * 2.1
    );
    strokeTiledPath(
      colorCtx,
      pts,
      `rgba(${deepVein.r}, ${deepVein.g}, ${deepVein.b}, ${isDark ? 0.50 : 0.36})`,
      hairWidth
    );
    strokeTiledPath(bumpCtx, pts, 'rgba(104, 104, 104, 0.28)', hairWidth * 1.15);
  }
}

function wrapCanvasTexture(canvas, { isColorMap, repeatX, repeatY }) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColorMap) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Returns cached procedural { map, bumpMap } THREE.CanvasTextures for wood/marble finishes.
 * Returns { map: null, bumpMap: null } in non-DOM environments (Node/SSR) or for solid finishes.
 */
export function getProceduralFinishTextures(finish = 'glossy', color = '#ffffff') {
  const spec = resolveSurfaceFinishSpec(finish, color);
  if (!spec.usesProceduralMap || typeof document === 'undefined') {
    return { map: null, bumpMap: null };
  }

  const cacheKey = `${spec.finish}::${spec.color}`;
  if (textureCache.has(cacheKey)) {
    const existing = textureCache.get(cacheKey);
    // Refresh LRU recency
    textureCache.delete(cacheKey);
    textureCache.set(cacheKey, existing);
    return { map: existing.map, bumpMap: existing.bumpMap };
  }

  const canvases = createCanvasPair();
  if (!canvases) {
    return { map: null, bumpMap: null };
  }

  const { colorCanvas, bumpCanvas, colorCtx, bumpCtx } = canvases;
  const rgb = parseHexRgb(spec.color);
  const rng = createRng(cacheKey);

  let repeatX = 2;
  let repeatY = 2;

  if (spec.finish === 'wood') {
    paintWoodTextures(colorCtx, bumpCtx, rgb, spec.luminance, rng);
    repeatX = 2;
    repeatY = 2;
  } else if (spec.finish === 'marble') {
    paintMarbleTextures(colorCtx, bumpCtx, rgb, spec.luminance, rng);
    repeatX = 1.5;
    repeatY = 1.5;
  }

  const map = wrapCanvasTexture(colorCanvas, { isColorMap: true, repeatX, repeatY });
  const bumpMap = wrapCanvasTexture(bumpCanvas, { isColorMap: false, repeatX, repeatY });

  // Evict least-recently-used entries if cache reached MAX_CACHE_ENTRIES
  while (textureCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = textureCache.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = textureCache.get(oldestKey);
    textureCache.delete(oldestKey);
    disposeTextureEntry(evicted);
  }

  const entry = { map, bumpMap };
  textureCache.set(cacheKey, entry);
  return { map: entry.map, bumpMap: entry.bumpMap };
}

/**
 * Returns ready-to-spread <meshPhysicalMaterial /> props for any finish + hex color.
 */
export function getSurfaceFinishMaterialProps(finish = 'glossy', color = '#ffffff') {
  const spec = resolveSurfaceFinishSpec(finish, color);
  const { map, bumpMap } = getProceduralFinishTextures(spec.finish, spec.color);

  return {
    color: map ? '#ffffff' : spec.color,
    map,
    bumpMap,
    bumpScale: spec.bumpScale,
    roughness: spec.roughness,
    metalness: spec.metalness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    reflectivity: spec.finish === 'glossy' || spec.finish === 'marble' ? 0.85 : 0.35,
  };
}
