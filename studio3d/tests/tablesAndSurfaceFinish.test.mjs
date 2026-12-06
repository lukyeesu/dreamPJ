import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

import {
  DEFAULT_PRICING_RATES,
  TABLE_SHAPE_IDS,
  createFloralObject,
  createMoneyCakeObject,
  createPrimitiveObject,
  isTableShape,
} from '../src/constants/studioCatalog.js';
import {
  TABLE_CATALOG_ITEMS,
  buildCatalogObject,
} from '../src/utils/catalogItems.js';
import {
  applySmartSnap,
  computeStackPositionCm,
  findNearestStackTarget,
  getObjectBoundsCm,
} from '../src/engine/snapEngine.js';
import { calculateSceneBom } from '../src/utils/bomPricingCalculator.js';
import { buildStudio3DChecklistItemsFromBom } from '../src/utils/checklistSmartDiff.js';
import {
  SURFACE_FINISH_PRESETS,
  getProceduralFinishTextures,
  getSurfaceFinishMaterialProps,
  resolveSurfaceFinishSpec,
} from '../src/engine/surfaceFinishTextures.js';

// Enable direct Node ESM import of React .jsx scene components via esbuild
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.jsx')) {
      const source = fs.readFileSync(fileURLToPath(url), 'utf8');
      const { code } = esbuild.transformSync(source, {
        loader: 'jsx',
        format: 'esm',
        jsx: 'automatic',
        sourcefile: url,
      });
      return {
        format: 'module',
        source: code,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const { buildTableGeometries } = await import(
  '../src/components/scene/TablePrimitiveMesh.jsx'
);

const EXPECTED_TABLE_SPECS = [
  {
    catalogId: 'primitive_table_tulip',
    shape: 'table_tulip',
    diameterCm: 60,
    heightCm: 73,
    defaultFinish: 'glossy',
  },
  {
    catalogId: 'primitive_table_hourglass',
    shape: 'table_hourglass',
    diameterCm: 60,
    heightCm: 100,
    defaultFinish: 'glossy',
  },
  {
    catalogId: 'primitive_table_twisted_tray',
    shape: 'table_twisted_tray',
    diameterCm: 38,
    heightCm: 57,
    defaultFinish: 'glossy',
  },
  {
    catalogId: 'primitive_table_nordic_shelf',
    shape: 'table_nordic_shelf',
    diameterCm: 50,
    heightCm: 88,
    defaultFinish: 'wood',
  },
  {
    catalogId: 'primitive_table_curved_vase',
    shape: 'table_curved_vase',
    diameterCm: 45,
    heightCm: 74,
    defaultFinish: 'wood',
  },
];

describe('Tables Catalog & Defaults (5 Procedural Table Silhouettes)', () => {
  it('builds all 5 TABLE_CATALOG_ITEMS with exact default dimensions, table shape check, and finish', () => {
    assert.equal(TABLE_CATALOG_ITEMS.length, 5);
    assert.deepEqual(
      TABLE_CATALOG_ITEMS.map((item) => item.id),
      EXPECTED_TABLE_SPECS.map((s) => s.catalogId)
    );
    assert.deepEqual(
      TABLE_SHAPE_IDS,
      EXPECTED_TABLE_SPECS.map((s) => s.shape)
    );

    for (const spec of EXPECTED_TABLE_SPECS) {
      const built = buildCatalogObject(spec.catalogId);
      assert.ok(built && built.obj, `Expected catalog build for ${spec.catalogId}`);
      const { obj } = built;

      assert.equal(obj.type, 'primitive');
      assert.equal(obj.props.shape, spec.shape);
      assert.equal(isTableShape(obj.props.shape), true);
      assert.equal(obj.props.diameterCm, spec.diameterCm);
      assert.equal(obj.props.heightCm, spec.heightCm);
      assert.equal(obj.props.surfaceFinish, spec.defaultFinish);
      assert.deepEqual(obj.positionCm, [0, 0, 25]);
    }

    // Non-table shapes should return false
    assert.equal(isTableShape('box'), false);
    assert.equal(isTableShape('cylinder'), false);
    assert.equal(isTableShape('carpet'), false);
    assert.equal(isTableShape(null), false);
    assert.equal(isTableShape(undefined), false);
  });
});

describe('TablePrimitiveMesh.buildTableGeometries (Procedural 3D Geometry Integrity)', () => {
  it('generates valid indexed finite geometries resting on y=0 with exact top height and radius for all 5 shapes', () => {
    for (const spec of EXPECTED_TABLE_SPECS) {
      const radiusM = spec.diameterCm / 200;
      const heightM = spec.heightCm / 100;
      const bundle = buildTableGeometries(spec.shape, radiusM, heightM);

      assert.ok(bundle && Array.isArray(bundle.parts), `${spec.shape}: expected parts array`);
      assert.ok(bundle.parts.length > 0, `${spec.shape}: expected non-empty parts array`);

      let minY = Infinity;
      let maxY = -Infinity;
      let maxR = 0;

      for (const part of bundle.parts) {
        const geom = part.geometry;
        assert.ok(geom, `${spec.shape}/${part.key}: missing geometry`);

        const pos = geom.attributes?.position;
        assert.ok(pos && pos.count > 0, `${spec.shape}/${part.key}: missing or empty position attribute`);
        for (let i = 0; i < pos.array.length; i += 1) {
          assert.ok(
            Number.isFinite(pos.array[i]),
            `${spec.shape}/${part.key}: non-finite position value at index ${i}`
          );
        }

        const normal = geom.attributes?.normal;
        assert.ok(normal && normal.count === pos.count, `${spec.shape}/${part.key}: missing or mismatched normal attribute`);
        for (let i = 0; i < normal.array.length; i += 1) {
          assert.ok(
            Number.isFinite(normal.array[i]),
            `${spec.shape}/${part.key}: non-finite normal value at index ${i}`
          );
        }

        assert.ok(
          geom.index && geom.index.count > 0,
          `${spec.shape}/${part.key}: expected non-empty index attribute`
        );

        for (let i = 0; i < pos.count; i += 1) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          const r = Math.hypot(x, z);
          if (r > maxR) maxR = r;
        }
      }

      assert.ok(
        Math.abs(minY) <= 0.005,
        `${spec.shape}: expected minY ~= 0 (<= 0.005), got ${minY}`
      );
      assert.ok(
        Math.abs(maxY - heightM) <= 0.005,
        `${spec.shape}: expected maxY ~= ${heightM} (<= 0.005), got ${maxY}`
      );
      assert.ok(
        Math.abs(maxR - radiusM) <= 0.01,
        `${spec.shape}: expected maxR ~= ${radiusM} (<= 0.01), got ${maxR}`
      );

      assert.doesNotThrow(() => bundle.dispose(), `${spec.shape}: dispose() should not throw`);
    }
  });
});

describe('snapEngine (Table Bounds & Tabletop Stacking)', () => {
  it('computes circular widthCm = depthCm = diameterCm and topY = heightCm for all 5 table shapes', () => {
    for (const spec of EXPECTED_TABLE_SPECS) {
      const table = createPrimitiveObject(spec.shape, {
        id: `tbl_${spec.shape}`,
        positionCm: [40, 0, -20],
        props: { diameterCm: spec.diameterCm, heightCm: spec.heightCm },
      });

      const bounds = getObjectBoundsCm(table);
      assert.equal(bounds.widthCm, spec.diameterCm, `${spec.shape}: widthCm`);
      assert.equal(bounds.depthCm, spec.diameterCm, `${spec.shape}: depthCm`);
      assert.equal(bounds.heightCm, spec.heightCm, `${spec.shape}: heightCm`);
      assert.equal(bounds.minY, 0, `${spec.shape}: minY`);
      assert.equal(bounds.topY, spec.heightCm, `${spec.shape}: topY`);
    }
  });

  it('snaps a money cake and floral object cleanly onto the tabletop at y = table.heightCm', () => {
    for (const spec of EXPECTED_TABLE_SPECS) {
      const table = createPrimitiveObject(spec.shape, {
        id: `snap_${spec.shape}`,
        positionCm: [0, 0, 0],
        props: { diameterCm: spec.diameterCm, heightCm: spec.heightCm },
      });

      const cake = createMoneyCakeObject({
        id: `cake_on_${spec.shape}`,
        positionCm: [0, spec.heightCm + 5, 0],
        props: {
          tiers: [{ diameterCm: 30, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100 }],
          acrylicBox: { enabled: false },
        },
      });

      const floral = createFloralObject({
        id: `floral_on_${spec.shape}`,
        positionCm: [0, spec.heightCm + 4, 0],
        props: { widthCm: 20, heightCm: 22, depthCm: 20 },
      });

      const snappedCake = applySmartSnap(cake, [2, spec.heightCm + 5, -1], [table], {
        lockFloorY: false,
        snapEnabled: true,
        gridStepCm: 5,
      });
      assert.equal(snappedCake[1], spec.heightCm, `${spec.shape}: cake should snap to tabletop`);

      const snappedFloral = applySmartSnap(floral, [-2, spec.heightCm + 4, 2], [table], {
        lockFloorY: false,
        snapEnabled: true,
        gridStepCm: 5,
      });
      assert.equal(snappedFloral[1], spec.heightCm, `${spec.shape}: floral should snap to tabletop`);

      assert.deepEqual(computeStackPositionCm(cake, table), [0, spec.heightCm, 0]);
      assert.equal(findNearestStackTarget(cake, [table])?.id, table.id);
    }
  });
});

describe('bomPricingCalculator & checklistSmartDiff (Table BOM & Checklist Unit)', () => {
  it('emits BOM items with dimText, surface finish label, qtyText "1 ตัว", tag "โต๊ะพร็อพ 3D", and estPrice', () => {
    const finishCases = [
      { shape: 'table_tulip', diameterCm: 60, heightCm: 73, finish: 'glossy', expectedFinishLabel: 'สีพื้นมันวาว' },
      { shape: 'table_nordic_shelf', diameterCm: 50, heightCm: 88, finish: 'wood', expectedFinishLabel: 'ลายไม้ธรรมชาติ' },
      { shape: 'table_hourglass', diameterCm: 60, heightCm: 100, finish: 'marble', expectedFinishLabel: 'ลายหินอ่อน' },
      { shape: 'table_twisted_tray', diameterCm: 38, heightCm: 57, finish: 'matte', expectedFinishLabel: 'สีพื้นด้าน' },
      { shape: 'table_curved_vase', diameterCm: 45, heightCm: 74, finish: 'wood', expectedFinishLabel: 'ลายไม้ธรรมชาติ' },
    ];

    const tables = finishCases.map((c, idx) =>
      createPrimitiveObject(c.shape, {
        id: `bom_table_${idx}`,
        name: `โต๊ะทดสอบ ${idx + 1}`,
        props: {
          diameterCm: c.diameterCm,
          heightCm: c.heightCm,
          surfaceFinish: c.finish,
        },
      })
    );

    const bom = calculateSceneBom(tables, DEFAULT_PRICING_RATES);
    assert.equal(bom.items.length, finishCases.length);
    assert.ok(bom.tags.includes('โต๊ะพร็อพ 3D'));
    assert.equal(bom.totals.productionTotal, finishCases.length * DEFAULT_PRICING_RATES.tableProp);

    finishCases.forEach((c, idx) => {
      const row = bom.items.find((item) => item.id === `bom_table_${idx}`);
      assert.ok(row, `Expected BOM row for ${c.shape}`);
      assert.equal(row.type, 'primitive');
      assert.equal(row.shape, c.shape);
      assert.equal(row.dimText, `Ø${c.diameterCm}×${c.heightCm} ซม.`);
      assert.ok(
        row.materialLabel.includes(c.expectedFinishLabel),
        `Expected materialLabel "${row.materialLabel}" to include "${c.expectedFinishLabel}"`
      );
      assert.equal(row.qtyText, '1 ตัว');
      assert.equal(row.estPrice, DEFAULT_PRICING_RATES.tableProp);
    });

    // Respects custom tableProp rate override
    const customBom = calculateSceneBom([tables[0]], { ...DEFAULT_PRICING_RATES, tableProp: 590 });
    assert.equal(customBom.items[0].estPrice, 590);
    assert.equal(customBom.totals.productionTotal, 590);
  });

  it('assigns unit "ตัว" for table primitives in buildStudio3DChecklistItemsFromBom', () => {
    const table = createPrimitiveObject('table_tulip', {
      id: 'chk_table_tulip',
      name: 'โต๊ะกลมขาทิวลิป',
      props: { diameterCm: 60, heightCm: 73, surfaceFinish: 'marble' },
    });
    const carpet = createPrimitiveObject('carpet', {
      id: 'chk_carpet',
      name: 'พื้นพรม',
    });
    const podium = createPrimitiveObject('box', {
      id: 'chk_box',
      name: 'แท่นวาง',
    });

    const bom = calculateSceneBom([table, carpet, podium], DEFAULT_PRICING_RATES);
    const checklistItems = buildStudio3DChecklistItemsFromBom({
      sceneId: 'scene-tbl-1',
      sceneCode: '0202',
      title: 'งานเปิดตัวสินค้า',
      bom,
    });

    const tableChecklist = checklistItems.find(
      (item) => item.metadata?.studio3d_object_id === 'chk_table_tulip'
    );
    const carpetChecklist = checklistItems.find(
      (item) => item.metadata?.studio3d_object_id === 'chk_carpet'
    );
    const podiumChecklist = checklistItems.find(
      (item) => item.metadata?.studio3d_object_id === 'chk_box'
    );

    assert.ok(tableChecklist, 'Expected checklist item for table');
    assert.equal(tableChecklist.unit, 'ตัว');
    assert.ok(tableChecklist.description.includes('ลายหินอ่อน'));
    assert.ok(tableChecklist.description.includes('Ø60×73 ซม.'));

    assert.equal(carpetChecklist.unit, 'ผืน');
    assert.equal(podiumChecklist.unit, 'ชิ้น');
  });
});

describe('surfaceFinishTextures (Finish Spec Resolution & Node Safety)', () => {
  it('resolves all 4 finishes, normalizes hex colors, sets usesProceduralMap, and detects isDark accurately', () => {
    const glossyWhite = resolveSurfaceFinishSpec('glossy', '#FFF');
    assert.equal(glossyWhite.finish, 'glossy');
    assert.equal(glossyWhite.color, '#ffffff');
    assert.equal(glossyWhite.usesProceduralMap, false);
    assert.equal(glossyWhite.isDark, false);
    assert.equal(glossyWhite.roughness, SURFACE_FINISH_PRESETS.glossy.roughness);
    assert.equal(glossyWhite.clearcoat, SURFACE_FINISH_PRESETS.glossy.clearcoat);

    const matteDark = resolveSurfaceFinishSpec('matte', '1F2024');
    assert.equal(matteDark.finish, 'matte');
    assert.equal(matteDark.color, '#1f2024');
    assert.equal(matteDark.usesProceduralMap, false);
    assert.equal(matteDark.isDark, true);
    assert.equal(matteDark.roughness, SURFACE_FINISH_PRESETS.matte.roughness);

    const woodOak = resolveSurfaceFinishSpec('wood', '#D8B384FF');
    assert.equal(woodOak.finish, 'wood');
    assert.equal(woodOak.color, '#d8b384');
    assert.equal(woodOak.usesProceduralMap, true);
    assert.equal(woodOak.isDark, false);
    assert.ok(woodOak.bumpScale > 0);

    const marbleDark = resolveSurfaceFinishSpec('marble', '#1f2024');
    assert.equal(marbleDark.finish, 'marble');
    assert.equal(marbleDark.color, '#1f2024');
    assert.equal(marbleDark.usesProceduralMap, true);
    assert.equal(marbleDark.isDark, true);
    assert.ok(marbleDark.bumpScale > 0);

    // Invalid finish and hex fall back safely
    const fallback = resolveSurfaceFinishSpec('unknown_finish', 'not-a-hex');
    assert.equal(fallback.finish, 'glossy');
    assert.equal(fallback.color, '#ffffff');
    assert.equal(fallback.isDark, false);
  });

  it('returns { map: null, bumpMap: null } safely in Node (no DOM) without crashing', () => {
    assert.equal(typeof document, 'undefined');

    for (const finish of ['glossy', 'matte', 'wood', 'marble']) {
      const textures = getProceduralFinishTextures(finish, '#d8b384');
      assert.deepEqual(textures, { map: null, bumpMap: null });

      const matProps = getSurfaceFinishMaterialProps(finish, '#d8b384');
      assert.equal(matProps.map, null);
      assert.equal(matProps.bumpMap, null);
      assert.equal(matProps.color, '#d8b384');
      assert.equal(typeof matProps.roughness, 'number');
      assert.equal(typeof matProps.clearcoat, 'number');
    }
  });
});
