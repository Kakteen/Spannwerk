import { MATERIALS } from './materials';
import {
  BlueprintData,
  LevelDef,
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
const OVERLOAD_GRACE_TIME = 0.05; // seconds before fracture at 100% stress
const INSTANT_BREAK_STRESS = 1.65;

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
    };
  });

  // Compute node masses from connected member lengths & densities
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
    const halfMemberMass = (restLength * spec.density) * 0.5;
    nodeMass[aIndex] += halfMemberMass;
    nodeMass[bIndex] += halfMemberMass;

    members.push({
      id: m.id,
      aIndex,
      bIndex,
      material: m.material,
      restLength,
      broken: false,
      force: 0,
      stress: 0,
      peakStress: 0,
      overloadTime: 0,
      strain: 0,
    });
  }

  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].fixed) {
      nodes[i].invMass = 0;
    } else {
      // Minimum gusset joint mass keeps unloaded dangling nodes rock-stable
      const totalMass = Math.max(20, nodeMass[i] + 12);
      nodes[i].invMass = 1 / totalMass;
    }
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

  const vehicles: SimVehicle[] = level.vehicles.map((spec) => {
    const wheelY = leftY - spec.wheelRadius;
    const rear = createWheel(spec.startX - spec.wheelBase * 0.5, wheelY, spec);
    const front = createWheel(spec.startX + spec.wheelBase * 0.5, wheelY, spec);
    return {
      spec,
      rear,
      front,
      cx: spec.startX,
      cy: wheelY - spec.bodyHeight * 0.5,
      angle: 0,
      reachedGoal: false,
      failed: false,
      stuckTime: 0,
      elapsed: 0,
      maxXReached: spec.startX,
      flippedTime: 0,
    };
  });

  return {
    levelId: level.id,
    nodes,
    members,
    vehicles,
    terrainSegments: level.terrainSegments,
    waterLevel: level.waterLevel,
    goalY: rightY,
    wind: level.wind,
    gravityScale,
    iceSurface,
    bonusStars,
    starsCollected: 0,
    time: 0,
    status: 'running',
    brokenCount: 0,
    maxStress: 0,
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

  // Reject underside collisions so vehicles never teleport up through a road from underneath
  if (uy > 0.35) return false;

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

  // Tangential drive along road direction (left-to-right)
  const len = Math.sqrt(lenSq);
  let tx = abx / len;
  let ty = aby / len;
  if (tx < 0) {
    tx = -tx;
    ty = -ty;
  }

  if (targetDriveSpeed > 0) {
    const currentTangentialVel = wheel.vx * tx + wheel.vy * ty;
    const speedErr = targetDriveSpeed - currentTangentialVel;
    // Gentle motor acceleration capped so vehicles climb hills cleanly without wheelspin jitter
    const accel = Math.max(-5.5, Math.min(7.5, speedErr * 6.5));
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

  // Per-substep Lagrange multiplier accumulator for exact axial forces (Newtons)
  const lambdas = new Float64Array(sim.members.length);
  const stepMaxForce = new Float64Array(sim.members.length);

  const gravity = GRAVITY * (sim.gravityScale ?? 1);
  const currentWind = sim.wind
    ? sim.wind.force +
      Math.sin((sim.time * Math.PI * 2) / Math.max(0.8, sim.wind.gustPeriod)) * sim.wind.gustAmp
    : 0;

  for (let s = 0; s < SUBSTEPS; s++) {
    lambdas.fill(0);

    // 1. Integrate free bridge nodes (semi-implicit symplectic / XPBD prediction)
    for (let i = 0; i < sim.nodes.length; i++) {
      const n = sim.nodes[i];
      if (n.fixed) continue;
      n.px = n.x;
      n.py = n.y;
      n.vx += currentWind * subDt;
      n.vy += gravity * subDt;
      const drag = n.y > sim.waterLevel ? WATER_DRAG : LINEAR_DAMPING;
      n.vx *= drag;
      n.vy *= drag;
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
          // Light buoyancy drag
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

      // 3b. Vehicle wheelbase distance constraints & wheel-road contacts
      for (let vi = 0; vi < sim.vehicles.length; vi++) {
        const v = sim.vehicles[vi];
        const delay = v.spec.startDelay ?? 0;
        const shouldDrive =
          !v.reachedGoal && !v.failed && v.elapsed >= delay;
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

        // Collide wheels with driveable terrain decks & intact road members
        const wheels = [v.rear, v.front];
        for (const w of wheels) {
          // Terrain segments
          for (const seg of sim.terrainSegments) {
            if (!seg.driveable) continue;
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
              () => {}
            );
          }

          // Intact road members
          for (let mi = 0; mi < sim.members.length; mi++) {
            const m = sim.members[mi];
            if (m.broken || m.material !== 'road') continue;
            const a = sim.nodes[m.aIndex];
            const b = sim.nodes[m.bIndex];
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
    }

    for (const v of sim.vehicles) {
      for (const w of [v.rear, v.front]) {
        const prevVx = w.vx;
        w.vx = (w.x - w.px) / subDt;
        w.vy = (w.y - w.py) / subDt;
        // Retain motor drive boost gently if grounded, or brake neatly once past the flag
        if (w.grounded) {
          if (v.reachedGoal) {
            w.vx *= sim.iceSurface ? 0.985 : 0.96;
          } else if (!v.failed && v.elapsed >= (v.spec.startDelay ?? 0)) {
            const blend = sim.iceSurface ? 0.5 : 0.72;
            const blended = w.vx * blend + prevVx * (1 - blend);
            const maxMul = sim.iceSurface ? 1.5 : 1.35;
            w.vx = Math.max(-6, Math.min(v.spec.targetSpeed * maxMul, blended));
          }
        }
        w.angle += (w.vx * subDt) / w.radius;
      }
    }

    // 5. Track peak member axial force in this substep
    for (let i = 0; i < sim.members.length; i++) {
      const m = sim.members[i];
      if (m.broken) continue;
      const f = -lambdas[i] / subDtSq;
      if (Math.abs(f) > Math.abs(stepMaxForce[i])) {
        stepMaxForce[i] = f;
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

    // Check water plunge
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

    // Check goal reached
    if (!v.reachedGoal && !v.failed && v.rear.x >= v.spec.goalX - 0.6 && midY < sim.waterLevel - 0.8) {
      v.reachedGoal = true;
      sim.events.push({ type: 'goal', x: v.spec.goalX, y: sim.goalY, vehicleId: v.spec.id });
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
