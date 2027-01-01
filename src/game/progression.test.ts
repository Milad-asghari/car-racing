import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_MODELS, TRACK_MAPS } from './types';
import {
  MAX_DIFFICULTY_LEVEL,
  STARTER_COINS,
  WINS_PER_DIFFICULTY,
  buyCarWithCoins,
  canBuyCarWithCoins,
  computeAiDifficultyTuning,
  computeRaceReward,
  createInitialDifficultyState,
  generateCode,
  getLevelFromXp,
  getLevelProgress,
  getNewlyUnlockedMapsByXp,
  getPairId,
  getWinsAtDifficulty,
  isCarOwned,
  isMapUnlocked,
  normalizeCode,
  recordDifficultyWin,
} from './progression';

test('cars are free starters or purchased with Coins', () => {
  const gt = CAR_MODELS.find((m) => m.id === 'gt')!;
  const rally = CAR_MODELS.find((m) => m.id === 'rally')!;
  const muscle = CAR_MODELS.find((m) => m.id === 'muscle')!;
  const hyper = CAR_MODELS.find((m) => m.id === 'hyper')!;

  assert.equal(isCarOwned(gt, []), true);
  assert.equal(isCarOwned(rally, []), true);
  assert.equal(isCarOwned(muscle, []), false);
  assert.equal(canBuyCarWithCoins(muscle, STARTER_COINS, []), true);
  assert.equal(canBuyCarWithCoins(hyper, STARTER_COINS, []), false);

  const bought = buyCarWithCoins(muscle, STARTER_COINS, ['gt', 'rally']);
  assert.equal(bought.ok, true);
  assert.equal(bought.coins, STARTER_COINS - muscle.coinPrice);
  assert.equal(isCarOwned(muscle, bought.ownedCars), true);

  const tooExpensive = buyCarWithCoins(hyper, bought.coins, bought.ownedCars);
  assert.equal(tooExpensive.ok, false);
  assert.equal(tooExpensive.coins, bought.coins);
});

test('maps unlock progressively with cumulative XP', () => {
  const pass = TRACK_MAPS.find((m) => m.id === 'alpenglow-pass')!;
  const sprint = TRACK_MAPS.find((m) => m.id === 'sunburst-sprint')!;
  const canyon = TRACK_MAPS.find((m) => m.id === 'redrock-canyon')!;
  const glacier = TRACK_MAPS.find((m) => m.id === 'glacier-ridge')!;
  const caldera = TRACK_MAPS.find((m) => m.id === 'volcanic-caldera')!;

  assert.equal(isMapUnlocked(pass, 0), true);
  assert.equal(isMapUnlocked(sprint, 0), false);
  assert.equal(isMapUnlocked(sprint, 250), true);
  assert.equal(isMapUnlocked(canyon, 549), false);
  assert.equal(isMapUnlocked(canyon, 550), true);
  assert.equal(isMapUnlocked(glacier, 1000), true);
  assert.equal(isMapUnlocked(caldera, 1650), true);

  const newly = getNewlyUnlockedMapsByXp(200, 600);
  assert.deepEqual(
    newly.map((m) => m.id),
    ['sunburst-sprint', 'redrock-canyon'],
  );
});

test('difficulty levels 1 to 20 require 10 separate wins each and escalate AI pace', () => {
  let state = createInitialDifficultyState();
  assert.equal(state.maxUnlocked, 1);

  for (let i = 1; i < WINS_PER_DIFFICULTY; i++) {
    const res = recordDifficultyWin(state, 1);
    state = res.nextState;
    assert.equal(res.unlockedNextLevel, null);
    assert.equal(getWinsAtDifficulty(state, 1), i);
  }
  const tenth = recordDifficultyWin(state, 1);
  state = tenth.nextState;
  assert.equal(tenth.unlockedNextLevel, 2);
  assert.equal(state.maxUnlocked, 2);

  const lv1m1 = computeAiDifficultyTuning(1, 0);
  const lv1m10 = computeAiDifficultyTuning(1, 9);
  const lv20m10 = computeAiDifficultyTuning(MAX_DIFFICULTY_LEVEL, 9);
  assert.ok(lv1m10.aiSkillMult > lv1m1.aiSkillMult);
  assert.ok(lv20m10.aiSkillMult > lv1m10.aiSkillMult);
  assert.ok(lv20m10.rewardMult > lv1m1.rewardMult);
});

test('race rewards grant both Coins and XP scaled by position, difficulty, and map', () => {
  const winEasy = computeRaceReward({
    position: 1,
    totalRacers: 4,
    mode: 'solo',
    mapId: 'alpenglow-pass',
    difficultyLevel: 1,
    winsAtLevel: 0,
  });
  const fourthEasy = computeRaceReward({
    position: 4,
    totalRacers: 4,
    mode: 'solo',
    mapId: 'alpenglow-pass',
    difficultyLevel: 1,
    winsAtLevel: 0,
  });
  assert.ok(winEasy.totalCoins > fourthEasy.totalCoins * 2);
  assert.ok(winEasy.totalXp > fourthEasy.totalXp * 2);

  const winHard = computeRaceReward({
    position: 1,
    totalRacers: 4,
    mode: 'solo',
    mapId: 'volcanic-caldera',
    difficultyLevel: 10,
    winsAtLevel: 5,
    airCount: 3,
    driftTime: 5,
    isNewRecord: true,
  });
  assert.ok(winHard.totalCoins > winEasy.totalCoins * 2);
  assert.ok(winHard.totalXp > winEasy.totalXp * 2);
});

test('level progress and friend pair helpers work reliably', () => {
  assert.equal(getLevelFromXp(0), 1);
  assert.equal(getLevelFromXp(250), 2);
  const prog = getLevelProgress(400);
  assert.equal(prog.level, 2);
  assert.equal(prog.fraction, 0.5);

  assert.equal(getPairId('userB', 'userA'), 'userA_userB');
  assert.equal(normalizeCode(' ab-12 cd '), 'AB12CD');
  assert.match(generateCode(8), /^[A-Z0-9]{8}$/);
});
