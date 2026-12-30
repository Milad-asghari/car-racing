import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_MODELS, TRACK_MAPS } from './types';
import {
  computeRaceXpReward,
  generateCode,
  getLevelFromXp,
  getLevelProgress,
  getNewlyUnlockedCars,
  getNewlyUnlockedMaps,
  getPairId,
  getUnlockedCarIdsForLevel,
  isCarUnlocked,
  isMapUnlocked,
  normalizeCode,
} from './progression';

test('starter cars are free and high-tier cars unlock by XP level', () => {
  const gt = CAR_MODELS.find((m) => m.id === 'gt')!;
  const rally = CAR_MODELS.find((m) => m.id === 'rally')!;
  const muscle = CAR_MODELS.find((m) => m.id === 'muscle')!;
  const hyper = CAR_MODELS.find((m) => m.id === 'hyper')!;

  assert.equal(isCarUnlocked(gt, 1, []), true);
  assert.equal(isCarUnlocked(rally, 1, []), true);
  assert.equal(isCarUnlocked(muscle, 1, []), false);
  assert.equal(isCarUnlocked(muscle, 2, []), true);
  assert.equal(isCarUnlocked(hyper, 3, []), false);
  assert.equal(isCarUnlocked(hyper, 4, []), true);
});

test('maps unlock progressively with player level', () => {
  const pass = TRACK_MAPS.find((m) => m.id === 'alpenglow-pass')!;
  const canyon = TRACK_MAPS.find((m) => m.id === 'redrock-canyon')!;
  const glacier = TRACK_MAPS.find((m) => m.id === 'glacier-ridge')!;
  const caldera = TRACK_MAPS.find((m) => m.id === 'volcanic-caldera')!;

  assert.equal(isMapUnlocked(pass, 1), true);
  assert.equal(isMapUnlocked(canyon, 1), true);
  assert.equal(isMapUnlocked(glacier, 1), false);
  assert.equal(isMapUnlocked(glacier, 2), true);
  assert.equal(isMapUnlocked(caldera, 2), false);
  assert.equal(isMapUnlocked(caldera, 3), true);
});

test('level curve and level-up unlock notifications work cleanly', () => {
  assert.equal(getLevelFromXp(0), 1);
  assert.equal(getLevelFromXp(249), 1);
  assert.equal(getLevelFromXp(250), 2);
  assert.equal(getLevelFromXp(600), 3);
  assert.equal(getLevelFromXp(1050), 4);

  const prog = getLevelProgress(425);
  assert.equal(prog.level, 2);
  assert.equal(prog.fraction, 0.5);

  const newCars = getNewlyUnlockedCars(1, 3);
  assert.ok(newCars.some((c) => c.id === 'muscle'));
  assert.ok(newCars.some((c) => c.id === 'gt3'));
  assert.ok(!newCars.some((c) => c.id === 'hyper'));

  const newMaps = getNewlyUnlockedMaps(1, 2);
  assert.equal(newMaps.length, 1);
  assert.equal(newMaps[0].id, 'glacier-ridge');
  assert.deepEqual(getUnlockedCarIdsForLevel(1), ['gt', 'rally']);
});

test('race XP reward scales with finish position, map bonus, mode, and style', () => {
  const winSolo = computeRaceXpReward({
    position: 1,
    totalRacers: 4,
    mode: 'solo',
    mapId: 'alpenglow-pass',
  });
  const fourthSolo = computeRaceXpReward({
    position: 4,
    totalRacers: 4,
    mode: 'solo',
    mapId: 'alpenglow-pass',
  });
  assert.ok(winSolo.totalXp > fourthSolo.totalXp * 2);

  const winVersusHard = computeRaceXpReward({
    position: 1,
    totalRacers: 2,
    mode: 'versus',
    mapId: 'volcanic-caldera',
    airCount: 3,
    driftTime: 5,
    isNewRecord: true,
  });
  assert.ok(winVersusHard.totalXp > winSolo.totalXp + 200);
});

test('friend pair IDs are deterministic and codes normalize safely', () => {
  assert.equal(getPairId('userB', 'userA'), 'userA_userB');
  assert.equal(getPairId('userA', 'userB'), 'userA_userB');
  assert.equal(normalizeCode(' ab-12 cd '), 'AB12CD');
  const code = generateCode(8);
  assert.match(code, /^[A-Z0-9]{8}$/);
});
