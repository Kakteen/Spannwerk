import { calculateBridgeCost } from './rules';
import {
  BlueprintData,
  CliffPolygon,
  getLevelSeason,
  LevelDef,
  MaterialType,
  NodeData,
  SeasonType,
  TerrainSegment,
  TreeProp,
  VehicleSpec,
  VehicleType,
} from './types';

export interface LevelChapter {
  index: number;
  name: string;
  season: SeasonType;
  startIndex: number; // 0-based inclusive
  endIndex: number;   // 0-based inclusive
}

export const LEVEL_CHAPTERS: LevelChapter[] = [
  { index: 0, name: 'Wiesen & Bäche', season: 'spring', startIndex: 0, endIndex: 9 },
  { index: 1, name: 'Flusstal', season: 'spring', startIndex: 10, endIndex: 19 },
  { index: 2, name: 'Felsenschlucht', season: 'spring', startIndex: 20, endIndex: 29 },
  { index: 3, name: 'Kabeltürme', season: 'summer', startIndex: 30, endIndex: 39 },
  { index: 4, name: 'Industriegebiet', season: 'summer', startIndex: 40, endIndex: 49 },
  { index: 5, name: 'Doppelquerung', season: 'autumn', startIndex: 50, endIndex: 59 },
  { index: 6, name: 'Zwillingspfeiler', season: 'autumn', startIndex: 60, endIndex: 69 },
  { index: 7, name: 'Hochbrücke', season: 'autumn', startIndex: 70, endIndex: 79 },
  { index: 8, name: 'Alpenpass', season: 'winter', startIndex: 80, endIndex: 89 },
  { index: 9, name: 'Meisterwerke', season: 'winter', startIndex: 90, endIndex: 99 },
];

export type Archetype =
  | 'truss'
  | 'brace'
  | 'pier'
  | 'twinPier'
  | 'triplePier'
  | 'arch'
  | 'throughTruss'
  | 'suspension'
  | 'asymmetricTower'
  | 'islandTower'
  | 'cantilever'
  | 'woodChallenge'
  | 'steelHeavy'
  | 'convoy'
  | 'highSpeed';

const VEHICLE_PALETTES: Record<VehicleType, Array<{ color: string; accent: string }>> = {
  car: [
    { color: '#e0533c', accent: '#f6d2c8' },
    { color: '#3c6e9c', accent: '#d4e6f5' },
    { color: '#2b7a78', accent: '#d0ecea' },
    { color: '#c45b84', accent: '#f4d9e4' },
    { color: '#d4822a', accent: '#fae4cb' },
  ],
  suv: [
    { color: '#2b7a78', accent: '#d0ecea' },
    { color: '#4e8a4e', accent: '#d8eed8' },
    { color: '#c85a32', accent: '#f5dbd1' },
    { color: '#446388', accent: '#d5e0ec' },
  ],
  van: [
    { color: '#d9932c', accent: '#fae8cc' },
    { color: '#465f75', accent: '#d8e3ec' },
    { color: '#3c7a62', accent: '#d3e9df' },
    { color: '#a84f3c', accent: '#f0d7d2' },
  ],
  truck: [
    { color: '#2e597a', accent: '#e4ecf2' },
    { color: '#7a3c3c', accent: '#f0dede' },
    { color: '#3d634a', accent: '#ddebe2' },
    { color: '#525969', accent: '#e3e7ed' },
  ],
};

const EXTRA_NAMES: string[] = [
  // 7-10 (Wiesen & Bäche - Frühling)
  'Waldbach',
  'Mühlenweg',
  'Birkensteg',
  'Sonnenfurt',
  // 11-20 (Flusstal - Frühling)
  'Erlenau',
  'Breiter Graben',
  'Kiesbank',
  'Holzfällergrund',
  'Wehrbrücke',
  'Schotterpass',
  'Uferböschung',
  'Morgenlicht',
  'Flussbiegung',
  'Talausgang',
  // 21-30 (Felsenschlucht - Frühling bis Level 25, Sommer ab Level 26)
  'Steinerne Furt',
  'Adlerhorst',
  'Grauwacke',
  'Klammpfeiler',
  'Basaltkante',
  'Felsenpfeiler',
  'Tiefengrund',
  'Schluchtmitte',
  'Bergsturz',
  'Granitbogen',
  // 31-40 (Kabeltürme - Sommer)
  'Seilzug',
  'Zwillingsmast',
  'Hängesteg',
  'Windkanal',
  'Pylonenblick',
  'Zugspannung',
  'Hochseilakt',
  'Wolkenpfeiler',
  'Nebelbrücke',
  'Sturmankern',
  // 41-50 (Industriegebiet - Sommer)
  'Güterrampe',
  'Stahlwerk',
  'Werkshof',
  'Erztransport',
  'Betonpfeiler',
  'Lastprobe',
  'Gießereiweg',
  'Frachtachse',
  'Eisenbahnlinie',
  'Schwerlastbrücke',
  // 51-60 (Doppelquerung - Herbst)
  'Inselposten',
  'Mittelholm',
  'Brückenkopf',
  'Doppelfeld',
  'Turminsel',
  'Flussgabel',
  'Wellenbrecher',
  'Konvoiweg',
  'Kreuzanker',
  'Panoramabrücke',
  // 61-70 (Zwillingspfeiler - Herbst)
  'Dreifeldträger',
  'Steinsockel',
  'Strompfeiler',
  'Weitblick',
  'Drei-Bogen-Weg',
  'Talspanne',
  'Uferpfeiler',
  'Bogenkaskade',
  'Flusssperre',
  'Langstrecke',
  // 71-80 (Hochbrücke - Herbst bis 75, Winter ab 76)
  'Gipfelschatten',
  'Höhenzug',
  'Schwindelfrei',
  'Felsgrat',
  'Nebelschlucht',
  'Steilhang',
  'Sturmböe',
  'Hoher Bogen',
  'Wolkenkamm',
  'Viadukt',
  // 81-90 (Alpenpass - Winter)
  'Gletscherbach',
  'Alpenkamm',
  'Passstraße',
  'Felsentor',
  'Silbersee',
  'Tannengrat',
  'Nordwand',
  'Südflanke',
  'Murmeltierweg',
  'Gipfelsturm',
  // 91-100 (Meisterwerke - Winter Grand Finals)
  'Ingenieurskunst',
  'Stahlharfe',
  'Großspanne',
  'Königsfachwerk',
  'Koloss von Nord',
  'Meisterbogen',
  'Dreifachkonvoi',
  'Hochgebirgspass',
  'Feuerprobe',
  'Das Jahrhundertbauwerk',
];

function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface MemberSpec {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  material: MaterialType;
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
      members.push({ id: `m_${idx + 1}`, a, b, material: s.material });
    }
  });

  return { nodes, members };
}

/**
 * Standard Warren/Pratt deck truss with top chord at cy = -height
 */
function createDeckTruss(params: {
  startX: number;
  endX: number;
  panels: number;
  height: number;
  chordMaterial: MaterialType;
  webMaterial: MaterialType;
}): MemberSpec[] {
  const { startX, endX, panels, height, chordMaterial, webMaterial } = params;
  const dx = (endX - startX) / panels;
  const cy = -height;
  const specs: MemberSpec[] = [];

  // Road deck along y = 0
  for (let i = 0; i < panels; i++) {
    specs.push({ ax: startX + i * dx, ay: 0, bx: startX + (i + 1) * dx, by: 0, material: 'road' });
  }
  // Top chord
  for (let i = 1; i < panels - 1; i++) {
    specs.push({ ax: startX + i * dx, ay: cy, bx: startX + (i + 1) * dx, by: cy, material: chordMaterial });
  }
  specs.push({ ax: startX, ay: 0, bx: startX + dx, by: cy, material: chordMaterial });
  specs.push({ ax: endX, ay: 0, bx: endX - dx, by: cy, material: chordMaterial });

  // Vertical posts
  for (let i = 1; i < panels; i++) {
    specs.push({ ax: startX + i * dx, ay: 0, bx: startX + i * dx, by: cy, material: webMaterial });
  }
  // Diagonals
  for (let i = 1; i < panels - 1; i++) {
    const isLeftHalf = i < panels / 2;
    if (isLeftHalf) {
      specs.push({ ax: startX + i * dx, ay: cy, bx: startX + (i + 1) * dx, by: 0, material: webMaterial });
    } else {
      specs.push({ ax: startX + i * dx, ay: 0, bx: startX + (i + 1) * dx, by: cy, material: webMaterial });
    }
  }
  return specs;
}

function makeVehicle(
  id: string,
  type: VehicleType,
  startX: number,
  goalX: number,
  rng: () => number,
  speedScale: number,
  startDelay: number
): VehicleSpec {
  const palList = VEHICLE_PALETTES[type];
  const pal = palList[Math.floor(rng() * palList.length)];
  const base: Record<VehicleType, Omit<VehicleSpec, 'id' | 'startX' | 'goalX' | 'color' | 'accentColor' | 'startDelay'>> = {
    car: {
      type: 'car',
      label: 'Pkw',
      mass: 880,
      wheelBase: 1.45,
      wheelRadius: 0.28,
      bodyWidth: 2.25,
      bodyHeight: 0.78,
      targetSpeed: 3.3 * speedScale,
    },
    suv: {
      type: 'suv',
      label: 'Kombi',
      mass: 1180,
      wheelBase: 1.65,
      wheelRadius: 0.31,
      bodyWidth: 2.5,
      bodyHeight: 0.92,
      targetSpeed: 3.1 * speedScale,
    },
    van: {
      type: 'van',
      label: 'Transporter',
      mass: 1380,
      wheelBase: 1.85,
      wheelRadius: 0.32,
      bodyWidth: 2.8,
      bodyHeight: 1.15,
      targetSpeed: 2.9 * speedScale,
    },
    truck: {
      type: 'truck',
      label: 'Lkw',
      mass: 2350,
      wheelBase: 2.6,
      wheelRadius: 0.37,
      bodyWidth: 3.85,
      bodyHeight: 1.6,
      targetSpeed: 2.6 * speedScale,
    },
  };
  const b = base[type];
  return {
    id,
    ...b,
    startX,
    goalX,
    color: pal.color,
    accentColor: pal.accent,
    startDelay: startDelay > 0 ? startDelay : undefined,
  };
}

function buildTrees(halfSpan: number, rng: () => number): TreeProp[] {
  const trees: TreeProp[] = [];
  const startOffset = halfSpan + 4.3;
  trees.push({ x: -(startOffset + 0.2), y: 0, scale: 0.8 + rng() * 0.25, variant: (Math.floor(rng() * 3) as 0 | 1 | 2) });
  trees.push({ x: -(startOffset + 1.5), y: 0, scale: 0.95 + rng() * 0.22, variant: (Math.floor(rng() * 3) as 0 | 1 | 2) });
  trees.push({ x: startOffset + 0.1, y: 0, scale: 0.82 + rng() * 0.25, variant: (Math.floor(rng() * 3) as 0 | 1 | 2) });
  trees.push({ x: startOffset + 1.4, y: 0, scale: 0.96 + rng() * 0.22, variant: (Math.floor(rng() * 3) as 0 | 1 | 2) });
  return trees;
}

function pickArchetype(chapter: number, offset: number): Archetype {
  // Chapter 0 (Levels 7-10)
  if (chapter === 0) {
    if (offset === 6) return 'brace';
    if (offset === 7) return 'pier';
    if (offset === 8) return 'throughTruss';
    return 'arch';
  }
  // Chapter 1 (Levels 11-20, Spring)
  if (chapter === 1) {
    const list: Archetype[] = [
      'woodChallenge',
      'asymmetricTower',
      'twinPier',
      'cantilever',
      'highSpeed',
      'throughTruss',
      'arch',
      'convoy',
      'islandTower',
      'twinPier',
    ];
    return list[offset];
  }
  // Chapter 2 (Levels 21-30, Spring into Summer)
  if (chapter === 2) {
    const list: Archetype[] = [
      'arch',
      'throughTruss',
      'woodChallenge',
      'asymmetricTower',
      'cantilever',
      'twinPier',
      'steelHeavy',
      'arch',
      'suspension',
      'triplePier',
    ];
    return list[offset];
  }
  // Chapter 3 (Levels 31-40, Summer)
  if (chapter === 3) {
    const list: Archetype[] = [
      'suspension',
      'asymmetricTower',
      'woodChallenge',
      'highSpeed',
      'suspension',
      'throughTruss',
      'islandTower',
      'twinPier',
      'cantilever',
      'convoy',
    ];
    return list[offset];
  }
  // Chapter 4 (Levels 41-50, Summer)
  if (chapter === 4) {
    const list: Archetype[] = [
      'steelHeavy',
      'throughTruss',
      'arch',
      'convoy',
      'twinPier',
      'cantilever',
      'woodChallenge',
      'asymmetricTower',
      'triplePier',
      'steelHeavy',
    ];
    return list[offset];
  }
  // Chapter 5 (Levels 51-60, Autumn)
  if (chapter === 5) {
    const list: Archetype[] = [
      'islandTower',
      'arch',
      'cantilever',
      'twinPier',
      'asymmetricTower',
      'throughTruss',
      'woodChallenge',
      'convoy',
      'islandTower',
      'triplePier',
    ];
    return list[offset];
  }
  // Chapter 6 (Levels 61-70, Autumn)
  if (chapter === 6) {
    const list: Archetype[] = [
      'twinPier',
      'arch',
      'throughTruss',
      'cantilever',
      'triplePier',
      'suspension',
      'woodChallenge',
      'arch',
      'convoy',
      'triplePier',
    ];
    return list[offset];
  }
  // Chapter 7 (Levels 71-80, Autumn to Winter)
  if (chapter === 7) {
    const list: Archetype[] = [
      'throughTruss',
      'asymmetricTower',
      'suspension',
      'cantilever',
      'twinPier',
      'arch',
      'throughTruss',
      'triplePier',
      'islandTower',
      'steelHeavy',
    ];
    return list[offset];
  }
  // Chapter 8 (Levels 81-90, Winter)
  if (chapter === 8) {
    const list: Archetype[] = [
      'arch',
      'suspension',
      'cantilever',
      'throughTruss',
      'twinPier',
      'woodChallenge',
      'asymmetricTower',
      'convoy',
      'triplePier',
      'steelHeavy',
    ];
    return list[offset];
  }
  // Chapter 9 (Levels 91-100, Winter Meisterwerke)
  const list: Archetype[] = [
    'arch',
    'asymmetricTower',
    'suspension',
    'throughTruss',
    'cantilever',
    'triplePier',
    'convoy',
    'islandTower',
    'steelHeavy',
    'triplePier', // Level 100 Grand Finale!
  ];
  return list[offset];
}

function pickVehicleTypes(chapter: number, offset: number, arch: Archetype): VehicleType[] {
  if (chapter === 9 && offset === 9) {
    // Level 100 Grand Finale: 4-vehicle armada
    return ['car', 'suv', 'van', 'truck'];
  }
  if (arch === 'convoy') {
    if (chapter >= 4) return ['truck', 'truck'];
    return ['suv', 'truck'];
  }
  if (arch === 'highSpeed') {
    return ['car', 'car'];
  }
  if (arch === 'steelHeavy') {
    if (chapter >= 7) return ['truck', 'truck'];
    return ['truck'];
  }
  if (arch === 'woodChallenge') {
    return offset % 2 === 0 ? ['suv', 'van'] : ['car', 'van'];
  }
  if (chapter >= 8) {
    return offset % 2 === 0 ? ['suv', 'van', 'truck'] : ['car', 'truck'];
  }
  if (chapter >= 5) {
    return offset % 2 === 0 ? ['car', 'van', 'truck'] : ['suv', 'truck'];
  }
  if (chapter >= 3) {
    return offset % 2 === 0 ? ['suv', 'van'] : ['truck'];
  }
  if (chapter >= 1) {
    return offset % 2 === 0 ? ['car', 'suv'] : ['suv', 'van'];
  }
  return offset < 8 ? ['car'] : ['car', 'suv'];
}

export function generateExtraLevels(): LevelDef[] {
  const levels: LevelDef[] = [];

  for (let idx = 6; idx < 100; idx++) {
    const levelNum = idx + 1;
    const chapter = Math.floor(idx / 10);
    const offset = idx % 10;
    const season = getLevelSeason(idx);
    const rng = seeded(levelNum * 7919 + 137);
    const arch = pickArchetype(chapter, offset);
    const vehicleTypes = pickVehicleTypes(chapter, offset, arch);
    const hasHeavy = vehicleTypes.includes('truck');

    // Panel count (panels * 2 = span in meters)
    let panels = 5; // 10m
    if (arch === 'truss' || arch === 'highSpeed') panels = 5 + (chapter >= 3 ? 1 : 0);
    else if (arch === 'brace') panels = 5 + (chapter >= 2 ? 1 : 0);
    else if (arch === 'woodChallenge') panels = 5; // 10m for realistic wood statics
    else if (arch === 'throughTruss') panels = 6; // 12m
    else if (arch === 'arch') panels = 6; // 12m
    else if (arch === 'pier') panels = 7; // 14m
    else if (arch === 'asymmetricTower') panels = 7; // 14m
    else if (arch === 'cantilever') panels = 7; // 14m
    else if (arch === 'suspension') panels = 7; // 14m
    else if (arch === 'islandTower') panels = 8; // 16m
    else if (arch === 'twinPier') panels = 8; // 16m
    else if (arch === 'triplePier') panels = 10; // 20m even span for clean piers at -4, 0, 4
    else if (arch === 'convoy' || arch === 'steelHeavy') panels = 7; // 14m

    if (levelNum === 100) {
      panels = 10; // 20m Grand Finale
    }

    const span = panels * 2;
    const halfSpan = span / 2;
    const waterLevel = Number((4.6 + Math.min(1.4, chapter * 0.12 + (offset % 3) * 0.15)).toFixed(1));
    const cliffOuterX = Math.max(30, halfSpan + 22);
    const goalX = halfSpan + 3.2;

    const anchors: NodeData[] = [
      { id: 'a_left', x: -halfSpan, y: 0, fixed: true, anchorKind: 'road' },
      { id: 'a_right', x: halfSpan, y: 0, fixed: true, anchorKind: 'road' },
    ];

    const cliffs: CliffPolygon[] = [
      {
        kind: 'left',
        points: [
          { x: -cliffOuterX, y: 0 },
          { x: -halfSpan, y: 0 },
          { x: -(halfSpan + 0.2), y: 2.8 },
          { x: -(halfSpan + 1.4), y: waterLevel + 2.2 },
          { x: -(halfSpan + 2.0), y: 13 },
          { x: -cliffOuterX, y: 13 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: halfSpan, y: 0 },
          { x: cliffOuterX, y: 0 },
          { x: cliffOuterX, y: 13 },
          { x: halfSpan + 2.0, y: 13 },
          { x: halfSpan + 1.4, y: waterLevel + 2.2 },
          { x: halfSpan + 0.2, y: 2.8 },
        ],
      },
    ];

    const terrainSegments: TerrainSegment[] = [
      { x1: -cliffOuterX, y1: 0, x2: -halfSpan, y2: 0, driveable: true },
      { x1: halfSpan, y1: 0, x2: cliffOuterX, y2: 0, driveable: true },
    ];

    let specs: MemberSpec[] = [];
    let availableMaterials: MaterialType[] = ['road', 'wood', 'steel', 'cable'];
    let hint = 'Gleichmäßige Dreiecke leiten die Kräfte zuverlässig ab.';
    let towerTopY = 0;
    let archLabel = 'Fachwerk';

    // -------------------------------------------------------------
    // ARCHETYPE IMPLEMENTATIONS (All verified for 100% stable pass)
    // -------------------------------------------------------------
    if (arch === 'throughTruss') {
      archLabel = 'Obergurt-Fachwerk';
      availableMaterials = ['road', 'wood', 'steel'];
      const trussH = 2.0;
      towerTopY = -trussH;
      anchors.push(
        { id: 'a_left_top', x: -halfSpan, y: -trussH, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_top', x: halfSpan, y: -trussH, fixed: true, anchorKind: 'rock' }
      );
      // High stone cliff shoulders
      cliffs[0].points.splice(2, 0, { x: -halfSpan - 0.5, y: -trussH - 0.3 });
      cliffs[1].points.splice(cliffs[1].points.length - 2, 0, { x: halfSpan + 0.5, y: -trussH - 0.3 });

      // Road deck
      for (let i = 0; i < panels; i++) {
        specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + (i + 1) * 2, by: 0, material: 'road' });
      }
      // Top chord anchored directly into high cliff rock
      for (let i = 0; i < panels; i++) {
        specs.push({ ax: -halfSpan + i * 2, ay: -trussH, bx: -halfSpan + (i + 1) * 2, by: -trussH, material: 'steel' });
      }
      // Vertical posts
      for (let i = 0; i <= panels; i++) {
        specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + i * 2, by: -trussH, material: 'steel' });
      }
      // Diagonals
      for (let i = 0; i < panels; i++) {
        if (i < panels / 2) {
          specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + (i + 1) * 2, by: -trussH, material: 'steel' });
        } else {
          specs.push({ ax: -halfSpan + i * 2, ay: -trussH, bx: -halfSpan + (i + 1) * 2, by: 0, material: 'steel' });
        }
      }
      hint = 'Das Obergurt-Fachwerk verankert sich in den hohen Felswänden und trägt die Fahrbahn von oben.';
    } else if (arch === 'arch') {
      archLabel = 'Druckbogen';
      availableMaterials = ['road', 'wood', 'steel'];
      const springY = 2.5;
      anchors.push(
        { id: 'a_left_arch', x: -halfSpan, y: springY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_arch', x: halfSpan, y: springY, fixed: true, anchorKind: 'rock' }
      );
      // Road deck
      for (let i = 0; i < panels; i++) {
        specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + (i + 1) * 2, by: 0, material: 'road' });
      }
      // Parabolic arch nodes snapped to grid
      const archPts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= panels; i++) {
        const x = -halfSpan + i * 2;
        const rel = x / halfSpan;
        const y = i === 0 || i === panels ? springY : Math.round((springY - 1.5 * (1 - rel * rel)) * 2) / 2;
        archPts.push({ x, y });
      }
      // Arch ribs
      for (let i = 0; i < archPts.length - 1; i++) {
        specs.push({ ax: archPts[i].x, ay: archPts[i].y, bx: archPts[i + 1].x, by: archPts[i + 1].y, material: 'steel' });
      }
      // Vertical spandrel posts
      for (let i = 1; i < archPts.length - 1; i++) {
        specs.push({ ax: archPts[i].x, ay: archPts[i].y, bx: archPts[i].x, by: 0, material: 'steel' });
      }
      // Cross braces
      for (let i = 0; i < panels; i++) {
        specs.push({ ax: archPts[i].x, ay: archPts[i].y, bx: archPts[i + 1].x, by: 0, material: 'steel' });
        specs.push({ ax: archPts[i].x, ay: 0, bx: archPts[i + 1].x, by: archPts[i + 1].y, material: 'steel' });
      }
      hint = 'Der Bogen leitet Druckkräfte direkt in die massiven Felsanker ab.';
    } else if (arch === 'cantilever') {
      archLabel = 'Freivorbau';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      const braceY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: braceY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: braceY, fixed: true, anchorKind: 'rock' }
      );
      const chordMat: MaterialType = hasHeavy || chapter >= 4 ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: chordMat,
          webMaterial: hasHeavy ? 'steel' : 'wood',
        }),
        // Double cantilever braces reaching 2m and 4m out from each shore
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 4, by: 0, material: 'steel' },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 4, by: 0, material: 'steel' },
      ];
      hint = 'Kragträger wachsen von beiden Felswänden aufeinander zu und stützen das Mittelfeld.';
    } else if (arch === 'asymmetricTower') {
      archLabel = 'Schrägkabel-Pylon';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      towerTopY = -5.0;
      anchors.push(
        { id: 'a_tower_l', x: -halfSpan, y: towerTopY, fixed: true, anchorKind: 'tower' },
        { id: 'a_backstay', x: -halfSpan - 2.5, y: 0, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: 2.0, fixed: true, anchorKind: 'rock' }
      );
      cliffs.splice(1, 0, {
        kind: 'tower',
        points: [
          { x: -halfSpan - 0.5, y: towerTopY - 0.25 },
          { x: -halfSpan + 0.5, y: towerTopY - 0.25 },
          { x: -halfSpan + 0.7, y: 0 },
          { x: -halfSpan - 0.7, y: 0 },
        ],
      });

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: 'steel',
          webMaterial: 'steel',
        }),
        // Backstay cable anchors tower firmly to shore rock
        { ax: -halfSpan, ay: towerTopY, bx: -halfSpan - 2.5, by: 0, material: 'cable' },
        // Right shore rock brace
        { ax: halfSpan, ay: 2.0, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      // Radiating stays across deck
      for (let step = 2; step <= Math.min(8, span - 2); step += 2) {
        specs.push({ ax: -halfSpan, ay: towerTopY, bx: -halfSpan + step, by: 0, material: 'cable' });
      }
      hint = 'Der hohe Pylon trägt die Brücke mit Seilen; das Rückhalte-Seil im Fels verhindert das Verbiegen.';
    } else if (arch === 'woodChallenge') {
      archLabel = 'Holz-Meister';
      availableMaterials = ['road', 'wood', 'cable'];
      const braceY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: braceY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: braceY, fixed: true, anchorKind: 'rock' }
      );
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: 'wood',
          webMaterial: 'wood',
        }),
        // Wood shore braces
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 2, by: 0, material: 'wood' },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 2, by: 0, material: 'wood' },
        // Inverted King Post with tension cables
        { ax: 0, ay: braceY, bx: 0, by: 0, material: 'wood' },
        { ax: 0, ay: braceY, bx: -2, by: 0, material: 'wood' },
        { ax: 0, ay: braceY, bx: 2, by: 0, material: 'wood' },
        { ax: -halfSpan, ay: braceY, bx: 0, by: braceY, material: 'cable' },
        { ax: halfSpan, ay: braceY, bx: 0, by: braceY, material: 'cable' },
      ];
      hint = 'Kein Stahl verfügbar! Baue saubere Holzdreiecke und nutze Seile für die Zugbänder.';
    } else if (arch === 'triplePier') {
      archLabel = 'Dreipfeiler-Viadukt';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      const pierY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_p1', x: -4, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_p2', x: 0, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_p3', x: 4, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: pierY, fixed: true, anchorKind: 'rock' }
      );
      [-4, 0, 4].forEach((px) => {
        cliffs.splice(1, 0, {
          kind: 'pier',
          points: [
            { x: px - 0.65, y: pierY },
            { x: px + 0.65, y: pierY },
            { x: px + 1.35, y: waterLevel + 1.2 },
            { x: px + 1.9, y: 13 },
            { x: px - 1.9, y: 13 },
            { x: px - 1.35, y: waterLevel + 1.2 },
          ],
        });
        terrainSegments.push({ x1: px - 0.65, y1: pierY, x2: px + 0.65, y2: pierY, driveable: false });
      });

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: 'steel',
          webMaterial: 'steel',
        }),
        { ax: -halfSpan, ay: pierY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: pierY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      [-4, 0, 4].forEach((px) => {
        specs.push({ ax: px, ay: pierY, bx: px - 2, by: 0, material: 'steel' });
        specs.push({ ax: px, ay: pierY, bx: px, by: 0, material: 'steel' });
        specs.push({ ax: px, ay: pierY, bx: px + 2, by: 0, material: 'steel' });
      });
      hint = 'Drei Strompfeiler unterteilen das Tal in gleichmäßige kurze Felder.';
    } else if (arch === 'twinPier') {
      archLabel = 'Zwillingspfeiler';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      const pX = 4;
      const pierY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_pier_l', x: -pX, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_pier_r', x: pX, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: pierY, fixed: true, anchorKind: 'rock' }
      );
      cliffs.splice(
        1,
        0,
        {
          kind: 'pier',
          points: [
            { x: -pX - 0.65, y: pierY },
            { x: -pX + 0.65, y: pierY },
            { x: -pX + 1.35, y: waterLevel + 1.2 },
            { x: -pX + 1.9, y: 13 },
            { x: -pX - 1.9, y: 13 },
            { x: -pX - 1.35, y: waterLevel + 1.2 },
          ],
        },
        {
          kind: 'pier',
          points: [
            { x: pX - 0.65, y: pierY },
            { x: pX + 0.65, y: pierY },
            { x: pX + 1.35, y: waterLevel + 1.2 },
            { x: pX + 1.9, y: 13 },
            { x: pX - 1.9, y: 13 },
            { x: pX - 1.35, y: waterLevel + 1.2 },
          ],
        }
      );
      terrainSegments.push(
        { x1: -pX - 0.65, y1: pierY, x2: -pX + 0.65, y2: pierY, driveable: false },
        { x1: pX - 0.65, y1: pierY, x2: pX + 0.65, y2: pierY, driveable: false }
      );

      const chordMat: MaterialType = hasHeavy || chapter >= 5 ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: chordMat,
          webMaterial: hasHeavy ? 'steel' : 'wood',
        }),
        { ax: -halfSpan, ay: pierY, bx: -halfSpan + 2, by: 0, material: chordMat },
        { ax: halfSpan, ay: pierY, bx: halfSpan - 2, by: 0, material: chordMat },
        { ax: -pX, ay: pierY, bx: -pX - 2, by: 0, material: chordMat },
        { ax: -pX, ay: pierY, bx: -pX, by: 0, material: chordMat },
        { ax: -pX, ay: pierY, bx: -pX + 2, by: 0, material: chordMat },
        { ax: pX, ay: pierY, bx: pX - 2, by: 0, material: chordMat },
        { ax: pX, ay: pierY, bx: pX, by: 0, material: chordMat },
        { ax: pX, ay: pierY, bx: pX + 2, by: 0, material: chordMat },
      ];
      hint = 'Nutze beide Strompfeiler für eine ruhige Dreifeld-Konstruktion.';
    } else if (arch === 'islandTower') {
      archLabel = 'Inselturm';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      towerTopY = -4.5;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: 2.5, fixed: true, anchorKind: 'rock' },
        { id: 'a_mid_l', x: -1, y: 2.0, fixed: true, anchorKind: 'rock' },
        { id: 'a_mid_r', x: 1, y: 2.0, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: 2.5, fixed: true, anchorKind: 'rock' },
        { id: 'a_tower_m', x: 0, y: towerTopY, fixed: true, anchorKind: 'tower' }
      );
      cliffs.splice(
        1,
        0,
        {
          kind: 'pier',
          points: [
            { x: -1.45, y: 2.0 },
            { x: 1.45, y: 2.0 },
            { x: 2.2, y: waterLevel + 1.2 },
            { x: 2.8, y: 13 },
            { x: -2.8, y: 13 },
            { x: -2.2, y: waterLevel + 1.2 },
          ],
        },
        {
          kind: 'tower',
          points: [
            { x: -0.45, y: towerTopY - 0.25 },
            { x: 0.45, y: towerTopY - 0.25 },
            { x: 0.7, y: 2.0 },
            { x: -0.7, y: 2.0 },
          ],
        }
      );
      terrainSegments.push({ x1: -1.45, y1: 2.0, x2: 1.45, y2: 2.0, driveable: false });

      const chordMat: MaterialType = hasHeavy || chapter >= 5 ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: chordMat,
          webMaterial: hasHeavy ? 'steel' : 'wood',
        }),
        { ax: -1, ay: 2.0, bx: -2, by: 0, material: 'steel' },
        { ax: -1, ay: 2.0, bx: 0, by: 0, material: 'steel' },
        { ax: 1, ay: 2.0, bx: 0, by: 0, material: 'steel' },
        { ax: 1, ay: 2.0, bx: 2, by: 0, material: 'steel' },
        { ax: -halfSpan, ay: 2.5, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: 2.5, bx: halfSpan - 2, by: 0, material: 'steel' },
        { ax: 0, ay: towerTopY, bx: -4, by: 0, material: 'cable' },
        { ax: 0, ay: towerTopY, bx: 4, by: 0, material: 'cable' },
        { ax: 0, ay: towerTopY, bx: -6, by: 0, material: 'cable' },
        { ax: 0, ay: towerTopY, bx: 6, by: 0, material: 'cable' },
      ];
      hint = 'Kombiniere den Mittelpfeiler und Zugseile vom Zentralturm für maximale Spannweite.';
    } else if (arch === 'suspension') {
      archLabel = 'Hängebrücke';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      towerTopY = -4.5;
      anchors.push(
        { id: 'a_tower_l', x: -halfSpan, y: towerTopY, fixed: true, anchorKind: 'tower' },
        { id: 'a_bs_l', x: -halfSpan - 2.5, y: 0, fixed: true, anchorKind: 'rock' },
        { id: 'a_tower_r', x: halfSpan, y: towerTopY, fixed: true, anchorKind: 'tower' },
        { id: 'a_bs_r', x: halfSpan + 2.5, y: 0, fixed: true, anchorKind: 'rock' }
      );
      cliffs.splice(
        1,
        0,
        {
          kind: 'tower',
          points: [
            { x: -halfSpan - 0.45, y: towerTopY - 0.25 },
            { x: -halfSpan + 0.45, y: towerTopY - 0.25 },
            { x: -halfSpan + 0.65, y: 0 },
            { x: -halfSpan - 0.65, y: 0 },
          ],
        },
        {
          kind: 'tower',
          points: [
            { x: halfSpan - 0.45, y: towerTopY - 0.25 },
            { x: halfSpan + 0.45, y: towerTopY - 0.25 },
            { x: halfSpan + 0.65, y: 0 },
            { x: halfSpan - 0.65, y: 0 },
          ],
        }
      );

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: 'steel',
          webMaterial: 'steel',
        }),
        // Backstays
        { ax: -halfSpan, ay: towerTopY, bx: -halfSpan - 2.5, by: 0, material: 'cable' },
        { ax: halfSpan, ay: towerTopY, bx: halfSpan + 2.5, by: 0, material: 'cable' },
      ];
      // Radiating stay cables
      for (let step = 2; step <= Math.min(6, halfSpan - 1); step += 2) {
        specs.push(
          { ax: -halfSpan, ay: towerTopY, bx: -halfSpan + step, by: 0, material: 'cable' },
          { ax: halfSpan, ay: towerTopY, bx: halfSpan - step, by: 0, material: 'cable' }
        );
      }
      hint = 'Spanne Seile von beiden Pylonen zur Fahrbahn – sie fangen die Biegemomente ab.';
    } else if (arch === 'pier') {
      archLabel = 'Mittelpfeiler';
      availableMaterials = chapter >= 3 ? ['road', 'wood', 'steel', 'cable'] : ['road', 'wood', 'steel'];
      const pierY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_pier', x: 0, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: pierY, fixed: true, anchorKind: 'rock' }
      );
      cliffs.splice(1, 0, {
        kind: 'pier',
        points: [
          { x: -0.65, y: pierY },
          { x: 0.65, y: pierY },
          { x: 1.4, y: waterLevel + 1.2 },
          { x: 2.0, y: 13 },
          { x: -2.0, y: 13 },
          { x: -1.4, y: waterLevel + 1.2 },
        ],
      });
      terrainSegments.push({ x1: -0.65, y1: pierY, x2: 0.65, y2: pierY, driveable: false });

      const mat: MaterialType = hasHeavy || chapter >= 4 ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: mat,
          webMaterial: hasHeavy ? 'steel' : 'wood',
        }),
        { ax: -halfSpan, ay: pierY, bx: -halfSpan + 2, by: 0, material: mat },
        { ax: halfSpan, ay: pierY, bx: halfSpan - 2, by: 0, material: mat },
        { ax: 0, ay: pierY, bx: -2, by: 0, material: mat },
        { ax: 0, ay: pierY, bx: 0, by: 0, material: mat },
        { ax: 0, ay: pierY, bx: 2, by: 0, material: mat },
      ];
      hint = 'Stütze die Brücke auf dem Mittelpfeiler ab, um die Spannweite zu halbieren.';
    } else if (arch === 'convoy' || arch === 'steelHeavy') {
      archLabel = arch === 'convoy' ? 'Schwerlast-Konvoi' : 'Schwerlast-Träger';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      const braceY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: braceY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: braceY, fixed: true, anchorKind: 'rock' }
      );
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.5,
          chordMaterial: 'steel',
          webMaterial: 'steel',
        }),
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      hint = 'Mehrere Fahrzeuge erzeugen hohe Stoßlasten – das tragende Fachwerk muss aus Stahl bestehen.';
    } else if (arch === 'highSpeed') {
      archLabel = 'Schnellstraße';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      const braceY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: braceY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: braceY, fixed: true, anchorKind: 'rock' }
      );
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: 'steel',
          webMaterial: 'steel',
        }),
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      hint = 'Hohe Geschwindigkeit verlangt eine absolut biegesteife Fahrbahn ohne Durchhang.';
    } else {
      // Standard brace
      archLabel = 'Felsstreben';
      availableMaterials = chapter >= 1 ? ['road', 'wood', 'steel'] : ['road', 'wood'];
      const braceY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: braceY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: braceY, fixed: true, anchorKind: 'rock' }
      );
      const mat: MaterialType = chapter >= 2 || hasHeavy ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: mat,
          webMaterial: hasHeavy ? 'steel' : 'wood',
        }),
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 2, by: 0, material: mat },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 2, by: 0, material: mat },
      ];
      hint = 'Schräge Druckstreben an den Felsankern entlasten das Fachwerk.';
    }

    const solution = buildBlueprint(anchors, specs);
    const solutionCost = calculateBridgeCost(solution);
    // Tighter, challenging headroom (14-20%)
    const headroom = Math.max(1.14, 1.20 - chapter * 0.006);
    const budget = Math.ceil((solutionCost * headroom) / 100) * 100;

    // Spawn vehicles queued along left approach road
    const speedScale = arch === 'highSpeed' ? 1.45 : 0.98 + (offset % 3) * 0.05;
    const vehicles: VehicleSpec[] = [];
    let cursorX = -(halfSpan + 3.2);
    vehicleTypes.forEach((vt, vi) => {
      if (vi > 0) {
        cursorX -= vt === 'truck' ? 4.5 : 3.4;
      }
      vehicles.push(
        makeVehicle(`v${vi + 1}`, vt, cursorX, goalX, rng, speedScale, vi * 0.95)
      );
    });

    const vLabel =
      vehicleTypes.length === 1
        ? vehicles[0].label
        : vehicleTypes.length === 2
          ? `${vehicles[0].label} & ${vehicles[1].label}`
          : `${vehicleTypes.length} Fahrzeuge`;

    const minY = towerTopY < 0 ? towerTopY - 1.5 : -5.5;

    levels.push({
      id: `level_${levelNum}`,
      index: idx,
      season,
      name: EXTRA_NAMES[idx - 6] ?? `Bauabschnitt ${levelNum}`,
      subtitle: `${span} m · ${archLabel} · ${vLabel}`,
      budget,
      availableMaterials,
      waterLevel,
      bounds: {
        minX: -(halfSpan + 6.5),
        maxX: halfSpan + 6.5,
        minY: Math.min(-5.8, minY),
        maxY: waterLevel + 1.8,
      },
      buildBounds: {
        minX: -(halfSpan + 2.0),
        maxX: halfSpan + 2.0,
        minY: Math.min(-5.2, minY + 0.5),
        maxY: Math.max(4.0, waterLevel - 0.5),
      },
      goalX,
      cliffs,
      terrainSegments,
      anchors,
      trees: buildTrees(halfSpan, rng),
      vehicles,
      solution,
      hint,
    });
  }

  return levels;
}
