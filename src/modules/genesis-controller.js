// EDEN // GENESIS — Interactive World Architect, God-Powers & Civilization Director
// Exclusively owns planet genesis controls, raycasted sphere powers, scenarios & world slots.
import * as THREE from 'three/webgpu';
import { Fs } from '../wasm-eden.js';
import {
  EmergentCivilizationEngine,
  ObserverCameraDirector,
  runDeterminismSweep,
} from './emergent-civilization.js';

const STORAGE_KEY = 'eden_genesis_world_slots_v1';
const SLOT_COUNT = 6;
const CHRONICLE_MAX = 12;
const CHRONICLE_KINDS = ['whisper', 'power', 'apocalypse', 'scenario', 'civ', 'fix', 'slot', 'info'];
const DYNASTY_ETHOS = ['Vredig', 'Krijgers', 'Geleerd', 'Bouwers'];
const DYNASTY_ETHOS_KEYS = {
  Vredig: 'peaceful',
  Krijgers: 'warrior',
  Geleerd: 'scholar',
  Bouwers: 'builder',
};
const DYNASTY_PREFIXES = ['Al', 'Br', 'Ca', 'Da', 'El', 'Fa', 'Ka', 'Ly', 'Ma', 'No', 'Or', 'Se', 'Ta', 'Va', 'Za'];
const DYNASTY_CORES = ['en', 'ar', 'or', 'il', 'un', 'is', 'an', 'et'];
const DYNASTY_SUFFIXES = ['os', 'ia', 'en', 'ur', 'as', 'el', 'is', 'on'];
const DYNASTY_MOTTOS = {
  Vredig: [
    'In harmonie met de sterren',
    'Een open hand bouwt eeuwigheid',
    'Stil water draagt diepe wortels',
  ],
  Krijgers: [
    'Smeed eer in vuur en steen',
    'Wij wijken voor geen storm',
    'Sterk als de bergrug',
  ],
  Geleerd: [
    'Kennis verlicht de nacht',
    'Elke ster draagt een geheim',
    'Vraag vandaag, bouw morgen',
  ],
  Bouwers: [
    'Steen voor steen naar de hemel',
    'Onze handen vormen de wereld',
    'Wat wij bouwen blijft staan',
  ],
};
const INVALID_ID = 4294967295;
const CLICK_DELTA_PX = 8;

const SEASONS = ['auto', 'spring', 'summer', 'autumn', 'winter'];
const SEASON_LABELS = {
  auto: 'Auto',
  spring: 'Lente',
  summer: 'Zomer',
  autumn: 'Herfst',
  winter: 'Winter',
};

const WEATHER_OPTIONS = ['clear', 'cloudy', 'rain', 'storm'];
const WEATHER_LABELS = {
  clear: 'Helder',
  cloudy: 'Bewolkt',
  rain: 'Regen',
  storm: 'Storm',
};

const GOD_WHISPERS = [
  { id: 'peace', icon: '🕊', label: 'Vrede', desc: 'Versterk diplomatie & kalmeer conflicten' },
  { id: 'war', icon: '⚔', label: 'Oorlog', desc: 'Wek spanning & provocaties op' },
  { id: 'discovery', icon: '⚡', label: 'Ontdekking', desc: 'Stimuleer kennis & vooruitgang' },
  { id: 'fertility', icon: '🌱', label: 'Vruchtbaarheid', desc: 'Voed groei, oogst & flora' },
];

const GOD_POWERS = [
  { id: 'inspect', icon: '🛰', label: 'Inspect', short: 'Inspect', desc: 'Orbit & inspect (blokkeert camera nooit)', color: '#38d9c0' },
  { id: 'dive', icon: '✦', label: 'FPS Duik', short: 'Duik', desc: 'Klik op de planeet om exact daar te landen', color: '#38bdf8' },
  { id: 'tribe', icon: '🏕', label: 'Plaats Stam', short: 'Stam', desc: 'Sticht nieuwe stam + 6 kolonisten', color: '#f2a93b' },
  { id: 'flora', icon: '🌿', label: 'Zaai Leven', short: 'Leven', desc: 'Zaai 12 planten + 4 herbivoren', color: '#4ade80' },
  { id: 'storm', icon: '⛈', label: 'Storm', short: 'Storm', desc: 'Activeer stormfront en regen op wereld', color: '#60a5fa' },
  { id: 'lightning', icon: '⚡', label: 'Bliksem', short: 'Bliksem', desc: 'Blikseminslag op aangeklikte locatie', color: '#fde047' },
  { id: 'meteor', icon: '☄', label: 'Meteoor', short: 'Meteoor', desc: 'Inslaande meteoor & nieuwe krater', color: '#fb923c' },
  { id: 'volcano', icon: '🌋', label: 'Vulkaan', short: 'Vulkaan', desc: 'Activeer vulkanen en start eruptie', color: '#f87171' },
  { id: 'fire', icon: '🔥', label: 'Bosbrand', short: 'Brand', desc: 'Ontsteek terreinbrand op het oppervlak', color: '#fb7185' },
  { id: 'blessing', icon: '✧', label: 'Zegen', short: 'Zegen', desc: 'Schenk overvloed, flora & grondstoffen', color: '#a78bfa' },
  { id: 'orbital_nuke', icon: '☢', label: 'Orbital Nuke', short: 'Nuke', desc: 'Klik op de planeet voor een gigantische kernkrater', color: '#ff5c26', apocalypse: true },
  { id: 'lava_fissure', icon: '🌋', label: 'Lava Fissure', short: 'Spleet', desc: 'Klik om 5 vulkanische lavakraters te openen', color: '#ff3b30', apocalypse: true },
  { id: 'dna_mutate', icon: '🧬', label: 'DNA-Mutator', short: 'DNA', desc: 'Muteer de geselecteerde soort op de planeet', color: '#34f5c5' },
];

const GENESIS_TABS = ['architect', 'powers', 'evolutie', 'beschaving', 'kosmos', 'werelden'];

const EVO_STAGE_ICONS = {
  0: '🦠',
  1: '🪼',
  2: '🦖',
  3: '🧑',
};

const EVO_PRESETS = [
  { id: 'oersoep', label: 'Oersoep', icon: '🦠', era: 0 },
  { id: 'stam', label: 'Stam', icon: '🏕', era: 3 },
  { id: 'kardashev1', label: 'Kardashev I', icon: '🌍', era: 7 },
];

const EVO_TIMESCALES = [1, 10, 100, 1000];

const EVO_GENES = [
  { key: 'size', label: 'Grootte', icon: '📏' },
  { key: 'speed', label: 'Snelheid', icon: '⚡' },
  { key: 'armor', label: 'Pantser', icon: '🛡' },
  { key: 'biolum', label: 'Bioluminescentie', icon: '✨' },
  { key: 'intelligence', label: 'Intelligentie', icon: '🧠' },
  { key: 'metabolism', label: 'Metabolisme', icon: '🔥' },
];

const GREAT_FILTER_PILLS = [
  { id: 'climate_tipping', label: 'Klimaat', icon: '🌡' },
  { id: 'pandemic', label: 'Pandemie', icon: '☣' },
  { id: 'ai_uprising', label: 'AI-Opstand', icon: '🤖' },
  { id: 'grey_goo', label: 'Nanoswarm', icon: '🕸' },
];

const IDEOLOGY_FALLBACKS = {
  harmonie: { name: 'Harmonie', icon: '🕊', color: '#38d9c0' },
  expansie: { name: 'Expansie', icon: '⚔', color: '#f87171' },
  wetenschap: { name: 'Wetenschap', icon: '🔬', color: '#38bdf8' },
  transhumanisme: { name: 'Transhumanisme', icon: '⚡', color: '#a78bfa' },
  sterrengeloof: { name: 'Sterrengeloof', icon: '✨', color: '#f2a93b' },
};

const COSMOS_BODY_CARDS = [
  { id: 'eden', name: 'Planeet Eden', gravity: 1.0, icon: '🌍' },
  { id: 'luna', name: 'Voxel-Maan Luna', gravity: 0.38, icon: '🌙' },
  { id: 'ares', name: 'Planeet Ares', gravity: 0.62, icon: '🔴' },
  { id: 'boreas', name: 'Planeet Boreas', gravity: 1.25, icon: '🧊' },
  { id: 'orbital_ring', name: 'Orbitale Ring', gravity: 0.0, icon: '🛸' },
  { id: 'dyson_swarm', name: 'Dyson-Swarm', gravity: 0.0, icon: '☀️' },
];

function formatGravityLabel(g) {
  const n = Number(g);
  if (!Number.isFinite(n) || n === 0) return '0g';
  if (Math.abs(n - 1) < 0.001) return '1.0g';
  return `${Number(n.toFixed(2))}g`;
}

function formatMacroPopLocal(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '0';
  if (v < 1e3) return String(Math.round(v));
  if (v < 1e6) return `${(v / 1e3).toFixed(1)}K`;
  if (v < 1e9) return `${(v / 1e6).toFixed(1)}M`;
  if (v < 1e12) return `${(v / 1e9).toFixed(1)}B`;
  return `${(v / 1e12).toFixed(1)}T`;
}

function formatEnergyWattsLocal(w) {
  const v = Number(w);
  if (!Number.isFinite(v) || v <= 0) return '0 W';
  const units = ['W', 'kW', 'MW', 'GW', 'TW', 'PW', 'EW', 'ZW', 'YW'];
  let idx = 0;
  let scaled = v;
  while (scaled >= 1000 && idx < units.length - 1) {
    scaled /= 1000;
    idx++;
  }
  if (scaled >= 1000) return `${v.toExponential(1)} W`;
  return `${scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1)} ${units[idx]}`;
}

function cloneJsonSafe(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch {
    return null;
  }
}

export const GENESIS_SCENARIOS = [
  {
    id: 'oer-aarde',
    name: 'Oer-Aarde',
    desc: 'Levende blauw-groene oerwereld met milde oceanen en heldere daglichthorizon.',
    seed: 42071,
    water: 0.5,
    temp: 0.0,
    moist: 0.08,
    relief: 1.35,
    season: 'auto',
    clouds: 0.68,
    atmosphere: 0.62,
    volcanoes: false,
    rings: 0,
    eclipse: 0,
    biolum: 0.9,
    nightLights: 1.0,
    biodiversity: 1.1,
    weather: 'clear',
    hour: 14.2,
  },
  {
    id: 'ijstijd',
    name: 'IJstijd',
    desc: 'Diepgevroren gletsjerwereld met lage zeespiegel, winterse lucht en ijsringen.',
    seed: 77419,
    water: 0.44,
    temp: -0.42,
    moist: 0.25,
    relief: 1.35,
    season: 'winter',
    clouds: 0.82,
    atmosphere: 0.72,
    volcanoes: false,
    rings: 0.35,
    eclipse: 0,
    biolum: 0.6,
    nightLights: 0.9,
    biodiversity: 0.75,
    weather: 'cloudy',
    hour: 13.5,
  },
  {
    id: 'vulkaanwereld',
    name: 'Vulkaanwereld',
    desc: 'Droge, ruige lavawereld met actieve vulkanen, diep reliëf en gedeeltelijke eclips.',
    seed: 90137,
    water: 0.34,
    temp: 0.36,
    moist: -0.22,
    relief: 1.95,
    season: 'summer',
    clouds: 0.65,
    atmosphere: 0.88,
    volcanoes: true,
    rings: 0,
    eclipse: 0.25,
    biolum: 0.8,
    nightLights: 1.35,
    biodiversity: 0.65,
    weather: 'clear',
    hour: 18.5,
  },
  {
    id: 'biolum-paradijs',
    name: 'Biolum-Paradijs',
    desc: 'Nachtelijke tropische wereld vol bioluminescentie, stadslichten en subtiele ringen.',
    seed: 61803,
    water: 0.56,
    temp: 0.18,
    moist: 0.42,
    relief: 1.25,
    season: 'spring',
    clouds: 0.72,
    atmosphere: 0.95,
    volcanoes: false,
    rings: 0.45,
    eclipse: 0,
    biolum: 2.2,
    nightLights: 1.8,
    biodiversity: 1.5,
    weather: 'clear',
    hour: 22.5,
  },
  {
    id: 'ring-eclips',
    name: 'Ring-Eclips',
    desc: 'Dramatische ringplaneet gevangen in diepe zonsverduistering en gouden schemering.',
    seed: 31415,
    water: 0.48,
    temp: 0.05,
    moist: 0.1,
    relief: 1.4,
    season: 'autumn',
    clouds: 0.78,
    atmosphere: 1.05,
    volcanoes: false,
    rings: 0.95,
    eclipse: 0.78,
    biolum: 1.5,
    nightLights: 1.45,
    biodiversity: 1.05,
    weather: 'clear',
    hour: 16.8,
  },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function rgbToHex(c) {
  if (!c) return '#38d9c0';
  const r = clamp(Math.round((c.r ?? 0.3) * 255), 0, 255);
  const g = clamp(Math.round((c.g ?? 0.8) * 255), 0, 255);
  const b = clamp(Math.round((c.b ?? 0.75) * 255), 0, 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function formatHour(h) {
  const norm = ((Number(h) || 0) % 24 + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatTimestamp(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    return d.toLocaleString('nl-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatChronicleTime(ts) {
  if (!ts || !Number.isFinite(Number(ts))) return '';
  try {
    const d = new Date(Number(ts));
    return d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

function hashText(str) {
  let h = 2166136261;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getClarityTier(clarity) {
  const c = clamp(Number.isFinite(Number(clarity)) ? Number(clarity) : 100, 0, 100);
  if (c >= 75) return { id: 'fresh', label: 'Vers', tone: 'fresh' };
  if (c >= 45) return { id: 'oral', label: 'Overlevering', tone: 'oral' };
  if (c >= 20) return { id: 'legend', label: 'Legende', tone: 'legend' };
  return { id: 'myth', label: 'Oude Mythe', tone: 'myth' };
}

function formatOralText(text, clarity) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  const tier = getClarityTier(clarity);
  if (tier.id === 'fresh') return raw;
  if (tier.id === 'oral') return `Naar verluidt: ${raw}`;
  if (tier.id === 'legend') {
    const lowered = raw.length > 1 ? raw[0].toLowerCase() + raw.slice(1) : raw.toLowerCase();
    return `De legende vertelt: ${lowered}`;
  }
  const core = raw.length > 72 ? `${raw.slice(0, 71)}…` : raw;
  return `Uit vergeten tijden: "${core}"`;
}

const SLIDER_BINDING_KEYS = {
  speed: ['speed'],
  hour: ['hour', 'sun'],
  water: ['water'],
  relief: ['terrain'],
  temp: ['climate'],
  moist: ['climate'],
  clouds: ['cloudOpacity', 'cloudShadows'],
  atmosphere: ['atmosphere', 'bloom'],
  rings: ['rings'],
  eclipse: ['eclipse'],
  biolum: ['biolum'],
  nightLights: ['nightLights'],
  biodiversity: ['biodiversity'],
};

const WORLD_BINDING_KEYS = [
  'speed', 'hour', 'sun', 'water', 'terrain', 'climate', 'season',
  'cloudOpacity', 'cloudShadows', 'atmosphere', 'bloom',
  'rings', 'eclipse', 'biolum', 'nightLights', 'biodiversity',
];

export class EdenGenesisController {
  constructor({ pipeline, toasts, onEnterFps, onReturnFromFps, onSyncHud, evolution, cosmos, geopolitics, observerCamera } = {}) {
    this._pipeline = pipeline ?? null;
    this._toasts = toasts ?? null;
    this._onEnterFps = typeof onEnterFps === 'function' ? onEnterFps : null;
    this._onReturnFromFps = typeof onReturnFromFps === 'function' ? onReturnFromFps : null;
    this._onSyncHud = typeof onSyncHud === 'function' ? onSyncHud : null;
    this._evolution = evolution ?? null;
    this._cosmos = cosmos ?? null;
    this._geopolitics = geopolitics ?? null;

    this._open = false;
    this._tab = 'architect';
    this._power = 'inspect';
    this._inFpsDive = false;
    this._scenarioId = 'oer-aarde';
    this._season = 'auto';
    this._weather = 'clear';
    this._mounted = false;
    this._disposed = false;

    this._abort = null;
    this._telemetryTimer = null;
    this._pulseTimers = new Set();
    this._lastStorageError = null;
    this._chronicle = [];
    this._chronicleSeq = 1;
    this._dynasties = new Map(); // string tribeId -> { tribeId, founder, ethos, foundedYear, cohesion, motto }
    this._lastEraName = null;
    this._lastChronicleYear = null;
    this._oralDecayTick = 0;
    this._emergentCiv = new EmergentCivilizationEngine();
    this._ownsObserverCam = !observerCamera;
    this._observerCam = observerCamera ?? new ObserverCameraDirector();
    this._observerTimer = null;
    this._observerLastMs = 0;
    this._lastSweep = null;
    this._pointerDown = null;
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._tmpLocal = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpWorldDir = new THREE.Vector3();
    this._tmpInvQuat = new THREE.Quaternion();

    this._root = null;
    this._togglePill = null;
    this._panel = null;
    this._quickbar = null;
    this._returnPill = null;
    this._refs = {};
  }

  get _planet() {
    return this._pipeline?.planet ?? null;
  }

  get _renderer() {
    return this._planet?.renderer ?? null;
  }

  get _wasm() {
    return this._planet?.wasm ?? null;
  }

  _clearEvaluatorBindings(keys) {
    const ev = this._pipeline?.evaluator;
    if (!ev || typeof ev.clearBinding !== 'function' || !Array.isArray(keys)) return;
    for (let i = 0; i < keys.length; i++) {
      try {
        ev.clearBinding(keys[i]);
      } catch {
        // Ignore evaluator binding cleanup failures
      }
    }
  }

  getEvolution() {
    if (this._evolution) return this._evolution;
    return (typeof window !== 'undefined' ? window.__edenGenesisExp?.evolution : null) ?? null;
  }

  getCosmos() {
    if (this._cosmos) return this._cosmos;
    return (typeof window !== 'undefined' ? window.__edenGenesisExp?.cosmos : null) ?? null;
  }

  getGeopolitics() {
    if (this._geopolitics) return this._geopolitics;
    return (typeof window !== 'undefined' ? window.__edenGenesisExp?.geopolitics : null) ?? null;
  }

  refreshExponentialPanels() {
    this._renderEvolution();
    this._renderGeopolitics();
    this._renderGreatFilters();
    this._renderCosmos();
    return true;
  }

  _toast(msg, kind = 'info', ms = 1800) {
    try {
      this._toasts?.show?.(msg, kind, ms);
    } catch {
      // Ignore missing toast UI
    }
  }

  _syncHud() {
    try {
      this._onSyncHud?.(this.getState());
    } catch {
      // Keep controller resilient
    }
  }

  _shouldRunTelemetryTimer() {
    if (this._disposed || !this._mounted || !this._open || this._inFpsDive) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    return this._tab === 'beschaving' || this._tab === 'architect' || this._tab === 'evolutie' || this._tab === 'kosmos';
  }

  _stopTelemetryTimer() {
    if (this._telemetryTimer !== null) {
      if (typeof window !== 'undefined') window.clearInterval(this._telemetryTimer);
      this._telemetryTimer = null;
    }
  }

  _syncTelemetryTimer() {
    if (!this._shouldRunTelemetryTimer()) {
      this._stopTelemetryTimer();
      return;
    }
    if (this._telemetryTimer !== null || typeof window === 'undefined') return;
    this._telemetryTimer = window.setInterval(() => {
      if (!this._shouldRunTelemetryTimer()) {
        this._stopTelemetryTimer();
        return;
      }
      if (this._tab === 'beschaving') {
        this._tickOralHistoryDecay();
        this._renderTelemetry();
        this._renderDiagnostics();
        this._renderGeopolitics();
        this._renderGreatFilters();
        this._renderTribes();
      } else if (this._tab === 'evolutie') {
        this._renderEvolution();
      } else if (this._tab === 'kosmos') {
        this._renderCosmos();
      } else if (this._tab === 'architect') {
        this._tickOralHistoryDecay();
        this._syncLiveReadouts();
        this._renderDiagnostics();
      }
    }, 550);
  }

  _shouldRunObserverTimer() {
    if (this._disposed || !this._observerCam?.isEnabled?.() || this._inFpsDive) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    // When sharing the Phase 3 observer camera driven by the main render loop, skip duplicate timer ticks.
    if (
      !this._ownsObserverCam
      && typeof window !== 'undefined'
      && window.__edenPhase3?.observerCamera === this._observerCam
      && typeof window.__edenPhase3?.tick === 'function'
    ) {
      return false;
    }
    return true;
  }

  _stopObserverTimer() {
    if (this._observerTimer !== null) {
      if (typeof window !== 'undefined' && typeof window.clearInterval === 'function') {
        window.clearInterval(this._observerTimer);
      }
      this._observerTimer = null;
    }
  }

  _syncObserverTimer() {
    if (!this._shouldRunObserverTimer()) {
      this._stopObserverTimer();
      return;
    }
    if (this._observerTimer !== null || typeof window === 'undefined' || typeof window.setInterval !== 'function') return;
    this._observerLastMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._observerTimer = window.setInterval(() => {
      if (!this._shouldRunObserverTimer()) {
        this._stopObserverTimer();
        return;
      }
      const focused = this.getCosmos()?.getFocusedBodyId?.();
      if (focused && focused !== 'eden') return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const dt = Math.min(0.2, Math.max(0.016, (now - this._observerLastMs) / 1000));
      this._observerLastMs = now;
      const tribes = this.getTribes(false);
      this._observerCam.update(dt, {
        planet: this._planet,
        renderer: this._renderer,
        tribes,
        rigManager: typeof window !== 'undefined' ? window.__edenPhase3?.rigManager : null,
      });
    }, 80);
  }

  // ---------- Public Lifecycle ----------

  mount() {
    if (this._mounted || this._disposed || typeof document === 'undefined') return this;
    this._mounted = true;
    this._abort = new AbortController();
    const { signal } = this._abort;

    this._buildDom();
    this._bindEvents(signal);
    this._syncControlsFromPlanet();
    this._renderDiagnostics();
    this._renderChronicle();
    this._renderScenarios();
    this._renderSlots();
    this._renderTribes();
    this._renderEvolution();
    this._renderGeopolitics();
    this._renderGreatFilters();
    this._renderCosmos();
    this._syncDirectorUi();
    this._syncVisibility();
    this._syncTelemetryTimer();

    return this;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._mounted = false;
    this._pointerDown = null;

    this._stopTelemetryTimer();
    this._stopObserverTimer();
    if (this._ownsObserverCam) {
      this._observerCam?.dispose?.();
    } else {
      this._observerCam?.setEnabled?.(false);
    }
    this._emergentCiv?.clearCache?.();

    if (typeof window !== 'undefined') {
      for (const tid of this._pulseTimers) window.clearTimeout(tid);
    }
    this._pulseTimers.clear();

    if (this._abort) {
      this._abort.abort();
      this._abort = null;
    }

    if (typeof document !== 'undefined') {
      document.body?.classList.remove('eden-genesis-mode', 'genesis-drawer-open', 'genesis-power-active', 'genesis-power-dive');
      document.querySelectorAll?.('.genesis-click-pulse')?.forEach?.((el) => el.remove());
    }

    this._root?.remove?.();
    this._root = null;
    this._togglePill = null;
    this._panel = null;
    this._quickbar = null;
    this._returnPill = null;
    this._refs = {};
  }

  // ---------- Public API ----------

  getTribes(forceRefresh = false) {
    try {
      const raw = this._wasm?.getAllTribes?.(Boolean(forceRefresh));
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  getState() {
    const p = this._planet;
    const s = p?.state ?? {};
    const vp = p?.getVisualParams?.() ?? {};
    const evoState = this.getEvolution()?.getState?.() ?? null;
    const cosmosState = this.getCosmos()?.getState?.() ?? null;
    const geoState = this.getGeopolitics()?.getState?.() ?? null;
    return {
      open: this._open,
      tab: this._tab,
      power: this._power,
      inFpsDive: this._inFpsDive,
      scenarioId: this._scenarioId,
      seed: Number(s.seed ?? p?.currentSeed ?? 42071),
      speed: Number(p?.timeScale ?? 1),
      paused: !!p?.paused,
      hour: Number(s.hour ?? 11),
      season: this._season,
      weather: this._weather,
      water: Number(vp.water ?? s.waterLevel ?? 0.5),
      relief: Number(vp.terrain ?? 1.15),
      temp: Number(vp.temperature ?? s.temperature ?? 0),
      moist: Number(vp.moisture ?? s.moisture ?? 0),
      clouds: Number(vp.cloudOpacity ?? s.cloudOpacity ?? 0.9),
      atmosphere: Number(vp.atmosphere ?? 0.58),
      rings: Number(vp.rings ?? s.rings ?? 0),
      eclipse: Number(vp.eclipse ?? s.eclipse ?? 0),
      volcanoes: !!(vp.volcanoes ?? s.volcanoes),
      biolum: Number(vp.bioluminescence ?? s.bioluminescence ?? 1),
      nightLights: Number(vp.nightLights ?? s.nightLights ?? 1),
      biodiversity: Number(vp.biodiversity ?? s.biodiversity ?? 1),
      tribes: Number(s.tribes ?? this.getTribes(false).length ?? 0),
      epoch: Number(s.epoch ?? 0),
      eraName: String(s.eraName ?? 'Stone'),
      alive: Number(s.alive ?? 0),
      evolutionEraIndex: evoState ? Number(evoState.eraIndex ?? 0) : null,
      kardashev: evoState ? Number(evoState.kardashev ?? 0) : null,
      activeBodyId: cosmosState?.activeBodyId ?? 'eden',
      filtersEnabled: geoState ? !!geoState.filtersEnabled : null,
      planetaryShield: geoState ? Number(geoState.shield ?? 0) : null,
    };
  }

  setOpen(bool) {
    const next = !!bool;
    this._open = next;
    if (next) {
      this._syncControlsFromPlanet();
      this._renderTelemetry();
      this._renderDiagnostics();
      this._renderChronicle();
      this._renderTribes();
      this._renderEvolution();
      this._renderGeopolitics();
      this._renderGreatFilters();
      this._renderCosmos();
      this._renderSlots();
      this._syncDirectorUi();
    }
    this._syncVisibility();
    this._syncTelemetryTimer();
    this._syncHud();
    return this._open;
  }

  toggleOpen() {
    return this.setOpen(!this._open);
  }

  setTab(tabId) {
    if (!GENESIS_TABS.includes(tabId)) return this._tab;
    this._tab = tabId;
    if (this._panel) {
      this._panel.querySelectorAll('[data-gen-tab]').forEach((btn) => {
        const active = btn.dataset.genTab === tabId;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      this._panel.querySelectorAll('[data-gen-tabpanel]').forEach((pane) => {
        pane.classList.toggle('is-hidden', pane.dataset.genTabpanel !== tabId);
      });
    }
    if (tabId === 'beschaving') {
      this._renderTelemetry();
      this._renderDiagnostics();
      this._renderGeopolitics();
      this._renderGreatFilters();
      this._renderChronicle();
      this._renderTribes();
      this._syncDirectorUi();
    } else if (tabId === 'evolutie') {
      this._renderEvolution();
    } else if (tabId === 'kosmos') {
      this._renderCosmos();
    } else if (tabId === 'werelden') {
      this._renderScenarios();
      this._renderSlots();
    } else if (tabId === 'architect') {
      this._syncControlsFromPlanet();
      this._renderDiagnostics();
    }
    this._syncTelemetryTimer();
    this._syncHud();
    return this._tab;
  }

  setPower(powerId) {
    const found = GOD_POWERS.find((p) => p.id === powerId);
    const next = found ? found.id : 'inspect';
    this._power = next;
    this._syncPowerUi();
    if (next !== 'inspect' && found) {
      this._toast(`${found.icon} ${found.label}: ${found.desc}`, 'info', 2000);
    }
    this._syncHud();
    return this._power;
  }

  setInFpsDive(bool) {
    this._inFpsDive = !!bool;
    if (this._inFpsDive) {
      this._pointerDown = null;
      // Drop armed God-Power cursor when diving into FPS so camera look stays clean
      if (this._power !== 'inspect') {
        this._power = 'inspect';
        this._syncPowerUi();
      }
    }
    this._syncVisibility();
    this._syncTelemetryTimer();
    this._syncObserverTimer();
    this._syncHud();
    return this._inFpsDive;
  }

  // ---------- Phase 3: Emergent Civilization, Observer Cam & Determinism Sweep ----------

  getEmergentCiv() {
    return this._emergentCiv;
  }

  getObserverCamera() {
    return this._observerCam;
  }

  runSweep(eras = 45, seedOverride = null) {
    const st = this.getState();
    const hasSeedOverride = seedOverride !== null && seedOverride !== undefined && seedOverride !== '' && Number.isFinite(Number(seedOverride));
    const seed = hasSeedOverride
      ? Math.floor(Number(seedOverride))
      : (Number.isFinite(Number(st.seed)) ? Math.floor(Number(st.seed)) : 42071);
    const totalEras = Math.max(1, Math.min(500, Math.floor(Number(eras) || 45)));
    const result = runDeterminismSweep(seed, totalEras);
    this._lastSweep = result;
    this._renderSweepResult();
    this.logChronicle(
      '🧬',
      `${result.eras}-Era Sweep #${result.hash} · Piek ${result.peakPopulation} · ${result.survivingTribes} stammen`,
      'civ',
    );
    this._toast(`🧬 Sweep #${result.hash} (piek ${result.peakPopulation}, ${result.survivingTribes} stammen)`, 'ok', 2200);
    this._syncHud();
    return result;
  }

  toggleObserverCamera() {
    const on = this._observerCam.toggle();
    if (on) {
      this._clearEvaluatorBindings(['zoom', 'orbit', 'focus']);
    }
    this._syncObserverTimer();
    this._syncDirectorUi();
    this.logChronicle(
      '🎥',
      on ? 'Observer Cam geactiveerd (auto-director)' : 'Observer Cam gepauzeerd',
      'info',
    );
    this._toast(on ? '🎥 Observer Cam actief — sleept automatisch naar hotspots' : '🎥 Observer Cam uitgeschakeld', 'info', 1900);
    this._syncHud();
    return on;
  }

  toggleRivalGod() {
    const rg = typeof window !== 'undefined' ? window.__edenPhase3?.rivalGod : null;
    if (!rg || typeof rg.toggle !== 'function') {
      this._syncDirectorUi();
      this._toast('🤖 Rival God AI is nog niet gekoppeld', 'warn', 2000);
      return false;
    }
    const next = !!rg.toggle();
    this._syncDirectorUi();
    this.logChronicle(
      '🤖',
      next ? 'Rival God AI geactiveerd' : 'Rival God AI uitgeschakeld',
      'civ',
    );
    this._toast(next ? '🤖 Rival God AI actief — autonome tegenspeler!' : '🤖 Rival God AI gepauzeerd', next ? 'warn' : 'info', 2000);
    this._syncHud();
    return next;
  }

  _syncDirectorUi() {
    const obsBtn = this._refs?.observerCamBtn;
    if (obsBtn) {
      const obsOn = !!this._observerCam?.isEnabled?.();
      obsBtn.classList.toggle('is-active', obsOn);
      obsBtn.setAttribute('aria-pressed', obsOn ? 'true' : 'false');
    }
    const rivalBtn = this._refs?.rivalGodBtn;
    if (rivalBtn) {
      const rg = typeof window !== 'undefined' ? window.__edenPhase3?.rivalGod : null;
      const rgOn = !!(typeof rg?.isEnabled === 'function' ? rg.isEnabled() : rg?.enabled);
      rivalBtn.classList.toggle('is-active', rgOn);
      rivalBtn.setAttribute('aria-pressed', rgOn ? 'true' : 'false');
    }
    this._renderSweepResult();
  }

  _renderSweepResult() {
    const host = this._refs?.sweepResult;
    if (!host) return;
    const sw = this._lastSweep;
    if (!sw) {
      host.innerHTML = '<span class="gsr-muted">Druk op <strong>45-Era Sweep</strong> voor een bit-deterministische hash.</span>';
      return;
    }
    host.innerHTML = `
      <span class="gsr-hash" title="FNV-1a Determinisme Hash (seed ${escapeHtml(sw.seed)}, ${escapeHtml(sw.eras)} eras)">#${escapeHtml(sw.hash)}</span>
      <span class="gsr-meta">Piek <strong>${escapeHtml(sw.peakPopulation)}</strong> · <strong>${escapeHtml(sw.survivingTribes)}</strong> stammen · ${escapeHtml(sw.languagesFormed)} talen · ${escapeHtml(sw.warsFought)} oorlogen</span>
    `;
  }

  applyScenario(id) {
    const sc = GENESIS_SCENARIOS.find((s) => s.id === id);
    if (!sc) {
      this._toast(`Onbekend scenario: ${id}`, 'warn', 2000);
      return false;
    }
    const p = this._planet;
    if (!p) return false;

    this._clearEvaluatorBindings(WORLD_BINDING_KEYS);
    this._scenarioId = sc.id;
    this._season = sc.season ?? 'auto';
    this._weather = sc.weather ?? 'clear';

    if (sc.seed !== undefined && Number(p.state?.seed ?? p.currentSeed) !== sc.seed) {
      p.setSeed?.(sc.seed);
      this._lastEraName = null;
      this._lastChronicleYear = null;
      this._oralDecayTick = 0;
    }
    this._dynasties.clear();
    p.setWaterOverride?.(sc.water);
    p.setClimate?.(sc.temp, sc.moist);
    p.setTerrain?.(sc.relief);
    p.setSeason?.(this._season);
    p.setCloudOpacity?.(sc.clouds ?? 0.9);
    p.setAtmosphere?.(sc.atmosphere ?? 0.62);
    p.setVolcanoes?.(!!sc.volcanoes);
    p.setRings?.(sc.rings ?? 0);
    p.setEclipse?.(sc.eclipse ?? 0);
    p.setBioluminescence?.(sc.biolum ?? 1);
    p.setNightLights?.(sc.nightLights ?? 1);
    p.setBiodiversity?.(sc.biodiversity ?? 1);
    p.setWeather?.(this._weather);
    p.setHour?.(sc.hour ?? 11);

    this.logChronicle('🌍', `Scenario geladen: ${sc.name} (seed ${sc.seed})`, 'scenario');
    this._syncControlsFromPlanet();
    this._renderDiagnostics();
    this._renderScenarios();
    this._renderTelemetry();
    this._renderTribes();
    this._toast(`✦ Scenario: ${sc.name} (seed ${sc.seed})`, 'ok', 2200);
    this._syncHud();
    return true;
  }

  // ---------- Habitability & Evolution-Stall Diagnostics ----------

  _countActiveVec4(arr) {
    if (!Array.isArray(arr)) return 0;
    let count = 0;
    for (let i = 0; i < arr.length; i++) {
      if (Number(arr[i]?.w ?? 0) > 0.05) count++;
    }
    return count;
  }

  computeDiagnostics() {
    const p = this._planet;
    const r = this._renderer;
    const w = this._wasm;
    const s = p?.state ?? {};
    const vp = p?.getVisualParams?.() ?? {};
    const pd = this._pipeline?.planetDestruction;

    const toNum = (v, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : fb;
    };

    const temp = toNum(vp.temperature ?? s.temperature, 0);
    const moist = toNum(vp.moisture ?? s.moisture, 0.08);
    const water = toNum(vp.water ?? s.waterLevel, 0.5);
    const biodiv = toNum(vp.biodiversity ?? s.biodiversity, 1);
    const volcanoes = !!(vp.volcanoes ?? s.volcanoes);
    const craters = this._countActiveVec4(r?.terrainUniforms?.uCraters?.value);
    const hotspots = this._countActiveVec4(r?.terrainUniforms?.uHotspots?.value);
    const fires = r?.fires && typeof r.fires.size === 'number' ? r.fires.size : 0;
    const coreCracked = !!(
      (typeof pd?.isCoreCracked === 'function' && pd.isCoreCracked())
      || pd?.coreCracked
      || pd?._coreCracked
      || r?.coreCracked
    );

    let tribesList = [];
    try {
      const rawTribes = w?.getAllTribes?.(false);
      if (Array.isArray(rawTribes)) tribesList = rawTribes;
    } catch {
      tribesList = [];
    }
    const stats = w?.getStats?.() ?? null;
    const plantData = w?.getPlantData?.() ?? null;
    const tribes = Math.max(0, Math.floor(toNum(s.tribes ?? stats?.tribeCount ?? tribesList.length, 0)));
    const alive = Math.max(0, Math.floor(toNum(s.alive ?? stats?.aliveCount, 0)));
    const floraCount = Math.max(0, Math.floor(toNum(plantData?.count, 0)));
    const wars = Math.max(0, Math.floor(toNum(s.wars ?? w?.getActiveWarCount?.(), 0)));
    const buildings = Math.max(0, Math.floor(toNum(s.buildings ?? stats?.buildingCount, 0)));
    const epoch = clamp(toNum(s.epoch, 0), 0, 1);
    const foodMod = toNum(w?.getFoodModifier?.(), 1);
    const avgFood = tribesList.length > 0
      ? tribesList.reduce((acc, t) => acc + Math.max(0, toNum(t?.food, 0)), 0) / tribesList.length
      : null;

    const toneOf = (val) => (val >= 70 ? 'good' : val >= 42 ? 'warn' : 'crit');

    // 1. Temperature balance (-0.20..+0.24 ideal)
    let tempScore = 100;
    if (temp > 0.24) tempScore = clamp(Math.round(100 - ((temp - 0.24) / 0.61) * 95), 5, 100);
    else if (temp < -0.20) tempScore = clamp(Math.round(100 - ((-0.20 - temp) / 0.65) * 95), 5, 100);

    // 2. Moisture balance (0.00..+0.52 ideal)
    let moistScore = 100;
    if (moist < 0) moistScore = clamp(Math.round(100 - ((-moist) / 0.85) * 95), 5, 100);
    else if (moist > 0.52) moistScore = clamp(Math.round(100 - ((moist - 0.52) / 0.33) * 42), 50, 100);

    // 3. Sea level balance (0.40..0.60 ideal)
    let waterScore = 100;
    if (water < 0.40) waterScore = clamp(Math.round(100 - ((0.40 - water) / 0.15) * 65), 25, 100);
    else if (water > 0.60) waterScore = clamp(Math.round(100 - ((water - 0.60) / 0.30) * 85), 10, 100);

    // 4. Biodiversity & flora
    let bioScore = clamp(Math.round((biodiv / 1.05) * 92 + (biodiv > 1.05 ? Math.min(8, (biodiv - 1.05) * 12) : 0)), 5, 100);
    if (plantData && floraCount === 0 && alive < 6) bioScore = Math.min(bioScore, 25);
    else if (plantData && floraCount < 6) bioScore = Math.min(bioScore, 55);

    // 5. Geological stability (volcanoes, craters, hotspots, fires, cracked core)
    let stabilityScore = 100;
    if (volcanoes) stabilityScore -= 28;
    if (craters > 0) stabilityScore -= Math.min(48, craters * 12);
    if (hotspots > 1) stabilityScore -= Math.min(20, (hotspots - 1) * 5);
    if (fires > 0) stabilityScore -= Math.min(24, fires * 6);
    if (coreCracked) stabilityScore -= 42;
    stabilityScore = clamp(Math.round(stabilityScore), 0, 100);

    // 6. Tribes & organism vitality
    let lifeScore = 18;
    if (tribes >= 2 && alive >= 16) lifeScore = 100;
    else if (tribes >= 1 && alive >= 8) lifeScore = 84;
    else if (tribes >= 1 && alive >= 1) lifeScore = 66;
    else if (alive >= 8) lifeScore = 54;
    else if (alive > 0) lifeScore = 38;
    if (wars >= 2) lifeScore -= 14;
    else if (wars === 1) lifeScore -= 5;
    lifeScore = clamp(Math.round(lifeScore), 0, 100);

    const factors = [
      { id: 'temp', label: 'Temp', score: tempScore, weight: 0.24, tone: toneOf(tempScore), value: `${temp >= 0 ? '+' : ''}${temp.toFixed(2)}` },
      { id: 'moist', label: 'Vocht', score: moistScore, weight: 0.18, tone: toneOf(moistScore), value: `${moist >= 0 ? '+' : ''}${moist.toFixed(2)}` },
      { id: 'water', label: 'Zee', score: waterScore, weight: 0.14, tone: toneOf(waterScore), value: `${Math.round(water * 100)}%` },
      { id: 'bio', label: 'Bio', score: bioScore, weight: 0.16, tone: toneOf(bioScore), value: `${biodiv.toFixed(2)}×` },
      { id: 'stability', label: 'Stabil.', score: stabilityScore, weight: 0.16, tone: toneOf(stabilityScore), value: coreCracked ? 'Kern!' : `${craters} kr` },
      { id: 'life', label: 'Leven', score: lifeScore, weight: 0.12, tone: toneOf(lifeScore), value: `${tribes} st` },
    ];

    const totalWeight = factors.reduce((acc, f) => acc + f.weight, 0) || 1;
    let score = Math.round(clamp(factors.reduce((acc, f) => acc + f.score * f.weight, 0) / totalWeight, 0, 100));
    if (coreCracked) score = Math.min(score, 22);

    let grade = 'Bloeiend';
    let tone = 'good';
    if (score < 42) {
      grade = 'Stagnant';
      tone = 'crit';
    } else if (score < 62) {
      grade = 'Kwetsbaar';
      tone = 'warn';
    } else if (score < 82) {
      grade = 'Stabiel';
      tone = 'good';
    }

    const stalls = [];
    if (coreCracked) {
      stalls.push({
        id: 'core-cracked',
        severity: 'crit',
        title: 'Planeetkern gescheurd',
        reason: 'Magma-breuken verwoesten ecosystemen en blokkeren evolutie.',
        fixLabel: 'Herstel Wereld',
        fixAction: 'calm-world',
      });
    }
    if (temp > 0.34) {
      stalls.push({
        id: 'temp-hot',
        severity: temp > 0.55 ? 'crit' : 'warn',
        title: 'Hittestress',
        reason: `Temperatuur (${temp >= 0 ? '+' : ''}${temp.toFixed(2)}) verdampt water en vertraagt groei.`,
        fixLabel: 'Herstel Klimaat',
        fixAction: 'balance-climate',
      });
    } else if (temp < -0.34) {
      stalls.push({
        id: 'temp-cold',
        severity: temp < -0.55 ? 'crit' : 'warn',
        title: 'Diepvries-klimaat',
        reason: `Temperatuur (${temp.toFixed(2)}) bevriest ecosystemen en oogsten.`,
        fixLabel: 'Herstel Klimaat',
        fixAction: 'balance-climate',
      });
    }
    if (moist < -0.18) {
      stalls.push({
        id: 'moist-dry',
        severity: moist < -0.45 ? 'crit' : 'warn',
        title: 'Droogte & woestijnvorming',
        reason: `Vochtigheid (${moist.toFixed(2)}) is te laag voor vruchtbare flora.`,
        fixLabel: 'Herstel Klimaat',
        fixAction: 'balance-climate',
      });
    } else if (moist > 0.72) {
      stalls.push({
        id: 'moist-wet',
        severity: 'warn',
        title: 'Oververzadigd klimaat',
        reason: `Extreem vocht (${moist.toFixed(2)}) veroorzaakt stormfronten.`,
        fixLabel: 'Herstel Klimaat',
        fixAction: 'balance-climate',
      });
    }
    if (water > 0.68) {
      stalls.push({
        id: 'water-flood',
        severity: water > 0.78 ? 'crit' : 'warn',
        title: 'Overstroomde continenten',
        reason: `Zeespiegel (${Math.round(water * 100)}%) laat te weinig land over voor stammen.`,
        fixLabel: 'Balans Zee',
        fixAction: 'balance-water',
      });
    } else if (water < 0.34) {
      stalls.push({
        id: 'water-dry',
        severity: 'warn',
        title: 'Uitgedroogde oceanen',
        reason: `Zeespiegel (${Math.round(water * 100)}%) verzwakt de waterkringloop.`,
        fixLabel: 'Balans Zee',
        fixAction: 'balance-water',
      });
    }
    if (!coreCracked && (volcanoes || craters > 0 || fires > 0)) {
      const parts = [];
      if (volcanoes) parts.push('actieve vulkanen');
      if (craters > 0) parts.push(`${craters} krater${craters === 1 ? '' : 's'}`);
      if (fires > 0) parts.push(`${fires} brand${fires === 1 ? '' : 'en'}`);
      stalls.push({
        id: 'geo-hazard',
        severity: craters >= 3 || (volcanoes && fires > 0) ? 'crit' : 'warn',
        title: 'Geologische onrust',
        reason: `Detecteert ${parts.join(', ')} die habitats verstoren.`,
        fixLabel: 'Kalmeer / Herstel',
        fixAction: 'calm-world',
      });
    }
    if (biodiv < 0.6 || (plantData && floraCount === 0 && alive < 6)) {
      stalls.push({
        id: 'bio-low',
        severity: biodiv < 0.35 || (plantData && floraCount === 0) ? 'crit' : 'warn',
        title: 'Schaarse flora & biodiversiteit',
        reason: `Biodiversiteit (${biodiv.toFixed(2)}×) remt herbivoren en voedselketens.`,
        fixLabel: 'Zaai Leven',
        fixAction: 'sow-life',
      });
    }
    if (tribes === 0) {
      stalls.push({
        id: 'civ-no-tribes',
        severity: alive === 0 ? 'crit' : 'warn',
        title: 'Geen stammen actief',
        reason: 'Beschaving staat stil zonder kolonisten of nederzettingen.',
        fixLabel: 'Sticht Stam',
        fixAction: 'seed-tribe',
      });
    } else if (wars >= 2) {
      stalls.push({
        id: 'civ-wars',
        severity: 'warn',
        title: 'Zware stammenoorlog',
        reason: `${wars} actieve oorlogen putten bevolking en grondstoffen uit.`,
        fixLabel: 'Breng Vrede',
        fixAction: 'force-peace',
      });
    }
    if (tribes > 0 && ((avgFood !== null && avgFood < 15) || foodMod < 0.65)) {
      stalls.push({
        id: 'civ-famine',
        severity: 'warn',
        title: 'Voedselschaarste',
        reason: 'Lage voedselreserves of oogstmodifier remmen bevolkingsgroei.',
        fixLabel: 'Zegen Stammen',
        fixAction: 'bless-tribes',
      });
    } else if (tribes > 0 && epoch > 0.08 && buildings === 0 && alive < 12) {
      stalls.push({
        id: 'civ-stall',
        severity: 'info',
        title: 'Trage beschavingsgroei',
        reason: 'Stammen hebben nog geen gebouwen opgetrokken in dit tijdperk.',
        fixLabel: 'Zegen Stammen',
        fixAction: 'bless-tribes',
      });
    }

    const sevRank = { crit: 0, warn: 1, info: 2 };
    stalls.sort((a, b) => (sevRank[a.severity] ?? 3) - (sevRank[b.severity] ?? 3));

    return {
      score,
      grade,
      tone,
      factors,
      stalls,
      summary: {
        temp,
        moist,
        water,
        biodiversity: biodiv,
        volcanoes,
        craters,
        hotspots,
        fires,
        tribes,
        alive,
        floraCount,
        wars,
        buildings,
        coreCracked,
      },
    };
  }

  getDiagnostics() {
    return this.computeDiagnostics();
  }

  applyDiagnosticFix(fixAction) {
    const p = this._planet;
    const r = this._renderer;
    const w = this._wasm;
    if (!p) return false;

    switch (fixAction) {
      case 'balance-climate': {
        this._clearEvaluatorBindings(['climate']);
        p.setClimate?.(0.04, 0.16);
        this._weather = 'clear';
        p.setWeather?.('clear');
        this.logChronicle('🌤', 'Diagnose-herstel: klimaat in balans gebracht', 'fix');
        this._toast('🌤 Klimaat hersteld (temp +0.04, vocht +0.16)', 'ok', 2000);
        break;
      }
      case 'balance-water': {
        this._clearEvaluatorBindings(['water']);
        p.setWaterOverride?.(0.5);
        this.logChronicle('🌊', 'Diagnose-herstel: zeespiegel gestabiliseerd (50%)', 'fix');
        this._toast('🌊 Zeespiegel hersteld naar 50%', 'ok', 1900);
        break;
      }
      case 'sow-life': {
        this._clearEvaluatorBindings(['biodiversity']);
        p.setBiodiversity?.(1.25);
        if (w?.spawnOrganism) {
          for (let i = 0; i < 12; i++) {
            const ox = Math.random() * 100 - 50;
            const oz = clamp(10 + Math.random() * 80, 4, 96);
            w.spawnOrganism(Fs.PLANT, ox, 0, oz, INVALID_ID);
          }
          for (let i = 0; i < 4; i++) {
            const ox = Math.random() * 100 - 50;
            const oz = clamp(10 + Math.random() * 80, 4, 96);
            w.spawnOrganism(Fs.HERBIVORE, ox, 0, oz, INVALID_ID);
          }
        } else {
          p.spawn?.('plant', 12);
          p.spawn?.('herbivore', 4);
        }
        this.logChronicle('🌿', 'Diagnose-herstel: flora & herbivoren gezaaid', 'fix');
        this._toast('🌿 Biodiversiteit hersteld & leven gezaaid', 'ok', 2000);
        break;
      }
      case 'calm-world': {
        p.setVolcanoes?.(false);
        const pd = this._pipeline?.planetDestruction;
        if (pd?.restoreWorld) {
          pd.restoreWorld();
        } else {
          r?.voxelCrust?.clearAll?.();
          const craters = r?.terrainUniforms?.uCraters?.value;
          if (Array.isArray(craters)) {
            for (const c of craters) c?.set?.(0, 1, 0, 0);
            r.craterCursor = 0;
          }
          this._clearRendererFires(r);
        }
        if (this._refs.volcanoChk) this._refs.volcanoChk.checked = false;
        this.logChronicle('↺', 'Diagnose-herstel: vulkanen gekalmeerd & kraters gewist', 'fix');
        this._toast('↺ Vulkanen gekalmeerd & kraters hersteld', 'ok', 2100);
        break;
      }
      case 'seed-tribe': {
        if (typeof p.createTribe === 'function') {
          p.createTribe(6);
        } else if (w?.createTribe && w?.spawnOrganism) {
          const tid = w.createTribe();
          if (tid !== INVALID_ID) {
            for (let i = 0; i < 6; i++) {
              w.spawnOrganism(Fs.HUMANOID, (Math.random() - 0.5) * 6, 0, clamp(45 + Math.random() * 10, 4, 96), tid);
            }
            w.giveResources?.(tid, 80, 60, 30, 15);
          }
        }
        this.logChronicle('🏕', 'Diagnose-herstel: nieuwe stam gesticht', 'fix');
        this._toast('🏕 Nieuwe stam gesticht (6 kolonisten)', 'ok', 1900);
        break;
      }
      case 'force-peace': {
        p.forcePeace?.();
        const tribes = w?.getAllTribes?.(true) ?? [];
        for (let i = 0; i < tribes.length; i++) {
          for (let j = i + 1; j < tribes.length; j++) {
            w?.modifyReputation?.(tribes[i].id, tribes[j].id, 35);
          }
        }
        this.logChronicle('🕊', 'Diagnose-herstel: vrede afgekondigd', 'fix');
        this._toast('🕊 Vrede hersteld tussen alle stammen', 'ok', 1900);
        break;
      }
      case 'bless-tribes': {
        p.blessing?.();
        const tribes = w?.getAllTribes?.(true) ?? [];
        for (const t of tribes) {
          w?.giveResources?.(t.id, 90, 50, 25, 10);
        }
        if (Number(p.getVisualParams?.()?.biodiversity ?? p.state?.biodiversity ?? 1) < 0.9) {
          p.setBiodiversity?.(1.1);
        }
        this.logChronicle('✧', 'Diagnose-herstel: stammen gezegend (+voedsel & flora)', 'fix');
        this._toast('✧ Stammen gezegend (+grondstoffen & flora)', 'ok', 2000);
        break;
      }
      default:
        return false;
    }

    w?.invalidateTribesCache?.();
    this._syncControlsFromPlanet();
    this._renderTelemetry();
    this._renderDiagnostics();
    this._renderTribes();
    this._syncHud();
    return true;
  }

  _clearRendererFires(r) {
    if (!r?.fires?.entries) return;
    for (const [, f] of r.fires) {
      f?.mesh?.parent?.remove?.(f.mesh);
      f?.mesh?.traverse?.((ch) => {
        ch.geometry?.dispose?.();
        if (Array.isArray(ch.material)) ch.material.forEach((m) => m?.dispose?.());
        else ch.material?.dispose?.();
      });
    }
    r.fires.clear?.();
  }

  // ---------- Dynasties (Deterministic Tribe Metadata) ----------

  _generateDynasty(tribeId, seedOverride = null) {
    const idNum = Number.isFinite(Number(tribeId)) ? Math.floor(Number(tribeId)) : 0;
    const rawSeed = seedOverride ?? this._planet?.state?.seed ?? this._planet?.currentSeed ?? 42071;
    const h = hashText(`${Math.floor(Number(rawSeed) || 42071)}:${idNum}:dynasty`);
    const prefix = DYNASTY_PREFIXES[h % DYNASTY_PREFIXES.length];
    const core = DYNASTY_CORES[(h >>> 4) % DYNASTY_CORES.length];
    const suffix = DYNASTY_SUFFIXES[(h >>> 8) % DYNASTY_SUFFIXES.length];
    const founder = `${prefix}${core}${suffix}`;
    const ethos = DYNASTY_ETHOS[(h >>> 12) % DYNASTY_ETHOS.length];
    const mottoPool = DYNASTY_MOTTOS[ethos] || DYNASTY_MOTTOS.Vredig;
    const motto = mottoPool[(h >>> 16) % mottoPool.length];
    const curYear = Math.max(1, Math.floor(Number(this._planet?.state?.year ?? 1) || 1));
    const foundedYear = 1 + ((h >>> 20) % curYear);
    const cohesion = 58 + ((h >>> 24) % 41); // 58..98%
    return { tribeId: idNum, founder, ethos, foundedYear, cohesion, motto };
  }

  _ensureDynasty(tribeId) {
    const key = String(tribeId);
    if (!this._dynasties.has(key)) {
      this._dynasties.set(key, this._generateDynasty(tribeId));
    }
    return this._dynasties.get(key);
  }

  _sanitizeDynastyEntry(raw, fallbackKey = '0') {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const idNum = Number.isFinite(Number(raw.tribeId))
      ? Math.floor(Number(raw.tribeId))
      : (Number.isFinite(Number(fallbackKey)) ? Math.floor(Number(fallbackKey)) : 0);
    const founder = typeof raw.founder === 'string' && raw.founder.trim()
      ? raw.founder.trim().slice(0, 48)
      : this._generateDynasty(idNum).founder;
    const ethos = DYNASTY_ETHOS.includes(raw.ethos) ? raw.ethos : 'Vredig';
    const yearRaw = Number(raw.foundedYear);
    const foundedYear = Number.isFinite(yearRaw) ? clamp(Math.floor(yearRaw), 1, 999999) : 1;
    const cohRaw = Number(raw.cohesion);
    const cohesion = Number.isFinite(cohRaw) ? clamp(Math.round(cohRaw), 0, 100) : 75;
    const mottoPool = DYNASTY_MOTTOS[ethos] || DYNASTY_MOTTOS.Vredig;
    const motto = typeof raw.motto === 'string' && raw.motto.trim()
      ? raw.motto.trim().slice(0, 120)
      : mottoPool[0];
    return { tribeId: idNum, founder, ethos, foundedYear, cohesion, motto };
  }

  _sanitizeDynasties(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const entries = Object.entries(raw);
    for (let i = 0; i < entries.length && i < 64; i++) {
      const [k, v] = entries[i];
      const clean = this._sanitizeDynastyEntry(v, k);
      if (clean) out[String(clean.tribeId)] = clean;
    }
    return out;
  }

  getDynasties() {
    let tribes = [];
    try {
      const raw = this._wasm?.getAllTribes?.(false);
      if (Array.isArray(raw)) tribes = raw;
    } catch {
      tribes = [];
    }
    for (let i = 0; i < tribes.length; i++) {
      const t = tribes[i];
      if (t && t.id !== undefined) this._ensureDynasty(t.id);
    }
    const out = {};
    for (const [k, v] of this._dynasties.entries()) {
      out[k] = { ...v };
    }
    return out;
  }

  // ---------- Healing-Land Pulse Trigger ----------

  triggerHealingPulse(amount = 0.55) {
    const pd = this._pipeline?.planetDestruction
      || (typeof window !== 'undefined' ? window.__edenDestroy?.planetDestruction : null);
    let summary = { activeCraters: 0, healingCount: 0, lakesFormed: 0, avgRecovery: 0 };
    if (typeof pd?.accelerateHealing === 'function') {
      const res = pd.accelerateHealing(amount);
      if (res && typeof res === 'object') summary = { ...summary, ...res };
    }
    const pct = Math.round(clamp(Number(summary.avgRecovery) || 0, 0, 1) * 100);
    let msg;
    if (summary.lakesFormed > 0) {
      msg = `Land herstelt: ${summary.lakesFormed} kratermeer${summary.lakesFormed === 1 ? '' : 'en'} gevormd (${pct}%)`;
      this._toast(`💧 ${msg}`, 'ok', 2200);
    } else if (summary.activeCraters > 0) {
      msg = `Herstelgolf bereikt ${summary.activeCraters} krater${summary.activeCraters === 1 ? '' : 's'} (${pct}%)`;
      this._toast(`💧 ${msg}`, 'info', 2000);
    } else {
      msg = 'Herstelgolf gezonden — geen open kraters gevonden';
      this._toast(`💧 ${msg}`, 'info', 1800);
    }
    this.logChronicle('💧', msg, 'fix');
    this._renderDiagnostics();
    this._syncHud();
    return summary;
  }

  // ---------- God Whisper & World Chronicle (Witness-Decay Oral History) ----------

  _sanitizeChronicleEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 180) : '';
    if (!text) return null;
    const icon = typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon.trim().slice(0, 8) : '✦';
    const kind = CHRONICLE_KINDS.includes(raw.kind) ? raw.kind : 'info';
    const tsRaw = Number(raw.ts);
    const ts = Number.isFinite(tsRaw) && tsRaw >= 0 ? Math.floor(tsRaw) : 0;
    const clarityRaw = raw.clarity !== undefined ? Number(raw.clarity) : 100;
    const clarity = Number.isFinite(clarityRaw) ? clamp(Math.round(clarityRaw * 10) / 10, 0, 100) : 100;
    const id = (typeof raw.id === 'number' && Number.isFinite(raw.id)) || (typeof raw.id === 'string' && raw.id.length <= 48)
      ? raw.id
      : `${ts}_${this._chronicleSeq++}`;
    return { id, icon, text, kind, ts, clarity };
  }

  _sanitizeChronicle(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (let i = 0; i < raw.length && out.length < CHRONICLE_MAX; i++) {
      const entry = this._sanitizeChronicleEntry(raw[i]);
      if (entry) out.push(entry);
    }
    return out;
  }

  _decorateChronicleEntry(entry) {
    const clarity = Number.isFinite(Number(entry.clarity)) ? clamp(Number(entry.clarity), 0, 100) : 100;
    const tier = getClarityTier(clarity);
    return {
      ...entry,
      clarity,
      clarityTier: tier.id,
      clarityLabel: tier.label,
      displayText: formatOralText(entry.text, clarity),
    };
  }

  logChronicle(icon, text, kind = 'info', clarity = 100) {
    const entry = this._sanitizeChronicleEntry({
      id: this._chronicleSeq++,
      icon,
      text,
      kind,
      ts: Date.now(),
      clarity,
    });
    if (!entry) return null;
    this._chronicle.unshift(entry);
    if (this._chronicle.length > CHRONICLE_MAX) {
      this._chronicle.length = CHRONICLE_MAX;
    }
    this._renderChronicle();
    return this._decorateChronicleEntry(entry);
  }

  ageOralHistory(deltaClarity = 5) {
    const delta = Math.max(0, Number(deltaClarity) || 0);
    if (delta > 0 && this._chronicle.length > 0) {
      for (let i = 0; i < this._chronicle.length; i++) {
        const cur = Number.isFinite(Number(this._chronicle[i].clarity)) ? Number(this._chronicle[i].clarity) : 100;
        this._chronicle[i].clarity = clamp(Math.round((cur - delta) * 10) / 10, 0, 100);
      }
      this._renderChronicle();
    }
    return this.getChronicle();
  }

  _tickOralHistoryDecay() {
    const s = this._planet?.state;
    let delta = 0;
    if (s) {
      const era = String(s.eraName ?? '');
      if (this._lastEraName !== null && era && era !== this._lastEraName) {
        delta += 18;
      }
      if (era) this._lastEraName = era;

      const yr = Number(s.year);
      if (Number.isFinite(yr)) {
        if (this._lastChronicleYear !== null && yr > this._lastChronicleYear) {
          delta += Math.min(12, (yr - this._lastChronicleYear) * 2.5);
        }
        this._lastChronicleYear = yr;
      }
    }
    this._oralDecayTick = (this._oralDecayTick + 1) % 36;
    if (this._oralDecayTick === 0) delta += 0.5;
    if (delta > 0 && this._chronicle.length > 0) {
      this.ageOralHistory(delta);
    }
  }

  getChronicle() {
    return this._chronicle.map((e) => this._decorateChronicleEntry(e));
  }

  _rippleTribeReputation(tribes, delta) {
    const w = this._wasm;
    if (!w?.modifyReputation || !Array.isArray(tribes) || tribes.length < 2) return 0;
    let pairs = 0;
    for (let i = 0; i < tribes.length; i++) {
      for (let j = i + 1; j < tribes.length; j++) {
        w.modifyReputation(tribes[i].id, tribes[j].id, delta);
        pairs++;
      }
    }
    return pairs;
  }

  sendGodWhisper(kindOrText) {
    const raw = typeof kindOrText === 'string' ? kindOrText.trim() : '';
    if (!raw) return null;
    const p = this._planet;
    const w = this._wasm;
    let tribes = [];
    try {
      const list = w?.getAllTribes?.(true);
      if (Array.isArray(list)) tribes = list;
    } catch {
      tribes = [];
    }

    const lower = raw.toLowerCase();
    let entry = null;
    let effect = 'rumor';

    if (lower === 'peace') {
      p?.forcePeace?.();
      this._rippleTribeReputation(tribes, 35);
      effect = 'peace';
      entry = this.logChronicle('🕊', 'God Fluister: Vrede daalt neer over de stammen', 'whisper');
      this._toast('🕊 Fluistering van Vrede verspreid', 'ok', 2000);
    } else if (lower === 'war') {
      p?.declareWar?.();
      this._rippleTribeReputation(tribes, -40);
      effect = 'war';
      entry = this.logChronicle('⚔', 'God Fluister: Oorlogskoorts wakkert aan', 'whisper');
      this._toast('⚔ Fluistering van Oorlog verspreid', 'warn', 2000);
    } else if (lower === 'discovery') {
      if (tribes.length > 0 && w?.grantTechnology) {
        for (const t of tribes) {
          const cur = Number(w.getTechLevel?.(t.id) ?? 0);
          w.grantTechnology(t.id, Math.min(23, cur + 1));
        }
      } else {
        p?.grantTech?.();
      }
      effect = 'discovery';
      entry = this.logChronicle('⚡', 'God Fluister: Vonk van ontdekking gewekt', 'whisper');
      this._toast('⚡ Fluistering van Ontdekking gewekt', 'ok', 2000);
    } else if (lower === 'fertility') {
      if (tribes.length > 0 && w?.giveResources) {
        for (const t of tribes) {
          w.giveResources(t.id, 80, 40, 0, 0);
        }
      } else {
        p?.blessing?.();
      }
      const curBio = Number(p?.getVisualParams?.()?.biodiversity ?? p?.state?.biodiversity ?? 1);
      if (curBio < 1.85) p?.setBiodiversity?.(clamp(curBio + 0.15, 0, 2));
      if (w?.spawnOrganism) {
        for (let i = 0; i < 8; i++) {
          w.spawnOrganism(Fs.PLANT, Math.random() * 100 - 50, 0, clamp(10 + Math.random() * 80, 4, 96), INVALID_ID);
        }
        for (let i = 0; i < 2; i++) {
          w.spawnOrganism(Fs.HERBIVORE, Math.random() * 100 - 50, 0, clamp(10 + Math.random() * 80, 4, 96), INVALID_ID);
        }
      }
      effect = 'fertility';
      entry = this.logChronicle('🌱', 'God Fluister: Vruchtbaarheid zegent het land', 'whisper');
      this._toast('🌱 Fluistering van Vruchtbaarheid verzonden', 'ok', 2000);
    } else {
      const whisperText = raw.slice(0, 140);
      if (/(vrede|rust|liefde|handel|verbond|peace|calm|love|trade|truce)/.test(lower)) {
        p?.forcePeace?.();
        this._rippleTribeReputation(tribes, 25);
        effect = 'peace';
      } else if (/(oorlog|strijd|wraak|bloed|aanval|war|fight|blood|raid|revenge)/.test(lower)) {
        this._rippleTribeReputation(tribes, -25);
        effect = 'war';
      } else if (/(tech|kennis|licht|ster|ontdek|uitvind|discover|science|star|wisdom)/.test(lower)) {
        if (tribes.length > 0 && w?.grantTechnology) {
          const lead = tribes[0];
          const cur = Number(w.getTechLevel?.(lead.id) ?? 0);
          w.grantTechnology(lead.id, Math.min(23, cur + 1));
        } else {
          p?.grantTech?.();
        }
        effect = 'discovery';
      } else if (/(groei|oogst|voed|leven|regen|zaai|bloem|food|life|rain|harvest|grow|seed)/.test(lower)) {
        for (const t of tribes) w?.giveResources?.(t.id, 50, 20, 0, 0);
        if (w?.spawnOrganism) {
          for (let i = 0; i < 4; i++) {
            w.spawnOrganism(Fs.PLANT, Math.random() * 100 - 50, 0, clamp(10 + Math.random() * 80, 4, 96), INVALID_ID);
          }
        }
        effect = 'fertility';
      } else {
        const delta = hashText(whisperText) % 2 === 0 ? 12 : -12;
        this._rippleTribeReputation(tribes, delta);
        for (const t of tribes) w?.giveResources?.(t.id, 25, 0, 0, 0);
        effect = 'rumor';
      }
      const short = whisperText.length > 42 ? `${whisperText.slice(0, 41)}…` : whisperText;
      entry = this.logChronicle('💬', `Fluister: "${whisperText}"`, 'whisper');
      this._toast(
        tribes.length > 0
          ? `💬 Fluister bereikt ${tribes.length} stammen: "${short}"`
          : `💬 Fluister echo't als mythe: "${short}"`,
        'info',
        2200,
      );
    }

    w?.invalidateTribesCache?.();
    this._renderTelemetry();
    this._renderDiagnostics();
    this._renderTribes();
    this._syncHud();
    return entry ? { ...entry, effect } : null;
  }

  // ---------- World Save / Load Slots ----------

  _sanitizeSlot(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const seed = Number(raw.seed);
    if (!Number.isFinite(seed) || seed <= 0) return null;
    const rawSliders = raw.sliders && typeof raw.sliders === 'object' && !Array.isArray(raw.sliders) ? raw.sliders : {};
    const numIn = (val, lo, hi, fb) => {
      const n = Number(val);
      return Number.isFinite(n) ? clamp(n, lo, hi) : fb;
    };
    const season = SEASONS.includes(raw.season) ? raw.season : 'auto';
    const weather = WEATHER_OPTIONS.includes(raw.weather) ? raw.weather : 'clear';
    const scenarioId = GENESIS_SCENARIOS.some((s) => s.id === raw.scenarioId) ? raw.scenarioId : 'oer-aarde';
    const safeEvo = cloneJsonSafe(raw.evolution);
    const safeGeo = cloneJsonSafe(raw.geopolitics);
    const safeCosmos = cloneJsonSafe(raw.cosmos);
    const rawEraIdx = raw.evoEraIndex ?? safeEvo?.eraIndex;
    const evoEraIndex = rawEraIdx !== null && rawEraIdx !== undefined && rawEraIdx !== '' && Number.isFinite(Number(rawEraIdx))
      ? clamp(Math.floor(Number(rawEraIdx)), 0, 9)
      : null;
    const rawEvoEraName = raw.evoEraName ?? safeEvo?.eraName;
    const evoEraName = typeof rawEvoEraName === 'string' && rawEvoEraName.trim() ? rawEvoEraName.trim().slice(0, 48) : null;
    const rawKard = raw.evoKardashev ?? safeEvo?.kardashev ?? safeEvo?.rawKardashev;
    const evoKardashev = rawKard !== null && rawKard !== undefined && rawKard !== '' && Number.isFinite(Number(rawKard))
      ? clamp(Number(rawKard), 0, 2)
      : null;

    return {
      slot: Number.isFinite(Number(raw.slot)) ? clamp(Math.floor(Number(raw.slot)), 0, SLOT_COUNT - 1) : 0,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 64) : `Wereld #${Math.floor(seed)}`,
      seed: Math.floor(seed),
      scenarioId,
      scenarioName: typeof raw.scenarioName === 'string' ? raw.scenarioName.slice(0, 48) : 'Aangepast',
      hour: numIn(raw.hour, 0, 24, 11),
      weather,
      season,
      speed: numIn(raw.speed, 0, 6, 1),
      paused: !!raw.paused,
      sliders: {
        water: numIn(rawSliders.water, 0.25, 0.9, 0.5),
        relief: numIn(rawSliders.relief, 0.1, 4.0, 1.15),
        temp: numIn(rawSliders.temp, -0.85, 0.85, 0),
        moist: numIn(rawSliders.moist, -0.85, 0.85, 0.08),
        clouds: numIn(rawSliders.clouds, 0, 1.6, 0.9),
        atmosphere: numIn(rawSliders.atmosphere, 0, 2.5, 0.58),
        rings: numIn(rawSliders.rings, 0, 1, 0),
        eclipse: numIn(rawSliders.eclipse, 0, 1, 0),
        volcanoes: !!rawSliders.volcanoes,
        biolum: numIn(rawSliders.biolum, 0, 2.2, 0.9),
        nightLights: numIn(rawSliders.nightLights, 0, 3.0, 1.0),
        biodiversity: numIn(rawSliders.biodiversity, 0, 2.0, 1.0),
      },
      tribeCount: numIn(raw.tribeCount, 0, 999, 0),
      epoch: numIn(raw.epoch, 0, 1, 0),
      eraName: typeof raw.eraName === 'string' ? raw.eraName.slice(0, 32) : 'Stone',
      alive: numIn(raw.alive, 0, 999999, 0),
      dynasties: this._sanitizeDynasties(raw.dynasties),
      chronicle: this._sanitizeChronicle(raw.chronicle),
      evolution: safeEvo,
      geopolitics: safeGeo,
      cosmos: safeCosmos,
      evoEraIndex,
      evoEraName,
      evoKardashev,
      timestamp: Number.isFinite(Number(raw.timestamp)) ? Number(raw.timestamp) : 0,
    };
  }

  _readSlots() {
    const empty = new Array(SLOT_COUNT).fill(null);
    try {
      if (typeof window === 'undefined' || !window.localStorage) return empty;
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw || typeof raw !== 'string') return empty;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return empty;
      const out = new Array(SLOT_COUNT).fill(null);
      for (let i = 0; i < SLOT_COUNT; i++) out[i] = this._sanitizeSlot(parsed[i]);
      return out;
    } catch {
      return empty;
    }
  }

  _writeSlots(slots) {
    this._lastStorageError = null;
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        this._lastStorageError = 'unavailable';
        return false;
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slots));
      return true;
    } catch (err) {
      const isQuota = !!(
        err
        && (err.name === 'QuotaExceededError'
          || err.name === 'NS_ERROR_DOM_QUOTA_REACHED'
          || err.code === 22
          || err.code === 1014)
      );
      this._lastStorageError = isQuota ? 'quota' : 'blocked';
      return false;
    }
  }

  saveWorldSlot(slotIdx) {
    const idx = Math.floor(Number(slotIdx));
    if (!Number.isFinite(idx) || idx < 0 || idx >= SLOT_COUNT) return null;
    const st = this.getState();
    const sc = GENESIS_SCENARIOS.find((s) => s.id === this._scenarioId);
    const evo = this.getEvolution();
    const geo = this.getGeopolitics();
    const cosmos = this.getCosmos();
    const evoState = evo?.getState?.() ?? null;
    const evoEra = evo?.getActiveEra?.() ?? null;
    const snapshot = this._sanitizeSlot({
      slot: idx,
      name: sc ? `${sc.name} #${st.seed % 1000}` : `Wereld #${st.seed}`,
      seed: st.seed,
      scenarioId: this._scenarioId,
      scenarioName: sc?.name ?? 'Aangepast',
      hour: st.hour,
      weather: this._weather,
      season: this._season,
      speed: st.speed,
      paused: st.paused,
      sliders: {
        water: st.water,
        relief: st.relief,
        temp: st.temp,
        moist: st.moist,
        clouds: st.clouds,
        atmosphere: st.atmosphere,
        rings: st.rings,
        eclipse: st.eclipse,
        volcanoes: st.volcanoes,
        biolum: st.biolum,
        nightLights: st.nightLights,
        biodiversity: st.biodiversity,
      },
      tribeCount: st.tribes,
      epoch: st.epoch,
      eraName: st.eraName,
      alive: st.alive,
      dynasties: this.getDynasties(),
      chronicle: this._chronicle.map((e) => ({ ...e })),
      evolution: evo?.serialize?.() ?? null,
      geopolitics: geo?.serialize?.() ?? null,
      cosmos: cosmos?.serialize?.() ?? null,
      evoEraIndex: evoState?.eraIndex ?? evoEra?.index ?? null,
      evoEraName: evoEra?.name ?? evoState?.eraName ?? null,
      evoKardashev: evoState?.kardashev ?? null,
      timestamp: Date.now(),
    });
    if (!snapshot) return null;
    const slots = this._readSlots();
    slots[idx] = snapshot;
    const ok = this._writeSlots(slots);
    this._renderSlots();
    if (ok) {
      this._toast(`💾 Opgeslagen in Slot ${idx + 1} (${snapshot.scenarioName})`, 'ok', 2000);
    } else if (this._lastStorageError === 'quota') {
      this._toast('Opslag vol (QuotaExceededError) — wis eerst een ander slot', 'warn', 2600);
    } else {
      this._toast('Opslaan mislukt (localStorage geblokkeerd of niet beschikbaar)', 'warn', 2400);
    }
    return ok ? snapshot : null;
  }

  loadWorldSlot(slotIdx) {
    const idx = Math.floor(Number(slotIdx));
    if (!Number.isFinite(idx) || idx < 0 || idx >= SLOT_COUNT) return false;
    const slots = this._readSlots();
    const snap = slots[idx];
    if (!snap) {
      this._toast(`Slot ${idx + 1} is leeg`, 'info', 1600);
      return false;
    }
    const p = this._planet;
    if (!p) return false;

    this._clearEvaluatorBindings(WORLD_BINDING_KEYS);
    const sl = snap.sliders ?? {};
    this._scenarioId = snap.scenarioId ?? 'oer-aarde';
    this._season = SEASONS.includes(snap.season) ? snap.season : 'auto';
    this._weather = WEATHER_OPTIONS.includes(snap.weather) ? snap.weather : 'clear';

    const pd = this._pipeline?.planetDestruction
      || (typeof window !== 'undefined' ? window.__edenDestroy?.planetDestruction : null);
    if (typeof pd?.restoreWorld === 'function') {
      pd.restoreWorld();
    } else {
      this._renderer?.voxelCrust?.clearAll?.();
      const craters = this._renderer?.terrainUniforms?.uCraters?.value;
      if (Array.isArray(craters)) {
        for (const c of craters) c?.set?.(0, 1, 0, 0);
        this._renderer.craterCursor = 0;
      }
      this._clearRendererFires(this._renderer);
    }

    if (Number.isFinite(snap.seed)) p.setSeed?.(snap.seed);
    if (Number.isFinite(sl.water)) p.setWaterOverride?.(sl.water);
    if (Number.isFinite(sl.relief)) p.setTerrain?.(sl.relief);
    if (Number.isFinite(sl.temp) || Number.isFinite(sl.moist)) {
      p.setClimate?.(sl.temp ?? 0, sl.moist ?? 0);
    }
    p.setSeason?.(this._season);
    if (Number.isFinite(sl.clouds)) p.setCloudOpacity?.(sl.clouds);
    if (Number.isFinite(sl.atmosphere)) p.setAtmosphere?.(sl.atmosphere);
    if (Number.isFinite(sl.rings)) p.setRings?.(sl.rings);
    if (Number.isFinite(sl.eclipse)) p.setEclipse?.(sl.eclipse);
    p.setVolcanoes?.(!!sl.volcanoes);
    if (Number.isFinite(sl.biolum)) p.setBioluminescence?.(sl.biolum);
    if (Number.isFinite(sl.nightLights)) p.setNightLights?.(sl.nightLights);
    if (Number.isFinite(sl.biodiversity)) p.setBiodiversity?.(sl.biodiversity);
    p.setWeather?.(this._weather);
    if (Number.isFinite(snap.hour)) p.setHour?.(snap.hour);
    if (Number.isFinite(snap.speed)) p.setSpeed?.(snap.speed);
    if (typeof snap.paused === 'boolean') p.setPaused?.(snap.paused);

    const slotSeed = Number.isFinite(snap.seed) ? snap.seed : 42071;
    const evo = this.getEvolution();
    const geo = this.getGeopolitics();
    const cosmos = this.getCosmos();

    if (snap.evolution) {
      evo?.deserialize?.(snap.evolution);
    } else {
      evo?.reset?.(slotSeed);
    }
    if (snap.geopolitics) {
      geo?.deserialize?.(snap.geopolitics);
    } else {
      geo?.reset?.(slotSeed);
    }
    if (snap.cosmos) {
      cosmos?.deserialize?.(snap.cosmos);
    } else if (cosmos) {
      if (typeof cosmos.reset === 'function') {
        cosmos.reset(slotSeed);
      } else if (typeof cosmos.deserialize === 'function') {
        cosmos.deserialize({
          version: 1,
          activeBodyId: 'eden',
          eraDeployed: Number(evo?.getState?.()?.eraIndex ?? 0) || 0,
          totalBlocksCarved: 0,
          destroyedIds: [],
        });
      } else {
        cosmos.restoreAll?.();
      }
    }

    this._lastEraName = p.state?.eraName ? String(p.state.eraName) : null;
    this._lastChronicleYear = Number.isFinite(Number(p.state?.year)) ? Number(p.state.year) : null;
    this._oralDecayTick = 0;

    this._dynasties.clear();
    const safeDynasties = this._sanitizeDynasties(snap.dynasties);
    for (const [k, v] of Object.entries(safeDynasties)) {
      this._dynasties.set(k, v);
    }
    this._chronicle = this._sanitizeChronicle(snap.chronicle);
    this.logChronicle('📂', `Slot ${idx + 1} geladen: ${snap.name}`, 'slot');

    this._syncControlsFromPlanet();
    this._renderDiagnostics();
    this._renderScenarios();
    this._renderTelemetry();
    this._renderTribes();
    this.refreshExponentialPanels();
    this._toast(`📂 Slot ${idx + 1} geladen: ${snap.name}`, 'ok', 2200);
    this._syncHud();
    return true;
  }

  deleteWorldSlot(slotIdx) {
    const idx = Math.floor(Number(slotIdx));
    if (!Number.isFinite(idx) || idx < 0 || idx >= SLOT_COUNT) return false;
    const slots = this._readSlots();
    if (!slots[idx]) return false;
    slots[idx] = null;
    const ok = this._writeSlots(slots);
    this._renderSlots();
    if (ok) {
      this._toast(`🗑 Slot ${idx + 1} verwijderd`, 'info', 1600);
    } else {
      this._toast(`Verwijderen mislukt (localStorage geblokkeerd)`, 'warn', 2200);
    }
    return ok;
  }

  // ---------- DOM Construction ----------

  _buildDom() {
    const root = document.createElement('div');
    root.id = 'eden-genesis-root';
    root.innerHTML = `
      <button type="button" class="genesis-toggle-pill" id="genesis-toggle-pill" aria-label="Open Genesis Wereld-Architect" aria-expanded="false">
        <span class="gen-dot" aria-hidden="true"></span>
        <span>Genesis</span>
      </button>

      <aside class="genesis-panel is-closed" id="genesis-panel" role="dialog" aria-label="Eden Genesis Wereld-Architect">
        <div class="genesis-sheet-handle" aria-hidden="true"></div>
        <div class="genesis-header">
          <div class="genesis-title-wrap">
            <div class="genesis-title"><span class="genesis-title-mark" aria-hidden="true">✦</span><span>Eden Genesis</span></div>
            <div class="genesis-subtitle" id="gen-subtitle">Seed 42071 · Oer-Aarde</div>
          </div>
          <div class="genesis-header-actions">
            <button type="button" class="genesis-icon-btn" id="gen-btn-close" title="Sluit paneel" aria-label="Sluit Genesis paneel">×</button>
          </div>
        </div>

        <nav class="genesis-tabs" role="tablist" aria-label="Genesis secties">
          <button type="button" class="genesis-tab is-active" role="tab" aria-selected="true" data-gen-tab="architect">Architect</button>
          <button type="button" class="genesis-tab" role="tab" aria-selected="false" data-gen-tab="powers">God-Powers</button>
          <button type="button" class="genesis-tab" role="tab" aria-selected="false" data-gen-tab="evolutie">Evolutie</button>
          <button type="button" class="genesis-tab" role="tab" aria-selected="false" data-gen-tab="beschaving">Beschaving</button>
          <button type="button" class="genesis-tab" role="tab" aria-selected="false" data-gen-tab="kosmos">Kosmos</button>
          <button type="button" class="genesis-tab" role="tab" aria-selected="false" data-gen-tab="werelden">Werelden</button>
        </nav>

        <div class="genesis-body">
          <!-- TAB 1: ARCHITECT -->
          <section class="genesis-tabpanel" role="tabpanel" data-gen-tabpanel="architect">
            <button type="button" class="genesis-fps-cta" id="gen-btn-dive-fps">✦ Duik in FPS</button>

            <button type="button" class="genesis-habitability-pill is-good" id="gen-hab-pill" aria-label="Bekijk leefbaarheid diagnose in tab Beschaving">
              <span class="gen-hab-left">
                <span class="gen-hab-dot" aria-hidden="true"></span>
                <span class="gen-hab-title">Leefbaarheid</span>
              </span>
              <span class="gen-hab-right">
                <span class="gen-hab-score" id="gen-hab-pill-score">100%</span>
                <span class="gen-hab-grade" id="gen-hab-pill-grade">Bloeiend</span>
                <span class="gen-hab-stall-badge is-hidden" id="gen-hab-pill-stalls">0</span>
              </span>
            </button>

            <div class="genesis-section">
              <div class="genesis-section-title"><span>Wereldzaad &amp; Tijd</span><span id="gen-live-clock">14:12</span></div>
              <div class="genesis-row">
                <input type="number" class="genesis-input" id="gen-seed-input" min="1" step="1" aria-label="Wereld seed" />
                <button type="button" class="genesis-btn" id="gen-seed-apply">Toepas</button>
                <button type="button" class="genesis-btn" id="gen-seed-rnd" title="Willekeurige seed">Rnd</button>
              </div>
              <div class="genesis-row">
                <button type="button" class="genesis-btn" id="gen-btn-pause" style="min-width:86px;">⏸ Pauze</button>
                <div class="genesis-slider-row" style="flex:1 1 auto;">
                  <div class="genesis-slider-label"><strong>Snelheid</strong><span class="genesis-slider-val" id="gen-val-speed">1.0×</span></div>
                  <input type="range" class="genesis-range" id="gen-sl-speed" min="0" max="6" step="0.1" value="1" aria-label="Simulatiesnelheid" />
                </div>
              </div>
              ${this._sliderHtml('hour', 'Tijdstip (Uur)', 0, 24, 0.1, 14.2, '14:12')}
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title"><span>Terrein &amp; Klimaat</span></div>
              ${this._sliderHtml('water', 'Zeespiegel', 0.25, 0.9, 0.01, 0.5, '0.50')}
              ${this._sliderHtml('relief', 'Reliëf', 0.1, 4.0, 0.05, 1.35, '1.35')}
              ${this._sliderHtml('temp', 'Temperatuur', -0.85, 0.85, 0.02, 0, '+0.00')}
              ${this._sliderHtml('moist', 'Vochtigheid', -0.85, 0.85, 0.02, 0.08, '+0.08')}
              <div class="genesis-row" style="margin-top:2px;">
                <select class="genesis-select" id="gen-sel-season" aria-label="Seizoen">
                  ${SEASONS.map((s) => `<option value="${s}">${SEASON_LABELS[s]}</option>`).join('')}
                </select>
                <select class="genesis-select" id="gen-sel-weather" aria-label="Weer">
                  ${WEATHER_OPTIONS.map((w) => `<option value="${w}">${WEATHER_LABELS[w]}</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title"><span>Atmosfeer &amp; Kosmos</span></div>
              ${this._sliderHtml('clouds', 'Wolken', 0, 1.6, 0.02, 0.68, '0.68')}
              ${this._sliderHtml('atmosphere', 'Atmosfeer', 0, 2.5, 0.02, 0.58, '0.58')}
              ${this._sliderHtml('rings', 'Ringen', 0, 1, 0.01, 0, '0.00')}
              ${this._sliderHtml('eclipse', 'Eclips', 0, 1, 0.01, 0, '0.00')}
              <label class="genesis-switch-row">
                <span>🌋 Actieve Vulkanen</span>
                <input type="checkbox" id="gen-chk-volcanoes" />
              </label>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title"><span>Biosfeer &amp; Licht</span></div>
              ${this._sliderHtml('biolum', 'Bioluminescentie', 0, 2.2, 0.05, 0.9, '0.90')}
              ${this._sliderHtml('nightLights', 'Nachtlichten', 0, 3.0, 0.05, 1.0, '1.00')}
              ${this._sliderHtml('biodiversity', 'Biodiversiteit', 0, 2.0, 0.05, 1.0, '1.00')}
            </div>
          </section>

          <!-- TAB 2: GOD-POWERS -->
          <section class="genesis-tabpanel is-hidden" role="tabpanel" data-gen-tabpanel="powers">
            <div class="genesis-hint-box" id="gen-power-hint">
              Selecteer een kracht en klik/tap kort op de planeet (&lt;8px). In <strong>Inspect</strong> blijft camera-orbit altijd vrij.
            </div>
            <div class="genesis-powers-grid" id="gen-powers-grid">
              ${GOD_POWERS.filter((pw) => !pw.apocalypse).map((pw) => `
                <button type="button" class="genesis-power-card ${pw.id === 'inspect' ? 'is-active' : ''}" data-gen-power="${pw.id}" aria-pressed="${pw.id === 'inspect' ? 'true' : 'false'}">
                  <span class="gp-head"><span class="gp-icon" aria-hidden="true">${pw.icon}</span><span>${escapeHtml(pw.label)}</span></span>
                  <span class="gp-desc">${escapeHtml(pw.desc)}</span>
                </button>
              `).join('')}
            </div>

            <div class="genesis-section genesis-apocalypse-section">
              <div class="genesis-section-title">
                <span class="genesis-apoc-heading">☠ Apocalypse / Destroy</span>
                <span class="genesis-apoc-badge">EXODUS</span>
              </div>
              <div class="genesis-apocalypse-grid">
                <button type="button" class="genesis-power-card genesis-apoc-card" data-gen-power="orbital_nuke" aria-pressed="false">
                  <span class="gp-head"><span class="gp-icon" aria-hidden="true">☢</span><span>Orbital Nuke</span></span>
                  <span class="gp-desc">Armeer &amp; klik planeet: paddenstoelwolk + krater</span>
                </button>
                <button type="button" class="genesis-power-card genesis-apoc-card" data-gen-apoc="meteor-swarm">
                  <span class="gp-head"><span class="gp-icon" aria-hidden="true">☄</span><span>Meteor Swarm</span></span>
                  <span class="gp-desc">7 gloeiende meteorieten op willekeurig land</span>
                </button>
                <button type="button" class="genesis-power-card genesis-apoc-card" data-gen-power="lava_fissure" aria-pressed="false">
                  <span class="gp-head"><span class="gp-icon" aria-hidden="true">🌋</span><span>Lava Fissure</span></span>
                  <span class="gp-desc">Armeer &amp; klik: 5 vulkanische lavakraters</span>
                </button>
                <button type="button" class="genesis-power-card genesis-apoc-card" data-gen-apoc="bio-extinction">
                  <span class="gp-head"><span class="gp-icon" aria-hidden="true">☣</span><span>Bio-Extinction</span></span>
                  <span class="gp-desc">Schokgolf wist ~80% van leven &amp; jaagt fauna op</span>
                </button>
              </div>
              <button type="button" class="genesis-btn genesis-crack-btn" data-gen-apoc="crack-core">
                💥 Crack Planet Core
              </button>
              <button type="button" class="genesis-btn genesis-restore-btn" data-gen-apoc="restore-world">
                ↺ Herstel Wereld
              </button>
            </div>
          </section>

          <!-- TAB 3: EVOLUTIE -->
          <section class="genesis-tabpanel is-hidden" role="tabpanel" data-gen-tabpanel="evolutie">
            <div class="genesis-section genesis-evo-banner" id="gen-evo-banner">
              <div class="genesis-section-title">
                <span class="genesis-evo-era-title" id="gen-evo-era-label">🦠 Era 0 / 9 · Oersoep (Eencellig)</span>
                <span class="genesis-evo-badge" id="gen-evo-status-badge">LIVE</span>
              </div>
              <div class="genesis-kardashev-wrap">
                <div class="genesis-kardashev-head">
                  <span>Kardashev-schaal</span>
                  <span class="genesis-kardashev-val" id="gen-evo-kardashev-val">0.00 / 2.00</span>
                </div>
                <div class="genesis-kardashev-bar" role="progressbar" aria-valuemin="0" aria-valuemax="200" aria-valuenow="0" id="gen-evo-kardashev-bar">
                  <span class="genesis-kardashev-fill" id="gen-evo-kardashev-fill" style="width:0%"></span>
                </div>
              </div>
              <div class="genesis-evo-macro-grid">
                <div class="genesis-stat"><span class="genesis-stat-label">Macro Pop</span><span class="genesis-stat-value is-accent" id="gen-evo-pop">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Energie</span><span class="genesis-stat-value" id="gen-evo-energy">0 W</span></div>
              </div>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title"><span>Start-Presets &amp; Tijdschaal</span></div>
              <div class="genesis-btn-grid-3 genesis-evo-presets">
                ${EVO_PRESETS.map((pr) => `
                  <button type="button" class="genesis-btn genesis-evo-preset-btn ${pr.id === 'oersoep' ? 'is-active' : ''}" data-gen-evo-preset="${pr.id}" aria-pressed="${pr.id === 'oersoep' ? 'true' : 'false'}">
                    <span aria-hidden="true">${pr.icon}</span>
                    <span>${escapeHtml(pr.label)}</span>
                  </button>
                `).join('')}
              </div>
              <div class="genesis-evo-scale-row">
                ${EVO_TIMESCALES.map((sc) => `
                  <button type="button" class="genesis-btn is-compact genesis-evo-scale-btn ${sc === 1 ? 'is-active' : ''}" data-gen-evo-scale="${sc}" aria-pressed="${sc === 1 ? 'true' : 'false'}">${sc}×</button>
                `).join('')}
              </div>
              <button type="button" class="genesis-btn genesis-evo-next-btn" id="gen-btn-evo-next-era">⏭ Volgende Era</button>
            </div>

            <div class="genesis-section genesis-dna-section">
              <div class="genesis-section-title">
                <span>6-Gen DNA-Matrix</span>
                <span class="genesis-dna-species-tag" id="gen-dna-species-name">Geen soort</span>
              </div>
              <div class="genesis-dna-sliders" id="gen-dna-sliders">
                ${EVO_GENES.map((g) => `
                  <div class="genesis-slider-row genesis-dna-row">
                    <div class="genesis-slider-label">
                      <strong><span aria-hidden="true">${g.icon}</span> ${escapeHtml(g.label)}</strong>
                      <span class="genesis-slider-val genesis-dna-val" id="gen-dna-val-${g.key}">50</span>
                    </div>
                    <input type="range" class="genesis-range genesis-dna-range" id="gen-dna-sl-${g.key}" data-gen-dna-gene="${g.key}" min="0" max="100" step="1" value="50" aria-label="${escapeHtml(g.label)}" />
                  </div>
                `).join('')}
              </div>
              <button type="button" class="genesis-btn genesis-evo-mutate-btn" id="gen-btn-evo-mutate">🧬 Muteer Soort</button>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title">
                <span>Fylogenetische Stamboom</span>
                <span class="genesis-chrono-tag" id="gen-evo-species-count">0 soorten</span>
              </div>
              <div class="genesis-phylo-list" id="gen-phylo-list">
                <div class="genesis-empty">Evolutie-engine wordt geladen…</div>
              </div>
            </div>
          </section>

          <!-- TAB 4: BESCHAVING -->
          <section class="genesis-tabpanel is-hidden" role="tabpanel" data-gen-tabpanel="beschaving">
            <div class="genesis-section">
              <div class="genesis-section-title"><span>Beschaving Telemetrie</span><span id="gen-stat-era-badge">Stone</span></div>
              <div class="genesis-stats-grid" id="gen-stats-grid">
                <div class="genesis-stat"><span class="genesis-stat-label">Epoch</span><span class="genesis-stat-value is-accent" id="gen-st-epoch">0%</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Era</span><span class="genesis-stat-value" id="gen-st-era">Stone</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Dag / Jaar</span><span class="genesis-stat-value" id="gen-st-day">1 / 1</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Levend</span><span class="genesis-stat-value" id="gen-st-alive">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Stammen</span><span class="genesis-stat-value is-accent" id="gen-st-tribes">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Gebouwen</span><span class="genesis-stat-value" id="gen-st-buildings">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Oorlogen</span><span class="genesis-stat-value" id="gen-st-wars">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Geboorten</span><span class="genesis-stat-value" id="gen-st-births">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Sterfte</span><span class="genesis-stat-value" id="gen-st-deaths">0</span></div>
              </div>
            </div>

            <div class="genesis-section genesis-diag-card" id="gen-diag-card">
              <div class="genesis-section-title">
                <span>Leefbaarheid &amp; Diagnose</span>
                <span class="genesis-diag-badge is-good" id="gen-diag-badge">100% · Bloeiend</span>
              </div>
              <div class="genesis-diag-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100" id="gen-diag-meter">
                <span class="genesis-diag-meter-fill is-good" id="gen-diag-meter-fill" style="width:100%"></span>
              </div>
              <div class="genesis-diag-factors" id="gen-diag-factors"></div>
              <div class="genesis-diag-stalls" id="gen-diag-stalls"></div>
              <button type="button" class="genesis-btn genesis-heal-btn" id="gen-btn-healing-pulse" title="Versnel herstel van kraters en vorm kratermeren">💧 Kraters → Meren</button>
            </div>

            <div class="genesis-section genesis-geo-card" id="gen-geo-card">
              <div class="genesis-section-title">
                <span>Geopolitiek &amp; Handelsroutes</span>
                <span class="genesis-geo-badge" id="gen-geo-arms-label">Wapenwedloop 0%</span>
              </div>
              <div class="genesis-geo-counts">
                <div class="genesis-stat"><span class="genesis-stat-label">Allianties</span><span class="genesis-stat-value is-accent" id="gen-geo-alliances">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Oorlogen</span><span class="genesis-stat-value" id="gen-geo-wars">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Handel</span><span class="genesis-stat-value" id="gen-geo-trade">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Vloten</span><span class="genesis-stat-value is-accent" id="gen-geo-fleets">0</span></div>
              </div>
              <div class="genesis-arms-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="gen-geo-arms-meter">
                <span class="genesis-arms-fill" id="gen-geo-arms-fill" style="width:0%"></span>
              </div>
              <div class="genesis-geo-factions" id="gen-geo-factions">
                <div class="genesis-empty">Geopolitiek-engine wordt geladen…</div>
              </div>
            </div>

            <div class="genesis-section genesis-filters-card" id="gen-filters-card">
              <div class="genesis-section-title">
                <span>Great Filters &amp; Verdediging</span>
                <button type="button" class="genesis-btn is-compact genesis-filters-toggle is-active" id="gen-btn-filters-toggle" aria-pressed="true">Filters AAN</button>
              </div>
              <div class="genesis-filter-alert is-hidden" id="gen-filter-alert" role="alert"></div>
              <div class="genesis-defense-wrap">
                <div class="genesis-kardashev-head">
                  <span>Planetaire Verdedigingsschild</span>
                  <span class="genesis-defense-val" id="gen-defense-val">0%</span>
                </div>
                <div class="genesis-defense-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="gen-defense-bar">
                  <span class="genesis-defense-fill" id="gen-defense-fill" style="width:0%"></span>
                </div>
              </div>
              <button type="button" class="genesis-btn genesis-defense-btn" id="gen-btn-defense-activate">🛡 Activeer Verdediging</button>
              <div class="genesis-filter-pills">
                ${GREAT_FILTER_PILLS.map((fp) => `
                  <button type="button" class="genesis-btn is-compact genesis-filter-pill" data-gen-filter-trigger="${fp.id}">
                    <span aria-hidden="true">${fp.icon}</span>
                    <span>${escapeHtml(fp.label)}</span>
                  </button>
                `).join('')}
              </div>
            </div>

            <div class="genesis-section genesis-director-section" id="gen-director-strip">
              <div class="genesis-section-title">
                <span>Phase 3 Director &amp; Simulatie</span>
                <span class="genesis-director-badge">MOONSHOT</span>
              </div>
              <div class="genesis-director-grid">
                <button type="button" class="genesis-btn genesis-director-btn" id="gen-btn-observer-cam" aria-pressed="false" title="Automatische camera die live hotspots volgt">🎥 Observer Cam</button>
                <button type="button" class="genesis-btn genesis-director-btn" id="gen-btn-run-sweep" title="Voer bit-deterministische 45-era simulatie sweep uit">🧬 45-Era Sweep</button>
                <button type="button" class="genesis-btn genesis-director-btn" id="gen-btn-rival-god" aria-pressed="false" title="Schakel autonome Rival God AI in of uit">🤖 Rival God AI</button>
              </div>
              <div class="genesis-sweep-result" id="gen-sweep-result">
                <span class="gsr-muted">Druk op <strong>45-Era Sweep</strong> voor een bit-deterministische hash.</span>
              </div>
            </div>

            <div class="genesis-section genesis-whisper-section">
              <div class="genesis-section-title">
                <span>God Whisper</span>
                <span class="genesis-whisper-tag">MYTHE</span>
              </div>
              <div class="genesis-whisper-grid">
                ${GOD_WHISPERS.map((wh) => `
                  <button type="button" class="genesis-btn genesis-whisper-btn" data-gen-whisper="${wh.id}" title="${escapeHtml(wh.desc)}">
                    <span aria-hidden="true">${wh.icon}</span>
                    <span>${escapeHtml(wh.label)}</span>
                  </button>
                `).join('')}
              </div>
              <div class="genesis-whisper-row">
                <input type="text" class="genesis-input genesis-whisper-input" id="gen-whisper-input" maxlength="140" placeholder="Fluister..." aria-label="Aangepaste God Whisper" />
                <button type="button" class="genesis-btn is-active genesis-whisper-send" id="gen-whisper-send">Stuur</button>
              </div>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title"><span>Globale Acties</span></div>
              <div class="genesis-btn-grid-3">
                <button type="button" class="genesis-btn" data-gen-civ="new-tribe">+ Stam</button>
                <button type="button" class="genesis-btn" data-gen-civ="peace">☮ Vrede</button>
                <button type="button" class="genesis-btn is-danger" data-gen-civ="war">⚔ Oorlog</button>
                <button type="button" class="genesis-btn" data-gen-civ="tech">⚡ Tech+</button>
                <button type="button" class="genesis-btn is-amber" data-gen-civ="plague">☣ Plaag</button>
                <button type="button" class="genesis-btn is-active" data-gen-civ="bless">✧ Zegen</button>
              </div>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title">
                <span class="genesis-tribes-title-wrap">
                  <span>Actieve Stammen</span>
                  <span class="genesis-dynasty-summary" id="gen-dynasty-summary">0 dynastieën</span>
                </span>
                <button type="button" class="genesis-btn is-compact" id="gen-btn-refresh-tribes">↻</button>
              </div>
              <div class="genesis-tribes-list" id="gen-tribes-list">
                <div class="genesis-empty">Nog geen stammen actief.</div>
              </div>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title">
                <span>Wereldkroniek</span>
                <span class="genesis-chronicle-count" id="gen-chronicle-count">0/${CHRONICLE_MAX}</span>
              </div>
              <div class="genesis-chronicle-list" id="gen-chronicle-list">
                <div class="genesis-empty">Nog geen gebeurtenissen vastgelegd.</div>
              </div>
            </div>
          </section>

          <!-- TAB 5: KOSMOS -->
          <section class="genesis-tabpanel is-hidden" role="tabpanel" data-gen-tabpanel="kosmos">
            <div class="genesis-section genesis-cosmos-banner">
              <div class="genesis-section-title">
                <span>Kardashev &amp; Integriteit</span>
                <span class="genesis-cosmos-penalty is-hidden" id="gen-cosmos-penalty">-0.00</span>
              </div>
              <div class="genesis-kardashev-wrap">
                <div class="genesis-kardashev-head">
                  <span>Zonnestelsel Rating</span>
                  <span class="genesis-kardashev-val" id="gen-cosmos-kardashev-val">0.00 / 2.00</span>
                </div>
                <div class="genesis-kardashev-bar" role="progressbar" aria-valuemin="0" aria-valuemax="200" aria-valuenow="0" id="gen-cosmos-kardashev-bar">
                  <span class="genesis-kardashev-fill" id="gen-cosmos-kardashev-fill" style="width:0%"></span>
                </div>
              </div>
              <div class="genesis-stats-grid genesis-cosmos-integrity-grid">
                <div class="genesis-stat"><span class="genesis-stat-label">Megasteden</span><span class="genesis-stat-value is-accent" id="gen-cos-megacities">0/0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Orbitale Ring</span><span class="genesis-stat-value" id="gen-cos-ring">0/0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Dyson-Swarm</span><span class="genesis-stat-value" id="gen-cos-dyson">0/0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Kolonies</span><span class="genesis-stat-value" id="gen-cos-colonies">0/0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Vloten</span><span class="genesis-stat-value is-accent" id="gen-cos-fleets">0</span></div>
                <div class="genesis-stat"><span class="genesis-stat-label">Gesloopte Voxels</span><span class="genesis-stat-value" id="gen-cos-carved">0</span></div>
              </div>
            </div>

            <div class="genesis-section">
              <div class="genesis-section-title">
                <span>6 Hemellichamen &amp; Megastructuren</span>
                <span class="genesis-cosmos-active-tag" id="gen-cosmos-active-body">Eden · 1.0g</span>
              </div>
              <div class="genesis-cosmos-bodies" id="gen-cosmos-bodies">
                ${COSMOS_BODY_CARDS.map((b) => `
                  <div class="genesis-cosmos-body-card ${b.id === 'eden' ? 'is-active' : ''}" data-gen-cosmos-card="${b.id}">
                    <div class="genesis-body-head">
                      <span class="genesis-body-name"><span aria-hidden="true">${b.icon}</span> ${escapeHtml(b.name)}</span>
                      <span class="genesis-body-grav">${formatGravityLabel(b.gravity)}</span>
                    </div>
                    <div class="genesis-body-actions">
                      <button type="button" class="genesis-btn is-compact" data-gen-cosmos-focus="${b.id}">🎯 Focus</button>
                      <button type="button" class="genesis-btn is-compact is-active" data-gen-cosmos-dive="${b.id}">✦ Duik FPS</button>
                    </div>
                  </div>
                `).join('')}
              </div>
              <button type="button" class="genesis-btn genesis-restore-btn" id="gen-btn-cosmos-restore">↺ Herstel Kosmos</button>
            </div>
          </section>

          <!-- TAB 6: WERELDEN -->
          <section class="genesis-tabpanel is-hidden" role="tabpanel" data-gen-tabpanel="werelden">
            <div class="genesis-section">
              <div class="genesis-section-title"><span>5 Genesis Scenario's</span></div>
              <div class="genesis-scenarios-list" id="gen-scenarios-list"></div>
            </div>
            <div class="genesis-section">
              <div class="genesis-section-title"><span>6 Opslagslots (lokaal)</span></div>
              <div class="genesis-slots-list" id="gen-slots-list"></div>
            </div>
          </section>
        </div>
      </aside>

      <!-- Quick God-Powers Palette Bar -->
      <div class="genesis-quickbar is-hidden" id="genesis-quickbar" role="toolbar" aria-label="Snelle God-Powers balk">
        ${GOD_POWERS.map((pw) => `
          <button type="button" class="genesis-power-chip ${pw.id === 'inspect' ? 'is-active' : ''} ${pw.apocalypse ? 'is-apoc' : ''}" data-gen-power="${pw.id}" title="${escapeHtml(pw.desc)}" aria-pressed="${pw.id === 'inspect' ? 'true' : 'false'}">
            <span class="gpc-icon" aria-hidden="true">${pw.icon}</span>
            <span>${escapeHtml(pw.short)}</span>
          </button>
        `).join('')}
        <button type="button" class="genesis-power-chip is-apoc" data-gen-apoc="crack-core" title="Scheur de planeetkern met gloeiende magmabreuken">
          <span class="gpc-icon" aria-hidden="true">💥</span>
          <span>Kern</span>
        </button>
        <button type="button" class="genesis-power-chip is-restore" data-gen-apoc="restore-world" title="Herstel natuur, gebouwen, kraters en kern">
          <span class="gpc-icon" aria-hidden="true">↺</span>
          <span>Herstel</span>
        </button>
      </div>

      <!-- Floating Return-to-Genesis Pill (visible when in FPS Dive) -->
      <button type="button" class="genesis-return-pill is-hidden" id="genesis-return-pill" aria-label="Terug naar Genesis overzicht">
        <span aria-hidden="true">←</span>
        <span>Terug naar Genesis</span>
      </button>
    `;

    document.body.appendChild(root);
    this._root = root;
    this._togglePill = root.querySelector('#genesis-toggle-pill');
    this._panel = root.querySelector('#genesis-panel');
    this._quickbar = root.querySelector('#genesis-quickbar');
    this._returnPill = root.querySelector('#genesis-return-pill');

    this._refs = {
      subtitle: root.querySelector('#gen-subtitle'),
      liveClock: root.querySelector('#gen-live-clock'),
      seedInput: root.querySelector('#gen-seed-input'),
      pauseBtn: root.querySelector('#gen-btn-pause'),
      seasonSel: root.querySelector('#gen-sel-season'),
      weatherSel: root.querySelector('#gen-sel-weather'),
      volcanoChk: root.querySelector('#gen-chk-volcanoes'),
      powerHint: root.querySelector('#gen-power-hint'),
      habPill: root.querySelector('#gen-hab-pill'),
      habPillScore: root.querySelector('#gen-hab-pill-score'),
      habPillGrade: root.querySelector('#gen-hab-pill-grade'),
      habPillStalls: root.querySelector('#gen-hab-pill-stalls'),
      diagBadge: root.querySelector('#gen-diag-badge'),
      diagMeter: root.querySelector('#gen-diag-meter'),
      diagMeterFill: root.querySelector('#gen-diag-meter-fill'),
      diagFactors: root.querySelector('#gen-diag-factors'),
      diagStalls: root.querySelector('#gen-diag-stalls'),
      healingPulseBtn: root.querySelector('#gen-btn-healing-pulse'),
      observerCamBtn: root.querySelector('#gen-btn-observer-cam'),
      runSweepBtn: root.querySelector('#gen-btn-run-sweep'),
      rivalGodBtn: root.querySelector('#gen-btn-rival-god'),
      sweepResult: root.querySelector('#gen-sweep-result'),
      dynastySummary: root.querySelector('#gen-dynasty-summary'),
      whisperInput: root.querySelector('#gen-whisper-input'),
      whisperSend: root.querySelector('#gen-whisper-send'),
      chronicleCount: root.querySelector('#gen-chronicle-count'),
      chronicleList: root.querySelector('#gen-chronicle-list'),
      tribesList: root.querySelector('#gen-tribes-list'),
      scenariosList: root.querySelector('#gen-scenarios-list'),
      slotsList: root.querySelector('#gen-slots-list'),
      eraBadge: root.querySelector('#gen-stat-era-badge'),
      stats: {
        epoch: root.querySelector('#gen-st-epoch'),
        era: root.querySelector('#gen-st-era'),
        day: root.querySelector('#gen-st-day'),
        alive: root.querySelector('#gen-st-alive'),
        tribes: root.querySelector('#gen-st-tribes'),
        buildings: root.querySelector('#gen-st-buildings'),
        wars: root.querySelector('#gen-st-wars'),
        births: root.querySelector('#gen-st-births'),
        deaths: root.querySelector('#gen-st-deaths'),
      },
      evo: {
        eraLabel: root.querySelector('#gen-evo-era-label'),
        statusBadge: root.querySelector('#gen-evo-status-badge'),
        kardashevVal: root.querySelector('#gen-evo-kardashev-val'),
        kardashevBar: root.querySelector('#gen-evo-kardashev-bar'),
        kardashevFill: root.querySelector('#gen-evo-kardashev-fill'),
        pop: root.querySelector('#gen-evo-pop'),
        energy: root.querySelector('#gen-evo-energy'),
        nextEraBtn: root.querySelector('#gen-btn-evo-next-era'),
        speciesName: root.querySelector('#gen-dna-species-name'),
        mutateBtn: root.querySelector('#gen-btn-evo-mutate'),
        speciesCount: root.querySelector('#gen-evo-species-count'),
        phyloList: root.querySelector('#gen-phylo-list'),
        dnaSliders: {},
        dnaVals: {},
      },
      geo: {
        armsLabel: root.querySelector('#gen-geo-arms-label'),
        armsMeter: root.querySelector('#gen-geo-arms-meter'),
        armsFill: root.querySelector('#gen-geo-arms-fill'),
        alliances: root.querySelector('#gen-geo-alliances'),
        wars: root.querySelector('#gen-geo-wars'),
        trade: root.querySelector('#gen-geo-trade'),
        fleets: root.querySelector('#gen-geo-fleets'),
        factions: root.querySelector('#gen-geo-factions'),
      },
      filters: {
        toggleBtn: root.querySelector('#gen-btn-filters-toggle'),
        alertBox: root.querySelector('#gen-filter-alert'),
        defenseVal: root.querySelector('#gen-defense-val'),
        defenseBar: root.querySelector('#gen-defense-bar'),
        defenseFill: root.querySelector('#gen-defense-fill'),
        defenseBtn: root.querySelector('#gen-btn-defense-activate'),
      },
      cosmos: {
        penalty: root.querySelector('#gen-cosmos-penalty'),
        kardashevVal: root.querySelector('#gen-cosmos-kardashev-val'),
        kardashevBar: root.querySelector('#gen-cosmos-kardashev-bar'),
        kardashevFill: root.querySelector('#gen-cosmos-kardashev-fill'),
        megacities: root.querySelector('#gen-cos-megacities'),
        ring: root.querySelector('#gen-cos-ring'),
        dyson: root.querySelector('#gen-cos-dyson'),
        colonies: root.querySelector('#gen-cos-colonies'),
        fleets: root.querySelector('#gen-cos-fleets'),
        carved: root.querySelector('#gen-cos-carved'),
        activeBody: root.querySelector('#gen-cosmos-active-body'),
        bodiesWrap: root.querySelector('#gen-cosmos-bodies'),
        restoreBtn: root.querySelector('#gen-btn-cosmos-restore'),
      },
      sliders: {},
      vals: {},
    };

    for (const g of EVO_GENES) {
      this._refs.evo.dnaSliders[g.key] = root.querySelector(`#gen-dna-sl-${g.key}`);
      this._refs.evo.dnaVals[g.key] = root.querySelector(`#gen-dna-val-${g.key}`);
    }

    for (const key of ['speed', 'hour', 'water', 'relief', 'temp', 'moist', 'clouds', 'atmosphere', 'rings', 'eclipse', 'biolum', 'nightLights', 'biodiversity']) {
      this._refs.sliders[key] = root.querySelector(`#gen-sl-${key}`);
      this._refs.vals[key] = root.querySelector(`#gen-val-${key}`);
    }
  }

  _sliderHtml(key, label, min, max, step, value, initialText) {
    return `
      <div class="genesis-slider-row">
        <div class="genesis-slider-label">
          <strong>${escapeHtml(label)}</strong>
          <span class="genesis-slider-val" id="gen-val-${key}">${escapeHtml(initialText)}</span>
        </div>
        <input type="range" class="genesis-range" id="gen-sl-${key}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${escapeHtml(label)}" />
      </div>
    `;
  }

  // ---------- Event Wiring ----------

  _bindEvents(signal) {
    const root = this._root;
    if (!root) return;

    // Toggle & close
    this._togglePill?.addEventListener('click', () => this.toggleOpen(), { signal });
    root.querySelector('#gen-btn-close')?.addEventListener('click', () => this.setOpen(false), { signal });

    // Return from FPS dive pill
    this._returnPill?.addEventListener('click', () => {
      this.setInFpsDive(false);
      this._onReturnFromFps?.();
    }, { signal });

    // Tabs
    root.querySelectorAll('[data-gen-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.setTab(btn.dataset.genTab), { signal });
    });

    // Power selectors (both panel cards & quickbar chips)
    root.querySelectorAll('[data-gen-power]').forEach((btn) => {
      btn.addEventListener('click', () => this.setPower(btn.dataset.genPower), { signal });
    });

    // Apocalypse / Destroy immediate actions
    root.querySelectorAll('[data-gen-apoc]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleApocalypseAction(btn.dataset.genApoc), { signal });
    });

    // Prominent FPS Dive button
    root.querySelector('#gen-btn-dive-fps')?.addEventListener('click', () => this._enterFpsDefault(), { signal });

    // Seed controls
    const applySeed = () => {
      const raw = Number(this._refs.seedInput?.value);
      const next = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : Math.floor(Math.random() * 899999) + 10000;
      this._planet?.setSeed?.(next);
      this._dynasties.clear();
      this._lastEraName = null;
      this._lastChronicleYear = null;
      this._oralDecayTick = 0;
      this._syncControlsFromPlanet();
      this._renderDiagnostics();
      this._renderTelemetry();
      this._renderTribes();
      this._toast(`✦ Nieuwe wereld seed: ${next}`, 'ok', 1800);
      this._syncHud();
    };
    root.querySelector('#gen-seed-apply')?.addEventListener('click', applySeed, { signal });
    this._refs.seedInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applySeed();
      }
    }, { signal });
    root.querySelector('#gen-seed-rnd')?.addEventListener('click', () => {
      const rnd = Math.floor(Math.random() * 899999) + 10000;
      if (this._refs.seedInput) this._refs.seedInput.value = String(rnd);
      applySeed();
    }, { signal });

    // Pause
    this._refs.pauseBtn?.addEventListener('click', () => {
      const p = this._planet;
      if (!p) return;
      const next = !p.paused;
      p.setPaused?.(next);
      this._syncPauseBtn();
      this._syncHud();
    }, { signal });

    // Sliders
    const bindSlider = (key, handler) => {
      const el = this._refs.sliders[key];
      if (!el) return;
      el.addEventListener('input', () => {
        const val = parseFloat(el.value);
        if (!Number.isFinite(val)) return;
        this._clearEvaluatorBindings(SLIDER_BINDING_KEYS[key] || [key]);
        handler(val);
        this._updateSliderLabel(key, val);
        if (key === 'water' || key === 'temp' || key === 'moist' || key === 'biodiversity') {
          this._renderDiagnostics();
        }
      }, { signal });
    };

    bindSlider('speed', (v) => {
      this._planet?.setSpeed?.(v);
      if (v > 0 && this._planet?.paused) {
        this._planet.setPaused?.(false);
        this._syncPauseBtn();
      }
    });
    bindSlider('hour', (v) => this._planet?.setHour?.(v));
    bindSlider('water', (v) => this._planet?.setWaterOverride?.(v));
    bindSlider('relief', (v) => this._planet?.setTerrain?.(v));
    bindSlider('temp', (v) => {
      const moist = parseFloat(this._refs.sliders.moist?.value ?? '0');
      this._planet?.setClimate?.(v, Number.isFinite(moist) ? moist : 0);
    });
    bindSlider('moist', (v) => {
      const temp = parseFloat(this._refs.sliders.temp?.value ?? '0');
      this._planet?.setClimate?.(Number.isFinite(temp) ? temp : 0, v);
    });
    bindSlider('clouds', (v) => this._planet?.setCloudOpacity?.(v));
    bindSlider('atmosphere', (v) => this._planet?.setAtmosphere?.(v));
    bindSlider('rings', (v) => this._planet?.setRings?.(v));
    bindSlider('eclipse', (v) => this._planet?.setEclipse?.(v));
    bindSlider('biolum', (v) => this._planet?.setBioluminescence?.(v));
    bindSlider('nightLights', (v) => this._planet?.setNightLights?.(v));
    bindSlider('biodiversity', (v) => this._planet?.setBiodiversity?.(v));

    // Habitability pill in Architect jumps to Beschaving diagnostics
    this._refs.habPill?.addEventListener('click', () => {
      this.setTab('beschaving');
      this._refs.diagBadge?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }, { signal });

    // Season & Weather selects
    this._refs.seasonSel?.addEventListener('change', () => {
      this._clearEvaluatorBindings(['season']);
      this._season = this._refs.seasonSel.value || 'auto';
      this._planet?.setSeason?.(this._season);
      this._renderDiagnostics();
      this._syncHud();
    }, { signal });

    this._refs.weatherSel?.addEventListener('change', () => {
      this._weather = this._refs.weatherSel.value || 'clear';
      this._planet?.setWeather?.(this._weather);
      this._renderDiagnostics();
      this._syncHud();
    }, { signal });

    // Volcanoes toggle
    this._refs.volcanoChk?.addEventListener('change', () => {
      this._planet?.setVolcanoes?.(!!this._refs.volcanoChk.checked);
      this._renderDiagnostics();
      this._syncHud();
    }, { signal });

    // Diagnostics 1-click fix buttons
    this._refs.diagStalls?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-gen-fix-action]');
      if (!btn) return;
      this.applyDiagnosticFix(btn.dataset.genFixAction);
    }, { signal });

    // Healing-Land 1-click Kraters -> Meren pulse button
    this._refs.healingPulseBtn?.addEventListener('click', () => {
      this.triggerHealingPulse(0.55);
    }, { signal });

    // Phase 3 Director & Simulatie buttons
    this._refs.observerCamBtn?.addEventListener('click', () => {
      this.toggleObserverCamera();
    }, { signal });
    this._refs.runSweepBtn?.addEventListener('click', () => {
      this.runSweep(45);
    }, { signal });
    this._refs.rivalGodBtn?.addEventListener('click', () => {
      this.toggleRivalGod();
    }, { signal });

    // God Whisper preset buttons & custom input
    root.querySelectorAll('[data-gen-whisper]').forEach((btn) => {
      btn.addEventListener('click', () => this.sendGodWhisper(btn.dataset.genWhisper), { signal });
    });
    const sendCustomWhisper = () => {
      const val = this._refs.whisperInput?.value?.trim?.() ?? '';
      if (!val) return;
      this.sendGodWhisper(val);
      if (this._refs.whisperInput) this._refs.whisperInput.value = '';
    };
    this._refs.whisperSend?.addEventListener('click', sendCustomWhisper, { signal });
    this._refs.whisperInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendCustomWhisper();
      }
    }, { signal });

    // Global Civ actions
    root.querySelectorAll('[data-gen-civ]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleGlobalCivAction(btn.dataset.genCiv), { signal });
    });
    root.querySelector('#gen-btn-refresh-tribes')?.addEventListener('click', () => {
      this._renderTelemetry();
      this._renderDiagnostics();
      this._renderGeopolitics();
      this._renderGreatFilters();
      this._renderTribes();
    }, { signal });

    // Evolution tab controls
    root.querySelectorAll('[data-gen-evo-preset]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleEvoPreset(btn.dataset.genEvoPreset), { signal });
    });
    root.querySelectorAll('[data-gen-evo-scale]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleEvoScale(Number(btn.dataset.genEvoScale)), { signal });
    });
    this._refs.evo?.nextEraBtn?.addEventListener('click', () => this._handleEvoNextEra(), { signal });
    this._refs.evo?.mutateBtn?.addEventListener('click', () => this._handleEvoMutate(), { signal });
    for (const g of EVO_GENES) {
      const el = this._refs.evo?.dnaSliders?.[g.key];
      if (!el) continue;
      el.addEventListener('input', () => {
        const parsed = Number(el.value);
        const val = clamp(Math.round(Number.isFinite(parsed) ? parsed : 50), 0, 100);
        if (this._refs.evo?.dnaVals?.[g.key]) {
          this._refs.evo.dnaVals[g.key].textContent = String(val);
        }
        const evo = this.getEvolution();
        if (evo && typeof evo.setGene === 'function') {
          const sel = evo.getSelectedSpecies?.();
          const st = evo.getState?.() ?? {};
          const sid = sel?.id ?? st.selectedSpeciesId ?? st.selectedId ?? null;
          if (sid !== null && sid !== undefined) {
            evo.setGene(sid, g.key, val / 100);
          }
        }
      }, { signal });
    }
    this._refs.evo?.phyloList?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-gen-evo-species]');
      if (!btn) return;
      const sid = btn.dataset.genEvoSpecies;
      const evo = this.getEvolution();
      if (!evo || typeof evo.selectSpecies !== 'function') return;
      evo.selectSpecies(sid);
      this._renderEvolution();
      this._syncHud();
    }, { signal });

    // Great Filters & Planetary Defense controls
    this._refs.filters?.toggleBtn?.addEventListener('click', () => {
      const geo = this.getGeopolitics();
      if (!geo || typeof geo.setFiltersEnabled !== 'function') {
        this._toast('Great Filters-engine is nog niet gekoppeld', 'warn', 1900);
        return;
      }
      const cur = typeof geo.areFiltersEnabled === 'function' ? geo.areFiltersEnabled() : !!geo.getState?.()?.filtersEnabled;
      const next = !!geo.setFiltersEnabled(!cur);
      this._renderGreatFilters();
      this.logChronicle(next ? '⚠' : '🕊', `Great Filters ${next ? 'ingeschakeld' : 'uitgeschakeld'}`, 'civ');
      this._toast(next ? '⚠ Great Filters ingeschakeld' : '🕊 Great Filters uitgeschakeld', next ? 'warn' : 'ok', 1800);
      this._syncHud();
    }, { signal });
    this._refs.filters?.defenseBtn?.addEventListener('click', () => {
      const geo = this.getGeopolitics();
      if (!geo || typeof geo.activatePlanetaryDefense !== 'function') {
        this._toast('🛡 Planetaire Verdediging is nog niet gekoppeld', 'warn', 1900);
        return;
      }
      const res = geo.activatePlanetaryDefense() ?? {};
      const shieldPct = Math.round(clamp(Number(res.shield ?? geo.getState?.()?.shield ?? 0), 0, 100));
      if (res.resolved) {
        this.logChronicle('🛡', `Crisis geneutraliseerd! Schild ${shieldPct}%`, 'fix');
        this._toast(`🛡 Crisis afgewend! Schild ${shieldPct}%`, 'ok', 2200);
      } else {
        this.logChronicle('🛡', `Planetaire Verdediging geactiveerd (schild ${shieldPct}%)`, 'fix');
        this._toast(`🛡 Schild verhoogd naar ${shieldPct}%`, 'ok', 1800);
      }
      this._renderGreatFilters();
      this._renderGeopolitics();
      this._renderEvolution();
      this._syncHud();
    }, { signal });
    root.querySelectorAll('[data-gen-filter-trigger]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.genFilterTrigger;
        const geo = this.getGeopolitics();
        if (!geo || typeof geo.triggerFilter !== 'function') {
          this._toast('Great Filters-engine is nog niet gekoppeld', 'warn', 1900);
          return;
        }
        const crisis = geo.triggerFilter(fid);
        if (crisis) {
          const icon = crisis.icon || '⚠';
          const name = crisis.name || fid;
          this.logChronicle(icon, `Great Filter actief: ${name}`, 'apocalypse');
          this._toast(`${icon} Great Filter: ${name}!`, 'warn', 2400);
        }
        this._renderGreatFilters();
        this._renderGeopolitics();
        this._renderEvolution();
        this._syncHud();
      }, { signal });
    });

    // Cosmos body focus / dive / restore controls
    this._refs.cosmos?.bodiesWrap?.addEventListener('click', (e) => {
      const focusBtn = e.target.closest?.('[data-gen-cosmos-focus]');
      if (focusBtn) {
        this._handleCosmosFocus(focusBtn.dataset.genCosmosFocus);
        return;
      }
      const diveBtn = e.target.closest?.('[data-gen-cosmos-dive]');
      if (diveBtn) {
        this._handleCosmosDive(diveBtn.dataset.genCosmosDive);
      }
    }, { signal });
    this._refs.cosmos?.restoreBtn?.addEventListener('click', () => this._handleCosmosRestore(), { signal });

    // Delegated clicks for tribes, scenarios, slots
    this._refs.tribesList?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-gen-tribe-action]');
      if (!btn) return;
      const tid = Number(btn.dataset.tribeId);
      const act = btn.dataset.genTribeAction;
      if (Number.isFinite(tid)) this._handleTribeAction(tid, act);
    }, { signal });

    this._refs.scenariosList?.addEventListener('click', (e) => {
      const card = e.target.closest?.('[data-gen-scenario]');
      if (!card) return;
      this.applyScenario(card.dataset.genScenario);
    }, { signal });

    this._refs.slotsList?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-gen-slot-action]');
      if (!btn) return;
      const idx = Number(btn.dataset.slotIdx);
      const act = btn.dataset.genSlotAction;
      if (act === 'save') this.saveWorldSlot(idx);
      else if (act === 'load') this.loadWorldSlot(idx);
      else if (act === 'delete') this.deleteWorldSlot(idx);
    }, { signal });

    // Canvas raycasting listeners (delegated on document so canvas swaps stay safe)
    document.addEventListener('pointerdown', (e) => this._onPointerDown(e), { signal, passive: true });
    document.addEventListener('pointerup', (e) => this._onPointerUp(e), { signal, passive: true });
    document.addEventListener('pointercancel', () => { this._pointerDown = null; }, { signal, passive: true });

    // Escape closes armed power first (never breaks OrbitControls)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this._power !== 'inspect' && !this._inFpsDive) {
        this.setPower('inspect');
      }
    }, { signal });

    // Gate telemetry & observer timers when tab is hidden & clear stale pointer drags on blur/hide
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._pointerDown = null;
      this._syncTelemetryTimer();
      this._syncObserverTimer();
      if (!document.hidden && this._open && !this._inFpsDive) {
        if (this._tab === 'beschaving') {
          this._renderTelemetry();
          this._renderDiagnostics();
          this._renderGeopolitics();
          this._renderGreatFilters();
          this._renderTribes();
          this._syncDirectorUi();
        } else if (this._tab === 'evolutie') {
          this._renderEvolution();
        } else if (this._tab === 'kosmos') {
          this._renderCosmos();
        } else if (this._tab === 'architect') {
          this._syncLiveReadouts();
          this._renderDiagnostics();
        }
      }
    }, { signal });
    window.addEventListener('blur', () => { this._pointerDown = null; }, { signal });
  }

  // ---------- UI Sync ----------

  _syncVisibility() {
    if (!this._root) return;
    if (typeof document !== 'undefined') {
      document.body?.classList.toggle('eden-genesis-mode', !this._inFpsDive);
      document.body?.classList.toggle('genesis-drawer-open', !this._inFpsDive && this._open);
    }
    if (this._inFpsDive) {
      this._togglePill?.classList.add('is-hidden');
      this._panel?.classList.add('is-closed', 'is-hidden');
      this._quickbar?.classList.add('is-hidden');
      this._returnPill?.classList.remove('is-hidden');
      return;
    }

    this._returnPill?.classList.add('is-hidden');
    this._togglePill?.classList.remove('is-hidden');
    this._togglePill?.setAttribute('aria-expanded', this._open ? 'true' : 'false');
    this._panel?.classList.remove('is-hidden');
    this._panel?.classList.toggle('is-closed', !this._open);
    this._quickbar?.classList.toggle('is-hidden', !this._open);
  }

  _syncPowerUi() {
    if (this._root) {
      this._root.querySelectorAll('[data-gen-power]').forEach((el) => {
        const active = el.dataset.genPower === this._power;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    if (typeof document !== 'undefined') {
      document.body?.classList.toggle('genesis-power-active', this._power !== 'inspect');
      document.body?.classList.toggle('genesis-power-dive', this._power === 'dive');
    }
    if (this._refs.powerHint) {
      const pw = GOD_POWERS.find((p) => p.id === this._power);
      this._refs.powerHint.innerHTML = pw && pw.id !== 'inspect'
        ? `<strong>${escapeHtml(pw.icon)} ${escapeHtml(pw.label)} actief:</strong> ${escapeHtml(pw.desc)}. Klik kort op de planeet (&lt;8px) of druk <code>Esc</code> voor Inspect.`
        : 'Selecteer een kracht en klik/tap kort op de planeet (&lt;8px). In <strong>Inspect</strong> blijft camera-orbit altijd vrij.';
    }
  }

  _syncPauseBtn() {
    if (!this._refs.pauseBtn) return;
    const paused = !!this._planet?.paused;
    this._refs.pauseBtn.textContent = paused ? '▶ Hervat' : '⏸ Pauze';
    this._refs.pauseBtn.classList.toggle('is-active', paused);
  }

  _updateSliderLabel(key, val) {
    const out = this._refs?.vals?.[key];
    if (!out) return;
    const v = Number(val);
    if (key === 'speed') out.textContent = `${v.toFixed(1)}×`;
    else if (key === 'hour') {
      const txt = formatHour(v);
      out.textContent = txt;
      if (this._refs.liveClock) this._refs.liveClock.textContent = txt;
    } else if (key === 'temp' || key === 'moist') {
      out.textContent = `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
    } else {
      out.textContent = v.toFixed(2);
    }
  }

  _syncControlsFromPlanet() {
    if (!this._refs?.sliders) return;
    const st = this.getState();
    const sc = GENESIS_SCENARIOS.find((s) => s.id === this._scenarioId);
    if (this._refs.subtitle) {
      this._refs.subtitle.textContent = `Seed ${st.seed} · ${sc?.name ?? 'Aangepast'}`;
    }
    if (this._refs.seedInput) this._refs.seedInput.value = String(st.seed);
    this._syncPauseBtn();

    const setSlider = (key, val) => {
      const el = this._refs.sliders[key];
      if (!el || !Number.isFinite(val)) return;
      el.value = String(val);
      this._updateSliderLabel(key, val);
    };

    setSlider('speed', st.speed);
    setSlider('hour', st.hour);
    setSlider('water', st.water);
    setSlider('relief', st.relief);
    setSlider('temp', st.temp);
    setSlider('moist', st.moist);
    setSlider('clouds', st.clouds);
    setSlider('atmosphere', st.atmosphere);
    setSlider('rings', st.rings);
    setSlider('eclipse', st.eclipse);
    setSlider('biolum', st.biolum);
    setSlider('nightLights', st.nightLights);
    setSlider('biodiversity', st.biodiversity);

    if (this._refs.seasonSel) this._refs.seasonSel.value = this._season;
    if (this._refs.weatherSel) this._refs.weatherSel.value = this._weather;
    if (this._refs.volcanoChk) this._refs.volcanoChk.checked = !!st.volcanoes;
    this._syncPowerUi();
  }

  _syncLiveReadouts() {
    const s = this._planet?.state;
    if (!s) return;
    if (this._refs.liveClock && Number.isFinite(s.hour)) {
      this._refs.liveClock.textContent = formatHour(s.hour);
    }
  }

  _renderDiagnostics() {
    const diag = this.computeDiagnostics();
    const refs = this._refs;
    const toneClass = `is-${diag.tone}`;

    if (refs.habPill) {
      refs.habPill.classList.remove('is-good', 'is-warn', 'is-crit');
      refs.habPill.classList.add(toneClass);
    }
    if (refs.habPillScore) refs.habPillScore.textContent = `${diag.score}%`;
    if (refs.habPillGrade) refs.habPillGrade.textContent = diag.grade;
    if (refs.habPillStalls) {
      const n = diag.stalls.length;
      refs.habPillStalls.textContent = n === 1 ? '1 punt' : `${n} punten`;
      refs.habPillStalls.classList.toggle('is-hidden', n === 0);
    }

    if (refs.diagBadge) {
      refs.diagBadge.textContent = `${diag.score}% · ${diag.grade}`;
      refs.diagBadge.classList.remove('is-good', 'is-warn', 'is-crit');
      refs.diagBadge.classList.add(toneClass);
    }
    if (refs.diagMeter) {
      refs.diagMeter.setAttribute('aria-valuenow', String(diag.score));
    }
    if (refs.diagMeterFill) {
      refs.diagMeterFill.style.width = `${diag.score}%`;
      refs.diagMeterFill.classList.remove('is-good', 'is-warn', 'is-crit');
      refs.diagMeterFill.classList.add(toneClass);
    }
    if (refs.diagFactors) {
      refs.diagFactors.innerHTML = diag.factors.map((f) => `
        <div class="genesis-diag-factor is-${escapeHtml(f.tone)}" title="${escapeHtml(f.label)}: ${f.score}%">
          <span class="gdf-label">${escapeHtml(f.label)}</span>
          <span class="gdf-val">${escapeHtml(f.value)}</span>
        </div>
      `).join('');
    }
    if (refs.diagStalls) {
      if (diag.stalls.length === 0) {
        refs.diagStalls.innerHTML = '<div class="genesis-diag-ok">✦ Geen knelpunten — ecosystemen en beschaving groeien gezond.</div>';
      } else {
        refs.diagStalls.innerHTML = diag.stalls.map((st) => `
          <div class="genesis-stall-row is-${escapeHtml(st.severity)}">
            <div class="genesis-stall-copy">
              <div class="genesis-stall-title"><span class="genesis-stall-dot" aria-hidden="true"></span><span>${escapeHtml(st.title)}</span></div>
              <div class="genesis-stall-reason">${escapeHtml(st.reason)}</div>
            </div>
            <button type="button" class="genesis-btn is-compact genesis-fix-btn" data-gen-fix-action="${escapeHtml(st.fixAction)}">${escapeHtml(st.fixLabel)}</button>
          </div>
        `).join('');
      }
    }
    return diag;
  }

  _renderChronicle() {
    if (this._refs.chronicleCount) {
      this._refs.chronicleCount.textContent = `${this._chronicle.length}/${CHRONICLE_MAX}`;
    }
    const host = this._refs.chronicleList;
    if (!host) return;
    if (!this._chronicle.length) {
      host.innerHTML = '<div class="genesis-empty">Nog geen gebeurtenissen vastgelegd.</div>';
      return;
    }
    host.innerHTML = this._chronicle.map((raw) => {
      const e = this._decorateChronicleEntry(raw);
      const pct = Math.round(e.clarity);
      return `
        <div class="genesis-chronicle-item is-${escapeHtml(e.kind)} is-tier-${escapeHtml(e.clarityTier)}">
          <span class="gc-icon" aria-hidden="true">${escapeHtml(e.icon)}</span>
          <span class="gc-body">
            <span class="gc-text">${escapeHtml(e.displayText)}</span>
            <span class="gc-meta">
              <span class="gc-clarity-badge is-${escapeHtml(e.clarityTier)}" title="Getuigen-helderheid: ${pct}%">${escapeHtml(e.clarityLabel)} · ${pct}%</span>
            </span>
          </span>
          <span class="gc-time">${escapeHtml(formatChronicleTime(e.ts))}</span>
        </div>
      `;
    }).join('');
  }

  _renderTelemetry() {
    const s = this._planet?.state;
    const refs = this._refs.stats;
    if (!refs || !s) return;
    const epochPct = `${Math.round(clamp(Number(s.epoch ?? 0), 0, 1) * 100)}%`;
    const era = String(s.eraName ?? 'Stone');
    if (refs.epoch) refs.epoch.textContent = epochPct;
    if (refs.era) refs.era.textContent = era;
    if (this._refs.eraBadge) this._refs.eraBadge.textContent = era;
    if (refs.day) refs.day.textContent = `${s.day ?? 1} / ${s.year ?? 1}`;
    if (refs.alive) refs.alive.textContent = String(s.alive ?? 0);
    if (refs.tribes) refs.tribes.textContent = String(s.tribes ?? 0);
    if (refs.buildings) refs.buildings.textContent = String(s.buildings ?? 0);
    if (refs.wars) refs.wars.textContent = String(s.wars ?? 0);
    if (refs.births) refs.births.textContent = String(s.births ?? 0);
    if (refs.deaths) refs.deaths.textContent = String(s.deaths ?? 0);
  }

  _renderTribes() {
    const host = this._refs.tribesList;
    const tribes = this._wasm?.getAllTribes?.(false) ?? [];
    if (this._refs.dynastySummary) {
      if (!tribes.length) {
        this._refs.dynastySummary.textContent = '0 dynastieën';
      } else {
        let sumCoh = 0;
        for (let i = 0; i < tribes.length; i++) {
          sumCoh += this._ensureDynasty(tribes[i].id).cohesion;
        }
        const avgCoh = Math.round(sumCoh / tribes.length);
        const label = tribes.length === 1 ? '1 dynastie' : `${tribes.length} dynastieën`;
        this._refs.dynastySummary.textContent = `${label} · Ø ${avgCoh}%`;
      }
    }
    if (!host) return;
    if (!tribes.length) {
      host.innerHTML = '<div class="genesis-empty">Nog geen stammen actief. Klik <strong>+ Stam</strong> of gebruik de <strong>Plaats Stam</strong> God-Power.</div>';
      return;
    }

    const seed = Number(this._planet?.state?.seed ?? this._planet?.currentSeed ?? 42071);
    host.innerHTML = tribes.map((t) => {
      const hex = rgbToHex(t.color);
      const dyn = this._ensureDynasty(t.id);
      const ethosKey = DYNASTY_ETHOS_KEYS[dyn.ethos] || 'peaceful';
      const prof = this._emergentCiv.getTribeProfile(t.id, seed);
      const arch = prof.archetype;
      const lang = prof.language;
      return `
        <div class="genesis-tribe-card">
          <div class="genesis-tribe-head">
            <span class="genesis-tribe-name">
              <span class="genesis-tribe-swatch" style="background:${hex};color:${hex};"></span>
              <span>Stam #${t.id + 1}</span>
            </span>
            <span class="genesis-tribe-members">${t.memberCount ?? 0} leden</span>
          </div>
          <div class="genesis-archetype-row">
            <span class="genesis-archetype-badge is-${escapeHtml(arch.id)}" style="--arch-voxel:${escapeHtml(arch.voxelColor)};--arch-accent:${escapeHtml(arch.accentHex)};" title="${escapeHtml(arch.title)}: ${escapeHtml(arch.motto)}">
              <span class="gab-dot" aria-hidden="true"></span>
              <span>${escapeHtml(arch.name)}</span>
            </span>
            <span class="genesis-archetype-title">${escapeHtml(arch.title)}</span>
          </div>
          <div class="genesis-lang-row">
            <div class="genesis-lang-head">
              <span class="genesis-lang-name">🗣 ${escapeHtml(lang.name)}</span>
              <span class="genesis-lang-capital" title="Hoofdstad">🏛 ${escapeHtml(lang.capital)}</span>
            </div>
            <div class="genesis-lang-greeting">“${escapeHtml(lang.greeting)}”</div>
          </div>
          <div class="genesis-dynasty-row">
            <div class="genesis-dynasty-head">
              <span class="genesis-dynasty-founder">👑 ${escapeHtml(dyn.founder)}</span>
              <span class="genesis-dynasty-ethos is-${ethosKey}">${escapeHtml(dyn.ethos)}</span>
            </div>
            <div class="genesis-dynasty-meta">
              <span>Jaar ${dyn.foundedYear}</span>
              <span>· Cohesie ${dyn.cohesion}%</span>
            </div>
            <div class="genesis-dynasty-motto">“${escapeHtml(dyn.motto)}”</div>
          </div>
          <div class="genesis-tribe-res">
            <span title="Voedsel">🌾 ${Math.floor(t.food ?? 0)}</span>
            <span title="Hout">🪵 ${Math.floor(t.wood ?? 0)}</span>
            <span title="Steen">🪨 ${Math.floor(t.stone ?? 0)}</span>
            <span title="Metaal">⚙ ${Math.floor(t.metal ?? 0)}</span>
          </div>
          <div class="genesis-tribe-actions">
            <button type="button" class="genesis-btn is-compact" data-gen-tribe-action="follow" data-tribe-id="${t.id}">Volg</button>
            <button type="button" class="genesis-btn is-compact" data-gen-tribe-action="resources" data-tribe-id="${t.id}">+Res</button>
            <button type="button" class="genesis-btn is-compact" data-gen-tribe-action="tech" data-tribe-id="${t.id}">Tech+</button>
            <button type="button" class="genesis-btn is-compact is-active" data-gen-tribe-action="dive" data-tribe-id="${t.id}">Land FPS</button>
          </div>
        </div>
      `;
    }).join('');
  }

  _renderScenarios() {
    const host = this._refs.scenariosList;
    if (!host) return;
    host.innerHTML = GENESIS_SCENARIOS.map((sc) => `
      <button type="button" class="genesis-scenario-card ${sc.id === this._scenarioId ? 'is-active' : ''}" data-gen-scenario="${sc.id}">
        <div class="genesis-scenario-head">
          <span>${escapeHtml(sc.name)}</span>
          <span class="genesis-scenario-seed">SEED ${sc.seed}</span>
        </div>
        <div class="genesis-scenario-desc">${escapeHtml(sc.desc)}</div>
      </button>
    `).join('');
  }

  _renderSlots() {
    const host = this._refs.slotsList;
    if (!host) return;
    const slots = this._readSlots();
    host.innerHTML = slots.map((snap, idx) => {
      if (!snap) {
        return `
          <div class="genesis-slot-card">
            <div class="genesis-slot-meta">
              <span class="genesis-slot-title">Slot ${idx + 1} — Leeg</span>
              <span class="genesis-slot-sub">Klaar voor snapshot</span>
            </div>
            <div class="genesis-slot-actions">
              <button type="button" class="genesis-btn is-compact is-active" data-gen-slot-action="save" data-slot-idx="${idx}">Opslaan</button>
            </div>
          </div>
        `;
      }
      const chronCount = Array.isArray(snap.chronicle) ? snap.chronicle.length : 0;
      const chronSuffix = chronCount > 0 ? ` · ${chronCount} kroniek` : '';
      const hasExpSummary = snap.evoEraIndex !== null && snap.evoEraIndex !== undefined;
      const kardVal = snap.evoKardashev !== null && snap.evoKardashev !== undefined && Number.isFinite(Number(snap.evoKardashev))
        ? Number(snap.evoKardashev).toFixed(2)
        : null;
      const expSuffix = hasExpSummary
        ? ` · Era ${snap.evoEraIndex}${kardVal !== null ? ` (K ${kardVal})` : ''}`
        : (kardVal !== null ? ` · K ${kardVal}` : '');
      return `
        <div class="genesis-slot-card is-filled">
          <div class="genesis-slot-meta">
            <span class="genesis-slot-title">Slot ${idx + 1}: ${escapeHtml(snap.name)}</span>
            <span class="genesis-slot-sub">${escapeHtml(formatTimestamp(snap.timestamp))}</span>
          </div>
          <div class="genesis-slot-sub">
            Seed ${snap.seed} · ${snap.tribeCount ?? 0} stammen · ${escapeHtml(snap.eraName ?? 'Stone')} · ${Math.round((snap.epoch ?? 0) * 100)}%${expSuffix}${chronSuffix}
          </div>
          <div class="genesis-slot-actions">
            <button type="button" class="genesis-btn is-compact is-active" data-gen-slot-action="load" data-slot-idx="${idx}">Laad</button>
            <button type="button" class="genesis-btn is-compact" data-gen-slot-action="save" data-slot-idx="${idx}">Overschrijf</button>
            <button type="button" class="genesis-btn is-compact is-danger" data-gen-slot-action="delete" data-slot-idx="${idx}">Wis</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // ---------- Evolution, Geopolitics, Great Filters & Cosmos ----------

  _extractSpeciesList(evo) {
    if (!evo) return [];
    try {
      const flat = evo.getSpeciesList?.();
      if (Array.isArray(flat) && flat.length > 0) return flat;
    } catch {
      // Fall through to phylogenetic tree
    }
    try {
      const tree = evo.getPhylogeneticTree?.();
      if (!tree) return [];
      const out = [];
      const visit = (node, fallbackGen = 0, fallbackParent = null) => {
        if (!node || typeof node !== 'object') return;
        const entry = {
          ...node,
          generation: node.generation ?? fallbackGen,
          parentName: node.parentName ?? fallbackParent,
        };
        if (entry.id !== undefined) out.push(entry);
        const kids = node.children;
        if (Array.isArray(kids)) {
          for (const child of kids) visit(child, (entry.generation ?? 0) + 1, entry.name ?? null);
        }
      };
      if (Array.isArray(tree)) {
        for (const n of tree) visit(n, 0, null);
      } else if (Array.isArray(tree.nodes)) {
        return tree.nodes;
      } else {
        visit(tree, 0, null);
      }
      return out;
    } catch {
      return [];
    }
  }

  _renderEvolution() {
    const refs = this._refs?.evo;
    if (!refs) return;
    const evo = this.getEvolution();
    if (!evo) {
      if (refs.statusBadge) refs.statusBadge.textContent = 'OFFLINE';
      if (refs.phyloList) {
        refs.phyloList.innerHTML = '<div class="genesis-empty">Evolutie-engine nog niet gekoppeld (wacht op <code>__edenGenesisExp.evolution</code>).</div>';
      }
      return;
    }

    const st = evo.getState?.() ?? {};
    const eraObj = evo.getActiveEra?.() ?? null;
    const eraIdx = clamp(Math.floor(Number(st.eraIndex ?? eraObj?.index ?? 0) || 0), 0, 9);
    const eraName = String(eraObj?.name ?? st.eraName ?? 'Oersoep (Eencellig)');
    const eraIcon = String(eraObj?.icon ?? EVO_STAGE_ICONS[eraObj?.stage ?? 0] ?? '🦠');
    const kard = clamp(Number(st.kardashev ?? 0) || 0, 0, 2);
    const kardPct = clamp((kard / 2) * 100, 0, 100);
    const popVal = st.population ?? st.macroPopulation ?? 0;
    const energyVal = st.energyWatts ?? st.energy ?? 0;
    const scaleVal = Number(evo.getTimeScale?.() ?? st.timeScale ?? 1) || 1;
    const activePreset = st.presetId ?? st.startPreset ?? null;

    if (refs.eraLabel) refs.eraLabel.textContent = `${eraIcon} Era ${eraIdx} / 9 · ${eraName}`;
    if (refs.statusBadge) refs.statusBadge.textContent = `${scaleVal}×`;
    if (refs.kardashevVal) refs.kardashevVal.textContent = `${kard.toFixed(2)} / 2.00`;
    if (refs.kardashevBar) refs.kardashevBar.setAttribute('aria-valuenow', String(Math.round(kard * 100)));
    if (refs.kardashevFill) refs.kardashevFill.style.width = `${kardPct.toFixed(1)}%`;
    if (refs.pop) refs.pop.textContent = formatMacroPopLocal(popVal);
    if (refs.energy) refs.energy.textContent = formatEnergyWattsLocal(energyVal);

    if (this._root) {
      this._root.querySelectorAll('[data-gen-evo-preset]').forEach((btn) => {
        const match = activePreset ? btn.dataset.genEvoPreset === activePreset : (
          (eraIdx === 0 && btn.dataset.genEvoPreset === 'oersoep')
          || (eraIdx === 3 && btn.dataset.genEvoPreset === 'stam')
          || (eraIdx === 7 && btn.dataset.genEvoPreset === 'kardashev1')
        );
        btn.classList.toggle('is-active', match);
        btn.setAttribute('aria-pressed', match ? 'true' : 'false');
      });
      this._root.querySelectorAll('[data-gen-evo-scale]').forEach((btn) => {
        const match = Math.abs(Number(btn.dataset.genEvoScale) - scaleVal) < 0.01;
        btn.classList.toggle('is-active', match);
        btn.setAttribute('aria-pressed', match ? 'true' : 'false');
      });
    }

    const species = this._extractSpeciesList(evo);
    const selected = evo.getSelectedSpecies?.() ?? species.find((sp) => String(sp.id) === String(st.selectedSpeciesId ?? st.selectedId)) ?? species[0] ?? null;
    const selectedId = selected?.id ?? null;

    if (refs.speciesName) {
      const selIcon = selected?.icon || (selected?.stage !== undefined ? EVO_STAGE_ICONS[selected.stage] : null) || '🧬';
      refs.speciesName.textContent = selected ? `${selIcon} ${selected.name || selected.id}` : 'Geen soort';
    }

    // Only update DNA slider DOM values if user isn't actively dragging that slider
    const genes = selected?.genes ?? selected?.dna ?? {};
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    for (const g of EVO_GENES) {
      const raw = Number(genes[g.key]);
      const pct = Number.isFinite(raw) ? clamp(Math.round(raw <= 1.001 ? raw * 100 : raw), 0, 100) : 50;
      const sl = refs.dnaSliders?.[g.key];
      const valEl = refs.dnaVals?.[g.key];
      if (sl && activeEl !== sl) sl.value = String(pct);
      if (valEl && activeEl !== sl) valEl.textContent = String(pct);
    }

    if (refs.speciesCount) {
      refs.speciesCount.textContent = species.length === 1 ? '1 soort' : `${species.length} soorten`;
    }

    if (refs.phyloList) {
      if (!species.length) {
        refs.phyloList.innerHTML = '<div class="genesis-empty">Nog geen soorten in de stamboom.</div>';
      } else {
        const byId = new Map();
        for (const sp of species) byId.set(String(sp.id), sp);
        refs.phyloList.innerHTML = species.map((sp) => {
          const isSel = selectedId !== null && String(sp.id) === String(selectedId);
          const stage = Number(sp.stage ?? 0);
          const icon = sp.icon || EVO_STAGE_ICONS[stage] || '🧬';
          const gen = Math.max(0, Math.floor(Number(sp.generation ?? 0) || 0));
          const parentObj = sp.parentId !== null && sp.parentId !== undefined ? byId.get(String(sp.parentId)) : null;
          const parentLabel = parentObj?.name || sp.parentName || (gen === 0 ? 'Oer-stam' : 'Tak');
          const spGenes = sp.genes ?? sp.dna ?? {};
          const badge = `G:${Math.round(clamp(Number(spGenes.size ?? 0.5) <= 1.001 ? Number(spGenes.size ?? 0.5) * 100 : Number(spGenes.size ?? 50), 0, 100))} S:${Math.round(clamp(Number(spGenes.speed ?? 0.5) <= 1.001 ? Number(spGenes.speed ?? 0.5) * 100 : Number(spGenes.speed ?? 50), 0, 100))} I:${Math.round(clamp(Number(spGenes.intelligence ?? 0.5) <= 1.001 ? Number(spGenes.intelligence ?? 0.5) * 100 : Number(spGenes.intelligence ?? 50), 0, 100))}`;
          const popTxt = sp.population !== undefined ? formatMacroPopLocal(sp.population) : '—';
          return `
            <button type="button" class="genesis-phylo-node ${isSel ? 'is-active' : ''}" data-gen-evo-species="${escapeHtml(sp.id)}" style="--phylo-depth:${Math.min(4, gen)}" aria-pressed="${isSel ? 'true' : 'false'}">
              <span class="gpn-head">
                <span class="gpn-name"><span aria-hidden="true">${escapeHtml(icon)}</span> ${escapeHtml(sp.name || sp.id)}</span>
                <span class="gpn-pop">${escapeHtml(popTxt)}</span>
              </span>
              <span class="gpn-meta">
                <span class="gpn-parent">Gen ${gen} · ← ${escapeHtml(parentLabel)}</span>
                <span class="gpn-dna">${escapeHtml(badge)}</span>
              </span>
            </button>
          `;
        }).join('');
      }
    }
  }

  _handleEvoPreset(presetId) {
    const evo = this.getEvolution();
    if (!evo || typeof evo.startPreset !== 'function') {
      this._toast('Evolutie-engine is nog niet gekoppeld', 'warn', 1900);
      return;
    }
    evo.startPreset(presetId);
    const meta = EVO_PRESETS.find((p) => p.id === presetId);
    const label = meta?.label ?? presetId;
    this.logChronicle(meta?.icon || '🧬', `Evolutie preset gestart: ${label}`, 'civ');
    this._toast(`${meta?.icon || '🧬'} Preset: ${label}`, 'ok', 1900);
    this.refreshExponentialPanels();
    this._syncHud();
  }

  _handleEvoScale(scale) {
    const evo = this.getEvolution();
    if (!evo || typeof evo.setTimeScale !== 'function') {
      this._toast('Evolutie-engine is nog niet gekoppeld', 'warn', 1900);
      return;
    }
    const clamped = clamp(Number(scale) || 1, 1, 1000);
    evo.setTimeScale(clamped);
    this._renderEvolution();
    this._toast(`⏱ Evolutie tijdschaal: ${clamped}×`, 'info', 1500);
    this._syncHud();
  }

  _handleEvoNextEra() {
    const evo = this.getEvolution();
    if (!evo || typeof evo.advanceEra !== 'function') {
      this._toast('Evolutie-engine is nog niet gekoppeld', 'warn', 1900);
      return;
    }
    const res = evo.advanceEra();
    const era = evo.getActiveEra?.() ?? res ?? {};
    const st = evo.getState?.() ?? {};
    const idx = st.eraIndex ?? era.index ?? 0;
    const name = era.name ?? st.eraName ?? `Era ${idx}`;
    this.logChronicle(era.icon || '⏭', `Nieuw tijdperk bereikt: Era ${idx}/9 · ${name}`, 'civ');
    this._toast(`${era.icon || '⏭'} Era ${idx}/9: ${name}`, 'ok', 2100);
    this.refreshExponentialPanels();
    this._syncHud();
  }

  _handleEvoMutate() {
    const evo = this.getEvolution();
    if (!evo || typeof evo.mutateSpecies !== 'function') {
      this._toast('Evolutie-engine is nog niet gekoppeld', 'warn', 1900);
      return;
    }
    const st = evo.getState?.() ?? {};
    const sel = evo.getSelectedSpecies?.() ?? null;
    const sid = sel?.id ?? st.selectedSpeciesId ?? st.selectedId ?? null;
    if (sid !== null && sid !== undefined && typeof evo.setGene === 'function') {
      const parentGenes = sel?.genes ?? sel?.dna ?? {};
      for (const g of EVO_GENES) {
        const el = this._refs?.evo?.dnaSliders?.[g.key];
        if (!el) continue;
        const rawVal = Number(el.value);
        if (!Number.isFinite(rawVal)) continue;
        const sliderNorm = clamp(rawVal, 0, 100) / 100;
        const parentNorm = Number(parentGenes[g.key]);
        if (!Number.isFinite(parentNorm) || Math.abs(sliderNorm - parentNorm) >= 0.01) {
          evo.setGene(sid, g.key, sliderNorm);
        }
      }
    }
    const res = evo.mutateSpecies(sid, {}, null);
    const childName = res?.child?.name || 'Nieuwe soort';
    const summary = res?.mutationSummary ? ` (${res.mutationSummary})` : '';
    this.logChronicle('🧬', `Soort gemuteerd → ${childName}${summary}`, 'civ');
    this._toast(`🧬 Nieuwe mutatie: ${childName}`, 'ok', 2100);
    this.refreshExponentialPanels();
    this._syncHud();
  }

  _renderGeopolitics() {
    const refs = this._refs?.geo;
    if (!refs) return;
    const geo = this.getGeopolitics();
    if (!geo) {
      if (refs.factions) {
        refs.factions.innerHTML = '<div class="genesis-empty">Geopolitiek-engine nog niet gekoppeld.</div>';
      }
      return;
    }
    const st = geo.getState?.() ?? {};
    const routes = Array.isArray(st.routes) ? st.routes : (geo.getActiveRoutes?.() ?? []);
    const fleetCount = Number.isFinite(Number(st.fleetCount))
      ? Number(st.fleetCount)
      : routes.filter((r) => r?.kind === 'fleet').length;
    const armsRace = clamp(Math.round(Number(st.armsRace ?? 0) || 0), 0, 100);

    if (refs.alliances) refs.alliances.textContent = String(st.allianceCount ?? 0);
    if (refs.wars) refs.wars.textContent = String(st.warCount ?? 0);
    if (refs.trade) refs.trade.textContent = String(st.tradeCount ?? 0);
    if (refs.fleets) refs.fleets.textContent = String(fleetCount);
    if (refs.armsLabel) refs.armsLabel.textContent = `Wapenwedloop ${armsRace}%`;
    if (refs.armsMeter) refs.armsMeter.setAttribute('aria-valuenow', String(armsRace));
    if (refs.armsFill) {
      refs.armsFill.style.width = `${armsRace}%`;
      refs.armsFill.classList.toggle('is-warn', armsRace >= 45 && armsRace < 75);
      refs.armsFill.classList.toggle('is-crit', armsRace >= 75);
    }

    const factions = Array.isArray(st.factions) ? st.factions : [];
    const diplomacy = Array.isArray(st.diplomacy) ? st.diplomacy : [];
    const stanceRank = { war: 3, tension: 2, allied: 1, neutral: 0 };
    if (refs.factions) {
      if (!factions.length) {
        refs.factions.innerHTML = '<div class="genesis-empty">Geen facties actief.</div>';
      } else {
        refs.factions.innerHTML = factions.map((f) => {
          const ideoId = String(f.ideology ?? f.ideologyId ?? 'harmonie');
          const ideo = IDEOLOGY_FALLBACKS[ideoId] || { name: ideoId, icon: '✦', color: '#38d9c0' };
          let stance = f.stance || f.diplomacy || null;
          if (!stance && diplomacy.length) {
            let best = null;
            for (const rel of diplomacy) {
              if (rel.a !== f.id && rel.b !== f.id) continue;
              if (!best || (stanceRank[rel.stance] ?? 0) > (stanceRank[best] ?? 0)) {
                best = rel.stance;
              }
            }
            if (best && best !== 'neutral') stance = best;
          }
          const stanceLabel = stance === 'war' ? 'Oorlog' : stance === 'allied' ? 'Bond' : stance === 'tension' ? 'Spanning' : null;
          const ideoCol = f.ideologyColor || ideo.color;
          return `
            <div class="genesis-geo-faction-row">
              <span class="ggf-name">${escapeHtml(f.name || f.id)}</span>
              <span class="ggf-badges">
                ${stanceLabel ? `<span class="ggf-stance is-${escapeHtml(stance)}">${escapeHtml(stanceLabel)}</span>` : ''}
                <span class="ggf-ideology" style="--ideo-col:${escapeHtml(ideoCol)}">${escapeHtml(f.ideologyIcon || ideo.icon)} ${escapeHtml(f.ideologyName || ideo.name)}</span>
              </span>
            </div>
          `;
        }).join('');
      }
    }
  }

  _renderGreatFilters() {
    const refs = this._refs?.filters;
    if (!refs) return;
    const geo = this.getGeopolitics();
    if (!geo) {
      if (refs.toggleBtn) {
        refs.toggleBtn.textContent = 'Filters —';
        refs.toggleBtn.classList.remove('is-active');
      }
      return;
    }
    const st = geo.getState?.() ?? {};
    const enabled = typeof geo.areFiltersEnabled === 'function' ? geo.areFiltersEnabled() : !!st.filtersEnabled;
    const shield = clamp(Math.round(Number(st.shield ?? 0) || 0), 0, 100);
    const crisis = st.activeCrisis ?? null;

    if (refs.toggleBtn) {
      refs.toggleBtn.textContent = enabled ? 'Filters AAN' : 'Filters UIT';
      refs.toggleBtn.classList.toggle('is-active', enabled);
      refs.toggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    }
    if (refs.defenseVal) refs.defenseVal.textContent = `${shield}%`;
    if (refs.defenseBar) refs.defenseBar.setAttribute('aria-valuenow', String(shield));
    if (refs.defenseFill) refs.defenseFill.style.width = `${shield}%`;

    if (refs.alertBox) {
      if (!crisis) {
        refs.alertBox.classList.add('is-hidden');
        refs.alertBox.innerHTML = '';
      } else {
        const prog = clamp(Math.round(Number(crisis.progress ?? 0) || 0), 0, 100);
        const defProg = clamp(Math.round(Number(crisis.defenseProgress ?? 0) || 0), 0, 100);
        const rawSev = crisis.severity;
        const sevText = typeof rawSev === 'number'
          ? (rawSev >= 0.75 ? 'KRITIEK' : rawSev >= 0.45 ? 'HOOG' : 'MATIG')
          : String(rawSev || 'hoog').toUpperCase();
        refs.alertBox.classList.remove('is-hidden');
        refs.alertBox.innerHTML = `
          <div class="gfa-head">
            <span>${escapeHtml(crisis.icon || '⚠')} <strong>${escapeHtml(crisis.name || crisis.id)}</strong></span>
            <span class="gfa-sev">${escapeHtml(sevText)}</span>
          </div>
          <div class="gfa-meta">Crisis ${prog}% · Verdediging ${defProg}%</div>
        `;
      }
    }
  }

  _renderCosmos() {
    const refs = this._refs?.cosmos;
    if (!refs) return;
    const cosmos = this.getCosmos();
    const evo = this.getEvolution();
    const evoSt = evo?.getState?.() ?? {};
    const st = cosmos?.getState?.() ?? null;

    // evoSt.kardashev already includes environmental & cosmos penalties — display directly without double-subtracting.
    const effectiveK = clamp(Number(evoSt.kardashev ?? 0) || 0, 0, 2);
    const penalty = Math.max(0, Number(st?.kardashevPenalty ?? 0) || 0);
    const kardPct = clamp((effectiveK / 2) * 100, 0, 100);

    if (refs.kardashevVal) refs.kardashevVal.textContent = `${effectiveK.toFixed(2)} / 2.00`;
    if (refs.kardashevBar) refs.kardashevBar.setAttribute('aria-valuenow', String(Math.round(effectiveK * 100)));
    if (refs.kardashevFill) refs.kardashevFill.style.width = `${kardPct.toFixed(1)}%`;
    if (refs.penalty) {
      if (penalty > 0.005) {
        refs.penalty.textContent = `-${penalty.toFixed(2)} schade`;
        refs.penalty.classList.remove('is-hidden');
      } else {
        refs.penalty.classList.add('is-hidden');
      }
    }

    if (refs.megacities) refs.megacities.textContent = st ? `${st.megacitiesIntact ?? 0}/${st.megacitiesTotal ?? 0}` : '0/0';
    if (refs.ring) refs.ring.textContent = st ? `${st.ringIntact ?? 0}/${st.ringTotal ?? 0}` : '0/0';
    if (refs.dyson) refs.dyson.textContent = st ? `${st.dysonIntact ?? 0}/${st.dysonTotal ?? 0}` : '0/0';
    if (refs.colonies) refs.colonies.textContent = st ? `${st.coloniesIntact ?? 0}/${st.coloniesTotal ?? 0}` : '0/0';
    if (refs.fleets) refs.fleets.textContent = st ? String(st.fleetsActive ?? 0) : '0';
    if (refs.carved) refs.carved.textContent = st ? String(st.totalBlocksCarved ?? 0) : '0';

    const activeId = st?.activeBodyId ?? 'eden';
    const activeMeta = COSMOS_BODY_CARDS.find((b) => b.id === activeId) ?? COSMOS_BODY_CARDS[0];
    const activeGrav = st?.activeGravity ?? activeMeta.gravity;
    if (refs.activeBody) {
      refs.activeBody.textContent = `${activeMeta.name.replace(/^Planeet\s+|^Voxel-Maan\s+/i, '')} · ${formatGravityLabel(activeGrav)}`;
    }
    if (refs.bodiesWrap) {
      refs.bodiesWrap.querySelectorAll('[data-gen-cosmos-card]').forEach((card) => {
        card.classList.toggle('is-active', card.dataset.genCosmosCard === activeId);
      });
    }
  }

  _handleCosmosFocus(bodyId) {
    const meta = COSMOS_BODY_CARDS.find((b) => b.id === bodyId) ?? { id: bodyId, name: bodyId, icon: '🪐' };
    const cosmos = this.getCosmos();
    if (!cosmos || typeof cosmos.focusBody !== 'function') {
      this._toast('Kosmos-engine is nog niet gekoppeld', 'warn', 1900);
      return false;
    }
    this._clearEvaluatorBindings(['zoom', 'orbit', 'focus']);
    cosmos.focusBody(bodyId, this._planet ?? this._renderer, this._renderer);
    this.logChronicle('🎯', `Kosmos focus: ${meta.name}`, 'info');
    this._toast(`🎯 Focus: ${meta.name}`, 'info', 1800);
    this._renderCosmos();
    this._syncHud();
    return true;
  }

  _handleCosmosDive(bodyId) {
    const meta = COSMOS_BODY_CARDS.find((b) => b.id === bodyId) ?? { id: bodyId, name: bodyId, gravity: 1.0 };
    const cosmos = this.getCosmos();
    if (!cosmos || typeof cosmos.diveToBody !== 'function') {
      if (bodyId === 'eden') {
        this._enterFpsDefault();
        return true;
      }
      this._toast('Kosmos-engine is nog niet gekoppeld', 'warn', 1900);
      return false;
    }
    this._clearEvaluatorBindings(['zoom', 'orbit', 'focus']);
    const res = cosmos.diveToBody(bodyId, this._planet ?? this._renderer, this._renderer) ?? {};
    if (this._planet && typeof this._planet.enterCosmosDive === 'function' && !this._planet.isFreeFly?.()) {
      this._planet.enterCosmosDive(bodyId, cosmos);
    }
    this.setInFpsDive(true);
    const grav = res.gravity ?? meta.gravity ?? 1.0;
    this._onEnterFps?.({ bodyId, gravity: grav, cosmosDive: true, result: res });
    this.logChronicle('✦', `FPS Duik naar ${meta.name} (${formatGravityLabel(grav)})`, 'info');
    this._toast(`✦ FPS Duik: ${meta.name} (${formatGravityLabel(grav)})`, 'ok', 2000);
    this._renderCosmos();
    this._syncHud();
    return true;
  }

  _handleCosmosRestore() {
    const cosmos = this.getCosmos();
    if (!cosmos) {
      this._toast('Kosmos-engine is nog niet gekoppeld', 'warn', 1900);
      return false;
    }
    if (typeof cosmos.restoreCosmos === 'function') cosmos.restoreCosmos();
    else if (typeof cosmos.restoreAll === 'function') cosmos.restoreAll();
    else {
      this._toast('Herstel-functie niet beschikbaar', 'warn', 1800);
      return false;
    }
    this.logChronicle('↺', 'Kosmos volledig hersteld (alle megastructuren & voxels)', 'fix');
    this._toast('↺ Kosmos hersteld!', 'ok', 2000);
    this.refreshExponentialPanels();
    this._syncHud();
    return true;
  }

  // ---------- Civilization Actions ----------

  _handleGlobalCivAction(action) {
    const p = this._planet;
    const w = this._wasm;
    if (!p) return;

    switch (action) {
      case 'new-tribe':
        p.createTribe?.(6);
        this.logChronicle('🏕', 'Nieuwe stam gesticht (6 kolonisten)', 'civ');
        this._toast('🏕 Nieuwe stam gesticht (6 kolonisten)', 'ok', 1800);
        break;
      case 'peace':
        p.forcePeace?.();
        this.logChronicle('☮', 'Vrede afgekondigd tussen alle stammen', 'civ');
        this._toast('☮ Vrede afgekondigd tussen alle stammen', 'ok', 1800);
        break;
      case 'war':
        p.declareWar?.();
        this.logChronicle('⚔', 'Oorlog verklaard tussen stammen', 'civ');
        this._toast('⚔ Oorlog verklaard!', 'warn', 1800);
        break;
      case 'tech': {
        const tribes = w?.getAllTribes?.(true) ?? [];
        if (tribes.length > 0 && w?.grantTechnology) {
          for (const t of tribes) {
            const cur = Number(w.getTechLevel?.(t.id) ?? 0);
            w.grantTechnology(t.id, Math.min(23, cur + 1));
          }
        } else {
          p.grantTech?.();
        }
        this.logChronicle('⚡', 'Tech-sprong toegekend aan beschaving', 'civ');
        this._toast('⚡ Tech-sprong toegekend aan beschaving', 'ok', 1800);
        break;
      }
      case 'plague':
        p.startOutbreak?.(3);
        this.logChronicle('☣', 'Plaag uitgebroken onder de bevolking', 'civ');
        this._toast('☣ Plaag uitgebroken', 'warn', 1800);
        break;
      case 'bless':
        p.blessing?.();
        this.logChronicle('✧', 'Alle stammen gezegend (+grondstoffen & flora)', 'civ');
        this._toast('✧ Alle stammen gezegend (+grondstoffen & flora)', 'ok', 2000);
        break;
      default:
        return;
    }

    w?.invalidateTribesCache?.();
    this._renderTelemetry();
    this._renderDiagnostics();
    this._renderTribes();
    this._syncHud();
  }

  _getTribeWorldDirection(tribeId) {
    const w = this._wasm;
    const r = this._renderer;
    const data = w?.getOrganismData?.();
    if (!data || !r) return null;

    let sx = 0;
    let sy = 0;
    let sz = 0;
    let count = 0;
    for (let i = 0; i < data.count; i++) {
      if (!data.alive[i] || data.tribeIds[i] !== tribeId) continue;
      const org = r.organisms?.get?.(i);
      if (org?.position) {
        sx += org.position.x;
        sy += org.position.y;
        sz += org.position.z;
        count++;
      } else if (typeof r.positionOnPlanetSurface === 'function') {
        const surf = r.positionOnPlanetSurface(data.positionsX[i], data.positionsZ[i], 0);
        if (surf?.position) {
          sx += surf.position.x;
          sy += surf.position.y;
          sz += surf.position.z;
          count++;
        }
      }
    }

    if (count === 0) return null;
    const local = new THREE.Vector3(sx / count, sy / count, sz / count).normalize();
    const world = local.clone();
    if (r.planetGroup?.quaternion) {
      world.applyQuaternion(r.planetGroup.quaternion).normalize();
    }
    return { local, world };
  }

  _handleTribeAction(tribeId, action) {
    const w = this._wasm;
    const p = this._planet;
    if (!p) return;

    if (action === 'resources') {
      w?.giveResources?.(tribeId, 120, 80, 50, 25);
      w?.invalidateTribesCache?.();
      this._renderTribes();
      this._toast(`📦 +Grondstoffen gegeven aan Stam #${tribeId + 1}`, 'ok', 1600);
      return;
    }

    if (action === 'tech') {
      const cur = Number(w?.getTechLevel?.(tribeId) ?? 0);
      w?.grantTechnology?.(tribeId, Math.min(23, cur + 1));
      w?.invalidateTribesCache?.();
      this._renderTelemetry();
      this._renderTribes();
      this._syncHud();
      this._toast(`⚡ Tech+ voor Stam #${tribeId + 1}`, 'ok', 1600);
      return;
    }

    const pos = this._getTribeWorldDirection(tribeId);
    if (action === 'follow') {
      this._clearEvaluatorBindings(['zoom', 'orbit', 'focus']);
      if (pos) {
        const worldDir = pos.world ?? pos.local;
        const latDeg = Math.asin(clamp(worldDir.y, -1, 1)) * (180 / Math.PI);
        const lonDeg = Math.atan2(worldDir.x, worldDir.z) * (180 / Math.PI);
        p.setCameraMode?.('orbit');
        p.setFocus?.(latDeg, lonDeg);
        p.setZoom?.(82);
        this._toast(`🛰 Camera volgt Stam #${tribeId + 1}`, 'info', 1600);
      } else {
        p.setCameraMode?.('tribe');
        this._toast(`🛰 Camera naar Stam-overzicht`, 'info', 1600);
      }
      return;
    }

    if (action === 'dive') {
      if (pos) {
        this._diveToWorldDir(pos.world, `Stam #${tribeId + 1}`);
      } else {
        this._enterFpsDefault();
      }
    }
  }

  // ---------- FPS Dive Helpers ----------

  _enterFpsDefault() {
    const p = this._planet;
    if (!p) return;
    const targetBiome = this._scenarioId === 'ijstijd'
      ? 'glacier'
      : this._scenarioId === 'vulkaanwereld'
        ? 'volcanic'
        : 'rainforest';
    this.setInFpsDive(true);
    p.diveToSurface?.(targetBiome, true);
    this._onEnterFps?.({ biome: targetBiome });
    this._toast(`✦ Duikt naar ${targetBiome} FPS…`, 'ok', 1800);
  }

  _diveToWorldDir(worldDir, label = 'Oppervlak') {
    const p = this._planet;
    const r = this._renderer;
    if (!p || !r) return;

    const dir = worldDir.clone().normalize();
    const probe = dir.clone().multiplyScalar(52);
    const surf = r.getSurfaceInfoAtWorldPos?.(probe);
    const surfR = surf?.surfaceRadius ?? 50.8;
    const eyeH = Number(p.fpsEyeHeight ?? 1.75);
    const targetPos = dir.clone().multiplyScalar(surfR + eyeH);

    const ref = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const targetFwd = new THREE.Vector3().crossVectors(ref, dir).normalize();

    this.setInFpsDive(true);
    if (typeof p.setFreeFly === 'function' && p.freeFlyPos) {
      p.setFreeFly(true, { diveToSurface: false, locomotionMode: 'walk' });
      p.fpsLocomotionMode = 'walk';
      p.fpsGrounded = false;
      p.freeFlyDive = {
        startPos: p.freeFlyPos.clone(),
        targetPos,
        startForward: p.freeFlyForward?.clone?.() ?? targetFwd.clone(),
        targetForward: targetFwd,
        startPitch: Number(p.freeFlyPitch ?? 0),
        targetPitch: -0.04,
        startMs: performance.now(),
        t: 0,
        dur: 1.15,
        landInWalk: true,
      };
    } else {
      p.diveToSurface?.(surf?.biome || 'rainforest', true);
    }

    this._onEnterFps?.({ biome: surf?.biome || 'rainforest', worldDir: dir });
    this._toast(`✦ FPS Duik → ${surf?.biome ? `${surf.biome} (${label})` : label}`, 'ok', 1800);
  }

  // ---------- Sphere Raycasting & God-Powers ----------

  _isPlanetCanvasTarget(target) {
    if (!target || this._root?.contains?.(target)) return false;
    const canvas = this._pipeline?.planetCanvas ?? this._renderer?.canvas;
    const orbit = this._pipeline?.orbitLayer;
    return (
      target === canvas
      || target === orbit
      || target.id === 'planet-canvas'
      || target.id === 'orbit-layer'
      || target.id === 'stage-orbit-layer'
    );
  }

  _onPointerDown(e) {
    if (this._disposed || this._inFpsDive) return;
    if (this._observerCam?.isEnabled?.() && this._isPlanetCanvasTarget(e.target)) {
      this._observerCam.yieldToUser(6);
    }
    if (this._power === 'inspect') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this._pointerDown && e.pointerId !== this._pointerDown.id) {
      // Multi-touch gesture (pinch/rotate) — never fire a God-Power
      this._pointerDown = null;
      return;
    }
    if (!this._isPlanetCanvasTarget(e.target)) return;
    this._pointerDown = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  _onPointerUp(e) {
    if (!this._pointerDown || e.pointerId !== this._pointerDown.id) return;
    const start = this._pointerDown;
    this._pointerDown = null;

    if (this._disposed || this._inFpsDive || this._power === 'inspect') return;
    const delta = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (delta >= CLICK_DELTA_PX) return; // User was orbiting, not clicking

    const hit = this._raycastPlanet(e.clientX, e.clientY);
    if (!hit) return;

    const pw = GOD_POWERS.find((g) => g.id === this._power);
    this._showClickPulse(e.clientX, e.clientY, pw?.color ?? '#38d9c0');
    this._applyPowerAtHit(this._power, hit);
  }

  _raycastPlanet(clientX, clientY) {
    const r = this._renderer;
    const mesh = r?.planetMesh || r?.planet;
    const cam = r?.camera;
    const canvas = this._pipeline?.planetCanvas ?? r?.canvas;
    if (!mesh || !cam || !canvas) return null;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this._ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this._raycaster.setFromCamera(this._ndc, cam);
    const hits = this._raycaster.intersectObject(mesh, false);
    if (!hits.length) return null;

    const hit = hits[0];
    const worldPt = hit.point.clone();
    const localPt = this._tmpLocal.copy(worldPt);
    const planetGroup = r.planetGroup;
    if (planetGroup?.worldToLocal) {
      planetGroup.updateMatrixWorld?.(true);
      planetGroup.worldToLocal(localPt);
    } else if (planetGroup?.quaternion) {
      this._tmpInvQuat.copy(planetGroup.quaternion).invert();
      localPt.applyQuaternion(this._tmpInvQuat);
    }

    const localDir = this._tmpDir.copy(localPt).normalize();
    const worldDir = this._tmpWorldDir.copy(worldPt).normalize();

    // Exact inverse of PlanetRenderer.positionOnPlanetSurface(flatX, flatZ)
    const lon = Math.atan2(localDir.z, localDir.x);
    const lat = Math.asin(clamp(localDir.y, -1, 1));
    const flatX = (lon / (Math.PI * 2)) * 100;
    const flatZ = ((lat + Math.PI / 2) / Math.PI) * 100;

    return {
      worldPt,
      worldDir: worldDir.clone(),
      localPt: localPt.clone(),
      localDir: localDir.clone(),
      flatX,
      flatZ,
    };
  }

  _applyPowerAtHit(powerId, hit) {
    const p = this._planet;
    const r = this._renderer;
    const w = this._wasm;
    if (!p || !r) return;

    switch (powerId) {
      case 'dive':
        this._diveToWorldDir(hit.worldDir, 'Gekozen plek');
        break;

      case 'tribe': {
        if (!w?.createTribe || !w?.spawnOrganism) {
          p.createTribe?.(6);
          this.logChronicle('🏕', 'God-Power: Nieuwe stam gesticht', 'power');
          break;
        }
        const tid = w.createTribe();
        if (tid === INVALID_ID) {
          this._toast('Maximaal aantal stammen bereikt', 'warn', 1800);
          return;
        }
        for (let i = 0; i < 6; i++) {
          const ox = hit.flatX + (Math.random() - 0.5) * 4.5;
          const oz = clamp(hit.flatZ + (Math.random() - 0.5) * 4.5, 4, 96);
          w.spawnOrganism(Fs.HUMANOID, ox, 0, oz, tid);
        }
        w.giveResources?.(tid, 80, 60, 30, 15);
        w.invalidateTribesCache?.();
        this.logChronicle('🏕', `God-Power: Stam #${tid + 1} gesticht (6 leden)`, 'power');
        this._renderTelemetry();
        this._renderTribes();
        this._toast(`🏕 Stam #${tid + 1} gesticht (6 leden)`, 'ok', 1900);
        break;
      }

      case 'flora': {
        if (!w?.spawnOrganism) {
          p.spawn?.('plant', 12);
          p.spawn?.('herbivore', 4);
          this.logChronicle('🌿', 'God-Power: Flora en herbivoren gezaaid', 'power');
          break;
        }
        for (let i = 0; i < 12; i++) {
          const ox = hit.flatX + (Math.random() - 0.5) * 8;
          const oz = clamp(hit.flatZ + (Math.random() - 0.5) * 8, 3, 97);
          w.spawnOrganism(Fs.PLANT, ox, 0, oz, INVALID_ID);
        }
        for (let i = 0; i < 4; i++) {
          const ox = hit.flatX + (Math.random() - 0.5) * 6;
          const oz = clamp(hit.flatZ + (Math.random() - 0.5) * 6, 3, 97);
          w.spawnOrganism(Fs.HERBIVORE, ox, 0, oz, INVALID_ID);
        }
        this.logChronicle('🌿', 'God-Power: 12 planten + 4 herbivoren gezaaid', 'power');
        this._renderTelemetry();
        this._toast('🌿 12 planten + 4 herbivoren gezaaid', 'ok', 1700);
        break;
      }

      case 'storm':
        this._weather = 'storm';
        if (this._refs.weatherSel) this._refs.weatherSel.value = 'storm';
        p.setWeather?.('storm');
        p.triggerLightning?.(1);
        this.logChronicle('⛈', 'God-Power: Stormfront geactiveerd', 'power');
        this._toast('⛈ Stormfront geactiveerd', 'info', 1800);
        break;

      case 'lightning':
        r.handleLightningStrike?.({ position: hit.localPt });
        r.particleSystem?.emitLightningFlash?.(hit.worldPt.x, hit.worldPt.y, hit.worldPt.z, 1.5);
        r.visualEffects?.triggerLightningFlash?.();
        r.visualEffects?.triggerScreenShake?.(0.55, 0.3);
        p.triggerLightning?.(1);
        this.logChronicle('⚡', 'God-Power: Blikseminslag op oppervlak', 'power');
        this._toast('⚡ Blikseminslag!', 'warn', 1300);
        break;

      case 'meteor': {
        const craters = r.terrainUniforms?.uCraters?.value;
        if (Array.isArray(craters) && craters.length > 0) {
          const cursor = Number(r.craterCursor ?? 0) % craters.length;
          craters[cursor]?.set?.(hit.localDir.x, hit.localDir.y, hit.localDir.z, 1);
          r.craterCursor = (cursor + 1) % craters.length;
          r.visualEffects?.triggerScreenShake?.(0.95, 0.48);
          r.visualEffects?.triggerLightningFlash?.();
          r.particleSystem?.emitLightningFlash?.(hit.worldPt.x, hit.worldPt.y, hit.worldPt.z, 1.6);
          r.startFire?.(null, 'terrain', hit.localPt.clone());
          p.onPlanetEvent?.('meteor');
        } else {
          p.triggerMeteor?.();
        }
        this.logChronicle('☄', 'God-Power: Meteoor ingeslagen', 'power');
        this._toast('☄ Meteoor ingeslagen!', 'warn', 1700);
        break;
      }

      case 'volcano':
        p.setVolcanoes?.(true);
        if (this._refs.volcanoChk) this._refs.volcanoChk.checked = true;
        p.triggerEruption?.(1.15);
        r.startFire?.(null, 'terrain', hit.localPt.clone());
        r.visualEffects?.triggerScreenShake?.(0.7, 0.4);
        this.logChronicle('🌋', 'God-Power: Vulkaanuitbarsting ontketend', 'power');
        this._toast('🌋 Vulkaanuitbarsting!', 'warn', 1800);
        break;

      case 'fire':
        if (typeof r.startFire === 'function') {
          r.startFire(null, 'terrain', hit.localPt.clone());
        } else {
          p.startFire?.(1);
        }
        this.logChronicle('🔥', 'God-Power: Bosbrand ontstoken', 'power');
        this._toast('🔥 Bosbrand ontstoken', 'warn', 1500);
        break;

      case 'blessing':
        p.blessing?.();
        if (w?.spawnOrganism) {
          for (let i = 0; i < 6; i++) {
            const ox = hit.flatX + (Math.random() - 0.5) * 6;
            const oz = clamp(hit.flatZ + (Math.random() - 0.5) * 6, 3, 97);
            w.spawnOrganism(Fs.PLANT, ox, 0, oz, INVALID_ID);
          }
        }
        this.logChronicle('✧', 'God-Power: Wereld gezegend (+flora & overvloed)', 'power');
        this._renderTelemetry();
        this._renderTribes();
        this._toast('✧ Wereld gezegend — overvloed & groei!', 'ok', 1900);
        break;

      case 'orbital_nuke': {
        const pd = this._pipeline?.planetDestruction;
        if (pd?.orbitalNukeAt) {
          pd.orbitalNukeAt(hit.worldPt, hit.worldDir);
        } else {
          // Graceful fallback without PlanetDestructionEngine
          const craters = r.terrainUniforms?.uCraters?.value;
          if (Array.isArray(craters) && craters.length > 0) {
            const cursor = Number(r.craterCursor ?? 0) % craters.length;
            craters[cursor]?.set?.(hit.localDir.x, hit.localDir.y, hit.localDir.z, 1);
            r.craterCursor = (cursor + 1) % craters.length;
          }
          r.triggerMeteorImpact?.();
          r.handleLightningStrike?.({ position: hit.localPt });
          r.startFire?.(null, 'terrain', hit.localPt.clone());
          r.visualEffects?.triggerScreenShake?.(1.5, 0.8);
          r.visualEffects?.triggerLightningFlash?.();
          this._toast('☢ Orbitale Nuke inslag!', 'warn', 2100);
        }
        this.logChronicle('☢', 'Apocalypse: Orbital Nuke inslag', 'apocalypse');
        this._renderTelemetry();
        break;
      }

      case 'lava_fissure': {
        const pd = this._pipeline?.planetDestruction;
        if (pd?.lavaFissureAt) {
          pd.lavaFissureAt(hit.worldPt, hit.worldDir);
        } else {
          p.setVolcanoes?.(true);
          if (this._refs.volcanoChk) this._refs.volcanoChk.checked = true;
          r.triggerVolcanoEruption?.(1.35);
          r.startFire?.(null, 'terrain', hit.localPt.clone());
          r.visualEffects?.triggerScreenShake?.(0.9, 0.45);
          this._toast('🌋 Lavaspleet geopend!', 'warn', 1900);
        }
        if (this._refs.volcanoChk) this._refs.volcanoChk.checked = true;
        this.logChronicle('🌋', 'Apocalypse: Lava Fissure geopend', 'apocalypse');
        break;
      }

      case 'dna_mutate': {
        const evo = this.getEvolution();
        if (!evo || typeof evo.mutateSpecies !== 'function') {
          this._toast('🧬 Evolutie-engine is nog niet gekoppeld', 'warn', 2000);
          break;
        }
        const evoState = evo.getState?.() ?? {};
        const selected = evo.getSelectedSpecies?.() ?? null;
        const selectedId = selected?.id ?? evoState.selectedSpeciesId ?? evoState.selectedId ?? null;
        const res = evo.mutateSpecies(selectedId, {}, hit.localDir ?? hit.worldDir);
        const childName = res?.child?.name || selected?.name || 'Soort';
        const summary = res?.mutationSummary ? ` (${res.mutationSummary})` : '';
        this.logChronicle('🧬', `DNA-Mutator: ${childName} gemuteerd${summary}`, 'power');
        this._toast(`🧬 DNA-Mutatie: ${childName}${summary}`, 'ok', 2200);
        this.refreshExponentialPanels();
        break;
      }

      default:
        break;
    }

    this._renderDiagnostics();
    this._syncHud();
  }

  _handleApocalypseAction(action) {
    const p = this._planet;
    const r = this._renderer;
    const pd = this._pipeline?.planetDestruction;
    if (!p) return;

    switch (action) {
      case 'meteor-swarm':
        if (pd?.meteorSwarm) {
          pd.meteorSwarm(7);
        } else {
          r?.triggerMeteorImpact?.();
          p.triggerMeteor?.();
          p.startFire?.(3);
          r?.visualEffects?.triggerScreenShake?.(1.1, 0.55);
          this._toast('☄ Meteorenregen ontketend!', 'warn', 2200);
        }
        this.logChronicle('☄', 'Apocalypse: Meteor Swarm (7 inslagen)', 'apocalypse');
        break;

      case 'bio-extinction':
        if (pd?.bioExtinctionWave) {
          pd.bioExtinctionWave();
        } else {
          p.startOutbreak?.(5);
          r?.visualEffects?.triggerSonarPulse?.();
          r?.visualEffects?.triggerScreenShake?.(1.0, 0.5);
          this._toast('☣ Bio-Extinctie golf geactiveerd!', 'warn', 2200);
        }
        this.logChronicle('☣', 'Apocalypse: Bio-Extinction golf', 'apocalypse');
        break;

      case 'crack-core':
        if (pd?.crackPlanetCore) {
          pd.crackPlanetCore();
        } else {
          p.setVolcanoes?.(true);
          r?.triggerVolcanoEruption?.(1.8);
          r?.triggerMeteorImpact?.();
          r?.visualEffects?.triggerScreenShake?.(1.8, 0.9);
          r?.visualEffects?.triggerLightningFlash?.();
          this._toast('💥 Planeetkern gescheurd!', 'warn', 2400);
        }
        if (this._refs.volcanoChk) this._refs.volcanoChk.checked = true;
        this.logChronicle('💥', 'Apocalypse: Crack Planet Core', 'apocalypse');
        break;

      case 'restore-world':
        if (pd?.restoreWorld) {
          pd.restoreWorld();
        } else {
          r?.voxelCrust?.clearAll?.();
          const craters = r?.terrainUniforms?.uCraters?.value;
          if (Array.isArray(craters)) {
            for (const c of craters) c?.set?.(0, 1, 0, 0);
            r.craterCursor = 0;
          }
          this._clearRendererFires(r);
          this._toast('↺ Wereld hersteld!', 'ok', 2000);
        }
        this.logChronicle('↺', 'Restore World uitgevoerd', 'apocalypse');
        this._syncControlsFromPlanet();
        break;

      default:
        return;
    }

    this._renderTelemetry();
    this._renderDiagnostics();
    this._renderTribes();
    this._syncHud();
  }

  _showClickPulse(clientX, clientY, color) {
    if (this._disposed || typeof document === 'undefined' || typeof window === 'undefined') return;
    const pulse = document.createElement('span');
    pulse.className = 'genesis-click-pulse';
    pulse.style.left = `${clientX}px`;
    pulse.style.top = `${clientY}px`;
    pulse.style.setProperty('--gen-pulse-col', color);
    document.body.appendChild(pulse);
    const tid = window.setTimeout(() => {
      this._pulseTimers.delete(tid);
      pulse.remove();
    }, 600);
    this._pulseTimers.add(tid);
  }
}
