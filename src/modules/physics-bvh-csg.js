/**
 * EDEN // HYDRA — BVH Acceleration, CSG Blast Carving & Zero-GC Rigid Debris Physics
 * Built on `three-mesh-bvh` and `three-bvh-csg` (compatible with Three.js r187 `three/webgpu` alias).
 * Zero raw GLSL / ShaderMaterial; safe guards & deterministic resource disposal throughout.
 */

import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { Evaluator, Brush, SUBTRACTION, computeMeshVolume } from 'three-bvh-csg';

const DEFAULT_BVH_MAX_VERTICES = 250000;
const DEFAULT_CSG_MAX_VERTICES = 3200;

// Shared scratch math objects (zero-GC steady-state updates)
const _origin = new THREE.Vector3(0, 0, 0);
const _upRef = new THREE.Vector3(0, 1, 0);
const _tmpNormal = new THREE.Vector3();
const _tmpGrav = new THREE.Vector3();
const _tmpVt = new THREE.Vector3();
const _tmpSpin = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpSphere = new THREE.Sphere();
const _sharedEvaluator = new Evaluator();

function isValidTriangleGeometry(geom, maxVertices) {
  if (!geom || !geom.attributes) return false;
  const pos = geom.attributes.position;
  if (!pos || pos.isInterleavedBufferAttribute) return false;
  if (pos.itemSize < 3 || pos.count < 3 || pos.count > maxVertices) return false;
  if (geom.index) {
    if (geom.index.isInterleavedBufferAttribute) return false;
    if (geom.index.count < 3 || geom.index.count % 3 !== 0) return false;
  } else if (pos.count % 3 !== 0) {
    return false;
  }
  return true;
}

/**
 * Safely builds and caches `geom.boundsTree` using `three-mesh-bvh` `MeshBVH`.
 * Guards missing position attributes, non-triangle topology, interleaved buffers,
 * and oversized geometries.
 *
 * @param {THREE.BufferGeometry} geom
 * @param {object} [opts]
 * @param {number} [opts.maxVertices=250000]
 * @param {boolean} [opts.force=false]
 * @param {number} [opts.targetLeafSize]
 * @param {number} [opts.maxDepth]
 * @returns {MeshBVH|null}
 */
export function ensureBoundsTree(geom, opts = {}) {
  const maxVertices =
    typeof opts.maxVertices === 'number' && Number.isFinite(opts.maxVertices) && opts.maxVertices > 0
      ? Math.round(opts.maxVertices)
      : DEFAULT_BVH_MAX_VERTICES;

  if (!isValidTriangleGeometry(geom, maxVertices)) return null;
  if (geom.boundsTree && !opts.force) {
    return geom.boundsTree;
  }

  try {
    const bvhOpts = {};
    if (Number.isFinite(opts.targetLeafSize)) bvhOpts.targetLeafSize = opts.targetLeafSize;
    if (Number.isFinite(opts.maxDepth)) bvhOpts.maxDepth = opts.maxDepth;
    if (typeof opts.indirect === 'boolean') bvhOpts.indirect = opts.indirect;
    const tree = new MeshBVH(geom, bvhOpts);
    geom.boundsTree = tree;
    return tree;
  } catch {
    return null;
  }
}

/**
 * Clears cached `geom.boundsTree` safely.
 *
 * @param {THREE.BufferGeometry} geom
 * @returns {boolean} true if a boundsTree was present and cleared
 */
export function disposeBoundsTree(geom) {
  if (!geom || !('boundsTree' in geom) || !geom.boundsTree) return false;
  geom.boundsTree = null;
  return true;
}

/**
 * Performs BVH-accelerated raycasting against a mesh without mutating global prototypes.
 * Falls back cleanly to standard `mesh.raycast` on unsupported meshes or errors.
 *
 * @param {THREE.Raycaster} raycaster
 * @param {THREE.Mesh} mesh
 * @param {Array} [target=[]]
 * @returns {Array}
 */
export function raycastMeshAccelerated(raycaster, mesh, target = []) {
  if (!raycaster || !mesh) return target;

  const canAccelerate =
    mesh.isMesh &&
    !mesh.isInstancedMesh &&
    !mesh.isSkinnedMesh &&
    Boolean(mesh.geometry) &&
    Boolean(mesh.geometry.boundsTree || ensureBoundsTree(mesh.geometry));

  if (canAccelerate && typeof acceleratedRaycast === 'function') {
    try {
      acceleratedRaycast.call(mesh, raycaster, target);
      return target;
    } catch {
      // Fall through to standard raycast
    }
  }

  if (typeof mesh.raycast === 'function') {
    mesh.raycast(raycaster, target);
  }
  return target;
}

function safeMeshVolume(geom) {
  try {
    if (!geom?.attributes?.position || geom.attributes.position.count < 3) return 0;
    const v = computeMeshVolume(geom);
    return Number.isFinite(v) && v >= 0 ? v : 0;
  } catch {
    return 0;
  }
}

/**
 * Carves a spherical blast cavity out of `targetMesh.geometry` in its local space
 * using `three-bvh-csg` (`Evaluator`, `Brush`, `SUBTRACTION`).
 *
 * Strict guards:
 * - Non-instanced, non-skinned Mesh
 * - `position` and `normal` attributes present (non-interleaved, matching counts)
 * - Vertex count `<= 3200` (cannot be raised above 3200 unless explicitly passed lower)
 * - Valid finite `localCenter` and positive `radius`
 *
 * Always disposes intermediate Brush caches, cloned geometries, cutter geometries, and materials.
 *
 * @param {THREE.Mesh} targetMesh
 * @param {{x:number,y:number,z:number}} localCenter
 * @param {number} radius
 * @param {object} [opts]
 * @param {number} [opts.maxVertices=3200]
 * @param {number} [opts.widthSegments=12]
 * @param {number} [opts.heightSegments=8]
 * @param {boolean} [opts.useGroups=false]
 * @returns {{ ok: true, geometry: THREE.BufferGeometry, removedApprox: number } | null}
 */
export function carveBlastCavity(targetMesh, localCenter, radius, opts = {}) {
  if (!targetMesh || !targetMesh.isMesh || targetMesh.isInstancedMesh || targetMesh.isSkinnedMesh) {
    return null;
  }
  const srcGeom = targetMesh.geometry;
  const maxVerts = Math.min(
    DEFAULT_CSG_MAX_VERTICES,
    typeof opts.maxVertices === 'number' && Number.isFinite(opts.maxVertices) && opts.maxVertices > 0
      ? Math.round(opts.maxVertices)
      : DEFAULT_CSG_MAX_VERTICES,
  );
  if (!isValidTriangleGeometry(srcGeom, maxVerts)) return null;

  const pos = srcGeom.attributes.position;
  const norm = srcGeom.attributes.normal;
  if (!norm || norm.isInterleavedBufferAttribute || norm.itemSize < 3 || norm.count !== pos.count) {
    return null;
  }

  if (
    !localCenter ||
    !Number.isFinite(localCenter.x) ||
    !Number.isFinite(localCenter.y) ||
    !Number.isFinite(localCenter.z)
  ) {
    return null;
  }
  if (!Number.isFinite(radius) || radius <= 0.01 || radius > 1000) {
    return null;
  }

  // Quick-reject if cutter sphere does not touch target bounding box
  try {
    if (!srcGeom.boundingBox) srcGeom.computeBoundingBox();
    if (srcGeom.boundingBox) {
      _tmpBox.copy(srcGeom.boundingBox);
      _tmpSphere.center.set(localCenter.x, localCenter.y, localCenter.z);
      _tmpSphere.radius = radius;
      if (!_tmpBox.intersectsSphere(_tmpSphere)) {
        return null;
      }
    }
  } catch {
    // Proceed conservatively if bounds check fails
  }

  const widthSegments = Math.max(6, Math.min(20, Math.round(opts.widthSegments ?? 12)));
  const heightSegments = Math.max(4, Math.min(16, Math.round(opts.heightSegments ?? 8)));
  const uv = srcGeom.attributes.uv;
  const hasUv = Boolean(uv && !uv.isInterleavedBufferAttribute && uv.itemSize >= 2 && uv.count === pos.count);
  const colorAttr = srcGeom.attributes.color;
  const hasColor = Boolean(
    colorAttr &&
    !colorAttr.isInterleavedBufferAttribute &&
    (colorAttr.itemSize === 3 || colorAttr.itemSize === 4) &&
    colorAttr.count === pos.count,
  );

  let targetClone = null;
  let cutterGeom = null;
  let brushMat = null;
  let targetBrush = null;
  let cutterBrush = null;
  let resultBrush = null;
  let keepResultGeom = false;

  try {
    targetClone = srcGeom.clone();
    // Strip stale acceleration / topology caches from clone
    targetClone.boundsTree = null;
    targetClone.halfEdges = null;
    targetClone.groupIndices = null;

    cutterGeom = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
    if (hasColor) {
      const cItemSize = colorAttr.itemSize;
      const cVerts = cutterGeom.attributes.position.count;
      const cArr = new Float32Array(cVerts * cItemSize);
      const cr = Number.isFinite(opts.cavityColor?.r) ? opts.cavityColor.r : 0.24;
      const cg = Number.isFinite(opts.cavityColor?.g) ? opts.cavityColor.g : 0.21;
      const cb = Number.isFinite(opts.cavityColor?.b) ? opts.cavityColor.b : 0.19;
      for (let i = 0; i < cVerts; i++) {
        const o = i * cItemSize;
        cArr[o] = cr;
        cArr[o + 1] = cg;
        cArr[o + 2] = cb;
        if (cItemSize === 4) cArr[o + 3] = 1.0;
      }
      cutterGeom.setAttribute('color', new THREE.BufferAttribute(cArr, cItemSize));
    }
    brushMat = new THREE.MeshBasicMaterial();

    targetBrush = new Brush(targetClone, brushMat);
    targetBrush.position.set(0, 0, 0);
    targetBrush.rotation.set(0, 0, 0);
    targetBrush.scale.set(1, 1, 1);
    targetBrush.updateMatrixWorld(true);

    cutterBrush = new Brush(cutterGeom, brushMat);
    cutterBrush.position.set(localCenter.x, localCenter.y, localCenter.z);
    cutterBrush.updateMatrixWorld(true);

    const evalAttributes = ['position', 'normal'];
    if (hasUv) evalAttributes.push('uv');
    if (hasColor) evalAttributes.push('color');
    _sharedEvaluator.useGroups = Boolean(opts.useGroups);
    _sharedEvaluator.attributes = evalAttributes;

    const origVol = safeMeshVolume(targetClone);

    resultBrush = _sharedEvaluator.evaluate(targetBrush, cutterBrush, SUBTRACTION);
    const resultGeom = resultBrush?.geometry;
    if (!resultGeom || !resultGeom.attributes?.position || resultGeom.attributes.position.count < 3) {
      return null;
    }

    const rPos = resultGeom.attributes.position;
    if (resultGeom.index) {
      if (resultGeom.index.count < 3 || resultGeom.index.count % 3 !== 0) return null;
    } else if (rPos.count % 3 !== 0) {
      return null;
    }

    if (!resultGeom.attributes.normal || resultGeom.attributes.normal.count !== rPos.count) {
      resultGeom.computeVertexNormals();
    }
    resultGeom.computeBoundingBox();
    resultGeom.computeBoundingSphere();

    // Estimate removed volume (clamped finite non-negative value)
    const resVol = safeMeshVolume(resultGeom);
    const sphereVol = (4 / 3) * Math.PI * radius * radius * radius;
    const removedApprox =
      origVol > 0 && resVol >= 0 && origVol >= resVol
        ? Math.max(0, origVol - resVol)
        : Math.min(sphereVol, origVol > 0 ? origVol : sphereVol);

    // Detach CSG caches before returning geometry
    resultBrush.disposeCacheData();
    keepResultGeom = true;
    return {
      ok: true,
      geometry: resultGeom,
      removedApprox,
    };
  } catch {
    return null;
  } finally {
    if (targetBrush) {
      try { targetBrush.disposeCacheData(); } catch { /* ignore */ }
    }
    if (cutterBrush) {
      try { cutterBrush.disposeCacheData(); } catch { /* ignore */ }
    }
    if (resultBrush) {
      const rg = resultBrush.geometry;
      try { resultBrush.disposeCacheData(); } catch { /* ignore */ }
      if (!keepResultGeom && rg && rg !== targetClone && rg !== cutterGeom && typeof rg.dispose === 'function') {
        rg.dispose();
      }
    }
    if (targetClone && typeof targetClone.dispose === 'function') {
      targetClone.dispose();
    }
    if (cutterGeom && typeof cutterGeom.dispose === 'function') {
      cutterGeom.dispose();
    }
    if (brushMat && typeof brushMat.dispose === 'function') {
      brushMat.dispose();
    }
  }
}

/**
 * Lightweight, deterministic, zero-GC spherical-gravity rigid-body debris solver.
 * Supports radial planet gravity/terrain bounces, flat floor bounces, angular impulse/spin
 * damping, and automatic sleeping-body deactivation.
 */
export class RigidDebrisWorld {
  /**
   * @param {object} [opts]
   * @param {number} [opts.maxBodies=256]
   * @param {number} [opts.gravity=16.5]
   * @param {number} [opts.linearDamping=0.28]
   * @param {number} [opts.angularDamping=1.45]
   * @param {number} [opts.defaultRestitution=0.42]
   * @param {number} [opts.defaultFriction=0.72]
   * @param {number} [opts.sleepSpeedSq=0.05]
   * @param {number} [opts.sleepAngSpeedSq=0.08]
   * @param {number} [opts.sleepDelay=0.35]
   * @param {THREE.Vector3|null} [opts.planetCenter=null]
   */
  constructor({
    maxBodies = 256,
    gravity = 16.5,
    linearDamping = 0.28,
    angularDamping = 1.45,
    defaultRestitution = 0.42,
    defaultFriction = 0.72,
    sleepSpeedSq = 0.05,
    sleepAngSpeedSq = 0.08,
    sleepDelay = 0.35,
    planetCenter = null,
  } = {}) {
    this.maxBodies = Math.max(1, Math.round(maxBodies));
    this.gravity = Number.isFinite(gravity) ? gravity : 16.5;
    this.linearDamping = Number.isFinite(linearDamping) ? Math.max(0, linearDamping) : 0.28;
    this.angularDamping = Number.isFinite(angularDamping) ? Math.max(0, angularDamping) : 1.45;
    this.defaultRestitution = Number.isFinite(defaultRestitution)
      ? Math.max(0, Math.min(1, defaultRestitution))
      : 0.42;
    this.defaultFriction = Number.isFinite(defaultFriction)
      ? Math.max(0, Math.min(1, defaultFriction))
      : 0.72;
    this.sleepSpeedSq = Number.isFinite(sleepSpeedSq) ? Math.max(0, sleepSpeedSq) : 0.05;
    this.sleepAngSpeedSq = Number.isFinite(sleepAngSpeedSq) ? Math.max(0, sleepAngSpeedSq) : 0.08;
    this.sleepDelay = Number.isFinite(sleepDelay) ? Math.max(0.05, sleepDelay) : 0.35;
    this.planetCenter = new THREE.Vector3();
    if (planetCenter) {
      this.planetCenter.set(
        Number.isFinite(planetCenter.x) ? planetCenter.x : 0,
        Number.isFinite(planetCenter.y) ? planetCenter.y : 0,
        Number.isFinite(planetCenter.z) ? planetCenter.z : 0,
      );
    }

    this._slots = new Array(this.maxBodies);
    this._meshMap = new Map();
    for (let i = 0; i < this.maxBodies; i++) {
      this._slots[i] = {
        id: i,
        active: false,
        sleeping: false,
        sleepTimer: 0,
        mesh: null,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        radius: 0.25,
        restitution: this.defaultRestitution,
        friction: this.defaultFriction,
        gravityScale: 1,
        bounces: 0,
        syncToMesh: true,
        userData: null,
      };
    }
    this._freeCursor = 0;
    this._activeCount = 0; // Awake active bodies
    this._sleepingCount = 0; // Sleeping active bodies
    this._totalCount = 0;
  }

  /**
   * Registers a debris body into a pre-allocated slot.
   * Reuses the oldest slot only when full? No — returns `null` when pool is full
   * to remain deterministic and leak-free.
   *
   * @param {object} [opts]
   * @param {THREE.Object3D|null} [opts.mesh]
   * @param {THREE.Vector3|{x:number,y:number,z:number}} [opts.pos]
   * @param {THREE.Vector3|{x:number,y:number,z:number}} [opts.vel]
   * @param {THREE.Vector3|{x:number,y:number,z:number}} [opts.angVel]
   * @param {number} [opts.radius=0.25]
   * @param {number} [opts.restitution]
   * @param {number} [opts.friction]
   * @param {number} [opts.gravityScale=1]
   * @param {boolean} [opts.syncToMesh=true]
   * @param {*} [opts.userData=null]
   * @returns {object|null} The body slot handle, or `null` if pool is full
   */
  addBody(opts = {}) {
    let slot = null;
    for (let n = 0; n < this.maxBodies; n++) {
      const idx = (this._freeCursor + n) % this.maxBodies;
      if (!this._slots[idx].active) {
        slot = this._slots[idx];
        this._freeCursor = (idx + 1) % this.maxBodies;
        break;
      }
    }
    if (!slot) return null;

    const mesh = opts.mesh || null;
    slot.active = true;
    slot.sleeping = false;
    slot.sleepTimer = 0;
    slot.mesh = mesh;
    slot.syncToMesh = opts.syncToMesh !== false;
    slot.userData = opts.userData ?? null;
    slot.bounces = 0;

    if (opts.pos) {
      slot.pos.set(
        Number.isFinite(opts.pos.x) ? opts.pos.x : 0,
        Number.isFinite(opts.pos.y) ? opts.pos.y : 0,
        Number.isFinite(opts.pos.z) ? opts.pos.z : 0,
      );
    } else if (mesh?.position) {
      slot.pos.set(
        Number.isFinite(mesh.position.x) ? mesh.position.x : 0,
        Number.isFinite(mesh.position.y) ? mesh.position.y : 0,
        Number.isFinite(mesh.position.z) ? mesh.position.z : 0,
      );
    } else {
      slot.pos.set(0, 0, 0);
    }

    if (opts.vel) {
      slot.vel.set(
        Number.isFinite(opts.vel.x) ? opts.vel.x : 0,
        Number.isFinite(opts.vel.y) ? opts.vel.y : 0,
        Number.isFinite(opts.vel.z) ? opts.vel.z : 0,
      );
    } else {
      slot.vel.set(0, 0, 0);
    }

    if (opts.angVel) {
      slot.angVel.set(
        Number.isFinite(opts.angVel.x) ? opts.angVel.x : 0,
        Number.isFinite(opts.angVel.y) ? opts.angVel.y : 0,
        Number.isFinite(opts.angVel.z) ? opts.angVel.z : 0,
      );
    } else {
      slot.angVel.set(0, 0, 0);
    }

    slot.radius = Number.isFinite(opts.radius) && opts.radius >= 0 ? opts.radius : 0.25;
    slot.restitution = Number.isFinite(opts.restitution)
      ? Math.max(0, Math.min(1, opts.restitution))
      : this.defaultRestitution;
    slot.friction = Number.isFinite(opts.friction)
      ? Math.max(0, Math.min(1, opts.friction))
      : this.defaultFriction;
    slot.gravityScale = Number.isFinite(opts.gravityScale) ? opts.gravityScale : 1;

    if (mesh) this._meshMap.set(mesh, slot);
    this._activeCount++;
    this._totalCount++;
    return slot;
  }

  /**
   * Removes a body by handle object, numeric slot id, or associated mesh.
   *
   * @param {object|number} bodyOrIdOrMesh
   * @returns {boolean}
   */
  removeBody(bodyOrIdOrMesh) {
    if (bodyOrIdOrMesh === null || bodyOrIdOrMesh === undefined) return false;
    let slot = null;
    if (typeof bodyOrIdOrMesh === 'number') {
      const idx = Math.round(bodyOrIdOrMesh);
      if (idx >= 0 && idx < this.maxBodies) slot = this._slots[idx];
    } else if (typeof bodyOrIdOrMesh === 'object') {
      if (typeof bodyOrIdOrMesh.id === 'number' && this._slots[bodyOrIdOrMesh.id] === bodyOrIdOrMesh) {
        slot = bodyOrIdOrMesh;
      } else {
        slot = this._meshMap.get(bodyOrIdOrMesh) || null;
      }
    }
    if (!slot || !slot.active) return false;

    if (slot.sleeping) this._sleepingCount--;
    else this._activeCount--;
    this._totalCount--;

    if (slot.mesh) this._meshMap.delete(slot.mesh);
    slot.active = false;
    slot.sleeping = false;
    slot.sleepTimer = 0;
    slot.mesh = null;
    slot.userData = null;
    slot.bounces = 0;
    return true;
  }

  /**
   * Wakes a sleeping body (e.g., on explosion impulse or unfreeze).
   *
   * @param {object} slot
   * @returns {boolean}
   */
  wakeBody(slot) {
    if (!slot || !slot.active || !slot.sleeping) return false;
    slot.sleeping = false;
    slot.sleepTimer = 0;
    this._sleepingCount--;
    this._activeCount++;
    return true;
  }

  /**
   * Wakes all sleeping bodies.
   */
  wakeAll() {
    if (this._sleepingCount === 0) return;
    for (let i = 0; i < this.maxBodies; i++) {
      const s = this._slots[i];
      if (s.active && s.sleeping) {
        s.sleeping = false;
        s.sleepTimer = 0;
      }
    }
    this._activeCount = this._totalCount;
    this._sleepingCount = 0;
  }

  /**
   * Clears all active and sleeping bodies and releases mesh references.
   */
  clear() {
    this._meshMap.clear();
    for (let i = 0; i < this.maxBodies; i++) {
      const s = this._slots[i];
      s.active = false;
      s.sleeping = false;
      s.sleepTimer = 0;
      s.mesh = null;
      s.userData = null;
      s.bounces = 0;
    }
    this._freeCursor = 0;
    this._activeCount = 0;
    this._sleepingCount = 0;
    this._totalCount = 0;
  }

  /**
   * Returns number of awake (non-sleeping) active bodies.
   * @returns {number}
   */
  getActiveCount() {
    return this._activeCount;
  }

  /**
   * Returns number of sleeping bodies.
   * @returns {number}
   */
  getSleepingCount() {
    return this._sleepingCount;
  }

  /**
   * Returns total tracked bodies (awake + sleeping).
   * @returns {number}
   */
  getTotalCount() {
    return this._totalCount;
  }

  /**
   * Deterministic zero-GC fixed-clamped rigid-body integration step.
   *
   * @param {number} dt
   * @param {object} [env]
   * @param {number} [env.planetRadius=0] - When > 0, enables spherical gravity & terrain collision
   * @param {THREE.Vector3|{x:number,y:number,z:number}|null} [env.planetCenter=null]
   * @param {number|null} [env.floorY=null] - When finite (and planetRadius <= 0 or combined), enables flat floor bounce
   * @param {((outwardNormal: THREE.Vector3) => number)|null} [env.getSurfaceRadius=null]
   * @param {number|null} [env.gravity=null]
   */
  update(dt, { planetRadius = 0, planetCenter = null, floorY = null, getSurfaceRadius = null, gravity = null } = {}) {
    if (this._activeCount === 0) return;
    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.1);
    if (step <= 0) return;

    const usePlanet = Number.isFinite(planetRadius) && planetRadius > 0;
    const useFloor = floorY !== null && floorY !== undefined && Number.isFinite(floorY);
    const gMag = gravity !== null && Number.isFinite(gravity) ? gravity : this.gravity;
    const linDamp = Math.max(0, 1 - this.linearDamping * step);
    const angDamp = Math.max(0, 1 - this.angularDamping * step);

    if (usePlanet) {
      if (planetCenter) {
        _tmpCenter.set(
          Number.isFinite(planetCenter.x) ? planetCenter.x : 0,
          Number.isFinite(planetCenter.y) ? planetCenter.y : 0,
          Number.isFinite(planetCenter.z) ? planetCenter.z : 0,
        );
      } else {
        _tmpCenter.copy(this.planetCenter);
      }
    } else {
      _tmpCenter.copy(_origin);
    }

    const slots = this._slots;
    const maxB = this.maxBodies;
    const hasSurfaceFn = typeof getSurfaceRadius === 'function';

    for (let i = 0; i < maxB; i++) {
      const b = slots[i];
      if (!b.active || b.sleeping) continue;

      if (!Number.isFinite(b.pos.x) || !Number.isFinite(b.pos.y) || !Number.isFinite(b.pos.z)) {
        b.vel.set(0, 0, 0);
        b.angVel.set(0, 0, 0);
        continue;
      }
      if (!Number.isFinite(b.vel.x) || !Number.isFinite(b.vel.y) || !Number.isFinite(b.vel.z)) {
        b.vel.set(0, 0, 0);
      }
      if (!Number.isFinite(b.angVel.x) || !Number.isFinite(b.angVel.y) || !Number.isFinite(b.angVel.z)) {
        b.angVel.set(0, 0, 0);
      }

      // 1. Gravity direction
      if (usePlanet) {
        _tmpNormal.subVectors(b.pos, _tmpCenter);
        const dSq = _tmpNormal.lengthSq();
        if (Number.isFinite(dSq) && dSq > 1e-8) {
          _tmpNormal.multiplyScalar(1 / Math.sqrt(dSq));
        } else {
          _tmpNormal.copy(_upRef);
        }
        _tmpGrav.copy(_tmpNormal).negate();
      } else {
        _tmpGrav.set(0, -1, 0);
      }

      // 2. Integrate linear velocity & damping
      b.vel.addScaledVector(_tmpGrav, gMag * b.gravityScale * step);
      b.vel.multiplyScalar(linDamp);

      // 3. Integrate position
      b.pos.addScaledVector(b.vel, step);

      // 4. Integrate angular velocity & damping
      if (b.syncToMesh && b.mesh?.rotation) {
        b.mesh.rotation.x += b.angVel.x * step;
        b.mesh.rotation.y += b.angVel.y * step;
        b.mesh.rotation.z += b.angVel.z * step;
      }
      b.angVel.multiplyScalar(angDamp);

      // 5. Collision & restitution bounce
      let grounded = false;

      if (usePlanet) {
        _tmpNormal.subVectors(b.pos, _tmpCenter);
        const dist = _tmpNormal.length();
        if (Number.isFinite(dist) && dist > 1e-6) {
          _tmpNormal.multiplyScalar(1 / dist);
        } else {
          _tmpNormal.copy(_upRef);
        }
        const rawSurfR = hasSurfaceFn ? Number(getSurfaceRadius(_tmpNormal)) : planetRadius;
        const surfR = Number.isFinite(rawSurfR) && rawSurfR > 0 ? rawSurfR : planetRadius;
        const minDist = surfR + b.radius;
        if (!Number.isFinite(dist) || dist <= minDist + 1e-3) {
          grounded = true;
          if (!Number.isFinite(dist) || dist < minDist) {
            b.pos.copy(_tmpCenter).addScaledVector(_tmpNormal, minDist);
          }
          const vn = b.vel.dot(_tmpNormal);
          if (Number.isFinite(vn) && vn < 0) {
            _tmpVt.copy(b.vel).addScaledVector(_tmpNormal, -vn);
            const bounceVn = Math.abs(vn) < 0.35 ? 0 : -vn * b.restitution;
            if (bounceVn > 0) b.bounces++;
            _tmpVt.multiplyScalar(b.friction);
            b.vel.copy(_tmpVt).addScaledVector(_tmpNormal, bounceVn);

            // Tangential bounce impulse induces deterministic tumble spin
            _tmpSpin.crossVectors(_tmpNormal, _tmpVt);
            b.angVel.addScaledVector(_tmpSpin, 0.32 / Math.max(0.15, b.radius));
          }
        }
      }

      if (useFloor) {
        const minY = floorY + b.radius;
        if (b.pos.y <= minY + 1e-3) {
          grounded = true;
          if (b.pos.y < minY) {
            b.pos.y = minY;
          }
          const vn = b.vel.y;
          if (vn < 0) {
            const bounceVn = Math.abs(vn) < 0.35 ? 0 : -vn * b.restitution;
            if (bounceVn > 0) b.bounces++;
            b.vel.x *= b.friction;
            b.vel.z *= b.friction;
            b.vel.y = bounceVn;

            _tmpVt.set(b.vel.x, 0, b.vel.z);
            _tmpSpin.crossVectors(_upRef, _tmpVt);
            b.angVel.addScaledVector(_tmpSpin, 0.32 / Math.max(0.15, b.radius));
          }
        }
      }

      // 6. Sync position back to mesh
      if (
        b.syncToMesh &&
        b.mesh?.position &&
        Number.isFinite(b.pos.x) &&
        Number.isFinite(b.pos.y) &&
        Number.isFinite(b.pos.z)
      ) {
        b.mesh.position.copy(b.pos);
      }

      // 7. Sleep deactivation
      if (
        grounded &&
        b.vel.lengthSq() <= this.sleepSpeedSq &&
        b.angVel.lengthSq() <= this.sleepAngSpeedSq
      ) {
        b.sleepTimer += step;
        if (b.sleepTimer >= this.sleepDelay) {
          b.sleeping = true;
          b.vel.set(0, 0, 0);
          b.angVel.set(0, 0, 0);
          this._activeCount--;
          this._sleepingCount++;
        }
      } else {
        b.sleepTimer = 0;
      }
    }
  }
}
