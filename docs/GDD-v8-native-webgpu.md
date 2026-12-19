# EDEN // HYDRA — v8 Native WebGPU Rebuild — The game design blueprint

_Working draft · 2026-12-19_

## The promise

An explorer-performer enters one native WebGPU universe where every EDEN // HYDRA v6.3 power — exploration, creation, performance, live coding, 477 portals and VR — has been rebuilt and improved in Three.js r187 + TSL, with no legacy runtime behind it.

## Concept snapshot

| | |
|---|---|
| **Genre** | Procedural living-world sandbox · creative performance suite |
| **Platform** | Web first: desktop browsers with WebGPU and WebGL 2 fallback; native WebXR VR + AR |
| **Audience** | EDEN // HYDRA players, VJs, live coders, world builders and VR explorers |
| **Player fantasy** | To be a techno-mage inside a living planet: walk it, reshape it, perform with it and carry its worlds into VR without losing a single legacy power. |
| **Hook** | Every v6.3 module returns as a native WebGPU mode on one shared planet, synth and pipeline: 8-slot exosuit, voxel tools, VJ decks, Cinema 3D, live TSL coding, 477 native worlds and WebXR — nothing embedded, nothing left as a link. |
| **Scope guardrails** | No iframe, no legacy runtime, no fallback WebGL app: every legacy capability must be newly implemented in src/ with Three.js r187 + WebGPU/TSL (or native Web Audio / WebXR). Rewrite first, then improve controls, feedback and sharing. Keep the legacy folder untouched only as a reference and comparison baseline. |

## Design pillars

1. **Native-first, no shortcuts** — When a legacy capability could be embedded or linked, rebuild it in the v7 Three.js r187 + WebGPU/TSL codebase instead; nothing ships as an iframe, fallback runtime or dead link.
2. **One WebGPU stage** — When tools compete for pipeline control, route every camera, effect, synth and portal through one shared WebGPU stage and state so switching never reloads another engine.
3. **Rebuild, then improve** — When reproducing a v6.3 feature, match its core behaviour first and then add native v7 gains: clearer HUD, undo, shareable state, better defaults and faster feedback.

## Core loop

1. **Choose a world: walk Planet Eden, enter a procedural Atlas seed, or open any of the original 477 handcrafted portal scenes.** → The chosen world loads live in one unified EDEN shell.
2. **Use the rebuilt native eight-tool exosuit — hands, orb, grapple, scanner, crystal, visor, sixth-mode portal gun and WebGPU voxel tool — directly inside that world.** → The world answers: portals open, voxels change, music and light respond.
3. **Keep the same WebGPU stage live while switching into native VJ Rig, Cinema 3D, modular Planet Synth, Live WebGPU Studio, Full Studio and VR.** → One creative loop closes; performance state and scenes flow between modes and into VR.

## Systems and mechanics

- **8-Slot Exosuit Loadout** — One native first-person controller owns all eight tools: Hands, Energy Orb, Grapple, Scanner, Crystal, Visor, Portal Gun and Voxel Multi-Tool, all rebuilt as Three.js r187 + TSL systems in the same WebGPU frame.
- **Six-Mode Portal Gun** — Every mode is native: Dimension Hop, Planet Clash, Portal×Portal Clash, Twin A↔B, Reality Anomaly and Citadel Cluster use raycasting, twin cameras and WebGPU portal shaders — no legacy engine.
- **Native WebGPU Voxel Multi-Tool** — An in-engine GPU voxel grid with build/remove, material palette, brush sizes, undo/redo, snapshots and .VOX/.GLB export, rendered with TSL instancing instead of the old Rust-WASM runtime.
- **WebGPU VJ Rig** — Two native TSL decks A/B feed a crossfader, eight FX pads, MIDI learn, microphone / audio-file beat analysis and auto-pilot — all inside the v7 WebGPU pipeline.
- **Cinema 3D Director** — Native orbital flyovers, planetary rings, eclipse, eruption FX and PiP multi-cam rendered by the same WebGPU planet.
- **Native Modular Planet Synth** — Six native Web Audio layers, a 16-step sequencer, XY morph pad, breakcore slicer, oscilloscope, 12 pads and eight snapshots drive the WebGPU planet in real time.
- **Live WebGPU Code Studio** — A native editor compiles TSL/JS expressions live into the active WebGPU pipeline, with presets, code slots, reference and shareable patches.
- **Native 477-World Gallery + Full Studio** — All 477 worlds are remade as native Three.js r187 WebGPU scenes generated from the v7 world DSL, with Atlas search, details, portal travel and a unified Full Studio command palette.
- **Native WebXR VR + AR** — WebXR 6DoF runs directly in the v7 WebGPURenderer on Quest 3 and desktop headsets, with comfort options, controller actions and passthrough AR.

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

- **Riskiest assumption:** We believe players will find every legacy capability rebuilt as a native Three.js r187 WebGPU/TSL feature in v8 — no iframe or old runtime — and that the rebuilt tools feel at least as capable as v6.3.
- **Hypothesis:** If each legacy module is reimplemented natively around the shared WebGPU stage and demonstrates measurable improvements (clearer controls, undo, faster feedback), then 5 of 5 testers will complete the explorer, voxel, VJ, synth, cinema, live-code, portal-gallery and VR workflows without opening legacy/.
- **Evidence rule:** We will change our mind if any tester is sent to legacy/, finds a dead control, or cannot complete a native legacy workflow; that feature fails parity and must be rebuilt or redesigned before release.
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

Pending from playtest. Watch whether the unified WebGPU stage improves the creative flow across Explorer → Voxel → VJ → Synth compared with v6.3.

**Decisions**

Tear down the v7 compatibility iframe. Rebuild all nine feature areas natively in src/ and route every module through one shared WebGPU pipeline.

## Next moves

- [ ] Book five playtests and protect the riskiest assumption.
- [ ] Cut one feature that does not serve a pillar or the core loop.
- [ ] Ask DSH to attack the weakest link in this brief.

---

_Generated in Game Design Studio. Stored locally in this browser — export to keep a portable copy._
