import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLayerParallaxOffset,
  computePolygonBounds,
  computeStopMotionWobbleRad,
  estimateBitmapBytes,
  seededNoise,
  subdivideDeckledPolygon,
} from './paperMath';
import { MOTION_TOKENS, PAPER_TOKENS, Z_PLANES } from '../tokens/canvasTokens';

test('seededNoise is deterministic and bounded in [-1, 1]', () => {
  const a = seededNoise(42, 7);
  const b = seededNoise(42, 7);
  const c = seededNoise(42, 8);
  assert.equal(a, b);
  assert.notEqual(a, c);
  for (let i = 0; i < 100; i++) {
    const v = seededNoise(1337, i);
    assert.ok(v >= -1 && v <= 1);
  }
});

test('subdivideDeckledPolygon subdivides edges deterministically within amplitude bounds', () => {
  const rect = [
    { x: 0, y: 0 },
    { x: 140, y: 0 },
    { x: 140, y: 70 },
    { x: 0, y: 70 },
  ];
  const run1 = subdivideDeckledPolygon(rect, 99, 14, 1.8, true);
  const run2 = subdivideDeckledPolygon(rect, 99, 14, 1.8, true);

  assert.deepEqual(run1, run2);
  // 2 * (140/14) + 2 * (70/14) = 30 vertices
  assert.equal(run1.length, 30);

  const bounds = computePolygonBounds(run1);
  assert.ok(bounds.minX >= -1.81 && bounds.maxX <= 141.81);
  assert.ok(bounds.minY >= -1.81 && bounds.maxY <= 71.81);
});

test('computeStopMotionWobbleRad steps at 10fps and zeros under reducedMotion', () => {
  const maxRad = (PAPER_TOKENS.wobbleMaxDeg * Math.PI) / 180;
  const t0 = computeStopMotionWobbleRad(0.01, 205, false);
  const t1 = computeStopMotionWobbleRad(0.08, 205, false);
  assert.equal(t0, t1, 'Same 100ms frame step should hold exact stop-motion wobble');
  assert.ok(Math.abs(t0) <= maxRad + 1e-9);

  // Confirm at least one step within 1 second changes value
  let changed = false;
  for (let step = 1; step < 10; step++) {
    if (computeStopMotionWobbleRad(step * 0.1 + 0.02, 205, false) !== t0) {
      changed = true;
      break;
    }
  }
  assert.equal(changed, true);

  assert.equal(computeStopMotionWobbleRad(0.5, 205, true), 0);
});

test('computeLayerParallaxOffset scales monotonically with Z-plane depth and halves for reducedMotion', () => {
  const z0 = computeLayerParallaxOffset(0, 1, 0, 0, 0, false);
  const z1 = computeLayerParallaxOffset(1, 1, 0, 0, 0, false);
  const z2 = computeLayerParallaxOffset(2, 1, 0, 0, 0, false);
  const z3 = computeLayerParallaxOffset(3, 1, 0, 0, 0, false);

  assert.ok(Math.abs(z0.x) < Math.abs(z1.x));
  assert.ok(Math.abs(z1.x) < Math.abs(z2.x));
  assert.ok(Math.abs(z2.x) < Math.abs(z3.x));
  assert.equal(z2.x, -MOTION_TOKENS.mouseParallaxMaxPx * Z_PLANES[2].parallaxX);

  const reduced = computeLayerParallaxOffset(2, 1, 0, 0, 0, true);
  assert.equal(reduced.x, z2.x * 0.5);
});

test('estimateBitmapBytes returns RGBA byte footprint', () => {
  assert.equal(estimateBitmapBytes(256, 256), 262144);
  assert.equal(estimateBitmapBytes(0, 100), 0);
});
