/**
 * EDEN // HYDRA — Destroy Mode Audio Engine
 * Layers CC0 `plinkfx` Web Audio presets safely with custom heavy procedural
 * Web Audio DSP (waveshaper distortion, sub-bass punch, filtered noise bursts,
 * sawtooth chainsaw buzz) and master compression/throttling so rapid combat
 * never clips.
 */

import {
  context as plinkContext,
  muted as plinkMuted,
  play as plinkPlay,
  preload as plinkPreload,
  stopAll as plinkStopAll,
  unlockAudio as plinkUnlockAudio,
  volume as plinkVolume,
} from 'plinkfx/core';
import {
  axeChop,
  chargeUp,
  crateBreak,
  creatureHurt,
  debris,
  engineRev,
  engineStart,
  explosion,
  explosionBig,
  explosionDistant,
  explosionSmall,
  fireball,
  fireCrackle,
  flamethrower,
  hitHeavy,
  laserHeavy,
  machineGun,
  missile,
  plasma,
  railgun,
  rockCrumble,
  shockwave,
  shotgun,
  siren,
  squish,
  swordHit,
  thud,
  thunderCrack,
  zap,
} from 'plinkfx/sounds';

const SOUND_PRESETS = Object.freeze({
  'axe-chop': axeChop,
  'charge-up': chargeUp,
  'crate-break': crateBreak,
  'creature-hurt': creatureHurt,
  debris,
  'engine-rev': engineRev,
  'engine-start': engineStart,
  explosion,
  'explosion-big': explosionBig,
  'explosion-distant': explosionDistant,
  'explosion-small': explosionSmall,
  fireball,
  'fire-crackle': fireCrackle,
  flamethrower,
  'hit-heavy': hitHeavy,
  'laser-heavy': laserHeavy,
  'machine-gun': machineGun,
  missile,
  plasma,
  railgun,
  'rock-crumble': rockCrumble,
  shockwave,
  shotgun,
  siren,
  squish,
  'sword-hit': swordHit,
  thud,
  'thunder-crack': thunderCrack,
  zap,
});

const PRELOAD_PRESETS = [
  'shotgun',
  'machine-gun',
  'railgun',
  'missile',
  'explosion',
  'explosion-big',
  'explosion-small',
  'flamethrower',
  'plasma',
  'shockwave',
  'hit-heavy',
  'rock-crumble',
  'crate-break',
  'squish',
];

const SOUND_THROTTLE_MS = Object.freeze({
  chainsaw_slash: 72,
  chainsaw_rev: 180,
  gravity_slam: 160,
  shotgun: 110,
  dragons_breath: 130,
  minigun_spin: 120,
  minigun_shot: 48,
  railgun: 140,
  railgun_overcharge: 220,
  rocket_fire: 120,
  rocket_explode: 95,
  cluster_bomb: 75,
  flamethrower: 68,
  napalm_splash: 110,
  plasma_beam: 62,
  singularity_open: 260,
  singularity_implode: 260,
  nuke_launch: 320,
  nuke_detonate: 450,
  orbital_lock: 260,
  orbital_beam: 300,
  gib_splat: 52,
  wood_shatter: 65,
  stone_collapse: 85,
  planet_crack: 280,
});

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return n < min ? min : n > max ? max : n;
}

function makeDistortionCurve(amount = 24) {
  const samples = 512;
  const curve = new Float32Array(samples);
  const k = Math.max(1, amount);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function makeSoftClipCurve(drive = 1.15, ceiling = 0.96) {
  const samples = 512;
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = (Math.tanh(x * drive) / norm) * ceiling;
  }
  return curve;
}

const GESTURE_EVENTS = ['pointerdown', 'keydown', 'touchend'];

export class DestroyAudioEngine {
  /**
   * @param {object} [opts]
   * @param {() => number} [opts.getMasterVolume]
   * @param {() => boolean} [opts.isEnabled]
   */
  constructor({ getMasterVolume, isEnabled } = {}) {
    this._getMasterVolume = typeof getMasterVolume === 'function' ? getMasterVolume : () => 0.85;
    this._isEnabled = typeof isEnabled === 'function' ? isEnabled : () => true;
    this._enabled = true;
    this._masterVolume = 0.85;
    this._ctx = null;
    this._ownsCtx = false;
    this._masterGain = null;
    this._compressor = null;
    this._softClipper = null;
    this._noiseBuffer = null;
    this._crackleBuffer = null;
    this._softClipCurve = makeDistortionCurve(18);
    this._hardClipCurve = makeDistortionCurve(52);
    this._masterClipCurve = makeSoftClipCurve(1.2, 0.95);
    this._lastPlayMs = new Map();
    this._activeSources = new Set();
    this._preloaded = false;
    this._unlocked = false;
    this._plinkUnlockArmed = false;
    this._boundGestureUnlock = null;
    this._armGestureUnlock();
  }

  _armGestureUnlock() {
    if (this._boundGestureUnlock || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }
    this._boundGestureUnlock = () => {
      this._removeGestureUnlock();
      this.unlock();
    };
    for (const ev of GESTURE_EVENTS) {
      window.addEventListener(ev, this._boundGestureUnlock, { capture: true, passive: true });
    }
  }

  _removeGestureUnlock() {
    if (!this._boundGestureUnlock || typeof window === 'undefined' || typeof window.removeEventListener !== 'function') {
      return;
    }
    for (const ev of GESTURE_EVENTS) {
      window.removeEventListener(ev, this._boundGestureUnlock, { capture: true });
    }
    this._boundGestureUnlock = null;
  }

  _effectiveEnabled() {
    if (!this._enabled) return false;
    try {
      return Boolean(this._isEnabled());
    } catch {
      return true;
    }
  }

  _effectiveVolume() {
    let ext = 1;
    try {
      const v = this._getMasterVolume();
      if (Number.isFinite(v)) ext = clamp(v, 0, 1);
    } catch {
      ext = 1;
    }
    return clamp(this._masterVolume * ext, 0, 1);
  }

  _ensureContext() {
    if (this._ctx && this._masterGain) {
      this._syncGain();
      return this._ctx;
    }

    let ctx = null;
    let owns = false;
    try {
      if (typeof plinkContext === 'function') {
        ctx = plinkContext();
      }
    } catch {
      ctx = null;
    }

    if (!ctx && typeof window !== 'undefined') {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) {
        try {
          ctx = new AudioCtor();
          owns = true;
        } catch {
          ctx = null;
        }
      }
    }

    if (!ctx) return null;

    this._ctx = ctx;
    this._ownsCtx = owns;

    try {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 16;
      comp.ratio.value = 10;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;

      const softClip = typeof ctx.createWaveShaper === 'function' ? ctx.createWaveShaper() : null;
      if (softClip) {
        softClip.curve = this._masterClipCurve;
        softClip.oversample = '2x';
      }

      const gain = ctx.createGain();
      gain.gain.value = this._effectiveEnabled() ? this._effectiveVolume() : 0;

      if (softClip) {
        comp.connect(softClip);
        softClip.connect(gain);
      } else {
        comp.connect(gain);
      }
      gain.connect(ctx.destination);

      this._compressor = comp;
      this._softClipper = softClip;
      this._masterGain = gain;
    } catch {
      this._compressor = null;
      this._softClipper = null;
      this._masterGain = null;
    }

    this._ensureNoiseBuffers(ctx);
    return ctx;
  }

  _ensureNoiseBuffers(ctx) {
    if (!ctx) return;
    if (!this._noiseBuffer) {
      try {
        const len = Math.floor(ctx.sampleRate * 1.5);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this._noiseBuffer = buf;
      } catch {
        this._noiseBuffer = null;
      }
    }
    if (!this._crackleBuffer) {
      try {
        const len = Math.floor(ctx.sampleRate * 1.5);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.92 * b0 + white * 0.18;
          b1 = 0.72 * b1 + white * 0.28;
          const spike = Math.random() < 0.015 ? (Math.random() * 2 - 1) * 1.6 : 0;
          data[i] = clamp(b0 + b1 + spike, -1, 1);
        }
        this._crackleBuffer = buf;
      } catch {
        this._crackleBuffer = null;
      }
    }
  }

  _syncGain() {
    const vol = this._effectiveEnabled() ? this._effectiveVolume() : 0;
    if (this._masterGain && this._ctx) {
      try {
        this._masterGain.gain.setTargetAtTime(vol, this._ctx.currentTime, 0.012);
      } catch {
        this._masterGain.gain.value = vol;
      }
    }
    try {
      if (typeof plinkVolume === 'function') plinkVolume(this._effectiveVolume());
      if (typeof plinkMuted === 'function') plinkMuted(!this._effectiveEnabled());
    } catch {
      // Ignore plinkfx volume/mute issues in non-browser contexts
    }
  }

  unlock() {
    this._unlocked = true;
    this._removeGestureUnlock();
    if (!this._plinkUnlockArmed) {
      this._plinkUnlockArmed = true;
      try {
        if (typeof plinkUnlockAudio === 'function') plinkUnlockAudio();
      } catch {
        // Ignore
      }
    }
    const ctx = this._ensureContext();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    this._syncGain();

    if (!this._preloaded && typeof window !== 'undefined') {
      this._preloaded = true;
      try {
        if (typeof plinkPreload === 'function') {
          const defs = PRELOAD_PRESETS.map((id) => SOUND_PRESETS[id]).filter(Boolean);
          if (defs.length > 0) {
            Promise.resolve(plinkPreload(defs, 2)).catch(() => {});
          }
        }
      } catch {
        // Ignore preload failure
      }
    }
  }

  setEnabled(bool) {
    this._enabled = Boolean(bool);
    this._syncGain();
  }

  setMasterVolume(v) {
    this._masterVolume = clamp(v, 0, 1);
    this._syncGain();
  }

  stopAll() {
    try {
      if (typeof plinkStopAll === 'function') plinkStopAll();
    } catch {
      // Ignore
    }
    for (const stopFn of Array.from(this._activeSources)) {
      try {
        stopFn();
      } catch {
        // Ignore
      }
    }
    this._activeSources.clear();
  }

  dispose() {
    this._removeGestureUnlock();
    this.stopAll();
    this._lastPlayMs.clear();
    if (this._masterGain) {
      try {
        this._masterGain.disconnect();
      } catch {
        // Ignore
      }
      this._masterGain = null;
    }
    if (this._softClipper) {
      try {
        this._softClipper.disconnect();
      } catch {
        // Ignore
      }
      this._softClipper = null;
    }
    if (this._compressor) {
      try {
        this._compressor.disconnect();
      } catch {
        // Ignore
      }
      this._compressor = null;
    }
    if (this._ctx && this._ownsCtx && typeof this._ctx.close === 'function') {
      try {
        Promise.resolve(this._ctx.close()).catch(() => {});
      } catch {
        // Ignore
      }
    }
    this._ctx = null;
    this._ownsCtx = false;
    this._noiseBuffer = null;
    this._crackleBuffer = null;
  }

  _canPlay(id) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const minGap = SOUND_THROTTLE_MS[id] ?? 45;
    const prev = this._lastPlayMs.get(id) ?? -Infinity;
    if (now - prev < minGap) return false;
    this._lastPlayMs.set(id, now);
    return true;
  }

  _disconnectNodes(nodes) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!n) continue;
      try {
        n.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    }
  }

  _makeOutChain(ctx, pan = 0, drive = 0) {
    const dst = this._compressor || this._softClipper || this._masterGain || ctx.destination;
    let node = dst;
    const owned = [];

    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      panner.connect(node);
      owned.push(panner);
      node = panner;
    }

    if (drive > 0 && typeof ctx.createWaveShaper === 'function') {
      const shaper = ctx.createWaveShaper();
      shaper.curve = drive > 0.6 ? this._hardClipCurve : this._softClipCurve;
      shaper.oversample = '2x';
      shaper.connect(node);
      owned.push(shaper);
      node = shaper;
    }

    let pending = 0;
    let finalized = false;
    const maybeCleanup = () => {
      if (finalized && pending <= 0 && owned.length > 0) {
        this._disconnectNodes(owned);
        owned.length = 0;
      }
    };

    return {
      node,
      retain() {
        pending++;
        let released = false;
        return () => {
          if (released) return;
          released = true;
          pending--;
          maybeCleanup();
        };
      },
      finalize() {
        finalized = true;
        maybeCleanup();
      },
    };
  }

  _trackVoice(primarySrc, extraNodes, releaseChain, extraSources = null) {
    let cleaned = false;
    const stopHandle = () => {
      try {
        primarySrc.stop();
      } catch {
        // Ignore
      }
      if (extraSources) {
        for (let i = 0; i < extraSources.length; i++) {
          try {
            extraSources[i].stop();
          } catch {
            // Ignore
          }
        }
      }
      cleanup();
    };
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this._activeSources.delete(stopHandle);
      primarySrc.onended = null;
      this._disconnectNodes(extraNodes);
      if (extraSources) this._disconnectNodes(extraSources);
      try {
        primarySrc.disconnect();
      } catch {
        // Ignore
      }
      if (releaseChain) releaseChain();
    };
    this._activeSources.add(stopHandle);
    primarySrc.onended = cleanup;
  }

  _playPlink(preset, { volume = 0.7, rate = 1, pan = 0, cooldown = 0.035, voices = 4 } = {}) {
    const def = SOUND_PRESETS[preset];
    if (!def || typeof plinkPlay !== 'function') return;
    try {
      plinkPlay(def, {
        volume: clamp(volume * this._effectiveVolume(), 0, 1),
        rate: clamp(rate, 0.25, 3.0),
        pan: clamp(pan, -1, 1),
        cooldown,
        voices,
      });
    } catch {
      // Safe fallback when preset missing or Web Audio unavailable
    }
  }

  _subPunch(ctx, chain, { f0 = 135, f1 = 34, dur = 0.24, gain = 0.48, delay = 0, type = 'sine' } = {}) {
    const dst = chain.node || chain;
    const release = typeof chain.retain === 'function' ? chain.retain() : null;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(clamp(gain, 0.001, 1.0), t + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(amp);
    amp.connect(dst);
    this._trackVoice(osc, [amp], release);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noiseBurst(
    ctx,
    chain,
    {
      dur = 0.22,
      filterType = 'bandpass',
      freq = 900,
      endFreq = 260,
      q = 1.2,
      gain = 0.3,
      delay = 0,
      crackle = false,
      attack = 0.005,
    } = {},
  ) {
    const buf = crackle ? this._crackleBuffer || this._noiseBuffer : this._noiseBuffer;
    if (!buf) return;
    const dst = chain.node || chain;
    const release = typeof chain.retain === 'function' ? chain.retain() : null;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freq), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    filter.Q.value = q;

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(clamp(gain, 0.001, 1.0), t + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(dst);
    this._trackVoice(src, [filter, amp], release);
    const needsLoop = dur > buf.duration - 0.05;
    if (needsLoop) src.loop = true;
    const offset = needsLoop
      ? Math.random() * Math.max(0, buf.duration * 0.5)
      : Math.random() * Math.max(0, buf.duration - dur - 0.05);
    src.start(t, offset);
    src.stop(t + dur + 0.03);
  }

  _chainsawBuzz(ctx, chain, { baseFreq = 66, endFreq = 112, modFreq = 24, dur = 0.2, gain = 0.28 } = {}) {
    const dst = chain.node || chain;
    const release = typeof chain.retain === 'function' ? chain.retain() : null;
    const t = ctx.currentTime;
    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(baseFreq, t);
    carrier.frequency.linearRampToValueAtTime(endFreq, t + dur * 0.45);
    carrier.frequency.linearRampToValueAtTime(baseFreq * 0.85, t + dur);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(modFreq, t);
    lfoGain.gain.setValueAtTime(baseFreq * 0.34, t);
    lfo.connect(lfoGain);
    lfoGain.connect(carrier.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980, t);
    filter.Q.value = 1.9;

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(gain, t + 0.014);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    carrier.connect(filter);
    filter.connect(amp);
    amp.connect(dst);
    this._trackVoice(carrier, [lfoGain, filter, amp], release, [lfo]);

    lfo.start(t);
    carrier.start(t);
    lfo.stop(t + dur + 0.02);
    carrier.stop(t + dur + 0.02);
  }

  _sweepTone(ctx, chain, { type = 'sawtooth', f0 = 900, f1 = 180, dur = 0.25, gain = 0.2, delay = 0 } = {}) {
    const dst = chain.node || chain;
    const release = typeof chain.retain === 'function' ? chain.retain() : null;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(gain, t + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(amp);
    amp.connect(dst);
    this._trackVoice(osc, [amp], release);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /**
   * Play a combat / destruction SFX by ID.
   * @param {string} id
   * @param {{ intensity?: number, pan?: number, pitch?: number }} [opts]
   */
  play(id, { intensity = 1, pan = 0, pitch = 1 } = {}) {
    if (!this._effectiveEnabled()) return;
    if (!this._canPlay(id)) return;

    const int = clamp(intensity, 0.1, 2.0);
    const p = clamp(pitch, 0.45, 2.0);
    const panClamped = clamp(pan, -1, 1);

    const ctx = this._ensureContext();
    if (!ctx) {
      this._fallbackPlinkOnly(id, int, panClamped, p);
      return;
    }

    if (ctx.state === 'suspended' && this._unlocked && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }

    let dst = null;
    try {
      switch (id) {
        case 'chainsaw_slash': {
          this._playPlink('axe-chop', { volume: 0.42 * int, rate: 0.9 * p, pan: panClamped, cooldown: 0.05 });
          this._playPlink('sword-hit', { volume: 0.25 * int, rate: 1.05 * p, pan: panClamped, cooldown: 0.05 });
          dst = this._makeOutChain(ctx, panClamped, 0.85);
          this._chainsawBuzz(ctx, dst, { baseFreq: 72 * p, endFreq: 132 * p, modFreq: 31, dur: 0.16, gain: 0.24 * int });
          this._noiseBurst(ctx, dst, { dur: 0.12, filterType: 'highpass', freq: 1400, endFreq: 550, q: 1.0, gain: 0.16 * int });
          break;
        }
        case 'chainsaw_rev': {
          this._playPlink('engine-rev', { volume: 0.5 * int, rate: 1.1 * p, pan: panClamped, cooldown: 0.12 });
          dst = this._makeOutChain(ctx, panClamped, 0.75);
          this._chainsawBuzz(ctx, dst, { baseFreq: 54 * p, endFreq: 148 * p, modFreq: 22, dur: 0.36, gain: 0.25 * int });
          break;
        }
        case 'gravity_slam': {
          this._playPlink('shockwave', { volume: 0.78 * int, rate: 0.78 * p, pan: panClamped });
          this._playPlink('hit-heavy', { volume: 0.72 * int, rate: 0.7 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.8);
          this._subPunch(ctx, dst, { f0: 160 * p, f1: 24, dur: 0.52, gain: 0.72 * int });
          this._noiseBurst(ctx, dst, { dur: 0.42, filterType: 'lowpass', freq: 1100, endFreq: 110, q: 2.1, gain: 0.4 * int, crackle: true });
          break;
        }
        case 'shotgun': {
          this._playPlink('shotgun', { volume: 0.82 * int, rate: 0.92 * p, pan: panClamped });
          this._playPlink('thud', { volume: 0.45 * int, rate: 0.8 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.9);
          this._subPunch(ctx, dst, { f0: 155 * p, f1: 36, dur: 0.21, gain: 0.62 * int });
          this._noiseBurst(ctx, dst, { dur: 0.24, filterType: 'bandpass', freq: 1350, endFreq: 260, q: 0.8, gain: 0.48 * int, crackle: true });
          break;
        }
        case 'dragons_breath': {
          this._playPlink('shotgun', { volume: 0.74 * int, rate: 0.78 * p, pan: panClamped });
          this._playPlink('fireball', { volume: 0.68 * int, rate: 1.05 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.85);
          this._subPunch(ctx, dst, { f0: 140 * p, f1: 32, dur: 0.28, gain: 0.58 * int });
          this._noiseBurst(ctx, dst, { dur: 0.34, filterType: 'bandpass', freq: 1800, endFreq: 320, q: 0.9, gain: 0.44 * int, crackle: true });
          break;
        }
        case 'minigun_spin': {
          this._playPlink('engine-start', { volume: 0.35 * int, rate: 1.45 * p, pan: panClamped, cooldown: 0.1 });
          dst = this._makeOutChain(ctx, panClamped, 0.25);
          this._sweepTone(ctx, dst, { type: 'sawtooth', f0: 120 * p, f1: 320 * p, dur: 0.16, gain: 0.12 * int });
          break;
        }
        case 'minigun_shot': {
          this._playPlink('machine-gun', { volume: 0.44 * int, rate: (0.94 + Math.random() * 0.14) * p, pan: panClamped, cooldown: 0.03, voices: 3 });
          dst = this._makeOutChain(ctx, panClamped, 0.75);
          this._subPunch(ctx, dst, { f0: 180 * p, f1: 58, dur: 0.065, gain: 0.28 * int });
          this._noiseBurst(ctx, dst, { dur: 0.06, filterType: 'bandpass', freq: 2200, endFreq: 680, q: 1.1, gain: 0.2 * int });
          break;
        }
        case 'railgun': {
          this._playPlink('railgun', { volume: 0.85 * int, rate: 0.96 * p, pan: panClamped });
          this._playPlink('laser-heavy', { volume: 0.52 * int, rate: 1.15 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.82);
          this._subPunch(ctx, dst, { f0: 210 * p, f1: 32, dur: 0.34, gain: 0.62 * int });
          this._sweepTone(ctx, dst, { type: 'sawtooth', f0: 2400 * p, f1: 95, dur: 0.3, gain: 0.24 * int });
          this._noiseBurst(ctx, dst, { dur: 0.22, filterType: 'highpass', freq: 1800, endFreq: 420, q: 1.3, gain: 0.28 * int });
          break;
        }
        case 'railgun_overcharge': {
          this._playPlink('railgun', { volume: 0.95 * int, rate: 0.7 * p, pan: panClamped });
          this._playPlink('thunder-crack', { volume: 0.7 * int, rate: 0.88 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.95);
          this._subPunch(ctx, dst, { f0: 190 * p, f1: 22, dur: 0.62, gain: 0.78 * int });
          this._sweepTone(ctx, dst, { type: 'sawtooth', f0: 3200 * p, f1: 58, dur: 0.56, gain: 0.3 * int });
          this._noiseBurst(ctx, dst, { dur: 0.48, filterType: 'bandpass', freq: 2400, endFreq: 180, q: 0.9, gain: 0.42 * int, crackle: true });
          break;
        }
        case 'rocket_fire': {
          this._playPlink('missile', { volume: 0.74 * int, rate: 0.95 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.5);
          this._subPunch(ctx, dst, { f0: 120 * p, f1: 42, dur: 0.22, gain: 0.45 * int });
          this._noiseBurst(ctx, dst, { dur: 0.42, filterType: 'bandpass', freq: 720, endFreq: 210, q: 1.4, gain: 0.3 * int });
          break;
        }
        case 'rocket_explode': {
          this._playPlink('explosion-big', { volume: 0.82 * int, rate: 0.88 * p, pan: panClamped });
          this._playPlink('debris', { volume: 0.45 * int, rate: 0.92 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.85);
          this._subPunch(ctx, dst, { f0: 118 * p, f1: 22, dur: 0.58, gain: 0.75 * int });
          this._noiseBurst(ctx, dst, { dur: 0.65, filterType: 'lowpass', freq: 1450, endFreq: 95, q: 0.9, gain: 0.48 * int, crackle: true });
          break;
        }
        case 'cluster_bomb': {
          this._playPlink('explosion', { volume: 0.62 * int, rate: (0.85 + Math.random() * 0.35) * p, pan: panClamped, cooldown: 0.04 });
          this._playPlink('explosion-small', { volume: 0.42 * int, rate: 1.2 * p, pan: panClamped, cooldown: 0.04 });
          dst = this._makeOutChain(ctx, panClamped, 0.7);
          this._subPunch(ctx, dst, { f0: 135 * p, f1: 28, dur: 0.32, gain: 0.5 * int });
          this._noiseBurst(ctx, dst, { dur: 0.28, filterType: 'lowpass', freq: 1200, endFreq: 140, q: 1.0, gain: 0.34 * int, crackle: true });
          break;
        }
        case 'flamethrower': {
          this._playPlink('flamethrower', { volume: 0.36 * int, rate: (0.9 + Math.random() * 0.22) * p, pan: panClamped, cooldown: 0.04, voices: 2 });
          dst = this._makeOutChain(ctx, panClamped, 0.32);
          this._noiseBurst(ctx, dst, { dur: 0.16, filterType: 'bandpass', freq: 620, endFreq: 260, q: 1.1, gain: 0.24 * int, crackle: true });
          break;
        }
        case 'napalm_splash': {
          this._playPlink('fireball', { volume: 0.68 * int, rate: 0.86 * p, pan: panClamped });
          this._playPlink('fire-crackle', { volume: 0.55 * int, rate: 1.0 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.65);
          this._subPunch(ctx, dst, { f0: 95 * p, f1: 28, dur: 0.32, gain: 0.46 * int });
          this._noiseBurst(ctx, dst, { dur: 0.46, filterType: 'bandpass', freq: 920, endFreq: 220, q: 1.3, gain: 0.38 * int, crackle: true });
          break;
        }
        case 'plasma_beam': {
          this._playPlink('plasma', { volume: 0.42 * int, rate: (0.95 + Math.random() * 0.12) * p, pan: panClamped, cooldown: 0.03, voices: 3 });
          this._playPlink('zap', { volume: 0.24 * int, rate: 1.2 * p, pan: panClamped, cooldown: 0.03 });
          dst = this._makeOutChain(ctx, panClamped, 0.5);
          this._sweepTone(ctx, dst, { type: 'triangle', f0: 680 * p, f1: 240 * p, dur: 0.09, gain: 0.16 * int });
          break;
        }
        case 'singularity_open': {
          this._playPlink('shockwave', { volume: 0.72 * int, rate: 0.52 * p, pan: panClamped });
          this._playPlink('charge-up', { volume: 0.5 * int, rate: 0.62 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.55);
          this._sweepTone(ctx, dst, { type: 'sine', f0: 210 * p, f1: 42, dur: 0.78, gain: 0.44 * int });
          this._sweepTone(ctx, dst, { type: 'triangle', f0: 840 * p, f1: 110, dur: 0.7, gain: 0.18 * int });
          this._noiseBurst(ctx, dst, { dur: 0.62, filterType: 'bandpass', freq: 420, endFreq: 95, q: 3.2, gain: 0.26 * int });
          break;
        }
        case 'singularity_implode': {
          this._playPlink('explosion-big', { volume: 0.9 * int, rate: 0.64 * p, pan: panClamped });
          this._playPlink('thunder-crack', { volume: 0.62 * int, rate: 0.72 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.95);
          this._sweepTone(ctx, dst, { type: 'sine', f0: 36, f1: 260 * p, dur: 0.14, gain: 0.36 * int });
          this._subPunch(ctx, dst, { f0: 200 * p, f1: 19, dur: 0.82, gain: 0.85 * int, delay: 0.11 });
          this._noiseBurst(ctx, dst, { dur: 0.72, filterType: 'lowpass', freq: 1900, endFreq: 75, q: 1.1, gain: 0.52 * int, delay: 0.11, crackle: true });
          break;
        }
        case 'nuke_launch': {
          this._playPlink('siren', { volume: 0.45 * int, rate: 0.92 * p, pan: panClamped });
          this._playPlink('missile', { volume: 0.72 * int, rate: 0.74 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.45);
          this._sweepTone(ctx, dst, { type: 'sawtooth', f0: 380 * p, f1: 95, dur: 0.55, gain: 0.18 * int });
          break;
        }
        case 'nuke_detonate': {
          this._playPlink('explosion-big', { volume: 1.0 * int, rate: 0.52 * p, pan: panClamped });
          this._playPlink('explosion-distant', { volume: 0.85 * int, rate: 0.62 * p, pan: panClamped });
          this._playPlink('thunder-crack', { volume: 0.75 * int, rate: 0.6 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.98);
          this._subPunch(ctx, dst, { f0: 145 * p, f1: 18, dur: 1.15, gain: 0.92 * int });
          this._noiseBurst(ctx, dst, { dur: 1.2, filterType: 'lowpass', freq: 2200, endFreq: 70, q: 0.85, gain: 0.6 * int, crackle: true });
          this._noiseBurst(ctx, dst, { dur: 0.9, filterType: 'bandpass', freq: 380, endFreq: 85, q: 1.6, gain: 0.35 * int, delay: 0.18 });
          break;
        }
        case 'orbital_lock': {
          this._playPlink('siren', { volume: 0.4 * int, rate: 1.35 * p, pan: panClamped });
          this._playPlink('charge-up', { volume: 0.55 * int, rate: 1.0 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.3);
          this._sweepTone(ctx, dst, { type: 'triangle', f0: 320 * p, f1: 1280 * p, dur: 0.45, gain: 0.18 * int });
          break;
        }
        case 'orbital_beam': {
          this._playPlink('laser-heavy', { volume: 0.95 * int, rate: 0.58 * p, pan: panClamped });
          this._playPlink('thunder-crack', { volume: 0.82 * int, rate: 0.75 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.92);
          this._subPunch(ctx, dst, { f0: 180 * p, f1: 22, dur: 0.92, gain: 0.82 * int });
          this._sweepTone(ctx, dst, { type: 'sawtooth', f0: 1400 * p, f1: 72, dur: 0.85, gain: 0.28 * int });
          this._noiseBurst(ctx, dst, { dur: 0.82, filterType: 'bandpass', freq: 1650, endFreq: 190, q: 1.0, gain: 0.42 * int, crackle: true });
          break;
        }
        case 'gib_splat': {
          this._playPlink('squish', { volume: 0.58 * int, rate: (0.85 + Math.random() * 0.35) * p, pan: panClamped, cooldown: 0.04, voices: 3 });
          this._playPlink('creature-hurt', { volume: 0.26 * int, rate: (0.9 + Math.random() * 0.2) * p, pan: panClamped, cooldown: 0.06, voices: 2 });
          dst = this._makeOutChain(ctx, panClamped, 0.35);
          this._noiseBurst(ctx, dst, { dur: 0.14, filterType: 'bandpass', freq: 520, endFreq: 170, q: 2.2, gain: 0.24 * int });
          break;
        }
        case 'wood_shatter': {
          this._playPlink('crate-break', { volume: 0.72 * int, rate: (0.9 + Math.random() * 0.25) * p, pan: panClamped, cooldown: 0.04 });
          this._playPlink('debris', { volume: 0.38 * int, rate: 1.1 * p, pan: panClamped, cooldown: 0.05 });
          dst = this._makeOutChain(ctx, panClamped, 0.3);
          this._noiseBurst(ctx, dst, { dur: 0.2, filterType: 'bandpass', freq: 1150, endFreq: 340, q: 1.4, gain: 0.24 * int, crackle: true });
          break;
        }
        case 'stone_collapse': {
          this._playPlink('rock-crumble', { volume: 0.78 * int, rate: (0.82 + Math.random() * 0.2) * p, pan: panClamped, cooldown: 0.05 });
          this._playPlink('thud', { volume: 0.55 * int, rate: 0.65 * p, pan: panClamped, cooldown: 0.06 });
          dst = this._makeOutChain(ctx, panClamped, 0.45);
          this._subPunch(ctx, dst, { f0: 96 * p, f1: 28, dur: 0.38, gain: 0.48 * int });
          this._noiseBurst(ctx, dst, { dur: 0.44, filterType: 'lowpass', freq: 680, endFreq: 110, q: 1.1, gain: 0.32 * int, crackle: true });
          break;
        }
        case 'planet_crack': {
          this._playPlink('explosion-distant', { volume: 0.8 * int, rate: 0.5 * p, pan: panClamped });
          this._playPlink('rock-crumble', { volume: 0.85 * int, rate: 0.58 * p, pan: panClamped });
          dst = this._makeOutChain(ctx, panClamped, 0.9);
          this._subPunch(ctx, dst, { f0: 84 * p, f1: 18, dur: 1.05, gain: 0.82 * int });
          this._noiseBurst(ctx, dst, { dur: 1.0, filterType: 'lowpass', freq: 520, endFreq: 68, q: 1.3, gain: 0.46 * int, crackle: true });
          break;
        }
        default: {
          this._playPlink('hit-heavy', { volume: 0.45 * int, rate: p, pan: panClamped });
          break;
        }
      }
    } catch {
      this._fallbackPlinkOnly(id, int, panClamped, p);
    } finally {
      if (dst && typeof dst.finalize === 'function') dst.finalize();
    }
  }

  _fallbackPlinkOnly(id, int, pan, p) {
    const map = {
      chainsaw_slash: 'axe-chop',
      chainsaw_rev: 'engine-rev',
      gravity_slam: 'shockwave',
      shotgun: 'shotgun',
      dragons_breath: 'fireball',
      minigun_spin: 'engine-start',
      minigun_shot: 'machine-gun',
      railgun: 'railgun',
      railgun_overcharge: 'thunder-crack',
      rocket_fire: 'missile',
      rocket_explode: 'explosion-big',
      cluster_bomb: 'explosion',
      flamethrower: 'flamethrower',
      napalm_splash: 'fire-crackle',
      plasma_beam: 'plasma',
      singularity_open: 'shockwave',
      singularity_implode: 'explosion-big',
      nuke_launch: 'siren',
      nuke_detonate: 'explosion-big',
      orbital_lock: 'siren',
      orbital_beam: 'laser-heavy',
      gib_splat: 'squish',
      wood_shatter: 'crate-break',
      stone_collapse: 'rock-crumble',
      planet_crack: 'rock-crumble',
    };
    const preset = map[id] || 'hit-heavy';
    this._playPlink(preset, { volume: 0.65 * int, rate: p, pan });
  }
}
