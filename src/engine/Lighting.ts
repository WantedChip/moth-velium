import {
  MOTION_TOKENS,
  PALETTE,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type PlayableZLayer,
} from '../tokens/canvasTokens';
import type { Point2D } from './paperMath';

export type RuneSymbol = 'moth' | 'moon' | 'arrow' | 'arch';

export interface ShadowCaster {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly zLayer: PlayableZLayer;
  readonly castsShadow: boolean;
}

export interface WaxSealBrazier {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly zLayer: PlayableZLayer;
  lit: boolean;
  readonly radius: number;
  readonly flickerSeed: number;
}

export interface VellumRune {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly zLayer: PlayableZLayer;
  readonly width: number;
  readonly height: number;
  readonly symbol: RuneSymbol;
  revealAlpha: number;
}

export interface LanternState {
  oilPercent: number;
  focusing: boolean;
  aimAngleRad: number;
  flickerMul: number;
  isLowOil: boolean;
}

export const LIGHTING_CONSTANTS = {
  lightScale: 0.5, // Half-res offscreen light canvas (640x360 for 1280x720)
  focusOilDrainPerSec: 13.5,
  idleOilDrainPerSec: 0.6,
  brazierRefillPerSec: 48,
  lowOilThreshold: 20,
  brazierRefillDistPx: 92,
  brazierLightDistPx: 72,
  brazierFocusLightRangePx: 340,
  haloRadiusBase: 175,
  haloRadiusFocused: 200,
  coneRangeBase: 285,
  coneHalfAngleBase: 0.44,
  coneRangeFocused: 500,
  coneHalfAngleFocused: 0.27,
  brazierHaloRadius: 230,
  postHaloRadius: 270,
  moonHaloRadius: 235,
  shadowExtrudePx: 920,
  runeRevealInRate: 5.5,
  runeRevealOutRate: 1.6,
  runeGhostAlpha: 0.09,
} as const;

export function createInitialLanternState(): LanternState {
  return {
    oilPercent: 100,
    focusing: false,
    aimAngleRad: -0.18,
    flickerMul: 1,
    isLowOil: false,
  };
}

/**
 * Dual-sine organic candle flame flicker centered at 1.0 (±4% radius at 4.5Hz).
 * Drops cleanly to 1.0 under reduced motion; trembles slightly more when oil runs low.
 */
export function computeLanternFlicker(
  timeSec: number,
  reducedMotion: boolean = false,
  lowOil: boolean = false,
  seedOffset: number = 0,
): number {
  if (reducedMotion) {
    return 1;
  }
  const ampScale = lowOil ? 1.85 : 1.0;
  const primary = Math.sin((timeSec + seedOffset) * Math.PI * 2 * MOTION_TOKENS.lanternFlickerHz);
  const secondary = Math.sin((timeSec + seedOffset) * Math.PI * 2 * 1.9 + 1.13);
  const jitter = (0.025 * primary + 0.015 * secondary) * ampScale;
  return 1 + jitter;
}

/**
 * Resolves the world-space lantern aim angle from target coordinates or keyboard aim keys.
 */
export function computeAimAngle(
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  fallbackFacing: -1 | 1,
  aimKeyDir?: 'left' | 'up' | 'right' | null,
): number {
  if (aimKeyDir === 'left') {
    return Math.PI + 0.16;
  }
  if (aimKeyDir === 'right') {
    return -0.16;
  }
  if (aimKeyDir === 'up') {
    return -Math.PI * 0.5;
  }
  const dx = targetX - originX;
  const dy = targetY - originY;
  if (Math.hypot(dx, dy) < 2) {
    return fallbackFacing === 1 ? -0.15 : Math.PI + 0.15;
  }
  return Math.atan2(dy, dx);
}

/**
 * Shortest-arc angle lerp so aiming wraps cleanly across ±PI without snapping.
 */
export function lerpAngleRad(from: number, to: number, t: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * Math.max(0, Math.min(1, t));
}

/**
 * Updates lantern oil reserves, focus lock-out when empty, and brazier refills.
 */
export function stepLanternOil(
  state: LanternState,
  wantsFocus: boolean,
  nearLitBrazier: boolean,
  dtSec: number,
): void {
  const safeDt = Math.max(0, dtSec);
  const canFocus = wantsFocus && (state.oilPercent > 0.25 || nearLitBrazier);
  state.focusing = canFocus;

  let delta = 0;
  if (nearLitBrazier) {
    delta += LIGHTING_CONSTANTS.brazierRefillPerSec * safeDt;
    if (canFocus) {
      delta -= LIGHTING_CONSTANTS.focusOilDrainPerSec * 0.45 * safeDt;
    }
  } else if (canFocus) {
    delta -= LIGHTING_CONSTANTS.focusOilDrainPerSec * safeDt;
  } else {
    delta -= LIGHTING_CONSTANTS.idleOilDrainPerSec * safeDt;
  }

  state.oilPercent = Math.max(0, Math.min(100, state.oilPercent + delta));
  if (state.oilPercent <= 0) {
    state.focusing = false;
  }
  state.isLowOil = state.oilPercent <= LIGHTING_CONSTANTS.lowOilThreshold;
}

/**
 * Returns true if point `(px, py)` lies within the lantern radial halo or directional cone.
 */
export function isPointInLanternCone(
  px: number,
  py: number,
  originX: number,
  originY: number,
  aimAngleRad: number,
  coneHalfAngleRad: number,
  coneRangePx: number,
  radialRadiusPx: number,
): boolean {
  const dx = px - originX;
  const dy = py - originY;
  const dist = Math.hypot(dx, dy);

  if (dist <= radialRadiusPx) {
    return true;
  }
  if (dist > coneRangePx) {
    return false;
  }

  const angle = Math.atan2(dy, dx);
  let diff = Math.abs(angle - aimAngleRad) % (Math.PI * 2);
  if (diff > Math.PI) diff = Math.PI * 2 - diff;
  return diff <= coneHalfAngleRad;
}

/**
 * Ignites unlit wax-seal braziers on courier proximity (same Z-layer) or when swept
 * by the focused lantern cone, returning true if the courier stands near a lit brazier.
 */
export function updateBraziersAndProximity(
  braziers: WaxSealBrazier[],
  playerX: number,
  playerY: number,
  playerZ: PlayableZLayer,
  lanternOriginX: number,
  lanternOriginY: number,
  aimAngleRad: number,
  focusing: boolean,
): boolean {
  let nearLit = false;

  for (const b of braziers) {
    const flameX = b.x;
    const flameY = b.y - 24;
    const playerDist = Math.hypot(playerX - b.x, playerY - 22 - flameY);

    if (!b.lit) {
      const igniteByTouch =
        b.zLayer === playerZ && playerDist <= LIGHTING_CONSTANTS.brazierLightDistPx;
      const igniteByFocus =
        focusing &&
        isPointInLanternCone(
          flameX,
          flameY,
          lanternOriginX,
          lanternOriginY,
          aimAngleRad,
          LIGHTING_CONSTANTS.coneHalfAngleFocused * 1.15,
          LIGHTING_CONSTANTS.brazierFocusLightRangePx,
          82,
        );
      if (igniteByTouch || igniteByFocus) {
        b.lit = true;
      }
    }

    if (b.lit && b.zLayer === playerZ && playerDist <= LIGHTING_CONSTANTS.brazierRefillDistPx) {
      nearLit = true;
    }
  }

  return nearLit;
}

/**
 * Fades hidden vellum runes up smoothly when illuminated by the focused lantern beam.
 */
export function stepVellumRunes(
  runes: VellumRune[],
  lanternOriginX: number,
  lanternOriginY: number,
  aimAngleRad: number,
  focusing: boolean,
  oilPercent: number,
  dtSec: number,
): void {
  const safeDt = Math.max(0, dtSec);
  const hasLight = focusing && oilPercent > 0;

  for (const r of runes) {
    const revealed =
      hasLight &&
      isPointInLanternCone(
        r.x,
        r.y,
        lanternOriginX,
        lanternOriginY,
        aimAngleRad,
        LIGHTING_CONSTANTS.coneHalfAngleFocused * 1.18,
        LIGHTING_CONSTANTS.coneRangeFocused * 0.96,
        118,
      );

    if (revealed) {
      r.revealAlpha = Math.min(1, r.revealAlpha + LIGHTING_CONSTANTS.runeRevealInRate * safeDt);
    } else {
      r.revealAlpha = Math.max(0, r.revealAlpha - LIGHTING_CONSTANTS.runeRevealOutRate * safeDt);
    }
  }
}

/**
 * Computes the single non-self-intersecting 2D extruded cast-shadow polygon for an
 * axis-aligned rectangular caster relative to a point light source `(lightX, lightY)`.
 * Returns null if the light lies inside the caster rectangle.
 */
export function projectShadowPolygon(
  caster: { x: number; y: number; width: number; height: number },
  lightX: number,
  lightY: number,
  maxExtrudePx: number = LIGHTING_CONSTANTS.shadowExtrudePx,
): Point2D[] | null {
  const x0 = caster.x;
  const y0 = caster.y;
  const x1 = caster.x + caster.width;
  const y1 = caster.y + caster.height;

  // Skip casting if the lantern candle itself is inside the solid pillar
  if (lightX >= x0 && lightX <= x1 && lightY >= y0 && lightY <= y1) {
    return null;
  }

  // Clockwise corners in screen space (+Y down)
  const verts: readonly Point2D[] = [
    { x: x0, y: y0 }, // 0: TL
    { x: x1, y: y0 }, // 1: TR
    { x: x1, y: y1 }, // 2: BR
    { x: x0, y: y1 }, // 3: BL
  ];

  // Clockwise edge back-facing test (light strictly behind edge plane)
  const back: readonly boolean[] = [
    lightY >= y0, // top edge (TL -> TR)
    lightX <= x1, // right edge (TR -> BR)
    lightY <= y1, // bottom edge (BR -> BL)
    lightX >= x0, // left edge (BL -> TL)
  ];

  let startEdge = -1;
  for (let i = 0; i < 4; i++) {
    if (back[i] && !back[(i + 3) % 4]) {
      startEdge = i;
      break;
    }
  }
  if (startEdge === -1) {
    return null;
  }

  const chain: Point2D[] = [verts[startEdge]];
  let idx = startEdge;
  for (let step = 0; step < 4; step++) {
    if (!back[idx]) {
      break;
    }
    chain.push(verts[(idx + 1) % 4]);
    idx = (idx + 1) % 4;
  }

  const extrude = (p: Point2D): Point2D => {
    const dx = p.x - lightX;
    const dy = p.y - lightY;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) {
      return { x: p.x + maxExtrudePx, y: p.y };
    }
    return {
      x: p.x + (dx / len) * maxExtrudePx,
      y: p.y + (dy / len) * maxExtrudePx,
    };
  };

  const poly: Point2D[] = [...chain];
  for (let i = chain.length - 1; i >= 0; i--) {
    poly.push(extrude(chain[i]));
  }
  return poly;
}

export interface LanternPostScreen {
  readonly x: number;
  readonly y: number;
}

export interface BrazierScreen extends WaxSealBrazier {
  readonly sx: number;
  readonly sy: number;
}

export interface RuneScreen extends VellumRune {
  readonly sx: number;
  readonly sy: number;
}

export interface CasterScreen {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly zLayer: PlayableZLayer;
}

export interface Pass2RenderParams {
  readonly timeSec: number;
  readonly reducedMotion: boolean;
  readonly lanternScale: number;
  readonly lantern: LanternState;
  readonly lanternScreenX: number;
  readonly lanternScreenY: number;
  readonly moonScreenX: number;
  readonly moonScreenY: number;
  readonly postsScreen: readonly LanternPostScreen[];
  readonly braziersScreen: readonly BrazierScreen[];
  readonly runesScreen: readonly RuneScreen[];
  readonly castersScreen: readonly CasterScreen[];
}

/**
 * Draws the sculpted Victorian wax-seal brazier prop on its assigned Z-plane.
 */
export function drawWaxSealBrazier(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  lit: boolean,
  timeSec: number,
  reducedMotion: boolean,
  flickerSeed: number,
  scale: number = 1,
): void {
  const flicker = lit
    ? computeLanternFlicker(timeSec, reducedMotion, false, flickerSeed)
    : 1;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Sculpted dark-iron tripod pedestal
  ctx.fillStyle = '#252129';
  ctx.strokeStyle = PALETTE.accent.brassDim;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(-9, -18);
  ctx.lineTo(9, -18);
  ctx.lineTo(13, 0);
  ctx.lineTo(7, 0);
  ctx.lineTo(5, -14);
  ctx.lineTo(-5, -14);
  ctx.lineTo(-7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brazier basin cup
  ctx.fillStyle = '#2d262f';
  ctx.beginPath();
  ctx.moveTo(-16, -24);
  ctx.lineTo(16, -24);
  ctx.lineTo(11, -16);
  ctx.lineTo(-11, -16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.accent.brass;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Signature crimson wax seal medallion embossed on the basin front
  ctx.fillStyle = PALETTE.accent.crimson;
  ctx.beginPath();
  ctx.arc(0, -19.5, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d4a259';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = '#f2eadc';
  ctx.beginPath();
  ctx.arc(0, -19.5, 1.3, 0, Math.PI * 2);
  ctx.fill();

  if (lit) {
    // Flickering layered paper-cut flame tongues
    const h = 19 * flicker;
    const sway = reducedMotion ? 0 : Math.sin((timeSec + flickerSeed) * 11) * 2.1;

    ctx.fillStyle = PALETTE.light.ember;
    ctx.beginPath();
    ctx.moveTo(-9, -24);
    ctx.quadraticCurveTo(-8, -24 - h * 0.65, sway, -24 - h * 1.12);
    ctx.quadraticCurveTo(8, -24 - h * 0.65, 9, -24);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = PALETTE.light.amber;
    ctx.beginPath();
    ctx.moveTo(-6, -24);
    ctx.quadraticCurveTo(-4, -24 - h * 0.55, sway * 0.7, -24 - h * 0.85);
    ctx.quadraticCurveTo(4, -24 - h * 0.55, 6, -24);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = PALETTE.light.core;
    ctx.beginPath();
    ctx.arc(sway * 0.3, -27.5, 3.6 * flicker, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Unlit cold ash mound with subtle ember speck
    ctx.fillStyle = '#3b3746';
    ctx.beginPath();
    ctx.ellipse(0, -24.5, 10, 3.2, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws an inked vellum rune glyph illuminated in luminous `#7ae0c3` seafoam-mint.
 */
export function drawVellumRune(
  ctx: CanvasRenderingContext2D,
  rune: RuneScreen,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const pulse = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(timeSec * 3.4 + rune.sx * 0.02);
  const alpha = Math.max(LIGHTING_CONSTANTS.runeGhostAlpha, rune.revealAlpha) * pulse;

  ctx.save();
  ctx.translate(rune.sx, rune.sy);

  // Soft seafoam halo only when actively revealed
  if (rune.revealAlpha > 0.05) {
    const r = Math.max(rune.width, rune.height) * 1.15;
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
    halo.addColorStop(0, `rgba(122, 224, 195, ${(0.34 * rune.revealAlpha).toFixed(3)})`);
    halo.addColorStop(0.55, `rgba(122, 224, 195, ${(0.1 * rune.revealAlpha).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(122, 224, 195, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = Math.min(1, alpha);
  ctx.strokeStyle = PALETTE.accent.vellumGlyph;
  ctx.fillStyle = PALETTE.accent.vellumGlyph;
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Delicate outer rune diamond/circle frame
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.stroke();

  if (rune.symbol === 'moth') {
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(0, 11);
    ctx.moveTo(0, -4);
    ctx.lineTo(-13, -9);
    ctx.lineTo(-15, 2);
    ctx.lineTo(-5, 6);
    ctx.lineTo(0, 1);
    ctx.moveTo(0, -4);
    ctx.lineTo(13, -9);
    ctx.lineTo(15, 2);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 1);
    ctx.stroke();
  } else if (rune.symbol === 'moon') {
    ctx.beginPath();
    ctx.arc(2, 0, 11, 0.7, Math.PI * 2 - 0.7);
    ctx.arc(7, 0, 8.5, Math.PI * 2 - 0.9, 0.9, true);
    ctx.closePath();
    ctx.stroke();
  } else if (rune.symbol === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(12, 0);
    ctx.moveTo(4, -8);
    ctx.lineTo(12, 0);
    ctx.lineTo(4, 8);
    ctx.moveTo(-7, -5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-7, 5);
    ctx.stroke();
  } else {
    // 'arch'
    ctx.beginPath();
    ctx.moveTo(-10, 10);
    ctx.lineTo(-10, -2);
    ctx.arc(0, -2, 10, Math.PI, 0);
    ctx.lineTo(10, 10);
    ctx.moveTo(-13, 10);
    ctx.lineTo(13, 10);
    ctx.moveTo(0, -12);
    ctx.lineTo(0, -16);
    ctx.stroke();
  }

  // Tiny center star dot
  ctx.beginPath();
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Half-resolution offscreen lighting & 2D cast-shadow compositor (Pass 2).
 */
export class LightingSystem {
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private beamCanvas: HTMLCanvasElement | null = null;
  private beamCtx: CanvasRenderingContext2D | null = null;

  private ensureSurfaces(): {
    lightCanvas: HTMLCanvasElement;
    lCtx: CanvasRenderingContext2D;
    beamCanvas: HTMLCanvasElement;
    bCtx: CanvasRenderingContext2D;
  } | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const lw = Math.round(STAGE_WIDTH * LIGHTING_CONSTANTS.lightScale);
    const lh = Math.round(STAGE_HEIGHT * LIGHTING_CONSTANTS.lightScale);

    if (!this.lightCanvas) {
      const c = document.createElement('canvas');
      c.width = lw;
      c.height = lh;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      this.lightCanvas = c;
      this.lightCtx = ctx;
    }
    if (!this.beamCanvas) {
      const c = document.createElement('canvas');
      c.width = lw;
      c.height = lh;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      this.beamCanvas = c;
      this.beamCtx = ctx;
    }
    if (!this.lightCtx || !this.beamCtx) {
      return null;
    }
    return {
      lightCanvas: this.lightCanvas,
      lCtx: this.lightCtx,
      beamCanvas: this.beamCanvas,
      bCtx: this.beamCtx,
    };
  }

  renderPass2(ctx: CanvasRenderingContext2D, params: Pass2RenderParams): void {
    const surfaces = this.ensureSurfaces();
    if (!surfaces) {
      return;
    }

    const { lightCanvas, lCtx, beamCanvas, bCtx } = surfaces;
    const lw = lightCanvas.width;
    const lh = lightCanvas.height;
    const sx = LIGHTING_CONSTANTS.lightScale;
    const sy = LIGHTING_CONSTANTS.lightScale;

    const {
      timeSec,
      reducedMotion,
      lanternScale,
      lantern,
      lanternScreenX,
      lanternScreenY,
      moonScreenX,
      moonScreenY,
      postsScreen,
      braziersScreen,
      runesScreen,
      castersScreen,
    } = params;

    const oilFactor = Math.max(0.24, Math.min(1, 0.24 + (lantern.oilPercent / 100) * 0.76));
    const flicker = computeLanternFlicker(timeSec, reducedMotion, lantern.isLowOil);
    const activeScale = Math.max(0.05, lanternScale) * oilFactor * flicker;

    const haloR =
      (lantern.focusing
        ? LIGHTING_CONSTANTS.haloRadiusFocused
        : LIGHTING_CONSTANTS.haloRadiusBase) * activeScale;
    const coneRange =
      (lantern.focusing
        ? LIGHTING_CONSTANTS.coneRangeFocused
        : LIGHTING_CONSTANTS.coneRangeBase) * activeScale;
    const coneHalf = lantern.focusing
      ? LIGHTING_CONSTANTS.coneHalfAngleFocused
      : LIGHTING_CONSTANTS.coneHalfAngleBase;

    const plx = lanternScreenX * sx;
    const ply = lanternScreenY * sy;

    // ── 1. Build shadow-occluded player lantern mask on beamCanvas ──────────
    // Carve halo + directional cone, then punch out 2D shadow wedges cast by
    // solid cardstock pillars so light rays stop crisply at pillar edges.
    bCtx.save();
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.clearRect(0, 0, lw, lh);

    const haloGrad = bCtx.createRadialGradient(plx, ply, 4 * sx, plx, ply, haloR * sx);
    haloGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    haloGrad.addColorStop(0.44, 'rgba(255, 255, 255, 0.8)');
    haloGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    bCtx.fillStyle = haloGrad;
    bCtx.beginPath();
    bCtx.arc(plx, ply, haloR * sx, 0, Math.PI * 2);
    bCtx.fill();

    const coneGrad = bCtx.createRadialGradient(plx, ply, 6 * sx, plx, ply, coneRange * sx);
    coneGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    coneGrad.addColorStop(
      0.56,
      lantern.focusing ? 'rgba(255, 255, 255, 0.94)' : 'rgba(255, 255, 255, 0.68)',
    );
    coneGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    bCtx.fillStyle = coneGrad;
    bCtx.beginPath();
    bCtx.moveTo(plx, ply);
    bCtx.arc(
      plx,
      ply,
      coneRange * sx,
      lantern.aimAngleRad - coneHalf,
      lantern.aimAngleRad + coneHalf,
    );
    bCtx.closePath();
    bCtx.fill();

    // Punch crisp shadow wedges out of the player's light contribution
    bCtx.globalCompositeOperation = 'destination-out';
    bCtx.fillStyle = 'rgba(0, 0, 0, 0.94)';
    for (const caster of castersScreen) {
      const cx = caster.x + caster.width * 0.5;
      const cy = caster.y + caster.height * 0.5;
      if (Math.hypot(cx - lanternScreenX, cy - lanternScreenY) > 640) {
        continue;
      }
      const poly = projectShadowPolygon(
        caster,
        lanternScreenX,
        lanternScreenY,
        LIGHTING_CONSTANTS.shadowExtrudePx,
      );
      if (!poly || poly.length < 3) {
        continue;
      }
      bCtx.beginPath();
      bCtx.moveTo(poly[0].x * sx, poly[0].y * sy);
      for (let i = 1; i < poly.length; i++) {
        bCtx.lineTo(poly[i].x * sx, poly[i].y * sy);
      }
      bCtx.closePath();
      bCtx.fill();
    }
    bCtx.restore();

    // ── 2. Build darkness mask on lightCanvas ───────────────────────────────
    lCtx.save();
    lCtx.globalCompositeOperation = 'source-over';
    lCtx.clearRect(0, 0, lw, lh);
    lCtx.fillStyle = `rgba(9, 11, 20, ${PALETTE.light.darknessAlpha})`;
    lCtx.fillRect(0, 0, lw, lh);

    // Subtle lifted theatre ambient wash so paper cutouts & moths stay readable
    lCtx.globalCompositeOperation = 'destination-out';
    const stageWash = lCtx.createLinearGradient(0, 0, 0, lh);
    stageWash.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    stageWash.addColorStop(0.55, 'rgba(255, 255, 255, 0.30)');
    stageWash.addColorStop(1, 'rgba(255, 255, 255, 0.14)');
    lCtx.fillStyle = stageWash;
    lCtx.fillRect(0, 0, lw, lh);

    // Carve shadow-occluded player lantern mask out of darkness
    lCtx.drawImage(beamCanvas, 0, 0);

    // Carve resting cool moon halo (unblocked by stage pillars)
    const moonGrad = lCtx.createRadialGradient(
      moonScreenX * sx,
      moonScreenY * sy,
      10 * sx,
      moonScreenX * sx,
      moonScreenY * sy,
      LIGHTING_CONSTANTS.moonHaloRadius * sx,
    );
    moonGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    moonGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.42)');
    moonGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    lCtx.fillStyle = moonGrad;
    lCtx.beginPath();
    lCtx.arc(
      moonScreenX * sx,
      moonScreenY * sy,
      LIGHTING_CONSTANTS.moonHaloRadius * sx,
      0,
      Math.PI * 2,
    );
    lCtx.fill();

    // Carve resting brass lantern posts (unblocked by player shadows)
    for (const post of postsScreen) {
      if (post.x < -300 || post.x > STAGE_WIDTH + 300) {
        continue;
      }
      const postFlicker = computeLanternFlicker(timeSec, reducedMotion, false, post.x * 0.01);
      const r = LIGHTING_CONSTANTS.postHaloRadius * postFlicker * Math.max(0.2, lanternScale);
      const grad = lCtx.createRadialGradient(
        post.x * sx,
        post.y * sy,
        4 * sx,
        post.x * sx,
        post.y * sy,
        r * sx,
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.38, 'rgba(255, 255, 255, 0.76)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      lCtx.fillStyle = grad;
      lCtx.beginPath();
      lCtx.arc(post.x * sx, post.y * sy, r * sx, 0, Math.PI * 2);
      lCtx.fill();
    }

    // Carve lit wax-seal braziers
    for (const b of braziersScreen) {
      if (!b.lit || b.sx < -280 || b.sx > STAGE_WIDTH + 280) {
        continue;
      }
      const bFlicker = computeLanternFlicker(timeSec, reducedMotion, false, b.flickerSeed);
      const fy = (b.sy - 24) * sy;
      const fx = b.sx * sx;
      const r = b.radius * bFlicker * Math.max(0.3, lanternScale);
      const grad = lCtx.createRadialGradient(fx, fy, 4 * sx, fx, fy, r * sx);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.78)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      lCtx.fillStyle = grad;
      lCtx.beginPath();
      lCtx.arc(fx, fy, r * sx, 0, Math.PI * 2);
      lCtx.fill();
    }
    lCtx.restore();

    // ── 3. Tint beamCanvas into a shadow-clipped warm amber god-ray bloom ───
    const bloomBase = PALETTE.light.bloomAlpha * Math.min(1, lanternScale * 1.1) * oilFactor;
    const focusBoost = lantern.focusing ? 1.55 : 1.0;

    bCtx.save();
    bCtx.globalCompositeOperation = 'source-in';
    const warmGrad = bCtx.createRadialGradient(
      plx,
      ply,
      4 * sx,
      plx,
      ply,
      Math.max(haloR, coneRange) * sx,
    );
    warmGrad.addColorStop(0, `rgba(255, 244, 210, ${Math.min(1, bloomBase * 3.1 * focusBoost).toFixed(3)})`);
    warmGrad.addColorStop(0.32, `rgba(246, 180, 76, ${Math.min(1, bloomBase * 2.1 * focusBoost).toFixed(3)})`);
    warmGrad.addColorStop(0.72, `rgba(200, 90, 50, ${Math.min(1, bloomBase * 0.9 * focusBoost).toFixed(3)})`);
    warmGrad.addColorStop(1, 'rgba(200, 90, 50, 0)');
    bCtx.fillStyle = warmGrad;
    bCtx.fillRect(0, 0, lw, lh);
    bCtx.restore();

    // ── 4. Composite darkness mask via multiply ─────────────────────────────
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(lightCanvas, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();

    // ── 5. Warm additive amber blooms (player god-ray beam + posts + braziers)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(beamCanvas, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Warm brass lantern post blooms
    for (const post of postsScreen) {
      if (post.x < -280 || post.x > STAGE_WIDTH + 280) {
        continue;
      }
      const pFlicker = computeLanternFlicker(timeSec, reducedMotion, false, post.x * 0.01);
      const r = 195 * pFlicker * Math.max(0.2, lanternScale);
      const g = ctx.createRadialGradient(post.x, post.y, 2, post.x, post.y, r);
      g.addColorStop(0, `rgba(255, 244, 210, ${(bloomBase * 1.45).toFixed(3)})`);
      g.addColorStop(0.26, `rgba(246, 180, 76, ${(bloomBase * 0.72).toFixed(3)})`);
      g.addColorStop(1, 'rgba(9, 11, 20, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(post.x, post.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lit wax-seal brazier blooms
    for (const b of braziersScreen) {
      if (!b.lit || b.sx < -260 || b.sx > STAGE_WIDTH + 260) {
        continue;
      }
      const bFlicker = computeLanternFlicker(timeSec, reducedMotion, false, b.flickerSeed);
      const fy = b.sy - 26;
      const r = 175 * bFlicker * Math.max(0.25, lanternScale);
      const g = ctx.createRadialGradient(b.sx, fy, 2, b.sx, fy, r);
      g.addColorStop(0, `rgba(255, 244, 210, ${(bloomBase * 1.42).toFixed(3)})`);
      g.addColorStop(0.32, `rgba(246, 180, 76, ${(bloomBase * 0.76).toFixed(3)})`);
      g.addColorStop(0.68, `rgba(200, 90, 50, ${(bloomBase * 0.36).toFixed(3)})`);
      g.addColorStop(1, 'rgba(9, 11, 20, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.sx, fy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // ── 7. Crisp hot candle cores inside resting lantern posts ──────────────
    ctx.save();
    for (const post of postsScreen) {
      if (post.x < -40 || post.x > STAGE_WIDTH + 40) {
        continue;
      }
      const pFlicker = computeLanternFlicker(timeSec, reducedMotion, false, post.x * 0.01);
      ctx.fillStyle = PALETTE.light.core;
      ctx.beginPath();
      ctx.arc(post.x, post.y + 1, 4.4 * pFlicker * Math.max(0.4, lanternScale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // ── 8. Revealed vellum runes gleaming above the darkness mask ───────────
    for (const rune of runesScreen) {
      if (rune.sx < -80 || rune.sx > STAGE_WIDTH + 80) {
        continue;
      }
      drawVellumRune(ctx, rune, timeSec, reducedMotion);
    }
  }

  dispose(): void {
    this.lightCanvas = null;
    this.lightCtx = null;
    this.beamCanvas = null;
    this.beamCtx = null;
  }
}
