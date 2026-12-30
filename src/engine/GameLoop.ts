import { PHYSICS_TOKENS } from '../tokens/canvasTokens';

export interface FrameStats {
  fps: number;
  avgFrameMs: number;
  lastFrameMs: number;
  elapsedSec: number;
}

export interface LoopCallbacks {
  update: (fixedDt: number, elapsedSec: number) => void;
  render: (alpha: number, stats: FrameStats) => void;
}

/**
 * Pure fixed-timestep accumulator that clamps raw frame deltas so tab switches
 * or hitches never explode simulation steps.
 */
export class FixedStepAccumulator {
  readonly fixedDt: number;
  readonly maxFrameDt: number;
  private accumulator = 0;
  private elapsedSec = 0;

  constructor(
    fixedDt: number = PHYSICS_TOKENS.fixedDt,
    maxFrameDt: number = PHYSICS_TOKENS.maxFrameDt,
  ) {
    this.fixedDt = fixedDt;
    this.maxFrameDt = maxFrameDt;
  }

  advance(rawDtSec: number, onStep: (fixedDt: number, elapsedSec: number) => void): number {
    const safeDt = Math.max(
      0,
      Math.min(this.maxFrameDt, Number.isFinite(rawDtSec) ? rawDtSec : 0),
    );
    this.accumulator += safeDt;

    let steps = 0;
    const maxSteps = 5;
    while (this.accumulator >= this.fixedDt && steps < maxSteps) {
      this.elapsedSec += this.fixedDt;
      onStep(this.fixedDt, this.elapsedSec);
      this.accumulator -= this.fixedDt;
      steps++;
    }

    return Math.max(0, Math.min(1, this.accumulator / this.fixedDt));
  }

  getElapsedSec(): number {
    return this.elapsedSec;
  }

  reset(): void {
    this.accumulator = 0;
    this.elapsedSec = 0;
  }
}

/**
 * Manages the fixed 60Hz update accumulator, requestAnimationFrame render loop,
 * and rolling frame-time diagnostics.
 */
export class GameLoop {
  private readonly callbacks: LoopCallbacks;
  private readonly stepper: FixedStepAccumulator;
  private rafId: number | null = null;
  private running = false;
  private lastTimestampMs = 0;
  private readonly frameSamplesMs: number[] = [];
  private readonly maxSamples = 60;
  private lastFrameMs = 0;
  private avgFrameMs = 0;
  private fps = 60;
  private fpsTimerMs = 0;
  private fpsFrames = 0;

  constructor(callbacks: LoopCallbacks) {
    this.callbacks = callbacks;
    this.stepper = new FixedStepAccumulator();
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTimestampMs = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  isRunning(): boolean {
    return this.running;
  }

  getStats(): FrameStats {
    return {
      fps: this.fps,
      avgFrameMs: this.avgFrameMs,
      lastFrameMs: this.lastFrameMs,
      elapsedSec: this.stepper.getElapsedSec(),
    };
  }

  private readonly tick = (timestampMs: number): void => {
    if (!this.running) {
      return;
    }

    if (this.lastTimestampMs === 0) {
      this.lastTimestampMs = timestampMs;
    }

    const rawDtMs = Math.max(0, timestampMs - this.lastTimestampMs);
    this.lastTimestampMs = timestampMs;
    const rawDtSec = rawDtMs / 1000;

    const workStart = performance.now();
    const alpha = this.stepper.advance(rawDtSec, this.callbacks.update);

    this.callbacks.render(alpha, this.getStats());
    const workEnd = performance.now();

    this.lastFrameMs = workEnd - workStart;
    this.frameSamplesMs.push(this.lastFrameMs);
    if (this.frameSamplesMs.length > this.maxSamples) {
      this.frameSamplesMs.shift();
    }
    let sum = 0;
    for (let i = 0; i < this.frameSamplesMs.length; i++) {
      sum += this.frameSamplesMs[i];
    }
    this.avgFrameMs = sum / this.frameSamplesMs.length;

    this.fpsTimerMs += rawDtMs;
    this.fpsFrames++;
    if (this.fpsTimerMs >= 500) {
      this.fps = Math.round((this.fpsFrames * 1000) / Math.max(1, this.fpsTimerMs));
      this.fpsTimerMs = 0;
      this.fpsFrames = 0;
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
