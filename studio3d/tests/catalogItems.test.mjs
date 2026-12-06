import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CATALOG_DRAG_MIME,
  setActiveCatalogDrag,
  getActiveCatalogDrag,
  clearActiveCatalogDrag,
  PLACEHOLDER_BOARD_ITEM,
  CAKE_CATALOG_ITEMS,
  FLORAL_CATALOG_ITEMS,
  PRIMITIVE_CATALOG_ITEMS,
  TABLE_CATALOG_ITEMS,
  LIGHT_CATALOG_ITEMS,
  CATALOG_ITEMS_BY_ID,
  getCatalogItemMeta,
  buildCatalogObject,
} from '../src/utils/catalogItems.js';

const EXPECTED_IDS = [
  'placeholder_board',
  'cake_gift_2tier',
  'cake_giant_5tier',
  'cake_foam_3tier',
  'floral_corner_cluster',
  'floral_cascade_cluster',
  'floral_garland',
  'floral_single_bloom',
  'primitive_carpet',
  'primitive_arch',
  'primitive_box',
  'primitive_cylinder',
  'primitive_wall_curve',
  'primitive_acrylic_box',
  'primitive_table_tulip',
  'primitive_table_hourglass',
  'primitive_table_twisted_tray',
  'primitive_table_nordic_shelf',
  'primitive_table_curved_vase',
  'light_floor_uplight',
  'light_overhead_spot',
  'light_point_glow',
];

describe('catalogItems shared contract', () => {
  it('exposes expected MIME type and all 22 catalog items across groups', () => {
    assert.equal(CATALOG_DRAG_MIME, 'application/x-flower2u-catalog');
    assert.equal(PLACEHOLDER_BOARD_ITEM.id, 'placeholder_board');
    assert.equal(CAKE_CATALOG_ITEMS.length, 3);
    assert.equal(FLORAL_CATALOG_ITEMS.length, 4);
    assert.equal(PRIMITIVE_CATALOG_ITEMS.length, 6);
    assert.equal(TABLE_CATALOG_ITEMS.length, 5);
    assert.equal(LIGHT_CATALOG_ITEMS.length, 3);
    assert.equal(EXPECTED_IDS.length, 22);
    assert.deepEqual(Object.keys(CATALOG_ITEMS_BY_ID).sort(), [...EXPECTED_IDS].sort());
  });

  it('resolves metadata for all 22 IDs and returns null for unknown IDs', () => {
    for (const id of EXPECTED_IDS) {
      const meta = getCatalogItemMeta(id);
      assert.ok(meta, `Expected metadata for ${id}`);
      assert.equal(meta.id, id);
      assert.equal(typeof meta.label, 'string');
      assert.ok(meta.label.length > 0);
      assert.equal(typeof meta.shortLabel, 'string');
      assert.ok(meta.shortLabel.length > 0);
      assert.equal(typeof meta.desc, 'string');
      assert.equal(typeof meta.category, 'string');
    }
    assert.equal(getCatalogItemMeta('nonexistent_item'), null);
    assert.equal(getCatalogItemMeta(null), null);
  });

  it('builds valid scene objects with default positions for all 22 IDs', () => {
    for (const id of EXPECTED_IDS) {
      const built = buildCatalogObject(id);
      assert.ok(built, `Expected build result for ${id}`);
      assert.ok(built.obj, `Expected obj for ${id}`);
      assert.equal(typeof built.obj.id, 'string');
      assert.ok(built.obj.id.length > 0);
      assert.equal(typeof built.obj.type, 'string');
      assert.equal(typeof built.obj.name, 'string');
      assert.ok(Array.isArray(built.obj.positionCm));
      assert.equal(built.obj.positionCm.length, 3);
      assert.equal(typeof built.toastMessage, 'string');
      assert.ok(built.toastMessage.length > 0);
    }

    assert.equal(buildCatalogObject('unknown_id'), null);

    // Spot-check exact default positions matching LeftCatalogPanel
    assert.deepEqual(buildCatalogObject('placeholder_board').obj.positionCm, [0, 0, 20]);
    assert.deepEqual(buildCatalogObject('cake_gift_2tier').obj.positionCm, [0, 0, 24]);
    assert.deepEqual(buildCatalogObject('cake_giant_5tier').obj.positionCm, [0, 0, 20]);
    assert.deepEqual(buildCatalogObject('cake_foam_3tier').obj.positionCm, [0, 0, 22]);
    assert.deepEqual(buildCatalogObject('floral_corner_cluster').obj.positionCm, [-110, 0, 42]);
    assert.deepEqual(buildCatalogObject('floral_cascade_cluster').obj.positionCm, [-45, 0, 32]);
    assert.deepEqual(buildCatalogObject('floral_garland').obj.positionCm, [0, 0, 36]);
    assert.deepEqual(buildCatalogObject('floral_single_bloom').obj.positionCm, [0, 30, 12]);
    assert.deepEqual(buildCatalogObject('primitive_carpet').obj.positionCm, [0, 0, 0]);
    assert.deepEqual(buildCatalogObject('primitive_box').obj.positionCm, [0, 0, 25]);
    for (const tableItem of TABLE_CATALOG_ITEMS) {
      assert.equal(tableItem.category, 'table');
      assert.deepEqual(buildCatalogObject(tableItem.id).obj.positionCm, [0, 0, 25]);
    }
    assert.deepEqual(buildCatalogObject('light_overhead_spot').obj.positionCm, [0, 320, 140]);
    assert.deepEqual(buildCatalogObject('light_floor_uplight').obj.positionCm, [0, 0, 50]);
    assert.deepEqual(buildCatalogObject('light_point_glow').obj.positionCm, [0, 0, 50]);
  });

  it('places floor items at custom drop positions rounded to 1 decimal place', () => {
    const cake = buildCatalogObject('cake_giant_5tier', [120, 0, -40]);
    assert.deepEqual(cake.obj.positionCm, [120, 0, -40]);
    assert.equal(cake.obj.props.tiers.length, 5);

    const box = buildCatalogObject('primitive_box', [120, 0, -40]);
    assert.deepEqual(box.obj.positionCm, [120, 0, -40]);

    const floral = buildCatalogObject('floral_corner_cluster', [120, 0, -40]);
    assert.deepEqual(floral.obj.positionCm, [120, 0, -40]);

    const singleBloom = buildCatalogObject('floral_single_bloom', [12.34, 88, -45.67]);
    assert.deepEqual(singleBloom.obj.positionCm, [12.3, 0, -45.7]);

    const board = buildCatalogObject('placeholder_board', [35.26, 10, 18.44]);
    assert.deepEqual(board.obj.positionCm, [35.3, 0, 18.4]);

    const uplight = buildCatalogObject('light_floor_uplight', [-65, 5, 75]);
    assert.deepEqual(uplight.obj.positionCm, [-65, 0, 75]);
  });

  it('places elevated lights at their proper heights and targets on drop', () => {
    const spot = buildCatalogObject('light_overhead_spot', [80, 0, 100]);
    assert.deepEqual(spot.obj.positionCm, [80, 330, 100]);
    assert.deepEqual(spot.obj.props.targetCm, [80, 110, -20]);

    const glow = buildCatalogObject('light_point_glow', [-50, 0, 60]);
    assert.deepEqual(glow.obj.positionCm, [-50, 140, 60]);
  });

  it('manages active catalog drag state lifecycle cleanly', () => {
    clearActiveCatalogDrag();
    assert.equal(getActiveCatalogDrag(), null);

    const meta = getCatalogItemMeta('cake_gift_2tier');
    setActiveCatalogDrag(meta);
    assert.deepEqual(getActiveCatalogDrag(), meta);

    clearActiveCatalogDrag();
    assert.equal(getActiveCatalogDrag(), null);
  });

  it('produces independent object instances on repeated builds', () => {
    const first = buildCatalogObject('cake_giant_5tier');
    const second = buildCatalogObject('cake_giant_5tier');
    assert.notEqual(first.obj.id, second.obj.id);
    first.obj.props.tiers[0].diameterCm = 999;
    assert.equal(second.obj.props.tiers[0].diameterCm, 84);
  });
});
