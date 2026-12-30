/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { ActCompleteCard } from './components/ActCompleteCard';
import { ActTransitionCurtain } from './components/ActTransitionCurtain';
import { LandingCurtain } from './components/LandingCurtain';
import { PauseModal } from './components/PauseModal';
import { PlaybillHUD } from './components/PlaybillHUD';
import { StageCanvas } from './components/StageCanvas';
import { TouchControls, type VirtualInputController } from './components/TouchControls';
import { AudioEngine } from './engine/AudioEngine';
import { lifecycleToBodyState, useGameStore } from './store/gameStore';

export default function App() {
  const lifecycle = useGameStore((state) => state.lifecycle);
  const muted = useGameStore((state) => state.muted);
  const [audioEngine] = useState(() => new AudioEngine());
  const virtualInputRef = useRef<VirtualInputController | null>(null);

  useEffect(() => {
    document.body.dataset.state = lifecycleToBodyState(lifecycle);
    audioEngine.setPaused(lifecycle === 'PAUSED');
  }, [lifecycle, audioEngine]);

  useEffect(() => {
    audioEngine.setMuted(muted);
  }, [muted, audioEngine]);

  useEffect(() => {
    const detachAudioVis = audioEngine.attachVisibilityListener();
    const handleVisibilityPause = () => {
      if (document.hidden && useGameStore.getState().lifecycle === 'ACT_PLAYING') {
        useGameStore.getState().setLifecycle('PAUSED');
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityPause);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      const state = useGameStore.getState();
      if (state.actComplete || state.curtainCallOpen || state.transitionPhase !== 'none') {
        return;
      }
      if (state.lifecycle === 'ACT_PLAYING') {
        event.preventDefault();
        state.setLifecycle('PAUSED');
      } else if (state.lifecycle === 'PAUSED') {
        event.preventDefault();
        state.setLifecycle('ACT_PLAYING');
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      detachAudioVis();
      document.removeEventListener('visibilitychange', handleVisibilityPause);
      window.removeEventListener('keydown', handleKeyDown);
      audioEngine.dispose();
    };
  }, [audioEngine]);

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#090b14]">
      <StageCanvas audioEngine={audioEngine} inputControllerRef={virtualInputRef} />
      <PlaybillHUD />
      <TouchControls controllerRef={virtualInputRef} />
      <LandingCurtain audioEngine={audioEngine} />
      <PauseModal />
      <ActCompleteCard />
      <ActTransitionCurtain audioEngine={audioEngine} />
    </main>
  );
}
