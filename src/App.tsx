/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  CAR_LIVERIES,
  CAR_MODELS,
  CarLivery,
  CarModelSpec,
  HudSnapshot,
} from './game/types';
import { RaceEngineController, createRaceEngine } from './game/engine';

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
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngineController | null>(null);
  const [selectedLivery, setSelectedLivery] = useState<CarLivery>(CAR_LIVERIES[0]);
  const [selectedModel, setSelectedModel] = useState<CarModelSpec>(CAR_MODELS[0]);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [minimapGeo, setMinimapGeo] = useState<{ path: string; viewBox: string }>({
    path: '',
    viewBox: '0 0 160 128',
  });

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
    );
    engineRef.current = controller;
    const mm = controller.getTrackMinimapPath();
    setMinimapGeo({ path: mm.path, viewBox: mm.viewBox });

    return () => {
      controller.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectLivery = (livery: CarLivery) => {
    setSelectedLivery(livery);
    engineRef.current?.setLivery(livery);
  };

  const handleSelectModel = (model: CarModelSpec) => {
    setSelectedModel(model);
    engineRef.current?.setCarModel(model);
    const defaultLiv = CAR_LIVERIES.find((l) => l.id === model.defaultLiveryId);
    if (defaultLiv) {
      setSelectedLivery(defaultLiv);
      engineRef.current?.setLivery(defaultLiv);
    }
  };

  const handleStart = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    engineRef.current?.startRace(false);
  };

  const rpmFraction = Math.max(0, Math.min(1, (hud.rpm - 1000) / 7500));
  const gaugeRadius = 46;
  const gaugeCircumference = Math.PI * 1.4 * gaugeRadius;
  const gaugeDashOffset = gaugeCircumference * (1 - rpmFraction);
  const isRedline = rpmFraction > 0.84;

  const playerFinishEntry = hud.standings.find((s) => s.isPlayer);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#1a1118] text-[#f8f1eb]">
      {/* Dedicated WebGL Mount Container — isolated from HUD reconciliation */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* TITLE SCREEN OVERLAY — Clean negative-space upper-left lockup over live sunset vista */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10">
          {/* Subtle top-left gradient scrim for razor-sharp WCAG contrast against bright sunset clouds */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(120deg, rgba(20, 12, 18, 0.72) 0%, rgba(20, 12, 18, 0.34) 44%, rgba(20, 12, 18, 0.0) 76%)',
            }}
          />

          <div className="relative z-10 max-w-lg pt-2">
            {/* Bespoke SVG Alpine Crest & Title Lockup */}
            <svg
              viewBox="0 0 380 112"
              className="w-[310px] sm:w-[380px] drop-shadow-[0_6px_22px_rgba(0,0,0,0.65)]"
              role="img"
              aria-label="Alpenglow Pass"
            >
              {/* Stylized twin sunset alpine peak emblem */}
              <g transform="translate(2, 10)">
                <circle cx="28" cy="24" r="17" fill="#f59e0b" opacity="0.92" />
                <path
                  d="M4 44 L20 18 L31 32 L40 20 L54 44 Z"
                  fill="#1a1118"
                  stroke="#f8e6d2"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path d="M15 26 L20 18 L24 23 L20 26 Z" fill="#f8e6d2" opacity="0.9" />
                <line x1="2" y1="49" x2="56" y2="49" stroke="#f59e0b" strokeWidth="2.5" />
              </g>
              <text
                x="72"
                y="46"
                fill="#fff6ec"
                fontFamily="Oxanium, sans-serif"
                fontSize="40"
                fontWeight="800"
                letterSpacing="2"
              >
                ALPENGLOW
              </text>
              <text
                x="73"
                y="84"
                fill="#f5b26b"
                fontFamily="Oxanium, sans-serif"
                fontSize="28"
                fontWeight="700"
                letterSpacing="11"
              >
                PASS
              </text>
            </svg>

            {/* Car Model Selector + Paint Finish + Primary Start Action */}
            <div className="pointer-events-auto mt-5 flex flex-col items-start gap-4">
              {/* Four Car Models with distinct top speeds */}
              <div className="flex w-full max-w-[390px] flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] font-semibold tracking-[0.14em] text-[#e8d5c4]/85 uppercase">
                    Select Car · {selectedModel.tagline}
                  </span>
                  <span className="font-display text-xs font-bold text-[#f5b26b] tabular-nums">
                    {selectedModel.displayTopKmh} km/h
                  </span>
                </div>
                <div
                  className="grid grid-cols-2 gap-1.5"
                  role="radiogroup"
                  aria-label="Car model"
                >
                  {CAR_MODELS.map((model) => {
                    const active = model.id === selectedModel.id;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          handleSelectModel(model);
                        }}
                        className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-[#f5b26b] bg-[#2a191b]/88 text-[#fff8f0]'
                            : 'border-white/14 bg-[#160f16]/68 text-[#e5d2c0]/85 hover:border-white/30 hover:bg-[#22161e]/82'
                        }`}
                      >
                        <span className="font-display text-xs font-bold tracking-[0.04em] uppercase">
                          {model.name}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium text-[#f5b26b]/90 tabular-nums">
                          {model.displayTopKmh} km/h · {model.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Compact Speed / Accel / Grip bars for active model */}
                <div className="mt-1 grid grid-cols-3 gap-2.5 rounded-lg border border-white/10 bg-[#160f16]/65 px-3 py-2">
                  {[
                    { label: 'Speed', val: selectedModel.stats.speed },
                    { label: 'Accel', val: selectedModel.stats.accel },
                    { label: 'Grip', val: selectedModel.stats.grip },
                  ].map((stat) => (
                    <div key={stat.label} className="flex flex-col gap-1">
                      <div className="flex justify-between text-[9px] font-semibold tracking-[0.12em] text-[#decab8]/85 uppercase">
                        <span>{stat.label}</span>
                        <span className="tabular-nums text-[#f5b26b]">{stat.val}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/12">
                        <div
                          className="h-full bg-[#f59e0b] transition-[width] duration-200"
                          style={{ width: `${stat.val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Paint Swatches */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium tracking-[0.14em] text-[#e8d5c4]/80 uppercase">
                  Finish · {selectedLivery.name}
                </span>
                <div className="flex items-center gap-2.5" role="radiogroup" aria-label="Car finish">
                  {CAR_LIVERIES.map((liv) => {
                    const active = liv.id === selectedLivery.id;
                    return (
                      <button
                        key={liv.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={liv.name}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          handleSelectLivery(liv);
                        }}
                        className={`h-7 w-7 rounded-full transition-transform ${
                          active
                            ? 'scale-110 ring-2 ring-[#f5b26b] ring-offset-2 ring-offset-[#1a1118]'
                            : 'opacity-80 hover:scale-105 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: liv.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStart}
                  className="font-display inline-flex min-h-[48px] items-center gap-3 rounded-lg bg-[#d96926] px-8 py-3 text-base font-bold tracking-[0.08em] text-[#fffaf5] uppercase shadow-[0_10px_28px_rgba(217,105,38,0.42)] transition-colors hover:bg-[#ea7a32] active:translate-y-px"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Start Race</span>
                </button>
                {hud.bestRecordTime !== null && (
                  <div className="hud-text-shadow text-sm text-[#f3e1d0]/90 tabular-nums">
                    Best · {formatRaceTime(hud.bestRecordTime)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Flat single-line control hint in bottom safe margin */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 text-xs font-medium tracking-[0.08em] text-[#f4e6d8]/85 hud-text-shadow">
            <span>W/A/S/D or Arrows Drive · Space Drift · Shift Nitro · C Camera · P Pause</span>
            <span>3 Laps · 2,480 m Summit Circuit</span>
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD — Compact perimeter corners, >= 85% clear center viewport */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <div className="pointer-events-none fixed inset-0 z-10">
          {/* Top-Left: Position, Lap, Race Timer */}
          <div className="absolute top-4 left-4 sm:top-6 sm:left-6 flex items-baseline gap-6 rounded-lg bg-[#160f16]/72 px-4 py-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.4)] border border-white/10">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-3xl sm:text-4xl font-extrabold leading-none text-[#f5b26b] tabular-nums">
                {hud.position}
              </span>
              <span className="font-display text-sm font-semibold text-[#e6d5c6]/70">
                /{hud.totalRacers}
              </span>
              <span className="ml-1 text-[10px] font-semibold tracking-[0.14em] text-[#d9c4b0]/75 uppercase">
                Pos
              </span>
            </div>

            <div className="h-6 w-px bg-white/15" aria-hidden="true" />

            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-2xl sm:text-3xl font-bold leading-none text-[#fff6ec] tabular-nums">
                {hud.lap}
              </span>
              <span className="font-display text-sm font-semibold text-[#e6d5c6]/70">
                /{hud.totalLaps}
              </span>
              <span className="ml-1 text-[10px] font-semibold tracking-[0.14em] text-[#d9c4b0]/75 uppercase">
                Lap
              </span>
            </div>

            <div className="hidden sm:block h-6 w-px bg-white/15" aria-hidden="true" />

            <div className="hidden sm:flex flex-col items-start">
              <span className="font-display text-lg font-bold leading-none text-[#fff6ec] tabular-nums">
                {formatRaceTime(hud.raceTime)}
              </span>
              <span className="mt-0.5 text-[10px] font-medium tracking-[0.12em] text-[#d9c4b0]/70 uppercase">
                Time
              </span>
            </div>
          </div>

          {/* Top-Right: Compact utility square icon buttons */}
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
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#160f16]/76 text-[#f6eadf] transition-colors hover:bg-[#2a1d26]"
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
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#160f16]/76 text-[#f6eadf] transition-colors hover:bg-[#2a1d26]"
            >
              {hud.muted ? (
                <VolumeX className="h-4 w-4 text-[#f59e0b]" aria-hidden="true" />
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
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#160f16]/76 text-[#f6eadf] transition-colors hover:bg-[#2a1d26]"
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
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-[#160f16]/76 text-[#f6eadf] transition-colors hover:bg-[#2a1d26]"
            >
              <Pause className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Center-Top transient Countdown / Wrong Way / Drift callout */}
          {hud.phase === 'playing' && hud.countdown >= 0 && (
            <div className="fixed inset-x-0 top-[26%] flex justify-center">
              <div
                className={`font-display text-7xl sm:text-8xl font-extrabold tracking-widest hud-stroke hud-text-shadow ${
                  hud.countdown === 0 ? 'text-[#f5b26b]' : 'text-[#fff7ef]'
                }`}
              >
                {hud.countdown === 0 ? 'GO!' : hud.countdown}
              </div>
            </div>
          )}

          {hud.phase === 'playing' && hud.wrongWay && (
            <div className="fixed inset-x-0 top-[18%] flex justify-center">
              <div className="font-display rounded-lg bg-[#991b1b]/90 px-5 py-2 text-lg font-extrabold tracking-[0.16em] text-[#fff6f0] uppercase shadow-lg">
                Wrong Way
              </div>
            </div>
          )}

          {/* Bottom-Left: Real Spline Circuit Minimap */}
          <div className="hidden md:block absolute bottom-6 left-6 rounded-lg border border-white/10 bg-[#160f16]/72 p-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.4)]">
            <svg viewBox={minimapGeo.viewBox} className="h-[112px] w-[140px]" aria-label="Track minimap">
              {minimapGeo.path && (
                <>
                  <path
                    d={minimapGeo.path}
                    fill="none"
                    stroke="rgba(24,18,22,0.85)"
                    strokeWidth="9"
                    strokeLinejoin="round"
                  />
                  <path
                    d={minimapGeo.path}
                    fill="none"
                    stroke="rgba(235,214,194,0.62)"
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
                    r={d.isPlayer ? 5.5 : 3.8}
                    fill={d.isPlayer ? '#f5b26b' : d.color}
                    stroke="#140d13"
                    strokeWidth={d.isPlayer ? 2 : 1.2}
                  />
                ))}
            </svg>
          </div>

          {/* Bottom-Right: Tachometer Arc + Hero Speedometer + Gear + Nitro Bar */}
          <div className="hidden md:flex absolute bottom-6 right-6 items-center gap-4 rounded-xl border border-white/10 bg-[#160f16]/78 px-4 py-3 shadow-[0_8px_26px_rgba(0,0,0,0.46)]">
            {/* Compact Nitro Bar */}
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.12em] text-[#f0d8c0]/85 uppercase">
                {hud.airborne && <span className="text-[#fde047]">Air</span>}
                {hud.padBoostActive && <span className="text-[#38bdf8]">Boost</span>}
                {hud.drifting && !hud.airborne && <span className="text-[#f5b26b]">Drift</span>}
                <span>Nitro</span>
              </div>
              <div className="h-2.5 w-28 overflow-hidden rounded-sm bg-[#2b2028]">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{
                    width: `${hud.nitro}%`,
                    backgroundColor: hud.nitroActive ? '#38bdf8' : '#f59e0b',
                  }}
                />
              </div>
              <div className="mt-1 text-[11px] font-medium text-[#d9c4b0]/75 tabular-nums">
                Lap · {formatRaceTime(hud.currentLapTime)}
              </div>
            </div>

            {/* Radial Tachometer + Digital Speed + Gear */}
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
                  className="font-display text-3xl font-extrabold leading-none text-[#fff8f0] tabular-nums"
                >
                  {hud.speedKmh}
                </span>
                <span className="mt-0.5 text-[9px] font-semibold tracking-[0.16em] text-[#decab8]/80 uppercase">
                  km/h
                </span>
                <span className="font-display mt-1 text-sm font-bold text-[#f5b26b] tabular-nums">
                  {hud.gear === 0 ? 'R' : `G${hud.gear}`}
                </span>
              </div>
            </div>
          </div>

          {/* Mobile Touch Controls (shown only below md breakpoint) */}
          <div className="pointer-events-auto flex md:hidden absolute inset-x-4 bottom-4 items-end justify-between">
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Steer left"
                onPointerDown={() => engineRef.current?.setTouchInput({ steer: -1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ steer: 0 })}
                className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-[#160f16]/82 font-display text-xl font-bold text-[#fff6ec] active:bg-[#d96926]"
              >
                L
              </button>
              <button
                type="button"
                aria-label="Steer right"
                onPointerDown={() => engineRef.current?.setTouchInput({ steer: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ steer: 0 })}
                className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-[#160f16]/82 font-display text-xl font-bold text-[#fff6ec] active:bg-[#d96926]"
              >
                R
              </button>
            </div>
            <div className="flex items-end gap-2">
              <div className="mr-1 text-right hud-text-shadow">
                <div className="font-display text-2xl font-extrabold leading-none tabular-nums">
                  {hud.speedKmh}
                </div>
                <div className="text-[9px] uppercase tracking-widest text-[#e6d5c6]">km/h</div>
              </div>
              <button
                type="button"
                aria-label="Brake"
                onPointerDown={() => engineRef.current?.setTouchInput({ brake: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ brake: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ brake: 0 })}
                className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-[#7f1d1d]/86 font-display text-xs font-bold uppercase tracking-wider text-[#fff6ec]"
              >
                Brk
              </button>
              <button
                type="button"
                aria-label="Accelerate"
                onPointerDown={() => engineRef.current?.setTouchInput({ throttle: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                className="flex h-16 w-16 items-center justify-center rounded-xl border border-white/15 bg-[#d96926]/92 font-display text-xs font-bold uppercase tracking-wider text-[#fffaf5]"
              >
                Gas
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b12]/72 p-4">
          <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#1c131b] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-extrabold tracking-[0.08em] text-[#fff6ec] uppercase">
              Paused
            </h2>
            <p className="mt-1.5 text-sm text-[#d9c4b0]/80 tabular-nums">
              Lap {hud.lap}/{hud.totalLaps} · {formatRaceTime(hud.raceTime)}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.resumeRace();
                }}
                className="font-display min-h-[44px] w-full rounded-lg bg-[#d96926] px-4 py-2.5 text-sm font-bold tracking-[0.08em] text-[#fffaf5] uppercase transition-colors hover:bg-[#ea7a32]"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.restartRace();
                }}
                className="min-h-[44px] w-full rounded-lg border border-white/14 bg-[#2a1d28] px-4 py-2.5 text-sm font-semibold text-[#f4e6d8] transition-colors hover:bg-[#352632]"
              >
                Restart Race
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.returnToTitle();
                }}
                className="min-h-[44px] w-full rounded-lg px-4 py-2 text-sm font-medium text-[#d9c4b0]/85 transition-colors hover:bg-white/5 hover:text-white"
              >
                Back to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FINISH / GAME OVER MODAL */}
      {hud.phase === 'gameover' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b12]/76 p-4">
          <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#1c131b] p-7 shadow-2xl">
            <div className="text-center">
              <div className="text-xs font-semibold tracking-[0.18em] text-[#f5b26b] uppercase">
                Finish · Alpenglow Pass
              </div>
              <h2 className="font-display mt-1 text-5xl font-extrabold tracking-wide text-[#fff6ec]">
                {ordinal(hud.position)}
              </h2>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 border-y border-white/10 py-4 text-center">
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#d9c4b0]/70">Total</div>
                <div className="font-display mt-0.5 text-base font-bold text-[#fff6ec] tabular-nums">
                  {formatRaceTime(playerFinishEntry?.totalTime ?? hud.raceTime)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#d9c4b0]/70">Best Lap</div>
                <div className="font-display mt-0.5 text-base font-bold text-[#fff6ec] tabular-nums">
                  {formatRaceTime(hud.bestLapTime)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#d9c4b0]/70">Record</div>
                <div className="font-display mt-0.5 text-base font-bold text-[#f5b26b] tabular-nums">
                  {hud.bestRecordTime !== null ? formatRaceTime(hud.bestRecordTime) : '--:--.-'}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-1.5">
              {hud.standings.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between rounded-md px-3 py-2 text-sm ${
                    entry.isPlayer ? 'bg-[#d96926]/22 text-[#fff6ec] font-semibold' : 'text-[#e2d0be]/85'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display w-6 text-left text-[#f5b26b] tabular-nums">
                      {entry.position}.
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: entry.colorHex }}
                      aria-hidden="true"
                    />
                    <span>{entry.name}</span>
                  </div>
                  <span className="font-display text-xs tabular-nums opacity-90">
                    {entry.finished ? formatRaceTime(entry.totalTime) : 'Racing'}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.restartRace();
                }}
                className="font-display min-h-[46px] flex-1 rounded-lg bg-[#d96926] px-4 py-2.5 text-sm font-bold tracking-[0.08em] text-[#fffaf5] uppercase transition-colors hover:bg-[#ea7a32]"
              >
                Race Again
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.returnToTitle();
                }}
                className="min-h-[46px] rounded-lg border border-white/14 bg-[#2a1d28] px-5 py-2.5 text-sm font-semibold text-[#f4e6d8] transition-colors hover:bg-[#352632]"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
