import { useCallback, type PointerEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Flame,
  Hand,
  Space,
} from 'lucide-react';
import { useGameStore } from '../store/gameStore';

export interface VirtualInputController {
  setVirtualKey: (key: string, down: boolean) => void;
  triggerVirtualKey: (key: string) => void;
}

export interface TouchControlsProps {
  controllerRef: { readonly current: VirtualInputController | null };
}

const BTN_BASE =
  'pointer-events-auto touch-none select-none inline-flex items-center justify-center rounded-[2px] border border-[#d4a259]/45 bg-[#121118]/72 text-[#f4ede1] shadow-[0_6px_18px_rgba(5,6,12,0.5)] backdrop-blur-[2px] active:bg-[#d4a259]/30 active:border-[#f6b44c] active:text-[#fff4d2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a259]';

/**
 * Diegetic brass-and-vellum on-screen controls for touch devices and narrow viewports.
 * Feeds directly into the engine's InputManager without storing input state in React.
 */
export function TouchControls({ controllerRef }: TouchControlsProps) {
  const lifecycle = useGameStore((s) => s.lifecycle);
  const actComplete = useGameStore((s) => s.actComplete);
  const curtainCallOpen = useGameStore((s) => s.curtainCallOpen);
  const transitionPhase = useGameStore((s) => s.transitionPhase);

  const handleHoldDown = useCallback(
    (key: string) => (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Ignore capture failures on synthetic or unsupported pointer IDs
      }
      controllerRef.current?.setVirtualKey(key, true);
    },
    [controllerRef],
  );

  const handleHoldUp = useCallback(
    (key: string) => (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      controllerRef.current?.setVirtualKey(key, false);
    },
    [controllerRef],
  );

  const handleTap = useCallback(
    (key: string) => (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      controllerRef.current?.triggerVirtualKey(key);
    },
    [controllerRef],
  );

  const isPlaying =
    lifecycle === 'ACT_PLAYING' &&
    !actComplete &&
    !curtainCallOpen &&
    transitionPhase === 'none';

  if (!isPlaying) {
    return null;
  }

  return (
    <div
      data-testid="touch-controls"
      aria-label="Touch controls"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 px-4 pb-4 max-[767px]:flex md:hidden [@media(pointer:coarse)]:flex"
    >
      {/* Left cluster: Move left / right */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          data-testid="touch-left"
          aria-label="Move left"
          onPointerDown={handleHoldDown('a')}
          onPointerUp={handleHoldUp('a')}
          onPointerCancel={handleHoldUp('a')}
          onPointerLeave={handleHoldUp('a')}
          className={`${BTN_BASE} h-12 w-12`}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="touch-right"
          aria-label="Move right"
          onPointerDown={handleHoldDown('d')}
          onPointerUp={handleHoldUp('d')}
          onPointerCancel={handleHoldUp('d')}
          onPointerLeave={handleHoldUp('d')}
          className={`${BTN_BASE} h-12 w-12`}
        >
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Right cluster: Z-plane hops, Focus, Interact, Jump */}
      <div className="flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="touch-plane-back"
            aria-label="Hop to back plane"
            onPointerDown={handleTap('q')}
            className={`${BTN_BASE} h-10 px-2.5 text-[11px] font-medium`}
          >
            <ArrowUp className="mr-1 h-3.5 w-3.5 text-[#d4a259]" aria-hidden="true" />
            <span className="font-mono-tabular uppercase tracking-[0.06em]">Back</span>
          </button>
          <button
            type="button"
            data-testid="touch-plane-front"
            aria-label="Hop to front plane"
            onPointerDown={handleTap('arrowdown')}
            className={`${BTN_BASE} h-10 px-2.5 text-[11px] font-medium`}
          >
            <ArrowDown className="mr-1 h-3.5 w-3.5 text-[#d4a259]" aria-hidden="true" />
            <span className="font-mono-tabular uppercase tracking-[0.06em]">Front</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="touch-interact"
            aria-label="Pull tab or enter arch"
            onPointerDown={handleTap('e')}
            className={`${BTN_BASE} h-12 w-12`}
          >
            <Hand className="h-5 w-5 text-[#d4a259]" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="touch-focus"
            aria-label="Focus lantern beam"
            onPointerDown={handleHoldDown('shift')}
            onPointerUp={handleHoldUp('shift')}
            onPointerCancel={handleHoldUp('shift')}
            onPointerLeave={handleHoldUp('shift')}
            className={`${BTN_BASE} h-12 w-12`}
          >
            <Flame className="h-5 w-5 text-[#f6b44c]" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="touch-jump"
            aria-label="Jump"
            onPointerDown={handleHoldDown(' ')}
            onPointerUp={handleHoldUp(' ')}
            onPointerCancel={handleHoldUp(' ')}
            onPointerLeave={handleHoldUp(' ')}
            className={`${BTN_BASE} h-12 w-14 border-[#f6b44c]/55`}
          >
            <Space className="h-5 w-5 text-[#fff4d2]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
