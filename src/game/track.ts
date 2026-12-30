export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackSample {
  s: number; // cumulative arc length in meters
  t: number; // normalized 0..1
  pos: Vec3;
  tangent: Vec3;
  right: Vec3;
  up: Vec3;
  curvature: number; // signed horizontal curvature (+ right turn, - left turn)
  bankAngle: number; // radians, road cross-slope for realistic banked turns
  halfWidth: number;
}

export interface RampSpec {
  id: number;
  s: number; // arc-length center of ramp along track
  lateral: number; // lateral offset from road center
  length: number; // ramp longitudinal length (m)
  width: number; // ramp width (m)
  height: number; // lip height above tarmac (m)
}

export interface NitroPadSpec {
  id: number;
  s: number; // arc-length center of pad along track
  lateral: number; // lateral offset from road center
  length: number; // pad longitudinal length (m)
  width: number; // pad width (m)
}

export interface TrackData {
  samples: TrackSample[];
  length: number;
  halfWidth: number;
  controlPoints: Vec3[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  ramps: RampSpec[];
  nitroPads: NitroPadSpec[];
}

export const ROAD_HALF_WIDTH = 6.8; // 13.6m wide mountain pass highway (plenty of room for 2-wide racing + drifting)

/**
 * Hand-sculpted closed alpine mountain circuit.
 * Starts on a straight overlook facing directly toward the dramatic sunset mountain valley & peaks.
 * Includes sweeping fast curves, climbing switchbacks, a ridge straightaway, rock tunnel bend, and downhill hairpins.
 */
const CONTROL_POINTS: Vec3[] = [
  // Start / Finish overlook straight heading dead straight toward -Z (the blazing sunset horizon)
  { x: 0, y: 18.0, z: 100 },
  { x: 0, y: 18.0, z: 30 },
  { x: 0, y: 18.0, z: -45 },
  { x: -6, y: 20.0, z: -120 },
  // Sweeping left alpine crest curve
  { x: -58, y: 25.0, z: -175 },
  { x: -135, y: 31.0, z: -195 },
  { x: -205, y: 35.5, z: -165 },
  // High mountain ridge pass (north-west hairpin)
  { x: -240, y: 39.0, z: -98 },
  { x: -215, y: 41.0, z: -20 },
  // Dramatic cliffside S-bends climbing east-south
  { x: -158, y: 38.5, z: 18 },
  { x: -135, y: 34.0, z: 85 },
  { x: -182, y: 29.0, z: 155 },
  // Southern canyon sweeping hairpin returning east
  { x: -150, y: 24.5, z: 228 },
  { x: -65, y: 21.0, z: 252 },
  { x: 25, y: 19.5, z: 238 },
  // Smooth sweeping entry onto the straightaway
  { x: 46, y: 18.5, z: 198 },
  { x: 0, y: 18.0, z: 158 },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function evaluateClosedSpline(points: Vec3[], u: number): Vec3 {
  const n = points.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const seg = Math.floor(scaled) % n;
  const lt = scaled - Math.floor(scaled);

  const p0 = points[(seg - 1 + n) % n];
  const p1 = points[seg];
  const p2 = points[(seg + 1) % n];
  const p3 = points[(seg + 2) % n];

  return {
    x: catmullRom(p0.x, p1.x, p2.x, p3.x, lt),
    y: catmullRom(p0.y, p1.y, p2.y, p3.y, lt),
    z: catmullRom(p0.z, p1.z, p2.z, p3.z, lt),
  };
}

export function buildTrackData(sampleCount = 480): TrackData {
  const rawPositions: Vec3[] = [];
  for (let i = 0; i < sampleCount; i++) {
    rawPositions.push(evaluateClosedSpline(CONTROL_POINTS, i / sampleCount));
  }

  // Compute cumulative arc lengths
  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i <= sampleCount; i++) {
    const a = rawPositions[i - 1];
    const b = rawPositions[i % sampleCount];
    totalLen += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    cumLen.push(totalLen);
  }

  // Resample uniformly by arc length for smooth rendering & accurate physics projection
  const uniformPositions: Vec3[] = [];
  let cursor = 0;
  for (let i = 0; i < sampleCount; i++) {
    const targetS = (i / sampleCount) * totalLen;
    while (cursor < sampleCount - 1 && cumLen[cursor + 1] < targetS) {
      cursor++;
    }
    const segStart = cumLen[cursor];
    const segEnd = cumLen[cursor + 1];
    const alpha = segEnd > segStart ? (targetS - segStart) / (segEnd - segStart) : 0;
    const a = rawPositions[cursor];
    const b = rawPositions[(cursor + 1) % sampleCount];
    uniformPositions.push({
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      z: a.z + (b.z - a.z) * alpha,
    });
  }

  const samples: TrackSample[] = [];
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  // First pass: tangents, curvature
  const rawCurvature: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const prev = uniformPositions[(i - 2 + sampleCount) % sampleCount];
    const curr = uniformPositions[i];
    const next = uniformPositions[(i + 2) % sampleCount];

    const t1 = normalize3({ x: curr.x - prev.x, y: 0, z: curr.z - prev.z });
    const t2 = normalize3({ x: next.x - curr.x, y: 0, z: next.z - curr.z });
    // Signed yaw delta in XZ plane (+ means turning right in right-handed Y-up where right = tangent x up)
    const crossY = t1.x * t2.z - t1.z * t2.x;
    const ds = (totalLen / sampleCount) * 2;
    rawCurvature.push(crossY / ds);
  }

  // Smooth curvature slightly to keep banking buttery smooth
  const smoothedCurvature: number[] = rawCurvature.map((_, i) => {
    let sum = 0;
    const w = 4;
    for (let k = -w; k <= w; k++) {
      sum += rawCurvature[(i + k + sampleCount) % sampleCount];
    }
    return sum / (w * 2 + 1);
  });

  for (let i = 0; i < sampleCount; i++) {
    const prev = uniformPositions[(i - 1 + sampleCount) % sampleCount];
    const curr = uniformPositions[i];
    const next = uniformPositions[(i + 1) % sampleCount];

    const tangent = normalize3({
      x: next.x - prev.x,
      y: next.y - prev.y,
      z: next.z - prev.z,
    });
    const flatRight = normalize3(cross3(tangent, worldUp));
    const curvature = smoothedCurvature[i];

    // Subtle realistic banking toward inside of turns (max ~5.2 degrees)
    const bankAngle = Math.max(-0.09, Math.min(0.09, curvature * 4.2));
    const cosB = Math.cos(bankAngle);
    const sinB = Math.sin(bankAngle);
    const baseUp = normalize3(cross3(flatRight, tangent));

    const right: Vec3 = {
      x: flatRight.x * cosB - baseUp.x * sinB,
      y: flatRight.y * cosB - baseUp.y * sinB,
      z: flatRight.z * cosB - baseUp.z * sinB,
    };
    const up = normalize3(cross3(right, tangent));

    if (curr.x < minX) minX = curr.x;
    if (curr.x > maxX) maxX = curr.x;
    if (curr.z < minZ) minZ = curr.z;
    if (curr.z > maxZ) maxZ = curr.z;

    samples.push({
      s: (i / sampleCount) * totalLen,
      t: i / sampleCount,
      pos: curr,
      tangent,
      right,
      up,
      curvature,
      bankAngle,
      halfWidth: ROAD_HALF_WIDTH,
    });
  }

  // Strategic launch ramps placed on straight/fast sections (first ramp clearly visible right past start gantry!)
  const rampDefs: Array<{ t: number; lateral: number; length: number; width: number; height: number }> = [
    { t: 0.046, lateral: 2.35, length: 11.5, width: 4.8, height: 1.65 },
    { t: 0.28, lateral: -1.4, length: 12.0, width: 5.0, height: 1.85 },
    { t: 0.62, lateral: 1.6, length: 11.5, width: 4.8, height: 1.75 },
    { t: 0.8, lateral: -1.2, length: 12.0, width: 5.0, height: 1.9 },
  ];
  const ramps: RampSpec[] = rampDefs.map((d, id) => ({
    id,
    s: d.t * totalLen,
    lateral: d.lateral,
    length: d.length,
    width: d.width,
    height: d.height,
  }));

  // Glowing nitro boost pads flush on tarmac (first pad clearly visible right past the checkered finish line!)
  const padDefs: Array<{ t: number; lateral: number; length: number; width: number }> = [
    { t: 0.022, lateral: -2.15, length: 9.0, width: 4.2 },
    { t: 0.22, lateral: 0.0, length: 10.0, width: 4.4 },
    { t: 0.42, lateral: 0.0, length: 10.0, width: 4.6 },
    { t: 0.58, lateral: -1.6, length: 9.5, width: 4.4 },
    { t: 0.76, lateral: 1.4, length: 10.0, width: 4.4 },
    { t: 0.9, lateral: 0.0, length: 10.0, width: 4.6 },
  ];
  const nitroPads: NitroPadSpec[] = padDefs.map((d, id) => ({
    id,
    s: d.t * totalLen,
    lateral: d.lateral,
    length: d.length,
    width: d.width,
  }));

  return {
    samples,
    length: totalLen,
    halfWidth: ROAD_HALF_WIDTH,
    controlPoints: CONTROL_POINTS,
    bounds: { minX, maxX, minZ, maxZ },
    ramps,
    nitroPads,
  };
}

/**
 * Wrap arc-length coordinate s into [0, length).
 */
export function wrapS(s: number, length: number): number {
  const r = s % length;
  return r < 0 ? r + length : r;
}

/**
 * Shortest signed arc-length delta from `a` to `b` on a closed loop.
 */
export function signedTrackDelta(a: number, b: number, length: number): number {
  let d = wrapS(b, length) - wrapS(a, length);
  if (d > length * 0.5) d -= length;
  if (d < -length * 0.5) d += length;
  return d;
}

/**
 * Interpolate a track sample cleanly at any arc-length s.
 */
export function sampleTrackAt(track: TrackData, s: number): TrackSample {
  const n = track.samples.length;
  const wrapped = wrapS(s, track.length);
  const f = (wrapped / track.length) * n;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const a = f - Math.floor(f);

  const s0 = track.samples[i0];
  const s1 = track.samples[i1];

  return {
    s: wrapped,
    t: wrapped / track.length,
    pos: {
      x: s0.pos.x + (s1.pos.x - s0.pos.x) * a,
      y: s0.pos.y + (s1.pos.y - s0.pos.y) * a,
      z: s0.pos.z + (s1.pos.z - s0.pos.z) * a,
    },
    tangent: normalize3({
      x: s0.tangent.x + (s1.tangent.x - s0.tangent.x) * a,
      y: s0.tangent.y + (s1.tangent.y - s0.tangent.y) * a,
      z: s0.tangent.z + (s1.tangent.z - s0.tangent.z) * a,
    }),
    right: normalize3({
      x: s0.right.x + (s1.right.x - s0.right.x) * a,
      y: s0.right.y + (s1.right.y - s0.right.y) * a,
      z: s0.right.z + (s1.right.z - s0.right.z) * a,
    }),
    up: normalize3({
      x: s0.up.x + (s1.up.x - s0.up.x) * a,
      y: s0.up.y + (s1.up.y - s0.up.y) * a,
      z: s0.up.z + (s1.up.z - s0.up.z) * a,
    }),
    curvature: s0.curvature + (s1.curvature - s0.curvature) * a,
    bankAngle: s0.bankAngle + (s1.bankAngle - s0.bankAngle) * a,
    halfWidth: s0.halfWidth,
  };
}

/**
 * Project a world (x, z) point onto the closest point on the track spline.
 * Accepts optional `hintIndex` for O(1) local search during continuous driving.
 */
export function projectPointOntoTrack(
  track: TrackData,
  x: number,
  z: number,
  hintS?: number,
): {
  sample: TrackSample;
  s: number;
  lateral: number; // signed distance along sample.right (+ right, - left)
  distSq: number;
  height: number;
} {
  const n = track.samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintS !== undefined) {
    const centerIdx = Math.floor((wrapS(hintS, track.length) / track.length) * n) % n;
    const window = 26;
    for (let k = -window; k <= window; k++) {
      const idx = (centerIdx + k + n) % n;
      const p = track.samples[idx].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
  }

  // Fallback to full scan if far away or no hint
  if (bestDistSq > 900) {
    for (let i = 0; i < n; i++) {
      const p = track.samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
  }

  // Refine continuously between neighbors
  const sCurr = track.samples[bestIdx];
  const stepLen = track.length / n;
  const dx = x - sCurr.pos.x;
  const dz = z - sCurr.pos.z;
  const along = dx * sCurr.tangent.x + dz * sCurr.tangent.z;
  const refinedS = wrapS(sCurr.s + Math.max(-stepLen, Math.min(stepLen, along)), track.length);
  const sample = sampleTrackAt(track, refinedS);

  const rx = x - sample.pos.x;
  const rz = z - sample.pos.z;
  const lateral = rx * sample.right.x + rz * sample.right.z;
  // Account for road banking tilt across the lateral width
  const height = sample.pos.y + lateral * Math.sin(sample.bankAngle) * -1;

  return {
    sample,
    s: refinedS,
    lateral,
    distSq: rx * rx + rz * rz,
    height,
  };
}

/**
 * Compute world position and yaw angle for a point at track arc-length s and lateral offset.
 */
export function getTrackWorldPoint(
  track: TrackData,
  s: number,
  lateral = 0,
): { pos: Vec3; yaw: number; sample: TrackSample } {
  const sample = sampleTrackAt(track, s);
  const pos: Vec3 = {
    x: sample.pos.x + sample.right.x * lateral,
    y: sample.pos.y + sample.right.y * lateral,
    z: sample.pos.z + sample.right.z * lateral,
  };
  // Standard forward vector when yaw=0 is (0, 0, -1), rotating right increases yaw? Wait:
  // In Three.js Y-up right-handed: rotating (0,0,-1) by +yaw around Y yields (-sin(yaw), 0, -cos(yaw)).
  // So yaw = Math.atan2(-tangent.x, -tangent.z)
  const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  return { pos, yaw, sample };
}
