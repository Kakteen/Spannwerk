import { BonusStar, LevelDef } from './types';

export type StarArchetype =
  | 'highApex'
  | 'canyonDeep'
  | 'cliffPeak'
  | 'betweenTiers'
  | 'behindClimb'
  | 'lowerTier'
  | 'upperTier'
  | 'nearHydraulic';

export interface DifficultyMetrics {
  /** Normalized composite engineering difficulty score (0..100) */
  score: number;
  /** Controlled progression tier (1..10) */
  tier: number;
  /** Absolute vertical height difference between left and right cliff edges (meters) */
  elevationDelta: number;
  /** Full vertical relief spanning anchors, cliff tops/piers, and bonus stars (meters) */
  verticalRelief: number;
  /** Average vertical/spatial offset of bonus stars from the direct start->goal line (meters) */
  starOffsetAvg: number;
  /** Maximum offset of any bonus star from the direct start->goal line (meters) */
  starOffsetMax: number;
  /** Count of active environmental/structural obstacles and special mechanics */
  obstacleCount: number;
  /** Horizontal main bridge span between outer road anchors (meters) */
  span: number;
  /** Total members in the reference solution */
  memberCount: number;
  /** Combined mass of all vehicles in the convoy (kg) */
  totalMassKg: number;
  /** Whether the level features real hydraulic actuators */
  hasHydraulics: boolean;
  /** Whether the level features dynamic rising/oscillating water */
  hasDynamicWater: boolean;
}

/**
 * Evaluates a structured engineering difficulty score for any level based on:
 * - elevation delta between start & goal
 * - total vertical relief (high peaks & deep canyons)
 * - distance/position offset of bonus stars from the direct road line
 * - active obstacles (wind, ship clearance, ice, gravity, dynamic water, hydraulics, ruins)
 * - bridge span length & structural member complexity
 * - total convoy vehicle tonnage
 */
export function computeLevelDifficultyMetrics(level: LevelDef): DifficultyMetrics {
  const roadAnchors = level.anchors.filter((a) => a.anchorKind === 'road');
  const xs = roadAnchors.length >= 2 ? roadAnchors.map((a) => a.x) : level.anchors.map((a) => a.x);
  const minX = xs.length > 0 ? Math.min(...xs) : -4;
  const maxX = xs.length > 0 ? Math.max(...xs) : 4;
  const span = Math.max(1, maxX - minX);

  const leftY = level.elevation?.leftY ?? 0;
  const rightY = level.elevation?.rightY ?? 0;
  const elevationDelta = Math.abs(rightY - leftY);

  const ySamples: number[] = [leftY, rightY];
  for (const a of level.anchors) ySamples.push(a.y);
  for (const s of level.bonusStars ?? []) ySamples.push(s.y);
  const verticalRelief = Math.max(...ySamples) - Math.min(...ySamples);

  const stars = level.bonusStars ?? [];
  let starOffsetSum = 0;
  let starOffsetMax = 0;
  for (const s of stars) {
    const t = Math.max(0, Math.min(1, (s.x - minX) / span));
    const deckY = leftY + (rightY - leftY) * t;
    const d = Math.abs(s.y - deckY);
    starOffsetSum += d;
    if (d > starOffsetMax) starOffsetMax = d;
  }
  const starOffsetAvg = stars.length > 0 ? starOffsetSum / stars.length : 0;

  const hasHydraulics = (level.hydraulics?.length ?? 0) > 0;
  const hasDynamicWater = Boolean(level.waterConfig && level.waterConfig.mode !== 'static');

  let obstacleCount = 0;
  if (level.wind) obstacleCount++;
  if (level.clearanceZone) obstacleCount++;
  if (level.iceSurface) obstacleCount++;
  if (level.gravityScale !== undefined && Math.abs(level.gravityScale - 1) > 0.02) obstacleCount++;
  if (hasDynamicWater) obstacleCount++;
  if (hasHydraulics) obstacleCount += Math.min(2, level.hydraulics!.length);
  if (level.starterBlueprint && level.starterBlueprint.members.length > 0 && !hasHydraulics) obstacleCount++;
  if (elevationDelta >= 1.2) obstacleCount++;

  const memberCount = level.solution.members.length;
  const totalMassKg = level.vehicles.reduce((sum, v) => sum + v.mass, 0);

  // Weighted composite score (0..100) tuned for smooth campaign progression
  const spanScore = Math.min(24, ((span - 6) / 22) * 24);
  const elevScore = Math.min(22, (elevationDelta / 5.0) * 22);
  const reliefScore = Math.min(10, Math.max(0, ((verticalRelief - 2.0) / 9.0) * 10));
  const starScore = Math.min(10, (starOffsetMax / 4.5) * 10);
  const massScore = Math.min(18, (totalMassKg / 12000) * 18);
  const memberScore = Math.min(10, (memberCount / 110) * 10);
  const obstacleScore = Math.min(12, obstacleCount * 2.5);

  const rawScore = spanScore + elevScore + reliefScore + starScore + massScore + memberScore + obstacleScore;
  const score = Math.round(Math.max(5, Math.min(100, rawScore)) * 10) / 10;
  const tier = Math.max(1, Math.min(10, Math.ceil(score / 10)));

  return {
    score,
    tier,
    elevationDelta: Math.round(elevationDelta * 100) / 100,
    verticalRelief: Math.round(verticalRelief * 100) / 100,
    starOffsetAvg: Math.round(starOffsetAvg * 100) / 100,
    starOffsetMax: Math.round(starOffsetMax * 100) / 100,
    obstacleCount,
    span: Math.round(span * 100) / 100,
    memberCount,
    totalMassKg,
    hasHydraulics,
    hasDynamicWater,
  };
}

export interface CreativeStarParams {
  halfSpan: number;
  leftY: number;
  rightY: number;
  waterLevel: number;
  towerTopY: number;
  chapter: number;
  seed: number;
  count: number;
  isHydraulic?: boolean;
  archetype?: string;
}

const ARCHETYPE_LABELS: Record<StarArchetype, string> = {
  highApex: 'Hochpunkt',
  canyonDeep: 'Schluchtgrund',
  cliffPeak: 'Gipfel',
  betweenTiers: 'Zwischenebene',
  behindClimb: 'Steilwand',
  lowerTier: 'Unterdeck',
  upperTier: 'Oberdeck',
  nearHydraulic: 'Hubplattform',
};

function roundHalf(n: number): number {
  return Math.round(n * 2) / 2;
}

/**
 * Generates reachable, creatively positioned bonus stars far above the roadway,
 * deep inside canyons (safely above water), behind steep climbs, between elevation
 * tiers, or near hydraulically movable platforms.
 */
export function generateCreativeBonusStars(params: CreativeStarParams): BonusStar[] {
  const {
    halfSpan,
    leftY,
    rightY,
    waterLevel,
    chapter,
    seed,
    count,
    isHydraulic = false,
    archetype = '',
  } = params;

  const span = Math.max(2, halfSpan * 2);
  const deckYAt = (x: number) => {
    const t = Math.max(0, Math.min(1, (x + halfSpan) / span));
    return leftY + (rightY - leftY) * t;
  };

  // Scale vertical difference with chapter while keeping EVERY star genuinely reachable
  // by a driving vehicle (chassis center sits ~0.85m above road, pickup radius 1.75m).
  const highTarget = 1.45 + Math.min(1.05, chapter * 0.12); // 1.45m .. 2.5m above deck line
  const lowTarget = 1.1 + Math.min(0.85, chapter * 0.09);   // 1.1m .. 1.95m below deck line
  const maxDriveSlope = 0.28; // realistic climbable mountain grade (28%)
  const chassisHeight = 0.85;
  const safeMinX = -(halfSpan - 1.8);
  const safeMaxX = halfSpan - 1.8;
  const safeMaxWaterY = waterLevel - 1.35;

  const clampReachableStar = (x: number, desiredY: number, kind: StarArchetype): BonusStar => {
    const cx = Math.max(safeMinX, Math.min(safeMaxX, roundHalf(x)));
    const runLeft = Math.max(1.5, cx + halfSpan);
    const runRight = Math.max(1.5, halfSpan - cx);

    // Highest & lowest road surface Y reachable via a drivable <=28% slope from both shores
    const minDrivableRoadY = Math.max(leftY - runLeft * maxDriveSlope, rightY - runRight * maxDriveSlope);
    const maxDrivableRoadY = Math.min(
      leftY + runLeft * maxDriveSlope,
      rightY + runRight * maxDriveSlope,
      safeMaxWaterY
    );

    // Chassis center can comfortably reach up to minDrivableRoadY - chassisHeight (above)
    // and down to maxDrivableRoadY - 0.15 (below, staying above water).
    const reachableTopY = minDrivableRoadY - chassisHeight - 0.45;
    const reachableBottomY = Math.max(deckYAt(cx) - 0.5, maxDrivableRoadY);
    const clampedY = Math.max(reachableTopY, Math.min(reachableBottomY, roundHalf(desiredY)));

    return {
      x: cx,
      y: Math.min(waterLevel - 1.0, clampedY),
      label: ARCHETYPE_LABELS[kind],
    };
  };

  // Choose complementary star archetypes so consecutive levels never feel identical
  const pool: StarArchetype[] = isHydraulic
    ? ['nearHydraulic', 'upperTier', 'canyonDeep', 'highApex', 'behindClimb']
    : Math.abs(rightY - leftY) >= 1.6
      ? ['betweenTiers', 'behindClimb', 'canyonDeep', 'cliffPeak', 'upperTier', 'lowerTier']
      : archetype === 'deepValley' || archetype === 'flood'
        ? ['canyonDeep', 'highApex', 'lowerTier', 'cliffPeak']
        : ['highApex', 'canyonDeep', 'cliffPeak', 'upperTier', 'lowerTier', 'betweenTiers'];

  const stars: BonusStar[] = [];
  const used = new Set<string>();

  for (let i = 0; i < count; i++) {
    const kind = pool[(seed + i * 2) % pool.length];
    let sx = 0;
    let sy = 0;

    switch (kind) {
      case 'highApex': {
        const frac = ((seed + i * 3) % 5 - 2) * 0.14;
        sx = halfSpan * frac;
        sy = deckYAt(sx) - highTarget;
        break;
      }
      case 'canyonDeep': {
        const frac = ((seed + i) % 3 - 1) * 0.24;
        sx = halfSpan * frac;
        sy = deckYAt(sx) + lowTarget + 0.35;
        break;
      }
      case 'cliffPeak': {
        const onRight = (seed + i) % 2 === 0;
        sx = onRight ? halfSpan * 0.58 : -halfSpan * 0.58;
        sy = deckYAt(sx) - highTarget * 0.9;
        break;
      }
      case 'betweenTiers': {
        const frac = i % 2 === 0 ? -0.22 : 0.22;
        sx = halfSpan * frac;
        const baseY = deckYAt(sx);
        sy = baseY + (i % 2 === 0 ? -highTarget * 0.85 : lowTarget * 0.9);
        break;
      }
      case 'behindClimb': {
        const higherRight = rightY <= leftY;
        sx = higherRight ? halfSpan * 0.5 : -halfSpan * 0.5;
        sy = deckYAt(sx) - highTarget * 0.85;
        break;
      }
      case 'lowerTier': {
        const frac = ((seed + i * 2) % 3 - 1) * 0.28;
        sx = halfSpan * frac;
        sy = deckYAt(sx) + lowTarget;
        break;
      }
      case 'upperTier': {
        const frac = i % 2 === 0 ? -0.32 : 0.32;
        sx = halfSpan * frac;
        sy = deckYAt(sx) - highTarget;
        break;
      }
      case 'nearHydraulic': {
        sx = ((seed + i) % 3 - 1) * Math.min(2.8, halfSpan * 0.35);
        sy = i === 0 ? deckYAt(sx) - highTarget * 0.9 : deckYAt(sx) + lowTarget * 0.85;
        break;
      }
    }

    const candidate = clampReachableStar(sx, sy, kind);
    const key = `${candidate.x},${candidate.y}`;
    if (!used.has(key)) {
      used.add(key);
      stars.push(candidate);
    } else {
      const altX = candidate.x + (candidate.x >= 0 ? -2 : 2);
      const alt = clampReachableStar(altX, sy, kind);
      used.add(`${alt.x},${alt.y}`);
      stars.push(alt);
    }
  }

  return stars;
}

/**
 * Ensures bounds & buildBounds strictly enclose all terrain elevations, anchors,
 * tower tops, canyon bottoms, water levels, and bonus stars with generous padding.
 */
export function expandBoundsForLevel(params: {
  bounds: LevelDef['bounds'];
  buildBounds: LevelDef['buildBounds'];
  anchors: ReadonlyArray<{ x: number; y: number }>;
  bonusStars?: ReadonlyArray<BonusStar>;
  leftY: number;
  rightY: number;
  waterLevel: number;
}): { bounds: LevelDef['bounds']; buildBounds: LevelDef['buildBounds'] } {
  const { bounds, buildBounds, anchors, bonusStars = [], leftY, rightY, waterLevel } = params;

  let bMinX = bounds.minX;
  let bMaxX = bounds.maxX;
  let bMinY = bounds.minY;
  let bMaxY = bounds.maxY;

  let bbMinX = buildBounds.minX;
  let bbMaxX = buildBounds.maxX;
  let bbMinY = buildBounds.minY;
  let bbMaxY = buildBounds.maxY;

  // Include cliff top elevations with overhead room for trusses & vehicles
  bMinY = Math.min(bMinY, leftY - 3.8, rightY - 3.8);
  bMaxY = Math.max(bMaxY, leftY + 2.5, rightY + 2.5, waterLevel + 1.8);
  bbMinY = Math.min(bbMinY, leftY - 3.4, rightY - 3.4);
  bbMaxY = Math.max(bbMaxY, Math.min(waterLevel - 0.25, Math.max(leftY, rightY) + 3.2));

  for (const a of anchors) {
    bbMinX = Math.min(bbMinX, a.x - 1.0);
    bbMaxX = Math.max(bbMaxX, a.x + 1.0);
    bbMinY = Math.min(bbMinY, a.y - 1.0);
    bbMaxY = Math.max(bbMaxY, Math.min(waterLevel + 0.2, a.y + 1.0));
    bMinY = Math.min(bMinY, a.y - 1.8);
    bMaxY = Math.max(bMaxY, a.y + 1.8);
  }

  for (const s of bonusStars) {
    bbMinX = Math.min(bbMinX, s.x - 0.9);
    bbMaxX = Math.max(bbMaxX, s.x + 0.9);
    bbMinY = Math.min(bbMinY, s.y - 0.9);
    bbMaxY = Math.max(bbMaxY, s.y + 0.9);

    bMinX = Math.min(bMinX, s.x - 2.0);
    bMaxX = Math.max(bMaxX, s.x + 2.0);
    bMinY = Math.min(bMinY, s.y - 1.8);
    bMaxY = Math.max(bMaxY, s.y + 1.8);
  }

  return {
    bounds: {
      minX: Math.round(bMinX * 10) / 10,
      maxX: Math.round(bMaxX * 10) / 10,
      minY: Math.round(bMinY * 10) / 10,
      maxY: Math.round(bMaxY * 10) / 10,
    },
    buildBounds: {
      minX: Math.round(bbMinX * 10) / 10,
      maxX: Math.round(bbMaxX * 10) / 10,
      minY: Math.round(bbMinY * 10) / 10,
      maxY: Math.round(bbMaxY * 10) / 10,
    },
  };
}

/**
 * Pure camera framing helper ensuring both horizontal span (including tall canyons)
 * AND full vertical range (including high/low bonus stars & cliff deltas) fit inside
 * the viewport without clipping behind HUD chrome.
 */
export function computeCameraFit(params: {
  bounds: LevelDef['bounds'];
  bonusStars?: ReadonlyArray<BonusStar>;
  elevation?: LevelDef['elevation'];
  viewportWidth: number;
  viewportHeight: number;
  minZoom: number;
  maxZoom: number;
  isTitle?: boolean;
}): { cx: number; cy: number; zoom: number } {
  const {
    bounds,
    bonusStars = [],
    elevation,
    viewportWidth,
    viewportHeight,
    minZoom,
    maxZoom,
    isTitle = false,
  } = params;

  let minX = bounds.minX;
  let maxX = bounds.maxX;
  let minY = bounds.minY;
  let maxY = bounds.maxY;

  if (elevation) {
    minY = Math.min(minY, elevation.leftY - 2.6, elevation.rightY - 2.6);
    maxY = Math.max(maxY, elevation.leftY + 1.6, elevation.rightY + 1.6);
  }
  for (const s of bonusStars) {
    minX = Math.min(minX, s.x - 1.6);
    maxX = Math.max(maxX, s.x + 1.6);
    minY = Math.min(minY, s.y - 1.6);
    maxY = Math.max(maxY, s.y + 1.6);
  }

  const spanW = Math.max(1, maxX - minX);
  const spanH = Math.max(1, maxY - minY);

  const widthFit = viewportWidth > 120 ? (viewportWidth * 0.9) / (spanW + 2.5) : maxZoom;
  // Reserve headroom for top HUD bar + bottom material dock
  const heightFit = viewportHeight > 120 ? (viewportHeight * 0.74) / (spanH + 1.8) : maxZoom;
  const rawFit = Math.min(widthFit, heightFit);
  const zoom = Math.max(minZoom, Math.min(maxZoom, rawFit));

  return {
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5 + (isTitle ? -0.6 : 0.12),
    zoom,
  };
}
