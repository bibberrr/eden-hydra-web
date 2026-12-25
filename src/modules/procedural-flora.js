/**
 * Procedural Flora Facade — delegates all tree archetypes to EDEN // HYDRA's
 * unified greedy-meshed Core Voxel Engine (`./voxel-world-core.js`).
 *
 * Output geometries match `createSurfaceInstancedMaterial`:
 * - Non-indexed `THREE.BufferGeometry` from `three/webgpu`
 * - Attributes: `position` (vec3), `normal` (vec3), `color` (vec3, AO-baked),
 *   `aCanopy` (float, 1 on leaves)
 * - Normalized height ~1.25 units, rooted at `y = 0`, strictly finite bounds
 * - Triangle budget: <= 900 tris/tree
 */

import { buildVoxelEntityGeometry, disposeVoxelCoreCache } from './voxel-world-core.js';

const SUPPORTED_KINDS = Object.freeze(['rainforest', 'oak', 'pine', 'savanna']);

function _normalizeTreeKind(kind) {
  if (typeof kind !== 'string') return 'oak';
  const k = kind.trim().toLowerCase();
  return SUPPORTED_KINDS.includes(k) ? k : 'oak';
}

/**
 * List all supported procedural biome tree archetypes.
 * @returns {string[]}
 */
export function listProceduralTreeKinds() {
  return [...SUPPORTED_KINDS];
}

/**
 * Build (or retrieve from cache) a greedy-meshed, AO-baked voxel tree
 * `BufferGeometry` normalized to height ~1.25 and rooted at y = 0.
 *
 * @param {'rainforest'|'oak'|'pine'|'savanna'} kind
 * @param {number} [seed=1]
 * @returns {import('three/webgpu').BufferGeometry}
 */
export function buildProceduralTreeGeometry(kind, seed = 1) {
  return buildVoxelEntityGeometry(_normalizeTreeKind(kind), seed);
}

/**
 * Dispose all cached procedural flora / voxel core geometries.
 */
export function disposeProceduralFloraCache() {
  disposeVoxelCoreCache();
}
