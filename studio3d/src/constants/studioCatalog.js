/**
 * Flower2U Studio 3D — Unified Catalog, World Scale Helpers & Starter Templates
 * World Scale: 1 Three.js unit = 100 cm (1 meter). UI always displays cm / mm / degrees.
 */

export const CM_PER_METER = 100;

export function cmToM(cm) {
  return (Number(cm) || 0) / CM_PER_METER;
}

export function mToCm(m) {
  return (Number(m) || 0) * CM_PER_METER;
}

export function degToRad(deg) {
  return ((Number(deg) || 0) * Math.PI) / 180;
}

export function radToDeg(rad) {
  return ((Number(rad) || 0) * 180) / Math.PI;
}

export function roundCm(value, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) || 0) * factor) / factor;
}

export const ENVIRONMENT_PRESETS = {
  dark_studio: {
    id: 'dark_studio',
    label: 'สตูดิโอมืด (โชว์ไฟ)',
    backgroundColor: '#131015',
    floorColor: '#1b1720',
    gridMainColor: '#3a3145',
    gridSubColor: '#241e2b',
    ambientIntensity: 0.35,
    keyIntensity: 0.9,
    fogNear: 36,
    fogFar: 88,
  },
  bright_hall: {
    id: 'bright_hall',
    label: 'ห้องจัดงานสว่าง',
    backgroundColor: '#e7e4df',
    floorColor: '#d9d4cc',
    gridMainColor: '#b5afa6',
    gridSubColor: '#cbc6be',
    ambientIntensity: 0.95,
    keyIntensity: 1.1,
    fogNear: 40,
    fogFar: 94,
  },
  white_spec: {
    id: 'white_spec',
    label: 'พื้นขาว (ทำใบสเปก)',
    backgroundColor: '#f8fafc',
    floorColor: '#f1f5f9',
    gridMainColor: '#cbd5e1',
    gridSubColor: '#e2e8f0',
    ambientIntensity: 1.25,
    keyIntensity: 0.9,
    fogNear: 44,
    fogFar: 100,
  },
};

export const VENUE_SCENES = {
  none: {
    id: 'none',
    label: 'ปิดฉาก (เบาเครื่อง)',
    shortLabel: 'ปิดฉาก',
    subtitle: 'พื้นสตูดิโอเปล่า ประหยัดการ์ดจอ',
    swatch: '#1b1720',
  },
  hotel_ballroom: {
    id: 'hotel_ballroom',
    label: 'ห้องบอลรูมโรงแรม',
    shortLabel: 'บอลรูม',
    subtitle: 'ผนังคิ้วทอง พรมหรู โคมไฟเพดาน',
    swatch: '#3a2824',
  },
  mall_atrium: {
    id: 'mall_atrium',
    label: 'ลานอีเวนต์ห้าง',
    shortLabel: 'ลานห้าง',
    subtitle: 'พื้นหินขัด เสาไฟเส้น ชั้นลอยกระจก',
    swatch: '#384152',
  },
  minimal_gallery: {
    id: 'minimal_gallery',
    label: 'แกลเลอรีเรียบหรู',
    shortLabel: 'แกลเลอรี',
    subtitle: 'ห้องเรียบหรู สะอาดตา เด่นชิ้นงาน',
    swatch: '#312c3b',
  },
};

export const BOARD_MATERIALS = {
  foam: {
    id: 'foam',
    label: 'โฟมบอร์ด (PP Foam)',
    defaultThicknessMm: 10,
    roughness: 0.75,
    metalness: 0.02,
    defaultEdgeColor: '#f8fafc',
    rateKey: 'foamPerSqm',
  },
  futureboard: {
    id: 'futureboard',
    label: 'ฟิวเจอร์บอร์ด',
    defaultThicknessMm: 5,
    roughness: 0.45,
    metalness: 0.05,
    defaultEdgeColor: '#ffffff',
    rateKey: 'futureboardPerSqm',
  },
  acrylic_white: {
    id: 'acrylic_white',
    label: 'อะคริลิกทึบ',
    defaultThicknessMm: 5,
    roughness: 0.16,
    metalness: 0.08,
    defaultEdgeColor: '#ffffff',
    rateKey: 'acrylicWhitePerSqm',
  },
  acrylic_clear: {
    id: 'acrylic_clear',
    label: 'อะคริลิกใส',
    defaultThicknessMm: 5,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.48,
    defaultEdgeColor: '#e2e8f0',
    rateKey: 'acrylicClearPerSqm',
  },
  wood: {
    id: 'wood',
    label: 'พลาสวูด / ไม้',
    defaultThicknessMm: 15,
    roughness: 0.65,
    metalness: 0.02,
    defaultEdgeColor: '#d6bfa2',
    rateKey: 'woodPerSqm',
  },
};

export const BOARD_THICKNESS_OPTIONS = [3, 5, 10, 15, 20, 30, 50];

export const BOARD_STANDS = [
  { id: 'none', label: 'ไม่มีขาตั้ง (ตั้งอิสระ)' },
  { id: 'wood_easel', label: 'ขาตั้งไม้วางรูป (Easel)' },
  { id: 'metal_frame', label: 'โครงเหล็กฐานตั้งป้าย' },
  { id: 'cake_stick', label: 'ก้านปักบนเค้กเงิน' },
];

export const TABLE_SHAPE_IDS = [
  'table_tulip',
  'table_hourglass',
  'table_twisted_tray',
  'table_nordic_shelf',
  'table_curved_vase',
];

export function isTableShape(shape) {
  return typeof shape === 'string' && TABLE_SHAPE_IDS.includes(shape);
}

export const TABLE_PART_DEFAULTS = {
  table_tulip: {
    diameterCm: 60,
    heightCm: 73,
    topThicknessCm: 2.6,
    stemThicknessCm: 5.2,
    baseDiameterCm: 37,
    baseHeightCm: 10,
    baseContributesToHeight: true,
  },
  table_hourglass: {
    diameterCm: 60,
    heightCm: 100,
    topThicknessCm: 2.0,
    stemThicknessCm: 10.5,
    baseDiameterCm: 25,
    baseHeightCm: 68,
    baseContributesToHeight: true,
  },
  table_twisted_tray: {
    diameterCm: 38,
    heightCm: 57,
    topThicknessCm: 3.6,
    stemThicknessCm: 4.8,
    baseDiameterCm: 21.5,
    baseHeightCm: 12,
    baseContributesToHeight: true,
  },
  table_nordic_shelf: {
    diameterCm: 50,
    heightCm: 88,
    topThicknessCm: 2.4,
    stemThicknessCm: 3.6,
    baseDiameterCm: 42,
    baseHeightCm: 38,
    baseContributesToHeight: false,
  },
  table_curved_vase: {
    diameterCm: 45,
    heightCm: 74,
    topThicknessCm: 2.8,
    stemThicknessCm: 5.0,
    baseDiameterCm: 38,
    baseHeightCm: 41,
    baseContributesToHeight: false,
  },
};

export function resolveTablePartDimensions(shape, props = {}) {
  const clampNum = (v, min, max) => Math.min(max, Math.max(min, v));
  const def = TABLE_PART_DEFAULTS[shape] || TABLE_PART_DEFAULTS.table_tulip;
  const p = props && typeof props === 'object' ? props : {};

  const diameterCm = roundCm(clampNum(Number(p.diameterCm) || def.diameterCm, 20, 160), 1);
  const topThicknessCm = roundCm(
    clampNum(
      p.topThicknessCm != null && Number.isFinite(Number(p.topThicknessCm))
        ? Number(p.topThicknessCm)
        : def.topThicknessCm,
      1,
      10
    ),
    1
  );

  const baseDiameterCm = roundCm(
    clampNum(
      p.baseDiameterCm != null && Number.isFinite(Number(p.baseDiameterCm))
        ? Number(p.baseDiameterCm)
        : diameterCm * (def.baseDiameterCm / def.diameterCm),
      14,
      140
    ),
    1
  );

  const stemThicknessCm = roundCm(
    clampNum(
      p.stemThicknessCm != null && Number.isFinite(Number(p.stemThicknessCm))
        ? Number(p.stemThicknessCm)
        : diameterCm * (def.stemThicknessCm / def.diameterCm),
      2,
      28
    ),
    1
  );

  const baseContributesToHeight = Boolean(def.baseContributesToHeight);
  const hasExplicitLeg = p.legHeightCm != null && Number.isFinite(Number(p.legHeightCm));
  const hasExplicitBaseH = p.baseHeightCm != null && Number.isFinite(Number(p.baseHeightCm));
  const fallbackTotalH = clampNum(Number(p.heightCm) || def.heightCm, 25, 160);

  let heightCm;
  let legHeightCm;
  let baseHeightCm;

  if (baseContributesToHeight) {
    baseHeightCm = hasExplicitBaseH
      ? roundCm(clampNum(Number(p.baseHeightCm), 2, 110), 1)
      : roundCm(
          clampNum(
            fallbackTotalH * (def.baseHeightCm / def.heightCm),
            2,
            Math.max(2, fallbackTotalH - topThicknessCm - 10)
          ),
          1
        );

    if (hasExplicitLeg) {
      legHeightCm = roundCm(clampNum(Number(p.legHeightCm), 10, 140), 1);
      heightCm = roundCm(clampNum(baseHeightCm + legHeightCm + topThicknessCm, 20, 220), 1);
    } else {
      heightCm = roundCm(fallbackTotalH, 1);
      legHeightCm = roundCm(Math.max(10, heightCm - baseHeightCm - topThicknessCm), 1);
      heightCm = roundCm(Math.max(heightCm, baseHeightCm + legHeightCm + topThicknessCm), 1);
    }
  } else {
    if (hasExplicitLeg) {
      legHeightCm = roundCm(clampNum(Number(p.legHeightCm), 10, 140), 1);
      heightCm = roundCm(clampNum(legHeightCm + topThicknessCm, 20, 200), 1);
    } else {
      heightCm = roundCm(fallbackTotalH, 1);
      legHeightCm = roundCm(Math.max(10, heightCm - topThicknessCm), 1);
    }

    const maxBaseH = Math.max(12, legHeightCm - 8);
    baseHeightCm = hasExplicitBaseH
      ? roundCm(clampNum(Number(p.baseHeightCm), 10, maxBaseH), 1)
      : roundCm(clampNum(heightCm * (def.baseHeightCm / def.heightCm), 10, maxBaseH), 1);
  }

  return {
    diameterCm,
    heightCm,
    topThicknessCm,
    legHeightCm,
    stemThicknessCm,
    baseDiameterCm,
    baseHeightCm,
    baseContributesToHeight,
  };
}

export const SURFACE_FINISH_TYPES = [
  { id: 'glossy', label: 'สีพื้นมันวาว', shortLabel: 'มันวาว', roughness: 0.14, metalness: 0.04, clearcoat: 0.92, clearcoatRoughness: 0.08 },
  { id: 'matte', label: 'สีพื้นด้าน', shortLabel: 'ด้าน', roughness: 0.72, metalness: 0.02, clearcoat: 0.05, clearcoatRoughness: 0.45 },
  { id: 'wood', label: 'ลายไม้ธรรมชาติ', shortLabel: 'ลายไม้', roughness: 0.54, metalness: 0.02, clearcoat: 0.24, clearcoatRoughness: 0.34 },
  { id: 'marble', label: 'ลายหินอ่อน', shortLabel: 'หินอ่อน', roughness: 0.15, metalness: 0.04, clearcoat: 0.9, clearcoatRoughness: 0.08 },
];

export const SURFACE_FINISH_COLOR_PRESETS = {
  glossy: [
    { label: 'ขาวมุก', color: '#ffffff' },
    { label: 'ครีมมินิมอล', color: '#f5ece0' },
    { label: 'ดำเงา', color: '#1f2024' },
    { label: 'ชมพูพาสเทล', color: '#f4c8d4' },
    { label: 'ทองแชมเปญ', color: '#d4b483' },
    { label: 'เขียวเสจ', color: '#a8bda8' },
  ],
  matte: [
    { label: 'ขาวด้าน', color: '#f8fafc' },
    { label: 'ครีมเบจ', color: '#efe6d8' },
    { label: 'เทาอุ่น', color: '#9ca3af' },
    { label: 'ดำด้าน', color: '#27272a' },
    { label: 'ชมพูตุ่น', color: '#e7c2cb' },
    { label: 'น้ำตาลมอคค่า', color: '#8a6f5a' },
  ],
  wood: [
    { label: 'โอ๊คนอร์ดิก', color: '#d8b384' },
    { label: 'ไม้ยางพารา', color: '#c47a35' },
    { label: 'ไม้สักทอง', color: '#b88246' },
    { label: 'วอลนัทเข้ม', color: '#6b4423' },
    { label: 'ไวท์วอช', color: '#ebe3d5' },
    { label: 'ไม้ดำแอช', color: '#332e2b' },
  ],
  marble: [
    { label: 'ขาวคาร์รารา', color: '#f5f4f0' },
    { label: 'ครีมทราเวอร์ทีน', color: '#ede2d2' },
    { label: 'ชมพูโรส', color: '#f0d4dc' },
    { label: 'เทาหมอก', color: '#cfd3d9' },
    { label: 'เขียวมรกต', color: '#2d5446' },
    { label: 'ดำมาร์ควินา', color: '#1f2024' },
  ],
};

export const PRIMITIVE_SHAPES = [
  { id: 'carpet', label: 'พื้นพรมบูธ', defaultProps: { widthCm: 440, heightCm: 1.2, depthCm: 140, color: '#580F1B', trimColor: '#C99B68', showGoldBorder: true } },
  { id: 'box', label: 'แท่นวาง / โพเดียมสี่เหลี่ยม', defaultProps: { widthCm: 60, heightCm: 80, depthCm: 60, color: '#f5ece0', trimColor: '#C99B68', showGoldBorder: false } },
  { id: 'cylinder', label: 'แท่นทรงกระบอก / ก้อนโฟม', defaultProps: { diameterCm: 50, heightCm: 75, color: '#f5ece0', trimColor: '#C99B68', showGoldBorder: false } },
  { id: 'arch', label: 'ซุ้มโค้งโฟม (Arch)', defaultProps: { widthCm: 120, heightCm: 210, depthCm: 12, color: '#F5D7C0', trimColor: '#C99B68', showGoldBorder: true, hollowArch: false } },
  { id: 'wall_curve', label: 'ผนังโค้งฉากหลัง', defaultProps: { widthCm: 260, heightCm: 220, depthCm: 8, color: '#2b1820', trimColor: '#C99B68', showGoldBorder: false } },
  { id: 'acrylic_box', label: 'กล่องอะคริลิกใส', defaultProps: { widthCm: 48, heightCm: 52, depthCm: 48, color: '#ffffff', baseColor: '#ffffff', bowColor: '#f3d1f4' } },
  { id: 'table_tulip', label: 'โต๊ะกลมขาทิวลิป', defaultProps: { diameterCm: 60, heightCm: 73, color: '#ffffff', surfaceFinish: 'glossy', trimColor: '#C99B68', showGoldBorder: false } },
  { id: 'table_hourglass', label: 'โต๊ะบาร์ทรงกรวย', defaultProps: { diameterCm: 60, heightCm: 100, color: '#ffffff', surfaceFinish: 'glossy', trimColor: '#C99B68', showGoldBorder: false } },
  { id: 'table_twisted_tray', label: 'โต๊ะข้างเสาเกลียว', defaultProps: { diameterCm: 38, heightCm: 57, color: '#f9f7f2', surfaceFinish: 'glossy', trimColor: '#C99B68', showGoldBorder: false } },
  { id: 'table_nordic_shelf', label: 'โต๊ะบาร์ 3 ขา มีชั้นวาง', defaultProps: { diameterCm: 50, heightCm: 88, color: '#d8b384', surfaceFinish: 'wood', trimColor: '#C99B68', showGoldBorder: false } },
  { id: 'table_curved_vase', label: 'โต๊ะวางแจกันขาโค้ง', defaultProps: { diameterCm: 45, heightCm: 74, color: '#c47a35', surfaceFinish: 'wood', trimColor: '#C99B68', showGoldBorder: false } },
];

export const BANKNOTE_SPECS = {
  20: { denom: 20, label: 'แบงค์ 20 บาท', primary: '#2d8a4e', secondary: '#76c48f', accent: '#184d2b', rollDiameterCm: 2.3, noteHeightCm: 7.2 },
  50: { denom: 50, label: 'แบงค์ 50 บาท', primary: '#286bb4', secondary: '#82b6ed', accent: '#173f6e', rollDiameterCm: 2.3, noteHeightCm: 7.2 },
  100: { denom: 100, label: 'แบงค์ 100 บาท', primary: '#b54552', secondary: '#ebb0b7', accent: '#75252f', rollDiameterCm: 2.4, noteHeightCm: 7.2 },
  500: { denom: 500, label: 'แบงค์ 500 บาท', primary: '#7a4896', secondary: '#c9a6de', accent: '#4d2961', rollDiameterCm: 2.4, noteHeightCm: 7.2 },
  1000: { denom: 1000, label: 'แบงค์ 1,000 บาท', primary: '#8f7254', secondary: '#dbc7b0', accent: '#543f29', rollDiameterCm: 2.5, noteHeightCm: 7.2 },
};

export const CAKE_WRAP_TYPES = [
  { id: 'banknote_rolled', label: 'แบงค์ธนบัตรม้วนเรียงรอบวง' },
  { id: 'foam_solid', label: 'โฟมสีเรียบ' },
  { id: 'fabric', label: 'โฟมหุ้มผ้ากำมะหยี่/ซาติน' },
];

export const CAKE_TRIM_TYPES = [
  { id: 'none', label: 'ไม่มีขอบแต่ง' },
  { id: 'pearls', label: 'สายไข่มุก' },
  { id: 'pearl_curtain', label: 'ม่านไข่มุกห้อยระย้า' },
  { id: 'foam_balls', label: 'เม็ดโฟมกลม' },
];

export const FLORAL_SPECIES = [
  { id: 'mixed_luxury', label: 'ช่อผสมพรีเมียม (กุหลาบ+ไฮเดรนเยีย+ใบแซม)' },
  { id: 'rose', label: 'กุหลาบ (Rose)' },
  { id: 'hydrangea', label: 'ไฮเดรนเยีย (Hydrangea)' },
  { id: 'carnation', label: 'คาร์เนชัน (Carnation)' },
];

export const FLORAL_STYLES = [
  { id: 'corner_cluster', label: 'กอดอกไม้มุมฉาก/ฐานสแตนดี้' },
  { id: 'cascade_cluster', label: 'กอไล่ระดับข้างเค้กเงิน' },
  { id: 'garland', label: 'แนวยาวประดับฐาน/ซุ้ม' },
  { id: 'single_bloom', label: 'ดอกเดี่ยว / ช่อเล็กปักเค้ก' },
];

export const FLORAL_PALETTES = [
  { id: 'midnight_burgundy', name: 'Midnight Burgundy', primary: '#821A27', secondary: '#F5D7C0', accent: '#C99B68', leafColor: '#2f4a32' },
  { id: 'pastel_idol', name: 'Pastel Idol (ชมพู-ฟ้า)', primary: '#f4a8b8', secondary: '#7cb5e8', accent: '#fff4d6', leafColor: '#4b7a57' },
  { id: 'lavender_dream', name: 'Lavender Dream (ม่วง-ขาว)', primary: '#b584e8', secondary: '#f8f5ff', accent: '#e9c8f7', leafColor: '#4e7552' },
  { id: 'champagne_gold', name: 'Champagne Gold', primary: '#f3e5d0', secondary: '#d4af7a', accent: '#ffffff', leafColor: '#8d7b54' },
  { id: 'romantic_red', name: 'Romantic Red', primary: '#b91c1c', secondary: '#fecdd3', accent: '#fef3c7', leafColor: '#254a2d' },
  { id: 'sunset_peach', name: 'Sunset Peach', primary: '#fb923c', secondary: '#fde68a', accent: '#fff7ed', leafColor: '#3f6212' },
];

export const LIGHT_TYPES = [
  { id: 'floor_uplight', label: 'ไฟดวงกลมวางพื้นส่องขึ้น (Uplight)' },
  { id: 'overhead_spot', label: 'สปอตไลต์ส่องด้านบน (มีลำแสง)' },
  { id: 'point_glow', label: 'ไฟเสริมกระจายแสงนุ่ม (Fill Glow)' },
];

export const LIGHT_WATTAGE_SPECS = {
  overhead_spot: {
    minW: 5,
    maxW: 200,
    stepW: 5,
    defaultW: 50,
    lumensPerWatt: 90,
    coeff: 0.25,
    exp: 0.595,
    presets: [10, 20, 30, 50, 100, 150],
  },
  floor_uplight: {
    minW: 5,
    maxW: 150,
    stepW: 5,
    defaultW: 30,
    lumensPerWatt: 90,
    coeff: 0.22,
    exp: 0.58,
    presets: [10, 20, 30, 50, 100],
  },
  point_glow: {
    minW: 5,
    maxW: 150,
    stepW: 5,
    defaultW: 20,
    lumensPerWatt: 90,
    coeff: 0.22,
    exp: 0.58,
    presets: [10, 20, 30, 50, 100],
  },
  backlit_led: {
    minW: 5,
    maxW: 100,
    stepW: 1,
    defaultW: 24,
    lumensPerWatt: 80,
    coeff: 0.24,
    exp: 0.55,
    presets: [10, 15, 24, 36, 50],
  },
};

export function getLightWattSpec(lightType = 'floor_uplight') {
  return LIGHT_WATTAGE_SPECS[lightType] || LIGHT_WATTAGE_SPECS.floor_uplight;
}

export function wattsToIntensity(watts, lightType = 'floor_uplight') {
  const spec = getLightWattSpec(lightType);
  const w = Number(watts);
  if (!Number.isFinite(w) || w <= 0) return 0;
  const clamped = Math.min(spec.maxW * 1.5, w);
  return roundCm(spec.coeff * (clamped ** spec.exp), 2);
}

export function intensityToWatts(intensity, lightType = 'floor_uplight') {
  const spec = getLightWattSpec(lightType);
  const val = Number(intensity);
  if (!Number.isFinite(val) || val <= 0) return spec.minW;
  const raw = (val / spec.coeff) ** (1 / spec.exp);
  return Math.round(Math.min(spec.maxW, Math.max(spec.minW, raw)));
}

export function wattsToLumens(watts, lightType = 'floor_uplight') {
  const spec = getLightWattSpec(lightType);
  return Math.round(Math.max(0, Number(watts) || 0) * spec.lumensPerWatt);
}

export function resolveLightWatts(props = {}, lightType = null) {
  const type = lightType || props?.lightType || 'floor_uplight';
  const spec = getLightWattSpec(type);
  if (props?.watts != null && Number.isFinite(Number(props.watts)) && Number(props.watts) > 0) {
    return Math.round(Math.min(spec.maxW, Math.max(1, Number(props.watts))));
  }
  if (
    props?.intensity != null &&
    Number.isFinite(Number(props.intensity)) &&
    Number(props.intensity) > 0
  ) {
    return intensityToWatts(Number(props.intensity), type);
  }
  return spec.defaultW;
}

export const KELVIN_MIN = 1800;
export const KELVIN_MAX = 10000;
export const KELVIN_STEP = 100;

export function kelvinToHex(kelvin) {
  const k = Math.min(KELVIN_MAX, Math.max(KELVIN_MIN, Number(kelvin) || 3200));
  const temp = k / 100;
  let r;
  let g;
  let b;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
  } else {
    r = 329.698727446 * ((temp - 60) ** -0.1332047592);
    g = 288.1221695283 * ((temp - 60) ** -0.0755148492);
  }

  if (temp >= 66) {
    b = 255;
  } else if (temp <= 19) {
    b = 0;
  } else {
    b = 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  }

  const toHex = (ch) =>
    Math.round(Math.min(255, Math.max(0, ch)))
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function getKelvinLabel(kelvin) {
  const k = Number(kelvin) || 3200;
  if (k <= 2400) return 'แสงเทียน/ส้มทอง';
  if (k <= 3300) return 'วอร์มไวท์';
  if (k <= 4600) return 'คูลไวท์ (ขาวนวล)';
  if (k <= 5900) return 'เดย์ไลท์';
  if (k <= 7000) return 'ขาวสว่าง';
  return 'ขาวอมฟ้า';
}

export const KELVIN_PRESETS = [
  { kelvin: 2700, shortLabel: '2700K', label: 'วอร์มส้มนวล', color: kelvinToHex(2700) },
  { kelvin: 3000, shortLabel: '3000K', label: 'วอร์มไวท์', color: kelvinToHex(3000) },
  { kelvin: 4000, shortLabel: '4000K', label: 'คูลไวท์', color: kelvinToHex(4000) },
  { kelvin: 5600, shortLabel: '5600K', label: 'เดย์ไลท์', color: kelvinToHex(5600) },
  { kelvin: 6500, shortLabel: '6500K', label: 'ขาวสว่าง', color: kelvinToHex(6500) },
  { kelvin: 8000, shortLabel: '8000K', label: 'ขาวอมฟ้า', color: kelvinToHex(8000) },
];

export const RGB_LIGHT_PRESETS = [
  { id: 'pink', label: 'ชมพู', color: '#ff5ca8' },
  { id: 'rose_red', label: 'แดงสด', color: '#ff3b4e' },
  { id: 'purple', label: 'ม่วง', color: '#a855f7' },
  { id: 'blue', label: 'น้ำเงิน', color: '#3b82f6' },
  { id: 'cyan', label: 'ฟ้าไซอัน', color: '#22d3ee' },
  { id: 'emerald', label: 'เขียว', color: '#34d399' },
  { id: 'gold', label: 'ทอง', color: '#ffbe3d' },
  { id: 'peach', label: 'ส้มพีช', color: '#ff7b47' },
];

export function hslToHex(h, s = 100, l = 60) {
  const hue = (((Number(h) || 0) % 360) + 360) % 360;
  const sat = Math.min(100, Math.max(0, Number(s) || 0)) / 100;
  const lit = Math.min(100, Math.max(0, Number(l) || 0)) / 100;

  const c = (1 - Math.abs(2 * lit - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lit - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  const toHex = (ch) =>
    Math.round(Math.min(255, Math.max(0, (ch + m) * 255)))
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

export function hexToHsl(hex) {
  const raw = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
  let normalized = 'ff5ca8';
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    normalized = raw
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toLowerCase();
  } else if (/^[0-9a-f]{6}$/i.test(raw)) {
    normalized = raw.toLowerCase();
  }

  const r = parseInt(normalized.slice(0, 2), 16) / 255;
  const g = parseInt(normalized.slice(2, 4), 16) / 255;
  const b = parseInt(normalized.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }

  return {
    h: Math.round(((h % 360) + 360) % 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export const DEFAULT_PRICING_RATES = {
  foamPerSqm: 450,
  futureboardPerSqm: 350,
  acrylicWhitePerSqm: 1200,
  acrylicClearPerSqm: 1400,
  woodPerSqm: 850,
  carpetPerSqm: 180,
  primitivePerSqm: 420,
  cakeBasePerTier: 350,
  cakeRollFeePerNote: 8,
  cakeAcrylicBox: 450,
  floralCluster: 650,
  floralSingle: 85,
  lightFixture: 250,
  tableProp: 350,
};

export const EXPORT_ASPECT_RATIOS = [
  { id: '16:9', label: '16:9 แนวนอน (นำเสนอ)', width: 1920, height: 1080 },
  { id: '4:3', label: '4:3 มาตรฐาน', width: 1600, height: 1200 },
  { id: '1:1', label: '1:1 สี่เหลี่ยม (IG / LINE)', width: 1440, height: 1440 },
  { id: '9:16', label: '9:16 แนวตั้ง (สตอรี่)', width: 1080, height: 1920 },
];

let uidCounter = 1;
export function createObjectId(prefix = 'obj') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

/**
 * Factory helpers for every modular object type
 */
export function createPngBoardObject(overrides = {}) {
  const defaultBacklitLed = {
    enabled: false,
    color: '#ffbf80',
    watts: 24,
    intensity: wattsToIntensity(24, 'backlit_led'),
  };
  const ledOverride = overrides.props?.backlitLed;
  let backlitLed = defaultBacklitLed;
  if (ledOverride && typeof ledOverride === 'object') {
    const hasExplicitWatts =
      ledOverride.watts != null &&
      Number.isFinite(Number(ledOverride.watts)) &&
      Number(ledOverride.watts) > 0;
    const hasExplicitIntensity =
      ledOverride.intensity != null &&
      Number.isFinite(Number(ledOverride.intensity)) &&
      Number(ledOverride.intensity) > 0;
    const mergedWatts = hasExplicitWatts
      ? Math.round(Number(ledOverride.watts))
      : hasExplicitIntensity
        ? intensityToWatts(Number(ledOverride.intensity), 'backlit_led')
        : defaultBacklitLed.watts;
    const mergedIntensity = hasExplicitIntensity
      ? Number(ledOverride.intensity)
      : wattsToIntensity(mergedWatts, 'backlit_led');
    backlitLed = {
      ...defaultBacklitLed,
      ...ledOverride,
      watts: mergedWatts,
      intensity: mergedIntensity,
    };
  }
  const props = {
    widthCm: 100,
    heightCm: 190,
    thicknessMm: 10,
    materialType: 'foam',
    edgeColor: '#f8fafc',
    backColor: '#1e1b24',
    placeholderColor: '#3a2230',
    placeholderLabel: 'อัปโหลดรูป PNG หลังใส',
    standType: 'none',
    isPlaceholder: true,
    asset: null,
    ...(overrides.props || {}),
    backlitLed,
  };
  return {
    id: overrides.id || createObjectId('board'),
    type: 'png_board',
    name: overrides.name || 'แผ่นไดคัท PNG',
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    positionCm: overrides.positionCm || [0, 0, 0],
    rotationDeg: overrides.rotationDeg || [0, 0, 0],
    props,
  };
}

export function createMoneyCakeObject(overrides = {}) {
  const defaultTiers = [
    { diameterCm: 36, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'pearls', ribbonEnabled: true, ribbonColor: '#f4c2c2' },
    { diameterCm: 26, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'pearls', ribbonEnabled: true, ribbonColor: '#f4c2c2' },
  ];
  return {
    id: overrides.id || createObjectId('cake'),
    type: 'money_cake',
    name: overrides.name || 'เค้กเงิน 2 ชั้น',
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    positionCm: overrides.positionCm || [0, 0, 0],
    rotationDeg: overrides.rotationDeg || [0, 0, 0],
    props: {
      tiers: overrides.props?.tiers || defaultTiers,
      acrylicBox: {
        enabled: true,
        paddingCm: 6,
        heightExtraCm: 20,
        baseColor: '#ffffff',
        bowColor: '#f0c4f8',
        ...(overrides.props?.acrylicBox || {}),
      },
    },
  };
}

export function createPrimitiveObject(shape = 'box', overrides = {}) {
  const preset = PRIMITIVE_SHAPES.find((s) => s.id === shape) || PRIMITIVE_SHAPES[1];
  return {
    id: overrides.id || createObjectId('prim'),
    type: 'primitive',
    name: overrides.name || preset.label,
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    positionCm: overrides.positionCm || [0, 0, 0],
    rotationDeg: overrides.rotationDeg || [0, 0, 0],
    props: {
      shape,
      ...preset.defaultProps,
      ...(overrides.props || {}),
    },
  };
}

export function createFloralObject(overrides = {}) {
  const palette = FLORAL_PALETTES[0];
  return {
    id: overrides.id || createObjectId('floral'),
    type: 'floral',
    name: overrides.name || 'กอดอกไม้ 3D',
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    positionCm: overrides.positionCm || [0, 0, 40],
    rotationDeg: overrides.rotationDeg || [0, 0, 0],
    props: {
      species: 'mixed_luxury',
      style: 'corner_cluster',
      widthCm: 55,
      heightCm: 48,
      depthCm: 42,
      bloomCount: 28,
      bloomScale: 1.0,
      seed: Math.floor(Math.random() * 9000) + 1000,
      primaryColor: palette.primary,
      secondaryColor: palette.secondary,
      accentColor: palette.accent,
      leafColor: palette.leafColor,
      customGlbUrl: null,
      ...(overrides.props || {}),
    },
  };
}

export function createLightObject(lightType = 'floor_uplight', overrides = {}) {
  const isSpot = lightType === 'overhead_spot';
  const spec = getLightWattSpec(lightType);
  const overrideProps = overrides.props || {};
  const hasExplicitWatts =
    overrideProps.watts != null &&
    Number.isFinite(Number(overrideProps.watts)) &&
    Number(overrideProps.watts) > 0;
  const hasExplicitIntensity =
    overrideProps.intensity != null &&
    Number.isFinite(Number(overrideProps.intensity)) &&
    Number(overrideProps.intensity) > 0;
  const resolvedWatts = hasExplicitWatts
    ? Math.round(Number(overrideProps.watts))
    : hasExplicitIntensity
      ? intensityToWatts(Number(overrideProps.intensity), lightType)
      : spec.defaultW;
  const resolvedIntensity =
    hasExplicitIntensity && !hasExplicitWatts
      ? Number(overrideProps.intensity)
      : wattsToIntensity(resolvedWatts, lightType);

  return {
    id: overrides.id || createObjectId('light'),
    type: 'light',
    name: overrides.name || (isSpot ? 'ไฟสปอตไลต์บน' : lightType === 'point_glow' ? 'ไฟเสริม' : 'ไฟพื้นส่องขึ้น'),
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    positionCm: overrides.positionCm || (isSpot ? [0, 320, 140] : [0, 0, 50]),
    rotationDeg: overrides.rotationDeg || [0, 0, 0],
    props: {
      lightType,
      color: isSpot ? '#ffdfb3' : '#ffd296',
      kelvin: 3200,
      angleDeg: isSpot ? 34 : 52,
      distanceCm: isSpot ? 650 : 320,
      showCone: isSpot,
      targetCm: [0, 110, -40],
      ...overrideProps,
      watts: resolvedWatts,
      intensity: resolvedIntensity,
    },
  };
}

/**
 * Starter Showcase Templates matching the shop's real work (Backdrop, Money Cake Gift Box, Giant Cake + Booth Combo)
 */
export function buildStarterTemplate(templateId = 'midnight_backdrop') {
  if (templateId === 'blank_studio') {
    return {
      meta: { sceneCode: '0001', title: 'โปรเจกต์สตูดิโอ 3D ใหม่', linkedProjectId: null, unit: 'cm', updatedAt: new Date().toISOString() },
      environment: { preset: 'dark_studio', venueScene: 'none', showGrid: true, showDimensions: true, showHumanRef: false, humanHeightCm: 168 },
      colorPalette: ['#821A27', '#F5D7C0', '#C99B68', '#1D1717'],
      objects: [
        createPrimitiveObject('carpet', { id: 'tpl_carpet', name: 'พื้นพรมบูธ', positionCm: [0, 0, 0] }),
        createLightObject('overhead_spot', { id: 'tpl_spot_l', name: 'สปอตไลต์ซ้าย', positionCm: [-150, 330, 160], props: { targetCm: [-50, 110, -30], color: '#ffe3bd', watts: 50, showCone: true } }),
        createLightObject('overhead_spot', { id: 'tpl_spot_r', name: 'สปอตไลต์ขวา', positionCm: [150, 330, 160], props: { targetCm: [50, 110, -30], color: '#ffe3bd', watts: 50, showCone: true } }),
      ],
    };
  }

  if (templateId === 'money_cake_giftbox') {
    return {
      meta: { sceneCode: '0002', title: 'เค้กเงิน 2 ชั้น กล่องอะคริลิกใส', linkedProjectId: null, unit: 'cm', updatedAt: new Date().toISOString() },
      environment: { preset: 'bright_hall', venueScene: 'none', showGrid: true, showDimensions: true, showHumanRef: false, humanHeightCm: 165 },
      colorPalette: ['#b584e8', '#f8f5ff', '#b54552', '#e9c8f7'],
      objects: [
        createMoneyCakeObject({
          id: 'cake_gift_01',
          name: 'เค้กเงินแบงค์ 100 (2 ชั้น + กล่องใส)',
          positionCm: [0, 0, 0],
          props: {
            tiers: [
              { diameterCm: 36, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#e9c8f7', trimTop: 'pearls', ribbonEnabled: true, ribbonColor: '#f5cde0' },
              { diameterCm: 26, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#e9c8f7', trimTop: 'pearls', ribbonEnabled: true, ribbonColor: '#f5cde0' },
            ],
            acrylicBox: { enabled: true, paddingCm: 6, heightExtraCm: 24, baseColor: '#ffffff', bowColor: '#e8bdf6' },
          },
        }),
        createPngBoardObject({
          id: 'cake_topper_main',
          name: 'ป้ายปักด้านบนเค้ก (PNG)',
          positionCm: [0, 30, -2],
          props: {
            widthCm: 24,
            heightCm: 20,
            thicknessMm: 5,
            materialType: 'foam',
            standType: 'cake_stick',
            placeholderColor: '#6d28d9',
            placeholderLabel: 'ป้ายหัวเค้ก (PNG)',
            edgeColor: '#ffffff',
          },
        }),
        createPngBoardObject({
          id: 'cake_front_tag',
          name: 'ป้ายชื่อหน้าเค้ก (PNG)',
          positionCm: [0, 4.5, 19.6],
          props: {
            widthCm: 20,
            heightCm: 8,
            thicknessMm: 5,
            materialType: 'foam',
            standType: 'none',
            placeholderColor: '#4c1d95',
            placeholderLabel: 'FANTASY',
            edgeColor: '#ffffff',
          },
        }),
        createFloralObject({
          id: 'cake_floral_l',
          name: 'ดอกไม้ข้างเค้กซ้าย',
          positionCm: [-17, 15, 6],
          props: {
            species: 'hydrangea',
            style: 'single_bloom',
            widthCm: 16,
            heightCm: 16,
            depthCm: 14,
            bloomCount: 16,
            bloomScale: 0.65,
            seed: 4101,
            primaryColor: '#b584e8',
            secondaryColor: '#f8f5ff',
            accentColor: '#e9c8f7',
            leafColor: '#4e7552',
          },
        }),
        createFloralObject({
          id: 'cake_floral_r',
          name: 'ดอกไม้ข้างเค้กขวา',
          positionCm: [17, 15, 6],
          props: {
            species: 'hydrangea',
            style: 'single_bloom',
            widthCm: 16,
            heightCm: 16,
            depthCm: 14,
            bloomCount: 16,
            bloomScale: 0.65,
            seed: 4102,
            primaryColor: '#b584e8',
            secondaryColor: '#f8f5ff',
            accentColor: '#e9c8f7',
            leafColor: '#4e7552',
          },
        }),
        createLightObject('overhead_spot', { id: 'gift_spot', name: 'ไฟสตูดิโอหลัก', positionCm: [40, 180, 120], props: { targetCm: [0, 22, 0], color: '#fff7eb', watts: 30, showCone: false } }),
      ],
    };
  }

  if (templateId === 'combo_giant_cake_booth') {
    return {
      meta: { sceneCode: '0003', title: 'บูธ Backdrop + เค้กเงินยักษ์ 6 ชั้น', linkedProjectId: null, unit: 'cm', updatedAt: new Date().toISOString() },
      environment: { preset: 'dark_studio', venueScene: 'none', showGrid: true, showDimensions: true, showHumanRef: true, humanHeightCm: 168 },
      colorPalette: ['#f4a8b8', '#7cb5e8', '#fff4d6', '#b54552'],
      objects: [
        createPrimitiveObject('carpet', { id: 'combo_carpet', name: 'พื้นพรมงาน', positionCm: [0, 0, 0], props: { widthCm: 420, heightCm: 1.5, depthCm: 160, color: '#2b2433', trimColor: '#f4a8b8', showGoldBorder: true } }),
        createPngBoardObject({
          id: 'combo_backdrop',
          name: 'ฉากหลัง Backdrop (400×240)',
          positionCm: [0, 0, -55],
          props: {
            widthCm: 400,
            heightCm: 240,
            thicknessMm: 10,
            materialType: 'foam',
            standType: 'none',
            placeholderColor: '#312338',
            placeholderLabel: 'ฉากหลังหลัก 400×240 cm (อัปโหลด PNG)',
            edgeColor: '#fff4d6',
            backlitLed: { enabled: true, color: '#ffd1dc', watts: 24, intensity: wattsToIntensity(24, 'backlit_led') },
          },
        }),
        createMoneyCakeObject({
          id: 'combo_giant_cake',
          name: 'เค้กเงินยักษ์ 6 ชั้น (แบงค์ 100)',
          positionCm: [0, 0, 15],
          props: {
            tiers: [
              { diameterCm: 92, heightCm: 26, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'foam_balls', ribbonEnabled: true, ribbonColor: '#f4a8b8' },
              { diameterCm: 78, heightCm: 26, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'pearl_curtain', ribbonEnabled: true, ribbonColor: '#f4a8b8' },
              { diameterCm: 64, heightCm: 26, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'pearl_curtain', ribbonEnabled: true, ribbonColor: '#f4a8b8' },
              { diameterCm: 50, heightCm: 24, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'pearls', ribbonEnabled: true, ribbonColor: '#f4a8b8' },
              { diameterCm: 38, heightCm: 22, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'pearls', ribbonEnabled: true, ribbonColor: '#f4a8b8' },
              { diameterCm: 26, heightCm: 20, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#f8d7da', trimTop: 'pearls', ribbonEnabled: false, ribbonColor: '#f4a8b8' },
            ],
            acrylicBox: { enabled: false, paddingCm: 6, heightExtraCm: 20, baseColor: '#ffffff', bowColor: '#f4a8b8' },
          },
        }),
        createPngBoardObject({
          id: 'combo_cake_topper',
          name: 'ป้ายเลข 25 บนยอดเค้ก',
          positionCm: [0, 144, 15],
          props: { widthCm: 36, heightCm: 28, thicknessMm: 5, materialType: 'foam', standType: 'cake_stick', placeholderColor: '#f472b6', placeholderLabel: '25 ♥', edgeColor: '#ffffff' },
        }),
        createFloralObject({
          id: 'combo_cascade_l',
          name: 'กอดอกไม้ไล่ระดับซ้าย',
          positionCm: [-46, 0, 32],
          props: {
            species: 'mixed_luxury',
            style: 'cascade_cluster',
            widthCm: 55,
            heightCm: 115,
            depthCm: 48,
            bloomCount: 46,
            bloomScale: 1.05,
            seed: 5501,
            primaryColor: '#f4a8b8',
            secondaryColor: '#7cb5e8',
            accentColor: '#fff4d6',
            leafColor: '#4b7a57',
          },
        }),
        createFloralObject({
          id: 'combo_cascade_r',
          name: 'กอดอกไม้ไล่ระดับขวา',
          positionCm: [46, 0, 32],
          props: {
            species: 'mixed_luxury',
            style: 'cascade_cluster',
            widthCm: 55,
            heightCm: 115,
            depthCm: 48,
            bloomCount: 46,
            bloomScale: 1.05,
            seed: 5502,
            primaryColor: '#f4a8b8',
            secondaryColor: '#7cb5e8',
            accentColor: '#fff4d6',
            leafColor: '#4b7a57',
          },
        }),
        createLightObject('overhead_spot', { id: 'combo_spot_l', name: 'สปอตไลต์ซ้าย', positionCm: [-160, 340, 170], props: { targetCm: [0, 110, 0], color: '#ffe8d6', watts: 50, showCone: true } }),
        createLightObject('overhead_spot', { id: 'combo_spot_r', name: 'สปอตไลต์ขวา', positionCm: [160, 340, 170], props: { targetCm: [0, 110, 0], color: '#ffe8d6', watts: 50, showCone: true } }),
        createLightObject('floor_uplight', { id: 'combo_up_l', name: 'ไฟพื้นซ้าย', positionCm: [-120, 0, 58], props: { color: '#ffd9b3', watts: 30 } }),
        createLightObject('floor_uplight', { id: 'combo_up_r', name: 'ไฟพื้นขวา', positionCm: [120, 0, 58], props: { color: '#ffd9b3', watts: 30 } }),
      ],
    };
  }

  // Default: Midnight Backdrop Booth matching Reference Images 1–6
  return {
    meta: { sceneCode: '0001', title: 'Backdrop บูธวันเกิด (400×240 cm)', linkedProjectId: null, unit: 'cm', updatedAt: new Date().toISOString() },
    environment: { preset: 'dark_studio', venueScene: 'none', showGrid: true, showDimensions: true, showHumanRef: false, humanHeightCm: 170 },
    colorPalette: ['#580F1B', '#821A27', '#F5D7C0', '#C99B68'],
    objects: [
      createPrimitiveObject('carpet', {
        id: 'booth_carpet',
        name: 'พื้นพรมบูธ (440×140 cm)',
        positionCm: [0, 0, 0],
        props: { widthCm: 440, heightCm: 1.5, depthCm: 140, color: '#580F1B', trimColor: '#C99B68', showGoldBorder: true },
      }),
      createPngBoardObject({
        id: 'booth_backdrop_main',
        name: 'ฉากหลัง Backdrop หลัก',
        positionCm: [0, 0, -55],
        props: {
          widthCm: 400,
          heightCm: 240,
          thicknessMm: 10,
          materialType: 'foam',
          edgeColor: '#F5D7C0',
          backColor: '#1D1717',
          placeholderColor: '#261419',
          placeholderLabel: 'ฉากหลัง Backdrop 400×240 cm (กดอัปโหลด PNG)',
          standType: 'none',
          backlitLed: { enabled: true, color: '#ffbf80', watts: 24, intensity: wattsToIntensity(24, 'backlit_led') },
        },
      }),
      createPngBoardObject({
        id: 'booth_wave_front',
        name: 'เลเยอร์คลื่นด้านหน้า',
        positionCm: [0, 0, -28],
        props: {
          widthCm: 380,
          heightCm: 68,
          thicknessMm: 10,
          materialType: 'foam',
          edgeColor: '#F5D7C0',
          backColor: '#1D1717',
          placeholderColor: '#6e1622',
          placeholderLabel: 'แผ่นคลื่นซ้อนหน้า 380×68 cm',
          standType: 'none',
          backlitLed: { enabled: false, color: '#ffbf80', watts: 15, intensity: wattsToIntensity(15, 'backlit_led') },
        },
      }),
      createPngBoardObject({
        id: 'booth_standee_left',
        name: 'สแตนดี้ศิลปินซ้าย',
        positionCm: [-148, 0, 28],
        rotationDeg: [0, 14, 0],
        props: {
          widthCm: 100,
          heightCm: 190,
          thicknessMm: 10,
          materialType: 'foam',
          edgeColor: '#F5D7C0',
          backColor: '#1D1717',
          placeholderColor: '#821A27',
          placeholderLabel: 'สแตนดี้ซ้าย 100×190 cm',
          standType: 'none',
        },
      }),
      createPrimitiveObject('arch', {
        id: 'booth_arch_right',
        name: 'ซุ้มโค้งแขวนรูปขวา',
        positionCm: [148, 0, 28],
        rotationDeg: [0, -14, 0],
        props: { widthCm: 120, heightCm: 190, depthCm: 10, color: '#F5D7C0', trimColor: '#C99B68', showGoldBorder: true, hollowArch: true },
      }),
      createPngBoardObject({
        id: 'booth_easel_a2',
        name: 'ป้ายขาตั้งไม้วางรูป A2',
        positionCm: [-68, 0, 42],
        rotationDeg: [0, 8, 0],
        props: {
          widthCm: 42,
          heightCm: 60,
          thicknessMm: 5,
          materialType: 'futureboard',
          edgeColor: '#ffffff',
          backColor: '#2d1c1e',
          placeholderColor: '#580F1B',
          placeholderLabel: 'ป้าย A2 (42×60)',
          standType: 'wood_easel',
        },
      }),
      createFloralObject({
        id: 'booth_floral_l1',
        name: 'ดอกไม้ฐานสแตนดี้ซ้าย',
        positionCm: [-188, 0, 46],
        props: {
          species: 'mixed_luxury',
          style: 'corner_cluster',
          widthCm: 52,
          heightCm: 44,
          depthCm: 38,
          bloomCount: 26,
          bloomScale: 0.95,
          seed: 1024,
          primaryColor: '#821A27',
          secondaryColor: '#F5D7C0',
          accentColor: '#C99B68',
          leafColor: '#3b4f34',
        },
      }),
      createFloralObject({
        id: 'booth_floral_r1',
        name: 'ดอกไม้ฐานซุ้มขวา',
        positionCm: [188, 0, 46],
        props: {
          species: 'mixed_luxury',
          style: 'corner_cluster',
          widthCm: 52,
          heightCm: 44,
          depthCm: 38,
          bloomCount: 26,
          bloomScale: 0.95,
          seed: 2048,
          primaryColor: '#821A27',
          secondaryColor: '#F5D7C0',
          accentColor: '#C99B68',
          leafColor: '#3b4f34',
        },
      }),
      createLightObject('overhead_spot', { id: 'booth_spot_l', name: 'สปอตไลต์บนซ้าย', positionCm: [-155, 340, 175], props: { targetCm: [-55, 120, -45], color: '#ffe1b8', watts: 50, angleDeg: 34, showCone: true } }),
      createLightObject('overhead_spot', { id: 'booth_spot_r', name: 'สปอตไลต์บนขวา', positionCm: [155, 340, 175], props: { targetCm: [55, 120, -45], color: '#ffe1b8', watts: 50, angleDeg: 34, showCone: true } }),
      createLightObject('floor_uplight', { id: 'booth_up_1', name: 'ไฟพื้นซ้ายหน้า', positionCm: [-165, 0, 56], props: { color: '#ffcf91', watts: 30 } }),
      createLightObject('floor_uplight', { id: 'booth_up_2', name: 'ไฟพื้นกลางซ้าย', positionCm: [-85, 0, -10], props: { color: '#ffcf91', watts: 30 } }),
      createLightObject('floor_uplight', { id: 'booth_up_3', name: 'ไฟพื้นกลางขวา', positionCm: [85, 0, -10], props: { color: '#ffcf91', watts: 30 } }),
      createLightObject('floor_uplight', { id: 'booth_up_4', name: 'ไฟพื้นขวาหน้า', positionCm: [165, 0, 56], props: { color: '#ffcf91', watts: 30 } }),
    ],
  };
}
