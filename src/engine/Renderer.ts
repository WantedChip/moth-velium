import {
  MOTION_TOKENS,
  PALETTE,
  PAPER_TOKENS,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  Z_PLANES,
  type StageViewport,
  type ZPlaneIndex,
} from '../tokens/canvasTokens';
import type { BakedCutout, PaperBaker } from './PaperBaker';
import {
  computeLayerParallaxOffset,
  computeStopMotionWobbleRad,
} from './paperMath';
import {
  computeCourierLanternWorldPos,
  renderCourierContactShadow,
  renderPaperCourier,
} from './courierRenderer';
import {
  LightingSystem,
  drawWaxSealBrazier,
  type BrazierScreen,
  type CasterScreen,
  type LanternPostScreen,
  type LanternState,
  type RuneScreen,
  type ShadowCaster,
  type VellumRune,
  type WaxSealBrazier,
} from './Lighting';
import type { StageLanternPost, StageSkyTheme } from '../stages/types';
import { easeZHop, type PlayerState, type SolidPlatform } from './Physics';
import type {
  ExitArch,
  PullTab,
  ShadowMoth,
  VellumBridge,
} from './Stagecraft';
import {
  drawDiegeticTag,
  drawExitArch,
  drawPullTabTrackAndPanel,
  drawRespawnCurtainFade,
  drawShadowMoth,
  drawVellumBridge,
} from './stagecraftRenderer';

export interface RenderCameraState {
  tiltX: number;
  tiltY: number;
  cameraX: number;
  cameraY: number;
  timeSec: number;
  reducedMotion: boolean;
  lanternScale?: number;
  player?: PlayerState;
  platforms?: readonly SolidPlatform[];
  lantern?: LanternState;
  braziers?: readonly WaxSealBrazier[];
  runes?: readonly VellumRune[];
  shadowCasters?: readonly ShadowCaster[];
  pullTabs?: readonly PullTab[];
  nearbyPullTabId?: string | null;
  vellumBridges?: readonly VellumBridge[];
  moths?: readonly ShadowMoth[];
  exitArch?: ExitArch;
  exitUnlocked?: boolean;
  playerAtExit?: boolean;
  playerHidden?: boolean;
  invulnerable?: boolean;
  respawnFadeAlpha?: number;
}

export interface RendererOptions {
  readonly useExternalGrainOverlay?: boolean;
  readonly skyTheme?: StageSkyTheme;
  readonly lanternPosts?: readonly StageLanternPost[];
}

const DEFAULT_SKY_THEME: StageSkyTheme = {
  stop0: '#070911',
  stop1: '#101528',
  stop2: '#191e34',
  stop3: PALETTE.stage.void,
  moonX: 986,
  moonY: 178,
  moonGlowInner: 'rgba(244, 237, 225, 0.22)',
  moonGlowMid: 'rgba(180, 194, 230, 0.08)',
};

const DEFAULT_LANTERN_POSTS: readonly StageLanternPost[] = [
  { x: 510, y: 455 },
  { x: 1400, y: 455 },
];

/**
 * Deterministic 3-pass 2.5D papercraft compositor:
 * - Pass 1: Back-to-front Z-layers (0..2) with parallax, pre-baked shadows, and 10fps wobble
 * - Pass 2: Warm stage lantern glow & atmospheric depth washes
 * - Pass 3: Seamless tileable cotton paper-grain pass + velvet vignette + Z=3 proscenium frame
 */
export class Renderer {
  private readonly baker: PaperBaker;
  private readonly lighting = new LightingSystem();
  private layers: Record<ZPlaneIndex, BakedCutout[]>;
  private readonly useExternalGrainOverlay: boolean;
  private skyTheme: StageSkyTheme;
  private lanternPosts: readonly StageLanternPost[];
  private grainPattern: CanvasPattern | null = null;
  private skyCanvas: HTMLCanvasElement | null = null;
  private vignetteCanvas: HTMLCanvasElement | null = null;
  private totalCutouts = 0;
  private readonly layerOffsetsScratch: Record<0 | 1 | 2, { x: number; y: number }> = {
    0: { x: 0, y: 0 },
    1: { x: 0, y: 0 },
    2: { x: 0, y: 0 },
  };
  private readonly postsScreenScratch: LanternPostScreen[] = [];
  private readonly braziersScreenScratch: BrazierScreen[] = [];
  private readonly runesScreenScratch: RuneScreen[] = [];
  private readonly castersScreenScratch: CasterScreen[] = [];

  constructor(
    baker: PaperBaker,
    cutouts: readonly BakedCutout[],
    options: RendererOptions = {},
  ) {
    this.baker = baker;
    this.useExternalGrainOverlay = options.useExternalGrainOverlay ?? false;
    this.skyTheme = options.skyTheme ?? DEFAULT_SKY_THEME;
    this.lanternPosts = options.lanternPosts ?? DEFAULT_LANTERN_POSTS;
    this.layers = { 0: [], 1: [], 2: [], 3: [] };
    this.replaceStage(cutouts, this.skyTheme, this.lanternPosts);
  }

  replaceStage(
    cutouts: readonly BakedCutout[],
    skyTheme?: StageSkyTheme,
    lanternPosts?: readonly StageLanternPost[],
  ): void {
    const grouped: Record<ZPlaneIndex, BakedCutout[]> = {
      0: [],
      1: [],
      2: [],
      3: [],
    };
    for (const c of cutouts) {
      grouped[c.zLayer].push(c);
    }
    this.layers = grouped;
    this.totalCutouts = cutouts.length;
    if (skyTheme) {
      this.skyTheme = skyTheme;
      this.skyCanvas = null;
    }
    if (lanternPosts) {
      this.lanternPosts = lanternPosts;
    }
  }

  getCutoutCount(): number {
    return this.totalCutouts;
  }

  getMemoryBytes(): number {
    return this.baker.getMemoryBytes();
  }

  private getSkyCanvas(): HTMLCanvasElement | null {
    if (this.skyCanvas || typeof document === 'undefined') {
      return this.skyCanvas;
    }
    const c = document.createElement('canvas');
    c.width = STAGE_WIDTH;
    c.height = STAGE_HEIGHT;
    const sCtx = c.getContext('2d', { alpha: false });
    if (!sCtx) {
      return null;
    }
    const sky = sCtx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    sky.addColorStop(0, this.skyTheme.stop0);
    sky.addColorStop(0.38, this.skyTheme.stop1);
    sky.addColorStop(0.75, this.skyTheme.stop2);
    sky.addColorStop(1, this.skyTheme.stop3);
    sCtx.fillStyle = sky;
    sCtx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    this.skyCanvas = c;
    return c;
  }

  private getVignetteCanvas(): HTMLCanvasElement | null {
    if (this.vignetteCanvas || typeof document === 'undefined') {
      return this.vignetteCanvas;
    }
    const c = document.createElement('canvas');
    c.width = STAGE_WIDTH;
    c.height = STAGE_HEIGHT;
    const vCtx = c.getContext('2d');
    if (!vCtx) {
      return null;
    }
    const vig = vCtx.createRadialGradient(
      STAGE_WIDTH * 0.5,
      STAGE_HEIGHT * 0.46,
      STAGE_HEIGHT * 0.34,
      STAGE_WIDTH * 0.5,
      STAGE_HEIGHT * 0.5,
      STAGE_WIDTH * 0.64,
    );
    vig.addColorStop(0, 'rgba(9, 11, 20, 0)');
    vig.addColorStop(1, 'rgba(5, 6, 12, 0.56)');
    vCtx.fillStyle = vig;
    vCtx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    this.vignetteCanvas = c;
    return c;
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewport: StageViewport,
    state: RenderCameraState,
  ): void {
    if (viewport.backingWidth <= 0 || viewport.backingHeight <= 0) {
      return;
    }

    const scaleX = viewport.backingWidth / STAGE_WIDTH;
    const scaleY = viewport.backingHeight / STAGE_HEIGHT;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    // ── Cached backdrop sky gradient ────────────────────────────────────────
    const sky = this.getSkyCanvas();
    if (sky) {
      ctx.drawImage(sky, 0, 0);
    } else {
      ctx.fillStyle = PALETTE.stage.void;
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    // Subtle cool moon wash on backdrop behind Z=0 moon
    const z0Offset = computeLayerParallaxOffset(
      0,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );
    const moonX = this.skyTheme.moonX + z0Offset.x;
    const moonY = this.skyTheme.moonY + z0Offset.y;
    const moonWash = ctx.createRadialGradient(moonX, moonY, 18, moonX, moonY, 270);
    moonWash.addColorStop(0, this.skyTheme.moonGlowInner);
    moonWash.addColorStop(0.36, this.skyTheme.moonGlowMid);
    moonWash.addColorStop(1, 'rgba(9, 11, 20, 0)');
    ctx.fillStyle = moonWash;
    ctx.fillRect(moonX - 270, moonY - 270, 540, 540);

    // ── Pass 1: Back-to-front cardstock layers Z=0, Z=1, Z=2 with courier occlusion ──
    const player = state.player;
    const courierDrawLayer: ZPlaneIndex | null = player
      ? player.isHoppingZ
        ? (Math.max(player.zHopFrom, player.zHopTo) as ZPlaneIndex)
        : player.zLayer
      : null;

    const playableLayers: readonly ZPlaneIndex[] = [0, 1, 2];
    for (const zLayer of playableLayers) {
      this.renderLayer(ctx, zLayer, state);
      this.renderPullTabsOnLayer(ctx, zLayer, state);
      this.renderBraziersOnLayer(ctx, zLayer, state);
      this.renderExitArchOnLayer(ctx, zLayer, state);
      this.renderMothsOnLayer(ctx, zLayer, state);
      if (player && courierDrawLayer === zLayer) {
        this.renderCourierPass(ctx, player, state);
      }
    }

    // ── Pass 2: Dynamic half-res lighting mask, cast shadows, bloom, & runes ──
    if (state.lantern && player) {
      this.renderDynamicLightingPass(ctx, state, player, moonX, moonY);
    } else {
      this.renderAmbientLanternPass(ctx, state);
    }

    // Render light-reactive vellum bridges cleanly above the darkness mask
    this.renderVellumBridgesPass(ctx, state);

    // ── Pass 3: Paper grain + cached velvet vignette + respawn fade + stationary Z=3 proscenium ──
    if (!this.useExternalGrainOverlay) {
      this.renderGrainPass(ctx);
    }
    const vig = this.getVignetteCanvas();
    if (vig) {
      ctx.drawImage(vig, 0, 0);
    }
    if (state.respawnFadeAlpha && state.respawnFadeAlpha > 0) {
      drawRespawnCurtainFade(ctx, state.respawnFadeAlpha);
    }
    this.renderLayer(ctx, 3, { ...state, cameraX: 0, cameraY: 0 });

    ctx.restore();
  }

  private renderCourierPass(
    ctx: CanvasRenderingContext2D,
    player: PlayerState,
    state: RenderCameraState,
  ): void {
    const offset = this.computeCourierLayerOffset(player, state);

    ctx.save();
    ctx.translate(offset.x, offset.y);
    if (state.platforms) {
      renderCourierContactShadow(ctx, player, state.platforms);
    }
    // Brief subtle flicker while post-respawn grace invulnerability is active
    const blinkOff =
      Boolean(state.invulnerable) && Math.floor(state.timeSec * 16) % 2 === 0;
    if (blinkOff) {
      ctx.globalAlpha = 0.45;
    } else if (state.playerHidden) {
      ctx.globalAlpha = 0.72;
    }
    renderPaperCourier(ctx, player, {
      timeSec: state.timeSec,
      reducedMotion: state.reducedMotion,
      lanternScale: state.lanternScale,
      aimAngleRad: state.lantern?.aimAngleRad,
      focusing: state.lantern?.focusing,
    });
    if (state.playerHidden) {
      ctx.globalAlpha = 0.92;
      drawDiegeticTag(ctx, player.x, player.y - 68, 'Hidden');
    }
    ctx.restore();
  }

  private computeCourierLayerOffset(
    player: PlayerState,
    state: RenderCameraState,
  ): { x: number; y: number } {
    if (player.isHoppingZ) {
      const fromOff = computeLayerParallaxOffset(
        player.zHopFrom,
        state.tiltX,
        state.tiltY,
        state.cameraX,
        state.cameraY,
        state.reducedMotion,
      );
      const toOff = computeLayerParallaxOffset(
        player.zHopTo,
        state.tiltX,
        state.tiltY,
        state.cameraX,
        state.cameraY,
        state.reducedMotion,
      );
      const eased = easeZHop(Math.min(1, player.zHopElapsedMs / MOTION_TOKENS.zHopDurationMs));
      return {
        x: fromOff.x + (toOff.x - fromOff.x) * eased,
        y: fromOff.y + (toOff.y - fromOff.y) * eased,
      };
    }
    return computeLayerParallaxOffset(
      player.zLayer,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );
  }

  private renderBraziersOnLayer(
    ctx: CanvasRenderingContext2D,
    zLayer: ZPlaneIndex,
    state: RenderCameraState,
  ): void {
    const braziers = state.braziers;
    if (!braziers || braziers.length === 0) {
      return;
    }
    const matching = braziers.filter((b) => b.zLayer === zLayer);
    if (matching.length === 0) {
      return;
    }
    const offset = computeLayerParallaxOffset(
      zLayer,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );
    const scale = Z_PLANES[zLayer].scale;
    ctx.save();
    ctx.translate(offset.x, offset.y);
    for (const b of matching) {
      drawWaxSealBrazier(
        ctx,
        b.x,
        b.y,
        b.lit,
        state.timeSec,
        state.reducedMotion,
        b.flickerSeed,
        scale,
      );
    }
    ctx.restore();
  }

  private renderPullTabsOnLayer(
    ctx: CanvasRenderingContext2D,
    zLayer: ZPlaneIndex,
    state: RenderCameraState,
  ): void {
    const pullTabs = state.pullTabs;
    if (!pullTabs || pullTabs.length === 0) {
      return;
    }
    const matching = pullTabs.filter((t) => t.zLayer === zLayer);
    if (matching.length === 0) {
      return;
    }
    const offset = computeLayerParallaxOffset(
      zLayer,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );
    ctx.save();
    ctx.translate(offset.x, offset.y);
    for (const tab of matching) {
      drawPullTabTrackAndPanel(
        ctx,
        tab,
        state.timeSec,
        state.reducedMotion,
        state.nearbyPullTabId === tab.id,
      );
    }
    ctx.restore();
  }

  private renderExitArchOnLayer(
    ctx: CanvasRenderingContext2D,
    zLayer: ZPlaneIndex,
    state: RenderCameraState,
  ): void {
    const arch = state.exitArch;
    if (!arch || arch.zLayer !== zLayer) {
      return;
    }
    const offset = computeLayerParallaxOffset(
      zLayer,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );
    const litCount = (state.braziers ?? []).filter((b) => b.lit).length;
    ctx.save();
    ctx.translate(offset.x, offset.y);
    drawExitArch(
      ctx,
      arch,
      litCount,
      Boolean(state.exitUnlocked),
      Boolean(state.playerAtExit),
      state.timeSec,
      state.reducedMotion,
    );
    ctx.restore();
  }

  private renderMothsOnLayer(
    ctx: CanvasRenderingContext2D,
    zLayer: ZPlaneIndex,
    state: RenderCameraState,
  ): void {
    const moths = state.moths;
    if (!moths || moths.length === 0) {
      return;
    }
    const matching = moths.filter((m) => m.zLayer === zLayer);
    if (matching.length === 0) {
      return;
    }
    const offset = computeLayerParallaxOffset(
      zLayer,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );
    const scale = Z_PLANES[zLayer].scale;
    ctx.save();
    ctx.translate(offset.x, offset.y);
    for (const m of matching) {
      drawShadowMoth(ctx, m, state.timeSec, state.reducedMotion, scale);
    }
    ctx.restore();
  }

  private renderVellumBridgesPass(
    ctx: CanvasRenderingContext2D,
    state: RenderCameraState,
  ): void {
    const bridges = state.vellumBridges;
    if (!bridges || bridges.length === 0) {
      return;
    }
    for (const br of bridges) {
      const offset = computeLayerParallaxOffset(
        br.zLayer,
        state.tiltX,
        state.tiltY,
        state.cameraX,
        state.cameraY,
        state.reducedMotion,
      );
      ctx.save();
      ctx.translate(offset.x, offset.y);
      drawVellumBridge(ctx, br, state.timeSec, state.reducedMotion);
      ctx.restore();
    }
  }

  private renderDynamicLightingPass(
    ctx: CanvasRenderingContext2D,
    state: RenderCameraState,
    player: PlayerState,
    moonScreenX: number,
    moonScreenY: number,
  ): void {
    const offsets = this.layerOffsetsScratch;
    const o0 = computeLayerParallaxOffset(0, state.tiltX, state.tiltY, state.cameraX, state.cameraY, state.reducedMotion);
    offsets[0].x = o0.x;
    offsets[0].y = o0.y;
    const o1 = computeLayerParallaxOffset(1, state.tiltX, state.tiltY, state.cameraX, state.cameraY, state.reducedMotion);
    offsets[1].x = o1.x;
    offsets[1].y = o1.y;
    const o2 = computeLayerParallaxOffset(2, state.tiltX, state.tiltY, state.cameraX, state.cameraY, state.reducedMotion);
    offsets[2].x = o2.x;
    offsets[2].y = o2.y;

    const courierOff = this.computeCourierLayerOffset(player, state);
    const lanternWorld = computeCourierLanternWorldPos(player);
    const lanternScreenX = lanternWorld.x + courierOff.x;
    const lanternScreenY = lanternWorld.y + courierOff.y;

    const postsScreen = this.postsScreenScratch;
    postsScreen.length = 0;
    for (let i = 0; i < this.lanternPosts.length; i += 1) {
      const p = this.lanternPosts[i];
      postsScreen.push({ x: p.x + offsets[2].x, y: p.y + offsets[2].y });
    }

    const braziersScreen = this.braziersScreenScratch;
    braziersScreen.length = 0;
    const braziers = state.braziers;
    if (braziers) {
      for (let i = 0; i < braziers.length; i += 1) {
        const b = braziers[i];
        braziersScreen.push({
          ...b,
          sx: b.x + offsets[b.zLayer].x,
          sy: b.y + offsets[b.zLayer].y,
        });
      }
    }

    const runesScreen = this.runesScreenScratch;
    runesScreen.length = 0;
    const runes = state.runes;
    if (runes) {
      for (let i = 0; i < runes.length; i += 1) {
        const r = runes[i];
        runesScreen.push({
          ...r,
          sx: r.x + offsets[r.zLayer].x,
          sy: r.y + offsets[r.zLayer].y,
        });
      }
    }

    const castersScreen = this.castersScreenScratch;
    castersScreen.length = 0;
    const casters = state.shadowCasters;
    if (casters) {
      for (let i = 0; i < casters.length; i += 1) {
        const c = casters[i];
        if (c.castsShadow) {
          castersScreen.push({
            x: c.x + offsets[c.zLayer].x,
            y: c.y + offsets[c.zLayer].y,
            width: c.width,
            height: c.height,
            zLayer: c.zLayer,
          });
        }
      }
    }

    this.lighting.renderPass2(ctx, {
      timeSec: state.timeSec,
      reducedMotion: state.reducedMotion,
      lanternScale: state.lanternScale ?? 1,
      lantern: state.lantern!,
      lanternScreenX,
      lanternScreenY,
      moonScreenX,
      moonScreenY,
      postsScreen,
      braziersScreen,
      runesScreen,
      castersScreen,
    });
  }

  private renderLayer(
    ctx: CanvasRenderingContext2D,
    zLayer: ZPlaneIndex,
    state: RenderCameraState,
  ): void {
    const items = this.layers[zLayer];
    if (items.length === 0) {
      return;
    }

    const plane = Z_PLANES[zLayer];
    const offset = computeLayerParallaxOffset(
      zLayer,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );

    // Subtle dynamic shadow vector shift opposite mouse tilt for real parallax depth
    const shadowShiftX = plane.shadowOffsetX - state.tiltX * (zLayer * 2.2);
    const shadowShiftY = plane.shadowOffsetY - state.tiltY * (zLayer * 1.4);

    ctx.save();
    ctx.translate(offset.x, offset.y);

    // Draw shadows first on this layer so cutouts cleanly overlap neighboring shadows
    for (const item of items) {
      if (!item.shadowBitmap) {
        continue;
      }
      const wobble = item.wobbleEnabled
        ? computeStopMotionWobbleRad(state.timeSec, item.seed, state.reducedMotion)
        : 0;

      ctx.save();
      if (wobble !== 0) {
        ctx.translate(item.pivotX, item.pivotY);
        ctx.rotate(wobble);
        ctx.translate(-item.pivotX, -item.pivotY);
      }
      ctx.drawImage(
        item.shadowBitmap,
        item.drawX - item.shadowPad + shadowShiftX,
        item.drawY - item.shadowPad + shadowShiftY,
        item.width + item.shadowPad * 2,
        item.height + item.shadowPad * 2,
      );
      ctx.restore();
    }

    // Draw hanging threads & baked cardstock cutouts
    for (const item of items) {
      const wobble = item.wobbleEnabled
        ? computeStopMotionWobbleRad(state.timeSec, item.seed, state.reducedMotion)
        : 0;

      ctx.save();
      if (wobble !== 0) {
        ctx.translate(item.pivotX, item.pivotY);
        ctx.rotate(wobble);
        ctx.translate(-item.pivotX, -item.pivotY);
      }

      if (item.threads && item.threads.length > 0) {
        ctx.strokeStyle =
          zLayer === 0
            ? 'rgba(212, 162, 89, 0.42)'
            : 'rgba(212, 162, 89, 0.56)';
        ctx.lineWidth = zLayer === 0 ? 1.0 : 1.15;
        ctx.beginPath();
        for (const t of item.threads) {
          ctx.moveTo(t.x, t.topY);
          ctx.lineTo(t.x, t.bottomY);
        }
        ctx.stroke();
      }

      ctx.drawImage(item.cutoutBitmap, item.drawX, item.drawY);
      ctx.restore();
    }

    ctx.restore();
  }

  private renderAmbientLanternPass(
    ctx: CanvasRenderingContext2D,
    state: RenderCameraState,
  ): void {
    const z2Offset = computeLayerParallaxOffset(
      2,
      state.tiltX,
      state.tiltY,
      state.cameraX,
      state.cameraY,
      state.reducedMotion,
    );

    const flicker = state.reducedMotion
      ? 1
      : 1 +
        0.026 * Math.sin(state.timeSec * Math.PI * 2 * MOTION_TOKENS.lanternFlickerHz) +
        0.016 * Math.sin(state.timeSec * Math.PI * 2 * 1.9 + 1.1);

    const lanternScale = Math.max(0.05, state.lanternScale ?? 1);
    const posts = this.lanternPosts;

    ctx.save();
    for (const post of posts) {
      const lx = post.x + z2Offset.x;
      const ly = post.y + z2Offset.y;
      if (lx < -320 || lx > STAGE_WIDTH + 320) {
        continue;
      }
      // Wide warm amber wash illuminating paper arches and neighboring cardstock
      const outerRadius = 290 * flicker * lanternScale;
      const outer = ctx.createRadialGradient(lx, ly, 4, lx, ly, outerRadius);
      outer.addColorStop(0, `rgba(255, 244, 210, ${(0.5 * Math.min(1, lanternScale * 1.15)).toFixed(3)})`);
      outer.addColorStop(0.14, `rgba(246, 180, 76, ${(0.28 * Math.min(1, lanternScale * 1.15)).toFixed(3)})`);
      outer.addColorStop(0.45, `rgba(200, 90, 50, ${(0.11 * Math.min(1, lanternScale * 1.15)).toFixed(3)})`);
      outer.addColorStop(1, 'rgba(9, 11, 20, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.arc(lx, ly, outerRadius, 0, Math.PI * 2);
      ctx.fill();

      // Hot candle flame core inside the brass lantern window
      ctx.fillStyle = PALETTE.light.core;
      ctx.beginPath();
      ctx.arc(lx, ly + 1, 5.0 * flicker * (0.45 + 0.55 * lanternScale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderGrainPass(ctx: CanvasRenderingContext2D): void {
    if (!this.grainPattern) {
      this.grainPattern = ctx.createPattern(this.baker.getGrainTile(), 'repeat');
    }
    if (!this.grainPattern) {
      return;
    }

    ctx.save();
    ctx.globalAlpha = PAPER_TOKENS.grainOpacity * 1.45;
    ctx.fillStyle = this.grainPattern;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();
  }

  dispose(): void {
    this.lighting.dispose();
    this.grainPattern = null;
    this.skyCanvas = null;
    this.vignetteCanvas = null;
    this.baker.clear();
  }
}
