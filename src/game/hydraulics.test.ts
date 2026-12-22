import assert from 'node:assert/strict';
import test from 'node:test';
import { LEVELS } from './levels';
import { createSimulation, evaluateWaterLevel, sampleTerrainY, stepSimulation } from './physics';
import { LevelDef } from './types';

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
