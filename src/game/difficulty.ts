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
    towerTopY,
    chapter,
    seed,
    count,
    isHydraulic = false,
    archetype = '',
  } = params;

  const deckYAt = (x: number) => {
    const t = Math.max(0, Math.min(1, (x + halfSpan) / Math.max(1, halfSpan * 2)));
    return leftY + (rightY - leftY) * t;
  };

  // Scale vertical drama smoothly with chapter (gentle early -> dramatic mid/late!)
  const heightDrama = 1.65 + Math.min(2.6, chapter * 0.28);
  const depthDrama = 1.45 + Math.min(2.3, chapter * 0.24);
  const safeMinY = Math.min(-6.8, (towerTopY < 0 ? towerTopY : -3.5) - 1.5);
  const safeMaxY = waterLevel - 0.85;
  const safeMinX = -(halfSpan + 2.4);
  const safeMaxX = halfSpan + 2.4;

  const clampStar = (x: number, y: number, kind: StarArchetype): BonusStar => {
    const cx = Math.max(safeMinX, Math.min(safeMaxX, roundHalf(x)));
    const cy = Math.max(safeMinY, Math.min(safeMaxY, roundHalf(y)));
    return {
      x: cx,
      y: cy,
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
        const frac = ((seed + i * 3) % 5 - 2) * 0.16;
        sx = halfSpan * frac;
        sy = deckYAt(sx) - heightDrama;
        break;
      }
      case 'canyonDeep': {
        const frac = ((seed + i) % 3 - 1) * 0.28;
        sx = halfSpan * frac;
        const desired = deckYAt(sx) + depthDrama + 0.9;
        // Hover dramatically near canyon bottom while guaranteed above water!
        sy = Math.min(safeMaxY, Math.max(deckYAt(sx) + 1.5, desired));
        break;
      }
      case 'cliffPeak': {
        const onRight = (seed + i) % 2 === 0;
        sx = onRight ? halfSpan + 1.2 : -(halfSpan + 1.2);
        const baseY = onRight ? rightY : leftY;
        sy = baseY - (heightDrama * 0.92 + 0.4);
        break;
      }
      case 'betweenTiers': {
        const frac = (i % 2 === 0 ? -0.25 : 0.25);
        sx = halfSpan * frac;
        const midY = (leftY + rightY) * 0.5;
        sy = midY + (i % 2 === 0 ? -heightDrama * 0.72 : depthDrama * 0.78);
        break;
      }
      case 'behindClimb': {
        const higherRight = rightY <= leftY;
        sx = higherRight ? halfSpan - 1.5 : -(halfSpan - 1.5);
        const baseY = deckYAt(sx);
        sy = baseY - (heightDrama * 0.85);
        break;
      }
      case 'lowerTier': {
        const frac = ((seed + i * 2) % 3 - 1) * 0.34;
        sx = halfSpan * frac;
        sy = deckYAt(sx) + depthDrama;
        break;
      }
      case 'upperTier': {
        const frac = i % 2 === 0 ? -0.4 : 0.4;
        sx = halfSpan * frac;
        const topRef = towerTopY < -2 ? Math.min(deckYAt(sx) - heightDrama, towerTopY - 0.6) : deckYAt(sx) - heightDrama;
        sy = topRef;
        break;
      }
      case 'nearHydraulic': {
        sx = ((seed + i) % 3 - 1) * Math.min(3.5, halfSpan * 0.38);
        sy = i === 0 ? deckYAt(sx) - heightDrama * 0.95 : Math.min(safeMaxY, deckYAt(sx) + depthDrama * 0.85);
        break;
      }
    }

    const candidate = clampStar(sx, sy, kind);
    const key = `${candidate.x},${candidate.y}`;
    if (!used.has(key)) {
      used.add(key);
      stars.push(candidate);
    } else {
      // Shift slightly to guarantee distinct star coordinates
      const alt = clampStar(candidate.x + (i % 2 === 0 ? 2 : -2), candidate.y - 0.5, kind);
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
