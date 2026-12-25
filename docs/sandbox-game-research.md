# EDEN // HYDRA — GitHub `topic:sandbox-game` Research & Architecture Synthesis

- **Date:** `2026-12-24`
- **Dataset:** `433` unique GitHub repositories from [`https://github.com/topics/sandbox-game`](https://github.com/topics/sandbox-game) (fetched `2026-12-24T23:55:06.061Z`; `16` archived) + `12` core permissive libraries outside `topic:sandbox-game`
- **Target Stack:** **EDEN // HYDRA `v7.0.0`**
  - Flagship Planet Eden (`#planet-canvas`): **Three.js `0.187.0` (`three/webgpu` + TSL)** with zero raw GLSL / `ShaderMaterial` / `onBeforeCompile` (automatic WebGL 2 fallback via `?webgl=1` or device-loss recovery)
  - 477 AI Portals (`portals/`): **Three.js `0.187.0` `WebGLRenderer`** preserving handcrafted GLSL `ShaderMaterial` / `onBeforeCompile` worlds intact
  - Simulation & Audio Kernels: `public/wasm/planet-eden.wasm` (Zig/WASM biosphere & civilization, `68,802 B`, 83 exports), `public/wasm/voxel-core.wasm` (Rust/WASM voxel & CA engine, `22,142 B`), `src/vendor/hydra-audio-core.js` (Hydra live coding, audio FFT, Web MIDI)
  - Installed Runtime Libraries (`package.json`): `three@0.187.0`, `@dgreenheck/three-pinata@^2.0.1` (Voronoi fracture), `plinkfx@^0.3.0` (procedural Web Audio SFX)
  - Native Targets: Android phone/tablet APK (`native/android/`), Meta Quest 3 WebXR APK (`native/quest3/`), and pure-Rust Windows standalone executable (`native/windows-rust/`)

> **Architectural Integration Rule:** Shaders under `src/shaders/planet-shaders.js`, `src/shaders/world-shaders.js`, and `src/shaders/post-pipeline.js` are strictly **WebGPU / TSL (`RenderPipeline` + node materials)**. GLSL/WebGL2-only references may inspire or be adapted lightly for `portals/`, whereas any Planet Eden integration must be ported to **TSL node graphs** or **WGSL compute**.

### Baseline EDEN // HYDRA Target Modules (Verified Present)

| Module Path | Size / Lines | Primary Role |
| --- | --- | --- |
| `src/eden-app.js` | 35,596 lines | Main orchestrator: Hydra (`o0–o3`), modular synth, `FpsExosuitHostRig`, `PlanetPortalGate`, `DimensionClashManager`, `PlanetEdenXrController` |
| `src/three-webgpu.js` | 259 lines | `createEdenWebGPURenderer`, WebGPU device-lost handling, WebGL 2 fallback, adapter detection |
| `src/wasm-eden.js` | 13.6 KB | JS wrapper around `public/wasm/planet-eden.wasm` (tribes, diplomacy, tech, eras, outbreaks, resources) |
| `src/shaders/planet-shaders.js` | 2,150 lines | 14 TSL planet shaders (`createPlanetTerrainMaterial`, `createPlanetWaterMaterial`, clouds, atmosphere, sky dome) |
| `src/shaders/world-shaders.js` | 1,460 lines | 11 TSL world/ecosystem/voxel shaders (`createVoxelSurfaceMaterial`, `createVoxelDdaMaterial`, `createLiquidVortexMaterial`, `createSurfaceInstancedMaterial`, `createFireflyMaterial`) |
| `src/shaders/post-pipeline.js` | 888 lines | `VisualEffects` (`RenderPipeline` + TSL `pass()`: bloom, god rays, caustics, SGSR v1, ACES filmic, visors) |
| `src/modules/planet-destruction.js` | 2,575 lines | `PlanetDestructionEngine` (craters, blast/fire/eruption, orbital nuke, lava fissure, WASM panic/kill AI) |
| `src/modules/destroy-vfx.js` | 1,530 lines | `DestroyVfxSystem` (blood/scorch decals, shockwaves, fracture debris, plumes) |
| `src/modules/destroy-arsenal.js` | 1,053 lines | `ARSENAL_WEAPONS` (8×2 modes) & `DestroyArsenalController` with radial wheel (`R`) |
| `src/modules/genesis-controller.js` | 1,896 lines | `EdenGenesisController`, `GENESIS_SCENARIOS` (5 scenarios), god-powers, tribe cards (`Stam #<id>`), 6 save slots |
| `src/modules/adaptive-perf.js` | 745 lines | `PERF_PROFILES`, `_probeGpuRenderer()`, `detectRecommendedProfile()`, `AdaptivePerfManager` |
| `portals/src/core/voxel-portals.js` | 1,760 lines | `VoxelPortalsManager` (Slot 8 Voxel Multi-Tool, sparse `32³` greedy-meshed volumes, 30 Hz CA) |
| `portals/src/core/voxel-core.js` | 62.5 KB | Shared voxel core: 14 `VOXEL_MATS`, 6 `VOXEL_MODES`, WASM loader + pure-JS fallback |
| `portals/src/core/voxel-dda.js` | 13.2 KB | 3D DDA volumetric ray traversal |
| `portals/src/core/destroy-portals.js` | 2,340 lines | `PORTALS_ARSENAL_WEAPONS`, `createPortalsDestructionSystem`, `buildTargetRig("warrior" \| "creature")` |
| `portals/src/core/physics-fx.js` | 19.8 KB | Physics and debris FX helper inside AI Portals |
| `portals/src/core/fps-exosuit-rig.js` | 2,313 lines | `createFpsExosuitRig()` first-person rig |
| `portals/src/core/xr.js` | 209 lines | WebXR anchors, VR tool triggering (`_triggerVrTool`), simulated VR rig |
| `public/wasm/planet-eden.wasm` | 68,802 B | Zig/WASM zero-import, 83-export biosphere & civilization kernel |
| `public/wasm/voxel-core.wasm` | 22,142 B | Rust/WASM kernel (`aabb_sweep`, `greedy_mesh_chunk`, `markov_generate`, `rle_encode`/`rle_decode`, `step_ca_sand`) |
| `src/vendor/hydra-audio-core.js` | 401.8 KB | Bundled Hydra live-coding visual + audio synthesis core |
| `native/quest3/src/com/bibberrr/edenhydra/quest3/Quest3Activity.java` | 539 lines | Meta Quest 3 APK WebView + loopback server + WebXR `immersive-vr` Launch Bar |

---

## Executive Summary & Dataset Overview

All `433` public repositories tagged `topic:sandbox-game` were harvested and screened programmatically across four domains, then verified against live GitHub READMEs, license files, manifests, and top-level source trees on `2026-12-24`. Cross-domain deduplication yielded **60 unique primary shortlisted repositories** (**25 Tier A Direct Integration** + **35 Tier B Architectural & Gameplay Inspiration**) plus **7 notable runners-up/honorable mentions**, supplemented by **12 core Bonus permissive libraries** outside `topic:sandbox-game` (plus **4 watchlist finds** and **1 explicit skip**).

### Dataset Breakdown (`433` Unique Repos · `16` Archived)

**Primary Languages (All 29):**

| Language | Repos | Share | Language | Repos | Share | Language | Repos | Share |
| --- | ---: | ---: | --- | ---: | ---: | --- | ---: | ---: |
| JavaScript | 66 | 15.2% | Lua | 15 | 3.5% | Game Maker Language | 1 | 0.2% |
| C# | 45 | 10.4% | C | 11 | 2.5% | Dart | 1 | 0.2% |
| C++ | 44 | 10.2% | Go | 6 | 1.4% | Swift | 1 | 0.2% |
| TypeScript | 43 | 9.9% | Zig | 4 | 0.9% | ActionScript | 1 | 0.2% |
| None (docs/multi/private) | 41 | 9.5% | Shell | 3 | 0.7% | Processing | 1 | 0.2% |
| Python | 36 | 8.3% | Vue | 1 | 0.2% | SCSS | 1 | 0.2% |
| Java | 32 | 7.4% | Haxe | 1 | 0.2% | PHP | 1 | 0.2% |
| Rust | 30 | 6.9% | Yacc | 1 | 0.2% | PowerShell | 1 | 0.2% |
| HTML | 24 | 5.5% | Odin | 1 | 0.2% | CSS | 1 | 0.2% |
| GDScript | 19 | 4.4% | Clojure | 1 | 0.2% | | | |

**Web / WASM-adjacent share:** `JavaScript` (66) + `TypeScript` (43) + `Rust` (30) + `HTML` (24) + `Zig` (4) + `Vue` (1) = **168 / 433 (38.8%)**.

**SPDX Licenses (GitHub API Ground Truth, All 14):**

| SPDX Identifier | Repos | Share | Screening Classification |
| --- | ---: | ---: | --- |
| `NONE` | 163 | 37.6% | All-rights-reserved default -> Tier B clean-room only |
| `MIT` | 127 | 29.3% | Permissive -> Tier A eligible (if Web/WASM stack) |
| `GPL-3.0` | 49 | 11.3% | Strong copyleft -> Tier B clean-room only |
| `NOASSERTION` | 49 | 11.3% | Custom/mixed/ambiguous -> Tier B clean-room only |
| `Apache-2.0` | 19 | 4.4% | Permissive -> Tier A eligible (if Web/WASM stack) |
| `AGPL-3.0` | 11 | 2.5% | Network copyleft -> Tier B clean-room only |
| `GPL-2.0` | 3 | 0.7% | Strong copyleft -> Tier B clean-room only |
| `CC0-1.0` | 3 | 0.7% | Permissive / public domain -> Tier A eligible |
| `ISC` | 2 | 0.5% | Permissive -> Tier A eligible |
| `WTFPL` | 2 | 0.5% | Permissive (verify before use) |
| `BSD-3-Clause` | 2 | 0.5% | Permissive -> Tier A eligible |
| `CC-BY-4.0` | 1 | 0.2% | Attribution asset/content license (review case-by-case) |
| `Unlicense` | 1 | 0.2% | Permissive / public domain -> Tier A eligible |
| `LGPL-2.1` | 1 | 0.2% | Weak copyleft -> Tier B clean-room only |

Only **153 / 433 (35.3%)** carry strictly standard permissive code SPDX licenses (`MIT`, `Apache-2.0`, `CC0-1.0`, `BSD-3-Clause`, `ISC`).

### Key Screening Insights, False Positives & License Traps

1. **False Positive Excluded from Roadmap:** [`tonguesking/awesome-sandbox`](https://github.com/tonguesking/awesome-sandbox) (4★, TypeScript, `NONE`) matched `topic:sandbox-game` but is actually a directory of **cloud microVM sandboxes for AI agents** — zero game, worldgen, or XR applicability.
2. **Misleading License Trap — `Rayan-XOO/horizon`:** GitHub API returns `NOASSERTION`, and the **README inaccurately states "MIT"**, while the actual `LICENSE` file is **`LGPL-3.0`**. Strictly quarantined in **Tier B** (clean-room logging/packaging inspiration only).
3. **Mixed Code/Asset License Trap — `rustcraft-dev/rustcraft`:** GitHub API returns `NOASSERTION` because the repository mixes MIT-licensed Rust code with **`CC BY-SA 4.0` Pixel Perfection–derived textures**. To maintain zero `NOASSERTION` entries in Direct Integration, it is classified **Tier B** overall; never copy its textures or assets.
4. **Proprietary Audio Trap — `imsvidskiy/ashfolk`:** Code is strictly **`MIT`**, making it a top Tier A candidate, **except** `ashfolk:src/audio/sounds` contains ElevenLabs-generated audio marked all-rights-reserved in the README. Strictly exclude all audio files.
5. **Dual-License Prompt Trap — `hayowei/aisandboxgame`:** Code is `AGPL-3.0-or-later`, and `prompts/LICENSE` is `CC BY-NC-SA 4.0` (non-commercial share-alike). Strictly Tier B clean-room only.
6. **Private-Source & Archived Repos:** `Factory-Rise/Factory-Rise` (`Apache-2.0`, 33★) hosts documentation/releases only while game source is private (stalled Aug 2020); `BSoDium/The-PyOS-Project` (`GPL-3.0`, 82★) is archived (`archived: true`).
7. **Low-Star Pages 2–5 Gems:** Scanning beyond page 1 surfaced extraordinary active repos with `0–2★`: `Louistuis/breakpoint` (0★, `448×128×448` Three.js + Rapier voxel destruction), `Wachu2005/jev-alchemy` (1★, probabilistic WebGL2 falling-sand), `threert/SpellscapeRT` (0★, WebGPU + WebGL2 lite VFX), `mtgmz14/mundarium` (0★, pure-Rust god-sim crate), `MesutYilmazJS/gezegen-atolyesi` (0★, 5-Gyr habitability engine), `spacetime1314/lumenia-world` (0★, self-awareness & God Whispers), `marginsystems/wizard-game` (2★, local MediaPipe hand-tracking spells), `TejaPriyan/BRICKVERSE` (0★, Three.js `0.188.0` `#build=` codes), `leonardran/dirt-village` (0★, 13 deformable-terrain machines), and `aorucshiea/block-survival` (1★, 10 cm carving + mass conservation).
8. **Cross-Domain Overlaps Deduplicated:** Five primary repos spanned multiple domains — `winchxyz/tidewright` (`D1, D3, D4`), `B4rtekk1/Minerust` (`D1, D4`), `202224052roldan/MotorVoxel` (`D1, D4`), `MesutYilmazJS/gezegen-atolyesi` (`D2, D4`), and `ethanwiegert/agent-inception` (`D2, D3`). Each appears exactly **once** in the Master Comparison Table.

### Screening Funnel Diagram

```mermaid
flowchart LR
    RAW["topic:sandbox-game Dataset (433 Unique Repos, 16 Archived)"]
    D1["D1: Voxel, Sand & Destruction (211 Keyword Hits)"]
    D2["D2: Life, Ecology & Tribes (121 Keyword Hits)"]
    D3["D3: Building, Contraptions & Logic (137 Keyword Hits)"]
    D4["D4: Worldgen, Shaders & XR (192 Keyword Hits)"]
    DEDUP["README & License Audit + Dedup (60 Unique Primary, +7 Runners-Up)"]
    TA["Tier A: Direct Integration (25 Permissive Web/WASM)"]
    TB["Tier B: Clean-Room Inspiration (35 Copyleft / Unlicensed / Non-Web)"]
    BONUS["Bonus Ecosystem Scan Outside Topic (12 Core Permissive Libs)"]
    ROAD["EDEN // HYDRA v7.0.0 Roadmap (Phases 1-3)"]

    RAW --> D1
    RAW --> D2
    RAW --> D3
    RAW --> D4
    D1 --> DEDUP
    D2 --> DEDUP
    D3 --> DEDUP
    D4 --> DEDUP
    DEDUP --> TA
    DEDUP --> TB
    TA --> ROAD
    TB --> ROAD
    BONUS --> ROAD
```

---

## Master Comparison Table (Deduplicated — 72 Entries)

Contains all **60 unique primary shortlisted `topic:sandbox-game` repositories** (`25 Direct` + `35 Inspiration`) plus **12 core Bonus permissive libraries** (`12 Bonus Direct`). Every repository URL appears **exactly once**. License values reflect verified GitHub SPDX ground truth; footnotes flag mixed-asset or README discrepancies.

| Repository | Stars | Lang | License | Tier | Domain(s) | Target EDEN // HYDRA Module(s) | Impact / Effort |
| --- | ---: | --- | --- | :---: | :---: | --- | :---: |
| [`winchxyz/tidewright`](https://github.com/winchxyz/tidewright) | 80 | JavaScript | `MIT` | Direct | D1, D3, D4 | `src/shaders/world-shaders.js`, `src/shaders/planet-shaders.js`, `src/modules/planet-destruction.js`, `portals/src/core/voxel-portals.js`, `public/wasm/voxel-core.wasm` | 5/5 · 2/5 |
| [`imsvidskiy/ashfolk`](https://github.com/imsvidskiy/ashfolk) | 35 | TypeScript | `MIT`* | Direct | D2 | `src/modules/genesis-controller.js`, `src/eden-app.js`, `src/modules/planet-destruction.js` | 5/5 · 3/5 |
| [`NaFo44/Cirkuit`](https://github.com/NaFo44/Cirkuit) | 8 | TypeScript | `MIT` | Direct | D3 | `src/eden-app.js`, `src/vendor/hydra-audio-core.js`, `portals/src/core/voxel-portals.js` | 5/5 · 3/5 |
| [`marginsystems/wizard-game`](https://github.com/marginsystems/wizard-game) | 2 | TypeScript | `MIT` | Direct | D4 | `portals/src/core/fps-exosuit-rig.js`, `portals/src/core/xr.js`, `src/eden-app.js` | 5/5 · 3/5 |
| [`1homsi/thehumanbox`](https://github.com/1homsi/thehumanbox) | 210 | Rust | `MIT` | Direct | D2 | `public/wasm/planet-eden.wasm`, `src/wasm-eden.js`, `src/modules/genesis-controller.js` | 5/5 · 4/5 |
| [`B4rtekk1/Minerust`](https://github.com/B4rtekk1/Minerust) | 10 | Rust | `MIT` | Direct | D1, D4 | `src/shaders/world-shaders.js`, `src/shaders/planet-shaders.js`, `src/three-webgpu.js`, `src/modules/adaptive-perf.js`, `public/wasm/voxel-core.wasm`, `portals/src/core/voxel-portals.js` | 5/5 · 4/5 |
| [`ethanwiegert/agent-inception`](https://github.com/ethanwiegert/agent-inception) | 5 | TypeScript | `MIT` | Direct | D2, D3 | `portals/src/core/voxel-portals.js`, `src/modules/genesis-controller.js`, `src/eden-app.js` | 5/5 · 4/5 |
| [`mtgmz14/mundarium`](https://github.com/mtgmz14/mundarium) | 0 | Rust | `MIT` | Direct | D2 | `public/wasm/planet-eden.wasm`, `src/modules/genesis-controller.js`, `src/eden-app.js` | 5/5 · 4/5 |
| [`Wachu2005/jev-alchemy`](https://github.com/Wachu2005/jev-alchemy) | 1 | JavaScript | `MIT` | Direct | D1, D2 | `src/modules/destroy-vfx.js`, `src/shaders/world-shaders.js`, `portals/src/core/voxel-portals.js` | 4/5 · 2/5 |
| [`MesutYilmazJS/gezegen-atolyesi`](https://github.com/MesutYilmazJS/gezegen-atolyesi) | 0 | TypeScript | `MIT` | Direct | D2, D4 | `src/modules/genesis-controller.js`, `src/eden-app.js`, `src/modules/planet-destruction.js`, `src/shaders/planet-shaders.js` | 4/5 · 2/5 |
| [`spacetime1314/lumenia-world`](https://github.com/spacetime1314/lumenia-world) | 0 | HTML | `MIT` | Direct | D2 | `src/modules/genesis-controller.js`, `src/eden-app.js` | 4/5 · 2/5 |
| [`TejaPriyan/BRICKVERSE`](https://github.com/TejaPriyan/BRICKVERSE) | 0 | JavaScript | `MIT` | Direct | D3 | `portals/src/core/voxel-portals.js`, `src/modules/genesis-controller.js`, `src/eden-app.js` | 4/5 · 2/5 |
| [`aorucshiea/block-survival`](https://github.com/aorucshiea/block-survival) | 1 | HTML | `MIT` | Direct | D3 | `public/wasm/voxel-core.wasm`, `portals/src/core/voxel-portals.js` | 4/5 · 3/5 |
| [`threert/SpellscapeRT`](https://github.com/threert/SpellscapeRT) | 0 | TypeScript | `MIT` | Direct | D1, D4 | `src/modules/destroy-vfx.js`, `src/modules/planet-destruction.js`, `src/shaders/world-shaders.js`, `src/shaders/post-pipeline.js` | 4/5 · 3/5 |
| [`leonardran/dirt-village`](https://github.com/leonardran/dirt-village) | 0 | JavaScript | `MIT` | Direct | D3 | `src/modules/genesis-controller.js`, `portals/src/core/voxel-portals.js`, `src/modules/destroy-arsenal.js` | 4/5 · 3/5 |
| [`202224052roldan/MotorVoxel`](https://github.com/202224052roldan/MotorVoxel) | 1 | Rust | `Apache-2.0` | Direct | D1, D4 | `public/wasm/voxel-core.wasm`, `portals/src/core/voxel-portals.js`, `portals/src/core/destroy-portals.js`, `src/shaders/planet-shaders.js` | 4/5 · 4/5 |
| [`furktunay/geocrafter`](https://github.com/furktunay/geocrafter) | 41 | JavaScript | `MIT` | Direct | D4 | `src/eden-app.js`, `portals/src/core/fps-exosuit-rig.js` | 3/5 · 2/5 |
| [`zimkk/mynecraft`](https://github.com/zimkk/mynecraft) | 3 | TypeScript | `MIT` | Direct | D1 | `portals/src/core/voxel-portals.js`, `portals/src/core/destroy-portals.js` | 3/5 · 2/5 |
| [`lex/falling-sand-game-wasm`](https://github.com/lex/falling-sand-game-wasm) | 1 | Rust | `BSD-3-Clause` | Direct | D1 | `public/wasm/voxel-core.wasm`, `portals/src/core/voxel-portals.js` | 3/5 · 2/5 |
| [`shenzhepei/voxel-island-builder`](https://github.com/shenzhepei/voxel-island-builder) | 1 | TypeScript | `MIT` | Direct | D3 | `portals/src/core/voxel-portals.js`, `src/eden-app.js` | 3/5 · 2/5 |
| [`TimVan1596/wanguoji`](https://github.com/TimVan1596/wanguoji) | 0 | TypeScript | `MIT` | Direct | D2 | `src/modules/genesis-controller.js`, `src/wasm-eden.js` | 3/5 · 2/5 |
| [`BrendanH18/VoxelCraft`](https://github.com/BrendanH18/VoxelCraft) | 4 | Rust | `Apache-2.0` | Direct | D4 | `public/wasm/voxel-core.wasm`, `src/eden-app.js`, `src/shaders/world-shaders.js` | 3/5 · 3/5 |
| [`svviitzerland/Cavaria`](https://github.com/svviitzerland/Cavaria) | 16 | Rust | `MIT` | Direct | D2 | `public/wasm/planet-eden.wasm`, `portals/src/core/destroy-portals.js` | 3/5 · 4/5 |
| [`EVEDensity/MineWorld`](https://github.com/EVEDensity/MineWorld) | 25 | JavaScript | `MIT` | Direct | D1 | `portals/src/core/voxel-portals.js` | 2/5 · 1/5 |
| [`JSKitty/rusty-sandbox`](https://github.com/JSKitty/rusty-sandbox) | 30 | Rust | `MIT` | Direct | D1 | `public/wasm/voxel-core.wasm` | 2/5 · 2/5 |
| [`gkjohnson/three-mesh-bvh`](https://github.com/gkjohnson/three-mesh-bvh) | 3,672 | JavaScript | `MIT` | Bonus Direct | Bonus | `portals/src/core/fps-exosuit-rig.js`, `src/eden-app.js` | 5/5 · 2/5 |
| [`Mugen87/yuka`](https://github.com/Mugen87/yuka) | 1,488 | JavaScript | `MIT` | Bonus Direct | Bonus | `src/shaders/world-shaders.js`, `src/eden-app.js` | 5/5 · 2/5 |
| [`owenyuwono/poseidon`](https://github.com/owenyuwono/poseidon) | 331 | JavaScript | `MIT` | Bonus Direct | Bonus | `src/shaders/planet-shaders.js` | 5/5 · 2/5 |
| [`dimforge/rapier`](https://github.com/dimforge/rapier) | 6,495 | Rust | `Apache-2.0` | Bonus Direct | Bonus | `portals/src/core/fps-exosuit-rig.js`, `src/eden-app.js` | 5/5 · 3/5 |
| [`takram-design-engineering/three-geospatial`](https://github.com/takram-design-engineering/three-geospatial) | 1,826 | TypeScript | `MIT` | Bonus Direct | Bonus | `src/shaders/planet-shaders.js` | 5/5 · 3/5 |
| [`dgreenheck/ez-tree`](https://github.com/dgreenheck/ez-tree) | 1,875 | JavaScript | `MIT` | Bonus Direct | Bonus | `src/shaders/world-shaders.js`, `src/eden-app.js` | 4/5 · 1/5 |
| [`gkjohnson/three-bvh-csg`](https://github.com/gkjohnson/three-bvh-csg) | 974 | JavaScript | `MIT` | Bonus Direct | Bonus | `src/eden-app.js` | 4/5 · 2/5 |
| [`Alchemist0823/three.quarks`](https://github.com/Alchemist0823/three.quarks) | 1,532 | TypeScript | `MIT` | Bonus Direct | Bonus | `src/modules/destroy-vfx.js`, `src/shaders/post-pipeline.js` | 4/5 · 3/5 |
| [`isaac-mason/recast-navigation-js`](https://github.com/isaac-mason/recast-navigation-js) | 464 | TypeScript | `MIT` | Bonus Direct | Bonus | `src/eden-app.js` | 4/5 · 3/5 |
| [`jrouwe/JoltPhysics.js`](https://github.com/jrouwe/JoltPhysics.js) | 613 | C++ | `MIT` | Bonus Direct | Bonus | `src/eden-app.js`, `portals/src/core/fps-exosuit-rig.js` | 4/5 · 4/5 |
| [`matsuoka-601/WebGPU-Ocean`](https://github.com/matsuoka-601/WebGPU-Ocean) | 581 | TypeScript | `MIT` | Bonus Direct | Bonus | `src/shaders/planet-shaders.js`, `src/three-webgpu.js` | 4/5 · 4/5 |
| [`fenomas/noa`](https://github.com/fenomas/noa) | 695 | JavaScript | `MIT` | Bonus Direct | Bonus | `src/eden-app.js`, `portals/src/core/voxel-portals.js` | 3/5 · 3/5 |
| [`Louistuis/breakpoint`](https://github.com/Louistuis/breakpoint) | 0 | TypeScript | `NONE` | Inspiration | D1 | `portals/src/core/destroy-portals.js`, `src/modules/planet-destruction.js`, `src/modules/destroy-vfx.js` | 5/5 · 3/5 |
| [`PixelGuys/Cubyz`](https://github.com/PixelGuys/Cubyz) | 3,808 | Zig | `GPL-3.0` | Inspiration | D4 | `src/shaders/planet-shaders.js`, `src/modules/adaptive-perf.js`, `src/eden-app.js` | 5/5 · 4/5 |
| [`lets-all-be-stupid-forever/circuit-artist`](https://github.com/lets-all-be-stupid-forever/circuit-artist) | 496 | C | `GPL-3.0` | Inspiration | D3 | `src/vendor/hydra-audio-core.js`, `src/eden-app.js`, `portals/src/core/voxel-portals.js` | 5/5 · 4/5 |
| [`AlanEdward19/LivingWorld`](https://github.com/AlanEdward19/LivingWorld) | 4 | C# | `NOASSERTION` | Inspiration | D2 | `src/modules/genesis-controller.js`, `src/eden-app.js`, `public/wasm/planet-eden.wasm` | 5/5 · 4/5 |
| [`Anuken/Mindustry`](https://github.com/Anuken/Mindustry) | 30,231 | Java | `GPL-3.0` | Inspiration | D3 | `src/modules/genesis-controller.js`, `src/eden-app.js`, `src/modules/destroy-arsenal.js` | 5/5 · 5/5 |
| [`R74nCom/sandboxels`](https://github.com/R74nCom/sandboxels) | 504 | JavaScript | `NOASSERTION` | Inspiration | D1 | `portals/src/core/voxel-portals.js`, `portals/src/core/voxel-core.js` | 4/5 · 2/5 |
| [`guzhezao/sandcove`](https://github.com/guzhezao/sandcove) | 116 | TypeScript | `GPL-3.0` | Inspiration | D1, D4 | `src/modules/planet-destruction.js`, `src/shaders/world-shaders.js`, `src/shaders/planet-shaders.js` | 4/5 · 3/5 |
| [`hayowei/aisandboxgame`](https://github.com/hayowei/aisandboxgame) | 83 | JavaScript | `AGPL-3.0`† | Inspiration | D2 | `src/modules/genesis-controller.js` | 4/5 · 3/5 |
| [`huyanxius/wander-island`](https://github.com/huyanxius/wander-island) | 2 | TypeScript | `NONE` | Inspiration | D2 | `src/modules/genesis-controller.js`, `src/eden-app.js` | 4/5 · 3/5 |
| [`liamka/Pocket-Overlord`](https://github.com/liamka/Pocket-Overlord) | 1 | TypeScript | `NONE` | Inspiration | D2 | `src/modules/genesis-controller.js`, `src/modules/planet-destruction.js` | 4/5 · 3/5 |
| [`rustcraft-dev/rustcraft`](https://github.com/rustcraft-dev/rustcraft) | 227 | Rust | `NOASSERTION`‡ | Inspiration | D1, D4 | `src/eden-app.js`, `src/shaders/planet-shaders.js`, `src/three-webgpu.js` | 4/5 · 4/5 |
| [`RigsOfRods/rigs-of-rods`](https://github.com/RigsOfRods/rigs-of-rods) | 1,322 | C++ | `GPL-3.0` | Inspiration | D3 | `src/modules/destroy-arsenal.js`, `portals/src/core/physics-fx.js` | 4/5 · 5/5 |
| [`Bithack/principia`](https://github.com/Bithack/principia) | 446 | C++ | `NOASSERTION` | Inspiration | D3 | `portals/src/core/voxel-portals.js`, `src/vendor/hydra-audio-core.js`, `src/eden-app.js` | 4/5 · 5/5 |
| [`piXelicidio/locas-ants`](https://github.com/piXelicidio/locas-ants) | 167 | Lua | `MIT`§ | Inspiration | D2 | `public/wasm/planet-eden.wasm`, `src/eden-app.js` | 3/5 · 2/5 |
| [`kiwijuice56/sand-slide`](https://github.com/kiwijuice56/sand-slide) | 146 | C++ | `MIT`§ | Inspiration | D1 | `public/wasm/voxel-core.wasm`, `portals/src/core/destroy-portals.js` | 3/5 · 2/5 |
| [`zenith391/Stella-Dei`](https://github.com/zenith391/Stella-Dei) | 48 | Zig | `GPL-3.0` | Inspiration | D2 | `src/modules/genesis-controller.js`, `src/eden-app.js` | 3/5 · 2/5 |
| [`jasursadikov/pottery`](https://github.com/jasursadikov/pottery) | 43 | C# | `MIT`§ | Inspiration | D3 | `portals/src/core/voxel-portals.js`, `src/eden-app.js` | 3/5 · 2/5 |
| [`Bowserinator/TPTBox`](https://github.com/Bowserinator/TPTBox) | 27 | C++ | `GPL-3.0` | Inspiration | D1 | `portals/src/core/voxel-portals.js`, `portals/src/core/destroy-portals.js` | 3/5 · 2/5 |
| [`KlasterK/moonsbox`](https://github.com/KlasterK/moonsbox) | 24 | C++ | `GPL-3.0` | Inspiration | D1 | `src/shaders/world-shaders.js`, `portals/src/core/voxel-portals.js`, `src/modules/destroy-vfx.js` | 3/5 · 2/5 |
| [`trebeljahr/minecraft-clone`](https://github.com/trebeljahr/minecraft-clone) | 4 | TypeScript | `AGPL-3.0` | Inspiration | D4 | `src/eden-app.js`, `portals/src/core/fps-exosuit-rig.js` | 3/5 · 2/5 |
| [`bmachek/MoodSwings`](https://github.com/bmachek/MoodSwings) | 1 | Rust | `GPL-3.0` | Inspiration | D2 | `portals/src/core/destroy-portals.js`, `src/eden-app.js` | 3/5 · 2/5 |
| [`Dreamtowards/Ethertum`](https://github.com/Dreamtowards/Ethertum) | 566 | Rust | `GPL-3.0` | Inspiration | D4 | `src/three-webgpu.js`, `native/quest3/`, `src/eden-app.js` | 3/5 · 3/5 |
| [`Rayan-XOO/horizon`](https://github.com/Rayan-XOO/horizon) | 122 | Rust | `NOASSERTION`¶ | Inspiration | D4 | `native/quest3/`, `src/modules/adaptive-perf.js` | 3/5 · 3/5 |
| [`Yellow-Dog-Man/Resonite.UnitySDK`](https://github.com/Yellow-Dog-Man/Resonite.UnitySDK) | 94 | C# | `MIT`§ | Inspiration | D4 | `native/quest3/`, `portals/src/core/xr.js`, `src/eden-app.js` | 3/5 · 3/5 |
| [`JoshTheDerf/Incredibots-2-HTML5-Open-Source`](https://github.com/JoshTheDerf/Incredibots-2-HTML5-Open-Source) | 30 | TypeScript | `NOASSERTION` | Inspiration | D3 | `portals/src/core/physics-fx.js`, `src/modules/destroy-arsenal.js` | 3/5 · 3/5 |
| [`UnknownDomainGames/PanguEngine`](https://github.com/UnknownDomainGames/PanguEngine) | 179 | Java | `Apache-2.0`§ | Inspiration | D3 | `src/eden-app.js`, `src/modules/genesis-controller.js` | 3/5 · 4/5 |
| [`Factory-Rise/Factory-Rise`](https://github.com/Factory-Rise/Factory-Rise) | 33 | None | `Apache-2.0`# | Inspiration | D3 | `src/modules/genesis-controller.js`, `portals/src/core/voxel-portals.js` | 3/5 · 4/5 |
| [`traffloat/traffloat`](https://github.com/traffloat/traffloat) | 27 | Rust | `NONE` | Inspiration | D3 | `src/modules/genesis-controller.js`, `src/eden-app.js` | 3/5 · 4/5 |
| [`naikari/naikari`](https://github.com/naikari/naikari) | 94 | C | `NOASSERTION` | Inspiration | D4 | `src/eden-app.js` | 2/5 · 2/5 |
| [`BSoDium/The-PyOS-Project`](https://github.com/BSoDium/The-PyOS-Project) | 82 | Python | `GPL-3.0` | Inspiration | D4 | `src/eden-app.js`, `src/shaders/planet-shaders.js` | 2/5 · 2/5 |
| [`Stardust-Sandbox/stardust-sandbox-legacy`](https://github.com/Stardust-Sandbox/stardust-sandbox-legacy) | 22 | C# | `GPL-3.0` | Inspiration | D1 | `portals/src/core/voxel-portals.js` | 2/5 · 2/5 |
| [`1j01/pbj-sandbox`](https://github.com/1j01/pbj-sandbox) | 20 | JavaScript | `NONE` | Inspiration | D1 | `src/modules/destroy-vfx.js`, `portals/src/core/voxel-portals.js` | 2/5 · 2/5 |
| [`VoxDroid/Bleakshot`](https://github.com/VoxDroid/Bleakshot) | 4 | TypeScript | `NONE` | Inspiration | D2 | `portals/src/core/destroy-portals.js` | 2/5 · 2/5 |
| [`HvKOkla/voxbreak`](https://github.com/HvKOkla/voxbreak) | 1 | Rust | `NONE` | Inspiration | D1 | `portals/src/core/destroy-portals.js` | 1/5 · 1/5 |
| [`tonguesking/awesome-sandbox`](https://github.com/tonguesking/awesome-sandbox) | 4 | TypeScript | `NONE` | Inspiration | D4 | *(none — false positive)* | 1/5 · 1/5 |

**Table Footnotes:**
- `*` `imsvidskiy/ashfolk`: code is `MIT`; `ashfolk:src/audio/sounds` (ElevenLabs) is all-rights-reserved — **do NOT copy audio**.
- `†` `hayowei/aisandboxgame`: code is `AGPL-3.0-or-later`; `prompts/LICENSE` is `CC BY-NC-SA 4.0`.
- `‡` `rustcraft-dev/rustcraft`: GitHub API reports `NOASSERTION`; README claims dual `MIT` code + `CC BY-SA 4.0` Pixel Perfection–derived textures — classified **Inspiration**; **do NOT copy textures/assets**.
- `§` Permissive license (`MIT` / `Apache-2.0`), placed in **Inspiration** solely because runtime is non-web/WASM (`Lua`, `C++`, `C#`, `Java`).
- `¶` `Rayan-XOO/horizon`: GitHub API reports `NOASSERTION`, README claims `MIT`, **actual `LICENSE` file is `LGPL-3.0`** — treat strictly as copyleft.
- `#` `Factory-Rise/Factory-Rise`: docs/releases repo only; game source is private per README (stalled Aug 2020).

---

## Domain 1: Voxel, Falling-Sand & Physics Destruction

**Scope:** Fluids, fire, cellular automata (CA), particles, soft-body/fracture, structural destruction, and voxel engines. (`211` keyword hits -> `18` primary repos: `9` Tier A + `9` Tier B, plus `4` honorable mentions.)

### Tier A: Direct Integration Candidates (9 Repos)

> Strictly permissive SPDX (`MIT`, `Apache-2.0`, `BSD-3-Clause`) AND Web/WASM stack (`JS`/`TS`/`Rust`). Code and algorithms may be adapted with attribution.

1. **[`winchxyz/tidewright`](https://github.com/winchxyz/tidewright)** *(80★ · JS · `MIT` · Pushed `2026-08-06` · Also referenced in **D3, D4**)*
   - **Verified facts:** Zero-dependency ~7,000-line JS + GLSL WebGL2 GPU 3D sandcastle simulator (`EXT_color_buffer_float` + `EXT_float_blend`). `js/sim.js` runs a continuous GPU heightfield with **antisymmetric 8-neighbour avalanche relaxation** against variable `repose(m, c)` (dry ~33° / slope `0.655`, damp+packed past vertical, saturated liquefies), exact grain conservation, capillary moisture bridging, shallow water-film flow, wave fluidisation, and plain-English cursor verdicts (*"damp — good, now pat it"*).
   - **EDEN // HYDRA integration (`5/5 · 2/5`):** Port the antisymmetric `repose(m, c)` avalanche and shallow water-film passes into a float-RT erosion pass in `src/shaders/world-shaders.js` (TSL/compute for Planet Eden; GLSL for `portals/src/core/voxel-portals.js`) triggered by `PlanetDestructionEngine` after blasts so crater rims slump realistically while wet regolith holds steep walls. Also lends cohesion/moisture sculpting mechanics to Slot 8 (`public/wasm/voxel-core.wasm`) and coastal erosion references to `src/shaders/planet-shaders.js`.

2. **[`B4rtekk1/Minerust`](https://github.com/B4rtekk1/Minerust)** *(10★ · Rust · `MIT` · Pushed `2026-12-24` · Also referenced in **D4**)*
   - **Verified facts:** Rust 2024 + `wgpu` 30 voxel sandbox with **GPU-driven frustum + Hi-Z occlusion compute culling** and indirect draw lists, **brick distance field ray-traced lighting** (sun shadows, reflections, 1-bounce GI, volumetric god rays), 32-chunk multi-threaded streaming, 23 deterministic biomes (volcanoes, mesas, cherry groves, alpine ranges, rivers, caves), flowing water, and TCP multiplayer.
   - **EDEN // HYDRA integration (`5/5 · 4/5`):** Adapt the **brick distance field** accelerator into `createVoxelDdaMaterial` (`src/shaders/world-shaders.js`) for ray-marched shadows/AO and lava bounce glow in `VoxelPortalsManager`; use its Hi-Z compute culling blueprint (`src/three-webgpu.js`, `src/modules/adaptive-perf.js`) and 23-biome seed formulas (`src/shaders/planet-shaders.js`) to scale Planet Eden biome variety.

3. **[`202224052roldan/MotorVoxel`](https://github.com/202224052roldan/MotorVoxel)** *(1★ · Rust · `Apache-2.0` · Pushed `2026-12-23` · Also referenced in **D4**)*
   - **Verified facts:** Modular Rust + `wgpu` workspace (`vx-core`, `vx-jobs`, `vx-mesh`, `vx-render`, `vx-render-wgpu`, `vx-character`) with **binary greedy meshing**, `×2`/`×4` LOD rings (8,192-block far horizons), **`1/8`-block chisel sub-voxels**, 20 TPS river-to-sea flowing water, dual biome sets (20 *Paisaje* / 14 *Clásico*), volumetric clouds, and regional weather fronts.
   - **EDEN // HYDRA integration (`4/5 · 4/5`):** Upgrade `greedy_mesh_chunk` in `public/wasm/voxel-core.wasm` using `vx-mesh` bitmask binary greedy meshing for faster post-explosion remeshing in `createPortalsDestructionSystem`, adapt `1/8`-block carving for precision beams in `PORTALS_ARSENAL_WEAPONS`, and port river-to-sea routing into `createPlanetWaterMaterial` (`src/shaders/planet-shaders.js`).

4. **[`Wachu2005/jev-alchemy`](https://github.com/Wachu2005/jev-alchemy)** *(1★ · JS · `MIT` · Pushed `2026-09-29` · Also referenced in **D2**)*
   - **Verified facts:** Zero-dependency WebGL2 falling-sand engine driven by **generic motion classes** (powder, liquid, gas, creature) plus **probabilistic pairwise reaction tables** (e.g., lava+water yields a probabilistic mix of steam and obsidian), blast shockwaves that launch **persistent flying material debris**, lava slope lighting, and **black-hole vortex light-lensing**. (Optional LLM "Jev" only generates tables; runtime core is pure probabilities.)
   - **EDEN // HYDRA integration (`4/5 · 2/5`):** Replace rigid 1:1 reaction rules in `step_ca_sand` (`public/wasm/voxel-core.wasm` / `portals/src/core/voxel-portals.js`) with probabilistic multi-outcome reaction matrices, launch detached cells as ballistic debris in `DestroyVfxSystem`, and layer gravitational lensing into `createLiquidVortexMaterial` (`src/shaders/world-shaders.js`).

5. **[`threert/SpellscapeRT`](https://github.com/threert/SpellscapeRT)** *(0★ · TS · `MIT` · Pushed `2026-12-21` · Also referenced in **D4**)*
   - **Verified facts:** TypeScript + Three.js + ThreeRT sandbox running identical scenes across **WebGPU** (13 VFX including Sky Rift, Black Hole, Blade Formation, World Splitter) and **WebGL2 lite mode** (`vfx=lite`, 5 lighter procedural variants). Supports river carving, freezing water to ice, terrain rock pulls, tower breaking, **time-stop projectile suspension**, and reactive Web Audio.
   - **EDEN // HYDRA integration (`4/5 · 3/5`):** Mirror its dual-tier WebGPU/WebGL2 VFX architecture (`src/shaders/post-pipeline.js`, `src/modules/adaptive-perf.js`), add time-dilation projectile freeze into `DestroyVfxSystem` and `PlanetDestructionEngine`, and author a TSL "World Splitter" slash wave shader in `src/shaders/world-shaders.js`.

6. **[`zimkk/mynecraft`](https://github.com/zimkk/mynecraft)** *(3★ · TS · `MIT` · Pushed `2026-06-16`)*
   - **Verified facts:** Self-contained TS + Three.js + Vite voxel engine (runtime deps: only `three` + `simplex-noise`) with chunk meshing, AABB physics, raycasting, **BFS flood-fill light propagation** (torches, glowstone, lava), day/night cycle, caves/lava, and 15 s `localStorage` autosave.
   - **EDEN // HYDRA integration (`3/5 · 2/5`):** Add BFS flood-fill light propagation for emissive `VOXEL_MATS` (`lava`, `fire`, `biolum`, `hydra`, `plasma`) so plasma blasts and molten strata illuminate cavern walls inside `VoxelPortalsManager` / `createPortalsDestructionSystem`.

7. **[`lex/falling-sand-game-wasm`](https://github.com/lex/falling-sand-game-wasm)** *(1★ · Rust · `BSD-3-Clause` · Pushed `2024-10-25`)*
   - **Verified facts:** Hybrid Rust→WASM + TS/Vue falling-sand simulator cleanly split across `rust/src/lib.rs`, `particle.rs`, `renderer.rs`, and `utils.rs`.
   - **EDEN // HYDRA integration (`3/5 · 2/5`):** Benchmark `particle.rs` + `renderer.rs` memory-mapped buffer handoff against EDEN's ping-pong WASM pointer contract in `public/wasm/voxel-core.wasm` to cut JS↔WASM marshaling overhead for `sand` mode in `VoxelPortalsManager`.

8. **[`EVEDensity/MineWorld`](https://github.com/EVEDensity/MineWorld)** *(25★ · JS · `MIT` · Pushed `2026-07-18`)*
   - **Verified facts:** Zero-build native Three.js r160 ES-module voxel game with Simplex terrain, 7 voxel types, patrolling AI bots, and built-in **mobile virtual joystick + dual touch build/break buttons**.
   - **EDEN // HYDRA integration (`2/5 · 1/5`):** Borrow compact chunk lifecycle patterns and touch build/break ergonomics for `VoxelPortalsManager`.

9. **[`JSKitty/rusty-sandbox`](https://github.com/JSKitty/rusty-sandbox)** *(30★ · Rust · `MIT` · Pushed `2022-09-04`)*
   - **Verified facts:** Minimalistic, low-dependency Rust sandbox (Macroquad/Miniquad) targeting `wasm32-unknown-unknown` with small footprint and clean physics loops.
   - **EDEN // HYDRA integration (`2/5 · 2/5`):** Use its lean `wasm32-unknown-unknown` crate organization as a template when adding pressure/thermal kernels alongside `step_ca_sand` without bloating `public/wasm/voxel-core.wasm` (`22 KB`).

### Tier B: Architectural & Gameplay Inspiration Only (9 Repos)

> **⚠️ Clean-room reference only; do NOT copy code.** All Tier B repos carry `GPL-3.0`, `NOASSERTION`, or `NONE` licenses, or target incompatible non-web/WASM runtimes.

10. **[`Louistuis/breakpoint`](https://github.com/Louistuis/breakpoint)** *(0★ · TS · `NONE` · Pushed `2026-11-09`)* — **Clean-room reference only; do NOT copy code.** Browser TS + Three.js + Rapier `448×128×448` (`0.2 m`) procedural voxel destruction with **4 standout architectural patterns**: (1) single static Rapier voxel collider (`O(1)` removal), (2) **cube-probe debris collision** for large falling chunks, (3) **1-explosion-per-tick queue** eliminating chain-blast frame spikes, (4) **pixel-budget scaling** preventing Retina `4×` overdraw — plus structural integrity collapse, splinter/shatter materials, and shockwave refraction. Target: `portals/src/core/destroy-portals.js`, `src/modules/planet-destruction.js`, `src/modules/destroy-vfx.js` (`5/5 · 3/5`).
11. **[`R74nCom/sandboxels`](https://github.com/R74nCom/sandboxels)** *(504★ · JS · `NOASSERTION` · Pushed `2026-06-03`)* — **Clean-room reference only; do NOT copy code.** Highest-starred web falling-sand game: 500+ elements, heat simulation, electricity, density displacement, TPS/single-step debug, `Shift+Click` line drawing, and replace mode. Benchmark for enriching EDEN's 14 `VOXEL_MATS` and Slot 8 UX (`portals/src/core/voxel-portals.js`, `portals/src/core/voxel-core.js`; `4/5 · 2/5`).
12. **[`guzhezao/sandcove`](https://github.com/guzhezao/sandcove)** *(116★ · TS · `GPL-3.0` · Pushed `2026-10-28` · Also referenced in **D4**)* — **Clean-room reference only; do NOT copy code.** WebGPU/WGSL beach sandbox coupling GPU heightfield sand bidirectionally with a `256×256` shallow-water grid, stampable molds, tsunami waves, and 91 CPU + 54 Dawn GPU tests. Conceptual reference for ocean-impact tsunami aftermath in `src/modules/planet-destruction.js` and `src/shaders/world-shaders.js` (`4/5 · 3/5`).
13. **[`kiwijuice56/sand-slide`](https://github.com/kiwijuice56/sand-slide)** *(146★ · C++ · `MIT` [non-web GDExtension] · Pushed `2026-09-08`)* — **Clean-room reference only; do NOT copy code** *(runtime mismatch)*. Stateless element-class pattern defining per-material `explode_resistance` and `acid_resistance`. Apply differential resistance scalars across EDEN's 14 `VOXEL_MATS` in `public/wasm/voxel-core.wasm` and `portals/src/core/destroy-portals.js` (`3/5 · 2/5`).
14. **[`Bowserinator/TPTBox`](https://github.com/Bowserinator/TPTBox)** *(27★ · C++ · `GPL-3.0` · Pushed `2026-12-19`)* — **Clean-room reference only; do NOT copy code.** 3D falling-sand in C++20/Raylib using 3D DDA traversal. Reference for update-order bias avoidance alongside `portals/src/core/voxel-dda.js` (`3/5 · 2/5`).
15. **[`KlasterK/moonsbox`](https://github.com/KlasterK/moonsbox)** *(24★ · C++ · `GPL-3.0` · Pushed `2026-12-18`)* — **Clean-room reference only; do NOT copy code.** C++23 headless simulation core (desktop + Emscripten) with thermal conduction, **real-time heatmap overlay**, and material stack. Inspires a TSL thermal debug view in `src/shaders/world-shaders.js` (`3/5 · 2/5`).
16. **[`Stardust-Sandbox/stardust-sandbox-legacy`](https://github.com/Stardust-Sandbox/stardust-sandbox-legacy)** *(22★ · C# · `GPL-3.0` · Pushed `2026-07-20`)* — **Clean-room reference only; do NOT copy code.** C#/MonoGame falling-sand UX reference for customizable simulation bounds and shareable presets alongside `stamp` mode in `portals/src/core/voxel-portals.js` (`2/5 · 2/5`).
17. **[`1j01/pbj-sandbox`](https://github.com/1j01/pbj-sandbox)** *(20★ · JS · `NONE` · Pushed `2026-01-04`)* — **Clean-room reference only; do NOT copy code.** Soft-body jelly/rope sandbox with slow-motion, ghost trails, and documented **live-sim undo/redo timeline drift pitfalls**. Useful for auditing EDEN's 32-step Undo/Redo against active CA ticks (`2/5 · 2/5`).
18. **[`HvKOkla/voxbreak`](https://github.com/HvKOkla/voxbreak)** *(1★ · Rust · `NONE` · Pushed `2026-12-23`)* — **Clean-room reference only; do NOT copy code.** Minimal early-stage Rust/Macroquad `32³`/`64³` destruction skeleton; sanity-check benchmark only (`1/5 · 1/5`).

### Domain 1 Honorable Mentions (Outside Primary 60)

| Repo | Stars | Lang | License | Key Differentiator |
| --- | ---: | --- | --- | --- |
| [`nilkanthdesai76/pixel-sand`](https://github.com/nilkanthdesai76/pixel-sand) | 0 | JS | `MIT` | Typed-buffer 60 FPS WebGL CA with **Earth / Zero-G / Inverted gravity toggle** & thermal heatmap |
| [`cabal312512/puchiworkshop`](https://github.com/cabal312512/puchiworkshop) | 0 | HTML | `MIT` | Single-file soft-body physics toybox with adjustable gravity vector |
| [`kylerharris730-source/crucible`](https://github.com/kylerharris730-source/crucible) | 2 | C | `NONE` | *Clean-room only.* Active-margin chunks, 6 matter phases, heat-melting electrical conductors |
| [`rustcraft-dev/rustcraft`](https://github.com/rustcraft-dev/rustcraft) | 227 | Rust | `NOASSERTION` | *Clean-room only — see primary write-up in **Domain 4 Tier B** (WASM-loaded Rust mods; `CC BY-SA 4.0` texture caveat)* |

---

## Domain 2: Emergent Life, Ecology & Tribes/NPC AI

**Scope:** God-sims, civilization/colony AI, ecology/food webs, genetics/evolution, procedural languages, diplomacy, moods, and narrative chronicles. (`121` keyword hits -> `16` primary repos: `8` Tier A + `8` Tier B, plus `3` extra runners-up.)

### Tier A: Direct Integration Candidates (8 Repos)

1. **[`imsvidskiy/ashfolk`](https://github.com/imsvidskiy/ashfolk)** *(35★ · TS · `MIT`\* — code only; exclude `ashfolk:src/audio/sounds` · Pushed `2026-12-20`)*
   - **Verified facts:** Three.js `0.187` WebGPU/TSL god simulator using Comlink Web Workers (`ashfolk:src/workers/` + `ashfolk:src/simulation/`) decoupled from `ashfolk:src/rendering/`. Tribes gather, hunt, farm, raid, and make peace across Stone→Iron ages; wildlife herds + hunting wolf packs; disasters mirror EDEN's arsenal, plus **burnt land regrows** and **craters fill into lakes**.
   - **EDEN // HYDRA integration (`5/5 · 3/5`):** Mirror the Worker frame/command decoupling to scale population AI without stalling WebGPU rendering; port the **healing-land & crater-to-lake** post-disaster recovery state machine into `src/modules/planet-destruction.js`; add a clickable chronicle feed beside tribe cards in `src/modules/genesis-controller.js`.

2. **[`1homsi/thehumanbox`](https://github.com/1homsi/thehumanbox)** *(210★ · Rust/WASM · `MIT` · Pushed `2026-12-24`)*
   - **Verified facts:** Rust→WASM civilization sandbox (`crates/sim-core` + `crates/headless` determinism sweeps). Tribes invent **procedural languages** (words, grammar, abstract concepts), cultures, religions, cities, treaties, and wars across **45 eras** — 100% locally with zero LLM calls.
   - **EDEN // HYDRA integration (`5/5 · 4/5`):** Replace generic `"Stam #<id>"` labels (`src/modules/genesis-controller.js#L1285`) with emergent tribe names, mottos, religion names, and chronicles driven by existing `public/wasm/planet-eden.wasm` exports (`getDiplomaticStatus`, `areAtWar`, `getCurrentEra`, `getTribeBirths`/`Deaths`). Borrow `crates/headless` determinism sweeps for regression testing.

3. **[`mtgmz14/mundarium`](https://github.com/mtgmz14/mundarium)** *(0★ · Rust · `MIT` · Pushed `2026-12-24`)*
   - **Verified facts:** Pure GPU-free Rust 2024 crate `crates/sim` (`glam`, `serde`, `postcard`, `lz4_flex`, `libm`, `png` — cleanly WASM-compilable). Modules include `culture.rs` (4 distinct peoples: farming Halmar, roaming Tazgar, forest Yrven, mining Skarn), `people.rs`, `town.rs`, `party.rs`, `chronicle.rs`, `calamity.rs`, `power.rs` (32 interacting powers), plus a **self-directing observer camera** and click-to-jump chronicle.
   - **EDEN // HYDRA integration (`5/5 · 4/5`):** Port 4 tribe archetypes, structured chronicle ring-buffer, and saliency-scored observer camera to upgrade `setSecondaryCameraMode("tribe")` in `src/eden-app.js` into an auto-directing camera linked to clickable events in `src/modules/genesis-controller.js`.

4. **[`MesutYilmazJS/gezegen-atolyesi`](https://github.com/MesutYilmazJS/gezegen-atolyesi)** *(0★ · TS · `MIT` · Pushed `2026-10-20` · Also referenced in **D4**)*
   - **Verified facts:** Browser procedural planet evolution sim (Three.js r170, Vite 6). `gezegen-atolyesi:src/sim/` computes equilibrium temperature, greenhouse effect, water state, habitability score, Earth Similarity Index, gas-giant bands, shadowed rings, and catastrophe recovery (supervolcano, ice age, stellar flare, runaway greenhouse). Features a **7-stage evolution timeline** that visibly **stalls with causal explanations** when planetary conditions fail. *(Note: UI strings are in `gezegen-atolyesi:src/i18n/tr.ts`; reuse pure simulation math only.)*
   - **EDEN // HYDRA integration (`4/5 · 2/5`):** Add real-time habitability score + causal evolution-stall diagnostics and catastrophe-recovery timeline bars next to the climate sliders and `GENESIS_SCENARIOS` in `src/modules/genesis-controller.js`, and adapt planet/ring evolution math into `src/shaders/planet-shaders.js`.

5. **[`spacetime1314/lumenia-world`](https://github.com/spacetime1314/lumenia-world)** *(0★ · HTML/JS · `MIT` · Pushed `2026-12-23`)*
   - **Verified facts:** Client-side 60 FPS miniature civilization sandbox with a **5-stage emergent self-awareness curve (`0%–100%`)** (citizens eventually notice the player's cursor and wave), **God Whispers** (inject text into a mind -> awareness-appropriate reply -> saved in personal diary -> **gossiped to friends**), 6 eras × 16 techs × 8 buildings.
   - **EDEN // HYDRA integration (`4/5 · 2/5`):** Add a **"God Whisper"** input inside selected tribe cards (`src/modules/genesis-controller.js`) and per-tribe awareness/belief state propagating across `sharesBorder`/`haveMet` links in `public/wasm/planet-eden.wasm`, triggering cult/prophet arcs and `modifyReputation` diplomacy shifts.

6. **[`TimVan1596/wanguoji`](https://github.com/TimVan1596/wanguoji)** *(0★ · TS · `MIT` · Pushed `2026-11-25`)*
   - **Verified facts:** Autonomous alternate-history sandbox modeling sieges, capital relocation, **rebellion (`REBEL -> STATE`)**, exile/restoration, `KING`/`EMPEROR` ranks, **dynasties & succession**, `HistoryScroll` chronicle, fallen-faction archive, and **return-time offline catch-up**.
   - **EDEN // HYDRA integration (`3/5 · 2/5`):** Layer dynasties, rebel splintering, fallen-tribe archive, and `HistoryScroll` directly over `src/wasm-eden.js` (`getAllTribes`, `getDiplomaticStatus`, `getTribeTerritoryCount`, `getCurrentYear`).

7. **[`svviitzerland/Cavaria`](https://github.com/svviitzerland/Cavaria)** *(16★ · Rust · `MIT` · Pushed `2026-12-24`)*
   - **Verified facts:** 2D Rust colony/mining game where crew members build rooms, rescue lost peers, carry individual mood/body states (fatigue, illness, **quarrels, reconciliations, jokes, player requests**), and defend against night raids and telegraphed giant beasts.
   - **EDEN // HYDRA integration (`3/5 · 4/5`):** Port crew job/request & quarrel-reconcile state machines for `Land FPS` humanoids + dynamic **"Tribe Requests"** badges in `genesis-controller.js`, and borrow telegraphed beast patterns for `warrior`/`creature` rigs in `portals/src/core/destroy-portals.js`.

8. **[`ethanwiegert/agent-inception`](https://github.com/ethanwiegert/agent-inception)** *(5★ · TS · `MIT` · Pushed `2026-12-13` · Primary write-up in **Domain 3 Tier A**)*
   - **Domain 2 focus:** 42 MCP tools enabling external AI agents to act as rival gods/advisors wrapping `src/eden-app.js` actions, villager **World Moments** + emotions, and budgeted JSON rule trees (`trigger → conditions → effects`) for safe moddable tribe reactions.

*(Also note Domain 1 Tier A [`Wachu2005/jev-alchemy`](https://github.com/Wachu2005/jev-alchemy) for optional probabilistic species-behavior tables.)*

### Tier B: Architectural & Gameplay Inspiration Only (8 Repos)

> **⚠️ Clean-room reference only; do NOT copy code.** Copyleft (`GPL-3.0`/`AGPL-3.0`), `NOASSERTION`, `NONE`, or incompatible runtime stacks (`Lua`, `C#`, `Zig`).

9. **[`AlanEdward19/LivingWorld`](https://github.com/AlanEdward19/LivingWorld)** *(4★ · C#/.NET/Godot · `NOASSERTION` · Pushed `2026-12-24`)* — **Clean-room reference only; do NOT copy code.** Highest Domain 2 keyword score (73): continuous universe→street zoom, orbital-physics-driven tides/seasons/harvests, full NPC genetics/memories, and **witness-decay oral history** (*"When the last witness dies, the facts turn into stories"*). Couple EDEN's `rings`/`eclipse`/`seasonProgress` to `getFoodModifier` and drift chronicled events as witness tribes die off (`src/modules/genesis-controller.js`, `public/wasm/planet-eden.wasm`; `5/5 · 4/5`).
10. **[`hayowei/aisandboxgame`](https://github.com/hayowei/aisandboxgame)** *(83★ · JS · `AGPL-3.0` + `CC BY-NC-SA 4.0` prompts · Pushed `2026-12-05`)* — **Clean-room reference only; do NOT copy code.** Local-first BYOK LLM runtime with structured World Cards and multi-protocol adapters. Design pattern for an optional zero-backend "Chronicle Narrator / Tribal Envoy" adapter (`src/modules/genesis-controller.js`; `4/5 · 3/5`).
11. **[`huyanxius/wander-island`](https://github.com/huyanxius/wander-island)** *(2★ · TS/Three.js r184 · `NONE` · Pushed `2026-12-14`)* — **Clean-room reference only; do NOT copy code.** 3D floating-fragment ecology with **forest-cluster reproduction triggers**, overgrazing/carrying capacity, and **diegetic ecosystem-health coupling** where global health drives audio clarity and AI-spirit fluency (`src/modules/genesis-controller.js`, `src/eden-app.js`; `4/5 · 3/5`).
12. **[`liamka/Pocket-Overlord`](https://github.com/liamka/Pocket-Overlord)** *(1★ · TS · `NONE` · Pushed `2026-10-27`)* — **Clean-room reference only; do NOT copy code.** Tight cause-and-effect god-sim: **refugee family migration** away from war/nukes, allied **road/food caravans**, pioneer expeditions, and road-repair/crater-closure recovery (`src/modules/genesis-controller.js`, `src/modules/planet-destruction.js`; `4/5 · 3/5`).
13. **[`piXelicidio/locas-ants`](https://github.com/piXelicidio/locas-ants)** *(167★ · Lua/LÖVE2D · `MIT` [stack mismatch] · Pushed `2025-06-06`)* — **Clean-room reference only; do NOT copy code.** Dual-layer evaporating **food + home pheromone grid** for emergent foraging & tribe supply trails without A* overhead (`public/wasm/planet-eden.wasm`; `3/5 · 2/5`).
14. **[`zenith391/Stella-Dei`](https://github.com/zenith391/Stella-Dei)** *(48★ · Zig · `GPL-3.0` · Pushed `2024-11-09`)* — **Clean-room reference only; do NOT copy code.** SimEarth-style unlockable divine powers; inspires an optional "Guided Genesis" progression toggle alongside open sandbox mode (`src/modules/genesis-controller.js`; `3/5 · 2/5`).
15. **[`bmachek/MoodSwings`](https://github.com/bmachek/MoodSwings)** *(1★ · Rust/Bevy · `GPL-3.0` · Pushed `2026-12-14`)* — **Clean-room reference only; do NOT copy code.** Zero-health-bar **contagious scalar crowd mood** (`calm → alarmed → furious → delighted`) rendered on crisp per-texel face textures (`portals/src/core/destroy-portals.js`; `3/5 · 2/5`).
16. **[`VoxDroid/Bleakshot`](https://github.com/VoxDroid/Bleakshot)** *(4★ · TS/R3F/Rapier · `NONE` · Pushed `2026-04-06`)* — **Clean-room reference only; do NOT copy code.** Structural reference only for decoupled FPS NPC/weapon modules if upgrading `createPortalsDestructionSystem` target rigs (`2/5 · 2/5`).

### Domain 2 Notable Runners-Up (Outside Primary 60)

| Repo | Stars | Lang | License | Key Differentiator |
| --- | ---: | --- | --- | --- |
| [`myusername-dot/Colony`](https://github.com/myusername-dot/Colony) | 1 | Java | `Apache-2.0` | Mutating L-system trees + closed water/mineral nutrient cycles + deterministic seed CSV analytics |
| [`yongjiexue88/Petivolution`](https://github.com/yongjiexue88/Petivolution) | 0 | TS | `NONE` | *Clean-room only.* Utility AI artificial-life ecology simulator |
| [`xarleyn/Vitagene`](https://github.com/xarleyn/Vitagene) | 0 | Rust | `NOASSERTION` | *Clean-room only.* Mutable bytecode genome per cell with multicellular bonding |

---

## Domain 3: Building, Contraptions, Vehicles & Logic/Circuits

**Scope:** Machines, robotics, factory/logistics automation, digital circuits/logic gates, vehicles & soft-body physics, building/sculpting/pottery, crafting, and modding APIs. (`137` keyword hits -> `16` primary repos: `7` Tier A + `9` Tier B.)

### Tier A: Direct Integration Candidates (7 Repos — 6 Primary Write-Ups + 1 Cross-Ref)

1. **[`NaFo44/Cirkuit`](https://github.com/NaFo44/Cirkuit)** *(8★ · TS · `MIT` · Pushed `2026-11-01`)*
   - **Verified facts:** Decoupled browser 2-layer digital circuit sandbox compiling pixels into **electrical nets** (`floating`, `low`, `high`, `conflict`) with atomic switch ticks, unstable-loop detection, `via` connectors, `NOT`/`AND`/clock/D-flip-flop, equipotential probe, encapsulated IC **Modules**, and Zod-validated `.cirkuit` JSON import/export.
   - **EDEN // HYDRA integration (`5/5 · 3/5`):** Embed as a **Patchable Logic Matrix** with three custom sinks: `HydraUniformOut` (writes net/PWM states straight into Hydra `o0–o3` uniforms), `SynthGateCVOut` (triggers envelopes/clocks in `src/vendor/hydra-audio-core.js`), and `VoxelEmitterOut` (energizes blocks in `VoxelPortalsManager`). Shareable `.cirkuit` JSON acts as combined visual+audio+voxel patches.

2. **[`ethanwiegert/agent-inception`](https://github.com/ethanwiegert/agent-inception)** *(5★ · TS · `MIT` · Pushed `2026-12-13` · Also referenced in **D2**)*
   - **Verified facts:** Zero-dependency TypeScript + custom **WebGPU** `512×512` 3D voxel island sandbox with deterministic 20 Hz simulation and **42 MCP tools**. Single append-only **Catalog** (`Materials`, `Parts`, `Designs`, `Rules`, `Relations`), density-driven buoyancy/physics, **mechanical joints** (hinges, axles, sliders, motors, springs, tethers, seats), **named signal channels**, and budgeted JSON rule trees (`trigger → conditions → effects`) — agents never ship raw code.
   - **EDEN // HYDRA integration (`5/5 · 4/5`):** Adopt the **named-channel signal + mechanical constraint catalog** so players or AI directors assemble working windmills, carts, and doors driven by Hydra FFT peaks or `Cirkuit` nets inside `portals/src/core/voxel-portals.js`, and expose curated MCP actions wrapping `src/eden-app.js` / `src/modules/genesis-controller.js`.

3. **[`TejaPriyan/BRICKVERSE`](https://github.com/TejaPriyan/BRICKVERSE)** *(0★ · JS · `MIT` · Pushed `2026-12-22`)*
   - **Verified facts:** Browser 3D brick builder using **Vite 8 + Three.js `0.188.0`** (near-identical to EDEN's `0.187.0`!). Height-aware snap building, translucent ghosts, 13 piece types, **URL-shareable `#build=...` codes**, step-by-step **ghost-slot Blueprint Kits**, Tower Physics Test, 6 modular puzzles, playable vehicles, and mobile virtual thumbstick.
   - **EDEN // HYDRA integration (`4/5 · 2/5`):** Port `#build=...` compact hash-link blueprint sharing and step-by-step ghost-slot Kit Mode into Slot 8 (`portals/src/core/voxel-portals.js`), enabling 1-link contraption sharing across all 477 AI Portals.

4. **[`aorucshiea/block-survival`](https://github.com/aorucshiea/block-survival)** *(1★ · HTML/JS · `MIT` · Pushed `2026-12-18`)*
   - **Verified facts:** Single-file Three.js r128 voxel survival sandbox featuring **`1m → 50cm → 25cm → 10cm` micro-sculpting/carving** (raycasting through carved holes), **strict mass conservation in kg**, randomized cohesion & gravity collapse when supports are sheared, 7 weather states, and clustered ore veins.
   - **EDEN // HYDRA integration (`4/5 · 3/5`):** Add multi-scale sub-voxel carving and cohesion-driven overhang collapse into `public/wasm/voxel-core.wasm` + `portals/src/core/voxel-portals.js` so `DestroyArsenalController` weapons drop unsupported pillars instead of leaving floating slabs.

5. **[`leonardran/dirt-village`](https://github.com/leonardran/dirt-village)** *(0★ · JS · `MIT` · Pushed `2026-12-18`)*
   - **Verified facts:** Zero-CDN Three.js construction sandbox with **persistent deformable heightfield terrain** (ruts, heaps, compaction, paving, weather marks), **13 articulated heavy machines** (bulldozer, excavator, crane, dump truck, hydraulic breaker, winch jeep, etc.) with bespoke audio/haptics, weather traction physics, and keyboard + touch controls.
   - **EDEN // HYDRA integration (`4/5 · 3/5`):** Mine its terrain-deformation channels and articulated vehicle control loop to prototype drivable **Terraforming & Demolition Rigs** (starting with Excavator + Hydraulic Breaker) bridging Genesis zones and `src/modules/destroy-arsenal.js`.

6. **[`shenzhepei/voxel-island-builder`](https://github.com/shenzhepei/voxel-island-builder)** *(1★ · TS · `MIT` · Pushed `2026-08-28`)*
   - **Verified facts:** Three.js `0.171.0` voxel builder with `16×16` chunk streaming, **delta-only persistence** on deterministic seed terrain, co-located grass/water layers, and **custom connected block-set recipe capture**.
   - **EDEN // HYDRA integration (`3/5 · 2/5`):** Adopt delta-only persistence and multi-block recipe capture inside `portals/src/core/voxel-portals.js` to shrink `localStorage` and share-link payloads dramatically.

7. **[`winchxyz/tidewright`](https://github.com/winchxyz/tidewright)** *(80★ · JS · `MIT` · Cross-ref: see primary write-up in **Domain 1 Tier A**)* — Domain 3 focus: wet-cohesion/compaction sandcastle sculpting rules and plain-English cursor verdict readout for Slot 8.

### Tier B: Architectural & Gameplay Inspiration Only (9 Repos)

> **⚠️ Clean-room reference only; do NOT copy code.** Copyleft (`GPL-3.0`), `NOASSERTION`, `NONE`, private source, or non-web native runtimes.

8. **[`lets-all-be-stupid-forever/circuit-artist`](https://github.com/lets-all-be-stupid-forever/circuit-artist)** *(496★ · C/Lua · `GPL-3.0` · Pushed `2026-12-16`)* — **Clean-room reference only; do NOT copy code.** Digital logic where **"Every Circuit Is An Image"**: pixel triangles are NAND gates, **distance-mapped glow pulses**, 3 stacked layers, **delta-based rewindable debugger**, and activity-reactive beep audio. Huge synergy paired with `NaFo44/Cirkuit`: treat Hydra's live `o0` canvas as a glowing circuit-to-synth board (`src/vendor/hydra-audio-core.js`, `src/eden-app.js`, `portals/src/core/voxel-portals.js`; `5/5 · 4/5`).
9. **[`Anuken/Mindustry`](https://github.com/Anuken/Mindustry)** *(30,231★ · Java · `GPL-3.0` · Pushed `2026-12-22`)* — **Clean-room reference only; do NOT copy code.** Flagship automation tower-defense RTS. Reference for decoupled conveyor/fluid/power tick graphs feeding turrets against `meteor` / Destroy waves (`src/modules/genesis-controller.js`, `src/modules/destroy-arsenal.js`; `5/5 · 5/5`).
10. **[`RigsOfRods/rigs-of-rods`](https://github.com/RigsOfRods/rigs-of-rods)** *(1,322★ · C++ · `GPL-3.0` · Pushed `2026-12-21`)* — **Clean-room reference only; do NOT copy code.** Soft-body node-and-beam vehicle deformation simulator; long-term clean-room inspiration for crumpling contraptions under `railgun`/`rocket`/`nuke` hits (`portals/src/core/physics-fx.js`, `src/modules/destroy-arsenal.js`; `4/5 · 5/5`).
11. **[`Bithack/principia`](https://github.com/Bithack/principia)** *(446★ · C++ · `NOASSERTION` · Pushed `2026-12-21`)* — **Clean-room reference only; do NOT copy code.** Unified physics-sensor + mechanical + electronics + script socket graph (`portals/src/core/voxel-portals.js`, `src/vendor/hydra-audio-core.js`; `4/5 · 5/5`).
12. **[`jasursadikov/pottery`](https://github.com/jasursadikov/pottery)** *(43★ · C#/Unity · `MIT` [non-web] · Pushed `2024-02-06`)* — **Clean-room reference only; do NOT copy code** *(runtime mismatch)*. Inspires an audio-waveform-driven Three.js `LatheGeometry` sculptor producing shatterable 3D totems/ceramics in `portals/src/core/voxel-portals.js` (`3/5 · 2/5`).
13. **[`JoshTheDerf/Incredibots-2-HTML5-Open-Source`](https://github.com/JoshTheDerf/Incredibots-2-HTML5-Open-Source)** *(30★ · TS/PIXI · `NOASSERTION` · Pushed `2026-07-07`)* — **Clean-room reference only; do NOT copy code.** Blueprint for a crisp `Edit ↔ Run` contraption test loop (`portals/src/core/physics-fx.js`, `src/modules/destroy-arsenal.js`; `3/5 · 3/5`).
14. **[`UnknownDomainGames/PanguEngine`](https://github.com/UnknownDomainGames/PanguEngine)** *(179★ · Java · `Apache-2.0` [non-web] · Pushed `2026-05-10`)* — **Clean-room reference only; do NOT copy code** *(runtime mismatch)*. Mod-first lifecycle API treating core and community packs uniformly (`src/eden-app.js`, `src/modules/genesis-controller.js`; `3/5 · 4/5`).
15. **[`Factory-Rise/Factory-Rise`](https://github.com/Factory-Rise/Factory-Rise)** *(33★ · None [Rust private] · `Apache-2.0` · Pushed `2020-08-08`)* — **Clean-room reference only; do NOT copy code** *(source private; stalled Aug 2020)*. Checklist for low-footprint headless factory progression (`3/5 · 4/5`).
16. **[`traffloat/traffloat`](https://github.com/traffloat/traffloat)** *(27★ · Rust · `NONE` · Pushed `2026-12-10`)* — **Clean-room reference only; do NOT copy code.** `physics ↔ protocol messages ↔ reduced-detail scene` decoupling ideal for offloading Genesis simulations into a Worker/WASM thread (`src/modules/genesis-controller.js`, `src/eden-app.js`; `3/5 · 4/5`).

---

## Domain 4: Procedural Worldgen, Shaders & VR/XR

**Scope:** Planetary worldgen, biomes, LOD, GPU/WGSL/TSL rendering, WebXR, hand-tracking, and cross-platform packaging. (`192` keyword hits -> `16` primary repos: **`7` Tier A + `9` Tier B** after reclassifying `rustcraft-dev/rustcraft` to Tier B for strict SPDX compliance.)

### Tier A: Direct Integration Candidates (7 Repos — 3 New Write-Ups + 4 Cross-Refs)

1. **[`marginsystems/wizard-game`](https://github.com/marginsystems/wizard-game)** *(2★ · TS [Three.js + Rapier + MediaPipe] · `MIT` · Pushed `2026-12-24`)*
   - **Verified facts:** Browser 3D gesture-driven spell sandbox running **local MediaPipe webcam hand-tracking** (zero camera upload) mapped directly to kinetic/destructive physics actions.
   - **EDEN // HYDRA integration (`5/5 · 3/5`):** Add webcam hand-tracking spell/tool gestures as a **zero-hardware alternative to Meta Quest 3 controllers**: fist slam = meteor crater, pinch-drag = tower slice, peace hold = Zenith sun throw, horns flick = lightning chain. Plugs cleanly into `_triggerVrTool` (`portals/src/core/xr.js`) and desktop `portals/src/core/fps-exosuit-rig.js`.

2. **[`furktunay/geocrafter`](https://github.com/furktunay/geocrafter)** *(41★ · JS · `MIT` · Pushed `2026-10-13`)*
   - **Verified facts:** Aligns destructible 3D voxel geometry with **360° equirectangular environment panoramas** (works out of the box on free Amsterdam Street View snapshots without a Google API key).
   - **EDEN // HYDRA integration (`3/5 · 2/5`):** Enables real-world photo-backdrop Portal rooms and skybox demolition arenas (`src/eden-app.js`, `portals/src/core/fps-exosuit-rig.js`).

3. **[`BrendanH18/VoxelCraft`](https://github.com/BrendanH18/VoxelCraft)** *(4★ · Rust `wgpu` · `Apache-2.0` / `MIT` dual · Pushed `2026-12-24`)*
   - **Verified facts:** Rust + `wgpu` voxel engine featuring automated parity tests across recipes, loot, mob behavior, biomes, structures, and multi-dimension portals.
   - **EDEN // HYDRA integration (`3/5 · 3/5`):** Clean-license reference for deterministic WASM worldgen testing and multi-dimension portal state (`public/wasm/voxel-core.wasm`, `src/eden-app.js`, `src/shaders/world-shaders.js`).

4. **[`B4rtekk1/Minerust`](https://github.com/B4rtekk1/Minerust)** *(10★ · Rust · `MIT` · Cross-ref: see primary write-up in **Domain 1 Tier A**)* — Domain 4 focus: compute-culled Hi-Z indirect terrain + 23 deterministic biomes + brick-DF shadows/god rays.
5. **[`202224052roldan/MotorVoxel`](https://github.com/202224052roldan/MotorVoxel)** *(1★ · Rust · `Apache-2.0` · Cross-ref: see primary write-up in **Domain 1 Tier A**)* — Domain 4 focus: river-to-sea routing, dual biome sets, volumetric clouds, `×2`/`×4` LOD horizons.
6. **[`MesutYilmazJS/gezegen-atolyesi`](https://github.com/MesutYilmazJS/gezegen-atolyesi)** *(0★ · TS · `MIT` · Cross-ref: see primary write-up in **Domain 2 Tier A**)* — Domain 4 focus: 5-Gyr planetary equilibrium math, gas-giant bands, shadowed rings (translate GLSL concepts to TSL).
7. **[`winchxyz/tidewright`](https://github.com/winchxyz/tidewright)** *(80★ · JS · `MIT` · Cross-ref: see primary write-up in **Domain 1 Tier A**)* — Domain 4 focus: port GLSL ping-pong coastal erosion/deposition textures to WebGPU compute/TSL storage textures.

*(Cross-domain runner-up: [`threert/SpellscapeRT`](https://github.com/threert/SpellscapeRT) — see **Domain 1 Tier A**; extra runner-up: [`NeonMedusa/ZBlock`](https://github.com/NeonMedusa/ZBlock), 3★, Zig/`wgpu`, `Apache-2.0`, minimal VRAM experiments, author notes unfinished/low-FPS.)*

### Tier B: Architectural & Gameplay Inspiration Only (9 Repos)

> **⚠️ Clean-room reference only; do NOT copy code.** Copyleft (`GPL-3.0`, `AGPL-3.0`, `LGPL-3.0`), `NOASSERTION`, `NONE`, non-web runtime, or false positive.

8. **[`PixelGuys/Cubyz`](https://github.com/PixelGuys/Cubyz)** *(3,808★ · Zig/Vulkan · `GPL-3.0` · Pushed `2026-12-23`)* — **Clean-room reference only; do NOT copy code.** Gold-standard **3D chunks (no height/depth limit)** + aggressive voxel LOD enabling massive horizons. Clean-room blueprint for orbital-to-surface LOD rings in `PlanetEdenXrController` (`src/shaders/planet-shaders.js`, `src/modules/adaptive-perf.js`, `src/eden-app.js`; `5/5 · 4/5`).
9. **[`rustcraft-dev/rustcraft`](https://github.com/rustcraft-dev/rustcraft)** *(227★ · Rust/Bevy · `NOASSERTION` [README dual `MIT` code + `CC BY-SA 4.0` textures] · Pushed `2026-12-24` · Also referenced in **D1**)* — **Clean-room reference only; do NOT copy code or textures.** *(Reclassified from D4 Tier A to Tier B for strict SPDX compliance.)* Seamless surface→Abyss shaft→orbital rocket overlooking a spherical planet, plus hot-loaded Rust→WASM modding architecture (`src/eden-app.js`, `src/shaders/planet-shaders.js`, `src/three-webgpu.js`; `4/5 · 4/5`).
10. **[`Dreamtowards/Ethertum`](https://github.com/Dreamtowards/Ethertum)** *(566★ · Rust/Bevy · `GPL-3.0` · Pushed `2026-10-22`)* — **Clean-room reference only; do NOT copy code.** Cross-platform CI matrix covering Windows/Linux/macOS/Android/iOS/WASM (`build_wasm_release.yml`) from one Rust codebase — parity benchmark for EDEN's web, `native/windows-rust/`, `native/android/`, and `native/quest3/` targets (`3/5 · 3/5`).
11. **[`Rayan-XOO/horizon`](https://github.com/Rayan-XOO/horizon)** *(122★ · Rust/`wgpu` · `NOASSERTION` API / **`LGPL-3.0` in `LICENSE`** / README wrongly says `MIT` · Pushed `2026-12-22`)* — **Clean-room reference only; do NOT copy code.** License trap warning! Useful solely as a UX pattern for Android/Quest 3 diagnostics (`logs/latest.log`, "Share logs" zip) in `native/quest3/` (`3/5 · 3/5`).
12. **[`Yellow-Dog-Man/Resonite.UnitySDK`](https://github.com/Yellow-Dog-Man/Resonite.UnitySDK)** *(94★ · C#/Unity · `MIT` [non-web] · Pushed `2026-12-23`)* — **Clean-room reference only; do NOT copy code** *(runtime mismatch)*. Live editor-to-VR scene-push blueprint (`ResoniteLink`) for authoring portals straight onto Quest 3 (`native/quest3/`, `portals/src/core/xr.js`; `3/5 · 3/5`).
13. **[`trebeljahr/minecraft-clone`](https://github.com/trebeljahr/minecraft-clone)** *(4★ · TS/Three.js · `AGPL-3.0` · Pushed `2026-11-11`)* — **Clean-room reference only; do NOT copy code.** Clean `16×16×16` Web Worker terrain/sunlight/meshing offload so main thread only draws (`src/eden-app.js`, `portals/src/core/fps-exosuit-rig.js`; `3/5 · 2/5`).
14. **[`naikari/naikari`](https://github.com/naikari/naikari)** *(94★ · C/OpenGL · `NOASSERTION` · Pushed `2026-12-13`)* — **Clean-room reference only; do NOT copy code.** Mild star-system navigation, faction territory, and ship loadout gameplay inspiration (`2/5 · 2/5`).
15. **[`BSoDium/The-PyOS-Project`](https://github.com/BSoDium/The-PyOS-Project)** *(82★ · Python/Panda3D · `GPL-3.0` · Archived `true` · Pushed `2023-03-02`)* — **Clean-room reference only; do NOT copy code.** Dead/archived orbital HUD & impact prototype (`2/5 · 2/5`).
16. **[`tonguesking/awesome-sandbox`](https://github.com/tonguesking/awesome-sandbox)** *(4★ · TS · `NONE` · Pushed `2026-12-24`)* — **Excluded false positive.** Directory of cloud microVM sandboxes for AI agents, unrelated to games (`1/5 · 1/5`).

*(Cross-domain mention: [`guzhezao/sandcove`](https://github.com/guzhezao/sandcove), `GPL-3.0` — see **Domain 1 Tier B**.)*

---

## Bonus Section: Permissive WebGPU / Three.js / Rust-WASM Sandbox Building Blocks

All **12 core libraries** below sit **outside** `topic:sandbox-game`, carry strictly permissive licenses (`MIT` / `Apache-2.0`), were verified live via GitHub API on `2026-12-24`, and are **confirmed absent** from `package.json` (zero duplication with already-installed `three@0.187.0`, `@dgreenheck/three-pinata@^2.0.1`, and `plinkfx@^0.3.0`).

| # | Library | Stars | License | Lang | Pushed | Category | EDEN // HYDRA Target(s) | Impact / Effort | WebGPU/TSL Fit & Concrete Usage |
| ---: | --- | ---: | --- | --- | --- | --- | --- | :---: | --- |
| 1 | [`dimforge/rapier`](https://github.com/dimforge/rapier) *(replaces archived `dimforge/rapier.js`, 707★)* | 6,495 | `Apache-2.0` | Rust / WASM TS | `2026-11-01` | Rigid-body physics, joints, CCD | `portals/src/core/fps-exosuit-rig.js`, `src/eden-app.js` | 5/5 · 3/5 | **Full (headless WASM).** Note: `rapier.js` is archived and merged into `dimforge/rapier/typescript`. Drives fractured debris alongside `@dgreenheck/three-pinata`, vehicle suspension, and kinematic exosuit controller. |
| 2 | [`jrouwe/JoltPhysics.js`](https://github.com/jrouwe/JoltPhysics.js) | 613 | `MIT` | C++ / WASM | `2026-12-23` | Large-scale rigid + soft-body physics | `src/eden-app.js`, `portals/src/core/fps-exosuit-rig.js` | 4/5 · 4/5 | **Full (headless WASM).** Alternative to Rapier when soft-body destruction, wheeled/tracked vehicles, and rock-solid large-pile stability matter most. |
| 3 | [`Mugen87/yuka`](https://github.com/Mugen87/yuka) | 1,488 | `MIT` | JavaScript | `2026-12-03` | Autonomous AI, steering, FSM | `src/shaders/world-shaders.js`, `src/eden-app.js` | 5/5 · 2/5 | **Full (renderer-agnostic).** Flocking, pursue/evade, obstacle avoidance, perception memory, and spatial hashing for birds, ocean mantas, drones, and tribes. |
| 4 | [`isaac-mason/recast-navigation-js`](https://github.com/isaac-mason/recast-navigation-js) | 464 | `MIT` | TS / WASM | `2026-10-30` | Dynamic NavMesh & crowd sim | `src/eden-app.js` | 4/5 · 3/5 | **Full (headless WASM).** Rebuilds tiled navmeshes dynamically after cratering or demolition, with crowd avoidance for enemies and creatures. |
| 5 | [`gkjohnson/three-mesh-bvh`](https://github.com/gkjohnson/three-mesh-bvh) | 3,672 | `MIT` | JavaScript | `2026-12-16` | Spatial BVH acceleration | `portals/src/core/fps-exosuit-rig.js`, `src/eden-app.js` | 5/5 · 2/5 | **Full (geometry-only).** Sub-ms raycasting, capsule/sphere queries, and SDF checks on displaced terrain & portal meshes without stalling 90 Hz WebXR. |
| 6 | [`gkjohnson/three-bvh-csg`](https://github.com/gkjohnson/three-bvh-csg) | 974 | `MIT` | JavaScript | `2026-11-24` | Dynamic Boolean CSG carving | `src/eden-app.js` | 4/5 · 2/5 | **Full (geometry-only).** Built on `three-mesh-bvh`: carve real craters, tunnels, and portal doorways before passing fragments to `@dgreenheck/three-pinata`. |
| 7 | [`fenomas/noa`](https://github.com/fenomas/noa) | 695 | `MIT` | JavaScript | `2023-07-31` | Voxel chunk meshing & AABB | `src/eden-app.js`, `portals/src/core/voxel-portals.js` | 3/5 · 3/5 | **Reference / partial (stale since 2023).** Clean greedy chunk storage, culling, and swept-AABB patterns; verify WebGPU material compatibility before direct import. |
| 8 | [`matsuoka-601/WebGPU-Ocean`](https://github.com/matsuoka-601/WebGPU-Ocean) *(companion: [`WaterBall`](https://github.com/matsuoka-601/WaterBall), 411★, `MIT`)* | 581 | `MIT` | TS (WebGPU/WGSL) | `2025-06-09` | WGSL compute MLS-MPM fluids | `src/shaders/planet-shaders.js`, `src/three-webgpu.js` | 4/5 · 4/5 | **WGSL compute-native.** Real-time 3D MLS-MPM fluid simulation; `WaterBall` specifically solves **fluid simulation on a sphere** — ideal R&D match for Planet Eden. |
| 9 | [`owenyuwono/poseidon`](https://github.com/owenyuwono/poseidon) | 331 | `MIT` | JS (`three/webgpu` + TSL) | `2026-08-20` | Native WebGPU/TSL FFT ocean | `src/shaders/planet-shaders.js` | 5/5 · 2/5 | **Drop-in TSL/WebGPU!** GPU-driven real-time FFT ocean written natively in Three.js WebGPU/TSL — zero GLSL translation tax to upgrade `createPlanetWaterMaterial`. |
| 10 | [`dgreenheck/ez-tree`](https://github.com/dgreenheck/ez-tree) | 1,875 | `MIT` | JS (Three.js) | `2026-07-16` | Procedural trees & foliage | `src/shaders/world-shaders.js`, `src/eden-app.js` | 4/5 · 1/5 | **Full (`BufferGeometry`).** Same author as installed `@dgreenheck/three-pinata`! Outputs parametric branches/leaves directly into `createSurfaceInstancedMaterial`. |
| 11 | [`Alchemist0823/three.quarks`](https://github.com/Alchemist0823/three.quarks) | 1,532 | `MIT` | TS (Three.js) | `2026-11-18` | Batchable GPU particle VFX | `src/modules/destroy-vfx.js`, `src/shaders/post-pipeline.js` | 4/5 · 3/5 | **Partial caveat.** Audit custom `ShaderMaterial` usage against EDEN's `three/webgpu` renderer before adopting on Planet Eden; strong fit for explosions/ribbons/plumes. |
| 12 | [`takram-design-engineering/three-geospatial`](https://github.com/takram-design-engineering/three-geospatial) | 1,826 | `MIT` | TS (Three.js) | `2026-05-27` | Atmosphere, clouds & aerial perspective | `src/shaders/planet-shaders.js` | 5/5 · 3/5 | **Port/TSL caveat.** Physically grounded Bruneton-style atmospheric scattering & volumetric clouds; port math into TSL nodes rather than mixing WebGL `EffectComposer`. |

### Bonus Watchlist & Explicit Skip

| Status | Library | Stars | License | Pushed | Note |
| :---: | --- | ---: | --- | --- | --- |
| Quick Win | [`pmndrs/detect-gpu`](https://github.com/pmndrs/detect-gpu) | 1,232 | `MIT` | `2026-12-20` | Drop-in GPU benchmark tier classifier for `_probeGpuRenderer()` in `src/modules/adaptive-perf.js#L194` (Impact `4/5`, Effort `1/5`). |
| Watchlist | [`maxliebscher/WeedsJS`](https://github.com/maxliebscher/WeedsJS) | 195 | `MIT` | `2026-12-24` | Procedural grass, crops & wildflower habitats built natively for Three.js + WebGPU. |
| Watchlist | [`Zicore/swash`](https://github.com/Zicore/swash) | 228 | `MIT` | `2026-12-18` | Real-time ocean, surf & sand simulation in Three.js + WebGPU. |
| Watchlist | [`rajveersinh-is-dev/terrain-erosion-engine`](https://github.com/rajveersinh-is-dev/terrain-erosion-engine) | 1 | `MIT` | `2026-10-23` | WebGPU compute hydraulic & thermal terrain erosion with Three.js. |
| **Skip** | [`pmndrs/postprocessing`](https://github.com/pmndrs/postprocessing) | 3,159 | `Zlib` | `2026-12-23` | Excellent for WebGL2 `EffectComposer`, **not** a drop-in fit for EDEN's `three/webgpu` `RenderPipeline` in `src/shaders/post-pipeline.js`. |

---

## License Compliance Matrix

### SPDX Policy Table

| License Group | Dataset Count (`433`) | Tier Eligibility | EDEN // HYDRA Policy |
| --- | ---: | :---: | --- |
| `MIT` | 127 | **Tier A** (if Web/WASM) | Code/shader/algorithm reuse permitted with copyright + license notice in `PORTALS-THIRD-PARTY-NOTICES.txt` (or root notices). Exclude any non-MIT assets! |
| `Apache-2.0` | 19 | **Tier A** (if Web/WASM) | Reuse permitted with license notice + `NOTICE` preservation + patent grant. |
| `BSD-3-Clause` | 2 | **Tier A** (if Web/WASM) | Reuse permitted with copyright/disclaimer retention; no endorsement clause. |
| `ISC` | 2 | **Tier A** (if Web/WASM) | Permissive (equivalent to MIT); keep notice. |
| `CC0-1.0` | 3 | **Tier A** | Public-domain dedication; safe for code, tables, and assets. |
| `Unlicense` / `WTFPL` | 1 / 2 | Conditional | Verify repo has no third-party bundled assets before reuse. |
| `Zlib` | 0 *(watchlist)* | Conditional | Permissive (e.g., `pmndrs/postprocessing`); notice required if modified. |
| `CC-BY-4.0` | 1 | Assets Only | Attribution required; generally avoid mixing into code crates. |
| `LGPL-2.1` / `LGPL-3.0` | 1 *(+`horizon`)* | **Tier B Only** | Weak copyleft — do **not** vendor/statically link into EDEN's bundled web/WASM/APK builds; clean-room reference only. |
| `GPL-2.0` / `GPL-3.0` | 3 / 49 | **Tier B Only** | Strong copyleft — **zero code copying**; clean-room architectural/gameplay study only. |
| `AGPL-3.0` | 11 | **Tier B Only** | Network copyleft — **zero code copying**; incompatible with proprietary/permissive hosted web apps. |
| `NOASSERTION` | 49 | **Tier B Only** | Custom, mixed, or conflicting license files — treat as restricted until legal review; clean-room only. |
| `NONE` | 163 | **Tier B Only** | Default copyright / all rights reserved — **zero code copying**; clean-room only. |

### Verified Asset & Mixed-License Caveats

| Repository | GitHub API SPDX | Actual Verified Situation | Mandatory Rule |
| --- | --- | --- | --- |
| [`rustcraft-dev/rustcraft`](https://github.com/rustcraft-dev/rustcraft) | `NOASSERTION` | README states dual `MIT` code + **`CC BY-SA 4.0` Pixel Perfection–derived textures** | Tier B overall; **never copy textures or art assets** |
| [`imsvidskiy/ashfolk`](https://github.com/imsvidskiy/ashfolk) | `MIT` | Code is `MIT`, but README states **`ashfolk:src/audio/sounds` (ElevenLabs) is all-rights-reserved** | Tier A code OK; **never copy `ashfolk:src/audio/sounds`** |
| [`Rayan-XOO/horizon`](https://github.com/Rayan-XOO/horizon) | `NOASSERTION` | README wrongly says `MIT`, **actual `LICENSE` file is `LGPL-3.0`** | Strict Tier B clean-room only |
| [`hayowei/aisandboxgame`](https://github.com/hayowei/aisandboxgame) | `AGPL-3.0` | Code is `AGPL-3.0-or-later` AND **`prompts/LICENSE` is `CC BY-NC-SA 4.0`** | Strict Tier B clean-room only |
| [`Factory-Rise/Factory-Rise`](https://github.com/Factory-Rise/Factory-Rise) | `Apache-2.0` | Releases/docs repo only; **game source is private** per README | Tier B documentation study only |
| [`tonguesking/awesome-sandbox`](https://github.com/tonguesking/awesome-sandbox) | `NONE` | Cloud microVM directory for AI agents (not a game) | Excluded false positive |

---

## Prioritized EDEN // HYDRA Extension Roadmap

Concrete upgrades sequenced strictly by ROI (Impact / Effort), WebGPU/TSL compatibility, and clean module isolation for parallel `/swarm` execution.

### Roadmap Flow Diagram

```mermaid
flowchart TD
    P1["Phase 1: Quick Wins (1-3 Days)"]
    P1A["Ocean & Flora Upgrades (poseidon, ez-tree, detect-gpu)"]
    P1B["Crater Slumping & CA Reactions (tidewright, jev-alchemy, sand-slide)"]
    P1C["1-Blast/Tick & Genesis UX (breakpoint clean-room, gezegen-atolyesi, lumenia-world)"]
    P1D["Portal Blueprint Links (BRICKVERSE #build= hash, delta saves)"]

    P2["Phase 2: Medium Upgrades (1-2 Weeks)"]
    P2A["BVH, CSG & Rigid Debris (three-mesh-bvh, three-bvh-csg, rapier)"]
    P2B["Patchable Logic-to-Hydra Bay (Cirkuit + circuit-artist glow TSL)"]
    P2C["Hand-Tracking & Wildlife AI (wizard-game MediaPipe, yuka, recast)"]
    P2D["Living World & Recovery (ashfolk healing-land, wanguoji, LivingWorld myth decay)"]
    P2E["Voxel Lighting & Time-Freeze (mynecraft BFS light, SpellscapeRT, thermal view)"]

    P3["Phase 3: Moonshots (3+ Weeks)"]
    P3A["WASM Binary Greedy Mesh & Sub-Voxels (MotorVoxel, block-survival)"]
    P3B["GPU-Driven Hi-Z & Brick-DF GI (Minerust, three-geospatial, Cubyz LOD)"]
    P3C["Emergent Languages & 4 Archetypes (thehumanbox, mundarium)"]
    P3D["Mechanical Catalog & MCP Gods (agent-inception joints + WebGPU-Ocean sphere)"]

    P1 --> P1A
    P1 --> P1B
    P1 --> P1C
    P1 --> P1D
    P1A --> P2A
    P1B --> P2E
    P1C --> P2D
    P1D --> P2B
    P2A --> P3B
    P2B --> P3D
    P2D --> P3C
    P2E --> P3A
    P1A --> P2C
```

### Phase 1: Quick Wins (1–3 Days) — ✅ Completed (`2026-12-24`)

| Item | Sources (License / Tier) | Target File(s) | Impact / Effort | Suggested `/swarm` Split |
| --- | --- | --- | :---: | --- |
| ✅ Native WebGPU/TSL FFT ocean upgrade | `owenyuwono/poseidon` (`MIT`, Bonus) | `src/shaders/planet-shaders.js` | 5/5 · 2/5 | `ocean-shader` (TSL node port) |
| ✅ Procedural tree/foliage library + GPU tier auto-probe | `dgreenheck/ez-tree` *(lean zero-texture MIT port)* + `pmndrs/detect-gpu` (`MIT`, Bonus) | `src/modules/procedural-flora.js`, `src/shaders/world-shaders.js`, `src/modules/adaptive-perf.js` | 4/5 · 1/5 | `flora-perf` (geometry + `_probeGpuRenderer()`) |
| ✅ Antisymmetric `repose(m, c)` crater-rim slumping + probabilistic CA reactions + resistance scalars | `winchxyz/tidewright` (`MIT`, D1) + `Wachu2005/jev-alchemy` (`MIT`, D1) + `kiwijuice56/sand-slide` (clean-room, D1) | `src/shaders/planet-shaders.js`, `src/shaders/world-shaders.js`, `portals/src/core/voxel-core.js`, `portals/src/core/voxel-portals.js`, `portals/src/core/destroy-portals.js` | 5/5 · 2/5 | `ca-physics` (WASM/RT pass) |
| ✅ **1-blast-per-tick queue** + shockwave refraction + slow-mo debris trails | `Louistuis/breakpoint` (clean-room, D1) | `portals/src/core/destroy-portals.js`, `src/modules/planet-destruction.js`, `src/modules/destroy-vfx.js` | 5/5 · 2/5 | `blast-throttle` |
| ✅ Habitability/evolution-stall diagnostics + **God Whisper** rumor hook | `MesutYilmazJS/gezegen-atolyesi` (`MIT`, D2) + `spacetime1314/lumenia-world` (`MIT`, D2) | `src/modules/genesis-controller.js`, `src/styles/genesis.css`, `src/eden-app.js` | 4/5 · 2/5 | `genesis-ux` |
| ✅ `#build=` URL-shareable blueprint codes + delta-only chunk saves + ghost-slot Kit Mode | `TejaPriyan/BRICKVERSE` (`MIT`, D3) + `shenzhepei/voxel-island-builder` (`MIT`, D3) | `portals/src/core/voxel-core.js`, `portals/src/core/voxel-portals.js`, `portals/embed-bridge.js` | 4/5 · 2/5 | `portal-blueprints` |

### Phase 2: Medium Upgrades (1–2 Weeks) — ✅ Completed (`2026-12-24`)

| Item | Sources (License / Tier) | Target File(s) | Impact / Effort | Suggested `/swarm` Split |
| --- | --- | --- | :---: | --- |
| ✅ Sub-ms BVH raycast + CSG blast carving + rigid-body debris solver | `gkjohnson/three-mesh-bvh` + `three-bvh-csg` (`MIT`) *(+ `RigidDebrisWorld` spherical solver)* | `src/modules/physics-bvh-csg.js`, `src/modules/destroy-vfx.js`, `src/eden-app.js` | 5/5 · 3/5 | `physics-bvh` + `verifier` |
| ✅ **Patchable Logic-to-Hydra Bay** (`HydraUniformOut`, `SynthGateCVOut`, `VoxelEmitterOut` + glowing pulse canvas) | `NaFo44/Cirkuit` (`MIT`, D3) + `circuit-artist` (clean-room, D3) | `src/modules/logic-hydra-bay.js`, `src/styles/logic-bay.css`, `src/eden-app.js` | 5/5 · 3/5 | `logic-core` + `logic-shader` |
| ✅ Local offline webcam hand-tracking spells (opt-in optical flow + optional `HandLandmarker` hook) | `marginsystems/wizard-game` (`MIT`, D4) | `src/modules/hand-gesture-spells.js`, `portals/src/core/xr.js`, `portals/src/core/destroy-portals.js`, `src/eden-app.js` | 5/5 · 3/5 | `xr-gestures` |
| ✅ Autonomous wildlife steering & spherical post-crater avoidance | `Mugen87/yuka` (`MIT`, Bonus) | `src/modules/wildlife-steering.js`, `src/eden-app.js` | 5/5 · 3/5 | `ecology-nav` |
| ✅ **Healing-land/crater-to-lake** recovery, dynasties & **witness-decay oral history** | `imsvidskiy/ashfolk` (`MIT`, code only, D2) + `TimVan1596/wanguoji` (`MIT`, D2) + `AlanEdward19/LivingWorld` (clean-room, D2) + `liamka/Pocket-Overlord` (clean-room, D2) | `src/modules/planet-destruction.js`, `src/modules/genesis-controller.js`, `src/styles/genesis.css` | 5/5 · 3/5 | `world-worker` + `chronicle-ui` |
| ✅ BFS emissive voxel lighting + structural disconnect/cube-probe debris + **Time-Stop freeze** + **Thermal Heatmap visor** | `zimkk/mynecraft` (`MIT`, D1) + `threert/SpellscapeRT` (`MIT`, D1) + `Louistuis/breakpoint` / `KlasterK/moonsbox` (clean-room, D1) | `portals/src/core/voxel-core.js`, `portals/src/core/voxel-portals.js`, `portals/src/core/destroy-portals.js`, `src/modules/destroy-vfx.js`, `src/shaders/post-pipeline.js` | 4/5 · 3/5 | `voxel-lighting` + `vfx-modes` |

### Phase 3: Moonshots (3+ Weeks) — ✅ Completed (`2026-12-24`) + Total Core Voxel Engine (`uVoxelStrength = 1.0`)

| Item | Sources (License / Tier) | Target File(s) | Impact / Effort | Suggested `/swarm` Split |
| --- | --- | --- | :---: | --- |
| ✅ Binary greedy meshing, `×2`/`×4` LOD rings, **`1/8`-block sub-voxel octree carving**, mass-conserving collapse, and **Unified Core Voxel Engine** (`21` entity kinds: 4 trees, 6 biome props/wildlife, 4 organism pools, 5 tribe buildings, 2 landmarks) | `202224052roldan/MotorVoxel` (`Apache-2.0`, D1/D4) + `aorucshiea/block-survival` (`MIT`, D3) | `src/modules/voxel-world-core.js`, `src/modules/procedural-flora.js`, `src/eden-app.js`, `portals/src/core/voxel-core.js`, `portals/src/core/voxel-portals.js`, `portals/src/core/destroy-portals.js`, `portals/embed-bridge.js` | 5/5 · 4/5 | `voxel-core-engine` + `portals-native-phase3` |
| ✅ GPU capability probe, **Brick-DF soft shadow & 1-bounce GI**, Bruneton Rayleigh+Mie atmosphere, stepped spherical voxel terraces (`uVoxelStrength = 1.0`), stepped voxel water waves & `lodRings`/`brickGi` perf profiles | `B4rtekk1/Minerust` (`MIT`, D1/D4) + `takram-design-engineering/three-geospatial` (`MIT`, Bonus) + `PixelGuys/Cubyz` (clean-room, D4) | `src/three-webgpu.js`, `src/shaders/planet-shaders.js`, `src/shaders/world-shaders.js`, `src/modules/adaptive-perf.js` | 5/5 · 4/5 | `voxel-shaders-gpu` |
| ✅ **Emergent procedural languages** (with dual-parent loanwords), **4 archetypal peoples**, self-directing **Observer Camera Director** & bit-identical **45-era determinism sweeps** (`#a01754c0`) | `1homsi/thehumanbox` (`MIT`, D2) + `mtgmz14/mundarium` (`MIT`, D2) | `src/modules/emergent-civilization.js`, `src/modules/genesis-controller.js`, `src/styles/genesis.css`, `src/eden-app.js` | 5/5 · 4/5 | `emergent-civ-director` |
| ✅ **3 articulated voxel rigs** (`voxel-rover`, `voxel-skiff`, `voxel-turret`, 6 joint types, cap `12`), **42-tool MCP-compatible `EdenSandboxApi`** & deterministic **`RivalGodAgent`** | `ethanwiegert/agent-inception` (`MIT`, D2/D3) + `leonardran/dirt-village` (`MIT`, D3) | `src/modules/voxel-rigs.js`, `src/modules/sandbox-catalog-api.js`, `src/eden-app.js` | 5/5 · 4/5 | `catalog-mcp-rigs` |
| ✅ Quest 3 & pure-Rust Windows loopback **`/api/logs`** (64-line ring) & **`/api/scene-push`** (256 KB / `413` guard) parity + automated verifier (`javac --release 11` + `6/6` Cargo tests) | `Yellow-Dog-Man/Resonite.UnitySDK` (clean-room, D4) + `Rayan-XOO/horizon` (clean-room, D4) + `Dreamtowards/Ethertum` (clean-room, D4) | `native/quest3/src/com/bibberrr/edenhydra/quest3/LocalWebServerService.java`, `native/windows-rust/src/server.rs`, `scripts/verify-native-parity.mjs` | 3/5 · 3/5 | `portals-native-phase3` |

*Unified Core Voxel Engine & Phase 3 verification (`2026-12-24`): `54/54` Dawn/Tint WGSL modules passed (`0` errors), `42/42` `EdenSandboxApi` tools active (incl. `civ.runDeterminismSweep` `#a01754c0` & `visor.setMode` verified in FPS Planet Eden outside Genesis mode), `20` voxelized Portals targets (`450` blocks, avg `22.5`), `0.9625` greedy flat-slab reduction (`0.8452` slab+pillar AO), `6/6` Cargo tests & `javac --release 11` Android/Quest 3 parity passed, `0` console errors across all 6 headless Chrome scenarios.*

---

*Verified against `sandbox-game-all.json` (`433` unique repos), live GitHub READMEs/license files (`2026-12-24`), and `/home/antigravity/bibberrr/eden-hydra-web/` repository contents.*
