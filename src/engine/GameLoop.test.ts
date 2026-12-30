import test from 'node:test';
import assert from 'node:assert/strict';
import { FixedStepAccumulator } from './GameLoop';

test('FixedStepAccumulator steps cleanly at 60Hz and clamps huge frame deltas', () => {
  const stepper = new FixedStepAccumulator(1 / 60, 0.05);
  let steps = 0;

  // 1 full 60Hz frame
  const alpha1 = stepper.advance(1 / 60, () => {
    steps++;
  });
  assert.equal(steps, 1);
  assert.ok(alpha1 >= 0 && alpha1 < 1);

  // Huge 2-second stall gets clamped to 0.05s (3 steps max)
  steps = 0;
  stepper.advance(2.0, () => {
    steps++;
  });
  assert.equal(steps, 3);
  assert.ok(Math.abs(stepper.getElapsedSec() - 4 / 60) < 0.0001);
});

test('FixedStepAccumulator accumulates sub-frame deltas across ticks', () => {
  const stepper = new FixedStepAccumulator(1 / 60, 0.05);
  let steps = 0;

  const alphaA = stepper.advance(1 / 120, () => {
    steps++;
  });
  assert.equal(steps, 0);
  assert.ok(alphaA > 0.45 && alphaA < 0.55);

  stepper.advance(1 / 120, () => {
    steps++;
  });
  assert.equal(steps, 1);

  stepper.reset();
  assert.equal(stepper.getElapsedSec(), 0);
});
