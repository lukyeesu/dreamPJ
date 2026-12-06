import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStarterTemplate,
  createMoneyCakeObject,
  createPngBoardObject,
  createPrimitiveObject,
} from '../src/constants/studioCatalog.js';
import {
  normalizeKeyframes,
  getTimelineDurationSec,
  evaluateCameraAtTime,
  buildCinematicPresets,
} from '../src/engine/videoCameraSpline.js';

function assertFiniteVec3(vec, label = 'vec3') {
  assert.ok(Array.isArray(vec) && vec.length === 3, `${label} must be a 3-element array`);
  for (let i = 0; i < 3; i += 1) {
    assert.ok(Number.isFinite(vec[i]), `${label}[${i}] must be finite, got ${vec[i]}`);
  }
}

function assertVec3Close(actual, expected, eps = 1e-6, label = 'vec3') {
  assertFiniteVec3(actual, label);
  for (let i = 0; i < 3; i += 1) {
    assert.ok(
      Math.abs(actual[i] - expected[i]) <= eps,
      `${label}[${i}] expected ${expected[i]}, got ${actual[i]}`
    );
  }
}

describe('videoCameraSpline (Blender-style Centripetal Catmull-Rom & Cinematic Presets)', () => {
  it('normalizeKeyframes filters invalid items, sorts ascending, clamps values, and enforces unique monotonic timestamps', () => {
    const raw = [
      null,
      undefined,
      { id: 'bad_pos', timeSec: 1, position: [NaN, 1, 2], target: [0, 0, 0] },
      { id: 'bad_time', timeSec: Infinity, position: [0, 1, 2], target: [0, 0, 0] },
      {
        id: 'kf_late',
        label: 'ปลายทาง',
        timeSec: 6,
        holdSec: -3,
        easing: 'invalid_easing',
        position: [4, 2, 5],
        target: [0, 1, 0],
        fov: 120,
      },
      {
        id: 'kf_first',
        label: 'เริ่ม',
        timeSec: -2,
        holdSec: 0.5,
        easing: 'linear',
        position: [0, 1.5, 6],
        target: [0, 1, 0],
        fov: 10,
      },
      {
        id: 'kf_tie',
        label: 'ซ้ำเวลา',
        timeSec: 0,
        holdSec: 0,
        easing: 'easeInOut',
        position: [1, 1.5, 6],
        target: [0, 1, 0],
        fov: 45,
      },
    ];

    const norm = normalizeKeyframes(raw);
    assert.equal(norm.length, 3);

    // Sorted ascending & negative time clamped to 0
    assert.equal(norm[0].id, 'kf_first');
    assert.equal(norm[0].timeSec, 0);
    assert.equal(norm[0].fov, 18); // clamped from 10
    assert.equal(norm[0].easing, 'linear');

    // Tied timestamp nudged by +0.01
    assert.equal(norm[1].id, 'kf_tie');
    assert.equal(norm[1].timeSec, 0.01);
    assert.equal(norm[1].easing, 'easeInOut');

    // Late keyframe clamped cleanly
    assert.equal(norm[2].id, 'kf_late');
    assert.equal(norm[2].timeSec, 6);
    assert.equal(norm[2].holdSec, 0); // clamped from -3
    assert.equal(norm[2].fov, 85); // clamped from 120
    assert.equal(norm[2].easing, 'smooth'); // fallback from invalid

    // Strictly monotonic
    assert.ok(norm[0].timeSec < norm[1].timeSec && norm[1].timeSec < norm[2].timeSec);
  });

  it('evaluateCameraAtTime matches exact endpoints, stays stationary during holdSec, and never produces NaN', () => {
    const keyframes = [
      {
        id: 'a',
        label: 'Start',
        timeSec: 0,
        holdSec: 1.0,
        easing: 'smooth',
        position: [0, 1.6, 6.0],
        target: [0, 1.0, 0],
        fov: 42,
      },
      {
        id: 'b',
        label: 'SamePosDuplicate',
        timeSec: 4.0,
        holdSec: 0.5,
        easing: 'smooth',
        position: [0, 1.6, 6.0], // intentional identical point to test anti-NaN guard
        target: [0, 1.0, 0],
        fov: 38,
      },
      {
        id: 'c',
        label: 'End',
        timeSec: 8.0,
        holdSec: 1.2,
        easing: 'smooth',
        position: [3.2, 2.4, 4.1],
        target: [0.2, 1.2, -0.3],
        fov: 46,
      },
    ];

    const duration = getTimelineDurationSec(keyframes);
    assert.equal(duration, 9.2);

    // Exact match at t = 0
    const atStart = evaluateCameraAtTime(keyframes, 0);
    assertVec3Close(atStart.position, keyframes[0].position, 1e-9, 'start.position');
    assertVec3Close(atStart.target, keyframes[0].target, 1e-9, 'start.target');
    assert.equal(atStart.fov, 42);

    // Stationary during initial holdSec [0, 1.0]
    for (const t of [0.2, 0.5, 0.99, 1.0]) {
      const held = evaluateCameraAtTime(keyframes, t);
      assertVec3Close(held.position, keyframes[0].position, 1e-9, `hold(${t}).position`);
      assertVec3Close(held.target, keyframes[0].target, 1e-9, `hold(${t}).target`);
      assert.equal(held.fov, 42);
    }

    // Stationary during intermediate holdSec [4.0, 4.5]
    for (const t of [4.0, 4.25, 4.5]) {
      const held = evaluateCameraAtTime(keyframes, t);
      assertVec3Close(held.position, keyframes[1].position, 1e-9, `midHold(${t}).position`);
      assert.equal(held.fov, 38);
    }

    // Exact match at t = last.timeSec and t = duration (final hold)
    const atLast = evaluateCameraAtTime(keyframes, 8.0);
    const atDuration = evaluateCameraAtTime(keyframes, duration);
    assertVec3Close(atLast.position, keyframes[2].position, 1e-9, 'last.position');
    assertVec3Close(atDuration.position, keyframes[2].position, 1e-9, 'duration.position');
    assertVec3Close(atDuration.target, keyframes[2].target, 1e-9, 'duration.target');
    assert.equal(atDuration.fov, 46);

    // Dense sampling: zero NaNs across 200 samples
    const samples = 200;
    for (let i = 0; i <= samples; i += 1) {
      const t = (duration * i) / samples;
      const pose = evaluateCameraAtTime(keyframes, t);
      assertFiniteVec3(pose.position, `sample(${t}).position`);
      assertFiniteVec3(pose.target, `sample(${t}).target`);
      assert.ok(Number.isFinite(pose.fov), `sample(${t}).fov must be finite`);
      assert.ok(Number.isInteger(pose.segmentIndex), `sample(${t}).segmentIndex must be integer`);
    }

    // Empty keyframes returns safe default pose
    assert.equal(getTimelineDurationSec([]), 0);
    const fallback = evaluateCameraAtTime([], 3.5);
    assertFiniteVec3(fallback.position, 'fallback.position');
    assertFiniteVec3(fallback.target, 'fallback.target');
  });

  it('Centripetal Catmull-Rom produces smooth intermediate motion without wild overshoot on sharp wide-to-closeup transitions', () => {
    // Classic sharp transition test: far wide shot -> tight closeup -> subtle pan -> far pullback
    // Uniform Catmull-Rom wildly overshoots on short segments flanked by long segments;
    // Centripetal Catmull-Rom (alpha=0.5) stays tightly bounded.
    const keyframes = [
      {
        id: 'wide_start',
        timeSec: 0,
        holdSec: 0,
        easing: 'smooth',
        position: [-8.0, 3.0, 10.0],
        target: [0, 1.2, 0],
        fov: 42,
      },
      {
        id: 'closeup_left',
        timeSec: 4,
        holdSec: 0,
        easing: 'smooth',
        position: [-0.4, 1.2, 1.2],
        target: [-0.3, 1.1, 0],
        fov: 36,
      },
      {
        id: 'closeup_right',
        timeSec: 7,
        holdSec: 0,
        easing: 'smooth',
        position: [0.4, 1.2, 1.2],
        target: [0.3, 1.1, 0],
        fov: 36,
      },
      {
        id: 'wide_end',
        timeSec: 11,
        holdSec: 0,
        easing: 'smooth',
        position: [8.0, 3.0, 10.0],
        target: [0, 1.2, 0],
        fov: 42,
      },
    ];

    // Inspect the short closeup segment [4s, 7s] where Z stays at 1.2 and X moves -0.4 -> +0.4
    let minZ = Infinity;
    let maxZ = -Infinity;
    let maxStepDist = 0;
    let prevPos = null;

    for (let i = 0; i <= 60; i += 1) {
      const t = 4 + (3 * i) / 60;
      const pose = evaluateCameraAtTime(keyframes, t);
      assertFiniteVec3(pose.position, `closeup(${t})`);
      minZ = Math.min(minZ, pose.position[2]);
      maxZ = Math.max(maxZ, pose.position[2]);
      if (prevPos) {
        const step = Math.hypot(
          pose.position[0] - prevPos[0],
          pose.position[1] - prevPos[1],
          pose.position[2] - prevPos[2]
        );
        maxStepDist = Math.max(maxStepDist, step);
      }
      prevPos = pose.position;
    }

    // With Centripetal Catmull-Rom, Z must not plunge behind the object (Z <= 0) or wildly loop out
    assert.ok(minZ > 0.3, `Expected controlled centripetal Z >= 0.3, got minZ=${minZ}`);
    assert.ok(maxZ < 2.2, `Expected no wild outward overshoot, got maxZ=${maxZ}`);
    assert.ok(maxStepDist < 0.15, `Expected smooth small steps, got maxStepDist=${maxStepDist}`);

    // Verify linear and easeInOut easings also work accurately
    const linearKfs = [
      { id: 'l1', timeSec: 0, easing: 'linear', position: [0, 0, 0], target: [0, 0, 0], fov: 40 },
      { id: 'l2', timeSec: 4, easing: 'linear', position: [4, 8, 12], target: [0, 2, 0], fov: 60 },
    ];
    const midLin = evaluateCameraAtTime(linearKfs, 2);
    assertVec3Close(midLin.position, [2, 4, 6], 1e-6, 'linear midpoint');
    assert.equal(midLin.fov, 50);

    const easeKfs = [
      { id: 'e1', timeSec: 0, easing: 'easeInOut', position: [0, 0, 0], target: [0, 0, 0], fov: 40 },
      { id: 'e2', timeSec: 4, easing: 'easeInOut', position: [10, 0, 0], target: [0, 0, 0], fov: 40 },
    ];
    const q1Ease = evaluateCameraAtTime(easeKfs, 1); // u=0.25 -> smoothstep=0.15625 -> x=1.5625
    assert.ok(Math.abs(q1Ease.position[0] - 1.5625) < 1e-6);
  });

  it('buildCinematicPresets returns valid non-empty presets with positive durations and finite coordinates', () => {
    const starter = buildStarterTemplate('midnight_backdrop');
    const boundsM = { minX: -2.2, maxX: 2.2, minY: 0, maxY: 2.5, minZ: -1.0, maxZ: 1.0 };

    const presets = buildCinematicPresets(boundsM, starter.objects, 16 / 9, 42);
    assert.ok(presets && typeof presets === 'object');

    // 1. cinematic_showcase
    assert.equal(presets.cinematic_showcase.length, 7);
    assert.ok(getTimelineDurationSec(presets.cinematic_showcase) >= 26.5);

    // 2. turntable_360 (9 keyframes: 0, 2, ..., 16s, closing cleanly to start)
    assert.equal(presets.turntable_360.length, 9);
    assert.equal(getTimelineDurationSec(presets.turntable_360), 16);
    assertVec3Close(
      presets.turntable_360[0].position,
      presets.turntable_360[8].position,
      1e-6,
      'turntable_360 loop closure'
    );

    // 3. detail_tour (excludes carpets and lights, sorts L-to-R, max 5 stops + start + finale)
    const customObjects = [
      createPrimitiveObject('carpet', { id: 'c1', name: 'พรม', positionCm: [0, 0, 0] }),
      createPngBoardObject({ id: 'b_right', name: 'บอร์ดขวา', positionCm: [140, 0, 0] }),
      createMoneyCakeObject({ id: 'cake_mid', name: 'เค้กเงินกลาง', positionCm: [0, 0, 40] }),
      createPngBoardObject({ id: 'b_left', name: 'บอร์ดซ้าย', positionCm: [-140, 0, 0] }),
    ];
    const customPresets = buildCinematicPresets(boundsM, customObjects, 16 / 9, 42);
    // Start + 3 focal objects (carpet excluded) + Finale = 5 keyframes
    assert.equal(customPresets.detail_tour.length, 5);
    assert.ok(customPresets.detail_tour[1].label.includes('บอร์ดซ้าย'));
    assert.ok(customPresets.detail_tour[2].label.includes('เค้กเงินกลาง'));
    assert.ok(customPresets.detail_tour[3].label.includes('บอร์ดขวา'));

    // Validate every keyframe & dense evaluations across all 3 presets
    for (const [name, kfs] of Object.entries(presets)) {
      assert.ok(Array.isArray(kfs) && kfs.length >= 2, `${name} must have >= 2 keyframes`);
      const dur = getTimelineDurationSec(kfs);
      assert.ok(dur > 0, `${name} must have positive duration`);

      for (const kf of kfs) {
        assert.ok(typeof kf.id === 'string' && kf.id.length > 0);
        assert.ok(typeof kf.label === 'string' && kf.label.length > 0);
        assert.ok(Number.isFinite(kf.timeSec) && kf.timeSec >= 0);
        assert.ok(Number.isFinite(kf.holdSec) && kf.holdSec >= 0);
        assert.ok(Number.isFinite(kf.fov) && kf.fov >= 18 && kf.fov <= 85);
        assertFiniteVec3(kf.position, `${name}.${kf.id}.position`);
        assertFiniteVec3(kf.target, `${name}.${kf.id}.target`);
      }

      for (let s = 0; s <= 20; s += 1) {
        const pose = evaluateCameraAtTime(kfs, (dur * s) / 20);
        assertFiniteVec3(pose.position, `${name}.eval(${s}).position`);
        assertFiniteVec3(pose.target, `${name}.eval(${s}).target`);
        assert.ok(Number.isFinite(pose.fov));
      }
    }

    // Empty scene fallback still returns valid presets
    const emptyPresets = buildCinematicPresets(null, [], 9 / 16, 42);
    assert.ok(emptyPresets.cinematic_showcase.length >= 2);
    assert.ok(emptyPresets.turntable_360.length === 9);
    assert.ok(emptyPresets.detail_tour.length >= 3);
  });
});
