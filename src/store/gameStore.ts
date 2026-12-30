import { create } from 'zustand';
import type { PlayableZLayer } from '../tokens/canvasTokens';

export type GameLifecycle =
  | 'BOOTING'
  | 'CURTAIN_READY'
  | 'CURTAIN_PARTING'
  | 'ACT_PLAYING'
  | 'PAUSED';

export interface GameSettings {
  muted: boolean;
  reducedMotion: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SETTINGS_STORAGE_KEY = 'moth-and-vellum:settings';
export const PROGRESS_STORAGE_KEY = 'moth-and-vellum:progress';

export type TransitionPhase = 'none' | 'closing' | 'card' | 'opening';

export interface GameStoreState extends GameSettings {
  lifecycle: GameLifecycle;
  loadProgress: number;
  loadStatus: string;
  oilPercent: number;
  activeLayer: PlayableZLayer;
  actIndex: number;
  unlockedAct: number;
  litBraziers: number;
  promptLabel: string | null;
  bootError: string | null;
  actComplete: boolean;
  curtainCallOpen: boolean;
  transitionPhase: TransitionPhase;
  transitionTargetAct: number | null;
  replayToken: number;

  setLifecycle: (lifecycle: GameLifecycle) => void;
  setLoadProgress: (progress: number, status?: string) => void;
  setOilPercent: (oilPercent: number) => void;
  setActiveLayer: (layer: PlayableZLayer) => void;
  setActIndex: (actIndex: number) => void;
  unlockAct: (actIndex: number) => void;
  setLitBraziers: (count: number) => void;
  setPromptLabel: (label: string | null) => void;
  setBootError: (message: string | null) => void;
  setActComplete: (complete: boolean) => void;
  setCurtainCallOpen: (open: boolean) => void;
  startActTransition: (targetAct: number) => void;
  commitActTransition: (targetAct: number) => void;
  setTransitionPhase: (phase: TransitionPhase) => void;
  requestReplay: () => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setReducedMotion: (reducedMotion: boolean) => void;
  toggleReducedMotion: () => void;
  hydrateSettings: (storage?: StorageLike | null) => void;
  resetSession: () => void;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

export function lifecycleToBodyState(lifecycle: GameLifecycle): string {
  switch (lifecycle) {
    case 'BOOTING':
      return 'loading';
    case 'CURTAIN_READY':
    case 'CURTAIN_PARTING':
      return 'title';
    case 'ACT_PLAYING':
      return 'playing';
    case 'PAUSED':
      return 'paused';
  }
}

export function readStoredSettings(storage?: StorageLike | null): Partial<GameSettings> {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) {
    return {};
  }
  try {
    const raw = target.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const result: Partial<GameSettings> = {};
    if (typeof record.muted === 'boolean') {
      result.muted = record.muted;
    }
    if (typeof record.reducedMotion === 'boolean') {
      result.reducedMotion = record.reducedMotion;
    }
    return result;
  } catch {
    return {};
  }
}

export function writeStoredSettings(
  settings: GameSettings,
  storage?: StorageLike | null,
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) {
    return;
  }
  try {
    target.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or restricted-context errors
  }
}

export function readStoredUnlockedAct(storage?: StorageLike | null): number {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) {
    return 1;
  }
  try {
    const raw = target.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return 1;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return 1;
    }
    const val = (parsed as Record<string, unknown>).unlockedAct;
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return 1;
    }
    return Math.max(1, Math.min(3, Math.trunc(val)));
  } catch {
    return 1;
  }
}

export function writeStoredUnlockedAct(
  unlockedAct: number,
  storage?: StorageLike | null,
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) {
    return;
  }
  try {
    target.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ unlockedAct: Math.max(1, Math.min(3, Math.trunc(unlockedAct))) }),
    );
  } catch {
    // Ignore storage quota or restricted-context errors
  }
}

function getInitialReducedMotion(): boolean {
  const stored = readStoredSettings();
  if (typeof stored.reducedMotion === 'boolean') {
    return stored.reducedMotion;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

function getInitialMuted(): boolean {
  const stored = readStoredSettings();
  return typeof stored.muted === 'boolean' ? stored.muted : false;
}

export const INITIAL_LOAD_STATUS = 'Setting playbill type...';

export const useGameStore = create<GameStoreState>((set, get) => ({
  lifecycle: 'BOOTING',
  loadProgress: 0,
  loadStatus: INITIAL_LOAD_STATUS,
  oilPercent: 100,
  activeLayer: 2,
  actIndex: 1,
  unlockedAct: readStoredUnlockedAct(),
  litBraziers: 1,
  promptLabel: null,
  bootError: null,
  actComplete: false,
  curtainCallOpen: false,
  transitionPhase: 'none',
  transitionTargetAct: null,
  replayToken: 0,
  muted: getInitialMuted(),
  reducedMotion: getInitialReducedMotion(),

  setLifecycle: (lifecycle) => {
    set({ lifecycle });
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.state = lifecycleToBodyState(lifecycle);
    }
  },

  setLoadProgress: (progress, status) =>
    set((state) => ({
      loadProgress: clampPercent(progress),
      loadStatus: status !== undefined ? status : state.loadStatus,
    })),

  setOilPercent: (oilPercent) => set({ oilPercent: clampPercent(oilPercent) }),

  setActiveLayer: (activeLayer) => set({ activeLayer }),

  setActIndex: (actIndex) => set({ actIndex: Math.max(1, Math.min(3, Math.trunc(actIndex))) }),

  unlockAct: (actIndex) =>
    set((state) => {
      const next = Math.max(state.unlockedAct, Math.max(1, Math.min(3, Math.trunc(actIndex))));
      writeStoredUnlockedAct(next);
      return { unlockedAct: next };
    }),

  setLitBraziers: (count) =>
    set({
      litBraziers: Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0,
    }),

  setPromptLabel: (promptLabel) => set({ promptLabel }),

  setBootError: (bootError) => set({ bootError }),

  setActComplete: (actComplete) => set({ actComplete }),

  setCurtainCallOpen: (curtainCallOpen) => set({ curtainCallOpen }),

  startActTransition: (targetAct) => {
    const clamped = Math.max(1, Math.min(3, Math.trunc(targetAct)));
    set({
      actComplete: false,
      curtainCallOpen: false,
      transitionTargetAct: clamped,
      transitionPhase: 'closing',
    });
  },

  commitActTransition: (targetAct) => {
    const clamped = Math.max(1, Math.min(3, Math.trunc(targetAct)));
    set((state) => ({
      actIndex: clamped,
      actComplete: false,
      curtainCallOpen: false,
      lifecycle: 'ACT_PLAYING',
      replayToken: state.replayToken + 1,
      transitionTargetAct: clamped,
      transitionPhase: 'card',
    }));
  },

  setTransitionPhase: (transitionPhase) =>
    set((state) => ({
      transitionPhase,
      transitionTargetAct: transitionPhase === 'none' ? null : state.transitionTargetAct,
    })),

  requestReplay: () =>
    set((state) => ({
      actComplete: false,
      curtainCallOpen: false,
      transitionPhase: 'none',
      transitionTargetAct: null,
      replayToken: state.replayToken + 1,
    })),

  setMuted: (muted) => {
    set({ muted });
    writeStoredSettings({ muted, reducedMotion: get().reducedMotion });
  },

  toggleMuted: () => {
    const next = !get().muted;
    get().setMuted(next);
  },

  setReducedMotion: (reducedMotion) => {
    set({ reducedMotion });
    writeStoredSettings({ muted: get().muted, reducedMotion });
  },

  toggleReducedMotion: () => {
    const next = !get().reducedMotion;
    get().setReducedMotion(next);
  },

  hydrateSettings: (storage) => {
    const stored = readStoredSettings(storage);
    set((state) => ({
      muted: stored.muted ?? state.muted,
      reducedMotion: stored.reducedMotion ?? state.reducedMotion,
    }));
  },

  resetSession: () =>
    set({
      lifecycle: 'BOOTING',
      loadProgress: 0,
      loadStatus: INITIAL_LOAD_STATUS,
      oilPercent: 100,
      activeLayer: 2,
      actIndex: 1,
      litBraziers: 1,
      promptLabel: null,
      bootError: null,
      actComplete: false,
      curtainCallOpen: false,
      transitionPhase: 'none',
      transitionTargetAct: null,
    }),
}));
