// Masterpiece Voxel World #2: Seed-16 Living Terrarium
// Floating deterministic 16-bit seed micro-voxel biosphere island with emerald terraces,
// cascading waterfalls, golden beaches, glowing forest lanterns, and orbiting voxel birds.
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
  id: "small-world-terrarium",
  name: "Seed-16 Living Terrarium",
  category: "wilderness",
  weirdness: 0.34,
  async build(ctx) {
    const { rng } = ctx;
    const kernel = await ensureWorldVoxelKernel();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#264f78");
    scene.fog = new THREE.FogExp2("#4a82a8", 0.0068);

    const sunDir = new THREE.Vector3(0.55, 0.62, -0.56).normalize();
    const sky = createVoxelSkyDome({
      top: "#16427a",
      mid: "#7ec4e2",
      bot: "#1d3a5c",
      sunDir: [0.55, 0.62, -0.56],
      sunCol: "#ffe5a3",
      stars: 0.08,
    });
    scene.add(sky.mesh);

    const hemi = new THREE.HemisphereLight("#d8f3ff", "#2e4a2b", 1.35);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight("#fff1cc", 2.25);
    sun.position.set(28, 36, -26);
    scene.add(sun);
    const pondLight = new THREE.PointLight("#38f8e8", 11, 32, 1.5);
    pondLight.position.set(0, 11, -10);
    scene.add(pondLight);

    // Generate lush deterministic 16-bit seed biosphere via Rust WASM Markov Terrarium style (style=1)
    const N = 32;
    const vs = 0.92; // ~29.4m floating island!
    const seed16 = (Math.floor(rng() * 65535) & 0xffff) || 4096;
    const gen = kernel.markovGenerateSync(N, N, N, seed16, 1, 560);
    const grid = new Uint8Array(gen.data);

    // Sculpt a dramatic floating tapered stone under-island + terraced emerald meadows + alpine pool!
    const cx = 15.5, cz = 15.5;
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const dx = x - cx, dz = z - cz;
        const dist = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const rim = 13.4 + Math.sin(angle * 3 + seed16 * 0.01) * 1.4 + Math.cos(angle * 5) * 0.7;
        if (dist > rim) {
          for (let y = 0; y < N; y++) grid[(y * N + z) * N + x] = 0;
          continue;
        }
        const n = Math.sin(x * 0.28 + seed16) * Math.cos(z * 0.26) * 2.2 + Math.sin((x + z) * 0.18) * 1.4;
        const topY = Math.max(8, Math.min(20, Math.round(11 + (1 - dist / rim) * 5.2 + n)));
        const botY = Math.max(1, Math.round(2 + Math.pow(dist / rim, 1.6) * 8.5));
        for (let y = 0; y < N; y++) {
          if (y < botY || y > topY) {
            grid[(y * N + z) * N + x] = 0;
          } else if (y === topY) {
            grid[(y * N + z) * N + x] = topY <= 10 ? 3 : 2; // Golden Sand shore vs Lush Emerald Soil
          } else if (y >= topY - 2) {
            grid[(y * N + z) * N + x] = 1; // Stratified Stone
          } else {
            grid[(y * N + z) * N + x] = y < botY + 2 ? 8 : 1; // Deep Obsidian root keel
          }
        }
      }
    }

    // Carve clear turquoise mountain spring lagoon & cascading waterfall spillway off the front rim!
    setSphere(grid, N, 15.5, 15.5, 14.5, 4.8, 0);
    for (let y = 11; y <= 14; y++) {
      for (let z = 10; z <= 19; z++) {
        for (let x = 11; x <= 20; x++) {
          if (Math.hypot(x - 15.5, z - 14.5) <= 4.6) {
            grid[(y * N + z) * N + x] = 4; // Crystal Water pool
          }
        }
      }
    }
    // Cascading waterfall channel pouring down front cliff (z = 19..28)
    for (let z = 19; z <= 27; z++) {
      const yTop = Math.max(2, 14 - Math.max(0, z - 22) * 3);
      setBox(grid, N, 14, Math.max(0, yTop - 3), z, 16, yTop, z, 4);
    }

    // Handcrafted micro-voxel grove of bioluminescent terrarium trees & golden shrine pavilion!
    const treeSpots = [
      [8, 10], [22, 9], [9, 21], [23, 19], [16, 7], [6, 15], [25, 14],
    ];
    for (const [tx, tz] of treeSpots) {
      let groundY = 12;
      for (let y = N - 1; y >= 4; y--) {
        if (grid[(y * N + tz) * N + tx] > 0) {
          groundY = y;
          break;
        }
      }
      const h = 4 + ((tx * 7 + tz * 3) % 4);
      setCylinder(grid, N, tx, tz, groundY + 1, groundY + h, 0.7, 12); // Wood trunk
      setSphere(grid, N, tx, groundY + h + 1, tz, 2.3, 2); // Lush canopy
      grid[(Math.min(N - 1, groundY + h + 2) * N + tz) * N + tx] = 9; // Biolum blossom crown!
    }
    // Small crystalline observatory arch beside the lagoon (live Hydra o0 centerpiece!)
    setBox(grid, N, 13, 15, 8, 13, 19, 8, 11);
    setBox(grid, N, 18, 15, 8, 18, 19, 8, 11);
    setBox(grid, N, 13, 20, 8, 18, 20, 8, 10);
    setBox(grid, N, 15, 16, 8, 16, 18, 8, 13);

    const voxVol = createVoxelVolumeObject(kernel, grid, {
      size: N,
      voxelSize: vs,
      origin: [-(N * vs) * 0.5, 0, -(N * vs) * 0.5 - 10],
      biomeSoilRgb: [0.22, 0.64, 0.30], // Vibrant sunlit emerald meadow moss!
      name: "Seed16TerrariumIsland",
    });
    scene.add(voxVol.group);

    // Floating smaller satellite moss islets + shatterable sky-crystals around the main terrarium
    const extraGeos = [];
    const extraMats = [];
    const isletGeo = new THREE.BoxGeometry(2.4, 1.5, 2.4);
    const isletMat = new THREE.MeshStandardMaterial({ color: "#2d7d46", roughness: 0.72, metalness: 0.08 });
    const crystalGeo = new THREE.OctahedronGeometry(0.85, 0);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: "#52ffd8",
      emissive: "#14b8a6",
      emissiveIntensity: 1.3,
      roughness: 0.15,
    });
    extraGeos.push(isletGeo, crystalGeo);
    extraMats.push(isletMat, crystalMat);

    const floaters = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const dist = 17.5 + (i % 2) * 3.5;
      const g = new THREE.Group();
      const baseM = new THREE.Mesh(isletGeo, isletMat);
      baseM.name = `terrarium-islet-${i}`;
      const crM = new THREE.Mesh(crystalGeo, crystalMat);
      crM.name = `terrarium-crystal-${i}`;
      crM.position.y = 1.6;
      g.add(baseM, crM);
      g.position.set(Math.cos(a) * dist, 12 + (i % 3) * 2.4, -10 + Math.sin(a) * dist);
      scene.add(g);
      floaters.push({ group: g, baseY: g.position.y, phase: i * 1.1 });
    }

    // Orbiting flock of crisp multi-voxel birds circling above the terrarium!
    const birdGeo = new THREE.BoxGeometry(0.55, 0.14, 0.24);
    const birdMat = new THREE.MeshStandardMaterial({ color: "#fef3c7", emissive: "#f59e0b", emissiveIntensity: 0.35 });
    extraGeos.push(birdGeo);
    extraMats.push(birdMat);
    const birdCount = 18;
    const birds = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
    birds.name = "terrarium-voxel-birds";
    birds.userData.noCollide = true;
    scene.add(birds);
    const dummy = new THREE.Object3D();

    const motes = createVoxelMotes(rng.fork("pollen"), {
      count: 340,
      box: [36, 22, 36],
      center: [0, 14, -10],
      colors: ["#fef08a", "#67e8f9", "#86efac"],
      size: 0.22,
      rise: 0.38,
    });
    scene.add(motes.points);

    // Scenic sweeping orbital approach descending across the waterfall into the emerald lagoon!
    const path = makePath([
      [14, 19.5, 11],
      [9.5, 16.5, 4.5],
      [2.5, 15.6, -1.5],
      [-5.5, 16.2, -7.5],
      [-7.2, 18.0, -15.5],
      [1.2, 19.2, -20.5],
      [8.5, 17.4, -13.5],
    ]);

    return {
      scene,
      path,
      duration: 36,
      camera: { fov: 60, near: 0.2, far: 450, lookAhead: 12, sway: 0.35, bank: 0.18 },
      portal: { shape: "circle", radius: 3.4, color: "#67e8f9", glow: 0.2, revealDistance: 130 },
      post: {
        exposure: 1.08,
        bloom: { strength: 0.32, radius: 0.65, threshold: 1.0 },
        grade: { saturation: 1.18, contrast: 1.04, vignette: 0.24 },
      },
      update(dt, elapsed, cam) {
        sky.update(dt, cam);
        voxVol.update(dt, 0.28 + 0.14 * Math.sin(elapsed * 1.7), sunDir, getActiveHydraTexture());
        motes.update(elapsed);
        for (const fl of floaters) {
          fl.group.position.y = fl.baseY + Math.sin(elapsed * 1.2 + fl.phase) * 0.7;
          fl.group.rotation.y = elapsed * 0.25 + fl.phase;
        }
        for (let i = 0; i < birdCount; i++) {
          const a = elapsed * (0.45 + (i % 3) * 0.08) + (i / birdCount) * Math.PI * 2;
          const r = 8.5 + (i % 5) * 2.2;
          const y = 21.5 + Math.sin(elapsed * 2.5 + i) * 1.6;
          dummy.position.set(Math.cos(a) * r, y, -10 + Math.sin(a) * r);
          dummy.rotation.set(0, -a, Math.sin(elapsed * 10 + i) * 0.35);
          dummy.updateMatrix();
          birds.setMatrixAt(i, dummy.matrix);
        }
        birds.instanceMatrix.needsUpdate = true;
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
