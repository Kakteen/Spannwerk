import assert from 'node:assert/strict';
import test from 'node:test';
import { computeCameraFit, computeLevelDifficultyMetrics } from './difficulty';
import { HYDRAULIC_LEVELS, LEVELS } from './levels';
import { createSimulation, stepSimulation } from './physics';
import { LevelDef } from './types';

function avg(nums: number[]): number {
  return nums.reduce((a, b) => a + b, 0) / Math.max(1, nums.length);
}

test('dynamic difficulty score rises smoothly from early to mid to late chapters', () => {
  const early = LEVELS.slice(0, 15).map(computeLevelDifficultyMetrics);
  const mid = LEVELS.slice(45, 65).map(computeLevelDifficultyMetrics);
  const late = LEVELS.slice(80, 100).map(computeLevelDifficultyMetrics);

  const earlyAvg = avg(early.map((m) => m.score));
  const midAvg = avg(mid.map((m) => m.score));
  const lateAvg = avg(late.map((m) => m.score));

  assert.ok(
    midAvg > earlyAvg + 15,
    `Expected mid difficulty (${midAvg.toFixed(1)}) clearly above early (${earlyAvg.toFixed(1)})`
  );
  assert.ok(
    lateAvg > midAvg + 12,
    `Expected late difficulty (${lateAvg.toFixed(1)}) clearly above mid (${midAvg.toFixed(1)})`
  );
  const finale = computeLevelDifficultyMetrics(LEVELS[99]);
  assert.ok(finale.score >= 75, `Expected Level 100 finale score >= 75, got ${finale.score}`);
});

test('extreme elevation differences scale progressively from early to late levels', () => {
  const elevDelta = (l: LevelDef) => Math.abs((l.elevation?.rightY ?? 0) - (l.elevation?.leftY ?? 0));
  const earlyAvg = avg(LEVELS.slice(0, 10).map(elevDelta));
  const midAvg = avg(LEVELS.slice(50, 60).map(elevDelta));
  const lateMax = Math.max(...LEVELS.slice(70, 100).map(elevDelta));
  const extremeLevels = LEVELS.filter((l) => elevDelta(l) >= 3.0);

  assert.ok(midAvg > earlyAvg + 1.0, `Ch5 elevation delta avg (${midAvg.toFixed(2)}m) must exceed early (${earlyAvg.toFixed(2)}m)`);
  assert.ok(lateMax >= 3.8, `Expected late levels to reach >=3.8m elevation delta, got ${lateMax.toFixed(2)}m`);
  assert.ok(extremeLevels.length >= 12, `Expected >=12 levels with >=3.0m height difference, got ${extremeLevels.length}`);
});

test('creative bonus stars remain reachable inside drivable slope envelope while preserving clear height differences', () => {
  const allLevels = [...LEVELS, ...HYDRAULIC_LEVELS];
  const withStars = allLevels.filter((l) => (l.bonusStars?.length ?? 0) > 0);

  assert.ok(withStars.length >= 60, `Expected >=60 levels with creative bonus stars, got ${withStars.length}`);

  let highAboveCount = 0;
  let deepBelowCount = 0;
  let labeledCount = 0;

  for (const lvl of allLevels) {
    const leftY = lvl.elevation?.leftY ?? 0;
    const rightY = lvl.elevation?.rightY ?? 0;
    const roadAnchors = lvl.anchors.filter((a) => a.anchorKind === 'road').map((a) => a.x);
    const minX = roadAnchors.length >= 2 ? Math.min(...roadAnchors) : lvl.buildBounds.minX;
    const maxX = roadAnchors.length >= 2 ? Math.max(...roadAnchors) : lvl.buildBounds.maxX;
    const span = Math.max(1, maxX - minX);
    const lowestWaterY = lvl.waterConfig
      ? Math.min(lvl.waterLevel, lvl.waterConfig.targetLevel)
      : lvl.waterLevel;
    const isElevator = lvl.id === 'hyd_4';

    for (const s of lvl.bonusStars ?? []) {
      assert.ok(
        s.x >= lvl.buildBounds.minX + 0.4 && s.x <= lvl.buildBounds.maxX - 0.4,
        `${lvl.id} star (${s.x},${s.y}) outside buildBounds X [${lvl.buildBounds.minX}, ${lvl.buildBounds.maxX}]`
      );
      assert.ok(
        s.y >= lvl.buildBounds.minY + 0.4 && s.y <= lvl.buildBounds.maxY - 0.4,
        `${lvl.id} star (${s.x},${s.y}) outside buildBounds Y [${lvl.buildBounds.minY}, ${lvl.buildBounds.maxY}]`
      );
      assert.ok(
        s.y < lowestWaterY - 0.8,
        `${lvl.id} star (${s.x},${s.y}) too close to water level ${lowestWaterY}`
      );

      if (!isElevator) {
        // Horizontal reachability: star must sit between both shore anchors
        if (roadAnchors.length >= 2) {
          assert.ok(
            s.x >= minX + 0.5 && s.x <= maxX - 0.5,
            `${lvl.id} star x=${s.x} outside bridgeable span [${minX}, ${maxX}]`
          );
          // Slope reachability accounting for chassis center (~0.85m above road) and 1.75m pickup radius
          const tRoad = Math.max(0, Math.min(1, (s.x - minX) / span));
          const straightY = leftY + (rightY - leftY) * tRoad;
          const runL = Math.max(1.0, s.x - minX);
          const runR = Math.max(1.0, maxX - s.x);
          const targetRoadY = s.y < straightY ? s.y + 1.4 : s.y;
          const slopeL = Math.abs(targetRoadY - leftY) / runL;
          const slopeR = Math.abs(targetRoadY - rightY) / runR;
          assert.ok(
            Math.max(slopeL, slopeR) <= 0.46,
            `${lvl.id} star (${s.x},${s.y}) too steep to reach: slopeL=${slopeL.toFixed(2)}, slopeR=${slopeR.toFixed(2)}`
          );
        }
      }

      const t = Math.max(0, Math.min(1, (s.x - minX) / span));
      const deckY = leftY + (rightY - leftY) * t;
      if (s.y - deckY <= -1.3) highAboveCount++;
      if (s.y - deckY >= 1.0) deepBelowCount++;
      if (s.label) labeledCount++;
    }
  }

  assert.ok(highAboveCount >= 25, `Expected >=25 stars elevated clearly above road (>=1.3m), got ${highAboveCount}`);
  assert.ok(deepBelowCount >= 20, `Expected >=20 stars lowered clearly below road (>=1.0m), got ${deepBelowCount}`);
  assert.ok(labeledCount >= 40, `Expected >=40 labeled creative stars, got ${labeledCount}`);
});

test('computeCameraFit keeps tall elevation deltas and extreme stars inside viewport on desktop and laptop screens', () => {
  const tallLevel: LevelDef = {
    ...LEVELS[99],
    bounds: { minX: -20, maxX: 20, minY: -8.5, maxY: 9.5 },
    elevation: { leftY: 2.5, rightY: -2.5, profile: 'splitHeight' },
    bonusStars: [
      { x: 0, y: -6.5, label: 'Gipfel' },
      { x: 0, y: 6.0, label: 'Schluchtgrund' },
    ],
  };

  for (const vp of [
    { w: 1280, h: 720 },
    { w: 960, h: 600 },
  ]) {
    const fit = computeCameraFit({
      bounds: tallLevel.bounds,
      bonusStars: tallLevel.bonusStars,
      elevation: tallLevel.elevation,
      viewportWidth: vp.w,
      viewportHeight: vp.h,
      minZoom: 14,
      maxZoom: 38,
    });
    const visibleTopY = fit.cy - (vp.h * 0.5) / fit.zoom;
    const visibleBotY = fit.cy + (vp.h * 0.5) / fit.zoom;

    assert.ok(
      visibleTopY <= -6.5,
      `High star (-6.5) clipped on ${vp.w}x${vp.h}: visibleTopY=${visibleTopY.toFixed(2)}, zoom=${fit.zoom.toFixed(1)}`
    );
    assert.ok(
      visibleBotY >= 6.0,
      `Deep star (+6.0) clipped on ${vp.w}x${vp.h}: visibleBotY=${visibleBotY.toFixed(2)}, zoom=${fit.zoom.toFixed(1)}`
    );
  }
});

test('vehicle climbs a steep 22% mountain grade and collects an elevated bonus star accurately', () => {
  const steepBase = LEVELS.find(
    (l) => l.elevation && l.elevation.rightY < l.elevation.leftY && l.elevation.leftY - l.elevation.rightY >= 2.0
  );
  assert.ok(steepBase, 'Campaign must include a steep uphill level (>=2.0m rise)');

  const leftY = steepBase.elevation!.leftY;
  const rightY = steepBase.elevation!.rightY;
  const midY = (leftY + rightY) * 0.5;
  const elevatedLevel: LevelDef = {
    ...steepBase,
    bonusStars: [{ x: 0, y: midY - 0.85, label: 'Steilhang' }],
  };

  const sim = createSimulation(elevatedLevel, elevatedLevel.solution);
  for (let i = 0; i < 60 * 24 && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(sim.status, 'victory', `Steep level ${steepBase.id} failed: ${sim.failReason ?? 'timeout'}`);
  assert.equal(sim.brokenCount, 0);
  assert.equal(sim.starsCollected, 1, 'Vehicle must collect elevated bonus star on steep uphill slope');
});
