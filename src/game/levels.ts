import {
  getHydraulicLevelById,
  getHydraulicLevelByIndex,
  HYDRAULIC_LEVEL_BASE_INDEX,
  HYDRAULIC_LEVEL_COUNT,
  HYDRAULIC_LEVELS,
  isHydraulicLevelIndex,
} from './hydraulicLevels';
import { generateExtraLevels, LEVEL_CHAPTERS } from './levelGenerator';
import { sampleTerrainY } from './physics';
import { SECRET_LEVEL, SECRET_LEVEL_ID, SECRET_LEVEL_INDEX } from './secretLevel';
import { BlueprintData, getLevelSeason, LevelDef, MaterialType, NodeData, SEASONS, SeasonType } from './types';

export {
  getLevelSeason,
  HYDRAULIC_LEVEL_BASE_INDEX,
  HYDRAULIC_LEVEL_COUNT,
  HYDRAULIC_LEVELS,
  isHydraulicLevelIndex,
  LEVEL_CHAPTERS,
  SEASONS,
  SECRET_LEVEL,
  SECRET_LEVEL_ID,
  SECRET_LEVEL_INDEX,
};
export type { SeasonType };

export const LEVEL_SYSTEM_VERSION = '3.0.0';
export const TOTAL_FIXED_LEVELS = 300;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

export function getLevelByIndex(index: number): LevelDef {
  if (index === SECRET_LEVEL_INDEX) return SECRET_LEVEL;
  const hyd = getHydraulicLevelByIndex(index);
  if (hyd) return hyd;
  const clamped = Math.max(0, Math.min(LEVELS.length - 1, index));
  return LEVELS[clamped];
}

export function getLevelByNumber(levelNumber: number): LevelDef | undefined {
  if (levelNumber === -1) return SECRET_LEVEL;
  if (
    levelNumber >= HYDRAULIC_LEVEL_BASE_INDEX + 1 &&
    levelNumber <= HYDRAULIC_LEVEL_BASE_INDEX + HYDRAULIC_LEVEL_COUNT
  ) {
    return HYDRAULIC_LEVELS[levelNumber - HYDRAULIC_LEVEL_BASE_INDEX - 1];
  }
  if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > LEVELS.length) return undefined;
  return LEVELS[levelNumber - 1];
}

export function getLevelById(id: string): LevelDef | undefined {
  if (id === SECRET_LEVEL_ID) return SECRET_LEVEL;
  const hyd = getHydraulicLevelById(id);
  if (hyd) return hyd;
  return LEVELS.find((l) => l.id === id);
}

/**
 * Helper to construct a clean truss blueprint with automatic node deduplication.
 */
function buildBlueprint(
  anchors: NodeData[],
  specs: Array<{ ax: number; ay: number; bx: number; by: number; material: MaterialType; locked?: boolean }>
): BlueprintData {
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
      members.push({ id: `m_${idx + 1}`, a, b, material: s.material, ...(s.locked ? { locked: true } : {}) });
    }
  });

  return { nodes, members };
}

/**
 * Generates a classic Warren / Pratt truss deck spanning [startX..endX]
 * optionally sloped smoothly from yStart to yEnd!
 */
function createDeckTruss(params: {
  startX: number;
  endX: number;
  yStart?: number;
  yEnd?: number;
  panels: number;
  height: number; // positive = truss ABOVE road (negative y)
  chordMaterial: MaterialType;
  webMaterial: MaterialType;
  roadMaterial?: MaterialType;
  sideBraces?: Array<{ x: number; y: number; tx: number; ty: number; material: MaterialType; locked?: boolean }>;
}): Array<{ ax: number; ay: number; bx: number; by: number; material: MaterialType; locked?: boolean }> {
  const {
    startX,
    endX,
    yStart = 0,
    yEnd = 0,
    panels,
    height,
    chordMaterial,
    webMaterial,
    roadMaterial = 'road',
  } = params;
  const dx = (endX - startX) / panels;
  const yAt = (i: number) => yStart + ((yEnd - yStart) * i) / panels;
  const specs: Array<{ ax: number; ay: number; bx: number; by: number; material: MaterialType; locked?: boolean }> = [];

  // Road deck along slope
  for (let i = 0; i < panels; i++) {
    specs.push({
      ax: startX + i * dx,
      ay: yAt(i),
      bx: startX + (i + 1) * dx,
      by: yAt(i + 1),
      material: roadMaterial,
    });
  }

  // Top chord
  for (let i = 1; i < panels - 1; i++) {
    specs.push({
      ax: startX + i * dx,
      ay: yAt(i) - height,
      bx: startX + (i + 1) * dx,
      by: yAt(i + 1) - height,
      material: chordMaterial,
    });
  }

  // End inclined chords
  specs.push({
    ax: startX,
    ay: yAt(0),
    bx: startX + dx,
    by: yAt(1) - height,
    material: chordMaterial,
  });
  specs.push({
    ax: endX,
    ay: yAt(panels),
    bx: endX - dx,
    by: yAt(panels - 1) - height,
    material: chordMaterial,
  });

  // Vertical posts & diagonals
  for (let i = 1; i < panels; i++) {
    specs.push({
      ax: startX + i * dx,
      ay: yAt(i),
      bx: startX + i * dx,
      by: yAt(i) - height,
      material: webMaterial,
    });
  }

  for (let i = 1; i < panels - 1; i++) {
    const isLeftHalf = i < panels / 2;
    if (isLeftHalf) {
      specs.push({
        ax: startX + i * dx,
        ay: yAt(i) - height,
        bx: startX + (i + 1) * dx,
        by: yAt(i + 1),
        material: webMaterial,
      });
    } else {
      specs.push({
        ax: startX + i * dx,
        ay: yAt(i),
        bx: startX + (i + 1) * dx,
        by: yAt(i + 1) - height,
        material: webMaterial,
      });
    }
  }

  if (params.sideBraces) {
    for (const b of params.sideBraces) {
      specs.push({ ax: b.x, ay: b.y, bx: b.tx, by: b.ty, material: b.material, locked: b.locked });
    }
  }

  return specs;
}

// =========================================================================
// LEVEL 1: Der erste Übergang (8m, Windmühle + Blumenbogen + Bonusstern)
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
    height: 1.8,
    chordMaterial: 'wood',
    webMaterial: 'wood',
  })
);
const l1Starter = buildBlueprint(l1Anchors, [
  { ax: -4, ay: 0, bx: -2, by: 0, material: 'road' },
  { ax: -4, ay: 0, bx: -2, by: -1.8, material: 'wood' },
  { ax: -2, ay: 0, bx: -2, by: -1.8, material: 'wood' },
]);

// =========================================================================
// LEVEL 2: Kiesbank (10m Steigung bergauf! + Segelboot-Passage + Blockhütte)
// =========================================================================
const l2Anchors: NodeData[] = [
  { id: 'a_left', x: -5, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -5, y: 2.2, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 5, y: -1.0, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 5, y: 1.2, fixed: true, anchorKind: 'rock' },
];
const l2Solution = buildBlueprint(
  l2Anchors,
  createDeckTruss({
    startX: -5,
    endX: 5,
    yStart: 0,
    yEnd: -1.0,
    panels: 5,
    height: 2.0,
    chordMaterial: 'wood',
    webMaterial: 'wood',
    sideBraces: [
      { x: -5, y: 2.2, tx: -3, ty: -0.2, material: 'wood' },
      { x: 5, y: 1.2, tx: 3, ty: -0.8, material: 'wood' },
    ],
  })
);

// =========================================================================
// LEVEL 3: Felsspalte (12m Wasserfall + Wachturm-Ruine + Mittelpfeiler-Stützen)
// =========================================================================
const l3Anchors: NodeData[] = [
  { id: 'a_left', x: -6, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -6, y: 2.2, fixed: true, anchorKind: 'rock' },
  { id: 'a_pier', x: 0, y: 2.2, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 6, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 6, y: 2.2, fixed: true, anchorKind: 'rock' },
];
const l3StarterSpecs = [
  { ax: 0, ay: 2.2, bx: -2, by: 0, material: 'steel' as MaterialType, locked: true },
  { ax: 0, ay: 2.2, bx: 0, by: 0, material: 'steel' as MaterialType, locked: true },
  { ax: 0, ay: 2.2, bx: 2, by: 0, material: 'steel' as MaterialType, locked: true },
  { ax: -2, ay: 0, bx: 0, by: 0, material: 'road' as MaterialType, locked: true },
  { ax: 0, ay: 0, bx: 2, by: 0, material: 'road' as MaterialType, locked: true },
];
const l3Starter = buildBlueprint(l3Anchors, l3StarterSpecs);
const l3Solution = buildBlueprint(l3Anchors, [
  ...createDeckTruss({
    startX: -6,
    endX: 6,
    panels: 6,
    height: 2.0,
    chordMaterial: 'wood',
    webMaterial: 'wood',
  }),
  ...l3StarterSpecs,
  { ax: -6, ay: 2.2, bx: -4, by: 0, material: 'wood' },
  { ax: 6, ay: 2.2, bx: 4, by: 0, material: 'wood' },
]);

// =========================================================================
// LEVEL 4: Seilgewölbe (14m Seitenwind + Leuchtturm + vormontierte Kabelstütze)
// =========================================================================
const l4Anchors: NodeData[] = [
  { id: 'a_left', x: -7, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_tower_l', x: -7, y: -4.5, fixed: true, anchorKind: 'tower' },
  { id: 'a_right', x: 7, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_tower_r', x: 7, y: -4.5, fixed: true, anchorKind: 'tower' },
];
const l4Solution = buildBlueprint(l4Anchors, [
  { ax: -7, ay: 0, bx: -5, by: 0, material: 'road' },
  { ax: -5, ay: 0, bx: -3, by: 0, material: 'road' },
  { ax: -3, ay: 0, bx: -1, by: 0, material: 'road' },
  { ax: -1, ay: 0, bx: 1, by: 0, material: 'road' },
  { ax: 1, ay: 0, bx: 3, by: 0, material: 'road' },
  { ax: 3, ay: 0, bx: 5, by: 0, material: 'road' },
  { ax: 5, ay: 0, bx: 7, by: 0, material: 'road' },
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
  { ax: -7, ay: -4.5, bx: -5, by: 0, material: 'cable' },
  { ax: -7, ay: -4.5, bx: -3, by: 0, material: 'cable' },
  { ax: -7, ay: -4.5, bx: -1, by: 0, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 5, by: 0, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 3, by: 0, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 1, by: 0, material: 'cable' },
  { ax: -7, ay: -4.5, bx: -3, by: -1.5, material: 'cable' },
  { ax: 7, ay: -4.5, bx: 3, by: -1.5, material: 'cable' },
]);
const l4Starter = buildBlueprint(l4Anchors, [
  { ax: -7, ay: 0, bx: -5, by: 0, material: 'road', locked: true },
  { ax: -7, ay: -4.5, bx: -5, by: 0, material: 'cable', locked: true },
]);

// =========================================================================
// LEVEL 5: Schwerlast-Prüfung (14m Fabrik + Kran + Frachtschiff + Gefälle)
// =========================================================================
const l5Anchors: NodeData[] = [
  { id: 'a_left', x: -7, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -7, y: 2.2, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 7, y: 0.5, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 7, y: 2.7, fixed: true, anchorKind: 'rock' },
];
const l5Solution = buildBlueprint(
  l5Anchors,
  createDeckTruss({
    startX: -7,
    endX: 7,
    yStart: 0,
    yEnd: 0.5,
    panels: 7,
    height: 2.6,
    chordMaterial: 'steel',
    webMaterial: 'steel',
    sideBraces: [
      { x: -7, y: 2.2, tx: -5, ty: 0.07, material: 'steel' },
      { x: 7, y: 2.7, tx: 5, ty: 0.43, material: 'steel' },
    ],
  })
);
const l5Starter = buildBlueprint(l5Anchors, [
  { ax: -7, ay: 0, bx: -5, by: 0.07, material: 'road', locked: true },
  { ax: -7, ay: 2.2, bx: -5, by: 0.07, material: 'steel', locked: true },
  { ax: 7, ay: 0.5, bx: 5, by: 0.43, material: 'road', locked: true },
  { ax: 7, ay: 2.7, bx: 5, by: 0.43, material: 'steel', locked: true },
]);

// =========================================================================
// LEVEL 6: Inselpfeiler-Pass (16m Burg + Schiffswrack + Sturm + Konvoi)
// =========================================================================
const l6Anchors: NodeData[] = [
  { id: 'a_left', x: -8, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_left_low', x: -8, y: 2.5, fixed: true, anchorKind: 'rock' },
  { id: 'a_mid_l', x: -1, y: 2.0, fixed: true, anchorKind: 'rock' },
  { id: 'a_mid_r', x: 1, y: 2.0, fixed: true, anchorKind: 'rock' },
  { id: 'a_right', x: 8, y: 0, fixed: true, anchorKind: 'road' },
  { id: 'a_right_low', x: 8, y: 2.5, fixed: true, anchorKind: 'rock' },
  { id: 'a_tower_m', x: 0, y: -4.5, fixed: true, anchorKind: 'tower' },
];
const l6StarterSpecs = [
  { ax: -1, ay: 2.0, bx: -2, by: 0, material: 'steel' as MaterialType, locked: true },
  { ax: -1, ay: 2.0, bx: 0, by: 0, material: 'steel' as MaterialType, locked: true },
  { ax: 1, ay: 2.0, bx: 0, by: 0, material: 'steel' as MaterialType, locked: true },
  { ax: 1, ay: 2.0, bx: 2, by: 0, material: 'steel' as MaterialType, locked: true },
];
const l6Starter = buildBlueprint(l6Anchors, l6StarterSpecs);
const l6Solution = buildBlueprint(l6Anchors, [
  ...createDeckTruss({
    startX: -8,
    endX: 8,
    panels: 8,
    height: 2.2,
    chordMaterial: 'steel',
    webMaterial: 'wood',
  }),
  ...l6StarterSpecs,
  { ax: -8, ay: 2.5, bx: -6, by: 0, material: 'steel' },
  { ax: 8, ay: 2.5, bx: 6, by: 0, material: 'steel' },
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
    subtitle: '8 m · Windmühle & Bonusstern · Pkw',
    budget: 5200,
    availableMaterials: ['road', 'wood'],
    waterLevel: 4.5,
    bounds: { minX: -11.5, maxX: 11.5, minY: -5.8, maxY: 6.2 },
    buildBounds: { minX: -6, maxX: 6, minY: -5.0, maxY: 4.0 },
    goalX: 7.2,
    specialBadge: { label: 'Windmühle · Stern', kind: 'stars' },
    skyMood: 'golden',
    mountainSeed: 101,
    waterDecor: 'lilypads',
    landmarks: [
      { kind: 'windmill', side: 'left', offsetX: -4.2, scale: 1.05 },
      { kind: 'flowerArch', side: 'right', offsetX: 0.6, scale: 1.05 },
      { kind: 'balloon', side: 'sky', offsetX: -1.8, offsetY: -0.4, scale: 0.85, color: '#e0533c' },
    ],
    bonusStars: [{ x: 0, y: -0.75, label: 'Mitte' }],
    starterBlueprint: l1Starter,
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
      { x: -13.2, y: 0, scale: 1.05, variant: 0 },
      { x: 9.6, y: 0, scale: 0.92, variant: 2 },
      { x: 11.0, y: 0, scale: 1.12, variant: 0 },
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
    hint: 'Vervollständige die Dreiecke aus Holz bis zum rechten Ufer!',
  },
  {
    id: 'level_2',
    index: 1,
    season: 'spring',
    name: 'Kiesbank',
    subtitle: '10 m Steigung · Segelboot-Passage',
    budget: 8200,
    availableMaterials: ['road', 'wood', 'steel'],
    waterLevel: 4.8,
    bounds: { minX: -12.5, maxX: 12.5, minY: -6.2, maxY: 6.5 },
    buildBounds: { minX: -7, maxX: 7, minY: -5.6, maxY: 4.2 },
    goalX: 8.6,
    elevation: { leftY: 0, rightY: -1.0 },
    specialBadge: { label: 'Steigung · Boot', kind: 'slope' },
    skyMood: 'mist',
    mountainSeed: 207,
    waterDecor: 'buoys',
    clearanceZone: {
      x: 0,
      y: 4.8,
      width: 6.6,
      height: 2.5,
      kind: 'boat',
      label: 'Segelboot-Passage',
    },
    landmarks: [
      { kind: 'cabin', side: 'right', offsetX: 2.8, scale: 1.0 },
      { kind: 'windsock', side: 'left', offsetX: 1.2, scale: 0.85 },
      { kind: 'balloon', side: 'sky', offsetX: 3.2, offsetY: -0.6, scale: 0.72, color: '#0284c7' },
    ],
    bonusStars: [{ x: 1.0, y: -1.35 }],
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
          { x: 5, y: -1.0 },
          { x: 24, y: -1.0 },
          { x: 24, y: 12 },
          { x: 6.8, y: 12 },
          { x: 6.2, y: 5.8 },
          { x: 5, y: 1.4 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -24, y1: 0, x2: -5, y2: 0, driveable: true },
      { x1: 5, y1: -1.0, x2: 24, y2: -1.0, driveable: true },
      { x1: -5, y1: 0, x2: -5, y2: 2.4, driveable: false },
      { x1: 5, y1: -1.0, x2: 5, y2: 1.4, driveable: false },
    ],
    anchors: l2Anchors,
    trees: [
      { x: -11.4, y: 0, scale: 1.05, variant: 1 },
      { x: -9.8, y: 0, scale: 0.85, variant: 0 },
      { x: 12.2, y: -1.0, scale: 1.0, variant: 2 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'suv',
        label: 'Kombi',
        startX: -8.2,
        goalX: 8.6,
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
        goalX: 8.6,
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
    hint: 'Baue eine sanfte Steigung nach oben und halte die Bootspassage frei!',
  },
  {
    id: 'level_3',
    index: 2,
    season: 'spring',
    name: 'Felsspalte',
    subtitle: '12 m · Wasserfall & Ruinen-Pfeiler',
    budget: 10800,
    availableMaterials: ['road', 'wood', 'steel'],
    waterLevel: 5.0,
    bounds: { minX: -13.2, maxX: 13.2, minY: -6.0, maxY: 6.8 },
    buildBounds: { minX: -8.0, maxX: 8.0, minY: -5.4, maxY: 4.5 },
    goalX: 9.2,
    specialBadge: { label: 'Ruine · Wasserfall', kind: 'ruin' },
    skyMood: 'dawn',
    mountainSeed: 313,
    waterDecor: 'rapids',
    landmarks: [
      { kind: 'waterfall', side: 'center', offsetX: 0, offsetY: -1.8, scale: 1.05 },
      { kind: 'watchtower', side: 'center', offsetY: 0.05, scale: 0.9 },
      { kind: 'tent', side: 'right', offsetX: 2.8, scale: 0.95, color: '#f59e0b' },
    ],
    bonusStars: [
      { x: -3.0, y: -0.7 },
      { x: 3.0, y: -0.7 },
    ],
    starterBlueprint: l3Starter,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -26, y: 0 },
          { x: -6, y: 0 },
          { x: -6, y: 2.6 },
          { x: -7.2, y: 7.0 },
          { x: -7.6, y: 12 },
          { x: -26, y: 12 },
        ],
      },
      {
        kind: 'pier',
        points: [
          { x: -0.65, y: 2.2 },
          { x: 0.65, y: 2.2 },
          { x: 1.4, y: 5.8 },
          { x: 1.9, y: 12 },
          { x: -1.9, y: 12 },
          { x: -1.4, y: 5.8 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 6, y: 0 },
          { x: 26, y: 0 },
          { x: 26, y: 12 },
          { x: 7.6, y: 12 },
          { x: 7.2, y: 7.0 },
          { x: 6, y: 2.6 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -26, y1: 0, x2: -6, y2: 0, driveable: true },
      { x1: 6, y1: 0, x2: 26, y2: 0, driveable: true },
      { x1: -0.65, y1: 2.2, x2: 0.65, y2: 2.2, driveable: false },
    ],
    anchors: l3Anchors,
    trees: [
      { x: -12.6, y: 0, scale: 1.0, variant: 2 },
      { x: 10.6, y: 0, scale: 0.9, variant: 1 },
      { x: 12.0, y: 0, scale: 1.08, variant: 0 },
    ],
    vehicles: [
      {
        id: 'v1',
        type: 'car',
        label: 'Pkw',
        startX: -9.2,
        goalX: 9.2,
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
        startX: -12.4,
        goalX: 9.2,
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
    hint: 'Die Stahlstützen am Mittelpfeiler stehen schon – ergänze beide Hälften!',
  },
  {
    id: 'level_4',
    index: 3,
    season: 'spring',
    name: 'Seilgewölbe',
    subtitle: '14 m · Seitenwind & Leuchtturm',
    budget: 16500,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.0,
    bounds: { minX: -14.2, maxX: 14.2, minY: -6.2, maxY: 6.5 },
    buildBounds: { minX: -8.5, maxX: 8.5, minY: -5.6, maxY: 4.4 },
    goalX: 10.0,
    wind: { force: 2.4, gustAmp: 1.4, gustPeriod: 3.8, label: 'Canyon-Böen' },
    specialBadge: { label: 'Seitenwind', kind: 'wind' },
    skyMood: 'storm',
    mountainSeed: 419,
    waterDecor: 'mist',
    landmarks: [
      { kind: 'windsock', side: 'left', offsetX: 0.8, scale: 1.0 },
      { kind: 'lighthouse', side: 'right', offsetX: 2.4, scale: 1.0 },
      { kind: 'balloon', side: 'sky', offsetX: -0.6, offsetY: -0.8, scale: 0.9, color: '#eab308' },
    ],
    starterBlueprint: l4Starter,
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
      { x: -12.6, y: 0, scale: 1.0, variant: 0 },
      { x: 13.0, y: 0, scale: 1.05, variant: 0 },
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
    hint: 'Starke Windböen! Sichere die Fahrbahn mit straffen Zugseilen an beiden Türmen.',
  },
  {
    id: 'level_5',
    index: 4,
    season: 'spring',
    name: 'Schwerlast-Prüfung',
    subtitle: '14 m Gefälle · Fabrik, Kran & Frachter',
    budget: 24500,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.2,
    bounds: { minX: -14.5, maxX: 14.5, minY: -6.2, maxY: 6.8 },
    buildBounds: { minX: -8.5, maxX: 8.5, minY: -5.6, maxY: 4.5 },
    goalX: 10.2,
    elevation: { leftY: 0, rightY: 0.5 },
    specialBadge: { label: 'Frachtschiff · Gefälle', kind: 'ship' },
    skyMood: 'twilight',
    mountainSeed: 523,
    waterDecor: 'buoys',
    clearanceZone: {
      x: 0,
      y: 5.2,
      width: 7.4,
      height: 2.6,
      kind: 'ship',
      label: 'Frachtschiff-Kanal',
    },
    landmarks: [
      { kind: 'factory', side: 'left', offsetX: -5.2, scale: 0.96 },
      { kind: 'crane', side: 'right', offsetX: 1.8, scale: 1.0 },
    ],
    starterBlueprint: l5Starter,
    cliffs: [
      {
        kind: 'left',
        points: [
          { x: -26, y: 0 },
          { x: -7, y: 0 },
          { x: -7, y: 2.8 },
          { x: -8.4, y: 7.2 },
          { x: -9.0, y: 12 },
          { x: -26, y: 12 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: 7, y: 0.5 },
          { x: 26, y: 0.5 },
          { x: 26, y: 12 },
          { x: 9.0, y: 12 },
          { x: 8.4, y: 7.6 },
          { x: 7, y: 3.2 },
        ],
      },
    ],
    terrainSegments: [
      { x1: -26, y1: 0, x2: -7, y2: 0, driveable: true },
      { x1: 7, y1: 0.5, x2: 26, y2: 0.5, driveable: true },
    ],
    anchors: l5Anchors,
    trees: [],
    vehicles: [
      {
        id: 'v1',
        type: 'truck',
        label: 'Lkw',
        startX: -10.5,
        goalX: 10.2,
        mass: 2500,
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
    hint: 'Schwerer Lkw bergab über den Frachtkanal – baue durchgehend aus Stahl!',
  },
  {
    id: 'level_6',
    index: 5,
    season: 'spring',
    name: 'Inselpfeiler-Pass',
    subtitle: '16 m Sturm-Festung · 3 Fahrzeuge',
    budget: 30000,
    availableMaterials: ['road', 'wood', 'steel', 'cable'],
    waterLevel: 5.2,
    bounds: { minX: -15.8, maxX: 15.8, minY: -6.5, maxY: 7.0 },
    buildBounds: { minX: -9.5, maxX: 9.5, minY: -5.8, maxY: 4.6 },
    goalX: 11.4,
    wind: { force: -2.0, gustAmp: 1.5, gustPeriod: 3.2, label: 'Sturmböen' },
    specialBadge: { label: 'Sturm · Festung', kind: 'wind' },
    skyMood: 'golden',
    mountainSeed: 641,
    waterDecor: 'rapids',
    landmarks: [
      { kind: 'waterfall', side: 'center', offsetX: -4.2, offsetY: -2.0, scale: 0.9 },
      { kind: 'castle', side: 'right', offsetX: 3.1, scale: 1.05, color: '#1e40af' },
      { kind: 'sunkenShip', side: 'water', offsetX: -4.2, offsetY: 0.05, scale: 0.95 },
      { kind: 'windsock', side: 'left', offsetX: 1.0, scale: 0.95 },
    ],
    bonusStars: [
      { x: -4.0, y: -0.75 },
      { x: 0.0, y: -0.75 },
      { x: 4.0, y: -0.75 },
    ],
    starterBlueprint: l6Starter,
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
    hint: 'Gegenwind zur Burg! Verbinde Stahl-Obergurt, Mittelpfeiler und Turmseile.',
  },
  ...generateExtraLevels(),
];

// Normalize levelNumber (1..100), explicit vehicle startY/goalY, and deep-freeze for determinism
const FINAL_LEVELS: LevelDef[] = LEVELS.map((lvl, idx) => {
  const goalY = lvl.goalY ?? lvl.elevation?.rightY ?? sampleTerrainY(lvl.terrainSegments, lvl.goalX, 0);
  const vehicles = lvl.vehicles.map((v) => ({
    ...v,
    startY: v.startY ?? sampleTerrainY(lvl.terrainSegments, v.startX, lvl.elevation?.leftY ?? 0),
    goalY: v.goalY ?? goalY,
  }));
  return {
    ...lvl,
    index: idx,
    levelNumber: idx + 1,
    goalY,
    vehicles,
    hydraulicMode: lvl.hydraulicMode ?? 'disabled',
    hydraulicEnabled: lvl.hydraulicEnabled ?? false,
    hydraulicRequired: lvl.hydraulicRequired ?? false,
    hydraulicPlacementAllowed: lvl.hydraulicPlacementAllowed ?? false,
    maxHydraulicCylinders: lvl.maxHydraulicCylinders ?? 0,
  };
});

LEVELS.splice(0, LEVELS.length, ...FINAL_LEVELS);
deepFreeze(LEVELS);
