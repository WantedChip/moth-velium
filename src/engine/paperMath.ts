import {
  MOTION_TOKENS,
  PAPER_TOKENS,
  Z_PLANES,
  type ZPlaneIndex,
} from '../tokens/canvasTokens';

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface BoundingBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Deterministic scalar hash in [-1, 1] from an integer seed and index.
 */
export function seededNoise(seed: number, index: number): number {
  let n = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(index + 1, 0xc2b2ae35);
  n ^= n >>> 15;
  n = Math.imul(n, 0x2c1b3c6d);
  n ^= n >>> 12;
  n = Math.imul(n, 0x297a2d39);
  n ^= n >>> 15;
  return ((n >>> 0) / 0xffffffff) * 2 - 1;
}

/**
 * Deterministic scalar hash in [0, 1].
 */
export function seededRandom(seed: number, index: number): number {
  return (seededNoise(seed, index) + 1) * 0.5;
}

/**
 * Computes the axis-aligned bounding box of a polygon.
 */
export function computePolygonBounds(points: readonly Point2D[]): BoundingBox {
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = points[0].x;
  let minY = points[0].y;
  let maxX = points[0].x;
  let maxY = points[0].y;

  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Subdivides each edge of a closed polygon at `segmentPx` intervals and applies
 * deterministic perpendicular jitter of at most `amplitudePx` to mimic hand-cut cardstock.
 */
export function subdivideDeckledPolygon(
  points: readonly Point2D[],
  seed: number,
  segmentPx: number = PAPER_TOKENS.deckleSegmentPx,
  amplitudePx: number = PAPER_TOKENS.deckleAmplitudePx,
  closed: boolean = true,
): Point2D[] {
  if (points.length < 2) {
    return points.map((p) => ({ x: p.x, y: p.y }));
  }

  const safeSeg = Math.max(4, segmentPx);
  const safeAmp = Math.max(0, amplitudePx);
  const edgeCount = closed ? points.length : points.length - 1;
  const result: Point2D[] = [];
  let sampleIdx = 0;

  for (let i = 0; i < edgeCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);

    if (len < 0.001) {
      continue;
    }

    const nx = -dy / len;
    const ny = dx / len;
    const steps = Math.max(1, Math.round(len / safeSeg));

    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const baseX = a.x + dx * t;
      const baseY = a.y + dy * t;
      // Corner vertices get softer jitter so sharp architectural silhouettes stay legible
      const cornerFactor = s === 0 ? 0.45 : 1.0;
      const jitter = seededNoise(seed, sampleIdx++) * safeAmp * cornerFactor;
      result.push({
        x: baseX + nx * jitter,
        y: baseY + ny * jitter,
      });
    }
  }

  if (!closed) {
    const last = points[points.length - 1];
    result.push({ x: last.x, y: last.y });
  }

  return result;
}

/**
 * Computes stop-motion "on twos" rotational micro-jitter stepped at `wobbleFps` (10fps).
 * Returns 0 when `reducedMotion` is enabled.
 */
export function computeStopMotionWobbleRad(
  timeSec: number,
  seed: number,
  reducedMotion: boolean = false,
): number {
  if (reducedMotion || PAPER_TOKENS.wobbleMaxDeg <= 0 || PAPER_TOKENS.wobbleFps <= 0) {
    return 0;
  }
  const step = Math.floor(Math.max(0, timeSec) * PAPER_TOKENS.wobbleFps);
  const maxRad = (PAPER_TOKENS.wobbleMaxDeg * Math.PI) / 180;
  return seededNoise(seed, step) * maxRad;
}

/**
 * Computes parallax translation offset in logical stage pixels for a given Z-plane
 * from normalized tilt coordinates `[-1, 1]` and camera scroll.
 */
export function computeLayerParallaxOffset(
  zLayer: ZPlaneIndex,
  tiltX: number,
  tiltY: number,
  cameraX: number = 0,
  cameraY: number = 0,
  reducedMotion: boolean = false,
): Point2D {
  const plane = Z_PLANES[zLayer];
  const clampTiltX = Math.max(-1, Math.min(1, Number.isFinite(tiltX) ? tiltX : 0));
  const clampTiltY = Math.max(-1, Math.min(1, Number.isFinite(tiltY) ? tiltY : 0));
  const tiltAmp = reducedMotion
    ? MOTION_TOKENS.mouseParallaxMaxPx * 0.5
    : MOTION_TOKENS.mouseParallaxMaxPx;

  return {
    x: (-cameraX - clampTiltX * tiltAmp) * plane.parallaxX,
    y: (-cameraY - clampTiltY * (tiltAmp * 0.55)) * plane.parallaxY,
  };
}

/**
 * Computes a warm-to-cool cardstock hex tone adjustment for gradient fill depth.
 */
export function adjustHexBrightness(hex: string, delta: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return hex;
  }
  const r = Math.max(0, Math.min(255, parseInt(clean.slice(0, 2), 16) + delta));
  const g = Math.max(0, Math.min(255, parseInt(clean.slice(2, 4), 16) + delta));
  const b = Math.max(0, Math.min(255, parseInt(clean.slice(4, 6), 16) + delta));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Estimates RGBA byte footprint for an offscreen bitmap surface.
 */
export function estimateBitmapBytes(width: number, height: number): number {
  return Math.max(0, Math.ceil(width)) * Math.max(0, Math.ceil(height)) * 4;
}
