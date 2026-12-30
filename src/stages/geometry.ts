import { STAGE_HEIGHT, STAGE_WIDTH } from '../tokens/canvasTokens';
import type { CutoutSpec } from '../engine/PaperBaker';
import type { SolidPlatform } from '../engine/Physics';
import type { ShadowCaster } from '../engine/Lighting';
import type { Point2D } from '../engine/paperMath';
import { PALETTE } from '../tokens/canvasTokens';

export function makeRectPolygon(x: number, y: number, w: number, h: number): Point2D[] {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

export function makeArchHole(cx: number, bottomY: number, halfW: number, height: number): Point2D[] {
  const pts: Point2D[] = [];
  const archTopY = bottomY - height;
  const springY = archTopY + halfW;
  pts.push({ x: cx - halfW, y: bottomY });
  pts.push({ x: cx - halfW, y: springY });
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + (i / steps) * Math.PI;
    pts.push({
      x: cx + Math.cos(a) * halfW,
      y: springY + Math.sin(a) * halfW,
    });
  }
  pts.push({ x: cx + halfW, y: bottomY });
  return pts;
}

export function makeCircleHole(cx: number, cy: number, radius: number, segments = 12): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    });
  }
  return pts;
}

export function makePineTree(baseX: number, baseY: number, width: number, height: number): Point2D[] {
  const hw = width * 0.5;
  return [
    { x: baseX - width * 0.08, y: baseY },
    { x: baseX - hw, y: baseY - height * 0.22 },
    { x: baseX - hw * 0.48, y: baseY - height * 0.28 },
    { x: baseX - hw * 0.86, y: baseY - height * 0.48 },
    { x: baseX - hw * 0.42, y: baseY - height * 0.52 },
    { x: baseX - hw * 0.68, y: baseY - height * 0.72 },
    { x: baseX - hw * 0.26, y: baseY - height * 0.74 },
    { x: baseX, y: baseY - height },
    { x: baseX + hw * 0.26, y: baseY - height * 0.74 },
    { x: baseX + hw * 0.68, y: baseY - height * 0.72 },
    { x: baseX + hw * 0.42, y: baseY - height * 0.52 },
    { x: baseX + hw * 0.86, y: baseY - height * 0.48 },
    { x: baseX + hw * 0.48, y: baseY - height * 0.28 },
    { x: baseX + hw, y: baseY - height * 0.22 },
    { x: baseX + width * 0.08, y: baseY },
  ];
}

export function makeScallopedCloud(cx: number, cy: number, rx: number, ry: number): Point2D[] {
  return [
    { x: cx - rx, y: cy + ry * 0.35 },
    { x: cx - rx * 0.92, y: cy - ry * 0.22 },
    { x: cx - rx * 0.56, y: cy - ry * 0.55 },
    { x: cx - rx * 0.25, y: cy - ry * 0.96 },
    { x: cx + rx * 0.16, y: cy - ry * 0.72 },
    { x: cx + rx * 0.54, y: cy - ry * 0.88 },
    { x: cx + rx * 0.86, y: cy - ry * 0.25 },
    { x: cx + rx, y: cy + ry * 0.35 },
  ];
}

export function makeHangingMoth(cx: number, cy: number, scale: number): Point2D[] {
  const s = scale;
  return [
    { x: cx, y: cy - 4 * s },
    { x: cx - 14 * s, y: cy - 18 * s },
    { x: cx - 34 * s, y: cy - 16 * s },
    { x: cx - 38 * s, y: cy - 2 * s },
    { x: cx - 22 * s, y: cy + 8 * s },
    { x: cx - 10 * s, y: cy + 6 * s },
    { x: cx - 20 * s, y: cy + 18 * s },
    { x: cx - 12 * s, y: cy + 28 * s },
    { x: cx - 3 * s, y: cy + 16 * s },
    { x: cx, y: cy + 10 * s },
    { x: cx + 3 * s, y: cy + 16 * s },
    { x: cx + 12 * s, y: cy + 28 * s },
    { x: cx + 20 * s, y: cy + 18 * s },
    { x: cx + 10 * s, y: cy + 6 * s },
    { x: cx + 22 * s, y: cy + 8 * s },
    { x: cx + 38 * s, y: cy - 2 * s },
    { x: cx + 34 * s, y: cy - 16 * s },
    { x: cx + 14 * s, y: cy - 18 * s },
  ];
}

export function makeCrescentMoon(cx: number, cy: number, r: number): Point2D[] {
  const pts: Point2D[] = [];
  const outerSteps = 18;
  for (let i = 0; i <= outerSteps; i++) {
    const a = -Math.PI * 0.65 + (i / outerSteps) * Math.PI * 1.48;
    pts.push({
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r,
    });
  }
  const innerSteps = 14;
  for (let i = innerSteps; i >= 0; i--) {
    const a = -Math.PI * 0.56 + (i / innerSteps) * Math.PI * 1.3;
    pts.push({
      x: cx - r * 0.34 + Math.cos(a) * (r * 0.8),
      y: cy - r * 0.08 + Math.sin(a) * (r * 0.82),
    });
  }
  return pts;
}

export function makeGearPolygon(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  teeth: number,
): Point2D[] {
  const pts: Point2D[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.2;
    const a2 = a0 + step * 0.45;
    const a3 = a0 + step * 0.65;
    pts.push({ x: cx + Math.cos(a0) * innerRadius, y: cy + Math.sin(a0) * innerRadius });
    pts.push({ x: cx + Math.cos(a1) * outerRadius, y: cy + Math.sin(a1) * outerRadius });
    pts.push({ x: cx + Math.cos(a2) * outerRadius, y: cy + Math.sin(a2) * outerRadius });
    pts.push({ x: cx + Math.cos(a3) * innerRadius, y: cy + Math.sin(a3) * innerRadius });
  }
  return pts;
}

export function makeFourPointStar(cx: number, cy: number, outer: number, inner: number): Point2D[] {
  return [
    { x: cx, y: cy - outer },
    { x: cx + inner, y: cy - inner },
    { x: cx + outer, y: cy },
    { x: cx + inner, y: cy + inner },
    { x: cx, y: cy + outer },
    { x: cx - inner, y: cy + inner },
    { x: cx - outer, y: cy },
    { x: cx - inner, y: cy - inner },
  ];
}

export function makeLanternPostCutout(
  id: string,
  seed: number,
  x: number,
  baseY: number,
  lampY: number,
  fill = '#2d334c',
  rimColor: string = PALETTE.accent.brass,
): CutoutSpec {
  const topY = lampY - 21;
  return {
    id,
    zLayer: 2,
    seed,
    fill,
    rimColor,
    rimAlpha: 0.88,
    wobbleEnabled: false,
    polygon: [
      { x: x - 28, y: baseY + 4 },
      { x: x - 16, y: baseY - 28 },
      { x: x - 6, y: baseY - 28 },
      { x: x - 6, y: lampY + 17 },
      { x: x - 24, y: lampY + 9 },
      { x: x - 16, y: lampY - 11 },
      { x: x, y: topY },
      { x: x + 16, y: lampY - 11 },
      { x: x + 24, y: lampY + 9 },
      { x: x + 6, y: lampY + 17 },
      { x: x + 6, y: baseY - 28 },
      { x: x + 16, y: baseY - 28 },
      { x: x + 28, y: baseY + 4 },
    ],
    holes: [
      [
        { x: x - 9, y: lampY + 7 },
        { x: x - 7, y: lampY - 7 },
        { x: x + 7, y: lampY - 7 },
        { x: x + 9, y: lampY + 7 },
      ],
    ],
    rivets: [{ x, y: baseY - 14, radius: 2.8 }],
  };
}

export function makeProsceniumSpec(seed = 401, fill: string = PALETTE.paper.z3Proscenium, rimColor: string = PALETTE.accent.brassDim): CutoutSpec {
  return {
    id: `z3-proscenium-arch-${seed}`,
    zLayer: 3,
    seed,
    fill,
    rimColor,
    rimAlpha: 0.92,
    rimWidth: 2,
    deckleSegmentPx: 22,
    deckleAmplitudePx: 1.4,
    wobbleEnabled: false,
    castShadow: false,
    fogAlphaOverride: 0.0,
    polygon: [
      { x: -120, y: -90 },
      { x: STAGE_WIDTH + 120, y: -90 },
      { x: STAGE_WIDTH + 120, y: STAGE_HEIGHT + 90 },
      { x: -120, y: STAGE_HEIGHT + 90 },
    ],
    holes: [
      [
        { x: 42, y: 122 },
        { x: 82, y: 62 },
        { x: 174, y: 42 },
        { x: 320, y: 56 },
        { x: 480, y: 40 },
        { x: 640, y: 58 },
        { x: 800, y: 40 },
        { x: 960, y: 56 },
        { x: 1106, y: 42 },
        { x: 1198, y: 62 },
        { x: 1238, y: 122 },
        { x: 1224, y: 360 },
        { x: 1244, y: 676 },
        { x: 1208, y: 690 },
        { x: 72, y: 690 },
        { x: 36, y: 676 },
        { x: 56, y: 360 },
      ],
    ],
    rivets: [
      { x: 72, y: 36, radius: 4 },
      { x: 640, y: 28, radius: 4 },
      { x: 1208, y: 36, radius: 4 },
      { x: 24, y: 360, radius: 3.5 },
      { x: 1256, y: 360, radius: 3.5 },
    ],
  };
}

export function deriveShadowCasters(platforms: readonly SolidPlatform[]): ShadowCaster[] {
  return platforms
    .filter((p) => !p.oneWay)
    .map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
      zLayer: p.zLayer,
      castsShadow: true,
    }));
}
