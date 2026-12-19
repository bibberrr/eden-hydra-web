# EDEN // HYDRA v8 — native parity matrix

The design rule for v8, set in Game Design Studio, is **native-first, no shortcuts**: a legacy capability may not be satisfied by an iframe, a legacy-runtime import or a dead link. Everything below lives in `src/` and runs on the v8 Three.js r187 / WebGPU / TSL stage or the native Web Audio/WebXR APIs. `legacy/` is retained only as an untouched reference archive and is not loaded by the v8 UI.

The source design blueprint is [`GDD-v8-native-webgpu.md`](GDD-v8-native-webgpu.md).

## FPS Explorer — native eight-slot exosuit

| v6.3 capability | v8 native implementation | Verified |
| --- | --- | --- |
| Eight-slot loadout, `1`–`8` / wheel | `NATIVE_TOOLS` + toolbelt HUD in `main.ts`; all eight selectable buttons and keys | ✅ |
| Hands | bare-hand slot and guidance readout | ✅ |
| Energy Orb | native sphere mesh + ballistic integration against `planet.heightAt`, bounce, lifetime, spawn cap | ✅ |
| Wrist Grapple | camera-ray terrain anchor, TSL tether, instant pull via `planet.teleportTo` | ✅ |
| Scanner | camera ray distance + biome/world readout + scanner pulse | ✅ |
| Crystal Builder | native TSL crystal cones grown from a ground ray hit | ✅ |
| Visor | native overlay state (spectral lines / vignette) + HUD state | ✅ |
| Portal Gun — Dimension Hop | native random-seed hop through `openGateTravel` | ✅ |
| Portal Gun — Planet Clash | in-place seed clash via `travelToWorld(...,{inPlace:true})` | ✅ |
| Portal Gun — Portal × Portal / Twin A↔B | paired native torus rings, placement, walk-through cooldown teleport | ✅ |
| Portal Gun — Reality Anomaly | native stage filter pulse + UI state | ✅ |
| Portal Gun — Citadel Cluster | eight native portal torus signatures around the player | ✅ |
| Portal Gun cycling / clear | `Q` cycles six modes; right-click clears rings | ✅ |
| Voxel Multi-Tool | `NativeVoxel.ts`: TSL InstancedMesh, 14-material palette, brush 1/3, DDA placement, raycast removal, hover preview | ✅ |
| Voxel undo/redo, clear, snapshots, export | native history stack, `serialize`/`restore`, `.vox` text export and `.glb` export | ✅ |
| First-person walking, jump, sprint, mouse look, pointer-lock fallback | existing v7 native `PlanetScene` controller | ✅ |
| 477-world navigation / portal gate | native Atlas seeds and gate travel | ✅ |
| Six biomes / time-of-day palette / weather and world themes | deterministic native `WorldTheme` palettes + sky/terrain materials | ✅ |
| WebXR VR / Quest 3 / AR passthrough entry | `Enter VR` / `Enter AR` in Explorer call `navigator.xr.requestSession` and hand the session to the same `WebGPURenderer` | ⚠️ implemented, hardware/permission test required |

## Native Voxel Multi-Tool — `src/core/NativeVoxel.ts`

| v6.3 capability | v8 native implementation | Verified |
| --- | --- | --- |
| 14 material slots | `VOXEL_PALETTE` with per-material roughness, metalness, emissive and TSL colour | ✅ |
| Brush sizes 1 / 3 | `brush` state, 3×3×3 volume placement/removal | ✅ |
| Build, carve and stack onto existing voxels | DDA to ground / raycast against existing instances, free-face neighbour placement | ✅ |
| Undo / redo / clear | complete history stack with JSON-safe snapshots | ✅ |
| `.VOX` / `.GLB` export | native `.vox` text and merged `GLTFExporter` GLB | ✅ |
| Hover preview | separate additive TSL preview cube | ✅ |
| Max volume / safe cleanup | `maxVoxels`, `dispose`, automatic bounding sphere updates | ✅ |

The native rebuild uses a GPU-instanced TSL block system instead of the old Rust-WASM worker. It is intentionally a voxel tool on the same WebGPU stage: placement is anchored to the native heightfield, with a 4096-instance safety cap.

## VJ Rig — `src/core/NativeVJ.ts` inside Visual Lab

| v6.3 capability | v8 native implementation | Verified |
| --- | --- | --- |
| Dual shader decks A/B | two independent TSL deck graphs (Plasma, Tunnel, Kaleido, Liquid, Starfield, Grid, Vortex, Ripple) mixed in one `MeshBasicNodeMaterial` | ✅ |
| Crossfader | `vj-crossfade` 0–100% uniform, live output | ✅ |
| Eight FX pads | Strobe, Glitch, Chroma, Freeze, Kaleido, Zoom, Invert, Flare with pulse/decay and keyboard `1`–`8` | ✅ |
| 4 / 8 / 16-bar auto-pilot | native auto-pilot timer cycles decks, FX and crossfade | ✅ |
| Web MIDI learn | `VJ MIDI`: notes → FX pulses, CC 74 → crossfade, CC 71 → hue | ⚠️ implemented, hardware/permission test required |
| Microphone / audio kick analysis | `VJ MIC IN`: `getUserMedia` → AnalyserNode → bass/mid/high/kick bands into the decks | ⚠️ implemented, hardware/permission test required |
| Synth/audio reactivity | ambient or modular synth FFT bands feed the deck uniforms | ✅ |
| Pointer steering and speed/hue | native pointer smoothing and TSL palette rotation | ✅ |

## Planet Synth — ambient + native modular

| v6.3 capability | v8 native implementation | Verified |
| --- | --- | --- |
| 6-layer synth | `NativeModularSynth`: SUB, BASS, ARP, PAD, BELL, AIR | ✅ |
| 16-step sequencer | 96-step matrix in native UI + `setStep`/`toggleStep`/`clearPattern` | ✅ |
| Scales / modes | Dorian, Phrygian, Lydian, Hirajoshi | ✅ |
| Layer gain / mute / solo | per-layer gain sliders and M/S buttons | ✅ |
| XY / macro shaping | 8 native macro sliders: cutoff, reverb, delay, attack, shimmer, drive, space, tone | ✅ |
| Breakcore slicer / 8 snapshots | snapshot save/load of full state; step/rhythm slicing through sequencer patterns | ✅ |
| Oscilloscope | live 2048-sample `getWaveform()` rendered to `#synth-scope` | ✅ |
| Ambient generative engine | existing native Web Audio `SynthEngine` (3 patches, 4 modes) retained alongside the modular engine | ✅ |
| MIDI keyboard | Web MIDI hook is available on the VJ Rig; a dedicated keyboard note bridge for the modular synth is part of the next hardware-validation pass | ⚠️ |
| 12 playable pads | pattern pads are the 16 sequencer steps per layer; the original 12-pad keyboard layout is represented by the sequencer grid rather than a separate pad bank | ℹ️ reinterpreted |

## Cinema 3D — native WebGPU director

| v6.3 capability | v8 native implementation | Verified |
| --- | --- | --- |
| Orbital flyover / dolly / ridge / dawn shots | existing native `PlanetScene` cinema paths | ✅ |
| Native Ring Eclipse camera | `Cinema 3D → Ring Eclipse` renders the TSL ring system with the current world palette | ✅ |
| Planetary rings | native TSL ring density/colour in `OrbitalScene` | ✅ |
| Eclipse-style ring pass | native TSL ring system rendered by the Ring Eclipse camera with the current world palette | ✅ |
| Picture-in-picture multi-cam | `◫ PiP Cam` shows a live cropped feed of the same rendered WebGPU frame in a native canvas overlay, updated every frame | ✅ |
| Volcanic eruption FX | no separate volcano particle emitter; eruption energy is represented by the native TSL terrain glow and themed palettes | ℹ️ native reinterpretation |

## Live Code Lab — `src/core/NativeCodeLab.ts`

| v6.3 capability | v8 native implementation | Verified |
| --- | --- | --- |
| Live coding editor | native HTML overlay with monospace editor, run button, log and syntax examples | ✅ |
| Instant evaluation | transactional parser → validated command list → host callbacks; invalid patches apply nothing | ✅ |
| Code slots | 8 native quick slots with save/load and browser JSON serialization | ✅ |
| Reference | 23 native commands with signatures and descriptions (click to append) | ✅ |
| URL / JSON sharing | serialized JSON copy to clipboard | ✅ |
| Hydra JS / GLSL compatibility | v8 uses its own safe literal DSL targeting the native WebGPU controls (no `eval`, no iframe); arbitrary Hydra JS/GLSL source is not executed | ℹ️ native reinterpretation |

## Worlds / Full Studio

| v6.3 capability | v8 native implementation | Verified |
| --- | --- | --- |
| 477-world gallery + search/filter | original manifest + thumbnails; all 477 native v7/v8 procedural WebGPU seeds, not legacy meshes | ✅ |
| World travel / seed themes | native `PlanetScene.applyWorld` + theme materials | ✅ |
| Full Studio all-in-one entry | native `Ctrl+K` command deck switches all modes and VJ directly; toolbelt + VJ + modular synth + Code Lab are one continuous stage | ✅ |
| Original hand-authored Three.js meshes | intentionally replaced by native WebGPU procedural interpretations; `legacy/` remains untouched as reference only | ℹ️ design decision |

## Verification trail

- `npm run typecheck` → pass.
- `npm run build` → pass (production root `assets/index-*.js`, CSS, GLTF chunk).
- Headless Brave, WebGPU backend: home boot; Explorer 8 tools (orb, tether, scan, crystal, visor, portal rings, voxel count/colour); VJ dual decks / FX / crossfade / auto-pilot; Code Lab valid run (6 commands applied) and invalid run (nothing applied); Modular 6×16 grid, 8 macros, 8 snapshots, live playback and FFT bands; Cinema Ring Eclipse and live PiP pixels; Full Studio palette; returning to WebGPU home.
- Legacy runtime is not imported by the v8 app. `legacy/` remains byte-identical to the pre-rebuild archive.
- Not hardware-tested: WebXR sessions, physical MIDI device, microphone permission; these code paths fail gracefully when unavailable.
