/**
 * Realistic procedural Web Audio API GT engine synthesizer.
 * Models a naturally aspirated flat-6 / V8 sports car using:
 * - Multi-harmonic firing-order oscillator bank (0.5x rumble, detuned 1x fundamental, 2x howl, 3x high-RPM zing)
 * - Soft-clipping WaveShaper exhaust saturation
 * - Dual-band resonant tailpipe & dynamic throttle-mapped lowpass filters
 * - Idle cam-lope flutter LFO
 * - Filtered intake/exhaust airflow roar
 * - Automatic gear-shift ignition cut, downshift blip, and throttle-lift exhaust crackle pops
 * - Subtle race-transmission whine, dual-band tire scrub screech, and mountain wind rush
 */
export class RaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Engine oscillator bank
  private oscSub: OscillatorNode | null = null; // 0.5x chesty rumble
  private oscBaseA: OscillatorNode | null = null; // 1.0x fundamental
  private oscBaseB: OscillatorNode | null = null; // 1.0x slightly detuned for organic richness
  private oscHarm2: OscillatorNode | null = null; // 2.0x GT howl
  private oscHarm3: OscillatorNode | null = null; // 3.0x top-end metallic scream
  private oscWhine: OscillatorNode | null = null; // subtle gearbox/turbo whine

  // Engine shaping & mixing nodes
  private oscHarm3Gain: GainNode | null = null;
  private oscWhineGain: GainNode | null = null;
  private enginePreFilter: BiquadFilterNode | null = null;
  private engineBodyResonance: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private exhaustAirGain: GainNode | null = null;
  private exhaustAirFilter: BiquadFilterNode | null = null;
  private idleLfoGain: GainNode | null = null;

  // Noise channels
  private noiseBuf: AudioBuffer | null = null;
  private screechGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;

  // Runtime state tracking for shifts & pops
  private muted = false;
  private initialized = false;
  private prevGear = 1;
  private prevThrottle = 0;
  private shiftCutTimer = 0;
  private downshiftBlipTimer = 0;
  private popCooldown = 0;
  private lastTickTime = 0;

  private createSaturationCurve(amount = 3.2): Float32Array<ArrayBuffer> {
    const samples = 512;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Asymmetric warm tube/exhaust soft saturation for authentic even + odd harmonics
      curve[i] = Math.tanh(x * amount + 0.08 * x * x);
    }
    return curve;
  }

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.lastTickTime = performance.now();

      // Master bus with gentle compressor to prevent clipping at redline + impacts
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      compressor.connect(master);
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic mixer -> Warm saturation -> Dynamic Lowpass -> Tailpipe Body Resonance -> Out
      const engMixer = ctx.createGain();
      engMixer.gain.value = 0.65;

      const shaper = ctx.createWaveShaper();
      shaper.curve = this.createSaturationCurve(2.8);
      shaper.oversample = '2x';

      const preFilter = ctx.createBiquadFilter();
      preFilter.type = 'lowpass';
      preFilter.frequency.value = 340;
      preFilter.Q.value = 1.6;

      // Peaking EQ around 240Hz gives real tubular exhaust warmth
      const bodyRes = ctx.createBiquadFilter();
      bodyRes.type = 'peaking';
      bodyRes.frequency.value = 240;
      bodyRes.Q.value = 1.8;
      bodyRes.gain.value = 6.5;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      engMixer.connect(shaper);
      shaper.connect(preFilter);
      preFilter.connect(bodyRes);
      bodyRes.connect(engGain);
      engGain.connect(compressor);

      // Firing-order oscillator bank (weighted for rich sports car growl, not buzzy synth)
      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      const gSub = ctx.createGain();
      gSub.gain.value = 0.55;
      oscSub.connect(gSub).connect(engMixer);

      const oscBaseA = ctx.createOscillator();
      oscBaseA.type = 'sawtooth';
      const gBaseA = ctx.createGain();
      gBaseA.gain.value = 0.28;
      oscBaseA.connect(gBaseA).connect(engMixer);

      const oscBaseB = ctx.createOscillator();
      oscBaseB.type = 'sawtooth';
      const gBaseB = ctx.createGain();
      gBaseB.gain.value = 0.24;
      oscBaseB.connect(gBaseB).connect(engMixer);

      const oscHarm2 = ctx.createOscillator();
      oscHarm2.type = 'triangle';
      const gHarm2 = ctx.createGain();
      gHarm2.gain.value = 0.22;
      oscHarm2.connect(gHarm2).connect(engMixer);

      const oscHarm3 = ctx.createOscillator();
      oscHarm3.type = 'sawtooth';
      const gHarm3 = ctx.createGain();
      gHarm3.gain.value = 0.0;
      oscHarm3.connect(gHarm3).connect(engMixer);

      // Subtle GT transmission / turbo spool whine
      const oscWhine = ctx.createOscillator();
      oscWhine.type = 'sine';
      const gWhine = ctx.createGain();
      gWhine.gain.value = 0.0;
      oscWhine.connect(gWhine).connect(engGain);

      // Subtle idle cam-lope flutter LFO (makes idle breathe authentically)
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 8.5;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 2.6;
      lfo.connect(lfoGain);
      lfoGain.connect(oscBaseA.frequency);
      lfoGain.connect(oscSub.frequency);

      oscSub.start();
      oscBaseA.start();
      oscBaseB.start();
      oscHarm2.start();
      oscHarm3.start();
      oscWhine.start();
      lfo.start();

      this.oscSub = oscSub;
      this.oscBaseA = oscBaseA;
      this.oscBaseB = oscBaseB;
      this.oscHarm2 = oscHarm2;
      this.oscHarm3 = oscHarm3;
      this.oscHarm3Gain = gHarm3;
      this.oscWhine = oscWhine;
      this.oscWhineGain = gWhine;
      this.enginePreFilter = preFilter;
      this.engineBodyResonance = bodyRes;
      this.engineGain = engGain;
      this.idleLfoGain = lfoGain;

      // Shared white noise buffer for exhaust airflow, dual-band tire screech, wind, and nitro
      const bufSize = ctx.sampleRate * 2.5;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = noiseBuf;

      // 1. Exhaust & intake mechanical air roar (tracks throttle + RPM)
      const airSrc = ctx.createBufferSource();
      airSrc.buffer = noiseBuf;
      airSrc.loop = true;
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = 'bandpass';
      airFilter.frequency.value = 420;
      airFilter.Q.value = 0.8;
      const airGain = ctx.createGain();
      airGain.gain.value = 0;
      airSrc.connect(airFilter).connect(airGain).connect(compressor);
      airSrc.start();
      this.exhaustAirFilter = airFilter;
      this.exhaustAirGain = airGain;

      // 2. Realistic dual-band tire scrub screech (avoids single-sine whistle feel)
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      const sFilter1 = ctx.createBiquadFilter();
      sFilter1.type = 'bandpass';
      sFilter1.frequency.value = 1180;
      sFilter1.Q.value = 3.2;
      const sFilter2 = ctx.createBiquadFilter();
      sFilter2.type = 'bandpass';
      sFilter2.frequency.value = 2150;
      sFilter2.Q.value = 3.8;
      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      screechSrc.connect(sFilter1).connect(screechGain);
      screechSrc.connect(sFilter2).connect(screechGain);
      screechGain.connect(compressor);
      screechSrc.start();
      this.screechGain = screechGain;

      // 3. Mountain wind rush (velocity-dependent bandpass)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter).connect(windGain).connect(compressor);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // 4. Nitro jet boost rush
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 720;
      nitroFilter.Q.value = 1.4;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter).connect(nitroGain).connect(compressor);
      nitroSrc.start();
      this.nitroGain = nitroGain;

      this.initialized = true;
    } catch {
      // Audio unavailable (headless / restricted autoplay)
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private playExhaustPop(intensity = 0.6): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 170 + Math.random() * 190;
    filter.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.28, intensity * 0.22), now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08 + Math.random() * 0.04);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(now, Math.random() * 1.5, 0.14);
  }

  updateContinuous(
    active: boolean,
    rpm: number,
    throttle: number,
    speedMs: number,
    slipRatio: number,
    nitroActive: boolean,
    gear = 1,
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineGain ||
      !this.oscSub ||
      !this.oscBaseA ||
      !this.oscBaseB ||
      !this.oscHarm2 ||
      !this.oscHarm3 ||
      !this.oscHarm3Gain ||
      !this.oscWhine ||
      !this.oscWhineGain ||
      !this.enginePreFilter ||
      !this.engineBodyResonance ||
      !this.exhaustAirGain ||
      !this.exhaustAirFilter ||
      !this.idleLfoGain
    ) {
      return;
    }

    const nowMs = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastTickTime) / 1000));
    this.lastTickTime = nowMs;
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.09);
      this.exhaustAirGain.gain.setTargetAtTime(0, now, 0.09);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
      this.windGain?.gain.setTargetAtTime(0, now, 0.09);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    // Detect gear shifts for realistic upshift ignition cut + pop and downshift blip
    if (gear !== this.prevGear && speedMs > 4) {
      if (gear > this.prevGear) {
        this.shiftCutTimer = 0.065;
        if (throttle > 0.45) this.playExhaustPop(0.85);
      } else if (gear < this.prevGear && gear >= 1) {
        this.downshiftBlipTimer = 0.11;
        this.playExhaustPop(0.5);
      }
      this.prevGear = gear;
    }

    // Overrun exhaust crackle pops when lifting throttle at higher RPM
    if (this.prevThrottle > 0.6 && throttle < 0.15 && rpm > 4200 && this.popCooldown <= 0) {
      this.playExhaustPop(0.55 + Math.random() * 0.35);
      this.popCooldown = 0.18 + Math.random() * 0.22;
    }
    this.prevThrottle = throttle;
    this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
    this.downshiftBlipTimer = Math.max(0, this.downshiftBlipTimer - dt);
    this.popCooldown = Math.max(0, this.popCooldown - dt);

    const blipRpm = this.downshiftBlipTimer > 0 ? 1150 : 0;
    const effRpm = Math.min(9000, rpm + blipRpm);
    const rpmNorm = Math.max(0, Math.min(1, (effRpm - 1000) / 7600));

    // Realistic firing-order frequency mapping (V8/Flat-6 at 8500 RPM ~ 280Hz fundamental, 140Hz rumble)
    const fundamental = 36 + rpmNorm * 238 + (nitroActive ? 18 : 0);

    this.oscSub.frequency.setTargetAtTime(fundamental * 0.5, now, 0.025);
    this.oscBaseA.frequency.setTargetAtTime(fundamental, now, 0.025);
    this.oscBaseB.frequency.setTargetAtTime(fundamental * 1.008 + 1.2, now, 0.025);
    this.oscHarm2.frequency.setTargetAtTime(fundamental * 2.0, now, 0.025);
    this.oscHarm3.frequency.setTargetAtTime(fundamental * 3.01, now, 0.025);

    // Cam-lope idle flutter fades cleanly once moving
    this.idleLfoGain.gain.setTargetAtTime(Math.max(0.2, (1 - rpmNorm * 3.2) * 3.4), now, 0.08);

    // High-RPM raspiness swells naturally above 4500 RPM under load
    const raspAmt = Math.max(0, (rpmNorm - 0.42) / 0.58) * (0.14 + throttle * 0.14);
    this.oscHarm3Gain.gain.setTargetAtTime(raspAmt, now, 0.04);

    // Subtle race-car straight-cut gear whine scales smoothly with speed & RPM
    const whineFreq = 420 + Math.abs(speedMs) * 26 + rpmNorm * 340;
    this.oscWhine.frequency.setTargetAtTime(whineFreq, now, 0.04);
    this.oscWhineGain.gain.setTargetAtTime(
      Math.min(0.055, (Math.abs(speedMs) / 70) * 0.04 + (nitroActive ? 0.025 : 0)),
      now,
      0.06,
    );

    // Dynamic throttle-load filter (deep mellow rumble on coast, open roaring bark on WOT)
    const cutFreq = 260 + rpmNorm * 1450 + throttle * 920 + (nitroActive ? 450 : 0);
    this.enginePreFilter.frequency.setTargetAtTime(cutFreq, now, 0.035);
    this.engineBodyResonance.frequency.setTargetAtTime(190 + rpmNorm * 240, now, 0.05);

    const cutMult = this.shiftCutTimer > 0 ? 0.22 : 1.0;
    const engLevel = (0.14 + throttle * 0.18 + rpmNorm * 0.11 + (nitroActive ? 0.06 : 0)) * cutMult;
    this.engineGain.gain.setTargetAtTime(engLevel, now, this.shiftCutTimer > 0 ? 0.012 : 0.035);

    // Mechanical exhaust/intake airflow noise gives organic texture
    this.exhaustAirFilter.frequency.setTargetAtTime(340 + rpmNorm * 1150 + throttle * 520, now, 0.05);
    this.exhaustAirGain.gain.setTargetAtTime(
      (0.035 + throttle * 0.08 + rpmNorm * 0.055) * cutMult,
      now,
      0.04,
    );

    // Realistic rubber tire screech
    const screech = Math.max(0, Math.min(1, (slipRatio - 0.18) * 1.45));
    this.screechGain?.gain.setTargetAtTime(screech * 0.16, now, 0.04);

    // Speed-scaled alpine wind rush
    const windNorm = Math.max(0, Math.min(1, Math.abs(speedMs) / 72));
    this.windFilter?.frequency.setTargetAtTime(240 + windNorm * 950, now, 0.08);
    this.windGain?.gain.setTargetAtTime(windNorm * 0.13, now, 0.08);

    // Nitro turbine flame rush
    this.nitroGain?.gain.setTargetAtTime(nitroActive ? 0.22 : 0, now, 0.05);
  }

  playImpact(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118 + Math.random() * 22, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(Math.min(0.42, 0.12 + strength * 0.28), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
    this.playExhaustPop(strength * 0.7);
  }

  playBeep(high = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(high ? 880 : 440, now);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (high ? 0.34 : 0.18));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (high ? 0.38 : 0.2));
  }

  playFinishFanfare(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = this.ctx.currentTime;
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.initialized = false;
  }
}
