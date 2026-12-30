export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;
export const STAGE_ASPECT = STAGE_WIDTH / STAGE_HEIGHT;
export const MAX_DPR = 2;

export type ZPlaneIndex = 0 | 1 | 2 | 3;
export type PlayableZLayer = 0 | 1 | 2;

export interface ZPlaneSpec {
  readonly index: ZPlaneIndex;
  readonly name: string;
  readonly playable: boolean;
  readonly fill: string;
  readonly scale: number;
  readonly parallaxX: number;
  readonly parallaxY: number;
  readonly fogTint: string;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
  readonly shadowBlur: number;
  readonly audioLowPassHz: number | null;
}

export const PALETTE = {
  stage: {
    void: '#090b14',
  },
  paper: {
    z0Fill: '#161a2b',
    z1Fill: '#232942',
    z2Fill: '#313959',
    z3Proscenium: '#121118',
    cutRim: '#f2eadc',
    crease: 'rgba(9, 11, 20, 0.35)',
    shadowInk: 'rgba(5, 6, 12, 0.72)',
  },
  light: {
    core: '#fff4d2',
    amber: '#f6b44c',
    ember: '#c85a32',
    darknessAlpha: 0.86,
    bloomAlpha: 0.18,
  },
  accent: {
    brass: '#d4a259',
    brassDim: '#7d5d31',
    crimson: '#9e2a2b',
    vellumGlyph: '#7ae0c3',
  },
  ui: {
    vellum: '#f4ede1',
    vellumMuted: '#e4d8c3',
    ink: '#1a1822',
    inkSubtle: '#534d5e',
    curtain: '#18131d',
    textLight: '#f4ede1',
    textMuted: '#b8aec4',
    borderCard: 'rgba(26, 24, 34, 0.22)',
  },
} as const;

export const Z_PLANES: Readonly<Record<ZPlaneIndex, ZPlaneSpec>> = {
  0: {
    index: 0,
    name: 'Far Backdrop',
    playable: true,
    fill: PALETTE.paper.z0Fill,
    scale: 0.78,
    parallaxX: 0.45,
    parallaxY: 0.35,
    fogTint: 'rgba(9, 11, 20, 0.42)',
    shadowOffsetX: 4,
    shadowOffsetY: 6,
    shadowBlur: 4,
    audioLowPassHz: 1200,
  },
  1: {
    index: 1,
    name: 'Mid Stage',
    playable: true,
    fill: PALETTE.paper.z1Fill,
    scale: 0.9,
    parallaxX: 0.75,
    parallaxY: 0.65,
    fogTint: 'rgba(9, 11, 20, 0.20)',
    shadowOffsetX: 8,
    shadowOffsetY: 12,
    shadowBlur: 8,
    audioLowPassHz: 4800,
  },
  2: {
    index: 2,
    name: 'Front Stage',
    playable: true,
    fill: PALETTE.paper.z2Fill,
    scale: 1.0,
    parallaxX: 1.0,
    parallaxY: 1.0,
    fogTint: 'rgba(9, 11, 20, 0.00)',
    shadowOffsetX: 14,
    shadowOffsetY: 20,
    shadowBlur: 14,
    audioLowPassHz: 14000,
  },
  3: {
    index: 3,
    name: 'Proscenium',
    playable: false,
    fill: PALETTE.paper.z3Proscenium,
    scale: 1.12,
    parallaxX: 1.22,
    parallaxY: 1.15,
    fogTint: 'rgba(9, 11, 20, 0.00)',
    shadowOffsetX: 20,
    shadowOffsetY: 26,
    shadowBlur: 18,
    audioLowPassHz: null,
  },
} as const;

export const PAPER_TOKENS = {
  deckleSegmentPx: 14,
  deckleAmplitudePx: 1.8,
  rimWidthPx: 1.5,
  grainTileSize: 256,
  grainOpacity: 0.11,
  wobbleFps: 10,
  wobbleMaxDeg: 0.4,
} as const;

export const MOTION_TOKENS = {
  zHopDurationMs: 220,
  zHopEase: 'cubic-bezier(0.22, 1, 0.36, 1)',
  curtainPartMs: 850,
  curtainEase: 'cubic-bezier(0.65, 0, 0.35, 1)',
  lanternFlickerHz: 4.5,
  loaderLerp: 0.24,
  loaderMinDisplayMs: 600,
  pullTabSpring: {
    stiffness: 180,
    damping: 20,
  },
  mouseParallaxMaxPx: 18,
} as const;

export const PHYSICS_TOKENS = {
  fixedHz: 60,
  fixedDt: 1 / 60,
  maxFrameDt: 0.05,
  coyoteTimeMs: 100,
  jumpBufferMs: 120,
  variableJumpCutMultiplier: 0.45,
} as const;

export interface StageViewport {
  cssWidth: number;
  cssHeight: number;
  backingWidth: number;
  backingHeight: number;
  dpr: number;
  scale: number;
}

/**
 * Computes a fitted 16:9 CSS viewport and capped HiDPI backing store size
 * for a container of arbitrary aspect ratio.
 */
export function computeStageViewport(
  containerWidth: number,
  containerHeight: number,
  devicePixelRatio: number = 1,
): StageViewport {
  const safeW = Math.max(0, Number.isFinite(containerWidth) ? containerWidth : 0);
  const safeH = Math.max(0, Number.isFinite(containerHeight) ? containerHeight : 0);
  const rawDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const dpr = Math.min(rawDpr, MAX_DPR);

  if (safeW === 0 || safeH === 0) {
    return {
      cssWidth: 0,
      cssHeight: 0,
      backingWidth: 0,
      backingHeight: 0,
      dpr,
      scale: 0,
    };
  }

  const containerAspect = safeW / safeH;
  const cssWidth = containerAspect > STAGE_ASPECT ? safeH * STAGE_ASPECT : safeW;
  const cssHeight = cssWidth / STAGE_ASPECT;
  const scale = cssWidth / STAGE_WIDTH;

  return {
    cssWidth: Math.round(cssWidth * 100) / 100,
    cssHeight: Math.round(cssHeight * 100) / 100,
    backingWidth: Math.max(1, Math.round(cssWidth * dpr)),
    backingHeight: Math.max(1, Math.round(cssHeight * dpr)),
    dpr,
    scale,
  };
}

/**
 * Projects a client pointer coordinate into logical 1280×720 stage coordinates
 * using the live rendered bounding rect of the canvas.
 */
export function screenToLogical(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: STAGE_WIDTH / 2, y: STAGE_HEIGHT / 2 };
  }
  const nx = (clientX - rect.left) / rect.width;
  const ny = (clientY - rect.top) / rect.height;
  return {
    x: nx * STAGE_WIDTH,
    y: ny * STAGE_HEIGHT,
  };
}
