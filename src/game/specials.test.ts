import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from './levels';
import { createSimulation, stepSimulation } from './physics';

test('every level 1-100 has unique landmarks, sky mood, mountain seed, and special badge', () => {
  assert.equal(LEVELS.length, 100);
  for (let i = 0; i < LEVELS.length; i++) {
    const lvl = LEVELS[i];
    assert.ok(lvl.specialBadge, `L${i + 1} missing specialBadge`);
    assert.ok(lvl.landmarks && lvl.landmarks.length >= 2, `L${i + 1} needs at least 2 landmarks`);
    assert.ok(typeof lvl.mountainSeed === 'number', `L${i + 1} missing mountainSeed`);
    assert.ok(lvl.skyMood, `L${i + 1} missing skyMood`);

    if (i > 0) {
      const prev = LEVELS[i - 1];
      const sig = `${lvl.skyMood}|${lvl.landmarks.map((l) => l.kind).join(',')}|${lvl.specialBadge.label}`;
      const prevSig = `${prev.skyMood}|${prev.landmarks?.map((l) => l.kind).join(',')}|${prev.specialBadge?.label}`;
      assert.notEqual(sig, prevSig, `L${i + 1} duplicates L${i} visual/special signature: ${sig}`);
    }
  }
});

test('Level 2 uphill slope spawns vehicle at leftY and completes crossing to higher right cliff', () => {
  const lvl = LEVELS[1];
  assert.ok(lvl.elevation && lvl.elevation.rightY < lvl.elevation.leftY, 'Level 2 must slope uphill');
  const sim = createSimulation(lvl, lvl.solution);
  for (let i = 0; i < 60 * 20 && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(sim.status, 'victory', `L2 failed: ${sim.failReason ?? 'timeout'}`);
  assert.equal(sim.brokenCount, 0);
});

test('wind pushes free bridge nodes horizontally in the configured direction', () => {
  const lvl = LEVELS[3]; // Level 4 has positive wind
  assert.ok(lvl.wind && lvl.wind.force > 0);
  const sim = createSimulation(lvl, {
    nodes: [
      { id: 'a', x: 0, y: 0, fixed: true },
      { id: 'b', x: 0, y: 1.5, fixed: false },
    ],
    members: [{ id: 'm1', a: 'a', b: 'b', material: 'cable' }],
  });
  for (let i = 0; i < 20; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
  }
  assert.ok(sim.nodes[1].x > 0.05, `Expected positive wind drift, got x=${sim.nodes[1].x}`);
});

test('bonus star checkpoints are collected when vehicle drives across Level 1', () => {
  const lvl = LEVELS[0];
  assert.ok(lvl.bonusStars && lvl.bonusStars.length >= 1);
  const sim = createSimulation(lvl, lvl.solution);
  for (let i = 0; i < 60 * 15 && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(sim.status, 'victory');
  assert.equal(sim.starsCollected, lvl.bonusStars.length);
});

test('mounting points vary on every consecutive level with high global uniqueness', () => {
  const sig = (l: typeof LEVELS[number]) =>
    l.anchors
      .map((a) => `${a.x},${a.y},${a.anchorKind ?? ''}`)
      .sort()
      .join('|');
  const seen = new Set<string>();
  for (let i = 0; i < LEVELS.length; i++) {
    const s = sig(LEVELS[i]);
    if (i > 0) {
      assert.notEqual(s, sig(LEVELS[i - 1]), `L${i + 1} shares identical anchors with L${i}`);
    }
    seen.add(s);
  }
  assert.ok(seen.size >= 90, `Expected >=90 distinct anchor layouts, got ${seen.size}`);
});

test('difficulty scales drastically from early levels to late levels and finale', () => {
  const spanOf = (l: typeof LEVELS[number]) => {
    const roadAnchors = l.anchors.filter((a) => a.anchorKind === 'road').map((a) => a.x);
    return Math.max(...roadAnchors) - Math.min(...roadAnchors);
  };
  const massOf = (l: typeof LEVELS[number]) => l.vehicles.reduce((sum, v) => sum + v.mass, 0);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  const early = LEVELS.slice(0, 10);
  const late = LEVELS.slice(90, 100);
  assert.ok(avg(late.map(spanOf)) >= avg(early.map(spanOf)) * 1.8, 'Late spans must be drastically wider');
  assert.ok(avg(late.map(massOf)) >= avg(early.map(massOf)) * 3.5, 'Late convoy mass must be drastically heavier');
  assert.equal(spanOf(LEVELS[99]), 28, 'Level 100 Grand Finale must span 28m');
  assert.equal(LEVELS[99].vehicles.length, 4, 'Level 100 Grand Finale must have 4 vehicles');
});

test('loadSavedData clears legacy v1 progress so all players start fresh on v2', async () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() { return store.size; },
  };
  const prevLS = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = mockLocalStorage;
  try {
    store.set('spannwerk_save_v1', JSON.stringify({
      progress: { level_1: { completed: true, stars: 3, bestCost: 4000, bestMaxStress: 0.5 } },
      blueprints: { level_1: { nodes: [], members: [] } },
      muted: false,
    }));
    const { loadSavedData, recordLevelCompletion } = await import('./storage');
    const loaded = loadSavedData();
    assert.deepEqual(loaded.progress, {}, 'Legacy v1 progress must be reset');
    assert.deepEqual(loaded.blueprints, {}, 'Legacy v1 blueprints must be reset');
    assert.equal(store.has('spannwerk_save_v1'), false, 'Legacy key should be removed');

    // New v2 progress must persist normally on subsequent loads
    const { next } = recordLevelCompletion(loaded, 'level_1', 4200, 3, 0.45);
    assert.equal(next.progress.level_1.completed, true);
    const reloaded = loadSavedData();
    assert.equal(reloaded.progress.level_1.completed, true);
    assert.equal(store.has('spannwerk_save_v2'), true);
  } finally {
    (globalThis as Record<string, unknown>).localStorage = prevLS;
  }
});

