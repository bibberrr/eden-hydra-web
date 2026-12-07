// Masterpiece Voxel World #1: The Markov Obsidian Nave
// Procedural Rust-WASM MarkovJunior Gothic obsidian cathedral with vaulted ribs,
// Prism Glass rose windows, bioluminescent veins, live Hydra altar, and shatterable reliquaries.
import * as THREE from "three";
import { makePath } from "../kit/core.js";
import {
  ensureWorldVoxelKernel,
  setBox,
  setCylinder,
  createVoxelVolumeObject,
  createVoxelSkyDome,
  createVoxelMotes,
  getActiveHydraTexture,
} from "./_voxel-world-kit.js";

const world = {
  id: "markov-cathedral",
  name: "The Markov Obsidian Nave",
  category: "interior",
  weirdness: 0.48,
  async build(ctx) {
    const { rng } = ctx;
    const kernel = await ensureWorldVoxelKernel();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#070914");
    scene.fog = new THREE.FogExp2("#0b1024", 0.0115);

    const sunDir = new THREE.Vector3(0.32, 0.72, -0.62).normalize();
    const sky = createVoxelSkyDome({
      top: "#050712",
      mid: "#151a38",
      bot: "#060811",
      sunDir: [0.32, 0.72, -0.62],
      sunCol: "#70e8ff",
      stars: 0.65,
    });
    scene.add(sky.mesh);

    // Rich cathedral lighting: cool blue skylight + warm golden altar/brazier glow
    const hemi = new THREE.HemisphereLight("#8cb8ff", "#261830", 1.15);
    scene.add(hemi);
    const dirLight = new THREE.DirectionalLight("#c8e2ff", 1.85);
    dirLight.position.set(18, 42, -26);
    scene.add(dirLight);
    const altarLight = new THREE.PointLight("#28ffe8", 18, 42, 1.4);
    altarLight.position.set(0, 7.5, -18);
    scene.add(altarLight);
    const roseLight = new THREE.PointLight("#a855f7", 16, 46, 1.3);
    roseLight.position.set(0, 17, -26);
    scene.add(roseLight);

    // Build 32^3 Rust-WASM MarkovJunior cathedral core + sculptural Gothic detailing!
    const N = 32;
    const vs = 1.05; // 33.6m tall/wide soaring cathedral nave!
    const seed = Math.floor(rng() * 60000) + 1337;
    const mk = kernel.markovGenerateSync(N, N, N, seed, 0, 720);
    const grid = new Uint8Array(mk.data);

    // Clear grand walkable central nave aisle & carve lofty pointed Gothic vaults
    setBox(grid, N, 0, 0, 0, N - 1, 1, N - 1, 8); // Polished obsidian stone floor
    // Inlaid golden copper + bioluminescent nave runway
    setBox(grid, N, 14, 1, 1, 17, 1, N - 2, 1);
    setBox(grid, N, 15, 1, 2, 16, 1, N - 4, 11);
    for (let z = 3; z < N - 4; z += 4) {
      grid[(1 * N + z) * N + 15] = 9;
      grid[(1 * N + z) * N + 16] = 9;
    }

    // Hollow central nave corridor so camera rail & FPS explorer glide cleanly through!
    setBox(grid, N, 10, 2, 0, 21, 22, N - 3, 0);

    // Sculpted Gothic pointed vault arches & buttressed obsidian ribs every 5 bays
    for (let z = 3; z <= 27; z += 5) {
      for (const side of [-1, 1]) {
        const px = side < 0 ? 8 : 23;
        // Fluted obsidian column
        setBox(grid, N, px - 1, 2, z - 1, px + 1, 19, z + 1, 8);
        // Glowing copper & bioluminescent capital rings
        setBox(grid, N, px - 1, 5, z - 1, px + 1, 5, z + 1, 11);
        setBox(grid, N, px - 1, 14, z - 1, px + 1, 14, z + 1, 9);
        // Side-aisle clerestory Prism Glass lancet windows
        const wx = side < 0 ? 3 : 28;
        setBox(grid, N, wx, 2, z - 2, wx, 24, z + 2, 8);
        setBox(grid, N, wx, 6, z - 1, wx, 18, z + 1, 10);
      }
      // Pointed Gothic overhead vault arch connecting left & right piers
      for (let x = 8; x <= 23; x++) {
        const dx = Math.abs(x - 15.5) / 7.5;
        const archY = Math.round(28 - dx * dx * 9.5);
        for (let y = archY; y <= Math.min(N - 1, archY + 2); y++) {
          grid[(y * N + z) * N + x] = y === archY ? 11 : 8;
        }
        // Keystone bioluminescent crown at vault apex
        if (Math.abs(x - 15.5) <= 1.0) {
          grid[(Math.min(N - 1, archY) * N + z) * N + x] = 9;
        }
      }
    }

    // Monumental Apse Wall & Stained Prism-Glass Rose Window at the far end (z = 2..3 -> local -Z)
    setBox(grid, N, 4, 2, 2, 27, 29, 3, 8);
    for (let y = 10; y <= 24; y++) {
      for (let x = 9; x <= 22; x++) {
        const r = Math.hypot(x - 15.5, y - 17);
        if (r <= 6.2) {
          const spoke = Math.abs(((Math.atan2(y - 17, x - 15.5) + Math.PI) / (Math.PI / 4)) % 1 - 0.5);
          let mat = 10; // Prism Glass
          if (r < 1.6) mat = 13; // Live Hydra Rose Core!
          else if (Math.abs(r - 4.0) < 0.55 || spoke < 0.08) mat = 11; // Golden tracery
          else if (((Math.floor(r * 2) + x + y) & 3) === 0) mat = 9; // Biolum crystal petal
          grid[(y * N + 2) * N + x] = mat;
          grid[(y * N + 3) * N + x] = mat;
        }
      }
    }

    // Stepped Obsidian Sanctum Dais & Live Hydra Block Altar
    setBox(grid, N, 11, 2, 5, 20, 3, 10, 8);
    setBox(grid, N, 13, 4, 6, 18, 4, 9, 11);
    setBox(grid, N, 14, 5, 7, 17, 7, 8, 13); // Live Hydra o0 reactive altar monolith!
    setCylinder(grid, N, 12.5, 7.5, 4, 8, 1.0, 9);
    setCylinder(grid, N, 18.5, 7.5, 4, 8, 1.0, 9);

    const volOrigin = [-(N * vs) * 0.5, 0, -(N * vs) * 0.5 - 12];
    const voxVol = createVoxelVolumeObject(kernel, grid, {
      size: N,
      voxelSize: vs,
      origin: volOrigin,
      name: "MarkovCathedralNave",
    });
    scene.add(voxVol.group);

    // Extended walkable stone promenade floor so FPS players can approach from outside the nave
    const approachGeo = new THREE.BoxGeometry(36, 1.2, 40);
    const approachMat = new THREE.MeshStandardMaterial({
      color: "#151929",
      roughness: 0.72,
      metalness: 0.25,
    });
    const approachFloor = new THREE.Mesh(approachGeo, approachMat);
    approachFloor.name = "cathedral-promenade-floor";
    approachFloor.position.set(0, 1.5, 16);
    scene.add(approachFloor);

    // Handcrafted shatterable glowing crystal reliquaries flanking the nave (targets for Slot 8 Shatter!)
    const extraGeos = [approachGeo];
    const extraMats = [approachMat];
    const relGeo = new THREE.OctahedronGeometry(0.95, 0);
    const relMat = new THREE.MeshStandardMaterial({
      color: "#38f8e8",
      emissive: "#14b8a6",
      emissiveIntensity: 1.45,
      roughness: 0.16,
      metalness: 0.3,
    });
    const pedGeo = new THREE.BoxGeometry(1.4, 2.2, 1.4);
    const pedMat = new THREE.MeshStandardMaterial({
      color: "#1e2235",
      roughness: 0.5,
      metalness: 0.55,
    });
    extraGeos.push(relGeo, pedGeo);
    extraMats.push(relMat, pedMat);
    const crystals = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -2 - Math.floor(i / 2) * 8.5;
      const ped = new THREE.Mesh(pedGeo, pedMat);
      ped.name = `cathedral-pedestal-${i}`;
      ped.position.set(side * 5.2, 3.1, z);
      scene.add(ped);
      const crys = new THREE.Mesh(relGeo, relMat);
      crys.name = `cathedral-reliquary-crystal-${i}`;
      crys.position.set(side * 5.2, 5.1, z);
      scene.add(crys);
      crystals.push(crys);
    }

    // Floating holographic prism beacon above the Hydra Altar
    const haloGeo = new THREE.TorusGeometry(2.6, 0.09, 10, 48);
    const haloMat = new THREE.MeshBasicMaterial({
      color: "#38f8e8",
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    extraGeos.push(haloGeo);
    extraMats.push(haloMat);
    const altarHalo = new THREE.Mesh(haloGeo, haloMat);
    altarHalo.name = "cathedral-altar-halo";
    altarHalo.position.set(0, 11.2, -20.6);
    altarHalo.userData.noCollide = true;
    scene.add(altarHalo);

    const motes = createVoxelMotes(rng.fork("motes"), {
      count: 420,
      box: [28, 24, 42],
      center: [0, 12, -12],
      colors: ["#38f8e8", "#c084fc", "#fbbf24"],
      size: 0.24,
      rise: 0.45,
    });
    scene.add(motes.points);

    // Sweeping architectural nave glide from entrance through vaulted arches toward Rose Window
    const path = makePath([
      [0, 5.8, 12],
      [0.6, 5.5, 4],
      [-1.4, 5.8, -4],
      [1.2, 7.2, -11],
      [0, 10.6, -17],
      [0, 15.2, -21.5],
      [0, 17.5, -24.5],
    ]);

    return {
      scene,
      path,
      duration: 34,
      camera: { fov: 62, near: 0.2, far: 420, lookAhead: 11, sway: 0.32, bank: 0.14 },
      portal: { shape: "circle", radius: 3.4, color: "#38f8e8", glow: 0.22, revealDistance: 120 },
      post: {
        exposure: 1.12,
        bloom: { strength: 0.42, radius: 0.72, threshold: 0.92 },
        grade: { saturation: 1.15, contrast: 1.06, vignette: 0.34 },
      },
      update(dt, elapsed, cam) {
        sky.update(dt, cam);
        voxVol.update(dt, 0.32 + 0.18 * Math.sin(elapsed * 2.1), sunDir, getActiveHydraTexture());
        motes.update(elapsed);
        altarHalo.rotation.y = elapsed * 0.7;
        altarHalo.rotation.x = Math.sin(elapsed * 0.9) * 0.32;
        altarLight.intensity = 17 + Math.sin(elapsed * 3.1) * 3.5;
        for (let i = 0; i < crystals.length; i++) {
          crystals[i].rotation.y = elapsed * 0.9 + i;
          crystals[i].position.y = 5.1 + Math.sin(elapsed * 2.2 + i * 1.1) * 0.28;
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
