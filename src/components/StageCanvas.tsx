import { useEffect, useRef, type MutableRefObject } from 'react';
import { AssetLoader } from '../engine/AssetLoader';
import { GameLoop } from '../engine/GameLoop';
import { InputManager } from '../engine/InputManager';
import type { VirtualInputController } from './TouchControls';
import {
  computeAimAngle,
  createInitialLanternState,
  lerpAngleRad,
  stepLanternOil,
  stepVellumRunes,
  updateBraziersAndProximity,
} from '../engine/Lighting';
import { PaperBaker } from '../engine/PaperBaker';
import { createInitialPlayer, stepPlayerPhysics } from '../engine/Physics';
import { Renderer } from '../engine/Renderer';
import {
  STAGECRAFT_CONSTANTS,
  createCheckpoint,
  createRespawnTransition,
  findNearbyPullTab,
  getPullTabPlatforms,
  getSolidVellumBridgePlatforms,
  hitTestPullTabRing,
  isExitArchUnlocked,
  isPlayerAtExitArch,
  isPointInAnyCastShadow,
  stepPullTabs,
  stepRespawnTransition,
  stepShadowMoths,
  stepVellumBridges,
  togglePullTab,
  triggerRespawn,
  updateActiveCheckpoint,
} from '../engine/Stagecraft';
import { computeCourierLanternWorldPos } from '../engine/courierRenderer';
import type { AudioEngine } from '../engine/AudioEngine';
import { ACT_COUNT, getStageByAct, type StageDefinition } from '../stages';
import { computeLayerParallaxOffset, type Point2D } from '../engine/paperMath';
import { useGameStore } from '../store/gameStore';
import {
  PAPER_TOKENS,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  computeStageViewport,
  type StageViewport,
} from '../tokens/canvasTokens';

export interface StageCanvasProps {
  audioEngine?: AudioEngine | null;
  inputControllerRef?: MutableRefObject<VirtualInputController | null>;
  onCanvasReady?: (canvas: HTMLCanvasElement, viewport: StageViewport) => void;
  onViewportChange?: (viewport: StageViewport) => void;
}

function shouldAutostartFromUrl(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}

export function StageCanvas({
  audioEngine,
  inputControllerRef,
  onCanvasReady,
  onViewportChange,
}: StageCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const grainOverlayRef = useRef<HTMLDivElement | null>(null);
  const readyFiredRef = useRef(false);
  const onCanvasReadyRef = useRef(onCanvasReady);
  const onViewportChangeRef = useRef(onViewportChange);
  const audioEngineRef = useRef(audioEngine);
  const inputControllerPropRef = useRef(inputControllerRef);
  const viewportRef = useRef<StageViewport>(computeStageViewport(STAGE_WIDTH, STAGE_HEIGHT, 1));

  onCanvasReadyRef.current = onCanvasReady;
  onViewportChangeRef.current = onViewportChange;
  audioEngineRef.current = audioEngine;
  inputControllerPropRef.current = inputControllerRef;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const grainOverlay = grainOverlayRef.current;
    if (!container || !canvas) {
      return;
    }

    const store = useGameStore.getState();
    store.setBootError(null);

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      store.setBootError('Canvas 2D context is unavailable in this browser.');
      return;
    }

    const applySize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const viewport = computeStageViewport(rect.width, rect.height, dpr);
      viewportRef.current = viewport;

      if (viewport.backingWidth <= 0 || viewport.backingHeight <= 0) {
        return;
      }

      if (canvas.width !== viewport.backingWidth || canvas.height !== viewport.backingHeight) {
        canvas.width = viewport.backingWidth;
        canvas.height = viewport.backingHeight;
      }

      canvas.style.width = `${viewport.cssWidth}px`;
      canvas.style.height = `${viewport.cssHeight}px`;
      if (grainOverlay) {
        grainOverlay.style.width = `${viewport.cssWidth}px`;
        grainOverlay.style.height = `${viewport.cssHeight}px`;
      }

      onViewportChangeRef.current?.(viewport);

      if (!readyFiredRef.current) {
        readyFiredRef.current = true;
        onCanvasReadyRef.current?.(canvas, viewport);
      }
    };

    // Paint static dark void immediately during initial boot
    applySize();
    ctx.fillStyle = '#090b14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const baker = new PaperBaker();
    const loader = new AssetLoader();
    const inputManager = new InputManager();
    const detachInput = inputManager.attach(canvas);
    if (inputControllerPropRef.current) {
      inputControllerPropRef.current.current = {
        setVirtualKey: (key, down) => inputManager.setVirtualKey(key, down),
        triggerVirtualKey: (key) => inputManager.triggerVirtualKey(key),
      };
    }

    let activeStage: StageDefinition = getStageByAct(useGameStore.getState().actIndex);
    const player = createInitialPlayer(activeStage.bounds);
    const lantern = createInitialLanternState();
    lantern.oilPercent = activeStage.initialOilPercent;
    let braziers = activeStage.createBraziers();
    let runes = activeStage.createRunes();
    let pullTabs = activeStage.createPullTabs();
    let vellumBridges = activeStage.createVellumBridges();
    let moths = activeStage.createShadowMoths();
    const checkpoint = createCheckpoint(
      activeStage.bounds.spawnX,
      activeStage.bounds.spawnY,
      activeStage.bounds.spawnZ,
    );
    const respawn = createRespawnTransition();
    let lastReplayToken = useGameStore.getState().replayToken;
    let lastSyncedLayer = player.zLayer;
    let lastSyncedOil = Math.round(lantern.oilPercent);
    let lastSyncedPrompt: string | null = null;
    let nearbyPullTabId: string | null = null;
    let playerHidden = false;
    let exitUnlocked = false;
    let playerAtExit = false;
    let mothsDazzled = 0;
    let lastLitBrazierCount = braziers.filter((b) => b.lit).length;
    let lastDazzledCount = 0;
    let lastFootstepPhase = -1;
    let activePlatforms = [...activeStage.platforms, ...getPullTabPlatforms(pullTabs)];
    let renderer: Renderer | null = null;
    let loop: GameLoop | null = null;
    let disposed = false;

    const resetStageWorld = (nextActIndex: number, rebakeCutouts: boolean) => {
      const nextStage = getStageByAct(nextActIndex);
      activeStage = nextStage;

      if (rebakeCutouts && renderer) {
        baker.clearCutouts();
        const specs = nextStage.buildCutoutSpecs();
        const baked = specs.map((spec) => baker.bake(spec));
        renderer.replaceStage(baked, nextStage.sky, nextStage.lanternPosts);
        canvas.dataset.cutouts = String(renderer.getCutoutCount());
        canvas.dataset.memoryMb = (renderer.getMemoryBytes() / (1024 * 1024)).toFixed(2);
      }

      const fresh = createInitialPlayer(nextStage.bounds);
      Object.assign(player, fresh);
      const freshLantern = createInitialLanternState();
      freshLantern.oilPercent = nextStage.initialOilPercent;
      Object.assign(lantern, freshLantern);
      braziers = nextStage.createBraziers();
      runes = nextStage.createRunes();
      pullTabs = nextStage.createPullTabs();
      vellumBridges = nextStage.createVellumBridges();
      moths = nextStage.createShadowMoths();
      checkpoint.x = nextStage.bounds.spawnX;
      checkpoint.y = nextStage.bounds.spawnY;
      checkpoint.zLayer = nextStage.bounds.spawnZ;
      checkpoint.brazierId = null;
      respawn.active = false;
      respawn.elapsedMs = 0;
      respawn.midpointApplied = false;
      respawn.fadeAlpha = 0;
      respawn.invulnMs = 0;
      respawn.cause = null;
      respawn.deaths = 0;
      nearbyPullTabId = null;
      playerHidden = false;
      exitUnlocked = false;
      playerAtExit = false;
      mothsDazzled = 0;
      lastLitBrazierCount = braziers.filter((b) => b.lit).length;
      lastDazzledCount = 0;
      lastFootstepPhase = -1;
      activePlatforms = [...nextStage.platforms, ...getPullTabPlatforms(pullTabs)];
      inputManager.clear();
      audioEngineRef.current?.setActiveLayer(player.zLayer);
      useGameStore.getState().setActiveLayer(player.zLayer);
      useGameStore.getState().setOilPercent(Math.round(lantern.oilPercent));
      useGameStore.getState().setLitBraziers(lastLitBrazierCount);
      useGameStore.getState().setPromptLabel(null);
      lastSyncedLayer = player.zLayer;
      lastSyncedOil = Math.round(lantern.oilPercent);
      lastSyncedPrompt = null;
    };

    // Smooth mouse-tilt parallax & lantern bloom targets driven outside React
    let tiltX = 0;
    let tiltY = 0;
    let lanternScale = shouldAutostartFromUrl() ? 1.0 : 0.3;
    let lastMetricSyncSec = -1;

    const datasetCache: Record<string, string> = {};
    const shadowLightsScratch: Point2D[] = [];

    const setDataset = (key: string, value: string) => {
      if (datasetCache[key] !== value) {
        datasetCache[key] = value;
        canvas.dataset[key] = value;
      }
    };

    const syncPlayerDataAttributes = () => {
      const s = useGameStore.getState();
      let litCount = 0;
      for (let i = 0; i < braziers.length; i += 1) {
        if (braziers[i].lit) litCount += 1;
      }
      let revealedRuneCount = 0;
      for (let i = 0; i < runes.length; i += 1) {
        if (runes[i].revealAlpha > 0.35) revealedRuneCount += 1;
      }
      let pullTabOpen = false;
      for (let i = 0; i < pullTabs.length; i += 1) {
        if (pullTabs[i].targetProgress === 1) {
          pullTabOpen = true;
          break;
        }
      }
      let solidBridgeCount = 0;
      for (let i = 0; i < vellumBridges.length; i += 1) {
        if (vellumBridges[i].solid) solidBridgeCount += 1;
      }

      setDataset('actIndex', String(activeStage.actIndex));
      setDataset('actTitle', activeStage.title);
      setDataset('unlockedAct', String(s.unlockedAct));
      setDataset('curtainCall', String(s.curtainCallOpen));
      setDataset('pullTabCount', String(pullTabs.length));
      setDataset('playerX', player.x.toFixed(1));
      setDataset('playerY', player.y.toFixed(1));
      setDataset('zLayer', String(player.zLayer));
      setDataset('grounded', String(player.grounded));
      setDataset('cameraX', player.cameraX.toFixed(1));
      setDataset('oilPercent', String(Math.round(lantern.oilPercent)));
      setDataset('focusing', String(lantern.focusing));
      setDataset('aimDeg', String(Math.round((lantern.aimAngleRad * 180) / Math.PI)));
      setDataset('litBraziers', String(litCount));
      setDataset('revealedRunes', String(revealedRuneCount));
      setDataset('pullTabOpen', String(pullTabOpen));
      setDataset('pullTabProgress', (pullTabs[0]?.progress ?? 0).toFixed(2));
      setDataset('activeVellumBridges', String(solidBridgeCount));
      setDataset('mothCount', String(moths.length));
      setDataset('mothsDazzled', String(mothsDazzled));
      setDataset('playerHidden', String(playerHidden));
      setDataset('deaths', String(respawn.deaths));
      setDataset('checkpointX', checkpoint.x.toFixed(1));
      setDataset('checkpointZ', String(checkpoint.zLayer));
      setDataset('resetFade', respawn.fadeAlpha.toFixed(2));
      setDataset('exitOpen', String(exitUnlocked));
      setDataset('actComplete', String(s.actComplete));
      setDataset('audioUnlocked', String(audioEngineRef.current?.isUnlocked() ?? false));
      setDataset('audioLowPassHz', String(audioEngineRef.current?.getLowPassHz() ?? 14000));
      setDataset('audioMuted', String(audioEngineRef.current?.isMuted() ?? s.muted));
      setDataset('sfxCount', String(audioEngineRef.current?.getPlayedCount() ?? 0));
    };

    const observer = new ResizeObserver(() => {
      applySize();
    });
    observer.observe(container);

    let dprQuery: MediaQueryList | null = null;
    const handleDprChange = () => applySize();
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      dprQuery.addEventListener?.('change', handleDprChange);
    }

    const specs = activeStage.buildCutoutSpecs();
    void loader
      .run({
        baker,
        specs,
        prepareAudio: () => audioEngineRef.current?.prepare() ?? false,
        warmUp: (bakedCutouts) => {
          const grainTile = baker.getGrainTile();
          if (grainOverlay && grainTile instanceof HTMLCanvasElement) {
            grainOverlay.style.backgroundImage = `url(${grainTile.toDataURL('image/png')})`;
            grainOverlay.style.backgroundSize = `${PAPER_TOKENS.grainTileSize}px ${PAPER_TOKENS.grainTileSize}px`;
            grainOverlay.style.opacity = String(PAPER_TOKENS.grainOpacity * 1.45);
          }

          renderer = new Renderer(baker, bakedCutouts, {
            useExternalGrainOverlay: Boolean(grainOverlay),
            skyTheme: activeStage.sky,
            lanternPosts: activeStage.lanternPosts,
          });

          canvas.dataset.layers = '4';
          canvas.dataset.cutouts = String(renderer.getCutoutCount());
          canvas.dataset.memoryMb = (renderer.getMemoryBytes() / (1024 * 1024)).toFixed(2);

          // Single silent warm-up render pass so textures are decoded before reveal
          renderer.render(ctx, viewportRef.current, {
            tiltX: 0,
            tiltY: 0,
            cameraX: player.cameraX,
            cameraY: 0,
            timeSec: 0,
            reducedMotion: useGameStore.getState().reducedMotion,
            lanternScale,
            player,
            platforms: activePlatforms,
            lantern,
            braziers,
            runes,
            shadowCasters: activeStage.shadowCasters,
            pullTabs,
            nearbyPullTabId,
            vellumBridges,
            moths,
            exitArch: activeStage.exitArch,
            exitUnlocked,
            playerAtExit,
            playerHidden,
            invulnerable: false,
            respawnFadeAlpha: 0,
          });
          syncPlayerDataAttributes();
        },
        onProgress: (percent, status) => {
          if (!disposed) {
            useGameStore.getState().setLoadProgress(percent, status);
          }
        },
      })
      .then((result) => {
        if (disposed || !result || !renderer) {
          return;
        }

        const activeRenderer = renderer;
        const autostart = shouldAutostartFromUrl();
        lanternScale = autostart ? 1.0 : 0.3;
        useGameStore.getState().setActiveLayer(player.zLayer);
        useGameStore.getState().setOilPercent(Math.round(lantern.oilPercent));
        useGameStore.getState().setLitBraziers(lastLitBrazierCount);
        audioEngineRef.current?.setActiveLayer(player.zLayer);

        let needsStaticDraw = true;
        let simElapsedSec = 0;

        loop = new GameLoop({
          update: (fixedDt) => {
            const state = useGameStore.getState();

            const actChanged = state.actIndex !== activeStage.actIndex;
            if (actChanged || state.replayToken !== lastReplayToken) {
              lastReplayToken = state.replayToken;
              resetStageWorld(state.actIndex, actChanged);
              needsStaticDraw = true;
            }

            const isHiddenBehindCurtain =
              state.lifecycle === 'BOOTING' || state.lifecycle === 'CURTAIN_READY';
            if (isHiddenBehindCurtain) {
              inputManager.setEnabled(false);
              return;
            }

            simElapsedSec += fixedDt;
            const isPlaying =
              state.lifecycle === 'ACT_PLAYING' &&
              !state.actComplete &&
              !state.curtainCallOpen &&
              state.transitionPhase === 'none';
            inputManager.setEnabled(isPlaying);

            const targetTilt = inputManager.getNormalizedTilt();
            const damp = 1 - Math.exp(-8 * fixedDt);
            tiltX += (targetTilt.tiltX - tiltX) * damp;
            tiltY += (targetTilt.tiltY - tiltY) * damp;

            const targetLantern = 1.0;
            const lanternDamp = 1 - Math.exp(-4.2 * fixedDt);
            lanternScale += (targetLantern - lanternScale) * lanternDamp;

            // Advance spring-driven pull-tabs even during brief fades so they settle smoothly
            stepPullTabs(pullTabs, fixedDt);

            if (!isPlaying) {
              return;
            }

            // Handle active 400ms fade-to-curtain respawn sequence
            const isRespawning = stepRespawnTransition(
              respawn,
              player,
              checkpoint,
              () => {
                lantern.oilPercent = Math.max(
                  lantern.oilPercent,
                  STAGECRAFT_CONSTANTS.respawnMinOilPercent,
                );
                lantern.focusing = false;
                for (const m of moths) {
                  m.dazzledMs = 0;
                  m.repelVx = 0;
                }
                inputManager.clear();
              },
              fixedDt,
            );
            if (isRespawning) {
              return;
            }

            const input = inputManager.step(fixedDt);

            // Check pull-tab ring pointer click
            let consumedClickAsTab = false;
            if (input.clickPoint) {
              const clickPt = input.clickPoint;
              const clickedTab = hitTestPullTabRing(pullTabs, (zLayer) => {
                const off = computeLayerParallaxOffset(
                  zLayer,
                  tiltX,
                  tiltY,
                  player.cameraX,
                  0,
                  state.reducedMotion,
                );
                return { x: clickPt.x - off.x, y: clickPt.y - off.y };
              });
              if (clickedTab) {
                togglePullTab(clickedTab);
                audioEngineRef.current?.playPullTab(clickedTab.targetProgress === 1);
                consumedClickAsTab = true;
              }
            }

            // Check nearby pull-tab interaction with 'E' (suppresses Z-hop on that press)
            const nearbyTab = findNearbyPullTab(pullTabs, player.x, player.y, player.zLayer);
            nearbyPullTabId = nearbyTab?.id ?? null;

            exitUnlocked = isExitArchUnlocked(activeStage.exitArch, braziers);
            playerAtExit = isPlayerAtExitArch(
              activeStage.exitArch,
              player.x,
              player.y,
              player.zLayer,
            );

            let physicsInput = input;
            if (input.interactPressed) {
              if (nearbyTab) {
                togglePullTab(nearbyTab);
                audioEngineRef.current?.playPullTab(nearbyTab.targetProgress === 1);
                physicsInput = { ...input, zHopDelta: 0 };
              } else if (playerAtExit && exitUnlocked) {
                audioEngineRef.current?.playExitChime();
                if (activeStage.actIndex < ACT_COUNT) {
                  state.unlockAct(activeStage.actIndex + 1);
                  state.setActComplete(true);
                } else {
                  state.setCurtainCallOpen(true);
                  state.setActComplete(true);
                }
                return;
              }
            }

            // Rebuild live solid platforms from static decks + pull-tab bridges + solid vellum bridges
            activePlatforms = [
              ...activeStage.platforms,
              ...getPullTabPlatforms(pullTabs),
              ...getSolidVellumBridgePlatforms(vellumBridges),
            ];

            // Capture fall-out condition so we use the 400ms curtain fade instead of hard snap
            const stepRes = stepPlayerPhysics(
              player,
              physicsInput,
              activePlatforms,
              { ...activeStage.bounds, fallResetY: activeStage.bounds.fallResetY + 240 },
              fixedDt,
              () => inputManager.consumeJumpBuffer(),
            );
            if (stepRes.hoppedToLayer !== null) {
              audioEngineRef.current?.playZHop(stepRes.hoppedToLayer);
            }
            if (stepRes.landed) {
              audioEngineRef.current?.playLand();
            }
            if (player.grounded && Math.abs(player.vx) > 25) {
              const phase = Math.floor(player.walkCycleSec * 2);
              if (phase !== lastFootstepPhase) {
                lastFootstepPhase = phase;
                audioEngineRef.current?.playFootstep();
              }
            } else {
              lastFootstepPhase = -1;
            }

            if (player.y > activeStage.bounds.fallResetY) {
              if (triggerRespawn(respawn, 'fall')) {
                audioEngineRef.current?.playRespawnCue();
              }
              return;
            }

            if (player.zLayer !== lastSyncedLayer) {
              lastSyncedLayer = player.zLayer;
              audioEngineRef.current?.setActiveLayer(player.zLayer);
              state.setActiveLayer(player.zLayer);
            }

            // Compute screen-aligned lantern origin for exact pointer aiming
            const layerOff = computeLayerParallaxOffset(
              player.zLayer,
              tiltX,
              tiltY,
              player.cameraX,
              0,
              state.reducedMotion,
            );
            const lanternWorld = computeCourierLanternWorldPos(player);
            const targetWorldX = input.pointerActive
              ? input.pointerX - layerOff.x
              : lanternWorld.x + player.facing * 200;
            const targetWorldY = input.pointerActive
              ? input.pointerY - layerOff.y
              : lanternWorld.y - 34;

            const desiredAngle = computeAimAngle(
              lanternWorld.x,
              lanternWorld.y,
              targetWorldX,
              targetWorldY,
              player.facing,
              input.aimKeyDir,
            );
            const aimDamp = 1 - Math.exp(-16 * fixedDt);
            lantern.aimAngleRad = lerpAngleRad(lantern.aimAngleRad, desiredAngle, aimDamp);

            const prevLitCount = lastLitBrazierCount;
            const nearLitBrazier = updateBraziersAndProximity(
              braziers,
              player.x,
              player.y,
              player.zLayer,
              lanternWorld.x,
              lanternWorld.y,
              lantern.aimAngleRad,
              lantern.focusing,
            );
            const nextLitCount = braziers.filter((b) => b.lit).length;
            if (nextLitCount !== prevLitCount) {
              lastLitBrazierCount = nextLitCount;
              state.setLitBraziers(nextLitCount);
              if (nextLitCount > prevLitCount) {
                audioEngineRef.current?.playBrazierIgnite();
              }
            }

            // Update checkpoint whenever courier visits a lit wax-seal brazier
            updateActiveCheckpoint(checkpoint, braziers, player.x, player.y, player.zLayer);

            const wantsFocus = input.focusHeld && !consumedClickAsTab;
            stepLanternOil(lantern, wantsFocus, nearLitBrazier, fixedDt);

            stepVellumRunes(
              runes,
              lanternWorld.x,
              lanternWorld.y,
              lantern.aimAngleRad,
              lantern.focusing,
              lantern.oilPercent,
              fixedDt,
            );

            stepVellumBridges(
              vellumBridges,
              lanternWorld.x,
              lanternWorld.y,
              lantern.aimAngleRad,
              lantern.focusing,
              lantern.oilPercent,
              fixedDt,
            );

            // Determine cast-shadow stealth against fixed stage lamps (posts + lit braziers)
            shadowLightsScratch.length = 0;
            for (let i = 0; i < activeStage.lanternPosts.length; i += 1) {
              shadowLightsScratch.push(activeStage.lanternPosts[i]);
            }
            for (let i = 0; i < braziers.length; i += 1) {
              const b = braziers[i];
              if (b.lit) {
                shadowLightsScratch.push({ x: b.x, y: b.y - 24 });
              }
            }
            playerHidden = isPointInAnyCastShadow(
              player.x,
              player.y - player.height * 0.5,
              player.zLayer,
              activeStage.shadowCasters,
              shadowLightsScratch,
            );

            const mothResult = stepShadowMoths(
              moths,
              player,
              playerHidden,
              respawn.invulnMs > 0,
              lanternWorld.x,
              lanternWorld.y,
              lantern.aimAngleRad,
              lantern.focusing,
              lantern.oilPercent,
              simElapsedSec,
              state.reducedMotion,
              fixedDt,
            );
            if (mothResult.dazzledCount > lastDazzledCount) {
              audioEngineRef.current?.playMothDazzle();
            }
            lastDazzledCount = mothResult.dazzledCount;
            mothsDazzled = mothResult.dazzledCount;

            if (mothResult.hitPlayer) {
              if (triggerRespawn(respawn, 'moth')) {
                audioEngineRef.current?.playRespawnCue();
              }
            }

            // Also sync contextual prompt label cleanly to store
            let nextPrompt: string | null = null;
            if (nearbyTab) {
              nextPrompt =
                nearbyTab.targetProgress === 1
                  ? 'E · Retract'
                  : `E · Pull ${nearbyTab.label}`;
            } else if (playerAtExit) {
              nextPrompt = exitUnlocked ? 'E · Enter Arch' : activeStage.climaxLabel;
            }
            if (nextPrompt !== lastSyncedPrompt) {
              lastSyncedPrompt = nextPrompt;
              state.setPromptLabel(nextPrompt);
            }

            const roundedOil = Math.round(lantern.oilPercent);
            if (roundedOil !== lastSyncedOil) {
              lastSyncedOil = roundedOil;
              state.setOilPercent(roundedOil);
            }
          },
          render: (_alpha, stats) => {
            const state = useGameStore.getState();
            const isHiddenBehindCurtain =
              state.lifecycle === 'BOOTING' || state.lifecycle === 'CURTAIN_READY';
            if (isHiddenBehindCurtain && !needsStaticDraw) {
              return;
            }
            needsStaticDraw = false;

            activeRenderer.render(ctx, viewportRef.current, {
              tiltX,
              tiltY,
              cameraX: player.cameraX,
              cameraY: 0,
              timeSec: stats.elapsedSec,
              reducedMotion: state.reducedMotion,
              lanternScale,
              player,
              platforms: activePlatforms,
              lantern,
              braziers,
              runes,
              shadowCasters: activeStage.shadowCasters,
              pullTabs,
              nearbyPullTabId,
              vellumBridges,
              moths,
              exitArch: activeStage.exitArch,
              exitUnlocked,
              playerAtExit,
              playerHidden,
              invulnerable: respawn.invulnMs > 0,
              respawnFadeAlpha: respawn.fadeAlpha,
            });
            syncPlayerDataAttributes();

            if (stats.elapsedSec - lastMetricSyncSec >= 0.5) {
              lastMetricSyncSec = stats.elapsedSec;
              canvas.dataset.frameMs = stats.avgFrameMs.toFixed(2);
              canvas.dataset.fps = String(stats.fps);
            }
          },
        });

        loop.start();
        useGameStore.getState().setLifecycle(autostart ? 'ACT_PLAYING' : 'CURTAIN_READY');
      })
      .catch((error: unknown) => {
        if (disposed) {
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Unable to prepare the paper stage.';
        useGameStore.getState().setBootError(message);
      });

    return () => {
      disposed = true;
      loader.abort();
      loop?.stop();
      if (inputControllerPropRef.current) {
        inputControllerPropRef.current.current = null;
      }
      detachInput();
      observer.disconnect();
      dprQuery?.removeEventListener?.('change', handleDprChange);
      if (renderer) {
        renderer.dispose();
      } else {
        baker.clear();
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="stage-container"
      className="relative flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#090b14]"
    >
      <canvas
        ref={canvasRef}
        data-testid="stage-canvas"
        aria-label="Moth & Vellum cut-paper stage diorama"
        className="block shrink-0"
      />
      <div
        ref={grainOverlayRef}
        aria-hidden="true"
        className="pointer-events-none absolute bg-repeat"
      />
    </div>
  );
}
