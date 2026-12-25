/**
 * Lean, zero-texture MIT-licensed parametric recursive tree generator for
 * EDEN // HYDRA (WebGPU / WebGL2 / Quest 3 / Mobile).
 *
 * Clean-room implementation inspired by dgreenheck/ez-tree's parametric
 * branching model (levels, children, taper, gnarliness, twist, force, leaf
 * clusters) without importing the ~3.97 MB embedded base64 bark/leaf textures
 * bundled inside `@dgreenheck/ez-tree/build/ez-tree.es.js`.
 *
 * Output geometries match `createSurfaceInstancedMaterial`:
 * - Non-indexed `THREE.BufferGeometry` from `three/webgpu`
 * - Attributes: `position` (vec3), `normal` (vec3), `color` (vec3), `aCanopy` (float)
 * - Normalized height ~1.25 units, rooted at `y = 0`, strictly finite bounds
 * - Closed outward-winding facets (solid under FrontSide and DoubleSide)
 * - Lean triangle budget: <= 900 tris/tree (typically 480–700 tris)
 */

import * as THREE from 'three/webgpu';

const TARGET_TREE_HEIGHT = 1.25;
const MAX_TREE_TRIANGLES = 900;
const EPS = 1e-6;
const TWO_PI = Math.PI * 2;

const SUPPORTED_KINDS = Object.freeze(['rainforest', 'oak', 'pine', 'savanna']);

/**
 * Archetype parameters structured around recursive branching concepts:
 * levels, per-level length/radius/taper/gnarliness/twist/sections/segments/
 * children/angle/start, gravitropic force, and vertex-colored foliage clusters.
 */
const ARCHETYPES = Object.freeze({
  rainforest: Object.freeze({
    id: 'rainforest',
    barkBase: [0.34, 0.24, 0.16],
    barkTip: [0.46, 0.34, 0.22],
    leafShade: [0.1, 0.34, 0.16],
    leafMid: [0.17, 0.56, 0.22],
    leafSun: [0.38, 0.78, 0.24],
    buttresses: 3,
    force: { x: 0, y: 0.16, z: 0 },
    levels: [
      { length: 2.35, radius: 0.22, taper: 0.58, sections: 5, segments: 6, gnarliness: 0.14, twist: 0.18, children: 4, startMin: 0.62, startMax: 0.96, angleMin: 0.62, angleMax: 1.05 },
      { length: 1.18, radius: 0.095, taper: 0.62, sections: 3, segments: 4, gnarliness: 0.26, twist: 0.22, children: 2, startMin: 0.52, startMax: 0.98, angleMin: 0.42, angleMax: 0.85 },
      { length: 0.68, radius: 0.042, taper: 0.68, sections: 2, segments: 4, gnarliness: 0.3, twist: 0.15, children: 0 },
    ],
    leafCluster: {
      level: 2,
      countPerTwig: 3,
      crownBonus: 6,
      radiusX: 0.52,
      radiusY: 0.22,
      radiusZ: 0.52,
      flatten: 0.42,
      jitter: 0.18,
      canopyMin: 0.62,
      canopyMax: 1.0,
    },
  }),
  oak: Object.freeze({
    id: 'oak',
    barkBase: [0.31, 0.21, 0.14],
    barkTip: [0.43, 0.31, 0.2],
    leafShade: [0.15, 0.33, 0.12],
    leafMid: [0.27, 0.53, 0.17],
    leafSun: [0.54, 0.72, 0.22],
    buttresses: 0,
    force: { x: 0, y: 0.12, z: 0 },
    levels: [
      { length: 1.65, radius: 0.24, taper: 0.56, sections: 5, segments: 6, gnarliness: 0.2, twist: 0.28, children: 4, startMin: 0.44, startMax: 0.94, angleMin: 0.58, angleMax: 0.98 },
      { length: 1.02, radius: 0.105, taper: 0.64, sections: 3, segments: 5, gnarliness: 0.34, twist: 0.26, children: 2, startMin: 0.48, startMax: 0.98, angleMin: 0.45, angleMax: 0.88 },
      { length: 0.58, radius: 0.048, taper: 0.7, sections: 2, segments: 4, gnarliness: 0.32, twist: 0.18, children: 0 },
    ],
    leafCluster: {
      level: 2,
      countPerTwig: 3,
      crownBonus: 6,
      radiusX: 0.42,
      radiusY: 0.34,
      radiusZ: 0.42,
      flatten: 0.76,
      jitter: 0.22,
      canopyMin: 0.56,
      canopyMax: 1.0,
    },
  }),
  pine: Object.freeze({
    id: 'pine',
    barkBase: [0.3, 0.19, 0.13],
    barkTip: [0.38, 0.25, 0.17],
    leafShade: [0.08, 0.24, 0.18],
    leafMid: [0.14, 0.38, 0.25],
    leafSun: [0.27, 0.56, 0.36],
    buttresses: 0,
    force: { x: 0, y: -0.18, z: 0 },
    whorls: 5,
    levels: [
      { length: 2.55, radius: 0.16, taper: 0.86, sections: 6, segments: 6, gnarliness: 0.06, twist: 0.1, children: 3 },
      { length: 0.82, radius: 0.048, taper: 0.76, sections: 2, segments: 3, gnarliness: 0.12, twist: 0.08, children: 0 },
    ],
    leafCluster: {
      level: 1,
      fansPerLimb: 2,
      spireFans: 4,
      radiusX: 0.46,
      radiusY: 0.16,
      radiusZ: 0.28,
      jitter: 0.12,
      canopyMin: 0.58,
      canopyMax: 1.0,
    },
  }),
  savanna: Object.freeze({
    id: 'savanna',
    barkBase: [0.36, 0.26, 0.18],
    barkTip: [0.5, 0.38, 0.26],
    leafShade: [0.24, 0.34, 0.14],
    leafMid: [0.41, 0.53, 0.19],
    leafSun: [0.68, 0.72, 0.28],
    buttresses: 0,
    force: { x: 0.1, y: 0.2, z: -0.05 },
    levels: [
      { length: 1.55, radius: 0.2, taper: 0.62, sections: 5, segments: 6, gnarliness: 0.32, twist: 0.34, children: 3, startMin: 0.56, startMax: 0.96, angleMin: 0.72, angleMax: 1.08 },
      { length: 1.18, radius: 0.085, taper: 0.64, sections: 3, segments: 5, gnarliness: 0.28, twist: 0.22, children: 2, startMin: 0.55, startMax: 0.98, angleMin: 0.48, angleMax: 0.88 },
      { length: 0.72, radius: 0.04, taper: 0.72, sections: 2, segments: 4, gnarliness: 0.2, twist: 0.12, children: 0 },
    ],
    leafCluster: {
      level: 2,
      countPerTwig: 3,
      crownBonus: 6,
      radiusX: 0.62,
      radiusY: 0.14,
      radiusZ: 0.56,
      flatten: 0.24,
      jitter: 0.16,
      canopyMin: 0.65,
      canopyMax: 1.0,
    },
  }),
});

/** @type {Map<string, THREE.BufferGeometry>} */
const _geometryCache = new Map();

function _clamp(v, minV, maxV) {
  return v < minV ? minV : v > maxV ? maxV : v;
}

function _lerp(a, b, t) {
  return a + (b - a) * t;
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
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function _normalizeKind(kind) {
  if (typeof kind !== 'string') return 'oak';
  const k = kind.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ARCHETYPES, k) ? k : 'oak';
}

function _normalizeSeed(seed) {
  const n = Number(seed);
  if (!Number.isFinite(n)) return 1;
  return Math.trunc(n) >>> 0;
}

function _vec3Normalize(v, fallbackY = 1) {
  const lenSq = v.x * v.x + v.y * v.y + v.z * v.z;
  if (!(lenSq > EPS)) {
    v.x = 0;
    v.y = fallbackY;
    v.z = 0;
    return v;
  }
  const inv = 1 / Math.sqrt(lenSq);
  v.x *= inv;
  v.y *= inv;
  v.z *= inv;
  return v;
}

function _buildBasis(dir) {
  const up = Math.abs(dir.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  // right = normalize(cross(up, dir))
  const right = _vec3Normalize({
    x: up.y * dir.z - up.z * dir.y,
    y: up.z * dir.x - up.x * dir.z,
    z: up.x * dir.y - up.y * dir.x,
  }, 0);
  if (right.x * right.x + right.y * right.y + right.z * right.z < EPS) {
    right.x = 1;
    right.y = 0;
    right.z = 0;
  }
  // fwd = normalize(cross(dir, right))
  const fwd = _vec3Normalize({
    x: dir.y * right.z - dir.z * right.y,
    y: dir.z * right.x - dir.x * right.z,
    z: dir.x * right.y - dir.y * right.x,
  }, 0);
  return { right, fwd };
}

function _createBuilder() {
  const positions = [];
  const normals = [];
  const colors = [];
  const canopies = [];

  function pushVertex(px, py, pz, nx, ny, nz, cr, cg, cb, canopy) {
    positions.push(
      Number.isFinite(px) ? px : 0,
      Number.isFinite(py) ? py : 0,
      Number.isFinite(pz) ? pz : 0,
    );
    const nLenSq = nx * nx + ny * ny + nz * nz;
    if (nLenSq > EPS && Number.isFinite(nLenSq)) {
      const inv = 1 / Math.sqrt(nLenSq);
      normals.push(nx * inv, ny * inv, nz * inv);
    } else {
      normals.push(0, 1, 0);
    }
    colors.push(
      _clamp(Number.isFinite(cr) ? cr : 0.5, 0, 1),
      _clamp(Number.isFinite(cg) ? cg : 0.5, 0, 1),
      _clamp(Number.isFinite(cb) ? cb : 0.5, 0, 1),
    );
    canopies.push(_clamp(Number.isFinite(canopy) ? canopy : 0, 0, 1));
  }

  function pushTri(a, b, c) {
    // Ensure consistent outward normal fallback if vertex normals degenerate.
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;
    const fnx = uy * vz - uz * vy;
    const fny = uz * vx - ux * vz;
    const fnz = ux * vy - uy * vx;

    pushVertex(a.x, a.y, a.z, a.nx ?? fnx, a.ny ?? fny, a.nz ?? fnz, a.r, a.g, a.b, a.canopy);
    pushVertex(b.x, b.y, b.z, b.nx ?? fnx, b.ny ?? fny, b.nz ?? fnz, b.r, b.g, b.b, b.canopy);
    pushVertex(c.x, c.y, c.z, c.nx ?? fnx, c.ny ?? fny, c.nz ?? fnz, c.r, c.g, c.b, c.canopy);
  }

  function pushTriOriented(a, b, c, outDir) {
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;
    const fnx = uy * vz - uz * vy;
    const fny = uz * vx - ux * vz;
    const fnz = ux * vy - uy * vx;
    const dot = fnx * outDir.x + fny * outDir.y + fnz * outDir.z;
    if (dot >= 0) {
      pushTri(a, b, c);
    } else {
      pushTri(a, c, b);
    }
  }

  function buildGeometry() {
    const vertCount = positions.length / 3;
    const posArr = new Float32Array(vertCount * 3);
    const normArr = new Float32Array(vertCount * 3);
    const colArr = new Float32Array(vertCount * 3);
    const canArr = new Float32Array(vertCount);

    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < vertCount; i++) {
      const y = positions[i * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const rawHeight = Math.max(EPS, maxY - minY);
    const scale = TARGET_TREE_HEIGHT / rawHeight;

    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const sx = positions[i3] * scale;
      const sy = (positions[i3 + 1] - minY) * scale;
      const sz = positions[i3 + 2] * scale;

      posArr[i3] = Number.isFinite(sx) ? sx : 0;
      posArr[i3 + 1] = Number.isFinite(sy) ? sy : 0;
      posArr[i3 + 2] = Number.isFinite(sz) ? sz : 0;

      const nx = normals[i3];
      const ny = normals[i3 + 1];
      const nz = normals[i3 + 2];
      const nLenSq = nx * nx + ny * ny + nz * nz;
      if (nLenSq > EPS && Number.isFinite(nLenSq)) {
        const inv = 1 / Math.sqrt(nLenSq);
        normArr[i3] = nx * inv;
        normArr[i3 + 1] = ny * inv;
        normArr[i3 + 2] = nz * inv;
      } else {
        normArr[i3] = 0;
        normArr[i3 + 1] = 1;
        normArr[i3 + 2] = 0;
      }

      const hNorm = _clamp(sy / TARGET_TREE_HEIGHT, 0, 1);
      // Subtle grounded root AO on bark and gentle upper crown luminance lift.
      const ao = _lerp(0.76, 1.08, Math.pow(hNorm, 0.72));
      colArr[i3] = _clamp(colors[i3] * ao, 0, 1);
      colArr[i3 + 1] = _clamp(colors[i3 + 1] * ao, 0, 1);
      colArr[i3 + 2] = _clamp(colors[i3 + 2] * ao, 0, 1);

      canArr[i] = _clamp(canopies[i], 0, 1);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    geom.setAttribute('aCanopy', new THREE.BufferAttribute(canArr, 1));
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  return {
    pushTriOriented,
    triCount: () => positions.length / 9,
    buildGeometry,
  };
}

/**
 * Emit a tapered, gnarled, twisted tubular branch along a sequence of sections
 * and return sampled spline points/directions so child branches & foliage can
 * attach seamlessly.
 */
function _emitBranch(builder, rng, archetype, cfg, origin, startDir, radiusScale = 1, lengthScale = 1) {
  const sections = Math.max(2, cfg.sections);
  const segments = Math.max(3, cfg.segments);
  const stepLen = (cfg.length * lengthScale) / sections;
  const force = archetype.force || { x: 0, y: 0, z: 0 };

  const curPos = { x: origin.x, y: origin.y, z: origin.z };
  const curDir = _vec3Normalize({ x: startDir.x, y: startDir.y, z: startDir.z });
  const rings = [];
  const spine = [];
  let twistAngle = rng() * TWO_PI;

  for (let s = 0; s <= sections; s++) {
    const t = s / sections;
    const rad = Math.max(0.014, cfg.radius * radiusScale * (1 - cfg.taper * t * 0.85));
    const { right, fwd } = _buildBasis(curDir);
    const cosT = Math.cos(twistAngle);
    const sinT = Math.sin(twistAngle);
    const ring = [];

    for (let j = 0; j < segments; j++) {
      const phi = (j / segments) * TWO_PI;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      // Twisted basis vectors for organic bark spiralling.
      const rx = right.x * cosT + fwd.x * sinT;
      const ry = right.y * cosT + fwd.y * sinT;
      const rz = right.z * cosT + fwd.z * sinT;
      const fx = -right.x * sinT + fwd.x * cosT;
      const fy = -right.y * sinT + fwd.y * cosT;
      const fz = -right.z * sinT + fwd.z * cosT;

      const nx = rx * cp + fx * sp;
      const ny = ry * cp + fy * sp;
      const nz = rz * cp + fz * sp;

      const mottle = 0.92 + rng() * 0.14;
      const rCol = _lerp(archetype.barkBase[0], archetype.barkTip[0], t) * mottle;
      const gCol = _lerp(archetype.barkBase[1], archetype.barkTip[1], t) * mottle;
      const bCol = _lerp(archetype.barkBase[2], archetype.barkTip[2], t) * mottle;

      ring.push({
        x: curPos.x + nx * rad,
        y: curPos.y + ny * rad,
        z: curPos.z + nz * rad,
        nx,
        ny,
        nz,
        r: rCol,
        g: gCol,
        b: bCol,
        canopy: 0,
      });
    }

    rings.push(ring);
    spine.push({
      t,
      pos: { x: curPos.x, y: curPos.y, z: curPos.z },
      dir: { x: curDir.x, y: curDir.y, z: curDir.z },
      radius: rad,
    });

    if (s < sections) {
      curPos.x += curDir.x * stepLen;
      curPos.y += curDir.y * stepLen;
      curPos.z += curDir.z * stepLen;

      // Apply gnarliness perturbation + subtle gravitropic force.
      const gAmp = cfg.gnarliness * (0.65 + 0.55 * t);
      curDir.x += (rng() * 2 - 1) * gAmp + force.x * 0.25;
      curDir.y += (rng() * 2 - 1) * gAmp * 0.5 + force.y * 0.25;
      curDir.z += (rng() * 2 - 1) * gAmp + force.z * 0.25;
      _vec3Normalize(curDir);
      twistAngle += cfg.twist * (0.6 + rng() * 0.8);
    }
  }

  for (let s = 0; s < sections; s++) {
    const r0 = rings[s];
    const r1 = rings[s + 1];
    const c0 = spine[s].pos;
    const c1 = spine[s + 1].pos;
    const mid = { x: (c0.x + c1.x) * 0.5, y: (c0.y + c1.y) * 0.5, z: (c0.z + c1.z) * 0.5 };
    for (let j = 0; j < segments; j++) {
      const jn = (j + 1) % segments;
      const a = r0[j];
      const b = r0[jn];
      const c = r1[jn];
      const d = r1[j];
      const outA = {
        x: (a.x + b.x + c.x) / 3 - mid.x,
        y: (a.y + b.y + c.y) / 3 - mid.y,
        z: (a.z + b.z + c.z) / 3 - mid.z,
      };
      const outB = {
        x: (a.x + c.x + d.x) / 3 - mid.x,
        y: (a.y + c.y + d.y) / 3 - mid.y,
        z: (a.z + c.z + d.z) / 3 - mid.z,
      };
      builder.pushTriOriented(a, b, c, outA);
      builder.pushTriOriented(a, c, d, outB);
    }
  }

  return spine;
}

/**
 * Emit a closed 8-triangle faceted irregular foliage puff (octahedral cluster)
 * with outward-and-upward blended normals so lighting wraps softly like a
 * dense leaf crown while keeping every face solid under FrontSide culling.
 */
function _emitLeafPuff(builder, rng, archetype, center, rx, ry, rz, jitter, canopyMin, canopyMax, crownT) {
  const yaw = rng() * TWO_PI;
  const pitch = (rng() * 2 - 1) * 0.24;
  const roll = (rng() * 2 - 1) * 0.2;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  const rotate = (lx, ly, lz) => {
    // Roll (Z), Pitch (X), Yaw (Y)
    const x1 = lx * cr - ly * sr;
    const y1 = lx * sr + ly * cr;
    const z1 = lz;
    const x2 = x1;
    const y2 = y1 * cp - z1 * sp;
    const z2 = y1 * sp + z1 * cp;
    return {
      x: x2 * cy + z2 * sy,
      y: y2,
      z: -x2 * sy + z2 * cy,
    };
  };

  const makeVert = (lx, ly, lz, shadeT, canopyT) => {
    const j = 1 + (rng() * 2 - 1) * jitter;
    const r = rotate(lx * rx * j, ly * ry * j, lz * rz * j);
    const nVec = _vec3Normalize({ x: r.x, y: r.y + ry * 0.72, z: r.z });
    const hueJitter = 0.9 + rng() * 0.18;
    const mixVal = _clamp(shadeT * 0.65 + crownT * 0.35 + (rng() - 0.5) * 0.14, 0, 1);
    let crCol;
    let cgCol;
    let cbCol;
    if (mixVal < 0.5) {
      const k = mixVal * 2;
      crCol = _lerp(archetype.leafShade[0], archetype.leafMid[0], k) * hueJitter;
      cgCol = _lerp(archetype.leafShade[1], archetype.leafMid[1], k) * hueJitter;
      cbCol = _lerp(archetype.leafShade[2], archetype.leafMid[2], k) * hueJitter;
    } else {
      const k = (mixVal - 0.5) * 2;
      crCol = _lerp(archetype.leafMid[0], archetype.leafSun[0], k) * hueJitter;
      cgCol = _lerp(archetype.leafMid[1], archetype.leafSun[1], k) * hueJitter;
      cbCol = _lerp(archetype.leafMid[2], archetype.leafSun[2], k) * hueJitter;
    }
    return {
      x: center.x + r.x,
      y: center.y + r.y,
      z: center.z + r.z,
      nx: nVec.x,
      ny: nVec.y,
      nz: nVec.z,
      r: crCol,
      g: cgCol,
      b: cbCol,
      canopy: _lerp(canopyMin, canopyMax, canopyT),
    };
  };

  const top = makeVert(0, 1.0, 0, 0.96, 1.0);
  const bot = makeVert(0, -0.78, 0, 0.12, 0.15);
  const ring = [
    makeVert(1.0, 0.05, 0, 0.56, 0.8),
    makeVert(0, -0.02, 1.0, 0.48, 0.72),
    makeVert(-1.0, 0.04, 0, 0.52, 0.82),
    makeVert(0, -0.02, -1.0, 0.44, 0.68),
  ];

  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % 4];
    const outTop = {
      x: (top.x + a.x + b.x) / 3 - center.x,
      y: (top.y + a.y + b.y) / 3 - center.y,
      z: (top.z + a.z + b.z) / 3 - center.z,
    };
    const outBot = {
      x: (bot.x + a.x + b.x) / 3 - center.x,
      y: (bot.y + a.y + b.y) / 3 - center.y,
      z: (bot.z + a.z + b.z) / 3 - center.z,
    };
    builder.pushTriOriented(top, a, b, outTop);
    builder.pushTriOriented(bot, b, a, outBot);
  }
}

/**
 * Emit a closed 8-triangle conifer needle-fan wedge pointing along `dir`.
 */
function _emitNeedleFan(builder, rng, archetype, origin, dir, length, width, thickness, crownT, cfg) {
  const fwd = _vec3Normalize({ x: dir.x, y: dir.y - 0.16, z: dir.z });
  const { right, fwd: sideUp } = _buildBasis(fwd);
  const center = {
    x: origin.x + fwd.x * length * 0.48,
    y: origin.y + fwd.y * length * 0.48,
    z: origin.z + fwd.z * length * 0.48,
  };

  const pt = (along, across, thick, shadeT, canopyT) => {
    const j = 1 + (rng() * 2 - 1) * cfg.jitter;
    const x = origin.x + fwd.x * along * length + right.x * across * width * j + sideUp.x * thick * thickness;
    const y = origin.y + fwd.y * along * length + right.y * across * width * j + sideUp.y * thick * thickness;
    const z = origin.z + fwd.z * along * length + right.z * across * width * j + sideUp.z * thick * thickness;
    const nVec = _vec3Normalize({ x: x - center.x, y: y - center.y + thickness * 1.4, z: z - center.z });
    const k = _clamp(shadeT * 0.65 + crownT * 0.35 + (rng() - 0.5) * 0.12, 0, 1);
    const vLift = 0.92 + rng() * 0.16;
    let r;
    let g;
    let b;
    if (k < 0.5) {
      const m = k * 2;
      r = _lerp(archetype.leafShade[0], archetype.leafMid[0], m) * vLift;
      g = _lerp(archetype.leafShade[1], archetype.leafMid[1], m) * vLift;
      b = _lerp(archetype.leafShade[2], archetype.leafMid[2], m) * vLift;
    } else {
      const m = (k - 0.5) * 2;
      r = _lerp(archetype.leafMid[0], archetype.leafSun[0], m) * vLift;
      g = _lerp(archetype.leafMid[1], archetype.leafSun[1], m) * vLift;
      b = _lerp(archetype.leafMid[2], archetype.leafSun[2], m) * vLift;
    }
    return { x, y, z, nx: nVec.x, ny: nVec.y, nz: nVec.z, r, g, b, canopy: _lerp(cfg.canopyMin, cfg.canopyMax, canopyT) };
  };

  const base = pt(-0.08, 0, 0, 0.12, 0.08);
  const tip = pt(1.0, 0, -0.18, 0.92, 1.0);
  const left = pt(0.42, -1.0, -0.06, 0.56, 0.85);
  const rightV = pt(0.42, 1.0, -0.06, 0.56, 0.85);
  const crest = pt(0.36, 0, 1.0, 0.85, 0.72);
  const belly = pt(0.36, 0, -0.82, 0.08, 0.35);

  const faces = [
    [crest, base, left],
    [crest, left, tip],
    [crest, tip, rightV],
    [crest, rightV, base],
    [belly, left, base],
    [belly, tip, left],
    [belly, rightV, tip],
    [belly, base, rightV],
  ];
  for (let i = 0; i < faces.length; i++) {
    const [a, b, c] = faces[i];
    const out = {
      x: (a.x + b.x + c.x) / 3 - center.x,
      y: (a.y + b.y + c.y) / 3 - center.y,
      z: (a.z + b.z + c.z) / 3 - center.z,
    };
    builder.pushTriOriented(a, b, c, out);
  }
}

function _childDirection(rng, parentDir, angleMin, angleMax, azimuth) {
  const { right, fwd } = _buildBasis(parentDir);
  const polar = _lerp(angleMin, angleMax, rng());
  const sinP = Math.sin(polar);
  const cosP = Math.cos(polar);
  const ca = Math.cos(azimuth);
  const sa = Math.sin(azimuth);
  return _vec3Normalize({
    x: parentDir.x * cosP + (right.x * ca + fwd.x * sa) * sinP,
    y: parentDir.y * cosP + (right.y * ca + fwd.y * sa) * sinP,
    z: parentDir.z * cosP + (right.z * ca + fwd.z * sa) * sinP,
  });
}

function _sampleSpine(spine, t) {
  const f = _clamp(t, 0, 1) * (spine.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(spine.length - 1, i0 + 1);
  const k = f - i0;
  return {
    pos: {
      x: _lerp(spine[i0].pos.x, spine[i1].pos.x, k),
      y: _lerp(spine[i0].pos.y, spine[i1].pos.y, k),
      z: _lerp(spine[i0].pos.z, spine[i1].pos.z, k),
    },
    dir: _vec3Normalize({
      x: _lerp(spine[i0].dir.x, spine[i1].dir.x, k),
      y: _lerp(spine[i0].dir.y, spine[i1].dir.y, k),
      z: _lerp(spine[i0].dir.z, spine[i1].dir.z, k),
    }),
    radius: _lerp(spine[i0].radius, spine[i1].radius, k),
  };
}

function _generatePine(builder, rng, archetype) {
  const trunkCfg = archetype.levels[0];
  const limbCfg = archetype.levels[1];
  const leafCfg = archetype.leafCluster;

  const trunkDir = _vec3Normalize({ x: (rng() - 0.5) * 0.08, y: 1, z: (rng() - 0.5) * 0.08 });
  const trunkSpine = _emitBranch(builder, rng, archetype, trunkCfg, { x: 0, y: 0, z: 0 }, trunkDir, 1, 1);

  const whorls = archetype.whorls || 5;
  for (let w = 0; w < whorls; w++) {
    const wt = w / Math.max(1, whorls - 1);
    const hT = _lerp(0.28, 0.88, wt);
    const anchor = _sampleSpine(trunkSpine, hT);
    const limbCount = wt < 0.7 ? 3 : 2;
    const lenScale = _lerp(1.18, 0.42, wt);
    const radScale = _lerp(1.0, 0.52, wt);
    const baseAz = rng() * TWO_PI + w * 1.15;

    for (let i = 0; i < limbCount; i++) {
      const az = baseAz + (i / limbCount) * TWO_PI + (rng() - 0.5) * 0.32;
      const dir = _childDirection(rng, anchor.dir, 1.05, 1.32, az);
      const limbSpine = _emitBranch(builder, rng, archetype, limbCfg, anchor.pos, dir, radScale, lenScale);
      const mid = _sampleSpine(limbSpine, 0.52);
      const tip = limbSpine[limbSpine.length - 1];

      // Two tiered needle-fan wedges per whorled branch.
      _emitNeedleFan(
        builder,
        rng,
        archetype,
        mid.pos,
        mid.dir,
        _lerp(0.68, 0.36, wt),
        _lerp(0.36, 0.18, wt),
        _lerp(0.14, 0.09, wt),
        wt,
        leafCfg,
      );
      _emitNeedleFan(
        builder,
        rng,
        archetype,
        tip.pos,
        tip.dir,
        _lerp(0.76, 0.42, wt),
        _lerp(0.4, 0.2, wt),
        _lerp(0.14, 0.1, wt),
        Math.min(1, wt + 0.15),
        leafCfg,
      );
    }
  }

  // Crisp alpine spire tuft at the trunk apex.
  const apex = trunkSpine[trunkSpine.length - 1];
  for (let i = 0; i < leafCfg.spireFans; i++) {
    const az = (i / leafCfg.spireFans) * TWO_PI + rng() * 0.3;
    const d = _childDirection(rng, apex.dir, 0.2, 0.52, az);
    _emitNeedleFan(builder, rng, archetype, apex.pos, d, 0.46, 0.18, 0.1, 1.0, leafCfg);
  }
}

function _generateBroadleaf(builder, rng, archetype) {
  const l0 = archetype.levels[0];
  const l1 = archetype.levels[1];
  const l2 = archetype.levels[2];
  const leafCfg = archetype.leafCluster;

  const trunkDir = _vec3Normalize({
    x: (rng() - 0.5) * (archetype.id === 'savanna' ? 0.26 : 0.12),
    y: 1,
    z: (rng() - 0.5) * (archetype.id === 'savanna' ? 0.26 : 0.12),
  });
  const trunkSpine = _emitBranch(builder, rng, archetype, l0, { x: 0, y: 0, z: 0 }, trunkDir, 1, 1);

  // Optional flared rainforest buttress roots anchored into the ground plane.
  if (archetype.buttresses > 0) {
    const rootCfg = { length: 0.72, radius: l0.radius * 0.52, taper: 0.72, sections: 2, segments: 4, gnarliness: 0.1, twist: 0.05 };
    const startBase = rng() * TWO_PI;
    for (let r = 0; r < archetype.buttresses; r++) {
      const az = startBase + (r / archetype.buttresses) * TWO_PI + (rng() - 0.5) * 0.25;
      const origin = { x: Math.cos(az) * l0.radius * 0.4, y: 0.52, z: Math.sin(az) * l0.radius * 0.4 };
      const rDir = _vec3Normalize({ x: Math.cos(az) * 0.72, y: -0.78, z: Math.sin(az) * 0.72 }, -1);
      _emitBranch(builder, rng, archetype, rootCfg, origin, rDir, 1, 1);
    }
  }

  const twigTips = [];
  const baseAz = rng() * TWO_PI;

  for (let i = 0; i < l0.children; i++) {
    const st = _lerp(l0.startMin, l0.startMax, (i + rng() * 0.45) / l0.children);
    const anchor = _sampleSpine(trunkSpine, st);
    const az = baseAz + (i / l0.children) * TWO_PI + (rng() - 0.5) * 0.42;
    const pDir = _childDirection(rng, anchor.dir, l0.angleMin, l0.angleMax, az);
    const pSpine = _emitBranch(builder, rng, archetype, l1, anchor.pos, pDir, 0.88 + rng() * 0.24, 0.85 + rng() * 0.28);

    for (let j = 0; j < l1.children; j++) {
      const subT = _lerp(l1.startMin, l1.startMax, (j + rng() * 0.4) / l1.children);
      const subAnchor = _sampleSpine(pSpine, subT);
      const subAz = az + (j === 0 ? -0.75 : 0.75) + (rng() - 0.5) * 0.5;
      const sDir = _childDirection(rng, subAnchor.dir, l1.angleMin, l1.angleMax, subAz);
      const sSpine = _emitBranch(builder, rng, archetype, l2, subAnchor.pos, sDir, 0.9 + rng() * 0.2, 0.82 + rng() * 0.34);
      const tip = sSpine[sSpine.length - 1];
      twigTips.push({ pos: tip.pos, dir: tip.dir, crownT: 0.45 + 0.55 * (i / l0.children) });
    }
    // Primary tip puff anchor for fuller silhouette.
    const pTip = pSpine[pSpine.length - 1];
    twigTips.push({ pos: pTip.pos, dir: pTip.dir, crownT: 0.75 });
  }

  const trunkTip = trunkSpine[trunkSpine.length - 1];
  for (const tip of twigTips) {
    const clusterCount = archetype.id === 'savanna' ? 2 : 2;
    for (let c = 0; c < clusterCount; c++) {
      const spread = c === 0 ? 0.14 : 0.34;
      const ang = rng() * TWO_PI;
      const center = {
        x: tip.pos.x + Math.cos(ang) * spread * (archetype.id === 'savanna' ? 1.45 : 1.0),
        y: tip.pos.y + (c === 0 ? 0.08 : -0.04) + (rng() - 0.5) * 0.12 * leafCfg.flatten,
        z: tip.pos.z + Math.sin(ang) * spread * (archetype.id === 'savanna' ? 1.45 : 1.0),
      };
      const sc = c === 0 ? 1.0 : 0.78 + rng() * 0.2;
      _emitLeafPuff(
        builder,
        rng,
        archetype,
        center,
        leafCfg.radiusX * sc,
        leafCfg.radiusY * sc,
        leafCfg.radiusZ * sc,
        leafCfg.jitter,
        leafCfg.canopyMin,
        leafCfg.canopyMax,
        _clamp(tip.crownT + (c === 0 ? 0.12 : -0.08), 0, 1),
      );
    }
  }

  // Crown cap puffs closing the upper canopy silhouette seamlessly.
  for (let b = 0; b < leafCfg.crownBonus; b++) {
    const az = (b / leafCfg.crownBonus) * TWO_PI + rng() * 0.45;
    const rad = archetype.id === 'savanna' ? 0.48 + rng() * 0.42 : 0.24 + rng() * 0.32;
    const center = {
      x: trunkTip.pos.x + Math.cos(az) * rad,
      y: trunkTip.pos.y + (archetype.id === 'savanna' ? 0.72 + rng() * 0.16 : 0.65 + rng() * 0.32),
      z: trunkTip.pos.z + Math.sin(az) * rad,
    };
    const sc = 0.85 + rng() * 0.28;
    _emitLeafPuff(
      builder,
      rng,
      archetype,
      center,
      leafCfg.radiusX * sc,
      leafCfg.radiusY * sc,
      leafCfg.radiusZ * sc,
      leafCfg.jitter,
      leafCfg.canopyMin,
      leafCfg.canopyMax,
      0.85 + rng() * 0.15,
    );
  }
}

function _validateGeometry(geom, kind, seed) {
  const pos = geom.getAttribute('position');
  const norm = geom.getAttribute('normal');
  const col = geom.getAttribute('color');
  const canopy = geom.getAttribute('aCanopy');

  if (!pos || !norm || !col || !canopy) {
    throw new Error(`procedural-flora: missing required attribute for ${kind}#${seed}`);
  }
  const triCount = pos.count / 3;
  if (triCount <= 0 || triCount > MAX_TREE_TRIANGLES) {
    throw new Error(
      `procedural-flora: ${kind}#${seed} triangle count ${triCount} outside (0, ${MAX_TREE_TRIANGLES}]`,
    );
  }
  for (const attr of [pos, norm, col, canopy]) {
    const arr = attr.array;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) {
        throw new Error(`procedural-flora: non-finite value in ${attr.name} for ${kind}#${seed}`);
      }
    }
  }
}

/**
 * List all supported procedural biome tree archetypes.
 * @returns {string[]}
 */
export function listProceduralTreeKinds() {
  return [...SUPPORTED_KINDS];
}

/**
 * Build (or retrieve from cache) a lean, vertex-colored, instancing-ready
 * procedural tree `BufferGeometry` normalized to height ~1.25 and rooted at y = 0.
 *
 * @param {'rainforest'|'oak'|'pine'|'savanna'} kind
 * @param {number} [seed=1]
 * @returns {THREE.BufferGeometry}
 */
export function buildProceduralTreeGeometry(kind, seed = 1) {
  const normKind = _normalizeKind(kind);
  const normSeed = _normalizeSeed(seed);
  const cacheKey = `${normKind}:${normSeed}`;

  const cached = _geometryCache.get(cacheKey);
  if (cached) return cached;

  const archetype = ARCHETYPES[normKind];
  const rng = _makeRng(_hashString(normKind) ^ Math.imul(normSeed + 1, 2654435761));
  const builder = _createBuilder();

  if (normKind === 'pine') {
    _generatePine(builder, rng, archetype);
  } else {
    _generateBroadleaf(builder, rng, archetype);
  }

  const geom = builder.buildGeometry();
  geom.name = `ProceduralTree_${normKind}_${normSeed}`;
  _validateGeometry(geom, normKind, normSeed);

  _geometryCache.set(cacheKey, geom);
  return geom;
}

/**
 * Dispose all cached procedural tree geometries and clear the cache.
 */
export function disposeProceduralFloraCache() {
  for (const geom of _geometryCache.values()) {
    try {
      geom.dispose();
    } catch {
      // Ignore disposal errors in non-GPU contexts.
    }
  }
  _geometryCache.clear();
}
