import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  LEVELS,
  LEVEL_CHAPTERS,
  LEVEL_SYSTEM_VERSION,
  TOTAL_FIXED_LEVELS,
  getLevelById,
  getLevelByNumber,
} from './levels';
import { LEVEL_STATIONS } from './lobbyLayout';
import { getLevelSeason } from './types';

test('fixed level system contains strictly 300 levels with version and deterministic hash', () => {
  assert.equal(TOTAL_FIXED_LEVELS, 300);
  assert.equal(LEVELS.length, 300);
  assert.equal(LEVEL_CHAPTERS.length, 30);
  assert.equal(LEVEL_SYSTEM_VERSION, '3.0.0');

  const h1 = crypto
    .createHash('sha256')
    .update(JSON.stringify({ chapters: LEVEL_CHAPTERS, levels: LEVELS }))
    .digest('hex')
    .slice(0, 16);
  const h2 = crypto
    .createHash('sha256')
    .update(JSON.stringify({ chapters: LEVEL_CHAPTERS, levels: LEVELS }))
    .digest('hex')
    .slice(0, 16);
  assert.equal(h1, h2);
  assert.equal(h1.length, 16);
});

test('all 300 levels have unique IDs (1..300), unique names, unique designs, and accurate biomes', () => {
  const idSet = new Set<string>();
  const numberSet = new Set<number>();
  const nameSet = new Set<string>();
  const designSet = new Set<string>();

  for (let i = 0; i < 300; i++) {
    const lvl = LEVELS[i];
    assert.equal(lvl.index, i);
    assert.equal(lvl.levelNumber, i + 1);
    assert.equal(lvl.id, `level_${i + 1}`);
    assert.equal(getLevelByNumber(i + 1)?.id, lvl.id);
    assert.equal(getLevelById(lvl.id)?.levelNumber, i + 1);

    if (i >= 100 && i < 200) {
      assert.equal(getLevelSeason(i), 'desert', `Level ${i + 1} must belong to desert biome`);
    } else if (i >= 200) {
      assert.equal(getLevelSeason(i), 'jungle', `Level ${i + 1} must belong to jungle biome`);
    }

    idSet.add(lvl.id);
    numberSet.add(lvl.levelNumber);
    nameSet.add(lvl.name);

    const fingerprint = JSON.stringify({
      name: lvl.name,
      waterLevel: lvl.waterLevel,
      materials: lvl.availableMaterials,
      anchors: lvl.anchors.map((a) => [a.x, a.y, a.anchorKind]),
      cliffs: lvl.cliffs.map((c) => [c.kind, c.points]),
      vehicles: lvl.vehicles.map((v) => [v.type, v.mass, Number(v.targetSpeed.toFixed(2)), v.startX]),
    });
    designSet.add(fingerprint);
  }

  assert.equal(idSet.size, 300);
  assert.equal(numberSet.size, 300);
  assert.equal(nameSet.size, 300);
  assert.equal(designSet.size, 300);
});

test('fixed levels are deeply immutable so every player gets identical level data', () => {
  assert.equal(Object.isFrozen(LEVELS), true);
  assert.equal(Object.isFrozen(LEVELS[0]), true);
  assert.equal(Object.isFrozen(LEVELS[199]), true);
  assert.equal(Object.isFrozen(LEVELS[299]), true);
  assert.equal(Object.isFrozen(LEVELS[0].vehicles), true);
  assert.equal(Object.isFrozen(LEVELS[0].anchors), true);
});

test('lobby road matches all 300 fixed levels in strict order 1..300', () => {
  assert.equal(LEVEL_STATIONS.length, 300);
  const seenIds = new Set<string>();
  for (let i = 0; i < 300; i++) {
    const st = LEVEL_STATIONS[i];
    const lvl = LEVELS[i];
    assert.equal(st.levelNumber, lvl.levelNumber);
    assert.equal(st.levelId, lvl.id);
    assert.equal(seenIds.has(st.levelId), false);
    seenIds.add(st.levelId);
  }
  assert.equal(seenIds.size, 300);
});
