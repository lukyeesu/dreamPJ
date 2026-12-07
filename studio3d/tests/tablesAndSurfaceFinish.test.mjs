import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

import {
  DEFAULT_PRICING_RATES,
  TABLE_PART_DEFAULTS,
  TABLE_SHAPE_IDS,
  createFloralObject,
  createMoneyCakeObject,
  createPrimitiveObject,
  isTableShape,
  resolveTablePartDimensions,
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

describe('resolveTablePartDimensions (3-Part Independent Table Dimensions)', () => {
  it('resolves exact default 3-part dimensions for legacy objects without per-part overrides across all 5 shapes', () => {
    const expectedLegHeights = {
      table_tulip: 60.4,
      table_hourglass: 30,
      table_twisted_tray: 41.4,
      table_nordic_shelf: 85.6,
      table_curved_vase: 71.2,
    };

    for (const shape of TABLE_SHAPE_IDS) {
      const def = TABLE_PART_DEFAULTS[shape];
      // Simulate legacy object having only diameterCm and heightCm (or empty props)
      for (const legacyProps of [{}, { diameterCm: def.diameterCm, heightCm: def.heightCm }]) {
        const dims = resolveTablePartDimensions(shape, legacyProps);
        assert.equal(dims.diameterCm, def.diameterCm, `${shape}: diameterCm`);
        assert.equal(dims.heightCm, def.heightCm, `${shape}: heightCm`);
        assert.equal(dims.topThicknessCm, def.topThicknessCm, `${shape}: topThicknessCm`);
        assert.equal(dims.legHeightCm, expectedLegHeights[shape], `${shape}: legHeightCm`);
        assert.equal(dims.stemThicknessCm, def.stemThicknessCm, `${shape}: stemThicknessCm`);
        assert.equal(dims.baseDiameterCm, def.baseDiameterCm, `${shape}: baseDiameterCm`);
        assert.equal(dims.baseHeightCm, def.baseHeightCm, `${shape}: baseHeightCm`);
        assert.equal(
          dims.baseContributesToHeight,
          def.baseContributesToHeight,
          `${shape}: baseContributesToHeight`
        );
      }
    }
  });

  it('computes exact heightCm = baseHeightCm + legHeightCm + topThicknessCm for pedestal tables', () => {
    const pedestalShapes = ['table_tulip', 'table_hourglass', 'table_twisted_tray'];
    for (const shape of pedestalShapes) {
      const dims = resolveTablePartDimensions(shape, {
        diameterCm: 72,
        topThicknessCm: 4.5,
        legHeightCm: 58,
        stemThicknessCm: 8,
        baseDiameterCm: 44,
        baseHeightCm: 16.5,
      });

      assert.equal(dims.baseContributesToHeight, true, `${shape}: baseContributesToHeight`);
      assert.equal(dims.topThicknessCm, 4.5, `${shape}: topThicknessCm`);
      assert.equal(dims.legHeightCm, 58, `${shape}: legHeightCm`);
      assert.equal(dims.baseHeightCm, 16.5, `${shape}: baseHeightCm`);
      assert.equal(dims.heightCm, 79, `${shape}: heightCm = 16.5 + 58 + 4.5`);
      assert.equal(dims.diameterCm, 72, `${shape}: diameterCm`);
      assert.equal(dims.stemThicknessCm, 8, `${shape}: stemThicknessCm`);
      assert.equal(dims.baseDiameterCm, 44, `${shape}: baseDiameterCm`);
    }
  });

  it('computes exact heightCm = legHeightCm + topThicknessCm and clamps baseHeightCm inside [10, legHeightCm - 8] for 3-leg tables', () => {
    const threeLegShapes = ['table_nordic_shelf', 'table_curved_vase'];
    for (const shape of threeLegShapes) {
      // Mid-range baseHeightCm preserved independently without affecting total heightCm
      const normal = resolveTablePartDimensions(shape, {
        diameterCm: 56,
        topThicknessCm: 3.5,
        legHeightCm: 76.5,
        stemThicknessCm: 4.5,
        baseDiameterCm: 64,
        baseHeightCm: 34,
      });
      assert.equal(normal.baseContributesToHeight, false, `${shape}: baseContributesToHeight`);
      assert.equal(normal.heightCm, 80, `${shape}: heightCm = 76.5 + 3.5`);
      assert.equal(normal.legHeightCm, 76.5, `${shape}: legHeightCm`);
      assert.equal(normal.baseHeightCm, 34, `${shape}: independent baseHeightCm`);

      // Extreme low baseHeightCm clamped to 10
      const lowBase = resolveTablePartDimensions(shape, {
        topThicknessCm: 3,
        legHeightCm: 60,
        baseHeightCm: 2,
      });
      assert.equal(lowBase.heightCm, 63, `${shape}: low baseHeightCm does not alter heightCm`);
      assert.equal(lowBase.baseHeightCm, 10, `${shape}: baseHeightCm clamped to min 10`);

      // Extreme high baseHeightCm clamped to legHeightCm - 8
      const highBase = resolveTablePartDimensions(shape, {
        topThicknessCm: 3,
        legHeightCm: 60,
        baseHeightCm: 59,
      });
      assert.equal(highBase.heightCm, 63, `${shape}: high baseHeightCm does not alter heightCm`);
      assert.equal(highBase.baseHeightCm, 52, `${shape}: baseHeightCm clamped to legHeightCm - 8`);
    }
  });

  it('enforces clamping bounds on extreme low and high inputs for all 5 shapes', () => {
    for (const shape of TABLE_SHAPE_IDS) {
      const low = resolveTablePartDimensions(shape, {
        diameterCm: 1,
        topThicknessCm: 0.1,
        legHeightCm: 1,
        stemThicknessCm: 0.2,
        baseDiameterCm: 2,
        baseHeightCm: -10,
      });
      assert.equal(low.diameterCm, 20, `${shape}: min diameterCm`);
      assert.equal(low.topThicknessCm, 1, `${shape}: min topThicknessCm`);
      assert.equal(low.legHeightCm, 10, `${shape}: min legHeightCm`);
      assert.equal(low.stemThicknessCm, 2, `${shape}: min stemThicknessCm`);
      assert.equal(low.baseDiameterCm, 14, `${shape}: min baseDiameterCm`);
      if (low.baseContributesToHeight) {
        assert.equal(low.baseHeightCm, 2, `${shape}: min pedestal baseHeightCm`);
        assert.equal(low.heightCm, 20, `${shape}: min pedestal heightCm`);
      } else {
        assert.equal(low.baseHeightCm, 10, `${shape}: min 3-leg baseHeightCm`);
        assert.equal(low.heightCm, 20, `${shape}: min 3-leg heightCm`);
      }

      const high = resolveTablePartDimensions(shape, {
        diameterCm: 500,
        topThicknessCm: 99,
        legHeightCm: 500,
        stemThicknessCm: 99,
        baseDiameterCm: 500,
        baseHeightCm: 500,
      });
      assert.equal(high.diameterCm, 160, `${shape}: max diameterCm`);
      assert.equal(high.topThicknessCm, 10, `${shape}: max topThicknessCm`);
      assert.equal(high.legHeightCm, 140, `${shape}: max legHeightCm`);
      assert.equal(high.stemThicknessCm, 28, `${shape}: max stemThicknessCm`);
      assert.equal(high.baseDiameterCm, 140, `${shape}: max baseDiameterCm`);
      if (high.baseContributesToHeight) {
        assert.equal(high.baseHeightCm, 110, `${shape}: max pedestal baseHeightCm`);
        assert.equal(high.heightCm, 220, `${shape}: max pedestal heightCm`);
      } else {
        assert.equal(high.baseHeightCm, 132, `${shape}: max 3-leg baseHeightCm (140 - 8)`);
        assert.equal(high.heightCm, 150, `${shape}: max 3-leg heightCm (140 + 10)`);
      }
    }
  });
});

describe('TablePrimitiveMesh.buildTableGeometries (Asymmetric Custom 3-Part Proportions)', () => {
  it('generates valid 3-role geometries for wide-top/slim-stem and wide-base configurations across all 5 shapes', () => {
    const scenarios = [
      {
        label: 'wide top + slim stem + custom base',
        radiusM: 0.35,
        heightM: 0.85,
        partOptions: {
          topThicknessM: 0.04,
          stemRadiusM: 0.025,
          baseRadiusM: 0.16,
          baseHeightM: 0.14,
        },
      },
      {
        label: 'wide base exceeding tabletop radius',
        radiusM: 0.25,
        heightM: 0.8,
        partOptions: {
          topThicknessM: 0.03,
          stemRadiusM: 0.018,
          baseRadiusM: 0.42,
          baseHeightM: 0.22,
        },
      },
    ];

    for (const scenario of scenarios) {
      const expectedMaxR = Math.max(scenario.radiusM, scenario.partOptions.baseRadiusM);

      for (const shape of TABLE_SHAPE_IDS) {
        const bundle = buildTableGeometries(
          shape,
          scenario.radiusM,
          scenario.heightM,
          scenario.partOptions
        );

        assert.ok(bundle && Array.isArray(bundle.parts) && bundle.parts.length >= 3, `${shape} (${scenario.label}): parts`);

        const roles = new Set(bundle.parts.map((p) => p.role));
        assert.ok(roles.has('top'), `${shape} (${scenario.label}): missing 'top' role`);
        assert.ok(roles.has('leg'), `${shape} (${scenario.label}): missing 'leg' role`);
        assert.ok(roles.has('base'), `${shape} (${scenario.label}): missing 'base' role`);

        let minY = Infinity;
        let maxY = -Infinity;
        let maxR = 0;

        for (const part of bundle.parts) {
          const geom = part.geometry;
          assert.ok(geom, `${shape}/${part.key}: missing geometry`);

          const pos = geom.attributes?.position;
          assert.ok(pos && pos.count > 0, `${shape}/${part.key}: missing or empty positions`);
          for (let i = 0; i < pos.array.length; i += 1) {
            assert.ok(
              Number.isFinite(pos.array[i]),
              `${shape}/${part.key} (${scenario.label}): non-finite position at ${i}`
            );
          }

          const normal = geom.attributes?.normal;
          assert.ok(
            normal && normal.count === pos.count,
            `${shape}/${part.key} (${scenario.label}): missing or mismatched normals`
          );
          for (let i = 0; i < normal.array.length; i += 1) {
            assert.ok(
              Number.isFinite(normal.array[i]),
              `${shape}/${part.key} (${scenario.label}): non-finite normal at ${i}`
            );
          }

          assert.ok(
            geom.index && geom.index.count > 0,
            `${shape}/${part.key} (${scenario.label}): expected valid index attribute`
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
          `${shape} (${scenario.label}): expected minY ~= 0 (<= 0.005), got ${minY}`
        );
        assert.ok(
          Math.abs(maxY - scenario.heightM) <= 0.005,
          `${shape} (${scenario.label}): expected maxY ~= ${scenario.heightM} (<= 0.005), got ${maxY}`
        );
        assert.ok(
          Math.abs(maxR - expectedMaxR) <= 0.015,
          `${shape} (${scenario.label}): expected maxR ~= ${expectedMaxR} (<= 0.015), got ${maxR}`
        );

        assert.doesNotThrow(
          () => bundle.dispose(),
          `${shape} (${scenario.label}): dispose() should succeed cleanly`
        );
      }
    }
  });
});

describe('snapEngine & bomPricingCalculator (Custom 3-Part Tables)', () => {
  it('expands getObjectBoundsCm width/depth to wide baseDiameterCm and matches custom computed heightCm', () => {
    const customTable = createPrimitiveObject('table_tulip', {
      id: 'tbl_wide_base',
      positionCm: [10, 0, -15],
      props: {
        diameterCm: 48,
        baseDiameterCm: 76,
        topThicknessCm: 4,
        legHeightCm: 62,
        baseHeightCm: 18,
      },
    });

    const expectedHeightCm = 18 + 62 + 4; // 84 cm
    const bounds = getObjectBoundsCm(customTable);
    assert.equal(bounds.widthCm, 76);
    assert.equal(bounds.depthCm, 76);
    assert.equal(bounds.heightCm, expectedHeightCm);
    assert.equal(bounds.minY, 0);
    assert.equal(bounds.topY, expectedHeightCm);

    const cake = createMoneyCakeObject({
      id: 'cake_on_custom_3part',
      positionCm: [10, expectedHeightCm + 6, -15],
      props: {
        tiers: [{ diameterCm: 28, heightCm: 14, wrapType: 'banknote_rolled', banknoteDenom: 100 }],
        acrylicBox: { enabled: false },
      },
    });
    assert.deepEqual(computeStackPositionCm(cake, customTable), [10, expectedHeightCm, -15]);
  });

  it('reflects custom 3-part total height in BOM dimText and shows "แยกพื้นผิว 3 ส่วน" when separatePartMaterials is true', () => {
    const splitMaterialTable = createPrimitiveObject('table_tulip', {
      id: 'bom_custom_3part_split',
      name: 'โต๊ะสั่งปรับ 3 ส่วน',
      props: {
        diameterCm: 48,
        baseDiameterCm: 76,
        topThicknessCm: 4,
        legHeightCm: 62,
        baseHeightCm: 18,
        surfaceFinish: 'marble',
        separatePartMaterials: true,
      },
    });

    const unifiedMaterialTable = createPrimitiveObject('table_nordic_shelf', {
      id: 'bom_custom_3part_unified',
      name: 'โต๊ะ 3 ขา ปรับความสูง',
      props: {
        diameterCm: 54,
        topThicknessCm: 3,
        legHeightCm: 92,
        baseHeightCm: 40,
        surfaceFinish: 'wood',
        separatePartMaterials: false,
      },
    });

    const bom = calculateSceneBom([splitMaterialTable, unifiedMaterialTable], DEFAULT_PRICING_RATES);
    const splitRow = bom.items.find((item) => item.id === 'bom_custom_3part_split');
    const unifiedRow = bom.items.find((item) => item.id === 'bom_custom_3part_unified');

    assert.ok(splitRow, 'Expected BOM row for splitMaterialTable');
    assert.equal(splitRow.dimText, 'Ø48×84 ซม.');
    assert.ok(
      splitRow.materialLabel.includes('แยกพื้นผิว 3 ส่วน'),
      `Expected materialLabel "${splitRow.materialLabel}" to include "แยกพื้นผิว 3 ส่วน"`
    );
    assert.equal(splitRow.qtyText, '1 ตัว');

    assert.ok(unifiedRow, 'Expected BOM row for unifiedMaterialTable');
    assert.equal(unifiedRow.dimText, 'Ø54×95 ซม.');
    assert.ok(
      unifiedRow.materialLabel.includes('ลายไม้ธรรมชาติ'),
      `Expected materialLabel "${unifiedRow.materialLabel}" to include "ลายไม้ธรรมชาติ"`
    );
    assert.equal(bom.overallDimCm.h, 95);
  });
});
