export type MaterialType = 'road' | 'wood' | 'steel' | 'cable';

export type HydraulicToolType = 'hydraulic' | 'hydraulicSupport';

export type ToolType = MaterialType | HydraulicToolType | 'erase' | 'move';

export type GameScreen = 'title' | 'playing' | 'paused' | 'victory' | 'failed';

export type PlayMode = 'build' | 'simulating';

export type VehicleType = 'car' | 'suv' | 'van' | 'truck';

export interface Vec2 {
  x: number;
  y: number;
}

export interface NodeData {
  id: string;
  x: number;
  y: number;
  fixed: boolean;
  /** Optional anchor styling category for cliff/tower/pier pins */
  anchorKind?: 'road' | 'rock' | 'tower';
  /** Optional pivot/hinge designation for movable bridge structures */
  isPivot?: boolean;
  /** Optional extra nodal mass (kg) e.g. for hydraulic counterweights */
  extraMass?: number;
  /** Optional vertical guide rail X lock for vertical-lift hydraulic towers */
  guideX?: number;
}

export interface MemberData {
  id: string;
  a: string;
  b: string;
  material: MaterialType;
  /** Pre-placed locked structural piece belonging to the level */
  locked?: boolean;
  /** True when member belongs to a hydraulically movable deck/leaf */
  movable?: boolean;
}

export interface BlueprintData {
  nodes: NodeData[];
  members: MemberData[];
  /** Optional player-placed or starter hydraulic cylinders/supports */
  hydraulics?: HydraulicActuatorDef[];
}

export interface VehicleSpec {
  id: string;
  type: VehicleType;
  label: string;
  startX: number;
  /** Optional explicit start ground elevation (defaults to terrain surface at startX) */
  startY?: number;
  /** Target x coordinate on right cliff to complete crossing */
  goalX: number;
  /** Optional explicit goal ground elevation (defaults to terrain surface at goalX) */
  goalY?: number;
  mass: number;
  wheelBase: number;
  wheelRadius: number;
  bodyHeight: number;
  bodyWidth: number;
  targetSpeed: number;
  color: string;
  accentColor: string;
  /** Optional delay in seconds before accelerating */
  startDelay?: number;
}

export interface TerrainSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Whether vehicles can drive on this segment */
  driveable: boolean;
  /** Optional surface friction modifier (1.0 = normal asphalt) */
  friction?: number;
}

export interface CliffPolygon {
  points: Vec2[];
  kind: 'left' | 'right' | 'pier' | 'tower';
}

export interface TreeProp {
  x: number;
  y: number;
  scale: number;
  variant: 0 | 1 | 2;
}

export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter' | 'desert' | 'jungle';

export interface SeasonInfo {
  id: SeasonType;
  name: string;
  subtitle: string;
  levelRange: string;
  accentColor: string;
  badgeBg: string;
}

export const SEASONS: Record<SeasonType, SeasonInfo> = {
  spring: {
    id: 'spring',
    name: 'Frühling',
    subtitle: 'Blühende Wiesen & Schmelzwasserbäche',
    levelRange: 'Level 1–25',
    accentColor: '#16a34a',
    badgeBg: 'rgba(22, 163, 74, 0.12)',
  },
  summer: {
    id: 'summer',
    name: 'Sommer',
    subtitle: 'Sonnige Canyons & Tiefe Flusstäler',
    levelRange: 'Level 26–50',
    accentColor: '#ea580c',
    badgeBg: 'rgba(234, 88, 12, 0.12)',
  },
  autumn: {
    id: 'autumn',
    name: 'Herbst',
    subtitle: 'Höhenzüge & Hydraulik-Konstruktionen',
    levelRange: 'Level 51–75',
    accentColor: '#d97706',
    badgeBg: 'rgba(217, 119, 6, 0.12)',
  },
  winter: {
    id: 'winter',
    name: 'Winter',
    subtitle: 'Gebirgsviadukte & Meisterprüfungen',
    levelRange: 'Level 76–100',
    accentColor: '#2563eb',
    badgeBg: 'rgba(37, 99, 235, 0.12)',
  },
  desert: {
    id: 'desert',
    name: 'Wüste',
    subtitle: 'Rote Canyons, Dünen & Oasentäler',
    levelRange: 'Level 101–200',
    accentColor: '#c2410c',
    badgeBg: 'rgba(194, 65, 12, 0.14)',
  },
  jungle: {
    id: 'jungle',
    name: 'Dschungel',
    subtitle: 'Regenwald, Tempelschluchten & Monsunfluten',
    levelRange: 'Level 201–300',
    accentColor: '#059669',
    badgeBg: 'rgba(5, 150, 105, 0.14)',
  },
};

export function getLevelSeason(levelIndex: number): SeasonType {
  if (levelIndex < 25) return 'spring';
  if (levelIndex < 50) return 'summer';
  if (levelIndex < 75) return 'autumn';
  if (levelIndex < 100) return 'winter';
  if (levelIndex < 200) return 'desert';
  return 'jungle';
}

export type LandmarkKind =
  | 'windmill'
  | 'lighthouse'
  | 'cabin'
  | 'castle'
  | 'crane'
  | 'factory'
  | 'waterfall'
  | 'dam'
  | 'rockArch'
  | 'ruin'
  | 'watchtower'
  | 'tent'
  | 'campfire'
  | 'balloon'
  | 'sunkenShip'
  | 'snowman'
  | 'pumpkinPatch'
  | 'flowerArch'
  | 'radar'
  | 'silo'
  | 'observatory'
  | 'skiLift'
  | 'iceberg'
  | 'signalTower'
  | 'windsock'
  | 'scarecrow'
  | 'pyramid'
  | 'cactus'
  | 'oasis'
  | 'mesa'
  | 'solarTower'
  | 'temple'
  | 'totem'
  | 'stiltHut'
  | 'palmGrove'
  | 'vineArch';

export interface LevelLandmark {
  kind: LandmarkKind;
  side: 'left' | 'right' | 'center' | 'sky' | 'water';
  offsetX?: number;
  offsetY?: number;
  scale?: number;
  color?: string;
}

export interface WindConfig {
  /** Base horizontal wind acceleration (m/s^2, positive = blowing right) */
  force: number;
  /** Sinusoidal gust amplitude (m/s^2) */
  gustAmp: number;
  /** Gust period in seconds */
  gustPeriod: number;
  label: string;
}

export interface ClearanceZone {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'ship' | 'boat' | 'balloon' | 'ferry';
  label: string;
}

export interface BonusStar {
  x: number;
  y: number;
  label?: string;
}

export type TerrainProfileType =
  | 'flat'
  | 'uphill'
  | 'downhill'
  | 'splitHeight'
  | 'deepValley'
  | 'mountainPass'
  | 'multiCrossing';

export interface LevelElevation {
  leftY: number;
  rightY: number;
  /** Optional explicit slope (dy/dx) on the left approach road */
  leftSlope?: number;
  /** Optional explicit slope (dy/dx) on the right exit road */
  rightSlope?: number;
  /** Terrain elevation profile classification */
  profile?: TerrainProfileType;
}

/** Hydraulic mechanism categories — modeled as a separate actuator system */
export type HydraulicKind = 'lift' | 'bascule' | 'doubleLift' | 'swing' | 'support';

export interface HydraulicActuatorDef {
  id: string;
  label: string;
  kind: HydraulicKind;
  /** Node ID of fixed cylinder base / trunnion */
  anchorId: string;
  /** Node ID of moving piston rod attachment on deck or truss */
  targetId: string;
  /** Hard mechanical lower stroke limit (meters) */
  minLength: number;
  /** Hard mechanical upper stroke limit (meters) */
  maxLength: number;
  /** Starting actuator length at t = 0 (meters, defaults to initial node distance) */
  retractedLength?: number;
  /** Target actuator length when fully actuated (meters) */
  extendedLength: number;
  /** Delay after simulation start before actuator begins moving (seconds) */
  startTime: number;
  /** Travel duration for a full stroke (seconds) */
  duration: number;
  /** Optional pause at extended position before retracting (seconds) */
  holdDuration?: number;
  /** If true, actuator retracts back to retractedLength after holding */
  cycle?: boolean;
  /** Maximum axial force before hydraulic overload (Newtons) */
  maxForce: number;
  /** XPBD compliance (inverse stiffness); smaller = stiffer hydraulic cylinder */
  compliance?: number;
  /** Optional counterweight mass (kg) reducing effective lifting load */
  counterweightKg?: number;
  /** Optional control mode: 'auto' follows timeline, 'manual' responds to player controls */
  controlMode?: 'auto' | 'manual';
  /** Optional initial manual target position (0..1) */
  manualTarget?: number;
  /** Optional max stroke speed (m/s) for smooth manual movement */
  maxSpeed?: number;
  /** True when actuator belongs to a fixed level mechanism and cannot be erased */
  locked?: boolean;
  /** Optional build category for player-placed actuators */
  hydraulicCategory?: 'cylinder' | 'support';
}

export type HydraulicMode =
  | 'disabled'
  | 'optional'
  | 'limited'
  | 'preplaced'
  | 'required'
  | 'puzzle';

export interface PivotDef {
  nodeId: string;
  kind: 'hinge' | 'trunnion' | 'guide';
  label?: string;
}

export interface MovableDeckDef {
  id: string;
  memberIds: string[];
  pivotNodeId?: string;
  kind: 'lift' | 'bascule' | 'swing';
  label?: string;
  counterweight?: { nodeId: string; mass: number };
}

export type WaterMode = 'static' | 'flood' | 'drain' | 'lock' | 'tide';

export interface DynamicWaterConfig {
  mode: WaterMode;
  baseLevel: number;
  targetLevel: number;
  /** Start time of water level transition (seconds) */
  startTime: number;
  /** Duration of level transition (seconds) */
  duration: number;
  /** Horizontal flow acceleration affecting submerged nodes/vehicles (m/s^2) */
  currentForce?: number;
  /** Optional lock chamber X boundaries */
  lockWalls?: { leftX: number; rightX: number };
  /** Optional waterfall visual position X */
  waterfallX?: number;
  label?: string;
}

export type WaterDecorType = 'none' | 'rapids' | 'lilypads' | 'icebergs' | 'mist' | 'buoys' | 'waterfall';

export type SkyMood = 'crisp' | 'golden' | 'mist' | 'dawn' | 'twilight' | 'storm' | 'alpine';

export type SpecialBadgeKind =
  | 'wind'
  | 'slope'
  | 'ship'
  | 'ruin'
  | 'ice'
  | 'gravity'
  | 'waterfall'
  | 'convoy'
  | 'speed'
  | 'landmark'
  | 'stars'
  | 'arch'
  | 'hydraulic'
  | 'flood'
  | 'lock'
  | 'viaduct';

export interface SpecialBadge {
  label: string;
  kind: SpecialBadgeKind;
}

export interface LevelDef {
  id: string;
  index: number;
  /** Optional 1-based level number for display & validation */
  levelNumber?: number;
  season: SeasonType;
  name: string;
  subtitle: string;
  budget: number;
  availableMaterials: MaterialType[];
  waterLevel: number;
  /** World bounding box used to fit camera nicely */
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  /** Build zone limits so players build inside reasonable canyon area */
  buildBounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  goalX: number;
  /** Optional explicit goal elevation Y (defaults to elevation.rightY or sampled terrain Y) */
  goalY?: number;
  cliffs: CliffPolygon[];
  terrainSegments: TerrainSegment[];
  anchors: NodeData[];
  trees: TreeProp[];
  vehicles: VehicleSpec[];
  /** Verified working solution for Title Screen showcase and Tipp ghost overlay */
  solution: BlueprintData;
  /** Optional pre-placed hint text shown quietly on first build */
  hint: string;
  /** Optional crisp badge summarizing this level's unique twist */
  specialBadge?: SpecialBadge;
  /** Optional differing left/right cliff elevations (negative y = higher) */
  elevation?: LevelElevation;
  /** Optional live crosswind gusts affecting free bridge nodes */
  wind?: WindConfig;
  /** Optional gravity multiplier (1.0 = normal Earth gravity) */
  gravityScale?: number;
  /** Optional slick icy road surface modifier */
  iceSurface?: boolean;
  /** Optional pre-placed starter bridge fragments shown on level start */
  starterBlueprint?: BlueprintData;
  /** Optional animated boat/ship/balloon clearance corridor */
  clearanceZone?: ClearanceZone;
  /** Unique visual landmarks giving each level unmistakable identity */
  landmarks?: LevelLandmark[];
  /** Seed for unique distant mountain range silhouette */
  mountainSeed?: number;
  /** Optional atmospheric sky mood variation within the season */
  skyMood?: SkyMood;
  /** Optional water surface decoration */
  waterDecor?: WaterDecorType;
  /** Optional collectible golden star checkpoints along the crossing */
  bonusStars?: BonusStar[];
  /** Optional hydraulic actuators (separate mechanism system) */
  hydraulics?: HydraulicActuatorDef[];
  /** Whether hydraulics are enabled/available in this level (defaults from hydraulicMode) */
  hydraulicEnabled?: boolean;
  /** Whether hydraulics are required to solve this level */
  hydraulicRequired?: boolean;
  /** Strategic hydraulic availability mode for this level */
  hydraulicMode?: HydraulicMode;
  /** Maximum number of player-placed hydraulic cylinders/supports (undefined = unlimited when allowed) */
  maxHydraulicCylinders?: number;
  /** Fixed pre-placed hydraulic actuators that cannot be removed or replaced by the player */
  preplacedHydraulics?: HydraulicActuatorDef[];
  /** Whether the player may place additional hydraulic actuators in build mode */
  hydraulicPlacementAllowed?: boolean;
  /** Optional mechanical pivot / hinge definitions */
  pivots?: PivotDef[];
  /** Optional movable bridge deck metadata for visual & physics distinction */
  movableDecks?: MovableDeckDef[];
  /** Optional dynamic water level & flow configuration */
  waterConfig?: DynamicWaterConfig;
  /** Optional archetype label */
  archetype?: string;
  /** Optional difficulty tier (1..10) */
  difficulty?: number;
  /** Optional engineering task description */
  taskDescription?: string;
}

export interface MaterialSpec {
  id: MaterialType;
  name: string;
  shortDesc: string;
  hotkey: string;
  costPerMeter: number;
  density: number; // kg per meter
  maxLength: number; // meters
  minLength: number; // meters
  maxTension: number; // Newtons
  maxCompression: number; // Newtons (Infinity for tension-only)
  compliance: number; // XPBD inverse stiffness
  tensionOnly: boolean;
  color: string;
  strokeWidth: number;
}

export interface SimNode {
  id: string;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  invMass: number;
  fixed: boolean;
  anchorKind?: 'road' | 'rock' | 'tower';
  isPivot?: boolean;
  guideX?: number;
}

export interface SimMember {
  id: string;
  aIndex: number;
  bIndex: number;
  material: MaterialType;
  restLength: number;
  broken: boolean;
  movable?: boolean;
  /** Signed axial force in Newtons (+ tension, - compression) */
  force: number;
  /** Normalized stress 0..1+ (smoothed for display) */
  stress: number;
  /** Peak stress recorded during simulation */
  peakStress: number;
  /** Accumulated overload duration before fracture */
  overloadTime: number;
  /** Current raw strain ratio */
  strain: number;
}

export type HydraulicPhase = 'idle' | 'extending' | 'holding' | 'retracting' | 'failed';

export interface SimHydraulic {
  def: HydraulicActuatorDef;
  aIndex: number;
  bIndex: number;
  startLength: number;
  currentTargetLength: number;
  actualLength: number;
  /** Normalized stroke position 0 (start/retracted) .. 1 (extended) */
  position: number;
  /** Axial thrust/pull force in Newtons (+ pulling, - pushing) */
  force: number;
  /** Effective load ratio |force| / maxForce (accounting for counterweight) */
  loadRatio: number;
  /** Peak load ratio recorded during simulation */
  peakLoadRatio: number;
  /** Extension velocity (m/s) */
  velocity: number;
  phase: HydraulicPhase;
  overloadTime: number;
  failed: boolean;
  /** Active control mode during simulation */
  controlMode: 'auto' | 'manual';
  /** Normalized manual target position (0..1) when controlMode === 'manual' */
  manualTarget: number;
  /** Temporary elastic/yielding sag offset (meters) under overload */
  sagOffset: number;
}

export interface SimWheel {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  radius: number;
  invMass: number;
  angle: number;
  grounded: boolean;
  hitWater: boolean;
}

export interface SimVehicle {
  spec: VehicleSpec;
  rear: SimWheel;
  front: SimWheel;
  /** Derived chassis center and orientation */
  cx: number;
  cy: number;
  angle: number;
  /** Target goal ground Y for this specific vehicle */
  goalY: number;
  reachedGoal: boolean;
  failed: boolean;
  failReason?: 'water' | 'flipped' | 'stalled';
  stuckTime: number;
  elapsed: number;
  maxXReached: number;
  flippedTime: number;
}

export type SimEvent =
  | { type: 'break'; x: number; y: number; material: MaterialType; force: number }
  | { type: 'hydraulic_overload'; id: string; x: number; y: number; force: number }
  | { type: 'hydraulic_phase'; id: string; phase: HydraulicPhase }
  | { type: 'splash'; x: number; y: number; intensity: number }
  | { type: 'star'; x: number; y: number }
  | { type: 'goal'; x: number; y: number; vehicleId: string }
  | { type: 'victory' }
  | { type: 'fail'; reason: 'water' | 'flipped' | 'stalled'; x: number; y: number };

export interface SimState {
  levelId: string;
  nodes: SimNode[];
  members: SimMember[];
  hydraulics: SimHydraulic[];
  pivots: PivotDef[];
  vehicles: SimVehicle[];
  terrainSegments: TerrainSegment[];
  baseWaterLevel: number;
  waterLevel: number;
  waterCurrent: number;
  waterConfig?: DynamicWaterConfig;
  goalY: number;
  wind?: WindConfig;
  gravityScale: number;
  iceSurface: boolean;
  bonusStars: Array<{ x: number; y: number; collected: boolean }>;
  starsCollected: number;
  time: number;
  status: 'running' | 'victory' | 'failed';
  failReason?: 'water' | 'flipped' | 'stalled';
  brokenCount: number;
  maxStress: number;
  maxHydraulicLoad: number;
  hydraulicPositionAvg: number;
  vehiclesArrived: number;
  /** Pending events emitted during last step */
  events: SimEvent[];
}

export interface LevelProgress {
  completed: boolean;
  stars: number;
  bestCost: number;
  bestMaxStress: number;
}

export interface SavedData {
  progress: Record<string, LevelProgress>;
  blueprints: Record<string, BlueprintData>;
  muted: boolean;
}

export interface HudHydraulicItem {
  id: string;
  label: string;
  kind: HydraulicKind;
  length: number;
  minLength: number;
  maxLength: number;
  retractedLength: number;
  extendedLength: number;
  position: number;
  targetPosition: number;
  loadRatio: number;
  phase: HydraulicPhase;
  failed: boolean;
  sagging: boolean;
  controlMode: 'auto' | 'manual';
  isSupport: boolean;
}

export interface HudSnapshot {
  screen: GameScreen;
  mode: PlayMode;
  levelIndex: number;
  totalLevels: number;
  chapterName: string;
  season: SeasonType;
  levelName: string;
  levelSubtitle: string;
  levelHint: string;
  archetypeLabel?: string;
  budget: number;
  cost: number;
  overBudget: boolean;
  memberCount: number;
  availableMaterials: MaterialType[];
  activeTool: ToolType;
  showStress: boolean;
  showGrid: boolean;
  showGhost: boolean;
  simSpeed: 1 | 2;
  canUndo: boolean;
  canRedo: boolean;
  muted: boolean;
  simMaxStress: number;
  simBrokenCount: number;
  simProgress: number; // 0..1
  simVehiclesArrived: number;
  simVehiclesTotal: number;
  simTime: number;
  /** Height difference rightY - leftY (meters; negative = uphill right) */
  elevationDelta: number;
  /** Absolute maximum deck/approach slope grade in percent */
  slopePct: number;
  /** Live water level (meters; larger = lower water) */
  waterLevel: number;
  baseWaterLevel: number;
  waterMode?: WaterMode;
  /** Positive when water has risen above baseLevel */
  waterRiseMeters: number;
  /** Number of active hydraulic actuators in this level */
  hydraulicCount: number;
  /** Strategic hydraulic mode configured for this level */
  hydraulicMode: HydraulicMode;
  /** Whether hydraulics are available in this level */
  hydraulicEnabled: boolean;
  /** Whether hydraulics are required to solve this level */
  hydraulicRequired: boolean;
  /** Whether the player is allowed to place new hydraulic parts */
  hydraulicPlacementAllowed: boolean;
  /** Max player-placed hydraulic parts (null = unlimited) */
  maxHydraulicCylinders: number | null;
  /** Current number of player-placed (unlocked) hydraulic parts */
  placedHydraulicCount: number;
  /** Number of fixed pre-placed (locked) level hydraulic parts */
  preplacedHydraulicCount: number;
  /** Compact German label describing this level's hydraulic mode */
  hydraulicModeLabel: string;
  /** Average hydraulic position 0..1 */
  hydraulicPosition: number;
  /** Peak/current hydraulic load ratio 0..1+ */
  hydraulicLoad: number;
  hydraulicPhase?: HydraulicPhase;
  hydraulicOverloaded: boolean;
  /** Per-actuator live telemetry and interactive control state */
  hydraulics: HudHydraulicItem[];
  /** Concise critical warning message if deck/hydraulics/water are critical */
  criticalWarning: string | null;
  /** Camera zoom percentage (100 = fit) */
  zoomPct: number;
  specialBadge?: SpecialBadge;
  starsCollected: number;
  starsTotal: number;
  outcome: null | {
    kind: 'victory' | 'failed';
    cost: number;
    budget: number;
    maxStress: number;
    brokenCount: number;
    stars: number;
    failReason?: 'water' | 'flipped' | 'stalled';
    isNewBest: boolean;
    hasNextLevel: boolean;
  };
  levelProgress: Record<string, LevelProgress>;
}
