import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOAD_STAGES,
  computeWeightedProgress,
  getLoadStatusForProgress,
  lerpLoadProgress,
  shouldFinishLoader,
  validateCutoutSpecs,
} from './AssetLoader';
import type { CutoutSpec } from './PaperBaker';

test('LOAD_STAGES spans 0% to 100% contiguously with exact labels', () => {
  assert.equal(LOAD_STAGES[0].startPct, 0);
  assert.equal(LOAD_STAGES[LOAD_STAGES.length - 1].endPct, 100);
  for (let i = 1; i < LOAD_STAGES.length; i++) {
    assert.equal(LOAD_STAGES[i].startPct, LOAD_STAGES[i - 1].endPct);
  }
  assert.equal(getLoadStatusForProgress(0), 'Setting playbill type...');
  assert.equal(getLoadStatusForProgress(15), 'Pressing cotton paper grain...');
  assert.equal(getLoadStatusForProgress(50), 'Cutting stage silhouettes...');
  assert.equal(getLoadStatusForProgress(82), 'Tuning theatre acoustics...');
  assert.equal(getLoadStatusForProgress(97), 'Lighting the lantern...');
  assert.equal(getLoadStatusForProgress(100), 'Lighting the lantern...');
});

test('computeWeightedProgress clamps cleanly inside stage boundaries', () => {
  assert.equal(computeWeightedProgress(35, 75, 0, 10), 35);
  assert.equal(computeWeightedProgress(35, 75, 5, 10), 55);
  assert.equal(computeWeightedProgress(35, 75, 10, 10), 75);
  assert.equal(computeWeightedProgress(35, 75, 25, 10), 75);
  assert.equal(computeWeightedProgress(35, 75, -3, 10), 35);
});

test('lerpLoadProgress advances smoothly without regressing or overshooting', () => {
  let value = 0;
  for (let i = 0; i < 40; i++) {
    const next = lerpLoadProgress(value, 100, 0.14, 0.25);
    assert.ok(next >= value);
    assert.ok(next <= 100);
    value = next;
  }
  assert.equal(value, 100);
  assert.equal(lerpLoadProgress(60, 40), 60);
});

test('shouldFinishLoader enforces both 100% progress and minimum display floor', () => {
  assert.equal(shouldFinishLoader(99.9, 100, 400, 600), false);
  assert.equal(shouldFinishLoader(90, 100, 900, 600), false);
  assert.equal(shouldFinishLoader(99.8, 95, 900, 600), false);
  assert.equal(shouldFinishLoader(99.8, 100, 600, 600), true);
  assert.equal(shouldFinishLoader(100, 100, 850, 600), true);
});

test('validateCutoutSpecs rejects empty, duplicate, and degenerate cutouts', () => {
  const valid: CutoutSpec[] = [
    {
      id: 'panel-a',
      zLayer: 1,
      seed: 1,
      polygon: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
    },
  ];
  assert.doesNotThrow(() => validateCutoutSpecs(valid));
  assert.throws(() => validateCutoutSpecs([]));
  assert.throws(() => validateCutoutSpecs([valid[0], valid[0]]));
  assert.throws(() =>
    validateCutoutSpecs([
      {
        id: 'bad-poly',
        zLayer: 1,
        seed: 2,
        polygon: [
          { x: 0, y: 0 },
          { x: 5, y: 5 },
        ],
      },
    ]),
  );
});
