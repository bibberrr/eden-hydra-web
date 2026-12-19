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
import { NativeVJ, VJ_PRESETS, VJ_FX } from './core/NativeVJ';
import { NativeCodeLab, type NativeCodeHost } from './core/NativeCodeLab';
import { SynthEngine, SYNTH_MODES, SYNTH_PATCHES, type SynthModeId } from './audio/SynthEngine';
import {
  NativeModularSynth,
  MODULAR_LAYERS,
  MODULAR_MACROS,
  MODULAR_LAYER_IDS,
  MODULAR_SNAPSHOT_COUNT,
  type ModularLayerId,
  type ModularModeId,
} from './audio/NativeModularSynth';
import { EDEN_WORLD, makeTheme, type WorldTheme } from './core/themes';
import { NativeVoxelSystem } from './core/NativeVoxel';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  loadAtlas,
  searchText,
  thumbUrl,
  type AtlasWorld,
  type PortalManifest,
} from './data/atlas';

type Mode = 'boot' | 'home' | 'explorer' | 'atlas' | 'visuals' | 'synth' | 'cinema';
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
  cinema: 'CINEMA 3D',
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
};

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const NATIVE_TOOLS: Array<{ name: string; hint: string }> = [
  { name: 'Hands', hint: 'Open hands — observe Planet Eden. Walk, jump and use the gate.' },
  { name: 'Energy Orb', hint: 'Left-click to throw a glowing physics orb.' },
  { name: 'Wrist Grapple', hint: 'Left-click a surface to pull yourself to the anchor.' },
  { name: 'Holo-Scanner', hint: 'Left-click to ping the biome, world seed and surface distance.' },
  { name: 'Crystal Builder', hint: 'Left-click the ground to grow a native TSL crystal cluster.' },
  { name: 'Visor', hint: 'Left-click to toggle the native spectral visor overlay.' },
  { name: 'Portal Gun', hint: 'Q cycles six modes · left-click fires · right-click clears twin portals.' },
  { name: 'Voxel Multi-Tool', hint: 'Left-click builds · right-click removes · Ctrl+Z undo · [ / ] changes material.' },
];

const PORTAL_GUN_MODES = ['DIMENSION HOP', 'PLANET CLASH', 'PORTAL × PORTAL', 'TWIN A↔B', 'REALITY ANOMALY', 'CITADEL CLUSTER'];

interface NativeToolOrb {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  radius: number;
}

interface NativePortalRing {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  pair: 0 | 1 | 2;
  life: number;
}

interface VjMidiEvent {
  data?: Uint8Array | null;
}

interface VjMidiInputLike {
  onmidimessage: ((event: VjMidiEvent) => void) | null;
}

interface VjMidiAccessLike {
  inputs: { forEach: (callback: (input: VjMidiInputLike) => void) => void };
}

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
  private vj!: NativeVJ;
  private synth!: SynthEngine;
  private modular!: NativeModularSynth;

  private orbitalPipeline!: { pipeline: THREE.RenderPipeline; bloomPass: any };
  private planetPipeline!: { pipeline: THREE.RenderPipeline; bloomPass: any };
  private visualPipeline!: { pipeline: THREE.RenderPipeline; bloomPass: any };
  private vjPipeline!: { pipeline: THREE.RenderPipeline; bloomPass: any };

  private manifest: PortalManifest | null = null;
  private worldById = new Map<string, AtlasWorld>();
  private atlasBuilt = false;
  private portalCards: Array<{ world: AtlasWorld; el: HTMLButtonElement; haystack: string }> = [];
  private atlasCategory = 'all';
  private atlasQuery = '';
  private detailWorld: AtlasWorld | null = null;

  private mode: Mode = 'boot';
  private studioPaletteOpen = false;
  private codeLab!: NativeCodeLab;
  private codeLabOpen = false;
  private codeLabSlot = 0;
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
  private cinemaRingMode = false;
  private cinemaPip = false;
  private visualPresetIndex = 0;
  private vjActive = false;
  private vjAutopilot = false;
  private vjAutoClock = 0;
  private vjAutoStep = 0;
  private vjMidiAccess: VjMidiAccessLike | null = null;
  private vjMicStream: MediaStream | null = null;
  private vjMicCtx: AudioContext | null = null;
  private vjMicAnalyser: AnalyserNode | null = null;
  private vjMicData: Uint8Array<ArrayBuffer> | null = null;
  private modularActive = false;
  private synthPatchIndex = 0;

  // v8 native exosuit tools — rebuilt on the shared WebGPU stage.
  private readonly toolGroup = new THREE.Group();
  private nativeTool = 0;
  private portalGunMode = 0;
  private visorOn = false;
  private nativeOrbs: NativeToolOrb[] = [];
  private nativeCrystals: THREE.Mesh[] = [];
  private nativePortalRings: NativePortalRing[] = [];
  private grappleTether: THREE.Mesh | null = null;
  private grappleAnchor = new THREE.Vector3();
  private grappleTimer = 0;
  private portalCooldown = 0;
  private voxelSystem: NativeVoxelSystem | null = null;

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
    this.planet.scene.add(this.toolGroup);
    this.voxelSystem = new NativeVoxelSystem({ voxelSize: 0.55, maxVoxels: 4096, color: 8, brush: 1 });
    this.toolGroup.add(this.voxelSystem.group);
    this.currentWorld = EDEN_WORLD;
    this.currentTheme = this.planet.getTheme();

    this.setBoot(62, 'FORGING THE VISUAL INSTRUMENT…');
    await nextFrame();
    this.visual = new VisualLab();
    this.vj = new NativeVJ();
    this.synth = new SynthEngine();
    this.synth.onPlayingChange = (playing) => this.handleSynthPlayingChange(playing);
    this.synth.setBpm(72);
    this.synth.setVolume(0.55);
    this.modular = new NativeModularSynth();
    this.modular.onPlayingChange = (playing) => this.handleModularPlayingChange(playing);
    this.codeLab = new NativeCodeLab(this.makeCodeLabHost());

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
    this.vjPipeline = this.makePipeline(this.vj.scene, this.vj.camera, 0.32, 0.5, 0.8);

    this.buildUi();
    this.bindEvents();
    this.buildCodeLabUi();
    this.buildModularUi();
    this.applyInitialSliderFills();
    this.resize();
    this.applyBackendUi();
    this.qualityLabelUpdate();
    this.app.dataset.visor = 'off';
    this.app.dataset.visualMode = 'lab';
    this.refreshNativeToolUi();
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
    byId('cinema-caption').textContent = this.cinemaRingMode
      ? 'RING CAM // TSL RING SYSTEM + ECLIPSE PASS · 35mm'
      : CINEMA_CAPTIONS[this.cinemaShot];
    byId('cinema-shots')
      .querySelectorAll<HTMLButtonElement>('.chip')
      .forEach((b) => b.classList.toggle('active', !this.cinemaRingMode && b.dataset.shot === this.cinemaShot));
    const pause = byId<HTMLButtonElement>('cinema-pause');
    pause.textContent = this.cinemaPaused ? 'Resume' : 'Pause';
    pause.setAttribute('aria-pressed', String(this.cinemaPaused));
    const ring = byId<HTMLButtonElement>('cinema-ring');
    ring.setAttribute('aria-pressed', String(this.cinemaRingMode));
    ring.classList.toggle('active', this.cinemaRingMode);
    const pip = byId<HTMLButtonElement>('cinema-pip-toggle');
    pip.setAttribute('aria-pressed', String(this.cinemaPip));
    pip.classList.toggle('active', this.cinemaPip);
    byId('cinema-pip-wrap').classList.toggle('hidden', !this.cinemaPip);
  }

  private drawCinemaPip(): void {
    const pip = byId<HTMLCanvasElement>('cinema-pip');
    const ctx = pip.getContext('2d');
    if (!ctx) return;
    const sw = this.canvas.width;
    const sh = this.canvas.height;
    const cropW = Math.max(1, Math.min(sw, Math.floor(sh * 1.02)));
    const cropH = Math.max(1, Math.min(sh, Math.floor(cropW * (9 / 16))));
    const sx = Math.max(0, Math.floor(sw * 0.56 - cropW * 0.5));
    const sy = Math.max(0, Math.floor(sh * 0.2));
    try {
      ctx.drawImage(this.canvas, sx, sy, cropW, cropH, 0, 0, pip.width, pip.height);
    } catch {
      /* a backend may not expose a readable canvas this frame */
    }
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
    byId('btn-studio').addEventListener('click', () => this.openStudioPalette());
    byId('studio-close').addEventListener('click', () => this.closeStudioPalette());
    byId('studio-palette').addEventListener('click', (e) => {
      if (e.target === byId('studio-palette')) this.closeStudioPalette();
    });
    byId('studio-actions').addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLElement>('[data-studio-action]');
      if (action?.dataset.studioAction) this.runStudioAction(action.dataset.studioAction);
    });
    byId('code-lab-close').addEventListener('click', () => this.closeNativeCodeLab());
    byId('code-lab').addEventListener('click', (e) => {
      if (e.target === byId('code-lab')) this.closeNativeCodeLab();
    });
    byId('code-run').addEventListener('click', () => this.runNativeCodeLab());
    byId('code-save').addEventListener('click', () => this.saveNativeCodeSlot());
    byId('code-export').addEventListener('click', () => {
      const json = this.codeLab.serialize();
      void navigator.clipboard?.writeText(json).then(
        () => this.showToast('Code Lab JSON copied to clipboard.'),
        () => this.showToast('Clipboard unavailable — select the code and copy manually.'),
      );
    });
    byId('code-examples').addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('.code-example');
      if (!button || button.dataset.example === undefined) return;
      const example = this.codeLab.getExamples()[Number(button.dataset.example)];
      if (example) {
        byId<HTMLTextAreaElement>('code-source').value = example.source;
        byId<HTMLTextAreaElement>('code-source').focus();
        byId('code-run-summary').textContent = example.name.toUpperCase();
      }
    });
    byId('code-reference').addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('.code-ref');
      if (!item?.dataset.signature) return;
      const area = byId<HTMLTextAreaElement>('code-source');
      area.value = `${area.value.trimEnd()}\n${item.dataset.signature}\n`;
      area.focus();
      area.setSelectionRange(area.value.length, area.value.length);
    });
    byId('code-slots').addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('.code-slot');
      if (!button || button.dataset.slot === undefined) return;
      this.codeLabSlot = Number(button.dataset.slot);
      byId<HTMLTextAreaElement>('code-source').value = this.codeLab.loadSlot(this.codeLabSlot);
      this.refreshCodeLabSlots();
      byId('code-run-summary').textContent = `SLOT ${this.codeLabSlot + 1} LOADED`;
    });

    byId('exp-enter-btn').addEventListener('click', () => this.requestExplorerLock());
    byId('exp-atlas-btn').addEventListener('click', () => this.openAtlas());
    byId('exp-vr-btn').addEventListener('click', () => void this.enterNativeXR('immersive-vr'));
    byId('exp-ar-btn').addEventListener('click', () => void this.enterNativeXR('immersive-ar'));
    byId('tool-slots').addEventListener('click', (e) => {
      const slot = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]');
      if (slot?.dataset.tool) this.selectNativeTool(Number(slot.dataset.tool));
    });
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
    byId('vj-toggle').addEventListener('click', () => this.setVjActive(!this.vjActive));
    for (const [id, deck, dir] of [
      ['vj-a-prev', 'A', -1],
      ['vj-a-next', 'A', 1],
      ['vj-b-prev', 'B', -1],
      ['vj-b-next', 'B', 1],
    ] as const) {
      byId(id).addEventListener('click', () => {
        this.vj.cycleDeckPreset(deck, dir);
        this.refreshVjUi();
      });
    }
    const vjCrossfade = byId<HTMLInputElement>('vj-crossfade');
    vjCrossfade.addEventListener('input', () => {
      this.updateRangeFill(vjCrossfade);
      const v = Number(vjCrossfade.value) / 100;
      this.vj.setCrossfade(v);
      byId('vj-crossfade-out').textContent = `${Math.round(v * 100)}%`;
    });
    const vjSpeed = byId<HTMLInputElement>('vj-speed');
    vjSpeed.addEventListener('input', () => {
      this.updateRangeFill(vjSpeed);
      this.vj.setSpeed(0.15 + (Number(vjSpeed.value) / 100) * 3.85);
      byId('vj-speed-out').textContent = vjSpeed.value;
    });
    const vjHue = byId<HTMLInputElement>('vj-hue');
    vjHue.addEventListener('input', () => {
      this.updateRangeFill(vjHue);
      this.vj.setHue(Number(vjHue.value));
      byId('vj-hue-out').textContent = `${vjHue.value}°`;
    });
    byId('vj-fx').addEventListener('click', (e) => {
      const pad = (e.target as HTMLElement).closest<HTMLButtonElement>('.vj-fx');
      if (pad?.dataset.fx === undefined) return;
      this.pulseVjFx(Number(pad.dataset.fx), pad);
    });
    byId('vj-autopilot').addEventListener('click', () => {
      this.vjAutopilot = !this.vjAutopilot;
      this.vjAutoClock = 0;
      this.refreshVjPerformanceUi();
      this.showToast(this.vjAutopilot ? 'VJ auto-pilot online — decks and FX will evolve.' : 'VJ auto-pilot off.');
    });
    byId('vj-midi').addEventListener('click', () => void this.toggleVjMidi());
    byId('vj-mic').addEventListener('click', () => void this.toggleVjMic());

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
      this.cinemaRingMode = false;
      this.planet.setCinemaShot(this.cinemaShot);
      this.refreshCinemaUi();
    });
    byId('cinema-pause').addEventListener('click', () => {
      this.cinemaPaused = !this.cinemaPaused;
      this.refreshCinemaUi();
    });
    byId('cinema-ring').addEventListener('click', () => {
      this.cinemaRingMode = !this.cinemaRingMode;
      this.orbital.setTheme(this.currentTheme);
      this.refreshCinemaUi();
      this.showToast(this.cinemaRingMode ? 'Cinema 3D → native TSL Ring Eclipse camera.' : 'Cinema 3D → surface camera shots.');
    });
    byId('cinema-pip-toggle').addEventListener('click', () => {
      this.cinemaPip = !this.cinemaPip;
      this.refreshCinemaUi();
      this.showToast(this.cinemaPip ? 'Cinema 3D → native PiP cam feed on.' : 'Cinema 3D → PiP cam off.');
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
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.mode !== 'explorer' || document.pointerLockElement !== this.canvas) return;
      if (byId('exp-start').classList.contains('hidden') && (e.button === 0 || e.button === 2)) {
        this.fireNativeTool(e.button === 2);
      }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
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
      if (this.voxelSystem && this.nativeTool === 7 && (document.pointerLockElement === this.canvas || this.draggingLook)) {
        const hit = this.rayToGround(60);
        if (hit) this.voxelSystem.updateHover(this.planet.camera.position.clone(), this.cameraForward(), hit.y);
        else this.voxelSystem.clearHover();
      }
    } else if (this.mode === 'visuals') {
      if (this.vjActive) this.vj.setPointer(nx, ny);
      else this.visual.setPointer(nx, ny);
    } else if (this.mode === 'home' || this.mode === 'atlas' || this.mode === 'synth') {
      this.orbital.setPointer(nx, ny);
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.ready) return;
    if (this.codeLabOpen) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.closeNativeCodeLab();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
      e.preventDefault();
      this.toggleStudioPalette();
      return;
    }
    if (this.studioPaletteOpen) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.closeStudioPalette();
      }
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

    if (this.mode === 'explorer' && ctrl) {
      const voxel = this.voxelSystem as any;
      if (e.code === 'KeyZ') {
        e.preventDefault();
        const ok = e.shiftKey ? voxel?.redo?.() : voxel?.undo?.();
        this.refreshVoxelReadout();
        this.showToast(ok ? 'Voxel history replayed.' : 'No voxel history to replay.');
      } else if (e.code === 'KeyY') {
        const ok = voxel?.redo?.();
        this.refreshVoxelReadout();
        this.showToast(ok ? 'Voxel redo.' : 'No voxel redo available.');
      }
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
      if (!e.repeat && e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (n >= 1 && n <= NATIVE_TOOLS.length) {
          this.selectNativeTool(n - 1);
          return;
        }
      }
      if (!e.repeat && e.code === 'KeyQ') {
        this.cyclePortalGunMode();
        return;
      }
      if (!e.repeat && e.code === 'KeyL') {
        this.toggleNativeVisor();
        return;
      }
      if (!e.repeat && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {
        if (this.voxelSystem) {
          this.voxelSystem.setColor(this.voxelSystem.color + (e.code === 'BracketRight' ? 1 : -1));
        }
        this.refreshVoxelReadout();
        this.showToast('Voxel material cycled.');
      }
    } else if (this.mode === 'visuals') {
      if (e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (this.vjActive) {
          if (n >= 1 && n <= VJ_FX.length) this.pulseVjFx(n - 1);
        } else if (n >= 1 && n <= VISUAL_PRESETS.length) {
          this.selectVisualPreset(n - 1);
        }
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
    for (const id of ['screen-home', 'screen-explorer', 'screen-atlas', 'screen-visuals', 'screen-synth', 'screen-cinema']) {
      byId(id).classList.add('hidden');
    }
  }

  private stopSynthIfPlaying(): void {
    if (this.synth?.isPlaying) this.synth.stop();
  }

  private enterScreen(mode: Exclude<Mode, 'boot'>): void {
    const prev = this.mode;
    if ((prev === 'synth' || prev === 'visuals') && mode !== prev) this.stopSynthIfPlaying();
    if (prev === 'synth' && mode !== 'synth' && this.modular.isPlaying) this.modular.stop();
    if (prev === 'explorer' && mode !== 'explorer') this.releasePointerLock();
    this.mode = mode;
    this.app.dataset.mode = mode;
    this.hideScreens();
    byId(SCREEN_IDS[mode]).classList.remove('hidden');
    byId('top-context').textContent = MODE_LABELS[mode] ?? '';
    if (mode === 'explorer') this.refreshNativeToolUi();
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
    else this.goHome();
  }

  private goHome(): void {
    this.closeStudioPalette();
    this.closeAtlasDetail(false);
    this.stopSynthIfPlaying();
    if (this.modular.isPlaying) this.modular.stop();
    if (this.vjMicStream) this.stopVjMic();
    this.clearNativeToolEffects();
    this.releasePointerLock();
    this.enterScreen('home');
    this.orbital.setAudioLevel(0);
    this.orbital.setTheme(makeTheme(EDEN_WORLD));
    this.app.dataset.pointerLocked = 'false';
    byId('exp-start').classList.remove('hidden');
    this.refreshHomeStatus();
    this.setHash('');
  }

  private buildModularUi(): void {
    const grid = byId('mod-grid');
    grid.replaceChildren();
    for (const layer of MODULAR_LAYERS) {
      const row = document.createElement('div');
      row.className = 'mod-row';
      row.dataset.layer = layer.id;
      const title = document.createElement('strong');
      title.textContent = layer.name;
      const mute = document.createElement('button');
      mute.type = 'button';
      mute.className = 'mod-mini mod-mute';
      mute.dataset.modMute = layer.id;
      mute.textContent = 'M';
      mute.title = `Mute ${layer.name}`;
      const solo = document.createElement('button');
      solo.type = 'button';
      solo.className = 'mod-mini mod-solo';
      solo.dataset.modSolo = layer.id;
      solo.textContent = 'S';
      solo.title = `Solo ${layer.name}`;
      row.append(title, mute, solo);
      for (let step = 0; step < 16; step++) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mod-step';
        button.dataset.modLayer = layer.id;
        button.dataset.modStep = String(step);
        button.textContent = String(step + 1).padStart(2, '0');
        button.title = `${layer.name} · step ${step + 1}`;
        row.appendChild(button);
      }
      const gain = document.createElement('input');
      gain.type = 'range';
      gain.className = 'mod-gain';
      gain.min = '0';
      gain.max = '100';
      gain.value = String(Math.round(this.modular.getGain(layer.id) * 100));
      gain.dataset.modGain = layer.id;
      gain.title = `${layer.name} gain`;
      row.appendChild(gain);
      grid.appendChild(row);
    }
    grid.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const step = target.closest<HTMLButtonElement>('.mod-step');
      if (step?.dataset.modLayer) {
        const layer = step.dataset.modLayer as ModularLayerId;
        const on = this.modular.toggleStep(layer, Number(step.dataset.modStep));
        step.classList.toggle('on', on);
        return;
      }
      const mute = target.closest<HTMLButtonElement>('.mod-mute');
      if (mute?.dataset.modMute) {
        const layer = mute.dataset.modMute as ModularLayerId;
        this.modular.setMuted(layer, !this.modular.isMuted(layer));
        this.refreshModularUi();
        return;
      }
      const solo = target.closest<HTMLButtonElement>('.mod-solo');
      if (solo?.dataset.modSolo) {
        const layer = solo.dataset.modSolo as ModularLayerId;
        this.modular.setSolo(this.modular.getSolo() === layer ? null : layer);
        this.refreshModularUi();
      }
    });
    grid.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      if (target.classList.contains('mod-gain') && target.dataset.modGain) {
        this.modular.setGain(target.dataset.modGain as ModularLayerId, Number(target.value) / 100);
      }
    });

    const macros = byId('mod-macros');
    macros.replaceChildren();
    for (let i = 0; i < MODULAR_MACROS.length; i++) {
      const label = document.createElement('label');
      label.className = 'mod-macro';
      const name = document.createElement('span');
      name.textContent = MODULAR_MACROS[i];
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.dataset.modMacro = String(i);
      input.value = String(Math.round(this.modular.getMacro(i) * 100));
      label.append(name, input);
      macros.appendChild(label);
    }
    macros.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.dataset.modMacro !== undefined) {
        this.modular.setMacro(Number(input.dataset.modMacro), Number(input.value) / 100);
      }
    });

    const snaps = byId('mod-snaps');
    snaps.replaceChildren();
    for (let i = 0; i < MODULAR_SNAPSHOT_COUNT; i++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mod-snap';
      button.dataset.modSnap = String(i);
      button.textContent = `S${i + 1}`;
      button.title = 'Click to load or save · Shift+click to overwrite';
      snaps.appendChild(button);
    }
    snaps.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('.mod-snap');
      if (!button || button.dataset.modSnap === undefined) return;
      const index = Number(button.dataset.modSnap);
      if (e.shiftKey || !this.modular.hasSnapshot(index)) {
        this.modular.saveSnapshot(index);
        this.showToast(`Modular snapshot ${index + 1} saved.`);
      } else {
        this.modular.loadSnapshot(index);
        this.showToast(`Modular snapshot ${index + 1} loaded.`);
      }
      this.refreshModularUi();
    });

    byId('modular-toggle').addEventListener('click', () => this.setModularActive(true));
    byId('modular-close').addEventListener('click', () => this.setModularActive(false));
    byId('mod-toggle').addEventListener('click', () => void this.toggleModularSynth());
    const bpm = byId<HTMLInputElement>('mod-bpm');
    bpm.addEventListener('input', () => {
      this.updateRangeFill(bpm);
      byId('mod-bpm-out').textContent = bpm.value;
      this.modular.setBpm(Number(bpm.value));
    });
    const scale = byId<HTMLSelectElement>('mod-scale');
    scale.addEventListener('change', () => {
      this.modular.setMode(scale.value as ModularModeId);
      this.refreshModularUi();
    });
    this.refreshModularUi();
  }

  private refreshModularUi(): void {
    const pattern = this.modular.getPattern();
    byId('mod-grid').querySelectorAll<HTMLElement>('.mod-step').forEach((button) => {
      const layer = (button.dataset.modLayer ?? 'sub') as ModularLayerId;
      const li = MODULAR_LAYER_IDS.indexOf(layer);
      const step = Number(button.dataset.modStep ?? 0);
      button.classList.toggle('on', Boolean(pattern[li]?.[step]));
    });
    byId('mod-grid').querySelectorAll<HTMLInputElement>('.mod-gain').forEach((input) => {
      if (input.dataset.modGain) input.value = String(Math.round(this.modular.getGain(input.dataset.modGain as ModularLayerId) * 100));
    });
    byId('mod-grid').querySelectorAll<HTMLElement>('.mod-mute').forEach((button) => {
      if (button.dataset.modMute) button.classList.toggle('active', this.modular.isMuted(button.dataset.modMute as ModularLayerId));
    });
    byId('mod-grid').querySelectorAll<HTMLElement>('.mod-solo').forEach((button) => {
      if (button.dataset.modSolo) button.classList.toggle('active', this.modular.getSolo() === button.dataset.modSolo);
    });
    const bpm = byId<HTMLInputElement>('mod-bpm');
    bpm.value = String(this.modular.getBpm());
    this.updateRangeFill(bpm);
    byId('mod-bpm-out').textContent = String(this.modular.getBpm());
    byId<HTMLSelectElement>('mod-scale').value = this.modular.getMode();
    byId('mod-macros').querySelectorAll<HTMLInputElement>('input').forEach((input) => {
      input.value = String(Math.round(this.modular.getMacro(Number(input.dataset.modMacro)) * 100));
    });
    byId('mod-snaps').querySelectorAll<HTMLElement>('.mod-snap').forEach((button, index) => {
      button.classList.toggle('filled', this.modular.hasSnapshot(index));
      button.textContent = `S${index + 1}${this.modular.hasSnapshot(index) ? ' ●' : ' ·'}`;
    });
    byId('mod-status').textContent = this.modular.isPlaying
      ? `PLAYING — 6 LAYERS · ${this.modular.getBpm()} BPM · ${this.modular.getMode().toUpperCase()}`
      : 'IDLE — PRESS START MODULAR';
    byId<HTMLButtonElement>('mod-toggle').textContent = this.modular.isPlaying ? '■ Stop modular' : '▶ Start modular';
    byId('mod-toggle').classList.toggle('is-playing', this.modular.isPlaying);
  }

  private setModularActive(active: boolean): void {
    if (this.modularActive === active) {
      if (active) this.refreshModularUi();
      return;
    }
    if (active && this.synth.isPlaying) this.synth.stop();
    if (!active && this.modular.isPlaying) this.modular.stop();
    this.modularActive = active;
    byId('screen-synth').classList.toggle('modular', active);
    byId('native-modular').classList.toggle('hidden', !active);
    byId('modular-toggle').textContent = active ? '← Ambient deck' : 'Open Native Modular Synth →';
    if (active) this.refreshModularUi();
    else {
      this.refreshSynthUi();
      this.updateSynthStatusLabel();
    }
  }

  private async toggleModularSynth(): Promise<void> {
    try {
      await this.modular.toggle();
    } catch (err) {
      console.warn('[EDEN] Modular synth failed to start', err);
      this.showToast('Modular audio could not start — check autoplay / audio permissions.');
    }
    this.refreshModularUi();
  }

  private handleModularPlayingChange(playing: boolean): void {
    const screen = byId('screen-synth');
    screen.classList.toggle('is-live', playing || this.synth.isPlaying);
    if (this.modularActive) {
      this.refreshModularUi();
      if (playing) this.showToast('Native Modular Synth online — 6 layers, 16 steps, 8 macros.');
    }
  }

  private makeCodeLabHost(): NativeCodeHost {
    return {
      setVisualPreset: (index) => this.selectVisualPreset(index, true),
      setVisualHue: (deg) => this.visual.setHue(deg),
      setVisualSpeed: (v01) => this.visual.setSpeed(v01),
      setVjActive: (active) => {
        if (active && this.mode !== 'visuals') this.openVisuals();
        if (this.vjActive !== active) this.setVjActive(active);
      },
      setVjDeck: (deck, index) => {
        this.vj.setDeckPreset(deck, index);
        this.refreshVjUi();
      },
      setVjCrossfade: (v) => {
        const input = byId<HTMLInputElement>('vj-crossfade');
        input.value = String(Math.round(v * 100));
        this.updateRangeFill(input);
        byId('vj-crossfade-out').textContent = `${Math.round(v * 100)}%`;
        this.vj.setCrossfade(v);
      },
      setVjHue: (deg) => {
        const input = byId<HTMLInputElement>('vj-hue');
        const shown = ((deg + 180) % 360) - 180;
        input.value = String(Math.round(shown));
        this.updateRangeFill(input);
        byId('vj-hue-out').textContent = `${Math.round(shown)}°`;
        this.vj.setHue(deg);
      },
      setVjSpeed: (v) => {
        const input = byId<HTMLInputElement>('vj-speed');
        const shown = Math.round(Math.min(100, Math.max(0, ((v - 0.15) / 3.85) * 100)));
        input.value = String(shown);
        this.updateRangeFill(input);
        byId('vj-speed-out').textContent = String(shown);
        this.vj.setSpeed(v);
      },
      pulseVjFx: (index) => this.pulseVjFx(index),
      selectTool: (index) => this.selectNativeTool(index),
      setVisor: (on) => {
        this.visorOn = on;
        this.app.dataset.visor = on ? 'on' : 'off';
        this.refreshNativeToolUi();
      },
      setPortalGunMode: (index) => {
        this.portalGunMode = index;
        this.refreshNativeToolUi();
      },
      setQuality: (id) => this.setQualityById(id),
      setSynthBpm: (bpm) => {
        const input = byId<HTMLInputElement>('synth-bpm');
        input.value = String(bpm);
        this.updateRangeFill(input);
        byId('synth-bpm-out').textContent = String(bpm);
        this.synth.setBpm(bpm);
      },
      setSynthVolume: (v01) => {
        const input = byId<HTMLInputElement>('synth-level');
        const shown = Math.round(v01 * 100);
        input.value = String(shown);
        this.updateRangeFill(input);
        byId('synth-level-out').textContent = String(shown);
        this.synth.setVolume(v01);
      },
      setSynthPatch: (index) => {
        this.synthPatchIndex = index;
        this.synth.setPatch(index);
        byId('synth-patches').querySelectorAll<HTMLButtonElement>('.patch-btn').forEach((b, i) => b.classList.toggle('active', i === index));
        this.updateSynthStatusLabel();
      },
      setSynthMode: (mode) => {
        byId<HTMLSelectElement>('synth-scale').value = mode;
        this.synth.setMode(mode);
        this.updateSynthStatusLabel();
      },
      nextWorld: () => this.openGateTravel(),
      travelWorld: (id) => {
        const world = this.worldById.get(id);
        if (!world) {
          this.showToast(`Unknown world id: ${id}`);
          return;
        }
        if (this.mode === 'explorer') void this.travelToWorld(world, { inPlace: true, fromKey: true });
        else this.openExplorer(world);
      },
      toast: (message) => this.showToast(message),
    };
  }

  private buildCodeLabUi(): void {
    const examplesHost = byId('code-examples');
    examplesHost.replaceChildren();
    this.codeLab.getExamples().forEach((example, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'code-example';
      button.dataset.example = String(index);
      button.textContent = example.name;
      examplesHost.appendChild(button);
    });
    const referenceHost = byId('code-reference');
    referenceHost.replaceChildren();
    this.codeLab.getReference().forEach((item) => {
      const row = document.createElement('div');
      row.className = 'code-ref';
      row.dataset.signature = item.signature;
      row.title = 'Click to append this command to the editor';
      const code = document.createElement('code');
      code.textContent = item.signature;
      const description = document.createElement('small');
      description.textContent = item.description;
      row.append(code, description);
      referenceHost.appendChild(row);
    });
    byId('code-source').textContent = this.codeLab.getSource() || this.codeLab.getExamples()[0]?.source || '';
    this.refreshCodeLabSlots();
  }

  private refreshCodeLabSlots(): void {
    const host = byId('code-slots');
    host.replaceChildren();
    const slots = this.codeLab.getSlots();
    for (let i = 0; i < slots.length; i++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `code-slot${i === this.codeLabSlot ? ' active' : ''}`;
      button.dataset.slot = String(i);
      button.textContent = `S${i + 1}${slots[i]?.trim() ? ' ●' : ' ·'}`;
      button.title = slots[i]?.trim() ? `Load saved slot ${i + 1}` : `Slot ${i + 1} is empty`;
      host.appendChild(button);
    }
  }

  private openNativeCodeLab(): void {
    this.closeStudioPalette();
    this.releasePointerLock();
    this.codeLabOpen = true;
    byId('code-lab').classList.remove('hidden');
    this.refreshCodeLabSlots();
    const area = byId<HTMLTextAreaElement>('code-source');
    if (!area.value.trim()) area.textContent = this.codeLab.getExamples()[0]?.source ?? '';
    area.focus();
  }

  private closeNativeCodeLab(): void {
    this.codeLabOpen = false;
    byId('code-lab').classList.add('hidden');
  }

  private renderCodeLabLog(result: ReturnType<NativeCodeLab['run']>): void {
    const host = byId('code-log');
    host.replaceChildren();
    if (result.messages.length === 0) {
      const line = document.createElement('div');
      line.className = 'code-log-line info';
      line.textContent = 'No statements yet — write a command or load an example.';
      host.appendChild(line);
      return;
    }
    for (const message of result.messages) {
      const line = document.createElement('div');
      line.className = `code-log-line ${message.level}`;
      line.textContent = `${message.level === 'error' ? '✕' : message.level === 'info' ? 'ℹ' : '✓'} ${message.line ? `L${message.line} ` : ''}${message.text}`;
      host.appendChild(line);
    }
  }

  private runNativeCodeLab(): void {
    const source = byId<HTMLTextAreaElement>('code-source').value;
    const result = this.codeLab.run(source);
    this.renderCodeLabLog(result);
    byId('code-run-summary').textContent = result.ok ? `${result.commands} COMMANDS APPLIED` : 'ERRORS — NOTHING APPLIED';
    this.showToast(result.ok ? `Native Code Lab executed ${result.commands} command${result.commands === 1 ? '' : 's'}.` : 'Code Lab compile error — patch not applied.');
  }

  private saveNativeCodeSlot(): void {
    this.codeLab.saveSlot(this.codeLabSlot, byId<HTMLTextAreaElement>('code-source').value);
    this.refreshCodeLabSlots();
    byId('code-run-summary').textContent = `SAVED SLOT ${this.codeLabSlot + 1}`;
    this.showToast(`Code Lab slot ${this.codeLabSlot + 1} saved in this browser.`);
  }

  private openStudioPalette(): void {
    this.studioPaletteOpen = true;
    byId('studio-palette').classList.remove('hidden');
    byId('studio-close').focus({ preventScroll: true });
  }

  private closeStudioPalette(): void {
    this.studioPaletteOpen = false;
    byId('studio-palette').classList.add('hidden');
  }

  private toggleStudioPalette(): void {
    if (this.studioPaletteOpen) this.closeStudioPalette();
    else this.openStudioPalette();
  }

  private runStudioAction(action: string): void {
    this.closeStudioPalette();
    switch (action) {
      case 'explorer':
        this.openExplorer(this.currentWorld);
        break;
      case 'atlas':
        this.openAtlas();
        break;
      case 'visuals':
        this.openVisuals();
        break;
      case 'vj':
        this.openVisuals();
        this.setVjActive(true);
        break;
      case 'synth':
        this.openSynth();
        break;
      case 'cinema':
        this.openCinema();
        break;
      case 'codelab':
        this.openNativeCodeLab();
        break;
      case 'quality':
        this.cycleQuality();
        break;
      default:
        break;
    }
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
    this.setVjActive(false);
    this.selectVisualPreset(this.visualPresetIndex, true);
    this.updateVisualControls();
    this.setHash('visuals');
  }

  private setVjActive(active: boolean): void {
    this.vjActive = active;
    this.app.dataset.visualMode = active ? 'vj' : 'lab';
    byId('visual-panel').classList.toggle('hidden', active);
    byId('vj-panel').classList.toggle('hidden', !active);
    byId('vj-toggle').textContent = active ? '← Back to Visual Lab' : 'Open VJ Rig — dual native TSL decks →';
    if (active) {
      byId('visual-title').textContent = 'VJ Rig';
      byId('visual-sub').textContent = 'Two native TSL decks, crossfaded in one WebGPU shader — eight performance FX pads and live synth reactivity.';
      byId('visual-reactive-label').textContent = 'NATIVE VJ — two TSL decks · 8 FX pads';
      this.vj.setViewport(window.innerWidth / Math.max(1, window.innerHeight));
      this.vj.setCrossfade(Number(byId<HTMLInputElement>('vj-crossfade').value) / 100);
      this.vj.setSpeed(0.15 + (Number(byId<HTMLInputElement>('vj-speed').value) / 100) * 3.85);
      this.vj.setHue(Number(byId<HTMLInputElement>('vj-hue').value));
      this.refreshVjUi();
      this.refreshVjPerformanceUi();
    } else {
      this.stopVjMic();
      this.refreshVisualUi();
      byId('visual-reactive-label').textContent = this.visualReactive
        ? 'Audio reactive — Planet Synth signal live'
        : 'Silent mode — pointer steered';
    }
  }

  private refreshVjUi(): void {
    const a = this.vj.getDeckPreset('A');
    const b = this.vj.getDeckPreset('B');
    byId('vj-a-label').textContent = VJ_PRESETS[a]?.toUpperCase() ?? 'PLASMA';
    byId('vj-b-label').textContent = VJ_PRESETS[b]?.toUpperCase() ?? 'TUNNEL';
    byId('vj-status').textContent = `A ${String(a + 1).padStart(2, '0')} / B ${String(b + 1).padStart(2, '0')}`;
    byId('vj-crossfade-out').textContent = `${byId<HTMLInputElement>('vj-crossfade').value}%`;
    byId('vj-speed-out').textContent = byId<HTMLInputElement>('vj-speed').value;
    byId('vj-hue-out').textContent = `${byId<HTMLInputElement>('vj-hue').value}°`;
  }

  private refreshVjPerformanceUi(): void {
    const auto = byId<HTMLButtonElement>('vj-autopilot');
    auto.setAttribute('aria-pressed', String(this.vjAutopilot));
    auto.textContent = this.vjAutopilot ? '■ AUTO-PILOT' : '▶ AUTO-PILOT';
    const midi = byId<HTMLButtonElement>('vj-midi');
    midi.setAttribute('aria-pressed', String(Boolean(this.vjMidiAccess)));
    midi.textContent = this.vjMidiAccess ? 'MIDI ON' : 'MIDI';
    const mic = byId<HTMLButtonElement>('vj-mic');
    mic.setAttribute('aria-pressed', String(Boolean(this.vjMicStream)));
    mic.textContent = this.vjMicStream ? 'MIC ON' : 'MIC IN';
  }

  private async toggleVjMidi(): Promise<void> {
    if (this.vjMidiAccess) {
      this.vjMidiAccess.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
      this.vjMidiAccess = null;
      this.refreshVjPerformanceUi();
      this.showToast('VJ MIDI input disabled.');
      return;
    }
    const midiNav = navigator as unknown as { requestMIDIAccess?: () => Promise<VjMidiAccessLike> };
    if (!midiNav.requestMIDIAccess) {
      this.showToast('Web MIDI is not supported in this browser.');
      return;
    }
    try {
      const access = await midiNav.requestMIDIAccess();
      this.vjMidiAccess = access;
      access.inputs.forEach((input) => {
        input.onmidimessage = (event) => this.handleVjMidiMessage(event);
      });
      this.refreshVjPerformanceUi();
      this.showToast('VJ MIDI input armed — notes pulse FX, CC 74 crossfades.');
    } catch (err) {
      console.warn('[EDEN] MIDI access failed', err);
      this.showToast('MIDI access was refused or no MIDI device is available.');
    }
  }

  private handleVjMidiMessage(event: VjMidiEvent): void {
    const data = event.data;
    if (!data || data.length < 2) return;
    const type = data[0] & 0xf0;
    const d1 = data[1];
    const d2 = data[2] ?? 0;
    if (type === 0x90 && d2 > 0) {
      this.pulseVjFx(d1 % 8);
      return;
    }
    if (type === 0xb0) {
      const input = byId<HTMLInputElement>('vj-crossfade');
      if (d1 === 74) {
        input.value = String(Math.round((d2 / 127) * 100));
        this.updateRangeFill(input);
        byId('vj-crossfade-out').textContent = `${input.value}%`;
        this.vj.setCrossfade(Number(input.value) / 100);
      } else if (d1 === 71) {
        const hue = byId<HTMLInputElement>('vj-hue');
        const value = Math.round((d2 / 127) * 360) - 180;
        hue.value = String(value);
        this.updateRangeFill(hue);
        byId('vj-hue-out').textContent = `${value}°`;
        this.vj.setHue(value);
      }
    }
  }

  private async toggleVjMic(): Promise<void> {
    if (this.vjMicStream) {
      this.stopVjMic();
      this.showToast('VJ microphone input off.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.showToast('Microphone input is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      await ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      this.vjMicStream = stream;
      this.vjMicCtx = ctx;
      this.vjMicAnalyser = analyser;
      this.vjMicData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.refreshVjPerformanceUi();
      this.showToast('VJ microphone live — drive the decks with the room.');
    } catch (err) {
      console.warn('[EDEN] Microphone input failed', err);
      this.showToast('Microphone could not start — permission or device unavailable.');
    }
  }

  private stopVjMic(): void {
    if (this.vjMicStream) this.vjMicStream.getTracks().forEach((track) => track.stop());
    if (this.vjMicCtx) void this.vjMicCtx.close().catch(() => undefined);
    this.vjMicStream = null;
    this.vjMicCtx = null;
    this.vjMicAnalyser = null;
    this.vjMicData = null;
    this.refreshVjPerformanceUi();
  }

  private getVjMicBands(): { bass: number; mid: number; high: number; kick: number; level: number } | null {
    const analyser = this.vjMicAnalyser;
    const data = this.vjMicData;
    if (!analyser || !data) return null;
    analyser.getByteFrequencyData(data);
    const band = (lo: number, hi: number): number => {
      let sum = 0;
      let count = 0;
      for (let i = Math.floor(data.length * lo); i < Math.max(Math.floor(data.length * lo) + 1, Math.floor(data.length * hi)); i++) {
        sum += data[i] ?? 0;
        count++;
      }
      return count > 0 ? sum / count / 255 : 0;
    };
    const bass = band(0.01, 0.12);
    const mid = band(0.12, 0.4);
    const high = band(0.4, 0.85);
    return { bass, mid, high, kick: Math.max(0, bass * 1.45 - 0.12), level: Math.min(1, (bass + mid + high) / 1.6) };
  }

  private pulseVjFx(index: number, button?: HTMLElement | null): void {
    this.vj.pulseFx(index, 1);
    const pad = button ?? byId('vj-fx').querySelector<HTMLButtonElement>(`[data-fx="${index}"]`);
    if (pad) {
      pad.classList.add('active');
      window.setTimeout(() => pad.classList.remove('active'), 190);
    }
    this.showToast(`VJ FX → ${VJ_FX[index] ?? 'pulse'}`);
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
    this.setModularActive(false);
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
    this.cinemaRingMode = false;
    this.cinemaPip = false;
    this.orbital.setTheme(this.currentTheme);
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
    this.clearNativeToolEffects();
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

  private async enterNativeXR(mode: 'immersive-vr' | 'immersive-ar'): Promise<void> {
    if (this.renderer.xr.isPresenting) {
      const session = this.renderer.xr.getSession();
      try {
        await session?.end();
      } catch {
        /* session is already ending */
      }
      return;
    }
    const xrNav = (navigator as unknown as {
      xr?: { isSessionSupported(mode: string): Promise<boolean>; requestSession(mode: string, options?: Record<string, unknown>): Promise<any> };
    }).xr;
    if (!xrNav) {
      this.showToast('WebXR is not available in this browser — use a WebXR-capable headset browser.');
      return;
    }
    try {
      if (!(await xrNav.isSessionSupported(mode))) {
        this.showToast(mode === 'immersive-vr' ? 'No immersive VR headset is available.' : 'AR passthrough is not available on this device.');
        return;
      }
      this.releasePointerLock();
      const session = await xrNav.requestSession(mode, {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
      });
      this.renderer.xr.enabled = true;
      await this.renderer.xr.setSession(session);
      session.addEventListener('end', () => {
        this.renderer.xr.enabled = false;
        this.showToast('WebXR session ended — back to desktop view.');
      });
      this.showToast(mode === 'immersive-vr' ? 'Native WebXR VR session started — 6DoF head tracking on the WebGPU stage.' : 'Native WebXR AR session started.');
    } catch (err) {
      console.warn('[EDEN] WebXR session could not start', err);
      this.showToast('WebXR could not start on this device.');
    }
  }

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

  // ============================================================== native v8 exosuit tools

  private selectNativeTool(index: number): void {
    if (!Number.isFinite(index)) return;
    this.nativeTool = ((Math.floor(index) % NATIVE_TOOLS.length) + NATIVE_TOOLS.length) % NATIVE_TOOLS.length;
    if (this.voxelSystem && this.nativeTool !== 7) this.voxelSystem.clearHover();
    this.refreshNativeToolUi();
  }

  private refreshNativeToolUi(): void {
    const def = NATIVE_TOOLS[this.nativeTool];
    if (!def) return;
    byId('tool-name').textContent = def.name;
    byId('tool-hint').textContent = def.hint;
    document.querySelectorAll<HTMLElement>('.tool-slot').forEach((button) => {
      const active = Number(button.dataset.tool) === this.nativeTool;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    let badge = 'EXOSUIT READY';
    if (this.nativeTool === 1) badge = 'PHYSICS ORB';
    else if (this.nativeTool === 2) badge = 'WRIST GRAPPLE';
    else if (this.nativeTool === 3) badge = 'BIO-SONAR SCANNER';
    else if (this.nativeTool === 4) badge = 'CRYSTAL FORGE';
    else if (this.nativeTool === 5) badge = this.visorOn ? 'VISOR ACTIVE' : 'VISOR STANDBY';
    else if (this.nativeTool === 6) badge = `PORTAL · ${PORTAL_GUN_MODES[this.portalGunMode]}`;
    else if (this.nativeTool === 7) badge = 'VOXEL MULTI-TOOL';
    byId('tool-mode').textContent = badge;
    this.app.dataset.visor = this.visorOn ? 'on' : 'off';
  }

  private cameraForward(): THREE.Vector3 {
    const dir = new THREE.Vector3();
    this.planet.camera.getWorldDirection(dir);
    return dir;
  }

  /** March the camera ray against the same heightfield that drives explorer collision. */
  private rayToGround(maxDistance = 70): THREE.Vector3 | null {
    const origin = this.planet.camera.position;
    const dir = this.cameraForward();
    const p = new THREE.Vector3();
    for (let t = 1; t <= maxDistance; t += 0.5) {
      p.copy(origin).addScaledVector(dir, t);
      if (p.y <= this.planet.heightAt(p.x, p.z) + 0.18) {
        p.y = this.planet.heightAt(p.x, p.z) + 0.06;
        return p;
      }
    }
    return null;
  }

  private disposeToolMesh(mesh: THREE.Mesh): void {
    mesh.parent?.remove(mesh);
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose?.();
  }

  private refreshVoxelReadout(): void {
    if (!this.voxelSystem) return;
    try {
      const color = this.voxelSystem.color;
      const brush = this.voxelSystem.brush;
      byId('tool-hint').textContent = `Material ${String(color + 1).padStart(2, '0')} · brush ${brush} · ${this.voxelSystem.count} native voxels · Ctrl+Z undo · [ ] material.`;
    } catch {
      /* optional readout */
    }
  }

  private fireNativeTool(secondary = false): void {
    if (this.mode !== 'explorer') return;
    switch (this.nativeTool) {
      case 0:
        this.showToast('Hands ready — the living world is the instrument.');
        break;
      case 1:
        if (!secondary) this.throwNativeOrb();
        break;
      case 2:
        if (!secondary) this.fireNativeGrapple();
        break;
      case 3:
        if (!secondary) this.pingNativeScanner();
        break;
      case 4:
        if (!secondary) this.spawnNativeCrystal();
        break;
      case 5:
        if (!secondary) this.toggleNativeVisor();
        break;
      case 6:
        this.fireNativePortalGun(secondary);
        break;
      case 7:
        this.useNativeVoxel(secondary);
        break;
      default:
        break;
    }
  }

  private throwNativeOrb(): void {
    while (this.nativeOrbs.length >= 10) {
      const old = this.nativeOrbs.shift();
      if (old) this.disposeToolMesh(old.mesh);
    }
    const dir = this.cameraForward();
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.43, 20, 14),
      new THREE.MeshStandardNodeMaterial({ color: 0x7bffe6, emissive: 0x28e2c0, emissiveIntensity: 2.4, roughness: 0.2, metalness: 0.1 }),
    );
    mesh.position.copy(this.planet.camera.position).addScaledVector(dir, 1.35).add(new THREE.Vector3(0, -0.25, 0));
    this.toolGroup.add(mesh);
    this.nativeOrbs.push({ mesh, velocity: dir.clone().multiplyScalar(25).add(new THREE.Vector3(0, 2.4, 0)), life: 12, radius: 0.43 });
    this.showToast('Energy orb launched — native physics online.');
  }

  private fireNativeGrapple(): void {
    const dir = this.cameraForward();
    const anchor = this.rayToGround(65) ?? this.planet.camera.position.clone().addScaledVector(dir, 24);
    this.grappleAnchor.copy(anchor);
    this.grappleTimer = 0.5;
    if (this.grappleTether) this.disposeToolMesh(this.grappleTether);
    const tether = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), new THREE.MeshBasicNodeMaterial({ color: 0x91ffe9 }));
    this.grappleTether = tether;
    this.toolGroup.add(tether);
    this.planet.teleportTo(anchor.x - dir.x * 3.8, anchor.z - dir.z * 3.8);
    this.showToast('Wrist grapple anchor locked — pulled to the surface.');
  }

  private pingNativeScanner(): void {
    const telemetry = this.planet.getTelemetry();
    const hit = this.rayToGround(55);
    const distance = hit ? this.planet.camera.position.distanceTo(hit).toFixed(1) : 'no surface in range';
    this.app.classList.add('scanner-pulse');
    window.setTimeout(() => this.app.classList.remove('scanner-pulse'), 520);
    this.showToast(`SCAN ✓ ${telemetry.biome} · ${telemetry.world} · ${distance}${hit ? ' m' : ''}`);
  }

  private spawnNativeCrystal(): void {
    const hit = this.rayToGround(55);
    if (!hit) {
      this.showToast('Crystal forge: aim at the ground within 55 m.');
      return;
    }
    while (this.nativeCrystals.length >= 28) {
      const old = this.nativeCrystals.shift();
      if (old) this.disposeToolMesh(old);
    }
    const palette = [0x7bffe6, 0xff8ed4, 0xffdd8a, 0x9ac5ff];
    const color = palette[Math.floor(Math.random() * palette.length)];
    for (let i = 0; i < 4; i++) {
      const height = 1.2 + Math.random() * 2.1;
      const mesh = new THREE.Mesh(
        new THREE.ConeGeometry(0.24 + Math.random() * 0.22, height, 5),
        new THREE.MeshStandardNodeMaterial({ color, emissive: color, emissiveIntensity: 1.5, roughness: 0.25, metalness: 0.15 }),
      );
      mesh.position.set(hit.x + (Math.random() - 0.5) * 1.5, hit.y + height * 0.38, hit.z + (Math.random() - 0.5) * 1.5);
      mesh.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.35);
      this.toolGroup.add(mesh);
      this.nativeCrystals.push(mesh);
    }
    this.showToast('Crystal Builder — native TSL crystal cluster grown.');
  }

  private toggleNativeVisor(): void {
    this.visorOn = !this.visorOn;
    this.app.dataset.visor = this.visorOn ? 'on' : 'off';
    this.refreshNativeToolUi();
    this.showToast(this.visorOn ? 'Visor online — spectral field visible.' : 'Visor offline.');
  }

  private spawnNativePortalRing(x: number, z: number, color: number, pair: 0 | 1 | 2, life = 120): void {
    const y = Math.max(this.planet.heightAt(x, z), this.currentTheme.waterLevel) + 1.45;
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.095, 9, 40), new THREE.MeshBasicNodeMaterial({ color }));
    mesh.position.set(x, y, z);
    mesh.lookAt(this.planet.camera.position);
    this.toolGroup.add(mesh);
    this.nativePortalRings.push({ mesh, x, z, pair, life });
  }

  private clearNativePortalRings(): void {
    for (const ring of this.nativePortalRings) this.disposeToolMesh(ring.mesh);
    this.nativePortalRings.length = 0;
  }

  private placeNativeTwinPortal(color: number): void {
    const hit = this.rayToGround(60) ?? {
      x: this.planet.camera.position.x - Math.sin(this.planet.camera.rotation.y) * 8,
      z: this.planet.camera.position.z - Math.cos(this.planet.camera.rotation.y) * 8,
      y: 0,
    };
    const existing = this.nativePortalRings.filter((r) => r.pair !== 0);
    if (existing.length >= 2) {
      existing.forEach((r) => this.disposeToolMesh(r.mesh));
      this.nativePortalRings = this.nativePortalRings.filter((r) => r.pair === 0);
    } else if (existing.length === 0) {
      this.spawnNativePortalRing(hit.x, hit.z, color, 1);
      this.showToast('Twin portal A placed — fire again to set B.');
      return;
    }
    this.spawnNativePortalRing(hit.x, hit.z, color === 0x7bffe6 ? 0xffa76b : color, 2);
    this.portalCooldown = 0.8;
    this.showToast('Twin pair linked — walk through either ring to teleport.');
  }

  private fireNativePortalGun(secondary: boolean): void {
    if (secondary) {
      this.clearNativePortalRings();
      this.showToast('Portal Gun cleared.');
      return;
    }
    const mode = this.portalGunMode;
    if (mode === 0) {
      this.openGateTravel();
      return;
    }
    if (mode === 1) {
      const world = this.pickRandomPortal(this.currentWorld.id);
      if (world) void this.travelToWorld(world, { inPlace: true, fromKey: true });
      this.showToast('Planet Clash — seeding a new biome into the live planet.');
      return;
    }
    if (mode === 2 || mode === 3) {
      this.placeNativeTwinPortal(mode === 2 ? 0x7bffe6 : 0xffd27a);
      return;
    }
    if (mode === 4) {
      this.app.classList.add('reality-anomaly');
      window.setTimeout(() => this.app.classList.remove('reality-anomaly'), 2400);
      this.showToast('Reality Anomaly — the native TSL stage is bending.');
      return;
    }
    if (mode === 5) {
      this.clearNativePortalRings();
      const cx = this.planet.camera.position.x;
      const cz = this.planet.camera.position.z;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        this.spawnNativePortalRing(cx + Math.cos(angle) * 10, cz + Math.sin(angle) * 10, i % 2 ? 0xffb44f : 0x72ffe6, 0, 9);
      }
      this.showToast('Citadel Cluster — eight native portal signatures fired.');
    }
  }

  private cyclePortalGunMode(): void {
    this.portalGunMode = (this.portalGunMode + 1) % PORTAL_GUN_MODES.length;
    this.refreshNativeToolUi();
    this.showToast(`Portal Gun → ${PORTAL_GUN_MODES[this.portalGunMode]}`);
  }

  private useNativeVoxel(secondary: boolean): void {
    if (!this.voxelSystem) {
      this.showToast('Voxel Multi-Tool is still compiling its WebGPU buffersâ€¦');
      return;
    }
    try {
      const origin = this.planet.camera.position.clone();
      const dir = this.cameraForward();
      const hit = this.rayToGround(60);
      const groundY = hit ? hit.y : origin.y - 1.73;
      const changed = secondary
        ? this.voxelSystem.removeFromRay(origin, dir, 60)
        : this.voxelSystem.placeFromRay(origin, dir, groundY);
      this.refreshVoxelReadout();
      if (changed) this.showToast(secondary ? 'Voxel removed.' : 'Native voxel placed.');
    } catch (err) {
      console.warn('[EDEN] Native voxel interaction failed', err);
    }
  }

  private updateNativeTools(dt: number, time: number): void {
    for (let i = this.nativeOrbs.length - 1; i >= 0; i--) {
      const orb = this.nativeOrbs[i];
      orb.velocity.y -= 14 * dt;
      orb.mesh.position.addScaledVector(orb.velocity, dt);
      const ground = this.planet.heightAt(orb.mesh.position.x, orb.mesh.position.z) + orb.radius;
      if (orb.mesh.position.y < ground) {
        orb.mesh.position.y = ground;
        if (orb.velocity.y < 0) orb.velocity.y *= -0.42;
        orb.velocity.x *= 0.78;
        orb.velocity.z *= 0.78;
      }
      orb.life -= dt;
      if (orb.life <= 0) {
        this.disposeToolMesh(orb.mesh);
        this.nativeOrbs.splice(i, 1);
      }
    }
    if (this.grappleTether) {
      this.grappleTimer -= dt;
      const start = this.planet.camera.position.clone().add(new THREE.Vector3(0.45, -0.35, 0));
      const end = this.grappleAnchor;
      const delta = end.clone().sub(start);
      const length = Math.max(0.01, delta.length());
      this.grappleTether.position.copy(start).add(end).multiplyScalar(0.5);
      this.grappleTether.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
      this.grappleTether.scale.set(1, length, 1);
      if (this.grappleTimer <= 0) {
        this.disposeToolMesh(this.grappleTether);
        this.grappleTether = null;
      }
    }
    for (let i = 0; i < this.nativeCrystals.length; i++) {
      this.nativeCrystals[i].rotation.y += dt * (0.25 + (i % 3) * 0.08);
    }
    this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    for (let i = this.nativePortalRings.length - 1; i >= 0; i--) {
      const ring = this.nativePortalRings[i];
      ring.mesh.lookAt(this.planet.camera.position);
      ring.mesh.scale.setScalar(1 + Math.sin(time * 3.2 + i) * 0.06);
      if (ring.pair !== 0) {
        const cam = this.planet.camera.position;
        if (this.portalCooldown <= 0 && Math.hypot(cam.x - ring.x, cam.z - ring.z) < 1.8) {
          const target = this.nativePortalRings.find((item) => item.pair !== 0 && item.pair !== ring.pair);
          if (target) {
            this.portalCooldown = 1.3;
            this.planet.teleportTo(target.x, target.z + 0.9);
            this.showToast('Twin portal jump — native portal loop complete.');
          }
        }
      } else {
        ring.life -= dt;
      }
      if (ring.life <= 0) {
        this.disposeToolMesh(ring.mesh);
        this.nativePortalRings.splice(i, 1);
      }
    }
  }

  private clearNativeToolEffects(): void {
    for (const orb of this.nativeOrbs) this.disposeToolMesh(orb.mesh);
    this.nativeOrbs.length = 0;
    for (const crystal of this.nativeCrystals) this.disposeToolMesh(crystal);
    this.nativeCrystals.length = 0;
    this.clearNativePortalRings();
    if (this.grappleTether) {
      this.disposeToolMesh(this.grappleTether);
      this.grappleTether = null;
    }
    this.portalCooldown = 0;
    this.app.classList.remove('reality-anomaly', 'scanner-pulse');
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

    const modularScope = this.modularActive || this.modular.isPlaying;
    const data = modularScope ? this.modular.getWaveform() : this.synth.getWaveform();
    const n = data.length;
    const playing = modularScope ? this.modular.isPlaying : this.synth.isPlaying || this.synth.getLevel() > 0.004;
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

  private setQualityById(id: 'balanced' | 'ultra' | 'performance'): void {
    const index = QUALITIES.findIndex((q) => q.id === id);
    if (index < 0) return;
    this.qualityIndex = index;
    try {
      localStorage.setItem('eden_hydra_quality_v7', QUALITIES[index].id);
    } catch {
      /* ignore */
    }
    this.applyQuality();
    this.qualityLabelUpdate();
    this.showToast(`Render quality → ${QUALITIES[index].label}`);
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
    this.vj.setViewport(aspect);
    this.planet.camera.aspect = aspect;
    this.planet.camera.updateProjectionMatrix();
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

    const ambientLevel = this.synth ? this.synth.updateLevel(dt) : 0;
    const modularBands = this.modular.getBands();
    const audioLevel = Math.max(ambientLevel, modularBands.level);
    const bandsActive = modularBands.level > 0.004;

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
        if (this.vjActive) {
          const level = this.synth.isPlaying || this.modular.isPlaying ? audioLevel : 0;
          this.vj.setAudio(
            this.getVjMicBands() ??
              (bandsActive
                ? modularBands
                : { bass: Math.min(1, level * 1.3), mid: level * 0.85, high: level * 0.55, kick: Math.pow(level, 2.2), level }),
          );
          this.vj.update(dt, time);
          this.vjPipeline.pipeline.render();
          if (this.vjAutopilot) {
            this.vjAutoClock += dt;
            if (this.vjAutoClock >= 2.4) {
              this.vjAutoClock = 0;
              this.vjAutoStep++;
              this.vj.pulseFx(this.vjAutoStep % 8, 0.8);
              if (this.vjAutoStep % 3 === 0) {
                this.vj.cycleDeckPreset(this.vjAutoStep % 2 === 0 ? 'A' : 'B', 1);
                this.refreshVjUi();
              }
              if (this.vjAutoStep % 5 === 0) {
                const v = this.vjAutoStep % 10 === 0 ? 0.22 : 0.78;
                const input = byId<HTMLInputElement>('vj-crossfade');
                input.value = String(Math.round(v * 100));
                this.updateRangeFill(input);
                byId('vj-crossfade-out').textContent = `${Math.round(v * 100)}%`;
                this.vj.setCrossfade(v);
              }
            }
          }
        } else {
          this.visual.setAudioLevel(this.synth.isPlaying || this.modular.isPlaying ? audioLevel : 0);
          this.visual.update(dt, time);
          this.visualPipeline.pipeline.render();
        }
        break;
      }
      case 'explorer': {
        this.planet.updateExplorer(dt, time, this.getExplorerInput());
        this.updateNativeTools(dt, time);
        this.updateExplorerHud(dt);
        this.planetPipeline.pipeline.render();
        break;
      }
      case 'cinema': {
        if (this.cinemaRingMode) {
          this.orbital.setAudioLevel(0);
          this.orbital.update(dt, time);
          this.orbitalPipeline.pipeline.render();
        } else {
          this.planet.updateCinema(dt, time, this.cinemaShot, this.cinemaPaused);
          this.planetPipeline.pipeline.render();
        }
        if (this.cinemaPip) this.drawCinemaPip();
        break;
      }
      default:
        break;
    }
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
