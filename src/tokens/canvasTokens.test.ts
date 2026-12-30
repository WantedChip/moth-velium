import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DPR,
  PALETTE,
  STAGE_ASPECT,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  Z_PLANES,
  computeStageViewport,
  screenToLogical,
} from './canvasTokens';

test('Z_PLANES defines 4 ordered depth planes with monotonic scale and parallax', () => {
  assert.equal(Object.keys(Z_PLANES).length, 4);
  assert.equal(Z_PLANES[0].playable, true);
  assert.equal(Z_PLANES[1].playable, true);
  assert.equal(Z_PLANES[2].playable, true);
  assert.equal(Z_PLANES[3].playable, false);

  assert.ok(Z_PLANES[0].scale < Z_PLANES[1].scale);
  assert.ok(Z_PLANES[1].scale < Z_PLANES[2].scale);
  assert.ok(Z_PLANES[2].scale < Z_PLANES[3].scale);

  assert.ok(Z_PLANES[0].parallaxX < Z_PLANES[1].parallaxX);
  assert.ok(Z_PLANES[1].parallaxX < Z_PLANES[2].parallaxX);
  assert.ok(Z_PLANES[2].parallaxX < Z_PLANES[3].parallaxX);

  assert.equal(Z_PLANES[0].audioLowPassHz, 1200);
  assert.equal(Z_PLANES[1].audioLowPassHz, 4800);
  assert.equal(Z_PLANES[2].audioLowPassHz, 14000);
  assert.equal(Z_PLANES[3].audioLowPassHz, null);
});

test('palette matches core nocturnal cardstock hex tokens', () => {
  assert.equal(PALETTE.stage.void, '#090b14');
  assert.equal(PALETTE.paper.cutRim, '#f2eadc');
  assert.equal(PALETTE.accent.brass, '#d4a259');
  assert.equal(PALETTE.accent.vellumGlyph, '#7ae0c3');
});

test('computeStageViewport fits exact 16:9 across wide, tall, and mobile containers', () => {
  const exact = computeStageViewport(1280, 720, 1);
  assert.equal(exact.cssWidth, 1280);
  assert.equal(exact.cssHeight, 720);
  assert.equal(exact.backingWidth, 1280);
  assert.equal(exact.backingHeight, 720);
  assert.equal(exact.dpr, 1);

  // Desktop 1440x900 (16:10 -> constrained by width)
  const desktop = computeStageViewport(1440, 900, 2);
  assert.equal(desktop.cssWidth, 1440);
  assert.equal(desktop.cssHeight, 810);
  assert.equal(desktop.backingWidth, 2880);
  assert.equal(desktop.backingHeight, 1620);
  assert.equal(desktop.dpr, 2);

  // Ultrawide 2560x1080 (constrained by height)
  const ultrawide = computeStageViewport(2560, 1080, 1.5);
  assert.equal(ultrawide.cssHeight, 1080);
  assert.equal(ultrawide.cssWidth, 1920);
  assert.ok(Math.abs(ultrawide.cssWidth / ultrawide.cssHeight - STAGE_ASPECT) < 0.001);

  // Mobile 390x844 (constrained by width)
  const mobile = computeStageViewport(390, 844, 3);
  assert.equal(mobile.cssWidth, 390);
  assert.ok(Math.abs(mobile.cssHeight - 219.38) < 0.01);
  assert.equal(mobile.dpr, MAX_DPR);
  assert.equal(mobile.backingWidth, 780);
});

test('computeStageViewport guards zero and invalid inputs', () => {
  const zero = computeStageViewport(0, 720, 2);
  assert.equal(zero.backingWidth, 0);
  assert.equal(zero.backingHeight, 0);
  assert.equal(zero.scale, 0);

  const nanDpr = computeStageViewport(1280, 720, Number.NaN);
  assert.equal(nanDpr.dpr, 1);
  assert.equal(nanDpr.backingWidth, STAGE_WIDTH);
  assert.equal(nanDpr.backingHeight, STAGE_HEIGHT);
});

test('screenToLogical maps pointer coordinates onto 1280x720 stage space', () => {
  const rect = { left: 100, top: 50, width: 640, height: 360 };
  const topLeft = screenToLogical(100, 50, rect);
  assert.deepEqual(topLeft, { x: 0, y: 0 });

  const center = screenToLogical(420, 230, rect);
  assert.deepEqual(center, { x: STAGE_WIDTH / 2, y: STAGE_HEIGHT / 2 });

  const bottomRight = screenToLogical(740, 410, rect);
  assert.deepEqual(bottomRight, { x: STAGE_WIDTH, y: STAGE_HEIGHT });
});
