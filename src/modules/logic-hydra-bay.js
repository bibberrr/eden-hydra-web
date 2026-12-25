/**
 * EDEN // HYDRA — Patchable Logic-to-Hydra Bay
 * Clean-room signal-flow logic circuit engine (inspired by NaFo44/Cirkuit MIT
 * & circuit-artist patterns) driving Hydra uniforms, Synth Gate CV, and Voxel
 * Emitter rising-edge triggers.
 */

const clamp01 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const LOGIC_SOURCE_TYPES = Object.freeze([
  'audio_bass',
  'audio_high',
  'beat_clock',
  'lfo_sine',
  'blast_trigger',
  'planet_hab',
  'toggle',
]);

export const LOGIC_GATE_OPS = Object.freeze([
  'AND',
  'OR',
  'XOR',
  'NOT',
  'NAND',
  'THRESHOLD',
  'DELAY',
  'MIX',
  'PULSE',
]);

export const LOGIC_SINK_TYPES = Object.freeze([
  'HydraUniformOut',
  'SynthGateCVOut',
  'VoxelEmitterOut',
]);

const SOURCE_LABELS = Object.freeze({
  audio_bass: 'BASS',
  audio_high: 'HIGH',
  beat_clock: 'BEAT',
  lfo_sine: 'LFO',
  blast_trigger: 'BLAST',
  planet_hab: 'HAB',
  toggle: 'TGL',
});

const SINK_LABELS = Object.freeze({
  HydraUniformOut: 'HYDRA',
  SynthGateCVOut: 'SYNTH CV',
  VoxelEmitterOut: 'VOXEL',
});

/**
 * Four built-in 1-click presets with normalized schematic coordinates (0..1).
 */
export const LOGIC_PRESETS = Object.freeze({
  'audio-gate': Object.freeze({
    id: 'audio-gate',
    label: 'Audio-Reactive Gate',
    shortLabel: 'Audio Gate',
    nodes: [
      { id: 's_bass', kind: 'source', sourceType: 'audio_bass', label: 'BASS', x: 0.11, y: 0.18 },
      { id: 's_high', kind: 'source', sourceType: 'audio_high', label: 'HIGH', x: 0.11, y: 0.42 },
      { id: 's_beat', kind: 'source', sourceType: 'beat_clock', label: 'BEAT', x: 0.11, y: 0.66 },
      { id: 's_lfo', kind: 'source', sourceType: 'lfo_sine', label: 'LFO', x: 0.11, y: 0.87 },

      { id: 'g_thr', kind: 'gate', op: 'THRESHOLD', label: 'THR', x: 0.37, y: 0.22, params: { threshold: 0.45 } },
      { id: 'g_and', kind: 'gate', op: 'AND', label: 'AND', x: 0.56, y: 0.34 },
      { id: 'g_mix', kind: 'gate', op: 'MIX', label: 'MIX', x: 0.56, y: 0.66, params: { mix: 0.5 } },
      { id: 'g_pls', kind: 'gate', op: 'PULSE', label: 'PLS', x: 0.72, y: 0.48, params: { pulseSec: 0.18 } },

      { id: 'k_h0', kind: 'sink', sinkType: 'HydraUniformOut', channel: 0, label: 'H[0]', x: 0.89, y: 0.16 },
      { id: 'k_h1', kind: 'sink', sinkType: 'HydraUniformOut', channel: 1, label: 'H[1]', x: 0.89, y: 0.34 },
      { id: 'k_h2', kind: 'sink', sinkType: 'HydraUniformOut', channel: 2, label: 'H[2]', x: 0.89, y: 0.52 },
      { id: 'k_h3', kind: 'sink', sinkType: 'HydraUniformOut', channel: 3, label: 'H[3]', x: 0.89, y: 0.70 },
      { id: 'k_syn', kind: 'sink', sinkType: 'SynthGateCVOut', label: 'SYNTH', x: 0.89, y: 0.84 },
      { id: 'k_vox', kind: 'sink', sinkType: 'VoxelEmitterOut', label: 'VOXEL', x: 0.89, y: 0.94 },
    ],
    wires: [
      { from: 's_bass', to: 'g_thr', port: 0 },
      { from: 'g_thr', to: 'g_and', port: 0 },
      { from: 's_beat', to: 'g_and', port: 1 },
      { from: 's_high', to: 'g_mix', port: 0 },
      { from: 's_lfo', to: 'g_mix', port: 1 },
      { from: 'g_and', to: 'g_pls', port: 0 },

      { from: 's_bass', to: 'k_h0', port: 0 },
      { from: 'g_and', to: 'k_h1', port: 0 },
      { from: 'g_mix', to: 'k_h2', port: 0 },
      { from: 'g_pls', to: 'k_h3', port: 0 },
      { from: 'g_pls', to: 'k_syn', port: 0 },
      { from: 'g_and', to: 'k_vox', port: 0 },
    ],
  }),

  'blast-strobe': Object.freeze({
    id: 'blast-strobe',
    label: 'Blast-to-Hydra Strobe',
    shortLabel: 'Blast Strobe',
    nodes: [
      { id: 's_blast', kind: 'source', sourceType: 'blast_trigger', label: 'BLAST', x: 0.11, y: 0.22 },
      { id: 's_beat', kind: 'source', sourceType: 'beat_clock', label: 'BEAT', x: 0.11, y: 0.50 },
      { id: 's_hab', kind: 'source', sourceType: 'planet_hab', label: 'HAB', x: 0.11, y: 0.78 },

      { id: 'g_pls', kind: 'gate', op: 'PULSE', label: 'PLS', x: 0.36, y: 0.22, params: { pulseSec: 0.24 } },
      { id: 'g_dly', kind: 'gate', op: 'DELAY', label: 'DLY', x: 0.56, y: 0.32, params: { delaySec: 0.16 } },
      { id: 'g_xor', kind: 'gate', op: 'XOR', label: 'XOR', x: 0.56, y: 0.56 },
      { id: 'g_not', kind: 'gate', op: 'NOT', label: 'NOT', x: 0.56, y: 0.80 },

      { id: 'k_h0', kind: 'sink', sinkType: 'HydraUniformOut', channel: 0, label: 'H[0]', x: 0.89, y: 0.16 },
      { id: 'k_h1', kind: 'sink', sinkType: 'HydraUniformOut', channel: 1, label: 'H[1]', x: 0.89, y: 0.34 },
      { id: 'k_h2', kind: 'sink', sinkType: 'HydraUniformOut', channel: 2, label: 'H[2]', x: 0.89, y: 0.52 },
      { id: 'k_h3', kind: 'sink', sinkType: 'HydraUniformOut', channel: 3, label: 'H[3]', x: 0.89, y: 0.70 },
      { id: 'k_syn', kind: 'sink', sinkType: 'SynthGateCVOut', label: 'SYNTH', x: 0.89, y: 0.84 },
      { id: 'k_vox', kind: 'sink', sinkType: 'VoxelEmitterOut', label: 'VOXEL', x: 0.89, y: 0.94 },
    ],
    wires: [
      { from: 's_blast', to: 'g_pls', port: 0 },
      { from: 'g_pls', to: 'g_dly', port: 0 },
      { from: 'g_pls', to: 'g_xor', port: 0 },
      { from: 's_beat', to: 'g_xor', port: 1 },
      { from: 's_hab', to: 'g_not', port: 0 },

      { from: 'g_pls', to: 'k_h0', port: 0 },
      { from: 'g_dly', to: 'k_h1', port: 0 },
      { from: 'g_xor', to: 'k_h2', port: 0 },
      { from: 'g_not', to: 'k_h3', port: 0 },
      { from: 'g_xor', to: 'k_syn', port: 0 },
      { from: 'g_pls', to: 'k_vox', port: 0 },
    ],
  }),

  'tribe-synth': Object.freeze({
    id: 'tribe-synth',
    label: 'Tribe-Pulse Synth',
    shortLabel: 'Tribe Synth',
    nodes: [
      { id: 's_hab', kind: 'source', sourceType: 'planet_hab', label: 'HAB', x: 0.11, y: 0.20 },
      { id: 's_beat', kind: 'source', sourceType: 'beat_clock', label: 'BEAT', x: 0.11, y: 0.45 },
      { id: 's_lfo', kind: 'source', sourceType: 'lfo_sine', label: 'LFO', x: 0.11, y: 0.70 },
      { id: 's_tgl', kind: 'source', sourceType: 'toggle', label: 'TGL', x: 0.11, y: 0.88, value: 1 },

      { id: 'g_thr', kind: 'gate', op: 'THRESHOLD', label: 'THR', x: 0.36, y: 0.22, params: { threshold: 0.4 } },
      { id: 'g_and', kind: 'gate', op: 'AND', label: 'AND', x: 0.56, y: 0.38 },
      { id: 'g_dly', kind: 'gate', op: 'DELAY', label: 'DLY', x: 0.56, y: 0.64, params: { delaySec: 0.18 } },
      { id: 'g_or', kind: 'gate', op: 'OR', label: 'OR', x: 0.72, y: 0.52 },

      { id: 'k_h0', kind: 'sink', sinkType: 'HydraUniformOut', channel: 0, label: 'H[0]', x: 0.89, y: 0.16 },
      { id: 'k_h1', kind: 'sink', sinkType: 'HydraUniformOut', channel: 1, label: 'H[1]', x: 0.89, y: 0.34 },
      { id: 'k_h2', kind: 'sink', sinkType: 'HydraUniformOut', channel: 2, label: 'H[2]', x: 0.89, y: 0.52 },
      { id: 'k_h3', kind: 'sink', sinkType: 'HydraUniformOut', channel: 3, label: 'H[3]', x: 0.89, y: 0.70 },
      { id: 'k_syn', kind: 'sink', sinkType: 'SynthGateCVOut', label: 'SYNTH', x: 0.89, y: 0.84 },
      { id: 'k_vox', kind: 'sink', sinkType: 'VoxelEmitterOut', label: 'VOXEL', x: 0.89, y: 0.94 },
    ],
    wires: [
      { from: 's_hab', to: 'g_thr', port: 0 },
      { from: 'g_thr', to: 'g_and', port: 0 },
      { from: 's_beat', to: 'g_and', port: 1 },
      { from: 'g_and', to: 'g_dly', port: 0 },
      { from: 'g_and', to: 'g_or', port: 0 },
      { from: 'g_dly', to: 'g_or', port: 1 },

      { from: 's_hab', to: 'k_h0', port: 0 },
      { from: 'g_and', to: 'k_h1', port: 0 },
      { from: 's_lfo', to: 'k_h2', port: 0 },
      { from: 's_tgl', to: 'k_h3', port: 0 },
      { from: 'g_or', to: 'k_syn', port: 0 },
      { from: 'g_dly', to: 'k_vox', port: 0 },
    ],
  }),

  'chaos-xor': Object.freeze({
    id: 'chaos-xor',
    label: 'Chaos XOR Oscillator',
    shortLabel: 'Chaos XOR',
    nodes: [
      { id: 's_bass', kind: 'source', sourceType: 'audio_bass', label: 'BASS', x: 0.11, y: 0.18 },
      { id: 's_high', kind: 'source', sourceType: 'audio_high', label: 'HIGH', x: 0.11, y: 0.42 },
      { id: 's_lfo', kind: 'source', sourceType: 'lfo_sine', label: 'LFO', x: 0.11, y: 0.66 },
      { id: 's_beat', kind: 'source', sourceType: 'beat_clock', label: 'BEAT', x: 0.11, y: 0.88 },

      { id: 'g_xor', kind: 'gate', op: 'XOR', label: 'XOR', x: 0.37, y: 0.28 },
      { id: 'g_nand', kind: 'gate', op: 'NAND', label: 'NAND', x: 0.37, y: 0.68 },
      { id: 'g_mix', kind: 'gate', op: 'MIX', label: 'MIX', x: 0.58, y: 0.36, params: { mix: 0.62 } },
      { id: 'g_pls', kind: 'gate', op: 'PULSE', label: 'PLS', x: 0.58, y: 0.68, params: { pulseSec: 0.14 } },

      { id: 'k_h0', kind: 'sink', sinkType: 'HydraUniformOut', channel: 0, label: 'H[0]', x: 0.89, y: 0.16 },
      { id: 'k_h1', kind: 'sink', sinkType: 'HydraUniformOut', channel: 1, label: 'H[1]', x: 0.89, y: 0.34 },
      { id: 'k_h2', kind: 'sink', sinkType: 'HydraUniformOut', channel: 2, label: 'H[2]', x: 0.89, y: 0.52 },
      { id: 'k_h3', kind: 'sink', sinkType: 'HydraUniformOut', channel: 3, label: 'H[3]', x: 0.89, y: 0.70 },
      { id: 'k_syn', kind: 'sink', sinkType: 'SynthGateCVOut', label: 'SYNTH', x: 0.89, y: 0.84 },
      { id: 'k_vox', kind: 'sink', sinkType: 'VoxelEmitterOut', label: 'VOXEL', x: 0.89, y: 0.94 },
    ],
    wires: [
      { from: 's_bass', to: 'g_xor', port: 0 },
      { from: 's_high', to: 'g_xor', port: 1 },
      { from: 's_lfo', to: 'g_nand', port: 0 },
      { from: 's_beat', to: 'g_nand', port: 1 },
      { from: 'g_xor', to: 'g_mix', port: 0 },
      { from: 'g_nand', to: 'g_mix', port: 1 },
      { from: 'g_nand', to: 'g_pls', port: 0 },

      { from: 'g_xor', to: 'k_h0', port: 0 },
      { from: 'g_nand', to: 'k_h1', port: 0 },
      { from: 'g_mix', to: 'k_h2', port: 0 },
      { from: 'g_pls', to: 'k_h3', port: 0 },
      { from: 'g_xor', to: 'k_syn', port: 0 },
      { from: 'g_pls', to: 'k_vox', port: 0 },
    ],
  }),
});

/**
 * Pure signal-flow logic circuit evaluator (headless-safe for Node & browser).
 */
export class LogicCircuitEngine {
  /**
   * Evaluate a single gate/op cleanly.
   * Mutates `state` only for stateful ops (`DELAY`, `PULSE`).
   */
  static evaluateGate(op, a, b, state = null, dt = 0.016, params = null) {
    const inA = clamp01(a);
    const inB = clamp01(b);
    const hiA = inA > 0.5;
    const hiB = inB > 0.5;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0.016;

    switch (op) {
      case 'AND':
        return hiA && hiB ? 1 : 0;
      case 'OR':
        return hiA || hiB ? 1 : 0;
      case 'XOR':
        return hiA !== hiB ? 1 : 0;
      case 'NOT':
        return hiA ? 0 : 1;
      case 'NAND':
        return !(hiA && hiB) ? 1 : 0;
      case 'THRESHOLD': {
        const threshold = clamp(Number(params?.threshold ?? 0.5), 0.05, 0.95);
        return inA >= threshold ? 1 : 0;
      }
      case 'MIX': {
        const mix = clamp01(params?.mix ?? 0.5);
        return clamp01(inA * (1 - mix) + inB * mix);
      }
      case 'DELAY': {
        const delaySec = clamp(Number(params?.delaySec ?? 0.16), 0.02, 2.0);
        if (!state) return inA;
        if (!Array.isArray(state.delayQueue)) state.delayQueue = [];
        state.time = (state.time || 0) + safeDt;
        state.delayQueue.push({ t: state.time, v: inA });
        let out = state.lastDelayed ?? 0;
        while (state.delayQueue.length > 0 && state.time - state.delayQueue[0].t >= delaySec) {
          out = state.delayQueue.shift().v;
        }
        // Keep queue bounded even under pathological callers.
        if (state.delayQueue.length > 256) {
          state.delayQueue.splice(0, state.delayQueue.length - 256);
        }
        state.lastDelayed = out;
        return clamp01(out);
      }
      case 'PULSE': {
        const pulseSec = clamp(Number(params?.pulseSec ?? 0.18), 0.03, 2.0);
        if (!state) return hiA ? 1 : 0;
        const prev = Boolean(state.prevHigh);
        state.prevHigh = hiA;
        if (hiA && !prev) {
          state.pulseRemaining = pulseSec;
        }
        if ((state.pulseRemaining || 0) > 0) {
          state.pulseRemaining = Math.max(0, state.pulseRemaining - safeDt);
          return 1;
        }
        return 0;
      }
      default:
        return inA;
    }
  }

  constructor(options = {}) {
    this._onHydraOut = typeof options.onHydraOut === 'function' ? options.onHydraOut : null;
    this._onSynthGate = typeof options.onSynthGate === 'function' ? options.onSynthGate : null;
    this._onVoxelPulse = typeof options.onVoxelPulse === 'function' ? options.onVoxelPulse : null;

    this.presetId = 'audio-gate';
    this.nodes = [];
    this.nodeMap = new Map();
    this.wires = [];
    this._order = [];
    this._time = 0;
    this._blastEnvelope = 0;
    this._toggleStates = new Map();
    this._sourceOverrides = new Map();
    this._nodeValues = new Map();
    this._gateStates = new Map();
    this._sinkPrevHigh = new Map();

    this.outputs = {
      hydra: [0, 0, 0, 0],
      synthGate: 0,
      voxelPulse: 0,
      synthEdgeCount: 0,
      voxelEdgeCount: 0,
      lastSynthAt: 0,
      lastVoxelAt: 0,
    };

    const initialPreset = options.preset && LOGIC_PRESETS[options.preset] ? options.preset : 'audio-gate';
    this.loadPreset(initialPreset);
  }

  setCallbacks({ onHydraOut, onSynthGate, onVoxelPulse } = {}) {
    if (onHydraOut !== undefined) {
      this._onHydraOut = typeof onHydraOut === 'function' ? onHydraOut : null;
    }
    if (onSynthGate !== undefined) {
      this._onSynthGate = typeof onSynthGate === 'function' ? onSynthGate : null;
    }
    if (onVoxelPulse !== undefined) {
      this._onVoxelPulse = typeof onVoxelPulse === 'function' ? onVoxelPulse : null;
    }
  }

  loadPreset(presetId) {
    const preset = LOGIC_PRESETS[presetId] || LOGIC_PRESETS['audio-gate'];
    this.presetId = preset.id;
    this.nodes = preset.nodes.map((n) => ({
      ...n,
      params: n.params ? { ...n.params } : {},
    }));
    this.nodeMap.clear();
    this._nodeValues.clear();
    this._gateStates.clear();
    this._sinkPrevHigh.clear();
    this._toggleStates.clear();
    this._sourceOverrides.clear();

    for (const n of this.nodes) {
      this.nodeMap.set(n.id, n);
      this._nodeValues.set(n.id, n.kind === 'source' && n.sourceType === 'toggle' ? clamp01(n.value ?? 0) : 0);
      if (n.kind === 'source' && n.sourceType === 'toggle') {
        this._toggleStates.set(n.id, n.value > 0.5 ? 1 : 0);
      }
      if (n.kind === 'gate') {
        this._gateStates.set(n.id, {});
      }
      if (n.kind === 'sink') {
        this._sinkPrevHigh.set(n.id, false);
      }
    }

    this.wires = preset.wires.map((w) => ({
      from: w.from,
      to: w.to,
      port: w.port ?? 0,
      signal: 0,
    }));

    this._computeEvalOrder();
    return this.presetId;
  }

  _computeEvalOrder() {
    const indeg = new Map();
    const adj = new Map();
    for (const n of this.nodes) {
      indeg.set(n.id, 0);
      adj.set(n.id, []);
    }
    for (const w of this.wires) {
      if (!this.nodeMap.has(w.from) || !this.nodeMap.has(w.to)) continue;
      indeg.set(w.to, (indeg.get(w.to) || 0) + 1);
      adj.get(w.from).push(w.to);
    }
    const q = [];
    for (const [id, d] of indeg.entries()) {
      if (d === 0) q.push(id);
    }
    const order = [];
    while (q.length > 0) {
      const id = q.shift();
      order.push(id);
      for (const next of adj.get(id)) {
        const nd = indeg.get(next) - 1;
        indeg.set(next, nd);
        if (nd === 0) q.push(next);
      }
    }
    // Append any remaining nodes (cycle safety).
    for (const n of this.nodes) {
      if (!order.includes(n.id)) order.push(n.id);
    }
    this._order = order;
  }

  triggerBlastPulse(amount = 1) {
    this._blastEnvelope = Math.max(this._blastEnvelope, clamp01(amount));
    return this._blastEnvelope;
  }

  toggleSourceNode(id) {
    const node = this.nodeMap.get(id);
    if (!node || node.kind !== 'source') return null;

    if (node.sourceType === 'blast_trigger') {
      this.triggerBlastPulse(1);
      return 1;
    }
    if (node.sourceType === 'toggle') {
      const next = (this._toggleStates.get(id) || 0) > 0.5 ? 0 : 1;
      this._toggleStates.set(id, next);
      this._nodeValues.set(id, next);
      return next;
    }
    // For live signal sources, toggle a manual high override latch.
    const cur = this._sourceOverrides.get(id);
    if (cur === 1) {
      this._sourceOverrides.delete(id);
      return null;
    }
    this._sourceOverrides.set(id, 1);
    return 1;
  }

  cycleGateNode(id) {
    const node = this.nodeMap.get(id);
    if (!node || node.kind !== 'gate') return null;
    const idx = LOGIC_GATE_OPS.indexOf(node.op);
    const nextOp = LOGIC_GATE_OPS[(idx + 1) % LOGIC_GATE_OPS.length];
    node.op = nextOp;
    node.label = nextOp === 'THRESHOLD' ? 'THR' : nextOp === 'DELAY' ? 'DLY' : nextOp === 'PULSE' ? 'PLS' : nextOp;
    this._gateStates.set(id, {});
    return nextOp;
  }

  reset() {
    this._time = 0;
    this._blastEnvelope = 0;
    this.outputs.hydra[0] = 0;
    this.outputs.hydra[1] = 0;
    this.outputs.hydra[2] = 0;
    this.outputs.hydra[3] = 0;
    this.outputs.synthGate = 0;
    this.outputs.voxelPulse = 0;
    this.outputs.synthEdgeCount = 0;
    this.outputs.voxelEdgeCount = 0;
    this.outputs.lastSynthAt = 0;
    this.outputs.lastVoxelAt = 0;
    this.loadPreset(this.presetId);
  }

  _resolveSourceValue(node, signals) {
    if (this._sourceOverrides.has(node.id)) {
      return clamp01(this._sourceOverrides.get(node.id));
    }
    const sig = signals || {};
    switch (node.sourceType) {
      case 'audio_bass':
        return clamp01(sig.audio_bass ?? sig.bass ?? 0);
      case 'audio_high':
        return clamp01(sig.audio_high ?? sig.high ?? 0);
      case 'beat_clock':
        if (sig.beat_clock !== undefined) return clamp01(sig.beat_clock);
        if (sig.beat !== undefined) return clamp01(sig.beat);
        return (Math.floor(this._time * 2) % 2) === 0 ? 1 : 0;
      case 'lfo_sine':
        if (sig.lfo_sine !== undefined) return clamp01(sig.lfo_sine);
        return 0.5 + 0.5 * Math.sin(this._time * Math.PI * 1.25);
      case 'blast_trigger': {
        const external = clamp01(sig.blast_trigger ?? sig.blast ?? 0);
        return Math.max(this._blastEnvelope, external);
      }
      case 'planet_hab':
        return clamp01(sig.planet_hab ?? sig.hab ?? 0.6);
      case 'toggle':
        if (sig.toggle !== undefined) return clamp01(sig.toggle);
        return clamp01(this._toggleStates.get(node.id) ?? 0);
      default:
        return 0;
    }
  }

  step(dt = 0.016, signals = null) {
    const safeDt = Number.isFinite(dt) && dt >= 0 ? Math.min(dt, 0.5) : 0.016;
    this._time += safeDt;

    // Collect incoming values cleanly without allocating per-node Maps.
    const portA = new Map();
    const portB = new Map();

    for (const id of this._order) {
      const node = this.nodeMap.get(id);
      if (!node) continue;

      if (node.kind === 'source') {
        const val = this._resolveSourceValue(node, signals);
        this._nodeValues.set(id, val);
      } else if (node.kind === 'gate') {
        const a = portA.has(id) ? portA.get(id) : 0;
        const b = portB.has(id) ? portB.get(id) : 0;
        const gState = this._gateStates.get(id) || {};
        this._gateStates.set(id, gState);
        const val = LogicCircuitEngine.evaluateGate(node.op, a, b, gState, safeDt, node.params);
        this._nodeValues.set(id, val);
      } else if (node.kind === 'sink') {
        const val = clamp01(portA.has(id) ? portA.get(id) : 0);
        this._nodeValues.set(id, val);
        const prevHigh = Boolean(this._sinkPrevHigh.get(id));
        const currHigh = val > 0.5;
        this._sinkPrevHigh.set(id, currHigh);

        if (node.sinkType === 'HydraUniformOut') {
          const ch = Math.max(0, Math.min(3, node.channel | 0));
          this.outputs.hydra[ch] = val;
        } else if (node.sinkType === 'SynthGateCVOut') {
          this.outputs.synthGate = val;
          if (currHigh && !prevHigh) {
            this.outputs.synthEdgeCount += 1;
            this.outputs.lastSynthAt = this._time;
            if (this._onSynthGate) this._onSynthGate(val, node.id);
          }
        } else if (node.sinkType === 'VoxelEmitterOut') {
          this.outputs.voxelPulse = val;
          if (currHigh && !prevHigh) {
            this.outputs.voxelEdgeCount += 1;
            this.outputs.lastVoxelAt = this._time;
            if (this._onVoxelPulse) this._onVoxelPulse(val, node.id);
          }
        }
      }

      const outVal = this._nodeValues.get(id) || 0;
      for (const w of this.wires) {
        if (w.from !== id) continue;
        w.signal = outVal;
        if ((w.port || 0) === 1) {
          portB.set(w.to, outVal);
        } else {
          portA.set(w.to, outVal);
        }
      }
    }

    // Decay blast pulse envelope smoothly after evaluation so 1-step pulses are observed.
    if (this._blastEnvelope > 0) {
      this._blastEnvelope = Math.max(0, this._blastEnvelope - safeDt * 3.2);
      if (this._blastEnvelope < 0.001) this._blastEnvelope = 0;
    }

    const outs = this.getOutputs();
    if (this._onHydraOut) {
      try {
        const hydraVals = outs.hydra.slice();
        hydraVals.logic0 = hydraVals[0];
        hydraVals.logic1 = hydraVals[1];
        hydraVals.logic2 = hydraVals[2];
        hydraVals.logic3 = hydraVals[3];
        this._onHydraOut(hydraVals, outs);
      } catch {
        // Ignore observer errors.
      }
    }
    return outs;
  }

  getOutputs() {
    return {
      hydra: [
        this.outputs.hydra[0],
        this.outputs.hydra[1],
        this.outputs.hydra[2],
        this.outputs.hydra[3],
      ],
      synthGate: this.outputs.synthGate,
      voxelPulse: this.outputs.voxelPulse,
      synthEdgeCount: this.outputs.synthEdgeCount,
      voxelEdgeCount: this.outputs.voxelEdgeCount,
    };
  }

  getNodeValue(id) {
    return this._nodeValues.get(id) || 0;
  }

  getSnapshot() {
    return {
      presetId: this.presetId,
      nodes: this.nodes.map((n) => ({
        id: n.id,
        kind: n.kind,
        label: n.label,
        sourceType: n.sourceType,
        op: n.op,
        sinkType: n.sinkType,
        channel: n.channel,
        x: n.x,
        y: n.y,
        value: this._nodeValues.get(n.id) || 0,
        overridden: this._sourceOverrides.has(n.id),
      })),
      wires: this.wires.map((w) => ({
        from: w.from,
        to: w.to,
        port: w.port,
        signal: w.signal,
      })),
      outputs: this.getOutputs(),
    };
  }
}

/**
 * Interactive Obsidian-Glass floating UI panel wrapping `LogicCircuitEngine`.
 * Zero idle requestAnimationFrame when closed; clean dispose().
 */
export class LogicHydraBay {
  constructor(options = {}) {
    this.engine = options.engine instanceof LogicCircuitEngine
      ? options.engine
      : new LogicCircuitEngine({
          preset: options.preset || 'audio-gate',
          onHydraOut: options.onHydraOut,
          onSynthGate: options.onSynthGate,
          onVoxelPulse: options.onVoxelPulse,
        });

    if (options.onHydraOut || options.onSynthGate || options.onVoxelPulse) {
      this.engine.setCallbacks({
        onHydraOut: options.onHydraOut,
        onSynthGate: options.onSynthGate,
        onVoxelPulse: options.onVoxelPulse,
      });
    }

    this._root = null;
    this._canvas = null;
    this._ctx = null;
    this._isOpen = false;
    this._rafId = 0;
    this._lastFrameMs = 0;
    this._pulsePhase = 0;
    this._lastSignals = {};
    this._presetButtons = new Map();
    this._hydraBarFills = [];
    this._hydraBarVals = [];
    this._synthLed = null;
    this._synthCountEl = null;
    this._voxelLed = null;
    this._voxelCountEl = null;
    this._hitNodes = [];
    this._disposed = false;

    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this._isOpen) {
        this.close();
      }
    };
    this._onCanvasClick = (e) => this._handleCanvasClick(e);
    this._onResize = () => {
      if (this._isOpen) this._resizeCanvas();
    };
  }

  mount(container = null) {
    if (this._disposed || typeof document === 'undefined') return this;
    if (this._root) return this;

    const host = container || document.body;
    if (!host) return this;

    const panel = document.createElement('section');
    panel.className = 'logic-bay-panel is-hidden';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Logic-to-Hydra Patch Bay');
    panel.hidden = true;

    const header = document.createElement('div');
    header.className = 'logic-bay-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'logic-bay-title-wrap';
    const dot = document.createElement('span');
    dot.className = 'logic-bay-dot';
    dot.setAttribute('aria-hidden', 'true');
    const title = document.createElement('h3');
    title.className = 'logic-bay-title';
    title.textContent = 'Logic-to-Hydra Bay';
    const subtitle = document.createElement('span');
    subtitle.className = 'logic-bay-subtitle';
    subtitle.textContent = 'Live Signal Patch';
    titleWrap.append(dot, title, subtitle);

    const actions = document.createElement('div');
    actions.className = 'logic-bay-header-actions';
    const blastBtn = document.createElement('button');
    blastBtn.type = 'button';
    blastBtn.className = 'logic-bay-btn logic-bay-blast-btn';
    blastBtn.textContent = '⚡ Blast';
    blastBtn.setAttribute('aria-label', 'Trigger blast pulse');
    blastBtn.addEventListener('click', () => {
      this.triggerBlastPulse(1);
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'logic-bay-close-btn';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Close Logic-to-Hydra Bay');
    closeBtn.addEventListener('click', () => this.close());
    actions.append(blastBtn, closeBtn);
    header.append(titleWrap, actions);

    // Preset chips
    const presetsRow = document.createElement('div');
    presetsRow.className = 'logic-bay-presets';
    this._presetButtons.clear();
    for (const preset of Object.values(LOGIC_PRESETS)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'logic-bay-preset-chip';
      chip.textContent = preset.shortLabel;
      chip.title = preset.label;
      chip.dataset.preset = preset.id;
      chip.addEventListener('click', () => {
        this.loadPreset(preset.id);
      });
      this._presetButtons.set(preset.id, chip);
      presetsRow.appendChild(chip);
    }

    // Schematic Canvas
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'logic-bay-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'logic-bay-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Interactive logic circuit schematic');
    canvas.addEventListener('click', this._onCanvasClick);
    const hint = document.createElement('div');
    hint.className = 'logic-bay-hint';
    hint.innerHTML = '<span>Tap source to toggle · Tap gate to cycle op</span><span>9 ops · 4 presets</span>';
    canvasWrap.append(canvas, hint);

    // Output meters
    const meters = document.createElement('div');
    meters.className = 'logic-bay-meters';

    const hydraCard = document.createElement('div');
    hydraCard.className = 'logic-bay-meter-card';
    const hydraLbl = document.createElement('div');
    hydraLbl.className = 'logic-bay-meter-label';
    hydraLbl.textContent = 'Hydra Uniforms';
    const bars = document.createElement('div');
    bars.className = 'logic-bay-bars';
    this._hydraBarFills = [];
    this._hydraBarVals = [];
    const barClasses = ['', 'is-amber', 'is-violet', ''];
    for (let i = 0; i < 4; i++) {
      const row = document.createElement('div');
      row.className = 'logic-bay-bar-row';
      const lbl = document.createElement('span');
      lbl.textContent = `H[${i}]`;
      const track = document.createElement('div');
      track.className = 'logic-bay-bar-track';
      const fill = document.createElement('div');
      fill.className = `logic-bay-bar-fill ${barClasses[i]}`.trim();
      track.appendChild(fill);
      const valEl = document.createElement('span');
      valEl.textContent = '0.00';
      row.append(lbl, track, valEl);
      bars.appendChild(row);
      this._hydraBarFills.push(fill);
      this._hydraBarVals.push(valEl);
    }
    hydraCard.append(hydraLbl, bars);

    const cvCard = document.createElement('div');
    cvCard.className = 'logic-bay-meter-card';
    const cvLbl = document.createElement('div');
    cvLbl.className = 'logic-bay-meter-label';
    cvLbl.textContent = 'Gate CV / Emitters';

    const synRow = document.createElement('div');
    synRow.className = 'logic-bay-cv-row';
    const synLed = document.createElement('span');
    synLed.className = 'logic-bay-cv-led';
    const synMeta = document.createElement('div');
    synMeta.className = 'logic-bay-cv-meta';
    const synName = document.createElement('span');
    synName.className = 'logic-bay-cv-name';
    synName.textContent = 'SynthGateCVOut';
    const synCount = document.createElement('span');
    synCount.className = 'logic-bay-cv-count';
    synCount.textContent = '0 edges';
    synMeta.append(synName, synCount);
    synRow.append(synLed, synMeta);

    const voxRow = document.createElement('div');
    voxRow.className = 'logic-bay-cv-row';
    const voxLed = document.createElement('span');
    voxLed.className = 'logic-bay-cv-led is-voxel';
    const voxMeta = document.createElement('div');
    voxMeta.className = 'logic-bay-cv-meta';
    const voxName = document.createElement('span');
    voxName.className = 'logic-bay-cv-name';
    voxName.textContent = 'VoxelEmitterOut';
    const voxCount = document.createElement('span');
    voxCount.className = 'logic-bay-cv-count';
    voxCount.textContent = '0 edges';
    voxMeta.append(voxName, voxCount);
    voxRow.append(voxLed, voxMeta);

    this._synthLed = synLed;
    this._synthCountEl = synCount;
    this._voxelLed = voxLed;
    this._voxelCountEl = voxCount;
    cvCard.append(cvLbl, synRow, voxRow);

    meters.append(hydraCard, cvCard);
    panel.append(header, presetsRow, canvasWrap, meters);
    host.appendChild(panel);

    this._root = panel;
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d');
    this._syncPresetChips();

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('resize', this._onResize);
    }

    return this;
  }

  _syncPresetChips() {
    for (const [id, btn] of this._presetButtons.entries()) {
      btn.classList.toggle('is-active', id === this.engine.presetId);
    }
  }

  open() {
    if (this._disposed) return this;
    if (!this._root && typeof document !== 'undefined') this.mount();
    this._isOpen = true;
    if (this._root) {
      this._root.hidden = false;
      this._root.classList.remove('is-hidden');
      this._resizeCanvas();
      this._drawSchematic();
      this._updateMeters();
    }
    this._startLoop();
    return this;
  }

  close() {
    this._isOpen = false;
    this._stopLoop();
    if (this._root) {
      this._root.classList.add('is-hidden');
      this._root.hidden = true;
    }
    return this;
  }

  toggle() {
    return this._isOpen ? this.close() : this.open();
  }

  isOpen() {
    return this._isOpen;
  }

  loadPreset(id) {
    const activeId = this.engine.loadPreset(id);
    this._syncPresetChips();
    if (this._isOpen) {
      this._drawSchematic();
      this._updateMeters();
    }
    return activeId;
  }

  triggerBlastPulse(amount = 1) {
    const val = this.engine.triggerBlastPulse(amount);
    if (this._isOpen) {
      this._drawSchematic();
      this._updateMeters();
    }
    return val;
  }

  setCallbacks(callbacks) {
    this.engine.setCallbacks(callbacks);
    return this;
  }

  update(dt = 0.016, signals = null) {
    if (this._disposed) return this.getOutputs();
    if (signals && typeof signals === 'object') {
      this._lastSignals = signals;
    }
    const out = this.engine.step(dt, signals || this._lastSignals);
    // Avoid duplicating _pulsePhase & meter DOM writes when internal rAF loop is running.
    if (this._isOpen && !this._rafId) {
      this._pulsePhase = (this._pulsePhase + Math.min(0.1, Math.max(0, dt)) * 1.35) % 1;
      this._updateMeters();
    }
    return out;
  }

  getOutputs() {
    return this.engine.getOutputs();
  }

  _startLoop() {
    if (this._rafId || typeof requestAnimationFrame === 'undefined' || !this._isOpen) return;
    this._lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now) => {
      if (!this._isOpen || this._disposed) {
        this._rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - this._lastFrameMs) / 1000));
      this._lastFrameMs = now;
      this._pulsePhase = (this._pulsePhase + dt * 1.35) % 1;
      this._drawSchematic();
      this._updateMeters();
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this._rafId && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
    }
    this._rafId = 0;
  }

  _resizeCanvas() {
    if (!this._canvas) return;
    const rect = this._canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width || 420));
    const h = Math.max(160, Math.round(rect.height || 224));
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this._canvas.width = Math.round(w * dpr);
    this._canvas.height = Math.round(h * dpr);
    if (this._ctx) {
      this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    this._drawW = w;
    this._drawH = h;
  }

  _handleCanvasClick(e) {
    if (!this._canvas || this._hitNodes.length === 0) return;
    const rect = this._canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    for (let i = this._hitNodes.length - 1; i >= 0; i--) {
      const h = this._hitNodes[i];
      if (mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h) {
        if (h.node.kind === 'source') {
          this.engine.toggleSourceNode(h.node.id);
        } else if (h.node.kind === 'gate') {
          this.engine.cycleGateNode(h.node.id);
        }
        this._drawSchematic();
        this._updateMeters();
        return;
      }
    }
  }

  _updateMeters() {
    if (!this._root) return;
    const out = this.engine.outputs;
    for (let i = 0; i < 4; i++) {
      const v = clamp01(out.hydra[i]);
      if (this._hydraBarFills[i]) this._hydraBarFills[i].style.width = `${(v * 100).toFixed(1)}%`;
      if (this._hydraBarVals[i]) this._hydraBarVals[i].textContent = v.toFixed(2);
    }
    if (this._synthLed) this._synthLed.classList.toggle('is-on', out.synthGate > 0.5);
    if (this._synthCountEl) this._synthCountEl.textContent = `${out.synthEdgeCount} edges`;
    if (this._voxelLed) this._voxelLed.classList.toggle('is-on', out.voxelPulse > 0.5);
    if (this._voxelCountEl) this._voxelCountEl.textContent = `${out.voxelEdgeCount} edges`;
  }

  _drawSchematic() {
    const ctx = this._ctx;
    if (!ctx) return;
    const w = this._drawW || 420;
    const h = this._drawH || 224;

    ctx.clearRect(0, 0, w, h);

    // Subtle schematic grid
    ctx.strokeStyle = 'rgba(148, 184, 214, 0.06)';
    ctx.lineWidth = 1;
    const step = 22;
    ctx.beginPath();
    for (let x = step; x < w; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = step; y < h; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();

    const posMap = new Map();
    for (const n of this.engine.nodes) {
      posMap.set(n.id, { x: n.x * w, y: n.y * h });
    }

    // Draw wires + animated signal pulses traveling along active wires
    for (let i = 0; i < this.engine.wires.length; i++) {
      const wire = this.engine.wires[i];
      const a = posMap.get(wire.from);
      const b = posMap.get(wire.to);
      if (!a || !b) continue;

      const sig = clamp01(wire.signal);
      const dx = Math.max(24, (b.x - a.x) * 0.52);
      const c1x = a.x + dx;
      const c1y = a.y;
      const c2x = b.x - dx;
      const c2y = b.y;

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, b.x, b.y);
      ctx.lineWidth = sig > 0.5 ? 2.2 : 1.3;
      ctx.strokeStyle = sig > 0.5
        ? `rgba(56, 217, 192, ${0.42 + sig * 0.52})`
        : sig > 0.08
          ? `rgba(242, 169, 59, ${0.22 + sig * 0.45})`
          : 'rgba(148, 184, 214, 0.2)';
      ctx.stroke();

      if (sig > 0.06) {
        const t = (this._pulsePhase + i * 0.13) % 1;
        const it = 1 - t;
        const px = it * it * it * a.x + 3 * it * it * t * c1x + 3 * it * t * t * c2x + t * t * t * b.x;
        const py = it * it * it * a.y + 3 * it * it * t * c1y + 3 * it * t * t * c2y + t * t * t * b.y;
        ctx.save();
        ctx.fillStyle = sig > 0.5 ? '#a7fff1' : '#ffe3ad';
        ctx.shadowColor = sig > 0.5 ? '#38d9c0' : '#f2a93b';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(px, py, 2.2 + sig * 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Draw nodes & record hit regions
    this._hitNodes.length = 0;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const n of this.engine.nodes) {
      const p = posMap.get(n.id);
      const val = clamp01(this.engine.getNodeValue(n.id));
      const bw = n.kind === 'sink' ? 54 : 52;
      const bh = n.kind === 'sink' ? 19 : 24;
      const x = p.x - bw * 0.5;
      const y = p.y - bh * 0.5;
      const r = 6;

      this._hitNodes.push({ x: x - 4, y: y - 4, w: bw + 8, h: bh + 8, node: n });

      let accent = '#38d9c0';
      if (n.kind === 'gate') accent = '#a78bfa';
      else if (n.kind === 'sink') {
        accent = n.sinkType === 'SynthGateCVOut'
          ? '#f2a93b'
          : n.sinkType === 'VoxelEmitterOut'
            ? '#fb7185'
            : '#38d9c0';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, r);
      ctx.fillStyle = val > 0.5 ? 'rgba(20, 34, 46, 0.96)' : 'rgba(9, 13, 21, 0.92)';
      ctx.fill();
      ctx.lineWidth = val > 0.5 ? 1.8 : 1;
      ctx.strokeStyle = val > 0.5 ? accent : 'rgba(148, 184, 214, 0.28)';
      ctx.stroke();

      // Tiny inner level bar at bottom of node
      if (val > 0.02) {
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(x + 4, y + bh - 3.5, Math.max(2, (bw - 8) * val), 2);
        ctx.globalAlpha = 1;
      }

      ctx.font = n.kind === 'sink'
        ? '700 9px system-ui, -apple-system, sans-serif'
        : '700 9.5px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = val > 0.5 ? '#f8fafc' : 'rgba(220, 232, 244, 0.8)';
      const label = n.label || SOURCE_LABELS[n.sourceType] || n.op || SINK_LABELS[n.sinkType] || n.id;
      ctx.fillText(label, p.x, p.y - 0.5);
    }
  }

  dispose() {
    this._disposed = true;
    this._isOpen = false;
    this._stopLoop();
    if (this._canvas) {
      this._canvas.removeEventListener('click', this._onCanvasClick);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('resize', this._onResize);
    }
    if (this._root && this._root.parentNode) {
      this._root.parentNode.removeChild(this._root);
    }
    this._root = null;
    this._canvas = null;
    this._ctx = null;
    this._presetButtons.clear();
    this._hydraBarFills.length = 0;
    this._hydraBarVals.length = 0;
    this._hitNodes.length = 0;
  }
}
