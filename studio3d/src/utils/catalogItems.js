/**
 * Flower2U Studio 3D — Shared Catalog Items, Drag-and-Drop Metadata & Object Builders
 * Single source of truth for click-to-add and drag-onto-3D-floor catalog actions.
 */

import {
  PRIMITIVE_SHAPES,
  createPngBoardObject,
  createMoneyCakeObject,
  createFloralObject,
  createPrimitiveObject,
  createLightObject,
  roundCm,
} from '../constants/studioCatalog.js';

export const CATALOG_DRAG_MIME = 'application/x-flower2u-catalog';

let activeCatalogDrag = null;

export function setActiveCatalogDrag(itemMeta) {
  activeCatalogDrag = itemMeta || null;
  return activeCatalogDrag;
}

export function getActiveCatalogDrag() {
  return activeCatalogDrag;
}

export function clearActiveCatalogDrag() {
  activeCatalogDrag = null;
}

export const PLACEHOLDER_BOARD_ITEM = {
  id: 'placeholder_board',
  label: 'วางแผ่นร่างเปล่า',
  shortLabel: 'แผ่นร่างเปล่า',
  desc: 'ใส่รูป PNG ทีหลัง',
  category: 'board',
};

export const CAKE_CATALOG_ITEMS = [
  {
    id: 'cake_gift_2tier',
    label: 'เค้กเงินกล่องใส (2 ชั้น)',
    shortLabel: 'เค้กกล่องใส 2 ชั้น',
    desc: 'แบงค์ 100 ม้วน + กล่องอะคริลิกผูกโบว์',
    category: 'cake',
  },
  {
    id: 'cake_giant_5tier',
    label: 'เค้กเงินยักษ์ (5 ชั้น)',
    shortLabel: 'เค้กยักษ์ 5 ชั้น',
    desc: 'ฐานกว้าง 84 ซม. สูงสง่าสำหรับตั้งหน้าบูธ',
    category: 'cake',
  },
  {
    id: 'cake_foam_3tier',
    label: 'เค้กโฟมเปล่า (3 ชั้น)',
    shortLabel: 'เค้กโฟม 3 ชั้น',
    desc: 'ปรับแต่งสีโฟม หุ้มผ้า หรือเปลี่ยนเป็นแบงค์ได้',
    category: 'cake',
  },
];

export const FLORAL_CATALOG_ITEMS = [
  {
    id: 'floral_corner_cluster',
    style: 'corner_cluster',
    label: 'กอมุมฉาก',
    shortLabel: 'กอมุมฉาก',
    desc: 'ฐานสแตนดี้ / มุมฉาก',
    category: 'floral',
  },
  {
    id: 'floral_cascade_cluster',
    style: 'cascade_cluster',
    label: 'กอไล่ระดับเค้ก',
    shortLabel: 'กอไล่ระดับ',
    desc: 'โอบข้างเค้กเงินสูง',
    category: 'floral',
  },
  {
    id: 'floral_garland',
    style: 'garland',
    label: 'แนวยาวฐานฉาก',
    shortLabel: 'แนวยาวฐานฉาก',
    desc: 'เรียงประดับฐาน/ซุ้ม',
    category: 'floral',
  },
  {
    id: 'floral_single_bloom',
    style: 'single_bloom',
    label: 'ช่อเล็กปักเค้ก',
    shortLabel: 'ช่อเล็กปักเค้ก',
    desc: 'แต่งขอบ/ยอดเค้ก',
    category: 'floral',
  },
];

export const PRIMITIVE_CATALOG_ITEMS = [
  {
    id: 'primitive_carpet',
    shapeId: 'carpet',
    label: 'พื้นพรม',
    shortLabel: 'พื้นพรม',
    desc: 'พรมปูพื้นบูธขอบทอง',
    category: 'primitive',
  },
  {
    id: 'primitive_arch',
    shapeId: 'arch',
    label: 'ซุ้มโค้ง',
    shortLabel: 'ซุ้มโค้ง',
    desc: 'ซุ้มโค้งโฟมฉากหลัง',
    category: 'primitive',
  },
  {
    id: 'primitive_box',
    shapeId: 'box',
    label: 'แท่นวาง/โพเดียม',
    shortLabel: 'แท่นวาง',
    desc: 'โพเดียมสี่เหลี่ยมวางของ',
    category: 'primitive',
  },
  {
    id: 'primitive_cylinder',
    shapeId: 'cylinder',
    label: 'ก้อนโฟมทรงกระบอก',
    shortLabel: 'แท่นทรงกระบอก',
    desc: 'แท่นทรงกระบอกวางเค้ก',
    category: 'primitive',
  },
  {
    id: 'primitive_wall_curve',
    shapeId: 'wall_curve',
    label: 'ผนังโค้ง',
    shortLabel: 'ผนังโค้ง',
    desc: 'ฉากผนังโค้งโอบเวที',
    category: 'primitive',
  },
  {
    id: 'primitive_acrylic_box',
    shapeId: 'acrylic_box',
    label: 'กล่องอะคริลิกใส',
    shortLabel: 'กล่องอะคริลิก',
    desc: 'กล่องครอบใสฐานขาวผูกโบว์',
    category: 'primitive',
  },
];

export const TABLE_CATALOG_ITEMS = [
  {
    id: 'primitive_table_tulip',
    shapeId: 'table_tulip',
    label: 'โต๊ะกลมขาทิวลิป',
    shortLabel: 'โต๊ะขาทิวลิป',
    desc: 'Ø60×73 ซม. ทรงทิวลิปมินิมอล',
    category: 'table',
  },
  {
    id: 'primitive_table_hourglass',
    shapeId: 'table_hourglass',
    label: 'โต๊ะบาร์ทรงกรวย',
    shortLabel: 'โต๊ะบาร์กรวย',
    desc: 'Ø60×100 ซม. ทรงนาฬิกาทรายสูง',
    category: 'table',
  },
  {
    id: 'primitive_table_twisted_tray',
    shapeId: 'table_twisted_tray',
    label: 'โต๊ะข้างเสาเกลียว',
    shortLabel: 'โต๊ะเสาเกลียว',
    desc: 'Ø38×57 ซม. ถาดมีขอบ + เสาเกลียว',
    category: 'table',
  },
  {
    id: 'primitive_table_nordic_shelf',
    shapeId: 'table_nordic_shelf',
    label: 'โต๊ะบาร์ 3 ขา มีชั้นวาง',
    shortLabel: 'โต๊ะบาร์ 3 ขา',
    desc: 'Ø50×88 ซม. สไตล์นอร์ดิกมีชั้นล่าง',
    category: 'table',
  },
  {
    id: 'primitive_table_curved_vase',
    shapeId: 'table_curved_vase',
    label: 'โต๊ะวางแจกันขาโค้ง',
    shortLabel: 'โต๊ะขาโค้ง',
    desc: 'Ø45×74 ซม. ขาโค้ง 3 แฉกสง่า',
    category: 'table',
  },
];

export const LIGHT_CATALOG_ITEMS = [
  {
    id: 'light_floor_uplight',
    lightType: 'floor_uplight',
    label: 'ไฟพื้นส่องขึ้น',
    shortLabel: 'ไฟพื้นส่องขึ้น',
    desc: 'ไฟดวงกลมวางพื้นส่องขึ้น',
    category: 'light',
  },
  {
    id: 'light_overhead_spot',
    lightType: 'overhead_spot',
    label: 'สปอตไลต์บน',
    shortLabel: 'สปอตไลต์บน',
    desc: 'สปอตไลต์เพดานมีลำแสง',
    category: 'light',
  },
  {
    id: 'light_point_glow',
    lightType: 'point_glow',
    label: 'ไฟเสริม',
    shortLabel: 'ไฟเสริม',
    desc: 'ไฟกระจายแสงนุ่มเติมหน้า',
    category: 'light',
  },
];

const ALL_CATALOG_ITEMS = [
  PLACEHOLDER_BOARD_ITEM,
  ...CAKE_CATALOG_ITEMS,
  ...FLORAL_CATALOG_ITEMS,
  ...PRIMITIVE_CATALOG_ITEMS,
  ...TABLE_CATALOG_ITEMS,
  ...LIGHT_CATALOG_ITEMS,
];

export const CATALOG_ITEMS_BY_ID = Object.freeze(
  ALL_CATALOG_ITEMS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {})
);

export function getCatalogItemMeta(catalogId) {
  if (typeof catalogId !== 'string') return null;
  return CATALOG_ITEMS_BY_ID[catalogId] || null;
}

const FLORAL_PRESETS = {
  floral_corner_cluster: {
    label: 'กอมุมฉาก',
    positionCm: [-110, 0, 42],
    props: {
      style: 'corner_cluster',
      species: 'mixed_luxury',
      widthCm: 55,
      heightCm: 48,
      depthCm: 42,
      bloomCount: 28,
      bloomScale: 1.0,
    },
  },
  floral_cascade_cluster: {
    label: 'กอไล่ระดับเค้ก',
    positionCm: [-45, 0, 32],
    props: {
      style: 'cascade_cluster',
      species: 'mixed_luxury',
      widthCm: 54,
      heightCm: 105,
      depthCm: 46,
      bloomCount: 42,
      bloomScale: 1.05,
    },
  },
  floral_garland: {
    label: 'แนวยาวฐานฉาก',
    positionCm: [0, 0, 36],
    props: {
      style: 'garland',
      species: 'mixed_luxury',
      widthCm: 140,
      heightCm: 36,
      depthCm: 36,
      bloomCount: 40,
      bloomScale: 0.95,
    },
  },
  floral_single_bloom: {
    label: 'ช่อเล็กปักเค้ก',
    positionCm: [0, 30, 12],
    props: {
      style: 'single_bloom',
      species: 'hydrangea',
      widthCm: 18,
      heightCm: 18,
      depthCm: 16,
      bloomCount: 14,
      bloomScale: 0.65,
    },
  },
};

const PRIMITIVE_LABELS = {
  carpet: 'พื้นพรม',
  arch: 'ซุ้มโค้ง',
  box: 'แท่นวาง/โพเดียม',
  cylinder: 'ก้อนโฟมทรงกระบอก',
  wall_curve: 'ผนังโค้ง',
  acrylic_box: 'กล่องอะคริลิกใส',
  table_tulip: 'โต๊ะกลมขาทิวลิป',
  table_hourglass: 'โต๊ะบาร์ทรงกรวย',
  table_twisted_tray: 'โต๊ะข้างเสาเกลียว',
  table_nordic_shelf: 'โต๊ะบาร์ 3 ขา มีชั้นวาง',
  table_curved_vase: 'โต๊ะวางแจกันขาโค้ง',
};

function hasDropPosition(dropPositionCm) {
  return (
    Array.isArray(dropPositionCm) &&
    dropPositionCm.length >= 3 &&
    Number.isFinite(Number(dropPositionCm[0])) &&
    Number.isFinite(Number(dropPositionCm[2]))
  );
}

function resolveFloorPosition(dropPositionCm, fallbackPositionCm) {
  if (hasDropPosition(dropPositionCm)) {
    return [roundCm(dropPositionCm[0], 1), 0, roundCm(dropPositionCm[2], 1)];
  }
  return [...fallbackPositionCm];
}

export function buildCatalogObject(catalogId, dropPositionCm = null) {
  const hasDrop = hasDropPosition(dropPositionCm);

  if (catalogId === 'placeholder_board') {
    const obj = createPngBoardObject({
      name: 'แผ่นไดคัท PNG (แผ่นร่าง)',
      positionCm: resolveFloorPosition(dropPositionCm, [0, 0, 20]),
    });
    return {
      obj,
      toastMessage: 'วางแผ่นร่างเปล่าแล้ว กดอัปโหลดรูป PNG ได้ทันที',
    };
  }

  if (catalogId === 'cake_gift_2tier') {
    const obj = createMoneyCakeObject({
      name: 'เค้กเงินกล่องใส (2 ชั้น)',
      positionCm: resolveFloorPosition(dropPositionCm, [0, 0, 24]),
      props: {
        tiers: [
          {
            diameterCm: 36,
            heightCm: 15,
            wrapType: 'banknote_rolled',
            banknoteDenom: 100,
            color: '#f8d7da',
            trimTop: 'pearls',
            ribbonEnabled: true,
            ribbonColor: '#f4c2c2',
          },
          {
            diameterCm: 26,
            heightCm: 15,
            wrapType: 'banknote_rolled',
            banknoteDenom: 100,
            color: '#f8d7da',
            trimTop: 'pearls',
            ribbonEnabled: true,
            ribbonColor: '#f4c2c2',
          },
        ],
        acrylicBox: {
          enabled: true,
          paddingCm: 6,
          heightExtraCm: 22,
          baseColor: '#ffffff',
          bowColor: '#e8bdf6',
        },
      },
    });
    return {
      obj,
      toastMessage: 'เพิ่มเค้กเงินกล่องใส 2 ชั้นแล้ว',
    };
  }

  if (catalogId === 'cake_giant_5tier') {
    const obj = createMoneyCakeObject({
      name: 'เค้กเงินยักษ์ (5 ชั้น)',
      positionCm: resolveFloorPosition(dropPositionCm, [0, 0, 20]),
      props: {
        tiers: [
          {
            diameterCm: 84,
            heightCm: 24,
            wrapType: 'banknote_rolled',
            banknoteDenom: 100,
            color: '#f8d7da',
            trimTop: 'foam_balls',
            ribbonEnabled: true,
            ribbonColor: '#f4a8b8',
          },
          {
            diameterCm: 70,
            heightCm: 24,
            wrapType: 'banknote_rolled',
            banknoteDenom: 100,
            color: '#f8d7da',
            trimTop: 'pearl_curtain',
            ribbonEnabled: true,
            ribbonColor: '#f4a8b8',
          },
          {
            diameterCm: 56,
            heightCm: 22,
            wrapType: 'banknote_rolled',
            banknoteDenom: 100,
            color: '#f8d7da',
            trimTop: 'pearl_curtain',
            ribbonEnabled: true,
            ribbonColor: '#f4a8b8',
          },
          {
            diameterCm: 42,
            heightCm: 20,
            wrapType: 'banknote_rolled',
            banknoteDenom: 100,
            color: '#f8d7da',
            trimTop: 'pearls',
            ribbonEnabled: true,
            ribbonColor: '#f4a8b8',
          },
          {
            diameterCm: 30,
            heightCm: 18,
            wrapType: 'banknote_rolled',
            banknoteDenom: 100,
            color: '#f8d7da',
            trimTop: 'pearls',
            ribbonEnabled: false,
            ribbonColor: '#f4a8b8',
          },
        ],
        acrylicBox: {
          enabled: false,
          paddingCm: 6,
          heightExtraCm: 20,
          baseColor: '#ffffff',
          bowColor: '#f4a8b8',
        },
      },
    });
    return {
      obj,
      toastMessage: 'เพิ่มเค้กเงินยักษ์ 5 ชั้นแล้ว',
    };
  }

  if (catalogId === 'cake_foam_3tier') {
    const obj = createMoneyCakeObject({
      name: 'เค้กโฟมเปล่า (3 ชั้น)',
      positionCm: resolveFloorPosition(dropPositionCm, [0, 0, 22]),
      props: {
        tiers: [
          {
            diameterCm: 46,
            heightCm: 18,
            wrapType: 'foam_solid',
            banknoteDenom: 100,
            color: '#f9e6dc',
            trimTop: 'pearls',
            ribbonEnabled: true,
            ribbonColor: '#d4af7a',
          },
          {
            diameterCm: 36,
            heightCm: 16,
            wrapType: 'foam_solid',
            banknoteDenom: 100,
            color: '#f9e6dc',
            trimTop: 'pearls',
            ribbonEnabled: true,
            ribbonColor: '#d4af7a',
          },
          {
            diameterCm: 26,
            heightCm: 14,
            wrapType: 'foam_solid',
            banknoteDenom: 100,
            color: '#f9e6dc',
            trimTop: 'pearls',
            ribbonEnabled: true,
            ribbonColor: '#d4af7a',
          },
        ],
        acrylicBox: {
          enabled: false,
          paddingCm: 6,
          heightExtraCm: 18,
          baseColor: '#ffffff',
          bowColor: '#f5d7c0',
        },
      },
    });
    return {
      obj,
      toastMessage: 'เพิ่มเค้กโฟมเปล่า 3 ชั้นแล้ว',
    };
  }

  if (FLORAL_PRESETS[catalogId]) {
    const preset = FLORAL_PRESETS[catalogId];
    const obj = createFloralObject({
      name: preset.label,
      positionCm: resolveFloorPosition(dropPositionCm, preset.positionCm),
      props: { ...preset.props },
    });
    return {
      obj,
      toastMessage: `เพิ่ม${preset.label}แล้ว`,
    };
  }

  if (typeof catalogId === 'string' && catalogId.startsWith('primitive_')) {
    const shapeId = catalogId.slice('primitive_'.length);
    const shapePreset = PRIMITIVE_SHAPES.find((s) => s.id === shapeId);
    if (!shapePreset) return null;
    const label = PRIMITIVE_LABELS[shapeId] || shapePreset.label || 'พร็อพ';
    const fallbackPos = shapeId === 'carpet' ? [0, 0, 0] : [0, 0, 25];
    const obj = createPrimitiveObject(shapeId, {
      name: label,
      positionCm: resolveFloorPosition(dropPositionCm, fallbackPos),
    });
    return {
      obj,
      toastMessage: `เพิ่ม${label}แล้ว`,
    };
  }

  if (catalogId === 'light_floor_uplight') {
    const overrides = { name: 'ไฟพื้นส่องขึ้น' };
    if (hasDrop) {
      overrides.positionCm = [roundCm(dropPositionCm[0], 1), 0, roundCm(dropPositionCm[2], 1)];
    }
    const obj = createLightObject('floor_uplight', overrides);
    return {
      obj,
      toastMessage: `เพิ่ม${obj.name}แล้ว`,
    };
  }

  if (catalogId === 'light_overhead_spot') {
    const overrides = { name: 'สปอตไลต์บน' };
    if (hasDrop) {
      const xCm = roundCm(dropPositionCm[0], 1);
      const zCm = roundCm(dropPositionCm[2], 1);
      overrides.positionCm = [xCm, 330, zCm];
      overrides.props = {
        targetCm: [xCm, 110, roundCm(zCm - 120, 1)],
      };
    }
    const obj = createLightObject('overhead_spot', overrides);
    return {
      obj,
      toastMessage: `เพิ่ม${obj.name}แล้ว`,
    };
  }

  if (catalogId === 'light_point_glow') {
    const overrides = { name: 'ไฟเสริม' };
    if (hasDrop) {
      overrides.positionCm = [roundCm(dropPositionCm[0], 1), 140, roundCm(dropPositionCm[2], 1)];
    }
    const obj = createLightObject('point_glow', overrides);
    return {
      obj,
      toastMessage: `เพิ่ม${obj.name}แล้ว`,
    };
  }

  return null;
}
