import * as THREE from "three";

export const FPS_STAND_EYE = 1.65;
export const FPS_CROUCH_EYE = 1.02;
export const FPS_STAND_HEIGHT = 1.82;
export const FPS_CROUCH_HEIGHT = 1.18;
export const FPS_GRAVITY = 21.0;
export const FPS_JUMP_VEL = 7.9;
export const FPS_STEP_UP = 0.62;
export const FPS_WALL_RADIUS = 0.36;
export const FPS_FLY_RADIUS = 0.42;

const FLOOR_NORMAL_MIN_Y = 0.62; // ~51.7 deg max walkable slope
const CEIL_NORMAL_MAX_Y = -0.55;
const MAX_BVH_TRIS = 260000;
const MAX_LEAF_TRIS = 10;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const SOFT_FLORA_KINDS = new Set([
  "grass",
  "flower",
  "bush",
  "fern",
  "reed",
  "lilyPad",
  "vine",
  "kelp",
  "anemone",
  "frondSpiral",
  "tendril",
]);

const IGNORED_EXACT_NAMES = new Set([
  "kitsky",
  "kitclouddeck",
  "kitcloudpuffs",
  "horizonridges",
  "kit-ocean-spray",
  "kit-waterfall-sheets",
  "kit-waterfall-mist",
  "kit-underwater-surface",
  "kit-underwater-waterline",
  "kit-underwater-rays",
  "kit-underwater-bubbles",
  "kit-underwater-particles",
  "interior-pictures",
  "stars",
  "starboard-file-shadow",
]);

function isIgnoredObject(obj) {
  if (!obj || !obj.visible) return true;
  const ud = obj.userData;
  if (
    ud &&
    (ud.noCollide ||
      ud.isPortal ||
      ud.isHud ||
      ud.orbDef ||
      ud.isEnergyFloor ||
      ud.isCompanion ||
      ud.isRide)
  ) {
    return true;
  }
  const name = (obj.name || "").toLowerCase();
  if (!name) return false;
  if (IGNORED_EXACT_NAMES.has(name)) return true;
  return (
    name.startsWith("__eden") ||
    name.startsWith("eden-xr") ||
    name.startsWith("eden-portal") ||
    name.startsWith("eden-energy-floor") ||
    name.includes("portal-ring") ||
    name.includes("portal_frame") ||
    name.includes("skybox") ||
    name.includes("skydome") ||
    name.includes("starfield") ||
    name.includes("cloud") ||
    name.includes("hud") ||
    name.includes("vignette") ||
    name.includes("laser") ||
    name.includes("viewmodel") ||
    name.includes("firefly") ||
    name.includes("particle") ||
    name.includes("mote") ||
    name.includes("dust") ||
    name.includes("raindrop") ||
    name.includes("rainfall") ||
    name.includes("snowflake") ||
    name.includes("snowfall") ||
    name.includes("aurora") ||
    name.includes("halo") ||
    name.includes("hopper") ||
    name.includes("sanderling") ||
    name.includes("seagull") ||
    name.includes("butterfly") ||
    name.includes("jellyfish")
  );
}

function classifyMeshKind(mesh) {
  const name = (mesh.name || "").toLowerCase();
  if (name === "kit-ice" || name === "kit-underwater-floor") {
    return 1;
  }
  if (
    name === "kit-ocean-surface" ||
    name === "kit-ocean" ||
    name === "kit-lake" ||
    name === "kit-sea" ||
    name === "kit-river" ||
    name === "kit-waterfall-pool" ||
    name === "water" ||
    name.includes("water-surface") ||
    name.includes("ocean") ||
    name.includes("sea") ||
    name.includes("lake") ||
    name.includes("river")
  ) {
    return 3;
  }
  if (
    name.includes("terrain") ||
    name.includes("ground") ||
    name.includes("floor") ||
    name.includes("land") ||
    name.includes("hill") ||
    name.includes("sand") ||
    name.includes("beach") ||
    name.includes("shore") ||
    name.includes("mound") ||
    name.includes("basin") ||
    name.includes("valley") ||
    name.includes("canyon") ||
    name.includes("desert") ||
    name.includes("mesa") ||
    name.includes("glacier") ||
    name.includes("meadow") ||
    name.includes("snow") ||
    name.includes("grass") ||
    name.includes("cliff") ||
    name.includes("island") ||
    name.includes("dune")
  ) {
    return 1;
  }
  if (
    name.includes("wall") ||
    name.includes("stair") ||
    name.includes("step") ||
    name.includes("bridge") ||
    name.includes("arch") ||
    name.includes("room") ||
    name.includes("house") ||
    name.includes("tower") ||
    name.includes("pillar") ||
    name.includes("column") ||
    name.includes("roof") ||
    name.includes("deck") ||
    name.includes("road") ||
    name.includes("path") ||
    name.includes("nave") ||
    name.includes("platform") ||
    name.includes("walkway") ||
    name.includes("moat") ||
    name.includes("court") ||
    name.includes("ramp") ||
    name.includes("plaza") ||
    name.includes("street") ||
    name.includes("terrace") ||
    name.includes("balcony") ||
    name.includes("gallery") ||
    name.includes("hall")
  ) {
    return 2;
  }
  return 0;
}

function shouldIncludeMesh(mesh) {
  if (!mesh || !mesh.isMesh || !mesh.visible || isIgnoredObject(mesh)) {
    return false;
  }
  if (mesh.isPoints || mesh.isLine || mesh.isSprite) return false;
  let cur = mesh.parent;
  while (cur) {
    if (!cur.visible || isIgnoredObject(cur)) return false;
    cur = cur.parent;
  }
  const geo = mesh.geometry;
  if (!geo || geo.isInstancedBufferGeometry || !geo.attributes || !geo.attributes.position) {
    return false;
  }
  const floraKind = geo.userData?.kind;
  if (typeof floraKind === "string" && SOFT_FLORA_KINDS.has(floraKind)) {
    return false;
  }
  const posAttr = geo.attributes.position;
  if (posAttr.count < 3) return false;

  const meshKind = classifyMeshKind(mesh);
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (mat) {
    const matName = (mat.name || "").toLowerCase();
    if (matName === "kitsky" || matName.includes("cloud") || matName === "horizonridges") {
      return false;
    }
    if (mat.uniforms?.uSpineK) return false;
    if (mat.blending === THREE.AdditiveBlending) return false;
    // Exclude all non-depth-writing volumetric shaders (god rays, mist, sunbeams, decals, sky domes),
    // while keeping water surfaces (kind === 3, e.g. kit-lake / kit-waterfall-pool) for wading & swimming.
    if ((mat.depthWrite === false || mat.depthTest === false) && meshKind !== 3) {
      return false;
    }
    if (mat.transparent && (mat.opacity ?? 1) < 0.25 && meshKind !== 3) {
      return false;
    }
    // Skip giant BackSide skyboxes / sky domes, but NEVER skip large terrain/floor meshes or interior rooms
    if (mat.side === THREE.BackSide) {
      if (!geo.boundingSphere) {
        try {
          geo.computeBoundingSphere();
        } catch {}
      }
      if (geo.boundingSphere && geo.boundingSphere.radius > 140) {
        return false;
      }
    }
  }
  return true;
}

/**
 * For procedural flora.js trees (which carry a vec4 `wind` attribute where `wind.z < 0.45` marks solid
 * woody bark and `wind.z >= 0.45` marks leaf cards / foliage blobs), pre-extract ONLY the lower solid
 * trunk triangle vertex indices so players walk freely under canopies and through leaves while colliding
 * solidly with every tree trunk in the forest.
 */
function getFloraTrunkTriIndices(geo) {
  if (!geo || !geo.attributes) return null;
  const windAttr = geo.attributes.wind;
  if (!windAttr || windAttr.itemSize < 3) return null;
  const floraKind = geo.userData?.kind;
  if (
    floraKind === "mushroom" ||
    (typeof floraKind === "string" && floraKind.startsWith("coral-"))
  ) {
    return null;
  }
  const treeH = Number(geo.userData?.height ?? 0);
  if (treeH < 2.0) return null;
  if (geo.userData?.__edenTrunkTris !== undefined) {
    return geo.userData.__edenTrunkTris;
  }

  const posAttr = geo.attributes.position;
  const idxAttr = geo.index;
  const rawTris = idxAttr
    ? Math.floor(idxAttr.count / 3)
    : Math.floor(posAttr.count / 3);
  const maxTrunkMinY = 4.6;
  const kept = [];

  for (let ti = 0; ti < rawTris; ti++) {
    const i0 = idxAttr ? idxAttr.getX(ti * 3) : ti * 3;
    const i1 = idxAttr ? idxAttr.getX(ti * 3 + 1) : ti * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(ti * 3 + 2) : ti * 3 + 2;
    if (
      windAttr.getZ(i0) >= 0.45 ||
      windAttr.getZ(i1) >= 0.45 ||
      windAttr.getZ(i2) >= 0.45
    ) {
      continue;
    }
    const minY = Math.min(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
    if (minY > maxTrunkMinY) continue;
    kept.push(i0, i1, i2);
  }

  const arr = new Uint32Array(kept);
  if (geo.userData) geo.userData.__edenTrunkTris = arr;
  return arr;
}

/**
 * Compact flat-array Triangle BVH built over all visible Mesh and InstancedMesh objects.
 */
class TriangleBVH {
  constructor() {
    this.triCount = 0;
    this.verts = new Float32Array(0); // 9 floats per tri
    this.normals = new Float32Array(0); // 3 floats per tri
    this.kinds = new Uint8Array(0);
    this.triMeshIds = new Int32Array(0);
    this.meshTable = [];
    this.triIds = new Int32Array(0);

    this.nodeCount = 0;
    this.nodeBounds = new Float32Array(0); // 6 floats per node
    this.nodeLeft = new Int32Array(0);
    this.nodeRight = new Int32Array(0);
    this.nodeLeafCount = new Int32Array(0);

    this._stack = new Int32Array(128);
    this.sceneMinY = Infinity;
    this.sceneMaxY = -Infinity;
  }

  buildFromScene(scene) {
    this.triCount = 0;
    this.nodeCount = 0;
    this.sceneMinY = Infinity;
    this.sceneMaxY = -Infinity;
    if (!scene) return 0;

    try {
      scene.updateMatrixWorld(true);
    } catch {}

    const tier1 = []; // Named floor/terrain/walls/water + compact static meshes (100% watertight!)
    const tier2 = []; // Unnamed large static meshes (sorted largest span first so landscapes precede hero statues)
    const tier3 = []; // InstancedMeshes (columns, buildings, tree trunks, props — capped fairly per mesh)

    scene.traverse((obj) => {
      if (!shouldIncludeMesh(obj)) return;
      const kind = classifyMeshKind(obj);
      const geo = obj.geometry;
      const trunkTris = getFloraTrunkTriIndices(geo);
      if (trunkTris !== null && trunkTris.length === 0) return;
      const rawTris = trunkTris
        ? Math.floor(trunkTris.length / 3)
        : geo.index
          ? Math.floor(geo.index.count / 3)
          : Math.floor(geo.attributes.position.count / 3);
      if (rawTris <= 0) return;

      if (!obj.isInstancedMesh && (kind === 1 || kind === 2 || kind === 3 || rawTris <= 12000)) {
        tier1.push({ mesh: obj, kind, rawTris, trunkTris, span: 0 });
      } else if (!obj.isInstancedMesh) {
        if (!geo.boundingSphere) {
          try {
            geo.computeBoundingSphere();
          } catch {}
        }
        const span = geo.boundingSphere ? geo.boundingSphere.radius : 0;
        tier2.push({ mesh: obj, kind, rawTris, trunkTris, span });
      } else {
        tier3.push({ mesh: obj, kind, rawTris, trunkTris, span: 0 });
      }
    });

    if (tier2.length > 1) {
      tier2.sort((a, b) => b.span - a.span);
    }

    const ordered = tier1.concat(tier2, tier3);
    if (ordered.length === 0) return 0;

    // Never stride static terrain/floor/wall meshes (striding a quad grid deletes half its triangles!).
    let estTris = 0;
    const meshPlans = [];
    for (let i = 0; i < ordered.length; i++) {
      const { mesh, kind, rawTris, trunkTris } = ordered[i];
      const instCount = mesh.isInstancedMesh ? Math.max(0, mesh.count | 0) : 1;
      if (instCount <= 0) continue;
      const totalForMesh = rawTris * instCount;
      let stride = 1;
      let instStride = 1;
      if (!mesh.isInstancedMesh && rawTris > 180000) {
        stride = Math.ceil(rawTris / 180000);
      } else if (mesh.isInstancedMesh && totalForMesh > 24000) {
        // Keep watertight triangles on low/mid-poly instances; stride instances only when thousands of props exist
        if (rawTris > 240) {
          stride = Math.ceil(rawTris / Math.max(48, Math.floor(24000 / Math.max(1, instCount))));
        }
        const afterTriStride = Math.ceil(rawTris / stride) * instCount;
        if (afterTriStride > 24000) {
          instStride = Math.ceil(afterTriStride / 24000);
        }
      }
      const effInsts = Math.ceil(instCount / instStride);
      const planned = Math.ceil(rawTris / stride) * effInsts;
      if (estTris + planned > MAX_BVH_TRIS) {
        if (estTris >= MAX_BVH_TRIS) break;
        const remain = MAX_BVH_TRIS - estTris;
        if (mesh.isInstancedMesh) {
          const perInst = Math.ceil(rawTris / stride);
          const maxEffInst = Math.max(1, Math.floor(remain / Math.max(1, perInst)));
          if (maxEffInst <= 0) continue;
          const adjInstStride = Math.max(instStride, Math.ceil(instCount / maxEffInst));
          meshPlans.push({ mesh, kind, rawTriCount: rawTris, trunkTris, instCount, stride, instStride: adjInstStride });
          estTris += Math.ceil(instCount / adjInstStride) * perInst;
        } else if (remain >= rawTris * 0.65) {
          const adjStride = Math.max(stride, Math.ceil(rawTris / Math.max(1, remain)));
          meshPlans.push({ mesh, kind, rawTriCount: rawTris, trunkTris, instCount: 1, stride: adjStride, instStride: 1 });
          estTris += Math.ceil(rawTris / adjStride);
        }
      } else {
        meshPlans.push({ mesh, kind, rawTriCount: rawTris, trunkTris, instCount, stride, instStride });
        estTris += planned;
      }
    }

    const cap = Math.min(MAX_BVH_TRIS, Math.max(1, estTris));
    const verts = new Float32Array(cap * 9);
    const normals = new Float32Array(cap * 3);
    const kinds = new Uint8Array(cap);
    const triMeshIds = new Int32Array(cap);
    const meshTable = [];
    const centroids = new Float32Array(cap * 3);
    const triBounds = new Float32Array(cap * 6);

    const instMat = new THREE.Matrix4();
    const worldMat = new THREE.Matrix4();

    let tOut = 0;

    for (let mIdx = 0; mIdx < meshPlans.length && tOut < cap; mIdx++) {
      const { mesh, kind, rawTriCount, trunkTris, instCount, stride, instStride } = meshPlans[mIdx];
      const geo = mesh.geometry;
      const posAttr = geo.attributes.position;
      const idxAttr = geo.index;

      // Classify whether this mesh is a small, non-structural decorative prop safe to shatter on orb impact
      let worldRadius = 0;
      if (!mesh.isInstancedMesh && kind === 0 && rawTriCount <= 160) {
        if (!geo.boundingSphere) {
          try {
            geo.computeBoundingSphere();
          } catch {}
        }
        if (geo.boundingSphere) {
          const sx = Math.hypot(mesh.matrixWorld.elements[0], mesh.matrixWorld.elements[1], mesh.matrixWorld.elements[2]);
          const sy = Math.hypot(mesh.matrixWorld.elements[4], mesh.matrixWorld.elements[5], mesh.matrixWorld.elements[6]);
          const sz = Math.hypot(mesh.matrixWorld.elements[8], mesh.matrixWorld.elements[9], mesh.matrixWorld.elements[10]);
          worldRadius = geo.boundingSphere.radius * Math.max(sx, sy, sz);
        }
      }
      const shatterable =
        !mesh.isInstancedMesh &&
        kind === 0 &&
        rawTriCount >= 6 &&
        rawTriCount <= 160 &&
        worldRadius >= 0.14 &&
        worldRadius <= 2.35 &&
        !mesh.userData?.noShatter &&
        !mesh.userData?.isPortal &&
        !mesh.userData?.isEnergyFloor;
      const meshEntryId = meshTable.length;
      meshTable.push({
        id: meshEntryId,
        mesh,
        kind,
        rawTriCount,
        radius: worldRadius,
        shatterable,
        hidden: false,
      });

      for (let inst = 0; inst < instCount && tOut < cap; inst += instStride) {
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(inst, instMat);
          // Skip degenerate / zero-scaled instances
          const ie = instMat.elements;
          const sx2 = ie[0] * ie[0] + ie[1] * ie[1] + ie[2] * ie[2];
          const sy2 = ie[4] * ie[4] + ie[5] * ie[5] + ie[6] * ie[6];
          const sz2 = ie[8] * ie[8] + ie[9] * ie[9] + ie[10] * ie[10];
          if (sx2 < 1e-8 || sy2 < 1e-8 || sz2 < 1e-8) continue;
          worldMat.multiplyMatrices(mesh.matrixWorld, instMat);
        } else {
          worldMat.copy(mesh.matrixWorld);
        }

        const e = worldMat.elements;
        const e0 = e[0], e1 = e[1], e2 = e[2];
        const e4 = e[4], e5 = e[5], e6 = e[6];
        const e8 = e[8], e9 = e[9], e10 = e[10];
        const e12 = e[12], e13 = e[13], e14 = e[14];

        for (let ti = 0; ti < rawTriCount && tOut < cap; ti += stride) {
          const i0 = trunkTris
            ? trunkTris[ti * 3]
            : idxAttr
              ? idxAttr.getX(ti * 3)
              : ti * 3;
          const i1 = trunkTris
            ? trunkTris[ti * 3 + 1]
            : idxAttr
              ? idxAttr.getX(ti * 3 + 1)
              : ti * 3 + 1;
          const i2 = trunkTris
            ? trunkTris[ti * 3 + 2]
            : idxAttr
              ? idxAttr.getX(ti * 3 + 2)
              : ti * 3 + 2;

          const x0 = posAttr.getX(i0), y0 = posAttr.getY(i0), z0 = posAttr.getZ(i0);
          const x1 = posAttr.getX(i1), y1 = posAttr.getY(i1), z1 = posAttr.getZ(i1);
          const x2 = posAttr.getX(i2), y2 = posAttr.getY(i2), z2 = posAttr.getZ(i2);

          const ax = e0 * x0 + e4 * y0 + e8 * z0 + e12;
          const ay = e1 * x0 + e5 * y0 + e9 * z0 + e13;
          const az = e2 * x0 + e6 * y0 + e10 * z0 + e14;

          const bx = e0 * x1 + e4 * y1 + e8 * z1 + e12;
          const by = e1 * x1 + e5 * y1 + e9 * z1 + e13;
          const bz = e2 * x1 + e6 * y1 + e10 * z1 + e14;

          const cx = e0 * x2 + e4 * y2 + e8 * z2 + e12;
          const cy = e1 * x2 + e5 * y2 + e9 * z2 + e13;
          const cz = e2 * x2 + e6 * y2 + e10 * z2 + e14;

          if (
            !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
            !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
            !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
          ) {
            continue;
          }

          const abx = bx - ax, aby = by - ay, abz = bz - az;
          const acx = cx - ax, acy = cy - ay, acz = cz - az;
          let nx = aby * acz - abz * acy;
          let ny = abz * acx - abx * acz;
          let nz = abx * acy - aby * acx;
          const nLenSq = nx * nx + ny * ny + nz * nz;
          if (nLenSq < 1e-10) continue; // Degenerate sliver

          const invLen = 1 / Math.sqrt(nLenSq);
          nx *= invLen;
          ny *= invLen;
          nz *= invLen;

          const vBase = tOut * 9;
          verts[vBase] = ax; verts[vBase + 1] = ay; verts[vBase + 2] = az;
          verts[vBase + 3] = bx; verts[vBase + 4] = by; verts[vBase + 5] = bz;
          verts[vBase + 6] = cx; verts[vBase + 7] = cy; verts[vBase + 8] = cz;

          const nBase = tOut * 3;
          normals[nBase] = nx; normals[nBase + 1] = ny; normals[nBase + 2] = nz;
          kinds[tOut] = kind;
          triMeshIds[tOut] = meshEntryId;

          const minX = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
          const minY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
          const minZ = az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz);
          const maxX = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
          const maxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
          const maxZ = az > bz ? (az > cz ? az : cz) : (bz > cz ? bz : cz);

          const bBase = tOut * 6;
          triBounds[bBase] = minX; triBounds[bBase + 1] = minY; triBounds[bBase + 2] = minZ;
          triBounds[bBase + 3] = maxX; triBounds[bBase + 4] = maxY; triBounds[bBase + 5] = maxZ;

          centroids[nBase] = (ax + bx + cx) * (1 / 3);
          centroids[nBase + 1] = (ay + by + cy) * (1 / 3);
          centroids[nBase + 2] = (az + bz + cz) * (1 / 3);

          if (minY < this.sceneMinY) this.sceneMinY = minY;
          if (maxY > this.sceneMaxY) this.sceneMaxY = maxY;

          tOut++;
        }
      }
    }

    this.triCount = tOut;
    if (tOut === 0) return 0;

    this.verts = verts;
    this.normals = normals;
    this.kinds = kinds;
    this.triMeshIds = triMeshIds;
    this.meshTable = meshTable;

    const triIds = new Int32Array(tOut);
    for (let i = 0; i < tOut; i++) triIds[i] = i;
    this.triIds = triIds;

    const maxNodes = Math.max(2, tOut * 2 + 2);
    this.nodeBounds = new Float32Array(maxNodes * 6);
    this.nodeLeft = new Int32Array(maxNodes);
    this.nodeRight = new Int32Array(maxNodes);
    this.nodeLeafCount = new Int32Array(maxNodes);
    this.nodeCount = 1;

    this._buildNode(0, 0, tOut, triBounds, centroids);
    return tOut;
  }

  _buildNode(nodeIdx, start, count, triBounds, centroids) {
    const triIds = this.triIds;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;

    for (let i = start; i < start + count; i++) {
      const tid = triIds[i];
      const b = tid * 6;
      if (triBounds[b] < minX) minX = triBounds[b];
      if (triBounds[b + 1] < minY) minY = triBounds[b + 1];
      if (triBounds[b + 2] < minZ) minZ = triBounds[b + 2];
      if (triBounds[b + 3] > maxX) maxX = triBounds[b + 3];
      if (triBounds[b + 4] > maxY) maxY = triBounds[b + 4];
      if (triBounds[b + 5] > maxZ) maxZ = triBounds[b + 5];

      const c = tid * 3;
      const cx = centroids[c], cy = centroids[c + 1], cz = centroids[c + 2];
      if (cx < cMinX) cMinX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cz < cMinZ) cMinZ = cz;
      if (cx > cMaxX) cMaxX = cx;
      if (cy > cMaxY) cMaxY = cy;
      if (cz > cMaxZ) cMaxZ = cz;
    }

    const nb = nodeIdx * 6;
    this.nodeBounds[nb] = minX;
    this.nodeBounds[nb + 1] = minY;
    this.nodeBounds[nb + 2] = minZ;
    this.nodeBounds[nb + 3] = maxX;
    this.nodeBounds[nb + 4] = maxY;
    this.nodeBounds[nb + 5] = maxZ;

    if (count <= MAX_LEAF_TRIS) {
      this.nodeLeft[nodeIdx] = start;
      this.nodeRight[nodeIdx] = 0;
      this.nodeLeafCount[nodeIdx] = count;
      return;
    }

    const ex = cMaxX - cMinX;
    const ey = cMaxY - cMinY;
    const ez = cMaxZ - cMinZ;
    let axis = 0;
    let splitPos = (cMinX + cMaxX) * 0.5;
    if (ey >= ex && ey >= ez) {
      axis = 1;
      splitPos = (cMinY + cMaxY) * 0.5;
    } else if (ez >= ex && ez >= ey) {
      axis = 2;
      splitPos = (cMinZ + cMaxZ) * 0.5;
    }

    if ((axis === 0 ? ex : axis === 1 ? ey : ez) < 1e-6) {
      this.nodeLeft[nodeIdx] = start;
      this.nodeRight[nodeIdx] = 0;
      this.nodeLeafCount[nodeIdx] = count;
      return;
    }

    let left = start;
    let right = start + count - 1;
    while (left <= right) {
      const tid = triIds[left];
      if (centroids[tid * 3 + axis] < splitPos) {
        left++;
      } else {
        const tmp = triIds[left];
        triIds[left] = triIds[right];
        triIds[right] = tmp;
        right--;
      }
    }

    let leftCount = left - start;
    if (leftCount === 0 || leftCount === count) {
      leftCount = count >> 1;
    }

    const leftIdx = this.nodeCount++;
    const rightIdx = this.nodeCount++;
    this.nodeLeft[nodeIdx] = leftIdx;
    this.nodeRight[nodeIdx] = rightIdx;
    this.nodeLeafCount[nodeIdx] = 0;

    this._buildNode(leftIdx, start, leftCount, triBounds, centroids);
    this._buildNode(rightIdx, start + leftCount, count - leftCount, triBounds, centroids);
  }

  /**
   * Downward vertical raycast from (ox, oy, oz) along (0, -1, 0) up to maxDist.
   * Returns { hitY, ny, kind } or null. Works with DoubleSide triangles (checks both winding orders!).
   */
  raycastDown(ox, oy, oz, maxDist, requireWalkable = false, excludeWater = false, onlyWater = false) {
    if (this.triCount === 0 || this.nodeCount === 0) return null;
    const minRayY = oy - maxDist;
    const stack = this._stack;
    let sp = 0;
    stack[sp++] = 0;

    const nb = this.nodeBounds;
    const nLeft = this.nodeLeft;
    const nRight = this.nodeRight;
    const nLeaf = this.nodeLeafCount;
    const triIds = this.triIds;
    const verts = this.verts;
    const normals = this.normals;
    const kinds = this.kinds;

    let bestY = -Infinity;
    let bestNy = 1;
    let bestKind = 0;
    let found = false;

    while (sp > 0) {
      const node = stack[--sp];
      const b = node * 6;
      if (
        ox < nb[b] - 1e-5 || ox > nb[b + 3] + 1e-5 ||
        oz < nb[b + 2] - 1e-5 || oz > nb[b + 5] + 1e-5 ||
        nb[b + 4] < (found ? bestY : minRayY) ||
        nb[b + 1] > oy
      ) {
        continue;
      }

      const lc = nLeaf[node];
      if (lc > 0) {
        const start = nLeft[node];
        const meshTable = this.meshTable;
        const triMeshIds = this.triMeshIds;
        for (let i = start; i < start + lc; i++) {
          const tid = triIds[i];
          if (meshTable[triMeshIds[tid]]?.hidden) continue;
          const k = kinds[tid];
          if (excludeWater && k === 3) continue;
          if (onlyWater && k !== 3) continue;
          const nBase = tid * 3;
          let ny = normals[nBase + 1];
          const absNy = Math.abs(ny);
          if (absNy < (requireWalkable ? FLOOR_NORMAL_MIN_Y : 0.12)) continue;

          const v = tid * 9;
          const ax = verts[v], ay = verts[v + 1], az = verts[v + 2];
          const bx = verts[v + 3], by = verts[v + 4], bz = verts[v + 5];
          const cx = verts[v + 6], cy = verts[v + 7], cz = verts[v + 8];

          // 2D XZ barycentric check (works for both CW and CCW = DoubleSide!)
          const v0x = bx - ax, v0z = bz - az;
          const v1x = cx - ax, v1z = cz - az;
          const v2x = ox - ax, v2z = oz - az;
          const det = v0x * v1z - v1x * v0z;
          if (Math.abs(det) < 1e-9) continue;
          const invDet = 1 / det;
          const u = (v2x * v1z - v1x * v2z) * invDet;
          if (u < -1e-4 || u > 1.0001) continue;
          const w = (v0x * v2z - v2x * v0z) * invDet;
          if (w < -1e-4 || u + w > 1.0001) continue;

          const hitY = ay + u * (by - ay) + w * (cy - ay);
          if (hitY <= oy + 1e-3 && hitY >= minRayY && hitY > bestY) {
            bestY = hitY;
            bestNy = absNy;
            bestKind = k;
            found = true;
          }
        }
      } else {
        stack[sp++] = nLeft[node];
        stack[sp++] = nRight[node];
      }
    }

    return found ? { hitY: bestY, ny: bestNy, kind: bestKind } : null;
  }

  /**
   * Mark a shattered small decorative mesh entry as hidden so all BVH queries ignore it immediately.
   */
  hideMesh(meshEntryId) {
    const info = this.meshTable[meshEntryId];
    if (!info) return false;
    info.hidden = true;
    if (info.mesh) info.mesh.visible = false;
    return true;
  }

  /**
   * General 3D raycast (Möller–Trumbore + slab AABB culling, DoubleSide).
   * Direction (dx, dy, dz) must be normalized.
   * Returns { dist, x, y, z, nx, ny, nz, kind, triIdx, meshId, meshInfo } or null.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxDist = 80, opts = null) {
    if (this.triCount === 0 || this.nodeCount === 0) return null;
    const excludeWater = !!(opts && opts.excludeWater);
    const minDist = opts && Number.isFinite(opts.minDist) ? opts.minDist : 0.02;
    const invX = Math.abs(dx) > 1e-9 ? 1 / dx : (dx >= 0 ? 1e9 : -1e9);
    const invY = Math.abs(dy) > 1e-9 ? 1 / dy : (dy >= 0 ? 1e9 : -1e9);
    const invZ = Math.abs(dz) > 1e-9 ? 1 / dz : (dz >= 0 ? 1e9 : -1e9);

    const stack = this._stack;
    let sp = 0;
    stack[sp++] = 0;

    const nb = this.nodeBounds;
    const nLeft = this.nodeLeft;
    const nRight = this.nodeRight;
    const nLeaf = this.nodeLeafCount;
    const triIds = this.triIds;
    const verts = this.verts;
    const normals = this.normals;
    const kinds = this.kinds;
    const triMeshIds = this.triMeshIds;
    const meshTable = this.meshTable;

    let bestT = maxDist;
    let bestTid = -1;
    let bestNx = 0, bestNy = 1, bestNz = 0;

    while (sp > 0) {
      const node = stack[--sp];
      const b = node * 6;

      let t1 = (nb[b] - ox) * invX;
      let t2 = (nb[b + 3] - ox) * invX;
      let tmin = t1 < t2 ? t1 : t2;
      let tmax = t1 > t2 ? t1 : t2;

      t1 = (nb[b + 1] - oy) * invY;
      t2 = (nb[b + 4] - oy) * invY;
      let tymin = t1 < t2 ? t1 : t2;
      let tymax = t1 > t2 ? t1 : t2;
      if (tymin > tmin) tmin = tymin;
      if (tymax < tmax) tmax = tymax;

      t1 = (nb[b + 2] - oz) * invZ;
      t2 = (nb[b + 5] - oz) * invZ;
      let tzmin = t1 < t2 ? t1 : t2;
      let tzmax = t1 > t2 ? t1 : t2;
      if (tzmin > tmin) tmin = tzmin;
      if (tzmax < tmax) tmax = tzmax;

      if (tmax < minDist || tmin > bestT || tmin > tmax) continue;

      const lc = nLeaf[node];
      if (lc > 0) {
        const start = nLeft[node];
        for (let i = start; i < start + lc; i++) {
          const tid = triIds[i];
          if (meshTable[triMeshIds[tid]]?.hidden) continue;
          if (excludeWater && kinds[tid] === 3) continue;

          const v = tid * 9;
          const ax = verts[v], ay = verts[v + 1], az = verts[v + 2];
          const e1x = verts[v + 3] - ax, e1y = verts[v + 4] - ay, e1z = verts[v + 5] - az;
          const e2x = verts[v + 6] - ax, e2y = verts[v + 7] - ay, e2z = verts[v + 8] - az;

          const px = dy * e2z - dz * e2y;
          const py = dz * e2x - dx * e2z;
          const pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-8) continue;

          const invDet = 1 / det;
          const tx = ox - ax, ty = oy - ay, tz = oz - az;
          const u = (tx * px + ty * py + tz * pz) * invDet;
          if (u < -1e-4 || u > 1.0001) continue;

          const qx = ty * e1z - tz * e1y;
          const qy = tz * e1x - tx * e1z;
          const qz = tx * e1y - ty * e1x;
          const vv = (dx * qx + dy * qy + dz * qz) * invDet;
          if (vv < -1e-4 || u + vv > 1.0001) continue;

          const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
          if (t >= minDist && t < bestT) {
            bestT = t;
            bestTid = tid;
            const nb3 = tid * 3;
            let nx = normals[nb3], ny = normals[nb3 + 1], nz = normals[nb3 + 2];
            // Orient hit normal to face incoming ray (DoubleSide!)
            if (nx * dx + ny * dy + nz * dz > 0) {
              nx = -nx; ny = -ny; nz = -nz;
            }
            bestNx = nx; bestNy = ny; bestNz = nz;
          }
        }
      } else {
        // Push farther child first so closer child pops first
        const lChild = nLeft[node];
        const rChild = nRight[node];
        const lb = lChild * 6, rb = rChild * 6;
        const lCx = (nb[lb] + nb[lb + 3]) * 0.5 - ox;
        const lCy = (nb[lb + 1] + nb[lb + 4]) * 0.5 - oy;
        const lCz = (nb[lb + 2] + nb[lb + 5]) * 0.5 - oz;
        const rCx = (nb[rb] + nb[rb + 3]) * 0.5 - ox;
        const rCy = (nb[rb + 1] + nb[rb + 4]) * 0.5 - oy;
        const rCz = (nb[rb + 2] + nb[rb + 5]) * 0.5 - oz;
        const lDot = lCx * dx + lCy * dy + lCz * dz;
        const rDot = rCx * dx + rCy * dy + rCz * dz;
        if (lDot < rDot) {
          stack[sp++] = rChild;
          stack[sp++] = lChild;
        } else {
          stack[sp++] = lChild;
          stack[sp++] = rChild;
        }
      }
    }

    if (bestTid < 0) return null;
    const meshId = triMeshIds[bestTid];
    return {
      dist: bestT,
      x: ox + dx * bestT,
      y: oy + dy * bestT,
      z: oz + dz * bestT,
      nx: bestNx,
      ny: bestNy,
      nz: bestNz,
      kind: kinds[bestTid],
      triIdx: bestTid,
      meshId,
      meshInfo: meshTable[meshId] || null,
    };
  }

  /**
   * Collect triangle indices overlapping an AABB into outArr (returns count).
   */
  queryAABB(minX, minY, minZ, maxX, maxY, maxZ, outArr) {
    if (this.triCount === 0 || this.nodeCount === 0) return 0;
    const stack = this._stack;
    let sp = 0;
    stack[sp++] = 0;

    const nb = this.nodeBounds;
    const nLeft = this.nodeLeft;
    const nRight = this.nodeRight;
    const nLeaf = this.nodeLeafCount;
    const triIds = this.triIds;
    const triMeshIds = this.triMeshIds;
    const meshTable = this.meshTable;
    let count = 0;
    const maxOut = outArr.length;

    while (sp > 0) {
      const node = stack[--sp];
      const b = node * 6;
      if (
        maxX < nb[b] || minX > nb[b + 3] ||
        maxY < nb[b + 1] || minY > nb[b + 4] ||
        maxZ < nb[b + 2] || minZ > nb[b + 5]
      ) {
        continue;
      }
      const lc = nLeaf[node];
      if (lc > 0) {
        const start = nLeft[node];
        for (let i = start; i < start + lc; i++) {
          const tid = triIds[i];
          if (meshTable[triMeshIds[tid]]?.hidden) continue;
          if (count < maxOut) outArr[count++] = tid;
        }
      } else {
        stack[sp++] = nLeft[node];
        stack[sp++] = nRight[node];
      }
    }
    return count;
  }
}

// Reusable scratch struct for closest-point queries (zero GC)
const _cpOut = {
  qx: 0, qy: 0, qz: 0, // closest point on triangle
  sx: 0, sy: 0, sz: 0, // closest point on vertical capsule segment
  distSq: Infinity,
};

/**
 * Closest point on triangle (A, B, C) to point P = (px, py, pz).
 * Writes result into _triPt.{x, y, z}. (Ericson, Real-Time Collision Detection)
 */
const _triPt = { x: 0, y: 0, z: 0 };
function closestPointOnTriangle(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    _triPt.x = ax; _triPt.y = ay; _triPt.z = az;
    return;
  }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    _triPt.x = bx; _triPt.y = by; _triPt.z = bz;
    return;
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    _triPt.x = ax + v * abx;
    _triPt.y = ay + v * aby;
    _triPt.z = az + v * abz;
    return;
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    _triPt.x = cx; _triPt.y = cy; _triPt.z = cz;
    return;
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    _triPt.x = ax + w * acx;
    _triPt.y = ay + w * acy;
    _triPt.z = az + w * acz;
    return;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    _triPt.x = bx + w * (cx - bx);
    _triPt.y = by + w * (cy - by);
    _triPt.z = bz + w * (cz - bz);
    return;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  _triPt.x = ax + abx * v + acx * w;
  _triPt.y = ay + aby * v + acy * w;
  _triPt.z = az + abz * v + acz * w;
}

/**
 * Closest pair between vertical segment [(sx, sy0, sz), (sx, sy1, sz)] and edge [E0, E1].
 */
function testVerticalSegVsEdge(sx, sy0, sy1, sz, e0x, e0y, e0z, e1x, e1y, e1z) {
  const dyS = sy1 - sy0;
  const ex = e1x - e0x, ey = e1y - e0y, ez = e1z - e0z;
  const rx = sx - e0x, ry = sy0 - e0y, rz = sz - e0z;

  const a = dyS * dyS;
  const e = ex * ex + ey * ey + ez * ez;
  const f = ex * rx + ey * ry + ez * rz;

  let s = 0, t = 0;
  if (a <= 1e-10 && e <= 1e-10) {
    s = 0; t = 0;
  } else if (a <= 1e-10) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = dyS * ry;
    if (e <= 1e-10) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = dyS * ey;
      const denom = a * e - b * b;
      s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }

  const py = sy0 + dyS * s;
  const qx = e0x + ex * t;
  const qy = e0y + ey * t;
  const qz = e0z + ez * t;
  const dx = sx - qx, dy = py - qy, dz = sz - qz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 < _cpOut.distSq) {
    _cpOut.distSq = d2;
    _cpOut.sx = sx; _cpOut.sy = py; _cpOut.sz = sz;
    _cpOut.qx = qx; _cpOut.qy = qy; _cpOut.qz = qz;
  }
}

/**
 * Exact closest pair between vertical capsule axis [(cx, y0, cz), (cx, y1, cz)] and triangle (A, B, C).
 * Writes result into _cpOut.
 */
function closestVerticalSegmentToTriangle(
  cx, y0, y1, cz,
  ax, ay, az, bx, by, bz, cx2, cy2, cz2,
  nx, ny, nz
) {
  _cpOut.distSq = Infinity;

  // 1. Check bottom endpoint y0
  closestPointOnTriangle(cx, y0, cz, ax, ay, az, bx, by, bz, cx2, cy2, cz2);
  let dx = cx - _triPt.x, dy = y0 - _triPt.y, dz = cz - _triPt.z;
  let d2 = dx * dx + dy * dy + dz * dz;
  if (d2 < _cpOut.distSq) {
    _cpOut.distSq = d2;
    _cpOut.sx = cx; _cpOut.sy = y0; _cpOut.sz = cz;
    _cpOut.qx = _triPt.x; _cpOut.qy = _triPt.y; _cpOut.qz = _triPt.z;
  }

  // 2. Check top endpoint y1 (if capsule, not sphere)
  if (y1 > y0 + 1e-5) {
    closestPointOnTriangle(cx, y1, cz, ax, ay, az, bx, by, bz, cx2, cy2, cz2);
    dx = cx - _triPt.x; dy = y1 - _triPt.y; dz = cz - _triPt.z;
    d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < _cpOut.distSq) {
      _cpOut.distSq = d2;
      _cpOut.sx = cx; _cpOut.sy = y1; _cpOut.sz = cz;
      _cpOut.qx = _triPt.x; _cpOut.qy = _triPt.y; _cpOut.qz = _triPt.z;
    }

    // 3. Check plane intersection along vertical segment
    if (Math.abs(ny) > 1e-5) {
      const planeD = nx * ax + ny * ay + nz * az;
      const yHit = (planeD - nx * cx - nz * cz) / ny;
      const yClamped = clamp(yHit, y0, y1);
      closestPointOnTriangle(cx, yClamped, cz, ax, ay, az, bx, by, bz, cx2, cy2, cz2);
      dx = cx - _triPt.x; dy = yClamped - _triPt.y; dz = cz - _triPt.z;
      d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < _cpOut.distSq) {
        _cpOut.distSq = d2;
        _cpOut.sx = cx; _cpOut.sy = yClamped; _cpOut.sz = cz;
        _cpOut.qx = _triPt.x; _cpOut.qy = _triPt.y; _cpOut.qz = _triPt.z;
      }
    }

    // 4. Check vertical segment against all 3 triangle edges
    testVerticalSegVsEdge(cx, y0, y1, cz, ax, ay, az, bx, by, bz);
    testVerticalSegVsEdge(cx, y0, y1, cz, bx, by, bz, cx2, cy2, cz2);
    testVerticalSegVsEdge(cx, y0, y1, cz, cx2, cy2, cz2, ax, ay, az);
  }
}

function createEnergyFloorMesh() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
    grad.addColorStop(0, "rgba(72, 245, 226, 0.36)");
    grad.addColorStop(0.55, "rgba(42, 195, 255, 0.18)");
    grad.addColorStop(0.88, "rgba(42, 195, 255, 0.06)");
    grad.addColorStop(1, "rgba(42, 195, 255, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = "rgba(120, 255, 240, 0.52)";
    ctx.lineWidth = 1.4;
    const step = 24;
    for (let x = 0; x <= size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let y = 0; y <= size; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(160, 255, 248, 0.72)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, cx * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const geo = new THREE.CircleGeometry(7.5, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "eden-energy-floor";
  mesh.userData.isEnergyFloor = true;
  mesh.userData.noCollide = true;
  mesh.renderOrder = 2;
  return mesh;
}

export function createFpsRig(opts = {}) {
  const onEvent = opts.onEvent || (() => {});
  const raycaster = new THREE.Raycaster();
  const vUp = new THREE.Vector3(0, 1, 0);
  const vForward = new THREE.Vector3();
  const vRight = new THREE.Vector3();
  const vWish = new THREE.Vector3();
  const vNorm = new THREE.Vector3();
  const vTmp = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const quat = new THREE.Quaternion();
  const normMat = new THREE.Matrix3();

  const bvh = new TriangleBVH();
  const candBuf = new Int32Array(4096);

  let bvhScene = null;
  let bvhBuiltAt = 0;
  let aimMeshes = [];
  let viewModelGroup = null;
  let energyFloorMesh = null;
  let grappleBeamMesh = null;
  let grappleAnchorMesh = null;

  const grappleAnchor = new THREE.Vector3();
  const grappleNormal = new THREE.Vector3(0, 1, 0);
  const mantleStart = new THREE.Vector3();
  const mantleEnd = new THREE.Vector3();
  const vDirTmp = new THREE.Vector3();
  const vMidTmp = new THREE.Vector3();
  let wasWantCrouch = false;
  let wallRunCooldownUntil = 0;
  let wallRunNx = 0;
  let wallRunNz = 0;
  let wallRunTimer = 0;
  let slideTimer = 0;
  let slideDirX = 0;
  let slideDirZ = 0;
  let slideSpeed = 0;
  let mantleElapsed = 0;
  let mantleDuration = 0.27;
  let lastFootstepSide = 1;

  const state = {
    mode: "fly", // Requirement 6: default Fly until Walk / F / deliberate landing
    grounded: false,
    crouching: false,
    sprinting: false,
    swimming: false,
    sliding: false,
    mantling: false,
    wallRunning: false,
    wallRunSide: 0, // -1 left wall, +1 right wall
    grappling: false,
    grappleDist: 0,
    grappleRopeLen: 0,
    noclip: false,
    energyFloor: false,
    energyFloorY: 0,
    isVoidWorld: false,
    colliding: false,
    bvhTriCount: 0,
    gravity: FPS_GRAVITY,
    lastFloorY: null,
    eyeHeight: FPS_STAND_EYE,
    velY: 0,
    altitude: 0,
    coyoteUntil: 0,
    jumpBufferUntil: 0,
    takeoffGuardUntil: 0,
    stepSmoothY: 0,
    bobPhase: 0,
    lastBobSin: 0,
    landingDip: 0,
    recoilZ: 0,
    bobX: 0,
    bobY: 0,
    trauma: 0,
    fovOffset: 0,
    camRoll: 0,
    aimTarget: null,
    aimAccum: 0,
    surface: "portal",
  };

  function addTrauma(amount = 0.25) {
    if (!Number.isFinite(amount)) return state.trauma;
    state.trauma = clamp(state.trauma + Math.max(0, amount), 0, 1);
    return state.trauma;
  }

  function setGravity(g) {
    if (Number.isFinite(g) && g >= 1 && g <= 60) {
      state.gravity = g;
    }
    return state.gravity;
  }

  function ensureGrappleVisuals() {
    if (!grappleBeamMesh) {
      const geo = new THREE.CylinderGeometry(0.022, 0.032, 1, 8, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x48ffe6,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      grappleBeamMesh = new THREE.Mesh(geo, mat);
      grappleBeamMesh.name = "__eden-grapple-beam";
      grappleBeamMesh.userData.noCollide = true;
      grappleBeamMesh.frustumCulled = false;
      grappleBeamMesh.renderOrder = 6;
    }
    if (!grappleAnchorMesh) {
      const rGeo = new THREE.TorusGeometry(0.24, 0.032, 8, 24);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xf7b940,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      grappleAnchorMesh = new THREE.Mesh(rGeo, rMat);
      grappleAnchorMesh.name = "__eden-grapple-anchor";
      grappleAnchorMesh.userData.noCollide = true;
      grappleAnchorMesh.frustumCulled = false;
      grappleAnchorMesh.renderOrder = 6;
    }
  }

  function hideGrappleVisuals() {
    if (grappleBeamMesh) grappleBeamMesh.visible = false;
    if (grappleAnchorMesh) grappleAnchorMesh.visible = false;
  }

  function syncGrappleVisual(scene, pos, yaw, pitch, timeSec) {
    if (!state.grappling || !scene) {
      hideGrappleVisuals();
      return;
    }
    ensureGrappleVisuals();
    if (grappleBeamMesh.parent !== scene) scene.add(grappleBeamMesh);
    if (grappleAnchorMesh.parent !== scene) scene.add(grappleAnchorMesh);
    grappleBeamMesh.visible = true;
    grappleAnchorMesh.visible = true;

    // Anchor beam directly at the left Exosuit wrist launcher!
    quat.setFromEuler(euler.set(pitch, yaw, 0, "YXZ"));
    vTmp.set(-0.14, -0.14, -0.38).applyQuaternion(quat).add(pos);
    vDirTmp.subVectors(grappleAnchor, vTmp);
    const len = Math.max(0.05, vDirTmp.length());
    vMidTmp.addVectors(vTmp, grappleAnchor).multiplyScalar(0.5);
    grappleBeamMesh.position.copy(vMidTmp);
    grappleBeamMesh.scale.set(1, len, 1);
    grappleBeamMesh.quaternion.setFromUnitVectors(vUp, vDirTmp.multiplyScalar(1 / len));

    grappleAnchorMesh.position.copy(grappleAnchor).addScaledVector(grappleNormal, 0.03);
    grappleAnchorMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), grappleNormal);
    const pulse = 1 + Math.sin(timeSec * 14) * 0.16;
    grappleAnchorMesh.scale.setScalar(pulse);
  }

  function startGrapple(origin, dir, scene, maxDist = 64) {
    if (!scene || !origin || !dir) return null;
    refreshColliders(scene, false);
    if (bvh.triCount === 0) return null;
    const dLen = Math.hypot(dir.x, dir.y, dir.z);
    if (dLen < 1e-6) return null;
    const dx = dir.x / dLen, dy = dir.y / dLen, dz = dir.z / dLen;
    const hit = bvh.raycast(origin.x, origin.y, origin.z, dx, dy, dz, maxDist, {
      excludeWater: true,
      minDist: 1.2,
    });
    if (!hit) return null;

    grappleAnchor.set(hit.x, hit.y, hit.z);
    grappleNormal.set(hit.nx, hit.ny, hit.nz);
    state.grappling = true;
    state.grappleDist = hit.dist;
    state.grappleRopeLen = Math.max(2.2, hit.dist * 0.94);
    state.mode = "walk";
    state.grounded = false;
    state.swimming = false;
    state.sliding = false;
    state.wallRunning = false;
    state.wallRunSide = 0;
    state.mantling = false;
    state.isVoidWorld = false;
    addTrauma(0.22);
    onEvent({
      type: "grapple_attach",
      x: hit.x,
      y: hit.y,
      z: hit.z,
      nx: hit.nx,
      ny: hit.ny,
      nz: hit.nz,
      dist: hit.dist,
    });
    return hit;
  }

  function releaseGrapple(vel = null, catapult = true) {
    if (!state.grappling) return false;
    state.grappling = false;
    state.grappleDist = 0;
    state.grappleRopeLen = 0;
    hideGrappleVisuals();
    if (catapult && vel) {
      const hSpd = Math.hypot(vel.x, vel.z);
      if (hSpd > 4.0) {
        state.velY = Math.max(state.velY + 2.4, 5.2);
      }
    }
    onEvent({ type: "grapple_release" });
    return true;
  }

  function getCameraJuice(timeSec = 0) {
    const tr = state.trauma;
    const sq = tr * tr;
    const pitchOff = sq * 0.042 * Math.sin(timeSec * 39.7 + 0.4);
    const yawOff = sq * 0.036 * Math.cos(timeSec * 33.1 + 1.9);
    const rollOff = state.camRoll + sq * 0.055 * Math.sin(timeSec * 44.3 + 2.7);
    return {
      pitchOff,
      yawOff,
      rollOff,
      fovOff: state.fovOffset,
      trauma: tr,
    };
  }

  function invalidateColliders() {
    bvhScene = null;
    bvhBuiltAt = 0;
    bvh.triCount = 0;
    state.bvhTriCount = 0;
    aimMeshes = [];
    releaseGrapple(null, false);
  }

  function refreshColliders(scene, force = false) {
    if (!scene) {
      invalidateColliders();
      return aimMeshes;
    }
    const now = performance.now();
    if (!force && scene === bvhScene && bvh.triCount > 0 && now - bvhBuiltAt < 6000) {
      return aimMeshes;
    }
    bvhScene = scene;
    bvhBuiltAt = now;
    const count = bvh.buildFromScene(scene);
    state.bvhTriCount = count;

    // Collect compact mesh list for aim raycasts
    const list = [];
    scene.traverse((obj) => {
      if (shouldIncludeMesh(obj) && list.length < 320) list.push(obj);
    });
    aimMeshes = list;
    return aimMeshes;
  }

  function syncEnergyFloorVisual(scene, pos) {
    if (!state.energyFloor || !scene) {
      if (energyFloorMesh && energyFloorMesh.parent) {
        energyFloorMesh.parent.remove(energyFloorMesh);
      }
      return;
    }
    if (!energyFloorMesh) {
      energyFloorMesh = createEnergyFloorMesh();
    }
    if (energyFloorMesh.parent !== scene) {
      if (energyFloorMesh.parent) energyFloorMesh.parent.remove(energyFloorMesh);
      scene.add(energyFloorMesh);
    }
    energyFloorMesh.visible = true;
    energyFloorMesh.position.set(pos.x, state.energyFloorY - 0.02, pos.z);
  }

  function setEnergyFloor(enabled, pos = null, scene = null) {
    const next = !!enabled;
    state.energyFloor = next;
    if (next && pos) {
      state.energyFloorY = pos.y - state.eyeHeight;
      state.isVoidWorld = false;
    }
    if (scene && pos) syncEnergyFloorVisual(scene, pos);
    else if (!next && energyFloorMesh && energyFloorMesh.parent) {
      energyFloorMesh.parent.remove(energyFloorMesh);
    }
    onEvent({ type: "energyFloor", enabled: next });
    return next;
  }

  function toggleEnergyFloor(pos = null, scene = null) {
    return setEnergyFloor(!state.energyFloor, pos, scene);
  }

  function setNoclip(enabled) {
    const next = !!enabled;
    state.noclip = next;
    onEvent({ type: "noclip", enabled: next });
    return next;
  }

  function toggleNoclip() {
    return setNoclip(!state.noclip);
  }

  /**
   * Sample real floor & water surface directly beneath (x, feetY + probeUp, z) using Triangle-BVH
   * (plus Energy Floor if enabled). Never fabricates a fake floor in void worlds!
   */
  function sampleFloorY(pos, scene, _pathFallbackY = null, probeUp = 0.85, maxDist = 28) {
    if (scene) refreshColliders(scene, false);
    const feetY = pos.y - state.eyeHeight;
    let solidFloorY = null;
    let waterY = null;
    let surface = "portal";

    if (bvh.triCount > 0) {
      const solidHit = bvh.raycastDown(pos.x, feetY + probeUp, pos.z, maxDist, true, true, false);
      if (solidHit && Number.isFinite(solidHit.hitY)) {
        solidFloorY = solidHit.hitY;
        surface = solidHit.kind === 1 ? "terrain" : solidHit.kind === 2 ? "structure" : "world";
      }
      const waterHit = bvh.raycastDown(pos.x, feetY + Math.max(probeUp, 2.2), pos.z, maxDist + 1.5, true, false, true);
      if (waterHit && Number.isFinite(waterHit.hitY)) {
        // Ignore water surfaces beneath an elevated bridge/dock/floor we're standing on
        if (solidFloorY === null || waterHit.hitY > solidFloorY + 0.04) {
          waterY = waterHit.hitY;
        }
      }
    }

    let floorY = solidFloorY;
    if (waterY !== null && (solidFloorY === null || waterY - solidFloorY > 1.15)) {
      floorY = waterY;
      surface = "water";
    } else if (waterY !== null && solidFloorY !== null && waterY > solidFloorY) {
      surface = "water";
    }

    if (state.energyFloor) {
      if (floorY === null || state.energyFloorY > floorY) {
        if (state.energyFloorY <= feetY + probeUp) {
          floorY = state.energyFloorY;
          solidFloorY = state.energyFloorY;
          surface = "energy";
        }
      }
    }

    state.lastFloorY = floorY;
    return { floorY, solidFloorY, waterY, surface };
  }

  /**
   * Resolve vertical capsule (x, z, feetY..headY, radius) against solid triangles in Triangle-BVH.
   * Queries BVH AABB once per substep and runs Gauss-Seidel deepest-penetration passes over cached candidates.
   * Skips water surface triangles (`kind === 3`) so wading & buoyant swimming work naturally.
   */
  function resolveCapsuleBVH(posObj, feetYRef, capsuleHeight, radius, iterations = 5) {
    const res = {
      x: posObj.x,
      feetY: feetYRef,
      z: posObj.z,
      hitFloor: false,
      hitWall: false,
      hitCeiling: false,
      hitKind: 0,
      wallNx: 0,
      wallNz: 0,
    };
    if (bvh.triCount === 0) return res;

    const verts = bvh.verts;
    const normals = bvh.normals;
    const kinds = bvh.kinds;
    const r2 = radius * radius;

    const qPad = radius + 0.16;
    const nCand = bvh.queryAABB(
      res.x - qPad,
      res.feetY - 0.1,
      res.z - qPad,
      res.x + qPad,
      res.feetY + capsuleHeight + 0.1,
      res.z + qPad,
      candBuf
    );
    if (nCand === 0) return res;

    for (let iter = 0; iter < iterations; iter++) {
      const y0 = res.feetY + radius;
      const y1 = Math.max(y0, res.feetY + capsuleHeight - radius);

      let moved = false;
      let bestPen = 0;
      let pushX = 0, pushY = 0, pushZ = 0;
      let pushNy = 0;
      let pushKind = 0;

      // Resolve deepest penetration first (robust against corner seams & DoubleSide walls)
      for (let i = 0; i < nCand; i++) {
        const tid = candBuf[i];
        const k = kinds[tid];
        if (k === 3) continue; // Water surface is swimmable/wadable, not a solid wall
        const v = tid * 9;
        const n = tid * 3;
        closestVerticalSegmentToTriangle(
          res.x, y0, y1, res.z,
          verts[v], verts[v + 1], verts[v + 2],
          verts[v + 3], verts[v + 4], verts[v + 5],
          verts[v + 6], verts[v + 7], verts[v + 8],
          normals[n], normals[n + 1], normals[n + 2]
        );

        if (_cpOut.distSq >= r2) continue;

        let nx = _cpOut.sx - _cpOut.qx;
        let ny = _cpOut.sy - _cpOut.qy;
        let nz = _cpOut.sz - _cpOut.qz;
        let dist = Math.sqrt(_cpOut.distSq);

        if (dist > 1e-6) {
          const invD = 1 / dist;
          nx *= invD;
          ny *= invD;
          nz *= invD;
        } else {
          // Segment pierced triangle plane directly: push out toward capsule center
          nx = normals[n];
          ny = normals[n + 1];
          nz = normals[n + 2];
          const midY = (y0 + y1) * 0.5;
          const dotC =
            nx * (res.x - _cpOut.qx) +
            ny * (midY - _cpOut.qy) +
            nz * (res.z - _cpOut.qz);
          if (dotC < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          dist = 0;
        }

        const pen = radius - dist;
        if (pen > bestPen) {
          bestPen = pen;
          pushX = nx * pen;
          pushY = ny * pen;
          pushZ = nz * pen;
          pushNy = ny;
          pushKind = k;
        }
      }

      if (bestPen > 1e-5) {
        if (pushNy >= FLOOR_NORMAL_MIN_Y) {
          // Floor contact: push cleanly upward (no sideways slip on gentle slopes)
          const verticalLift = pushY / Math.max(0.62, pushNy);
          res.feetY += Math.min(bestPen * 1.4, Math.max(pushY, verticalLift * 0.85));
          res.hitFloor = true;
          res.hitKind = pushKind;
        } else if (pushNy <= CEIL_NORMAL_MAX_Y) {
          res.x += pushX;
          res.feetY += pushY;
          res.z += pushZ;
          res.hitCeiling = true;
        } else {
          // Wall / steep cliff: push purely horizontally so we don't snag upward on vertical walls
          const horizLen = Math.hypot(pushX, pushZ);
          if (horizLen > 1e-6) {
            const wnx = pushX / horizLen;
            const wnz = pushZ / horizLen;
            const scale = bestPen / horizLen;
            res.x += pushX * Math.min(scale, 1.35);
            res.z += pushZ * Math.min(scale, 1.35);
            res.wallNx += wnx;
            res.wallNz += wnz;
          } else {
            res.x += pushX;
            res.z += pushZ;
          }
          res.hitWall = true;
        }
        moved = true;
      }

      if (!moved) break;
    }

    if (res.hitWall) {
      const wl = Math.hypot(res.wallNx, res.wallNz);
      if (wl > 1e-6) {
        res.wallNx /= wl;
        res.wallNz /= wl;
      }
    }

    return res;
  }

  /**
   * Resolve drone sphere (pos, radius) against Triangle-BVH for Fly-mode anti-clipping.
   */
  function resolveDroneSphereBVH(pos, vel, radius, iterations = 4) {
    if (bvh.triCount === 0) return { hit: false, hitFloor: false, floorY: null, floorKind: 0 };
    const verts = bvh.verts;
    const normals = bvh.normals;
    const kinds = bvh.kinds;
    const r2 = radius * radius;
    let anyHit = false;
    let hitFloor = false;
    let floorY = null;
    let floorKind = 0;

    const qPad = radius + 0.14;
    const nCand = bvh.queryAABB(
      pos.x - qPad, pos.y - qPad, pos.z - qPad,
      pos.x + qPad, pos.y + qPad, pos.z + qPad,
      candBuf
    );
    if (nCand === 0) return { hit: false, hitFloor: false, floorY: null, floorKind: 0 };

    for (let iter = 0; iter < iterations; iter++) {
      let bestPen = 0;
      let bx = 0, by = 0, bz = 0;
      let bNy = 0;
      let bQy = 0;
      let bKind = 0;

      for (let i = 0; i < nCand; i++) {
        const tid = candBuf[i];
        const v = tid * 9;
        const n = tid * 3;
        closestPointOnTriangle(
          pos.x, pos.y, pos.z,
          verts[v], verts[v + 1], verts[v + 2],
          verts[v + 3], verts[v + 4], verts[v + 5],
          verts[v + 6], verts[v + 7], verts[v + 8]
        );
        let dx = pos.x - _triPt.x;
        let dy = pos.y - _triPt.y;
        let dz = pos.z - _triPt.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r2) continue;

        let dist = Math.sqrt(d2);
        let nx, ny, nz;
        if (dist > 1e-6) {
          const inv = 1 / dist;
          nx = dx * inv; ny = dy * inv; nz = dz * inv;
        } else {
          nx = normals[n]; ny = normals[n + 1]; nz = normals[n + 2];
          dist = 0;
        }
        const pen = radius - dist;
        if (pen > bestPen) {
          bestPen = pen;
          bx = nx; by = ny; bz = nz;
          bNy = ny;
          bQy = _triPt.y;
          bKind = kinds[tid];
        }
      }

      if (bestPen > 1e-5) {
        pos.x += bx * bestPen;
        pos.y += by * bestPen;
        pos.z += bz * bestPen;
        if (vel) {
          const vn = vel.x * bx + vel.y * by + vel.z * bz;
          if (vn < 0) {
            vel.x -= bx * vn;
            vel.y -= by * vn;
            vel.z -= bz * vn;
          }
        }
        anyHit = true;
        if (bNy >= FLOOR_NORMAL_MIN_Y) {
          hitFloor = true;
          floorY = bQy;
          floorKind = bKind;
        }
      } else {
        break;
      }
    }

    return { hit: anyHit, hitFloor, floorY, floorKind };
  }

  /**
   * Safe-Spawn onto real floor (or buoyant water surface in ocean worlds) when entering a portal
   * world or activating Walk. Returns { hasFloor, floorY, voidWorld }.
   */
  function findSafeSpawn(scene, pos, _path = null) {
    if (!scene || !pos) return { hasFloor: false, floorY: null, voidWorld: true };
    refreshColliders(scene, false);

    if (bvh.triCount === 0) {
      state.isVoidWorld = !state.energyFloor;
      state.swimming = false;
      return { hasFloor: state.energyFloor, floorY: state.energyFloor ? state.energyFloorY : null, voidWorld: !state.energyFloor };
    }

    // Probe center first, then a wider spiral (up to 8.5m) around spawn across a generous vertical range
    // (+15m down 110m) so aerial-entry worlds find streets/valley floors reliably.
    const offsets = [
      [0, 0],
      [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2],
      [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [-2.5, -2.5],
      [4.8, 0], [-4.8, 0], [0, 4.8], [0, -4.8],
      [8.5, 0], [-8.5, 0], [0, 8.5], [0, -8.5],
    ];

    // Prefer dry solid ground near spawn if available; fall back to water surface (buoyant swim)
    let bestSolid = null;
    let bestWater = null;
    for (let i = 0; i < offsets.length; i++) {
      const ox = pos.x + offsets[i][0];
      const oz = pos.z + offsets[i][1];
      const hit = bvh.raycastDown(ox, pos.y + 15.0, oz, 110.0, true, false, false);
      if (!hit || !Number.isFinite(hit.hitY)) continue;
      if (hit.kind === 3) {
        // Check if there is shallow solid ground just under the water
        const under = bvh.raycastDown(ox, hit.hitY + 0.1, oz, 1.15, true, true, false);
        if (under && Number.isFinite(under.hitY)) {
          bestSolid = { x: ox, z: oz, floorY: under.hitY, kind: under.kind, wading: true };
          break;
        }
        if (!bestWater) bestWater = { x: ox, z: oz, floorY: hit.hitY, kind: 3 };
      } else {
        bestSolid = { x: ox, z: oz, floorY: hit.hitY, kind: hit.kind, wading: false };
        break;
      }
    }

    const best = bestSolid || bestWater;
    if (!best) {
      // Void / space world with no floor!
      state.isVoidWorld = !state.energyFloor;
      state.swimming = false;
      if (state.energyFloor) {
        state.energyFloorY = pos.y - state.eyeHeight;
        syncEnergyFloorVisual(scene, pos);
        return { hasFloor: true, floorY: state.energyFloorY, voidWorld: false };
      }
      // Gently fall back to fly if currently in walk
      if (state.mode === "walk") {
        state.mode = "fly";
        state.grounded = false;
        state.velY = 0;
        onEvent({ type: "void", toFly: true });
      }
      return { hasFloor: false, floorY: null, voidWorld: true };
    }

    state.isVoidWorld = false;
    pos.x = best.x;
    pos.z = best.z;
    const eyeH = state.crouching ? FPS_CROUCH_EYE : FPS_STAND_EYE;
    state.eyeHeight = eyeH;
    const capH = state.crouching ? FPS_CROUCH_HEIGHT : FPS_STAND_HEIGHT;

    if (best.kind === 3) {
      // Spawn floating buoyantly on ocean/lake surface
      const swimFeetY = best.floorY - 0.92;
      const resolved = resolveCapsuleBVH(pos, swimFeetY, capH, FPS_WALL_RADIUS, 5);
      pos.x = resolved.x;
      pos.z = resolved.z;
      pos.y = resolved.feetY + eyeH;
      state.velY = 0;
      state.swimming = state.mode === "walk";
      state.grounded = state.mode === "walk";
      state.surface = "water";
      state.altitude = 0;
      state.lastFloorY = best.floorY;
      state.stepSmoothY = 0;
      return { hasFloor: true, floorY: best.floorY, voidWorld: false };
    }

    // Depenetrate spawn capsule from any adjacent walls/columns/trunks
    const resolved = resolveCapsuleBVH(pos, best.floorY + 0.02, capH, FPS_WALL_RADIUS, 6);
    pos.x = resolved.x;
    pos.z = resolved.z;
    pos.y = resolved.feetY + eyeH;
    state.velY = 0;
    state.swimming = false;
    state.grounded = state.mode === "walk";
    state.surface = best.wading ? "water" : best.kind === 1 ? "terrain" : best.kind === 2 ? "structure" : "portal";
    state.altitude = 0;
    state.lastFloorY = resolved.feetY;
    state.stepSmoothY = 0;
    return { hasFloor: true, floorY: resolved.feetY, voidWorld: false };
  }

  function resolveWallSlide(pos, delta, scene) {
    if (!scene || !delta) return;
    refreshColliders(scene, false);
    const feetY = pos.y - state.eyeHeight;
    const capH = state.crouching ? FPS_CROUCH_HEIGHT : FPS_STAND_HEIGHT;
    const probe = { x: pos.x + delta.x, z: pos.z + delta.z };
    const r = resolveCapsuleBVH(probe, feetY, capH, FPS_WALL_RADIUS, 4);
    delta.x = r.x - pos.x;
    delta.z = r.z - pos.z;
  }

  function ensureViewModelAnchor(camera) {
    if (!camera) return null;
    if (!viewModelGroup) {
      viewModelGroup = new THREE.Group();
      viewModelGroup.name = "eden-fps-viewmodel";
      viewModelGroup.position.set(0.22, -0.2, -0.42);
    }
    if (viewModelGroup.parent !== camera) camera.add(viewModelGroup);
    return viewModelGroup;
  }

  function updateViewModel(dt) {
    state.landingDip += (0 - state.landingDip) * Math.min(1, dt * 15);
    if (Math.abs(state.landingDip) < 4e-4) state.landingDip = 0;
    state.recoilZ += (0 - state.recoilZ) * Math.min(1, dt * 16);
    if (Math.abs(state.recoilZ) < 4e-4) state.recoilZ = 0;
    state.stepSmoothY += (0 - state.stepSmoothY) * Math.min(1, dt * 18);
    if (Math.abs(state.stepSmoothY) < 4e-4) state.stepSmoothY = 0;
    if (viewModelGroup) {
      viewModelGroup.position.set(
        0.22 + state.bobX * 0.45,
        -0.2 + state.bobY * 0.55 + state.landingDip * 0.55,
        -0.42 + state.recoilZ
      );
      viewModelGroup.rotation.set(
        state.landingDip * 0.42 - state.recoilZ * 0.85,
        -state.bobX * 0.65,
        -state.bobX * 0.42
      );
    }
  }

  function raycastAim(origin, dir, scene, portalPos = null, maxDist = 28) {
    if (!origin || !dir) return null;
    let bestDist = maxDist;
    let result = null;
    if (portalPos) {
      vTmp.subVectors(portalPos, origin);
      const proj = vTmp.dot(dir);
      if (proj > 0.3 && proj < bestDist && vTmp.lengthSq() - proj * proj <= 3.6 * 3.6) {
        bestDist = proj;
        result = {
          hit: true,
          distance: Number(proj.toFixed(2)),
          point: [portalPos.x, portalPos.y, portalPos.z],
          normal: [-dir.x, -dir.y, -dir.z],
          kind: "portal",
          name: "PORTAL GATE",
          interactable: true,
        };
      }
    }
    const targets = refreshColliders(scene, false);
    if (targets.length > 0) {
      raycaster.set(origin, dir);
      raycaster.near = 0.12;
      raycaster.far = bestDist;
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0 && hits[0].distance < bestDist) {
        const hit = hits[0];
        vNorm.set(0, 1, 0);
        if (hit.face && hit.object) {
          normMat.getNormalMatrix(hit.object.matrixWorld);
          vNorm.copy(hit.face.normal).applyMatrix3(normMat).normalize();
        }
        const rawName = (hit.object?.name || "").trim();
        const label =
          rawName && !rawName.startsWith("mesh_")
            ? rawName.replace(/[_-]+/g, " ").slice(0, 26).toUpperCase()
            : "WORLD OBJECT";
        result = {
          hit: true,
          distance: Number(hit.distance.toFixed(2)),
          point: [hit.point.x, hit.point.y, hit.point.z],
          normal: [vNorm.x, vNorm.y, vNorm.z],
          kind: "world",
          name: label,
          interactable: hit.distance <= 14,
        };
      }
    }
    state.aimTarget = result;
    return result;
  }

  function triggerJump() {
    if (state.mode !== "walk") return false;
    state.jumpBufferUntil = performance.now() + 140;
    return true;
  }

  function setMode(mode, vel = null, pos = null, scene = null) {
    const next = mode === "walk" ? "walk" : "fly";
    if (next === state.mode) return state.mode;
    state.mode = next;
    if (next === "fly") {
      state.grounded = false;
      state.crouching = false;
      state.swimming = false;
      state.takeoffGuardUntil = performance.now() + 550;
      if (vel) vel.y = Math.max(vel.y, 4.4);
      state.velY = 0;
      onEvent({ type: "mode", toFly: true });
    } else {
      // Transitioning from Fly -> Walk: release naturally under gravity unless pure void!
      state.grounded = false;
      state.swimming = false;
      if (scene && pos) {
        refreshColliders(scene, false);
        const probe = sampleFloorY(pos, scene, null, 12.0, 95);
        if (probe.floorY === null && !state.energyFloor) {
          // Pure void world: cannot stand without energy floor -> stay fly
          state.isVoidWorld = true;
          state.mode = "fly";
          onEvent({ type: "void", toFly: true });
          return state.mode;
        }
        state.isVoidWorld = false;
      }
      state.velY = vel ? clamp(vel.y, -9.5, 2.5) : 0;
      if (vel) vel.y = 0;
      onEvent({ type: "mode", toFly: false });
    }
    return state.mode;
  }

  function toggleWalkFly(vel = null, pos = null, scene = null) {
    return setMode(state.mode === "walk" ? "fly" : "walk", vel, pos, scene);
  }

  function stepPortalWorld({
    dt,
    pos,
    vel,
    yaw,
    pitch,
    keys,
    scene,
    baseWorldSpeed = 8.5,
    flySpeedMult = 1,
    pathFallbackY = null,
    allowInertia = true,
    isVr = false,
  }) {
    const stepDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.05);
    const now = performance.now();
    const timeSec = now * 0.001;
    if (scene) refreshColliders(scene, false);

    // Decay camera trauma smoothly (EZ-Camera-Shake quadratic model)
    if (state.trauma > 0) {
      state.trauma = Math.max(0, state.trauma - stepDt * 1.48);
    }

    const moveFwd = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
    const moveRight = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const moveUp = (keys.up || keys.jump ? 1 : 0) - (keys.down || keys.crouch ? 1 : 0);

    vForward.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
    vRight.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

    state.colliding = false;

    // Active Ledge-Mantle / Vault interpolation (Traverser-inspired)
    if (state.mantling && state.mode === "walk") {
      mantleElapsed += stepDt;
      const t = clamp(mantleElapsed / mantleDuration, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      const arc = Math.sin(t * Math.PI) * 0.24;
      pos.x = mantleStart.x + (mantleEnd.x - mantleStart.x) * ease;
      pos.z = mantleStart.z + (mantleEnd.z - mantleStart.z) * ease;
      pos.y = mantleStart.y + (mantleEnd.y - mantleStart.y) * ease + arc;
      vel.multiplyScalar(Math.exp(-stepDt * 4));
      state.velY = 0;
      state.grounded = t >= 0.96;
      state.eyeHeight += (FPS_STAND_EYE - state.eyeHeight) * (1 - Math.exp(-stepDt * 16));
      if (t >= 1) {
        state.mantling = false;
        state.grounded = true;
        pos.copy(mantleEnd);
        vel.x = vForward.x * 3.8;
        vel.z = vForward.z * 3.8;
        state.landingDip = -0.045;
      }
      syncEnergyFloorVisual(scene, pos);
      syncGrappleVisual(scene, pos, yaw, pitch, timeSec);
      updateViewModel(stepDt);
      return state;
    }

    if (state.mode === "walk") {
      const wantCrouch = !!(keys.crouch || keys.slow) && !state.swimming;
      const crouchJustPressed = wantCrouch && !wasWantCrouch;
      wasWantCrouch = wantCrouch;

      const hasInput = moveFwd !== 0 || moveRight !== 0;
      const curHSpeed = Math.hypot(vel.x, vel.z);

      // Power Slide initiation (Shift + C/Ctrl while grounded & moving fast)
      if (
        crouchJustPressed &&
        state.grounded &&
        !state.swimming &&
        !state.sliding &&
        (keys.turbo || curHSpeed >= 6.4) &&
        curHSpeed >= 4.2
      ) {
        state.sliding = true;
        slideTimer = 0.78;
        const len = Math.max(1e-4, curHSpeed);
        slideDirX = vel.x / len;
        slideDirZ = vel.z / len;
        slideSpeed = clamp(curHSpeed * 1.42, 10.6, 15.2);
        addTrauma(0.14);
        onEvent({ type: "slide", surface: state.surface, x: pos.x, y: pos.y - state.eyeHeight, z: pos.z });
      }

      if (state.sliding) {
        slideTimer -= stepDt;
        slideSpeed *= Math.exp(-stepDt * 1.65);
        // Gentle lateral steering during slide
        if (moveRight !== 0) {
          slideDirX += vRight.x * moveRight * stepDt * 0.9;
          slideDirZ += vRight.z * moveRight * stepDt * 0.9;
          const nL = Math.hypot(slideDirX, slideDirZ) || 1;
          slideDirX /= nL;
          slideDirZ /= nL;
        }
        if (slideTimer <= 0 || slideSpeed < 3.4 || !wantCrouch || state.swimming || state.grappling) {
          state.sliding = false;
        }
      }

      state.crouching = wantCrouch || state.sliding;
      const targetEye = state.crouching ? FPS_CROUCH_EYE : FPS_STAND_EYE;
      state.eyeHeight += (targetEye - state.eyeHeight) * (1 - Math.exp(-stepDt * 16));
      const capH = state.crouching ? FPS_CROUCH_HEIGHT : FPS_STAND_HEIGHT;

      state.sprinting = !!(keys.turbo && !state.crouching && moveFwd > 0);
      const baseSpeed = clamp(baseWorldSpeed * 0.56, 4.6, 8.8) * clamp(flySpeedMult, 0.5, 2.2);
      const swimMult = state.swimming ? 0.78 : 1.0;
      const maxSpeed =
        (state.crouching ? baseSpeed * 0.52 : state.sprinting ? baseSpeed * 1.68 : baseSpeed) * swimMult;

      vWish.set(0, 0, 0);
      if (moveFwd !== 0) vWish.addScaledVector(vForward, moveFwd);
      if (moveRight !== 0) vWish.addScaledVector(vRight, moveRight);
      if (vWish.lengthSq() > 1e-6) vWish.normalize().multiplyScalar(maxSpeed);

      if (state.sliding) {
        vel.x = slideDirX * slideSpeed;
        vel.z = slideDirZ * slideSpeed;
      } else if (state.grappling) {
        // Pendulum air steering while swinging on tether
        vel.x += vWish.x * stepDt * 1.45;
        vel.z += vWish.z * stepDt * 1.45;
        vel.x *= Math.exp(-stepDt * 0.25);
        vel.z *= Math.exp(-stepDt * 0.25);
      } else {
        // Crisp FPS ground response (high accel & instant stop friction, buoyant water drag, moderate air control)
        const accelRate = state.swimming
          ? hasInput
            ? 12
            : 10
          : state.grounded
            ? hasInput
              ? 22
              : 28
            : state.wallRunning
              ? 12
              : 5.4;
        const blend = 1 - Math.exp(-stepDt * accelRate);
        vel.x += (vWish.x - vel.x) * blend;
        vel.z += (vWish.z - vel.z) * blend;
        if (!hasInput && !state.wallRunning && vel.x * vel.x + vel.z * vel.z < 1e-3) {
          vel.x = 0;
          vel.z = 0;
        }
      }

      const wasGrounded = state.grounded;
      let jumped = false;
      if (state.grounded || state.swimming) {
        state.coyoteUntil = now + 120;
        state.wallRunning = false;
        state.wallRunSide = 0;
        wallRunTimer = 0;
      }

      // Wall-Run detection & maintenance while airborne & moving forward along a steep BVH wall
      if (
        !state.grounded &&
        !state.swimming &&
        !state.grappling &&
        !state.noclip &&
        bvh.triCount > 0 &&
        moveFwd > 0 &&
        now > wallRunCooldownUntil
      ) {
        const curSpd = Math.hypot(vel.x, vel.z);
        const probeY = pos.y - state.eyeHeight + 1.05;
        if (curSpd > 3.6 && state.velY > -9.0 && wallRunTimer < 1.45) {
          const rHit = bvh.raycast(pos.x, probeY, pos.z, vRight.x, 0, vRight.z, 0.78, { excludeWater: true });
          const lHit = bvh.raycast(pos.x, probeY, pos.z, -vRight.x, 0, -vRight.z, 0.78, { excludeWater: true });
          let side = 0;
          let hit = null;
          if (rHit && Math.abs(rHit.ny) < 0.34 && (!lHit || rHit.dist <= lHit.dist)) {
            side = 1;
            hit = rHit;
          } else if (lHit && Math.abs(lHit.ny) < 0.34) {
            side = -1;
            hit = lHit;
          }
          if (hit) {
            if (!state.wallRunning) {
              state.wallRunning = true;
              state.velY = Math.max(state.velY, 1.4);
              onEvent({ type: "wallrun_start", side, surface: "structure" });
            }
            state.wallRunSide = side;
            wallRunNx = hit.nx;
            wallRunNz = hit.nz;
            wallRunTimer += stepDt;
            // Drive horizontal velocity cleanly along wall tangent
            const tx = -hit.nz * side;
            const tz = hit.nx * side;
            const dotF = tx * vForward.x + tz * vForward.z;
            const dirSign = dotF >= 0 ? 1 : -1;
            const runSpd = Math.max(curSpd, baseSpeed * 1.48);
            vel.x = tx * dirSign * runSpd;
            vel.z = tz * dirSign * runSpd;
          } else {
            state.wallRunning = false;
            state.wallRunSide = 0;
          }
        } else {
          state.wallRunning = false;
          state.wallRunSide = 0;
        }
      } else if (state.wallRunning) {
        state.wallRunning = false;
        state.wallRunSide = 0;
      }

      // Jump / Slide-Jump / Wall-Jump
      if (now <= state.jumpBufferUntil) {
        if (state.wallRunning) {
          // Diagonal Wall-Jump!
          state.velY = FPS_JUMP_VEL * 1.06;
          vel.x += wallRunNx * 7.2 + vForward.x * 2.2;
          vel.z += wallRunNz * 7.2 + vForward.z * 2.2;
          state.wallRunning = false;
          state.wallRunSide = 0;
          wallRunTimer = 0;
          wallRunCooldownUntil = now + 260;
          state.jumpBufferUntil = 0;
          jumped = true;
          addTrauma(0.18);
          onEvent({ type: "walljump", surface: "structure" });
        } else if (state.grounded || state.swimming || now <= state.coyoteUntil) {
          state.velY = state.swimming ? FPS_JUMP_VEL * 0.94 : FPS_JUMP_VEL;
          if (state.sliding) {
            // Momentum slide-jump boost
            vel.x *= 1.14;
            vel.z *= 1.14;
            state.sliding = false;
          }
          state.grounded = false;
          state.swimming = false;
          state.coyoteUntil = 0;
          state.jumpBufferUntil = 0;
          jumped = true;
          onEvent({ type: "jump", surface: state.surface });
        }
      }

      // Gravity (reduced during Wall-Run, full during Jump/Fall/Grapple Swing)
      if (!state.grounded && !state.swimming) {
        const effGrav = state.wallRunning ? state.gravity * 0.16 : state.gravity;
        state.velY = Math.max(-38, state.velY - effGrav * stepDt);
      }

      // Pendulum + Reel-In Grappling Hook Constraint (DestroHook-inspired)
      if (state.grappling) {
        const toAx = grappleAnchor.x - pos.x;
        const toAy = grappleAnchor.y - pos.y;
        const toAz = grappleAnchor.z - pos.z;
        const dist = Math.hypot(toAx, toAy, toAz);
        state.grappleDist = dist;

        if (dist < 2.15) {
          // Reached anchor -> clean vault release
          state.velY = Math.max(state.velY, 6.2);
          releaseGrapple(vel, false);
        } else {
          const invD = 1 / dist;
          const dirX = toAx * invD, dirY = toAy * invD, dirZ = toAz * invD;
          // Holding Space reels the tether in rapidly!
          if (keys.jump || keys.up) {
            state.grappleRopeLen = Math.max(2.0, state.grappleRopeLen - stepDt * 19.5);
            const pullAccel = 34.0;
            vel.x += dirX * pullAccel * stepDt;
            state.velY += dirY * pullAccel * stepDt;
            vel.z += dirZ * pullAccel * stepDt;
          }
          // Enforce pendulum constraint whenever rope is taut
          if (dist >= state.grappleRopeLen) {
            const stretch = dist - state.grappleRopeLen;
            const springK = 26.0;
            vel.x += dirX * stretch * springK * stepDt;
            state.velY += dirY * stretch * springK * stepDt;
            vel.z += dirZ * stretch * springK * stepDt;
            // Remove outward velocity component along the rope to create pure pendulum swing
            const vRad = vel.x * dirX + state.velY * dirY + vel.z * dirZ;
            if (vRad < 0) {
              vel.x -= dirX * vRad;
              state.velY -= dirY * vRad;
              vel.z -= dirZ * vRad;
            }
          }
          // Clamp max swing velocity so sub-stepping stays razor-solid
          const spd3 = Math.hypot(vel.x, state.velY, vel.z);
          if (spd3 > 28) {
            const sc = 28 / spd3;
            vel.x *= sc;
            state.velY *= sc;
            vel.z *= sc;
          }
        }
      }

      // Sub-stepped capsule movement against Triangle-BVH (prevents tunneling!)
      const totalDx = vel.x * stepDt;
      const totalDz = vel.z * stepDt;
      const totalDy = state.grounded && !state.swimming && !jumped && !state.grappling ? -0.025 : state.velY * stepDt;
      const moveDist = Math.hypot(totalDx, totalDy, totalDz);
      const subSteps = Math.min(8, Math.max(1, Math.ceil(moveDist / (FPS_WALL_RADIUS * 0.42))));
      const subDx = totalDx / subSteps;
      const subDy = totalDy / subSteps;
      const subDz = totalDz / subSteps;

      let feetY = pos.y - state.eyeHeight;
      let landedThisFrame = false;
      let hitAnyFloor = false;
      let hitAnyWall = false;
      let lastWallNx = 0;
      let lastWallNz = 0;
      let hitKind = 0;
      const preImpactVelY = state.velY;

      for (let s = 0; s < subSteps; s++) {
        const prevX = pos.x;
        const prevFeetY = feetY;
        const prevZ = pos.z;

        pos.x += subDx;
        pos.z += subDz;
        feetY += subDy;

        if (!state.noclip && bvh.triCount > 0) {
          const res = resolveCapsuleBVH(pos, feetY, capH, FPS_WALL_RADIUS, 5);
          pos.x = res.x;
          feetY = res.feetY;
          pos.z = res.z;

          if (res.hitCeiling && state.velY > 0) {
            state.velY = 0;
          }
          if (res.hitFloor) {
            hitAnyFloor = true;
            hitKind = res.hitKind;
            if (state.velY <= 0) {
              state.velY = 0;
              landedThisFrame = true;
            }
          }

          // Stair step-up up to FPS_STEP_UP (~0.62m) when horizontally obstructed near ground/water
          if (res.hitWall) {
            let steppedUp = false;
            const horizMoveSq = subDx * subDx + subDz * subDz;
            if (
              horizMoveSq > 1e-8 &&
              (wasGrounded || hitAnyFloor || state.grounded || state.swimming)
            ) {
              const hLen = Math.sqrt(horizMoveSq);
              const dirX = subDx / hLen;
              const dirZ = subDz / hLen;
              const edgeX = prevX + dirX * (FPS_WALL_RADIUS + 0.08);
              const edgeZ = prevZ + dirZ * (FPS_WALL_RADIUS + 0.08);
              let stepHit = bvh.raycastDown(
                edgeX,
                prevFeetY + FPS_STEP_UP + 0.06,
                edgeZ,
                FPS_STEP_UP + 0.16,
                true,
                true,
                false
              );
              if (!stepHit || stepHit.hitY <= prevFeetY + 0.015) {
                stepHit = bvh.raycastDown(
                  prevX + subDx,
                  prevFeetY + FPS_STEP_UP + 0.06,
                  prevZ + subDz,
                  FPS_STEP_UP + 0.16,
                  true,
                  true,
                  false
                );
              }
              if (
                stepHit &&
                stepHit.hitY > prevFeetY + 0.015 &&
                stepHit.hitY <= prevFeetY + FPS_STEP_UP + 0.025
              ) {
                const tryX = prevX + subDx + dirX * 0.04;
                const tryZ = prevZ + subDz + dirZ * 0.04;
                const candidate = resolveCapsuleBVH(
                  { x: tryX, z: tryZ },
                  stepHit.hitY + 0.01,
                  capH,
                  FPS_WALL_RADIUS,
                  4
                );
                const movedDistNormal = Math.hypot(pos.x - prevX, pos.z - prevZ);
                const movedDistStep = Math.hypot(candidate.x - prevX, candidate.z - prevZ);
                if (!candidate.hitCeiling && movedDistStep > movedDistNormal + 1e-4) {
                  const dyStep = candidate.feetY - prevFeetY;
                  pos.x = candidate.x;
                  pos.z = candidate.z;
                  feetY = candidate.feetY;
                  state.stepSmoothY = clamp(state.stepSmoothY - dyStep, -FPS_STEP_UP, FPS_STEP_UP);
                  hitAnyFloor = true;
                  steppedUp = true;
                  landedThisFrame = true;
                  state.velY = 0;
                }
              }
            }
            if (!steppedUp) {
              hitAnyWall = true;
              lastWallNx = res.wallNx;
              lastWallNz = res.wallNz;
            }
          }
        }

        // Solid Energy Floor collision (when toggled via G)
        if (state.energyFloor && feetY <= state.energyFloorY && state.velY <= 0) {
          feetY = state.energyFloorY;
          state.velY = 0;
          hitAnyFloor = true;
          landedThisFrame = true;
          state.surface = "energy";
        }
      }

      // Ledge-Mantle / Obstacle Vault probe (Traverser-inspired):
      // Triggered when pressing/holding Space against a 0.64m..2.18m high ledge with clear top standing space!
      if (
        hitAnyWall &&
        !state.mantling &&
        !state.grappling &&
        !state.noclip &&
        bvh.triCount > 0 &&
        moveFwd > 0 &&
        (keys.jump || now <= state.jumpBufferUntil || (!state.grounded && state.velY > -2.2))
      ) {
        const probeDist = FPS_WALL_RADIUS + 0.42;
        const ledgeX = pos.x + vForward.x * probeDist;
        const ledgeZ = pos.z + vForward.z * probeDist;
        const ledgeHit = bvh.raycastDown(
          ledgeX,
          feetY + 2.22,
          ledgeZ,
          1.62,
          true,
          true,
          false
        );
        if (ledgeHit && ledgeHit.hitY > feetY + FPS_STEP_UP + 0.02 && ledgeHit.hitY <= feetY + 2.18) {
          // Verify headroom above ledge top (no low ceiling blocking standing capsule)
          const headCheck = resolveCapsuleBVH(
            { x: ledgeX, z: ledgeZ },
            ledgeHit.hitY + 0.04,
            FPS_STAND_HEIGHT,
            FPS_WALL_RADIUS * 0.9,
            3
          );
          if (!headCheck.hitCeiling && !headCheck.hitWall) {
            state.mantling = true;
            state.sliding = false;
            state.wallRunning = false;
            state.wallRunSide = 0;
            state.jumpBufferUntil = 0;
            mantleElapsed = 0;
            mantleDuration = clamp(0.2 + (ledgeHit.hitY - feetY) * 0.06, 0.22, 0.34);
            mantleStart.set(pos.x, feetY + state.eyeHeight, pos.z);
            mantleEnd.set(headCheck.x, headCheck.feetY + FPS_STAND_EYE, headCheck.z);
            addTrauma(0.14);
            onEvent({ type: "mantle", height: ledgeHit.hitY - feetY, x: ledgeX, y: ledgeHit.hitY, z: ledgeZ });
          }
        }
      }

      // Project horizontal velocity along wall tangent so sliding is silky-smooth with zero sticky buildup!
      if (hitAnyWall && (lastWallNx !== 0 || lastWallNz !== 0)) {
        const vn = vel.x * lastWallNx + vel.z * lastWallNz;
        if (vn < 0) {
          vel.x -= lastWallNx * vn;
          vel.z -= lastWallNz * vn;
        }
      }

      // Ground-follow snap when walking downhill / down stairs (solid floor first)
      if (!hitAnyFloor && wasGrounded && !state.swimming && !jumped && !state.grappling && state.velY <= 0 && !state.noclip) {
        const solidSnap =
          bvh.triCount > 0
            ? bvh.raycastDown(pos.x, feetY + 0.14, pos.z, 0.58, true, true, false)
            : null;
        if (solidSnap && feetY - solidSnap.hitY >= -0.02 && feetY - solidSnap.hitY <= 0.46) {
          feetY = solidSnap.hitY;
          state.velY = 0;
          hitAnyFloor = true;
          hitKind = solidSnap.kind;
        }
      }

      // Portal Water Wading & Buoyant Swimming check (`kind === 3` oceans, lakes, rivers)
      let inDeepWater = false;
      let wadingInWater = false;
      if (!state.noclip && bvh.triCount > 0) {
        const waterHit = bvh.raycastDown(pos.x, feetY + 2.6, pos.z, 5.5, true, false, true);
        if (waterHit && Number.isFinite(waterHit.hitY)) {
          const wY = waterHit.hitY;
          const solidUnder = bvh.raycastDown(pos.x, wY + 0.1, pos.z, 4.0, true, true, false);
          const waterDepth = solidUnder ? wY - solidUnder.hitY : Infinity;
          if (waterDepth > 1.15 && feetY <= wY - 0.55 && (!jumped || state.velY <= 0)) {
            inDeepWater = true;
            const waveBob = isVr ? 0 : Math.sin(now * 0.0028 + pos.x * 0.15 + pos.z * 0.12) * 0.042;
            const targetSwimFeetY = wY - 0.92 + waveBob;
            const buoyRate = 1 - Math.exp(-stepDt * 10.5);
            feetY += (targetSwimFeetY - feetY) * buoyRate;
            state.velY *= Math.exp(-stepDt * 9);
            if (Math.abs(targetSwimFeetY - feetY) < 0.25) state.velY = 0;
            hitAnyFloor = true;
            hitKind = 3;
          } else if (hitAnyFloor && feetY < wY - 0.04 && feetY >= wY - 1.2) {
            wadingInWater = true;
          }
        }
      }
      state.swimming = inDeepWater;

      // If walking off a cliff into pure void (no floor or water anywhere below within 50m), gently engage Fly
      if (!hitAnyFloor && !state.swimming && !state.grappling && !state.energyFloor && !state.noclip && state.velY < -3.5) {
        const voidCheck =
          bvh.triCount > 0 ? bvh.raycastDown(pos.x, feetY + 0.5, pos.z, 55, true, false, false) : null;
        if (!voidCheck && feetY < (Number.isFinite(bvh.sceneMinY) ? bvh.sceneMinY - 12 : -18)) {
          state.isVoidWorld = true;
          state.mode = "fly";
          state.grounded = false;
          state.swimming = false;
          state.velY = 0;
          vel.y = 1.5;
          pos.y = feetY + state.eyeHeight;
          onEvent({ type: "void", toFly: true });
          syncGrappleVisual(scene, pos, yaw, pitch, timeSec);
          updateViewModel(stepDt);
          return state;
        }
      }

      if (hitAnyFloor && !wasGrounded && landedThisFrame) {
        const impact = clamp(Math.abs(preImpactVelY) / 14, 0, 1);
        if (impact > 0.12) {
          state.landingDip = -clamp(0.03 + impact * 0.09, 0.03, 0.12);
          if (impact > 0.28) addTrauma(impact * 0.36);
          onEvent({
            type: "land",
            impact,
            surface: inDeepWater || wadingInWater ? "water" : state.surface,
            x: pos.x,
            y: feetY,
            z: pos.z,
          });
        }
      }

      state.colliding = hitAnyWall;
      state.grounded = hitAnyFloor;
      pos.y = feetY + state.eyeHeight;

      if (inDeepWater || wadingInWater || hitKind === 3) state.surface = "water";
      else if (hitKind === 1) state.surface = "terrain";
      else if (hitKind === 2) state.surface = "structure";
      else if (!state.energyFloor) state.surface = "portal";

      const floorProbe = sampleFloorY(pos, scene, pathFallbackY, 1.2, 35);
      state.altitude = state.swimming
        ? 0
        : floorProbe.floorY !== null
          ? Math.max(0, feetY - floorProbe.floorY)
          : Math.max(0, feetY);

      const hSpeed = Math.hypot(vel.x, vel.z);
      if ((state.grounded || state.swimming || state.wallRunning) && !state.sliding && hSpeed > 0.45) {
        const freq = state.swimming
          ? 5.8
          : state.wallRunning
            ? 14.2
            : state.sprinting
              ? 12.6
              : state.crouching
                ? 6.4
                : 9.4;
        state.bobPhase += stepDt * freq * clamp(hSpeed / Math.max(1, baseSpeed), 0.45, 1.45);
        const sVal = Math.sin(state.bobPhase);
        if (isVr) {
          state.bobX = 0;
          state.bobY = 0;
        } else {
          const amp = state.swimming
            ? 0.022
            : state.sprinting || state.wallRunning
              ? 0.04
              : state.crouching
                ? 0.015
                : 0.026;
          state.bobY = sVal * amp;
          state.bobX = Math.cos(state.bobPhase * 0.5) * (amp * 0.55);
        }
        if (state.lastBobSin >= -0.75 && sVal < -0.75) {
          lastFootstepSide = -lastFootstepSide;
          onEvent({
            type: "footstep",
            surface: state.surface,
            sprinting: state.sprinting,
            crouching: state.crouching,
            wallRunning: state.wallRunning,
            side: lastFootstepSide,
            x: pos.x + vRight.x * lastFootstepSide * 0.16,
            y: feetY,
            z: pos.z + vRight.z * lastFootstepSide * 0.16,
            yaw,
          });
        }
        state.lastBobSin = sVal;
      } else {
        state.bobX *= Math.max(0, 1 - stepDt * 10);
        state.bobY *= Math.max(0, 1 - stepDt * 10);
        state.lastBobSin = 0;
      }

      // Dynamic Camera Juice: FoV Kick & Smooth Roll Bank (Wall-Run / Slide / Grapple)
      const targetFovOff = state.grappling
        ? 10.5
        : state.sliding
          ? 9.0
          : state.wallRunning
            ? 6.8
            : state.sprinting && hSpeed > 4.5
              ? 5.5
              : 0;
      state.fovOffset += (targetFovOff - state.fovOffset) * (1 - Math.exp(-stepDt * 8.5));

      const targetRoll = state.wallRunning
        ? state.wallRunSide * -0.165
        : state.sliding
          ? -0.055
          : 0;
      state.camRoll += (targetRoll - state.camRoll) * (1 - Math.exp(-stepDt * 10.5));
    } else {
      // === FLY MODE (with solid drone anti-clipping + optional Noclip N + intentional-only auto-land) ===
      state.grounded = false;
      state.crouching = false;
      state.swimming = false;
      state.sprinting = !!keys.turbo;
      state.bobX *= Math.max(0, 1 - stepDt * 10);
      state.bobY *= Math.max(0, 1 - stepDt * 10);
      state.eyeHeight += (FPS_STAND_EYE - state.eyeHeight) * (1 - Math.exp(-stepDt * 10));

      quat.setFromEuler(euler.set(pitch, yaw, 0, "YXZ"));
      vForward.set(0, 0, -1).applyQuaternion(quat);
      vRight.set(1, 0, 0).applyQuaternion(quat);

      vWish.set(0, 0, 0);
      if (moveFwd !== 0) vWish.addScaledVector(vForward, moveFwd);
      if (moveRight !== 0) vWish.addScaledVector(vRight, moveRight);
      if (moveUp !== 0) vWish.y += moveUp;
      if (vWish.lengthSq() > 1e-6) vWish.normalize();

      const speedMult = keys.turbo ? 2.6 : keys.slow ? 0.35 : 1.0;
      const flySpeed = Math.max(3.0, baseWorldSpeed * flySpeedMult) * speedMult;
      vWish.multiplyScalar(flySpeed);

      const damp = allowInertia ? 5.5 : 14;
      vel.lerp(vWish, 1 - Math.exp(-stepDt * damp));
      if (vWish.lengthSq() === 0 && vel.lengthSq() < 1e-5) vel.set(0, 0, 0);

      // Sub-stepped drone movement
      const totalDx = vel.x * stepDt;
      const totalDy = vel.y * stepDt;
      const totalDz = vel.z * stepDt;
      const moveDist = Math.hypot(totalDx, totalDy, totalDz);
      const subSteps = state.noclip
        ? 1
        : Math.min(8, Math.max(1, Math.ceil(moveDist / (FPS_FLY_RADIUS * 0.45))));

      let droneHitFloor = false;
      let droneFloorY = null;
      let droneFloorKind = 0;
      let anyHit = false;
      const preVelY = vel.y;

      for (let s = 0; s < subSteps; s++) {
        pos.x += totalDx / subSteps;
        pos.y += totalDy / subSteps;
        pos.z += totalDz / subSteps;

        if (!state.noclip && bvh.triCount > 0) {
          const hit = resolveDroneSphereBVH(pos, vel, FPS_FLY_RADIUS, 4);
          if (hit.hit) anyHit = true;
          if (hit.hitFloor) {
            droneHitFloor = true;
            droneFloorY = hit.floorY;
            droneFloorKind = hit.floorKind;
          }
        }
        if (!state.noclip && state.energyFloor && pos.y < state.energyFloorY + FPS_FLY_RADIUS) {
          pos.y = state.energyFloorY + FPS_FLY_RADIUS;
          if (vel.y < 0) vel.y = 0;
          droneHitFloor = true;
          droneFloorY = state.energyFloorY;
          droneFloorKind = 2;
        }
      }

      state.colliding = anyHit;
      const floorInfo = sampleFloorY(pos, scene, pathFallbackY, 1.5, 45);
      state.surface = floorInfo.surface;

      const effectiveFloorY = droneFloorY !== null ? droneFloorY : floorInfo.floorY;
      const landingOnWater =
        droneFloorKind === 3 ||
        (droneFloorY === null &&
          floorInfo.waterY !== null &&
          (floorInfo.solidFloorY === null || floorInfo.waterY - floorInfo.solidFloorY > 1.15));

      if (effectiveFloorY !== null) {
        const eyeDistToFloor = pos.y - (effectiveFloorY + FPS_STAND_EYE);
        state.altitude = Math.max(0, pos.y - effectiveFloorY);

        // Requirement 4: Auto-land ONLY when deliberately flying downward and touching ground/water!
        // Low horizontal skimming MUST stay in Fly mode!
        const deliberateDown = !!(
          keys.down ||
          keys.crouch ||
          (moveFwd > 0 && pitch < -0.22)
        );
        const ascending = !!(keys.up || keys.jump || (moveFwd > 0 && pitch > 0.15));
        const nearGround = droneHitFloor || eyeDistToFloor <= 0.18 || pos.y - effectiveFloorY <= FPS_STAND_EYE + 0.18;

        if (
          !state.noclip &&
          now > state.takeoffGuardUntil &&
          deliberateDown &&
          !ascending &&
          preVelY < -0.65 &&
          nearGround
        ) {
          state.mode = "walk";
          state.grounded = true;
          state.eyeHeight = FPS_STAND_EYE;
          if (landingOnWater) {
            state.swimming = true;
            state.surface = "water";
            pos.y = effectiveFloorY - 0.92 + FPS_STAND_EYE;
          } else {
            state.swimming = false;
            pos.y = effectiveFloorY + FPS_STAND_EYE;
          }
          const impact = clamp(Math.abs(preVelY) / 12, 0.22, 1);
          vel.y = 0;
          state.velY = 0;
          state.landingDip = -clamp(0.035 + impact * 0.08, 0.035, 0.11);
          onEvent({ type: "land", impact, surface: state.surface });
        } else if (!state.noclip && pos.y < effectiveFloorY + FPS_FLY_RADIUS) {
          pos.y = effectiveFloorY + FPS_FLY_RADIUS;
          if (vel.y < 0) vel.y = 0;
        }
      } else {
        state.altitude = Math.max(0, pos.y);
      }
      // Decay FoV/roll smoothly in Fly mode
      const flyFovTarget = state.sprinting && moveFwd > 0 ? 7.5 : 0;
      state.fovOffset += (flyFovTarget - state.fovOffset) * (1 - Math.exp(-stepDt * 8));
      state.camRoll *= Math.exp(-stepDt * 10);
      state.sliding = false;
      state.mantling = false;
      state.wallRunning = false;
      state.wallRunSide = 0;
      if (state.grappling) releaseGrapple(vel, false);
    }

    syncEnergyFloorVisual(scene, pos);
    syncGrappleVisual(scene, pos, yaw, pitch, timeSec);
    updateViewModel(stepDt);
    return state;
  }

  /**
   * Eden mini-world inside Portals VR/desktop iframe (kept compatible + intentional-only auto-land).
   */
  function stepEdenSphere({
    dt,
    pos,
    vel,
    forwardDir,
    rightDir,
    keys,
    edenWorld,
    flySpeedMult = 1,
    isVr = false,
  }) {
    if (!edenWorld || !edenWorld.getSurfaceRadius) return state;
    const stepDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.05);
    const now = performance.now();
    const moveFwd = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
    const moveRight = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const moveUp = (keys.up || keys.jump ? 1 : 0) - (keys.down || keys.crouch ? 1 : 0);
    const spinDelta = Number(edenWorld.getLastSpinDeltaY?.() || 0);
    if (Math.abs(spinDelta) > 1e-8 && (state.mode === "walk" || state.altitude < 6)) {
      pos.applyAxisAngle(vUp, spinDelta);
      vel.applyAxisAngle(vUp, spinDelta);
    }

    vNorm.copy(pos).normalize();
    const standEye = 0.42;
    const crouchEye = 0.24;

    if (state.mode === "walk") {
      state.crouching = !!(keys.crouch || keys.slow);
      const targetEye = state.crouching ? crouchEye : standEye;
      state.eyeHeight += (targetEye - state.eyeHeight) * (1 - Math.exp(-stepDt * 16));
      state.sprinting = !!(keys.turbo && !state.crouching && moveFwd > 0);
      const speed = (state.crouching ? 1.6 : state.sprinting ? 4.6 : 2.7) * clamp(flySpeedMult, 0.5, 2.2);

      vForward.copy(forwardDir).addScaledVector(vNorm, -forwardDir.dot(vNorm));
      if (vForward.lengthSq() < 1e-5) vForward.set(0, 0, -1);
      vForward.normalize();
      vRight.copy(rightDir).addScaledVector(vNorm, -rightDir.dot(vNorm));
      if (vRight.lengthSq() < 1e-5) vRight.crossVectors(vForward, vNorm);
      vRight.normalize();

      vWish.set(0, 0, 0);
      if (moveFwd !== 0) vWish.addScaledVector(vForward, moveFwd);
      if (moveRight !== 0) vWish.addScaledVector(vRight, moveRight);
      if (vWish.lengthSq() > 1e-6) vWish.normalize().multiplyScalar(speed);

      const radialV = vel.dot(vNorm);
      vel.addScaledVector(vNorm, -radialV);
      vel.lerp(vWish, 1 - Math.exp(-stepDt * (state.grounded ? 20 : 5)));

      const wasGrounded = state.grounded;
      let jumped = false;
      if (state.grounded) state.coyoteUntil = now + 120;
      if (now <= state.jumpBufferUntil && (state.grounded || now <= state.coyoteUntil)) {
        state.velY = 5.4;
        state.grounded = false;
        state.coyoteUntil = 0;
        state.jumpBufferUntil = 0;
        jumped = true;
        onEvent({ type: "jump", surface: "rainforest" });
      }
      if (!state.grounded) state.velY -= 13.8 * stepDt;

      const curR = pos.length();
      pos.addScaledVector(vel, stepDt);
      pos.setLength(Math.max(4, curR + state.velY * stepDt));
      const targetR = edenWorld.getSurfaceRadius(pos) + state.eyeHeight;
      const newR = pos.length();
      if (newR <= targetR && state.velY <= 0) {
        if (!wasGrounded) {
          const imp = clamp(Math.abs(state.velY) / 10, 0.2, 1);
          state.landingDip = -clamp(0.03 + imp * 0.08, 0.03, 0.1);
          onEvent({ type: "land", impact: imp, surface: "rainforest" });
        }
        pos.setLength(targetR);
        state.velY = 0;
        state.grounded = true;
      } else if (wasGrounded && !jumped && state.velY <= 0 && newR - targetR <= 0.35) {
        pos.setLength(targetR);
        state.velY = 0;
        state.grounded = true;
      } else {
        state.grounded = false;
      }
      state.altitude = Math.max(0, pos.length() - targetR);
      state.surface = "rainforest";

      const spd = vel.length();
      if (state.grounded && spd > 0.3) {
        state.bobPhase += stepDt * (state.sprinting ? 12.2 : 9);
        const sVal = Math.sin(state.bobPhase);
        if (!isVr) {
          state.bobY = sVal * (state.sprinting ? 0.026 : 0.018);
          state.bobX = Math.cos(state.bobPhase * 0.5) * 0.011;
        }
        if (state.lastBobSin >= -0.75 && sVal < -0.75) {
          onEvent({
            type: "footstep",
            surface: "rainforest",
            sprinting: state.sprinting,
            crouching: state.crouching,
          });
        }
        state.lastBobSin = sVal;
      } else {
        state.bobX *= Math.max(0, 1 - stepDt * 10);
        state.bobY *= Math.max(0, 1 - stepDt * 10);
        state.lastBobSin = 0;
      }
    } else {
      state.grounded = false;
      state.crouching = false;
      state.sprinting = !!keys.turbo;
      state.bobX *= Math.max(0, 1 - stepDt * 10);
      state.bobY *= Math.max(0, 1 - stepDt * 10);
      vWish.set(0, 0, 0);
      if (moveFwd !== 0) vWish.addScaledVector(forwardDir, moveFwd);
      if (moveRight !== 0) vWish.addScaledVector(rightDir, moveRight);
      if (moveUp !== 0) vWish.addScaledVector(vNorm, moveUp);
      if (vWish.lengthSq() > 1e-6) vWish.normalize();
      const flySpd = (keys.turbo ? 16 : keys.slow ? 2.5 : 7.5) * clamp(flySpeedMult, 0.4, 3);
      vel.lerp(vWish.multiplyScalar(flySpd), 1 - Math.exp(-stepDt * 6.5));
      pos.addScaledVector(vel, stepDt);
      const surfR = edenWorld.getSurfaceRadius(pos);
      const curR = pos.length();
      const alt = curR - surfR;
      state.altitude = Math.max(0, alt);
      vNorm.copy(pos).normalize();
      const radialV = vel.dot(vNorm);
      const deliberateDown = !!(keys.down || keys.crouch || (moveFwd > 0 && forwardDir.dot(vNorm) < -0.22));
      const ascending = !!(keys.up || keys.jump);
      if (!state.noclip && now > state.takeoffGuardUntil && deliberateDown && !ascending && alt <= 0.56 && radialV < -0.65) {
        state.mode = "walk";
        state.grounded = true;
        state.eyeHeight = standEye;
        pos.setLength(surfR + standEye);
        vel.addScaledVector(vNorm, -radialV);
        state.velY = 0;
        state.landingDip = -0.065;
        onEvent({ type: "land", impact: 0.42, surface: "rainforest" });
      } else if (!state.noclip && curR < surfR + 0.32) {
        pos.setLength(surfR + 0.32);
        if (radialV < 0) vel.addScaledVector(vNorm, -radialV);
      }
    }
    updateViewModel(stepDt);
    return state;
  }

  function dispose() {
    try {
      invalidateColliders();
    } catch {}
    if (viewModelGroup) {
      viewModelGroup.parent?.remove?.(viewModelGroup);
      viewModelGroup = null;
    }
    if (energyFloorMesh) {
      energyFloorMesh.parent?.remove?.(energyFloorMesh);
      energyFloorMesh.geometry?.dispose?.();
      energyFloorMesh.material?.map?.dispose?.();
      energyFloorMesh.material?.dispose?.();
      energyFloorMesh = null;
    }
    if (grappleBeamMesh) {
      grappleBeamMesh.parent?.remove?.(grappleBeamMesh);
      grappleBeamMesh.geometry?.dispose?.();
      grappleBeamMesh.material?.dispose?.();
      grappleBeamMesh = null;
    }
    if (grappleAnchorMesh) {
      grappleAnchorMesh.parent?.remove?.(grappleAnchorMesh);
      grappleAnchorMesh.geometry?.dispose?.();
      grappleAnchorMesh.material?.dispose?.();
      grappleAnchorMesh = null;
    }
    state.grappling = false;
    state.energyFloor = false;
  }

  return {
    state,
    refreshColliders,
    invalidateColliders,
    findSafeSpawn,
    sampleFloorY,
    resolveWallSlide,
    ensureViewModelAnchor,
    raycastAim,
    triggerJump,
    setMode,
    toggleWalkFly,
    setNoclip,
    toggleNoclip,
    setEnergyFloor,
    toggleEnergyFloor,
    startGrapple,
    releaseGrapple,
    addTrauma,
    getCameraJuice,
    setGravity,
    getBvh: () => bvh,
    bvhRaycast: (ox, oy, oz, dx, dy, dz, maxDist = 80, opts = null) =>
      bvh.raycast(ox, oy, oz, dx, dy, dz, maxDist, opts),
    getGrappleAnchor: () => (state.grappling ? grappleAnchor.clone() : null),
    stepPortalWorld,
    stepEdenSphere,
    getViewModelGroup: () => viewModelGroup,
    triggerRecoil: (amount = 0.045) => {
      state.recoilZ = Math.max(state.recoilZ, amount);
    },
    dispose,
  };
}
