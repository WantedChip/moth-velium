import { Z_PLANES, type PlayableZLayer } from '../tokens/canvasTokens';

export type FoleySampleSlot =
  | 'footstep'
  | 'land'
  | 'zhop'
  | 'pulley'
  | 'brazier'
  | 'mothDazzle'
  | 'respawn'
  | 'exitChime'
  | 'curtain';

export interface FoleyVariation {
  readonly playbackRate: number;
  readonly gainMul: number;
}

export const AUDIO_CONSTANTS = {
  minPlaybackRate: 0.92,
  maxPlaybackRate: 1.08,
  maxGainDbVariance: 1.5,
  filterRampTimeConstSec: 0.06,
  gainRampTimeConstSec: 0.04,
  droneBaseGain: 0.022,
  droneAirGain: 0.008,
  pausedAmbienceScale: 0.25,
} as const;

/**
 * Looks up the single-source-of-truth acoustic low-pass cutoff (Hz) for a playable Z-plane.
 */
export function getAudioLowPassHz(zLayer: PlayableZLayer): number {
  const hz = Z_PLANES[zLayer].audioLowPassHz;
  return hz ?? 14000;
}

/**
 * Converts a decibel offset to linear amplitude gain multiplier.
 */
export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Computes zero-repetition foley variation:
 * playbackRate in [0.92, 1.08] and gain within ±1.5 dB.
 */
export function randomizeFoleyVariation(rng: () => number = Math.random): FoleyVariation {
  const r1 = Math.max(0, Math.min(1, rng()));
  const r2 = Math.max(0, Math.min(1, rng()));
  const playbackRate =
    AUDIO_CONSTANTS.minPlaybackRate +
    r1 * (AUDIO_CONSTANTS.maxPlaybackRate - AUDIO_CONSTANTS.minPlaybackRate);
  const db = (r2 * 2 - 1) * AUDIO_CONSTANTS.maxGainDbVariance;
  return {
    playbackRate,
    gainMul: dbToGain(db),
  };
}

/**
 * Computes target master gain based on user mute, document visibility, and pause state.
 */
export function computeTargetMasterGain(muted: boolean, hidden: boolean): number {
  if (muted || hidden) {
    return 0;
  }
  return 1;
}

/**
 * Native Web Audio synthesizer & depth-coupled foley graph:
 * - `sfxBus` -> `zDepthLowPass (BiquadFilterNode)` -> `masterGain` -> `destination`
 * - `ambienceBus` -> `masterGain` -> `destination`
 *
 * Includes optional sample slots (`registerSample`) with procedural fallbacks
 * for cotton-paper footsteps, cardstock Z-hop thwips, wooden pulley creaks,
 * brazier ignition whooshes, moth dazzle flutters, curtain slide/bell, and
 * a warm low theatre room-tone drone.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private zDepthLowPass: BiquadFilterNode | null = null;
  private ambienceBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly sampleBuffers = new Map<FoleySampleSlot, AudioBuffer>();

  private droneNodes: AudioNode[] = [];
  private ambienceStarted = false;
  private unlocked = false;
  private muted = false;
  private paused = false;
  private hidden = false;
  private activeLayer: PlayableZLayer = 2;
  private playedCount = 0;

  /**
   * Initializes the AudioContext suspended on boot and generates a deterministic
   * cotton-paper noise buffer. Never throws or blocks boot.
   */
  prepare(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return false;
    }

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = computeTargetMasterGain(this.muted, this.hidden);
        this.masterGain.connect(this.ctx.destination);

        this.zDepthLowPass = this.ctx.createBiquadFilter();
        this.zDepthLowPass.type = 'lowpass';
        this.zDepthLowPass.frequency.value = getAudioLowPassHz(this.activeLayer);
        this.zDepthLowPass.Q.value = 0.8;
        this.zDepthLowPass.connect(this.masterGain);

        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = 1;
        this.sfxBus.connect(this.zDepthLowPass);

        this.ambienceBus = this.ctx.createGain();
        this.ambienceBus.gain.value = this.paused ? AUDIO_CONSTANTS.pausedAmbienceScale : 1;
        this.ambienceBus.connect(this.masterGain);
      }

      if (!this.noiseBuffer && this.ctx.sampleRate > 0) {
        const durationSec = 1.0;
        const length = Math.max(1, Math.floor(this.ctx.sampleRate * durationSec));
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        // Deterministic pseudo-random cotton-paper noise
        let seed = 0x51a7c3d1;
        for (let i = 0; i < length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          data[i] = (seed / 0xffffffff) * 2 - 1;
        }
        this.noiseBuffer = buffer;
      }

      return true;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      this.sfxBus = null;
      this.zDepthLowPass = null;
      this.ambienceBus = null;
      this.noiseBuffer = null;
      return false;
    }
  }

  /**
   * Optional slot to override procedural foley with a decoded AudioBuffer.
   */
  registerSample(slot: FoleySampleSlot, buffer: AudioBuffer): void {
    this.sampleBuffers.set(slot, buffer);
  }

  /**
   * Resumes the AudioContext inside a user gesture, starts the gentle theatre drone,
   * and plays the heavy-paper curtain slide & brass bell cue.
   */
  unlockAndPlayCurtainCue(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx) {
      this.prepare();
    }
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    try {
      this.unlocked = true;
      this.applyGainState();

      if (ctx.state === 'suspended' && !this.hidden) {
        void ctx.resume().catch(() => {
          // Ignore autoplay rejections in locked or headless environments
        });
      }

      this.ensureAmbienceStarted();
      if (!muted && !this.hidden) {
        this.playCurtainCue();
      }
    } catch {
      // Never break curtain choreography if audio fails
    }
  }

  /**
   * Smoothly adjusts the SFX bus low-pass cutoff based on the active Z-plane.
   */
  setActiveLayer(zLayer: PlayableZLayer): void {
    this.activeLayer = zLayer;
    if (!this.ctx || !this.zDepthLowPass) {
      return;
    }
    try {
      const targetHz = getAudioLowPassHz(zLayer);
      this.zDepthLowPass.frequency.setTargetAtTime(
        targetHz,
        this.ctx.currentTime,
        AUDIO_CONSTANTS.filterRampTimeConstSec,
      );
    } catch {
      // Ignore scheduling failures
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGainState();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyGainState();

    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    try {
      if (!paused && this.unlocked && !this.hidden && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore restricted context errors
    }
  }

  /**
   * Called automatically on `visibilitychange` to silence/suspend audio when tab hides.
   */
  setDocumentHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.applyGainState();

    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    try {
      if (hidden && ctx.state === 'running') {
        void ctx.suspend().catch(() => {});
      } else if (!hidden && this.unlocked && !this.paused && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore restricted context errors
    }
  }

  /**
   * Attaches a `visibilitychange` listener syncing hidden state with the audio graph.
   */
  attachVisibilityListener(): () => void {
    if (typeof document === 'undefined') {
      return () => {};
    }
    const onVisibility = () => {
      this.setDocumentHidden(document.hidden);
    };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  getLowPassHz(): number {
    return getAudioLowPassHz(this.activeLayer);
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  isMuted(): boolean {
    return this.muted;
  }

  isAmbienceRunning(): boolean {
    return this.ambienceStarted && !this.muted && !this.hidden;
  }

  getPlayedCount(): number {
    return this.playedCount;
  }

  private applyGainState(): void {
    if (!this.ctx || !this.masterGain || !this.ambienceBus) {
      return;
    }
    try {
      const now = this.ctx.currentTime;
      const targetMaster = computeTargetMasterGain(this.muted, this.hidden);
      this.masterGain.gain.setTargetAtTime(
        targetMaster,
        now,
        AUDIO_CONSTANTS.gainRampTimeConstSec,
      );
      const targetAmb = this.paused ? AUDIO_CONSTANTS.pausedAmbienceScale : 1;
      this.ambienceBus.gain.setTargetAtTime(
        targetAmb,
        now,
        AUDIO_CONSTANTS.gainRampTimeConstSec,
      );
    } catch {
      // Ignore scheduling failures
    }
  }

  private canPlaySfx(): boolean {
    return Boolean(this.ctx && this.sfxBus && this.unlocked && !this.muted && !this.hidden);
  }

  private playCustomSample(slot: FoleySampleSlot, baseGain: number): boolean {
    const custom = this.sampleBuffers.get(slot);
    if (!custom || !this.ctx || !this.sfxBus) {
      return false;
    }
    const { playbackRate, gainMul } = randomizeFoleyVariation();
    const src = this.ctx.createBufferSource();
    src.buffer = custom;
    src.playbackRate.value = playbackRate;
    const g = this.ctx.createGain();
    g.gain.value = baseGain * gainMul;
    src.connect(g);
    g.connect(this.sfxBus);
    src.start(this.ctx.currentTime);
    this.playedCount++;
    return true;
  }

  private ensureAmbienceStarted(): void {
    if (this.ambienceStarted || !this.ctx || !this.ambienceBus) {
      return;
    }
    try {
      const now = this.ctx.currentTime;

      // Subtle warm wooden-theatre room-tone drone (A1 + E2 detuned gently)
      const oscA = this.ctx.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.setValueAtTime(55, now);

      const oscB = this.ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(82.41, now);

      const droneFilter = this.ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.setValueAtTime(160, now);

      const droneGain = this.ctx.createGain();
      droneGain.gain.setValueAtTime(0.0001, now);
      droneGain.gain.linearRampToValueAtTime(AUDIO_CONSTANTS.droneBaseGain, now + 1.2);

      oscA.connect(droneFilter);
      oscB.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(this.ambienceBus);
      oscA.start(now);
      oscB.start(now);

      this.droneNodes.push(oscA, oscB, droneFilter, droneGain);

      // Gentle looping backstage air/paper bed
      if (this.noiseBuffer) {
        const airSrc = this.ctx.createBufferSource();
        airSrc.buffer = this.noiseBuffer;
        airSrc.loop = true;

        const airFilter = this.ctx.createBiquadFilter();
        airFilter.type = 'lowpass';
        airFilter.frequency.setValueAtTime(190, now);

        const airGain = this.ctx.createGain();
        airGain.gain.setValueAtTime(0.0001, now);
        airGain.gain.linearRampToValueAtTime(AUDIO_CONSTANTS.droneAirGain, now + 1.4);

        airSrc.connect(airFilter);
        airFilter.connect(airGain);
        airGain.connect(this.ambienceBus);
        airSrc.start(now);

        this.droneNodes.push(airSrc, airFilter, airGain);
      }

      this.ambienceStarted = true;
    } catch {
      // Ignore ambience failures silently
    }
  }

  playCurtainCue(): void {
    const ctx = this.ctx;
    const bus = this.ambienceBus ?? this.masterGain;
    if (!ctx || !bus || this.muted || this.hidden) {
      return;
    }
    try {
      const now = ctx.currentTime;
      this.playedCount++;

      // 1. Heavy paper & velvet curtain draw
      if (this.noiseBuffer) {
        const source = ctx.createBufferSource();
        source.buffer = this.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(260, now);
        filter.frequency.exponentialRampToValueAtTime(920, now + 0.36);
        filter.frequency.exponentialRampToValueAtTime(340, now + 0.82);
        filter.Q.setValueAtTime(1.15, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.09, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.84);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(bus);
        source.start(now);
        source.stop(now + 0.85);
      }

      // 2. Tarnished brass theatre bell cue
      const partials: ReadonlyArray<{ freq: number; peak: number; decay: number }> = [
        { freq: 659.25, peak: 0.055, decay: 0.95 },
        { freq: 1318.5, peak: 0.022, decay: 0.55 },
        { freq: 1975.5, peak: 0.01, decay: 0.35 },
      ];
      for (const p of partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, now + 0.02);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now + 0.02);
        gain.gain.linearRampToValueAtTime(p.peak, now + 0.032);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02 + p.decay);

        osc.connect(gain);
        gain.connect(bus);
        osc.start(now + 0.02);
        osc.stop(now + 0.04 + p.decay);
      }
    } catch {
      // Never break curtain parting
    }
  }

  /**
   * Crisp cotton-paper courier footstep with ±8% pitch & ±1.5 dB gain variation.
   */
  playFootstep(): void {
    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('footstep', 0.14)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.sfxBus!;
    if (!this.noiseBuffer) {
      return;
    }
    try {
      const now = ctx.currentTime;
      const { playbackRate, gainMul } = randomizeFoleyVariation();
      this.playedCount++;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = playbackRate;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450 * playbackRate, now);
      filter.Q.setValueAtTime(2.1, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055 * gainMul, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.start(now, Math.random() * 0.5, 0.08);
    } catch {
      // Ignore transient audio failure
    }
  }

  /**
   * Soft cardstock landing tap when feet touch a platform edge.
   */
  playLand(): void {
    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('land', 0.2)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.sfxBus!;
    try {
      const now = ctx.currentTime;
      const { playbackRate, gainMul } = randomizeFoleyVariation();
      this.playedCount++;

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135 * playbackRate, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.09 * gainMul, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

      osc.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + 0.11);

      if (this.noiseBuffer) {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        n.playbackRate.value = playbackRate;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.setValueAtTime(620, now);
        f.Q.setValueAtTime(1.2, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.048 * gainMul, now + 0.01);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        n.connect(f);
        f.connect(ng);
        ng.connect(bus);
        n.start(now, Math.random() * 0.4, 0.1);
      }
    } catch {
      // Ignore transient audio failure
    }
  }

  /**
   * Tactile cardstock Z-plane hop "thwip" paired with immediate low-pass depth update.
   */
  playZHop(targetLayer: PlayableZLayer): void {
    const prevLayer = this.activeLayer;
    this.setActiveLayer(targetLayer);

    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('zhop', 0.22)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.sfxBus!;
    if (!this.noiseBuffer) {
      return;
    }
    try {
      const now = ctx.currentTime;
      const goingDeeper = targetLayer < prevLayer;
      const { playbackRate, gainMul } = randomizeFoleyVariation();
      this.playedCount++;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = playbackRate;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(2.6, now);
      if (goingDeeper) {
        filter.frequency.setValueAtTime(1850, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.14);
      } else {
        filter.frequency.setValueAtTime(520, now);
        filter.frequency.exponentialRampToValueAtTime(2100, now + 0.14);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11 * gainMul, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.start(now, Math.random() * 0.3, 0.18);
    } catch {
      // Ignore transient audio failure
    }
  }

  /**
   * Wooden pulley creak & soft brass click when toggling a stagecraft pull-tab.
   */
  playPullTab(opening: boolean): void {
    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('pulley', 0.22)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.sfxBus!;
    try {
      const now = ctx.currentTime;
      const { gainMul } = randomizeFoleyVariation();
      this.playedCount++;

      // Wooden pulley groan
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const startFreq = opening ? 108 : 138;
      const endFreq = opening ? 148 : 96;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.linearRampToValueAtTime(endFreq, now + 0.18);
      osc.frequency.linearRampToValueAtTime(startFreq * 0.94, now + 0.34);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(340, now);
      filter.Q.setValueAtTime(3.2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055 * gainMul, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.start(now);
      osc.stop(now + 0.38);

      // Small brass ratchet clicks along track travel
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.09;
        const click = ctx.createOscillator();
        click.type = 'triangle';
        click.frequency.setValueAtTime(opening ? 760 + i * 80 : 880 - i * 80, t);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, t);
        cg.gain.linearRampToValueAtTime(0.032 * gainMul, t + 0.004);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        click.connect(cg);
        cg.connect(bus);
        click.start(t);
        click.stop(t + 0.05);
      }
    } catch {
      // Ignore transient audio failure
    }
  }

  /**
   * Warm flame ignition whoosh + delicate brass chime when lighting a wax-seal brazier.
   */
  playBrazierIgnite(): void {
    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('brazier', 0.28)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.sfxBus!;
    try {
      const now = ctx.currentTime;
      const { gainMul } = randomizeFoleyVariation();
      this.playedCount++;

      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(220, now);
        filter.frequency.exponentialRampToValueAtTime(1400, now + 0.14);
        filter.frequency.exponentialRampToValueAtTime(360, now + 0.44);
        filter.Q.setValueAtTime(1.0, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.14 * gainMul, now + 0.055);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(bus);
        src.start(now, 0, 0.48);
      }

      // Soft warm harmonic glint
      const bell = ctx.createOscillator();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(523.25, now + 0.03);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, now + 0.03);
      bg.gain.linearRampToValueAtTime(0.045 * gainMul, now + 0.05);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
      bell.connect(bg);
      bg.connect(bus);
      bell.start(now + 0.03);
      bell.stop(now + 0.6);
    } catch {
      // Ignore transient audio failure
    }
  }

  /**
   * Brief dry-paper wing flutter when focused lantern light repels a shadow-moth.
   */
  playMothDazzle(): void {
    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('mothDazzle', 0.18)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.sfxBus!;
    if (!this.noiseBuffer) {
      return;
    }
    try {
      const now = ctx.currentTime;
      const { playbackRate, gainMul } = randomizeFoleyVariation();
      this.playedCount++;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = playbackRate * 1.15;

      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1900, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.042 * gainMul, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.start(now, Math.random() * 0.4, 0.16);
    } catch {
      // Ignore transient audio failure
    }
  }

  /**
   * Muffled curtain close/open draw accompanying the 400ms checkpoint reset.
   */
  playRespawnCue(): void {
    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('respawn', 0.24)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.ambienceBus ?? this.masterGain;
    if (!bus || !this.noiseBuffer) {
      return;
    }
    try {
      const now = ctx.currentTime;
      this.playedCount++;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.18);
      filter.frequency.exponentialRampToValueAtTime(480, now + 0.36);
      filter.Q.setValueAtTime(1.1, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.start(now, 0, 0.4);
    } catch {
      // Ignore transient audio failure
    }
  }

  /**
   * Warm three-note brass chime played upon entering the unsealed Exit Arch.
   */
  playExitChime(): void {
    if (!this.canPlaySfx()) {
      return;
    }
    if (this.playCustomSample('exitChime', 0.26)) {
      return;
    }
    const ctx = this.ctx!;
    const bus = this.ambienceBus ?? this.masterGain;
    if (!bus) {
      return;
    }
    try {
      const now = ctx.currentTime;
      this.playedCount++;

      const notes = [440, 554.37, 659.25];
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.09;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.055, start + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);
        osc.connect(g);
        g.connect(bus);
        osc.start(start);
        osc.stop(start + 1.2);
      });
    } catch {
      // Ignore transient audio failure
    }
  }

  dispose(): void {
    for (const node of this.droneNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.droneNodes = [];
    this.ambienceStarted = false;
    this.sampleBuffers.clear();

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.sfxBus = null;
      this.zDepthLowPass = null;
      this.ambienceBus = null;
      this.noiseBuffer = null;
    }
  }
}
