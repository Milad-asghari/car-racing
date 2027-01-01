export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'chase' | 'far' | 'hood';

export type MapId =
  | 'alpenglow-pass'
  | 'sunburst-sprint'
  | 'redrock-canyon'
  | 'glacier-ridge'
  | 'volcanic-caldera';

export type RaceMode = 'solo' | 'versus' | 'coop';

export interface CarLivery {
  id: string;
  name: string;
  bodyColor: number;
  hex: string;
  accentColor: number;
  accentHex: string;
  caliperColor: number;
}

export const CAR_LIVERIES: CarLivery[] = [
  {
    id: 'crimson',
    name: 'Sunset Crimson',
    bodyColor: 0xb92b27,
    hex: '#b92b27',
    accentColor: 0x1e1a1d,
    accentHex: '#1e1a1d',
    caliperColor: 0xf59e0b,
  },
  {
    id: 'glacier',
    name: 'Alpine Silver',
    bodyColor: 0xd0d7de,
    hex: '#d0d7de',
    accentColor: 0x262b33,
    accentHex: '#262b33',
    caliperColor: 0xef4444,
  },
  {
    id: 'pine',
    name: 'Pine Verde',
    bodyColor: 0x1d4d3e,
    hex: '#1d4d3e',
    accentColor: 0xd9b36c,
    accentHex: '#d9b36c',
    caliperColor: 0xfbbf24,
  },
  {
    id: 'amber',
    name: 'Copper Ember',
    bodyColor: 0xc86428,
    hex: '#c86428',
    accentColor: 0x1c1816,
    accentHex: '#1c1816',
    caliperColor: 0xffe4b5,
  },
  {
    id: 'midnight',
    name: 'Glacier Cobalt',
    bodyColor: 0x1f4f8c,
    hex: '#1f4f8c',
    accentColor: 0xf3f4f6,
    accentHex: '#f3f4f6',
    caliperColor: 0x38bdf8,
  },
];

export const AI_LIVERIES: CarLivery[] = [
  {
    id: 'cobalt',
    name: 'Dusk Cobalt',
    bodyColor: 0x254b85,
    hex: '#254b85',
    accentColor: 0xe5e7eb,
    accentHex: '#e5e7eb',
    caliperColor: 0xf59e0b,
  },
  {
    id: 'pearl',
    name: 'Summit Pearl',
    bodyColor: 0xeae6df,
    hex: '#eae6df',
    accentColor: 0x222024,
    accentHex: '#222024',
    caliperColor: 0xdc2626,
  },
  {
    id: 'slate',
    name: 'Granite Dark',
    bodyColor: 0x353842,
    hex: '#353842',
    accentColor: 0xea580c,
    accentHex: '#ea580c',
    caliperColor: 0xf97316,
  },
];

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  nitro: boolean;
}

export interface MinimapDot {
  x: number;
  y: number;
  color: string;
  isPlayer: boolean;
  isFriend?: boolean;
}

export interface RaceStandingsEntry {
  id: string;
  name: string;
  isPlayer: boolean;
  isFriend?: boolean;
  position: number;
  totalTime: number;
  bestLap: number;
  finished: boolean;
  colorHex: string;
}

export type CarArchetype = 'gt' | 'hyper' | 'muscle' | 'rally' | 'gt3';

export interface CarModelSpec {
  id: CarArchetype;
  name: string;
  tagline: string;
  topSpeedMs: number;
  nitroTopSpeedMs: number;
  accelMult: number;
  handlingMult: number;
  nitroPower: number;
  displayTopKmh: number;
  defaultLiveryId: string;
  freeStarter: boolean;
  coinPrice: number;
  unlockLevel: number;
  unlockXp: number;
  stats: {
    speed: number; // 0..100 bar rating
    accel: number; // 0..100 bar rating
    grip: number;  // 0..100 bar rating
  };
}

export const CAR_MODELS: CarModelSpec[] = [
  {
    id: 'gt',
    name: 'Alpen GT',
    tagline: 'Balanced Coupe',
    topSpeedMs: 66.5,
    nitroTopSpeedMs: 79.0,
    accelMult: 1.0,
    handlingMult: 1.0,
    nitroPower: 1.0,
    displayTopKmh: 240,
    defaultLiveryId: 'crimson',
    freeStarter: true,
    coinPrice: 0,
    unlockLevel: 1,
    unlockXp: 0,
    stats: { speed: 74, accel: 76, grip: 82 },
  },
  {
    id: 'rally',
    name: 'Kestrel Evo',
    tagline: 'Drift Agile',
    topSpeedMs: 62.8,
    nitroTopSpeedMs: 74.5,
    accelMult: 1.08,
    handlingMult: 1.24,
    nitroPower: 1.1,
    displayTopKmh: 226,
    defaultLiveryId: 'pine',
    freeStarter: true,
    coinPrice: 0,
    unlockLevel: 1,
    unlockXp: 0,
    stats: { speed: 65, accel: 82, grip: 96 },
  },
  {
    id: 'muscle',
    name: 'Brenner RS',
    tagline: 'V8 Torque',
    topSpeedMs: 72.8,
    nitroTopSpeedMs: 86.0,
    accelMult: 1.18,
    handlingMult: 0.88,
    nitroPower: 1.16,
    displayTopKmh: 262,
    defaultLiveryId: 'amber',
    freeStarter: false,
    coinPrice: 450,
    unlockLevel: 2,
    unlockXp: 250,
    stats: { speed: 86, accel: 90, grip: 68 },
  },
  {
    id: 'gt3',
    name: 'Stradale GT3',
    tagline: 'Aero Track Weapon',
    topSpeedMs: 77.2,
    nitroTopSpeedMs: 90.5,
    accelMult: 1.22,
    handlingMult: 1.18,
    nitroPower: 1.18,
    displayTopKmh: 278,
    defaultLiveryId: 'midnight',
    freeStarter: false,
    coinPrice: 1200,
    unlockLevel: 3,
    unlockXp: 600,
    stats: { speed: 92, accel: 92, grip: 94 },
  },
  {
    id: 'hyper',
    name: 'Vespera V12',
    tagline: 'Top-Speed Hyper',
    topSpeedMs: 81.0,
    nitroTopSpeedMs: 95.0,
    accelMult: 1.24,
    handlingMult: 1.06,
    nitroPower: 1.24,
    displayTopKmh: 292,
    defaultLiveryId: 'glacier',
    freeStarter: false,
    coinPrice: 2400,
    unlockLevel: 4,
    unlockXp: 1050,
    stats: { speed: 98, accel: 94, grip: 88 },
  },
];

export interface MapThemePalette {
  fogHex: number;
  fogDensity: number;
  zenith: [number, number, number];
  upper: [number, number, number];
  mid: [number, number, number];
  horiz: [number, number, number];
  ground: [number, number, number];
  sunColor: [number, number, number];
  sunGlow: [number, number, number];
  cloudShadow: [number, number, number];
  cloudLit: [number, number, number];
  sunLightHex: number;
  sunLightIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  rimHex: number;
  grassHex: number;
  screeHex: number;
  cliffHex: number;
  snowHex: number;
  ringBaseHex: number;
  ringPeakHex: number;
  lakeHex: number;
  treeHue: number;
  treeSat: number;
  treeLight: number;
  showTrees: boolean;
  roadTintHex: number;
  rockTintHex: number;
  lampEmissiveHex: number;
  padEmissiveHex: number;
}

export interface TrackMapSpec {
  id: MapId;
  name: string;
  subtitle: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Expert';
  lengthCategory: 'Short' | 'Medium' | 'Long' | 'Endurance';
  lengthLabel: string;
  laps: number;
  featureLabel: string;
  hasJumpGaps: boolean;
  unlockLevel: number;
  unlockXp: number;
  accentHex: string;
  swatchHex: string;
  xpBonus: number;
  coinBonus: number;
  theme: MapThemePalette;
}

export const TRACK_MAPS: TrackMapSpec[] = [
  {
    id: 'alpenglow-pass',
    name: 'Alpenglow Pass',
    subtitle: 'Sunset Alpine Circuit',
    difficulty: 'Easy',
    lengthCategory: 'Medium',
    lengthLabel: '1,278 m',
    laps: 3,
    featureLabel: 'Rock Tunnel · Ramps',
    hasJumpGaps: false,
    unlockLevel: 1,
    unlockXp: 0,
    accentHex: '#f5b26b',
    swatchHex: '#d96926',
    xpBonus: 0,
    coinBonus: 0,
    theme: {
      fogHex: 0x9b4d38,
      fogDensity: 0.00145,
      zenith: [0.11, 0.14, 0.30],
      upper: [0.32, 0.21, 0.36],
      mid: [0.76, 0.34, 0.31],
      horiz: [0.98, 0.58, 0.28],
      ground: [0.24, 0.16, 0.18],
      sunColor: [1.0, 0.76, 0.42],
      sunGlow: [0.98, 0.48, 0.20],
      cloudShadow: [0.29, 0.19, 0.28],
      cloudLit: [0.99, 0.56, 0.30],
      sunLightHex: 0xff9b44,
      sunLightIntensity: 3.25,
      hemiSkyHex: 0x6e6896,
      hemiGroundHex: 0x3b241a,
      hemiIntensity: 0.72,
      rimHex: 0xd96645,
      grassHex: 0x1b2718,
      screeHex: 0x3f2e28,
      cliffHex: 0x2f2627,
      snowHex: 0xc98b74,
      ringBaseHex: 0x281b2a,
      ringPeakHex: 0xa64e3d,
      lakeHex: 0x263242,
      treeHue: 0.37,
      treeSat: 0.36,
      treeLight: 0.065,
      showTrees: true,
      roadTintHex: 0xffffff,
      rockTintHex: 0x8f7a72,
      lampEmissiveHex: 0xffb552,
      padEmissiveHex: 0x0ea5e9,
    },
  },
  {
    id: 'sunburst-sprint',
    name: 'Sunburst Sprint',
    subtitle: 'Short Golden Speed Loop',
    difficulty: 'Easy',
    lengthCategory: 'Short',
    lengthLabel: '860 m',
    laps: 3,
    featureLabel: 'Fast Short · Double Ramps',
    hasJumpGaps: false,
    unlockLevel: 2,
    unlockXp: 250,
    accentHex: '#fcd34d',
    swatchHex: '#eab308',
    xpBonus: 25,
    coinBonus: 45,
    theme: {
      fogHex: 0xa35a36,
      fogDensity: 0.00135,
      zenith: [0.10, 0.17, 0.34],
      upper: [0.28, 0.25, 0.42],
      mid: [0.82, 0.45, 0.30],
      horiz: [1.0, 0.74, 0.36],
      ground: [0.28, 0.18, 0.14],
      sunColor: [1.0, 0.85, 0.50],
      sunGlow: [1.0, 0.62, 0.24],
      cloudShadow: [0.32, 0.22, 0.30],
      cloudLit: [1.0, 0.72, 0.38],
      sunLightHex: 0xffbf5e,
      sunLightIntensity: 3.4,
      hemiSkyHex: 0x8ea4d2,
      hemiGroundHex: 0x452c1a,
      hemiIntensity: 0.82,
      rimHex: 0xfbbf24,
      grassHex: 0x26331b,
      screeHex: 0x5c4632,
      cliffHex: 0x3b2f28,
      snowHex: 0xe6c8a0,
      ringBaseHex: 0x252034,
      ringPeakHex: 0xc97b42,
      lakeHex: 0x1d4e68,
      treeHue: 0.28,
      treeSat: 0.35,
      treeLight: 0.09,
      showTrees: true,
      roadTintHex: 0xf5efe6,
      rockTintHex: 0x9c826b,
      lampEmissiveHex: 0xfde047,
      padEmissiveHex: 0x22d3ee,
    },
  },
  {
    id: 'redrock-canyon',
    name: 'Redrock Canyon',
    subtitle: 'Copper Mesas & Abyss',
    difficulty: 'Medium',
    lengthCategory: 'Medium',
    lengthLabel: '1,510 m',
    laps: 3,
    featureLabel: 'Jump Gap · Restart on Fall',
    hasJumpGaps: true,
    unlockLevel: 3,
    unlockXp: 550,
    accentHex: '#fb923c',
    swatchHex: '#b45309',
    xpBonus: 55,
    coinBonus: 90,
    theme: {
      fogHex: 0xb0532c,
      fogDensity: 0.00135,
      zenith: [0.16, 0.12, 0.24],
      upper: [0.46, 0.20, 0.20],
      mid: [0.85, 0.38, 0.20],
      horiz: [1.0, 0.66, 0.30],
      ground: [0.35, 0.16, 0.10],
      sunColor: [1.0, 0.80, 0.44],
      sunGlow: [1.0, 0.50, 0.16],
      cloudShadow: [0.40, 0.18, 0.16],
      cloudLit: [1.0, 0.64, 0.28],
      sunLightHex: 0xffa64d,
      sunLightIntensity: 3.45,
      hemiSkyHex: 0x8a5b4a,
      hemiGroundHex: 0x4d2314,
      hemiIntensity: 0.78,
      rimHex: 0xe67e22,
      grassHex: 0x5c2e1c,
      screeHex: 0x7d3d22,
      cliffHex: 0x4f2418,
      snowHex: 0xb86d42,
      ringBaseHex: 0x3b1c14,
      ringPeakHex: 0xc26133,
      lakeHex: 0x3d2c28,
      treeHue: 0.09,
      treeSat: 0.34,
      treeLight: 0.10,
      showTrees: false,
      roadTintHex: 0xf0e0d4,
      rockTintHex: 0xa65e3f,
      lampEmissiveHex: 0xf59e0b,
      padEmissiveHex: 0x06b6d4,
    },
  },
  {
    id: 'glacier-ridge',
    name: 'Glacier Ridge',
    subtitle: 'Long Twilight Snow Pass',
    difficulty: 'Hard',
    lengthCategory: 'Long',
    lengthLabel: '1,960 m',
    laps: 2,
    featureLabel: 'Long · Ice Arches & Ramps',
    hasJumpGaps: false,
    unlockLevel: 4,
    unlockXp: 1000,
    accentHex: '#7dd3fc',
    swatchHex: '#0284c7',
    xpBonus: 100,
    coinBonus: 150,
    theme: {
      fogHex: 0x3c527a,
      fogDensity: 0.00125,
      zenith: [0.05, 0.09, 0.24],
      upper: [0.16, 0.24, 0.44],
      mid: [0.44, 0.50, 0.70],
      horiz: [0.84, 0.68, 0.68],
      ground: [0.16, 0.22, 0.34],
      sunColor: [1.0, 0.88, 0.78],
      sunGlow: [0.76, 0.62, 0.88],
      cloudShadow: [0.18, 0.24, 0.38],
      cloudLit: [0.92, 0.76, 0.78],
      sunLightHex: 0xdbeafe,
      sunLightIntensity: 2.85,
      hemiSkyHex: 0x93c5fd,
      hemiGroundHex: 0x1e293b,
      hemiIntensity: 0.92,
      rimHex: 0xf9a8d4,
      grassHex: 0x4b5c74,
      screeHex: 0x6b7c96,
      cliffHex: 0x334155,
      snowHex: 0xdbe7f5,
      ringBaseHex: 0x1e293b,
      ringPeakHex: 0x9db4d6,
      lakeHex: 0x1e3a5f,
      treeHue: 0.52,
      treeSat: 0.26,
      treeLight: 0.14,
      showTrees: true,
      roadTintHex: 0xdde6f2,
      rockTintHex: 0x8ea0b5,
      lampEmissiveHex: 0xbae6fd,
      padEmissiveHex: 0x38bdf8,
    },
  },
  {
    id: 'volcanic-caldera',
    name: 'Caldera Crown',
    subtitle: 'Endurance Lava Fissures',
    difficulty: 'Expert',
    lengthCategory: 'Endurance',
    lengthLabel: '2,320 m',
    laps: 2,
    featureLabel: '2x Lava Gaps · Restart on Fall',
    hasJumpGaps: true,
    unlockLevel: 5,
    unlockXp: 1650,
    accentHex: '#f87171',
    swatchHex: '#b91c1c',
    xpBonus: 165,
    coinBonus: 260,
    theme: {
      fogHex: 0x471a19,
      fogDensity: 0.00145,
      zenith: [0.04, 0.04, 0.08],
      upper: [0.18, 0.07, 0.10],
      mid: [0.54, 0.14, 0.12],
      horiz: [0.92, 0.32, 0.12],
      ground: [0.16, 0.05, 0.04],
      sunColor: [1.0, 0.52, 0.24],
      sunGlow: [0.95, 0.22, 0.10],
      cloudShadow: [0.12, 0.06, 0.08],
      cloudLit: [0.92, 0.34, 0.14],
      sunLightHex: 0xff6b35,
      sunLightIntensity: 2.9,
      hemiSkyHex: 0x47232c,
      hemiGroundHex: 0x240b09,
      hemiIntensity: 0.65,
      rimHex: 0xef4444,
      grassHex: 0x1e191a,
      screeHex: 0x2b1d1c,
      cliffHex: 0x181416,
      snowHex: 0x992c1b,
      ringBaseHex: 0x140b0c,
      ringPeakHex: 0x8f291c,
      lakeHex: 0x6b1d0d,
      treeHue: 0.02,
      treeSat: 0.2,
      treeLight: 0.05,
      showTrees: false,
      roadTintHex: 0xc9c2c4,
      rockTintHex: 0x4a3b3b,
      lampEmissiveHex: 0xff6b2b,
      padEmissiveHex: 0x22d3ee,
    },
  },
];

export function getMapById(id: MapId): TrackMapSpec {
  return TRACK_MAPS.find((m) => m.id === id) ?? TRACK_MAPS[0];
}

export interface RemoteRacerState {
  uid: string;
  name: string;
  modelId: CarArchetype;
  liveryId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  lap: number;
  progress: number;
  finished: boolean;
  finishTime: number;
}

export interface PlayerTelemetrySample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  lap: number;
  progress: number;
  finished: boolean;
  finishTime: number;
}

export interface RaceFinishSummary {
  mapId: MapId;
  mode: RaceMode;
  difficultyLevel: number;
  position: number;
  totalRacers: number;
  totalTime: number;
  bestLap: number;
  isNewRecord: boolean;
  beatAiTeam: boolean;
  airCount: number;
  driftTime: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mapId: MapId;
  raceMode: RaceMode;
  difficultyLevel: number;
  countdown: number; // 3, 2, 1, 0 (GO!), -1 (hidden)
  speedKmh: number;
  rpm: number; // 1000..8500
  gear: number; // 0=R, 1..6
  nitro: number; // 0..100
  nitroActive: boolean;
  padBoostActive: boolean;
  airborne: boolean;
  drifting: boolean;
  wrongWay: boolean;
  fallingHazard: string | null;
  position: number; // 1..4+
  totalRacers: number;
  lap: number; // 1..totalLaps
  totalLaps: number;
  raceTime: number;
  currentLapTime: number;
  bestLapTime: number;
  bestRecordTime: number | null;
  cameraMode: CameraMode;
  muted: boolean;
  standings: RaceStandingsEntry[];
  dots: MinimapDot[];
  finishSummary: RaceFinishSummary | null;
}
