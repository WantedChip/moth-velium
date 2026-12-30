import { Lock, Play, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { ACT_LIST } from './PlaybillHUD';
import { useGameStore } from '../store/gameStore';
import { useDialogFocus } from './useDialogFocus';

const CONTROL_ROWS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'A / D  or  ← / →', action: 'Move across the stage' },
  { keys: 'Space  or  W', action: 'Jump' },
  { keys: 'Q / E  or  ↑ / ↓', action: 'Hop between depth planes' },
  { keys: 'Mouse / Click', action: 'Aim & focus lantern beam' },
  { keys: 'Shift', action: 'Focus lantern beam' },
  { keys: 'J / K / L', action: 'Aim lantern with keyboard' },
  { keys: 'E (near ring / arch)', action: 'Pull tab or enter arch' },
  { keys: 'Esc', action: 'Pause / resume playbill' },
];

/**
 * Intermission Playbill modal opened with `Esc` or the corner Pause button.
 * Keeps React completely decoupled from the stage canvas loop.
 */
export function PauseModal() {
  const lifecycle = useGameStore((s) => s.lifecycle);
  const actIndex = useGameStore((s) => s.actIndex);
  const unlockedAct = useGameStore((s) => s.unlockedAct);
  const muted = useGameStore((s) => s.muted);
  const reducedMotion = useGameStore((s) => s.reducedMotion);
  const setLifecycle = useGameStore((s) => s.setLifecycle);
  const startActTransition = useGameStore((s) => s.startActTransition);
  const requestReplay = useGameStore((s) => s.requestReplay);
  const toggleMuted = useGameStore((s) => s.toggleMuted);
  const toggleReducedMotion = useGameStore((s) => s.toggleReducedMotion);
  const dialogRef = useDialogFocus(lifecycle === 'PAUSED');

  if (lifecycle !== 'PAUSED') {
    return null;
  }

  const handleResume = () => {
    setLifecycle('ACT_PLAYING');
  };

  const handleRestart = () => {
    requestReplay();
    setLifecycle('ACT_PLAYING');
  };

  const handleSelectAct = (targetAct: number) => {
    if (targetAct > unlockedAct) {
      return;
    }
    if (targetAct === actIndex) {
      requestReplay();
      setLifecycle('ACT_PLAYING');
      return;
    }
    setLifecycle('ACT_PLAYING');
    startActTransition(targetAct);
  };

  return (
    <div
      data-testid="pause-overlay"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090b14]/72 px-4 py-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleResume();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-playbill-title"
        className="playbill-card relative w-full max-w-lg px-6 py-5 sm:px-7 sm:py-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#1a1822]/18 pb-3.5">
          <div>
            <p
              className="font-mono-tabular uppercase tracking-[0.18em] text-[#9e2a2b]"
              style={{ fontSize: 'var(--text-micro)' }}
            >
              Intermission
            </p>
            <h2
              id="pause-playbill-title"
              className="font-display mt-0.5 font-bold text-[#1a1822]"
              style={{ fontSize: 'var(--text-act)', lineHeight: 1.1 }}
            >
              Moth &amp; Vellum
            </h2>
          </div>
          <span className="font-mono-tabular rounded-[2px] border border-[#1a1822]/22 bg-[#e4d8c3] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-[#534d5e]">
            Esc
          </span>
        </div>

        {/* Primary actions */}
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            data-testid="pause-resume-button"
            onClick={handleResume}
            className="curtain-btn-brass inline-flex flex-1 cursor-pointer items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold tracking-wide"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            Resume
          </button>
          <button
            type="button"
            data-testid="pause-restart-button"
            onClick={handleRestart}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-[2px] border border-[#1a1822]/28 bg-[#e4d8c3] px-5 py-2.5 text-sm font-semibold tracking-wide text-[#1a1822] transition-colors hover:bg-[#d8cbb2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d5d31]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Restart Act
          </button>
        </div>

        {/* Act Selector */}
        <div className="mt-5 border-t border-[#1a1822]/15 pt-4">
          <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-[0.14em] text-[#534d5e]">
            Act Programme
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {ACT_LIST.map((act) => {
              const unlocked = act.index <= unlockedAct;
              const current = act.index === actIndex;
              return (
                <button
                  key={act.index}
                  type="button"
                  data-testid={`act-select-${act.index}`}
                  disabled={!unlocked}
                  aria-current={current ? 'true' : undefined}
                  onClick={() => handleSelectAct(act.index)}
                  className={`flex flex-col items-start rounded-[2px] border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#7d5d31] ${
                    !unlocked
                      ? 'cursor-not-allowed border-[#1a1822]/12 bg-[#e4d8c3]/45 text-[#534d5e]/70'
                      : current
                        ? 'cursor-pointer border-[#7d5d31] bg-[#d4a259]/24 text-[#1a1822]'
                        : 'cursor-pointer border-[#1a1822]/22 bg-[#e4d8c3]/80 text-[#1a1822] hover:bg-[#d8cbb2]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.12em]">
                      Act {act.roman}
                    </span>
                    {!unlocked && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                  </div>
                  <span className="font-display mt-0.5 line-clamp-1 text-sm font-bold leading-tight">
                    {act.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Settings toggles */}
        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[#1a1822]/15 pt-4 sm:grid-cols-2">
          <button
            type="button"
            data-testid="pause-sound-toggle"
            onClick={toggleMuted}
            aria-pressed={!muted}
            className="inline-flex cursor-pointer items-center justify-between gap-2 rounded-[2px] border border-[#1a1822]/22 bg-[#e4d8c3]/75 px-3 py-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#1a1822] transition-colors hover:bg-[#d8cbb2] focus-visible:outline-2 focus-visible:outline-[#7d5d31]"
          >
            <span className="inline-flex items-center gap-2">
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-[#534d5e]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#7d5d31]" aria-hidden="true" />
              )}
              Sound
            </span>
            <span className="font-mono-tabular text-[11px]">{muted ? 'Off' : 'On'}</span>
          </button>

          <button
            type="button"
            data-testid="pause-motion-toggle"
            onClick={toggleReducedMotion}
            aria-pressed={reducedMotion}
            className="inline-flex cursor-pointer items-center justify-between gap-2 rounded-[2px] border border-[#1a1822]/22 bg-[#e4d8c3]/75 px-3 py-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#1a1822] transition-colors hover:bg-[#d8cbb2] focus-visible:outline-2 focus-visible:outline-[#7d5d31]"
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles
                className={`h-3.5 w-3.5 ${reducedMotion ? 'text-[#7d5d31]' : 'text-[#534d5e]'}`}
                aria-hidden="true"
              />
              Reduced Motion
            </span>
            <span className="font-mono-tabular text-[11px]">{reducedMotion ? 'On' : 'Off'}</span>
          </button>
        </div>

        {/* Compact Controls reference */}
        <div className="mt-4 border-t border-[#1a1822]/15 pt-3.5">
          <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-[0.14em] text-[#534d5e]">
            Controls
          </p>
          <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {CONTROL_ROWS.map((row) => (
              <li key={row.keys} className="flex items-baseline justify-between gap-2 text-xs">
                <kbd className="font-mono-tabular shrink-0 rounded-[2px] border border-[#1a1822]/18 bg-[#e4d8c3] px-1.5 py-0.5 text-[10px] font-medium text-[#1a1822]">
                  {row.keys}
                </kbd>
                <span className="truncate text-right text-[#534d5e]">{row.action}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
