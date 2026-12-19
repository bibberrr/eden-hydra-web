import '@fontsource-variable/space-grotesk/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './style.css';

import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { createGpuContext, type GpuContext } from './core/gpu';
import { OrbitalScene } from './core/OrbitalScene';
import { PlanetScene, type CinemaShot, type ExplorerInput } from './core/PlanetScene';
import { VisualLab, VISUAL_PRESETS } from './core/VisualLab';
import { SynthEngine, SYNTH_MODES, SYNTH_PATCHES, type SynthModeId } from './audio/SynthEngine';
import { EDEN_WORLD, makeTheme, type WorldTheme } from './core/themes';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  loadAtlas,
  searchText,
  thumbUrl,
  type AtlasWorld,
  type PortalManifest,
} from './data/atlas';

type Mode = 'boot' | 'home' | 'explorer' | 'atlas' | 'visuals' | 'synth' | 'cinema' | 'classic';
type QualityId = 'balanced' | 'ultra' | 'performance';

interface QualitySetting {
  id: QualityId;
  label: string;
  ratio: (dpr: number) => number;
}

const QUALITIES: QualitySetting[] = [
  { id: 'balanced', label: 'Balanced', ratio: (dpr) => Math.min(1.5, dpr) },
  { id: 'ultra', label: 'Ultra', ratio: (dpr) => Math.min(2, dpr * 1.25) },
  { id: 'performance', label: 'Performance', ratio: (dpr) => Math.max(0.65, dpr * 0.75) },
];

const MODE_LABELS: Record<string, string> = {
  home: 'LAUNCHER',
  explorer: 'FPS EXPLORER',
  atlas: 'PORTAL ATLAS',
  visuals: 'VISUAL LAB',
  synth: 'PLANET SYNTH',
  cinema: 'CINEMA ORBIT',
  classic: 'FULL STUDIO',
};

const CINEMA_CAPTIONS: Record<CinemaShot, string> = {
  orbit: 'SHOT 01 // ORBITAL GATE SWEEP · 35mm',
  dolly: 'SHOT 02 // DOLLY THROUGH THE VEIL · 50mm',
  ridge: 'SHOT 03 // RIDGELINE FLYOVER · 24mm',
  dawn: 'SHOT 04 // GOLDEN HOUR · 85mm',
};

const SCREEN_IDS: Record<Mode, string> = {
  boot: '',
  home: 'screen-home',
  explorer: 'screen-explorer',
  atlas: 'screen-atlas',
  visuals: 'screen-visuals',
  synth: 'screen-synth',
  cinema: 'screen-cinema',
  classic: 'screen-classic',
};

interface ClassicEntry {
  id: string;
  /** legacy launcher card id */
  mode: string;
  label: string;
  note: string;
}

/**
 * The complete v6.3 toolkit is preserved losslessly in legacy/ and embedded as
 * a first-class compatibility runtime. Each entry boots the legacy app and
 * clicks its original launcher card, so no legacy feature is reduced to a stub.
 */
const CLASSIC_ENTRIES: ClassicEntry[] = [
  { id: 'full-studio', mode: 'full-studio', label: 'Full Studio', note: 'Every v6.3 module unlocked together: Planet Eden, 477 AI Portals, Synth, VJ Rig, Live Studio and VR.' },
  { id: 'fps-explorer', mode: 'fps-explorer', label: 'FPS Explorer Classic', note: 'Full exosuit rig, 8-slot loadout, six-mode Portal Gun, Rust-WASM Voxel Multi-Tool, scanner and VR.' },
  { id: 'vj-rig', mode: 'vj-rig', label: 'VJ Rig', note: 'Dual shader decks A/B, crossfader, eight FX pads, MIDI learn, kick detection and auto-pilot.' },
  { id: 'cinema-3d', mode: 'cinema-3d', label: 'Cinema 3D', note: 'Planetary rings, solar eclipses, eruptions, orbital flyovers and multi-cam PiP director.' },
  { id: 'planet-synth', mode: 'planet-synth', label: 'Planet Synth Classic', note: 'Six-layer modular synth, 16-step sequencer, XY morph pad, breakcore slicer and eight snapshots.' },
  { id: 'live-studio', mode: 'live-studio', label: 'Live Studio', note: 'Hydra JS + custom GLSL live-coding IDE with instant evaluation, eight code slots and reference.' },
  { id: 'portals', mode: 'portals', label: 'Portals Classic', note: 'All 477 handcrafted Three.js portal worlds and 21 journeys in the original 6DoF runtime.' },
];

const CLASSIC_ID_SET = new Set(CLASSIC_ENTRIES.map((entry) => entry.id));

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function wrap01(v: number): number {
  return ((v % 1) + 1) % 1;
}

class EdenApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly app = byId('app');
  private renderer!: THREE.WebGPURenderer;
  private gpu!: GpuContext;

  private orbital!: OrbitalScene;
  private planet!: PlanetScene;
  private visual!: VisualLab;
  private synth!: SynthEngine;

  private orbitalPipeline!: { pipeline: THREE.RenderPipeline; bloomPass: any };
  private planetPipeline!: { pipeline: THREE.RenderPipeline; bloomPass: any };
  private visualPipeline!: { pipeline: THREE.RenderPipeline; bloomPass: any };

  private manifest: PortalManifest | null = null;
  private worldById = new Map<string, AtlasWorld>();
  private atlasBuilt = false;
  private portalCards: Array<{ world: AtlasWorld; el: HTMLButtonElement; haystack: string }> = [];
  private atlasCategory = 'all';
  private atlasQuery = '';
  private detailWorld: AtlasWorld | null = null;

  private mode: Mode = 'boot';
  private ready = false;
  private currentWorld: AtlasWorld = EDEN_WORLD;
  private currentTheme: WorldTheme = makeTheme(EDEN_WORLD);
  private qualityIndex = 0;

  private lastTimestamp = 0;
  private fpsAccum = 0;
  private fpsEmaMs = 16.7;
  private fpsWarmup = 0;
  private hudAccum = 0;
  private flagTimer: number | null = null;
  private toastTimer: number | null = null;
  private travelling = false;
  private scopeAccum = 0;
  private dragLookEnabled = false;
  private draggingLook = false;
  private lockPending = false;
  private lockTimer: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private keys = new Set<string>();
  private visualReactive = false;
  private cinemaShot: CinemaShot = 'orbit';
  private cinemaPaused = false;
  private visualPresetIndex = 0;
  private synthPatchIndex = 0;

  // Lossless legacy-runtime integration (Full Studio deck + original worlds).
  private overlayRuntime: 'none' | 'classic' | 'original' = 'none';
  private classicEntryId = 'full-studio';
  private classicLoadToken = 0;
  private originalToken = 0;
  private originalWorld: AtlasWorld | null = null;
  private originalBridge: any = null;

  private readonly onKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  private readonly onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private readonly onPointerMove = (e: MouseEvent) => this.handlePointerMove(e);
  private readonly onPointerLockChange = () => this.handlePointerLockChange();
  private readonly onResize = () => this.resize();

  constructor() {
    this.canvas = byId<HTMLCanvasElement>('stage');
    try {
      const saved = localStorage.getItem('eden_hydra_quality_v7') as QualityId | null;
      const i = QUALITIES.findIndex((q) => q.id === saved);
      if (i >= 0) this.qualityIndex = i;
    } catch {
      /* localStorage can be unavailable */
    }
  }

  // ============================================================== boot

  async init(): Promise<void> {
    const params = new URLSearchParams(location.search);
    const forceWebGL = params.get('webgl') === '1';
    this.setBoot(8, 'REQUESTING HIGH-PERFORMANCE GPU…');
    await nextFrame();

    try {
      this.gpu = await createGpuContext(this.canvas, { forceWebGL });
    } catch (firstError) {
      if (forceWebGL) throw firstError;
      this.setBoot(16, 'WEBGPU UNAVAILABLE — TRYING WEBGL 2 FALLBACK…');
      await nextFrame();
      this.gpu = await createGpuContext(this.canvas, { forceWebGL: true });
    }
    this.renderer = this.gpu.renderer;

    this.setBoot(30, 'COMPILING TSL NODES • ORBITAL OBJECT…');
    await nextFrame();
    this.orbital = new OrbitalScene();

    this.setBoot(48, 'TERRAFORMING PLANET EDEN…');
    await nextFrame();
    this.planet = new PlanetScene();
    this.currentWorld = EDEN_WORLD;
    this.currentTheme = this.planet.getTheme();

    this.setBoot(62, 'FORGING THE VISUAL INSTRUMENT…');
    await nextFrame();
    this.visual = new VisualLab();
    this.synth = new SynthEngine();
    this.synth.onPlayingChange = (playing) => this.handleSynthPlayingChange(playing);
    this.synth.setBpm(72);
    this.synth.setVolume(0.55);

    this.setBoot(74, 'LOADING THE 477-WORLD ATLAS…');
    await nextFrame();
    try {
      this.manifest = await loadAtlas();
      this.worldById = new Map(this.manifest.worlds.map((w) => [w.id, w]));
    } catch (err) {
      console.warn('[EDEN] Atlas could not be loaded:', err);
      this.manifest = null;
    }

    this.setBoot(86, 'WIRING POST-PROCESSING PIPELINES…');
    await nextFrame();
    this.orbitalPipeline = this.makePipeline(this.orbital.scene, this.orbital.camera, 0.42, 0.55, 0.68);
    this.planetPipeline = this.makePipeline(this.planet.scene, this.planet.camera, 0.55, 0.62, 0.55);
    this.visualPipeline = this.makePipeline(this.visual.scene, this.visual.camera, 0.32, 0.5, 0.8);

    this.buildUi();
    this.bindEvents();
    this.applyInitialSliderFills();
    this.resize();
    this.applyBackendUi();
    this.qualityLabelUpdate();
    this.refreshAtlasStatic();

    this.setBoot(98, 'SYNCING LIGHTING AND SHADERS…');
    await nextFrame();
    this.applyInitialMode();

    this.ready = true;
    this.lastTimestamp = 0;
    this.renderer.setAnimationLoop((ts: number) => this.frame(ts));
    await nextFrame();
    await nextFrame();
    this.setBoot(100, 'READY');
    byId('boot-screen').classList.add('is-done');
  }

  private setBoot(pct: number, message: string): void {
    const bar = byId('boot-progress-bar');
    bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    byId('boot-message').textContent = message;
  }

  private makePipeline(scene: THREE.Scene, camera: THREE.Camera, strength: number, radius: number, threshold: number) {
    const scenePass = pass(scene, camera);
    const scenePassColor = scenePass.getTextureNode('output');
    const bloomPass = bloom(scenePassColor, strength, radius, threshold);
    const pipeline = new THREE.RenderPipeline(this.renderer);
    pipeline.outputNode = scenePassColor.add(bloomPass);
    return { pipeline, bloomPass };
  }

  private applyBackendUi(): void {
    const chip = byId('backend-chip');
    const label = byId('backend-label');
    const isWebGPU = this.gpu.backend === 'webgpu';
    chip.classList.toggle('is-webgpu', isWebGPU);
    chip.classList.toggle('is-webgl', !isWebGPU);
    const shortName = this.gpu.adapterName.length > 38 ? this.gpu.adapterName.slice(0, 36) + '…' : this.gpu.adapterName;
    label.textContent = `${isWebGPU ? 'WebGPU' : 'WebGL 2'} · ${shortName}`;
    chip.title = isWebGPU ? `WebGPU backend · ${this.gpu.adapterName}` : `WebGL 2 fallback backend · ${this.gpu.adapterName}`;
    byId('btn-quality').setAttribute('aria-label', `Render quality: ${QUALITIES[this.qualityIndex].label}. Click to cycle.`);
  }

  // ============================================================== UI construction

  private buildUi(): void {
    // Visual Lab presets
    const presetHost = byId('visual-presets');
    presetHost.replaceChildren();
    VISUAL_PRESETS.forEach((preset, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'preset-btn';
      b.dataset.preset = String(i);

      const num = document.createElement('span');
      num.className = 'preset-num';
      num.textContent = String(i + 1).padStart(2, '0');
      b.appendChild(num);
      b.appendChild(document.createTextNode(preset.name));
      presetHost.appendChild(b);
    });

    // Planet Synth patches
    const patchHost = byId('synth-patches');
    patchHost.replaceChildren();
    SYNTH_PATCHES.forEach((patch, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'patch-btn';
      b.dataset.patch = String(i);
      b.textContent = patch.name;
      patchHost.appendChild(b);
    });

    // Category chips for the atlas
    if (this.manifest) this.buildAtlasChips();

    this.refreshVisualUi();
    this.refreshSynthUi();
    this.refreshCinemaUi();
    this.refreshExplorerStatic();
  }

  private refreshExplorerStatic(): void {
    const theme = this.currentTheme;
    byId('exp-flag-kicker').textContent = theme.kicker;
    byId('exp-flag-name').textContent = theme.name;
    byId('exp-flag-line').textContent = theme.line;
    byId('exp-start-kicker').textContent = `FPS EXPLORER // ${theme.isPortal ? 'PORTAL SEED' : 'HOME WORLD'}`;
    byId('exp-start-title').textContent = theme.name;
    byId('exp-start-line').textContent = `${theme.line} Click below to capture the mouse, look around with your pointer and walk with WASD.`;
    byId('exp-tel-world').textContent = theme.name;
    byId('exp-tel-biome').textContent = theme.biome;
    byId('exp-tel-time').textContent = theme.isPortal ? 'Portal twilight' : 'Golden hour';
    byId('exp-tel-alt').textContent = `${this.planet.getTelemetry().alt.toFixed(1)} m`;
    byId('exp-tel-speed').textContent = '0.0 m/s';
    byId('exp-heading').textContent = 'N · 000°';
  }

  private buildAtlasChips(): void {
    if (!this.manifest) return;
    const host = byId('atlas-cats');
    host.replaceChildren();
    const counts = new Map<string, number>();
    for (const w of this.manifest.worlds) counts.set(w.displayCategory, (counts.get(w.displayCategory) ?? 0) + 1);

    const addChip = (id: string, label: string, count: number) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (id === 'all' ? ' active' : '');
      b.dataset.cat = id;
      b.appendChild(document.createTextNode(label));
      b.appendChild(document.createTextNode(' '));
      const span = document.createElement('span');
      span.className = 'chip-count';
      span.textContent = String(count);
      b.appendChild(span);
      host.appendChild(b);
    };
    addChip('all', 'All worlds', this.manifest.worlds.length);
    for (const cat of CATEGORY_ORDER) {
      const c = counts.get(cat);
      if (c) addChip(cat, CATEGORY_LABELS[cat] ?? cat, c);
    }
  }

  private refreshAtlasStatic(): void {
    if (!this.manifest) return;
    const host = byId('atlas-grid');
    if (this.atlasBuilt) return;
    this.atlasBuilt = true;
    const frag = document.createDocumentFragment();
    this.portalCards = [];
    for (const world of this.manifest.worlds) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'portal-card';
      card.dataset.world = world.id;
      card.setAttribute('aria-label', `Open details for ${world.name}`);

      const wrap = document.createElement('span');
      wrap.className = 'portal-thumb-wrap';
      const img = document.createElement('img');
      img.className = 'portal-thumb';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      img.src = thumbUrl(world);
      wrap.appendChild(img);
      const band = document.createElement('span');
      band.className = 'portal-band';
      band.textContent = `B${world.band}`;
      wrap.appendChild(band);
      card.appendChild(wrap);

      const info = document.createElement('span');
      info.className = 'portal-info';
      const cat = document.createElement('span');
      cat.className = 'portal-cat';
      cat.textContent = CATEGORY_LABELS[world.displayCategory] ?? world.displayCategory;
      info.appendChild(cat);
      const name = document.createElement('span');
      name.className = 'portal-name';
      name.textContent = world.name;
      info.appendChild(name);
      const line = document.createElement('span');
      line.className = 'portal-line';
      line.textContent = world.line;
      info.appendChild(line);
      card.appendChild(info);
      frag.appendChild(card);
      this.portalCards.push({ world, el: card, haystack: searchText(world) });
    }
    host.replaceChildren(frag);
    this.applyAtlasFilter();
  }

  private applyAtlasFilter(): void {
    if (!this.manifest) return;
    this.refreshAtlasStatic();
    const q = this.atlasQuery.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const cat = this.atlasCategory;
    let visible = 0;
    for (const entry of this.portalCards) {
      const matchCat = cat === 'all' || entry.world.displayCategory === cat;
      let matchQuery = true;
      for (const token of tokens) {
        if (!entry.haystack.includes(token)) {
          matchQuery = false;
          break;
        }
      }
      const show = matchCat && matchQuery;
      entry.el.classList.toggle('hidden', !show);
      if (show) visible++;
    }
    const grid = byId('atlas-grid');
    const empty = byId('atlas-empty');
    grid.classList.toggle('hidden', visible === 0);
    empty.classList.toggle('hidden', visible !== 0);
    byId('atlas-count').textContent = `${visible} of ${this.manifest.worlds.length} worlds`;
    byId('atlas-cats').querySelectorAll<HTMLButtonElement>('.chip').forEach((chip) => {
      chip.classList.toggle('active', (chip.dataset.cat ?? 'all') === cat);
    });
    const search = byId<HTMLInputElement>('atlas-search');
    search.closest('.atlas-search')?.classList.toggle('has-value', this.atlasQuery.length > 0);
    for (const entry of this.portalCards) {
      if (!entry.el.classList.contains('hidden')) {
        const img = entry.el.querySelector<HTMLImageElement>('.portal-thumb');
        if (img && !img.getAttribute('src')) img.src = thumbUrl(entry.world);
      }
    }
  }

  private resetAtlasFilters(): void {
    this.atlasCategory = 'all';
    this.atlasQuery = '';
    byId<HTMLInputElement>('atlas-search').value = '';
    this.applyAtlasFilter();
    byId('atlas-grid').scrollTop = 0;
  }

  private openAtlasDetail(world: AtlasWorld): void {
    this.detailWorld = world;
    const theme = makeTheme(world);
    const img = byId<HTMLImageElement>('detail-img');
    img.src = thumbUrl(world);
    img.alt = `${world.name} — portal artwork`;
    byId('detail-cat').textContent = CATEGORY_LABELS[world.displayCategory] ?? world.displayCategory;
    byId('detail-name').textContent = world.name;
    byId('detail-line').textContent = world.line;
    byId('detail-byline').textContent = world.byline || 'An original EDEN portal seed';
    byId('detail-seed').textContent = world.id;
    byId('detail-weird').textContent = `${Math.round(world.weirdness * 100)}% · band ${world.band}`;
    const dots = byId('detail-palette');
    dots.replaceChildren();
    for (const color of theme.preview) {
      const d = document.createElement('i');
      d.style.background = color;
      dots.appendChild(d);
    }
    byId('atlas-detail').classList.remove('hidden');
    byId('detail-enter').focus({ preventScroll: true });
  }

  private closeAtlasDetail(restoreFocus = true): void {
    if (!this.detailWorld) {
      byId('atlas-detail').classList.add('hidden');
      return;
    }
    const prevId = this.detailWorld.id;
    this.detailWorld = null;
    byId('atlas-detail').classList.add('hidden');
    if (restoreFocus) {
      const card = this.portalCards.find((c) => c.world.id === prevId)?.el;
      card?.focus({ preventScroll: true });
    }
  }

  private refreshVisualUi(): void {
    const preset = VISUAL_PRESETS[this.visualPresetIndex];
    const screen = byId('screen-visuals');
    screen.style.setProperty('--visual-accent', preset.accent);
    screen.style.setProperty('--visual-accent-rgb', preset.accentRgb);
    byId('visual-title').textContent = preset.name;
    byId('visual-sub').textContent = preset.subtitle;
    byId('vis-index').textContent = `${String(this.visualPresetIndex + 1).padStart(2, '0')} / ${String(VISUAL_PRESETS.length).padStart(2, '0')}`;
    byId('visual-presets')
      .querySelectorAll<HTMLButtonElement>('.preset-btn')
      .forEach((b, i) => b.classList.toggle('active', i === this.visualPresetIndex));
    byId('vis-reactive').setAttribute('aria-pressed', String(this.visualReactive));
  }

  private refreshSynthUi(): void {
    byId('synth-now-world').textContent = this.currentTheme.name;
    const patches = byId('synth-patches').querySelectorAll<HTMLButtonElement>('.patch-btn');
    patches.forEach((b, i) => b.classList.toggle('active', i === this.synthPatchIndex));
  }

  private refreshCinemaUi(): void {
    byId('cinema-world-name').textContent = this.currentTheme.name;
    byId('cinema-world-line').textContent = this.currentTheme.biome;
    byId('cinema-caption').textContent = CINEMA_CAPTIONS[this.cinemaShot];
    byId('cinema-shots')
      .querySelectorAll<HTMLButtonElement>('.chip')
      .forEach((b) => b.classList.toggle('active', b.dataset.shot === this.cinemaShot));
    const pause = byId<HTMLButtonElement>('cinema-pause');
    pause.textContent = this.cinemaPaused ? 'Resume' : 'Pause';
    pause.setAttribute('aria-pressed', String(this.cinemaPaused));
  }

  private updateVisualControls(): void {
    const energy = Number(byId<HTMLInputElement>('vis-energy').value);
    const speed = Number(byId<HTMLInputElement>('vis-speed').value);
    const hue = Number(byId<HTMLInputElement>('vis-hue').value);
    this.visual.setEnergy(energy / 100);
    this.visual.setSpeed(speed / 100);
    this.visual.setHue(hue);
    byId('vis-energy-out').textContent = String(energy);
    byId('vis-speed-out').textContent = String(speed);
    byId('vis-hue-out').textContent = `${hue > 0 ? '+' : ''}${hue}°`;
  }

  private applyInitialSliderFills(): void {
    document.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((r) => this.updateRangeFill(r));
  }

  private updateRangeFill(input: HTMLInputElement): void {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const val = Number(input.value);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--fill', `${Math.max(0, Math.min(100, pct))}%`);
    const output = input.id ? document.querySelector<HTMLOutputElement>(`#${input.id}-out`) : null;
    if (output) output.textContent = input.id === 'synth-bpm' || input.id === 'vis-energy' || input.id === 'synth-level' || input.id === 'vis-speed' ? String(val) : output.textContent;
  }

  // ============================================================== events

  private bindEvents(): void {
    byId('launcher-grid').addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
      if (!card || !card.dataset.mode) return;
      this.openMode(card.dataset.mode as Mode);
    });

    byId('btn-home').addEventListener('click', () => this.goHome());
    byId('btn-menu').addEventListener('click', () => this.goHome());
    byId('btn-quality').addEventListener('click', () => this.cycleQuality());
    byId('btn-studio').addEventListener('click', () => this.openClassic('full-studio'));

    byId('exp-enter-btn').addEventListener('click', () => this.requestExplorerLock());
    byId('exp-atlas-btn').addEventListener('click', () => this.openAtlas());
    byId('atlas-back').addEventListener('click', () => this.goHome());
    byId('atlas-random').addEventListener('click', () => {
      if (!this.manifest) return;
      const pool = this.manifest.worlds.filter((w) => w.id !== this.currentWorld.id);
      this.openAtlasDetail(pool[Math.floor(Math.random() * pool.length)]);
    });
    byId<HTMLInputElement>('atlas-search').addEventListener('input', (e) => {
      this.atlasQuery = (e.target as HTMLInputElement).value;
      this.applyAtlasFilter();
    });
    byId('atlas-search-clear').addEventListener('click', () => {
      const input = byId<HTMLInputElement>('atlas-search');
      input.value = '';
      this.atlasQuery = '';
      this.applyAtlasFilter();
      input.focus();
    });
    byId('atlas-cats').addEventListener('click', (e) => {
      const chip = (e.target as HTMLElement).closest<HTMLButtonElement>('.chip');
      if (!chip || !chip.dataset.cat) return;
      this.atlasCategory = chip.dataset.cat;
      this.applyAtlasFilter();
      byId('atlas-grid').scrollTop = 0;
    });
    byId('atlas-grid').addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.portal-card');
      if (!card || !card.dataset.world) return;
      const world = this.worldById.get(card.dataset.world);
      if (world) this.openAtlasDetail(world);
    });
    byId('atlas-reset').addEventListener('click', () => this.resetAtlasFilters());
    byId('atlas-detail').addEventListener('click', (e) => {
      if (e.target === byId('atlas-detail')) this.closeAtlasDetail();
    });
    byId('detail-close-x').addEventListener('click', () => this.closeAtlasDetail());
    byId('detail-cancel').addEventListener('click', () => this.closeAtlasDetail());
    byId('detail-enter').addEventListener('click', () => {
      const world = this.detailWorld;
      if (!world) return;
      this.closeAtlasDetail(false);
      void this.travelToWorld(world);
    });
    byId('detail-original').addEventListener('click', () => {
      const world = this.detailWorld;
      if (world) void this.openOriginalWorld(world);
    });
    byId('original-close').addEventListener('click', () => this.closeOriginalWorld());
    byId('classic-home').addEventListener('click', () => this.goHome());
    byId('classic-modes').addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-classic]');
      if (tab?.dataset.classic) this.openClassic(tab.dataset.classic);
    });

    byId('visual-presets').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.preset-btn');
      if (!btn || btn.dataset.preset === undefined) return;
      this.selectVisualPreset(Number(btn.dataset.preset));
    });
    for (const id of ['vis-energy', 'vis-speed', 'vis-hue']) {
      const input = byId<HTMLInputElement>(id);
      input.addEventListener('input', () => {
        this.updateRangeFill(input);
        this.updateVisualControls();
      });
    }
    byId('vis-reactive').addEventListener('click', () => void this.toggleReactive());
    byId('vis-capture').addEventListener('click', () => this.captureVisualFrame());

    byId('synth-patches').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.patch-btn');
      if (!btn || btn.dataset.patch === undefined) return;
      const idx = Number(btn.dataset.patch);
      this.synthPatchIndex = idx;
      this.synth.setPatch(idx);
      byId('synth-patches').querySelectorAll<HTMLButtonElement>('.patch-btn').forEach((b, i) => b.classList.toggle('active', i === idx));
      this.updateSynthStatusLabel();
      this.showToast(`Patch → ${SYNTH_PATCHES[idx].name}`);
    });
    const scale = byId<HTMLSelectElement>('synth-scale');
    scale.addEventListener('change', () => {
      this.synth.setMode(scale.value as SynthModeId);
      this.updateSynthStatusLabel();
    });
    const bpm = byId<HTMLInputElement>('synth-bpm');
    bpm.addEventListener('input', () => {
      this.updateRangeFill(bpm);
      byId('synth-bpm-out').textContent = bpm.value;
      this.synth.setBpm(Number(bpm.value));
    });
    const level = byId<HTMLInputElement>('synth-level');
    level.addEventListener('input', () => {
      this.updateRangeFill(level);
      byId('synth-level-out').textContent = level.value;
      this.synth.setVolume(Number(level.value) / 100);
    });
    byId('synth-toggle').addEventListener('click', () => void this.toggleSynth());

    byId('cinema-shots').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.chip');
      if (!btn || !btn.dataset.shot) return;
      this.cinemaShot = btn.dataset.shot as CinemaShot;
      this.planet.setCinemaShot(this.cinemaShot);
      this.refreshCinemaUi();
    });
    byId('cinema-pause').addEventListener('click', () => {
      this.cinemaPaused = !this.cinemaPaused;
      this.refreshCinemaUi();
    });
    byId('cinema-explore').addEventListener('click', () => this.enterExplorerFromCinema());

    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.keys.clear();
    });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.canvas.addEventListener('click', () => {
      if (this.mode === 'explorer' && document.pointerLockElement !== this.canvas && !this.dragLookEnabled) {
        // Only capture clicks that actually land on the canvas (not the start card controls).
        this.requestExplorerLock();
      }
    });
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.mode !== 'explorer' || document.pointerLockElement === this.canvas) return;
      if (!this.dragLookEnabled) return;
      this.draggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      e.preventDefault();
    });
    window.addEventListener('mouseup', () => {
      this.draggingLook = false;
    });
    // If the user clicks the dimmed overlay around the card, treat it as "explore".
    byId('exp-start').addEventListener('click', (e) => {
      if (e.target === byId('exp-start')) this.requestExplorerLock();
    });

    this.applyInitialSliderFills();
    this.updateVisualControls();
    byId('vis-reactive').setAttribute('aria-pressed', String(this.visualReactive));
  }

  private handlePointerMove(e: MouseEvent): void {
    if (!this.ready) return;
    const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    if (this.mode === 'explorer') {
      if (document.pointerLockElement === this.canvas) {
        this.planet.onPointerLook(e.movementX, e.movementY);
      } else if (this.dragLookEnabled && this.draggingLook) {
        const dx = e.movementX || e.clientX - this.lastPointerX;
        const dy = e.movementY || e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.planet.onPointerLook(dx, dy);
      }
    } else if (this.mode === 'visuals') {
      this.visual.setPointer(nx, ny);
    } else if (this.mode === 'home' || this.mode === 'atlas' || this.mode === 'synth') {
      this.orbital.setPointer(nx, ny);
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.ready) return;
    if (this.overlayRuntime === 'original' && e.code === 'Escape') {
      e.preventDefault();
      this.closeOriginalWorld();
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
      if (e.code === 'Escape') (target as HTMLElement).blur();
      return;
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.keys.add(e.code);
    const ctrl = e.ctrlKey || e.metaKey || e.altKey;

    if (e.code === 'Escape') {
      if (document.pointerLockElement === this.canvas) return; // Browser releases the lock first.
      if (!byId('atlas-detail').classList.contains('hidden')) {
        this.closeAtlasDetail();
        return;
      }
      if (this.mode !== 'home') this.goHome();
      return;
    }

    if (ctrl) return;

    if (this.mode === 'explorer') {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
        this.keys.add(e.code);
        if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      }
      if (!e.repeat && e.code === 'KeyE' && this.planet.isNearGate()) {
        this.openGateTravel();
      }
      if (!e.repeat && e.code === 'KeyT') {
        e.preventDefault();
        this.openAtlas();
      }
      if (!e.repeat && e.code === 'KeyR') {
        void this.travelToWorld(EDEN_WORLD, { inPlace: true, fromKey: true });
      }
    } else if (this.mode === 'visuals') {
      if (e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (n >= 1 && n <= VISUAL_PRESETS.length) this.selectVisualPreset(n - 1);
      }
    } else if (this.mode === 'cinema') {
      if (e.code === 'Space') {
        e.preventDefault();
        this.cinemaPaused = !this.cinemaPaused;
        this.refreshCinemaUi();
      }
    }
  }

  // ============================================================== mode switches

  private hideScreens(): void {
    for (const id of ['screen-home', 'screen-explorer', 'screen-atlas', 'screen-visuals', 'screen-synth', 'screen-cinema', 'screen-classic']) {
      byId(id).classList.add('hidden');
    }
  }

  private stopSynthIfPlaying(): void {
    if (this.synth?.isPlaying) this.synth.stop();
  }

  private enterScreen(mode: Exclude<Mode, 'boot'>): void {
    const prev = this.mode;
    if (prev === 'classic' && mode !== 'classic') this.stopClassicRuntime();
    if (this.overlayRuntime === 'original' && mode !== 'atlas') this.closeOriginalWorld();
    if ((prev === 'synth' || prev === 'visuals') && mode !== prev) this.stopSynthIfPlaying();
    if (prev === 'explorer' && mode !== 'explorer') this.releasePointerLock();
    this.mode = mode;
    this.app.dataset.mode = mode;
    this.hideScreens();
    byId(SCREEN_IDS[mode]).classList.remove('hidden');
    byId('top-context').textContent = MODE_LABELS[mode] ?? '';
      document.title =
        mode === 'home' ? 'EDEN // HYDRA — WebGPU Living-World Engine' : `${MODE_LABELS[mode]} — EDEN // HYDRA`;
      if (mode !== 'explorer') {
        this.app.dataset.pointerLocked = 'false';
        this.app.dataset.lookMode = 'none';
        this.dragLookEnabled = false;
        this.draggingLook = false;
        this.lockPending = false;
        if (this.lockTimer !== null) {
          window.clearTimeout(this.lockTimer);
          this.lockTimer = null;
        }
        this.keys.clear();
      }
  }

  private setHash(hash: string): void {
    try {
      const base = location.pathname + location.search;
      history.replaceState(null, '', hash ? `${base}#${hash}` : base);
    } catch {
      /* history can be unavailable on file:// origins */
    }
  }

  private openMode(mode: Mode): void {
    switch (mode) {
      case 'explorer':
        this.openExplorer(EDEN_WORLD);
        break;
      case 'atlas':
        this.openAtlas();
        break;
      case 'visuals':
        this.openVisuals();
        break;
      case 'synth':
        this.openSynth();
        break;
      case 'cinema':
        this.openCinema();
        break;
      case 'classic':
        this.openClassic('full-studio');
        break;
      case 'home':
        this.goHome();
        break;
      default:
        break;
    }
  }

  private applyInitialMode(): void {
    let raw = location.hash.replace(/^#\/?/, '');
    try {
      raw = decodeURIComponent(raw);
    } catch {
      /* keep raw */
    }
    const [part, arg] = raw.split('/');
    const alias: Record<string, string> = {
      '': 'home',
      'fps-explorer': 'explorer',
      'vj-rig': 'visuals',
      'live-studio': 'visuals',
      'planet-synth': 'synth',
      'cinema-3d': 'cinema',
      'portals': 'atlas',
      'full-studio': 'classic',
      classic: 'classic',
      atlas: 'atlas',
      explorer: 'explorer',
      visuals: 'visuals',
      synth: 'synth',
      cinema: 'cinema',
      home: 'home',
    };
    const mode = alias[part] ?? 'home';
    if (mode === 'explorer') {
      const world = arg ? this.worldById.get(arg) : undefined;
      this.openExplorer(world ?? EDEN_WORLD, { updateHash: raw === '' });
    } else if (mode === 'atlas') this.openAtlas();
    else if (mode === 'visuals') this.openVisuals();
    else if (mode === 'synth') this.openSynth();
    else if (mode === 'cinema') this.openCinema();
    else if (mode === 'classic') this.openClassic(arg || 'full-studio');
    else this.goHome();
  }

  private goHome(): void {
    if (this.overlayRuntime === 'classic') this.stopClassicRuntime();
    if (this.overlayRuntime === 'original') this.closeOriginalWorld();
    this.closeAtlasDetail(false);
    this.stopSynthIfPlaying();
    this.releasePointerLock();
    this.enterScreen('home');
    this.orbital.setAudioLevel(0);
    this.orbital.setTheme(makeTheme(EDEN_WORLD));
    this.app.dataset.pointerLocked = 'false';
    byId('exp-start').classList.remove('hidden');
    this.refreshHomeStatus();
    this.setHash('');
  }

  private refreshHomeStatus(): void {
    // Footer text stays static; nothing to poll here besides the top-bar chips.
    void 0;
  }

  private openAtlas(): void {
    this.releasePointerLock();
    this.closeAtlasDetail(false);
    this.enterScreen('atlas');
    byId('atlas-current').textContent = `CURRENT SEED · ${this.currentTheme.name.toUpperCase()}`;
    this.applyAtlasFilter();
    this.orbital.setAudioLevel(0);
    this.setHash('atlas');
  }

  private openVisuals(): void {
    this.enterScreen('visuals');
    this.selectVisualPreset(this.visualPresetIndex, true);
    this.updateVisualControls();
    this.setHash('visuals');
  }

  private selectVisualPreset(index: number, forceUi = false): void {
    const clamped = ((index % VISUAL_PRESETS.length) + VISUAL_PRESETS.length) % VISUAL_PRESETS.length;
    this.visualPresetIndex = clamped;
    this.visual.setPreset(clamped);
    if (forceUi) this.refreshVisualUi();
    else this.refreshVisualUi();
    this.updateVisualControls();
  }

  private openSynth(): void {
    this.enterScreen('synth');
    this.refreshSynthUi();
    this.handleSynthPlayingChange(this.synth.isPlaying);
    this.setHash('synth');
  }

  private openCinema(): void {
    this.stopSynthIfPlaying();
    this.releasePointerLock();
    this.currentTheme = this.planet.getTheme();
    this.cinemaShot = 'orbit';
    this.cinemaPaused = false;
    this.planet.beginCinema();
    this.planet.setCinemaShot('orbit');
    this.enterScreen('cinema');
    this.refreshCinemaUi();
    this.setHash('cinema');
  }

  private openExplorer(world: AtlasWorld = EDEN_WORLD, opts: { updateHash?: boolean } = {}): void {
    const wasCinema = this.mode === 'cinema';
    this.stopSynthIfPlaying();
    this.releasePointerLock();
    this.dragLookEnabled = false;
    this.draggingLook = false;
    this.lockPending = false;
    if (this.lockTimer !== null) {
      window.clearTimeout(this.lockTimer);
      this.lockTimer = null;
    }
    this.closeAtlasDetail(false);
    this.planet.camera.up.set(0, 1, 0);
    this.currentWorld = world;
    this.currentTheme = this.planet.applyWorld(world);
    this.applyThemeToPipelines(this.currentTheme);
    this.refreshExplorerStatic();
    this.enterScreen('explorer');
    this.app.dataset.pointerLocked = 'false';
    this.app.dataset.lookMode = 'none';
    byId('exp-start').classList.remove('hidden');
    this.showWorldFlag();
    this.updateHudNow();
    byId('atlas-current').textContent = `CURRENT SEED · ${this.currentTheme.name.toUpperCase()}`;
    if (opts.updateHash !== false) this.setHash(`explorer/${encodeURIComponent(world.id)}`);
    if (wasCinema) this.showToast(`Now exploring · ${world.name}`);
  }

  private enterExplorerFromCinema(): void {
    this.planet.endCinema();
    this.enterScreen('explorer');
    this.app.dataset.pointerLocked = 'false';
    this.app.dataset.lookMode = 'none';
    this.dragLookEnabled = false;
    this.draggingLook = false;
    this.lockPending = false;
    byId('exp-start').classList.remove('hidden');
    this.currentTheme = this.planet.getTheme();
    this.refreshExplorerStatic();
    this.showWorldFlag();
    this.updateHudNow();
    this.setHash(`explorer/${encodeURIComponent(this.currentWorld.id)}`);
  }

  private applyThemeToPipelines(theme: WorldTheme): void {
    this.planetPipeline.bloomPass.strength.value = theme.bloomStrength;
    this.planetPipeline.bloomPass.radius.value = theme.bloomRadius;
    this.planetPipeline.bloomPass.threshold.value = theme.bloomThreshold;
  }

  private showWorldFlag(): void {
    const flag = byId('exp-world-flag');
    flag.classList.remove('is-hidden');
    if (this.flagTimer !== null) window.clearTimeout(this.flagTimer);
    this.flagTimer = window.setTimeout(() => {
      flag.classList.add('is-hidden');
      this.flagTimer = null;
    }, 7200);
  }

  // ============================================================== explorer pointer lock

  private requestExplorerLock(): void {
    if (this.mode !== 'explorer') return;
    this.lockPending = true;
    try {
      const maybe = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybe && typeof maybe.catch === 'function') {
        maybe.catch(() => this.enableDragLook('Mouse capture is unavailable — hold and drag to look.'));
      }
    } catch {
      this.enableDragLook('Mouse capture is unavailable — hold and drag to look.');
      return;
    }
    if (this.lockTimer !== null) window.clearTimeout(this.lockTimer);
    this.lockTimer = window.setTimeout(() => {
      this.lockTimer = null;
      if (this.mode === 'explorer' && document.pointerLockElement !== this.canvas && this.lockPending) {
        this.enableDragLook('Mouse capture is unavailable — hold and drag to look.');
      }
    }, 550);
  }

  private enableDragLook(message?: string): void {
    if (this.mode !== 'explorer' || this.dragLookEnabled) return;
    this.lockPending = false;
    this.dragLookEnabled = true;
    this.draggingLook = false;
    this.app.dataset.lookMode = 'drag';
    byId('exp-start').classList.add('hidden');
    if (message) this.showToast(message);
  }

  private releasePointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
    this.app.dataset.pointerLocked = 'false';
    this.draggingLook = false;
  }

  private handlePointerLockChange(): void {
    const locked = document.pointerLockElement === this.canvas;
    this.app.dataset.pointerLocked = String(locked);
    const start = byId('exp-start');
    if (locked) {
      this.lockPending = false;
      this.dragLookEnabled = false;
      this.draggingLook = false;
      if (this.lockTimer !== null) {
        window.clearTimeout(this.lockTimer);
        this.lockTimer = null;
      }
      this.app.dataset.lookMode = 'lock';
      start.classList.add('hidden');
    } else if (this.mode === 'explorer') {
      this.app.dataset.lookMode = this.dragLookEnabled ? 'drag' : 'none';
      if (!this.dragLookEnabled) start.classList.remove('hidden');
      this.keys.clear();
    } else {
      this.keys.clear();
    }
  }

  private getExplorerInput(): ExplorerInput {
    const k = this.keys;
    return {
      forward: k.has('KeyW') || k.has('ArrowUp'),
      back: k.has('KeyS') || k.has('ArrowDown'),
      left: k.has('KeyA') || k.has('ArrowLeft'),
      right: k.has('KeyD') || k.has('ArrowRight'),
      jump: k.has('Space'),
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  private pickRandomPortal(excludeId?: string): AtlasWorld | null {
    if (!this.manifest || this.manifest.worlds.length === 0) return null;
    const pool = this.manifest.worlds.filter((w) => w.id !== excludeId);
    return pool[Math.floor(Math.random() * pool.length)] ?? this.manifest.worlds[0];
  }

  private openGateTravel(): void {
    const world = this.pickRandomPortal(this.currentWorld.id);
    if (world) void this.travelToWorld(world, { inPlace: true, fromKey: true });
  }

  // ============================================================== warp / travel

  private async travelToWorld(world: AtlasWorld, opts: { inPlace?: boolean; fromKey?: boolean } = {}): Promise<void> {
    if (this.travelling) return;
    if (world.id === this.currentWorld.id && this.mode === 'explorer') {
      this.showToast('You are already in this world.');
      return;
    }
    this.travelling = true;
    const theme = makeTheme(world);
    const overlay = byId('warp-overlay');
    overlay.style.setProperty('--warp-rgb', theme.accentRgb);
    byId('warp-label').textContent = theme.name.toUpperCase();
    overlay.classList.add('active');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const half = reduce ? 160 : 520;
    await sleep(half);

    const keepLock = opts.inPlace === true && document.pointerLockElement === this.canvas && this.mode === 'explorer';
    if (opts.inPlace && this.mode === 'explorer') {
      // In-place hop (gate or R key): never drop pointer lock; the warp does the cut.
      this.currentWorld = world;
      this.currentTheme = this.planet.applyWorld(world);
      this.applyThemeToPipelines(this.currentTheme);
      this.refreshExplorerStatic();
      this.showWorldFlag();
      this.updateHudNow();
      byId('atlas-current').textContent = `CURRENT SEED · ${this.currentTheme.name.toUpperCase()}`;
      this.setHash(`explorer/${encodeURIComponent(world.id)}`);
      if (keepLock || this.dragLookEnabled) byId('exp-start').classList.add('hidden');
      else byId('exp-start').classList.remove('hidden');
    } else {
      this.openExplorer(world);
    }
    await sleep(reduce ? 130 : 540);
    overlay.classList.remove('active');
    this.travelling = false;
  }

  // ============================================================== synth + visuals

  private async toggleSynth(): Promise<void> {
    try {
      if (this.synth.isPlaying) this.synth.stop();
      else await this.synth.start();
    } catch (err) {
      console.warn('[EDEN] Audio start failed', err);
      this.showToast('Audio could not start — check the browser autoplay / audio permissions.');
    }
  }

  private async toggleReactive(): Promise<void> {
    if (this.synth.isPlaying) {
      this.synth.stop();
    } else {
      try {
        await this.synth.start();
      } catch (err) {
        console.warn('[EDEN] Audio start failed', err);
        this.showToast('Audio could not start — check the browser autoplay / audio permissions.');
      }
    }
  }

  private handleSynthPlayingChange(playing: boolean): void {
    this.visualReactive = playing;
    const btn = byId<HTMLButtonElement>('synth-toggle');
    btn.textContent = playing ? '■ Stop signal' : '▶ Start signal';
    const state = byId('synth-state');
    state.textContent = playing ? 'PLAYING' : 'IDLE';
    state.classList.toggle('is-playing', playing);
    this.updateSynthStatusLabel();
    byId('synth-now-world').textContent = this.currentTheme.name;
    byId('visual-reactive-label').textContent = playing ? 'Reactive to the Planet Synth signal' : 'Silent mode — pointer steered';
    const reactive = byId<HTMLButtonElement>('vis-reactive');
    reactive.setAttribute('aria-pressed', String(playing));
    byId('screen-synth').classList.toggle('is-live', playing);
  }

  private updateSynthStatusLabel(): void {
    const playing = this.synth.isPlaying;
    byId('synth-status').textContent = playing
      ? `LIVE — ${this.synth.getPatch().name.toUpperCase()} · ${SYNTH_MODES[this.synth.getModeId()].name.toUpperCase()}`
      : 'IDLE — PRESS START SIGNAL';
    document.querySelector('.synth-deck')?.classList.toggle('is-playing', playing);
  }

  private drawScope(): void {
    const cv = byId<HTMLCanvasElement>('synth-scope');
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);

    // faint grid
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 220, 160, 0.09)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= w; gx += w / 8) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= h; gy += h / 4) {
      ctx.beginPath();
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(w, gy + 0.5);
      ctx.stroke();
    }
    ctx.restore();

    const data = this.synth.getWaveform();
    const n = data.length;
    const playing = this.synth.isPlaying || this.synth.getLevel() > 0.004;
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(data[i]));
    const gain = playing ? Math.min(2.8, 0.6 / Math.max(0.04, peak)) : 1;

    ctx.save();
    ctx.beginPath();
    const step = Math.max(1, Math.floor(n / 420));
    for (let i = 0; i < n; i += step) {
      const x = (i / (n - 1)) * w;
      const v = playing ? Math.max(-1, Math.min(1, data[i] * gain)) : 0;
      const y = h / 2 - v * (h * 0.37);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = playing ? '#ffc46b' : 'rgba(255, 196, 107, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.shadowColor = playing ? 'rgba(255, 196, 107, 0.75)' : 'transparent';
    ctx.shadowBlur = playing ? 12 : 0;
    ctx.lineJoin = 'round';
    ctx.stroke();

    if (playing) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 230, 180, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  private async captureVisualFrame(): Promise<void> {
    try {
      // Re-render synchronously inside the click gesture so the framebuffer is fresh.
      this.visual.update(0, this.lastTimestamp / 1000);
      this.visualPipeline.pipeline.render();
      const blob = await new Promise<Blob | null>((resolve) => this.canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Canvas returned no image data');
      const preset = VISUAL_PRESETS[this.visualPresetIndex];
      const a = document.createElement('a');
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = `eden-hydra-${preset.id}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      this.showToast('Frame captured → PNG');
    } catch (err) {
      console.warn('[EDEN] capture failed', err);
      this.showToast('Could not capture the frame in this browser.');
    }
  }

  // ============================================================== quality / resize

  private cycleQuality(): void {
    this.qualityIndex = (this.qualityIndex + 1) % QUALITIES.length;
    try {
      localStorage.setItem('eden_hydra_quality_v7', QUALITIES[this.qualityIndex].id);
    } catch {
      /* ignore */
    }
    this.applyQuality();
    this.qualityLabelUpdate();
    this.showToast(`Render quality → ${QUALITIES[this.qualityIndex].label}`);
  }

  private qualityLabelUpdate(): void {
    byId('quality-label').textContent = QUALITIES[this.qualityIndex].label;
    byId('btn-quality').setAttribute('aria-label', `Render quality: ${QUALITIES[this.qualityIndex].label}. Click to cycle.`);
  }

  private applyQuality(): void {
    const q = QUALITIES[this.qualityIndex];
    const ratio = q.ratio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  private resize(): void {
    if (!this.renderer) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.applyQuality();
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.orbital.setViewport(aspect);
    this.visual.setViewport(aspect);
    this.planet.camera.aspect = aspect;
    this.planet.camera.updateProjectionMatrix();
    if (this.overlayRuntime === 'original' && this.originalBridge) {
      const stage = byId('original-stage');
      try {
        this.originalBridge.resize?.(stage.clientWidth, stage.clientHeight, Math.min(window.devicePixelRatio || 1, 2));
      } catch {
        /* the original runtime may be between worlds */
      }
    }
  }

  // ============================================================== frame loop + HUD

  private updateHudNow(): void {
    const t = this.planet.getTelemetry();
    const card = CARDINALS[Math.round(t.headingDeg / 45) % 8];
    byId('exp-heading').textContent = `${card} · ${String(Math.round(t.headingDeg) % 360).padStart(3, '0')}°`;
    byId('exp-tel-alt').textContent = `${t.alt.toFixed(1)} m`;
    byId('exp-tel-speed').textContent = `${t.speed.toFixed(1)} m/s`;
    byId('exp-tel-biome').textContent = t.biome;
    byId('exp-tel-world').textContent = t.world;
    byId('exp-tel-time').textContent = t.timeLabel;
  }

  private updateExplorerHud(dt: number): void {
    this.hudAccum += dt;
    if (this.hudAccum < 0.07) return;
    this.hudAccum = 0;
    this.updateHudNow();
    const near = this.planet.isNearGate();
    byId('exp-gate-prompt').classList.toggle('hidden', !near);
  }

  private frame(timestamp: number): void {
    if (!this.ready) return;
    if (this.overlayRuntime !== 'none') {
      this.lastTimestamp = timestamp;
      return;
    }
    if (this.lastTimestamp === 0) this.lastTimestamp = timestamp;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(0.05, Math.max(0.0001, rawDt));
    const time = timestamp / 1000;

    // Smoothed FPS chip: ignores shader-compile hitches longer than 220 ms and
    // waits out the first ~1.2 s warm-up so it never flashes a 2 fps compile stall.
    this.fpsWarmup += rawDt;
    const sampleMs = Math.min(rawDt * 1000, 220);
    this.fpsEmaMs += (sampleMs - this.fpsEmaMs) * 0.09;
    this.fpsAccum += rawDt;
    if (this.fpsWarmup > 1.2 && this.fpsAccum >= 0.4) {
      byId('fps-value').textContent = String(Math.max(1, Math.round(1000 / this.fpsEmaMs)));
      this.fpsAccum = 0;
    }

    const audioLevel = this.synth ? this.synth.updateLevel(dt) : 0;

    switch (this.mode) {
      case 'home':
      case 'atlas': {
        this.orbital.setAudioLevel(0);
        this.orbital.update(dt, time);
        this.orbitalPipeline.pipeline.render();
        break;
      }
      case 'synth': {
        this.orbital.setAudioLevel(audioLevel);
        this.orbital.update(dt, time);
        this.orbitalPipeline.pipeline.render();
        this.scopeAccum += dt;
        if (this.scopeAccum > 0.033) {
          this.scopeAccum = 0;
          this.drawScope();
        }
        break;
      }
      case 'visuals': {
        this.visual.setAudioLevel(this.synth.isPlaying ? audioLevel : 0);
        this.visual.update(dt, time);
        this.visualPipeline.pipeline.render();
        break;
      }
      case 'explorer': {
        this.planet.updateExplorer(dt, time, this.getExplorerInput());
        this.updateExplorerHud(dt);
        this.planetPipeline.pipeline.render();
        break;
      }
      case 'cinema': {
        this.planet.updateCinema(dt, time, this.cinemaShot, this.cinemaPaused);
        this.planetPipeline.pipeline.render();
        break;
      }
      default:
        break;
    }
  }

  // ============================================================== Full Studio + original v6.3 worlds

  private getClassicEntry(id: string): ClassicEntry {
    return CLASSIC_ENTRIES.find((entry) => entry.id === id) ?? CLASSIC_ENTRIES[0];
  }

  private openClassic(entryId = 'full-studio'): void {
    const entry = this.getClassicEntry(CLASSIC_ID_SET.has(entryId) ? entryId : 'full-studio');
    this.stopSynthIfPlaying();
    this.releasePointerLock();
    this.closeAtlasDetail(false);
    this.overlayRuntime = 'classic';
    this.classicEntryId = entry.id;
    if (this.mode !== 'classic') this.enterScreen('classic');
    this.refreshClassicUi(entry);
    this.loadClassicFrame(entry);
    this.setHash(`classic/${entry.id}`);
  }

  private refreshClassicUi(entry: ClassicEntry): void {
    byId('classic-note').textContent = entry.note;
    byId('classic-loading-title').textContent = `Launching ${entry.label}…`;
    byId('classic-loading-note').textContent = 'Loading the lossless v6.3 compatibility runtime with the complete toolkit.';
    document.querySelectorAll<HTMLButtonElement>('.classic-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.classic === entry.id);
    });
  }

  private loadClassicFrame(entry: ClassicEntry): void {
    const frame = byId<HTMLIFrameElement>('classic-frame');
    const loading = byId('classic-loading');
    loading.classList.remove('hidden');
    const token = ++this.classicLoadToken;
    const url = new URL('legacy/index.html', document.baseURI);
    url.searchParams.set('classic', entry.id);
    url.searchParams.set('t', String(Date.now()));
    frame.onload = () => {
      void this.pickClassicMode(frame, entry, token);
    };
    frame.src = url.href;
  }

  /** Boot the embedded v6.3 app and activate the requested original module. */
  private async pickClassicMode(frame: HTMLIFrameElement, entry: ClassicEntry, token: number): Promise<void> {
    const started = Date.now();
    let clicked = false;
    while (Date.now() - started < 20000 && token === this.classicLoadToken && this.mode === 'classic') {
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        /* about:blank during navigation */
      }
      const card = doc?.getElementById(`launch-mode-${entry.mode}`) as HTMLElement | null;
      if (card) {
        card.click();
        clicked = true;
        break;
      }
      await sleep(120);
    }
    if (token !== this.classicLoadToken || this.mode !== 'classic') return;
    if (clicked) {
      // Let the original boot veil finish, then reveal the live classic module.
      for (let i = 0; i < 150 && token === this.classicLoadToken; i++) {
        let booted = false;
        try {
          booted = !!frame.contentDocument?.getElementById('boot-veil')?.classList.contains('boot-done');
        } catch {
          /* navigating */
        }
        if (booted) break;
        await sleep(100);
      }
      if (token === this.classicLoadToken) {
        byId('classic-loading').classList.add('hidden');
        try {
          frame.focus();
        } catch {
          /* focus is optional */
        }
      }
    } else {
      byId('classic-loading-title').textContent = 'The classic studio took too long to answer.';
      byId('classic-loading-note').textContent = 'Use “Open in new tab” above to open the v6.3 runtime directly.';
    }
  }

  private stopClassicRuntime(): void {
    this.classicLoadToken++;
    if (this.overlayRuntime === 'classic') this.overlayRuntime = 'none';
    const frame = byId<HTMLIFrameElement>('classic-frame');
    frame.onload = null;
    try {
      frame.src = 'about:blank';
    } catch {
      /* navigation can be refused mid-unload */
    }
    byId('classic-loading').classList.remove('hidden');
    this.lastTimestamp = 0;
  }

  private async openOriginalWorld(world: AtlasWorld): Promise<void> {
    if (this.overlayRuntime === 'classic') this.stopClassicRuntime();
    if (this.overlayRuntime === 'original') this.closeOriginalWorld();
    this.stopSynthIfPlaying();
    this.releasePointerLock();
    const token = ++this.originalToken;
    this.overlayRuntime = 'original';
    this.originalWorld = world;
    this.originalBridge = null;
    this.lastTimestamp = 0;

    const overlay = byId('original-overlay');
    overlay.classList.remove('hidden');
    byId('original-title').textContent = `${world.name} — original v6.3 world`;
    const stage = byId('original-stage');
    stage.querySelectorAll('iframe.original-frame').forEach((el) => el.remove());
    const loading = byId('original-loading');
    loading.classList.remove('hidden');
    byId('original-loading-title').textContent = `Loading ${world.name}…`;
    byId('original-loading-note').textContent = 'Starting the handcrafted v6.3 Three.js world. Click the world for mouse-look; Esc releases it.';

    const iframe = document.createElement('iframe');
    iframe.className = 'original-frame';
    iframe.title = `${world.name} — original v6.3 world`;
    iframe.allow = 'fullscreen; autoplay; microphone; midi; gamepad; xr-spatial-tracking';
    iframe.setAttribute('allowfullscreen', '');
    iframe.addEventListener(
      'load',
      () => {
        void this.startOriginalWorld(iframe, world, token);
      },
      { once: true },
    );
    iframe.src = new URL('legacy/portals/embed.html', document.baseURI).href;
    stage.appendChild(iframe);
  }

  private async startOriginalWorld(iframe: HTMLIFrameElement, world: AtlasWorld, token: number): Promise<void> {
    if (token !== this.originalToken || this.overlayRuntime !== 'original') return;
    const started = Date.now();
    let bridge: any = null;
    while (Date.now() - started < 20000 && token === this.originalToken) {
      try {
        bridge = (iframe.contentWindow as any)?.__portalsBridge ?? null;
      } catch {
        bridge = null;
      }
      if (bridge) break;
      await sleep(100);
    }
    if (token !== this.originalToken) return;
    if (!bridge) {
      byId('original-loading-title').textContent = 'The original runtime did not answer.';
      byId('original-loading-note').textContent = 'Open the v6.3 legacy site directly from the launcher footer and try again.';
      return;
    }
    const stage = byId('original-stage');
    try {
      byId('original-loading-note').textContent = 'Building terrain, portals and voxel physics…';
      await bridge.start({
        worldId: world.id,
        width: Math.max(320, stage.clientWidth),
        height: Math.max(240, stage.clientHeight),
        quality: 'auto',
      });
      if (token !== this.originalToken) {
        try {
          bridge.dispose?.();
        } catch {
          /* already stopped */
        }
        return;
      }
      this.originalBridge = bridge;
      bridge.setActive?.(true);
      byId('original-loading').classList.add('hidden');
      try {
        iframe.focus();
      } catch {
        /* focus is optional */
      }
    } catch (err) {
      console.warn('[EDEN] Original world failed to start', err);
      if (token === this.originalToken) {
        byId('original-loading-title').textContent = 'Could not start the original world.';
        byId('original-loading-note').textContent = err instanceof Error ? err.message : String(err);
      }
    }
  }

  private closeOriginalWorld(): void {
    this.originalToken++;
    try {
      this.originalBridge?.dispose?.();
    } catch {
      /* the runtime may already be disposed */
    }
    this.originalBridge = null;
    this.originalWorld = null;
    byId('original-overlay').classList.add('hidden');
    byId('original-stage')
      .querySelectorAll('iframe.original-frame')
      .forEach((el) => {
        try {
          (el as HTMLIFrameElement).src = 'about:blank';
        } catch {
          /* ignore */
        }
        el.remove();
      });
    byId('original-loading').classList.remove('hidden');
    if (this.overlayRuntime === 'original') this.overlayRuntime = 'none';
    this.lastTimestamp = 0;
  }

  // ============================================================== misc UI

  private showToast(message: string): void {
    const toast = byId('toast');
    toast.textContent = message;
    toast.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      toast.classList.remove('show');
      this.toastTimer = null;
    }, 2300);
  }
}

async function start(): Promise<void> {
  try {
    const app = new EdenApp();
    (window as unknown as { __EDEN__?: EdenApp }).__EDEN__ = app;
    await app.init();
  } catch (err) {
    console.error('[EDEN] fatal initialization error', err);
    const fatal = document.getElementById('fatal-error');
    const msg = document.getElementById('fatal-message');
    if (fatal && msg) {
      msg.textContent = err instanceof Error ? err.message : String(err);
      fatal.classList.remove('hidden');
    }
    const boot = document.getElementById('boot-screen');
    boot?.classList.add('is-done');
  }
}

void start();

void THREE;
void wrap01;
