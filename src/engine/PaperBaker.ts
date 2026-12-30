import {
  PALETTE,
  PAPER_TOKENS,
  Z_PLANES,
  type ZPlaneIndex,
} from '../tokens/canvasTokens';
import {
  adjustHexBrightness,
  computePolygonBounds,
  estimateBitmapBytes,
  seededRandom,
  subdivideDeckledPolygon,
  type Point2D,
} from './paperMath';

export type BakeCanvas = OffscreenCanvas | HTMLCanvasElement;
export type BakeContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export interface CreaseLine {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly alpha?: number;
}

export interface HangingThread {
  readonly x: number;
  readonly topY: number;
  readonly bottomY: number;
}

export interface BrassRivet {
  readonly x: number;
  readonly y: number;
  readonly radius?: number;
}

export interface CutoutSpec {
  readonly id: string;
  readonly zLayer: ZPlaneIndex;
  readonly seed: number;
  readonly polygon: readonly Point2D[];
  readonly holes?: readonly (readonly Point2D[])[];
  readonly fill?: string;
  readonly rimColor?: string;
  readonly rimAlpha?: number;
  readonly rimWidth?: number;
  readonly deckleSegmentPx?: number;
  readonly deckleAmplitudePx?: number;
  readonly creases?: readonly CreaseLine[];
  readonly threads?: readonly HangingThread[];
  readonly rivets?: readonly BrassRivet[];
  readonly pivotX?: number;
  readonly pivotY?: number;
  readonly wobbleEnabled?: boolean;
  readonly castShadow?: boolean;
  readonly fogAlphaOverride?: number;
}

export interface BakedCutout {
  readonly id: string;
  readonly zLayer: ZPlaneIndex;
  readonly seed: number;
  readonly cutoutBitmap: BakeCanvas;
  readonly shadowBitmap: BakeCanvas | null;
  /** Origin X in logical stage space corresponding to bitmap x=0 */
  readonly drawX: number;
  /** Origin Y in logical stage space corresponding to bitmap y=0 */
  readonly drawY: number;
  /** Width of bitmap in logical stage pixels */
  readonly width: number;
  /** Height of bitmap in logical stage pixels */
  readonly height: number;
  /** Offset of shadow bitmap relative to cutout drawX/drawY */
  readonly shadowPad: number;
  readonly pivotX: number;
  readonly pivotY: number;
  readonly wobbleEnabled: boolean;
  readonly threads?: readonly HangingThread[];
  readonly byteSize: number;
}

function createSurface(width: number, height: number): {
  canvas: BakeCanvas;
  ctx: BakeContext;
} {
  const safeW = Math.max(1, Math.ceil(width));
  const safeH = Math.max(1, Math.ceil(height));

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      return { canvas, ctx };
    }
  }

  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(safeW, safeH);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      return { canvas, ctx };
    }
  }

  throw new Error('Unable to acquire 2D canvas context for paper baking');
}

function tracePolygon(ctx: BakeContext, pts: readonly Point2D[], ox: number, oy: number): void {
  if (pts.length === 0) {
    return;
  }
  ctx.moveTo(pts[0].x - ox, pts[0].y - oy);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x - ox, pts[i].y - oy);
  }
  ctx.closePath();
}

/**
 * Generates and caches pre-baked deckled cardstock silhouettes, blurred drop-shadow
 * bitmaps, and a seamless tileable paper-fiber grain canvas.
 */
export class PaperBaker {
  private readonly cache = new Map<string, BakedCutout>();
  private grainTile: BakeCanvas | null = null;
  private totalBytes = 0;

  getGrainTile(): BakeCanvas {
    if (this.grainTile) {
      return this.grainTile;
    }

    const size = PAPER_TOKENS.grainTileSize;
    const { canvas, ctx } = createSurface(size, size);
    const image = ctx.createImageData(size, size);
    const data = image.data;

    // Seamless cotton fiber grain encoded with balanced dark/cream alpha for fast crisp compositing
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const n1 = seededRandom(409, idx);
        const n2 = seededRandom(1301, ((x >> 1) + (y >> 1) * size) | 0);
        const v = n1 * 0.65 + n2 * 0.35;
        const offset = idx * 4;
        if (v < 0.48) {
          // Subtle dark tooth / recess speck
          data[offset] = 14;
          data[offset + 1] = 12;
          data[offset + 2] = 24;
          data[offset + 3] = Math.round((0.48 - v) * 2.0 * 145);
        } else {
          // Subtle warm vellum highlight fleck
          data[offset] = 244;
          data[offset + 1] = 236;
          data[offset + 2] = 220;
          data[offset + 3] = Math.round((v - 0.48) * 1.9 * 115);
        }
      }
    }
    ctx.putImageData(image, 0, 0);

    // Subtle toroidal cotton fibers (wrapped at edges for seamless tiling)
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 110; i++) {
      const fx = seededRandom(712, i * 4) * size;
      const fy = seededRandom(712, i * 4 + 1) * size;
      const angle = seededRandom(712, i * 4 + 2) * Math.PI * 2;
      const length = 8 + seededRandom(712, i * 4 + 3) * 18;
      const dark = i % 2 === 0;
      ctx.strokeStyle = dark
        ? 'rgba(12, 10, 20, 0.38)'
        : 'rgba(244, 237, 225, 0.42)';

      for (let wx = -size; wx <= size; wx += size) {
        for (let wy = -size; wy <= size; wy += size) {
          const sx = fx + wx;
          const sy = fy + wy;
          const ex = sx + Math.cos(angle) * length;
          const ey = sy + Math.sin(angle) * length;
          if (
            Math.max(sx, ex) < 0 ||
            Math.min(sx, ex) > size ||
            Math.max(sy, ey) < 0 ||
            Math.min(sy, ey) > size
          ) {
            continue;
          }
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      }
    }

    this.grainTile = canvas;
    this.totalBytes += estimateBitmapBytes(size, size);
    return canvas;
  }

  bake(spec: CutoutSpec): BakedCutout {
    const existing = this.cache.get(spec.id);
    if (existing) {
      return existing;
    }

    const plane = Z_PLANES[spec.zLayer];
    const segPx = spec.deckleSegmentPx ?? PAPER_TOKENS.deckleSegmentPx;
    const ampPx = spec.deckleAmplitudePx ?? PAPER_TOKENS.deckleAmplitudePx;
    const rimW = spec.rimWidth ?? PAPER_TOKENS.rimWidthPx;

    const deckledOuter = subdivideDeckledPolygon(spec.polygon, spec.seed, segPx, ampPx, true);
    const deckledHoles = (spec.holes ?? []).map((hole, idx) =>
      subdivideDeckledPolygon(hole, spec.seed + 101 * (idx + 1), segPx, ampPx * 0.75, true),
    );

    const bounds = computePolygonBounds(deckledOuter);
    const pad = Math.ceil(rimW + ampPx + 4);
    const drawX = bounds.minX - pad;
    const drawY = bounds.minY - pad;
    const width = Math.ceil(bounds.width + pad * 2);
    const height = Math.ceil(bounds.height + pad * 2);

    // 1. Bake cutout bitmap (cardstock gradient + creases + micro-speckle + fog tint + #f2eadc rim)
    const { canvas: cutoutBitmap, ctx } = createSurface(width, height);
    const baseFill = spec.fill ?? plane.fill;

    ctx.save();
    ctx.beginPath();
    tracePolygon(ctx, deckledOuter, drawX, drawY);
    for (const hole of deckledHoles) {
      tracePolygon(ctx, hole, drawX, drawY);
    }

    // Subtle cardstock bevel gradient from top-left to bottom-right
    const grad = ctx.createLinearGradient(0, 0, width * 0.35, height);
    grad.addColorStop(0, adjustHexBrightness(baseFill, 14));
    grad.addColorStop(0.55, baseFill);
    grad.addColorStop(1, adjustHexBrightness(baseFill, -12));
    ctx.fillStyle = grad;
    ctx.fill('evenodd');

    // Interior paper details clipped to silhouette
    ctx.save();
    ctx.clip('evenodd');

    // Subtle diagonal cardstock grain hatch
    ctx.strokeStyle = 'rgba(244, 237, 225, 0.035)';
    ctx.lineWidth = 1;
    const speckleCount = Math.min(180, Math.max(24, Math.round((width * height) / 900)));
    ctx.fillStyle = 'rgba(244, 237, 225, 0.032)';
    for (let i = 0; i < speckleCount; i++) {
      const sx = seededRandom(spec.seed + 55, i * 2) * width;
      const sy = seededRandom(spec.seed + 55, i * 2 + 1) * height;
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Scored fold/crease lines
    if (spec.creases && spec.creases.length > 0) {
      ctx.lineCap = 'round';
      for (const crease of spec.creases) {
        ctx.strokeStyle = `rgba(9, 11, 20, ${crease.alpha ?? 0.35})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(crease.x1 - drawX, crease.y1 - drawY);
        ctx.lineTo(crease.x2 - drawX, crease.y2 - drawY);
        ctx.stroke();

        // Faint lit highlight next to score line
        ctx.strokeStyle = 'rgba(242, 234, 220, 0.12)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(crease.x1 - drawX + 1.2, crease.y1 - drawY + 0.8);
        ctx.lineTo(crease.x2 - drawX + 1.2, crease.y2 - drawY + 0.8);
        ctx.stroke();
      }
    }

    // Atmospheric Z-plane fog tint baked into the paper sheet
    const fogTint =
      spec.fogAlphaOverride !== undefined
        ? `rgba(9, 11, 20, ${spec.fogAlphaOverride})`
        : plane.fogTint;
    if (fogTint !== 'rgba(9, 11, 20, 0.00)') {
      ctx.fillStyle = fogTint;
      ctx.fillRect(0, 0, width, height);
    }

    ctx.restore();

    // Exposed cream cardstock cut-core rim along outer and hole edges
    const rimAlpha = spec.rimAlpha ?? (spec.zLayer === 0 ? 0.42 : spec.zLayer === 1 ? 0.62 : 0.84);
    ctx.strokeStyle = spec.rimColor ?? PALETTE.paper.cutRim;
    ctx.globalAlpha = rimAlpha;
    ctx.lineWidth = rimW;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    tracePolygon(ctx, deckledOuter, drawX, drawY);
    for (const hole of deckledHoles) {
      tracePolygon(ctx, hole, drawX, drawY);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Optional brass rivets for stagecraft props
    if (spec.rivets && spec.rivets.length > 0) {
      for (const rivet of spec.rivets) {
        const rx = rivet.x - drawX;
        const ry = rivet.y - drawY;
        const rr = rivet.radius ?? 3;
        ctx.fillStyle = PALETTE.accent.brassDim;
        ctx.beginPath();
        ctx.arc(rx + 0.8, ry + 1, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.accent.brass;
        ctx.beginPath();
        ctx.arc(rx, ry, rr * 0.82, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // 2. Bake pre-blurred drop shadow silhouette once (zero runtime ctx.shadowBlur)
    let shadowBitmap: BakeCanvas | null = null;
    const shadowBlur = plane.shadowBlur;
    const shadowPad = Math.ceil(shadowBlur * 2.2 + 4);
    let byteSize = estimateBitmapBytes(width, height);

    if (spec.castShadow !== false && shadowBlur > 0) {
      const shadowScale = 0.5;
      const fullSw = width + shadowPad * 2;
      const fullSh = height + shadowPad * 2;
      const sw = Math.max(1, Math.ceil(fullSw * shadowScale));
      const sh = Math.max(1, Math.ceil(fullSh * shadowScale));
      const { canvas: sCanvas, ctx: sCtx } = createSurface(sw, sh);

      sCtx.save();
      sCtx.scale(shadowScale, shadowScale);
      sCtx.fillStyle = PALETTE.paper.shadowInk;

      // Soft multi-pass radial kernel approximates a Gaussian drop shadow without slow ctx.filter stalls
      const rings: ReadonlyArray<{ r: number; count: number; alpha: number }> = [
        { r: 0, count: 1, alpha: 0.24 },
        { r: shadowBlur * 0.45, count: 6, alpha: 0.1 },
        { r: shadowBlur * 0.95, count: 8, alpha: 0.05 },
      ];

      for (const ring of rings) {
        sCtx.globalAlpha = ring.alpha;
        for (let i = 0; i < ring.count; i++) {
          const angle = (i / ring.count) * Math.PI * 2;
          const ox = drawX - shadowPad - Math.cos(angle) * ring.r;
          const oy = drawY - shadowPad - Math.sin(angle) * ring.r;
          sCtx.beginPath();
          tracePolygon(sCtx, deckledOuter, ox, oy);
          for (const hole of deckledHoles) {
            tracePolygon(sCtx, hole, ox, oy);
          }
          sCtx.fill('evenodd');
        }
      }

      sCtx.globalAlpha = 1;
      sCtx.restore();

      shadowBitmap = sCanvas;
      byteSize += estimateBitmapBytes(sw, sh);
    }

    const baked: BakedCutout = {
      id: spec.id,
      zLayer: spec.zLayer,
      seed: spec.seed,
      cutoutBitmap,
      shadowBitmap,
      drawX,
      drawY,
      width,
      height,
      shadowPad,
      pivotX: spec.pivotX ?? bounds.minX + bounds.width * 0.5,
      pivotY: spec.pivotY ?? bounds.minY + bounds.height * 0.5,
      wobbleEnabled: spec.wobbleEnabled ?? spec.zLayer < 3,
      threads: spec.threads,
      byteSize,
    };

    this.cache.set(spec.id, baked);
    this.totalBytes += byteSize;
    return baked;
  }

  bakeAll(specs: readonly CutoutSpec[]): BakedCutout[] {
    return specs.map((spec) => this.bake(spec));
  }

  getBakedCount(): number {
    return this.cache.size;
  }

  getMemoryBytes(): number {
    return this.totalBytes;
  }

  clearCutouts(): void {
    this.cache.clear();
    this.totalBytes = 0;
  }

  clear(): void {
    this.cache.clear();
    this.grainTile = null;
    this.totalBytes = 0;
  }
}
