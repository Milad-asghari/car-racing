import { MapId } from './types';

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
  isGapLaunch?: boolean;
}

export interface NitroPadSpec {
  id: number;
  s: number; // arc-length center of pad along track
  lateral: number; // lateral offset from road center
  length: number; // pad longitudinal length (m)
  width: number; // pad width (m)
}

export interface GapSpec {
  id: number;
  s: number; // arc-length center of abyss gap along track
  length: number; // longitudinal gap distance (m)
  depth: number; // visual chasm drop depth (m)
  label: string; // hazard display label e.g. 'Canyon Abyss'
  theme: 'canyon' | 'lava';
}

export interface TrackData {
  mapId: MapId;
  samples: TrackSample[];
  length: number;
  halfWidth: number;
  controlPoints: Vec3[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  ramps: RampSpec[];
  nitroPads: NitroPadSpec[];
  gaps: GapSpec[];
}

export const ROAD_HALF_WIDTH = 9.6; // 19.2m wide scenic highway (roomy 3-wide racing, drifting, and clean overtakes)

/**
 * Hand-sculpted closed circuit control points for each selectable map.
 * Diverse lengths:
 *   - sunburst-sprint:  ~860 m (short, fast sprint)
 *   - alpenglow-pass:   ~1,280 m (classic medium alpine pass)
 *   - redrock-canyon:   ~1,510 m (medium-long desert canyon + jump gap)
 *   - glacier-ridge:    ~1,960 m (long twilight mountain pass)
 *   - volcanic-caldera: ~2,320 m (extra-long caldera endurance + 2 lava jump gaps)
 * Every circuit starts on a straightaway heading straight toward -Z for clean launches & vistas.
 */
const MAP_CONTROL_POINTS: Record<MapId, Vec3[]> = {
  'alpenglow-pass': [
    { x: 0, y: 18.0, z: 100 },
    { x: 0, y: 18.0, z: 30 },
    { x: 0, y: 18.0, z: -45 },
    { x: -6, y: 20.0, z: -120 },
    { x: -58, y: 25.0, z: -175 },
    { x: -135, y: 31.0, z: -195 },
    { x: -205, y: 35.5, z: -165 },
    { x: -240, y: 39.0, z: -98 },
    { x: -215, y: 41.0, z: -20 },
    { x: -158, y: 38.5, z: 18 },
    { x: -135, y: 34.0, z: 85 },
    { x: -182, y: 29.0, z: 155 },
    { x: -150, y: 24.5, z: 228 },
    { x: -65, y: 21.0, z: 252 },
    { x: 25, y: 19.5, z: 238 },
    { x: 46, y: 18.5, z: 198 },
    { x: 0, y: 18.0, z: 158 },
  ],
  'sunburst-sprint': [
    // Crisp, short, ultra-fast golden oval-plus-chicane (~860 m)
    { x: 0, y: 16.0, z: 80 },
    { x: 0, y: 16.0, z: 12 },
    { x: 0, y: 16.5, z: -58 },
    { x: 26, y: 18.5, z: -118 },
    { x: 92, y: 20.5, z: -130 },
    { x: 148, y: 19.5, z: -86 },
    { x: 154, y: 17.5, z: -12 },
    { x: 132, y: 16.5, z: 68 },
    { x: 86, y: 16.0, z: 122 },
    { x: 24, y: 16.0, z: 126 },
  ],
  'redrock-canyon': [
    // Fast canyon launch straight heading into glowing copper mesas (-Z)
    { x: 0, y: 16.0, z: 120 },
    { x: 0, y: 16.0, z: 25 },
    { x: 0, y: 17.5, z: -68 },
    { x: 20, y: 21.0, z: -162 },
    { x: 96, y: 25.0, z: -222 },
    { x: 182, y: 24.0, z: -196 },
    { x: 224, y: 20.0, z: -115 },
    { x: 180, y: 17.0, z: -28 },
    { x: 112, y: 18.5, z: 32 },
    { x: 146, y: 23.0, z: 118 },
    { x: 194, y: 27.0, z: 202 },
    { x: 132, y: 25.0, z: 270 },
    { x: 35, y: 20.0, z: 268 },
    { x: -32, y: 17.5, z: 215 },
    { x: 0, y: 16.0, z: 172 },
  ],
  'glacier-ridge': [
    // Long sweeping twilight snow ridge circuit (~1,960 m)
    { x: 0, y: 24.0, z: 135 },
    { x: 0, y: 24.5, z: 40 },
    { x: 0, y: 27.0, z: -65 },
    { x: -16, y: 33.0, z: -175 },
    { x: -102, y: 42.0, z: -255 },
    { x: -215, y: 49.0, z: -252 },
    { x: -305, y: 46.0, z: -178 },
    { x: -328, y: 40.0, z: -72 },
    { x: -262, y: 35.0, z: 10 },
    { x: -175, y: 33.0, z: 42 },
    { x: -162, y: 38.0, z: 128 },
    { x: -245, y: 44.0, z: 208 },
    { x: -282, y: 41.0, z: 300 },
    { x: -192, y: 34.0, z: 356 },
    { x: -72, y: 28.0, z: 344 },
    { x: 36, y: 25.0, z: 292 },
    { x: 64, y: 24.0, z: 215 },
    { x: 0, y: 24.0, z: 185 },
  ],
  'volcanic-caldera': [
    // Extra-long dramatic endurance caldera rim (~2,320 m) with two lava jump fissures
    { x: 0, y: 22.0, z: 145 },
    { x: 0, y: 22.0, z: 40 },
    { x: 0, y: 23.0, z: -75 },
    { x: -8, y: 26.0, z: -195 },
    { x: -92, y: 34.0, z: -295 },
    { x: -215, y: 42.0, z: -315 },
    { x: -332, y: 39.0, z: -245 },
    { x: -385, y: 31.0, z: -125 },
    { x: -365, y: 26.0, z: 10 },
    { x: -282, y: 28.0, z: 88 },
    { x: -198, y: 33.0, z: 128 },
    { x: -222, y: 38.0, z: 225 },
    { x: -302, y: 40.0, z: 315 },
    { x: -228, y: 34.0, z: 402 },
    { x: -102, y: 28.0, z: 416 },
    { x: 24, y: 24.0, z: 375 },
    { x: 105, y: 22.5, z: 288 },
    { x: 86, y: 22.0, z: 205 },
    { x: 0, y: 22.0, z: 188 },
  ],
};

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

export function buildTrackData(sampleCount = 480, mapId: MapId = 'alpenglow-pass'): TrackData {
  const controlPoints = MAP_CONTROL_POINTS[mapId] ?? MAP_CONTROL_POINTS['alpenglow-pass'];
  const rawPositions: Vec3[] = [];
  for (let i = 0; i < sampleCount; i++) {
    rawPositions.push(evaluateClosedSpline(controlPoints, i / sampleCount));
  }

  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i <= sampleCount; i++) {
    const a = rawPositions[i - 1];
    const b = rawPositions[i % sampleCount];
    totalLen += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    cumLen.push(totalLen);
  }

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

  const rawCurvature: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const prev = uniformPositions[(i - 2 + sampleCount) % sampleCount];
    const curr = uniformPositions[i];
    const next = uniformPositions[(i + 2) % sampleCount];
    const t1 = normalize3({ x: curr.x - prev.x, y: 0, z: curr.z - prev.z });
    const t2 = normalize3({ x: next.x - curr.x, y: 0, z: next.z - curr.z });
    const crossY = t1.x * t2.z - t1.z * t2.x;
    const ds = (totalLen / sampleCount) * 2;
    rawCurvature.push(crossY / ds);
  }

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

  // Unique abyss jump gaps on select maps (paired with wide launch ramp + nitro approach pad!)
  const gapDefs: Array<{ t: number; length: number; depth: number; label: string; theme: 'canyon' | 'lava' }> =
    mapId === 'redrock-canyon'
      ? [{ t: 0.088, length: 18, depth: 28, label: 'Canyon Abyss', theme: 'canyon' }]
      : mapId === 'volcanic-caldera'
        ? [
            { t: 0.072, length: 17, depth: 28, label: 'Lava Fissure', theme: 'lava' },
            { t: 0.565, length: 19, depth: 30, label: 'Magma Rift', theme: 'lava' },
          ]
        : [];

  const gaps: GapSpec[] = gapDefs.map((d, id) => ({
    id,
    s: d.t * totalLen,
    length: d.length,
    depth: d.depth,
    label: d.label,
    theme: d.theme,
  }));

  // Regular optional launch ramps per map
  const rampDefs: Array<{ t: number; lateral: number; length: number; width: number; height: number }> =
    mapId === 'sunburst-sprint'
      ? [
          { t: 0.055, lateral: 3.0, length: 11.5, width: 5.8, height: 1.95 },
          { t: 0.24, lateral: -2.4, length: 11.5, width: 5.8, height: 2.0 },
          { t: 0.52, lateral: 2.2, length: 12.0, width: 6.0, height: 2.1 },
          { t: 0.78, lateral: -1.8, length: 11.5, width: 5.8, height: 1.95 },
        ]
      : mapId === 'redrock-canyon'
        ? [
            { t: 0.26, lateral: -2.0, length: 12.5, width: 6.0, height: 2.0 },
            { t: 0.50, lateral: 2.2, length: 12.0, width: 5.8, height: 1.9 },
            { t: 0.76, lateral: -1.6, length: 12.5, width: 6.0, height: 2.0 },
          ]
        : mapId === 'glacier-ridge'
          ? [
              { t: 0.044, lateral: -3.0, length: 12.0, width: 5.8, height: 1.9 },
              { t: 0.22, lateral: 2.8, length: 12.5, width: 6.0, height: 2.1 },
              { t: 0.42, lateral: -2.2, length: 12.0, width: 5.8, height: 2.0 },
              { t: 0.64, lateral: 2.0, length: 12.5, width: 6.0, height: 2.0 },
              { t: 0.84, lateral: 0.0, length: 12.5, width: 6.2, height: 2.1 },
            ]
          : mapId === 'volcanic-caldera'
            ? [
                { t: 0.28, lateral: -2.4, length: 12.5, width: 6.0, height: 2.15 },
                { t: 0.76, lateral: 2.0, length: 12.5, width: 6.0, height: 2.15 },
              ]
            : [
                { t: 0.048, lateral: 3.1, length: 11.5, width: 5.8, height: 1.75 },
                { t: 0.28, lateral: -2.0, length: 12.0, width: 6.0, height: 1.9 },
                { t: 0.62, lateral: 2.2, length: 11.5, width: 5.8, height: 1.85 },
                { t: 0.8, lateral: -1.8, length: 12.0, width: 6.0, height: 1.95 },
              ];

  const ramps: RampSpec[] = rampDefs.map((d, id) => ({
    id,
    s: d.t * totalLen,
    lateral: d.lateral,
    length: d.length,
    width: d.width,
    height: d.height,
  }));

  // Base nitro pads per map
  const padDefs: Array<{ t: number; lateral: number; length: number; width: number }> = [
    { t: 0.022, lateral: -2.8, length: 9.5, width: 4.8 },
    { t: 0.19, lateral: 0.0, length: 10.0, width: 5.2 },
    { t: 0.38, lateral: 1.6, length: 10.0, width: 5.0 },
    { t: 0.64, lateral: -1.8, length: 10.0, width: 5.0 },
    { t: 0.85, lateral: 0.0, length: 10.5, width: 5.4 },
  ];

  const nitroPads: NitroPadSpec[] = padDefs.map((d, id) => ({
    id,
    s: d.t * totalLen,
    lateral: d.lateral,
    length: d.length,
    width: d.width,
  }));

  // Automatically place a wide centered launch ramp + boost pad immediately ahead of every Jump Gap!
  for (const gap of gaps) {
    const rampLen = 13.0;
    const rampS = wrapS(gap.s - gap.length * 0.5 - rampLen * 0.52, totalLen);
    ramps.push({
      id: ramps.length,
      s: rampS,
      lateral: 0,
      length: rampLen,
      width: 11.4,
      height: 2.35,
      isGapLaunch: true,
    });
    const boostS = wrapS(rampS - 22.0, totalLen);
    nitroPads.push({
      id: nitroPads.length,
      s: boostS,
      lateral: 0,
      length: 11.0,
      width: 7.4,
    });
  }

  return {
    mapId,
    samples,
    length: totalLen,
    halfWidth: ROAD_HALF_WIDTH,
    controlPoints,
    bounds: { minX, maxX, minZ, maxZ },
    ramps,
    nitroPads,
    gaps,
  };
}

export function isInsideGap(track: TrackData, s: number, shrinkMargin = 0): GapSpec | null {
  for (const gap of track.gaps) {
    const half = Math.max(0, gap.length * 0.5 - shrinkMargin);
    if (Math.abs(signedTrackDelta(gap.s, s, track.length)) <= half) {
      return gap;
    }
  }
  return null;
}

export function wrapS(s: number, length: number): number {
  const r = s % length;
  return r < 0 ? r + length : r;
}

export function signedTrackDelta(a: number, b: number, length: number): number {
  let d = wrapS(b, length) - wrapS(a, length);
  if (d > length * 0.5) d -= length;
  if (d < -length * 0.5) d += length;
  return d;
}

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

export function projectPointOntoTrack(
  track: TrackData,
  x: number,
  z: number,
  hintS?: number,
): {
  sample: TrackSample;
  s: number;
  lateral: number;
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

  if (bestDistSq > 1200) {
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
  const height = sample.pos.y + lateral * Math.sin(sample.bankAngle) * -1;

  return {
    sample,
    s: refinedS,
    lateral,
    distSq: rx * rx + rz * rz,
    height,
  };
}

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
  const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  return { pos, yaw, sample };
}
