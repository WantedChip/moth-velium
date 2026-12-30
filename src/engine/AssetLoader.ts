import { MOTION_TOKENS } from '../tokens/canvasTokens';
import type { BakedCutout, CutoutSpec, PaperBaker } from './PaperBaker';

export interface LoadStage {
  readonly id: 'fonts' | 'textures' | 'cutouts' | 'audio' | 'warmup';
  readonly startPct: number;
  readonly endPct: number;
  readonly label: string;
}

export const LOAD_STAGES: readonly LoadStage[] = [
  { id: 'fonts', startPct: 0, endPct: 15, label: 'Setting playbill type...' },
  { id: 'textures', startPct: 15, endPct: 35, label: 'Pressing cotton paper grain...' },
  { id: 'cutouts', startPct: 35, endPct: 75, label: 'Cutting stage silhouettes...' },
  { id: 'audio', startPct: 75, endPct: 95, label: 'Tuning theatre acoustics...' },
  { id: 'warmup', startPct: 95, endPct: 100, label: 'Lighting the lantern...' },
] as const;

export const MAX_BAKE_SLICE_MS = 12;
export const FONT_READY_TIMEOUT_MS = 1200;

/**
 * Returns the deterministic micro-status label corresponding to a loader percentage.
 */
export function getLoadStatusForProgress(percent: number): string {
  const p = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  for (let i = LOAD_STAGES.length - 1; i >= 0; i--) {
    if (p >= LOAD_STAGES[i].startPct) {
      return LOAD_STAGES[i].label;
    }
  }
  return LOAD_STAGES[0].label;
}

/**
 * Maps completion within a weighted boot stage to an overall percentage.
 */
export function computeWeightedProgress(
  startPct: number,
  endPct: number,
  completed: number,
  total: number,
): number {
  const safeTotal = Math.max(1, total);
  const ratio = Math.max(0, Math.min(1, completed / safeTotal));
  return startPct + (endPct - startPct) * ratio;
}

/**
 * Smoothly advances the displayed loader percentage toward the true target
 * without overshooting or stalling forever near 100%.
 */
export function lerpLoadProgress(
  current: number,
  target: number,
  factor: number = MOTION_TOKENS.loaderLerp,
  minStep: number = 0.25,
): number {
  const safeCurrent = Math.max(0, Math.min(100, Number.isFinite(current) ? current : 0));
  const safeTarget = Math.max(safeCurrent, Math.min(100, Number.isFinite(target) ? target : 0));
  const delta = safeTarget - safeCurrent;
  if (delta <= 0.05) {
    return safeTarget;
  }
  const step = Math.max(delta * factor, Math.min(delta, minStep));
  return Math.min(safeTarget, safeCurrent + step);
}

/**
 * Ensures the loader completes only after reaching 100% visually AND satisfying
 * the minimum display duration so cached reloads don't flash.
 */
export function shouldFinishLoader(
  displayProgress: number,
  targetProgress: number,
  elapsedMs: number,
  minDisplayMs: number = MOTION_TOKENS.loaderMinDisplayMs,
): boolean {
  return (
    targetProgress >= 100 &&
    displayProgress >= 99.6 &&
    elapsedMs >= minDisplayMs
  );
}

/**
 * Validates that a list of stage cutout specifications is non-empty and well-formed.
 */
export function validateCutoutSpecs(specs: readonly CutoutSpec[]): void {
  if (!Array.isArray(specs) || specs.length === 0) {
    throw new Error('Stage manifest contains no cutout specifications.');
  }
  const seen = new Set<string>();
  for (const spec of specs) {
    if (!spec.id || seen.has(spec.id)) {
      throw new Error(`Invalid or duplicate cutout id: "${spec.id}"`);
    }
    if (!Array.isArray(spec.polygon) || spec.polygon.length < 3) {
      throw new Error(`Cutout "${spec.id}" must have at least 3 vertices.`);
    }
    seen.add(spec.id);
  }
}

export interface AssetLoaderOptions {
  readonly baker: PaperBaker;
  readonly specs: readonly CutoutSpec[];
  readonly prepareAudio: () => boolean;
  readonly warmUp: (bakedCutouts: readonly BakedCutout[]) => void;
  readonly onProgress: (percent: number, status: string) => void;
  readonly minDisplayMs?: number;
  readonly maxSliceMs?: number;
}

export interface AssetLoaderResult {
  readonly bakedCutouts: BakedCutout[];
  readonly audioAvailable: boolean;
  readonly durationMs: number;
}

function yieldNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

function waitForFontsWithTimeout(timeoutMs: number): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts?.ready) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    document.fonts.ready
      .then(() => {
        clearTimeout(timer);
        finish();
      })
      .catch(() => {
        clearTimeout(timer);
        finish();
      });
  });
}

/**
 * Deterministic weighted boot loader that slices procedural baking across
 * animation frames (<= 6ms per slice) and drives smooth 0% -> 100% progress.
 */
export class AssetLoader {
  private aborted = false;
  private rafId: number | null = null;

  abort(): void {
    this.aborted = true;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  async run(options: AssetLoaderOptions): Promise<AssetLoaderResult | null> {
    const {
      baker,
      specs,
      prepareAudio,
      warmUp,
      onProgress,
      minDisplayMs = MOTION_TOKENS.loaderMinDisplayMs,
      maxSliceMs = MAX_BAKE_SLICE_MS,
    } = options;

    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

    let targetProgress = 0;
    let displayProgress = 0;
    let lastReportedPct = -1;
    let lastReportedLabel = '';
    let workDone = false;

    const emit = (pct: number) => {
      const rounded = Math.round(Math.max(0, Math.min(100, pct)));
      const label = getLoadStatusForProgress(pct);
      if (rounded !== lastReportedPct || label !== lastReportedLabel) {
        lastReportedPct = rounded;
        lastReportedLabel = label;
        onProgress(rounded, label);
      }
    };

    emit(0);

    // Drive smooth per-frame visual lerping concurrently with real boot tasks
    let resolveDisplay!: () => void;
    const displayComplete = new Promise<void>((resolve) => {
      resolveDisplay = resolve;
    });

    const tickDisplay = () => {
      if (this.aborted) {
        resolveDisplay();
        return;
      }
      const elapsed = nowMs() - startTime;
      // Gently cap display until real work finishes so 100% is never premature
      const effectiveTarget = workDone ? 100 : Math.min(targetProgress, 98);
      const timeCap = workDone
        ? 100
        : Math.min(100, Math.max(12, (elapsed / Math.max(1, minDisplayMs)) * 100));
      displayProgress = lerpLoadProgress(
        displayProgress,
        Math.min(effectiveTarget, timeCap),
        MOTION_TOKENS.loaderLerp,
        workDone ? 1.6 : 0.9,
      );
      emit(displayProgress);

      if (shouldFinishLoader(displayProgress, workDone ? 100 : targetProgress, elapsed, minDisplayMs)) {
        emit(100);
        this.rafId = null;
        resolveDisplay();
        return;
      }

      if (typeof requestAnimationFrame === 'function') {
        this.rafId = requestAnimationFrame(tickDisplay);
      } else {
        setTimeout(tickDisplay, 16);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(tickDisplay);
    } else {
      setTimeout(tickDisplay, 16);
    }

    // 1. Typography & stage manifest validation (0% -> 15%)
    validateCutoutSpecs(specs);
    await waitForFontsWithTimeout(FONT_READY_TIMEOUT_MS);
    if (this.aborted) return null;
    targetProgress = LOAD_STAGES[0].endPct;
    await yieldNextFrame();
    if (this.aborted) return null;

    // 2. Procedural cotton paper grain tile (15% -> 35%)
    baker.getGrainTile();
    targetProgress = LOAD_STAGES[1].endPct;
    await yieldNextFrame();
    if (this.aborted) return null;

    // 3. Chunked deckled cutout & soft shadow baking (35% -> 75%, <= 6ms/slice)
    const bakedCutouts: BakedCutout[] = [];
    let index = 0;
    while (index < specs.length) {
      if (this.aborted) return null;
      const sliceStart = nowMs();
      do {
        bakedCutouts.push(baker.bake(specs[index]));
        index++;
      } while (index < specs.length && nowMs() - sliceStart < maxSliceMs);

      targetProgress = computeWeightedProgress(
        LOAD_STAGES[2].startPct,
        LOAD_STAGES[2].endPct,
        index,
        specs.length,
      );
      await yieldNextFrame();
    }
    if (this.aborted) return null;

    // 4. Audio context stub & procedural noise buffer prep (75% -> 95%)
    let audioAvailable = false;
    try {
      audioAvailable = prepareAudio();
      if (!audioAvailable) {
        console.warn('Web Audio unavailable; continuing with silent fallback.');
      }
    } catch (err) {
      console.warn('Audio initialization warning; continuing without audio.', err);
      audioAvailable = false;
    }
    targetProgress = LOAD_STAGES[3].endPct;
    await yieldNextFrame();
    if (this.aborted) return null;

    // 5. Renderer warm-up pass (95% -> 100%)
    warmUp(bakedCutouts);
    targetProgress = 100;
    workDone = true;

    await displayComplete;
    if (this.aborted) return null;

    return {
      bakedCutouts,
      audioAvailable,
      durationMs: Math.round(nowMs() - startTime),
    };
  }
}
