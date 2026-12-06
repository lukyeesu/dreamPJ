import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

const SUPPORTED_VENUES = new Set(['hotel_ballroom', 'mall_atrium', 'minimal_gallery']);
const NOOP_RAYCAST = () => null;
const VENUE_FLOOR_TEXTURE_CACHE = new Map();
const VENUE_GLOW_TEXTURE_CACHE = new Map();

function getSconceWashTexture() {
  if (typeof document === 'undefined') return null;
  const cached = VENUE_GLOW_TEXTURE_CACHE.get('sconce_wash');
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  // Soft warm central glow around the sconce fixture
  const centerGrad = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.42);
  centerGrad.addColorStop(0, 'rgba(255, 224, 168, 0.95)');
  centerGrad.addColorStop(0.35, 'rgba(255, 198, 120, 0.42)');
  centerGrad.addColorStop(1, 'rgba(255, 180, 90, 0)');
  ctx.fillStyle = centerGrad;
  ctx.fillRect(0, 0, size, size);

  // Upward warm cone wash onto wall & pilaster
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(size * 0.44, size * 0.49);
  ctx.lineTo(size * 0.14, 0);
  ctx.lineTo(size * 0.86, 0);
  ctx.lineTo(size * 0.56, size * 0.49);
  ctx.closePath();
  const upGrad = ctx.createLinearGradient(0, size * 0.5, 0, 0);
  upGrad.addColorStop(0, 'rgba(255, 212, 148, 0.65)');
  upGrad.addColorStop(0.45, 'rgba(255, 192, 114, 0.28)');
  upGrad.addColorStop(1, 'rgba(255, 178, 92, 0)');
  ctx.fillStyle = upGrad;
  ctx.fill();
  ctx.restore();

  // Downward warm cone wash onto wainscoting
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(size * 0.44, size * 0.51);
  ctx.lineTo(size * 0.18, size);
  ctx.lineTo(size * 0.82, size);
  ctx.lineTo(size * 0.56, size * 0.51);
  ctx.closePath();
  const downGrad = ctx.createLinearGradient(0, size * 0.5, 0, size);
  downGrad.addColorStop(0, 'rgba(255, 212, 148, 0.55)');
  downGrad.addColorStop(0.5, 'rgba(255, 190, 110, 0.22)');
  downGrad.addColorStop(1, 'rgba(255, 178, 92, 0)');
  ctx.fillStyle = downGrad;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  VENUE_GLOW_TEXTURE_CACHE.set('sconce_wash', tex);
  return tex;
}

function getRadialHaloTexture(tintRgb = '255, 214, 152') {
  if (typeof document === 'undefined') return null;
  const key = `radial_${tintRgb}`;
  const cached = VENUE_GLOW_TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.5);
  grad.addColorStop(0, `rgba(${tintRgb}, 0.9)`);
  grad.addColorStop(0.35, `rgba(${tintRgb}, 0.42)`);
  grad.addColorStop(0.7, `rgba(${tintRgb}, 0.12)`);
  grad.addColorStop(1, `rgba(${tintRgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  VENUE_GLOW_TEXTURE_CACHE.set(key, tex);
  return tex;
}

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawBallroomCarpet(ctx, size, isDark) {
  ctx.fillStyle = isDark ? '#261f2e' : '#dcd4c8';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven pile micro-texture
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.022)' : 'rgba(60, 48, 36, 0.025)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.06)';
  for (let x = 0; x < size; x += 6) {
    ctx.fillRect(x, 0, 1, size);
  }

  // Seamless 4x4 diamond/damask trellis (128px cell)
  const cell = size / 4;
  const motifColor = isDark ? '#382d42' : '#cdc3b4';
  const accentColor = isDark ? 'rgba(201, 155, 104, 0.22)' : 'rgba(168, 132, 84, 0.24)';
  const subtleGold = isDark ? 'rgba(220, 178, 122, 0.34)' : 'rgba(176, 138, 86, 0.28)';

  ctx.strokeStyle = motifColor;
  ctx.lineWidth = 3;
  for (let row = -1; row <= 4; row += 1) {
    for (let col = -1; col <= 4; col += 1) {
      const cx = (col + 0.5) * cell;
      const cy = (row + 0.5) * cell;
      const half = cell * 0.5;

      // Outer diamond lattice
      ctx.beginPath();
      ctx.moveTo(cx, cy - half);
      ctx.lineTo(cx + half, cy);
      ctx.lineTo(cx, cy + half);
      ctx.lineTo(cx - half, cy);
      ctx.closePath();
      ctx.stroke();

      // Inner damask diamond & medallion
      ctx.save();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      const inner = cell * 0.24;
      ctx.beginPath();
      ctx.moveTo(cx, cy - inner);
      ctx.lineTo(cx + inner, cy);
      ctx.lineTo(cx, cy + inner);
      ctx.lineTo(cx - inner, cy);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = motifColor;
      ctx.beginPath();
      ctx.arc(cx, cy, cell * 0.09, 0, Math.PI * 2);
      ctx.fill();

      // Faint champagne-gold flecks at centers & nodes
      ctx.fillStyle = subtleGold;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - half, cy, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawMallTerrazzo(ctx, size, isDark) {
  const base = isDark ? '#202028' : '#ded9d0';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Subtle stone slab tone variation (2x2 large-format slabs = 1m x 1m at 9x9 repeat)
  const tile = size / 2;
  const slabTints = isDark
    ? ['rgba(255,255,255,0.015)', 'rgba(0,0,0,0.04)', 'rgba(0,0,0,0.025)', 'rgba(255,255,255,0.01)']
    : ['rgba(255,255,255,0.09)', 'rgba(130,118,104,0.045)', 'rgba(130,118,104,0.03)', 'rgba(255,255,255,0.06)'];
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 2; c += 1) {
      ctx.fillStyle = slabTints[r * 2 + c];
      ctx.fillRect(c * tile, r * tile, tile, tile);
    }
  }

  // Deterministic terrazzo mineral chips & speckles
  const rand = createSeededRandom(isDark ? 9102 : 9103);
  const chipPalette = isDark
    ? ['rgba(175,182,198,0.16)', 'rgba(218,200,174,0.13)', 'rgba(110,118,136,0.2)', 'rgba(255,255,255,0.09)']
    : ['rgba(128,122,114,0.2)', 'rgba(176,158,136,0.22)', 'rgba(255,255,255,0.42)', 'rgba(92,98,110,0.14)'];

  for (let i = 0; i < 650; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1.5 + rand() * 5.2;
    const h = 1.2 + rand() * 3.8;
    const angle = rand() * Math.PI;
    ctx.fillStyle = chipPalette[i % chipPalette.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }

  // Crisp tile grout joints & subtle edge sheen
  ctx.strokeStyle = isDark ? 'rgba(9, 10, 14, 0.72)' : 'rgba(148, 140, 128, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(1, 0);
  ctx.lineTo(1, size);
  ctx.moveTo(tile, 0);
  ctx.lineTo(tile, size);
  ctx.moveTo(0, 1);
  ctx.lineTo(size, 1);
  ctx.moveTo(0, tile);
  ctx.lineTo(size, tile);
  ctx.stroke();

  ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(3, 0);
  ctx.lineTo(3, size);
  ctx.moveTo(tile + 2, 0);
  ctx.lineTo(tile + 2, size);
  ctx.moveTo(0, 3);
  ctx.lineTo(size, 3);
  ctx.moveTo(0, tile + 2);
  ctx.lineTo(size, tile + 2);
  ctx.stroke();
}

function drawGalleryMicrocement(ctx, size, isDark) {
  ctx.fillStyle = isDark ? '#1c1922' : '#e6e3dd';
  ctx.fillRect(0, 0, size, size);

  // Seamless troweled micro-cement clouds
  const rand = createSeededRandom(isDark ? 4401 : 4402);
  for (let i = 0; i < 42; i += 1) {
    const cx = rand() * size;
    const cy = rand() * size;
    const radius = 50 + rand() * 95;
    const bright = rand() > 0.5;
    const alpha = isDark ? 0.025 + rand() * 0.02 : 0.03 + rand() * 0.025;
    const rgba = bright
      ? `rgba(255, 255, 255, ${alpha.toFixed(3)})`
      : `rgba(24, 20, 30, ${alpha.toFixed(3)})`;

    // Wrap across tile edges so texture repeats without visible seams
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + radius < 0 || px - radius > size || py + radius < 0 || py - radius > size) {
          continue;
        }
        const grad = ctx.createRadialGradient(px, py, 2, px, py, radius);
        grad.addColorStop(0, rgba);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Fine matte stone grain
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.025)' : 'rgba(90, 82, 74, 0.04)';
  for (let i = 0; i < 480; i += 1) {
    ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  // Subtle architectural expansion hairline along tile boundary
  ctx.strokeStyle = isDark ? 'rgba(0, 0, 0, 0.22)' : 'rgba(150, 144, 136, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0.75, 0);
  ctx.lineTo(0.75, size);
  ctx.moveTo(0, 0.75);
  ctx.lineTo(size, 0.75);
  ctx.stroke();
}

function getVenueFloorTexture(venueScene, isDark) {
  if (typeof document === 'undefined' || !SUPPORTED_VENUES.has(venueScene)) {
    return null;
  }
  const cacheKey = `${venueScene}_${isDark ? 'dark' : 'light'}`;
  const cached = VENUE_FLOOR_TEXTURE_CACHE.get(cacheKey);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (venueScene === 'hotel_ballroom') {
    drawBallroomCarpet(ctx, size, isDark);
  } else if (venueScene === 'mall_atrium') {
    drawMallTerrazzo(ctx, size, isDark);
  } else if (venueScene === 'minimal_gallery') {
    drawGalleryMicrocement(ctx, size, isDark);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  VENUE_FLOOR_TEXTURE_CACHE.set(cacheKey, tex);
  return tex;
}

function InstancedPrimitives({ items, children }) {
  const meshRef = useRef(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      dummy.position.set(item.pos[0], item.pos[1], item.pos[2]);
      if (item.rot) {
        dummy.rotation.set(item.rot[0], item.rot[1], item.rot[2]);
      } else {
        dummy.rotation.set(0, 0, 0);
      }
      if (item.scale) {
        dummy.scale.set(item.scale[0], item.scale[1], item.scale[2]);
      } else {
        dummy.scale.set(1, 1, 1);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [items]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, items.length]}
      castShadow={false}
      receiveShadow={false}
      frustumCulled={false}
      raycast={NOOP_RAYCAST}
    >
      {children}
    </instancedMesh>
  );
}

/**
 * Inward-facing 18m x 18m x 6.2m outer room shell (X in [-9, +9], Z in [-4.2, +13.8], Y in [0, 6.2]).
 * FrontSide-only orientation automatically backface-culls outer faces when zooming far out or using Top View.
 */
function VenueOuterShell({ wallColor, ceilingColor, wallRoughness = 0.86 }) {
  return (
    <>
      {/* Back wall (normal +Z) */}
      <mesh position={[0, 3.1, -4.2]} rotation={[0, 0, 0]} castShadow={false} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[18, 6.2]} />
        <meshStandardMaterial color={wallColor} roughness={wallRoughness} metalness={0.04} side={THREE.FrontSide} />
      </mesh>
      {/* Front wall (normal -Z) */}
      <mesh position={[0, 3.1, 13.8]} rotation={[0, Math.PI, 0]} castShadow={false} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[18, 6.2]} />
        <meshStandardMaterial color={wallColor} roughness={wallRoughness} metalness={0.04} side={THREE.FrontSide} />
      </mesh>
      {/* Left wall (normal +X) */}
      <mesh position={[-9, 3.1, 4.8]} rotation={[0, Math.PI / 2, 0]} castShadow={false} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[18, 6.2]} />
        <meshStandardMaterial color={wallColor} roughness={wallRoughness} metalness={0.04} side={THREE.FrontSide} />
      </mesh>
      {/* Right wall (normal -X) */}
      <mesh position={[9, 3.1, 4.8]} rotation={[0, -Math.PI / 2, 0]} castShadow={false} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[18, 6.2]} />
        <meshStandardMaterial color={wallColor} roughness={wallRoughness} metalness={0.04} side={THREE.FrontSide} />
      </mesh>
      {/* Ceiling (normal -Y) */}
      <mesh position={[0, 6.2, 4.8]} rotation={[Math.PI / 2, 0, 0]} castShadow={false} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[18, 18]} />
        <meshStandardMaterial color={ceilingColor} roughness={0.9} metalness={0.02} side={THREE.FrontSide} />
      </mesh>
    </>
  );
}

const BALLROOM_BACK_PILASTER_X = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5];
const BALLROOM_SIDE_PILASTER_Z = [-1.2, 2.8, 6.8, 10.8];
const BALLROOM_CHANDELIER_COORDS = [
  [-4.6, 5.45, -1.8],
  [4.6, 5.45, -1.8],
  [-4.6, 5.45, 4.8],
  [4.6, 5.45, 4.8],
];

function HotelBallroomArchitecture({ isDark }) {
  const palette = isDark
    ? {
        wall: '#342838',
        dado: '#271d2c',
        ceiling: '#241c2b',
        pilaster: '#3e3044',
        gold: '#d9b176',
        coveGlow: '#ffc980',
        coveIntensity: 1.85,
      }
    : {
        wall: '#ebe3d7',
        dado: '#ded3c3',
        ceiling: '#f4efe7',
        pilaster: '#e3d8c9',
        gold: '#c79b5b',
        coveGlow: '#ffd596',
        coveIntensity: 1.25,
      };

  const sconceWashTex = useMemo(() => getSconceWashTexture(), []);
  const chandelierHaloTex = useMemo(() => getRadialHaloTexture('255, 214, 152'), []);

  const {
    pilasters,
    sconceBackplates,
    sconceShades,
    sconceWashes,
    chandelierStems,
    chandelierGoldRings,
    chandelierGlowRings,
    chandelierCeilingHalos,
  } = useMemo(() => {
    const pilList = [];
    const plateList = [];
    const shadeList = [];
    const washList = [];

    for (const x of BALLROOM_BACK_PILASTER_X) {
      pilList.push({ pos: [x, 3.05, -4.11], scale: [0.34, 6.02, 0.16] });
      plateList.push({ pos: [x, 2.65, -4.01], scale: [0.14, 0.42, 0.04] });
      shadeList.push({ pos: [x, 2.68, -3.96], scale: [0.11, 0.28, 0.09] });
      washList.push({ pos: [x, 2.72, -4.0], rot: [0, 0, 0], scale: [1.4, 3.0, 1] });
    }
    for (const z of BALLROOM_SIDE_PILASTER_Z) {
      pilList.push({ pos: [-8.91, 3.05, z], scale: [0.16, 6.02, 0.34] });
      plateList.push({ pos: [-8.81, 2.65, z], scale: [0.04, 0.42, 0.14] });
      shadeList.push({ pos: [-8.76, 2.68, z], scale: [0.09, 0.28, 0.11] });
      washList.push({ pos: [-8.8, 2.72, z], rot: [0, Math.PI / 2, 0], scale: [1.4, 3.0, 1] });

      pilList.push({ pos: [8.91, 3.05, z], scale: [0.16, 6.02, 0.34] });
      plateList.push({ pos: [8.81, 2.65, z], scale: [0.04, 0.42, 0.14] });
      shadeList.push({ pos: [8.76, 2.68, z], scale: [0.09, 0.28, 0.11] });
      washList.push({ pos: [8.8, 2.72, z], rot: [0, -Math.PI / 2, 0], scale: [1.4, 3.0, 1] });
    }

    const stems = [];
    const goldRings = [];
    const glowRings = [];
    const ceilingHalos = [];
    for (const [cx, cy, cz] of BALLROOM_CHANDELIER_COORDS) {
      stems.push({ pos: [cx, cy + 0.38, cz], scale: [1, 1, 1] });
      goldRings.push({ pos: [cx, cy + 0.08, cz], rot: [Math.PI / 2, 0, 0], scale: [0.54, 0.54, 0.54] });
      goldRings.push({ pos: [cx, cy - 0.14, cz], rot: [Math.PI / 2, 0, 0], scale: [0.35, 0.35, 0.35] });
      glowRings.push({ pos: [cx, cy + 0.04, cz], rot: [Math.PI / 2, 0, 0], scale: [0.49, 0.49, 0.49] });
      glowRings.push({ pos: [cx, cy - 0.17, cz], rot: [Math.PI / 2, 0, 0], scale: [0.31, 0.31, 0.31] });
      ceilingHalos.push({ pos: [cx, 6.17, cz], rot: [Math.PI / 2, 0, 0], scale: [4.8, 4.8, 1] });
    }

    return {
      pilasters: pilList,
      sconceBackplates: plateList,
      sconceShades: shadeList,
      sconceWashes: washList,
      chandelierStems: stems,
      chandelierGoldRings: goldRings,
      chandelierGlowRings: glowRings,
      chandelierCeilingHalos: ceilingHalos,
    };
  }, []);

  return (
    <>
      <VenueOuterShell wallColor={palette.wall} ceilingColor={palette.ceiling} wallRoughness={0.82} />

      {/* 4 lightweight non-shadow chandelier point lights illuminating ceiling, walls, trim & carpet */}
      {BALLROOM_CHANDELIER_COORDS.map(([cx, cy, cz], idx) => (
        <pointLight
          key={`ballroom_ch_light_${idx}`}
          position={[cx, cy - 0.45, cz]}
          color="#ffd499"
          intensity={isDark ? 10 : 4.2}
          distance={17}
          decay={1.45}
          castShadow={false}
        />
      ))}

      {/* Wainscoting lower dado along back & side walls (Y = 0..1.25m) */}
      <mesh position={[0, 0.625, -4.17]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[17.92, 1.25, 0.06]} />
        <meshStandardMaterial color={palette.dado} roughness={0.78} metalness={0.06} />
      </mesh>
      <mesh position={[-8.97, 0.625, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.06, 1.25, 17.92]} />
        <meshStandardMaterial color={palette.dado} roughness={0.78} metalness={0.06} />
      </mesh>
      <mesh position={[8.97, 0.625, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.06, 1.25, 17.92]} />
        <meshStandardMaterial color={palette.dado} roughness={0.78} metalness={0.06} />
      </mesh>

      {/* Champagne-gold chair-rail trim (Y = 1.26m) */}
      <mesh position={[0, 1.26, -4.15]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[17.96, 0.06, 0.09]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </mesh>
      <mesh position={[-8.95, 1.26, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.09, 0.06, 17.96]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </mesh>
      <mesh position={[8.95, 1.26, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.09, 0.06, 17.96]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </mesh>

      {/* Champagne-gold crown molding trim (Y = 6.08m) */}
      <mesh position={[0, 6.08, -4.13]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[17.96, 0.16, 0.14]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </mesh>
      <mesh position={[-8.93, 6.08, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.14, 0.16, 17.96]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </mesh>
      <mesh position={[8.93, 6.08, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.14, 0.16, 17.96]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </mesh>

      {/* Vertical wall pilasters (instanced) */}
      <InstancedPrimitives items={pilasters}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={palette.pilaster} roughness={0.78} metalness={0.06} />
      </InstancedPrimitives>

      {/* Sconce gold backplates & warm glowing shades (instanced) */}
      <InstancedPrimitives items={sconceBackplates}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </InstancedPrimitives>
      <InstancedPrimitives items={sconceShades}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#fff4dd"
          emissive="#ffd294"
          emissiveIntensity={isDark ? 2.2 : 1.5}
          toneMapped={false}
          roughness={0.25}
          metalness={0.05}
        />
      </InstancedPrimitives>

      {/* Baked warm hourglass up/down sconce light wash on walls & pilasters (1 draw call) */}
      {sconceWashTex && (
        <InstancedPrimitives items={sconceWashes}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={sconceWashTex}
            transparent
            opacity={isDark ? 0.68 : 0.32}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.FrontSide}
          />
        </InstancedPrimitives>
      )}

      {/* Recessed glowing ceiling perimeter coves (outside central top-view cone) */}
      <mesh position={[0, 6.14, -3.96]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[17.3, 0.05, 0.14]} />
        <meshStandardMaterial color="#fff1d8" emissive={palette.coveGlow} emissiveIntensity={palette.coveIntensity} toneMapped={false} roughness={0.3} />
      </mesh>
      <mesh position={[0, 6.14, 13.56]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[17.3, 0.05, 0.14]} />
        <meshStandardMaterial color="#fff1d8" emissive={palette.coveGlow} emissiveIntensity={palette.coveIntensity} toneMapped={false} roughness={0.3} />
      </mesh>
      <mesh position={[-8.76, 6.14, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.14, 0.05, 17.3]} />
        <meshStandardMaterial color="#fff1d8" emissive={palette.coveGlow} emissiveIntensity={palette.coveIntensity} toneMapped={false} roughness={0.3} />
      </mesh>
      <mesh position={[8.76, 6.14, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.14, 0.05, 17.3]} />
        <meshStandardMaterial color="#fff1d8" emissive={palette.coveGlow} emissiveIntensity={palette.coveIntensity} toneMapped={false} roughness={0.3} />
      </mesh>

      {/* Soft radial warm glow pool on ceiling above each chandelier (FrontSide -Y, invisible from Top View) */}
      {chandelierHaloTex && (
        <InstancedPrimitives items={chandelierCeilingHalos}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={chandelierHaloTex}
            transparent
            opacity={isDark ? 0.58 : 0.26}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.FrontSide}
          />
        </InstancedPrimitives>
      )}

      {/* 4 low-poly champagne-gold double-ring chandeliers (|X| >= 4.02m, clear of central top-view cone) */}
      <InstancedPrimitives items={chandelierStems}>
        <cylinderGeometry args={[0.025, 0.025, 0.74, 8]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </InstancedPrimitives>
      <InstancedPrimitives items={chandelierGoldRings}>
        <torusGeometry args={[1, 0.068, 8, 24]} />
        <meshStandardMaterial color={palette.gold} metalness={0.55} roughness={0.34} />
      </InstancedPrimitives>
      <InstancedPrimitives items={chandelierGlowRings}>
        <torusGeometry args={[1, 0.048, 6, 20]} />
        <meshStandardMaterial
          color="#fff6e2"
          emissive="#ffd294"
          emissiveIntensity={isDark ? 2.2 : 1.5}
          toneMapped={false}
          roughness={0.22}
          metalness={0.05}
        />
      </InstancedPrimitives>
    </>
  );
}

const MALL_COLUMNS = [
  { pos: [-6.4, 3.1, -3.1], slitPos: [-6.4, 3.1, -2.8], slitScale: [0.06, 5.2, 0.025] },
  { pos: [6.4, 3.1, -3.1], slitPos: [6.4, 3.1, -2.8], slitScale: [0.06, 5.2, 0.025] },
  { pos: [-7.4, 3.1, 3.6], slitPos: [-7.1, 3.1, 3.6], slitScale: [0.025, 5.2, 0.06] },
  { pos: [7.4, 3.1, 3.6], slitPos: [7.1, 3.1, 3.6], slitScale: [0.025, 5.2, 0.06] },
];

function MallAtriumArchitecture({ isDark }) {
  const palette = isDark
    ? {
        wall: '#1f2430',
        ceiling: '#161a24',
        column: '#2c3344',
        fascia: '#262d3d',
        metal: '#9ca7b8',
        glass: '#8cb3de',
        ledColor: '#fff4e0',
        ledEmissive: '#ffe4ba',
        ledIntensity: 1.5,
        bayColor: '#eef5ff',
        bayEmissive: '#d8e9ff',
        bayIntensity: 1.35,
      }
    : {
        wall: '#e3e6ec',
        ceiling: '#eff1f5',
        column: '#d8dde6',
        fascia: '#cfd5e0',
        metal: '#a9b3c2',
        glass: '#9ec2e8',
        ledColor: '#fff9ed',
        ledEmissive: '#ffe8bf',
        ledIntensity: 1.2,
        bayColor: '#ffffff',
        bayEmissive: '#f2f7ff',
        bayIntensity: 1.15,
      };

  const { columnShafts, columnKickplates, columnSlits } = useMemo(
    () => ({
      columnShafts: MALL_COLUMNS.map((c) => ({ pos: c.pos, scale: [0.58, 6.2, 0.58] })),
      columnKickplates: MALL_COLUMNS.map((c) => ({ pos: [c.pos[0], 0.17, c.pos[2]], scale: [0.64, 0.34, 0.64] })),
      columnSlits: MALL_COLUMNS.map((c) => ({ pos: c.slitPos, scale: c.slitScale })),
    }),
    []
  );

  return (
    <>
      <VenueOuterShell wallColor={palette.wall} ceilingColor={palette.ceiling} wallRoughness={0.78} />

      {/* 2 lightweight non-shadow atrium fill lights so ceiling bays & LEDs genuinely illuminate the hall */}
      <pointLight
        position={[-5.5, 5.1, 0.8]}
        color={isDark ? '#e8f0ff' : '#ffffff'}
        intensity={isDark ? 7.5 : 3.0}
        distance={18}
        decay={1.45}
        castShadow={false}
      />
      <pointLight
        position={[5.5, 5.1, 0.8]}
        color={isDark ? '#e8f0ff' : '#ffffff'}
        intensity={isDark ? 7.5 : 3.0}
        distance={18}
        decay={1.45}
        castShadow={false}
      />

      {/* 4 sleek architectural mall columns with metallic base kickplates & vertical warm-white LED slits */}
      <InstancedPrimitives items={columnShafts}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={palette.column} roughness={0.46} metalness={0.12} />
      </InstancedPrimitives>
      <InstancedPrimitives items={columnKickplates}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={palette.metal} roughness={0.32} metalness={0.65} />
      </InstancedPrimitives>
      <InstancedPrimitives items={columnSlits}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color={palette.ledColor}
          emissive={palette.ledEmissive}
          emissiveIntensity={palette.ledIntensity}
          roughness={0.25}
        />
      </InstancedPrimitives>

      {/* Upper mezzanine balcony fascia at Y = 3.85m along back (Z = -3.75m) & side walls (X = ±8.35m) */}
      <mesh position={[0, 3.85, -3.75]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[17.9, 0.42, 0.9]} />
        <meshStandardMaterial color={palette.fascia} roughness={0.5} metalness={0.14} />
      </mesh>
      <mesh position={[-8.35, 3.85, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[1.3, 0.42, 17.9]} />
        <meshStandardMaterial color={palette.fascia} roughness={0.5} metalness={0.14} />
      </mesh>
      <mesh position={[8.35, 3.85, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[1.3, 0.42, 17.9]} />
        <meshStandardMaterial color={palette.fascia} roughness={0.5} metalness={0.14} />
      </mesh>

      {/* Subtle tinted glass balustrade (opacity 0.2, depthWrite false) */}
      <mesh position={[0, 4.46, -3.32]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[15.4, 0.78, 0.03]} />
        <meshStandardMaterial
          color={palette.glass}
          roughness={0.14}
          metalness={0.18}
          transparent
          opacity={0.2}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[-7.72, 4.46, 5.25]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.03, 0.78, 17.1]} />
        <meshStandardMaterial
          color={palette.glass}
          roughness={0.14}
          metalness={0.18}
          transparent
          opacity={0.2}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[7.72, 4.46, 5.25]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.03, 0.78, 17.1]} />
        <meshStandardMaterial
          color={palette.glass}
          roughness={0.14}
          metalness={0.18}
          transparent
          opacity={0.2}
          depthWrite={false}
        />
      </mesh>

      {/* Brushed handrail at Y = 4.85m */}
      <mesh position={[0, 4.85, -3.32]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[15.46, 0.055, 0.075]} />
        <meshStandardMaterial color={palette.metal} roughness={0.3} metalness={0.68} />
      </mesh>
      <mesh position={[-7.72, 4.85, 5.25]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.075, 0.055, 17.16]} />
        <meshStandardMaterial color={palette.metal} roughness={0.3} metalness={0.68} />
      </mesh>
      <mesh position={[7.72, 4.85, 5.25]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.075, 0.055, 17.16]} />
        <meshStandardMaterial color={palette.metal} roughness={0.3} metalness={0.68} />
      </mesh>

      {/* Warm underside mezzanine cove LED strips */}
      <mesh position={[0, 3.62, -3.36]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[15.4, 0.04, 0.08]} />
        <meshStandardMaterial color={palette.ledColor} emissive={palette.ledEmissive} emissiveIntensity={palette.ledIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[-7.76, 3.62, 5.25]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.08, 0.04, 17.1]} />
        <meshStandardMaterial color={palette.ledColor} emissive={palette.ledEmissive} emissiveIntensity={palette.ledIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[7.76, 3.62, 5.25]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.08, 0.04, 17.1]} />
        <meshStandardMaterial color={palette.ledColor} emissive={palette.ledEmissive} emissiveIntensity={palette.ledIntensity} roughness={0.25} />
      </mesh>

      {/* Perimeter linear ceiling light bays (outside central top-view cone) */}
      <mesh position={[0, 6.16, -2.9]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[12.8, 0.05, 0.28]} />
        <meshStandardMaterial color={palette.bayColor} emissive={palette.bayEmissive} emissiveIntensity={palette.bayIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[0, 6.16, 11.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[12.8, 0.05, 0.28]} />
        <meshStandardMaterial color={palette.bayColor} emissive={palette.bayEmissive} emissiveIntensity={palette.bayIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[-6.4, 6.16, 4.45]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.28, 0.05, 14.2]} />
        <meshStandardMaterial color={palette.bayColor} emissive={palette.bayEmissive} emissiveIntensity={palette.bayIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[6.4, 6.16, 4.45]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.28, 0.05, 14.2]} />
        <meshStandardMaterial color={palette.bayColor} emissive={palette.bayEmissive} emissiveIntensity={palette.bayIntensity} roughness={0.25} />
      </mesh>
    </>
  );
}

const GALLERY_WING_RIB_X = [-8.4, -7.8, -7.2, -6.6, -6.0, -5.4, 5.4, 6.0, 6.6, 7.2, 7.8, 8.4];

function MinimalGalleryArchitecture({ isDark }) {
  const palette = isDark
    ? {
        wall: '#211e29',
        ceiling: '#18151f',
        skirting: '#0f0d14',
        rib: '#2a2634',
        slotColor: '#f9f3eb',
        slotEmissive: '#f5e4ce',
        slotIntensity: 1.4,
      }
    : {
        wall: '#edeae4',
        ceiling: '#f5f3ef',
        skirting: '#c9c4bc',
        rib: '#e2ded6',
        slotColor: '#ffffff',
        slotEmissive: '#fff6e8',
        slotIntensity: 1.15,
      };

  const wingRibs = useMemo(
    () =>
      GALLERY_WING_RIB_X.map((x) => ({
        pos: [x, 3.16, -4.16],
        scale: [0.1, 5.96, 0.08],
      })),
    []
  );

  return (
    <>
      <VenueOuterShell wallColor={palette.wall} ceilingColor={palette.ceiling} wallRoughness={0.88} />

      {/* 2 lightweight non-shadow gallery ceiling slot fill lights */}
      <pointLight
        position={[-5.5, 5.1, 0.8]}
        color="#fff1de"
        intensity={isDark ? 7.0 : 2.8}
        distance={18}
        decay={1.45}
        castShadow={false}
      />
      <pointLight
        position={[5.5, 5.1, 0.8]}
        color="#fff1de"
        intensity={isDark ? 7.0 : 2.8}
        distance={18}
        decay={1.45}
        castShadow={false}
      />

      {/* Clean recessed shadow-gap skirting (Y = 0..0.12m) */}
      <mesh position={[0, 0.06, -4.185]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[17.94, 0.12, 0.03]} />
        <meshStandardMaterial color={palette.skirting} roughness={0.92} metalness={0.02} />
      </mesh>
      <mesh position={[-8.985, 0.06, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.03, 0.12, 17.94]} />
        <meshStandardMaterial color={palette.skirting} roughness={0.92} metalness={0.02} />
      </mesh>
      <mesh position={[8.985, 0.06, 4.8]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.03, 0.12, 17.94]} />
        <meshStandardMaterial color={palette.skirting} roughness={0.92} metalness={0.02} />
      </mesh>

      {/* Subtle vertical architectural wall ribs on outer wings (|X| >= 5.4m, central [-4.2, +4.2] uncluttered) */}
      <InstancedPrimitives items={wingRibs}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={palette.rib} roughness={0.84} metalness={0.04} />
      </InstancedPrimitives>

      {/* Slim perimeter architectural ceiling light slots (outside central top-view cone) */}
      <mesh position={[0, 6.17, -3.55]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[15.2, 0.03, 0.12]} />
        <meshStandardMaterial color={palette.slotColor} emissive={palette.slotEmissive} emissiveIntensity={palette.slotIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[0, 6.17, 13.0]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[15.2, 0.03, 0.12]} />
        <meshStandardMaterial color={palette.slotColor} emissive={palette.slotEmissive} emissiveIntensity={palette.slotIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[-7.6, 6.17, 4.72]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.12, 0.03, 16.4]} />
        <meshStandardMaterial color={palette.slotColor} emissive={palette.slotEmissive} emissiveIntensity={palette.slotIntensity} roughness={0.25} />
      </mesh>
      <mesh position={[7.6, 6.17, 4.72]} castShadow={false} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.12, 0.03, 16.4]} />
        <meshStandardMaterial color={palette.slotColor} emissive={palette.slotEmissive} emissiveIntensity={palette.slotIntensity} roughness={0.25} />
      </mesh>
    </>
  );
}

const FLOOR_MATERIAL_SPECS = {
  hotel_ballroom: { roughness: 0.9, metalness: 0.04, darkColor: '#1e1924', lightColor: '#dcd4c8' },
  mall_atrium: { roughness: 0.38, metalness: 0.08, darkColor: '#202028', lightColor: '#ded9d0' },
  minimal_gallery: { roughness: 0.72, metalness: 0.04, darkColor: '#1c1922', lightColor: '#e6e3dd' },
};

export default function VenueBackdropMesh({ venueScene = 'none', isDark = true }) {
  const isSupported = SUPPORTED_VENUES.has(venueScene);

  const floorTexture = useMemo(() => {
    if (!isSupported) return null;
    return getVenueFloorTexture(venueScene, isDark);
  }, [isSupported, venueScene, isDark]);

  if (!isSupported) return null;

  const floorSpec = FLOOR_MATERIAL_SPECS[venueScene];

  return (
    <group name="studio-venue-backdrop">
      {/* Textured venue floor directly inside studio-venue-backdrop (preserved during isolated piece shots) */}
      <mesh
        position={[0, -0.001, 4.8]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        castShadow={false}
        raycast={NOOP_RAYCAST}
      >
        <planeGeometry args={[18, 18]} />
        <meshStandardMaterial
          map={floorTexture}
          color={floorTexture ? '#ffffff' : isDark ? floorSpec.darkColor : floorSpec.lightColor}
          roughness={floorSpec.roughness}
          metalness={floorSpec.metalness}
        />
      </mesh>

      {/* Architectural shell & hall details (auto-hidden during isolated per-piece showcase captures) */}
      <group name="studio-venue-architecture">
        {venueScene === 'hotel_ballroom' && <HotelBallroomArchitecture isDark={isDark} />}
        {venueScene === 'mall_atrium' && <MallAtriumArchitecture isDark={isDark} />}
        {venueScene === 'minimal_gallery' && <MinimalGalleryArchitecture isDark={isDark} />}
      </group>
    </group>
  );
}
