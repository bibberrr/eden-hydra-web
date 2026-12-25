# EDEN // HYDRA — Three.js r187 WebGPU Rebuild

The complete **EDEN // HYDRA** experience rebuilt natively on **Three.js r187 (`WebGPURenderer` + TSL)** with zero content removed and upgraded across all modes, **Eden Genesis** god-sim, **FPS AI Portals**, Dual-Touch mobile controls, adaptive performance scaling, and low-spec shader optimization.

## Start Menu & Modes

The launcher opens with a **Quality Tier bar**, **3 prominent Hero cards**, and **5 Studio cards**:

### Hero Modes
| Mode | Description |
| --- | --- |
| **FPS Planet Eden** | First-person landing on living Planet Eden with the 8-slot Mk-IV Exosuit (`Hands`, `Orb`, `Grapple`, `Scanner`, `Crystal`, `Visor`, `Portal Gun`, `Voxel Tool`), spherical gravity, Walk ↔ 6DoF Fly, and dual-touch mobile HUD. |
| **FPS AI Portals** | Boots directly into 3D FPS Walk/Free-Fly inside `glass-nave` across **477 handcrafted Three.js r187 shader & voxel worlds**, with a floating quick bar (`Next World`, `Gallery (477)`, `Portal → Eden`, `Rail ↔ FPS`), gallery `▶ Play FPS` buttons, and lazy thumbnails. |
| **Eden Genesis** | Extended god-sim: live terraforming sliders, **10 raycast God-Powers** directly on the 3D planet sphere (click/tap), **Civilization & Era Director** (live tribes, diplomacy, resources, tech), **5 scenarios** (`Oer-Aarde`, `IJstijd`, `Vulkaanwereld`, `Biolum-Paradijs`, `Ring-Eclips`), **6 `localStorage` save/load slots**, and seamless God-View ↔ FPS dive with floating return pill. |

### Studio Modes
| Mode | Description |
| --- | --- |
| **VJ Rig** | Dual-deck audio-reactive visuals, A/B crossfader, FX pads, auto-pilot, Web MIDI learn, mic/tab audio input. |
| **Cinema 3D** | Orbit, Free-Fly, Horizon, Tribe, Flyover, Ring Eclipse, and secondary PiP camera feeds. |
| **Planet Synth** | Live Zig/WASM planet coupled to the generative Web Audio / Modular Synth engine. |
| **Live Studio** | CodeMirror 6 live-coding editor for Hydra + custom GLSL (`s3`), preset bank, floating mobile Run/Code toolbar, and JSON/URL hash sharing. |
| **Full Studio** | Complete integrated cockpit combining Planet Eden, Hydra compositing, AI Portals, Modular Synth, and Tracy Profiler (`F3`). |

## Mobile, Low-Spec & Adaptive Optimization

- **Dual-Touch Mobile FPS HUD** ([`src/modules/mobile-touch-hud.js`](src/modules/mobile-touch-hud.js)): left virtual joystick with sprint threshold, independent right-half drag-look, `>=48px` action cluster (`ACT`, `ALT`, `JUMP`, `FLY`, `VISOR`, `Q`, `V`, `MENU`), compact scrollable 8-slot hotbar, and tap-toggle `Q`/`V` radial dials.
- **Mobile Studio & Gallery UX** ([`src/modules/mobile-studio-ux.js`](src/modules/mobile-studio-ux.js)): floating Run/Code toolbar for Live Studio plus `IntersectionObserver` lazy thumbnails and direct `▶ Play FPS` buttons in the 477-world gallery.
- **5 Adaptive Quality Tiers + Meta Quest 3 VR** ([`src/modules/adaptive-perf.js`](src/modules/adaptive-perf.js)): hardware auto-detection (`Ultra-Low`, `Low-Spec`, `Balanced`, `High`, `Ultra`, and `Quest 3` VR), persistent selection, and a live rolling-EMA **Auto-DPR / SGSR v1** governor.
- **TSL Shader Deduplication & Fast-Path**: deduplicated Planet Eden terrain (`−31.9%` fragment size) and water (`−26.2%` fragment size) node graphs with mutable `uFastPath` scaling across terrain, water, cloud decks, instanced flora, ground carpet, liquid vortex, voxel DDA, and post-processing ([`src/shaders/planet-shaders.js`](src/shaders/planet-shaders.js), [`src/shaders/world-shaders.js`](src/shaders/world-shaders.js), [`src/shaders/post-pipeline.js`](src/shaders/post-pipeline.js)).
- **Settings & Build**: all central Settings bindings wired cleanly (including `Low` detail tier, `Auto-DPR`, and `Mobile Touch HUD` mode), Vite `manualChunks` code-splitting ([`vite.config.ts`](vite.config.ts)), `viewport-fit=cover` safe-area CSS ([`src/styles/mobile-upgrade.css`](src/styles/mobile-upgrade.css), [`src/styles/genesis.css`](src/styles/genesis.css)), and PWA icons + `manifest.webmanifest`.

## Architecture

- **Flagship Planet Eden (`#planet-canvas`)**: Native **Three.js r187 `WebGPURenderer` + TSL** (`three/webgpu` + `three/tsl`), validated against Chrome Dawn/Tint WGSL (54/54 modules, 0 errors), with automatic fallback to Three.js r187's **WebGL 2 backend** when `?webgl=1` is passed, WebGPU is unavailable, initialization fails, or `device.lost` fires ([`src/three-webgpu.js`](src/three-webgpu.js)).
- **477 AI Portals (`portals/`)**: Three.js r187 `WebGLRenderer` preserving every handcrafted GLSL `ShaderMaterial` / `onBeforeCompile` world intact.
- **Simulation & Audio**: `public/wasm/planet-eden.wasm` (Zig/WASM biosphere & civilization), `public/wasm/voxel-core.wasm` (Rust/WASM voxel engine), `src/vendor/hydra-audio-core.js` (Hydra synth, GLSL live shader compiler, audio FFT, Web MIDI).

## Crush, Kill, Destroy Upgrade

Everything living can die and everything can break — with a Dual-Loadout **Explorer ↔ Arsenal** toggle (`G`, hotbar button, or mobile `ARSENAL` button) that keeps all 8 Explorer tools intact while adding a full destruction sandbox:

- **8-Weapon Arsenal (`1`–`8` / `R` Radial Wheel)** ([`src/modules/destroy-arsenal.js`](src/modules/destroy-arsenal.js)):
  1. **Ripper** — Chainsaw Ripper / Gravity Hammer Slam
  2. **Shotgun** — Auto-Shotgun / Dragon's Breath
  3. **Minigun** — Rotary Minigun / Explosive Overdrive
  4. **Railgun** — Hyper Railgun / Piercing Overcharge
  5. **Rocket** — Rocket Launcher / 6× Cluster Mortar
  6. **Napalm** — Napalm Flamethrower / Napalm Bomb
  7. **Plasma** — Plasma Disintegrator / Black-Hole Singularity
  8. **Mini-Nuke** — Tactical Mini-Nuke (3.5s cooldown) / Orbital Ion-Beam (5s cooldown)
- **Morphing 3D Exosuit Arm-Cannon**: single dynamic right-arm weapon rig mounted on Planet Eden's `FpsExosuitHostRig` with recoil, spin-up, muzzle glow, and charge animations.
- **Brutal Gore & Adaptive VFX** ([`src/modules/destroy-vfx.js`](src/modules/destroy-vfx.js), [`src/modules/destroy-audio.js`](src/modules/destroy-audio.js)): blood bursts, gibs, persistent blood/scorch decals, Voronoi mesh fracture, craters, shockwaves, mushroom clouds, and procedural Web Audio SFX (`plinkfx` + custom waveshaper/sub-bass DSP). Configurable in Settings: **`Gore: Brutal / Stylized / Off`**.
- **Planet Eden Total Destruction & AI Panic** ([`src/modules/planet-destruction.js`](src/modules/planet-destruction.js)): direct WASM organism kill/knockback/panic-flee AI, dead bird/manta masking, firefly dimming, building shatter, flora/resource/crystal destruction, dynamic craters, and lossless 1-click **`↺ Herstel Wereld`**.
- **Eden Genesis Apocalypse** ([`src/modules/genesis-controller.js`](src/modules/genesis-controller.js)): `Orbital Nuke`, `Meteor Swarm`, `Lava Fissure`, `Bio-Extinction`, **`Crack Planet Core`** (branching magma fissures across the sphere), and **`↺ Herstel`**.
- **477 AI Portals Rampage** ([`portals/src/core/destroy-portals.js`](portals/src/core/destroy-portals.js), [`portals/src/core/voxel-portals.js`](portals/src/core/voxel-portals.js)): all 8×2 weapons inside every AI Portal world, unlimited architecture/mesh shattering (18m cap removed), **`☠ Targets`** button to spawn living prey/tribes on any world surface, and **`↺ Herstel`**.
- **Mobile Hold-to-Fire Combat HUD** ([`src/modules/mobile-touch-hud.js`](src/modules/mobile-touch-hud.js), [`src/styles/destroy.css`](src/styles/destroy.css)): `>=48px` `ARSENAL` and `R` buttons, pointer-captured hold-to-fire `ACT`/`ALT`, and compact centered combat counter pill.

## Key Controls

- `1`–`8`: Exosuit Explorer tools or Arsenal weapons (context-sensitive)
- `G`: Toggle Dual-Loadout (`Explorer` ↔ `Arsenal`)
- `R`: Open 8-weapon Radial Weapon Wheel (in Arsenal mode) / cycle Portal or Voxel variant (in Explorer slots 6/7)
- `LMB` / `RMB`: Primary Fire (hold-to-fire for automatics) / Secondary Alt-Fire
- `Q` / `V`: Portal Gun / Voxel Tool radial dials
- `X`: Cycle tactical visor (`Off` / `NVG` / `Thermal FLIR` / `3D Bio-Sonar` / `Inferno Heatmap`)
- `T`: Toggle **Time-Stop Projectile & Debris Freeze** (Planet Eden & AI Portals)
- `F3` / `Shift+F3`: Tracy live frame profiler (shows active `WEBGPU` / `WEBGL2` backend) / BVH wireframe debug
- `H` / `Ctrl+Shift+H`: Zen clean stage toggle
- `Ctrl+K`: Command Palette (includes Arsenal, Radial Wheel, Spawn Targets, Crack Core, Restore World, Blueprints, Logic-to-Hydra Bay, Time-Stop, Hand-Gesture Spells, Heatmap Visor)
- `~`: Runtime Dev Console
- `Tab`: Mode menu / pause
- `?webgl=1`: Force Three.js r187 WebGL 2 backend on Planet Eden

## Open-Source Credits

- [`@dgreenheck/three-pinata`](https://github.com/dgreenheck/three-pinata) (MIT) — real-time Voronoi fracture & slicing for destructible meshes
- [`plinkfx`](https://github.com/maximilianfeix/plinkfx) (MIT / CC0) — procedural Web Audio SFX synthesis presets
- [`detect-gpu`](https://github.com/pmndrs/detect-gpu) (MIT) — offline-safe GPU tier classification in `AdaptivePerfManager`
- [`three-mesh-bvh`](https://github.com/gkjohnson/three-mesh-bvh) (MIT) & [`three-bvh-csg`](https://github.com/gkjohnson/three-bvh-csg) (MIT) — accelerated BVH raycasting and CSG blast cavity carving (`src/modules/physics-bvh-csg.js`)
- [`yuka`](https://github.com/Mugen87/yuka) (MIT) — autonomous wildlife steering & crater-hazard avoidance (`src/modules/wildlife-steering.js`)
- Three.js r187 `DecalGeometry` — surface blood splatters and blast scorch decals
- Phase 1 Sandbox Quick Wins (documented in [`docs/sandbox-game-research.md`](docs/sandbox-game-research.md)): TSL multi-spectrum ocean & crater-rim slumping (`owenyuwono/poseidon`, `winchxyz/tidewright`, MIT), lean zero-texture parametric trees (`dgreenheck/ez-tree` branching concepts, MIT), `MAT_RESISTANCE` & CA reactions (`Wachu2005/jev-alchemy`, MIT), **1-blast-per-tick detonation queue** + dual-shell shockwaves + debris trails + slow-mo hitstop, **Habitability & Evolution-Stall Diagnostics** + **God Whisper** + **World Chronicle** (`MesutYilmazJS/gezegen-atolyesi`, `spacetime1314/lumenia-world`, MIT), and **`#build=v1:` `BlueprintCodec`** delta saves + **Ghost-Slot Kit Mode** (`TejaPriyan/BRICKVERSE`, `shenzhepei/voxel-island-builder`, MIT)
- Phase 2 Medium Upgrades: **Patchable Logic-to-Hydra Bay** (`NaFo44/Cirkuit` MIT + `circuit-artist` clean-room), offline **Webcam Hand-Gesture Spells** (`marginsystems/wizard-game`, MIT), **Healing-Land / Crater-to-Lake Recovery** (`imsvidskiy/ashfolk` MIT code-only), **Dynasties & Witness-Decay Oral History** (`TimVan1596/wanguoji` MIT + `LivingWorld`/`Pocket-Overlord` clean-room), **BFS Emissive Voxel Lighting** (`zimkk/mynecraft`, MIT), **Structural Floating-Voxel Collapse** (`Louistuis/breakpoint` clean-room), **Time-Stop Projectile Freeze** (`threert/SpellscapeRT`, MIT), and **Inferno/Magma Thermal Heatmap Visor (`mode 4`)**
- Phase 3 Moonshots & Core Voxel Engine (`uVoxelStrength = 1.0`): **Unified Core Voxel Engine** ([`src/modules/voxel-world-core.js`](src/modules/voxel-world-core.js) — `greedyMeshBinary`, `downsampleVoxelGrid`, `SubVoxelOctree`, `massConservingCollapse`, 33 greedy-meshed voxel entity kinds with baked 4-neighbor AO across trees, biome props, wildlife, organisms, tribe buildings, DNA phenotypes, 5-tier megacities, starships, ring segments & Dyson nodes), **Stepped Voxel Planet/Water + Brick-DF Soft Shadow & 1-Bounce GI + Bruneton Rayleigh/Mie Atmosphere** ([`src/shaders/planet-shaders.js`](src/shaders/planet-shaders.js), [`src/shaders/world-shaders.js`](src/shaders/world-shaders.js)), **Emergent Civilizations** ([`src/modules/emergent-civilization.js`](src/modules/emergent-civilization.js) — 4 archetypal peoples, procedural languages with hybrid loanwords, self-directing `ObserverCameraDirector`, bit-identical 45-era determinism sweeps), **3 Articulated Voxel Rigs** ([`src/modules/voxel-rigs.js`](src/modules/voxel-rigs.js) — `voxel-rover`, `voxel-skiff`, `voxel-turret`), **54-Tool MCP-Compatible `EdenSandboxApi` & `RivalGodAgent`** ([`src/modules/sandbox-catalog-api.js`](src/modules/sandbox-catalog-api.js)), **AI Portals Greedy Meshing & 100%-Voxel Targets**, and **Native Loopback Parity** (`/api/logs` + `/api/scene-push` verified via `scripts/verify-native-parity.mjs`)

## Exponential Genesis Expansion (`Oersoep → Kardashev II`)

- **10 Exponentiële Tijdperken (`0..9`)** ([`src/modules/exponential-evolution.js`](src/modules/exponential-evolution.js)): doorlopende lijn van `Oersoep (Eencellig)` → `Oceaanleven` → `Landfauna & Apex` → `Stam & Steentijd` → `Stadstaat` → `Industrieel` → `Cyber & Fusie` → `Kardashev I (Planeetrijk)` → `Interplanetair` → `Kardashev II (Dyson-Swarm)` met instelbare start-presets (`Oersoep`, `Stam`, `Kardashev I`), tijdschaal **`1×–1000×`**, macro-populatie (`12 → 1T`) & energie (`1 kW → 400 YW`).
- **6-Gen DNA-Matrix & Fylogenetische Stamboom**: live schuifbare genen (`Grootte`, `Snelheid`, `Pantser`, `Bioluminescentie`, `Intelligentie`, `Metabolisme`) gekoppeld aan procedurele greedy-meshed voxel-fenotypes (`buildDnaVoxelPhenotype`) en de **`🧬 DNA-Mutator`** God-Power.
- **Naadloos 3D Voxel-Zonnestelsel & 5-Tier Megasteden** ([`src/modules/cosmos-solar-system.js`](src/modules/cosmos-solar-system.js)): **Planeet Eden** (10 upgradende 5-tier megastad-districten), **Voxel-Maan Luna** (`0.38g`), **Asteroïdengordel** (18), **Planeet Ares** (`0.62g`), **Planeet Boreas** (`1.25g`), **16-segments Orbitale Ring + 4 tethers** (`0g`), **24-node Voxel Dyson-Swarm** (`0g`) en **12 vliegende `voxel_starship` vloten**. Camera `maxDistance: 1400`, `far: 6000`, met 1-klik **Focus / Duik FPS**.
- **Pure Volledige Voxel-Destructie op Elke Schaal** (`89` `VoxelDestructibleStructure`-objecten): blok-voor-blok kerven (`carveSphere`), `SubVoxelOctree`, `massConservingCollapse`, 180-blok instanced debris-pool, kettingreacties, live Kardashev-schade & verliesvrije 1-klik **`↺ Herstel Kosmos`**.
- **Geopolitiek, Vloten & Schakelbare Great Filters** ([`src/modules/geopolitics-filters.js`](src/modules/geopolitics-filters.js)): 5 ideologieën, diplomatie, wapenwedloop, handels-/oorlogsroutes en 4 togglebare Great Filters (`Klimaatkantelpunt`, `Pandemie`, `AI-Opstand`, `Nanoswarm`) met **`🛡 Planetaire Verdediging`**.
- **6-Tab Genesis Drawer, Save-Slots, 54-Tool API & Synth/Hydra-Koppeling** ([`src/modules/genesis-controller.js`](src/modules/genesis-controller.js), [`src/styles/genesis.css`](src/styles/genesis.css)): compacte `3×2` tabs (`Architect`, `God-Powers`, `Evolutie`, `Beschaving`, `Kosmos`, `Werelden`), backward-compatible opslag over alle 6 `localStorage` slots, **`54/54` MCP-tools** (`+6 evo.*`, `+6 cosmos.*`) en live `getSynthTelemetry()`-koppeling naar Planet Synth & Hydra.

## Development & Build

Requires Node.js 22+.

```bash
npm install
npm run dev      # Vite dev server (http://127.0.0.1:5173)
npm run build    # Vite build + publish root output for GitHub Pages
npm run preview  # Preview dist/ locally
```

The Vite source root is `src/`. `npm run build` outputs to `dist/` and runs `scripts/publish-dist.mjs` to publish `index.html`, `assets/`, `wasm/`, icons, manifests, licenses, and `.nojekyll` to the repository root for GitHub Pages (`main` `/`).

## Native Builds (Android, Meta Quest 3 & Windows Rust)

All three native standalone targets bundle the full latest offline web build (Planet Eden WebGPU + WASM biosphere/voxel engines + Crush, Kill, Destroy arsenal + Eden Genesis + all 477 AI Portals — 1,765 files, ~39.2 MB compressed):

| Target | Artifact | Details |
| --- | --- | --- |
| **Android (Phone & Tablet)** | `EDEN-HYDRA-Android.apk` | `com.bibberrr.edenhydra`, `minSdk 26`, `targetSdk 35`, offline `https://eden-hydra.local/` secure-context WebView, immersive edge-to-edge, v2/v3 signed. |
| **Meta Quest 3 / 3S / Pro / 2** | `EDEN-HYDRA-Quest3.apk` | `com.bibberrr.edenhydra.quest3`, `minSdk 29`, `targetSdk 34`, Horizon OS VR & Hand-Tracking manifest, persistent offline `127.0.0.1:41877` service + 1-tap **6DoF WebXR VR/MR** launch into Meta Quest Browser + 2D Spatial Panel. |
| **Windows Standalone (Rust)** | `EDEN-HYDRA-Windows-x64.exe` / `.zip` | Pure-Rust `x86_64-pc-windows-gnu` single-file PE32+ executable with embedded ZIP-appended offline bundle (zero extraction), embedded HTTP/1.1 loopback server, `.ico`/PE `VERSIONINFO`, and Win32 Chromium `--app` host (`--vr`, `--webgl`, `--server-only`, `--port`). |

Rebuild locally (requires Android SDK build-tools `35.0.0` + JDK 21 for APKs, and Rust `x86_64-pc-windows-gnu` + `gcc-mingw-w64-x86-64` for Windows):

```bash
npm run build:android
npm run build:quest3
npm run build:windows
npm run build:native   # Build all 3 targets
```

Prebuilt signed binaries and `SHA256SUMS.txt` are published on [GitHub Releases](https://github.com/bibberrr/eden-hydra-web/releases).

## Deployment

Live on GitHub Pages: https://bibberrr.github.io/eden-hydra-web/
