import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOX_FACE_KEYS,
  BOX_FACE_META,
  computeBoxContinuousSlices,
  computeImageDrawRect,
} from '../src/engine/podiumTextureUtils.js';

function assertClose(actual, expected, eps = 1e-12) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

test('BOX_FACE_KEYS and BOX_FACE_META match Three.js BoxGeometry material indices', () => {
  assert.deepEqual(BOX_FACE_KEYS, ['top', 'front', 'right', 'back', 'left']);
  assert.equal(BOX_FACE_META.right.materialIndex, 0);
  assert.equal(BOX_FACE_META.left.materialIndex, 1);
  assert.equal(BOX_FACE_META.top.materialIndex, 2);
  assert.equal(BOX_FACE_META.front.materialIndex, 4);
  assert.equal(BOX_FACE_META.back.materialIndex, 5);
});

test('square box (0.6 x 0.6) produces 4 equal 0.25 slices covering [0, 1] contiguously', () => {
  const { perimeterM, order, slices } = computeBoxContinuousSlices(0.6, 0.6, 'front');
  assertClose(perimeterM, 2.4);
  assert.deepEqual(order, ['front', 'right', 'back', 'left']);

  assert.equal(slices.front.u0, 0);
  assertClose(slices.front.u1, 0.25);
  assert.equal(slices.front.u1, slices.right.u0);
  assertClose(slices.right.u1, 0.5);
  assert.equal(slices.right.u1, slices.back.u0);
  assertClose(slices.back.u1, 0.75);
  assert.equal(slices.back.u1, slices.left.u0);
  assert.equal(slices.left.u1, 1);

  for (const key of order) {
    assertClose(slices[key].u1 - slices[key].u0, 0.25);
    assertClose(slices[key].physW, 0.6);
  }
});

test('rectangular box (1.2 x 0.4, perimeter 3.2) produces exact proportional contiguous slices', () => {
  const { perimeterM, order, slices } = computeBoxContinuousSlices(1.2, 0.4, 'front');
  assertClose(perimeterM, 3.2);
  assert.deepEqual(order, ['front', 'right', 'back', 'left']);

  assert.equal(slices.front.u0, 0);
  assertClose(slices.front.u1 - slices.front.u0, 0.375);
  assertClose(slices.right.u1 - slices.right.u0, 0.125);
  assertClose(slices.back.u1 - slices.back.u0, 0.375);
  assertClose(slices.left.u1 - slices.left.u0, 0.125);

  // Exact contiguous joins
  assert.equal(slices.front.u1, slices.right.u0);
  assert.equal(slices.right.u1, slices.back.u0);
  assert.equal(slices.back.u1, slices.left.u0);
  assert.equal(slices.left.u1, 1);
});

test('startFace = "left" wraps left -> front -> right -> back contiguously across [0, 1]', () => {
  const { perimeterM, order, slices } = computeBoxContinuousSlices(1.2, 0.4, 'left');
  assertClose(perimeterM, 3.2);
  assert.deepEqual(order, ['left', 'front', 'right', 'back']);

  assert.equal(slices.left.u0, 0);
  assertClose(slices.left.u1 - slices.left.u0, 0.125);
  assert.equal(slices.left.u1, slices.front.u0);
  assertClose(slices.front.u1 - slices.front.u0, 0.375);
  assert.equal(slices.front.u1, slices.right.u0);
  assertClose(slices.right.u1 - slices.right.u0, 0.125);
  assert.equal(slices.right.u1, slices.back.u0);
  assertClose(slices.back.u1 - slices.back.u0, 0.375);
  assert.equal(slices.back.u1, 1);
});

test('computeImageDrawRect handles stretch, cover, and contain accurately', () => {
  // stretch
  const stretch = computeImageDrawRect(1000, 500, 400, 400, 'stretch');
  assert.deepEqual(stretch, {
    sx: 0,
    sy: 0,
    sw: 1000,
    sh: 500,
    dx: 0,
    dy: 0,
    dw: 400,
    dh: 400,
  });

  // cover (wide image into square target -> crops horizontally centered)
  const coverWide = computeImageDrawRect(1000, 500, 400, 400, 'cover');
  assert.deepEqual(coverWide, {
    sx: 250,
    sy: 0,
    sw: 500,
    sh: 500,
    dx: 0,
    dy: 0,
    dw: 400,
    dh: 400,
  });

  // cover (tall image into square target -> crops vertically centered)
  const coverTall = computeImageDrawRect(500, 1000, 400, 400, 'cover');
  assert.deepEqual(coverTall, {
    sx: 0,
    sy: 250,
    sw: 500,
    sh: 500,
    dx: 0,
    dy: 0,
    dw: 400,
    dh: 400,
  });

  // contain (wide image into square target -> letterboxed vertically)
  const containWide = computeImageDrawRect(1000, 500, 400, 400, 'contain');
  assert.deepEqual(containWide, {
    sx: 0,
    sy: 0,
    sw: 1000,
    sh: 500,
    dx: 0,
    dy: 100,
    dw: 400,
    dh: 200,
  });

  // contain (tall image into square target -> pillarboxed horizontally)
  const containTall = computeImageDrawRect(500, 1000, 400, 400, 'contain');
  assert.deepEqual(containTall, {
    sx: 0,
    sy: 0,
    sw: 500,
    sh: 1000,
    dx: 100,
    dy: 0,
    dw: 200,
    dh: 400,
  });
});
