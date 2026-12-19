# EDEN // HYDRA — v7 legacy parity matrix

This matrix is the implementation checklist for the **EDEN // HYDRA — v7 Legacy Parity** design project created in **Game Design Studio** (blueprint readiness 90%, saved in the browser profile). Its exported blueprint lives in [`GDD-v7-legacy-parity.md`](GDD-v7-legacy-parity.md).

The parity strategy is recorded in the third pillar of that blueprint: **WebGPU where it wins, legacy truth where it works**. v7-native modes stay Three.js r187 + TSL/WebGPU. The complete, already-tuned v6.3 toolkit is embedded as a first-class compatibility runtime instead of being reduced to a stub or an approximate rewrite. The original files are byte-for-byte unchanged (verified by Git blob hashes).

## Entry points in the new version

| Entry point | Where | What it opens |
| --- | --- | --- |
| **Full Studio — complete legacy suite** | Launcher card 06, or the amber **Full Studio v6.3** button in the top bar on every v7 screen | The full v6.3 runtime in the Full Studio all-in-one mode: every module unlocked together |
| **Classic module deck** | Top of the Full Studio screen | Seven buttons: Full Studio, FPS Explorer Classic, VJ Rig, Cinema 3D, Planet Synth Classic, Live Studio, Portals Classic |
| **Play original v6.3 world** | Portal Atlas → any card → detail modal | The handcrafted v6.3 Three.js world for that exact portal, loaded in the original lossless portal runtime |
| **Open v6.3 WebGL legacy** | Launcher footer | The original v6.3 site in a new tab as a fallback |

The embedded runtime receives a small persistent v7 header with a **Home** wordmark and tab buttons; below it the original UI is live and interactive. Leaving Full Studio stops the embedded frame and resumes the WebGPU launcher. While a legacy embed is open, v7 pauses its own render loop to hand the GPU to the original runtime.

## Feature inventory

Statuses: ✅ = present and reachable in v7; ✅¹ = present via the unchanged v6.3 runtime (all tabs and the original-world runtime were boot-tested in headless Brave); 🔌 = implemented in the original runtime but the matching hardware was not available for an end-to-end hardware test.

### FPS Explorer (v6.3) — `FPS Explorer Classic` tab + Full Studio

| Legacy feature / function | Status | Where |
| --- | --- | --- |
| Full first-person exosuit rig, articulated hands, wrist HUD, real-time shadows | ✅¹ | FPS Explorer Classic |
| 8-slot loadout, `1–8` / wheel: Hands · Energy Orb · Grapple · Scanner · Crystal Builder · Visor · Portal Gun · Voxel Multi-Tool | ✅¹ | FPS Explorer Classic |
| Hands with camera-follow rig / body visibility | ✅¹ | FPS Explorer Classic |
| Energy Orb: throw, physics, surface reactions | ✅¹ | FPS Explorer Classic |
| Grapple: attach, release, momentum swing, anchor decals | ✅¹ | FPS Explorer Classic |
| Scanner / Holo-Flashlight, sonar pulse, light toggle | ✅¹ | FPS Explorer Classic |
| Crystal Builder: grow crystals, shatter / physics debris | ✅¹ | FPS Explorer Classic |
| Visor modes + bio-sonar pulse + enemy / atmosphere effects | ✅¹ | FPS Explorer Classic |
| Portal Gun — Dimension Hop (random / chosen world) | ✅¹ | FPS Explorer Classic |
| Portal Gun — Planet Clash Shot (portal biome onto Planet Eden) | ✅¹ | FPS Explorer Classic |
| Portal Gun — Portal × Portal Clash (sphere / fusion / glitch-split styles) | ✅¹ | FPS Explorer Classic |
| Portal Gun — Twin Spatial A↔B: LMB / RMB, live peek-through, momentum, orb teleport | ✅¹ | FPS Explorer Classic |
| Portal Gun — Reality Anomaly (zero-G, slow-mo, hyper, scale, reality glitch) | ✅¹ | FPS Explorer Classic |
| Portal Gun — Citadel Cluster 4× multiverse fan | ✅¹ | FPS Explorer Classic |
| Rust/WASM micro-voxel engine (`rust-wasm-worker` Web Worker) | ✅¹ | FPS Explorer Classic · telemetry reports `voxel.backend = rust-wasm-worker`, `wasmReady` |
| Voxel Modes: Crater / Carve · Build / Sculpt · Sand & Fluids · 3D-CA & Markov · Shatter Voxelizer · .VOX Blueprint Stamp | ✅¹ | FPS Explorer Classic (hold `V` radial) |
| 14 PBR/Hydra voxel materials, brush sizes, hollow craters | ✅¹ | FPS Explorer Classic |
| Voxel undo/redo, clear, 5 quick-save slots, snapshots | ✅¹ | FPS Explorer Classic |
| Built-in 8 .VOX architectural stamps + custom .VOX / .GLB export | ✅¹ | FPS Explorer Classic |
| Game HUD: compass, biome, altitude, target scanner, FPS telemetry | ✅¹ | FPS Explorer Classic |
| Tab/Esc pause & travel menu: 6 biomes, time of day, 477 portals, VR diagnostics, quick settings | ✅¹ | FPS Explorer Classic |
| Dynamic biomes, weather, day/night, tribes, flora/fauna, ecologies | ✅¹ | FPS Explorer Classic |
| 477 original portal worlds with seamless walk-through gates | ✅¹ | FPS Explorer Classic · Portals Classic · original-world button |
| Escape from the Planet Eden surface into orbit | ✅¹ | FPS Explorer Classic |
| Native WebXR VR / Quest 3 90Hz path, mixed-reality passthrough, controller portal/voxel tools, comfort options | ✅¹ 🔌 | FPS Explorer Classic · Full Studio (headset required for hardware verification) |

### VJ Rig (v6.3) — `VJ Rig` tab + Full Studio

| Legacy feature / function | Status | Where |
| --- | --- | --- |
| Dual shader decks A/B + live crossfader | ✅¹ | VJ Rig |
| 8 momentary performance FX pads: strobe, glitch, flare, kaleido, freeze and more | ✅¹ | VJ Rig |
| Web MIDI learn (`midi.*`) + MIDI controllers | ✅¹ 🔌 | VJ Rig (MIDI hardware not attached) |
| Microphone / MP3/WAV audio input and kick detection | ✅¹ 🔌 | VJ Rig (device / file input user-supplied) |
| 4 / 8 / 16-bar auto-pilot scene & camera director | ✅¹ | VJ Rig |
| Live Hydra shader re-patching with audio FFT / kick reactivity | ✅¹ | VJ Rig |
| WebM capture / performance controls | ✅¹ 🔌 | VJ Rig (browser recording support) |

### Cinema 3D (v6.3) — `Cinema 3D` tab + Full Studio

| Legacy feature / function | Status | Where |
| --- | --- | --- |
| Planetary rings, solar eclipses and orbital flyovers | ✅¹ | Cinema 3D |
| Real-time volcanic eruptions / planetary effects | ✅¹ | Cinema 3D |
| Live Picture-in-Picture and split-screen multi-cam director | ✅¹ | Cinema 3D |
| Biome landmarks and dynamic time-of-day lighting | ✅¹ | Cinema 3D |
| `planet()` + `cam2()` routing into Hydra shader chains | ✅¹ | Cinema 3D / Live Studio |

### Planet Synth (v6.3) — `Planet Synth Classic` tab + Full Studio

| Legacy feature / function | Status | Where |
| --- | --- | --- |
| 6-layer modular synthesizer | ✅¹ | Planet Synth Classic |
| 16-step sequencer and XY Morph Pad | ✅¹ | Planet Synth Classic |
| Breakcore slicer, oscilloscope and 12 playable pads | ✅¹ | Planet Synth Classic |
| Real-time biome harmony sync + Web MIDI keyboard | ✅¹ 🔌 | Planet Synth Classic (MIDI keyboard optional) |
| Panic reset + 8 full-state snapshots | ✅¹ | Planet Synth Classic |

### Live Studio (v6.3) — `Live Studio` tab + Full Studio

| Legacy feature / function | Status | Where |
| --- | --- | --- |
| Hydra JS live-coding editor with instant block evaluation | ✅¹ | Live Studio |
| Custom GLSL fragment compiler routed to Hydra `s3` / `glsl()` | ✅¹ | Live Studio → GLSL (s3) tab |
| 8 bar-quantized quick-recall code slots | ✅¹ | Live Studio |
| Searchable Hydra DSL reference + telemetry drawer | ✅¹ | Live Studio |
| Shareable URL patch + JSON export / import | ✅¹ | Live Studio |
| Full Studio all-in-one mode: every module mounted together, live worlds blend (`planet().blend(portals())`), MIDI, recording, mode switching, command palette, settings tabs | ✅¹ | Full Studio tab |

### AI Portals (v6.3) — `Portals Classic` tab + Full Studio + per-world Atlas button

| Legacy feature / function | Status | Where |
| --- | --- | --- |
| All 477 original Three.js r170 handcrafted portal worlds | ✅¹ | Portals Classic (original runtime: `loadedWorlds: 477`) |
| 21 curated journeys | ✅¹ | Portals Classic |
| 6 Masterpiece Voxel Worlds + voxel-capable destination worlds | ✅¹ | Portals Classic |
| Gallery search, categories, world cards and thumbnails | ✅¹ | v7 Portal Atlas + Portals Classic |
| Seamless FPS Walk ↔ 6DoF Free-Fly, Grapple, Visor, Portal Gun, Voxel Multi-Tool | ✅¹ | Portals Classic / FPS Explorer Classic |
| Native Meta Quest 3 VR + mixed-reality passthrough | ✅¹ 🔌 | Portals Classic / Full Studio |
| Live `portals()` feed into Hydra and two-way bridge to Planet Eden | ✅¹ | Full Studio |
| Original-level exploration via the new WebGPU Portal Atlas | ✅ | Portal Atlas → detail → **Play original v6.3 world** |

### New in v7 (the native WebGPU layer around the parity runtime)

| Native v7 capability | Status |
| --- | --- |
| Three.js r187 + WebGPU-first renderer with TSL node materials, realtime bloom, shadows and WebGL 2 fallback (`?webgl=1`) | ✅ |
| Procedural FPS Explorer on Planet Eden with sculpted vista, live terrain/water/veins, crystals, motes and a shader gate | ✅ |
| 477-seed procedural Portal Atlas: search/filter, detail previews, instant warp into a WebGPU interpretation, or open the original authored world | ✅ |
| Visual Lab: six TSL presets, sliders, pointer steering, audio reactivity, PNG capture | ✅ |
| Planet Synth (new generative Web Audio engine): 3 patches, 4 modes, oscilloscope, pulsing orb | ✅ |
| Cinema Orbit: four-shot auto director with letterbox and "take control" hand-off | ✅ |
| Responsive launcher, quality cycling, smoothed FPS meter, pointer-lock with drag-look fallback | ✅ |
| Full Studio compatibility runtime shell: seven legacy module tabs, new-tab escape hatch, home return, render-loop pause while legacy owns the GPU | ✅ |

## Test trail

- `npm run typecheck` and `npm run build` pass; the production root is served at `http://127.0.0.1:4173/`.
- Home → `.card-classic` → Full Studio boots the embedded runtime; iframe document title / menu / canvas / editor text confirm all **7 tabs** load distinct original module UIs.
- `#classic-home` returns to the WebGPU home and resumes rendering (100 fps chip).
- Portal Atlas → Aurora Fjord → **Play original v6.3 world** starts `legacy/portals/embed.html` for `aurora-fjord`; telemetry reports 397k triangles, the rust-wasm-worker voxel backend and the original renderer. Closing returns to the Atlas with the detail modal intact.
- The original v6.3 files are unchanged from commit `d9e670e` (Git blob hashes compared). The Game Design Studio blueprint was exported via its **Blueprint → Copy Markdown** action to `docs/GDD-v7-legacy-parity.md`.
- Hardware-dependent paths (MIDI controllers, microphone/audio files, VR/AR headsets, mobile VR) remain available through the original runtime but were not hardware-tested in this environment.
