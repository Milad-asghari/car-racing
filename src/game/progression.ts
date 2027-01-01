import {
  CAR_MODELS,
  CarModelSpec,
  MapId,
  RaceMode,
  TRACK_MAPS,
  TrackMapSpec,
} from './types';

export const STARTER_COINS = 500;
export const MAX_DIFFICULTY_LEVEL = 20;
export const WINS_PER_DIFFICULTY = 10;

export const LEVEL_THRESHOLDS = [0, 250, 550, 1000, 1650, 2400, 3250];

export function getXpRequiredForLevel(level: number): number {
  const clamped = Math.max(1, Math.floor(level));
  if (clamped <= LEVEL_THRESHOLDS.length) {
    return LEVEL_THRESHOLDS[clamped - 1];
  }
  const extraLevels = clamped - LEVEL_THRESHOLDS.length;
  return LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1] + extraLevels * 900;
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

// -----------------------------------------------------------------------------
// Two-currency rules:
// - Cars are purchased with COINS (two starters free)
// - Maps are unlocked with XP
// -----------------------------------------------------------------------------
export function isCarOwned(model: CarModelSpec, ownedCars: string[] = []): boolean {
  if (model.freeStarter || model.coinPrice <= 0) return true;
  return ownedCars.includes(model.id);
}

/** @deprecated Kept for backwards compatibility with legacy callers */
export function isCarUnlocked(
  model: CarModelSpec,
  _level: number,
  ownedCars: string[] = [],
): boolean {
  return isCarOwned(model, ownedCars);
}

export function canBuyCarWithCoins(
  model: CarModelSpec,
  coins: number,
  ownedCars: string[] = [],
): boolean {
  if (isCarOwned(model, ownedCars)) return false;
  return coins >= model.coinPrice;
}

export function buyCarWithCoins(
  model: CarModelSpec,
  coins: number,
  ownedCars: string[],
): { ok: boolean; coins: number; ownedCars: string[]; reason?: string } {
  if (isCarOwned(model, ownedCars)) {
    return { ok: false, coins, ownedCars, reason: `${model.name} is already in your garage.` };
  }
  if (coins < model.coinPrice) {
    return {
      ok: false,
      coins,
      ownedCars,
      reason: `Need ${model.coinPrice - coins} more coins to buy ${model.name}.`,
    };
  }
  const nextOwned = Array.from(new Set([...ownedCars, model.id]));
  return {
    ok: true,
    coins: coins - model.coinPrice,
    ownedCars: nextOwned,
  };
}

export function isMapUnlocked(map: TrackMapSpec, xp: number): boolean {
  return Math.max(0, xp) >= map.unlockXp;
}

export function getFreeStarterCarIds(): string[] {
  return CAR_MODELS.filter((m) => m.freeStarter || m.coinPrice <= 0).map((m) => m.id);
}

export function getNewlyUnlockedMapsByXp(prevXp: number, nextXp: number): TrackMapSpec[] {
  if (nextXp <= prevXp) return [];
  return TRACK_MAPS.filter((m) => m.unlockXp > prevXp && m.unlockXp <= nextXp);
}

// -----------------------------------------------------------------------------
// Difficulty Levels 1..20 (10 separate wins per level, escalating inside each)
// -----------------------------------------------------------------------------
export interface DifficultyState {
  maxUnlocked: number; // 1..20
  winsByLevel: Record<number, number>; // level -> 0..10
}

export function createInitialDifficultyState(): DifficultyState {
  return { maxUnlocked: 1, winsByLevel: {} };
}

export function normalizeDifficultyState(raw?: Partial<DifficultyState>): DifficultyState {
  const winsByLevel: Record<number, number> = {};
  if (raw?.winsByLevel && typeof raw.winsByLevel === 'object') {
    for (const [k, v] of Object.entries(raw.winsByLevel)) {
      const lvl = Math.floor(Number(k));
      if (lvl >= 1 && lvl <= MAX_DIFFICULTY_LEVEL) {
        winsByLevel[lvl] = Math.max(0, Math.min(WINS_PER_DIFFICULTY, Math.floor(Number(v) || 0)));
      }
    }
  }
  let maxUnlocked = Math.max(1, Math.min(MAX_DIFFICULTY_LEVEL, Math.floor(Number(raw?.maxUnlocked ?? 1))));
  // Guarantee consistency if winsByLevel shows a completed level
  for (let lvl = 1; lvl < MAX_DIFFICULTY_LEVEL; lvl++) {
    if ((winsByLevel[lvl] ?? 0) >= WINS_PER_DIFFICULTY && maxUnlocked < lvl + 1) {
      maxUnlocked = lvl + 1;
    }
  }
  return { maxUnlocked, winsByLevel };
}

export function getWinsAtDifficulty(state: DifficultyState, level: number): number {
  return Math.max(0, Math.min(WINS_PER_DIFFICULTY, state.winsByLevel[level] ?? 0));
}

export function recordDifficultyWin(
  state: DifficultyState,
  level: number,
): { nextState: DifficultyState; unlockedNextLevel: number | null; winsNow: number } {
  const lvl = Math.max(1, Math.min(MAX_DIFFICULTY_LEVEL, Math.floor(level)));
  const prevWins = getWinsAtDifficulty(state, lvl);
  const winsNow = Math.min(WINS_PER_DIFFICULTY, prevWins + 1);
  const winsByLevel = { ...state.winsByLevel, [lvl]: winsNow };
  let maxUnlocked = state.maxUnlocked;
  let unlockedNextLevel: number | null = null;
  if (lvl === maxUnlocked && winsNow >= WINS_PER_DIFFICULTY && maxUnlocked < MAX_DIFFICULTY_LEVEL) {
    maxUnlocked += 1;
    unlockedNextLevel = maxUnlocked;
  }
  return {
    nextState: { maxUnlocked, winsByLevel },
    unlockedNextLevel,
    winsNow,
  };
}

export interface AiDifficultyTuning {
  level: number;
  matchIndex: number; // 1..10
  aiSkillMult: number; // scales AI target speed
  rewardMult: number; // scales Coin & XP earnings
  rubberBandStrength: number; // stronger catch-up on harder matches
  nitroChance: number;
  pacePctLabel: number; // e.g., 78..120
}

export function computeAiDifficultyTuning(
  difficultyLevel: number,
  winsAtLevel: number,
): AiDifficultyTuning {
  const lvl = Math.max(1, Math.min(MAX_DIFFICULTY_LEVEL, Math.floor(difficultyLevel)));
  const wins = Math.max(0, Math.min(WINS_PER_DIFFICULTY, Math.floor(winsAtLevel)));
  const matchStep = Math.min(WINS_PER_DIFFICULTY - 1, wins);
  // Level 1 match 1 starts friendly (0.76); escalates +0.014 per win inside the level,
  // and +0.0165 per difficulty level up to a ferocious ~1.20 at Lv.20 match 10!
  const rawSkill = 0.76 + (lvl - 1) * 0.0165 + matchStep * 0.014;
  const aiSkillMult = Number(Math.min(1.22, rawSkill).toFixed(3));
  const rewardMult = Number((1 + (lvl - 1) * 0.08 + matchStep * 0.02).toFixed(2));
  const rubberBandStrength = Number((0.06 + (lvl - 1) * 0.005).toFixed(3));
  const nitroChance = Math.min(1, 0.25 + (lvl - 1) * 0.035 + matchStep * 0.02);
  return {
    level: lvl,
    matchIndex: matchStep + 1,
    aiSkillMult,
    rewardMult,
    rubberBandStrength,
    nitroChance,
    pacePctLabel: Math.round(aiSkillMult * 100),
  };
}

// -----------------------------------------------------------------------------
// Race Rewards: Coins + XP
// -----------------------------------------------------------------------------
export interface RaceRewardInput {
  position: number;
  totalRacers: number;
  mode: RaceMode;
  mapId: MapId;
  difficultyLevel?: number;
  winsAtLevel?: number;
  beatAiTeam?: boolean;
  airCount?: number;
  driftTime?: number;
  isNewRecord?: boolean;
}

export interface RaceRewardBreakdown {
  basePositionXp: number;
  mapBonusXp: number;
  modeBonusXp: number;
  styleBonusXp: number;
  recordBonusXp: number;
  totalXp: number;
  basePositionCoins: number;
  mapBonusCoins: number;
  difficultyBonusCoins: number;
  styleBonusCoins: number;
  totalCoins: number;
}

export function computeRaceReward(input: RaceRewardInput): RaceRewardBreakdown {
  const pos = Math.max(1, Math.floor(input.position));
  const mapSpec = TRACK_MAPS.find((m) => m.id === input.mapId);
  const tuning = computeAiDifficultyTuning(input.difficultyLevel ?? 1, input.winsAtLevel ?? 0);

  const xpPosTable = [180, 115, 70, 45, 35, 30, 25, 20];
  const basePositionXp = xpPosTable[Math.min(pos - 1, xpPosTable.length - 1)] ?? 20;
  const mapBonusXp = mapSpec ? mapSpec.xpBonus : 0;

  let modeBonusXp = 0;
  if (input.mode === 'versus' && input.totalRacers >= 2) {
    modeBonusXp = pos === 1 ? 85 : 40;
  } else if (input.mode === 'coop') {
    modeBonusXp = input.beatAiTeam ? 95 : 35;
  }

  const airCount = Math.max(0, Math.floor(input.airCount ?? 0));
  const driftSec = Math.max(0, input.driftTime ?? 0);
  const styleBonusXp = Math.min(45, airCount * 10) + Math.min(45, Math.floor(driftSec * 6));
  const recordBonusXp = input.isNewRecord ? 50 : 0;

  const subtotalXp = basePositionXp + mapBonusXp + modeBonusXp + styleBonusXp + recordBonusXp;
  const totalXp = Math.round(subtotalXp * tuning.rewardMult);

  // Coin economy: winning pays generously so players can buy cars smoothly!
  const coinPosTable = [240, 140, 85, 50, 40, 35, 30, 25];
  const basePositionCoins = coinPosTable[Math.min(pos - 1, coinPosTable.length - 1)] ?? 25;
  const mapBonusCoins = mapSpec ? mapSpec.coinBonus : 0;
  const styleBonusCoins = Math.min(80, airCount * 15) + Math.min(60, Math.floor(driftSec * 8));
  const subtotalCoins = basePositionCoins + mapBonusCoins + styleBonusCoins + (input.isNewRecord ? 60 : 0);
  const totalCoins = Math.round(subtotalCoins * tuning.rewardMult);
  const difficultyBonusCoins = Math.max(0, totalCoins - subtotalCoins);

  return {
    basePositionXp,
    mapBonusXp,
    modeBonusXp,
    styleBonusXp,
    recordBonusXp,
    totalXp,
    basePositionCoins,
    mapBonusCoins,
    difficultyBonusCoins,
    styleBonusCoins,
    totalCoins,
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
