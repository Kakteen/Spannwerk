import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HYDRAULIC_LEVEL_BASE_INDEX,
  HYDRAULIC_LEVEL_COUNT,
  HYDRAULIC_LEVELS,
  LEVELS,
  getLevelById,
  getLevelByIndex,
  getLevelByNumber,
} from './levels';
import {
  createSimulation,
  evaluateWaterLevel,
  sampleTerrainY,
  setHydraulicTarget,
  stepSimulation,
} from './physics';
import { calculateBridgeCost, findHydraulicAt, pruneOrphanNodes, validateHydraulic } from './rules';
import { BlueprintData, LevelDef } from './types';

test('sampleTerrainY interpolates sloped approach roads accurately', () => {
  const segs = [
    { x1: -10, y1: 0, x2: -4, y2: -1.5, driveable: true },
    { x1: 4, y1: -1.5, x2: 10, y2: -1.5, driveable: true },
  ];
  assert.equal(sampleTerrainY(segs, -10, 0), 0);
  assert.equal(sampleTerrainY(segs, -7, 0), -0.75);
  assert.equal(sampleTerrainY(segs, -4, 0), -1.5);
  assert.equal(sampleTerrainY(segs, 6, 0), -1.5);
});

test('vehicles spawn at startY and goal elevation check rejects vehicles far below goalY', () => {
  const lvl = LEVELS[1]; // Level 2 has uphill slope rightY = -1.0
  assert.ok(lvl.elevation && lvl.elevation.rightY < lvl.elevation.leftY);
  const sim = createSimulation(lvl, lvl.solution);
  const v = sim.vehicles[0];
  assert.equal(v.goalY, lvl.elevation.rightY);
  assert.ok(Math.abs(v.rear.y - ((v.spec.startY ?? 0) - v.spec.wheelRadius)) < 0.05);

  // Move vehicle past goalX but far below goalY -> must NOT register victory
  v.rear.x = lvl.goalX + 0.5;
  v.front.x = lvl.goalX + 1.5;
  v.rear.y = v.goalY + 3.2;
  v.front.y = v.goalY + 3.2;
  stepSimulation(sim, 1 / 60, { allowEnd: true });
  assert.equal(v.reachedGoal, false, 'Vehicle below goal elevation must not count as reached');
});

test('all 4 hydraulic bridge archetypes actuate physically from retracted to extended and carry vehicles', () => {
  const sampleLevels = [
    { name: 'Hubbrücke', lvl: LEVELS[60] },
    { name: 'Klappbrücke', lvl: LEVELS[61] },
    { name: 'Doppelhubbrücke', lvl: LEVELS[63] },
    { name: 'Drehbrücke', lvl: LEVELS[64] },
  ];

  for (const { name, lvl } of sampleLevels) {
    assert.ok(lvl.hydraulics && lvl.hydraulics.length > 0, `${name} must define hydraulics`);
    const sim = createSimulation(lvl, lvl.solution);
    const startPositions = sim.hydraulics.map((h) => h.position);
    assert.ok(startPositions.every((p) => p <= 0.1), `${name} should start near retracted position`);

    const targetNode = sim.nodes[sim.hydraulics[0].bIndex];
    const startY = targetNode.y;
    let sawForce = false;
    let sawMove = false;

    for (let i = 0; i < 60 * 24 && sim.status === 'running'; i++) {
      stepSimulation(sim, 1 / 60);
      if (sim.maxHydraulicLoad > 0.01) sawForce = true;
      if (Math.abs(targetNode.y - startY) > 0.25) sawMove = true;
    }

    assert.equal(sawForce, true, `${name} hydraulic actuator must exert measurable axial force`);
    assert.equal(sawMove, true, `${name} movable deck node must displace physically`);
    assert.ok(sim.hydraulicPositionAvg >= 0.9, `${name} must reach extended position (>=90%)`);
    assert.equal(sim.status, 'victory', `${name} failed: ${sim.failReason ?? 'timeout'}`);
    assert.equal(sim.brokenCount, 0, `${name} had ${sim.brokenCount} breaks`);
  }
});

test('under-sized hydraulic cylinder triggers overload event and marks actuator failed', () => {
  const baseLvl = LEVELS[60]; // Hubbrücke
  const weakLevel: LevelDef = {
    ...baseLvl,
    hydraulics: baseLvl.hydraulics!.map((h) => ({
      ...h,
      maxForce: 150, // intentionally far below lifting weight
    })),
  };

  const sim = createSimulation(weakLevel, weakLevel.solution);
  let sawOverloadEvent = false;
  for (let i = 0; i < 60 * 6 && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
    if (sim.events.some((e) => e.type === 'hydraulic_overload')) {
      sawOverloadEvent = true;
    }
  }

  assert.equal(sawOverloadEvent, true, 'Overloaded cylinder must emit hydraulic_overload event');
  assert.ok(
    sim.hydraulics.some((h) => h.failed),
    'At least one under-sized hydraulic cylinder must enter failed state'
  );
});

test('dynamic water rises smoothly in flood mode and applies current force to submerged nodes', () => {
  const floodLvl = LEVELS.find((l) => l.waterConfig && l.waterConfig.mode === 'flood');
  assert.ok(floodLvl && floodLvl.waterConfig, 'Campaign must include at least one dynamic flood level');
  const wc = floodLvl.waterConfig;

  const y0 = evaluateWaterLevel(wc.baseLevel, wc, 0).level;
  const yLate = evaluateWaterLevel(wc.baseLevel, wc, wc.startTime + wc.duration + 1).level;
  assert.ok(yLate < y0, `Flood water must rise (smaller Y): start=${y0} late=${yLate}`);

  // Place a free submerged node and verify positive water current pushes it in X
  const currentLvl: LevelDef = {
    ...floodLvl,
    waterLevel: 1.0,
    wind: undefined,
    waterConfig: {
      mode: 'static',
      baseLevel: 1.0,
      targetLevel: 1.0,
      startTime: 0,
      duration: 1,
      currentForce: 2.5,
    },
  };
  const sim = createSimulation(currentLvl, {
    nodes: [
      { id: 'a', x: 0, y: 0, fixed: true },
      { id: 'b', x: 0, y: 2.0, fixed: false },
    ],
    members: [{ id: 'c1', a: 'a', b: 'b', material: 'cable' }],
  });
  for (let i = 0; i < 45; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
  }
  assert.ok(sim.nodes[1].x > 0.02, `Expected positive water current drift, got x=${sim.nodes[1].x}`);
});

test('all 10 chapters match modernized campaign progression and hydraulic levels exist', () => {
  const hydraulicLevels = LEVELS.filter((l) => (l.hydraulics?.length ?? 0) > 0);
  const dynamicWaterLevels = LEVELS.filter((l) => l.waterConfig && l.waterConfig.mode !== 'static');
  const slopedLevels = LEVELS.filter((l) => l.elevation && Math.abs(l.elevation.leftY - l.elevation.rightY) >= 0.4);

  assert.ok(hydraulicLevels.length >= 12, `Expected >=12 hydraulic levels, got ${hydraulicLevels.length}`);
  assert.ok(dynamicWaterLevels.length >= 5, `Expected >=5 dynamic water levels, got ${dynamicWaterLevels.length}`);
  assert.ok(slopedLevels.length >= 15, `Expected >=15 sloped elevation levels, got ${slopedLevels.length}`);
});

test('all 10 dedicated hydraulic levels exist, resolve by id/index/number, pass under budget, and require hydraulics', () => {
  assert.equal(HYDRAULIC_LEVELS.length, 10);
  assert.equal(HYDRAULIC_LEVEL_COUNT, 10);

  for (let i = 0; i < HYDRAULIC_LEVELS.length; i++) {
    const lvl = HYDRAULIC_LEVELS[i];
    assert.equal(lvl.id, `hyd_${i + 1}`);
    assert.equal(lvl.index, HYDRAULIC_LEVEL_BASE_INDEX + i);
    assert.equal(getLevelByIndex(lvl.index).id, lvl.id);
    assert.equal(getLevelById(lvl.id)?.id, lvl.id);
    assert.equal(getLevelByNumber(HYDRAULIC_LEVEL_BASE_INDEX + 1 + i)?.id, lvl.id);
    assert.ok(lvl.hydraulics && lvl.hydraulics.length > 0, `${lvl.name} must include hydraulics`);

    const cost = calculateBridgeCost(lvl.solution);
    assert.ok(cost <= lvl.budget, `${lvl.name} solution cost ${cost} exceeds budget ${lvl.budget}`);

    // 1. With hydraulics active -> MUST reach victory cleanly with 0 breaks
    const sim = createSimulation(lvl, lvl.solution);
    for (let f = 0; f < 60 * 28 && sim.status === 'running'; f++) {
      stepSimulation(sim, 1 / 60);
    }
    assert.equal(
      sim.status,
      'victory',
      `${lvl.name} (${lvl.id}) failed with hydraulics: reason=${sim.failReason ?? 'timeout'}, t=${sim.time.toFixed(1)}, arrived=${sim.vehiclesArrived}/${sim.vehicles.length}, broken=${sim.brokenCount}, maxStress=${sim.maxStress.toFixed(2)}, maxHLoad=${sim.maxHydraulicLoad.toFixed(2)}`
    );
    assert.equal(sim.brokenCount, 0, `${lvl.name} had ${sim.brokenCount} breaks`);

    // 2. Without hydraulics -> MUST NOT succeed (proving hydraulics are genuinely required!)
    const noHydLvl: LevelDef = {
      ...lvl,
      hydraulics: [],
      preplacedHydraulics: [],
      hydraulicEnabled: false,
      hydraulicMode: 'disabled',
    };
    const simNoHyd = createSimulation(noHydLvl, lvl.solution);
    for (let f = 0; f < 60 * 14 && simNoHyd.status === 'running'; f++) {
      stepSimulation(simNoHyd, 1 / 60);
    }
    assert.notEqual(
      simNoHyd.status,
      'victory',
      `${lvl.name} (${lvl.id}) must require hydraulics and not win without them`
    );
  }
});

test('manual hydraulic target control moves smoothly without teleporting and respects bounds', () => {
  const lvl = HYDRAULIC_LEVELS[0]; // Der erste Hub
  const sim = createSimulation(lvl, lvl.solution);
  const h = sim.hydraulics[0];
  const initialLen = h.actualLength;

  setHydraulicTarget(sim, 'all', 1.0);
  assert.equal(h.controlMode, 'manual');
  assert.equal(h.manualTarget, 1.0);

  // After a single frame, motion must be smooth/incremental (never instant jump to full extension)
  stepSimulation(sim, 1 / 60, { allowEnd: false });
  const delta1 = Math.abs(h.currentTargetLength - initialLen);
  assert.ok(delta1 < 0.25, `Cylinder jumped too abruptly on frame 1: delta=${delta1}`);

  // After ~2.5s, cylinder should reach near-full extension
  for (let i = 0; i < 60 * 3; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
  }
  assert.ok(h.position >= 0.9, `Expected manual target 1.0 to extend cylinder >=90%, got ${h.position}`);

  // Retract smoothly back down
  setHydraulicTarget(sim, h.def.id, 0.0);
  for (let i = 0; i < 60 * 3; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
  }
  assert.ok(h.position <= 0.1, `Expected manual target 0.0 to retract cylinder <=10%, got ${h.position}`);
});

test('player-placed blueprint hydraulics calculate cost, validate length, retain nodes, and drive physics', () => {
  const a = { id: 'p_a', x: 0, y: 3.0, fixed: true };
  const b = { id: 'p_b', x: 0, y: 1.0, fixed: false };
  const vOk = validateHydraulic(a, b, 'hydraulic', [], a.id, b.id);
  assert.equal(vOk.ok, true);
  assert.ok(vOk.cost > 500);

  const vShort = validateHydraulic({ x: 0, y: 0 }, { x: 0, y: 0.3 }, 'hydraulic', []);
  assert.equal(vShort.ok, false);
  assert.equal(vShort.reason, 'too-short');

  const bp: BlueprintData = {
    nodes: [a, b],
    members: [],
    hydraulics: [
      {
        id: 'uh_1',
        label: 'Testzylinder',
        kind: 'lift',
        hydraulicCategory: 'cylinder',
        anchorId: 'p_a',
        targetId: 'p_b',
        minLength: 1.0,
        maxLength: 5.0,
        retractedLength: 2.0,
        extendedLength: 3.5,
        startTime: 0,
        duration: 1.5,
        maxForce: 85000,
      },
    ],
  };

  assert.ok(calculateBridgeCost(bp) > 0, 'Blueprint with player hydraulic must have positive cost');
  const pruned = pruneOrphanNodes(bp);
  assert.equal(pruned.nodes.length, 2, 'pruneOrphanNodes must keep nodes connected to hydraulics');
  assert.equal(findHydraulicAt({ x: 0.05, y: 2.0 }, bp)?.id, 'uh_1');

  const dummyLevel: LevelDef = {
    ...HYDRAULIC_LEVELS[0],
    hydraulics: [],
    preplacedHydraulics: [],
    hydraulicMode: 'optional',
    hydraulicEnabled: true,
    hydraulicRequired: false,
    hydraulicPlacementAllowed: true,
    maxHydraulicCylinders: 2,
  };
  const sim = createSimulation(dummyLevel, bp);
  assert.equal(sim.hydraulics.length, 1, 'Simulation must instantiate player-placed blueprint hydraulics');
  const startY = sim.nodes[1].y;
  for (let i = 0; i < 60 * 2; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
  }
  assert.ok(sim.nodes[1].y < startY - 0.8, `Player cylinder must lift target node upward: ${startY} -> ${sim.nodes[1].y}`);
});

test('overloaded hydraulic cylinder exhibits physical sag before hard failure', () => {
  const baseLvl = HYDRAULIC_LEVELS[0];
  const weakLvl: LevelDef = {
    ...baseLvl,
    hydraulics: baseLvl.hydraulics!.map((h) => ({ ...h, maxForce: 4500 })),
  };
  const sim = createSimulation(weakLvl, weakLvl.solution);
  let sawSag = false;
  for (let i = 0; i < 60 * 6; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
    if (sim.hydraulics.some((h) => h.sagOffset > 0.003)) sawSag = true;
  }
  assert.equal(sawSag, true, 'Overloaded cylinder must sag under load before tripping');
  assert.ok(sim.hydraulics.some((h) => h.failed), 'Sustained overload must fail cylinder');
});

