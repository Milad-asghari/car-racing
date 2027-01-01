/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Coins,
  Copy,
  Flag,
  Gauge,
  Lock,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  Trophy,
  User as UserIcon,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  CAR_LIVERIES,
  CAR_MODELS,
  CarLivery,
  CarModelSpec,
  HudSnapshot,
  MapId,
  PlayerTelemetrySample,
  TRACK_MAPS,
  getMapById,
} from './game/types';
import {
  MAX_DIFFICULTY_LEVEL,
  RaceRewardBreakdown,
  WINS_PER_DIFFICULTY,
  computeAiDifficultyTuning,
  computeRaceReward,
  getLevelProgress,
  getNewlyUnlockedMapsByXp,
  getWinsAtDifficulty,
  isCarOwned,
  isMapUnlocked,
} from './game/progression';
import { RaceEngineController, createRaceEngine } from './game/engine';
import { useAuth } from './firebase/authContext';
import {
  RaceRoomDoc,
  publishRacerState,
  subscribeRaceRacers,
  subscribeRaceRoom,
  updateRaceRoom,
} from './firebase/gameService';
import { AuthModal } from './components/AuthModal';
import { SocialModal } from './components/SocialModal';

function formatRaceTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00.0';
  const totalTenths = Math.floor(sec * 10);
  const tenths = totalTenths % 10;
  const totalSecs = Math.floor(totalTenths / 10);
  const s = totalSecs % 60;
  const m = Math.floor(totalSecs / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

function ordinal(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mapId: TRACK_MAPS[0].id,
  raceMode: 'solo',
  difficultyLevel: 1,
  countdown: -1,
  speedKmh: 0,
  rpm: 1200,
  gear: 1,
  nitro: 100,
  nitroActive: false,
  padBoostActive: false,
  airborne: false,
  drifting: false,
  wrongWay: false,
  fallingHazard: null,
  position: 1,
  totalRacers: 4,
  lap: 1,
  totalLaps: 3,
  raceTime: 0,
  currentLapTime: 0,
  bestLapTime: 0,
  bestRecordTime: null,
  cameraMode: 'chase',
  muted: false,
  standings: [],
  dots: [],
  finishSummary: null,
};

interface FinishRewardState {
  breakdown: RaceRewardBreakdown;
  prevLevel: number;
  nextLevel: number;
  unlockedMaps: string[];
  difficultyLevel: number;
  winsAtDifficulty: number;
  unlockedNextDifficulty: number | null;
}

const DIFFICULTY_LEVELS = Array.from({ length: MAX_DIFFICULTY_LEVEL }, (_, i) => i + 1);

export default function App() {
  const {
    user,
    authReady,
    accountMode,
    displayName,
    friendCode,
    coins,
    effectiveXp,
    effectiveLevel,
    effectiveOwnedCars,
    difficultyState,
    localFriends,
    addLocalFriend,
    removeLocalFriend,
    buyCar,
    saveRaceResult,
  } = useAuth();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngineController | null>(null);
  const rewardHandledRef = useRef(false);

  const [selectedLivery, setSelectedLivery] = useState<CarLivery>(CAR_LIVERIES[0]);
  const [selectedModel, setSelectedModel] = useState<CarModelSpec>(CAR_MODELS[0]);
  const [previewCarId, setPreviewCarId] = useState<CarModelSpec['id']>(CAR_MODELS[0].id);
  const [selectedMapId, setSelectedMapId] = useState<MapId>(TRACK_MAPS[0].id);
  const [previewMapId, setPreviewMapId] = useState<MapId>(TRACK_MAPS[0].id);
  const [previewMode, setPreviewMode] = useState<'car' | 'map'>('car');
  const [selectedDifficulty, setSelectedDifficulty] = useState<number>(1);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [minimapGeo, setMinimapGeo] = useState<{ path: string; viewBox: string }>({
    path: '',
    viewBox: '0 0 160 128',
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'signup' | 'signin' | 'cloud'>('signup');
  const [socialModalOpen, setSocialModalOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<RaceRoomDoc | null>(null);
  const [finishReward, setFinishReward] = useState<FinishRewardState | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'amber' | 'green' } | null>(null);
  const [friendNameInput, setFriendNameInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const activeMapSpec = getMapById(selectedMapId);
  const previewMapSpec = getMapById(previewMapId);
  const previewMapUnlocked = isMapUnlocked(previewMapSpec, effectiveXp);
  const previewCar = CAR_MODELS.find((m) => m.id === previewCarId) ?? selectedModel;
  const previewOwned = isCarOwned(previewCar, effectiveOwnedCars);
  const levelProgress = getLevelProgress(effectiveXp);
  const winsAtSelectedDiff = getWinsAtDifficulty(difficultyState, selectedDifficulty);
  const activeTuning = computeAiDifficultyTuning(selectedDifficulty, winsAtSelectedDiff);
  const affordableCarCount = CAR_MODELS.filter(
    (m) => !isCarOwned(m, effectiveOwnedCars) && coins >= m.coinPrice,
  ).length;

  // Refs for telemetry publishing callback inside WebGL loop
  const modelRef = useRef(selectedModel);
  const liveryRef = useRef(selectedLivery);
  const roomRef = useRef(activeRoom);
  const userRef = useRef(user);
  const nameRef = useRef(displayName);
  useEffect(() => {
    modelRef.current = selectedModel;
  }, [selectedModel]);
  useEffect(() => {
    liveryRef.current = selectedLivery;
  }, [selectedLivery]);
  useEffect(() => {
    roomRef.current = activeRoom;
  }, [activeRoom]);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    nameRef.current = displayName;
  }, [displayName]);

  const showTempNotice = useCallback((text: string, tone: 'amber' | 'green' = 'amber') => {
    setNotice({ text, tone });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 2800);
  }, []);

  const launchMultiplayerRoom = useCallback((room: RaceRoomDoc) => {
    const engine = engineRef.current;
    if (!engine) return;
    setSelectedMapId(room.mapId);
    engine.setMap(room.mapId);
    const mm = engine.getTrackMinimapPath();
    setMinimapGeo({ path: mm.path, viewBox: mm.viewBox });
    engine.setRaceMode(room.mode);
    engine.startRace(false, room.mode);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autoStart = params.get('autostart') === '1';

    const controller = createRaceEngine(
      container,
      CAR_LIVERIES[0],
      (snap) => setHud(snap),
      autoStart,
      CAR_MODELS[0],
      TRACK_MAPS[0].id,
    );
    engineRef.current = controller;
    const mm = controller.getTrackMinimapPath();
    setMinimapGeo({ path: mm.path, viewBox: mm.viewBox });

    controller.setTelemetryCallback((sample: PlayerTelemetrySample) => {
      const rm = roomRef.current;
      const usr = userRef.current;
      if (!rm || !usr) return;
      void publishRacerState(rm.id, {
        uid: usr.uid,
        name: nameRef.current,
        modelId: modelRef.current.id,
        liveryId: liveryRef.current.id,
        ...sample,
      });
    });

    return () => {
      controller.setTelemetryCallback(null);
      controller.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keep engine synced with selected Difficulty 1..20 and match wins
  useEffect(() => {
    engineRef.current?.setDifficulty(
      selectedDifficulty,
      getWinsAtDifficulty(difficultyState, selectedDifficulty),
    );
  }, [selectedDifficulty, difficultyState]);

  // Subscribe to active multiplayer race room + remote friends' live telemetry
  useEffect(() => {
    if (!authReady || !user || !activeRoom?.id) {
      engineRef.current?.setRemoteRacers([]);
      return;
    }
    const roomId = activeRoom.id;
    const unsubRoom = subscribeRaceRoom(roomId, (nextRoom) => {
      if (!nextRoom) {
        setActiveRoom(null);
        engineRef.current?.setRemoteRacers([]);
        return;
      }
      setActiveRoom((prev) => {
        if (prev && prev.status === 'waiting' && nextRoom.status === 'racing') {
          launchMultiplayerRoom(nextRoom);
        }
        return nextRoom;
      });
    });
    const unsubRacers = subscribeRaceRacers(roomId, (racers) => {
      const others = racers.filter((r) => r.uid !== user.uid);
      engineRef.current?.setRemoteRacers(others);
    });
    return () => {
      unsubRoom();
      unsubRacers();
    };
  }, [authReady, user, activeRoom?.id, launchMultiplayerRoom]);

  // Process Coins + XP + Difficulty progression once per finished race
  useEffect(() => {
    if (hud.phase !== 'gameover' || !hud.finishSummary) {
      rewardHandledRef.current = false;
      if (hud.phase === 'title' || hud.phase === 'playing') {
        setFinishReward(null);
      }
      return;
    }
    if (rewardHandledRef.current) return;
    rewardHandledRef.current = true;

    const summary = hud.finishSummary;
    const currentWins = getWinsAtDifficulty(difficultyState, summary.difficultyLevel);
    const breakdown = computeRaceReward({
      position: summary.position,
      totalRacers: summary.totalRacers,
      mode: summary.mode,
      mapId: summary.mapId,
      difficultyLevel: summary.difficultyLevel,
      winsAtLevel: currentWins,
      beatAiTeam: summary.beatAiTeam,
      airCount: summary.airCount,
      driftTime: summary.driftTime,
      isNewRecord: summary.isNewRecord,
    });

    if (activeRoom && activeRoom.status === 'racing' && user) {
      void updateRaceRoom(activeRoom.id, { status: 'finished' }).catch(() => {});
    }

    void saveRaceResult({
      xpEarned: breakdown.totalXp,
      coinsEarned: breakdown.totalCoins,
      won: summary.position === 1,
      difficultyLevel: summary.difficultyLevel,
      mapId: summary.mapId,
      finishTime: summary.totalTime,
    })
      .then((res) => {
        setFinishReward({
          breakdown,
          prevLevel: res.prevLevel,
          nextLevel: res.nextLevel,
          unlockedMaps: getNewlyUnlockedMapsByXp(res.prevXp, res.nextXp).map((m) => m.name),
          difficultyLevel: summary.difficultyLevel,
          winsAtDifficulty: res.winsAtDifficulty,
          unlockedNextDifficulty: res.unlockedNextDifficulty,
        });
      })
      .catch((err) => {
        console.error('Failed to save race reward:', err);
      });
  }, [hud.phase, hud.finishSummary, saveRaceResult, activeRoom, user, difficultyState]);

  const handleSwitchPreviewMode = (mode: 'car' | 'map') => {
    setPreviewMode(mode);
    engineRef.current?.setTitlePreviewMode(mode);
  };

  const handleSelectLivery = (livery: CarLivery) => {
    setSelectedLivery(livery);
    engineRef.current?.setLivery(livery);
    setPreviewMode('car');
    engineRef.current?.setTitlePreviewMode('car');
  };

  const handleInspectOrSelectCar = (model: CarModelSpec) => {
    setPreviewCarId(model.id);
    setPreviewMode('car');
    // Switch live stage to dark studio turntable showcasing the selected car!
    engineRef.current?.setCarModel(model);
    engineRef.current?.setTitlePreviewMode('car');
    const defaultLiv = CAR_LIVERIES.find((l) => l.id === model.defaultLiveryId);
    if (defaultLiv) {
      setSelectedLivery(defaultLiv);
      engineRef.current?.setLivery(defaultLiv);
    }
    if (isCarOwned(model, effectiveOwnedCars)) {
      setSelectedModel(model);
    }
  };

  const handleBuyPreviewCar = () => {
    const res = buyCar(previewCar.id);
    if (res.ok) {
      setSelectedModel(previewCar);
      engineRef.current?.setCarModel(previewCar);
      showTempNotice(res.message, 'green');
    } else {
      showTempNotice(res.message, 'amber');
    }
  };

  const handleSelectMap = (mapId: MapId) => {
    const spec = getMapById(mapId);
    const unlocked = isMapUnlocked(spec, effectiveXp);
    setPreviewMapId(mapId);
    setPreviewMode('map');
    engineRef.current?.setMap(mapId);
    engineRef.current?.setTitlePreviewMode('map');
    const mm = engineRef.current?.getTrackMinimapPath();
    if (mm) setMinimapGeo({ path: mm.path, viewBox: mm.viewBox });

    if (unlocked) {
      setSelectedMapId(mapId);
    } else {
      const need = Math.max(0, spec.unlockXp - effectiveXp);
      showTempNotice(
        `Live Demo: ${spec.name} (Need ${need} more XP to unlock for racing).`,
        'amber',
      );
    }
  };

  const handleSelectDifficulty = (lvl: number) => {
    if (lvl > difficultyState.maxUnlocked) {
      const prevLvl = lvl - 1;
      const w = getWinsAtDifficulty(difficultyState, prevLvl);
      showTempNotice(
        `Win ${WINS_PER_DIFFICULTY - w} more match${WINS_PER_DIFFICULTY - w === 1 ? '' : 'es'} at Lv.${prevLvl} (${w}/${WINS_PER_DIFFICULTY}) to unlock Lv.${lvl}.`,
        'amber',
      );
      return;
    }
    setSelectedDifficulty(lvl);
  };

  const handleQuickAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addLocalFriend(friendNameInput);
    if (res.ok) {
      setFriendNameInput('');
      showTempNotice(res.message, 'green');
    } else {
      showTempNotice(res.message, 'amber');
    }
  };

  const handleCopyFriendCode = async () => {
    try {
      await navigator.clipboard.writeText(friendCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showTempNotice(`Friend Code: ${friendCode}`, 'amber');
    }
  };

  const handleStart = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (activeRoom && activeRoom.status === 'waiting') {
      setSocialModalOpen(true);
      return;
    }
    // Always make sure the race uses an owned car & unlocked map (revert previews if needed)
    if (!isCarOwned(previewCar, effectiveOwnedCars)) {
      engineRef.current?.setCarModel(selectedModel);
      const fallbackLiv = CAR_LIVERIES.find((l) => l.id === selectedModel.defaultLiveryId);
      if (fallbackLiv) {
        setSelectedLivery(fallbackLiv);
        engineRef.current?.setLivery(fallbackLiv);
      }
      setPreviewCarId(selectedModel.id);
    }
    if (previewMapId !== selectedMapId) {
      engineRef.current?.setMap(selectedMapId);
      setPreviewMapId(selectedMapId);
      const mm = engineRef.current?.getTrackMinimapPath();
      if (mm) setMinimapGeo({ path: mm.path, viewBox: mm.viewBox });
    }
    engineRef.current?.setDifficulty(
      selectedDifficulty,
      getWinsAtDifficulty(difficultyState, selectedDifficulty),
    );
    engineRef.current?.setRaceMode('solo');
    engineRef.current?.startRace(false, 'solo');
  };

  const rpmFraction = Math.max(0, Math.min(1, (hud.rpm - 1000) / 7500));
  const gaugeRadius = 46;
  const gaugeCircumference = Math.PI * 1.4 * gaugeRadius;
  const gaugeDashOffset = gaugeCircumference * (1 - rpmFraction);
  const isRedline = rpmFraction > 0.84;

  const playerFinishEntry = hud.standings.find((s) => s.isPlayer);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#07070b] text-[#f8fafc]">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* ================================================================= */}
      {/* DARK-FIRST LANDING HUB WITH CAR SHOWROOM & MAP DEMO STAGE         */}
      {/* ================================================================= */}
      {hud.phase === 'title' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between overflow-y-auto p-3 sm:p-5 lg:overflow-hidden">
          {/* Subtle dark vignette keeping dark studio sleek & map demo vivid */}
          <div
            className="pointer-events-none fixed inset-0 transition-opacity duration-300"
            style={{
              background:
                previewMode === 'car'
                  ? 'radial-gradient(circle at 50% 52%, rgba(7,7,11,0.0) 0%, rgba(7,7,11,0.38) 58%, rgba(7,7,11,0.88) 100%)'
                  : 'radial-gradient(circle at 50% 48%, rgba(7,7,11,0.04) 0%, rgba(7,7,11,0.34) 56%, rgba(7,7,11,0.78) 100%)',
            }}
          />

          {/* TOP BAR: Logo + Coins + XP/Rank + Account */}
          <header className="relative z-10 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <svg
                viewBox="0 0 360 76"
                className="h-[46px] sm:h-[54px] w-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.75)]"
                role="img"
                aria-label="Alpenglow Pass"
              >
                <g transform="translate(2, 8)">
                  <circle cx="24" cy="22" r="16" fill="#f59e0b" />
                  <path
                    d="M3 42 L18 16 L28 30 L37 18 L51 42 Z"
                    fill="#0d0b10"
                    stroke="#f8fafc"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <line x1="2" y1="47" x2="52" y2="47" stroke="#f59e0b" strokeWidth="2.5" />
                </g>
                <text
                  x="66"
                  y="36"
                  fill="#f8fafc"
                  fontFamily="Oxanium, sans-serif"
                  fontSize="32"
                  fontWeight="800"
                  letterSpacing="2"
                >
                  ALPENGLOW
                </text>
                <text
                  x="68"
                  y="60"
                  fill="#fbbf24"
                  fontFamily="Oxanium, sans-serif"
                  fontSize="18"
                  fontWeight="700"
                  letterSpacing="12"
                >
                  PASS
                </text>
              </svg>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Coins Box */}
              <div
                data-testid="coins-balance"
                className="flex min-h-[42px] items-center gap-2 rounded-lg border border-[#fbbf24]/30 bg-[#0d0b10]/94 px-3 py-1.5"
              >
                <Coins className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
                <div className="leading-tight">
                  <div className="text-[9px] font-bold tracking-[0.12em] text-[#94a3b8] uppercase">
                    Coins
                  </div>
                  <div className="font-display text-sm font-extrabold text-[#fbbf24] tabular-nums">
                    {coins.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* XP & Rank Box */}
              <div
                data-testid="xp-balance"
                className="flex min-h-[42px] items-center gap-2.5 rounded-lg border border-[#38bdf8]/30 bg-[#0d0b10]/94 px-3 py-1.5"
              >
                <Zap className="h-4 w-4 text-[#38bdf8]" aria-hidden="true" />
                <div className="leading-tight">
                  <div className="flex items-center gap-2 text-[9px] font-bold tracking-[0.1em] uppercase">
                    <span className="text-[#38bdf8]">XP</span>
                    <span className="text-[#94a3b8]">Rank {effectiveLevel}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-extrabold text-[#f8fafc] tabular-nums">
                      {effectiveXp.toLocaleString()}
                    </span>
                    <div className="hidden sm:block h-1.5 w-16 overflow-hidden rounded-sm bg-white/10">
                      <div
                        className="h-full bg-[#38bdf8] transition-[width] duration-300"
                        style={{ width: `${Math.round(levelProgress.fraction * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Offline-Safe Account Button */}
              <button
                type="button"
                data-testid="account-button"
                onClick={() => {
                  setAuthInitialMode('signup');
                  setAuthModalOpen(true);
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/15 bg-[#131018]/94 px-3.5 py-1.5 text-xs font-bold tracking-[0.06em] text-[#f8fafc] uppercase transition-colors hover:border-[#f59e0b]/60 hover:bg-[#1d1826]"
              >
                <UserIcon className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
                <span>{accountMode === 'guest' ? 'Account' : displayName}</span>
              </button>
            </div>
          </header>

          {/* Notice Banner */}
          {notice && (
            <div className="relative z-20 mx-auto mt-2 max-w-lg">
              <div
                className={`rounded-lg border px-3.5 py-2 text-center text-xs font-semibold shadow-lg ${
                  notice.tone === 'green'
                    ? 'border-emerald-400/40 bg-[#0d2218]/95 text-emerald-200'
                    : 'border-[#fbbf24]/45 bg-[#23190f]/95 text-[#fde68a]'
                }`}
              >
                {notice.text}
              </div>
            </div>
          )}

          {/* MAIN 4-BOX HUB framing the open live 3D car showcase */}
          <main className="relative z-10 my-3 grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[342px_1fr_322px] lg:items-center lg:gap-4">
            {/* LEFT COLUMN: Box 1 (Garage) + Box 2 (Maps) */}
            <div className="flex flex-col gap-3">
              {/* BOX 1: GARAGE (Owned & Buyable Cars with Coins) */}
              <section
                aria-label="Garage"
                className="rounded-xl border border-white/12 bg-[#0d0b10]/94 p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.6)]"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShoppingBag className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
                    <h2 className="font-display text-xs font-extrabold tracking-[0.12em] text-[#f8fafc] uppercase">
                      Garage · Buy With Coins
                    </h2>
                  </div>
                  <span className="text-[10px] font-bold text-[#fbbf24] tabular-nums">
                    {effectiveOwnedCars.length}/{CAR_MODELS.length} Owned
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-2" role="radiogroup" aria-label="Car model">
                  {CAR_MODELS.map((model) => {
                    const owned = isCarOwned(model, effectiveOwnedCars);
                    const inspected = previewCar.id === model.id;
                    const activeRaceCar = selectedModel.id === model.id;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        role="radio"
                        aria-checked={inspected}
                        onClick={() => handleInspectOrSelectCar(model)}
                        className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                          inspected
                            ? 'border-[#fbbf24] bg-[#221a12] text-[#f8fafc]'
                            : owned
                              ? 'border-white/12 bg-[#16121d] text-[#e2e8f0] hover:border-white/28'
                              : 'border-[#fbbf24]/20 bg-[#14101a] text-[#cbd5e1] hover:border-[#fbbf24]/50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="truncate font-display text-[11px] font-bold uppercase">
                            {model.name}
                          </span>
                          {activeRaceCar ? (
                            <Check className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
                          ) : !owned ? (
                            <Lock className="h-2.5 w-2.5 shrink-0 text-[#fbbf24]" aria-hidden="true" />
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex w-full items-center justify-between text-[9px] font-semibold tabular-nums">
                          <span className="text-[#94a3b8]">{model.displayTopKmh} km/h</span>
                          <span className={owned ? 'text-emerald-400' : 'text-[#fbbf24]'}>
                            {owned ? (model.freeStarter ? 'Free' : 'Owned') : `${model.coinPrice}c`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected / Previewed Car Stats + Buy Button */}
                <div className="mt-2.5 rounded-lg border border-white/10 bg-[#131018] p-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Speed', val: previewCar.stats.speed },
                      { label: 'Accel', val: previewCar.stats.accel },
                      { label: 'Grip', val: previewCar.stats.grip },
                    ].map((s) => (
                      <div key={s.label} className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[9px] font-bold tracking-[0.08em] text-[#94a3b8] uppercase">
                          <span>{s.label}</span>
                          <span className="text-[#fbbf24] tabular-nums">{s.val}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-sm bg-white/10">
                          <div
                            className="h-full bg-[#f59e0b] transition-[width] duration-200"
                            style={{ width: `${s.val}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Paint finish">
                      {CAR_LIVERIES.map((liv) => {
                        const active = liv.id === selectedLivery.id;
                        return (
                          <button
                            key={liv.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={liv.name}
                            onClick={() => handleSelectLivery(liv)}
                            className={`h-5 w-5 rounded-full transition-transform ${
                              active
                                ? 'scale-110 ring-2 ring-[#fbbf24] ring-offset-1 ring-offset-[#131018]'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: liv.hex }}
                          />
                        );
                      })}
                    </div>

                    {previewOwned ? (
                      <span className="text-[10px] font-bold tracking-wider text-emerald-400 uppercase">
                        Equipped
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid="buy-car-button"
                        onClick={handleBuyPreviewCar}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[11px] font-extrabold tracking-wider uppercase transition-colors ${
                          coins >= previewCar.coinPrice
                            ? 'bg-[#fbbf24] text-[#0b090d] hover:bg-[#fcd34d]'
                            : 'border border-white/12 bg-[#1c1724] text-[#94a3b8]'
                        }`}
                      >
                        <Coins className="h-3 w-3" aria-hidden="true" />
                        <span>Buy · {previewCar.coinPrice}</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* BOX 2: MAPS (Unlocked with XP · Diverse Lengths & Jump Gaps) */}
              <section
                aria-label="Track Maps"
                className="rounded-xl border border-white/12 bg-[#0d0b10]/94 p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.6)]"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapIcon className="h-4 w-4 text-[#38bdf8]" aria-hidden="true" />
                    <h2 className="font-display text-xs font-extrabold tracking-[0.12em] text-[#f8fafc] uppercase">
                      Maps · Unlock With XP
                    </h2>
                  </div>
                  <span className="text-[10px] font-bold text-[#38bdf8] tabular-nums">
                    {activeMapSpec.laps} Laps · {activeMapSpec.lengthLabel}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Track map">
                  {TRACK_MAPS.map((m) => {
                    const unlocked = isMapUnlocked(m, effectiveXp);
                    const previewing = previewMode === 'map' && previewMapId === m.id;
                    const active = m.id === selectedMapId;
                    const xpPct = unlocked ? 100 : Math.min(100, Math.round((effectiveXp / Math.max(1, m.unlockXp)) * 100));
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={previewing || active}
                        onClick={() => handleSelectMap(m.id)}
                        className={`relative overflow-hidden rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                          previewing
                            ? 'border-[#38bdf8] bg-[#10202e] text-[#f8fafc]'
                            : active
                              ? 'border-[#38bdf8]/65 bg-[#0f1a24] text-[#f8fafc]'
                              : unlocked
                                ? 'border-white/10 bg-[#14141c] text-[#e2e8f0] hover:border-white/25'
                                : 'border-white/8 bg-[#101016] text-[#94a3b8] hover:border-[#38bdf8]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: m.swatchHex }}
                              aria-hidden="true"
                            />
                            <span className="truncate font-display text-[11px] font-bold uppercase">
                              {m.name}
                            </span>
                            {m.hasJumpGaps && (
                              <span className="shrink-0 rounded bg-red-950/90 px-1.5 py-0.5 text-[8px] font-bold tracking-wider text-red-300 uppercase">
                                Gap
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 text-[9px] font-bold tabular-nums text-[#38bdf8]">
                            {unlocked ? m.lengthCategory : `${m.unlockXp} XP`}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between text-[9px] text-[#94a3b8]">
                          <span className="truncate">{m.featureLabel}</span>
                          <span className="shrink-0 tabular-nums">
                            {m.lengthLabel} · +{m.coinBonus}c
                          </span>
                        </div>
                        {!unlocked && (
                          <div className="mt-1 h-1 w-full overflow-hidden rounded-sm bg-white/8">
                            <div
                              className="h-full bg-[#38bdf8]"
                              style={{ width: `${xpPct}%` }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* CENTER OPEN STAGE: Toggle + Contextual Car Showcase or Map Demo info */}
            <div className="flex flex-col items-center justify-between self-stretch py-1 pointer-events-none">
              <div className="pointer-events-auto inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#0c0c12]/92 p-1 shadow-xl">
                <button
                  type="button"
                  data-testid="preview-car-tab"
                  onClick={() => handleSwitchPreviewMode('car')}
                  className={`rounded-md px-3 py-1 text-[10px] font-extrabold tracking-[0.1em] uppercase transition-colors ${
                    previewMode === 'car'
                      ? 'bg-[#f59e0b] text-[#09090d]'
                      : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  Car Studio
                </button>
                <button
                  type="button"
                  data-testid="preview-map-tab"
                  onClick={() => handleSwitchPreviewMode('map')}
                  className={`rounded-md px-3 py-1 text-[10px] font-extrabold tracking-[0.1em] uppercase transition-colors ${
                    previewMode === 'map'
                      ? 'bg-[#38bdf8] text-[#07121c]'
                      : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  Map Demo
                </button>
              </div>

              <div
                data-testid="stage-caption"
                className="mt-4 lg:mt-0 rounded-xl border border-white/12 bg-[#0b0b10]/90 px-4 py-2 text-center shadow-2xl"
              >
                {previewMode === 'car' ? (
                  <>
                    <div className="text-[9px] font-bold tracking-[0.16em] text-[#fbbf24] uppercase">
                      Dark Studio · Car Showcase
                    </div>
                    <div className="font-display text-base font-extrabold tracking-[0.08em] text-[#f8fafc] uppercase">
                      {previewCar.name}
                    </div>
                    <div className="text-[10px] font-semibold tracking-[0.08em] text-[#94a3b8] uppercase">
                      {previewCar.tagline} · {previewCar.displayTopKmh} km/h
                      {!previewOwned ? ` · ${previewCar.coinPrice} Coins` : ' · Ready'}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-[9px] font-bold tracking-[0.16em] text-[#38bdf8] uppercase">
                      Live Demo Flythrough{!previewMapUnlocked ? ` · Locked (${previewMapSpec.unlockXp} XP)` : ''}
                    </div>
                    <div className="font-display text-base font-extrabold tracking-[0.08em] text-[#f8fafc] uppercase">
                      {previewMapSpec.name}
                    </div>
                    <div className="text-[10px] font-semibold tracking-[0.08em] text-[#cbd5e1] uppercase">
                      {previewMapSpec.lengthLabel} · {previewMapSpec.laps} Laps · {previewMapSpec.featureLabel}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Box 3 (Difficulty 1-20) + Box 4 (Friends List) */}
            <div className="flex flex-col gap-3">
              {/* BOX 3: DIFFICULTY LEVEL (1 to 20 · 10 wins per level) */}
              <section
                aria-label="Difficulty Levels"
                className="rounded-xl border border-white/12 bg-[#0d0b10]/94 p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.6)]"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Gauge className="h-4 w-4 text-[#f59e0b]" aria-hidden="true" />
                    <h2 className="font-display text-xs font-extrabold tracking-[0.12em] text-[#f8fafc] uppercase">
                      Difficulty · 1–20
                    </h2>
                  </div>
                  <span className="text-[10px] font-bold text-[#fbbf24] tabular-nums">
                    Max Lv.{difficultyState.maxUnlocked}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Difficulty level">
                  {DIFFICULTY_LEVELS.map((lvl) => {
                    const unlocked = lvl <= difficultyState.maxUnlocked;
                    const active = lvl === selectedDifficulty;
                    const wins = getWinsAtDifficulty(difficultyState, lvl);
                    const mastered = wins >= WINS_PER_DIFFICULTY;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`Difficulty level ${lvl}${unlocked ? `, ${wins} of 10 wins` : ', locked'}`}
                        onClick={() => handleSelectDifficulty(lvl)}
                        className={`flex h-9 flex-col items-center justify-center rounded-md border text-[11px] font-extrabold transition-colors tabular-nums ${
                          active
                            ? 'border-[#fbbf24] bg-[#f59e0b] text-[#0b090d]'
                            : mastered
                              ? 'border-emerald-400/45 bg-[#10241a] text-emerald-300'
                              : unlocked
                                ? 'border-white/12 bg-[#16121d] text-[#f8fafc] hover:border-[#fbbf24]/55'
                                : 'border-white/6 bg-[#110e15] text-[#475569]'
                        }`}
                      >
                        <span>{lvl}</span>
                        {unlocked && (
                          <span
                            className={`text-[7px] leading-none font-bold ${
                              active ? 'text-[#0b090d]/80' : mastered ? 'text-emerald-400' : 'text-[#94a3b8]'
                            }`}
                          >
                            {wins}/10
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Level Progress Bar */}
                <div className="mt-2.5 rounded-lg border border-white/10 bg-[#131018] p-2.5">
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span className="text-[#f8fafc]">
                      Lv.{selectedDifficulty} · Match {Math.min(WINS_PER_DIFFICULTY, winsAtSelectedDiff + 1)}/10
                    </span>
                    <span className="text-[#fbbf24] tabular-nums">
                      {winsAtSelectedDiff}/{WINS_PER_DIFFICULTY} Wins
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-white/10">
                    <div
                      className="h-full bg-[#f59e0b] transition-[width] duration-300"
                      style={{ width: `${Math.round((winsAtSelectedDiff / WINS_PER_DIFFICULTY) * 100)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[9px] text-[#94a3b8] tabular-nums">
                    <span>AI Pace {activeTuning.pacePctLabel}%</span>
                    <span className="text-[#38bdf8]">Reward x{activeTuning.rewardMult.toFixed(2)}</span>
                  </div>
                </div>
              </section>

              {/* BOX 4: FRIENDS LIST (Instant Offline + Optional Online Rooms) */}
              <section
                aria-label="Friends List"
                className="rounded-xl border border-white/12 bg-[#0d0b10]/94 p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.6)]"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
                    <h2 className="font-display text-xs font-extrabold tracking-[0.12em] text-[#f8fafc] uppercase">
                      Friends ({localFriends.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyFriendCode}
                    className="inline-flex items-center gap-1 rounded border border-white/12 bg-[#16121d] px-2 py-0.5 text-[9px] font-bold tracking-wider text-[#fbbf24] hover:border-[#fbbf24]/50"
                  >
                    {copiedCode ? <Check className="h-2.5 w-2.5 text-emerald-400" /> : <Copy className="h-2.5 w-2.5" />}
                    <span>{friendCode}</span>
                  </button>
                </div>

                <form onSubmit={handleQuickAddFriend} className="flex gap-1.5">
                  <input
                    type="text"
                    value={friendNameInput}
                    onChange={(e) => setFriendNameInput(e.target.value)}
                    placeholder="Add friend name..."
                    maxLength={24}
                    className="min-w-0 flex-1 rounded-md border border-white/12 bg-[#16121d] px-2.5 py-1.5 text-xs text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#f59e0b] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Add friend"
                    className="inline-flex items-center justify-center rounded-md bg-[#f59e0b] px-2.5 py-1.5 text-[#0b090d] hover:bg-[#fbbf24]"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </form>

                <div className="mt-2 flex max-h-[118px] flex-col gap-1 overflow-y-auto pr-0.5">
                  {localFriends.length === 0 ? (
                    <div className="rounded-md border border-dashed border-white/10 py-3 text-center text-[10px] text-[#94a3b8]">
                      No friends yet — add drivers above.
                    </div>
                  ) : (
                    localFriends.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between rounded-md border border-white/8 bg-[#14101a] px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#f8fafc]">{f.name}</div>
                          <div className="text-[9px] tracking-wider text-[#94a3b8]">{f.code}</div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => removeLocalFriend(f.id)}
                          className="rounded p-1 text-[#64748b] hover:bg-red-950/60 hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSocialModalOpen(true)}
                  className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#16121d] py-1.5 text-[10px] font-bold tracking-[0.08em] text-[#e2e8f0] uppercase hover:border-[#38bdf8]/50 hover:text-white"
                >
                  <Flag className="h-3 w-3 text-[#38bdf8]" aria-hidden="true" />
                  <span>{activeRoom ? `Room ${activeRoom.inviteCode}` : 'Online Race Rooms'}</span>
                </button>
              </section>
            </div>
          </main>

          {/* BOTTOM ACTION BAR: Dominant Start Race CTA + Hints */}
          <footer className="relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 bg-[#0d0b10]/94 px-4 py-2.5">
            <div className="hidden sm:flex flex-col text-[11px] leading-snug">
              <span className="font-bold text-[#f8fafc]">
                {selectedModel.name} · {activeMapSpec.name} · Lv.{selectedDifficulty}
              </span>
              <span className="text-[10px] text-[#94a3b8]">
                W/A/S/D Drive · Space Drift · Shift Nitro · C Camera · P Pause
              </span>
            </div>

            <div className="flex w-full sm:w-auto items-center justify-center gap-3">
              {hud.bestRecordTime !== null && (
                <div className="hidden md:block text-xs font-semibold text-[#fbbf24] tabular-nums">
                  Best {formatRaceTime(hud.bestRecordTime)}
                </div>
              )}
              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className="font-display inline-flex min-h-[46px] flex-1 sm:flex-none items-center justify-center gap-2.5 rounded-lg bg-[#f59e0b] px-9 py-2.5 text-sm font-extrabold tracking-[0.1em] text-[#0b090d] uppercase shadow-[0_8px_24px_rgba(245,158,11,0.42)] transition-colors hover:bg-[#fbbf24] active:translate-y-px"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>{activeRoom ? 'Open Lobby' : 'Start Race'}</span>
              </button>
            </div>
          </footer>
        </div>
      )}

      {/* ================================================================= */}
      {/* ACTIVE PLAYING HUD                                                */}
      {/* ================================================================= */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <div className="pointer-events-none fixed inset-0 z-10">
          <div className="absolute top-4 left-4 sm:top-6 sm:left-6 flex items-baseline gap-5 rounded-lg border border-white/12 bg-[#0d0b10]/88 px-4 py-2.5 shadow-xl">
            <div className="flex items-baseline gap-1">
              <span className="font-display text-3xl sm:text-4xl font-extrabold leading-none text-[#fbbf24] tabular-nums">
                {hud.position}
              </span>
              <span className="font-display text-sm font-semibold text-[#94a3b8]">
                /{hud.totalRacers}
              </span>
              <span className="ml-1 text-[10px] font-bold tracking-[0.12em] text-[#94a3b8] uppercase">
                Pos
              </span>
            </div>

            <div className="h-6 w-px bg-white/12" aria-hidden="true" />

            <div className="flex items-baseline gap-1">
              <span className="font-display text-2xl sm:text-3xl font-bold leading-none text-[#f8fafc] tabular-nums">
                {hud.lap}
              </span>
              <span className="font-display text-sm font-semibold text-[#94a3b8]">
                /{hud.totalLaps}
              </span>
              <span className="ml-1 text-[10px] font-bold tracking-[0.12em] text-[#94a3b8] uppercase">
                Lap
              </span>
            </div>

            <div className="hidden sm:block h-6 w-px bg-white/12" aria-hidden="true" />

            <div className="hidden sm:flex flex-col items-start">
              <span className="font-display text-lg font-bold leading-none text-[#f8fafc] tabular-nums">
                {formatRaceTime(hud.raceTime)}
              </span>
              <span className="mt-0.5 text-[10px] font-bold tracking-[0.12em] text-[#fbbf24] uppercase">
                Lv.{hud.difficultyLevel} · {hud.raceMode === 'versus' ? 'Versus' : hud.raceMode === 'coop' ? 'Co-op' : 'Solo'}
              </span>
            </div>
          </div>

          <div className="pointer-events-auto absolute top-4 right-4 sm:top-6 sm:right-6 flex items-center gap-2">
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Switch camera (current: ${hud.cameraMode})`}
              title="Camera (C)"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.cycleCamera();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#0d0b10]/88 text-[#f8fafc] hover:bg-[#1e1928]"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute (M)"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.toggleMute();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#0d0b10]/88 text-[#f8fafc] hover:bg-[#1e1928]"
            >
              {hud.muted ? (
                <VolumeX className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart race"
              title="Restart (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.restartRace();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#0d0b10]/88 text-[#f8fafc] hover:bg-[#1e1928]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause race"
              title="Pause (P)"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.togglePause();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#0d0b10]/88 text-[#f8fafc] hover:bg-[#1e1928]"
            >
              <Pause className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {hud.phase === 'playing' && hud.countdown >= 0 && (
            <div className="fixed inset-x-0 top-[26%] flex justify-center">
              <div
                className={`font-display text-7xl sm:text-8xl font-extrabold tracking-widest hud-stroke hud-text-shadow ${
                  hud.countdown === 0 ? 'text-[#fbbf24]' : 'text-[#fff7ef]'
                }`}
              >
                {hud.countdown === 0 ? 'GO!' : hud.countdown}
              </div>
            </div>
          )}

          {hud.phase === 'playing' && hud.fallingHazard && (
            <div className="fixed inset-x-0 top-[18%] flex justify-center px-4">
              <div className="inline-flex items-center gap-2 rounded-lg border border-red-400/50 bg-[#7f1d1d]/95 px-5 py-2.5 text-sm sm:text-base font-extrabold tracking-[0.1em] text-[#fff6f0] uppercase shadow-2xl">
                <AlertTriangle className="h-5 w-5 text-[#fde047]" aria-hidden="true" />
                <span>Fell into {hud.fallingHazard} — Restarting...</span>
              </div>
            </div>
          )}

          {hud.phase === 'playing' && hud.wrongWay && !hud.fallingHazard && (
            <div className="fixed inset-x-0 top-[18%] flex justify-center">
              <div className="font-display rounded-lg bg-[#991b1b]/92 px-5 py-2 text-lg font-extrabold tracking-[0.16em] text-[#fff6f0] uppercase shadow-lg">
                Wrong Way
              </div>
            </div>
          )}

          <div className="hidden md:block absolute bottom-6 left-6 rounded-lg border border-white/12 bg-[#0d0b10]/88 p-2.5 shadow-xl">
            <svg viewBox={minimapGeo.viewBox} className="h-[112px] w-[140px]" aria-label="Track minimap">
              {minimapGeo.path && (
                <>
                  <path
                    d={minimapGeo.path}
                    fill="none"
                    stroke="rgba(13,11,16,0.9)"
                    strokeWidth="9"
                    strokeLinejoin="round"
                  />
                  <path
                    d={minimapGeo.path}
                    fill="none"
                    stroke="rgba(203,213,225,0.65)"
                    strokeWidth="3.5"
                    strokeLinejoin="round"
                  />
                </>
              )}
              {hud.dots
                .slice()
                .sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer))
                .map((d, idx) => (
                  <circle
                    key={idx}
                    cx={d.x}
                    cy={d.y}
                    r={d.isPlayer ? 5.5 : d.isFriend ? 4.8 : 3.8}
                    fill={d.isPlayer ? '#fbbf24' : d.isFriend ? '#38bdf8' : d.color}
                    stroke="#0b090d"
                    strokeWidth={d.isPlayer ? 2 : 1.2}
                  />
                ))}
            </svg>
          </div>

          <div className="hidden md:flex absolute bottom-6 right-6 items-center gap-4 rounded-xl border border-white/12 bg-[#0d0b10]/90 px-4 py-3 shadow-xl">
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-2 text-[10px] font-bold tracking-[0.12em] text-[#cbd5e1] uppercase">
                {hud.airborne && <span className="text-[#fde047]">Air</span>}
                {hud.padBoostActive && <span className="text-[#38bdf8]">Boost</span>}
                {hud.drifting && !hud.airborne && <span className="text-[#fbbf24]">Drift</span>}
                <span>Nitro</span>
              </div>
              <div className="h-2.5 w-28 overflow-hidden rounded-sm bg-[#211b2a]">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{
                    width: `${hud.nitro}%`,
                    backgroundColor: hud.nitroActive ? '#38bdf8' : '#f59e0b',
                  }}
                />
              </div>
              <div className="mt-1 text-[11px] font-medium text-[#94a3b8] tabular-nums">
                Lap · {formatRaceTime(hud.currentLapTime)}
              </div>
            </div>

            <div className="relative flex h-[106px] w-[116px] flex-col items-center justify-center">
              <svg viewBox="0 0 116 116" className="absolute inset-0 h-full w-full -rotate-[216deg]">
                <circle
                  cx="58"
                  cy="58"
                  r={gaugeRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="7"
                  strokeDasharray={`${gaugeCircumference} 400`}
                  strokeLinecap="round"
                />
                <circle
                  cx="58"
                  cy="58"
                  r={gaugeRadius}
                  fill="none"
                  stroke={isRedline ? '#ef4444' : '#f59e0b'}
                  strokeWidth="7"
                  strokeDasharray={`${gaugeCircumference} 400`}
                  strokeDashoffset={gaugeDashOffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="relative flex flex-col items-center pt-1">
                <span
                  data-testid="speed-value"
                  className="font-display text-3xl font-extrabold leading-none text-[#f8fafc] tabular-nums"
                >
                  {hud.speedKmh}
                </span>
                <span className="mt-0.5 text-[9px] font-bold tracking-[0.16em] text-[#94a3b8] uppercase">
                  km/h
                </span>
                <span className="font-display mt-1 text-sm font-bold text-[#fbbf24] tabular-nums">
                  {hud.gear === 0 ? 'R' : `G${hud.gear}`}
                </span>
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex md:hidden absolute inset-x-4 bottom-4 items-end justify-between">
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Steer left"
                onPointerDown={() => engineRef.current?.setTouchInput({ steer: -1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ steer: 0 })}
                className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-[#0d0b10]/90 font-display text-xl font-bold text-[#f8fafc] active:bg-[#f59e0b]"
              >
                L
              </button>
              <button
                type="button"
                aria-label="Steer right"
                onPointerDown={() => engineRef.current?.setTouchInput({ steer: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ steer: 0 })}
                className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-[#0d0b10]/90 font-display text-xl font-bold text-[#f8fafc] active:bg-[#f59e0b]"
              >
                R
              </button>
            </div>
            <div className="flex items-end gap-2">
              <div className="mr-1 text-right hud-text-shadow">
                <div className="font-display text-2xl font-extrabold leading-none tabular-nums">
                  {hud.speedKmh}
                </div>
                <div className="text-[9px] uppercase tracking-widest text-[#cbd5e1]">km/h</div>
              </div>
              <button
                type="button"
                aria-label="Brake"
                onPointerDown={() => engineRef.current?.setTouchInput({ brake: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ brake: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ brake: 0 })}
                className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-[#7f1d1d]/92 font-display text-xs font-bold uppercase tracking-wider text-[#f8fafc]"
              >
                Brk
              </button>
              <button
                type="button"
                aria-label="Accelerate"
                onPointerDown={() => engineRef.current?.setTouchInput({ throttle: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                className="flex h-16 w-16 items-center justify-center rounded-xl border border-white/15 bg-[#f59e0b] font-display text-xs font-extrabold uppercase tracking-wider text-[#0b090d]"
              >
                Gas
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PAUSE MODAL                                                       */}
      {/* ================================================================= */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060508]/80 p-4">
          <div className="w-full max-w-sm rounded-xl border border-white/12 bg-[#0d0b10] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-extrabold tracking-[0.08em] text-[#f8fafc] uppercase">
              Paused
            </h2>
            <p className="mt-1.5 text-sm text-[#94a3b8] tabular-nums">
              {activeMapSpec.name} · Lv.{hud.difficultyLevel} · Lap {hud.lap}/{hud.totalLaps}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.resumeRace();
                }}
                className="font-display min-h-[44px] w-full rounded-lg bg-[#f59e0b] px-4 py-2.5 text-sm font-extrabold tracking-[0.08em] text-[#0b090d] uppercase hover:bg-[#fbbf24]"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.restartRace();
                }}
                className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#16121d] px-4 py-2.5 text-sm font-semibold text-[#f8fafc] hover:bg-[#221c2c]"
              >
                Restart Race
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.returnToTitle();
                }}
                className="min-h-[44px] w-full rounded-lg px-4 py-2 text-sm font-medium text-[#94a3b8] hover:bg-white/5 hover:text-white"
              >
                Back to Garage Hub
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* FINISH / DUAL REWARD MODAL (COINS + XP + DIFFICULTY PROGRESS)     */}
      {/* ================================================================= */}
      {hud.phase === 'gameover' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060508]/85 p-4">
          <div className="w-full max-w-md rounded-xl border border-white/12 bg-[#0d0b10] p-6 shadow-2xl">
            <div className="text-center">
              <div className="text-xs font-bold tracking-[0.16em] text-[#fbbf24] uppercase">
                Finish · {getMapById(hud.mapId).name} · Lv.{hud.difficultyLevel}
              </div>
              <h2 className="font-display mt-1 text-5xl font-extrabold tracking-wide text-[#f8fafc]">
                {ordinal(hud.position)}
              </h2>
            </div>

            {finishReward && (
              <div className="mt-4 flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-[#fbbf24]/35 bg-[#1d1710] p-3 text-center">
                    <div className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.12em] text-[#fbbf24] uppercase">
                      <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Coins</span>
                    </div>
                    <div className="font-display mt-0.5 text-2xl font-extrabold text-[#fbbf24] tabular-nums">
                      +{finishReward.breakdown.totalCoins}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#38bdf8]/35 bg-[#0f1c26] p-3 text-center">
                    <div className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.12em] text-[#38bdf8] uppercase">
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>XP Earned</span>
                    </div>
                    <div className="font-display mt-0.5 text-2xl font-extrabold text-[#38bdf8] tabular-nums">
                      +{finishReward.breakdown.totalXp}
                    </div>
                  </div>
                </div>

                {/* Difficulty Level Progress */}
                <div className="rounded-lg border border-white/10 bg-[#14101a] px-3 py-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5 text-[#f8fafc]">
                      <Trophy className="h-3.5 w-3.5 text-[#fbbf24]" aria-hidden="true" />
                      Difficulty Lv.{finishReward.difficultyLevel}
                    </span>
                    <span className="text-[#fbbf24] tabular-nums">
                      {finishReward.winsAtDifficulty}/{WINS_PER_DIFFICULTY} Wins
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-white/10">
                    <div
                      className="h-full bg-[#f59e0b]"
                      style={{
                        width: `${Math.round((finishReward.winsAtDifficulty / WINS_PER_DIFFICULTY) * 100)}%`,
                      }}
                    />
                  </div>
                  {finishReward.unlockedNextDifficulty && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Difficulty Lv.{finishReward.unlockedNextDifficulty} Unlocked!</span>
                    </div>
                  )}
                </div>

                {finishReward.unlockedMaps.length > 0 && (
                  <div className="rounded-lg border border-[#38bdf8]/40 bg-[#10202e] px-3 py-2 text-xs font-bold text-[#7dd3fc]">
                    New Map Unlocked: {finishReward.unlockedMaps.join(', ')}!
                  </div>
                )}

                {affordableCarCount > 0 && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.returnToTitle()}
                    className="rounded-lg border border-[#fbbf24]/40 bg-[#231a10] px-3 py-2 text-xs font-bold text-[#fde68a] hover:bg-[#2f2314]"
                  >
                    You can afford {affordableCarCount} new car{affordableCarCount === 1 ? '' : 's'} in the Garage!
                  </button>
                )}
              </div>
            )}

            <div className="mt-4 grid grid-cols-3 gap-3 border-y border-white/10 py-3 text-center">
              <div>
                <div className="text-[10px] tracking-[0.12em] text-[#94a3b8] uppercase">Total</div>
                <div className="font-display mt-0.5 text-base font-bold text-[#f8fafc] tabular-nums">
                  {formatRaceTime(playerFinishEntry?.totalTime ?? hud.raceTime)}
                </div>
              </div>
              <div>
                <div className="text-[10px] tracking-[0.12em] text-[#94a3b8] uppercase">Best Lap</div>
                <div className="font-display mt-0.5 text-base font-bold text-[#f8fafc] tabular-nums">
                  {formatRaceTime(hud.bestLapTime)}
                </div>
              </div>
              <div>
                <div className="text-[10px] tracking-[0.12em] text-[#94a3b8] uppercase">Record</div>
                <div className="font-display mt-0.5 text-base font-bold text-[#fbbf24] tabular-nums">
                  {hud.bestRecordTime !== null ? formatRaceTime(hud.bestRecordTime) : '--:--.-'}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-1.5">
              {hud.standings.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between rounded-md px-3 py-1.5 text-sm ${
                    entry.isPlayer
                      ? 'bg-[#f59e0b]/20 font-semibold text-[#f8fafc]'
                      : entry.isFriend
                        ? 'bg-[#38bdf8]/18 text-[#e0f2fe]'
                        : 'text-[#cbd5e1]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display w-6 text-left text-[#fbbf24] tabular-nums">
                      {entry.position}.
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: entry.colorHex }}
                      aria-hidden="true"
                    />
                    <span>
                      {entry.name}
                      {entry.isFriend ? ' · Friend' : ''}
                    </span>
                  </div>
                  <span className="font-display text-xs tabular-nums opacity-90">
                    {entry.finished ? formatRaceTime(entry.totalTime) : 'Racing'}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.restartRace();
                }}
                className="font-display min-h-[44px] flex-1 rounded-lg bg-[#f59e0b] px-4 py-2 text-sm font-extrabold tracking-[0.08em] text-[#0b090d] uppercase hover:bg-[#fbbf24]"
              >
                Race Again
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.returnToTitle();
                }}
                className="min-h-[44px] rounded-lg border border-white/12 bg-[#16121d] px-4 py-2 text-sm font-semibold text-[#f8fafc] hover:bg-[#221c2c]"
              >
                Garage Hub
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline-Safe Quick Driver Account & Optional Cloud Sync Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authInitialMode}
      />

      {/* Friends & Online Race Rooms Modal */}
      <SocialModal
        open={socialModalOpen}
        onClose={() => setSocialModalOpen(false)}
        onOpenAuth={(mode = 'signup') => {
          setAuthInitialMode(mode);
          setAuthModalOpen(true);
        }}
        activeRoom={activeRoom}
        onRoomChange={setActiveRoom}
        onLaunchMultiplayer={launchMultiplayerRoom}
      />
    </div>
  );
}
