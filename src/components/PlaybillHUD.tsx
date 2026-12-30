import { useEffect, useRef, useState } from 'react';
import { Flame, Pause } from 'lucide-react';
import { ACTS, getStageByAct } from '../stages';
import { useGameStore } from '../store/gameStore';
import type { PlayableZLayer } from '../tokens/canvasTokens';

export interface ActMeta {
  readonly index: number;
  readonly roman: string;
  readonly title: string;
  readonly subtitle: string;
}

export const ACT_LIST: ReadonlyArray<ActMeta> = ACTS.map((stage) => ({
  index: stage.actIndex,
  roman: stage.roman,
  title: stage.title,
  subtitle: stage.subtitle,
}));

const DEPTH_PLANES: ReadonlyArray<{ layer: PlayableZLayer; label: string }> = [
  { layer: 0, label: 'Far' },
  { layer: 1, label: 'Mid' },
  { layer: 2, label: 'Front' },
];

export function getActMeta(actIndex: number): ActMeta {
  const stage = getStageByAct(actIndex);
  return {
    index: stage.actIndex,
    roman: stage.roman,
    title: stage.title,
    subtitle: stage.subtitle,
  };
}

/**
 * Compact inline brass lantern mark for the corner oil gauge.
 */
function BrassLanternIcon({ lowOil }: { lowOil: boolean }) {
  return (
    <svg
      width="16"
      height="20"
      viewBox="0 0 16 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M5.5 3.5C5.5 2.1 6.6 1 8 1C9.4 1 10.5 2.1 10.5 3.5" stroke="#d4a259" strokeWidth="1.2" />
      <path d="M3.5 5H12.5L11.5 6.5H4.5L3.5 5Z" fill="#d4a259" />
      <rect x="4" y="6.5" width="8" height="8" rx="0.5" fill="#18131d" stroke="#d4a259" strokeWidth="1.1" />
      <path
        d="M8 8.2C9.2 9.8 9.6 11.2 9.2 12.4C8.9 13.1 8.5 13.4 8 13.4C7.5 13.4 7.1 13.1 6.8 12.4C6.4 11.2 6.8 9.8 8 8.2Z"
        fill={lowOil ? '#c85a32' : '#f6b44c'}
      />
      <circle cx="8" cy="11.6" r="1.1" fill="#fff4d2" />
      <path d="M3.5 14.5H12.5L13.5 16.5H2.5L3.5 14.5Z" fill="#d4a259" />
      <rect x="4.5" y="16.5" width="7" height="1.5" fill="#7d5d31" />
    </svg>
  );
}

/**
 * Diegetic, whisper-quiet Playbill HUD layered over the live stage canvas:
 * - Top-left: brass lantern oil gauge + intermission pause button (`Esc`)
 * - Top-right: 3 Z-plane depth pips + 3 wax-seal brazier pips
 * - Top-center: timed Act title banner on entry/restart
 * - Bottom-center: pinned vellum slip displaying contextual prompts
 */
export function PlaybillHUD() {
  const lifecycle = useGameStore((s) => s.lifecycle);
  const actComplete = useGameStore((s) => s.actComplete);
  const oilPercent = useGameStore((s) => s.oilPercent);
  const activeLayer = useGameStore((s) => s.activeLayer);
  const litBraziers = useGameStore((s) => s.litBraziers);
  const actIndex = useGameStore((s) => s.actIndex);
  const replayToken = useGameStore((s) => s.replayToken);
  const promptLabel = useGameStore((s) => s.promptLabel);
  const reducedMotion = useGameStore((s) => s.reducedMotion);
  const setLifecycle = useGameStore((s) => s.setLifecycle);

  const [bannerVisible, setBannerVisible] = useState(false);
  const announcedKeyRef = useRef<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (lifecycle !== 'ACT_PLAYING' || actComplete) {
      return;
    }

    const key = `${actIndex}:${replayToken}`;
    if (announcedKeyRef.current === key) {
      return;
    }
    announcedKeyRef.current = key;

    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }

    setBannerVisible(true);
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerVisible(false);
      bannerTimerRef.current = null;
    }, 2600);
  }, [lifecycle, actComplete, actIndex, replayToken]);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  if (lifecycle !== 'ACT_PLAYING' || actComplete) {
    return null;
  }

  const roundedOil = Math.round(oilPercent);
  const lowOil = roundedOil <= 20;
  const actMeta = getActMeta(actIndex);
  const requiredBraziers = getStageByAct(actIndex).exitArch.requiredBraziers;

  return (
    <div
      data-testid="playbill-hud"
      aria-label="Stage playbill HUD"
      className="pointer-events-none fixed inset-0 z-20 select-none"
    >
      {/* Top bar: Oil gauge + Pause (left), Depth & Brazier pips (right) */}
      <div className="flex items-start justify-between gap-4 px-5 pt-4 sm:px-6 sm:pt-5">
        {/* Top-left: Brass lamp oil gauge & Pause control */}
        <div className="flex items-center gap-2.5">
          <div
            data-testid="oil-gauge"
            data-low-oil={lowOil ? 'true' : 'false'}
            aria-label={`Lantern oil ${roundedOil} percent`}
            className="flex items-center gap-2.5 rounded-[2px] border border-[#d4a259]/35 bg-[#121118]/82 px-3 py-1.5 shadow-[0_6px_18px_rgba(5,6,12,0.5)] backdrop-blur-[2px]"
          >
            <BrassLanternIcon lowOil={lowOil} />
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#b8aec4]">
                  Oil
                </span>
                <span
                  data-testid="oil-percent-text"
                  className={`font-mono-tabular text-[11px] font-medium leading-none ${
                    lowOil ? 'text-[#c85a32]' : 'text-[#f4ede1]'
                  }`}
                >
                  {roundedOil}%
                </span>
              </div>
              <div className="h-1.5 w-24 overflow-hidden bg-[#f4ede1]/14 sm:w-28">
                <div
                  className={`h-full transition-[width,background-color] duration-150 ${
                    lowOil
                      ? reducedMotion
                        ? 'bg-[#c85a32]'
                        : 'animate-pulse bg-[#c85a32]'
                      : 'bg-[#f6b44c]'
                  }`}
                  style={{ width: `${roundedOil}%` }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="hud-pause-button"
            aria-label="Pause stage (Esc)"
            onClick={() => setLifecycle('PAUSED')}
            className="pointer-events-auto inline-flex h-[42px] w-[38px] cursor-pointer items-center justify-center rounded-[2px] border border-[#d4a259]/35 bg-[#121118]/82 text-[#d4a259] shadow-[0_6px_18px_rgba(5,6,12,0.5)] transition-colors hover:border-[#d4a259]/75 hover:bg-[#1e1a27]/90 hover:text-[#fff4d2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a259]"
          >
            <Pause className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Top-right: 3 Z-plane depth pips & 3 wax-seal brazier pips */}
        <div className="flex flex-col items-end gap-2">
          <div
            data-testid="depth-pips"
            data-active-layer={activeLayer}
            aria-label={`Stage plane: ${DEPTH_PLANES.find((p) => p.layer === activeLayer)?.label ?? 'Front'}`}
            className="flex items-center gap-3 rounded-[2px] border border-[#d4a259]/35 bg-[#121118]/82 px-3 py-1.5 shadow-[0_6px_18px_rgba(5,6,12,0.5)] backdrop-blur-[2px]"
          >
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#b8aec4]">
              Plane
            </span>
            <div className="flex items-center gap-2">
              {DEPTH_PLANES.map((plane) => {
                const isActive = plane.layer === activeLayer;
                return (
                  <span
                    key={plane.layer}
                    data-testid={`depth-pip-${plane.layer}`}
                    data-active={isActive ? 'true' : 'false'}
                    title={`${plane.label} Plane`}
                    className={`inline-block rounded-full transition-all duration-150 ${
                      isActive
                        ? 'h-2.5 w-2.5 bg-[#f6b44c] shadow-[0_0_8px_rgba(246,180,76,0.9)] ring-1 ring-[#fff4d2]'
                        : 'h-2 w-2 bg-[#f4ede1]/20 ring-1 ring-[#d4a259]/35'
                    }`}
                  />
                );
              })}
            </div>
            <span className="font-mono-tabular w-10 text-right text-[10px] uppercase tracking-[0.08em] text-[#f4ede1]">
              {DEPTH_PLANES.find((p) => p.layer === activeLayer)?.label}
            </span>
          </div>

          <div
            data-testid="brazier-pips"
            data-lit-braziers={litBraziers}
            aria-label={`Braziers lit: ${litBraziers} of ${requiredBraziers}`}
            className="flex items-center gap-2 rounded-[2px] border border-[#d4a259]/28 bg-[#121118]/78 px-2.5 py-1 shadow-[0_4px_14px_rgba(5,6,12,0.45)]"
          >
            <Flame
              className={`h-3 w-3 ${litBraziers >= requiredBraziers ? 'text-[#f6b44c]' : 'text-[#9e2a2b]'}`}
              aria-hidden="true"
            />
            <div className="flex items-center gap-1.5">
              {Array.from({ length: requiredBraziers }, (_, idx) => {
                const lit = idx < litBraziers;
                return (
                  <span
                    key={idx}
                    className={`inline-block h-2 w-2 rounded-full transition-all duration-200 ${
                      lit
                        ? 'bg-[#f6b44c] shadow-[0_0_6px_rgba(246,180,76,0.8)] ring-1 ring-[#9e2a2b]/60'
                        : 'bg-[#9e2a2b]/35 ring-1 ring-[#9e2a2b]/70'
                    }`}
                  />
                );
              })}
            </div>
            <span className="font-mono-tabular text-[10px] tracking-[0.1em] text-[#b8aec4]">
              {litBraziers}/{requiredBraziers}
            </span>
          </div>
        </div>
      </div>

      {/* Top-center: Timed Act Entry Banner */}
      <div
        data-testid="act-banner"
        data-visible={bannerVisible ? 'true' : 'false'}
        aria-live="polite"
        className={`absolute top-16 left-1/2 -translate-x-1/2 px-4 sm:top-5 ${
          reducedMotion ? 'transition-opacity duration-150' : 'transition-all duration-500 ease-out'
        } ${
          bannerVisible
            ? 'translate-y-0 opacity-100'
            : reducedMotion
              ? 'opacity-0'
              : '-translate-y-2 opacity-0'
        }`}
      >
        <div className="flex flex-col items-center rounded-[2px] border border-[#d4a259]/40 bg-[#121118]/86 px-6 py-2.5 text-center shadow-[0_10px_28px_rgba(5,6,12,0.62)] backdrop-blur-[2px]">
          <p
            className="font-mono-tabular uppercase tracking-[0.22em] text-[#d4a259]"
            style={{ fontSize: '10px' }}
          >
            Act {actMeta.roman}
          </p>
          <p className="font-display mt-0.5 text-xl font-bold tracking-[0.04em] text-[#f4ede1] sm:text-2xl">
            {actMeta.title}
          </p>
          <div className="mt-1.5 flex w-28 items-center">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4a259]/70" />
            <span className="mx-1.5 h-1 w-1 rotate-45 bg-[#d4a259]" />
            <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4a259]/70" />
          </div>
        </div>
      </div>

      {/* Bottom-center: Contextual diegetic vellum prompt slip */}
      {promptLabel && (
        <div
          data-testid="prompt-tag"
          aria-live="polite"
          className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4"
        >
          <div className="playbill-card relative flex items-center gap-2.5 px-4 py-1.5">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[#d4a259] ring-1 ring-[#7d5d31]"
            />
            <span className="font-mono-tabular text-xs font-medium tracking-[0.06em] text-[#1a1822]">
              {promptLabel}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
