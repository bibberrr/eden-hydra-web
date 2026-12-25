/**
 * EDEN // HYDRA — Unified Core Voxel Engine
 *
 * Clean-room WebGPU-safe voxel meshing, LOD downsampling, 1/8 sub-voxel octree
 * carving, mass-conserving collapse, and greedy-meshed entity asset library.
 *
 * Architecture inspired by:
 * - 202224052roldan/MotorVoxel (Apache-2.0): bitmask face culling & greedy 2D
 *   slice rectangle merging.
 * - aorucshiea/block-survival (MIT): baked 4-neighbor vertex Ambient Occlusion
 *   with anisotropy-free quad diagonal flipping.
 *
 * Output geometries strictly match `createSurfaceInstancedMaterial`:
 * - Non-indexed `THREE.BufferGeometry` from `three/webgpu` (zero GLSL / ShaderMaterial)
 * - Attributes: `position` (vec3), `normal` (vec3), `color` (vec3, AO-baked),
 *   `aCanopy` (float)
 * - Outward CCW winding across all 6 directions (±X, ±Y, ±Z)
 */

import * as THREE from 'three/webgpu';

const EPS = 1e-6;
const MAX_TREE_TRIANGLES = 900;
const MAX_ENTITY_TRIANGLES = 1400;
const DEFAULT_AO_CURVE = Object.freeze([0.42, 0.66, 0.84, 1.0]);
const DEFAULT_FACE_SHADE = Object.freeze([
  0.90, // +X
  0.86, // -X
  1.00, // +Y
  0.66, // -Y
  0.94, // +Z
  0.80, // -Z
]);

/** All 33 unified voxel entity kinds in Planet Eden. */
export const VOXEL_ENTITY_KINDS = Object.freeze([
  // 4 Voxel Trees
  'rainforest',
  'oak',
  'pine',
  'savanna',
  // 6 Voxel Biome Props & Wildlife
  'canyon_cactus',
  'ice_spire',
  'coral_reef',
  'biolum_mushroom',
  'voxel_bird',
  'voxel_manta',
  // 4 Voxel Living Organism Pools
  'org_plant',
  'org_herbivore',
  'org_carnivore',
  'org_human',
  // 5 Voxel Tribe Buildings
  'bld_hut',
  'bld_farm',
  'bld_storage',
  'bld_workshop',
  'bld_barracks',
  // 2 Voxel Landmarks / Crystals
  'voxel_crystal',
  'voxel_obelisk',
  // 4 Evolution Phenotypes
  'evo_microbe',
  'evo_aquatic',
  'evo_apex',
  'evo_cyborg',
  // 5-Tier Megacity & Space Infrastructure
  'city_stone',
  'city_metro',
  'city_arcology',
  'city_spaceport',
  'city_tether',
  // 3 Cosmos & Fleet Assets
  'voxel_starship',
  'voxel_ring_seg',
  'voxel_dyson_node',
]);

/** @type {Map<string, THREE.BufferGeometry>} */
const _entityGeometryCache = new Map();

function _clamp(v, minV, maxV) {
  return v < minV ? minV : v > maxV ? maxV : v;
}

function _hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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

function _normalizeSeed(seed) {
  const n = Number(seed);
  if (!Number.isFinite(n)) return 1;
  return Math.trunc(n) >>> 0;
}

function _normalizeKind(kind) {
  if (typeof kind !== 'string') return 'oak';
  const k = kind.trim().toLowerCase();
  return VOXEL_ENTITY_KINDS.includes(k) ? k : 'oak';
}

function _decodeColor(entry) {
  if (entry === undefined || entry === null) {
    return { r: 0.72, g: 0.72, b: 0.72, canopy: 0, emissive: false };
  }
  let raw = entry;
  let canopy = 0;
  let emissive = false;
  if (typeof entry === 'object' && !Array.isArray(entry)) {
    raw = entry.color ?? 0xb8b8b8;
    canopy = _clamp(Number(entry.canopy) || 0, 0, 1);
    emissive = Boolean(entry.emissive);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const hex = Math.trunc(raw) >>> 0;
    return {
      r: ((hex >> 16) & 0xff) / 255,
      g: ((hex >> 8) & 0xff) / 255,
      b: (hex & 0xff) / 255,
      canopy,
      emissive,
    };
  }
  if (Array.isArray(raw) || ArrayBuffer.isView(raw)) {
    const r0 = Number(raw[0]);
    const g0 = Number(raw[1]);
    const b0 = Number(raw[2]);
    const scale = r0 > 1 || g0 > 1 || b0 > 1 ? 1 / 255 : 1;
    return {
      r: _clamp(Number.isFinite(r0) ? r0 * scale : 0.72, 0, 1),
      g: _clamp(Number.isFinite(g0) ? g0 * scale : 0.72, 0, 1),
      b: _clamp(Number.isFinite(b0) ? b0 * scale : 0.72, 0, 1),
      canopy,
      emissive,
    };
  }
  return { r: 0.72, g: 0.72, b: 0.72, canopy, emissive };
}

function _lookupPalette(palette, matId, cache) {
  let cached = cache.get(matId);
  if (cached) return cached;
  let raw = null;
  if (palette instanceof Map) {
    raw = palette.get(matId);
  } else if (Array.isArray(palette)) {
    raw = palette[matId];
  } else if (palette && typeof palette === 'object') {
    raw = palette[matId];
  }
  cached = _decodeColor(raw);
  cache.set(matId, cached);
  return cached;
}

/**
 * Compute baked 4-neighbor Voxel Ambient Occlusion level (`0..3`).
 * When both edge neighbors are solid, corner is occluded (`ao = 0`).
 * @param {number} side1 0 or 1
 * @param {number} side2 0 or 1
 * @param {number} corner 0 or 1
 * @returns {number}
 */
export function computeVertexAO(side1, side2, corner) {
  return side1 && side2 ? 0 : 3 - (side1 + side2 + corner);
}

/**
 * Bitmask face visibility culling + greedy 2D slice rectangle merging across all
 * 6 cardinal directions (`±X, ±Y, ±Z`), with baked 4-neighbor Voxel AO and
 * anisotropy-free quad diagonal flipping.
 *
 * Grid layout: Y-up linear indexing `idx = x + z * sx + y * sx * sz`.
 *
 * @param {Uint8Array|Uint16Array} grid 0 = air, >0 = material ID
 * @param {number} sx X dimension
 * @param {number} sy Y dimension
 * @param {number} sz Z dimension
 * @param {Array<object|number|number[]>|Map<number,object|number|number[]>|Record<number,object|number|number[]>} palette
 * @param {object} [opts]
 * @param {number} [opts.voxelSize=1]
 * @param {number[]} [opts.origin=[0,0,0]]
 * @param {number[]} [opts.aoLevels=[0.42,0.66,0.84,1.0]]
 * @param {boolean} [opts.faceShade=true]
 * @returns {{ geometry: THREE.BufferGeometry, voxelCount: number, quadCount: number, naiveQuadCount: number, reductionRatio: number }}
 */
export function greedyMeshBinary(grid, sx, sy, sz, palette, opts = {}) {
  if (!grid || sx <= 0 || sy <= 0 || sz <= 0) {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('aCanopy', new THREE.BufferAttribute(new Float32Array(0), 1));
    return { geometry: empty, voxelCount: 0, quadCount: 0, naiveQuadCount: 0, reductionRatio: 0 };
  }

  const voxelSize = Number.isFinite(opts.voxelSize) && opts.voxelSize > 0 ? opts.voxelSize : 1;
  const originX = Array.isArray(opts.origin) ? Number(opts.origin[0]) || 0 : 0;
  const originY = Array.isArray(opts.origin) ? Number(opts.origin[1]) || 0 : 0;
  const originZ = Array.isArray(opts.origin) ? Number(opts.origin[2]) || 0 : 0;
  const aoLevels = Array.isArray(opts.aoLevels) && opts.aoLevels.length === 4 ? opts.aoLevels : DEFAULT_AO_CURVE;
  const useFaceShade = opts.faceShade !== false;
  const dims = [sx | 0, sy | 0, sz | 0];
  const strideXZ = dims[0] * dims[2];

  const isSolid = (x, y, z) => {
    if (x < 0 || x >= dims[0] || y < 0 || y >= dims[1] || z < 0 || z >= dims[2]) return 0;
    return grid[x + z * dims[0] + y * strideXZ] > 0 ? 1 : 0;
  };

  const getMat = (x, y, z) => {
    if (x < 0 || x >= dims[0] || y < 0 || y >= dims[1] || z < 0 || z >= dims[2]) return 0;
    return grid[x + z * dims[0] + y * strideXZ];
  };

  let voxelCount = 0;
  const totalCells = dims[0] * dims[1] * dims[2];
  for (let i = 0; i < totalCells; i++) {
    if (grid[i] > 0) voxelCount++;
  }

  if (voxelCount === 0) {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('aCanopy', new THREE.BufferAttribute(new Float32Array(0), 1));
    return { geometry: empty, voxelCount: 0, quadCount: 0, naiveQuadCount: 0, reductionRatio: 0 };
  }

  const paletteCache = new Map();
  const positions = [];
  const normals = [];
  const colors = [];
  const canopies = [];
  let quadCount = 0;
  let naiveQuadCount = 0;

  const maxSliceSize = Math.max(dims[0] * dims[1], dims[1] * dims[2], dims[2] * dims[0]);
  // Store materialId (up to 16-bit) + 8-bit AO signature in Float64-free Int32Array:
  // bits 0..15 = matId, bits 16..23 = aoKey (4 corners x 2 bits).
  const sliceMask = new Int32Array(maxSliceSize);
  const coord = [0, 0, 0];
  const nCoord = [0, 0, 0];

  const sampleSolidDuv = (dAxis, dVal, uAxis, uVal, vAxis, vVal) => {
    nCoord[dAxis] = dVal;
    nCoord[uAxis] = uVal;
    nCoord[vAxis] = vVal;
    return isSolid(nCoord[0], nCoord[1], nCoord[2]);
  };

  const pushVert = (vx, vy, vz, nx, ny, nz, r, g, b, canopy) => {
    positions.push(originX + vx * voxelSize, originY + vy * voxelSize, originZ + vz * voxelSize);
    normals.push(nx, ny, nz);
    colors.push(r, g, b);
    canopies.push(canopy);
  };

  // Sweep all 3 axes using right-handed cyclic triples (d, u, v): e_u × e_v = +e_d.
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const dSize = dims[d];
    const uSize = dims[u];
    const vSize = dims[v];
    const wordsPerCol = (dSize + 31) >>> 5;

    // Build binary column bitmasks along sweep axis `d` for fast face visibility culling.
    const colMasks = new Uint32Array(uSize * vSize * wordsPerCol);
    for (let vi = 0; vi < vSize; vi++) {
      for (let ui = 0; ui < uSize; ui++) {
        const base = (ui + vi * uSize) * wordsPerCol;
        coord[u] = ui;
        coord[v] = vi;
        for (let di = 0; di < dSize; di++) {
          coord[d] = di;
          if (grid[coord[0] + coord[2] * dims[0] + coord[1] * strideXZ] > 0) {
            colMasks[base + (di >>> 5)] |= 1 << (di & 31);
          }
        }
      }
    }

    for (let dirSign = 0; dirSign < 2; dirSign++) {
      const dir = dirSign === 0 ? 1 : -1;
      const nx = d === 0 ? dir : 0;
      const ny = d === 1 ? dir : 0;
      const nz = d === 2 ? dir : 0;
      const faceShade = useFaceShade ? DEFAULT_FACE_SHADE[d * 2 + dirSign] : 1.0;

      // Compute visible bitmask per column for this face direction.
      const visMasks = new Uint32Array(uSize * vSize * wordsPerCol);
      for (let colIdx = 0; colIdx < uSize * vSize; colIdx++) {
        const base = colIdx * wordsPerCol;
        for (let w = 0; w < wordsPerCol; w++) {
          const cur = colMasks[base + w];
          if (cur === 0) continue;
          let neighbor;
          if (dir === 1) {
            const nextWord = w + 1 < wordsPerCol ? colMasks[base + w + 1] : 0;
            neighbor = (cur >>> 1) | ((nextWord & 1) << 31);
          } else {
            const prevWord = w > 0 ? colMasks[base + w - 1] : 0;
            neighbor = (cur << 1) | (prevWord >>> 31);
          }
          visMasks[base + w] = cur & ~neighbor;
        }
      }

      for (let slice = 0; slice < dSize; slice++) {
        const wordIdx = slice >>> 5;
        const bitMask = 1 << (slice & 31);
        const neighborSlice = slice + dir;
        const planeCoord = dir === 1 ? slice + 1 : slice;

        // Populate 2D slice mask encoding (aoKey << 16) | matId for visible faces.
        let anyVisible = false;
        for (let vi = 0; vi < vSize; vi++) {
          const rowOff = vi * uSize;
          for (let ui = 0; ui < uSize; ui++) {
            const colBase = (ui + rowOff) * wordsPerCol;
            if ((visMasks[colBase + wordIdx] & bitMask) === 0) {
              sliceMask[ui + rowOff] = 0;
              continue;
            }
            coord[d] = slice;
            coord[u] = ui;
            coord[v] = vi;
            const matId = getMat(coord[0], coord[1], coord[2]) & 0xffff;
            if (matId === 0) {
              sliceMask[ui + rowOff] = 0;
              continue;
            }

            // Sample 8-neighborhood in the adjacent air slice for 4-corner AO.
            const sUn = sampleSolidDuv(d, neighborSlice, u, ui - 1, v, vi);
            const sUp = sampleSolidDuv(d, neighborSlice, u, ui + 1, v, vi);
            const sVn = sampleSolidDuv(d, neighborSlice, u, ui, v, vi - 1);
            const sVp = sampleSolidDuv(d, neighborSlice, u, ui, v, vi + 1);
            const c00 = sampleSolidDuv(d, neighborSlice, u, ui - 1, v, vi - 1);
            const c10 = sampleSolidDuv(d, neighborSlice, u, ui + 1, v, vi - 1);
            const c11 = sampleSolidDuv(d, neighborSlice, u, ui + 1, v, vi + 1);
            const c01 = sampleSolidDuv(d, neighborSlice, u, ui - 1, v, vi + 1);

            const ao0 = computeVertexAO(sUn, sVn, c00);
            const ao1 = computeVertexAO(sUp, sVn, c10);
            const ao2 = computeVertexAO(sUp, sVp, c11);
            const ao3 = computeVertexAO(sUn, sVp, c01);
            const aoKey = ao0 | (ao1 << 2) | (ao2 << 4) | (ao3 << 6);

            sliceMask[ui + rowOff] = matId | (aoKey << 16);
            naiveQuadCount++;
            anyVisible = true;
          }
        }

        if (!anyVisible) continue;

        // Greedy 2D rectangle merging on sliceMask.
        for (let vi = 0; vi < vSize; vi++) {
          for (let ui = 0; ui < uSize; ) {
            const key = sliceMask[ui + vi * uSize];
            if (key === 0) {
              ui++;
              continue;
            }

            // Expand width along +u.
            let w = 1;
            while (ui + w < uSize && sliceMask[ui + w + vi * uSize] === key) {
              w++;
            }

            // Expand height along +v.
            let h = 1;
            let done = false;
            while (vi + h < vSize) {
              const rowOff = (vi + h) * uSize;
              for (let k = 0; k < w; k++) {
                if (sliceMask[ui + k + rowOff] !== key) {
                  done = true;
                  break;
                }
              }
              if (done) break;
              h++;
            }

            // Clear merged rectangle.
            for (let dv = 0; dv < h; dv++) {
              const rowOff = (vi + dv) * uSize;
              for (let du = 0; du < w; du++) {
                sliceMask[ui + du + rowOff] = 0;
              }
            }

            const matId = key & 0xffff;
            const aoKey = (key >>> 16) & 0xff;
            const ao0 = aoKey & 3;
            const ao1 = (aoKey >>> 2) & 3;
            const ao2 = (aoKey >>> 4) & 3;
            const ao3 = (aoKey >>> 6) & 3;

            const mat = _lookupPalette(palette, matId, paletteCache);
            const shade = mat.emissive ? 1.0 : faceShade;
            const f0 = mat.emissive ? 1.0 : aoLevels[ao0] * shade;
            const f1 = mat.emissive ? 1.0 : aoLevels[ao1] * shade;
            const f2 = mat.emissive ? 1.0 : aoLevels[ao2] * shade;
            const f3 = mat.emissive ? 1.0 : aoLevels[ao3] * shade;

            const p0 = [0, 0, 0];
            const p1 = [0, 0, 0];
            const p2 = [0, 0, 0];
            const p3 = [0, 0, 0];

            p0[d] = planeCoord; p0[u] = ui;     p0[v] = vi;
            p1[d] = planeCoord; p1[u] = ui + w; p1[v] = vi;
            p2[d] = planeCoord; p2[u] = ui + w; p2[v] = vi + h;
            p3[d] = planeCoord; p3[u] = ui;     p3[v] = vi + h;

            const verts = [p0, p1, p2, p3];
            const cols = [
              [_clamp(mat.r * f0, 0, 1), _clamp(mat.g * f0, 0, 1), _clamp(mat.b * f0, 0, 1)],
              [_clamp(mat.r * f1, 0, 1), _clamp(mat.g * f1, 0, 1), _clamp(mat.b * f1, 0, 1)],
              [_clamp(mat.r * f2, 0, 1), _clamp(mat.g * f2, 0, 1), _clamp(mat.b * f2, 0, 1)],
              [_clamp(mat.r * f3, 0, 1), _clamp(mat.g * f3, 0, 1), _clamp(mat.b * f3, 0, 1)],
            ];

            // Diagonal flip prevents AO interpolation anisotropy on shaded corners.
            const flipDiag = ao0 + ao2 < ao1 + ao3;
            let triIndices;
            if (dir === 1) {
              triIndices = flipDiag ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3];
            } else {
              triIndices = flipDiag ? [1, 3, 2, 1, 0, 3] : [0, 2, 1, 0, 3, 2];
            }

            for (let t = 0; t < 6; t++) {
              const viIdx = triIndices[t];
              const pt = verts[viIdx];
              const cl = cols[viIdx];
              pushVert(pt[0], pt[1], pt[2], nx, ny, nz, cl[0], cl[1], cl[2], mat.canopy);
            }

            quadCount++;
            ui += w;
          }
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute('aCanopy', new THREE.BufferAttribute(new Float32Array(canopies), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const reductionRatio = naiveQuadCount > 0 ? 1 - quadCount / naiveQuadCount : 0;
  return { geometry, voxelCount, quadCount, naiveQuadCount, reductionRatio };
}

/**
 * Majority non-air material downsampling for `×2` / `×4` distant LOD rings.
 *
 * @param {Uint8Array|Uint16Array} grid
 * @param {number} sx
 * @param {number} sy
 * @param {number} sz
 * @param {number} [factor=2]
 * @returns {{ grid: Uint8Array|Uint16Array, sx: number, sy: number, sz: number, voxelCount: number }}
 */
export function downsampleVoxelGrid(grid, sx, sy, sz, factor = 2) {
  const f = Math.max(1, Math.trunc(Number(factor) || 2));
  const ix = Math.max(0, sx | 0);
  const iy = Math.max(0, sy | 0);
  const iz = Math.max(0, sz | 0);
  const isU16 = grid instanceof Uint16Array;
  const ArrayCtor = isU16 ? Uint16Array : Uint8Array;

  if (ix === 0 || iy === 0 || iz === 0 || !grid) {
    return { grid: new ArrayCtor(0), sx: 0, sy: 0, sz: 0, voxelCount: 0 };
  }

  if (f === 1) {
    const copy = new ArrayCtor(grid);
    let vc = 0;
    for (let i = 0; i < copy.length; i++) if (copy[i] > 0) vc++;
    return { grid: copy, sx: ix, sy: iy, sz: iz, voxelCount: vc };
  }

  const nsx = Math.ceil(ix / f);
  const nsy = Math.ceil(iy / f);
  const nsz = Math.ceil(iz / f);
  const out = new ArrayCtor(nsx * nsy * nsz);
  const srcStrideXZ = ix * iz;
  const dstStrideXZ = nsx * nsz;
  const counts = new Map();
  let voxelCount = 0;

  for (let ny = 0; ny < nsy; ny++) {
    const y0 = ny * f;
    const y1 = Math.min(iy, y0 + f);
    for (let nz = 0; nz < nsz; nz++) {
      const z0 = nz * f;
      const z1 = Math.min(iz, z0 + f);
      for (let nx = 0; nx < nsx; nx++) {
        const x0 = nx * f;
        const x1 = Math.min(ix, x0 + f);
        counts.clear();
        let bestMat = 0;
        let bestCount = 0;
        for (let y = y0; y < y1; y++) {
          const yOff = y * srcStrideXZ;
          for (let z = z0; z < z1; z++) {
            const zOff = yOff + z * ix;
            for (let x = x0; x < x1; x++) {
              const m = grid[zOff + x];
              if (m === 0) continue;
              const c = (counts.get(m) || 0) + 1;
              counts.set(m, c);
              if (c > bestCount || (c === bestCount && m < bestMat)) {
                bestCount = c;
                bestMat = m;
              }
            }
          }
        }
        if (bestMat > 0) {
          out[nx + nz * nsx + ny * dstStrideXZ] = bestMat;
          voxelCount++;
        }
      }
    }
  }

  return { grid: out, sx: nsx, sy: nsy, sz: nsz, voxelCount };
}

/** Popcount for a uint8 mask (`0..255`). */
function _popcount8(m) {
  let x = m & 0xff;
  x = x - ((x >>> 1) & 0x55);
  x = (x & 0x33) + ((x >>> 2) & 0x33);
  return (x + (x >>> 4)) & 0x0f;
}

/**
 * Sparse `1/8`-block (`2×2×2` = `uint8` bitmask) micro-voxel octree carving per cell.
 * Unmodified cells implicitly hold mask `0xFF` (all 8 subvoxels intact).
 */
export class SubVoxelOctree {
  constructor() {
    /** @type {Map<string, number>} */
    this._cells = new Map();
  }

  static _cellKey(gx, gy, gz) {
    return `${gx | 0},${gy | 0},${gz | 0}`;
  }

  static _subBit(sx2, sy2, sz2) {
    const bx = sx2 & 1;
    const by = sy2 & 1;
    const bz = sz2 & 1;
    return 1 << (bx | (by << 1) | (bz << 2));
  }

  /**
   * Carve (remove) a single 1/8 micro-voxel inside cell `(gx, gy, gz)`.
   * @returns {number} Updated uint8 mask
   */
  carveSubvoxel(gx, gy, gz, sx2, sy2, sz2) {
    const key = SubVoxelOctree._cellKey(gx, gy, gz);
    const bit = SubVoxelOctree._subBit(sx2, sy2, sz2);
    const cur = this._cells.has(key) ? this._cells.get(key) : 0xff;
    const next = cur & ~bit;
    if (next === 0xff) {
      this._cells.delete(key);
    } else {
      this._cells.set(key, next);
    }
    return next;
  }

  /**
   * Restore (fill) a single 1/8 micro-voxel inside cell `(gx, gy, gz)`.
   * When all 8 bits are restored, the cell entry is pruned to stay sparse.
   * @returns {number} Updated uint8 mask
   */
  restoreSubvoxel(gx, gy, gz, sx2, sy2, sz2) {
    const key = SubVoxelOctree._cellKey(gx, gy, gz);
    const bit = SubVoxelOctree._subBit(sx2, sy2, sz2);
    const cur = this._cells.has(key) ? this._cells.get(key) : 0xff;
    const next = cur | bit;
    if (next === 0xff) {
      this._cells.delete(key);
    } else {
      this._cells.set(key, next);
    }
    return next;
  }

  /**
   * Get the `uint8` (`0..255`) occupancy mask for cell `(gx, gy, gz)`.
   * Returns `0xFF` for untouched cells.
   * @returns {number}
   */
  getSubvoxelMask(gx, gy, gz) {
    const key = SubVoxelOctree._cellKey(gx, gy, gz);
    return this._cells.has(key) ? this._cells.get(key) : 0xff;
  }

  /**
   * Total count of intact (solid) micro-voxels across all tracked modified cells.
   * @returns {number}
   */
  countSubvoxels() {
    let total = 0;
    for (const mask of this._cells.values()) {
      total += _popcount8(mask);
    }
    return total;
  }

  /** Clear all carved cell overrides back to untouched (`0xFF`). */
  clear() {
    this._cells.clear();
  }
}

/**
 * Settles unsupported non-air voxels downward (toward `y = 0`) into air below
 * with exact mass conservation (`beforeCount === afterCount`).
 *
 * @param {Uint8Array|Uint16Array} grid Mutated in place
 * @param {number} sx
 * @param {number} sy
 * @param {number} sz
 * @returns {{ moved: number, beforeCount: number, afterCount: number }}
 */
export function massConservingCollapse(grid, sx, sy, sz) {
  const ix = Math.max(0, sx | 0);
  const iy = Math.max(0, sy | 0);
  const iz = Math.max(0, sz | 0);
  if (!grid || ix === 0 || iy === 0 || iz === 0) {
    return { moved: 0, beforeCount: 0, afterCount: 0 };
  }

  const strideXZ = ix * iz;
  let beforeCount = 0;
  let afterCount = 0;
  let moved = 0;

  for (let z = 0; z < iz; z++) {
    const zOff = z * ix;
    for (let x = 0; x < ix; x++) {
      const colBase = zOff + x;
      let writeY = 0;
      for (let y = 0; y < iy; y++) {
        const readIdx = colBase + y * strideXZ;
        const mat = grid[readIdx];
        if (mat === 0) continue;
        beforeCount++;
        if (y !== writeY) {
          const writeIdx = colBase + writeY * strideXZ;
          grid[writeIdx] = mat;
          grid[readIdx] = 0;
          moved++;
        }
        writeY++;
        afterCount++;
      }
    }
  }

  return { moved, beforeCount, afterCount };
}

/* ========================================================================== */
/* Voxel Grid Sculpting Helpers                                               */
/* ========================================================================== */

function _createSculptor(sx, sy, sz) {
  const grid = new Uint8Array(sx * sy * sz);
  const strideXZ = sx * sz;
  const palette = [null]; // index 0 = air

  function addMat(color, canopy = 0, emissive = false) {
    const id = palette.length;
    palette.push({ color, canopy, emissive });
    return id;
  }

  function set(x, y, z, mat) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (ix < 0 || ix >= sx || iy < 0 || iy >= sy || iz < 0 || iz >= sz) return;
    grid[ix + iz * sx + iy * strideXZ] = mat;
  }

  function setIfEmpty(x, y, z, mat) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (ix < 0 || ix >= sx || iy < 0 || iy >= sy || iz < 0 || iz >= sz) return;
    const idx = ix + iz * sx + iy * strideXZ;
    if (grid[idx] === 0) grid[idx] = mat;
  }

  function box(x0, y0, z0, x1, y1, z1, mat) {
    const minX = Math.max(0, Math.round(Math.min(x0, x1)));
    const maxX = Math.min(sx - 1, Math.round(Math.max(x0, x1)));
    const minY = Math.max(0, Math.round(Math.min(y0, y1)));
    const maxY = Math.min(sy - 1, Math.round(Math.max(y0, y1)));
    const minZ = Math.max(0, Math.round(Math.min(z0, z1)));
    const maxZ = Math.min(sz - 1, Math.round(Math.max(z0, z1)));
    for (let y = minY; y <= maxY; y++) {
      const yOff = y * strideXZ;
      for (let z = minZ; z <= maxZ; z++) {
        const zOff = yOff + z * sx;
        for (let x = minX; x <= maxX; x++) {
          grid[zOff + x] = mat;
        }
      }
    }
  }

  function ellipsoid(cx, cy, cz, rx, ry, rz, matFn, jitter = 0, rng = null) {
    const minX = Math.max(0, Math.floor(cx - rx - 1));
    const maxX = Math.min(sx - 1, Math.ceil(cx + rx + 1));
    const minY = Math.max(0, Math.floor(cy - ry - 1));
    const maxY = Math.min(sy - 1, Math.ceil(cy + ry + 1));
    const minZ = Math.max(0, Math.floor(cz - rz - 1));
    const maxZ = Math.min(sz - 1, Math.ceil(cz + rz + 1));
    const irx = 1 / Math.max(0.25, rx);
    const iry = 1 / Math.max(0.25, ry);
    const irz = 1 / Math.max(0.25, rz);
    for (let y = minY; y <= maxY; y++) {
      const dy = (y - cy) * iry;
      const yOff = y * strideXZ;
      for (let z = minZ; z <= maxZ; z++) {
        const dz = (z - cz) * irz;
        const zOff = yOff + z * sx;
        for (let x = minX; x <= maxX; x++) {
          const dx = (x - cx) * irx;
          const j = jitter > 0 && rng ? (rng() - 0.5) * jitter : 0;
          if (dx * dx + dy * dy + dz * dz <= 1 + j) {
            const mat = typeof matFn === 'function' ? matFn(x, y, z, dy) : matFn;
            if (mat > 0) grid[zOff + x] = mat;
          }
        }
      }
    }
  }

  function line(x0, y0, z0, x1, y1, z1, r0, r1, mat) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      const pz = z0 + dz * t;
      const r = r0 + (r1 - r0) * t;
      const ir = Math.ceil(r);
      for (let oy = -ir; oy <= ir; oy++) {
        for (let oz = -ir; oz <= ir; oz++) {
          for (let ox = -ir; ox <= ir; ox++) {
            if (ox * ox + oy * oy + oz * oz <= r * r + 0.12) {
              set(px + ox, py + oy, pz + oz, mat);
            }
          }
        }
      }
    }
  }

  function cylinder(cx, cz, y0, y1, r0, r1, mat) {
    const iy0 = Math.max(0, Math.floor(Math.min(y0, y1)));
    const iy1 = Math.min(sy - 1, Math.ceil(Math.max(y0, y1)));
    const span = Math.max(1, iy1 - iy0);
    for (let y = iy0; y <= iy1; y++) {
      const t = (y - iy0) / span;
      const r = r0 + (r1 - r0) * t;
      const ir = Math.ceil(r);
      for (let oz = -ir; oz <= ir; oz++) {
        for (let ox = -ir; ox <= ir; ox++) {
          if (ox * ox + oz * oz <= r * r + 0.18) {
            set(cx + ox, y, cz + oz, mat);
          }
        }
      }
    }
  }

  return { grid, sx, sy, sz, palette, addMat, set, setIfEmpty, box, ellipsoid, line, cylinder };
}

/**
 * Extrude the ground-level (`y = 0`) occupied footprint downward by `skirtLayers`
 * solid dark-stone/basalt foundation voxels so wide structures never overhang
 * Planet Eden's curved sphere (`R=50`), Luna (`R=14`), or sloped voxel terraces.
 * Shifts the superstructure upward by `+skirtLayers` and tags `skirtVoxels` so
 * both `_finalizeVoxelAsset` and `VoxelDestructibleStructure.fromPreset` place
 * the ground-level floor/plaza cleanly at `y = 0` with the plinth extending below.
 */
function _withFoundationSkirt(base, skirtLayers, skirtHex = 0x3b3936) {
  const layers = Math.max(0, skirtLayers | 0);
  if (!base || layers === 0) return base;

  const { sx, sy, sz, grid: srcGrid, palette: srcPalette } = base;
  const out = _createSculptor(sx, sy + layers, sz);
  for (let i = 1; i < srcPalette.length; i++) {
    const entry = srcPalette[i];
    out.addMat(entry.color, entry.canopy, entry.emissive);
  }
  const skirtMat = out.addMat(skirtHex, 0, false);

  const strideXZ = sx * sz;
  for (let z = 0; z < sz; z++) {
    const zOff = z * sx;
    for (let x = 0; x < sx; x++) {
      if (srcGrid[zOff + x] > 0) {
        for (let y = 0; y < layers; y++) {
          out.grid[zOff + x + y * strideXZ] = skirtMat;
        }
      }
    }
  }

  for (let y = 0; y < sy; y++) {
    const srcOff = y * strideXZ;
    const dstOff = (y + layers) * strideXZ;
    for (let i = 0; i < strideXZ; i++) {
      const m = srcGrid[srcOff + i];
      if (m > 0) out.grid[dstOff + i] = m;
    }
  }

  out.skirtVoxels = layers;
  return out;
}

function _finalizeVoxelAsset(sculptor, opts = {}) {
  const {
    targetHeight = 1.25,
    rootAtZero = true,
    centerXZ = true,
    centerY = false,
    aoLevels = DEFAULT_AO_CURVE,
    faceShade = true,
    maxTris = MAX_ENTITY_TRIANGLES,
    name = 'VoxelEntity',
  } = opts;
  const skirtVoxels = Math.max(
    0,
    Number.isFinite(opts.skirtVoxels) ? opts.skirtVoxels : (Number(sculptor.skirtVoxels) || 0),
  );

  const { geometry } = greedyMeshBinary(
    sculptor.grid,
    sculptor.sx,
    sculptor.sy,
    sculptor.sz,
    sculptor.palette,
    { voxelSize: 1, origin: [0, 0, 0], aoLevels, faceShade },
  );

  const posAttr = geometry.getAttribute('position');
  if (posAttr && posAttr.count > 0) {
    const arr = posAttr.array;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < arr.length; i += 3) {
      const x = arr[i];
      const y = arr[i + 1];
      const z = arr[i + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const groundY = !centerY && rootAtZero ? minY + skirtVoxels : minY;
    const rawH = Math.max(EPS, maxY - groundY);
    const scale = targetHeight > 0 ? targetHeight / rawH : 1;
    const cx = centerXZ ? (minX + maxX) * 0.5 : 0;
    const cy = centerY ? (minY + maxY) * 0.5 : rootAtZero ? groundY : 0;
    const cz = centerXZ ? (minZ + maxZ) * 0.5 : 0;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = (arr[i] - cx) * scale;
      arr[i + 1] = (arr[i + 1] - cy) * scale;
      arr[i + 2] = (arr[i + 2] - cz) * scale;
    }
    posAttr.needsUpdate = true;
  }

  geometry.name = name;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  _validateEntityGeometry(geometry, name, maxTris);
  return geometry;
}

function _validateEntityGeometry(geom, label, maxTris) {
  const pos = geom.getAttribute('position');
  const norm = geom.getAttribute('normal');
  const col = geom.getAttribute('color');
  const canopy = geom.getAttribute('aCanopy');
  if (!pos || !norm || !col || !canopy) {
    throw new Error(`voxel-world-core: missing required attribute on ${label}`);
  }
  const triCount = pos.count / 3;
  if (triCount <= 0 || triCount > maxTris) {
    throw new Error(`voxel-world-core: ${label} triCount ${triCount} outside (0, ${maxTris}]`);
  }
  for (const attr of [pos, norm, col, canopy]) {
    const arr = attr.array;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) {
        throw new Error(`voxel-world-core: non-finite value in ${attr.name} on ${label}`);
      }
    }
  }
}

/* ========================================================================== */
/* 4 Voxel Trees (height ~1.25, rooted at y=0, aCanopy=1 on leaves, <=900t)   */
/* ========================================================================== */

function _buildRainforestTree(rng) {
  const s = _createSculptor(13, 15, 13);
  const barkDark = s.addMat(0x3b2718, 0);
  const barkMid = s.addMat(0x523922, 0);
  const leafDeep = s.addMat(0x165224, 1);
  const leafMid = s.addMat(0x267f34, 1);
  const leafSun = s.addMat(0x4ea83a, 1);

  const cx = 6;
  const cz = 6;
  // Buttressed jungle roots
  s.line(cx - 2, 0, cz, cx, 3, cz, 0.55, 0.4, barkDark);
  s.line(cx + 2, 0, cz, cx, 3, cz, 0.55, 0.4, barkDark);
  s.line(cx, 0, cz - 2, cx, 3, cz, 0.55, 0.4, barkDark);
  s.line(cx, 0, cz + 2, cx, 3, cz, 0.55, 0.4, barkDark);
  // Tall straight trunk
  s.box(cx, 0, cz, cx, 10, cz, barkMid);
  s.box(cx, 0, cz, cx, 4, cz, barkDark);
  // Crown branches
  const jx = rng() > 0.5 ? 1 : -1;
  s.line(cx, 8, cz, cx + 3, 10, cz + jx, 0.35, 0.2, barkMid);
  s.line(cx, 8, cz, cx - 3, 10, cz - jx, 0.35, 0.2, barkMid);
  s.line(cx, 9, cz, cx + jx, 11, cz + 3, 0.35, 0.2, barkMid);

  const leafPick = (_x, _y, _z, dy) => (dy > 0.35 ? leafSun : dy < -0.25 ? leafDeep : leafMid);
  s.ellipsoid(cx, 11.2, cz, 4.4, 2.0, 4.4, leafPick, 0.14, rng);
  s.ellipsoid(cx + 2.4, 10.2, cz + jx * 1.2, 2.6, 1.5, 2.5, leafPick, 0.12, rng);
  s.ellipsoid(cx - 2.3, 10.4, cz - jx * 1.1, 2.5, 1.5, 2.5, leafPick, 0.12, rng);
  s.ellipsoid(cx, 13.0, cz, 2.5, 1.2, 2.5, leafSun, 0.08, rng);

  return _finalizeVoxelAsset(s, { targetHeight: 1.25, maxTris: MAX_TREE_TRIANGLES, name: 'VoxelTree_rainforest' });
}

function _buildOakTree(rng) {
  const s = _createSculptor(11, 13, 11);
  const barkDark = s.addMat(0x482f1c, 0);
  const barkMid = s.addMat(0x604128, 0);
  const leafDeep = s.addMat(0x285a1d, 1);
  const leafMid = s.addMat(0x458829, 1);
  const leafSun = s.addMat(0x6cb036, 1);

  const cx = 5;
  const cz = 5;
  s.box(cx - 1, 0, cz, cx + 1, 0, cz, barkDark);
  s.box(cx, 0, cz - 1, cx, 0, cz + 1, barkDark);
  s.box(cx, 0, cz, cx, 6, cz, barkMid);
  s.line(cx, 4, cz, cx + 2, 7, cz + (rng() > 0.5 ? 1 : -1), 0.3, 0.2, barkDark);
  s.line(cx, 5, cz, cx - 2, 7, cz, 0.3, 0.2, barkDark);

  const leafPick = (_x, _y, _z, dy) => (dy > 0.3 ? leafSun : dy < -0.3 ? leafDeep : leafMid);
  s.ellipsoid(cx, 8.2, cz, 3.8, 2.6, 3.8, leafPick, 0.14, rng);
  s.ellipsoid(cx + 1.8, 7.6, cz + 0.6, 2.0, 1.8, 2.0, leafPick, 0.1, rng);
  s.ellipsoid(cx - 1.8, 7.8, cz - 0.6, 2.0, 1.7, 2.0, leafPick, 0.1, rng);
  s.ellipsoid(cx, 10.6, cz, 2.2, 1.3, 2.2, leafSun, 0.08, rng);

  return _finalizeVoxelAsset(s, { targetHeight: 1.25, maxTris: MAX_TREE_TRIANGLES, name: 'VoxelTree_oak' });
}

function _buildPineTree(rng) {
  const s = _createSculptor(11, 15, 11);
  const bark = s.addMat(0x462d1c, 0);
  const needleDark = s.addMat(0x164130, 1);
  const needleMid = s.addMat(0x215d44, 1);
  const needleSnow = s.addMat(0x3a8262, 1);

  const cx = 5;
  const cz = 5;
  const sway = rng() > 0.5 ? 0 : 0;
  s.box(cx, 0, cz, cx, 12, cz, bark);

  // Crisp stepped alpine tiers
  const tiers = [
    { y: 3, r: 4, m: needleDark },
    { y: 4, r: 3, m: needleMid },
    { y: 5, r: 3, m: needleDark },
    { y: 6, r: 2, m: needleMid },
    { y: 7, r: 3, m: needleDark },
    { y: 8, r: 2, m: needleMid },
    { y: 9, r: 2, m: needleDark },
    { y: 10, r: 1, m: needleMid },
    { y: 11, r: 1, m: needleSnow },
    { y: 12, r: 1, m: needleMid },
  ];
  for (const t of tiers) {
    const r = t.r;
    for (let z = -r; z <= r; z++) {
      for (let x = -r; x <= r; x++) {
        if (Math.abs(x) + Math.abs(z) <= r + (r >= 3 ? 1 : 0)) {
          s.set(cx + x + sway, t.y, cz + z, t.m);
        }
      }
    }
  }
  s.set(cx, 13, cz, needleSnow);
  s.set(cx, 14, cz, needleSnow);

  return _finalizeVoxelAsset(s, { targetHeight: 1.25, maxTris: MAX_TREE_TRIANGLES, name: 'VoxelTree_pine' });
}

function _buildSavannaTree(rng) {
  const s = _createSculptor(13, 12, 13);
  const barkDark = s.addMat(0x5a422b, 0);
  const barkLight = s.addMat(0x7a5c3c, 0);
  const leafShade = s.addMat(0x455824, 1);
  const leafMid = s.addMat(0x6b852f, 1);
  const leafSun = s.addMat(0x9ea83e, 1);

  const bend = rng() > 0.5 ? 1 : -1;
  s.line(6, 0, 6, 6 + bend, 5, 6, 0.55, 0.4, barkDark);
  s.line(6 + bend, 5, 6, 6 + bend * 2, 8, 6, 0.42, 0.3, barkLight);
  s.line(6 + bend, 6, 6, 3, 8, 6, 0.3, 0.2, barkLight);
  s.line(6 + bend, 6, 6, 10, 8, 6, 0.3, 0.2, barkLight);

  // Iconic wide flat umbrella canopy
  const pick = (_x, _y, _z, dy) => (dy > 0.2 ? leafSun : dy < -0.2 ? leafShade : leafMid);
  s.ellipsoid(6 + bend, 9.2, 6, 5.2, 1.15, 4.6, pick, 0.08, rng);
  s.ellipsoid(6 + bend, 10.1, 6, 3.2, 0.85, 2.8, leafSun, 0.08, rng);

  return _finalizeVoxelAsset(s, { targetHeight: 1.25, maxTris: MAX_TREE_TRIANGLES, name: 'VoxelTree_savanna' });
}

/* ========================================================================== */
/* 6 Voxel Biome Props & Wildlife                                             */
/* ========================================================================== */

function _buildCanyonCactus(rng) {
  const s = _createSculptor(9, 13, 9);
  const rockBase = s.addMat(0xa8643a, 0);
  const rockTop = s.addMat(0xc87f4b, 0);
  const cactus = s.addMat(0x3a7a3e, 0.25);
  const cactusLight = s.addMat(0x529b50, 0.35);
  const flower = s.addMat(0xf47a9e, 0.4, true);

  s.box(2, 0, 2, 6, 1, 6, rockBase);
  s.box(3, 2, 3, 6, 2, 5, rockTop);
  // Saguaro trunk
  s.box(4, 2, 4, 4, 10, 4, cactus);
  s.set(4, 11, 4, cactusLight);
  // Arms
  const dir = rng() > 0.5 ? 1 : -1;
  s.box(4 + dir * 2, 5, 4, 4 + dir * 2, 8, 4, cactus);
  s.set(4 + dir, 5, 4, cactus);
  s.box(4 - dir * 2, 6, 4, 4 - dir * 2, 9, 4, cactusLight);
  s.set(4 - dir, 6, 4, cactus);
  s.set(4, 11, 4, flower);

  return _finalizeVoxelAsset(s, { targetHeight: 1.05, name: 'VoxelProp_canyon_cactus' });
}

function _buildIceSpire(rng) {
  const s = _createSculptor(9, 14, 9);
  const baseIce = s.addMat(0x7fbcd6, 0);
  const midIce = s.addMat(0xb6e6fa, 0);
  const tipIce = s.addMat(0xe8f9ff, 0, true);

  s.box(2, 0, 2, 6, 1, 6, baseIce);
  s.line(4, 1, 4, 4, 12, 4, 1.35, 0.25, midIce);
  s.line(2, 1, 5, 1, 7, 6, 0.85, 0.2, baseIce);
  const ox = rng() > 0.5 ? 6 : 7;
  s.line(ox, 1, 3, ox, 6, 2, 0.75, 0.2, midIce);
  s.box(4, 11, 4, 4, 13, 4, tipIce);

  return _finalizeVoxelAsset(s, { targetHeight: 1.15, name: 'VoxelProp_ice_spire' });
}

function _buildCoralReef(rng) {
  const s = _createSculptor(11, 9, 11);
  const rock = s.addMat(0x7e6b72, 0);
  const coralPink = s.addMat(0xf46e98, 1);
  const coralTeal = s.addMat(0x33dfd2, 1);
  const coralGold = s.addMat(0xf7b94f, 1);
  const coralViolet = s.addMat(0xa56df2, 0.9);

  s.ellipsoid(5, 1, 5, 3.8, 1.4, 3.5, rock, 0.1, rng);
  s.line(3, 2, 4, 2, 6, 3, 0.65, 0.35, coralPink);
  s.line(3, 4, 4, 1, 5, 4, 0.4, 0.3, coralPink);
  s.line(7, 2, 6, 8, 7, 7, 0.65, 0.3, coralTeal);
  s.line(7, 4, 6, 9, 5, 5, 0.4, 0.3, coralTeal);
  s.line(5, 2, 7, 5, 6, 8, 0.6, 0.3, coralGold);
  s.line(6, 2, 3, 6, 5, 2, 0.6, 0.3, coralViolet);

  return _finalizeVoxelAsset(s, { targetHeight: 0.78, name: 'VoxelProp_coral_reef' });
}

function _buildBiolumMushroom(rng) {
  const s = _createSculptor(11, 12, 11);
  const stemBase = s.addMat(0x1f3f58, 0);
  const stemMid = s.addMat(0x2e6485, 0.15);
  const capCyan = s.addMat(0x33fbe0, 1, true);
  const capViolet = s.addMat(0x8868ff, 1, true);
  const capMint = s.addMat(0x52ffb8, 1, true);

  s.box(5, 0, 5, 5, 6, 5, stemMid);
  s.box(4, 0, 5, 6, 1, 5, stemBase);
  s.ellipsoid(5, 7.6, 5, 3.8, 1.6, 3.8, (_x, _y, _z, dy) => (dy > 0.3 ? capMint : capCyan), 0.08, rng);
  // Secondary small mushroom
  s.box(8, 0, 7, 8, 3, 7, stemMid);
  s.ellipsoid(8, 4.2, 7, 2.0, 1.0, 2.0, capViolet, 0.05, rng);
  s.box(2, 0, 3, 2, 2, 3, stemBase);
  s.ellipsoid(2, 3.0, 3, 1.4, 0.8, 1.4, capCyan, 0.05, rng);

  return _finalizeVoxelAsset(s, { targetHeight: 0.95, name: 'VoxelProp_biolum_mushroom' });
}

function _buildVoxelBird() {
  const s = _createSculptor(13, 5, 9);
  const body = s.addMat(0xf4f7fc, 0);
  const wing = s.addMat(0xc0d5eb, 1);
  const tip = s.addMat(0x6e8fae, 1);
  const beak = s.addMat(0xf5b841, 0);

  // Body & tail along +Z
  s.box(6, 2, 2, 6, 2, 6, body);
  s.set(6, 2, 7, beak);
  s.box(5, 2, 0, 7, 2, 1, tip);
  // Outstretched swept wings (aCanopy = 1 for flap animation)
  s.box(4, 2, 3, 5, 2, 5, wing);
  s.box(1, 3, 2, 3, 3, 4, wing);
  s.set(0, 3, 2, tip);
  s.box(7, 2, 3, 8, 2, 5, wing);
  s.box(9, 3, 2, 11, 3, 4, wing);
  s.set(12, 3, 2, tip);

  return _finalizeVoxelAsset(s, { targetHeight: 0.32, rootAtZero: false, centerY: true, name: 'VoxelWildlife_bird' });
}

function _buildVoxelManta() {
  const s = _createSculptor(15, 4, 13);
  const core = s.addMat(0x289fb8, 0);
  const belly = s.addMat(0x3ad1e2, 0.25);
  const wingMid = s.addMat(0x1f7ca4, 0.85);
  const wingTip = s.addMat(0x4cf0ea, 1, true);

  // Body disc
  s.box(6, 1, 4, 8, 1, 9, core);
  s.box(7, 2, 5, 7, 2, 8, belly);
  // Swept diamond pectoral fins (aCanopy = 1 on outer wings/tips)
  s.box(4, 1, 5, 5, 1, 8, wingMid);
  s.box(2, 1, 5, 3, 1, 7, wingMid);
  s.box(0, 2, 5, 1, 2, 6, wingTip);
  s.box(9, 1, 5, 10, 1, 8, wingMid);
  s.box(11, 1, 5, 12, 1, 7, wingMid);
  s.box(13, 2, 5, 14, 2, 6, wingTip);
  // Whip tail
  s.box(7, 1, 0, 7, 1, 3, wingTip);

  return _finalizeVoxelAsset(s, { targetHeight: 0.28, rootAtZero: false, centerY: true, name: 'VoxelWildlife_manta' });
}

/* ========================================================================== */
/* 4 Voxel Living Organism Pools (Planet Eden orgInstancedPools palette)      */
/* ========================================================================== */

function _buildOrgPlant() {
  // Colors from eden-app.js orgInstancedPools[0]: stem 0x6b4523, tiers 0x2ea043 / 0x45c462
  const s = _createSculptor(7, 11, 7);
  const stem = s.addMat(0x6b4523, 0);
  const leafDark = s.addMat(0x2ea043, 1);
  const leafLight = s.addMat(0x45c462, 1);

  s.box(3, 0, 3, 3, 3, 3, stem);
  s.box(1, 3, 1, 5, 4, 5, leafDark);
  s.box(2, 5, 2, 4, 6, 4, leafDark);
  s.box(2, 7, 2, 4, 8, 4, leafLight);
  s.box(3, 9, 3, 3, 10, 3, leafLight);

  return _finalizeVoxelAsset(s, { targetHeight: 1.5, name: 'VoxelOrg_plant' });
}

function _buildOrgHerbivore() {
  // Colors from eden-app.js orgInstancedPools[1]: body 0x779aff, head 0x5577ee, legs 0x6688dd
  const s = _createSculptor(7, 7, 11);
  const body = s.addMat(0x779aff, 0);
  const head = s.addMat(0x5577ee, 0);
  const leg = s.addMat(0x6688dd, 0);
  const eye = s.addMat(0x14223e, 0);

  // Legs
  s.box(1, 0, 2, 1, 2, 2, leg);
  s.box(5, 0, 2, 5, 2, 2, leg);
  s.box(1, 0, 6, 1, 2, 6, leg);
  s.box(5, 0, 6, 5, 2, 6, leg);
  // Plump voxel torso
  s.box(1, 2, 1, 5, 5, 7, body);
  // Head & ears
  s.box(2, 3, 8, 4, 5, 10, head);
  s.set(2, 6, 8, leg);
  s.set(4, 6, 8, leg);
  s.set(2, 4, 10, eye);
  s.set(4, 4, 10, eye);
  // Cute tail tuft
  s.set(3, 4, 0, head);

  return _finalizeVoxelAsset(s, { targetHeight: 1.15, name: 'VoxelOrg_herbivore' });
}

function _buildOrgCarnivore() {
  // Colors from eden-app.js orgInstancedPools[2]: body 0xff4444, head 0xdd2222, tail 0xff3333, legs 0xcc2222
  const s = _createSculptor(7, 7, 13);
  const body = s.addMat(0xff4444, 0);
  const head = s.addMat(0xdd2222, 0);
  const tail = s.addMat(0xff3333, 0);
  const leg = s.addMat(0xcc2222, 0);
  const eye = s.addMat(0xffe066, 0, true);

  // Legs
  s.box(1, 0, 3, 1, 2, 3, leg);
  s.box(5, 0, 3, 5, 2, 3, leg);
  s.box(1, 0, 8, 1, 2, 8, leg);
  s.box(5, 0, 8, 5, 2, 8, leg);
  // Muscular torso
  s.box(1, 2, 3, 5, 4, 8, body);
  s.box(2, 5, 4, 4, 5, 7, body);
  // Predator snout & fangs
  s.box(2, 3, 9, 4, 5, 12, head);
  s.set(2, 4, 11, eye);
  s.set(4, 4, 11, eye);
  // Swept tail
  s.box(3, 3, 0, 3, 3, 2, tail);
  s.set(3, 4, 0, tail);

  return _finalizeVoxelAsset(s, { targetHeight: 1.1, name: 'VoxelOrg_carnivore' });
}

function _buildOrgHuman() {
  // Colors from eden-app.js orgInstancedPools[3]: tunic 0xffcc44, head 0xffddaa, legs 0xddaa66
  const s = _createSculptor(7, 10, 5);
  const tunic = s.addMat(0xffcc44, 0);
  const skin = s.addMat(0xffddaa, 0);
  const leg = s.addMat(0xddaa66, 0);
  const hair = s.addMat(0x5a3a22, 0);

  // Legs
  s.box(2, 0, 2, 2, 3, 2, leg);
  s.box(4, 0, 2, 4, 3, 2, leg);
  // Torso & arms
  s.box(2, 3, 1, 4, 6, 3, tunic);
  s.box(1, 4, 2, 1, 6, 2, tunic);
  s.box(5, 4, 2, 5, 6, 2, tunic);
  // Head & hair cap
  s.box(2, 7, 1, 4, 9, 3, skin);
  s.box(2, 9, 1, 4, 9, 3, hair);

  return _finalizeVoxelAsset(s, { targetHeight: 1.5, name: 'VoxelOrg_human' });
}

/* ========================================================================== */
/* 5 Voxel Tribe Buildings (warm glowing door/windows, pitched roofs, y=0)    */
/* ========================================================================== */

function _sculptBldHut() {
  const s = _createSculptor(9, 10, 9);
  const stone = s.addMat(0x7c746c, 0);
  const wall = s.addMat(0xb6956e, 0);
  const beam = s.addMat(0x5e3e24, 0);
  const roof = s.addMat(0xc46032, 0);
  const roofTrim = s.addMat(0x8e3d1e, 0);
  const glow = s.addMat(0xffb84a, 0, true);
  const chimney = s.addMat(0x5c5856, 0);

  // Foundation & walls
  s.box(1, 0, 1, 7, 0, 7, stone);
  s.box(1, 1, 1, 7, 4, 7, wall);
  s.box(2, 1, 2, 6, 4, 6, 0);
  // Corner timber beams
  for (const x of [1, 7]) for (const z of [1, 7]) s.box(x, 1, z, x, 4, z, beam);
  // Warm glowing doorway & windows
  s.box(4, 1, 7, 4, 2, 7, glow);
  s.set(2, 3, 7, glow);
  s.set(6, 3, 7, glow);
  s.set(1, 3, 4, glow);
  s.set(7, 3, 4, glow);
  // Pitched voxel roof
  for (let i = 0; i <= 4; i++) {
    const m = i === 0 ? roofTrim : roof;
    s.box(i, 5 + i, 0, 8 - i, 5 + i, 8, m);
  }
  // Chimney
  s.box(6, 6, 2, 6, 9, 2, chimney);

  return _withFoundationSkirt(s, 3, 0x3e3b37);
}

function _buildBldHut() {
  return _finalizeVoxelAsset(_sculptBldHut(), { targetHeight: 1.55, name: 'VoxelBld_hut' });
}

function _buildBldFarm() {
  const s = _createSculptor(13, 8, 11);
  const soil = s.addMat(0x5c3e26, 0);
  const crop = s.addMat(0xd4b23c, 0.4);
  const cropGreen = s.addMat(0x4b9436, 0.4);
  const fence = s.addMat(0x88623b, 0);
  const wall = s.addMat(0xc49c6e, 0);
  const roof = s.addMat(0xb6522e, 0);
  const glow = s.addMat(0xffc65a, 0, true);

  // Fence perimeter
  s.box(0, 0, 0, 12, 0, 10, fence);
  s.box(1, 0, 1, 11, 0, 9, soil);
  // Irrigated crop rows
  for (let z = 2; z <= 8; z += 2) {
    s.box(1, 1, z, 6, 1, z, z === 4 ? cropGreen : crop);
  }
  // Small barn / granary shed on right side
  s.box(7, 0, 2, 11, 3, 8, wall);
  s.box(9, 1, 8, 9, 2, 8, glow);
  s.set(7, 2, 5, glow);
  // Pitched barn roof
  for (let i = 0; i <= 2; i++) {
    s.box(7 + i, 4 + i, 1, 11 - i, 4 + i, 9, roof);
  }

  return _finalizeVoxelAsset(_withFoundationSkirt(s, 3, 0x3e3b37), { targetHeight: 1.15, name: 'VoxelBld_farm' });
}

function _buildBldStorage() {
  const s = _createSculptor(11, 9, 11);
  const stone = s.addMat(0x6e6a64, 0);
  const wall = s.addMat(0x9a754c, 0);
  const band = s.addMat(0x523920, 0);
  const roof = s.addMat(0x745842, 0);
  const crate = s.addMat(0xd4a45a, 0);
  const glow = s.addMat(0xffae3a, 0, true);

  // Heavy stone plinth
  s.box(1, 0, 1, 9, 1, 9, stone);
  // Timber warehouse walls
  s.box(1, 2, 1, 9, 5, 9, wall);
  for (const x of [1, 9]) for (const z of [1, 9]) s.box(x, 2, z, x, 5, z, band);
  // Glowing loading bay door & lantern
  s.box(4, 1, 9, 6, 3, 9, glow);
  s.set(2, 4, 9, glow);
  s.set(8, 4, 9, glow);
  // Stacked supply crates beside entrance
  s.box(0, 0, 5, 0, 1, 6, crate);
  s.box(10, 0, 6, 10, 1, 7, crate);
  // Low pitched roof
  for (let i = 0; i <= 2; i++) {
    s.box(i, 6 + i, 0, 10 - i, 6 + i, 10, roof);
  }

  return _finalizeVoxelAsset(_withFoundationSkirt(s, 3, 0x3e3b37), { targetHeight: 1.4, name: 'VoxelBld_storage' });
}

function _buildBldWorkshop() {
  const s = _createSculptor(11, 11, 11);
  const stone = s.addMat(0x625f5c, 0);
  const wall = s.addMat(0x8c7056, 0);
  const roof = s.addMat(0x7a3d24, 0);
  const chimney = s.addMat(0x4a4846, 0);
  const forgeGlow = s.addMat(0xff842c, 0, true);
  const iron = s.addMat(0x3a4048, 0);

  s.box(1, 0, 1, 9, 1, 9, stone);
  s.box(1, 2, 1, 8, 4, 8, wall);
  // Glowing forge doorway & window
  s.box(3, 1, 8, 5, 3, 8, forgeGlow);
  s.set(7, 3, 8, forgeGlow);
  s.set(1, 3, 5, forgeGlow);
  // Outdoor anvil station
  s.box(9, 0, 6, 10, 1, 7, iron);
  // Pitched forge roof
  for (let i = 0; i <= 3; i++) {
    s.box(i, 5 + i, 0, 9 - i, 5 + i, 9, roof);
  }
  // Tall glowing smokestack
  s.box(7, 2, 2, 9, 9, 4, chimney);
  s.set(8, 10, 3, forgeGlow);

  return _finalizeVoxelAsset(_withFoundationSkirt(s, 3, 0x3e3b37), { targetHeight: 1.75, name: 'VoxelBld_workshop' });
}

function _buildBldBarracks() {
  const s = _createSculptor(13, 12, 11);
  const stone = s.addMat(0x707276, 0);
  const stoneLight = s.addMat(0x969aa0, 0);
  const roof = s.addMat(0x8e2c26, 0);
  const banner = s.addMat(0xd64034, 0.3);
  const glow = s.addMat(0xffc24c, 0, true);

  // Fortified base & keep
  s.box(1, 0, 1, 11, 1, 9, stone);
  s.box(2, 2, 2, 10, 5, 8, stoneLight);
  // Battlement towers
  s.box(1, 2, 1, 3, 8, 3, stone);
  s.box(9, 2, 1, 11, 8, 3, stone);
  s.box(1, 2, 7, 3, 7, 9, stone);
  s.box(9, 2, 7, 11, 7, 9, stone);
  // Crenellations & banner pole
  s.set(1, 9, 1, stoneLight); s.set(3, 9, 1, stoneLight);
  s.set(9, 9, 1, stoneLight); s.set(11, 9, 1, stoneLight);
  s.box(6, 8, 5, 6, 11, 5, stoneLight);
  s.box(7, 10, 5, 8, 11, 5, banner);
  // Glowing gate & slits
  s.box(5, 1, 8, 7, 3, 8, glow);
  s.set(2, 6, 9, glow);
  s.set(10, 6, 9, glow);
  // Pitched red keep roof
  for (let i = 0; i <= 2; i++) {
    s.box(2 + i, 6 + i, 2, 10 - i, 6 + i, 8, roof);
  }

  return _finalizeVoxelAsset(_withFoundationSkirt(s, 3, 0x3e3b37), { targetHeight: 1.9, name: 'VoxelBld_barracks' });
}

/* ========================================================================== */
/* 2 Voxel Landmarks / Crystals                                               */
/* ========================================================================== */

function _buildVoxelCrystal(rng) {
  const s = _createSculptor(9, 13, 9);
  const stone = s.addMat(0x3a404c, 0);
  const crysDeep = s.addMat(0x2890e0, 0);
  const crysBright = s.addMat(0x4cf0ff, 0, true);
  const crysViolet = s.addMat(0xaa64ff, 0, true);

  s.ellipsoid(4, 1, 4, 3.2, 1.2, 3.2, stone, 0.1, rng);
  s.line(4, 1, 4, 4, 11, 4, 1.2, 0.25, crysDeep);
  s.box(4, 4, 4, 4, 12, 4, crysBright);
  s.line(2, 1, 5, 1, 7, 6, 0.75, 0.2, crysViolet);
  s.line(6, 1, 3, 7, 8, 2, 0.85, 0.2, crysBright);
  s.set(4, 12, 4, crysBright);

  return _finalizeVoxelAsset(s, { targetHeight: 1.5, name: 'VoxelLandmark_crystal' });
}

function _buildVoxelObelisk() {
  const s = _createSculptor(9, 15, 9);
  const base = s.addMat(0x42444a, 0);
  const shaft = s.addMat(0x686a72, 0);
  const glyph = s.addMat(0x52ffe0, 0, true);
  const capstone = s.addMat(0xdca84a, 0);

  // Stepped pedestal
  s.box(1, 0, 1, 7, 1, 7, base);
  s.box(2, 2, 2, 6, 2, 6, shaft);
  // Tapered monolithic shaft
  s.box(3, 3, 3, 5, 11, 5, shaft);
  // Glowing vertical rune glyphs on all 4 sides
  for (let y = 4; y <= 10; y += 2) {
    s.set(4, y, 5, glyph);
    s.set(4, y, 3, glyph);
    s.set(5, y, 4, glyph);
    s.set(3, y, 4, glyph);
  }
  // Golden pyramidion apex
  s.box(3, 12, 3, 5, 12, 5, capstone);
  s.box(4, 13, 4, 4, 14, 4, capstone);

  return _finalizeVoxelAsset(s, { targetHeight: 1.85, name: 'VoxelLandmark_obelisk' });
}

/* ========================================================================== */
/* Color Helpers for Procedural DNA & Debris Hex Extraction                   */
/* ========================================================================== */

function _hslToHex(h, s, l) {
  const hue = ((h % 1) + 1) % 1;
  const sat = _clamp(s, 0, 1);
  const lig = _clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const hp = hue * 6;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) { r1 = c; g1 = x; }
  else if (hp < 2) { r1 = x; g1 = c; }
  else if (hp < 3) { g1 = c; b1 = x; }
  else if (hp < 4) { g1 = x; b1 = c; }
  else if (hp < 5) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  const m = lig - c * 0.5;
  const r = Math.round(_clamp(r1 + m, 0, 1) * 255);
  const g = Math.round(_clamp(g1 + m, 0, 1) * 255);
  const b = Math.round(_clamp(b1 + m, 0, 1) * 255);
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

function _blendHex(hexA, hexB, t) {
  const k = _clamp(t, 0, 1);
  const inv = 1 - k;
  const ar = (hexA >> 16) & 0xff;
  const ag = (hexA >> 8) & 0xff;
  const ab = hexA & 0xff;
  const br = (hexB >> 16) & 0xff;
  const bg = (hexB >> 8) & 0xff;
  const bb = hexB & 0xff;
  const r = Math.round(ar * inv + br * k);
  const g = Math.round(ag * inv + bg * k);
  const b = Math.round(ab * inv + bb * k);
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

function _decodedToHex(decoded) {
  const r = Math.round(_clamp(decoded.r, 0, 1) * 255) & 0xff;
  const g = Math.round(_clamp(decoded.g, 0, 1) * 255) & 0xff;
  const b = Math.round(_clamp(decoded.b, 0, 1) * 255) & 0xff;
  return (r << 16) | (g << 8) | b;
}

/* ========================================================================== */
/* 4 Voxel Evolution Phenotypes (Stage 0..3 canonical assets)                 */
/* ========================================================================== */

function _sculptEvoMicrobe(rng) {
  const s = _createSculptor(13, 11, 13);
  const membrane = s.addMat(0x28b8c8, 0.35);
  const cytoplasm = s.addMat(0x4be6d8, 0.55);
  const nucleus = s.addMat(0x9b6dff, 0, true);
  const organelle = s.addMat(0x4dff9e, 0.6, true);
  const cilia = s.addMat(0x76f0ff, 1.0);

  const cx = 6;
  const cy = 5;
  const cz = 6;
  s.ellipsoid(cx, cy, cz, 3.6, 2.8, 3.6, (_x, _y, _z, dy) => (dy > 0.25 ? cytoplasm : membrane), 0.14, rng);
  // Lobed pseudopods
  s.ellipsoid(cx + 3.0, cy, cz + 1.0, 1.5, 1.3, 1.4, membrane, 0.08, rng);
  s.ellipsoid(cx - 2.8, cy + 0.5, cz - 1.2, 1.5, 1.2, 1.4, cytoplasm, 0.08, rng);
  // Glowing nucleus peeking through dorsal pore
  s.ellipsoid(cx, cy + 1.0, cz, 1.4, 1.3, 1.4, nucleus, 0, rng);
  // Bioluminescent vacuoles
  s.set(cx + 2, cy + 2, cz, organelle);
  s.set(cx - 2, cy + 2, cz + 1, organelle);
  s.set(cx, cy - 2, cz + 3, organelle);
  s.set(cx + 1, cy + 1, cz - 3, organelle);
  // Undulating cilia & trailing flagellum
  s.line(cx, cy, cz - 3, cx + (rng() > 0.5 ? 1 : -1), cy + 1, 0, 0.4, 0.15, cilia);
  s.set(cx + 4, cy + 1, cz, cilia);
  s.set(cx - 4, cy - 1, cz, cilia);
  s.set(cx, cy + 4, cz, cilia);
  s.set(cx + 2, cy, cz + 4, cilia);
  s.set(cx - 2, cy, cz + 4, cilia);

  return s;
}

function _buildEvoMicrobe(rng) {
  return _finalizeVoxelAsset(_sculptEvoMicrobe(rng), {
    targetHeight: 0.95,
    rootAtZero: false,
    centerY: true,
    name: 'VoxelEvo_microbe',
  });
}

function _sculptEvoAquatic(rng) {
  const s = _createSculptor(11, 9, 17);
  const back = s.addMat(0x165e92, 0);
  const flank = s.addMat(0x2898c8, 0);
  const belly = s.addMat(0x88e6f4, 0);
  const fin = s.addMat(0x2bd6d0, 1.0);
  const glow = s.addMat(0x4effe4, 0.4, true);
  const eye = s.addMat(0xffd85c, 0, true);

  const cx = 5;
  const cy = 4;
  // Streamlined hydrodynamic torso along +Z
  s.ellipsoid(cx, cy, 9.2, 2.2, 2.3, 5.4, (_x, _y, _z, dy) => (dy > 0.25 ? back : dy < -0.3 ? belly : flank), 0.04, rng);
  // Snout ridge
  s.box(cx - 1, cy - 1, 13, cx + 1, cy, 15, flank);
  s.set(cx, cy, 16, back);
  // Golden eyes
  s.set(cx - 2, cy + 1, 12, eye);
  s.set(cx + 2, cy + 1, 12, eye);
  // Bioluminescent lateral spots
  for (let z = 6; z <= 11; z += 2) {
    s.set(cx - 2, cy, z, glow);
    s.set(cx + 2, cy, z, glow);
  }
  // Swept dorsal crest
  s.line(cx, cy + 2, 10, cx, cy + 4, 6, 0.45, 0.2, fin);
  s.box(cx, cy + 2, 7, cx, cy + 3, 9, fin);
  // Swept pectoral fins
  s.line(cx - 2, cy - 1, 10, 0, cy - 1, 6, 0.5, 0.2, fin);
  s.line(cx + 2, cy - 1, 10, 10, cy - 1, 6, 0.5, 0.2, fin);
  // Narrow caudal peduncle & forked tail fin
  s.box(cx, cy - 1, 3, cx, cy + 1, 5, back);
  s.line(cx, cy, 3, cx, cy + 3, 0, 0.4, 0.2, fin);
  s.line(cx, cy, 3, cx, cy - 3, 0, 0.4, 0.2, fin);
  s.set(cx, cy, 1, glow);

  return s;
}

function _buildEvoAquatic(rng) {
  return _finalizeVoxelAsset(_sculptEvoAquatic(rng), {
    targetHeight: 0.78,
    rootAtZero: false,
    centerY: true,
    name: 'VoxelEvo_aquatic',
  });
}

function _sculptEvoApex(rng) {
  const s = _createSculptor(11, 12, 17);
  const hide = s.addMat(0x5c2d28, 0);
  const muscle = s.addMat(0x9a3d2e, 0);
  const armor = s.addMat(0x2c2832, 0);
  const spine = s.addMat(0xd99e52, 0);
  const eye = s.addMat(0xffd038, 0, true);
  const glow = s.addMat(0xff5a3c, 0, true);

  const cx = 5;
  // Clawed hind legs (resting at y=0)
  for (const side of [-1, 1]) {
    const lx = cx + side * 3;
    s.box(lx, 0, 5, lx, 1, 7, armor);
    s.box(lx, 2, 5, lx, 4, 6, muscle);
    s.set(lx, 0, 8, spine);
    // Powerful forelegs
    s.box(lx, 0, 10, lx, 1, 11, armor);
    s.box(lx, 2, 10, lx, 4, 11, hide);
    s.set(lx, 0, 12, spine);
  }
  // Barrel chest & muscular torso
  s.box(cx - 2, 4, 5, cx + 2, 7, 11, hide);
  s.box(cx - 3, 5, 8, cx + 3, 7, 11, muscle);
  // Armored dorsal carapace & jagged spine ridge
  s.box(cx - 2, 8, 5, cx + 2, 8, 11, armor);
  for (let z = 5; z <= 11; z += 2) {
    s.set(cx, 9, z, spine);
  }
  // Bioluminescent flank streaks
  s.set(cx - 3, 6, 9, glow);
  s.set(cx + 3, 6, 9, glow);
  s.set(cx - 2, 6, 6, glow);
  s.set(cx + 2, 6, 6, glow);
  // Fierce horned skull & jaws
  s.box(cx - 2, 6, 12, cx + 2, 9, 15, hide);
  s.box(cx - 1, 6, 15, cx + 1, 7, 16, armor);
  s.set(cx - 1, 5, 16, spine);
  s.set(cx + 1, 5, 16, spine);
  s.set(cx - 2, 8, 14, eye);
  s.set(cx + 2, 8, 14, eye);
  // Swept horns
  s.line(cx - 2, 9, 13, cx - 3, 11, 11 + (rng() > 0.5 ? 0 : 0), 0.45, 0.15, spine);
  s.line(cx + 2, 9, 13, cx + 3, 11, 11, 0.45, 0.15, spine);
  // Counterweight armored tail
  s.line(cx, 6, 5, cx, 4, 0, 1.0, 0.25, hide);
  s.set(cx, 5, 2, spine);
  s.set(cx, 5, 0, glow);

  return s;
}

function _buildEvoApex(rng) {
  return _finalizeVoxelAsset(_sculptEvoApex(rng), {
    targetHeight: 1.45,
    name: 'VoxelEvo_apex',
  });
}

function _sculptEvoCyborg() {
  const s = _createSculptor(11, 15, 7);
  const hull = s.addMat(0xcad4e0, 0);
  const frame = s.addMat(0x2f3a48, 0);
  const trim = s.addMat(0x4e6078, 0);
  const visor = s.addMat(0x38f6ff, 0, true);
  const core = s.addMat(0x48ffd8, 0, true);
  const halo = s.addMat(0xffc956, 0.2, true);

  const cx = 5;
  const cz = 3;
  // Armored hydraulic legs
  for (const side of [-1, 1]) {
    const lx = cx + side;
    s.box(lx, 0, cz - 1, lx, 0, cz + 1, frame);
    s.box(lx, 1, cz, lx, 5, cz, trim);
    s.set(lx, 3, cz + 1, hull);
  }
  // Tapered pelvis & armored chest
  s.box(cx - 1, 5, cz - 1, cx + 1, 6, cz + 1, frame);
  s.box(cx - 2, 7, cz - 1, cx + 2, 10, cz + 1, hull);
  // Glowing fusion chest core
  s.set(cx, 8, cz + 1, core);
  s.set(cx, 9, cz + 1, core);
  // Sculpted shoulder pauldrons & articulated arms
  for (const side of [-1, 1]) {
    s.box(cx + side * 3, 9, cz - 1, cx + side * 4, 10, cz + 1, hull);
    s.box(cx + side * 3, 6, cz, cx + side * 3, 8, cz, frame);
    s.set(cx + side * 3, 5, cz + 1, visor);
  }
  // Sleek cranium & full-width glowing visor
  s.box(cx - 1, 11, cz - 1, cx + 1, 13, cz + 1, hull);
  s.box(cx - 1, 12, cz + 1, cx + 1, 12, cz + 1, visor);
  // Dorsal neural pack & golden crown halo
  s.box(cx - 1, 8, cz - 2, cx + 1, 10, cz - 2, frame);
  s.set(cx - 1, 11, cz - 2, visor);
  s.set(cx + 1, 11, cz - 2, visor);
  s.box(cx - 2, 14, cz - 1, cx + 2, 14, cz - 1, halo);
  s.set(cx - 2, 14, cz, halo);
  s.set(cx + 2, 14, cz, halo);

  return s;
}

function _buildEvoCyborg() {
  return _finalizeVoxelAsset(_sculptEvoCyborg(), {
    targetHeight: 1.75,
    name: 'VoxelEvo_cyborg',
  });
}

/* ========================================================================== */
/* 5-Tier Megacity & Space Infrastructure                                     */
/* ========================================================================== */

function _sculptCityStone() {
  const s = _createSculptor(15, 13, 15);
  const stoneDark = s.addMat(0x5d5952, 0);
  const stone = s.addMat(0x888176, 0);
  const stoneLight = s.addMat(0xaba396, 0);
  const roof = s.addMat(0xb64a2e, 0);
  const banner = s.addMat(0xd99b26, 0.25);
  const glow = s.addMat(0xffbe4a, 0, true);

  // Courtyard plinth
  s.box(0, 0, 0, 14, 0, 14, stoneDark);
  // Fortified perimeter curtain wall
  s.box(1, 1, 1, 13, 3, 13, stone);
  s.box(2, 1, 2, 12, 3, 12, 0);
  // Crenellations
  for (let i = 1; i <= 13; i += 2) {
    s.set(i, 4, 1, stoneLight);
    s.set(i, 4, 13, stoneLight);
    s.set(1, 4, i, stoneLight);
    s.set(13, 4, i, stoneLight);
  }
  // Glowing arched main gate
  s.box(6, 1, 13, 8, 2, 13, glow);
  s.set(7, 3, 13, glow);
  // Corner watchtowers
  for (const tx of [1, 12]) {
    for (const tz of [1, 12]) {
      s.box(tx, 1, tz, tx + 1, 6, tz + 1, stoneDark);
      s.box(tx, 7, tz, tx + 1, 7, tz + 1, roof);
    }
  }
  s.set(1, 5, 13, glow);
  s.set(13, 5, 13, glow);
  // Stepped central citadel keep
  s.box(4, 1, 4, 10, 5, 10, stoneLight);
  s.box(5, 6, 5, 9, 8, 9, stone);
  s.box(6, 9, 6, 8, 10, 8, roof);
  s.box(7, 11, 7, 7, 12, 7, banner);
  // Keep warm windows
  for (const y of [3, 7]) {
    s.set(6, y, 10, glow);
    s.set(8, y, 10, glow);
    s.set(7, y, 4, glow);
  }
  s.set(7, 7, 9, glow);

  return _withFoundationSkirt(s, 4, 0x252b34);
}

function _buildCityStone() {
  return _finalizeVoxelAsset(_sculptCityStone(), { targetHeight: 1.9, name: 'VoxelCity_stone' });
}

function _sculptCityMetro() {
  const s = _createSculptor(15, 19, 15);
  const plaza = s.addMat(0x3a404a, 0);
  const concrete = s.addMat(0x7c8694, 0);
  const glass = s.addMat(0x28567c, 0);
  const steel = s.addMat(0xb6c4d4, 0);
  const winCyan = s.addMat(0x5ae2ff, 0, true);
  const winWarm = s.addMat(0xffd27a, 0, true);
  const beacon = s.addMat(0xff4252, 0, true);

  // Urban plaza base
  s.box(0, 0, 0, 14, 0, 14, plaza);
  // Primary setback skyscraper (left-rear)
  s.box(1, 1, 1, 7, 6, 7, concrete);
  s.box(2, 7, 2, 6, 13, 6, glass);
  s.box(3, 14, 3, 5, 15, 5, steel);
  // Vertical window bands on primary tower
  for (let y = 2; y <= 12; y += 2) {
    s.box(2, y, 7, 6, y, 7, y <= 6 ? winWarm : winCyan);
    s.box(7, y, 2, 7, y, 6, y % 4 === 0 ? winWarm : winCyan);
    s.box(2, y, 1, 6, y, 1, winCyan);
    s.box(1, y, 2, 1, y, 6, winCyan);
  }
  for (let y = 8; y <= 12; y += 2) {
    s.box(3, y, 6, 5, y, 6, winCyan);
    s.box(6, y, 3, 6, y, 5, winWarm);
  }
  // Rooftop mast & aviation beacon
  s.box(4, 16, 4, 4, 17, 4, steel);
  s.set(4, 18, 4, beacon);

  // Secondary office tower (right-front)
  s.box(8, 1, 6, 13, 9, 12, steel);
  s.box(9, 10, 7, 12, 11, 11, glass);
  for (let y = 2; y <= 8; y += 2) {
    s.box(9, y, 12, 12, y, 12, winWarm);
    s.box(13, y, 7, 13, y, 11, winCyan);
  }
  // Elevated glowing skybridge connecting both towers
  s.box(6, 5, 7, 8, 6, 8, steel);
  s.box(7, 5, 8, 7, 5, 8, winCyan);

  // Street-level plaza light strips
  s.box(2, 1, 12, 6, 1, 12, winWarm);

  return _withFoundationSkirt(s, 3, 0x252b34);
}

function _buildCityMetro() {
  return _finalizeVoxelAsset(_sculptCityMetro(), { targetHeight: 2.6, name: 'VoxelCity_metro' });
}

function _sculptCityArcology() {
  const s = _createSculptor(17, 21, 17);
  const base = s.addMat(0x2d3748, 0);
  const shell = s.addMat(0xdce6f0, 0);
  const atrium = s.addMat(0x3ba8e6, 0);
  const garden = s.addMat(0x38b858, 1.0);
  const glow = s.addMat(0x52ffec, 0, true);
  const gold = s.addMat(0xffd25a, 0, true);

  // Massive eco-plinth
  s.box(0, 0, 0, 16, 1, 16, base);
  // 5 sweeping pyramidal terraced tiers with recessed sky gardens
  const tiers = [
    { r: 7, y0: 2, y1: 4 },
    { r: 6, y0: 5, y1: 7 },
    { r: 5, y0: 8, y1: 10 },
    { r: 4, y0: 11, y1: 13 },
    { r: 2, y0: 14, y1: 16 },
  ];
  const cx = 8;
  const cz = 8;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    s.box(cx - t.r, t.y0, cz - t.r, cx + t.r, t.y1, cz + t.r, shell);
    // Hanging garden rim on top outer edge
    if (i < tiers.length - 1) {
      for (let k = -t.r + 1; k <= t.r - 1; k += 2) {
        s.set(cx + k, t.y1, cz + t.r, garden);
        s.set(cx + k, t.y1, cz - t.r, garden);
        s.set(cx + t.r, t.y1, cz + k, garden);
        s.set(cx - t.r, t.y1, cz + k, garden);
      }
    }
    // Luminous vertical glass atrium ribbons on all 4 facades
    s.box(cx - 1, t.y0, cz + t.r, cx + 1, t.y1, cz + t.r, atrium);
    s.box(cx - 1, t.y0, cz - t.r, cx + 1, t.y1, cz - t.r, atrium);
    s.box(cx + t.r, t.y0, cz - 1, cx + t.r, t.y1, cz + 1, atrium);
    s.box(cx - t.r, t.y0, cz - 1, cx - t.r, t.y1, cz + 1, atrium);
    // Horizontal energy band
    s.set(cx, t.y0, cz + t.r, glow);
    s.set(cx, t.y0, cz - t.r, glow);
    s.set(cx + t.r, t.y0, cz, glow);
    s.set(cx - t.r, t.y0, cz, glow);
  }
  // Golden solar crown spire
  s.box(cx - 1, 17, cz - 1, cx + 1, 17, cz + 1, gold);
  s.box(cx, 18, cz, cx, 19, cz, shell);
  s.set(cx, 20, cz, glow);

  return _withFoundationSkirt(s, 3, 0x252b34);
}

function _buildCityArcology() {
  return _finalizeVoxelAsset(_sculptCityArcology(), { targetHeight: 3.1, name: 'VoxelCity_arcology' });
}

function _sculptCitySpaceport() {
  const s = _createSculptor(17, 17, 17);
  const apron = s.addMat(0x3a4048, 0);
  const hazard = s.addMat(0xe5a82e, 0);
  const gantry = s.addMat(0xc43c2c, 0);
  const rocketWhite = s.addMat(0xeef4fa, 0);
  const rocketDark = s.addMat(0x28303c, 0);
  const tank = s.addMat(0xa8b8c8, 0);
  const thruster = s.addMat(0x52f2ff, 0, true);
  const beacon = s.addMat(0xff9b38, 0, true);

  // Reinforced launch apron
  s.box(0, 0, 0, 16, 0, 16, apron);
  s.box(4, 0, 4, 12, 0, 12, hazard);
  s.box(5, 0, 5, 11, 0, 11, apron);
  // Corner pad guide beacons
  for (const x of [1, 15]) for (const z of [1, 15]) s.set(x, 1, z, beacon);
  // Launch blast plinth
  s.box(6, 1, 6, 10, 1, 10, rocketDark);
  // Vertical heavy-lift rocket on pad (centered at 8, 8)
  s.box(7, 2, 7, 9, 2, 9, thruster);
  s.box(7, 3, 7, 9, 10, 9, rocketWhite);
  s.box(7, 6, 7, 9, 7, 9, rocketDark);
  s.box(8, 11, 8, 8, 15, 8, rocketWhite);
  s.set(8, 16, 8, beacon);
  // Side booster pods
  s.box(6, 3, 8, 6, 7, 8, rocketWhite);
  s.box(10, 3, 8, 10, 7, 8, rocketWhite);
  // Tall red lattice gantry tower
  s.box(2, 1, 6, 4, 1, 10, rocketDark);
  s.box(2, 2, 6, 2, 13, 6, gantry);
  s.box(4, 2, 6, 4, 13, 6, gantry);
  s.box(2, 2, 10, 2, 13, 10, gantry);
  s.box(4, 2, 10, 4, 13, 10, gantry);
  // Cross braces & swing arms
  for (const y of [4, 8, 12]) {
    s.box(2, y, 6, 4, y, 10, gantry);
  }
  s.box(4, 9, 8, 6, 9, 8, hazard);
  s.box(4, 12, 8, 7, 12, 8, hazard);
  s.set(3, 14, 8, beacon);
  // Twin fuel storage tanks
  s.cylinder(13, 4, 1, 5, 1.5, 1.5, tank);
  s.cylinder(13, 12, 1, 5, 1.5, 1.5, tank);
  s.box(11, 1, 4, 12, 1, 4, gantry);

  return _withFoundationSkirt(s, 3, 0x252b34);
}

function _buildCitySpaceport() {
  return _finalizeVoxelAsset(_sculptCitySpaceport(), { targetHeight: 2.8, name: 'VoxelCity_spaceport' });
}

function _sculptCityTether() {
  const s = _createSculptor(15, 27, 15);
  const anchor = s.addMat(0x283242, 0);
  const truss = s.addMat(0x6c7c92, 0);
  const rail = s.addMat(0xdce8f4, 0);
  const ring = s.addMat(0x3a6ca8, 0);
  const energy = s.addMat(0x38f8ff, 0, true);
  const crown = s.addMat(0xffd65c, 0, true);

  const cx = 7;
  const cz = 7;
  // Ground electromagnetic anchor ring
  s.box(1, 0, 1, 13, 1, 13, anchor);
  s.box(3, 1, 3, 11, 1, 11, truss);
  // 4 sweeping buttress anchor legs converging onto the climber tower
  s.line(1, 1, 1, cx, 10, cz, 0.9, 0.45, truss);
  s.line(13, 1, 1, cx, 10, cz, 0.9, 0.45, truss);
  s.line(1, 1, 13, cx, 10, cz, 0.9, 0.45, truss);
  s.line(13, 1, 13, cx, 10, cz, 0.9, 0.45, truss);
  // Glowing power conduits on base corners
  s.set(2, 2, 2, energy);
  s.set(12, 2, 2, energy);
  s.set(2, 2, 12, energy);
  s.set(12, 2, 12, energy);
  // Central carbon-nanotube climber spine extending skyward
  s.box(cx - 1, 1, cz - 1, cx + 1, 12, cz + 1, rail);
  s.box(cx, 12, cz, cx, 25, cz, rail);
  // Magnetic accelerator collar rings along the shaft
  for (const ry of [6, 11, 16, 21]) {
    s.box(cx - 2, ry, cz - 2, cx + 2, ry, cz + 2, ring);
    s.set(cx - 2, ry, cz, energy);
    s.set(cx + 2, ry, cz, energy);
    s.set(cx, ry, cz - 2, energy);
    s.set(cx, ry, cz + 2, energy);
  }
  // Soaring orbital terminus beacon crown
  s.box(cx - 1, 25, cz - 1, cx + 1, 25, cz + 1, crown);
  s.set(cx, 26, cz, energy);

  return _withFoundationSkirt(s, 3, 0x252b34);
}

function _buildCityTether() {
  return _finalizeVoxelAsset(_sculptCityTether(), { targetHeight: 3.8, name: 'VoxelCity_tether' });
}

/* ========================================================================== */
/* 3 Cosmos & Fleet Voxel Assets                                              */
/* ========================================================================== */

function _sculptVoxelStarship() {
  const s = _createSculptor(15, 9, 21);
  const hull = s.addMat(0xdce4ee, 0);
  const trim = s.addMat(0x3a4658, 0);
  const bridge = s.addMat(0x52d8ff, 0, true);
  const engine = s.addMat(0x38f6ff, 0, true);
  const navRed = s.addMat(0xff4242, 0, true);
  const navGreen = s.addMat(0x38ff82, 0, true);

  const cx = 7;
  // Angular armored fuselage tapering toward +Z prow
  s.box(cx - 2, 3, 4, cx + 2, 5, 13, hull);
  s.box(cx - 1, 3, 14, cx + 1, 4, 17, hull);
  s.box(cx, 3, 18, cx, 4, 20, trim);
  // Dark dorsal panel spine
  s.box(cx, 5, 5, cx, 5, 15, trim);
  // Raised command bridge tower
  s.box(cx - 1, 6, 7, cx + 1, 7, 10, hull);
  s.box(cx - 1, 7, 10, cx + 1, 7, 10, bridge);
  s.set(cx, 8, 8, trim);
  // Swept delta wings
  for (let i = 0; i < 5; i++) {
    const z0 = 5 + i;
    const z1 = 10;
    s.box(cx - 3 - i, 3, z0, cx - 3 - i, 3, z1 - Math.floor(i * 0.5), i % 2 === 0 ? hull : trim);
    s.box(cx + 3 + i, 3, z0, cx + 3 + i, 3, z1 - Math.floor(i * 0.5), i % 2 === 0 ? hull : trim);
  }
  // Wingtip navigation lights
  s.set(0, 3, 8, navRed);
  s.set(14, 3, 8, navGreen);
  // Twin outboard engine nacelles + bright ion thrusters
  for (const side of [-1, 1]) {
    const ex = cx + side * 4;
    s.box(ex, 2, 2, ex, 4, 8, trim);
    s.box(ex, 3, 0, ex, 3, 1, engine);
    s.set(ex, 2, 1, engine);
  }
  // Main center stern thruster
  s.box(cx - 1, 3, 1, cx + 1, 4, 3, trim);
  s.box(cx - 1, 3, 0, cx + 1, 4, 0, engine);

  return s;
}

function _buildVoxelStarship() {
  return _finalizeVoxelAsset(_sculptVoxelStarship(), {
    targetHeight: 0.95,
    rootAtZero: false,
    centerY: true,
    name: 'VoxelCosmos_starship',
  });
}

function _sculptVoxelRingSeg() {
  const s = _createSculptor(19, 12, 11);
  const hull = s.addMat(0x2a3342, 0);
  const hullRib = s.addMat(0x526278, 0);
  const wall = s.addMat(0xb8c8da, 0);
  const ocean = s.addMat(0x1f78c8, 0);
  const land = s.addMat(0x36a852, 1.0);
  const city = s.addMat(0xffd268, 0, true);
  const port = s.addMat(0x38f8ff, 0, true);

  // Graceful curved arc segment spanning X (concave upward interior habitat)
  for (let x = 0; x < 19; x++) {
    const nx = (x - 9) / 9;
    const baseY = Math.round(nx * nx * 6.5);
    // Outer armored hull shell
    s.box(x, baseY, 1, x, baseY + 1, 9, x % 4 === 0 ? hullRib : hull);
    // High side atmospheric retention walls
    s.box(x, baseY + 2, 0, x, baseY + 4, 0, wall);
    s.box(x, baseY + 2, 10, x, baseY + 4, 10, wall);
    // Interior terraced biosphere surface (ocean channel + lush land + lit cities)
    for (let z = 1; z <= 9; z++) {
      let mat = ocean;
      if (z <= 2 || z >= 8) mat = land;
      else if (z === 3 && (x % 5 === 1 || x % 5 === 2)) mat = land;
      else if (z === 7 && x % 4 === 2) mat = land;
      if ((x === 5 || x === 13) && (z === 2 || z === 8)) mat = city;
      s.set(x, baseY + 2, z, mat);
    }
  }
  // Glowing docking beacons on both cut ends
  for (const ex of [0, 18]) {
    const baseY = Math.round(1.0 * 6.5);
    s.set(ex, baseY + 1, 5, port);
    s.set(ex, baseY + 3, 0, port);
    s.set(ex, baseY + 3, 10, port);
  }

  return s;
}

function _buildVoxelRingSeg() {
  return _finalizeVoxelAsset(_sculptVoxelRingSeg(), {
    targetHeight: 1.5,
    rootAtZero: false,
    centerY: true,
    name: 'VoxelCosmos_ring_seg',
  });
}

function _sculptVoxelDysonNode() {
  const s = _createSculptor(19, 17, 11);
  const steel = s.addMat(0x283242, 0);
  const goldPanel = s.addMat(0xdca228, 0);
  const indigoCell = s.addMat(0x243b6b, 0);
  const core = s.addMat(0xfff08a, 0, true);
  const laser = s.addMat(0x42f6ff, 0, true);

  const cx = 9;
  const cy = 8;
  const cz = 5;
  // Incandescent central energy core & dark containment frame
  s.ellipsoid(cx, cy, cz, 2.2, 2.2, 2.2, core, 0, null);
  s.box(cx - 3, cy, cz - 1, cx + 3, cy, cz + 1, steel);
  s.box(cx, cy - 3, cz - 1, cx, cy + 3, cz + 1, steel);
  // 4 sweeping photovoltaic collector wings/petals
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x0 = cx + sx * 3;
      const x1 = cx + sx * 8;
      const y0 = cy + sy * 2;
      const y1 = cy + sy * 6;
      s.box(x0, y0, cz, x1, y1, cz, goldPanel);
      // Dark indigo solar cell grid inset
      s.box(cx + sx * 4, cy + sy * 3, cz, cx + sx * 7, cy + sy * 5, cz, indigoCell);
      // Structural diagonal truss spoke
      s.line(cx + sx * 2, cy + sy, cz, cx + sx * 8, cy + sy * 6, cz, 0.35, 0.25, steel);
    }
  }
  // Forward & rear cyan laser relay emitter spires
  s.box(cx, cy, 0, cx, cy, 3, steel);
  s.box(cx, cy, 7, cx, cy, 10, steel);
  s.set(cx, cy, 0, laser);
  s.set(cx, cy, 10, laser);
  s.set(cx, cy + 3, cz, laser);
  s.set(cx, cy - 3, cz, laser);

  return s;
}

function _buildVoxelDysonNode() {
  return _finalizeVoxelAsset(_sculptVoxelDysonNode(), {
    targetHeight: 2.1,
    rootAtZero: false,
    centerY: true,
    name: 'VoxelCosmos_dyson_node',
  });
}

/* ========================================================================== */
/* 2 Preset-Only Destructible Structures (asteroid & colony base)             */
/* ========================================================================== */

function _sculptVoxelAsteroid(rng) {
  const s = _createSculptor(15, 13, 15);
  const basalt = s.addMat(0x4a4648, 0);
  const regolith = s.addMat(0x746d68, 0);
  const iron = s.addMat(0x9a9ea8, 0);
  const ore = s.addMat(0x3af0e8, 0, true);

  s.ellipsoid(7, 6, 7, 5.8, 4.8, 5.6, (x, y, z, dy) => {
    const h = (Math.sin(x * 1.1 + y * 0.7) + Math.cos(z * 1.3)) * 0.5;
    if (h > 0.72) return iron;
    return dy > 0.15 ? regolith : basalt;
  }, 0.28, rng);
  // Carve 3 characteristic impact craters
  s.ellipsoid(4, 9, 5, 2.2, 1.8, 2.2, 0, 0.08, rng);
  s.ellipsoid(11, 7, 8, 2.0, 1.6, 2.0, 0, 0.08, rng);
  s.ellipsoid(6, 3, 11, 1.8, 1.6, 1.8, 0, 0.08, rng);
  // Exposed glowing crystalline ore veins inside crater rims
  s.set(4, 7, 5, ore);
  s.set(5, 7, 4, ore);
  s.set(10, 6, 8, ore);
  s.set(7, 4, 10, ore);

  return s;
}

function _sculptVoxelColonyBase() {
  const s = _createSculptor(17, 11, 17);
  const pad = s.addMat(0x4e525a, 0);
  const dome = s.addMat(0xe8eef4, 0);
  const trim = s.addMat(0x364458, 0);
  const hydro = s.addMat(0x36c45a, 1.0);
  const solar = s.addMat(0x1f4888, 0);
  const glow = s.addMat(0x44f4ff, 0, true);
  const amber = s.addMat(0xffbe4a, 0, true);

  // Pressurized deck plinth
  s.box(0, 0, 0, 16, 0, 16, pad);
  // Main white geodesic habitat dome
  s.ellipsoid(6, 1, 7, 4.4, 4.2, 4.4, (_x, y, _z, _dy) => (y <= 1 ? trim : dome), 0, null);
  // Airlock corridor & glowing viewport strip
  s.box(5, 1, 11, 7, 3, 13, trim);
  s.box(6, 1, 13, 6, 2, 13, amber);
  s.box(5, 3, 11, 7, 3, 11, glow);
  // Hydroponics greenhouse bay
  s.box(11, 1, 4, 15, 2, 11, trim);
  s.box(12, 3, 5, 14, 3, 10, hydro);
  s.set(13, 3, 7, glow);
  // Angled solar wing array
  s.box(1, 2, 1, 6, 2, 3, solar);
  s.box(3, 1, 2, 4, 1, 2, trim);
  // Comms mast & glowing beacon
  s.box(14, 1, 14, 14, 8, 14, trim);
  s.box(13, 7, 13, 15, 7, 15, dome);
  s.set(14, 9, 14, glow);
  s.set(1, 1, 15, amber);
  s.set(15, 1, 15, amber);

  return _withFoundationSkirt(s, 5, 0x252b34);
}

const ENTITY_BUILDERS = Object.freeze({
  rainforest: _buildRainforestTree,
  oak: _buildOakTree,
  pine: _buildPineTree,
  savanna: _buildSavannaTree,
  canyon_cactus: _buildCanyonCactus,
  ice_spire: _buildIceSpire,
  coral_reef: _buildCoralReef,
  biolum_mushroom: _buildBiolumMushroom,
  voxel_bird: _buildVoxelBird,
  voxel_manta: _buildVoxelManta,
  org_plant: _buildOrgPlant,
  org_herbivore: _buildOrgHerbivore,
  org_carnivore: _buildOrgCarnivore,
  org_human: _buildOrgHuman,
  bld_hut: _buildBldHut,
  bld_farm: _buildBldFarm,
  bld_storage: _buildBldStorage,
  bld_workshop: _buildBldWorkshop,
  bld_barracks: _buildBldBarracks,
  voxel_crystal: _buildVoxelCrystal,
  voxel_obelisk: _buildVoxelObelisk,
  evo_microbe: _buildEvoMicrobe,
  evo_aquatic: _buildEvoAquatic,
  evo_apex: _buildEvoApex,
  evo_cyborg: _buildEvoCyborg,
  city_stone: _buildCityStone,
  city_metro: _buildCityMetro,
  city_arcology: _buildCityArcology,
  city_spaceport: _buildCitySpaceport,
  city_tether: _buildCityTether,
  voxel_starship: _buildVoxelStarship,
  voxel_ring_seg: _buildVoxelRingSeg,
  voxel_dyson_node: _buildVoxelDysonNode,
});

const PRESET_SCULPTORS = Object.freeze({
  bld_hut: { build: _sculptBldHut, centerY: false },
  city_stone: { build: _sculptCityStone, centerY: false },
  city_metro: { build: _sculptCityMetro, centerY: false },
  city_arcology: { build: _sculptCityArcology, centerY: false },
  city_spaceport: { build: _sculptCitySpaceport, centerY: false },
  city_tether: { build: _sculptCityTether, centerY: false },
  voxel_ring_seg: { build: _sculptVoxelRingSeg, centerY: true },
  voxel_dyson_node: { build: _sculptVoxelDysonNode, centerY: true },
  voxel_asteroid: { build: _sculptVoxelAsteroid, centerY: true },
  voxel_colony_base: { build: _sculptVoxelColonyBase, centerY: false },
  voxel_starship: { build: _sculptVoxelStarship, centerY: true },
});

/* ========================================================================== */
/* Procedural DNA-Driven Voxel Phenotype Generator (stages 0..3)              */
/* ========================================================================== */

function _normGene(val) {
  const n = Number(val);
  return Number.isFinite(n) ? _clamp(n, 0, 1) : 0.5;
}

/**
 * Procedurally generate a greedy-meshed, AO-baked voxel creature geometry whose
 * silhouette, armor plates/spines, fins/limbs, bioluminescent accents, and color
 * palette reflect the 6 DNA genes (`0..1`) across evolution stages `0..3`.
 *
 * Stages:
 * - `0`: microbe (cellular body, nucleus, cilia/flagellum, biolum vacuoles)
 * - `1`: aquatic (streamlined swimmer, fins, dorsal crest, lateral glow organs)
 * - `2`: land / apex (quadruped predator, claws, horns, dorsal armor, tail)
 * - `3`: sapient / cyborg (upright humanoid/biomech, cranium visor, chest core, neural halo)
 *
 * @param {{size?:number,speed?:number,armor?:number,biolum?:number,intelligence?:number,metabolism?:number}} [genes={}]
 * @param {number} [stage=0]
 * @param {number} [seed=1]
 * @returns {THREE.BufferGeometry}
 */
export function buildDnaVoxelPhenotype(genes = {}, stage = 0, seed = 1) {
  const size = _normGene(genes?.size);
  const speed = _normGene(genes?.speed);
  const armor = _normGene(genes?.armor);
  const biolum = _normGene(genes?.biolum);
  const intelligence = _normGene(genes?.intelligence);
  const metabolism = _normGene(genes?.metabolism);

  const st = _clamp(Math.trunc(Number(stage) || 0), 0, 3);
  const normSeed = _normalizeSeed(seed);
  const rng = _makeRng(_hashString(`dna:${st}`) ^ Math.imul(normSeed + 1, 2654435761));

  // Color palette driven primarily by metabolism (hue temp), armor (chitin darkness),
  // intelligence (neural gold/violet accent), and biolum (emissive brightness/cyan-magenta shift).
  const baseHue = 0.56 - metabolism * 0.50 + (rng() - 0.5) * 0.06; // cool blue/teal -> emerald -> warm amber/crimson
  const bodyHex = _hslToHex(baseHue, 0.45 + metabolism * 0.35, 0.44 + (1 - armor) * 0.14);
  const bellyHex = _hslToHex(baseHue + 0.06, 0.30 + metabolism * 0.25, 0.64 + biolum * 0.12);
  const armorHex = _blendHex(0x282c36, bodyHex, 0.25 + (1 - armor) * 0.25);
  const finHex = _hslToHex(baseHue - 0.08 + speed * 0.12, 0.62, 0.52 + speed * 0.12);
  const glowHue = 0.50 + biolum * 0.34 - metabolism * 0.12;
  const glowHex = _hslToHex(glowHue, 0.92, 0.56 + biolum * 0.22);
  const neuralHex = _blendHex(0x6c8cff, 0xffd24c, intelligence);

  let s;
  let targetHeight;
  let centerY = false;

  if (st === 0) {
    // Stage 0: Microbe
    s = _createSculptor(15, 13, 15);
    const mBody = s.addMat(bodyHex, 0.35);
    const mBelly = s.addMat(bellyHex, 0.5);
    const mArmor = s.addMat(armorHex, 0);
    const mFin = s.addMat(finHex, 1.0);
    const mGlow = s.addMat(glowHex, 0.4, biolum > 0.25);
    const mNeural = s.addMat(neuralHex, 0.2, intelligence > 0.45);

    const cx = 7;
    const cy = 6;
    const cz = 7;
    const rx = 2.6 + size * 1.4 - speed * 0.5;
    const ry = 2.2 + size * 1.1;
    const rz = 2.6 + size * 1.4 + speed * 0.9;
    s.ellipsoid(cx, cy, cz, rx, ry, rz, (_x, _y, _z, dy) => (dy > 0.2 ? mBelly : mBody), 0.16, rng);

    // Armored membrane plates / spines
    if (armor > 0.35) {
      const plates = 2 + Math.round(armor * 4);
      for (let i = 0; i < plates; i++) {
        const ang = (i / plates) * Math.PI * 2;
        const px = Math.round(cx + Math.cos(ang) * (rx + 0.6));
        const pz = Math.round(cz + Math.sin(ang) * (rz + 0.6));
        s.set(px, cy, pz, mArmor);
        if (armor > 0.65) s.set(px, cy + 1, pz, mArmor);
      }
    }

    // Nucleus core scaled by intelligence
    s.ellipsoid(cx, cy + 1, cz, 0.9 + intelligence * 0.9, 0.9 + intelligence * 0.7, 0.9 + intelligence * 0.9, mNeural, 0, rng);

    // Flagellum / cilia driven by speed
    const tailLen = 2 + Math.round(speed * 4);
    s.line(cx, cy, Math.max(0, cz - Math.round(rz)), cx + (rng() > 0.5 ? 1 : -1), cy, Math.max(0, cz - Math.round(rz) - tailLen), 0.45, 0.15, mFin);
    if (speed > 0.4) {
      s.line(cx + Math.round(rx), cy, cz, cx + Math.round(rx) + 2, cy + 1, cz - 1, 0.35, 0.1, mFin);
      s.line(cx - Math.round(rx), cy, cz, cx - Math.round(rx) - 2, cy - 1, cz - 1, 0.35, 0.1, mFin);
    }

    // Bioluminescent vacuoles
    const spots = 1 + Math.round(biolum * 6);
    for (let i = 0; i < spots; i++) {
      const sx2 = cx + Math.round((rng() - 0.5) * rx * 1.8);
      const sy2 = cy + Math.round((rng() - 0.2) * ry * 1.6);
      const sz2 = cz + Math.round((rng() - 0.5) * rz * 1.8);
      s.set(sx2, sy2, sz2, mGlow);
    }

    targetHeight = 0.68 + size * 0.52;
    centerY = true;
  } else if (st === 1) {
    // Stage 1: Aquatic
    s = _createSculptor(13, 11, 19);
    const mBody = s.addMat(bodyHex, 0);
    const mBelly = s.addMat(bellyHex, 0);
    const mArmor = s.addMat(armorHex, 0);
    const mFin = s.addMat(finHex, 1.0);
    const mGlow = s.addMat(glowHex, 0.35, biolum > 0.2);
    const mNeural = s.addMat(neuralHex, 0, intelligence > 0.35);

    const cx = 6;
    const cy = 5;
    const len = 4.0 + speed * 2.4 + size * 0.8;
    const width = 1.6 + size * 1.3 - speed * 0.35;
    const height = 1.7 + size * 1.1;
    s.ellipsoid(cx, cy, 10.5, width, height, len, (_x, _y, _z, dy) => (dy < -0.25 ? mBelly : mBody), 0.04, rng);

    // Enlarged cranium / forehead dome for high intelligence
    if (intelligence > 0.4) {
      s.ellipsoid(cx, cy + 0.8, 13.5, 1.1 + intelligence * 0.6, 1.0 + intelligence * 0.7, 1.5, mBody, 0, rng);
      s.set(cx, cy + 2, 14, mNeural);
    }
    // Eyes
    const ex = Math.max(1, Math.round(width));
    s.set(cx - ex, cy + 1, 13, mNeural);
    s.set(cx + ex, cy + 1, 13, mNeural);

    // Dorsal armor scales & ridge spikes
    if (armor > 0.3) {
      for (let z = 7; z <= 13; z += 2) {
        s.set(cx, cy + Math.round(height), z, mArmor);
        if (armor > 0.65) {
          s.set(cx - 1, cy + Math.round(height) - 1, z, mArmor);
          s.set(cx + 1, cy + Math.round(height) - 1, z, mArmor);
        }
      }
    }

    // Pectoral & dorsal fins stretched by speed
    const finSpan = 2 + Math.round(speed * 3.5);
    s.line(cx - Math.round(width), cy - 1, 11, Math.max(0, cx - Math.round(width) - finSpan), cy - 1, 7, 0.5, 0.18, mFin);
    s.line(cx + Math.round(width), cy - 1, 11, Math.min(12, cx + Math.round(width) + finSpan), cy - 1, 7, 0.5, 0.18, mFin);
    s.line(cx, cy + Math.round(height), 11, cx, Math.min(10, cy + Math.round(height) + 1 + Math.round(speed * 2)), 7, 0.45, 0.2, mFin);

    // Forked caudal tail fin
    const tailZ = Math.max(0, Math.round(10.5 - len - 2));
    s.box(cx, cy - 1, tailZ + 1, cx, cy + 1, Math.round(10.5 - len + 1), mBody);
    s.line(cx, cy, tailZ + 2, cx, Math.min(10, cy + 2 + Math.round(speed * 1.5)), tailZ, 0.4, 0.2, mFin);
    s.line(cx, cy, tailZ + 2, cx, Math.max(0, cy - 2 - Math.round(speed * 1.5)), tailZ, 0.4, 0.2, mFin);

    // Bioluminescent lateral photophores
    const glowStep = biolum > 0.65 ? 1 : biolum > 0.3 ? 2 : 3;
    for (let z = 7; z <= 13; z += glowStep) {
      s.set(cx - ex, cy, z, mGlow);
      s.set(cx + ex, cy, z, mGlow);
    }

    targetHeight = 0.60 + size * 0.55;
    centerY = true;
  } else if (st === 2) {
    // Stage 2: Land / Apex predator
    s = _createSculptor(13, 14, 19);
    const mBody = s.addMat(bodyHex, 0);
    const mBelly = s.addMat(bellyHex, 0);
    const mArmor = s.addMat(armorHex, 0);
    const mFin = s.addMat(finHex, 0.4);
    const mGlow = s.addMat(glowHex, 0.2, biolum > 0.2);
    const mNeural = s.addMat(neuralHex, 0, intelligence > 0.35);

    const cx = 6;
    const legH = 2 + Math.round(speed * 2);
    const bodyW = 2 + Math.round(size * 1.2);
    const bodyH = 2 + Math.round(size * 1.3);
    const hipY = legH + 1;
    const topY = Math.min(11, hipY + bodyH);

    // 4 limbs resting on y=0
    for (const side of [-1, 1]) {
      const lx = cx + side * bodyW;
      s.box(lx, 0, 5, lx, hipY, 6, mArmor);
      s.box(lx, 0, 11, lx, hipY, 12, mBody);
      s.set(lx, 0, 7, mFin);
      s.set(lx, 0, 13, mFin);
    }

    // Torso
    s.box(cx - bodyW + 1, hipY, 5, cx + bodyW - 1, topY, 12, mBody);
    s.box(cx - bodyW + 1, hipY, 6, cx + bodyW - 1, hipY, 11, mBelly);

    // Dorsal armor carapace & spine ridge
    if (armor > 0.25) {
      s.box(cx - bodyW + 1, topY, 5, cx + bodyW - 1, topY, 12, mArmor);
      const step = armor > 0.65 ? 1 : 2;
      for (let z = 5; z <= 12; z += step) {
        s.set(cx, topY + 1, z, mArmor);
      }
    }

    // Head, jaws & intelligence horns/crest
    const headY = Math.min(11, topY);
    s.box(cx - 2, headY - 1, 13, cx + 2, headY + 1, 16 + (speed > 0.5 ? 1 : 0), mBody);
    s.set(cx - 2, headY + 1, 15, mNeural);
    s.set(cx + 2, headY + 1, 15, mNeural);
    if (intelligence > 0.35 || armor > 0.5) {
      const hornH = Math.min(13, headY + 2 + Math.round(intelligence * 1.6));
      s.line(cx - 2, headY + 1, 14, cx - 3, hornH, 12, 0.4, 0.15, mArmor);
      s.line(cx + 2, headY + 1, 14, cx + 3, hornH, 12, 0.4, 0.15, mArmor);
    }
    if (intelligence > 0.6) {
      s.set(cx, headY + 2, 14, mNeural);
    }

    // Tail length driven by speed
    const tailEnd = Math.max(0, 4 - Math.round(speed * 4));
    s.line(cx, hipY + 1, 5, cx, Math.max(2, hipY), tailEnd, 0.85, 0.25, mBody);
    if (biolum > 0.3) s.set(cx, Math.max(2, hipY) + 1, tailEnd, mGlow);

    // Bioluminescent flank stripes
    if (biolum > 0.2) {
      for (let z = 6; z <= 11; z += biolum > 0.6 ? 1 : 2) {
        s.set(cx - bodyW + 1, Math.min(topY, hipY + 1), z, mGlow);
        s.set(cx + bodyW - 1, Math.min(topY, hipY + 1), z, mGlow);
      }
    }

    targetHeight = 1.05 + size * 0.85;
  } else {
    // Stage 3: Sapient / Cyborg
    s = _createSculptor(13, 17, 9);
    const mHull = s.addMat(_blendHex(bodyHex, 0xd8e2ee, 0.5), 0);
    const mArmor = s.addMat(armorHex, 0);
    const mTrim = s.addMat(finHex, 0.25);
    const mGlow = s.addMat(glowHex, 0.15, biolum > 0.15);
    const mNeural = s.addMat(neuralHex, 0.25, true);

    const cx = 6;
    const cz = 4;
    const torsoW = 2 + (size > 0.65 ? 1 : 0);
    const legH = 4 + Math.round(speed * 2);
    const torsoTop = legH + 4;

    // Legs & boots
    for (const side of [-1, 1]) {
      const lx = cx + side;
      s.box(lx, 0, cz - 1, lx, 0, cz + 1, mArmor);
      s.box(lx, 1, cz, lx, legH, cz, mTrim);
    }

    // Armored torso & core reactor
    s.box(cx - torsoW, legH + 1, cz - 1, cx + torsoW, torsoTop, cz + 1, mHull);
    s.set(cx, legH + 2, cz + 1, mGlow);
    s.set(cx, legH + 3, cz + 1, mGlow);

    // Shoulder pauldrons scale with armor
    const pWidth = armor > 0.45 ? 1 : 0;
    for (const side of [-1, 1]) {
      const sx2 = cx + side * (torsoW + 1);
      s.box(sx2, torsoTop - 1, cz - 1, sx2 + side * pWidth, torsoTop, cz + 1, armor > 0.35 ? mArmor : mHull);
      s.box(sx2, legH + 1, cz, sx2, torsoTop - 2, cz, mTrim);
      if (biolum > 0.35) s.set(sx2, legH + 1, cz + 1, mGlow);
    }

    // Enlarged cranium & illuminated visor
    const headBase = torsoTop + 1;
    const headH = intelligence > 0.55 ? 3 : 2;
    s.box(cx - 1, headBase, cz - 1, cx + 1, Math.min(15, headBase + headH), cz + 1, mHull);
    s.box(cx - 1, headBase + 1, cz + 1, cx + 1, headBase + 1, cz + 1, mGlow);

    // Neural halo / crown driven by intelligence
    if (intelligence > 0.3) {
      const hy = Math.min(16, headBase + headH + 1);
      s.box(cx - 2, hy, cz - 1, cx + 2, hy, cz - 1, mNeural);
      if (intelligence > 0.65) {
        s.set(cx - 2, hy, cz, mNeural);
        s.set(cx + 2, hy, cz, mNeural);
      }
    }

    // Dorsal jet/speed fins
    if (speed > 0.45) {
      s.line(cx - 1, legH + 3, cz - 2, cx - 3, torsoTop + 2, cz - 3, 0.35, 0.15, mTrim);
      s.line(cx + 1, legH + 3, cz - 2, cx + 3, torsoTop + 2, cz - 3, 0.35, 0.15, mTrim);
      if (biolum > 0.3) {
        s.set(cx - 1, legH + 2, cz - 2, mGlow);
        s.set(cx + 1, legH + 2, cz - 2, mGlow);
      }
    }

    targetHeight = 1.45 + size * 0.65;
  }

  return _finalizeVoxelAsset(s, {
    targetHeight,
    rootAtZero: !centerY,
    centerY,
    name: `VoxelDNA_s${st}`,
  });
}

/* ========================================================================== */
/* Destructible Voxel Structure (live grid + sub-voxel shell + collapse)      */
/* ========================================================================== */

const MAX_DEBRIS_CELLS = 24;

/**
 * Pure voxel destructible structure with lossless `restore()`, sparse 1/8
 * sub-voxel shell carving, optional mass-conserving collapse, and immediate
 * greedy mesh rebuilding. Uses `three/webgpu` `MeshStandardMaterial` (zero GLSL).
 */
export class VoxelDestructibleStructure {
  /**
   * @param {object} opts
   * @param {Uint8Array|Uint16Array} opts.grid
   * @param {number} opts.sx
   * @param {number} opts.sy
   * @param {number} opts.sz
   * @param {Array<object|number|number[]>|Map<number,object|number|number[]>|Record<number,object|number|number[]>} opts.palette
   * @param {number} [opts.voxelSize=0.28]
   * @param {THREE.Material|null} [opts.material=null]
   * @param {string} [opts.name='voxel_struct']
   * @param {boolean} [opts.gravityCollapse=true]
   * @param {number[]} [opts.origin]
   * @param {boolean} [opts.centerY=false]
   * @param {number} [opts.skirtVoxels=0]
   * @param {number|null} [opts.yOffset=null]
   */
  constructor({
    grid,
    sx,
    sy,
    sz,
    palette = [],
    voxelSize = 0.28,
    material = null,
    name = 'voxel_struct',
    gravityCollapse = true,
    origin = null,
    centerY = false,
    skirtVoxels = 0,
    yOffset = null,
  } = {}) {
    this.sx = Math.max(0, sx | 0);
    this.sy = Math.max(0, sy | 0);
    this.sz = Math.max(0, sz | 0);
    this.voxelSize = Number.isFinite(voxelSize) && voxelSize > 0 ? voxelSize : 0.28;
    this.palette = Array.isArray(palette) ? palette.slice() : palette;
    this.name = typeof name === 'string' && name.length > 0 ? name : 'voxel_struct';
    this.gravityCollapse = Boolean(gravityCollapse);
    this.skirtVoxels = Math.max(0, Math.trunc(Number(skirtVoxels) || 0));

    const total = this.sx * this.sy * this.sz;
    const srcGrid = grid instanceof Uint8Array
      ? new Uint8Array(grid)
      : grid && grid.length >= total
        ? Uint8Array.from(grid.subarray ? grid.subarray(0, total) : grid)
        : new Uint8Array(total);
    this.grid = srcGrid;
    this._initialGrid = new Uint8Array(srcGrid);

    let count = 0;
    for (let i = 0; i < total; i++) {
      if (this._initialGrid[i] > 0) count++;
    }
    this._initialBlocks = count;
    this._remainingBlocks = count;

    const defaultOriginY = centerY
      ? -(this.sy * this.voxelSize) * 0.5
      : Number.isFinite(yOffset)
        ? yOffset
        : -(this.skirtVoxels * this.voxelSize);

    this._origin = Array.isArray(origin) && origin.length === 3
      ? [Number(origin[0]) || 0, Number(origin[1]) || 0, Number(origin[2]) || 0]
      : [
          -(this.sx * this.voxelSize) * 0.5,
          defaultOriginY,
          -(this.sz * this.voxelSize) * 0.5,
        ];
    this.yOffset = this._origin[1];

    this.octree = new SubVoxelOctree();
    this._paletteCache = new Map();
    this._disposed = false;

    if (material) {
      this._ownsMaterial = false;
      this.material = material;
    } else {
      this._ownsMaterial = true;
      this.material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.16,
      });
    }

    const { geometry } = greedyMeshBinary(
      this.grid,
      this.sx,
      this.sy,
      this.sz,
      this.palette,
      { voxelSize: this.voxelSize, origin: this._origin },
    );
    geometry.name = `${this.name}_geom`;
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = this.name;
  }

  /**
   * Build a destructible structure from one of the 11 named voxel presets.
   * @param {string} kind
   * @param {object} [opts]
   * @returns {VoxelDestructibleStructure}
   */
  static fromPreset(kind, opts = {}) {
    const raw = typeof kind === 'string' ? kind.trim().toLowerCase() : 'bld_hut';
    const presetKey = Object.prototype.hasOwnProperty.call(PRESET_SCULPTORS, raw) ? raw : 'bld_hut';
    const spec = PRESET_SCULPTORS[presetKey];
    const seed = _normalizeSeed(opts.seed ?? 1);
    const rng = _makeRng(_hashString(`preset:${presetKey}`) ^ Math.imul(seed + 1, 2654435761));
    const sculpted = spec.build(rng);
    const centerY = opts.centerY !== undefined ? Boolean(opts.centerY) : spec.centerY;
    const skirtVoxels = !centerY
      ? Math.max(0, Math.trunc(Number(opts.skirtVoxels ?? sculpted.skirtVoxels) || 0))
      : 0;

    return new VoxelDestructibleStructure({
      grid: sculpted.grid,
      sx: sculpted.sx,
      sy: sculpted.sy,
      sz: sculpted.sz,
      palette: sculpted.palette,
      voxelSize: opts.voxelSize ?? 0.28,
      material: opts.material ?? null,
      name: opts.name ?? presetKey,
      gravityCollapse: opts.gravityCollapse !== undefined ? Boolean(opts.gravityCollapse) : true,
      origin: opts.origin ?? null,
      centerY,
      skirtVoxels,
      yOffset: opts.yOffset ?? null,
    });
  }

  _rebuildMesh() {
    if (this._disposed || !this.mesh) return;
    const prevGeom = this.mesh.geometry;
    const { geometry } = greedyMeshBinary(
      this.grid,
      this.sx,
      this.sy,
      this.sz,
      this.palette,
      { voxelSize: this.voxelSize, origin: this._origin },
    );
    geometry.name = `${this.name}_geom`;
    this.mesh.geometry = geometry;
    if (prevGeom && prevGeom !== geometry) {
      try {
        prevGeom.dispose();
      } catch {
        // Ignore disposal errors in non-GPU environments.
      }
    }
  }

  /**
   * Carve a sphere in mesh-local coordinates, removing intersecting voxels,
   * carving 1/8 sub-voxels along the shell boundary, optionally collapsing
   * unsupported columns, and rebuilding the greedy mesh.
   *
   * @param {{x:number,y:number,z:number}|number[]} localCenter
   * @param {number} radius
   * @returns {{ removedBlocks: number, collapsedBlocks: number, remainingBlocks: number, initialBlocks: number, remainingRatio: number, destroyed: boolean, debrisCells: Array<{x:number,y:number,z:number,color:number}> }}
   */
  carveSphere(localCenter, radius) {
    if (this._disposed || !localCenter) {
      return {
        removedBlocks: 0,
        collapsedBlocks: 0,
        ...this.getIntegrity(),
        debrisCells: [],
      };
    }

    const r = Number(radius);
    if (!Number.isFinite(r) || r <= 0 || this._remainingBlocks === 0) {
      return {
        removedBlocks: 0,
        collapsedBlocks: 0,
        ...this.getIntegrity(),
        debrisCells: [],
      };
    }

    const lx = Array.isArray(localCenter) ? Number(localCenter[0]) || 0 : Number(localCenter.x) || 0;
    const ly = Array.isArray(localCenter) ? Number(localCenter[1]) || 0 : Number(localCenter.y) || 0;
    const lz = Array.isArray(localCenter) ? Number(localCenter[2]) || 0 : Number(localCenter.z) || 0;

    const vs = this.voxelSize;
    const [ox, oy, oz] = this._origin;
    const shellRadius = r + vs * 0.65;
    const subReach = r + vs * 0.12;
    const rSq = r * r;
    const shellSq = shellRadius * shellRadius;
    const subReachSq = subReach * subReach;
    const strideXZ = this.sx * this.sz;

    const minX = Math.max(0, Math.floor((lx - shellRadius - ox) / vs));
    const maxX = Math.min(this.sx - 1, Math.ceil((lx + shellRadius - ox) / vs));
    const minY = Math.max(0, Math.floor((ly - shellRadius - oy) / vs));
    const maxY = Math.min(this.sy - 1, Math.ceil((ly + shellRadius - oy) / vs));
    const minZ = Math.max(0, Math.floor((lz - shellRadius - oz) / vs));
    const maxZ = Math.min(this.sz - 1, Math.ceil((lz + shellRadius - oz) / vs));

    let removedBlocks = 0;
    let carvedAnySubvoxel = false;
    const debrisCells = [];

    for (let y = minY; y <= maxY; y++) {
      const cy = oy + (y + 0.5) * vs;
      const dy = cy - ly;
      const dy2 = dy * dy;
      const yOff = y * strideXZ;
      for (let z = minZ; z <= maxZ; z++) {
        const cz = oz + (z + 0.5) * vs;
        const dz = cz - lz;
        const dyz2 = dy2 + dz * dz;
        const zOff = yOff + z * this.sx;
        for (let x = minX; x <= maxX; x++) {
          const idx = zOff + x;
          const matId = this.grid[idx];
          if (matId === 0) continue;

          const cx = ox + (x + 0.5) * vs;
          const dx = cx - lx;
          const dist2 = dx * dx + dyz2;
          if (dist2 > shellSq) continue;

          if (dist2 <= rSq) {
            const decoded = _lookupPalette(this.palette, matId, this._paletteCache);
            this.grid[idx] = 0;
            removedBlocks++;
            if (debrisCells.length < MAX_DEBRIS_CELLS) {
              debrisCells.push({ x: cx, y: cy, z: cz, color: _decodedToHex(decoded) });
            }
          } else {
            // Shell boundary: carve touching 1/8 micro-voxels in the sparse octree.
            let mask = this.octree.getSubvoxelMask(x, y, z);
            const q = vs * 0.25;
            for (let sy2 = 0; sy2 < 2; sy2++) {
              const sdy = oy + y * vs + (sy2 ? 3 * q : q) - ly;
              for (let sz2 = 0; sz2 < 2; sz2++) {
                const sdz = oz + z * vs + (sz2 ? 3 * q : q) - lz;
                for (let sx2 = 0; sx2 < 2; sx2++) {
                  const sdx = ox + x * vs + (sx2 ? 3 * q : q) - lx;
                  if (sdx * sdx + sdy * sdy + sdz * sdz <= subReachSq) {
                    mask = this.octree.carveSubvoxel(x, y, z, sx2, sy2, sz2);
                    carvedAnySubvoxel = true;
                  }
                }
              }
            }
            if (mask === 0) {
              const decoded = _lookupPalette(this.palette, matId, this._paletteCache);
              this.grid[idx] = 0;
              removedBlocks++;
              if (debrisCells.length < MAX_DEBRIS_CELLS) {
                debrisCells.push({ x: cx, y: cy, z: cz, color: _decodedToHex(decoded) });
              }
            }
          }
        }
      }
    }

    let collapsedBlocks = 0;
    if (removedBlocks > 0) {
      if (this.gravityCollapse) {
        const res = massConservingCollapse(this.grid, this.sx, this.sy, this.sz);
        collapsedBlocks = res.moved;
        this._remainingBlocks = res.afterCount;
        if (collapsedBlocks > 0 && carvedAnySubvoxel) {
          this.octree.clear();
        }
      } else {
        this._remainingBlocks = Math.max(0, this._remainingBlocks - removedBlocks);
      }
      this._rebuildMesh();
    }

    return {
      removedBlocks,
      collapsedBlocks,
      ...this.getIntegrity(),
      debrisCells,
    };
  }

  /**
   * Current structural integrity summary.
   * @returns {{ remainingBlocks: number, initialBlocks: number, remainingRatio: number, destroyed: boolean }}
   */
  getIntegrity() {
    const remainingRatio = this._initialBlocks > 0
      ? this._remainingBlocks / this._initialBlocks
      : 0;
    return {
      remainingBlocks: this._remainingBlocks,
      initialBlocks: this._initialBlocks,
      remainingRatio,
      destroyed: this._remainingBlocks === 0,
    };
  }

  /**
   * Losslessly restore the structure to its initial voxel state and clear any
   * sub-voxel carve overrides (`remainingRatio === 1`).
   * @returns {{ remainingBlocks: number, initialBlocks: number, remainingRatio: number, destroyed: boolean }}
   */
  restore() {
    if (this._disposed) return this.getIntegrity();
    this.grid.set(this._initialGrid);
    this.octree.clear();
    this._remainingBlocks = this._initialBlocks;
    this._rebuildMesh();
    return this.getIntegrity();
  }

  /**
   * Idempotently dispose geometry (and owned material if created internally).
   */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    try {
      this.mesh?.geometry?.dispose?.();
    } catch {
      // Ignore disposal errors in non-GPU environments.
    }
    if (this._ownsMaterial && this.material) {
      try {
        this.material.dispose?.();
      } catch {
        // Ignore disposal errors in non-GPU environments.
      }
    }
    this.octree.clear();
  }
}

/**
 * Build (or retrieve from cache) a greedy-meshed, AO-baked voxel entity geometry
 * matching Planet Eden's `createSurfaceInstancedMaterial` attribute contract.
 *
 * @param {string} kind One of `VOXEL_ENTITY_KINDS`
 * @param {number} [seed=1]
 * @returns {THREE.BufferGeometry}
 */
export function buildVoxelEntityGeometry(kind, seed = 1) {
  const normKind = _normalizeKind(kind);
  const normSeed = _normalizeSeed(seed);
  const cacheKey = `${normKind}:${normSeed}`;

  const cached = _entityGeometryCache.get(cacheKey);
  if (cached) return cached;

  const rng = _makeRng(_hashString(normKind) ^ Math.imul(normSeed + 1, 2654435761));
  const builder = ENTITY_BUILDERS[normKind];
  const geometry = builder(rng);

  _entityGeometryCache.set(cacheKey, geometry);
  return geometry;
}

/**
 * Idempotently dispose all cached voxel core geometries and clear the cache.
 */
export function disposeVoxelCoreCache() {
  for (const geom of _entityGeometryCache.values()) {
    try {
      geom.dispose();
    } catch {
      // Ignore disposal errors in non-GPU environments.
    }
  }
  _entityGeometryCache.clear();
}
