# EDEN // HYDRA — v7 Legacy Parity — The game design blueprint

_Working draft · 2026-12-19_

## The promise

An explorer-performer crosses one living EDEN universe, wielding every legacy power — from Portal Guns and Voxel sculpting to VJ performance, synths, live coding and VR — while a WebGPU engine keeps every mode one gesture away.

## Concept snapshot

| | |
|---|---|
| **Genre** | Procedural living-world sandbox · creative performance suite |
| **Platform** | Web first: desktop browsers with WebGPU and WebGL 2 fallback; native WebXR VR + AR |
| **Audience** | EDEN // HYDRA players, VJs, live coders, world builders and VR explorers |
| **Player fantasy** | To be a techno-mage inside a living planet: walk it, reshape it, perform with it and carry its worlds into VR without losing a single legacy power. |
| **Hook** | Every v6.3 mode is a first-class citizen of one WebGPU shell: v7 procedural worlds and the original 477 handcrafted portal scenes share the same 8-slot FPS loadout, VJ Rig, Cinema 3D, Planet Synth, Live Studio and Full Studio. |
| **Scope guardrails** | No legacy capability stays behind as a dead link or stub: every mode needs a working entry point and its core controls. Reuse original v6.3 sources and assets where a port is wasteful; never break the untouched legacy fallback. Target 60 fps class on the AMD RDNA 4 reference GPU for v7-native modes. |

## Design pillars

1. **Parity without compromise** — A legacy capability never becomes a dead link: if it existed in v6.3, it gets a working entry point and equivalent behaviour in v7.
2. **One living engine** — When explore, sculpt, perform and compose compete for attention, keep one shared stage and state so switching tools never feels like switching products.
3. **WebGPU where it wins, legacy truth where it works** — When a rewrite would only reproduce solved behaviour, embed the proven v6.3 engine or authored world losslessly; spend native Three.js r187 + TSL effort on the new core and where WebGPU gives a real leap.

## Core loop

1. **Choose a world: walk Planet Eden, enter a procedural Atlas seed, or open any of the original 477 handcrafted portal scenes.** → The chosen world loads live in one unified EDEN shell.
2. **Use the full explorer kit — 8-slot loadout, Portal Gun, Voxel Multi-Tool, scanner, audio and VR — inside that world.** → The world answers: portals open, voxels change, music and light respond.
3. **When the idea strikes, keep the same living material and flow into VJ Rig, Cinema 3D, Planet Synth, Live Studio and Full Studio to perform or broadcast it.** → One creative loop closes; performance state and scenes flow between modes and into VR.

## Systems and mechanics

- **8-Slot Exosuit Loadout** — The FPS adapter exposes every v6.3 hand and tool slot — Hands, Energy Orb, Grapple, Scanner, Crystal, Visor, Portal Gun and Voxel Multi-Tool — cycled with 1–8 or the wheel.
- **Six-Mode Portal Gun** — Dimension Hop, Planet Clash, Portal × Portal Clash, Twin A↔B, Reality Anomaly and Citadel Cluster burst stay usable from the WebGPU shell, including twin-peek teleports and physical portal bullets.
- **Rust-WASM Voxel Multi-Tool** — Carve, sculpt, pour sand and CA, shatter voxelizers and stamp .VOX blueprints with 14 materials, undo/redo, five save slots, snapshots and .VOX/.GLB export.
- **Complete VJ Rig** — Dual shader decks A/B with crossfade, eight momentary FX pads, MIDI learn, mic or MP3/WAV kick detection and 4/8/16-bar auto-pilot scene direction.
- **Cinema 3D Director** — Planetary rings, eclipses, eruptions and orbital flyovers play through a live multi-cam director with PiP/split-screen and direct feeds into the visual pipeline.
- **Modular Planet Synth** — Six-layer synth, 16-step sequencer, XY morph pad, breakcore slicer, oscilloscope, 12 playable pads, biome harmony and eight full-state snapshots sit beside the generative v7 score.
- **Live Hydra + GLSL Studio** — A live-coding IDE with instant block evaluation, custom GLSL to Hydra s3/glsl(), eight quantized code slots, searchable DSL reference, and URL/JSON sharing.
- **All 477 Authored Worlds + Full Studio** — Every original Three.js portal world loads inside the v7 Atlas runtime alongside Planet Eden; Full Studio unlocks every module and the unified command palette at once.
- **WebXR VR + Quest 3** — Native WebXR 6DoF in FPS Explorer and Portal worlds, a 90Hz Quest 3 path, color passthrough AR, comfort settings, Twin portals and Portal Gun / Voxel tools in VR.

### Experience targets

- Challenge: 62 / 100
- Depth: 82 / 100
- Pace: 68 / 100
- Narrative: 58 / 100
- Accessibility: 78 / 100

## Engine decision

Not written yet.

_Engine evidence from bestofgithub.dev/topic/game-engine · snapshot 2026-12-19 · 44 projects_

Source: [bestofgithub.dev/topic/game-engine](https://bestofgithub.dev/topic/game-engine)

## Playtest plan

- **Riskiest assumption:** We believe players will find and complete every legacy v6.3 capability inside the v7 shell without returning to the old bundle, because each capability is a labelled entry point with equivalent controls and state flows into the same living stage.
- **Hypothesis:** If every legacy module has a visible entry point in the v7 launcher and the proven v6.3 engines run losslessly inside it where a WebGPU rewrite would be wasteful, then 5 of 5 testers will reach and use all nine parity areas in one session.
- **Evidence rule:** We will change our mind if 2 of 5 testers cannot find or finish a legacy capability from the v7 launcher; that entry point fails parity and must be redesigned before release.
- **Method:** Moderated playtest · 5 players · 20 min

### Test checklist

- [x] Player can explain the goal within two minutes
- [x] Player completes the core loop without help
- [x] Player understands the first meaningful choice
- [x] Failure is legible and recovery feels fair
- [x] Controls become intuitive without reminders
- [x] Session ends at a natural stopping point
- [x] Player can name one memorable moment
- [x] The riskiest assumption is actually exercised

### Playtest notes

**Observations**

Pending: moderated walkthrough with 5 testers. Success signal: each tester reaches 8-Slot Loadout, Portal Gun, Voxel Tool, original 477 worlds, VR, VJ Rig, Cinema 3D, Planet Synth, Live Studio and Full Studio from the new shell.

**Surprises**

Pending from the first playtest. Watch whether users prefer the native WebGPU editions or the lossless classic runtimes for creative tools.

**Decisions**

Keep every legacy mode one click away; embed original modules where the behaviour is proven; spend WebGPU work on the shared shell, native explorer and new-world rendering.

## Next moves

- [ ] Book five playtests and protect the riskiest assumption.
- [ ] Cut one feature that does not serve a pillar or the core loop.
- [ ] Ask DSH to attack the weakest link in this brief.

---

_Generated in Game Design Studio. Stored locally in this browser — export to keep a portable copy._
