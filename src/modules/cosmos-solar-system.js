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
const FWD = new THREE.Vector3(0, 0, 1);
const RIGHT_REF = new THREE.Vector3(1, 0, 0);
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
    minEra: 8,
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
const _tmpV5 = new THREE.Vector3();
const _tmpV6 = new THREE.Vector3();
const _tmpV7 = new THREE.Vector3();
const _tmpV8 = new THREE.Vector3();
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
  geo.userData = geo.userData || {};
  geo.userData.voxelGrid = {
    gridSize: n,
    half,
    voxSize,
    solid,
    radius,
  };
  return geo;
}

/**
 * Exact 3D Amanatides-Woo DDA ray-vs-voxel surface radius query along unit direction `localDir`
 * against a stepped voxel planet's `solid[]` occupancy grid.
 */
function _sampleVoxelBodySurfaceRadius(meta, localDir) {
  if (!meta || !meta.solid) return meta?.radius ?? 14;
  const len = Math.hypot(localDir.x, localDir.y, localDir.z);
  const dx = len > 1e-8 ? localDir.x / len : 0;
  const dy = len > 1e-8 ? localDir.y / len : 1;
  const dz = len > 1e-8 ? localDir.z / len : 0;

  const n = meta.gridSize;
  const voxSize = meta.voxSize;
  const solid = meta.solid;
  const u0 = n * 0.5;

  let ix = Math.floor(u0);
  let iy = Math.floor(u0);
  let iz = Math.floor(u0);
  if (ix >= n) ix = n - 1;
  if (iy >= n) iy = n - 1;
  if (iz >= n) iz = n - 1;

  const stepX = dx > 1e-12 ? 1 : dx < -1e-12 ? -1 : 0;
  const stepY = dy > 1e-12 ? 1 : dy < -1e-12 ? -1 : 0;
  const stepZ = dz > 1e-12 ? 1 : dz < -1e-12 ? -1 : 0;

  let tMaxX = stepX > 0 ? (ix + 1 - u0) / dx : stepX < 0 ? (ix - u0) / dx : Infinity;
  let tMaxY = stepY > 0 ? (iy + 1 - u0) / dy : stepY < 0 ? (iy - u0) / dy : Infinity;
  let tMaxZ = stepZ > 0 ? (iz + 1 - u0) / dz : stepZ < 0 ? (iz - u0) / dz : Infinity;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

  let bestS = 0;
  const maxSteps = n * 3 + 6;
  for (let step = 0; step < maxSteps; step++) {
    if (ix < 0 || ix >= n || iy < 0 || iy >= n || iz < 0 || iz >= n) break;
    const sExit = Math.min(tMaxX, tMaxY, tMaxZ);
    if (solid[ix + iz * n + iy * n * n]) {
      bestS = sExit;
    }
    if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
      ix += stepX;
      tMaxX += tDeltaX;
    } else if (tMaxY <= tMaxZ) {
      iy += stepY;
      tMaxY += tDeltaY;
    } else {
      iz += stepZ;
      tMaxZ += tDeltaZ;
    }
  }
  return bestS > 0 ? bestS * voxSize : meta.radius;
}

function _tangentBasisForDir(dir, outTan, outBitan) {
  const ref = Math.abs(dir.y) > 0.92 ? RIGHT_REF : UP;
  outTan.crossVectors(ref, dir);
  if (outTan.lengthSq() < 1e-8) outTan.set(1, 0, 0);
  outTan.normalize();
  outBitan.crossVectors(dir, outTan).normalize();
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
   * @param {((dir: THREE.Vector3) => object|null)|null} [opts.getSurfaceInfo=null]
   * @param {((dir: THREE.Vector3) => boolean)|null} [opts.isLandAtDir=null]
   * @param {((info: object) => void)|null} [opts.onDestruction=null]
   */
  constructor({
    scene = null,
    planetGroup = null,
    sunObject = null,
    planetRadius = 50,
    getSurfaceRadius = null,
    getSurfaceInfo = null,
    isLandAtDir = null,
    onDestruction = null,
  } = {}) {
    this._scene = scene;
    this._planetGroup = planetGroup;
    this._sunObject = sunObject;
    this._planetRadius = Number.isFinite(planetRadius) && planetRadius > 0 ? planetRadius : 50;
    this._getSurfaceRadius = typeof getSurfaceRadius === 'function' ? getSurfaceRadius : null;
    this._getSurfaceInfo = typeof getSurfaceInfo === 'function' ? getSurfaceInfo : null;
    this._isLandAtDir = typeof isLandAtDir === 'function' ? isLandAtDir : null;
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

    // Smooth camera focus & continuous moving-body tracking state
    this._focusActive = false;
    this._focusSlewDone = false;
    this._focusedBodyId = 'eden';
    this._focusBodyId = 'eden';
    this._focusRenderer = null;
    this._focusElapsed = 0;
    this._focusLastWallMs = 0;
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
      metalness: 0.18,
      emissive: new THREE.Color(0x506078),
      emissiveIntensity: 0.15,
    });
    this._debrisMat = new THREE.MeshStandardMaterial({
      roughness: 0.72,
      metalness: 0.16,
    });

    // Owned non-structure geometries & lights to dispose on teardown
    this._ownedGeometries = [];
    this._dysonLight = null;

    /** @type {Array<object>} Registry of all destructible structure entries */
    this._structures = [];
    this._structureById = new Map();

    // Categorized lists for fast zero-GC updates & state reads
    this._megacities = [];
    this._asteroids = [];
    this._colonies = [];
    this._ringSegments = [];
    this._ringPylons = [];
    this._ringPylonDirs = [];
    this._dysonNodes = [];
    this._fleets = [];

    // Body anchor objects, voxel occupancy metadata, and per-frame world transform deltas
    this._bodyGroups = {};
    this._planetBodiesMeta = {};
    this._bodyWorldPos = {};
    this._bodyPrevWorldPos = {};
    this._bodyDeltaPos = {};
    this._bodyRotY = {};
    this._bodyPrevRotY = {};
    this._bodyDeltaRotY = {};
    for (const id of Object.keys(COSMOS_BODIES)) {
      this._bodyWorldPos[id] = new THREE.Vector3();
      this._bodyPrevWorldPos[id] = new THREE.Vector3();
      this._bodyDeltaPos[id] = new THREE.Vector3();
      this._bodyRotY[id] = 0;
      this._bodyPrevRotY[id] = 0;
      this._bodyDeltaRotY[id] = 0;
    }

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
    this._refreshBodyWorldPositions(false);
    this._snapshotBodyTransforms();
    for (const id of Object.keys(COSMOS_BODIES)) {
      this._bodyDeltaPos[id].set(0, 0, 0);
      this._bodyDeltaRotY[id] = 0;
    }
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

  _queryEdenSurface(dir) {
    let info = null;
    if (this._getSurfaceInfo) {
      try {
        info = this._getSurfaceInfo(dir);
      } catch {
        info = null;
      }
    }
    let groundR = NaN;
    let waterR = NaN;
    let isLand = null;
    if (info && typeof info === 'object') {
      if (Number.isFinite(info.groundRadius)) groundR = info.groundRadius;
      else if (Number.isFinite(info.surfaceRadius)) groundR = info.surfaceRadius;
      if (Number.isFinite(info.waterRadius)) waterR = info.waterRadius;
      if (typeof info.isLand === 'boolean') isLand = info.isLand;
      else if (typeof info.isOverWater === 'boolean') isLand = !info.isOverWater;
      else if (typeof info.isWater === 'boolean') isLand = !info.isWater;
    }
    if (!Number.isFinite(groundR) && this._getSurfaceRadius) {
      try {
        const r = this._getSurfaceRadius(dir);
        if (Number.isFinite(r) && r > 0) groundR = r;
      } catch {
        // Ignore callback failure
      }
    }
    if (!Number.isFinite(groundR)) groundR = this._planetRadius;

    if (isLand === null && this._isLandAtDir) {
      try {
        isLand = Boolean(this._isLandAtDir(dir));
      } catch {
        isLand = null;
      }
    }
    if (isLand === null) {
      if (Number.isFinite(waterR)) {
        isLand = groundR > waterR + 0.04;
      } else if (this._getSurfaceRadius || this._getSurfaceInfo) {
        isLand = groundR > this._planetRadius + 0.32;
      } else {
        isLand = true;
      }
    }
    return { groundR, waterR, isLand };
  }

  _evaluateEdenCitySite(dir, cornerOffset = 3.2) {
    const center = this._queryEdenSurface(dir);
    const centerR = center.groundR;
    _tangentBasisForDir(dir, _tmpV5, _tmpV6);

    const d = cornerOffset * Math.SQRT1_2;
    let cornerMinR = centerR;
    let cornerMaxR = centerR;
    let dryCorners = 0;

    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        _tmpV7
          .copy(dir)
          .multiplyScalar(centerR)
          .addScaledVector(_tmpV5, sx * d)
          .addScaledVector(_tmpV6, sz * d)
          .normalize();
        const cs = this._queryEdenSurface(_tmpV7);
        if (cs.groundR < cornerMinR) cornerMinR = cs.groundR;
        if (cs.groundR > cornerMaxR) cornerMaxR = cs.groundR;
        if (cs.isLand) dryCorners++;
      }
    }

    const slopeSpread = Math.max(
      Math.abs(centerR - cornerMinR),
      Math.abs(cornerMaxR - centerR),
      cornerMaxR - cornerMinR,
    );
    const seatR = Math.min(centerR, cornerMinR + 0.25) - 0.12;
    return {
      dir: dir.clone(),
      centerR,
      cornerMinR,
      cornerMaxR,
      slopeSpread,
      dryCorners,
      isLand: center.isLand,
      seatR,
    };
  }

  _pickEdenMegacitySites(count = MEGACITY_COUNT, excludeDirs = []) {
    const poolSize = 180;
    const allSites = [];
    for (let i = 0; i < poolSize; i++) {
      const dir = _fibonacciDir(i, poolSize, 0.72);
      const site = this._evaluateEdenCitySite(dir, 3.2);
      site.poolIndex = i;
      allSites.push(site);
    }

    const dryAllCorners = allSites.filter((s) => s.isLand && s.dryCorners === 4);
    const drySomeCorners = allSites.filter((s) => s.isLand && s.dryCorners >= 2);
    const dryCenter = allSites.filter((s) => s.isLand);
    const primaryPool =
      dryAllCorners.length >= count
        ? dryAllCorners
        : drySomeCorners.length >= count
          ? drySomeCorners
          : dryCenter.length > 0
            ? dryCenter
            : allSites;

    const compareSites = (a, b) => {
      if (a.isLand !== b.isLand) return a.isLand ? -1 : 1;
      if (a.dryCorners !== b.dryCorners) return b.dryCorners - a.dryCorners;
      const slopeDiff = a.slopeSpread - b.slopeSpread;
      if (Math.abs(slopeDiff) > 0.04) return slopeDiff;
      return a.poolIndex - b.poolIndex;
    };

    const sortedPrimary = primaryPool.slice().sort(compareSites);
    const sortedDryCenter = dryCenter.slice().sort(compareSites);
    const sortedFallback = allSites.slice().sort(compareSites);

    const chosen = [];
    const usedDirs = excludeDirs.map((d) => d.clone());

    const pickWithSpacing = (candidates, maxDot) => {
      for (let i = 0; i < candidates.length && chosen.length < count; i++) {
        const cand = candidates[i];
        let tooClose = false;
        for (let j = 0; j < usedDirs.length; j++) {
          if (cand.dir.dot(usedDirs[j]) > maxDot) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose) {
          chosen.push(cand);
          usedDirs.push(cand.dir);
        }
      }
    };

    pickWithSpacing(sortedPrimary, 0.72);
    if (chosen.length < count) pickWithSpacing(sortedPrimary, 0.86);
    if (chosen.length < count) pickWithSpacing(sortedPrimary, 0.95);
    if (chosen.length < count) pickWithSpacing(sortedPrimary, 0.992);
    if (chosen.length < count) pickWithSpacing(sortedDryCenter, 0.86);
    if (chosen.length < count) pickWithSpacing(sortedDryCenter, 0.96);
    if (chosen.length < count) pickWithSpacing(sortedDryCenter, 0.998);
    if (chosen.length < count) pickWithSpacing(sortedFallback, 0.85);
    if (chosen.length < count) pickWithSpacing(sortedFallback, 0.995);

    while (chosen.length < count) {
      const fallbackDir = _fibonacciDir(chosen.length, count, 0.72);
      chosen.push(this._evaluateEdenCitySite(fallbackDir, 3.2));
    }
    return chosen;
  }

  _seatVoxelColonyOnBody(meta, dir, cornerOffset = 2.0) {
    const centerR = _sampleVoxelBodySurfaceRadius(meta, dir);
    _tangentBasisForDir(dir, _tmpV5, _tmpV6);
    const d = cornerOffset * Math.SQRT1_2;
    let cornerMinR = centerR;
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        _tmpV7
          .copy(dir)
          .multiplyScalar(centerR)
          .addScaledVector(_tmpV5, sx * d)
          .addScaledVector(_tmpV6, sz * d)
          .normalize();
        const cr = _sampleVoxelBodySurfaceRadius(meta, _tmpV7);
        if (cr < cornerMinR) cornerMinR = cr;
      }
    }
    // Seat base cleanly into the exact voxel occupancy surface: never floats (+0.00m) and never buries roofs.
    const seatR = Math.max(centerR - 0.35, Math.min(centerR, cornerMinR + 0.25)) - 0.08;
    return { centerR, cornerMinR, seatR };
  }

  _sampleEdenPylonRadius(dir) {
    const s = this._queryEdenSurface(dir);
    return Number.isFinite(s.groundR) && s.groundR > 1 ? s.groundR : this._planetRadius;
  }

  _reseatRingPylons() {
    for (let i = 0; i < this._ringPylons.length; i++) {
      const pylon = this._ringPylons[i];
      const dir = this._ringPylonDirs[i];
      if (!pylon || !dir) continue;
      const surfR = this._sampleEdenPylonRadius(dir);
      // Anchor deep below Eden's -2.2m terrain floor (<= 47.6 <= 49.5) so rotating ringGroup never floats over ocean/valleys
      const baseR = Math.max(1, Math.min(this._planetRadius - 2.4, surfR - 0.6));
      const scaleY = Math.max(1, (RING_RADIUS - baseR) / 1.85);
      pylon.position.copy(dir).multiplyScalar(baseR);
      pylon.quaternion.setFromUnitVectors(UP, dir);
      pylon.scale.set(0.95, scaleY, 0.95);
    }
  }

  /**
   * Re-queries live Eden terrain height/land info for all 10 megacities (and 4 Orbital Ring
   * tether pylons) whenever `uRelief`, `uVoxelStrength`, `uWaterHeight`, or `seed` changes.
   */
  reseatEdenMegacities({ reselectSites = false } = {}) {
    if (this._disposed) return { reseated: 0, relocated: 0 };

    let relocated = 0;
    if (reselectSites) {
      const freshSites = this._pickEdenMegacitySites(this._megacities.length);
      for (let i = 0; i < this._megacities.length; i++) {
        const entry = this._megacities[i];
        const site = freshSites[i];
        entry.dir.copy(site.dir);
        entry.holder.position.copy(entry.dir).multiplyScalar(site.seatR);
        entry.holder.quaternion.setFromUnitVectors(UP, entry.dir);
        relocated++;
      }
    } else {
      const submerged = [];
      const activeDryDirs = [];
      for (let i = 0; i < this._megacities.length; i++) {
        const entry = this._megacities[i];
        const site = this._evaluateEdenCitySite(entry.dir, 3.2);
        if (site.isLand) {
          entry.holder.position.copy(entry.dir).multiplyScalar(site.seatR);
          entry.holder.quaternion.setFromUnitVectors(UP, entry.dir);
          activeDryDirs.push(entry.dir);
        } else {
          submerged.push({ entry, site });
        }
      }
      if (submerged.length > 0) {
        const replacements = this._pickEdenMegacitySites(submerged.length, activeDryDirs);
        for (let i = 0; i < submerged.length; i++) {
          const { entry, site: oldSite } = submerged[i];
          const repl = replacements[i];
          const chosen = repl && repl.isLand ? repl : oldSite;
          if (repl && repl.isLand) relocated++;
          entry.dir.copy(chosen.dir);
          entry.holder.position.copy(entry.dir).multiplyScalar(chosen.seatR);
          entry.holder.quaternion.setFromUnitVectors(UP, entry.dir);
        }
      }
    }

    this._reseatRingPylons();
    this._edenGroup?.updateMatrixWorld?.(true);
    return { reseated: this._megacities.length, relocated };
  }

  _buildMegacities() {
    this._megacityRoot = new THREE.Group();
    this._megacityRoot.name = 'EdenMegacities';
    this._edenGroup.add(this._megacityRoot);

    const sites = this._pickEdenMegacitySites(MEGACITY_COUNT);
    for (let i = 0; i < MEGACITY_COUNT; i++) {
      const site = sites[i];
      const dir = site.dir;
      const r = Number.isFinite(site.seatR) && site.seatR > 0 ? site.seatR : this._planetRadius - 0.12;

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

    const lunaMeta = { ...lunaGeo.userData.voxelGrid, mesh: lunaMesh };
    this._planetBodiesMeta.luna = lunaMeta;

    // 3 destructible voxel_colony_base structures deploying at Era 7+
    for (let i = 0; i < LUNA_COLONY_COUNT; i++) {
      const dir = _fibonacciDir(i * 3 + 1, 10, 0.58);
      const { seatR } = this._seatVoxelColonyOnBody(lunaMeta, dir, 1.8);
      const holder = new THREE.Group();
      holder.position.copy(dir).multiplyScalar(seatR);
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
        dir,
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

    const aresMeta = { ...aresGeo.userData.voxelGrid, mesh: aresMesh };
    this._planetBodiesMeta.ares = aresMeta;

    // 3 destructible city_spaceport colony bases deploying at Era 8+
    for (let i = 0; i < ARES_COLONY_COUNT; i++) {
      const dir = _fibonacciDir(i * 3 + 2, 10, 0.55);
      const { seatR } = this._seatVoxelColonyOnBody(aresMeta, dir, 2.3);
      const holder = new THREE.Group();
      holder.position.copy(dir).multiplyScalar(seatR);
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
        dir,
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

    const boreasMeta = { ...boreasGeo.userData.voxelGrid, mesh: boreasMesh };
    this._planetBodiesMeta.boreas = boreasMeta;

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
      const { seatR } = this._seatVoxelColonyOnBody(boreasMeta, dir, 2.5);
      const holder = new THREE.Group();
      holder.position.copy(dir).multiplyScalar(seatR);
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
        dir,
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

    // 16 individually destructible ring segments forming a continuous inward-facing habitat ring
    const chord = 2 * RING_RADIUS * Math.sin(Math.PI / RING_SEGMENT_COUNT);
    for (let i = 0; i < RING_SEGMENT_COUNT; i++) {
      const angle = (i / RING_SEGMENT_COUNT) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const holder = new THREE.Group();
      holder.name = `OrbitalRingSeg_${i}`;
      holder.position.set(cosA * RING_RADIUS, 0, sinA * RING_RADIUS);

      // Right-handed basis (det = +1): +X = tangent, +Y = inward toward Eden, +Z = polar North
      _tmpV1.set(sinA, 0, -cosA);
      _tmpV2.set(-cosA, 0, -sinA);
      _tmpV3.set(0, 1, 0);
      _tmpMat4.makeBasis(_tmpV1, _tmpV2, _tmpV3);
      holder.quaternion.setFromRotationMatrix(_tmpMat4);
      holder.visible = false;
      ringGroup.add(holder);

      const struct = _createStructure('voxel_ring_seg', {
        voxelSize: 0.55,
        material: this._emissiveStructMat,
        name: `ring_seg_${i}`,
        gravityCollapse: false,
      });

      const segGeo = struct.mesh?.geometry;
      if (segGeo && !segGeo.boundingBox) segGeo.computeBoundingBox();
      const segSpanX =
        segGeo?.boundingBox && Number.isFinite(segGeo.boundingBox.max.x - segGeo.boundingBox.min.x)
          ? Math.max(0.5, segGeo.boundingBox.max.x - segGeo.boundingBox.min.x)
          : 19 * 0.55;
      const scaleX = (chord / segSpanX) * 1.04;
      struct.mesh.scale.set(scaleX, 0.42, 1.15);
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
        boundRadius: _computeBoundingRadius(struct, 14.0),
      });
      this._ringSegments.push(entry);
    }

    // 4 tether pylons anchored into Eden surface (surfR - 0.6) and meeting the ring flush at R=66
    const cachedPylonGeo = _getEntityGeoSafe('voxel_obelisk', 7);
    const pylonBaseGeo = typeof cachedPylonGeo?.clone === 'function' ? cachedPylonGeo.clone() : cachedPylonGeo;
    this._ownedGeometries.push(pylonBaseGeo);

    for (let i = 0; i < RING_PYLON_COUNT; i++) {
      const angle = (i / RING_PYLON_COUNT) * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const surfR = this._sampleEdenPylonRadius(dir);
      // Anchor deep below Eden's -2.2m terrain floor (<= 47.6 <= 49.5) so rotating ringGroup never floats
      const baseR = Math.max(1, Math.min(this._planetRadius - 2.4, surfR - 0.6));
      const scaleY = Math.max(1, (RING_RADIUS - baseR) / 1.85);

      const pylon = new THREE.Mesh(pylonBaseGeo, this._emissiveStructMat);
      pylon.name = `OrbitalTetherPylon_${i}`;
      pylon.position.copy(dir).multiplyScalar(baseR);
      pylon.quaternion.setFromUnitVectors(UP, dir);
      pylon.scale.set(0.95, scaleY, 0.95);
      pylon.visible = false;
      ringGroup.add(pylon);
      this._ringPylons.push(pylon);
      this._ringPylonDirs.push(dir);
    }
  }

  _buildDysonSwarm() {
    const dysonGroup = new THREE.Group();
    dysonGroup.name = 'VoxelDysonSwarm';
    this._getSunWorldPos(dysonGroup.position);
    this._root.add(dysonGroup);
    this._bodyGroups.dyson_swarm = dysonGroup;

    // Radial solar PointLight so outer planets, Orbital Ring & Dyson nodes stay crisply lit even on Eden night
    const dysonLight = new THREE.PointLight(0xfff2cc, 3.0, 1600, 0.2);
    dysonLight.name = 'CosmosSunRadialLight';
    dysonGroup.add(dysonLight);
    this._dysonLight = dysonLight;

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
        // Orient collector face-on (+Z) inward toward Sun (local origin)
        _tmpV1.set(-x, -y, -z);
        if (_tmpV1.lengthSq() > 1e-4) {
          _tmpV1.normalize();
          if (_tmpV1.z < -0.9999) {
            node.holder.quaternion.setFromAxisAngle(UP, Math.PI);
          } else {
            node.holder.quaternion.setFromUnitVectors(FWD, _tmpV1);
          }
        }
      }
    }

    this._refreshBodyWorldPositions(dt > 0);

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

      // Tangent direction along Bézier curve: align starship +Z nose forward with upright +Y bridge
      _tmpV3.set(
        2 * inv * (_tmpV1.x - p0.x) + 2 * u * (p2.x - _tmpV1.x),
        2 * inv * (_tmpV1.y - p0.y) + 2 * u * (p2.y - _tmpV1.y),
        2 * inv * (_tmpV1.z - p0.z) + 2 * u * (p2.z - _tmpV1.z),
      );
      if (_tmpV3.lengthSq() > 1e-4) {
        _tmpV3.normalize();
        const refUp = Math.abs(_tmpV3.y) > 0.96 ? RIGHT_REF : UP;
        _tmpV5.crossVectors(refUp, _tmpV3).normalize(); // right (+X)
        _tmpV6.crossVectors(_tmpV3, _tmpV5).normalize(); // up (+Y)
        _tmpMat4.makeBasis(_tmpV5, _tmpV6, _tmpV3);
        ship.holder.quaternion.setFromRotationMatrix(_tmpMat4);
      }
    }
  }

  _snapshotBodyTransforms() {
    for (const id of Object.keys(COSMOS_BODIES)) {
      this._bodyPrevWorldPos[id].copy(this._bodyWorldPos[id]);
      this._bodyPrevRotY[id] = this._bodyRotY[id] || 0;
    }
  }

  _refreshBodyWorldPositions(computeDeltas = false) {
    if (this._planetGroup?.getWorldPosition) {
      this._planetGroup.getWorldPosition(this._bodyWorldPos.eden);
    } else {
      this._edenGroup.getWorldPosition(this._bodyWorldPos.eden);
    }
    this._bodyWorldPos.orbital_ring.copy(this._bodyWorldPos.eden);

    const edenRotY = this._planetGroup?.rotation?.y ?? this._edenGroup?.rotation?.y ?? 0;
    this._bodyRotY.eden = edenRotY;
    this._bodyRotY.orbital_ring = edenRotY + (this._bodyGroups.orbital_ring?.rotation?.y ?? 0);

    if (this._bodyGroups.luna) {
      this._bodyGroups.luna.getWorldPosition(this._bodyWorldPos.luna);
      this._bodyRotY.luna = this._bodyGroups.luna.rotation?.y ?? 0;
    }
    if (this._bodyGroups.ares) {
      this._bodyGroups.ares.getWorldPosition(this._bodyWorldPos.ares);
      this._bodyRotY.ares = this._bodyGroups.ares.rotation?.y ?? 0;
    }
    if (this._bodyGroups.boreas) {
      this._bodyGroups.boreas.getWorldPosition(this._bodyWorldPos.boreas);
      this._bodyRotY.boreas = this._bodyGroups.boreas.rotation?.y ?? 0;
    }
    if (this._bodyGroups.dyson_swarm) {
      this._bodyGroups.dyson_swarm.getWorldPosition(this._bodyWorldPos.dyson_swarm);
      this._bodyRotY.dyson_swarm = this._bodyGroups.dyson_swarm.rotation?.y ?? 0;
    }

    if (computeDeltas) {
      for (const id of Object.keys(COSMOS_BODIES)) {
        this._bodyDeltaPos[id].subVectors(this._bodyWorldPos[id], this._bodyPrevWorldPos[id]);
        this._bodyDeltaRotY[id] = (this._bodyRotY[id] || 0) - (this._bodyPrevRotY[id] || 0);
      }
    }
  }

  /**
   * Returns the currently focused body ID (`'eden'` by default).
   */
  getFocusedBodyId() {
    return this._focusedBodyId || 'eden';
  }

  /**
   * Returns live world position, rotation, radius, gravity, and per-frame deltas for any Cosmos body.
   */
  getBodyWorldTransform(bodyId = this._activeBodyId) {
    const body = COSMOS_BODIES[bodyId] || COSMOS_BODIES.eden;
    const pos = this._bodyWorldPos[body.id] || this._bodyWorldPos.eden;
    const dPos = this._bodyDeltaPos[body.id] || this._bodyDeltaPos.eden;
    return {
      id: body.id,
      position: pos.clone(),
      rotY: this._bodyRotY[body.id] || 0,
      radius: body.id === 'eden' ? this._planetRadius : body.radius,
      gravity: body.gravity,
      deltaPos: dPos.clone(),
      deltaRotY: this._bodyDeltaRotY[body.id] || 0,
    };
  }

  /**
   * Returns exact local radial surface height for Luna/Ares/Boreas (from voxel `solid[]` occupancy),
   * Eden (from live terrain sampler), Orbital Ring (`R=66`), or Dyson-Swarm (`R=34`).
   */
  getBodySurfaceRadius(bodyId, localDir = UP) {
    const body = COSMOS_BODIES[bodyId] || COSMOS_BODIES.eden;
    if (!_readVec3(localDir, _tmpV8, UP) || _tmpV8.lengthSq() < 1e-8) {
      _tmpV8.copy(UP);
    } else {
      _tmpV8.normalize();
    }

    if (body.id === 'eden') {
      return this._queryEdenSurface(_tmpV8).groundR;
    }
    if (body.id === 'orbital_ring') {
      return RING_RADIUS;
    }
    if (body.id === 'dyson_swarm') {
      return DYSON_RADIUS;
    }
    const meta = this._planetBodiesMeta[body.id];
    if (meta) {
      return _sampleVoxelBodySurfaceRadius(meta, _tmpV8);
    }
    return body.radius;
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

  _ensureCameraRanges(renderer, body = null) {
    if (renderer?.controls) {
      const curMax = Number(renderer.controls.maxDistance) || 0;
      if (curMax < 1400) renderer.controls.maxDistance = 1400;
      if (body && typeof renderer.controls.minDistance === 'number') {
        renderer.controls.minDistance = body.id === 'eden' ? 58.5 : Math.max(12, body.radius * 1.45);
      }
    }
    if (renderer?.camera) {
      const curFar = Number(renderer.camera.far) || 0;
      if (curFar < 6000) {
        renderer.camera.far = 6000;
        renderer.camera.updateProjectionMatrix?.();
      }
    }
  }

  _nowMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  _updateFocusSlew(dt) {
    if (!this._focusActive || !this._focusRenderer) return;
    const renderer = this._focusRenderer;
    if (renderer._planetController?.freeFlyActive) return;

    const focusId = this._focusedBodyId || this._focusBodyId || 'eden';
    const targetWorld = this._bodyWorldPos[focusId];
    if (!targetWorld) {
      this._focusActive = false;
      return;
    }

    const nowMs = this._nowMs();
    const rawWallDt = this._focusLastWallMs > 0 ? Math.max(0, (nowMs - this._focusLastWallMs) * 0.001) : 0;
    this._focusLastWallMs = nowMs;
    const effDt = Math.max(dt, Math.min(0.35, rawWallDt));

    if (!this._focusSlewDone) {
      this._focusElapsed += effDt;
      const camAlpha = 1 - Math.exp(-effDt * 6.5);
      const tgtAlpha = 1 - Math.exp(-effDt * 8.5);

      if (renderer.controls?.target?.lerp) {
        renderer.controls.target.lerp(targetWorld, tgtAlpha);
      }
      _tmpV1.copy(targetWorld).add(this._focusOffset);
      if (renderer.camera?.position?.lerp) {
        renderer.camera.position.lerp(_tmpV1, camAlpha);
      }
      renderer.controls?.update?.();

      const camDist = renderer.camera?.position?.distanceTo ? renderer.camera.position.distanceTo(_tmpV1) : 0;
      const tgtDist = renderer.controls?.target?.distanceTo ? renderer.controls.target.distanceTo(targetWorld) : 0;
      if ((camDist < 0.75 && tgtDist < 0.5) || this._focusElapsed > 1.8) {
        if (renderer.controls?.target?.copy) renderer.controls.target.copy(targetWorld);
        this._focusSlewDone = true;
        if (focusId === 'eden') {
          this._focusActive = false;
        }
      }
      return;
    }

    // Continuous moving-body orbit tracking after initial slew completes
    if (focusId !== 'eden') {
      const dPos = this._bodyDeltaPos[focusId];
      if (dPos && dPos.lengthSq() > 0) {
        if (renderer.controls?.target?.add) {
          renderer.controls.target.add(dPos);
        }
        if (renderer.camera?.position?.add) {
          renderer.camera.position.add(dPos);
        }
      }
      if (renderer.controls?.target?.distanceTo && renderer.camera?.position?.add) {
        _tmpV1.subVectors(targetWorld, renderer.controls.target);
        if (_tmpV1.lengthSq() > 1e-4) {
          const pull = 1 - Math.exp(-effDt * 8.5);
          _tmpV1.multiplyScalar(pull);
          renderer.controls.target.add(_tmpV1);
          renderer.camera.position.add(_tmpV1);
        }
      }
      renderer.controls?.update?.();
    } else {
      this._focusActive = false;
    }
  }

  /**
   * Raycast against all visible/deployed destructible voxel structures,
   * Luna/Ares/Boreas voxel planet surfaces, Boreas ring, and Orbital Ring tether pylons.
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

    // Include Luna / Ares / Boreas planet meshes so shooting other bodies' surfaces hits cleanly
    for (const [bodyId, meta] of Object.entries(this._planetBodiesMeta)) {
      const mesh = meta?.mesh;
      if (!mesh || !mesh.visible || this._bodyGroups[bodyId]?.visible === false) continue;
      targets.push(mesh);
      meshMap.set(mesh, {
        id: `body_${bodyId}`,
        targetKind: 'planet_surface',
        bodyId,
        structure: null,
      });
    }

    if (this._boreasRing && this._boreasRing.visible && this._bodyGroups.boreas?.visible !== false) {
      targets.push(this._boreasRing);
      meshMap.set(this._boreasRing, {
        id: 'boreas_ring',
        targetKind: 'planetary_ring',
        bodyId: 'boreas',
        structure: null,
      });
    }

    // Include visible Orbital Ring tether pylons
    for (let i = 0; i < this._ringPylons.length; i++) {
      const pylon = this._ringPylons[i];
      if (!pylon || !pylon.visible) continue;
      targets.push(pylon);
      meshMap.set(pylon, {
        id: `ring_pylon_${i}`,
        targetKind: 'voxel_obelisk',
        bodyId: 'orbital_ring',
        structure: null,
      });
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
      structure: entry.structure ?? null,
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
        const posArr = [center.x, center.y, center.z];
        this._onDestruction({ ...payload, position: posArr, point: posArr });
      } catch {
        // Ignore observer errors
      }
    }

    return payload;
  }

  /**
   * Smoothly focuses camera & OrbitControls target on one of the 6 COSMOS_BODIES,
   * tracking moving bodies continuously in orbit mode.
   */
  focusBody(bodyId, rendererOrPlanet = null) {
    const body = COSMOS_BODIES[bodyId] || COSMOS_BODIES.eden;
    const renderer = rendererOrPlanet?.renderer || rendererOrPlanet || null;
    this._refreshBodyWorldPositions(false);
    this._ensureCameraRanges(renderer, body);

    const dist = body.id === 'orbital_ring' ? 140 : body.id === 'dyson_swarm' ? 105 : Math.max(46, body.radius * 3.1);
    this._focusOffset.set(dist * 0.65, dist * 0.42, dist * 0.92);
    this._activeBodyId = body.id;
    this._activeGravity = body.gravity;
    this._focusedBodyId = body.id;
    this._focusBodyId = body.id;
    this._focusRenderer = renderer;
    this._focusElapsed = 0;
    this._focusLastWallMs = this._nowMs();
    this._focusSlewDone = false;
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
   * Places camera/exosuit at the body's surface or orbital deck with local gravity,
   * delegating to `PlanetController.enterCosmosDive(bodyId, this)` when available.
   */
  diveToBody(bodyId, planetOrRenderer = null) {
    const body = COSMOS_BODIES[bodyId] || COSMOS_BODIES.eden;
    const controller =
      typeof planetOrRenderer?.enterCosmosDive === 'function'
        ? planetOrRenderer
        : typeof planetOrRenderer?._planetController?.enterCosmosDive === 'function'
          ? planetOrRenderer._planetController
          : null;
    const renderer = planetOrRenderer?.renderer || planetOrRenderer || null;

    this._refreshBodyWorldPositions(false);
    this._ensureCameraRanges(renderer, body);

    this._activeBodyId = body.id;
    this._activeGravity = body.gravity;
    this._focusedBodyId = body.id;
    this._focusBodyId = body.id;
    this._focusActive = false;
    this._focusSlewDone = true;

    const worldPos = this._bodyWorldPos[body.id] || this._bodyWorldPos.eden;
    const landPos = new THREE.Vector3();
    const lookPos = new THREE.Vector3();

    if (body.id === 'eden') {
      const r = this.getBodySurfaceRadius('eden', UP);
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
      const rotY = this._bodyRotY[body.id] || 0;
      const cosR = Math.cos(-rotY);
      const sinR = Math.sin(-rotY);
      _tmpV2.set(_tmpV1.x * cosR + _tmpV1.z * sinR, _tmpV1.y, -_tmpV1.x * sinR + _tmpV1.z * cosR);
      const surfR = this.getBodySurfaceRadius(body.id, _tmpV2);
      landPos.copy(worldPos).addScaledVector(_tmpV1, surfR + 2.2);
      lookPos.copy(this._bodyWorldPos.eden);
    }

    let delegatedRes = null;
    if (controller) {
      try {
        delegatedRes = controller.enterCosmosDive(body.id, this);
      } catch {
        delegatedRes = null;
      }
    } else {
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
    }

    return {
      ok: true,
      bodyId: body.id,
      name: body.name,
      gravity: body.gravity,
      position: Array.isArray(delegatedRes?.position)
        ? delegatedRes.position
        : [landPos.x, landPos.y, landPos.z],
    };
  }

  getActiveBody() {
    this._refreshBodyWorldPositions(false);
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

    this._snapshotBodyTransforms();
    this._updateOrbits(step, geoState);
    this._updateDebris(step);
    this._updateFocusSlew(step);
  }

  getState() {
    this._refreshBodyWorldPositions(false);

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
      focusedBodyId: this._focusedBodyId,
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
   * Losslessly restores every voxel structure, clears debris pool, resets counters,
   * and re-syncs deployment/megacity tiers to the current Era.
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
    this._syncDeploymentForEra(this._eraIndex);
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
      this._focusedBodyId = data.activeBodyId;
      this._focusBodyId = data.activeBodyId;
    }
    this.restoreAll();
    if (Number.isFinite(Number(data.eraDeployed))) {
      this._syncDeploymentForEra(Number(data.eraDeployed));
    }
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
   * Idempotently dispose all structures, planetary geometries, debris pool, lights, and materials.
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
    try {
      this._dysonLight?.dispose?.();
    } catch {
      // Ignore light disposal errors
    }
    this._dysonLight = null;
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
