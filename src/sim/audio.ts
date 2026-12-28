import { CarChassisId } from '../types/sim';

class DrivingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscStrain: OscillatorNode | null = null;
  private lfoSputter: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private strainGain: GainNode | null = null;

  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private initialized = false;
  private muted = false;

  public init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.38;
    this.masterGain.connect(this.ctx.destination);

    // Engine dual-oscillator synth
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 320;
    this.engineFilter.Q.value = 2.4;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.oscPrimary = this.ctx.createOscillator();
    this.oscPrimary.type = 'sawtooth';
    this.oscPrimary.frequency.value = 55;

    this.oscHarmonic = this.ctx.createOscillator();
    this.oscHarmonic.type = 'triangle';
    this.oscHarmonic.frequency.value = 110;

    // Weird, rough detuned strain oscillator + sputter LFO for stalling/over-rev
    this.oscStrain = this.ctx.createOscillator();
    this.oscStrain.type = 'square';
    this.oscStrain.frequency.value = 32;

    this.strainGain = this.ctx.createGain();
    this.strainGain.gain.value = 0;

    this.lfoSputter = this.ctx.createOscillator();
    this.lfoSputter.type = 'sawtooth';
    this.lfoSputter.frequency.value = 11;

    this.lfoGain = this.ctx.createGain();
    this.lfoGain.gain.value = 0;

    this.lfoSputter.connect(this.lfoGain);
    this.lfoGain.connect(this.oscPrimary.frequency);
    this.lfoGain.connect(this.strainGain.gain);

    this.oscPrimary.connect(this.engineFilter);
    this.oscHarmonic.connect(this.engineFilter);
    this.oscStrain.connect(this.strainGain);
    this.strainGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.oscPrimary.start();
    this.oscHarmonic.start();
    this.oscStrain.start();
    this.lfoSputter.start();

    // Shared white noise buffer for tire squeal & rain/wind
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = noiseBuffer;

    const tireSource = this.ctx.createBufferSource();
    tireSource.buffer = noiseBuffer;
    tireSource.loop = true;

    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1150;
    this.tireFilter.Q.value = 4.5;

    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0;

    tireSource.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);
    tireSource.start();

    const rainSource = this.ctx.createBufferSource();
    rainSource.buffer = noiseBuffer;
    rainSource.loop = true;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2100;
    rainFilter.Q.value = 0.7;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;

    rainSource.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSource.start();

    this.initialized = true;
  }

  public setMuted(mute: boolean) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.38, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(params: {
    rpm: number;
    redline: number;
    throttle: number;
    engineRunning: boolean;
    chassis: CarChassisId;
    slip: number;
    speedKmh: number;
    isRaining: boolean;
    engineShake: number;
    strainReason: 'none' | 'stalling' | 'overrev';
  }) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const timbreFactor =
      params.chassis === 'muscle_v8'
        ? 0.75
        : params.chassis === 'gt_supercar'
          ? 1.25
          : params.chassis === 'rally_awd'
            ? 0.92
            : 1.0;

    if (!params.engineRunning) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.08);
      this.strainGain?.gain.setTargetAtTime(0, now, 0.06);
      this.lfoGain?.gain.setTargetAtTime(0, now, 0.06);
    } else {
      const normRpm = Math.max(0.1, params.rpm / params.redline);
      const baseFreq = (28 + (params.rpm / 60) * 1.05) * timbreFactor;
      const shake = params.engineShake;

      this.oscPrimary?.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.oscHarmonic?.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);

      // Weird, loud engine chug/misfire/over-rev sound when exceeding safe RPM/gear range
      if (shake > 0.08) {
        const isStalling = params.strainReason === 'stalling';
        this.lfoSputter?.frequency.setTargetAtTime(isStalling ? 9 + shake * 7 : 22 + shake * 12, now, 0.03);
        this.lfoGain?.gain.setTargetAtTime(isStalling ? shake * 18 : shake * 28, now, 0.03);
        this.oscStrain?.frequency.setTargetAtTime(
          isStalling ? baseFreq * 0.53 : baseFreq * 1.47,
          now,
          0.03
        );
        this.strainGain?.gain.setTargetAtTime(0.12 + shake * 0.36, now, 0.03);
        this.engineFilter?.frequency.setTargetAtTime(
          420 + normRpm * 1600 + shake * 1200,
          now,
          0.04
        );
        const loudVol = 0.14 + params.throttle * 0.14 + normRpm * 0.07 + shake * 0.28;
        this.engineGain?.gain.setTargetAtTime(Math.min(0.62, loudVol), now, 0.04);
      } else {
        this.lfoGain?.gain.setTargetAtTime(0, now, 0.05);
        this.strainGain?.gain.setTargetAtTime(0, now, 0.05);
        this.engineFilter?.frequency.setTargetAtTime(
          220 + normRpm * 1400 + params.throttle * 650,
          now,
          0.05
        );
        const vol = 0.09 + params.throttle * 0.14 + normRpm * 0.06;
        this.engineGain?.gain.setTargetAtTime(vol, now, 0.05);
      }
    }

    const squealVol =
      params.speedKmh > 12 ? Math.min(0.16, Math.max(0, (params.slip - 0.28) * 0.25)) : 0;
    this.tireGain?.gain.setTargetAtTime(squealVol, now, 0.05);

    const wind = Math.min(0.06, (params.speedKmh / 180) * 0.05);
    const rain = params.isRaining ? 0.07 : 0;
    this.rainGain?.gain.setTargetAtTime(wind + rain, now, 0.15);
  }

  public playSteeringLockBump() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playShiftClunk(clean: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = clean ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(clean ? 150 : 95, now);
    osc.frequency.exponentialRampToValueAtTime(clean ? 62 : 45, now + (clean ? 0.07 : 0.16));
    gain.gain.setValueAtTime(clean ? 0.22 : 0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (clean ? 0.08 : 0.18));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playStarter() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(75, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.35);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  public playEngineStop() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.36);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playHandbrakeClick(engaged: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const clicks = engaged ? [0, 0.045, 0.09] : [0];
    clicks.forEach((offset, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      const t = now + offset;
      osc.frequency.setValueAtTime(engaged ? 360 + idx * 95 : 220, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.032);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.04);
    });
  }

  public playImpact(
    intensity: number,
    surface: 'metal' | 'cone' | 'hard' | 'soft' = 'hard'
  ) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const clamped = Math.max(0.15, Math.min(1.0, intensity));
    const now = this.ctx.currentTime;

    // 1. Low-end body thud / chassis punch
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = surface === 'cone' ? 'triangle' : 'sine';
    const startFreq = surface === 'cone' ? 180 : surface === 'soft' ? 110 : 145;
    const endFreq = surface === 'cone' ? 75 : 34;
    thudOsc.frequency.setValueAtTime(startFreq, now);
    thudOsc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.14 + clamped * 0.12);
    thudGain.gain.setValueAtTime(0.45 * clamped, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22 + clamped * 0.14);
    thudOsc.connect(thudGain);
    thudGain.connect(this.masterGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.38);

    // 2. Crunch / scrape filtered noise burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = surface === 'metal' ? 'bandpass' : 'lowpass';
      filter.frequency.setValueAtTime(
        surface === 'metal' ? 1600 : surface === 'cone' ? 950 : 1100,
        now
      );
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.26);
      filter.Q.value = surface === 'metal' ? 2.2 : 1.1;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime((surface === 'cone' ? 0.22 : 0.42) * clamped, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + clamped * 0.18);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(now, Math.random() * 0.8, 0.38);
    }
  }

  public playBlinkerTick(on: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 920 : 680, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  public playChime(type: 'checkpoint' | 'complete' | 'warning') {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes =
      type === 'complete'
        ? [523.25, 659.25, 783.99, 1046.5]
        : type === 'checkpoint'
          ? [587.33, 880]
          : [220, 185];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type === 'warning' ? 'sawtooth' : 'sine';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playCasualtyAlert(outcome: 'minor' | 'injury' | 'fatal') {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const seq =
      outcome === 'fatal'
        ? [660, 440, 660, 392]
        : outcome === 'injury'
          ? [587.33, 440, 587.33]
          : [440, 349.23];
    seq.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = outcome === 'fatal' ? 'triangle' : 'sine';
      const t = now + idx * 0.14;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(outcome === 'fatal' ? 0.19 : 0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  public playTrafficHorn(
    volumeNorm: number,
    pitchScale = 1.0,
    pattern: 'tap' | 'double' | 'long' = 'tap'
  ) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const vol = Math.max(0.18, Math.min(1.0, volumeNorm));
    const now = this.ctx.currentTime;
    const blasts: Array<{ offset: number; dur: number }> =
      pattern === 'double'
        ? [
            { offset: 0, dur: 0.16 },
            { offset: 0.24, dur: 0.22 },
          ]
        : pattern === 'long'
          ? [{ offset: 0, dur: 0.62 }]
          : [{ offset: 0, dur: 0.26 }];

    const f1 = 395 * pitchScale;
    const f2 = 498 * pitchScale;

    blasts.forEach(({ offset, dur }) => {
      if (!this.ctx || !this.masterGain) return;
      const tStart = now + offset;
      const tEnd = tStart + dur;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(980 * pitchScale, tStart);
      filter.Q.value = 1.15;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, tStart);
      env.gain.linearRampToValueAtTime(0.32 * vol, tStart + 0.018);
      env.gain.setValueAtTime(0.28 * vol, Math.max(tStart + 0.02, tEnd - 0.04));
      env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.setValueAtTime(f1, tStart);

      const oscB = this.ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.setValueAtTime(f2, tStart);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(env);
      env.connect(this.masterGain);

      oscA.start(tStart);
      oscB.start(tStart);
      oscA.stop(tEnd + 0.02);
      oscB.stop(tEnd + 0.02);
    });
  }

  public playPlayerHorn() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.34;
    const tEnd = now + dur;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1060, now);
    filter.Q.value = 1.05;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.36, now + 0.015);
    env.gain.setValueAtTime(0.32, tEnd - 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    const oscA = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(415, now);

    const oscB = this.ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(523, now);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(tEnd + 0.02);
    oscB.stop(tEnd + 0.02);
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.initialized = false;
    }
  }
}

export const audioEngine = new DrivingAudioEngine();
