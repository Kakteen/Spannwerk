import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from './levels';
import { createSimulation, stepSimulation } from './physics';
import { calculateBridgeCost } from './rules';

test('all 6 level reference solutions pass simulation under budget with zero breaks', () => {
  for (const level of LEVELS) {
    const cost = calculateBridgeCost(level.solution);
    assert.ok(
      cost <= level.budget,
      `${level.name} solution cost $${cost} exceeds budget $${level.budget}`
    );

    const sim = createSimulation(level, level.solution);
    const maxSteps = 60 * 18; // 18 seconds simulated time
    for (let i = 0; i < maxSteps && sim.status === 'running'; i++) {
      stepSimulation(sim, 1 / 60);
    }

    assert.equal(
      sim.status,
      'victory',
      `${level.name} failed (${sim.failReason ?? 'timeout'}) at t=${sim.time.toFixed(1)}s, broken=${sim.brokenCount}, maxStress=${(sim.maxStress * 100).toFixed(0)}%, arrived=${sim.vehiclesArrived}/${sim.vehicles.length}, vehicleXs=${sim.vehicles.map((v) => v.cx.toFixed(2)).join(',')}`
    );
    assert.equal(
      sim.brokenCount,
      0,
      `${level.name} broke ${sim.brokenCount} members (maxStress=${(sim.maxStress * 100).toFixed(0)}%)`
    );
  }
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
