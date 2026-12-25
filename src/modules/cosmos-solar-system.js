/**
 * EDEN // HYDRA — Full-Voxel Solar System, Megastructures & Destruction Engine
 *
 * Clean-room WebGPU-safe module (zero raw GLSL / zero ShaderMaterial).
 * Imports ONLY `three/webgpu` and `{ buildVoxelEntityGeometry, VoxelDestructibleStructure }`
 * from `./voxel-world-core.js`, with defensive fallbacks so it never throws if
 * a preset or runtime subsystem is unavailable.
 */

import * as THREE from 'three/webgpu';
import { buildVoxelEntityGeometry, VoxelDestructibleStructure } from './voxel-world-core.js';

const UP = new THREE.Vector3(0, 1, 0);
const DEBRIS_POOL_SIZE = 180;
const MEGACITY_COUNT = 10;
const ASTEROID_COUNT = 18;
const RING_SEGMENT_COUNT = 16;
const RING_PYLON_COUNT = 4;
const DYSON_NODE_COUNT = 24;
const FLEET_COUNT = 12;
const LUNA_COLONY_COUNT = 3;
const ARES_COLONY_COUNT = 3;
const BOREAS_COLONY_COUNT = 3;

const DEFAULT_SUN_POS = new THREE.Vector3(300, 90, 90);
const RING_RADIUS = 66;
const DYSON_RADIUS = 34;

/** Canonical metadata for all 6 focusable / diveable celestial bodies. */
export const COSMOS_BODIES = Object.freeze({
  eden: Object.freeze({
    id: 'eden',
    name: 'Planeet Eden',
    radius: 50,
    gravity: 1.0,
    orbitRadius: 0,
    icon: '🌍',
    minEra: 0,
  }),
  luna: Object.freeze({
    id: 'luna',
    name: 'Voxel-Maan Luna',
    radius: 14,
    gravity: 0.38,
    orbitRadius: 155,
    icon: '🌙',
    minEra: 7,
  }),
  ares: Object.freeze({
    id: 'ares',
    name: 'Planeet Ares',
    radius: 22,
    gravity: 0.62,
    orbitRadius: 380,
    icon: '🔴',
    minEra: 8,
  }),
  boreas: Object.freeze({
    id: 'boreas',
    name: 'Planeet Boreas',
    radius: 28,
    gravity: 1.25,
    orbitRadius: 560,
    icon: '🧊',
    minEra: 8,
  }),
  orbital_ring: Object.freeze({
    id: 'orbital_ring',
    name: 'Orbitale Ring',
    radius: 66,
    gravity: 0.0,
    orbitRadius: 66,
    icon: '🛸',
    minEra: 7,
  }),
  dyson_swarm: Object.freeze({
    id: 'dyson_swarm',
    name: 'Dyson-Swarm',
    radius: 34,
    gravity: 0.0,
    orbitRadius: 300,
    icon: '☀️',
    minEra: 9,
  }),
});

const DEFAULT_FLEET_ROUTES = Object.freeze([
  { fromBody: 'eden', toBody: 'orbital_ring', type: 'trade', minEra: 7 },
  { fromBody: 'orbital_ring', toBody: 'luna', type: 'colony', minEra: 7 },
  { fromBody: 'eden', toBody: 'luna', type: 'trade', minEra: 7 },
  { fromBody: 'luna', toBody: 'orbital_ring', type: 'trade', minEra: 7 },
  { fromBody: 'orbital_ring', toBody: 'ares', type: 'colony', minEra: 8 },
  { fromBody: 'ares', toBody: 'eden', type: 'trade', minEra: 8 },
  { fromBody: 'orbital_ring', toBody: 'boreas', type: 'colony', minEra: 8 },
  { fromBody: 'boreas', toBody: 'ares', type: 'war', minEra: 8 },
  { fromBody: 'eden', toBody: 'dyson_swarm', type: 'colony', minEra: 9 },
  { fromBody: 'dyson_swarm', toBody: 'orbital_ring', type: 'trade', minEra: 9 },
  { fromBody: 'dyson_swarm', toBody: 'ares', type: 'trade', minEra: 9 },
  { fromBody: 'boreas', toBody: 'dyson_swarm', type: 'war', minEra: 9 },
]);

const KARDASHEV_WEIGHTS = Object.freeze({
  dyson: 0.022,
  ring: 0.016,
  megacity: 0.018,
  colony: 0.012,
  fleet: 0.004,
  asteroid: 0.001,
});

const FALLBACK_COLORS = Object.freeze({
  bld_hut: 0xc2956b,
  city_stone: 0xa8a29a,
  city_metro: 0x7c90a8,
  city_arcology: 0x56d8d2,
  city_spaceport: 0xd7dee8,
  city_tether: 0x7ce8ff,
  voxel_ring_seg: 0x8ea4be,
  voxel_dyson_node: 0xffc44d,
  voxel_asteroid: 0x7d7670,
  voxel_colony_base: 0xdce5f0,
  voxel_starship: 0x62e5ff,
});

const FACE_DEFS = Object.freeze([
  // +X
  { n: [1, 0, 0], shade: 0.90, d: [1, 0, 0], v: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  // -X
  { n: [-1, 0, 0], shade: 0.84, d: [-1, 0, 0], v: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  // +Y
  { n: [0, 1, 0], shade: 1.00, d: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  // -Y
  { n: [0, -1, 0], shade: 0.64, d: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  // +Z
  { n: [0, 0, 1], shade: 0.94, d: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  // -Z
  { n: [0, 0, -1], shade: 0.78, d: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
]);

// Reusable scratch math objects (zero-GC update loop)
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _tmpV4 = new THREE.Vector3();
const _tmpNormal = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpScale = new THREE.Vector3();
const _tmpMat4 = new THREE.Matrix4();
const _tmpNormalMat = new THREE.Matrix3();
const _tmpColor = new THREE.Color();
const _raycaster = new THREE.Raycaster();

function _clamp(v, minV, maxV) {
  return v < minV ? minV : v > maxV ? maxV : v;
}

function _makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function _hash3(x, y, z, seed = 1) {
  let h = (seed ^ Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263) ^ Math.imul(z + 53, 2147483647)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function _readVec3(input, out, fallback = null) {
  if (!input) {
    if (fallback) {
      out.copy(fallback);
      return true;
    }
    return false;
  }
  if (Array.isArray(input) && input.length >= 3) {
    out.set(Number(input[0]) || 0, Number(input[1]) || 0, Number(input[2]) || 0);
    return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
  }
  if (typeof input === 'object' && 'x' in input) {
    out.set(Number(input.x) || 0, Number(input.y) || 0, Number(input.z) || 0);
    return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
  }
  return false;
}

function _fibonacciDir(i, total, latLimit = 0.86) {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const y = _clamp(1 - ((i + 0.5) / total) * 2, -latLimit, latLimit);
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = goldenAngle * i + 0.45;
  return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r).normalize();
}

/**
 * Builds a face-culled, stepped voxel planet BufferGeometry with outward CCW winding.
 */
function _buildSteppedVoxelPlanetGeometry({
  gridSize = 19,
  radius = 14,
  seed = 101,
  craters = null,
  colorFn,
}) {
  const n = gridSize;
  const half = (n - 1) * 0.5;
  const voxSize = (radius * 2) / n;
  const solid = new Uint8Array(n * n * n);
  const colorsRGB = new Float32Array(n * n * n * 3);

  const idxOf = (x, y, z) => x + z * n + y * n * n;
  const isSolid = (x, y, z) => (x < 0 || x >= n || y < 0 || y >= n || z < 0 || z >= n ? 0 : solid[idxOf(x, y, z)]);

  for (let y = 0; y < n; y++) {
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const lx = x - half;
        const ly = y - half;
        const lz = z - half;
        const d = Math.hypot(lx, ly, lz);
        if (d < 1e-4) {
          solid[idxOf(x, y, z)] = 1;
          continue;
        }
        const nx = lx / d;
        const ny = ly / d;
        const nz = lz / d;

        let targetR = half + 0.35 + (_hash3(Math.round(nx * 5), Math.round(ny * 5), Math.round(nz * 5), seed) - 0.5) * 1.1;

        let craterDepth = 0;
        let craterRim = 0;
        if (craters) {
          for (let c = 0; c < craters.length; c++) {
            const cr = craters[c];
            const dot = nx * cr.x + ny * cr.y + nz * cr.z;
            if (dot > cr.cosOuter) {
              if (dot > cr.cosInner) {
                craterDepth = Math.max(craterDepth, cr.depth * ((dot - cr.cosInner) / (1 - cr.cosInner + 1e-5)));
              } else {
                const t = (dot - cr.cosOuter) / (cr.cosInner - cr.cosOuter + 1e-5);
                craterRim = Math.max(craterRim, cr.rim * Math.sin(t * Math.PI));
              }
            }
          }
        }
        targetR = targetR - craterDepth + craterRim;
        if (d <= targetR) {
          const id = idxOf(x, y, z);
          solid[id] = 1;
          const jitter = (_hash3(x, y, z, seed + 7) - 0.5) * 0.08;
          const c = colorFn(nx, ny, nz, d / Math.max(1, half), craterDepth > 0.15, craterRim > 0.12);
          colorsRGB[id * 3] = _clamp(c[0] + jitter, 0, 1);
          colorsRGB[id * 3 + 1] = _clamp(c[1] + jitter, 0, 1);
          colorsRGB[id * 3 + 2] = _clamp(c[2] + jitter, 0, 1);
        }
      }
    }
  }

  const positions = [];
  const normals = [];
  const colors = [];

  for (let y = 0; y < n; y++) {
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const id = idxOf(x, y, z);
        if (!solid[id]) continue;
        const r = colorsRGB[id * 3];
        const g = colorsRGB[id * 3 + 1];
        const b = colorsRGB[id * 3 + 2];
        const bx = (x - half - 0.5) * voxSize;
        const by = (y - half - 0.5) * voxSize;
        const bz = (z - half - 0.5) * voxSize;

        for (let f = 0; f < 6; f++) {
          const face = FACE_DEFS[f];
          if (isSolid(x + face.d[0], y + face.d[1], z + face.d[2])) continue;
          const shade = face.shade;
          const v = face.v;
          const tris = [0, 1, 2, 0, 2, 3];
          for (let ti = 0; ti < 6; ti++) {
            const p = v[tris[ti]];
            positions.push(bx + p[0] * voxSize, by + p[1] * voxSize, bz + p[2] * voxSize);
            normals.push(face.n[0], face.n[1], face.n[2]);
            colors.push(r * shade, g * shade, b * shade);
          }
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/**
 * Builds a flat icy voxel ring around Boreas using merged BoxGeometry-style voxel slabs.
 */
function _buildVoxelPlanetaryRingGeometry(innerR, outerR, count, seed) {
  const rng = _makeRng(seed);
  const positions = [];
  const normals = [];
  const colors = [];

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const rad = innerR + rng() * (outerR - innerR);
    const w = 1.6 + rng() * 2.2;
    const h = 0.7 + rng() * 0.8;
    const d = 1.6 + rng() * 2.0;
    const cx = Math.cos(a) * rad;
    const cy = (rng() - 0.5) * 1.1;
    const cz = Math.sin(a) * rad;
    const shadeBase = 0.65 + rng() * 0.35;
    const r = 0.55 * shadeBase;
    const g = 0.86 * shadeBase;
    const b = 1.00 * shadeBase;

    for (let f = 0; f < 6; f++) {
      const face = FACE_DEFS[f];
      const shade = face.shade;
      const v = face.v;
      const tris = [0, 1, 2, 0, 2, 3];
      for (let ti = 0; ti < 6; ti++) {
        const p = v[tris[ti]];
        positions.push(cx + (p[0] - 0.5) * w, cy + (p[1] - 0.5) * h, cz + (p[2] - 0.5) * d);
        normals.push(face.n[0], face.n[1], face.n[2]);
        colors.push(r * shade, g * shade, b * shade);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/**
 * Defensive fallback implementing the exact VoxelDestructibleStructure contract
 * if `voxel-world-core.js` fails to supply a preset during concurrent load or tests.
 */
class _FallbackDestructibleStructure {
  constructor(kind, voxelSize = 0.4, colorHex = 0xb8c4d0, name = 'voxel_fallback') {
    this.kind = kind;
    this.voxelSize = voxelSize;
    this.name = name;
    this._sx = 3;
    this._sy = 3;
    this._sz = 3;
    this._initialGrid = new Uint8Array(27).fill(1);
    this._grid = new Uint8Array(this._initialGrid);
    this._colorHex = colorHex;
    this._material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.16,
    });
    this.mesh = new THREE.Mesh(this._buildGeometry(), this._material);
    this.mesh.name = name;
    this._disposed = false;
  }

  _buildGeometry() {
    const positions = [];
    const normals = [];
    const colors = [];
    const c = new THREE.Color(this._colorHex);
    const s = this.voxelSize;
    const ox = -this._sx * 0.5 * s;
    const oz = -this._sz * 0.5 * s;
    const idx = (x, y, z) => x + z * this._sx + y * this._sx * this._sz;
    const solid = (x, y, z) =>
      x < 0 || x >= this._sx || y < 0 || y >= this._sy || z < 0 || z >= this._sz ? 0 : this._grid[idx(x, y, z)];

    for (let y = 0; y < this._sy; y++) {
      for (let z = 0; z < this._sz; z++) {
        for (let x = 0; x < this._sx; x++) {
          if (!solid(x, y, z)) continue;
          for (let f = 0; f < 6; f++) {
            const face = FACE_DEFS[f];
            if (solid(x + face.d[0], y + face.d[1], z + face.d[2])) continue;
            const tris = [0, 1, 2, 0, 2, 3];
            for (let ti = 0; ti < 6; ti++) {
              const p = face.v[tris[ti]];
              positions.push(ox + (x + p[0]) * s, (y + p[1]) * s, oz + (z + p[2]) * s);
              normals.push(face.n[0], face.n[1], face.n[2]);
              colors.push(c.r * face.shade, c.g * face.shade, c.b * face.shade);
            }
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  _count(arr) {
    let n = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] > 0) n++;
    return n;
  }

  carveSphere(localCenter, radius) {
    const cx = Number(localCenter?.x ?? localCenter?.[0] ?? 0);
    const cy = Number(localCenter?.y ?? localCenter?.[1] ?? 0);
    const cz = Number(localCenter?.z ?? localCenter?.[2] ?? 0);
    const r2 = radius * radius;
    const s = this.voxelSize;
    const ox = -this._sx * 0.5 * s;
    const oz = -this._sz * 0.5 * s;
    let removedBlocks = 0;
    const debrisCells = [];

    for (let y = 0; y < this._sy; y++) {
      for (let z = 0; z < this._sz; z++) {
        for (let x = 0; x < this._sx; x++) {
          const i = x + z * this._sx + y * this._sx * this._sz;
          if (!this._grid[i]) continue;
          const vx = ox + (x + 0.5) * s;
          const vy = (y + 0.5) * s;
          const vz = oz + (z + 0.5) * s;
          const dx = vx - cx;
          const dy = vy - cy;
          const dz = vz - cz;
          if (dx * dx + dy * dy + dz * dz <= r2) {
            this._grid[i] = 0;
            removedBlocks++;
            if (debrisCells.length < 24) {
              debrisCells.push({ x: vx, y: vy, z: vz, color: this._colorHex });
            }
          }
        }
      }
    }

    if (removedBlocks > 0) {
      const prev = this.mesh.geometry;
      this.mesh.geometry = this._buildGeometry();
      prev?.dispose?.();
    }
    const integrity = this.getIntegrity();
    return {
      removedBlocks,
      collapsedBlocks: 0,
      ...integrity,
      debrisCells,
    };
  }

  getIntegrity() {
    const initialBlocks = this._count(this._initialGrid);
    const remainingBlocks = this._count(this._grid);
    const remainingRatio = initialBlocks > 0 ? remainingBlocks / initialBlocks : 0;
    return {
      remainingBlocks,
      initialBlocks,
      remainingRatio,
      destroyed: remainingBlocks === 0 || remainingRatio <= 0.02,
    };
  }

  restore() {
    this._grid.set(this._initialGrid);
    const prev = this.mesh.geometry;
    this.mesh.geometry = this._buildGeometry();
    prev?.dispose?.();
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.mesh?.geometry?.dispose?.();
    this._material?.dispose?.();
  }
}

function _createStructure(kind, opts = {}) {
  const colorHex = FALLBACK_COLORS[kind] ?? 0x9aaec4;
  try {
    if (VoxelDestructibleStructure && typeof VoxelDestructibleStructure.fromPreset === 'function') {
      const built = VoxelDestructibleStructure.fromPreset(kind, opts);
      if (built && built.mesh && typeof built.carveSphere === 'function') {
        built.mesh.geometry?.computeBoundingSphere?.();
        built.mesh.geometry?.computeBoundingBox?.();
        return built;
      }
    }
  } catch {
    // Fall through to defensive voxel fallback.
  }
  return new _FallbackDestructibleStructure(kind, opts.voxelSize ?? 0.5, colorHex, opts.name ?? kind);
}

function _computeBoundingRadius(structure, fallback = 4) {
  const geo = structure?.mesh?.geometry;
  if (geo) {
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    if (geo.boundingSphere && Number.isFinite(geo.boundingSphere.radius) && geo.boundingSphere.radius > 0) {
      const sc = structure.mesh.scale;
      const maxS = Math.max(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z), 0.01);
      return geo.boundingSphere.radius * maxS;
    }
  }
  return fallback;
}

function _megacityKindForTier(tier, index) {
  if (tier <= 0) return 'bld_hut';
  if (tier === 1) return 'city_stone';
  if (tier === 2) return 'city_metro';
  if (tier === 3) return index % 2 === 0 ? 'city_arcology' : 'city_spaceport';
  // Tier 4 (Era 7+): monumental tethers on flagship districts + arcology/spaceport mix
  if (index % 3 === 0) return 'city_tether';
  return index % 2 === 0 ? 'city_arcology' : 'city_spaceport';
}

function _eraToCityTier(eraIndex) {
  if (eraIndex < 3) return -1;
  if (eraIndex === 3) return 0;
  if (eraIndex === 4) return 1;
  if (eraIndex === 5) return 2;
  if (eraIndex === 6) return 3;
  return 4;
}

function _buildUnitVoxelBoxGeometry() {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  return geo;
}

function _getEntityGeoSafe(kind, seed = 1) {
  try {
    if (typeof buildVoxelEntityGeometry === 'function') {
      const g = buildVoxelEntityGeometry(kind, seed);
      if (g) return g;
    }
  } catch {
    // Fallback below
  }
  return new THREE.BoxGeometry(1, 1, 1);
}

/**
 * Full-voxel solar system, megastructure deployment, multi-body camera focus/dive,
 * and pure voxel block destruction manager.
 */
export class CosmosSolarSystemManager {
  /**
   * @param {object} [opts]
   * @param {THREE.Scene|null} [opts.scene]
   * @param {THREE.Object3D|null} [opts.planetGroup]
   * @param {THREE.Object3D|null} [opts.sunObject]
   * @param {number} [opts.planetRadius=50]
   * @param {((dir: THREE.Vector3) => number)|null} [opts.getSurfaceRadius=null]
   * @param {((info: object) => void)|null} [opts.onDestruction=null]
   */
  constructor({
    scene = null,
    planetGroup = null,
    sunObject = null,
    planetRadius = 50,
    getSurfaceRadius = null,
    onDestruction = null,
  } = {}) {
    this._scene = scene;
    this._planetGroup = planetGroup;
    this._sunObject = sunObject;
    this._planetRadius = Number.isFinite(planetRadius) && planetRadius > 0 ? planetRadius : 50;
    this._getSurfaceRadius = typeof getSurfaceRadius === 'function' ? getSurfaceRadius : null;
    this._onDestruction = typeof onDestruction === 'function' ? onDestruction : null;

    this._rng = _makeRng(42071);
    this._disposed = false;
    this._eraIndex = 0;
    this._time = 0;

    this._activeBodyId = 'eden';
    this._activeGravity = COSMOS_BODIES.eden.gravity;

    // Destruction counters
    this._totalBlocksCarved = 0;
    this._destroyedStructures = 0;
    this._kardashevPenalty = 0;
    this._destroyedIds = new Set();

    // Smooth camera focus state
    this._focusActive = false;
    this._focusBodyId = 'eden';
    this._focusRenderer = null;
    this._focusElapsed = 0;
    this._focusOffset = new THREE.Vector3(0, 42, 130);

    // Root scene graph groups (zero circular dependency on renderer internals)
    this._root = new THREE.Group();
    this._root.name = 'CosmosSolarSystemRoot';
    if (this._scene?.add) this._scene.add(this._root);

    this._edenGroup = new THREE.Group();
    this._edenGroup.name = 'CosmosEdenMegastructures';
    if (this._planetGroup?.add) {
      this._planetGroup.add(this._edenGroup);
    } else {
      this._root.add(this._edenGroup);
    }

    // Shared WebGPU-safe materials (zero ShaderMaterial / zero raw GLSL)
    this._planetVoxelMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.08,
    });
    this._ringVoxelMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0.25,
    });
    this._structMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.22,
    });
    this._emissiveStructMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.42,
    });
    this._debrisMat = new THREE.MeshStandardMaterial({
      roughness: 0.72,
      metalness: 0.16,
    });

    // Owned non-structure geometries to dispose on teardown
    this._ownedGeometries = [];

    /** @type {Array<object>} Registry of all destructible structure entries */
    this._structures = [];
    this._structureById = new Map();

    // Categorized lists for fast zero-GC updates & state reads
    this._megacities = [];
    this._asteroids = [];
    this._colonies = [];
    this._ringSegments = [];
    this._ringPylons = [];
    this._dysonNodes = [];
    this._fleets = [];

    // Body anchor objects for positions & focus/dive
    this._bodyGroups = {};
    this._bodyWorldPos = {
      eden: new THREE.Vector3(),
      luna: new THREE.Vector3(),
      ares: new THREE.Vector3(),
      boreas: new THREE.Vector3(),
      orbital_ring: new THREE.Vector3(),
      dyson_swarm: new THREE.Vector3(),
    };

    // Build all 100%-voxel systems
    this._buildMegacities();
    this._buildLuna();
    this._buildAsteroidBelt();
    this._buildAres();
    this._buildBoreas();
    this._buildOrbitalRing();
    this._buildDysonSwarm();
    this._buildFleets();
    this._initDebrisPool();

    // Apply initial era=0 visibility & positions
    this._syncDeploymentForEra(0);
    this._updateOrbits(0, null);
    this._root.updateMatrixWorld(true);
    this._edenGroup.updateMatrixWorld(true);
    this._refreshBodyWorldPositions();
  }

  _registerStructure(entry) {
    this._structures.push(entry);
    this._structureById.set(entry.id, entry);
    return entry;
  }

  _getSunWorldPos(out) {
    if (this._sunObject?.getWorldPosition) {
      this._sunObject.getWorldPosition(out);
      if (Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)) return out;
    }
    if (this._sunObject?.position) {
      out.copy(this._sunObject.position);
      if (Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)) return out;
    }
    return out.copy(DEFAULT_SUN_POS);
  }

  _buildMegacities() {
    this._megacityRoot = new THREE.Group();
    this._megacityRoot.name = 'EdenMegacities';
    this._edenGroup.add(this._megacityRoot);

    for (let i = 0; i < MEGACITY_COUNT; i++) {
      const dir = _fibonacciDir(i, MEGACITY_COUNT, 0.72);
      const surfaceR = this._getSurfaceRadius ? this._getSurfaceRadius(dir) : this._planetRadius;
      const r = Number.isFinite(surfaceR) && surfaceR > 0 ? surfaceR : this._planetRadius;

      const holder = new THREE.Group();
      holder.name = `EdenCity_${i}`;
      holder.position.copy(dir).multiplyScalar(r);
      holder.quaternion.setFromUnitVectors(UP, dir);
      holder.visible = false;
      this._megacityRoot.add(holder);

      const initialKind = _megacityKindForTier(0, i);
      const struct = _createStructure(initialKind, {
        voxelSize: 0.42,
        material: this._structMat,
        name: `eden_city_${i}`,
        gravityCollapse: true,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `eden_city_${i}`,
        category: 'megacity',
        targetKind: initialKind,
        bodyId: 'eden',
        holder,
        structure: struct,
        index: i,
        tier: 0,
        dir,
        deployed: false,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: 1.0,
        boundRadius: _computeBoundingRadius(struct, 4.5),
      });
      this._megacities.push(entry);
    }
  }

  _buildLuna() {
    const lunaGroup = new THREE.Group();
    lunaGroup.name = 'VoxelLuna';
    this._root.add(lunaGroup);
    this._bodyGroups.luna = lunaGroup;

    const craters = [
      { x: 0.6, y: 0.5, z: 0.62, cosInner: 0.88, cosOuter: 0.78, depth: 1.35, rim: 0.55 },
      { x: -0.7, y: 0.3, z: 0.64, cosInner: 0.90, cosOuter: 0.82, depth: 1.15, rim: 0.45 },
      { x: 0.1, y: -0.8, z: -0.58, cosInner: 0.87, cosOuter: 0.75, depth: 1.45, rim: 0.50 },
      { x: -0.45, y: 0.65, z: -0.61, cosInner: 0.92, cosOuter: 0.84, depth: 1.0, rim: 0.35 },
    ];
    for (const cr of craters) {
      const len = Math.hypot(cr.x, cr.y, cr.z) || 1;
      cr.x /= len; cr.y /= len; cr.z /= len;
    }

    const lunaGeo = _buildSteppedVoxelPlanetGeometry({
      gridSize: 19,
      radius: COSMOS_BODIES.luna.radius,
      seed: 1011,
      craters,
      colorFn: (nx, ny, nz, _r, inCrater, onRim) => {
        if (inCrater) return [0.34, 0.36, 0.40];
        if (onRim) return [0.76, 0.78, 0.82];
        const mare = Math.sin(nx * 3.2 + nz * 2.4) * Math.cos(ny * 2.8);
        return mare > 0.25 ? [0.46, 0.48, 0.52] : [0.66, 0.68, 0.71];
      },
    });
    this._ownedGeometries.push(lunaGeo);

    const lunaMesh = new THREE.Mesh(lunaGeo, this._planetVoxelMat);
    lunaMesh.name = 'VoxelLunaMesh';
    lunaGroup.add(lunaMesh);

    // 3 destructible voxel_colony_base structures deploying at Era 7+
    for (let i = 0; i < LUNA_COLONY_COUNT; i++) {
      const dir = _fibonacciDir(i * 3 + 1, 10, 0.58);
      const holder = new THREE.Group();
      holder.position.copy(dir).multiplyScalar(COSMOS_BODIES.luna.radius - 0.1);
      holder.quaternion.setFromUnitVectors(UP, dir);
      holder.visible = false;
      lunaGroup.add(holder);

      const struct = _createStructure('voxel_colony_base', {
        voxelSize: 0.36,
        material: this._structMat,
        name: `luna_colony_${i}`,
        gravityCollapse: true,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `luna_colony_${i}`,
        category: 'colony',
        targetKind: 'voxel_colony_base',
        bodyId: 'luna',
        holder,
        structure: struct,
        minEra: 7,
        deployed: false,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: COSMOS_BODIES.luna.gravity,
        boundRadius: _computeBoundingRadius(struct, 3.2),
      });
      this._colonies.push(entry);
    }
  }

  _buildAsteroidBelt() {
    this._asteroidRoot = new THREE.Group();
    this._asteroidRoot.name = 'VoxelAsteroidBelt';
    this._root.add(this._asteroidRoot);

    for (let i = 0; i < ASTEROID_COUNT; i++) {
      const angle = (i / ASTEROID_COUNT) * Math.PI * 2 + (this._rng() - 0.5) * 0.24;
      const orbitR = 225 + this._rng() * 40;
      const yOffset = (this._rng() - 0.5) * 34;
      const speed = 0.032 + this._rng() * 0.022;
      const scale = 0.8 + this._rng() * 1.1;

      const holder = new THREE.Group();
      holder.name = `VoxelAsteroid_${i}`;
      holder.position.set(Math.cos(angle) * orbitR, yOffset, Math.sin(angle) * orbitR);
      holder.scale.setScalar(scale);
      this._asteroidRoot.add(holder);

      const struct = _createStructure('voxel_asteroid', {
        voxelSize: 0.52,
        material: this._planetVoxelMat,
        name: `asteroid_${i}`,
        gravityCollapse: false,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `asteroid_${i}`,
        category: 'asteroid',
        targetKind: 'voxel_asteroid',
        bodyId: 'eden',
        holder,
        structure: struct,
        orbitR,
        angle,
        speed,
        yOffset,
        spinX: (this._rng() - 0.5) * 0.45,
        spinY: (this._rng() - 0.5) * 0.55,
        deployed: true,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: 0.0,
        boundRadius: _computeBoundingRadius(struct, 3.6) * scale,
      });
      this._asteroids.push(entry);
    }
  }

  _buildAres() {
    const aresGroup = new THREE.Group();
    aresGroup.name = 'VoxelAres';
    this._root.add(aresGroup);
    this._bodyGroups.ares = aresGroup;

    const aresGeo = _buildSteppedVoxelPlanetGeometry({
      gridSize: 21,
      radius: COSMOS_BODIES.ares.radius,
      seed: 2027,
      colorFn: (nx, ny, nz) => {
        if (Math.abs(ny) > 0.84) return [0.92, 0.90, 0.88]; // Polar ice cap
        const band = Math.sin(ny * 4.5 + nx * 2.1) * 0.5 + 0.5;
        if (band > 0.65) return [0.78, 0.34, 0.20];
        if (band > 0.35) return [0.66, 0.25, 0.14];
        return [0.46, 0.19, 0.12];
      },
    });
    this._ownedGeometries.push(aresGeo);

    const aresMesh = new THREE.Mesh(aresGeo, this._planetVoxelMat);
    aresMesh.name = 'VoxelAresMesh';
    aresGroup.add(aresMesh);

    // 3 destructible city_spaceport colony bases deploying at Era 8+
    for (let i = 0; i < ARES_COLONY_COUNT; i++) {
      const dir = _fibonacciDir(i * 3 + 2, 10, 0.55);
      const holder = new THREE.Group();
      holder.position.copy(dir).multiplyScalar(COSMOS_BODIES.ares.radius - 0.1);
      holder.quaternion.setFromUnitVectors(UP, dir);
      holder.visible = false;
      aresGroup.add(holder);

      const struct = _createStructure('city_spaceport', {
        voxelSize: 0.44,
        material: this._structMat,
        name: `ares_colony_${i}`,
        gravityCollapse: true,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `ares_colony_${i}`,
        category: 'colony',
        targetKind: 'city_spaceport',
        bodyId: 'ares',
        holder,
        structure: struct,
        minEra: 8,
        deployed: false,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: COSMOS_BODIES.ares.gravity,
        boundRadius: _computeBoundingRadius(struct, 4.2),
      });
      this._colonies.push(entry);
    }
  }

  _buildBoreas() {
    const boreasGroup = new THREE.Group();
    boreasGroup.name = 'VoxelBoreas';
    this._root.add(boreasGroup);
    this._bodyGroups.boreas = boreasGroup;

    const boreasGeo = _buildSteppedVoxelPlanetGeometry({
      gridSize: 21,
      radius: COSMOS_BODIES.boreas.radius,
      seed: 3041,
      colorFn: (nx, ny, nz) => {
        const band = Math.sin(ny * 6.0 + nz * 1.4) * 0.5 + 0.5;
        if (Math.abs(ny) > 0.72 || band > 0.72) return [0.78, 0.95, 1.0];
        if (band > 0.38) return [0.34, 0.78, 0.94];
        return [0.16, 0.44, 0.72];
      },
    });
    this._ownedGeometries.push(boreasGeo);

    const boreasMesh = new THREE.Mesh(boreasGeo, this._planetVoxelMat);
    boreasMesh.name = 'VoxelBoreasMesh';
    boreasGroup.add(boreasMesh);

    // Crisp icy voxel ring around Boreas
    const ringGeo = _buildVoxelPlanetaryRingGeometry(36, 49, 44, 3099);
    this._ownedGeometries.push(ringGeo);
    const ringMesh = new THREE.Mesh(ringGeo, this._ringVoxelMat);
    ringMesh.name = 'VoxelBoreasRing';
    ringMesh.rotation.set(0.32, 0.12, -0.18);
    boreasGroup.add(ringMesh);
    this._boreasRing = ringMesh;

    // 3 destructible voxel_colony_base cryo-stations deploying at Era 8+
    for (let i = 0; i < BOREAS_COLONY_COUNT; i++) {
      const dir = _fibonacciDir(i * 3, 10, 0.55);
      const holder = new THREE.Group();
      holder.position.copy(dir).multiplyScalar(COSMOS_BODIES.boreas.radius - 0.1);
      holder.quaternion.setFromUnitVectors(UP, dir);
      holder.visible = false;
      boreasGroup.add(holder);

      const struct = _createStructure('voxel_colony_base', {
        voxelSize: 0.46,
        material: this._structMat,
        name: `boreas_colony_${i}`,
        gravityCollapse: true,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `boreas_colony_${i}`,
        category: 'colony',
        targetKind: 'voxel_colony_base',
        bodyId: 'boreas',
        holder,
        structure: struct,
        minEra: 8,
        deployed: false,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: COSMOS_BODIES.boreas.gravity,
        boundRadius: _computeBoundingRadius(struct, 4.4),
      });
      this._colonies.push(entry);
    }
  }

  _buildOrbitalRing() {
    const ringGroup = new THREE.Group();
    ringGroup.name = 'VoxelOrbitalRing';
    this._edenGroup.add(ringGroup);
    this._bodyGroups.orbital_ring = ringGroup;

    // 16 individually destructible ring segments
    for (let i = 0; i < RING_SEGMENT_COUNT; i++) {
      const angle = (i / RING_SEGMENT_COUNT) * Math.PI * 2;
      const holder = new THREE.Group();
      holder.name = `OrbitalRingSeg_${i}`;
      holder.position.set(Math.cos(angle) * RING_RADIUS, 0, Math.sin(angle) * RING_RADIUS);
      holder.rotation.y = -angle;
      holder.visible = false;
      ringGroup.add(holder);

      const struct = _createStructure('voxel_ring_seg', {
        voxelSize: 0.55,
        material: this._emissiveStructMat,
        name: `ring_seg_${i}`,
        gravityCollapse: false,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `ring_seg_${i}`,
        category: 'ring',
        targetKind: 'voxel_ring_seg',
        bodyId: 'orbital_ring',
        holder,
        structure: struct,
        index: i,
        angle,
        deployed: false,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: 0.0,
        boundRadius: _computeBoundingRadius(struct, 5.2),
      });
      this._ringSegments.push(entry);
    }

    // 4 tether pylons connecting Eden surface (R=planetRadius) to Orbital Ring (R=66)
    const pylonLen = Math.max(4, RING_RADIUS - this._planetRadius);
    const pylonMid = this._planetRadius + pylonLen * 0.5;
    const pylonBaseGeo = _getEntityGeoSafe('voxel_obelisk', 7);
    this._ownedGeometries.push(pylonBaseGeo);

    for (let i = 0; i < RING_PYLON_COUNT; i++) {
      const angle = (i / RING_PYLON_COUNT) * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const pylon = new THREE.Mesh(pylonBaseGeo, this._emissiveStructMat);
      pylon.name = `OrbitalTetherPylon_${i}`;
      pylon.position.copy(dir).multiplyScalar(pylonMid);
      pylon.quaternion.setFromUnitVectors(UP, dir);
      pylon.scale.set(0.95, pylonLen * 0.55, 0.95);
      pylon.visible = false;
      ringGroup.add(pylon);
      this._ringPylons.push(pylon);
    }
  }

  _buildDysonSwarm() {
    const dysonGroup = new THREE.Group();
    dysonGroup.name = 'VoxelDysonSwarm';
    this._getSunWorldPos(dysonGroup.position);
    this._root.add(dysonGroup);
    this._bodyGroups.dyson_swarm = dysonGroup;

    for (let i = 0; i < DYSON_NODE_COUNT; i++) {
      const band = i % 3;
      const bandIdx = Math.floor(i / 3);
      const countInBand = DYSON_NODE_COUNT / 3;
      const baseAngle = (bandIdx / countInBand) * Math.PI * 2;
      const tiltX = (band - 1) * 0.52;
      const tiltZ = band === 1 ? 0.35 : -0.22;
      const orbitR = DYSON_RADIUS + band * 3.5;

      const holder = new THREE.Group();
      holder.name = `DysonNode_${i}`;
      holder.visible = false;
      dysonGroup.add(holder);

      const struct = _createStructure('voxel_dyson_node', {
        voxelSize: 0.62,
        material: this._emissiveStructMat,
        name: `dyson_node_${i}`,
        gravityCollapse: false,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `dyson_node_${i}`,
        category: 'dyson',
        targetKind: 'voxel_dyson_node',
        bodyId: 'dyson_swarm',
        holder,
        structure: struct,
        index: i,
        baseAngle,
        orbitR,
        tiltX,
        tiltZ,
        speed: 0.14 + band * 0.03,
        deployed: false,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: 0.0,
        boundRadius: _computeBoundingRadius(struct, 5.4),
      });
      this._dysonNodes.push(entry);
    }
  }

  _buildFleets() {
    this._fleetRoot = new THREE.Group();
    this._fleetRoot.name = 'VoxelStarshipFleets';
    this._root.add(this._fleetRoot);

    for (let i = 0; i < FLEET_COUNT; i++) {
      const def = DEFAULT_FLEET_ROUTES[i % DEFAULT_FLEET_ROUTES.length];
      const holder = new THREE.Group();
      holder.name = `VoxelStarship_${i}`;
      holder.visible = false;
      this._fleetRoot.add(holder);

      const struct = _createStructure('voxel_starship', {
        voxelSize: 0.36,
        material: this._emissiveStructMat,
        name: `fleet_ship_${i}`,
        gravityCollapse: false,
      });
      holder.add(struct.mesh);

      const entry = this._registerStructure({
        id: `fleet_ship_${i}`,
        category: 'fleet',
        targetKind: 'voxel_starship',
        bodyId: def.fromBody,
        holder,
        structure: struct,
        index: i,
        fromBody: def.fromBody,
        toBody: def.toBody,
        routeType: def.type,
        minEra: def.minEra,
        progress: (i * 0.19) % 1,
        speed: 0.075 + (i % 4) * 0.018,
        deployed: false,
        integrity: 1,
        destroyed: false,
        chainTriggered: false,
        gravity: 0.0,
        boundRadius: _computeBoundingRadius(struct, 2.8),
      });
      this._fleets.push(entry);
    }
  }

  _initDebrisPool() {
    const geo = _buildUnitVoxelBoxGeometry();
    this._ownedGeometries.push(geo);
    this._debrisMesh = new THREE.InstancedMesh(geo, this._debrisMat, DEBRIS_POOL_SIZE);
    this._debrisMesh.name = 'CosmosVoxelDebrisPool';
    this._debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._debrisMesh.frustumCulled = false;

    this._debrisPx = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisPy = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisPz = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisVx = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisVy = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisVz = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisRx = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisRy = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisRz = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisAvx = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisAvy = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisAvz = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisScale = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisLife = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisGrav = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisGx = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisGy = new Float32Array(DEBRIS_POOL_SIZE);
    this._debrisGz = new Float32Array(DEBRIS_POOL_SIZE);

    this._debrisWriteIdx = 0;
    this._activeDebrisCount = 0;

    _tmpMat4.makeScale(0, 0, 0);
    _tmpColor.setHex(0xffffff);
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      this._debrisMesh.setMatrixAt(i, _tmpMat4);
      this._debrisMesh.setColorAt(i, _tmpColor);
    }
    this._debrisMesh.instanceMatrix.needsUpdate = true;
    if (this._debrisMesh.instanceColor) this._debrisMesh.instanceColor.needsUpdate = true;
    this._root.add(this._debrisMesh);
  }

  _spawnDebris(worldPos, colorHex, gravityStrength, gravityOrigin, scale = 0.55) {
    const i = this._debrisWriteIdx;
    this._debrisWriteIdx = (this._debrisWriteIdx + 1) % DEBRIS_POOL_SIZE;

    if (this._debrisLife[i] <= 0) this._activeDebrisCount++;

    this._debrisPx[i] = worldPos.x;
    this._debrisPy[i] = worldPos.y;
    this._debrisPz[i] = worldPos.z;

    const theta = this._rng() * Math.PI * 2;
    const phi = (this._rng() - 0.35) * Math.PI;
    const spd = 3.5 + this._rng() * 9.0;
    this._debrisVx[i] = Math.cos(theta) * Math.cos(phi) * spd;
    this._debrisVy[i] = Math.sin(phi) * spd;
    this._debrisVz[i] = Math.sin(theta) * Math.cos(phi) * spd;

    this._debrisRx[i] = this._rng() * Math.PI;
    this._debrisRy[i] = this._rng() * Math.PI;
    this._debrisRz[i] = this._rng() * Math.PI;
    this._debrisAvx[i] = (this._rng() - 0.5) * 6;
    this._debrisAvy[i] = (this._rng() - 0.5) * 6;
    this._debrisAvz[i] = (this._rng() - 0.5) * 6;

    this._debrisScale[i] = scale * (0.7 + this._rng() * 0.65);
    this._debrisLife[i] = 2.6 + this._rng() * 2.4;
    this._debrisGrav[i] = gravityStrength;
    this._debrisGx[i] = gravityOrigin.x;
    this._debrisGy[i] = gravityOrigin.y;
    this._debrisGz[i] = gravityOrigin.z;

    _tmpColor.setHex(Number.isFinite(colorHex) ? colorHex : 0xb8c4d0);
    this._debrisMesh.setColorAt(i, _tmpColor);
    if (this._debrisMesh.instanceColor) this._debrisMesh.instanceColor.needsUpdate = true;
  }

  _updateDebris(dt) {
    if (this._activeDebrisCount <= 0) return;
    let alive = 0;

    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      let life = this._debrisLife[i];
      if (life <= 0) continue;
      life -= dt;
      this._debrisLife[i] = life;

      if (life <= 0) {
        _tmpMat4.makeScale(0, 0, 0);
        this._debrisMesh.setMatrixAt(i, _tmpMat4);
        continue;
      }
      alive++;

      const grav = this._debrisGrav[i];
      if (grav > 0.001) {
        const dx = this._debrisGx[i] - this._debrisPx[i];
        const dy = this._debrisGy[i] - this._debrisPy[i];
        const dz = this._debrisGz[i] - this._debrisPz[i];
        const dist = Math.hypot(dx, dy, dz) || 1;
        const accel = grav * 9.81;
        this._debrisVx[i] += (dx / dist) * accel * dt;
        this._debrisVy[i] += (dy / dist) * accel * dt;
        this._debrisVz[i] += (dz / dist) * accel * dt;
      }

      // Subtle drag in 0g/atmosphere
      const drag = Math.pow(0.92, dt);
      this._debrisVx[i] *= drag;
      this._debrisVy[i] *= drag;
      this._debrisVz[i] *= drag;

      this._debrisPx[i] += this._debrisVx[i] * dt;
      this._debrisPy[i] += this._debrisVy[i] * dt;
      this._debrisPz[i] += this._debrisVz[i] * dt;

      this._debrisRx[i] += this._debrisAvx[i] * dt;
      this._debrisRy[i] += this._debrisAvy[i] * dt;
      this._debrisRz[i] += this._debrisAvz[i] * dt;

      const fade = life < 0.8 ? life / 0.8 : 1;
      const sc = this._debrisScale[i] * fade;
      _tmpV1.set(this._debrisPx[i], this._debrisPy[i], this._debrisPz[i]);
      _tmpEuler.set(this._debrisRx[i], this._debrisRy[i], this._debrisRz[i]);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(sc, sc, sc);
      _tmpMat4.compose(_tmpV1, _tmpQuat, _tmpScale);
      this._debrisMesh.setMatrixAt(i, _tmpMat4);
    }

    this._activeDebrisCount = alive;
    this._debrisMesh.instanceMatrix.needsUpdate = true;
  }

  _syncDeploymentForEra(eraIndex) {
    const era = _clamp(Math.floor(Number(eraIndex) || 0), 0, 9);
    this._eraIndex = era;

    // 1. Eden 5-tier megacities (visible Era >= 3, upgrades tier 0..4)
    const cityTier = _eraToCityTier(era);
    for (let i = 0; i < this._megacities.length; i++) {
      const entry = this._megacities[i];
      if (cityTier < 0) {
        entry.deployed = false;
        entry.holder.visible = false;
      } else {
        entry.deployed = true;
        if (entry.tier !== cityTier && !entry.destroyed) {
          const nextKind = _megacityKindForTier(cityTier, i);
          const nextStruct = _createStructure(nextKind, {
            voxelSize: 0.42 + cityTier * 0.04,
            material: cityTier >= 3 ? this._emissiveStructMat : this._structMat,
            name: entry.id,
            gravityCollapse: true,
          });
          entry.holder.remove(entry.structure.mesh);
          entry.structure.dispose();
          entry.structure = nextStruct;
          entry.targetKind = nextKind;
          entry.tier = cityTier;
          entry.integrity = 1;
          entry.chainTriggered = false;
          entry.boundRadius = _computeBoundingRadius(nextStruct, 4.5 + cityTier * 0.6);
          entry.holder.add(nextStruct.mesh);
        }
        entry.holder.visible = !entry.destroyed;
      }
    }

    // 2. Colonies (Luna Era 7+, Ares & Boreas Era 8+)
    for (let i = 0; i < this._colonies.length; i++) {
      const entry = this._colonies[i];
      entry.deployed = era >= entry.minEra;
      entry.holder.visible = entry.deployed && !entry.destroyed;
    }

    // 3. Orbital Ring (progressive across Era 7..9)
    const ringCount = era < 7 ? 0 : era === 7 ? 8 : era === 8 ? 12 : RING_SEGMENT_COUNT;
    for (let i = 0; i < this._ringSegments.length; i++) {
      const entry = this._ringSegments[i];
      entry.deployed = i < ringCount;
      entry.holder.visible = entry.deployed && !entry.destroyed;
    }
    const pylonCount = era < 7 ? 0 : era === 7 ? 2 : era === 8 ? 3 : RING_PYLON_COUNT;
    for (let i = 0; i < this._ringPylons.length; i++) {
      this._ringPylons[i].visible = i < pylonCount;
    }

    // 4. Dyson-Swarm (progressive across Era 8..9)
    const dysonCount = era < 8 ? 0 : era === 8 ? 12 : DYSON_NODE_COUNT;
    for (let i = 0; i < this._dysonNodes.length; i++) {
      const entry = this._dysonNodes[i];
      entry.deployed = i < dysonCount;
      entry.holder.visible = entry.deployed && !entry.destroyed;
    }

    // 5. Fleets (progressive across Era 7..9)
    const fleetCount = era < 7 ? 0 : era === 7 ? 4 : era === 8 ? 8 : FLEET_COUNT;
    for (let i = 0; i < this._fleets.length; i++) {
      const entry = this._fleets[i];
      entry.deployed = i < fleetCount;
      entry.holder.visible = entry.deployed && !entry.destroyed;
    }

    this._recomputeStats();
  }

  _updateOrbits(dt, geoState) {
    this._time += dt;
    const t = this._time;

    // Luna orbit (inclined)
    if (this._bodyGroups.luna) {
      const a = 0.6 + t * 0.085;
      const r = COSMOS_BODIES.luna.orbitRadius;
      this._bodyGroups.luna.position.set(Math.cos(a) * r, Math.sin(a * 0.7) * 14, Math.sin(a) * r);
      this._bodyGroups.luna.rotation.y = a + Math.PI;
    }

    // Ares orbit
    if (this._bodyGroups.ares) {
      const a = 2.25 + t * 0.036;
      const r = COSMOS_BODIES.ares.orbitRadius;
      this._bodyGroups.ares.position.set(Math.cos(a) * r, Math.sin(a * 1.1) * 22, Math.sin(a) * r);
      this._bodyGroups.ares.rotation.y = t * 0.09;
    }

    // Boreas orbit
    if (this._bodyGroups.boreas) {
      const a = 4.15 + t * 0.022;
      const r = COSMOS_BODIES.boreas.orbitRadius;
      this._bodyGroups.boreas.position.set(Math.cos(a) * r, Math.cos(a * 0.8) * 32, Math.sin(a) * r);
      this._bodyGroups.boreas.rotation.y = t * 0.07;
      if (this._boreasRing) this._boreasRing.rotation.z = -0.18 + Math.sin(t * 0.25) * 0.04;
    }

    // Orbital ring slow spin
    if (this._bodyGroups.orbital_ring) {
      this._bodyGroups.orbital_ring.rotation.y = t * 0.045;
    }

    // Asteroids belt orbit & tumble
    for (let i = 0; i < this._asteroids.length; i++) {
      const a = this._asteroids[i];
      if (!a.holder.visible) continue;
      a.angle += a.speed * dt;
      a.holder.position.set(Math.cos(a.angle) * a.orbitR, a.yOffset, Math.sin(a.angle) * a.orbitR);
      a.holder.rotation.x += a.spinX * dt;
      a.holder.rotation.y += a.spinY * dt;
    }

    // Dyson-Swarm follows Sun
    const sunGroup = this._bodyGroups.dyson_swarm;
    if (sunGroup) {
      this._getSunWorldPos(sunGroup.position);
      for (let i = 0; i < this._dysonNodes.length; i++) {
        const node = this._dysonNodes[i];
        if (!node.deployed || node.destroyed) continue;
        const a = node.baseAngle + t * node.speed;
        const x = Math.cos(a) * node.orbitR;
        const z = Math.sin(a) * node.orbitR;
        const y = Math.sin(a + node.tiltX) * (node.orbitR * 0.42) + Math.cos(a + node.tiltZ) * 4;
        node.holder.position.set(x, y, z);
        // Orient collector inward toward Sun (local origin)
        _tmpV1.set(-x, -y, -z);
        if (_tmpV1.lengthSq() > 1e-4) {
          _tmpV1.normalize();
          node.holder.quaternion.setFromUnitVectors(UP, _tmpV1);
        }
      }
    }

    this._refreshBodyWorldPositions();

    // Update 3D voxel fleets along live curved routes (geoState?.routes when present)
    const liveRoutes = Array.isArray(geoState?.routes)
      ? geoState.routes.filter((rt) => rt && rt.fromBody && rt.toBody && this._bodyWorldPos[rt.fromBody] && this._bodyWorldPos[rt.toBody])
      : null;

    for (let i = 0; i < this._fleets.length; i++) {
      const ship = this._fleets[i];
      if (!ship.deployed || ship.destroyed) continue;
      if (liveRoutes && liveRoutes.length > 0) {
        const rt = liveRoutes[i % liveRoutes.length];
        ship.fromBody = rt.fromBody;
        ship.toBody = rt.toBody;
        ship.routeType = rt.type || ship.routeType;
      }
      ship.progress = (ship.progress + ship.speed * dt) % 1;
      const p0 = this._bodyWorldPos[ship.fromBody] || this._bodyWorldPos.eden;
      const p2 = this._bodyWorldPos[ship.toBody] || this._bodyWorldPos.orbital_ring;
      const u = ship.progress;
      const inv = 1 - u;

      // Quadratic Bézier control point bowed upward for graceful orbital transfer arcs
      _tmpV1.set(
        (p0.x + p2.x) * 0.5,
        (p0.y + p2.y) * 0.5 + 24 + (i % 3) * 14,
        (p0.z + p2.z) * 0.5 + ((i % 2 === 0 ? 1 : -1) * 18),
      );
      _tmpV2.set(
        inv * inv * p0.x + 2 * inv * u * _tmpV1.x + u * u * p2.x,
        inv * inv * p0.y + 2 * inv * u * _tmpV1.y + u * u * p2.y,
        inv * inv * p0.z + 2 * inv * u * _tmpV1.z + u * u * p2.z,
      );
      ship.holder.position.copy(_tmpV2);

      // Tangent direction along Bézier curve
      _tmpV3.set(
        2 * inv * (_tmpV1.x - p0.x) + 2 * u * (p2.x - _tmpV1.x),
        2 * inv * (_tmpV1.y - p0.y) + 2 * u * (p2.y - _tmpV1.y),
        2 * inv * (_tmpV1.z - p0.z) + 2 * u * (p2.z - _tmpV1.z),
      );
      if (_tmpV3.lengthSq() > 1e-4) {
        _tmpV3.normalize();
        ship.holder.quaternion.setFromUnitVectors(UP, _tmpV3);
      }
    }
  }

  _refreshBodyWorldPositions() {
    if (this._planetGroup?.getWorldPosition) {
      this._planetGroup.getWorldPosition(this._bodyWorldPos.eden);
    } else {
      this._edenGroup.getWorldPosition(this._bodyWorldPos.eden);
    }
    this._bodyWorldPos.orbital_ring.copy(this._bodyWorldPos.eden);

    if (this._bodyGroups.luna) this._bodyGroups.luna.getWorldPosition(this._bodyWorldPos.luna);
    if (this._bodyGroups.ares) this._bodyGroups.ares.getWorldPosition(this._bodyWorldPos.ares);
    if (this._bodyGroups.boreas) this._bodyGroups.boreas.getWorldPosition(this._bodyWorldPos.boreas);
    if (this._bodyGroups.dyson_swarm) this._bodyGroups.dyson_swarm.getWorldPosition(this._bodyWorldPos.dyson_swarm);
  }

  _recomputeStats() {
    let destroyed = 0;
    let penalty = 0;

    for (let i = 0; i < this._structures.length; i++) {
      const s = this._structures[i];
      if (s.destroyed) {
        destroyed++;
        penalty += KARDASHEV_WEIGHTS[s.category] ?? 0.005;
      } else if (s.deployed && s.integrity < 1) {
        penalty += (1 - s.integrity) * (KARDASHEV_WEIGHTS[s.category] ?? 0.005);
      }
    }
    this._destroyedStructures = destroyed;
    this._kardashevPenalty = _clamp(penalty, 0, 0.85);
  }

  _ensureCameraRanges(renderer) {
    if (renderer?.controls) {
      const curMax = Number(renderer.controls.maxDistance) || 0;
      if (curMax < 1400) renderer.controls.maxDistance = 1400;
    }
    if (renderer?.camera) {
      const curFar = Number(renderer.camera.far) || 0;
      if (curFar < 6000) {
        renderer.camera.far = 6000;
        renderer.camera.updateProjectionMatrix?.();
      }
    }
  }

  _updateFocusSlew(dt) {
    if (!this._focusActive || !this._focusRenderer) return;
    const renderer = this._focusRenderer;
    const targetWorld = this._bodyWorldPos[this._focusBodyId];
    if (!targetWorld) {
      this._focusActive = false;
      return;
    }
    this._focusElapsed += dt;
    const alpha = _clamp(dt * 4.5, 0, 1);

    if (renderer.controls?.target?.lerp) {
      renderer.controls.target.lerp(targetWorld, alpha);
    }
    _tmpV1.copy(targetWorld).add(this._focusOffset);
    if (renderer.camera?.position?.lerp) {
      renderer.camera.position.lerp(_tmpV1, alpha);
    }
    renderer.controls?.update?.();

    const dist = renderer.camera?.position?.distanceTo ? renderer.camera.position.distanceTo(_tmpV1) : 0;
    if (dist < 0.75 || this._focusElapsed > 1.8) {
      this._focusActive = false;
    }
  }

  /**
   * Raycast against all visible/deployed destructible voxel structures.
   */
  raycastCosmos(origin, direction, maxDist = 2400) {
    const miss = {
      hit: false,
      point: null,
      normal: null,
      distance: Infinity,
      targetId: null,
      targetKind: null,
      bodyId: null,
      structure: null,
    };
    if (!_readVec3(origin, _tmpV1) || !_readVec3(direction, _tmpV2)) return miss;
    if (_tmpV2.lengthSq() < 1e-10) return miss;
    _tmpV2.normalize();

    this._root.updateMatrixWorld(true);
    this._edenGroup.updateMatrixWorld(true);

    const meshMap = new Map();
    const targets = [];
    for (let i = 0; i < this._structures.length; i++) {
      const entry = this._structures[i];
      if (!entry.deployed || entry.destroyed || !entry.holder.visible || !entry.structure?.mesh?.visible) continue;
      targets.push(entry.structure.mesh);
      meshMap.set(entry.structure.mesh, entry);
    }
    if (targets.length === 0) return miss;

    _raycaster.set(_tmpV1, _tmpV2);
    _raycaster.near = 0.05;
    _raycaster.far = Number.isFinite(maxDist) && maxDist > 0 ? maxDist : 2400;

    const hits = _raycaster.intersectObjects(targets, false);
    if (!hits || hits.length === 0) return miss;

    const best = hits[0];
    const entry = meshMap.get(best.object);
    if (!entry) return miss;

    const normal = new THREE.Vector3(0, 1, 0);
    if (best.face?.normal) {
      _tmpNormalMat.getNormalMatrix(best.object.matrixWorld);
      normal.copy(best.face.normal).applyMatrix3(_tmpNormalMat).normalize();
    }

    return {
      hit: true,
      point: best.point.clone(),
      normal,
      distance: best.distance,
      targetId: entry.id,
      targetKind: entry.targetKind,
      bodyId: entry.bodyId,
      structure: entry.structure,
    };
  }

  /**
   * Pure full-voxel blast carving blocks out of all deployed destructible structures
   * within `radius` (or explicitly matching `opts.targetId`). Triggers a single
   * secondary chain reaction if any structure drops below 0.25 integrity.
   */
  applyVoxelBlast(worldPos, radius = 6, damage = 80, opts = {}) {
    this._root.updateMatrixWorld(true);
    this._edenGroup.updateMatrixWorld(true);

    const center = new THREE.Vector3();
    let hasCenter = _readVec3(worldPos, center);
    if (!hasCenter && opts.targetId && this._structureById.has(opts.targetId)) {
      const target = this._structureById.get(opts.targetId);
      target.holder.getWorldPosition(center);
      hasCenter = true;
    }
    if (!hasCenter) {
      return {
        hit: false,
        structuresHit: 0,
        removedBlocks: 0,
        collapsedBlocks: 0,
        destroyedCount: 0,
        remainingRatio: 1,
        kardashevPenalty: this._kardashevPenalty,
      };
    }

    const baseRadius = Math.max(0.5, Number(radius) || 6);
    const dmg = Math.max(1, Number(damage) || 80);
    const effRadius = baseRadius * _clamp(dmg / 80, 0.5, 2.5);
    const isChain = Boolean(opts._isChain);

    let structuresHit = 0;
    let removedBlocks = 0;
    let collapsedBlocks = 0;
    let destroyedCount = 0;
    let minRatio = 1;
    const chainQueue = [];

    for (let i = 0; i < this._structures.length; i++) {
      const entry = this._structures[i];
      if (!entry.deployed || entry.destroyed) continue;
      if (opts.targetId && entry.id !== opts.targetId && !isChain) continue;

      const mesh = entry.structure?.mesh;
      if (!mesh) continue;

      mesh.updateWorldMatrix(true, false);
      mesh.getWorldPosition(_tmpV3);
      const dist = _tmpV3.distanceTo(center);
      const boundR = Math.max(entry.boundRadius || 4, 2.5);
      if (!opts.targetId && dist > effRadius + boundR) continue;

      // Transform world blast center & radius into mesh local space
      _tmpV4.copy(center);
      mesh.worldToLocal(_tmpV4);
      const worldScale = mesh.getWorldScale(_tmpScale);
      const avgScale = Math.max(0.05, (Math.abs(worldScale.x) + Math.abs(worldScale.y) + Math.abs(worldScale.z)) / 3);
      const localRadius = effRadius / avgScale;

      let res = null;
      try {
        res = entry.structure.carveSphere(_tmpV4, localRadius);
      } catch {
        continue;
      }
      if (!res) continue;

      const rem = Number(res.removedBlocks) || 0;
      const col = Number(res.collapsedBlocks) || 0;
      if (rem > 0 || col > 0 || opts.targetId === entry.id) {
        structuresHit++;
        removedBlocks += rem;
        collapsedBlocks += col;
        this._totalBlocksCarved += rem + col;

        const ratio = Number.isFinite(res.remainingRatio) ? _clamp(res.remainingRatio, 0, 1) : 1;
        entry.integrity = ratio;
        minRatio = Math.min(minRatio, ratio);

        // Spawn tumbling voxel debris cubes from carved debrisCells
        const gravOrigin = this._bodyWorldPos[entry.bodyId] || this._bodyWorldPos.eden;
        const cells = Array.isArray(res.debrisCells) ? res.debrisCells : [];
        for (let c = 0; c < cells.length; c++) {
          const cell = cells[c];
          _tmpV1.set(Number(cell.x) || 0, Number(cell.y) || 0, Number(cell.z) || 0);
          mesh.localToWorld(_tmpV1);
          this._spawnDebris(_tmpV1, cell.color ?? FALLBACK_COLORS[entry.targetKind] ?? 0xb8c4d0, entry.gravity, gravOrigin, 0.55);
        }

        // Update bounding sphere after geometry rebuild
        mesh.geometry?.computeBoundingSphere?.();
        mesh.geometry?.computeBoundingBox?.();

        if (res.destroyed || ratio <= 0.02) {
          entry.destroyed = true;
          entry.integrity = 0;
          entry.holder.visible = false;
          this._destroyedIds.add(entry.id);
          destroyedCount++;
        } else if (ratio < 0.25 && !entry.chainTriggered && !isChain) {
          entry.chainTriggered = true;
          chainQueue.push(_tmpV3.clone());
        }
      }
    }

    // Execute secondary chain reaction blasts once
    for (let q = 0; q < chainQueue.length; q++) {
      const sub = this.applyVoxelBlast(chainQueue[q], Math.max(4, effRadius * 0.85), Math.max(40, dmg * 0.55), {
        _isChain: true,
      });
      structuresHit += sub.structuresHit;
      removedBlocks += sub.removedBlocks;
      collapsedBlocks += sub.collapsedBlocks;
      destroyedCount += sub.destroyedCount;
      minRatio = Math.min(minRatio, sub.remainingRatio);
    }

    this._recomputeStats();

    const payload = {
      hit: structuresHit > 0,
      structuresHit,
      removedBlocks,
      collapsedBlocks,
      destroyedCount,
      remainingRatio: structuresHit > 0 ? minRatio : this._computeOverallIntegrity(),
      kardashevPenalty: this._kardashevPenalty,
    };

    if (payload.hit && !isChain && this._onDestruction) {
      try {
        this._onDestruction({ ...payload, position: [center.x, center.y, center.z] });
      } catch {
        // Ignore observer errors
      }
    }

    return payload;
  }

  /**
   * Smoothly focuses camera & OrbitControls target on one of the 6 COSMOS_BODIES.
   */
  focusBody(bodyId, renderer = null) {
    const body = COSMOS_BODIES[bodyId] || COSMOS_BODIES.eden;
    this._refreshBodyWorldPositions();
    this._ensureCameraRanges(renderer);

    const dist = body.id === 'orbital_ring' ? 140 : body.id === 'dyson_swarm' ? 105 : Math.max(46, body.radius * 3.1);
    this._focusOffset.set(dist * 0.65, dist * 0.42, dist * 0.92);
    this._focusBodyId = body.id;
    this._focusRenderer = renderer;
    this._focusElapsed = 0;
    this._focusActive = Boolean(renderer?.controls?.target || renderer?.camera?.position);

    const target = this._bodyWorldPos[body.id] || this._bodyWorldPos.eden;
    if (renderer?.controls?.target?.copy && !renderer.camera) {
      renderer.controls.target.copy(target);
    }

    return {
      ok: true,
      bodyId: body.id,
      name: body.name,
      target: [target.x, target.y, target.z],
      cameraOffset: [this._focusOffset.x, this._focusOffset.y, this._focusOffset.z],
    };
  }

  /**
   * Places camera/exosuit at the body's surface or orbital deck with local gravity.
   */
  diveToBody(bodyId, renderer = null) {
    const body = COSMOS_BODIES[bodyId] || COSMOS_BODIES.eden;
    this._refreshBodyWorldPositions();
    this._ensureCameraRanges(renderer);

    this._activeBodyId = body.id;
    this._activeGravity = body.gravity;
    this._focusActive = false;

    const worldPos = this._bodyWorldPos[body.id] || this._bodyWorldPos.eden;
    const landPos = new THREE.Vector3();
    const lookPos = new THREE.Vector3();

    if (body.id === 'eden') {
      const r = this._getSurfaceRadius ? this._getSurfaceRadius(UP) : this._planetRadius;
      landPos.set(worldPos.x, worldPos.y + r + 2.4, worldPos.z);
      lookPos.set(worldPos.x + 12, worldPos.y + r + 2.2, worldPos.z);
    } else if (body.id === 'orbital_ring') {
      landPos.set(worldPos.x + RING_RADIUS, worldPos.y + 3.2, worldPos.z);
      lookPos.set(worldPos.x, worldPos.y + 1.5, worldPos.z);
    } else if (body.id === 'dyson_swarm') {
      landPos.set(worldPos.x - DYSON_RADIUS, worldPos.y + 6.0, worldPos.z);
      lookPos.set(worldPos.x, worldPos.y, worldPos.z);
    } else {
      _tmpV1.copy(this._bodyWorldPos.eden).sub(worldPos);
      if (_tmpV1.lengthSq() < 1e-4) _tmpV1.set(0, 1, 0);
      _tmpV1.normalize();
      landPos.copy(worldPos).addScaledVector(_tmpV1, body.radius + 2.2);
      lookPos.copy(this._bodyWorldPos.eden);
    }

    if (renderer?.camera?.position?.copy) {
      renderer.camera.position.copy(landPos);
      renderer.camera.lookAt?.(lookPos);
    }
    if (renderer?.controls?.target?.copy) {
      renderer.controls.target.copy(lookPos);
      renderer.controls.update?.();
    }
    if (renderer?.exosuit?.position?.copy) {
      renderer.exosuit.position.copy(landPos);
    }
    if (typeof renderer?.setFpsMode === 'function') {
      renderer.setFpsMode(true);
    } else if (typeof renderer?.enterFps === 'function') {
      renderer.enterFps();
    } else if (typeof renderer?.setCameraMode === 'function') {
      renderer.setCameraMode('fps');
    }

    return {
      ok: true,
      bodyId: body.id,
      name: body.name,
      gravity: body.gravity,
      position: [landPos.x, landPos.y, landPos.z],
    };
  }

  getActiveBody() {
    this._refreshBodyWorldPositions();
    const meta = COSMOS_BODIES[this._activeBodyId] || COSMOS_BODIES.eden;
    const pos = this._bodyWorldPos[meta.id] || this._bodyWorldPos.eden;
    return {
      ...meta,
      worldPosition: [pos.x, pos.y, pos.z],
    };
  }

  _computeOverallIntegrity() {
    let total = 0;
    let sum = 0;
    for (let i = 0; i < this._structures.length; i++) {
      const s = this._structures[i];
      if (!s.deployed) continue;
      total++;
      sum += s.destroyed ? 0 : s.integrity;
    }
    return total > 0 ? sum / total : 1;
  }

  /**
   * Zero-GC frame update: orbital motion, progressive deployment, debris physics, focus slew.
   */
  update(dt = 0.016, evoState = null, geoState = null) {
    if (this._disposed) return;
    const step = _clamp(Number(dt) || 0.016, 0, 0.1);

    const nextEra = evoState?.eraIndex ?? evoState?.activeEra?.index ?? evoState?.era;
    if (Number.isFinite(Number(nextEra))) {
      const clamped = _clamp(Math.floor(Number(nextEra)), 0, 9);
      if (clamped !== this._eraIndex) this._syncDeploymentForEra(clamped);
    }

    this._updateOrbits(step, geoState);
    this._updateDebris(step);
    this._updateFocusSlew(step);
  }

  getState() {
    this._refreshBodyWorldPositions();

    let megacitiesIntact = 0;
    for (let i = 0; i < this._megacities.length; i++) {
      if (this._megacities[i].deployed && !this._megacities[i].destroyed) megacitiesIntact++;
    }
    let ringIntact = 0;
    for (let i = 0; i < this._ringSegments.length; i++) {
      if (this._ringSegments[i].deployed && !this._ringSegments[i].destroyed) ringIntact++;
    }
    let dysonIntact = 0;
    for (let i = 0; i < this._dysonNodes.length; i++) {
      if (this._dysonNodes[i].deployed && !this._dysonNodes[i].destroyed) dysonIntact++;
    }
    let coloniesIntact = 0;
    for (let i = 0; i < this._colonies.length; i++) {
      if (this._colonies[i].deployed && !this._colonies[i].destroyed) coloniesIntact++;
    }
    let asteroidsIntact = 0;
    for (let i = 0; i < this._asteroids.length; i++) {
      if (this._asteroids[i].deployed && !this._asteroids[i].destroyed) asteroidsIntact++;
    }
    let fleetsActive = 0;
    for (let i = 0; i < this._fleets.length; i++) {
      if (this._fleets[i].deployed && !this._fleets[i].destroyed) fleetsActive++;
    }

    const bodies = {};
    for (const [id, meta] of Object.entries(COSMOS_BODIES)) {
      const pos = this._bodyWorldPos[id] || DEFAULT_SUN_POS;
      bodies[id] = {
        ...meta,
        deployed: this._eraIndex >= meta.minEra,
        worldPosition: [pos.x, pos.y, pos.z],
      };
    }

    return {
      activeBodyId: this._activeBodyId,
      activeGravity: this._activeGravity,
      eraIndex: this._eraIndex,
      megacitiesIntact,
      megacitiesTotal: this._megacities.length,
      ringIntact,
      ringTotal: this._ringSegments.length,
      dysonIntact,
      dysonTotal: this._dysonNodes.length,
      coloniesIntact,
      coloniesTotal: this._colonies.length,
      asteroidsIntact,
      asteroidsTotal: this._asteroids.length,
      fleetsActive,
      totalBlocksCarved: this._totalBlocksCarved,
      destroyedStructures: this._destroyedStructures,
      overallIntegrity: this._computeOverallIntegrity(),
      kardashevPenalty: this._kardashevPenalty,
      bodies,
    };
  }

  /**
   * Losslessly restores every voxel structure, clears debris pool, resets counters.
   */
  restoreAll() {
    this._destroyedIds.clear();
    for (let i = 0; i < this._structures.length; i++) {
      const s = this._structures[i];
      try {
        s.structure?.restore?.();
      } catch {
        // Ignore individual restore errors
      }
      s.integrity = 1;
      s.destroyed = false;
      s.chainTriggered = false;
      s.holder.visible = s.deployed;
      s.structure?.mesh?.geometry?.computeBoundingSphere?.();
      s.structure?.mesh?.geometry?.computeBoundingBox?.();
    }

    _tmpMat4.makeScale(0, 0, 0);
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      this._debrisLife[i] = 0;
      this._debrisMesh.setMatrixAt(i, _tmpMat4);
    }
    this._activeDebrisCount = 0;
    this._debrisMesh.instanceMatrix.needsUpdate = true;

    this._totalBlocksCarved = 0;
    this._destroyedStructures = 0;
    this._kardashevPenalty = 0;
  }

  serialize() {
    return {
      version: 1,
      activeBodyId: this._activeBodyId,
      eraDeployed: this._eraIndex,
      totalBlocksCarved: this._totalBlocksCarved,
      destroyedIds: Array.from(this._destroyedIds),
    };
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return;
    if (data.activeBodyId && COSMOS_BODIES[data.activeBodyId]) {
      this._activeBodyId = data.activeBodyId;
      this._activeGravity = COSMOS_BODIES[data.activeBodyId].gravity;
    }
    if (Number.isFinite(Number(data.eraDeployed))) {
      this._syncDeploymentForEra(Number(data.eraDeployed));
    }
    this.restoreAll();
    this._totalBlocksCarved = Math.max(0, Math.floor(Number(data.totalBlocksCarved) || 0));
    if (Array.isArray(data.destroyedIds)) {
      for (let i = 0; i < data.destroyedIds.length; i++) {
        const id = data.destroyedIds[i];
        const entry = this._structureById.get(id);
        if (!entry) continue;
        entry.destroyed = true;
        entry.integrity = 0;
        entry.holder.visible = false;
        this._destroyedIds.add(id);
      }
    }
    this._recomputeStats();
  }

  /**
   * Idempotently dispose all structures, planetary geometries, debris pool, and materials.
   */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._focusActive = false;
    this._focusRenderer = null;

    for (let i = 0; i < this._structures.length; i++) {
      try {
        this._structures[i].structure?.dispose?.();
      } catch {
        // Ignore disposal errors
      }
    }
    for (let i = 0; i < this._ownedGeometries.length; i++) {
      try {
        this._ownedGeometries[i]?.dispose?.();
      } catch {
        // Ignore disposal errors
      }
    }
    this._planetVoxelMat?.dispose?.();
    this._ringVoxelMat?.dispose?.();
    this._structMat?.dispose?.();
    this._emissiveStructMat?.dispose?.();
    this._debrisMat?.dispose?.();

    this._root?.parent?.remove?.(this._root);
    if (this._planetGroup && this._edenGroup?.parent === this._planetGroup) {
      this._planetGroup.remove(this._edenGroup);
    }

    this._structures.length = 0;
    this._structureById.clear();
  }
}
