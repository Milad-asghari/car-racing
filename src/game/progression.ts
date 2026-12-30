import {
  CAR_MODELS,
  CarArchetype,
  CarModelSpec,
  MapId,
  RaceMode,
  TRACK_MAPS,
  TrackMapSpec,
} from './types';

export const LEVEL_THRESHOLDS = [0, 250, 600, 1050, 1600, 2250, 3000];

export function getXpRequiredForLevel(level: number): number {
  const clamped = Math.max(1, Math.floor(level));
  if (clamped <= LEVEL_THRESHOLDS.length) {
    return LEVEL_THRESHOLDS[clamped - 1];
  }
  const extraLevels = clamped - LEVEL_THRESHOLDS.length;
  return LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1] + extraLevels * 850;
}

export function getLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (level < 200 && safeXp >= getXpRequiredForLevel(level + 1)) {
    level++;
  }
  return level;
}

export function getLevelProgress(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  fraction: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = getLevelFromXp(safeXp);
  const currentLevelXp = getXpRequiredForLevel(level);
  const nextLevelXp = getXpRequiredForLevel(level + 1);
  const xpIntoLevel = safeXp - currentLevelXp;
  const xpForNextLevel = Math.max(1, nextLevelXp - currentLevelXp);
  return {
    level,
    currentLevelXp,
    nextLevelXp,
    xpIntoLevel,
    xpForNextLevel,
    fraction: Math.max(0, Math.min(1, xpIntoLevel / xpForNextLevel)),
  };
}

export function isCarUnlocked(
  model: CarModelSpec,
  level: number,
  unlockedCars: string[] = [],
): boolean {
  if (model.freeStarter) return true;
  if (level >= model.unlockLevel) return true;
  return unlockedCars.includes(model.id);
}

export function isMapUnlocked(map: TrackMapSpec, level: number): boolean {
  return level >= map.unlockLevel;
}

export function getUnlockedCarIdsForLevel(level: number): CarArchetype[] {
  return CAR_MODELS.filter((m) => m.freeStarter || level >= m.unlockLevel).map((m) => m.id);
}

export function getNewlyUnlockedCars(prevLevel: number, nextLevel: number): CarModelSpec[] {
  if (nextLevel <= prevLevel) return [];
  return CAR_MODELS.filter(
    (m) => !m.freeStarter && m.unlockLevel > prevLevel && m.unlockLevel <= nextLevel,
  );
}

export function getNewlyUnlockedMaps(prevLevel: number, nextLevel: number): TrackMapSpec[] {
  if (nextLevel <= prevLevel) return [];
  return TRACK_MAPS.filter((m) => m.unlockLevel > prevLevel && m.unlockLevel <= nextLevel);
}

export interface XpRewardInput {
  position: number;
  totalRacers: number;
  mode: RaceMode;
  mapId: MapId;
  beatAiTeam?: boolean;
  airCount?: number;
  driftTime?: number;
  isNewRecord?: boolean;
}

export interface XpRewardBreakdown {
  basePositionXp: number;
  mapBonusXp: number;
  modeBonusXp: number;
  styleBonusXp: number;
  recordBonusXp: number;
  totalXp: number;
}

export function computeRaceXpReward(input: XpRewardInput): XpRewardBreakdown {
  const pos = Math.max(1, Math.floor(input.position));
  const mapSpec = TRACK_MAPS.find((m) => m.id === input.mapId);
  const posTable = [180, 115, 70, 45, 35, 30, 25, 20];
  const basePositionXp = posTable[Math.min(pos - 1, posTable.length - 1)] ?? 20;
  const mapBonusXp = mapSpec ? mapSpec.xpBonus : 0;

  let modeBonusXp = 0;
  if (input.mode === 'versus' && input.totalRacers >= 2) {
    modeBonusXp = pos === 1 ? 85 : 40;
  } else if (input.mode === 'coop') {
    modeBonusXp = input.beatAiTeam ? 95 : 35;
  }

  const airXp = Math.min(45, Math.max(0, Math.floor(input.airCount ?? 0)) * 10);
  const driftXp = Math.min(45, Math.floor(Math.max(0, input.driftTime ?? 0) * 6));
  const styleBonusXp = airXp + driftXp;
  const recordBonusXp = input.isNewRecord ? 50 : 0;

  return {
    basePositionXp,
    mapBonusXp,
    modeBonusXp,
    styleBonusXp,
    recordBonusXp,
    totalXp: basePositionXp + mapBonusXp + modeBonusXp + styleBonusXp + recordBonusXp,
  };
}

export function getPairId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCode(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
