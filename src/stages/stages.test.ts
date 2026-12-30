import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, ACT_COUNT, clampActNumber, getStageByAct } from './index';
import { validateCutoutSpecs } from '../engine/AssetLoader';

test('ACTS exposes exactly 3 distinct playable stages with valid manifests', () => {
  assert.equal(ACTS.length, ACT_COUNT);
  assert.equal(ACT_COUNT, 3);

  const skySignatures = new Set<string>();
  const titles = new Set<string>();

  for (let i = 0; i < ACTS.length; i++) {
    const stage = ACTS[i];
    assert.equal(stage.actIndex, i + 1);
    assert.ok(!titles.has(stage.title), `Duplicate title: ${stage.title}`);
    titles.add(stage.title);

    const skySig = `${stage.sky.stop0}|${stage.sky.stop1}|${stage.sky.stop2}`;
    assert.ok(!skySignatures.has(skySig), `Act ${stage.actIndex} shares sky palette`);
    skySignatures.add(skySig);

    const specs = stage.buildCutoutSpecs();
    validateCutoutSpecs(specs);

    // Every act must include a Z=3 proscenium frame
    assert.ok(specs.some((s) => s.zLayer === 3), `Act ${stage.actIndex} missing Z=3 frame`);

    // Brazier count must match ExitArch requirement with exactly one starting lit brazier
    const braziers = stage.createBraziers();
    assert.equal(braziers.length, stage.exitArch.requiredBraziers);
    assert.equal(braziers.filter((b) => b.lit).length, 1);

    // Spawn must lie within stage bounds
    assert.ok(stage.bounds.spawnX >= stage.bounds.minX);
    assert.ok(stage.bounds.spawnX <= stage.bounds.maxX);

    // Shadow casters must match non-oneWay solid platforms
    const solidCount = stage.platforms.filter((p) => !p.oneWay).length;
    assert.equal(stage.shadowCasters.length, solidCount);

    // Distinct fixtures per act
    assert.ok(stage.createPullTabs().length >= 1);
    assert.ok(stage.createVellumBridges().length >= 1);
    assert.ok(stage.createShadowMoths().length >= 1);
    assert.ok(stage.createRunes().length >= 1);
  }
});

test('Act II and Act III escalate mechanics and Act III introduces low-oil tension', () => {
  const act1 = getStageByAct(1);
  const act2 = getStageByAct(2);
  const act3 = getStageByAct(3);

  // Act II places a brazier on Z=0 for full 3-plane traversal
  assert.ok(act2.createBraziers().some((b) => b.zLayer === 0));

  // Act III escalates to two pull-tabs and lower starting oil
  assert.equal(act3.createPullTabs().length, 2);
  assert.ok(act3.initialOilPercent < act1.initialOilPercent);
  assert.ok(act3.createBraziers().some((b) => b.zLayer === 0));
});

test('clampActNumber and getStageByAct safely clamp invalid indices', () => {
  assert.equal(clampActNumber(-5), 1);
  assert.equal(clampActNumber(0), 1);
  assert.equal(clampActNumber(2.8), 2);
  assert.equal(clampActNumber(99), 3);
  assert.equal(clampActNumber(Number.NaN), 1);
  assert.equal(getStageByAct(99).actIndex, 3);
});
