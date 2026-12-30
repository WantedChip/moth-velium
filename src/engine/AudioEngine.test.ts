import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_CONSTANTS,
  AudioEngine,
  computeTargetMasterGain,
  dbToGain,
  getAudioLowPassHz,
  randomizeFoleyVariation,
} from './AudioEngine';

test('getAudioLowPassHz maps playable Z-planes to exact depth cutoff frequencies', () => {
  assert.equal(getAudioLowPassHz(0), 1200);
  assert.equal(getAudioLowPassHz(1), 4800);
  assert.equal(getAudioLowPassHz(2), 14000);
});

test('randomizeFoleyVariation stays strictly within [0.92, 1.08] pitch and +/-1.5 dB gain', () => {
  const minGain = dbToGain(-AUDIO_CONSTANTS.maxGainDbVariance);
  const maxGain = dbToGain(AUDIO_CONSTANTS.maxGainDbVariance);

  const low = randomizeFoleyVariation(() => 0);
  assert.ok(Math.abs(low.playbackRate - 0.92) < 0.0001);
  assert.ok(Math.abs(low.gainMul - minGain) < 0.0001);

  const high = randomizeFoleyVariation(() => 1);
  assert.ok(Math.abs(high.playbackRate - 1.08) < 0.0001);
  assert.ok(Math.abs(high.gainMul - maxGain) < 0.0001);

  const mid = randomizeFoleyVariation(() => 0.5);
  assert.ok(Math.abs(mid.playbackRate - 1.0) < 0.0001);
  assert.ok(Math.abs(mid.gainMul - 1.0) < 0.0001);
});

test('computeTargetMasterGain silences audio when muted or tab hidden', () => {
  assert.equal(computeTargetMasterGain(false, false), 1);
  assert.equal(computeTargetMasterGain(true, false), 0);
  assert.equal(computeTargetMasterGain(false, true), 0);
  assert.equal(computeTargetMasterGain(true, true), 0);
});

test('AudioEngine safely tracks layer cutoff, mute, and hidden state without Web Audio DOM', () => {
  const engine = new AudioEngine();
  assert.equal(engine.prepare(), false);
  assert.equal(engine.isUnlocked(), false);
  assert.equal(engine.getLowPassHz(), 14000);

  engine.setActiveLayer(0);
  assert.equal(engine.getLowPassHz(), 1200);

  engine.setActiveLayer(1);
  assert.equal(engine.getLowPassHz(), 4800);

  engine.setMuted(true);
  assert.equal(engine.isMuted(), true);
  assert.equal(engine.isAmbienceRunning(), false);

  engine.playFootstep();
  engine.playZHop(2);
  assert.equal(engine.getLowPassHz(), 14000);
  assert.equal(engine.getPlayedCount(), 0);
  engine.dispose();
});

test('AudioEngine.setPaused(false) resumes suspended context only when unlocked and visible', () => {
  let resumeCalls = 0;
  const mockCtx = {
    state: 'suspended' as AudioContextState,
    currentTime: 0,
    resume: () => {
      resumeCalls += 1;
      mockCtx.state = 'running';
      return Promise.resolve();
    },
    suspend: () => {
      mockCtx.state = 'suspended';
      return Promise.resolve();
    },
  };

  const engine = new AudioEngine();
  const internal = engine as unknown as {
    ctx: AudioContext;
    unlocked: boolean;
  };
  internal.ctx = mockCtx as unknown as AudioContext;
  internal.unlocked = true;

  // Should not resume while document is hidden
  engine.setDocumentHidden(true);
  engine.setPaused(true);
  engine.setPaused(false);
  assert.equal(resumeCalls, 0);

  // Returning to visible while still paused should stay suspended
  engine.setPaused(true);
  engine.setDocumentHidden(false);
  assert.equal(resumeCalls, 0);

  // Unpausing while unlocked and visible should resume the context
  engine.setPaused(false);
  assert.equal(resumeCalls, 1);
  assert.equal(mockCtx.state, 'running');
});

