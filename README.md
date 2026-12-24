# EDEN // HYDRA — Three.js r187 WebGPU Rebuild

The complete **EDEN // HYDRA v6.3.0** experience faithfully rebuilt on **Three.js r187 (`WebGPURenderer` + TSL)** with zero content removed: all 7 workspace modes, the Zig/WASM living biosphere, Rust/WASM voxel engine, 8-slot Mk-IV Exosuit, Portal Gun, Dimension Clash, WebXR, Hydra/GLSL live-coding, Modular Synth, and all **477 handcrafted AI Portals**.

## Architecture

- **Flagship Planet Eden (`#planet-canvas`)**: Rebuilt natively on **Three.js r187 `WebGPURenderer` + TSL** (`three/webgpu` + `three/tsl`).
  - All 14 planetary shaders ([`src/shaders/planet-shaders.js`](src/shaders/planet-shaders.js)), all 11 world/ecosystem/voxel/portal shaders ([`src/shaders/world-shaders.js`](src/shaders/world-shaders.js)), and the full `VisualEffects` `RenderPipeline` post-processing graph ([`src/shaders/post-pipeline.js`](src/shaders/post-pipeline.js)) are native TSL node graphs validated against Chrome Dawn/Tint WGSL (54/54 vertex + fragment modules, 0 errors).
  - Particle materials (`localAtmoFx`, `fireflies`) use WebGPU-safe `SpriteNodeMaterial` + `instancedBufferAttribute`.
  - Automatic fallback to Three.js r187's **WebGL 2 backend** when `?webgl=1` is passed, WebGPU is unavailable, initialization fails, or `device.lost` fires unexpectedly at runtime ([`src/three-webgpu.js`](src/three-webgpu.js)).
- **477 AI Portals (`portals/`)**: Upgraded from Three.js r170 to **Three.js r187 `WebGLRenderer`** (`three.module.js` + `three.core.js` + 14 addons) so every handcrafted world renders faithfully with its original GLSL `ShaderMaterial` / `onBeforeCompile` shaders intact.
- **Simulation & Audio**:
  - `public/wasm/planet-eden.wasm` (Zig/WASM biosphere & civilization simulation)
  - `public/wasm/voxel-core.wasm` (Rust/WASM voxel engine)
  - `src/vendor/hydra-audio-core.js` (Hydra synth, GLSL live shader compiler, audio FFT, Web MIDI, pads, snapshot storage)

## Workspace Modes

| Mode | Description |
| --- | --- |
| **FPS Explorer** | First-person exploration on living Planet Eden with the 8-slot Exosuit (`Hands`, `Orb`, `Grapple`, `Scanner`, `Crystal`, `Visor`, `Portal Gun`, `Voxel Tool`), spherical gravity, and seamless Walk ↔ Fly. |
| **VJ Rig** | Dual-deck audio-reactive visuals, A/B crossfader, FX pads, auto-pilot, Web MIDI learn, mic/tab audio input. |
| **Cinema 3D** | Orbit, Free-Fly, Horizon, Tribe, Flyover, Ring Eclipse, and secondary PiP camera feeds. |
| **Planet Synth** | Live Zig/WASM planet coupled to the generative Web Audio / Modular Synth engine. |
| **Live Studio** | CodeMirror 6 live-coding editor for Hydra + custom GLSL (`s3`), preset bank, JSON/URL hash sharing. |
| **AI Portals** | All 477 handcrafted 3D worlds with curated journeys, custom playlists, favorites, and Eden return portal. |
| **Full Studio** | Complete integrated cockpit combining Planet Eden, Hydra compositing, AI Portals, Modular Synth, and Tracy Profiler (`F3`). |

## Key Controls

- `1`–`8`: Exosuit hotbar slots
- `Q` / `V`: Portal Gun / Voxel Tool radial dials
- `X`: Cycle tactical visor (`Off` / `NVG` / `Thermal FLIR` / `3D Bio-Sonar`)
- `F3` / `Shift+F3`: Tracy live frame profiler (shows active `WEBGPU` / `WEBGL2` backend) / BVH wireframe debug
- `H` / `Ctrl+Shift+H`: Zen clean stage toggle
- `Ctrl+K`: Command Palette
- `~`: Runtime Dev Console
- `Tab`: Mode menu / pause
- `?webgl=1`: Force Three.js r187 WebGL 2 backend on Planet Eden

## Development & Build

Requires Node.js 22+.

```bash
npm install
npm run dev      # Vite dev server (http://127.0.0.1:5173)
npm run build    # Vite build + publish root output for GitHub Pages
npm run preview  # Preview dist/ locally
```

The Vite source root is `src/`. `npm run build` outputs to `dist/` and runs `scripts/publish-dist.mjs` to publish `index.html`, `assets/`, `wasm/`, manifests, licenses, and `.nojekyll` to the repository root for GitHub Pages (`main` `/`).

## Deployment

Live on GitHub Pages: https://bibberrr.github.io/eden-hydra-web/
