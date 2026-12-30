import { useEffect, useRef } from 'react';
import { getStageByAct } from '../stages';
import { useGameStore } from '../store/gameStore';
import { MOTION_TOKENS } from '../tokens/canvasTokens';
import type { AudioEngine } from '../engine/AudioEngine';

export interface ActTransitionCurtainProps {
  audioEngine?: AudioEngine | null;
}

/**
 * Velvet-and-cardstock intermission curtain used when transitioning between Acts.
 * Sequence: closing -> Playbill title card (while StageCanvas rebakes target Act) -> opening -> none.
 */
export function ActTransitionCurtain({ audioEngine }: ActTransitionCurtainProps) {
  const transitionPhase = useGameStore((s) => s.transitionPhase);
  const transitionTargetAct = useGameStore((s) => s.transitionTargetAct);
  const reducedMotion = useGameStore((s) => s.reducedMotion);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];

    if (transitionPhase === 'none' || transitionTargetAct === null) {
      return;
    }

    const closeMs = reducedMotion ? 160 : 420;
    const holdCardMs = reducedMotion ? 560 : 980;
    const openMs = reducedMotion ? 180 : 620;

    if (transitionPhase === 'closing') {
      const id = window.setTimeout(() => {
        useGameStore.getState().commitActTransition(transitionTargetAct);
      }, closeMs);
      timersRef.current = [id];
    } else if (transitionPhase === 'card') {
      const id = window.setTimeout(() => {
        const store = useGameStore.getState();
        if (!store.muted) {
          audioEngine?.playCurtainCue();
        }
        store.setTransitionPhase('opening');
      }, holdCardMs);
      timersRef.current = [id];
    } else if (transitionPhase === 'opening') {
      const id = window.setTimeout(() => {
        useGameStore.getState().setTransitionPhase('none');
      }, openMs);
      timersRef.current = [id];
    }

    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, [transitionPhase, transitionTargetAct, reducedMotion, audioEngine]);

  if (transitionPhase === 'none' || transitionTargetAct === null) {
    return null;
  }

  const stage = getStageByAct(transitionTargetAct);
  const isClosed = transitionPhase === 'closing' || transitionPhase === 'card';
  const showCard = transitionPhase === 'card';
  const panelTransition = reducedMotion
    ? 'opacity 200ms ease'
    : `transform ${transitionPhase === 'closing' ? 400 : 580}ms ${MOTION_TOKENS.curtainEase}`;

  return (
    <div
      data-testid="act-transition-curtain"
      data-phase={transitionPhase}
      data-target-act={stage.actIndex}
      className={`fixed inset-0 z-50 overflow-hidden select-none ${
        transitionPhase === 'opening' ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Left curtain panel */}
      <div
        className="curtain-panel-left absolute inset-y-0 left-0 w-1/2"
        style={{
          transform: !reducedMotion ? (isClosed ? 'translateX(0%)' : 'translateX(-105%)') : 'translateX(0%)',
          opacity: reducedMotion ? (isClosed ? 1 : 0) : 1,
          transition: panelTransition,
        }}
      >
        <div className="pointer-events-none absolute inset-y-0 right-0 w-[1.5px] bg-gradient-to-b from-[#7d5d31]/55 via-[#d4a259]/32 to-[#7d5d31]/55" />
      </div>

      {/* Right curtain panel */}
      <div
        className="curtain-panel-right absolute inset-y-0 right-0 w-1/2"
        style={{
          transform: !reducedMotion ? (isClosed ? 'translateX(0%)' : 'translateX(105%)') : 'translateX(0%)',
          opacity: reducedMotion ? (isClosed ? 1 : 0) : 1,
          transition: panelTransition,
        }}
      >
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[1.5px] bg-gradient-to-b from-[#7d5d31]/55 via-[#d4a259]/32 to-[#7d5d31]/55" />
      </div>

      {/* Intermission Playbill card */}
      <div
        className="relative z-10 flex h-full w-full items-center justify-center px-6"
        style={{
          opacity: showCard ? 1 : 0,
          transform: reducedMotion || showCard ? 'translateY(0px)' : 'translateY(8px)',
          transition: 'opacity 220ms ease, transform 240ms ease',
        }}
      >
        <div className="playbill-card w-full max-w-sm px-7 py-6 text-center">
          <p
            className="font-mono-tabular uppercase tracking-[0.2em] text-[#9e2a2b]"
            style={{ fontSize: 'var(--text-micro)' }}
          >
            Act {stage.roman}
          </p>
          <h2
            className="font-display mt-1.5 font-bold text-[#1a1822]"
            style={{ fontSize: 'var(--text-act)', lineHeight: 1.15 }}
          >
            {stage.title}
          </h2>
          <div className="mx-auto mt-2.5 flex w-24 items-center">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#7d5d31]/65" />
            <span className="mx-1.5 h-1.5 w-1.5 rotate-45 bg-[#d4a259]" />
            <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#7d5d31]/65" />
          </div>
          <p
            className="mt-2.5 text-[#534d5e]"
            style={{ fontSize: 'var(--text-body)', lineHeight: 1.45 }}
          >
            {stage.subtitle}
          </p>
        </div>
      </div>
    </div>
  );
}
