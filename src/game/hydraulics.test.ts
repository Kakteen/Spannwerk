import assert from 'node:assert/strict';
import test from 'node:test';
import { HYDRAULIC_SPEC } from './materials';
import { createSimulation, stepSimulation } from './physics';
import {
  calculateBridgeCost,
  calculateHydraulicCost,
  clampHydraulicLength,
  cloneBlueprint,
  findHydraulicAt,
  pruneOrphanNodes,
  validateHydraulic,
} from './rules';
import { BlueprintData, LevelDef } from './types';

function makeMinimalLevel(overrides: Partial<LevelDef> = {}): LevelDef {
  return {
    id: 'hyd_test',
    index: 0,
    season: 'spring',
    name: 'Hydraulik-Test',
    subtitle: 'Testlevel',
    budget: 10000,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 8,
    bounds: { minX: -8, maxX: 8, minY: -6, maxY: 8 },
    buildBounds: { minX: -6, maxX: 6, minY: -5, maxY: 6 },
    goalX: 6,
    cliffs: [],
    terrainSegments: [
      { x1: -10, y1: 0, x2: -4, y2: 0, driveable: true },
      { x1: 4, y1: 0, x2: 10, y2: 0, driveable: true },
    ],
    anchors: [
      { id: 'a1', x: -4, y: 0, fixed: true },
      { id: 'a2', x: 4, y: 0, fixed: true },
    ],
    trees: [],
    vehicles: [
      {
        id: 'car1',
        type: 'car',
        label: 'PKW',
        startX: -7,
        goalX: 6,
        mass: 900,
        wheelBase: 1.8,
        wheelRadius: 0.36,
        bodyHeight: 0.8,
        bodyWidth: 2.3,
        targetSpeed: 3.5,
        color: '#2563eb',
        accentColor: '#93c5fd',
      },
    ],
    solution: { nodes: [], members: [] },
    hint: '',
    ...overrides,
  };
}

test('calculateHydraulicCost and clampHydraulicLength match HYDRAULIC_SPEC', () => {
  assert.equal(calculateHydraulicCost(2), Math.round(HYDRAULIC_SPEC.baseCost + 2 * HYDRAULIC_SPEC.costPerMeter));
  assert.equal(clampHydraulicLength(0.2, 1.0, 4.0), 1.0);
  assert.equal(clampHydraulicLength(6.5, 1.0, 4.0), 4.0);
  assert.equal(clampHydraulicLength(2.345, 1.0, 4.0), 2.35);
});

test('validateHydraulic checks length limits, same-node, and duplicates', () => {
  const existingHyd = [
    {
      id: 'h1',
      a: 'n1',
      b: 'n2',
      minLength: 1.2,
      maxLength: 3.5,
      targetLength: 2.0,
      triggerMode: 'onVehicle' as const,
    },
  ];
  const existingMembers = [{ id: 'm1', a: 'n1', b: 'n3', material: 'steel' as const }];

  assert.equal(validateHydraulic({ x: 0, y: 0 }, { x: 2.5, y: 0 }, existingHyd, 'n1', 'n4', existingMembers).ok, true);
  assert.equal(validateHydraulic({ x: 0, y: 0 }, { x: 0.5, y: 0 }, existingHyd, 'n1', 'n4').reason, 'too-short');
  assert.equal(validateHydraulic({ x: 0, y: 0 }, { x: 6.0, y: 0 }, existingHyd, 'n1', 'n4').reason, 'too-long');
  assert.equal(validateHydraulic({ x: 0, y: 0 }, { x: 2.0, y: 0 }, existingHyd, 'n1', 'n1').reason, 'same-node');
  assert.equal(validateHydraulic({ x: 0, y: 0 }, { x: 2.0, y: 0 }, existingHyd, 'n2', 'n1').reason, 'duplicate');
  assert.equal(validateHydraulic({ x: 0, y: 0 }, { x: 2.0, y: 0 }, existingHyd, 'n1', 'n3', existingMembers).reason, 'duplicate');
});

test('calculateBridgeCost, pruneOrphanNodes, findHydraulicAt, and cloneBlueprint support hydraulics', () => {
  const bp: BlueprintData = {
    nodes: [
      { id: 'a1', x: 0, y: 0, fixed: true },
      { id: 'n2', x: 0, y: 2, fixed: false },
      { id: 'orphan', x: 5, y: 5, fixed: false },
    ],
    members: [],
    hydraulics: [
      {
        id: 'h1',
        a: 'a1',
        b: 'n2',
        minLength: 1.0,
        maxLength: 3.5,
        targetLength: 2.8,
        triggerMode: 'immediate',
      },
    ],
  };

  assert.equal(calculateBridgeCost(bp), calculateHydraulicCost(2));
  const pruned = pruneOrphanNodes(bp);
  assert.deepEqual(
    pruned.nodes.map((n) => n.id),
    ['a1', 'n2']
  );
  assert.equal(findHydraulicAt({ x: 0.1, y: 1.0 }, bp, 0.3)?.id, 'h1');
  assert.equal(findHydraulicAt({ x: 1.5, y: 1.0 }, bp, 0.3), null);

  const cloned = cloneBlueprint(bp);
  cloned.hydraulics![0].targetLength = 1.5;
  assert.equal(bp.hydraulics![0].targetLength, 2.8);
});

test('immediate hydraulic extends smoothly and honors guideX rail constraint', () => {
  const level = makeMinimalLevel();
  const bp: BlueprintData = {
    nodes: [
      { id: 'base', x: 0, y: 4, fixed: true },
      { id: 'lift', x: 0, y: 2, fixed: false, guideX: 0 },
    ],
    members: [],
    hydraulics: [
      {
        id: 'h1',
        a: 'base',
        b: 'lift',
        minLength: 1.0,
        maxLength: 4.5,
        targetLength: 3.5,
        triggerMode: 'immediate',
        speed: 2.0,
      },
    ],
  };

  const sim = createSimulation(level, bp);
  for (let i = 0; i < 65; i++) {
    stepSimulation(sim, 1 / 60, { allowBreak: false, allowEnd: false });
  }

  const lift = sim.nodes.find((n) => n.id === 'lift')!;
  assert.ok(Math.abs(lift.x) < 1e-6, 'guided node must stay locked on guideX');
  assert.ok(lift.y < 0.85, `expected lift node to rise above y=0.85, got ${lift.y}`);
  assert.ok(sim.hydraulics[0].triggered, 'immediate hydraulic should start triggered');
});

test('onVehicle hydraulic stays idle until vehicle approaches and emits trigger event', () => {
  const level = makeMinimalLevel();
  const bp: BlueprintData = {
    nodes: [
      { id: 'base', x: 0, y: 4, fixed: true },
      { id: 'lift', x: 0, y: 2, fixed: false, guideX: 0 },
    ],
    members: [],
    hydraulics: [
      {
        id: 'h1',
        a: 'base',
        b: 'lift',
        minLength: 1.0,
        maxLength: 4.5,
        targetLength: 3.5,
        triggerMode: 'onVehicle',
      },
    ],
  };

  const sim = createSimulation(level, bp);
  // Early step while car is far left at x=-7
  stepSimulation(sim, 1 / 60, { allowBreak: false, allowEnd: false });
  assert.equal(sim.hydraulics[0].triggered, false);

  let sawTrigger = false;
  for (let i = 0; i < 120; i++) {
    stepSimulation(sim, 1 / 60, { allowBreak: false, allowEnd: false });
    if (sim.events.some((ev) => ev.type === 'hydraulic_trigger')) {
      sawTrigger = true;
    }
    if (sawTrigger) break;
  }

  assert.equal(sawTrigger, true);
  assert.equal(sim.hydraulics[0].triggered, true);
});
