import { LEVEL_CHAPTERS } from './levelGenerator';
import { LevelProgress } from './types';

export const TOTAL_LOBBY_LEVELS = 100;
export const LEVEL_SPACING = 6.4; // meters along road Z axis per level
export const ROAD_START_Z = 6;
export const ROAD_END_Z = -((TOTAL_LOBBY_LEVELS - 1) * LEVEL_SPACING) - 24;
export const ROAD_HALF_WIDTH = 2.3;

export interface BridgeSpanDef {
  id: number;
  startZ: number;
  endZ: number;
  centerZ: number;
  waterY: number;
  deckY: number;
  style: 'wood' | 'steel' | 'arch';
}

export interface LevelStation {
  index: number; // 0..99
  levelId: string;
  levelNumber: number; // 1..100
  chapterIndex: number;
  chapterName: string;
  roadX: number;
  roadY: number;
  roadZ: number;
  tangentX: number;
  tangentZ: number;
  side: -1 | 1; // -1 = left of road, 1 = right of road
  padX: number;
  padY: number;
  padZ: number;
  signX: number;
  signY: number;
  signZ: number;
  /** Yaw angle (radians) so the sign board faces smoothly toward the player camera */
  signYaw: number;
  onBridge: boolean;
}

export interface BiomePalette {
  grass: number;
  hill: number;
  accent: number;
  tree: number;
}

export const CHAPTER_BIOMES: BiomePalette[] = [
  { grass: 0x6fb057, hill: 0x5c9648, accent: 0xe0533c, tree: 0x3b7a49 }, // Wiesen & Bäche
  { grass: 0x63a86b, hill: 0x4e8c58, accent: 0x2b7a78, tree: 0x2f6d52 }, // Flusstal
  { grass: 0x8ea35a, hill: 0x7d806e, accent: 0xc27b3c, tree: 0x476b43 }, // Felsenschlucht
  { grass: 0x66a382, hill: 0x578287, accent: 0x366ea6, tree: 0x35645e }, // Kabeltürme
  { grass: 0x99a36a, hill: 0x7c858c, accent: 0xd98a2b, tree: 0x4b6b47 }, // Industriegebiet
  { grass: 0x5ea38e, hill: 0x518391, accent: 0x3d73a3, tree: 0x2f6659 }, // Doppelquerung
  { grass: 0x7fa663, hill: 0x697f85, accent: 0xb85e3c, tree: 0x3f6e49 }, // Zwillingspfeiler
  { grass: 0x7b9e7e, hill: 0x6b7c91, accent: 0x4c6896, tree: 0x345952 }, // Hochbrücke
  { grass: 0x84a89c, hill: 0x7f8fa3, accent: 0x4773a3, tree: 0x2d5b5a }, // Alpenpass
  { grass: 0x75aa7c, hill: 0x6d7d96, accent: 0xd49a1e, tree: 0x33694e }, // Meisterwerke
];

/**
 * Deterministic S-curve road centerline X coordinate for any world Z.
 * Never randomized — every level sits at the exact same place across reloads.
 */
export function roadCenterX(z: number): number {
  const s = -z;
  return (
    Math.sin(s * 0.032) * 14.5 +
    Math.sin(s * 0.013 + 0.7) * 9.0 +
    Math.cos(s * 0.0065) * 4.5 -
    4.5
  );
}

/**
 * Deterministic derivative dx/dz along the road curve.
 */
export function roadSlopeX(z: number): number {
  const eps = 0.25;
  return (roadCenterX(z - eps) - roadCenterX(z + eps)) / (2 * eps);
}

/**
 * Fixed river crossings along the 640m road, spanning bridges cleanly over valleys.
 */
export const BRIDGE_SPANS: BridgeSpanDef[] = (() => {
  const spans: BridgeSpanDef[] = [];
  const riverPositions = [29, 86, 150, 214, 278, 342, 406, 470, 534, 598];
  riverPositions.forEach((dist, i) => {
    const centerZ = -dist;
    const halfLen = 9.5;
    const deckY = baseRollingHeight(centerZ) + 0.5;
    spans.push({
      id: i,
      startZ: centerZ + halfLen,
      endZ: centerZ - halfLen,
      centerZ,
      waterY: deckY - 4.4,
      deckY,
      style: i % 3 === 0 ? 'wood' : i % 3 === 1 ? 'arch' : 'steel',
    });
  });
  return spans;
})();

function baseRollingHeight(z: number): number {
  const s = Math.max(0, -z);
  return (
    2.2 +
    Math.sin(s * 0.018) * 1.8 +
    Math.sin(s * 0.041 + 1.2) * 0.75 +
    Math.min(5.5, s * 0.0075)
  );
}

export function findBridgeAt(z: number): BridgeSpanDef | null {
  for (let i = 0; i < BRIDGE_SPANS.length; i++) {
    const b = BRIDGE_SPANS[i];
    if (z <= b.startZ && z >= b.endZ) return b;
  }
  return null;
}

/**
 * Exact height Y of the road deck at any world Z (smoothly flattened across bridges).
 */
export function roadHeightY(z: number): number {
  for (let i = 0; i < BRIDGE_SPANS.length; i++) {
    const b = BRIDGE_SPANS[i];
    const blend = 5.0;
    if (z <= b.startZ && z >= b.endZ) {
      return b.deckY;
    }
    if (z > b.startZ && z < b.startZ + blend) {
      const t = (z - b.startZ) / blend;
      const s = t * t * (3 - 2 * t);
      return b.deckY * (1 - s) + baseRollingHeight(z) * s;
    }
    if (z < b.endZ && z > b.endZ - blend) {
      const t = (b.endZ - z) / blend;
      const s = t * t * (3 - 2 * t);
      return b.deckY * (1 - s) + baseRollingHeight(z) * s;
    }
  }
  return baseRollingHeight(z);
}

/**
 * Continuous ground height field for terrain, hills, river beds, and distant peaks.
 */
export function groundHeightAt(x: number, z: number): number {
  const rx = roadCenterX(z);
  const ry = roadHeightY(z);
  const distFromRoad = Math.abs(x - rx);

  // Carve river channel smoothly underneath each bridge span
  let riverDip = 0;
  let nearestWaterY = -2;
  for (let i = 0; i < BRIDGE_SPANS.length; i++) {
    const b = BRIDGE_SPANS[i];
    const dz = Math.abs(z - b.centerZ);
    const channelHalf = 11.5;
    if (dz < channelHalf + 7) {
      const t = Math.max(0, Math.min(1, (dz - (channelHalf - 3.5)) / 10.5));
      const smooth = 1 - t * t * (3 - 2 * t);
      if (smooth > riverDip) {
        riverDip = smooth;
        nearestWaterY = b.waterY;
      }
    }
  }

  // Flat shoulder around road & station plazas (outside bridges)
  const shoulder = 6.2;
  const sideDist = Math.max(0, distFromRoad - shoulder);

  // Gentle rolling hills rising further away from the road corridor
  const hillRise =
    Math.min(18, Math.pow(sideDist * 0.11, 1.35) * 4.2) +
    Math.sin(x * 0.08 + z * 0.06) * Math.min(3.0, sideDist * 0.12) +
    Math.cos(x * 0.14 - z * 0.11) * Math.min(1.6, sideDist * 0.08);

  const landHeight = ry - 0.12 + hillRise;
  const bedHeight = nearestWaterY - 1.8 + Math.sin(x * 0.25) * 0.25;

  if (riverDip > 0.001) {
    return landHeight * (1 - riverDip) + bedHeight * riverDip;
  }
  return landHeight;
}

/**
 * Deterministic level stations along the curved road.
 * Positions NEVER change between sessions or reloads.
 */
export const LEVEL_STATIONS: LevelStation[] = (() => {
  const stations: LevelStation[] = [];
  for (let i = 0; i < TOTAL_LOBBY_LEVELS; i++) {
    const roadZ = -i * LEVEL_SPACING;
    const roadX = roadCenterX(roadZ);
    const roadY = roadHeightY(roadZ);
    const slope = roadSlopeX(roadZ);
    const len = Math.hypot(slope, -1);
    const tangentX = slope / len;
    const tangentZ = -1 / len;
    // Perpendicular right-hand normal in XZ plane
    const normX = -tangentZ;
    const normZ = tangentX;
    const side: -1 | 1 = i % 2 === 0 ? 1 : -1;

    const onBridge = findBridgeAt(roadZ) !== null;
    const padOffset = onBridge ? 3.9 : 5.0;
    const padX = roadX + normX * side * padOffset;
    const padZ = roadZ + normZ * side * padOffset;
    const padY = onBridge ? roadY + 0.05 : roadY;

    const signX = padX + normX * side * 0.35;
    const signZ = padZ + normZ * side * 0.35;
    const signY = padY;
    // Gently angled toward the player's trailing camera (+Z)
    const signYaw = side === 1 ? -0.26 : 0.26;

    const chapterIndex = Math.floor(i / 10);
    const chapter = LEVEL_CHAPTERS[chapterIndex];

    stations.push({
      index: i,
      levelId: `level_${i + 1}`,
      levelNumber: i + 1,
      chapterIndex,
      chapterName: chapter.name,
      roadX,
      roadY,
      roadZ,
      tangentX,
      tangentZ,
      side,
      padX,
      padY,
      padZ,
      signX,
      signY,
      signZ,
      signYaw,
      onBridge,
    });
  }
  return stations;
})();

export function isLevelUnlocked(
  index: number,
  progress: Record<string, LevelProgress>
): boolean {
  if (index <= 0) return true;
  if (index >= TOTAL_LOBBY_LEVELS) return false;
  const prevId = `level_${index}`;
  return Boolean(progress[prevId]?.completed);
}

export function getHighestUnlockedIndex(
  progress: Record<string, LevelProgress>
): number {
  let highest = 0;
  for (let i = 1; i < TOTAL_LOBBY_LEVELS; i++) {
    if (isLevelUnlocked(i, progress)) highest = i;
    else break;
  }
  return highest;
}

/**
 * Deterministic PRNG for fixed landscape trees, rocks, and props.
 */
export function seededRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
