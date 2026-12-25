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

/** All 21 unified voxel entity kinds in Planet Eden. */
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
    const rawH = Math.max(EPS, maxY - minY);
    const scale = targetHeight > 0 ? targetHeight / rawH : 1;
    const cx = centerXZ ? (minX + maxX) * 0.5 : 0;
    const cy = centerY ? (minY + maxY) * 0.5 : rootAtZero ? minY : 0;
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

function _buildBldHut() {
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

  return _finalizeVoxelAsset(s, { targetHeight: 1.55, name: 'VoxelBld_hut' });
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

  return _finalizeVoxelAsset(s, { targetHeight: 1.15, name: 'VoxelBld_farm' });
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

  return _finalizeVoxelAsset(s, { targetHeight: 1.4, name: 'VoxelBld_storage' });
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

  return _finalizeVoxelAsset(s, { targetHeight: 1.75, name: 'VoxelBld_workshop' });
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

  return _finalizeVoxelAsset(s, { targetHeight: 1.9, name: 'VoxelBld_barracks' });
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
});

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
