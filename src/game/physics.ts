import { MATERIALS } from './materials';
import { getLevelHydraulicPolicy, getPreplacedHydraulics } from './rules';
import {
  BlueprintData,
  DynamicWaterConfig,
  HydraulicPhase,
  LevelDef,
  SimHydraulic,
  SimMember,
  SimNode,
  SimState,
  SimVehicle,
  SimWheel,
  TerrainSegment,
  VehicleSpec,
} from './types';

const GRAVITY = 9.81;
const SUBSTEPS = 10;
const SOLVER_ITERS = 6;
const FIXED_FRAME_DT = 1 / 60;
const LINEAR_DAMPING = 0.9994;
const WATER_DRAG = 0.94;
const MAX_NODE_SPEED = 38;
const OVERLOAD_GRACE_TIME = 0.05; // seconds before member fracture at 100% stress
const INSTANT_BREAK_STRESS = 1.65;
const HYDRAULIC_DEFAULT_COMPLIANCE = 0.00000018;
const HYDRAULIC_OVERLOAD_GRACE = 0.35; // seconds before actuator overload trip
const HYDRAULIC_INSTANT_FAIL = 1.95;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Samples the highest driveable terrain surface Y coordinate at world X.
 * Falls back to `fallbackY` if X lies over an open chasm/gap.
 */
export function sampleTerrainY(
  segments: TerrainSegment[],
  x: number,
  fallbackY: number = 0
): number {
  let found = false;
  let bestY = Number.POSITIVE_INFINITY;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg.driveable) continue;
    const minX = Math.min(seg.x1, seg.x2) - 1e-4;
    const maxX = Math.max(seg.x1, seg.x2) + 1e-4;
    if (x < minX || x > maxX) continue;
    const dx = seg.x2 - seg.x1;
    const t = Math.abs(dx) < 1e-6 ? 0 : Math.max(0, Math.min(1, (x - seg.x1) / dx));
    const y = seg.y1 + (seg.y2 - seg.y1) * t;
    if (!found || y < bestY) {
      bestY = y;
      found = true;
    }
  }
  return found ? bestY : fallbackY;
}

/**
 * Returns the slope angle (radians, negative = uphill left-to-right in screen Y-down coords)
 * of the driveable terrain segment at X.
 */
export function sampleTerrainSlopeAngle(segments: TerrainSegment[], x: number): number {
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg.driveable) continue;
    const minX = Math.min(seg.x1, seg.x2) - 1e-4;
    const maxX = Math.max(seg.x1, seg.x2) + 1e-4;
    if (x < minX || x > maxX) continue;
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    if (Math.abs(dx) < 1e-6) continue;
    return dx >= 0 ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
  }
  return 0;
}

/**
 * Evaluates maximum road/terrain slope percentage (rise/run * 100) for HUD readouts.
 */
export function computeMaxSlopePct(level: LevelDef, blueprint?: BlueprintData): number {
  let maxSlope = 0;
  for (const seg of level.terrainSegments) {
    if (!seg.driveable) continue;
    const dx = Math.abs(seg.x2 - seg.x1);
    if (dx < 0.25) continue;
    const pct = (Math.abs(seg.y2 - seg.y1) / dx) * 100;
    if (pct > maxSlope) maxSlope = pct;
  }
  if (blueprint) {
    const nodeMap = new Map(blueprint.nodes.map((n) => [n.id, n]));
    for (const m of blueprint.members) {
      if (m.material !== 'road') continue;
      const a = nodeMap.get(m.a);
      const b = nodeMap.get(m.b);
      if (!a || !b) continue;
      const dx = Math.abs(b.x - a.x);
      if (dx < 0.25) continue;
      const pct = (Math.abs(b.y - a.y) / dx) * 100;
      if (pct > maxSlope) maxSlope = pct;
    }
  }
  if (level.elevation) {
    const leftEdge = level.anchors.reduce((min, a) => (a.x < min ? a.x : min), -4);
    const rightEdge = level.anchors.reduce((max, a) => (a.x > max ? a.x : max), 4);
    const span = Math.max(1, rightEdge - leftEdge);
    const overallPct = (Math.abs(level.elevation.rightY - level.elevation.leftY) / span) * 100;
    if (overallPct > maxSlope) maxSlope = overallPct;
  }
  return Math.round(maxSlope * 10) / 10;
}

/**
 * Computes current water level and horizontal flow current at simulation time `t`.
 */
export function evaluateWaterLevel(
  baseLevel: number,
  config: DynamicWaterConfig | undefined,
  t: number
): { level: number; current: number } {
  if (!config || config.mode === 'static') {
    return { level: baseLevel, current: config?.currentForce ?? 0 };
  }
  const start = config.startTime;
  const dur = Math.max(0.25, config.duration);
  const current = config.currentForce ?? 0;

  if (config.mode === 'flood' || config.mode === 'drain' || config.mode === 'lock') {
    if (t <= start) return { level: config.baseLevel, current };
    const p = smoothstep((t - start) / dur);
    return {
      level: config.baseLevel + (config.targetLevel - config.baseLevel) * p,
      current,
    };
  }

  // Tide oscillates smoothly between baseLevel and targetLevel
  if (t <= start) return { level: config.baseLevel, current };
  const wave = 0.5 - 0.5 * Math.cos(((t - start) * Math.PI * 2) / dur);
  return {
    level: config.baseLevel + (config.targetLevel - config.baseLevel) * wave,
    current,
  };
}

function getHydraulicSpan(h: SimHydraulic): { startLen: number; endLen: number } {
  const { minLength, maxLength, extendedLength } = h.def;
  const startLen = Math.max(minLength, Math.min(maxLength, h.startLength));
  const endLen = Math.max(minLength, Math.min(maxLength, extendedLength));
  return { startLen, endLen };
}

/**
 * Switches one or all hydraulic actuators to manual mode and smoothly targets `target01` (0..1).
 * The solver slew-rate limits actual cylinder travel per substep so motion stays fluid and jerk-free.
 */
export function setHydraulicTarget(
  sim: SimState,
  id: string | 'all',
  target01: number
): boolean {
  const clamped = Math.max(0, Math.min(1, target01));
  let changed = false;
  for (const h of sim.hydraulics) {
    if (id !== 'all' && h.def.id !== id) continue;
    if (h.failed) continue;
    h.controlMode = 'manual';
    h.manualTarget = clamped;
    changed = true;
  }
  return changed;
}

/**
 * Returns one or all hydraulic actuators to automatic timeline mode.
 */
export function resetHydraulicAuto(sim: SimState, id: string | 'all' = 'all'): void {
  for (const h of sim.hydraulics) {
    if (id !== 'all' && h.def.id !== id) continue;
    if (h.failed) continue;
    h.controlMode = 'auto';
  }
}

function evaluateHydraulicTarget(
  h: SimHydraulic,
  t: number,
  subDt: number = 0
): { targetLen: number; position: number; phase: HydraulicPhase } {
  const { startTime, duration, holdDuration = 0, cycle = false } = h.def;
  const { startLen, endLen } = getHydraulicSpan(h);
  const dur = Math.max(0.15, duration);
  const span = endLen - startLen;

  if (h.failed) {
    return { targetLen: h.actualLength, position: h.position, phase: 'failed' };
  }

  // Manual live control: smooth slew-rate limited stroke toward manualTarget
  if (h.controlMode === 'manual') {
    const desiredLen = startLen + span * h.manualTarget;
    const defaultSpeed = Math.max(0.55, Math.abs(span) / Math.max(0.45, dur));
    const maxSpeed = h.def.maxSpeed ?? defaultSpeed;
    let nextLen = h.currentTargetLength;
    if (subDt > 0) {
      const diff = desiredLen - nextLen;
      const maxStep = maxSpeed * subDt;
      if (Math.abs(diff) <= maxStep) {
        nextLen = desiredLen;
      } else {
        nextLen += Math.sign(diff) * maxStep;
      }
    }
    const pos = Math.abs(span) < 1e-4 ? h.manualTarget : Math.max(0, Math.min(1, (nextLen - startLen) / span));
    const moving = Math.abs(desiredLen - nextLen) > 0.008;
    let phase: HydraulicPhase = 'holding';
    if (moving) {
      const extending = (desiredLen - nextLen) * (span >= 0 ? 1 : -1) > 0;
      phase = extending ? 'extending' : 'retracting';
    } else if (pos <= 0.01) {
      phase = 'idle';
    }
    return { targetLen: nextLen, position: pos, phase };
  }

  if (t < startTime) {
    return { targetLen: startLen, position: 0, phase: 'idle' };
  }

  const elapsed = t - startTime;
  if (elapsed <= dur) {
    const p = smoothstep(elapsed / dur);
    return {
      targetLen: startLen + span * p,
      position: p,
      phase: 'extending',
    };
  }

  if (!cycle || elapsed <= dur + holdDuration) {
    return { targetLen: endLen, position: 1, phase: 'holding' };
  }

  const retElapsed = elapsed - dur - holdDuration;
  if (retElapsed <= dur) {
    const p = 1 - smoothstep(retElapsed / dur);
    return {
      targetLen: startLen + span * p,
      position: p,
      phase: 'retracting',
    };
  }

  return { targetLen: startLen, position: 0, phase: 'idle' };
}

function createWheel(x: number, y: number, spec: VehicleSpec): SimWheel {
  const halfMass = spec.mass * 0.5;
  return {
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    radius: spec.wheelRadius,
    invMass: 1 / halfMass,
    angle: 0,
    grounded: false,
    hitWater: false,
  };
}

export function createSimulation(level: LevelDef, blueprint: BlueprintData): SimState {
  const idToIndex = new Map<string, number>();
  const pivotIds = new Set((level.pivots ?? []).map((p) => p.nodeId));
  const movableMemberIds = new Set<string>();
  for (const md of level.movableDecks ?? []) {
    for (const mid of md.memberIds) movableMemberIds.add(mid);
  }
  const counterweightByNode = new Map<string, number>();
  for (const md of level.movableDecks ?? []) {
    if (md.counterweight) {
      counterweightByNode.set(
        md.counterweight.nodeId,
        (counterweightByNode.get(md.counterweight.nodeId) ?? 0) + md.counterweight.mass
      );
    }
  }

  const nodes: SimNode[] = blueprint.nodes.map((n, i) => {
    idToIndex.set(n.id, i);
    return {
      id: n.id,
      x: n.x,
      y: n.y,
      px: n.x,
      py: n.y,
      vx: 0,
      vy: 0,
      invMass: 0,
      fixed: n.fixed,
      anchorKind: n.anchorKind,
      isPivot: Boolean(n.isPivot || pivotIds.has(n.id)),
      guideX: n.guideX,
    };
  });

  // Compute node masses from connected member lengths & densities (+ optional extra/counterweight masses)
  const nodeMass = new Array<number>(nodes.length).fill(0);
  const members: SimMember[] = [];

  for (const m of blueprint.members) {
    const aIndex = idToIndex.get(m.a);
    const bIndex = idToIndex.get(m.b);
    if (aIndex === undefined || bIndex === undefined || aIndex === bIndex) continue;
    const na = nodes[aIndex];
    const nb = nodes[bIndex];
    const restLength = Math.hypot(nb.x - na.x, nb.y - na.y);
    if (restLength < 0.05) continue;

    const spec = MATERIALS[m.material];
    const halfMemberMass = restLength * spec.density * 0.5;
    nodeMass[aIndex] += halfMemberMass;
    nodeMass[bIndex] += halfMemberMass;

    members.push({
      id: m.id,
      aIndex,
      bIndex,
      material: m.material,
      restLength,
      broken: false,
      movable: Boolean(m.movable || movableMemberIds.has(m.id)),
      force: 0,
      stress: 0,
      peakStress: 0,
      overloadTime: 0,
      strain: 0,
    });
  }

  for (let i = 0; i < nodes.length; i++) {
    const bpNode = blueprint.nodes[i];
    const extra = (bpNode.extraMass ?? 0) + (counterweightByNode.get(bpNode.id) ?? 0);
    if (nodes[i].fixed) {
      nodes[i].invMass = 0;
    } else {
      // Minimum gusset joint mass keeps unloaded dangling nodes rock-stable
      const totalMass = Math.max(20, nodeMass[i] + 12 + extra);
      nodes[i].invMass = 1 / totalMass;
    }
  }

  // Initialize real hydraulic actuators while strictly enforcing the level's hydraulic policy
  const hydPolicy = getLevelHydraulicPolicy(level);
  const hydraulics: SimHydraulic[] = [];
  const seenHydIds = new Set<string>();
  const levelFixedDefs = hydPolicy.enabled ? getPreplacedHydraulics(level) : [];
  const levelFixedIds = new Set(levelFixedDefs.map((h) => h.id));
  const allowedDefs = [...levelFixedDefs];
  if (hydPolicy.enabled && hydPolicy.placementAllowed) {
    let playerCount = 0;
    for (const bh of blueprint.hydraulics ?? []) {
      if (levelFixedIds.has(bh.id) || bh.locked) continue;
      if (hydPolicy.maxCylinders !== null && playerCount >= hydPolicy.maxCylinders) break;
      allowedDefs.push(bh);
      playerCount++;
    }
  }
  for (const hDef of allowedDefs) {
    if (seenHydIds.has(hDef.id)) continue;
    seenHydIds.add(hDef.id);
    const aIndex = idToIndex.get(hDef.anchorId);
    const bIndex = idToIndex.get(hDef.targetId);
    if (aIndex === undefined || bIndex === undefined || aIndex === bIndex) continue;
    const na = nodes[aIndex];
    const nb = nodes[bIndex];
    const initialDist = Math.hypot(nb.x - na.x, nb.y - na.y);
    const startLen = Math.max(
      hDef.minLength,
      Math.min(hDef.maxLength, hDef.retractedLength ?? initialDist)
    );
    const mode = hDef.controlMode ?? 'auto';
    const initialManualTarget = Math.max(0, Math.min(1, hDef.manualTarget ?? 0));
    hydraulics.push({
      def: hDef,
      aIndex,
      bIndex,
      startLength: startLen,
      currentTargetLength: startLen,
      actualLength: initialDist,
      position: 0,
      force: 0,
      loadRatio: 0,
      peakLoadRatio: 0,
      velocity: 0,
      phase: 'idle',
      overloadTime: 0,
      failed: false,
      controlMode: mode,
      manualTarget: initialManualTarget,
      sagOffset: 0,
    });
  }

  const leftY = level.elevation?.leftY ?? 0;
  const rightY = level.elevation?.rightY ?? 0;
  const gravityScale = level.gravityScale ?? 1;
  const iceSurface = level.iceSurface ?? false;
  const bonusStars = (level.bonusStars ?? []).map((s) => ({
    x: s.x,
    y: s.y,
    collected: false,
  }));

  // Vehicles spawn on their true local terrain elevations (rear & front wheels follow slope!)
  const vehicles: SimVehicle[] = level.vehicles.map((spec) => {
    const rearX = spec.startX - spec.wheelBase * 0.5;
    const frontX = spec.startX + spec.wheelBase * 0.5;
    const fallbackStartY = spec.startY ?? leftY;
    const rearGroundY = sampleTerrainY(level.terrainSegments, rearX, fallbackStartY);
    const frontGroundY = sampleTerrainY(level.terrainSegments, frontX, fallbackStartY);
    const rearY = rearGroundY - spec.wheelRadius;
    const frontY = frontGroundY - spec.wheelRadius;
    const rear = createWheel(rearX, rearY, spec);
    const front = createWheel(frontX, frontY, spec);
    const angle = Math.atan2(frontY - rearY, frontX - rearX);
    const upX = Math.sin(angle);
    const upY = -Math.cos(angle);
    const midX = (rearX + frontX) * 0.5;
    const midY = (rearY + frontY) * 0.5;
    const targetGoalY = spec.goalY ?? sampleTerrainY(level.terrainSegments, spec.goalX, rightY);

    return {
      spec,
      rear,
      front,
      cx: midX + upX * (spec.bodyHeight * 0.52),
      cy: midY + upY * (spec.bodyHeight * 0.52),
      angle,
      goalY: targetGoalY,
      reachedGoal: false,
      failed: false,
      stuckTime: 0,
      elapsed: 0,
      maxXReached: midX,
      flippedTime: 0,
    };
  });

  const baseWaterLevel = level.waterConfig?.baseLevel ?? level.waterLevel;
  const initWater = evaluateWaterLevel(baseWaterLevel, level.waterConfig, 0);

  return {
    levelId: level.id,
    nodes,
    members,
    hydraulics,
    pivots: level.pivots ?? [],
    vehicles,
    terrainSegments: level.terrainSegments,
    baseWaterLevel,
    waterLevel: initWater.level,
    waterCurrent: initWater.current,
    waterConfig: level.waterConfig,
    goalY: sampleTerrainY(level.terrainSegments, level.goalX, rightY),
    wind: level.wind,
    gravityScale,
    iceSurface,
    bonusStars,
    starsCollected: 0,
    time: 0,
    status: 'running',
    brokenCount: 0,
    maxStress: 0,
    maxHydraulicLoad: 0,
    hydraulicPositionAvg: hydraulics.length > 0 ? 0 : 1,
    vehiclesArrived: 0,
    events: [],
  };
}

function solveWheelOnSegment(
  wheel: SimWheel,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  invMassA: number,
  invMassB: number,
  targetDriveSpeed: number,
  subDt: number,
  gravity: number,
  friction: number,
  surfaceVx: number,
  surfaceVy: number,
  applyToEndpoints: (dxA: number, dyA: number, dxB: number, dyB: number) => void
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-8) return false;

  const t = Math.max(0, Math.min(1, ((wheel.x - ax) * abx + (wheel.y - ay) * aby) / lenSq));
  const px = ax + t * abx;
  const py = ay + t * aby;

  const nx = wheel.x - px;
  const ny = wheel.y - py;
  const distSq = nx * nx + ny * ny;
  const r = wheel.radius;
  if (distSq >= r * r || distSq < 1e-10) return false;

  const dist = Math.sqrt(distSq);
  const ux = nx / dist;
  const uy = ny / dist;

  // Compute upward-facing segment normal so steep sloped & bascule decks collide accurately
  const len = Math.sqrt(lenSq);
  let tx = abx / len;
  let ty = aby / len;
  if (tx < 0) {
    tx = -tx;
    ty = -ty;
  }
  const segUpX = ty;
  const segUpY = -tx;
  const normalDot = ux * segUpX + uy * segUpY;
  // Reject true underside contacts so vehicles never teleport up through a deck from underneath
  if (normalDot < -0.25 && uy > 0.35) return false;

  const pen = r - dist;
  const wA = (1 - t) * (1 - t) * invMassA;
  const wB = t * t * invMassB;
  const wSum = wheel.invMass + wA + wB;
  if (wSum <= 1e-10) return false;

  const delta = pen / wSum;
  wheel.x += ux * delta * wheel.invMass;
  wheel.y += uy * delta * wheel.invMass;

  if (invMassA > 0 || invMassB > 0) {
    const pushA = -delta * (1 - t) * invMassA;
    const pushB = -delta * t * invMassB;
    applyToEndpoints(ux * pushA, uy * pushA, ux * pushB, uy * pushB);
  }

  // Match vertical motion of lifting/bascule bridge decks tightly so wheels never slip through rising platforms
  if (surfaceVy < -0.05 && wheel.vy > surfaceVy) {
    wheel.vy = wheel.vy * 0.25 + surfaceVy * 0.75;
  } else if (surfaceVy > 0.05 && wheel.vy < surfaceVy && normalDot > 0.5) {
    wheel.vy = wheel.vy * 0.65 + surfaceVy * 0.35;
  }

  if (targetDriveSpeed > 0) {
    const relVx = wheel.vx - surfaceVx;
    const relVy = wheel.vy - surfaceVy;
    const currentTangentialVel = relVx * tx + relVy * ty;
    const speedErr = targetDriveSpeed - currentTangentialVel;
    // Compensate for gravity component along slope so heavy trucks climb realistic grades reliably
    // (ty < 0 means uphill left-to-right in Y-down coordinates)
    const gravitySlopeAssist = -ty * gravity;
    const rawAccel = speedErr * (6.8 * Math.max(0.4, friction)) + gravitySlopeAssist;
    const maxAccel = 10.5 * Math.max(0.55, friction);
    const accel = Math.max(-6.5, Math.min(maxAccel, rawAccel));
    wheel.vx += tx * accel * subDt;
    wheel.vy += ty * accel * subDt;
  }

  wheel.grounded = true;
  return true;
}

function solvePointOnTerrain(node: SimNode, seg: TerrainSegment) {
  if (node.fixed || node.invMass <= 0) return;
  const abx = seg.x2 - seg.x1;
  const aby = seg.y2 - seg.y1;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-8) return;

  const t = Math.max(0, Math.min(1, ((node.x - seg.x1) * abx + (node.y - seg.y1) * aby) / lenSq));
  const px = seg.x1 + t * abx;
  const py = seg.y1 + t * aby;
  const nx = node.x - px;
  const ny = node.y - py;
  const distSq = nx * nx + ny * ny;
  const pad = 0.08;
  if (distSq >= pad * pad || distSq < 1e-10) return;

  const dist = Math.sqrt(distSq);
  const ux = nx / dist;
  const uy = ny / dist;
  if (uy > 0.5) return;
  node.x += ux * (pad - dist);
  node.y += uy * (pad - dist);
}

/**
 * Advances simulation by one clamped frame dt (seconds).
 * Mutates `sim` in place for zero-GC 60fps simulation.
 */
export function stepSimulation(
  sim: SimState,
  frameDt: number = FIXED_FRAME_DT,
  opts?: { allowBreak?: boolean; allowEnd?: boolean }
): void {
  const allowBreak = opts?.allowBreak ?? true;
  const allowEnd = opts?.allowEnd ?? true;

  sim.events.length = 0;
  const dt = Math.min(frameDt, 0.05);
  const subDt = dt / SUBSTEPS;
  const subDtSq = subDt * subDt;

  // Update dynamic water level & hydrodynamic current
  const waterEval = evaluateWaterLevel(sim.baseWaterLevel, sim.waterConfig, sim.time);
  sim.waterLevel = waterEval.level;
  sim.waterCurrent = waterEval.current;

  // Per-substep Lagrange multiplier accumulators for exact axial forces (Newtons)
  const lambdas = new Float64Array(sim.members.length);
  const stepMaxForce = new Float64Array(sim.members.length);
  const hLambdas = new Float64Array(sim.hydraulics.length);
  const hStepMaxForce = new Float64Array(sim.hydraulics.length);

  const gravity = GRAVITY * (sim.gravityScale ?? 1);
  const currentWind = sim.wind
    ? sim.wind.force +
      Math.sin((sim.time * Math.PI * 2) / Math.max(0.8, sim.wind.gustPeriod)) * sim.wind.gustAmp
    : 0;

  for (let s = 0; s < SUBSTEPS; s++) {
    lambdas.fill(0);
    hLambdas.fill(0);
    const subTime = sim.time + (s + 1) * subDt;

    // Update hydraulic actuator target lengths for this substep (accounting for smooth manual slew & overload sag)
    for (let hi = 0; hi < sim.hydraulics.length; hi++) {
      const h = sim.hydraulics[hi];
      const evalH = evaluateHydraulicTarget(h, subTime, subDt);
      h.currentTargetLength = evalH.targetLen;
    }

    // 1. Integrate free bridge nodes (semi-implicit symplectic / XPBD prediction)
    for (let i = 0; i < sim.nodes.length; i++) {
      const n = sim.nodes[i];
      if (n.fixed) continue;
      n.px = n.x;
      n.py = n.y;
      const inWater = n.y > sim.waterLevel;
      n.vx += (currentWind + (inWater ? sim.waterCurrent : 0)) * subDt;
      n.vy += gravity * subDt;
      const drag = inWater ? WATER_DRAG : LINEAR_DAMPING;
      n.vx *= drag;
      n.vy *= drag;
      // Numerical safety clamp
      if (n.vx > MAX_NODE_SPEED) n.vx = MAX_NODE_SPEED;
      else if (n.vx < -MAX_NODE_SPEED) n.vx = -MAX_NODE_SPEED;
      if (n.vy > MAX_NODE_SPEED) n.vy = MAX_NODE_SPEED;
      else if (n.vy < -MAX_NODE_SPEED) n.vy = -MAX_NODE_SPEED;
      n.x += n.vx * subDt;
      n.y += n.vy * subDt;
    }

    // 2. Integrate vehicle wheels
    for (let i = 0; i < sim.vehicles.length; i++) {
      const v = sim.vehicles[i];
      v.elapsed += subDt;
      const wheels = [v.rear, v.front];
      for (const w of wheels) {
        w.px = w.x;
        w.py = w.y;
        w.vy += gravity * subDt;
        const inWater = w.y + w.radius > sim.waterLevel;
        if (inWater) {
          if (!w.hitWater && Math.abs(w.vy) > 1.2) {
            w.hitWater = true;
            sim.events.push({
              type: 'splash',
              x: w.x,
              y: sim.waterLevel,
              intensity: Math.min(1.5, Math.abs(w.vy) * 0.2),
            });
          }
          // Buoyancy + horizontal current drag
          w.vx += sim.waterCurrent * 0.55 * subDt;
          w.vy -= 5.2 * subDt;
          w.vx *= 0.96;
          w.vy *= 0.96;
        }
        w.x += w.vx * subDt;
        w.y += w.vy * subDt;
        w.grounded = false;
      }
    }

    // 3. XPBD Constraint Solver Iterations
    for (let iter = 0; iter < SOLVER_ITERS; iter++) {
      // 3a. Distance constraints for intact bridge members
      for (let i = 0; i < sim.members.length; i++) {
        const m = sim.members[i];
        if (m.broken) continue;

        const a = sim.nodes[m.aIndex];
        const b = sim.nodes[m.bIndex];
        const wSum = a.invMass + b.invMass;
        if (wSum === 0) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-7) continue;

        const spec = MATERIALS[m.material];
        const C = dist - m.restLength;
        // Tension-only cables exert zero force when slack/compressed
        if (spec.tensionOnly && C <= 0) continue;

        const alpha = spec.compliance / subDtSq;
        const deltaLambda = (-C - alpha * lambdas[i]) / (wSum + alpha);
        lambdas[i] += deltaLambda;

        const nx = dx / dist;
        const ny = dy / dist;
        const px = deltaLambda * nx;
        const py = deltaLambda * ny;

        if (!a.fixed) {
          a.x -= a.invMass * px;
          a.y -= a.invMass * py;
        }
        if (!b.fixed) {
          b.x += b.invMass * px;
          b.y += b.invMass * py;
        }
      }

      // 3a-bis. Hydraulic actuator length constraints (real force transmission!)
      for (let hi = 0; hi < sim.hydraulics.length; hi++) {
        const h = sim.hydraulics[hi];
        if (h.failed) continue;
        const a = sim.nodes[h.aIndex];
        const b = sim.nodes[h.bIndex];
        const wSum = a.invMass + b.invMass;
        if (wSum === 0) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-7) continue;

        const effectiveTarget = Math.max(
          h.def.minLength,
          Math.min(h.def.maxLength, h.currentTargetLength - h.sagOffset)
        );
        const C = dist - effectiveTarget;
        const compliance = h.def.compliance ?? HYDRAULIC_DEFAULT_COMPLIANCE;
        const alpha = compliance / subDtSq;
        const deltaLambda = (-C - alpha * hLambdas[hi]) / (wSum + alpha);
        hLambdas[hi] += deltaLambda;

        const nx = dx / dist;
        const ny = dy / dist;
        const px = deltaLambda * nx;
        const py = deltaLambda * ny;

        if (!a.fixed) {
          a.x -= a.invMass * px;
          a.y -= a.invMass * py;
        }
        if (!b.fixed) {
          b.x += b.invMass * px;
          b.y += b.invMass * py;
        }
      }

      // 3a-ter. Vertical guide rail constraints for hydraulic lift tower decks
      for (let i = 0; i < sim.nodes.length; i++) {
        const n = sim.nodes[i];
        if (!n.fixed && n.guideX !== undefined) {
          n.x = n.guideX;
        }
      }

      // 3b. Vehicle wheelbase distance constraints & wheel-road contacts
      for (let vi = 0; vi < sim.vehicles.length; vi++) {
        const v = sim.vehicles[vi];
        const delay = v.spec.startDelay ?? 0;
        const shouldDrive = !v.reachedGoal && !v.failed && v.elapsed >= delay;
        const targetSpeed = shouldDrive ? v.spec.targetSpeed : 0;

        // Rigid wheelbase constraint between rear and front wheel
        const dx = v.front.x - v.rear.x;
        const dy = v.front.y - v.rear.y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-6) {
          const err = d - v.spec.wheelBase;
          const wSum = v.rear.invMass + v.front.invMass;
          const corr = (err / wSum) * 0.92;
          const nx = dx / d;
          const ny = dy / d;
          v.rear.x += nx * corr * v.rear.invMass;
          v.rear.y += ny * corr * v.rear.invMass;
          v.front.x -= nx * corr * v.front.invMass;
          v.front.y -= ny * corr * v.front.invMass;
        }

        const wheels = [v.rear, v.front];
        for (const w of wheels) {
          // Terrain segments
          for (const seg of sim.terrainSegments) {
            if (!seg.driveable) continue;
            const segFriction = (seg.friction ?? 1) * (sim.iceSurface ? 0.65 : 1);
            solveWheelOnSegment(
              w,
              seg.x1,
              seg.y1,
              seg.x2,
              seg.y2,
              0,
              0,
              iter === 0 ? targetSpeed : 0,
              subDt,
              gravity,
              segFriction,
              0,
              0,
              () => {}
            );
          }

          // Intact road members (including hydraulically moving decks!)
          for (let mi = 0; mi < sim.members.length; mi++) {
            const m = sim.members[mi];
            if (m.broken || m.material !== 'road') continue;
            const a = sim.nodes[m.aIndex];
            const b = sim.nodes[m.bIndex];
            const surfVx = (a.vx + b.vx) * 0.5;
            const surfVy = (a.vy + b.vy) * 0.5;
            solveWheelOnSegment(
              w,
              a.x,
              a.y,
              b.x,
              b.y,
              a.invMass,
              b.invMass,
              iter === 0 ? targetSpeed : 0,
              subDt,
              gravity,
              sim.iceSurface ? 0.65 : 1,
              surfVx,
              surfVy,
              (dxA, dyA, dxB, dyB) => {
                if (!a.fixed) {
                  a.x += dxA;
                  a.y += dyA;
                }
                if (!b.fixed) {
                  b.x += dxB;
                  b.y += dyB;
                }
              }
            );
          }
        }
      }

      // 3c. Node-terrain collision so falling debris bounces off cliffs
      if (iter === SOLVER_ITERS - 1) {
        for (const n of sim.nodes) {
          if (n.fixed) continue;
          for (const seg of sim.terrainSegments) {
            solvePointOnTerrain(n, seg);
          }
        }
      }
    }

    // 4. Update velocities from corrected positions
    for (const n of sim.nodes) {
      if (n.fixed) continue;
      n.vx = (n.x - n.px) / subDt;
      n.vy = (n.y - n.py) / subDt;
      if (n.vx > MAX_NODE_SPEED) n.vx = MAX_NODE_SPEED;
      else if (n.vx < -MAX_NODE_SPEED) n.vx = -MAX_NODE_SPEED;
      if (n.vy > MAX_NODE_SPEED) n.vy = MAX_NODE_SPEED;
      else if (n.vy < -MAX_NODE_SPEED) n.vy = -MAX_NODE_SPEED;
    }

    for (const v of sim.vehicles) {
      for (const w of [v.rear, v.front]) {
        const prevVx = w.vx;
        w.vx = (w.x - w.px) / subDt;
        w.vy = (w.y - w.py) / subDt;
        if (w.grounded) {
          if (v.reachedGoal) {
            w.vx *= sim.iceSurface ? 0.985 : 0.96;
          } else if (!v.failed && v.elapsed >= (v.spec.startDelay ?? 0)) {
            const blend = sim.iceSurface ? 0.5 : 0.72;
            const blended = w.vx * blend + prevVx * (1 - blend);
            const maxMul = sim.iceSurface ? 1.5 : 1.38;
            w.vx = Math.max(-6, Math.min(v.spec.targetSpeed * maxMul, blended));
          }
        }
        w.angle += (w.vx * subDt) / w.radius;
      }
    }

    // 5. Track peak member & hydraulic axial forces in this substep
    for (let i = 0; i < sim.members.length; i++) {
      const m = sim.members[i];
      if (m.broken) continue;
      const f = -lambdas[i] / subDtSq;
      if (Math.abs(f) > Math.abs(stepMaxForce[i])) {
        stepMaxForce[i] = f;
      }
    }
    for (let hi = 0; hi < sim.hydraulics.length; hi++) {
      const h = sim.hydraulics[hi];
      if (h.failed) continue;
      const f = -hLambdas[hi] / subDtSq;
      if (Math.abs(f) > Math.abs(hStepMaxForce[hi])) {
        hStepMaxForce[hi] = f;
      }
    }
  }

  // 6. Compute smoothed stress & fracture broken members once per frame
  let frameMaxStress = 0;
  for (let i = 0; i < sim.members.length; i++) {
    const m = sim.members[i];
    if (m.broken) continue;

    const a = sim.nodes[m.aIndex];
    const b = sim.nodes[m.bIndex];
    const curLen = Math.hypot(b.x - a.x, b.y - a.y);
    const strain = (curLen - m.restLength) / Math.max(0.1, m.restLength);
    m.strain = strain;

    const spec = MATERIALS[m.material];
    const force = stepMaxForce[i];
    m.force = force;

    let rawStress = 0;
    if (force >= 0) {
      rawStress = force / spec.maxTension;
    } else if (!spec.tensionOnly) {
      rawStress = Math.abs(force) / spec.maxCompression;
    }

    // Smooth visual stress so bars stay calm and readable
    m.stress = m.stress * 0.65 + rawStress * 0.35;
    if (rawStress > m.peakStress) m.peakStress = rawStress;
    if (m.stress > frameMaxStress) frameMaxStress = m.stress;

    if (allowBreak) {
      if (rawStress >= 1.0) {
        m.overloadTime += dt;
      } else {
        m.overloadTime = Math.max(0, m.overloadTime - dt * 2.0);
      }

      if (m.overloadTime >= OVERLOAD_GRACE_TIME || rawStress >= INSTANT_BREAK_STRESS) {
        m.broken = true;
        sim.brokenCount++;
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        sim.events.push({
          type: 'break',
          x: midX,
          y: midY,
          material: m.material,
          force: Math.abs(force),
        });
      }
    }
  }
  sim.maxStress = Math.max(sim.maxStress, frameMaxStress);

  // 6b. Update hydraulic actuator telemetry, counterweight load relief & overload protection
  let hPosSum = 0;
  let frameMaxHLoad = 0;
  for (let hi = 0; hi < sim.hydraulics.length; hi++) {
    const h = sim.hydraulics[hi];
    const a = sim.nodes[h.aIndex];
    const b = sim.nodes[h.bIndex];
    const prevLen = h.actualLength;
    const curLen = Math.hypot(b.x - a.x, b.y - a.y);
    h.actualLength = curLen;
    h.velocity = (curLen - prevLen) / Math.max(1e-4, dt);

    const prevPhase = h.phase;
    const evalH = evaluateHydraulicTarget(h, sim.time + dt, 0);
    h.phase = evalH.phase;
    h.position = evalH.position;
    if (h.phase !== prevPhase) {
      sim.events.push({ type: 'hydraulic_phase', id: h.def.id, phase: h.phase });
    }

    if (!h.failed) {
      const rawForce = hStepMaxForce[hi];
      const counterweightRelief = (h.def.counterweightKg ?? 0) * gravity;
      const effectiveForceMag = Math.max(0, Math.abs(rawForce) - counterweightRelief * 0.5);
      h.force = rawForce;
      const rawLoad = effectiveForceMag / Math.max(1, h.def.maxForce);
      h.loadRatio = h.loadRatio * 0.65 + rawLoad * 0.35;
      if (rawLoad > h.peakLoadRatio) h.peakLoadRatio = rawLoad;
      if (h.loadRatio > frameMaxHLoad) frameMaxHLoad = h.loadRatio;

      // Controlled hydraulic sag/yielding when overloaded: cylinder compresses slightly under extreme load
      if (rawLoad > 1.0 && rawForce < 0) {
        const yieldRate = Math.min(1.4, (rawLoad - 1.0) * 1.1);
        h.sagOffset = Math.min(0.65, h.sagOffset + yieldRate * dt);
      } else if (rawLoad < 0.85 && h.sagOffset > 0) {
        h.sagOffset = Math.max(0, h.sagOffset - 0.5 * dt);
      }

      if (allowBreak) {
        if (rawLoad >= 1.0) {
          h.overloadTime += dt;
        } else {
          h.overloadTime = Math.max(0, h.overloadTime - dt * 1.5);
        }
        if (h.overloadTime >= HYDRAULIC_OVERLOAD_GRACE || rawLoad >= HYDRAULIC_INSTANT_FAIL) {
          h.failed = true;
          h.phase = 'failed';
          sim.brokenCount++;
          sim.events.push({
            type: 'hydraulic_overload',
            id: h.def.id,
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5,
            force: Math.abs(rawForce),
          });
        }
      }
    }
    hPosSum += h.position;
  }
  sim.maxHydraulicLoad = Math.max(sim.maxHydraulicLoad, frameMaxHLoad);
  sim.hydraulicPositionAvg =
    sim.hydraulics.length > 0 ? hPosSum / sim.hydraulics.length : 1;

  // 7. Update derived vehicle chassis pose & evaluate win/fail
  let arrived = 0;
  let anyFailed = false;
  let failReason: 'water' | 'flipped' | 'stalled' | undefined;
  let failPos = { x: 0, y: 0 };

  for (const v of sim.vehicles) {
    const midX = (v.rear.x + v.front.x) * 0.5;
    const midY = (v.rear.y + v.front.y) * 0.5;
    const dx = v.front.x - v.rear.x;
    const dy = v.front.y - v.rear.y;
    v.angle = Math.atan2(dy, dx);
    // Perpendicular upward normal from axle line
    const upX = Math.sin(v.angle);
    const upY = -Math.cos(v.angle);
    v.cx = midX + upX * (v.spec.bodyHeight * 0.52);
    v.cy = midY + upY * (v.spec.bodyHeight * 0.52);

    if (midX > v.maxXReached) {
      v.maxXReached = midX;
      v.stuckTime = 0;
    } else if (!v.reachedGoal && !v.failed && v.elapsed > (v.spec.startDelay ?? 0) + 1.0) {
      v.stuckTime += dt;
    }

    // Check water plunge against LIVE dynamic water level
    if (!v.failed && !v.reachedGoal && midY > sim.waterLevel + 0.35) {
      v.failed = true;
      v.failReason = 'water';
      sim.events.push({ type: 'fail', reason: 'water', x: midX, y: sim.waterLevel });
    }

    // Check flipped upside down
    if (!v.failed && !v.reachedGoal && Math.abs(v.angle) > Math.PI * 0.62) {
      v.flippedTime += dt;
      if (v.flippedTime > 0.7) {
        v.failed = true;
        v.failReason = 'flipped';
        sim.events.push({ type: 'fail', reason: 'flipped', x: midX, y: midY });
      }
    } else {
      v.flippedTime = Math.max(0, v.flippedTime - dt);
    }

    // Check stalled for too long
    if (!v.failed && !v.reachedGoal && v.stuckTime > 5.0) {
      v.failed = true;
      v.failReason = 'stalled';
      sim.events.push({ type: 'fail', reason: 'stalled', x: midX, y: midY });
    }

    // Check bonus star checkpoint collection
    if (!v.failed && sim.bonusStars.length > 0) {
      for (const star of sim.bonusStars) {
        if (star.collected) continue;
        if (Math.hypot(v.cx - star.x, v.cy - star.y) < 1.75) {
          star.collected = true;
          sim.starsCollected++;
          sim.events.push({ type: 'star', x: star.x, y: star.y });
        }
      }
    }

    // Check goal reached using vehicle's ACTUAL goal elevation (goalY)
    const goalTargetWheelY = v.goalY - v.spec.wheelRadius;
    const withinGoalElevation = Math.abs(midY - goalTargetWheelY) < 2.25;
    if (
      !v.reachedGoal &&
      !v.failed &&
      v.rear.x >= v.spec.goalX - 0.6 &&
      withinGoalElevation &&
      midY < sim.waterLevel - 0.6
    ) {
      v.reachedGoal = true;
      sim.events.push({ type: 'goal', x: v.spec.goalX, y: v.goalY, vehicleId: v.spec.id });
    }

    if (v.reachedGoal) arrived++;
    if (v.failed && !anyFailed) {
      anyFailed = true;
      failReason = v.failReason;
      failPos = { x: midX, y: midY };
    }
  }

  sim.vehiclesArrived = arrived;
  sim.time += dt;

  if (allowEnd && sim.status === 'running') {
    if (arrived === sim.vehicles.length && sim.vehicles.length > 0) {
      sim.status = 'victory';
      sim.events.push({ type: 'victory' });
    } else if (anyFailed) {
      sim.status = 'failed';
      sim.failReason = failReason;
      if (failReason) {
        sim.events.push({ type: 'fail', reason: failReason, x: failPos.x, y: failPos.y });
      }
    }
  }
}
