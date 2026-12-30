import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Sparkles, Keyboard, X } from 'lucide-react';
import type { AudioEngine } from '../engine/AudioEngine';
import { useGameStore } from '../store/gameStore';
import { MOTION_TOKENS } from '../tokens/canvasTokens';
import { useDialogFocus } from './useDialogFocus';

export interface LandingCurtainProps {
  audioEngine?: AudioEngine | null;
}

const ACT_ROMAN: Readonly<Record<number, string>> = {
  1: 'I',
  2: 'II',
  3: 'III',
};

const CONTROL_ROWS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'A / D  or  ← / →', action: 'Move across the paper stage' },
  { keys: 'Space  or  W', action: 'Jump' },
  { keys: 'Q / E  or  ↑ / ↓', action: 'Hop between depth planes' },
  { keys: 'Mouse / Click', action: 'Aim & focus the lantern beam' },
  { keys: 'Shift', action: 'Focus lantern beam' },
  { keys: 'J / K / L', action: 'Aim lantern with keyboard' },
  { keys: 'E (near ring)', action: 'Pull brass scenery tab' },
];

/**
 * Minimal inline SVG folded-paper moth emblem displayed above the brass rule.
 */
function PaperMothEmblem() {
  return (
    <svg
      width="56"
      height="34"
      viewBox="0 0 56 34"
      fill="none"
      aria-hidden="true"
      className="mx-auto shrink-0"
    >
      {/* Upper folded wings */}
      <path
        d="M28 16L13 5L3 10L6 20L19 22L28 18Z"
        fill="#f4ede1"
        fillOpacity="0.92"
      />
      <path
        d="M28 16L43 5L53 10L50 20L37 22L28 18Z"
        fill="#e4d8c3"
        fillOpacity="0.92"
      />
      {/* Lower swallowtail wings */}
      <path d="M28 19L16 23L13 30L23 26L28 21Z" fill="#e4d8c3" fillOpacity="0.82" />
      <path d="M28 19L40 23L43 30L33 26L28 21Z" fill="#d8cbb2" fillOpacity="0.82" />
      {/* Center crease & brass body */}
      <line x1="28" y1="8" x2="28" y2="25" stroke="#1a1822" strokeWidth="1" strokeOpacity="0.35" />
      <ellipse cx="28" cy="17.5" rx="2.1" ry="6.2" fill="#d4a259" />
      {/* Antennae */}
      <path d="M26.8 12C25 8.5 23 6.5 20.5 5.5" stroke="#d4a259" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M29.2 12C31 8.5 33 6.5 35.5 5.5" stroke="#d4a259" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Full-viewport cut-paper stage curtain hosting the weighted 0%->100% boot
 * preloader, Playbill title card, utility toggles, and curtain-parting exit.
 */
export function LandingCurtain({ audioEngine }: LandingCurtainProps) {
  const lifecycle = useGameStore((s) => s.lifecycle);
  const loadProgress = useGameStore((s) => s.loadProgress);
  const loadStatus = useGameStore((s) => s.loadStatus);
  const bootError = useGameStore((s) => s.bootError);
  const unlockedAct = useGameStore((s) => s.unlockedAct);
  const muted = useGameStore((s) => s.muted);
  const reducedMotion = useGameStore((s) => s.reducedMotion);
  const toggleMuted = useGameStore((s) => s.toggleMuted);
  const toggleReducedMotion = useGameStore((s) => s.toggleReducedMotion);
  const setActIndex = useGameStore((s) => s.setActIndex);
  const setLifecycle = useGameStore((s) => s.setLifecycle);

  const [controlsOpen, setControlsOpen] = useState(false);
  const [partingStarted, setPartingStarted] = useState(false);
  const partTimerRef = useRef<number | null>(null);
  const curtainTimerRef = useRef<number | null>(null);
  const controlsDialogRef = useDialogFocus(controlsOpen && lifecycle === 'CURTAIN_READY');

  const raiseCurtain = useCallback(
    (targetAct?: number) => {
      const state = useGameStore.getState();
      if (state.lifecycle !== 'CURTAIN_READY') {
        return;
      }
      if (targetAct !== undefined) {
        setActIndex(targetAct);
      } else {
        setActIndex(state.unlockedAct);
      }
      setControlsOpen(false);
      audioEngine?.unlockAndPlayCurtainCue(state.muted);
      setLifecycle('CURTAIN_PARTING');

      const startDelay = state.reducedMotion ? 0 : 100;
      const totalDuration = state.reducedMotion ? 260 : MOTION_TOKENS.curtainPartMs + 100;

      if (state.reducedMotion) {
        setPartingStarted(true);
      } else {
        curtainTimerRef.current = window.setTimeout(() => {
          setPartingStarted(true);
        }, startDelay);
      }

      partTimerRef.current = window.setTimeout(() => {
        useGameStore.getState().setLifecycle('ACT_PLAYING');
      }, totalDuration);
    },
    [audioEngine, setActIndex, setLifecycle],
  );

  useEffect(() => {
    return () => {
      if (curtainTimerRef.current !== null) {
        window.clearTimeout(curtainTimerRef.current);
      }
      if (partTimerRef.current !== null) {
        window.clearTimeout(partTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (lifecycle !== 'CURTAIN_READY' && lifecycle !== 'BOOTING') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && controlsOpen) {
        event.preventDefault();
        setControlsOpen(false);
        return;
      }
      if (lifecycle !== 'CURTAIN_READY' || controlsOpen) {
        return;
      }
      if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        raiseCurtain();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lifecycle, controlsOpen, raiseCurtain]);

  if (lifecycle === 'ACT_PLAYING' || lifecycle === 'PAUSED') {
    return null;
  }

  const isBooting = lifecycle === 'BOOTING';
  const isParting = lifecycle === 'CURTAIN_PARTING';
  const isReady = lifecycle === 'CURTAIN_READY';
  const hasSavedProgress = unlockedAct > 1;
  const ctaLabel = hasSavedProgress
    ? `Continue — Act ${ACT_ROMAN[unlockedAct] ?? unlockedAct}`
    : 'Raise the Curtain';

  const roundedPct = Math.round(Math.max(0, Math.min(100, loadProgress)));

  const panelTransition = reducedMotion
    ? 'opacity 240ms ease'
    : `transform ${MOTION_TOKENS.curtainPartMs}ms ${MOTION_TOKENS.curtainEase}`;

  return (
    <div
      data-testid="landing-curtain"
      aria-hidden={isParting ? 'true' : undefined}
      className={`fixed inset-0 z-30 overflow-hidden select-none ${
        isParting ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Left velvet & cardstock curtain panel */}
      <div
        className="curtain-panel-left absolute inset-y-0 left-0 w-1/2"
        style={{
          transform: !reducedMotion && partingStarted ? 'translateX(-105%)' : 'translateX(0%)',
          opacity: reducedMotion && partingStarted ? 0 : 1,
          transition: panelTransition,
        }}
      >
        {/* Subtle brass stitched inner hem */}
        <div className="pointer-events-none absolute inset-y-0 right-0 w-[1.5px] bg-gradient-to-b from-[#7d5d31]/55 via-[#d4a259]/32 to-[#7d5d31]/55" />
        {/* Bottom fringe band */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-[#090b14]/80 via-[#7d5d31]/16 to-transparent" />
      </div>

      {/* Right velvet & cardstock curtain panel */}
      <div
        className="curtain-panel-right absolute inset-y-0 right-0 w-1/2"
        style={{
          transform: !reducedMotion && partingStarted ? 'translateX(105%)' : 'translateX(0%)',
          opacity: reducedMotion && partingStarted ? 0 : 1,
          transition: panelTransition,
        }}
      >
        {/* Subtle brass stitched inner hem */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[1.5px] bg-gradient-to-b from-[#7d5d31]/55 via-[#d4a259]/32 to-[#7d5d31]/55" />
        {/* Bottom fringe band */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-[#090b14]/80 via-[#7d5d31]/16 to-transparent" />
      </div>

      {/* Faint lantern glow peeking softly through the central curtain seam when ready */}
      <div
        aria-hidden="true"
        className="curtain-seam-glow pointer-events-none absolute inset-y-0 left-1/2 w-24 -translate-x-1/2 transition-opacity duration-500"
        style={{ opacity: isReady && !partingStarted ? 0.55 : 0 }}
      />

      {/* Soft dark scrims behind centerpiece typography and footer so the seam never cuts through text */}
      <div
        aria-hidden="true"
        className="curtain-center-scrim pointer-events-none absolute inset-0 transition-opacity duration-400"
        style={{ opacity: partingStarted ? 0 : 1 }}
      />
      <div
        aria-hidden="true"
        className="curtain-footer-scrim pointer-events-none absolute inset-x-0 bottom-0 h-28 transition-opacity duration-400"
        style={{ opacity: partingStarted ? 0 : 1 }}
      />

      {/* Top proscenium velvet valance */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-[#121118] via-[#18131d] to-transparent transition-opacity duration-500"
        style={{ opacity: partingStarted ? 0 : 1 }}
      >
        <div className="h-[2px] w-full bg-[#7d5d31]/40" />
      </div>

      {/* Centered content column */}
      <div className="relative z-10 flex h-full w-full flex-col items-center justify-between px-6 py-8 sm:py-10">
        {/* Top spacer for vertical balance */}
        <div className="h-6 shrink-0" aria-hidden="true" />

        {/* Centerpiece: Preloader OR Fatal Notice OR Playbill Title Card */}
        <div
          className="flex w-full max-w-4xl flex-col items-center text-center"
          style={{
            opacity: isParting ? 0 : 1,
            transform: isParting && !reducedMotion ? 'translateY(-12px)' : 'translateY(0px)',
            transition: 'opacity 250ms ease, transform 250ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {bootError ? (
            <div
              role="alert"
              className="playbill-card mx-auto w-full max-w-sm px-7 py-6 text-center"
            >
              <p
                className="font-mono-tabular uppercase tracking-[0.14em] text-[#9e2a2b]"
                style={{ fontSize: 'var(--text-micro)' }}
              >
                Stage Unavailable
              </p>
              <h1
                className="font-display mt-2 font-bold text-[#1a1822]"
                style={{ fontSize: 'var(--text-act)', lineHeight: 1.15 }}
              >
                Unable to Raise the Curtain
              </h1>
              <p
                className="mt-3 text-[#534d5e]"
                style={{ fontSize: 'var(--text-body)', lineHeight: 1.5 }}
              >
                {bootError}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="curtain-btn-brass mt-6 cursor-pointer px-6 py-2.5 text-sm font-semibold tracking-wide"
              >
                Reload Stage
              </button>
            </div>
          ) : (
            <div className="relative flex w-full flex-col items-center">
              <PaperMothEmblem />

              <div
                aria-hidden="true"
                className="relative mx-auto mt-4 mb-6 flex w-[280px] max-w-[calc(100vw-48px)] items-center justify-center"
              >
                <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4a259]/70" />
                <span className="mx-2.5 h-1.5 w-1.5 rotate-45 bg-[#d4a259]" />
                <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4a259]/70" />
              </div>

              {isBooting ? (
                <div className="flex w-[280px] max-w-[calc(100vw-48px)] flex-col items-stretch">
                  <div
                    role="progressbar"
                    aria-label="Loading stage assets"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={roundedPct}
                    className="relative h-1 w-full overflow-visible bg-[#f4ede1]/14"
                  >
                    <div
                      className="relative h-full bg-[#d4a259]"
                      style={{ width: `${roundedPct}%` }}
                    >
                      {roundedPct > 0 && (
                        <span
                          aria-hidden="true"
                          className="loader-ember absolute top-1/2 right-0 h-2 w-2 translate-x-1/2 -translate-y-1/2 rounded-full bg-[#fff4d2]"
                        />
                      )}
                    </div>
                  </div>

                  <div
                    className="mt-3 flex items-center justify-between gap-3"
                    style={{ fontSize: 'var(--text-micro)' }}
                  >
                    <span
                      data-testid="loader-status"
                      className="truncate text-[#b8aec4]"
                    >
                      {loadStatus}
                    </span>
                    <span
                      data-testid="loader-percent"
                      className="font-mono-tabular shrink-0 text-[#f4ede1]"
                    >
                      {roundedPct}%
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center transition-opacity duration-[260ms] ease-out">
                  <p
                    className="font-mono-tabular uppercase tracking-[0.22em] text-[#d4a259]"
                    style={{ fontSize: 'var(--text-micro)' }}
                  >
                    A 2.5D Cut-Paper Shadow Theatre
                  </p>

                  <h1
                    className="font-display mt-3 font-bold uppercase tracking-[0.06em] text-[#f4ede1] drop-shadow-[0_4px_24px_rgba(5,6,12,0.88)] sm:whitespace-nowrap"
                    style={{
                      fontSize: 'var(--text-hero)',
                      lineHeight: 1.05,
                    }}
                  >
                    Moth &amp; Vellum
                  </h1>

                  <p
                    className="mt-3 max-w-lg text-[#c7bece] drop-shadow-[0_2px_12px_rgba(5,6,12,0.75)]"
                    style={{ fontSize: 'var(--text-body)', lineHeight: 1.5 }}
                  >
                    Hop between paper planes. Carry the last warm flame.
                  </p>

                  <div className="mt-8 flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={() => raiseCurtain()}
                      className="curtain-btn-brass cursor-pointer px-9 py-3 font-display text-xl font-bold tracking-[0.05em]"
                    >
                      {ctaLabel}
                    </button>

                    {hasSavedProgress && (
                      <button
                        type="button"
                        onClick={() => raiseCurtain(1)}
                        className="cursor-pointer text-xs tracking-[0.08em] text-[#b8aec4] underline decoration-[#d4a259]/50 underline-offset-4 transition-colors hover:text-[#f4ede1]"
                      >
                        Start from Act I
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Compact single-row utility footer on ready state */}
        <div
          className="flex min-h-[40px] w-full max-w-2xl flex-wrap items-center justify-center gap-x-6 gap-y-2 transition-opacity duration-300"
          style={{ opacity: isReady && !partingStarted && !bootError ? 1 : 0 }}
        >
          {isReady && !bootError && (
            <nav aria-label="Stage settings and controls" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
              <button
                type="button"
                onClick={() => setControlsOpen((prev) => !prev)}
                aria-expanded={controlsOpen}
                className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] px-2 py-1.5 text-xs tracking-[0.06em] text-[#b8aec4] uppercase transition-colors hover:text-[#f4ede1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a259]"
              >
                <Keyboard className="h-3.5 w-3.5 text-[#d4a259]" aria-hidden="true" />
                Controls
              </button>

              <button
                type="button"
                onClick={toggleMuted}
                aria-pressed={!muted}
                className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] px-2 py-1.5 text-xs tracking-[0.06em] text-[#b8aec4] uppercase transition-colors hover:text-[#f4ede1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a259]"
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#b8aec4]" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#d4a259]" aria-hidden="true" />
                )}
                Sound: {muted ? 'Off' : 'On'}
              </button>

              <button
                type="button"
                onClick={toggleReducedMotion}
                aria-pressed={reducedMotion}
                className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] px-2 py-1.5 text-xs tracking-[0.06em] text-[#b8aec4] uppercase transition-colors hover:text-[#f4ede1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a259]"
              >
                <Sparkles
                  className={`h-3.5 w-3.5 ${reducedMotion ? 'text-[#d4a259]' : 'text-[#b8aec4]'}`}
                  aria-hidden="true"
                />
                Reduced Motion: {reducedMotion ? 'On' : 'Off'}
              </button>
            </nav>
          )}
        </div>
      </div>

      {/* Lightweight diegetic vellum Controls index card */}
      {controlsOpen && isReady && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#090b14]/65 px-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setControlsOpen(false);
            }
          }}
        >
          <div
            ref={controlsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="controls-card-title"
            className="playbill-card relative w-full max-w-md px-6 py-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#1a1822]/18 pb-3">
              <div>
                <p
                  className="font-mono-tabular uppercase tracking-[0.14em] text-[#534d5e]"
                  style={{ fontSize: 'var(--text-micro)' }}
                >
                  Playbill Reference
                </p>
                <h2
                  id="controls-card-title"
                  className="font-display mt-0.5 font-bold text-[#1a1822]"
                  style={{ fontSize: 'var(--text-card-title)' }}
                >
                  Stage Controls
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close controls"
                onClick={() => setControlsOpen(false)}
                className="cursor-pointer rounded-[2px] p-1 text-[#534d5e] transition-colors hover:bg-[#e4d8c3] hover:text-[#1a1822] focus-visible:outline-2 focus-visible:outline-[#7d5d31]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ul className="mt-4 divide-y divide-[#1a1822]/12">
              {CONTROL_ROWS.map((row) => (
                <li key={row.keys} className="flex items-center justify-between gap-4 py-2.5">
                  <kbd className="font-mono-tabular shrink-0 rounded-[2px] border border-[#1a1822]/22 bg-[#e4d8c3] px-2 py-0.5 text-[11px] font-medium text-[#1a1822]">
                    {row.keys}
                  </kbd>
                  <span
                    className="text-right text-[#1a1822]"
                    style={{ fontSize: 'var(--text-body)' }}
                  >
                    {row.action}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex justify-end border-t border-[#1a1822]/18 pt-3">
              <button
                type="button"
                onClick={() => setControlsOpen(false)}
                className="cursor-pointer rounded-[2px] border border-[#1a1822]/28 bg-[#e4d8c3] px-4 py-1.5 text-xs font-semibold tracking-[0.08em] text-[#1a1822] uppercase transition-colors hover:bg-[#d8cbb2] focus-visible:outline-2 focus-visible:outline-[#7d5d31]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
