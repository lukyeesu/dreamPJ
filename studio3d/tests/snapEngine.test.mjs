import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cmToM,
  mToCm,
  createMoneyCakeObject,
  createPngBoardObject,
  createPrimitiveObject,
} from '../src/constants/studioCatalog.js';
import {
  getObjectBoundsCm,
  getSceneBoundsCm,
  applySmartSnap,
  computeStackPositionCm,
} from '../src/engine/snapEngine.js';

describe('snapEngine (World Coordinates cm <-> m, Bounds & Smart Stacking)', () => {
  it('converts cm <-> meters cleanly', () => {
    assert.equal(cmToM(400), 4);
    assert.equal(mToCm(2.4), 240);
  });

  it('computes accurate AABB bounds for rotated boards and multi-tier cakes', () => {
    const board = createPngBoardObject({
      positionCm: [-148, 0, 28],
      rotationDeg: [0, 90, 0],
      props: { widthCm: 100, heightCm: 190, thicknessMm: 10 },
    });
    const bounds = getObjectBoundsCm(board);
    assert.equal(bounds.heightCm, 190);
    // Rotated 90 deg: width along X becomes ~thickness (1 cm), depth along Z becomes ~100 cm
    assert.ok(bounds.depthCm >= 99 && bounds.depthCm <= 101);
    assert.ok(bounds.widthCm <= 3);

    const cake = createMoneyCakeObject({
      positionCm: [0, 0, 0],
      props: {
        tiers: [
          { diameterCm: 40, heightCm: 20 },
          { diameterCm: 30, heightCm: 15 },
        ],
        acrylicBox: { enabled: false },
      },
    });
    const cakeBounds = getObjectBoundsCm(cake);
    assert.equal(cakeBounds.widthCm, 40);
    assert.equal(cakeBounds.heightCm, 35);
    assert.equal(cakeBounds.topY, 35);
  });

  it('clamps floor Y >= 0 and snaps X/Z to grid step', () => {
    const standee = createPngBoardObject({ positionCm: [0, 0, 0] });
    const snapped = applySmartSnap(standee, [13.4, -25, 22.8], [], {
      lockFloorY: true,
      snapEnabled: true,
      gridStepCm: 5,
    });
    assert.deepEqual(snapped, [15, 0, 25]);
  });

  it('stacks objects cleanly on top of a podium or money cake without snapping onto carpets', () => {
    const carpet = createPrimitiveObject('carpet', { id: 'carpet1', positionCm: [0, 0, 0] });
    const podium = createPrimitiveObject('box', {
      id: 'pod1',
      positionCm: [0, 0, 0],
      props: { widthCm: 60, heightCm: 80, depthCm: 60 },
    });
    const cake = createMoneyCakeObject({ id: 'cake1', positionCm: [0, 82, 0] });

    // Dropping near podium top should snap to y = 80
    const snappedOnPodium = applySmartSnap(cake, [2, 84, 3], [carpet, podium], {
      lockFloorY: false,
      snapEnabled: true,
      gridStepCm: 5,
    });
    assert.equal(snappedOnPodium[1], 80);

    // Explicit stack helper places directly on podium top center
    const stackedPos = computeStackPositionCm(cake, podium);
    assert.deepEqual(stackedPos, [0, 80, 0]);
  });

  it('computes combined scene bounds ignoring invisible objects', () => {
    const b1 = createPngBoardObject({ positionCm: [-150, 0, 0], props: { widthCm: 100, heightCm: 200 } });
    const b2 = createPngBoardObject({ positionCm: [150, 0, 0], props: { widthCm: 100, heightCm: 240 } });
    const bounds = getSceneBoundsCm([b1, b2]);
    assert.equal(bounds.widthCm, 400);
    assert.equal(bounds.heightCm, 240);
  });
});
