import { generateExtraLevels, LEVEL_CHAPTERS } from './levelGenerator';
import { BlueprintData, getLevelSeason, LevelDef, MaterialType, NodeData, SEASONS, SeasonType } from './types';

export { getLevelSeason, LEVEL_CHAPTERS, SEASONS };
export type { SeasonType };

/**
 * Helper to construct a clean truss blueprint with automatic node deduplication.
 */
function buildBlueprint(
  anchors: NodeData[],
  specs: Array<{ ax: number; ay: number; bx: number; by: number; material: MaterialType }>
): BlueprintData {
  const nodes: NodeData[] = anchors.map((a) => ({ ...a }));
  const members: BlueprintData['members'] = [];

  const getOrCreate = (x: number, y: number): string => {
    const existing = nodes.find((n) => Math.hypot(n.x - x, n.y - y) < 0.05);
    if (existing) return existing.id;
    const id = `n_${nodes.length + 1}`;
    nodes.push({ id, x, y, fixed: false });
    return id;
  };

  specs.forEach((s, idx) => {
    const a = getOrCreate(s.ax, s.ay);
    const b = getOrCreate(s.bx, s.by);
    const dup = members.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
    if (!dup && a !== b) {
      members.push({ id: `m_${idx + 1}`, a, b, material: s.material });
    }
  });

  return { nodes, members };
}

/**
 * Generates a classic Warren / Pratt truss deck spanning [startX..endX] at y=0.
 */
function createDeckTruss(params: {
  startX: number;
  endX: number;
  panels: number;
  height: number; // positive = truss ABOVE road (negative y), negative = truss BELOW road
  chordMaterial: MaterialType;
  webMaterial: MaterialType;
  roadMaterial?: MaterialType;
  /** Optional extra rock anchor at ends below/above deck */
  sideBraces?: Array<{ x: number; y: number; tx: number; ty: number; material: MaterialType }>;
}): Array<{ ax: number; ay: number; bx: number; by: number; material: MaterialType }> {
  const { startX, endX, panels, height, chordMaterial, webMaterial, roadMaterial = 'road' } = params;
  const dx = (endX - startX) / panels;
  const specs: Array<{ ax: number; ay: number; bx: number; by: number; material: MaterialType }> = [];

  // Road deck along y = 0
  for (let i = 0; i < panels; i++) {
    specs.push({
      ax: startX + i * dx,
      ay: 0,
      bx: startX + (i + 1) * dx,
      by: 0,
      material: roadMaterial,
    });
  }

  // Top (or bottom) chord
  const cy = -height;
  for (let i = 1; i < panels - 1; i++) {
    specs.push({
      ax: startX + i * dx,
      ay: cy,
      bx: startX + (i + 1) * dx,
      by: cy,
      material: chordMaterial,
    });
  }

  // End inclined chords connecting abutments (startX,0) and (endX,0) to first/last top node
  specs.push({
    ax: startX,
    ay: 0,
    bx: startX + dx,
    by: cy,
    material: chordMaterial,
  });
  specs.push({
    ax: endX,
    ay: 0,
    bx: endX - dx,
    by: cy,
    material: chordMaterial,
  });

  // Vertical posts & diagonals
  for (let i = 1; i < panels; i++) {
    specs.push({
      ax: startX + i * dx,
      ay: 0,
      bx: startX + i * dx,
      by: cy,
      material: webMaterial,
    });
  }

  for (let i = 1; i < panels - 1; i++) {
    const isLeftHalf = i < panels / 2;
    if (isLeftHalf) {
      specs.push({
        ax: startX + i * dx,
        ay: cy,
        bx: startX + (i + 1) * dx,
        by: 0,
        material: webMaterial,
      });
    } else {
      specs.push({
        ax: startX + i * dx,
        ay: 0,
        bx: startX + (i + 1) * dx,
        by: cy,
        material: webMaterial,
      });
    }
  }

  if (params.sideBraces) {
    for (const b of params.sideBraces) {
      specs.push({ ax: b.x, ay: b.y, bx: b.tx, by: b.ty, material: b.material });
    }
  }

  return specs;
}

// =========================================================================
// LEVEL 1: Der erste Übergang (8m gap, Pkw, Wood + Road)
// =========================================================================
const l1Anchors: NodeData[] = [
  { id: 'a_left', x: -4, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_right', x: 4, y: 0, fixed: true, anchorKind: 'road' },
];
const l1Solution = buildBlueprint(
  l1Anchors,
  createDeckTruss({
    startX: -4,
    endX: 4,
    panels: 4,
    height: 2,
    chordMaterial: 'wood',
    webMaterial: 'wood',
  })
);

// =========================================================================
// LEVEL 2: Talbrücke (10m gap, Kombi + Lieferwagen, Road + Wood + Steel)
// =========================================================================
const l2Anchors: NodeData[] = [
  { id: 'a_left', x: -5, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -5, y: 2, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 5, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 5, y: 2, fixed: true, anchorKind: 'rock' },
];
const l2Solution = buildBlueprint(
  l2Anchors,
  createDeckTruss({
    startX: -5,
    endX: 5,
    panels: 5,
    height: 2,
    chordMaterial: 'wood',
    webMaterial: 'wood',
    sideBraces: [
      { x: -5, y: 2, tx: -3, ty: 0, material: 'wood' },
      { x: 5, y: 2, tx: 3, ty: 0, material: 'wood' },
    ],
  })
);

// =========================================================================
// LEVEL 3: Die Schlucht (14m gap with center pier anchor, SUV + Pickup)
// =========================================================================
const l3Anchors: NodeData[] = [
  { id: 'a_left', x: -7, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -7, y: 2, fixed: true, anchorKind: 'rock' },
  { id: 'a_pier', x: 0, y: 2, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 7, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 7, y: 2, fixed: true, anchorKind: 'rock' },
];
const l3Solution = buildBlueprint(l3Anchors, [
  ...createDeckTruss({
    startX: -7,
    endX: 7,
    panels: 7,
    height: 2,
    chordMaterial: 'wood',
    webMaterial: 'wood',
  }),
  // Central V-support from center rock pier
  { ax: 0, ay: 2, bx: -1, by: 0, material: 'wood' },
  { ax: 0, ay: 2, bx: 1, by: 0, material: 'wood' },
  { ax: -7, ay: 2, bx: -5, by: 0, material: 'wood' },
  { ax: 7, ay: 2, bx: 5, by: 0, material: 'wood' },
]);

// =========================================================================
// LEVEL 4: Hängepartie (14m gap with elevated cable towers, teaches Seil)
// =========================================================================
const l4Anchors: NodeData[] = [
  { id: 'a_left', x: -7, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_tower_l', x: -7, y: -4.5, fixed: true, anchorKind: 'tower' },
  { id: 'a_right', x: 7, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_tower_r', x: 7, y: -4.5, fixed: true, anchorKind: 'tower' },
];
const l4Solution = buildBlueprint(l4Anchors, [
  // Road deck (7 panels of 2m)
  { ax: -7, ay: 0, bx: -5, by: 0, material: 'road' },
  { ax: -5, ay: 0, bx: -3, by: 0, material: 'road' },
  { ax: -3, ay: 0, bx: -1, by: 0, material: 'road' },
  { ax: -1, ay: 0, bx: 1, by: 0, material: 'road' },
  { ax: 1, ay: 0, bx: 3, by: 0, material: 'road' },
  { ax: 3, ay: 0, bx: 5, by: 0, material: 'road' },
  { ax: 5, ay: 0, bx: 7, by: 0, material: 'road' },
  // Light wood stiffening truss below deck (so road doesn't buckle sideways between cables)
  { ax: -7, ay: 0, bx: -5, by: -1.5, material: 'wood' },
  { ax: -5, ay: -1.5, bx: -3, by: -1.5, material: 'wood' },
  { ax: -3, ay: -1.5, bx: -1, by: -1.5, material: 'wood' },
  { ax: -1, ay: -1.5, bx: 1, by: -1.5, material: 'wood' },
  { ax: 1, ay: -1.5, bx: 3, by: -1.5, material: 'wood' },
  { ax: 3, ay: -1.5, bx: 5, by: -1.5, material: 'wood' },
  { ax: 5, ay: -1.5, bx: 7, by: 0, material: 'wood' },
  { ax: -5, ay: 0, bx: -5, by: -1.5, material: 'wood' },
  { ax: -3, ay: 0, bx: -3, by: -1.5, material: 'wood' },
  { ax: -1, ay: 0, bx: -1, by: -1.5, material: 'wood' },
  { ax: 1, ay: 0, bx: 1, by: -1.5, material: 'wood' },
  { ax: 3, ay: 0, bx: 3, by: -1.5, material: 'wood' },
  { ax: 5, ay: 0, bx: 5, by: -1.5, material: 'wood' },
  { ax: -5, ay: -1.5, bx: -3, by: 0, material: 'wood' },
  { ax: -3, ay: -1.5, bx: -1, by: 0, material: 'wood' },
  { ax: 1, ay: 0, bx: 3, by: -1.5, material: 'wood' },
  { ax: 3, ay: 0, bx: 5, by: -1.5, material: 'wood' },
  // Cable stays radiating from elevated towers
  { ax: -7, ay: -4.5, bx: -5, by: 0, material: 'cable' },
  { ax: -7, ay: -4.5, bx: -3, by: 0, material: 'cable' },
  { ax: -7, ay: -4.5, bx: -1, by: 0, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 5, by: 0, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 3, by: 0, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 1, by: 0, material: 'cable' },
  // Suspension top-tie cable between towers
  { ax: -7, ay: -4.5, bx: -3, by: -1.5, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 3, by: -1.5, material: 'cable' },
]);

// =========================================================================
// LEVEL 5: Schwertransport (12m gap, Heavy Box Truck, requires Steel truss)
// =========================================================================
const l5Anchors: NodeData[] = [
  { id: 'a_left', x: -6, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -6, y: 2, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 6, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 6, y: 2, fixed: true, anchorKind: 'rock' },
];
const l5Solution = buildBlueprint(
  l5Anchors,
  createDeckTruss({
    startX: -6,
    endX: 6,
    panels: 6,
    height: 2.5,
    chordMaterial: 'steel',
    webMaterial: 'steel',
    sideBraces: [
      { x: -6, y: 2, tx: -4, ty: 0, material: 'steel' },
      { x: 6, y: 2, tx: 4, ty: 0, material: 'steel' },
    ],
  })
);

// =========================================================================
// LEVEL 6: Doppelquerung (16m chasm with center island pier + towers, convoy)
// =========================================================================
const l6Anchors: NodeData[] = [
  { id: 'a_left', x: -8, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -8, y: 2.5, fixed: true, anchorKind: 'rock' },
  { id: 'a_mid_l', x: -1, y: 2, fixed: true, anchorKind: 'rock' },
  { id: 'a_mid_r', x: 1, y: 2, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 8, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 8, y: 2.5, fixed: true, anchorKind: 'rock' },
  { id: 'a_tower_m', x: 0, y: -4.5, fixed: true, anchorKind: 'tower' },
];
const l6Solution = buildBlueprint(l6Anchors, [
  ...createDeckTruss({
    startX: -8,
    endX: 8,
    panels: 8,
    height: 2,
    chordMaterial: 'steel',
    webMaterial: 'wood',
  }),
  // Center island steel pier bracing
  { ax: -1, ay: 2, bx: -2, by: 0, material: 'steel' },
  { ax: -1, ay: 2, bx: 0, by: 0, material: 'steel' },
  { ax: 1, ay: 2, bx: 0, by: 0, material: 'steel' },
  { ax: 1, ay: 2, bx: 2, by: 0, material: 'steel' },
  // End braces
  { ax: -8, ay: 2.5, bx: -6, by: 0, material: 'steel' },
  { ax: 8, ay: 2.5, bx: 6, by: 0, material: 'steel' },
  // Stay cables from central tower
  { ax: 0, ay: -4.5, bx: -4, by: 0, material: 'cable' },
  { ax: 0, ay: -4.5, bx: 4, by: 0, material: 'cable' },
  { ax: 0, ay: -4.5, bx: -6, by: 0, material: 'cable' },
  { ax: 0, ay: -4.5, bx: 6, by: 0, material: 'cable' },
]);

export const LEVELS: LevelDef[] = [
  {
    id: 'level_1',
    index: 0,
    season: 'spring',
    name: 'Der erste Übergang',
    subtitle: '8 m Schlucht · Pkw',
    budget: 4500,
    availableMaterials: ['road', 'wood'],
    waterLevel: 4.5,
    bounds: { minX: -10.5, maxX: 10.5, minY: -5.5, maxY: 6.2 },
    buildBounds: { minX: -6, maxX: 6, minY: -5.0, maxY: 4.0 },
    goalX: 7.2,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -24, y: 0 },
          { x: -4, y: 0 },
          { x: -4.3, y: 2.5 },
          { x: -5.2, y: 6.2 },
          { x: -5.8, y: 12 },
          { x: -24, y: 12 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 4, y: 0 },
          { x: 24, y: 0 },
          { x: 24, y: 12 },
          { x: 5.8, y: 12 },
          { x: 5.1, y: 6.0 },
          { x: 4.3, y: 2.5 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -24, y1: 0, x2: -4, y2: 0, driveable: true },
      { x1: 4, y1: 0, x2: 24, y2: 0, driveable: true },
      { x1: -4, y1: 0, x2: -5.5, y2: 7, driveable: false },
      { x1: 4, y1: 0, x2: 5.5, y2: 7, driveable: false },
    ],
    anchors: l1Anchors,
    trees: [
      { x: -9.4, y: 0, scale: 1.0, variant: 0 },
      { x: -8.3, y: 0, scale: 0.78, variant: 1 },
      { x: 8.6, y: 0, scale: 0.92, variant: 2 },
      { x: 9.8, y: 0, scale: 1.1, variant: 0 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'car',
        label: 'Pkw',
        startX: -7.5,
        goalX: 7.2,
        mass: 850,
        wheelBase: 1.45,
        wheelRadius: 0.28,
        bodyWidth: 2.25,
        bodyHeight: 0.78,
        targetSpeed: 3.1,
        color: '#e0533c',
        accentColor: '#f6d2c8',
      },
    ],
    solution: l1Solution,
    hint: 'Dreiecke aus Holz stabilisieren die Fahrbahn zuverlässig.',
  },
  {
    id: 'level_2',
    index: 1,
    season: 'spring',
    name: 'Talbrücke',
    subtitle: '10 m Schlucht · Kombi & Transporter',
    budget: 6600,
    availableMaterials: ['road', 'wood', 'steel'],
    waterLevel: 4.8,
    bounds: { minX: -12.0, maxX: 12.0, minY: -5.5, maxY: 6.5 },
    buildBounds: { minX: -7, maxX: 7, minY: -5.0, maxY: 4.2 },
    goalX: 8.4,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -24, y: 0 },
          { x: -5, y: 0 },
          { x: -5, y: 2.4 },
          { x: -6.2, y: 6.6 },
          { x: -6.8, y: 12 },
          { x: -24, y: 12 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 5, y: 0 },
          { x: 24, y: 0 },
          { x: 24, y: 12 },
          { x: 6.8, y: 12 },
          { x: 6.2, y: 6.6 },
          { x: 5, y: 2.4 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -24, y1: 0, x2: -5, y2: 0, driveable: true },
      { x1: 5, y1: 0, x2: 24, y2: 0, driveable: true },
      { x1: -5, y1: 0, x2: -5, y2: 2.4, driveable: false },
      { x1: 5, y1: 0, x2: 5, y2: 2.4, driveable: false },
    ],
    anchors: l2Anchors,
    trees: [
      { x: -11.2, y: 0, scale: 1.05, variant: 1 },
      { x: -9.8, y: 0, scale: 0.85, variant: 0 },
      { x: 9.8, y: 0, scale: 0.9, variant: 2 },
      { x: 11.2, y: 0, scale: 1.12, variant: 1 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'suv',
        label: 'Kombi',
        startX: -8.2,
        goalX: 8.4,
        mass: 1100,
        wheelBase: 1.65,
        wheelRadius: 0.31,
        bodyWidth: 2.5,
        bodyHeight: 0.92,
        targetSpeed: 3.1,
        color: '#2b7a78',
        accentColor: '#d0ecea',
      },
      {
        id: 'v2',
        type: 'van',
        label: 'Transporter',
        startX: -11.6,
        goalX: 8.4,
        mass: 1300,
        wheelBase: 1.85,
        wheelRadius: 0.32,
        bodyWidth: 2.8,
        bodyHeight: 1.15,
        targetSpeed: 2.9,
        color: '#d9932c',
        accentColor: '#fae8cc',
        startDelay: 1.1,
      },
    ],
    solution: l2Solution,
    hint: 'Nutze die unteren Felsanker für schräge Druckstreben.',
  },
  {
    id: 'level_3',
    index: 2,
    season: 'spring',
    name: 'Die Schlucht',
    subtitle: '14 m mit Mittelpfeiler · 2 Fahrzeuge',
    budget: 9800,
    availableMaterials: ['road', 'wood', 'steel'],
    waterLevel: 5.0,
    bounds: { minX: -14.0, maxX: 14.0, minY: -5.8, maxY: 6.8 },
    buildBounds: { minX: -8.5, maxX: 8.5, minY: -5.2, maxY: 4.5 },
    goalX: 10.2,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -26, y: 0 },
          { x: -7, y: 0 },
          { x: -7, y: 2.6 },
          { x: -8.2, y: 7.0 },
          { x: -8.6, y: 12 },
          { x: -26, y: 12 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: -0.65, y: 2.0 },
          { x: 0.65, y: 2.0 },
          { x: 1.4, y: 5.8 },
          { x: 1.9, y: 12 },
          { x: -1.9, y: 12 },
          { x: -1.4, y: 5.8 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 7, y: 0 },
          { x: 26, y: 0 },
          { x: 26, y: 12 },
          { x: 8.6, y: 12 },
          { x: 8.2, y: 7.0 },
          { x: 7, y: 2.6 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -26, y1: 0, x2: -7, y2: 0, driveable: true },
      { x1: 7, y1: 0, x2: 26, y2: 0, driveable: true },
      { x1: -0.65, y1: 2.0, x2: 0.65, y2: 2.0, driveable: false },
    ],
    anchors: l3Anchors,
    trees: [
      { x: -12.6, y: 0, scale: 1.0, variant: 2 },
      { x: -11.4, y: 0, scale: 0.78, variant: 0 },
      { x: 11.4, y: 0, scale: 0.9, variant: 1 },
      { x: 12.8, y: 0, scale: 1.08, variant: 0 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'car',
        label: 'Pkw',
        startX: -10.2,
        goalX: 10.2,
        mass: 900,
        wheelBase: 1.45,
        wheelRadius: 0.28,
        bodyWidth: 2.25,
        bodyHeight: 0.78,
        targetSpeed: 3.3,
        color: '#3c6e9c',
        accentColor: '#d4e6f5',
      },
      {
        id: 'v2',
        type: 'suv',
        label: 'Geländewagen',
        startX: -13.4,
        goalX: 10.2,
        mass: 1250,
        wheelBase: 1.68,
        wheelRadius: 0.32,
        bodyWidth: 2.52,
        bodyHeight: 0.94,
        targetSpeed: 3.0,
        color: '#4e8a4e',
        accentColor: '#d8eed8',
        startDelay: 1.2,
      },
    ],
    solution: l3Solution,
    hint: 'Der Mittelpfeiler halbiert die freie Spannweite.',
  },
  {
    id: 'level_4',
    index: 3,
    season: 'spring',
    name: 'Hängepartie',
    subtitle: '14 m mit Kabeltürmen · Seilbrücke',
    budget: 15000,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.0,
    bounds: { minX: -13.8, maxX: 13.8, minY: -6.2, maxY: 6.5 },
    buildBounds: { minX: -8.5, maxX: 8.5, minY: -5.6, maxY: 4.4 },
    goalX: 10.0,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -26, y: 0 },
          { x: -7, y: 0 },
          { x: -7.2, y: 2.8 },
          { x: -8.4, y: 7.0 },
          { x: -8.8, y: 12 },
          { x: -26, y: 12 },
        ],
      },
      {
        kind: 'tower',
        points: [
          { x: -7.45, y: -4.75 },
          { x: -6.55, y: -4.75 },
          { x: -6.35, y: 0 },
          { x: -7.65, y: 0 },
        ],
      },
      {
        kind: 'tower',
        points: [
          { x: 6.55, y: -4.75 },
          { x: 7.45, y: -4.75 },
          { x: 7.65, y: 0 },
          { x: 6.35, y: 0 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 7, y: 0 },
          { x: 26, y: 0 },
          { x: 26, y: 12 },
          { x: 8.8, y: 12 },
          { x: 8.4, y: 7.0 },
          { x: 7.2, y: 2.8 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -26, y1: 0, x2: -7, y2: 0, driveable: true },
      { x1: 7, y1: 0, x2: 26, y2: 0, driveable: true },
    ],
    anchors: l4Anchors,
    trees: [
      { x: -12.2, y: 0, scale: 1.0, variant: 0 },
      { x: -11.0, y: 0, scale: 0.8, variant: 2 },
      { x: 11.2, y: 0, scale: 0.92, variant: 1 },
      { x: 12.6, y: 0, scale: 1.05, variant: 0 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'suv',
        label: 'Kombi',
        startX: -10.5,
        goalX: 10.0,
        mass: 1150,
        wheelBase: 1.65,
        wheelRadius: 0.31,
        bodyWidth: 2.5,
        bodyHeight: 0.92,
        targetSpeed: 3.1,
        color: '#c85a32',
        accentColor: '#f5dbd1',
      },
      {
        id: 'v2',
        type: 'van',
        label: 'Transporter',
        startX: -13.5,
        goalX: 10.0,
        mass: 1350,
        wheelBase: 1.85,
        wheelRadius: 0.32,
        bodyWidth: 2.8,
        bodyHeight: 1.15,
        targetSpeed: 2.9,
        color: '#465f75',
        accentColor: '#d8e3ec',
        startDelay: 1.4,
      },
    ],
    solution: l4Solution,
    hint: 'Seile tragen enorme Zuglasten von den Türmen zur Fahrbahn.',
  },
  {
    id: 'level_5',
    index: 4,
    season: 'spring',
    name: 'Schwertransport',
    subtitle: '12 m Schlucht · Schwerer Lkw',
    budget: 22000,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.0,
    bounds: { minX: -13.2, maxX: 13.2, minY: -6.0, maxY: 6.5 },
    buildBounds: { minX: -7.5, maxX: 7.5, minY: -5.4, maxY: 4.4 },
    goalX: 9.4,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -26, y: 0 },
          { x: -6, y: 0 },
          { x: -6, y: 2.6 },
          { x: -7.4, y: 7.0 },
          { x: -7.8, y: 12 },
          { x: -26, y: 12 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 6, y: 0 },
          { x: 26, y: 0 },
          { x: 26, y: 12 },
          { x: 7.8, y: 12 },
          { x: 7.4, y: 7.0 },
          { x: 6, y: 2.6 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -26, y1: 0, x2: -6, y2: 0, driveable: true },
      { x1: 6, y1: 0, x2: 26, y2: 0, driveable: true },
    ],
    anchors: l5Anchors,
    trees: [
      { x: -11.9, y: 0, scale: 1.0, variant: 1 },
      { x: -10.8, y: 0, scale: 0.78, variant: 2 },
      { x: 10.6, y: 0, scale: 0.94, variant: 0 },
      { x: 12.1, y: 0, scale: 1.12, variant: 1 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'truck',
        label: 'Lkw',
        startX: -9.8,
        goalX: 9.4,
        mass: 2400,
        wheelBase: 2.65,
        wheelRadius: 0.38,
        bodyWidth: 3.9,
        bodyHeight: 1.65,
        targetSpeed: 2.5,
        color: '#2e597a',
        accentColor: '#e4ecf2',
      },
    ],
    solution: l5Solution,
    hint: 'Holz bricht unter dem Lkw – baue das Hauptfachwerk aus Stahl.',
  },
  {
    id: 'level_6',
    index: 5,
    season: 'spring',
    name: 'Doppelquerung',
    subtitle: '16 m Konvoi · Mittelinsel & Turm',
    budget: 26000,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.2,
    bounds: { minX: -15.5, maxX: 15.5, minY: -6.5, maxY: 7.0 },
    buildBounds: { minX: -9.5, maxX: 9.5, minY: -5.8, maxY: 4.6 },
    goalX: 11.4,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -28, y: 0 },
          { x: -8, y: 0 },
          { x: -8, y: 3.0 },
          { x: -9.4, y: 7.4 },
          { x: -10.0, y: 12 },
          { x: -28, y: 12 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: -1.45, y: 2.0 },
          { x: 1.45, y: 2.0 },
          { x: 2.2, y: 6.2 },
          { x: 2.8, y: 12 },
          { x: -2.8, y: 12 },
          { x: -2.2, y: 6.2 },
        ],
      },
      {
        kind: 'tower',
        points: [
          { x: -0.45, y: -4.75 },
          { x: 0.45, y: -4.75 },
          { x: 0.7, y: 2.0 },
          { x: -0.7, y: 2.0 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 8, y: 0 },
          { x: 28, y: 0 },
          { x: 28, y: 12 },
          { x: 10.0, y: 12 },
          { x: 9.4, y: 7.4 },
          { x: 8, y: 3.0 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -28, y1: 0, x2: -8, y2: 0, driveable: true },
      { x1: 8, y1: 0, x2: 28, y2: 0, driveable: true },
      { x1: -1.45, y1: 2.0, x2: 1.45, y2: 2.0, driveable: false },
    ],
    anchors: l6Anchors,
    trees: [
      { x: -13.8, y: 0, scale: 1.0, variant: 0 },
      { x: -12.4, y: 0, scale: 0.84, variant: 2 },
      { x: 12.6, y: 0, scale: 0.9, variant: 1 },
      { x: 14.0, y: 0, scale: 1.1, variant: 0 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'car',
        label: 'Pkw',
        startX: -11.2,
        goalX: 11.4,
        mass: 900,
        wheelBase: 1.45,
        wheelRadius: 0.28,
        bodyWidth: 2.25,
        bodyHeight: 0.78,
        targetSpeed: 3.4,
        color: '#d9534f',
        accentColor: '#f8d7d6',
      },
      {
        id: 'v2',
        type: 'van',
        label: 'Transporter',
        startX: -14.8,
        goalX: 11.4,
        mass: 1350,
        wheelBase: 1.85,
        wheelRadius: 0.32,
        bodyWidth: 2.8,
        bodyHeight: 1.15,
        targetSpeed: 3.1,
        color: '#d9932c',
        accentColor: '#fae8cc',
        startDelay: 1.0,
      },
      {
        id: 'v3',
        type: 'truck',
        label: 'Lkw',
        startX: -19.2,
        goalX: 11.4,
        mass: 2150,
        wheelBase: 2.6,
        wheelRadius: 0.37,
        bodyWidth: 3.8,
        bodyHeight: 1.6,
        targetSpeed: 2.8,
        color: '#2e597a',
        accentColor: '#e4ecf2',
        startDelay: 2.2,
      },
    ],
    solution: l6Solution,
    hint: 'Kombiniere Stahl-Obergurt, Mittelpfeiler und Seile vom Turm.',
  },
  ...generateExtraLevels(),
];
