/**
 * EDEN // HYDRA — Destroy Mode VFX & Fracture System
 * WebGPU + WebGL2 compatible (zero raw GLSL ShaderMaterial).
 * Uses `@dgreenheck/three-pinata` for real-time Voronoi fracture/slice with
 * jagged shard fallback, `DecalGeometry` for blood/scorch/bullet decals with
 * oriented quad fallback, and pooled `InstancedMesh` particles/gibs tuned per
 * adaptive-perf tier.
 */

import * as THREE from 'three';
import { DestructibleMesh, FractureOptions, SliceOptions } from '@dgreenheck/three-pinata';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { RigidDebrisWorld } from './physics-bvh-csg.js';

const FREEZE_TINT_COLOR = new THREE.Color(0x74f2ff);
const FREEZE_EMISSIVE_COLOR = new THREE.Color(0x16b8e0);

const PERF_CAPS = Object.freeze({
  'ultra-low': Object.freeze({
    gibs: 90,
    trails: 28,
    fragments: 24,
    decals: 16,
    explosions: 6,
    singularities: 2,
    smoke: 28,
    beams: 8,
    tracers: 16,
    fires: 10,
    maxFragPerObj: 5,
  }),
  'low-spec': Object.freeze({
    gibs: 150,
    trails: 48,
    fragments: 36,
    decals: 28,
    explosions: 8,
    singularities: 3,
    smoke: 44,
    beams: 10,
    tracers: 24,
    fires: 16,
    maxFragPerObj: 6,
  }),
  balanced: Object.freeze({
    gibs: 260,
    trails: 88,
    fragments: 56,
    decals: 48,
    explosions: 12,
    singularities: 4,
    smoke: 72,
    beams: 14,
    tracers: 36,
    fires: 24,
    maxFragPerObj: 8,
  }),
  high: Object.freeze({
    gibs: 380,
    trails: 132,
    fragments: 84,
    decals: 76,
    explosions: 16,
    singularities: 5,
    smoke: 100,
    beams: 18,
    tracers: 48,
    fires: 34,
    maxFragPerObj: 10,
  }),
  ultra: Object.freeze({
    gibs: 520,
    trails: 184,
    fragments: 112,
    decals: 110,
    explosions: 22,
    singularities: 6,
    smoke: 140,
    beams: 24,
    tracers: 64,
    fires: 44,
    maxFragPerObj: 12,
  }),
  'quest-3': Object.freeze({
    gibs: 180,
    trails: 60,
    fragments: 42,
    decals: 34,
    explosions: 10,
    singularities: 3,
    smoke: 52,
    beams: 12,
    tracers: 26,
    fires: 18,
    maxFragPerObj: 7,
  }),
});

const DEFAULT_DOWN = new THREE.Vector3(0, -1, 0);
const UP_REF = new THREE.Vector3(0, 1, 0);
const FWD_REF = new THREE.Vector3(0, 0, 1);

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _tmpV4 = new THREE.Vector3();
const _tmpTrailDir = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpWPos = new THREE.Vector3();
const _tmpWQuat = new THREE.Quaternion();
const _tmpWScale = new THREE.Vector3(1, 1, 1);
const _tmpImpact = new THREE.Vector3();
const _tmpLocalImpact = new THREE.Vector3();
const _tmpSliceN = new THREE.Vector3();
const _tmpPieceW = new THREE.Vector3();
const _tmpDecalPos = new THREE.Vector3();
const _tmpDecalSize = new THREE.Vector3();
const _tmpMid = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpMat4 = new THREE.Matrix4();
const _tmpScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _tmpBox = new THREE.Box3();
const _tmpDefaultBox = new THREE.Box3(
  new THREE.Vector3(-0.5, -0.5, -0.5),
  new THREE.Vector3(0.5, 0.5, 0.5),
);
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpInvMat = new THREE.Matrix4();
const _tmpHideMat = new THREE.Matrix4().makeScale(0, 0, 0);
const _tmpBloodPos = new THREE.Vector3();
const _tmpBloodNorm = new THREE.Vector3();
const _tmpGibPos = new THREE.Vector3();
const _tmpGibNorm = new THREE.Vector3();
const _tmpBurstPos = new THREE.Vector3();
const _tmpBurstNorm = new THREE.Vector3();
const _tmpSingNorm = new THREE.Vector3();

function readVec3Safe(input, out, fallback = null) {
  if (!input) {
    if (fallback) {
      out.copy(fallback);
      return true;
    }
    return false;
  }
  let x;
  let y;
  let z;
  if (Array.isArray(input) && input.length >= 3) {
    x = Number(input[0]);
    y = Number(input[1]);
    z = Number(input[2]);
  } else if (typeof input === 'object' && 'x' in input) {
    x = Number(input.x);
    y = Number(input.y);
    z = Number(input.z);
  } else {
    if (fallback) {
      out.copy(fallback);
      return true;
    }
    return false;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    if (fallback) {
      out.copy(fallback);
      return true;
    }
    return false;
  }
  out.set(x, y, z);
  return true;
}

const TRAIL_PALETTES = Object.freeze({
  brutalFlesh: [0xd91426, 0xff2638, 0xff8a1f, 0xffb347],
  brutalDebris: [0xff8a1f, 0xffb347, 0xff5a1a, 0xd93814],
  stylized: [0x38e8ff, 0x5ff7ff, 0xffd166, 0xffb703],
  off: [0xff7b29, 0xffb347, 0xd95f18],
});

const GIB_PALETTES = Object.freeze({
  flesh: [0x8f0d18, 0xb51220, 0x620810, 0xc72d39],
  bone: [0xe6dfd0, 0xd4cbb8, 0xf2ece0],
  wood: [0x6e4726, 0x8a5b32, 0x4f3018, 0xa06f42],
  stone: [0x6c727a, 0x52575e, 0x848b94, 0x3e4248],
  metal: [0x8d9aa6, 0x5f6b75, 0xb4c0cc, 0xf59e0b],
  molten: [0xff6b1a, 0xffae26, 0xd93814, 0x2d1610],
  spark: [0x5ff7ff, 0xffd166, 0xff8c42, 0xffffff],
});

function createSplatterCanvasTexture(kind) {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  if (kind === 'blood' || kind === 'pool') {
    const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, kind === 'pool' ? 54 : 38);
    coreGrad.addColorStop(0, 'rgba(255,255,255,0.96)');
    coreGrad.addColorStop(0.55, 'rgba(235,235,235,0.88)');
    coreGrad.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, kind === 'pool' ? 54 : 36, 0, Math.PI * 2);
    ctx.fill();

    const lobes = kind === 'pool' ? 14 : 22;
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = (kind === 'pool' ? 20 : 18) + Math.random() * (kind === 'pool' ? 24 : 38);
      const r = (kind === 'pool' ? 7 : 3) + Math.random() * (kind === 'pool' ? 13 : 9);
      ctx.fillStyle = `rgba(255,255,255,${0.55 + Math.random() * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, r * 1.25, r * 0.85, a, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'scorch') {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 60);
    g.addColorStop(0, 'rgba(20,20,20,0.96)');
    g.addColorStop(0.45, 'rgba(30,28,26,0.78)');
    g.addColorStop(0.75, 'rgba(40,36,34,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(18,16,15,0.65)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const len = 30 + Math.random() * 28;
      ctx.lineWidth = 1.5 + Math.random() * 3.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
      ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      ctx.stroke();
    }
  } else if (kind === 'bullet') {
    const ring = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    ring.addColorStop(0, 'rgba(12,12,12,1)');
    ring.addColorStop(0.32, 'rgba(24,24,24,0.95)');
    ring.addColorStop(0.5, 'rgba(110,110,110,0.62)');
    ring.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(190,190,190,0.55)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
      ctx.lineTo(cx + Math.cos(a) * (20 + Math.random() * 16), cy + Math.sin(a) * (20 + Math.random() * 16));
      ctx.stroke();
    }
  } else if (kind === 'energy') {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 56);
    g.addColorStop(0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.68)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function setSafeColor(target, input, fallback) {
  if (input && input.isColor) return target.copy(input);
  try {
    return target.set(input ?? fallback);
  } catch {
    return target.set(fallback);
  }
}

function getSafeColor(input, fallback) {
  return setSafeColor(_tmpColor, input, fallback);
}

function makeFallbackMaterial(sourceMat, tintHex, doubleSide = true) {
  const mat = new THREE.MeshStandardMaterial({
    color: getSafeColor(tintHex ?? sourceMat?.color, 0x808080),
    roughness: typeof sourceMat?.roughness === 'number' ? sourceMat.roughness : 0.72,
    metalness: typeof sourceMat?.metalness === 'number' ? sourceMat.metalness : 0.14,
    transparent: true,
    opacity: 1,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  return mat;
}

export class DestroyVfxSystem {
  /**
   * @param {object} opts
   * @param {THREE.Scene} opts.scene
   * @param {(worldPos: THREE.Vector3) => THREE.Vector3} [opts.getGravityDir]
   * @param {() => string} [opts.getPerfTier]
   * @param {THREE.Object3D} [opts.parentGroup]
   * @param {THREE.Vector3|{x:number,y:number,z:number}|null} [opts.planetCenter]
   * @param {number} [opts.planetRadius]
   * @param {number|null} [opts.floorY]
   * @param {((outwardNormal: THREE.Vector3) => number)|null} [opts.getSurfaceRadius]
   * @param {boolean} [opts.enableRigidDebris=true]
   */
  constructor({
    scene,
    getGravityDir,
    getPerfTier,
    parentGroup,
    planetCenter = null,
    planetRadius = 0,
    floorY = null,
    getSurfaceRadius = null,
    enableRigidDebris = true,
  } = {}) {
    this.scene = scene || null;
    this.parent = parentGroup || scene || null;
    this._getGravityDir = typeof getGravityDir === 'function' ? getGravityDir : () => DEFAULT_DOWN;
    this._getPerfTier = typeof getPerfTier === 'function' ? getPerfTier : () => 'balanced';

    this._disposed = false;
    this._goreMode = 'brutal';
    this._caps = { ...PERF_CAPS.balanced };

    // Debris slow-mo / hitstop factor (affects gibs & fragments only, never camera/UI)
    this._debrisTimeScale = 1.0;
    this._debrisSlowMoStart = 1.0;
    this._debrisSlowMoTimer = 0;
    this._debrisSlowMoDuration = 0.35;

    // Time-Stop projectile & debris freeze state
    this._timeFrozen = false;
    this._timeFreezePhase = 0;
    this._unfreezePulse = 0;
    this._gibMatOrig = null;
    this._trailMatOrig = null;

    // Optional RigidDebrisWorld spherical terrain bounce refinement for fractured shards
    this._planetCenter = planetCenter
      ? new THREE.Vector3(planetCenter.x || 0, planetCenter.y || 0, planetCenter.z || 0)
      : null;
    this._planetRadius = Number.isFinite(planetRadius) && planetRadius > 0 ? planetRadius : 0;
    this._floorY = floorY !== null && floorY !== undefined && Number.isFinite(floorY) ? floorY : null;
    this._getSurfaceRadius = typeof getSurfaceRadius === 'function' ? getSurfaceRadius : null;
    this._rigidWorld = enableRigidDebris
      ? new RigidDebrisWorld({ maxBodies: 128, planetCenter: this._planetCenter })
      : null;
    this._rigidEnv = {
      planetRadius: this._planetRadius,
      planetCenter: this._planetCenter,
      floorY: this._floorY,
      getSurfaceRadius: this._getSurfaceRadius,
    };

    this.root = new THREE.Group();
    this.root.name = 'destroy-vfx-root';
    if (this.parent && typeof this.parent.add === 'function') {
      this.parent.add(this.root);
    }

    // Shared procedural textures
    this._textures = {
      blood: createSplatterCanvasTexture('blood'),
      pool: createSplatterCanvasTexture('pool'),
      scorch: createSplatterCanvasTexture('scorch'),
      bullet: createSplatterCanvasTexture('bullet'),
      energy: createSplatterCanvasTexture('energy'),
    };

    // Shared geometries (disposed on dispose())
    this._geoms = {
      gibChunk: new THREE.DodecahedronGeometry(0.14, 0),
      box: new THREE.BoxGeometry(1, 1, 1),
      shard: new THREE.OctahedronGeometry(0.5, 0),
      sphere: new THREE.SphereGeometry(1, 16, 12),
      sphereLow: new THREE.SphereGeometry(1, 10, 8),
      ring: new THREE.RingGeometry(0.76, 1.0, 28),
      torus: new THREE.TorusGeometry(1.0, 0.085, 10, 32),
      torusThin: new THREE.TorusGeometry(1.0, 0.032, 8, 36),
      trailSegment: new THREE.BoxGeometry(0.055, 1.0, 0.055),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 10, 1, false),
      plane: new THREE.PlaneGeometry(1, 1),
      flame: new THREE.ConeGeometry(0.32, 1.0, 6),
    };
    this._sharedGeomSet = new Set(Object.values(this._geoms));

    // Active dynamic lists
    this._fragments = [];
    this._decals = [];
    this._explosions = [];
    this._smoke = [];
    this._tracers = [];
    this._beams = [];
    this._singularities = [];
    this._fires = [];

    // Pooled instanced gibs
    this._gibs = [];
    this._gibMesh = null;
    this._gibCursor = 0;

    // Pooled instanced debris velocity streak trails
    this._trailMesh = null;
    this._trailCap = 0;
    this._activeTrailCount = 0;

    // Initial perf setup
    this.setPerfConfig(this._getPerfTier());
  }

  _buildGibPool() {
    if (this._gibMesh) {
      this.root.remove(this._gibMesh);
      this._gibMesh.material.dispose();
      this._gibMesh = null;
      this._gibMatOrig = null;
    }

    const cap = this._caps.gibs;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.12,
    });
    const inst = new THREE.InstancedMesh(this._geoms.gibChunk, mat, cap);
    inst.name = 'destroy-gib-pool';
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;

    this._gibs = new Array(cap);
    for (let i = 0; i < cap; i++) {
      inst.setMatrixAt(i, _tmpHideMat);
      inst.setColorAt(i, _tmpColor.setHex(0xffffff));
      this._gibs[i] = {
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        baseScale: 1,
        scaleVec: new THREE.Vector3(1, 1, 1),
        age: 0,
        life: 1,
        gravityScale: 1,
        glow: false,
        trailColorHex: 0xffae26,
      };
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this._gibMesh = inst;
    this._gibCursor = 0;
    this.root.add(inst);
    if (this._timeFrozen) {
      this._gibMatOrig = this._tintMaterialForFreeze(mat, 0.45, 0.55);
    }
  }

  _buildTrailPool() {
    if (this._trailMesh) {
      this.root.remove(this._trailMesh);
      this._trailMesh.material.dispose();
      this._trailMesh = null;
      this._trailMatOrig = null;
    }
    const cap = this._caps.trails;
    this._trailCap = cap;
    this._activeTrailCount = 0;
    if (cap <= 0 || !this._geoms.trailSegment) return;

    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const inst = new THREE.InstancedMesh(this._geoms.trailSegment, mat, cap);
    inst.name = 'destroy-debris-trail-pool';
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    for (let i = 0; i < cap; i++) {
      inst.setMatrixAt(i, _tmpHideMat);
      inst.setColorAt(i, _tmpColor.setHex(0xffae26));
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this._trailMesh = inst;
    this.root.add(inst);
    if (this._timeFrozen) {
      this._trailMatOrig = this._tintMaterialForFreeze(mat, 0.6, 0, 0.92);
    }
  }

  _pickTrailHex(kind = 'debris') {
    if (this._goreMode === 'off') {
      const p = TRAIL_PALETTES.off;
      return p[Math.floor(Math.random() * p.length)];
    }
    if (this._goreMode === 'stylized') {
      const p = TRAIL_PALETTES.stylized;
      return p[Math.floor(Math.random() * p.length)];
    }
    const p = kind === 'flesh' || kind === 'bone' ? TRAIL_PALETTES.brutalFlesh : TRAIL_PALETTES.brutalDebris;
    return p[Math.floor(Math.random() * p.length)];
  }

  triggerDebrisSlowMo(scale = 0.42, duration = 0.35) {
    if (this._disposed) return;
    const clampedScale = Math.max(0.25, Math.min(1.0, Number(scale) || 0.42));
    const clampedDur = Math.max(0.1, Math.min(1.0, Number(duration) || 0.35));
    this._debrisTimeScale = Math.min(this._debrisTimeScale, clampedScale);
    this._debrisSlowMoStart = this._debrisTimeScale;
    this._debrisSlowMoTimer = 0;
    this._debrisSlowMoDuration = clampedDur;
  }

  getDebrisTimeScale() {
    return this._debrisTimeScale;
  }

  /**
   * Configures optional spherical planet or flat floor bounds for RigidDebrisWorld
   * bounce refinement on fractured shards.
   */
  setPlanetBounds({ planetCenter, planetRadius, floorY, getSurfaceRadius } = {}) {
    if (planetCenter !== undefined) {
      if (planetCenter) {
        if (!this._planetCenter) this._planetCenter = new THREE.Vector3();
        this._planetCenter.set(planetCenter.x || 0, planetCenter.y || 0, planetCenter.z || 0);
        if (this._rigidWorld) this._rigidWorld.planetCenter.copy(this._planetCenter);
      } else {
        this._planetCenter = null;
      }
    }
    if (planetRadius !== undefined) {
      this._planetRadius = Number.isFinite(planetRadius) && planetRadius > 0 ? planetRadius : 0;
    }
    if (floorY !== undefined) {
      this._floorY = floorY !== null && Number.isFinite(floorY) ? floorY : null;
    }
    if (getSurfaceRadius !== undefined) {
      this._getSurfaceRadius = typeof getSurfaceRadius === 'function' ? getSurfaceRadius : null;
    }
    this._rigidEnv.planetRadius = this._planetRadius;
    this._rigidEnv.planetCenter = this._planetCenter;
    this._rigidEnv.floorY = this._floorY;
    this._rigidEnv.getSurfaceRadius = this._getSurfaceRadius;
  }

  _tintMaterialForFreeze(mat, colorMix = 0.52, emissiveIntensity = 0.45, opacityOverride = null) {
    if (!mat) return null;
    const orig = {};
    if (mat.color && typeof mat.color.getHex === 'function') {
      orig.color = mat.color.getHex();
      mat.color.lerp(FREEZE_TINT_COLOR, colorMix);
    }
    if (mat.emissive && typeof mat.emissive.getHex === 'function') {
      orig.emissive = mat.emissive.getHex();
      orig.emissiveIntensity = typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0;
      mat.emissive.copy(FREEZE_EMISSIVE_COLOR);
      mat.emissiveIntensity = emissiveIntensity;
    }
    if (opacityOverride !== null && typeof mat.opacity === 'number') {
      orig.opacity = mat.opacity;
      mat.opacity = Math.max(mat.opacity, opacityOverride);
    }
    return orig;
  }

  _restoreMaterialFromFreeze(mat, orig) {
    if (!mat || !orig) return;
    if (orig.color !== undefined && mat.color && typeof mat.color.setHex === 'function') {
      mat.color.setHex(orig.color);
    }
    if (orig.emissive !== undefined && mat.emissive && typeof mat.emissive.setHex === 'function') {
      mat.emissive.setHex(orig.emissive);
    }
    if (orig.emissiveIntensity !== undefined && 'emissiveIntensity' in mat) {
      mat.emissiveIntensity = orig.emissiveIntensity;
    }
    if (orig.opacity !== undefined && typeof mat.opacity === 'number') {
      mat.opacity = orig.opacity;
    }
  }

  _applyFreezeToEntry(kind, entry) {
    if (!entry || entry._freezeOrig) return;
    const saved = [];
    if (kind === 'fragment' && entry.materials) {
      for (let i = 0; i < entry.materials.length; i++) {
        const m = entry.materials[i];
        saved.push([m, this._tintMaterialForFreeze(m, 0.48, 0.5)]);
      }
    } else if (kind === 'explosion') {
      const parts = [
        entry.core,
        entry.shell,
        entry.ring,
        entry.refractionRing,
        entry.heatHaloRing,
        entry.mushroomStem,
        entry.mushroomCap,
      ];
      for (let i = 0; i < parts.length; i++) {
        const m = parts[i]?.material;
        if (m) saved.push([m, this._tintMaterialForFreeze(m, 0.62, 0)]);
      }
    } else if (kind === 'smoke' && entry.mesh?.material) {
      saved.push([entry.mesh.material, this._tintMaterialForFreeze(entry.mesh.material, 0.55, 0)]);
    } else if (kind === 'tracer' && entry.mesh?.material) {
      saved.push([entry.mesh.material, this._tintMaterialForFreeze(entry.mesh.material, 0.72, 0, 0.96)]);
    } else if (kind === 'beam') {
      if (entry.core?.material) saved.push([entry.core.material, this._tintMaterialForFreeze(entry.core.material, 0.4, 0, 0.98)]);
      if (entry.glow?.material) saved.push([entry.glow.material, this._tintMaterialForFreeze(entry.glow.material, 0.75, 0, 0.85)]);
    } else if (kind === 'singularity') {
      if (entry.horizon?.material) saved.push([entry.horizon.material, this._tintMaterialForFreeze(entry.horizon.material, 0.25, 0)]);
      if (entry.ringA?.material) saved.push([entry.ringA.material, this._tintMaterialForFreeze(entry.ringA.material, 0.68, 0)]);
      if (entry.ringB?.material) saved.push([entry.ringB.material, this._tintMaterialForFreeze(entry.ringB.material, 0.68, 0)]);
    } else if (kind === 'fire' && entry.tongues) {
      for (let i = 0; i < entry.tongues.length; i++) {
        const m = entry.tongues[i]?.mesh?.material;
        if (m) saved.push([m, this._tintMaterialForFreeze(m, 0.7, 0)]);
      }
    }
    entry._freezeOrig = saved;
  }

  _restoreFreezeFromEntry(entry) {
    if (!entry || !entry._freezeOrig) return;
    const saved = entry._freezeOrig;
    for (let i = 0; i < saved.length; i++) {
      const pair = saved[i];
      this._restoreMaterialFromFreeze(pair[0], pair[1]);
    }
    entry._freezeOrig = null;
  }

  _restoreGlobalFreezeTints() {
    if (this._gibMesh?.material && this._gibMatOrig) {
      this._restoreMaterialFromFreeze(this._gibMesh.material, this._gibMatOrig);
      this._gibMatOrig = null;
    }
    if (this._trailMesh?.material && this._trailMatOrig) {
      this._restoreMaterialFromFreeze(this._trailMesh.material, this._trailMatOrig);
      this._trailMatOrig = null;
    }
  }

  /**
   * Freezes or unfreezes all active VFX simulations (gibs, fragments, explosions,
   * smoke, trails, tracers, beams, singularities, fires, decals) in mid-air with
   * a crystalline cyan tint, restoring original colors cleanly on unfreeze.
   *
   * @param {boolean} frozen
   * @returns {boolean} New frozen state
   */
  setTimeFrozen(frozen) {
    if (this._disposed) return false;
    const next = Boolean(frozen);
    if (next === this._timeFrozen) return this._timeFrozen;

    this._timeFrozen = next;
    if (next) {
      this._timeFreezePhase = 0;
      if (this._gibMesh?.material && !this._gibMatOrig) {
        this._gibMatOrig = this._tintMaterialForFreeze(this._gibMesh.material, 0.45, 0.55);
      }
      if (this._trailMesh?.material && !this._trailMatOrig) {
        this._trailMatOrig = this._tintMaterialForFreeze(this._trailMesh.material, 0.6, 0, 0.92);
      }
      for (let i = 0; i < this._fragments.length; i++) this._applyFreezeToEntry('fragment', this._fragments[i]);
      for (let i = 0; i < this._explosions.length; i++) this._applyFreezeToEntry('explosion', this._explosions[i]);
      for (let i = 0; i < this._smoke.length; i++) this._applyFreezeToEntry('smoke', this._smoke[i]);
      for (let i = 0; i < this._tracers.length; i++) this._applyFreezeToEntry('tracer', this._tracers[i]);
      for (let i = 0; i < this._beams.length; i++) this._applyFreezeToEntry('beam', this._beams[i]);
      for (let i = 0; i < this._singularities.length; i++) this._applyFreezeToEntry('singularity', this._singularities[i]);
      for (let i = 0; i < this._fires.length; i++) this._applyFreezeToEntry('fire', this._fires[i]);
    } else {
      this._restoreGlobalFreezeTints();
      for (let i = 0; i < this._fragments.length; i++) this._restoreFreezeFromEntry(this._fragments[i]);
      for (let i = 0; i < this._explosions.length; i++) this._restoreFreezeFromEntry(this._explosions[i]);
      for (let i = 0; i < this._smoke.length; i++) this._restoreFreezeFromEntry(this._smoke[i]);
      for (let i = 0; i < this._tracers.length; i++) this._restoreFreezeFromEntry(this._tracers[i]);
      for (let i = 0; i < this._beams.length; i++) this._restoreFreezeFromEntry(this._beams[i]);
      for (let i = 0; i < this._singularities.length; i++) this._restoreFreezeFromEntry(this._singularities[i]);
      for (let i = 0; i < this._fires.length; i++) this._restoreFreezeFromEntry(this._fires[i]);
      this._unfreezePulse = 1.0;
      if (this._rigidWorld) this._rigidWorld.wakeAll();
    }
    return this._timeFrozen;
  }

  /**
   * Returns whether Time-Stop freeze is currently active.
   * @returns {boolean}
   */
  isTimeFrozen() {
    return this._timeFrozen;
  }

  /**
   * Toggles Time-Stop freeze and returns the new state.
   * @returns {boolean}
   */
  toggleTimeFrozen() {
    return this.setTimeFrozen(!this._timeFrozen);
  }

  _gravityAt(pos, out) {
    try {
      const g = this._getGravityDir(pos);
      if (g && Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z)) {
        out.set(g.x, g.y, g.z);
        if (out.lengthSq() > 1e-6) return out.normalize();
      }
    } catch {
      // Fallback
    }
    return out.copy(DEFAULT_DOWN);
  }

  setGoreMode(mode) {
    if (mode === 'brutal' || mode === 'stylized' || mode === 'off') {
      this._goreMode = mode;
    }
  }

  getGoreMode() {
    return this._goreMode;
  }

  setPerfConfig(cfg) {
    if (this._disposed) return;
    const tierId = typeof cfg === 'string' ? cfg : cfg?.id || cfg?.tier || 'balanced';
    const base = PERF_CAPS[tierId] || PERF_CAPS.balanced;
    const prevGibs = this._gibMesh ? this._gibs.length : 0;
    const prevTrails = this._trailMesh ? this._trailCap : -1;
    const next = { ...base };
    if (cfg && typeof cfg === 'object') {
      for (const k of Object.keys(base)) {
        const val = cfg[k];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          next[k] = Math.round(val);
        }
      }
    }
    this._caps = next;
    if (prevGibs !== this._caps.gibs) {
      this._buildGibPool();
    }
    if (prevTrails !== this._caps.trails) {
      this._buildTrailPool();
    }
    this._trimList(this._fragments, this._caps.fragments, (it) => this._disposeFragment(it));
    this._trimList(this._decals, this._caps.decals, (it) => this._disposeDecal(it));
    this._trimList(this._explosions, this._caps.explosions, (it) => this._disposeExplosion(it));
    this._trimList(this._singularities, this._caps.singularities, (it) => this._removeAndDispose(it.group));
    this._trimList(this._smoke, this._caps.smoke, (it) => this._removeAndDispose(it.mesh));
    this._trimList(this._tracers, this._caps.tracers, (it) => this._removeAndDispose(it.mesh));
    this._trimList(this._beams, this._caps.beams, (it) => this._removeAndDispose(it.group));
    this._trimList(this._fires, this._caps.fires, (it) => this._removeAndDispose(it.group));
  }

  _trimList(list, maxLen, disposeFn) {
    while (list.length > maxLen) {
      const item = list.shift();
      if (item) disposeFn(item);
    }
  }

  _disposeExplosion(it) {
    if (!it) return;
    this._removeAndDispose(it.core);
    this._removeAndDispose(it.shell);
    this._removeAndDispose(it.ring);
    this._removeAndDispose(it.refractionRing);
    this._removeAndDispose(it.heatHaloRing);
    this._removeAndDispose(it.mushroomStem);
    this._removeAndDispose(it.mushroomCap);
  }

  _removeAndDispose(obj) {
    if (!obj) return;
    if (obj.parent) obj.parent.remove(obj);
    if (obj.isMesh) {
      if (obj.geometry && !this._isSharedGeom(obj.geometry)) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m && typeof m.dispose === 'function') m.dispose();
        }
      }
    } else if (obj.traverse) {
      obj.traverse((child) => {
        if (child.isMesh) {
          if (child.geometry && !this._isSharedGeom(child.geometry)) child.geometry.dispose();
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (let i = 0; i < mats.length; i++) {
              const m = mats[i];
              if (m && typeof m.dispose === 'function') m.dispose();
            }
          }
        }
      });
    }
  }

  _isSharedGeom(geom) {
    return this._sharedGeomSet.has(geom);
  }

  _disposeFragment(item) {
    if (!item) return;
    if (item.rigidBody && this._rigidWorld) {
      this._rigidWorld.removeBody(item.rigidBody);
      item.rigidBody = null;
    }
    item._freezeOrig = null;
    if (!item.mesh) return;
    if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
    if (item.mesh.geometry && !this._isSharedGeom(item.mesh.geometry)) {
      item.mesh.geometry.dispose();
    }
    if (item.materials) {
      for (let i = 0; i < item.materials.length; i++) {
        const m = item.materials[i];
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    }
  }

  _disposeDecal(item) {
    if (!item?.mesh) return;
    if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
    if (item.mesh.geometry && !this._isSharedGeom(item.mesh.geometry)) {
      item.mesh.geometry.dispose();
    }
    if (item.mesh.material && typeof item.mesh.material.dispose === 'function') {
      item.mesh.material.dispose();
    }
  }

  _canUsePinataGeometry(geom) {
    if (!geom || !geom.attributes) return false;
    const pos = geom.attributes.position;
    if (!pos || pos.itemSize < 3 || pos.count < 3 || pos.count > 2500) return false;
    if (geom.index) {
      if (geom.index.count < 3 || geom.index.count % 3 !== 0 || geom.index.count > 7500) return false;
    } else if (pos.count % 3 !== 0) {
      return false;
    }
    return true;
  }

  _canUseDecalGeometry(targetMesh) {
    if (!targetMesh || !targetMesh.isMesh || targetMesh.isInstancedMesh) return false;
    const geom = targetMesh.geometry;
    if (!geom || !geom.attributes) return false;
    const pos = geom.attributes.position;
    if (!pos || pos.itemSize < 3 || pos.count < 3 || pos.count > 4500) return false;
    if (geom.index) {
      if (geom.index.count < 3 || geom.index.count % 3 !== 0 || geom.index.count > 13500) return false;
    } else if (pos.count % 3 !== 0) {
      return false;
    }
    return true;
  }

  /**
   * Real-time Voronoi fracture or planar slice using `@dgreenheck/three-pinata`
   * with safe jagged shard fallback for non-manifold or instanced geometries.
   */
  fractureOrSliceObject(
    mesh,
    {
      mode = 'fracture',
      fragmentCount = 6,
      impactWorldPoint = null,
      sliceNormal = null,
      innerColor = 0xc96f3a,
      outerColor = null,
      impulse = 8,
      maxFragments = 12,
    } = {},
  ) {
    if (!mesh) return [];
    let targetMesh = mesh;
    if (!targetMesh.geometry && typeof targetMesh.traverse === 'function') {
      let found = null;
      targetMesh.traverse((child) => {
        if (!found && child?.isMesh && child.geometry) found = child;
      });
      if (found) targetMesh = found;
    }
    if (!targetMesh || !targetMesh.geometry) return [];

    targetMesh.updateWorldMatrix?.(true, false);
    if (targetMesh.matrixWorld) {
      targetMesh.matrixWorld.decompose(_tmpWPos, _tmpWQuat, _tmpWScale);
    } else {
      _tmpWPos.set(0, 0, 0);
      _tmpWQuat.identity();
      _tmpWScale.set(1, 1, 1);
    }

    const srcMat = Array.isArray(targetMesh.material) ? targetMesh.material[0] : targetMesh.material;
    const cappedCount = Math.max(
      2,
      Math.min(Math.round(fragmentCount), Math.round(maxFragments), this._caps.maxFragPerObj),
    );

    if (!readVec3Safe(impactWorldPoint, _tmpImpact)) {
      _tmpImpact.copy(_tmpWPos);
    }

    let created = [];
    let usedPinata = false;

    if (this._canUsePinataGeometry(targetMesh.geometry)) {
      let geomClone = null;
      let outerMat = null;
      let innerMat = null;
      try {
        geomClone = targetMesh.geometry.clone();
        if (!geomClone.attributes.normal || geomClone.attributes.normal.count < geomClone.attributes.position.count) {
          geomClone.computeVertexNormals();
        }
        outerMat = makeFallbackMaterial(srcMat, outerColor ?? srcMat?.color ?? 0x8f8a82, true);
        innerMat = makeFallbackMaterial(null, innerColor, true);

        const destMesh = new DestructibleMesh(geomClone, outerMat, innerMat);
        destMesh.position.copy(_tmpWPos);
        destMesh.quaternion.copy(_tmpWQuat);
        destMesh.scale.copy(_tmpWScale);
        destMesh.updateMatrixWorld(true);

        let pieces = null;
        if (mode === 'slice') {
          readVec3Safe(sliceNormal, _tmpSliceN, UP_REF);
          if (_tmpSliceN.lengthSq() < 1e-6) _tmpSliceN.copy(UP_REF);
          _tmpSliceN.normalize();
          pieces = destMesh.sliceWorld(_tmpSliceN, _tmpImpact, new SliceOptions());
        } else {
          let localImpact = undefined;
          if (impactWorldPoint && readVec3Safe(impactWorldPoint, _tmpLocalImpact)) {
            _tmpInvMat.copy(destMesh.matrixWorld).invert();
            localImpact = _tmpLocalImpact.applyMatrix4(_tmpInvMat);
          }
          const opts = new FractureOptions({
            fractureMethod: 'voronoi',
            fragmentCount: cappedCount,
            voronoiOptions: {
              mode: '3D',
              impactPoint: localImpact,
              impactRadius: 2.2,
            },
          });
          pieces = destMesh.fracture(opts);
        }

        if (Array.isArray(pieces) && pieces.length > 0) {
          for (let i = 0; i < pieces.length; i++) {
            const p = pieces[i];
            if (p?.geometry?.attributes?.position?.count > 0) {
              created.push(p);
            } else if (p?.geometry && typeof p.geometry.dispose === 'function' && !this._isSharedGeom(p.geometry)) {
              p.geometry.dispose();
            }
          }
          if (created.length > 0) {
            usedPinata = true;
          }
        }
      } catch {
        for (let i = 0; i < created.length; i++) {
          const g = created[i]?.geometry;
          if (g && typeof g.dispose === 'function' && !this._isSharedGeom(g)) g.dispose();
        }
        created = [];
        usedPinata = false;
      } finally {
        if (geomClone && typeof geomClone.dispose === 'function') geomClone.dispose();
        if (outerMat && typeof outerMat.dispose === 'function') outerMat.dispose();
        if (innerMat && typeof innerMat.dispose === 'function') innerMat.dispose();
      }
    }

    // Fallback: shared-geometry jagged shards fitted to mesh bounding box (zero geom/mat leaks)
    if (!usedPinata || created.length === 0) {
      created = this._createShardFallback(targetMesh, _tmpWPos, _tmpWQuat, _tmpWScale, {
        count: cappedCount,
      });
    }

    const spawned = [];
    for (let i = 0; i < created.length; i++) {
      const piece = created[i];
      if (!piece) continue;

      const matOuter = makeFallbackMaterial(
        usedPinata ? srcMat : null,
        usedPinata ? (outerColor ?? srcMat?.color ?? 0x8c877f) : (i % 2 === 0 ? (outerColor ?? srcMat?.color ?? 0x8a8279) : innerColor),
        true,
      );
      let pieceMats;
      if (usedPinata) {
        const matInner = makeFallbackMaterial(null, innerColor, true);
        pieceMats = [matOuter, matInner];
        piece.material = pieceMats;
      } else {
        pieceMats = [matOuter];
        piece.material = matOuter;
      }

      piece.castShadow = false;
      piece.receiveShadow = false;

      // Compute fragment center in world space (sliced halves share origin until centered)
      piece.updateMatrixWorld?.(true);
      _tmpPieceW.copy(piece.position);
      if (mode === 'slice' && usedPinata && piece.geometry) {
        try {
          if (!piece.geometry.boundingBox) piece.geometry.computeBoundingBox();
          if (piece.geometry.boundingBox) {
            piece.geometry.boundingBox.getCenter(_tmpCenter);
            _tmpPieceW.copy(_tmpCenter).applyMatrix4(piece.matrixWorld);
          }
        } catch {
          // Keep piece.position
        }
      }
      _tmpDir.copy(_tmpPieceW).sub(_tmpImpact);
      if (_tmpDir.lengthSq() < 1e-4) {
        _tmpDir.set(Math.random() - 0.5, Math.random() * 0.7 + 0.3, Math.random() - 0.5);
      }
      _tmpDir.normalize();
      _tmpUp.copy(this._gravityAt(piece.position, _tmpV1)).negate();

      const vel = _tmpDir.multiplyScalar(impulse * (0.55 + Math.random() * 0.75))
        .addScaledVector(_tmpUp, impulse * (0.28 + Math.random() * 0.45))
        .clone();

      this.root.add(piece);
      const entry = {
        mesh: piece,
        materials: pieceMats,
        vel,
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
        ),
        age: 0,
        life: 3.6 + Math.random() * 2.4,
        bounces: 0,
        trailColorHex: this._pickTrailHex('debris'),
        rigidBody: null,
        _freezeOrig: null,
      };
      if (this._rigidWorld && (this._planetRadius > 0 || this._floorY !== null)) {
        const estR = Math.max(0.14, Math.min(0.85, (piece.scale.x + piece.scale.y + piece.scale.z) * 0.14));
        entry.rigidBody = this._rigidWorld.addBody({
          mesh: piece,
          pos: piece.position,
          vel: entry.vel,
          angVel: entry.angVel,
          radius: estR,
          restitution: 0.38,
          friction: 0.72,
          gravityScale: 1,
          syncToMesh: true,
        });
      }
      if (this._timeFrozen) {
        this._applyFreezeToEntry('fragment', entry);
      }
      this._fragments.push(entry);
      spawned.push(piece);
    }

    this._trimList(this._fragments, this._caps.fragments, (it) => this._disposeFragment(it));
    return spawned;
  }

  _createShardFallback(mesh, worldPos, worldQuat, worldScale, { count }) {
    try {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      _tmpBox.copy(mesh.geometry.boundingBox || _tmpDefaultBox);
      _tmpBox.getSize(_tmpSize).multiply(worldScale);
      _tmpSize.set(Math.abs(_tmpSize.x), Math.abs(_tmpSize.y), Math.abs(_tmpSize.z));
      _tmpBox.getCenter(_tmpCenter).multiply(worldScale).applyQuaternion(worldQuat).add(worldPos);
    } catch {
      _tmpSize.set(1, 1, 1);
      _tmpCenter.copy(worldPos);
    }

    const minDim = Math.max(0.22, Math.min(2.6, Math.cbrt(Math.max(0.05, _tmpSize.x * _tmpSize.y * _tmpSize.z))));
    const out = [];
    for (let i = 0; i < count; i++) {
      const useBox = i % 3 === 0;
      const geom = useBox ? this._geoms.box : this._geoms.shard;
      const shard = new THREE.Mesh(geom);
      if (useBox) {
        shard.scale.set(
          minDim * (0.28 + Math.random() * 0.35),
          minDim * (0.22 + Math.random() * 0.42),
          minDim * (0.24 + Math.random() * 0.36),
        );
      } else {
        shard.scale.setScalar(minDim * (0.5 + Math.random() * 0.56));
      }
      shard.position.set(
        _tmpCenter.x + (Math.random() - 0.5) * _tmpSize.x * 0.55,
        _tmpCenter.y + (Math.random() - 0.5) * _tmpSize.y * 0.55,
        _tmpCenter.z + (Math.random() - 0.5) * _tmpSize.z * 0.55,
      );
      shard.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      out.push(shard);
    }
    return out;
  }

  /**
   * Lightweight directional energy / debris burst (accepts Vector3, {x,y,z}, or [x,y,z]).
   */
  spawnBurst(pos, color = 0x38f8ff, count = 8, power = 1.4) {
    if (this._disposed || !readVec3Safe(pos, _tmpBurstPos)) return false;
    const safeCount = Math.max(1, Math.min(48, Math.round(Number(count) || 8)));
    const safePower = Number.isFinite(Number(power)) ? Math.max(0.2, Math.min(20, Number(power))) : 1.4;
    this._gravityAt(_tmpBurstPos, _tmpBurstNorm).negate();
    if (_tmpBurstNorm.lengthSq() < 1e-6) _tmpBurstNorm.copy(UP_REF);

    this.spawnGibs(_tmpBurstPos, _tmpBurstNorm, {
      kind: 'spark',
      count: safeCount,
      speed: Math.max(4.5, safePower * 6.5),
      color,
    });
    this._spawnSmokePuff(_tmpBurstPos, _tmpBurstNorm, {
      radius: Math.max(0.45, Math.min(3.5, safePower * 0.65)),
      color,
      opacity: 0.68,
      life: 0.34,
      speed: safePower * 1.4,
      additive: true,
    });
    return true;
  }

  /**
   * Spawns a hit burst honoring current goreMode (`brutal` | `stylized` | `off`).
   */
  spawnBloodBurst(pos, normal, { count = 14, power = 10, targetMesh = null, color = 0x8f0d18 } = {}) {
    if (this._disposed || !readVec3Safe(pos, _tmpBloodPos)) return;
    readVec3Safe(normal, _tmpBloodNorm, UP_REF);
    if (_tmpBloodNorm.lengthSq() < 1e-6) _tmpBloodNorm.copy(UP_REF);
    const n = _tmpBloodNorm.normalize();
    const safeCount = Math.max(1, Math.round(Number(count) || 14));
    const safePower = Number.isFinite(Number(power)) ? Math.max(0.5, Number(power)) : 10;

    if (this._goreMode === 'off') {
      this._spawnSmokePuff(_tmpBloodPos, n, { radius: 0.45, color: 0x9aa4ad, opacity: 0.32, life: 0.55, speed: 1.6 });
      this._spawnSmokePuff(_tmpBloodPos, n, { radius: 0.32, color: 0x7b8690, opacity: 0.24, life: 0.45, speed: 2.2 });
      return;
    }

    if (this._goreMode === 'stylized') {
      this.spawnGibs(_tmpBloodPos, n, { kind: 'spark', count: Math.max(6, Math.round(safeCount * 0.8)), speed: safePower * 1.1 });
      this._spawnSmokePuff(_tmpBloodPos, n, { radius: 0.65, color: 0x38e8ff, opacity: 0.42, life: 0.42, speed: 2.8, additive: true });
      this.spawnDecal('scorch', _tmpBloodPos, n, { scale: 0.55, targetMesh, color: 0x2de8ff });
      return;
    }

    // brutal
    this.spawnGibs(_tmpBloodPos, n, { kind: 'flesh', count: safeCount, speed: safePower });
    this.spawnGibs(_tmpBloodPos, n, { kind: 'bone', count: Math.max(2, Math.floor(safeCount * 0.25)), speed: safePower * 0.9 });
    this._spawnSmokePuff(_tmpBloodPos, n, { radius: 0.65, color, opacity: 0.55, life: 0.65, speed: 2.1 });
    this._spawnSmokePuff(_tmpBloodPos, n, { radius: 0.9, color: 0x5c070f, opacity: 0.4, life: 0.95, speed: 1.2 });
    this.spawnDecal('blood', _tmpBloodPos, n, { scale: 0.72 + Math.random() * 0.55, targetMesh, color });
    if (Math.random() < 0.55) {
      this.spawnDecal('pool', _tmpBloodPos, n, { scale: 0.95 + Math.random() * 0.7, targetMesh, color: 0x62050d });
    }
  }

  /**
   * Pooled InstancedMesh gibs / debris chunks.
   */
  spawnGibs(pos, normal, { kind = 'flesh', count = 10, speed = 11, color } = {}) {
    if (this._disposed || !this._gibMesh || this._gibs.length === 0) return;
    if (!readVec3Safe(pos, _tmpGibPos)) return;
    let effectiveKind = kind;
    if (kind === 'flesh' || kind === 'bone') {
      if (this._goreMode === 'off') return;
      if (this._goreMode === 'stylized') effectiveKind = 'spark';
    }
    const palette = GIB_PALETTES[effectiveKind] || GIB_PALETTES.stone;
    readVec3Safe(normal, _tmpGibNorm, UP_REF);
    if (_tmpGibNorm.lengthSq() < 1e-6) _tmpGibNorm.copy(UP_REF);
    const n = _tmpGibNorm.normalize();
    const cap = this._gibs.length;
    const safeCount = Math.max(0, Math.min(cap, Math.round(Number(count) || 0)));
    const safeSpeed = Number.isFinite(Number(speed)) ? Math.max(0.2, Number(speed)) : 11;
    if (safeCount <= 0) return;
    const isLight = effectiveKind === 'spark' || effectiveKind === 'molten';
    const hasColorOverride = color !== undefined && color !== null;

    for (let i = 0; i < safeCount; i++) {
      const idx = this._gibCursor;
      this._gibCursor = (this._gibCursor + 1) % cap;
      const g = this._gibs[idx];

      g.active = true;
      g.age = 0;
      g.life = isLight ? 0.45 + Math.random() * 0.55 : 1.6 + Math.random() * 2.2;
      g.gravityScale = effectiveKind === 'spark' ? 0.35 : effectiveKind === 'molten' ? 0.75 : 1.0;
      g.glow = isLight;
      g.trailColorHex = hasColorOverride && Number.isFinite(Number(color)) ? Number(color) : this._pickTrailHex(effectiveKind);

      g.pos.set(
        _tmpGibPos.x + (Math.random() - 0.5) * 0.28,
        _tmpGibPos.y + (Math.random() - 0.5) * 0.28,
        _tmpGibPos.z + (Math.random() - 0.5) * 0.28,
      );

      const spread = 0.75 + Math.random() * 0.85;
      g.vel.set(
        n.x * safeSpeed * (0.45 + Math.random() * 0.85) + (Math.random() - 0.5) * safeSpeed * spread,
        n.y * safeSpeed * (0.45 + Math.random() * 0.85) + (Math.random() - 0.5) * safeSpeed * spread,
        n.z * safeSpeed * (0.45 + Math.random() * 0.85) + (Math.random() - 0.5) * safeSpeed * spread,
      );
      g.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      g.angVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);

      const base = effectiveKind === 'spark' ? 0.28 + Math.random() * 0.28 : 0.6 + Math.random() * 0.95;
      g.baseScale = base;
      if (effectiveKind === 'wood') {
        g.scaleVec.set(base * 0.45, base * 1.9, base * 0.32);
      } else if (effectiveKind === 'bone') {
        g.scaleVec.set(base * 0.35, base * 1.65, base * 0.35);
      } else if (effectiveKind === 'metal') {
        g.scaleVec.set(base * 1.3, base * 0.35, base * 0.95);
      } else {
        g.scaleVec.set(base, base * (0.7 + Math.random() * 0.6), base * (0.7 + Math.random() * 0.6));
      }

      if (hasColorOverride) {
        this._gibMesh.setColorAt(idx, getSafeColor(color, 0x38f8ff));
      } else {
        const hex = palette[Math.floor(Math.random() * palette.length)];
        this._gibMesh.setColorAt(idx, _tmpColor.setHex(hex));
      }
    }

    if (this._gibMesh.instanceColor) this._gibMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Projects a blood/pool/scorch/bullet decal using DecalGeometry when targetMesh
   * is provided, with safe oriented quad fallback.
   */
  spawnDecal(kind = 'blood', worldPos, worldNormal, { scale = 0.6, targetMesh = null, color } = {}) {
    if (!worldPos || this._caps.decals <= 0) return null;
    if (this._goreMode === 'off' && (kind === 'blood' || kind === 'pool')) return null;

    _tmpV2.copy(worldNormal || UP_REF);
    if (_tmpV2.lengthSq() < 1e-6) _tmpV2.copy(UP_REF);
    const n = _tmpV2.normalize();

    let texKey = kind;
    let tint = color;
    if (kind === 'blood' || kind === 'pool') {
      if (this._goreMode === 'stylized') {
        texKey = 'energy';
        tint = tint ?? 0x3ef0ff;
      } else {
        tint = tint ?? (kind === 'pool' ? 0x62050d : 0x990c18);
      }
    } else if (kind === 'scorch') {
      tint = tint ?? 0xffffff;
    } else {
      tint = tint ?? 0xffffff;
    }

    const tex = this._textures[texKey] || this._textures.scorch;
    const mat = new THREE.MeshBasicMaterial({
      color: getSafeColor(tint, 0xffffff),
      map: tex || null,
      transparent: true,
      opacity: kind === 'bullet' ? 0.9 : 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      side: THREE.DoubleSide,
    });

    _tmpDecalPos.copy(worldPos);
    let geom = null;
    let usedDecalGeo = false;

    if (this._canUseDecalGeometry(targetMesh)) {
      try {
        _tmpQuat.setFromUnitVectors(FWD_REF, n);
        _tmpEuler.setFromQuaternion(_tmpQuat);
        _tmpEuler.z += Math.random() * Math.PI * 2;
        _tmpDecalSize.set(scale, scale, Math.max(0.35, scale * 0.7));
        const proj = new DecalGeometry(targetMesh, _tmpDecalPos, _tmpEuler, _tmpDecalSize);
        if (proj.attributes?.position?.count >= 3) {
          geom = proj;
          usedDecalGeo = true;
        } else {
          proj.dispose();
        }
      } catch {
        geom = null;
        usedDecalGeo = false;
      }
    }

    const mesh = new THREE.Mesh(geom || this._geoms.plane, mat);
    mesh.renderOrder = 2;

    if (!usedDecalGeo) {
      mesh.position.copy(_tmpDecalPos).addScaledVector(n, 0.025 + Math.random() * 0.015);
      _tmpQuat.setFromUnitVectors(FWD_REF, n);
      mesh.quaternion.copy(_tmpQuat);
      mesh.rotateZ(Math.random() * Math.PI * 2);
      mesh.scale.set(scale, scale, 1);
    }

    this.root.add(mesh);
    const entry = {
      mesh,
      age: 0,
      life: kind === 'scorch' ? 22 : kind === 'bullet' ? 14 : 18,
      baseOpacity: mat.opacity,
    };
    this._decals.push(entry);
    this._trimList(this._decals, this._caps.decals, (it) => this._disposeDecal(it));
    return mesh;
  }

  _spawnSmokePuff(pos, normal, { radius = 1.2, color = 0x262626, opacity = 0.6, life = 1.4, speed = 2.4, additive = false } = {}) {
    if (this._caps.smoke <= 0) return;
    const mat = new THREE.MeshBasicMaterial({
      color: getSafeColor(color, 0x262626),
      transparent: true,
      opacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(this._geoms.sphereLow, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(radius * 0.45);
    this.root.add(mesh);

    const n = normal || UP_REF;
    const vel = new THREE.Vector3(
      n.x * speed + (Math.random() - 0.5) * speed * 1.1,
      n.y * speed + (Math.random() - 0.5) * speed * 1.1,
      n.z * speed + (Math.random() - 0.5) * speed * 1.1,
    );

    const entry = {
      mesh,
      vel,
      age: 0,
      life,
      startScale: radius * 0.45,
      endScale: radius * 1.85,
      baseOpacity: opacity,
      _freezeOrig: null,
    };
    if (this._timeFrozen) this._applyFreezeToEntry('smoke', entry);
    this._smoke.push(entry);
    this._trimList(this._smoke, this._caps.smoke, (it) => this._removeAndDispose(it.mesh));
  }

  /**
   * Fireball + shockwave ring + rising smoke puffs (or towering mushroom cloud for nuke).
   */
  spawnExplosion(pos, normal, { radius = 5, color = 0xff6a1a, smoke = true, shockwave = true, isNuke = false, slowMo = false } = {}) {
    if (!pos || this._caps.explosions <= 0 || this._disposed) return;
    if (normal) {
      _tmpV4.copy(normal);
      if (_tmpV4.lengthSq() < 1e-6) _tmpV4.copy(UP_REF);
    } else {
      this._gravityAt(pos, _tmpV4).negate();
    }
    const n = _tmpV4.normalize();
    const r = Math.max(0.8, radius);

    // Trigger subtle debris slow-mo / hitstop on massive blasts (affects gibs & fragments only)
    if (isNuke) {
      this.triggerDebrisSlowMo(0.42, 0.38);
    } else if (slowMo || r >= 7.5) {
      this.triggerDebrisSlowMo(0.46, 0.32);
    }

    // Core fireball
    const coreMat = new THREE.MeshBasicMaterial({
      color: isNuke ? 0xfff6d1 : 0xffdf7a,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(this._geoms.sphere, coreMat);
    core.position.copy(pos);
    core.scale.setScalar(r * 0.18);
    this.root.add(core);

    const shellMat = new THREE.MeshBasicMaterial({
      color: getSafeColor(color, 0xff6a1a),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shell = new THREE.Mesh(this._geoms.sphere, shellMat);
    shell.position.copy(pos);
    shell.scale.setScalar(r * 0.25);
    this.root.add(shell);

    let ring = null;
    let refractionRing = null;
    let heatHaloRing = null;
    if (shockwave) {
      _tmpQuat.setFromUnitVectors(FWD_REF, n);

      const ringMat = new THREE.MeshBasicMaterial({
        color: isNuke ? 0xffe6a8 : getSafeColor(color, 0xffae52),
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      ring = new THREE.Mesh(this._geoms.torus, ringMat);
      ring.position.copy(pos).addScaledVector(n, 0.25);
      ring.quaternion.copy(_tmpQuat);
      ring.scale.setScalar(r * 0.22);
      this.root.add(ring);

      // Dual-shell outer shimmering translucent refraction torus (WebGPU-safe MeshBasicMaterial)
      const refractMat = new THREE.MeshBasicMaterial({
        color: isNuke ? 0xdff6ff : 0xfff1d8,
        transparent: true,
        opacity: isNuke ? 0.48 : 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      refractionRing = new THREE.Mesh(this._geoms.torusThin, refractMat);
      refractionRing.position.copy(pos).addScaledVector(n, 0.38);
      refractionRing.quaternion.copy(_tmpQuat);
      refractionRing.scale.setScalar(r * 0.3);
      this.root.add(refractionRing);

      // Dual-shell inner heat-halo pulse ring
      const haloMat = new THREE.MeshBasicMaterial({
        color: isNuke ? 0xffd27a : getSafeColor(color, 0xffaa44),
        transparent: true,
        opacity: isNuke ? 0.78 : 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      heatHaloRing = new THREE.Mesh(this._geoms.ring, haloMat);
      heatHaloRing.position.copy(pos).addScaledVector(n, 0.16);
      heatHaloRing.quaternion.copy(_tmpQuat);
      heatHaloRing.scale.setScalar(r * 0.18);
      this.root.add(heatHaloRing);
    }

    let mushroomStem = null;
    let mushroomCap = null;
    if (isNuke) {
      const stemMat = new THREE.MeshBasicMaterial({
        color: 0xff7b29,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      });
      mushroomStem = new THREE.Mesh(this._geoms.cylinder, stemMat);
      mushroomStem.position.copy(pos).addScaledVector(n, r * 0.35);
      _tmpQuat.setFromUnitVectors(UP_REF, n);
      mushroomStem.quaternion.copy(_tmpQuat);
      mushroomStem.scale.set(r * 0.18, r * 0.7, r * 0.18);
      this.root.add(mushroomStem);

      const capMat = new THREE.MeshBasicMaterial({
        color: 0xff5a1a,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      mushroomCap = new THREE.Mesh(this._geoms.torus, capMat);
      mushroomCap.position.copy(pos).addScaledVector(n, r * 0.8);
      _tmpQuat.setFromUnitVectors(FWD_REF, n);
      mushroomCap.quaternion.copy(_tmpQuat);
      mushroomCap.scale.set(r * 0.42, r * 0.42, r * 0.7);
      this.root.add(mushroomCap);
    }

    const entry = {
      core,
      shell,
      ring,
      refractionRing,
      heatHaloRing,
      mushroomStem,
      mushroomCap,
      origin: new THREE.Vector3().copy(pos),
      normal: n.clone(),
      radius: r,
      age: 0,
      life: isNuke ? 2.6 : 0.72 + Math.min(0.6, r * 0.045),
      isNuke,
      _freezeOrig: null,
    };
    if (this._timeFrozen) this._applyFreezeToEntry('explosion', entry);
    this._explosions.push(entry);
    this._trimList(this._explosions, this._caps.explosions, (it) => this._disposeExplosion(it));

    if (smoke) {
      const puffs = isNuke ? 10 : Math.min(6, Math.max(2, Math.round(r * 0.7)));
      for (let i = 0; i < puffs; i++) {
        this._spawnSmokePuff(
          _tmpV3.copy(pos).addScaledVector(n, isNuke ? r * (0.2 + i * 0.1) : 0.2),
          n,
          {
            radius: r * (isNuke ? 0.55 : 0.34),
            color: i % 2 === 0 ? 0x1e1d1c : 0x3b3530,
            opacity: 0.62,
            life: isNuke ? 2.8 + Math.random() * 1.4 : 1.0 + Math.random() * 0.9,
            speed: isNuke ? 4.2 : 2.2 + r * 0.2,
          },
        );
      }
    }

    this.spawnGibs(pos, n, { kind: 'molten', count: isNuke ? 18 : 8, speed: Math.min(24, 7 + r * 1.4) });
  }

  /**
   * Fast luminous projectile tracer line segment (uses thin cylinder for WebGPU consistency).
   */
  spawnTracer(from, to, { color = 0xffdf7a, width = 0.04, life = 0.09 } = {}) {
    if (!from || !to || this._caps.tracers <= 0) return;
    _tmpV1.subVectors(to, from);
    const len = _tmpV1.length();
    if (len < 0.05) return;

    const mat = new THREE.MeshBasicMaterial({
      color: getSafeColor(color, 0xffdf7a),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this._geoms.cylinder, mat);
    mesh.position.copy(from).addScaledVector(_tmpV1, 0.5);
    _tmpV1.normalize();
    _tmpQuat.setFromUnitVectors(UP_REF, _tmpV1);
    mesh.quaternion.copy(_tmpQuat);
    mesh.scale.set(width, len, width);
    this.root.add(mesh);

    const entry = { mesh, age: 0, life: Math.max(0.03, life), _freezeOrig: null };
    if (this._timeFrozen) this._applyFreezeToEntry('tracer', entry);
    this._tracers.push(entry);
    this._trimList(this._tracers, this._caps.tracers, (it) => this._removeAndDispose(it.mesh));
  }

  /**
   * Core + additive glow beam cylinder (Railgun, Plasma, Orbital Ion-Beam).
   */
  spawnBeam(from, to, { color = 0x4ef6ff, radius = 0.14, life = 0.25 } = {}) {
    if (!from || !to || this._caps.beams <= 0) return;
    _tmpV1.subVectors(to, from);
    const len = _tmpV1.length();
    if (len < 0.05) return;
    _tmpMid.copy(from).addScaledVector(_tmpV1, 0.5);
    const dir = _tmpV1.normalize();
    _tmpQuat.setFromUnitVectors(UP_REF, dir);

    const group = new THREE.Group();
    group.position.copy(_tmpMid);
    group.quaternion.copy(_tmpQuat);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(this._geoms.cylinder, coreMat);
    core.scale.set(radius * 0.48, len, radius * 0.48);

    const glowMat = new THREE.MeshBasicMaterial({
      color: getSafeColor(color, 0x4ef6ff),
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Mesh(this._geoms.cylinder, glowMat);
    glow.scale.set(radius * 1.45, len, radius * 1.45);

    group.add(glow, core);
    this.root.add(group);

    const entry = {
      group,
      core,
      glow,
      radius,
      len,
      age: 0,
      life: Math.max(0.05, life),
      _freezeOrig: null,
    };
    if (this._timeFrozen) this._applyFreezeToEntry('beam', entry);
    this._beams.push(entry);
    this._trimList(this._beams, this._caps.beams, (it) => this._removeAndDispose(it.group));
  }

  /**
   * Gravitational singularity sphere + spinning accretion rings.
   * Invokes `onTick(center, radius, dt)` each frame and `onImplode(center, radius)` on collapse.
   */
  spawnSingularity(pos, { radius = 14, duration = 3.2, onTick = null, onImplode = null } = {}) {
    if (!pos || this._caps.singularities <= 0) return null;
    const group = new THREE.Group();
    group.position.copy(pos);

    const horizonMat = new THREE.MeshBasicMaterial({ color: 0x050308 });
    const horizon = new THREE.Mesh(this._geoms.sphere, horizonMat);
    horizon.scale.setScalar(0.15);

    const ringAMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringA = new THREE.Mesh(this._geoms.torus, ringAMat);
    ringA.scale.setScalar(0.5);

    const ringBMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringB = new THREE.Mesh(this._geoms.torus, ringBMat);
    ringB.rotation.x = Math.PI * 0.45;
    ringB.scale.setScalar(0.4);

    group.add(horizon, ringA, ringB);
    this.root.add(group);

    const entry = {
      group,
      horizon,
      ringA,
      ringB,
      center: new THREE.Vector3().copy(pos),
      radius,
      duration: Math.max(0.5, duration),
      age: 0,
      onTick: typeof onTick === 'function' ? onTick : null,
      onImplode: typeof onImplode === 'function' ? onImplode : null,
      _freezeOrig: null,
    };
    if (this._timeFrozen) this._applyFreezeToEntry('singularity', entry);
    this._singularities.push(entry);
    this._trimList(this._singularities, this._caps.singularities, (it) => this._removeAndDispose(it.group));
    return entry;
  }

  /**
   * Flickering napalm fire cluster anchored along surface normal.
   */
  spawnFireCluster(pos, normal, { radius = 2.5, duration = 5 } = {}) {
    if (!pos || this._caps.fires <= 0) return;
    if (normal) {
      _tmpV4.copy(normal);
      if (_tmpV4.lengthSq() < 1e-6) _tmpV4.copy(UP_REF);
    } else {
      this._gravityAt(pos, _tmpV4).negate();
    }
    const n = _tmpV4.normalize();
    const group = new THREE.Group();
    group.position.copy(pos);
    _tmpQuat.setFromUnitVectors(UP_REF, n);
    group.quaternion.copy(_tmpQuat);

    const tongues = [];
    const count = 4;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xff7b1a : 0xffd147,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const cone = new THREE.Mesh(this._geoms.flame, mat);
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const dist = Math.random() * radius * 0.42;
      const h = 0.8 + Math.random() * 1.1;
      cone.position.set(Math.cos(a) * dist, h * 0.45, Math.sin(a) * dist);
      cone.scale.set(0.55 + Math.random() * 0.45, h, 0.55 + Math.random() * 0.45);
      group.add(cone);
      tongues.push({ mesh: cone, baseH: h, phase: Math.random() * Math.PI * 2 });
    }

    this.root.add(group);
    const entry = {
      group,
      tongues,
      age: 0,
      duration: Math.max(0.5, duration),
      emberTimer: 0,
      normal: n.clone(),
      _freezeOrig: null,
    };
    if (this._timeFrozen) this._applyFreezeToEntry('fire', entry);
    this._fires.push(entry);
    this._trimList(this._fires, this._caps.fires, (it) => this._removeAndDispose(it.group));
  }

  /**
   * Advances all active VFX simulations.
   * @param {number} dt
   */
  update(dt) {
    if (this._disposed) return;
    const rawStep = Math.min(Math.max(Number(dt) || 0, 0), 0.1);
    if (rawStep <= 0) return;

    // Time-Stop freeze: suspend all dynamic simulations in mid-air with subtle cyan shimmer
    if (this._timeFrozen) {
      this._timeFreezePhase += rawStep;
      const shimmer = 0.48 + 0.16 * Math.sin(this._timeFreezePhase * 4.5);
      if (this._gibMesh?.material && 'emissiveIntensity' in this._gibMesh.material) {
        this._gibMesh.material.emissiveIntensity = shimmer;
      }
      if (this._trailMesh?.material) {
        this._trailMesh.material.opacity = 0.84 + 0.12 * Math.sin(this._timeFreezePhase * 6.0);
      }
      return;
    }

    // Brief kinetic pulse right after unfreezing
    let pulseBoost = 1.0;
    if (this._unfreezePulse > 0) {
      this._unfreezePulse = Math.max(0, this._unfreezePulse - rawStep / 0.35);
      pulseBoost = 1.0 + this._unfreezePulse * 0.32;
    }
    const step = Math.min(0.14, rawStep * pulseBoost);

    // 0. Smoothly recover debris slow-mo / hitstop factor back to 1.0
    if (this._debrisTimeScale < 1.0) {
      this._debrisSlowMoTimer += step;
      const u = Math.min(1, this._debrisSlowMoTimer / this._debrisSlowMoDuration);
      const eased = 1 - Math.pow(1 - u, 2);
      this._debrisTimeScale = u >= 1 ? 1.0 : this._debrisSlowMoStart + (1.0 - this._debrisSlowMoStart) * eased;
    }
    const debrisStep = step * this._debrisTimeScale;

    // 1. Pooled instanced gibs (uses debrisStep for juicy slow-mo crunch)
    if (this._gibMesh) {
      let dirty = false;
      for (let i = 0; i < this._gibs.length; i++) {
        const g = this._gibs[i];
        if (!g.active) continue;
        dirty = true;
        g.age += debrisStep;
        if (g.age >= g.life) {
          g.active = false;
          this._gibMesh.setMatrixAt(i, _tmpHideMat);
          continue;
        }
        const grav = this._gravityAt(g.pos, _tmpV1);
        g.vel.addScaledVector(grav, 18.5 * g.gravityScale * debrisStep);
        g.vel.multiplyScalar(Math.max(0, 1 - debrisStep * 0.45));
        g.pos.addScaledVector(g.vel, debrisStep);
        g.rot.x += g.angVel.x * debrisStep;
        g.rot.y += g.angVel.y * debrisStep;
        g.rot.z += g.angVel.z * debrisStep;

        const t = g.age / g.life;
        const fade = t > 0.7 ? Math.max(0.01, (1 - t) / 0.3) : 1;
        _tmpQuat.setFromEuler(g.rot);
        _tmpScale.copy(g.scaleVec).multiplyScalar(fade);
        _tmpMat4.compose(g.pos, _tmpQuat, _tmpScale);
        this._gibMesh.setMatrixAt(i, _tmpMat4);
      }
      if (dirty) this._gibMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Fractured mesh pieces (uses RigidDebrisWorld spherical/floor bounce when active)
    const useRigid =
      Boolean(this._rigidWorld) &&
      (this._planetRadius > 0 || this._floorY !== null) &&
      this._rigidWorld.getTotalCount() > 0;
    if (useRigid) {
      this._rigidEnv.planetRadius = this._planetRadius;
      this._rigidEnv.planetCenter = this._planetCenter;
      this._rigidEnv.floorY = this._floorY;
      this._rigidEnv.getSurfaceRadius = this._getSurfaceRadius;
      this._rigidWorld.update(debrisStep, this._rigidEnv);
    }

    for (let i = this._fragments.length - 1; i >= 0; i--) {
      const f = this._fragments[i];
      f.age += debrisStep;
      if (f.age >= f.life) {
        this._disposeFragment(f);
        this._fragments.splice(i, 1);
        continue;
      }
      if (useRigid && f.rigidBody) {
        f.vel.copy(f.rigidBody.vel);
        f.angVel.copy(f.rigidBody.angVel);
        f.bounces = f.rigidBody.bounces;
      } else {
        const grav = this._gravityAt(f.mesh.position, _tmpV1);
        f.vel.addScaledVector(grav, 16.5 * debrisStep);
        f.vel.multiplyScalar(Math.max(0, 1 - debrisStep * 0.32));
        f.mesh.position.addScaledVector(f.vel, debrisStep);
        f.mesh.rotation.x += f.angVel.x * debrisStep;
        f.mesh.rotation.y += f.angVel.y * debrisStep;
        f.mesh.rotation.z += f.angVel.z * debrisStep;
      }

      const t = f.age / f.life;
      if (t > 0.65) {
        const op = Math.max(0, (1 - t) / 0.35);
        for (const m of f.materials) {
          if (m) m.opacity = op;
        }
      }
    }

    // 2b. Pooled debris velocity streak trails (zero-GC, capped per tier, goreMode-aware)
    if (this._trailMesh && this._trailCap > 0) {
      const prevActive = this._activeTrailCount;
      let used = 0;
      const cap = this._trailCap;
      const goreOff = this._goreMode === 'off';
      const offPalette = TRAIL_PALETTES.off;

      // Fast fractured shards first
      for (let i = 0; i < this._fragments.length && used < cap; i++) {
        const f = this._fragments[i];
        const speedSq = f.vel.lengthSq();
        if (speedSq < 9.0) continue;
        const speed = Math.sqrt(speedSq);
        const t = f.age / f.life;
        const fade = t > 0.65 ? Math.max(0.05, (1 - t) / 0.35) : 1;
        const segLen = Math.min(2.1, Math.max(0.28, speed * 0.075)) * fade;
        const width = (0.95 + fade * 0.45);
        _tmpTrailDir.copy(f.vel).multiplyScalar(1 / speed);
        _tmpMid.copy(f.mesh.position).addScaledVector(_tmpTrailDir, -segLen * 0.5);
        _tmpQuat.setFromUnitVectors(UP_REF, _tmpTrailDir);
        _tmpScale.set(width, segLen, width);
        _tmpMat4.compose(_tmpMid, _tmpQuat, _tmpScale);
        this._trailMesh.setMatrixAt(used, _tmpMat4);
        const hex = goreOff ? offPalette[i % offPalette.length] : (f.trailColorHex ?? 0xffae26);
        this._trailMesh.setColorAt(used, _tmpColor.setHex(hex));
        used++;
      }

      // Fast pooled gibs & molten sparks
      for (let i = 0; i < this._gibs.length && used < cap; i++) {
        const g = this._gibs[i];
        if (!g.active) continue;
        const speedSq = g.vel.lengthSq();
        if (speedSq < 16.0) continue;
        const speed = Math.sqrt(speedSq);
        const t = g.age / g.life;
        const fade = t > 0.65 ? Math.max(0.05, (1 - t) / 0.35) : 1;
        const segLen = Math.min(1.65, Math.max(0.22, speed * 0.06)) * fade;
        const width = (g.glow ? 0.72 : 0.88) * fade;
        _tmpTrailDir.copy(g.vel).multiplyScalar(1 / speed);
        _tmpMid.copy(g.pos).addScaledVector(_tmpTrailDir, -segLen * 0.5);
        _tmpQuat.setFromUnitVectors(UP_REF, _tmpTrailDir);
        _tmpScale.set(width, segLen, width);
        _tmpMat4.compose(_tmpMid, _tmpQuat, _tmpScale);
        this._trailMesh.setMatrixAt(used, _tmpMat4);
        const hex = goreOff ? offPalette[i % offPalette.length] : (g.trailColorHex ?? 0xffae26);
        this._trailMesh.setColorAt(used, _tmpColor.setHex(hex));
        used++;
      }

      for (let i = used; i < prevActive; i++) {
        this._trailMesh.setMatrixAt(i, _tmpHideMat);
      }
      this._activeTrailCount = used;
      if (used > 0 || prevActive > 0) {
        this._trailMesh.instanceMatrix.needsUpdate = true;
        if (used > 0 && this._trailMesh.instanceColor) this._trailMesh.instanceColor.needsUpdate = true;
      }
    }

    // 3. Explosions (including dual-shell shockwave refraction & heat-halo pulse rings)
    for (let i = this._explosions.length - 1; i >= 0; i--) {
      const ex = this._explosions[i];
      ex.age += step;
      const t = ex.age / ex.life;
      if (t >= 1) {
        this._disposeExplosion(ex);
        this._explosions.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = Math.max(0, 1 - Math.pow(t, 1.35));

      ex.core.scale.setScalar(ex.radius * (0.2 + easeOut * 0.72));
      ex.core.material.opacity = fade * 0.96;

      ex.shell.scale.setScalar(ex.radius * (0.3 + easeOut * 1.15));
      ex.shell.material.opacity = fade * 0.76;

      if (ex.ring) {
        ex.ring.scale.setScalar(ex.radius * (0.28 + easeOut * (ex.isNuke ? 2.4 : 1.7)));
        ex.ring.material.opacity = Math.max(0, 1 - t) * 0.85;
      }

      if (ex.refractionRing) {
        const shimmer = 0.85 + 0.15 * Math.sin(ex.age * 28);
        const refScale = ex.radius * (0.34 + easeOut * (ex.isNuke ? 3.2 : 2.35));
        ex.refractionRing.scale.set(refScale, refScale, refScale * (0.75 + 0.25 * shimmer));
        ex.refractionRing.material.opacity = Math.max(0, 1 - t) * (ex.isNuke ? 0.46 : 0.34) * shimmer;
      }

      if (ex.heatHaloRing) {
        const pulse = 1 + Math.sin(ex.age * 22) * 0.06;
        const haloScale = ex.radius * (0.2 + easeOut * (ex.isNuke ? 1.85 : 1.35)) * pulse;
        ex.heatHaloRing.scale.setScalar(haloScale);
        ex.heatHaloRing.material.opacity = Math.max(0, 1 - Math.pow(t, 1.15)) * (ex.isNuke ? 0.76 : 0.6);
      }

      if (ex.isNuke && ex.mushroomStem && ex.mushroomCap) {
        const h = ex.radius * (0.45 + easeOut * 2.2);
        ex.mushroomStem.scale.set(ex.radius * (0.16 + easeOut * 0.22), h, ex.radius * (0.16 + easeOut * 0.22));
        ex.mushroomStem.position.copy(ex.origin).addScaledVector(ex.normal, h * 0.5);
        ex.mushroomStem.material.opacity = fade * 0.82;

        ex.mushroomCap.position.copy(ex.origin).addScaledVector(ex.normal, h);
        ex.mushroomCap.scale.set(ex.radius * (0.42 + easeOut * 0.95), ex.radius * (0.42 + easeOut * 0.95), ex.radius * (0.55 + easeOut * 0.8));
        ex.mushroomCap.material.opacity = fade * 0.9;
      }
    }

    // 4. Smoke puffs
    for (let i = this._smoke.length - 1; i >= 0; i--) {
      const s = this._smoke[i];
      s.age += step;
      const t = s.age / s.life;
      if (t >= 1) {
        this._removeAndDispose(s.mesh);
        this._smoke.splice(i, 1);
        continue;
      }
      s.vel.multiplyScalar(Math.max(0, 1 - step * 1.6));
      s.mesh.position.addScaledVector(s.vel, step);
      const sc = s.startScale + (s.endScale - s.startScale) * t;
      s.mesh.scale.setScalar(sc);
      s.mesh.material.opacity = s.baseOpacity * (1 - t);
    }

    // 5. Tracers
    for (let i = this._tracers.length - 1; i >= 0; i--) {
      const tr = this._tracers[i];
      tr.age += step;
      const t = tr.age / tr.life;
      if (t >= 1) {
        this._removeAndDispose(tr.mesh);
        this._tracers.splice(i, 1);
        continue;
      }
      tr.mesh.material.opacity = Math.max(0, 1 - t);
    }

    // 6. Beams
    for (let i = this._beams.length - 1; i >= 0; i--) {
      const b = this._beams[i];
      b.age += step;
      const t = b.age / b.life;
      if (t >= 1) {
        this._removeAndDispose(b.group);
        this._beams.splice(i, 1);
        continue;
      }
      const shrink = Math.max(0.08, 1 - t * 0.85);
      b.core.scale.set(b.radius * 0.48 * shrink, b.len, b.radius * 0.48 * shrink);
      b.glow.scale.set(b.radius * 1.45 * shrink, b.len, b.radius * 1.45 * shrink);
      b.core.material.opacity = Math.max(0, 1 - t);
      b.glow.material.opacity = Math.max(0, (1 - t) * 0.72);
    }

    // 7. Singularities
    for (let i = this._singularities.length - 1; i >= 0; i--) {
      const sg = this._singularities[i];
      sg.age += step;
      const t = sg.age / sg.duration;
      if (t >= 1) {
        if (sg.onImplode) {
          try {
            sg.onImplode(sg.center, sg.radius);
          } catch {
            // Keep VFX loop resilient
          }
        }
        this._gravityAt(sg.center, _tmpSingNorm).negate();
        if (_tmpSingNorm.lengthSq() < 1e-6) _tmpSingNorm.copy(UP_REF);
        this.spawnExplosion(sg.center, _tmpSingNorm, {
          radius: Math.max(4, sg.radius * 0.65),
          color: 0xa855f7,
          smoke: true,
          shockwave: true,
        });
        this._removeAndDispose(sg.group);
        this._singularities.splice(i, 1);
        continue;
      }

      const pulse = Math.sin(sg.age * 16) * 0.12;
      const growth = Math.sin(Math.min(1, t) * Math.PI * 0.85);
      sg.horizon.scale.setScalar(Math.max(0.25, growth * 2.1 + pulse));
      sg.ringA.scale.setScalar(Math.max(0.5, growth * 3.8 + pulse * 2));
      sg.ringB.scale.setScalar(Math.max(0.45, growth * 3.0 - pulse * 1.5));
      sg.ringA.rotation.z += step * 5.2;
      sg.ringB.rotation.y += step * 6.8;

      if (sg.onTick) {
        try {
          sg.onTick(sg.center, sg.radius, step);
        } catch {
          // Keep VFX loop resilient
        }
      }
    }

    // 8. Napalm fire clusters
    for (let i = this._fires.length - 1; i >= 0; i--) {
      const fc = this._fires[i];
      fc.age += step;
      const t = fc.age / fc.duration;
      if (t >= 1) {
        this._removeAndDispose(fc.group);
        this._fires.splice(i, 1);
        continue;
      }
      const fade = t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;
      for (const tg of fc.tongues) {
        const flick = 0.75 + Math.sin(fc.age * 19 + tg.phase) * 0.35;
        tg.mesh.scale.y = tg.baseH * flick * (0.45 + 0.55 * fade);
        tg.mesh.position.y = tg.mesh.scale.y * 0.45;
        tg.mesh.material.opacity = 0.86 * fade;
      }
      fc.emberTimer += step;
      if (fc.emberTimer > 0.28) {
        fc.emberTimer = 0;
        this.spawnGibs(fc.group.position, fc.normal, { kind: 'spark', count: 2, speed: 4.5 });
      }
    }

    // 9. Decals fade
    for (let i = this._decals.length - 1; i >= 0; i--) {
      const d = this._decals[i];
      d.age += step;
      if (d.age >= d.life) {
        this._disposeDecal(d);
        this._decals.splice(i, 1);
        continue;
      }
      const t = d.age / d.life;
      if (t > 0.75) {
        d.mesh.material.opacity = d.baseOpacity * Math.max(0, (1 - t) / 0.25);
      }
    }
  }

  resetAll() {
    this._debrisTimeScale = 1.0;
    this._debrisSlowMoStart = 1.0;
    this._debrisSlowMoTimer = 0;

    this._timeFrozen = false;
    this._timeFreezePhase = 0;
    this._unfreezePulse = 0;
    this._restoreGlobalFreezeTints();

    if (this._rigidWorld) {
      this._rigidWorld.clear();
    }

    if (this._gibMesh) {
      for (let i = 0; i < this._gibs.length; i++) {
        this._gibs[i].active = false;
        this._gibMesh.setMatrixAt(i, _tmpHideMat);
      }
      this._gibMesh.instanceMatrix.needsUpdate = true;
    }

    if (this._trailMesh) {
      for (let i = 0; i < this._trailCap; i++) {
        this._trailMesh.setMatrixAt(i, _tmpHideMat);
      }
      this._trailMesh.instanceMatrix.needsUpdate = true;
      this._activeTrailCount = 0;
    }

    for (const f of this._fragments) this._disposeFragment(f);
    this._fragments.length = 0;

    for (const d of this._decals) this._disposeDecal(d);
    this._decals.length = 0;

    for (const ex of this._explosions) this._disposeExplosion(ex);
    this._explosions.length = 0;

    for (const s of this._smoke) this._removeAndDispose(s.mesh);
    this._smoke.length = 0;

    for (const tr of this._tracers) this._removeAndDispose(tr.mesh);
    this._tracers.length = 0;

    for (const b of this._beams) this._removeAndDispose(b.group);
    this._beams.length = 0;

    for (const sg of this._singularities) this._removeAndDispose(sg.group);
    this._singularities.length = 0;

    for (const fc of this._fires) this._removeAndDispose(fc.group);
    this._fires.length = 0;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.resetAll();
    this._rigidWorld = null;
    if (this._gibMesh) {
      this.root.remove(this._gibMesh);
      this._gibMesh.material.dispose();
      this._gibMesh = null;
      this._gibMatOrig = null;
    }
    this._gibs.length = 0;
    if (this._trailMesh) {
      this.root.remove(this._trailMesh);
      this._trailMesh.material.dispose();
      this._trailMesh = null;
      this._trailMatOrig = null;
    }
    this._trailCap = 0;
    this._activeTrailCount = 0;
    for (const key of Object.keys(this._geoms)) {
      const geom = this._geoms[key];
      if (geom && typeof geom.dispose === 'function') geom.dispose();
      this._geoms[key] = null;
    }
    this._sharedGeomSet.clear();
    for (const key of Object.keys(this._textures)) {
      const tex = this._textures[key];
      if (tex && typeof tex.dispose === 'function') tex.dispose();
      this._textures[key] = null;
    }
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}
