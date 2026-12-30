import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGECRAFT_CONSTANTS,
  createCheckpoint,
  createRespawnTransition,
  findNearbyPullTab,
  getPullTabPlatforms,
  getSolidVellumBridgePlatforms,
  isExitArchUnlocked,
  isPlayerAtExitArch,
  isPointInAnyCastShadow,
  stepPullTabs,
  stepRespawnTransition,
  stepShadowMoths,
  stepVellumBridges,
  togglePullTab,
  triggerRespawn,
  updateActiveCheckpoint,
  type ExitArch,
  type PullTab,
  type ShadowMoth,
  type VellumBridge,
} from './Stagecraft';
import { createInitialPlayer } from './Physics';
import type { ShadowCaster, WaxSealBrazier } from './Lighting';

function makePullTab(): PullTab {
  return {
    id: 'tab-gap-z2',
    label: 'Bridge',
    zLayer: 2,
    ringX: 560,
    ringY: 530,
    ringRadius: 14,
    interactRadius: 88,
    panelId: 'bridge-panel-z2',
    panelWidth: 260,
    panelHeight: 24,
    closedX: 340,
    closedY: 590,
    openX: 600,
    openY: 590,
    trackMinX: 340,
    trackMaxX: 860,
    trackY: 590,
    progress: 0,
    targetProgress: 0,
    velocity: 0,
    ringPullOffset: 0,
  };
}

test('PullTab toggles with spring overshoot, settles cleanly, and exposes moving SolidPlatform', () => {
  const tab = makePullTab();
  assert.equal(getPullTabPlatforms([tab])[0].x, 340);

  const nearby = findNearbyPullTab([tab], 550, 590, 2);
  assert.equal(nearby?.id, tab.id);
  assert.equal(findNearbyPullTab([tab], 550, 590, 1), null);

  assert.equal(togglePullTab(tab), 1);

  let maxProgress = 0;
  for (let i = 0; i < 90; i++) {
    stepPullTabs([tab], 1 / 60);
    if (tab.progress > maxProgress) {
      maxProgress = tab.progress;
    }
  }
  assert.ok(maxProgress > 1.0, `expected tactile spring overshoot > 1.0, got ${maxProgress}`);
  assert.ok(Math.abs(tab.progress - 1) < 0.01);
  assert.equal(getPullTabPlatforms([tab])[0].x, 600);
});

test('VellumBridge becomes solid only when illuminated by a focused beam with oil', () => {
  const bridges: VellumBridge[] = [
    {
      id: 'vb-test',
      x: 300,
      y: 460,
      width: 180,
      height: 18,
      zLayer: 1,
      revealAlpha: 0,
      solid: false,
    },
  ];

  // Unfocused beam leaves bridge phantom
  stepVellumBridges(bridges, 120, 460, 0, false, 100, 0.5);
  assert.equal(bridges[0].solid, false);
  assert.equal(getSolidVellumBridgePlatforms(bridges).length, 0);

  // Focused beam with empty oil leaves bridge phantom
  stepVellumBridges(bridges, 120, 460, 0, true, 0, 0.5);
  assert.equal(bridges[0].solid, false);

  // Focused beam with oil reveals & solidifies bridge
  stepVellumBridges(bridges, 120, 460, 0, true, 90, 0.25);
  assert.ok(bridges[0].revealAlpha >= STAGECRAFT_CONSTANTS.vellumBridgeSolidThreshold);
  assert.equal(bridges[0].solid, true);
  assert.equal(getSolidVellumBridgePlatforms(bridges).length, 1);

  // Turning away fades gently back to non-solid
  stepVellumBridges(bridges, 120, 460, Math.PI, true, 90, 2.5);
  assert.equal(bridges[0].solid, false);
});

test('isPointInAnyCastShadow detects cast shadow behind solid pillar relative to stage lamps', () => {
  const casters: ShadowCaster[] = [
    { id: 'pillar', x: 500, y: 400, width: 70, height: 140, zLayer: 2, castsShadow: true },
  ];
  const lights = [{ x: 300, y: 450 }];

  // Right behind the pillar relative to light at x=300
  assert.equal(isPointInAnyCastShadow(650, 480, 2, casters, lights), true);
  // In front of the pillar facing the light
  assert.equal(isPointInAnyCastShadow(420, 480, 2, casters, lights), false);
  // Far beyond the tight stealth shadow pocket
  assert.equal(isPointInAnyCastShadow(1050, 480, 2, casters, lights), false);
});

test('ShadowMoth respects Z-layer isolation, cast-shadow stealth, and focused lantern repulsion', () => {
  const makeMoth = (): ShadowMoth => ({
    id: 'm1',
    x: 400,
    y: 550,
    baseY: 550,
    width: 38,
    height: 28,
    zLayer: 2,
    patrolMinX: 300,
    patrolMaxX: 600,
    speed: 65,
    direction: 1,
    wingPhase: 0,
    bobAmp: 6,
    bobSeed: 0,
    repelVx: 0,
    dazzledMs: 0,
    alertLevel: 0,
  });

  // 1. Different Z-layer is completely safe
  const m1 = makeMoth();
  const resDiffZ = stepShadowMoths(
    [m1],
    { x: 400, y: 570, width: 28, height: 48, zLayer: 1 },
    false,
    false,
    300,
    550,
    0,
    false,
    100,
    1,
    false,
    1 / 60,
  );
  assert.equal(resDiffZ.hitPlayer, false);

  // 2. Hidden in cast shadow passes harmlessly even on the same Z-plane
  const m2 = makeMoth();
  const resHidden = stepShadowMoths(
    [m2],
    { x: 400, y: 570, width: 28, height: 48, zLayer: 2 },
    true,
    false,
    300,
    550,
    0,
    false,
    100,
    1,
    false,
    1 / 60,
  );
  assert.equal(resHidden.hitPlayer, false);

  // 3. Focused beam dazzles and pushes moth away, preventing collision
  const m3 = makeMoth();
  const resBeam = stepShadowMoths(
    [m3],
    { x: 385, y: 570, width: 28, height: 48, zLayer: 2 },
    false,
    false,
    250,
    550,
    0,
    true,
    100,
    1,
    false,
    1 / 60,
  );
  assert.equal(resBeam.hitPlayer, false);
  assert.equal(resBeam.dazzledCount, 1);
  assert.ok(m3.repelVx > 100);
  assert.ok(m3.dazzledMs > 0);

  // 4. Exposed contact on same Z-plane triggers hazard hit
  const m4 = makeMoth();
  const resHit = stepShadowMoths(
    [m4],
    { x: 400, y: 570, width: 28, height: 48, zLayer: 2 },
    false,
    false,
    100,
    550,
    0,
    false,
    100,
    1,
    false,
    1 / 60,
  );
  assert.equal(resHit.hitPlayer, true);
});

test('Checkpoint updates at lit brazier and respawn completes fade-to-curtain reset in 400ms', () => {
  const checkpoint = createCheckpoint(250, 590, 2);
  const braziers: WaxSealBrazier[] = [
    { id: 'b2', x: 725, y: 460, zLayer: 1, lit: true, radius: 220, flickerSeed: 1 },
  ];

  assert.equal(updateActiveCheckpoint(checkpoint, braziers, 725, 460, 1), true);
  assert.equal(checkpoint.x, 725);
  assert.equal(checkpoint.zLayer, 1);

  const player = createInitialPlayer({
    minX: 0,
    maxX: 1600,
    worldWidth: 1600,
    fallResetY: 800,
    spawnX: 250,
    spawnY: 590,
    spawnZ: 2,
  });
  player.x = 1100;
  player.y = 590;
  player.zLayer = 2;

  const respawn = createRespawnTransition();
  assert.equal(triggerRespawn(respawn, 'moth'), true);
  assert.equal(respawn.deaths, 1);

  let midpointCount = 0;
  // Advance past 200ms midpoint
  stepRespawnTransition(respawn, player, checkpoint, () => { midpointCount++; }, 0.22);
  assert.equal(midpointCount, 1);
  assert.equal(player.x, 725);
  assert.equal(player.y, 460);
  assert.equal(player.zLayer, 1);
  assert.ok(respawn.invulnMs > 0);

  // Advance past 400ms completion
  const stillActive = stepRespawnTransition(respawn, player, checkpoint, () => { midpointCount++; }, 0.22);
  assert.equal(stillActive, false);
  assert.equal(respawn.fadeAlpha, 0);
});

test('ExitArch unlocks only when all required braziers are lit', () => {
  const arch: ExitArch = {
    id: 'exit',
    x: 1580,
    y: 590,
    width: 96,
    height: 136,
    zLayer: 2,
    requiredBraziers: 3,
  };
  const braziers: WaxSealBrazier[] = [
    { id: 'b1', x: 100, y: 590, zLayer: 2, lit: true, radius: 200, flickerSeed: 1 },
    { id: 'b2', x: 500, y: 460, zLayer: 1, lit: true, radius: 200, flickerSeed: 2 },
    { id: 'b3', x: 900, y: 590, zLayer: 2, lit: false, radius: 200, flickerSeed: 3 },
  ];

  assert.equal(isExitArchUnlocked(arch, braziers), false);
  braziers[2].lit = true;
  assert.equal(isExitArchUnlocked(arch, braziers), true);
  assert.equal(isPlayerAtExitArch(arch, 1585, 590, 2), true);
  assert.equal(isPlayerAtExitArch(arch, 1585, 590, 1), false);
});
