import { MOTION_TOKENS, PALETTE, Z_PLANES } from '../tokens/canvasTokens';
import { computeStopMotionWobbleRad, seededNoise } from './paperMath';
import {
  COURIER_CONSTANTS,
  findGroundBelow,
  type PlayerState,
  type SolidPlatform,
} from './Physics';

export interface CourierRenderOptions {
  readonly timeSec: number;
  readonly reducedMotion: boolean;
  readonly lanternScale?: number;
  readonly aimAngleRad?: number;
  readonly focusing?: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Interpolates the Z-plane scale factor smoothly during depth hops so the
 * courier never snaps when moving between stacked cardstock planes.
 */
export function getInterpolatedPlaneScale(zVisual: number): number {
  const clamped = Math.max(0, Math.min(2, zVisual));
  if (clamped <= 1) {
    return lerp(Z_PLANES[0].scale, Z_PLANES[1].scale, clamped);
  }
  return lerp(Z_PLANES[1].scale, Z_PLANES[2].scale, clamped - 1);
}

/**
 * Single source of truth for the carried brass lantern candle origin in world space,
 * matching the courier rig's bottom-center anchor and depth scale.
 */
export function computeCourierLanternWorldPos(
  player: PlayerState,
): { x: number; y: number } {
  const scale = getInterpolatedPlaneScale(player.zVisual);
  const localX = 17.5;
  const localY = -17.5;
  return {
    x: player.x + localX * player.facing * scale * player.squashX,
    y:
      player.y +
      player.zHopArcY +
      player.zHopYOffset +
      localY * scale * player.squashY,
  };
}

/**
 * Draws the courier's soft grounded contact shadow directly onto the nearest
 * platform beneath their feet on the active Z-plane.
 */
export function renderCourierContactShadow(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  platforms: readonly SolidPlatform[],
): void {
  const ground = findGroundBelow(
    player.x,
    player.y,
    player.width * 0.5,
    player.zLayer,
    platforms,
  );
  if (!ground || ground.distance > 220) {
    return;
  }

  const heightRatio = Math.max(0, 1 - ground.distance / 220);
  const scale = getInterpolatedPlaneScale(player.zVisual);
  const rx = (15 + 4 * (1 - Math.abs(player.squashX - 1))) * scale * (0.45 + 0.55 * heightRatio);
  const ry = 4.2 * scale * (0.45 + 0.55 * heightRatio);
  const alpha = 0.52 * heightRatio * heightRatio;

  ctx.save();
  ctx.fillStyle = `rgba(5, 6, 12, ${alpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(player.x, ground.y + 1, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the hinged folded-paper courier carrying a warm brass lantern.
 * Anchored at bottom-center feet `(player.x, player.y)` so scaling and
 * squash/stretch remain flush with every platform edge.
 */
export function renderPaperCourier(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  options: CourierRenderOptions,
): void {
  const { timeSec, reducedMotion, lanternScale = 1, aimAngleRad, focusing = false } = options;
  const scale = getInterpolatedPlaneScale(player.zVisual);
  const wobRad = computeStopMotionWobbleRad(timeSec, 907, reducedMotion) * 2.2;

  // Blocked-hop gentle horizontal shake cue
  let blockedShakeX = 0;
  if (player.zHopBlockedMs > 0) {
    const ratio = player.zHopBlockedMs / COURIER_CONSTANTS.zHopBlockedFeedbackMs;
    blockedShakeX = Math.sin(ratio * Math.PI * 4) * 4.5 * ratio;
  }

  const speedRatio = Math.min(1, Math.abs(player.vx) / COURIER_CONSTANTS.maxRunSpeed);
  const stridePhase = player.walkCycleSec * Math.PI * 2;
  const legSwing = player.grounded ? Math.sin(stridePhase) * 0.55 * speedRatio : 0.32;
  const bodyBob = player.grounded ? Math.abs(Math.sin(stridePhase)) * -2.6 * speedRatio : -1.5;

  // Moth-wing scarf trailing slightly behind motion, stepped "on twos" (10fps)
  const scarfStep = reducedMotion ? 0 : Math.floor(timeSec * 10);
  const scarfJitter = reducedMotion ? 0 : seededNoise(419, scarfStep) * 2.2;
  const scarfTrail = -speedRatio * 10 + scarfJitter * 0.65;

  const flicker = reducedMotion
    ? 1
    : 1 +
      0.03 * Math.sin(timeSec * Math.PI * 2 * MOTION_TOKENS.lanternFlickerHz) +
      0.018 * Math.sin(timeSec * Math.PI * 2 * 1.9 + 0.7);

  ctx.save();
  ctx.translate(
    player.x + blockedShakeX,
    player.y + player.zHopArcY + player.zHopYOffset + bodyBob,
  );
  ctx.scale(scale * player.facing * player.squashX, scale * player.squashY);
  ctx.rotate(wobRad + speedRatio * 0.06);

  // Subtle depth-fog alpha dimming when standing on deeper planes
  const depthBrightness = Math.max(0, Math.min(1, player.zVisual / 2));

  // ── 1. Trailing folded-paper moth scarf / cape ────────────────────────────
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-4, -30);
  ctx.lineTo(-18 + scarfTrail, -24 + Math.sin(timeSec * 6) * (reducedMotion ? 0 : 1.4));
  ctx.lineTo(-14 + scarfTrail * 1.15, -13);
  ctx.lineTo(-5, -17);
  ctx.closePath();
  ctx.fillStyle = depthBrightness > 0.6 ? '#d9cbb2' : '#c2b49d';
  ctx.fill();
  ctx.strokeStyle = PALETTE.paper.cutRim;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Fold crease along scarf
  ctx.strokeStyle = PALETTE.paper.crease;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5, -26);
  ctx.lineTo(-14 + scarfTrail * 0.8, -19);
  ctx.stroke();
  ctx.restore();

  // ── 2. Back leg ───────────────────────────────────────────────────────────
  ctx.save();
  ctx.translate(-2, -13);
  ctx.rotate(-legSwing);
  ctx.fillStyle = '#242942';
  ctx.beginPath();
  ctx.moveTo(-2.5, 0);
  ctx.lineTo(2.5, 0);
  ctx.lineTo(2, 13);
  ctx.lineTo(-2, 13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.paper.cutRim;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();

  // ── 3. Front leg ──────────────────────────────────────────────────────────
  ctx.save();
  ctx.translate(2, -13);
  ctx.rotate(legSwing);
  ctx.fillStyle = '#333b5c';
  ctx.beginPath();
  ctx.moveTo(-2.6, 0);
  ctx.lineTo(2.6, 0);
  ctx.lineTo(2.1, 13);
  ctx.lineTo(-2.1, 13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.paper.cutRim;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // ── 4. Folded vellum-and-indigo coat torso ────────────────────────────────
  ctx.beginPath();
  ctx.moveTo(-8, -11);
  ctx.lineTo(-6, -32);
  ctx.lineTo(5, -32);
  ctx.lineTo(9, -11);
  ctx.closePath();
  ctx.fillStyle = depthBrightness > 0.6 ? '#465078' : '#353e62';
  ctx.fill();
  ctx.strokeStyle = PALETTE.paper.cutRim;
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Cream waistcoat fold highlight & central crease
  ctx.beginPath();
  ctx.moveTo(1, -31);
  ctx.lineTo(7, -12);
  ctx.lineTo(2, -12);
  ctx.lineTo(-1, -31);
  ctx.closePath();
  ctx.fillStyle = '#e8dcc8';
  ctx.fill();

  ctx.strokeStyle = 'rgba(9, 11, 20, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.lineTo(2, -12);
  ctx.stroke();

  // Small brass shoulder clasp
  ctx.fillStyle = PALETTE.accent.brass;
  ctx.beginPath();
  ctx.arc(0.5, -29.5, 2.1, 0, Math.PI * 2);
  ctx.fill();

  // ── 5. Folded paper hood & moth antennae ──────────────────────────────────
  ctx.beginPath();
  ctx.moveTo(-7, -33);
  ctx.lineTo(-5, -45);
  ctx.lineTo(3, -47);
  ctx.lineTo(8, -40);
  ctx.lineTo(6, -32);
  ctx.closePath();
  ctx.fillStyle = PALETTE.ui.vellum;
  ctx.fill();
  ctx.strokeStyle = '#d4a259';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Origami cheek fold / eye cut-notch
  ctx.fillStyle = PALETTE.ui.ink;
  ctx.beginPath();
  ctx.arc(3.8, -39.5, 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = PALETTE.accent.brass;
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1, -46);
  ctx.quadraticCurveTo(-5, -53, -9.5, -51.5);
  ctx.moveTo(2.5, -46.5);
  ctx.quadraticCurveTo(5, -54, 9.5, -52);
  ctx.stroke();

  // ── 6. Hinged arm & carried brass lantern ─────────────────────────────────
  const armSway = Math.sin(stridePhase * 0.5) * 0.08 * speedRatio;
  let aimTilt = 0;
  if (aimAngleRad !== undefined) {
    // Convert world angle into courier-local facing space so arm raises/lowers smoothly
    const localAimY = Math.sin(aimAngleRad);
    aimTilt = Math.max(-0.42, Math.min(0.28, localAimY * 0.42));
  }
  ctx.save();
  ctx.translate(4, -27);
  ctx.rotate(armSway + aimTilt);

  // Paper arm cuff
  ctx.strokeStyle = PALETTE.paper.cutRim;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, 4);
  ctx.stroke();

  // Lantern hanger rod & brass cage
  const lx = 13.5;
  const ly = 9.5;
  ctx.strokeStyle = PALETTE.accent.brass;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(10, 4);
  ctx.lineTo(lx, 5);
  ctx.stroke();

  // Warm soft glow around the carried lantern
  const glowR = (focusing ? 72 : 56) * flicker * Math.max(0.2, lanternScale);
  const glow = ctx.createRadialGradient(lx, ly, 1.5, lx, ly, glowR);
  glow.addColorStop(0, focusing ? 'rgba(255, 244, 210, 0.92)' : 'rgba(255, 244, 210, 0.72)');
  glow.addColorStop(0.25, focusing ? 'rgba(246, 180, 76, 0.46)' : 'rgba(246, 180, 76, 0.34)');
  glow.addColorStop(0.65, 'rgba(200, 90, 50, 0.12)');
  glow.addColorStop(1, 'rgba(9, 11, 20, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Brass lantern housing
  ctx.fillStyle = '#2d261e';
  ctx.beginPath();
  ctx.moveTo(lx - 4, ly - 4.5);
  ctx.lineTo(lx, ly - 6.8);
  ctx.lineTo(lx + 4, ly - 4.5);
  ctx.lineTo(lx + 3.5, ly + 4.2);
  ctx.lineTo(lx - 3.5, ly + 4.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.accent.brass;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Hot glowing candle window
  ctx.fillStyle = PALETTE.light.core;
  ctx.beginPath();
  ctx.arc(lx, ly + 0.2, (focusing ? 3.2 : 2.5) * flicker, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // ── 7. Atmospheric tint overlay for deeper Z-planes ───────────────────────
  if (depthBrightness < 0.99) {
    const fogAlpha = (1 - depthBrightness) * 0.24;
    ctx.fillStyle = `rgba(9, 11, 20, ${fogAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, -24, 15, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
