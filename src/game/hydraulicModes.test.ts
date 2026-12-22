import assert from 'node:assert/strict';
import test from 'node:test';
import { HYDRAULIC_LEVELS, LEVELS } from './levels';
import { createSimulation, stepSimulation } from './physics';
import {
  canPlaceHydraulic,
  countPlayerHydraulics,
  getLevelHydraulicPolicy,
  getPreplacedHydraulics,
  sanitizeBlueprintHydraulics,
} from './rules';
import { loadSavedData, saveLevelBlueprint } from './storage';
import { BlueprintData, HydraulicActuatorDef, HydraulicMode, LevelDef } from './types';

function makeDummyActuator(id: string, anchorId: string, targetId: string, locked = false): HydraulicActuatorDef {
  return {
    id,
    label: `Zylinder ${id}`,
    kind: 'lift',
    hydraulicCategory: 'cylinder',
    anchorId,
    targetId,
    minLength: 1.0,
    maxLength: 5.0,
    retractedLength: 2.0,
    extendedLength: 3.0,
    startTime: 0.2,
    duration: 1.5,
    maxForce: 120000,
    locked,
  };
}

test('all six hydraulic modes exist across the campaign and hydraulic pack', () => {
  const allLevels = [...LEVELS, ...HYDRAULIC_LEVELS];
  const counts: Record<HydraulicMode, number> = {
    disabled: 0,
    optional: 0,
    limited: 0,
    preplaced: 0,
    required: 0,
    puzzle: 0,
  };

  for (const lvl of allLevels) {
    const pol = getLevelHydraulicPolicy(lvl);
    counts[pol.mode]++;
  }

  for (const mode of Object.keys(counts) as HydraulicMode[]) {
    assert.ok(counts[mode] > 0, `Expected at least 1 level with hydraulicMode="${mode}", got ${counts[mode]}`);
  }

  // Early campaign levels (L1-L20) must be classic pure bridges without required hydraulics
  for (let i = 0; i < 20; i++) {
    const pol = getLevelHydraulicPolicy(LEVELS[i]);
    assert.equal(pol.required, false, `Early level ${LEVELS[i].id} must not require hydraulics`);
    assert.equal(pol.enabled, false, `Early level ${LEVELS[i].id} should be classic disabled mode`);
  }
});

test('disabled levels forbid hydraulic placement and strip tampered blueprint actuators in simulation', () => {
  const lvl = LEVELS.find((l) => getLevelHydraulicPolicy(l).mode === 'disabled');
  assert.ok(lvl, 'Expected a disabled level');

  const nA = lvl.solution.nodes[0];
  const nB = lvl.solution.nodes[Math.min(1, lvl.solution.nodes.length - 1)];
  const tampered: BlueprintData = {
    nodes: [...lvl.solution.nodes],
    members: [...lvl.solution.members],
    hydraulics: [makeDummyActuator('cheat_1', nA.id, nB.id, false)],
  };

  const allowance = canPlaceHydraulic(lvl, tampered);
  assert.equal(allowance.ok, false);
  assert.equal(allowance.reason, 'disabled');

  const sanitized = sanitizeBlueprintHydraulics(lvl, tampered);
  assert.equal(sanitized.hydraulics, undefined);

  const sim = createSimulation(lvl, tampered);
  assert.equal(sim.hydraulics.length, 0, 'createSimulation must ignore tampered hydraulics on disabled level');
});

test('limited levels strictly enforce maxHydraulicCylinders in rules, sanitizer, and simulation', () => {
  const lvl = LEVELS.find((l) => {
    const p = getLevelHydraulicPolicy(l);
    return p.mode === 'limited' && p.maxCylinders !== null && p.maxCylinders >= 1;
  });
  assert.ok(lvl, 'Expected a limited level');
  const pol = getLevelHydraulicPolicy(lvl);
  const cap = pol.maxCylinders!;

  const a = lvl.solution.nodes[0];
  const b = lvl.solution.nodes[Math.min(1, lvl.solution.nodes.length - 1)];
  const extraList: HydraulicActuatorDef[] = [];
  for (let i = 0; i < cap + 2; i++) {
    extraList.push(makeDummyActuator(`lim_${i}`, a.id, b.id, false));
  }

  const tampered: BlueprintData = {
    nodes: [...lvl.solution.nodes],
    members: [...lvl.solution.members],
    hydraulics: extraList,
  };

  // Placement must be blocked once cap is reached
  const allowance = canPlaceHydraulic(lvl, tampered);
  assert.equal(allowance.ok, false);
  assert.equal(allowance.reason, 'limit-reached');
  assert.equal(allowance.remaining, 0);

  // Sanitizer caps player actuators strictly at maxHydraulicCylinders
  const sanitized = sanitizeBlueprintHydraulics(lvl, tampered);
  assert.equal(countPlayerHydraulics(sanitized), cap);

  // Simulation independently enforces the same cap even if given unsanitized blueprint
  const sim = createSimulation(lvl, tampered);
  assert.equal(sim.hydraulics.length, pol.preplacedCount + cap);
});

test('preplaced and puzzle levels preserve locked hydraulics and block deletion or extra placement', () => {
  const preplacedLvl = [...LEVELS, ...HYDRAULIC_LEVELS].find(
    (l) => getLevelHydraulicPolicy(l).mode === 'preplaced'
  );
  const puzzleLvl = [...LEVELS, ...HYDRAULIC_LEVELS].find(
    (l) => getLevelHydraulicPolicy(l).mode === 'puzzle'
  );

  for (const lvl of [preplacedLvl, puzzleLvl]) {
    assert.ok(lvl, 'Expected preplaced and puzzle levels');
    const fixed = getPreplacedHydraulics(lvl);
    assert.ok(fixed.length > 0, `${lvl.id} must have preplaced hydraulics`);
    for (const fh of fixed) {
      assert.equal(fh.locked, true, `${lvl.id} actuator ${fh.id} must be locked`);
    }

    // Tampered blueprint tries to delete locked actuators and inject an extra one
    const nA = lvl.solution.nodes[0];
    const nB = lvl.solution.nodes[1];
    const tampered: BlueprintData = {
      nodes: [...lvl.solution.nodes],
      members: [...lvl.solution.members],
      hydraulics: [makeDummyActuator('inject_1', nA.id, nB.id, false)],
    };

    const allowance = canPlaceHydraulic(lvl, tampered);
    assert.equal(allowance.ok, false);
    assert.equal(allowance.reason, 'placement-locked');

    const sanitized = sanitizeBlueprintHydraulics(lvl, tampered);
    assert.ok(sanitized.hydraulics);
    assert.equal(sanitized.hydraulics.length, fixed.length);
    for (const sh of sanitized.hydraulics) {
      assert.equal(sh.locked, true, 'Sanitizer must restore locked flag on preplaced hydraulics');
    }

    const sim = createSimulation(lvl, tampered);
    assert.equal(sim.hydraulics.length, fixed.length);
  }
});

test('optional levels solve cleanly without any hydraulics and allow player hydraulic placement', () => {
  const optLevels = LEVELS.filter((l) => getLevelHydraulicPolicy(l).mode === 'optional');
  assert.ok(optLevels.length >= 3, `Expected >=3 optional levels, got ${optLevels.length}`);

  const lvl: LevelDef = optLevels[0];
  const pol = getLevelHydraulicPolicy(lvl);
  assert.equal(pol.enabled, true);
  assert.equal(pol.required, false);
  assert.equal(pol.placementAllowed, true);
  assert.equal(canPlaceHydraulic(lvl, lvl.solution).ok, true);

  // Must reach victory purely structurally (0 hydraulics)
  const sim = createSimulation(lvl, { ...lvl.solution, hydraulics: [] });
  assert.equal(sim.hydraulics.length, 0);
  for (let f = 0; f < 60 * 24 && sim.status === 'running'; f++) {
    stepSimulation(sim, 1 / 60);
  }
  assert.equal(sim.status, 'victory', `Optional level ${lvl.id} must be solvable without hydraulics`);
});

test('storage round-trip preserves locked preplaced hydraulics intact', () => {
  // Minimal localStorage polyfill for Node test environment
  const mem = new Map<string, string>();
  const origLS = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => Array.from(mem.keys())[i] ?? null,
    get length() {
      return mem.size;
    },
  };

  try {
    const lvl = HYDRAULIC_LEVELS[0];
    const fixed = getPreplacedHydraulics(lvl);
    const bp: BlueprintData = {
      nodes: [...lvl.solution.nodes],
      members: [...lvl.solution.members],
      hydraulics: fixed.map((h) => ({ ...h })),
    };

    const initial = loadSavedData();
    saveLevelBlueprint(initial, lvl.id, bp);
    const reloaded = loadSavedData();
    const savedBp = reloaded.blueprints[lvl.id];
    assert.ok(savedBp);
    const sanitized = sanitizeBlueprintHydraulics(lvl, savedBp);
    assert.equal(sanitized.hydraulics?.length, fixed.length);
    assert.equal(sanitized.hydraulics?.[0].locked, true);
  } finally {
    if (origLS === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = origLS;
    }
  }
});
