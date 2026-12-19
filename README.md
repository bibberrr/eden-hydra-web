# EDEN // HYDRA — native WebGPU rebuild (v8)

A native rebuild of the complete EDEN // HYDRA v6.3 experience on **Three.js r187, WebGPU and TSL**. The explorer, eight-slot exosuit, voxel editor, dual-deck VJ Rig, modular Planet Synth, Cinema 3D, Live Code Lab, the 477-seed Portal Atlas and the Full Studio command deck all live in the typed `src/` application. The app does **not** embed, iframe or load the old runtime; `legacy/` remains only as the untouched comparison reference.

The design work was done with **Game Design Studio** in this DSH profile as the project **EDEN // HYDRA — v8 Native WebGPU Rebuild**. The design project explicitly requires every legacy capability to be rebuilt in the new engine, with no iframe or fallback runtime.

- [Game Design blueprint (exported from Game Design Studio)](docs/GDD-v8-native-webgpu.md)
- [Native parity matrix](docs/NATIVE-PARITY.md)

![EDEN // HYDRA v8 native launcher](docs/screenshots/home.webp)

## Native modes

| Mode | What it does |
| --- | --- |
| **FPS Explorer** | First-person walk over procedural Planet Eden with the rebuilt **8-slot exosuit**: Hands, physics Energy Orb, Wrist Grapple, Scanner, TSL Crystal Builder, Visor, six-mode Portal Gun and the native Voxel Multi-Tool. |
| **Portal Atlas** | Search and filter all **477** worlds and travel into a deterministic, fully native WebGPU reinterpretation with its own terrain, palette, sky and shader gate. |
| **Visual Lab** | Six fullscreen TSL node presets, energy/speed/hue controls, pointer steering, audio reactivity and PNG capture. |
| **VJ Rig** | Two native TSL decks (8 deck presets), A/B crossfader, 8 FX pads, auto-pilot, Web MIDI input and microphone analysis — all inside the Visual Lab stage. |
| **Planet Synth** | The ambient generative Web Audio score, plus a native **Modular Synth**: 6 layers × 16-step sequencer, 4 modes, mute/solo, layer gain, 8 macros, live FFT bands, oscilloscope and 8 snapshots. |
| **Cinema 3D** | Four autonomous surface camera shots, the native **Ring Eclipse** orbital camera with the TSL ring system, and a **◫ PiP Cam** live picture-in-picture canvas feed. |
| **Full Studio** | A `Ctrl+K` native command deck for every mode, plus the **Live Code Lab** editor: 23 native commands, 8 examples, 8 slots, JSON sharing and transactional validation. |

### Screenshots

![Native eight-slot exosuit toolbelt](docs/screenshots/explorer-toolbelt.webp)

![Native VJ Rig with dual TSL decks, FX pads and performance inputs](docs/screenshots/vj-rig.webp)

![Native Modular Planet Synth](docs/screenshots/modular-synth.webp)

![Native Live Code Lab](docs/screenshots/code-lab.webp)

![Cinema 3D Ring Eclipse camera](docs/screenshots/cinema-3d-rings.webp)

![Cinema 3D PiP Cam feed](docs/screenshots/cinema-3d-pip.webp)

![Native Full Studio command deck](docs/screenshots/full-studio-deck.webp)

## Controls

| Context | Input | Action |
| --- | --- | --- |
| Global | `Esc` | Close modal / overlay / return to launcher |
| Global | `Ctrl+K` | Open the native Full Studio command deck |
| Explorer | `W A S D` / arrows · mouse · `Shift` · `Space` | Walk / strafe · look · sprint · jump |
| Explorer | `1`–`8` | Select exosuit slot: Hands, Orb, Grapple, Scanner, Crystal, Visor, Portal Gun, Voxel |
| Explorer | Click / right-click | Fire / alternate native tool (orb, grapple, scan, crystal, visor, portal, place/remove voxels) |
| Explorer | `Q` | Cycle the six Portal Gun modes |
| Explorer | `[` / `]` · `Ctrl+Z` · `Ctrl+Y` | Cycle voxel material · undo · redo |
| Explorer | `T` · `E` · `R` | Portal Atlas · enter gate · reset to Planet Eden |
| Visual Lab | `1`–`6` · pointer | Select TSL preset · steer |
| VJ Rig | `1`–`8` · `AUTO-PILOT` · `MIDI` · `MIC IN` | Pulse FX pad · evolve decks · Web MIDI learn · microphone analysis |
| Modular Synth | `Start modular` · step grid · macros · `S1–S8` | Play / edit pattern / shape sound / save-load snapshots |
| Cinema 3D | shot chips · `Space` · `Ring Eclipse` · `PiP Cam` · `Take control` | Choose camera · pause · orbital ring camera · picture-in-picture feed · hand-off to Explorer |
| Full Studio | `Ctrl+K` → `Live Code Lab` | Open the native script editor; run one statement per line |

## Architecture

```text
src/
├── main.ts                  state, input, native integrations and render loop
├── index.html / style.css   launcher, explorer, VJ, synth, cinema, code lab UI
├── core/
│   ├── PlanetScene.ts       procedural terrain, water, sky, gate, FP/cinema cameras
│   ├── OrbitalScene.ts      TSL planet + ring system (launcher, synth, Ring Eclipse)
│   ├── VisualLab.ts         6 fullscreen TSL visual graphs
│   ├── NativeVJ.ts          dual-deck TSL VJ instrument + 8 FX pads
│   ├── NativeVoxel.ts       TSL instanced voxel editor (14 materials, undo, export)
│   ├── NativeCodeLab.ts     transactional native code interpreter (23 commands)
│   └── themes.ts, noise.ts, gpu.ts, sky.ts
├── audio/
│   ├── SynthEngine.ts       ambient generative score
│   └── NativeModularSynth.ts 6-layer, 16-step native modular synth
└── data/atlas.ts            original manifest + 477 thumbnails
```

**Rendering.** Every scene renders through one `WebGPURenderer` created by `src/core/gpu.ts`; all stage materials are Three.js node materials / TSL. The three.js `WebGPURenderer` can fall back to WebGL 2 with `?webgl=1`. The WGPU stage is shared by the orbital planet, planet terrain, Visual Lab, VJ decks and native tools; no secondary renderer or iframe is loaded.

**Native tools.** The exosuit is implemented with real three.js objects added to the planet scene: ballistic orbs with heightfield collision, a TSL cylinder grapple, projected scanner pulses, TSL crystal cones, a CSS/TSL visor overlay, native portal rings with twin-pair teleports, and a native `NativeVoxelSystem` with InstancedMesh TSL materials, undo/redo, snapshots and `.vox`/`.glb` export.

**Native performance.** The VJ Rig uses one fullscreen `MeshBasicNodeMaterial` whose `colorNode` mixes two TSL deck graphs and an FX chain. The modular synth is a native Web Audio graph (25 ms scheduler, 120 ms look-ahead, 6 filtered voices, delay, convolution reverb, compressor, AnalyserNode). The Code Lab interprets literal commands without `eval` and validates a whole patch before dispatching to the existing native controls.

**Game Design Studio.** The working browser project is stored in the DSH browser profile. Changes to the design: pillar 1 is *Native-first, no shortcuts*, pillar 2 *One WebGPU stage*, pillar 3 *Rebuild, then improve*; the nine mechanics cover the exosuit, Portal Gun, voxel editor, VJ Rig, Cinema 3D, modular synth, Live Code Lab, 477-world gallery and WebXR. The exported Markdown blueprint is in [`docs/GDD-v8-native-webgpu.md`](docs/GDD-v8-native-webgpu.md).

## Run & build

Requires Node.js 22+ and a WebGPU-capable browser (Chrome/Edge/Brave; WebGL 2 fallback available).

```bash
npm install
npm run dev        # Vite dev server http://127.0.0.1:5173
npm run build      # tsc --noEmit && vite build && publish root for Pages
npm run preview    # serve dist on http://127.0.0.1:4173
npm run typecheck
```

The Vite source root is `src/`. `npm run build` writes `dist/` and publishes the generated root `index.html`, `assets/`, `atlas/`, icons and manifest for GitHub Pages; `legacy/` is copied only as the unchanged reference archive and **is never loaded by the v8 UI**.

## Native parity notes

- **No legacy runtime is referenced by the v8 app.** The old `legacy/` tree is kept for comparison/reference only; the v8 launcher no longer links to it.
- The 477 worlds in the v8 Atlas are deterministic native WebGPU reinterpretations seeded from the original manifest and palette; they are not copies of the old handcrafted WebGL meshes.
- WebXR VR/AR entry points (`Enter VR` / `Enter AR` in Explorer) use `navigator.xr` plus the renderer's XR manager. They require a real WebXR-capable headset/browser and were not hardware-tested here.
- Web MIDI (`VJ MIDI`) and microphone analysis (`VJ MIC IN`) have UI entry points and failure handling; they need the corresponding hardware/permission to test end-to-end.
- All other native integrations (exosuit tools, voxel editing, VJ decks/FX/autopilot, modular synth, Code Lab, Cinema Ring Eclipse, live PiP pixels, Full Studio) were exercised in headless Brave on the WebGPU backend.
