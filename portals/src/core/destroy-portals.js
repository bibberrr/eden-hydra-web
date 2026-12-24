/* EDEN // HYDRA — AI Portals Destruction & Arsenal Engine
   Standalone Three.js r187 ESM module runnable inside ANY of the 477 AI Portals worlds.
   - All 8 Destroy Arsenal weapons (primary + alt fire)
   - @dgreenheck/three-pinata Voronoi fracture & chainsaw sliceWorld (with safe shard fallback)
   - Unlimited non-skybox architecture destruction with full instant restoreWorld()
   - 3D surface decals via DecalGeometry (blood, pools, scorch, bullet holes)
   - Living articulated low-poly creatures & tribe warriors with BVH floor snapping & flee/charge AI
   - Lightweight procedural Web Audio SFX synth (zero extra network load) */

import * as THREE from "three";
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js";
import { DestructibleMesh, FractureOptions, SliceOptions } from "@dgreenheck/three-pinata";

export const PORTALS_ARSENAL_WEAPONS = [
  { id: "chainsaw", name: "Chainsaw Ripper", primaryCd: 0.11, altCd: 0.85, hold: true, color: 0xff4030 },
  { id: "shotgun", name: "Auto-Shotgun", primaryCd: 0.4, altCd: 0.6, hold: false, color: 0xff8c2a },
  { id: "minigun", name: "Rotary Minigun", primaryCd: 0.065, altCd: 0.13, hold: true, color: 0xffd24a },
  { id: "railgun", name: "Hyper Railgun", primaryCd: 0.6, altCd: 1.25, hold: false, color: 0x3ef2ff },
  { id: "rocket", name: "Rocket Launcher", primaryCd: 0.68, altCd: 1.25, hold: false, color: 0xff5a1a },
  { id: "flamethrower", name: "Napalm Thrower", primaryCd: 0.07, altCd: 0.85, hold: true, color: 0xff6e0a },
  { id: "plasma", name: "Plasma Melter", primaryCd: 0.08, altCd: 2.1, hold: true, color: 0x9b5bff },
  { id: "nuke", name: "Tactical Nuke", primaryCd: 3.2, altCd: 4.5, hold: false, color: 0x7aff2a },
];

const WEAPON_BY_ID = new Map(PORTALS_ARSENAL_WEAPONS.map((w, i) => [w.id, { ...w, index: i }]));

function resolveWeapon(weaponIdOrIndex) {
  if (typeof weaponIdOrIndex === "number" && Number.isFinite(weaponIdOrIndex)) {
    const idx = ((weaponIdOrIndex | 0) % PORTALS_ARSENAL_WEAPONS.length + PORTALS_ARSENAL_WEAPONS.length) % PORTALS_ARSENAL_WEAPONS.length;
    return { ...PORTALS_ARSENAL_WEAPONS[idx], index: idx };
  }
  const key = String(weaponIdOrIndex || "shotgun").toLowerCase().trim();
  if (WEAPON_BY_ID.has(key)) return WEAPON_BY_ID.get(key);
  const asNum = Number(key);
  if (Number.isFinite(asNum)) return resolveWeapon(asNum);
  return { ...PORTALS_ARSENAL_WEAPONS[1], index: 1 };
}

function getQualityCaps(qualityStr) {
  const q = String(qualityStr || "auto").toLowerCase();
  if (q === "low" || q === "ultra-low") {
    return { maxGibs: 160, maxDecals: 28, maxFragments: 24, maxPuffs: 40, maxFractureVerts: 2800, fractureCount: 4, shardsPerHit: 22 };
  }
  if (q === "medium" || q === "balanced") {
    return { maxGibs: 260, maxDecals: 48, maxFragments: 40, maxPuffs: 64, maxFractureVerts: 4500, fractureCount: 5, shardsPerHit: 32 };
  }
  return { maxGibs: 420, maxDecals: 72, maxFragments: 64, maxPuffs: 96, maxFractureVerts: 6000, fractureCount: 6, shardsPerHit: 42 };
}

function isNonDestructible(obj, fxRoot, voxelRoot) {
  if (!obj || !obj.isMesh || !obj.visible) return true;
  let cur = obj;
  while (cur) {
    if (cur === fxRoot || (voxelRoot && cur === voxelRoot) || !cur.visible) return true;
    const ud = cur.userData;
    if (ud && (ud.noCollide || ud.isPortal || ud.isHud || ud.isEnergyFloor || ud.isVoxel || ud.isDestroyFx || ud.isDestroyTarget || ud.orbDef)) {
      return true;
    }
    const nm = (cur.name || "").toLowerCase();
    if (
      nm.startsWith("__eden") ||
      nm.startsWith("eden-xr") ||
      nm.startsWith("eden-fps-viewmodel") ||
      nm.startsWith("eden-portal") ||
      nm.startsWith("eden-energy-floor") ||
      nm.startsWith("eden-destroy-") ||
      nm.includes("skybox") ||
      nm.includes("skydome") ||
      nm.includes("kitsky") ||
      nm.includes("cloud") ||
      nm.includes("viewmodel") ||
      nm.includes("starfield") ||
      nm.includes("halo") ||
      nm.includes("atmosphere")
    ) {
      return true;
    }
    cur = cur.parent;
  }
  const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
  if (mat) {
    if (mat.blending === THREE.AdditiveBlending) return true;
    if (mat.depthWrite === false && !mat.transparent) return true;
    if (mat.side === THREE.BackSide && obj.geometry?.boundingSphere?.radius > 80) return true;
  }
  return false;
}

function isTerrainLike(mesh, bvhKind = 0) {
  if (bvhKind === 1 || bvhKind === 3) return true;
  const nm = (mesh?.name || "").toLowerCase();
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

function sampleColor(mesh, fallback = 0x8a939e) {
  const mat = Array.isArray(mesh?.material) ? mesh.material[0] : mesh?.material;
  if (mat?.color?.isColor && mat.color.r + mat.color.g + mat.color.b > 0.03) {
    return mat.color.clone();
  }
  if (mat?.emissive?.isColor && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.08) {
    return mat.emissive.clone();
  }
  const geo = mesh?.geometry;
  const col = geo?.attributes?.color;
  if (col && col.count > 0) {
    const r = col.getX(0), g = col.getY(0), b = col.getZ(0);
    if (Number.isFinite(r + g + b) && r + g + b > 0.03) {
      return new THREE.Color(Math.min(1, Math.max(0, r)), Math.min(1, Math.max(0, g)), Math.min(1, Math.max(0, b)));
    }
  }
  return new THREE.Color(fallback);
}

// ---------- Procedural Canvas Decal Textures ----------
function createDecalTexture(kind) {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  if (kind === "blood" || kind === "pool") {
    const drops = kind === "pool" ? 18 : 26;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, kind === "pool" ? 50 : 34);
    grad.addColorStop(0, "rgba(120, 6, 12, 0.96)");
    grad.addColorStop(0.55, "rgba(148, 12, 20, 0.85)");
    grad.addColorStop(1, "rgba(90, 4, 8, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, kind === "pool" ? 50 : 34, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < drops; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = (kind === "pool" ? 12 : 16) + Math.random() * (kind === "pool" ? 36 : 42);
      const r = (kind === "pool" ? 6 : 2.5) + Math.random() * (kind === "pool" ? 12 : 8);
      ctx.fillStyle = `rgba(${105 + ((Math.random() * 65) | 0)}, ${4 + ((Math.random() * 14) | 0)}, ${10 + ((Math.random() * 16) | 0)}, ${0.65 + Math.random() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, r, r * (0.65 + Math.random() * 0.5), a, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === "scorch") {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 58);
    grad.addColorStop(0, "rgba(10, 8, 8, 0.95)");
    grad.addColorStop(0.45, "rgba(26, 18, 14, 0.78)");
    grad.addColorStop(0.78, "rgba(44, 24, 12, 0.32)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(8, 6, 6, 0.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * (24 + Math.random() * 34), cy + Math.sin(a) * (24 + Math.random() * 34));
      ctx.stroke();
    }
  } else {
    // bullet hole
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 42);
    grad.addColorStop(0, "rgba(8, 8, 10, 1)");
    grad.addColorStop(0.28, "rgba(28, 26, 28, 0.9)");
    grad.addColorStop(0.55, "rgba(62, 58, 56, 0.4)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(220, 220, 220, 0.25)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
      ctx.lineTo(cx + Math.cos(a) * (20 + Math.random() * 22), cy + Math.sin(a) * (20 + Math.random() * 22));
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------- Lightweight Procedural Web Audio Synth ----------
class PortalsDestroySynth {
  constructor() {
    this.ctx = null;
    this.noiseBuf = null;
    this.lastPlayed = new Map();
    this.enabled = true;
  }

  _ensure() {
    if (!this.enabled || typeof window === "undefined") return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      try { this.ctx.resume().catch(() => {}); } catch {}
    }
    if (!this.noiseBuf && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return this.ctx;
  }

  _throttle(id, minMs) {
    const now = performance.now();
    const prev = this.lastPlayed.get(id) || 0;
    if (now - prev < minMs) return false;
    this.lastPlayed.set(id, now);
    return true;
  }

  play(id, gain = 0.24) {
    const minMs = id === "minigun" || id === "flame" || id === "plasma" ? 48 : id === "gib" ? 65 : id === "chainsaw" ? 75 : 30;
    if (!this._throttle(id, minMs)) return;
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    try {
      switch (id) {
        case "chainsaw": {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          const filt = ctx.createBiquadFilter();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(92, t);
          osc.frequency.exponentialRampToValueAtTime(155, t + 0.08);
          osc.frequency.exponentialRampToValueAtTime(74, t + 0.14);
          filt.type = "bandpass";
          filt.frequency.value = 460;
          filt.Q.value = 2.4;
          g.gain.setValueAtTime(gain * 0.65, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
          osc.connect(filt).connect(g).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.16);
          break;
        }
        case "gravity":
        case "nuke": {
          const isNuke = id === "nuke";
          const dur = isNuke ? 1.3 : 0.48;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(isNuke ? 130 : 190, t);
          osc.frequency.exponentialRampToValueAtTime(24, t + dur);
          g.gain.setValueAtTime(gain * (isNuke ? 1.4 : 1.0), t);
          g.gain.exponentialRampToValueAtTime(0.001, t + dur);
          osc.connect(g).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + dur + 0.02);
          if (this.noiseBuf) {
            const n = ctx.createBufferSource();
            n.buffer = this.noiseBuf;
            const nf = ctx.createBiquadFilter();
            nf.type = "lowpass";
            nf.frequency.setValueAtTime(isNuke ? 900 : 1100, t);
            nf.frequency.exponentialRampToValueAtTime(120, t + dur);
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(gain * (isNuke ? 1.0 : 0.6), t);
            ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
            n.connect(nf).connect(ng).connect(ctx.destination);
            n.start(t);
            n.stop(t + dur);
          }
          break;
        }
        case "shotgun": {
          if (this.noiseBuf) {
            const n = ctx.createBufferSource();
            n.buffer = this.noiseBuf;
            const f = ctx.createBiquadFilter();
            f.type = "lowpass";
            f.frequency.setValueAtTime(2400, t);
            f.frequency.exponentialRampToValueAtTime(280, t + 0.24);
            const g = ctx.createGain();
            g.gain.setValueAtTime(gain * 1.1, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
            n.connect(f).connect(g).connect(ctx.destination);
            n.start(t);
            n.stop(t + 0.28);
          }
          const osc = ctx.createOscillator();
          const og = ctx.createGain();
          osc.frequency.setValueAtTime(160, t);
          osc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
          og.gain.setValueAtTime(gain * 0.9, t);
          og.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
          osc.connect(og).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.16);
          break;
        }
        case "minigun": {
          if (this.noiseBuf) {
            const n = ctx.createBufferSource();
            n.buffer = this.noiseBuf;
            const f = ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = 1400 + Math.random() * 400;
            f.Q.value = 1.6;
            const g = ctx.createGain();
            g.gain.setValueAtTime(gain * 0.45, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
            n.connect(f).connect(g).connect(ctx.destination);
            n.start(t);
            n.stop(t + 0.06);
          }
          break;
        }
        case "railgun":
        case "orbital": {
          const isOrb = id === "orbital";
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = isOrb ? "sawtooth" : "triangle";
          osc.frequency.setValueAtTime(isOrb ? 620 : 1200, t);
          osc.frequency.exponentialRampToValueAtTime(isOrb ? 55 : 90, t + (isOrb ? 0.72 : 0.34));
          g.gain.setValueAtTime(gain * (isOrb ? 0.95 : 0.75), t);
          g.gain.exponentialRampToValueAtTime(0.001, t + (isOrb ? 0.75 : 0.36));
          osc.connect(g).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + (isOrb ? 0.78 : 0.38));
          break;
        }
        case "explosion": {
          if (this.noiseBuf) {
            const n = ctx.createBufferSource();
            n.buffer = this.noiseBuf;
            const f = ctx.createBiquadFilter();
            f.type = "lowpass";
            f.frequency.setValueAtTime(1150, t);
            f.frequency.exponentialRampToValueAtTime(140, t + 0.58);
            const g = ctx.createGain();
            g.gain.setValueAtTime(gain * 1.15, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
            n.connect(f).connect(g).connect(ctx.destination);
            n.start(t);
            n.stop(t + 0.64);
          }
          break;
        }
        case "flame": {
          if (this.noiseBuf) {
            const n = ctx.createBufferSource();
            n.buffer = this.noiseBuf;
            const f = ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = 520 + Math.random() * 240;
            f.Q.value = 0.85;
            const g = ctx.createGain();
            g.gain.setValueAtTime(gain * 0.42, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
            n.connect(f).connect(g).connect(ctx.destination);
            n.start(t);
            n.stop(t + 0.15);
          }
          break;
        }
        case "plasma":
        case "singularity": {
          const isSing = id === "singularity";
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = isSing ? "sine" : "square";
          osc.frequency.setValueAtTime(isSing ? 280 : 580, t);
          osc.frequency.exponentialRampToValueAtTime(isSing ? 42 : 180, t + (isSing ? 0.6 : 0.1));
          g.gain.setValueAtTime(gain * (isSing ? 0.85 : 0.25), t);
          g.gain.exponentialRampToValueAtTime(0.001, t + (isSing ? 0.62 : 0.11));
          osc.connect(g).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + (isSing ? 0.65 : 0.12));
          break;
        }
        case "gib": {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(240 + Math.random() * 90, t);
          osc.frequency.exponentialRampToValueAtTime(65, t + 0.09);
          g.gain.setValueAtTime(gain * 0.52, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
          osc.connect(g).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.11);
          break;
        }
        case "shatter":
        default: {
          if (this.noiseBuf) {
            const n = ctx.createBufferSource();
            n.buffer = this.noiseBuf;
            const f = ctx.createBiquadFilter();
            f.type = "highpass";
            f.frequency.value = 1800;
            const g = ctx.createGain();
            g.gain.setValueAtTime(gain * 0.55, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            n.connect(f).connect(g).connect(ctx.destination);
            n.start(t);
            n.stop(t + 0.18);
          }
          break;
        }
      }
    } catch {}
  }

  dispose() {
    try { this.ctx?.close?.(); } catch {}
    this.ctx = null;
    this.noiseBuf = null;
  }
}

// ---------- Low-Poly Articulated Target Builder (Creatures & Tribe Warriors) ----------
function buildTargetRig(kind, shared) {
  const root = new THREE.Group();
  root.userData.isDestroyTarget = true;
  root.userData.noCollide = true;

  const isWarrior = kind === "warrior";
  const bodyColor = isWarrior
    ? new THREE.Color().setHSL(0.04 + Math.random() * 0.08, 0.58, 0.38)
    : new THREE.Color().setHSL(0.32 + Math.random() * 0.48, 0.62, 0.42);
  const accentColor = isWarrior
    ? new THREE.Color(0xf0b84b)
    : new THREE.Color().setHSL(Math.random(), 0.85, 0.62);

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72, metalness: 0.08 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.45, metalness: 0.2, emissive: isWarrior ? 0x000000 : accentColor, emissiveIntensity: isWarrior ? 0 : 0.35 });

  // Torso
  const torso = new THREE.Mesh(isWarrior ? shared.warriorTorso : shared.creatureTorso, bodyMat);
  torso.position.y = isWarrior ? 1.05 : 0.62;
  torso.castShadow = true;
  root.add(torso);

  // Head + tribal mask / creature crest
  const headGroup = new THREE.Group();
  headGroup.position.set(0, isWarrior ? 1.62 : 0.88, isWarrior ? 0 : 0.42);
  const head = new THREE.Mesh(shared.headGeo, bodyMat);
  headGroup.add(head);

  const eyeL = new THREE.Mesh(shared.eyeGeo, shared.eyeMat);
  const eyeR = new THREE.Mesh(shared.eyeGeo, shared.eyeMat);
  eyeL.position.set(-0.1, 0.05, 0.22);
  eyeR.position.set(0.1, 0.05, 0.22);
  headGroup.add(eyeL, eyeR);

  if (isWarrior) {
    const mask = new THREE.Mesh(shared.maskGeo, accentMat);
    mask.position.set(0, 0.24, 0.02);
    headGroup.add(mask);
  } else {
    const hornL = new THREE.Mesh(shared.hornGeo, accentMat);
    const hornR = new THREE.Mesh(shared.hornGeo, accentMat);
    hornL.position.set(-0.16, 0.22, -0.04);
    hornR.position.set(0.16, 0.22, -0.04);
    hornL.rotation.z = 0.35;
    hornR.rotation.z = -0.35;
    headGroup.add(hornL, hornR);
  }
  root.add(headGroup);

  // Limbs
  const legL = new THREE.Mesh(shared.limbGeo, bodyMat);
  const legR = new THREE.Mesh(shared.limbGeo, bodyMat);
  const armL = new THREE.Mesh(shared.limbGeo, bodyMat);
  const armR = new THREE.Mesh(shared.limbGeo, bodyMat);

  if (isWarrior) {
    legL.position.set(-0.18, 0.42, 0);
    legR.position.set(0.18, 0.42, 0);
    armL.position.set(-0.42, 1.05, 0);
    armR.position.set(0.42, 1.05, 0);
    const spear = new THREE.Mesh(shared.spearGeo, accentMat);
    spear.position.set(0, 0.28, 0.16);
    spear.rotation.x = Math.PI * 0.22;
    armR.add(spear);
  } else {
    legL.position.set(-0.24, 0.3, 0.28);
    legR.position.set(0.24, 0.3, 0.28);
    armL.position.set(-0.24, 0.3, -0.28);
    armR.position.set(0.24, 0.3, -0.28);
  }
  root.add(legL, legR, armL, armR);

  // Tail for creatures
  let tail = null;
  if (!isWarrior) {
    tail = new THREE.Mesh(shared.tailGeo, accentMat);
    tail.position.set(0, 0.62, -0.58);
    tail.rotation.x = -Math.PI * 0.35;
    root.add(tail);
  }

  return {
    root,
    kind,
    bodyMat,
    accentMat,
    baseBodyColor: bodyColor.clone(),
    headGroup,
    legL,
    legR,
    armL,
    armR,
    tail,
    hp: isWarrior ? 110 : 80,
    maxHp: isWarrior ? 110 : 80,
    alive: true,
    deathTimer: 0,
    flashTimer: 0,
    burnTimer: 0,
    burnTick: 0,
    vel: new THREE.Vector3(),
    pos: new THREE.Vector3(),
    heading: Math.random() * Math.PI * 2,
    patrolOrigin: new THREE.Vector3(),
    patrolTimer: 1 + Math.random() * 3,
    alertTimer: 0,
    behavior: "patrol", // 'patrol' | 'flee' | 'charge'
    threatPos: new THREE.Vector3(),
    walkPhase: Math.random() * Math.PI * 2,
    hovering: false,
    hoverHeight: 1.5 + Math.random() * 3.5,
  };
}

// ---------- Main Exported Factory ----------
export function createPortalsDestructionSystem({
  scene: initialScene = null,
  camera: initialCamera = null,
  getScene = null,
  getCamera = null,
  getRig = null,
  getBvh = null,
  getVoxel = null,
  getPhysicsFx = null,
  getPost = null,
  getAcoustics = null,
  getQuality = null,
  onStats = null,
} = {}) {
  const synth = new PortalsDestroySynth();

  let arsenalMode = false;
  let activeWeaponIdx = 1; // default shotgun
  let goreMode = "brutal"; // 'brutal' | 'stylized' | 'off'
  let disposed = false;

  const stats = {
    kills: 0,
    destroyed: 0,
  };

  const cooldowns = new Map(); // `${id}:p` / `${id}:a` -> seconds remaining
  let lastHoldShotTime = 0;

  // Root container re-parented on world switch so scene disposal never corrupts shared pools
  const fxRoot = new THREE.Group();
  fxRoot.name = "eden-destroy-fx-root";
  fxRoot.userData.isDestroyFx = true;
  fxRoot.userData.noCollide = true;

  const targetsGroup = new THREE.Group();
  targetsGroup.name = "eden-destroy-targets";
  targetsGroup.userData.isDestroyFx = true;
  targetsGroup.userData.noCollide = true;
  fxRoot.add(targetsGroup);

  const decalsGroup = new THREE.Group();
  decalsGroup.name = "eden-destroy-decals";
  decalsGroup.userData.isDestroyFx = true;
  decalsGroup.userData.noCollide = true;
  fxRoot.add(decalsGroup);

  const fragGroup = new THREE.Group();
  fragGroup.name = "eden-destroy-fragments";
  fragGroup.userData.isDestroyFx = true;
  fragGroup.userData.noCollide = true;
  fxRoot.add(fragGroup);

  const vfxGroup = new THREE.Group();
  vfxGroup.name = "eden-destroy-vfx";
  vfxGroup.userData.isDestroyFx = true;
  vfxGroup.userData.noCollide = true;
  fxRoot.add(vfxGroup);

  // Shared geometries/materials
  const shared = {
    warriorTorso: new THREE.BoxGeometry(0.62, 0.82, 0.36),
    creatureTorso: new THREE.BoxGeometry(0.56, 0.48, 0.88),
    headGeo: new THREE.BoxGeometry(0.42, 0.42, 0.42),
    eyeGeo: new THREE.BoxGeometry(0.08, 0.08, 0.08),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0xffeb7a }),
    maskGeo: new THREE.ConeGeometry(0.28, 0.45, 5),
    hornGeo: new THREE.ConeGeometry(0.07, 0.32, 5),
    limbGeo: new THREE.BoxGeometry(0.18, 0.68, 0.18),
    spearGeo: new THREE.CylinderGeometry(0.03, 0.04, 1.4, 5),
    tailGeo: new THREE.ConeGeometry(0.14, 0.52, 5),
    gibGeo: new THREE.DodecahedronGeometry(0.14, 0),
    shardGeo: new THREE.OctahedronGeometry(0.22, 0),
    sphereGeo: new THREE.SphereGeometry(1, 14, 10),
    ringGeo: new THREE.TorusGeometry(1, 0.12, 8, 28),
    cylGeo: new THREE.CylinderGeometry(1, 1, 1, 12, 1, true),
    quadGeo: new THREE.PlaneGeometry(1, 1),
    gibMat: new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.12 }),
    innerFractureMat: new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.92, metalness: 0.05 }),
    decalTextures: {
      blood: createDecalTexture("blood"),
      pool: createDecalTexture("pool"),
      scorch: createDecalTexture("scorch"),
      bullet: createDecalTexture("bullet"),
    },
  };

  // Instanced pooled gibs/debris chunks
  const MAX_GIBS = 420;
  const gibMesh = new THREE.InstancedMesh(shared.gibGeo, shared.gibMat, MAX_GIBS);
  gibMesh.name = "eden-destroy-gibs";
  gibMesh.userData.isDestroyFx = true;
  gibMesh.userData.noCollide = true;
  gibMesh.frustumCulled = false;
  gibMesh.setColorAt(0, new THREE.Color(0xffffff));
  if (gibMesh.instanceColor) gibMesh.instanceColor.needsUpdate = true;
  gibMesh.count = 0;
  fxRoot.add(gibMesh);

  // Active pools
  const targets = [];
  const gibs = [];
  const decals = [];
  const fragments = [];
  const effects = []; // fireballs, shockwaves, puffs, tracers, beams, singularities, fire pools
  const hiddenMeshes = [];
  const hiddenSet = new Set();

  let currentScene = null;

  // Scratch math
  const _raycaster = new THREE.Raycaster();
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _v4 = new THREE.Vector3();
  const _q1 = new THREE.Quaternion();
  const _e1 = new THREE.Euler();
  const _m1 = new THREE.Matrix4();
  const _s1 = new THREE.Vector3();
  const _c1 = new THREE.Color();
  const _up = new THREE.Vector3(0, 1, 0);

  function resolveScene() {
    return (typeof getScene === "function" ? getScene() : null) || initialScene || currentScene;
  }

  function resolveCamera() {
    return (typeof getCamera === "function" ? getCamera() : null) || initialCamera || null;
  }

  function ensureAttached(sceneArg = null) {
    const sc = sceneArg || resolveScene();
    if (!sc) return null;
    if (currentScene !== sc || fxRoot.parent !== sc) {
      if (fxRoot.parent) fxRoot.parent.remove(fxRoot);
      sc.add(fxRoot);
      currentScene = sc;
    }
    return sc;
  }

  function caps() {
    return getQualityCaps(typeof getQuality === "function" ? getQuality() : "auto");
  }

  function emitStats() {
    if (typeof onStats === "function") {
      try { onStats(getStats()); } catch {}
    }
  }

  function getAim(originArg, dirArg) {
    const cam = resolveCamera();
    const origin = originArg?.isVector3
      ? originArg.clone()
      : Array.isArray(originArg)
        ? new THREE.Vector3(originArg[0], originArg[1], originArg[2])
        : cam
          ? cam.position.clone()
          : new THREE.Vector3(0, 1.65, 0);
    const direction = dirArg?.isVector3
      ? dirArg.clone().normalize()
      : Array.isArray(dirArg)
        ? new THREE.Vector3(dirArg[0], dirArg[1], dirArg[2]).normalize()
        : cam
          ? cam.getWorldDirection(new THREE.Vector3()).normalize()
          : new THREE.Vector3(0, 0, -1);
    return { origin, direction };
  }

  function muzzlePos(origin, dir) {
    const cam = resolveCamera();
    const p = origin.clone().addScaledVector(dir, 0.72);
    if (cam) {
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      const down = new THREE.Vector3(0, -1, 0).applyQuaternion(cam.quaternion);
      p.addScaledVector(right, 0.22).addScaledVector(down, 0.16);
    }
    return p;
  }

  function applyFeedback(trauma = 0.2, recoil = 0.04, sonar = false) {
    try { getRig?.()?.addTrauma?.(trauma); } catch {}
    try { getRig?.()?.triggerRecoil?.(recoil); } catch {}
    try { getPost?.()?.setTrauma?.(trauma); } catch {}
    if (sonar) {
      try { getPost?.()?.triggerSonarPulse?.(); } catch {}
    }
  }

  function recordHiddenMesh(mesh, bvh = null, meshId = -1) {
    if (!mesh || hiddenSet.has(mesh)) return;
    hiddenSet.add(mesh);
    hiddenMeshes.push({ mesh, bvh: bvh || null, meshId: Number.isInteger(meshId) ? meshId : -1, wasVisible: mesh.visible });
    if (bvh && Number.isInteger(meshId) && meshId >= 0) {
      try { bvh.hideMesh(meshId); } catch {}
    }
    mesh.visible = false;
  }

  function getStats() {
    let targetsAlive = 0;
    for (const t of targets) if (t.alive) targetsAlive++;
    const voxelHidden = getVoxel?.()?._hiddenMeshes?.length || getVoxel?.()?._shatteredMeshes?.length || 0;
    return {
      kills: stats.kills,
      destroyed: stats.destroyed,
      targetsAlive,
      fracturedCount: hiddenMeshes.length + voxelHidden,
    };
  }

  // ---------- Pooled Gibs ----------
  function spawnGibs(pos, normal, count = 12, colorHex = 0x9b0d18, speed = 10, scaleMul = 1.0) {
    const cap = caps().maxGibs;
    const n = normal && normal.lengthSq() > 0.01 ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const base = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      if (gibs.length >= cap) gibs.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      const shade = 0.72 + Math.random() * 0.48;
      gibs.push({
        pos: pos.clone().addScaledVector(n, 0.14).add(new THREE.Vector3((Math.random() - 0.5) * 0.35, Math.random() * 0.3, (Math.random() - 0.5) * 0.35)),
        vel: new THREE.Vector3(
          n.x * spd * 0.65 + Math.cos(ang) * spd * 0.62,
          Math.abs(n.y) * spd * 0.5 + 2.4 + Math.random() * spd * 0.45,
          n.z * spd * 0.65 + Math.sin(ang) * spd * 0.62,
        ),
        rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        scale: (0.55 + Math.random() * 0.85) * scaleMul,
        color: base.clone().multiplyScalar(shade),
        age: 0,
        maxAge: 4.5 + Math.random() * 4.0,
      });
    }
  }

  // ---------- 3D Decals via DecalGeometry (with safe quad fallback) ----------
  function spawnDecal(kind, worldPos, worldNormal, scale = 0.65, targetMesh = null, colorHex = null) {
    if (kind === "blood" || kind === "pool") {
      if (goreMode === "off") return null;
      if (goreMode === "stylized") {
        kind = "scorch";
        colorHex = colorHex ?? 0x26f2ff;
      }
    }
    const maxD = caps().maxDecals;
    while (decals.length >= maxD) {
      const old = decals.shift();
      decalsGroup.remove(old.mesh);
      old.mesh.geometry?.dispose?.();
      old.mesh.material?.dispose?.();
    }

    const n = worldNormal && worldNormal.lengthSq() > 0.01 ? worldNormal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const tex = shared.decalTextures[kind] || null;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: colorHex != null ? colorHex : kind === "blood" || kind === "pool" ? 0xffffff : kind === "scorch" ? 0x221a16 : 0xffffff,
      transparent: true,
      opacity: kind === "pool" ? 0.92 : 0.86,
      roughness: kind === "blood" || kind === "pool" ? 0.28 : 0.85,
      metalness: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      side: THREE.DoubleSide,
    });

    let geo = null;
    let usedDecalGeo = false;
    if (
      targetMesh &&
      targetMesh.isMesh &&
      !targetMesh.isInstancedMesh &&
      targetMesh.geometry?.attributes?.position?.count > 0 &&
      targetMesh.geometry.attributes.position.count <= 4500
    ) {
      try {
        targetMesh.updateMatrixWorld(true);
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        const rot = new THREE.Euler().setFromQuaternion(quat);
        rot.z += Math.random() * Math.PI * 2;
        const sz = new THREE.Vector3(scale, scale, Math.max(0.4, scale * 0.85));
        const dg = new DecalGeometry(targetMesh, worldPos, rot, sz);
        if (dg.attributes?.position?.count > 0) {
          geo = dg;
          usedDecalGeo = true;
        } else {
          dg.dispose();
        }
      } catch {
        geo = null;
      }
    }

    if (!geo) {
      geo = new THREE.PlaneGeometry(scale, scale);
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.isDestroyFx = true;
    mesh.userData.noCollide = true;
    if (!usedDecalGeo) {
      mesh.position.copy(worldPos).addScaledVector(n, 0.032 + Math.random() * 0.015);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      mesh.rotateZ(Math.random() * Math.PI * 2);
    }
    mesh.renderOrder = 6;
    decalsGroup.add(mesh);
    decals.push({ mesh, age: 0, maxAge: kind === "pool" ? 24 : 18, baseOpacity: mat.opacity });
    return mesh;
  }

  // ---------- Blood / Stylized Burst ----------
  function spawnBloodBurst(pos, normal, { count = 14, power = 9, targetMesh = null, pool = false } = {}) {
    if (goreMode === "off") {
      spawnGibs(pos, normal, Math.min(6, count), 0x8a8278, power * 0.6, 0.65);
      return;
    }
    if (goreMode === "stylized") {
      spawnGibs(pos, normal, count, 0x2ff6ff, power, 0.8);
      spawnGibs(pos, normal, Math.ceil(count * 0.4), 0xff8a24, power * 0.85, 0.65);
      spawnDecal("scorch", pos, normal, pool ? 1.15 : 0.62, targetMesh, 0x1ee8ff);
      return;
    }
    // Brutal gore
    spawnGibs(pos, normal, count, 0x990b16, power, 0.95);
    spawnGibs(pos, normal, Math.max(3, Math.ceil(count * 0.3)), 0xe8d9c4, power * 0.85, 0.6); // bone chips
    spawnDecal(pool ? "pool" : "blood", pos, normal, pool ? 1.55 : 0.95, targetMesh);
    synth.play("gib", 0.22);
  }

  // ---------- VFX Primitives (Tracers, Beams, Explosions, Mushroom Cloud, Singularity, Fire Pool) ----------
  function addEffect(obj, opts) {
    if (effects.length >= caps().maxPuffs + 48) {
      const old = effects.shift();
      vfxGroup.remove(old.obj);
      if (old.disposeGeo) old.obj.geometry?.dispose?.();
      if (old.disposeMat) {
        if (Array.isArray(old.obj.material)) old.obj.material.forEach((m) => m?.dispose?.());
        else old.obj.material?.dispose?.();
      }
    }
    obj.userData.isDestroyFx = true;
    obj.userData.noCollide = true;
    vfxGroup.add(obj);
    effects.push({ obj, age: 0, ...opts });
  }

  function spawnTracer(from, to, color = 0xffdf7a, width = 0.045, life = 0.09) {
    const dir = _v1.copy(to).sub(from);
    const len = dir.length();
    if (len < 0.1) return;
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(shared.cylGeo, mat);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(_up, dir.normalize());
    mesh.scale.set(width, len, width);
    addEffect(mesh, { kind: "fade", maxAge: life, baseOpacity: 0.92, disposeMat: true });
  }

  function spawnBeam(from, to, color = 0x4ef6ff, radius = 0.14, life = 0.28) {
    const dir = _v1.copy(to).sub(from);
    const len = dir.length();
    if (len < 0.1) return;
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(shared.cylGeo, mat);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(_up, dir.normalize());
    mesh.scale.set(radius, len, radius);
    addEffect(mesh, { kind: "beam", maxAge: life, baseOpacity: 0.95, baseRadius: radius, length: len, disposeMat: true });

    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1.0, depthWrite: false, blending: THREE.AdditiveBlending });
    const core = new THREE.Mesh(shared.cylGeo, coreMat);
    core.position.copy(mesh.position);
    core.quaternion.copy(mesh.quaternion);
    core.scale.set(radius * 0.42, len, radius * 0.42);
    addEffect(core, { kind: "beam", maxAge: life * 0.72, baseOpacity: 1.0, baseRadius: radius * 0.42, length: len, disposeMat: true });
  }

  function spawnExplosion(pos, normal = _up, radius = 5.0, { color = 0xff6a1a, isNuke = false, smoke = true } = {}) {
    // Core fireball
    const fbMat = new THREE.MeshBasicMaterial({ color: isNuke ? 0xfff3a8 : color, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    const fb = new THREE.Mesh(shared.sphereGeo, fbMat);
    fb.position.copy(pos);
    fb.scale.setScalar(0.6);
    addEffect(fb, { kind: "expandFade", maxAge: isNuke ? 1.85 : 0.62, startScale: 0.6, endScale: radius * (isNuke ? 1.15 : 0.9), baseOpacity: 0.95, disposeMat: true });

    // Shockwave ring
    const swMat = new THREE.MeshBasicMaterial({ color: isNuke ? 0x9bff4d : 0xffcc77, transparent: true, opacity: 0.88, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const sw = new THREE.Mesh(shared.ringGeo, swMat);
    sw.position.copy(pos).add(new THREE.Vector3(0, 0.25, 0));
    sw.rotation.x = Math.PI * 0.5;
    sw.scale.setScalar(0.5);
    addEffect(sw, { kind: "expandFade", maxAge: isNuke ? 1.9 : 0.58, startScale: 0.5, endScale: radius * (isNuke ? 2.8 : 1.7), baseOpacity: 0.88, disposeMat: true });

    if (isNuke) {
      // Towering mushroom cloud stem + cap
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b423a, emissive: 0xff5a12, emissiveIntensity: 0.45, transparent: true, opacity: 0.88, roughness: 0.95, depthWrite: false });
      const stem = new THREE.Mesh(shared.cylGeo, stemMat);
      stem.position.copy(pos).add(new THREE.Vector3(0, 6.5, 0));
      stem.scale.set(2.4, 13.0, 2.4);
      addEffect(stem, { kind: "riseFade", maxAge: 5.5, riseSpeed: 1.6, baseOpacity: 0.88, disposeMat: true });

      const capMat = new THREE.MeshStandardMaterial({ color: 0x3f3630, emissive: 0xff6e18, emissiveIntensity: 0.72, transparent: true, opacity: 0.92, roughness: 0.9, depthWrite: false });
      const cap = new THREE.Mesh(shared.sphereGeo, capMat);
      cap.position.copy(pos).add(new THREE.Vector3(0, 14.0, 0));
      cap.scale.set(7.5, 3.8, 7.5);
      addEffect(cap, { kind: "mushroomCap", maxAge: 5.8, riseSpeed: 2.1, baseOpacity: 0.92, disposeMat: true });
    }

    if (smoke) {
      const pCount = isNuke ? 10 : 5;
      for (let i = 0; i < pCount; i++) {
        const sMat = new THREE.MeshStandardMaterial({ color: isNuke ? 0x332b26 : 0x2a2624, transparent: true, opacity: 0.65, roughness: 1.0, depthWrite: false });
        const puff = new THREE.Mesh(shared.sphereGeo, sMat);
        puff.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * radius * 0.6, Math.random() * 1.4, (Math.random() - 0.5) * radius * 0.6));
        const sc = 0.7 + Math.random() * (isNuke ? 2.4 : 1.1);
        puff.scale.setScalar(sc);
        addEffect(puff, { kind: "riseExpandFade", maxAge: (isNuke ? 3.8 : 1.4) + Math.random() * 0.8, riseSpeed: (isNuke ? 3.2 : 1.9) + Math.random(), grow: sc * 1.4, baseOpacity: 0.65, disposeMat: true });
      }
    }

    spawnDecal("scorch", pos, normal, Math.min(7.5, radius * 1.15), null);
  }

  function spawnFlamePuff(pos, dir, speed = 14, color = 0xff6e12) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(shared.sphereGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.28);
    const vel = dir.clone().multiplyScalar(speed).add(new THREE.Vector3((Math.random() - 0.5) * 1.8, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.8));
    addEffect(mesh, { kind: "flamePuff", maxAge: 0.42 + Math.random() * 0.16, vel, baseOpacity: 0.85, disposeMat: true });
  }

  function spawnFirePool(pos, radius = 2.8, duration = 4.6) {
    const g = new THREE.Group();
    g.position.copy(pos);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
      const d = Math.random() * radius * 0.65;
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff4b08 : 0xff9e1a, transparent: true, opacity: 0.82, depthWrite: false, blending: THREE.AdditiveBlending });
      const f = new THREE.Mesh(shared.sphereGeo, mat);
      f.position.set(Math.cos(a) * d, 0.35 + Math.random() * 0.25, Math.sin(a) * d);
      f.scale.set(0.55 + Math.random() * 0.45, 0.75 + Math.random() * 0.65, 0.55 + Math.random() * 0.45);
      g.add(f);
    }
    spawnDecal("scorch", pos, _up, radius * 1.75, null);
    addEffect(g, { kind: "firePool", maxAge: duration, radius, tickAccum: 0, disposeMat: true });
  }

  function spawnSingularity(pos, radius = 14, duration = 3.0) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x050208 });
    const core = new THREE.Mesh(shared.sphereGeo, coreMat);
    core.scale.setScalar(0.95);
    g.add(core);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xa64dff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(shared.ringGeo, ringMat);
    ring.scale.setScalar(1.9);
    g.add(ring);
    const ring2Mat = new THREE.MeshBasicMaterial({ color: 0x3ef2ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    const ring2 = new THREE.Mesh(shared.ringGeo, ring2Mat);
    ring2.rotation.x = Math.PI * 0.5;
    ring2.scale.setScalar(2.4);
    g.add(ring2);
    synth.play("singularity", 0.32);
    addEffect(g, { kind: "singularity", maxAge: duration, radius, core, ring, ring2, disposeMat: true });
  }

  // ---------- Pinata Voronoi Fracture & Chainsaw SliceWorld ----------
  function fractureOrSliceMesh(mesh, bvh, meshId, { mode = "fracture", impactPoint, sliceNormal, impulse = 9 } = {}) {
    if (!mesh || mesh.isInstancedMesh || !mesh.geometry) return false;
    const isTerr = isTerrainLike(mesh, 0);
    if (isTerr && mode !== "nuke") return false;

    const geo = mesh.geometry;
    const posAttr = geo.attributes?.position;
    if (!posAttr || posAttr.count < 3) return false;

    const c = caps();
    const baseCol = sampleColor(mesh);
    const hitPt = impactPoint?.isVector3 ? impactPoint.clone() : mesh.getWorldPosition(new THREE.Vector3());

    // Try real @dgreenheck/three-pinata Voronoi fracture or sliceWorld on manageable manifold-ish meshes
    if (posAttr.count <= c.maxFractureVerts && fragments.length < c.maxFragments) {
      let pieces = null;
      let tempDm = null;
      try {
        mesh.updateMatrixWorld(true);
        const wPos = new THREE.Vector3();
        const wQuat = new THREE.Quaternion();
        const wScale = new THREE.Vector3();
        mesh.matrixWorld.decompose(wPos, wQuat, wScale);

        const outerMat = new THREE.MeshStandardMaterial({ color: baseCol, roughness: 0.65, metalness: 0.15 });
        const innerMat = shared.innerFractureMat;
        const clonedGeo = geo.clone();
        tempDm = new DestructibleMesh(clonedGeo, outerMat, innerMat);
        tempDm.position.copy(wPos);
        tempDm.quaternion.copy(wQuat);
        tempDm.scale.copy(wScale);
        tempDm.updateMatrixWorld(true);

        if (mode === "slice") {
          const n = sliceNormal?.isVector3 ? sliceNormal.clone().normalize() : new THREE.Vector3(0, 1, 0);
          pieces = tempDm.sliceWorld(n, hitPt, new SliceOptions());
        } else {
          const opts = new FractureOptions({
            fractureMethod: "voronoi",
            fragmentCount: c.fractureCount,
            voronoiOptions: { mode: "3D", impactPoint: hitPt, impactRadius: 2.5 },
          });
          pieces = tempDm.fracture(opts);
        }
        clonedGeo.dispose();
        outerMat.dispose();
      } catch {
        pieces = null;
        try { tempDm?.geometry?.dispose?.(); } catch {}
      }

      if (Array.isArray(pieces) && pieces.length >= 2) {
        const take = Math.min(pieces.length, c.maxFragments - fragments.length, 8);
        const pieceMat = new THREE.MeshStandardMaterial({ color: baseCol, roughness: 0.68, metalness: 0.16 });
        const matRef = { mat: pieceMat, count: take };
        for (let i = 0; i < take; i++) {
          const p = pieces[i];
          if (!p?.geometry) {
            matRef.count--;
            continue;
          }
          p.material = pieceMat;
          p.userData.isDestroyFx = true;
          p.userData.noCollide = true;
          fragGroup.add(p);
          const dir = p.position.clone().sub(hitPt);
          if (dir.lengthSq() < 0.001) dir.set(Math.random() - 0.5, 0.5, Math.random() - 0.5);
          dir.normalize();
          fragments.push({
            mesh: p,
            vel: dir.multiplyScalar(impulse * (0.65 + Math.random() * 0.7)).add(new THREE.Vector3(0, 2.2 + Math.random() * 3.0, 0)),
            rVel: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
            age: 0,
            maxAge: 6.5 + Math.random() * 3.0,
            matRef,
          });
        }
        if (matRef.count <= 0) pieceMat.dispose();
        // Dispose any extra un-kept piece geometries
        for (let i = take; i < pieces.length; i++) pieces[i]?.geometry?.dispose?.();
        recordHiddenMesh(mesh, bvh, meshId);
        stats.destroyed++;
        synth.play("shatter", 0.28);
        return true;
      }
    }

    // Fallback: voxel._doShatter (now unlimited worldRadius!) + jagged shard burst
    const vox = getVoxel?.();
    if (vox?._doShatter && !isTerr) {
      try {
        const res = vox._doShatter({
          skipUndo: true,
          quality: typeof getQuality === "function" ? getQuality() : "auto",
          hit: { hitType: "mesh", mesh, bvh, meshId, point: hitPt, normal: sliceNormal || new THREE.Vector3(0, 1, 0), kind: 0 },
        });
        if (res?.hidMesh) {
          // Track so our stats reflect it (voxel._restoreShatteredMeshes restores it too)
          stats.destroyed++;
          return true;
        }
      } catch {}
    }

    // Final guaranteed shard burst + hide non-terrain whole mesh
    spawnGibs(hitPt, sliceNormal || _up, c.shardsPerHit, baseCol.getHex(), impulse, 1.35);
    if (!isTerr) {
      recordHiddenMesh(mesh, bvh, meshId);
      stats.destroyed++;
    }
    synth.play("shatter", 0.25);
    return true;
  }

  // ---------- Unified Raycast (Targets + BVH + Scene Meshes) ----------
  function raycastWorld(origin, dir, maxDist = 140) {
    let best = null;

    // 1. Living targets (bounding sphere fast check)
    for (const t of targets) {
      if (!t.alive) continue;
      const center = _v2.copy(t.pos).add(new THREE.Vector3(0, t.kind === "warrior" ? 0.95 : 0.58, 0));
      const oc = _v3.copy(center).sub(origin);
      const proj = oc.dot(dir);
      if (proj < 0 || proj > maxDist) continue;
      const perpSq = oc.lengthSq() - proj * proj;
      const rad = t.kind === "warrior" ? 0.82 : 0.78;
      if (perpSq <= rad * rad) {
        const dist = Math.max(0.2, proj - Math.sqrt(Math.max(0, rad * rad - perpSq)));
        if (!best || dist < best.dist) {
          const point = origin.clone().addScaledVector(dir, dist);
          best = { hitType: "target", target: t, dist, point, normal: dir.clone().negate(), mesh: t.headGroup.children[0] || null };
        }
      }
    }

    // 2. TriangleBVH
    const bvh = getBvh?.();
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
          mesh: bHit.meshInfo?.mesh || null,
          bvh,
        };
      }
    }

    // 3. Fallback Three.js raycaster on non-BVH / dynamic compact meshes
    const sc = resolveScene();
    if ((!best || best.hitType !== "bvh") && sc) {
      const voxRoot = getVoxel?.()?.root || null;
      const candidates = [];
      sc.traverse((obj) => {
        if (isNonDestructible(obj, fxRoot, voxRoot)) return;
        const cnt = obj.geometry?.attributes?.position?.count || 0;
        if (cnt > 24000) return;
        candidates.push(obj);
      });
      if (candidates.length > 0) {
        _raycaster.set(origin, dir);
        _raycaster.near = 0.2;
        _raycaster.far = best ? best.dist : maxDist;
        const hits = _raycaster.intersectObjects(candidates, false);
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
            kind: isTerrainLike(h.object, 0) ? 1 : 0,
            mesh: h.object,
            bvh: null,
            meshId: -1,
          };
        }
      }
    }

    if (!best) {
      return {
        hitType: "air",
        dist: 42,
        point: origin.clone().addScaledVector(dir, 42),
        normal: dir.clone().negate(),
      };
    }
    return best;
  }

  // ---------- Damage, Panic/Charge AI & Radial Destruction ----------
  function alertNearbyTargets(center, radius = 26) {
    const r2 = radius * radius;
    for (const t of targets) {
      if (!t.alive) continue;
      if (t.pos.distanceToSquared(center) <= r2) {
        t.alertTimer = 5.5 + Math.random() * 3.5;
        t.threatPos.copy(center);
        t.behavior = t.kind === "warrior" && Math.random() < 0.45 ? "charge" : "flee";
      }
    }
  }

  function damageTarget(t, amount, hitPoint, hitNormal, { power = 9, burn = false, mesh = null } = {}) {
    if (!t || !t.alive) return false;
    t.hp -= amount;
    t.flashTimer = 0.14;
    if (burn) t.burnTimer = Math.max(t.burnTimer, 3.8);
    if (hitNormal) {
      t.vel.addScaledVector(hitNormal, -power * 0.45);
      t.vel.y += 2.2;
    }
    t.alertTimer = 7.0;
    t.threatPos.copy(hitPoint || t.pos);
    t.behavior = t.kind === "warrior" ? "charge" : "flee";

    if (t.hp <= 0) {
      t.alive = false;
      t.deathTimer = 0;
      stats.kills++;
      spawnBloodBurst(t.pos.clone().add(new THREE.Vector3(0, 0.9, 0)), hitNormal || _up, { count: 18, power: Math.max(10, power), targetMesh: mesh, pool: true });
      emitStats();
      return true;
    }
    spawnBloodBurst(hitPoint || t.pos.clone().add(new THREE.Vector3(0, 1.0, 0)), hitNormal || _up, { count: 6, power: power * 0.65 });
    return false;
  }

  function radialDestroy(center, radius, { damage = 120, power = 14, burn = false, isNuke = false, maxMeshes = 6 } = {}) {
    alertNearbyTargets(center, Math.max(24, radius * 2.5));
    const r2 = radius * radius;
    for (const t of targets) {
      if (!t.alive) continue;
      const d2 = t.pos.distanceToSquared(center);
      if (d2 <= r2) {
        const d = Math.sqrt(d2);
        const falloff = Math.max(0.25, 1 - d / radius);
        const push = t.pos.clone().sub(center).normalize();
        push.y = Math.max(0.3, push.y);
        t.vel.addScaledVector(push, power * falloff);
        damageTarget(t, damage * falloff, t.pos.clone().add(new THREE.Vector3(0, 0.9, 0)), push.negate(), { power: power * falloff, burn });
      }
    }

    // Destroy nearby non-terrain architecture meshes within blast radius
    const sc = resolveScene();
    const voxRoot = getVoxel?.()?.root || null;
    const bvh = getBvh?.();
    if (sc && maxMeshes > 0) {
      let broken = 0;
      const tmpPos = new THREE.Vector3();
      const toBreak = [];
      sc.traverse((obj) => {
        if (broken + toBreak.length >= maxMeshes) return;
        if (isNonDestructible(obj, fxRoot, voxRoot)) return;
        if (obj.isInstancedMesh || isTerrainLike(obj, 0)) return;
        try {
          if (!obj.geometry?.boundingSphere) obj.geometry?.computeBoundingSphere?.();
          const bs = obj.geometry?.boundingSphere;
          if (!bs) return;
          tmpPos.copy(bs.center).applyMatrix4(obj.matrixWorld);
          if (tmpPos.distanceTo(center) <= radius + Math.min(8, bs.radius * 0.5)) {
            toBreak.push({ mesh: obj, pos: tmpPos.clone() });
          }
        } catch {}
      });
      for (const item of toBreak) {
        if (bvh?.meshTable) {
          let foundId = -1;
          for (let i = 0; i < bvh.meshTable.length; i++) {
            if (bvh.meshTable[i]?.mesh === item.mesh) { foundId = i; break; }
          }
          fractureOrSliceMesh(item.mesh, bvh, foundId, { mode: isNuke ? "nuke" : "fracture", impactPoint: center, impulse: power * 0.85 });
        } else {
          fractureOrSliceMesh(item.mesh, null, -1, { mode: isNuke ? "nuke" : "fracture", impactPoint: center, impulse: power * 0.85 });
        }
        broken++;
      }
    }
    emitStats();
  }

  // ---------- Populate Living Targets ----------
  function populateTargets(count = 20) {
    const sc = ensureAttached();
    if (!sc) return 0;
    const cam = resolveCamera();
    const bvh = getBvh?.();
    const n = Math.max(4, Math.min(36, Number(count) || 20));
    const anchor = cam ? cam.position.clone() : new THREE.Vector3(0, 2, 0);
    const fwd = cam ? cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize() : new THREE.Vector3(0, 0, -1);
    if (fwd.lengthSq() < 0.01) fwd.set(0, 0, -1);

    let spawned = 0;
    for (let i = 0; i < n; i++) {
      const kind = i % 2 === 0 ? "warrior" : "creature";
      const t = buildTargetRig(kind, shared);
      const angle = (Math.random() - 0.5) * Math.PI * 1.4;
      const dist = 6 + Math.random() * 24;
      const offset = fwd.clone().applyAxisAngle(_up, angle).multiplyScalar(dist);
      const sx = anchor.x + offset.x;
      const sz = anchor.z + offset.z;

      let sy = anchor.y;
      let floorHit = null;
      if (bvh && bvh.triCount > 0) {
        floorHit = bvh.raycastDown(sx, anchor.y + 18, sz, 60, false, true, false);
      }
      if (floorHit && Number.isFinite(floorHit.hitY)) {
        sy = floorHit.hitY;
        t.hovering = false;
      } else {
        // Void/space world hovering patrol path!
        sy = anchor.y - 1.5 + (Math.random() - 0.4) * 5.0;
        t.hovering = true;
        t.hoverHeight = sy;
      }

      t.pos.set(sx, sy, sz);
      t.patrolOrigin.copy(t.pos);
      t.root.position.copy(t.pos);
      t.root.rotation.y = t.heading;
      targetsGroup.add(t.root);
      targets.push(t);
      spawned++;
    }
    emitStats();
    return spawned;
  }

  // ---------- Fire All 8 Arsenal Weapons ----------
  function fireWeapon(weaponId, { alt = false, origin: originArg, direction: dirArg } = {}) {
    if (disposed) return { fired: false, reason: "disposed" };
    ensureAttached();
    const w = resolveWeapon(weaponId ?? activeWeaponIdx);
    const cdKey = `${w.id}:${alt ? "a" : "p"}`;
    const cdRem = cooldowns.get(cdKey) || 0;
    if (cdRem > 0) return { fired: false, weapon: w.id, alt, cooldown: cdRem };

    const cd = alt ? w.altCd : w.primaryCd;
    cooldowns.set(cdKey, cd);

    const { origin, direction: dir } = getAim(originArg, dirArg);
    const muzzle = muzzlePos(origin, dir);
    const vox = getVoxel?.();

    switch (w.id) {
      case "chainsaw": {
        if (alt) {
          // Gravity Hammer AoE shockwave
          const slamPt = origin.clone().addScaledVector(dir, 3.8);
          spawnExplosion(slamPt, _up, 9.5, { color: 0x3ef2ff, smoke: true });
          radialDestroy(slamPt, 11.5, { damage: 150, power: 22, maxMeshes: 5 });
          synth.play("gravity", 0.34);
          applyFeedback(0.45, 0.08, true);
        } else {
          // Chainsaw slash + sliceWorld
          const hit = raycastWorld(origin, dir, 6.5);
          synth.play("chainsaw", 0.28);
          applyFeedback(0.14, 0.025);
          if (hit.hitType === "target") {
            damageTarget(hit.target, 68, hit.point, hit.normal, { power: 11 });
          } else if ((hit.hitType === "bvh" || hit.hitType === "mesh") && hit.mesh) {
            const sliceN = new THREE.Vector3(Math.random() - 0.5, 0.8, Math.random() - 0.5).normalize();
            fractureOrSliceMesh(hit.mesh, hit.bvh, hit.meshId, { mode: "slice", impactPoint: hit.point, sliceNormal: sliceN, impulse: 9 });
          } else {
            spawnGibs(hit.point, hit.normal, 8, 0xffaa33, 7, 0.5);
          }
        }
        break;
      }
      case "shotgun": {
        const pellets = alt ? 10 : 8;
        const spread = alt ? 0.14 : 0.09;
        synth.play("shotgun", alt ? 0.34 : 0.28);
        applyFeedback(alt ? 0.28 : 0.22, alt ? 0.065 : 0.052);
        const cam = resolveCamera();
        const right = cam ? new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion) : new THREE.Vector3(1, 0, 0);
        const up = cam ? new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion) : _up;
        for (let i = 0; i < pellets; i++) {
          const d = dir.clone()
            .addScaledVector(right, (Math.random() - 0.5) * spread * 2)
            .addScaledVector(up, (Math.random() - 0.5) * spread * 2)
            .normalize();
          const hit = raycastWorld(origin, d, 65);
          spawnTracer(muzzle, hit.point, alt ? 0xff5a0c : 0xffdf7a, alt ? 0.055 : 0.035, 0.08);
          if (hit.hitType === "target") {
            damageTarget(hit.target, alt ? 32 : 28, hit.point, hit.normal, { power: 9, burn: alt });
          } else if ((hit.hitType === "bvh" || hit.hitType === "mesh") && hit.mesh) {
            spawnDecal(alt ? "scorch" : "bullet", hit.point, hit.normal, alt ? 0.72 : 0.36, hit.mesh);
            if (alt) spawnFlamePuff(hit.point, hit.normal, 5, 0xff6e12);
            if (i === 0 && !isTerrainLike(hit.mesh, hit.kind)) {
              fractureOrSliceMesh(hit.mesh, hit.bvh, hit.meshId, { mode: "fracture", impactPoint: hit.point, impulse: 8 });
            }
          }
        }
        alertNearbyTargets(origin, 28);
        break;
      }
      case "minigun": {
        synth.play(alt ? "explosion" : "minigun", alt ? 0.16 : 0.2);
        applyFeedback(alt ? 0.12 : 0.06, alt ? 0.025 : 0.012);
        const d = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04)).normalize();
        const hit = raycastWorld(origin, d, 110);
        spawnTracer(muzzle, hit.point, alt ? 0xff6e1a : 0xffe066, alt ? 0.065 : 0.04, 0.075);
        if (alt) {
          spawnExplosion(hit.point, hit.normal, 2.8, { color: 0xff7722, smoke: false });
          radialDestroy(hit.point, 3.2, { damage: 45, power: 10, maxMeshes: 1 });
        } else if (hit.hitType === "target") {
          damageTarget(hit.target, 26, hit.point, hit.normal, { power: 7 });
        } else if ((hit.hitType === "bvh" || hit.hitType === "mesh") && hit.mesh) {
          spawnDecal("bullet", hit.point, hit.normal, 0.32, hit.mesh);
          spawnGibs(hit.point, hit.normal, 5, sampleColor(hit.mesh).getHex(), 6, 0.45);
        }
        break;
      }
      case "railgun": {
        synth.play("railgun", alt ? 0.36 : 0.28);
        applyFeedback(alt ? 0.42 : 0.28, alt ? 0.075 : 0.055, true);
        const range = 140;
        const endPt = origin.clone().addScaledVector(dir, range);
        spawnBeam(muzzle, endPt, alt ? 0xff46f5 : 0x3ef2ff, alt ? 0.32 : 0.14, alt ? 0.42 : 0.28);
        // Pierce EVERY target along ray
        for (const t of targets) {
          if (!t.alive) continue;
          const oc = _v2.copy(t.pos).add(new THREE.Vector3(0, 0.9, 0)).sub(origin);
          const proj = oc.dot(dir);
          if (proj > 0 && proj < range) {
            const perpSq = oc.lengthSq() - proj * proj;
            const r = alt ? 1.65 : 0.95;
            if (perpSq <= r * r) {
              damageTarget(t, alt ? 240 : 140, t.pos.clone().add(new THREE.Vector3(0, 0.9, 0)), dir.clone().negate(), { power: 18 });
            }
          }
        }
        const hit = raycastWorld(origin, dir, range);
        if ((hit.hitType === "bvh" || hit.hitType === "mesh") && hit.mesh) {
          fractureOrSliceMesh(hit.mesh, hit.bvh, hit.meshId, { mode: "fracture", impactPoint: hit.point, impulse: 16 });
        }
        if (alt) {
          spawnExplosion(hit.point, hit.normal, 6.5, { color: 0x3ef2ff, smoke: true });
          try { vox?._doCrater?.(2.2, { skipUndo: true, plasma: true, lavaRim: true }); } catch {}
          radialDestroy(hit.point, 7.5, { damage: 160, power: 18, maxMeshes: 4 });
        }
        break;
      }
      case "rocket": {
        synth.play("explosion", alt ? 0.38 : 0.3);
        applyFeedback(alt ? 0.48 : 0.35, 0.07);
        const hit = raycastWorld(origin, dir, 120);
        spawnTracer(muzzle, hit.point, 0xff9b40, 0.12, 0.18);
        if (alt) {
          // 6× Cluster Mortar
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const sub = hit.point.clone().add(new THREE.Vector3(Math.cos(a) * (2.5 + Math.random() * 2.5), 0.2, Math.sin(a) * (2.5 + Math.random() * 2.5)));
            spawnExplosion(sub, _up, 4.6, { color: 0xff621a, smoke: i % 2 === 0 });
            radialDestroy(sub, 5.2, { damage: 110, power: 15, maxMeshes: 2 });
          }
        } else {
          spawnExplosion(hit.point, hit.normal, 6.8, { color: 0xff6a1a, smoke: true });
          try { vox?._doCrater?.(2.4, { skipUndo: true, lavaRim: true }); } catch {}
          radialDestroy(hit.point, 8.0, { damage: 165, power: 19, maxMeshes: 4 });
        }
        break;
      }
      case "flamethrower": {
        synth.play("flame", 0.2);
        applyFeedback(0.05, 0.01);
        if (alt) {
          const hit = raycastWorld(origin, dir, 40);
          spawnFirePool(hit.point, 3.4, 5.2);
          radialDestroy(hit.point, 4.0, { damage: 55, power: 5, burn: true, maxMeshes: 0 });
        } else {
          for (let i = 0; i < 3; i++) spawnFlamePuff(muzzle, dir, 14 + Math.random() * 4, i === 0 ? 0xffc630 : 0xff5a0c);
          const coneEnd = origin.clone().addScaledVector(dir, 10.5);
          for (const t of targets) {
            if (!t.alive) continue;
            const toT = t.pos.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(origin);
            const dist = toT.length();
            if (dist < 11.5 && toT.normalize().dot(dir) > 0.72) {
              damageTarget(t, 18, t.pos.clone().add(new THREE.Vector3(0, 0.9, 0)), dir.clone().negate(), { power: 3, burn: true });
            }
          }
          const hit = raycastWorld(origin, dir, 11);
          if ((hit.hitType === "bvh" || hit.hitType === "mesh") && hit.mesh && Math.random() < 0.35) {
            spawnDecal("scorch", hit.point, hit.normal, 0.78, hit.mesh);
          }
          alertNearbyTargets(coneEnd, 14);
        }
        break;
      }
      case "plasma": {
        if (alt) {
          // Black-Hole Singularity vortex!
          const hit = raycastWorld(origin, dir, 45);
          const singPt = hit.hitType === "air" ? origin.clone().addScaledVector(dir, 14) : hit.point.clone().addScaledVector(hit.normal, 1.8);
          spawnSingularity(singPt, 16, 3.0);
          applyFeedback(0.32, 0.055, true);
        } else {
          synth.play("plasma", 0.22);
          applyFeedback(0.08, 0.015);
          const hit = raycastWorld(origin, dir, 90);
          spawnBeam(muzzle, hit.point, 0xa855ff, 0.12, 0.14);
          if (hit.hitType === "target") {
            damageTarget(hit.target, 42, hit.point, hit.normal, { power: 8 });
          } else if ((hit.hitType === "bvh" || hit.hitType === "mesh") && hit.mesh) {
            spawnDecal("scorch", hit.point, hit.normal, 0.65, hit.mesh, 0x9b5bff);
            if (!isTerrainLike(hit.mesh, hit.kind) && Math.random() < 0.35) {
              fractureOrSliceMesh(hit.mesh, hit.bvh, hit.meshId, { mode: "fracture", impactPoint: hit.point, impulse: 10 });
            }
          }
        }
        break;
      }
      case "nuke": {
        if (alt) {
          // Orbital Ion-Beam sky column
          const hit = raycastWorld(origin, dir, 140);
          const skyTop = hit.point.clone().add(new THREE.Vector3(0, 75, 0));
          spawnBeam(skyTop, hit.point, 0x4ef6ff, 2.2, 1.45);
          spawnExplosion(hit.point, _up, 13.5, { color: 0x3ef2ff, smoke: true, isNuke: false });
          synth.play("orbital", 0.42);
          applyFeedback(0.85, 0.1, true);
          try { vox?._doCrater?.(2.8, { skipUndo: true, plasma: true, lavaRim: true }); } catch {}
          radialDestroy(hit.point, 18.0, { damage: 450, power: 28, burn: true, isNuke: true, maxMeshes: 10 });
        } else {
          // Tactical Mini-Nuke mushroom cloud
          const hit = raycastWorld(origin, dir, 120);
          spawnExplosion(hit.point, _up, 15.0, { color: 0x8dff2a, isNuke: true, smoke: true });
          synth.play("nuke", 0.44);
          applyFeedback(0.95, 0.12, true);
          try { vox?._doCrater?.(2.8, { skipUndo: true, plasma: true, lavaRim: true }); } catch {}
          radialDestroy(hit.point, 22.0, { damage: 520, power: 32, burn: true, isNuke: true, maxMeshes: 14 });
        }
        break;
      }
      default:
        break;
    }

    emitStats();
    return { fired: true, weapon: w.id, index: w.index, alt, cooldown: cd };
  }

  // ---------- Restore Entire World ----------
  function restoreWorld() {
    let restored = 0;
    for (const rec of hiddenMeshes) {
      if (rec?.bvh && rec.meshId >= 0 && rec.bvh.meshTable?.[rec.meshId]) {
        rec.bvh.meshTable[rec.meshId].hidden = false;
      }
      if (rec?.mesh) {
        rec.mesh.visible = rec.wasVisible !== undefined ? !!rec.wasVisible : true;
        restored++;
      }
    }
    hiddenMeshes.length = 0;
    hiddenSet.clear();

    try {
      restored += Number(getVoxel?.()?.restoreShatteredMeshes?.() || 0);
    } catch {}

    // Clean fragments & decals
    while (fragments.length) {
      const f = fragments.pop();
      fragGroup.remove(f.mesh);
      f.mesh.geometry?.dispose?.();
      if (f.matRef && --f.matRef.count <= 0) f.matRef.mat?.dispose?.();
    }
    while (decals.length) {
      const d = decals.pop();
      decalsGroup.remove(d.mesh);
      d.mesh.geometry?.dispose?.();
      d.mesh.material?.dispose?.();
    }
    gibs.length = 0;
    gibMesh.count = 0;
    stats.destroyed = 0;
    emitStats();
    return { restored };
  }

  function clearAllEntities() {
    while (targets.length) {
      const t = targets.pop();
      targetsGroup.remove(t.root);
      t.bodyMat?.dispose?.();
      t.accentMat?.dispose?.();
    }
    while (fragments.length) {
      const f = fragments.pop();
      fragGroup.remove(f.mesh);
      f.mesh.geometry?.dispose?.();
      if (f.matRef && --f.matRef.count <= 0) f.matRef.mat?.dispose?.();
    }
    while (decals.length) {
      const d = decals.pop();
      decalsGroup.remove(d.mesh);
      d.mesh.geometry?.dispose?.();
      d.mesh.material?.dispose?.();
    }
    while (effects.length) {
      const e = effects.pop();
      vfxGroup.remove(e.obj);
      if (e.disposeGeo) e.obj.geometry?.dispose?.();
      if (e.disposeMat) {
        if (e.obj.isGroup) {
          e.obj.traverse((ch) => { if (ch.isMesh) ch.material?.dispose?.(); });
        } else {
          e.obj.material?.dispose?.();
        }
      }
    }
    gibs.length = 0;
    gibMesh.count = 0;
    hiddenMeshes.length = 0;
    hiddenSet.clear();
  }

  function onWorldChange(newScene = null) {
    clearAllEntities();
    if (newScene) ensureAttached(newScene);
    else currentScene = null;
    emitStats();
  }

  // ---------- Per-Frame Update ----------
  function update(dt) {
    if (disposed) return;
    const d = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
    if (d <= 0) return;
    ensureAttached();

    // Cooldowns
    for (const [k, rem] of cooldowns.entries()) {
      if (rem <= d) cooldowns.delete(k);
      else cooldowns.set(k, rem - d);
    }

    const bvh = getBvh?.();

    // Living target AI + physics
    for (let i = targets.length - 1; i >= 0; i--) {
      const t = targets[i];
      if (!t.alive) {
        t.deathTimer += d;
        t.root.rotation.x = Math.min(Math.PI * 0.5, t.deathTimer * 5.0);
        t.root.position.y -= d * 0.35;
        if (t.deathTimer > 3.2) {
          targetsGroup.remove(t.root);
          t.bodyMat?.dispose?.();
          t.accentMat?.dispose?.();
          targets.splice(i, 1);
        }
        continue;
      }

      if (t.flashTimer > 0) {
        t.flashTimer -= d;
        t.bodyMat.emissive.setHex(t.flashTimer > 0 ? 0xffffff : 0x000000);
        t.bodyMat.emissiveIntensity = t.flashTimer > 0 ? 0.85 : 0;
      }

      if (t.burnTimer > 0) {
        t.burnTimer -= d;
        t.burnTick += d;
        t.bodyMat.emissive.setHex(0xff4a08);
        t.bodyMat.emissiveIntensity = 0.55;
        if (t.burnTick >= 0.38) {
          t.burnTick = 0;
          spawnFlamePuff(t.pos.clone().add(new THREE.Vector3(0, 1.0, 0)), _up, 2.5, 0xff6e12);
          damageTarget(t, 12, t.pos.clone().add(new THREE.Vector3(0, 0.9, 0)), _up, { power: 2 });
          if (!t.alive) continue;
        }
      }

      // Steering: patrol / flee / charge
      let speed = t.kind === "warrior" ? 2.4 : 2.9;
      if (t.alertTimer > 0) {
        t.alertTimer -= d;
        const dir = _v1.copy(t.behavior === "charge" ? t.threatPos : t.pos).sub(t.behavior === "charge" ? t.pos : t.threatPos);
        dir.y = 0;
        if (dir.lengthSq() > 0.04) {
          dir.normalize();
          t.heading = Math.atan2(dir.x, dir.z);
        }
        speed *= t.behavior === "flee" ? 2.25 : 1.8;
      } else {
        t.behavior = "patrol";
        t.patrolTimer -= d;
        if (t.patrolTimer <= 0) {
          t.patrolTimer = 2.0 + Math.random() * 3.0;
          const back = _v1.copy(t.patrolOrigin).sub(t.pos);
          t.heading = back.lengthSq() > 144 ? Math.atan2(back.x, back.z) : t.heading + (Math.random() - 0.5) * 2.2;
        }
      }

      t.pos.x += Math.sin(t.heading) * speed * d + t.vel.x * d;
      t.pos.z += Math.cos(t.heading) * speed * d + t.vel.z * d;
      t.vel.multiplyScalar(Math.max(0, 1 - 4.5 * d));

      if (t.hovering) {
        t.pos.y = t.hoverHeight + Math.sin(performance.now() * 0.002 + t.walkPhase) * 0.55;
      } else if (bvh && bvh.triCount > 0) {
        const fh = bvh.raycastDown(t.pos.x, t.pos.y + 3.0, t.pos.z, 12, false, true, false);
        if (fh && Number.isFinite(fh.hitY)) {
          t.pos.y = THREE.MathUtils.lerp(t.pos.y, fh.hitY, Math.min(1, d * 10));
          if (t.vel.y < 0) t.vel.y = 0;
        } else {
          t.pos.y += t.vel.y * d;
          t.vel.y -= 18 * d;
        }
      } else {
        t.pos.y += t.vel.y * d;
        if (t.pos.y < t.patrolOrigin.y) {
          t.pos.y = t.patrolOrigin.y;
          t.vel.y = 0;
        } else {
          t.vel.y -= 18 * d;
        }
      }

      t.walkPhase += d * speed * 2.8;
      const swing = Math.sin(t.walkPhase) * 0.5;
      t.legL.rotation.x = swing;
      t.legR.rotation.x = -swing;
      t.armL.rotation.x = -swing * 0.85;
      t.armR.rotation.x = t.behavior === "charge" ? -1.1 + swing * 0.4 : swing * 0.85;
      if (t.tail) t.tail.rotation.z = Math.sin(t.walkPhase * 1.3) * 0.35;

      t.root.position.copy(t.pos);
      t.root.rotation.y = t.heading;
    }

    // Active VFX
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.age += d;
      const tNorm = Math.min(1, e.age / e.maxAge);
      let done = e.age >= e.maxAge;

      if (e.kind === "fade") {
        if (e.obj.material) e.obj.material.opacity = e.baseOpacity * (1 - tNorm);
      } else if (e.kind === "beam") {
        const s = Math.max(0.02, e.baseRadius * (1 - tNorm * 0.85));
        e.obj.scale.set(s, e.length, s);
        if (e.obj.material) e.obj.material.opacity = e.baseOpacity * (1 - tNorm);
      } else if (e.kind === "expandFade") {
        const s = THREE.MathUtils.lerp(e.startScale, e.endScale, Math.pow(tNorm, 0.55));
        e.obj.scale.setScalar(s);
        if (e.obj.material) e.obj.material.opacity = e.baseOpacity * (1 - tNorm);
      } else if (e.kind === "riseFade") {
        e.obj.position.y += e.riseSpeed * d;
        if (e.obj.material) e.obj.material.opacity = e.baseOpacity * (1 - tNorm * 0.9);
      } else if (e.kind === "mushroomCap") {
        e.obj.position.y += e.riseSpeed * d;
        e.obj.scale.x += d * 1.4;
        e.obj.scale.z += d * 1.4;
        if (e.obj.material) e.obj.material.opacity = e.baseOpacity * (1 - Math.max(0, tNorm - 0.35) / 0.65);
      } else if (e.kind === "riseExpandFade") {
        e.obj.position.y += e.riseSpeed * d;
        e.obj.scale.addScalar(e.grow * d * 0.35);
        if (e.obj.material) e.obj.material.opacity = e.baseOpacity * (1 - tNorm);
      } else if (e.kind === "flamePuff") {
        e.obj.position.addScaledVector(e.vel, d);
        e.obj.scale.addScalar(d * 1.45);
        if (e.obj.material) e.obj.material.opacity = e.baseOpacity * (1 - tNorm);
      } else if (e.kind === "firePool") {
        e.tickAccum += d;
        const flick = 0.85 + Math.sin(e.age * 16) * 0.15;
        e.obj.children.forEach((ch, idx) => {
          ch.scale.y = (0.75 + Math.sin(e.age * 14 + idx) * 0.25) * (1 - Math.max(0, tNorm - 0.7) / 0.3);
          if (ch.material) ch.material.opacity = 0.78 * flick * (1 - Math.max(0, tNorm - 0.7) / 0.3);
        });
        if (e.tickAccum >= 0.35) {
          e.tickAccum = 0;
          radialDestroy(e.obj.position, e.radius, { damage: 22, power: 1.5, burn: true, maxMeshes: 0 });
        }
      } else if (e.kind === "singularity") {
        const cPos = e.obj.position;
        e.ring.rotation.z += d * 5.2;
        e.ring.rotation.x += d * 1.8;
        e.ring2.rotation.y -= d * 4.4;
        const pulse = 0.9 + Math.sin(e.age * 12) * 0.18;
        e.core.scale.setScalar(pulse * (1 + tNorm * 0.6));
        // Pull living targets & gibs inward!
        for (const t of targets) {
          if (!t.alive) continue;
          const pull = _v1.copy(cPos).sub(t.pos);
          const dist = pull.length();
          if (dist < e.radius && dist > 0.4) {
            pull.normalize();
            const f = (1 - dist / e.radius) * 32 * d;
            t.vel.addScaledVector(pull, f);
            t.pos.addScaledVector(pull, f * 0.22);
            if (dist < 2.2) damageTarget(t, 95 * d, t.pos, pull, { power: 4 });
          }
        }
        for (const g of gibs) {
          const pull = _v1.copy(cPos).sub(g.pos);
          const dist = pull.length();
          if (dist < e.radius && dist > 0.3) {
            pull.normalize();
            g.vel.addScaledVector(pull, (1 - dist / e.radius) * 38 * d);
          }
        }
        for (const f of fragments) {
          const pull = _v1.copy(cPos).sub(f.mesh.position);
          const dist = pull.length();
          if (dist < e.radius && dist > 0.4) {
            pull.normalize();
            f.vel.addScaledVector(pull, (1 - dist / e.radius) * 30 * d);
          }
        }
        const voxDebris = getVoxel?.()?.debrisList;
        if (Array.isArray(voxDebris)) {
          for (const sh of voxDebris) {
            if (!sh?.pos || !sh?.vel) continue;
            const pull = _v1.copy(cPos).sub(sh.pos);
            const dist = pull.length();
            if (dist < e.radius && dist > 0.3) {
              pull.normalize();
              sh.vel.addScaledVector(pull, (1 - dist / e.radius) * 36 * d);
            }
          }
        }
        if (done) {
          // Implode!
          spawnExplosion(cPos, _up, 11.0, { color: 0xa64dff, smoke: true });
          synth.play("explosion", 0.38);
          applyFeedback(0.6, 0.08, true);
          radialDestroy(cPos, 13.0, { damage: 280, power: 24, maxMeshes: 7 });
        }
      }

      if (done) {
        vfxGroup.remove(e.obj);
        if (e.disposeGeo) e.obj.geometry?.dispose?.();
        if (e.disposeMat) {
          if (e.obj.isGroup) e.obj.traverse((ch) => { if (ch.isMesh) ch.material?.dispose?.(); });
          else e.obj.material?.dispose?.();
        }
        effects.splice(i, 1);
      }
    }

    // Fractured Pinata fragments physics
    for (let i = fragments.length - 1; i >= 0; i--) {
      const f = fragments[i];
      f.age += d;
      if (f.age >= f.maxAge) {
        fragGroup.remove(f.mesh);
        f.mesh.geometry?.dispose?.();
        if (f.matRef && --f.matRef.count <= 0) f.matRef.mat?.dispose?.();
        fragments.splice(i, 1);
        continue;
      }
      f.vel.y -= 20 * d;
      f.mesh.position.addScaledVector(f.vel, d);
      f.mesh.rotation.x += f.rVel.x * d;
      f.mesh.rotation.y += f.rVel.y * d;
      f.mesh.rotation.z += f.rVel.z * d;
      if (bvh && bvh.triCount > 0) {
        const fh = bvh.raycastDown(f.mesh.position.x, f.mesh.position.y + 0.5, f.mesh.position.z, 1.0, false, true, false);
        if (fh && f.mesh.position.y <= fh.hitY + 0.25 && f.vel.y < 0) {
          f.mesh.position.y = fh.hitY + 0.25;
          f.vel.y *= -0.35;
          f.vel.x *= 0.65;
          f.vel.z *= 0.65;
          f.rVel.multiplyScalar(0.65);
        }
      }
      if (f.age > f.maxAge - 1.2) {
        const fade = Math.max(0.01, (f.maxAge - f.age) / 1.2);
        f.mesh.scale.setScalar(fade);
      }
    }

    // Decals fade & expiry
    for (let i = decals.length - 1; i >= 0; i--) {
      const dec = decals[i];
      dec.age += d;
      if (dec.age >= dec.maxAge) {
        decalsGroup.remove(dec.mesh);
        dec.mesh.geometry?.dispose?.();
        dec.mesh.material?.dispose?.();
        decals.splice(i, 1);
      } else if (dec.age > dec.maxAge - 3.0) {
        dec.mesh.material.opacity = dec.baseOpacity * ((dec.maxAge - dec.age) / 3.0);
      }
    }

    // Pooled instanced gibs physics
    if (gibs.length > 0) {
      for (let i = gibs.length - 1; i >= 0; i--) {
        const g = gibs[i];
        g.age += d;
        if (g.age >= g.maxAge) {
          gibs.splice(i, 1);
          continue;
        }
        g.vel.y -= 21 * d;
        const step = g.vel.length() * d;
        if (bvh && bvh.triCount > 0 && step > 0.01) {
          _v4.copy(g.vel).normalize();
          const hit = bvh.raycast(g.pos.x, g.pos.y, g.pos.z, _v4.x, _v4.y, _v4.z, step + 0.14);
          if (hit) {
            g.pos.set(hit.x + hit.nx * 0.09, hit.y + hit.ny * 0.09, hit.z + hit.nz * 0.09);
            const vn = g.vel.x * hit.nx + g.vel.y * hit.ny + g.vel.z * hit.nz;
            if (vn < 0) {
              g.vel.x -= 1.38 * vn * hit.nx;
              g.vel.y -= 1.38 * vn * hit.ny;
              g.vel.z -= 1.38 * vn * hit.nz;
            }
            g.vel.multiplyScalar(0.62);
            g.rVel.multiplyScalar(0.7);
          } else {
            g.pos.addScaledVector(g.vel, d);
          }
        } else {
          g.pos.addScaledVector(g.vel, d);
        }
        g.rot.addScaledVector(g.rVel, d);
      }

      const cnt = Math.min(MAX_GIBS, gibs.length);
      for (let i = 0; i < cnt; i++) {
        const g = gibs[i];
        const fade = g.age > g.maxAge - 1.0 ? Math.max(0.05, g.maxAge - g.age) : 1.0;
        _e1.set(g.rot.x, g.rot.y, g.rot.z);
        _q1.setFromEuler(_e1);
        _s1.setScalar(g.scale * fade);
        _m1.compose(g.pos, _q1, _s1);
        gibMesh.setMatrixAt(i, _m1);
        gibMesh.setColorAt(i, _c1.copy(g.color));
      }
      gibMesh.count = cnt;
      gibMesh.instanceMatrix.needsUpdate = true;
      if (gibMesh.instanceColor) gibMesh.instanceColor.needsUpdate = true;
    } else if (gibMesh.count !== 0) {
      gibMesh.count = 0;
    }
  }

  // Initial attach if scene provided
  if (initialScene) ensureAttached(initialScene);

  return {
    weapons: PORTALS_ARSENAL_WEAPONS,
    setArsenalMode(enabled) {
      arsenalMode = !!enabled;
      return arsenalMode;
    },
    isArsenalMode() {
      return arsenalMode;
    },
    setArsenalWeapon(indexOrId) {
      const w = resolveWeapon(indexOrId);
      activeWeaponIdx = w.index;
      return w;
    },
    getArsenalWeapon() {
      return { ...PORTALS_ARSENAL_WEAPONS[activeWeaponIdx], index: activeWeaponIdx };
    },
    setGoreMode(mode) {
      const m = String(mode || "brutal").toLowerCase();
      goreMode = m === "stylized" || m === "off" ? m : "brutal";
      return goreMode;
    },
    getGoreMode() {
      return goreMode;
    },
    fireWeapon,
    populateTargets,
    restoreWorld,
    onWorldChange,
    getStats,
    update,
    dispose() {
      disposed = true;
      restoreWorld();
      clearAllEntities();
      if (fxRoot.parent) fxRoot.parent.remove(fxRoot);
      gibMesh.geometry?.dispose?.();
      gibMesh.material?.dispose?.();
      Object.values(shared).forEach((v) => {
        if (v?.dispose) {
          try { v.dispose(); } catch {}
        }
      });
      Object.values(shared.decalTextures).forEach((tex) => {
        try { tex?.dispose?.(); } catch {}
      });
      synth.dispose();
    },
  };
}
