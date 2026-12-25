/* EDEN // HYDRA v6.3.0 — AI Portals Voxel Engine & Universal Mesh Shatter Voxelizer
   (Three.js r170 ESM · WebGL2 · MIT clean-room)
   Provides Slot 8 Voxel Multi-Tool across all 477 AI Portals:
   - Sparse 32^3 (0.25m) greedy-meshed volumes with 4-level AO & live Hydra o0 Shader Blocks
   - 30Hz WASM 3D Falling-Sand, Fluids, Lava+Water->Obsidian+Steam, Fire, Plasma & 3D Cyclic CA
   - Single-draw-call 48^3 GLSL 300 es DDA Holograms
   - Universal In-Game Mesh Voxelizer & Shatter Destruction sampling authentic mesh RGB colors
   - WASM AABB-Sweep Player Collision with automatic 1-voxel stair climbing
   - Scene-disposal-safe per-world RAM persistence, 32-step Undo/Redo, .VOX & .GLB I/O */

import * as THREE from "three";
import {
  VOXEL_MATS,
  MAT_RESISTANCE,
  getMatResistance,
  BLUEPRINT_PREFIX,
  BlueprintCodec,
  stepCaReactionsPass,
  VoxCodec,
  GlbVoxelExporter,
  buildBuiltinVoxelStamp,
  buildVoxelChunkGeometry,
  computeVoxelLightBfs,
  findFloatingVoxelIslands,
  greedyMeshBinary,
  downsampleVoxelGrid,
  SubVoxelGrid,
  massConservingCollapse,
  createVoxelSurfaceMaterial,
  getDummyBlackTexture,
  getSharedVoxelKernel,
  getSharedVoxelStorage,
  getSharedVoxelAudio,
} from "./voxel-core.js";
import { VoxelDdaVolume } from "./voxel-dda.js";

function detectQuest3() {
  if (typeof window === "undefined") return false;
  try {
    if (new URLSearchParams(window.location.search).get("quest3") === "1") return true;
  } catch {}
  try {
    if (window.parent && window.parent !== window) {
      if (new URLSearchParams(window.parent.location.search).get("quest3") === "1") return true;
    }
  } catch {}
  return /OculusBrowser|Quest/i.test((typeof navigator !== "undefined" && navigator.userAgent) || "");
}

function isNonTargetMesh(obj, voxelRoot) {
  if (!obj || !obj.isMesh || !obj.visible) return true;
  let cur = obj;
  while (cur) {
    if (cur === voxelRoot || !cur.visible) return true;
    const ud = cur.userData;
    if (ud && (ud.noCollide || ud.isPortal || ud.isHud || ud.isEnergyFloor || ud.isVoxel || ud.orbDef)) {
      return true;
    }
    const nm = (cur.name || "").toLowerCase();
    if (
      nm.startsWith("__eden") ||
      nm.startsWith("eden-xr") ||
      nm.startsWith("eden-fps-viewmodel") ||
      nm.startsWith("eden-portal") ||
      nm.startsWith("eden-energy-floor") ||
      nm.includes("skybox") ||
      nm.includes("skydome") ||
      nm.includes("kitsky") ||
      nm.includes("cloud") ||
      nm.includes("viewmodel") ||
      nm.includes("starfield") ||
      nm.includes("halo")
    ) {
      return true;
    }
    cur = cur.parent;
  }
  const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
  if (mat) {
    if (mat.blending === THREE.AdditiveBlending) return true;
    if (mat.depthWrite === false && !mat.transparent) return true;
    if (mat.side === THREE.BackSide && obj.geometry?.boundingSphere?.radius > 100) return true;
  }
  return false;
}

function isTerrainLikeMesh(mesh, bvhKind = 0) {
  if (bvhKind === 1 || bvhKind === 3) return true;
  const nm = (mesh?.name || "").toLowerCase();
  if (!nm) return false;
  return (
    nm.includes("terrain") ||
    nm.includes("ground") ||
    nm.includes("floor") ||
    nm.includes("ocean") ||
    nm.includes("water") ||
    nm.includes("sea") ||
    nm.includes("lake") ||
    nm.includes("land") ||
    nm.includes("island") ||
    nm.includes("promenade") ||
    nm.includes("walkway")
  );
}

function computeMeshWorldRadius(mesh) {
  if (!mesh || !mesh.geometry) return 0;
  try {
    mesh.updateMatrixWorld(true);
    const geo = mesh.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    if (!geo.boundingSphere) return 0;
    const e = mesh.matrixWorld.elements;
    const sx = Math.hypot(e[0], e[1], e[2]);
    const sy = Math.hypot(e[4], e[5], e[6]);
    const sz = Math.hypot(e[8], e[9], e[10]);
    return geo.boundingSphere.radius * Math.max(sx, sy, sz);
  } catch {
    return 0;
  }
}

function extractColorFromUniforms(mat) {
  const u = mat?.uniforms;
  if (!u || typeof u !== "object") return null;
  const keys = ["uColor", "uTip", "uCream", "uBaseColor", "uWallA", "uTint", "uRoof", "uBark", "uCol", "uTop", "uAccent"];
  for (const k of keys) {
    const val = u[k]?.value;
    if (!val) continue;
    if (val.isColor) return [val.r, val.g, val.b];
    if (val.isVector3) return [Math.min(1, Math.max(0, val.x)), Math.min(1, Math.max(0, val.y)), Math.min(1, Math.max(0, val.z))];
    if (Array.isArray(val) && val.length >= 3 && Number.isFinite(val[0])) {
      return [Math.min(1, Math.max(0, val[0])), Math.min(1, Math.max(0, val[1])), Math.min(1, Math.max(0, val[2]))];
    }
  }
  return null;
}

function sampleMeshRgb(mesh, vertexIndex = 0, instanceId = -1) {
  if (!mesh) return [0.39, 0.72, 0.85];
  const geo = mesh.geometry;
  const colAttr = geo?.attributes?.color;
  if (colAttr && colAttr.count > 0) {
    const vi = Math.max(0, Math.min(colAttr.count - 1, vertexIndex | 0));
    const r = colAttr.getX(vi);
    const g = colAttr.getY(vi);
    const b = colAttr.getZ(vi);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) && r + g + b > 0.02) {
      return [Math.min(1, Math.max(0, r)), Math.min(1, Math.max(0, g)), Math.min(1, Math.max(0, b))];
    }
  }
  if (mesh.isInstancedMesh && mesh.instanceColor && instanceId >= 0 && instanceId < mesh.instanceColor.count) {
    const c = new THREE.Color();
    mesh.getColorAt(instanceId, c);
    if (c.r + c.g + c.b > 0.02) return [c.r, c.g, c.b];
  }
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (mat) {
    if (mat.color?.isColor) {
      const c = mat.color;
      if (c.r + c.g + c.b > 0.02) return [c.r, c.g, c.b];
    }
    if (mat.emissive?.isColor && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.08) {
      return [mat.emissive.r, mat.emissive.g, mat.emissive.b];
    }
    const uRgb = extractColorFromUniforms(mat);
    if (uRgb) return uRgb;
  }
  const fallbackMat = VOXEL_MATS[9];
  return [fallbackMat.rgb[0], fallbackMat.rgb[1], fallbackMat.rgb[2]];
}

export class VoxelPortalsManager {
  constructor(engine) {
    this.engine = engine;
    this.kernel = getSharedVoxelKernel();
    this.storage = getSharedVoxelStorage();
    this.audio = getSharedVoxelAudio();
    this.isQuest3 = detectQuest3();

    this.root = new THREE.Group();
    this.root.name = "EdenPortalsVoxelRoot";

    this.volSize = 32;
    this.voxelSize = 0.25;
    this.volumes = [];
    this.maxVolumes = 4;

    this.ddaVolumes = [];
    this.maxDdaVolumes = 2;

    this.currentWorldId = null;
    this.currentScene = null;
    this._worldStore = new Map();

    // Shared PBR+AO+Hydra+Clipping+Fog materials (never disposed on world swap!)
    this.hydraTex = null;
    this.opaqueMat = createVoxelSurfaceMaterial(false, null);
    this.transMat = createVoxelSurfaceMaterial(true, null);

    // Live Shatter / Debris Micro-Voxel Shards (1 InstancedMesh draw-call)
    this.maxShards = this.isQuest3 ? 384 : 1024;
    this.debrisList = [];
    const shardGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const shardMat = new THREE.MeshStandardMaterial({
      roughness: 0.36,
      metalness: 0.20,
    });
    this.debrisMesh = new THREE.InstancedMesh(shardGeo, shardMat, this.maxShards);
    this.debrisMesh.name = "EdenPortalsVoxelDebris";
    // Pre-seed instanceColor immediately so Three.js r170 binds instanceColor attribute before first render!
    this.debrisMesh.setColorAt(0, new THREE.Color(0xffffff));
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.debrisMesh.count = 0;
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.userData.noCollide = true;
    this.debrisMesh.userData.isVoxel = true;
    this.root.add(this.debrisMesh);

    // Brush preview hologram
    const prevGeo = new THREE.SphereGeometry(1, 14, 10);
    const prevMat = new THREE.MeshBasicMaterial({
      color: 0x24f2da,
      wireframe: true,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.previewMesh = new THREE.Mesh(prevGeo, prevMat);
    this.previewMesh.name = "EdenPortalsVoxelPreview";
    this.previewMesh.visible = false;
    this.previewMesh.userData.noCollide = true;
    this.root.add(this.previewMesh);
    this._previewSuppressed = false;
    this._previewRadius = 0.85;

    // Ghost-Slot Kit Mode preview (BRICKVERSE MIT pattern) — child of previewMesh so portal renders hide it automatically
    this._kitGhostEnabled = false;
    this._activeMode = "build";
    this._activeStampId = "citadel";
    this._kitGhostCacheKey = "";
    this._kitGhostDims = [1, 1, 1];
    this._lastAutoImportedHash = "";

    this.kitGhostGroup = new THREE.Group();
    this.kitGhostGroup.name = "EdenPortalsKitGhost";
    this.kitGhostGroup.visible = false;
    this.kitGhostGroup.userData.noCollide = true;
    const ghostBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const ghostFillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ghostEdgesGeo = new THREE.EdgesGeometry(ghostBoxGeo);
    const ghostEdgesMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const ghostFloorGeo = new THREE.PlaneGeometry(1, 1, 4, 4);
    const ghostFloorMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this._kitGhostBox = new THREE.Mesh(ghostBoxGeo, ghostFillMat);
    this._kitGhostEdges = new THREE.LineSegments(ghostEdgesGeo, ghostEdgesMat);
    this._kitGhostFloor = new THREE.Mesh(ghostFloorGeo, ghostFloorMat);
    this._kitGhostFloor.rotation.x = -Math.PI * 0.5;
    this._kitGhostFloor.position.y = -0.49;
    this.kitGhostGroup.add(this._kitGhostBox, this._kitGhostEdges, this._kitGhostFloor);
    this.previewMesh.add(this.kitGhostGroup);

    this._simAccum = 0;
    this._simTick = 0;
    this._totalVoxels = 0;
    this._craterCount = 0;
    this._lastReactions = 0;
    this._shatteredCount = 0;
    this._collapsedVoxelCount = 0;
    this._lastLightMax = 0;
    this._lastCollapseMs = 0;
    this._lastCollapse = null;
    this._lastReductionRatio = 0;
    this._lodSamples = { x2: 0, x4: 0 };
    this._lightBfsScratch = new Int32Array(this.volSize * this.volSize * this.volSize);
    this._shatteredMeshes = [];
    this._hiddenMeshes = this._shatteredMeshes;
    this._shatteredMeshSet = new Set();
    this._customStamp = null;

    // Scratch math objects
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._v4 = new THREE.Vector3();
    this._m1 = new THREE.Matrix4();
    this._q1 = new THREE.Quaternion();
    this._s1 = new THREE.Vector3(1, 1, 1);
    this._c1 = new THREE.Color();
    this._ray = new THREE.Raycaster();
    this._padded18 = new Uint8Array(18 * 18 * 18);
    this._lastPlayerPos = new THREE.Vector3();
    this._hasLastPlayerPos = false;

    // Boot Rust WASM kernel immediately
    void this.kernel.ensureReady("./wasm/voxel-core.wasm");
  }

  setHydraCanvas(canvas) {
    if (!canvas) {
      this._hydraEnabled = false;
      this.opaqueMat.uniforms.uHasHydra.value = 0.0;
      this.transMat.uniforms.uHasHydra.value = 0.0;
      for (const d of this.ddaVolumes) d.dda.setHydraTexture(null);
      return;
    }
    this._hydraEnabled = true;
    if (this.hydraTex && this.hydraTex.image === canvas) {
      this.opaqueMat.uniforms.uHydraTex.value = this.hydraTex;
      this.opaqueMat.uniforms.uHasHydra.value = 1.0;
      this.transMat.uniforms.uHydraTex.value = this.hydraTex;
      this.transMat.uniforms.uHasHydra.value = 1.0;
      for (const d of this.ddaVolumes) d.dda.setHydraTexture(this.hydraTex);
      return;
    }
    if (this.hydraTex) {
      try {
        this.hydraTex.dispose();
      } catch {}
    }
    this.hydraTex = new THREE.CanvasTexture(canvas);
    this.hydraTex.minFilter = THREE.LinearFilter;
    this.hydraTex.magFilter = THREE.LinearFilter;
    this.hydraTex.wrapS = THREE.RepeatWrapping;
    this.hydraTex.wrapT = THREE.RepeatWrapping;
    this.hydraTex.colorSpace = THREE.SRGBColorSpace;
    this.hydraTex.userData = { sharedVoxelTex: true };
    this.opaqueMat.uniforms.uHydraTex.value = this.hydraTex;
    this.opaqueMat.uniforms.uHasHydra.value = 1.0;
    this.transMat.uniforms.uHydraTex.value = this.hydraTex;
    this.transMat.uniforms.uHasHydra.value = 1.0;
    for (const d of this.ddaVolumes) d.dda.setHydraTexture(this.hydraTex);
  }

  getHydraTexture() {
    return this.hydraTex || null;
  }

  setPreviewVisible(vis) {
    this._previewSuppressed = !vis;
    if (!vis && this.previewMesh) this.previewMesh.visible = false;
    if (!vis && this.kitGhostGroup) this.kitGhostGroup.visible = false;
  }

  setKitGhostEnabled(on) {
    this._kitGhostEnabled = !!on;
    if (!this._kitGhostEnabled && this.kitGhostGroup) {
      this.kitGhostGroup.visible = false;
      if (this.previewMesh?.material) this.previewMesh.material.visible = true;
    }
    return this._kitGhostEnabled;
  }

  setToolPreviewStyle(spec = {}) {
    if (spec.colorHex && this.previewMesh?.material?.color) {
      try {
        this.previewMesh.material.color.set(spec.colorHex);
      } catch {}
    }
    if (spec.colorHex && this._kitGhostEdges?.material?.color) {
      try {
        this._kitGhostEdges.material.color.set(spec.colorHex);
        this._kitGhostBox?.material?.color?.set(spec.colorHex);
        this._kitGhostFloor?.material?.color?.set(spec.colorHex);
      } catch {}
    }
    if (Number.isFinite(Number(spec.radius))) {
      this._previewRadius = Math.max(0.25, Math.min(3.0, Number(spec.radius)));
    }
    if (spec.mode) {
      const m = String(spec.mode).toLowerCase();
      this._activeMode = m;
      if (m === "stamp") this._kitGhostEnabled = true;
    }
    if (spec.stampId) {
      this._activeStampId = String(spec.stampId);
      this._kitGhostCacheKey = "";
    }
  }

  // ---------- World Lifecycle (Scene-Disposal-Safe Detach/Reattach + Per-World RAM Persistence) ----------
  detachFromScene() {
    if (this.root.parent) this.root.parent.remove(this.root);
  }

  attachToScene(scene, worldId = null) {
    // 1. Persist outgoing world's edits in RAM before switching worlds
    if (this.currentWorldId && this.currentWorldId !== worldId) {
      if (this.volumes.length > 0 || this.ddaVolumes.length > 0) {
        this._worldStore.set(this.currentWorldId, this.captureSnapshot());
      } else {
        this._worldStore.delete(this.currentWorldId);
      }
    }

    // 2. Detach shared root synchronously BEFORE outgoing scene enters Engine._trash!
    if (this.root.parent && this.root.parent !== scene) {
      this.root.parent.remove(this.root);
    }

    // 3. Clear active per-world chunk geometries & DDA volumes (never disposing shared mats/debris/preview)
    if (this.currentWorldId !== worldId) {
      this._clearActiveGeometryOnly();
      this.storage.clearHistory();
      this._shatteredMeshes = [];
      this._hiddenMeshes = this._shatteredMeshes;
      this._shatteredMeshSet.clear();
      this._hasLastPlayerPos = false;
    }

    this.currentWorldId = worldId || null;
    this.currentScene = scene || null;

    if (scene && this.root.parent !== scene) {
      scene.add(this.root);
    }

    // 4. Restore previously saved voxels for this world if present
    if (worldId && this._worldStore.has(worldId) && this.volumes.length === 0 && this.ddaVolumes.length === 0) {
      this.restoreSnapshot(this._worldStore.get(worldId), true);
    }

    // 5. Safe auto-import shareable #build=v1: blueprint from URL hash (once per unique hash)
    if (typeof window !== "undefined") {
      try {
        const hash = window.location?.hash || "";
        if (hash.startsWith(BLUEPRINT_PREFIX) && hash !== this._lastAutoImportedHash) {
          this._lastAutoImportedHash = hash;
          this.importBlueprintCode(hash);
        }
      } catch {}
    }
  }

  _clearActiveGeometryOnly() {
    while (this.volumes.length) this._disposeVolume(this.volumes.pop());
    while (this.ddaVolumes.length) {
      const old = this.ddaVolumes.shift();
      this.root.remove(old.group);
      old.dda.dispose();
    }
    if (this.kitGhostGroup) this.kitGhostGroup.visible = false;
    if (this.previewMesh?.material) this.previewMesh.material.visible = true;
    this.debrisList = [];
    this.debrisMesh.count = 0;
    this._totalVoxels = 0;
    this._craterCount = 0;
    this._lastReactions = 0;
    this._shatteredCount = 0;
    this._collapsedVoxelCount = 0;
    this._lastLightMax = 0;
    this._lastCollapseMs = 0;
    this._lastCollapse = null;
    this._lastReductionRatio = 0;
    this._lodSamples = { x2: 0, x4: 0 };
  }

  _disposeVolume(vol) {
    if (!vol) return;
    for (const entry of vol.chunkMeshes.values()) {
      if (entry.opaque) {
        vol.group.remove(entry.opaque);
        entry.opaque.geometry.dispose();
      }
      if (entry.trans) {
        vol.group.remove(entry.trans);
        entry.trans.geometry.dispose();
      }
    }
    vol.chunkMeshes.clear();
    this.root.remove(vol.group);
  }

  // ---------- Sparse Cartesian 32^3 Volume Management ----------
  _findOrCreateVolume(worldPos) {
    const N = this.volSize;
    const vs = this.voxelSize;
    const halfW = N * vs * 0.5; // 4.0m
    for (const vol of this.volumes) {
      const dx = Math.abs(worldPos.x - vol.center.x);
      const dy = Math.abs(worldPos.y - vol.center.y);
      const dz = Math.abs(worldPos.z - vol.center.z);
      if (dx < halfW - 1.1 && dy < halfW - 1.1 && dz < halfW - 1.1) return vol;
    }
    if (this.volumes.length >= this.maxVolumes) {
      this._disposeVolume(this.volumes.shift());
    }
    const cx = Math.round(worldPos.x / vs) * vs;
    const cy = Math.round(worldPos.y / vs) * vs;
    const cz = Math.round(worldPos.z / vs) * vs;
    const center = new THREE.Vector3(cx, cy, cz);
    const originX = cx - halfW;
    const originY = cy - halfW;
    const originZ = cz - halfW;

    const group = new THREE.Group();
    group.name = `EdenPortalsVoxelVol_${this.volumes.length}`;
    group.userData.isVoxel = true;
    this.root.add(group);

    const vol = {
      id: `pvol_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      group,
      center,
      originX,
      originY,
      originZ,
      grid: new Uint8Array(N * N * N),
      lightGrid: new Uint8Array(N * N * N),
      subVoxels: new SubVoxelGrid(N, N, N),
      lightDirty: true,
      lastLightMax: 0,
      caMode: 0,
      simActive: false,
      dirtySubChunks: new Set(),
      chunkMeshes: new Map(),
    };
    this.volumes.push(vol);
    return vol;
  }

  _worldToGrid(vol, worldPos) {
    return {
      gx: Math.floor((worldPos.x - vol.originX) / this.voxelSize),
      gy: Math.floor((worldPos.y - vol.originY) / this.voxelSize),
      gz: Math.floor((worldPos.z - vol.originZ) / this.voxelSize),
    };
  }

  _ensureVolumeLight(vol) {
    if (!vol) return null;
    const N = this.volSize;
    const total = N * N * N;
    if (!(vol.lightGrid instanceof Uint8Array) || vol.lightGrid.length < total) {
      vol.lightGrid = new Uint8Array(total);
      vol.lightDirty = true;
    }
    if (!vol.lightDirty) return vol.lightGrid;
    if (!(this._lightBfsScratch instanceof Int32Array) || this._lightBfsScratch.length < total) {
      this._lightBfsScratch = new Int32Array(total);
    }
    computeVoxelLightBfs(vol.grid, N, N, N, vol.lightGrid, this._lightBfsScratch);
    let maxL = 0;
    const lg = vol.lightGrid;
    for (let i = 0; i < total; i++) {
      if (lg[i] > maxL) {
        maxL = lg[i];
        if (maxL === 15) break;
      }
    }
    vol.lastLightMax = maxL;
    vol.lightDirty = false;
    let globalMax = 0;
    for (const v of this.volumes) {
      if ((v.lastLightMax || 0) > globalMax) globalMax = v.lastLightMax;
    }
    this._lastLightMax = globalMax;
    return vol.lightGrid;
  }

  _markAllSubChunksDirty(vol) {
    if (!vol) return;
    vol.lightDirty = true;
    for (let cy = 0; cy < 2; cy++)
      for (let cz = 0; cz < 2; cz++)
        for (let cx = 0; cx < 2; cx++) vol.dirtySubChunks.add(`${cx},${cy},${cz}`);
  }

  _markDirtyAround(vol, gx, gy, gz) {
    vol.lightDirty = true;
    const sx = Math.max(0, Math.min(1, gx >> 4));
    const sy = Math.max(0, Math.min(1, gy >> 4));
    const sz = Math.max(0, Math.min(1, gz >> 4));
    vol.dirtySubChunks.add(`${sx},${sy},${sz}`);
    if ((gx & 15) === 0 && sx > 0) vol.dirtySubChunks.add(`${sx - 1},${sy},${sz}`);
    if ((gx & 15) === 15 && sx < 1) vol.dirtySubChunks.add(`${sx + 1},${sy},${sz}`);
    if ((gy & 15) === 0 && sy > 0) vol.dirtySubChunks.add(`${sx},${sy - 1},${sz}`);
    if ((gy & 15) === 15 && sy < 1) vol.dirtySubChunks.add(`${sx},${sy + 1},${sz}`);
    if ((gz & 15) === 0 && sz > 0) vol.dirtySubChunks.add(`${sx},${sy},${sz - 1}`);
    if ((gz & 15) === 15 && sz < 1) vol.dirtySubChunks.add(`${sx},${sy},${sz + 1}`);
  }

  _rebuildSubChunk(vol, key) {
    const [cx, cy, cz] = key.split(",").map(Number);
    const N = this.volSize;
    const g = vol.grid;
    const p18 = this._padded18;
    p18.fill(0);
    const bx = cx * 16;
    const by = cy * 16;
    const bz = cz * 16;

    let nonEmpty = 0;
    for (let ly = 0; ly < 18; ly++) {
      const gy = by + ly - 1;
      for (let lz = 0; lz < 18; lz++) {
        const gz = bz + lz - 1;
        for (let lx = 0; lx < 18; lx++) {
          const gx = bx + lx - 1;
          let m = 0;
          if (gx >= 0 && gy >= 0 && gz >= 0 && gx < N && gy < N && gz < N) {
            m = g[(gy * N + gz) * N + gx];
          }
          p18[(ly * 18 + lz) * 18 + lx] = m;
          if (m > 0 && lx >= 1 && lx <= 16 && ly >= 1 && ly <= 16 && lz >= 1 && lz <= 16) {
            nonEmpty++;
          }
        }
      }
    }

    const old = vol.chunkMeshes.get(key);
    if (old) {
      if (old.opaque) {
        vol.group.remove(old.opaque);
        old.opaque.geometry.dispose();
      }
      if (old.trans) {
        vol.group.remove(old.trans);
        old.trans.geometry.dispose();
      }
      vol.chunkMeshes.delete(key);
    }
    if (!nonEmpty) return;

    const lightGrid = this._ensureVolumeLight(vol);
    const ox = vol.originX + bx * this.voxelSize;
    const oy = vol.originY + by * this.voxelSize;
    const oz = vol.originZ + bz * this.voxelSize;

    const opData = this.kernel.greedyMeshSync(p18, this.voxelSize, ox, oy, oz, false);
    const trData = this.kernel.greedyMeshSync(p18, this.voxelSize, ox, oy, oz, true);
    const entry = { opaque: null, trans: null };

    if (opData) {
      const geo = buildVoxelChunkGeometry(
        opData,
        null,
        lightGrid,
        N,
        N,
        N,
        vol.originX,
        vol.originY,
        vol.originZ,
        this.voxelSize,
      );
      if (geo) {
        const m = new THREE.Mesh(geo, this.opaqueMat.mat);
        m.castShadow = true;
        m.receiveShadow = true;
        m.name = `EdenPortalsVoxelChunk_Op_${key}`;
        m.userData.isVoxel = true;
        vol.group.add(m);
        entry.opaque = m;
      }
    }
    if (trData) {
      const geo = buildVoxelChunkGeometry(
        trData,
        null,
        lightGrid,
        N,
        N,
        N,
        vol.originX,
        vol.originY,
        vol.originZ,
        this.voxelSize,
      );
      if (geo) {
        const m = new THREE.Mesh(geo, this.transMat.mat);
        m.receiveShadow = true;
        m.renderOrder = 14;
        m.name = `EdenPortalsVoxelChunk_Tr_${key}`;
        m.userData.isVoxel = true;
        vol.group.add(m);
        entry.trans = m;
      }
    }
    if (entry.opaque || entry.trans) vol.chunkMeshes.set(key, entry);
  }

  _flushDirtyVolumes(maxChunksPerCall = 8) {
    let built = 0;
    for (const vol of this.volumes) {
      for (const key of Array.from(vol.dirtySubChunks)) {
        this._rebuildSubChunk(vol, key);
        vol.dirtySubChunks.delete(key);
        built++;
        if (built >= maxChunksPerCall) return;
      }
    }
  }

  _recountVoxels() {
    let total = 0;
    for (const vol of this.volumes) {
      const g = vol.grid;
      for (let i = 0; i < g.length; i++) if (g[i] > 0) total++;
    }
    this._totalVoxels = total;
  }

  // ---------- Exact Voxel Volume Raycast (Amanatides-Woo DDA in CPU) ----------
  raycastVoxels(origin, dir, maxDist = 28) {
    if (this.volumes.length === 0) return null;
    const N = this.volSize;
    const vs = this.voxelSize;
    const span = N * vs;
    const dx = Math.abs(dir.x) < 1e-6 ? (dir.x < 0 ? -1e-6 : 1e-6) : dir.x;
    const dy = Math.abs(dir.y) < 1e-6 ? (dir.y < 0 ? -1e-6 : 1e-6) : dir.y;
    const dz = Math.abs(dir.z) < 1e-6 ? (dir.z < 0 ? -1e-6 : 1e-6) : dir.z;
    const invX = 1 / dx;
    const invY = 1 / dy;
    const invZ = 1 / dz;

    let bestHit = null;
    let bestDist = maxDist;

    for (const vol of this.volumes) {
      const t0x = (vol.originX - origin.x) * invX;
      const t1x = (vol.originX + span - origin.x) * invX;
      const t0y = (vol.originY - origin.y) * invY;
      const t1y = (vol.originY + span - origin.y) * invY;
      const t0z = (vol.originZ - origin.z) * invZ;
      const t1z = (vol.originZ + span - origin.z) * invZ;
      const tmin = Math.max(Math.min(t0x, t1x), Math.min(t0y, t1y), Math.min(t0z, t1z));
      const tmax = Math.min(Math.max(t0x, t1x), Math.max(t0y, t1y), Math.max(t0z, t1z));
      if (tmax < 0 || tmin > tmax || tmin > bestDist) continue;

      const tStart = Math.max(0.02, tmin);
      const sx = (origin.x + dx * tStart - vol.originX) / vs;
      const sy = (origin.y + dy * tStart - vol.originY) / vs;
      const sz = (origin.z + dz * tStart - vol.originZ) / vs;
      let gx = Math.max(0, Math.min(N - 1, Math.floor(sx)));
      let gy = Math.max(0, Math.min(N - 1, Math.floor(sy)));
      let gz = Math.max(0, Math.min(N - 1, Math.floor(sz)));

      const stepX = dx > 0 ? 1 : -1;
      const stepY = dy > 0 ? 1 : -1;
      const stepZ = dz > 0 ? 1 : -1;
      const tDeltaX = Math.abs(vs * invX);
      const tDeltaY = Math.abs(vs * invY);
      const tDeltaZ = Math.abs(vs * invZ);
      let tMaxX = tStart + ((dx > 0 ? gx + 1 - sx : sx - gx) * vs) * Math.abs(invX);
      let tMaxY = tStart + ((dy > 0 ? gy + 1 - sy : sy - gy) * vs) * Math.abs(invY);
      let tMaxZ = tStart + ((dz > 0 ? gz + 1 - sz : sz - gz) * vs) * Math.abs(invZ);

      let nx = 0;
      let ny = 1;
      let nz = 0;
      let curT = tStart;
      const g = vol.grid;

      for (let step = 0; step < 96; step++) {
        if (gx < 0 || gy < 0 || gz < 0 || gx >= N || gy >= N || gz >= N || curT > bestDist) break;
        const matId = g[(gy * N + gz) * N + gx];
        if (matId > 0) {
          bestDist = curT;
          bestHit = {
            hitType: "voxel",
            dist: curT,
            point: new THREE.Vector3(origin.x + dir.x * curT, origin.y + dir.y * curT, origin.z + dir.z * curT),
            normal: new THREE.Vector3(nx, ny, nz),
            matId,
            vol,
            gx,
            gy,
            gz,
          };
          break;
        }
        if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
          curT = tMaxX;
          tMaxX += tDeltaX;
          gx += stepX;
          nx = -stepX;
          ny = 0;
          nz = 0;
        } else if (tMaxY <= tMaxZ) {
          curT = tMaxY;
          tMaxY += tDeltaY;
          gy += stepY;
          nx = 0;
          ny = -stepY;
          nz = 0;
        } else {
          curT = tMaxZ;
          tMaxZ += tDeltaZ;
          gz += stepZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      }
    }
    return bestHit;
  }

  _getAimRay() {
    const xr = this.engine?._xrHook;
    if (xr?.isVrActive?.()) {
      const vrHand = xr.getVrHandInput?.();
      if (vrHand?.vrRightPos && vrHand?.vrRightDir && vrHand.vrRightDir.lengthSq() > 0.01) {
        return {
          origin: vrHand.vrRightPos.clone(),
          dir: vrHand.vrRightDir.clone().normalize(),
        };
      }
    }
    const cam = this.engine?.camera;
    const origin = cam ? cam.position.clone() : new THREE.Vector3(0, 1.65, 0);
    const dir = this.engine?._getAimDirection
      ? this.engine._getAimDirection()
      : new THREE.Vector3(0, 0, -1).applyQuaternion(cam?.quaternion || new THREE.Quaternion()).normalize();
    return { origin, dir };
  }

  _raycastCombined(maxDist = 28, includeWorldMeshFallback = true) {
    const { origin, dir } = this._getAimRay();
    let best = null;

    // 1. Voxel DDA hit
    const vHit = this.raycastVoxels(origin, dir, maxDist);
    if (vHit) best = vHit;

    // 2. Triangle-BVH hit
    const bvh = this.engine?.fpsRig?.getBvh?.();
    if (bvh && bvh.triCount > 0) {
      const bHit = bvh.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, best ? best.dist : maxDist);
      if (bHit && (!best || bHit.dist < best.dist)) {
        best = {
          hitType: "bvh",
          dist: bHit.dist,
          point: new THREE.Vector3(bHit.x, bHit.y, bHit.z),
          normal: new THREE.Vector3(bHit.nx, bHit.ny, bHit.nz).normalize(),
          kind: bHit.kind,
          meshId: bHit.meshId,
          meshInfo: bHit.meshInfo,
          mesh: bHit.meshInfo?.mesh || null,
          bvh,
        };
      }
    }

    // 3. Fallback THREE.Raycaster for compact props when BVH didn't hit (skip massive >24k-vert meshes handled by BVH!)
    if (includeWorldMeshFallback && (!best || best.hitType !== "bvh") && this.currentScene) {
      const candidates = [];
      this.currentScene.traverse((obj) => {
        if (isNonTargetMesh(obj, this.root)) return;
        const vCnt = obj.geometry?.attributes?.position?.count || 0;
        if (vCnt > 24000) return;
        candidates.push(obj);
      });
      if (candidates.length > 0) {
        this._ray.set(origin, dir);
        this._ray.near = 0.2;
        this._ray.far = best ? best.dist : maxDist;
        const hits = this._ray.intersectObjects(candidates, false);
        if (hits.length > 0) {
          const h = hits[0];
          const n = h.face?.normal
            ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize()
            : dir.clone().negate();
          if (n.dot(dir) > 0) n.negate();
          best = {
            hitType: "mesh",
            dist: h.distance,
            point: h.point.clone(),
            normal: n,
            kind: isTerrainLikeMesh(h.object) ? 1 : 0,
            mesh: h.object,
            face: h.face || null,
            instanceId: h.instanceId ?? -1,
          };
        }
      }
    }

    if (!best) {
      return {
        hitType: "air",
        dist: 5.5,
        point: origin.clone().addScaledVector(dir, 5.5),
        normal: dir.clone().negate(),
        origin,
        dir,
      };
    }
    best.origin = origin;
    best.dir = dir;
    return best;
  }

  // ---------- Undo / Redo Snapshot Helpers ----------
  captureSnapshot() {
    return {
      worldId: this.currentWorldId,
      craterCount: this._craterCount,
      shatteredCount: this._shatteredCount,
      volumes: this.volumes.map((v) => ({
        center: [v.center.x, v.center.y, v.center.z],
        caMode: v.caMode,
        simActive: v.simActive,
        rle: Array.from(this.kernel.rleEncode(v.grid)),
      })),
      ddaVolumes: this.ddaVolumes.map((d) => ({
        pos: [d.group.position.x, d.group.position.y, d.group.position.z],
        sz: d.sz,
        extent: d.dda.worldExtent,
        rle: Array.from(this.kernel.rleEncode(d.grid)),
      })),
      voxelCount: this._totalVoxels,
    };
  }

  restoreSnapshot(snap, skipRestoreHidden = false) {
    if (!snap) return false;
    this._clearActiveGeometryOnly();
    this._craterCount = Number(snap.craterCount) || 0;
    if (Number.isFinite(snap.shatteredCount)) {
      this._shatteredCount = snap.shatteredCount;
    }
    if (!skipRestoreHidden) {
      this._restoreShatteredMeshes();
    }

    const N = this.volSize;
    if (Array.isArray(snap.volumes)) {
      for (const sv of snap.volumes) {
        const pos = new THREE.Vector3(sv.center[0], sv.center[1], sv.center[2]);
        const vol = this._findOrCreateVolume(pos);
        const dec = this.kernel.rleDecode(new Uint8Array(sv.rle), N * N * N);
        vol.grid.set(dec);
        vol.caMode = sv.caMode || 0;
        vol.simActive = !!sv.simActive;
        for (let cy = 0; cy < 2; cy++)
          for (let cz = 0; cz < 2; cz++)
            for (let cx = 0; cx < 2; cx++) vol.dirtySubChunks.add(`${cx},${cy},${cz}`);
      }
      this._flushDirtyVolumes(32);
      this._recountVoxels();
    }

    if (Array.isArray(snap.ddaVolumes)) {
      for (const sd of snap.ddaVolumes) {
        if (this.ddaVolumes.length >= this.maxDdaVolumes) break;
        const sz = sd.sz || 48;
        const extent = sd.extent || 2.8;
        const dda = new VoxelDdaVolume(sz, extent, { isQuest3: this.isQuest3, hydraTex: this.hydraTex });
        const grid = this.kernel.rleDecode(new Uint8Array(sd.rle), sz * sz * sz);
        dda.uploadGrid(grid);
        const group = new THREE.Group();
        group.position.set(sd.pos[0], sd.pos[1], sd.pos[2]);
        group.userData.noCollide = true;
        group.userData.isVoxel = true;
        group.add(dda.mesh);
        this.root.add(group);
        this.ddaVolumes.push({ group, dda, grid, sz, tick: 0 });
      }
    }
    return true;
  }

  _restoreShatteredMeshes() {
    let restored = 0;
    const seen = new Set();
    const activeBvh = this.engine?.fpsRig?.getBvh?.() || null;
    for (const rec of this._shatteredMeshes) {
      const mesh = rec?.mesh;
      if (!mesh || seen.has(mesh)) continue;
      seen.add(mesh);

      const bvh = rec.bvh || activeBvh;
      if (bvh?.meshTable) {
        const idx = Number.isInteger(rec.meshId) ? rec.meshId : -1;
        if (idx >= 0 && bvh.meshTable[idx]?.mesh === mesh) {
          bvh.meshTable[idx].hidden = false;
        } else {
          for (let i = 0; i < bvh.meshTable.length; i++) {
            if (bvh.meshTable[i]?.mesh === mesh) {
              bvh.meshTable[i].hidden = false;
              break;
            }
          }
        }
      }
      mesh.visible = rec.wasVisible !== undefined ? !!rec.wasVisible : true;
      restored++;
    }
    this._shatteredMeshes.length = 0;
    this._hiddenMeshes = this._shatteredMeshes;
    this._shatteredMeshSet.clear();
    this._shatteredCount = 0;
    this.debrisList.length = 0;
    if (this.debrisMesh) this.debrisMesh.count = 0;
    return restored;
  }

  restoreShatteredMeshes() {
    return this._restoreShatteredMeshes();
  }

  undo() {
    const prev = this.storage.popUndo(this.captureSnapshot());
    if (!prev) return false;
    return this.restoreSnapshot(prev, false);
  }

  redo() {
    const next = this.storage.popRedo(this.captureSnapshot());
    if (!next) return false;
    return this.restoreSnapshot(next, true);
  }

  clearAll() {
    this._clearActiveGeometryOnly();
    this._restoreShatteredMeshes();
    this._shatteredCount = 0;
    this._collapsedVoxelCount = 0;
    this._lastLightMax = 0;
    this.storage.clearHistory();
    if (this.currentWorldId) this._worldStore.delete(this.currentWorldId);
  }

  setCustomStamp(voxObj) {
    this._customStamp = voxObj || null;
    this._kitGhostCacheKey = "";
    return this._customStamp;
  }

  // ---------- Unified Slot 8 Dispatch (Primary & Secondary) ----------
  fireAction(opts = {}) {
    const mode = String(opts.mode || "build").toLowerCase();
    this._activeMode = mode;
    if (opts.stampId) {
      this._activeStampId = String(opts.stampId);
      this._kitGhostCacheKey = "";
    }
    if (mode === "stamp") this._kitGhostEnabled = true;
    const secondary = !!opts.secondary;
    const matId = Number.isFinite(Number(opts.matId)) ? Math.max(1, Math.min(14, Number(opts.matId) | 0)) : 9;
    const brush = String(opts.brush || "sphere").toLowerCase();
    const radius = Math.max(0.25, Math.min(2.8, Number(opts.radius) || 0.85));

    this.engine?.exosuitRig?.triggerVoxelToolFire?.(opts.colorHex);
    this.engine?.fpsRig?.triggerRecoil?.(mode === "crater" || mode === "shatter" ? 0.052 : 0.032);

    if (mode === "crater") {
      return this._doCrater(radius, opts);
    }
    if (mode === "build") {
      return this._doBuild(secondary ? 0 : matId, brush, radius, { ...opts, isCarve: secondary });
    }
    if (mode === "sand") {
      const simMat = secondary
        ? 4
        : [3, 4, 5, 6, 14].includes(matId)
          ? matId
          : 3;
      return this._doSand(simMat, radius, opts);
    }
    if (mode === "ca") {
      const style = secondary ? "dda" : opts.caStyle || opts.style || "ca";
      return this._doCaOrMarkov(style, opts);
    }
    if (mode === "shatter") {
      return this._doShatter(opts);
    }
    if (mode === "stamp") {
      return this._doStamp(opts.stampId || "citadel", opts);
    }
    return this._doBuild(matId, brush, radius, opts);
  }

  fireSecondary(opts = {}) {
    const mode = String(opts.mode || "build").toLowerCase();
    if (mode === "build") {
      return this.fireAction({ ...opts, mode: "build", secondary: true });
    }
    if (mode === "sand") {
      return this.fireAction({ ...opts, mode: "sand", secondary: true });
    }
    if (mode === "ca") {
      return this.fireAction({ ...opts, mode: "ca", caStyle: "dda", secondary: true });
    }
    return this.fireAction({ ...opts, mode: "crater", secondary: true });
  }

  // ---------- 1. CRATER / CARVE ----------
  _doCrater(radiusM = 1.4, opts = {}) {
    if (!opts.skipUndo) this.storage.pushUndo(this.captureSnapshot());
    const hit = this._raycastCombined(28, true);
    const hadExisting = this.volumes.some((v) => v.center.distanceTo(hit.point) < 3.5);
    const vol = this._findOrCreateVolume(hit.point);
    const { gx: cx, gy: cy, gz: cz } = this._worldToGrid(vol, hit.point);
    const N = this.volSize;
    const rVox = Math.max(2, Math.min(10, Math.round(radiusM / this.voxelSize)));
    const r2 = rVox * rVox;
    const rimR2 = (rVox + 1) * (rVox + 1);
    const g = vol.grid;
    const blastPower = Number.isFinite(Number(opts.blastPower))
      ? Number(opts.blastPower)
      : (opts.plasma ? 1.25 : 0.92);

    let carved = 0;
    let survived = 0;
    for (let dy = -rVox - 1; dy <= rVox + 1; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= N) continue;
      for (let dz = -rVox - 1; dz <= rVox + 1; dz++) {
        const z = cz + dz;
        if (z < 0 || z >= N) continue;
        for (let dx = -rVox - 1; dx <= rVox + 1; dx++) {
          const x = cx + dx;
          if (x < 0 || x >= N) continue;
          const d2 = dx * dx + dy * dy + dz * dz;
          const idx = (y * N + z) * N + x;
          if (d2 <= r2) {
            const existingMat = g[idx];
            if (existingMat > 0) {
              const normDist = Math.sqrt(d2) / Math.max(1, rVox);
              const res = getMatResistance(existingMat);
              const effectiveEnergy = (1 - normDist * 0.68) * blastPower;
              if (normDist >= 0.45 && effectiveEnergy < res) {
                survived++;
                continue;
              }
              carved++;
            }
            g[idx] = d2 >= r2 - 2 && opts.lavaRim ? 5 : 0;
            if (opts.lavaRim) vol.simActive = true;
            this._markDirtyAround(vol, x, y, z);
          } else if (!hadExisting && d2 <= rimR2 && dy <= 0) {
            // Sculpt charred crater rim bowl on solid world surfaces
            g[idx] = opts.lavaRim ? 8 : (x + z) & 1 ? 8 : 1;
            this._markDirtyAround(vol, x, y, z);
          }
        }
      }
    }

    // Phase 2: Structural Disconnect / Floating Voxel Collapse (throttled & capped)
    let collapsed = 0;
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (carved > 0 && (opts.forceCollapse || nowMs - this._lastCollapseMs >= 40)) {
      this._lastCollapseMs = nowMs;
      const maxDetached = this.isQuest3 ? 96 : 192;
      const islands = findFloatingVoxelIslands(g, N, N, N, maxDetached);
      const vs = this.voxelSize;
      const floorY = vol.originY + 0.09;
      for (let ii = 0; ii < islands.length; ii++) {
        const vList = islands[ii].voxels;
        for (let vi = 0; vi < vList.length; vi++) {
          const vx = vList[vi];
          g[vx.index] = 0;
          this._markDirtyAround(vol, vx.x, vx.y, vx.z);
          if (this.debrisList.length >= this.maxShards) this.debrisList.shift();
          const def = VOXEL_MATS[vx.mat] || VOXEL_MATS[1];
          const shade = 0.85 + Math.random() * 0.25;
          this.debrisList.push({
            pos: new THREE.Vector3(
              vol.originX + (vx.x + 0.5) * vs,
              vol.originY + (vx.y + 0.5) * vs,
              vol.originZ + (vx.z + 0.5) * vs,
            ),
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 1.4,
              -0.35 - Math.random() * 0.65,
              (Math.random() - 0.5) * 1.4,
            ),
            rot: new THREE.Vector3(Math.random() * 0.5, Math.random() * 0.5, Math.random() * 0.5),
            rVel: new THREE.Vector3((Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 4.5),
            scale: Math.max(0.7, vs / 0.18),
            rgb: [
              Math.min(1, def.rgb[0] * shade),
              Math.min(1, def.rgb[1] * shade),
              Math.min(1, def.rgb[2] * shade),
            ],
            age: 0,
            maxAge: 6.5 + Math.random() * 3.0,
            floorY,
            isCollapsed: true,
          });
          collapsed++;
          this._collapsedVoxelCount++;
        }
      }
    }

    this._craterCount++;
    const shardRgb = hit.mesh ? sampleMeshRgb(hit.mesh, 0, hit.instanceId) : VOXEL_MATS[opts.plasma ? 14 : 1].rgb;
    this.spawnShards(hit.point, hit.normal, opts.plasma ? 84 : 48, shardRgb, opts.plasma ? 1.45 : 1.0);
    this._flushDirtyVolumes(16);
    this._recountVoxels();
    this.engine?.fpsRig?.addTrauma?.(opts.plasma ? 0.36 : 0.2);
    this.audio.play(opts.plasma ? "plasma" : "crater");
    return {
      mode: "crater",
      carved,
      survived,
      collapsed,
      collapsedVoxelCount: this._collapsedVoxelCount,
      craterCount: this._craterCount,
      debrisCount: this.debrisList.length,
    };
  }

  // ---------- 2. BUILD / SCULPT ----------
  _doBuild(matId = 9, brush = "sphere", radiusM = 0.85, opts = {}) {
    if (!opts.skipUndo) this.storage.pushUndo(this.captureSnapshot());
    const hit = this._raycastCombined(28, true);
    const placePos = hit.point.clone();
    if (matId > 0 && hit.hitType !== "air") {
      placePos.addScaledVector(hit.normal, 0.22);
    }
    const vol = this._findOrCreateVolume(placePos);
    const { gx: cx, gy: cy, gz: cz } = this._worldToGrid(vol, placePos);
    const N = this.volSize;
    const rVox = Math.max(1, Math.min(8, Math.round(radiusM / this.voxelSize)));
    const r2 = rVox * rVox;
    const g = vol.grid;
    const m = Math.max(0, Math.min(14, matId | 0));
    let placed = 0;

    if (brush === "smooth" && opts.isCarve) {
      // Smooth pass: erode isolated protruding voxels
      const copy = g.slice();
      for (let dy = -rVox; dy <= rVox; dy++) {
        const y = cy + dy;
        if (y < 1 || y >= N - 1) continue;
        for (let dz = -rVox; dz <= rVox; dz++) {
          const z = cz + dz;
          if (z < 1 || z >= N - 1) continue;
          for (let dx = -rVox; dx <= rVox; dx++) {
            const x = cx + dx;
            if (x < 1 || x >= N - 1) continue;
            if (dx * dx + dy * dy + dz * dz > r2) continue;
            const idx = (y * N + z) * N + x;
            let solidN = 0;
            if (copy[idx + 1] > 0) solidN++;
            if (copy[idx - 1] > 0) solidN++;
            if (copy[idx + N] > 0) solidN++;
            if (copy[idx - N] > 0) solidN++;
            if (copy[idx + N * N] > 0) solidN++;
            if (copy[idx - N * N] > 0) solidN++;
            if (copy[idx] > 0 && solidN <= 2) {
              g[idx] = 0;
              this._markDirtyAround(vol, x, y, z);
              placed++;
            }
          }
        }
      }
    } else {
      for (let dy = -rVox; dy <= rVox; dy++) {
        const y = cy + dy;
        if (y < 0 || y >= N) continue;
        for (let dz = -rVox; dz <= rVox; dz++) {
          const z = cz + dz;
          if (z < 0 || z >= N) continue;
          for (let dx = -rVox; dx <= rVox; dx++) {
            const x = cx + dx;
            if (x < 0 || x >= N) continue;
            let inside = false;
            if (brush === "cube") inside = true;
            else if (brush === "cylinder") inside = dx * dx + dz * dz <= r2;
            else if (brush === "smooth") inside = dx * dx + dy * dy + dz * dz <= r2 && dy <= 0;
            else inside = dx * dx + dy * dy + dz * dz <= r2;
            if (inside) {
              g[(y * N + z) * N + x] = m;
              this._markDirtyAround(vol, x, y, z);
              placed++;
            }
          }
        }
      }
    }

    if (m === 3 || m === 4 || m === 5 || m === 6 || m === 7 || m === 14) {
      vol.simActive = true;
    }
    if (m === 14 && opts.autoDetonate) {
      this._doCrater(radiusM * 2.1, { plasma: true, lavaRim: true, skipUndo: true });
    }
    this._flushDirtyVolumes(12);
    this._recountVoxels();
    this.audio.play(m === 3 || m === 4 ? "hiss" : "build");
    return { mode: "build", placed, matId: m, brush, voxelCount: this._totalVoxels };
  }

  // ---------- 3. FALLING-SAND & FLUIDS EMITTER ----------
  _doSand(matId = 3, radiusM = 0.85, opts = {}) {
    if (!opts.skipUndo) this.storage.pushUndo(this.captureSnapshot());
    const hit = this._raycastCombined(28, true);
    const emitPos = hit.point.clone();
    emitPos.y += 0.45;
    const vol = this._findOrCreateVolume(emitPos);
    const { gx: cx, gy: cy, gz: cz } = this._worldToGrid(vol, emitPos);
    const N = this.volSize;
    const rVox = Math.max(1, Math.min(5, Math.round(radiusM / this.voxelSize)));
    const r2 = rVox * rVox;
    const g = vol.grid;
    let emitted = 0;

    // Ensure a catch basin floor near bottom of volume if empty so sand piles visibly
    const floorY = Math.max(1, cy - 6);
    for (let dz = -rVox - 2; dz <= rVox + 2; dz++) {
      for (let dx = -rVox - 2; dx <= rVox + 2; dx++) {
        const fx = cx + dx;
        const fz = cz + dz;
        if (fx >= 0 && fz >= 0 && fx < N && fz < N && dx * dx + dz * dz <= (rVox + 2) * (rVox + 2)) {
          const fi = (floorY * N + fz) * N + fx;
          if (g[fi] === 0) {
            g[fi] = 8;
            this._markDirtyAround(vol, fx, floorY, fz);
          }
        }
      }
    }

    for (let dy = -rVox; dy <= rVox; dy++) {
      const y = cy + dy;
      if (y <= floorY || y >= N) continue;
      for (let dz = -rVox; dz <= rVox; dz++) {
        const z = cz + dz;
        if (z < 0 || z >= N) continue;
        for (let dx = -rVox; dx <= rVox; dx++) {
          const x = cx + dx;
          if (x < 0 || x >= N) continue;
          if (dx * dx + dy * dy + dz * dz <= r2) {
            g[(y * N + z) * N + x] = matId;
            this._markDirtyAround(vol, x, y, z);
            emitted++;
          }
        }
      }
    }
    vol.simActive = true;
    this._flushDirtyVolumes(12);
    this._recountVoxels();
    this.audio.play("hiss");
    return { mode: "sand", emitted, matId, simActive: true, voxelCount: this._totalVoxels };
  }

  // ---------- 4. 3D CYCLIC CA, MARKOVJUNIOR & 48^3 DDA HOLOGRAM ----------
  _doCaOrMarkov(style = "ca", opts = {}) {
    if (!opts.skipUndo) this.storage.pushUndo(this.captureSnapshot());
    const hit = this._raycastCombined(28, true);

    if (style === "dda") {
      return this.spawnDdaHologram(hit.point, opts);
    }

    const vol = this._findOrCreateVolume(hit.point);
    const N = this.volSize;
    const g = vol.grid;

    if (style === "cathedral" || style === "terrarium" || style === "spire") {
      const styleId = style === "cathedral" ? 0 : style === "terrarium" ? 1 : 3;
      const seed = Number(opts.seed) || ((Date.now() & 0xffff) || 1337);
      const res = this.kernel.markovGenerateSync(N, N, N, seed, styleId, 420);
      for (let i = 0; i < g.length; i++) {
        if (res.data[i] > 0) g[i] = res.data[i];
      }
      this._markAllSubChunksDirty(vol);
      vol.simActive = true;
      this._flushDirtyVolumes(16);
      this._recountVoxels();
      this.audio.play("stamp");
      return { mode: "ca", style, placed: res.placed, voxelCount: this._totalVoxels };
    }

    const { gx: cx, gy: cy, gz: cz } = this._worldToGrid(vol, hit.point);
    let seeded = 0;
    for (let dy = -2; dy <= 3; dy++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          const z = cz + dz;
          if (x > 1 && y > 1 && z > 1 && x < N - 2 && y < N - 2 && z < N - 2) {
            if (dx * dx + dy * dy + dz * dz <= 5) {
              g[(y * N + z) * N + x] = (dx + dy + dz) & 1 ? 9 : 13;
              this._markDirtyAround(vol, x, y, z);
              seeded++;
            }
          }
        }
      }
    }
    vol.caMode = opts.caMode || 1;
    vol.simActive = true;
    this._flushDirtyVolumes(12);
    this._recountVoxels();
    this.audio.play("stamp");
    return { mode: "ca", style: "ca", seeded, caMode: vol.caMode, voxelCount: this._totalVoxels };
  }

  spawnDdaHologram(worldPos, opts = {}) {
    while (this.ddaVolumes.length >= this.maxDdaVolumes) {
      const old = this.ddaVolumes.shift();
      this.root.remove(old.group);
      old.dda.dispose();
    }
    const sz = 48;
    const extent = Number(opts.extent) || 2.8;
    const dda = new VoxelDdaVolume(sz, extent, { isQuest3: this.isQuest3, hydraTex: this.hydraTex });
    const seed = Number(opts.seed) || 4242;
    const gen = this.kernel.markovGenerateSync(sz, sz, sz, seed, 3, 580);
    dda.uploadGrid(gen.data);

    const group = new THREE.Group();
    group.name = `EdenPortalsDdaHolder_${this.ddaVolumes.length}`;
    group.position.copy(worldPos);
    group.position.y += extent * 0.52;
    group.userData.noCollide = true;
    group.userData.isVoxel = true;
    group.add(dda.mesh);
    this.root.add(group);
    this.ddaVolumes.push({ group, dda, grid: gen.data, sz, tick: 0 });
    this.audio.play("stamp");
    return { mode: "ca", style: "dda", size: sz, placed: gen.placed, ddaCount: this.ddaVolumes.length };
  }

  // ---------- 5. UNIVERSAL IN-GAME MESH VOXELIZER & SHATTER DESTRUCTION (ALL 477 WORLDS) ----------
  _doShatter(opts = {}) {
    if (!opts.skipUndo) this.storage.pushUndo(this.captureSnapshot());
    const hit = opts.hit || this._raycastCombined(Math.max(28, Number(opts.maxDist) || 28), true);
    const qStr = String(opts.quality || this.engine?.qualitySetting || "auto").toLowerCase();
    const maxPerHit =
      this.isQuest3 || qStr === "medium"
        ? 64
        : qStr === "low" || qStr === "ultra-low"
          ? 48
          : 96;

    // Case A: Shatter an active voxel structure directly!
    if (hit.hitType === "voxel" && hit.vol) {
      const vol = hit.vol;
      const N = this.volSize;
      const g = vol.grid;
      const rVox = 4;
      const r2 = rVox * rVox;
      let broken = 0;
      for (let dy = -rVox; dy <= rVox; dy++) {
        const y = hit.gy + dy;
        if (y < 0 || y >= N) continue;
        for (let dz = -rVox; dz <= rVox; dz++) {
          const z = hit.gz + dz;
          if (z < 0 || z >= N) continue;
          for (let dx = -rVox; dx <= rVox; dx++) {
            const x = hit.gx + dx;
            if (x < 0 || x >= N) continue;
            if (dx * dx + dy * dy + dz * dz <= r2) {
              const ii = (y * N + z) * N + x;
              const m = g[ii];
              if (m > 0) {
                g[ii] = 0;
                this._markDirtyAround(vol, x, y, z);
                if (broken < maxPerHit) {
                  const wp = new THREE.Vector3(
                    vol.originX + (x + 0.5) * this.voxelSize,
                    vol.originY + (y + 0.5) * this.voxelSize,
                    vol.originZ + (z + 0.5) * this.voxelSize,
                  );
                  const rgb = (VOXEL_MATS[m] || VOXEL_MATS[9]).rgb;
                  this._pushSingleShard(wp, hit.normal, rgb, 1.15);
                }
                broken++;
              }
            }
          }
        }
      }
      this._shatteredCount++;
      this._flushDirtyVolumes(12);
      this._recountVoxels();
      this.engine?.fpsRig?.addTrauma?.(0.28);
      this.audio.play("shatter");
      return {
        mode: "shatter",
        shattered: true,
        hitVoxel: true,
        broken,
        shatteredCount: this._shatteredCount,
        debrisCount: this.debrisList.length,
      };
    }

    // Case B: Shatter a real 3D mesh of ANY size from any of the 477 AI Portals worlds!
    if ((hit.hitType === "bvh" || hit.hitType === "mesh") && hit.mesh) {
      const mesh = hit.mesh;
      const worldRadius = computeMeshWorldRadius(mesh);
      const isTerrain = isTerrainLikeMesh(mesh, hit.kind || 0);
      // Huge cathedrals, pillars, walls, arches, and towers shatter freely; protect ground/terrain unless breakTerrain is explicitly requested.
      const canHideWhole = !mesh.isInstancedMesh && (!isTerrain || !!opts.breakTerrain) && worldRadius > 0;
      const geo = mesh.geometry;
      const posAttr = geo?.attributes?.position;
      const gridStep = worldRadius > 24 ? 0.35 : 0.2;
      const seenCells = new Set();
      let spawned = 0;

      if (posAttr && posAttr.count > 0) {
        mesh.updateMatrixWorld(true);
        const wm = mesh.matrixWorld;
        const vCount = posAttr.count;
        const stride = Math.max(1, Math.floor(vCount / (maxPerHit * 4)));
        const tmp = this._v4;
        // Localize vertex sampling on giant structures/terrain around impact point for visceral rubble bursts
        const maxDistSq = !canHideWhole
          ? 4.0
          : worldRadius > 24
            ? Math.min(225.0, Math.max(16.0, worldRadius * worldRadius * 0.25))
            : 1e9;

        for (let vi = 0; vi < vCount && spawned < maxPerHit; vi += stride) {
          tmp.set(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi)).applyMatrix4(wm);
          if (!Number.isFinite(tmp.x) || !Number.isFinite(tmp.y) || !Number.isFinite(tmp.z)) continue;
          if (tmp.distanceToSquared(hit.point) > maxDistSq) continue;
          const qx = Math.round(tmp.x / gridStep);
          const qy = Math.round(tmp.y / gridStep);
          const qz = Math.round(tmp.z / gridStep);
          const cellKey = `${qx},${qy},${qz}`;
          if (seenCells.has(cellKey)) continue;
          seenCells.add(cellKey);
          const qPos = new THREE.Vector3(qx * gridStep, qy * gridStep, qz * gridStep);
          const rgb = sampleMeshRgb(mesh, vi, hit.instanceId ?? -1);
          this._pushSingleShard(qPos, hit.normal, rgb, worldRadius > 18 ? 1.35 : 1.15);
          spawned++;
        }
      }

      // If sparse vertices yielded few localized hits (e.g. big quad wall/floor), fill micro-voxels around impact
      if (spawned < 28) {
        const baseRgb = sampleMeshRgb(mesh, hit.face?.a ?? 0, hit.instanceId ?? -1);
        this.spawnShards(hit.point, hit.normal, Math.min(maxPerHit - spawned, 48), baseRgb, 1.15);
      }

      if (canHideWhole) {
        if (!this._shatteredMeshSet.has(mesh)) {
          const wasVisible = mesh.visible;
          const bvh = hit.bvh || this.engine?.fpsRig?.getBvh?.() || null;
          let resolvedId = Number.isInteger(hit.meshId) ? hit.meshId : -1;
          if (bvh?.meshTable) {
            if (resolvedId < 0 || bvh.meshTable[resolvedId]?.mesh !== mesh) {
              resolvedId = -1;
              for (let mi = 0; mi < bvh.meshTable.length; mi++) {
                if (bvh.meshTable[mi]?.mesh === mesh) {
                  resolvedId = mi;
                  break;
                }
              }
            }
            if (resolvedId >= 0) bvh.hideMesh(resolvedId);
          }
          mesh.visible = false;
          this._shatteredMeshSet.add(mesh);
          this._shatteredMeshes.push({ mesh, bvh, meshId: resolvedId, wasVisible });
        }
      }

      this._shatteredCount++;
      this.engine?.fpsRig?.addTrauma?.(worldRadius > 18 ? 0.42 : 0.32);
      this.audio.play("shatter");
      return {
        mode: "shatter",
        shattered: true,
        hidMesh: canHideWhole,
        meshName: mesh.name || "mesh",
        worldRadius: Math.round(worldRadius * 100) / 100,
        shatteredCount: this._shatteredCount,
        debrisCount: this.debrisList.length,
      };
    }

    // Case C: Air fallback — spawn prismatic shatter burst ahead
    this.spawnShards(hit.point, hit.normal, Math.min(42, maxPerHit), VOXEL_MATS[9].rgb, 1.0);
    this._shatteredCount++;
    this.audio.play("shatter");
    return {
      mode: "shatter",
      shattered: true,
      hidMesh: false,
      shatteredCount: this._shatteredCount,
      debrisCount: this.debrisList.length,
    };
  }

  _pushSingleShard(pos, normal, rgb, power = 1.0) {
    if (this.debrisList.length >= this.maxShards) this.debrisList.shift();
    const ang = Math.random() * Math.PI * 2;
    const speed = (2.6 + Math.random() * 5.2) * power;
    const vel = new THREE.Vector3(
      Math.cos(ang) * speed * 0.72 + normal.x * speed * 0.55,
      Math.abs(normal.y) * speed * 0.45 + 2.4 + Math.random() * 3.8 * power,
      Math.sin(ang) * speed * 0.72 + normal.z * speed * 0.55,
    );
    const shade = 0.8 + Math.random() * 0.35;
    this.debrisList.push({
      pos: pos.clone(),
      vel,
      rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      rVel: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
      scale: 0.72 + Math.random() * 0.58,
      rgb: [
        Math.min(1, rgb[0] * shade),
        Math.min(1, rgb[1] * shade),
        Math.min(1, rgb[2] * shade),
      ],
      age: 0,
      maxAge: 6.0 + Math.random() * 4.5,
    });
  }

  spawnShards(worldPos, normal, count = 48, rgb = [0.14, 0.95, 0.85], power = 1.0) {
    const n = normal && normal.lengthSq() > 0.01 ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const p = worldPos.clone();
      p.x += (Math.random() - 0.5) * 1.1;
      p.y += Math.random() * 0.75;
      p.z += (Math.random() - 0.5) * 1.1;
      // Quantize spawn offset to 0.20m micro-voxel grid
      p.x = Math.round(p.x / 0.2) * 0.2;
      p.y = Math.round(p.y / 0.2) * 0.2;
      p.z = Math.round(p.z / 0.2) * 0.2;
      this._pushSingleShard(p, n, rgb, power);
    }
  }

  // ---------- 6. STAMP BUILT-IN OR CUSTOM .VOX BLUEPRINT ----------
  _doStamp(stampId = "citadel", opts = {}) {
    if (!opts.skipUndo) this.storage.pushUndo(this.captureSnapshot());
    const hit = this._raycastCombined(28, true);
    const stamp =
      stampId === "custom" && this._customStamp
        ? this._customStamp
        : buildBuiltinVoxelStamp(stampId || "citadel");
    const anchor = hit.point.clone();
    anchor.y += (stamp.sy * this.voxelSize) * 0.35;
    const vol = this._findOrCreateVolume(anchor);
    const { gx: cx, gy: cy, gz: cz } = this._worldToGrid(vol, hit.point);
    const N = this.volSize;
    const g = vol.grid;
    const ox = cx - Math.floor(stamp.sx / 2);
    const oy = Math.max(0, Math.min(N - stamp.sy, cy));
    const oz = cz - Math.floor(stamp.sz / 2);
    let placed = 0;

    for (let y = 0; y < stamp.sy; y++) {
      for (let z = 0; z < stamp.sz; z++) {
        for (let x = 0; x < stamp.sx; x++) {
          const m = stamp.data[(y * stamp.sz + z) * stamp.sx + x];
          if (!m) continue;
          const tx = ox + x;
          const ty = oy + y;
          const tz = oz + z;
          if (tx >= 0 && ty >= 0 && tz >= 0 && tx < N && ty < N && tz < N) {
            g[(ty * N + tz) * N + tx] = m;
            this._markDirtyAround(vol, tx, ty, tz);
            placed++;
            if (m === 3 || m === 4 || m === 5 || m === 14) vol.simActive = true;
          }
        }
      }
    }
    this._flushDirtyVolumes(16);
    this._recountVoxels();
    this.audio.play("stamp");
    return { mode: "stamp", stampId: stamp.id, placed, voxelCount: this._totalVoxels };
  }

  // ---------- WASM AABB-SWEEP PLAYER COLLISION ----------
  resolvePlayerCollision(pos, vel, rigState) {
    if (!pos || this.volumes.length === 0) {
      if (pos) {
        this._lastPlayerPos.copy(pos);
        this._hasLastPlayerPos = true;
      }
      return false;
    }

    const eyeH = rigState?.eyeHeight || 1.65;
    const bodyHalfH = Math.max(0.5, eyeH * 0.52);
    const bodyCenterOff = eyeH - bodyHalfH;
    const hx = 0.34;
    const hz = 0.34;
    const N = this.volSize;
    const vs = this.voxelSize;
    const span = N * vs;

    if (!this._hasLastPlayerPos || this._lastPlayerPos.distanceToSquared(pos) > 4.0) {
      this._lastPlayerPos.copy(pos);
      this._hasLastPlayerPos = true;
    }

    const prevX = this._lastPlayerPos.x;
    const prevY = this._lastPlayerPos.y - bodyCenterOff;
    const prevZ = this._lastPlayerPos.z;
    const dx = pos.x - this._lastPlayerPos.x;
    const dy = (pos.y - bodyCenterOff) - prevY;
    const dz = pos.z - this._lastPlayerPos.z;
    const probeDy = Math.abs(dy) < 1e-4 ? -0.025 : dy;

    let hitAny = false;
    for (const vol of this.volumes) {
      if (
        pos.x < vol.originX - 1.2 ||
        pos.x > vol.originX + span + 1.2 ||
        pos.y - eyeH < vol.originY - 1.2 ||
        pos.y > vol.originY + span + 1.2 ||
        pos.z < vol.originZ - 1.2 ||
        pos.z > vol.originZ + span + 1.2
      ) {
        continue;
      }
      const res = this.kernel.aabbSweepSync(
        vol.grid,
        N,
        N,
        N,
        vs,
        vol.originX,
        vol.originY,
        vol.originZ,
        prevX,
        prevY,
        prevZ,
        hx,
        bodyHalfH,
        hz,
        dx,
        probeDy,
        dz,
      );
      if (res.hit) {
        hitAny = true;
        pos.x = res.x;
        pos.y = res.y + bodyCenterOff;
        pos.z = res.z;
        if (vel) {
          if (res.hitX !== 0) vel.x = 0;
          if (res.hitZ !== 0) vel.z = 0;
          if (res.hitY !== 0) {
            if ((res.hitY < 0 && vel.y < 0) || (res.hitY > 0 && vel.y > 0)) vel.y = 0;
          }
        }
        if (res.grounded && rigState) {
          rigState.grounded = true;
          if (rigState.velY < 0) rigState.velY = 0;
        }
        break;
      }
    }

    this._lastPlayerPos.copy(pos);
    return hitAny;
  }

  // ---------- .VOX & .GLB EXPORT ----------
  exportActiveVox() {
    const vol = this.volumes[0];
    if (!vol) {
      const st = buildBuiltinVoxelStamp("citadel");
      return VoxCodec.encode(st.data, st.sx, st.sy, st.sz);
    }
    return VoxCodec.encode(vol.grid, this.volSize, this.volSize, this.volSize);
  }

  exportActiveGlb() {
    const pos = [];
    const norm = [];
    const col = [];
    const idx = [];
    let vOff = 0;

    for (const vol of this.volumes) {
      for (const entry of vol.chunkMeshes.values()) {
        for (const mesh of [entry.opaque, entry.trans]) {
          if (!mesh?.geometry) continue;
          const g = mesh.geometry;
          const pA = g.getAttribute("position")?.array;
          const nA = g.getAttribute("normal")?.array;
          const cA = g.getAttribute("color")?.array;
          const iA = g.getIndex()?.array;
          if (!pA || !nA || !cA || !iA) continue;
          for (let i = 0; i < pA.length; i++) {
            pos.push(pA[i]);
            norm.push(nA[i]);
            col.push(cA[i]);
          }
          for (let i = 0; i < iA.length; i++) idx.push(iA[i] + vOff);
          vOff += pA.length / 3;
        }
      }
    }

    // Fallback: mesh built-in citadel stamp if scene has no placed voxels yet
    if (vOff === 0) {
      const st = buildBuiltinVoxelStamp("citadel");
      const p18 = new Uint8Array(18 * 18 * 18);
      for (let y = 0; y < Math.min(16, st.sy); y++) {
        for (let z = 0; z < Math.min(16, st.sz); z++) {
          for (let x = 0; x < Math.min(16, st.sx); x++) {
            p18[((y + 1) * 18 + (z + 1)) * 18 + (x + 1)] = st.data[(y * st.sz + z) * st.sx + x];
          }
        }
      }
      const meshData = this.kernel.greedyMeshSync(p18, this.voxelSize, 0, 0, 0, false);
      const geo = buildVoxelChunkGeometry(meshData);
      if (geo) {
        const pA = geo.getAttribute("position").array;
        const nA = geo.getAttribute("normal").array;
        const cA = geo.getAttribute("color").array;
        const iA = geo.getIndex().array;
        const out = GlbVoxelExporter.exportGeometryArrays(pA, nA, cA, iA);
        geo.dispose();
        return out;
      }
      return null;
    }

    return GlbVoxelExporter.exportGeometryArrays(
      new Float32Array(pos),
      new Float32Array(norm),
      new Float32Array(col),
      new Uint32Array(idx),
    );
  }

  // ---------- Shareable #build=v1: Blueprint Codec Integration ----------
  exportBlueprintCode() {
    const N = this.volSize;
    const vol = this.volumes[0];
    try {
      const grid = vol ? vol.grid : new Uint8Array(N * N * N);
      return BlueprintCodec.encodeDelta(grid, N, N, N, null);
    } catch {
      return null;
    }
  }

  importBlueprintCode(code) {
    let decoded;
    try {
      decoded = BlueprintCodec.decodeDelta(code);
    } catch (err) {
      return { ok: false, error: err?.message || "Invalid blueprint code" };
    }

    this.storage.pushUndo(this.captureSnapshot());
    const anchor = this.engine?.camera?.position
      ? this._raycastCombined(24, true).point
      : new THREE.Vector3(0, 0, 0);
    const vol = this.volumes[0] || this._findOrCreateVolume(anchor);
    const N = this.volSize;
    let changed = 0;

    if (decoded.sx === N && decoded.sy === N && decoded.sz === N) {
      changed = BlueprintCodec.applyDelta(vol.grid, decoded);
    } else {
      // Safely map smaller/different dimensions into center of active volume
      const ox = Math.max(0, Math.floor((N - decoded.sx) * 0.5));
      const oz = Math.max(0, Math.floor((N - decoded.sz) * 0.5));
      const sxy = decoded.sx * decoded.sz;
      for (const entry of decoded.entries) {
        const mat = entry.mat & 0xff;
        for (let k = 0; k < entry.count; k++) {
          const idx = entry.index + k;
          const y = Math.floor(idx / sxy);
          const rem = idx - y * sxy;
          const z = Math.floor(rem / decoded.sx);
          const x = rem - z * decoded.sx;
          const tx = ox + x;
          const ty = y;
          const tz = oz + z;
          if (tx >= 0 && ty >= 0 && tz >= 0 && tx < N && ty < N && tz < N) {
            const gi = (ty * N + tz) * N + tx;
            if (vol.grid[gi] !== mat) {
              vol.grid[gi] = mat;
              changed++;
            }
          }
        }
      }
    }

    let hasSim = false;
    for (let i = 0; i < vol.grid.length; i++) {
      const m = vol.grid[i];
      if (m === 3 || m === 4 || m === 5 || m === 6 || m === 7 || m === 14) {
        hasSim = true;
        break;
      }
    }
    if (hasSim) vol.simActive = true;
    this._markAllSubChunksDirty(vol);

    this._flushDirtyVolumes(16);
    this._recountVoxels();
    if (this.currentWorldId) {
      this._worldStore.set(this.currentWorldId, this.captureSnapshot());
    }
    try {
      void this.storage.saveDeltaSlot(1, vol.grid, N, N, N, null, {
        worldId: this.currentWorldId,
        voxelCount: this._totalVoxels,
      });
    } catch {}
    this.audio.play("stamp");
    return { ok: true, changed, sx: decoded.sx, sy: decoded.sy, sz: decoded.sz, voxelCount: this._totalVoxels };
  }

  _syncKitGhostDims() {
    const isStamp = this._activeMode === "stamp";
    const stampKey = isStamp
      ? (this._activeStampId === "custom" && this._customStamp
          ? `custom:${this._customStamp.sx}x${this._customStamp.sy}x${this._customStamp.sz}`
          : `stamp:${this._activeStampId}`)
      : `brush:${this._previewRadius.toFixed(2)}`;
    if (stampKey === this._kitGhostCacheKey) return;
    this._kitGhostCacheKey = stampKey;
    const vs = this.voxelSize;
    if (isStamp) {
      const st =
        this._activeStampId === "custom" && this._customStamp
          ? this._customStamp
          : buildBuiltinVoxelStamp(this._activeStampId || "citadel");
      this._kitGhostDims[0] = Math.max(vs, st.sx * vs);
      this._kitGhostDims[1] = Math.max(vs, st.sy * vs);
      this._kitGhostDims[2] = Math.max(vs, st.sz * vs);
    } else {
      const w = Math.max(vs * 2, this._previewRadius * 2.0);
      this._kitGhostDims[0] = w;
      this._kitGhostDims[1] = w;
      this._kitGhostDims[2] = w;
    }
  }

  // ---------- PER-FRAME UPDATE (30Hz WASM Sim + DDA + Shatter Shard Physics + Brush Preview) ----------
  update(dt, opts = {}) {
    const d = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
    const audio = Number(opts.audio) || 0;
    const isVr = !!opts.isVr;
    const bvh = opts.bvh || null;

    this.opaqueMat.uniforms.uTime.value += d;
    this.opaqueMat.uniforms.uAudio.value = audio;
    this.transMat.uniforms.uTime.value += d;
    this.transMat.uniforms.uAudio.value = audio;
    if (this.hydraTex) this.hydraTex.needsUpdate = true;

    // 30Hz WASM 3D Falling-Sand / Fluids / Lava+Water / Cyclic CA stepper + shared reactions pass
    if (d > 0) {
      this._simAccum += d;
      if (this._simAccum >= 0.033) {
        this._simAccum = 0;
        this._simTick++;
        const N = this.volSize;
        for (const vol of this.volumes) {
          if (!vol.simActive) continue;
          const rx = stepCaReactionsPass(vol.grid, N, N, N, this._simTick);
          const r = this.kernel.stepCaSandSync(vol.grid, N, N, N, this._simTick, vol.caMode, audio);
          const totalChanged = (rx ? rx.changed : 0) + (r ? r.changed : 0);
          const totalReactions = (rx ? rx.reactions : 0) + (r ? r.reactions : 0);
          if (totalChanged > 0) {
            this._markAllSubChunksDirty(vol);
            if (totalReactions > 0) {
              this._lastReactions += totalReactions;
              this.audio.play("hiss");
            }
          }
        }
        // Step live DDA 3D-CA holograms every 4th tick
        if ((this._simTick & 3) === 0) {
          for (const item of this.ddaVolumes) {
            item.tick++;
            const r = this.kernel.stepCaSandSync(item.grid, item.sz, item.sz, item.sz, item.tick, 2, Math.max(0.42, audio));
            if (r && r.changed > 0) item.dda.uploadGrid(item.grid);
          }
        }
      }
    }

    this._flushDirtyVolumes(isVr || this.isQuest3 ? 2 : 6);

    for (const item of this.ddaVolumes) {
      item.dda.update(d, { audio, isVr });
    }

    // Update Slot 8 wireframe brush preview / Ghost-Slot Kit Mode when equipped
    const activeSlot = this.engine?.getActiveSlot?.() ?? 0;
    const showPreview = !this._previewSuppressed && activeSlot === 7 && (this.engine?.freeFly || isVr);
    if (showPreview) {
      const hit = this._raycastCombined(24, false);
      const useKitGhost = this._kitGhostEnabled;
      if (useKitGhost && this.kitGhostGroup) {
        this._syncKitGhostDims();
        const vs = this.voxelSize;
        const sx = this._kitGhostDims[0];
        const sy = this._kitGhostDims[1];
        const sz = this._kitGhostDims[2];
        const gx = Math.round(hit.point.x / vs) * vs;
        const gy = Math.round(hit.point.y / vs) * vs;
        const gz = Math.round(hit.point.z / vs) * vs;
        this.previewMesh.position.set(gx, gy, gz);
        this.previewMesh.scale.setScalar(1);
        this.previewMesh.material.visible = false;
        this.kitGhostGroup.position.set(0, this._activeMode === "stamp" ? sy * 0.5 : 0, 0);
        this.kitGhostGroup.scale.set(sx, sy, sz);
        this.kitGhostGroup.visible = true;
      } else {
        this.previewMesh.position.copy(hit.point);
        this.previewMesh.scale.setScalar(this._previewRadius);
        this.previewMesh.material.visible = true;
        if (this.kitGhostGroup) this.kitGhostGroup.visible = false;
      }
      this.previewMesh.visible = true;
    } else if (this.previewMesh.visible) {
      this.previewMesh.visible = false;
      if (this.kitGhostGroup) this.kitGhostGroup.visible = false;
    }

    // Rigid-body tumbling micro-voxel shards with gravity 21 m/s^2 & BVH/floor bounce
    if (this.debrisList.length > 0 && d > 0) {
      const dummyPos = this._v1;
      const axis = this._v2;
      const dummyQuat = this._q1;
      const dummyScale = this._s1;
      const mat4 = this._m1;
      const col = this._c1;

      for (let i = this.debrisList.length - 1; i >= 0; i--) {
        const s = this.debrisList[i];
        s.age += d;
        if (s.age >= s.maxAge) {
          this.debrisList.splice(i, 1);
          continue;
        }
        s.vel.y -= 21.0 * d;
        const stepDist = s.vel.length() * d;
        let bounced = false;
        if (bvh && bvh.triCount > 0 && stepDist > 0.005) {
          axis.copy(s.vel).normalize();
          const bHit = bvh.raycast(s.pos.x, s.pos.y, s.pos.z, axis.x, axis.y, axis.z, stepDist + 0.14);
          if (bHit) {
            s.pos.set(bHit.x + bHit.nx * 0.1, bHit.y + bHit.ny * 0.1, bHit.z + bHit.nz * 0.1);
            const vn = s.vel.x * bHit.nx + s.vel.y * bHit.ny + s.vel.z * bHit.nz;
            if (vn < 0) {
              s.vel.x -= 1.48 * vn * bHit.nx;
              s.vel.y -= 1.48 * vn * bHit.ny;
              s.vel.z -= 1.48 * vn * bHit.nz;
            }
            s.vel.multiplyScalar(0.68);
            s.rVel.multiplyScalar(0.75);
            bounced = true;
          }
        }
        if (!bounced) {
          s.pos.addScaledVector(s.vel, d);
          if (Number.isFinite(s.floorY) && s.pos.y <= s.floorY && s.vel.y < 0) {
            s.pos.y = s.floorY;
            s.vel.y *= -0.42;
            s.vel.x *= 0.68;
            s.vel.z *= 0.68;
            s.rVel.multiplyScalar(0.7);
          }
        }
        s.rot.addScaledVector(s.rVel, d);
      }

      const cnt = Math.min(this.maxShards, this.debrisList.length);
      for (let i = 0; i < cnt; i++) {
        const s = this.debrisList[i];
        const fade = s.age > s.maxAge - 1.0 ? Math.max(0.05, s.maxAge - s.age) : 1.0;
        dummyPos.copy(s.pos);
        axis.set(s.rVel.x || 1, s.rVel.y || 0.5, s.rVel.z || 0.25).normalize();
        dummyQuat.setFromAxisAngle(axis, s.rot.x);
        dummyScale.setScalar(s.scale * fade);
        mat4.compose(dummyPos, dummyQuat, dummyScale);
        this.debrisMesh.setMatrixAt(i, mat4);
        col.setRGB(s.rgb[0], s.rgb[1], s.rgb[2]);
        this.debrisMesh.setColorAt(i, col);
      }
      this.debrisMesh.count = cnt;
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    } else if (this.debrisList.length === 0 && this.debrisMesh.count !== 0) {
      this.debrisMesh.count = 0;
    }
  }

  getState() {
    let activeChunks = 0;
    let simActive = false;
    for (const v of this.volumes) {
      activeChunks += v.chunkMeshes.size;
      if (v.simActive) simActive = true;
    }
    return {
      backend: this.kernel?.backend || "js-fallback",
      wasmReady: !!this.kernel?.wasm,
      volumeCount: this.volumes.length,
      activeChunks,
      voxelCount: this._totalVoxels,
      craterCount: this._craterCount,
      debrisCount: this.debrisList.length,
      ddaCount: this.ddaVolumes.length,
      reactions: this._lastReactions,
      simActive,
      undoDepth: this.storage?.undoStack?.length || 0,
      redoDepth: this.storage?.redoStack?.length || 0,
      hasCustomStamp: !!this._customStamp,
      shatteredCount: this._shatteredCount,
      kitGhostEnabled: this._kitGhostEnabled,
      collapsedVoxelCount: this._collapsedVoxelCount,
      lastLightMax: this._lastLightMax,
    };
  }

  getPhase1DebugInfo() {
    return {
      kitGhostEnabled: this._kitGhostEnabled,
      kitGhostVisible: !!this.kitGhostGroup?.visible,
      activeMode: this._activeMode,
      activeStampId: this._activeStampId,
      reactions: this._lastReactions,
      matResistanceCount: MAT_RESISTANCE.length,
      blueprintPrefix: BLUEPRINT_PREFIX,
      lastAutoImportedHash: this._lastAutoImportedHash || null,
      voxelCount: this._totalVoxels,
    };
  }

  getPhase2DebugInfo() {
    return {
      collapsedVoxelCount: this._collapsedVoxelCount,
      lastLightMax: this._lastLightMax,
      debrisCount: this.debrisList.length,
      volumeCount: this.volumes.length,
      voxelCount: this._totalVoxels,
    };
  }

  // ---------- Phase 3: Binary Greedy Stats, LOD Downsampling, 1/8-Block Sub-Voxels & Mass-Conserving Collapse ----------
  computeGreedyMeshStats(vol = null) {
    const targetVol = vol || this.volumes[0] || null;
    if (!targetVol) {
      return { quadCount: 0, naiveQuadCount: 0, reductionRatio: 0, lodSamples: { x2: 0, x4: 0 } };
    }
    const N = this.volSize;
    const lightGrid = this._ensureVolumeLight(targetVol);
    const res = greedyMeshBinary(targetVol.grid, N, N, N, {
      voxelSize: this.voxelSize,
      originX: targetVol.originX,
      originY: targetVol.originY,
      originZ: targetVol.originZ,
      lightGrid,
    });
    const lod2 = downsampleVoxelGrid(targetVol.grid, N, N, N, 2);
    const lod4 = downsampleVoxelGrid(targetVol.grid, N, N, N, 4);
    this._lastReductionRatio = res.reductionRatio;
    this._lodSamples = { x2: lod2.nonAirCount, x4: lod4.nonAirCount };
    return {
      quadCount: res.quadCount,
      naiveQuadCount: res.naiveQuadCount,
      reductionRatio: res.reductionRatio,
      lodSamples: { ...this._lodSamples },
      mesh: res,
    };
  }

  carveSubvoxel(opts = {}) {
    const N = this.volSize;
    let vol = this.volumes[0] || null;
    if (opts.worldPos) {
      vol = this._findOrCreateVolume(opts.worldPos);
    } else if (!vol) {
      const anchor = this.engine?.camera?.position
        ? this._raycastCombined(24, true).point
        : new THREE.Vector3(0, 0, 0);
      vol = this._findOrCreateVolume(anchor);
    }
    if (!(vol.subVoxels instanceof SubVoxelGrid)) {
      vol.subVoxels = new SubVoxelGrid(N, N, N);
    }

    let gx = opts.gx;
    let gy = opts.gy;
    let gz = opts.gz;
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || !Number.isFinite(gz)) {
      if (opts.worldPos) {
        const gPos = this._worldToGrid(vol, opts.worldPos);
        gx = gPos.gx;
        gy = gPos.gy;
        gz = gPos.gz;
      } else {
        gx = N >> 1;
        gy = N >> 1;
        gz = N >> 1;
      }
    }
    gx = Math.max(0, Math.min(N - 1, gx | 0));
    gy = Math.max(0, Math.min(N - 1, gy | 0));
    gz = Math.max(0, Math.min(N - 1, gz | 0));

    const sx = opts.subX ?? 0;
    const sy = opts.subY;
    const sz = opts.subZ;
    const mask = opts.restore
      ? vol.subVoxels.restore(gx, gy, gz, sx, sy, sz)
      : vol.subVoxels.carve(gx, gy, gz, sx, sy, sz);

    // If all 8 sub-voxels in the cell are carved away, clear the parent full voxel
    if (mask === 0) {
      const idx = (gy * N + gz) * N + gx;
      if (vol.grid[idx] !== 0) {
        vol.grid[idx] = 0;
        this._markDirtyAround(vol, gx, gy, gz);
        this._flushDirtyVolumes(8);
        this._recountVoxels();
      }
    }

    let totalSub = 0;
    for (const v of this.volumes) {
      if (v.subVoxels) totalSub += v.subVoxels.count();
    }
    return {
      ok: true,
      gx,
      gy,
      gz,
      mask,
      restored: !!opts.restore,
      subvoxelCount: totalSub,
    };
  }

  collapseMass() {
    const N = this.volSize;
    let moved = 0;
    let beforeCount = 0;
    let afterCount = 0;
    for (const vol of this.volumes) {
      const r = massConservingCollapse(vol.grid, N, N, N);
      moved += r.moved;
      beforeCount += r.beforeCount;
      afterCount += r.afterCount;
      if (r.moved > 0) {
        this._markAllSubChunksDirty(vol);
      }
    }
    if (moved > 0) {
      this._flushDirtyVolumes(16);
      this._recountVoxels();
    }
    if (this.volumes.length > 0) {
      this.computeGreedyMeshStats(this.volumes[0]);
    }
    this._lastCollapse = { moved, beforeCount, afterCount, volumes: this.volumes.length };
    return { ...this._lastCollapse };
  }

  getPhase3DebugInfo() {
    let subvoxelCount = 0;
    for (const v of this.volumes) {
      if (v.subVoxels) subvoxelCount += v.subVoxels.count();
    }
    if (this.volumes.length > 0 && this._lastReductionRatio === 0 && this._totalVoxels > 0) {
      this.computeGreedyMeshStats(this.volumes[0]);
    }
    return {
      greedyAvailable: typeof greedyMeshBinary === "function",
      subvoxelCount,
      lastCollapse: this._lastCollapse,
      lastReductionRatio: this._lastReductionRatio,
      lodSamples: { ...this._lodSamples },
    };
  }

  dispose() {
    this.clearAll();
    this._worldStore.clear();
    this.detachFromScene();
    try {
      this.hydraTex?.dispose?.();
    } catch {}
    this.hydraTex = null;
    this.opaqueMat?.mat?.dispose?.();
    this.transMat?.mat?.dispose?.();
    this.debrisMesh?.geometry?.dispose?.();
    this.debrisMesh?.material?.dispose?.();
    this._kitGhostBox?.geometry?.dispose?.();
    this._kitGhostBox?.material?.dispose?.();
    this._kitGhostEdges?.geometry?.dispose?.();
    this._kitGhostEdges?.material?.dispose?.();
    this._kitGhostFloor?.geometry?.dispose?.();
    this._kitGhostFloor?.material?.dispose?.();
    this.previewMesh?.geometry?.dispose?.();
    this.previewMesh?.material?.dispose?.();
  }
}
