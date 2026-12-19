export type SynthModeId = 'dorian' | 'phrygian' | 'lydian' | 'hirajoshi';

export interface SynthPatch {
  id: string;
  name: string;
  rootMidi: number;
  padWave: OscillatorType;
  padCutoff: number;
  padAmp: number;
  arpWave: OscillatorType;
  arpAmp: number;
  arpOctave: number;
  arpPattern: number[];
  arpGate: number;
  bassWave: OscillatorType;
  bassAmp: number;
  bassEvery: number;
  progression: number[];
  detune: number;
  noiseAmp: number;
  noiseEvery: number;
}

export const SYNTH_PATCHES: SynthPatch[] = [
  {
    id: 'deep-eden',
    name: 'Deep Eden',
    rootMidi: 38,
    padWave: 'sawtooth',
    padCutoff: 820,
    padAmp: 0.085,
    arpWave: 'triangle',
    arpAmp: 0.11,
    arpOctave: 2,
    arpPattern: [0, 2, 4, 2, 5, 4, 2, 1, 0, 4, 2, 6, 4, 2, 5, 3],
    arpGate: 2.6,
    bassWave: 'sine',
    bassAmp: 0.15,
    bassEvery: 4,
    progression: [0, 0, 5, 3],
    detune: 8,
    noiseAmp: 0.012,
    noiseEvery: 8,
  },
  {
    id: 'glass-canopy',
    name: 'Glass Canopy',
    rootMidi: 43,
    padWave: 'triangle',
    padCutoff: 1500,
    padAmp: 0.1,
    arpWave: 'sine',
    arpAmp: 0.09,
    arpOctave: 3,
    arpPattern: [0, 4, 2, 5, 3, 6, 4, 1, 2, 5, 1, 4, 6, 3, 5, 2],
    arpGate: 2.0,
    bassWave: 'sine',
    bassAmp: 0.11,
    bassEvery: 8,
    progression: [0, 4, 3, 5],
    detune: 11,
    noiseAmp: 0.006,
    noiseEvery: 16,
  },
  {
    id: 'iron-pulse',
    name: 'Iron Pulse',
    rootMidi: 36,
    padWave: 'sawtooth',
    padCutoff: 620,
    padAmp: 0.075,
    arpWave: 'square',
    arpAmp: 0.055,
    arpOctave: 2,
    arpPattern: [0, 0, 2, 4, 0, 5, 3, 2, 0, 4, 0, 6, 5, 2, 4, 1],
    arpGate: 1.8,
    bassWave: 'triangle',
    bassAmp: 0.2,
    bassEvery: 2,
    progression: [0, 0, 1, 4],
    detune: 5,
    noiseAmp: 0.02,
    noiseEvery: 2,
  },
];

export const SYNTH_MODES: Record<SynthModeId, { name: string; steps: number[] }> = {
  dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  hirajoshi: { name: 'Hirajoshi', steps: [0, 2, 3, 7, 8] },
};

const LOOKAHEAD_S = 0.14;
const TICK_MS = 28;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Planet Synth: a compact generative Web Audio score. No samples, no network
 * — a detuned poly-pad, plucked arpeggio, sub bass and airy noise are scheduled
 * from a seeded walk over the chosen mode. Its analyser drives both the live
 * oscilloscope and the WebGPU planet's pulse.
 */
export class SynthEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private padBus: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private arpBus: GainNode | null = null;
  private bassBus: GainNode | null = null;
  private fxSend: GainNode | null = null;
  private delay: DelayNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private activeSources = new Set<AudioScheduledSourceNode>();
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private playing = false;
  private rngState = 0xdecafbad;

  private bpm = 72;
  private volume = 0.55;
  private modeId: SynthModeId = 'dorian';
  private patchIndex = 0;
  private level = 0;
  private waveData: Float32Array<ArrayBuffer> = new Float32Array(2048);

  onPlayingChange: ((playing: boolean) => void) | null = null;

  get isPlaying(): boolean {
    return this.playing;
  }

  getPatch(): SynthPatch {
    return SYNTH_PATCHES[this.patchIndex];
  }

  getModeId(): SynthModeId {
    return this.modeId;
  }

  getCurrentChordName(): string {
    const patch = this.getPatch();
    return `${patch.name} · ${SYNTH_MODES[this.modeId].name}`;
  }

  setBpm(bpm: number): void {
    this.bpm = Math.min(140, Math.max(40, Math.round(bpm)));
  }

  setVolume(v01: number): void {
    this.volume = Math.min(1, Math.max(0, v01));
    if (this.ctx && this.master) {
      const base = this.targetGain();
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.playing ? base : 0, this.ctx.currentTime, 0.06);
    }
  }

  setMode(mode: SynthModeId): void {
    if (mode in SYNTH_MODES) this.modeId = mode;
  }

  setPatch(index: number): void {
    if (index >= 0 && index < SYNTH_PATCHES.length) this.patchIndex = index;
    const p = this.getPatch();
    const ctx = this.ctx;
    if (ctx && this.playing) {
      this.padFilter?.frequency.setTargetAtTime(p.padCutoff, ctx.currentTime, 0.4);
    }
  }

  async start(): Promise<void> {
    if (this.playing) return;
    if (!this.ctx) this.createGraph();
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') await ctx.resume();
    this.playing = true;
    this.step = 0;
    this.nextStepTime = ctx.currentTime + 0.12;
    this.level = 0;
    if (this.master) {
      this.master.gain.cancelScheduledValues(ctx.currentTime);
      this.master.gain.setValueAtTime(0.0001, ctx.currentTime);
      this.master.gain.exponentialRampToValueAtTime(Math.max(0.0002, this.targetGain()), ctx.currentTime + 0.55);
    }
    // First bar starts with full pad voicing, then the arpeggiator joins.
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
    this.onPlayingChange?.(true);
  }

  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    const ctx = this.ctx;
    if (ctx) {
      this.master?.gain.cancelScheduledValues(ctx.currentTime);
      this.master?.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    }
    this.activeSources.clear();
    this.onPlayingChange?.(false);
  }

  async toggle(): Promise<boolean> {
    if (this.playing) {
      this.stop();
      return false;
    }
    await this.start();
    return true;
  }

  private targetGain(): number {
    return Math.pow(this.volume, 1.3) * 0.7;
  }

  private createGraph(): void {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio API is not available in this browser.');
    const ctx = new Ctor();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    this.master = master;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 22;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.3;
    this.compressor = compressor;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.82;
    compressor.connect(analyser);
    this.analyser = analyser;
    this.waveData = new Float32Array(analyser.fftSize);

    const padBus = ctx.createGain();
    padBus.gain.value = 1;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = this.getPatch().padCutoff;
    padFilter.Q.value = 0.7;
    padBus.connect(padFilter);
    padFilter.connect(master);
    this.padBus = padBus;
    this.padFilter = padFilter;

    const arpBus = ctx.createGain();
    arpBus.gain.value = 1;
    arpBus.connect(master);
    this.arpBus = arpBus;

    const bassBus = ctx.createGain();
    bassBus.gain.value = 1;
    bassBus.connect(master);
    this.bassBus = bassBus;

    // Tape-flavoured feedback delay for air and space.
    const fxSend = ctx.createGain();
    fxSend.gain.value = 0.55;
    const delay = ctx.createDelay(1.2);
    delay.delayTime.value = 0.43;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2350;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;
    fxSend.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(master);
    arpBus.connect(fxSend);
    padBus.connect(fxSend);
    this.fxSend = fxSend;
    this.delay = delay;

    // 2 seconds of white noise for airy shaker tails.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let noiseSeed = 0x1234567;
    for (let i = 0; i < data.length; i++) {
      noiseSeed ^= noiseSeed << 13;
      noiseSeed ^= noiseSeed >>> 17;
      noiseSeed ^= noiseSeed << 5;
      data[i] = ((noiseSeed >>> 0) / 4294967296) * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private rng(): number {
    this.rngState ^= this.rngState << 13;
    this.rngState ^= this.rngState >>> 17;
    this.rngState ^= this.rngState << 5;
    return (this.rngState >>> 0) / 4294967296;
  }

  private track(source: AudioScheduledSourceNode, endTime: number): void {
    this.activeSources.add(source);
    source.addEventListener('ended', () => this.activeSources.delete(source), { once: true });
    source.stop(endTime);
  }

  private scaleMidi(degree: number, octave: number): number {
    const patch = this.getPatch();
    const scale = SYNTH_MODES[this.modeId].steps;
    const oct = Math.floor(degree / scale.length);
    const idx = ((degree % scale.length) + scale.length) % scale.length;
    return patch.rootMidi + scale[idx] + 12 * (oct + octave);
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const stepDur = 60 / this.bpm / 4;
    let guard = 0;
    while (this.nextStepTime < ctx.currentTime + LOOKAHEAD_S && guard < 8) {
      this.scheduleStep(this.step, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.step++;
      guard++;
    }
    if (guard > 0) this.updateLevel(0.03);
  }

  private scheduleStep(step: number, time: number, stepDur: number): void {
    const ctx = this.ctx!;
    const patch = this.getPatch();
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const rootDeg = patch.progression[bar % patch.progression.length];

    if (s === 0) {
      this.schedulePad(rootDeg, time, stepDur * 16, patch);
      if (bar % 4 === 0) this.schedulePad(rootDeg + 7, time + stepDur * 0.5, stepDur * 8, patch, 0.35);
    }

    if (s % patch.bassEvery === 0) {
      const deg = rootDeg + (s % 8 === 0 ? 0 : 4);
      this.scheduleBass(deg, time, stepDur * patch.bassEvery * 0.92, patch);
    }

    const arpOn = patch.id === 'glass-canopy' ? s % 2 === 0 || s % 5 === 0 : patch.id === 'iron-pulse' ? s % 2 === 0 || (s % 4 === 3 && this.rng() > 0.4) : s % 2 === 0 || (s % 4 === 1 && this.rng() > 0.58);
    if (arpOn) {
      const pat = patch.arpPattern;
      let degree = rootDeg + pat[(s + bar * 5) % pat.length];
      if (this.rng() > 0.78) degree += 1;
      this.scheduleArp(degree, time, stepDur * patch.arpGate, patch, 0.85 + this.rng() * 0.3);
    }

    if (s % patch.noiseEvery === 0) {
      this.scheduleNoise(time, patch.noiseAmp * (s % 4 === 0 ? 1.15 : 0.6), patch.id === 'iron-pulse' ? 0.08 : 0.3);
    }
  }

  private schedulePad(rootDeg: number, time: number, duration: number, patch: SynthPatch, ampScale = 1): void {
    const ctx = this.ctx!;
    if (!this.padBus || !this.padFilter) return;
    this.padFilter.frequency.setTargetAtTime(patch.padCutoff, time, 0.25);
    // One low open fifth, three mid voices, and one high shimmer colour.
    const voices: Array<{ offset: number; oct: number; gain: number }> = [
      { offset: 0, oct: 0, gain: 1.0 },
      { offset: 2, oct: 0, gain: 0.66 },
      { offset: 4, oct: 0, gain: 0.55 },
      { offset: 7, oct: 1, gain: 0.3 },
      { offset: 13, oct: 1, gain: 0.22 },
    ];
    for (const v of voices) {
      const freq = midiToHz(this.scaleMidi(rootDeg + v.offset, v.oct));
      const g = ctx.createGain();
      const peak = patch.padAmp * v.gain * ampScale;
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(peak, time + Math.min(1.4, duration * 0.35));
      g.gain.setTargetAtTime(peak * 0.72, time + duration * 0.35, duration * 0.25);
      g.gain.setTargetAtTime(0.0001, time + duration * 0.88, 0.65);
      g.connect(this.padBus);
      const oscA = ctx.createOscillator();
      oscA.type = patch.padWave;
      oscA.frequency.value = freq;
      oscA.detune.value = -patch.detune;
      oscA.connect(g);
      oscA.start(time);
      this.track(oscA, time + duration + 3.1);
      if (patch.padWave !== 'triangle' || v.offset <= 4) {
        const oscB = ctx.createOscillator();
        oscB.type = patch.padWave === 'sawtooth' ? 'triangle' : patch.padWave;
        oscB.frequency.value = freq;
        oscB.detune.value = patch.detune * 1.1;
        const gb = ctx.createGain();
        gb.gain.value = 0.45;
        oscB.connect(gb);
        gb.connect(g);
        oscB.start(time);
        this.track(oscB, time + duration + 3.1);
      }
    }
  }

  private scheduleArp(degree: number, time: number, duration: number, patch: SynthPatch, velocity: number): void {
    const ctx = this.ctx!;
    if (!this.arpBus) return;
    const midi = this.scaleMidi(degree, patch.arpOctave) + 12;
    const freq = midiToHz(midi);
    const g = ctx.createGain();
    const peak = patch.arpAmp * velocity;
    const dur = Math.max(0.16, duration);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.012);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.35), time + dur * 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    g.connect(this.arpBus);

    const osc = ctx.createOscillator();
    osc.type = patch.arpWave;
    osc.frequency.value = freq;
    osc.connect(g);
    osc.start(time);
    this.track(osc, time + dur + 0.04);

    if (patch.id === 'glass-canopy') {
      const overtone = ctx.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.value = freq * 2.003;
      const og = ctx.createGain();
      og.gain.value = 0.24;
      overtone.connect(og);
      og.connect(g);
      overtone.start(time);
      this.track(overtone, time + dur + 0.04);
    }
  }

  private scheduleBass(degree: number, time: number, duration: number, patch: SynthPatch): void {
    const ctx = this.ctx!;
    if (!this.bassBus) return;
    const freq = midiToHz(this.scaleMidi(degree, 0));
    const g = ctx.createGain();
    const dur = Math.max(0.25, duration);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(patch.bassAmp, time + 0.035);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, patch.bassAmp * 0.55), time + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    g.connect(this.bassBus);

    const osc = ctx.createOscillator();
    osc.type = patch.bassWave;
    osc.frequency.value = freq;
    osc.connect(g);
    osc.start(time);
    this.track(osc, time + dur + 0.05);
  }

  private scheduleNoise(time: number, amp: number, decay: number): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer || !this.master || amp <= 0) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 6800 + this.rng() * 1800;
    filter.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(time, this.rng());
    this.track(src, time + decay + 0.02);
  }

  updateLevel(_dt: number): number {
    const analyser = this.analyser;
    if (!analyser) {
      this.level = 0;
      return 0;
    }
    analyser.getFloatTimeDomainData(this.waveData);
    let sum = 0;
    const data = this.waveData;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    const target = this.playing || this.level > 0.001 ? Math.min(1, rms * 5.2) : 0;
    this.level += (target - this.level) * Math.min(1, _dt * 9.0 + 0.02);
    if (!this.playing && this.level < 0.001) this.level = 0;
    return this.level;
  }

  getLevel(): number {
    return this.level;
  }

  /** Live view into the analyser's time-domain buffer. */
  getWaveform(): Float32Array {
    return this.waveData;
  }
}
