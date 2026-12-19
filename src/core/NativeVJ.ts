/**
 * NativeVJ — a self-contained, native dual-deck VJ instrument built entirely from
 * Three.js r187 TSL nodes (no WebGLRenderer, no iframe, no legacy runtime, no GLSL strings).
 *
 * RENDERING / INTEGRATION
 *   const vj = new NativeVJ();
 *   vj.setViewport(width / height);                       // on init + resize
 *   // every frame:
 *   vj.update(dtSeconds, timeSeconds);
 *   renderer.render(vj.scene, vj.camera);                 // direct, like VisualLab
 *   // or through the existing post pipeline:
 *   //   const scenePass = pass(vj.scene, vj.camera);
 *   //   const color = scenePass.getTextureNode('output');
 *   //   pipeline.outputNode = color.add(bloom(color, 0.32, 0.5, 0.8));
 *   //   pipeline.render();
 *   // teardown: vj.dispose();
 *
 *   One fullscreen PlaneGeometry(2, 2) + one MeshBasicNodeMaterial whose colorNode mixes
 *   both decks in TSL:  color = mix(deckA(p), deckB(p), crossfade)  ->  FX chain.
 *   scene/camera are ordinary Three objects, so any WebGPURenderer / RenderPipeline works.
 *
 * PUBLIC API
 *   readonly scene: THREE.Scene; readonly camera: THREE.Camera; constructor();
 *   setDeckPreset(deck, index): number        // wraps modulo VJ_PRESETS.length; returns used index
 *   cycleDeckPreset(deck, dir = 1): number    // returns new index
 *   getDeckPreset(deck): number
 *   setCrossfade(v)                           // 0 = deck A only, 1 = deck B only (clamped)
 *   setSpeed(v)                               // deck-clock multiplier 0..4 (default 1)
 *   setHue(deg)                               // global palette rotation, degrees, wraps
 *   setViewport(aspect)                       // width / height, default 16 / 9 (clamped 0.1..10)
 *   setPointer(nx, ny)                        // -1..1, smoothed in update(); steers decks + effects
 *   setAudio({bass, mid, high, kick, level})  // >= 0, typically 0..1; smoothed in update()
 *   pulseFx(index, strength = 1)              // short additive pulse (1..0), decays in update()
 *   setFxAmount(index, amount)                // continuous FX amount 0..1
 *   update(dt, time)                          // call once per frame before rendering
 *   dispose()                                 // final: frees geometry/material, detaches mesh
 *
 * CLOCKS (update(dt, time))
 *   `time` is a monotonically increasing wall clock in seconds (strobe / glitch flicker).
 *   Deck motion uses an internal clock that integrates dt * speed, seeded from the first
 *   `time`. While the Freeze pad is active that clock is held (partially, by FX amount).
 *   dt is clamped to 0..0.25 s; a dt of 0 renders a still frame.
 *
 * DECK PRESETS (VJ_PRESETS, both decks can use any of them)
 *   0 Plasma · 1 Tunnel · 2 Kaleido · 3 Liquid · 4 Starfield · 5 Grid · 6 Vortex · 7 Ripple
 *   Defaults: A = 0 Plasma, B = 1 Tunnel, crossfade = 0.
 *   Changing a preset rebuilds the TSL colorNode / material (like VisualLab does), so the
 *   next render recompiles one pipeline: switch on the beat, not every frame.
 *
 * FX PADS (VJ_FX, effective = clamp(amount + pulse, 0, 1))
 *   0 Strobe  · 1 Glitch · 2 Chroma · 3 Freeze · 4 Kaleido · 5 Zoom(roll) · 6 Invert · 7 Flare
 *   pulses decay as exp(-5.5 * dt) (~0.13 s half-life); amounts are persistent until changed.
 *   Audio drives every deck (bass/mid/high/kick/level change geometry, palette, glow and gain).
 */
import * as THREE from 'three/webgpu';
import {
  abs,
  atan,
  clamp,
  cos,
  exp,
  float,
  floor,
  fract,
  hash,
  length,
  max,
  mix,
  pow,
  rotate,
  sin,
  smoothstep,
  step,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

export type VJDeck = 'A' | 'B';
export interface VJAudio {
  bass: number;
  mid: number;
  high: number;
  kick: number;
  level: number;
}

export const VJ_PRESETS = ['Plasma', 'Tunnel', 'Kaleido', 'Liquid', 'Starfield', 'Grid', 'Vortex', 'Ripple'] as const;
export const VJ_FX = ['Strobe', 'Glitch', 'Chroma', 'Freeze', 'Kaleido', 'Zoom', 'Invert', 'Flare'] as const;
export type VJPresetName = (typeof VJ_PRESETS)[number];
export type VJFxName = (typeof VJ_FX)[number];

const TAU = Math.PI * 2;
const FX_FREEZE = 3;
const PULSE_DECAY = 5.5;
const AUDIO_KEYS: readonly (keyof VJAudio)[] = ['bass', 'mid', 'high', 'kick', 'level'];

interface DeckCtx {
  /** Deck clock: speed-integrated time, held by Freeze. */
  t: F;
  /** Global hue offset in turns (0..1). */
  hue: F;
  /** Smoothed pointer, -1..1. */
  px: V2;
  bass: F;
  mid: F;
  high: F;
  kick: F;
  level: F;
}
type DeckFn = (p: V2, c: DeckCtx) => V3;

/** Cosine palette in turns; c.hue rotates the whole palette without changing luminance. */
function pal(phase: F, c: DeckCtx, gain: F | number = 1): V3 {
  const wave = cos(vec3(phase.add(c.hue)).add(vec3(0, 0.33, 0.67)).mul(TAU));
  return wave.mul(0.5).add(0.5).mul(gain);
}

/** Mirrors the plane into `segments` polar wedges (used by the Kaleido FX pad). */
function kaleidoFold(p: V2, twist: F, segments: number): V2 {
  const r = length(p);
  const a = atan(p.y, p.x);
  const sector = TAU / segments;
  const local = a.sub(floor(a.div(sector).add(0.5)).mul(sector));
  const folded = abs(local).sub(sector * 0.25).add(twist);
  return vec2(cos(folded), sin(folded)).mul(r);
}

// ----------------------------------------------------------------------------- decks

/** 0 — Plasma: interfering sine sheets with a radial beat. */
function deckPlasma(p: V2, c: DeckCtx): V3 {
  const q = p.mul(2.4);
  const t = c.t.mul(0.55);
  const v1 = sin(q.x.mul(1.7).add(t.mul(1.7)).add(c.mid.mul(0.8)));
  const v2 = sin(q.y.mul(1.9).sub(t.mul(1.3)));
  const v3 = sin(q.x.add(q.y).mul(1.4).add(t.mul(0.9)).add(c.kick.mul(1.5)));
  const v4 = sin(length(p).mul(5).sub(t.mul(2)).add(c.bass.mul(1.2))).mul(2);
  const v = sin(v1.add(v2).add(v3).add(v4).add(t.mul(0.6))).mul(0.5).add(0.5);
  const glow = v.mul(v).mul(1.15).add(0.25).mul(c.bass.mul(0.45).add(c.kick.mul(0.5)).add(1));
  return pal(v.mul(0.85).add(t.mul(0.05)), c, glow);
}

/** 1 — Tunnel: polar rings falling inward to a audio-lit core. */
function deckTunnel(p: V2, c: DeckCtx): V3 {
  const t = c.t;
  const r0 = length(p);
  const r = r0.div(max(float(1).sub(c.bass.mul(0.15)), 0.5)).add(0.02);
  const a = atan(p.y, p.x).add(c.mid.mul(0.35));
  const depth = float(1).div(r.add(0.06));
  const ring = sin(depth.mul(2.6).add(t.mul(2.2)).add(sin(a.mul(3).add(t.mul(0.5))).mul(0.55)));
  const bands = pow(abs(ring), 5);
  const spokes = pow(abs(sin(a.mul(6).add(depth.mul(1.2)).sub(t.mul(0.9)))), 9);
  const vignette = smoothstep(0.02, 0.28, r0);
  const col = pal(depth.mul(0.07).add(t.mul(0.03)).add(c.high.mul(0.1)), c, bands.mul(1.4).add(spokes.mul(0.35)).mul(vignette));
  const core = exp(r0.mul(-13));
  return col.add(vec3(1, 0.9, 0.8).mul(core.mul(c.kick.mul(1.6).add(0.25))));
}

/** 2 — Kaleido: six-fold chromatic bloom. */
function deckKaleido(p: V2, c: DeckCtx): V3 {
  const t = c.t;
  const r = length(p);
  const a = atan(p.y, p.x);
  const petals = sin(a.mul(6).add(sin(r.mul(7).sub(t.mul(0.9))).mul(1.25)).add(c.mid.mul(2))).mul(0.5).add(0.5);
  const bloom = pow(petals, 2.2);
  const rings = sin(r.mul(22).sub(t.mul(2.2)).add(petals.mul(3.2))).mul(0.5).add(0.5);
  const pattern = pow(rings, 4);
  const fine = pow(abs(sin(r.mul(44).add(a.mul(18)).sub(t.mul(1.2)))), 16);
  const falloff = exp(r.mul(-2.3));
  const hueMix = sin(a.mul(3).add(r.mul(6)).add(t.mul(0.35))).mul(0.25).add(0.5);
  const tint = pal(hueMix.add(c.bass.mul(0.12)).add(t.mul(0.02)), c);
  const col = tint.mul(bloom.mul(pattern).mul(falloff).mul(c.kick.mul(0.8).add(2.3)));
  const sheen = pal(hueMix.add(0.4), c).mul(petals).mul(falloff).mul(0.22);
  const glint = vec3(0.9, 0.95, 1).mul(fine.mul(petals).mul(falloff).mul(c.high.mul(1.4).add(1.1)));
  return col.add(sheen).add(glint).add(vec3(1).mul(exp(r.mul(-8)).mul(c.kick.mul(1.2).add(0.25))));
}

/** 3 — Liquid: domain-warped marbling with pearlescent ridges. */
function deckLiquid(p: V2, c: DeckCtx): V3 {
  const t = c.t;
  const w = c.bass.mul(0.7).add(1);
  const q = p.mul(1.7);
  const q1 = q.add(vec2(sin(q.y.mul(3.1).add(t.mul(0.8))), cos(q.x.mul(2.7).sub(t.mul(0.65)))).mul(w.mul(0.32)));
  const q2 = q1.add(vec2(sin(q1.y.mul(4.2).sub(t.mul(0.5)).add(c.mid.mul(2))), cos(q1.x.mul(3.6).add(t.mul(0.4)))).mul(0.22));
  const v = sin(q2.x.mul(2.4).add(t.mul(0.8))).mul(sin(q2.y.mul(3.1).sub(t.mul(0.6)))).mul(0.5).add(0.5);
  const ridge = smoothstep(0.1, 0.95, v);
  const hi = pow(v, 7);
  const contour = pow(abs(sin(q2.x.mul(15).add(q2.y.mul(10)).add(t.mul(0.7)))), 14);
  const body = mix(vec3(0.012, 0.02, 0.05), pal(v.mul(0.7).add(t.mul(0.03)).add(c.level.mul(0.08)), c), ridge);
  return body
    .mul(ridge.mul(0.85).add(0.35))
    .add(vec3(1, 0.97, 0.9).mul(hi.mul(c.high.mul(1.2).add(0.5))))
    .add(pal(v.mul(0.7).add(0.35), c).mul(contour.mul(0.28)));
}

/** 4 — Starfield: three hashed parallax layers over a nebula glow. */
function deckStarfield(p: V2, c: DeckCtx): V3 {
  const t = c.t;
  let col: V3 = vec3(0.008, 0.01, 0.028);
  col = col.add(pal(t.mul(0.03).add(0.15), c).mul(exp(length(p.mul(vec2(1, 1.6))).mul(-3.2)).mul(c.kick.mul(0.45).add(0.18))));
  col = col.add(pal(float(0.65), c).mul(exp(length(p.sub(vec2(0.42, 0.24)).mul(vec2(0.8, 1.5))).mul(-7)).mul(c.level.mul(0.5).add(0.7))).mul(0.1));
  const scales = [7, 13, 23];
  for (let i = 0; i < scales.length; i++) {
    const drift = vec2(sin(t.mul(0.11).add(i * 2.1)), cos(t.mul(0.09).add(i * 1.7))).mul(0.6);
    const q = p.add(drift).mul(scales[i]);
    const f = fract(q).sub(0.5);
    const sx = floor(q).x.add(257);
    const sy = floor(q).y.add(251);
    const h = hash(sx.mul(127.1).add(sy.mul(311.7)).add(i * 19.19 + 2));
    const h2 = hash(sx.mul(269.5).add(sy.mul(183.3)).add(i * 7.7 + 913));
    const dist = length(f);
    const star = exp(dist.mul(dist).mul(h2.mul(180).add(120)).mul(-1));
    const twinkle = sin(t.mul(h.mul(4).add(1.5)).add(h2.mul(50))).mul(0.35).add(0.65);
    const tint = mix(vec3(1), pal(h2.add(t.mul(0.02)), c), 0.7);
    const picked = step(0.68, h);
    col = col.add(tint.mul(star.mul(picked).mul(twinkle).mul(c.high.mul(1.1).add(0.6)).mul(1.35 - i * 0.3)));
  }
  return col;
}

/** 5 — Grid: perspective wireframe floor, striped sun and horizon glow. */
function deckGrid(p: V2, c: DeckCtx): V3 {
  const t = c.t;
  const y = p.y.add(0.12); // horizon at p.y = -0.12
  const below = smoothstep(0, 0.05, y.mul(-1));
  const z = float(1).div(max(y.mul(-1), 0.025));
  const gx = p.x.mul(z).mul(1.5).add(c.px.x.mul(0.8));
  const gz = z.mul(1.4).add(t.mul(2)).add(c.kick.mul(1.2));
  const lineX = float(1).sub(smoothstep(0.015, 0.07, abs(fract(gx).sub(0.5))));
  const lineZ = float(1).sub(smoothstep(0.015, 0.07, abs(fract(gz).sub(0.5))));
  const grid = max(lineX, lineZ).mul(below).mul(exp(z.mul(-0.22)));
  let col: V3 = pal(float(0.58).add(z.mul(0.015)).add(c.high.mul(0.08)), c).mul(c.mid.mul(1.5).add(1.15)).mul(grid).mul(1.5);
  col = col.add(pal(float(0.05), c).mul(exp(abs(y).mul(-38)).mul(c.kick.mul(1.1).add(0.5))));
  const sr = c.kick.mul(0.03).add(0.18);
  const sy = y.sub(0.22);
  const sunMask = float(1).sub(smoothstep(sr.sub(0.012), sr.add(0.012), length(vec2(p.x, sy))));
  const cut = smoothstep(0.35, 0.5, fract(y.mul(38).sub(t.mul(0.5)).add(0.25)));
  const sunCol = mix(pal(float(0.06), c), pal(float(0), c).mul(vec3(1.1, 0.9, 0.6)), smoothstep(sr.mul(-1), sr, sy));
  const sun = sunCol.mul(sunMask).mul(cut.mul(c.kick.mul(0.25).add(0.85))).mul(smoothstep(-0.02, 0.02, y));
  col = col.add(sun.mul(c.high.mul(0.4).add(1.25)));
  const stars = pow(abs(sin(p.x.mul(310).add(sin(p.y.mul(83)))).mul(sin(p.y.mul(271)))), 40);
  return col.add(vec3(0.8, 0.9, 1).mul(stars.mul(smoothstep(0, 0.2, y)).mul(0.8)));
}

/** 6 — Vortex: three twisting spiral blades with sparks. */
function deckVortex(p: V2, c: DeckCtx): V3 {
  const t = c.t;
  const r = length(p).add(0.015);
  const a = atan(p.y, p.x);
  const arms = a.mul(3).add(r.mul(7.5)).sub(t.mul(1.6)).add(c.bass.mul(1)).add(sin(r.mul(9).sub(t.mul(2.2))).mul(0.7));
  const petal = sin(arms).mul(0.5).add(0.5);
  const blade = pow(petal, 3);
  const streak = pow(abs(sin(arms.mul(2).add(r.mul(4)).add(t.mul(0.7)).add(c.mid.mul(1.6)))), 12);
  const fall = exp(r.mul(-2.1));
  const col = pal(float(0.6).sub(r.mul(0.25)).add(t.mul(0.04)).add(c.high.mul(0.1)), c).mul(blade).mul(fall).mul(c.mid.mul(0.8).add(1.6));
  const sparks = pal(float(0.08).add(r.mul(0.6)), c).mul(streak).mul(fall).mul(0.8);
  return col.add(sparks).add(vec3(1, 0.92, 0.8).mul(exp(r.mul(-10)).mul(c.kick.mul(1.8).add(0.4))));
}

/** 7 — Ripple: concentric wave rings around the pointer, with a kick shock-ring. */
function deckRipple(p: V2, c: DeckCtx): V3 {
  const t = c.t;
  const src = p.sub(c.px.mul(vec2(0.5, 0.32)));
  const d = length(src).add(0.01);
  const a = atan(src.y, src.x);
  const w = sin(d.mul(38).sub(t.mul(4.2)).add(sin(d.mul(11).sub(t.mul(1.3))).mul(1.3))).mul(0.5).add(0.5);
  const rings = pow(w, 3).mul(c.mid.mul(0.35).add(1));
  const fall = exp(d.mul(-1.9));
  const caustic = pow(abs(sin(d.mul(52).add(t.mul(1.6)).add(a.mul(8)))), 18);
  const col = pal(w.mul(0.55).add(t.mul(0.035)).add(c.bass.mul(0.1)), c).mul(rings).mul(fall).mul(1.9);
  const thread = pal(float(0.85).add(d.mul(0.22)), c).mul(caustic).mul(fall).mul(c.high.mul(1.6).add(0.55));
  const shockR = c.kick.mul(0.35).add(0.06);
  const shock = exp(abs(d.sub(shockR)).mul(-24)).mul(c.kick);
  return col.add(thread).add(pal(float(0.12).add(d.mul(0.25)), c).mul(shock).mul(0.8));
}

const DECKS: readonly DeckFn[] = [
  deckPlasma,
  deckTunnel,
  deckKaleido,
  deckLiquid,
  deckStarfield,
  deckGrid,
  deckVortex,
  deckRipple,
];

// ----------------------------------------------------------------------------- instrument

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp01(value: number): number {
  return THREE.MathUtils.clamp(finiteOr(value, 0), 0, 1);
}

export class NativeVJ {
  /** Fullscreen scene: add it to any WebGPURenderer render call or RenderPipeline pass. */
  readonly scene = new THREE.Scene();
  /** Orthographic fullscreen camera, identical in spirit to VisualLab's. */
  readonly camera: THREE.Camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly mesh: THREE.Mesh;

  private material: THREE.MeshBasicNodeMaterial | null = null;
  private disposed = false;
  private started = false;
  private clock = 0;
  private wall = 0;
  private speed = 1;
  /** [deck A preset index, deck B preset index] */
  private readonly presetIndex: [number, number] = [0, 1];
  private readonly fxAmount: number[] = VJ_FX.map(() => 0);
  private readonly fxPulse: number[] = VJ_FX.map(() => 0);
  private readonly pointerTarget = new THREE.Vector2(0, 0);
  private readonly audioTarget: VJAudio = { bass: 0, mid: 0, high: 0, kick: 0, level: 0 };
  private readonly audio: VJAudio = { bass: 0, mid: 0, high: 0, kick: 0, level: 0 };

  private readonly uTime = uniform(0);
  private readonly uWall = uniform(0);
  private readonly uHue = uniform(0);
  private readonly uAspect = uniform(16 / 9);
  private readonly uPointer = uniform(new THREE.Vector2(0, 0));
  private readonly uCrossfade = uniform(0);
  private readonly uBass = uniform(0);
  private readonly uMid = uniform(0);
  private readonly uHigh = uniform(0);
  private readonly uKick = uniform(0);
  private readonly uLevel = uniform(0);
  private readonly uFx = VJ_FX.map(() => uniform(0));

  constructor() {
    const material = new THREE.MeshBasicNodeMaterial();
    this.material = material;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.updateMatrix();
    this.scene.add(this.mesh);
    this.rebuild();
  }

  // --------------------------------------------------------------------- parameters

  setDeckPreset(deck: VJDeck, index: number): number {
    const slot = deck === 'A' ? 0 : 1;
    const count = VJ_PRESETS.length;
    const next = ((Math.trunc(finiteOr(index, 0)) % count) + count) % count;
    if (next !== this.presetIndex[slot]) {
      this.presetIndex[slot] = next;
      this.rebuild();
    }
    return next;
  }

  cycleDeckPreset(deck: VJDeck, dir = 1): number {
    const slot = deck === 'A' ? 0 : 1;
    return this.setDeckPreset(deck, this.presetIndex[slot] + Math.trunc(finiteOr(dir, 1)));
  }

  getDeckPreset(deck: VJDeck): number {
    return this.presetIndex[deck === 'A' ? 0 : 1];
  }

  setCrossfade(v: number): void {
    this.uCrossfade.value = clamp01(v);
  }

  setSpeed(v: number): void {
    this.speed = THREE.MathUtils.clamp(finiteOr(v, 1), 0, 4);
  }

  setHue(deg: number): void {
    this.uHue.value = ((((finiteOr(deg, 0) % 360) + 360) % 360) / 360);
  }

  setViewport(aspect: number): void {
    this.uAspect.value = THREE.MathUtils.clamp(finiteOr(aspect, 16 / 9), 0.1, 10);
  }

  setPointer(nx: number, ny: number): void {
    this.pointerTarget.set(THREE.MathUtils.clamp(finiteOr(nx, 0), -1, 1), THREE.MathUtils.clamp(finiteOr(ny, 0), -1, 1));
  }

  setAudio(audio: VJAudio): void {
    for (const key of AUDIO_KEYS) {
      this.audioTarget[key] = THREE.MathUtils.clamp(finiteOr(audio[key], 0), 0, 4);
    }
  }

  /** Fires an FX pad: its amount jumps by `strength` (0..1) and then decays to zero in update(). */
  pulseFx(index: number, strength = 1): void {
    if (!Number.isInteger(index) || index < 0 || index >= VJ_FX.length) return;
    this.fxPulse[index] = Math.max(this.fxPulse[index], clamp01(strength));
  }

  /** Holds an FX pad at a continuous amount (0..1); pulses are layered on top of it. */
  setFxAmount(index: number, amount: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= VJ_FX.length) return;
    this.fxAmount[index] = clamp01(amount);
  }

  // --------------------------------------------------------------------- per-frame

  /**
   * Advances the instrument. `dt` in seconds (clamped 0..0.25), `time` is the wall clock in
   * seconds. On the first call the deck clock is seeded to `time`. Pulses decay here.
   */
  update(dt: number, time: number): void {
    if (this.disposed) return;
    const d = THREE.MathUtils.clamp(finiteOr(dt, 0), 0, 0.25);
    const wall = finiteOr(time, this.wall + d);
    if (!this.started) {
      this.clock = wall;
      this.started = true;
    }
    this.wall = wall;

    // Combine continuous amounts with decaying pulses, then advance the deck clock.
    let freeze = 0;
    for (let i = 0; i < this.uFx.length; i++) {
      const effective = Math.min(1, Math.max(0, this.fxAmount[i] + this.fxPulse[i]));
      this.uFx[i].value = effective;
      if (i === FX_FREEZE) freeze = effective;
    }
    this.clock += d * this.speed * (1 - freeze);
    const decay = Math.exp(-d * PULSE_DECAY);
    for (let i = 0; i < this.fxPulse.length; i++) {
      this.fxPulse[i] = this.fxPulse[i] * decay < 1e-4 ? 0 : this.fxPulse[i] * decay;
    }

    this.uTime.value = this.clock;
    this.uWall.value = this.wall;

    this.uPointer.value.lerp(this.pointerTarget, 1 - Math.exp(-d * 12));

    const k = 1 - Math.exp(-d * 18);
    for (const key of AUDIO_KEYS) this.audio[key] += (this.audioTarget[key] - this.audio[key]) * k;
    this.uBass.value = this.audio.bass;
    this.uMid.value = this.audio.mid;
    this.uHigh.value = this.audio.high;
    this.uKick.value = this.audio.kick;
    this.uLevel.value = this.audio.level;
  }

  /** Releases the fullscreen quad and its node material. The instance is not reusable afterwards. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material?.dispose();
    this.material = null;
  }

  // --------------------------------------------------------------------- shader graph

  private rebuild(): void {
    if (this.disposed) return;
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NativeVJ';
    material.depthTest = false;
    material.depthWrite = false;
    material.toneMapped = true;
    material.colorNode = this.buildColor();
    const old = this.material;
    this.material = material;
    this.mesh.material = material;
    if (old && old !== material) old.dispose();
  }

  /** Full chain: coordinate FX -> two decks + crossfade (+ chroma resample) -> flare -> invert -> strobe. */
  private buildColor(): V3 {
    const c: DeckCtx = {
      t: this.uTime,
      hue: this.uHue,
      px: this.uPointer,
      bass: this.uBass,
      mid: this.uMid,
      high: this.uHigh,
      kick: this.uKick,
      level: this.uLevel,
    };
    const fx = this.uFx;
    const strobe = fx[0];
    const glitch = fx[1];
    const chroma = fx[2];
    const kaleido = fx[4];
    const zoom = fx[5];
    const invert = fx[6];
    const flare = fx[7];

    // Centred, aspect-correct coordinates in p-space (y spans -0.5..0.5).
    const tex = uv();
    const p0 = vec2(tex.x.sub(0.5).mul(this.uAspect), tex.y.sub(0.5));

    // --- coordinate FX: zoom + roll, pointer steering, kaleido fold, glitch slices
    let p: V2 = rotate(p0, zoom.mul(0.32)).mul(float(1).div(max(float(1).sub(zoom.mul(0.62)), 0.08)));
    p = p.add(vec2(this.uPointer.x.mul(0.3), this.uPointer.y.mul(0.24)));
    p = mix(p, kaleidoFold(p, this.uTime.mul(0.15), 6), kaleido);
    const row = floor(p.y.mul(22).add(this.uWall.mul(1.3)));
    const tick = floor(this.uWall.mul(11));
    const slice = hash(row.add(1024).add(tick.mul(17.13).add(2048))).sub(0.5);
    p = p.add(vec2(slice.mul(glitch.mul(0.42)), 0));

    // --- the two independent decks, crossfaded in TSL. Each sample() draws both decks.
    const deckA = DECKS[this.presetIndex[0]];
    const deckB = DECKS[this.presetIndex[1]];
    const sample = (q: V2): V3 => mix(deckA(q, c), deckB(q, c), this.uCrossfade);

    // Chroma aberration: red sampled at +offset, blue at -offset, green untouched.
    // The offset collapses to zero when the pad is idle, so `out` equals the crossfade result.
    const split = chroma.add(chroma.mul(this.uMid.mul(0.5)));
    const off = vec2(0.016, 0.008).mul(split);
    const base = sample(p);
    const rShift = sample(p.add(off));
    const bShift = sample(p.sub(off));
    let out: V3 = vec3(rShift.x, base.y, bShift.z);

    // Audio energy lift: always visible, even when a deck's own modulation is subtle.
    out = out.mul(c.level.mul(0.3).add(c.kick.mul(0.2)).add(1));

    // --- Flare: warm anamorphic bloom with a soft halo at the frame centre.
    const core = exp(length(p0.mul(vec2(0.45, 1))).mul(-7));
    const streak = exp(abs(p0.y).mul(-28)).mul(exp(abs(p0.x).mul(-2.2)));
    const halo = exp(length(p0).mul(-3.2));
    const light = core.mul(2).add(streak.mul(1.1)).add(halo.mul(0.35)).mul(flare);
    out = out.add(vec3(1, 0.84, 0.66).mul(light));

    // --- Invert, then Strobe (hard 9 Hz gate on the wall clock, independent of speed/freeze).
    out = mix(out, vec3(1).sub(clamp(out, 0, 1)), invert);
    const gate = step(0.5, fract(this.uWall.mul(9)));
    out = out.mul(float(1).add(strobe.mul(gate.mul(2.4).sub(0.6))));
    out = out.add(vec3(1).mul(strobe.mul(gate).mul(0.25)));

    return max(out, vec3(0));
  }
}
