import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBridgeCost,
  calculateStarRating,
  findMemberAt,
  findSnapNode,
  pruneOrphanNodes,
  snapToGrid,
  stressToColor,
  validateMember,
} from './rules';
import { BlueprintData } from './types';

test('snapToGrid snaps coordinates to nearest 0.5m increment', () => {
  assert.deepEqual(snapToGrid({ x: 1.24, y: -0.76 }), { x: 1.0, y: -1.0 });
  assert.deepEqual(snapToGrid({ x: 1.26, y: -0.74 }), { x: 1.5, y: -0.5 });
});

test('findSnapNode returns closest node inside radius', () => {
  const nodes = [
    { id: 'a', x: 0, y: 0, fixed: true },
    { id: 'b', x: 2, y: 0, fixed: false },
  ];
  assert.equal(findSnapNode({ x: 0.2, y: 0.1 }, nodes, 0.4)?.id, 'a');
  assert.equal(findSnapNode({ x: 1.0, y: 0.0 }, nodes, 0.4), null);
  assert.equal(findSnapNode({ x: 0.1, y: 0.0 }, nodes, 0.4, 'a'), null);
});

test('validateMember enforces min/max lengths and duplicates', () => {
  const existing = [{ id: 'm1', a: 'a', b: 'b', material: 'wood' as const }];
  assert.equal(validateMember({ x: 0, y: 0 }, { x: 2, y: 0 }, 'wood', existing, 'a', 'c').ok, true);
  assert.equal(validateMember({ x: 0, y: 0 }, { x: 5, y: 0 }, 'wood', existing, 'a', 'c').reason, 'too-long');
  assert.equal(validateMember({ x: 0, y: 0 }, { x: 0.2, y: 0 }, 'wood', existing, 'a', 'c').reason, 'too-short');
  assert.equal(validateMember({ x: 0, y: 0 }, { x: 2, y: 0 }, 'wood', existing, 'b', 'a').reason, 'duplicate');
  assert.equal(validateMember({ x: 0, y: 0 }, { x: 2, y: 0 }, 'cable', [], 'a', 'c').ok, true);
  assert.equal(validateMember({ x: 0, y: 0 }, { x: 6.5, y: 0 }, 'cable', [], 'a', 'c').ok, true);
});

test('calculateBridgeCost sums member length times material cost', () => {
  const bp: BlueprintData = {
    nodes: [
      { id: 'a', x: 0, y: 0, fixed: true },
      { id: 'b', x: 2, y: 0, fixed: false },
      { id: 'c', x: 1, y: -1, fixed: false },
    ],
    members: [
      { id: 'm1', a: 'a', b: 'b', material: 'road' }, // 2m * 200 = 400
      { id: 'm2', a: 'a', b: 'c', material: 'wood' }, // sqrt(2) * 100 = 141
    ],
  };
  assert.equal(calculateBridgeCost(bp), 541);
});

test('pruneOrphanNodes removes unattached non-fixed nodes but keeps anchors', () => {
  const bp: BlueprintData = {
    nodes: [
      { id: 'anchor', x: 0, y: 0, fixed: true },
      { id: 'used', x: 2, y: 0, fixed: false },
      { id: 'orphan', x: 5, y: -2, fixed: false },
    ],
    members: [{ id: 'm1', a: 'anchor', b: 'used', material: 'road' }],
  };
  const pruned = pruneOrphanNodes(bp);
  assert.deepEqual(
    pruned.nodes.map((n) => n.id),
    ['anchor', 'used']
  );
});

test('findMemberAt detects nearest segment within threshold', () => {
  const bp: BlueprintData = {
    nodes: [
      { id: 'a', x: 0, y: 0, fixed: true },
      { id: 'b', x: 4, y: 0, fixed: true },
    ],
    members: [{ id: 'm1', a: 'a', b: 'b', material: 'road' }],
  };
  assert.equal(findMemberAt({ x: 2, y: 0.1 }, bp, 0.25)?.id, 'm1');
  assert.equal(findMemberAt({ x: 2, y: 1.0 }, bp, 0.25), null);
});

test('calculateStarRating returns 1, 2, or 3 stars accurately', () => {
  assert.equal(calculateStarRating({ cost: 3000, budget: 4000, brokenCount: 0 }), 3);
  assert.equal(calculateStarRating({ cost: 3000, budget: 4000, brokenCount: 1 }), 2);
  assert.equal(calculateStarRating({ cost: 4500, budget: 4000, brokenCount: 0 }), 1);
});

test('stressToColor returns distinct rgb strings across stress spectrum', () => {
  const low = stressToColor(0.1);
  const mid = stressToColor(0.65);
  const high = stressToColor(1.0);
  assert.ok(low.startsWith('rgb('));
  assert.notEqual(low, mid);
  assert.notEqual(mid, high);
});
