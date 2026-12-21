import { calculateBridgeCost } from './rules';
import {
  BlueprintData,
  CliffPolygon,
  LevelDef,
  MaterialType,
  NodeData,
  TerrainSegment,
  TreeProp,
  VehicleSpec,
  VehicleType,
} from './types';

export interface LevelChapter {
  index: number;
  name: string;
  startIndex: number; // 0-based inclusive
  endIndex: number;   // 0-based inclusive
}

export const LEVEL_CHAPTERS: LevelChapter[] = [
  { index: 0, name: 'Wiesen & Bäche', startIndex: 0, endIndex: 9 },
  { index: 1, name: 'Flusstal', startIndex: 10, endIndex: 19 },
  { index: 2, name: 'Felsenschlucht', startIndex: 20, endIndex: 29 },
  { index: 3, name: 'Kabeltürme', startIndex: 30, endIndex: 39 },
  { index: 4, name: 'Industriegebiet', startIndex: 40, endIndex: 49 },
  { index: 5, name: 'Doppelquerung', startIndex: 50, endIndex: 59 },
  { index: 6, name: 'Zwillingspfeiler', startIndex: 60, endIndex: 69 },
  { index: 7, name: 'Hochbrücke', startIndex: 70, endIndex: 79 },
  { index: 8, name: 'Alpenpass', startIndex: 80, endIndex: 89 },
  { index: 9, name: 'Meisterwerke', startIndex: 90, endIndex: 99 },
];

type Archetype =
  | 'truss'
  | 'brace'
  | 'pier'
  | 'suspension'
  | 'steelHeavy'
  | 'islandTower'
  | 'twinPier';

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

// Evocative German level names for levels 7..100 (94 names)
const EXTRA_NAMES: string[] = [
  // 7-10 (Wiesen & Bäche)
  'Waldbach',
  'Mühlenweg',
  'Birkensteg',
  'Sonnenfurt',
  // 11-20 (Flusstal)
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
  // 21-30 (Felsenschlucht)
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
  // 31-40 (Kabeltürme)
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
  // 41-50 (Industriegebiet)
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
  // 51-60 (Doppelquerung)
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
  // 61-70 (Zwillingspfeiler)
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
  // 71-80 (Hochbrücke)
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
  // 81-90 (Alpenpass)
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
  // 91-100 (Meisterwerke)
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

  for (let i = 0; i < panels; i++) {
    specs.push({ ax: startX + i * dx, ay: 0, bx: startX + (i + 1) * dx, by: 0, material: 'road' });
  }
  for (let i = 1; i < panels - 1; i++) {
    specs.push({ ax: startX + i * dx, ay: cy, bx: startX + (i + 1) * dx, by: cy, material: chordMaterial });
  }
  specs.push({ ax: startX, ay: 0, bx: startX + dx, by: cy, material: chordMaterial });
  specs.push({ ax: endX, ay: 0, bx: endX - dx, by: cy, material: chordMaterial });

  for (let i = 1; i < panels; i++) {
    specs.push({ ax: startX + i * dx, ay: 0, bx: startX + i * dx, by: cy, material: webMaterial });
  }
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
  switch (chapter) {
    case 0:
      return offset % 2 === 0 ? 'truss' : 'brace';
    case 1:
      return (['brace', 'truss', 'brace', 'steelHeavy'] as Archetype[])[offset % 4];
    case 2:
      return offset % 3 === 1 ? 'brace' : 'pier';
    case 3:
      return 'suspension';
    case 4:
      return offset % 3 === 2 ? 'pier' : 'steelHeavy';
    case 5:
      return offset % 2 === 0 ? 'islandTower' : 'suspension';
    case 6:
      return 'twinPier';
    case 7:
      return (['steelHeavy', 'pier', 'islandTower', 'twinPier'] as Archetype[])[offset % 4];
    case 8:
      return (['suspension', 'islandTower', 'steelHeavy'] as Archetype[])[offset % 3];
    default:
      return (['islandTower', 'twinPier', 'steelHeavy', 'suspension'] as Archetype[])[offset % 4];
  }
}

function pickVehicleTypes(chapter: number, offset: number, arch: Archetype): VehicleType[] {
  if (chapter === 0) return offset < 2 ? ['car'] : ['car', 'suv'];
  if (chapter === 1) return offset % 2 === 0 ? ['suv', 'van'] : ['car', 'van'];
  if (chapter === 2) return offset % 3 === 0 ? ['car', 'suv'] : ['suv', 'van'];
  if (chapter === 3) return offset % 2 === 0 ? ['suv', 'van'] : ['car', 'suv'];
  if (chapter === 4) return arch === 'pier' ? ['truck', 'car'] : ['truck'];
  if (chapter === 5) return offset % 2 === 0 ? ['car', 'van', 'truck'] : ['suv', 'van'];
  if (chapter === 6) return offset % 2 === 0 ? ['car', 'suv', 'van'] : ['van', 'truck'];
  if (chapter === 7) return offset % 2 === 0 ? ['truck', 'van'] : ['suv', 'truck'];
  if (chapter === 8) return offset % 2 === 0 ? ['car', 'van', 'truck'] : ['suv', 'van', 'suv'];
  // Chapter 9: Meisterwerke
  if (offset === 9) return ['car', 'suv', 'van', 'truck']; // Level 100 Grand Finale!
  return offset % 2 === 0 ? ['car', 'van', 'truck'] : ['suv', 'van', 'truck'];
}

export function generateExtraLevels(): LevelDef[] {
  const levels: LevelDef[] = [];

  for (let idx = 6; idx < 100; idx++) {
    const levelNum = idx + 1;
    const chapter = Math.floor(idx / 10);
    const offset = idx % 10;
    const rng = seeded(levelNum * 7919 + 137);
    const arch = pickArchetype(chapter, offset);
    const vehicleTypes = pickVehicleTypes(chapter, offset, arch);
    const hasHeavy = vehicleTypes.includes('truck');

    // Determine panel count (each panel is strictly 2m so road segments stay <= 2.6m!)
    let panels = 5;
    if (arch === 'truss') panels = 4 + (offset % 2); // 8-10m
    else if (arch === 'brace') panels = 5 + (chapter >= 2 ? 1 : 0); // 10-12m
    else if (arch === 'pier') panels = 7 + (chapter >= 4 && offset % 2 === 0 ? 1 : 0); // 14-16m
    else if (arch === 'suspension') panels = 7 + (chapter >= 8 ? 1 : 0); // 14-16m
    else if (arch === 'steelHeavy') panels = 6 + (chapter >= 7 ? 1 : 0); // 12-14m
    else if (arch === 'islandTower') panels = 8 + (chapter >= 9 && offset >= 6 ? 2 : 0); // 16-20m
    else if (arch === 'twinPier') panels = 9 + (chapter >= 9 && offset >= 5 ? 1 : 0); // 18-20m

    const span = panels * 2;
    const halfSpan = span / 2;
    const waterLevel = Number((4.6 + Math.min(1.3, chapter * 0.12 + (offset % 3) * 0.15)).toFixed(1));
    const cliffOuterX = Math.max(28, halfSpan + 20);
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
          { x: -(halfSpan + 0.15), y: 2.8 },
          { x: -(halfSpan + 1.3), y: waterLevel + 2.2 },
          { x: -(halfSpan + 1.9), y: 13 },
          { x: -cliffOuterX, y: 13 },
        ],
      },
      {
        kind: 'right',
        points: [
          { x: halfSpan, y: 0 },
          { x: cliffOuterX, y: 0 },
          { x: cliffOuterX, y: 13 },
          { x: halfSpan + 1.9, y: 13 },
          { x: halfSpan + 1.3, y: waterLevel + 2.2 },
          { x: halfSpan + 0.15, y: 2.8 },
        ],
      },
    ];

    const terrainSegments: TerrainSegment[] = [
      { x1: -cliffOuterX, y1: 0, x2: -halfSpan, y2: 0, driveable: true },
      { x1: halfSpan, y1: 0, x2: cliffOuterX, y2: 0, driveable: true },
    ];

    let specs: MemberSpec[] = [];
    let trussHeight = hasHeavy ? 2.5 : 2.0;
    let availableMaterials: MaterialType[] = ['road', 'wood'];
    let hint = 'Dreiecke aus Holz stabilisieren die Fahrbahn zuverlässig.';
    let towerTopY = 0;

    if (arch === 'truss') {
      availableMaterials = chapter >= 1 ? ['road', 'wood', 'steel'] : ['road', 'wood'];
      const useSteelChord = hasHeavy || (chapter >= 1 && vehicleTypes.length >= 2);
      specs = createDeckTruss({
        startX: -halfSpan,
        endX: halfSpan,
        panels,
        height: useSteelChord ? 2.5 : 2.0,
        chordMaterial: useSteelChord ? 'steel' : 'wood',
        webMaterial: 'wood',
      });
      hint = useSteelChord
        ? 'Ein Obergurt aus Stahl trägt auch mehrere Fahrzeuge sicher über das Tal.'
        : 'Halte die Fahrbahn mit gleichmäßigen Dreiecken steif.';
    } else if (arch === 'brace') {
      availableMaterials = chapter >= 1 ? ['road', 'wood', 'steel'] : ['road', 'wood'];
      const braceY = 2.0;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: braceY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: braceY, fixed: true, anchorKind: 'rock' }
      );
      const braceMat: MaterialType = chapter >= 2 || hasHeavy ? 'steel' : 'wood';
      const webMat: MaterialType = hasHeavy || (chapter >= 2 && panels >= 6) ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: hasHeavy || panels >= 6 ? 2.5 : 2.0,
          chordMaterial: braceMat,
          webMaterial: webMat,
        }),
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 2, by: 0, material: braceMat },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 2, by: 0, material: braceMat },
      ];
      hint = 'Schräge Druckstreben an den Felsankern entlasten das Fachwerk.';
    } else if (arch === 'pier') {
      availableMaterials = chapter >= 3 ? ['road', 'wood', 'steel', 'cable'] : ['road', 'wood', 'steel'];
      const pierY = 2.0;
      const pierX = panels % 2 === 0 ? 0 : 0; // Center pier directly at x=0
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_pier', x: pierX, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: pierY, fixed: true, anchorKind: 'rock' }
      );
      cliffs.splice(1, 0, {
        kind: 'pier',
        points: [
          { x: pierX - 0.65, y: pierY },
          { x: pierX + 0.65, y: pierY },
          { x: pierX + 1.4, y: waterLevel + 1.2 },
          { x: pierX + 2.0, y: 13 },
          { x: pierX - 2.0, y: 13 },
          { x: pierX - 1.4, y: waterLevel + 1.2 },
        ],
      });
      terrainSegments.push({ x1: pierX - 0.65, y1: pierY, x2: pierX + 0.65, y2: pierY, driveable: false });

      const mat: MaterialType = hasHeavy || chapter >= 4 ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: trussHeight,
          chordMaterial: mat,
          webMaterial: hasHeavy ? 'steel' : 'wood',
        }),
        { ax: -halfSpan, ay: pierY, bx: -halfSpan + 2, by: 0, material: mat },
        { ax: halfSpan, ay: pierY, bx: halfSpan - 2, by: 0, material: mat },
      ];
      if (panels % 2 === 0) {
        specs.push(
          { ax: pierX, ay: pierY, bx: pierX - 2, by: 0, material: mat },
          { ax: pierX, ay: pierY, bx: pierX, by: 0, material: mat },
          { ax: pierX, ay: pierY, bx: pierX + 2, by: 0, material: mat }
        );
      } else {
        specs.push(
          { ax: pierX, ay: pierY, bx: pierX - 1, by: 0, material: mat },
          { ax: pierX, ay: pierY, bx: pierX + 1, by: 0, material: mat }
        );
      }
      hint = 'Stütze die Brücke auf dem Mittelpfeiler ab, um die Spannweite zu halbieren.';
    } else if (arch === 'suspension') {
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      towerTopY = -4.5;
      trussHeight = 2.0;
      anchors.push(
        { id: 'a_tower_l', x: -halfSpan, y: towerTopY, fixed: true, anchorKind: 'tower' },
        { id: 'a_tower_r', x: halfSpan, y: towerTopY, fixed: true, anchorKind: 'tower' }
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

      // Stiffened deck truss + radiating suspension stays from both towers
      const chordMat: MaterialType = hasHeavy || chapter >= 7 ? 'steel' : 'wood';
      specs = createDeckTruss({
        startX: -halfSpan,
        endX: halfSpan,
        panels,
        height: 1.5,
        chordMaterial: chordMat,
        webMaterial: hasHeavy ? 'steel' : 'wood',
      });
      // Stay cables reaching up to 6.5m inward from each tower
      for (let step = 2; step <= Math.min(6, halfSpan - 1); step += 2) {
        specs.push(
          { ax: -halfSpan, ay: towerTopY, bx: -halfSpan + step, by: 0, material: 'cable' },
          { ax: halfSpan, ay: towerTopY, bx: halfSpan - step, by: 0, material: 'cable' }
        );
      }
      hint = 'Spanne Seile von den Türmen zur Fahrbahn – sie tragen hohe Zuglasten.';
    } else if (arch === 'steelHeavy') {
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      const braceY = 2.0;
      trussHeight = 2.5;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: braceY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: braceY, fixed: true, anchorKind: 'rock' }
      );
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: trussHeight,
          chordMaterial: 'steel',
          webMaterial: 'steel',
        }),
        { ax: -halfSpan, ay: braceY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: braceY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      hint = 'Für schwere Lkw sollte das Hauptfachwerk aus Stahl bestehen.';
    } else if (arch === 'islandTower') {
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      towerTopY = -4.5;
      trussHeight = 2.0;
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

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: trussHeight,
          chordMaterial: 'steel',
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
      hint = 'Kombiniere Stahl-Obergurt, Mittelpfeiler und Zugseile vom Zentralturm.';
    } else {
      // twinPier: 2 stone piers splitting a wide 18-20m canyon into 3 balanced spans
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      trussHeight = 2.0;
      const pX = 3;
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

      const chordMat: MaterialType = hasHeavy || chapter >= 8 ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: trussHeight,
          chordMaterial: chordMat,
          webMaterial: hasHeavy ? 'steel' : 'wood',
        }),
        { ax: -halfSpan, ay: pierY, bx: -halfSpan + 2, by: 0, material: chordMat },
        { ax: halfSpan, ay: pierY, bx: halfSpan - 2, by: 0, material: chordMat },
      ];
      if (panels % 2 === 0) {
        // Deck nodes at even coords (-4, -2, 0, 2, 4...)
        specs.push(
          { ax: -pX, ay: pierY, bx: -4, by: 0, material: chordMat },
          { ax: -pX, ay: pierY, bx: -2, by: 0, material: chordMat },
          { ax: pX, ay: pierY, bx: 2, by: 0, material: chordMat },
          { ax: pX, ay: pierY, bx: 4, by: 0, material: chordMat }
        );
      } else {
        // Deck nodes at odd coords (-3, -1, 1, 3...)
        specs.push(
          { ax: -pX, ay: pierY, bx: -5, by: 0, material: chordMat },
          { ax: -pX, ay: pierY, bx: -3, by: 0, material: chordMat },
          { ax: -pX, ay: pierY, bx: -1, by: 0, material: chordMat },
          { ax: pX, ay: pierY, bx: 1, by: 0, material: chordMat },
          { ax: pX, ay: pierY, bx: 3, by: 0, material: chordMat },
          { ax: pX, ay: pierY, bx: 5, by: 0, material: chordMat }
        );
      }
      hint = 'Nutze beide Strompfeiler für eine ruhige Dreifeld-Konstruktion.';
    }

    const solution = buildBlueprint(anchors, specs);
    const solutionCost = calculateBridgeCost(solution);
    // Tighter headroom in late chapters (still comfortable 14-24%)
    const headroom = Math.max(1.14, 1.24 - chapter * 0.01);
    const budget = Math.ceil((solutionCost * headroom) / 100) * 100;

    // Spawn vehicles neatly queued along left approach road
    const speedScale = 0.96 + (offset % 3) * 0.06;
    const vehicles: VehicleSpec[] = [];
    let cursorX = -(halfSpan + 3.2);
    vehicleTypes.forEach((vt, vi) => {
      if (vi > 0) {
        cursorX -= vt === 'truck' ? 4.4 : 3.4;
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

    const minY = towerTopY < 0 ? towerTopY - 1.5 : -(trussHeight + 3.2);

    levels.push({
      id: `level_${levelNum}`,
      index: idx,
      name: EXTRA_NAMES[idx - 6] ?? `Bauabschnitt ${levelNum}`,
      subtitle: `${span} m Schlucht · ${vLabel}`,
      budget,
      availableMaterials,
      waterLevel,
      bounds: {
        minX: -(halfSpan + 6.5),
        maxX: halfSpan + 6.5,
        minY: Math.min(-5.6, minY),
        maxY: waterLevel + 1.8,
      },
      buildBounds: {
        minX: -(halfSpan + 2.0),
        maxX: halfSpan + 2.0,
        minY: Math.min(-5.0, minY + 0.5),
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
