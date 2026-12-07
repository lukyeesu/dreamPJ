import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  cmToM,
  degToRad,
  isTableShape,
  resolveTablePartDimensions,
} from '../../constants/studioCatalog.js';
import TablePrimitiveMesh from './TablePrimitiveMesh.jsx';
import { getCarpetTexture } from '../../engine/banknoteTextures.js';
import {
  computeBoxContinuousSlices,
  computeImageDrawRect,
} from '../../engine/podiumTextureUtils.js';

/**
 * Draws wrapped lines of centered text cleanly on a 2D canvas.
 */
function drawCenteredTextBlock(ctx, text, cx, cy, maxWidth, fontPx, lineHeight, fontWeight, color, withShadow) {
  const clean = String(text || '').trim();
  if (!clean) return 0;

  ctx.save();
  ctx.font = `${fontWeight} ${fontPx}px "IBM Plex Sans Thai", "Inter", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;

  if (withShadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = Math.max(6, fontPx * 0.22);
    ctx.shadowOffsetY = Math.max(2, fontPx * 0.06);
  }

  // Split by explicit newlines first, then soft-wrap long lines
  const paragraphs = clean.split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  const totalH = lines.length * lineHeight;
  const startY = cy - totalH / 2 + lineHeight / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, cx, startY + idx * lineHeight, maxWidth);
  });
  ctx.restore();
  return totalH;
}

/**
 * Draws main title & optional subtitle centered inside a target canvas region.
 */
function drawLabelOverlay(
  ctx,
  {
    regX,
    regY,
    regW,
    regH,
    hasImage,
    labelText,
    labelSubText,
    labelColor = '#2b1a14',
    labelSize = 1,
    labelPosition = 'auto',
    forceShadow = false,
  }
) {
  const hasMain = Boolean(String(labelText || '').trim());
  const hasSub = Boolean(String(labelSubText || '').trim());
  if (!hasMain && !hasSub) return;

  const effectiveLabelPos =
    labelPosition === 'auto' ? (hasImage ? 'bottom' : 'center') : labelPosition;
  const baseUnit = Math.min(regW, regH);
  const scaleMul = Math.max(0.55, Math.min(2.2, Number(labelSize) || 1));
  const mainPx = Math.max(24, Math.round(baseUnit * 0.115 * scaleMul));
  const subPx = Math.max(18, Math.round(mainPx * 0.62));
  const maxTextW = regW * 0.86;
  const cx = regX + regW * 0.5;

  let cy = regY + regH * 0.5;
  if (effectiveLabelPos === 'top') cy = regY + regH * 0.16;
  else if (effectiveLabelPos === 'bottom') cy = regY + regH * 0.83;

  const useShadow = Boolean(hasImage && (forceShadow || effectiveLabelPos === 'center'));

  if (hasMain && hasSub) {
    drawCenteredTextBlock(
      ctx,
      labelText,
      cx,
      cy - subPx * 0.65,
      maxTextW,
      mainPx,
      mainPx * 1.18,
      700,
      labelColor || '#2b1a14',
      useShadow
    );
    drawCenteredTextBlock(
      ctx,
      labelSubText,
      cx,
      cy + mainPx * 0.65,
      maxTextW,
      subPx,
      subPx * 1.24,
      500,
      labelColor || '#2b1a14',
      useShadow
    );
  } else if (hasMain) {
    drawCenteredTextBlock(
      ctx,
      labelText,
      cx,
      cy,
      maxTextW,
      mainPx,
      mainPx * 1.2,
      700,
      labelColor || '#2b1a14',
      useShadow
    );
  } else if (hasSub) {
    drawCenteredTextBlock(
      ctx,
      labelSubText,
      cx,
      cy,
      maxTextW,
      subPx,
      subPx * 1.25,
      600,
      labelColor || '#2b1a14',
      useShadow
    );
  }
}

/**
 * Draws an HTMLImageElement onto a 2D canvas using aspect-aware cover/contain/stretch rects.
 */
function drawImageWithFit(ctx, img, targetW, targetH, fit = 'cover') {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const rect = computeImageDrawRect(img.naturalWidth, img.naturalHeight, targetW, targetH, fit);
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, rect.dx, rect.dy, rect.dw, rect.dh);
}

/**
 * Computes proportional canvas dimensions for a rectangular face within [minEdge, maxEdge].
 */
function computeFaceCanvasSize(physW, physH, maxEdge = 1024, minEdge = 320) {
  const safeW = Math.max(0.05, Number(physW) || 0.6);
  const safeH = Math.max(0.05, Number(physH) || 0.6);
  if (safeW >= safeH) {
    const w = maxEdge;
    const h = Math.max(minEdge, Math.min(maxEdge, Math.round((maxEdge * safeH) / safeW)));
    return [w, h];
  }
  const h = maxEdge;
  const w = Math.max(minEdge, Math.min(maxEdge, Math.round((maxEdge * safeW) / safeH)));
  return [w, h];
}

/**
 * Loads a keyed map of image URLs into HTMLImageElement instances, caching unchanged URLs
 * and cancelling stale loads on change or unmount.
 */
function useLoadedImages(urlMap) {
  const prevEntriesRef = useRef(null);
  const versionRef = useRef(0);
  const cacheRef = useRef({});
  const [images, setImages] = useState({});

  const currentEntries = Object.entries(urlMap || {});
  const prev = prevEntriesRef.current;
  let changed = !prev || prev.length !== currentEntries.length;
  if (!changed) {
    for (let i = 0; i < currentEntries.length; i += 1) {
      if (prev[i][0] !== currentEntries[i][0] || prev[i][1] !== currentEntries[i][1]) {
        changed = true;
        break;
      }
    }
  }
  if (changed) {
    prevEntriesRef.current = currentEntries;
    versionRef.current += 1;
  }
  const mapVersion = versionRef.current;

  useEffect(() => {
    if (typeof Image === 'undefined') return undefined;
    let cancelled = false;
    const entries = prevEntriesRef.current || [];
    const nextCache = {};
    const nextImages = {};
    const pending = [];

    for (const [key, url] of entries) {
      if (!url) {
        nextImages[key] = null;
        continue;
      }
      const cached = cacheRef.current[key];
      if (cached && cached.url === url && cached.img) {
        nextCache[key] = cached;
        nextImages[key] = cached.img;
      } else {
        nextImages[key] = null;
        pending.push([key, url]);
      }
    }

    cacheRef.current = nextCache;
    setImages(nextImages);

    if (pending.length === 0) return undefined;

    pending.forEach(([key, url]) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        cacheRef.current = { ...cacheRef.current, [key]: { url, img } };
        setImages((prevState) => ({ ...prevState, [key]: img }));
      };
      img.onerror = () => {
        if (cancelled) return;
        setImages((prevState) => ({ ...prevState, [key]: null }));
      };
      img.src = url;
    });

    return () => {
      cancelled = true;
    };
  }, [mapVersion]);

  return images;
}

/**
 * Composites uploaded artist/pattern image + custom Thai/English text onto a crisp CanvasTexture
 * matching the exact physical proportions of a podium, cylinder, carpet, or arch.
 */
function usePrimitiveSurfaceTexture({
  enabled = true,
  shape,
  widthM,
  heightM,
  depthM,
  radiusM,
  color,
  trimColor,
  showGoldBorder,
  surfaceImageUrl,
  surfaceFit = 'front',
  sideOffsetDeg = 0,
  imageScale = 0.78,
  labelText = '',
  labelSubText = '',
  labelColor = '#2b1a14',
  labelSize = 1,
  labelPosition = 'auto',
}) {
  const hasImage = Boolean(surfaceImageUrl);
  const hasText = Boolean(String(labelText || '').trim() || String(labelSubText || '').trim());
  const isActive =
    enabled &&
    (hasImage || hasText) &&
    (shape === 'box' ||
      shape === 'cylinder' ||
      shape === 'carpet' ||
      shape === 'arch' ||
      shape === 'wall_curve');

  const [loadedImg, setLoadedImg] = useState(null);

  useEffect(() => {
    if (!enabled || !surfaceImageUrl) {
      setLoadedImg(null);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) setLoadedImg(img);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedImg(null);
    };
    img.src = surfaceImageUrl;
    return () => {
      cancelled = true;
    };
  }, [enabled, surfaceImageUrl]);

  const texture = useMemo(() => {
    if (!isActive || typeof document === 'undefined') return null;

    const isCylinder = shape === 'cylinder';
    const isCarpet = shape === 'carpet';

    const physW = isCylinder ? 2 * Math.PI * radiusM : widthM;
    const physH = isCarpet ? depthM : heightM;
    const aspect = Math.max(0.2, Math.min(8, physW / Math.max(0.05, physH)));

    const canvasW = isCylinder ? 2048 : isCarpet || shape === 'wall_curve' ? 1536 : 1024;
    const canvasH = Math.max(420, Math.min(1536, Math.round(canvasW / aspect)));

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // 1. Base solid material color
    ctx.fillStyle = color || '#f5ece0';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Optional carpet gold trim frame underneath artwork/text
    if (isCarpet && showGoldBorder) {
      const m = Math.round(Math.min(canvasW, canvasH) * 0.045);
      ctx.strokeStyle = trimColor || '#C99B68';
      ctx.lineWidth = Math.max(4, Math.round(canvasW * 0.0045));
      ctx.strokeRect(m, m, canvasW - m * 2, canvasH - m * 2);
    }

    // Active drawing region:
    // For cylinder in 'front' mode, Three.js CylinderGeometry places +Z front at u = 0.5!
    // Use the front-facing ~135° arc (37.5% of circumference) so portraits & text are undistorted!
    const useFrontRegion = isCylinder && surfaceFit !== 'wrap';
    const regW = useFrontRegion ? canvasW * 0.38 : canvasW;
    const regX = useFrontRegion ? (canvasW - regW) * 0.5 : 0;
    const regY = 0;
    const regH = canvasH;

    const effectiveLabelPos =
      labelPosition === 'auto' ? (hasImage ? 'bottom' : 'center') : labelPosition;

    // 2. Uploaded image (artist photo / PNG cutout / marble pattern)
    if (loadedImg && loadedImg.naturalWidth > 0 && loadedImg.naturalHeight > 0) {
      const imgW = loadedImg.naturalWidth;
      const imgH = loadedImg.naturalHeight;
      const imgAspect = imgW / imgH;

      if (surfaceFit === 'wrap') {
        const offsetPx = isCylinder
          ? Math.round(((((Number(sideOffsetDeg) || 0) % 360) + 360) % 360) / 360 * canvasW)
          : 0;

        if (isCylinder && offsetPx > 0 && offsetPx < canvasW) {
          // Render cover-fitted wrap onto helper canvas then tile across seam with zero gap
          const wrapCanvas = document.createElement('canvas');
          wrapCanvas.width = canvasW;
          wrapCanvas.height = canvasH;
          const wrapCtx = wrapCanvas.getContext('2d');
          if (wrapCtx) {
            drawImageWithFit(wrapCtx, loadedImg, canvasW, canvasH, 'cover');
            ctx.drawImage(wrapCanvas, offsetPx, 0);
            ctx.drawImage(wrapCanvas, offsetPx - canvasW, 0);
          }
          wrapCanvas.width = 0;
          wrapCanvas.height = 0;
        } else {
          // Full bleed cover wrap
          drawImageWithFit(ctx, loadedImg, canvasW, canvasH, 'cover');
        }
      } else {
        // Clean front-centered contain placement with room for optional text
        const scale = Math.max(0.35, Math.min(1, Number(imageScale) || 0.78));
        const availW = regW * (0.9 * scale);
        const verticalReserve = hasText && effectiveLabelPos !== 'center' ? 0.68 : 0.88;
        const availH = regH * (verticalReserve * scale);

        let drawW = availW;
        let drawH = drawW / imgAspect;
        if (drawH > availH) {
          drawH = availH;
          drawW = drawH * imgAspect;
        }

        const drawX = regX + (regW - drawW) / 2;
        let centerY = regY + regH * 0.5;
        if (hasText && effectiveLabelPos === 'bottom') {
          centerY = regY + regH * 0.41;
        } else if (hasText && effectiveLabelPos === 'top') {
          centerY = regY + regH * 0.59;
        }
        const drawY = centerY - drawH / 2;
        ctx.drawImage(loadedImg, drawX, drawY, drawW, drawH);
      }
    }

    // 3. Typography (Main title + optional subtitle)
    if (hasText) {
      drawLabelOverlay(ctx, {
        regX,
        regY,
        regW,
        regH,
        hasImage: Boolean(loadedImg),
        labelText,
        labelSubText,
        labelColor,
        labelSize,
        labelPosition,
        forceShadow: surfaceFit === 'wrap',
      });
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, [
    isActive,
    shape,
    widthM,
    heightM,
    depthM,
    radiusM,
    color,
    trimColor,
    showGoldBorder,
    loadedImg,
    surfaceFit,
    sideOffsetDeg,
    imageScale,
    hasImage,
    hasText,
    labelText,
    labelSubText,
    labelColor,
    labelSize,
    labelPosition,
  ]);

  useEffect(() => {
    return () => {
      if (texture) texture.dispose();
    };
  }, [texture]);

  return texture;
}

/**
 * Decorative hanging fairy-light cords + photo cards inside a hollow arch opening.
 */
function ArchFairyCards({ innerHalfW, baseH, straightH, innerArcR, trimColor }) {
  const rows = useMemo(() => {
    const openTop = straightH + innerArcR * 0.45;
    const usableH = Math.max(0.3, openTop - baseH - 0.16);
    const rowCount = usableH > 1.0 ? 4 : 3;

    return Array.from({ length: rowCount }, (_, rowIdx) => {
      const t = (rowIdx + 1) / (rowCount + 1);
      const y = baseH + 0.12 + usableH * t;
      // Compute width inside arch at height y
      let halfSpan = innerHalfW - 0.02;
      if (y > straightH && innerArcR > 0.05) {
        const dy = y - straightH;
        if (dy < innerArcR) {
          halfSpan = Math.max(0.08, Math.sqrt(innerArcR * innerArcR - dy * dy) - 0.02);
        }
      }
      const sag = Math.min(0.055, halfSpan * 0.14);
      const curvePts = [];
      const segs = 14;
      for (let i = 0; i <= segs; i += 1) {
        const u = i / segs;
        const x = -halfSpan + u * halfSpan * 2;
        const parabola = 4 * u * (1 - u);
        curvePts.push(new THREE.Vector3(x, y - sag * parabola, 0));
      }
      const curve = new THREE.CatmullRomCurve3(curvePts);
      const tubeGeo = new THREE.TubeGeometry(curve, 16, 0.0022, 6, false);

      // Cards & fairy bulbs distributed along cord
      const cardCount = Math.max(2, Math.min(5, Math.floor((halfSpan * 2) / 0.16)));
      const cards = Array.from({ length: cardCount }, (__, cIdx) => {
        const u = (cIdx + 0.5) / cardCount;
        const pt = curve.getPoint(u);
        return {
          x: pt.x,
          y: pt.y - 0.048,
          rotZ: ((cIdx % 2 === 0 ? 1 : -1) * 0.045) + ((rowIdx % 2) * 0.02),
        };
      });

      const bulbCount = Math.max(4, cardCount * 2 + 1);
      const bulbs = Array.from({ length: bulbCount }, (__, bIdx) => {
        const u = (bIdx + 0.5) / bulbCount;
        const pt = curve.getPoint(u);
        return [pt.x, pt.y - 0.006, 0.004];
      });

      return { tubeGeo, cards, bulbs };
    });
  }, [innerHalfW, baseH, straightH, innerArcR]);

  useEffect(() => {
    return () => {
      rows.forEach((r) => r.tubeGeo.dispose());
    };
  }, [rows]);

  return (
    <group position={[0, 0, 0]}>
      {rows.map((row, idx) => (
        <group key={idx}>
          {/* Gold hanging wire */}
          <mesh geometry={row.tubeGeo}>
            <meshStandardMaterial color={trimColor} metalness={0.8} roughness={0.28} />
          </mesh>
          {/* Hanging mini Polaroid / greeting cards */}
          {row.cards.map((card, cIdx) => (
            <group key={cIdx} position={[card.x, card.y, 0]} rotation={[0, 0, card.rotZ]}>
              <mesh castShadow>
                <boxGeometry args={[0.072, 0.09, 0.004]} />
                <meshStandardMaterial color="#fff9f2" roughness={0.65} metalness={0.02} />
              </mesh>
              <mesh position={[0, 0.006, 0.0026]}>
                <planeGeometry args={[0.056, 0.062]} />
                <meshStandardMaterial
                  color={cIdx % 2 === 0 ? '#7a2532' : '#c99b68'}
                  roughness={0.55}
                />
              </mesh>
            </group>
          ))}
          {/* Warm glowing fairy LED bulbs */}
          {row.bulbs.map((bPos, bIdx) => (
            <mesh key={bIdx} position={bPos} raycast={() => null}>
              <sphereGeometry args={[0.007, 8, 8]} />
              <meshStandardMaterial
                color="#fff3cc"
                emissive="#ffd68a"
                emissiveIntensity={1.9}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/**
 * Translucent organza ribbon & sculpted bow on top of an acrylic display box.
 */
function AcrylicBoxRibbonBow({ widthM, heightM, depthM, baseH, bowColor }) {
  const boxH = Math.max(0.05, heightM - baseH);
  const topY = baseH + boxH;
  const bandW = Math.min(0.042, Math.max(0.02, widthM * 0.07));
  const loopR = Math.min(0.075, Math.max(0.038, widthM * 0.14));

  return (
    <group>
      {/* Crossed ribbon straps wrapping sides & top */}
      {/* X-axis wrap */}
      <mesh position={[0, topY + 0.002, 0]}>
        <boxGeometry args={[widthM + 0.006, 0.003, bandW]} />
        <meshStandardMaterial
          color={bowColor}
          roughness={0.32}
          metalness={0.08}
          transparent
          opacity={0.78}
        />
      </mesh>
      <mesh position={[-widthM / 2 - 0.002, baseH + boxH / 2, 0]}>
        <boxGeometry args={[0.003, boxH, bandW]} />
        <meshStandardMaterial color={bowColor} roughness={0.32} transparent opacity={0.75} />
      </mesh>
      <mesh position={[widthM / 2 + 0.002, baseH + boxH / 2, 0]}>
        <boxGeometry args={[0.003, boxH, bandW]} />
        <meshStandardMaterial color={bowColor} roughness={0.32} transparent opacity={0.75} />
      </mesh>

      {/* Z-axis wrap */}
      <mesh position={[0, topY + 0.003, 0]}>
        <boxGeometry args={[bandW, 0.003, depthM + 0.006]} />
        <meshStandardMaterial
          color={bowColor}
          roughness={0.32}
          metalness={0.08}
          transparent
          opacity={0.78}
        />
      </mesh>
      <mesh position={[0, baseH + boxH / 2, -depthM / 2 - 0.002]}>
        <boxGeometry args={[bandW, boxH, 0.003]} />
        <meshStandardMaterial color={bowColor} roughness={0.32} transparent opacity={0.75} />
      </mesh>
      <mesh position={[0, baseH + boxH / 2, depthM / 2 + 0.002]}>
        <boxGeometry args={[bandW, boxH, 0.003]} />
        <meshStandardMaterial color={bowColor} roughness={0.32} transparent opacity={0.75} />
      </mesh>

      {/* Sculpted organza bow loops on top center */}
      <group position={[0, topY + 0.012, 0]}>
        {/* Center knot */}
        <mesh>
          <sphereGeometry args={[loopR * 0.28, 12, 12]} />
          <meshStandardMaterial color={bowColor} roughness={0.3} transparent opacity={0.88} />
        </mesh>
        {/* 4 layered organza loops */}
        {[
          { rotY: 0.35, tiltZ: 0.38, x: loopR * 0.72 },
          { rotY: -0.35, tiltZ: -0.38, x: -loopR * 0.72 },
          { rotY: Math.PI / 2 + 0.35, tiltZ: 0.35, x: loopR * 0.65 },
          { rotY: Math.PI / 2 - 0.35, tiltZ: -0.35, x: -loopR * 0.65 },
        ].map((loop, idx) => (
          <group key={idx} rotation={[0, loop.rotY, 0]}>
            <mesh
              position={[loop.x, loopR * 0.26, 0]}
              rotation={[0, 0, loop.tiltZ]}
              scale={[1.15, 0.62, 0.48]}
            >
              <torusGeometry args={[loopR * 0.58, loopR * 0.16, 10, 22]} />
              <meshStandardMaterial
                color={bowColor}
                roughness={0.28}
                metalness={0.05}
                transparent
                opacity={0.74}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}
        {/* Trailing ribbon tails */}
        <mesh position={[-loopR * 0.55, 0.002, loopR * 0.65]} rotation={[-0.12, 0.55, 0]}>
          <boxGeometry args={[bandW * 0.85, 0.003, loopR * 1.4]} />
          <meshStandardMaterial color={bowColor} roughness={0.32} transparent opacity={0.76} />
        </mesh>
        <mesh position={[loopR * 0.55, 0.002, loopR * 0.65]} rotation={[-0.12, -0.55, 0]}>
          <boxGeometry args={[bandW * 0.85, 0.003, loopR * 1.4]} />
          <meshStandardMaterial color={bowColor} roughness={0.32} transparent opacity={0.76} />
        </mesh>
      </group>
    </group>
  );
}

export default function PrimitiveMesh({ obj, isSelected, onSelect, registerGroupRef }) {
  const { props = {} } = obj;
  const pos = obj.positionCm || [0, 0, 0];
  const rot = obj.rotationDeg || [0, 0, 0];

  const shape = props.shape || 'box';
  const isTable = isTableShape(shape);
  const tableDims = isTable ? resolveTablePartDimensions(shape, props) : null;
  const widthM = Math.max(0.05, cmToM(props.widthCm || 60));
  const heightM = isTable
    ? Math.max(0.005, cmToM(tableDims.heightCm))
    : Math.max(0.005, cmToM(props.heightCm || 80));
  const depthM = Math.max(0.01, cmToM(props.depthCm || 60));
  const radiusM = isTable
    ? Math.max(0.04, cmToM(tableDims.diameterCm) * 0.5)
    : Math.max(0.04, cmToM(props.diameterCm || 50) * 0.5);
  const baseRadiusM = isTable ? cmToM(tableDims.baseDiameterCm) * 0.5 : radiusM;

  const color = props.color || '#f5ece0';
  const trimColor = props.trimColor || '#C99B68';
  const showGoldBorder = Boolean(props.showGoldBorder);
  const hollowArch = Boolean(props.hollowArch);
  const wallBothSides = Boolean(props.wallBothSides);
  const surfaceFit = props.surfaceFit || 'front';
  const sideOffsetDeg = Number(props.sideOffsetDeg) || 0;
  const topImageFit = props.topImageFit || 'cover';
  const faceImages = props.faceImages || {};
  const wrapStripImage = props.wrapStripImage || null;
  const wrapStartFace = props.wrapStartFace || 'front';
  const wrapFit = props.wrapFit || 'stretch';

  const labelText = props.labelText || '';
  const labelSubText = props.labelSubText || '';
  const labelColor = props.labelColor || '#2b1a14';
  const labelSize = props.labelSize ?? 1;
  const labelPosition = props.labelPosition || 'auto';
  const hasText = Boolean(String(labelText).trim() || String(labelSubText).trim());

  const hasAnyBoxFaceImage = Boolean(
    faceImages.top?.dataUrl ||
      faceImages.front?.dataUrl ||
      faceImages.right?.dataUrl ||
      faceImages.back?.dataUrl ||
      faceImages.left?.dataUrl
  );

  const boxTextureMode =
    props.boxTextureMode ||
    (wrapStripImage?.dataUrl
      ? 'continuous_wrap'
      : hasAnyBoxFaceImage
        ? 'per_face'
        : surfaceFit === 'wrap'
          ? 'repeat_all'
          : 'front');

  const useLegacySurfaceTex =
    !isTable && (shape !== 'box' || boxTextureMode === 'repeat_all' || boxTextureMode === 'front');

  // Custom surface sticker / wrap / text CanvasTexture for podiums, cylinders, carpets & arches
  const surfaceTexture = usePrimitiveSurfaceTexture({
    enabled: useLegacySurfaceTex,
    shape,
    widthM,
    heightM,
    depthM,
    radiusM,
    color,
    trimColor,
    showGoldBorder,
    surfaceImageUrl: props.surfaceImage?.dataUrl || null,
    surfaceFit,
    sideOffsetDeg,
    imageScale: props.imageScale ?? 0.78,
    labelText,
    labelSubText,
    labelColor,
    labelSize,
    labelPosition,
  });

  // Load multi-face & top images for cylinder and box podiums
  const loadedImages = useLoadedImages(
    shape === 'cylinder'
      ? {
          top: props.topImage?.dataUrl || null,
        }
      : shape === 'box'
        ? {
            top: faceImages.top?.dataUrl || null,
            front: boxTextureMode === 'per_face' ? faceImages.front?.dataUrl || null : null,
            right: boxTextureMode === 'per_face' ? faceImages.right?.dataUrl || null : null,
            back: boxTextureMode === 'per_face' ? faceImages.back?.dataUrl || null : null,
            left: boxTextureMode === 'per_face' ? faceImages.left?.dataUrl || null : null,
            wrapStrip: boxTextureMode === 'continuous_wrap' ? wrapStripImage?.dataUrl || null : null,
            legacySurface:
              boxTextureMode === 'per_face' || boxTextureMode === 'continuous_wrap'
                ? props.surfaceImage?.dataUrl || null
                : null,
          }
        : {}
  );

  // Cylinder Top Cap texture (1024x1024)
  const cylinderTopTexture = useMemo(() => {
    if (shape !== 'cylinder' || typeof document === 'undefined') return null;
    const topImg = loadedImages.top;
    if (!topImg || !topImg.naturalWidth || !topImg.naturalHeight) return null;

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = color || '#f5ece0';
    ctx.fillRect(0, 0, 1024, 1024);
    drawImageWithFit(ctx, topImg, 1024, 1024, topImageFit);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, [shape, loadedImages.top, color, topImageFit]);

  useEffect(() => {
    return () => {
      if (cylinderTopTexture) cylinderTopTexture.dispose();
    };
  }, [cylinderTopTexture]);

  // Multi-face & continuous wrap CanvasTextures for Box podiums
  const boxTextures = useMemo(() => {
    const empty = { top: null, front: null, right: null, back: null, left: null, owned: [] };
    if (shape !== 'box' || typeof document === 'undefined') return empty;

    const result = { top: null, front: null, right: null, back: null, left: null };
    const owned = [];

    const makeTexture = (canvas) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      owned.push(tex);
      return tex;
    };

    // Top face (W x D) is supported across ALL modes
    const topImg = loadedImages.top;
    if (topImg && topImg.naturalWidth > 0 && topImg.naturalHeight > 0) {
      const [tw, th] = computeFaceCanvasSize(widthM, depthM, 1024, 320);
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = color || '#f5ece0';
        ctx.fillRect(0, 0, tw, th);
        drawImageWithFit(ctx, topImg, tw, th, faceImages.top?.fit || 'cover');
        result.top = makeTexture(canvas);
      }
    }

    if (boxTextureMode === 'continuous_wrap') {
      const stripImg = loadedImages.wrapStrip || loadedImages.legacySurface;
      if (stripImg && stripImg.naturalWidth > 0 && stripImg.naturalHeight > 0) {
        const { perimeterM, slices } = computeBoxContinuousSlices(widthM, depthM, wrapStartFace);
        const stripW = 2048;
        const stripH = Math.max(360, Math.min(1280, Math.round((2048 * heightM) / perimeterM)));

        const stripCanvas = document.createElement('canvas');
        stripCanvas.width = stripW;
        stripCanvas.height = stripH;
        const stripCtx = stripCanvas.getContext('2d');
        if (stripCtx) {
          stripCtx.fillStyle = color || '#f5ece0';
          stripCtx.fillRect(0, 0, stripW, stripH);
          drawImageWithFit(stripCtx, stripImg, stripW, stripH, wrapFit === 'cover' ? 'cover' : 'stretch');

          for (const faceKey of ['front', 'right', 'back', 'left']) {
            const slice = slices[faceKey];
            const sx = slice.u0 * stripW;
            const sw = Math.max(1, (slice.u1 - slice.u0) * stripW);
            const faceW = Math.max(256, Math.round(sw));
            const faceH = stripH;

            const faceCanvas = document.createElement('canvas');
            faceCanvas.width = faceW;
            faceCanvas.height = faceH;
            const fCtx = faceCanvas.getContext('2d');
            if (fCtx) {
              fCtx.fillStyle = color || '#f5ece0';
              fCtx.fillRect(0, 0, faceW, faceH);
              fCtx.drawImage(stripCanvas, sx, 0, sw, stripH, 0, 0, faceW, faceH);
              if (faceKey === 'front' && hasText) {
                drawLabelOverlay(fCtx, {
                  regX: 0,
                  regY: 0,
                  regW: faceW,
                  regH: faceH,
                  hasImage: true,
                  labelText,
                  labelSubText,
                  labelColor,
                  labelSize,
                  labelPosition,
                  forceShadow: true,
                });
              }
              result[faceKey] = makeTexture(faceCanvas);
            }
          }
        }
        stripCanvas.width = 0;
        stripCanvas.height = 0;
      } else if (hasText) {
        const [fw, fh] = computeFaceCanvasSize(widthM, heightM, 1024, 320);
        const faceCanvas = document.createElement('canvas');
        faceCanvas.width = fw;
        faceCanvas.height = fh;
        const fCtx = faceCanvas.getContext('2d');
        if (fCtx) {
          fCtx.fillStyle = color || '#f5ece0';
          fCtx.fillRect(0, 0, fw, fh);
          drawLabelOverlay(fCtx, {
            regX: 0,
            regY: 0,
            regW: fw,
            regH: fh,
            hasImage: false,
            labelText,
            labelSubText,
            labelColor,
            labelSize,
            labelPosition,
            forceShadow: false,
          });
          result.front = makeTexture(faceCanvas);
        }
      }
    } else if (boxTextureMode === 'per_face') {
      for (const faceKey of ['front', 'right', 'back', 'left']) {
        const faceCfg = faceImages[faceKey];
        const img =
          loadedImages[faceKey] || (faceKey === 'front' ? loadedImages.legacySurface : null);
        const hasFaceImg = Boolean(img && img.naturalWidth > 0 && img.naturalHeight > 0);
        if (!hasFaceImg && !(faceKey === 'front' && hasText)) continue;

        const physW = faceKey === 'front' || faceKey === 'back' ? widthM : depthM;
        const [cw, ch] = computeFaceCanvasSize(physW, heightM, 1024, 320);
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = color || '#f5ece0';
        ctx.fillRect(0, 0, cw, ch);
        if (hasFaceImg) {
          drawImageWithFit(ctx, img, cw, ch, faceCfg?.fit || 'cover');
        }
        if (faceKey === 'front' && hasText) {
          drawLabelOverlay(ctx, {
            regX: 0,
            regY: 0,
            regW: cw,
            regH: ch,
            hasImage: hasFaceImg,
            labelText,
            labelSubText,
            labelColor,
            labelSize,
            labelPosition,
            forceShadow: hasFaceImg,
          });
        }
        result[faceKey] = makeTexture(canvas);
      }
    } else if (surfaceTexture) {
      if (boxTextureMode === 'repeat_all') {
        result.front = surfaceTexture;
        result.right = surfaceTexture;
        result.back = surfaceTexture;
        result.left = surfaceTexture;
      } else {
        result.front = surfaceTexture;
      }
    }

    return { ...result, owned };
  }, [
    shape,
    boxTextureMode,
    widthM,
    heightM,
    depthM,
    color,
    loadedImages.top,
    loadedImages.front,
    loadedImages.right,
    loadedImages.back,
    loadedImages.left,
    loadedImages.wrapStrip,
    loadedImages.legacySurface,
    faceImages.top?.fit,
    faceImages.front?.fit,
    faceImages.right?.fit,
    faceImages.back?.fit,
    faceImages.left?.fit,
    wrapStartFace,
    wrapFit,
    hasText,
    labelText,
    labelSubText,
    labelColor,
    labelSize,
    labelPosition,
    surfaceTexture,
  ]);

  useEffect(() => {
    return () => {
      boxTextures.owned.forEach((tex) => tex.dispose());
    };
  }, [boxTextures]);

  // Materials for Box podium [+X right, -X left, +Y top, -Y bottom, +Z front, -Z back]
  const boxMaterials = useMemo(() => {
    if (shape !== 'box') return null;
    const { top, front, right, back, left } = boxTextures;
    if (!top && !front && !right && !back && !left) return null;

    const plain = new THREE.MeshStandardMaterial({ color, roughness: 0.56, metalness: 0.06 });
    const unique = [plain];
    const matByTex = new Map();

    const getMat = (tex) => {
      if (!tex) return plain;
      if (matByTex.has(tex)) return matByTex.get(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        color: '#ffffff',
        roughness: 0.48,
        metalness: 0.05,
      });
      matByTex.set(tex, mat);
      unique.push(mat);
      return mat;
    };

    const list = [
      getMat(right), // 0: +X right
      getMat(left),  // 1: -X left
      getMat(top),   // 2: +Y top
      plain,         // 3: -Y bottom
      getMat(front), // 4: +Z front
      getMat(back),  // 5: -Z back
    ];
    return { list, unique };
  }, [shape, boxTextures, color]);

  useEffect(() => {
    return () => {
      if (boxMaterials) boxMaterials.unique.forEach((m) => m.dispose());
    };
  }, [boxMaterials]);

  // Materials for Cylinder plinth [side, topCap, bottomCap]
  const cylinderMaterials = useMemo(() => {
    if (shape !== 'cylinder' || (!surfaceTexture && !cylinderTopTexture)) return null;
    const plain = new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.05 });
    const unique = [plain];

    let side = plain;
    if (surfaceTexture) {
      side = new THREE.MeshStandardMaterial({
        map: surfaceTexture,
        color: '#ffffff',
        roughness: 0.5,
        metalness: 0.05,
      });
      unique.push(side);
    }

    let topCap = plain;
    if (cylinderTopTexture) {
      topCap = new THREE.MeshStandardMaterial({
        map: cylinderTopTexture,
        color: '#ffffff',
        roughness: 0.48,
        metalness: 0.05,
      });
      unique.push(topCap);
    }

    return { list: [side, topCap, plain], unique };
  }, [shape, surfaceTexture, cylinderTopTexture, color]);

  useEffect(() => {
    return () => {
      if (cylinderMaterials) cylinderMaterials.unique.forEach((m) => m.dispose());
    };
  }, [cylinderMaterials]);

  // Carpet procedural texture (falls back to surfaceTexture when custom artwork/text is applied)
  const carpetTexture = useMemo(() => {
    if (shape !== 'carpet' || surfaceTexture) return null;
    return getCarpetTexture(color, trimColor, showGoldBorder);
  }, [shape, surfaceTexture, color, trimColor, showGoldBorder]);

  // Arch geometry (solid or hollow cutout) + optional gold decorative front frame lines
  const archData = useMemo(() => {
    if (shape !== 'arch') return null;

    const halfW = widthM / 2;
    const arcR = Math.min(halfW, heightM * 0.48);
    const straightH = Math.max(0.05, heightM - arcR);

    const outerShape = new THREE.Shape();
    outerShape.moveTo(-halfW, 0);
    outerShape.lineTo(halfW, 0);
    outerShape.lineTo(halfW, straightH);
    outerShape.absarc(0, straightH, arcR, 0, Math.PI, false);
    outerShape.lineTo(-halfW, 0);

    const frameW = Math.min(widthM * 0.14, 0.15);
    const baseH = Math.min(0.14, heightM * 0.075);
    const innerHalfW = Math.max(0.06, halfW - frameW);
    const innerArcR = Math.max(0.06, arcR - frameW);

    if (hollowArch && innerHalfW > 0.08 && innerArcR > 0.08) {
      const hole = new THREE.Path();
      hole.moveTo(-innerHalfW, baseH);
      hole.lineTo(-innerHalfW, straightH);
      hole.absarc(0, straightH, innerArcR, Math.PI, 0, true);
      hole.lineTo(innerHalfW, baseH);
      hole.closePath();
      outerShape.holes.push(hole);
    }

    const bodyGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: depthM,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 2,
      curveSegments: 36,
    });
    bodyGeo.translate(0, 0, -depthM / 2);
    // Normalize planar UVs [0..1] across arch front so custom image/text maps cleanly!
    const archPos = bodyGeo.attributes.position;
    const archUv = bodyGeo.attributes.uv;
    if (archPos && archUv) {
      for (let i = 0; i < archPos.count; i += 1) {
        const u = Math.max(0, Math.min(1, archPos.getX(i) / widthM + 0.5));
        const v = Math.max(0, Math.min(1, archPos.getY(i) / heightM));
        archUv.setXY(i, u, v);
      }
      archUv.needsUpdate = true;
    }
    bodyGeo.computeVertexNormals();

    // Decorative gold front outline strips
    let goldTrimGeo = null;
    if (showGoldBorder || hollowArch) {
      const lineW = 0.012;
      const trimShape = new THREE.Shape();
      const tOutHalf = halfW - 0.022;
      const tOutR = Math.max(0.04, arcR - 0.022);
      trimShape.moveTo(-tOutHalf, 0.022);
      trimShape.lineTo(tOutHalf, 0.022);
      trimShape.lineTo(tOutHalf, straightH);
      trimShape.absarc(0, straightH, tOutR, 0, Math.PI, false);
      trimShape.lineTo(-tOutHalf, 0.022);

      const tInHalf = Math.max(0.03, tOutHalf - lineW);
      const tInR = Math.max(0.03, tOutR - lineW);
      const trimHole = new THREE.Path();
      trimHole.moveTo(-tInHalf, 0.022 + lineW);
      trimHole.lineTo(-tInHalf, straightH);
      trimHole.absarc(0, straightH, tInR, Math.PI, 0, true);
      trimHole.lineTo(tInHalf, 0.022 + lineW);
      trimHole.closePath();
      trimShape.holes.push(trimHole);

      goldTrimGeo = new THREE.ExtrudeGeometry(trimShape, {
        depth: 0.006,
        bevelEnabled: false,
        curveSegments: 32,
      });
      goldTrimGeo.translate(0, 0, depthM / 2 + 0.002);
    }

    return {
      bodyGeo,
      goldTrimGeo,
      innerHalfW,
      baseH,
      straightH,
      innerArcR,
    };
  }, [shape, widthM, heightM, depthM, hollowArch, showGoldBorder]);

  useEffect(() => {
    return () => {
      if (archData?.bodyGeo) archData.bodyGeo.dispose();
      if (archData?.goldTrimGeo) archData.goldTrimGeo.dispose();
    };
  }, [archData]);

  // Curved backdrop wall body + precision arc-UV front/back print surfaces
  const curvedWallData = useMemo(() => {
    if (shape !== 'wall_curve') return null;

    const arcSpan = Math.PI * 0.28; // ~50° soft concave studio wall
    const outerR = Math.max(0.5, widthM / arcSpan);
    const innerR = Math.max(0.2, outerR - depthM);
    const segs = 36;
    const sag = outerR * (1 - Math.cos(arcSpan / 2));

    const wallShape = new THREE.Shape();
    for (let i = 0; i <= segs; i += 1) {
      const a = -arcSpan / 2 + (arcSpan * i) / segs;
      const x = innerR * Math.sin(a);
      const y = -(outerR - innerR * Math.cos(a)) + sag * 0.5;
      if (i === 0) wallShape.moveTo(x, y);
      else wallShape.lineTo(x, y);
    }
    for (let i = segs; i >= 0; i -= 1) {
      const a = -arcSpan / 2 + (arcSpan * i) / segs;
      const x = outerR * Math.sin(a);
      const y = -(outerR - outerR * Math.cos(a)) + sag * 0.5;
      wallShape.lineTo(x, y);
    }
    wallShape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(wallShape, {
      depth: heightM,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    // Rotate so extrusion depth goes upward along +Y and wings wrap forward toward +Z
    bodyGeo.rotateX(-Math.PI / 2);
    bodyGeo.computeVertexNormals();

    const buildCurvedSurfaceGeo = (radius, isBackFace) => {
      const yMin = 0.004;
      const yMax = Math.max(yMin + 0.01, heightM - 0.004);
      const positions = [];
      const uvs = [];
      const indices = [];

      for (let i = 0; i <= segs; i += 1) {
        const u = i / segs;
        const a = -arcSpan / 2 + arcSpan * u;
        const x = radius * Math.sin(a);
        const z = (outerR - radius * Math.cos(a)) - sag * 0.5;
        const texU = isBackFace ? 1 - u : u;

        // Bottom vertex (2*i), Top vertex (2*i + 1)
        positions.push(x, yMin, z, x, yMax, z);
        uvs.push(texU, 0, texU, 1);
      }

      for (let i = 0; i < segs; i += 1) {
        const b0 = i * 2;
        const t0 = b0 + 1;
        const b1 = b0 + 2;
        const t1 = b0 + 3;
        if (isBackFace) {
          indices.push(b1, b0, t0, b1, t0, t1);
        } else {
          indices.push(b0, b1, t1, b0, t1, t0);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const frontFaceGeo = buildCurvedSurfaceGeo(Math.max(0.18, innerR - 0.006), false);
    const backFaceGeo = buildCurvedSurfaceGeo(outerR + 0.006, true);

    return { bodyGeo, frontFaceGeo, backFaceGeo };
  }, [shape, widthM, heightM, depthM]);

  useEffect(() => {
    return () => {
      if (curvedWallData?.bodyGeo) curvedWallData.bodyGeo.dispose();
      if (curvedWallData?.frontFaceGeo) curvedWallData.frontFaceGeo.dispose();
      if (curvedWallData?.backFaceGeo) curvedWallData.backFaceGeo.dispose();
    };
  }, [curvedWallData]);

  // Acrylic box clear edges wireframe geometry
  const acrylicEdgesGeo = useMemo(() => {
    if (shape !== 'acrylic_box') return null;
    const baseH = 0.025;
    const boxH = Math.max(0.05, heightM - baseH);
    const boxGeo = new THREE.BoxGeometry(widthM, boxH, depthM);
    const edges = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();
    return edges;
  }, [shape, widthM, heightM, depthM]);

  useEffect(() => {
    return () => {
      if (acrylicEdgesGeo) acrylicEdgesGeo.dispose();
    };
  }, [acrylicEdgesGeo]);

  const selectionRadius = isTable
    ? Math.max(radiusM, baseRadiusM) + 0.04
    : shape === 'cylinder'
      ? radiusM + 0.04
      : Math.max(0.24, Math.hypot(widthM, depthM) * 0.52);

  return (
    <group
      ref={(node) => registerGroupRef?.(obj.id, node)}
      name={obj.id}
      position={[cmToM(pos[0]), cmToM(pos[1]), cmToM(pos[2])]}
      rotation={[degToRad(rot[0]), degToRad(rot[1]), degToRad(rot[2])]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(obj.id);
      }}
    >
      {shape === 'carpet' && (
        <mesh position={[0, heightM / 2, 0]} receiveShadow>
          <boxGeometry args={[widthM, heightM, depthM]} />
          <meshStandardMaterial
            map={surfaceTexture || carpetTexture || undefined}
            color={surfaceTexture || carpetTexture ? '#ffffff' : color}
            roughness={0.92}
            metalness={0.04}
          />
        </mesh>
      )}

      {shape === 'box' && (
        <group>
          {boxMaterials ? (
            <mesh position={[0, heightM / 2, 0]} material={boxMaterials.list} castShadow receiveShadow>
              <boxGeometry args={[widthM, heightM, depthM]} />
            </mesh>
          ) : (
            <mesh position={[0, heightM / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[widthM, heightM, depthM]} />
              <meshStandardMaterial color={color} roughness={0.56} metalness={0.06} />
            </mesh>
          )}
          {showGoldBorder && (
            <>
              <mesh position={[0, heightM - 0.012, 0]}>
                <boxGeometry args={[widthM + 0.008, 0.018, depthM + 0.008]} />
                <meshStandardMaterial color={trimColor} metalness={0.78} roughness={0.26} />
              </mesh>
              <mesh position={[0, 0.012, 0]}>
                <boxGeometry args={[widthM + 0.008, 0.018, depthM + 0.008]} />
                <meshStandardMaterial color={trimColor} metalness={0.78} roughness={0.26} />
              </mesh>
            </>
          )}
        </group>
      )}

      {shape === 'cylinder' && (
        <group>
          {cylinderMaterials ? (
            <mesh
              position={[0, heightM / 2, 0]}
              material={cylinderMaterials.list}
              castShadow
              receiveShadow
            >
              <cylinderGeometry args={[radiusM, radiusM, heightM, 48]} />
            </mesh>
          ) : (
            <mesh position={[0, heightM / 2, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[radiusM, radiusM, heightM, 48]} />
              <meshStandardMaterial color={color} roughness={0.58} metalness={0.05} />
            </mesh>
          )}
          {showGoldBorder && (
            <>
              <mesh position={[0, heightM - 0.014, 0]}>
                <cylinderGeometry args={[radiusM + 0.004, radiusM + 0.004, 0.018, 48]} />
                <meshStandardMaterial color={trimColor} metalness={0.78} roughness={0.26} />
              </mesh>
              <mesh position={[0, 0.014, 0]}>
                <cylinderGeometry args={[radiusM + 0.004, radiusM + 0.004, 0.018, 48]} />
                <meshStandardMaterial color={trimColor} metalness={0.78} roughness={0.26} />
              </mesh>
            </>
          )}
        </group>
      )}

      {shape === 'arch' && archData && (
        <group>
          <mesh geometry={archData.bodyGeo} castShadow receiveShadow>
            <meshStandardMaterial
              map={surfaceTexture || undefined}
              color={surfaceTexture ? '#ffffff' : color}
              roughness={0.62}
              metalness={0.05}
            />
          </mesh>
          {archData.goldTrimGeo && (
            <mesh geometry={archData.goldTrimGeo}>
              <meshStandardMaterial color={trimColor} metalness={0.82} roughness={0.24} />
            </mesh>
          )}
          {hollowArch && (
            <ArchFairyCards
              innerHalfW={archData.innerHalfW}
              baseH={archData.baseH}
              straightH={archData.straightH}
              innerArcR={archData.innerArcR}
              trimColor={trimColor}
            />
          )}
        </group>
      )}

      {shape === 'wall_curve' && curvedWallData && (
        <group>
          <mesh geometry={curvedWallData.bodyGeo} castShadow receiveShadow>
            <meshStandardMaterial color={color} roughness={0.68} metalness={0.04} />
          </mesh>
          {surfaceTexture && (
            <mesh geometry={curvedWallData.frontFaceGeo} receiveShadow>
              <meshStandardMaterial
                map={surfaceTexture}
                color="#ffffff"
                roughness={0.52}
                metalness={0.04}
                side={THREE.FrontSide}
              />
            </mesh>
          )}
          {surfaceTexture && wallBothSides && (
            <mesh geometry={curvedWallData.backFaceGeo} receiveShadow>
              <meshStandardMaterial
                map={surfaceTexture}
                color="#ffffff"
                roughness={0.52}
                metalness={0.04}
                side={THREE.FrontSide}
              />
            </mesh>
          )}
        </group>
      )}

      {shape === 'acrylic_box' && (() => {
        const baseH = 0.025;
        const boxH = Math.max(0.05, heightM - baseH);
        const baseColor = props.baseColor || '#ffffff';
        const bowColor = props.bowColor || '#f3d1f4';
        return (
          <group>
            {/* White base tray */}
            <mesh position={[0, baseH / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[widthM + 0.014, baseH, depthM + 0.014]} />
              <meshStandardMaterial color={baseColor} roughness={0.26} metalness={0.04} />
            </mesh>
            {/* Clear acrylic physical display cube */}
            <mesh position={[0, baseH + boxH / 2, 0]}>
              <boxGeometry args={[widthM, boxH, depthM]} />
              <meshPhysicalMaterial
                color="#ffffff"
                transmission={0.55}
                opacity={0.32}
                transparent
                roughness={0.08}
                ior={1.48}
                thickness={0.02}
                clearcoat={1}
                clearcoatRoughness={0.06}
                depthWrite={false}
              />
            </mesh>
            {/* Crisp specular acrylic corner edges */}
            {acrylicEdgesGeo && (
              <lineSegments
                geometry={acrylicEdgesGeo}
                position={[0, baseH + boxH / 2, 0]}
                raycast={() => null}
              >
                <lineBasicMaterial color="#f8fafc" transparent opacity={0.48} />
              </lineSegments>
            )}
            {/* Delicate organza ribbon & bow on top */}
            <AcrylicBoxRibbonBow
              widthM={widthM}
              heightM={heightM}
              depthM={depthM}
              baseH={baseH}
              bowColor={bowColor}
            />
          </group>
        );
      })()}

      {isTable && tableDims && (
        <TablePrimitiveMesh
          shape={shape}
          radiusM={radiusM}
          heightM={heightM}
          partOptions={{
            topThicknessM: cmToM(tableDims.topThicknessCm),
            legHeightM: cmToM(tableDims.legHeightCm),
            stemRadiusM: cmToM(tableDims.stemThicknessCm) * 0.5,
            baseRadiusM,
            baseHeightM: cmToM(tableDims.baseHeightCm),
          }}
          color={color}
          surfaceFinish={props.surfaceFinish || 'glossy'}
          separatePartMaterials={Boolean(props.separatePartMaterials)}
          topFinish={props.topFinish}
          topColor={props.topColor}
          legFinish={props.legFinish}
          legColor={props.legColor}
          baseFinish={props.baseFinish}
          baseColor={props.baseColor}
          showGoldBorder={showGoldBorder}
          trimColor={trimColor}
        />
      )}

      {/* Selection highlight on floor */}
      {isSelected && shape !== 'carpet' && (
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[selectionRadius, selectionRadius + 0.018, 40]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.82} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
