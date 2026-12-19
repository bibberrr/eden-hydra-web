/**
 * NativeModularSynth — EDEN // HYDRA v8 · native Web Audio modular groovebox.
 * Fully native: no embedded frames, no external runtime, no libraries, no dynamic code.
 * Six layers (SUB, BASS, ARP, PAD, BELL, AIR) play 16-step rows through per-layer low-pass filters,
 * a convolution reverb, a feedback delay and a soft-clip master (compressor →
 * AnalyserNode → destination). Scheduler = 25 ms tick with a 120 ms look-ahead.
 *
 * Main-loop integration:
 *   synth.onPlayingChange = (on) => ...;  await synth.start(); // user gesture
 *   const { level, kick, bass, mid, high } = synth.getBands();
 *   synth.getWaveform(); // live 2048-sample analyser buffer for the scope
 * Macros 0..7: cutoff, reverb, delay, attack, shimmer, drive, space, tone.
 * All setters clamp, are safe before start() and apply live while playing.
 */
export type ModularLayerId = 'sub' | 'bass' | 'arp' | 'pad' | 'bell' | 'air';
export type ModularModeId = 'dorian' | 'phrygian' | 'lydian' | 'hirajoshi';
export type ModularWave = 'sine' | 'triangle' | 'sawtooth' | 'square';
export const MODULAR_LAYER_IDS: readonly ModularLayerId[] = ['sub', 'bass', 'arp', 'pad', 'bell', 'air'];
export const MODULAR_MODES: Record<ModularModeId, { name: string; steps: readonly number[] }> = {
  dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  hirajoshi: { name: 'Hirajoshi', steps: [0, 2, 3, 7, 8] },
};
export const MODULAR_WAVES: readonly ModularWave[] = ['sine', 'triangle', 'sawtooth', 'square'];
export const MODULAR_MACROS = ['cutoff', 'reverb', 'delay', 'attack', 'shimmer', 'drive', 'space', 'tone'] as const;
export type ModularMacro = (typeof MODULAR_MACROS)[number];
export const MODULAR_MACRO_COUNT = MODULAR_MACROS.length;
export const MODULAR_SNAPSHOT_COUNT = 8;
export interface LayerParams {
  wave: ModularWave; // oscillator shape (for AIR the pitched breath tone)
  octave: number; // whole-octave transpose, clamped to -2..3
  decay: number; // decay / note length in seconds, clamped to 0.03..6
  cutoff: number; // layer low-pass cutoff in Hz (before the cutoff macro)
}
export interface ModularLayerInfo { id: ModularLayerId; name: string; defaultGain: number; defaultParams: LayerParams }
export interface ModularBands { bass: number; mid: number; high: number; kick: number; level: number }
export interface ModularSnapshot {
  version: 1;
  pattern: boolean[][]; // [layerIndex][step] in MODULAR_LAYER_IDS order
  bpm: number;
  mode: ModularModeId;
  gains: Record<ModularLayerId, number>;
  mutes: Record<ModularLayerId, boolean>;
  params: Record<ModularLayerId, LayerParams>;
  solo: ModularLayerId | null;
  macros: number[];
  volume: number;
}
interface LayerDef {
  name: string; root: number; q: number; reverb: number; delay: number; pan: number; gain: number; params: LayerParams;
  degrees: readonly number[]; // scale degree for every step 0..15
  active: readonly number[]; // steps enabled in the default pattern
}
const STEPS = 16;
const LOOKAHEAD_S = 0.12;
const TICK_MS = 25;
const DEFAULT_MACROS: readonly number[] = [0.55, 0.32, 0.28, 0.18, 0.25, 0.12, 0.45, 0.5];
const PAD_CHORD = [0, 2, 4, 6] as const;
const PAD_SPREAD = [-0.4, 0.28, -0.16, 0.42] as const;
const LAYER_DEFS: readonly LayerDef[] = [
  { name: 'SUB', root: 38, q: 0.7, reverb: 0.02, delay: 0, pan: 0, gain: 0.74,
    params: { wave: 'sine', octave: 0, decay: 0.62, cutoff: 420 },
    degrees: [0, 0, 0, 0, 0, 0, 0, 0, 4, 4, 4, 4, 3, 3, 3, 3], active: [0, 6, 8, 14] },
  { name: 'BASS', root: 38, q: 1.9, reverb: 0.04, delay: 0, pan: 0, gain: 0.62,
    params: { wave: 'sawtooth', octave: 0, decay: 0.16, cutoff: 760 },
    degrees: [0, 0, 0, 0, 2, 2, 0, 0, 4, 4, 2, 2, 3, 3, 2, 2], active: [0, 2, 4, 6, 8, 10, 12, 14] },
  { name: 'ARP', root: 62, q: 1.0, reverb: 0.26, delay: 0.46, pan: 0.24, gain: 0.55,
    params: { wave: 'triangle', octave: 0, decay: 0.13, cutoff: 3200 },
    degrees: [0, 1, 2, 4, 7, 4, 2, 1, 0, 2, 4, 6, 8, 6, 4, 2], active: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14] },
  { name: 'PAD', root: 50, q: 0.8, reverb: 0.5, delay: 0.12, pan: 0, gain: 0.5,
    params: { wave: 'sawtooth', octave: 0, decay: 1.6, cutoff: 1100 },
    degrees: [0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 3, 3, 3, 3], active: [0, 8] },
  { name: 'BELL', root: 74, q: 0.7, reverb: 0.58, delay: 0.5, pan: -0.42, gain: 0.42,
    params: { wave: 'sine', octave: 0, decay: 0.95, cutoff: 5200 },
    degrees: [7, 4, 2, 6, 7, 4, 2, 1, 7, 4, 2, 6, 8, 4, 3, 1], active: [2, 7, 10, 13] },
  { name: 'AIR', root: 74, q: 1.3, reverb: 0.62, delay: 0.34, pan: 0.42, gain: 0.36,
    params: { wave: 'sine', octave: 0, decay: 0.6, cutoff: 7000 },
    degrees: [0, 0, 0, 3, 7, 5, 4, 2, 0, 0, 0, 3, 7, 5, 5, 2], active: [0, 4, 8, 12, 14] },
];
export const MODULAR_LAYERS: readonly ModularLayerInfo[] = MODULAR_LAYER_IDS.map((id, i) => ({
  id, name: LAYER_DEFS[i].name, defaultGain: LAYER_DEFS[i].gain, defaultParams: { ...LAYER_DEFS[i].params },
}));
export const DEFAULT_MODULAR_PATTERN: readonly (readonly boolean[])[] = LAYER_DEFS.map((def) =>
  Array.from({ length: STEPS }, (_, step) => def.active.includes(step)),
);
interface LayerState { params: LayerParams; gain: number; muted: boolean }
interface LayerNodes { filter: BiquadFilterNode; gain: GainNode }
interface Graph {
  ctx: AudioContext; masterGain: GainNode; drive: GainNode; driveOut: GainNode; tone: BiquadFilterNode;
  reverbReturn: GainNode; delayIn: GainNode; delayFeedback: GainNode; analyser: AnalyserNode;
  layers: LayerNodes[]; noiseBuffer: AudioBuffer;
}
function clamp(value: number, min: number, max: number): number { return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min)); }
function clamp01(value: number): number { return clamp(value, 0, 1); }
function layerIndex(layer: ModularLayerId): number { return MODULAR_LAYER_IDS.indexOf(layer); }
function isMode(mode: string): mode is ModularModeId { return Object.prototype.hasOwnProperty.call(MODULAR_MODES, mode); }
export class NativeModularSynth {
  onPlayingChange?: (playing: boolean) => void;
  private graph: Graph | null = null;
  private readonly layers: LayerState[];
  private pattern: boolean[][];
  private bpm = 96;
  private mode: ModularModeId = 'dorian';
  private volume = 0.62;
  private solo: ModularLayerId | null = null;
  private macros: number[] = [...DEFAULT_MACROS];
  private snapshots: Array<ModularSnapshot | null> = new Array<ModularSnapshot | null>(MODULAR_SNAPSHOT_COUNT).fill(null);
  private activeSources = new Map<AudioScheduledSourceNode, number>();
  private timer: number | null = null;
  private step = 0;
  private currentStep = -1;
  private nextStepTime = 0;
  private playing = false;
  private runToken = 0;
  private startPromise: Promise<void> | null = null;
  private waveData: Float32Array<ArrayBuffer> = new Float32Array(2048);
  private freqData: Float32Array<ArrayBuffer> = new Float32Array(1024);
  constructor() {
    this.layers = LAYER_DEFS.map((def) => ({ params: { ...def.params }, gain: def.gain, muted: false }));
    this.pattern = DEFAULT_MODULAR_PATTERN.map((row) => row.slice());
  }
  get isPlaying(): boolean { return this.playing; }
  /** Scheduler cursor 0..15 (leads the audible step by the look-ahead), or -1 when idle. */
  getCurrentStep(): number { return this.currentStep; }
  getBpm(): number { return this.bpm; }
  setBpm(bpm: number): void { if (Number.isFinite(bpm)) this.bpm = Math.round(clamp(bpm, 40, 200)); }
  getMode(): ModularModeId { return this.mode; }
  setMode(mode: ModularModeId): void { if (isMode(mode)) this.mode = mode; }
  getVolume(): number { return this.volume; }
  setVolume(value01: number): void { this.volume = clamp01(value01); this.rampMaster(); }
  getGain(layer: ModularLayerId): number { const i = layerIndex(layer); return i < 0 ? 0 : this.layers[i].gain; }
  setGain(layer: ModularLayerId, value01: number): void {
    const i = layerIndex(layer);
    if (i >= 0) { this.layers[i].gain = clamp01(value01); this.rampLayer(i); }
  }
  isMuted(layer: ModularLayerId): boolean { const i = layerIndex(layer); return i < 0 ? false : this.layers[i].muted; }
  setMuted(layer: ModularLayerId, muted: boolean): void {
    const i = layerIndex(layer);
    if (i >= 0) { this.layers[i].muted = Boolean(muted); this.rampLayer(i); }
  }
  getSolo(): ModularLayerId | null { return this.solo; }
  /** Pass null to clear solo. A muted layer stays silent even when soloed. */
  setSolo(layer: ModularLayerId | null): void {
    if (layer !== null && layerIndex(layer) < 0) return;
    this.solo = layer;
    for (let i = 0; i < MODULAR_LAYER_IDS.length; i++) this.rampLayer(i);
  }
  getLayerParams(layer: ModularLayerId): LayerParams | null {
    const i = layerIndex(layer); return i < 0 ? null : { ...this.layers[i].params };
  }
  setLayerParams(layer: ModularLayerId, patch: Partial<LayerParams>): void {
    const i = layerIndex(layer);
    if (i < 0) return;
    const params = this.layers[i].params;
    if (patch.wave !== undefined && MODULAR_WAVES.includes(patch.wave)) params.wave = patch.wave;
    if (patch.octave !== undefined && Number.isFinite(patch.octave)) params.octave = clamp(Math.round(patch.octave), -2, 3);
    if (patch.decay !== undefined) params.decay = clamp(patch.decay, 0.03, 6);
    if (patch.cutoff !== undefined) params.cutoff = clamp(patch.cutoff, 60, 16000);
    this.rampFilter(i);
  }
  getMacro(index: number): number {
    return Number.isInteger(index) && index >= 0 && index < MODULAR_MACRO_COUNT ? this.macros[index] : 0;
  }
  getMacros(): number[] { return this.macros.slice(); }
  setMacro(index: number, value01: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= MODULAR_MACRO_COUNT) return;
    this.macros[index] = clamp01(value01); this.applyMacros();
  }
  // Pattern ----------------------------------------------------------------
  setStep(layer: ModularLayerId, step: number, on: boolean): void {
    const i = layerIndex(layer);
    if (i < 0 || !Number.isInteger(step) || step < 0 || step >= STEPS) return;
    this.pattern[i][step] = Boolean(on);
  }
  /** Returns the new state of the step (false for invalid input). */
  toggleStep(layer: ModularLayerId, step: number): boolean {
    const i = layerIndex(layer);
    if (i < 0 || !Number.isInteger(step) || step < 0 || step >= STEPS) return false;
    this.pattern[i][step] = !this.pattern[i][step];
    return this.pattern[i][step];
  }
  /** Clear one layer's row, or every row when layer is omitted. */
  clearPattern(layer?: ModularLayerId): void {
    const only = layer === undefined ? -1 : layerIndex(layer);
    if (layer !== undefined && only < 0) return;
    for (let i = 0; i < this.pattern.length; i++) if (only < 0 || only === i) this.pattern[i].fill(false);
  }
  getPattern(): boolean[][] { return this.pattern.map((row) => row.slice()); }
  // Snapshots (8 slots) ------------------------------------------------------
  saveSnapshot(index: number): boolean {
    if (!this.isSnapshotIndex(index)) return false;
    this.snapshots[index] = this.cloneSnapshot({
      version: 1, pattern: this.pattern, bpm: this.bpm, mode: this.mode,
      gains: this.layerRecord((i) => this.layers[i].gain), mutes: this.layerRecord((i) => this.layers[i].muted),
      params: this.layerRecord((i) => this.layers[i].params), solo: this.solo, macros: this.macros, volume: this.volume,
    });
    return true;
  }
  loadSnapshot(index: number): boolean {
    if (!this.isSnapshotIndex(index)) return false;
    const stored = this.snapshots[index];
    if (!stored) return false;
    const snap = this.cloneSnapshot(stored);
    this.pattern = snap.pattern;
    this.bpm = Math.round(clamp(snap.bpm, 40, 200));
    if (isMode(snap.mode)) this.mode = snap.mode;
    for (let i = 0; i < MODULAR_LAYER_IDS.length; i++) {
      const id = MODULAR_LAYER_IDS[i];
      const state = this.layers[i];
      const p = snap.params[id];
      state.gain = clamp01(snap.gains[id]);
      state.muted = Boolean(snap.mutes[id]);
      state.params = {
        wave: MODULAR_WAVES.includes(p.wave) ? p.wave : 'sine',
        octave: clamp(Math.round(p.octave), -2, 3), decay: clamp(p.decay, 0.03, 6), cutoff: clamp(p.cutoff, 60, 16000),
      };
      this.rampLayer(i);
      this.rampFilter(i);
    }
    this.solo = snap.solo !== null && layerIndex(snap.solo) >= 0 ? snap.solo : null;
    this.macros = Array.from({ length: MODULAR_MACRO_COUNT }, (_, k) => clamp01(snap.macros[k] ?? 0.5));
    this.volume = clamp01(snap.volume);
    this.applyMacros();
    this.rampMaster();
    return true;
  }
  hasSnapshot(index: number): boolean { return this.isSnapshotIndex(index) && this.snapshots[index] !== null; }
  /** Deep copy of a stored snapshot for UI state, or null when empty. */
  getSnapshot(index: number): ModularSnapshot | null {
    if (!this.isSnapshotIndex(index)) return null;
    const stored = this.snapshots[index];
    return stored ? this.cloneSnapshot(stored) : null;
  }
  // Transport ----------------------------------------------------------------
  start(): Promise<void> {
    if (this.playing) return Promise.resolve();
    if (this.startPromise) return this.startPromise;
    const token = ++this.runToken;
    const promise = this.engage(token);
    this.startPromise = promise;
    const clear = (): void => { if (this.startPromise === promise) this.startPromise = null; };
    promise.then(clear, clear);
    return promise;
  }
  stop(): void {
    this.runToken++;
    if (!this.playing) return;
    this.playing = false;
    if (this.timer !== null) { window.clearInterval(this.timer); this.timer = null; }
    this.currentStep = -1;
    const g = this.graph;
    if (g) {
      const now = g.ctx.currentTime;
      const mg = g.masterGain.gain;
      mg.cancelScheduledValues(now);
      mg.setTargetAtTime(0, now, 0.03);
      const cutoff = now + 0.14;
      for (const [src, end] of this.activeSources) {
        try { src.stop(Math.min(end, cutoff)); } catch { /* already stopped */ }
      }
    }
    this.activeSources.clear();
    this.onPlayingChange?.(false);
  }
  async toggle(): Promise<boolean> {
    if (this.playing) { this.stop(); return false; }
    await this.start();
    return true;
  }
  private async engage(token: number): Promise<void> {
    if (!this.graph) this.createGraph();
    const g = this.graph!;
    const ctx = g.ctx;
    if (ctx.state !== 'running') await ctx.resume();
    if (token !== this.runToken) return;
    this.playing = true;
    this.step = 0;
    this.currentStep = -1;
    this.nextStepTime = ctx.currentTime + 0.08;
    const now = ctx.currentTime;
    const mg = g.masterGain.gain;
    mg.cancelScheduledValues(now);
    mg.setValueAtTime(0, now);
    mg.linearRampToValueAtTime(this.masterTarget(), now + 0.12);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
    this.onPlayingChange?.(true);
  }
  private tick(): void {
    const g = this.graph;
    if (!g || !this.playing) return;
    const stepDur = 60 / this.bpm / 4;
    let guard = 0;
    while (this.nextStepTime < g.ctx.currentTime + LOOKAHEAD_S && guard < 8) {
      this.scheduleStep(this.step, this.nextStepTime, stepDur);
      this.currentStep = this.step;
      this.nextStepTime += stepDur;
      this.step = (this.step + 1) % STEPS;
      guard++;
    }
  }
  // Metering (post-compressor AnalyserNode) -------------------------------------
  /**
   * Live bands, all 0..1: kick 32–100 Hz, bass 60–260 Hz, mid 260–2200 Hz,
   * high 2200–10000 Hz; level is the RMS of the analyser's time-domain buffer.
   */
  getBands(): ModularBands {
    const g = this.graph;
    if (!g) return { bass: 0, mid: 0, high: 0, kick: 0, level: 0 };
    const analyser = g.analyser;
    analyser.getFloatFrequencyData(this.freqData);
    const hzPerBin = g.ctx.sampleRate / analyser.fftSize;
    const band = (lo: number, hi: number, gain: number): number => {
      const first = Math.max(1, Math.floor(lo / hzPerBin));
      const last = Math.min(this.freqData.length - 1, Math.ceil(hi / hzPerBin));
      let sum = 0;
      for (let k = first; k <= last; k++) sum += Math.pow(10, this.freqData[k] / 20);
      return Math.min(1, Math.pow((sum / Math.max(1, last - first + 1)) * gain, 0.72));
    };
    analyser.getFloatTimeDomainData(this.waveData);
    let sum = 0;
    for (let k = 0; k < this.waveData.length; k++) sum += this.waveData[k] * this.waveData[k];
    const rms = Math.sqrt(sum / this.waveData.length);
    return {
      bass: band(60, 260, 6.5), mid: band(260, 2200, 16), high: band(2200, 10000, 24),
      kick: band(32, 100, 6), level: Math.min(1, Math.pow(rms * 3.2, 0.8)),
    };
  }
  /** Live view of the analyser's 2048-sample time-domain buffer. */
  getWaveform(): Float32Array {
    const g = this.graph;
    if (g) g.analyser.getFloatTimeDomainData(this.waveData);
    else this.waveData.fill(0);
    return this.waveData;
  }
  // Audio graph -----------------------------------------------------------------
  private createGraph(): void {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio API is not available in this browser.');
    const ctx = new Ctor();
    const m = this.macros;
    const masterIn = ctx.createGain();
    const drive = ctx.createGain();
    drive.gain.value = 1 + m[5] * 5;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 1.5) / 1.5;
    shaper.curve = curve;
    shaper.oversample = '2x';
    const driveOut = ctx.createGain();
    driveOut.gain.value = 1 / (1 + m[5] * 2.4);
    const tone = ctx.createBiquadFilter();
    tone.type = 'highshelf';
    tone.frequency.value = 2600;
    tone.gain.value = (m[7] - 0.5) * 10;
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16; compressor.knee.value = 18; compressor.ratio.value = 4;
    compressor.attack.value = 0.006; compressor.release.value = 0.22;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.8; analyser.minDecibels = -90; analyser.maxDecibels = -10;
    masterIn.connect(drive); drive.connect(shaper); shaper.connect(driveOut); driveOut.connect(tone);
    tone.connect(masterGain); masterGain.connect(compressor); compressor.connect(analyser); analyser.connect(ctx.destination);
    // Convolution reverb with a deterministic, damped noise impulse tail.
    const reverbIn = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = this.makeImpulse(ctx);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.04 + m[1] * 0.5;
    reverbIn.connect(convolver); convolver.connect(reverbReturn); reverbReturn.connect(masterIn);
    // Tape-style delay; feedback stays below 0.6 so the loop is stable.
    const delayIn = ctx.createGain();
    delayIn.gain.value = 0.03 + m[2] * 0.52;
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.36;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass'; damp.frequency.value = 2800; damp.Q.value = 0.5;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.12 + m[6] * 0.44;
    const delayReturn = ctx.createGain();
    delayReturn.gain.value = 0.9;
    delayIn.connect(delay); delay.connect(damp); damp.connect(delayReturn); delayReturn.connect(masterIn);
    damp.connect(delayFeedback); delayFeedback.connect(delay);
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const noise = noiseBuffer.getChannelData(0);
    let ns = 0x1234567;
    for (let i = 0; i < noise.length; i++) {
      ns ^= ns << 13; ns ^= ns >>> 17; ns ^= ns << 5;
      noise[i] = (ns >>> 0) / 2147483648 - 1;
    }
    const layers: LayerNodes[] = [];
    for (let i = 0; i < LAYER_DEFS.length; i++) {
      const def = LAYER_DEFS[i];
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = this.filterHz(i); filter.Q.value = def.q;
      const gain = ctx.createGain();
      gain.gain.value = this.layerTarget(i);
      filter.connect(gain); gain.connect(masterIn);
      if (def.reverb > 0) {
        const send = ctx.createGain();
        send.gain.value = def.reverb; gain.connect(send); send.connect(reverbIn);
      }
      if (def.delay > 0) {
        const send = ctx.createGain();
        send.gain.value = def.delay; gain.connect(send); send.connect(delayIn);
      }
      layers.push({ filter, gain });
    }
    this.waveData = new Float32Array(analyser.fftSize);
    this.freqData = new Float32Array(analyser.frequencyBinCount);
    this.graph = { ctx, masterGain, drive, driveOut, tone, reverbReturn, delayIn, delayFeedback, analyser, layers, noiseBuffer };
  }
  private makeImpulse(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2.6);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let seed = (0x9e3779b9 ^ (ch * 0x85ebca6b)) >>> 0 || 1;
      let low = 0;
      for (let i = 0; i < length; i++) {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        low = low * 0.68 + ((seed >>> 0) / 2147483648 - 1) * 0.32;
        data[i] = low * Math.pow(1 - i / length, 2.8) * (i < 40 ? i / 40 : 1);
      }
    }
    return buffer;
  }
  // Live controls ---------------------------------------------------------------
  private masterTarget(): number { return Math.pow(this.volume, 1.3) * 0.8; }
  private rampMaster(): void {
    const g = this.graph;
    if (!g) return;
    const now = g.ctx.currentTime;
    g.masterGain.gain.cancelScheduledValues(now);
    g.masterGain.gain.setTargetAtTime(this.playing ? this.masterTarget() : 0, now, 0.045);
  }
  private layerTarget(i: number): number {
    const state = this.layers[i];
    if (state.muted) return 0;
    if (this.solo !== null && this.solo !== MODULAR_LAYER_IDS[i]) return 0;
    return state.gain;
  }
  private rampLayer(i: number): void {
    const g = this.graph;
    if (!g) return;
    const now = g.ctx.currentTime;
    const param = g.layers[i].gain.gain;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(this.layerTarget(i), now, 0.03);
  }
  private cutoffScale(): number { return 0.4 + this.macros[0] * 1.8; }
  private filterHz(i: number): number { return clamp(this.layers[i].params.cutoff * this.cutoffScale(), 60, 16000); }
  private rampFilter(i: number): void {
    const g = this.graph;
    if (g) g.layers[i].filter.frequency.setTargetAtTime(this.filterHz(i), g.ctx.currentTime, 0.035);
  }
  private applyMacros(): void {
    const g = this.graph;
    if (!g) return;
    const now = g.ctx.currentTime;
    const m = this.macros;
    g.reverbReturn.gain.setTargetAtTime(0.04 + m[1] * 0.5, now, 0.04);
    g.delayIn.gain.setTargetAtTime(0.03 + m[2] * 0.52, now, 0.04);
    g.delayFeedback.gain.setTargetAtTime(0.12 + m[6] * 0.44, now, 0.04);
    g.drive.gain.setTargetAtTime(1 + m[5] * 5, now, 0.04);
    g.driveOut.gain.setTargetAtTime(1 / (1 + m[5] * 2.4), now, 0.04);
    g.tone.gain.setTargetAtTime((m[7] - 0.5) * 10, now, 0.04);
    for (let i = 0; i < MODULAR_LAYER_IDS.length; i++) this.rampFilter(i);
  }
  private attackScale(): number { return 0.2 + this.macros[3] * this.macros[3] * 15; }
  private widthScale(): number { return 0.35 + this.macros[6] * 0.65; }
  private isSnapshotIndex(index: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < MODULAR_SNAPSHOT_COUNT;
  }
  private layerRecord<T>(pick: (index: number) => T): Record<ModularLayerId, T> {
    return { sub: pick(0), bass: pick(1), arp: pick(2), pad: pick(3), bell: pick(4), air: pick(5) };
  }
  private cloneSnapshot(snap: ModularSnapshot): ModularSnapshot {
    return {
      version: 1, pattern: snap.pattern.map((row) => row.slice()), bpm: snap.bpm, mode: snap.mode,
      gains: { ...snap.gains }, mutes: { ...snap.mutes }, params: this.layerRecord((i) => ({ ...snap.params[MODULAR_LAYER_IDS[i]] })),
      solo: snap.solo, macros: snap.macros.slice(), volume: snap.volume,
    };
  }
  // Voices ----------------------------------------------------------------------
  private degreeHz(index: number, degree: number): number {
    const scale = MODULAR_MODES[this.mode].steps;
    const octave = Math.floor(degree / scale.length);
    const stepIndex = ((degree % scale.length) + scale.length) % scale.length;
    const midi = LAYER_DEFS[index].root + this.layers[index].params.octave * 12 + scale[stepIndex] + octave * 12;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  private scheduleStep(stepIndex: number, time: number, stepDur: number): void {
    const g = this.graph;
    if (!g) return;
    for (let i = 0; i < MODULAR_LAYER_IDS.length; i++) {
      if (!this.pattern[i][stepIndex] || this.layerTarget(i) <= 0) continue;
      const degree = LAYER_DEFS[i].degrees[stepIndex];
      if (degree === undefined) continue;
      const freq = this.degreeHz(i, degree);
      switch (MODULAR_LAYER_IDS[i]) {
        case 'sub': this.voiceSub(g, i, freq, time, stepDur); break;
        case 'bass': this.voiceBass(g, i, freq, time); break;
        case 'arp': this.voiceArp(g, i, freq, time); break;
        case 'pad': this.voicePad(g, i, degree, time); break;
        case 'bell': this.voiceBell(g, i, freq, time); break;
        case 'air': this.voiceAir(g, i, freq, time); break;
      }
    }
  }
  /** Attack → optional decay to 72% of peak over `hold` → exponential decay to silence. */
  private envelope(param: AudioParam, time: number, peak: number, attack: number, hold: number, decay: number): number {
    const top = Math.max(0.0004, peak);
    const atk = Math.max(0.002, attack);
    const holdEnd = time + atk + Math.max(0, hold);
    const end = holdEnd + Math.max(0.025, decay);
    param.setValueAtTime(0.0001, time);
    param.linearRampToValueAtTime(top, time + atk);
    if (hold > 0) param.exponentialRampToValueAtTime(Math.max(0.0002, top * 0.72), holdEnd);
    param.exponentialRampToValueAtTime(0.0001, end);
    return end;
  }
  private track(source: AudioScheduledSourceNode, end: number): void {
    this.activeSources.set(source, end);
    source.addEventListener('ended', () => { this.activeSources.delete(source); }, { once: true });
    source.stop(end);
  }
  private osc(g: Graph, type: ModularWave, freq: number, time: number, end: number, detune = 0): OscillatorNode {
    const osc = g.ctx.createOscillator();
    osc.type = type; osc.frequency.value = freq; osc.detune.value = detune;
    osc.start(time);
    this.track(osc, end);
    return osc;
  }
  private noise(g: Graph, time: number, end: number): AudioBufferSourceNode {
    const src = g.ctx.createBufferSource();
    src.buffer = g.noiseBuffer; src.loop = true;
    src.start(time, ((time * 0.731) % 1) * Math.max(0, g.noiseBuffer.duration - 0.1));
    this.track(src, end);
    return src;
  }
  private output(g: Graph, source: AudioNode, layer: number, pan: number): void {
    const filter = g.layers[layer].filter;
    if (Math.abs(pan) < 0.001) { source.connect(filter); return; }
    const panner = g.ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    source.connect(panner); panner.connect(filter);
  }
  private voiceSub(g: Graph, i: number, freq: number, time: number, stepDur: number): void {
    const state = this.layers[i], decay = clamp(state.params.decay, 0.08, 6);
    const hold = Math.min(decay * 0.55, Math.max(stepDur * 0.8, 0.06));
    const attack = Math.min(Math.max(0.004, 0.018 * this.attackScale()), hold * 0.5);
    const env = g.ctx.createGain(), end = this.envelope(env.gain, time, 0.3, attack, hold, Math.max(0.08, decay * 0.6));
    this.osc(g, state.params.wave, freq, time, end + 0.03).connect(env); env.connect(g.layers[i].filter);
  }
  private voiceBass(g: Graph, i: number, freq: number, time: number): void {
    const state = this.layers[i], decay = clamp(state.params.decay, 0.05, 6);
    const attack = Math.min(Math.max(0.004, 0.006 * this.attackScale()), decay * 0.45);
    const env = g.ctx.createGain(), end = this.envelope(env.gain, time, 0.2, attack, 0, decay);
    this.osc(g, state.params.wave, freq, time, end + 0.03).connect(env); env.connect(g.layers[i].filter);
  }
  private voiceArp(g: Graph, i: number, freq: number, time: number): void {
    const state = this.layers[i], decay = clamp(state.params.decay, 0.04, 6);
    const attack = Math.min(Math.max(0.003, 0.005 * this.attackScale()), decay * 0.45);
    const env = g.ctx.createGain(), end = this.envelope(env.gain, time, 0.15, attack, 0, decay);
    this.osc(g, state.params.wave, freq, time, end + 0.05).connect(env);
    const shimmer = this.macros[4];
    if (shimmer > 0.01) {
      const gain = g.ctx.createGain(); gain.gain.value = 0.22 * shimmer;
      this.osc(g, 'sine', freq * 2.003, time, end + 0.05).connect(gain); gain.connect(env);
    }
    this.output(g, env, i, LAYER_DEFS[i].pan * this.widthScale());
  }
  private voicePad(g: Graph, i: number, degree: number, time: number): void {
    const state = this.layers[i], decay = clamp(state.params.decay, 0.3, 6);
    const attack = Math.min(Math.max(0.08, 0.42 * this.attackScale()), decay * 0.4);
    const width = this.widthScale(), shimmer = this.macros[4];
    for (let v = 0; v < PAD_CHORD.length; v++) {
      const freq = this.degreeHz(i, degree + PAD_CHORD[v]);
      const env = g.ctx.createGain(), peak = 0.052 * (v === 0 ? 1 : 0.82);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(peak, time + attack);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0003, peak * 0.62), Math.max(time + attack + 0.02, time + attack + (decay - attack) * 0.55));
      env.gain.exponentialRampToValueAtTime(0.0001, time + decay);
      const end = time + decay + 0.12;
      const a = g.ctx.createGain(); a.gain.value = 0.62;
      this.osc(g, state.params.wave, freq, time, end, -6).connect(a); a.connect(env);
      const b = g.ctx.createGain(); b.gain.value = 0.38;
      this.osc(g, state.params.wave === 'sine' ? 'sine' : 'triangle', freq, time, end, 7).connect(b); b.connect(env);
      if (shimmer > 0.01) {
        const sg = g.ctx.createGain(); sg.gain.value = 0.16 * shimmer;
        this.osc(g, 'sine', freq * 2.002, time, end).connect(sg); sg.connect(env);
      }
      this.output(g, env, i, PAD_SPREAD[v] * width);
    }
  }
  private voiceBell(g: Graph, i: number, freq: number, time: number): void {
    const state = this.layers[i], decay = clamp(state.params.decay, 0.08, 6), shimmer = this.macros[4];
    const attack = Math.min(Math.max(0.002, 0.004 * this.attackScale()), decay * 0.3);
    const env = g.ctx.createGain(), end = this.envelope(env.gain, time, 0.115, attack, 0, decay);
    const carrier = this.osc(g, state.params.wave, freq, time, end + 0.05); carrier.connect(env);
    const mod = this.osc(g, 'sine', freq * 2.01, time, end + 0.05), modGain = g.ctx.createGain();
    modGain.gain.setValueAtTime(freq * (0.9 + shimmer * 1.3), time);
    modGain.gain.exponentialRampToValueAtTime(Math.max(0.1, freq * 0.04), time + Math.max(attack + 0.02, decay * 0.55));
    mod.connect(modGain); modGain.connect(carrier.frequency);
    if (shimmer > 0.01) {
      const sg = g.ctx.createGain(); sg.gain.value = 0.32 * shimmer;
      this.osc(g, 'sine', freq * 2.004, time, end + 0.05).connect(sg); sg.connect(env);
    }
    this.output(g, env, i, LAYER_DEFS[i].pan * this.widthScale());
  }
  private voiceAir(g: Graph, i: number, freq: number, time: number): void {
    const state = this.layers[i], decay = clamp(state.params.decay, 0.12, 6);
    const attack = Math.min(Math.max(0.02, 0.09 * this.attackScale()), decay * 0.4);
    const env = g.ctx.createGain(), end = this.envelope(env.gain, time, 0.11, attack, 0, decay);
    const band = g.ctx.createBiquadFilter(); band.type = 'bandpass'; band.Q.value = 1.3;
    const center = clamp(freq * 1.7, 320, 6500);
    band.frequency.setValueAtTime(center * 1.9, time);
    band.frequency.exponentialRampToValueAtTime(Math.max(120, center * 0.62), end);
    this.noise(g, time, end + 0.05).connect(band); band.connect(env);
    const tone = g.ctx.createGain(); tone.gain.value = 0.32;
    this.osc(g, state.params.wave, freq, time, end + 0.05).connect(tone); tone.connect(env);
    const shimmer = this.macros[4];
    if (shimmer > 0.01) {
      const sg = g.ctx.createGain(); sg.gain.value = 0.2 * shimmer;
      this.osc(g, 'sine', freq * 2.006, time, end + 0.05).connect(sg); sg.connect(env);
    }
    this.output(g, env, i, LAYER_DEFS[i].pan * this.widthScale());
  }
}
