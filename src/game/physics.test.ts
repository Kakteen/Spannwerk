import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, SECRET_LEVEL } from './levels';
import { createSimulation, stepSimulation } from './physics';
import { calculateBridgeCost } from './rules';

test('all 300 level reference solutions pass simulation under budget with zero breaks', () => {
  assert.equal(LEVELS.length, 300, `Expected 300 levels, got ${LEVELS.length}`);
  const failures: string[] = [];

  for (const level of LEVELS) {
    const cost = calculateBridgeCost(level.solution);
    if (cost > level.budget) {
      failures.push(`L${level.index + 1} ${level.name}: cost $${cost} > budget $${level.budget}`);
      continue;
    }

    const sim = createSimulation(level, level.solution);
    const maxSteps = 60 * 26; // allow longer 4-vehicle convoys to finish
    for (let i = 0; i < maxSteps && sim.status === 'running'; i++) {
      stepSimulation(sim, 1 / 60);
    }

    if (sim.status !== 'victory' || sim.brokenCount > 0) {
      failures.push(
        `L${level.index + 1} ${level.name}: status=${sim.status} reason=${sim.failReason ?? 'timeout'} t=${sim.time.toFixed(1)}s broken=${sim.brokenCount} maxStress=${Math.round(sim.maxStress * 100)}% arrived=${sim.vehiclesArrived}/${sim.vehicles.length}`
      );
    }
  }

  assert.equal(failures.length, 0, `${failures.length} levels failed:\n${failures.join('\n')}`);
});

test('secret Level -1 (Der Abgrund) reference solution passes under budget with zero breaks', () => {
  const cost = calculateBridgeCost(SECRET_LEVEL.solution);
  assert.ok(cost <= SECRET_LEVEL.budget, `Secret L-1 cost $${cost} > budget $${SECRET_LEVEL.budget}`);
  const sim = createSimulation(SECRET_LEVEL, SECRET_LEVEL.solution);
  const maxSteps = 60 * 34;
  for (let i = 0; i < maxSteps && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(
    sim.status,
    'victory',
    `Secret L-1 failed: reason=${sim.failReason ?? 'timeout'} t=${sim.time.toFixed(1)}s broken=${sim.brokenCount} maxStress=${Math.round(sim.maxStress * 100)}% arrived=${sim.vehiclesArrived}/${sim.vehicles.length}`
  );
  assert.equal(sim.brokenCount, 0, `Secret L-1 had ${sim.brokenCount} breaks (maxStress=${Math.round(sim.maxStress * 100)}%)`);
});

test('empty bridge gap causes vehicle failure', () => {
  const level = LEVELS[0];
  const sim = createSimulation(level, { nodes: level.anchors, members: [] });
  for (let i = 0; i < 60 * 10 && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(sim.status, 'failed');
  assert.ok(sim.failReason === 'water' || sim.failReason === 'flipped');
});

test('unbraced flat road on Level 1 snaps and collapses', () => {
  const level = LEVELS[0];
  const sim = createSimulation(level, {
    nodes: [
      { id: 'a', x: -4, y: 0, fixed: true },
      { id: 'b', x: -2, y: 0, fixed: false },
      { id: 'c', x: 0, y: 0, fixed: false },
      { id: 'd', x: 2, y: 0, fixed: false },
      { id: 'e', x: 4, y: 0, fixed: true },
    ],
    members: [
      { id: 'm1', a: 'a', b: 'b', material: 'road' },
      { id: 'm2', a: 'b', b: 'c', material: 'road' },
      { id: 'm3', a: 'c', b: 'd', material: 'road' },
      { id: 'm4', a: 'd', b: 'e', material: 'road' },
    ],
  });
  for (let i = 0; i < 60 * 12 && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(sim.status, 'failed');
  assert.ok(sim.brokenCount >= 1);
});

test('wood truss fails under Level 5 heavy truck', () => {
  const level = LEVELS[4];
  const woodTruss = {
    nodes: level.solution.nodes,
    members: level.solution.members.map((m) =>
      m.material === 'steel' ? { ...m, material: 'wood' as const } : m
    ),
  };
  const sim = createSimulation(level, woodTruss);
  for (let i = 0; i < 60 * 12 && sim.status === 'running'; i++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(sim.status, 'failed');
  assert.ok(sim.brokenCount >= 1);
});

test('cable exerts tension force only and zero resistance when compressed', () => {
  const level = LEVELS[0];
  const sim = createSimulation(level, {
    nodes: [
      { id: 'a', x: 0, y: 0, fixed: true },
      { id: 'b', x: 0, y: 2, fixed: false },
    ],
    members: [{ id: 'c1', a: 'a', b: 'b', material: 'cable' }],
  });
  // Push bottom node UP toward top anchor (compression)
  sim.nodes[1].vy = -4;
  for (let i = 0; i < 15; i++) {
    stepSimulation(sim, 1 / 60, { allowEnd: false });
  }
  const dist = Math.hypot(sim.nodes[1].x - sim.nodes[0].x, sim.nodes[1].y - sim.nodes[0].y);
  assert.ok(dist < 1.9, `Expected cable to go slack (dist=${dist.toFixed(2)} < 1.9)`);
});
