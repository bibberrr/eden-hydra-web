// EDEN // HYDRA — Planet Destruction Engine
// Spherical-planet weapon execution, entity/ecosystem/building destruction,
// Genesis Apocalypse powers, persistent tectonic core crack & instant world restore.
// WebGPU-safe: uses only MeshBasicMaterial, MeshStandardMaterial, LineBasicMaterial & CanvasTexture.
import * as THREE from 'three/webgpu';
import { Fs } from '../wasm-eden.js';

const INVALID_ID = 4294967295;
const MAX_ACTIVE_FIRES = 28;
const MAX_ACTIVE_METEORS = 28;
const MAX_ACTIVE_WAVES = 24;
const MAX_DELAYED_EVENTS = 64;
const MAX_BURN_PATCHES = 20;
const MAX_RESTORE_PER_TYPE = 80;
const MAX_OBSTACLE_HITS_PER_BLAST = 96;
const MAX_ORG_HITS_PER_BLAST = 160;
const MAX_BLAST_QUEUE = 24;
const MAX_CRATER_RECORDS = 32;
const CRATER_LAKE_THRESHOLD = 0.45;
const CRATER_HEAL_RATE = 0.012;
const CRATER_RAIN_HEAL_MULT = 3.2;
const BLAST_COALESCE_DIST = 1.6;
const BLAST_COALESCE_DIST_SQ = BLAST_COALESCE_DIST * BLAST_COALESCE_DIST;
const OBSTACLE_KINDS = ['rainforest', 'temperate', 'boreal', 'palm', 'desert', 'iceberg', 'coral', 'biolum'];
const OBSTACLE_MAT_KIND = {
  rainforest: 'wood',
  temperate: 'wood',
  boreal: 'wood',
  palm: 'wood',
  desert: 'stone',
  iceberg: 'stone',
  coral: 'stone',
  biolum: 'molten',
};
const TEX_SLOTS = ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap'];
const WEAPON_SLOT_IDS = Object.freeze([
  'chainsaw',
  'shotgun',
  'minigun',
  'railgun',
  'rocket',
  'flamethrower',
  'plasma',
  'nuke',
]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isFiniteVec3(v) {
  return !!(v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z));
}

function isValidVecInput(v) {
  if (!v) return false;
  if (Array.isArray(v) && v.length >= 3) {
    return Number.isFinite(Number(v[0])) && Number.isFinite(Number(v[1])) && Number.isFinite(Number(v[2]));
  }
  if (typeof v === 'object' && 'x' in v) {
    return Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y)) && Number.isFinite(Number(v.z));
  }
  return false;
}

function safeNormalize(v, fallbackX = 0, fallbackY = 1, fallbackZ = 0) {
  const lenSq = v.lengthSq();
  if (!Number.isFinite(lenSq) || lenSq < 1e-8) {
    v.set(fallbackX, fallbackY, fallbackZ);
  } else {
    v.multiplyScalar(1 / Math.sqrt(lenSq));
  }
  return v;
}

function ensureFiniteTransform(obj) {
  if (!obj) return;
  if (obj.position && !isFiniteVec3(obj.position)) obj.position.set(0, 0, 0);
  if (obj.scale && (!isFiniteVec3(obj.scale) || obj.scale.lengthSq() < 1e-10)) obj.scale.set(1, 1, 1);
  if (obj.rotation) {
    if (!Number.isFinite(obj.rotation.x)) obj.rotation.x = 0;
    if (!Number.isFinite(obj.rotation.y)) obj.rotation.y = 0;
    if (!Number.isFinite(obj.rotation.z)) obj.rotation.z = 0;
  }
}

function createZeroMatrix() {
  return new THREE.Matrix4().makeScale(0, 0, 0);
}

/**
 * Generates a high-contrast CanvasTexture of branching glowing tectonic lava fissures
 * on a transparent background so a NormalBlending sphere shell wraps Planet Eden cleanly on WebGPU & WebGL2.
 */
function createCrackTexture() {
  const width = 1024;
  const height = 512;
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!canvas) return null;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.clearRect(0, 0, width, height);

  // Deterministic pseudo-random generator for reproducible dramatic fissures
  let seed = 918273645;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const drawCrackBranch = (x, y, angle, length, widthPx, depth) => {
    if (depth <= 0 || length < 8 || widthPx < 0.8) return;
    let cx = x;
    let cy = y;
    let ang = angle;
    const steps = Math.max(4, Math.floor(length / 12));
    const pts = [[cx, cy]];
    for (let s = 0; s < steps; s++) {
      ang += (rnd() - 0.5) * 0.65;
      const stepLen = length / steps;
      cx += Math.cos(ang) * stepLen;
      cy += Math.sin(ang) * stepLen;
      pts.push([cx, cy]);
      if (depth > 1 && s > 1 && rnd() < 0.28) {
        const side = rnd() < 0.5 ? -1 : 1;
        drawCrackBranch(cx, cy, ang + side * (0.45 + rnd() * 0.65), length * (0.45 + rnd() * 0.3), widthPx * 0.62, depth - 1);
      }
    }

    const strokePoly = (strokeStyle, lineWidth) => {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = ((pts[i][0] % width) + width) % width;
        const py = clamp(pts[i][1], 4, height - 4);
        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          const prevX = ((pts[i - 1][0] % width) + width) % width;
          if (Math.abs(px - prevX) > width * 0.5) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    };

    // Outer magma glow -> orange crust -> molten white-yellow core
    strokePoly('rgba(255, 42, 0, 0.28)', widthPx * 4.4);
    strokePoly('rgba(255, 96, 12, 0.55)', widthPx * 2.2);
    strokePoly('rgba(255, 196, 52, 0.88)', widthPx * 0.95);
    strokePoly('rgba(255, 250, 214, 1.0)', Math.max(1.0, widthPx * 0.42));
  };

  // Primary equatorial & diagonal planetary fault lines
  const majorFaults = 9;
  for (let i = 0; i < majorFaults; i++) {
    const startX = (i / majorFaults) * width + rnd() * 60;
    const startY = 80 + rnd() * (height - 160);
    const baseAngle = (rnd() - 0.5) * 1.9 + (i % 2 === 0 ? 0.35 : -0.35);
    drawCrackBranch(startX, startY, baseAngle, 210 + rnd() * 200, 5.2 + rnd() * 3.0, 3);
    drawCrackBranch(startX, startY, baseAngle + Math.PI, 170 + rnd() * 170, 4.4 + rnd() * 2.4, 3);
  }

  // Hot glowing magma nodes at major intersections
  for (let i = 0; i < 14; i++) {
    const gx = rnd() * width;
    const gy = 65 + rnd() * (height - 130);
    const rad = 18 + rnd() * 36;
    const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
    grad.addColorStop(0, 'rgba(255, 245, 190, 0.92)');
    grad.addColorStop(0.28, 'rgba(255, 128, 16, 0.65)');
    grad.addColorStop(0.65, 'rgba(220, 30, 0, 0.25)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function disposeMaterial(mat, disposedTex) {
  if (!mat) return;
  for (let i = 0; i < TEX_SLOTS.length; i++) {
    const tex = mat[TEX_SLOTS[i]];
    if (tex?.dispose && (!disposedTex || !disposedTex.has(tex))) {
      disposedTex?.add(tex);
      tex.dispose();
    }
  }
  mat.dispose?.();
}

function disposeObject3D(obj, skipGeoms = null, skipMats = null) {
  if (!obj) return;
  const disposedTex = new Set();
  const disposedGeoms = new Set();
  const disposedMats = new Set();
  const visit = (child) => {
    const g = child.geometry;
    if (g?.dispose && !disposedGeoms.has(g) && (!skipGeoms || !skipGeoms.has(g))) {
      disposedGeoms.add(g);
      g.dispose();
    }
    const mat = child.material;
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) {
        const m = mat[i];
        if (m && !disposedMats.has(m) && (!skipMats || !skipMats.has(m))) {
          disposedMats.add(m);
          disposeMaterial(m, disposedTex);
        }
      }
    } else if (mat && !disposedMats.has(mat) && (!skipMats || !skipMats.has(mat))) {
      disposedMats.add(mat);
      disposeMaterial(mat, disposedTex);
    }
  };
  if (typeof obj.traverse === 'function') obj.traverse(visit);
  else visit(obj);
}

export class PlanetDestructionEngine {
  constructor({ pipeline = null, destroyVfx = null, destroyAudio = null, destroyArsenal = null, toasts = null, cosmos = null } = {}) {
    this._pipeline = pipeline;
    this._vfx = destroyVfx;
    this._audio = destroyAudio;
    this._arsenal = destroyArsenal;
    this._toasts = toasts;
    this._cosmos = cosmos;

    this._disposed = false;
    this._time = 0;

    // Saved restoration snapshots for instant, lossless Herstel Wereld
    this._destroyedObstacles = new Map(); // key `${kind}:${index}` -> { kind, index, obs, origMatrix }
    this._destroyedBuildings = new Map(); // id -> { id, entry, parent, origHealth }
    this._damagedBuildings = new Map(); // id -> { entry, origHealth }
    this._destroyedResources = new Map(); // id -> { id, entry, parent }
    this._destroyedLandmarks = new Map(); // biome -> { biome, info, origScale, origVisible, origHp }
    this._damagedLandmarks = new Map(); // biome -> { info, origHp }
    this._destroyedCrystals = []; // { data, parent }
    this._deadBirds = new Set(); // bird index
    this._deadMantas = new Set(); // manta index
    this._killedCounts = { plant: 0, herb: 0, carn: 0, hum: 0 };
    this._fireflyBaseOpacity = null;
    this._fireflyDim = 0;

    // Persistent planetary destruction state
    this._coreCracked = false;
    this._crackGroup = null;
    this._crackTex = null;
    this._crackShellMat = null;
    this._crackInnerMat = null;
    this._crackLinesMat = null;
    this._crackPulse = 0;

    // Shared reusable geometries & materials (lazily initialized, deterministically disposed)
    this._sharedMeteorGeom = null;
    this._sharedMeteorMat = null;
    this._sharedMeteorTrailGeom = null;
    this._sharedMeteorTrailMat = null;
    this._sharedWaveRingGeom = null;
    this._sharedBioSphereGeom = null;
    this._sharedLakeDiscGeom = null;
    this._sharedGeoms = new Set();
    this._sharedMats = new Set();

    // Time-Stop projectile/hazard freeze flag
    this._timeFrozen = false;

    // Healing-Land & crater-to-lake recovery tracking (capped at MAX_CRATER_RECORDS)
    this._craterRecords = []; // { localCenter, localNormal, radius, age, healing, lakeFormed, lakeMesh }
    this._craterLakes = []; // { mesh, mat, baseScale, phase, record }

    // Active animations & delayed hazards
    this._meteors = []; // { mesh, trail, startLocal, targetLocal, t, dur, power }
    this._delayedEvents = []; // { delay, fn }
    this._waves = []; // { mesh, mat, age, dur, startScale, maxScale, baseScale }
    this._burnPatches = []; // { localPos, radius, age, dur, tickAcc }

    // 1-blast-per-tick detonation throttle queue (coalesces nearby pending blasts)
    this._blastQueue = []; // { localPos, localNormal, radius, craterRadius, damage, knockback, ... }
    this._blastExecutedThisTick = false;
    this._blastColorA = new THREE.Color();
    this._blastColorB = new THREE.Color();

    // Reusable zero-GC math temporaries (strictly partitioned by call layer to avoid aliasing)
    this._zeroMatrix = createZeroMatrix();
    this._identityQuat = new THREE.Quaternion();
    this._upRef = new THREE.Vector3(0, 1, 0);
    this._xRef = new THREE.Vector3(1, 0, 0);
    this._zRef = new THREE.Vector3(0, 0, 1);
    this._coordInvQuat = new THREE.Quaternion();

    // Aim layer
    this._aimOrigin = new THREE.Vector3();
    this._aimDir = new THREE.Vector3(0, 0, -1);
    this._aimHitWorld = new THREE.Vector3();
    this._aimHitNormal = new THREE.Vector3(0, 1, 0);
    this._aimHitLocal = new THREE.Vector3();
    this._aimLocalNormal = new THREE.Vector3(0, 1, 0);
    this._aimCandPosA = new THREE.Vector3();
    this._aimCandNormA = new THREE.Vector3();
    this._aimCandPosB = new THREE.Vector3();
    this._aimCandNormB = new THREE.Vector3();
    this._aimResult = {
      origin: this._aimOrigin,
      direction: this._aimDir,
      hitWorld: this._aimHitWorld,
      hitNormal: this._aimHitNormal,
      hitLocal: this._aimHitLocal,
      localNormal: this._aimLocalNormal,
      camera: null,
      hitSurface: true,
      isSky: false,
      isWater: false,
      hitCosmos: false,
      cosmosBodyId: null,
      cosmosTargetId: null,
    };

    // Weapon / Apocalypse action layer
    this._wpVecA = new THREE.Vector3();
    this._wpVecB = new THREE.Vector3();
    this._wpVecC = new THREE.Vector3();
    this._wpVecD = new THREE.Vector3();
    this._wpNormal = new THREE.Vector3();
    this._wpTan = new THREE.Vector3();
    this._wpBitan = new THREE.Vector3();
    this._wpAxis = new THREE.Vector3();
    this._wpQuat = new THREE.Quaternion();
    this._aliveObsBuf = [];

    // Beam layer
    this._beamStartL = new THREE.Vector3();
    this._beamDirL = new THREE.Vector3();
    this._beamSampleL = new THREE.Vector3();
    this._beamSampleN = new THREE.Vector3();

    // Detonate layer
    this._detWorldPos = new THREE.Vector3();
    this._detWorldNorm = new THREE.Vector3();
    this._detFirePos = new THREE.Vector3();
    this._detTan = new THREE.Vector3();
    this._detBitan = new THREE.Vector3();
    this._detLocal = new THREE.Vector3();
    this._detNormal = new THREE.Vector3();

    // Area damage layer
    this._dmgCenterW = new THREE.Vector3();
    this._dmgNormW = new THREE.Vector3();
    this._dmgCenterL = new THREE.Vector3();
    this._dmgNormL = new THREE.Vector3();
    this._dmgObsDir = new THREE.Vector3();
    this._dmgOrgPos = new THREE.Vector3();
    this._dmgAgentPos = new THREE.Vector3();
    this._dmgWorldA = new THREE.Vector3();
    this._dmgWorldB = new THREE.Vector3();
    this._dmgWorldN = new THREE.Vector3();
    this._dmgFirePos = new THREE.Vector3();
    this._dmgTmpMat = new THREE.Matrix4();
    this._dmgDirtyMeshes = new Set();
    this._dmgToRemove = [];
    this._dmgToRemoveRes = [];
    this._obsBuf = [];

    // Frame update & singularity tick layer
    this._updVecA = new THREE.Vector3();
    this._updVecB = new THREE.Vector3();
    this._updNormal = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
  }

  attachDeps({ pipeline, destroyVfx, destroyAudio, destroyArsenal, toasts, cosmos } = {}) {
    if (pipeline !== undefined) this._pipeline = pipeline;
    if (destroyVfx !== undefined) this._vfx = destroyVfx;
    if (destroyAudio !== undefined) this._audio = destroyAudio;
    if (destroyArsenal !== undefined) this._arsenal = destroyArsenal;
    if (toasts !== undefined) this._toasts = toasts;
    if (cosmos !== undefined) this._cosmos = cosmos;
    return this;
  }

  // ---------- Convenience Accessors ----------

  get _planet() {
    return this._pipeline?.planet ?? null;
  }

  get _renderer() {
    return this._planet?.renderer ?? null;
  }

  get _eco() {
    return this._renderer?.biomeEcosystem ?? null;
  }

  get _wasm() {
    return this._planet?.wasm ?? null;
  }

  get _voxelCrust() {
    return this._renderer?.voxelCrust ?? this._pipeline?.planet?.voxelCrust ?? null;
  }

  get _vfxCore() {
    return this._renderer?.visualEffects ?? this._pipeline?.visualEffects ?? null;
  }

  get _planetGroup() {
    return this._renderer?.planetGroup ?? null;
  }

  get _planetRadius() {
    const r = Number(this._renderer?.planetRadius ?? this._eco?.planetRadius ?? 50);
    return Number.isFinite(r) && r > 1 ? r : 50;
  }

  _getGoreMode() {
    const m = this._vfx?.goreMode ?? this._vfx?._goreMode ?? this._arsenal?._goreMode;
    return m === 'off' || m === 'stylized' || m === 'brutal' ? m : 'brutal';
  }

  _getOrganismDataSafe() {
    const wasm = this._wasm;
    if (!wasm || typeof wasm.getOrganismData !== 'function') return null;
    try {
      const data = wasm.getOrganismData();
      if (
        !data
        || !Number.isFinite(data.count)
        || data.count <= 0
        || !data.alive
        || !data.healths
        || !data.positionsX
        || !data.positionsZ
        || !data.types
      ) {
        return null;
      }
      return data;
    } catch {
      return null;
    }
  }

  _isWaterAtWorldPos(worldPos) {
    if (!isFiniteVec3(worldPos)) return false;
    try {
      const surf = this._renderer?.getSurfaceInfoAtWorldPos?.(worldPos);
      if (surf) return !!(surf.isOverWater || surf.isWater);
    } catch {
      // Ignore missing surface callback
    }
    return false;
  }

  _pushDelayedEvent(delay, fn) {
    if (this._disposed || typeof fn !== 'function') return;
    if (this._delayedEvents.length >= MAX_DELAYED_EVENTS) {
      this._delayedEvents.shift();
    }
    this._delayedEvents.push({ delay: Math.max(0, Number(delay) || 0), fn });
  }

  // ---------- Shared GPU Resources ----------

  _ensureMeteorShared() {
    if (!this._sharedMeteorGeom) {
      this._sharedMeteorGeom = new THREE.DodecahedronGeometry(0.95, 0);
      this._sharedGeoms.add(this._sharedMeteorGeom);
    }
    if (!this._sharedMeteorMat) {
      this._sharedMeteorMat = new THREE.MeshStandardMaterial({
        color: 0x3b261c,
        emissive: new THREE.Color(0xff5a12),
        emissiveIntensity: 2.2,
        roughness: 0.75,
      });
      this._sharedMats.add(this._sharedMeteorMat);
    }
    if (!this._sharedMeteorTrailGeom) {
      this._sharedMeteorTrailGeom = new THREE.BufferGeometry();
      this._sharedMeteorTrailGeom.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 1], 3));
      this._sharedGeoms.add(this._sharedMeteorTrailGeom);
    }
    if (!this._sharedMeteorTrailMat) {
      this._sharedMeteorTrailMat = new THREE.LineBasicMaterial({ color: 0xff8c2a, transparent: true, opacity: 0.9 });
      this._sharedMats.add(this._sharedMeteorTrailMat);
    }
  }

  _ensureWaveRingGeom() {
    if (!this._sharedWaveRingGeom) {
      this._sharedWaveRingGeom = new THREE.RingGeometry(0.76, 1.0, 32);
      this._sharedGeoms.add(this._sharedWaveRingGeom);
    }
    return this._sharedWaveRingGeom;
  }

  _ensureBioSphereGeom() {
    if (!this._sharedBioSphereGeom) {
      this._sharedBioSphereGeom = new THREE.SphereGeometry(1, 40, 28);
      this._sharedGeoms.add(this._sharedBioSphereGeom);
    }
    return this._sharedBioSphereGeom;
  }

  _ensureLakeDiscGeom() {
    if (!this._sharedLakeDiscGeom) {
      this._sharedLakeDiscGeom = new THREE.CircleGeometry(1, 24);
      this._sharedGeoms.add(this._sharedLakeDiscGeom);
    }
    return this._sharedLakeDiscGeom;
  }

  _disposeCraterLakes() {
    for (let i = 0; i < this._craterLakes.length; i++) {
      const lk = this._craterLakes[i];
      lk?.mesh?.parent?.remove?.(lk.mesh);
      disposeMaterial(lk?.mat);
    }
    this._craterLakes.length = 0;
    for (let i = 0; i < this._craterRecords.length; i++) {
      this._craterRecords[i].lakeMesh = null;
      this._craterRecords[i].lakeFormed = false;
    }
  }

  _disposeSharedResources() {
    for (const g of this._sharedGeoms) g?.dispose?.();
    this._sharedGeoms.clear();
    for (const m of this._sharedMats) disposeMaterial(m);
    this._sharedMats.clear();
    this._sharedMeteorGeom = null;
    this._sharedMeteorMat = null;
    this._sharedMeteorTrailGeom = null;
    this._sharedMeteorTrailMat = null;
    this._sharedWaveRingGeom = null;
    this._sharedBioSphereGeom = null;
    this._sharedLakeDiscGeom = null;
  }

  _disposeCrackGroup() {
    if (this._crackGroup) {
      this._crackGroup.parent?.remove?.(this._crackGroup);
      disposeObject3D(this._crackGroup);
      this._crackGroup = null;
    }
    if (this._crackTex) {
      this._crackTex.dispose?.();
      this._crackTex = null;
    }
    this._crackShellMat = null;
    this._crackInnerMat = null;
    this._crackLinesMat = null;
  }

  _toast(msg, kind = 'warn', ms = 2000) {
    try {
      this._toasts?.show?.(msg, kind, ms);
    } catch {
      // Ignore missing toast UI
    }
  }

  _playAudio(id, opts) {
    try {
      this._audio?.play?.(id, opts);
    } catch {
      // Non-fatal
    }
  }

  _recordKill(n = 1) {
    if (n > 0) this._arsenal?.recordKill?.(n);
  }

  _recordDestroyed(n = 1) {
    if (n > 0) this._arsenal?.recordDestroyed?.(n);
  }

  _recordOrganismDeathType(type) {
    if (type === Fs.PLANT) this._killedCounts.plant++;
    else if (type === Fs.HERBIVORE) this._killedCounts.herb++;
    else if (type === Fs.CARNIVORE) this._killedCounts.carn++;
    else if (type === Fs.HUMANOID) this._killedCounts.hum++;
  }

  _shake(intensity = 0.5, duration = 0.25, trauma = intensity * 0.65) {
    this._vfxCore?.triggerScreenShake?.(intensity, duration);
    this._planet?.addCameraTrauma?.(trauma);
  }

  _flash(intensity = 0.5, duration = 0.22, color = 0xffaa44) {
    const vfx = this._vfxCore;
    if (!vfx) return;
    if (Array.isArray(vfx.flashEffects)) {
      vfx.flashEffects.push({ intensity: Math.min(intensity, 0.6), duration: Math.min(duration, 0.28), elapsed: 0, color });
    }
  }

  // ---------- Coordinate Helpers ----------

  _worldToLocal(worldPos, out) {
    const dst = out || this._updVecA;
    if (!isFiniteVec3(worldPos)) return dst.set(0, this._planetRadius, 0);
    dst.copy(worldPos);
    const grp = this._planetGroup;
    if (grp?.worldToLocal) {
      grp.updateMatrixWorld?.(true);
      grp.worldToLocal(dst);
    } else if (grp?.quaternion) {
      this._coordInvQuat.copy(grp.quaternion).invert();
      dst.applyQuaternion(this._coordInvQuat);
    }
    return isFiniteVec3(dst) ? dst : dst.set(0, this._planetRadius, 0);
  }

  _localToWorld(localPos, out) {
    const dst = out || this._updVecA;
    if (!isFiniteVec3(localPos)) return dst.set(0, this._planetRadius, 0);
    dst.copy(localPos);
    const grp = this._planetGroup;
    if (grp?.localToWorld) {
      grp.updateMatrixWorld?.(true);
      grp.localToWorld(dst);
    } else if (grp?.quaternion) {
      dst.applyQuaternion(grp.quaternion);
    }
    return isFiniteVec3(dst) ? dst : dst.set(0, this._planetRadius, 0);
  }

  _localDirToWorld(localDir, out) {
    const dst = out || this._updNormal;
    if (!isFiniteVec3(localDir)) return dst.set(0, 1, 0);
    dst.copy(localDir);
    safeNormalize(dst);
    const grp = this._planetGroup;
    if (grp?.quaternion) {
      dst.applyQuaternion(grp.quaternion);
      safeNormalize(dst);
    }
    return dst;
  }

  _worldDirToLocal(worldDir, out) {
    const dst = out || this._updNormal;
    if (!isFiniteVec3(worldDir)) return dst.set(0, 1, 0);
    dst.copy(worldDir);
    safeNormalize(dst);
    const grp = this._planetGroup;
    if (grp?.quaternion) {
      this._coordInvQuat.copy(grp.quaternion).invert();
      dst.applyQuaternion(this._coordInvQuat);
      safeNormalize(dst);
    }
    return dst;
  }

  _getOrganismLocalPos(id, data, out) {
    const org = this._renderer?.organisms?.get?.(id);
    const mesh = org?.mesh || org;
    if (mesh?.position && isFiniteVec3(mesh.position)) {
      out.copy(mesh.position);
      return out;
    }
    const fx = Number(data.positionsX[id]) || 0;
    const fz = Number(data.positionsZ[id]) || 0;
    const fy = data.positionsY ? (Number(data.positionsY[id]) || 0) : 0;
    if (typeof this._renderer?.positionOnPlanetSurface === 'function') {
      const surf = this._renderer.positionOnPlanetSurface(fx, fz, fy);
      if (surf?.position && isFiniteVec3(surf.position)) {
        out.copy(surf.position);
        return out;
      }
    }
    const lon = (fx / 100) * Math.PI * 2;
    const lat = (fz / 100) * Math.PI - Math.PI / 2;
    const cosLat = Math.cos(lat);
    const r = this._planetRadius + 0.55;
    out.set(cosLat * Math.cos(lon) * r, Math.sin(lat) * r, cosLat * Math.sin(lon) * r);
    return out;
  }

  _copyVecInto(src, dst, fx, fy, fz) {
    if (!src) return dst.set(fx, fy, fz);
    if (Array.isArray(src)) {
      const x = Number(src[0]);
      const y = Number(src[1]);
      const z = Number(src[2]);
      return dst.set(Number.isFinite(x) ? x : fx, Number.isFinite(y) ? y : fy, Number.isFinite(z) ? z : fz);
    }
    if (typeof src === 'object' && 'x' in src) {
      const x = Number(src.x);
      const y = Number(src.y);
      const z = Number(src.z);
      return dst.set(Number.isFinite(x) ? x : fx, Number.isFinite(y) ? y : fy, Number.isFinite(z) ? z : fz);
    }
    return dst.set(fx, fy, fz);
  }

  _getAimInfo(opts = {}) {
    const cam = opts.camera ?? this._renderer?.camera ?? null;
    const origin = this._aimOrigin;
    const direction = this._aimDir;
    const hitWorld = this._aimHitWorld;
    const hitNormal = this._aimHitNormal;
    const hitLocal = this._aimHitLocal;
    const localNormal = this._aimLocalNormal;

    if (opts.origin) {
      this._copyVecInto(opts.origin, origin, 0, 0, 0);
    } else if (cam?.getWorldPosition) {
      cam.getWorldPosition(origin);
      if (!isFiniteVec3(origin)) origin.set(0, 0, 0);
    } else if (cam?.position && isFiniteVec3(cam.position)) {
      origin.copy(cam.position);
    } else {
      origin.set(0, 0, 0);
    }

    if (opts.direction) {
      this._copyVecInto(opts.direction, direction, 0, 0, -1);
      safeNormalize(direction, 0, 0, -1);
    } else if (cam?.getWorldDirection) {
      cam.getWorldDirection(direction);
      safeNormalize(direction, 0, 0, -1);
    } else {
      direction.set(0, 0, -1);
    }

    let hasHit = false;
    let hasNormal = false;
    let hitSurface = false;
    let isSky = false;
    let hitCosmos = false;
    let cosmosBodyId = null;
    let cosmosTargetId = null;

    if (opts.hitPoint && isValidVecInput(opts.hitPoint)) {
      this._copyVecInto(opts.hitPoint, hitWorld, origin.x + direction.x * 48, origin.y + direction.y * 48, origin.z + direction.z * 48);
      hasHit = true;
      hitSurface = true;
      if (opts.hitNormal && isValidVecInput(opts.hitNormal)) {
        this._copyVecInto(opts.hitNormal, hitNormal, 0, 1, 0);
        hasNormal = hitNormal.lengthSq() >= 1e-6;
      }
    }

    if (!hasHit) {
      let edenHasHit = false;
      let edenHasNorm = false;
      let edenDist = Infinity;
      const aim = this._renderer?.raycastFpsAim?.(110);
      if (aim?.point && isValidVecInput(aim.point)) {
        this._copyVecInto(aim.point, this._aimCandPosA, 0, 0, 0);
        edenDist = origin.distanceTo(this._aimCandPosA);
        edenHasHit = Number.isFinite(edenDist);
        if (aim.normal && isValidVecInput(aim.normal)) {
          this._copyVecInto(aim.normal, this._aimCandNormA, 0, 0, 0);
          edenHasNorm = this._aimCandNormA.lengthSq() >= 1e-6;
        }
      }

      let cosmosHasHit = false;
      let cosmosHasNorm = false;
      let cosmosDist = Infinity;
      let cBodyId = null;
      let cTargetId = null;
      const cosmosMgr = this._cosmos ?? (typeof window !== 'undefined' ? window.__edenGenesisExp?.cosmos : null);
      if (cosmosMgr?.raycastCosmos) {
        try {
          const cHit = cosmosMgr.raycastCosmos(origin, direction, 2400);
          if (cHit?.hit && cHit.point && isValidVecInput(cHit.point)) {
            this._copyVecInto(cHit.point, this._aimCandPosB, 0, 0, 0);
            cosmosDist = Number.isFinite(cHit.distance) ? cHit.distance : origin.distanceTo(this._aimCandPosB);
            cosmosHasHit = Number.isFinite(cosmosDist);
            cBodyId = cHit.bodyId ?? null;
            cTargetId = cHit.targetId ?? null;
            if (cHit.normal && isValidVecInput(cHit.normal)) {
              this._copyVecInto(cHit.normal, this._aimCandNormB, 0, 0, 0);
              cosmosHasNorm = this._aimCandNormB.lengthSq() >= 1e-6;
            }
          }
        } catch {}
      }

      if (cosmosHasHit && (!edenHasHit || cosmosDist < edenDist)) {
        hitWorld.copy(this._aimCandPosB);
        hasHit = true;
        hitCosmos = true;
        cosmosBodyId = cBodyId;
        cosmosTargetId = cTargetId;
        const onEden = cBodyId === 'eden';
        hitSurface = onEden;
        isSky = !onEden;
        if (cosmosHasNorm) {
          hitNormal.copy(this._aimCandNormB);
          hasNormal = true;
        }
      } else if (edenHasHit) {
        hitWorld.copy(this._aimCandPosA);
        hasHit = true;
        hitSurface = true;
        isSky = false;
        if (edenHasNorm) {
          hitNormal.copy(this._aimCandNormA);
          hasNormal = true;
        }
      }
    }

    if (!hasHit) {
      // Analytic sphere intersection fallback against Planet Eden
      const R = this._planetRadius + 0.55;
      const b = origin.dot(direction);
      const c = origin.lengthSq() - R * R;
      const disc = b * b - c;
      if (disc >= 0) {
        const sqrtDisc = Math.sqrt(disc);
        const tHit = -b - sqrtDisc;
        const t = tHit > 0.2 ? tHit : -b + sqrtDisc;
        if (t > 0.2) {
          hitWorld.copy(origin).addScaledVector(direction, Math.min(t, 120));
          hitSurface = true;
        } else {
          // Ray points away from planet into open sky/void
          hitWorld.copy(origin).addScaledVector(direction, 65);
          isSky = true;
        }
      } else {
        hitWorld.copy(origin).addScaledVector(direction, 65);
        isSky = true;
      }
      hitNormal.copy(hitWorld);
      hasNormal = hitNormal.lengthSq() >= 1e-6;
    }

    if (!hasNormal) {
      if (isSky) hitNormal.copy(direction).negate();
      else hitNormal.copy(hitWorld);
    }
    safeNormalize(hitNormal, 0, 1, 0);

    this._worldToLocal(hitWorld, hitLocal);
    localNormal.copy(hitLocal);
    safeNormalize(localNormal, 0, 1, 0);

    const isWater = hitSurface && !isSky ? this._isWaterAtWorldPos(hitWorld) : false;

    this._aimResult.camera = cam;
    this._aimResult.hitSurface = hitSurface;
    this._aimResult.isSky = isSky;
    this._aimResult.isWater = isWater;
    this._aimResult.hitCosmos = hitCosmos;
    this._aimResult.cosmosBodyId = cosmosBodyId;
    this._aimResult.cosmosTargetId = cosmosTargetId;
    return this._aimResult;
  }

  _pickRandomLandLocalPoint(out = new THREE.Vector3()) {
    const r = this._planetRadius;
    const rawRelief = Number(this._renderer?.terrainUniforms?.uRelief?.value ?? this._eco?.uniforms?.uRelief?.value ?? 1);
    const relief = Number.isFinite(rawRelief) ? rawRelief : 1;
    // Prefer existing landmark/building/flora positions for exciting hits
    const eco = this._eco;
    if (eco?.obstacleList?.length > 0 && Math.random() < 0.72) {
      const aliveObs = this._aliveObsBuf;
      aliveObs.length = 0;
      const list = eco.obstacleList;
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (o && !o.destroyed && !o.isIceberg) aliveObs.push(o);
      }
      if (aliveObs.length > 0) {
        const pick = aliveObs[Math.floor(Math.random() * aliveObs.length)];
        out.set(pick.nx, pick.ny, pick.nz);
        safeNormalize(out);
        return out.multiplyScalar(r + (pick.baseH ?? 0.5) * relief);
      }
    }
    out.set(Math.random() * 2 - 1, (Math.random() * 2 - 1) * 0.85, Math.random() * 2 - 1);
    safeNormalize(out);
    const wProbe = this._localToWorld(this._wpVecD.copy(out).multiplyScalar(r + 1), this._wpVecC);
    const surf = this._renderer?.getSurfaceInfoAtWorldPos?.(wProbe);
    const surfR = Number.isFinite(surf?.surfaceRadius) ? surf.surfaceRadius : r + 0.55;
    return out.multiplyScalar(surfR);
  }

  // ---------- Weapon Dispatch ----------

  fireWeapon(weaponId, opts = {}) {
    if (this._disposed) return { hit: false };
    const alt = !!opts.alt;
    let id;
    if (typeof weaponId === 'number' && Number.isFinite(weaponId)) {
      id = WEAPON_SLOT_IDS[Math.floor(weaponId)] || 'shotgun';
    } else if (typeof weaponId === 'string' && /^\d+$/.test(weaponId.trim())) {
      id = WEAPON_SLOT_IDS[Number(weaponId.trim())] || 'shotgun';
    } else {
      id = String(weaponId || 'shotgun').toLowerCase();
    }
    const aim = this._getAimInfo(opts);

    switch (id) {
      case 'chainsaw':
        return alt ? this._fireGravityHammer(aim) : this._fireChainsaw(aim);
      case 'shotgun':
        return alt ? this._fireDragonsBreath(aim) : this._fireShotgun(aim);
      case 'minigun':
        return alt ? this._fireMinigunExplosive(aim) : this._fireMinigun(aim);
      case 'railgun':
        return alt ? this._fireRailgunOvercharge(aim) : this._fireRailgun(aim);
      case 'rocket':
        return alt ? this._fireClusterMortar(aim) : this._fireRocket(aim);
      case 'flamethrower':
        return alt ? this._fireNapalmBomb(aim) : this._fireFlamethrower(aim);
      case 'plasma':
        return alt ? this._fireSingularity(aim) : this._firePlasmaBeam(aim);
      case 'nuke':
        return alt ? this._fireOrbitalIonBeam(aim) : this._fireMiniNuke(aim);
      default:
        return this._fireShotgun(aim);
    }
  }

  _fireChainsaw(aim) {
    const reach = 5.5;
    const hitW = this._wpVecA.copy(aim.origin).addScaledVector(aim.direction, Math.min(reach, aim.origin.distanceTo(aim.hitWorld)));
    const hitL = this._worldToLocal(hitW, this._wpVecB);
    const nL = safeNormalize(this._wpNormal.copy(hitL));
    const res = this._applyAreaDamage(hitL, nL, 2.8, {
      damage: 55,
      knockback: 7,
      sliceMode: 'slice',
      sliceNormal: aim.direction,
      gibsKind: 'flesh',
      scorch: false,
      fireChance: 0,
      maxObstacles: 6,
      isSky: aim.isSky,
      isWater: aim.isWater,
    });
    this._playAudio(res.kills > 0 ? 'gib_splat' : 'chainsaw_slash', { intensity: 0.9 });
    this._shake(res.hits > 0 ? 0.35 : 0.14, 0.1);
    return { weapon: 'chainsaw', alt: false, ...res };
  }

  _fireGravityHammer(aim) {
    const dist = Math.min(9.5, aim.origin.distanceTo(aim.hitWorld));
    const hitW = this._wpVecA.copy(aim.origin).addScaledVector(aim.direction, dist);
    const hitL = this._worldToLocal(hitW, this._wpVecB);
    const nL = safeNormalize(this._wpNormal.copy(hitL));
    const res = this._applyAreaDamage(hitL, nL, 7.5, {
      damage: 140,
      knockback: 26,
      sliceMode: 'fracture',
      gibsKind: 'stone',
      scorch: !aim.isSky && !aim.isWater,
      fireChance: aim.isSky || aim.isWater ? 0 : 0.15,
      craterRadius: aim.isSky ? 0 : 1.6,
      isSky: aim.isSky,
      isWater: aim.isWater,
    });
    this._vfx?.spawnExplosion?.(hitW, aim.hitNormal, { radius: 6.5, color: 0xffb347, smoke: true, shockwave: true });
    this._spawnWaveRing(hitL, 7.8, 0xffb347, 0.55, {
      isNonEden: aim.isSky || (aim.hitCosmos && aim.cosmosBodyId !== 'eden'),
      worldPos: hitW,
      worldNormal: aim.hitNormal,
    });
    this._playAudio('gravity_slam', { intensity: 1 });
    this._shake(0.75, 0.32);
    this._flash(0.35, 0.16, 0xffb347);
    return { weapon: 'chainsaw', alt: true, ...res };
  }

  _fireShotgun(aim) {
    this._playAudio('shotgun', { intensity: 1 });
    this._shake(0.38, 0.14);
    let totalKills = 0;
    let totalDestroyed = 0;
    let totalHits = 0;
    const baseDist = Math.min(48, Math.max(8, aim.origin.distanceTo(aim.hitWorld) + 2));
    const muzzleW = this._wpVecD.copy(aim.origin).addScaledVector(aim.direction, 0.7);
    const dir = this._wpVecA;
    const targetW = this._wpVecB;
    const targetL = this._wpVecC;
    const targetN = this._wpNormal;
    for (let p = 0; p < 8; p++) {
      dir.copy(aim.direction);
      dir.x += (Math.random() - 0.5) * 0.13;
      dir.y += (Math.random() - 0.5) * 0.13;
      dir.z += (Math.random() - 0.5) * 0.13;
      safeNormalize(dir, 0, 0, -1);
      targetW.copy(aim.origin).addScaledVector(dir, baseDist);
      this._worldToLocal(targetW, targetL);
      safeNormalize(targetN.copy(targetL));
      this._vfx?.spawnTracer?.(muzzleW, targetW, { color: 0xffdf7a, width: 0.045, life: 0.08 });
      const r = this._applyAreaDamage(targetL, targetN, 2.1, {
        damage: 36,
        knockback: 9,
        gibsKind: 'flesh',
        scorch: p < 2 && !aim.isSky && !aim.isWater,
        decalKind: 'bullet',
        maxObstacles: 2,
        isSky: aim.isSky,
        isWater: aim.isWater,
      });
      totalKills += r.kills;
      totalDestroyed += r.destroyed;
      totalHits += r.hits;
    }
    return { weapon: 'shotgun', alt: false, kills: totalKills, destroyed: totalDestroyed, hits: totalHits };
  }

  _fireDragonsBreath(aim) {
    this._playAudio('dragons_breath', { intensity: 1 });
    this._shake(0.5, 0.2);
    this._flash(0.35, 0.14, 0xff5a1a);
    let totalKills = 0;
    let totalDestroyed = 0;
    let totalHits = 0;
    const baseDist = Math.min(34, Math.max(6, aim.origin.distanceTo(aim.hitWorld)));
    const muzzleW = this._wpVecD.copy(aim.origin).addScaledVector(aim.direction, 0.7);
    const dir = this._wpVecA;
    const targetW = this._wpVecB;
    const targetL = this._wpVecC;
    const targetN = this._wpNormal;
    const allowFire = !aim.isSky && !aim.isWater;
    for (let p = 0; p < 8; p++) {
      dir.copy(aim.direction);
      dir.x += (Math.random() - 0.5) * 0.19;
      dir.y += (Math.random() - 0.5) * 0.16;
      dir.z += (Math.random() - 0.5) * 0.19;
      safeNormalize(dir, 0, 0, -1);
      targetW.copy(aim.origin).addScaledVector(dir, baseDist);
      this._worldToLocal(targetW, targetL);
      safeNormalize(targetN.copy(targetL));
      this._vfx?.spawnTracer?.(muzzleW, targetW, { color: 0xff621a, width: 0.08, life: 0.14 });
      if (allowFire && p % 2 === 0) this._vfx?.spawnFireCluster?.(targetW, aim.hitNormal, { radius: 1.8, duration: 4.5 });
      const r = this._applyAreaDamage(targetL, targetN, 2.8, {
        damage: 42,
        knockback: 8,
        gibsKind: 'molten',
        scorch: allowFire,
        fireChance: allowFire ? 0.55 : 0,
        maxObstacles: 3,
        isSky: aim.isSky,
        isWater: aim.isWater,
      });
      totalKills += r.kills;
      totalDestroyed += r.destroyed;
      totalHits += r.hits;
    }
    if (allowFire) this._tryStartFire(aim.hitLocal, 'terrain', null);
    return { weapon: 'shotgun', alt: true, kills: totalKills, destroyed: totalDestroyed, hits: totalHits };
  }

  _fireMinigun(aim) {
    this._playAudio('minigun_shot', { intensity: 0.85, pitch: 0.94 + Math.random() * 0.14 });
    this._shake(0.14, 0.07);
    const hitDist = aim.origin.distanceTo(aim.hitWorld);
    const spreadScale = aim.hitCosmos && hitDist > 40 ? Math.min(1, 32 / hitDist) : 1;
    const dir = this._wpVecA.copy(aim.direction);
    dir.x += (Math.random() - 0.5) * 0.055 * spreadScale;
    dir.y += (Math.random() - 0.5) * 0.055 * spreadScale;
    dir.z += (Math.random() - 0.5) * 0.055 * spreadScale;
    safeNormalize(dir, 0, 0, -1);
    const dist = aim.hitCosmos
      ? Math.min(2400, Math.max(6, hitDist))
      : Math.min(72, Math.max(6, hitDist + 1.2));
    const targetW = this._wpVecB.copy(aim.origin).addScaledVector(dir, dist);
    const targetL = this._worldToLocal(targetW, this._wpVecC);
    const targetN = safeNormalize(this._wpNormal.copy(targetL));
    const muzzleW = this._wpVecD.copy(aim.origin).addScaledVector(aim.direction, 0.85);
    this._vfx?.spawnTracer?.(muzzleW, targetW, { color: 0xffe488, width: 0.04, life: 0.075 });
    const res = this._applyAreaDamage(targetL, targetN, aim.hitCosmos ? 2.8 : 1.9, {
      damage: 34,
      knockback: 6,
      gibsKind: 'flesh',
      scorch: !aim.isSky && !aim.isWater,
      decalKind: 'bullet',
      maxObstacles: 2,
      isSky: aim.isSky,
      isWater: aim.isWater,
    });
    return { weapon: 'minigun', alt: false, ...res };
  }

  _fireMinigunExplosive(aim) {
    this._playAudio('minigun_shot', { intensity: 1, pitch: 0.78 + Math.random() * 0.1 });
    this._shake(0.28, 0.1);
    const targetW = aim.hitWorld;
    const muzzleW = this._wpVecD.copy(aim.origin).addScaledVector(aim.direction, 0.85);
    this._vfx?.spawnTracer?.(muzzleW, targetW, { color: 0xff8533, width: 0.065, life: 0.09 });
    const res = this._triggerBlast(aim.hitLocal, aim.localNormal, {
      radius: 3.6,
      fxRadius: 2.8,
      craterRadius: aim.isSky ? 0 : 1.0,
      damage: 78,
      knockback: 15,
      color: 0xff7020,
      smoke: false,
      shockwave: true,
      fireCount: 0,
      sound: null,
      shake: 0,
      gibsKind: 'stone',
      scorch: !aim.isSky && !aim.isWater,
      maxObstacles: 8,
      isSky: aim.isSky,
      isWater: aim.isWater,
      isNonEden: aim.isSky || (aim.hitCosmos && aim.cosmosBodyId !== 'eden'),
    });
    return { weapon: 'minigun', alt: true, ...res };
  }

  _fireRailgun(aim) {
    const hitDist = aim.origin.distanceTo(aim.hitWorld);
    const beamLen = aim.hitCosmos ? Math.min(2400, Math.max(95, hitDist)) : 95;
    const endW = this._wpVecA.copy(aim.origin).addScaledVector(aim.direction, beamLen);
    const muzzleW = this._wpVecB.copy(aim.origin).addScaledVector(aim.direction, 0.9);
    this._vfx?.spawnBeam?.(muzzleW, endW, { color: 0x4ef6ff, radius: 0.14, life: 0.28 });
    this._playAudio('railgun', { intensity: 1 });
    this._shake(0.62, 0.25);
    this._flash(0.45, 0.14, 0x4ef6ff);
    const res = this._applyPiercingBeam(aim.origin, aim.direction, beamLen, 2.5, {
      damage: 240,
      knockback: 22,
      gibsKind: 'molten',
      scorch: !aim.isSky && !aim.isWater,
      isSky: aim.isSky,
      isWater: aim.isWater,
      allowLongRange: aim.hitCosmos,
      terminalLocal: aim.hitCosmos ? aim.hitLocal : null,
    });
    return { weapon: 'railgun', alt: false, ...res };
  }

  _fireRailgunOvercharge(aim) {
    const hitDist = aim.origin.distanceTo(aim.hitWorld);
    const beamLen = aim.hitCosmos ? Math.min(2400, Math.max(120, hitDist)) : 120;
    const endW = this._wpVecA.copy(aim.origin).addScaledVector(aim.direction, beamLen);
    const muzzleW = this._wpVecB.copy(aim.origin).addScaledVector(aim.direction, 0.9);
    this._vfx?.spawnBeam?.(muzzleW, endW, { color: 0x7ffaff, radius: 0.42, life: 0.55 });
    this._vfx?.spawnExplosion?.(aim.hitWorld, aim.hitNormal, { radius: 8.5, color: 0x4ef6ff, smoke: true, shockwave: true });
    if (!aim.isSky) {
      this._carveCrater(aim.hitLocal, aim.localNormal, 3.6, { plasma: true, lavaRim: false });
    }
    this._playAudio('railgun_overcharge', { intensity: 1 });
    this._shake(1.15, 0.5);
    this._flash(0.85, 0.26, 0x4ef6ff);
    const beamRes = this._applyPiercingBeam(aim.origin, aim.direction, beamLen, 4.2, {
      damage: 420,
      knockback: 34,
      gibsKind: 'molten',
      scorch: !aim.isSky && !aim.isWater,
      isSky: aim.isSky,
      isWater: aim.isWater,
      allowLongRange: aim.hitCosmos,
      terminalLocal: aim.hitCosmos ? aim.hitLocal : null,
    });
    const blastRes = this._applyAreaDamage(aim.hitLocal, aim.localNormal, 9.5, {
      damage: 320,
      knockback: 32,
      gibsKind: 'stone',
      scorch: !aim.isSky && !aim.isWater,
      fireChance: aim.isSky || aim.isWater ? 0 : 0.25,
      isSky: aim.isSky,
      isWater: aim.isWater,
    });
    return {
      weapon: 'railgun',
      alt: true,
      kills: beamRes.kills + blastRes.kills,
      destroyed: beamRes.destroyed + blastRes.destroyed,
      hits: beamRes.hits + blastRes.hits,
    };
  }

  _fireRocket(aim) {
    this._playAudio('rocket_fire', { intensity: 0.95 });
    const muzzleW = this._wpVecA.copy(aim.origin).addScaledVector(aim.direction, 0.9);
    this._vfx?.spawnTracer?.(muzzleW, aim.hitWorld, { color: 0xffaa33, width: 0.12, life: 0.16 });
    const blast = this._triggerBlast(aim.hitLocal, aim.localNormal, {
      radius: 9.0,
      craterRadius: aim.isSky ? 0 : 3.4,
      damage: 260,
      knockback: 30,
      color: 0xff6a1a,
      fireCount: aim.isSky || aim.isWater ? 0 : 2,
      sound: 'rocket_explode',
      shake: 1.05,
      isSky: aim.isSky,
      isWater: aim.isWater,
      isNonEden: aim.isSky || (aim.hitCosmos && aim.cosmosBodyId !== 'eden'),
    });
    return { weapon: 'rocket', alt: false, ...blast };
  }

  _fireClusterMortar(aim) {
    this._playAudio('rocket_fire', { intensity: 1 });
    const allowSurface = !aim.isSky;
    const allowFire = !aim.isSky && !aim.isWater;
    const isNonEden = aim.isSky || (aim.hitCosmos && aim.cosmosBodyId !== 'eden');
    const primary = this._triggerBlast(aim.hitLocal, aim.localNormal, {
      radius: 6.5,
      craterRadius: allowSurface ? 2.3 : 0,
      damage: 180,
      knockback: 22,
      color: 0xff7b24,
      fireCount: allowFire ? 1 : 0,
      sound: 'cluster_bomb',
      shake: 0.85,
      isSky: aim.isSky,
      isWater: aim.isWater,
      isNonEden,
    });
    // 6 staggered sub-munitions scattered tangentially on the spherical surface (or around off-Eden target)
    const { tan, bitan } = this._tangentBasis(aim.localNormal, this._wpTan, this._wpBitan);
    const baseLen = aim.hitLocal.length() || this._planetRadius;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.35;
      const dist = 4.2 + Math.random() * 4.5;
      // Owned Vector3 per delayed closure so subsequent shots cannot mutate it
      const subL = new THREE.Vector3()
        .copy(aim.hitLocal)
        .addScaledVector(tan, Math.cos(ang) * dist)
        .addScaledVector(bitan, Math.sin(ang) * dist);
      if (!isNonEden) safeNormalize(subL).multiplyScalar(baseLen);
      const subN = subL.clone();
      safeNormalize(subN);
      const subSky = aim.isSky;
      this._pushDelayedEvent(0.16 + i * 0.12, () => {
        if (this._disposed) return;
        const subW = this._localToWorld(subL, this._updVecA);
        const subWater = !subSky && this._isWaterAtWorldPos(subW);
        this._enqueueBlast(subL, subN, {
          radius: 5.2,
          craterRadius: subSky ? 0 : 1.9,
          damage: 165,
          knockback: 18,
          color: 0xff5a18,
          fireCount: subSky || subWater ? 0 : 1,
          sound: 'rocket_explode',
          shake: 0.55,
          isSky: subSky,
          isWater: subWater,
          isNonEden,
        });
      });
    }
    return { weapon: 'rocket', alt: true, ...primary, subMunitions: 6 };
  }

  _fireFlamethrower(aim) {
    this._playAudio('flamethrower', { intensity: 0.85 });
    const dist = Math.min(18, aim.origin.distanceTo(aim.hitWorld));
    const hitW = this._wpVecA.copy(aim.origin).addScaledVector(aim.direction, dist);
    const hitL = this._worldToLocal(hitW, this._wpVecB);
    const nL = safeNormalize(this._wpNormal.copy(hitL));
    const allowFire = !aim.isSky && !aim.isWater;
    this._vfx?.spawnFireCluster?.(hitW, aim.hitNormal, { radius: 2.8, duration: 4.5 });
    if (allowFire) {
      this._tryStartFire(hitL, 'terrain', null);
      if (this._burnPatches.length >= MAX_BURN_PATCHES) this._burnPatches.shift();
      this._burnPatches.push({ localPos: hitL.clone(), radius: 4.2, age: 0, dur: 5.0, tickAcc: 0 });
    }
    const res = this._applyAreaDamage(hitL, nL, 4.2, {
      damage: 45,
      knockback: 3,
      gibsKind: 'molten',
      scorch: allowFire,
      fireChance: allowFire ? 0.75 : 0,
      maxObstacles: 6,
      isSky: aim.isSky,
      isWater: aim.isWater,
    });
    return { weapon: 'flamethrower', alt: false, ...res };
  }

  _fireNapalmBomb(aim) {
    this._playAudio('napalm_splash', { intensity: 1 });
    this._shake(0.65, 0.3);
    this._flash(0.55, 0.24, 0xff5500);
    const allowFire = !aim.isSky && !aim.isWater;
    this._vfx?.spawnExplosion?.(aim.hitWorld, aim.hitNormal, { radius: 6.5, color: 0xff4c0a, smoke: true, shockwave: true });
    if (allowFire) {
      this._vfx?.spawnFireCluster?.(aim.hitWorld, aim.hitNormal, { radius: 5.5, duration: 8.5 });
      if (this._burnPatches.length >= MAX_BURN_PATCHES) this._burnPatches.shift();
      this._burnPatches.push({ localPos: aim.hitLocal.clone(), radius: 7.5, age: 0, dur: 8.5, tickAcc: 0 });
      const { tan, bitan } = this._tangentBasis(aim.localNormal, this._wpTan, this._wpBitan);
      const fp = this._wpVecA;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        fp.copy(aim.hitLocal)
          .addScaledVector(tan, Math.cos(a) * 3.2)
          .addScaledVector(bitan, Math.sin(a) * 3.2);
        this._tryStartFire(fp, 'terrain', null);
      }
    }
    const res = this._applyAreaDamage(aim.hitLocal, aim.localNormal, 7.8, {
      damage: 140,
      knockback: 10,
      gibsKind: 'molten',
      scorch: allowFire,
      fireChance: allowFire ? 0.95 : 0,
      isSky: aim.isSky,
      isWater: aim.isWater,
    });
    return { weapon: 'flamethrower', alt: true, ...res };
  }

  _firePlasmaBeam(aim) {
    this._playAudio('plasma_beam', { intensity: 0.9 });
    const muzzleW = this._wpVecA.copy(aim.origin).addScaledVector(aim.direction, 0.85);
    this._vfx?.spawnBeam?.(muzzleW, aim.hitWorld, { color: 0xc060ff, radius: 0.18, life: 0.14 });
    this._shake(0.18, 0.08);
    const res = this._applyAreaDamage(aim.hitLocal, aim.localNormal, 3.0, {
      damage: 78,
      knockback: 8,
      gibsKind: 'molten',
      scorch: !aim.isSky && !aim.isWater,
      decalKind: 'scorch',
      maxObstacles: 5,
      isSky: aim.isSky,
      isWater: aim.isWater,
    });
    return { weapon: 'plasma', alt: false, ...res };
  }

  _fireSingularity(aim) {
    this._playAudio('singularity_open', { intensity: 1 });
    this._shake(0.55, 0.35);
    const vortexLocal = aim.hitLocal.clone();
    const vortexWorld = aim.hitWorld.clone();
    const isSky = aim.isSky;
    const isNonEden = aim.isSky || (aim.hitCosmos && aim.cosmosBodyId !== 'eden');

    const pullTick = (centerWorld, radius, dt) => {
      if (this._disposed) return;
      const stepDt = clamp(Number(dt) || 0, 0, 0.1);
      const centerL = this._worldToLocal(centerWorld || vortexWorld, this._updVecA);
      const data = this._getOrganismDataSafe();
      const gore = this._getGoreMode();
      if (data) {
        const p = this._updVecB;
        let tickKills = 0;
        for (let i = 0; i < data.count; i++) {
          if (!data.alive[i] || data.healths[i] <= 0) continue;
          this._getOrganismLocalPos(i, data, p);
          const dist = p.distanceTo(centerL);
          if (dist < radius && dist > 0.2) {
            this._applyOrganismImpulse(i, data, p, centerL, 18 * stepDt);
            data.healths[i] -= 18 * stepDt;
            if (data.healths[i] <= 0) {
              data.healths[i] = 0;
              const wp = this._localToWorld(p, this._dmgWorldA);
              const wn = this._localDirToWorld(p, this._dmgWorldN);
              if (gore !== 'off') {
                this._vfx?.spawnBloodBurst?.(wp, wn, { count: 8, power: 8, color: 0xb05cff });
              }
              this._renderer?.removeOrganism?.(i);
              this._recordOrganismDeathType(data.types[i]);
              tickKills++;
            }
          }
        }
        if (tickKills > 0) this._recordKill(tickKills);
      }
      // Suck nearby birds inward too
      const eco = this._eco;
      if (eco?.birdAgents?.length && eco.meshes?.birds) {
        const bPos = this._updVecB;
        for (let i = 0; i < eco.birdAgents.length; i++) {
          if (this._deadBirds.has(i)) continue;
          const b = eco.birdAgents[i];
          if (b?.flock?.center) {
            bPos.copy(b.flock.center).multiplyScalar(b.flock.alt ?? this._planetRadius + 4);
            if (bPos.distanceTo(centerL) < radius * 1.4 && Math.random() < stepDt * 2.5) {
              this._killBird(i, bPos);
            }
          }
        }
      }
    };

    const implode = (centerWorld, radius) => {
      if (this._disposed) return;
      const cL = this._worldToLocal(centerWorld || vortexWorld, this._detLocal);
      const cN = safeNormalize(this._detNormal.copy(cL));
      const cWater = !isSky && this._isWaterAtWorldPos(centerWorld || vortexWorld);
      this._triggerBlast(cL, cN, {
        radius: Math.max(11, radius * 0.9),
        craterRadius: isSky ? 0 : 4.5,
        damage: 420,
        knockback: 45,
        color: 0xa855f7,
        plasma: true,
        fireCount: isSky || cWater ? 0 : 1,
        sound: 'singularity_implode',
        shake: 1.4,
        isSky,
        isWater: cWater,
        isNonEden,
      });
    };

    if (this._vfx?.spawnSingularity) {
      this._vfx.spawnSingularity(vortexWorld, {
        radius: 14,
        duration: 3.0,
        onTick: pullTick,
        onImplode: implode,
      });
    } else {
      // Fallback vortex wave + delayed implosion
      this._spawnWaveRing(vortexLocal, 14, 0xa855f7, 2.8, { isNonEden, worldPos: vortexWorld, worldNormal: aim.hitNormal });
      this._pushDelayedEvent(2.6, () => implode(vortexWorld, 14));
    }
    return { weapon: 'plasma', alt: true, spawnedSingularity: true };
  }

  _fireMiniNuke(aim) {
    this._playAudio('nuke_launch', { intensity: 1 });
    const res = this.orbitalNukeAt(aim.hitWorld, aim.hitNormal, {
      isSky: aim.isSky,
      isWater: aim.isWater,
      isNonEden: aim.isSky || (aim.hitCosmos && aim.cosmosBodyId !== 'eden'),
    });
    return { weapon: 'nuke', alt: false, ...res };
  }

  _fireOrbitalIonBeam(aim) {
    this._playAudio('orbital_lock', { intensity: 1 });
    const isNonEden = aim.isSky || (aim.hitCosmos && aim.cosmosBodyId !== 'eden');
    const skyTop = this._wpVecA.copy(aim.hitWorld).addScaledVector(aim.hitNormal, 95);
    this._vfx?.spawnBeam?.(skyTop, aim.hitWorld, { color: 0x38f2ff, radius: 1.15, life: 1.35 });
    this._spawnWaveRing(aim.hitLocal, 18, 0x38f2ff, 1.3, {
      isNonEden,
      worldPos: aim.hitWorld,
      worldNormal: aim.hitNormal,
    });
    this._playAudio('orbital_beam', { intensity: 1 });
    this._flash(1.0, 0.42, 0x67f5ff);
    this._shake(1.6, 0.85);
    const blast = this._triggerBlast(aim.hitLocal, aim.localNormal, {
      radius: 16.5,
      craterRadius: aim.isSky ? 0 : 6.2,
      damage: 850,
      knockback: 48,
      color: 0x38f2ff,
      plasma: true,
      isNuke: false,
      fireCount: aim.isSky || aim.isWater ? 0 : 3,
      sound: 'orbital_beam',
      shake: 1.5,
      isSky: aim.isSky,
      isWater: aim.isWater,
      isNonEden,
    });
    return { weapon: 'nuke', alt: true, ...blast };
  }

  // ---------- Genesis Apocalypse API ----------

  orbitalNukeAt(worldPos, worldNormal = null, opts = {}) {
    if (this._disposed || !isValidVecInput(worldPos)) return { ok: false };
    const hitW = this._copyVecInto(worldPos, this._wpVecA, 0, this._planetRadius, 0);
    const hitN = this._wpVecB;
    if (worldNormal && isValidVecInput(worldNormal)) {
      this._copyVecInto(worldNormal, hitN, 0, 0, 0);
      if (Math.hypot(hitN.x, hitN.y, hitN.z) < 1e-3) hitN.copy(hitW);
    } else {
      hitN.copy(hitW);
    }
    safeNormalize(hitN);
    const hitL = this._worldToLocal(hitW, this._wpVecC);
    const nL = safeNormalize(this._wpNormal.copy(hitL));
    const isSky = !!opts.isSky;
    const isNonEden = Boolean(opts.isNonEden) || isSky || hitW.length() > this._planetRadius + 24;
    const isWater = !isSky && (opts.isWater !== undefined ? !!opts.isWater : this._isWaterAtWorldPos(hitW));

    const fxRadius = Math.min(9.5, Math.max(4.5, (this._planetRadius || 15) * 0.52));
    const blast = this._triggerBlast(hitL, nL, {
      radius: 21,
      fxRadius,
      waveRadius: 18,
      waveColor: 0xff9f43,
      waveDuration: 1.4,
      craterRadius: isSky ? 0 : 7.4,
      damage: 1200,
      knockback: 56,
      color: 0xff6b1a,
      isNuke: true,
      fireCount: isSky || isWater ? 0 : 4,
      sound: 'nuke_detonate',
      shake: 1.6,
      isSky,
      isWater,
      isNonEden,
    });
    if (blast.queued) {
      // Immediate crisp launch/muzzle cue while heavy detonation awaits next tick
      this._playAudio('nuke_launch', { intensity: 0.9 });
      this._flash(0.28, 0.14, 0xffd2a0);
    }
    if (!isSky) this._planet?.onPlanetEvent?.('meteor');
    this._toast(isSky ? '☢ Orbitale Mini-Nuke luchtdetonatie!' : '☢ Orbitale Mini-Nuke gedetoneerd!', 'warn', 2400);
    return { ok: true, ...blast };
  }

  meteorSwarm(count = 7) {
    if (this._disposed) return { ok: false, count: 0 };
    const n = Math.max(1, Math.min(18, Math.floor(Number(count) || 7)));
    const grp = this._planetGroup;
    for (let i = 0; i < n; i++) {
      // Owned Vector3 per meteor instance so animations and delayed spawns never alias
      const targetLocal = this._pickRandomLandLocalPoint(new THREE.Vector3());
      const up = safeNormalize(this._wpNormal.copy(targetLocal));
      const { tan } = this._tangentBasis(up, this._wpTan, this._wpBitan);
      const startLocal = new THREE.Vector3()
        .copy(targetLocal)
        .addScaledVector(up, 34 + Math.random() * 18)
        .addScaledVector(tan, (Math.random() - 0.5) * 18);
      const delay = i * 0.28 + Math.random() * 0.12;
      const power = 0.85 + Math.random() * 0.55;

      this._pushDelayedEvent(delay, () => {
        if (this._disposed) return;
        const activeGrp = this._planetGroup;
        if (!activeGrp) {
          const fallbackN = safeNormalize(this._updNormal.copy(targetLocal));
          this._enqueueBlast(targetLocal, fallbackN, {
            radius: 9.5 * power,
            craterRadius: 3.4 * power,
            damage: 300,
            knockback: 28,
            color: 0xff5a14,
            fireCount: 1,
            sound: 'rocket_explode',
            shake: 0.9,
          });
          return;
        }
        // Cap simultaneous active meteors so rapid spam stays buttery smooth
        if (this._meteors.length >= MAX_ACTIVE_METEORS) {
          const oldest = this._meteors.shift();
          oldest?.mesh?.parent?.remove?.(oldest.mesh);
          oldest?.trail?.parent?.remove?.(oldest.trail);
        }
        this._ensureMeteorShared();
        const mesh = new THREE.Mesh(this._sharedMeteorGeom, this._sharedMeteorMat);
        mesh.scale.setScalar(power);
        mesh.position.copy(startLocal);
        activeGrp.add(mesh);

        const trail = new THREE.Line(this._sharedMeteorTrailGeom, this._sharedMeteorTrailMat);
        trail.position.copy(startLocal);
        trail.scale.set(1, 1, 0.01);
        activeGrp.add(trail);

        this._meteors.push({ mesh, trail, startLocal, targetLocal, t: 0, dur: 0.65 + Math.random() * 0.3, power });
      });
    }
    this._planet?.renderer?.triggerMeteorImpact?.();
    this._playAudio('nuke_launch', { intensity: 0.9 });
    this._toast(`☄ Meteorenregen onderweg (${n} inslagen)!`, 'warn', 2400);
    return { ok: true, count: n };
  }

  lavaFissureAt(worldPos, worldNormal = null) {
    if (this._disposed || !isValidVecInput(worldPos)) return { ok: false };
    const worldPosV = this._copyVecInto(worldPos, this._wpVecD, 0, this._planetRadius, 0);
    const hitL = this._worldToLocal(worldPosV, this._wpVecA);
    let nL;
    if (worldNormal && isValidVecInput(worldNormal)) {
      const wn = this._copyVecInto(worldNormal, this._wpVecB, 0, 0, 0);
      nL = Math.hypot(wn.x, wn.y, wn.z) >= 1e-3
        ? this._worldDirToLocal(wn, this._wpNormal)
        : safeNormalize(this._wpNormal.copy(hitL));
    } else {
      nL = safeNormalize(this._wpNormal.copy(hitL));
    }
    const { tan, bitan } = this._tangentBasis(nL, this._wpTan, this._wpBitan);
    const angle = Math.random() * Math.PI * 2;
    const axis = safeNormalize(
      this._wpAxis.copy(tan).multiplyScalar(Math.cos(angle)).addScaledVector(bitan, Math.sin(angle)),
    );
    const rBase = hitL.length() || this._planetRadius;
    const vents = 5;

    for (let i = 0; i < vents; i++) {
      const offset = (i - Math.floor(vents / 2)) * 4.4;
      const ventL = new THREE.Vector3().copy(hitL).addScaledVector(axis, offset);
      safeNormalize(ventL).multiplyScalar(rBase);
      const ventN = ventL.clone();
      safeNormalize(ventN);
      this._pushDelayedEvent(i * 0.19, () => {
        if (this._disposed) return;
        const ventW = this._localToWorld(ventL, this._updVecA);
        const ventWater = this._isWaterAtWorldPos(ventW);
        this._enqueueBlast(ventL, ventN, {
          radius: 6.2,
          craterRadius: 2.5,
          damage: 240,
          knockback: 22,
          color: 0xff3b08,
          lavaRim: true,
          fireCount: ventWater ? 0 : 1,
          sound: 'stone_collapse',
          shake: 0.72,
          isWater: ventWater,
        });
        this._planet?.renderer?.triggerVolcanoEruption?.(1.1);
      });
    }
    this._planet?.setVolcanoes?.(true);
    this._toast('🌋 Lavaspleet opent met 5 vulkanische kraters!', 'warn', 2400);
    return { ok: true, vents };
  }

  bioExtinctionWave() {
    if (this._disposed) return { ok: false, kills: 0 };
    const grp = this._planetGroup;
    const r = this._planetRadius;
    if (grp) {
      if (this._waves.length >= MAX_ACTIVE_WAVES) this._disposeOldestWave();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff1e4d,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const baseScale = r + 0.6;
      const mesh = new THREE.Mesh(this._ensureBioSphereGeom(), mat);
      mesh.scale.setScalar(baseScale * 0.85);
      grp.add(mesh);
      this._waves.push({ mesh, mat, age: 0, dur: 1.9, startScale: 0.85, maxScale: 1.38, baseScale });
    }

    this._vfxCore?.triggerSonarPulse?.();
    this._flash(0.75, 0.45, 0xff2255);
    this._shake(1.1, 0.55);
    this._playAudio('planet_crack', { intensity: 0.85, pitch: 1.25 });

    // Kill ~78-88% of organisms and trigger panic in survivors
    let kills = 0;
    const data = this._getOrganismDataSafe();
    const gore = this._getGoreMode();
    if (data) {
      const p = this._dmgOrgPos;
      for (let i = 0; i < data.count; i++) {
        if (!data.alive[i] || data.healths[i] <= 0) continue;
        const rate = data.types[i] === Fs.PLANT ? 0.68 : 0.84;
        if (Math.random() < rate) {
          this._getOrganismLocalPos(i, data, p);
          data.healths[i] = 0;
          this._renderer?.removeOrganism?.(i);
          if (gore !== 'off' && kills < 28) {
            const wp = this._localToWorld(p, this._dmgWorldA);
            const wn = this._localDirToWorld(p, this._dmgWorldN);
            this._vfx?.spawnBloodBurst?.(wp, wn, { count: 4, power: 6, color: 0xaa0b22 });
          }
          this._recordOrganismDeathType(data.types[i]);
          kills++;
        } else if (data.velocitiesX && data.velocitiesZ) {
          // Survivors scatter in panic
          data.velocitiesX[i] += (Math.random() - 0.5) * 8;
          data.velocitiesZ[i] += (Math.random() - 0.5) * 8;
        }
      }
    }

    // Wipe ~75% of birds & mantas too
    const eco = this._eco;
    if (eco?.birdAgents?.length) {
      for (let i = 0; i < eco.birdAgents.length; i++) {
        if (!this._deadBirds.has(i) && Math.random() < 0.78) {
          this._killBird(i, null);
          kills++;
        }
      }
    }
    if (eco?.mantaAgents?.length) {
      for (let i = 0; i < eco.mantaAgents.length; i++) {
        if (!this._deadMantas.has(i) && Math.random() < 0.72) {
          this._killManta(i, null);
          kills++;
        }
      }
    }

    if (kills > 0) this._recordKill(kills);
    this._toast(`☣ Bio-Extinctiegolf: ${kills} organismen weggevaagd!`, 'warn', 2600);
    return { ok: true, kills };
  }

  crackPlanetCore() {
    if (this._disposed) return { ok: false };
    const grp = this._planetGroup;
    if (!grp) return { ok: false };

    if (!this._crackGroup) {
      const r = this._planetRadius;
      const crackGrp = new THREE.Group();
      crackGrp.name = 'planet-core-crack-shell';

      // 1) Branching magma fissure shell hugging the sphere surface (NormalBlending prevents whiteout bloom)
      const tex = createCrackTexture();
      this._crackTex = tex;
      const shellMat = new THREE.MeshBasicMaterial({
        map: tex,
        color: 0xff6a24,
        transparent: true,
        opacity: 0.94,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      const shellMesh = new THREE.Mesh(new THREE.SphereGeometry(r + 0.32, 48, 32), shellMat);
      crackGrp.add(shellMesh);

      // 2) Molten inner core glow visible inside carved craters (NormalBlending)
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xcc2600,
        transparent: true,
        opacity: 0.28,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const innerMesh = new THREE.Mesh(new THREE.SphereGeometry(r * 0.86, 32, 24), innerMat);
      crackGrp.add(innerMesh);

      // 3) 3D jagged glowing tectonic fault line segments arching slightly over the terrain (NormalBlending)
      const linePositions = [];
      let s = 48151623;
      const rng = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      const dir = this._wpVecA;
      const a = this._wpVecB;
      const b = this._wpVecC;
      const axis = this._wpAxis;
      for (let f = 0; f < 14; f++) {
        dir.set(rng() * 2 - 1, (rng() * 2 - 1) * 0.85, rng() * 2 - 1);
        safeNormalize(dir);
        const { tan, bitan } = this._tangentBasis(dir, this._wpTan, this._wpBitan);
        const heading = rng() * Math.PI * 2;
        axis.copy(tan).multiplyScalar(Math.cos(heading)).addScaledVector(bitan, Math.sin(heading));
        for (let k = 0; k < 12; k++) {
          a.copy(dir).multiplyScalar(r + 0.42 + rng() * 0.22);
          dir.addScaledVector(axis, 0.14).addScaledVector(bitan, (rng() - 0.5) * 0.09);
          safeNormalize(dir);
          b.copy(dir).multiplyScalar(r + 0.42 + rng() * 0.22);
          linePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
      const lineGeom = new THREE.BufferGeometry();
      lineGeom.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const linesMat = new THREE.LineBasicMaterial({
        color: 0xffaa33,
        transparent: true,
        opacity: 0.82,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const faultLines = new THREE.LineSegments(lineGeom, linesMat);
      crackGrp.add(faultLines);

      grp.add(crackGrp);
      this._crackGroup = crackGrp;
      this._crackShellMat = shellMat;
      this._crackInnerMat = innerMat;
      this._crackLinesMat = linesMat;
    }

    this._coreCracked = true;
    this._crackPulse = 0;
    this._planet?.setVolcanoes?.(true);
    this._renderer?.triggerVolcanoEruption?.(1.4);
    this._playAudio('planet_crack', { intensity: 1 });
    this._flash(0.45, 0.26, 0xff5a1a);
    this._shake(1.6, 1.0, 0.85);
    this.meteorSwarm(5);
    this._toast('💥 Planeetkern gescheurd! Tectonische magma-breuken actief!', 'warn', 3000);
    return { ok: true, cracked: true };
  }

  restoreWorld() {
    const grp = this._planetGroup;
    const r = this._renderer;
    const eco = this._eco;

    // Reset Time-Stop freeze cleanly so restored world is always live
    this.setTimeFrozen(false);

    // Cancel pending delayed impacts, queued blasts, burn patches & active meteors/waves
    this._delayedEvents.length = 0;
    this._blastQueue.length = 0;
    this._blastExecutedThisTick = false;
    this._burnPatches.length = 0;
    for (let i = 0; i < this._meteors.length; i++) {
      const m = this._meteors[i];
      m.mesh?.parent?.remove?.(m.mesh);
      m.trail?.parent?.remove?.(m.trail);
    }
    this._meteors.length = 0;
    for (let i = 0; i < this._waves.length; i++) {
      const w = this._waves[i];
      w.mesh?.parent?.remove?.(w.mesh);
      disposeMaterial(w.mat);
    }
    this._waves.length = 0;

    // 0) Clear healing-land crater records & shimmering crater-lake water discs
    this._disposeCraterLakes();
    this._craterRecords.length = 0;

    // 1) Remove planet core crack shell & CanvasTexture
    this._disposeCrackGroup();
    this._coreCracked = false;
    this._crackPulse = 0;

    // 1b) Dispose shared meteor/wave/biosphere geometries & materials (lazily recreated on next destroy)
    this._disposeSharedResources();

    // 2) Clear voxel craters & terrain scorch decals
    this._voxelCrust?.clearAll?.();
    const uCraters = r?.terrainUniforms?.uCraters?.value;
    if (Array.isArray(uCraters)) {
      for (let i = 0; i < uCraters.length; i++) uCraters[i]?.set?.(0, 1, 0, 0);
      r.craterCursor = 0;
    }
    const uCraterCenters = r?.terrainUniforms?.uCraterCenters?.value;
    if (Array.isArray(uCraterCenters)) {
      for (let i = 0; i < uCraterCenters.length; i++) uCraterCenters[i]?.set?.(0, 1, 0, 0);
    }
    if (r?.terrainUniforms?.uCraterCount) r.terrainUniforms.uCraterCount.value = 0;

    // 3) Clear active terrain fires and dispose their geometries/materials
    if (r?.fires && typeof r.fires.entries === 'function') {
      for (const [, f] of r.fires) {
        if (f?.mesh) {
          f.mesh.parent?.remove?.(f.mesh);
          disposeObject3D(f.mesh);
        }
      }
      r.fires.clear?.();
    }

    // 4) Restore destroyed instanced flora/rocks/icebergs/coral/biolum (skip unnecessary full rebuild)
    if (eco && this._destroyedObstacles.size > 0) {
      const dirtyMeshes = this._dmgDirtyMeshes;
      dirtyMeshes.clear();
      for (const rec of this._destroyedObstacles.values()) {
        const mesh = eco.meshes?.[rec.kind];
        if (mesh && rec.origMatrix && rec.index >= 0 && (mesh.count === undefined || rec.index < mesh.count)) {
          const el = rec.origMatrix.elements;
          let valid = Array.isArray(el) || ArrayBuffer.isView(el);
          if (valid) {
            for (let k = 0; k < 16; k++) {
              if (!Number.isFinite(el[k])) {
                valid = false;
                break;
              }
            }
          }
          if (valid) {
            mesh.setMatrixAt(rec.index, rec.origMatrix);
            dirtyMeshes.add(mesh);
          }
        }
        if (rec.obs) rec.obs.destroyed = false;
      }
      for (const mesh of dirtyMeshes) {
        if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
      }
      dirtyMeshes.clear();
      this._destroyedObstacles.clear();
    }

    // 5) Restore all birds & mantas (dead and partially damaged)
    if (eco?.birdAgents) {
      for (let i = 0; i < eco.birdAgents.length; i++) {
        const b = eco.birdAgents[i];
        if (b && (b.dead || b._destructHp !== undefined)) {
          b.dead = false;
          b._destructHp = undefined;
        }
      }
    }
    this._deadBirds.clear();

    if (eco?.mantaAgents) {
      for (let i = 0; i < eco.mantaAgents.length; i++) {
        const m = eco.mantaAgents[i];
        if (m && (m.dead || m._destructHp !== undefined)) {
          m.dead = false;
          m._destructHp = undefined;
        }
      }
    }
    this._deadMantas.clear();

    // 6) Restore fireflies
    this._fireflyDim = 0;
    if (eco?.fireflyPoints?.material && this._fireflyBaseOpacity !== null) {
      eco.fireflyPoints.material.opacity = this._fireflyBaseOpacity;
    }
    this._fireflyBaseOpacity = null;

    // 7) Restore landmarks (destroyed and partially damaged HP)
    for (const rec of this._damagedLandmarks.values()) {
      if (rec.info) {
        rec.info._destructHp = rec.origHp;
      }
    }
    this._damagedLandmarks.clear();
    for (const rec of this._destroyedLandmarks.values()) {
      const node = rec.info?.node;
      if (node) {
        node.visible = rec.origVisible !== false;
        if (rec.origScale && isFiniteVec3(rec.origScale)) node.scale.copy(rec.origScale);
        ensureFiniteTransform(node);
      }
      if (rec.info) {
        rec.info.destroyed = false;
        rec.info._destructHp = rec.origHp ?? 260;
      }
    }
    this._destroyedLandmarks.clear();

    // 8) Restore buildings (both damaged HP and destroyed meshes)
    for (const rec of this._damagedBuildings.values()) {
      if (rec.entry) rec.entry.health = rec.origHealth ?? 100;
    }
    this._damagedBuildings.clear();
    if (r?.buildings) {
      for (const rec of this._destroyedBuildings.values()) {
        if (rec.entry) {
          rec.entry.health = rec.origHealth ?? 100;
          if (rec.entry.mesh) {
            ensureFiniteTransform(rec.entry.mesh);
            rec.entry.mesh.visible = true;
            (rec.parent || grp)?.add?.(rec.entry.mesh);
          }
          r.buildings.set(rec.id, rec.entry);
        }
      }
    }
    this._destroyedBuildings.clear();

    // 9) Restore resources
    if (r?.resources) {
      for (const rec of this._destroyedResources.values()) {
        if (rec.entry) {
          if (rec.entry.mesh) {
            ensureFiniteTransform(rec.entry.mesh);
            rec.entry.mesh.visible = true;
            (rec.parent || grp)?.add?.(rec.entry.mesh);
          }
          r.resources.set(rec.id, rec.entry);
        }
      }
    }
    this._destroyedResources.clear();

    // 10) Restore breakable crystals (deduplicated)
    const crystals = this._planet?._planetCrystals;
    if (Array.isArray(crystals) && this._destroyedCrystals.length > 0) {
      for (let i = 0; i < this._destroyedCrystals.length; i++) {
        const rec = this._destroyedCrystals[i];
        if (rec.data?.mesh) {
          ensureFiniteTransform(rec.data.mesh);
          rec.data.mesh.visible = true;
          (rec.parent || grp)?.add?.(rec.data.mesh);
        }
        if (rec.data && !crystals.includes(rec.data)) crystals.push(rec.data);
      }
    }
    this._destroyedCrystals.length = 0;

    // 11) Reset VFX debris/decals & arsenal counters
    this._vfx?.resetAll?.();
    this._arsenal?.resetStats?.();
    this._time = 0;

    // 12) Respawn killed organisms + enforce healthy minimum population
    const wasm = this._wasm;
    const data = this._getOrganismDataSafe();
    if (wasm?.spawnOrganism) {
      let aliveCount = 0;
      if (data) {
        for (let i = 0; i < data.count; i++) {
          if (data.alive[i] && data.healths[i] > 0) aliveCount++;
        }
      }
      const floorLow = aliveCount < 45;
      const plantN = Math.min(MAX_RESTORE_PER_TYPE, Math.max(this._killedCounts.plant, floorLow ? 40 : 0));
      const herbN = Math.min(MAX_RESTORE_PER_TYPE, Math.max(this._killedCounts.herb, floorLow ? 18 : 0));
      const carnN = Math.min(MAX_RESTORE_PER_TYPE, Math.max(this._killedCounts.carn, floorLow ? 6 : 0));
      const humN = Math.min(MAX_RESTORE_PER_TYPE, Math.max(this._killedCounts.hum, floorLow ? 10 : 0));
      if (plantN > 0 || herbN > 0 || carnN > 0 || humN > 0) {
        for (let i = 0; i < plantN; i++) {
          wasm.spawnOrganism(Fs.PLANT, Math.random() * 100, 0, 12 + Math.random() * 76, INVALID_ID);
        }
        for (let i = 0; i < herbN; i++) {
          wasm.spawnOrganism(Fs.HERBIVORE, Math.random() * 100, 0, 15 + Math.random() * 70, INVALID_ID);
        }
        for (let i = 0; i < carnN; i++) {
          wasm.spawnOrganism(Fs.CARNIVORE, Math.random() * 100, 0, 18 + Math.random() * 64, INVALID_ID);
        }
        if (humN > 0) {
          const tribes = wasm.getAllTribes?.(true) ?? [];
          if (tribes.length > 0) {
            for (let i = 0; i < humN; i++) {
              const tid = tribes[i % tribes.length].id;
              wasm.spawnOrganism(Fs.HUMANOID, Math.random() * 100, 0, 20 + Math.random() * 60, tid);
            }
          }
        }
      }
    }
    this._killedCounts.plant = 0;
    this._killedCounts.herb = 0;
    this._killedCounts.carn = 0;
    this._killedCounts.hum = 0;

    // 9) Losslessly restore all Exponential Genesis voxel megacities, Orbital Ring, Dyson-Swarm, colonies, asteroids & fleets
    const cosmosMgr = this._cosmos ?? (typeof window !== 'undefined' ? window.__edenGenesisExp?.cosmos : null);
    if (cosmosMgr?.restoreAll) {
      try { cosmosMgr.restoreAll(); } catch {}
    }
    if (typeof window !== 'undefined' && window.__edenPhase2?.wildlife?.clearCraterHazards) {
      try { window.__edenPhase2.wildlife.clearCraterHazards(); } catch {}
    }

    this._toast('↺ Wereld hersteld — natuur, steden & kraters gerepareerd!', 'ok', 2400);
    return { ok: true };
  }

  // ---------- Time-Stop Projectile & Hazard Freeze ----------

  setTimeFrozen(frozen) {
    const next = !!frozen;
    this._timeFrozen = next;
    try {
      this._vfx?.setTimeFrozen?.(next);
    } catch {
      // Optional VFX hook
    }
    return this._timeFrozen;
  }

  isTimeFrozen() {
    return this._timeFrozen;
  }

  toggleTimeFrozen() {
    return this.setTimeFrozen(!this._timeFrozen);
  }

  // ---------- Healing-Land & Crater-to-Lake Recovery ----------

  _isRaining() {
    const w = String(
      this._planet?.state?.weather
      ?? this._renderer?.weather
      ?? this._renderer?.currentWeather
      ?? ''
    ).toLowerCase();
    return w === 'rain' || w === 'storm';
  }

  _spawnCraterLake(rec) {
    if (!rec || rec.lakeFormed) return false;
    // Guard against spawning floating crater-lake discs over open ocean
    const worldCenter = this._localToWorld(rec.localCenter, this._updVecA);
    if (this._isWaterAtWorldPos(worldCenter)) return false;

    rec.lakeFormed = true;
    const grp = this._planetGroup;
    if (!grp) return true; // Keep logical recovery state accurate even in headless environments

    const mat = new THREE.MeshBasicMaterial({
      color: 0x2698c9,
      transparent: true,
      opacity: clamp(0.28 + rec.healing * 0.34, 0.24, 0.66),
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this._ensureLakeDiscGeom(), mat);
    const n = safeNormalize(this._updNormal.copy(rec.localNormal));
    mesh.position.copy(rec.localCenter).addScaledVector(n, 0.14);
    this._tmpQuat.setFromUnitVectors(this._zRef, n);
    mesh.quaternion.copy(this._tmpQuat);
    const lakeRadius = clamp(rec.radius * 0.72, 0.75, 6.4);
    mesh.scale.setScalar(lakeRadius);
    mesh.name = 'crater-lake-water';
    grp.add(mesh);

    const lake = { mesh, mat, baseScale: lakeRadius, phase: Math.random() * Math.PI * 2, record: rec };
    rec.lakeMesh = lake;
    this._craterLakes.push(lake);
    return true;
  }

  accelerateHealing(amount = 0.55) {
    if (this._disposed) return this.getHealingSummary();
    const delta = clamp(Number(amount) || 0, 0, 1);
    if (delta > 0) {
      for (let i = 0; i < this._craterRecords.length; i++) {
        const rec = this._craterRecords[i];
        rec.age += delta * 25;
        rec.healing = clamp(rec.healing + delta, 0, 1);
        if (!rec.lakeFormed && rec.healing >= CRATER_LAKE_THRESHOLD) {
          this._spawnCraterLake(rec);
        } else if (rec.lakeMesh?.mat) {
          rec.lakeMesh.mat.opacity = clamp(0.28 + rec.healing * 0.34, 0.24, 0.66);
        }
      }
    }
    return this.getHealingSummary();
  }

  getHealingSummary() {
    const activeCraters = this._craterRecords.length;
    let healingCount = 0;
    let lakesFormed = 0;
    let sum = 0;
    for (let i = 0; i < activeCraters; i++) {
      const rec = this._craterRecords[i];
      if (rec.healing > 0) healingCount++;
      if (rec.lakeFormed) lakesFormed++;
      sum += clamp(rec.healing, 0, 1);
    }
    const avgRecovery = activeCraters > 0 ? Math.round((sum / activeCraters) * 1000) / 1000 : 0;
    return { activeCraters, healingCount, lakesFormed, avgRecovery };
  }

  // ---------- Frame Update (Zero-GC Hot Path) ----------

  update(dt = 0.016) {
    if (this._disposed) return;
    const step = clamp(Number(dt) || 0, 0, 0.1);
    this._blastExecutedThisTick = false;

    // 1) Always keep dead birds & mantas hidden every frame (biomeEcosystem.update rewrites matrices!)
    this._maskDeadAgents();

    // Time-Stop: freeze meteors, delayed events, blast queue, burn patches, crack pulses, waves & recovery
    if (this._timeFrozen) return;

    this._time += step;

    // 2) Gradually recover firefly glow after nearby blasts
    if (this._fireflyDim > 0 && this._eco?.fireflyPoints?.material) {
      this._fireflyDim = Math.max(0, this._fireflyDim - step * 0.22);
      const base = this._fireflyBaseOpacity ?? 0.85;
      this._eco.fireflyPoints.material.opacity = base * (1 - this._fireflyDim * 0.85);
    }

    // 3) Process delayed events (cluster sub-bombs, fissure vents, meteors)
    if (this._delayedEvents.length > 0) this._updateDelayedEvents(step);

    // 4) Update falling meteors (impacts enqueue into _blastQueue)
    if (this._meteors.length > 0) this._updateMeteors(step);

    // 5) Drain AT MOST 1 heavy detonation per tick (coalesced queue)
    if (this._blastQueue.length > 0) {
      this._drainOneBlast();
    }

    // 6) Update expanding apocalypse waves
    if (this._waves.length > 0) this._updateWaves(step);

    // 7) Update active burning patches (continuous DoT & slow spread)
    if (this._burnPatches.length > 0) this._updateBurnPatches(step);

    // 8) Animate persistent tectonic core crack magma pulse
    if (this._coreCracked && this._crackGroup) this._updateCrackCore(step);

    // 9) Age craters & shimmer translucent crater-lake water discs
    if (this._craterRecords.length > 0 || this._craterLakes.length > 0) this._updateCraterHealing(step);
  }

  _updateCraterHealing(step) {
    const rate = CRATER_HEAL_RATE * (this._isRaining() ? CRATER_RAIN_HEAL_MULT : 1.0);
    for (let i = 0; i < this._craterRecords.length; i++) {
      const rec = this._craterRecords[i];
      rec.age += step;
      if (rec.healing < 1) {
        rec.healing = clamp(rec.healing + rate * step, 0, 1);
      }
      if (!rec.lakeFormed && rec.healing >= CRATER_LAKE_THRESHOLD) {
        this._spawnCraterLake(rec);
      }
    }
    for (let i = 0; i < this._craterLakes.length; i++) {
      const lk = this._craterLakes[i];
      lk.phase += step * 2.4;
      const baseOp = 0.28 + clamp(lk.record?.healing ?? 0.5, 0, 1) * 0.34;
      lk.mat.opacity = clamp(baseOp + Math.sin(lk.phase) * 0.06, 0.2, 0.72);
      const s = lk.baseScale * (0.97 + Math.sin(lk.phase * 0.7) * 0.03);
      lk.mesh.scale.setScalar(s);
    }
  }

  _updateDelayedEvents(step) {
    for (let i = this._delayedEvents.length - 1; i >= 0; i--) {
      const ev = this._delayedEvents[i];
      ev.delay -= step;
      if (ev.delay <= 0) {
        this._delayedEvents.splice(i, 1);
        try {
          ev.fn();
        } catch {
          // Keep simulation running
        }
      }
    }
  }

  _updateMeteors(step) {
    const tailPos = this._updVecA;
    const dir = this._updVecB;
    const impactNormal = this._updNormal;
    for (let i = this._meteors.length - 1; i >= 0; i--) {
      const m = this._meteors[i];
      m.t += step;
      const u = clamp(m.t / m.dur, 0, 1);
      m.mesh.position.lerpVectors(m.startLocal, m.targetLocal, u * u);
      m.mesh.rotation.x += step * 4.5;
      m.mesh.rotation.y += step * 3.1;
      tailPos.lerpVectors(m.mesh.position, m.startLocal, 0.28);
      dir.subVectors(m.mesh.position, tailPos);
      const len = dir.length();
      if (len > 1e-4) {
        dir.multiplyScalar(1 / len);
        m.trail.position.copy(tailPos);
        m.trail.scale.set(1, 1, len);
        this._tmpQuat.setFromUnitVectors(this._zRef, dir);
        m.trail.quaternion.copy(this._tmpQuat);
      } else {
        m.trail.scale.set(1, 1, 0.01);
      }
      if (u >= 1) {
        m.mesh.parent?.remove?.(m.mesh);
        m.trail.parent?.remove?.(m.trail);
        this._meteors.splice(i, 1);
        impactNormal.copy(m.targetLocal);
        safeNormalize(impactNormal);
        this._enqueueBlast(m.targetLocal, impactNormal, {
          radius: 9.5 * m.power,
          craterRadius: 3.5 * m.power,
          damage: 340,
          knockback: 32,
          color: 0xff6418,
          fireCount: 1,
          sound: 'rocket_explode',
          shake: 0.95,
        });
      }
    }
  }

  _updateWaves(step) {
    for (let i = this._waves.length - 1; i >= 0; i--) {
      const w = this._waves[i];
      w.age += step;
      const u = clamp(w.age / w.dur, 0, 1);
      const startS = w.startScale ?? 0.2;
      const maxS = w.maxScale ?? 1;
      const baseS = w.baseScale ?? 1;
      const s = startS + (maxS - startS) * (1 - Math.pow(1 - u, 3));
      w.mesh.scale.setScalar(s * baseS);
      w.mat.opacity = (1 - u) * 0.55;
      if (u >= 1) {
        w.mesh.parent?.remove?.(w.mesh);
        disposeMaterial(w.mat);
        this._waves.splice(i, 1);
      }
    }
  }

  _updateBurnPatches(step) {
    const bpNormal = this._updNormal;
    for (let i = this._burnPatches.length - 1; i >= 0; i--) {
      const bp = this._burnPatches[i];
      bp.age += step;
      bp.tickAcc += step;
      if (bp.tickAcc >= 0.45) {
        bp.tickAcc = 0;
        bpNormal.copy(bp.localPos);
        safeNormalize(bpNormal);
        this._applyAreaDamage(bp.localPos, bpNormal, bp.radius, {
          damage: 22,
          knockback: 1,
          gibsKind: 'molten',
          scorch: false,
          fireChance: 0.2,
          maxObstacles: 2,
        });
      }
      if (bp.age >= bp.dur) this._burnPatches.splice(i, 1);
    }
  }

  _updateCrackCore(step) {
    this._crackPulse += step;
    const pulse = 0.72 + Math.sin(this._crackPulse * 3.1) * 0.16 + Math.sin(this._crackPulse * 7.3) * 0.08;
    if (this._crackShellMat) this._crackShellMat.opacity = clamp(pulse, 0.55, 1.0);
    if (this._crackInnerMat) this._crackInnerMat.opacity = clamp(0.45 + Math.sin(this._crackPulse * 2.3) * 0.2, 0.3, 0.85);
    if (this._crackLinesMat) this._crackLinesMat.opacity = clamp(0.65 + Math.sin(this._crackPulse * 5.2) * 0.25, 0.45, 1.0);
  }

  _disposeOldestWave() {
    if (this._waves.length === 0) return;
    const oldest = this._waves.shift();
    oldest?.mesh?.parent?.remove?.(oldest.mesh);
    disposeMaterial(oldest?.mat);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._timeFrozen = false;
    try {
      this._vfx?.setTimeFrozen?.(false);
    } catch {
      // Optional VFX hook
    }
    this._delayedEvents.length = 0;
    this._blastQueue.length = 0;
    this._blastExecutedThisTick = false;
    this._burnPatches.length = 0;
    for (let i = 0; i < this._meteors.length; i++) {
      const m = this._meteors[i];
      m.mesh?.parent?.remove?.(m.mesh);
      m.trail?.parent?.remove?.(m.trail);
    }
    this._meteors.length = 0;
    for (let i = 0; i < this._waves.length; i++) {
      const w = this._waves[i];
      w.mesh?.parent?.remove?.(w.mesh);
      disposeMaterial(w.mat);
    }
    this._waves.length = 0;
    this._disposeCraterLakes();
    this._craterRecords.length = 0;
    this._disposeCrackGroup();
    this._disposeSharedResources();
    this._coreCracked = false;
    this._crackPulse = 0;
    this._fireflyDim = 0;
    this._fireflyBaseOpacity = null;
    this._destroyedObstacles.clear();
    this._destroyedBuildings.clear();
    this._damagedBuildings.clear();
    this._destroyedResources.clear();
    this._destroyedLandmarks.clear();
    this._damagedLandmarks.clear();
    this._destroyedCrystals.length = 0;
    this._deadBirds.clear();
    this._deadMantas.clear();
    this._dmgDirtyMeshes.clear();
    this._dmgToRemove.length = 0;
    this._dmgToRemoveRes.length = 0;
    this._obsBuf.length = 0;
    this._aliveObsBuf.length = 0;
  }

  // ---------- Internal Combat & Destruction Helpers ----------

  _tangentBasis(normal, outTan = this._wpTan, outBitan = this._wpBitan) {
    const n = this._updNormal.copy(normal);
    safeNormalize(n);
    const ref = Math.abs(n.y) < 0.9 ? this._upRef : this._xRef;
    outTan.crossVectors(ref, n);
    safeNormalize(outTan, 1, 0, 0);
    outBitan.crossVectors(n, outTan);
    safeNormalize(outBitan, 0, 0, 1);
    return { tan: outTan, bitan: outBitan };
  }

  getBlastQueueLength() {
    return this._blastQueue.length;
  }

  _coalesceBlastInto(target, localPos, localNormal, incoming) {
    const oldScore = target.damage + target.radius * 20 + (target.isNuke ? 500 : 0);
    const newScore = incoming.damage + incoming.radius * 20 + (incoming.isNuke ? 500 : 0);

    // Blend color cleanly, weighting toward higher intensity (nuke overrides non-nuke)
    if (incoming.isNuke && !target.isNuke) {
      target.color = incoming.color;
    } else if (!(target.isNuke && !incoming.isNuke)) {
      this._blastColorA.setHex(Number.isFinite(target.color) ? target.color : 0xff6a1a);
      this._blastColorB.setHex(Number.isFinite(incoming.color) ? incoming.color : 0xff6a1a);
      const t = newScore > oldScore ? 0.65 : 0.35;
      target.color = this._blastColorA.lerp(this._blastColorB, t).getHex();
    }

    // Keep stronger / nuke audio cue
    if ((incoming.isNuke && !target.isNuke) || (newScore >= oldScore && incoming.sound) || !target.sound) {
      if (incoming.sound) target.sound = incoming.sound;
    }

    // Move epicenter slightly toward stronger blast without drifting off-target
    if (newScore > oldScore) {
      target.localPos.lerp(localPos, 0.65);
      target.localNormal.copy(localNormal);
      safeNormalize(target.localNormal);
    }

    target.radius = Math.max(target.radius, incoming.radius);
    target.craterRadius = Math.max(target.craterRadius, incoming.craterRadius);
    target.damage = Math.max(target.damage, incoming.damage);
    target.knockback = Math.max(target.knockback, incoming.knockback);
    target.shake = Math.max(target.shake, incoming.shake);
    target.fireCount = Math.max(target.fireCount, incoming.fireCount);
    target.isNuke = target.isNuke || incoming.isNuke;
    target.plasma = target.plasma || incoming.plasma;
    target.lavaRim = target.lavaRim || incoming.lavaRim;
    target.smoke = target.smoke || incoming.smoke;
    target.shockwave = target.shockwave || incoming.shockwave;
    target.isSky = target.isSky && incoming.isSky;
    target.isWater = target.isWater && incoming.isWater;
    target.isNonEden = target.isNonEden && incoming.isNonEden;
    if (incoming.fxRadius !== null) {
      target.fxRadius = target.fxRadius !== null ? Math.max(target.fxRadius, incoming.fxRadius) : incoming.fxRadius;
    }
    if (incoming.waveRadius > target.waveRadius) {
      target.waveRadius = incoming.waveRadius;
      target.waveColor = incoming.waveColor;
      target.waveDuration = incoming.waveDuration;
    }
    if (incoming.gibsKind && (!target.gibsKind || newScore >= oldScore)) {
      target.gibsKind = incoming.gibsKind;
    }
    if (incoming.maxObstacles !== undefined) {
      target.maxObstacles = target.maxObstacles !== undefined
        ? Math.max(target.maxObstacles, incoming.maxObstacles)
        : incoming.maxObstacles;
    }
    if (incoming.scorch === true) target.scorch = true;
    if (Number.isFinite(incoming.fireChance)) {
      target.fireChance = Number.isFinite(target.fireChance)
        ? Math.max(target.fireChance, incoming.fireChance)
        : incoming.fireChance;
    }
    target.mergedCount = (target.mergedCount || 1) + 1;
  }

  _enqueueBlast(localPos, localNormal, opts = {}) {
    if (this._disposed || !isFiniteVec3(localPos)) {
      return { queued: false, coalesced: false, queueLength: this._blastQueue.length };
    }

    const incomingPos = this._updVecA.copy(localPos);
    const incomingNorm = this._updNormal.copy(isFiniteVec3(localNormal) ? localNormal : localPos);
    safeNormalize(incomingNorm);

    const incoming = {
      radius: Number.isFinite(opts.radius) ? Math.max(0.5, opts.radius) : 8,
      craterRadius: Number.isFinite(opts.craterRadius) ? Math.max(0, opts.craterRadius) : 0,
      damage: Number.isFinite(opts.damage) ? Math.max(0, opts.damage) : 220,
      knockback: Number.isFinite(opts.knockback) ? Math.max(0, opts.knockback) : 25,
      shake: Number.isFinite(opts.shake) ? Math.max(0, opts.shake) : 0,
      fireCount: Number.isFinite(opts.fireCount) ? Math.max(0, Math.floor(opts.fireCount)) : 0,
      isNuke: !!opts.isNuke,
      plasma: !!opts.plasma,
      lavaRim: !!opts.lavaRim,
      isSky: !!opts.isSky,
      isWater: !!opts.isWater,
      isNonEden: !!opts.isNonEden,
      smoke: opts.smoke !== false,
      shockwave: opts.shockwave !== false,
      color: opts.color ?? 0xff6a1a,
      sound: opts.sound ?? null,
      fxRadius: Number.isFinite(opts.fxRadius) && opts.fxRadius > 0 ? opts.fxRadius : null,
      waveRadius: Number.isFinite(opts.waveRadius) && opts.waveRadius > 0 ? opts.waveRadius : 0,
      waveColor: opts.waveColor ?? opts.color ?? 0xff9f43,
      waveDuration: Number.isFinite(opts.waveDuration) && opts.waveDuration > 0 ? opts.waveDuration : 1.0,
      gibsKind: opts.gibsKind ?? null,
      maxObstacles: Number.isFinite(opts.maxObstacles) ? opts.maxObstacles : undefined,
      scorch: opts.scorch,
      fireChance: opts.fireChance,
    };

    // 1) Coalesce into any pending blast within BLAST_COALESCE_DIST (1.6 units)
    const queue = this._blastQueue;
    let nearestIdx = -1;
    let nearestDistSq = Infinity;
    for (let i = 0; i < queue.length; i++) {
      const distSq = queue[i].localPos.distanceToSquared(incomingPos);
      if (distSq < nearestDistSq) {
        nearestDistSq = distSq;
        nearestIdx = i;
      }
      if (distSq <= BLAST_COALESCE_DIST_SQ) {
        this._coalesceBlastInto(queue[i], incomingPos, incomingNorm, incoming);
        return { queued: true, coalesced: true, queueLength: queue.length };
      }
    }

    // 2) Enforce hard cap MAX_BLAST_QUEUE (24) by merging into the nearest pending blast
    if (queue.length >= MAX_BLAST_QUEUE && nearestIdx >= 0) {
      this._coalesceBlastInto(queue[nearestIdx], incomingPos, incomingNorm, incoming);
      return { queued: true, coalesced: true, queueLength: queue.length };
    }

    queue.push({
      ...incoming,
      localPos: incomingPos.clone(),
      localNormal: incomingNorm.clone(),
      mergedCount: 1,
    });
    return { queued: true, coalesced: false, queueLength: queue.length };
  }

  _triggerBlast(localPos, localNormal, opts = {}) {
    if (this._disposed || !isFiniteVec3(localPos)) return { kills: 0, destroyed: 0, hits: 0 };
    // While Time-Stop is active, queue new blasts cleanly so they detonate smoothly on unfreeze
    if (this._timeFrozen) {
      const q = this._enqueueBlast(localPos, localNormal, opts);
      return { kills: 0, destroyed: 0, hits: 0, ...q };
    }
    // Keep single isolated shots snappy & instant when queue is empty and no blast fired this tick
    if (this._blastQueue.length === 0 && !this._blastExecutedThisTick) {
      this._blastExecutedThisTick = true;
      return this._detonateAt(localPos, localNormal, opts);
    }
    const q = this._enqueueBlast(localPos, localNormal, opts);
    return { kills: 0, destroyed: 0, hits: 0, ...q };
  }

  _drainOneBlast() {
    if (this._blastQueue.length === 0 || this._disposed) return null;
    const entry = this._blastQueue.shift();
    if (!entry) return null;
    this._blastExecutedThisTick = true;
    return this._detonateAt(entry.localPos, entry.localNormal, entry);
  }

  _detonateAt(localPos, localNormal, opts = {}) {
    if (this._disposed || !isFiniteVec3(localPos)) return { kills: 0, destroyed: 0, hits: 0 };
    const radius = opts.radius ?? 8;
    const fxRadius = Number.isFinite(opts.fxRadius) && opts.fxRadius > 0 ? opts.fxRadius : radius;
    const isSky = !!opts.isSky;
    const isWater = !!opts.isWater;
    const detLocal = this._detLocal.copy(localPos);
    const detNormal = this._detNormal.copy(isFiniteVec3(localNormal) ? localNormal : detLocal);
    safeNormalize(detNormal);
    const worldPos = this._localToWorld(detLocal, this._detWorldPos);
    const worldNorm = this._localDirToWorld(detNormal, this._detWorldNorm);
    const isNonEden = Boolean(opts.isNonEden) || isSky || detLocal.length() > this._planetRadius + 24;

    this._vfx?.spawnExplosion?.(worldPos, worldNorm, {
      radius: fxRadius,
      color: opts.color ?? 0xff6a1a,
      smoke: opts.smoke !== false,
      shockwave: opts.shockwave !== false,
      isNuke: !!opts.isNuke,
    });
    if (opts.waveRadius > 0) {
      this._spawnWaveRing(detLocal, opts.waveRadius, opts.waveColor ?? opts.color ?? 0xff7722, opts.waveDuration ?? 1.0, {
        isNonEden,
        worldPos,
        worldNormal: worldNorm,
      });
    }
    if (!isSky && opts.craterRadius > 0) {
      this._carveCrater(detLocal, detNormal, opts.craterRadius, {
        plasma: !!opts.plasma,
        lavaRim: !!opts.lavaRim || !!opts.isNuke,
      });
    }
    if (!isSky) {
      const wildlife = typeof window !== 'undefined' ? window.__edenPhase2?.wildlife : null;
      if (wildlife) {
        try {
          if (opts.craterRadius > 0) {
            wildlife.registerCraterHazard?.(detLocal, Math.max(opts.craterRadius * 1.4, 3.0));
          }
          wildlife.triggerPanicBurst?.(detLocal, Math.max(radius * 2.2, 14), opts.isNuke ? 4.5 : 2.8);
        } catch {}
      }
    }
    if (!isSky && !isWater && opts.fireCount > 0) {
      const { tan, bitan } = this._tangentBasis(detNormal, this._detTan, this._detBitan);
      const fp = this._detFirePos;
      for (let i = 0; i < opts.fireCount; i++) {
        const ang = (i / opts.fireCount) * Math.PI * 2;
        const dist = i === 0 ? 0 : radius * 0.35;
        fp.copy(detLocal)
          .addScaledVector(tan, Math.cos(ang) * dist)
          .addScaledVector(bitan, Math.sin(ang) * dist);
        this._tryStartFire(fp, 'terrain', null);
      }
      this._vfx?.spawnFireCluster?.(worldPos, worldNorm, { radius: radius * 0.45, duration: 5.5 });
    }
    if (opts.sound) this._playAudio(opts.sound, { intensity: 1 });
    if (opts.shake) this._shake(opts.shake, 0.35 + opts.shake * 0.25, opts.isNuke ? 0.85 : opts.shake * 0.65);
    if (opts.shake !== 0) {
      this._flash(clamp((opts.shake ?? 0.6) * 0.5, 0.2, 0.9), 0.22, opts.color ?? 0xff8833);
    }

    return this._applyAreaDamage(detLocal, detNormal, radius, {
      damage: opts.damage ?? 220,
      knockback: opts.knockback ?? 25,
      gibsKind: opts.gibsKind ?? (opts.plasma ? 'molten' : 'stone'),
      scorch: opts.scorch !== undefined ? opts.scorch : (!isSky && !isWater),
      fireChance: opts.fireChance !== undefined ? opts.fireChance : (isSky || isWater ? 0 : (opts.fireCount > 0 ? 0.35 : 0.1)),
      maxObstacles: opts.maxObstacles,
      isSky,
      isWater,
      _wildlifeNotified: true,
    });
  }

  _applyPiercingBeam(originWorld, dirWorld, maxDist, hitRadius, opts = {}) {
    const startL = this._worldToLocal(originWorld, this._beamStartL);
    const dirL = this._worldDirToLocal(dirWorld, this._beamDirL);
    const sp = this._beamSampleL;
    const sn = this._beamSampleN;
    let kills = 0;
    let destroyed = 0;
    let hits = 0;

    // Sample points along the ray for instanced obstacle slicing + crater decals
    const samples = 6;
    const maxLen = opts.allowLongRange ? Math.min(maxDist, 2400) : Math.min(maxDist, 65);
    const nearLen = Math.min(maxLen, 65);
    const sampleCount = opts.allowLongRange && maxLen > 65 ? samples - 1 : samples;
    for (let s = 1; s <= sampleCount; s++) {
      sp.copy(startL).addScaledVector(dirL, (s / sampleCount) * nearLen);
      safeNormalize(sn.copy(sp));
      const r = this._applyAreaDamage(sp, sn, hitRadius, {
        damage: opts.damage ?? 220,
        knockback: opts.knockback ?? 20,
        gibsKind: opts.gibsKind ?? 'molten',
        scorch: !!opts.scorch && (s === sampleCount || s % 2 === 0),
        maxObstacles: 6,
        isSky: opts.isSky,
        isWater: opts.isWater,
      });
      kills += r.kills;
      destroyed += r.destroyed;
      hits += r.hits;
    }

    // Ensure long-range shots directly hit distant Cosmos targets at exact impact point
    if (opts.allowLongRange && (maxLen > 65 || opts.terminalLocal)) {
      if (opts.terminalLocal && isFiniteVec3(opts.terminalLocal)) {
        sp.copy(opts.terminalLocal);
      } else {
        sp.copy(startL).addScaledVector(dirL, maxLen);
      }
      safeNormalize(sn.copy(sp));
      const r = this._applyAreaDamage(sp, sn, Math.max(hitRadius, 3.2), {
        damage: opts.damage ?? 220,
        knockback: opts.knockback ?? 20,
        gibsKind: opts.gibsKind ?? 'molten',
        scorch: !!opts.scorch,
        maxObstacles: 6,
        isSky: opts.isSky,
        isWater: opts.isWater,
      });
      kills += r.kills;
      destroyed += r.destroyed;
      hits += r.hits;
    }

    return { kills, destroyed, hits };
  }

  _applyAreaDamage(centerLocalInput, normalLocalInput, radius, opts = {}) {
    if (this._disposed || !isFiniteVec3(centerLocalInput)) return { kills: 0, destroyed: 0, hits: 0 };
    const centerLocal = this._dmgCenterL.copy(centerLocalInput);
    const normalLocal = this._dmgNormL.copy(isFiniteVec3(normalLocalInput) ? normalLocalInput : centerLocal);
    safeNormalize(normalLocal);
    const damage = opts.damage ?? 80;
    const knockback = opts.knockback ?? 12;
    const centerW = this._localToWorld(centerLocal, this._dmgCenterW);
    const normW = this._localDirToWorld(normalLocal, this._dmgNormW);
    const gore = this._getGoreMode();
    let kills = 0;
    let destroyed = 0;
    let hits = 0;

    // Notify WildlifeSteeringController of nearby Eden combat/blasts
    if (!opts.isSky && !opts._wildlifeNotified && radius >= 2.2 && typeof window !== 'undefined') {
      const wildlife = window.__edenPhase2?.wildlife;
      if (wildlife?.triggerPanicBurst) {
        try {
          wildlife.triggerPanicBurst(centerLocal, Math.max(radius * 2.2, 12), 2.2);
        } catch {}
      }
    }

    // Scorch / bullet decal on planet surface (skip sky/water)
    if (opts.scorch !== false && !opts.isSky && !opts.isWater) {
      const planetMesh = this._renderer?.planet ?? this._renderer?.planetMesh ?? null;
      this._vfx?.spawnDecal?.(opts.decalKind || 'scorch', centerW, normW, {
        scale: clamp(radius * 0.42, 0.35, 3.8),
        targetMesh: planetMesh,
      });
    }

    // 1) WASM organisms (plants, herbivores, carnivores, humanoids)
    const data = this._getOrganismDataSafe();
    if (data) {
      const p = this._dmgOrgPos;
      let orgHits = 0;
      for (let i = 0; i < data.count && orgHits < MAX_ORG_HITS_PER_BLAST; i++) {
        if (!data.alive[i] || data.healths[i] <= 0) continue;
        this._getOrganismLocalPos(i, data, p);
        const dist = p.distanceTo(centerLocal);
        if (dist <= radius) {
          const falloff = 1 - clamp(dist / Math.max(radius, 0.01), 0, 0.85) * 0.65;
          data.healths[i] -= damage * falloff;
          this._applyOrganismImpulse(i, data, p, centerLocal, -knockback * falloff);
          hits++;
          orgHits++;
          if (data.healths[i] <= 0) {
            data.healths[i] = 0;
            const wp = this._localToWorld(p, this._dmgWorldA);
            const wn = this._localDirToWorld(p, this._dmgWorldN);
            const isPlant = data.types[i] === Fs.PLANT;
            if (isPlant) {
              this._vfx?.spawnGibs?.(wp, wn, { kind: 'wood', count: 5, speed: 7 + knockback * 0.25 });
            } else if (gore === 'brutal') {
              this._vfx?.spawnBloodBurst?.(wp, wn, { count: 12, power: 9 + knockback * 0.35, color: 0x8f0d18 });
              this._vfx?.spawnGibs?.(wp, wn, { kind: opts.gibsKind === 'molten' ? 'molten' : 'flesh', count: 5, speed: 9 });
            } else if (gore === 'stylized') {
              this._vfx?.spawnBloodBurst?.(wp, wn, { count: 8, power: 9 + knockback * 0.35, color: 0x2de8ff });
              this._vfx?.spawnGibs?.(wp, wn, { kind: opts.gibsKind === 'molten' ? 'molten' : 'spark', count: 5, speed: 9 });
            } else {
              // goreMode === 'off': clean neutral sparks, zero blood/flesh
              this._vfx?.spawnGibs?.(wp, wn, { kind: opts.gibsKind === 'molten' ? 'molten' : 'spark', count: 4, speed: 8 });
            }
            this._renderer?.removeOrganism?.(i);
            this._recordOrganismDeathType(data.types[i]);
            kills++;
          }
        } else if (dist <= radius * 2.4 && data.types[i] !== Fs.PLANT) {
          // AI panic/flee for herbivores & humanoids; counter-charge for carnivores!
          const sign = data.types[i] === Fs.CARNIVORE ? 4.5 : -6.5;
          this._applyOrganismImpulse(i, data, p, centerLocal, sign);
        }
      }
    }

    // 2) Birds & Ocean Mantas
    const eco = this._eco;
    if (eco?.birdAgents?.length && eco.meshes?.birds) {
      const m = this._dmgTmpMat;
      const pos = this._dmgAgentPos;
      const birdMesh = eco.meshes.birds;
      const maxBirds = Math.min(eco.birdAgents.length, birdMesh.count ?? eco.birdAgents.length);
      for (let i = 0; i < maxBirds; i++) {
        if (this._deadBirds.has(i)) continue;
        birdMesh.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        if (pos.lengthSq() > 1 && pos.distanceTo(centerLocal) <= Math.max(radius * 1.45, 5.5)) {
          const b = eco.birdAgents[i];
          if (!b) continue;
          b._destructHp = (b._destructHp ?? 40) - damage;
          hits++;
          if (b._destructHp <= 0) {
            this._killBird(i, pos);
            kills++;
          }
        }
      }
    }
    if (eco?.mantaAgents?.length && eco.meshes?.mantas) {
      const m = this._dmgTmpMat;
      const pos = this._dmgAgentPos;
      const mantaMesh = eco.meshes.mantas;
      const maxMantas = Math.min(eco.mantaAgents.length, mantaMesh.count ?? eco.mantaAgents.length);
      for (let i = 0; i < maxMantas; i++) {
        if (this._deadMantas.has(i)) continue;
        mantaMesh.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        if (pos.lengthSq() > 1 && pos.distanceTo(centerLocal) <= Math.max(radius * 1.35, 5.0)) {
          const mt = eco.mantaAgents[i];
          if (!mt) continue;
          mt._destructHp = (mt._destructHp ?? 70) - damage;
          hits++;
          if (mt._destructHp <= 0) {
            this._killManta(i, pos);
            kills++;
          }
        }
      }
    }

    // 3) Fireflies scatter/extinguish briefly on heavy blasts
    if (eco?.fireflyPoints?.material && radius >= 3.5) {
      if (this._fireflyBaseOpacity === null) {
        this._fireflyBaseOpacity = Number(eco.fireflyPoints.material.opacity ?? 0.85);
      }
      this._fireflyDim = Math.min(1, this._fireflyDim + 0.35);
    }

    // 4) Instanced trees / rocks / icebergs / coral / biolum via queryNearbyObstacles
    if (eco?.queryNearbyObstacles && eco.meshes) {
      const cDir = safeNormalize(this._dmgObsDir.copy(centerLocal));
      const angRad = clamp((radius * 1.15) / Math.max(40, this._planetRadius), 0.03, 0.45);
      const buf = this._obsBuf;
      buf.length = 0;
      eco.queryNearbyObstacles(cDir.x, cDir.y, cDir.z, angRad, buf);
      const maxObs = opts.maxObstacles ?? MAX_OBSTACLE_HITS_PER_BLAST;
      let obsDestroyed = 0;
      const dirtyMeshes = this._dmgDirtyMeshes;
      dirtyMeshes.clear();
      const allowObsFire = !opts.isSky && !opts.isWater && opts.fireChance > 0;
      const rawRelief = Number(this._renderer?.terrainUniforms?.uRelief?.value ?? eco.uniforms?.uRelief?.value ?? 1);
      const relief = Number.isFinite(rawRelief) ? rawRelief : 1;
      const rawWaterH = Number(this._renderer?.terrainUniforms?.uWaterHeight?.value ?? 0.3);
      const waterH = Number.isFinite(rawWaterH) ? rawWaterH : 0.3;
      for (let i = 0; i < buf.length && obsDestroyed < maxObs; i++) {
        const obs = buf[i];
        if (!obs || obs.destroyed) continue;
        const obsR = obs.isIceberg
          ? this._planetRadius + waterH
          : this._planetRadius + (obs.baseH ?? 0.5) * relief;
        const ox = obs.nx * obsR;
        const oy = obs.ny * obsR;
        const oz = obs.nz * obsR;
        const d = Math.hypot(ox - centerLocal.x, oy - centerLocal.y, oz - centerLocal.z);
        if (d <= radius + (obs.radius ?? 0.4)) {
          const mesh = eco.meshes[obs.kind];
          if (!mesh || (mesh.count !== undefined && obs.index >= mesh.count)) continue;
          const key = `${obs.kind}:${obs.index}`;
          if (!this._destroyedObstacles.has(key)) {
            const orig = new THREE.Matrix4();
            mesh.getMatrixAt(obs.index, orig);
            this._destroyedObstacles.set(key, { kind: obs.kind, index: obs.index, obs, origMatrix: orig });
          }
          obs.destroyed = true;
          mesh.setMatrixAt(obs.index, this._zeroMatrix);
          dirtyMeshes.add(mesh);
          obsDestroyed++;
          destroyed++;
          hits++;
          if (obsDestroyed <= 8) {
            const opW = this._localToWorld(this._dmgFirePos.set(ox, oy, oz), this._dmgWorldB);
            this._vfx?.spawnGibs?.(opW, normW, {
              kind: OBSTACLE_MAT_KIND[obs.kind] || 'wood',
              count: 4,
              speed: 7 + knockback * 0.25,
            });
          }
          if (allowObsFire && Math.random() < opts.fireChance && obsDestroyed <= 2) {
            this._tryStartFire(this._dmgFirePos.set(ox, oy, oz), 'terrain', null);
          }
        }
      }
      for (const mesh of dirtyMeshes) {
        if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
      }
      dirtyMeshes.clear();
    }

    // 5) Tribe Buildings (HP tracking + fracture + campfire cleanup)
    const r = this._renderer;
    if (r?.buildings?.size > 0) {
      const toRemove = this._dmgToRemove;
      toRemove.length = 0;
      for (const [id, entry] of r.buildings) {
        if (!entry?.mesh) continue;
        const dist = entry.mesh.position.distanceTo(centerLocal);
        if (dist <= radius + 1.2) {
          if (!Number.isFinite(entry.health)) entry.health = 100;
          if (!this._damagedBuildings.has(id)) {
            this._damagedBuildings.set(id, { entry, origHealth: Math.max(entry.health, 1) });
          }
          entry.health -= damage;
          hits++;
          if (entry.health <= 0) {
            const origHealth = this._damagedBuildings.get(id)?.origHealth ?? 100;
            toRemove.push({ id, entry, origHealth });
          }
        }
      }
      for (let i = 0; i < toRemove.length; i++) {
        const { id, entry, origHealth } = toRemove[i];
        const parent = entry.mesh.parent || this._planetGroup;
        if (!this._destroyedBuildings.has(id)) {
          this._destroyedBuildings.set(id, { id, entry, parent, origHealth });
        }
        const bw = this._localToWorld(entry.mesh.position, this._dmgWorldA);
        if (this._vfx?.fractureOrSliceObject) {
          try {
            let fractureTarget = entry.mesh;
            if (fractureTarget && !fractureTarget.geometry && typeof fractureTarget.traverse === 'function') {
              let firstMesh = null;
              fractureTarget.traverse((child) => {
                if (!firstMesh && child?.isMesh && child.geometry) firstMesh = child;
              });
              if (firstMesh) fractureTarget = firstMesh;
            }
            this._vfx.fractureOrSliceObject(fractureTarget, {
              mode: opts.sliceMode === 'slice' ? 'slice' : 'fracture',
              fragmentCount: 6,
              impactWorldPoint: centerW,
              sliceNormal: opts.sliceNormal || normW,
              impulse: Math.max(8, knockback * 0.6),
            });
          } catch {
            // Safe fallback below
          }
        }
        this._vfx?.spawnGibs?.(bw, normW, { kind: 'wood', count: 8, speed: 10 });
        this._vfx?.spawnGibs?.(bw, normW, { kind: 'stone', count: 6, speed: 9 });
        if (!opts.isWater) this._tryStartFire(entry.mesh.position, 'building', id);
        parent?.remove?.(entry.mesh);
        r.buildings.delete(id);
        r.visualEffects?.removeCampfireGlow?.(id);
        this._playAudio('wood_shatter', { intensity: 0.9 });
        destroyed++;
      }
      toRemove.length = 0;
    }

    // 6) Resource nodes
    if (r?.resources?.size > 0) {
      const toRemove = this._dmgToRemoveRes;
      toRemove.length = 0;
      for (const [id, entry] of r.resources) {
        if (!entry?.mesh) continue;
        if (entry.mesh.position.distanceTo(centerLocal) <= radius + 0.9) {
          toRemove.push({ id, entry });
        }
      }
      for (let i = 0; i < toRemove.length; i++) {
        const { id, entry } = toRemove[i];
        const parent = entry.mesh.parent || this._planetGroup;
        if (!this._destroyedResources.has(id)) {
          this._destroyedResources.set(id, { id, entry, parent });
        }
        const rw = this._localToWorld(entry.mesh.position, this._dmgWorldA);
        this._vfx?.spawnGibs?.(rw, normW, { kind: 'stone', count: 6, speed: 8 });
        parent?.remove?.(entry.mesh);
        r.resources.delete(id);
        destroyed++;
        hits++;
      }
      toRemove.length = 0;
    }

    // 7) Biome landmarks (landmarkInfo is keyed by biome)
    if (eco?.landmarkInfo) {
      for (const [biome, info] of Object.entries(eco.landmarkInfo)) {
        if (!info?.node || info.destroyed) continue;
        const dist = info.node.position.distanceTo(centerLocal);
        if (dist <= radius + (info.radius ?? 2.2)) {
          if (!this._damagedLandmarks.has(biome)) {
            this._damagedLandmarks.set(biome, { info, origHp: Number.isFinite(info._destructHp) ? info._destructHp : 260 });
          }
          info._destructHp = (info._destructHp ?? 260) - damage;
          hits++;
          if (info._destructHp <= 0) {
            const origHp = this._damagedLandmarks.get(biome)?.origHp ?? 260;
            if (!this._destroyedLandmarks.has(biome)) {
              this._destroyedLandmarks.set(biome, {
                biome,
                info,
                origScale: info.node.scale.clone(),
                origVisible: info.node.visible,
                origHp,
              });
            }
            const lw = this._localToWorld(info.node.position, this._dmgWorldA);
            this._vfx?.spawnGibs?.(lw, normW, { kind: 'stone', count: 14, speed: 12 });
            this._vfx?.spawnExplosion?.(lw, normW, { radius: 4.5, color: info.glowColor ?? 0xff9a33, smoke: true, shockwave: true });
            info.node.visible = false;
            info.destroyed = true;
            this._playAudio('stone_collapse', { intensity: 1 });
            destroyed++;
          }
        }
      }
    }

    // 8) Breakable Planet Crystals
    const crystals = this._planet?._planetCrystals;
    if (Array.isArray(crystals) && crystals.length > 0) {
      for (let i = crystals.length - 1; i >= 0; i--) {
        const c = crystals[i];
        if (!c?.center) continue;
        if (c.center.distanceTo(centerLocal) <= radius + (c.radius ?? 1.2)) {
          const parent = c.mesh?.parent || this._planetGroup;
          this._destroyedCrystals.push({ data: c, parent });
          parent?.remove?.(c.mesh);
          crystals.splice(i, 1);
          this._planet?.shatterPlanetAt?.(c.center, c.radius ?? 1.0);
          destroyed++;
          hits++;
        }
      }
    }

    // 9) Pure Full Voxel Destruction on Exponential Genesis megacities, colonies, Orbital Ring, Dyson-Swarm, asteroids & fleets
    const cosmosMgr = this._cosmos ?? (typeof window !== 'undefined' ? window.__edenGenesisExp?.cosmos : null);
    if (cosmosMgr?.applyVoxelBlast) {
      try {
        const vxBlast = cosmosMgr.applyVoxelBlast(
          centerW,
          Math.max(radius * 1.4, 3.2),
          damage,
        );
        if (vxBlast?.hit && vxBlast.removedBlocks > 0) {
          hits += vxBlast.structuresHit || 1;
          destroyed += vxBlast.destroyedCount || 0;
          if (vxBlast.destroyedCount > 0) {
            this._vfx?.spawnGibs?.(centerW, normW, { kind: 'stone', count: 8, speed: 12 });
            this._playAudio('wood_shatter', { intensity: 1 });
          }
        }
      } catch {}
    }

    this._recordKill(kills);
    this._recordDestroyed(destroyed);
    return { kills, destroyed, hits };
  }

  _applyOrganismImpulse(id, data, orgLocalPos, srcLocalPos, signedStrength) {
    if (!data.velocitiesX || !data.velocitiesZ) return;
    const dx = srcLocalPos.x - orgLocalPos.x;
    const dy = srcLocalPos.y - orgLocalPos.y;
    const dz = srcLocalPos.z - orgLocalPos.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    // Project push into flat (lon, lat) velocity deltas used by WASM simulation
    const s = signedStrength / len;
    data.velocitiesX[id] += dx * s * 0.45;
    data.velocitiesZ[id] += dz * s * 0.45;
    if (data.velocitiesY) data.velocitiesY[id] += Math.abs(signedStrength) * 0.35 + dy * s * 0.1;
  }

  _killBird(index, localPos) {
    const eco = this._eco;
    const b = eco?.birdAgents?.[index];
    if (b) b.dead = true;
    this._deadBirds.add(index);
    const birdMesh = eco?.meshes?.birds;
    if (birdMesh && (birdMesh.count === undefined || index < birdMesh.count)) {
      birdMesh.setMatrixAt(index, this._zeroMatrix);
      if (birdMesh.instanceMatrix) birdMesh.instanceMatrix.needsUpdate = true;
    }
    if (localPos && this._getGoreMode() !== 'off') {
      const wp = this._localToWorld(localPos, this._dmgWorldA);
      const wn = this._localDirToWorld(localPos, this._dmgWorldN);
      this._vfx?.spawnBloodBurst?.(wp, wn, { count: 6, power: 7, color: 0xcc2222 });
    }
  }

  _killManta(index, localPos) {
    const eco = this._eco;
    const m = eco?.mantaAgents?.[index];
    if (m) m.dead = true;
    this._deadMantas.add(index);
    const mantaMesh = eco?.meshes?.mantas;
    if (mantaMesh && (mantaMesh.count === undefined || index < mantaMesh.count)) {
      mantaMesh.setMatrixAt(index, this._zeroMatrix);
      if (mantaMesh.instanceMatrix) mantaMesh.instanceMatrix.needsUpdate = true;
    }
    if (localPos && this._getGoreMode() !== 'off') {
      const wp = this._localToWorld(localPos, this._dmgWorldA);
      const wn = this._localDirToWorld(localPos, this._dmgWorldN);
      this._vfx?.spawnBloodBurst?.(wp, wn, { count: 8, power: 7, color: 0xaa1133 });
    }
  }

  _maskDeadAgents() {
    const eco = this._eco;
    if (!eco) return;
    if (this._deadBirds.size > 0 && eco.meshes?.birds) {
      const birdMesh = eco.meshes.birds;
      const count = birdMesh.count ?? Infinity;
      let dirty = false;
      for (const idx of this._deadBirds) {
        if (idx >= 0 && idx < count) {
          birdMesh.setMatrixAt(idx, this._zeroMatrix);
          dirty = true;
        }
      }
      if (dirty && birdMesh.instanceMatrix) birdMesh.instanceMatrix.needsUpdate = true;
    }
    if (this._deadMantas.size > 0 && eco.meshes?.mantas) {
      const mantaMesh = eco.meshes.mantas;
      const count = mantaMesh.count ?? Infinity;
      let dirty = false;
      for (const idx of this._deadMantas) {
        if (idx >= 0 && idx < count) {
          mantaMesh.setMatrixAt(idx, this._zeroMatrix);
          dirty = true;
        }
      }
      if (dirty && mantaMesh.instanceMatrix) mantaMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _carveCrater(localPos, localNormal, radiusM = 2.4, opts = {}) {
    if (!isFiniteVec3(localPos)) return;
    const vc = this._voxelCrust;
    if (vc?.applyCrater) {
      try {
        vc.applyCrater(localPos, localNormal, radiusM, {
          plasma: !!opts.plasma,
          lavaRim: !!opts.lavaRim,
          skipUndo: true,
        });
      } catch {
        // Fallback to shader decal below
      }
    }
    if (typeof window !== 'undefined' && window.__edenPhase2?.wildlife?.registerCraterHazard) {
      try {
        window.__edenPhase2.wildlife.registerCraterHazard(localPos, Math.max((Number(radiusM) || 2.4) * 1.4, 3.0));
      } catch {}
    }
    const r = this._renderer;
    const craters = r?.terrainUniforms?.uCraters?.value;
    if (Array.isArray(craters) && craters.length > 0) {
      const cursor = Math.abs(Number(r.craterCursor ?? 0) | 0) % craters.length;
      const n = this._updNormal.copy(isFiniteVec3(localNormal) ? localNormal : localPos);
      safeNormalize(n);
      craters[cursor]?.set?.(n.x, n.y, n.z, 1);
      r.craterCursor = (cursor + 1) % craters.length;
    }

    // Track crater for Healing-Land & Crater-to-Lake recovery (capped at MAX_CRATER_RECORDS)
    if (this._craterRecords.length >= MAX_CRATER_RECORDS) {
      const oldest = this._craterRecords.shift();
      if (oldest?.lakeMesh) {
        const idx = this._craterLakes.indexOf(oldest.lakeMesh);
        if (idx >= 0) this._craterLakes.splice(idx, 1);
        oldest.lakeMesh.mesh?.parent?.remove?.(oldest.lakeMesh.mesh);
        disposeMaterial(oldest.lakeMesh.mat);
        oldest.lakeMesh = null;
      }
    }
    const recNormal = localPos.clone();
    if (isFiniteVec3(localNormal) && localNormal.lengthSq() >= 1e-6) recNormal.copy(localNormal);
    safeNormalize(recNormal);
    this._craterRecords.push({
      localCenter: localPos.clone(),
      localNormal: recNormal,
      radius: clamp(Number(radiusM) || 2.4, 0.4, 16),
      age: 0,
      healing: 0,
      lakeFormed: false,
      lakeMesh: null,
    });
  }

  _tryStartFire(localPos, targetType = 'terrain', targetId = null) {
    const r = this._renderer;
    if (!r?.startFire || !isFiniteVec3(localPos)) return;
    if (r.fires && r.fires.size >= MAX_ACTIVE_FIRES) return;
    try {
      // Renderer stores the passed Vector3 reference, so clone only when starting a new fire
      r.startFire(targetId, targetType, localPos.clone());
    } catch {
      // Non-fatal
    }
  }

  _spawnWaveRing(localPos, maxRadius, color = 0xff7722, duration = 0.8, opts = {}) {
    if (!isFiniteVec3(localPos)) return;
    const isNonEden = Boolean(opts.isNonEden) || localPos.length() > this._planetRadius + 24;
    const sceneParent = this._renderer?.scene ?? this._planetGroup?.parent ?? null;
    const parent = isNonEden && sceneParent ? sceneParent : this._planetGroup;
    if (!parent) return;

    if (this._waves.length >= MAX_ACTIVE_WAVES) this._disposeOldestWave();
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this._ensureWaveRingGeom(), mat);
    if (isNonEden && parent === sceneParent) {
      const wp = opts.worldPos && isFiniteVec3(opts.worldPos)
        ? this._updVecA.copy(opts.worldPos)
        : this._localToWorld(localPos, this._updVecA);
      const wn = opts.worldNormal && isFiniteVec3(opts.worldNormal)
        ? safeNormalize(this._updNormal.copy(opts.worldNormal))
        : safeNormalize(this._updNormal.copy(wp));
      mesh.position.copy(wp).addScaledVector(wn, 0.25);
      this._tmpQuat.setFromUnitVectors(this._zRef, wn);
      mesh.quaternion.copy(this._tmpQuat);
    } else {
      const n = safeNormalize(this._updNormal.copy(localPos));
      mesh.position.copy(localPos).addScaledVector(n, 0.25);
      this._tmpQuat.setFromUnitVectors(this._zRef, n);
      mesh.quaternion.copy(this._tmpQuat);
    }
    parent.add(mesh);
    this._waves.push({ mesh, mat, age: 0, dur: duration, startScale: 0.5, maxScale: maxRadius, baseScale: 1 });
  }
}
