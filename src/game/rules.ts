import { HYDRAULIC_SPEC, MATERIALS } from './materials';
import {
  BlueprintData,
  HydraulicData,
  LevelDef,
  MaterialType,
  MemberData,
  NodeData,
  Vec2,
} from './types';

export const GRID_STEP = 0.5;
export const NODE_SNAP_RADIUS = 0.42;

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function snapToGrid(pos: Vec2, step: number = GRID_STEP): Vec2 {
  return {
    x: Math.round(pos.x / step) * step,
    y: Math.round(pos.y / step) * step,
  };
}

export function findSnapNode(
  pos: Vec2,
  nodes: NodeData[],
  radius: number = NODE_SNAP_RADIUS,
  excludeId?: string
): NodeData | null {
  let closest: NodeData | null = null;
  let bestDist = radius;
  for (const node of nodes) {
    if (excludeId && node.id === excludeId) continue;
    const d = distance(pos, node);
    if (d <= bestDist) {
      bestDist = d;
      closest = node;
    }
  }
  return closest;
}

export function clampToBuildBounds(pos: Vec2, bounds: LevelDef['buildBounds']): Vec2 {
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, pos.x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, pos.y)),
  };
}

export function calculateMemberCost(length: number, material: MaterialType): number {
  return Math.round(length * MATERIALS[material].costPerMeter);
}

export function calculateHydraulicCost(length: number): number {
  return Math.round(HYDRAULIC_SPEC.baseCost + length * HYDRAULIC_SPEC.costPerMeter);
}

export function clampHydraulicLength(
  value: number,
  min: number = HYDRAULIC_SPEC.minLength,
  max: number = HYDRAULIC_SPEC.maxLength
): number {
  const safeMin = Math.max(HYDRAULIC_SPEC.minLength, Math.min(HYDRAULIC_SPEC.maxLength, min));
  const safeMax = Math.max(safeMin, Math.min(HYDRAULIC_SPEC.maxLength, max));
  return Math.round(Math.max(safeMin, Math.min(safeMax, value)) * 100) / 100;
}

export function calculateBridgeCost(blueprint: BlueprintData): number {
  const nodeMap = new Map<string, NodeData>();
  for (const n of blueprint.nodes) nodeMap.set(n.id, n);

  let total = 0;
  for (const m of blueprint.members) {
    const a = nodeMap.get(m.a);
    const b = nodeMap.get(m.b);
    if (!a || !b) continue;
    total += calculateMemberCost(distance(a, b), m.material);
  }
  if (blueprint.hydraulics) {
    for (const h of blueprint.hydraulics) {
      const a = nodeMap.get(h.a);
      const b = nodeMap.get(h.b);
      if (!a || !b) continue;
      total += calculateHydraulicCost(distance(a, b));
    }
  }
  return total;
}

export interface MemberValidation {
  ok: boolean;
  length: number;
  cost: number;
  reason?: 'too-short' | 'too-long' | 'duplicate' | 'same-node';
}

export function validateMember(
  aPos: Vec2,
  bPos: Vec2,
  material: MaterialType,
  existingMembers: MemberData[],
  aId?: string,
  bId?: string
): MemberValidation {
  const spec = MATERIALS[material];
  const length = distance(aPos, bPos);
  const cost = calculateMemberCost(length, material);

  if (aId && bId && aId === bId) {
    return { ok: false, length, cost, reason: 'same-node' };
  }
  if (length < spec.minLength) {
    return { ok: false, length, cost, reason: 'too-short' };
  }
  if (length > spec.maxLength + 0.001) {
    return { ok: false, length, cost, reason: 'too-long' };
  }
  if (aId && bId) {
    const duplicate = existingMembers.some(
      (m) => (m.a === aId && m.b === bId) || (m.a === bId && m.b === aId)
    );
    if (duplicate) {
      return { ok: false, length, cost, reason: 'duplicate' };
    }
  }
  return { ok: true, length, cost };
}

export function validateHydraulic(
  aPos: Vec2,
  bPos: Vec2,
  existingHydraulics: HydraulicData[],
  aId?: string,
  bId?: string,
  existingMembers?: MemberData[]
): MemberValidation {
  const length = distance(aPos, bPos);
  const cost = calculateHydraulicCost(length);

  if (aId && bId && aId === bId) {
    return { ok: false, length, cost, reason: 'same-node' };
  }
  if (length < HYDRAULIC_SPEC.minLength) {
    return { ok: false, length, cost, reason: 'too-short' };
  }
  if (length > HYDRAULIC_SPEC.maxLength + 0.001) {
    return { ok: false, length, cost, reason: 'too-long' };
  }
  if (aId && bId) {
    const dupHyd = existingHydraulics.some(
      (h) => (h.a === aId && h.b === bId) || (h.a === bId && h.b === aId)
    );
    const dupMem = existingMembers?.some(
      (m) => (m.a === aId && m.b === bId) || (m.a === bId && m.b === aId)
    );
    if (dupHyd || dupMem) {
      return { ok: false, length, cost, reason: 'duplicate' };
    }
  }
  return { ok: true, length, cost };
}

export function pruneOrphanNodes(blueprint: BlueprintData): BlueprintData {
  const connected = new Set<string>();
  for (const m of blueprint.members) {
    connected.add(m.a);
    connected.add(m.b);
  }
  if (blueprint.hydraulics) {
    for (const h of blueprint.hydraulics) {
      connected.add(h.a);
      connected.add(h.b);
    }
  }
  const result: BlueprintData = {
    nodes: blueprint.nodes.filter((n) => n.fixed || connected.has(n.id)),
    members: blueprint.members,
  };
  if (blueprint.hydraulics) {
    result.hydraulics = blueprint.hydraulics;
  }
  return result;
}

export function pointToSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function findMemberAt(
  pos: Vec2,
  blueprint: BlueprintData,
  threshold: number = 0.28
): MemberData | null {
  const nodeMap = new Map<string, NodeData>();
  for (const n of blueprint.nodes) nodeMap.set(n.id, n);

  let best: MemberData | null = null;
  let bestDist = threshold;
  for (const m of blueprint.members) {
    const a = nodeMap.get(m.a);
    const b = nodeMap.get(m.b);
    if (!a || !b) continue;
    const d = pointToSegmentDistance(pos, a, b);
    if (d <= bestDist) {
      bestDist = d;
      best = m;
    }
  }
  return best;
}

export function findHydraulicAt(
  pos: Vec2,
  blueprint: BlueprintData,
  threshold: number = 0.34
): HydraulicData | null {
  if (!blueprint.hydraulics || blueprint.hydraulics.length === 0) return null;
  const nodeMap = new Map<string, NodeData>();
  for (const n of blueprint.nodes) nodeMap.set(n.id, n);

  let best: HydraulicData | null = null;
  let bestDist = threshold;
  for (const h of blueprint.hydraulics) {
    const a = nodeMap.get(h.a);
    const b = nodeMap.get(h.b);
    if (!a || !b) continue;
    const d = pointToSegmentDistance(pos, a, b);
    if (d <= bestDist) {
      bestDist = d;
      best = h;
    }
  }
  return best;
}

export function calculateStarRating(params: {
  cost: number;
  budget: number;
  brokenCount: number;
}): number {
  const { cost, budget, brokenCount } = params;
  if (cost <= budget && brokenCount === 0) return 3;
  if (cost <= budget) return 2;
  return 1;
}

export function formatCurrency(amount: number): string {
  return `$${Math.round(amount).toLocaleString('de-DE')}`;
}

export function formatLength(meters: number): string {
  return `${meters.toFixed(1).replace('.', ',')} m`;
}

export function stressToColor(stress: number): string {
  const s = Math.max(0, Math.min(1.2, stress));
  if (s < 0.45) {
    // Emerald green -> chartreuse
    const t = s / 0.45;
    const r = Math.round(34 + t * (163 - 34));
    const g = Math.round(177 + t * (198 - 177));
    const b = Math.round(96 + t * (48 - 96));
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (s < 0.8) {
    // Chartreuse -> amber-orange
    const t = (s - 0.45) / 0.35;
    const r = Math.round(163 + t * (245 - 163));
    const g = Math.round(198 + t * (130 - 198));
    const b = Math.round(48 + t * (32 - 48));
    return `rgb(${r}, ${g}, ${b})`;
  }
  // Amber-orange -> crimson red
  const t = Math.min(1, (s - 0.8) / 0.25);
  const r = Math.round(245 + t * (220 - 245));
  const g = Math.round(130 + t * (38 - 130));
  const b = Math.round(32 + t * (38 - 32));
  return `rgb(${r}, ${g}, ${b})`;
}

export function cloneBlueprint(bp: BlueprintData): BlueprintData {
  const copy: BlueprintData = {
    nodes: bp.nodes.map((n) => ({ ...n })),
    members: bp.members.map((m) => ({ ...m })),
  };
  if (bp.hydraulics && bp.hydraulics.length > 0) {
    copy.hydraulics = bp.hydraulics.map((h) => ({ ...h }));
  }
  return copy;
}
