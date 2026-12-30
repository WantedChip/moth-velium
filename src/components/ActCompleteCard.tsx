import { ArrowRight, RotateCcw, Sparkles } from 'lucide-react';
import { ACT_COUNT, getStageByAct } from '../stages';
import { useGameStore } from '../store/gameStore';
import { useDialogFocus } from './useDialogFocus';

/**
 * Diegetic vellum Playbill card shown on Act completion (offering progression to the
 * next Act) and the finale Curtain Call screen after completing Act III.
 */
export function ActCompleteCard() {
  const actComplete = useGameStore((s) => s.actComplete);
  const curtainCallOpen = useGameStore((s) => s.curtainCallOpen);
  const actIndex = useGameStore((s) => s.actIndex);
  const requestReplay = useGameStore((s) => s.requestReplay);
  const startActTransition = useGameStore((s) => s.startActTransition);
  const setLifecycle = useGameStore((s) => s.setLifecycle);
  const setCurtainCallOpen = useGameStore((s) => s.setCurtainCallOpen);
  const setActComplete = useGameStore((s) => s.setActComplete);
  const dialogRef = useDialogFocus(actComplete || curtainCallOpen);

  if (!actComplete && !curtainCallOpen) {
    return null;
  }

  const stage = getStageByAct(actIndex);
  const isFinale = curtainCallOpen || actIndex >= ACT_COUNT;

  if (isFinale) {
    return (
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        data-testid="curtain-call-dialog"
        aria-labelledby="curtain-call-title"
        className="fixed inset-0 z-40 flex items-center justify-center bg-[#090b14]/76 px-4"
      >
        <div className="playbill-card w-full max-w-md px-8 py-7 text-center">
          <div className="mx-auto mb-3 inline-flex items-center gap-2 text-[#9e2a2b]">
            <Sparkles className="h-4 w-4 text-[#d4a259]" aria-hidden="true" />
            <span
              className="font-mono-tabular uppercase tracking-[0.22em]"
              style={{ fontSize: 'var(--text-micro)' }}
            >
              Curtain Call
            </span>
            <Sparkles className="h-4 w-4 text-[#d4a259]" aria-hidden="true" />
          </div>

          <h2
            id="curtain-call-title"
            className="font-display font-bold text-[#1a1822]"
            style={{ fontSize: 'clamp(2rem, 4vw, 2.5rem)', lineHeight: 1.08 }}
          >
            The Theatre Glows Warm
          </h2>

          <div className="mx-auto mt-3 flex w-28 items-center">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#7d5d31]/70" />
            <span className="mx-2 h-1.5 w-1.5 rotate-45 bg-[#d4a259]" />
            <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#7d5d31]/70" />
          </div>

          <p
            className="mt-3 text-[#534d5e]"
            style={{ fontSize: 'var(--text-body)', lineHeight: 1.55 }}
          >
            You carried the last flame through the proscenium, the cut-paper forest,
            and the clockwork gallery. All nine wax-seal braziers shine bright.
          </p>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              data-testid="curtain-call-replay-act1"
              onClick={() => startActTransition(1)}
              className="curtain-btn-brass inline-flex cursor-pointer items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold tracking-wide"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Play Again — Act I
            </button>
            <button
              type="button"
              data-testid="curtain-call-title-button"
              onClick={() => {
                setCurtainCallOpen(false);
                setActComplete(false);
                setLifecycle('CURTAIN_READY');
              }}
              className="inline-flex cursor-pointer items-center justify-center rounded-[2px] border border-[#1a1822]/28 bg-[#e4d8c3] px-5 py-2.5 text-sm font-semibold tracking-wide text-[#1a1822] transition-colors hover:bg-[#d8cbb2] focus-visible:outline-2 focus-visible:outline-[#7d5d31]"
            >
              Return to Curtain
            </button>
          </div>
        </div>
      </div>
    );
  }

  const nextStage = getStageByAct(actIndex + 1);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      data-testid="act-complete-dialog"
      aria-labelledby="act-complete-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090b14]/65 px-4"
    >
      <div className="playbill-card w-full max-w-sm px-7 py-6 text-center">
        <p
          className="font-mono-tabular uppercase tracking-[0.18em] text-[#9e2a2b]"
          style={{ fontSize: 'var(--text-micro)' }}
        >
          Curtain Falls
        </p>
        <h2
          id="act-complete-title"
          className="font-display mt-2 font-bold text-[#1a1822]"
          style={{ fontSize: 'var(--text-act)', lineHeight: 1.15 }}
        >
          Act {stage.roman} Complete
        </h2>
        <p
          className="mt-2.5 text-[#534d5e]"
          style={{ fontSize: 'var(--text-body)', lineHeight: 1.5 }}
        >
          All three wax-seal braziers burn bright. Onward to Act {nextStage.roman} —{' '}
          {nextStage.title}.
        </p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            data-testid="next-act-button"
            onClick={() => startActTransition(nextStage.actIndex)}
            className="curtain-btn-brass inline-flex cursor-pointer items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold tracking-wide"
          >
            Next Act
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="replay-act-button"
            onClick={requestReplay}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-[2px] border border-[#1a1822]/28 bg-[#e4d8c3] px-4 py-2.5 text-sm font-semibold tracking-wide text-[#1a1822] transition-colors hover:bg-[#d8cbb2] focus-visible:outline-2 focus-visible:outline-[#7d5d31]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Replay
          </button>
        </div>
      </div>
    </div>
  );
}
