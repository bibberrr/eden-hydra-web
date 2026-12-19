# EDEN // HYDRA — WebGPU rebuild (v7.0)

A ground-up **Three.js r187 + WebGPU** rebuild of the EDEN // HYDRA web experience. Instead of a single minified WebGL bundle, this is a small typed source project built around three ideas:

1. **WebGPU-first rendering** with three's `WebGPURenderer`, TSL node materials and an automatic WebGL 2 fallback.
2. **Living procedural worlds** — Planet Eden and 477 Atlas seeds, each with its own terrain, palette, sky, crystal grove and shader gate.
3. **A clean, responsive product shell** for exploring, listening and shaping the engine.

The original v6.3.0 WebGL app — including its 477 handcrafted portal worlds, Voxel Multi-Tool, Exosuit, VR and Live Studio — is preserved untouched at [`legacy/index.html`](legacy/index.html).

![EDEN // HYDRA v7 launcher](docs/screenshots/home.webp)

## Modes

| Mode | What it does |
| --- | --- |
| **FPS Explorer** | First-person walk over a live procedural Planet Eden. Pointer-lock mouse look (with a hold-and-drag fallback when pointer lock is blocked), WASD/arrows, Shift sprint, Space jump, E gate travel, T Atlas, R return to Eden. |
| **Portal Atlas** | Search, filter and browse all **477** worlds from the original catalogue with the original thumbnails. Any portal can be entered; its seed generates a new WebGPU interpretation of that world. |
| **Visual Lab** | A fullscreen TSL node instrument with six live presets — Aurora Drift, Ion Storm, Neon Tunnel, Liquid Mirror, Event Horizon and Kaleido Bloom — plus energy, speed, hue, pointer steering, audio reactivity and PNG capture. |
| **Planet Synth** | A browser-only generative ambient score: poly-pad, plucked arpeggio, sub bass and airy noise. Three patches, four musical modes, tempo/volume controls and a live oscilloscope; its signal also pulses the WebGPU planet and the Visual Lab. |
| **Cinema Orbit** | A four-shot automatic director (Orbit, Dolly, Ridge, Dawn) with letterbox framing, pause and “take control” hand-off into FPS Explorer. |

### FPS Explorer

![FPS Explorer](docs/screenshots/explorer.webp)

### Portal Atlas + generated portal world

![Portal Atlas](docs/screenshots/atlas.webp)

![Aurora Fjord portal world](docs/screenshots/portal-aurora-fjord.webp)

### Visual Lab, Planet Synth, Cinema Orbit

![Visual Lab](docs/screenshots/visual-lab.webp)

![Planet Synth](docs/screenshots/planet-synth.webp)

![Cinema Orbit](docs/screenshots/cinema-orbit.webp)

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

## Technical overview

```text
src/
├── main.ts                 app state, mode switching, UI glue, render loop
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
```

**Rendering pipeline** — every scene is rendered by one `WebGPURenderer` created from `three/webgpu`. Each mode has a `RenderPipeline` (`pass()` → colour texture → `bloom()` → output). All materials on the fresh build are node materials or TSL graphs; no external textures are required for the 3D visuals.

**Terrain** — a seeded CPU heightfield (domain-warped fBm + ridged multifractal) drives a 241 × 241 vertex mesh and the walk collision. A sculpted central valley gives every seed a clear landing view of its gate. A TSL terrain material paints height zones, slope rock, dry patches and slowly pulsing bioluminescent cracks. The water plane is a second node material with animated noise, fresnel and glints.

**Portals** — the Atlas uses the original manifest and thumbnails as seeds. Entering a portal regenerates terrain geometry, palette uniforms, sky, lighting, bloom, crystals, motes and the gate vortex in place. The v7 worlds are procedural reinterpretations, not ports of the 477 original handcrafted Three.js scenes — those remain in `legacy/portals/src`.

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

- v7 rebuilds the **core engine and experience** (life-world rendering, atlas, visual synth, generative audio, cinematic camera). The original v6.3 toys that are not yet reimplemented in WebGPU — 8-slot FPS loadout, exosuit rig, voxel multi-tool, WebXR VR, hand-authored 477 portal scenes and the CodeMirror-based Live Studio — remain playable through the **Open v6.3 WebGL legacy** link in the footer.
- The 477 new portal worlds use deterministic procedural seeds (hue, terrain amplitudes, crystal density, palette, sky, gate) rather than reproducing the original meshes and shader chains. Hand-tuned hue/biome overrides exist for headline portals such as Aurora Fjord, Neon Monsoon, Amber Reticulum and Airbrushed Black Hole.
- Audio is entirely generated in the browser through the Web Audio API; the synth starts only after a click (browser autoplay policy). No project data leaves the page.
