# EDEN // HYDRA — WebGPU rebuild (v7.0 · Legacy Parity)

A ground-up **Three.js r187 + WebGPU** rebuild of the EDEN // HYDRA web experience. Instead of a single minified WebGL bundle, this is a small typed source project built around three ideas:

1. **WebGPU-first rendering** with three's `WebGPURenderer`, TSL node materials and an automatic WebGL 2 fallback.
2. **Living procedural worlds** — Planet Eden and 477 Atlas seeds, each with its own terrain, palette, sky, crystal grove and shader gate.
3. **A clean, responsive product shell** for exploring, listening and shaping the engine.

The original v6.3.0 WebGL app — including its 477 handcrafted portal worlds, Voxel Multi-Tool, Exosuit, VR and Live Studio — is preserved untouched at [`legacy/index.html`](legacy/index.html). It is now also **embedded as a first-class compatibility runtime**: v7 exposes every legacy feature through **Full Studio** and an **original world** button in the Portal Atlas. See [`docs/PARITY.md`](docs/PARITY.md) for the full feature matrix and [`docs/GDD-v7-legacy-parity.md`](docs/GDD-v7-legacy-parity.md) for the Game Design Studio blueprint that drove the work.

![EDEN // HYDRA v7 launcher](docs/screenshots/home.webp)

## Modes

| Mode | What it does |
| --- | --- |
| **FPS Explorer** | First-person walk over a live procedural Planet Eden. Pointer-lock mouse look (with a hold-and-drag fallback when pointer lock is blocked), WASD/arrows, Shift sprint, Space jump, E gate travel, T Atlas, R return to Eden. |
| **Portal Atlas** | Search, filter and browse all **477** worlds from the original catalogue with the original thumbnails. Any portal can be entered; its seed generates a new WebGPU interpretation of that world. |
| **Visual Lab** | A fullscreen TSL node instrument with six live presets — Aurora Drift, Ion Storm, Neon Tunnel, Liquid Mirror, Event Horizon and Kaleido Bloom — plus energy, speed, hue, pointer steering, audio reactivity and PNG capture. |
| **Planet Synth** | A browser-only generative ambient score: poly-pad, plucked arpeggio, sub bass and airy noise. Three patches, four musical modes, tempo/volume controls and a live oscilloscope; its signal also pulses the WebGPU planet and the Visual Lab. |
| **Cinema Orbit** | A four-shot automatic director (Orbit, Dolly, Ridge, Dawn) with letterbox framing, pause and “take control” hand-off into FPS Explorer. |
| **Full Studio — complete legacy suite** | The lossless v6.3 compatibility runtime in one command deck. Seven tabs launch **Full Studio, FPS Explorer Classic, VJ Rig, Cinema 3D, Planet Synth Classic, Live Studio and Portals Classic** — every legacy tool is live, with the persistent v7 header to return home. |

### FPS Explorer

![FPS Explorer](docs/screenshots/explorer.webp)

### Portal Atlas + generated portal world

![Portal Atlas](docs/screenshots/atlas.webp)

![Aurora Fjord portal world](docs/screenshots/portal-aurora-fjord.webp)

### Visual Lab, Planet Synth, Cinema Orbit

![Visual Lab](docs/screenshots/visual-lab.webp)

![Planet Synth](docs/screenshots/planet-synth.webp)

![Cinema Orbit](docs/screenshots/cinema-orbit.webp)

### Full Studio — complete legacy parity

![Full Studio running the complete v6.3 toolkit inside v7](docs/screenshots/full-studio.webp)

The Full Studio deck embeds the original v6.3 runtime below the v7 header. Each tab boots the chosen original module. The v7 render loop pauses while a legacy module owns the GPU, and returns to WebGPU when you go Home. From the Portal Atlas, any world's detail modal also has **Play original v6.3 world**, which loads that exact handcrafted scene in the original portal runtime.

![Aurora Fjord original v6.3 world inside v7](docs/screenshots/original-world-aurora.webp)

## Controls

| Context | Input | Action |
| --- | --- | --- |
| Global | `Esc` | Close detail modal / back to launcher |
| Launcher | Mouse / click | Move pointer for subtle planet parallax; click a card to enter |
| Explorer | Click stage | Capture mouse (falls back to hold-and-drag looking if unavailable) |
| Explorer | `W A S D` / arrows | Walk / strafe |
| Explorer | Mouse | Look around (pointer lock or drag fallback) |
| Explorer | `Shift` | Sprint |
| Explorer | `Space` | Jump |
| Explorer | `E` near the shader gate | Step through to a random Atlas world |
| Explorer | `T` | Open Portal Atlas |
| Explorer | `R` | Return to Planet Eden |
| Visual Lab | `1`–`6` | Switch TSL preset |
| Visual Lab | Move pointer | Steer the composition |
| Cinema Orbit | Click shot chips / `Space` | Change shot / pause-resume |
| Top bar | Quality | Cycle **Balanced → Ultra → Performance**; remembered locally |
| Top bar / Launcher | **Full Studio v6.3** / card 06 | Open the complete legacy toolkit inside v7 |
| Full Studio | Classic module tabs | Boot Full Studio, FPS Explorer Classic, VJ Rig, Cinema 3D, Planet Synth Classic, Live Studio or Portals Classic |
| Full Studio | Home wordmark | Stop the embedded runtime and return to the WebGPU launcher |
| Portal Atlas detail | **Play original v6.3 world** | Play that exact original v6.3 world; Esc releases mouse-look, then **Back to v7 Atlas** returns |

## Technical overview

```text
src/
├── main.ts                 app state, mode switching, Full Studio/original-world embed glue, render loop
├── style.css               design system + responsive layouts
├── index.html              Vite HTML entry
├── core/
│   ├── gpu.ts              WebGPURenderer boot, backend detection, adapter label
│   ├── OrbitalScene.ts     procedural TSL planet + atmosphere + rings (home / Atlas / Synth backdrop)
│   ├── PlanetScene.ts      explorer terrain, water, crystals, motes, gate, FP controller, cinema camera
│   ├── VisualLab.ts        six fullscreen TSL fragment graphs
│   ├── sky.ts              TSL sky dome (gradient, horizon glow, sun disc, stars)
│   ├── themes.ts           deterministic palette + terrain parameters from an Atlas seed
│   └── noise.ts            seeded Perlin / fBm / ridged noise
├── audio/
│   └── SynthEngine.ts      Web Audio scheduler, synth voices, delay bus, analyser
└── data/
    └── atlas.ts            manifest types, loader, search index, thumbnail URLs
public/
├── atlas/                  copied manifest.json + 477 original thumbnails
└── favicon.svg, manifest.webmanifest
scripts/
└── publish-dist.mjs        publishes dist/ to repo root for GitHub Pages
legacy/                     untouched v6.3.0 WebGL build + full original portal sources
docs/
├── PARITY.md               complete legacy feature matrix and entry points
└── GDD-v7-legacy-parity.md blueprint exported from Game Design Studio
```

**Rendering pipeline** — every scene is rendered by one `WebGPURenderer` created from `three/webgpu`. Each mode has a `RenderPipeline` (`pass()` → colour texture → `bloom()` → output). All materials on the fresh build are node materials or TSL graphs; no external textures are required for the 3D visuals.

**Terrain** — a seeded CPU heightfield (domain-warped fBm + ridged multifractal) drives a 241 × 241 vertex mesh and the walk collision. A sculpted central valley gives every seed a clear landing view of its gate. A TSL terrain material paints height zones, slope rock, dry patches and slowly pulsing bioluminescent cracks. The water plane is a second node material with animated noise, fresnel and glints.

**Portals** — the Atlas uses the original manifest and thumbnails as seeds. Entering a portal regenerates terrain geometry, palette uniforms, sky, lighting, bloom, crystals, motes and the gate vortex in place (a new WebGPU interpretation). Each detail modal also offers **Play original v6.3 world**: that loads the exact handcrafted scene for the selected id via the lossless `legacy/portals/embed.html` runtime and its `window.__portalsBridge` API. Original worlds report the Rust-WASM voxel worker and full 8-slot loadout.

**Legacy compatibility runtime** — Full Studio and each classic tab use a same-origin iframe of `legacy/index.html`; a small one-shot click on the original `#launch-mode-<mode>` launcher card boots the requested v6.3 module. The shell keeps a v7 header (Home + module tabs), pauses its own render loop while `overlayRuntime` is active, and sets the iframe to `about:blank` on exit so the old WebGL/audio contexts are released. `vite.config.ts` includes a dev-only `/legacy/*` middleware so the embeds also work under `npm run dev`, though the Vite source root remains `src/`. The untouched v6.3 files still work standalone and as a footer fallback.

**Performance** — antialias on, a single directional shadow map that follows the player, instanced crystal groves, additive point fields and capped pixel ratio. Quality cycles through Balanced / Ultra / Performance pixel-ratio targets (with caps, so 1× / 1.25× / 0.75× on a standard display). Headless Brave on the AMD RDNA 4 test machine measured roughly 65–100 fps at 1600 × 1000 with WebGPU, depending on shader warm-up and mode.

**Fallback & resilience** — if WebGPU is not available, three's `WebGPURenderer` uses WebGL 2 with the same TSL graphs. Add `?webgl=1` to force the WebGL 2 path for testing. If pointer lock is denied, Explorer switches to a hold-and-drag look mode instead of getting stuck.

## Run it

Requires Node.js 22+ (Node 24 tested).

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # type-check, Vite build → dist/, publish to repo root
npm run preview    # serve dist/ (including legacy/) on http://127.0.0.1:4173
npm run typecheck
```

> **Editing note:** the source HTML entry is [`src/index.html`](src/index.html). The root [`index.html`](index.html) and root `assets/` are generated by `npm run build` so GitHub Pages can serve the app directly from the branch root. Edit `src/` then rebuild; do not edit the generated root files by hand.

### Deployment

`npm run build` writes a fresh Vite build into `dist/`, then `scripts/publish-dist.mjs`:

- replaces the generated root `index.html`, `assets/`, `atlas/`, `favicon.svg`, `manifest.webmanifest` and `.nojekyll`;
- leaves `legacy/`, `src/`, `public/` and all tooling untouched;
- copies `legacy/` into `dist/` too, so `npm run preview` is feature-identical to the root deployment.

Commit and push the resulting root files to `main`; GitHub Pages serves the rebuilt site at the existing URL while `/legacy/` keeps serving v6.3.0.

## Known scope

- **Feature parity is delivered through the lossless v6.3 runtime, not by rewriting every legacy system in WebGPU.** v7-native mode cards remain the fresh Three.js r187/TSL implementations (procedural Planet Eden explorer, 477 procedural portal seeds, Visual Lab, new generative synth, Cinema Orbit). The complete original feature inventory — 8-slot loadout, exosuit, Rust-WASM Voxel Multi-Tool, six-mode Portal Gun, VJ Rig, Cinema 3D, modular Planet Synth, Live Studio, all 477 handcrafted portal scenes, Full Studio, VR/AR — is reachable inside the new version via Full Studio and the per-world original button. See [`docs/PARITY.md`](docs/PARITY.md) for every item and its entry point.
- The 477 native v7 portal seeds use deterministic procedural reinterpretations; for the authored scenes, use **Play original v6.3 world** or Portals Classic. Hand-tuned hue/biome overrides exist for headline seeds such as Aurora Fjord, Neon Monsoon, Amber Reticulum and Airbrushed Black Hole.
- Audio is entirely generated in the browser through the Web Audio API; the synth starts only after a click (browser autoplay policy). No project data leaves the page.
- Hardware-dependent original paths (MIDI controllers, microphones/audio files, WebXR headsets) remain present in the embedded v6.3 runtime, but could not be hardware-tested in this environment. Boot tests covered all seven classic tabs and the original-world runtime on `aurora-fjord`.
