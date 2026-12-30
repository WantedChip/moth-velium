import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COURIER_CONSTANTS,
  canHopToLayer,
  computeTargetCameraX,
  createInitialPlayer,
  easeZHop,
  findGroundBelow,
  stepPlayerPhysics,
  type SolidPlatform,
  type StageBounds,
} from './Physics';
import type { InputSnapshot } from './InputManager';

const FIXED_DT = 1 / 60;

const IDLE_INPUT: InputSnapshot = {
  moveAxis: 0,
  jumpHeld: false,
  jumpBuffered: false,
  zHopDelta: 0,
  interactPressed: false,
  clickPoint: null,
  pointerX: 640,
  pointerY: 360,
  focusHeld: false,
  aimKeyDir: null,
  pointerActive: false,
};

const BOUNDS: StageBounds = {
  minX: 0,
  maxX: 1600,
  worldWidth: 1600,
  fallResetY: 800,
  spawnX: 200,
  spawnY: 500,
  spawnZ: 2,
};

const PLATFORMS: readonly SolidPlatform[] = [
  { id: 'z2-floor', x: 0, y: 500, width: 600, height: 100, zLayer: 2, oneWay: true },
  { id: 'z2-wall', x: 350, y: 400, width: 60, height: 100, zLayer: 2, oneWay: false },
  { id: 'z1-floor', x: 0, y: 460, width: 1200, height: 140, zLayer: 1, oneWay: true },
  { id: 'z0-floor', x: 0, y: 420, width: 1200, height: 180, zLayer: 0, oneWay: true },
];

test('easeZHop starts at 0, ends at 1, and follows cubic ease-out', () => {
  assert.equal(easeZHop(0), 0);
  assert.equal(easeZHop(1), 1);
  assert.ok(easeZHop(0.5) > 0.85);
});

test('courier accelerates, clamps to maxRunSpeed, decelerates, and stops against same-layer wall', () => {
  const player = createInitialPlayer(BOUNDS);
  // Settle onto floor
  stepPlayerPhysics(player, IDLE_INPUT, PLATFORMS, BOUNDS, FIXED_DT);
  assert.equal(player.grounded, true);

  for (let i = 0; i < 90; i++) {
    stepPlayerPhysics(player, { ...IDLE_INPUT, moveAxis: 1 }, PLATFORMS, BOUNDS, FIXED_DT);
  }
  // Should stop flush against left face of z2-wall (x=350) minus half courier width (14)
  assert.ok(Math.abs(player.x - (350 - COURIER_CONSTANTS.width * 0.5)) < 0.01);
  assert.equal(player.vx, 0);

  // Release input after reversing briefly
  for (let i = 0; i < 10; i++) {
    stepPlayerPhysics(player, { ...IDLE_INPUT, moveAxis: -1 }, PLATFORMS, BOUNDS, FIXED_DT);
  }
  const speedWhileMoving = Math.abs(player.vx);
  assert.ok(speedWhileMoving > 0 && speedWhileMoving <= COURIER_CONSTANTS.maxRunSpeed);

  for (let i = 0; i < 30; i++) {
    stepPlayerPhysics(player, IDLE_INPUT, PLATFORMS, BOUNDS, FIXED_DT);
  }
  assert.equal(player.vx, 0);
});

test('gravity and swept top collision prevent tunneling at high fall speed', () => {
  const player = createInitialPlayer({ ...BOUNDS, spawnY: 200 });
  player.vy = COURIER_CONSTANTS.maxFallSpeed;

  for (let i = 0; i < 60; i++) {
    stepPlayerPhysics(player, IDLE_INPUT, PLATFORMS, BOUNDS, FIXED_DT);
  }
  assert.equal(player.grounded, true);
  assert.equal(player.y, 500);
});

test('coyote time allows jumping within 100ms after walking off a ledge', () => {
  const player = createInitialPlayer({ ...BOUNDS, spawnX: 608, spawnY: 500 });
  stepPlayerPhysics(player, IDLE_INPUT, PLATFORMS, BOUNDS, FIXED_DT);
  assert.equal(player.grounded, true);

  // Walk past x=600 ledge so courier becomes airborne
  for (let i = 0; i < 15 && player.grounded; i++) {
    stepPlayerPhysics(player, { ...IDLE_INPUT, moveAxis: 1 }, PLATFORMS, BOUNDS, FIXED_DT);
  }
  assert.equal(player.grounded, false);
  assert.ok(player.coyoteTimerMs > 0);

  // Trigger buffered jump while coyote timer is still active
  const res = stepPlayerPhysics(
    player,
    { ...IDLE_INPUT, jumpBuffered: true, jumpHeld: true },
    PLATFORMS,
    BOUNDS,
    FIXED_DT,
  );
  assert.equal(res.jumped, true);
  assert.ok(player.vy < 0);
});

test('variable jump height cuts upward velocity when jump key releases early', () => {
  const player = createInitialPlayer(BOUNDS);
  stepPlayerPhysics(player, IDLE_INPUT, PLATFORMS, BOUNDS, FIXED_DT);

  stepPlayerPhysics(
    player,
    { ...IDLE_INPUT, jumpBuffered: true, jumpHeld: true },
    PLATFORMS,
    BOUNDS,
    FIXED_DT,
  );
  const risingVy = player.vy;
  stepPlayerPhysics(player, { ...IDLE_INPUT, jumpHeld: false }, PLATFORMS, BOUNDS, FIXED_DT);
  assert.ok(player.vy > risingVy * 0.6);
});

test('Z-plane hop vaults cleanly onto higher deck and bypasses Z=2 wall', () => {
  const player = createInitialPlayer(BOUNDS);
  stepPlayerPhysics(player, IDLE_INPUT, PLATFORMS, BOUNDS, FIXED_DT);

  const hopRes = stepPlayerPhysics(
    player,
    { ...IDLE_INPUT, zHopDelta: -1 },
    PLATFORMS,
    BOUNDS,
    FIXED_DT,
  );
  assert.equal(hopRes.hoppedToLayer, 1);
  assert.equal(player.zLayer, 1);
  assert.equal(player.y, 460); // Vaulted cleanly onto z1-floor
  assert.equal(player.isHoppingZ, true);

  // Finish 220ms cubic-eased transition
  for (let i = 0; i < 20; i++) {
    stepPlayerPhysics(player, IDLE_INPUT, PLATFORMS, BOUNDS, FIXED_DT);
  }
  assert.equal(player.isHoppingZ, false);
  assert.equal(player.zVisual, 1);
  assert.equal(player.grounded, true);

  // Walk straight past x=350..410 where the Z=2 wall stands
  for (let i = 0; i < 90; i++) {
    stepPlayerPhysics(player, { ...IDLE_INPUT, moveAxis: 1 }, PLATFORMS, BOUNDS, FIXED_DT);
  }
  assert.ok(player.x > 420);
});

test('canHopToLayer blocks hopping into a solid obstacle wall on target layer', () => {
  const player = createInitialPlayer({ ...BOUNDS, spawnX: 380, spawnY: 460, spawnZ: 1 });
  assert.equal(canHopToLayer(player, 2, PLATFORMS), false);

  const res = stepPlayerPhysics(
    player,
    { ...IDLE_INPUT, zHopDelta: 1 },
    PLATFORMS,
    BOUNDS,
    FIXED_DT,
  );
  assert.equal(res.hopBlocked, true);
  assert.equal(player.zLayer, 1);
  assert.ok(player.zHopBlockedMs > 0);

  // Also block vault-stepping onto a higher Z=1 deck when a solid wall stands on top of it
  const wallOnDeck: readonly SolidPlatform[] = [
    { id: 'z2-floor', x: 0, y: 590, width: 600, height: 100, zLayer: 2, oneWay: true },
    { id: 'z1-floor', x: 0, y: 544, width: 600, height: 100, zLayer: 1, oneWay: true },
    { id: 'z1-wall', x: 200, y: 424, width: 60, height: 120, zLayer: 1, oneWay: false },
  ];
  const lowCourier = createInitialPlayer({ ...BOUNDS, spawnX: 230, spawnY: 590, spawnZ: 2 });
  const blockedVault = stepPlayerPhysics(
    lowCourier,
    { ...IDLE_INPUT, zHopDelta: -1 },
    wallOnDeck,
    BOUNDS,
    FIXED_DT,
  );
  assert.equal(blockedVault.hopBlocked, true);
  assert.equal(lowCourier.zLayer, 2);
  assert.equal(lowCourier.y, 590);
});

test('findGroundBelow and computeTargetCameraX clamp accurately', () => {
  const ground = findGroundBelow(200, 440, 14, 2, PLATFORMS);
  assert.ok(ground !== null);
  assert.equal(ground.y, 500);
  assert.equal(ground.distance, 60);

  assert.equal(computeTargetCameraX(100, -1, 1600, 1280), 0);
  assert.equal(computeTargetCameraX(1550, 1, 1600, 1280), 320);
});
