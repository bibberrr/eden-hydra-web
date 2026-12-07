// Shared high-craft voxel world builder helpers for the 6 Masterpiece Voxel Worlds (Three.js r170)
// Clean-room MIT/Apache-2.0 — backed by Rust WASM voxel-core.wasm greedy-mesher + GLSL 300 es DDA
import * as THREE from "three";
import {
  getSharedVoxelKernel,
  buildVoxelChunkGeometry,
  createVoxelSurfaceMaterial,
} from "../core/voxel-core.js";

export async function ensureWorldVoxelKernel() {
  const kernel = getSharedVoxelKernel();
  await kernel.ensureReady("./wasm/voxel-core.wasm");
  return kernel;
}

export function setBox(grid, N, x0, y0, z0, x1, y1, z1, mat) {
  const ix0 = Math.max(0, Math.floor(x0));
  const iy0 = Math.max(0, Math.floor(y0));
  const iz0 = Math.max(0, Math.floor(z0));
  const ix1 = Math.min(N - 1, Math.floor(x1));
  const iy1 = Math.min(N - 1, Math.floor(y1));
  const iz1 = Math.min(N - 1, Math.floor(z1));
  for (let y = iy0; y <= iy1; y++) {
    for (let z = iz0; z <= iz1; z++) {
      const base = (y * N + z) * N;
      for (let x = ix0; x <= ix1; x++) {
        grid[base + x] = mat;
      }
    }
  }
}

export function setSphere(grid, N, cx, cy, cz, r, mat) {
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const z0 = Math.max(0, Math.floor(cz - r));
  const x1 = Math.min(N - 1, Math.ceil(cx + r));
  const y1 = Math.min(N - 1, Math.ceil(cy + r));
  const z1 = Math.min(N - 1, Math.ceil(cz + r));
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let z = z0; z <= z1; z++) {
      const dz = z - cz;
      const base = (y * N + z) * N;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy + dz * dz <= r2) {
          grid[base + x] = mat;
        }
      }
    }
  }
}

export function setCylinder(grid, N, cx, cz, y0, y1, r, mat) {
  const r2 = r * r;
  const iy0 = Math.max(0, Math.floor(y0));
  const iy1 = Math.min(N - 1, Math.floor(y1));
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(N - 1, Math.ceil(cx + r));
  const z0 = Math.max(0, Math.floor(cz - r));
  const z1 = Math.min(N - 1, Math.ceil(cz + r));
  for (let y = iy0; y <= iy1; y++) {
    for (let z = z0; z <= z1; z++) {
      const dz = z - cz;
      const base = (y * N + z) * N;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx + dz * dz <= r2) {
          grid[base + x] = mat;
        }
      }
    }
  }
}

// Builds & efficiently updates a 32x32x32 (8 sub-chunks of 16^3) Rust-WASM greedy-meshed voxel volume
export function createVoxelVolumeObject(kernel, grid, opts = {}) {
  const N = opts.size || 32;
  const vs = opts.voxelSize || 0.75;
  const origin = opts.origin || [-(N * vs) * 0.5, 0, -(N * vs) * 0.5];
  const biomeSoilRgb = opts.biomeSoilRgb || null;
  const opaqueMat = opts.opaqueMat || createVoxelSurfaceMaterial(false, null, opts.matOpts || {});
  const transMat = opts.transMat || createVoxelSurfaceMaterial(true, null, opts.matOpts || {});
  const ownMats = !opts.opaqueMat;

  const group = new THREE.Group();
  group.name = opts.name || "VoxelWorldVolume";
  const subCount = Math.ceil(N / 16);
  const padded = new Uint8Array(18 * 18 * 18);
  const chunkMap = new Map();

  const rebuildSubChunk = (cx, cy, cz) => {
    const key = `${cx},${cy},${cz}`;
    const prev = chunkMap.get(key);
    if (prev) {
      if (prev.opaque) {
        group.remove(prev.opaque);
        prev.opaque.geometry.dispose();
      }
      if (prev.trans) {
        group.remove(prev.trans);
        prev.trans.geometry.dispose();
      }
    }
    padded.fill(0);
    const bx = cx * 16;
    const by = cy * 16;
    const bz = cz * 16;
    let nonEmpty = false;
    for (let py = 0; py < 18; py++) {
      const gy = by + py - 1;
      if (gy < 0 || gy >= N) continue;
      for (let pz = 0; pz < 18; pz++) {
        const gz = bz + pz - 1;
        if (gz < 0 || gz >= N) continue;
        const gRow = (gy * N + gz) * N;
        const pRow = (py * 18 + pz) * 18;
        for (let px = 0; px < 18; px++) {
          const gx = bx + px - 1;
          if (gx < 0 || gx >= N) continue;
          const m = grid[gRow + gx];
          if (m > 0) {
            padded[pRow + px] = m;
            if (px >= 1 && px <= 16 && py >= 1 && py <= 16 && pz >= 1 && pz <= 16) {
              nonEmpty = true;
            }
          }
        }
      }
    }
    if (!nonEmpty) {
      chunkMap.delete(key);
      return;
    }
    const ox = origin[0] + bx * vs;
    const oy = origin[1] + by * vs;
    const oz = origin[2] + bz * vs;
    let opaqueMesh = null;
    let transMesh = null;

    const opData = kernel.greedyMeshSync(padded, vs, ox, oy, oz, false);
    if (opData && opData.vCnt > 0) {
      const geo = buildVoxelChunkGeometry(opData, biomeSoilRgb);
      if (geo) {
        opaqueMesh = new THREE.Mesh(geo, opaqueMat.mat || opaqueMat);
        opaqueMesh.name = `${group.name}_op_${key}`;
        opaqueMesh.userData.isVoxel = true;
        group.add(opaqueMesh);
      }
    }
    const trData = kernel.greedyMeshSync(padded, vs, ox, oy, oz, true);
    if (trData && trData.vCnt > 0) {
      const geo = buildVoxelChunkGeometry(trData, biomeSoilRgb);
      if (geo) {
        transMesh = new THREE.Mesh(geo, transMat.mat || transMat);
        transMesh.name = `${group.name}_tr_${key}`;
        transMesh.renderOrder = 2;
        transMesh.userData.isVoxel = true;
        group.add(transMesh);
      }
    }
    if (opaqueMesh || transMesh) {
      chunkMap.set(key, { opaque: opaqueMesh, trans: transMesh });
    } else {
      chunkMap.delete(key);
    }
  };

  const rebuildAll = () => {
    for (let cy = 0; cy < subCount; cy++) {
      for (let cz = 0; cz < subCount; cz++) {
        for (let cx = 0; cx < subCount; cx++) {
          rebuildSubChunk(cx, cy, cz);
        }
      }
    }
  };

  rebuildAll();

  return {
    group,
    grid,
    opaqueMat,
    transMat,
    rebuildSubChunk,
    rebuildAll,
    update(dt, audio = 0, sunDir = null, hydraTex = null) {
      const d = Math.max(0.001, Math.min(0.05, dt || 0.016));
      opaqueMat.uniforms.uTime.value += d;
      opaqueMat.uniforms.uAudio.value = audio;
      transMat.uniforms.uTime.value += d;
      transMat.uniforms.uAudio.value = audio;
      if (sunDir) {
        opaqueMat.uniforms.uSunDir.value.copy(sunDir).normalize();
        transMat.uniforms.uSunDir.value.copy(sunDir).normalize();
      }
      if (hydraTex) {
        opaqueMat.uniforms.uHydraTex.value = hydraTex;
        opaqueMat.uniforms.uHasHydra.value = 1.0;
        transMat.uniforms.uHydraTex.value = hydraTex;
        transMat.uniforms.uHasHydra.value = 1.0;
      }
    },
    dispose() {
      for (const entry of chunkMap.values()) {
        if (entry.opaque) entry.opaque.geometry.dispose();
        if (entry.trans) entry.trans.geometry.dispose();
      }
      chunkMap.clear();
      if (ownMats) {
        (opaqueMat.mat || opaqueMat).dispose?.();
        (transMat.mat || transMat).dispose?.();
      }
    },
  };
}

// Smooth atmospheric sky dome with glowing horizon, zenith gradient, sun halo & subtle twinkling stars
export function createVoxelSkyDome(opts = {}) {
  const radius = opts.radius || 280;
  const uniforms = {
    uTop: { value: new THREE.Color(opts.top || "#071022") },
    uMid: { value: new THREE.Color(opts.mid || "#182d52") },
    uBot: { value: new THREE.Color(opts.bot || "#080e1a") },
    uSunDir: { value: new THREE.Vector3(...(opts.sunDir || [0.45, 0.55, -0.7])).normalize() },
    uSunCol: { value: new THREE.Color(opts.sunCol || "#ffdfa8") },
    uStars: { value: opts.stars ?? 0.55 },
    uTime: { value: 0 },
  };
  const geo = new THREE.SphereGeometry(radius, 32, 20);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uBot;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform float uStars;
      uniform float uTime;
      varying vec3 vDir;
      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(uMid, uTop, pow(clamp(h, 0.0, 1.0), 0.62))
          : mix(uMid, uBot, pow(clamp(-h, 0.0, 1.0), 0.72));
        float sd = max(0.0, dot(d, normalize(uSunDir)));
        col += uSunCol * (pow(sd, 12.0) * 0.35 + pow(sd, 180.0) * 1.15);
        if (uStars > 0.01 && h > 0.04) {
          vec3 cell = floor(d * 190.0);
          float r = hash31(cell);
          if (r > 0.992) {
            float tw = 0.55 + 0.45 * sin(uTime * 2.4 + r * 628.0);
            col += vec3(0.85, 0.94, 1.0) * tw * smoothstep(0.04, 0.35, h) * uStars;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "VoxelSkyDome";
  mesh.userData.noCollide = true;
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms,
    update(dt, cam) {
      uniforms.uTime.value += Math.max(0.001, Math.min(0.05, dt || 0.016));
      if (cam) mesh.position.copy(cam.position);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// Luminous drifting motes / embers / plankton points
export function createVoxelMotes(rng, opts = {}) {
  const count = opts.count || 360;
  const box = opts.box || [48, 28, 48];
  const center = opts.center || [0, 10, 0];
  const palette = (opts.colors || ["#38f8e8", "#a78bfa", "#ffdfa8"]).map((c) => new THREE.Color(c));
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  const phase = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = center[0] + (rng() - 0.5) * box[0];
    const y = center[1] + (rng() - 0.5) * box[1];
    const z = center[2] + (rng() - 0.5) * box[2];
    pos[i * 3] = base[i * 3] = x;
    pos[i * 3 + 1] = base[i * 3 + 1] = y;
    pos[i * 3 + 2] = base[i * 3 + 2] = z;
    phase[i] = rng() * Math.PI * 2;
    const c = palette[i % palette.length];
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: opts.size || 0.24,
    vertexColors: true,
    transparent: true,
    opacity: opts.opacity ?? 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.name = opts.name || "VoxelAtmosphereMotes";
  points.userData.noCollide = true;
  const rise = opts.rise || 0.35;
  const sway = opts.sway || 0.65;
  return {
    points,
    update(t) {
      const attr = geo.attributes.position;
      const arr = attr.array;
      const halfY = box[1] * 0.5;
      for (let i = 0; i < count; i++) {
        const ph = phase[i];
        arr[i * 3] = base[i * 3] + Math.sin(t * 0.55 + ph) * sway;
        let y = base[i * 3 + 1] + ((t * rise + ph * 3.1) % box[1]) - halfY;
        if (y < center[1] - halfY) y += box[1];
        if (y > center[1] + halfY) y -= box[1];
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.48 + ph * 1.3) * sway;
      }
      attr.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function getActiveHydraTexture() {
  try {
    return window.__edenPortalsEngine?.voxelPortals?.getHydraTexture?.() || null;
  } catch {
    return null;
  }
}
