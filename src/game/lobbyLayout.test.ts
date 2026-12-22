import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRIDGE_SPANS,
  CHAPTER_BIOMES,
  getHighestUnlockedIndex,
  isLevelUnlocked,
  LEVEL_STATIONS,
  roadCenterX,
  roadHeightY,
  TOTAL_LOBBY_LEVELS,
} from './lobbyLayout';
import { LevelProgress } from './types';

test('lobby layout contains exactly 300 deterministic numbered stations across 30 chapters', () => {
  assert.equal(LEVEL_STATIONS.length, TOTAL_LOBBY_LEVELS);
  assert.equal(TOTAL_LOBBY_LEVELS, 300);
  assert.equal(CHAPTER_BIOMES.length, 30);
  assert.equal(BRIDGE_SPANS.length, 30);

  for (let i = 0; i < LEVEL_STATIONS.length; i++) {
    const st = LEVEL_STATIONS[i];
    assert.equal(st.index, i);
    assert.equal(st.levelNumber, i + 1);
    assert.equal(st.levelId, `level_${i + 1}`);
    // Positions strictly progress forward along -Z
    if (i > 0) {
      assert.ok(st.roadZ < LEVEL_STATIONS[i - 1].roadZ);
    }
    // Positions strictly match deterministic curve equations
    assert.equal(st.roadX, roadCenterX(st.roadZ));
    assert.equal(st.roadY, roadHeightY(st.roadZ));
  }
});

test('level 1 is always unlocked and subsequent levels unlock sequentially', () => {
  const empty: Record<string, LevelProgress> = {};
  assert.equal(isLevelUnlocked(0, empty), true);
  assert.equal(isLevelUnlocked(1, empty), false);
  assert.equal(getHighestUnlockedIndex(empty), 0);

  const after1: Record<string, LevelProgress> = {
    level_1: { completed: true, stars: 3, bestCost: 3732, bestMaxStress: 0.65 },
  };
  assert.equal(isLevelUnlocked(0, after1), true);
  assert.equal(isLevelUnlocked(1, after1), true);
  assert.equal(isLevelUnlocked(2, after1), false);
  assert.equal(getHighestUnlockedIndex(after1), 1);

  const after3: Record<string, LevelProgress> = {
    ...after1,
    level_2: { completed: true, stars: 2, bestCost: 5400, bestMaxStress: 0.85 },
    level_3: { completed: true, stars: 3, bestCost: 8000, bestMaxStress: 0.63 },
  };
  assert.equal(isLevelUnlocked(3, after3), true);
  assert.equal(isLevelUnlocked(4, after3), false);
  assert.equal(getHighestUnlockedIndex(after3), 3);
});
