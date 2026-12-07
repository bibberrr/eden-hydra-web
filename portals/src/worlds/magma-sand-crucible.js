// Masterpiece Voxel World #4: The Falling-Sand Crucible
// Active volcanic alchemical cauldron driven LIVE by 30Hz Rust-WASM 3D Falling-Sand & Fluid Physics:
// Lava waterfalls collide with glacial Water jets to forge Obsidian bridges & rising Steam clouds!
import * as THREE from "three";
import { makePath } from "../kit/core.js";
import {
  ensureWorldVoxelKernel,
  setBox,
  setCylinder,
  setSphere,
  createVoxelVolumeObject,
  createVoxelSkyDome,
  createVoxelMotes,
  getActiveHydraTexture,
} from "./_voxel-world-kit.js";

const world = {
  id: "magma-sand-crucible",
  name: "The Falling-Sand Crucible",
  category: "alien",
  weirdness: 0.72,
  async build(ctx) {
    const { rng } = ctx;
    const kernel = await ensureWorldVoxelKernel();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#160809");
    scene.fog = new THREE.FogExp2("#280e10", 0.0115);

    const sunDir = new THREE.Vector3(-0.35, 0.58, -0.74).normalize();
    const sky = createVoxelSkyDome({
      top: "#0e0610",
      mid: "#4a1712",
      bot: "#1a0605",
      sunDir: [-0.35, 0.58, -0.74],
      sunCol: "#ff7a30",
      stars: 0.35,
    });
    scene.add(sky.mesh);

    const hemi = new THREE.HemisphereLight("#ffaa66", "#2a0c10", 1.15);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight("#ffd4a8", 1.65);
    keyLight.position.set(-18, 34, -22);
    scene.add(keyLight);
    const magmaLight = new THREE.PointLight("#ff521a", 24, 44, 1.35);
    magmaLight.position.set(-5, 9, -10);
    scene.add(magmaLight);
    const waterLight = new THREE.PointLight("#38bdf8", 16, 38, 1.4);
    waterLight.position.set(6, 11, -12);
    scene.add(waterLight);

    // Build 32^3 tiered volcanic amphitheater + dual Lava & Water spouts + golden Sand hourglass chutes!
    const N = 32;
    const vs = 0.92;
    const grid = new Uint8Array(N * N * N);

    // Tiered obsidian/basalt crucible bowl with raised outer viewing amphitheater
    const cx = 15.5, cz = 15.5;
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - cx, z - cz);
        if (d > 15.2) continue;
        let topY = 3;
        if (d > 11.5) topY = 12; // Elevated observation catwalk rim!
        else if (d > 8.5) topY = 7; // Stepped inner ledge
        else topY = 2; // Deep molten reaction basin floor
        for (let y = 0; y <= topY; y++) {
          const mat = y === topY && d > 11.5 ? 11 : y < 2 ? 8 : 1; // Copper rim walkways, Obsidian floor, Stone walls
          grid[(y * N + z) * N + x] = mat;
        }
      }
    }

    // Left Volcano Smelter Spout pouring molten Lava (ID 5) into basin
    setCylinder(grid, N, 6, 15, 10, 26, 3.0, 8);
    setBox(grid, N, 7, 19, 14, 12, 20, 16, 11); // Copper spout trough
    setBox(grid, N, 6, 21, 14, 12, 23, 16, 5); // Molten Lava charge

    // Right Cryo-Aqueduct Spout pouring glacial Water (ID 4) to clash with Lava -> Obsidian + Steam!
    setCylinder(grid, N, 25, 15, 10, 26, 3.0, 8);
    setBox(grid, N, 19, 19, 14, 24, 20, 16, 10); // Prism Glass aqueduct trough
    setBox(grid, N, 19, 21, 14, 25, 23, 16, 4); // Glacial Water charge

    // North Golden Hourglass Chute dropping Falling Sand (ID 3) + central Biolum/Hydra monolith
    setCylinder(grid, N, 15.5, 6, 11, 27, 2.8, 11);
    setSphere(grid, N, 15.5, 23, 8, 2.4, 3); // Falling Sand reservoir
    setBox(grid, N, 14, 3, 14, 17, 7, 17, 8); // Central reaction anvil
    setBox(grid, N, 15, 8, 15, 16, 9, 16, 13); // Live Hydra Alchemical Core!

    // Initial basin pools so lava + water immediately react on frame 1!
    setBox(grid, N, 9, 3, 12, 13, 4, 19, 5);
    setBox(grid, N, 18, 3, 12, 22, 4, 19, 4);
    setBox(grid, N, 14, 10, 8, 17, 13, 11, 3);

    // Run 8 warm-up Rust WASM ticks so waterfalls & obsidian crusts are already dramatic at load time!
    for (let t = 1; t <= 8; t++) {
      kernel.stepCaSandSync(grid, N, N, N, t, 0, 0.45);
    }

    const voxVol = createVoxelVolumeObject(kernel, grid, {
      size: N,
      voxelSize: vs,
      origin: [-(N * vs) * 0.5, 0, -(N * vs) * 0.5 - 10],
      name: "MagmaSandCrucible",
    });
    scene.add(voxVol.group);

    // Surrounding floating basalt forge rings & shatterable plasma-forge capacitors
    const extraGeos = [];
    const extraMats = [];
    const ringGeo = new THREE.TorusGeometry(16.5, 0.32, 10, 48);
    const ringMat = new THREE.MeshStandardMaterial({
      color: "#d97706",
      emissive: "#ff6b1a",
      emissiveIntensity: 0.9,
      metalness: 0.78,
      roughness: 0.28,
    });
    const capGeo = new THREE.OctahedronGeometry(1.15, 0);
    const capMat = new THREE.MeshStandardMaterial({
      color: "#ff5500",
      emissive: "#ff3300",
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    extraGeos.push(ringGeo, capGeo);
    extraMats.push(ringMat, capMat);

    const forgeRing = new THREE.Mesh(ringGeo, ringMat);
    forgeRing.name = "crucible-forge-ring";
    forgeRing.rotation.x = Math.PI * 0.5;
    forgeRing.position.set(0, 17.5, -10);
    forgeRing.userData.noCollide = true;
    scene.add(forgeRing);

    const capacitors = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const m = new THREE.Mesh(capGeo, capMat);
      m.name = `crucible-plasma-capacitor-${i}`;
      m.position.set(Math.cos(a) * 12.2, 14.2, -10 + Math.sin(a) * 12.2);
      scene.add(m);
      capacitors.push({ mesh: m, a });
    }

    const motes = createVoxelMotes(rng.fork("embers"), {
      count: 440,
      box: [36, 26, 36],
      center: [0, 14, -10],
      colors: ["#ff6b2b", "#fbbf24", "#67e8f9"],
      size: 0.24,
      rise: 1.35,
      sway: 0.75,
    });
    scene.add(motes.points);

    let simAccum = 0;
    let simTick = 10;

    // Sweeping elevated rim tour diving over the molten lava/water reaction anvil
    const path = makePath([
      [0, 16.5, 9],
      [9.5, 16.2, 2],
      [11.0, 15.6, -9.5],
      [5.5, 14.4, -19.5],
      [-7.5, 15.8, -19.0],
      [-11.2, 16.4, -8.5],
      [-4.5, 17.2, 3.0],
    ]);

    return {
      scene,
      path,
      duration: 34,
      camera: { fov: 62, near: 0.2, far: 420, lookAhead: 11, sway: 0.35, bank: 0.16 },
      portal: { shape: "circle", radius: 3.4, color: "#ff6b2b", glow: 0.26, revealDistance: 120 },
      post: {
        exposure: 1.12,
        bloom: { strength: 0.5, radius: 0.74, threshold: 0.86 },
        grade: { saturation: 1.18, contrast: 1.08, vignette: 0.34 },
      },
      update(dt, elapsed, cam) {
        sky.update(dt, cam);
        voxVol.update(dt, 0.35 + 0.25 * Math.sin(elapsed * 3.2), sunDir, getActiveHydraTexture());
        motes.update(elapsed);
        forgeRing.rotation.z = elapsed * 0.24;
        magmaLight.intensity = 22 + Math.sin(elapsed * 6.5) * 4.5;
        for (let i = 0; i < capacitors.length; i++) {
          const c = capacitors[i];
          c.mesh.rotation.y = elapsed * 1.3 + i;
          c.mesh.position.y = 14.2 + Math.sin(elapsed * 2.4 + i) * 0.45;
        }
        // Live Rust-WASM 3D Falling-Sand + Lava/Water Obsidian Reaction loop!
        simAccum += dt;
        if (simAccum >= 0.085) {
          simAccum = 0;
          simTick++;
          // Continuously top-up spouts every 6 ticks so the cauldron never runs dry!
          if (simTick % 6 === 0) {
            setBox(grid, N, 11, 20, 14, 12, 22, 16, 5); // Lava spout
            setBox(grid, N, 19, 20, 14, 20, 22, 16, 4); // Water spout
            setBox(grid, N, 15, 22, 8, 16, 23, 9, 3); // Sand spout
          }
          const r = kernel.stepCaSandSync(grid, N, N, N, simTick, 0, 0.4);
          if (r && r.changed > 0) {
            const idx = simTick & 7;
            voxVol.rebuildSubChunk(idx & 1, (idx >> 2) & 1, (idx >> 1) & 1);
            const idx2 = (simTick + 2) & 7;
            voxVol.rebuildSubChunk(idx2 & 1, (idx2 >> 2) & 1, (idx2 >> 1) & 1);
            const idx3 = (simTick + 5) & 7;
            voxVol.rebuildSubChunk(idx3 & 1, (idx3 >> 2) & 1, (idx3 >> 1) & 1);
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
