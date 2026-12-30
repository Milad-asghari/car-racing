import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackData } from './track';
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

test('guardrail collision keeps car inside road width', () => {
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
