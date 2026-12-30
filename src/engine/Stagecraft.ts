import {
  MOTION_TOKENS,
  type PlayableZLayer,
} from '../tokens/canvasTokens';
import {
  LIGHTING_CONSTANTS,
  isPointInLanternCone,
  projectShadowPolygon,
  type ShadowCaster,
  type WaxSealBrazier,
} from './Lighting';
import type { Point2D } from './paperMath';
import {
  getPlayerAABB,
  type AABB,
  type PlayerState,
  type SolidPlatform,
} from './Physics';

export interface PullTab {
  readonly id: string;
  readonly label: string;
  readonly zLayer: PlayableZLayer;
  /** Brass ring center anchor in world space (base position before cord pull) */
  readonly ringX: number;
  readonly ringY: number;
  readonly ringRadius: number;
  readonly interactRadius: number;
  /** Movable cardstock bridge panel driven by this pull-tab */
  readonly panelId: string;
  readonly panelWidth: number;
  readonly panelHeight: number;
  readonly closedX: number;
  readonly closedY: number;
  readonly openX: number;
  readonly openY: number;
  /** Total visible grooved track span in world space */
  readonly trackMinX: number;
  readonly trackMaxX: number;
  readonly trackY: number;
  /** Spring state: 0 = retracted, 1 = deployed */
  progress: number;
  targetProgress: 0 | 1;
  velocity: number;
  /** Visual ring tug impulse [0..1] that springs back after pulling */
  ringPullOffset: number;
}

export interface VellumBridge {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly zLayer: PlayableZLayer;
  revealAlpha: number;
  /** True once illuminated strongly enough to carry the courier's weight */
  solid: boolean;
}

export interface ShadowMoth {
  readonly id: string;
  x: number;
  y: number;
  readonly baseY: number;
  readonly width: number;
  readonly height: number;
  readonly zLayer: PlayableZLayer;
  readonly patrolMinX: number;
  readonly patrolMaxX: number;
  readonly speed: number;
  direction: -1 | 1;
  wingPhase: number;
  readonly bobAmp: number;
  readonly bobSeed: number;
  /** Recoil velocity applied while pushed by a focused lantern cone */
  repelVx: number;
  /** Countdown (ms) during which the moth recoils and cannot harm the courier */
  dazzledMs: number;
  /** Visual alert intensity [0..1] when tracking near an exposed courier */
  alertLevel: number;
}

export interface ExitArch {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly zLayer: PlayableZLayer;
  readonly requiredBraziers: number;
}

export interface CheckpointState {
  x: number;
  y: number;
  zLayer: PlayableZLayer;
  brazierId: string | null;
}

export interface RespawnTransition {
  active: boolean;
  elapsedMs: number;
  readonly durationMs: number;
  midpointApplied: boolean;
  /** Normalized 0..1 velvet curtain fade covering the stage */
  fadeAlpha: number;
  /** Remaining post-respawn grace invulnerability (ms) */
  invulnMs: number;
  deaths: number;
  cause: 'moth' | 'fall' | null;
}

export const STAGECRAFT_CONSTANTS = {
  pullTabClickPadPx: 22,
  pullTabInteractDistPx: 88,
  pullTabMaxSpringVel: 14,
  vellumBridgeSolidThreshold: 0.42,
  vellumBridgeFadeInRate: 4.8,
  vellumBridgeFadeOutRate: 0.55,
  mothHitboxInsetPx: 4,
  mothRepelSpeed: 230,
  mothRepelDecayRate: 5.5,
  mothDazzleHoldMs: 750,
  mothAlertRangePx: 210,
  mothConeRangePx: 460,
  shadowStealthExtrudePx: 230,
  shadowStealthLightMaxDistPx: 420,
  respawnDurationMs: 400,
  respawnInvulnMs: 900,
  respawnMinOilPercent: 65,
  exitInteractHalfWidthPx: 48,
} as const;

export function createCheckpoint(
  x: number,
  y: number,
  zLayer: PlayableZLayer,
): CheckpointState {
  return { x, y, zLayer, brazierId: null };
}

export function createRespawnTransition(): RespawnTransition {
  return {
    active: false,
    elapsedMs: 0,
    durationMs: STAGECRAFT_CONSTANTS.respawnDurationMs,
    midpointApplied: false,
    fadeAlpha: 0,
    invulnMs: 0,
    deaths: 0,
    cause: null,
  };
}

/**
 * Computes current world-space rectangle for a pull-tab's linked cardstock panel.
 */
export function getPullTabPanelRect(tab: PullTab): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  return {
    x: tab.closedX + (tab.openX - tab.closedX) * tab.progress,
    y: tab.closedY + (tab.openY - tab.closedY) * tab.progress,
    width: tab.panelWidth,
    height: tab.panelHeight,
  };
}

/**
 * Converts all pull-tab scenery panels into live walkable `SolidPlatform` entries.
 */
export function getPullTabPlatforms(tabs: readonly PullTab[]): SolidPlatform[] {
  return tabs.map((tab) => {
    const rect = getPullTabPanelRect(tab);
    return {
      id: tab.panelId,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      zLayer: tab.zLayer,
      oneWay: true,
    };
  });
}

/**
 * Toggles a pull-tab's target state with a crisp initial pull impulse.
 */
export function togglePullTab(tab: PullTab): 0 | 1 {
  tab.targetProgress = tab.targetProgress === 1 ? 0 : 1;
  tab.ringPullOffset = 1;
  // Tiny mechanical kick improves spring responsiveness
  tab.velocity += (tab.targetProgress === 1 ? 1 : -1) * 1.4;
  return tab.targetProgress;
}

/**
 * Advances damped spring overshoot physics for every brass pull-tab panel.
 */
export function stepPullTabs(tabs: PullTab[], dtSec: number): void {
  const safeDt = Math.min(0.05, Math.max(0, dtSec));
  const { stiffness, damping } = MOTION_TOKENS.pullTabSpring;

  // Sub-step spring integration so overshoot remains rock-solid across variable dt
  const steps = 2;
  const subDt = safeDt / steps;

  for (const tab of tabs) {
    for (let i = 0; i < steps; i++) {
      const displacement = tab.targetProgress - tab.progress;
      const accel = stiffness * displacement - damping * tab.velocity;
      tab.velocity += accel * subDt;
      tab.velocity = Math.max(
        -STAGECRAFT_CONSTANTS.pullTabMaxSpringVel,
        Math.min(STAGECRAFT_CONSTANTS.pullTabMaxSpringVel, tab.velocity),
      );
      tab.progress += tab.velocity * subDt;

      // Clamp soft overshoot bounds so the panel stays inside physical track stops
      if (tab.progress < -0.06) {
        tab.progress = -0.06;
        if (tab.velocity < 0) tab.velocity *= -0.25;
      } else if (tab.progress > 1.09) {
        tab.progress = 1.09;
        if (tab.velocity > 0) tab.velocity *= -0.25;
      }
    }

    if (
      Math.abs(tab.targetProgress - tab.progress) < 0.001 &&
      Math.abs(tab.velocity) < 0.01
    ) {
      tab.progress = tab.targetProgress;
      tab.velocity = 0;
    }

    if (tab.ringPullOffset > 0) {
      tab.ringPullOffset = Math.max(0, tab.ringPullOffset - safeDt * 4.2);
    }
  }
}

/**
 * Returns the nearest interactable pull-tab within reach on the courier's active Z-plane.
 */
export function findNearbyPullTab(
  tabs: readonly PullTab[],
  playerX: number,
  playerY: number,
  playerZ: PlayableZLayer,
): PullTab | null {
  let closest: PullTab | null = null;
  let closestDist = Infinity;
  const centerY = playerY - 26;

  for (const tab of tabs) {
    if (tab.zLayer !== playerZ) {
      continue;
    }
    const dist = Math.hypot(playerX - tab.ringX, centerY - tab.ringY);
    if (dist <= tab.interactRadius && dist < closestDist) {
      closest = tab;
      closestDist = dist;
    }
  }
  return closest;
}

/**
 * Tests whether a world-space pointer click hits a brass pull-tab ring.
 */
export function hitTestPullTabRing(
  tabs: readonly PullTab[],
  worldXForLayer: (zLayer: PlayableZLayer) => { x: number; y: number },
): PullTab | null {
  for (let i = tabs.length - 1; i >= 0; i--) {
    const tab = tabs[i];
    const p = worldXForLayer(tab.zLayer);
    const hitRadius = tab.ringRadius + STAGECRAFT_CONSTANTS.pullTabClickPadPx;
    if (Math.hypot(p.x - tab.ringX, p.y - tab.ringY) <= hitRadius) {
      return tab;
    }
  }
  return null;
}

/**
 * Fades light-reactive vellum bridges up rapidly under a focused lantern beam
 * and cools them down gently so the courier can cross across solid seafoam ink.
 */
export function stepVellumBridges(
  bridges: VellumBridge[],
  lanternOriginX: number,
  lanternOriginY: number,
  aimAngleRad: number,
  focusing: boolean,
  oilPercent: number,
  dtSec: number,
): void {
  const safeDt = Math.max(0, dtSec);
  const hasLight = focusing && oilPercent > 0;

  for (const br of bridges) {
    let illuminated = false;
    if (hasLight) {
      // Check left, center, and right sample points along the bridge span
      const samples = [
        { x: br.x + 18, y: br.y + br.height * 0.5 },
        { x: br.x + br.width * 0.5, y: br.y + br.height * 0.5 },
        { x: br.x + br.width - 18, y: br.y + br.height * 0.5 },
      ];
      for (const s of samples) {
        if (
          isPointInLanternCone(
            s.x,
            s.y,
            lanternOriginX,
            lanternOriginY,
            aimAngleRad,
            LIGHTING_CONSTANTS.coneHalfAngleFocused * 1.24,
            LIGHTING_CONSTANTS.coneRangeFocused * 1.02,
            126,
          )
        ) {
          illuminated = true;
          break;
        }
      }
    }

    if (illuminated) {
      br.revealAlpha = Math.min(
        1,
        br.revealAlpha + STAGECRAFT_CONSTANTS.vellumBridgeFadeInRate * safeDt,
      );
    } else {
      br.revealAlpha = Math.max(
        0,
        br.revealAlpha - STAGECRAFT_CONSTANTS.vellumBridgeFadeOutRate * safeDt,
      );
    }

    br.solid = br.revealAlpha >= STAGECRAFT_CONSTANTS.vellumBridgeSolidThreshold;
  }
}

/**
 * Returns walkable `SolidPlatform` entries only for currently solid vellum bridges.
 */
export function getSolidVellumBridgePlatforms(
  bridges: readonly VellumBridge[],
): SolidPlatform[] {
  const solids: SolidPlatform[] = [];
  for (const br of bridges) {
    if (!br.solid) {
      continue;
    }
    solids.push({
      id: br.id,
      x: br.x,
      y: br.y,
      width: br.width,
      height: br.height,
      zLayer: br.zLayer,
      oneWay: true,
    });
  }
  return solids;
}

/**
 * Ray-casting point-in-polygon check used for cast-shadow stealth checks.
 */
export function isPointInPolygon(px: number, py: number, polygon: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Returns true if world-space point `(px, py)` falls inside a shadow wedge
 * cast by any solid cardstock pillar relative to the light source, or sits
 * tucked immediately alongside a foreground caster silhouette.
 */
export function isPointInAnyCastShadow(
  px: number,
  py: number,
  playerZ: PlayableZLayer,
  casters: readonly ShadowCaster[],
  lightSources: readonly Point2D[],
): boolean {
  for (const caster of casters) {
    if (!caster.castsShadow) {
      continue;
    }
    // Same-plane or foreground casters shield the courier from moths
    if (caster.zLayer < playerZ) {
      continue;
    }
    // Tucking tightly behind a foreground solid paper pillar hides the courier
    if (
      caster.zLayer > playerZ &&
      px >= caster.x - 10 &&
      px <= caster.x + caster.width + 10 &&
      py >= caster.y - 6 &&
      py <= caster.y + caster.height + 6
    ) {
      return true;
    }
    for (const light of lightSources) {
      const dist = Math.hypot(
        caster.x + caster.width * 0.5 - light.x,
        caster.y + caster.height * 0.5 - light.y,
      );
      if (dist > STAGECRAFT_CONSTANTS.shadowStealthLightMaxDistPx) {
        continue;
      }
      const poly = projectShadowPolygon(
        caster,
        light.x,
        light.y,
        STAGECRAFT_CONSTANTS.shadowStealthExtrudePx,
      );
      if (poly && isPointInPolygon(px, py, poly)) {
        return true;
      }
    }
  }
  return false;
}

function aabbOverlap(a: AABB, b: AABB): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function getMothAABB(moth: ShadowMoth): AABB {
  const hw = moth.width * 0.5 - STAGECRAFT_CONSTANTS.mothHitboxInsetPx;
  const hh = moth.height * 0.5 - STAGECRAFT_CONSTANTS.mothHitboxInsetPx;
  return {
    left: moth.x - hw,
    right: moth.x + hw,
    top: moth.y - hh,
    bottom: moth.y + hh,
  };
}

export interface StepMothsResult {
  readonly hitPlayer: boolean;
  readonly dazzledCount: number;
}

/**
 * Steps patrolling Shadow-Moths along their assigned Z-plane tracks:
 * - Focused lantern beam repels and dazzles moths briefly
 * - Exposed same-layer couriers elevate moth alert glow
 * - Hidden (in cast shadow) or different-Z-plane couriers pass safely
 */
export function stepShadowMoths(
  moths: ShadowMoth[],
  player: Pick<PlayerState, 'x' | 'y' | 'width' | 'height' | 'zLayer'>,
  playerHidden: boolean,
  invulnerable: boolean,
  lanternOriginX: number,
  lanternOriginY: number,
  aimAngleRad: number,
  focusing: boolean,
  oilPercent: number,
  timeSec: number,
  reducedMotion: boolean,
  dtSec: number,
): StepMothsResult {
  const safeDt = Math.min(0.05, Math.max(0, dtSec));
  const dtMs = safeDt * 1000;
  const hasBeam = focusing && oilPercent > 0;
  const pBox = getPlayerAABB(player);
  const pCenterY = player.y - player.height * 0.5;
  let hitPlayer = false;
  let dazzledCount = 0;

  for (const moth of moths) {
    // Wing flutter cadence ("on twos" feel in normal motion)
    if (!reducedMotion) {
      moth.wingPhase += safeDt * (moth.dazzledMs > 0 ? 18 : 8.5);
    }

    // Check focused lantern repulsion cone
    const hitByBeam =
      hasBeam &&
      isPointInLanternCone(
        moth.x,
        moth.y,
        lanternOriginX,
        lanternOriginY,
        aimAngleRad,
        LIGHTING_CONSTANTS.coneHalfAngleFocused * 1.15,
        STAGECRAFT_CONSTANTS.mothConeRangePx,
        84,
      );

    if (hitByBeam) {
      const pushDir: -1 | 1 = moth.x >= lanternOriginX ? 1 : -1;
      const layerBonus = moth.zLayer === player.zLayer ? 1.0 : 0.65;
      moth.repelVx = pushDir * STAGECRAFT_CONSTANTS.mothRepelSpeed * layerBonus;
      moth.dazzledMs = STAGECRAFT_CONSTANTS.mothDazzleHoldMs;
      moth.direction = pushDir;
    } else if (moth.dazzledMs > 0) {
      moth.dazzledMs = Math.max(0, moth.dazzledMs - dtMs);
    }

    if (moth.dazzledMs > 0) {
      dazzledCount++;
    }

    // Decay pushback velocity smoothly
    const decay = Math.exp(-STAGECRAFT_CONSTANTS.mothRepelDecayRate * safeDt);
    moth.repelVx *= decay;
    if (Math.abs(moth.repelVx) < 4) {
      moth.repelVx = 0;
    }

    // Alertness rises only if courier is on the same Z-plane and NOT hidden in cast shadow
    const sameLayer = moth.zLayer === player.zLayer;
    const distToPlayer = Math.hypot(player.x - moth.x, pCenterY - moth.y);
    const seesPlayer =
      sameLayer &&
      !playerHidden &&
      moth.dazzledMs <= 0 &&
      distToPlayer <= STAGECRAFT_CONSTANTS.mothAlertRangePx;

    const targetAlert = seesPlayer ? 1 : 0;
    moth.alertLevel += (targetAlert - moth.alertLevel) * Math.min(1, safeDt * 6);

    // Move along patrol rail + recoil velocity
    const patrolVx = moth.dazzledMs > 0 ? moth.direction * moth.speed * 0.25 : moth.direction * moth.speed;
    moth.x += (patrolVx + moth.repelVx) * safeDt;

    if (moth.x <= moth.patrolMinX) {
      moth.x = moth.patrolMinX;
      moth.direction = 1;
      if (moth.repelVx < 0) moth.repelVx = 0;
    } else if (moth.x >= moth.patrolMaxX) {
      moth.x = moth.patrolMaxX;
      moth.direction = -1;
      if (moth.repelVx > 0) moth.repelVx = 0;
    }

    const bob = reducedMotion
      ? 0
      : Math.sin(timeSec * 3.1 + moth.bobSeed) * moth.bobAmp;
    moth.y = moth.baseY + bob;

    // Hazard collision check (strictly same Z-plane, not hidden, not dazzled, not invulnerable)
    if (sameLayer && !playerHidden && !invulnerable && moth.dazzledMs <= 0) {
      if (aabbOverlap(pBox, getMothAABB(moth))) {
        hitPlayer = true;
      }
    }
  }

  return { hitPlayer, dazzledCount };
}

/**
 * Updates active checkpoint whenever the courier passes or stands beside a lit wax-seal brazier.
 */
export function updateActiveCheckpoint(
  checkpoint: CheckpointState,
  braziers: readonly WaxSealBrazier[],
  playerX: number,
  playerY: number,
  playerZ: PlayableZLayer,
): boolean {
  for (const b of braziers) {
    if (!b.lit || b.zLayer !== playerZ) {
      continue;
    }
    const dist = Math.hypot(playerX - b.x, playerY - b.y);
    if (dist <= LIGHTING_CONSTANTS.brazierRefillDistPx && checkpoint.brazierId !== b.id) {
      checkpoint.x = b.x;
      checkpoint.y = b.y;
      checkpoint.zLayer = b.zLayer;
      checkpoint.brazierId = b.id;
      return true;
    }
  }
  return false;
}

/**
 * Triggers the 400ms fade-to-curtain quick respawn transition if not already active.
 */
export function triggerRespawn(
  transition: RespawnTransition,
  cause: 'moth' | 'fall',
): boolean {
  if (transition.active) {
    return false;
  }
  transition.active = true;
  transition.elapsedMs = 0;
  transition.midpointApplied = false;
  transition.fadeAlpha = 0;
  transition.cause = cause;
  transition.deaths += 1;
  return true;
}

/**
 * Steps the 400ms fade-to-curtain respawn sequence, snapping the courier back to
 * their active checkpoint at the midpoint (200ms) while the stage is darkened.
 */
export function stepRespawnTransition(
  transition: RespawnTransition,
  player: PlayerState,
  checkpoint: CheckpointState,
  onMidpointReset: () => void,
  dtSec: number,
): boolean {
  const dtMs = Math.max(0, dtSec * 1000);
  if (transition.invulnMs > 0) {
    transition.invulnMs = Math.max(0, transition.invulnMs - dtMs);
  }

  if (!transition.active) {
    transition.fadeAlpha = 0;
    return false;
  }

  transition.elapsedMs += dtMs;
  const half = transition.durationMs * 0.5;

  if (transition.elapsedMs < half) {
    transition.fadeAlpha = Math.min(1, transition.elapsedMs / half);
    return true;
  }

  if (!transition.midpointApplied) {
    player.x = checkpoint.x;
    player.y = checkpoint.y;
    player.vx = 0;
    player.vy = 0;
    player.grounded = true;
    player.zLayer = checkpoint.zLayer;
    player.zHopFrom = checkpoint.zLayer;
    player.zHopTo = checkpoint.zLayer;
    player.zVisual = checkpoint.zLayer;
    player.isHoppingZ = false;
    player.zHopArcY = 0;
    player.zHopYOffset = 0;
    player.zHopStartYOffset = 0;
    player.zHopBlockedMs = 0;
    transition.midpointApplied = true;
    transition.invulnMs = STAGECRAFT_CONSTANTS.respawnInvulnMs;
    onMidpointReset();
  }

  const outProgress = (transition.elapsedMs - half) / half;
  if (outProgress >= 1) {
    transition.active = false;
    transition.fadeAlpha = 0;
    transition.cause = null;
    return false;
  }

  transition.fadeAlpha = Math.max(0, 1 - outProgress);
  return true;
}

/**
 * Returns true when the Exit Arch seal is unlocked (all required braziers lit).
 */
export function isExitArchUnlocked(
  arch: ExitArch,
  braziers: readonly WaxSealBrazier[],
): boolean {
  const litCount = braziers.filter((b) => b.lit).length;
  return litCount >= arch.requiredBraziers;
}

/**
 * Returns true when the courier stands within the Exit Arch doorway on its Z-plane.
 */
export function isPlayerAtExitArch(
  arch: ExitArch,
  playerX: number,
  playerY: number,
  playerZ: PlayableZLayer,
): boolean {
  if (playerZ !== arch.zLayer) {
    return false;
  }
  const dx = Math.abs(playerX - arch.x);
  const dy = playerY >= arch.y - arch.height && playerY <= arch.y + 18;
  return dx <= STAGECRAFT_CONSTANTS.exitInteractHalfWidthPx && dy;
}
