// Masterpiece Voxel World #6: DDA Hyper-Crystal Cavern
// Single-draw-call 64^3 GLSL 300 es 3D-Texture Amanatides-Woo DDA Raymarched Crystal Sanctuary
// with 12-step soft shadows, 6-neighbor AO, Fresnel crystal sheen, live Hydra o0 reflections,
// orbiting 48^3 DDA fractal satellites, and Portal x Portal Clash clipping support!
import * as THREE from "three";
import { makePath } from "../kit/core.js";
import { VoxelDdaVolume } from "../core/voxel-dda.js";
import {
  ensureWorldVoxelKernel,
  createVoxelSkyDome,
  createVoxelMotes,
  getActiveHydraTexture,
} from "./_voxel-world-kit.js";

function buildHyperCrystalDdaGrid(kernel, size, seed) {
  const N = size;
  const half = N * 0.5;
  const grid = new Uint8Array(N * N * N);

  // Carve a hollow geodesic obsidian cavern shell lined with colossal faceted biolum/prism/Hydra crystals!
  for (let y = 0; y < N; y++) {
    const dy = (y - half) / half;
    for (let z = 0; z < N; z++) {
      const dz = (z - half) / half;
      const row = (y * N + z) * N;
      for (let x = 0; x < N; x++) {
        const dx = (x - half) / half;
        const r = Math.hypot(dx, dy, dz);
        // Sculpted outer cavern geode shell with open viewing windows along ±Z & ±X
        const opening = Math.abs(dz) > 0.62 && Math.hypot(dx, dy) < 0.44;
        if (!opening && r > 0.78 && r < 0.96) {
          const wave = Math.sin(dx * 9.0 + seed) * Math.cos(dy * 9.0) * Math.sin(dz * 9.0);
          if (r > 0.85 || wave > 0.08) {
            grid[row + x] = wave > 0.35 ? 10 : wave < -0.25 ? 9 : 8;
          }
        }
        // Monumental floating central double-pyramid Hyper-Crystal Core!
        const octa = Math.abs(dx) + Math.abs(dy * 0.72) + Math.abs(dz);
        if (octa < 0.36) {
          const band = Math.floor((dx * 8 + dy * 10 + dz * 8) + 64) % 5;
          grid[row + x] = band === 0 ? 13 : band === 1 ? 9 : band === 2 ? 10 : band === 3 ? 11 : 14;
        }
        // Equatorial hovering crystal orbit ring inside the cavern
        const cylR = Math.hypot(dx, dz);
        if (Math.abs(dy) < 0.065 && cylR > 0.50 && cylR < 0.64) {
          const ang = Math.atan2(dz, dx);
          if (Math.sin(ang * 8.0) > -0.2) {
            grid[row + x] = Math.cos(ang * 4.0) > 0 ? 9 : 13;
          }
        }
      }
    }
  }

  // Add 10 sharp diagonal crystal stalactites & stalagmites growing inward from cavern walls!
  const spikes = [
    [-0.58, -0.58, -0.35, 9],
    [0.58, -0.58, -0.35, 10],
    [-0.55, 0.56, -0.25, 13],
    [0.55, 0.56, -0.25, 11],
    [-0.62, -0.42, 0.38, 10],
    [0.62, -0.42, 0.38, 9],
    [0.0, -0.72, 0.0, 11],
    [0.0, 0.72, 0.0, 13],
    [-0.66, 0.12, 0.0, 9],
    [0.66, 0.12, 0.0, 14],
  ];
  for (const [sx, sy, sz, mat] of spikes) {
    for (let s = 0; s < 16; s++) {
      const t = s / 16;
      const px = Math.round(half + sx * half * (1 - t * 0.58));
      const py = Math.round(half + sy * half * (1 - t * 0.58));
      const pz = Math.round(half + sz * half * (1 - t * 0.58));
      const rad = Math.max(1, Math.round((1 - t) * 2.6));
      for (let oy = -rad; oy <= rad; oy++) {
        for (let oz = -rad; oz <= rad; oz++) {
          for (let ox = -rad; ox <= rad; ox++) {
            if (ox * ox + oy * oy + oz * oz <= rad * rad) {
              const gx = px + ox, gy = py + oy, gz = pz + oz;
              if (gx >= 1 && gy >= 1 && gz >= 1 && gx < N - 1 && gy < N - 1 && gz < N - 1) {
                grid[(gy * N + gz) * N + gx] = mat;
              }
            }
          }
        }
      }
    }
  }

  // Seed subtle Rust-WASM Markov spires around the cavern perimeter
  const mk = kernel.markovGenerateSync(24, 24, 24, seed + 77, 3, 240);
  const off = Math.floor((N - 24) / 2);
  for (let y = 0; y < 24; y++) {
    for (let z = 0; z < 24; z++) {
      for (let x = 0; x < 24; x++) {
        const m = mk.data[(y * 24 + z) * 24 + x];
        if (m === 9 || m === 13) {
          const gx = off + x, gy = off + y, gz = off + z;
          const idx = (gy * N + gz) * N + gx;
          if (grid[idx] === 0 && Math.hypot(x - 12, y - 12, z - 12) > 7.5) {
            grid[idx] = m;
          }
        }
      }
    }
  }

  return grid;
}

const world = {
  id: "dda-crystal-cavern",
  name: "DDA Hyper-Crystal Cavern",
  category: "bizarre",
  weirdness: 0.88,
  async build(ctx) {
    const { rng } = ctx;
    const kernel = await ensureWorldVoxelKernel();
    const isQuest3 =
      typeof navigator !== "undefined" &&
      /Quest|OculusBrowser/i.test(navigator.userAgent || "");

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#060512");
    scene.fog = new THREE.FogExp2("#0d0824", 0.0085);

    const sunDir = new THREE.Vector3(0.45, 0.72, 0.52).normalize();
    const sky = createVoxelSkyDome({
      top: "#040310",
      mid: "#241145",
      bot: "#050412",
      sunDir: [0.45, 0.72, 0.52],
      sunCol: "#a855f7",
      stars: 0.9,
    });
    scene.add(sky.mesh);

    const hemi = new THREE.HemisphereLight("#c084fc", "#0c1a2e", 1.15);
    scene.add(hemi);
    const key = new THREE.DirectionalLight("#a5f3fc", 1.8);
    key.position.set(16, 28, 18);
    scene.add(key);
    const coreLight = new THREE.PointLight("#22f3e8", 22, 46, 1.3);
    coreLight.position.set(0, 12, -12);
    scene.add(coreLight);
    const magLight = new THREE.PointLight("#e879f9", 18, 42, 1.35);
    magLight.position.set(0, 16, -12);
    scene.add(magLight);

    // 1) Monumental Centerpiece: Single-draw-call 64^3 GLSL 300 es 3D-Texture DDA Raymarched Crystal Sanctuary!
    const ddaSize = isQuest3 ? 48 : 64;
    const mainDda = new VoxelDdaVolume(ddaSize, 22.0, {
      isQuest3,
      sunDir,
      hydraTex: getActiveHydraTexture(),
    });
    const seed = Math.floor(rng() * 50000) + 4242;
    const mainGrid = buildHyperCrystalDdaGrid(kernel, ddaSize, seed);
    mainDda.uploadGrid(mainGrid);
    mainDda.mesh.name = "DDAHyperCrystalSanctuary";
    mainDda.mesh.position.set(0, 13.5, -12);
    mainDda.mesh.updateWorldMatrix(true, false);
    scene.add(mainDda.mesh);

    // 2) Twin orbiting 32^3 GLSL 300 es DDA Crystal Satellites (live 3D Cyclic-CA!)
    const satDdas = [];
    for (let i = 0; i < 2; i++) {
      const sat = new VoxelDdaVolume(32, 6.2, {
        isQuest3,
        sunDir,
        hydraTex: getActiveHydraTexture(),
      });
      const gen = kernel.markovGenerateSync(32, 32, 32, seed + (i + 1) * 313, 3, 420);
      sat.uploadGrid(gen.data);
      sat.mesh.name = `DDACrystalSatellite_${i}`;
      sat.mesh.position.set(i === 0 ? -15 : 15, 13.5, -12);
      sat.mesh.updateWorldMatrix(true, false);
      scene.add(sat.mesh);
      satDdas.push({ dda: sat, grid: gen.data, angle: i * Math.PI, tick: 0 });
    }

    // 3) Walkable Obsidian Observatory Ring & Shatterable Crystal Pillars framing the DDA Sanctuary!
    const extraGeos = [];
    const extraMats = [];
    const platGeo = new THREE.CylinderGeometry(19, 21, 1.4, 24);
    const platMat = new THREE.MeshStandardMaterial({
      color: "#111022",
      roughness: 0.35,
      metalness: 0.65,
    });
    const ringGeo = new THREE.TorusGeometry(17.5, 0.24, 10, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: "#38f8e8",
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shardGeo = new THREE.OctahedronGeometry(1.1, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: "#e879f9",
      emissive: "#c026d3",
      emissiveIntensity: 1.5,
      roughness: 0.14,
    });
    extraGeos.push(platGeo, ringGeo, shardGeo);
    extraMats.push(platMat, ringMat, shardMat);

    const platform = new THREE.Mesh(platGeo, platMat);
    platform.name = "dda-cavern-observatory-floor";
    platform.position.set(0, 1.0, -12);
    scene.add(platform);

    const glowRing = new THREE.Mesh(ringGeo, ringMat);
    glowRing.name = "dda-cavern-halo";
    glowRing.rotation.x = Math.PI * 0.5;
    glowRing.position.set(0, 1.9, -12);
    glowRing.userData.noCollide = true;
    scene.add(glowRing);

    const pillars = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.52;
      const m = new THREE.Mesh(shardGeo, shardMat);
      m.name = `dda-resonator-crystal-${i}`;
      m.position.set(Math.cos(a) * 14.5, 5.2, -12 + Math.sin(a) * 14.5);
      scene.add(m);
      pillars.push(m);
    }

    const motes = createVoxelMotes(rng.fork("shards"), {
      count: 420,
      box: [42, 28, 42],
      center: [0, 14, -12],
      colors: ["#38f8e8", "#e879f9", "#fbbf24"],
      size: 0.22,
      rise: 0.32,
      sway: 0.9,
    });
    scene.add(motes.points);

    let caAccum = 0;

    // Dramatic sweeping orbital glide around and into the 64^3 raymarched Hyper-Crystal Cavern!
    const path = makePath([
      [0, 10.5, 10.5],
      [11.5, 11.8, 3.0],
      [15.0, 14.2, -10.0],
      [8.5, 17.5, -24.5],
      [-9.5, 15.8, -24.0],
      [-14.5, 12.6, -10.5],
      [-6.5, 11.2, 4.5],
    ]);

    return {
      scene,
      path,
      duration: 36,
      camera: { fov: 62, near: 0.2, far: 450, lookAhead: 12, sway: 0.35, bank: 0.16 },
      portal: { shape: "circle", radius: 3.6, color: "#c084fc", glow: 0.28, revealDistance: 130 },
      post: {
        exposure: 1.15,
        bloom: { strength: 0.48, radius: 0.76, threshold: 0.86 },
        grade: { saturation: 1.22, contrast: 1.08, vignette: 0.32 },
      },
      update(dt, elapsed, cam) {
        sky.update(dt, cam);
        const pulse = 0.42 + 0.38 * Math.sin(elapsed * 2.4);
        const hTex = getActiveHydraTexture();
        if (hTex) {
          mainDda.setHydraTexture(hTex);
          for (const s of satDdas) s.dda.setHydraTexture(hTex);
        }
        mainDda.mesh.rotation.y = elapsed * 0.14;
        mainDda.update(dt, { audio: pulse, sunDir, isVr: isQuest3 });

        for (let i = 0; i < satDdas.length; i++) {
          const s = satDdas[i];
          const a = s.angle + elapsed * 0.32;
          s.dda.mesh.position.set(
            Math.cos(a) * 15.5,
            14.5 + Math.sin(elapsed * 1.3 + i * 2.1) * 2.2,
            -12 + Math.sin(a) * 15.5,
          );
          s.dda.mesh.rotation.y = -elapsed * 0.45;
          s.dda.update(dt, { audio: pulse, sunDir, isVr: isQuest3 });
        }

        // Gently evolve the 32^3 satellite DDA crystal lattices via Rust WASM 3D Cyclic-CA
        caAccum += dt;
        if (caAccum >= 0.45) {
          caAccum = 0;
          for (const s of satDdas) {
            s.tick++;
            const r = kernel.stepCaSandSync(s.grid, 32, 32, 32, s.tick, 2, pulse);
            if (r && r.changed > 0) s.dda.uploadGrid(s.grid);
          }
        }

        motes.update(elapsed);
        coreLight.intensity = 20 + Math.sin(elapsed * 2.8) * 5;
        for (let i = 0; i < pillars.length; i++) {
          pillars[i].rotation.y = elapsed * 1.1 + i;
          pillars[i].position.y = 5.2 + Math.sin(elapsed * 2.0 + i) * 0.45;
        }
      },
      dispose() {
        mainDda.dispose();
        for (const s of satDdas) s.dda.dispose();
        sky.dispose();
        motes.dispose();
        for (const g of extraGeos) g.dispose();
        for (const m of extraMats) m.dispose();
      },
    };
  },
};

export default world;
