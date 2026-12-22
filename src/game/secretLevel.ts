import { calculateBridgeCost } from './rules';
import { BlueprintData, LevelDef, MaterialType, NodeData } from './types';

export const SECRET_LEVEL_INDEX = -1;
export const SECRET_LEVEL_ID = 'level_minus_1';

interface MemberSpec {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  material: MaterialType;
  locked?: boolean;
}

function buildBlueprint(anchors: NodeData[], specs: MemberSpec[]): BlueprintData {
  const nodes: NodeData[] = anchors.map((a) => ({ ...a }));
  const members: BlueprintData['members'] = [];

  const getOrCreate = (x: number, y: number): string => {
    const rx = Math.round(x * 100) / 100;
    const ry = Math.round(y * 100) / 100;
    const existing = nodes.find((n) => Math.hypot(n.x - rx, n.y - ry) < 0.05);
    if (existing) return existing.id;
    const id = `n_${nodes.length + 1}`;
    nodes.push({ id, x: rx, y: ry, fixed: false });
    return id;
  };

  specs.forEach((s, idx) => {
    const a = getOrCreate(s.ax, s.ay);
    const b = getOrCreate(s.bx, s.by);
    const dup = members.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
    if (!dup && a !== b) {
      members.push({
        id: `m_${idx + 1}`,
        a,
        b,
        material: s.material,
        ...(s.locked ? { locked: true } : {}),
      });
    }
  });

  return { nodes, members };
}

function buildSecretLevel(): LevelDef {
  const halfSpan = 16; // 32m colossal abyss
  const panels = 16;
  const trussH = 3.0;
  const leftRockY = 3.0;
  const rightRockY = 2.5;
  const p1X = -6;
  const p1Y = 3.0;
  const p2X = 8;
  const p2Y = 2.5;
  const pylon1Y = -5.8;
  const pylon2Y = -5.5;
  const backstayX = 19;
  const waterLevel = 6.2;
  const cliffOuterX = 44;
  const goalX = halfSpan + 3.4;

  const anchors: NodeData[] = [
    { id: 'a_left', x: -halfSpan, y: 0, fixed: true, anchorKind: 'road' },
    { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
    { id: 'a_pier_1l', x: p1X - 1, y: p1Y, fixed: true, anchorKind: 'rock' },
    { id: 'a_pier_1r', x: p1X + 1, y: p1Y, fixed: true, anchorKind: 'rock' },
    { id: 'a_tower_1', x: p1X, y: pylon1Y, fixed: true, anchorKind: 'tower' },
    { id: 'a_pier_2', x: p2X, y: p2Y, fixed: true, anchorKind: 'rock' },
    { id: 'a_right', x: halfSpan, y: 0, fixed: true, anchorKind: 'road' },
    { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' },
    { id: 'a_tower_2', x: halfSpan, y: pylon2Y, fixed: true, anchorKind: 'tower' },
    { id: 'a_backstay', x: backstayX, y: 0, fixed: true, anchorKind: 'rock' },
  ];

  const specs: MemberSpec[] = [];

  // Road deck across 32m
  for (let i = 0; i < panels; i++) {
    specs.push({
      ax: -halfSpan + i * 2,
      ay: 0,
      bx: -halfSpan + (i + 1) * 2,
      by: 0,
      material: 'road',
    });
  }

  // Heavy X-braced steel truss (height 3.0m)
  const cy = -trussH;
  for (let i = 1; i < panels - 1; i++) {
    specs.push({
      ax: -halfSpan + i * 2,
      ay: cy,
      bx: -halfSpan + (i + 1) * 2,
      by: cy,
      material: 'steel',
    });
  }
  specs.push({ ax: -halfSpan, ay: 0, bx: -halfSpan + 2, by: cy, material: 'steel' });
  specs.push({ ax: halfSpan, ay: 0, bx: halfSpan - 2, by: cy, material: 'steel' });

  for (let i = 1; i < panels; i++) {
    specs.push({
      ax: -halfSpan + i * 2,
      ay: 0,
      bx: -halfSpan + i * 2,
      by: cy,
      material: 'steel',
    });
  }
  for (let i = 1; i < panels - 1; i++) {
    const x0 = -halfSpan + i * 2;
    const x1 = x0 + 2;
    specs.push({ ax: x0, ay: cy, bx: x1, by: 0, material: 'steel' });
    specs.push({ ax: x0, ay: 0, bx: x1, by: cy, material: 'steel' });
  }

  // Shore rock braces (locked ruined stumps appear on level start!)
  specs.push(
    { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' },
    { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' }
  );

  // Twin-leg Pier 1 (x = -7 and -5, y = 3.0) fanned steel struts split 11.6t hurricane load
  specs.push(
    { ax: p1X - 1, ay: p1Y, bx: p1X - 4, by: 0, material: 'steel' },
    { ax: p1X - 1, ay: p1Y, bx: p1X - 2, by: 0, material: 'steel' },
    { ax: p1X - 1, ay: p1Y, bx: p1X, by: 0, material: 'steel' },
    { ax: p1X + 1, ay: p1Y, bx: p1X, by: 0, material: 'steel' },
    { ax: p1X + 1, ay: p1Y, bx: p1X + 2, by: 0, material: 'steel' },
    { ax: p1X + 1, ay: p1Y, bx: p1X + 4, by: 0, material: 'steel' }
  );

  // Pier 2 (x = 8, y = 2.5) braces
  specs.push(
    { ax: p2X, ay: p2Y, bx: p2X - 2, by: 0, material: 'steel' },
    { ax: p2X, ay: p2Y, bx: p2X, by: 0, material: 'steel' },
    { ax: p2X, ay: p2Y, bx: p2X + 2, by: 0, material: 'steel' }
  );

  // Stay cables from Pylon 1 (-6, -5.8) across the wide 14m center chasm
  for (const dx of [-6, -4, -2, 2, 4, 6]) {
    const tx = p1X + dx;
    if (tx >= -halfSpan && tx <= halfSpan && Math.hypot(dx, -pylon1Y) <= 8.4) {
      specs.push({ ax: p1X, ay: pylon1Y, bx: tx, by: 0, material: 'cable' });
    }
  }
  // Extra upper chord tie cables near pier 1 & mid-chasm to crush deflection and pier strut overload
  specs.push(
    { ax: p1X, ay: pylon1Y, bx: -8, by: cy, material: 'cable' },
    { ax: p1X, ay: pylon1Y, bx: -4, by: cy, material: 'cable' },
    { ax: p1X, ay: pylon1Y, bx: -2, by: cy, material: 'cable' },
    { ax: p1X, ay: pylon1Y, bx: 0, by: cy, material: 'cable' }
  );

  // Stay cables from Pylon 2 (16, -5.5) + rear rock backstay
  specs.push({ ax: halfSpan, ay: pylon2Y, bx: backstayX, by: 0, material: 'cable' });
  for (const step of [2, 4, 6]) {
    const tx = halfSpan - step;
    if (Math.hypot(step, -pylon2Y) <= 8.4) {
      specs.push({ ax: halfSpan, ay: pylon2Y, bx: tx, by: 0, material: 'cable' });
    }
  }

  const solution = buildBlueprint(anchors, specs);

  // Locked ruined abutment fragments visible right when the player enters Level -1
  const starterSpecs: MemberSpec[] = [
    { ax: -halfSpan, ay: 0, bx: -halfSpan + 2, by: 0, material: 'road', locked: true },
    { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel', locked: true },
    { ax: -halfSpan, ay: 0, bx: -halfSpan + 2, by: cy, material: 'steel', locked: true },
    { ax: -halfSpan + 2, ay: 0, bx: -halfSpan + 2, by: cy, material: 'steel', locked: true },
    { ax: halfSpan, ay: 0, bx: halfSpan - 2, by: 0, material: 'road', locked: true },
    { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel', locked: true },
    { ax: halfSpan, ay: pylon2Y, bx: backstayX, by: 0, material: 'cable', locked: true },
  ];
  const starterBlueprint = buildBlueprint(anchors, starterSpecs);

  const solutionCost = calculateBridgeCost(solution);
  const budget = Math.ceil((solutionCost * 1.02) / 100) * 100;

  return {
    id: SECRET_LEVEL_ID,
    index: SECRET_LEVEL_INDEX,
    season: 'winter',
    name: 'Der Abgrund',
    subtitle: '32 m · 11,6 t · Höllenböen · 1,18g · Eis',
    budget,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel,
    bounds: {
      minX: -(halfSpan + 7.2),
      maxX: halfSpan + 7.4,
      minY: -7.5,
      maxY: waterLevel + 2.2,
    },
    buildBounds: {
      minX: -(halfSpan + 4.0),
      maxX: halfSpan + 4.5,
      minY: -6.8,
      maxY: waterLevel - 0.3,
    },
    goalX,
    specialBadge: { label: 'GEHEIM · Hölle', kind: 'wind' },
    skyMood: 'storm',
    mountainSeed: 66613,
    waterDecor: 'rapids',
    wind: {
      force: -4.8,
      gustAmp: 2.2,
      gustPeriod: 2.3,
      label: 'Höllenböen',
    },
    gravityScale: 1.18,
    iceSurface: true,
    bonusStars: [
      { x: -11, y: -0.75, label: 'West' },
      { x: -1, y: -0.75, label: 'Abgrund' },
      { x: 4, y: -0.75, label: 'Kluft' },
      { x: 12, y: -0.75, label: 'Ost' },
    ],
    landmarks: [
      { kind: 'ruin', side: 'left', offsetX: -4.0, scale: 1.15 },
      { kind: 'signalTower', side: 'right', offsetX: 3.4, scale: 1.08, color: '#dc2626' },
      { kind: 'sunkenShip', side: 'water', offsetX: 1.0, offsetY: 0.05, scale: 1.15 },
      { kind: 'windsock', side: 'left', offsetX: 1.0, scale: 1.0 },
    ],
    starterBlueprint,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -cliffOuterX, y: 0 },
          { x: -halfSpan, y: 0 },
          { x: -halfSpan, y: 3.6 },
          { x: -(halfSpan + 0.9), y: 5.2 },
          { x: -(halfSpan + 2.2), y: 8.6 },
          { x: -(halfSpan + 2.8), y: 14 },
          { x: -cliffOuterX, y: 14 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: p1X - 1.5, y: p1Y },
          { x: p1X + 1.5, y: p1Y },
          { x: p1X + 2.25, y: waterLevel + 1.4 },
          { x: p1X + 2.85, y: 14 },
          { x: p1X - 2.85, y: 14 },
          { x: p1X - 2.25, y: waterLevel + 1.4 },
        ],
      },
      {
        kind: 'tower',
        points: [
          { x: p1X - 0.45, y: pylon1Y - 0.25 },
          { x: p1X + 0.45, y: pylon1Y - 0.25 },
          { x: p1X + 0.7, y: p1Y },
          { x: p1X - 0.7, y: p1Y },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: p2X - 0.7, y: p2Y },
          { x: p2X + 0.7, y: p2Y },
          { x: p2X + 1.45, y: waterLevel + 1.4 },
          { x: p2X + 2.0, y: 14 },
          { x: p2X - 2.0, y: 14 },
          { x: p2X - 1.45, y: waterLevel + 1.4 },
        ],
      },
      {
        kind: 'tower',
        points: [
          { x: halfSpan - 0.48, y: pylon2Y - 0.25 },
          { x: halfSpan + 0.48, y: pylon2Y - 0.25 },
          { x: halfSpan + 0.72, y: 0 },
          { x: halfSpan - 0.72, y: 0 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: halfSpan, y: 0 },
          { x: cliffOuterX, y: 0 },
          { x: cliffOuterX, y: 14 },
          { x: halfSpan + 2.8, y: 14 },
          { x: halfSpan + 2.0, y: 8.4 },
          { x: halfSpan + 0.9, y: 5.0 },
          { x: halfSpan, y: 3.2 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -cliffOuterX, y1: 0, x2: -halfSpan, y2: 0, driveable: true },
      { x1: halfSpan, y1: 0, x2: cliffOuterX, y2: 0, driveable: true },
      { x1: p1X - 1.5, y1: p1Y, x2: p1X + 1.5, y2: p1Y, driveable: false },
      { x1: p2X - 0.7, y1: p2Y, x2: p2X + 0.7, y2: p2Y, driveable: false },
    ],
    anchors,
    trees: [],
    vehicles: [
      {
        id: 'v1',
        type: 'suv',
        label: 'Sturm-Kombi',
        startX: -19.2,
        goalX,
        mass: 1650,
        wheelBase: 1.65,
        wheelRadius: 0.31,
        bodyWidth: 2.5,
        bodyHeight: 0.92,
        targetSpeed: 3.3,
        color: '#991b1b',
        accentColor: '#fecaca',
      },
      {
        id: 'v2',
        type: 'van',
        label: 'Pionier-Transporter',
        startX: -23.0,
        goalX,
        mass: 2100,
        wheelBase: 1.85,
        wheelRadius: 0.32,
        bodyWidth: 2.8,
        bodyHeight: 1.15,
        targetSpeed: 3.0,
        color: '#3f3f46',
        accentColor: '#fca5a5',
        startDelay: 0.9,
      },
      {
        id: 'v3',
        type: 'truck',
        label: 'Schwerlaster I',
        startX: -27.8,
        goalX,
        mass: 3850,
        wheelBase: 2.6,
        wheelRadius: 0.37,
        bodyWidth: 3.85,
        bodyHeight: 1.6,
        targetSpeed: 2.75,
        color: '#18181b',
        accentColor: '#ef4444',
        startDelay: 1.9,
      },
      {
        id: 'v4',
        type: 'truck',
        label: 'Schwerlaster II',
        startX: -32.8,
        goalX,
        mass: 3950,
        wheelBase: 2.6,
        wheelRadius: 0.37,
        bodyWidth: 3.85,
        bodyHeight: 1.6,
        targetSpeed: 2.7,
        color: '#450a0a',
        accentColor: '#f87171',
        startDelay: 2.9,
      },
    ],
    solution,
    hint: 'Der Abgrund: 32 m, Höllenböen, 1,18g, Glatteis und 11,6 t! Nutze Stahl-Kreuzfachwerk und beide Pylone.',
  };
}

export const SECRET_LEVEL: LevelDef = buildSecretLevel();
