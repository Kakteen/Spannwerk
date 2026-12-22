import { expandBoundsForLevel } from './difficulty';
import {
  buildBasculeBridge,
  buildDoubleLiftBridge,
  buildHydraulicLiftBridge,
  buildSwingBridge,
  HydraulicBuildResult,
} from './hydraulicTemplates';
import { sampleTerrainY } from './physics';
import { calculateBridgeCost } from './rules';
import {
  BlueprintData,
  BonusStar,
  CliffPolygon,
  HydraulicActuatorDef,
  HydraulicMode,
  LevelDef,
  MaterialType,
  MemberData,
  NodeData,
  PivotDef,
  TerrainSegment,
  VehicleSpec,
} from './types';

export const HYDRAULIC_LEVEL_BASE_INDEX = 300;
export const HYDRAULIC_LEVEL_COUNT = 10;

export function isHydraulicLevelIndex(index: number): boolean {
  return index >= HYDRAULIC_LEVEL_BASE_INDEX && index < HYDRAULIC_LEVEL_BASE_INDEX + HYDRAULIC_LEVEL_COUNT;
}

export function getHydraulicLevelByIndex(index: number): LevelDef | undefined {
  if (!isHydraulicLevelIndex(index)) return undefined;
  return HYDRAULIC_LEVELS[index - HYDRAULIC_LEVEL_BASE_INDEX];
}

export function getHydraulicLevelById(id: string): LevelDef | undefined {
  return HYDRAULIC_LEVELS.find((l) => l.id === id);
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function makeStarterFromTemplate(res: HydraulicBuildResult): BlueprintData {
  // Keep locked anchors, movable deck members, and piers so the player sees the hydraulic setup
  // and completes the structural approach framing or places extra hydraulic cylinders/supports.
  const keepMemberIds = new Set<string>();
  const keepNodeIds = new Set<string>(res.anchors.map((a) => a.id));

  for (const h of res.hydraulics) {
    keepNodeIds.add(h.anchorId);
    keepNodeIds.add(h.targetId);
  }
  for (const m of res.solution.members) {
    if (m.movable || m.locked) {
      keepMemberIds.add(m.id);
      keepNodeIds.add(m.a);
      keepNodeIds.add(m.b);
    }
  }
  const nodes = res.solution.nodes
    .filter((n) => keepNodeIds.has(n.id))
    .map((n) => ({ ...n }));
  const members = res.solution.members
    .filter((m) => keepMemberIds.has(m.id))
    .map((m) => ({ ...m, locked: true }));
  return { nodes, members };
}

function makeCliffsFromTemplate(
  halfSpan: number,
  leftY: number,
  rightY: number,
  res: HydraulicBuildResult
): CliffPolygon[] {
  const cliffs: CliffPolygon[] = [
    {
      kind: 'left',
      points: [
        { x: -26, y: leftY },
        { x: -halfSpan, y: leftY },
        { x: -halfSpan, y: leftY + 3.2 },
        { x: -halfSpan - 1.2, y: 7.4 },
        { x: -halfSpan - 1.8, y: 13 },
        { x: -26, y: 13 },
      ],
    },
    {
      kind: 'right',
      points: [
        { x: halfSpan, y: rightY },
        { x: 26, y: rightY },
        { x: 26, y: 13 },
        { x: halfSpan + 1.8, y: 13 },
        { x: halfSpan + 1.2, y: 7.4 },
        { x: halfSpan, y: rightY + 3.2 },
      ],
    },
  ];
  for (const p of res.pierPositions) {
    cliffs.push({
      kind: 'pier',
      points: [
        { x: p.x - p.halfWidth, y: p.y },
        { x: p.x + p.halfWidth, y: p.y },
        { x: p.x + p.halfWidth + 0.35, y: 6.8 },
        { x: p.x + p.halfWidth + 0.55, y: 13 },
        { x: p.x - p.halfWidth - 0.55, y: 13 },
        { x: p.x - p.halfWidth - 0.35, y: 6.8 },
      ],
    });
  }
  for (const t of res.towerPositions) {
    cliffs.push({
      kind: 'tower',
      points: [
        { x: t.x - t.halfW, y: t.topY },
        { x: t.x + t.halfW, y: t.topY },
        { x: t.x + t.halfW + 0.08, y: t.baseY },
        { x: t.x - t.halfW - 0.08, y: t.baseY },
      ],
    });
  }
  return cliffs;
}

function makeBudget(bp: BlueprintData, multiplier = 1.28): number {
  const base = calculateBridgeCost(bp);
  return Math.max(4500, Math.ceil((base * multiplier) / 200) * 200);
}

function makeCar(id: string, startX: number, goalX: number, overrides?: Partial<VehicleSpec>): VehicleSpec {
  return {
    id,
    type: 'car',
    label: 'Pkw',
    startX,
    goalX,
    mass: 850,
    wheelBase: 1.45,
    wheelRadius: 0.28,
    bodyWidth: 2.25,
    bodyHeight: 0.78,
    targetSpeed: 3.1,
    color: '#e0533c',
    accentColor: '#f6d2c8',
    ...overrides,
  };
}

function makeSuv(id: string, startX: number, goalX: number, overrides?: Partial<VehicleSpec>): VehicleSpec {
  return {
    id,
    type: 'suv',
    label: 'Kombi',
    startX,
    goalX,
    mass: 1150,
    wheelBase: 1.65,
    wheelRadius: 0.31,
    bodyWidth: 2.5,
    bodyHeight: 0.92,
    targetSpeed: 3.0,
    color: '#2b7a78',
    accentColor: '#d0ecea',
    ...overrides,
  };
}

function makeTruck(id: string, startX: number, goalX: number, overrides?: Partial<VehicleSpec>): VehicleSpec {
  return {
    id,
    type: 'truck',
    label: 'Schwer-Lkw',
    startX,
    goalX,
    mass: 2400,
    wheelBase: 2.6,
    wheelRadius: 0.37,
    bodyWidth: 3.85,
    bodyHeight: 1.6,
    targetSpeed: 2.45,
    color: '#2e597a',
    accentColor: '#e4ecf2',
    ...overrides,
  };
}

/**
 * Helper to construct custom sloped/multi-story hydraulic levels cleanly.
 */
function buildCustomRampLevel(params: {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  hint: string;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  rampStartY: number;
  pivotX: number;
  tipX: number;
  tipStartDrop: number; // positive = below target rightY at t=0
  cylinderAnchorX: number;
  cylinderAnchorY: number;
  cylinderMaxForce: number;
  duration: number;
  startTime: number;
  waterLevel: number;
  vehicles: VehicleSpec[];
  extraCliffs?: CliffPolygon[];
  extraSegments?: TerrainSegment[];
  extraAnchors?: NodeData[];
  extraMembers?: Array<{ a: string; b: string; material: MaterialType; movable?: boolean; locked?: boolean }>;
  extraHydraulics?: HydraulicActuatorDef[];
  extraPivots?: PivotDef[];
  skyMood: LevelDef['skyMood'];
  season: LevelDef['season'];
  difficulty: number;
  badgeLabel: string;
  waterConfig?: LevelDef['waterConfig'];
}): LevelDef {
  const {
    id,
    index,
    name,
    subtitle,
    hint,
    leftX,
    leftY,
    rightX,
    rightY,
    rampStartY,
    pivotX,
    tipX,
    tipStartDrop,
    cylinderAnchorX,
    cylinderAnchorY,
    cylinderMaxForce,
    duration,
    startTime,
    waterLevel,
    vehicles,
    skyMood,
    season,
    difficulty,
    badgeLabel,
    waterConfig,
  } = params;

  const nodes: NodeData[] = [];
  const anchors: NodeData[] = [];
  const members: MemberData[] = [];
  let mc = 0;

  const pushAnchor = (n: NodeData) => {
    anchors.push(n);
    nodes.push({ ...n });
  };
  const pushMem = (a: string, b: string, material: MaterialType, opts?: { movable?: boolean; locked?: boolean }) => {
    members.push({ id: `m_${++mc}`, a, b, material, ...(opts?.movable ? { movable: true } : {}), ...(opts?.locked ? { locked: true } : {}) });
  };

  // Pivot anchor on left cliff edge
  pushAnchor({ id: 'a_pivot', x: pivotX, y: rampStartY, fixed: true, anchorKind: 'road', isPivot: true });
  pushAnchor({ id: 'a_left_low', x: leftX, y: leftY + 2.4, fixed: true, anchorKind: 'rock' });
  pushAnchor({ id: 'a_cyl_base', x: cylinderAnchorX, y: cylinderAnchorY, fixed: true, anchorKind: 'rock' });
  pushAnchor({ id: 'a_right', x: rightX, y: rightY, fixed: true, anchorKind: 'road' });
  pushAnchor({ id: 'a_right_low', x: rightX, y: rightY + 2.2, fixed: true, anchorKind: 'rock' });

  for (const ea of params.extraAnchors ?? []) pushAnchor(ea);

  // Build movable sloped ramp from pivotX to tipX
  const panels = Math.max(2, Math.round(Math.abs(tipX - pivotX) / 2.0));
  const targetTipY = rightY;
  const startTipY = targetTipY + tipStartDrop;

  // Preserve exact rigid truss length when rotating around pivot!
  const targetSpan = Math.hypot(tipX - pivotX, targetTipY - rampStartY);
  const startAngle = Math.atan2(startTipY - rampStartY, tipX - pivotX);
  const cosA = Math.cos(startAngle);
  const sinA = Math.sin(startAngle);

  const deckIds: string[] = ['a_pivot'];
  const topIds: string[] = [];

  for (let i = 1; i <= panels; i++) {
    const dist = (targetSpan * i) / panels;
    const nx = Math.round((pivotX + cosA * dist) * 100) / 100;
    const ny = Math.round((rampStartY + sinA * dist) * 100) / 100;
    const nid = `rd_${i}`;
    nodes.push({ id: nid, x: nx, y: ny, fixed: false });
    deckIds.push(nid);
  }
  const trussH = 2.35;
  const keelH = 0.85;
  const keelIds: string[] = [];
  for (let i = 0; i <= panels; i++) {
    const dist = (targetSpan * i) / panels;
    // Perpendicular upward normal to ramp line
    const tx = Math.round((pivotX + cosA * dist + sinA * trussH) * 100) / 100;
    const ty = Math.round((rampStartY + sinA * dist - cosA * trussH) * 100) / 100;
    const tid = `rt_${i}`;
    nodes.push({ id: tid, x: tx, y: ty, fixed: false });
    topIds.push(tid);
  }
  for (let i = 1; i < panels; i++) {
    const dist = (targetSpan * i) / panels;
    // Shallow lower keel takes bending tension off the road deck during lifting
    const kx = Math.round((pivotX + cosA * dist - sinA * keelH) * 100) / 100;
    const ky = Math.round((rampStartY + sinA * dist + cosA * keelH) * 100) / 100;
    const kid = `rk_${i}`;
    nodes.push({ id: kid, x: kx, y: ky, fixed: false });
    keelIds.push(kid);
  }

  // Rigid Warren upper truss + steel lower keel (steel diagonals handle heavy cantilevered SUV lifting forces)
  for (let i = 0; i < panels; i++) {
    pushMem(deckIds[i], deckIds[i + 1], 'road', { movable: true });
    pushMem(topIds[i], topIds[i + 1], 'steel', { movable: true });
    pushMem(deckIds[i], topIds[i], 'steel', { movable: true });
    if (i < panels / 2) {
      pushMem(topIds[i], deckIds[i + 1], 'steel', { movable: true });
    } else {
      pushMem(deckIds[i], topIds[i + 1], 'steel', { movable: true });
    }
  }
  pushMem(deckIds[panels], topIds[panels], 'steel', { movable: true });

  if (keelIds.length > 0) {
    pushMem(deckIds[0], keelIds[0], 'steel', { movable: true });
    for (let i = 0; i < keelIds.length - 1; i++) {
      pushMem(keelIds[i], keelIds[i + 1], 'steel', { movable: true });
    }
    pushMem(keelIds[keelIds.length - 1], deckIds[panels], 'steel', { movable: true });
    for (let i = 0; i < keelIds.length; i++) {
      pushMem(deckIds[i + 1], keelIds[i], 'steel', { movable: true });
    }
  }

  const tipId = deckIds[panels];
  const startTipNode = nodes.find((n) => n.id === tipId)!;
  const startLen = Math.hypot(startTipNode.x - cylinderAnchorX, startTipNode.y - cylinderAnchorY);
  const extendedLen = Math.hypot(tipX - cylinderAnchorX, targetTipY - cylinderAnchorY);

  const hydraulics: HydraulicActuatorDef[] = [
    {
      id: `${id}_hyd_main`,
      label: 'Rampenzylinder',
      kind: 'bascule',
      anchorId: 'a_cyl_base',
      targetId: tipId,
      minLength: Math.max(0.8, Math.min(startLen, extendedLen) - 0.8),
      maxLength: Math.max(startLen, extendedLen) + 1.2,
      retractedLength: startLen,
      extendedLength: extendedLen,
      startTime,
      duration,
      maxForce: cylinderMaxForce,
      counterweightKg: 350,
    },
    ...(params.extraHydraulics ?? []),
  ];

  for (const em of params.extraMembers ?? []) {
    pushMem(em.a, em.b, em.material, { movable: em.movable, locked: em.locked });
  }

  const cliffs: CliffPolygon[] = [
    {
      kind: 'left',
      points: [
        { x: -26, y: leftY },
        { x: leftX, y: leftY },
        { x: leftX, y: leftY + 3.2 },
        { x: leftX - 1.2, y: 7.4 },
        { x: leftX - 1.8, y: 13 },
        { x: -26, y: 13 },
      ],
    },
    {
      kind: 'right',
      points: [
        { x: rightX, y: rightY },
        { x: 26, y: rightY },
        { x: 26, y: 13 },
        { x: rightX + 1.8, y: 13 },
        { x: rightX + 1.2, y: 7.4 },
        { x: rightX, y: rightY + 3.2 },
      ],
    },
    {
      kind: 'pier',
      points: [
        { x: cylinderAnchorX - 0.65, y: cylinderAnchorY },
        { x: cylinderAnchorX + 0.65, y: cylinderAnchorY },
        { x: cylinderAnchorX + 1.0, y: 7.2 },
        { x: cylinderAnchorX + 1.2, y: 13 },
        { x: cylinderAnchorX - 1.2, y: 13 },
        { x: cylinderAnchorX - 1.0, y: 7.2 },
      ],
    },
    ...(params.extraCliffs ?? []),
  ];

  const terrainSegments: TerrainSegment[] = [
    { x1: -26, y1: leftY, x2: leftX, y2: leftY, driveable: true },
    { x1: rightX, y1: rightY, x2: 26, y2: rightY, driveable: true },
    ...(params.extraSegments ?? []),
  ];

  const solution: BlueprintData = { nodes, members };
  const starterNodes = nodes.map((n) => ({ ...n }));
  const starterMembers = members
    .filter((m) => m.movable || m.locked)
    .map((m) => ({ ...m, locked: true }));

  return {
    id,
    index,
    levelNumber: index + 1,
    season,
    name,
    subtitle,
    budget: makeBudget(solution, 1.35),
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel,
    bounds: { minX: leftX - 8, maxX: rightX + 8, minY: Math.min(leftY, rightY) - 4.8, maxY: waterLevel + 2.2 },
    buildBounds: { minX: leftX - 2, maxX: rightX + 2, minY: Math.min(leftY, rightY) - 4.2, maxY: waterLevel + 0.5 },
    goalX: rightX + 3.2,
    goalY: rightY,
    elevation: { leftY, rightY, profile: rightY < leftY ? 'uphill' : 'downhill' },
    specialBadge: { label: badgeLabel, kind: 'hydraulic' },
    skyMood,
    mountainSeed: 900 + index * 37,
    waterDecor: 'buoys',
    cliffs,
    terrainSegments,
    anchors,
    trees: [
      { x: leftX - 4.2, y: leftY, scale: 0.95, variant: 0 },
      { x: rightX + 4.8, y: rightY, scale: 1.0, variant: 2 },
    ],
    vehicles: vehicles.map((v) => ({
      ...v,
      startY: sampleTerrainY(terrainSegments, v.startX, leftY),
      goalY: sampleTerrainY(terrainSegments, v.goalX, rightY),
    })),
    hydraulics,
    pivots: [{ nodeId: 'a_pivot', kind: 'hinge', label: 'Rampen-Drehpunkt' }, ...(params.extraPivots ?? [])],
    movableDecks: [
      {
        id: `${id}_deck`,
        memberIds: members.filter((m) => m.movable).map((m) => m.id),
        pivotNodeId: 'a_pivot',
        kind: 'bascule',
        label: 'Hydraulikrampe',
      },
    ],
    starterBlueprint: { nodes: starterNodes, members: starterMembers },
    solution,
    hint,
    difficulty,
    archetype: 'Hydraulik-Rampe',
    waterConfig,
  };
}

// =========================================================================
// 1. Der erste Hub (simple lift platform)
// =========================================================================
const h1Res = buildHydraulicLiftBridge({
  halfSpan: 6,
  liftHalfW: 2,
  liftDrop: 1.45,
  cylinderMaxForce: 95000,
  liftDuration: 2.0,
  heavy: false,
  startTime: 0.25,
});
const hyd1: LevelDef = {
  id: 'hyd_1',
  index: HYDRAULIC_LEVEL_BASE_INDEX,
  levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 1,
  season: 'spring',
  name: 'Der erste Hub',
  subtitle: '12 m · Hydraulikplattform · Pkw',
  budget: makeBudget(h1Res.solution, 1.32),
  availableMaterials: ['road', 'wood', 'steel', 'cable'],
  waterLevel: 5.0,
  bounds: { minX: -13.5, maxX: 13.5, minY: -5.8, maxY: 6.4 },
  buildBounds: { minX: -8, maxX: 8, minY: -5.0, maxY: 4.5 },
  goalX: 9.2,
  goalY: 0,
  specialBadge: { label: 'Hubplattform', kind: 'hydraulic' },
  skyMood: 'golden',
  mountainSeed: 801,
  waterDecor: 'lilypads',
  landmarks: [{ kind: 'windmill', side: 'left', offsetX: -4.2, scale: 0.95 }],
  cliffs: makeCliffsFromTemplate(6, 0, 0, h1Res),
  terrainSegments: [
    { x1: -26, y1: 0, x2: -6, y2: 0, driveable: true },
    { x1: 6, y1: 0, x2: 26, y2: 0, driveable: true },
  ],
  anchors: h1Res.anchors,
  trees: [
    { x: -11.4, y: 0, scale: 0.95, variant: 0 },
    { x: 11.2, y: 0, scale: 1.0, variant: 2 },
  ],
  vehicles: [makeCar('v1', -9.0, 9.2, { startDelay: 1.6 })],
  hydraulics: h1Res.hydraulics,
  pivots: h1Res.pivots,
  movableDecks: h1Res.movableDecks,
  starterBlueprint: makeStarterFromTemplate(h1Res),
  solution: h1Res.solution,
  hint: 'Die Hydraulik hebt die Plattform hoch. Du kannst die Zylinder auch live steuern (Q/E oder Regler)!',
  difficulty: 1,
  archetype: 'Hubplattform',
};

// =========================================================================
// 2. Die Klappbrücke (bascule bridge)
// =========================================================================
const h2Res = buildBasculeBridge({
  halfSpan: 7,
  leafLength: 4,
  openAngleDeg: 22,
  cylinderMaxForce: 120000,
  duration: 2.1,
  heavy: false,
  side: 'left',
});
const hyd2: LevelDef = {
  id: 'hyd_2',
  index: HYDRAULIC_LEVEL_BASE_INDEX + 1,
  levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 2,
  season: 'spring',
  name: 'Die Klappbrücke',
  subtitle: '14 m · Hydraulische Klappbrücke · Pkw',
  budget: makeBudget(h2Res.solution, 1.32),
  availableMaterials: ['road', 'wood', 'steel', 'cable'],
  waterLevel: 5.2,
  bounds: { minX: -14.5, maxX: 14.5, minY: -6.2, maxY: 6.6 },
  buildBounds: { minX: -8.5, maxX: 8.5, minY: -5.5, maxY: 4.5 },
  goalX: 10.2,
  goalY: 0,
  specialBadge: { label: 'Klappbrücke', kind: 'hydraulic' },
  skyMood: 'dawn',
  mountainSeed: 812,
  waterDecor: 'buoys',
  landmarks: [{ kind: 'lighthouse', side: 'right', offsetX: 2.6, scale: 0.9 }],
  cliffs: makeCliffsFromTemplate(7, 0, 0, h2Res),
  terrainSegments: [
    { x1: -26, y1: 0, x2: -7, y2: 0, driveable: true },
    { x1: 7, y1: 0, x2: 26, y2: 0, driveable: true },
  ],
  anchors: h2Res.anchors,
  trees: [{ x: -12.0, y: 0, scale: 1.0, variant: 1 }],
  vehicles: [makeCar('v1', -9.8, 10.2, { startDelay: 1.7 })],
  hydraulics: h2Res.hydraulics,
  pivots: h2Res.pivots,
  movableDecks: h2Res.movableDecks,
  starterBlueprint: makeStarterFromTemplate(h2Res),
  solution: h2Res.solution,
  hint: 'Der Klappzylinder senkt das Brückenblatt exakt auf Fahrbahnhöhe ab!',
  difficulty: 2,
  archetype: 'Klappbrücke',
};

// =========================================================================
// 3. Das tiefe Tal (deep valley with distinct elevation delta + hydraulic ramp)
// =========================================================================
const hyd3 = buildCustomRampLevel({
  id: 'hyd_3',
  index: HYDRAULIC_LEVEL_BASE_INDEX + 2,
  name: 'Das tiefe Tal',
  subtitle: '12 m · Höhenunterschied 1,6 m · Hydraulikrampe',
  hint: 'Start und Ziel liegen auf verschiedenen Höhen. Der Hydraulikzylinder hebt die Rampe passgenau ans obere Ufer.',
  leftX: -6,
  leftY: 0.4,
  rightX: 6,
  rightY: -1.2,
  rampStartY: 0.4,
  pivotX: -6,
  tipX: 5.88,
  tipStartDrop: 2.2,
  cylinderAnchorX: 5.4,
  cylinderAnchorY: 3.4,
  cylinderMaxForce: 155000,
  duration: 2.2,
  startTime: 0.15,
  waterLevel: 6.2,
  skyMood: 'mist',
  season: 'summer',
  difficulty: 3,
  badgeLabel: 'Tiefes Tal · Rampe',
  vehicles: [makeSuv('v1', -9.2, 9.2, { startDelay: 2.2 })],
});

// =========================================================================
// 4. Der große Höhenunterschied (true vertical Hebebühne / Fahrzeugaufzug!)
// =========================================================================
function buildElevatorLevel(): LevelDef {
  const leftX = -2.6;
  const leftY = 1.4;
  const rightX = 2.6;
  const rightY = -1.0;
  const pierY = 4.2;

  const nodes: NodeData[] = [
    { id: 'a_pier_l', x: -2.4, y: pierY, fixed: true, anchorKind: 'rock' },
    { id: 'a_pier_r', x: 2.4, y: pierY, fixed: true, anchorKind: 'rock' },
    { id: 'p_l', x: -2.4, y: leftY, fixed: false, guideX: -2.4 },
    { id: 'p_m', x: 0, y: leftY, fixed: false },
    { id: 'p_r', x: 2.4, y: leftY, fixed: false, guideX: 2.4 },
    { id: 't_l', x: -2.4, y: leftY - 1.65, fixed: false, guideX: -2.4 },
    { id: 't_m', x: 0, y: leftY - 1.65, fixed: false },
    { id: 't_r', x: 2.4, y: leftY - 1.65, fixed: false, guideX: 2.4 },
  ];
  const anchors = nodes.filter((n) => n.fixed);
  const members: MemberData[] = [
    { id: 'e_deck_l', a: 'p_l', b: 'p_m', material: 'road', movable: true },
    { id: 'e_deck_r', a: 'p_m', b: 'p_r', material: 'road', movable: true },
    { id: 'e_top_l', a: 't_l', b: 't_m', material: 'steel', movable: true },
    { id: 'e_top_r', a: 't_m', b: 't_r', material: 'steel', movable: true },
    { id: 'e_vl', a: 'p_l', b: 't_l', material: 'steel', movable: true },
    { id: 'e_vm', a: 'p_m', b: 't_m', material: 'steel', movable: true },
    { id: 'e_vr', a: 'p_r', b: 't_r', material: 'steel', movable: true },
    { id: 'e_dl', a: 'p_l', b: 't_m', material: 'steel', movable: true },
    { id: 'e_dr', a: 't_m', b: 'p_r', material: 'steel', movable: true },
  ];

  const startLen = pierY - leftY; // 2.8m
  const extendedLen = pierY - rightY; // 5.2m (lifts car STRAIGHT UP 2.4m!)

  const hydraulics: HydraulicActuatorDef[] = [
    {
      id: 'hyd_elev_l',
      label: 'Hebebühne Links',
      kind: 'lift',
      anchorId: 'a_pier_l',
      targetId: 'p_l',
      minLength: 2.2,
      maxLength: 5.8,
      retractedLength: startLen,
      extendedLength: extendedLen,
      startTime: 2.6, // lifts once car is fully seated on platform!
      duration: 1.15,
      maxForce: 155000,
      counterweightKg: 750,
    },
    {
      id: 'hyd_elev_r',
      label: 'Hebebühne Rechts',
      kind: 'lift',
      anchorId: 'a_pier_r',
      targetId: 'p_r',
      minLength: 2.2,
      maxLength: 5.8,
      retractedLength: startLen,
      extendedLength: extendedLen,
      startTime: 2.6,
      duration: 1.15,
      maxForce: 155000,
      counterweightKg: 750,
    },
  ];

  const solution: BlueprintData = { nodes, members };
  const terrainSegments: TerrainSegment[] = [
    { x1: -24, y1: leftY, x2: leftX, y2: leftY, driveable: true },
    { x1: rightX, y1: rightY, x2: 24, y2: rightY, driveable: true },
  ];

  return {
    id: 'hyd_4',
    index: HYDRAULIC_LEVEL_BASE_INDEX + 3,
    levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 4,
    season: 'summer',
    name: 'Der große Höhenunterschied',
    subtitle: 'Hebebühne · +2,4 m Hub · Pkw',
    budget: makeBudget(solution, 1.45),
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.8,
    bounds: { minX: -10.5, maxX: 10.5, minY: -5.2, maxY: 6.2 },
    buildBounds: { minX: -5.5, maxX: 5.5, minY: -4.5, maxY: 5.0 },
    goalX: 6.4,
    goalY: rightY,
    elevation: { leftY, rightY, profile: 'uphill' },
    specialBadge: { label: 'Hebebühne +2,4 m', kind: 'hydraulic' },
    skyMood: 'crisp',
    mountainSeed: 844,
    waterDecor: 'none',
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -24, y: leftY },
          { x: leftX, y: leftY },
          { x: leftX, y: 7.4 },
          { x: -3.2, y: 12 },
          { x: -24, y: 12 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: rightX, y: rightY },
          { x: 24, y: rightY },
          { x: 24, y: 12 },
          { x: 3.2, y: 12 },
          { x: rightX, y: 7.4 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: -2.95, y: pierY },
          { x: 2.95, y: pierY },
          { x: 3.5, y: 12 },
          { x: -3.5, y: 12 },
        ],
      },
    ],
    terrainSegments,
    anchors,
    trees: [
      { x: -7.5, y: leftY, scale: 0.9, variant: 1 },
      { x: 7.8, y: rightY, scale: 1.05, variant: 0 },
    ],
    vehicles: [
      makeCar('v1', -5.4, 6.4, {
        startY: leftY,
        goalY: rightY,
        targetSpeed: 1.75,
      }),
    ],
    hydraulics,
    pivots: [
      { nodeId: 'p_l', kind: 'guide', label: 'Aufzugführung' },
      { nodeId: 'p_r', kind: 'guide', label: 'Aufzugführung' },
    ],
    movableDecks: [
      {
        id: 'elev_deck',
        memberIds: members.map((m) => m.id),
        kind: 'lift',
        label: 'Hydraulische Hebebühne',
      },
    ],
    starterBlueprint: {
      nodes: nodes.map((n) => ({ ...n })),
      members: members.map((m) => ({ ...m, locked: true })),
    },
    solution,
    hint: 'Das Auto fährt auf die Hebebühne – danach heben zwei Hydraulikzylinder es 2,4 m nach oben!',
    difficulty: 4,
    archetype: 'Hebebühne',
  };
}
const hyd4 = buildElevatorLevel();

// =========================================================================
// 5. Die doppelte Hydraulik (two synchronized opposing bascule leaves)
// =========================================================================
const h5Res = buildDoubleLiftBridge({
  halfSpan: 8,
  openAngleDeg: 20,
  cylinderMaxForce: 135000,
  duration: 2.2,
});
const hyd5: LevelDef = {
  id: 'hyd_5',
  index: HYDRAULIC_LEVEL_BASE_INDEX + 4,
  levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 5,
  season: 'autumn',
  name: 'Die doppelte Hydraulik',
  subtitle: '16 m · Zwillings-Klappbrücke · 2 Fahrzeuge',
  budget: makeBudget(h5Res.solution, 1.3),
  availableMaterials: ['road', 'wood', 'steel', 'cable'],
  waterLevel: 5.2,
  bounds: { minX: -15.5, maxX: 15.5, minY: -6.2, maxY: 6.6 },
  buildBounds: { minX: -9.5, maxX: 9.5, minY: -5.5, maxY: 4.5 },
  goalX: 11.2,
  goalY: 0,
  specialBadge: { label: '2× Hydraulik', kind: 'hydraulic' },
  skyMood: 'golden',
  mountainSeed: 855,
  waterDecor: 'buoys',
  cliffs: makeCliffsFromTemplate(8, 0, 0, h5Res),
  terrainSegments: [
    { x1: -28, y1: 0, x2: -8, y2: 0, driveable: true },
    { x1: 8, y1: 0, x2: 28, y2: 0, driveable: true },
  ],
  anchors: h5Res.anchors,
  trees: [
    { x: -13.0, y: 0, scale: 1.0, variant: 0 },
    { x: 13.0, y: 0, scale: 0.9, variant: 2 },
  ],
  vehicles: [
    makeCar('v1', -10.8, 11.2, { startDelay: 1.6 }),
    makeSuv('v2', -14.0, 11.2, { startDelay: 2.9 }),
  ],
  hydraulics: h5Res.hydraulics,
  pivots: h5Res.pivots,
  movableDecks: h5Res.movableDecks,
  starterBlueprint: makeStarterFromTemplate(h5Res),
  solution: h5Res.solution,
  hint: 'Zwei synchronisierte Klappzylinder schließen beide Hälften exakt in der Flussmitte!',
  difficulty: 5,
  archetype: 'Doppelklappbrücke',
};

// =========================================================================
// 6. Die schwere Last (heavy truck + hydraulic lift + hydraulic support strut!)
// =========================================================================
const h6Res = buildHydraulicLiftBridge({
  halfSpan: 7,
  liftHalfW: 2,
  liftDrop: 1.25,
  cylinderMaxForce: 175000,
  liftDuration: 2.0,
  heavy: true,
  startTime: 0.2,
});
// Add central hydraulic support strut under the movable deck!
const h6MidDeck = h6Res.solution.nodes.find((n) => Math.abs(n.x) < 0.1 && n.y > 0.5);
const h6SupportAnchor: NodeData = { id: 'a_center_support', x: 0, y: 3.4, fixed: true, anchorKind: 'rock' };
const h6ExtraHydraulics: HydraulicActuatorDef[] = h6MidDeck
  ? [
      {
        id: 'hyd_center_support',
        label: 'Hydraulische Stütze',
        kind: 'support',
        hydraulicCategory: 'support',
        anchorId: h6SupportAnchor.id,
        targetId: h6MidDeck.id,
        minLength: 1.2,
        maxLength: 4.5,
        retractedLength: 3.4 - h6MidDeck.y,
        extendedLength: 3.4,
        startTime: 0.2,
        duration: 2.0,
        maxForce: 195000,
      },
    ]
  : [];
const h6Solution: BlueprintData = {
  nodes: [...h6Res.solution.nodes, h6SupportAnchor],
  members: h6Res.solution.members,
};
const hyd6: LevelDef = {
  id: 'hyd_6',
  index: HYDRAULIC_LEVEL_BASE_INDEX + 5,
  levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 6,
  season: 'autumn',
  name: 'Die schwere Last',
  subtitle: '14 m · Schwer-Lkw & Hydraulische Stütze',
  budget: makeBudget(h6Solution, 1.32),
  availableMaterials: ['road', 'wood', 'steel', 'cable'],
  waterLevel: 5.2,
  bounds: { minX: -14.8, maxX: 14.8, minY: -6.2, maxY: 6.6 },
  buildBounds: { minX: -8.5, maxX: 8.5, minY: -5.5, maxY: 4.5 },
  goalX: 10.6,
  goalY: 0,
  specialBadge: { label: 'Stütze · 2,4 t Lkw', kind: 'hydraulic' },
  skyMood: 'twilight',
  mountainSeed: 866,
  waterDecor: 'buoys',
  landmarks: [{ kind: 'factory', side: 'left', offsetX: -5.0, scale: 0.9 }],
  cliffs: [
    ...makeCliffsFromTemplate(7, 0, 0, h6Res),
    {
      kind: 'pier',
      points: [
        { x: -0.55, y: 3.4 },
        { x: 0.55, y: 3.4 },
        { x: 0.95, y: 12 },
        { x: -0.95, y: 12 },
      ],
    },
  ],
  terrainSegments: [
    { x1: -28, y1: 0, x2: -7, y2: 0, driveable: true },
    { x1: 7, y1: 0, x2: 28, y2: 0, driveable: true },
  ],
  anchors: [...h6Res.anchors, h6SupportAnchor],
  trees: [],
  vehicles: [makeTruck('v1', -10.5, 10.6, { startDelay: 1.9 })],
  hydraulics: [...h6Res.hydraulics, ...h6ExtraHydraulics],
  pivots: h6Res.pivots,
  movableDecks: h6Res.movableDecks,
  starterBlueprint: {
    ...makeStarterFromTemplate(h6Res),
    nodes: [...makeStarterFromTemplate(h6Res).nodes, h6SupportAnchor],
  },
  solution: h6Solution,
  hint: 'Die mittlere hydraulische Stütze fängt den schweren Lkw ab – du kannst auch eigene Stützen [6] ergänzen!',
  difficulty: 6,
  archetype: 'Schwerlast-Hub',
};

// =========================================================================
// 7. Die bewegliche Rampe (adjustable sloped ramp bridging big height delta)
// =========================================================================
const hyd7 = buildCustomRampLevel({
  id: 'hyd_7',
  index: HYDRAULIC_LEVEL_BASE_INDEX + 6,
  name: 'Die bewegliche Rampe',
  subtitle: '10 m · Verstellbare Steigungsrampe · +1,8 m',
  hint: 'Die Rampe startet zu niedrig. Justiere sie per Hydraulik präzise an das obere Zielufer!',
  leftX: -5,
  leftY: 0.8,
  rightX: 5,
  rightY: -1.0,
  rampStartY: 0.8,
  pivotX: -5,
  tipX: 4.88,
  tipStartDrop: 2.0,
  cylinderAnchorX: 4.4,
  cylinderAnchorY: 3.4,
  cylinderMaxForce: 165000,
  duration: 2.0,
  startTime: 0.15,
  waterLevel: 5.8,
  skyMood: 'crisp',
  season: 'autumn',
  difficulty: 7,
  badgeLabel: 'Rampe · +1,8 m',
  vehicles: [
    makeSuv('v1', -8.2, 8.2, { startDelay: 2.0 }),
  ],
});

// =========================================================================
// 8. Die Wasserbrücke (hydraulic swing bridge over dynamic flood basin!)
// =========================================================================
const h8Res = buildSwingBridge({
  halfSpan: 8,
  tiltDeg: 14,
  cylinderMaxForce: 140000,
  duration: 2.3,
});
const hyd8: LevelDef = {
  id: 'hyd_8',
  index: HYDRAULIC_LEVEL_BASE_INDEX + 7,
  levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 8,
  season: 'winter',
  name: 'Die Wasserbrücke',
  subtitle: '16 m · Hochwasserbecken & Drehbrücke',
  budget: makeBudget(h8Res.solution, 1.32),
  availableMaterials: ['road', 'wood', 'steel', 'cable'],
  waterLevel: 5.4,
  waterConfig: {
    mode: 'flood',
    baseLevel: 5.4,
    targetLevel: 3.2,
    startTime: 0.5,
    duration: 9.0,
    currentForce: 1.4,
    label: 'Steigendes Becken',
  },
  bounds: { minX: -15.5, maxX: 15.5, minY: -6.2, maxY: 6.8 },
  buildBounds: { minX: -9.5, maxX: 9.5, minY: -5.5, maxY: 4.5 },
  goalX: 11.2,
  goalY: 0,
  specialBadge: { label: 'Flut · Hydraulik', kind: 'flood' },
  skyMood: 'storm',
  mountainSeed: 888,
  waterDecor: 'rapids',
  cliffs: makeCliffsFromTemplate(8, 0, 0, h8Res),
  terrainSegments: [
    { x1: -28, y1: 0, x2: -8, y2: 0, driveable: true },
    { x1: 8, y1: 0, x2: 28, y2: 0, driveable: true },
  ],
  anchors: h8Res.anchors,
  trees: [{ x: -13.0, y: 0, scale: 0.9, variant: 1 }],
  vehicles: [makeSuv('v1', -10.8, 11.2, { startDelay: 1.8 })],
  hydraulics: h8Res.hydraulics,
  pivots: h8Res.pivots,
  movableDecks: h8Res.movableDecks,
  starterBlueprint: makeStarterFromTemplate(h8Res),
  solution: h8Res.solution,
  hint: 'Das Wasserbecken steigt schnell an! Nivelliere die Drehbrücke rechtzeitig über dem Pegel.',
  difficulty: 8,
  archetype: 'Wasser-Drehbrücke',
};

// =========================================================================
// 9. Die mehrstöckige Strecke (3-tier multi-elevation hydraulic crossing!)
// =========================================================================
function buildMultiTierLevel(): LevelDef {
  const leftX = -7.5;
  const leftY = 1.2;
  const midL = -1.5;
  const midR = 1.5;
  const midY = -0.2;
  const rightX = 7.5;
  const rightY = -1.6;

  // Two sequential sloped hydraulic ramps: Left (-7.5, 1.2) -> Mid (-1.5, -0.2) AND Mid (1.5, -0.2) -> Right (7.5, -1.6)
  const nodes: NodeData[] = [];
  const anchors: NodeData[] = [];
  const members: MemberData[] = [];
  const hydraulics: HydraulicActuatorDef[] = [];
  const pivots: PivotDef[] = [];
  let mc = 0;

  const pushAnchor = (n: NodeData) => {
    anchors.push(n);
    nodes.push({ ...n });
  };
  const pushMem = (a: string, b: string, material: MaterialType, movable = true) => {
    members.push({ id: `mt_${++mc}`, a, b, material, movable });
  };

  pushAnchor({ id: 'a_p1', x: leftX, y: leftY, fixed: true, anchorKind: 'road', isPivot: true });
  pushAnchor({ id: 'a_p2', x: midR, y: midY, fixed: true, anchorKind: 'road', isPivot: true });
  pushAnchor({ id: 'a_c1', x: -1.8, y: 3.4, fixed: true, anchorKind: 'rock' });
  pushAnchor({ id: 'a_c2', x: 7.2, y: 2.6, fixed: true, anchorKind: 'rock' });
  pushAnchor({ id: 'a_right', x: rightX, y: rightY, fixed: true, anchorKind: 'road' });
  pivots.push(
    { nodeId: 'a_p1', kind: 'hinge', label: 'Ebene 1' },
    { nodeId: 'a_p2', kind: 'hinge', label: 'Ebene 2' }
  );

  const buildSpan = (
    prefix: string,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    drop: number,
    anchorId: string,
    ax: number,
    ay: number,
    pivotId: string,
    startTime: number
  ) => {
    const panels = 3;
    const targetSpan = Math.hypot(x1 - x0, y1 - y0);
    const startAngle = Math.atan2(y1 + drop - y0, x1 - x0);
    const cosA = Math.cos(startAngle);
    const sinA = Math.sin(startAngle);
    const deckIds = [pivotId];
    const topIds: string[] = [];
    for (let i = 1; i <= panels; i++) {
      const dist = (targetSpan * i) / panels;
      const nid = `${prefix}_d_${i}`;
      nodes.push({ id: nid, x: x0 + cosA * dist, y: y0 + sinA * dist, fixed: false });
      deckIds.push(nid);
    }
    const h = 2.1;
    const keelH = 0.75;
    const keelIds: string[] = [];
    for (let i = 0; i <= panels; i++) {
      const dist = (targetSpan * i) / panels;
      const tid = `${prefix}_t_${i}`;
      nodes.push({ id: tid, x: x0 + cosA * dist + sinA * h, y: y0 + sinA * dist - cosA * h, fixed: false });
      topIds.push(tid);
    }
    for (let i = 1; i < panels; i++) {
      const dist = (targetSpan * i) / panels;
      const kid = `${prefix}_k_${i}`;
      nodes.push({ id: kid, x: x0 + cosA * dist - sinA * keelH, y: y0 + sinA * dist + cosA * keelH, fixed: false });
      keelIds.push(kid);
    }
    for (let i = 0; i < panels; i++) {
      pushMem(deckIds[i], deckIds[i + 1], 'road');
      pushMem(topIds[i], topIds[i + 1], 'steel');
      pushMem(deckIds[i], topIds[i], 'steel');
      if (i < panels / 2) pushMem(topIds[i], deckIds[i + 1], 'steel');
      else pushMem(deckIds[i], topIds[i + 1], 'steel');
    }
    pushMem(deckIds[panels], topIds[panels], 'steel');
    pushMem(deckIds[0], keelIds[0], 'steel');
    for (let i = 0; i < keelIds.length - 1; i++) pushMem(keelIds[i], keelIds[i + 1], 'steel');
    pushMem(keelIds[keelIds.length - 1], deckIds[panels], 'steel');
    for (let i = 0; i < keelIds.length; i++) pushMem(deckIds[i + 1], keelIds[i], 'steel');
    const tipId = deckIds[panels];
    const tipN = nodes.find((n) => n.id === tipId)!;
    const sLen = Math.hypot(tipN.x - ax, tipN.y - ay);
    const eLen = Math.hypot(x1 - ax, y1 - ay);
    hydraulics.push({
      id: `hyd_${prefix}`,
      label: prefix === 'r1' ? 'Rampe Ebene 1' : 'Rampe Ebene 2',
      kind: 'bascule',
      anchorId,
      targetId: tipId,
      minLength: Math.max(0.8, Math.min(sLen, eLen) - 0.8),
      maxLength: Math.max(sLen, eLen) + 1.0,
      retractedLength: sLen,
      extendedLength: eLen,
      startTime,
      duration: 2.0,
      maxForce: 155000,
      counterweightKg: 300,
    });
  };

  buildSpan('r1', leftX, leftY, midL - 0.12, midY, 1.4, 'a_c1', -1.8, 3.4, 'a_p1', 0.15);
  buildSpan('r2', midR, midY, rightX - 0.12, rightY, 1.5, 'a_c2', 7.2, 2.6, 'a_p2', 0.25);

  const terrainSegments: TerrainSegment[] = [
    { x1: -26, y1: leftY, x2: leftX, y2: leftY, driveable: true },
    { x1: midL, y1: midY, x2: midR, y2: midY, driveable: true },
    { x1: rightX, y1: rightY, x2: 26, y2: rightY, driveable: true },
  ];

  const solution: BlueprintData = { nodes, members };

  return {
    id: 'hyd_9',
    index: HYDRAULIC_LEVEL_BASE_INDEX + 8,
    levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 9,
    season: 'winter',
    name: 'Die mehrstöckige Strecke',
    subtitle: '3 Ebenen · +2,8 m Gesamthub · 2 Rampen',
    budget: makeBudget(solution, 1.38),
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.8,
    bounds: { minX: -14.5, maxX: 14.5, minY: -6.2, maxY: 6.8 },
    buildBounds: { minX: -9, maxX: 9, minY: -5.5, maxY: 4.8 },
    goalX: 10.6,
    goalY: rightY,
    elevation: { leftY, rightY, profile: 'multiCrossing' },
    specialBadge: { label: '3 Ebenen · 2 Rampen', kind: 'hydraulic' },
    skyMood: 'alpine',
    mountainSeed: 899,
    waterDecor: 'icebergs',
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -26, y: leftY },
          { x: leftX, y: leftY },
          { x: leftX, y: 12 },
          { x: -26, y: 12 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: midL, y: midY },
          { x: midR, y: midY },
          { x: midR + 0.5, y: 12 },
          { x: midL - 0.5, y: 12 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: rightX, y: rightY },
          { x: 26, y: rightY },
          { x: 26, y: 12 },
          { x: rightX, y: 12 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: -2.35, y: 3.4 },
          { x: -1.25, y: 3.4 },
          { x: -0.9, y: 12 },
          { x: -2.7, y: 12 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: 6.65, y: 2.6 },
          { x: 7.75, y: 2.6 },
          { x: 8.1, y: 12 },
          { x: 6.3, y: 12 },
        ],
      },
    ],
    terrainSegments,
    anchors,
    trees: [
      { x: -11.5, y: leftY, scale: 0.9, variant: 0 },
      { x: 11.8, y: rightY, scale: 1.0, variant: 2 },
    ],
    vehicles: [
      makeCar('v1', -10.5, 10.6, { startY: leftY, goalY: rightY, startDelay: 1.6, targetSpeed: 2.9 }),
    ],
    hydraulics,
    pivots,
    movableDecks: [
      { id: 'tier_1', memberIds: members.filter((m) => m.a.startsWith('r1') || m.b.startsWith('r1')).map((m) => m.id), pivotNodeId: 'a_p1', kind: 'bascule' },
      { id: 'tier_2', memberIds: members.filter((m) => m.a.startsWith('r2') || m.b.startsWith('r2')).map((m) => m.id), pivotNodeId: 'a_p2', kind: 'bascule' },
    ],
    starterBlueprint: {
      nodes: nodes.map((n) => ({ ...n })),
      members: members.map((m) => ({ ...m, locked: true })),
    },
    solution,
    hint: 'Zwei Hydraulikrampen verbinden drei Höhenstufen – steuere beide oder starte den Ablauf!',
    difficulty: 9,
    archetype: 'Mehrstöckig',
  };
}
const hyd9 = buildMultiTierLevel();

// =========================================================================
// 10. Die große Herausforderung (grand finale: heavy convoy + flood + double hydraulic lift + support)
// =========================================================================
const h10Res = buildHydraulicLiftBridge({
  halfSpan: 8,
  liftHalfW: 2,
  liftDrop: 1.65,
  cylinderMaxForce: 195000,
  liftDuration: 2.2,
  heavy: true,
  startTime: 0.15,
});
const h10MidNode = h10Res.solution.nodes.find((n) => Math.abs(n.x) < 0.1 && n.y > 0.6);
const h10SupAnchor: NodeData = { id: 'a_fin_sup', x: 0, y: 3.6, fixed: true, anchorKind: 'rock' };
const h10ExtraHyd: HydraulicActuatorDef[] = h10MidNode
  ? [
      {
        id: 'hyd_fin_support',
        label: 'Hauptstütze Mitte',
        kind: 'support',
        hydraulicCategory: 'support',
        anchorId: h10SupAnchor.id,
        targetId: h10MidNode.id,
        minLength: 1.2,
        maxLength: 4.8,
        retractedLength: 3.6 - h10MidNode.y,
        extendedLength: 3.6,
        startTime: 0.15,
        duration: 2.2,
        maxForce: 220000,
      },
    ]
  : [];
const h10Solution: BlueprintData = {
  nodes: [...h10Res.solution.nodes, h10SupAnchor],
  members: h10Res.solution.members,
};
const hyd10: LevelDef = {
  id: 'hyd_10',
  index: HYDRAULIC_LEVEL_BASE_INDEX + 9,
  levelNumber: HYDRAULIC_LEVEL_BASE_INDEX + 10,
  season: 'winter',
  name: 'Die große Herausforderung',
  subtitle: '16 m · Konvoi, Flut & 3 Hydraulikzylinder',
  budget: makeBudget(h10Solution, 1.35),
  availableMaterials: ['road', 'wood', 'steel', 'cable'],
  waterLevel: 5.2,
  waterConfig: {
    mode: 'flood',
    baseLevel: 5.2,
    targetLevel: 3.0,
    startTime: 0.4,
    duration: 11.0,
    currentForce: 1.6,
    label: 'Sturmflut',
  },
  bounds: { minX: -16.5, maxX: 16.5, minY: -6.4, maxY: 6.8 },
  buildBounds: { minX: -9.5, maxX: 9.5, minY: -5.6, maxY: 4.6 },
  goalX: 11.4,
  goalY: 0,
  specialBadge: { label: 'Finale · 3 Zylinder', kind: 'hydraulic' },
  skyMood: 'storm',
  mountainSeed: 910,
  waterDecor: 'rapids',
  landmarks: [{ kind: 'castle', side: 'right', offsetX: 3.0, scale: 1.0 }],
  cliffs: [
    ...makeCliffsFromTemplate(8, 0, 0, h10Res),
    {
      kind: 'pier',
      points: [
        { x: -0.6, y: 3.6 },
        { x: 0.6, y: 3.6 },
        { x: 1.0, y: 12 },
        { x: -1.0, y: 12 },
      ],
    },
  ],
  terrainSegments: [
    { x1: -28, y1: 0, x2: -8, y2: 0, driveable: true },
    { x1: 8, y1: 0, x2: 28, y2: 0, driveable: true },
  ],
  anchors: [...h10Res.anchors, h10SupAnchor],
  trees: [{ x: -13.6, y: 0, scale: 1.0, variant: 0 }],
  vehicles: [
    makeSuv('v1', -11.2, 11.4, { startDelay: 1.8 }),
    makeTruck('v2', -15.4, 11.4, { startDelay: 3.4 }),
  ],
  hydraulics: [...h10Res.hydraulics, ...h10ExtraHyd],
  pivots: h10Res.pivots,
  movableDecks: h10Res.movableDecks,
  starterBlueprint: {
    ...makeStarterFromTemplate(h10Res),
    nodes: [...makeStarterFromTemplate(h10Res).nodes, h10SupAnchor],
  },
  solution: h10Solution,
  hint: 'Drei Hydraulikzylinder, Sturmflut und Schwerlast-Konvoi – die ultimative Hydraulikprüfung!',
  difficulty: 10,
  archetype: 'Hydraulik-Finale',
};

const HYDRAULIC_BONUS_STARS: Record<string, BonusStar[]> = {
  hyd_1: [
    { x: 0, y: -2.0, label: 'Hubplattform' },
    { x: 2.5, y: 1.5, label: 'Unterdeck' },
  ],
  hyd_2: [
    { x: 0, y: -2.0, label: 'Klappenspitze' },
    { x: -2.0, y: 1.5, label: 'Schluchtgrund' },
  ],
  hyd_3: [
    { x: 0, y: 1.5, label: 'Schluchtgrund' },
    { x: 2.0, y: -2.0, label: 'Gipfel' },
  ],
  hyd_4: [
    { x: 0, y: -1.8, label: 'Oberetage' },
    { x: 0, y: 0.5, label: 'Hubschacht' },
  ],
  hyd_5: [
    { x: 0, y: -2.0, label: 'Zwischenhub' },
    { x: 3.0, y: 1.5, label: 'Tiefe' },
  ],
  hyd_6: [
    { x: -2.0, y: -2.0, label: 'Hochpunkt' },
    { x: 2.0, y: 1.5, label: 'Unterebene' },
  ],
  hyd_7: [
    { x: 1.5, y: -2.0, label: 'Steilrampe' },
    { x: -1.5, y: 1.5, label: 'Schluchtgrund' },
  ],
  hyd_8: [
    { x: 0, y: -2.0, label: 'Schwenkbogen' },
    { x: 3.0, y: 1.5, label: 'Schwenkbecken' },
  ],
  hyd_9: [
    { x: -3.0, y: 1.5, label: 'Unterebene' },
    { x: 0, y: -1.5, label: 'Mittelstufe' },
    { x: 3.0, y: -2.2, label: 'Oberdeck' },
  ],
  hyd_10: [
    { x: -3.5, y: -2.0, label: 'Hochpunkt' },
    { x: 0, y: 1.5, label: 'Schleusenrand' },
    { x: 3.5, y: -2.2, label: 'Sturmgipfel' },
  ],
};

const HYDRAULIC_LEVEL_POLICIES: Record<
  string,
  {
    mode: HydraulicMode;
    required: boolean;
    placementAllowed: boolean;
    maxCylinders: number;
  }
> = {
  hyd_1: { mode: 'preplaced', required: true, placementAllowed: false, maxCylinders: 0 },
  hyd_2: { mode: 'preplaced', required: true, placementAllowed: false, maxCylinders: 0 },
  hyd_3: { mode: 'required', required: true, placementAllowed: true, maxCylinders: 1 },
  hyd_4: { mode: 'preplaced', required: true, placementAllowed: false, maxCylinders: 0 },
  hyd_5: { mode: 'limited', required: true, placementAllowed: true, maxCylinders: 2 },
  hyd_6: { mode: 'limited', required: true, placementAllowed: true, maxCylinders: 2 },
  hyd_7: { mode: 'required', required: true, placementAllowed: true, maxCylinders: 1 },
  hyd_8: { mode: 'puzzle', required: true, placementAllowed: false, maxCylinders: 0 },
  hyd_9: { mode: 'puzzle', required: true, placementAllowed: false, maxCylinders: 0 },
  hyd_10: { mode: 'required', required: true, placementAllowed: true, maxCylinders: 3 },
};

function enrichHydraulicLevel(lvl: LevelDef): LevelDef {
  const bonusStars = HYDRAULIC_BONUS_STARS[lvl.id] ?? lvl.bonusStars;
  const leftY = lvl.elevation?.leftY ?? 0;
  const rightY = lvl.elevation?.rightY ?? 0;
  const expanded = expandBoundsForLevel({
    bounds: lvl.bounds,
    buildBounds: lvl.buildBounds,
    anchors: lvl.anchors,
    bonusStars,
    leftY,
    rightY,
    waterLevel: lvl.waterLevel,
  });
  const policy = HYDRAULIC_LEVEL_POLICIES[lvl.id] ?? {
    mode: 'preplaced' as HydraulicMode,
    required: true,
    placementAllowed: false,
    maxCylinders: 0,
  };
  const lockedHydraulics = (lvl.hydraulics ?? []).map((h) => ({ ...h, locked: true }));
  const starterBlueprint = lvl.starterBlueprint
    ? {
        ...lvl.starterBlueprint,
        hydraulics: lockedHydraulics.map((h) => ({ ...h })),
      }
    : undefined;
  return {
    ...lvl,
    bonusStars,
    bounds: expanded.bounds,
    buildBounds: expanded.buildBounds,
    hydraulics: lockedHydraulics,
    preplacedHydraulics: lockedHydraulics,
    starterBlueprint,
    hydraulicMode: policy.mode,
    hydraulicEnabled: true,
    hydraulicRequired: policy.required,
    hydraulicPlacementAllowed: policy.placementAllowed,
    maxHydraulicCylinders: policy.maxCylinders,
  };
}

export const HYDRAULIC_LEVELS: LevelDef[] = [
  hyd1,
  hyd2,
  hyd3,
  hyd4,
  hyd5,
  hyd6,
  hyd7,
  hyd8,
  hyd9,
  hyd10,
].map(enrichHydraulicLevel);

deepFreeze(HYDRAULIC_LEVELS);
