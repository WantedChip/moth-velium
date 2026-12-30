import {
  MOTION_TOKENS,
  PHYSICS_TOKENS,
  STAGE_WIDTH,
  type PlayableZLayer,
} from '../tokens/canvasTokens';
import type { InputSnapshot } from './InputManager';

export interface SolidPlatform {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly zLayer: PlayableZLayer;
  /** If true, the courier can jump up through the underside and land on top. */
  readonly oneWay?: boolean;
}

export interface AABB {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface StageBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly worldWidth: number;
  readonly fallResetY: number;
  readonly spawnX: number;
  readonly spawnY: number;
  readonly spawnZ: PlayableZLayer;
}

export interface PlayerState {
  /** Bottom-center X position in world coordinates */
  x: number;
  /** Bottom-center Y position in world coordinates (feet anchor) */
  y: number;
  vx: number;
  vy: number;
  readonly width: number;
  readonly height: number;
  facing: -1 | 1;
  grounded: boolean;
  coyoteTimerMs: number;
  jumpCutApplied: boolean;
  zLayer: PlayableZLayer;
  zHopFrom: PlayableZLayer;
  zHopTo: PlayableZLayer;
  zHopElapsedMs: number;
  isHoppingZ: boolean;
  /** Continuous eased depth value in [0, 2] during Z-hops */
  zVisual: number;
  /** Small vertical visual paper-lift offset (negative = lifted upward) */
  zHopArcY: number;
  /** Optional vertical visual offset smoothed to 0 when vaulting onto a higher plane deck */
  zHopYOffset: number;
  zHopStartYOffset: number;
  /** Positive countdown (ms) showing subtle feedback when a target layer is blocked */
  zHopBlockedMs: number;
  walkCycleSec: number;
  squashX: number;
  squashY: number;
  cameraX: number;
}

export const COURIER_CONSTANTS = {
  width: 28,
  height: 48,
  maxRunSpeed: 285,
  groundAccel: 2200,
  groundDecel: 2600,
  airAccel: 1550,
  airDecel: 600,
  gravity: 1320,
  maxFallSpeed: 760,
  jumpVelocity: -520,
  zHopArcPeakPx: 14,
  zHopBlockedFeedbackMs: 220,
  cameraLookAheadPx: 72,
  cameraFollowRate: 6.2,
} as const;

/**
 * Ease-out cubic approximation matching cubic-bezier(0.22, 1, 0.36, 1)
 * for snappy launch and gentle paper-settle landing.
 */
export function easeZHop(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Returns the bottom-center-anchored world AABB for the courier.
 */
export function getPlayerAABB(player: Pick<PlayerState, 'x' | 'y' | 'width' | 'height'>): AABB {
  const hw = player.width * 0.5;
  return {
    left: player.x - hw,
    right: player.x + hw,
    top: player.y - player.height,
    bottom: player.y,
  };
}

export function createInitialPlayer(bounds: StageBounds): PlayerState {
  return {
    x: bounds.spawnX,
    y: bounds.spawnY,
    vx: 0,
    vy: 0,
    width: COURIER_CONSTANTS.width,
    height: COURIER_CONSTANTS.height,
    facing: 1,
    grounded: false,
    coyoteTimerMs: 0,
    jumpCutApplied: false,
    zLayer: bounds.spawnZ,
    zHopFrom: bounds.spawnZ,
    zHopTo: bounds.spawnZ,
    zHopElapsedMs: 0,
    isHoppingZ: false,
    zVisual: bounds.spawnZ,
    zHopArcY: 0,
    zHopYOffset: 0,
    zHopStartYOffset: 0,
    zHopBlockedMs: 0,
    walkCycleSec: 0,
    squashX: 1,
    squashY: 1,
    cameraX: computeTargetCameraX(bounds.spawnX, 1, bounds.worldWidth),
  };
}

function boxesOverlap(a: AABB, b: AABB): boolean {
  const eps = 0.001;
  return (
    a.left < b.right - eps &&
    a.right > b.left + eps &&
    a.top < b.bottom - eps &&
    a.bottom > b.top + eps
  );
}

function platformToAABB(p: SolidPlatform): AABB {
  return {
    left: p.x,
    right: p.x + p.width,
    top: p.y,
    bottom: p.y + p.height,
  };
}

/**
 * Checks whether the courier can safely shift to `targetLayer` without clipping
 * inside a solid non-one-way platform or wall on that depth plane.
 */
export function canHopToLayer(
  player: Pick<PlayerState, 'x' | 'y' | 'width' | 'height'>,
  targetLayer: PlayableZLayer,
  platforms: readonly SolidPlatform[],
): boolean {
  // Small inset allows hopping cleanly when feet graze the very top surface of a floor
  const box = getPlayerAABB(player);
  const insetBox: AABB = {
    left: box.left + 2,
    right: box.right - 2,
    top: box.top + 2,
    bottom: box.bottom - 3,
  };
  for (const p of platforms) {
    if (p.zLayer !== targetLayer || p.oneWay) {
      continue;
    }
    if (boxesOverlap(insetBox, platformToAABB(p))) {
      return false;
    }
  }
  return true;
}

/**
 * Computes the clamped horizontal camera target with subtle facing look-ahead.
 */
export function computeTargetCameraX(
  playerX: number,
  facing: -1 | 1,
  worldWidth: number,
  viewportWidth: number = STAGE_WIDTH,
): number {
  const maxCameraX = Math.max(0, worldWidth - viewportWidth);
  const desired = playerX + facing * COURIER_CONSTANTS.cameraLookAheadPx - viewportWidth * 0.5;
  return Math.max(0, Math.min(maxCameraX, desired));
}

/**
 * Finds the highest platform top surface directly beneath the courier's feet
 * on the active Z-layer for rendering a grounded contact shadow.
 */
export function findGroundBelow(
  x: number,
  feetY: number,
  halfWidth: number,
  zLayer: PlayableZLayer,
  platforms: readonly SolidPlatform[],
): { y: number; distance: number } | null {
  let closestY: number | null = null;
  for (const p of platforms) {
    if (p.zLayer !== zLayer) {
      continue;
    }
    if (x + halfWidth <= p.x || x - halfWidth >= p.x + p.width) {
      continue;
    }
    if (p.y >= feetY - 2) {
      if (closestY === null || p.y < closestY) {
        closestY = p.y;
      }
    }
  }
  if (closestY === null) {
    return null;
  }
  return { y: closestY, distance: Math.max(0, closestY - feetY) };
}

export interface StepResult {
  readonly jumped: boolean;
  readonly landed: boolean;
  readonly hoppedToLayer: PlayableZLayer | null;
  readonly hopBlocked: boolean;
  readonly respawned: boolean;
}

/**
 * Advances courier kinematics, Z-plane hops, strict per-layer AABB collision,
 * squash/stretch recovery, and horizontal camera follow by one fixed step.
 */
export function stepPlayerPhysics(
  player: PlayerState,
  input: InputSnapshot,
  platforms: readonly SolidPlatform[],
  bounds: StageBounds,
  fixedDtSec: number,
  onConsumeJump?: () => void,
): StepResult {
  const dtMs = fixedDtSec * 1000;
  let jumped = false;
  let landed = false;
  let hoppedToLayer: PlayableZLayer | null = null;
  let hopBlocked = false;
  let respawned = false;

  // 1. Decay blocked-hop nudge timer and Z-hop interpolation
  if (player.zHopBlockedMs > 0) {
    player.zHopBlockedMs = Math.max(0, player.zHopBlockedMs - dtMs);
  }

  if (player.isHoppingZ) {
    player.zHopElapsedMs += dtMs;
    const rawT = Math.min(1, player.zHopElapsedMs / MOTION_TOKENS.zHopDurationMs);
    const eased = easeZHop(rawT);
    player.zVisual = player.zHopFrom + (player.zHopTo - player.zHopFrom) * eased;
    player.zHopArcY = -Math.sin(rawT * Math.PI) * COURIER_CONSTANTS.zHopArcPeakPx;
    player.zHopYOffset = player.zHopStartYOffset * (1 - eased);
    if (rawT >= 1) {
      player.isHoppingZ = false;
      player.zVisual = player.zHopTo;
      player.zHopArcY = 0;
      player.zHopYOffset = 0;
      player.zHopStartYOffset = 0;
    }
  } else {
    player.zVisual = player.zLayer;
    player.zHopArcY = 0;
    player.zHopYOffset = 0;
    player.zHopStartYOffset = 0;
  }

  // 2. Handle edge-triggered Z-layer hop with target-layer clearance validation
  if (input.zHopDelta !== 0 && !player.isHoppingZ) {
    const nextRaw = player.zLayer + input.zHopDelta;
    if (nextRaw >= 0 && nextRaw <= 2) {
      const targetLayer = nextRaw as PlayableZLayer;
      if (canHopToLayer(player, targetLayer, platforms)) {
        const prevY = player.y;
        // If hopping to a plane whose walkable deck is slightly higher (<= 68px),
        // check clearance at the vaulted height so we never clip into a solid wall.
        const hwCheck = player.width * 0.5;
        let stepTargetY: number | null = null;
        for (const p of platforms) {
          if (p.zLayer !== targetLayer || !p.oneWay) continue;
          if (player.x + hwCheck <= p.x || player.x - hwCheck >= p.x + p.width) continue;
          const rise = player.y - p.y;
          if (rise > 0 && rise <= 68) {
            if (stepTargetY === null || p.y < stepTargetY) {
              stepTargetY = p.y;
            }
          }
        }
        if (stepTargetY !== null && !canHopToLayer({ ...player, y: stepTargetY }, targetLayer, platforms)) {
          player.zHopBlockedMs = COURIER_CONSTANTS.zHopBlockedFeedbackMs;
          hopBlocked = true;
        } else {
          player.zHopFrom = player.zLayer;
          player.zHopTo = targetLayer;
          player.zLayer = targetLayer;
          player.zHopElapsedMs = 0;
          player.isHoppingZ = true;
          player.grounded = false;
          player.squashX = 0.88;
          player.squashY = 1.12;
          if (stepTargetY !== null) {
            player.y = stepTargetY;
            player.vy = 0;
            player.zHopStartYOffset = prevY - stepTargetY;
            player.zHopYOffset = player.zHopStartYOffset;
          } else {
            player.zHopStartYOffset = 0;
            player.zHopYOffset = 0;
          }
          hoppedToLayer = targetLayer;
        }
      } else {
        player.zHopBlockedMs = COURIER_CONSTANTS.zHopBlockedFeedbackMs;
        hopBlocked = true;
      }
    }
  }

  // 3. Horizontal acceleration / deceleration
  if (input.moveAxis !== 0) {
    player.facing = input.moveAxis;
    const accel = player.grounded ? COURIER_CONSTANTS.groundAccel : COURIER_CONSTANTS.airAccel;
    player.vx += input.moveAxis * accel * fixedDtSec;
    if (Math.abs(player.vx) > COURIER_CONSTANTS.maxRunSpeed) {
      player.vx = Math.sign(player.vx) * COURIER_CONSTANTS.maxRunSpeed;
    }
  } else {
    const decel = player.grounded ? COURIER_CONSTANTS.groundDecel : COURIER_CONSTANTS.airDecel;
    const drop = decel * fixedDtSec;
    if (Math.abs(player.vx) <= drop) {
      player.vx = 0;
    } else {
      player.vx -= Math.sign(player.vx) * drop;
    }
  }

  // 4. Coyote time & buffered jump execution
  if (player.grounded) {
    player.coyoteTimerMs = PHYSICS_TOKENS.coyoteTimeMs;
  } else if (player.coyoteTimerMs > 0) {
    player.coyoteTimerMs = Math.max(0, player.coyoteTimerMs - dtMs);
  }

  if (input.jumpBuffered && player.coyoteTimerMs > 0) {
    player.vy = COURIER_CONSTANTS.jumpVelocity;
    player.grounded = false;
    player.coyoteTimerMs = 0;
    player.jumpCutApplied = false;
    player.squashX = 0.84;
    player.squashY = 1.18;
    jumped = true;
    onConsumeJump?.();
  }

  // Variable jump height cut when releasing Space/W early during ascent
  if (!input.jumpHeld && player.vy < 0 && !player.jumpCutApplied) {
    player.vy *= PHYSICS_TOKENS.variableJumpCutMultiplier;
    player.jumpCutApplied = true;
  }

  // 5. Apply gravity
  player.vy = Math.min(COURIER_CONSTANTS.maxFallSpeed, player.vy + COURIER_CONSTANTS.gravity * fixedDtSec);

  const activePlatforms = platforms.filter((p) => p.zLayer === player.zLayer);
  const hw = player.width * 0.5;

  // 6. Horizontal sweep + strict solid collision resolution on active Z-layer
  player.x += player.vx * fixedDtSec;
  if (player.x - hw < bounds.minX) {
    player.x = bounds.minX + hw;
    player.vx = 0;
  } else if (player.x + hw > bounds.maxX) {
    player.x = bounds.maxX - hw;
    player.vx = 0;
  }

  const hBox = getPlayerAABB(player);
  for (const p of activePlatforms) {
    if (p.oneWay) continue;
    const pb = platformToAABB(p);
    if (!boxesOverlap(hBox, pb)) continue;
    if (player.vx > 0) {
      player.x = pb.left - hw;
      player.vx = 0;
    } else if (player.vx < 0) {
      player.x = pb.right + hw;
      player.vx = 0;
    }
  }

  // 7. Vertical sweep + anti-tunneling collision resolution on active Z-layer
  const wasGrounded = player.grounded;
  const prevBottom = player.y;
  player.y += player.vy * fixedDtSec;
  player.grounded = false;

  const vBox = getPlayerAABB(player);
  for (const p of activePlatforms) {
    const pb = platformToAABB(p);
    if (vBox.left >= pb.right - 0.001 || vBox.right <= pb.left + 0.001) {
      continue;
    }

    if (player.vy >= 0 && prevBottom <= pb.top + 4 && vBox.bottom >= pb.top) {
      // Swept top landing check prevents tunneling even at max fall speed
      player.y = pb.top;
      if (!wasGrounded && player.vy > 140) {
        player.squashX = 1.18;
        player.squashY = 0.84;
        landed = true;
      }
      player.vy = 0;
      player.grounded = true;
      player.jumpCutApplied = false;
      continue;
    }

    if (!p.oneWay && boxesOverlap(vBox, pb)) {
      if (player.vy < 0 && prevBottom - player.height >= pb.bottom - 6) {
        player.y = pb.bottom + player.height;
        player.vy = 0;
      } else if (player.vy >= 0) {
        player.y = pb.top;
        if (!wasGrounded && player.vy > 140) {
          player.squashX = 1.18;
          player.squashY = 0.84;
          landed = true;
        }
        player.vy = 0;
        player.grounded = true;
        player.jumpCutApplied = false;
      }
    }
  }

  // 8. Safety respawn if courier falls off the bottom of the theatre box
  if (player.y > bounds.fallResetY) {
    player.x = bounds.spawnX;
    player.y = bounds.spawnY;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.zLayer = bounds.spawnZ;
    player.zHopFrom = bounds.spawnZ;
    player.zHopTo = bounds.spawnZ;
    player.zVisual = bounds.spawnZ;
    player.isHoppingZ = false;
    player.zHopArcY = 0;
    respawned = true;
  }

  // 9. Advance walk cycle & recover squash/stretch smoothly
  if (player.grounded && Math.abs(player.vx) > 8) {
    player.walkCycleSec += fixedDtSec * (Math.abs(player.vx) / 145);
  } else if (!player.grounded) {
    player.walkCycleSec += fixedDtSec * 0.4;
  }

  const squashRecover = 1 - Math.exp(-16 * fixedDtSec);
  player.squashX += (1 - player.squashX) * squashRecover;
  player.squashY += (1 - player.squashY) * squashRecover;

  // 10. Smooth horizontal camera follow with look-ahead & bounds clamp
  const targetCamX = computeTargetCameraX(player.x, player.facing, bounds.worldWidth);
  const camDamp = 1 - Math.exp(-COURIER_CONSTANTS.cameraFollowRate * fixedDtSec);
  player.cameraX += (targetCamX - player.cameraX) * camDamp;
  const maxCameraX = Math.max(0, bounds.worldWidth - STAGE_WIDTH);
  player.cameraX = Math.max(0, Math.min(maxCameraX, player.cameraX));

  return { jumped, landed, hoppedToLayer, hopBlocked, respawned };
}
