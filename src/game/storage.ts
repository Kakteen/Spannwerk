import { BlueprintData, LevelProgress, SavedData } from './types';

const STORAGE_KEY = 'spannwerk_save_v2';
const LEGACY_STORAGE_KEYS = ['spannwerk_save_v1'];

const EMPTY_SAVE: SavedData = {
  progress: {},
  blueprints: {},
  muted: false,
};

export function loadSavedData(): SavedData {
  try {
    // One-time reset for players coming from older level layouts
    for (const oldKey of LEGACY_STORAGE_KEYS) {
      if (localStorage.getItem(oldKey) !== null) {
        localStorage.removeItem(oldKey);
      }
    }

    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { progress: {}, blueprints: {}, muted: false };
    const parsed = JSON.parse(raw) as Partial<SavedData>;
    return {
      progress: parsed.progress ?? {},
      blueprints: parsed.blueprints ?? {},
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...EMPTY_SAVE };
  }
}

export function persistSavedData(data: SavedData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordLevelCompletion(
  data: SavedData,
  levelId: string,
  cost: number,
  stars: number,
  maxStress: number
): { next: SavedData; isNewBest: boolean } {
  const prev: LevelProgress | undefined = data.progress[levelId];
  const isNewBest = !prev || cost < prev.bestCost;
  const nextProgress: LevelProgress = {
    completed: true,
    stars: prev ? Math.max(prev.stars, stars) : stars,
    bestCost: prev ? Math.min(prev.bestCost, cost) : cost,
    bestMaxStress: prev ? Math.min(prev.bestMaxStress, maxStress) : maxStress,
  };
  const next: SavedData = {
    ...data,
    progress: { ...data.progress, [levelId]: nextProgress },
  };
  persistSavedData(next);
  return { next, isNewBest };
}

export function saveLevelBlueprint(
  data: SavedData,
  levelId: string,
  bp: BlueprintData
): SavedData {
  const next: SavedData = {
    ...data,
    blueprints: { ...data.blueprints, [levelId]: bp },
  };
  persistSavedData(next);
  return next;
}
