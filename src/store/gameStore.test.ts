import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_LOAD_STATUS,
  PROGRESS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  clampPercent,
  lifecycleToBodyState,
  readStoredSettings,
  readStoredUnlockedAct,
  useGameStore,
  writeStoredSettings,
  writeStoredUnlockedAct,
  type StorageLike,
} from './gameStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

test('clampPercent bounds values cleanly between 0 and 100', () => {
  assert.equal(clampPercent(-12), 0);
  assert.equal(clampPercent(42.5), 42.5);
  assert.equal(clampPercent(150), 100);
  assert.equal(clampPercent(Number.NaN), 0);
});

test('lifecycleToBodyState maps all lifecycles to expected body state tokens', () => {
  assert.equal(lifecycleToBodyState('BOOTING'), 'loading');
  assert.equal(lifecycleToBodyState('CURTAIN_READY'), 'title');
  assert.equal(lifecycleToBodyState('CURTAIN_PARTING'), 'title');
  assert.equal(lifecycleToBodyState('ACT_PLAYING'), 'playing');
  assert.equal(lifecycleToBodyState('PAUSED'), 'paused');
});

test('gameStore handles lifecycle, loader progress, oil, layer, and act updates', () => {
  useGameStore.getState().resetSession();
  const initial = useGameStore.getState();
  assert.equal(initial.lifecycle, 'BOOTING');
  assert.equal(initial.loadProgress, 0);
  assert.equal(initial.loadStatus, INITIAL_LOAD_STATUS);
  assert.equal(initial.activeLayer, 2);
  assert.equal(initial.oilPercent, 100);
  assert.equal(initial.litBraziers, 1);

  initial.setLoadProgress(120, 'Lighting the lantern...');
  assert.equal(useGameStore.getState().loadProgress, 100);
  assert.equal(useGameStore.getState().loadStatus, 'Lighting the lantern...');

  initial.setLifecycle('CURTAIN_READY');
  assert.equal(useGameStore.getState().lifecycle, 'CURTAIN_READY');

  initial.setLifecycle('ACT_PLAYING');
  initial.setActiveLayer(0);
  initial.setOilPercent(-5);
  initial.setLitBraziers(9);
  initial.unlockAct(2);
  initial.setActIndex(2);

  const updated = useGameStore.getState();
  assert.equal(updated.lifecycle, 'ACT_PLAYING');
  assert.equal(updated.activeLayer, 0);
  assert.equal(updated.oilPercent, 0);
  assert.equal(updated.litBraziers, 9);
  assert.equal(updated.unlockedAct, 2);
  assert.equal(updated.actIndex, 2);

  updated.setLitBraziers(-2);
  assert.equal(useGameStore.getState().litBraziers, 0);
});

test('settings persistence reads and writes muted and reducedMotion safely', () => {
  const storage = createMemoryStorage();
  writeStoredSettings({ muted: true, reducedMotion: true }, storage);
  assert.deepEqual(readStoredSettings(storage), { muted: true, reducedMotion: true });

  storage.setItem(SETTINGS_STORAGE_KEY, '{corrupt json');
  assert.deepEqual(readStoredSettings(storage), {});
});

test('progress persistence clamps unlockedAct between 1 and 3 and ignores corrupt data', () => {
  const storage = createMemoryStorage();
  assert.equal(readStoredUnlockedAct(storage), 1);

  writeStoredUnlockedAct(3, storage);
  assert.equal(readStoredUnlockedAct(storage), 3);

  writeStoredUnlockedAct(99, storage);
  assert.equal(readStoredUnlockedAct(storage), 3);

  writeStoredUnlockedAct(-4, storage);
  assert.equal(readStoredUnlockedAct(storage), 1);

  storage.setItem(PROGRESS_STORAGE_KEY, '{bad json');
  assert.equal(readStoredUnlockedAct(storage), 1);
});
