import * as THREE from "three";

/**
 * EDEN // HYDRA — BVH-Native Rigid-Body Physics, OpenFracture Destructibles & GPU Surface Decals
 *
 * Zero external WASM bloat — runs directly against our watertight 3D Triangle-BVH
 * across all 471 AI Portals at 90Hz Quest 3 budgets:
 *  1. Throwable bouncing physics energy orbs (LMB during pointer lock / T / VR trigger)
 *  2. Spawnable breakable crystal pillars & glass barriers (Shift+T / Console / Hydra)
 *     that fracture into 3D tetrahedral shards with distinct glowing interior cut faces
 *  3. Small isolated non-structural decorative Portal meshes (kind === 0, <= 160 tris,
 *     radius <= 2.35m) shatterable on direct orb impact without ever harming floors/walls
 *  4. Pooled surface-aligned Decal Ring Buffer (footprints, grapple anchor rings, impact scorches)
 */

const MAX_ORBS = 20;
const MAX_SHARDS = 120;
const MAX_CRYSTALS = 16;
const MAX_DECALS = 96;
const ORB_RADIUS = 0.18;
const GRAVITY = 21.0;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function makeDecalTexture(kind) {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  if (kind === "footprint") {
    ctx.fillStyle = "rgba(8, 12, 18, 0.52)";
    ctx.beginPath();
    ctx.ellipse(cx, cy - 14, 18, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, 14, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "anchor") {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 56);
    g.addColorStop(0, "rgba(255, 210, 100, 0.9)");
    g.addColorStop(0.45, "rgba(72, 245, 226, 0.65)");
    g.addColorStop(1, "rgba(72, 245, 226, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(255, 240, 180, 0.9)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // impact scorch / energy ripple
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 58);
    g.addColorStop(0, "rgba(18, 24, 34, 0.85)");
    g.addColorStop(0.38, "rgba(72, 245, 226, 0.55)");
    g.addColorStop(0.75, "rgba(242, 169, 59, 0.28)");
    g.addColorStop(1, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createPhysicsFx(opts = {}) {
  const onEvent = opts.onEvent || (() => {});

  const root = new THREE.Group();
  root.name = "__eden-physics-fx";
  root.userData.noCollide = true;

  // Shared geometries & materials
  const orbGeo = new THREE.IcosahedronGeometry(ORB_RADIUS, 1);
  const orbMat = new THREE.MeshStandardMaterial({
    color: 0x52ffe8,
    emissive: 0x1ee6c8,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.35,
  });

  // Faceted crystal pillar geometry (OpenFracture target)
  const crystalGeo = new THREE.CylinderGeometry(0.12, 0.44, 2.1, 6, 1);
  crystalGeo.translate(0, 1.05, 0);
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x6ce8ff,
    emissive: 0x165a78,
    emissiveIntensity: 0.65,
    roughness: 0.14,
    metalness: 0.2,
    transparent: true,
    opacity: 0.84,
    flatShading: true,
  });

  // Dual-material tetrahedral shard geometry: outer crystal/prop shell + glowing interior fracture cut-plane
  const shardGeo = new THREE.OctahedronGeometry(0.26, 0);
  const shardOuterMat = new THREE.MeshStandardMaterial({
    color: 0x80f0ff,
    emissive: 0x38d9c0,
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.25,
    flatShading: true,
  });
  const shardCutMat = new THREE.MeshStandardMaterial({
    color: 0xffd278,
    emissive: 0xf2a93b,
    emissiveIntensity: 0.78,
    roughness: 0.35,
    metalness: 0.1,
    flatShading: true,
  });

  const decalGeo = new THREE.PlaneGeometry(1, 1);
  const decalMats = {
    footprint: new THREE.MeshBasicMaterial({
      map: makeDecalTexture("footprint"),
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    anchor: new THREE.MeshBasicMaterial({
      map: makeDecalTexture("anchor"),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    impact: new THREE.MeshBasicMaterial({
      map: makeDecalTexture("impact"),
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  };

  const orbs = [];
  const shards = [];
  const crystals = [];
  const decals = [];
  let currentScene = null;
  let shatteredPropCount = 0;

  const vTmp = new THREE.Vector3();
  const vNorm = new THREE.Vector3();
  const vUp = new THREE.Vector3(0, 0, 1);
  const qRot = new THREE.Quaternion();

  const stats = {
    activeOrbs: 0,
    activeShards: 0,
    activeCrystals: 0,
    activeDecals: 0,
    shatteredProps: 0,
    stepMs: 0,
  };

  function attachToScene(scene) {
    if (!scene) return;
    if (currentScene !== scene) {
      clearAll();
      currentScene = scene;
      scene.add(root);
    } else if (root.parent !== scene) {
      scene.add(root);
    }
  }

  function clearAll() {
    for (const o of orbs) root.remove(o.mesh);
    for (const s of shards) {
      root.remove(s.mesh);
      s.mat?.dispose?.();
    }
    for (const c of crystals) {
      root.remove(c.mesh);
      c.mesh?.material?.dispose?.();
    }
    for (const d of decals) {
      root.remove(d.mesh);
      d.mat?.dispose?.();
    }
    orbs.length = 0;
    shards.length = 0;
    crystals.length = 0;
    decals.length = 0;
    shatteredPropCount = 0;
    syncStats();
  }

  function syncStats() {
    stats.activeOrbs = orbs.length;
    stats.activeShards = shards.length;
    stats.activeCrystals = crystals.length;
    stats.activeDecals = decals.length;
    stats.shatteredProps = shatteredPropCount;
  }

  /**
   * Stamp a surface-aligned decal (footprint / anchor / impact) onto exact BVH hit normal.
   */
  function addDecal(kind, x, y, z, nx = 0, ny = 1, nz = 0, scale = 0.55, yaw = 0) {
    if (!currentScene) return null;
    if (decals.length >= MAX_DECALS) {
      const oldest = decals.shift();
      if (oldest) {
        root.remove(oldest.mesh);
        oldest.mat?.dispose?.();
      }
    }
    const baseMat = decalMats[kind] || decalMats.impact;
    const mat = baseMat.clone();
    const mesh = new THREE.Mesh(decalGeo, mat);
    mesh.userData.noCollide = true;
    mesh.renderOrder = 3;
    vNorm.set(nx, ny, nz);
    if (vNorm.lengthSq() < 1e-6) vNorm.set(0, 1, 0);
    vNorm.normalize();

    mesh.position.set(x + vNorm.x * 0.02, y + vNorm.y * 0.02, z + vNorm.z * 0.02);
    mesh.quaternion.setFromUnitVectors(vUp, vNorm);
    if (yaw) {
      qRot.setFromAxisAngle(vNorm, yaw);
      mesh.quaternion.premultiply(qRot);
    }
    mesh.scale.set(scale, scale, 1);
    root.add(mesh);

    const entry = {
      mesh,
      mat,
      kind,
      age: 0,
      maxAge: kind === "footprint" ? 18 : kind === "anchor" ? 14 : 22,
      baseOpacity: baseMat.opacity,
    };
    decals.push(entry);
    syncStats();
    return entry;
  }

  /**
   * Throw a rigid-body physics energy orb from origin along dir (+ optional inheritVel).
   */
  function throwOrb(origin, dir, scene, inheritVel = null, speed = 22.0) {
    attachToScene(scene);
    if (!origin || !dir) return null;
    if (orbs.length >= MAX_ORBS) {
      const oldest = orbs.shift();
      if (oldest) root.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(orbGeo, orbMat);
    mesh.userData.noCollide = true;
    const dLen = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const dx = dir.x / dLen, dy = dir.y / dLen, dz = dir.z / dLen;
    mesh.position.set(origin.x + dx * 0.55, origin.y + dy * 0.55 - 0.1, origin.z + dz * 0.55);
    root.add(mesh);

    const vx = dx * speed + (inheritVel ? inheritVel.x * 0.35 : 0);
    const vy = dy * speed + 2.2 + (inheritVel ? (inheritVel.y || 0) * 0.2 : 0);
    const vz = dz * speed + (inheritVel ? inheritVel.z * 0.35 : 0);

    const orb = {
      mesh,
      pos: mesh.position,
      vel: new THREE.Vector3(vx, vy, vz),
      spin: new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      ),
      age: 0,
      maxAge: 14,
      bounces: 0,
    };
    orbs.push(orb);
    syncStats();
    onEvent({ type: "orb_throw", pos: orb.pos.clone() });
    return orb;
  }

  /**
   * Spawn one or more breakable OpenFracture crystal pillars in front of the player, snapped to floor.
   */
  function spawnCrystal(origin, dir, scene, bvh, count = 1) {
    attachToScene(scene);
    if (!origin || !dir) return [];
    const created = [];
    const flatLen = Math.hypot(dir.x, dir.z) || 1;
    const fx = dir.x / flatLen;
    const fz = dir.z / flatLen;
    const rx = -fz;
    const rz = fx;
    const n = clamp(Math.floor(count || 1), 1, 6);

    for (let i = 0; i < n; i++) {
      if (crystals.length >= MAX_CRYSTALS) {
        const old = crystals.shift();
        if (old) {
          root.remove(old.mesh);
          old.mesh?.material?.dispose?.();
        }
      }
      const lateral = (i - (n - 1) * 0.5) * 1.25;
      const dist = 3.8 + (i % 2) * 0.7;
      const cx = origin.x + fx * dist + rx * lateral;
      const cz = origin.z + fz * dist + rz * lateral;
      let cy = origin.y - 1.65;
      if (bvh && bvh.triCount > 0) {
        const hit = bvh.raycastDown(cx, origin.y + 2.0, cz, 24, true, true, false);
        if (hit && Number.isFinite(hit.hitY)) cy = hit.hitY;
      }

      const mesh = new THREE.Mesh(crystalGeo, crystalMat.clone());
      mesh.position.set(cx, cy, cz);
      const s = 0.85 + Math.random() * 0.45;
      mesh.scale.set(s, s * (0.9 + Math.random() * 0.35), s);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      mesh.userData.noCollide = true;
      mesh.userData.isCrystal = true;
      root.add(mesh);

      const entry = {
        mesh,
        center: new THREE.Vector3(cx, cy + 1.05 * mesh.scale.y, cz),
        radius: 0.58 * s,
        height: 2.1 * mesh.scale.y,
        color: 0x6ce8ff,
      };
      crystals.push(entry);
      created.push(entry);
    }
    syncStats();
    onEvent({ type: "crystal_spawn", count: created.length });
    return created;
  }

  /**
   * OpenFracture-style geometric shatter into 3D rigid-body shards with glowing cut-plane material.
   */
  function shatterAt(center, radius = 0.75, impulseDir = null, tintHex = 0x6ce8ff, shardCount = 12) {
    if (!currentScene || !center) return 0;
    const count = clamp(shardCount, 6, 18);
    let spawned = 0;

    for (let i = 0; i < count; i++) {
      if (shards.length >= MAX_SHARDS) {
        const oldest = shards.shift();
        if (oldest) {
          root.remove(oldest.mesh);
          oldest.mat?.dispose?.();
        }
      }
      // Alternate outer shell and bright glowing interior fracture face shards for crisp visual split
      const isCutPlane = i % 3 === 0;
      const mat = isCutPlane ? shardCutMat.clone() : shardOuterMat.clone();
      if (!isCutPlane && tintHex) mat.color.setHex(tintHex);

      const mesh = new THREE.Mesh(shardGeo, mat);
      mesh.userData.noCollide = true;
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      const elev = (Math.random() - 0.35) * 1.4;
      const offR = radius * (0.15 + Math.random() * 0.45);
      mesh.position.set(
        center.x + Math.cos(ang) * offR,
        center.y + elev * radius * 0.45,
        center.z + Math.sin(ang) * offR
      );
      const sx = 0.45 + Math.random() * 0.75;
      const sy = 0.65 + Math.random() * 1.15;
      const sz = 0.25 + Math.random() * 0.45;
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      root.add(mesh);

      const burstSpd = 4.2 + Math.random() * 6.5;
      const vx = Math.cos(ang) * burstSpd + (impulseDir ? impulseDir.x * 4.5 : 0);
      const vy = 2.6 + Math.random() * 5.2 + (impulseDir ? impulseDir.y * 2.5 : 0);
      const vz = Math.sin(ang) * burstSpd + (impulseDir ? impulseDir.z * 4.5 : 0);

      shards.push({
        mesh,
        mat,
        pos: mesh.position,
        vel: new THREE.Vector3(vx, vy, vz),
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 16,
          (Math.random() - 0.5) * 16,
          (Math.random() - 0.5) * 16
        ),
        age: 0,
        maxAge: 6.5 + Math.random() * 2.5,
      });
      spawned++;
    }

    addDecal("impact", center.x, center.y - radius * 0.8, center.z, 0, 1, 0, clamp(radius * 1.6, 0.7, 1.8));
    syncStats();
    onEvent({ type: "shatter", pos: center.clone(), count: spawned });
    return spawned;
  }

  /**
   * Step all rigid-body orbs, OpenFracture shards, crystal impact checks, and fading decals.
   */
  function update({ dt, scene, bvh, playerPos = null, playerSliding = false, playerGrappling = false, gravity = GRAVITY }) {
    if (!scene) return stats;
    const t0 = performance.now();
    attachToScene(scene);
    const stepDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.05);

    // 1. Check player Power-Slide or high-speed Grapple ramming into breakable crystals!
    if (playerPos && (playerSliding || playerGrappling) && crystals.length > 0) {
      for (let ci = crystals.length - 1; ci >= 0; ci--) {
        const c = crystals[ci];
        const dx = c.center.x - playerPos.x;
        const dy = c.center.y - (playerPos.y - 0.7);
        const dz = c.center.z - playerPos.z;
        if (dx * dx + dz * dz < (c.radius + 0.72) ** 2 && Math.abs(dy) < c.height * 0.75) {
          root.remove(c.mesh);
          c.mesh?.material?.dispose?.();
          crystals.splice(ci, 1);
          const impDir = new THREE.Vector3(dx, 0.35, dz).normalize();
          shatterAt(c.center, c.radius, impDir, c.color, 14);
        }
      }
    }

    // 2. Step throwable rigid-body orbs against crystals & 3D Triangle-BVH
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      o.age += stepDt;
      if (o.age >= o.maxAge) {
        root.remove(o.mesh);
        orbs.splice(i, 1);
        continue;
      }

      o.vel.y -= gravity * stepDt;
      const dx = o.vel.x * stepDt;
      const dy = o.vel.y * stepDt;
      const dz = o.vel.z * stepDt;
      const dist = Math.hypot(dx, dy, dz);

      // Check breakable spawned crystals first
      let hitCrystal = false;
      for (let ci = crystals.length - 1; ci >= 0; ci--) {
        const c = crystals[ci];
        const cx = o.pos.x + dx - c.center.x;
        const cy = o.pos.y + dy - c.center.y;
        const cz = o.pos.z + dz - c.center.z;
        if (cx * cx + cz * cz <= (c.radius + ORB_RADIUS + 0.15) ** 2 && Math.abs(cy) <= c.height * 0.55 + ORB_RADIUS) {
          root.remove(c.mesh);
          c.mesh?.material?.dispose?.();
          crystals.splice(ci, 1);
          const impDir = o.vel.clone().normalize();
          shatterAt(c.center, c.radius, impDir, c.color, 14);
          o.vel.multiplyScalar(0.55);
          hitCrystal = true;
          break;
        }
      }

      if (!hitCrystal && bvh && bvh.triCount > 0 && dist > 1e-5) {
        const hit = bvh.raycast(
          o.pos.x, o.pos.y, o.pos.z,
          dx / dist, dy / dist, dz / dist,
          dist + ORB_RADIUS,
          { excludeWater: false, minDist: 0.001 }
        );
        if (hit) {
          // Small isolated non-structural decorative Portal prop shatter!
          if (hit.meshInfo && hit.meshInfo.shatterable && !hit.meshInfo.hidden && o.vel.length() > 5.0) {
            bvh.hideMesh(hit.meshId);
            shatteredPropCount++;
            let propColor = 0xf2a93b;
            const mat = Array.isArray(hit.meshInfo.mesh.material)
              ? hit.meshInfo.mesh.material[0]
              : hit.meshInfo.mesh.material;
            if (mat && mat.color) propColor = mat.color.getHex();
            const propCenter = new THREE.Vector3(hit.x, hit.y, hit.z);
            shatterAt(propCenter, clamp(hit.meshInfo.radius, 0.35, 1.4), o.vel.clone().normalize(), propColor, 12);
            o.vel.multiplyScalar(0.62);
          } else {
            // Rigid-body reflection bounce off exact BVH triangle normal
            const back = Math.max(0, hit.dist - ORB_RADIUS);
            o.pos.x += (dx / dist) * back + hit.nx * 0.015;
            o.pos.y += (dy / dist) * back + hit.ny * 0.015;
            o.pos.z += (dz / dist) * back + hit.nz * 0.015;

            const vn = o.vel.x * hit.nx + o.vel.y * hit.ny + o.vel.z * hit.nz;
            const restitution = hit.kind === 3 ? 0.32 : 0.68;
            if (vn < 0) {
              o.vel.x -= (1 + restitution) * vn * hit.nx;
              o.vel.y -= (1 + restitution) * vn * hit.ny;
              o.vel.z -= (1 + restitution) * vn * hit.nz;
              o.vel.multiplyScalar(0.92);
            }
            const impactSpeed = Math.abs(vn);
            o.bounces++;
            if (impactSpeed > 1.8) {
              addDecal("impact", hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, clamp(0.32 + impactSpeed * 0.025, 0.35, 0.82));
              onEvent({ type: "orb_bounce", pos: o.pos.clone(), speed: impactSpeed, kind: hit.kind });
            }
          }
        } else {
          o.pos.x += dx;
          o.pos.y += dy;
          o.pos.z += dz;
        }
      } else {
        o.pos.x += dx;
        o.pos.y += dy;
        o.pos.z += dz;
      }

      o.mesh.rotation.x += o.spin.x * stepDt;
      o.mesh.rotation.y += o.spin.y * stepDt;
      o.mesh.rotation.z += o.spin.z * stepDt;
    }

    // 3. Step fractured 3D shards against BVH floor/walls
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.age += stepDt;
      if (s.age >= s.maxAge) {
        root.remove(s.mesh);
        s.mat.dispose();
        shards.splice(i, 1);
        continue;
      }
      s.vel.y -= gravity * stepDt;
      const dx = s.vel.x * stepDt;
      const dy = s.vel.y * stepDt;
      const dz = s.vel.z * stepDt;
      const dist = Math.hypot(dx, dy, dz);

      if (bvh && bvh.triCount > 0 && dist > 1e-4) {
        const hit = bvh.raycast(s.pos.x, s.pos.y, s.pos.z, dx / dist, dy / dist, dz / dist, dist + 0.14, {
          excludeWater: true,
          minDist: 0.001,
        });
        if (hit) {
          s.pos.set(hit.x + hit.nx * 0.12, hit.y + hit.ny * 0.12, hit.z + hit.nz * 0.12);
          const vn = s.vel.x * hit.nx + s.vel.y * hit.ny + s.vel.z * hit.nz;
          if (vn < 0) {
            s.vel.x -= 1.45 * vn * hit.nx;
            s.vel.y -= 1.45 * vn * hit.ny;
            s.vel.z -= 1.45 * vn * hit.nz;
          }
          s.vel.multiplyScalar(0.64);
          s.spin.multiplyScalar(0.7);
        } else {
          s.pos.x += dx;
          s.pos.y += dy;
          s.pos.z += dz;
        }
      } else {
        s.pos.x += dx;
        s.pos.y += dy;
        s.pos.z += dz;
      }

      s.mesh.rotation.x += s.spin.x * stepDt;
      s.mesh.rotation.y += s.spin.y * stepDt;
      s.mesh.rotation.z += s.spin.z * stepDt;

      // Shrink & fade cleanly during final 1.2s
      const rem = s.maxAge - s.age;
      if (rem < 1.2) {
        const fade = clamp(rem / 1.2, 0.01, 1);
        s.mesh.scale.multiplyScalar(0.96 + 0.04 * fade);
      }
    }

    // 4. Fade surface decals cleanly
    for (let i = decals.length - 1; i >= 0; i--) {
      const d = decals[i];
      d.age += stepDt;
      if (d.age >= d.maxAge) {
        root.remove(d.mesh);
        d.mat.dispose();
        decals.splice(i, 1);
        continue;
      }
      const rem = d.maxAge - d.age;
      if (rem < 3.0) {
        d.mat.opacity = d.baseOpacity * clamp(rem / 3.0, 0, 1);
      }
    }

    syncStats();
    stats.stepMs = performance.now() - t0;
    return stats;
  }

  function dispose() {
    clearAll();
    if (root.parent) root.parent.remove(root);
    currentScene = null;
    orbGeo.dispose();
    orbMat.dispose();
    crystalGeo.dispose();
    crystalMat.dispose();
    shardGeo.dispose();
    shardOuterMat.dispose();
    shardCutMat.dispose();
    decalGeo.dispose();
    for (const key of Object.keys(decalMats)) {
      decalMats[key]?.map?.dispose?.();
      decalMats[key]?.dispose?.();
    }
  }

  return {
    stats,
    orbs,
    attachToScene,
    clearAll,
    addDecal,
    throwOrb,
    spawnCrystal,
    shatterAt,
    update,
    dispose,
    getCounts: () => ({ ...stats }),
  };
}
