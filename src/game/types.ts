export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'chase' | 'far' | 'hood';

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
}

export interface RaceStandingsEntry {
  id: string;
  name: string;
  isPlayer: boolean;
  position: number;
  totalTime: number;
  bestLap: number;
  finished: boolean;
  colorHex: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  countdown: number; // 3, 2, 1, 0 (GO!), -1 (hidden)
  speedKmh: number;
  rpm: number; // 1000..8500
  gear: number; // 0=R, 1..6
  nitro: number; // 0..100
  nitroActive: boolean;
  drifting: boolean;
  wrongWay: boolean;
  position: number; // 1..4
  totalRacers: number;
  lap: number; // 1..3
  totalLaps: number;
  raceTime: number;
  currentLapTime: number;
  bestLapTime: number;
  bestRecordTime: number | null;
  cameraMode: CameraMode;
  muted: boolean;
  standings: RaceStandingsEntry[];
  dots: MinimapDot[];
}
