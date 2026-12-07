// Masterpiece Voxel World #5: Shatter Glass Citadel
// Futuristic micro-voxel metropolis of Prism Glass towers, Obsidian sky-bridges,
// Copper spires, live Hydra billboards, and dozens of shatterable sky-pylons & Plasma Charges!
import * as THREE from "three";
import { makePath } from "../kit/core.js";
import {
  ensureWorldVoxelKernel,
  setBox,
  createVoxelVolumeObject,
  createVoxelSkyDome,
  createVoxelMotes,
  getActiveHydraTexture,
} from "./_voxel-world-kit.js";

const world = {
  id: "shatter-glass-citadel",
  name: "Shatter Glass Citadel",
  category: "city",
  weirdness: 0.52,
  async build(ctx) {
    const { rng } = ctx;
    const kernel = await ensureWorldVoxelKernel();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090d1f");
    scene.fog = new THREE.FogExp2("#121a38", 0.0082);

    const sunDir = new THREE.Vector3(0.42, 0.48, -0.77).normalize();
    const sky = createVoxelSkyDome({
      top: "#080e26",
      mid: "#2d2658",
      bot: "#090b18",
      sunDir: [0.42, 0.48, -0.77],
      sunCol: "#ff88c8",
      stars: 0.72,
    });
    scene.add(sky.mesh);

    const hemi = new THREE.HemisphereLight("#93c5fd", "#2b1640", 1.25);
    scene.add(hemi);
    const citySun = new THREE.DirectionalLight("#f5d0fe", 1.9);
    citySun.position.set(24, 38, -32);
    scene.add(citySun);
    const plazaGlowA = new THREE.PointLight("#38f8e8", 18, 42, 1.3);
    plazaGlowA.position.set(0, 10, -8);
    scene.add(plazaGlowA);
    const plazaGlowB = new THREE.PointLight("#f472b6", 16, 40, 1.35);
    plazaGlowB.position.set(0, 18, -22);
    scene.add(plazaGlowB);

    // Rust-WASM Shatter Citadel skyline (style=2) + sculpted central avenue & sky-bridges!
    const N = 32;
    const vs = 1.05;
    const seed = Math.floor(rng() * 55000) + 2077;
    const mk = kernel.markovGenerateSync(N, N, N, seed, 2, 700);
    const grid = new Uint8Array(mk.data);

    // Polished obsidian sky-plaza deck + neon cyan boulevard lane
    setBox(grid, N, 0, 0, 0, N - 1, 1, N - 1, 8);
    setBox(grid, N, 12, 1, 0, 19, 1, N - 1, 1);
    setBox(grid, N, 15, 1, 0, 16, 1, N - 1, 9);

    // Clear dramatic central boulevard so rail & player sprint right through towering glass skyscrapers!
    setBox(grid, N, 11, 2, 0, 20, 31, N - 1, 0);

    // Sculpted flanking Prism Glass & Obsidian skyscrapers with live Hydra mega-screens & Plasma Cores!
    const towers = [
      [3, 4, 8, 9, 25],
      [23, 4, 28, 9, 27],
      [2, 13, 9, 19, 30],
      [22, 13, 29, 19, 28],
      [4, 22, 9, 28, 22],
      [22, 22, 28, 28, 24],
    ];
    for (const [x0, z0, x1, z1, h] of towers) {
      setBox(grid, N, x0, 2, z0, x1, h, z1, 10); // Prism Glass facade
      // Obsidian corner structural exoskeleton columns
      for (const cx of [x0, x1]) {
        for (const cz of [z0, z1]) {
          setBox(grid, N, cx, 2, cz, cx, h + 1, cz, 8);
        }
      }
      // Copper mechanical sky-floors every 6 levels + glowing Biolum crown
      for (let fy = 6; fy < h; fy += 6) {
        setBox(grid, N, x0, fy, z0, x1, fy, z1, 11);
      }
      setBox(grid, N, x0 + 1, h + 1, z0 + 1, x1 - 1, h + 1, z1 - 1, 9);
      // Street-facing Live Hydra o0 holographic billboard panel!
      const faceX = x0 < 15 ? x1 : x0;
      setBox(grid, N, faceX, 8, z0 + 1, faceX, 14, z1 - 1, 13);
      // Volatile Plasma Charge core embedded on lobby terrace (ready for Slot 8 detonation!)
      grid[(4 * N + Math.floor((z0 + z1) / 2)) * N + faceX] = 14;
    }

    // Dual aerial Prism Glass + Copper sky-bridges spanning the boulevard!
    setBox(grid, N, 9, 12, 14, 22, 13, 17, 10);
    setBox(grid, N, 9, 12, 14, 22, 12, 14, 11);
    setBox(grid, N, 9, 12, 17, 22, 12, 17, 11);
    setBox(grid, N, 9, 21, 6, 22, 22, 8, 9);

    const voxVol = createVoxelVolumeObject(kernel, grid, {
      size: N,
      voxelSize: vs,
      origin: [-(N * vs) * 0.5, 0, -(N * vs) * 0.5 - 12],
      name: "ShatterGlassCitadel",
    });
    scene.add(voxVol.group);

    // Extended glossy sky-plaza promenade + 10 individually shatterable glass/crystal obelisks!
    const extraGeos = [];
    const extraMats = [];
    const deckGeo = new THREE.BoxGeometry(44, 1.0, 52);
    const deckMat = new THREE.MeshStandardMaterial({
      color: "#111827",
      roughness: 0.28,
      metalness: 0.65,
    });
    const pylonGeo = new THREE.BoxGeometry(1.3, 4.6, 1.3);
    const pylonMat = new THREE.MeshPhysicalMaterial({
      color: "#67e8f9",
      emissive: "#0ea5e9",
      emissiveIntensity: 0.85,
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.82,
    });
    const chargeGeo = new THREE.IcosahedronGeometry(0.75, 0);
    const chargeMat = new THREE.MeshStandardMaterial({
      color: "#ff3366",
      emissive: "#ff1155",
      emissiveIntensity: 2.1,
      roughness: 0.15,
    });
    extraGeos.push(deckGeo, pylonGeo, chargeGeo);
    extraMats.push(deckMat, pylonMat, chargeMat);

    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.name = "citadel-sky-plaza-floor";
    deck.position.set(0, 1.6, 8);
    scene.add(deck);

    const shatterTargets = [];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 4 - Math.floor(i / 2) * 7.5;
      const py = new THREE.Mesh(pylonGeo, pylonMat);
      py.name = `citadel-glass-pylon-${i}`;
      py.position.set(side * 4.4, 4.5, z);
      scene.add(py);

      const ch = new THREE.Mesh(chargeGeo, chargeMat);
      ch.name = `citadel-plasma-core-${i}`;
      ch.position.set(side * 4.4, 7.6, z);
      scene.add(ch);
      shatterTargets.push(ch);
    }

    const motes = createVoxelMotes(rng.fork("neon"), {
      count: 400,
      box: [34, 30, 44],
      center: [0, 15, -12],
      colors: ["#38f8e8", "#f472b6", "#a78bfa"],
      size: 0.22,
      rise: 0.55,
    });
    scene.add(motes.points);

    // Exhilarating skyscraper boulevard flight threading beneath & above the glowing sky-bridges!
    const path = makePath([
      [0, 6.2, 14],
      [1.8, 6.5, 4],
      [-2.0, 8.2, -5],
      [0, 9.4, -12],
      [2.2, 16.5, -18],
      [-1.5, 19.8, -24],
      [0, 24.5, -28],
    ]);

    return {
      scene,
      path,
      duration: 34,
      camera: { fov: 64, near: 0.2, far: 450, lookAhead: 12, sway: 0.32, bank: 0.2 },
      portal: { shape: "circle", radius: 3.6, color: "#f472b6", glow: 0.24, revealDistance: 130 },
      post: {
        exposure: 1.14,
        bloom: { strength: 0.46, radius: 0.72, threshold: 0.88 },
        grade: { saturation: 1.2, contrast: 1.08, vignette: 0.3 },
      },
      update(dt, elapsed, cam) {
        sky.update(dt, cam);
        voxVol.update(dt, 0.38 + 0.22 * Math.sin(elapsed * 2.8), sunDir, getActiveHydraTexture());
        motes.update(elapsed);
        plazaGlowA.intensity = 16 + Math.sin(elapsed * 3.0) * 4;
        plazaGlowB.intensity = 14 + Math.cos(elapsed * 2.5) * 4;
        for (let i = 0; i < shatterTargets.length; i++) {
          shatterTargets[i].rotation.x = elapsed * 1.4 + i;
          shatterTargets[i].rotation.y = elapsed * 1.9 + i;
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
