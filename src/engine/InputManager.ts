import { PHYSICS_TOKENS, STAGE_HEIGHT, STAGE_WIDTH, screenToLogical } from '../tokens/canvasTokens';

export interface InputSnapshot {
  moveAxis: -1 | 0 | 1;
  jumpHeld: boolean;
  jumpBuffered: boolean;
  zHopDelta: -1 | 0 | 1;
  interactPressed: boolean;
  clickPoint: { x: number; y: number } | null;
  pointerX: number;
  pointerY: number;
  focusHeld: boolean;
  aimKeyDir: 'left' | 'up' | 'right' | null;
  pointerActive: boolean;
}

const LEFT_KEYS = new Set(['a', 'arrowleft']);
const RIGHT_KEYS = new Set(['d', 'arrowright']);
const JUMP_KEYS = new Set([' ', 'w']);
const Z_BACK_KEYS = new Set(['q', 'arrowup']);
const Z_FRONT_KEYS = new Set(['e', 'arrowdown']);
const FOCUS_KEYS = new Set(['shift']);
const AIM_KEYS = new Set(['j', 'k', 'l']);

/**
 * Normalizes a DOM KeyboardEvent.key string for reliable key tracking.
 */
export function normalizeInputKey(key: string): string {
  return key.toLowerCase();
}

/**
 * Pure helper computing the horizontal move axis from a set of held keys.
 */
export function computeMoveAxis(heldKeys: ReadonlySet<string>): -1 | 0 | 1 {
  const left = heldKeys.has('a') || heldKeys.has('arrowleft');
  const right = heldKeys.has('d') || heldKeys.has('arrowright');
  if (left && !right) return -1;
  if (right && !left) return 1;
  return 0;
}

/**
 * Pure helper resolving accessibility keyboard aim direction from J/K/L keys.
 */
export function computeAimKeyDir(
  heldKeys: ReadonlySet<string>,
): 'left' | 'up' | 'right' | null {
  const left = heldKeys.has('j');
  const up = heldKeys.has('k');
  const right = heldKeys.has('l');
  if (left && !right) return 'left';
  if (right && !left) return 'right';
  if (up) return 'up';
  return null;
}

/**
 * Tracks keyboard state, jump buffering (120ms), edge-triggered Z-layer hops,
 * lantern focus (Left Click / Shift), J/K/L aim keys, and pointer position
 * in logical 1280x720 stage coordinates.
 */
export class InputManager {
  private readonly heldKeys = new Set<string>();
  private jumpBufferMs = 0;
  private pendingZHop: -1 | 0 | 1 = 0;
  private pendingInteract = false;
  private pendingClick: { x: number; y: number } | null = null;
  private pointerX = STAGE_WIDTH * 0.5;
  private pointerY = STAGE_HEIGHT * 0.5;
  private pointerFocusHeld = false;
  private pointerActive = false;
  private active = false;
  private canvas: HTMLCanvasElement | null = null;

  /**
   * Processes a keydown event. Returns true if the key is consumed by gameplay
   * so browser scrolling can be prevented cleanly.
   */
  handleKeyDown(key: string, repeat: boolean = false): boolean {
    const k = normalizeInputKey(key);
    const isGameKey =
      LEFT_KEYS.has(k) ||
      RIGHT_KEYS.has(k) ||
      JUMP_KEYS.has(k) ||
      Z_BACK_KEYS.has(k) ||
      Z_FRONT_KEYS.has(k) ||
      FOCUS_KEYS.has(k) ||
      AIM_KEYS.has(k);

    if (!isGameKey) {
      return false;
    }

    this.heldKeys.add(k);

    if (AIM_KEYS.has(k)) {
      this.pointerActive = false;
    }

    if (!repeat) {
      if (JUMP_KEYS.has(k)) {
        this.jumpBufferMs = PHYSICS_TOKENS.jumpBufferMs;
      } else if (Z_BACK_KEYS.has(k)) {
        this.pendingZHop = -1;
      } else if (Z_FRONT_KEYS.has(k)) {
        this.pendingZHop = 1;
        if (k === 'e') {
          this.pendingInteract = true;
        }
      }
    }

    return !FOCUS_KEYS.has(k);
  }

  handleKeyUp(key: string): void {
    const k = normalizeInputKey(key);
    this.heldKeys.delete(k);
  }

  handlePointerLogical(x: number, y: number): void {
    this.pointerX = Math.max(0, Math.min(STAGE_WIDTH, x));
    this.pointerY = Math.max(0, Math.min(STAGE_HEIGHT, y));
    this.pointerActive = true;
  }

  handlePointerFocus(down: boolean): void {
    this.pointerFocusHeld = down;
  }

  /**
   * Drives the same keyboard state machine from on-screen touch controls.
   */
  setVirtualKey(key: string, down: boolean): void {
    if (!this.active && down) {
      return;
    }
    if (down) {
      this.handleKeyDown(key, false);
    } else {
      this.handleKeyUp(key);
    }
  }

  /**
   * Fires a single edge-triggered virtual key press (e.g., Z-plane hop or interact).
   */
  triggerVirtualKey(key: string): void {
    if (!this.active) {
      return;
    }
    this.handleKeyDown(key, false);
    this.handleKeyUp(key);
  }

  /**
   * Clears all held keys, pointer focus, and queued edge triggers
   * (called on window blur or pause).
   */
  clear(): void {
    this.heldKeys.clear();
    this.jumpBufferMs = 0;
    this.pendingZHop = 0;
    this.pendingInteract = false;
    this.pendingClick = null;
    this.pointerFocusHeld = false;
  }

  /**
   * Decays buffered jump timing and returns an immutable snapshot for one physics step.
   */
  step(fixedDtSec: number): InputSnapshot {
    const jumpBuffered = this.jumpBufferMs > 0;
    if (this.jumpBufferMs > 0) {
      this.jumpBufferMs = Math.max(0, this.jumpBufferMs - fixedDtSec * 1000);
    }

    const zHopDelta = this.pendingZHop;
    this.pendingZHop = 0;
    const interactPressed = this.pendingInteract;
    this.pendingInteract = false;
    const clickPoint = this.pendingClick;
    this.pendingClick = null;

    return {
      moveAxis: computeMoveAxis(this.heldKeys),
      jumpHeld: this.heldKeys.has(' ') || this.heldKeys.has('w'),
      jumpBuffered,
      zHopDelta,
      interactPressed,
      clickPoint,
      pointerX: this.pointerX,
      pointerY: this.pointerY,
      focusHeld: this.pointerFocusHeld || this.heldKeys.has('shift'),
      aimKeyDir: computeAimKeyDir(this.heldKeys),
      pointerActive: this.pointerActive,
    };
  }

  /**
   * Consumes the buffered jump once the physics controller executes the jump.
   */
  consumeJumpBuffer(): void {
    this.jumpBufferMs = 0;
  }

  /**
   * Returns current normalized pointer position in [-1, 1] for subtle parallax tilt.
   */
  getNormalizedTilt(): { tiltX: number; tiltY: number } {
    return {
      tiltX: Math.max(-1, Math.min(1, (this.pointerX / STAGE_WIDTH) * 2 - 1)),
      tiltY: Math.max(-1, Math.min(1, (this.pointerY / STAGE_HEIGHT) * 2 - 1)),
    };
  }

  setEnabled(enabled: boolean): void {
    if (this.active === enabled) {
      return;
    }
    this.active = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  attach(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!this.active) {
        return;
      }
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const consumed = this.handleKeyDown(event.key, event.repeat);
      if (consumed) {
        event.preventDefault();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      this.handleKeyUp(event.key);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!this.canvas) {
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      const logical = screenToLogical(event.clientX, event.clientY, rect);
      this.handlePointerLogical(logical.x, logical.y);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!this.active || event.button !== 0 || !this.canvas) {
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const logical = screenToLogical(event.clientX, event.clientY, rect);
        this.handlePointerLogical(logical.x, logical.y);
        this.pendingClick = { x: logical.x, y: logical.y };
      }
      this.handlePointerFocus(true);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (event.button === 0) {
        this.handlePointerFocus(false);
      }
    };

    const onPointerLeave = () => {
      this.pointerX = STAGE_WIDTH * 0.5;
      this.pointerY = STAGE_HEIGHT * 0.5;
    };

    const onBlur = () => {
      this.clear();
      onPointerLeave();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        this.clear();
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      this.canvas = null;
      this.clear();
    };
  }
}
