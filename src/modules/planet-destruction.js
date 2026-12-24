// EDEN // HYDRA — Planet Destruction Engine
// Spherical-planet weapon execution, entity/ecosystem/building destruction,
// Genesis Apocalypse powers, persistent tectonic core crack & instant world restore.
// WebGPU-safe: uses only MeshBasicMaterial, MeshStandardMaterial, LineBasicMaterial & CanvasTexture.
import * as THREE from 'three/webgpu';
import { Fs } from '../wasm-eden.js';

const INVALID_ID = 4294967295;
const MAX_ACTIVE_FIRES = 28;
const MAX_OBSTACLE_HITS_PER_BLAST = 96;
const MAX_ORG_HITS_PER_BLAST = 160;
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

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function createZeroMatrix() {
  return new THREE.Matrix4().makeScale(0, 0, 0);
}

/**
 * Generates a high-contrast CanvasTexture of branching glowing tectonic lava fissures
 * on a transparent background so an additive sphere shell wraps Planet Eden cleanly on WebGPU & WebGL2.
 */
function createCrackTexture() {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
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

function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse?.((child) => {
    if (child.geometry?.dispose) child.geometry.dispose();
    const mat = child.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m?.map?.dispose) m.map.dispose();
        m?.dispose?.();
      }
    } else if (mat) {
      if (mat.map?.dispose) mat.map.dispose();
      mat.dispose?.();
    }
  });
}

export class PlanetDestructionEngine {
  constructor({ pipeline = null, destroyVfx = null, destroyAudio = null, destroyArsenal = null, toasts = null } = {}) {
    this._pipeline = pipeline;
    this._vfx = destroyVfx;
    this._audio = destroyAudio;
    this._arsenal = destroyArsenal;
    this._toasts = toasts;

    this._disposed = false;
    this._time = 0;

    // Saved restoration snapshots for instant, lossless Herstel Wereld
    this._destroyedObstacles = new Map(); // key `${kind}:${index}` -> { kind, index, obs, origMatrix }
    this._destroyedBuildings = new Map(); // id -> { id, entry, parent }
    this._destroyedResources = new Map(); // id -> { id, entry, parent }
    this._destroyedLandmarks = new Map(); // biome -> { biome, info, origScale, origVisible, hp }
    this._destroyedCrystals = []; // { data, parent }
    this._deadBirds = new Set(); // bird index
    this._deadMantas = new Set(); // manta index
    this._fireflyBaseOpacity = null;
    this._fireflyDim = 0;

    // Persistent planetary destruction state
    this._coreCracked = false;
    this._crackGroup = null;
    this._crackShellMat = null;
    this._crackInnerMat = null;
    this._crackLinesMat = null;
    this._crackPulse = 0;

    // Active animations & delayed hazards
    this._meteors = []; // { mesh, trail, startLocal, targetLocal, t, dur, power }
    this._delayedEvents = []; // { delay, fn }
    this._waves = []; // { mesh, mat, age, dur, maxScale }
    this._burnPatches = []; // { localPos, radius, age, dur, tickAcc }

    // Reusable math temporaries
    this._zeroMatrix = createZeroMatrix();
    this._tmpMat = new THREE.Matrix4();
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._tmpVecC = new THREE.Vector3();
    this._tmpLocal = new THREE.Vector3();
    this._tmpNormal = new THREE.Vector3();
    this._tmpWorldA = new THREE.Vector3();
    this._tmpWorldB = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpInvQuat = new THREE.Quaternion();
    this._obsBuf = [];
    this._orgScratch = new THREE.Vector3();
    this._upRef = new THREE.Vector3(0, 1, 0);
  }

  attachDeps({ pipeline, destroyVfx, destroyAudio, destroyArsenal, toasts } = {}) {
    if (pipeline !== undefined) this._pipeline = pipeline;
    if (destroyVfx !== undefined) this._vfx = destroyVfx;
    if (destroyAudio !== undefined) this._audio = destroyAudio;
    if (destroyArsenal !== undefined) this._arsenal = destroyArsenal;
    if (toasts !== undefined) this._toasts = toasts;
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
    return Number(this._renderer?.planetRadius ?? this._eco?.planetRadius ?? 50);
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

  _worldToLocal(worldPos, out = new THREE.Vector3()) {
    out.copy(worldPos);
    const grp = this._planetGroup;
    if (grp?.worldToLocal) {
      grp.updateMatrixWorld?.(true);
      grp.worldToLocal(out);
    } else if (grp?.quaternion) {
      this._tmpInvQuat.copy(grp.quaternion).invert();
      out.applyQuaternion(this._tmpInvQuat);
    }
    return out;
  }

  _localToWorld(localPos, out = new THREE.Vector3()) {
    out.copy(localPos);
    const grp = this._planetGroup;
    if (grp?.localToWorld) {
      grp.updateMatrixWorld?.(true);
      grp.localToWorld(out);
    } else if (grp?.quaternion) {
      out.applyQuaternion(grp.quaternion);
    }
    return out;
  }

  _localDirToWorld(localDir, out = new THREE.Vector3()) {
    out.copy(localDir).normalize();
    const grp = this._planetGroup;
    if (grp?.quaternion) out.applyQuaternion(grp.quaternion).normalize();
    return out;
  }

  _worldDirToLocal(worldDir, out = new THREE.Vector3()) {
    out.copy(worldDir).normalize();
    const grp = this._planetGroup;
    if (grp?.quaternion) {
      this._tmpInvQuat.copy(grp.quaternion).invert();
      out.applyQuaternion(this._tmpInvQuat).normalize();
    }
    return out;
  }

  _getOrganismLocalPos(id, data, out) {
    const org = this._renderer?.organisms?.get?.(id);
    const mesh = org?.mesh || org;
    if (mesh?.position) {
      out.copy(mesh.position);
      return out;
    }
    const fx = data.positionsX[id];
    const fz = data.positionsZ[id];
    const fy = data.positionsY ? data.positionsY[id] : 0;
    if (typeof this._renderer?.positionOnPlanetSurface === 'function') {
      const surf = this._renderer.positionOnPlanetSurface(fx, fz, fy);
      if (surf?.position) {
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

  _getAimInfo(opts = {}) {
    const _v = (p, fb) => {
      if (!p) return fb;
      if (typeof p.clone === 'function') return p.clone();
      if (Array.isArray(p)) return new THREE.Vector3(Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0);
      if (typeof p === 'object' && 'x' in p) return new THREE.Vector3(Number(p.x) || 0, Number(p.y) || 0, Number(p.z) || 0);
      return fb;
    };
    const cam = opts.camera ?? this._renderer?.camera ?? null;
    const origin = _v(opts.origin, new THREE.Vector3());
    const direction = _v(opts.direction, new THREE.Vector3(0, 0, -1)).normalize();
    if (!opts.origin && cam?.getWorldPosition) cam.getWorldPosition(origin);
    if (!opts.direction && cam?.getWorldDirection) cam.getWorldDirection(direction).normalize();

    let hitWorld = _v(opts.hitPoint, null);
    let hitNormal = opts.hitNormal ? _v(opts.hitNormal, new THREE.Vector3(0, 1, 0)).normalize() : null;

    if (!hitWorld) {
      const aim = this._renderer?.raycastFpsAim?.(110);
      if (aim?.point) {
        hitWorld = _v(aim.point, null);
        hitNormal = aim.normal ? _v(aim.normal, new THREE.Vector3(0, 1, 0)).normalize() : (hitWorld ? hitWorld.clone().normalize() : null);
      }
    }

    if (!hitWorld) {
      // Analytic sphere intersection fallback against Planet Eden
      const R = this._planetRadius + 0.55;
      const b = origin.dot(direction);
      const c = origin.lengthSq() - R * R;
      const disc = b * b - c;
      if (disc >= 0) {
        const tHit = -b - Math.sqrt(disc);
        const t = tHit > 0.2 ? tHit : Math.max(2, -b + Math.sqrt(disc));
        hitWorld = origin.clone().addScaledVector(direction, Math.min(t, 120));
      } else {
        hitWorld = origin.clone().addScaledVector(direction, 48);
      }
      hitNormal = hitWorld.clone().normalize();
    }

    if (!hitNormal || hitNormal.lengthSq() < 0.001) {
      hitNormal = hitWorld.clone().normalize();
      if (hitNormal.lengthSq() < 0.001) hitNormal.set(0, 1, 0);
    }

    const hitLocal = this._worldToLocal(hitWorld, new THREE.Vector3());
    const localNormal = hitLocal.clone().normalize();
    if (localNormal.lengthSq() < 0.001) localNormal.set(0, 1, 0);

    return { origin, direction, hitWorld, hitNormal, hitLocal, localNormal, camera: cam };
  }

  _pickRandomLandLocalPoint() {
    const r = this._planetRadius;
    // Prefer existing volcano/landmark/building/flora positions for exciting hits
    const eco = this._eco;
    if (eco?.obstacleList?.length > 0 && Math.random() < 0.72) {
      const aliveObs = eco.obstacleList.filter((o) => !o.destroyed && !o.isIceberg);
      if (aliveObs.length > 0) {
        const pick = aliveObs[Math.floor(Math.random() * aliveObs.length)];
        return new THREE.Vector3(pick.nx, pick.ny, pick.nz).normalize().multiplyScalar(r + (pick.baseH ?? 0.5));
      }
    }
    const rndDir = new THREE.Vector3(Math.random() * 2 - 1, (Math.random() * 2 - 1) * 0.85, Math.random() * 2 - 1).normalize();
    const wProbe = this._localToWorld(rndDir.clone().multiplyScalar(r + 1));
    const surf = this._renderer?.getSurfaceInfoAtWorldPos?.(wProbe);
    const surfR = surf?.surfaceRadius ?? r + 0.55;
    return rndDir.multiplyScalar(surfR);
  }

  // ---------- Weapon Dispatch ----------

  fireWeapon(weaponId, opts = {}) {
    if (this._disposed) return { hit: false };
    const alt = !!opts.alt;
    const id = String(weaponId || 'shotgun').toLowerCase();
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
    const hitW = aim.origin.clone().addScaledVector(aim.direction, Math.min(reach, aim.origin.distanceTo(aim.hitWorld)));
    const hitL = this._worldToLocal(hitW, new THREE.Vector3());
    const nL = hitL.clone().normalize();
    const res = this._applyAreaDamage(hitL, nL, 2.8, {
      damage: 55,
      knockback: 7,
      sliceMode: 'slice',
      sliceNormal: aim.direction,
      gibsKind: 'flesh',
      scorch: false,
      fireChance: 0,
      maxObstacles: 6,
    });
    this._playAudio(res.kills > 0 ? 'gib_splat' : 'chainsaw_slash', { intensity: 0.9 });
    this._shake(res.hits > 0 ? 0.35 : 0.14, 0.1);
    return { weapon: 'chainsaw', alt: false, ...res };
  }

  _fireGravityHammer(aim) {
    const dist = Math.min(9.5, aim.origin.distanceTo(aim.hitWorld));
    const hitW = aim.origin.clone().addScaledVector(aim.direction, dist);
    const hitL = this._worldToLocal(hitW, new THREE.Vector3());
    const nL = hitL.clone().normalize();
    const res = this._applyAreaDamage(hitL, nL, 7.5, {
      damage: 140,
      knockback: 26,
      sliceMode: 'fracture',
      gibsKind: 'stone',
      scorch: true,
      fireChance: 0.15,
      craterRadius: 1.6,
    });
    this._vfx?.spawnExplosion?.(hitW, aim.hitNormal, { radius: 6.5, color: 0xffb347, smoke: true, shockwave: true });
    this._spawnWaveRing(hitL, 7.8, 0xffb347, 0.55);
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
    for (let p = 0; p < 8; p++) {
      const dir = aim.direction.clone();
      dir.x += (Math.random() - 0.5) * 0.13;
      dir.y += (Math.random() - 0.5) * 0.13;
      dir.z += (Math.random() - 0.5) * 0.13;
      dir.normalize();
      const targetW = aim.origin.clone().addScaledVector(dir, Math.min(48, Math.max(8, aim.origin.distanceTo(aim.hitWorld) + 2)));
      const targetL = this._worldToLocal(targetW, new THREE.Vector3());
      this._vfx?.spawnTracer?.(aim.origin.clone().addScaledVector(aim.direction, 0.7), targetW, { color: 0xffdf7a, width: 0.045, life: 0.08 });
      const r = this._applyAreaDamage(targetL, targetL.clone().normalize(), 2.1, {
        damage: 36,
        knockback: 9,
        gibsKind: 'flesh',
        scorch: p < 2,
        decalKind: 'bullet',
        maxObstacles: 2,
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
    for (let p = 0; p < 8; p++) {
      const dir = aim.direction.clone();
      dir.x += (Math.random() - 0.5) * 0.19;
      dir.y += (Math.random() - 0.5) * 0.16;
      dir.z += (Math.random() - 0.5) * 0.19;
      dir.normalize();
      const targetW = aim.origin.clone().addScaledVector(dir, Math.min(34, Math.max(6, aim.origin.distanceTo(aim.hitWorld))));
      const targetL = this._worldToLocal(targetW, new THREE.Vector3());
      this._vfx?.spawnTracer?.(aim.origin.clone().addScaledVector(aim.direction, 0.7), targetW, { color: 0xff621a, width: 0.08, life: 0.14 });
      if (p % 2 === 0) this._vfx?.spawnFireCluster?.(targetW, aim.hitNormal, { radius: 1.8, duration: 4.5 });
      const r = this._applyAreaDamage(targetL, targetL.clone().normalize(), 2.8, {
        damage: 42,
        knockback: 8,
        gibsKind: 'molten',
        scorch: true,
        fireChance: 0.55,
        maxObstacles: 3,
      });
      totalKills += r.kills;
      totalDestroyed += r.destroyed;
      totalHits += r.hits;
    }
    this._tryStartFire(aim.hitLocal, 'terrain', null);
    return { weapon: 'shotgun', alt: true, kills: totalKills, destroyed: totalDestroyed, hits: totalHits };
  }

  _fireMinigun(aim) {
    this._playAudio('minigun_shot', { intensity: 0.85, pitch: 0.94 + Math.random() * 0.14 });
    this._shake(0.14, 0.07);
    const dir = aim.direction.clone();
    dir.x += (Math.random() - 0.5) * 0.055;
    dir.y += (Math.random() - 0.5) * 0.055;
    dir.z += (Math.random() - 0.5) * 0.055;
    dir.normalize();
    const targetW = aim.origin.clone().addScaledVector(dir, Math.min(72, Math.max(6, aim.origin.distanceTo(aim.hitWorld) + 1.2)));
    const targetL = this._worldToLocal(targetW, new THREE.Vector3());
    this._vfx?.spawnTracer?.(aim.origin.clone().addScaledVector(aim.direction, 0.85), targetW, { color: 0xffe488, width: 0.04, life: 0.075 });
    const res = this._applyAreaDamage(targetL, targetL.clone().normalize(), 1.9, {
      damage: 34,
      knockback: 6,
      gibsKind: 'flesh',
      decalKind: 'bullet',
      maxObstacles: 2,
    });
    return { weapon: 'minigun', alt: false, ...res };
  }

  _fireMinigunExplosive(aim) {
    this._playAudio('minigun_shot', { intensity: 1, pitch: 0.78 + Math.random() * 0.1 });
    this._shake(0.28, 0.1);
    const targetW = aim.hitWorld;
    this._vfx?.spawnTracer?.(aim.origin.clone().addScaledVector(aim.direction, 0.85), targetW, { color: 0xff8533, width: 0.065, life: 0.09 });
    this._vfx?.spawnExplosion?.(targetW, aim.hitNormal, { radius: 2.8, color: 0xff7020, smoke: false, shockwave: true });
    const res = this._applyAreaDamage(aim.hitLocal, aim.localNormal, 3.6, {
      damage: 78,
      knockback: 15,
      gibsKind: 'stone',
      scorch: true,
      craterRadius: 1.0,
      maxObstacles: 8,
    });
    return { weapon: 'minigun', alt: true, ...res };
  }

  _fireRailgun(aim) {
    const endW = aim.origin.clone().addScaledVector(aim.direction, 95);
    this._vfx?.spawnBeam?.(aim.origin.clone().addScaledVector(aim.direction, 0.9), endW, { color: 0x4ef6ff, radius: 0.14, life: 0.28 });
    this._playAudio('railgun', { intensity: 1 });
    this._shake(0.62, 0.25);
    this._flash(0.45, 0.14, 0x4ef6ff);
    const res = this._applyPiercingBeam(aim.origin, aim.direction, 95, 2.5, {
      damage: 240,
      knockback: 22,
      gibsKind: 'molten',
      scorch: true,
    });
    return { weapon: 'railgun', alt: false, ...res };
  }

  _fireRailgunOvercharge(aim) {
    const endW = aim.origin.clone().addScaledVector(aim.direction, 120);
    this._vfx?.spawnBeam?.(aim.origin.clone().addScaledVector(aim.direction, 0.9), endW, { color: 0x7ffaff, radius: 0.42, life: 0.55 });
    this._vfx?.spawnExplosion?.(aim.hitWorld, aim.hitNormal, { radius: 8.5, color: 0x4ef6ff, smoke: true, shockwave: true });
    this._carveCrater(aim.hitLocal, aim.localNormal, 3.6, { plasma: true, lavaRim: false });
    this._playAudio('railgun_overcharge', { intensity: 1 });
    this._shake(1.15, 0.5);
    this._flash(0.85, 0.26, 0x4ef6ff);
    const beamRes = this._applyPiercingBeam(aim.origin, aim.direction, 120, 4.2, {
      damage: 420,
      knockback: 34,
      gibsKind: 'molten',
      scorch: true,
    });
    const blastRes = this._applyAreaDamage(aim.hitLocal, aim.localNormal, 9.5, {
      damage: 320,
      knockback: 32,
      gibsKind: 'stone',
      scorch: true,
      fireChance: 0.25,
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
    this._vfx?.spawnTracer?.(aim.origin.clone().addScaledVector(aim.direction, 0.9), aim.hitWorld, { color: 0xffaa33, width: 0.12, life: 0.16 });
    const blast = this._detonateAt(aim.hitLocal, aim.localNormal, {
      radius: 9.0,
      craterRadius: 3.4,
      damage: 260,
      knockback: 30,
      color: 0xff6a1a,
      fireCount: 2,
      sound: 'rocket_explode',
      shake: 1.05,
    });
    return { weapon: 'rocket', alt: false, ...blast };
  }

  _fireClusterMortar(aim) {
    this._playAudio('rocket_fire', { intensity: 1 });
    const primary = this._detonateAt(aim.hitLocal, aim.localNormal, {
      radius: 6.5,
      craterRadius: 2.3,
      damage: 180,
      knockback: 22,
      color: 0xff7b24,
      fireCount: 1,
      sound: 'cluster_bomb',
      shake: 0.85,
    });
    // 6 staggered sub-munitions scattered tangentially on the spherical surface
    const n = aim.localNormal.clone().normalize();
    const { tan, bitan } = this._tangentBasis(n);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.35;
      const dist = 4.2 + Math.random() * 4.5;
      const subL = aim.hitLocal.clone()
        .addScaledVector(tan, Math.cos(ang) * dist)
        .addScaledVector(bitan, Math.sin(ang) * dist)
        .normalize()
        .multiplyScalar(aim.hitLocal.length());
      this._delayedEvents.push({
        delay: 0.16 + i * 0.12,
        fn: () => this._detonateAt(subL, subL.clone().normalize(), {
          radius: 5.2,
          craterRadius: 1.9,
          damage: 165,
          knockback: 18,
          color: 0xff5a18,
          fireCount: 1,
          sound: 'rocket_explode',
          shake: 0.55,
        }),
      });
    }
    return { weapon: 'rocket', alt: true, ...primary, subMunitions: 6 };
  }

  _fireFlamethrower(aim) {
    this._playAudio('flamethrower', { intensity: 0.85 });
    const dist = Math.min(18, aim.origin.distanceTo(aim.hitWorld));
    const hitW = aim.origin.clone().addScaledVector(aim.direction, dist);
    const hitL = this._worldToLocal(hitW, new THREE.Vector3());
    const nL = hitL.clone().normalize();
    this._vfx?.spawnFireCluster?.(hitW, aim.hitNormal, { radius: 2.8, duration: 4.5 });
    this._tryStartFire(hitL, 'terrain', null);
    this._burnPatches.push({ localPos: hitL.clone(), radius: 4.2, age: 0, dur: 5.0, tickAcc: 0 });
    const res = this._applyAreaDamage(hitL, nL, 4.2, {
      damage: 45,
      knockback: 3,
      gibsKind: 'molten',
      scorch: true,
      fireChance: 0.75,
      maxObstacles: 6,
    });
    return { weapon: 'flamethrower', alt: false, ...res };
  }

  _fireNapalmBomb(aim) {
    this._playAudio('napalm_splash', { intensity: 1 });
    this._shake(0.65, 0.3);
    this._flash(0.55, 0.24, 0xff5500);
    this._vfx?.spawnExplosion?.(aim.hitWorld, aim.hitNormal, { radius: 6.5, color: 0xff4c0a, smoke: true, shockwave: true });
    this._vfx?.spawnFireCluster?.(aim.hitWorld, aim.hitNormal, { radius: 5.5, duration: 8.5 });
    this._burnPatches.push({ localPos: aim.hitLocal.clone(), radius: 7.5, age: 0, dur: 8.5, tickAcc: 0 });
    for (let i = 0; i < 4; i++) {
      const { tan, bitan } = this._tangentBasis(aim.localNormal);
      const a = (i / 4) * Math.PI * 2;
      const fp = aim.hitLocal.clone()
        .addScaledVector(tan, Math.cos(a) * 3.2)
        .addScaledVector(bitan, Math.sin(a) * 3.2);
      this._tryStartFire(fp, 'terrain', null);
    }
    const res = this._applyAreaDamage(aim.hitLocal, aim.localNormal, 7.8, {
      damage: 140,
      knockback: 10,
      gibsKind: 'molten',
      scorch: true,
      fireChance: 0.95,
    });
    return { weapon: 'flamethrower', alt: true, ...res };
  }

  _firePlasmaBeam(aim) {
    this._playAudio('plasma_beam', { intensity: 0.9 });
    this._vfx?.spawnBeam?.(aim.origin.clone().addScaledVector(aim.direction, 0.85), aim.hitWorld, { color: 0xc060ff, radius: 0.18, life: 0.14 });
    this._shake(0.18, 0.08);
    const res = this._applyAreaDamage(aim.hitLocal, aim.localNormal, 3.0, {
      damage: 78,
      knockback: 8,
      gibsKind: 'molten',
      scorch: true,
      decalKind: 'scorch',
      maxObstacles: 5,
    });
    return { weapon: 'plasma', alt: false, ...res };
  }

  _fireSingularity(aim) {
    this._playAudio('singularity_open', { intensity: 1 });
    this._shake(0.55, 0.35);
    const vortexLocal = aim.hitLocal.clone();
    const vortexNormal = aim.localNormal.clone();
    const vortexWorld = aim.hitWorld.clone();

    const pullTick = (centerWorld, radius, dt) => {
      const centerL = this._worldToLocal(centerWorld || vortexWorld, new THREE.Vector3());
      const wasm = this._wasm;
      const data = wasm?.getOrganismData?.();
      if (data) {
        const p = this._tmpVecA;
        for (let i = 0; i < data.count; i++) {
          if (!data.alive[i]) continue;
          this._getOrganismLocalPos(i, data, p);
          const dist = p.distanceTo(centerL);
          if (dist < radius && dist > 0.2) {
            this._applyOrganismImpulse(i, data, p, centerL, 18 * dt);
            data.healths[i] -= 18 * dt;
            if (data.healths[i] <= 0) {
              data.healths[i] = 0;
              const wp = this._localToWorld(p, this._tmpWorldA);
              this._vfx?.spawnBloodBurst?.(wp, p.clone().normalize(), { count: 8, power: 8, color: 0xb05cff });
              this._renderer?.removeOrganism?.(i);
              this._recordKill(1);
            }
          }
        }
      }
      // Suck nearby birds inward too
      const eco = this._eco;
      if (eco?.birdAgents?.length && eco.meshes?.birds) {
        for (let i = 0; i < eco.birdAgents.length; i++) {
          if (this._deadBirds.has(i)) continue;
          const b = eco.birdAgents[i];
          if (b?.flock?.center) {
            const bPos = b.flock.center.clone().multiplyScalar(b.flock.alt ?? this._planetRadius + 4);
            if (bPos.distanceTo(centerL) < radius * 1.4 && Math.random() < dt * 2.5) {
              this._killBird(i, bPos);
            }
          }
        }
      }
    };

    const implode = (centerWorld, radius) => {
      const cL = this._worldToLocal(centerWorld || vortexWorld, new THREE.Vector3());
      this._detonateAt(cL, cL.clone().normalize(), {
        radius: Math.max(11, radius * 0.9),
        craterRadius: 4.5,
        damage: 420,
        knockback: 45,
        color: 0xa855f7,
        plasma: true,
        fireCount: 1,
        sound: 'singularity_implode',
        shake: 1.4,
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
      this._spawnWaveRing(vortexLocal, 14, 0xa855f7, 2.8);
      this._delayedEvents.push({ delay: 2.6, fn: () => implode(vortexWorld, 14) });
    }
    return { weapon: 'plasma', alt: true, spawnedSingularity: true };
  }

  _fireMiniNuke(aim) {
    this._playAudio('nuke_launch', { intensity: 1 });
    return this.orbitalNukeAt(aim.hitWorld, aim.hitNormal);
  }

  _fireOrbitalIonBeam(aim) {
    this._playAudio('orbital_lock', { intensity: 1 });
    const skyTop = aim.hitWorld.clone().addScaledVector(aim.hitNormal, 95);
    this._vfx?.spawnBeam?.(skyTop, aim.hitWorld, { color: 0x38f2ff, radius: 1.15, life: 1.35 });
    this._spawnWaveRing(aim.hitLocal, 18, 0x38f2ff, 1.3);
    this._playAudio('orbital_beam', { intensity: 1 });
    this._flash(1.0, 0.42, 0x67f5ff);
    this._shake(1.6, 0.85);
    const blast = this._detonateAt(aim.hitLocal, aim.localNormal, {
      radius: 16.5,
      craterRadius: 6.2,
      damage: 850,
      knockback: 48,
      color: 0x38f2ff,
      plasma: true,
      isNuke: false,
      fireCount: 3,
      sound: 'orbital_beam',
      shake: 1.5,
    });
    return { weapon: 'nuke', alt: true, ...blast };
  }

  // ---------- Genesis Apocalypse API ----------

  orbitalNukeAt(worldPos, worldNormal = null) {
    if (!worldPos) return { ok: false };
    const hitW = worldPos.clone();
    const hitN = worldNormal ? worldNormal.clone().normalize() : hitW.clone().normalize();
    const hitL = this._worldToLocal(hitW, new THREE.Vector3());
    const nL = hitL.clone().normalize();

    const fxRadius = Math.min(9.5, Math.max(4.5, (this._planetRadius || 15) * 0.52));
    this._playAudio('nuke_detonate', { intensity: 1 });
    this._flash(0.55, 0.24, 0xffd2a0);
    this._shake(1.6, 0.9, 0.85);
    this._vfx?.spawnExplosion?.(hitW, hitN, { radius: fxRadius, color: 0xff6b1a, smoke: true, shockwave: true, isNuke: true });
    this._spawnWaveRing(hitL, 18, 0xff9f43, 1.4);

    const blast = this._detonateAt(hitL, nL, {
      radius: 21,
      craterRadius: 7.4,
      damage: 1200,
      knockback: 56,
      color: 0xff6b1a,
      isNuke: true,
      fireCount: 4,
      sound: 'nuke_detonate',
      shake: 1.4,
    });
    this._planet?.onPlanetEvent?.('meteor');
    this._toast('☢ Orbitale Mini-Nuke gedetoneerd!', 'warn', 2400);
    return { ok: true, ...blast };
  }

  meteorSwarm(count = 7) {
    const n = Math.max(1, Math.min(18, Math.floor(count)));
    const grp = this._planetGroup;
    for (let i = 0; i < n; i++) {
      const targetLocal = this._pickRandomLandLocalPoint();
      const up = targetLocal.clone().normalize();
      const { tan } = this._tangentBasis(up);
      const startLocal = targetLocal.clone().addScaledVector(up, 34 + Math.random() * 18).addScaledVector(tan, (Math.random() - 0.5) * 18);
      const delay = i * 0.28 + Math.random() * 0.12;
      const power = 0.85 + Math.random() * 0.55;

      this._delayedEvents.push({
        delay,
        fn: () => {
          if (this._disposed || !grp) {
            this._detonateAt(targetLocal, up, {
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
          const mat = new THREE.MeshStandardMaterial({
            color: 0x3b261c,
            emissive: new THREE.Color(0xff5a12),
            emissiveIntensity: 2.2,
            roughness: 0.75,
          });
          const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 * power, 0), mat);
          mesh.position.copy(startLocal);
          grp.add(mesh);

          const trailMat = new THREE.LineBasicMaterial({ color: 0xff8c2a, transparent: true, opacity: 0.9 });
          const trailGeom = new THREE.BufferGeometry().setFromPoints([startLocal.clone(), startLocal.clone()]);
          const trail = new THREE.Line(trailGeom, trailMat);
          grp.add(trail);

          this._meteors.push({ mesh, trail, startLocal, targetLocal, t: 0, dur: 0.65 + Math.random() * 0.3, power });
        },
      });
    }
    this._planet?.renderer?.triggerMeteorImpact?.();
    this._playAudio('nuke_launch', { intensity: 0.9 });
    this._toast(`☄ Meteorenregen onderweg (${n} inslagen)!`, 'warn', 2400);
    return { ok: true, count: n };
  }

  lavaFissureAt(worldPos, worldNormal = null) {
    if (!worldPos) return { ok: false };
    const hitL = this._worldToLocal(worldPos, new THREE.Vector3());
    const nL = worldNormal ? this._worldDirToLocal(worldNormal, new THREE.Vector3()) : hitL.clone().normalize();
    const { tan, bitan } = this._tangentBasis(nL);
    const angle = Math.random() * Math.PI * 2;
    const axis = tan.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bitan, Math.sin(angle)).normalize();
    const rBase = hitL.length();
    const vents = 5;

    for (let i = 0; i < vents; i++) {
      const offset = (i - Math.floor(vents / 2)) * 4.4;
      const ventL = hitL.clone().addScaledVector(axis, offset).normalize().multiplyScalar(rBase);
      const ventN = ventL.clone().normalize();
      this._delayedEvents.push({
        delay: i * 0.19,
        fn: () => {
          this._detonateAt(ventL, ventN, {
            radius: 6.2,
            craterRadius: 2.5,
            damage: 240,
            knockback: 22,
            color: 0xff3b08,
            lavaRim: true,
            fireCount: 1,
            sound: 'stone_collapse',
            shake: 0.72,
          });
          this._planet?.renderer?.triggerVolcanoEruption?.(1.1);
        },
      });
    }
    this._planet?.setVolcanoes?.(true);
    this._toast('🌋 Lavaspleet opent met 5 vulkanische kraters!', 'warn', 2400);
    return { ok: true, vents };
  }

  bioExtinctionWave() {
    const grp = this._planetGroup;
    const r = this._planetRadius;
    if (grp) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff1e4d,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r + 0.6, 40, 28), mat);
      grp.add(mesh);
      this._waves.push({ mesh, mat, age: 0, dur: 1.9, startScale: 0.85, maxScale: 1.38 });
    }

    this._vfxCore?.triggerSonarPulse?.();
    this._flash(0.75, 0.45, 0xff2255);
    this._shake(1.1, 0.55);
    this._playAudio('planet_crack', { intensity: 0.85, pitch: 1.25 });

    // Kill ~78-88% of organisms and trigger panic in survivors
    let kills = 0;
    const wasm = this._wasm;
    const data = wasm?.getOrganismData?.();
    if (data) {
      const p = this._tmpVecA;
      for (let i = 0; i < data.count; i++) {
        if (!data.alive[i]) continue;
        const rate = data.types[i] === Fs.PLANT ? 0.68 : 0.84;
        if (Math.random() < rate) {
          this._getOrganismLocalPos(i, data, p);
          data.healths[i] = 0;
          this._renderer?.removeOrganism?.(i);
          if (kills < 28) {
            const wp = this._localToWorld(p, this._tmpWorldA);
            this._vfx?.spawnBloodBurst?.(wp, p.clone().normalize(), { count: 4, power: 6, color: 0xaa0b22 });
          }
          kills++;
        } else {
          // Survivors scatter in panic
          data.velocitiesX[i] += (Math.random() - 0.5) * 8;
          data.velocitiesZ[i] += (Math.random() - 0.5) * 8;
        }
      }
      this._recordKill(kills);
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

    this._toast(`☣ Bio-Extinctiegolf: ${kills} organismen weggevaagd!`, 'warn', 2600);
    return { ok: true, kills };
  }

  crackPlanetCore() {
    const grp = this._planetGroup;
    if (!grp) return { ok: false };

    if (!this._crackGroup) {
      const r = this._planetRadius;
      const crackGrp = new THREE.Group();
      crackGrp.name = 'planet-core-crack-shell';

      // 1) Branching magma fissure shell hugging the sphere surface (NormalBlending prevents whiteout bloom)
      const tex = createCrackTexture();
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

      // 2) Molten inner core glow visible inside carved craters
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xcc2600,
        transparent: true,
        opacity: 0.28,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const innerMesh = new THREE.Mesh(new THREE.SphereGeometry(r * 0.86, 32, 24), innerMat);
      crackGrp.add(innerMesh);

      // 3) 3D jagged glowing tectonic fault line segments arching slightly over the terrain
      const linePositions = [];
      let s = 48151623;
      const rng = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      for (let f = 0; f < 14; f++) {
        let dir = new THREE.Vector3(rng() * 2 - 1, (rng() * 2 - 1) * 0.85, rng() * 2 - 1).normalize();
        const { tan, bitan } = this._tangentBasis(dir);
        let heading = rng() * Math.PI * 2;
        const axis = tan.clone().multiplyScalar(Math.cos(heading)).addScaledVector(bitan, Math.sin(heading));
        for (let k = 0; k < 12; k++) {
          const a = dir.clone().multiplyScalar(r + 0.42 + rng() * 0.22);
          dir = dir.clone().addScaledVector(axis, 0.14).addScaledVector(bitan, (rng() - 0.5) * 0.09).normalize();
          const b = dir.clone().multiplyScalar(r + 0.42 + rng() * 0.22);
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

    // Cancel pending delayed impacts & active meteors/waves
    this._delayedEvents.length = 0;
    this._burnPatches.length = 0;
    for (const m of this._meteors) {
      m.mesh?.parent?.remove?.(m.mesh);
      m.trail?.parent?.remove?.(m.trail);
      disposeObject3D(m.mesh);
      disposeObject3D(m.trail);
    }
    this._meteors.length = 0;
    for (const w of this._waves) {
      w.mesh?.parent?.remove?.(w.mesh);
      disposeObject3D(w.mesh);
    }
    this._waves.length = 0;

    // 1) Remove planet core crack shell
    if (this._crackGroup) {
      this._crackGroup.parent?.remove?.(this._crackGroup);
      disposeObject3D(this._crackGroup);
      this._crackGroup = null;
      this._crackShellMat = null;
      this._crackInnerMat = null;
      this._crackLinesMat = null;
    }
    this._coreCracked = false;

    // 2) Clear voxel craters & terrain scorch decals
    this._voxelCrust?.clearAll?.();
    const uCraters = r?.terrainUniforms?.uCraters?.value;
    if (Array.isArray(uCraters)) {
      for (const c of uCraters) c?.set?.(0, 1, 0, 0);
      r.craterCursor = 0;
    }
    const uCraterCenters = r?.terrainUniforms?.uCraterCenters?.value;
    if (Array.isArray(uCraterCenters)) {
      for (const c of uCraterCenters) c?.set?.(0, 1, 0, 0);
    }
    if (r?.terrainUniforms?.uCraterCount) r.terrainUniforms.uCraterCount.value = 0;

    // 3) Clear active terrain fires
    if (r?.fires && typeof r.fires.entries === 'function') {
      for (const [, f] of r.fires) {
        f?.mesh?.parent?.remove?.(f.mesh);
      }
      r.fires.clear?.();
    }

    // 4) Restore destroyed instanced flora/rocks/icebergs/coral/biolum
    if (eco && this._destroyedObstacles.size > 0) {
      const dirtyMeshes = new Set();
      for (const rec of this._destroyedObstacles.values()) {
        const mesh = eco.meshes?.[rec.kind];
        if (mesh && rec.origMatrix) {
          mesh.setMatrixAt(rec.index, rec.origMatrix);
          dirtyMeshes.add(mesh);
        }
        if (rec.obs) rec.obs.destroyed = false;
      }
      for (const mesh of dirtyMeshes) mesh.instanceMatrix.needsUpdate = true;
      this._destroyedObstacles.clear();
    } else if (eco && typeof eco.rebuild === 'function') {
      const seed = Number(this._planet?.state?.seed ?? this._planet?.currentSeed ?? 42071);
      try {
        eco.rebuild(seed, eco.planetRadius ?? this._planetRadius, eco.detailLevel ?? 'high');
      } catch {
        // Ignore if terrain height callback is unavailable
      }
    }

    // 5) Restore dead birds & mantas
    if (eco?.birdAgents) {
      for (const idx of this._deadBirds) {
        const b = eco.birdAgents[idx];
        if (b) {
          b.dead = false;
          b._destructHp = undefined;
        }
      }
    }
    this._deadBirds.clear();

    if (eco?.mantaAgents) {
      for (const idx of this._deadMantas) {
        const m = eco.mantaAgents[idx];
        if (m) {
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

    // 7) Restore landmarks
    for (const rec of this._destroyedLandmarks.values()) {
      const node = rec.info?.node;
      if (node) {
        node.visible = true;
        if (rec.origScale) node.scale.copy(rec.origScale);
      }
      if (rec.info) rec.info.destroyed = false;
    }
    this._destroyedLandmarks.clear();

    // 8) Restore buildings
    if (r?.buildings) {
      for (const rec of this._destroyedBuildings.values()) {
        if (rec.entry) {
          rec.entry.health = rec.origHealth ?? 100;
          if (rec.entry.mesh) {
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
            rec.entry.mesh.visible = true;
            (rec.parent || grp)?.add?.(rec.entry.mesh);
          }
          r.resources.set(rec.id, rec.entry);
        }
      }
    }
    this._destroyedResources.clear();

    // 10) Restore breakable crystals
    const crystals = this._planet?._planetCrystals;
    if (Array.isArray(crystals) && this._destroyedCrystals.length > 0) {
      for (const rec of this._destroyedCrystals) {
        if (rec.data?.mesh) {
          rec.data.mesh.visible = true;
          (rec.parent || grp)?.add?.(rec.data.mesh);
        }
        crystals.push(rec.data);
      }
    }
    this._destroyedCrystals.length = 0;

    // 11) Reset VFX debris/decals & arsenal counters
    this._vfx?.resetAll?.();
    this._arsenal?.resetStats?.();

    // 12) Respawn minimal living population if critically low
    const wasm = this._wasm;
    const data = wasm?.getOrganismData?.();
    if (data && wasm?.spawnOrganism) {
      let aliveCount = 0;
      for (let i = 0; i < data.count; i++) if (data.alive[i]) aliveCount++;
      if (aliveCount < 45) {
        for (let i = 0; i < 40; i++) {
          wasm.spawnOrganism(Fs.PLANT, Math.random() * 100, 0, 12 + Math.random() * 76, INVALID_ID);
        }
        for (let i = 0; i < 18; i++) {
          wasm.spawnOrganism(Fs.HERBIVORE, Math.random() * 100, 0, 15 + Math.random() * 70, INVALID_ID);
        }
        for (let i = 0; i < 6; i++) {
          wasm.spawnOrganism(Fs.CARNIVORE, Math.random() * 100, 0, 18 + Math.random() * 64, INVALID_ID);
        }
        const tribes = wasm.getAllTribes?.(true) ?? [];
        if (tribes.length > 0) {
          for (let i = 0; i < 10; i++) {
            const tid = tribes[i % tribes.length].id;
            wasm.spawnOrganism(Fs.HUMANOID, Math.random() * 100, 0, 20 + Math.random() * 60, tid);
          }
        }
      }
    }

    this._toast('↺ Wereld hersteld — natuur, steden & kraters gerepareerd!', 'ok', 2400);
    return { ok: true };
  }

  // ---------- Frame Update ----------

  update(dt = 0.016) {
    if (this._disposed) return;
    const step = clamp(Number(dt) || 0, 0, 0.1);
    this._time += step;

    // 1) Keep dead birds & mantas hidden every frame (biomeEcosystem.update rewrites matrices!)
    this._maskDeadAgents();

    // 2) Gradually recover firefly glow after nearby blasts
    if (this._fireflyDim > 0 && this._eco?.fireflyPoints?.material) {
      this._fireflyDim = Math.max(0, this._fireflyDim - step * 0.22);
      const base = this._fireflyBaseOpacity ?? 0.85;
      this._eco.fireflyPoints.material.opacity = base * (1 - this._fireflyDim * 0.85);
    }

    // 3) Process delayed events (cluster sub-bombs, fissure vents, meteors)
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

    // 4) Update falling meteors
    for (let i = this._meteors.length - 1; i >= 0; i--) {
      const m = this._meteors[i];
      m.t += step;
      const u = clamp(m.t / m.dur, 0, 1);
      m.mesh.position.lerpVectors(m.startLocal, m.targetLocal, u * u);
      m.mesh.rotation.x += step * 4.5;
      m.mesh.rotation.y += step * 3.1;
      const tailPos = m.mesh.position.clone().lerp(m.startLocal, 0.28);
      const attr = m.trail.geometry.getAttribute('position');
      if (attr) {
        attr.setXYZ(0, tailPos.x, tailPos.y, tailPos.z);
        attr.setXYZ(1, m.mesh.position.x, m.mesh.position.y, m.mesh.position.z);
        attr.needsUpdate = true;
      }
      if (u >= 1) {
        m.mesh.parent?.remove?.(m.mesh);
        m.trail.parent?.remove?.(m.trail);
        disposeObject3D(m.mesh);
        disposeObject3D(m.trail);
        this._meteors.splice(i, 1);
        this._detonateAt(m.targetLocal, m.targetLocal.clone().normalize(), {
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

    // 5) Update expanding apocalypse waves
    for (let i = this._waves.length - 1; i >= 0; i--) {
      const w = this._waves[i];
      w.age += step;
      const u = clamp(w.age / w.dur, 0, 1);
      const s = (w.startScale ?? 0.2) + ((w.maxScale ?? 1) - (w.startScale ?? 0.2)) * (1 - Math.pow(1 - u, 3));
      w.mesh.scale.setScalar(s);
      w.mat.opacity = (1 - u) * 0.55;
      if (u >= 1) {
        w.mesh.parent?.remove?.(w.mesh);
        disposeObject3D(w.mesh);
        this._waves.splice(i, 1);
      }
    }

    // 6) Update active burning patches (continuous DoT & slow spread)
    for (let i = this._burnPatches.length - 1; i >= 0; i--) {
      const bp = this._burnPatches[i];
      bp.age += step;
      bp.tickAcc += step;
      if (bp.tickAcc >= 0.45) {
        bp.tickAcc = 0;
        this._applyAreaDamage(bp.localPos, bp.localPos.clone().normalize(), bp.radius, {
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

    // 7) Animate persistent tectonic core crack magma pulse
    if (this._coreCracked && this._crackGroup) {
      this._crackPulse += step;
      const pulse = 0.72 + Math.sin(this._crackPulse * 3.1) * 0.16 + Math.sin(this._crackPulse * 7.3) * 0.08;
      if (this._crackShellMat) this._crackShellMat.opacity = clamp(pulse, 0.55, 1.0);
      if (this._crackInnerMat) this._crackInnerMat.opacity = clamp(0.45 + Math.sin(this._crackPulse * 2.3) * 0.2, 0.3, 0.85);
      if (this._crackLinesMat) this._crackLinesMat.opacity = clamp(0.65 + Math.sin(this._crackPulse * 5.2) * 0.25, 0.45, 1.0);
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._delayedEvents.length = 0;
    this._burnPatches.length = 0;
    for (const m of this._meteors) {
      m.mesh?.parent?.remove?.(m.mesh);
      m.trail?.parent?.remove?.(m.trail);
      disposeObject3D(m.mesh);
      disposeObject3D(m.trail);
    }
    this._meteors.length = 0;
    for (const w of this._waves) {
      w.mesh?.parent?.remove?.(w.mesh);
      disposeObject3D(w.mesh);
    }
    this._waves.length = 0;
    if (this._crackGroup) {
      this._crackGroup.parent?.remove?.(this._crackGroup);
      disposeObject3D(this._crackGroup);
      this._crackGroup = null;
    }
  }

  // ---------- Internal Combat & Destruction Helpers ----------

  _tangentBasis(normal) {
    const n = normal.clone().normalize();
    const ref = Math.abs(n.y) < 0.9 ? this._upRef : new THREE.Vector3(1, 0, 0);
    const tan = new THREE.Vector3().crossVectors(ref, n).normalize();
    const bitan = new THREE.Vector3().crossVectors(n, tan).normalize();
    return { tan, bitan };
  }

  _detonateAt(localPos, localNormal, opts = {}) {
    const radius = opts.radius ?? 8;
    const worldPos = this._localToWorld(localPos, new THREE.Vector3());
    const worldNorm = this._localDirToWorld(localNormal, new THREE.Vector3());

    this._vfx?.spawnExplosion?.(worldPos, worldNorm, {
      radius,
      color: opts.color ?? 0xff6a1a,
      smoke: true,
      shockwave: true,
      isNuke: !!opts.isNuke,
    });
    if (opts.craterRadius > 0) {
      this._carveCrater(localPos, localNormal, opts.craterRadius, {
        plasma: !!opts.plasma,
        lavaRim: !!opts.lavaRim || !!opts.isNuke,
      });
    }
    if (opts.fireCount > 0) {
      for (let i = 0; i < opts.fireCount; i++) {
        const { tan, bitan } = this._tangentBasis(localNormal);
        const ang = (i / opts.fireCount) * Math.PI * 2;
        const dist = i === 0 ? 0 : radius * 0.35;
        const fp = localPos.clone()
          .addScaledVector(tan, Math.cos(ang) * dist)
          .addScaledVector(bitan, Math.sin(ang) * dist);
        this._tryStartFire(fp, 'terrain', null);
      }
      this._vfx?.spawnFireCluster?.(worldPos, worldNorm, { radius: radius * 0.45, duration: 5.5 });
    }
    if (opts.sound) this._playAudio(opts.sound, { intensity: 1 });
    if (opts.shake) this._shake(opts.shake, 0.35 + opts.shake * 0.25);
    this._flash(clamp((opts.shake ?? 0.6) * 0.5, 0.2, 0.9), 0.22, opts.color ?? 0xff8833);

    return this._applyAreaDamage(localPos, localNormal, radius, {
      damage: opts.damage ?? 220,
      knockback: opts.knockback ?? 25,
      gibsKind: opts.plasma ? 'molten' : 'stone',
      scorch: true,
      fireChance: opts.fireCount > 0 ? 0.35 : 0.1,
    });
  }

  _applyPiercingBeam(originWorld, dirWorld, maxDist, hitRadius, opts = {}) {
    const startL = this._worldToLocal(originWorld, new THREE.Vector3());
    const dirL = this._worldDirToLocal(dirWorld, new THREE.Vector3());
    let kills = 0;
    let destroyed = 0;
    let hits = 0;

    // Sample points along the ray for instanced obstacle slicing + crater decals
    const samples = 6;
    for (let s = 1; s <= samples; s++) {
      const sp = startL.clone().addScaledVector(dirL, (s / samples) * Math.min(maxDist, 65));
      const r = this._applyAreaDamage(sp, sp.clone().normalize(), hitRadius, {
        damage: opts.damage ?? 220,
        knockback: opts.knockback ?? 20,
        gibsKind: opts.gibsKind ?? 'molten',
        scorch: s === samples || s % 2 === 0,
        maxObstacles: 6,
      });
      kills += r.kills;
      destroyed += r.destroyed;
      hits += r.hits;
    }
    return { kills, destroyed, hits };
  }

  _applyAreaDamage(centerLocal, normalLocal, radius, opts = {}) {
    const damage = opts.damage ?? 80;
    const knockback = opts.knockback ?? 12;
    const centerW = this._localToWorld(centerLocal, new THREE.Vector3());
    const normW = this._localDirToWorld(normalLocal, new THREE.Vector3());
    let kills = 0;
    let destroyed = 0;
    let hits = 0;

    // Scorch / bullet decal on planet surface
    if (opts.scorch !== false) {
      const planetMesh = this._renderer?.planet ?? this._renderer?.planetMesh ?? null;
      this._vfx?.spawnDecal?.(opts.decalKind || 'scorch', centerW, normW, {
        scale: clamp(radius * 0.42, 0.35, 3.8),
        targetMesh: planetMesh,
      });
    }

    // 1) WASM organisms (plants, herbivores, carnivores, humanoids)
    const wasm = this._wasm;
    const data = wasm?.getOrganismData?.();
    if (data) {
      const p = this._tmpVecA;
      let orgHits = 0;
      for (let i = 0; i < data.count && orgHits < MAX_ORG_HITS_PER_BLAST; i++) {
        if (!data.alive[i]) continue;
        this._getOrganismLocalPos(i, data, p);
        const dist = p.distanceTo(centerLocal);
        if (dist <= radius) {
          const falloff = 1 - clamp(dist / radius, 0, 0.85) * 0.65;
          data.healths[i] -= damage * falloff;
          this._applyOrganismImpulse(i, data, p, centerLocal, -knockback * falloff);
          hits++;
          orgHits++;
          if (data.healths[i] <= 0) {
            data.healths[i] = 0;
            const wp = this._localToWorld(p, this._tmpWorldA);
            const wn = p.clone().normalize().applyQuaternion(this._planetGroup?.quaternion ?? new THREE.Quaternion());
            this._vfx?.spawnBloodBurst?.(wp, wn, {
              count: data.types[i] === Fs.PLANT ? 6 : 12,
              power: 9 + knockback * 0.35,
              color: data.types[i] === Fs.PLANT ? 0x2f7d32 : 0x8f0d18,
            });
            if (data.types[i] !== Fs.PLANT) {
              this._vfx?.spawnGibs?.(wp, wn, { kind: opts.gibsKind === 'molten' ? 'molten' : 'flesh', count: 5, speed: 9 });
            }
            this._renderer?.removeOrganism?.(i);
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
      const m = this._tmpMat;
      const pos = this._tmpVecB;
      for (let i = 0; i < eco.birdAgents.length; i++) {
        if (this._deadBirds.has(i)) continue;
        eco.meshes.birds.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        if (pos.lengthSq() > 1 && pos.distanceTo(centerLocal) <= Math.max(radius * 1.45, 5.5)) {
          const b = eco.birdAgents[i];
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
      const m = this._tmpMat;
      const pos = this._tmpVecB;
      for (let i = 0; i < eco.mantaAgents.length; i++) {
        if (this._deadMantas.has(i)) continue;
        eco.meshes.mantas.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        if (pos.lengthSq() > 1 && pos.distanceTo(centerLocal) <= Math.max(radius * 1.35, 5.0)) {
          const mt = eco.mantaAgents[i];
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
      const cDir = this._tmpNormal.copy(centerLocal).normalize();
      const angRad = clamp((radius * 1.15) / Math.max(40, this._planetRadius), 0.03, 0.45);
      const buf = this._obsBuf;
      eco.queryNearbyObstacles(cDir.x, cDir.y, cDir.z, angRad, buf);
      const maxObs = opts.maxObstacles ?? MAX_OBSTACLE_HITS_PER_BLAST;
      let obsDestroyed = 0;
      const dirtyMeshes = new Set();
      for (let i = 0; i < buf.length && obsDestroyed < maxObs; i++) {
        const obs = buf[i];
        if (!obs || obs.destroyed) continue;
        const obsR = this._planetRadius + (obs.baseH ?? 0.5);
        const ox = obs.nx * obsR;
        const oy = obs.ny * obsR;
        const oz = obs.nz * obsR;
        const d = Math.hypot(ox - centerLocal.x, oy - centerLocal.y, oz - centerLocal.z);
        if (d <= radius + (obs.radius ?? 0.4)) {
          const mesh = eco.meshes[obs.kind];
          if (!mesh) continue;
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
            const opW = this._localToWorld(this._tmpVecC.set(ox, oy, oz), this._tmpWorldB);
            this._vfx?.spawnGibs?.(opW, normW, {
              kind: OBSTACLE_MAT_KIND[obs.kind] || 'wood',
              count: 4,
              speed: 7 + knockback * 0.25,
            });
          }
          if (opts.fireChance && Math.random() < opts.fireChance && obsDestroyed <= 2) {
            this._tryStartFire(new THREE.Vector3(ox, oy, oz), 'terrain', null);
          }
        }
      }
      for (const mesh of dirtyMeshes) mesh.instanceMatrix.needsUpdate = true;
    }

    // 5) Tribe Buildings (HP tracking + fracture + campfire cleanup)
    const r = this._renderer;
    if (r?.buildings?.size > 0) {
      const toRemove = [];
      for (const [id, entry] of r.buildings) {
        if (!entry?.mesh) continue;
        const dist = entry.mesh.position.distanceTo(centerLocal);
        if (dist <= radius + 1.2) {
          if (!Number.isFinite(entry.health)) entry.health = 100;
          const prevHp = entry.health;
          entry.health -= damage;
          hits++;
          if (entry.health <= 0) {
            toRemove.push({ id, entry, origHealth: prevHp > 0 ? Math.max(prevHp, 100) : 100 });
          }
        }
      }
      for (const item of toRemove) {
        const { id, entry, origHealth } = item;
        const parent = entry.mesh.parent || this._planetGroup;
        if (!this._destroyedBuildings.has(id)) {
          this._destroyedBuildings.set(id, { id, entry, parent, origHealth });
        }
        const bw = this._localToWorld(entry.mesh.position, this._tmpWorldA);
        if (this._vfx?.fractureOrSliceObject) {
          try {
            this._vfx.fractureOrSliceObject(entry.mesh, {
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
        this._tryStartFire(entry.mesh.position.clone(), 'building', id);
        parent?.remove?.(entry.mesh);
        r.buildings.delete(id);
        r.visualEffects?.removeCampfireGlow?.(id);
        this._playAudio('wood_shatter', { intensity: 0.9 });
        destroyed++;
      }
    }

    // 6) Resource nodes
    if (r?.resources?.size > 0) {
      const toRemove = [];
      for (const [id, entry] of r.resources) {
        if (!entry?.mesh) continue;
        if (entry.mesh.position.distanceTo(centerLocal) <= radius + 0.9) {
          toRemove.push({ id, entry });
        }
      }
      for (const { id, entry } of toRemove) {
        const parent = entry.mesh.parent || this._planetGroup;
        if (!this._destroyedResources.has(id)) {
          this._destroyedResources.set(id, { id, entry, parent });
        }
        const rw = this._localToWorld(entry.mesh.position, this._tmpWorldA);
        this._vfx?.spawnGibs?.(rw, normW, { kind: 'stone', count: 6, speed: 8 });
        parent?.remove?.(entry.mesh);
        r.resources.delete(id);
        destroyed++;
        hits++;
      }
    }

    // 7) Biome landmarks (landmarkInfo is keyed by biome)
    if (eco?.landmarkInfo) {
      for (const [biome, info] of Object.entries(eco.landmarkInfo)) {
        if (!info?.node || info.destroyed) continue;
        const dist = info.node.position.distanceTo(centerLocal);
        if (dist <= radius + (info.radius ?? 2.2)) {
          info._destructHp = (info._destructHp ?? 260) - damage;
          hits++;
          if (info._destructHp <= 0) {
            if (!this._destroyedLandmarks.has(biome)) {
              this._destroyedLandmarks.set(biome, {
                biome,
                info,
                origScale: info.node.scale.clone(),
                origVisible: info.node.visible,
              });
            }
            const lw = this._localToWorld(info.node.position, this._tmpWorldA);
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
    if (eco?.meshes?.birds) {
      eco.meshes.birds.setMatrixAt(index, this._zeroMatrix);
      eco.meshes.birds.instanceMatrix.needsUpdate = true;
    }
    if (localPos) {
      const wp = this._localToWorld(localPos, this._tmpWorldA);
      this._vfx?.spawnBloodBurst?.(wp, localPos.clone().normalize(), { count: 6, power: 7, color: 0xcc2222 });
    }
  }

  _killManta(index, localPos) {
    const eco = this._eco;
    const m = eco?.mantaAgents?.[index];
    if (m) m.dead = true;
    this._deadMantas.add(index);
    if (eco?.meshes?.mantas) {
      eco.meshes.mantas.setMatrixAt(index, this._zeroMatrix);
      eco.meshes.mantas.instanceMatrix.needsUpdate = true;
    }
    if (localPos) {
      const wp = this._localToWorld(localPos, this._tmpWorldA);
      this._vfx?.spawnBloodBurst?.(wp, localPos.clone().normalize(), { count: 8, power: 7, color: 0xaa1133 });
    }
  }

  _maskDeadAgents() {
    const eco = this._eco;
    if (!eco) return;
    if (this._deadBirds.size > 0 && eco.meshes?.birds) {
      for (const idx of this._deadBirds) {
        if (idx < eco.meshes.birds.count) eco.meshes.birds.setMatrixAt(idx, this._zeroMatrix);
      }
      eco.meshes.birds.instanceMatrix.needsUpdate = true;
    }
    if (this._deadMantas.size > 0 && eco.meshes?.mantas) {
      for (const idx of this._deadMantas) {
        if (idx < eco.meshes.mantas.count) eco.meshes.mantas.setMatrixAt(idx, this._zeroMatrix);
      }
      eco.meshes.mantas.instanceMatrix.needsUpdate = true;
    }
  }

  _carveCrater(localPos, localNormal, radiusM = 2.4, opts = {}) {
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
    const r = this._renderer;
    const craters = r?.terrainUniforms?.uCraters?.value;
    if (Array.isArray(craters) && craters.length > 0) {
      const cursor = Number(r.craterCursor ?? 0) % craters.length;
      const n = localNormal.clone().normalize();
      craters[cursor]?.set?.(n.x, n.y, n.z, 1);
      r.craterCursor = (cursor + 1) % craters.length;
    }
  }

  _tryStartFire(localPos, targetType = 'terrain', targetId = null) {
    const r = this._renderer;
    if (!r?.startFire) return;
    if (r.fires && r.fires.size >= MAX_ACTIVE_FIRES) return;
    try {
      r.startFire(targetId, targetType, localPos.clone());
    } catch {
      // Non-fatal
    }
  }

  _spawnWaveRing(localPos, maxRadius, color = 0xff7722, duration = 0.8) {
    const grp = this._planetGroup;
    if (!grp) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const geom = new THREE.RingGeometry(0.76, 1.0, 32);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(localPos).addScaledVector(localPos.clone().normalize(), 0.25);
    const n = localPos.clone().normalize();
    this._tmpQuat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    mesh.quaternion.copy(this._tmpQuat);
    grp.add(mesh);
    this._waves.push({ mesh, mat, age: 0, dur: duration, startScale: 0.5, maxScale: maxRadius });
  }
}
