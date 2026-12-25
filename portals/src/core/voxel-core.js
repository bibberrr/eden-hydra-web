/* EDEN // HYDRA v6.3.0 — Shared Voxel Core (AI Portals · Three.js r170 ESM · WebGL2)
   Pure MIT/Apache-2.0 clean-room implementation.
   Rust->WASM voxel-core.wasm loader + Blob Web Worker Pool + Pure-JS Fallbacks +
   14 Materials + MagicaVoxel .VOX Codec + Binary .GLB Exporter + IndexedDB RLE Saves +
   32-Step Undo/Redo + PBR/AO/Clipping/Fog/Hydra ShaderMaterial + Procedural Audio */

import * as THREE from "three";

export const VOXEL_MATS = [
  { id: 0, key: "air", name: "Air", hex: "#000000", rgb: [0, 0, 0], rough: 1, metal: 0, emit: 0, trans: true, solid: false },
  { id: 1, key: "stone", name: "Basalt Stone", hex: "#64748b", rgb: [0.39, 0.45, 0.55], rough: 0.88, metal: 0.05, emit: 0, trans: false, solid: true },
  { id: 2, key: "soil", name: "Eden Soil", hex: "#3c8c5c", rgb: [0.24, 0.55, 0.36], rough: 0.92, metal: 0.0, emit: 0, trans: false, solid: true },
  { id: 3, key: "sand", name: "Falling Sand", hex: "#e5c17b", rgb: [0.90, 0.76, 0.48], rough: 0.85, metal: 0.02, emit: 0, trans: false, solid: true },
  { id: 4, key: "water", name: "Liquid Water", hex: "#22b8cf", rgb: [0.13, 0.72, 0.84], rough: 0.12, metal: 0.05, emit: 0.08, trans: true, solid: false },
  { id: 5, key: "lava", name: "Molten Lava", hex: "#ff5511", rgb: [1.0, 0.33, 0.06], rough: 0.35, metal: 0.0, emit: 1.65, trans: false, solid: true },
  { id: 6, key: "fire", name: "Fire / Ember", hex: "#ffaa22", rgb: [1.0, 0.67, 0.14], rough: 0.4, metal: 0.0, emit: 1.9, trans: true, solid: false },
  { id: 7, key: "smoke", name: "Steam / Smoke", hex: "#b8c7d4", rgb: [0.72, 0.78, 0.83], rough: 1.0, metal: 0.0, emit: 0.05, trans: true, solid: false },
  { id: 8, key: "obsidian", name: "Obsidian Glass", hex: "#281b38", rgb: [0.16, 0.11, 0.23], rough: 0.22, metal: 0.38, emit: 0.06, trans: false, solid: true },
  { id: 9, key: "biolum", name: "Biolum Crystal", hex: "#24f2da", rgb: [0.14, 0.95, 0.85], rough: 0.18, metal: 0.1, emit: 1.45, trans: false, solid: true },
  { id: 10, key: "glass", name: "Prism Glass", hex: "#9cecff", rgb: [0.62, 0.93, 1.0], rough: 0.06, metal: 0.12, emit: 0.18, trans: true, solid: true },
  { id: 11, key: "wood", name: "Ancient Wood", hex: "#8b5a34", rgb: [0.55, 0.35, 0.20], rough: 0.84, metal: 0.0, emit: 0, trans: false, solid: true },
  { id: 12, key: "metal", name: "Exo Titanium", hex: "#94a9be", rgb: [0.58, 0.66, 0.75], rough: 0.24, metal: 0.88, emit: 0.04, trans: false, solid: true },
  { id: 13, key: "hydra", name: "Hydra Shader", hex: "#d946ef", rgb: [0.85, 0.27, 0.94], rough: 0.18, metal: 0.3, emit: 1.25, trans: false, solid: true },
  { id: 14, key: "plasma", name: "Plasma Charge", hex: "#39ff14", rgb: [0.22, 1.0, 0.08], rough: 0.15, metal: 0.2, emit: 1.85, trans: false, solid: true },
];

export const VOXEL_MODES = [
  { id: "crater", label: "Carve / Crater", short: "CRATER", code: "CRAT", colorHex: "#ff6b35", brightHex: "#ffd166" },
  { id: "build", label: "Build / Sculpt", short: "SCULPT", code: "BLD", colorHex: "#24f2da", brightHex: "#a7fff4" },
  { id: "sand", label: "Sand & Fluids", short: "FLUID", code: "SAND", colorHex: "#f59e0b", brightHex: "#fde68a" },
  { id: "ca", label: "3D-CA & Markov", short: "3D-CA", code: "CA3D", colorHex: "#c084fc", brightHex: "#f0abfc" },
  { id: "shatter", label: "Shatter Voxelizer", short: "SHATR", code: "SHAT", colorHex: "#f43f5e", brightHex: "#fda4af" },
  { id: "stamp", label: ".VOX Blueprint", short: "STAMP", code: "VOX", colorHex: "#38bdf8", brightHex: "#bae6fd" },
];

export const VOXEL_BRUSHES = ["sphere", "cube", "cylinder", "smooth"];

export const VOXEL_STAMPS = [
  { id: "citadel", name: "Obsidian Citadel" },
  { id: "monolith", name: "Hydra Monolith" },
  { id: "bridge", name: "Prism Arch Bridge" },
  { id: "crystal-arch", name: "Crystal Archway" },
  { id: "turret", name: "Plasma Spire" },
  { id: "sanctuary", name: "Biolum Sanctuary" },
  { id: "floating-island", name: "Sky Terrarium" },
  { id: "portal-shrine", name: "Portal Shrine" },
];

export function getVoxelMat(idOrKey) {
  if (typeof idOrKey === "number") return VOXEL_MATS[idOrKey] || VOXEL_MATS[1];
  const q = String(idOrKey || "stone").trim().toLowerCase();
  return VOXEL_MATS.find((m) => m.key === q || m.name.toLowerCase().includes(q)) || VOXEL_MATS[1];
}

// Per-material blast resistance scalars indexed by VOXEL_MATS id (0..14).
// High: obsidian (0.92), metal (0.88), stone (0.78), hydra (0.68)
// Low: soil (0.28), wood (0.25), sand (0.15), glass (0.12), water (0.08), plasma (0.05)
export const MAT_RESISTANCE = Object.freeze([
  0.00, // 0: air
  0.78, // 1: stone (Basalt Stone)
  0.28, // 2: soil (Eden Soil)
  0.15, // 3: sand (Falling Sand)
  0.08, // 4: water (Liquid Water)
  0.20, // 5: lava (Molten Lava)
  0.02, // 6: fire (Fire / Ember)
  0.01, // 7: smoke (Steam / Smoke)
  0.92, // 8: obsidian (Obsidian Glass)
  0.45, // 9: biolum (Biolum Crystal)
  0.12, // 10: glass (Prism Glass)
  0.25, // 11: wood (Ancient Wood)
  0.88, // 12: metal (Exo Titanium)
  0.68, // 13: hydra (Hydra Shader)
  0.05, // 14: plasma (Plasma Charge)
]);

export function getMatResistance(matId) {
  const id = matId | 0;
  return id >= 0 && id < MAT_RESISTANCE.length ? MAT_RESISTANCE[id] : 0.25;
}

// ---------- 8 Built-In High-Detail Architectural .VOX Stamps ----------
export function buildBuiltinVoxelStamp(id) {
  const mk = (sx, sy, sz, fillFn) => {
    const data = new Uint8Array(sx * sy * sz);
    const set = (x, y, z, m) => {
      if (x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz) data[(y * sz + z) * sx + x] = m;
    };
    fillFn(set, sx, sy, sz);
    return { id, sx, sy, sz, data };
  };
  switch (id) {
    case "monolith":
      return mk(7, 15, 7, (set) => {
        for (let y = 0; y < 15; y++)
          for (let z = 1; z < 6; z++)
            for (let x = 1; x < 6; x++) {
              const edge = x === 1 || x === 5 || z === 1 || z === 5;
              if (y === 0) set(x, y, z, 1);
              else if (y === 14 && x === 3 && z === 3) set(x, y, z, 9);
              else if (edge && y % 4 === 0) set(x, y, z, 9);
              else if (x >= 2 && x <= 4 && z >= 2 && z <= 4 && y < 14) set(x, y, z, y % 3 === 0 ? 13 : 8);
            }
      });
    case "bridge":
      return mk(15, 6, 7, (set) => {
        for (let x = 0; x < 15; x++) {
          const arch = Math.round(Math.sin((x / 14) * Math.PI) * 3);
          for (let z = 1; z < 6; z++) {
            set(x, arch, z, 12);
            if (z === 1 || z === 5) set(x, arch + 1, z, x % 3 === 0 ? 9 : 10);
          }
          if (x === 0 || x === 14) {
            for (let y = 0; y <= arch + 2; y++) {
              set(x, y, 1, 8);
              set(x, y, 5, 8);
            }
          }
        }
      });
    case "crystal-arch":
      return mk(13, 12, 5, (set) => {
        for (let a = 0; a <= 24; a++) {
          const ang = (a / 24) * Math.PI;
          const x = Math.round(6 + Math.cos(ang) * 5);
          const y = Math.round(Math.sin(ang) * 9);
          for (let dz = 1; dz <= 3; dz++) {
            set(x, y, dz, a % 4 === 0 ? 9 : 8);
            set(x, y + 1, dz, dz === 2 ? 10 : 1);
          }
        }
      });
    case "turret":
      return mk(9, 11, 9, (set) => {
        for (let y = 0; y < 8; y++)
          for (let z = 2; z <= 6; z++)
            for (let x = 2; x <= 6; x++)
              if (Math.abs(x - 4) + Math.abs(z - 4) <= (y < 2 ? 3 : 2)) set(x, y, z, y === 7 ? 12 : 1);
        for (let y = 8; y < 11; y++) {
          set(4, y, 4, y === 10 ? 14 : 9);
          set(3, 8, 4, 12);
          set(5, 8, 4, 12);
          set(4, 8, 3, 12);
          set(4, 8, 5, 12);
        }
      });
    case "sanctuary":
      return mk(13, 10, 13, (set) => {
        for (let z = 0; z < 13; z++)
          for (let x = 0; x < 13; x++) {
            const d = Math.hypot(x - 6, z - 6);
            if (d <= 6) set(x, 0, z, d > 4.8 ? 8 : 1);
            if (d <= 2.2) set(x, 1, z, 4);
          }
        for (const [px, pz] of [[2, 2], [10, 2], [2, 10], [10, 10], [6, 1], [6, 11], [1, 6], [11, 6]]) {
          for (let y = 1; y < 8; y++) set(px, y, pz, y === 7 ? 9 : 8);
        }
        for (let y = 1; y < 6; y++) set(6, y, 6, y === 5 ? 13 : 9);
      });
    case "floating-island":
      return mk(13, 9, 13, (set) => {
        for (let y = 0; y < 9; y++)
          for (let z = 0; z < 13; z++)
            for (let x = 0; x < 13; x++) {
              const r = y < 5 ? (y + 1) * 1.15 : 5.8 - (y - 5) * 0.4;
              const d = Math.hypot(x - 6, z - 6);
              if (d <= r && y <= 5) set(x, y, z, y === 5 ? 2 : y === 0 ? 9 : 1);
            }
        for (let y = 6; y < 9; y++) set(6, y, 6, 11);
        for (let z = 4; z <= 8; z++)
          for (let x = 4; x <= 8; x++)
            if (Math.hypot(x - 6, z - 6) <= 2.2) set(x, 8, z, 2);
      });
    case "portal-shrine":
      return mk(11, 11, 5, (set) => {
        for (let x = 0; x < 11; x++) for (let z = 0; z < 5; z++) set(x, 0, z, 8);
        for (let y = 1; y < 10; y++) {
          set(1, y, 2, 8);
          set(2, y, 2, y % 2 === 0 ? 9 : 12);
          set(8, y, 2, y % 2 === 0 ? 9 : 12);
          set(9, y, 2, 8);
        }
        for (let x = 1; x <= 9; x++) {
          set(x, 9, 2, 8);
          set(x, 10, 2, x === 5 ? 14 : 9);
        }
        for (let y = 2; y < 9; y++) for (let x = 3; x <= 7; x++) set(x, y, 2, 13);
      });
    case "citadel":
    default:
      return mk(13, 14, 13, (set) => {
        for (let z = 1; z < 12; z++)
          for (let x = 1; x < 12; x++) set(x, 0, z, 8);
        for (let y = 1; y < 10; y++)
          for (let z = 2; z <= 10; z++)
            for (let x = 2; x <= 10; x++) {
              const wall = x === 2 || x === 10 || z === 2 || z === 10;
              const door = z === 2 && x >= 5 && x <= 7 && y <= 4;
              if (wall && !door) {
                const win = y >= 4 && y <= 6 && (x === 6 || z === 6);
                set(x, y, z, win ? 10 : y % 4 === 0 ? 12 : 1);
              }
            }
        for (const [tx, tz] of [[2, 2], [10, 2], [2, 10], [10, 10]]) {
          for (let y = 10; y < 14; y++) set(tx, y, tz, y === 13 ? 9 : 8);
        }
        for (let y = 1; y < 12; y++) set(6, y, 6, y === 11 ? 14 : y % 3 === 0 ? 13 : 9);
      });
  }
}

// ---------- MagicaVoxel .VOX Reader & Writer (MIT Clean-Room RIFF VOX v150) ----------
export const VoxCodec = {
  _nearestMat(r, g, b, isEmit = false, isGlass = false) {
    if (isGlass) return 10;
    if (isEmit) {
      if (g > r * 1.4 && g > b * 1.3) return 14;
      if (r > b * 1.4 && r > g * 1.2) return 5;
      if (r > 0.65 && b > 0.65 && g < 0.5) return 13;
      return 9;
    }
    let bestId = 1;
    let bestDist = 1e9;
    for (let i = 1; i < VOXEL_MATS.length; i++) {
      const m = VOXEL_MATS[i];
      if (m.id === 6 || m.id === 7) continue;
      const dr = m.rgb[0] - r;
      const dg = m.rgb[1] - g;
      const db = m.rgb[2] - b;
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDist) {
        bestDist = d;
        bestId = m.id;
      }
    }
    return bestId;
  },

  parse(arrayBuffer, name = "custom.vox") {
    const dv = new DataView(arrayBuffer);
    if (dv.byteLength < 20) throw new Error("Invalid .vox file (too short)");
    const str4 = (o) =>
      String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
    if (str4(0) !== "VOX ") throw new Error("Invalid .vox magic header");
    let sx = 16;
    let sy = 16;
    let sz = 16;
    const rawVoxels = [];
    const palette = new Array(256).fill(null);
    const matFlags = new Uint8Array(256);

    let off = 8;
    const walk = (endOff) => {
      while (off + 12 <= endOff) {
        const id = str4(off);
        const contentSize = dv.getInt32(off + 4, true);
        const childSize = dv.getInt32(off + 8, true);
        if (contentSize < 0 || childSize < 0) {
          throw new RangeError("Invalid .vox chunk size (negative)");
        }
        const cStart = off + 12;
        const cEnd = cStart + contentSize;
        if (cEnd > dv.byteLength || cEnd > endOff) {
          throw new RangeError("Invalid .vox chunk exceeds buffer bounds");
        }
        if (id === "SIZE" && contentSize >= 12) {
          sx = Math.max(1, Math.min(64, dv.getInt32(cStart, true)));
          sz = Math.max(1, Math.min(64, dv.getInt32(cStart + 4, true)));
          sy = Math.max(1, Math.min(64, dv.getInt32(cStart + 8, true)));
        } else if (id === "XYZI" && contentSize >= 4) {
          const n = dv.getInt32(cStart, true);
          if (n < 0 || cStart + 4 + n * 4 > cEnd) {
            throw new RangeError("Invalid .vox XYZI count exceeds chunk size");
          }
          for (let i = 0; i < n; i++) {
            const p = cStart + 4 + i * 4;
            const vx = dv.getUint8(p);
            const vz = dv.getUint8(p + 1);
            const vy = dv.getUint8(p + 2);
            const ci = dv.getUint8(p + 3);
            rawVoxels.push([vx, vy, vz, ci]);
          }
        } else if (id === "RGBA" && contentSize >= 1024) {
          for (let i = 0; i < 255; i++) {
            const p = cStart + i * 4;
            palette[i + 1] = [
              dv.getUint8(p) / 255,
              dv.getUint8(p + 1) / 255,
              dv.getUint8(p + 2) / 255,
            ];
          }
        } else if (id === "MATL" && contentSize >= 8) {
          const mi = dv.getInt32(cStart, true);
          if (mi >= 1 && mi < 256) {
            let txt = "";
            for (let p = cStart + 4; p < Math.min(cEnd, cStart + 256); p++) {
              const ch = dv.getUint8(p);
              txt += ch >= 32 && ch < 127 ? String.fromCharCode(ch) : " ";
            }
            if (txt.includes("_emit")) matFlags[mi] |= 1;
            if (txt.includes("_glass")) matFlags[mi] |= 2;
          }
        }
        off = cEnd;
        if (childSize > 0) walk(Math.min(endOff, off + childSize));
      }
    };
    walk(dv.byteLength);

    const data = new Uint8Array(sx * sy * sz);
    for (const [vx, vy, vz, ci] of rawVoxels) {
      if (vx >= sx || vy >= sy || vz >= sz || ci === 0) continue;
      let matId = ci <= 14 && !palette[ci] ? ci : 1;
      const col = palette[ci];
      if (col) {
        matId = this._nearestMat(col[0], col[1], col[2], (matFlags[ci] & 1) !== 0, (matFlags[ci] & 2) !== 0);
      }
      data[(vy * sz + vz) * sx + vx] = matId;
    }
    return { id: `custom:${name}`, name, sx, sy, sz, data, voxelCount: rawVoxels.length };
  },

  encode(data, sx, sy, sz) {
    const voxels = [];
    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        for (let x = 0; x < sx; x++) {
          const m = data[(y * sz + z) * sx + x];
          if (m > 0 && x < 256 && y < 256 && z < 256) {
            voxels.push([x, z, y, Math.min(255, m)]);
          }
        }
      }
    }
    const sizeChunkLen = 12 + 12;
    const xyziContentLen = 4 + voxels.length * 4;
    const xyziChunkLen = 12 + xyziContentLen;
    const rgbaChunkLen = 12 + 1024;
    const childrenLen = sizeChunkLen + xyziChunkLen + rgbaChunkLen;
    const totalLen = 8 + 12 + childrenLen;

    const buf = new ArrayBuffer(totalLen);
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    const put4 = (o, s) => {
      for (let i = 0; i < 4; i++) u8[o + i] = s.charCodeAt(i);
    };
    put4(0, "VOX ");
    dv.setInt32(4, 150, true);
    put4(8, "MAIN");
    dv.setInt32(12, 0, true);
    dv.setInt32(16, childrenLen, true);

    let o = 20;
    put4(o, "SIZE");
    dv.setInt32(o + 4, 12, true);
    dv.setInt32(o + 8, 0, true);
    dv.setInt32(o + 12, sx, true);
    dv.setInt32(o + 16, sz, true);
    dv.setInt32(o + 20, sy, true);
    o += sizeChunkLen;

    put4(o, "XYZI");
    dv.setInt32(o + 4, xyziContentLen, true);
    dv.setInt32(o + 8, 0, true);
    dv.setInt32(o + 12, voxels.length, true);
    let vp = o + 16;
    for (let i = 0; i < voxels.length; i++) {
      u8[vp++] = voxels[i][0];
      u8[vp++] = voxels[i][1];
      u8[vp++] = voxels[i][2];
      u8[vp++] = voxels[i][3];
    }
    o += xyziChunkLen;

    put4(o, "RGBA");
    dv.setInt32(o + 4, 1024, true);
    dv.setInt32(o + 8, 0, true);
    let rp = o + 12;
    for (let i = 1; i <= 255; i++) {
      const m = VOXEL_MATS[i] || VOXEL_MATS[1];
      u8[rp++] = Math.round(m.rgb[0] * 255);
      u8[rp++] = Math.round(m.rgb[1] * 255);
      u8[rp++] = Math.round(m.rgb[2] * 255);
      u8[rp++] = 255;
    }
    u8[rp++] = 0;
    u8[rp++] = 0;
    u8[rp++] = 0;
    u8[rp++] = 255;
    return u8;
  },
};

// ---------- Binary glTF 2.0 (.GLB) Voxel Mesh Exporter (MIT Clean-Room) ----------
export const GlbVoxelExporter = {
  exportGeometryArrays(posArr, normArr, colArr, idxArr) {
    const vCount = Math.floor(posArr.length / 3);
    const iCount = idxArr.length;
    if (vCount === 0 || iCount === 0) return null;

    let minX = 1e9;
    let minY = 1e9;
    let minZ = 1e9;
    let maxX = -1e9;
    let maxY = -1e9;
    let maxZ = -1e9;
    for (let i = 0; i < posArr.length; i += 3) {
      const x = posArr[i];
      const y = posArr[i + 1];
      const z = posArr[i + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const posBytes = new Uint8Array(posArr.buffer, posArr.byteOffset, posArr.byteLength);
    const normBytes = new Uint8Array(normArr.buffer, normArr.byteOffset, normArr.byteLength);
    const colBytes = new Uint8Array(colArr.buffer, colArr.byteOffset, colArr.byteLength);
    const idxBytes = new Uint8Array(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);

    const align4 = (n) => (n + 3) & ~3;
    const oPos = 0;
    const oNorm = align4(oPos + posBytes.byteLength);
    const oCol = align4(oNorm + normBytes.byteLength);
    const oIdx = align4(oCol + colBytes.byteLength);
    const binLen = align4(oIdx + idxBytes.byteLength);

    const gltf = {
      asset: { version: "2.0", generator: "EDEN // HYDRA v6.3.0 Voxel Exporter" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name: "EdenVoxelCreation" }],
      materials: [{
        name: "EdenVoxelPBR",
        pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.15, roughnessFactor: 0.65 },
      }],
      meshes: [{
        name: "VoxelMesh",
        primitives: [{
          attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
          indices: 3,
          material: 0,
        }],
      }],
      buffers: [{ byteLength: binLen }],
      bufferViews: [
        { buffer: 0, byteOffset: oPos, byteLength: posBytes.byteLength, target: 34962 },
        { buffer: 0, byteOffset: oNorm, byteLength: normBytes.byteLength, target: 34962 },
        { buffer: 0, byteOffset: oCol, byteLength: colBytes.byteLength, target: 34962 },
        { buffer: 0, byteOffset: oIdx, byteLength: idxBytes.byteLength, target: 34963 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: vCount, type: "VEC3", min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
        { bufferView: 1, componentType: 5126, count: vCount, type: "VEC3" },
        { bufferView: 2, componentType: 5126, count: vCount, type: "VEC3" },
        { bufferView: 3, componentType: 5125, count: iCount, type: "SCALAR" },
      ],
    };

    const enc = new TextEncoder();
    const jsonRaw = enc.encode(JSON.stringify(gltf));
    const jsonPadLen = align4(jsonRaw.byteLength);
    const totalLen = 12 + 8 + jsonPadLen + 8 + binLen;
    const out = new Uint8Array(totalLen);
    const dv = new DataView(out.buffer);

    dv.setUint32(0, 0x46546C67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);

    dv.setUint32(12, jsonPadLen, true);
    dv.setUint32(16, 0x4E4F534A, true);
    out.set(jsonRaw, 20);
    for (let i = jsonRaw.byteLength; i < jsonPadLen; i++) out[20 + i] = 0x20;

    const binHdr = 20 + jsonPadLen;
    dv.setUint32(binHdr, binLen, true);
    dv.setUint32(binHdr + 4, 0x004E4942, true);
    const binStart = binHdr + 8;
    out.set(posBytes, binStart + oPos);
    out.set(normBytes, binStart + oNorm);
    out.set(colBytes, binStart + oCol);
    out.set(idxBytes, binStart + oIdx);
    return out;
  },
};

// ---------- Shareable #build=v1: Blueprint Delta Codec (RLE + Base64URL, strict bounds) ----------
export const BLUEPRINT_PREFIX = "#build=v1:";
const BP_MAGIC_0 = 0x45; // 'E'
const BP_MAGIC_1 = 0x42; // 'B'
const BP_VERSION = 1;
const BP_MAX_DIM = 64;
const BP_MAX_BYTES = 24576;
const BP_MAX_CODE_LEN = 32768;
const BP_MAX_ENTRIES = 65536;

function _bytesToBase64Url(bytes) {
  let b64;
  if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
    b64 = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  } else if (typeof btoa === "function") {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    b64 = btoa(bin);
  } else {
    throw new Error("Base64 encoder unavailable");
  }
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function _base64UrlToBytes(b64u) {
  if (typeof b64u !== "string" || b64u.length === 0) throw new Error("Empty blueprint payload");
  if (!/^[A-Za-z0-9\-_]+$/.test(b64u)) throw new Error("Invalid base64url characters in blueprint");
  let b64 = b64u.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4;
  if (pad === 1) throw new Error("Corrupt base64url length in blueprint");
  if (pad === 2) b64 += "==";
  else if (pad === 3) b64 += "=";
  if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
    const buf = Buffer.from(b64, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
  }
  if (typeof atob === "function") {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  throw new Error("Base64 decoder unavailable");
}

function _writeVarint(arr, value) {
  let v = value >>> 0;
  while (v >= 0x80) {
    arr.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  arr.push(v);
}

function _readVarint(bytes, state) {
  let result = 0;
  let shift = 0;
  while (true) {
    if (state.off >= bytes.length) throw new RangeError("Unexpected EOF reading blueprint varint");
    if (shift > 28) throw new RangeError("Blueprint varint overflow");
    const b = bytes[state.off++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return result >>> 0;
    shift += 7;
  }
}

export const BlueprintCodec = {
  prefix: BLUEPRINT_PREFIX,
  maxBytes: BP_MAX_BYTES,
  maxDim: BP_MAX_DIM,

  encodeDelta(grid, sx, sy, sz, baseGrid = null) {
    const dx = sx | 0;
    const dy = sy | 0;
    const dz = sz | 0;
    if (dx < 1 || dy < 1 || dz < 1 || dx > BP_MAX_DIM || dy > BP_MAX_DIM || dz > BP_MAX_DIM) {
      throw new RangeError(`Blueprint dimensions out of bounds: ${dx}x${dy}x${dz}`);
    }
    const total = dx * dy * dz;
    if (!grid || grid.length < total) {
      throw new Error("Blueprint grid is smaller than declared dimensions");
    }
    const hasBase = baseGrid != null;
    if (hasBase && baseGrid.length < total) {
      throw new Error("Blueprint baseGrid is smaller than declared dimensions");
    }

    const out = [BP_MAGIC_0, BP_MAGIC_1, BP_VERSION, hasBase ? 1 : 0, dx, dy, dz];
    let cursor = 0;
    let i = 0;
    while (i < total) {
      const m = grid[i] & 0xff;
      const b = hasBase ? baseGrid[i] & 0xff : 0;
      if (m === b) {
        i++;
        continue;
      }
      const gap = i - cursor;
      let run = 1;
      while (i + run < total) {
        const nm = grid[i + run] & 0xff;
        const nb = hasBase ? baseGrid[i + run] & 0xff : 0;
        if (nm !== m || nm === nb) break;
        run++;
      }
      _writeVarint(out, gap);
      out.push(m);
      _writeVarint(out, run);
      if (out.length > BP_MAX_BYTES) {
        throw new RangeError(`Blueprint exceeds max size (${BP_MAX_BYTES} bytes)`);
      }
      i += run;
      cursor = i;
    }

    return BLUEPRINT_PREFIX + _bytesToBase64Url(new Uint8Array(out));
  },

  decodeDelta(code) {
    if (typeof code !== "string") throw new TypeError("Blueprint code must be a string");
    const trimmed = code.trim();
    if (!trimmed || trimmed.length > BP_MAX_CODE_LEN) {
      throw new RangeError("Blueprint code length out of allowed range");
    }
    let payload = trimmed;
    if (trimmed.startsWith(BLUEPRINT_PREFIX)) {
      payload = trimmed.slice(BLUEPRINT_PREFIX.length);
    } else if (trimmed.startsWith("#")) {
      throw new Error("Unsupported blueprint prefix");
    }
    const estBytes = Math.floor((payload.length * 3) / 4);
    if (estBytes > BP_MAX_BYTES) {
      throw new RangeError("Blueprint payload exceeds max decoded byte size");
    }
    const bytes = _base64UrlToBytes(payload);
    if (bytes.length < 7 || bytes.length > BP_MAX_BYTES) {
      throw new RangeError("Blueprint binary header/size invalid");
    }
    if (bytes[0] !== BP_MAGIC_0 || bytes[1] !== BP_MAGIC_1 || bytes[2] !== BP_VERSION) {
      throw new Error("Invalid blueprint magic/version header");
    }
    const flags = bytes[3];
    if (flags !== 0 && flags !== 1) {
      throw new Error("Invalid blueprint flags");
    }
    const sx = bytes[4];
    const sy = bytes[5];
    const sz = bytes[6];
    if (sx < 1 || sy < 1 || sz < 1 || sx > BP_MAX_DIM || sy > BP_MAX_DIM || sz > BP_MAX_DIM) {
      throw new RangeError("Blueprint dimensions out of bounds");
    }
    const total = sx * sy * sz;
    const state = { off: 7 };
    const entries = [];
    let cursor = 0;
    while (state.off < bytes.length) {
      if (entries.length >= BP_MAX_ENTRIES) {
        throw new RangeError("Blueprint exceeds max entry count");
      }
      const gap = _readVarint(bytes, state);
      if (state.off >= bytes.length) throw new RangeError("Unexpected EOF reading blueprint material");
      const mat = bytes[state.off++];
      const run = _readVarint(bytes, state);
      if (run < 1) throw new RangeError("Blueprint run length must be >= 1");
      const startIdx = cursor + gap;
      const endIdx = startIdx + run;
      if (startIdx < cursor || endIdx > total || endIdx < startIdx) {
        throw new RangeError("Blueprint entry index out of volume bounds");
      }
      entries.push({ index: startIdx, mat, count: run });
      cursor = endIdx;
    }
    return { version: BP_VERSION, flags, isDelta: flags === 1, sx, sy, sz, entries };
  },

  applyDelta(grid, decoded) {
    if (!grid || !decoded || !Array.isArray(decoded.entries)) return 0;
    const total = (decoded.sx | 0) * (decoded.sy | 0) * (decoded.sz | 0);
    if (total <= 0) return 0;
    const limit = Math.min(grid.length, total);
    let changed = 0;
    for (let e = 0; e < decoded.entries.length; e++) {
      const entry = decoded.entries[e];
      if (!entry) continue;
      const start = entry.index | 0;
      const count = entry.count | 0;
      const mat = entry.mat & 0xff;
      if (start < 0 || count < 1 || start >= limit) continue;
      const end = Math.min(limit, start + count);
      for (let idx = start; idx < end; idx++) {
        if (grid[idx] !== mat) {
          grid[idx] = mat;
          changed++;
        }
      }
    }
    return changed;
  },
};

// ---------- IndexedDB RLE Save/Load Manager + 32-Step Undo/Redo ----------
export class VoxelStorageManager {
  constructor() {
    this.dbName = "eden_voxel_saves_v1";
    this.storeName = "slots";
    this._dbPromise = null;
    this.undoStack = [];
    this.redoStack = [];
    this.maxUndo = 32;
  }

  _openDb() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName, { keyPath: "slot" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this._dbPromise;
  }

  pushUndo(snapshot) {
    if (!snapshot) return;
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.maxUndo) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  popUndo(currentSnapshot) {
    if (this.undoStack.length === 0) return null;
    if (currentSnapshot) {
      this.redoStack.push(currentSnapshot);
      if (this.redoStack.length > this.maxUndo) this.redoStack.shift();
    }
    return this.undoStack.pop();
  }

  popRedo(currentSnapshot) {
    if (this.redoStack.length === 0) return null;
    if (currentSnapshot) {
      this.undoStack.push(currentSnapshot);
      if (this.undoStack.length > this.maxUndo) this.undoStack.shift();
    }
    return this.redoStack.pop();
  }

  clearHistory() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  async saveSlot(slotIdx, payload) {
    const key = `slot_${Math.max(1, Math.min(6, Number(slotIdx) || 1))}`;
    const record = { slot: key, savedAt: Date.now(), ...payload };
    const db = await this._openDb();
    if (!db) {
      try {
        localStorage.setItem(`eden_vox_${key}`, JSON.stringify(record));
        return true;
      } catch {
        return false;
      }
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, "readwrite");
        tx.objectStore(this.storeName).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  async loadSlot(slotIdx) {
    const key = `slot_${Math.max(1, Math.min(6, Number(slotIdx) || 1))}`;
    const db = await this._openDb();
    if (!db) {
      try {
        const raw = localStorage.getItem(`eden_vox_${key}`);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, "readonly");
        const req = tx.objectStore(this.storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  encodeDelta(grid, sx, sy, sz, baseGrid = null) {
    return BlueprintCodec.encodeDelta(grid, sx, sy, sz, baseGrid);
  }

  decodeDelta(code) {
    return BlueprintCodec.decodeDelta(code);
  }

  async saveDeltaSlot(slotIdx, grid, sx, sy, sz, baseGrid = null, meta = {}) {
    const deltaCode = this.encodeDelta(grid, sx, sy, sz, baseGrid);
    return this.saveSlot(slotIdx, {
      ...meta,
      format: "delta-v1",
      deltaCode,
      sx: sx | 0,
      sy: sy | 0,
      sz: sz | 0,
    });
  }

  async loadDeltaSlot(slotIdx) {
    const rec = await this.loadSlot(slotIdx);
    if (!rec) return null;
    if (rec.deltaCode) {
      try {
        return { ...rec, decoded: this.decodeDelta(rec.deltaCode) };
      } catch {
        return null;
      }
    }
    return rec;
  }

  async listSlots() {
    const db = await this._openDb();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, "readonly");
        const req = tx.objectStore(this.storeName).getAll();
        req.onsuccess = () =>
          resolve(
            (req.result || []).map((r) => ({
              slot: r.slot,
              savedAt: r.savedAt,
              voxelCount: r.voxelCount || 0,
              craterCount: r.craterCount || 0,
              label: r.label || r.slot,
            })),
          );
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }
}

// ---------- Pure-JS Fallbacks (Guaranteed Zero-Throw Across All Targets) ----------
function xorshift32(s) {
  let x = (s | 0) === 0 ? 0x9e3779b9 : s >>> 0;
  x ^= (x << 13) >>> 0;
  x ^= x >>> 17;
  x ^= (x << 5) >>> 0;
  return x >>> 0;
}

function isSolidCollision(m) {
  return m !== 0 && m !== 4 && m !== 6 && m !== 7;
}

function isAoOccluder(m) {
  return m !== 0 && m !== 4 && m !== 6 && m !== 7 && m !== 10;
}

function calcAoVal(s1, s2, c) {
  const lvl = s1 && s2 ? 0 : 3 - (s1 ? 1 : 0) - (s2 ? 1 : 0) - (c ? 1 : 0);
  return lvl === 0 ? 0.36 : lvl === 1 ? 0.58 : lvl === 2 ? 0.8 : 1.0;
}

export function stepCaSandJsFallback(grid, sx, sy, sz, tick = 1, caMode = 0, audioEnergy = 0) {
  const total = sx * sy * sz;
  if (!grid || total <= 0) return { changed: 0, reactions: 0 };
  const moved = new Uint8Array(total);
  const idxOf = (x, y, z) => (y * sz + z) * sx + x;
  let rng = xorshift32((Math.imul(tick >>> 0, 0x9e3779b9) ^ 0xa5a51337) >>> 0);
  let changed = 0;
  let reactions = 0;
  const dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const nbr6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  const detonate = (cx, cy, cz) => {
    const r = 4;
    const r2 = r * r;
    reactions++;
    for (let dy = -r; dy <= r; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= sy) continue;
      for (let dz = -r; dz <= r; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz >= sz) continue;
        for (let dx = -r; dx <= r; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= sx) continue;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 <= r2) {
            const ii = idxOf(nx, ny, nz);
            if (grid[ii] !== 0) {
              grid[ii] = d2 >= r2 - 2 ? 6 : 0;
              moved[ii] = 1;
              changed++;
            }
          }
        }
      }
    }
  };

  for (let y = 0; y < sy; y++) {
    const revZ = ((tick + y) & 1) !== 0;
    for (let zi = 0; zi < sz; zi++) {
      const z = revZ ? sz - 1 - zi : zi;
      const revX = ((tick + z) & 1) !== 0;
      for (let xi = 0; xi < sx; xi++) {
        const x = revX ? sx - 1 - xi : xi;
        const idx = idxOf(x, y, z);
        if (moved[idx]) continue;
        const m = grid[idx];
        if (m === 0) continue;

        if (m === 3) {
          if (y > 0) {
            const below = idxOf(x, y - 1, z);
            const bm = grid[below];
            if (bm === 0 || bm === 4 || bm === 7) {
              grid[below] = 3;
              grid[idx] = bm === 4 ? 4 : 0;
              moved[below] = 1;
              changed++;
              continue;
            }
            // Tidewright-inspired wet-vs-dry angle of repose: sand touching water holds steeper slopes
            let isWet = false;
            for (const [wx, wy, wz] of nbr6) {
              const nxw = x + wx;
              const nyw = y + wy;
              const nzw = z + wz;
              if (nxw >= 0 && nxw < sx && nyw >= 0 && nyw < sy && nzw >= 0 && nzw < sz) {
                if (grid[idxOf(nxw, nyw, nzw)] === 4) { isWet = true; break; }
              }
            }
            rng = xorshift32(rng);
            const start = rng & 3;
            for (let k = 0; k < 4; k++) {
              const [dx, dz] = dirs4[(start + k) & 3];
              const nx = x + dx;
              const nz = z + dz;
              if (nx >= 0 && nx < sx && nz >= 0 && nz < sz) {
                const di = idxOf(nx, y - 1, nz);
                if (grid[di] === 0 || grid[di] === 4) {
                  // Wet sand holds 1-voxel ledges; only slumps when drop is >= 2 voxels deep
                  if (isWet && (y >= 2 ? grid[idxOf(nx, y - 2, nz)] !== 0 && grid[idxOf(nx, y - 2, nz)] !== 4 : true)) {
                    continue;
                  }
                  const sw = grid[di];
                  grid[di] = 3;
                  grid[idx] = sw === 4 ? 4 : 0;
                  moved[di] = 1;
                  changed++;
                  break;
                }
              }
            }
          }
        } else if (m === 4) {
          let reacted = false;
          for (const [dx, dy, dz] of nbr6) {
            const nx = x + dx;
            const ny = y + dy;
            const nz = z + dz;
            if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz) {
              const ni = idxOf(nx, ny, nz);
              if (grid[ni] === 5) {
                grid[ni] = 1;
                grid[idx] = 7;
                moved[ni] = 1;
                moved[idx] = 1;
                changed += 2;
                reactions++;
                reacted = true;
                break;
              } else if (grid[ni] === 6) {
                grid[ni] = 7;
                moved[ni] = 1;
                changed++;
              }
            }
          }
          if (reacted) continue;
          if (y > 0) {
            const below = idxOf(x, y - 1, z);
            if (grid[below] === 0 || grid[below] === 7) {
              grid[below] = 4;
              grid[idx] = 0;
              moved[below] = 1;
              changed++;
              continue;
            }
          }
          rng = xorshift32(rng);
          const start = rng & 3;
          let flowed = false;
          if (y > 0) {
            for (let k = 0; k < 4; k++) {
              const [dx, dz] = dirs4[(start + k) & 3];
              const nx = x + dx;
              const nz = z + dz;
              if (nx >= 0 && nx < sx && nz >= 0 && nz < sz) {
                const di = idxOf(nx, y - 1, nz);
                if (grid[di] === 0) {
                  grid[di] = 4;
                  grid[idx] = 0;
                  moved[di] = 1;
                  changed++;
                  flowed = true;
                  break;
                }
              }
            }
          }
          if (!flowed) {
            for (let k = 0; k < 4; k++) {
              const [dx, dz] = dirs4[(start + k) & 3];
              const nx = x + dx;
              const nz = z + dz;
              if (nx >= 0 && nx < sx && nz >= 0 && nz < sz) {
                const si = idxOf(nx, y, nz);
                if (grid[si] === 0) {
                  grid[si] = 4;
                  grid[idx] = 0;
                  moved[si] = 1;
                  changed++;
                  break;
                }
              }
            }
          }
        } else if (m === 5) {
          let solidified = false;
          for (const [dx, dy, dz] of nbr6) {
            const nx = x + dx;
            const ny = y + dy;
            const nz = z + dz;
            if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz) {
              const ni = idxOf(nx, ny, nz);
              const nm = grid[ni];
              if (nm === 4) {
                grid[idx] = 1;
                grid[ni] = 7;
                moved[idx] = 1;
                moved[ni] = 1;
                changed += 2;
                reactions++;
                solidified = true;
                break;
              } else if (nm === 3) {
                rng = xorshift32(rng);
                if ((rng & 3) === 0) {
                  grid[ni] = (rng & 16) === 0 ? 1 : 10;
                  moved[ni] = 1;
                  changed++;
                  reactions++;
                }
              } else if (nm === 11) {
                rng = xorshift32(rng);
                if ((rng & 7) === 0) {
                  grid[ni] = 6;
                  moved[ni] = 1;
                  changed++;
                  reactions++;
                }
              } else if (nm === 14) {
                detonate(nx, ny, nz);
              }
            }
          }
          if (solidified) continue;
          if ((tick & 1) === 0) {
            if (y > 0) {
              const below = idxOf(x, y - 1, z);
              if (grid[below] === 0 || grid[below] === 7) {
                grid[below] = 5;
                grid[idx] = 0;
                moved[below] = 1;
                changed++;
                continue;
              }
            }
            rng = xorshift32(rng);
            const [dx, dz] = dirs4[rng & 3];
            const nx = x + dx;
            const nz = z + dz;
            if (nx >= 0 && nx < sx && nz >= 0 && nz < sz) {
              const si = idxOf(nx, y, nz);
              if (grid[si] === 0) {
                grid[si] = 5;
                grid[idx] = 0;
                moved[si] = 1;
                changed++;
              }
            }
          }
        }
      }
    }
  }

  for (let y = sy - 1; y >= 0; y--) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        const idx = idxOf(x, y, z);
        if (moved[idx]) continue;
        const m = grid[idx];
        if (m === 6) {
          rng = xorshift32(rng);
          for (const [dx, dy, dz] of nbr6) {
            const nx = x + dx;
            const ny = y + dy;
            const nz = z + dz;
            if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz) {
              const ni = idxOf(nx, ny, nz);
              if (grid[ni] === 11 && (rng & 3) === 0) {
                grid[ni] = (rng & 16) === 0 ? 3 : 6;
                moved[ni] = 1;
                changed++;
                reactions++;
              } else if (grid[ni] === 14) {
                detonate(nx, ny, nz);
              }
            }
          }
          if ((rng & 7) === 0) {
            grid[idx] = 7;
            moved[idx] = 1;
            changed++;
          } else if (y + 1 < sy) {
            const above = idxOf(x, y + 1, z);
            if (grid[above] === 0) {
              grid[above] = 6;
              grid[idx] = 0;
              moved[above] = 1;
              changed++;
            }
          }
        } else if (m === 7) {
          rng = xorshift32(rng);
          if ((rng & 15) === 0 || y + 1 >= sy) {
            grid[idx] = 0;
            changed++;
          } else {
            const dx = Math.max(-1, Math.min(1, ((rng >> 4) & 3) - 1));
            const dz = Math.max(-1, Math.min(1, ((rng >> 6) & 3) - 1));
            const nx = Math.max(0, Math.min(sx - 1, x + dx));
            const nz = Math.max(0, Math.min(sz - 1, z + dz));
            const above = idxOf(nx, y + 1, nz);
            if (grid[above] === 0) {
              grid[above] = 7;
              grid[idx] = 0;
              moved[above] = 1;
              changed++;
            }
          }
        }
      }
    }
  }

  if (caMode > 0) {
    const thresh = audioEnergy > 0.35 ? 2 : 3;
    const snap = grid.slice(0, total);
    for (let y = 1; y < sy - 1; y++) {
      for (let z = 1; z < sz - 1; z++) {
        for (let x = 1; x < sx - 1; x++) {
          const idx = idxOf(x, y, z);
          const cur = snap[idx];
          let bio = 0;
          let hyd = 0;
          for (const [dx, dy, dz] of nbr6) {
            const nm = snap[idxOf(x + dx, y + dy, z + dz)];
            if (nm === 9) bio++;
            else if (nm === 13) hyd++;
          }
          if (cur === 0 && bio >= thresh && bio <= 4) {
            rng = xorshift32(rng);
            if ((rng & 3) === 0) {
              grid[idx] = caMode === 2 ? 13 : 9;
              changed++;
            }
          } else if (cur === 9 && (bio >= 5 || hyd >= 2)) {
            grid[idx] = 13;
            changed++;
          } else if (cur === 13 && bio === 0 && hyd >= 5) {
            grid[idx] = 8;
            changed++;
          } else if (cur === 8 && hyd >= 3 && audioEnergy > 0.4) {
            grid[idx] = 9;
            changed++;
          }
        }
      }
    }
  }

  return { changed, reactions };
}

let _caReactMovedBuf = new Uint8Array(0);
const _CA_DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const _CA_NBR6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// Shared CA reactions & wet/dry sand repose pass (runs on both WASM and JS fallback paths).
// Implements:
// - tidewright-style wet-vs-dry sand angle-of-repose slumping (wet sand holds steeper ledges)
// - jev-alchemy-style cellular reactions:
//     lava (5) + water (4) -> stone (1) + steam/smoke (7)
//     water (4) + fire (6) -> extinguish fire -> smoke (7)
//     fire (6) + wood (11) -> probabilistic ash/sand (3) or ember (6)
//     lava (5) + sand (3)  -> probabilistic glass (10) or stone (1)
export function stepCaReactionsPass(grid, sx, sy, sz, tick = 1) {
  const dx = sx | 0;
  const dy = sy | 0;
  const dz = sz | 0;
  const total = dx * dy * dz;
  if (!grid || total <= 0 || grid.length < total) {
    return { changed: 0, reactions: 0, solidified: 0, extinguished: 0, burned: 0, vitrified: 0, slumped: 0 };
  }
  if (_caReactMovedBuf.length < total) _caReactMovedBuf = new Uint8Array(total);
  const moved = _caReactMovedBuf;
  moved.fill(0, 0, total);

  const idxOf = (x, y, z) => (y * dz + z) * dx + x;
  let rng = xorshift32((Math.imul(tick >>> 0, 0x85ebca6b) ^ 0xc2b2ae35) >>> 0);
  let changed = 0;
  let reactions = 0;
  let solidified = 0;
  let extinguished = 0;
  let burned = 0;
  let vitrified = 0;
  let slumped = 0;

  for (let y = 0; y < dy; y++) {
    const revZ = ((tick + y) & 1) !== 0;
    for (let zi = 0; zi < dz; zi++) {
      const z = revZ ? dz - 1 - zi : zi;
      const revX = ((tick + z) & 1) !== 0;
      for (let xi = 0; xi < dx; xi++) {
        const x = revX ? dx - 1 - xi : xi;
        const idx = idxOf(x, y, z);
        if (moved[idx]) continue;
        const m = grid[idx];
        if (m === 0) continue;

        if (m === 5) {
          // Lava: +water -> stone+steam, +sand -> glass/stone (probabilistic)
          for (let k = 0; k < 6; k++) {
            const n = _CA_NBR6[k];
            const nx = x + n[0];
            const ny = y + n[1];
            const nz = z + n[2];
            if (nx < 0 || nx >= dx || ny < 0 || ny >= dy || nz < 0 || nz >= dz) continue;
            const ni = idxOf(nx, ny, nz);
            if (moved[ni]) continue;
            const nm = grid[ni];
            if (nm === 4) {
              grid[idx] = 1; // stone
              grid[ni] = 7;  // steam/smoke
              moved[idx] = 1;
              moved[ni] = 1;
              changed += 2;
              reactions++;
              solidified++;
              break;
            }
            if (nm === 3) {
              rng = xorshift32(rng);
              if ((rng & 3) === 0) {
                grid[ni] = (rng & 16) === 0 ? 1 : 10; // glass (75%) or stone (25%)
                moved[ni] = 1;
                changed++;
                reactions++;
                vitrified++;
              }
            }
          }
        } else if (m === 4) {
          // Water: +lava -> stone+steam, +fire -> extinguish (smoke)
          for (let k = 0; k < 6; k++) {
            const n = _CA_NBR6[k];
            const nx = x + n[0];
            const ny = y + n[1];
            const nz = z + n[2];
            if (nx < 0 || nx >= dx || ny < 0 || ny >= dy || nz < 0 || nz >= dz) continue;
            const ni = idxOf(nx, ny, nz);
            if (moved[ni]) continue;
            const nm = grid[ni];
            if (nm === 5) {
              grid[ni] = 1;  // stone
              grid[idx] = 7; // steam/smoke
              moved[ni] = 1;
              moved[idx] = 1;
              changed += 2;
              reactions++;
              solidified++;
              break;
            }
            if (nm === 6) {
              grid[ni] = 7; // extinguish fire to smoke/steam
              moved[ni] = 1;
              changed++;
              reactions++;
              extinguished++;
            }
          }
        } else if (m === 6) {
          // Fire: +water -> extinguish, +wood -> sand/ash (probabilistic)
          let putOut = false;
          for (let k = 0; k < 6; k++) {
            const n = _CA_NBR6[k];
            const nx = x + n[0];
            const ny = y + n[1];
            const nz = z + n[2];
            if (nx < 0 || nx >= dx || ny < 0 || ny >= dy || nz < 0 || nz >= dz) continue;
            const ni = idxOf(nx, ny, nz);
            if (moved[ni]) continue;
            const nm = grid[ni];
            if (nm === 4) {
              grid[idx] = 7; // extinguished
              moved[idx] = 1;
              changed++;
              reactions++;
              extinguished++;
              putOut = true;
              break;
            }
            if (nm === 11) {
              rng = xorshift32(rng);
              if ((rng & 3) === 0) {
                grid[ni] = (rng & 8) === 0 ? 6 : 3; // wood -> ash/sand (3) or ember (6)
                moved[ni] = 1;
                changed++;
                reactions++;
                burned++;
              }
            }
          }
          if (putOut) continue;
        } else if (m === 3 && y > 0) {
          // Tidewright-style wet-vs-dry sand angle-of-repose slumping
          const below = idxOf(x, y - 1, z);
          const bm = grid[below];
          if (bm === 0 || bm === 7) {
            grid[below] = 3;
            grid[idx] = 0;
            moved[below] = 1;
            changed++;
            slumped++;
            continue;
          }
          let isWet = false;
          for (let k = 0; k < 6; k++) {
            const n = _CA_NBR6[k];
            const nxw = x + n[0];
            const nyw = y + n[1];
            const nzw = z + n[2];
            if (nxw >= 0 && nxw < dx && nyw >= 0 && nyw < dy && nzw >= 0 && nzw < dz) {
              if (grid[idxOf(nxw, nyw, nzw)] === 4) {
                isWet = true;
                break;
              }
            }
          }
          rng = xorshift32(rng);
          const start = rng & 3;
          for (let k = 0; k < 4; k++) {
            const d4 = _CA_DIRS4[(start + k) & 3];
            const nx = x + d4[0];
            const nz = z + d4[1];
            if (nx < 0 || nx >= dx || nz < 0 || nz >= dz) continue;
            const di = idxOf(nx, y - 1, nz);
            if (grid[di] === 0 || grid[di] === 7) {
              // Wet sand holds 1-voxel ledges; only slumps when drop is >= 2 voxels deep
              if (isWet) {
                if (y < 2) continue;
                const d2m = grid[idxOf(nx, y - 2, nz)];
                if (d2m !== 0 && d2m !== 7) continue;
              }
              grid[di] = 3;
              grid[idx] = 0;
              moved[di] = 1;
              changed++;
              slumped++;
              break;
            }
          }
        }
      }
    }
  }

  return { changed, reactions, solidified, extinguished, burned, vitrified, slumped };
}

// ---------- Phase 2: BFS Emissive Voxel Lighting (MIT mynecraft concept) ----------
// Emission levels indexed by VOXEL_MATS id (0..14):
// lava (5) = 15, fire (6) = 15, plasma (14) = 15, biolum (9) = 14, hydra (13) = 13
const _VOXEL_EMIT_LEVEL = new Uint8Array([
  0,  // 0: air
  0,  // 1: stone
  0,  // 2: soil
  0,  // 3: sand
  0,  // 4: water
  15, // 5: lava
  15, // 6: fire
  0,  // 7: smoke
  0,  // 8: obsidian
  14, // 9: biolum
  0,  // 10: glass
  0,  // 11: wood
  0,  // 12: metal
  13, // 13: hydra
  15, // 14: plasma
]);

function isLightPassable(m) {
  return m === 0 || m === 4 || m === 6 || m === 7 || m === 10;
}

function isStructuralVoxel(m) {
  return m !== 0 && m !== 4 && m !== 6 && m !== 7;
}

let _lightBfsQueueBuf = new Int32Array(0);
let _islandVisitBuf = new Uint8Array(0);
let _islandQueueBuf = new Int32Array(0);

export function computeVoxelLightBfs(grid, sx, sy, sz, outLight = null, scratchQueue = null) {
  const dx = sx | 0;
  const dy = sy | 0;
  const dz = sz | 0;
  const total = dx * dy * dz;
  if (!grid || total <= 0 || grid.length < total) {
    return outLight instanceof Uint8Array ? outLight : new Uint8Array(Math.max(0, total));
  }

  const light = outLight instanceof Uint8Array && outLight.length >= total
    ? outLight
    : new Uint8Array(total);
  light.fill(0, 0, total);

  let q;
  if (scratchQueue instanceof Int32Array && scratchQueue.length >= total) {
    q = scratchQueue;
  } else {
    if (_lightBfsQueueBuf.length < total) _lightBfsQueueBuf = new Int32Array(total);
    q = _lightBfsQueueBuf;
  }

  const s14 = [];
  const s13 = [];
  let head = 0;
  let tail = 0;

  for (let i = 0; i < total; i++) {
    const m = grid[i];
    if (m === 0 || m >= _VOXEL_EMIT_LEVEL.length) continue;
    const eLvl = _VOXEL_EMIT_LEVEL[m];
    if (eLvl === 15) {
      light[i] = 15;
      q[tail++] = i;
    } else if (eLvl === 14) {
      s14.push(i);
    } else if (eLvl === 13) {
      s13.push(i);
    }
  }

  if (tail === 0 && s14.length === 0 && s13.length === 0) {
    return light;
  }

  let injected14 = s14.length === 0;
  let injected13 = s13.length === 0;
  const strideZ = dx;
  const strideY = dx * dz;

  const inject = (arr, lvl) => {
    for (let i = 0; i < arr.length; i++) {
      const idx = arr[i];
      if (light[idx] < lvl) {
        light[idx] = lvl;
        q[tail++] = idx;
      }
    }
  };

  while (true) {
    const nextLvl = head < tail ? light[q[head]] : 0;
    if (!injected14 && nextLvl < 15) {
      injected14 = true;
      inject(s14, 14);
      continue;
    }
    if (!injected13 && nextLvl < 14) {
      injected13 = true;
      inject(s13, 13);
      continue;
    }
    if (head >= tail) break;

    const idx = q[head++];
    const lvl = light[idx];
    if (lvl <= 1) continue;
    const nLvl = lvl - 1;

    const y = (idx / strideY) | 0;
    const rem = idx - y * strideY;
    const z = (rem / strideZ) | 0;
    const x = rem - z * strideZ;

    if (x + 1 < dx) {
      const ni = idx + 1;
      if (isLightPassable(grid[ni]) && light[ni] < nLvl) {
        light[ni] = nLvl;
        q[tail++] = ni;
      }
    }
    if (x > 0) {
      const ni = idx - 1;
      if (isLightPassable(grid[ni]) && light[ni] < nLvl) {
        light[ni] = nLvl;
        q[tail++] = ni;
      }
    }
    if (z + 1 < dz) {
      const ni = idx + strideZ;
      if (isLightPassable(grid[ni]) && light[ni] < nLvl) {
        light[ni] = nLvl;
        q[tail++] = ni;
      }
    }
    if (z > 0) {
      const ni = idx - strideZ;
      if (isLightPassable(grid[ni]) && light[ni] < nLvl) {
        light[ni] = nLvl;
        q[tail++] = ni;
      }
    }
    if (y + 1 < dy) {
      const ni = idx + strideY;
      if (isLightPassable(grid[ni]) && light[ni] < nLvl) {
        light[ni] = nLvl;
        q[tail++] = ni;
      }
    }
    if (y > 0) {
      const ni = idx - strideY;
      if (isLightPassable(grid[ni]) && light[ni] < nLvl) {
        light[ni] = nLvl;
        q[tail++] = ni;
      }
    }
  }

  return light;
}

// ---------- Phase 2: Structural Disconnect / Floating Voxel Collapse (Clean-Room BFS) ----------
export function findFloatingVoxelIslands(grid, sx, sy, sz, maxDetached = 384) {
  const dx = sx | 0;
  const dy = sy | 0;
  const dz = sz | 0;
  const total = dx * dy * dz;
  const cap = Math.max(1, maxDetached | 0);
  if (!grid || total <= 0 || grid.length < total) return [];

  if (_islandVisitBuf.length < total) _islandVisitBuf = new Uint8Array(total);
  if (_islandQueueBuf.length < total) _islandQueueBuf = new Int32Array(total);
  const visited = _islandVisitBuf;
  const q = _islandQueueBuf;
  visited.fill(0, 0, total);

  const strideZ = dx;
  const strideY = dx * dz;
  let head = 0;
  let tail = 0;

  // 1. Seed all structural voxels at y === 0 (ground plane anchor)
  for (let z = 0; z < dz; z++) {
    const rowOff = z * strideZ;
    for (let x = 0; x < dx; x++) {
      const idx = rowOff + x;
      if (isStructuralVoxel(grid[idx])) {
        visited[idx] = 1;
        q[tail++] = idx;
      }
    }
  }

  // 2. Fallback for floating island worlds: anchor lowest occupied structural layer
  if (tail === 0) {
    let minY = -1;
    for (let y = 0; y < dy; y++) {
      const yOff = y * strideY;
      let found = false;
      for (let i = 0; i < strideY; i++) {
        if (isStructuralVoxel(grid[yOff + i])) {
          found = true;
          break;
        }
      }
      if (found) {
        minY = y;
        break;
      }
    }
    if (minY < 0) return [];
    const yOff = minY * strideY;
    for (let i = 0; i < strideY; i++) {
      const idx = yOff + i;
      if (isStructuralVoxel(grid[idx])) {
        visited[idx] = 1;
        q[tail++] = idx;
      }
    }
  }

  // 3. Flood-fill all grounded structural voxels (mark visited = 1)
  while (head < tail) {
    const idx = q[head++];
    const y = (idx / strideY) | 0;
    const rem = idx - y * strideY;
    const z = (rem / strideZ) | 0;
    const x = rem - z * strideZ;

    if (x + 1 < dx) {
      const ni = idx + 1;
      if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 1; q[tail++] = ni; }
    }
    if (x > 0) {
      const ni = idx - 1;
      if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 1; q[tail++] = ni; }
    }
    if (z + 1 < dz) {
      const ni = idx + strideZ;
      if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 1; q[tail++] = ni; }
    }
    if (z > 0) {
      const ni = idx - strideZ;
      if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 1; q[tail++] = ni; }
    }
    if (y + 1 < dy) {
      const ni = idx + strideY;
      if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 1; q[tail++] = ni; }
    }
    if (y > 0) {
      const ni = idx - strideY;
      if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 1; q[tail++] = ni; }
    }
  }

  // 4. Collect disconnected floating voxel clusters (bounded by maxDetached)
  const islands = [];
  let detachedTotal = 0;

  for (let idx = 0; idx < total && detachedTotal < cap; idx++) {
    if (visited[idx] || !isStructuralVoxel(grid[idx])) continue;
    head = 0;
    tail = 0;
    visited[idx] = 2;
    q[tail++] = idx;
    const voxels = [];
    const indices = [];

    while (head < tail) {
      const cur = q[head++];
      if (detachedTotal < cap) {
        const cy = (cur / strideY) | 0;
        const crem = cur - cy * strideY;
        const cz = (crem / strideZ) | 0;
        const cx = crem - cz * strideZ;
        voxels.push({ x: cx, y: cy, z: cz, mat: grid[cur], index: cur });
        indices.push(cur);
        detachedTotal++;
      } else {
        break;
      }

      const y = (cur / strideY) | 0;
      const rem = cur - y * strideY;
      const z = (rem / strideZ) | 0;
      const x = rem - z * strideZ;

      if (x + 1 < dx) {
        const ni = cur + 1;
        if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 2; q[tail++] = ni; }
      }
      if (x > 0) {
        const ni = cur - 1;
        if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 2; q[tail++] = ni; }
      }
      if (z + 1 < dz) {
        const ni = cur + strideZ;
        if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 2; q[tail++] = ni; }
      }
      if (z > 0) {
        const ni = cur - strideZ;
        if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 2; q[tail++] = ni; }
      }
      if (y + 1 < dy) {
        const ni = cur + strideY;
        if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 2; q[tail++] = ni; }
      }
      if (y > 0) {
        const ni = cur - strideY;
        if (!visited[ni] && isStructuralVoxel(grid[ni])) { visited[ni] = 2; q[tail++] = ni; }
      }
    }

    if (voxels.length > 0) {
      islands.push({
        voxels,
        indices: Int32Array.from(indices),
        count: voxels.length,
      });
    }
  }

  return islands;
}

// ---------- Phase 3: Binary Greedy Meshing + LOD + 1/8-Block Sub-Voxels + Mass-Conserving Collapse ----------
// Clean-room implementation inspired by MotorVoxel (Apache-2.0) and block-survival (MIT).

const _GM_FACES = [
  // [axisD, axisU, axisV, side, nx, ny, nz, flipU, flipV]
  // Outward CCW basis verified: uAxis × vAxis === normal
  [0, 2, 1,  1,  1,  0,  0, true,  false], // +X: u=-Z, v=+Y
  [0, 2, 1, -1, -1,  0,  0, false, false], // -X: u=+Z, v=+Y
  [1, 0, 2,  1,  0,  1,  0, false, true ], // +Y: u=+X, v=-Z
  [1, 0, 2, -1,  0, -1,  0, false, false], // -Y: u=+X, v=+Z
  [2, 0, 1,  1,  0,  0,  1, false, false], // +Z: u=+X, v=+Y
  [2, 0, 1, -1,  0,  0, -1, true,  false], // -Z: u=-X, v=+Y
];

function _isTranslucentMat(m) {
  return m === 4 || m === 6 || m === 7 || m === 10;
}

/**
 * Bitmask face-culled 2D greedy rectangle mesher across all 6 faces with
 * baked 4-neighbor Voxel AO (with anisotropy diagonal flip) and optional
 * BFS emissive `lightGrid` illumination.
 */
export function greedyMeshBinary(grid, sx, sy, sz, opts = {}) {
  const dx = sx | 0;
  const dy = sy | 0;
  const dz = sz | 0;
  if (!grid || dx <= 0 || dy <= 0 || dz <= 0 || grid.length < dx * dy * dz) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Float32Array(0),
      uvs: new Float32Array(0),
      indices: new Uint32Array(0),
      quadCount: 0,
      naiveQuadCount: 0,
      reductionRatio: 0,
    };
  }

  const vs = Number.isFinite(opts.voxelSize) && opts.voxelSize > 0 ? opts.voxelSize : 1.0;
  const ox = Number.isFinite(opts.originX) ? opts.originX : 0;
  const oy = Number.isFinite(opts.originY) ? opts.originY : 0;
  const oz = Number.isFinite(opts.originZ) ? opts.originZ : 0;
  const wantTrans = !!opts.wantTranslucent;
  const biomeSoilRgb = Array.isArray(opts.biomeSoilRgb) ? opts.biomeSoilRgb : null;
  const lightGrid = opts.lightGrid && opts.lightGrid.length >= dx * dy * dz ? opts.lightGrid : null;

  const dims = [dx, dy, dz];
  const strideZ = dx;
  const strideY = dx * dz;
  const at = (x, y, z) =>
    x >= 0 && y >= 0 && z >= 0 && x < dx && y < dy && z < dz
      ? grid[y * strideY + z * strideZ + x]
      : 0;
  const lightAt = (x, y, z) => {
    if (!lightGrid) return 0;
    if (x < 0 || y < 0 || z < 0 || x >= dx || y >= dy || z >= dz) return 0;
    return lightGrid[y * strideY + z * strideZ + x] & 0x0f;
  };
  const aoLevelOf = (s1, s2, c) => (s1 && s2 ? 0 : 3 - (s1 ? 1 : 0) - (s2 ? 1 : 0) - (c ? 1 : 0));
  const aoScalarOf = (lvl) => (lvl === 0 ? 0.36 : lvl === 1 ? 0.58 : lvl === 2 ? 0.8 : 1.0);

  const pos = [];
  const norm = [];
  const col = [];
  const uvs = [];
  const idx = [];
  let naiveQuadCount = 0;
  let quadCount = 0;
  let vc = 0;

  const coord = [0, 0, 0];
  const uVec = [0, 0, 0];
  const vVec = [0, 0, 0];

  // Reusable per-slice 2D masks (max area across all 3 axes)
  const maxSliceArea = Math.max(dx * dy, dy * dz, dx * dz);
  const maskMat = new Uint8Array(maxSliceArea);
  const maskAo = new Uint8Array(maxSliceArea);
  const maskLight = new Uint16Array(maxSliceArea);

  // Reusable bitmask column buffers (1 bit per voxel along active axis)
  const maxAxisLen = Math.max(dx, dy, dz);
  const maxWords = (maxAxisLen + 31) >>> 5;
  const occSolidWords = new Uint32Array(maxWords);
  const occAnyWords = new Uint32Array(maxWords);

  for (let fi = 0; fi < 6; fi++) {
    const face = _GM_FACES[fi];
    const dAxis = face[0];
    const uAxis = face[1];
    const vAxis = face[2];
    const side = face[3];
    const nx = face[4];
    const ny = face[5];
    const nz = face[6];
    const flipU = face[7];
    const flipV = face[8];

    const dLen = dims[dAxis];
    const uLen = dims[uAxis];
    const vLen = dims[vAxis];
    const wordCount = (dLen + 31) >>> 5;

    uVec[0] = 0; uVec[1] = 0; uVec[2] = 0;
    vVec[0] = 0; vVec[1] = 0; vVec[2] = 0;
    uVec[uAxis] = flipU ? -1 : 1;
    vVec[vAxis] = flipV ? -1 : 1;

    // Precompute bitmask face visibility per slice using column bit operations
    const sliceVisible = new Uint8Array(dLen * uLen * vLen);
    for (let v = 0; v < vLen; v++) {
      const rv = flipV ? vLen - 1 - v : v;
      for (let u = 0; u < uLen; u++) {
        const ru = flipU ? uLen - 1 - u : u;
        coord[uAxis] = ru;
        coord[vAxis] = rv;
        for (let w = 0; w < wordCount; w++) {
          occSolidWords[w] = 0;
          occAnyWords[w] = 0;
        }
        for (let d = 0; d < dLen; d++) {
          coord[dAxis] = d;
          const m = grid[coord[1] * strideY + coord[2] * strideZ + coord[0]];
          if (m !== 0) {
            const wi = d >>> 5;
            const bi = 1 << (d & 31);
            occAnyWords[wi] |= bi;
            if (!_isTranslucentMat(m)) occSolidWords[wi] |= bi;
          }
        }
        const uvOff = v * uLen + u;
        for (let w = 0; w < wordCount; w++) {
          const anyW = occAnyWords[w];
          if (anyW === 0) continue;
          const solidW = occSolidWords[w];
          const srcW = wantTrans ? (anyW & ~solidW) : solidW;
          if (srcW === 0) continue;

          // Neighbor occupancy bitmask shifted along normal direction
          let nbrW;
          if (side > 0) {
            const nextAny = w + 1 < wordCount ? occAnyWords[w + 1] : 0;
            const nextSolid = w + 1 < wordCount ? occSolidWords[w + 1] : 0;
            const nextRef = wantTrans ? nextAny : nextSolid;
            const curRef = wantTrans ? anyW : solidW;
            nbrW = (curRef >>> 1) | ((nextRef & 1) << 31);
          } else {
            const prevAny = w > 0 ? occAnyWords[w - 1] : 0;
            const prevSolid = w > 0 ? occSolidWords[w - 1] : 0;
            const prevRef = wantTrans ? prevAny : prevSolid;
            const curRef = wantTrans ? anyW : solidW;
            nbrW = (curRef << 1) | (prevRef >>> 31);
          }

          let visBits = wantTrans ? srcW : (srcW & ~nbrW);
          while (visBits !== 0) {
            const bit = visBits & -visBits;
            const dLocal = 31 - Math.clz32(bit);
            const d = (w << 5) + dLocal;
            visBits ^= bit;
            if (d >= dLen) break;
            if (wantTrans) {
              coord[dAxis] = d;
              const m = grid[coord[1] * strideY + coord[2] * strideZ + coord[0]];
              const nd = d + side;
              coord[dAxis] = nd;
              const nm = nd >= 0 && nd < dLen ? grid[coord[1] * strideY + coord[2] * strideZ + coord[0]] : 0;
              if (nm !== 0 && (nm === m || !_isTranslucentMat(nm))) continue;
            }
            sliceVisible[d * (uLen * vLen) + uvOff] = 1;
          }
        }
      }
    }

    // Build 2D mask per slice and run greedy rectangle merging
    const sliceStride = uLen * vLen;
    for (let d = 0; d < dLen; d++) {
      const sOff = d * sliceStride;
      let anyInSlice = false;
      for (let i = 0; i < sliceStride; i++) {
        maskMat[i] = 0;
      }

      for (let v = 0; v < vLen; v++) {
        const rv = flipV ? vLen - 1 - v : v;
        for (let u = 0; u < uLen; u++) {
          const cellIdx = v * uLen + u;
          if (!sliceVisible[sOff + cellIdx]) continue;

          const ru = flipU ? uLen - 1 - u : u;
          coord[dAxis] = d;
          coord[uAxis] = ru;
          coord[vAxis] = rv;
          const x = coord[0];
          const y = coord[1];
          const z = coord[2];
          const m = grid[y * strideY + z * strideZ + x];
          if (!m) continue;

          const bx = x + nx;
          const by = y + ny;
          const bz = z + nz;

          let aoPack = 0xff; // [3, 3, 3, 3]
          if (!wantTrans) {
            const occ = (du, dv) =>
              isAoOccluder(at(
                bx + uVec[0] * du + vVec[0] * dv,
                by + uVec[1] * du + vVec[1] * dv,
                bz + uVec[2] * du + vVec[2] * dv,
              ));
            const ao0 = aoLevelOf(occ(-1, 0), occ(0, -1), occ(-1, -1));
            const ao1 = aoLevelOf(occ(1, 0), occ(0, -1), occ(1, -1));
            const ao2 = aoLevelOf(occ(1, 0), occ(0, 1), occ(1, 1));
            const ao3 = aoLevelOf(occ(-1, 0), occ(0, 1), occ(-1, 1));
            aoPack = ao0 | (ao1 << 2) | (ao2 << 4) | (ao3 << 6);
          }

          let lPack = 0;
          if (lightGrid) {
            const lv = (du, dv) => {
              let sum = 0;
              let cnt = 0;
              let peak = 0;
              for (let ov = 0; ov <= 1; ov++) {
                const sv = dv === -1 ? -1 + ov : ov;
                for (let ou = 0; ou <= 1; ou++) {
                  const su = du === -1 ? -1 + ou : ou;
                  const l = lightAt(
                    bx + uVec[0] * su + vVec[0] * sv,
                    by + uVec[1] * su + vVec[1] * sv,
                    bz + uVec[2] * su + vVec[2] * sv,
                  );
                  if (l > 0) {
                    sum += l;
                    if (l > peak) peak = l;
                    cnt++;
                  }
                }
              }
              return cnt === 0 ? 0 : Math.min(15, Math.round((sum / cnt) * 0.45 + peak * 0.55));
            };
            lPack = lv(-1, -1) | (lv(1, -1) << 4) | (lv(1, 1) << 8) | (lv(-1, 1) << 12);
          }

          maskMat[cellIdx] = m;
          maskAo[cellIdx] = aoPack;
          maskLight[cellIdx] = lPack;
          naiveQuadCount++;
          anyInSlice = true;
        }
      }

      if (!anyInSlice) continue;

      for (let v = 0; v < vLen; v++) {
        for (let u = 0; u < uLen; ) {
          const startIdx = v * uLen + u;
          const m = maskMat[startIdx];
          if (m === 0) {
            u++;
            continue;
          }
          const aoP = maskAo[startIdx];
          const lP = maskLight[startIdx];

          let w = 1;
          while (
            u + w < uLen &&
            maskMat[startIdx + w] === m &&
            maskAo[startIdx + w] === aoP &&
            maskLight[startIdx + w] === lP
          ) {
            w++;
          }

          let h = 1;
          let done = false;
          while (v + h < vLen) {
            const rowOff = (v + h) * uLen + u;
            for (let k = 0; k < w; k++) {
              const ci = rowOff + k;
              if (maskMat[ci] !== m || maskAo[ci] !== aoP || maskLight[ci] !== lP) {
                done = true;
                break;
              }
            }
            if (done) break;
            h++;
          }

          // Clear merged rectangle
          for (let rv = 0; rv < h; rv++) {
            const rowOff = (v + rv) * uLen + u;
            for (let ru = 0; ru < w; ru++) {
              maskMat[rowOff + ru] = 0;
            }
          }

          // Corner 0 world grid coordinate matching verified outward CCW face basis
          const base = [0, 0, 0];
          base[dAxis] = d + (side > 0 ? 1 : 0);
          base[uAxis] = flipU ? uLen - u : u;
          base[vAxis] = flipV ? vLen - v : v;

          const p0x = ox + base[0] * vs;
          const p0y = oy + base[1] * vs;
          const p0z = oz + base[2] * vs;

          const ux = uVec[0] * w * vs;
          const uy = uVec[1] * w * vs;
          const uz = uVec[2] * w * vs;

          const vx = vVec[0] * h * vs;
          const vy = vVec[1] * h * vs;
          const vz = vVec[2] * h * vs;

          pos.push(
            p0x, p0y, p0z,
            p0x + ux, p0y + uy, p0z + uz,
            p0x + ux + vx, p0y + uy + vy, p0z + uz + vz,
            p0x + vx, p0y + vy, p0z + vz,
          );
          for (let k = 0; k < 4; k++) norm.push(nx, ny, nz);
          uvs.push(0, 0, w, 0, w, h, 0, h);

          const ao0 = aoScalarOf(aoP & 3);
          const ao1 = aoScalarOf((aoP >> 2) & 3);
          const ao2 = aoScalarOf((aoP >> 4) & 3);
          const ao3 = aoScalarOf((aoP >> 6) & 3);
          const aoArr = [ao0, ao1, ao2, ao3];

          const def = VOXEL_MATS[m] || VOXEL_MATS[1];
          const rgb = m === 2 && biomeSoilRgb ? biomeSoilRgb : def.rgb;
          for (let k = 0; k < 4; k++) {
            const ao = aoArr[k];
            const shade = def.emit > 0.5 ? 0.55 + 0.45 * ao : ao;
            let r = rgb[0] * shade;
            let g = rgb[1] * shade;
            let b = rgb[2] * shade;
            if (lightGrid && def.emit <= 0.5) {
              const lv = ((lP >> (k * 4)) & 0x0f) / 15.0;
              if (lv > 0) {
                r = Math.min(1.0, r + lv * 0.32);
                g = Math.min(1.0, g + lv * 0.21);
                b = Math.min(1.0, b + lv * 0.12);
              }
            }
            col.push(r, g, b);
          }

          // Anisotropy-free AO diagonal flip
          if (ao0 + ao2 < ao1 + ao3) {
            idx.push(vc + 1, vc + 2, vc + 3, vc + 1, vc + 3, vc);
          } else {
            idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
          }
          vc += 4;
          quadCount++;
          u += w;
        }
      }
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    colors: new Float32Array(col),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(idx),
    quadCount,
    naiveQuadCount,
    reductionRatio: naiveQuadCount > 0 ? (naiveQuadCount - quadCount) / naiveQuadCount : 0,
  };
}

/**
 * Downsamples a voxel grid by integer `factor` (e.g. 2 or 4 for LOD rings)
 * choosing the majority non-air material inside each cell block.
 */
export function downsampleVoxelGrid(grid, sx, sy, sz, factor = 2) {
  const dx = sx | 0;
  const dy = sy | 0;
  const dz = sz | 0;
  const f = Math.max(1, factor | 0);
  const ox = Math.max(1, Math.ceil(dx / f));
  const oy = Math.max(1, Math.ceil(dy / f));
  const oz = Math.max(1, Math.ceil(dz / f));
  const out = new Uint8Array(ox * oy * oz);
  if (!grid || dx <= 0 || dy <= 0 || dz <= 0 || grid.length < dx * dy * dz) {
    return { data: out, sx: ox, sy: oy, sz: oz, factor: f, nonAirCount: 0 };
  }

  const strideZ = dx;
  const strideY = dx * dz;
  const outStrideZ = ox;
  const outStrideY = ox * oz;
  const counts = new Uint16Array(256);
  const touched = [];
  let nonAirCount = 0;

  for (let by = 0; by < oy; by++) {
    const y0 = by * f;
    const y1 = Math.min(dy, y0 + f);
    for (let bz = 0; bz < oz; bz++) {
      const z0 = bz * f;
      const z1 = Math.min(dz, z0 + f);
      for (let bx = 0; bx < ox; bx++) {
        const x0 = bx * f;
        const x1 = Math.min(dx, x0 + f);
        touched.length = 0;

        for (let y = y0; y < y1; y++) {
          const yOff = y * strideY;
          for (let z = z0; z < z1; z++) {
            const zOff = yOff + z * strideZ;
            for (let x = x0; x < x1; x++) {
              const m = grid[zOff + x];
              if (m === 0) continue;
              if (counts[m] === 0) touched.push(m);
              counts[m]++;
            }
          }
        }

        let bestMat = 0;
        let bestCnt = 0;
        for (let i = 0; i < touched.length; i++) {
          const m = touched[i];
          const c = counts[m];
          if (c > bestCnt || (c === bestCnt && m < bestMat)) {
            bestCnt = c;
            bestMat = m;
          }
          counts[m] = 0;
        }
        out[by * outStrideY + bz * outStrideZ + bx] = bestMat;
        if (bestMat !== 0) nonAirCount++;
      }
    }
  }

  return { data: out, sx: ox, sy: oy, sz: oz, factor: f, nonAirCount };
}

/**
 * 1/8-block (2×2×2) sub-voxel carving mask stored as a single uint8 bitmask per voxel cell.
 * Untouched cells have mask 0xFF (all 8 sub-voxels solid). `count()` returns total carved sub-voxels.
 */
export class SubVoxelGrid {
  constructor(sx = 32, sy = 32, sz = 32) {
    this.sx = Math.max(1, sx | 0);
    this.sy = Math.max(1, sy | 0);
    this.sz = Math.max(1, sz | 0);
    this.strideZ = this.sx;
    this.strideY = this.sx * this.sz;
    this.masks = new Uint8Array(this.sx * this.sy * this.sz);
    this.masks.fill(0xff);
    this._carvedCount = 0;
  }

  _inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  _idx(x, y, z) {
    return y * this.strideY + z * this.strideZ + x;
  }

  _bit(subX, subY, subZ) {
    if (subY === undefined && subZ === undefined) {
      return 1 << (subX & 7);
    }
    return 1 << (((subY & 1) << 2) | ((subZ & 1) << 1) | (subX & 1));
  }

  carve(x, y, z, subX = 0, subY = undefined, subZ = undefined) {
    const ix = x | 0;
    const iy = y | 0;
    const iz = z | 0;
    if (!this._inBounds(ix, iy, iz)) return 0;
    const idx = this._idx(ix, iy, iz);
    const bit = this._bit(subX | 0, subY, subZ);
    const prev = this.masks[idx];
    const next = prev & (~bit & 0xff);
    if (next !== prev) {
      this.masks[idx] = next;
      this._carvedCount++;
    }
    return next;
  }

  restore(x, y, z, subX = 0, subY = undefined, subZ = undefined) {
    const ix = x | 0;
    const iy = y | 0;
    const iz = z | 0;
    if (!this._inBounds(ix, iy, iz)) return 0;
    const idx = this._idx(ix, iy, iz);
    const bit = this._bit(subX | 0, subY, subZ);
    const prev = this.masks[idx];
    const next = (prev | bit) & 0xff;
    if (next !== prev) {
      this.masks[idx] = next;
      this._carvedCount = Math.max(0, this._carvedCount - 1);
    }
    return next;
  }

  getMask(x, y, z) {
    const ix = x | 0;
    const iy = y | 0;
    const iz = z | 0;
    if (!this._inBounds(ix, iy, iz)) return 0;
    return this.masks[this._idx(ix, iy, iz)];
  }

  count() {
    return this._carvedCount;
  }

  clear() {
    this.masks.fill(0xff);
    this._carvedCount = 0;
  }
}

/**
 * Settles unsupported non-air voxels downward along Y in each column with
 * exact mass conservation (`beforeCount === afterCount`) and material preservation.
 */
export function massConservingCollapse(grid, sx, sy, sz) {
  const dx = sx | 0;
  const dy = sy | 0;
  const dz = sz | 0;
  if (!grid || dx <= 0 || dy <= 0 || dz <= 0 || grid.length < dx * dy * dz) {
    return { moved: 0, beforeCount: 0, afterCount: 0 };
  }

  const strideZ = dx;
  const strideY = dx * dz;
  let beforeCount = 0;
  let afterCount = 0;
  let moved = 0;

  for (let z = 0; z < dz; z++) {
    const zOff = z * strideZ;
    for (let x = 0; x < dx; x++) {
      let writeY = 0;
      for (let y = 0; y < dy; y++) {
        const idx = y * strideY + zOff + x;
        const m = grid[idx];
        if (m !== 0) {
          beforeCount++;
          if (y !== writeY) {
            grid[writeY * strideY + zOff + x] = m;
            grid[idx] = 0;
            moved++;
          }
          writeY++;
          afterCount++;
        }
      }
    }
  }

  return { moved, beforeCount, afterCount };
}

export function markovGenerateJsFallback(sx, sy, sz, seed = 1337, style = 0, steps = 320) {
  const out = new Uint8Array(sx * sy * sz);
  const idxOf = (x, y, z) => (y * sz + z) * sx + x;
  let rng = xorshift32((seed ^ 0x51f01234) >>> 0);
  let placed = 0;
  const cx = sx >> 1;
  const cz = sz >> 1;

  if (style === 0) {
    for (let z = 2; z < sz - 2; z++) {
      for (let x = 2; x < sx - 2; x++) {
        out[idxOf(x, 0, z)] = 8;
        out[idxOf(x, 1, z)] = (x + z) & 1 ? 8 : 1;
        placed += 2;
      }
    }
    const maxH = Math.max(6, sy - 4);
    for (let z = 4; z < sz - 4; z += 6) {
      for (let x = 4; x < sx - 4; x += 6) {
        const isEdge = x <= 6 || x + 6 >= sx || z <= 6 || z + 6 >= sz;
        if (!isEdge && (x + z) % 12 !== 0) continue;
        for (let y = 2; y < maxH; y++) {
          out[idxOf(x, y, z)] = y % 5 === 0 ? 9 : 8;
          placed++;
        }
      }
    }
    const archY = Math.max(2, maxH - 2);
    for (let z = 4; z < sz - 4; z++) {
      for (let x = 4; x < sx - 4; x++) {
        const dx = Math.abs(x - cx);
        const dz = Math.abs(z - cz);
        if (dx === 0 || dz === 0 || x % 6 === 4 || z % 6 === 4) {
          const rise = Math.min(3, Math.min(dx, dz) >> 1);
          const y = Math.min(sy - 1, archY + rise);
          out[idxOf(x, y, z)] = 1;
          placed++;
        } else if (dx + dz <= 5 && archY > 4) {
          out[idxOf(x, archY, z)] = 10;
          placed++;
        }
      }
    }
    for (let y = 2; y < Math.min(sy, (maxH >> 1) + 3); y++) {
      out[idxOf(cx, y, cz)] = y & 1 ? 13 : 9;
      placed++;
    }
  } else if (style === 1) {
    const waterY = Math.max(3, sy >> 2);
    for (let z = 1; z < sz - 1; z++) {
      for (let x = 1; x < sx - 1; x++) {
        const fx = (x / sx) * Math.PI * 2;
        const fz = (z / sz) * Math.PI * 2;
        const dx = (x - cx) / (sx * 0.46);
        const dz = (z - cz) / (sz * 0.46);
        const edge = 1 - (dx * dx + dz * dz);
        if (edge <= 0) continue;
        const wave = Math.sin(fx * 1.7 + seed * 0.13) * 0.5 + Math.cos(fz * 2.1 - seed * 0.07) * 0.5;
        const h = Math.max(1, Math.min(sy - 3, Math.floor(edge * sy * 0.42 + wave * 3.2 + 2)));
        for (let y = 0; y < h; y++) {
          const mat = y + 1 === h ? (h <= waterY + 1 ? 3 : h > (sy * 2) / 5 ? 1 : 2) : 1;
          out[idxOf(x, y, z)] = mat;
          placed++;
        }
        for (let y = h; y <= waterY; y++) {
          out[idxOf(x, y, z)] = 4;
          placed++;
        }
      }
    }
  } else {
    const walkers = [];
    const count = Math.max(40, Math.min(1200, steps | 0));
    for (let w = 0; w < 8; w++) {
      rng = xorshift32(rng);
      walkers.push([
        Math.max(2, rng % Math.max(3, sx - 4)),
        1,
        Math.max(2, (rng >>> 8) % Math.max(3, sz - 4)),
      ]);
    }
    for (let s = 0; s < count; s++) {
      for (let w = 0; w < 8; w++) {
        let [wx, wy, wz] = walkers[w];
        const mat = style === 2 ? [10, 12, 14, 9][w & 3] : w & 1 ? 13 : 9;
        const ii = idxOf(wx, wy, wz);
        if (out[ii] === 0) {
          out[ii] = mat;
          placed++;
        }
        rng = xorshift32(rng);
        const dir = rng % 7;
        if (dir === 0 && wx + 2 < sx) wx++;
        else if (dir === 1 && wx > 1) wx--;
        else if (dir === 2 && wz + 2 < sz) wz++;
        else if (dir === 3 && wz > 1) wz--;
        else if ((dir === 4 || dir === 5) && wy + 2 < sy) wy++;
        else if (wy > 1) wy--;
        walkers[w] = [wx, wy, wz];
      }
    }
  }
  return { data: out, placed };
}

export function aabbSweepJsFallback(grid, sx, sy, sz, vs, ox, oy, oz, px, py, pz, hx, hy, hz, dx, dy, dz) {
  const inv = 1 / vs;
  const collides = (cx, cy, cz) => {
    const minX = Math.floor((cx - hx - ox) * inv);
    const maxX = Math.floor((cx + hx - ox) * inv);
    const minY = Math.floor((cy - hy - oy) * inv);
    const maxY = Math.floor((cy + hy - oy) * inv);
    const minZ = Math.floor((cz - hz - oz) * inv);
    const maxZ = Math.floor((cz + hz - oz) * inv);
    if (maxX < 0 || maxY < 0 || maxZ < 0 || minX >= sx || minY >= sy || minZ >= sz) return 0;
    const x0 = Math.max(0, minX);
    const x1 = Math.min(sx - 1, maxX);
    const y0 = Math.max(0, minY);
    const y1 = Math.min(sy - 1, maxY);
    const z0 = Math.max(0, minZ);
    const z1 = Math.min(sz - 1, maxZ);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const m = grid[(y * sz + z) * sx + x];
          if (isSolidCollision(m)) return m;
        }
      }
    }
    return 0;
  };

  let x = px;
  let y = py;
  let z = pz;
  let hitX = 0;
  let hitY = 0;
  let hitZ = 0;
  let grounded = false;
  let hitMat = 0;

  if (dx !== 0) {
    const nx = x + dx;
    const cm = collides(nx, y, z);
    if (cm === 0) x = nx;
    else if (collides(nx, y + vs * 1.05, z) === 0) {
      x = nx;
      y += vs * 1.05;
    } else {
      hitX = dx > 0 ? 1 : -1;
      hitMat = cm;
    }
  }
  if (dz !== 0) {
    const nz = z + dz;
    const cm = collides(x, y, nz);
    if (cm === 0) z = nz;
    else if (collides(x, y + vs * 1.05, nz) === 0) {
      z = nz;
      y += vs * 1.05;
    } else {
      hitZ = dz > 0 ? 1 : -1;
      hitMat = cm;
    }
  }
  if (dy !== 0) {
    const ny = y + dy;
    const cm = collides(x, ny, z);
    if (cm === 0) y = ny;
    else {
      hitY = dy > 0 ? 1 : -1;
      if (dy < 0) grounded = true;
      hitMat = cm;
    }
  }
  return { hit: hitMat !== 0, x, y, z, hitX, hitY, hitZ, grounded, hitMat };
}

function decodeBase64ToBytes(b64) {
  if (typeof b64 !== "string" || b64.length < 32) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

// ---------- Rust->WASM Kernel Wrapper + Inline Blob Web Worker Pool ----------
export class VoxelWasmKernel {
  constructor() {
    this.ready = false;
    this.wasm = null;
    this.wasmBytes = null;
    this._loadPromise = null;
    this._worker = null;
    this._workerReqId = 1;
    this._workerPending = new Map();
    this.backend = "js-fallback";
  }

  async ensureReady(wasmUrl = "./wasm/voxel-core.wasm") {
    if (this.wasm) return true;
    if (this._loadPromise) return this._loadPromise;
    this._loadPromise = (async () => {
      try {
        let bytes = null;

        // 1. Direct global embedded base64
        if (typeof globalThis.__EDEN_VOXEL_WASM_B64__ === "string" && globalThis.__EDEN_VOXEL_WASM_B64__.length > 32) {
          bytes = decodeBase64ToBytes(globalThis.__EDEN_VOXEL_WASM_B64__);
        }

        // 2. Parent window embedded base64 (for standalone srcdoc offline bundle)
        if (!bytes && typeof window !== "undefined") {
          try {
            const pB64 = window.parent && window.parent !== window ? window.parent.__EDEN_VOXEL_WASM_B64__ : null;
            if (typeof pB64 === "string" && pB64.length > 32) {
              bytes = decodeBase64ToBytes(pB64);
            }
          } catch {}
        }

        // 3 & 4. Fetch candidates: ./wasm/voxel-core.wasm, import.meta.url relative, ../wasm/voxel-core.wasm
        if (!bytes && typeof fetch === "function") {
          const urls = [];
          if (wasmUrl) urls.push(wasmUrl);
          if (wasmUrl !== "./wasm/voxel-core.wasm") urls.push("./wasm/voxel-core.wasm");
          try {
            if (typeof import.meta?.url === "string" && /^https?:/.test(import.meta.url)) {
              const relUrl = new URL("../../wasm/voxel-core.wasm", import.meta.url).href;
              if (!urls.includes(relUrl)) urls.push(relUrl);
            }
          } catch {}
          if (!urls.includes("../wasm/voxel-core.wasm")) urls.push("../wasm/voxel-core.wasm");

          for (const url of urls) {
            try {
              const res = await fetch(url, { cache: "force-cache" });
              if (res && res.ok) {
                const ab = await res.arrayBuffer();
                if (ab && ab.byteLength > 64) {
                  const arr = new Uint8Array(ab);
                  // Validate WebAssembly magic "\0asm" so an HTML 404 fallback page never fails instantiate noisily
                  if (arr[0] === 0x00 && arr[1] === 0x61 && arr[2] === 0x73 && arr[3] === 0x6d) {
                    bytes = arr;
                    break;
                  }
                }
              }
            } catch {}
          }
        }

        if (bytes && bytes.byteLength > 64) {
          this.wasmBytes = bytes;
          const { instance } = await WebAssembly.instantiate(bytes);
          this.wasm = instance.exports;
          this.ready = true;
          this.backend = "rust-wasm";
          this._spawnWorker(bytes);
          return true;
        }
      } catch (err) {
        console.warn("[Portals VoxelWasmKernel] Fallback to JS:", err?.message || err);
      }
      this.ready = true;
      this.backend = "js-fallback";
      return false;
    })();
    return this._loadPromise;
  }

  _spawnWorker(bytes) {
    if (typeof Worker === "undefined" || typeof Blob === "undefined") return;
    try {
      const src = `
        let w = null;
        self.onmessage = async (ev) => {
          const m = ev.data;
          if (m.type === "init") {
            const { instance } = await WebAssembly.instantiate(m.bytes);
            w = instance.exports;
            self.postMessage({ type: "ready" });
            return;
          }
          if (!w) { self.postMessage({ id: m.id, err: "not-ready" }); return; }
          if (m.type === "mesh") {
            const mem = w.memory.buffer;
            new Uint8Array(mem, w.get_chunk_in_ptr(), 5832).set(m.padded);
            const idxCnt = w.greedy_mesh_chunk(m.vs, m.ox, m.oy, m.oz, m.trans ? 1 : 0);
            const vCnt = w.get_last_vert_count();
            const pos = new Float32Array(mem, w.get_mesh_pos_ptr(), vCnt * 3).slice();
            const norm = new Float32Array(mem, w.get_mesh_norm_ptr(), vCnt * 3).slice();
            const uv = new Float32Array(mem, w.get_mesh_uv_ptr(), vCnt * 2).slice();
            const attr = new Float32Array(mem, w.get_mesh_attr_ptr(), vCnt * 2).slice();
            const idx = new Uint32Array(mem, w.get_mesh_idx_ptr(), idxCnt).slice();
            self.postMessage(
              { id: m.id, vCnt, idxCnt, pos, norm, uv, attr, idx },
              [pos.buffer, norm.buffer, uv.buffer, attr.buffer, idx.buffer],
            );
          } else if (m.type === "sim") {
            const mem = w.memory.buffer;
            const len = m.sx * m.sy * m.sz;
            const simView = new Uint8Array(mem, w.get_sim_a_ptr(), len);
            simView.set(m.grid);
            const changed = w.step_ca_sand(m.sx, m.sy, m.sz, m.tick, m.caMode, m.audioEnergy);
            const reactions = w.get_last_reaction_count();
            const out = simView.slice();
            self.postMessage({ id: m.id, changed, reactions, grid: out }, [out.buffer]);
          }
        };
      `;
      const blob = new Blob([src], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = (ev) => {
        const d = ev.data;
        if (d.type === "ready") {
          this.backend = "rust-wasm-worker";
          return;
        }
        const cb = this._workerPending.get(d.id);
        if (cb) {
          this._workerPending.delete(d.id);
          cb(d);
        }
      };
      worker.postMessage({ type: "init", bytes: bytes.slice() });
      this._worker = worker;
    } catch {}
  }

  greedyMeshSync(padded18, voxelSize = 0.25, ox = 0, oy = 0, oz = 0, translucent = false) {
    if (this.wasm) {
      const mem = this.wasm.memory.buffer;
      new Uint8Array(mem, this.wasm.get_chunk_in_ptr(), 5832).set(padded18);
      const idxCnt = this.wasm.greedy_mesh_chunk(voxelSize, ox, oy, oz, translucent ? 1 : 0);
      const vCnt = this.wasm.get_last_vert_count();
      if (vCnt === 0 || idxCnt === 0) return null;
      return {
        vCnt,
        idxCnt,
        pos: new Float32Array(mem, this.wasm.get_mesh_pos_ptr(), vCnt * 3).slice(),
        norm: new Float32Array(mem, this.wasm.get_mesh_norm_ptr(), vCnt * 3).slice(),
        uv: new Float32Array(mem, this.wasm.get_mesh_uv_ptr(), vCnt * 2).slice(),
        attr: new Float32Array(mem, this.wasm.get_mesh_attr_ptr(), vCnt * 2).slice(),
        idx: new Uint32Array(mem, this.wasm.get_mesh_idx_ptr(), idxCnt).slice(),
      };
    }
    return this._greedyMeshJsFallback(padded18, voxelSize, ox, oy, oz, translucent);
  }

  greedyMeshAsync(padded18, voxelSize = 0.25, ox = 0, oy = 0, oz = 0, translucent = false) {
    if (this._worker && this.backend === "rust-wasm-worker") {
      return new Promise((resolve) => {
        const id = this._workerReqId++;
        this._workerPending.set(id, (d) => resolve(d.vCnt > 0 ? d : null));
        const copy = padded18.slice();
        this._worker.postMessage(
          { type: "mesh", id, padded: copy, vs: voxelSize, ox, oy, oz, trans: !!translucent },
          [copy.buffer],
        );
      });
    }
    return Promise.resolve(this.greedyMeshSync(padded18, voxelSize, ox, oy, oz, translucent));
  }

  stepCaSandSync(grid, sx, sy, sz, tick = 1, caMode = 0, audioEnergy = 0) {
    const len = sx * sy * sz;
    if (this.wasm && len <= 64 * 64 * 64) {
      const mem = this.wasm.memory.buffer;
      const view = new Uint8Array(mem, this.wasm.get_sim_a_ptr(), len);
      view.set(grid.subarray(0, len));
      const changed = this.wasm.step_ca_sand(sx, sy, sz, tick >>> 0, caMode >>> 0, Number(audioEnergy) || 0);
      const reactions = this.wasm.get_last_reaction_count();
      grid.set(view);
      return { changed, reactions };
    }
    return stepCaSandJsFallback(grid, sx, sy, sz, tick, caMode, audioEnergy);
  }

  markovGenerateSync(sx, sy, sz, seed = 1337, style = 0, steps = 320) {
    const len = sx * sy * sz;
    if (this.wasm && len <= 64 * 64 * 64) {
      const out = new Uint8Array(len);
      const placed = this.wasm.markov_generate(sx, sy, sz, seed >>> 0, style >>> 0, steps >>> 0);
      const view = new Uint8Array(this.wasm.memory.buffer, this.wasm.get_sim_a_ptr(), len);
      out.set(view);
      return { data: out, placed };
    }
    return markovGenerateJsFallback(sx, sy, sz, seed, style, steps);
  }

  aabbSweepSync(grid, sx, sy, sz, vs, ox, oy, oz, px, py, pz, hx, hy, hz, dx, dy, dz) {
    const len = sx * sy * sz;
    if (this.wasm && len <= 64 * 64 * 64) {
      const mem = this.wasm.memory.buffer;
      new Uint8Array(mem, this.wasm.get_sim_a_ptr(), len).set(grid.subarray(0, len));
      const hit = this.wasm.aabb_sweep(sx, sy, sz, vs, ox, oy, oz, px, py, pz, hx, hy, hz, dx, dy, dz);
      const o = new Float32Array(mem, this.wasm.get_aabb_out_ptr(), 8);
      return { hit: !!hit, x: o[0], y: o[1], z: o[2], hitX: o[3], hitY: o[4], hitZ: o[5], grounded: o[6] > 0.5, hitMat: o[7] | 0 };
    }
    return aabbSweepJsFallback(grid, sx, sy, sz, vs, ox, oy, oz, px, py, pz, hx, hy, hz, dx, dy, dz);
  }

  rleEncode(u8) {
    if (this.wasm && u8.length <= 64 * 64 * 64) {
      const mem = this.wasm.memory.buffer;
      new Uint8Array(mem, this.wasm.get_sim_a_ptr(), u8.length).set(u8);
      const outLen = this.wasm.rle_encode(u8.length);
      return new Uint8Array(mem, this.wasm.get_rle_buf_ptr(), outLen).slice();
    }
    const out = [];
    for (let i = 0; i < u8.length; ) {
      const v = u8[i];
      let run = 1;
      while (i + run < u8.length && run < 255 && u8[i + run] === v) run++;
      out.push(run, v);
      i += run;
    }
    return new Uint8Array(out);
  }

  rleDecode(rle, maxOut) {
    if (this.wasm && rle.length <= 524288 && maxOut <= 64 * 64 * 64) {
      const mem = this.wasm.memory.buffer;
      new Uint8Array(mem, this.wasm.get_rle_buf_ptr(), rle.length).set(rle);
      const outLen = this.wasm.rle_decode(rle.length, maxOut);
      return new Uint8Array(mem, this.wasm.get_sim_a_ptr(), outLen).slice();
    }
    const out = new Uint8Array(maxOut);
    let p = 0;
    for (let i = 0; i + 1 < rle.length && p < maxOut; i += 2) {
      const run = rle[i];
      const v = rle[i + 1];
      for (let k = 0; k < run && p < maxOut; k++) out[p++] = v;
    }
    return out;
  }

  // Pure-JS culled mesher with 4-level AO and verified outward CCW winding
  _greedyMeshJsFallback(p18, vs, ox, oy, oz, wantTrans) {
    const pos = [];
    const norm = [];
    const uv = [];
    const attr = [];
    const idx = [];
    const at = (x, y, z) =>
      x >= 0 && y >= 0 && z >= 0 && x < 18 && y < 18 && z < 18 ? p18[(y * 18 + z) * 18 + x] : 0;
    const isTr = (m) => m === 4 || m === 6 || m === 7 || m === 10;
    // Each face: [nx, ny, nz, uAxis, vAxis, 4 corners in outward CCW order]
    const dirs = [
      [1, 0, 0, [0, 0, -1], [0, 1, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]]],
      [-1, 0, 0, [0, 0, 1], [0, 1, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
      [0, 1, 0, [1, 0, 0], [0, 0, -1], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]],
      [0, -1, 0, [1, 0, 0], [0, 0, 1], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
      [0, 0, 1, [1, 0, 0], [0, 1, 0], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
      [0, 0, -1, [-1, 0, 0], [0, 1, 0], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
    ];
    let vc = 0;
    for (let y = 1; y <= 16; y++) {
      for (let z = 1; z <= 16; z++) {
        for (let x = 1; x <= 16; x++) {
          const m = at(x, y, z);
          if (!m) continue;
          if (wantTrans ? !isTr(m) : isTr(m)) continue;
          for (const [nx, ny, nz, uVec, vVec, q] of dirs) {
            const bx = x + nx;
            const by = y + ny;
            const bz = z + nz;
            const nm = at(bx, by, bz);
            if (wantTrans ? nm && (nm === m || !isTr(nm)) : nm && !isTr(nm)) continue;

            const occ = (du, dv) =>
              isAoOccluder(at(bx + uVec[0] * du + vVec[0] * dv, by + uVec[1] * du + vVec[1] * dv, bz + uVec[2] * du + vVec[2] * dv));
            const aos = wantTrans
              ? [1, 1, 1, 1]
              : [
                  calcAoVal(occ(-1, 0), occ(0, -1), occ(-1, -1)),
                  calcAoVal(occ(1, 0), occ(0, -1), occ(1, -1)),
                  calcAoVal(occ(1, 0), occ(0, 1), occ(1, 1)),
                  calcAoVal(occ(-1, 0), occ(0, 1), occ(-1, 1)),
                ];

            for (let k = 0; k < 4; k++) {
              pos.push(ox + (x - 1 + q[k][0]) * vs, oy + (y - 1 + q[k][1]) * vs, oz + (z - 1 + q[k][2]) * vs);
              norm.push(nx, ny, nz);
              uv.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0);
              attr.push(m, aos[k]);
            }
            if (aos[0] + aos[2] < aos[1] + aos[3]) {
              idx.push(vc + 1, vc + 2, vc + 3, vc + 1, vc + 3, vc);
            } else {
              idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
            }
            vc += 4;
          }
        }
      }
    }
    if (!vc) return null;
    return {
      vCnt: vc,
      idxCnt: idx.length,
      pos: new Float32Array(pos),
      norm: new Float32Array(norm),
      uv: new Float32Array(uv),
      attr: new Float32Array(attr),
      idx: new Uint32Array(idx),
    };
  }
}

// ---------- Shared 1x1 Black Dummy Texture (Prevents Unbound sampler2D Warnings) ----------
let _sharedDummyBlackTex = null;
export function getDummyBlackTexture() {
  if (!_sharedDummyBlackTex) {
    _sharedDummyBlackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
    _sharedDummyBlackTex.minFilter = THREE.NearestFilter;
    _sharedDummyBlackTex.magFilter = THREE.NearestFilter;
    _sharedDummyBlackTex.wrapS = THREE.ClampToEdgeWrapping;
    _sharedDummyBlackTex.wrapT = THREE.ClampToEdgeWrapping;
    _sharedDummyBlackTex.userData = { sharedVoxelTex: true };
    _sharedDummyBlackTex.needsUpdate = true;
  }
  return _sharedDummyBlackTex;
}

// ---------- High-Fidelity WebGL2 PBR + AO + Emissive + Hydra + Clipping + Fog Voxel Materials ----------
export function buildVoxelChunkGeometry(
  meshData,
  biomeSoilRgb = null,
  lightGrid = null,
  sx = 0,
  sy = 0,
  sz = 0,
  originX = 0,
  originY = 0,
  originZ = 0,
  voxelSize = 1.0,
) {
  if (!meshData || !meshData.vCnt) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(meshData.pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(meshData.norm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(meshData.uv, 2));
  const vCnt = meshData.vCnt;
  const col = new Float32Array(vCnt * 3);
  const emit = new Float32Array(vCnt);
  const hydraMask = new Float32Array(vCnt);

  const dx = sx | 0;
  const dy = sy | 0;
  const dz = sz | 0;
  const hasLight = lightGrid && dx > 0 && dy > 0 && dz > 0 && lightGrid.length >= dx * dy * dz;
  const invVs = Number.isFinite(voxelSize) && voxelSize > 1e-6 ? 1 / voxelSize : 1.0;
  const strideZ = dx;
  const strideY = dx * dz;
  const posArr = meshData.pos;
  const normArr = meshData.norm;

  const sampleLight = (px, py, pz, nx, ny, nz) => {
    const fx = (px - originX) * invVs + nx * 0.25;
    const fy = (py - originY) * invVs + ny * 0.25;
    const fz = (pz - originZ) * invVs + nz * 0.25;
    const ax = Math.max(0, Math.min(dx - 1, Math.floor(fx)));
    const ay = Math.max(0, Math.min(dy - 1, Math.floor(fy)));
    const az = Math.max(0, Math.min(dz - 1, Math.floor(fz)));

    // Smooth vertex light sampling across the 4 air-plane cells touching this corner
    let sum = 0;
    let cnt = 0;
    let peak = 0;
    const cx0 = Math.abs(nx) > 0.5 ? ax : Math.max(0, Math.min(dx - 1, Math.floor((px - originX) * invVs - 0.5)));
    const cx1 = Math.abs(nx) > 0.5 ? ax : Math.max(0, Math.min(dx - 1, Math.floor((px - originX) * invVs + 0.5)));
    const cy0 = Math.abs(ny) > 0.5 ? ay : Math.max(0, Math.min(dy - 1, Math.floor((py - originY) * invVs - 0.5)));
    const cy1 = Math.abs(ny) > 0.5 ? ay : Math.max(0, Math.min(dy - 1, Math.floor((py - originY) * invVs + 0.5)));
    const cz0 = Math.abs(nz) > 0.5 ? az : Math.max(0, Math.min(dz - 1, Math.floor((pz - originZ) * invVs - 0.5)));
    const cz1 = Math.abs(nz) > 0.5 ? az : Math.max(0, Math.min(dz - 1, Math.floor((pz - originZ) * invVs + 0.5)));

    for (let y = cy0; y <= cy1; y++) {
      const yOff = y * strideY;
      for (let z = cz0; z <= cz1; z++) {
        const zOff = yOff + z * strideZ;
        for (let x = cx0; x <= cx1; x++) {
          const lv = lightGrid[zOff + x];
          if (lv > 0) {
            sum += lv;
            if (lv > peak) peak = lv;
            cnt++;
          }
        }
      }
    }
    if (cnt === 0) return 0;
    return ((sum / cnt) * 0.45 + peak * 0.55) / 15.0;
  };

  for (let i = 0; i < vCnt; i++) {
    const matId = Math.round(meshData.attr[i * 2]);
    const ao = meshData.attr[i * 2 + 1];
    const def = VOXEL_MATS[matId] || VOXEL_MATS[1];
    const rgb = matId === 2 && biomeSoilRgb ? biomeSoilRgb : def.rgb;
    const shade = def.emit > 0.5 ? 0.55 + 0.45 * ao : ao;
    let r = rgb[0] * shade;
    let g = rgb[1] * shade;
    let b = rgb[2] * shade;
    if (hasLight && def.emit <= 0.5) {
      const pi = i * 3;
      const lv = sampleLight(
        posArr[pi],
        posArr[pi + 1],
        posArr[pi + 2],
        normArr[pi],
        normArr[pi + 1],
        normArr[pi + 2],
      );
      if (lv > 0) {
        r = Math.min(1.0, r + lv * 0.32);
        g = Math.min(1.0, g + lv * 0.21);
        b = Math.min(1.0, b + lv * 0.12);
      }
    }
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
    emit[i] = def.emit || 0;
    hydraMask[i] = matId === 13 ? 1.0 : 0.0;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aEmit", new THREE.BufferAttribute(emit, 1));
  geo.setAttribute("aHydra", new THREE.BufferAttribute(hydraMask, 1));
  geo.setIndex(new THREE.BufferAttribute(meshData.idx, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export function createVoxelSurfaceMaterial(translucent = false, hydraTex = null, opts = {}) {
  const dummyTex = getDummyBlackTexture();
  const sunDir = opts.sunDir instanceof THREE.Vector3
    ? opts.sunDir.clone().normalize()
    : new THREE.Vector3(0.58, 0.78, 0.34).normalize();
  const ambBottom = opts.ambientBottom instanceof THREE.Color
    ? opts.ambientBottom.clone()
    : new THREE.Color(0.14, 0.19, 0.28);
  const ambTop = opts.ambientTop instanceof THREE.Color
    ? opts.ambientTop.clone()
    : new THREE.Color(0.88, 0.94, 1.0);

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uSunDir: { value: sunDir },
      uAmbBottom: { value: ambBottom },
      uAmbTop: { value: ambTop },
      uEmissiveScale: { value: Number.isFinite(opts.emissiveScale) ? opts.emissiveScale : 0.78 },
      uHydraTex: { value: hydraTex || dummyTex },
      uHasHydra: { value: hydraTex ? 1.0 : 0.0 },
      uTrans: { value: translucent ? 1.0 : 0.0 },
    },
  ]);

  // Note: DO NOT set vertexColors: true when declaring attribute vec3 color manually in r170!
  const mat = new THREE.ShaderMaterial({
    uniforms,
    clipping: true,
    fog: true,
    transparent: !!translucent,
    depthWrite: !translucent,
    side: translucent ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: `
      attribute vec3 color;
      attribute float aEmit;
      attribute float aHydra;
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vEmit;
      varying float vHydra;
      #include <clipping_planes_pars_vertex>
      #include <fog_pars_vertex>
      void main() {
        vColor = color;
        vUv = uv;
        vEmit = aEmit;
        vHydra = aHydra;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform vec3 uSunDir;
      uniform vec3 uAmbBottom;
      uniform vec3 uAmbTop;
      uniform float uEmissiveScale;
      uniform sampler2D uHydraTex;
      uniform float uHasHydra;
      uniform float uTrans;
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vEmit;
      varying float vHydra;
      #include <clipping_planes_pars_fragment>
      #include <fog_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float ndl = max(0.0, dot(N, L));
        float wrap = max(0.0, dot(N, L) * 0.55 + 0.45);
        vec3 H = normalize(L + V);
        float spec = pow(max(0.0, dot(N, H)), 28.0);
        float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);

        // Micro-voxel bevel edge crispness along greedy tiled UV
        vec2 f = fract(vUv);
        float edge = smoothstep(0.0, 0.08, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
        vec3 base = vColor * (0.86 + 0.14 * edge);

        // Live Hydra o0 texture projection on Hydra Shader Blocks (ID 13)
        if (vHydra > 0.5 && uHasHydra > 0.5) {
          vec2 huv = fract(vUv * 0.25 + vec2(uTime * 0.04, 0.0));
          vec3 hcol = texture2D(uHydraTex, huv).rgb;
          base = mix(base, hcol * 1.25, 0.84);
        }

        vec3 hemi = mix(uAmbBottom, uAmbTop, N.y * 0.5 + 0.5);
        vec3 lit = base * (hemi * 0.50 + vec3(1.05, 0.99, 0.90) * (ndl * 0.72 + wrap * 0.24));
        lit += vec3(0.32, 0.42, 0.52) * spec * (uTrans > 0.5 ? 0.95 : 0.26);
        lit += vec3(0.20, 0.75, 0.95) * fres * (uTrans > 0.5 ? 0.65 : 0.12);

        // Audio-reactive emissive glow (Lava, Fire, Biolum, Hydra, Plasma)
        if (vEmit > 0.05) {
          float pulse = 1.0 + uAudio * 0.55 + 0.12 * sin(uTime * 4.2 + vWorldPos.x * 2.0 + vWorldPos.z * 2.0);
          lit += base * vEmit * uEmissiveScale * pulse;
        }

        lit = clamp(lit, vec3(0.0), vec3(24.0));
        float alpha = uTrans > 0.5 ? clamp(0.56 + fres * 0.34, 0.38, 0.92) : 1.0;
        gl_FragColor = vec4(lit, alpha);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return { mat, uniforms };
}

// ---------- Procedural Voxel Audio Synthesizer ----------
export class VoxelAudioSynth {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }
  _ctx() {
    if (!this.enabled || typeof window === "undefined") return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }
  play(kind = "build") {
    const c = this._ctx();
    if (!c) return;
    const now = c.currentTime;
    try {
      const osc = c.createOscillator();
      const g = c.createGain();
      if (kind === "crater" || kind === "plasma") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(kind === "plasma" ? 190 : 125, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.32);
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      } else if (kind === "shatter") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(980, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.18);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      } else if (kind === "hiss") {
        osc.type = "square";
        osc.frequency.setValueAtTime(1400, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.12);
        g.gain.setValueAtTime(0.06, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      } else if (kind === "stamp") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(440, now + 0.14);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(680, now + 0.06);
        g.gain.setValueAtTime(0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      }
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    } catch {}
  }
}

let _sharedKernel = null;
let _sharedStorage = null;
let _sharedAudio = null;

export function getSharedVoxelKernel() {
  if (!_sharedKernel) _sharedKernel = new VoxelWasmKernel();
  return _sharedKernel;
}

export function getSharedVoxelStorage() {
  if (!_sharedStorage) _sharedStorage = new VoxelStorageManager();
  return _sharedStorage;
}

export function getSharedVoxelAudio() {
  if (!_sharedAudio) _sharedAudio = new VoxelAudioSynth();
  return _sharedAudio;
}
