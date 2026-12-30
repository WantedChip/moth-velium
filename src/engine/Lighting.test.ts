import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIGHTING_CONSTANTS,
  computeAimAngle,
  computeLanternFlicker,
  createInitialLanternState,
  isPointInLanternCone,
  lerpAngleRad,
  projectShadowPolygon,
  stepLanternOil,
  stepVellumRunes,
  updateBraziersAndProximity,
  type VellumRune,
  type WaxSealBrazier,
} from './Lighting';

test('computeLanternFlicker stays within bounds and freezes on reduced motion', () => {
  assert.equal(computeLanternFlicker(1.25, true), 1);
  assert.equal(computeLanternFlicker(2.5, true, true), 1);

  for (let i = 0; i < 60; i++) {
    const f = computeLanternFlicker(i * 0.037, false, false);
    assert.ok(f >= 0.955 && f <= 1.045, `normal flicker out of range: ${f}`);
  }
});

test('computeAimAngle respects J/K/L keyboard aim and shortest-arc lerp', () => {
  assert.ok(Math.abs(computeAimAngle(0, 0, 100, 0, 1, 'up') + Math.PI / 2) < 0.001);
  assert.ok(computeAimAngle(0, 0, 100, 0, 1, 'left') > Math.PI * 0.5);
  assert.ok(Math.abs(computeAimAngle(0, 0, 100, 0, 1, null)) < 0.001);

  const lerped = lerpAngleRad(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(lerped) - Math.PI) < 0.05);
});

test('stepLanternOil drains faster when focusing, refills near lit brazier, and locks focus at 0', () => {
  const s = createInitialLanternState();

  stepLanternOil(s, true, false, 1);
  assert.equal(s.focusing, true);
  assert.ok(s.oilPercent < 90 && s.oilPercent > 80);

  // Drain all the way to empty
  stepLanternOil(s, true, false, 10);
  assert.equal(s.oilPercent, 0);
  assert.equal(s.focusing, false);
  assert.equal(s.isLowOil, true);

  // Standing beside a lit brazier restores oil rapidly and clamps at 100
  stepLanternOil(s, false, true, 1);
  assert.ok(s.oilPercent >= LIGHTING_CONSTANTS.brazierRefillPerSec - 0.1);

  stepLanternOil(s, false, true, 5);
  assert.equal(s.oilPercent, 100);
  assert.equal(s.isLowOil, false);
});

test('updateBraziersAndProximity lights unlit braziers by touch or focused beam', () => {
  const braziers: WaxSealBrazier[] = [
    { id: 'touch', x: 200, y: 500, zLayer: 2, lit: false, radius: 200, flickerSeed: 1 },
    { id: 'beam', x: 460, y: 500, zLayer: 1, lit: false, radius: 200, flickerSeed: 2 },
  ];

  // Same Z-layer proximity lights 'touch'
  const nearAfterTouch = updateBraziersAndProximity(braziers, 210, 500, 2, 220, 480, 0, false);
  assert.equal(braziers[0].lit, true);
  assert.equal(nearAfterTouch, true);
  assert.equal(braziers[1].lit, false);

  // Focused beam aimed right at 'beam' lights it even from another Z-layer
  updateBraziersAndProximity(braziers, 210, 500, 2, 220, 476, 0, true);
  assert.equal(braziers[1].lit, true);
});

test('isPointInLanternCone and stepVellumRunes reveal glyphs only under focused light', () => {
  assert.equal(isPointInLanternCone(300, 100, 100, 100, 0, 0.3, 400, 40), true);
  assert.equal(isPointInLanternCone(100, 300, 100, 100, 0, 0.3, 400, 40), false);
  assert.equal(isPointInLanternCone(120, 100, 100, 100, Math.PI, 0.3, 400, 40), true);

  const runes: VellumRune[] = [
    { id: 'r1', x: 320, y: 100, zLayer: 2, width: 48, height: 48, symbol: 'moth', revealAlpha: 0 },
  ];

  // Unfocused beam does not reveal rune
  stepVellumRunes(runes, 100, 100, 0, false, 100, 0.5);
  assert.equal(runes[0].revealAlpha, 0);

  // Focused beam with oil smoothly reveals rune
  stepVellumRunes(runes, 100, 100, 0, true, 80, 0.25);
  assert.ok(runes[0].revealAlpha > 0.9);

  // Sweeping away fades it back down
  stepVellumRunes(runes, 100, 100, Math.PI, true, 80, 0.25);
  assert.ok(runes[0].revealAlpha < 0.7);
});

test('projectShadowPolygon extrudes vertices strictly away from light and returns null inside box', () => {
  const caster = { x: 400, y: 400, width: 80, height: 120 };

  assert.equal(projectShadowPolygon(caster, 440, 460), null);

  const poly = projectShadowPolygon(caster, 150, 460, 500);
  assert.ok(poly && poly.length >= 4);
  const maxX = Math.max(...poly.map((p) => p.x));
  assert.ok(maxX > caster.x + caster.width + 400, `expected shadow far right, got ${maxX}`);

  // When light is above caster, shadow extrudes downward below y+h
  const polyDown = projectShadowPolygon(caster, 440, 100, 400);
  assert.ok(polyDown && polyDown.length >= 4);
  const maxY = Math.max(...polyDown.map((p) => p.y));
  assert.ok(maxY > caster.y + caster.height + 300, `expected shadow downward, got ${maxY}`);
});
