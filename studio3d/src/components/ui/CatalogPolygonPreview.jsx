import React, { useId } from 'react';

const EDGE_LIGHT = 'rgba(255,255,255,0.28)';
const EDGE_SOFT = 'rgba(255,255,255,0.16)';
const EDGE_DARK = 'rgba(15,10,24,0.34)';
const SHADOW_FILL = 'rgba(0,0,0,0.42)';

const DEFAULT_FLORAL_PALETTE = ['#e87aa0', '#f7d9c4', '#e3b879'];
const LEAF_TOP = '#4e8459';
const LEAF_MID = '#3d6b47';
const LEAF_DARK = '#2c5235';

function isValidHex(value) {
  return typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

function normalizeHex(hex) {
  const raw = hex.trim().replace(/^#/, '');
  if (raw.length === 3) {
    return `${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`;
  }
  return raw;
}

function shadeHex(hex, amount) {
  const norm = normalizeHex(hex);
  const r = parseInt(norm.slice(0, 2), 16);
  const g = parseInt(norm.slice(2, 4), 16);
  const b = parseInt(norm.slice(4, 6), 16);
  const adjust = (ch) => {
    const next = amount >= 0 ? ch + (255 - ch) * amount : ch * (1 + amount);
    return Math.round(Math.min(255, Math.max(0, next)))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${adjust(r)}${adjust(g)}${adjust(b)}`;
}

function resolveFloralPalette(palette) {
  if (!Array.isArray(palette)) return DEFAULT_FLORAL_PALETTE;
  return [0, 1, 2].map((idx) =>
    isValidHex(palette[idx]) ? palette[idx].trim() : DEFAULT_FLORAL_PALETTE[idx]
  );
}

/**
 * Low-poly octagonal prism tier (isometric cylinder approximation)
 * Renders 4 visible front-facing vertical facets + flat octagonal top cap + optional ribbon & pearl dots.
 */
function FacetedCakeTier({
  cx,
  yBottom,
  rx,
  ry,
  h,
  topColor,
  sideColors,
  ribbonColor = null,
  pearls = false,
  pearlColor = '#fff7e8',
  stroke = EDGE_SOFT,
}) {
  const yTop = yBottom - h;
  // 5 vertices along the visible front half of an octagon (-180deg .. 0deg in screen space)
  // Angles in radians: PI, 0.75*PI, 0.5*PI, 0.25*PI, 0
  const frontAngles = [Math.PI, Math.PI * 0.73, Math.PI * 0.5, Math.PI * 0.27, 0];
  const allAngles = [
    0,
    Math.PI * 0.27,
    Math.PI * 0.5,
    Math.PI * 0.73,
    Math.PI,
    Math.PI * 1.27,
    Math.PI * 1.5,
    Math.PI * 1.73,
  ];

  const pt = (angle, y) => [
    +(cx + Math.cos(angle) * rx).toFixed(2),
    +(y + Math.sin(angle) * ry).toFixed(2),
  ];

  const topRing = allAngles.map((a) => pt(a, yTop).join(',')).join(' ');
  const frontTopPts = frontAngles.map((a) => pt(a, yTop));
  const frontBotPts = frontAngles.map((a) => pt(a, yBottom));

  const ribbonH = Math.max(1.8, h * 0.24);
  const ribbonYTop = yBottom - ribbonH - h * 0.14;
  const ribbonYBot = yBottom - h * 0.14;

  return (
    <g>
      {[0, 1, 2, 3].map((i) => {
        const [x1, ty1] = frontTopPts[i];
        const [x2, ty2] = frontTopPts[i + 1];
        const [bx2, by2] = frontBotPts[i + 1];
        const [bx1, by1] = frontBotPts[i];
        return (
          <polygon
            key={i}
            points={`${x1},${ty1} ${x2},${ty2} ${bx2},${by2} ${bx1},${by1}`}
            fill={sideColors[i]}
            stroke={stroke}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
        );
      })}

      {ribbonColor
        ? [0, 1, 2, 3].map((i) => {
            const [x1, ty1] = pt(frontAngles[i], ribbonYTop);
            const [x2, ty2] = pt(frontAngles[i + 1], ribbonYTop);
            const [bx2, by2] = pt(frontAngles[i + 1], ribbonYBot);
            const [bx1, by1] = pt(frontAngles[i], ribbonYBot);
            const shade = i === 0 ? 0.16 : i === 1 ? 0.04 : i === 2 ? -0.1 : -0.24;
            return (
              <polygon
                key={`rb_${i}`}
                points={`${x1},${ty1} ${x2},${ty2} ${bx2},${by2} ${bx1},${by1}`}
                fill={shadeHex(ribbonColor, shade)}
                stroke={EDGE_SOFT}
                strokeWidth="0.45"
                strokeLinejoin="round"
              />
            );
          })
        : null}

      <polygon
        points={topRing}
        fill={topColor}
        stroke={EDGE_LIGHT}
        strokeWidth="0.65"
        strokeLinejoin="round"
      />

      {pearls
        ? [0.16, 0.34, 0.5, 0.66, 0.84].map((t, idx) => {
            const angle = Math.PI * t;
            const [px, py] = pt(angle, yTop + 0.3);
            return (
              <circle
                key={`p_${idx}`}
                cx={px}
                cy={py}
                r={Math.max(0.95, Math.min(1.35, rx * 0.06))}
                fill={pearlColor}
              />
            );
          })
        : null}
    </g>
  );
}

/**
 * Faceted low-poly flower bloom (polyhedral rosette with 3-tone shading)
 */
function LowPolyBloom({ cx, cy, r, color }) {
  const light = shadeHex(color, 0.34);
  const mid = color;
  const dark = shadeHex(color, -0.26);
  const deep = shadeHex(color, -0.4);
  const core = shadeHex(color, 0.62);

  const p = (deg, rad = r) => {
    const a = (deg * Math.PI) / 180;
    return `${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`;
  };

  return (
    <g>
      {/* Top-left bright facet */}
      <polygon
        points={`${cx},${cy} ${p(-155)} ${p(-95)} ${p(-35)}`}
        fill={light}
        stroke={EDGE_LIGHT}
        strokeWidth="0.55"
        strokeLinejoin="round"
      />
      {/* Left mid facet */}
      <polygon
        points={`${cx},${cy} ${p(145)} ${p(-155)}`}
        fill={mid}
        stroke={EDGE_SOFT}
        strokeWidth="0.55"
        strokeLinejoin="round"
      />
      {/* Bottom mid-dark facet */}
      <polygon
        points={`${cx},${cy} ${p(85)} ${p(145)}`}
        fill={dark}
        stroke={EDGE_SOFT}
        strokeWidth="0.55"
        strokeLinejoin="round"
      />
      {/* Right deep shaded facet */}
      <polygon
        points={`${cx},${cy} ${p(-35)} ${p(25)} ${p(85)}`}
        fill={deep}
        stroke={EDGE_SOFT}
        strokeWidth="0.55"
        strokeLinejoin="round"
      />
      {/* Specular faceted center diamond */}
      <polygon
        points={`${p(-90, r * 0.36)} ${p(0, r * 0.32)} ${p(90, r * 0.36)} ${p(180, r * 0.32)}`}
        fill={core}
      />
    </g>
  );
}

/**
 * Faceted geometric foliage leaf
 */
function LowPolyLeaf({ x1, y1, x2, y2, w = 3.2, light = LEAF_TOP, dark = LEAF_DARK }) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * w;
  const ny = (dx / len) * w;
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;

  return (
    <g>
      <polygon
        points={`${x1},${y1} ${(mx + nx).toFixed(1)},${(my + ny).toFixed(1)} ${x2},${y2}`}
        fill={light}
        stroke={EDGE_SOFT}
        strokeWidth="0.5"
        strokeLinejoin="round"
      />
      <polygon
        points={`${x1},${y1} ${(mx - nx).toFixed(1)},${(my - ny).toFixed(1)} ${x2},${y2}`}
        fill={dark}
        stroke={EDGE_DARK}
        strokeWidth="0.45"
        strokeLinejoin="round"
      />
    </g>
  );
}

function renderPreviewContent(itemId, palette, uid) {
  const [c1, c2, c3] = resolveFloralPalette(palette);

  switch (itemId) {
    /* 1. Placeholder Die-Cut Foam Board */
    case 'placeholder_board':
      return (
        <g>
          <ellipse cx="41" cy="57" rx="22" ry="4.5" fill={SHADOW_FILL} />
          {/* Right thickness side */}
          <polygon
            points="54,11 59,13 59,54 54,56"
            fill="#9fa6bd"
            stroke={EDGE_LIGHT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Top thickness bevel */}
          <polygon
            points="23,7 28,9 59,13 54,11"
            fill="#eef2ff"
            stroke={EDGE_LIGHT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Front standing isometric foam face */}
          <polygon
            points="23,7 54,11 54,56 23,51"
            fill="#473459"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          {/* Subtle diagonal low-poly sheen split on board */}
          <polygon
            points="23,7 54,11 23,36"
            fill="#5d4673"
            opacity="0.65"
          />
          {/* Dashed die-cut inner silhouette */}
          <polygon
            points="27.5,12.5 49.5,15.4 49.5,50.5 27.5,46.8"
            fill="rgba(167,139,250,0.08)"
            stroke="#c4b5fd"
            strokeWidth="1"
            strokeDasharray="2.5 2"
            strokeLinejoin="round"
          />
          {/* Small low-poly standee silhouette badge inside */}
          <polygon
            points="38.5,22 43,27.5 38.5,33 34,27.5"
            fill="rgba(221,214,254,0.38)"
            stroke="#ddd6fe"
            strokeWidth="0.65"
          />
          <polygon
            points="32,43 38.5,34.5 45,44.5"
            fill="rgba(221,214,254,0.28)"
            stroke="#ddd6fe"
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
        </g>
      );

    /* 2. Gift Money Cake 2-Tier in Acrylic Box */
    case 'cake_gift_2tier':
      return (
        <g>
          <ellipse cx="40" cy="57" rx="23" ry="5" fill={SHADOW_FILL} />
          {/* White isometric base slab */}
          <polygon
            points="40,58.5 18,49.5 18,46.5 40,55.5"
            fill="#cbd5e1"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="40,58.5 62,49.5 62,46.5 40,55.5"
            fill="#94a3b8"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="40,38 62,46.5 40,55.5 18,46.5"
            fill="#f8fafc"
            stroke={EDGE_LIGHT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Back translucent box facets */}
          <polygon
            points="18,46.5 40,38 40,14 18,22.5"
            fill="rgba(226,232,240,0.12)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="0.6"
          />
          <polygon
            points="62,46.5 40,38 40,14 62,22.5"
            fill="rgba(186,204,228,0.1)"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="0.6"
          />
          {/* Inner 2-tier banknote cake */}
          <FacetedCakeTier
            cx={40}
            yBottom={48}
            rx={12.5}
            ry={4.6}
            h={9.5}
            topColor="#f5c6cf"
            sideColors={['#e07d8e', '#c95c6e', '#a53e50', '#7e2a39']}
            ribbonColor="#f4c2c2"
            pearls
          />
          <FacetedCakeTier
            cx={40}
            yBottom={38.5}
            rx={8.8}
            ry={3.4}
            h={8.5}
            topColor="#fbdce2"
            sideColors={['#e58999', '#ce6375', '#ab4456', '#842f3e']}
            ribbonColor="#f4c2c2"
            pearls
          />
          {/* Front translucent acrylic cube walls */}
          <polygon
            points="18,22.5 40,31.2 40,55.5 18,46.5"
            fill="rgba(224,242,254,0.16)"
            stroke="rgba(255,255,255,0.48)"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          <polygon
            points="40,31.2 62,22.5 62,46.5 40,55.5"
            fill="rgba(186,230,253,0.11)"
            stroke="rgba(255,255,255,0.42)"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          {/* Specular glass reflection */}
          <polygon
            points="21.5,24.5 27,26.8 23.5,48.5 19.5,46.8"
            fill="rgba(255,255,255,0.2)"
          />
          {/* Top acrylic lid */}
          <polygon
            points="40,14 62,22.5 40,31.2 18,22.5"
            fill="rgba(241,245,249,0.22)"
            stroke="rgba(255,255,255,0.58)"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          {/* Ribbon cross straps on lid & front sides */}
          <polygon
            points="28,18.6 31.5,17.2 52,25.6 48.5,27"
            fill="#e8bdf6"
            opacity="0.92"
          />
          <polygon
            points="48.5,17.2 52,18.6 31.5,27 28,25.6"
            fill="#d9a1ee"
            opacity="0.92"
          />
          <polygon
            points="28,26.5 31.5,27.9 31.5,52 28,50.6"
            fill="#e8bdf6"
            opacity="0.72"
          />
          <polygon
            points="48.5,27.9 52,26.5 52,50.6 48.5,52"
            fill="#c78de0"
            opacity="0.72"
          />
          {/* Faceted top ribbon bow */}
          <polygon
            points="40,21 31.5,16.5 34.5,13 40,18.5"
            fill="#f5d9fc"
            stroke={EDGE_LIGHT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="40,21 48.5,16.5 45.5,13 40,18.5"
            fill="#d9a1ee"
            stroke={EDGE_LIGHT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="40,18 42.2,20.2 40,22.5 37.8,20.2"
            fill="#fae8ff"
            stroke={EDGE_LIGHT}
            strokeWidth="0.5"
          />
        </g>
      );

    /* 3. Giant 5-Tier Money Cake */
    case 'cake_giant_5tier':
      return (
        <g>
          <ellipse cx="40" cy="56.5" rx="25" ry="5.5" fill={SHADOW_FILL} />
          <FacetedCakeTier
            cx={40}
            yBottom={54.5}
            rx={21.5}
            ry={5.6}
            h={9.5}
            topColor="#f5c0cb"
            sideColors={['#df7688', '#c45367', '#9e384b', '#7a2536']}
            ribbonColor="#f4a8b8"
            pearls
          />
          <FacetedCakeTier
            cx={40}
            yBottom={45}
            rx={17.8}
            ry={4.8}
            h={9}
            topColor="#f7cad3"
            sideColors={['#e27e90', '#c75a6d', '#a23d50', '#7e293a']}
            ribbonColor="#f4a8b8"
            pearls
          />
          <FacetedCakeTier
            cx={40}
            yBottom={36}
            rx={14.2}
            ry={4.0}
            h={8.5}
            topColor="#f9d4dc"
            sideColors={['#e68697', '#cb6174', '#a74356', '#832e3f']}
            ribbonColor="#f4a8b8"
            pearls
          />
          <FacetedCakeTier
            cx={40}
            yBottom={27.5}
            rx={10.8}
            ry={3.2}
            h={7.8}
            topColor="#fbdde4"
            sideColors={['#ea90a0', '#d06a7d', '#ad4a5d', '#883444']}
            ribbonColor="#f4a8b8"
            pearls
          />
          <FacetedCakeTier
            cx={40}
            yBottom={19.7}
            rx={7.6}
            ry={2.4}
            h={7.2}
            topColor="#fde7ec"
            sideColors={['#ee9aa9', '#d57486', '#b35265', '#8e3b4b']}
            pearls
          />
        </g>
      );

    /* 4. Clean 3-Tier Warm-Ivory Foam Cake */
    case 'cake_foam_3tier':
      return (
        <g>
          <ellipse cx="40" cy="56.5" rx="22" ry="5" fill={SHADOW_FILL} />
          <FacetedCakeTier
            cx={40}
            yBottom={53.5}
            rx={18.5}
            ry={5.2}
            h={12.5}
            topColor="#fff6ed"
            sideColors={['#f7e5d5', '#e8d0bc', '#d4b79f', '#b89a82']}
            ribbonColor="#d4af7a"
            pearls
            pearlColor="#f6dfba"
          />
          <FacetedCakeTier
            cx={40}
            yBottom={41}
            rx={14}
            ry={4.1}
            h={11}
            topColor="#fff8f1"
            sideColors={['#faeadd', '#ecd6c3', '#d8bda6', '#be9f87']}
            ribbonColor="#d4af7a"
            pearls
            pearlColor="#f6dfba"
          />
          <FacetedCakeTier
            cx={40}
            yBottom={30}
            rx={9.8}
            ry={3.1}
            h={10}
            topColor="#fffaf5"
            sideColors={['#fcefe4', '#f0dccb', '#ddc3ac', '#c4a68e']}
            ribbonColor="#d4af7a"
            pearls
            pearlColor="#f6dfba"
          />
        </g>
      );

    /* 5. Floral Corner Cluster (L-shaped corner mound) */
    case 'floral_corner_cluster':
      return (
        <g>
          <ellipse cx="40" cy="55" rx="26" ry="5.5" fill={SHADOW_FILL} />
          {/* Faceted foliage fanning L-corner */}
          <LowPolyLeaf x1={27} y1={43} x2={12} y2={48} w={4.2} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={32} y1={35} x2={15} y2={26} w={4.0} light={LEAF_MID} dark={LEAF_DARK} />
          <LowPolyLeaf x1={36} y1={28} x2={34} y2={11} w={3.8} light={LEAF_TOP} dark={LEAF_MID} />
          <LowPolyLeaf x1={43} y1={34} x2={56} y2={26} w={3.8} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={47} y1={45} x2={68} y2={49} w={4.2} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={36} y1={48} x2={58} y2={55} w={3.6} light={LEAF_MID} dark={LEAF_DARK} />
          {/* L-corner blooms: tall corner vertex tapering left and right-forward */}
          <LowPolyBloom cx={34} cy={22} r={7.2} color={c1} />
          <LowPolyBloom cx={24} cy={34} r={7.0} color={c2} />
          <LowPolyBloom cx={38} cy={35} r={8.0} color={c1} />
          <LowPolyBloom cx={19} cy={45} r={6.2} color={c3} />
          <LowPolyBloom cx={31} cy={47} r={7.0} color={c2} />
          <LowPolyBloom cx={48} cy={43} r={7.0} color={c1} />
          <LowPolyBloom cx={59} cy={49} r={6.0} color={c3} />
        </g>
      );

    /* 6. Floral Cascade Cluster (Tall sweeping vertical curve) */
    case 'floral_cascade_cluster':
      return (
        <g>
          <ellipse cx="42" cy="57" rx="19" ry="4.5" fill={SHADOW_FILL} />
          {/* Vertical sweeping foliage spine */}
          <LowPolyLeaf x1={47} y1={17} x2={54} y2={6} w={3.4} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={45} y1={24} x2={60} y2={20} w={3.6} light={LEAF_MID} dark={LEAF_DARK} />
          <LowPolyLeaf x1={39} y1={30} x2={23} y2={24} w={3.6} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={42} y1={40} x2={59} y2={41} w={3.8} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={34} y1={46} x2={19} y2={49} w={4.0} light={LEAF_MID} dark={LEAF_DARK} />
          <LowPolyLeaf x1={44} y1={50} x2={60} y2={54} w={3.6} light={LEAF_TOP} dark={LEAF_DARK} />
          {/* Sweeping cascade blooms top-right -> mid -> wide base */}
          <LowPolyBloom cx={47} cy={14} r={5.4} color={c3} />
          <LowPolyBloom cx={44} cy={23} r={6.4} color={c1} />
          <LowPolyBloom cx={37} cy={31} r={7.0} color={c2} />
          <LowPolyBloom cx={47} cy={35} r={6.2} color={c1} />
          <LowPolyBloom cx={32} cy={42} r={7.2} color={c1} />
          <LowPolyBloom cx={44} cy={45} r={7.6} color={c2} />
          <LowPolyBloom cx={28} cy={51} r={6.0} color={c3} />
          <LowPolyBloom cx={51} cy={51} r={5.8} color={c1} />
        </g>
      );

    /* 7. Floral Garland (Long horizontal runner) */
    case 'floral_garland':
      return (
        <g>
          <ellipse cx="40" cy="52" rx="33" ry="5" fill={SHADOW_FILL} />
          {/* Horizontal foliage runner */}
          <LowPolyLeaf x1={22} y1={42} x2={7} y2={45} w={3.6} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={24} y1={37} x2={15} y2={28} w={3.4} light={LEAF_MID} dark={LEAF_DARK} />
          <LowPolyLeaf x1={40} y1={35} x2={38} y2={24} w={3.5} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={54} y1={37} x2={63} y2={28} w={3.4} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={58} y1={43} x2={73} y2={46} w={3.6} light={LEAF_MID} dark={LEAF_DARK} />
          <LowPolyLeaf x1={32} y1={47} x2={20} y2={52} w={3.2} light={LEAF_MID} dark={LEAF_DARK} />
          <LowPolyLeaf x1={48} y1={47} x2={62} y2={52} w={3.2} light={LEAF_TOP} dark={LEAF_DARK} />
          {/* Rhythmic blooms across the garland */}
          <LowPolyBloom cx={15} cy={44} r={5.4} color={c3} />
          <LowPolyBloom cx={25} cy={41} r={6.6} color={c1} />
          <LowPolyBloom cx={35} cy={38} r={7.2} color={c2} />
          <LowPolyBloom cx={46} cy={39} r={7.2} color={c1} />
          <LowPolyBloom cx={56} cy={41} r={6.5} color={c2} />
          <LowPolyBloom cx={65} cy={44} r={5.4} color={c3} />
          <LowPolyBloom cx={40} cy={46} r={5.8} color={c3} />
        </g>
      );

    /* 8. Floral Single Bloom / Mini Cake Bouquet */
    case 'floral_single_bloom':
      return (
        <g>
          <ellipse cx="40" cy="54" rx="15" ry="4" fill={SHADOW_FILL} />
          {/* Small stem & faceted leaf fan */}
          <polygon points="38.8,44 41.2,44 40.8,53 39.2,53" fill={LEAF_DARK} />
          <LowPolyLeaf x1={38} y1={41} x2={22} y2={45} w={4.0} light={LEAF_TOP} dark={LEAF_DARK} />
          <LowPolyLeaf x1={42} y1={41} x2={58} y2={45} w={4.0} light={LEAF_MID} dark={LEAF_DARK} />
          <LowPolyLeaf x1={40} y1={35} x2={31} y2={20} w={3.6} light={LEAF_TOP} dark={LEAF_MID} />
          <LowPolyLeaf x1={42} y1={35} x2={54} y2={23} w={3.5} light={LEAF_TOP} dark={LEAF_DARK} />
          {/* Hero bloom + 2 accent buds */}
          <LowPolyBloom cx={32} cy={37} r={6.6} color={c2} />
          <LowPolyBloom cx={49} cy={36} r={6.2} color={c3} />
          <LowPolyBloom cx={40} cy={29} r={9.2} color={c1} />
        </g>
      );

    /* 9. Isometric Event Carpet with Gold Border */
    case 'primitive_carpet':
      return (
        <g>
          <ellipse cx="40" cy="44" rx="33" ry="12" fill={SHADOW_FILL} />
          {/* Carpet side thickness edges */}
          <polygon
            points="8,36 40,51 40,54 8,39"
            fill="#470b15"
            stroke={EDGE_DARK}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="72,36 40,51 40,54 72,39"
            fill="#30060d"
            stroke={EDGE_DARK}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Top burgundy velvet surface */}
          <polygon
            points="40,21 72,36 40,51 8,36"
            fill="#6c1322"
            stroke={EDGE_LIGHT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Subtle facet sheen across diagonal */}
          <polygon points="40,21 72,36 40,51" fill="#580f1b" opacity="0.55" />
          {/* Champagne-gold border inlay */}
          <polygon
            points="40,24.5 64.5,36 40,47.5 15.5,36"
            fill="none"
            stroke="#dfb47d"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
          {/* Inner subtle gold corner line */}
          <polygon
            points="40,27 59,36 40,45 21,36"
            fill="none"
            stroke="rgba(223,180,125,0.35)"
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
        </g>
      );

    /* 10. Extruded Isometric Hollow Arch Frame */
    case 'primitive_arch':
      return (
        <g>
          <ellipse cx="41" cy="56.5" rx="22" ry="4.8" fill={SHADOW_FILL} />
          {/* Outer right-side thickness extrusion (extruded by +5.5, -2.5) */}
          <polygon
            points="54,23 59.5,20.5 59.5,52.5 54,55"
            fill="#bfa084"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Outer arch top beveled facets */}
          <polygon
            points="49,14 54.5,11.5 59.5,20.5 54,23"
            fill="#dfc2a8"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="39,10 44.5,7.5 54.5,11.5 49,14"
            fill="#fff0e2"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="29,14 34.5,11.5 44.5,7.5 39,10"
            fill="#f7dfca"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Inner arch tunnel reveal (left inner wall visible through hollow cutout) */}
          <polygon
            points="30,27 35.5,24.5 35.5,51.5 30,54"
            fill="#b69579"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="30,27 34,20 39.5,17.5 35.5,24.5"
            fill="#cca98c"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="34,20 40,18 45.5,15.5 39.5,17.5"
            fill="#a58468"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Front faceted hollow arch face (even-odd path with crisp low-poly segments) */}
          <path
            d="M 22,55 L 22,23 L 29,14 L 39,10 L 49,14 L 54,23 L 54,55 L 46,55 L 46,27 L 43,21 L 38,18.5 L 33,21 L 30,27 L 30,55 Z"
            fill="#f5d7c0"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          {/* Subtle gold front trim inlay */}
          <path
            d="M 24.5,54.5 L 24.5,23.8 L 30.5,16 L 39,12.5 L 47.5,16 L 51.5,23.8 L 51.5,54.5"
            fill="none"
            stroke="#c99b68"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </g>
      );

    /* 11. Isometric Square Podium Pedestal */
    case 'primitive_box':
      return (
        <g>
          <ellipse cx="40" cy="56.5" rx="22" ry="5" fill={SHADOW_FILL} />
          {/* Left mid-lit face */}
          <polygon
            points="21,19 40,27.5 40,56.5 21,47.5"
            fill="#e5d3c0"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Right shaded face */}
          <polygon
            points="40,27.5 59,19 59,47.5 40,56.5"
            fill="#bfa992"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Bright top diamond */}
          <polygon
            points="40,10.5 59,19 40,27.5 21,19"
            fill="#fff7ee"
            stroke={EDGE_LIGHT}
            strokeWidth="0.75"
            strokeLinejoin="round"
          />
          {/* Crisp top front ridge highlight */}
          <polyline
            points="21,19 40,27.5 59,19"
            fill="none"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="0.85"
            strokeLinejoin="round"
          />
          {/* Subtle base plinth trim */}
          <polyline
            points="21,44 40,53 59,44"
            fill="none"
            stroke="rgba(201,155,104,0.55)"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
        </g>
      );

    /* 12. Low-Poly Faceted Cylinder Pedestal */
    case 'primitive_cylinder':
      return (
        <g>
          <ellipse cx="40" cy="56.5" rx="20" ry="5" fill={SHADOW_FILL} />
          <FacetedCakeTier
            cx={40}
            yBottom={52}
            rx={16.5}
            ry={5.6}
            h={34}
            topColor="#fff8f0"
            sideColors={['#f0e0d0', '#dfc9b4', '#c7af97', '#ab9179']}
            stroke={EDGE_SOFT}
          />
          {/* Subtle highlight ridge along front-left edge */}
          <line
            x1="29.1"
            y1="22.1"
            x2="29.1"
            y2="56.1"
            stroke="rgba(255,255,255,0.35)"
            strokeWidth="0.7"
          />
        </g>
      );

    /* 13. Segmented Curved 3D Backdrop Wall */
    case 'primitive_wall_curve':
      return (
        <g>
          <ellipse cx="40" cy="55" rx="30" ry="6" fill={SHADOW_FILL} />
          {/* 4 curved backdrop wall segments (left-to-right arc) */}
          <polygon
            points="12,18 24,13 24,49 12,53"
            fill="#5a3245"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          <polygon
            points="24,13 40,11 40,47 24,49"
            fill="#472536"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          <polygon
            points="40,11 56,13 56,49 40,47"
            fill="#361b28"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          <polygon
            points="56,13 68,18 68,53 56,49"
            fill="#27131d"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Top curved thickness rim */}
          <polygon
            points="12,18 24,13 26.5,11 15,15.8"
            fill="#805067"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="24,13 40,11 40,9 26.5,11"
            fill="#8e5b73"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="40,11 56,13 53.5,11 40,9"
            fill="#7a4c62"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="56,13 68,18 65,15.8 53.5,11"
            fill="#663c50"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Subtle champagne-gold curved top accent */}
          <polyline
            points="12,18 24,13 40,11 56,13 68,18"
            fill="none"
            stroke="#d4a972"
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
        </g>
      );

    /* 14. Translucent Isometric Acrylic Cube with Base & Bow */
    case 'primitive_acrylic_box':
      return (
        <g>
          <ellipse cx="40" cy="57" rx="22" ry="4.8" fill={SHADOW_FILL} />
          {/* White base plate */}
          <polygon
            points="40,58 19,49 19,45.5 40,54.5"
            fill="#cbd5e1"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="40,58 61,49 61,45.5 40,54.5"
            fill="#94a3b8"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="40,36.5 61,45.5 40,54.5 19,45.5"
            fill="#f8fafc"
            stroke={EDGE_LIGHT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Inner back wireframe depth */}
          <polyline
            points="19,45.5 40,36.5 61,45.5"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="0.6"
          />
          <line
            x1="40"
            y1="14.5"
            x2="40"
            y2="36.5"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="0.6"
          />
          {/* Translucent front-left & front-right glass panes */}
          <polygon
            points="19,23.5 40,32.5 40,54.5 19,45.5"
            fill="rgba(224,242,254,0.2)"
            stroke="rgba(255,255,255,0.58)"
            strokeWidth="0.75"
            strokeLinejoin="round"
          />
          <polygon
            points="40,32.5 61,23.5 61,45.5 40,54.5"
            fill="rgba(186,230,253,0.13)"
            stroke="rgba(255,255,255,0.48)"
            strokeWidth="0.75"
            strokeLinejoin="round"
          />
          {/* Crisp diagonal specular glass highlight */}
          <polygon
            points="22,26 29.5,29.2 24.5,47.8 20.2,46"
            fill="rgba(255,255,255,0.26)"
          />
          <polygon
            points="32,30.2 35,31.5 31.5,50.8 29,49.8"
            fill="rgba(255,255,255,0.14)"
          />
          {/* Top lid pane */}
          <polygon
            points="40,14.5 61,23.5 40,32.5 19,23.5"
            fill="rgba(241,245,249,0.28)"
            stroke="rgba(255,255,255,0.68)"
            strokeWidth="0.75"
            strokeLinejoin="round"
          />
          {/* Pastel ribbon cross & faceted bow */}
          <polygon points="29,19.2 32.5,17.8 51,26 47.5,27.5" fill="#f3d1f4" opacity="0.9" />
          <polygon points="47.5,17.8 51,19.2 32.5,27.5 29,26" fill="#dfb1e6" opacity="0.9" />
          <polygon
            points="40,22 31,17.2 34.2,13.5 40,19.2"
            fill="#fbe4fc"
            stroke={EDGE_LIGHT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="40,22 49,17.2 45.8,13.5 40,19.2"
            fill="#dfaee6"
            stroke={EDGE_LIGHT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="40,18.8 42.2,21 40,23.2 37.8,21"
            fill="#ffffff"
            stroke={EDGE_LIGHT}
            strokeWidth="0.5"
          />
        </g>
      );

    /* 14b. Minimalist Saarinen Tulip Pedestal Table */
    case 'primitive_table_tulip':
      return (
        <g>
          <ellipse cx="40" cy="56.5" rx="18" ry="4" fill={SHADOW_FILL} />
          {/* Circular saucer base */}
          <ellipse
            cx="40"
            cy="54.2"
            rx="14"
            ry="3.4"
            fill="#cbd5e1"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
          />
          <ellipse
            cx="40"
            cy="53.1"
            rx="13.5"
            ry="3"
            fill="#eef2f7"
            stroke={EDGE_LIGHT}
            strokeWidth="0.55"
          />
          {/* Graceful pinched tulip pedestal stem (lit left + shaded right facets) */}
          <path
            d="M28.5,53 C33,50.8 36.8,44.5 37.5,36.5 C37.8,30.5 36.2,24.5 31.5,19.8 L40,21.5 L40,54.2 Z"
            fill="#f1f5f9"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <path
            d="M51.5,53 C47,50.8 43.2,44.5 42.5,36.5 C42.2,30.5 43.8,24.5 48.5,19.8 L40,21.5 L40,54.2 Z"
            fill="#cbd5e1"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          {/* Sleek beveled underside lip of tabletop */}
          <path
            d="M18.2,16.6 A21.8,6.4 0 0,0 61.8,16.6 L60.2,19 A20.2,5.6 0 0,1 19.8,19 Z"
            fill="#d5dde7"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Glossy white beveled circular tabletop */}
          <ellipse
            cx="40"
            cy="16.2"
            rx="21.8"
            ry="6.3"
            fill="#ffffff"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
          />
          {/* Soft glossy specular highlight streak */}
          <path
            d="M24,14.8 Q33,11.6 46.5,12.8"
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <path
            d="M36.8,24 C37.6,31 37.8,41 34,50"
            fill="none"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="0.75"
            strokeLinecap="round"
          />
        </g>
      );

    /* 14c. Tall Sleek Hourglass Bar Table */
    case 'primitive_table_hourglass':
      return (
        <g>
          <ellipse cx="40" cy="56.8" rx="16.5" ry="3.8" fill={SHADOW_FILL} />
          {/* Tall flared conical lower base (3 shaded facets) */}
          <polygon
            points="36.6,28.5 39.2,29.1 35,56.3 26.8,54.4"
            fill="#f1f5f9"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="39.2,29.1 41.8,29.1 45,56.3 35,56.3"
            fill="#e2e8f0"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="41.8,29.1 43.4,28.5 53.2,54.4 45,56.3"
            fill="#c4cedb"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          {/* Crisp bottom cone base arc */}
          <path
            d="M26.8,54.4 Q40,58.4 53.2,54.4"
            fill="none"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
          />
          {/* Inverted upper cone funnel */}
          <polygon
            points="25.5,16.8 40,19.4 39.2,29.1 36.6,28.5"
            fill="#e8eef5"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="40,19.4 54.5,16.8 43.4,28.5 39.2,29.1"
            fill="#c2ccd9"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          {/* Crisp waist collar seam line */}
          <path
            d="M36.3,28.4 Q40,29.9 43.7,28.4"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          {/* Thin tabletop edge band */}
          <path
            d="M20.5,13.8 A19.5,5.1 0 0,0 59.5,13.8 L59.5,15.6 A19.5,5.1 0 0,1 20.5,15.6 Z"
            fill="#d4dde8"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
          />
          {/* Crisp white circular tabletop */}
          <ellipse
            cx="40"
            cy="13.6"
            rx="19.5"
            ry="5.1"
            fill="#ffffff"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
          />
          <path
            d="M25.5,12.5 Q34,10 46.5,11"
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="0.95"
            strokeLinecap="round"
          />
        </g>
      );

    /* 14d. Ivory Twisted-Stem Tray Side Table */
    case 'primitive_table_twisted_tray':
      return (
        <g>
          <ellipse cx="40" cy="56.5" rx="17" ry="4" fill={SHADOW_FILL} />
          {/* Plump domed ivory bell base */}
          <path
            d="M26.5,53.8 C27.2,47.5 31.8,43.8 35.6,42.8 L40,43.8 L40,56.8 C34,56.8 28.2,55.8 26.5,53.8 Z"
            fill="#f5ede0"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <path
            d="M53.5,53.8 C52.8,47.5 48.2,43.8 44.4,42.8 L40,43.8 L40,56.8 C46,56.8 51.8,55.8 53.5,53.8 Z"
            fill="#d7c8b1"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <path
            d="M35.6,42.8 Q40,44.4 44.4,42.8"
            fill="none"
            stroke="#baa78d"
            strokeWidth="0.7"
          />
          {/* Braided / twisted spiral stem facets */}
          <polygon
            points="35.6,42.8 44.4,42.8 44.2,37.8 35.8,39.4"
            fill="#e5d7c1"
            stroke={EDGE_SOFT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <polygon
            points="35.6,42.8 40.6,40.4 44.2,37.8 39.2,38.4"
            fill="#fbf5ea"
            stroke={EDGE_LIGHT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <polygon
            points="35.8,39.4 44.2,37.8 44.2,32.6 35.8,34.4"
            fill="#d3c2a8"
            stroke={EDGE_SOFT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <polygon
            points="35.8,37.4 44.2,34.8 44.2,32.4 35.8,34.8"
            fill="#f9f2e4"
            stroke={EDGE_LIGHT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <polygon
            points="35.8,34.4 44.2,32.6 44.2,26.8 35.8,28.6"
            fill="#e2d3bc"
            stroke={EDGE_SOFT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <polygon
            points="35.8,32 44.2,29.3 44.2,26.8 35.8,29.3"
            fill="#fbf5ea"
            stroke={EDGE_LIGHT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          {/* Rimmed circular tray outer wall */}
          <path
            d="M21.5,21.5 A18.5,5.5 0 0,0 58.5,21.5 L58.5,25.2 A18.5,5.5 0 0,1 21.5,25.2 Z"
            fill="#dfd0b9"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
          />
          {/* Left-lit half highlight on outer tray wall */}
          <path
            d="M21.5,21.5 A18.5,5.5 0 0,0 40,27 L40,30.7 A18.5,5.5 0 0,1 21.5,25.2 Z"
            fill="#efe3d1"
            opacity="0.7"
          />
          {/* Top rim ring */}
          <ellipse
            cx="40"
            cy="21.5"
            rx="18.5"
            ry="5.5"
            fill="#fcf7ed"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
          />
          {/* Subtle recessed oval inner tray dish */}
          <ellipse
            cx="40"
            cy="21.8"
            rx="15.4"
            ry="4"
            fill="#e9dcc7"
            stroke="#cbb99e"
            strokeWidth="0.6"
          />
          <ellipse cx="40" cy="22.3" rx="14.2" ry="3.3" fill="#f3e8d7" />
        </g>
      );

    /* 14e. Warm Oak Nordic 3-Leg Bar Table with Mid-Height Shelf */
    case 'primitive_table_nordic_shelf':
      return (
        <g>
          <ellipse cx="40" cy="56.5" rx="19" ry="4.2" fill={SHADOW_FILL} />
          {/* Rear splayed tapered oak leg */}
          <polygon
            points="38.7,19.5 41.3,19.5 41,51.2 39,51.2"
            fill="#8f6036"
            stroke={EDGE_SOFT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          {/* Smaller circular mid-height oak shelf nestled between legs */}
          <path
            d="M28.5,38.2 A11.5,3.3 0 0,0 51.5,38.2 L51.5,40 A11.5,3.3 0 0,1 28.5,40 Z"
            fill="#a97443"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
          />
          <ellipse
            cx="40"
            cy="38.1"
            rx="11.5"
            ry="3.3"
            fill="#deb37d"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
          />
          {/* Front-left splayed tapered angled wooden leg */}
          <polygon
            points="31.2,19.5 34.4,20.2 26.8,55.5 24.4,54.8"
            fill="#d4a168"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="33.1,20 34.4,20.2 26.8,55.5 25.7,55.2"
            fill="#a87340"
          />
          {/* Front-right splayed tapered angled wooden leg */}
          <polygon
            points="45.6,20.2 48.8,19.5 55.6,54.8 53.2,55.5"
            fill="#b9834c"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <polygon
            points="47.4,19.8 48.8,19.5 55.6,54.8 54.4,55.2"
            fill="#936133"
          />
          {/* Round warm oak tabletop thickness rim */}
          <path
            d="M20.5,14.8 A19.5,5.5 0 0,0 59.5,14.8 L59.5,17.8 A19.5,5.5 0 0,1 20.5,17.8 Z"
            fill="#b37c47"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
          />
          <path
            d="M20.5,14.8 A19.5,5.5 0 0,0 40,20.3 L40,23.3 A19.5,5.5 0 0,1 20.5,17.8 Z"
            fill="#c9935b"
            opacity="0.7"
          />
          {/* Warm oak round top surface */}
          <ellipse
            cx="40"
            cy="14.7"
            rx="19.5"
            ry="5.5"
            fill="#e5bc86"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
          />
          {/* Subtle wood grain lines */}
          <path
            d="M26,14.4 Q38,12.2 52.5,13.8"
            fill="none"
            stroke="rgba(138,88,42,0.28)"
            strokeWidth="0.7"
          />
          <path
            d="M29,16.7 Q41,15.2 51,16.4"
            fill="none"
            stroke="rgba(138,88,42,0.22)"
            strokeWidth="0.65"
          />
        </g>
      );

    /* 14f. Honey-Brown Rubberwood Curved-Leg Vase Table */
    case 'primitive_table_curved_vase':
      return (
        <g>
          <ellipse cx="40" cy="56.6" rx="18" ry="4.2" fill={SHADOW_FILL} />
          {/* Rear inward-curving leg */}
          <path
            d="M38.6,21.5 Q39.4,35 38.7,51.2 L41.3,51.2 Q40.6,35 41.4,21.5 Z"
            fill="#784923"
            stroke={EDGE_SOFT}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          {/* Front-left graceful inward C-arc leg */}
          <path
            d="M27.6,20.2 C33.5,27.2 35.8,32.5 35.8,36.6 C35.8,41.6 31.8,47.8 24.4,54.4 L27.6,55.5 C34.8,48.5 38.8,42.2 38.8,36.6 C38.8,32 36.2,26.6 31,20.8 Z"
            fill="#c5884d"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          {/* Front-right graceful inward C-arc leg */}
          <path
            d="M52.4,20.2 C46.5,27.2 44.2,32.5 44.2,36.6 C44.2,41.6 48.2,47.8 55.6,54.4 L52.4,55.5 C45.2,48.5 41.2,42.2 41.2,36.6 C41.2,32 43.8,26.6 49,20.8 Z"
            fill="#a46935"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          {/* Center pinched waist collar */}
          <ellipse
            cx="40"
            cy="36.6"
            rx="4.6"
            ry="1.5"
            fill="#8d5527"
            stroke={EDGE_LIGHT}
            strokeWidth="0.55"
          />
          {/* Thick beveled rubberwood tabletop edge */}
          <path
            d="M20,16.4 A20,5.7 0 0,0 60,16.4 L58.8,20.2 A18.8,5.1 0 0,1 21.2,20.2 Z"
            fill="#9b602d"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <path
            d="M20,16.4 A20,5.7 0 0,0 40,22.1 L40,25.3 A18.8,5.1 0 0,1 21.2,20.2 Z"
            fill="#b6763f"
            opacity="0.72"
          />
          {/* Warm honey-brown beveled circular top */}
          <ellipse
            cx="40"
            cy="16.2"
            rx="20"
            ry="5.7"
            fill="#d4965b"
            stroke={EDGE_LIGHT}
            strokeWidth="0.7"
          />
          {/* Specular bevel rim highlight */}
          <path
            d="M25,14.8 Q36,11.6 51.5,13.4"
            fill="none"
            stroke="rgba(255,236,210,0.45)"
            strokeWidth="0.95"
            strokeLinecap="round"
          />
        </g>
      );

    /* 15. Floor Uplight Canister + Upward Beam Cone */
    case 'light_floor_uplight': {
      const beamGradId = `${uid}_uplight_beam`;
      return (
        <g>
          <defs>
            <linearGradient id={beamGradId} x1="40" y1="45" x2="40" y2="5" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffe599" stopOpacity="0.72" />
              <stop offset="55%" stopColor="#ffd175" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#ffd175" stopOpacity="0" />
            </linearGradient>
          </defs>
          <ellipse cx="40" cy="56" rx="16" ry="4" fill={SHADOW_FILL} />
          {/* Upward translucent beam cone */}
          <polygon points="33,44 16,6 64,6 47,44" fill={`url(#${beamGradId})`} />
          <polygon points="36.5,44 28,6 52,6 43.5,44" fill="rgba(255,244,200,0.22)" />
          {/* Low-poly matte-black canister body */}
          <FacetedCakeTier
            cx={40}
            yBottom={54}
            rx={11.5}
            ry={3.8}
            h={11}
            topColor="#2b2836"
            sideColors={['#464257', '#322f40', '#23202e', '#171520']}
            stroke={EDGE_SOFT}
          />
          {/* Glowing warm amber lens */}
          <polygon
            points="40,40.4 47.2,41.5 48.2,43 47.2,44.5 40,45.6 32.8,44.5 31.8,43 32.8,41.5"
            fill="#ffe594"
            stroke="#fff7d6"
            strokeWidth="0.75"
            strokeLinejoin="round"
          />
          <ellipse cx="40" cy="43" rx="4.5" ry="1.3" fill="#fffdf0" />
        </g>
      );
    }

    /* 16. Overhead Spotlight Head + Downward Volumetric Cone */
    case 'light_overhead_spot': {
      const spotGradId = `${uid}_spot_beam`;
      return (
        <g>
          <defs>
            <linearGradient id={spotGradId} x1="30" y1="20" x2="52" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffe8a3" stopOpacity="0.78" />
              <stop offset="60%" stopColor="#ffd278" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#ffd278" stopOpacity="0.06" />
            </linearGradient>
          </defs>
          {/* Warm lit floor pool */}
          <ellipse cx="52" cy="54.5" rx="20" ry="5" fill="rgba(255,220,130,0.24)" />
          <ellipse cx="52" cy="54.5" rx="11" ry="2.8" fill="rgba(255,242,194,0.34)" />
          {/* Downward volumetric spotlight cone */}
          <polygon points="29,22 36,16 71,53 33,55" fill={`url(#${spotGradId})`} />
          <polygon points="31,20.5 34.5,17.5 61,54 43,54.8" fill="rgba(255,248,215,0.18)" />
          {/* Ceiling yoke / mounting stem */}
          <polygon
            points="23,6 26,6 26,13 23,13"
            fill="#4b475c"
            stroke={EDGE_SOFT}
            strokeWidth="0.55"
          />
          {/* Low-poly angled spotlight head */}
          <polygon
            points="17,14 27,8 37,15.5 28,22.5"
            fill="#484459"
            stroke={EDGE_LIGHT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          <polygon
            points="17,14 28,22.5 26,25 15.5,17.5"
            fill="#282534"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          {/* Bright angled lens face */}
          <polygon
            points="28,22.5 37,15.5 35.5,19.5 26,25"
            fill="#fff4c4"
            stroke="#ffffff"
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    /* 17. Point Glow Faceted Polyhedron Orb */
    case 'light_point_glow':
      return (
        <g>
          <ellipse cx="40" cy="56" rx="14" ry="3.6" fill={SHADOW_FILL} />
          {/* Outer soft octagonal glow halo */}
          <polygon
            points="40,7 55,13 61,28 55,43 40,49 25,43 19,28 25,13"
            fill="rgba(255,222,138,0.12)"
            stroke="rgba(255,232,168,0.22)"
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Inner warm glow halo */}
          <polygon
            points="40,13 50.5,17.5 55,28 50.5,38.5 40,43 29.5,38.5 25,28 29.5,17.5"
            fill="rgba(255,230,156,0.24)"
            stroke="rgba(255,242,196,0.34)"
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          {/* Faceted polyhedron orb core */}
          <polygon
            points="40,17 48.5,24 40,28.5 31.5,24"
            fill="#fffbe6"
            stroke="#ffffff"
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          <polygon
            points="31.5,24 40,28.5 34.5,36 29.5,29"
            fill="#ffe596"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="48.5,24 50.5,29 45.5,36 40,28.5"
            fill="#f5be5b"
            stroke={EDGE_LIGHT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <polygon
            points="40,28.5 45.5,36 40,39 34.5,36"
            fill="#e5a442"
            stroke={EDGE_SOFT}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
        </g>
      );

    /* Fallback generic isometric low-poly cube */
    default:
      return (
        <g>
          <ellipse cx="40" cy="54" rx="18" ry="4.5" fill={SHADOW_FILL} />
          <polygon
            points="40,14 58,23 40,32 22,23"
            fill="#cbd5e1"
            stroke={EDGE_LIGHT}
            strokeWidth="0.65"
          />
          <polygon
            points="22,23 40,32 40,51 22,42"
            fill="#94a3b8"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
          />
          <polygon
            points="40,32 58,23 58,42 40,51"
            fill="#64748b"
            stroke={EDGE_SOFT}
            strokeWidth="0.65"
          />
        </g>
      );
  }
}

export default function CatalogPolygonPreview({
  itemId,
  palette = null,
  className = '',
}) {
  const uid = useId().replace(/:/g, '_');

  return (
    <svg
      viewBox="0 0 80 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {renderPreviewContent(itemId, palette, uid)}
    </svg>
  );
}
