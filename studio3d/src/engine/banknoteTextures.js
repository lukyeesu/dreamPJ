import * as THREE from 'three';
import { BANKNOTE_SPECS } from '../constants/studioCatalog.js';

/**
 * Procedural CanvasTexture Generators for Thai Rolled Banknotes,
 * Luxury Velvet Booth Carpets, and Die-Cut Placeholder Boards.
 */

const textureCache = new Map();
const banknoteCanvasCache = new Map();

function createCanvas(width, height) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseHexColor(hex) {
  const clean = String(hex || '#3a2230').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 58, g: 34, b: 48 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function isLightColor(hex) {
  const { r, g, b } = parseHexColor(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

function shiftHexLuminance(hex, delta) {
  const { r, g, b } = parseHexColor(hex);
  const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clampByte(r + delta)}, ${clampByte(g + delta)}, ${clampByte(b + delta)})`;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function buildBanknoteRollCanvas(spec) {
  const cached = banknoteCanvasCache.get(spec.denom);
  if (cached) return cached;

  const w = 160;
  const h = 320;
  const canvas = createCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');

  // Paper base gradient blending soft cream paper with denomination secondary tint
  const baseGrad = ctx.createLinearGradient(0, 0, w, h);
  baseGrad.addColorStop(0, '#fbf8f1');
  baseGrad.addColorStop(0.28, spec.secondary);
  baseGrad.addColorStop(0.72, spec.secondary);
  baseGrad.addColorStop(1, '#f4efe4');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical security paper stripes
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = spec.primary;
  ctx.lineWidth = 1;
  for (let x = 8; x < w; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, h - 12);
    ctx.stroke();
  }
  ctx.restore();

  // Top & bottom ornamental guilloche bands
  const drawGuillocheBand = (yStart, bandH) => {
    ctx.save();
    ctx.fillStyle = spec.primary;
    ctx.globalAlpha = 0.88;
    ctx.fillRect(0, yStart, w, bandH);

    // Interlocking sine wave guilloche threads
    ctx.strokeStyle = '#fff9ec';
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.2;
    for (let phase = 0; phase < 3; phase += 1) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const wave =
          Math.sin((x / w) * Math.PI * 6 + phase * 2.1) * (bandH * 0.28);
        const y = yStart + bandH * 0.5 + wave;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Accent hairline borders
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = spec.accent;
    ctx.fillRect(0, yStart, w, 2.5);
    ctx.fillRect(0, yStart + bandH - 2.5, w, 2.5);
    ctx.restore();
  };

  drawGuillocheBand(10, 26);
  drawGuillocheBand(h - 36, 26);

  // Inner ornamental filigree frame
  ctx.save();
  ctx.strokeStyle = spec.primary;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 44, w - 20, h - 88);
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1;
  ctx.strokeRect(15, 49, w - 30, h - 98);
  ctx.restore();

  // Center Thai lotus / floral medallion emblem
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.save();
  ctx.translate(cx, cy);

  // Outer medallion glow
  const medGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, 48);
  medGrad.addColorStop(0, 'rgba(255, 252, 240, 0.85)');
  medGrad.addColorStop(0.65, spec.secondary);
  medGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = medGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fill();

  // 12-petal stylized lotus rosette
  const petalCount = 12;
  ctx.strokeStyle = spec.accent;
  ctx.fillStyle = spec.primary;
  for (let i = 0; i < petalCount; i += 1) {
    ctx.save();
    ctx.rotate((i / petalCount) * Math.PI * 2);
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.ellipse(0, -24, 6.5, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Concentric metallic security rings
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#d4af6a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle metallic holographic thread running vertically
  ctx.restore();
  ctx.save();
  const foilGrad = ctx.createLinearGradient(0, 44, 0, h - 44);
  foilGrad.addColorStop(0, 'rgba(218, 185, 115, 0.15)');
  foilGrad.addColorStop(0.5, 'rgba(255, 244, 200, 0.55)');
  foilGrad.addColorStop(1, 'rgba(218, 185, 115, 0.15)');
  ctx.fillStyle = foilGrad;
  ctx.fillRect(w * 0.24, 44, 5, h - 88);
  ctx.restore();

  // Denomination numeral badges (center & top/bottom cartouches)
  const denomText = String(spec.denom);
  const fontSizeMain = denomText.length >= 4 ? 26 : denomText.length === 3 ? 30 : 34;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Center medallion denomination
  ctx.fillStyle = spec.accent;
  ctx.font = `700 ${fontSizeMain}px "Georgia", "Times New Roman", serif`;
  ctx.fillText(denomText, cx, cy + 1);

  // Upper cartouche
  drawRoundedRectPath(ctx, cx - 38, 60, 76, 30, 14);
  ctx.fillStyle = 'rgba(255, 252, 245, 0.88)';
  ctx.fill();
  ctx.strokeStyle = spec.primary;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = spec.accent;
  ctx.font = `700 ${denomText.length >= 4 ? 17 : 19}px "Georgia", serif`;
  ctx.fillText(`฿${denomText}`, cx, 76);

  // Lower cartouche
  drawRoundedRectPath(ctx, cx - 38, h - 90, 76, 30, 14);
  ctx.fillStyle = 'rgba(255, 252, 245, 0.88)';
  ctx.fill();
  ctx.strokeStyle = spec.primary;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = spec.accent;
  ctx.fillText(denomText, cx, h - 74);
  ctx.restore();

  // Subtle rolled paper overlap edge near right margin
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w - 11, 0);
  ctx.lineTo(w - 11, h);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(20, 14, 12, 0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(w - 9.5, 0);
  ctx.lineTo(w - 9.5, h);
  ctx.stroke();
  ctx.restore();

  // Cylindrical 3D roll shading (deep creases at x=0 and x=w, specular highlight off-center)
  const cylGrad = ctx.createLinearGradient(0, 0, w, 0);
  cylGrad.addColorStop(0.0, 'rgba(14, 10, 12, 0.62)');
  cylGrad.addColorStop(0.08, 'rgba(18, 12, 14, 0.28)');
  cylGrad.addColorStop(0.24, 'rgba(255, 255, 255, 0.08)');
  cylGrad.addColorStop(0.38, 'rgba(255, 255, 255, 0.30)');
  cylGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.06)');
  cylGrad.addColorStop(0.78, 'rgba(20, 14, 16, 0.16)');
  cylGrad.addColorStop(0.92, 'rgba(16, 10, 12, 0.34)');
  cylGrad.addColorStop(1.0, 'rgba(10, 8, 10, 0.65)');
  ctx.fillStyle = cylGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle top & bottom paper rim shadows
  const rimTop = ctx.createLinearGradient(0, 0, 0, 18);
  rimTop.addColorStop(0, 'rgba(255, 250, 240, 0.35)');
  rimTop.addColorStop(1, 'rgba(255, 250, 240, 0)');
  ctx.fillStyle = rimTop;
  ctx.fillRect(0, 0, w, 18);

  const rimBot = ctx.createLinearGradient(0, h - 22, 0, h);
  rimBot.addColorStop(0, 'rgba(12, 8, 10, 0)');
  rimBot.addColorStop(1, 'rgba(12, 8, 10, 0.32)');
  ctx.fillStyle = rimBot;
  ctx.fillRect(0, h - 22, w, 22);

  banknoteCanvasCache.set(spec.denom, canvas);
  return canvas;
}

/**
 * Returns a cached, seamlessly repeatable CanvasTexture depicting rolled Thai banknotes.
 * @param {number} denom - 20 | 50 | 100 | 500 | 1000
 * @param {number} [repeatCount=24]
 * @returns {THREE.CanvasTexture|null}
 */
export function getRolledBanknoteTexture(denom, repeatCount = 24) {
  const spec = BANKNOTE_SPECS[Number(denom)] || BANKNOTE_SPECS[100];
  const repeats = Math.max(1, Math.round(Number(repeatCount) || 24));
  const cacheKey = `banknote_${spec.denom}_${repeats}`;

  if (textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey);
  }

  const canvas = buildBanknoteRollCanvas(spec);
  if (!canvas) return null;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(repeats, 1);
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  textureCache.set(cacheKey, texture);
  return texture;
}

/**
 * Returns a cached velvet booth carpet CanvasTexture with soft pile micro-grain,
 * optional double antique-gold border frame, and center diamond star motif.
 *
 * @param {string} [color='#580F1B']
 * @param {string} [trimColor='#C99B68']
 * @param {boolean} [showGoldBorder=true]
 * @returns {THREE.CanvasTexture|null}
 */
export function getCarpetTexture(color = '#580F1B', trimColor = '#C99B68', showGoldBorder = true) {
  const borderFlag = Boolean(showGoldBorder);
  const cacheKey = `carpet_${color}_${trimColor}_${borderFlag}`;
  if (textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey);
  }

  const w = 1024;
  const h = 512;
  const canvas = createCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');

  // Rich velvet base with gentle center spotlight sheen
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);

  const sheen = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.58);
  sheen.addColorStop(0, 'rgba(255, 245, 232, 0.14)');
  sheen.addColorStop(0.55, 'rgba(255, 245, 232, 0.02)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Deterministic velvet pile micro-grain
  const rand = seededRandom(42071);
  ctx.save();
  for (let i = 0; i < 14000; i += 1) {
    const x = rand() * w;
    const y = rand() * h;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(255, 248, 240, ${(rand() * 0.065).toFixed(3)})`
      : `rgba(0, 0, 0, ${(rand() * 0.09).toFixed(3)})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Soft velvet nap directional brush lines
  ctx.globalAlpha = 0.035;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + (rand() - 0.5) * 4);
    ctx.stroke();
  }
  ctx.restore();

  if (borderFlag) {
    const goldGrad = ctx.createLinearGradient(0, 0, w, h);
    goldGrad.addColorStop(0, trimColor);
    goldGrad.addColorStop(0.35, shiftHexLuminance(trimColor, 34));
    goldGrad.addColorStop(0.65, trimColor);
    goldGrad.addColorStop(1, shiftHexLuminance(trimColor, -24));

    ctx.save();
    // Outer antique-gold frame
    ctx.strokeStyle = goldGrad;
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    // Inner hairline frame
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.strokeRect(38, 38, w - 76, h - 76);

    // Corner decorative diamond accents
    const corners = [
      [38, 38],
      [w - 38, 38],
      [w - 38, h - 38],
      [38, h - 38],
    ];
    ctx.fillStyle = goldGrad;
    ctx.globalAlpha = 0.8;
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx, cy + 8);
      ctx.lineTo(cx - 8, cy);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle center diamond star emblem
    const mx = w * 0.5;
    const my = h * 0.5;
    ctx.translate(mx, my);
    ctx.strokeStyle = goldGrad;

    // Outer diamond
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -76);
    ctx.lineTo(108, 0);
    ctx.lineTo(0, 76);
    ctx.lineTo(-108, 0);
    ctx.closePath();
    ctx.stroke();

    // Inner diamond
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.lineTo(78, 0);
    ctx.lineTo(0, 54);
    ctx.lineTo(-78, 0);
    ctx.closePath();
    ctx.stroke();

    // 4-point star
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = goldGrad;
    ctx.beginPath();
    const outerR = 32;
    const innerR = 9;
    for (let i = 0; i < 8; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / 4;
      const sx = Math.cos(angle) * r;
      const sy = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  textureCache.set(cacheKey, texture);
  return texture;
}

function wrapThaiText(ctx, text, maxWidth) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const words = raw.split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      // Character-level wrap for long Thai phrases without spaces
      let chunk = '';
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

/**
 * Returns a crisp, aspect-correct placeholder board CanvasTexture displaying the board
 * title, dimensions (e.g. 400 × 240 cm), dashed die-cut guide frame, and upload icon.
 */
export function getPlaceholderBoardTexture(
  label = 'อัปโหลดรูป PNG หลังใส',
  bgColor = '#3a2230',
  edgeColor = '#f8fafc',
  widthCm = 100,
  heightCm = 190
) {
  const safeW = Math.max(1, Math.round(Number(widthCm) || 100));
  const safeH = Math.max(1, Math.round(Number(heightCm) || 190));
  const cacheKey = `placeholder_${label}_${bgColor}_${edgeColor}_${safeW}_${safeH}`;

  if (textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey);
  }

  // Size canvas proportionally to board aspect so text & icons never stretch
  const aspect = Math.max(0.28, Math.min(3.5, safeW / safeH));
  const maxDim = 960;
  const cw = aspect >= 1 ? maxDim : Math.max(320, Math.round(maxDim * aspect));
  const ch = aspect >= 1 ? Math.max(320, Math.round(maxDim / aspect)) : maxDim;

  const canvas = createCanvas(cw, ch);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const minEdge = Math.min(cw, ch);

  const lightBg = isLightColor(bgColor);
  const inkPrimary = lightBg ? '#1e1b24' : '#ffffff';
  const inkMuted = lightBg ? 'rgba(30, 27, 36, 0.72)' : 'rgba(255, 255, 255, 0.72)';
  const frameStroke = lightBg ? 'rgba(30, 27, 36, 0.35)' : edgeColor;

  // Vertical studio backdrop gradient
  const grad = ctx.createLinearGradient(0, 0, 0, ch);
  grad.addColorStop(0, shiftHexLuminance(bgColor, 14));
  grad.addColorStop(0.5, bgColor);
  grad.addColorStop(1, shiftHexLuminance(bgColor, -18));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);

  // Subtle center glow
  const glow = ctx.createRadialGradient(cw * 0.5, ch * 0.45, 10, cw * 0.5, ch * 0.45, minEdge * 0.65);
  glow.addColorStop(0, lightBg ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 232, 204, 0.14)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, cw, ch);

  // Subtle blueprint dot grid
  ctx.save();
  ctx.fillStyle = lightBg ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)';
  const step = Math.max(24, Math.round(minEdge / 14));
  for (let y = step; y < ch; y += step) {
    for (let x = step; x < cw; x += step) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.restore();

  // Dashed die-cut guide frame
  const pad = Math.max(18, Math.round(minEdge * 0.055));
  ctx.save();
  ctx.strokeStyle = frameStroke;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(2, Math.round(minEdge * 0.005));
  ctx.setLineDash([12, 8]);
  drawRoundedRectPath(ctx, pad, pad, cw - pad * 2, ch - pad * 2, 16);
  ctx.stroke();
  ctx.setLineDash([]);

  // Corner L crop marks
  const mark = Math.max(18, Math.round(minEdge * 0.06));
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = Math.max(3, Math.round(minEdge * 0.008));
  const corners = [
    [pad, pad, 1, 1],
    [cw - pad, pad, -1, 1],
    [cw - pad, ch - pad, -1, -1],
    [pad, ch - pad, 1, -1],
  ];
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * mark);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * mark, y);
    ctx.stroke();
  }
  ctx.restore();

  // Upload icon badge
  const iconR = Math.max(24, Math.min(46, Math.round(minEdge * 0.085)));
  const centerY = ch * 0.5;
  const iconY = centerY - minEdge * 0.16;

  ctx.save();
  ctx.fillStyle = lightBg ? 'rgba(30, 27, 36, 0.08)' : 'rgba(255, 255, 255, 0.12)';
  ctx.strokeStyle = frameStroke;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cw * 0.5, iconY, iconR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Upload arrow vector
  const aSize = iconR * 0.48;
  ctx.strokeStyle = inkPrimary;
  ctx.lineWidth = Math.max(2.5, iconR * 0.1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cw * 0.5, iconY + aSize * 0.55);
  ctx.lineTo(cw * 0.5, iconY - aSize * 0.55);
  ctx.moveTo(cw * 0.5 - aSize * 0.55, iconY - aSize * 0.05);
  ctx.lineTo(cw * 0.5, iconY - aSize * 0.6);
  ctx.lineTo(cw * 0.5 + aSize * 0.55, iconY - aSize * 0.05);
  // Tray line
  ctx.moveTo(cw * 0.5 - aSize * 0.72, iconY + aSize * 0.78);
  ctx.lineTo(cw * 0.5 + aSize * 0.72, iconY + aSize * 0.78);
  ctx.stroke();
  ctx.restore();

  // Board title text
  const titleSize = Math.max(20, Math.min(44, Math.round(minEdge * 0.068)));
  const fontStack = '"Prompt", "Sarabun", "Noto Sans Thai", system-ui, sans-serif';
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = inkPrimary;
  ctx.font = `700 ${titleSize}px ${fontStack}`;

  const lines = wrapThaiText(ctx, label || 'อัปโหลดรูป PNG หลังใส', cw - pad * 3.2);
  const lineH = titleSize * 1.28;
  const startY = centerY + minEdge * 0.02 - ((lines.length - 1) * lineH) * 0.5;
  lines.forEach((line, idx) => {
    ctx.fillText(line, cw * 0.5, startY + idx * lineH);
  });

  // Dimensions pill badge (e.g. "400 × 240 cm")
  const dimText = `${safeW} × ${safeH} cm`;
  const dimFontSize = Math.max(18, Math.min(34, Math.round(minEdge * 0.055)));
  ctx.font = `600 ${dimFontSize}px ${fontStack}`;
  const pillW = Math.min(cw - pad * 3, ctx.measureText(dimText).width + dimFontSize * 1.8);
  const pillH = dimFontSize * 1.75;
  const pillY = startY + lines.length * lineH + minEdge * 0.03;

  drawRoundedRectPath(ctx, cw * 0.5 - pillW * 0.5, pillY - pillH * 0.5, pillW, pillH, pillH * 0.5);
  ctx.fillStyle = lightBg ? 'rgba(30, 27, 36, 0.1)' : 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.strokeStyle = frameStroke;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.fillStyle = inkPrimary;
  ctx.fillText(dimText, cw * 0.5, pillY + 1);

  // Subtle PNG hint footer
  const hintSize = Math.max(13, Math.min(20, Math.round(minEdge * 0.032)));
  ctx.font = `500 ${hintSize}px ${fontStack}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText('PNG พื้นหลังโปร่งใส • ไดคัท 3D อัตโนมัติ', cw * 0.5, ch - pad - hintSize * 1.2);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  textureCache.set(cacheKey, texture);
  return texture;
}

/**
 * Disposes all cached Three.js CanvasTextures and releases memory cleanly.
 */
export function disposeTextureCache() {
  for (const texture of textureCache.values()) {
    if (texture && typeof texture.dispose === 'function') {
      texture.dispose();
    }
  }
  textureCache.clear();
  banknoteCanvasCache.clear();
}
