// Masterpiece Voxel World #3: 3D Cyclic Biolum Reef
// Deep abyssal underwater coral sanctuary driven LIVE by Rust-WASM 3D Cyclic Cellular Automata
// rippling cyan Biolum Crystal & magenta Hydra waves across sculpted volcanic reef arches!
import * as THREE from "three";
import { makePath } from "../kit/core.js";
import {
  ensureWorldVoxelKernel,
  setBox,
  setSphere,
  setCylinder,
  createVoxelVolumeObject,
  createVoxelSkyDome,
  createVoxelMotes,
  getActiveHydraTexture,
} from "./_voxel-world-kit.js";

const world = {
  id: "biolum-automata-reef",
  name: "3D Cyclic Biolum Reef",
  category: "ocean",
  weirdness: 0.62,
  async build(ctx) {
    const { rng } = ctx;
    const kernel = await ensureWorldVoxelKernel();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#031524");
    scene.fog = new THREE.FogExp2("#042238", 0.0135);

    const sunDir = new THREE.Vector3(0.18, 0.94, -0.28).normalize();
    const sky = createVoxelSkyDome({
      top: "#0c5c7a",
      mid: "#042842",
      bot: "#020c18",
      sunDir: [0.18, 0.94, -0.28],
      sunCol: "#5ef2ff",
      stars: 0.25,
    });
    scene.add(sky.mesh);

    const hemi = new THREE.HemisphereLight("#48e5ff", "#0c1438", 1.25);
    scene.add(hemi);
    const causticDir = new THREE.DirectionalLight("#67f8ff", 1.7);
    causticDir.position.set(8, 42, -10);
    scene.add(causticDir);
    const reefGlowA = new THREE.PointLight("#22f3e8", 18, 38, 1.3);
    reefGlowA.position.set(-6, 9, -10);
    scene.add(reefGlowA);
    const reefGlowB = new THREE.PointLight("#d946ef", 16, 36, 1.3);
    reefGlowB.position.set(7, 11, -16);
    scene.add(reefGlowB);

    // Seed 32^3 volcanic seabed + towering coral spires + active 3D Cyclic-CA Biolum/Hydra colonies!
    const N = 32;
    const vs = 0.95;
    const seed = Math.floor(rng() * 50000) + 901;
    const gen = kernel.markovGenerateSync(N, N, N, seed, 3, 520);
    const grid = new Uint8Array(gen.data);

    // Undulating obsidian & deep sand seabed
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const h = Math.max(2, Math.min(6, Math.round(3 + Math.sin(x * 0.25) * 1.3 + Math.cos(z * 0.27) * 1.2)));
        for (let y = 0; y < h; y++) {
          grid[(y * N + z) * N + x] = y === h - 1 ? 8 : 1;
        }
      }
    }

    // Clear dramatic swim-through coral canyon down the center
    setBox(grid, N, 12, 4, 0, 19, 22, N - 1, 0);

    // Twin arching volcanic reef bridges crowned with living 3D Cyclic-CA coral clusters (ID 9 & ID 13)!
    for (const zArch of [10, 22]) {
      for (let x = 5; x <= 26; x++) {
        const t = (x - 15.5) / 10.5;
        const archY = Math.round(18 - t * t * 12);
        setSphere(grid, N, x, archY, zArch, 1.8, 8);
        if (Math.abs(x - 15.5) < 7) {
          grid[(Math.min(N - 1, archY + 2) * N + zArch) * N + x] = (x + zArch) & 1 ? 9 : 13;
        }
      }
    }

    // Towering bioluminescent coral organ-spires flanking the canyon
    const spires = [
      [7, 7, 15], [24, 8, 17], [6, 16, 18], [25, 16, 16], [8, 25, 14], [23, 24, 19],
    ];
    for (const [sx, sz, sh] of spires) {
      setCylinder(grid, N, sx, sz, 2, sh, 2.2, 8);
      setSphere(grid, N, sx, sh, sz, 3.0, 9);
      setSphere(grid, N, sx, sh + 1, sz, 1.8, 13); // Live Hydra / Cyclic-CA core!
      setSphere(grid, N, sx + 1, sh - 3, sz - 1, 1.9, 10); // Prism Glass polyp cap
    }

    const voxVol = createVoxelVolumeObject(kernel, grid, {
      size: N,
      voxelSize: vs,
      origin: [-(N * vs) * 0.5, 0, -(N * vs) * 0.5 - 12],
      name: "BiolumAutomataReef",
    });
    scene.add(voxVol.group);

    // Shimmering underwater caustic light-cones descending from the ocean surface above
    const extraGeos = [];
    const extraMats = [];
    const shaftGeo = new THREE.ConeGeometry(4.5, 34, 16, 1, true);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: "#38f8ff",
      transparent: true,
      opacity: 0.085,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    extraGeos.push(shaftGeo);
    extraMats.push(shaftMat);
    const shafts = [];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(shaftGeo, shaftMat);
      m.name = `reef-caustic-shaft-${i}`;
      m.position.set(-10 + i * 5.2, 22, -6 - (i % 3) * 7);
      m.rotation.z = 0.14;
      m.userData.noCollide = true;
      scene.add(m);
      shafts.push(m);
    }

    // Pulsing bioluminescent voxel jellyfish drifting gracefully around the reef (shatterable!)
    const bellGeo = new THREE.SphereGeometry(1.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const bellMat = new THREE.MeshStandardMaterial({
      color: "#c084fc",
      emissive: "#a855f7",
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.78,
      roughness: 0.2,
    });
    const coreGeo = new THREE.BoxGeometry(0.45, 1.8, 0.45);
    const coreMat = new THREE.MeshBasicMaterial({ color: "#38f8e8" });
    extraGeos.push(bellGeo, coreGeo);
    extraMats.push(bellMat, coreMat);

    const jellies = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(bellGeo, bellMat);
      b.name = `biolum-jelly-${i}`;
      const t = new THREE.Mesh(coreGeo, coreMat);
      t.name = `biolum-jelly-core-${i}`;
      t.position.y = -0.85;
      g.add(b, t);
      g.position.set(-9 + i * 3.6, 11 + (i % 3) * 3.2, -5 - i * 3.2);
      scene.add(g);
      jellies.push({ group: g, baseY: g.position.y, ph: i * 1.4 });
    }

    const motes = createVoxelMotes(rng.fork("plankton"), {
      count: 460,
      box: [36, 26, 40],
      center: [0, 12, -12],
      colors: ["#22f3e8", "#e879f9", "#60a5fa"],
      size: 0.22,
      rise: 0.28,
      sway: 1.1,
    });
    scene.add(motes.points);

    // Live Rust-WASM 3D Cyclic CA stepper (pulses smoothly at ~4 Hz so performance stays 90Hz!)
    let caAccum = 0;
    let caTick = 0;

    const path = makePath([
      [0, 8.5, 9],
      [-2.2, 8.2, 2],
      [1.8, 9.2, -5],
      [0.4, 10.6, -12],
      [-1.8, 12.2, -19],
      [0.8, 13.8, -26],
    ]);

    return {
      scene,
      path,
      duration: 36,
      camera: { fov: 62, near: 0.2, far: 380, lookAhead: 11, sway: 0.45, bank: 0.16 },
      portal: { shape: "circle", radius: 3.4, color: "#22f3e8", glow: 0.24, revealDistance: 120 },
      post: {
        exposure: 1.14,
        bloom: { strength: 0.48, radius: 0.78, threshold: 0.88 },
        grade: { saturation: 1.2, contrast: 1.06, vignette: 0.36 },
      },
      update(dt, elapsed, cam) {
        sky.update(dt, cam);
        const pulse = 0.45 + 0.45 * Math.sin(elapsed * 2.6);
        voxVol.update(dt, pulse, sunDir, getActiveHydraTexture());
        motes.update(elapsed);
        reefGlowA.intensity = 15 + Math.sin(elapsed * 2.6) * 5;
        reefGlowB.intensity = 14 + Math.cos(elapsed * 2.2) * 5;
        for (let i = 0; i < shafts.length; i++) {
          shafts[i].rotation.z = 0.14 + Math.sin(elapsed * 0.6 + i) * 0.05;
        }
        for (const j of jellies) {
          j.group.position.y = j.baseY + Math.sin(elapsed * 1.4 + j.ph) * 1.3;
          const sc = 1 + Math.sin(elapsed * 3.0 + j.ph) * 0.12;
          j.group.scale.set(sc, 1 / sc, sc);
        }
        // Step Rust-WASM 3D Cyclic Cellular Automaton live!
        caAccum += dt;
        if (caAccum >= 0.28) {
          caAccum = 0;
          caTick++;
          const res = kernel.stepCaSandSync(grid, N, N, N, caTick, 1, pulse);
          if (res && res.changed > 0) {
            // Incrementally rebuild 2 sub-chunks per tick for silky 90Hz Quest 3 smoothness!
            const idx = caTick & 7;
            voxVol.rebuildSubChunk(idx & 1, (idx >> 2) & 1, (idx >> 1) & 1);
            const idx2 = (caTick + 3) & 7;
            voxVol.rebuildSubChunk(idx2 & 1, (idx2 >> 2) & 1, (idx2 >> 1) & 1);
          }
        }
      },
      dispose() {
        voxVol.dispose();
        sky.dispose();
        motes.dispose();
        for (const g of extraGeos) g.dispose();
        for (const m of extraMats) m.dispose();
      },
    };
  },
};

export default world;
