import { CAR_MODELS, CarArchetype, CarModelSpec, ControlInput } from './types';
import {
  ROAD_HALF_WIDTH,
  TrackData,
  isInsideGap,
  projectPointOntoTrack,
  sampleTrackAt,
  signedTrackDelta,
  wrapS,
} from './track';

export const TOTAL_LAPS = 3;
export const CAR_HALF_WIDTH = 1.02;
export const CAR_HALF_LENGTH = 2.25;
export const MAX_WALL_OFFSET = ROAD_HALF_WIDTH - CAR_HALF_WIDTH * 0.92; // stays flush inside widened guardrails
const GRAVITY = 22.0;

export interface CarState {
  id: string;
  name: string;
  isPlayer: boolean;
  colorHex: string;

  // Vehicle archetype & performance tuning
  modelId: CarArchetype;
  topSpeedMs: number;
  nitroTopSpeedMs: number;
  accelMult: number;
  handlingMult: number;
  nitroPower: number;

  // Spatial state
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  angularVel: number;

  // Airborne / ramp / chasm gap physics state
  airY: number;
  airVy: number;
  airPitch: number;
  airborne: boolean;
  onRampId: number;
  landingImpact: number;
  fallingIntoGap: boolean;
  fallHazardLabel: string | null;
  fellInGap: boolean; // transient trigger when player drops past abyss threshold

  // Secondary realistic suspension & visual animation state
  pitch: number;
  roll: number;
  steerAngle: number;
  wheelSpin: number;
  brakeLight: number;
  slipRatio: number;
  drifting: boolean;

  // Drivetrain & boost
  gear: number;
  rpm: number;
  nitro: number;
  nitroActive: boolean;
  padBoostTimer: number;
  padCooldown: number;
  padTriggered: boolean;

  // Track progress & race stats
  trackS: number;
  lateral: number;
  roadPitch: number;
  roadRoll: number;
  wrongWay: boolean;
  lap: number;
  checkpointMask: number;
  totalProgress: number;
  lapStartTime: number;
  currentLapTime: number;
  bestLapTime: number;
  finishTime: number;
  finished: boolean;

  // AI parameters
  aiTargetLane: number;
  aiLaneTimer: number;
  aiSkill: number;

  // Transient impact events consumed by renderer/audio
  wallImpact: number;
  carImpact: number;
}

export interface PhysicsStepContext {
  track: TrackData;
  raceTime: number;
  dt: number;
  playerProgress?: number;
  totalLaps?: number;
}

const GEAR_RATIOS = [0, 3.6, 2.38, 1.72, 1.32, 1.04, 0.85];
const GEAR_MAX_SPEEDS = [16, 17.5, 28.0, 39.5, 51.0, 62.5, 76.0];

export function createCarAtGrid(
  track: TrackData,
  id: string,
  name: string,
  isPlayer: boolean,
  colorHex: string,
  gridIndex: number,
  aiSkill = 1.0,
  modelSpec: CarModelSpec = CAR_MODELS[0],
): CarState {
  const row = Math.floor(gridIndex / 2);
  const col = gridIndex % 2;
  const startS = wrapS(track.length - 12 - row * 10.0, track.length);
  const lateral = col === 0 ? -3.15 : 3.15;
  const sample = sampleTrackAt(track, startS);

  const x = sample.pos.x + sample.right.x * lateral;
  const z = sample.pos.z + sample.right.z * lateral;
  const y = sample.pos.y - lateral * Math.sin(sample.bankAngle);
  const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);

  return {
    id,
    name,
    isPlayer,
    colorHex,
    modelId: modelSpec.id,
    topSpeedMs: modelSpec.topSpeedMs,
    nitroTopSpeedMs: modelSpec.nitroTopSpeedMs,
    accelMult: modelSpec.accelMult,
    handlingMult: modelSpec.handlingMult,
    nitroPower: modelSpec.nitroPower,
    x,
    y,
    z,
    yaw,
    vx: 0,
    vz: 0,
    speed: 0,
    angularVel: 0,
    airY: 0,
    airVy: 0,
    airPitch: 0,
    airborne: false,
    onRampId: -1,
    landingImpact: 0,
    fallingIntoGap: false,
    fallHazardLabel: null,
    fellInGap: false,
    pitch: 0,
    roll: 0,
    steerAngle: 0,
    wheelSpin: 0,
    brakeLight: 0,
    slipRatio: 0,
    drifting: false,
    gear: 1,
    rpm: 1200,
    nitro: 100,
    nitroActive: false,
    padBoostTimer: 0,
    padCooldown: 0,
    padTriggered: false,
    trackS: startS,
    lateral,
    roadPitch: Math.asin(Math.max(-0.5, Math.min(0.5, sample.tangent.y))),
    roadRoll: sample.bankAngle,
    wrongWay: false,
    lap: 1,
    checkpointMask: 0,
    totalProgress: -12 - row * 10.0,
    lapStartTime: 0,
    currentLapTime: 0,
    bestLapTime: 0,
    finishTime: 0,
    finished: false,
    aiTargetLane: lateral,
    aiLaneTimer: 1.5 + gridIndex * 0.7,
    aiSkill,
    wallImpact: 0,
    carImpact: 0,
  };
}

export function computeDrivetrain(speed: number, topSpeedMs = 66.5): { gear: number; rpm: number } {
  if (speed < -0.6) {
    const rRatio = Math.min(1, Math.abs(speed) / GEAR_MAX_SPEEDS[0]);
    return { gear: 0, rpm: 1400 + rRatio * 5600 };
  }
  const scale = Math.max(0.85, topSpeedMs / 66.5);
  const absSpeed = Math.max(0, speed);
  let gear = 1;
  for (let g = 1; g <= 6; g++) {
    gear = g;
    if (absSpeed < GEAR_MAX_SPEEDS[g] * scale * 0.94) break;
  }
  const minS = gear === 1 ? 0 : GEAR_MAX_SPEEDS[gear - 1] * scale * 0.56;
  const maxS = GEAR_MAX_SPEEDS[gear] * scale;
  const frac = Math.max(0, Math.min(1, (absSpeed - minS) / Math.max(1, maxS - minS)));
  const rpm = 1150 + frac * 7100;
  return { gear, rpm };
}

export function stepCarPhysics(car: CarState, input: ControlInput, ctx: PhysicsStepContext): void {
  const dt = Math.min(ctx.dt, 0.05);
  if (dt <= 0) return;

  const targetLaps = ctx.totalLaps ?? TOTAL_LAPS;
  const maxWallOffset = ctx.track.halfWidth - CAR_HALF_WIDTH * 0.92;

  car.wallImpact = 0;
  car.carImpact = 0;
  car.landingImpact = 0;
  car.padTriggered = false;
  car.fellInGap = false;
  car.padCooldown = Math.max(0, car.padCooldown - dt);
  car.padBoostTimer = Math.max(0, car.padBoostTimer - dt);

  // If falling inside an abyss gap, drop dramatically until reset threshold
  if (car.fallingIntoGap) {
    car.airVy -= GRAVITY * 1.4 * dt;
    car.airY += car.airVy * dt;
    car.airPitch = Math.max(-0.9, car.airPitch - 1.35 * dt);
    car.x += car.vx * 0.35 * dt;
    car.z += car.vz * 0.35 * dt;
    const projFall = projectPointOntoTrack(ctx.track, car.x, car.z, car.trackS);
    car.y = projFall.height + car.airY;
    if (car.airY <= -9.5) {
      if (car.isPlayer) {
        car.fellInGap = true;
      } else {
        // AI respawns smoothly before the gap approach
        const gap = isInsideGap(ctx.track, car.trackS, -12);
        const safeS = gap
          ? wrapS(gap.s - gap.length * 0.5 - 32, ctx.track.length)
          : wrapS(car.trackS - 30, ctx.track.length);
        const smp = sampleTrackAt(ctx.track, safeS);
        car.x = smp.pos.x;
        car.z = smp.pos.z;
        car.y = smp.pos.y;
        car.yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
        car.vx = smp.tangent.x * 28;
        car.vz = smp.tangent.z * 28;
        car.speed = 28;
        car.airY = 0;
        car.airVy = 0;
        car.airPitch = 0;
        car.airborne = false;
        car.fallingIntoGap = false;
        car.fallHazardLabel = null;
        car.trackS = safeS;
      }
    }
    return;
  }

  const fwdX = -Math.sin(car.yaw);
  const fwdZ = -Math.cos(car.yaw);
  const rightX = Math.cos(car.yaw);
  const rightZ = -Math.sin(car.yaw);

  let forwardVel = car.vx * fwdX + car.vz * fwdZ;
  let lateralVel = car.vx * rightX + car.vz * rightZ;

  const speedNorm = Math.min(1, Math.abs(forwardVel) / Math.max(55, car.topSpeedMs * 0.85));
  const maxSteer = 0.58 * (1 - 0.48 * speedNorm) * (0.9 + car.handlingMult * 0.12);
  const targetSteer = input.steer * maxSteer;
  const steerRate = (input.steer === 0 ? 9.5 : 6.8) * (0.9 + car.handlingMult * 0.12);
  car.steerAngle += (targetSteer - car.steerAngle) * Math.min(1, steerRate * dt);

  const manualNitro = input.nitro && car.nitro > 4 && input.throttle > 0.1 && forwardVel > 6;
  const padNitro = car.padBoostTimer > 0 && forwardVel > 4;
  const canNitro = manualNitro || padNitro;
  car.nitroActive = canNitro;
  if (manualNitro && !padNitro) {
    car.nitro = Math.max(0, car.nitro - 26 * dt);
  } else if (!canNitro) {
    const driftBonus = car.drifting ? 15 : 0;
    car.nitro = Math.min(100, car.nitro + (3.6 + driftBonus) * dt);
  }

  const topSpeed = canNitro ? car.nitroTopSpeedMs + (padNitro ? 4.5 : 0) : car.topSpeedMs;
  const torqueCurve = 1.0 - 0.52 * Math.pow(Math.max(0, forwardVel) / topSpeed, 1.5);
  const gearFactor = Math.min(1.45, GEAR_RATIOS[Math.max(1, car.gear)] * 0.42);
  let accel = 0;

  if (!car.airborne && input.throttle > 0) {
    const boostMult = canNitro ? 1.5 * car.nitroPower * (padNitro ? 1.15 : 1.0) : 1.0;
    accel +=
      input.throttle *
      (15.2 + 7.2 * gearFactor) *
      car.accelMult *
      Math.max(0.32, torqueCurve) *
      boostMult;
  } else if (padNitro) {
    accel += 20.0 * car.nitroPower;
  }

  let braking = false;
  if (input.brake > 0 && !car.airborne) {
    if (forwardVel > 1.2) {
      accel -= input.brake * 34.0 * (0.9 + car.handlingMult * 0.1);
      braking = true;
    } else {
      accel -= input.brake * 13.5 * car.accelMult;
    }
  }

  if (input.handbrake && Math.abs(forwardVel) > 4 && !car.airborne) {
    accel -= Math.sign(forwardVel) * 14.0;
    braking = true;
  }

  const projBefore = projectPointOntoTrack(ctx.track, car.x, car.z, car.trackS);
  const trackForwardDot = fwdX * projBefore.sample.tangent.x + fwdZ * projBefore.sample.tangent.z;
  if (!car.airborne) {
    accel -= projBefore.sample.tangent.y * trackForwardDot * 6.5;
  }

  const aeroFactor = 0.0022 * Math.pow(66.5 / car.topSpeedMs, 1.45);
  const aeroDrag = aeroFactor * forwardVel * Math.abs(forwardVel);
  const rollingDrag = (car.airborne ? 0.012 : 0.032) * forwardVel;
  accel -= aeroDrag + rollingDrag;

  if (!car.airborne && Math.abs(projBefore.lateral) > ctx.track.halfWidth - 0.8) {
    accel -= forwardVel * 0.65;
  }

  const prevForwardVel = forwardVel;
  forwardVel += accel * dt;

  if (forwardVel > topSpeed) {
    forwardVel += (topSpeed - forwardVel) * Math.min(1, 3.5 * dt);
  }
  if (forwardVel < -16) {
    forwardVel = -16;
  }
  if (input.throttle === 0 && input.brake === 0 && !padNitro && Math.abs(forwardVel) < 0.15) {
    forwardVel = 0;
  }

  const steerDir = forwardVel >= -0.2 ? 1 : -1;
  const lowSpeedTurn = Math.min(1, Math.abs(forwardVel) / 7.5);
  const driftMultiplier = input.handbrake ? 1.55 : 1.0;
  const airSteerMult = car.airborne ? 0.25 : 1.0;
  const targetYawRate =
    -input.steer *
    lowSpeedTurn *
    (2.22 - 0.78 * speedNorm) *
    car.handlingMult *
    steerDir *
    driftMultiplier *
    airSteerMult;

  car.angularVel += (targetYawRate - car.angularVel) * Math.min(1, (input.handbrake ? 7.5 : 10.5) * dt);
  car.yaw += car.angularVel * dt;

  const newFwdX = -Math.sin(car.yaw);
  const newFwdZ = -Math.cos(car.yaw);
  const newRightX = Math.cos(car.yaw);
  const newRightZ = -Math.sin(car.yaw);

  const lateralGrip = car.airborne ? 0.45 : input.handbrake ? 2.8 : 7.8 * (0.85 + car.handlingMult * 0.18);
  const cornerSlip = car.airborne ? 0 : -car.angularVel * forwardVel * (input.handbrake ? 0.14 : 0.06);
  lateralVel += cornerSlip * dt;
  lateralVel *= Math.exp(-lateralGrip * dt);

  car.vx = newFwdX * forwardVel + newRightX * lateralVel;
  car.vz = newFwdZ * forwardVel + newRightZ * lateralVel;

  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.speed = forwardVel;

  const absLat = Math.abs(lateralVel);
  car.slipRatio = car.airborne
    ? 0
    : Math.max(
        0,
        Math.min(1, (absLat - 1.1) / 9.5 + (input.handbrake && Math.abs(forwardVel) > 8 ? 0.45 : 0)),
      );
  car.drifting = !car.airborne && car.slipRatio > 0.28 && Math.abs(forwardVel) > 10;

  const proj = projectPointOntoTrack(ctx.track, car.x, car.z, projBefore.s);
  const prevS = car.trackS;
  car.trackS = proj.s;
  car.lateral = proj.lateral;

  // Check Nitro Boost Pads
  if (!car.airborne && car.padCooldown <= 0 && Math.abs(forwardVel) > 4) {
    for (const pad of ctx.track.nitroPads) {
      const ds = signedTrackDelta(pad.s, proj.s, ctx.track.length);
      if (Math.abs(ds) <= pad.length * 0.55 && Math.abs(proj.lateral - pad.lateral) <= pad.width * 0.58) {
        car.nitro = Math.min(100, car.nitro + 42);
        car.padBoostTimer = 1.65;
        car.padCooldown = 1.4;
        car.padTriggered = true;
        break;
      }
    }
  }

  // Check Launch Ramps
  let activeRampHeight = 0;
  let activeRampPitch = 0;
  let activeRampId = -1;
  let activeRampSlope = 0;

  for (const ramp of ctx.track.ramps) {
    const ds = signedTrackDelta(ramp.s, proj.s, ctx.track.length);
    if (
      Math.abs(ds) <= ramp.length * 0.52 &&
      Math.abs(proj.lateral - ramp.lateral) <= ramp.width * 0.54
    ) {
      const progress = Math.max(0, Math.min(1, (ds + ramp.length * 0.5) / ramp.length));
      activeRampHeight = ramp.height * Math.pow(progress, 1.35);
      activeRampSlope = (1.35 * ramp.height * Math.pow(Math.max(0.15, progress), 0.35)) / ramp.length;
      activeRampPitch = Math.atan(activeRampSlope);
      activeRampId = ramp.id;
      break;
    }
  }

  // Determine whether car is currently over an open chasm gap
  const activeGap = isInsideGap(ctx.track, proj.s, 1.1);

  if (car.airborne) {
    car.airVy -= GRAVITY * dt;
    car.airY += car.airVy * dt;
    const flightPitch = Math.max(-0.22, Math.min(0.28, car.airVy * 0.022));
    car.airPitch += (flightPitch - car.airPitch) * Math.min(1, 5.5 * dt);

    if (activeGap) {
      if (car.airY <= -0.25) {
        // Missed the landing ledge — fall into the chasm!
        car.fallingIntoGap = true;
        car.fallHazardLabel = activeGap.label;
        car.airborne = false;
      }
    } else if (car.airY <= activeRampHeight) {
      car.landingImpact = Math.min(1, Math.abs(car.airVy) / 14);
      car.airY = activeRampHeight;
      car.airVy = 0;
      car.airborne = false;
      car.onRampId = activeRampId;
      car.pitch = Math.min(0.08, car.landingImpact * 0.09);
    }
  } else {
    if (activeRampId !== -1) {
      car.airY = activeRampHeight;
      car.airPitch += (activeRampPitch - car.airPitch) * Math.min(1, 16 * dt);
      car.onRampId = activeRampId;
      car.airVy = Math.max(0, forwardVel * activeRampSlope);
    } else if (car.onRampId !== -1) {
      const ramp = ctx.track.ramps[car.onRampId];
      car.onRampId = -1;
      if (ramp && Math.abs(forwardVel) > 9.5) {
        const lipSlope = (1.35 * ramp.height) / ramp.length;
        const launchBoost = ramp.isGapLaunch ? 1.28 : 1.18;
        car.airborne = true;
        car.airY = ramp.height;
        car.airVy = Math.min(18.0, Math.abs(forwardVel) * lipSlope * launchBoost);
        car.airPitch = Math.atan(lipSlope);
      } else if (activeGap) {
        // Rolled off ramp into abyss too slowly
        car.fallingIntoGap = true;
        car.fallHazardLabel = activeGap.label;
        car.airVy = -2.0;
      } else {
        car.airY = 0;
        car.airPitch = 0;
      }
    } else if (activeGap) {
      // Drove directly into the chasm without jumping!
      car.fallingIntoGap = true;
      car.fallHazardLabel = activeGap.label;
      car.airVy = -2.5;
    } else {
      car.airY = 0;
      car.airPitch += (0 - car.airPitch) * Math.min(1, 12 * dt);
    }
  }

  car.y = proj.height + car.airY;

  const roadPitch = Math.asin(Math.max(-0.45, Math.min(0.45, proj.sample.tangent.y)));
  car.roadPitch += (roadPitch - car.roadPitch) * Math.min(1, 14 * dt);
  car.roadRoll += (proj.sample.bankAngle - car.roadRoll) * Math.min(1, 14 * dt);

  if (Math.abs(proj.lateral) > maxWallOffset) {
    const side = Math.sign(proj.lateral);
    const excess = Math.abs(proj.lateral) - maxWallOffset;
    car.x -= proj.sample.right.x * side * excess;
    car.z -= proj.sample.right.z * side * excess;
    car.lateral = side * maxWallOffset;

    const vDotN = (car.vx * proj.sample.right.x + car.vz * proj.sample.right.z) * side;
    if (vDotN > 0) {
      car.vx -= proj.sample.right.x * side * vDotN * 1.25;
      car.vz -= proj.sample.right.z * side * vDotN * 1.25;
      car.wallImpact = Math.min(1, vDotN / 14);
      const scrapeDamp = Math.exp(-0.95 * dt);
      car.vx *= scrapeDamp;
      car.vz *= scrapeDamp;
      car.speed = car.vx * newFwdX + car.vz * newFwdZ;
    }

    const trackYaw = Math.atan2(-proj.sample.tangent.x, -proj.sample.tangent.z);
    let yawDiff = trackYaw - car.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    car.yaw += yawDiff * Math.min(1, 4.2 * dt);
  }

  const headingDot = newFwdX * proj.sample.tangent.x + newFwdZ * proj.sample.tangent.z;
  car.wrongWay = headingDot < -0.35 && forwardVel > 3.5;

  const longAccel = (forwardVel - prevForwardVel) / dt;
  const targetPitch = Math.max(-0.075, Math.min(0.065, -longAccel * 0.0028));
  const targetRoll = car.airborne
    ? 0
    : Math.max(-0.095, Math.min(0.095, -car.angularVel * Math.min(1, Math.abs(forwardVel) / 28) * 0.048));
  car.pitch += (targetPitch - car.pitch) * Math.min(1, 8.5 * dt);
  car.roll += (targetRoll - car.roll) * Math.min(1, 8.5 * dt);

  car.wheelSpin += (forwardVel / 0.34) * dt;
  car.brakeLight += ((braking ? 1 : 0) - car.brakeLight) * Math.min(1, 14 * dt);

  const dtInfo = computeDrivetrain(forwardVel, car.topSpeedMs);
  car.gear = dtInfo.gear;
  car.rpm += (dtInfo.rpm - car.rpm) * Math.min(1, 12 * dt);

  const quarter = Math.floor((proj.s / ctx.track.length) * 4) % 4;
  if (quarter === 0 && (car.checkpointMask & 0b0111) === 0b0111) {
    const delta = signedTrackDelta(prevS, proj.s, ctx.track.length);
    if (delta > 0 && prevS > ctx.track.length * 0.8 && proj.s < ctx.track.length * 0.25) {
      const lapDuration = ctx.raceTime - car.lapStartTime;
      if (lapDuration > 6) {
        if (car.bestLapTime === 0 || lapDuration < car.bestLapTime) {
          car.bestLapTime = lapDuration;
        }
        car.lapStartTime = ctx.raceTime;
        car.checkpointMask = 1;
        if (car.lap >= targetLaps) {
          if (!car.finished) {
            car.finished = true;
            car.finishTime = ctx.raceTime;
          }
        } else {
          car.lap += 1;
        }
      }
    }
  } else {
    car.checkpointMask |= 1 << quarter;
  }

  car.currentLapTime = Math.max(0, ctx.raceTime - car.lapStartTime);

  let sForProgress = proj.s;
  if (car.lap === 1 && (car.checkpointMask & 0b0010) === 0 && proj.s > ctx.track.length * 0.8) {
    sForProgress = proj.s - ctx.track.length;
  }
  car.totalProgress = (car.lap - 1) * ctx.track.length + sForProgress;
}

export function resolveCarCollisions(cars: CarState[]): void {
  const minDist = 2.45;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (a.fallingIntoGap || b.fallingIntoGap) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001 && dist < minDist) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const relVx = b.vx - a.vx;
        const relVz = b.vz - a.vz;
        const relDot = relVx * nx + relVz * nz;
        if (relDot < 0) {
          const impulse = -relDot * 0.65;
          a.vx -= nx * impulse;
          a.vz -= nz * impulse;
          b.vx += nx * impulse;
          b.vz += nz * impulse;
          const impact = Math.min(1, Math.abs(relDot) / 14);
          a.carImpact = Math.max(a.carImpact, impact);
          b.carImpact = Math.max(b.carImpact, impact);
        }
      }
    }
  }
}

export function computeAiInput(
  car: CarState,
  cars: CarState[],
  track: TrackData,
  dt: number,
  playerProgress?: number,
  rubberBandStrength = 0.1,
): ControlInput {
  car.aiLaneTimer -= dt;
  if (car.aiLaneTimer <= 0) {
    car.aiLaneTimer = 2.2 + Math.random() * 2.5;
    car.aiTargetLane = (Math.random() - 0.5) * Math.max(6.4, track.halfWidth * 1.15);
  }

  let avoidOffset = 0;
  for (const other of cars) {
    if (other.id === car.id) continue;
    const ds = signedTrackDelta(car.trackS, other.trackS, track.length);
    if (ds > 2 && ds < 16 && Math.abs(other.lateral - car.aiTargetLane) < 2.6) {
      avoidOffset = other.lateral > 0 ? -3.4 : 3.4;
    }
  }

  // If approaching a Jump Gap, lock cleanly onto the center ramp at full throttle + nitro!
  let approachingGap = false;
  for (const gap of track.gaps) {
    const ds = signedTrackDelta(car.trackS, gap.s, track.length);
    if (ds > 0 && ds < 80) {
      approachingGap = true;
      break;
    }
  }

  const maxLane = track.halfWidth - 3.0;
  const desiredLane = approachingGap
    ? 0
    : Math.max(-maxLane, Math.min(maxLane, car.aiTargetLane + avoidOffset));
  const lookAheadDist = Math.max(12, Math.min(30, 12 + car.speed * 0.34));
  const targetSample = sampleTrackAt(track, car.trackS + lookAheadDist);
  const tx = targetSample.pos.x + targetSample.right.x * desiredLane;
  const tz = targetSample.pos.z + targetSample.right.z * desiredLane;

  const dx = tx - car.x;
  const dz = tz - car.z;
  const desiredYaw = Math.atan2(-dx, -dz);
  let yawError = desiredYaw - car.yaw;
  while (yawError > Math.PI) yawError -= Math.PI * 2;
  while (yawError < -Math.PI) yawError += Math.PI * 2;

  const steer = Math.max(-1, Math.min(1, -yawError * 2.4));

  const nearCurve = Math.abs(sampleTrackAt(track, car.trackS + 14).curvature);
  const farCurve = Math.abs(sampleTrackAt(track, car.trackS + 34).curvature);
  const maxCurve = Math.max(nearCurve, farCurve * 0.85);

  let rubberBand = 1.0;
  if (playerProgress !== undefined) {
    const gap = car.totalProgress - playerProgress;
    if (gap > 95) rubberBand = Math.max(0.84, 1 - rubberBandStrength);
    else if (gap < -95) rubberBand = Math.min(1.16, 1 + rubberBandStrength);
  }

  const baseTargetSpeed = Math.max(26, Math.min(68, 66 - maxCurve * 1900)) * car.aiSkill * rubberBand;

  let throttle = 1;
  let brake = 0;
  if (!approachingGap) {
    if (car.speed > baseTargetSpeed + 4) {
      throttle = 0.1;
      brake = 0.65;
    } else if (car.speed > baseTargetSpeed) {
      throttle = 0.45;
    }
  }

  const nitro =
    (approachingGap && car.nitro > 10) ||
    (maxCurve < 0.008 && car.speed > 26 && car.speed < baseTargetSpeed - 3 && car.nitro > 40);

  return { throttle, brake, steer, handbrake: false, nitro };
}

export function sortStandings(cars: CarState[]): CarState[] {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}
