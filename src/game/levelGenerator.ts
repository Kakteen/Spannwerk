import {
  computeLevelDifficultyMetrics,
  expandBoundsForLevel,
  generateCreativeBonusStars,
} from './difficulty';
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
  ClearanceZone,
  CliffPolygon,
  DynamicWaterConfig,
  getLevelSeason,
  HydraulicActuatorDef,
  HydraulicMode,
  LandmarkKind,
  LevelDef,
  LevelElevation,
  LevelLandmark,
  MaterialType,
  NodeData,
  SeasonType,
  SkyMood,
  SpecialBadge,
  TerrainSegment,
  TreeProp,
  VehicleSpec,
  VehicleType,
  WaterDecorType,
  WindConfig,
} from './types';

const SEASON_LANDMARKS: Record<SeasonType, LandmarkKind[]> = {
  spring: ['windmill', 'flowerArch', 'cabin', 'tent', 'watchtower', 'ruin', 'balloon', 'waterfall', 'silo', 'signalTower', 'dam'],
  summer: ['lighthouse', 'factory', 'crane', 'rockArch', 'dam', 'castle', 'radar', 'balloon', 'sunkenShip', 'waterfall', 'tent'],
  autumn: ['pumpkinPatch', 'scarecrow', 'windmill', 'ruin', 'castle', 'watchtower', 'cabin', 'waterfall', 'sunkenShip', 'signalTower', 'observatory'],
  winter: ['snowman', 'skiLift', 'observatory', 'iceberg', 'cabin', 'lighthouse', 'radar', 'signalTower', 'castle', 'waterfall', 'ruin'],
  desert: ['pyramid', 'cactus', 'oasis', 'mesa', 'solarTower', 'rockArch', 'ruin', 'watchtower', 'tent', 'balloon', 'dam'],
  jungle: ['temple', 'totem', 'stiltHut', 'palmGrove', 'vineArch', 'waterfall', 'ruin', 'watchtower', 'sunkenShip', 'dam', 'balloon'],
};

const SKY_MOODS: SkyMood[] = ['crisp', 'golden', 'mist', 'dawn', 'twilight', 'storm', 'alpine'];

const WATER_DECORS: Record<SeasonType, WaterDecorType[]> = {
  spring: ['lilypads', 'rapids', 'buoys', 'mist'],
  summer: ['buoys', 'rapids', 'mist', 'none'],
  autumn: ['rapids', 'mist', 'buoys', 'none'],
  winter: ['mist', 'rapids', 'none', 'buoys'],
  desert: ['rapids', 'buoys', 'none', 'mist'],
  jungle: ['lilypads', 'mist', 'rapids', 'buoys'],
};

const SPECIAL_ROTATION: Array<'wind' | 'clearance' | 'ruin' | 'stars' | 'gravity' | 'ice' | 'slope'> = [
  'stars',
  'wind',
  'clearance',
  'ruin',
  'slope',
  'gravity',
  'ice',
];

export interface LevelChapter {
  index: number;
  name: string;
  season: SeasonType;
  startIndex: number; // 0-based inclusive
  endIndex: number;   // 0-based inclusive
}

export const LEVEL_CHAPTERS: LevelChapter[] = [
  { index: 0, name: 'Wiesen und Bäche', season: 'spring', startIndex: 0, endIndex: 9 },
  { index: 1, name: 'Flusstäler', season: 'spring', startIndex: 10, endIndex: 19 },
  { index: 2, name: 'Felsenschluchten', season: 'spring', startIndex: 20, endIndex: 29 },
  { index: 3, name: 'Kabelbrücken', season: 'summer', startIndex: 30, endIndex: 39 },
  { index: 4, name: 'Industriegebiet', season: 'summer', startIndex: 40, endIndex: 49 },
  { index: 5, name: 'Höhenunterschiede', season: 'autumn', startIndex: 50, endIndex: 59 },
  { index: 6, name: 'Hydraulische Konstruktionen', season: 'autumn', startIndex: 60, endIndex: 69 },
  { index: 7, name: 'Gebirgsviadukte', season: 'autumn', startIndex: 70, endIndex: 79 },
  { index: 8, name: 'Extreme Bauwerke', season: 'winter', startIndex: 80, endIndex: 89 },
  { index: 9, name: 'Ingenieurs-Meisterprüfungen', season: 'winter', startIndex: 90, endIndex: 99 },
  // Wüste (Level 101-200)
  { index: 10, name: 'Dünen & Trockentäler', season: 'desert', startIndex: 100, endIndex: 109 },
  { index: 11, name: 'Oasenschluchten', season: 'desert', startIndex: 110, endIndex: 119 },
  { index: 12, name: 'Rote Sandstein-Canyons', season: 'desert', startIndex: 120, endIndex: 129 },
  { index: 13, name: 'Wüsten-Pylonen', season: 'desert', startIndex: 130, endIndex: 139 },
  { index: 14, name: 'Salzebenen-Konvois', season: 'desert', startIndex: 140, endIndex: 149 },
  { index: 15, name: 'Tafelberg-Steigungen', season: 'desert', startIndex: 150, endIndex: 159 },
  { index: 16, name: 'Wüsten-Schleusen & Hubwerke', season: 'desert', startIndex: 160, endIndex: 169 },
  { index: 17, name: 'Sonnenturm-Viadukte', season: 'desert', startIndex: 170, endIndex: 179 },
  { index: 18, name: 'Sandsturm-Bauwerke', season: 'desert', startIndex: 180, endIndex: 189 },
  { index: 19, name: 'Pharaonen-Meisterprüfungen', season: 'desert', startIndex: 190, endIndex: 199 },
  // Dschungel (Level 201-300)
  { index: 20, name: 'Mangroven-Stege', season: 'jungle', startIndex: 200, endIndex: 209 },
  { index: 21, name: 'Regenwald-Flüsse', season: 'jungle', startIndex: 210, endIndex: 219 },
  { index: 22, name: 'Lianen-Schluchten', season: 'jungle', startIndex: 220, endIndex: 229 },
  { index: 23, name: 'Urwald-Hängebrücken', season: 'jungle', startIndex: 230, endIndex: 239 },
  { index: 24, name: 'Expeditions-Schwerlast', season: 'jungle', startIndex: 240, endIndex: 249 },
  { index: 25, name: 'Nebelwald-Pässe', season: 'jungle', startIndex: 250, endIndex: 259 },
  { index: 26, name: 'Monsun-Hydraulik', season: 'jungle', startIndex: 260, endIndex: 269 },
  { index: 27, name: 'Tempel-Viadukte', season: 'jungle', startIndex: 270, endIndex: 279 },
  { index: 28, name: 'Tropensturm-Kolosse', season: 'jungle', startIndex: 280, endIndex: 289 },
  { index: 29, name: 'Dschungel-Meisterprüfungen', season: 'jungle', startIndex: 290, endIndex: 299 },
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
  | 'highSpeed'
  | 'uphill'
  | 'downhill'
  | 'splitHeight'
  | 'deepValley'
  | 'mountainPass'
  | 'hydraulicLift'
  | 'bascule'
  | 'doubleLift'
  | 'swing'
  | 'flood';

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
  'Flussbank',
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
  // 51-60 (Höhenunterschiede - Herbst)
  'Uferversatz',
  'Bergauf-Rampe',
  'Talabfahrt',
  'Steilhang-Querung',
  'Schluchtkante',
  'Felsstufen',
  'Hochterrasse',
  'Passübergang',
  'Gegengefälle',
  'Höhenprofil-Prüfung',
  // 61-70 (Hydraulische Konstruktionen - Herbst)
  'Erste Hubbrücke',
  'Hafenklappe',
  'Zwillings-Hubwerk',
  'Doppelflügel-Tor',
  'Drehkreuz-Steg',
  'Kanalklappe',
  'Schwerlast-Hubwerk',
  'Zweifach-Zugbrücke',
  'Balance-Träger',
  'Hydraulik-Meisterstück',
  // 71-80 (Gebirgsviadukte - Herbst bis 75, Winter ab 76)
  'Gipfelviadukt',
  'Tiefenschlucht',
  'Inselpfeiler-Kamm',
  'Stufenquerung',
  'Nebelviadukt',
  'Steilhang-Bogen',
  'Wasserfall-Pass',
  'Wolkenkamm-Viadukt',
  'Schrägseil-Graben',
  'Abgrundbrücke',
  // 81-90 (Extreme Bauwerke - Winter)
  'Schleusenkammer I',
  'Industrie-Koloss',
  'Sturmflut-Passage',
  'Nordwand-Pylon',
  'Eishubbrücke',
  'Doppel-Schwerkonvoi',
  'Fjord-Klappbrücke',
  'Hochwasser-Kanal',
  'Arktis-Doppeltor',
  'Gletscher-Stahlwerk',
  // 91-100 (Ingenieurs-Meisterprüfungen - Winter Grand Finals)
  'Höhen-Prüfstand',
  'Klappbrücken-Prüfung',
  'Schleusen-Finale',
  'Große Hubbrücke',
  'Alpen-Viadukt',
  'Doppeltor-Sturm',
  'Tiefenschlucht-Prüfung',
  'Gegengewichts-Wunder',
  'Flut-Feuerprobe',
  'Das Jahrhundertbauwerk',
  // 101-110 (Dünen & Trockentäler - Wüste)
  'Sandpfad',
  'Trockenbach',
  'Wüstentor',
  'Dattelpalmen-Steg',
  'Sandschlucht',
  'Karawanenfurt',
  'Glutrinne',
  'Staubböschung',
  'Nomadenbrücke',
  'Dünenkamm',
  // 111-120 (Oasenschluchten - Wüste)
  'Oasenrand',
  'Quellbecken',
  'Palmenhain-Querung',
  'Ockerklamm',
  'Wüstenquelle',
  'Kaktuspass',
  'Smaragdoase',
  'Sonnengraben',
  'Schattenfels',
  'Fata Morgana',
  // 121-130 (Rote Sandstein-Canyons - Wüste)
  'Rotfels-Bogen',
  'Canyon-Schwelle',
  'Terrakotta-Pfeiler',
  'Kupferklamm',
  'Schakal-Furt',
  'Wüstenadler-Horst',
  'Sandstein-Joch',
  'Tiefer Canyon',
  'Kojoten-Schlucht',
  'Granat-Viadukt',
  // 131-140 (Wüsten-Pylonen - Wüste)
  'Hitzekabel',
  'Sonnenseil',
  'Dünen-Pylon',
  'Schirokko-Träger',
  'Spannmast-Oase',
  'Wüstenwind-Seil',
  'Gluthitze-Bügel',
  'Felsnadel-Anker',
  'Kamelpass-Brücke',
  'Sandsturm-Pylon',
  // 141-150 (Salzebenen-Konvois - Wüste)
  'Salzpfannen-Damm',
  'Erzmine-Zufahrt',
  'Wüstentruck-Trasse',
  'Bohrturm-Steg',
  'Kupferkonvoi',
  'Silbererz-Brücke',
  'Tagebau-Rampe',
  'Wüstenfracht-Achse',
  'Gesteinswerk-Pass',
  'Schwerlast-Canyon',
  // 151-160 (Tafelberg-Steigungen - Wüste)
  'Mesa-Aufstieg',
  'Tafelberg-Rampe',
  'Steilcanyon',
  'Rotstein-Terrasse',
  'Wüstenstufen',
  'Plateau-Übergang',
  'Doppel-Mesa',
  'Klippenanstieg',
  'Sonnenplateau',
  'Tafelberg-Prüfung',
  // 161-170 (Wüsten-Schleusen & Hubwerke - Wüste)
  'Oasen-Hubbrücke',
  'Stauwehr-Klappe',
  'Wüstenkanal-Tor',
  'Nil-Drehbrücke',
  'Speicher-Hubwerk',
  'Bewässerungs-Klappe',
  'Schattental-Hub',
  'Zwillings-Schleuse',
  'Trockendock-Dreher',
  'Wüstenhydraulik-Werk',
  // 171-180 (Sonnenturm-Viadukte - Wüste)
  'Sonnenturm-Pass',
  'Heliostat-Schlucht',
  'Sandsäulen-Viadukt',
  'Gluttal-Bogen',
  'Canyon-Inselpfeiler',
  'Wüstenkamm-Träger',
  'Spiegelmeer-Brücke',
  'Rotfels-Hochstraße',
  'Hitzeflimmer-Steg',
  'Großer Mesa-Abgrund',
  // 181-190 (Sandsturm-Bauwerke - Wüste)
  'Sturzflut-Wadi',
  'Wüstenkoloss',
  'Wadi-Durchbruch',
  'Chamsin-Pylon',
  'Sandwehr-Hubbrücke',
  'Oasen-Schwerkonvoi',
  'Canyon-Klappbrücke',
  'Staubflut-Kanal',
  'Solarturm-Doppeltor',
  'Obsidian-Stahlwerk',
  // 191-200 (Pharaonen-Meisterprüfungen - Wüste)
  'Pyramiden-Rampe',
  'Sphinx-Klappbrücke',
  'Wadi-Schleuse',
  'Königstal-Hub',
  'Obelisken-Viadukt',
  'Samum-Doppeltor',
  'Grand-Canyon-Prüfung',
  'Sonnenbarke-Wunder',
  'Wadi-Feuerprobe',
  'Das Wüsten-Weltwunder',
  // 201-210 (Mangroven-Stege - Dschungel)
  'Mangroven-Furt',
  'Urwaldbach',
  'Farn-Steg',
  'Moospfad',
  'Sumpfgraben',
  'Bambus-Brücke',
  'Regenbogen-Schlucht',
  'Morgentau-Ufer',
  'Feuchtgebiet-Pass',
  'Dschungel-Tor',
  // 211-220 (Regenwald-Flüsse - Dschungel)
  'Jadefluss',
  'Orchideen-Tal',
  'Seerosen-Bucht',
  'Kaiman-Ufer',
  'Grünwasser-Wehr',
  'Tropenstrom',
  'Urwald-Biegung',
  'Smargd-Flussbank',
  'Lagunen-Steg',
  'Delta-Ausgang',
  // 221-230 (Lianen-Schluchten - Dschungel)
  'Lianen-Klamm',
  'Jaguar-Fels',
  'Moosbasalt-Kante',
  'Papageien-Horst',
  'Tempelfels-Pfeiler',
  'Tiefer Urwaldgrund',
  'Baumkronen-Schlucht',
  'Tukan-Klammer',
  'Grünstein-Bogen',
  'Urwald-Granitpass',
  // 231-240 (Urwald-Hängebrücken - Dschungel)
  'Lianen-Seilzug',
  'Kapokbaum-Mast',
  'Kronendach-Steg',
  'Monsun-Windkanal',
  'Regenwald-Pylon',
  'Grüne Zugspannung',
  'Wolkenwald-Seilakt',
  'Nebelkrone-Pfeiler',
  'Dschungel-Sturmanker',
  'Hängendes Dickicht',
  // 241-250 (Expeditions-Schwerlast - Dschungel)
  'Holzfäller-Rampe',
  'Tropenholz-Werk',
  'Expeditions-Depot',
  'Kautschuk-Transport',
  'Dschungel-Betonwerk',
  'Urwald-Lastprobe',
  'Sägewerk-Schneise',
  'Bagger-Trasse',
  'Regenwald-Frachtweg',
  'Urwald-Schwerlastbrücke',
  // 251-260 (Nebelwald-Pässe - Dschungel)
  'Nebelwald-Versatz',
  'Stufentempel-Rampe',
  'Wasserfall-Abfahrt',
  'Steildschungel-Pfad',
  'Moosklippen-Kante',
  'Inka-Terrassen',
  'Hochwald-Stufe',
  'Vulkanpass-Übergang',
  'Terrassen-Gefälle',
  'Nebelberg-Prüfung',
  // 261-270 (Monsun-Hydraulik - Dschungel)
  'Monsun-Hubbrücke',
  'Pfahlbau-Klappe',
  'Urwald-Zwillingshub',
  'Schleusentempel-Tor',
  'Lagunen-Drehbrücke',
  'Mangroven-Klappe',
  'Expeditions-Hubwerk',
  'Doppel-Lianenbrücke',
  'Kautschuk-Balance',
  'Tropenhydraulik-Meister',
  // 271-280 (Tempel-Viadukte - Dschungel)
  'Tempel-Viadukt',
  'Katarakt-Schlucht',
  'Flussinsel-Heiligtum',
  'Pyramidenstufen-Weg',
  'Wolkennebel-Viadukt',
  'Tropenbogen-Pass',
  'Kaskaden-Überquerung',
  'Dschungelkrone-Viadukt',
  'Schrägseil-Lagune',
  'Grüner Abgrund',
  // 281-290 (Tropensturm-Kolosse - Dschungel)
  'Monsunflut-Kammer',
  'Urwald-Koloss',
  'Zyklon-Passage',
  'Teufelskrone-Pylon',
  'Tropen-Hubwerk',
  'Expeditions-Konvoi',
  'Flussdelta-Klappe',
  'Sintflut-Kanal',
  'Tempel-Doppeltor',
  'Basalt-Stahlwerk',
  // 291-300 (Dschungel-Meisterprüfungen - Dschungel)
  'Azteken-Prüfstand',
  'Dschungel-Klappprüfung',
  'Monsun-Schleusenfinale',
  'Großer Tempel-Hub',
  'Vulkankamm-Viadukt',
  'Taifun-Doppeltor',
  'Urwaldschlucht-Prüfung',
  'Gegengewichts-Tempel',
  'Tropensturm-Feuerprobe',
  'Die Krone des Urwalds',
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
  xBrace?: boolean;
}): MemberSpec[] {
  const { startX, endX, panels, height, chordMaterial, webMaterial, xBrace = false } = params;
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
  // Diagonals (optionally X-braced for ultra-heavy late-game spans)
  for (let i = 1; i < panels - 1; i++) {
    const isLeftHalf = i < panels / 2;
    if (xBrace) {
      specs.push({ ax: startX + i * dx, ay: cy, bx: startX + (i + 1) * dx, by: 0, material: webMaterial });
      specs.push({ ax: startX + i * dx, ay: 0, bx: startX + (i + 1) * dx, by: cy, material: webMaterial });
    } else if (isLeftHalf) {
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
  startDelay: number,
  massScale = 1
): VehicleSpec {
  const palList = VEHICLE_PALETTES[type];
  const pal = palList[Math.floor(rng() * palList.length)];
  const base: Record<VehicleType, Omit<VehicleSpec, 'id' | 'startX' | 'goalX' | 'color' | 'accentColor' | 'startDelay'>> = {
    car: {
      type: 'car',
      label: 'Pkw',
      mass: Math.round(880 * massScale),
      wheelBase: 1.45,
      wheelRadius: 0.28,
      bodyWidth: 2.25,
      bodyHeight: 0.78,
      targetSpeed: 3.3 * speedScale,
    },
    suv: {
      type: 'suv',
      label: 'Kombi',
      mass: Math.round(1180 * massScale),
      wheelBase: 1.65,
      wheelRadius: 0.31,
      bodyWidth: 2.5,
      bodyHeight: 0.92,
      targetSpeed: 3.1 * speedScale,
    },
    van: {
      type: 'van',
      label: 'Transporter',
      mass: Math.round(1380 * massScale),
      wheelBase: 1.85,
      wheelRadius: 0.32,
      bodyWidth: 2.8,
      bodyHeight: 1.15,
      targetSpeed: 2.9 * speedScale,
    },
    truck: {
      type: 'truck',
      label: 'Lkw',
      mass: Math.round(2350 * massScale),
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
  // Chapter 5 (Levels 51-60, Höhenunterschiede)
  if (chapter === 5) {
    const list: Archetype[] = [
      'splitHeight',
      'uphill',
      'downhill',
      'uphill',
      'deepValley',
      'downhill',
      'splitHeight',
      'mountainPass',
      'uphill',
      'splitHeight',
    ];
    return list[offset];
  }
  // Chapter 6 (Levels 61-70, Hydraulische Konstruktionen)
  if (chapter === 6) {
    const list: Archetype[] = [
      'hydraulicLift',
      'bascule',
      'hydraulicLift',
      'doubleLift',
      'swing',
      'bascule',
      'hydraulicLift',
      'doubleLift',
      'swing',
      'doubleLift',
    ];
    return list[offset];
  }
  // Chapter 7 (Levels 71-80, Gebirgsviadukte)
  if (chapter === 7) {
    const list: Archetype[] = [
      'mountainPass',
      'deepValley',
      'islandTower',
      'splitHeight',
      'triplePier',
      'uphill',
      'arch',
      'mountainPass',
      'suspension',
      'deepValley',
    ];
    return list[offset];
  }
  // Chapter 8 (Levels 81-90, Extreme Bauwerke)
  if (chapter === 8) {
    const list: Archetype[] = [
      'flood',
      'steelHeavy',
      'flood',
      'asymmetricTower',
      'hydraulicLift',
      'convoy',
      'bascule',
      'flood',
      'doubleLift',
      'steelHeavy',
    ];
    return list[offset];
  }
  // Chapter 9 (Levels 91-100, Ingenieurs-Meisterprüfungen)
  if (chapter === 9) {
    const list: Archetype[] = [
      'splitHeight',
      'bascule',
      'flood',
      'hydraulicLift',
      'mountainPass',
      'doubleLift',
      'deepValley',
      'swing',
      'flood',
      'triplePier', // Level 100 Grand Finale!
    ];
    return list[offset];
  }
  // Chapters 10-19 (Levels 101-200, Desert) and Chapters 20-29 (Levels 201-300, Jungle)
  const subChapter = chapter % 10;
  const biomeShift = Math.floor(chapter / 10) * 3;
  const rotOffset = (offset + biomeShift) % 10;
  if (subChapter === 0) {
    const list: Archetype[] = [
      'truss',
      'brace',
      'pier',
      'throughTruss',
      'arch',
      'cantilever',
      'woodChallenge',
      'twinPier',
      'asymmetricTower',
      'arch',
    ];
    return list[rotOffset];
  }
  if (subChapter === 1) {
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
    return list[rotOffset];
  }
  if (subChapter === 2) {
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
    return list[rotOffset];
  }
  if (subChapter === 3) {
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
    return list[rotOffset];
  }
  if (subChapter === 4) {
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
    return list[rotOffset];
  }
  if (subChapter === 5) {
    const list: Archetype[] = [
      'splitHeight',
      'uphill',
      'downhill',
      'uphill',
      'deepValley',
      'downhill',
      'splitHeight',
      'mountainPass',
      'uphill',
      'splitHeight',
    ];
    return list[rotOffset];
  }
  if (subChapter === 6) {
    const list: Archetype[] = [
      'hydraulicLift',
      'bascule',
      'hydraulicLift',
      'doubleLift',
      'swing',
      'bascule',
      'hydraulicLift',
      'doubleLift',
      'swing',
      'doubleLift',
    ];
    return list[(offset + Math.floor(chapter / 10)) % 10];
  }
  if (subChapter === 7) {
    const list: Archetype[] = [
      'mountainPass',
      'deepValley',
      'islandTower',
      'splitHeight',
      'triplePier',
      'uphill',
      'arch',
      'mountainPass',
      'suspension',
      'deepValley',
    ];
    return list[rotOffset];
  }
  if (subChapter === 8) {
    const list: Archetype[] = [
      'flood',
      'steelHeavy',
      'flood',
      'asymmetricTower',
      'hydraulicLift',
      'convoy',
      'bascule',
      'flood',
      'doubleLift',
      'steelHeavy',
    ];
    return list[rotOffset];
  }
  // subChapter === 9 (Desert Finale Level 200 / Jungle Finale Level 300)
  if (offset === 9) return 'triplePier';
  const list: Archetype[] = [
    'splitHeight',
    'bascule',
    'flood',
    'hydraulicLift',
    'mountainPass',
    'doubleLift',
    'deepValley',
    'swing',
    'flood',
    'triplePier',
  ];
  return list[(offset + Math.floor(chapter / 10)) % 9];
}

function getEffectiveProgressionChapter(chapter: number): number {
  if (chapter <= 9) return chapter;
  const sub = chapter % 10;
  return Math.min(9, Math.max(2, sub + (chapter >= 20 ? 1 : 0)));
}

function pickVehicleTypes(chapter: number, offset: number, arch: Archetype): VehicleType[] {
  const progChapter = getEffectiveProgressionChapter(chapter);
  if ((chapter === 9 || chapter === 19 || chapter === 29) && offset === 9) {
    // Biome Grand Finales (L100, L200, L300): 4-vehicle ultra-heavy armada
    return ['suv', 'van', 'truck', 'truck'];
  }
  if (arch === 'hydraulicLift' || arch === 'bascule' || arch === 'doubleLift' || arch === 'swing') {
    if (progChapter >= 9) return ['van', 'truck'];
    if (progChapter >= 8) return ['suv', 'car'];
    return offset % 2 === 0 ? ['car', 'suv'] : ['van'];
  }
  if (arch === 'flood') {
    return progChapter >= 9 ? ['suv', 'van', 'truck'] : ['suv', 'van'];
  }
  if (arch === 'uphill' || arch === 'downhill' || arch === 'splitHeight' || arch === 'mountainPass') {
    if (progChapter >= 9) return ['van', 'truck', 'truck'];
    if (progChapter >= 8) return ['suv', 'truck'];
    if (progChapter >= 7) return ['van', 'truck'];
    return offset % 2 === 0 ? ['suv', 'van'] : ['car', 'suv'];
  }
  if (arch === 'deepValley') {
    if (progChapter >= 9) return ['van', 'truck', 'truck'];
    return progChapter >= 8 ? ['van', 'truck'] : ['suv', 'van'];
  }
  if (arch === 'convoy') {
    if (progChapter >= 8) return ['van', 'truck', 'truck'];
    if (progChapter >= 6) return ['suv', 'truck', 'truck'];
    if (progChapter >= 4) return ['truck', 'truck'];
    return ['suv', 'truck'];
  }
  if (arch === 'highSpeed') {
    if (progChapter >= 4) return ['car', 'suv', 'car'];
    return ['car', 'car'];
  }
  if (arch === 'steelHeavy') {
    if (progChapter >= 8) return ['truck', 'truck', 'truck'];
    if (progChapter >= 6) return ['truck', 'truck'];
    return ['truck'];
  }
  if (arch === 'woodChallenge') {
    if (progChapter >= 7) return ['car', 'suv', 'van'];
    return offset % 2 === 0 ? ['suv', 'van'] : ['car', 'van'];
  }
  if (progChapter >= 9) {
    return offset % 2 === 0 ? ['suv', 'truck', 'truck'] : ['van', 'truck', 'truck'];
  }
  if (progChapter >= 8) {
    return offset % 2 === 0 ? ['suv', 'van', 'truck'] : ['truck', 'truck'];
  }
  if (progChapter >= 6) {
    return offset % 2 === 0 ? ['car', 'van', 'truck'] : ['suv', 'truck'];
  }
  if (progChapter >= 4) {
    return offset % 2 === 0 ? ['suv', 'van', 'truck'] : ['suv', 'truck'];
  }
  if (progChapter >= 2) {
    return offset % 2 === 0 ? ['suv', 'van'] : ['truck'];
  }
  if (progChapter >= 1) {
    return offset % 2 === 0 ? ['car', 'suv'] : ['suv', 'van'];
  }
  return offset < 8 ? ['car'] : ['car', 'suv'];
}

type CliffProfile = 'sheer' | 'stepped' | 'overhang' | 'sloped' | 'mixed';
const CLIFF_PROFILES: CliffProfile[] = ['sheer', 'stepped', 'overhang', 'sloped', 'mixed'];

type StarterPattern =
  | 'ruinAbutments'
  | 'brokenCenter'
  | 'leftCantilever'
  | 'rightCantilever'
  | 'archStub'
  | 'cableHarp'
  | 'pierStruts'
  | 'zigzagTower'
  | 'empty';

const STARTER_PATTERNS: StarterPattern[] = [
  'leftCantilever',
  'ruinAbutments',
  'brokenCenter',
  'rightCantilever',
  'archStub',
  'pierStruts',
  'cableHarp',
  'zigzagTower',
  'empty',
];

function buildCliffSidePoints(
  side: 'left' | 'right',
  outerX: number,
  edgeX: number,
  anchorBottomY: number,
  waterLevel: number,
  profile: CliffProfile
): Array<{ x: number; y: number }> {
  const dir = side === 'left' ? -1 : 1;
  const effProfile: CliffProfile =
    profile === 'mixed' ? (side === 'left' ? 'stepped' : 'overhang') : profile;
  const deepY = 13;
  const midY = Math.max(anchorBottomY + 0.8, waterLevel + 1.4);

  let facePts: Array<{ x: number; y: number }>;
  if (effProfile === 'sheer') {
    facePts = [
      { x: edgeX, y: anchorBottomY },
      { x: edgeX + dir * 0.25, y: waterLevel + 1.8 },
      { x: edgeX + dir * 0.55, y: deepY },
    ];
  } else if (effProfile === 'stepped') {
    facePts = [
      { x: edgeX, y: anchorBottomY },
      { x: edgeX + dir * 1.1, y: anchorBottomY + 0.35 },
      { x: edgeX + dir * 1.45, y: midY },
      { x: edgeX + dir * 2.6, y: midY + 0.35 },
      { x: edgeX + dir * 3.1, y: deepY },
    ];
  } else if (effProfile === 'overhang') {
    facePts = [
      { x: edgeX, y: anchorBottomY },
      { x: edgeX + dir * 2.2, y: anchorBottomY + 1.1 },
      { x: edgeX + dir * 2.6, y: midY + 0.9 },
      { x: edgeX + dir * 1.8, y: deepY },
    ];
  } else {
    // sloped
    facePts = [
      { x: edgeX, y: anchorBottomY },
      { x: edgeX + dir * 1.7, y: waterLevel + 0.9 },
      { x: edgeX + dir * 3.4, y: waterLevel + 2.8 },
      { x: edgeX + dir * 4.2, y: deepY },
    ];
  }

  if (side === 'left') {
    return [{ x: outerX, y: 0 }, { x: edgeX, y: 0 }, ...facePts, { x: outerX, y: deepY }];
  }
  return [{ x: edgeX, y: 0 }, { x: outerX, y: 0 }, { x: outerX, y: deepY }, ...facePts.reverse()];
}

function extractStarterBlueprint(
  pattern: StarterPattern,
  solution: BlueprintData,
  anchors: NodeData[],
  halfSpan: number
): BlueprintData | undefined {
  if (pattern === 'empty') return undefined;
  const nodeById = new Map(solution.nodes.map((n) => [n.id, n]));
  const midX = (m: BlueprintData['members'][number]) => {
    const a = nodeById.get(m.a);
    const b = nodeById.get(m.b);
    return a && b ? (a.x + b.x) * 0.5 : 0;
  };
  const touches = (m: BlueprintData['members'][number], pred: (x: number, y: number) => boolean) => {
    const a = nodeById.get(m.a);
    const b = nodeById.get(m.b);
    return Boolean((a && pred(a.x, a.y)) || (b && pred(b.x, b.y)));
  };
  const both = (m: BlueprintData['members'][number], pred: (x: number, y: number) => boolean) => {
    const a = nodeById.get(m.a);
    const b = nodeById.get(m.b);
    return Boolean(a && b && pred(a.x, a.y) && pred(b.x, b.y));
  };

  let picked: BlueprintData['members'] = [];
  if (pattern === 'ruinAbutments') {
    picked = solution.members.filter(
      (m) =>
        touches(m, (x, y) => Math.abs(Math.abs(x) - halfSpan) < 0.15 && y >= -0.1) &&
        (m.material === 'road' || touches(m, (_x, y) => y > 0.5))
    );
  } else if (pattern === 'brokenCenter') {
    picked = solution.members.filter(
      (m) => m.material === 'road' && Math.abs(midX(m)) >= Math.max(2.0, halfSpan * 0.42)
    );
  } else if (pattern === 'leftCantilever') {
    const cutoff = -halfSpan + Math.min(6.2, halfSpan * 0.68);
    picked = solution.members.filter((m) => both(m, (x) => x <= cutoff + 0.15) && m.material !== 'cable');
  } else if (pattern === 'rightCantilever') {
    const cutoff = halfSpan - Math.min(6.2, halfSpan * 0.68);
    picked = solution.members.filter((m) => both(m, (x) => x >= cutoff - 0.15) && m.material !== 'cable');
  } else if (pattern === 'archStub') {
    picked = solution.members.filter(
      (m) =>
        m.material !== 'road' &&
        touches(m, (x, y) => y > 0.4 && Math.abs(Math.abs(x) - halfSpan) < 0.15)
    );
  } else if (pattern === 'cableHarp') {
    const cables = solution.members.filter((m) => m.material === 'cable');
    picked = cables.filter((_, i) => i % 2 === 0);
  } else if (pattern === 'pierStruts') {
    picked = solution.members.filter((m) =>
      touches(m, (x, y) => Math.abs(x) < halfSpan - 0.5 && y > 0.5)
    );
  } else if (pattern === 'zigzagTower') {
    const cutoff = -halfSpan + 4.1;
    picked = solution.members.filter(
      (m) => both(m, (x) => x <= cutoff) && (m.material === 'wood' || m.material === 'steel')
    );
  }

  // Graceful fallback so every non-empty pattern still visually differentiates the opening canvas
  if (picked.length === 0) {
    picked = solution.members.filter(
      (m) => m.material === 'road' && Math.abs(midX(m)) >= halfSpan - 2.1
    );
  }
  if (picked.length === 0) return undefined;

  // Keep locked count compact enough that the player still builds the majority of the bridge
  const maxLocked = pattern === 'leftCantilever' || pattern === 'rightCantilever' ? 9 : 7;
  const starterMembers = picked.slice(0, maxLocked).map((m) => ({ ...m, locked: true }));
  const keptIds = new Set<string>(anchors.map((a) => a.id));
  for (const sm of starterMembers) {
    keptIds.add(sm.a);
    keptIds.add(sm.b);
  }
  return {
    nodes: solution.nodes.filter((n) => keptIds.has(n.id)).map((n) => ({ ...n })),
    members: starterMembers,
  };
}

export function generateExtraLevels(): LevelDef[] {
  const levels: LevelDef[] = [];
  let prevCliffProfile: CliffProfile | null = null;
  let prevSkyMood: SkyMood | null = 'golden'; // L6 is golden
  let prevStarterPattern: StarterPattern | null = 'pierStruts'; // L6 has pier struts
  let prevSpecialTag: string | null = 'Sturmböen'; // L6 has wind

  for (let idx = 6; idx < 300; idx++) {
    const levelNum = idx + 1;
    const chapter = Math.floor(idx / 10);
    const biomeIdx = Math.floor(chapter / 10);
    const progChapter = getEffectiveProgressionChapter(chapter);
    const isBiomeFinale = levelNum === 100 || levelNum === 200 || levelNum === 300;
    const offset = idx % 10;
    const season = getLevelSeason(idx);
    const rng = seeded(levelNum * 7919 + 137);
    const arch = pickArchetype(chapter, offset);
    const vehicleTypes = pickVehicleTypes(chapter, offset, arch);
    const hasHeavy = vehicleTypes.includes('truck');
    const lateTier = progChapter >= 6;
    const extremeTier = progChapter >= 8;

    // Drastic progressive vehicle mass escalation (1.0x -> 1.52x, wood challenges stay solvable, steel posts remain realistic)
    const rawMassScale = [1.0, 1.04, 1.09, 1.14, 1.2, 1.26, 1.32, 1.38, 1.44, 1.48][progChapter] ?? 1.48;
    const massScale =
      isBiomeFinale
        ? 1.52
        : arch === 'woodChallenge'
          ? Math.min(rawMassScale, 1.1)
          : rawMassScale;

    // Progressive panel count (panels * 2 = span in meters), growing drastically up to 28m!
    const spanBonus = Math.floor(progChapter / 2); // 0..4 extra panels (+0..+8m)
    let panels = 5;
    if (arch === 'truss' || arch === 'highSpeed') panels = 5 + Math.min(3, spanBonus);
    else if (arch === 'brace') panels = 5 + Math.min(2, spanBonus);
    else if (arch === 'woodChallenge') panels = 5 + (progChapter >= 6 ? 1 : 0); // 10-12m realistic wood statics
    else if (arch === 'throughTruss') panels = 6 + Math.min(4, spanBonus); // 12-20m
    else if (arch === 'arch') panels = 6 + Math.min(4, spanBonus); // 12-20m
    else if (arch === 'pier') panels = 7 + Math.min(3, spanBonus); // 14-20m
    else if (arch === 'asymmetricTower') panels = 7 + Math.min(4, spanBonus); // 14-22m
    else if (arch === 'cantilever') panels = 7 + Math.min(4, spanBonus); // 14-22m
    else if (arch === 'suspension') panels = 7 + Math.min(5, spanBonus + (progChapter >= 7 ? 1 : 0)); // 14-24m
    else if (arch === 'islandTower') panels = 8 + Math.min(4, spanBonus); // 16-24m
    else if (arch === 'twinPier') panels = 8 + Math.min(4, spanBonus); // 16-24m
    else if (arch === 'triplePier') panels = 10 + Math.min(3, Math.floor(progChapter / 3)); // 20-26m
    else if (arch === 'convoy' || arch === 'steelHeavy') panels = 7 + Math.min(4, spanBonus); // 14-22m
    else if (arch === 'uphill' || arch === 'downhill') panels = 6 + Math.min(3, Math.floor(progChapter / 3)); // 12-18m
    else if (arch === 'splitHeight') panels = progChapter >= 9 ? 11 : 7 + Math.min(3, Math.floor(progChapter / 3)); // 14-22m
    else if (arch === 'deepValley') panels = 9 + Math.min(3, Math.floor(progChapter / 3)); // 18-24m
    else if (arch === 'mountainPass') panels = progChapter >= 9 ? 12 : 8 + Math.min(3, Math.floor(progChapter / 3)); // 16-24m
    else if (arch === 'hydraulicLift') panels = progChapter >= 9 ? 10 + ((offset + biomeIdx) % 3) : progChapter >= 8 ? 8 + ((offset + biomeIdx) % 3) : 6 + (offset >= 5 ? 2 : 0) + (biomeIdx === 1 ? 1 : biomeIdx === 2 ? (offset % 2 === 0 ? 1 : 3) : 0);
    else if (arch === 'bascule') panels = progChapter >= 9 ? 10 + ((offset + biomeIdx * 2) % 3) : progChapter >= 8 ? 8 + ((offset + biomeIdx * 2) % 3) : 6 + (offset >= 4 ? 2 : 0) + (biomeIdx === 1 ? 1 : biomeIdx === 2 ? (offset % 2 === 0 ? 1 : 3) : 0);
    else if (arch === 'doubleLift') panels = progChapter >= 9 ? 10 + ((offset * 2 + biomeIdx) % 3) : progChapter >= 8 ? 8 + ((offset * 2 + biomeIdx) % 3) : 6 + (offset >= 6 ? 2 : 0) + (biomeIdx === 1 ? 1 : biomeIdx === 2 ? (offset % 2 === 0 ? 1 : 3) : 0);
    else if (arch === 'swing') panels = progChapter >= 9 ? 10 + ((offset + biomeIdx * 2) % 3) : progChapter >= 8 ? 8 + ((offset + biomeIdx * 2) % 3) : 6 + (offset >= 5 ? 2 : 0) + (biomeIdx === 1 ? 1 : biomeIdx === 2 ? (offset % 2 === 0 ? 1 : 3) : 0);
    else if (arch === 'flood') panels = progChapter >= 9 ? 11 : 7 + Math.min(3, Math.floor(progChapter / 3));

    if (isBiomeFinale) {
      panels = 14; // 28m Grand Finale Mega-Span!
    }

    const span = panels * 2;
    const halfSpan = span / 2;
    const waterOffsets = [3.8, 4.4, 5.1, 5.7, 6.4, 4.7, 6.8, 4.1];
    const waterLevel =
      isBiomeFinale
        ? 6.2
        : Number(
            Math.max(
              3.8,
              Math.min(6.8, waterOffsets[(idx * 3 + chapter) % waterOffsets.length] + (progChapter >= 7 ? 0.2 : 0))
            ).toFixed(1)
          );
    const cliffOuterX = Math.max(32, halfSpan + 24);
    const goalX = halfSpan + 3.2;

    // Deck node X coordinates aligned strictly to 2m grid
    const deckXs: number[] = [];
    for (let i = 0; i <= panels; i++) {
      deckXs.push(-halfSpan + i * 2);
    }

    // Per-level mounting point variation helpers (no consecutive levels repeat across all 300 levels!)
    const rockDepthOptions = [1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 3.5];
    const leftRockY = rockDepthOptions[(idx * 3 + chapter + biomeIdx * 2) % rockDepthOptions.length];
    const rightRockY = rockDepthOptions[(idx * 5 + 1 + chapter + biomeIdx * 3) % rockDepthOptions.length];
    const woodDepthOptions = [1.0, 1.25, 1.5, 1.75, 2.0];
    const leftWoodRockY = woodDepthOptions[(idx + chapter + offset + biomeIdx * 2) % woodDepthOptions.length];
    const rightWoodRockY = woodDepthOptions[(idx * 2 + chapter * 3 + 1 + biomeIdx * 3) % woodDepthOptions.length];

    // Varied cliff silhouette per level (guaranteed different from previous level)
    let cliffProfile = CLIFF_PROFILES[(idx * 2 + chapter) % CLIFF_PROFILES.length];
    if (cliffProfile === prevCliffProfile) {
      cliffProfile = CLIFF_PROFILES[(CLIFF_PROFILES.indexOf(cliffProfile) + 1) % CLIFF_PROFILES.length];
    }
    prevCliffProfile = cliffProfile;

    const anchors: NodeData[] = [
      { id: 'a_left', x: -halfSpan, y: 0, fixed: true, anchorKind: 'road' },
      { id: 'a_right', x: halfSpan, y: 0, fixed: true, anchorKind: 'road' },
    ];

    const cliffs: CliffPolygon[] = [
      {
        kind: 'left',
        points: buildCliffSidePoints(
          'left',
          -cliffOuterX,
          -halfSpan,
          Math.max(2.8, leftRockY + 0.5),
          waterLevel,
          cliffProfile
        ),
      },
      {
        kind: 'right',
        points: buildCliffSidePoints(
          'right',
          cliffOuterX,
          halfSpan,
          Math.max(2.8, rightRockY + 0.5),
          waterLevel,
          cliffProfile
        ),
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
    let mountTag = '';

    // Helper: add a pier polygon & terrain cap
    const addPierCliff = (px: number, py: number, halfWidth = 0.65) => {
      cliffs.splice(1, 0, {
        kind: 'pier',
        points: [
          { x: px - halfWidth, y: py },
          { x: px + halfWidth, y: py },
          { x: px + halfWidth + 0.7, y: waterLevel + 1.2 },
          { x: px + halfWidth + 1.25, y: 13 },
          { x: px - halfWidth - 1.25, y: 13 },
          { x: px - halfWidth - 0.7, y: waterLevel + 1.2 },
        ],
      });
      terrainSegments.push({ x1: px - halfWidth, y1: py, x2: px + halfWidth, y2: py, driveable: false });
    };

    // Helper: add a steel/concrete tower polygon
    const addTowerCliff = (tx: number, topY: number, baseY = 0, halfW = 0.45) => {
      cliffs.splice(1, 0, {
        kind: 'tower',
        points: [
          { x: tx - halfW, y: topY - 0.25 },
          { x: tx + halfW, y: topY - 0.25 },
          { x: tx + halfW + 0.22, y: baseY },
          { x: tx - halfW - 0.22, y: baseY },
        ],
      });
    };

    // Helper: brace a pier at (px, py) strictly within steel maxLength (4.4m)
    const addPierBraces = (px: number, py: number, mat: MaterialType) => {
      if (px - 2 >= -halfSpan) {
        specs.push({ ax: px, ay: py, bx: px - 2, by: 0, material: mat });
      }
      specs.push({ ax: px, ay: py, bx: px, by: 0, material: mat });
      if (px + 2 <= halfSpan) {
        specs.push({ ax: px, ay: py, bx: px + 2, by: 0, material: mat });
      }
    };

    // Helper: reinforce deck with tall truss height & optional cables for massive late spans
    const heavyTrussH = extremeTier ? 3.0 : lateTier ? 2.5 : 2.0;

    // -------------------------------------------------------------
    // ARCHETYPE IMPLEMENTATIONS WITH VARIED PER-LEVEL MOUNTING POINTS
    // -------------------------------------------------------------
    if (arch === 'throughTruss') {
      archLabel = 'Obergurt-Fachwerk';
      availableMaterials = ['road', 'wood', 'steel'];
      const trussH = [2.0, 2.5, 3.0][(idx + chapter + biomeIdx) % 3];
      towerTopY = -trussH;
      anchors.push(
        { id: 'a_left_top', x: -halfSpan, y: -trussH, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_top', x: halfSpan, y: -trussH, fixed: true, anchorKind: 'rock' }
      );
      // High stone cliff shoulders
      cliffs[0].points.splice(2, 0, { x: -halfSpan - 0.5, y: -trussH - 0.3 });
      cliffs[1].points.splice(cliffs[1].points.length - 2, 0, { x: halfSpan + 0.5, y: -trussH - 0.3 });

      // Add asymmetric extra lower rock anchors on alternating levels
      const addLowL = idx % 2 === 0 || lateTier;
      const addLowR = idx % 3 !== 0 || lateTier;
      if (addLowL) {
        anchors.push({ id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' });
      }
      if (addLowR) {
        anchors.push({ id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' });
      }
      // Mid pier on very heavy wide throughTruss spans (16m+)
      const addMidTT = span >= 16 && (hasHeavy || lateTier);
      const midTTX = deckXs[Math.floor(panels / 2)];
      if (addMidTT) {
        anchors.push({ id: 'a_tt_mid', x: midTTX, y: 2.5, fixed: true, anchorKind: 'rock' });
        addPierCliff(midTTX, 2.5, 0.62);
      }

      for (let i = 0; i < panels; i++) {
        specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + (i + 1) * 2, by: 0, material: 'road' });
        specs.push({ ax: -halfSpan + i * 2, ay: -trussH, bx: -halfSpan + (i + 1) * 2, by: -trussH, material: 'steel' });
      }
      for (let i = 0; i <= panels; i++) {
        specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + i * 2, by: -trussH, material: 'steel' });
      }
      for (let i = 0; i < panels; i++) {
        if (lateTier || span >= 14 || progChapter >= 3) {
          specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + (i + 1) * 2, by: -trussH, material: 'steel' });
          specs.push({ ax: -halfSpan + i * 2, ay: -trussH, bx: -halfSpan + (i + 1) * 2, by: 0, material: 'steel' });
        } else if (i < panels / 2) {
          specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + (i + 1) * 2, by: -trussH, material: 'steel' });
        } else {
          specs.push({ ax: -halfSpan + i * 2, ay: -trussH, bx: -halfSpan + (i + 1) * 2, by: 0, material: 'steel' });
        }
      }
      if (addLowL) specs.push({ ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' });
      if (addLowR) specs.push({ ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' });
      if (addMidTT) addPierBraces(midTTX, 2.5, 'steel');
      mountTag = `Anker ${trussH.toFixed(1)} m hoch`;
      hint = 'Hohe Felsanker tragen den Obergurt – kombiniere sie mit den unteren Streben!';
    } else if (arch === 'arch') {
      archLabel = 'Druckbogen';
      availableMaterials = ['road', 'wood', 'steel'];
      const springY = [2.0, 2.25, 2.5, 2.75, 3.0, 3.5][(idx * 2 + offset + biomeIdx) % 6];
      const springR = Math.min(3.5, Math.max(2.0, rightRockY));
      const useAsymArch = (idx + biomeIdx) % 2 === 1 && span >= 12;
      const actualRightY = useAsymArch ? springR : springY;
      const archRise = [1.4, 1.8, 2.2][(idx + chapter + biomeIdx) % 3];

      anchors.push(
        { id: 'a_left_arch', x: -halfSpan, y: springY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_arch', x: halfSpan, y: actualRightY, fixed: true, anchorKind: 'rock' }
      );
      // Central pier support on heavy/wide arches (14m+) keeps steel arch ribs crisp under massive thrust
      const addArchMid = span >= 14;
      const midX = deckXs[Math.floor(panels / 2)];
      if (addArchMid) {
        const midY = 2.5;
        anchors.push({ id: 'a_arch_mid', x: midX, y: midY, fixed: true, anchorKind: 'rock' });
        addPierCliff(midX, midY, 0.58);
      }

      for (let i = 0; i < panels; i++) {
        specs.push({ ax: -halfSpan + i * 2, ay: 0, bx: -halfSpan + (i + 1) * 2, by: 0, material: 'road' });
      }
      const archPts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= panels; i++) {
        const x = -halfSpan + i * 2;
        const frac = i / panels;
        const baseY = springY + (actualRightY - springY) * frac;
        const rel = x / halfSpan;
        const rawY = baseY - archRise * (1 - rel * rel);
        const y = i === 0 ? springY : i === panels ? actualRightY : Math.max(0.8, Math.round(rawY * 2) / 2);
        archPts.push({ x, y });
      }
      for (let i = 0; i < archPts.length - 1; i++) {
        specs.push({ ax: archPts[i].x, ay: archPts[i].y, bx: archPts[i + 1].x, by: archPts[i + 1].y, material: 'steel' });
      }
      for (let i = 1; i < archPts.length - 1; i++) {
        specs.push({ ax: archPts[i].x, ay: archPts[i].y, bx: archPts[i].x, by: 0, material: 'steel' });
      }
      for (let i = 0; i < panels; i++) {
        specs.push({ ax: archPts[i].x, ay: archPts[i].y, bx: archPts[i + 1].x, by: 0, material: 'steel' });
        specs.push({ ax: archPts[i].x, ay: 0, bx: archPts[i + 1].x, by: archPts[i + 1].y, material: 'steel' });
      }
      // Extra steel tie/rib reinforcement on shore panels so abutments never buckle under wind/heavy convoys
      specs.push(
        { ax: -halfSpan, ay: 0, bx: -halfSpan + 2, by: -2.0, material: 'steel' },
        { ax: -halfSpan + 2, ay: -2.0, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: 0, bx: halfSpan - 2, by: -2.0, material: 'steel' },
        { ax: halfSpan - 2, ay: -2.0, bx: halfSpan - 2, by: 0, material: 'steel' }
      );
      if (addArchMid) {
        addPierBraces(midX, 2.5, 'steel');
      }
      mountTag = useAsymArch ? 'Asymmetrischer Bogen' : `Kämpfer ${springY.toFixed(1)} m`;
      hint = 'Der Bogen leitet die Druckkräfte direkt in die unterschiedlich tiefen Felsanker ab.';
    } else if (arch === 'cantilever') {
      archLabel = 'Freivorbau';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' }
      );
      // Taller proper cable-angle towers on late cantilevers + mid pier support on 16m+ spans
      const addBackstay = progChapter >= 3 && idx % 2 === 0;
      const bsOff = [2.0, 2.5, 3.0][idx % 3];
      if (addBackstay) {
        towerTopY = -4.8;
        anchors.push(
          { id: 'a_ct_l', x: -halfSpan, y: towerTopY, fixed: true, anchorKind: 'tower' },
          { id: 'a_ct_bsl', x: -halfSpan - bsOff, y: 0, fixed: true, anchorKind: 'rock' },
          { id: 'a_ct_r', x: halfSpan, y: towerTopY, fixed: true, anchorKind: 'tower' },
          { id: 'a_ct_bsr', x: halfSpan + bsOff, y: 0, fixed: true, anchorKind: 'rock' }
        );
        addTowerCliff(-halfSpan, towerTopY, 0, 0.38);
        addTowerCliff(halfSpan, towerTopY, 0, 0.38);
      }
      const addMidC = span >= 16;
      const midCX = deckXs[Math.floor(panels / 2)];
      if (addMidC) {
        anchors.push({ id: 'a_ct_mid', x: midCX, y: 2.5, fixed: true, anchorKind: 'rock' });
        addPierCliff(midCX, 2.5, 0.6);
      }
      const chordMat: MaterialType = hasHeavy || progChapter >= 3 || span >= 14 || leftRockY > 1.8 || rightRockY > 1.8 ? 'steel' : 'wood';
      const lUseSteel = leftRockY > 1.8 || chordMat === 'steel';
      const rUseSteel = rightRockY > 1.8 || chordMat === 'steel';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: heavyTrussH,
          chordMaterial: chordMat,
          webMaterial: hasHeavy || span >= 14 || lateTier ? 'steel' : 'wood',
          xBrace: lateTier,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: lUseSteel ? 'steel' : 'wood' },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: rUseSteel ? 'steel' : 'wood' },
      ];
      if (addMidC) {
        addPierBraces(midCX, 2.5, 'steel');
      }
      if (addBackstay) {
        specs.push(
          { ax: -halfSpan, ay: towerTopY, bx: -halfSpan - bsOff, by: 0, material: 'cable' },
          { ax: halfSpan, ay: towerTopY, bx: halfSpan + bsOff, by: 0, material: 'cable' },
          { ax: -halfSpan, ay: towerTopY, bx: -halfSpan + 4, by: 0, material: 'cable' },
          { ax: halfSpan, ay: towerTopY, bx: halfSpan - 4, by: 0, material: 'cable' }
        );
      }
      mountTag = addBackstay ? 'Zwillings-Kraganker' : `Fels ${leftRockY.toFixed(1)}/${rightRockY.toFixed(1)} m`;
      hint = 'Kragträger stützen sich von unterschiedlich tiefen Felsankern aufeinander ab.';
    } else if (arch === 'asymmetricTower') {
      archLabel = 'Schrägkabel-Pylon';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      // Alternate tower side LEFT vs RIGHT, height, and backstay distance!
      const towerOnRight = idx % 2 === 1;
      const side = towerOnRight ? 1 : -1;
      towerTopY = -([4.5, 5.0, 5.5][(idx + chapter) % 3]);
      const bsDist = [2.0, 2.5, 3.0][(idx * 2 + offset) % 3];
      const oppRockY = towerOnRight ? leftRockY : rightRockY;
      const towerRockY = towerOnRight ? rightRockY : leftRockY;
      const tx = side * halfSpan;
      const oppX = -side * halfSpan;

      anchors.push(
        { id: 'a_tower_main', x: tx, y: towerTopY, fixed: true, anchorKind: 'tower' },
        { id: 'a_backstay', x: tx + side * bsDist, y: 0, fixed: true, anchorKind: 'rock' },
        { id: 'a_opp_low', x: oppX, y: oppRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_tower_low', x: tx, y: towerRockY, fixed: true, anchorKind: 'rock' }
      );
      addTowerCliff(tx, towerTopY, 0, 0.48);

      // Extra mid pier on wide asymmetric spans (16m+)
      const midPierX = span >= 16 ? deckXs[Math.floor(panels / 2)] : null;
      if (midPierX !== null) {
        anchors.push({ id: 'a_asym_pier', x: midPierX, y: 2.5, fixed: true, anchorKind: 'rock' });
        addPierCliff(midPierX, 2.5, 0.6);
      }

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: heavyTrussH,
          chordMaterial: 'steel',
          webMaterial: 'steel',
          xBrace: true,
        }),
        { ax: tx, ay: towerTopY, bx: tx + side * bsDist, by: 0, material: 'cable' },
        { ax: oppX, ay: oppRockY, bx: oppX - side * 2, by: 0, material: 'steel' },
        { ax: tx, ay: towerRockY, bx: tx - side * 2, by: 0, material: 'steel' },
      ];
      if (midPierX !== null) {
        addPierBraces(midPierX, 2.5, 'steel');
      }
      // Radiating stay cables attach strictly to steel top chord (52 kN) so road deck (26 kN) stays safe under crosswind
      for (let step = 2; step <= span - 2; step += 2) {
        const targetX = tx - side * step;
        if (Math.hypot(targetX - tx, -heavyTrussH - towerTopY) <= 8.4) {
          specs.push({ ax: tx, ay: towerTopY, bx: targetX, by: -heavyTrussH, material: 'cable' });
        }
      }
      mountTag = towerOnRight ? `Pylon rechts (${Math.abs(towerTopY).toFixed(1)} m)` : `Pylon links (${Math.abs(towerTopY).toFixed(1)} m)`;
      hint = `Einzelpylon ${towerOnRight ? 'rechts' : 'links'}! Verankere das Rückhalteseil fest im Uferfels.`;
    } else if (arch === 'woodChallenge') {
      archLabel = 'Holz-Meister';
      availableMaterials = ['road', 'wood', 'cable'];
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftWoodRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightWoodRockY, fixed: true, anchorKind: 'rock' }
      );
      const midAnchorX = deckXs[Math.floor(panels / 2)];
      const midY = [1.75, 2.0, 2.25][(idx + chapter + biomeIdx) % 3];
      anchors.push({ id: 'a_wood_mid', x: midAnchorX, y: midY, fixed: true, anchorKind: 'rock' });
      addPierCliff(midAnchorX, midY, 0.55);

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.0,
          chordMaterial: 'wood',
          webMaterial: 'wood',
          xBrace: progChapter >= 4,
        }),
        { ax: -halfSpan, ay: leftWoodRockY, bx: -halfSpan + 2, by: 0, material: 'wood' },
        { ax: halfSpan, ay: rightWoodRockY, bx: halfSpan - 2, by: 0, material: 'wood' },
        { ax: midAnchorX, ay: midY, bx: midAnchorX, by: 0, material: 'wood' },
        { ax: midAnchorX, ay: midY, bx: midAnchorX - 2, by: 0, material: 'wood' },
        { ax: midAnchorX, ay: midY, bx: midAnchorX + 2, by: 0, material: 'wood' },
        { ax: -halfSpan, ay: leftWoodRockY, bx: midAnchorX, by: midY, material: 'cable' },
        { ax: halfSpan, ay: rightWoodRockY, bx: midAnchorX, by: midY, material: 'cable' },
      ];
      mountTag = `Holz-Stütze bei x=${midAnchorX}`;
      hint = 'Kein Stahl verfügbar! Nutze den versetzten Felssockel und Zugseile unter dem Holzdeck.';
    } else if (arch === 'triplePier') {
      archLabel = 'Dreipfeiler-Viadukt';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      // Pick 3 distinct interior deck nodes so pier spacing varies every single level!
      const p1Idx = 2 + (idx % 2);
      const p2Idx = Math.floor(panels / 2) + ((idx % 3) - 1);
      const p3Idx = panels - 2 - ((idx + 1) % 2);
      const rawIndices = Array.from(
        new Set([
          Math.max(1, Math.min(panels - 4, p1Idx)),
          Math.max(2, Math.min(panels - 3, p2Idx)),
          Math.max(3, Math.min(panels - 2, p3Idx)),
        ])
      ).sort((a, b) => a - b);
      // Guarantee at least 3 distinct well-spaced piers
      const pierIndices =
        rawIndices.length === 3 &&
        rawIndices[1] - rawIndices[0] >= 2 &&
        rawIndices[2] - rawIndices[1] >= 2
          ? rawIndices
          : [2, Math.floor(panels / 2), panels - 2];

      const pierYs = isBiomeFinale
        ? levelNum === 200
          ? [2.0, 2.5, 2.0]
          : levelNum === 300
            ? [2.0, 2.75, 2.25]
            : [1.5, 2.5, 1.5]
        : pierIndices.map((_, pi) => [1.5, 2.0, 2.5, 3.0][(idx + pi * 2 + chapter + biomeIdx) % 4]);

      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' }
      );
      pierIndices.forEach((dIdx, pi) => {
        const px = deckXs[dIdx];
        const py = pierYs[pi];
        anchors.push({ id: `a_p${pi + 1}`, x: px, y: py, fixed: true, anchorKind: 'rock' });
        addPierCliff(px, py, 0.62);
      });

      // Biome Grand Finales (L100, L200, L300) get twin pylons ON the outer piers for a legendary hybrid viaduct!
      const isFinale = isBiomeFinale;
      if (isFinale) {
        towerTopY = -5.5;
        const t1x = deckXs[pierIndices[0]];
        const t2x = deckXs[pierIndices[2]];
        anchors.push(
          { id: 'a_fin_t1', x: t1x, y: towerTopY, fixed: true, anchorKind: 'tower' },
          { id: 'a_fin_t2', x: t2x, y: towerTopY, fixed: true, anchorKind: 'tower' }
        );
        addTowerCliff(t1x, towerTopY, pierYs[0], 0.42);
        addTowerCliff(t2x, towerTopY, pierYs[2], 0.42);
      }

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: isFinale ? 3.0 : heavyTrussH,
          chordMaterial: 'steel',
          webMaterial: 'steel',
          xBrace: lateTier || isFinale,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      pierIndices.forEach((dIdx, pi) => {
        addPierBraces(deckXs[dIdx], pierYs[pi], 'steel');
      });
      if (isFinale) {
        const t1x = deckXs[pierIndices[0]];
        const t2x = deckXs[pierIndices[2]];
        for (const tx of [t1x, t2x]) {
          for (const dx of [-6, -4, -2, 2, 4, 6]) {
            const targetX = tx + dx;
            if (targetX >= -halfSpan && targetX <= halfSpan && Math.hypot(dx, -3.0 - towerTopY) <= 8.4) {
              specs.push({ ax: tx, ay: towerTopY, bx: targetX, by: -3.0, material: 'cable' });
            }
          }
        }
      }
      mountTag = isFinale
        ? levelNum === 200
          ? '28 m Wüsten-Viadukt'
          : levelNum === 300
            ? '28 m Urwald-Viadukt'
            : '28 m Mega-Viadukt'
        : `Pfeiler ${pierIndices.map((d) => deckXs[d]).join('/')}`;
      hint = isFinale
        ? levelNum === 200
          ? 'Das Wüsten-Weltwunder! Drei Pfeiler, zwei Pylone, Samum-Orkan & 4-Fahrzeug-Armada.'
          : levelNum === 300
            ? 'Die Krone des Urwalds! Drei Pfeiler, zwei Pylone, Monsunsturm & 4-Fahrzeug-Armada.'
            : 'Das Jahrhundertbauwerk! Drei Pfeiler, zwei Pylone, Sturm & 4-Fahrzeug-Armada.'
        : 'Versetzte Strompfeiler auf unterschiedlichen Höhen – passe jedes Feld individuell an.';
    } else if (arch === 'twinPier') {
      archLabel = 'Zwillingspfeiler';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      // Vary both spacing AND asymmetry AND pier elevations!
      const pLIdx = 2 + ((idx + biomeIdx) % Math.max(1, Math.floor(panels / 2) - 2));
      const pRIdx = panels - 2 - ((idx + 1 + biomeIdx) % Math.max(1, Math.floor(panels / 2) - 2));
      const pLX = deckXs[Math.min(pLIdx, Math.floor(panels / 2) - 1)];
      const pRX = deckXs[Math.max(pRIdx, Math.floor(panels / 2) + 1)];
      const pLY = [1.5, 1.75, 2.0, 2.5, 3.0][(idx + chapter + biomeIdx * 2) % 5];
      const pRY = [1.5, 1.75, 2.0, 2.5, 3.0][(idx * 3 + 2 + biomeIdx) % 5];

      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_pier_l', x: pLX, y: pLY, fixed: true, anchorKind: 'rock' },
        { id: 'a_pier_r', x: pRX, y: pRY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' }
      );
      addPierCliff(pLX, pLY, 0.62);
      addPierCliff(pRX, pRY, 0.62);

      const needSteel = hasHeavy || progChapter >= 4 || Math.max(leftRockY, rightRockY, pLY, pRY) > 1.8;
      const chordMat: MaterialType = needSteel ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: needSteel ? heavyTrussH : 2.0,
          chordMaterial: chordMat,
          webMaterial: hasHeavy || lateTier ? 'steel' : 'wood',
          xBrace: lateTier,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: chordMat },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: chordMat },
      ];
      addPierBraces(pLX, pLY, chordMat);
      addPierBraces(pRX, pRY, chordMat);
      mountTag = `Pfeiler ${pLX}/${pRX} m`;
      hint = 'Asymmetrische Pfeilerpositionen – das längere Feld benötigt mehr Versteifung.';
    } else if (arch === 'islandTower') {
      archLabel = 'Inselturm';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      // Shift the island pier and central pylon off-center!
      const centerSlot = Math.floor(panels / 2) + ((idx + biomeIdx) % 3 === 0 ? -1 : (idx + biomeIdx) % 3 === 1 ? 0 : 1);
      const safeSlot = Math.max(2, Math.min(panels - 2, centerSlot));
      const islandX = deckXs[safeSlot];
      const islandY = [1.5, 1.75, 2.0, 2.5, 3.0][(idx + offset + biomeIdx * 2) % 5];
      towerTopY = -([4.0, 4.5, 5.0, 5.5][(idx * 2 + chapter + biomeIdx) % 4]);

      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_mid_l', x: islandX - 1, y: islandY, fixed: true, anchorKind: 'rock' },
        { id: 'a_mid_r', x: islandX + 1, y: islandY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_tower_m', x: islandX, y: towerTopY, fixed: true, anchorKind: 'tower' }
      );
      addPierCliff(islandX, islandY, 1.45);
      addTowerCliff(islandX, towerTopY, islandY, 0.45);

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: heavyTrussH,
          chordMaterial: hasHeavy || progChapter >= 4 ? 'steel' : 'wood',
          webMaterial: hasHeavy || lateTier ? 'steel' : 'wood',
          xBrace: lateTier,
        }),
        { ax: islandX - 1, ay: islandY, bx: islandX - 2, by: 0, material: 'steel' },
        { ax: islandX - 1, ay: islandY, bx: islandX, by: 0, material: 'steel' },
        { ax: islandX + 1, ay: islandY, bx: islandX, by: 0, material: 'steel' },
        { ax: islandX + 1, ay: islandY, bx: islandX + 2, by: 0, material: 'steel' },
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      for (const dx of [-6, -4, 4, 6]) {
        const targetX = islandX + dx;
        if (targetX >= -halfSpan && targetX <= halfSpan && Math.hypot(dx, -towerTopY) <= 8.4) {
          specs.push({ ax: islandX, ay: towerTopY, bx: targetX, by: 0, material: 'cable' });
        }
      }
      mountTag = `Insel x=${islandX}, Turm ${Math.abs(towerTopY).toFixed(1)} m`;
      hint = 'Der Inselpfeiler steht versetzt – spanne Schrägseile über die längere Seite!';
    } else if (arch === 'suspension') {
      archLabel = 'Hängebrücke';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      // Vary left and right tower heights independently AND backstay distances!
      const tOpts = span >= 16 ? [4.0, 4.4, 4.8, 5.2, 5.5] : [3.8, 4.2, 4.5, 5.0, 5.5];
      const tLY = -(tOpts[(idx + chapter + biomeIdx) % 5]);
      const tRY = -(tOpts[(idx * 3 + 1 + biomeIdx * 2) % 5]);
      towerTopY = Math.min(tLY, tRY);
      const bsL = [2.0, 2.5, 3.0][(idx + biomeIdx) % 3];
      const bsR = [2.0, 2.5, 3.0][(idx + 1 + biomeIdx) % 3];

      anchors.push(
        { id: 'a_tower_l', x: -halfSpan, y: tLY, fixed: true, anchorKind: 'tower' },
        { id: 'a_bs_l', x: -halfSpan - bsL, y: 0, fixed: true, anchorKind: 'rock' },
        { id: 'a_tower_r', x: halfSpan, y: tRY, fixed: true, anchorKind: 'tower' },
        { id: 'a_bs_r', x: halfSpan + bsR, y: 0, fixed: true, anchorKind: 'rock' }
      );
      addTowerCliff(-halfSpan, tLY, 0, 0.45);
      addTowerCliff(halfSpan, tRY, 0, 0.45);

      // Extra twin-leg mid pier on huge late suspension spans (18m+) for zero-break heavy gravity truck convoys
      const addMid = span >= 18;
      const midX = deckXs[Math.floor(panels / 2)];
      if (addMid) {
        anchors.push(
          { id: 'a_susp_mid_l', x: midX - 1, y: 2.5, fixed: true, anchorKind: 'rock' },
          { id: 'a_susp_mid_r', x: midX + 1, y: 2.5, fixed: true, anchorKind: 'rock' }
        );
        addPierCliff(midX, 2.5, 1.45);
      }

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: heavyTrussH,
          chordMaterial: 'steel',
          webMaterial: 'steel',
          xBrace: lateTier || span >= 16 || hasHeavy,
        }),
        { ax: -halfSpan, ay: tLY, bx: -halfSpan - bsL, by: 0, material: 'cable' },
        { ax: halfSpan, ay: tRY, bx: halfSpan + bsR, by: 0, material: 'cable' },
      ];
      if (addMid) {
        specs.push(
          { ax: midX - 1, ay: 2.5, bx: midX - 2, by: 0, material: 'steel' },
          { ax: midX - 1, ay: 2.5, bx: midX, by: 0, material: 'steel' },
          { ax: midX + 1, ay: 2.5, bx: midX, by: 0, material: 'steel' },
          { ax: midX + 1, ay: 2.5, bx: midX + 2, by: 0, material: 'steel' }
        );
      }
      for (let step = 2; step <= Math.min(8, halfSpan - 1); step += 2) {
        if (Math.hypot(step, -tLY) <= 8.4) {
          specs.push({ ax: -halfSpan, ay: tLY, bx: -halfSpan + step, by: 0, material: 'cable' });
        }
        if (Math.hypot(step, -tRY) <= 8.4) {
          specs.push({ ax: halfSpan, ay: tRY, bx: halfSpan - step, by: 0, material: 'cable' });
        }
      }
      mountTag = tLY !== tRY ? `Türme ${Math.abs(tLY).toFixed(1)}/${Math.abs(tRY).toFixed(1)} m` : `Pylone ${Math.abs(tLY).toFixed(1)} m`;
      hint = 'Unterschiedlich hohe Pylone und Rückhalteanker – halte alle Zugseile symmetrisch straff!';
    } else if (arch === 'pier') {
      archLabel = 'Mittelpfeiler';
      availableMaterials = progChapter >= 3 ? ['road', 'wood', 'steel', 'cable'] : ['road', 'wood', 'steel'];
      // Offset the pier left/right across levels instead of always x=0!
      const pSlot = Math.max(2, Math.min(panels - 2, Math.floor(panels / 2) + (((idx + biomeIdx) % 3) - 1)));
      const pierX = deckXs[pSlot];
      const pierY = [1.5, 1.75, 2.0, 2.5, 3.0][(idx * 2 + chapter + biomeIdx * 2) % 5];

      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_pier', x: pierX, y: pierY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' }
      );
      addPierCliff(pierX, pierY, 0.65);

      const needSteel = hasHeavy || progChapter >= 3 || Math.max(leftRockY, rightRockY, pierY) > 1.8;
      const mat: MaterialType = needSteel ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: needSteel ? heavyTrussH : 2.0,
          chordMaterial: mat,
          webMaterial: hasHeavy || lateTier ? 'steel' : 'wood',
          xBrace: lateTier,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: mat },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: mat },
      ];
      addPierBraces(pierX, pierY, mat);
      mountTag = `Pfeiler x=${pierX}, y=${pierY.toFixed(1)}`;
      hint = 'Der versetzte Pfeiler teilt die Brücke ungleich – verstärke die längere Öffnung!';
    } else if (arch === 'convoy' || arch === 'steelHeavy') {
      archLabel = arch === 'convoy' ? 'Schwerlast-Konvoi' : 'Schwerlast-Träger';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' }
      );
      const useTwinHeavyPiers = span >= 20 && vehicleTypes.length >= 3;
      const addHeavyPier = !useTwinHeavyPiers && span >= 16;
      const midX = deckXs[Math.floor(panels / 2)];
      const hp1X = deckXs[Math.max(2, Math.floor(panels / 3))];
      const hp2X = deckXs[Math.min(panels - 2, Math.ceil((panels * 2) / 3))];
      const hp1Y = [1.75, 2.0, 2.25, 2.5, 3.0][(idx + chapter + biomeIdx) % 5];
      const hp2Y = [1.75, 2.0, 2.25, 2.5, 3.0][(idx * 2 + 1 + biomeIdx * 2) % 5];

      if (useTwinHeavyPiers) {
        anchors.push(
          { id: 'a_h_p1', x: hp1X, y: hp1Y, fixed: true, anchorKind: 'rock' },
          { id: 'a_h_p2', x: hp2X, y: hp2Y, fixed: true, anchorKind: 'rock' }
        );
        addPierCliff(hp1X, hp1Y, 0.68);
        addPierCliff(hp2X, hp2Y, 0.68);
      } else if (addHeavyPier) {
        const py = hp1Y;
        anchors.push({ id: 'a_h_pier', x: midX, y: py, fixed: true, anchorKind: 'rock' });
        addPierCliff(midX, py, 0.68);
      }

      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: extremeTier ? 3.0 : 2.5,
          chordMaterial: 'steel',
          webMaterial: 'steel',
          xBrace: lateTier,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      if (useTwinHeavyPiers) {
        addPierBraces(hp1X, hp1Y, 'steel');
        addPierBraces(hp2X, hp2Y, 'steel');
      } else if (addHeavyPier) {
        const py = anchors.find((a) => a.id === 'a_h_pier')!.y;
        addPierBraces(midX, py, 'steel');
      }
      mountTag = useTwinHeavyPiers
        ? `Schwerlast-Pfeiler ${hp1X}/${hp2X}`
        : `Fels ${leftRockY.toFixed(1)}/${rightRockY.toFixed(1)} m`;
      hint = 'Extreme Tonnage! Nur ein vollverstrebtes Stahl-Fachwerk hält diesem Konvoi stand.';
    } else if (arch === 'highSpeed') {
      archLabel = 'Schnellstraße';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' }
      );
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: heavyTrussH,
          chordMaterial: 'steel',
          webMaterial: 'steel',
          xBrace: progChapter >= 4,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      mountTag = `Fels ${leftRockY.toFixed(1)}/${rightRockY.toFixed(1)} m`;
      hint = 'Hohe Geschwindigkeit verlangt eine absolut biegesteife Fahrbahn ohne Durchhang.';
    } else if (arch === 'hydraulicLift' || arch === 'bascule' || arch === 'doubleLift' || arch === 'swing') {
      // Handled by dedicated physically-verified hydraulic template builder below
      archLabel = 'Hydraulikbrücke';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
    } else if (arch === 'uphill' || arch === 'downhill' || arch === 'splitHeight' || arch === 'mountainPass') {
      archLabel =
        arch === 'uphill'
          ? 'Steigung'
          : arch === 'downhill'
            ? 'Gefälle'
            : arch === 'splitHeight'
              ? 'Höhenversatz'
              : 'Gebirgsviadukt';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' }
      );
      const useTwinElevPiers = span >= 20 && hasHeavy;
      const useMidPier = !useTwinElevPiers && (arch === 'splitHeight' || arch === 'mountainPass' || span >= 16);
      const midX = deckXs[Math.floor(panels / 2)];
      const ep1X = deckXs[Math.max(2, Math.floor(panels / 3))];
      const ep2X = deckXs[Math.min(panels - 2, Math.ceil((panels * 2) / 3))];
      if (useTwinElevPiers) {
        anchors.push(
          { id: 'a_elev_p1', x: ep1X, y: 2.5, fixed: true, anchorKind: 'rock' },
          { id: 'a_elev_p2', x: ep2X, y: 2.5, fixed: true, anchorKind: 'rock' }
        );
        addPierCliff(ep1X, 2.5, 0.65);
        addPierCliff(ep2X, 2.5, 0.65);
      } else if (useMidPier) {
        anchors.push({ id: 'a_elev_mid', x: midX, y: 2.5, fixed: true, anchorKind: 'rock' });
        addPierCliff(midX, 2.5, 0.65);
      }
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: extremeTier || hasHeavy ? 2.6 : 2.2,
          chordMaterial: 'steel',
          webMaterial: 'steel',
          xBrace: true,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      if (useTwinElevPiers) {
        addPierBraces(ep1X, 2.5, 'steel');
        addPierBraces(ep2X, 2.5, 'steel');
      } else if (useMidPier) {
        addPierBraces(midX, 2.5, 'steel');
      }
      mountTag = archLabel;
      hint = 'Gleiche den Höhenunterschied mit einem stabilen, schräg geführten Fachwerk aus!';
    } else if (arch === 'deepValley' || arch === 'flood') {
      archLabel = arch === 'flood' ? 'Flutgebiet' : 'Tiefenschlucht';
      availableMaterials = ['road', 'wood', 'steel', 'cable'];
      const p1X = deckXs[Math.max(2, Math.floor(panels / 3))];
      const p2X = deckXs[Math.min(panels - 2, Math.ceil((panels * 2) / 3))];
      const pY =
        arch === 'flood'
          ? [1.75, 2.0, 2.25][(idx + biomeIdx) % 3]
          : [2.5, 2.8, 3.1][(idx + biomeIdx) % 3];
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' },
        { id: 'a_dv_p1', x: p1X, y: pY, fixed: true, anchorKind: 'rock' },
        { id: 'a_dv_p2', x: p2X, y: pY, fixed: true, anchorKind: 'rock' }
      );
      addPierCliff(p1X, pY, 0.65);
      addPierCliff(p2X, pY, 0.65);
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: 2.6,
          chordMaterial: 'steel',
          webMaterial: 'steel',
          xBrace: true,
        }),
        { ax: -halfSpan, ay: leftRockY, bx: -halfSpan + 2, by: 0, material: 'steel' },
        { ax: halfSpan, ay: rightRockY, bx: halfSpan - 2, by: 0, material: 'steel' },
      ];
      addPierBraces(p1X, pY, 'steel');
      addPierBraces(p2X, pY, 'steel');
      if (arch === 'deepValley') {
        towerTopY = -4.6;
        anchors.push(
          { id: 'a_dv_tl', x: p1X, y: towerTopY, fixed: true, anchorKind: 'tower' },
          { id: 'a_dv_tr', x: p2X, y: towerTopY, fixed: true, anchorKind: 'tower' }
        );
        addTowerCliff(p1X, towerTopY, pY, 0.42);
        addTowerCliff(p2X, towerTopY, pY, 0.42);
        specs.push(
          { ax: p1X, ay: towerTopY, bx: p1X - 4, by: 0, material: 'cable' },
          { ax: p1X, ay: towerTopY, bx: p1X + 4, by: 0, material: 'cable' },
          { ax: p2X, ay: towerTopY, bx: p2X - 4, by: 0, material: 'cable' },
          { ax: p2X, ay: towerTopY, bx: p2X + 4, by: 0, material: 'cable' }
        );
      }
      mountTag = arch === 'flood' ? 'Hochwasser-Stufe' : `Schlucht ${span} m`;
      hint =
        arch === 'flood'
          ? 'Der Wasserstand steigt während der Überfahrt – halte Fahrbahn & Pfeiler oberhalb der Flut!'
          : 'Große Tiefenschlucht mit zwei Pfeilern und Pylonseilen über dem Wasserfall.';
    } else {
      archLabel = 'Felsstreben';
      availableMaterials = progChapter >= 1 ? ['road', 'wood', 'steel'] : ['road', 'wood'];
      const needSteel = progChapter >= 2 || hasHeavy || Math.max(leftRockY, rightRockY) > 1.8;
      const lRY = needSteel ? leftRockY : leftWoodRockY;
      const rRY = needSteel ? rightRockY : rightWoodRockY;
      anchors.push(
        { id: 'a_left_low', x: -halfSpan, y: lRY, fixed: true, anchorKind: 'rock' },
        { id: 'a_right_low', x: halfSpan, y: rRY, fixed: true, anchorKind: 'rock' }
      );
      const mat: MaterialType = needSteel ? 'steel' : 'wood';
      specs = [
        ...createDeckTruss({
          startX: -halfSpan,
          endX: halfSpan,
          panels,
          height: needSteel && span >= 12 ? 2.4 : 2.0,
          chordMaterial: mat,
          webMaterial: hasHeavy || needSteel ? 'steel' : 'wood',
          xBrace: needSteel && (span >= 12 || progChapter >= 2),
        }),
        { ax: -halfSpan, ay: lRY, bx: -halfSpan + 2, by: 0, material: mat },
        { ax: halfSpan, ay: rRY, bx: halfSpan - 2, by: 0, material: mat },
      ];
      mountTag = `Fels ${lRY.toFixed(1)}/${rRY.toFixed(1)} m`;
      hint = 'Schräge Druckstreben an unterschiedlich tiefen Felsankern entlasten das Fachwerk.';
    }

    // Build hydraulic template when this level uses a real actuator mechanism
    const isHydraulic =
      arch === 'hydraulicLift' ||
      arch === 'bascule' ||
      arch === 'doubleLift' ||
      arch === 'swing';
    let hydraulicResult: HydraulicBuildResult | null = null;
    if (isHydraulic) {
      const cylForce = progChapter >= 9 ? 160000 : progChapter >= 8 ? 140000 : 120000;
      const dur = 1.15 + (offset % 3) * 0.15;
      const hydRockOpts = [1.75, 2.0, 2.25, 2.5, 2.75];
      const hydLRY = hydRockOpts[(idx * 3 + chapter + biomeIdx) % hydRockOpts.length];
      const hydRRY = hydRockOpts[(idx * 5 + 2 + chapter + biomeIdx) % hydRockOpts.length];
      if (arch === 'hydraulicLift') {
        hydraulicResult = buildHydraulicLiftBridge({
          halfSpan,
          liftHalfW: halfSpan >= 8 ? ((idx + biomeIdx) % 2 === 0 ? 3 : 2) : halfSpan >= 7 ? 3 : 2,
          liftDrop: 1.35 + (offset % 2) * 0.35,
          cylinderMaxForce: cylForce,
          liftDuration: dur,
          heavy: progChapter >= 8,
          leftRockY: hydLRY,
          rightRockY: hydRRY,
        });
      } else if (arch === 'bascule') {
        hydraulicResult = buildBasculeBridge({
          halfSpan,
          leafLength: 4.0,
          openAngleDeg: 18 + (offset % 3) * 4,
          cylinderMaxForce: cylForce,
          duration: dur,
          heavy: progChapter >= 8,
          side: (idx + biomeIdx) % 2 === 0 ? 'left' : 'right',
          oppRockY: hydLRY,
        });
      } else if (arch === 'doubleLift') {
        hydraulicResult = buildDoubleLiftBridge({
          halfSpan,
          openAngleDeg: 16 + (offset % 2) * 5,
          cylinderMaxForce: cylForce,
          duration: dur,
        });
      } else {
        hydraulicResult = buildSwingBridge({
          halfSpan,
          tiltDeg: 11 + (offset % 3) * 2,
          cylinderMaxForce: cylForce,
          duration: dur,
        });
      }
      // Replace anchors & attach hydraulic piers/towers
      anchors.length = 0;
      anchors.push(...hydraulicResult.anchors);
      for (const pp of hydraulicResult.pierPositions) {
        addPierCliff(pp.x, pp.y, pp.halfWidth);
      }
      for (const tp of hydraulicResult.towerPositions) {
        addTowerCliff(tp.x, tp.topY, tp.baseY, tp.halfW);
      }
      archLabel = hydraulicResult.archLabel;
      mountTag = hydraulicResult.mountTag;
      hint = hydraulicResult.hint;
    }

    const solution = hydraulicResult ? hydraulicResult.solution : buildBlueprint(anchors, specs);
    const solutionCost = calculateBridgeCost(solution);
    // Drastically tighter budget headroom as levels climb (1.28x in Ch0 -> 1.04x in Ch9 -> 1.03x on Finales!)
    const headroom =
      isBiomeFinale
        ? 1.03
        : isHydraulic
          ? 1.12
          : [1.28, 1.22, 1.18, 1.14, 1.11, 1.09, 1.07, 1.06, 1.05, 1.04][progChapter] ?? 1.04;
    const budget = Math.ceil((solutionCost * headroom) / 100) * 100;

    // Spawn vehicles queued along left approach road with drastic progressive weight scaling
    const speedScale = arch === 'highSpeed' ? 1.5 : 0.98 + (offset % 3) * 0.05;
    const baseDelay = isHydraulic ? 1.35 : 0;
    const vehicles: VehicleSpec[] = [];
    let cursorX = -(halfSpan + 3.2);
    vehicleTypes.forEach((vt, vi) => {
      if (vi > 0) {
        cursorX -= vt === 'truck' ? 4.5 : 3.4;
      }
      vehicles.push(
        makeVehicle(`v${vi + 1}`, vt, cursorX, goalX, rng, speedScale, baseDelay + vi * 0.9, massScale)
      );
    });

    const totalTons = (vehicles.reduce((s, v) => s + v.mass, 0) / 1000).toFixed(1).replace('.', ',');

    const minY = Math.min(towerTopY < 0 ? towerTopY - 1.5 : -5.5, -(heavyTrussH + 3.2));

    // =====================================================================
    // UNIQUE PER-LEVEL SPECIAL FEATURES (Landmarks, Wind, Slopes, Vessels,
    // Pre-built Ruins, Ice, Heavy Gravity, Stars, Sky Moods, Mountain Seeds)
    // =====================================================================
    const mountainSeed = levelNum * 73 + chapter * 19 + 11;
    let skyMood = SKY_MOODS[(levelNum * 2 + chapter) % SKY_MOODS.length];
    if (levelNum === 100) {
      skyMood = 'storm';
    } else if (isBiomeFinale) {
      const targetMood: SkyMood = season === 'desert' ? 'dawn' : 'storm';
      skyMood = targetMood === prevSkyMood ? 'golden' : targetMood;
    } else if (skyMood === prevSkyMood) {
      skyMood = SKY_MOODS[(SKY_MOODS.indexOf(skyMood) + 1) % SKY_MOODS.length];
    }
    prevSkyMood = skyMood;

    const waterList = WATER_DECORS[season];
    const waterDecor = waterList[(levelNum + offset) % waterList.length];

    const pool = SEASON_LANDMARKS[season];
    const lmA = pool[(idx * 3 + chapter) % pool.length];
    let lmB = pool[(idx * 5 + 2 + chapter) % pool.length];
    if (lmB === lmA) lmB = pool[(idx * 5 + 3) % pool.length];

    const landmarks: LevelLandmark[] = [
      {
        kind: lmA,
        side: lmA === 'waterfall' || lmA === 'rockArch' || lmA === 'dam' ? 'center' : lmA === 'balloon' ? 'sky' : lmA === 'sunkenShip' || lmA === 'iceberg' ? 'water' : 'left',
        offsetX: lmA === 'waterfall' ? (isBiomeFinale ? 4.0 : 0) : lmA === 'rockArch' || lmA === 'dam' || lmA === 'balloon' || lmA === 'sunkenShip' || lmA === 'iceberg' ? 0 : -3.4,
        offsetY: lmA === 'waterfall' ? -0.4 : lmA === 'balloon' ? -0.4 : 0,
        scale: lmA === 'balloon' ? 0.8 : 0.92 + (idx % 3) * 0.08,
      },
      {
        kind: lmB,
        side: lmB === 'waterfall' || lmB === 'rockArch' || lmB === 'dam' ? 'center' : lmB === 'balloon' ? 'sky' : lmB === 'sunkenShip' || lmB === 'iceberg' ? 'water' : 'right',
        offsetX: lmB === 'cabin' || lmB === 'castle' || lmB === 'lighthouse' || lmB === 'pyramid' || lmB === 'temple' || lmB === 'mesa' || lmB === 'oasis' || lmB === 'solarTower' || lmB === 'stiltHut' || lmB === 'palmGrove' ? 2.2 : lmB === 'sunkenShip' ? 2.4 : 0,
        offsetY: lmB === 'waterfall' ? -1.8 : lmB === 'balloon' ? -0.6 : 0,
        scale: lmB === 'balloon' ? 0.72 : 0.9 + ((idx + 1) % 3) * 0.08,
      },
    ];

    const hasInteriorPier = anchors.some((a) => Math.abs(a.x) < halfSpan - 0.1 && a.y > 0.4);
    const hasTowerAnchor = anchors.some((a) => a.anchorKind === 'tower');
    const isElevArchetype =
      arch === 'uphill' ||
      arch === 'downhill' ||
      arch === 'splitHeight' ||
      arch === 'mountainPass';
    const isDeepCanyon = arch === 'deepValley';
    // Allow progressive elevation differences across nearly all non-hydraulic archetypes
    // (pure cable-stayed single-tower / suspension decks stay level unless deepValley)
    const canSlope =
      !isHydraulic &&
      arch !== 'woodChallenge' &&
      arch !== 'asymmetricTower' &&
      arch !== 'suspension' &&
      arch !== 'islandTower' &&
      (!hasTowerAnchor || isElevArchetype || isDeepCanyon || isBiomeFinale);

    let specialPick = SPECIAL_ROTATION[(idx * 3 + Math.floor(idx / 4) + chapter) % SPECIAL_ROTATION.length];
    if (specialPick === 'slope' && !canSlope) specialPick = 'stars';
    if (specialPick === 'ice' && season !== 'winter') specialPick = 'clearance';
    if (isBiomeFinale) specialPick = 'wind';

    // Avoid repeating the exact same twist tag on consecutive levels
    const tentativeTag =
      specialPick === 'wind'
        ? (levelNum % 2 === 0 ? 'Rückenwind' : 'Gegenwind')
        : specialPick === 'clearance'
          ? (season === 'winter' ? 'Fährpassage' : arch === 'steelHeavy' || progChapter === 4 ? 'Frachtschiff' : offset % 3 === 0 ? 'Fährpassage' : 'Segelboot')
          : specialPick === 'ruin'
            ? 'Ruine'
            : specialPick === 'slope'
              ? (levelNum % 2 === 0 ? 'Steigung' : 'Gefälle')
              : specialPick === 'gravity'
                ? (progChapter >= 5 ? 'Schwerfeld' : 'Aufwind')
                : specialPick === 'ice'
                  ? 'Eisglätte'
                  : 'Sterne';
    if (!isBiomeFinale && prevSpecialTag && tentativeTag.includes(prevSpecialTag)) {
      specialPick = specialPick === 'stars' ? 'clearance' : specialPick === 'clearance' ? 'gravity' : 'stars';
    }

    let wind: WindConfig | undefined;
    let clearanceZone: ClearanceZone | undefined;
    let starterBlueprint: BlueprintData | undefined;
    let bonusStars: BonusStar[] | undefined;
    let gravityScale: number | undefined;
    let iceSurface: boolean | undefined;
    let elevation: LevelElevation | undefined;
    let waterConfig: DynamicWaterConfig | undefined;
    let effectiveWaterLevel = waterLevel;
    let specialBadge: SpecialBadge;
    let specialTag: string;

    const applyElevationShift = (
      leftY: number,
      rightY: number,
      profile: LevelElevation['profile']
    ) => {
      const rLeftY = Math.round(leftY * 100) / 100;
      const rRightY = Math.round(rightY * 100) / 100;
      elevation = { leftY: rLeftY, rightY: rRightY, profile };
      const dyAt = (x: number) => {
        const t = Math.max(0, Math.min(1, (x + halfSpan) / span));
        return rLeftY + (rRightY - rLeftY) * t;
      };
      for (const a of anchors) {
        a.y = Math.round((a.y + dyAt(a.x)) * 100) / 100;
      }
      for (const n of solution.nodes) {
        if (n.x < -halfSpan - 0.05) {
          n.y = Math.round((n.y + rLeftY) * 100) / 100;
        } else if (n.x <= halfSpan + 0.05) {
          n.y = Math.round((n.y + dyAt(n.x)) * 100) / 100;
        } else {
          n.y = Math.round((n.y + rRightY) * 100) / 100;
        }
      }
      // Shift interior pier and tower polygons cleanly beneath shifted anchors
      for (const c of cliffs) {
        if (c.kind === 'pier') {
          const cx = (c.points[0].x + c.points[1].x) * 0.5;
          const dy = dyAt(cx);
          c.points[0].y += dy;
          c.points[1].y += dy;
        } else if (c.kind === 'tower') {
          const cx = (c.points[0].x + c.points[1].x) * 0.5;
          const dy = dyAt(cx);
          for (const pt of c.points) {
            pt.y += dy;
          }
        }
      }
      const lCliff = cliffs.find((c) => c.kind === 'left');
      if (lCliff) {
        lCliff.points[0].y += rLeftY;
        lCliff.points[1].y += rLeftY;
        lCliff.points[2].y += rLeftY;
      }
      const rCliff = cliffs.find((c) => c.kind === 'right');
      if (rCliff) {
        rCliff.points[0].y += rRightY;
        rCliff.points[1].y += rRightY;
        rCliff.points[rCliff.points.length - 1].y += rRightY;
      }
      for (const seg of terrainSegments) {
        if (seg.x2 <= -halfSpan + 0.1) {
          seg.y1 += rLeftY;
          seg.y2 += rLeftY;
        } else if (seg.x1 >= halfSpan - 0.1 && seg.x2 >= halfSpan - 0.1) {
          seg.y1 += rRightY;
          seg.y2 += rRightY;
        } else if (seg.x1 > -halfSpan + 0.1 && seg.x2 < halfSpan - 0.1) {
          const mid = (seg.x1 + seg.x2) * 0.5;
          const dy = dyAt(mid);
          seg.y1 += dy;
          seg.y2 += dy;
        }
      }
      // Keep water strictly below the lowest deck point with generous canyon clearance
      const lowestRoadY = Math.max(rLeftY, rRightY);
      const minClearWater = lowestRoadY + (isDeepCanyon ? 4.4 : 3.2);
      if (effectiveWaterLevel < minClearWater) {
        effectiveWaterLevel = Math.round(minClearWater * 10) / 10;
      }
    };

    // Helper: compute chapter-scaled max safe slope magnitude (capped at 24% grade so trucks never stall!)
    const maxSafeDelta = (preferred: number) => Math.round(Math.min(preferred, span * 0.23) * 100) / 100;

    // Progressive chapter height-delta curve: 0.7m (Ch0) -> 5.0m (Ch9)
    const chapterElevBase = [0.75, 1.15, 1.6, 2.05, 2.5, 3.1, 3.4, 3.8, 4.3, 4.9][progChapter] ?? 4.9;
    const chapterElevSpread = (offset % 3) * 0.28 + (idx % 2 === 0 ? 0.15 : 0);

    if (isHydraulic && hydraulicResult) {
      specialBadge = {
        label: archLabel,
        kind: 'hydraulic',
      };
      specialTag = archLabel;
      if (progChapter >= 8 && offset % 2 === 0) {
        waterConfig = {
          mode: 'lock',
          baseLevel: effectiveWaterLevel,
          targetLevel: Math.max(2.6, effectiveWaterLevel - 1.2),
          startTime: 0.4,
          duration: 5.5,
          currentForce: 0.85,
          lockWalls: { leftX: -halfSpan + 1.2, rightX: halfSpan - 1.2 },
          label: 'Schleusenpegel',
        };
      }
    } else if (isElevArchetype) {
      const mag = maxSafeDelta(
        arch === 'splitHeight'
          ? chapterElevBase + 0.35 + chapterElevSpread * 0.6
          : arch === 'mountainPass'
            ? chapterElevBase + 0.55 + chapterElevSpread * 0.5
            : chapterElevBase + chapterElevSpread
      );
      const goUp = arch === 'uphill' ? true : arch === 'downhill' ? false : idx % 2 === 0;
      const halfM = Math.round(mag * 0.5 * 100) / 100;
      const leftY = goUp ? halfM : -halfM;
      const rightY = goUp ? -halfM : halfM;
      applyElevationShift(
        leftY,
        rightY,
        arch === 'uphill'
          ? 'uphill'
          : arch === 'downhill'
            ? 'downhill'
            : arch === 'mountainPass'
              ? 'mountainPass'
              : 'splitHeight'
      );
      specialBadge = {
        label: `${goUp ? 'Steigung' : 'Gefälle'} ${Math.abs(rightY - leftY).toFixed(1).replace('.', ',')} m`,
        kind: arch === 'mountainPass' ? 'viaduct' : 'slope',
      };
      specialTag = archLabel;
    } else if (arch === 'flood') {
      const rise = 1.6 + (progChapter >= 9 ? 0.5 : 0);
      waterConfig = {
        mode: offset % 2 === 0 ? 'flood' : 'lock',
        baseLevel: effectiveWaterLevel,
        targetLevel: Math.max(2.4, effectiveWaterLevel - rise),
        startTime: 0.3,
        duration: 6.0,
        currentForce: 1.45,
        lockWalls: offset % 2 === 1 ? { leftX: -halfSpan + 1.0, rightX: halfSpan - 1.0 } : undefined,
        label: offset % 2 === 0 ? (season === 'desert' ? 'Wadi-Flut' : season === 'jungle' ? 'Monsunflut' : 'Hochwasser') : 'Schleusenkammer',
      };
      specialBadge = {
        label: offset % 2 === 0 ? `Flut +${rise.toFixed(1).replace('.', ',')} m` : 'Schleusenbrücke',
        kind: offset % 2 === 0 ? 'flood' : 'lock',
      };
      specialTag = offset % 2 === 0 ? 'Flutgebiet' : 'Schleuse';
    } else if (specialPick === 'wind' || isBiomeFinale) {
      const dir = levelNum % 2 === 0 ? 1 : -1;
      const strength = Math.min(4.8, 1.8 + progChapter * 0.34);
      wind = {
        force: Math.round(dir * strength * 10) / 10,
        gustAmp: 1.1 + progChapter * 0.14,
        gustPeriod: Math.max(2.0, 3.6 - progChapter * 0.15),
        label:
          season === 'desert' && strength >= 3.0
            ? 'Samum-Böen'
            : strength >= 3.5
              ? 'Orkanböen'
              : dir > 0
                ? 'Rückenwind'
                : 'Gegenwind',
      };
      landmarks.push({ kind: 'windsock', side: 'left', offsetX: 0.9, scale: 0.9 });
      specialBadge = {
        label: isBiomeFinale
          ? levelNum === 200
            ? 'Wüsten-Finale · Samum'
            : levelNum === 300
              ? 'Dschungel-Finale · Monsun'
              : 'Finale · Orkan'
          : wind.label,
        kind: 'wind',
      };
      specialTag = wind.label;
      if (isBiomeFinale) {
        // Grand Finale: dramatic multi-elevation mega-viaduct + flood + wind + heavy gravity!
        applyElevationShift(1.5, -1.7, 'splitHeight');
        gravityScale = 1.12;
        waterConfig = {
          mode: 'flood',
          baseLevel: effectiveWaterLevel,
          targetLevel: Math.max(3.6, effectiveWaterLevel - 1.6),
          startTime: 0.5,
          duration: 8.5,
          currentForce: 1.8,
          label:
            levelNum === 200
              ? 'Wadi-Sturzflut'
              : levelNum === 300
                ? 'Monsun-Jahrhundertflut'
                : 'Jahrhundertflut',
        };
      }
    } else if (specialPick === 'clearance') {
      const kind: ClearanceZone['kind'] =
        season === 'winter'
          ? 'ferry'
          : arch === 'steelHeavy' || progChapter === 4
            ? 'ship'
            : offset % 3 === 0
              ? 'ferry'
              : 'boat';
      clearanceZone = {
        x: 0,
        y: effectiveWaterLevel,
        width: Math.min(span - 3, kind === 'ship' ? 7.6 : 6.2),
        height: 2.35,
        kind,
        label: kind === 'ship' ? 'Frachtschiff' : kind === 'ferry' ? 'Fährpassage' : 'Segelboot',
      };
      specialBadge = { label: clearanceZone.label, kind: 'ship' };
      specialTag = clearanceZone.label;
    } else if (specialPick === 'ruin') {
      specialBadge = { label: 'Ruine reparieren', kind: 'ruin' };
      specialTag = 'Ruine';
    } else if (specialPick === 'slope' && canSlope) {
      const mag = maxSafeDelta(chapterElevBase * 0.85 + chapterElevSpread * 0.55);
      const goUp = levelNum % 2 === 0;
      const halfM = Math.round(mag * 0.5 * 100) / 100;
      applyElevationShift(goUp ? halfM : -halfM, goUp ? -halfM : halfM, goUp ? 'uphill' : 'downhill');
      specialBadge = {
        label: `${goUp ? 'Steigung' : 'Gefälle'} ${mag.toFixed(1).replace('.', ',')} m`,
        kind: 'slope',
      };
      specialTag = goUp ? 'Steigung' : 'Gefälle';
    } else if (specialPick === 'gravity') {
      if (progChapter >= 5) {
        gravityScale = Math.round((1.08 + (progChapter - 5) * 0.02) * 100) / 100;
        specialBadge = { label: `Schwerfeld (${gravityScale.toFixed(2).replace('.', ',')}g)`, kind: 'gravity' };
        specialTag = 'Schwerfeld';
      } else {
        gravityScale = 0.82;
        specialBadge = { label: 'Aufwind (0,8g)', kind: 'gravity' };
        specialTag = 'Aufwind';
      }
    } else if (specialPick === 'ice') {
      iceSurface = true;
      specialBadge = { label: 'Eisglätte', kind: 'ice' };
      specialTag = 'Eisglätte';
    } else {
      const starCount = span >= 16 ? 3 : 2;
      specialBadge = { label: `${starCount} Bonussterne`, kind: 'stars' };
      specialTag = `${starCount} Sterne`;
    }
    prevSpecialTag = specialTag;

    // Progressive ambient elevation variation on eligible non-elevation, non-hydraulic levels
    // so height differences visibly grow across the ENTIRE campaign (not only in Chapter 5!)
    if (!elevation && canSlope && !isBiomeFinale && !isHydraulic) {
      const shouldAddRelief = isDeepCanyon || (progChapter >= 1 && (idx + chapter) % 2 === 0);
      if (shouldAddRelief) {
        const mag = maxSafeDelta(
          isDeepCanyon
            ? chapterElevBase * 0.85
            : Math.max(0.6, chapterElevBase * (0.48 + (offset % 3) * 0.14))
        );
        if (mag >= 0.55) {
          const goUp = (idx + offset) % 2 === 0;
          const halfM = Math.round(mag * 0.5 * 100) / 100;
          applyElevationShift(
            goUp ? halfM : -halfM,
            goUp ? -halfM : halfM,
            isDeepCanyon ? 'deepValley' : goUp ? 'uphill' : 'downhill'
          );
          if (clearanceZone) {
            clearanceZone.y = effectiveWaterLevel;
          }
        }
      }
    }

    // For deepValley, add a dramatic waterfall backdrop and ensure deep canyon floor visual contrast
    if (isDeepCanyon && !landmarks.some((l) => l.kind === 'waterfall')) {
      landmarks.push({ kind: 'waterfall', side: 'center', offsetX: 0, offsetY: -1.4, scale: 1.1 });
    }

    // Generate creative, unusual bonus stars (high apexes, canyon bottoms, behind climbs,
    // between elevation tiers, near hydraulic platforms) across ~70% of all levels!
    const leftBaseY = elevation?.leftY ?? 0;
    const rightBaseY = elevation?.rightY ?? 0;
    const wantStars =
      specialPick === 'stars' ||
      isHydraulic ||
      isElevArchetype ||
      isDeepCanyon ||
      isBiomeFinale ||
      (progChapter >= 2 && idx % 3 !== 1);
    if (wantStars) {
      const starCount =
        isBiomeFinale
          ? 3
          : specialPick === 'stars'
            ? span >= 16
              ? 3
              : 2
            : progChapter >= 7 || isDeepCanyon
              ? 2
              : 1 + (offset % 2);
      bonusStars = generateCreativeBonusStars({
        halfSpan,
        leftY: leftBaseY,
        rightY: rightBaseY,
        waterLevel: waterConfig ? Math.min(effectiveWaterLevel, waterConfig.targetLevel) : effectiveWaterLevel,
        towerTopY: towerTopY + Math.min(leftBaseY, rightBaseY),
        chapter: progChapter,
        seed: levelNum * 17 + chapter * 7,
        count: starCount,
        isHydraulic,
        archetype: arch,
      });
    }

    // Lock pre-placed actuators on hydraulic bridges and include them in starterBlueprint
    const preplacedHydraulics: HydraulicActuatorDef[] | undefined =
      isHydraulic && hydraulicResult?.hydraulics && hydraulicResult.hydraulics.length > 0
        ? hydraulicResult.hydraulics.map((h) => ({ ...h, locked: true }))
        : undefined;

    // Assign strategic hydraulic policy across the campaign:
    // - Early chapters (1-2): classic pure bridges ('disabled'), rare optional showcase
    // - Mid chapters: mix of 'disabled', 'optional', 'limited' (max 1-2) and 'preplaced'
    // - Late chapters: combined 'preplaced', 'required' (+1 extra cylinder), 'puzzle', 'limited', 'optional'
    let hydraulicMode: HydraulicMode = 'disabled';
    let hydraulicEnabled = false;
    let hydraulicRequired = false;
    let hydraulicPlacementAllowed = false;
    let maxHydraulicCylinders = 0;

    if (isHydraulic && preplacedHydraulics) {
      hydraulicEnabled = true;
      hydraulicRequired = true;
      if (arch === 'swing' || (arch === 'doubleLift' && progChapter >= 8 && idx % 2 === 1)) {
        hydraulicMode = 'puzzle';
        hydraulicPlacementAllowed = false;
        maxHydraulicCylinders = 0;
      } else if (progChapter >= 7 && idx % 2 === 0) {
        hydraulicMode = 'required';
        hydraulicPlacementAllowed = true;
        maxHydraulicCylinders = 1;
      } else {
        hydraulicMode = 'preplaced';
        hydraulicPlacementAllowed = false;
        maxHydraulicCylinders = 0;
      }
    } else if (isBiomeFinale) {
      hydraulicMode = 'limited';
      hydraulicEnabled = true;
      hydraulicRequired = false;
      hydraulicPlacementAllowed = true;
      maxHydraulicCylinders = 2;
    } else if (progChapter <= 1) {
      hydraulicMode = 'disabled';
      hydraulicEnabled = false;
      hydraulicRequired = false;
      hydraulicPlacementAllowed = false;
      maxHydraulicCylinders = 0;
    } else if (
      arch !== 'woodChallenge' &&
      (idx % 5 === 3 || (progChapter >= 7 && idx % 6 === 0))
    ) {
      hydraulicMode = 'limited';
      hydraulicEnabled = true;
      hydraulicRequired = false;
      hydraulicPlacementAllowed = true;
      maxHydraulicCylinders = progChapter < 6 ? 1 : 2;
    } else if (
      arch !== 'woodChallenge' &&
      (idx % 3 === 1 ||
        arch === 'pier' ||
        arch === 'twinPier' ||
        arch === 'uphill' ||
        arch === 'downhill' ||
        arch === 'splitHeight' ||
        arch === 'deepValley')
    ) {
      hydraulicMode = 'optional';
      hydraulicEnabled = true;
      hydraulicRequired = false;
      hydraulicPlacementAllowed = true;
      maxHydraulicCylinders = 2;
    }

    // For hydraulic bridges, preserve the full working hydraulic assembly in starterBlueprint so players
    // can immediately test or reinforce the movable mechanism without missing nodes!
    if (isHydraulic && hydraulicResult) {
      starterBlueprint = {
        nodes: solution.nodes.map((n) => ({ ...n })),
        members: solution.members.map((m) => ({ ...m, locked: Boolean(m.movable) })),
        ...(preplacedHydraulics ? { hydraulics: preplacedHydraulics.map((h) => ({ ...h })) } : {}),
      };
    } else {
      let starterPattern: StarterPattern =
        specialPick === 'ruin'
          ? 'ruinAbutments'
          : isBiomeFinale
            ? 'pierStruts'
            : STARTER_PATTERNS[(idx * 3 + offset) % STARTER_PATTERNS.length];

      const hasCable = solution.members.some((m) => m.material === 'cable');
      if (starterPattern === 'cableHarp' && !hasCable) starterPattern = 'zigzagTower';
      if (starterPattern === 'pierStruts' && !hasInteriorPier) starterPattern = 'archStub';
      if (starterPattern === prevStarterPattern) {
        const candidates = STARTER_PATTERNS.filter(
          (p) =>
            p !== prevStarterPattern &&
            (p !== 'cableHarp' || hasCable) &&
            (p !== 'pierStruts' || hasInteriorPier)
        );
        starterPattern = candidates[(idx + chapter) % candidates.length] ?? 'empty';
      }
      prevStarterPattern = starterPattern;
      starterBlueprint = extractStarterBlueprint(starterPattern, solution, anchors, halfSpan);
    }

    // Explicitly populate vehicle startY & goalY from real terrain segments
    for (const v of vehicles) {
      v.startY = sampleTerrainY(terrainSegments, v.startX, leftBaseY);
      v.goalY = sampleTerrainY(terrainSegments, v.goalX, rightBaseY);
    }

    // Re-check cost after any slope adjustment and enforce tight headroom
    const finalSolutionCost = calculateBridgeCost(solution);
    const finalBudget = Math.max(budget, Math.ceil((finalSolutionCost * headroom) / 100) * 100);

    // Position BOTH left & right trees accurately on their true elevated cliff surfaces
    const levelTrees = buildTrees(halfSpan, rng).map((t) => {
      if (t.x <= -halfSpan) return { ...t, y: leftBaseY };
      if (t.x >= halfSpan) return { ...t, y: rightBaseY };
      return t;
    });

    if (elevation) {
      const rLm = landmarks.find((l) => l.side === 'right');
      if (rLm && (rLm.offsetX ?? 0) < 2.2) rLm.offsetX = 2.6;
    }

    // Expand bounds & buildBounds dynamically so every elevation peak, deep canyon,
    // tower top, AND bonus star fits comfortably inside the buildable & visible area!
    const expanded = expandBoundsForLevel({
      bounds: {
        minX: -(halfSpan + 6.8),
        maxX: halfSpan + 6.8,
        minY: Math.min(-6.0, minY - (Math.min(leftBaseY, rightBaseY) < 0 ? 1.5 : 0)),
        maxY: effectiveWaterLevel + 2.0,
      },
      buildBounds: {
        minX: -(halfSpan + 3.4),
        maxX: halfSpan + 3.4,
        minY: Math.min(-5.6, minY + 0.3),
        maxY: Math.max(4.4, effectiveWaterLevel - 0.3),
      },
      anchors,
      bonusStars,
      leftY: leftBaseY,
      rightY: rightBaseY,
      waterLevel: effectiveWaterLevel,
    });

    const elevDelta = Math.abs(rightBaseY - leftBaseY);
    const elevTag = elevDelta >= 1.2 ? ` · ΔH ${elevDelta.toFixed(1).replace('.', ',')} m` : '';

    const draftLevel: LevelDef = {
      id: `level_${levelNum}`,
      index: idx,
      levelNumber: levelNum,
      season,
      name: EXTRA_NAMES[idx - 6] ?? `Bauabschnitt ${levelNum}`,
      subtitle: `${span} m · ${totalTons} t${elevTag} · ${mountTag || archLabel} · ${specialTag}`,
      archetype: arch,
      difficulty: Math.min(10, progChapter + 1),
      taskDescription: hint,
      budget: finalBudget,
      availableMaterials,
      waterLevel: effectiveWaterLevel,
      bounds: expanded.bounds,
      buildBounds: expanded.buildBounds,
      goalX,
      goalY: rightBaseY,
      cliffs,
      terrainSegments,
      anchors,
      trees: levelTrees,
      vehicles,
      solution,
      hint,
      specialBadge,
      elevation,
      wind,
      gravityScale,
      iceSurface,
      starterBlueprint,
      clearanceZone,
      landmarks,
      mountainSeed,
      skyMood,
      waterDecor,
      bonusStars,
      hydraulics: preplacedHydraulics,
      preplacedHydraulics,
      hydraulicMode,
      hydraulicEnabled,
      hydraulicRequired,
      hydraulicPlacementAllowed,
      maxHydraulicCylinders,
      pivots: hydraulicResult?.pivots,
      movableDecks: hydraulicResult?.movableDecks,
      waterConfig,
    };

    // Apply structured dynamic difficulty tier while respecting smooth progression
    const metrics = computeLevelDifficultyMetrics(draftLevel);
    draftLevel.difficulty = Math.max(1, Math.min(10, Math.round(metrics.tier * 0.6 + (progChapter + 1) * 0.4)));
    levels.push(draftLevel);
  }

  return levels;
}
