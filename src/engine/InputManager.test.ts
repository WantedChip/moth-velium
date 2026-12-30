import test from 'node:test';
import assert from 'node:assert/strict';
import { InputManager, computeMoveAxis, normalizeInputKey } from './InputManager';

test('computeMoveAxis maps WASD and arrows and cancels opposing keys', () => {
  assert.equal(computeMoveAxis(new Set(['a'])), -1);
  assert.equal(computeMoveAxis(new Set(['arrowleft'])), -1);
  assert.equal(computeMoveAxis(new Set(['d'])), 1);
  assert.equal(computeMoveAxis(new Set(['arrowright'])), 1);
  assert.equal(computeMoveAxis(new Set(['a', 'd'])), 0);
  assert.equal(computeMoveAxis(new Set([])), 0);
});

test('InputManager buffers jumps for 120ms and consumes Z-hops on single edge', () => {
  const input = new InputManager();

  assert.equal(input.handleKeyDown(' '), true);
  assert.equal(input.handleKeyDown('q'), true);
  // Repeat keydown should not re-queue Z-hop
  input.handleKeyDown('q', true);

  const s1 = input.step(1 / 60);
  assert.equal(s1.jumpBuffered, true);
  assert.equal(s1.jumpHeld, true);
  assert.equal(s1.zHopDelta, -1);

  const s2 = input.step(1 / 60);
  assert.equal(s2.zHopDelta, 0);
  assert.equal(s2.jumpBuffered, true);

  input.consumeJumpBuffer();
  const s3 = input.step(1 / 60);
  assert.equal(s3.jumpBuffered, false);

  // Buffer decays naturally after 120ms if not consumed
  input.handleKeyDown('w');
  let stillBuffered = true;
  for (let i = 0; i < 10; i++) {
    stillBuffered = input.step(1 / 60).jumpBuffered;
  }
  assert.equal(stillBuffered, false);
});

test('InputManager ignores non-game keys and clears held state on blur', () => {
  const input = new InputManager();
  assert.equal(input.handleKeyDown('x'), false);

  input.handleKeyDown('ArrowRight');
  input.handleKeyDown('e');
  input.clear();

  const s = input.step(1 / 60);
  assert.equal(s.moveAxis, 0);
  assert.equal(s.zHopDelta, 0);
  assert.equal(s.jumpHeld, false);
  assert.equal(s.focusHeld, false);
});

test('InputManager tracks Shift/pointer focus and J/K/L aim keys', () => {
  const input = new InputManager();
  input.handleKeyDown('Shift');
  input.handleKeyDown('j');
  const s1 = input.step(1 / 60);
  assert.equal(s1.focusHeld, true);
  assert.equal(s1.aimKeyDir, 'left');

  input.handleKeyUp('Shift');
  input.handleKeyUp('j');
  input.handlePointerFocus(true);
  input.handleKeyDown('l');
  const s2 = input.step(1 / 60);
  assert.equal(s2.focusHeld, true);
  assert.equal(s2.aimKeyDir, 'right');

  input.clear();
  const s3 = input.step(1 / 60);
  assert.equal(s3.focusHeld, false);
  assert.equal(s3.aimKeyDir, null);
  assert.equal(s3.interactPressed, false);
});

test('InputManager emits edge-triggered interactPressed on E alongside zHopDelta', () => {
  const input = new InputManager();
  input.handleKeyDown('e');
  const s1 = input.step(1 / 60);
  assert.equal(s1.interactPressed, true);
  assert.equal(s1.zHopDelta, 1);

  const s2 = input.step(1 / 60);
  assert.equal(s2.interactPressed, false);
  assert.equal(s2.zHopDelta, 0);
});

test('InputManager handles normalizeInputKey and virtual key controls only when enabled', () => {
  assert.equal(normalizeInputKey('ArrowLeft'), 'arrowleft');
  assert.equal(normalizeInputKey('E'), 'e');

  const input = new InputManager();
  // Disabled by default: virtual presses are ignored
  input.setVirtualKey('d', true);
  input.triggerVirtualKey('q');
  const sDisabled = input.step(1 / 60);
  assert.equal(sDisabled.moveAxis, 0);
  assert.equal(sDisabled.zHopDelta, 0);

  // Enabled: virtual hold and edge trigger drive the same keyboard state machine
  input.setEnabled(true);
  input.setVirtualKey('d', true);
  input.triggerVirtualKey('q');
  const s1 = input.step(1 / 60);
  assert.equal(s1.moveAxis, 1);
  assert.equal(s1.zHopDelta, -1);

  input.setVirtualKey('d', false);
  const s2 = input.step(1 / 60);
  assert.equal(s2.moveAxis, 0);
  assert.equal(s2.zHopDelta, 0);

  // Releasing works even if disabled afterwards
  input.setVirtualKey('a', true);
  input.setEnabled(false);
  input.setVirtualKey('a', false);
  input.setEnabled(true);
  assert.equal(input.step(1 / 60).moveAxis, 0);
});

