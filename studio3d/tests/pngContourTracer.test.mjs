import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractAlphaContours,
  buildExtrudedBoardGeometry,
  simplifyPolygon,
  smoothClosedPolygon,
  taubinSmoothClosedPolygon,
  pointInPolygon,
  polygonSignedArea,
} from '../src/engine/pngContourTracer.js';

function createRgbaBuffer(width, height, fillFn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const alpha = fillFn(x, y);
      data[idx] = 255;
      data[idx + 1] = 200;
      data[idx + 2] = 180;
      data[idx + 3] = alpha;
    }
  }
  return data;
}

describe('pngContourTracer (PNG Alpha -> 3D Die-Cut Extrude)', () => {
  it('falls back to full unit rectangle when image is completely transparent', () => {
    const empty = createRgbaBuffer(32, 32, () => 0);
    const { outerPolygons, holePolygons } = extractAlphaContours(empty, 32, 32);
    assert.equal(outerPolygons.length, 1);
    assert.equal(holePolygons.length, 0);
    assert.equal(outerPolygons[0].length, 4);
  });

  it('extracts outer silhouette AND inner cutout hole for hollow arch frame (like Ref Image 1/2)', () => {
    const w = 80;
    const h = 100;
    const rgba = createRgbaBuffer(w, h, (x, y) => {
      // Outer arch body: x in [10..70], y in [10..90]
      const insideOuter = x >= 10 && x <= 70 && y >= 10 && y <= 90;
      // Inner transparent arch hole: x in [24..56], y in [28..76]
      const insideHole = x >= 24 && x <= 56 && y >= 28 && y <= 76;
      return insideOuter && !insideHole ? 255 : 0;
    });

    const { outerPolygons, holePolygons } = extractAlphaContours(rgba, w, h);
    assert.equal(outerPolygons.length, 1, 'Expected 1 outer frame silhouette');
    assert.equal(holePolygons.length, 1, 'Expected 1 inner transparent cutout hole');

    // Verify hole center sits inside outer silhouette
    assert.equal(pointInPolygon([0.5, 0.5], outerPolygons[0]), true);
    assert.equal(pointInPolygon([0.5, 0.5], holePolygons[0]), true);
  });

  it('maps image top (y=0) to v=1 and image bottom (y=height) to v=0', () => {
    const w = 40;
    const h = 40;
    // Opaque only in top half (y < 20)
    const rgba = createRgbaBuffer(w, h, (x, y) => (x >= 5 && x <= 35 && y >= 2 && y <= 18 ? 255 : 0));
    const { outerPolygons } = extractAlphaContours(rgba, w, h);
    assert.equal(outerPolygons.length, 1);
    const minV = Math.min(...outerPolygons[0].map((p) => p[1]));
    const maxV = Math.max(...outerPolygons[0].map((p) => p[1]));
    assert.ok(minV >= 0.45, `Expected top half minV >= 0.45, got ${minV}`);
    assert.ok(maxV <= 1.0 && maxV >= 0.9, `Expected top half maxV near 1.0, got ${maxV}`);
  });

  it('builds centered Three.js ExtrudeGeometry with base at Y=0 and normalized [0..1] UVs', () => {
    const outer = [[[0.1, 0.0], [0.9, 0.0], [0.9, 1.0], [0.1, 1.0]]];
    const hole = [[[0.35, 0.25], [0.65, 0.25], [0.65, 0.75], [0.35, 0.75]]];
    const geo = buildExtrudedBoardGeometry(outer, hole, 1.2, 1.9, 0.01);
    geo.computeBoundingBox();

    const box = geo.boundingBox;
    assert.ok(box.min.y >= -0.01 && box.min.y <= 0.01, `Base should rest on Y=0, got ${box.min.y}`);
    assert.ok(Math.abs(box.max.y - 1.9) < 0.02, `Height should be ~1.9m, got ${box.max.y}`);
    assert.ok(Math.abs((box.min.x + box.max.x) / 2) < 0.02, 'Geometry should be centered on X=0');
    assert.ok(Math.abs((box.min.z + box.max.z) / 2) < 0.005, 'Geometry should be centered on Z=0');

    const uvAttr = geo.attributes.uv;
    assert.ok(uvAttr && uvAttr.count > 0);
    for (let i = 0; i < uvAttr.count; i += 1) {
      const u = uvAttr.getX(i);
      const v = uvAttr.getY(i);
      assert.ok(u >= -0.001 && u <= 1.001, `UV u out of [0..1]: ${u}`);
      assert.ok(v >= -0.001 && v <= 1.001, `UV v out of [0..1]: ${v}`);
    }

    // Must split cleanly into 3 material groups: 0=Front, 1=Edge, 2=Back (1-sided front + optional 2nd back image!)
    const groupIndices = geo.groups.map((g) => g.materialIndex).sort();
    assert.deepEqual(groupIndices, [0, 1, 2]);
    geo.dispose();
  });

  it('simplifies noisy polyline with Ramer-Douglas-Peucker', () => {
    const pts = [];
    for (let i = 0; i <= 20; i += 1) {
      pts.push([i, i === 10 ? 0.05 : 0]);
    }
    const simplified = simplifyPolygon(pts, 0.5);
    assert.ok(simplified.length < pts.length);
  });

  it('traces smooth wavy/sinusoidal silhouette with low max deviation from analytic curve', () => {
    const w = 200;
    const h = 200;
    const waveY = (x) => 48 + 14 * Math.sin(((x - 20) / 160) * Math.PI * 4);
    const rgba = createRgbaBuffer(w, h, (x, y) => {
      if (x < 20 || x > 180 || y > 176) return 0;
      const dist = y - waveY(x);
      if (dist <= -1.2) return 0;
      if (dist >= 1.2) return 255;
      return Math.round(((dist + 1.2) / 2.4) * 255);
    });

    const { outerPolygons, holePolygons } = extractAlphaContours(rgba, w, h);
    assert.equal(outerPolygons.length, 1);
    assert.equal(holePolygons.length, 0);

    const poly = outerPolygons[0];
    const wavePts = poly.filter(([u, v]) => u >= 0.15 && u <= 0.85 && v > 0.5);
    assert.ok(wavePts.length >= 16, `Expected smooth wave sampling (>=16 pts), got ${wavePts.length}`);

    // Analytic y where anti-aliased alpha ramp equals default threshold 115
    const isoOffset = (115 / 255) * 2.4 - 1.2;
    let maxDevPx = 0;
    for (const [u, v] of wavePts) {
      const px = u * w;
      const py = (1 - v) * h;
      const expectedY = waveY(px) + isoOffset;
      const dev = Math.abs(py - expectedY);
      if (dev > maxDevPx) maxDevPx = dev;
    }
    assert.ok(maxDevPx <= 1.25, `Expected max wave deviation <= 1.25px, got ${maxDevPx.toFixed(3)}px`);
  });

  it('retains crisp 90-degree corners on sharp rectangle after smoothing', () => {
    // Direct unit check on smoothClosedPolygon with exact 90-degree box
    const exactBox = [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ];
    const directSmoothed = smoothClosedPolygon(exactBox, 2, 0.65);
    assert.deepEqual(directSmoothed, exactBox, '90-degree box corners must remain verbatim');

    // End-to-end RGBA rectangle extraction check
    const w = 160;
    const h = 160;
    const x0 = 24;
    const x1 = 136;
    const y0 = 20;
    const y1 = 140;
    const rgba = createRgbaBuffer(w, h, (x, y) =>
      x >= x0 && x < x1 && y >= y0 && y < y1 ? 255 : 0
    );

    const { outerPolygons } = extractAlphaContours(rgba, w, h);
    assert.equal(outerPolygons.length, 1);
    const poly = outerPolygons[0];

    const expectedCorners = [
      [x0 / w, 1 - y0 / h],
      [x1 / w, 1 - y0 / h],
      [x1 / w, 1 - y1 / h],
      [x0 / w, 1 - y1 / h],
    ];
    for (const [cx, cy] of expectedCorners) {
      const minDist = Math.min(...poly.map(([u, v]) => Math.hypot(u - cx, v - cy)));
      assert.ok(
        minDist <= 0.012,
        `Corner (${cx.toFixed(3)}, ${cy.toFixed(3)}) rounded away; nearest vertex dist=${minDist.toFixed(4)}`
      );
    }

    const expectedArea = ((x1 - x0) / w) * ((y1 - y0) / h);
    const actualArea = Math.abs(polygonSignedArea(poly));
    assert.ok(
      Math.abs(actualArea - expectedArea) / expectedArea < 0.02,
      `Rectangle area drifted too far: expected ${expectedArea.toFixed(4)}, got ${actualArea.toFixed(4)}`
    );
  });

  it('builds unbeveled geometry with strict [0,1,2] groups and clean front/back face normals', () => {
    const outer = [
      [
        [0.12, 0.0],
        [0.88, 0.0],
        [0.92, 0.55],
        [0.5, 1.0],
        [0.08, 0.55],
      ],
    ];
    const hole = [
      [
        [0.36, 0.28],
        [0.64, 0.28],
        [0.64, 0.62],
        [0.36, 0.62],
      ],
    ];
    const thicknessM = 0.012;
    const geo = buildExtrudedBoardGeometry(outer, hole, 1.2, 1.8, thicknessM);
    geo.computeBoundingBox();

    assert.ok(
      Math.abs(geo.boundingBox.max.z - thicknessM / 2) < 1e-5 &&
        Math.abs(geo.boundingBox.min.z + thicknessM / 2) < 1e-5,
      `Expected exact unbeveled thickness ${thicknessM}, got z=[${geo.boundingBox.min.z}, ${geo.boundingBox.max.z}]`
    );

    const groupIndices = geo.groups.map((g) => g.materialIndex).sort();
    assert.deepEqual(groupIndices, [0, 1, 2]);

    const pos = geo.attributes.position;
    for (const group of geo.groups) {
      assert.ok(group.count > 0 && group.count % 3 === 0);
      for (let i = group.start; i < group.start + group.count; i += 3) {
        const x0 = pos.getX(i);
        const y0 = pos.getY(i);
        const z0 = pos.getZ(i);
        const e1x = pos.getX(i + 1) - x0;
        const e1y = pos.getY(i + 1) - y0;
        const e1z = pos.getZ(i + 1) - z0;
        const e2x = pos.getX(i + 2) - x0;
        const e2y = pos.getY(i + 2) - y0;
        const e2z = pos.getZ(i + 2) - z0;
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const len = Math.hypot(nx, ny, nz) || 1;
        const unitNz = nz / len;

        if (group.materialIndex === 0) {
          assert.ok(unitNz > 0.85, `Group 0 (front) triangle must have nz > 0.85, got ${unitNz}`);
        } else if (group.materialIndex === 2) {
          assert.ok(unitNz < -0.85, `Group 2 (back) triangle must have nz < -0.85, got ${unitNz}`);
        } else {
          assert.ok(
            Math.abs(unitNz) <= 0.85,
            `Group 1 (edge) triangle must have |nz| <= 0.85, got ${unitNz}`
          );
        }
      }
    }

    geo.dispose();
  });

  it('traces high-precision circular disc with zero shrinkage and <= 0.9px radial deviation', () => {
    const w = 300;
    const h = 300;
    const cx = 150;
    const cy = 150;
    const radius = 110;

    // Smooth 2px anti-aliased edge centered at exact radius R = 110
    const rgba = createRgbaBuffer(w, h, (x, y) => {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (dist <= radius - 1) return 255;
      if (dist >= radius + 1) return 0;
      return Math.round(((radius + 1 - dist) / 2) * 255);
    });

    const { outerPolygons, holePolygons } = extractAlphaContours(rgba, w, h);
    assert.equal(outerPolygons.length, 1, 'Expected 1 outer circular silhouette');
    assert.equal(holePolygons.length, 0, 'Expected no holes');

    const poly = outerPolygons[0];
    assert.ok(poly.length >= 48, `Expected smooth dense circle (>=48 pts), got ${poly.length}`);

    let maxRadialDevPx = 0;
    for (const [u, v] of poly) {
      const px = u * w;
      const py = (1 - v) * h;
      const r = Math.hypot(px - cx, py - cy);
      const dev = Math.abs(r - radius);
      if (dev > maxRadialDevPx) maxRadialDevPx = dev;
    }

    assert.ok(
      maxRadialDevPx <= 0.9,
      `Expected circular max radial deviation <= 0.9px (zero shrinkage/facets), got ${maxRadialDevPx.toFixed(3)}px`
    );

    // Direct Taubin zero-shrinkage guard check on small inputs
    const tiny = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    assert.deepEqual(taubinSmoothClosedPolygon(tiny), tiny);
  });

  it('preserves sharp concave V-notch on double-lobe wave without bridging across the valley', () => {
    const w = 300;
    const h = 240;
    const c1x = 105;
    const c2x = 195;
    const cy = 130;
    const r = 78;

    // Analytic top concave V-notch intersection of the two circles
    const halfSpan = (c2x - c1x) * 0.5;
    const notchTipX = (c1x + c2x) * 0.5;
    const notchTipY = cy - Math.sqrt(r * r - halfSpan * halfSpan);

    // Union of two overlapping anti-aliased circles (signed distance = min(d1, d2) - r)
    const rgba = createRgbaBuffer(w, h, (x, y) => {
      const px = x + 0.5;
      const py = y + 0.5;
      const d1 = Math.hypot(px - c1x, py - cy) - r;
      const d2 = Math.hypot(px - c2x, py - cy) - r;
      const sdf = Math.min(d1, d2);
      if (sdf <= -1) return 255;
      if (sdf >= 1) return 0;
      return Math.round(((1 - sdf) / 2) * 255);
    });

    const { outerPolygons, holePolygons } = extractAlphaContours(rgba, w, h);
    assert.equal(outerPolygons.length, 1, 'Expected single unified double-lobe silhouette');
    assert.equal(holePolygons.length, 0, 'Expected no holes');

    const poly = outerPolygons[0];

    // Probe point inside the concave V-notch valley (outside opaque artwork) must NOT be bridged
    const probeX = notchTipX;
    const probeY = notchTipY - 4.5;
    const probeUV = [probeX / w, 1 - probeY / h];
    assert.equal(
      pointInPolygon(probeUV, poly),
      false,
      'Concave V-notch valley was bridged across; probe point should remain outside polygon'
    );

    // Contour must retain a vertex close to the true concave V-notch tip
    let minTipDistPx = Infinity;
    for (const [u, v] of poly) {
      const px = u * w;
      const py = (1 - v) * h;
      const d = Math.hypot(px - notchTipX, py - notchTipY);
      if (d < minTipDistPx) minTipDistPx = d;
    }
    assert.ok(
      minTipDistPx <= 1.8,
      `Expected vertex within <= 1.8px of V-notch tip (${notchTipX.toFixed(1)}, ${notchTipY.toFixed(1)}), got ${minTipDistPx.toFixed(3)}px`
    );
  });
});
