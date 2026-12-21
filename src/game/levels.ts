import {
  FIXED_LEVELS,
  FIXED_LEVEL_CHAPTERS,
  LEVEL_CHECKSUM,
  LEVEL_SYSTEM_VERSION,
  TOTAL_FIXED_LEVELS,
} from './fixedLevelsData';
import { LevelDef } from './types';

export {
  LEVEL_SYSTEM_VERSION,
  TOTAL_FIXED_LEVELS,
  LEVEL_CHECKSUM,
  FIXED_LEVEL_CHAPTERS as LEVEL_CHAPTERS,
  FIXED_LEVELS as LEVELS,
};

export function getLevelByNumber(levelNumber: number): LevelDef | undefined {
  if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > TOTAL_FIXED_LEVELS) {
    return undefined;
  }
  return FIXED_LEVELS[levelNumber - 1];
}

export function getLevelById(id: string): LevelDef | undefined {
  return FIXED_LEVELS.find((lvl) => lvl.id === id);
}
