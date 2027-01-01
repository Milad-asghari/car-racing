import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackData, sampleTrackAt } from './track';
import {
  MAX_WALL_OFFSET,
  TOTAL_LAPS,
  computeAiInput,
  computeDrivetrain,
  createCarAtGrid,
  resolveCarCollisions,
  sortStandings,
  stepCarPhysics,
} from './physics';

const track = buildTrackData(480);

test('car accelerates strongly and shifts up through gears under throttle', () => {
  const car = createCarAtGrid(track, 'p1', 'Player', true, '#b92b27', 0);
  let raceTime = 0;
  for (let i = 0; i < 180; i++) {
    const dt = 1 / 60;
    raceTime += dt;
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      { track, raceTime, dt },
    );
  }
  assert.ok(car.speed > 40, `Expected speed > 40 m/s after 3s throttle, got ${car.speed}`);
  assert.ok(car.gear >= 4, `Expected gear >= 4, got ${car.gear}`);
});

test('steering right turns car toward positive right vector', () => {
  const car = createCarAtGrid(track, 'p1', 'Player', true, '#b92b27', 0);
  const startYaw = car.yaw;
  let raceTime = 0;
  for (let i = 0; i < 90; i++) {
    const dt = 1 / 60;
    raceTime += dt;
    stepCarPhysics(
      car,
      { throttle: 0.9, brake: 0, steer: 1, handbrake: false, nitro: false },
      { track, raceTime, dt },
    );
  }
  assert.ok(car.yaw < startYaw - 0.1, `Expected yaw to decrease when steering right (${startYaw} -> ${car.yaw})`);
});

test('guardrail collision keeps car inside widened road width', () => {
  const car = createCarAtGrid(track, 'p1', 'Player', true, '#b92b27', 0);
  let raceTime = 0;
  for (let i = 0; i < 240; i++) {
    const dt = 1 / 60;
    raceTime += dt;
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 1, handbrake: false, nitro: false },
      { track, raceTime, dt },
    );
    assert.ok(
      Math.abs(car.lateral) <= MAX_WALL_OFFSET + 0.05,
      `Car escaped guardrail: lateral=${car.lateral}, max=${MAX_WALL_OFFSET}`,
    );
  }
});

test('car-to-car collision separates overlapping vehicles', () => {
  const a = createCarAtGrid(track, 'a', 'A', true, '#b92b27', 0);
  const b = createCarAtGrid(track, 'b', 'B', false, '#254b85', 1);
  b.x = a.x + 1.0;
  b.z = a.z;
  a.vx = 10;
  b.vx = -5;
  resolveCarCollisions([a, b]);
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(dist > 1.8, `Expected separated distance > 1.8, got ${dist}`);
  assert.ok(a.carImpact > 0 && b.carImpact > 0);
});

test('drivetrain returns reverse gear for negative speed and higher gears for high speed', () => {
  assert.equal(computeDrivetrain(-5).gear, 0);
  assert.equal(computeDrivetrain(10).gear, 1);
  assert.ok(computeDrivetrain(58).gear >= 5);
});

test('AI driver drives forward reliably around the circuit without getting stuck', () => {
  const ai = createCarAtGrid(track, 'ai1', 'Rival', false, '#254b85', 1, 1.0);
  let raceTime = 0;
  for (let i = 0; i < 600; i++) {
    const dt = 1 / 60;
    raceTime += dt;
    const input = computeAiInput(ai, [ai], track, dt);
    stepCarPhysics(ai, input, { track, raceTime, dt });
  }
  assert.ok(ai.totalProgress > 250, `Expected AI to cover >250m in 10s, got ${ai.totalProgress}`);
});

test('sortStandings ranks finished cars ahead of unfinished cars', () => {
  const a = createCarAtGrid(track, 'a', 'A', true, '#b92b27', 0);
  const b = createCarAtGrid(track, 'b', 'B', false, '#254b85', 1);
  a.lap = TOTAL_LAPS;
  a.finished = true;
  a.finishTime = 95.4;
  b.totalProgress = track.length * TOTAL_LAPS - 5;
  const ranked = sortStandings([b, a]);
  assert.equal(ranked[0].id, 'a');
});

test('different car models achieve distinct speeds under identical throttle', async () => {
  const { CAR_MODELS } = await import('./types');
  const hyperSpec = CAR_MODELS.find((m) => m.id === 'hyper')!;
  const rallySpec = CAR_MODELS.find((m) => m.id === 'rally')!;
  const hyper = createCarAtGrid(track, 'h', 'Hyper', true, '#d0d7de', 0, 1.0, hyperSpec);
  const rally = createCarAtGrid(track, 'r', 'Rally', true, '#1d4d3e', 0, 1.0, rallySpec);
  hyper.x = 0;
  rally.x = 0;
  let t = 0;
  for (let i = 0; i < 105; i++) {
    const dt = 1 / 60;
    t += dt;
    stepCarPhysics(hyper, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false }, { track, raceTime: t, dt });
    stepCarPhysics(rally, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false }, { track, raceTime: t, dt });
  }
  assert.ok(hyper.topSpeedMs > rally.topSpeedMs + 15);
  assert.ok(hyper.speed > rally.speed + 5, `Expected Vespera V12 (${hyper.speed}) faster than Kestrel Evo (${rally.speed})`);
});

test('nitro pad refills nitro and triggers boost burst', () => {
  const pad = track.nitroPads[0];
  const smp = sampleTrackAt(track, pad.s - 2);
  const car = createCarAtGrid(track, 'p1', 'Player', true, '#b92b27', 0);
  car.x = smp.pos.x + smp.right.x * pad.lateral;
  car.z = smp.pos.z + smp.right.z * pad.lateral;
  car.y = smp.pos.y;
  car.yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
  car.trackS = smp.s;
  car.vx = smp.tangent.x * 35;
  car.vz = smp.tangent.z * 35;
  car.speed = 35;
  car.nitro = 20;

  let triggered = false;
  for (let i = 0; i < 20; i++) {
    stepCarPhysics(car, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false }, { track, raceTime: i / 60, dt: 1 / 60 });
    if (car.padTriggered) triggered = true;
  }
  assert.ok(triggered, 'Expected nitro pad to trigger when driving across it');
  assert.ok(car.padBoostTimer > 0, 'Expected active pad boost timer');
  assert.ok(car.nitro > 45, `Expected nitro refill > 45, got ${car.nitro}`);
});

test('launch ramp lifts car airborne and gravity lands it back on road', () => {
  const ramp = track.ramps[0];
  const smp = sampleTrackAt(track, ramp.s - ramp.length * 0.6);
  const car = createCarAtGrid(track, 'p1', 'Player', true, '#b92b27', 0);
  car.x = smp.pos.x + smp.right.x * ramp.lateral;
  car.z = smp.pos.z + smp.right.z * ramp.lateral;
  car.y = smp.pos.y;
  car.yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
  car.trackS = smp.s;
  car.vx = smp.tangent.x * 45;
  car.vz = smp.tangent.z * 45;
  car.speed = 45;

  let maxAirY = 0;
  let wentAirborne = false;
  let landed = false;
  for (let i = 0; i < 120; i++) {
    stepCarPhysics(car, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false }, { track, raceTime: i / 60, dt: 1 / 60 });
    if (car.airborne) wentAirborne = true;
    if (car.airY > maxAirY) maxAirY = car.airY;
    if (wentAirborne && !car.airborne && car.landingImpact > 0) landed = true;
  }
  assert.ok(wentAirborne, 'Expected car to launch airborne off ramp lip');
  assert.ok(maxAirY > ramp.height + 0.5, `Expected jump peak above ramp height, got ${maxAirY}`);
  assert.ok(landed, 'Expected gravity to land car cleanly back onto road');
});

test('entering canyon jump gap slowly drops player and triggers fellInGap restart flag', () => {
  const canyon = buildTrackData(480, 'redrock-canyon');
  const gap = canyon.gaps[0];
  const smp = sampleTrackAt(canyon, gap.s);
  const car = createCarAtGrid(canyon, 'p1', 'Player', true, '#b92b27', 0);
  car.x = smp.pos.x;
  car.z = smp.pos.z;
  car.y = smp.pos.y;
  car.yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
  car.trackS = smp.s;
  car.vx = smp.tangent.x * 4;
  car.vz = smp.tangent.z * 4;
  car.speed = 4;

  let startedFalling = false;
  let triggeredRestart = false;
  for (let i = 0; i < 120; i++) {
    stepCarPhysics(car, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false }, { track: canyon, raceTime: i / 60, dt: 1 / 60 });
    if (car.fallingIntoGap) startedFalling = true;
    if (car.fellInGap) triggeredRestart = true;
  }
  assert.ok(startedFalling, 'Expected car entering abyss without jumping to begin falling');
  assert.ok(triggeredRestart, 'Expected fellInGap trigger once car falls past threshold');
});

test('high-speed jump off gap launch ramp clears canyon chasm safely', () => {
  const canyon = buildTrackData(480, 'redrock-canyon');
  const gap = canyon.gaps[0];
  const launch = canyon.ramps.find((r) => r.isGapLaunch)!;
  const smp = sampleTrackAt(canyon, launch.s - launch.length * 0.6);
  const car = createCarAtGrid(canyon, 'p1', 'Player', true, '#b92b27', 0);
  car.x = smp.pos.x;
  car.z = smp.pos.z;
  car.y = smp.pos.y;
  car.yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
  car.trackS = smp.s;
  car.vx = smp.tangent.x * 58;
  car.vz = smp.tangent.z * 58;
  car.speed = 58;

  let wentAirborne = false;
  let fell = false;
  for (let i = 0; i < 120; i++) {
    stepCarPhysics(car, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: true }, { track: canyon, raceTime: i / 60, dt: 1 / 60 });
    if (car.airborne) wentAirborne = true;
    if (car.fallingIntoGap || car.fellInGap) fell = true;
    if (wentAirborne && !car.airborne && car.trackS > gap.s) break;
  }
  assert.ok(wentAirborne, 'Expected car to launch airborne off gap ramp');
  assert.equal(fell, false, 'Expected fast jump to clear the canyon chasm without falling');
});
