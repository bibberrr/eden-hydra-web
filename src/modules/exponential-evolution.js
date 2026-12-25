// EDEN // Exponential Evolution Engine
// Pure JS macro-evolution, 6-gene DNA mutation, phylogenetic tree,
// 10-era Kardashev progression (Oersoep -> Dyson-Swarm) & synth telemetry.
// Zero DOM deps, zero Three.js deps, zero raw GLSL.

const MAX_SPECIES = 32;
const MAX_EVENTS = 64;
const MIN_TIME_SCALE = 1;
const MAX_TIME_SCALE = 1000;
const BASE_POPULATION = 12;
const MAX_POPULATION = 1e12;
const BASE_ENERGY_WATTS = 1e3;
const MAX_ENERGY_WATTS = 4e26;
const MAX_KARDASHEV = 2.0;

/**
 * 10 Exponential Evolution Eras (indices 0..9).
 */
export const EXPONENTIAL_ERAS = Object.freeze([
  Object.freeze({
    index: 0,
    id: 'oersoep',
    name: 'Oersoep (Eencellig)',
    kardashevMin: 0.00,
    kardashevMax: 0.02,
    stage: 0,
    icon: '🦠',
    popMin: 12,
    popMax: 5e3,
    energyMin: 1e3,
    energyMax: 4e4,
    paletteHint: '#0ea5e9',
    harmonicTension: 0.10,
    tempoBias: 0.78,
    shimmer: 0.22,
    eraDurationSec: 85,
    description: 'Zelfreplicerende oercellen in warme, mineraalrijke oeroceanen.',
  }),
  Object.freeze({
    index: 1,
    id: 'oceaan',
    name: 'Oceaanleven',
    kardashevMin: 0.02,
    kardashevMax: 0.05,
    stage: 1,
    icon: '🪼',
    popMin: 5e3,
    popMax: 4e5,
    energyMin: 4e4,
    energyMax: 6e5,
    paletteHint: '#06b6d4',
    harmonicTension: 0.18,
    tempoBias: 0.86,
    shimmer: 0.38,
    eraDurationSec: 95,
    description: 'Meercellige zwemmers, koraalriffen en bioluminescente netwerken.',
  }),
  Object.freeze({
    index: 2,
    id: 'landfauna',
    name: 'Landfauna & Apex',
    kardashevMin: 0.05,
    kardashevMax: 0.10,
    stage: 2,
    icon: '🦖',
    popMin: 4e5,
    popMax: 2e6,
    energyMin: 6e5,
    energyMax: 1.5e7,
    paletteHint: '#22c55e',
    harmonicTension: 0.28,
    tempoBias: 0.94,
    shimmer: 0.32,
    eraDurationSec: 105,
    description: 'Gewervelde kolonisatie van continenten en apex-ecosystemen.',
  }),
  Object.freeze({
    index: 3,
    id: 'stam',
    name: 'Stam & Steentijd',
    kardashevMin: 0.10,
    kardashevMax: 0.22,
    stage: 3,
    icon: '🏕',
    popMin: 2e6,
    popMax: 1.5e7,
    energyMin: 1.5e7,
    energyMax: 3e8,
    paletteHint: '#f59e0b',
    harmonicTension: 0.36,
    tempoBias: 1.00,
    shimmer: 0.40,
    eraDurationSec: 115,
    description: 'Eerste vuur, taal, gereedschap en nomadische stammenculturen.',
  }),
  Object.freeze({
    index: 4,
    id: 'stadstaat',
    name: 'Stadstaat',
    kardashevMin: 0.22,
    kardashevMax: 0.42,
    stage: 3,
    icon: '🏛',
    popMin: 1.5e7,
    popMax: 1.8e8,
    energyMin: 3e8,
    energyMax: 2e10,
    paletteHint: '#eab308',
    harmonicTension: 0.45,
    tempoBias: 1.08,
    shimmer: 0.48,
    eraDurationSec: 120,
    description: 'Landbouwoverschotten, schrift, monumentale architectuur en handel.',
  }),
  Object.freeze({
    index: 5,
    id: 'industrieel',
    name: 'Industrieel',
    kardashevMin: 0.42,
    kardashevMax: 0.68,
    stage: 3,
    icon: '🏭',
    popMin: 1.8e8,
    popMax: 2.5e9,
    energyMin: 2e10,
    energyMax: 2e13,
    paletteHint: '#f97316',
    harmonicTension: 0.56,
    tempoBias: 1.18,
    shimmer: 0.54,
    eraDurationSec: 125,
    description: 'Stoomkracht, elektriciteitsnetten, staalbouw en planetaire industrie.',
  }),
  Object.freeze({
    index: 6,
    id: 'cyber',
    name: 'Cyber & Fusie',
    kardashevMin: 0.68,
    kardashevMax: 0.92,
    stage: 3,
    icon: '🧬',
    popMin: 2.5e9,
    popMax: 9e9,
    energyMin: 2e13,
    energyMax: 8e15,
    paletteHint: '#8b5cf6',
    harmonicTension: 0.66,
    tempoBias: 1.28,
    shimmer: 0.72,
    eraDurationSec: 130,
    description: 'Genomische synthese, neurale netwerken en schone kernfusie.',
  }),
  Object.freeze({
    index: 7,
    id: 'kardashev1',
    name: 'Kardashev I (Planeetrijk)',
    kardashevMin: 0.92,
    kardashevMax: 1.28,
    stage: 3,
    icon: '🌍',
    popMin: 9e9,
    popMax: 3.2e10,
    energyMin: 8e15,
    energyMax: 1.7e16,
    paletteHint: '#38bdf8',
    harmonicTension: 0.74,
    tempoBias: 1.38,
    shimmer: 0.80,
    eraDurationSec: 140,
    description: 'Volledige beheersing van de planetaire energiebalans en orbitale ring.',
  }),
  Object.freeze({
    index: 8,
    id: 'interplanetair',
    name: 'Interplanetair',
    kardashevMin: 1.28,
    kardashevMax: 1.68,
    stage: 3,
    icon: '🚀',
    popMin: 3.2e10,
    popMax: 2.2e11,
    energyMin: 1.7e16,
    energyMax: 2e21,
    paletteHint: '#a855f7',
    harmonicTension: 0.82,
    tempoBias: 1.48,
    shimmer: 0.88,
    eraDurationSec: 150,
    description: 'Vaste kolonies op manen, zusterplaneten en een druk zonnestelselnetwerk.',
  }),
  Object.freeze({
    index: 9,
    id: 'kardashev2',
    name: 'Kardashev II (Dyson-Swarm)',
    kardashevMin: 1.68,
    kardashevMax: 2.00,
    stage: 3,
    icon: '☀️',
    popMin: 2.2e11,
    popMax: 1e12,
    energyMin: 2e21,
    energyMax: 4e26,
    paletteHint: '#facc15',
    harmonicTension: 0.90,
    tempoBias: 1.58,
    shimmer: 0.96,
    eraDurationSec: 180,
    description: 'Een zwerm zonnecollectoren omsluit de ster en oogst haar volledige vermogen.',
  }),
]);

/**
 * 6 DNA Genes with Dutch labels, icons and descriptions.
 */
export const DNA_GENES = Object.freeze([
  Object.freeze({
    key: 'size',
    id: 'size',
    label: 'Grootte',
    icon: '📏',
    description: 'Lichaamsmassa, reikwijdte en fysieke dominantie in het ecosysteem.',
    min: 0,
    max: 1,
    defaultValue: 0.25,
  }),
  Object.freeze({
    key: 'speed',
    id: 'speed',
    label: 'Snelheid',
    icon: '⚡',
    description: 'Voortbewegingssnelheid, reactievermogen en verspreidingstempo.',
    min: 0,
    max: 1,
    defaultValue: 0.42,
  }),
  Object.freeze({
    key: 'armor',
    id: 'armor',
    label: 'Pantser',
    icon: '🛡',
    description: 'Beschermend exoskelet, membraansterkte en weerstand tegen rampen.',
    min: 0,
    max: 1,
    defaultValue: 0.28,
  }),
  Object.freeze({
    key: 'biolum',
    id: 'biolum',
    label: 'Bioluminescentie',
    icon: '✨',
    description: 'Lichtgevende signaalorganen, diepzeecommunicatie en fotonische pracht.',
    min: 0,
    max: 1,
    defaultValue: 0.55,
  }),
  Object.freeze({
    key: 'intelligence',
    id: 'intelligence',
    label: 'Intelligentie',
    icon: '🧠',
    description: 'Cognitieve complexiteit, werktuiggebruik, taal en technologische groei.',
    min: 0,
    max: 1,
    defaultValue: 0.14,
  }),
  Object.freeze({
    key: 'metabolism',
    id: 'metabolism',
    label: 'Metabolisme',
    icon: '🔥',
    description: 'Energie-omzetting, celdelingssnelheid en exponentiële populatiegroei.',
    min: 0,
    max: 1,
    defaultValue: 0.50,
  }),
]);

const GENE_KEYS = Object.freeze(DNA_GENES.map((g) => g.key));
const GENE_META_BY_KEY = Object.freeze(
  DNA_GENES.reduce((acc, g) => {
    acc[g.key] = g;
    return acc;
  }, {})
);

/**
 * Starting presets (Dutch labels & descriptions).
 */
export const START_PRESETS = Object.freeze({
  oersoep: Object.freeze({
    id: 'oersoep',
    eraIndex: 0,
    isDefault: true,
    icon: '🦠',
    label: 'Oersoep (Begin)',
    description: 'Start organisch bij de eerste eencellige organismen en bouw alles vanaf nul op.',
    initialPopulation: 12,
    initialEnergyWatts: 1e3,
    initialKardashev: 0.00,
  }),
  stam: Object.freeze({
    id: 'stam',
    eraIndex: 3,
    isDefault: false,
    icon: '🏕',
    label: 'Stam & Steentijd',
    description: 'Spring direct naar vroege mensenstammen met een voorouderlijke stamboom.',
    initialPopulation: 2e6,
    initialEnergyWatts: 1.5e7,
    initialKardashev: 0.10,
  }),
  kardashev1: Object.freeze({
    id: 'kardashev1',
    eraIndex: 7,
    isDefault: false,
    icon: '🌍',
    label: 'Kardashev I',
    description: 'Begin met een planetair rijk op de drempel van ruimtevaart en orbitale ringen.',
    initialPopulation: 9e9,
    initialEnergyWatts: 8e15,
    initialKardashev: 0.92,
  }),
});

const SPECIES_PREFIX_BY_ERA = Object.freeze([
  ['Proto', 'Arche', 'Myxo', 'Cili', 'Amoe', 'Chymo'],
  ['Pelag', 'Aurel', 'Thal', 'Naut', 'Cten', 'Corall'],
  ['Drac', 'Ther', 'Velo', 'Saur', 'Megal', 'Rapt'],
  ['Homo', 'Trib', 'Silva', 'Ignis', 'Litha', 'Cairn'],
  ['Civis', 'Aure', 'Solis', 'Agor', 'Polis', 'Forum'],
  ['Ferr', 'Mech', 'Vapo', 'Dyna', 'Carbo', 'Indus'],
  ['Cybe', 'Synth', 'Neuro', 'Helio', 'Quant', 'Bio'],
  ['Terra', 'Gaia', 'Orbi', 'Astra', 'Plan', 'Aethe'],
  ['Cosm', 'Voya', 'Ares', 'Bore', 'Sola', 'Nova'],
  ['Dys', 'Stel', 'Heli', 'Omega', 'Aphe', 'Zeni'],
]);

const SPECIES_SUFFIX_BY_ERA = Object.freeze([
  ['zoa', 'monas', 'bact', 'cell', 'sphaer', 'plankt'],
  ['medus', 'ichthys', 'pelagos', 'nauta', 'flora', 'reef'],
  ['rex', 'claw', 'strider', 'apex', 'crest', 'wing'],
  ['sapiens', 'wander', 'hearth', 'flint', 'hunter', 'clan'],
  ['archon', 'scribe', 'mason', 'legion', 'oracle', 'guild'],
  ['forge', 'wright', 'steam', 'motor', 'kiln', 'grid'],
  ['helix', 'mind', 'nexus', 'core', 'weave', 'pulse'],
  ['sphere', 'unity', 'beacon', 'atlas', 'ring', 'prime'],
  ['pilot', 'nomad', 'ark', 'colony', 'drift', 'spire'],
  ['swarm', 'corona', 'lumen', 'singul', 'crown', 'star'],
]);

const SPECIES_EPITHETS = Object.freeze([
  'primus', 'lucidus', 'ferox', 'velox', 'clarus', 'profundus',
  'fortis', 'novus', 'solaris', 'aeternus', 'viridis', 'albus',
  'cyanus', 'ignitus', 'sapius', 'rapidus',
]);

const SPECIES_COLORS_BY_ERA = Object.freeze([
  ['#0ea5e9', '#38bdf8', '#22d3ee', '#14b8a6'],
  ['#06b6d4', '#0284c7', '#2dd4bf', '#6366f1'],
  ['#22c55e', '#16a34a', '#84cc16', '#eab308'],
  ['#f59e0b', '#d97706', '#fb923c', '#facc15'],
  ['#eab308', '#ca8a04', '#f59e0b', '#fef08a'],
  ['#f97316', '#ea580c', '#64748b', '#fb7185'],
  ['#8b5cf6', '#a855f7', '#06b6d4', '#ec4899'],
  ['#38bdf8', '#0ea5e9', '#34d399', '#818cf8'],
  ['#a855f7', '#c084fc', '#f472b6', '#38bdf8'],
  ['#facc15', '#fde047', '#fbbf24', '#f97316'],
]);

const DEFAULT_ERA_GENE_TARGETS = Object.freeze([
  { size: 0.14, speed: 0.34, armor: 0.18, biolum: 0.62, intelligence: 0.06, metabolism: 0.52 },
  { size: 0.30, speed: 0.48, armor: 0.28, biolum: 0.72, intelligence: 0.14, metabolism: 0.56 },
  { size: 0.68, speed: 0.62, armor: 0.56, biolum: 0.28, intelligence: 0.28, metabolism: 0.60 },
  { size: 0.50, speed: 0.52, armor: 0.36, biolum: 0.22, intelligence: 0.48, metabolism: 0.54 },
  { size: 0.48, speed: 0.50, armor: 0.42, biolum: 0.26, intelligence: 0.62, metabolism: 0.58 },
  { size: 0.52, speed: 0.58, armor: 0.52, biolum: 0.35, intelligence: 0.74, metabolism: 0.70 },
  { size: 0.50, speed: 0.66, armor: 0.60, biolum: 0.74, intelligence: 0.86, metabolism: 0.78 },
  { size: 0.54, speed: 0.72, armor: 0.68, biolum: 0.80, intelligence: 0.92, metabolism: 0.84 },
  { size: 0.56, speed: 0.80, armor: 0.76, biolum: 0.84, intelligence: 0.96, metabolism: 0.90 },
  { size: 0.60, speed: 0.88, armor: 0.84, biolum: 0.92, intelligence: 1.00, metabolism: 0.96 },
]);

const POP_UNITS = Object.freeze([
  { threshold: 1e15, suffix: 'Q' },
  { threshold: 1e12, suffix: 'T' },
  { threshold: 1e9, suffix: 'B' },
  { threshold: 1e6, suffix: 'M' },
  { threshold: 1e3, suffix: 'K' },
]);

const WATT_UNITS = Object.freeze([
  { threshold: 1e24, suffix: 'YW' },
  { threshold: 1e21, suffix: 'ZW' },
  { threshold: 1e18, suffix: 'EW' },
  { threshold: 1e15, suffix: 'PW' },
  { threshold: 1e12, suffix: 'TW' },
  { threshold: 1e9, suffix: 'GW' },
  { threshold: 1e6, suffix: 'MW' },
  { threshold: 1e3, suffix: 'kW' },
]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function logLerp(minVal, maxVal, t) {
  const safeT = clamp(t, 0, 1);
  const lo = Math.max(1e-9, minVal);
  const hi = Math.max(lo, maxVal);
  return lo * Math.pow(hi / lo, safeT);
}

function normalizeSeed(seed) {
  const n = Number(seed);
  const s = Number.isFinite(n) ? Math.floor(n) >>> 0 : 42071;
  return s === 0 ? 0x9e3779b9 : s;
}

/**
 * Deterministic Mulberry32 PRNG (pure integer bit ops, zero Math.random).
 */
function createMulberry32(seed) {
  let state = normalizeSeed(seed);
  return {
    getState() {
      return state >>> 0;
    },
    setState(s) {
      const next = Number(s) >>> 0;
      state = next === 0 ? 0x9e3779b9 : next;
    },
    nextInt() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (t ^ (t >>> 14)) >>> 0;
    },
    next() {
      return this.nextInt() / 4294967296;
    },
    range(min, max) {
      return min + this.next() * (max - min);
    },
    pick(arr) {
      if (!Array.isArray(arr) || arr.length === 0) return null;
      return arr[this.nextInt() % arr.length];
    },
  };
}

function trimDecimalZero(str) {
  return str.endsWith('.0') ? str.slice(0, -2) : str;
}

function normalizeWorldDir(worldDir) {
  if (!worldDir) return null;
  let x = 0;
  let y = 0;
  let z = 0;
  if (Array.isArray(worldDir) && worldDir.length >= 3) {
    x = Number(worldDir[0]);
    y = Number(worldDir[1]);
    z = Number(worldDir[2]);
  } else if (typeof worldDir === 'object') {
    x = Number(worldDir.x);
    y = Number(worldDir.y);
    z = Number(worldDir.z);
  } else {
    return null;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  const len = Math.hypot(x, y, z);
  if (len <= 1e-6) return null;
  return { x: x / len, y: y / len, z: z / len };
}

function computeSpeciesFitness(genes, eraIndex) {
  const target = DEFAULT_ERA_GENE_TARGETS[clamp(eraIndex, 0, EXPONENTIAL_ERAS.length - 1)];
  let distSum = 0;
  for (let i = 0; i < GENE_KEYS.length; i++) {
    const k = GENE_KEYS[i];
    const diff = genes[k] - target[k];
    distSum += diff * diff;
  }
  const rmsDist = Math.sqrt(distSum / GENE_KEYS.length);
  const rawScore = 1 - rmsDist * 0.9;
  const bonus = genes.metabolism * 0.08 + genes.intelligence * 0.08 + genes.armor * 0.04;
  return clamp(rawScore * 0.8 + bonus, 0.05, 1.0);
}

function cloneGenes(genes) {
  const out = {};
  for (let i = 0; i < GENE_KEYS.length; i++) {
    const k = GENE_KEYS[i];
    const v = genes && Number.isFinite(Number(genes[k])) ? Number(genes[k]) : GENE_META_BY_KEY[k].defaultValue;
    out[k] = clamp(v, 0, 1);
  }
  return out;
}

function cloneSpecies(sp) {
  if (!sp) return null;
  return {
    id: sp.id,
    name: sp.name,
    scientificName: sp.scientificName,
    parentId: sp.parentId,
    childrenIds: sp.childrenIds.slice(),
    eraIndex: sp.eraIndex,
    generation: sp.generation,
    createdAtSec: sp.createdAtSec,
    populationShare: sp.populationShare,
    population: sp.population,
    isExtinct: Boolean(sp.isExtinct),
    originDir: sp.originDir ? { x: sp.originDir.x, y: sp.originDir.y, z: sp.originDir.z } : null,
    color: sp.color,
    icon: sp.icon,
    genes: cloneGenes(sp.genes),
    fitness: sp.fitness,
    mutationCount: sp.mutationCount,
  };
}

/**
 * Formats macro population counts compactly (e.g. `12`, `4.2K`, `18.5M`, `8.4B`, `1.2T`).
 */
export function formatMacroPopulation(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '0';
  if (v < 1000) return String(Math.round(v));

  for (let i = 0; i < POP_UNITS.length; i++) {
    const unit = POP_UNITS[i];
    if (v >= unit.threshold) {
      const scaled = v / unit.threshold;
      const rounded = scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
      if (rounded >= 1000 && i > 0) {
        return `1${POP_UNITS[i - 1].suffix}`;
      }
      const numStr = rounded >= 100 ? String(rounded) : trimDecimalZero(rounded.toFixed(1));
      return `${numStr}${unit.suffix}`;
    }
  }
  return String(Math.round(v));
}

/**
 * Formats energy output in SI watt units (e.g. `1.2 kW`, `4.5 MW`, `2.1 GW`, `17 PW`, `400 YW`).
 */
export function formatEnergyWatts(w) {
  const v = Number(w);
  if (!Number.isFinite(v) || v <= 0) return '0 W';
  if (v >= 1e27) return `${v.toExponential(1).replace('+', '')} W`;
  if (v < 1000) {
    const rounded = v < 10 ? Math.round(v * 10) / 10 : Math.round(v);
    return `${v < 10 ? trimDecimalZero(rounded.toFixed(1)) : rounded} W`;
  }

  for (let i = 0; i < WATT_UNITS.length; i++) {
    const unit = WATT_UNITS[i];
    if (v >= unit.threshold) {
      const scaled = v / unit.threshold;
      if (scaled < 10) {
        const rounded = Math.round(scaled * 10) / 10;
        if (rounded >= 1000 && i > 0) {
          return `1 ${WATT_UNITS[i - 1].suffix}`;
        }
        return `${trimDecimalZero(rounded.toFixed(1))} ${unit.suffix}`;
      }
      const rounded = Math.round(scaled);
      if (rounded >= 1000) {
        if (i === 0) return `${v.toExponential(1).replace('+', '')} W`;
        return `1 ${WATT_UNITS[i - 1].suffix}`;
      }
      return `${rounded} ${unit.suffix}`;
    }
  }
  return `${Math.round(v)} W`;
}

/**
 * Seeded exponential macro-evolution & DNA mutation simulation engine.
 */
export class ExponentialEvolutionEngine {
  constructor({ seed = 42071, startPreset = 'oersoep' } = {}) {
    this._initialSeed = normalizeSeed(seed);
    this._seed = this._initialSeed;
    this._rng = createMulberry32(this._seed);
    this._timeScale = 1;
    this._events = [];
    this._presetId = 'oersoep';
    this._eraIndex = 0;
    this._eraProgress = 0;
    this._elapsedRealSec = 0;
    this._elapsedSimSec = 0;
    this._speciationTimer = 0;
    this._population = BASE_POPULATION;
    this._basePopulation = BASE_POPULATION;
    this._popImpact = 0;
    this._baseEnergyWatts = BASE_ENERGY_WATTS;
    this._energyWatts = BASE_ENERGY_WATTS;
    this._rawKardashev = 0;
    this._effectiveKardashev = 0;
    this._kardashevPenalty = 0;
    this._cosmosIntegrity = 1;
    this._species = [];
    this._nextSpeciesNum = 1;
    this._prunedCount = 0;
    this._selectedSpeciesId = null;

    this.startPreset(startPreset);
  }

  _emit(evt) {
    if (this._events.length >= MAX_EVENTS) {
      this._events.shift();
    }
    this._events.push(evt);
  }

  _findSpecies(speciesId) {
    if (!speciesId) return null;
    for (let i = 0; i < this._species.length; i++) {
      if (this._species[i].id === speciesId) return this._species[i];
    }
    return null;
  }

  _generateSpeciesName(eraIndex, isRoot = false) {
    const safeEra = clamp(eraIndex, 0, EXPONENTIAL_ERAS.length - 1);
    const prefixes = SPECIES_PREFIX_BY_ERA[safeEra];
    const suffixes = SPECIES_SUFFIX_BY_ERA[safeEra];
    const prefix = this._rng.pick(prefixes);
    const suffix = this._rng.pick(suffixes);
    const epithet = isRoot ? 'primus' : this._rng.pick(SPECIES_EPITHETS);
    const name = `${prefix}${suffix}`;
    return {
      name,
      scientificName: `${name} ${epithet}`,
    };
  }

  _recomputePopulationShares() {
    if (this._species.length === 0) return;
    let totalWeight = 0;
    const weights = new Array(this._species.length);
    for (let i = 0; i < this._species.length; i++) {
      const sp = this._species[i];
      if (sp.isExtinct) {
        weights[i] = 0;
        continue;
      }
      const recencyBoost = 0.55 + (sp.eraIndex / (EXPONENTIAL_ERAS.length - 1)) * 0.65;
      const w = Math.max(0.05, sp.fitness * recencyBoost);
      weights[i] = w;
      totalWeight += w;
    }
    if (totalWeight <= 0) {
      const even = 1 / this._species.length;
      for (let i = 0; i < this._species.length; i++) {
        this._species[i].populationShare = even;
        this._species[i].population = Math.max(0, this._population * even);
      }
      return;
    }
    for (let i = 0; i < this._species.length; i++) {
      const share = weights[i] / totalWeight;
      this._species[i].populationShare = share;
      this._species[i].population = Math.max(0, Math.round(this._population * share));
    }
  }

  _pruneIfNeeded() {
    while (this._species.length >= MAX_SPECIES) {
      // Prefer pruning the oldest, lowest-fitness leaf that is not selected and not the sole root.
      let candidateIdx = -1;
      let candidateScore = Infinity;

      for (let i = 0; i < this._species.length; i++) {
        const sp = this._species[i];
        if (sp.id === this._selectedSpeciesId) continue;
        if (sp.parentId === null && this._species.filter((s) => s.parentId === null).length <= 1) continue;
        if (sp.childrenIds.length > 0) continue;
        const score = (sp.isExtinct ? -2 : 0) + sp.eraIndex * 0.5 + sp.fitness + i * 0.001;
        if (score < candidateScore) {
          candidateScore = score;
          candidateIdx = i;
        }
      }

      // Fallback: pick oldest non-selected non-root species and reparent its children.
      if (candidateIdx === -1) {
        for (let i = 0; i < this._species.length; i++) {
          const sp = this._species[i];
          if (sp.id === this._selectedSpeciesId) continue;
          if (sp.parentId === null) continue;
          candidateIdx = i;
          break;
        }
      }

      if (candidateIdx === -1) break;
      const [removed] = this._species.splice(candidateIdx, 1);
      const parent = this._findSpecies(removed.parentId);
      if (parent) {
        parent.childrenIds = parent.childrenIds.filter((cid) => cid !== removed.id);
      }
      for (let i = 0; i < removed.childrenIds.length; i++) {
        const child = this._findSpecies(removed.childrenIds[i]);
        if (child) {
          child.parentId = parent ? parent.id : null;
          if (parent && !parent.childrenIds.includes(child.id)) {
            parent.childrenIds.push(child.id);
          }
        }
      }
      this._prunedCount++;
    }
  }

  _createSpeciesRecord({ eraIndex, parent = null, genes, originDir = null, isRoot = false }) {
    this._pruneIfNeeded();
    const safeEra = clamp(eraIndex, 0, EXPONENTIAL_ERAS.length - 1);
    const era = EXPONENTIAL_ERAS[safeEra];
    const id = `sp_${String(this._nextSpeciesNum++).padStart(3, '0')}`;
    const names = this._generateSpeciesName(safeEra, isRoot);
    const cleanGenes = cloneGenes(genes);
    const color = this._rng.pick(SPECIES_COLORS_BY_ERA[safeEra]) || era.paletteHint;
    const record = {
      id,
      name: names.name,
      scientificName: names.scientificName,
      parentId: parent ? parent.id : null,
      childrenIds: [],
      eraIndex: safeEra,
      generation: parent ? parent.generation + 1 : 0,
      createdAtSec: this._elapsedSimSec,
      populationShare: 0,
      population: 0,
      isExtinct: false,
      originDir: normalizeWorldDir(originDir),
      color,
      icon: era.icon,
      genes: cleanGenes,
      fitness: computeSpeciesFitness(cleanGenes, safeEra),
      mutationCount: parent ? parent.mutationCount + 1 : 0,
    };
    this._species.push(record);
    if (parent && !parent.childrenIds.includes(id)) {
      parent.childrenIds.push(id);
    }
    return record;
  }

  _syncMetricsFromEraProgress() {
    const era = EXPONENTIAL_ERAS[this._eraIndex];
    const t = clamp(this._eraProgress, 0, 1);
    this._rawKardashev = clamp(
      era.kardashevMin + (era.kardashevMax - era.kardashevMin) * t,
      0,
      MAX_KARDASHEV
    );
    this._basePopulation = clamp(logLerp(era.popMin, era.popMax, t), BASE_POPULATION, MAX_POPULATION);
    this._baseEnergyWatts = clamp(
      logLerp(era.energyMin, era.energyMax, t),
      BASE_ENERGY_WATTS,
      MAX_ENERGY_WATTS
    );
    this._applyEnvironmentalPenalty(this._kardashevPenalty, this._cosmosIntegrity, this._popImpact);
    this._recomputePopulationShares();
  }

  _applyEnvironmentalPenalty(rawPenalty, cosmosIntegrity, rawPopImpact) {
    const cleanPenalty = rawPenalty !== undefined && rawPenalty !== null && Number.isFinite(Number(rawPenalty))
      ? clamp(Number(rawPenalty), 0, 0.95)
      : this._kardashevPenalty;
    const cleanIntegrity = cosmosIntegrity !== undefined && cosmosIntegrity !== null && Number.isFinite(Number(cosmosIntegrity))
      ? clamp(Number(cosmosIntegrity), 0, 1)
      : this._cosmosIntegrity;
    const cleanPopImpact = rawPopImpact !== undefined && rawPopImpact !== null && Number.isFinite(Number(rawPopImpact))
      ? clamp(Number(rawPopImpact), 0, 0.9)
      : this._popImpact;
    this._kardashevPenalty = cleanPenalty;
    this._cosmosIntegrity = cleanIntegrity;
    this._popImpact = cleanPopImpact;

    const integrityPenalty = (1 - cleanIntegrity) * 0.65;
    const combinedPenalty = clamp(Math.max(cleanPenalty, integrityPenalty), 0, 0.95);
    this._effectiveKardashev = clamp(this._rawKardashev * (1 - combinedPenalty), 0, MAX_KARDASHEV);
    this._population = clamp(
      this._basePopulation * (1 - cleanPopImpact),
      BASE_POPULATION,
      MAX_POPULATION
    );
    this._energyWatts = clamp(
      this._baseEnergyWatts * (1 - combinedPenalty * 0.72),
      BASE_ENERGY_WATTS * 0.1,
      MAX_ENERGY_WATTS
    );
    return combinedPenalty;
  }

  _spawnEraSpeciation(eraIndex) {
    const parent = this._getBestParentSpecies();
    const target = DEFAULT_ERA_GENE_TARGETS[clamp(eraIndex, 0, EXPONENTIAL_ERAS.length - 1)];
    const baseGenes = parent ? cloneGenes(parent.genes) : cloneGenes(target);
    for (let i = 0; i < GENE_KEYS.length; i++) {
      const k = GENE_KEYS[i];
      const drifted = baseGenes[k] * 0.45 + target[k] * 0.55 + this._rng.range(-0.08, 0.08);
      baseGenes[k] = clamp(drifted, 0, 1);
    }
    const child = this._createSpeciesRecord({
      eraIndex,
      parent,
      genes: baseGenes,
      isRoot: !parent,
    });
    this._selectedSpeciesId = child.id;
    this._recomputePopulationShares();
    return child;
  }

  _getBestParentSpecies() {
    if (this._species.length === 0) return null;
    const selected = this._findSpecies(this._selectedSpeciesId);
    let best = selected && !selected.isExtinct ? selected : null;
    let bestScore = best ? best.fitness + best.eraIndex * 0.08 : -1;
    for (let i = 0; i < this._species.length; i++) {
      const sp = this._species[i];
      if (sp.isExtinct) continue;
      const score = sp.fitness + sp.eraIndex * 0.08;
      if (score > bestScore) {
        bestScore = score;
        best = sp;
      }
    }
    return best || this._species[this._species.length - 1];
  }

  _averageGene(geneKey) {
    if (this._species.length === 0) return GENE_META_BY_KEY[geneKey].defaultValue;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < this._species.length; i++) {
      if (this._species[i].isExtinct) continue;
      sum += this._species[i].genes[geneKey];
      count++;
    }
    if (count === 0) return GENE_META_BY_KEY[geneKey].defaultValue;
    return sum / count;
  }

  startPreset(presetId = 'oersoep') {
    const preset = START_PRESETS[presetId] || START_PRESETS.oersoep;
    this._presetId = preset.id;
    this._eraIndex = preset.eraIndex;
    this._eraProgress = 0;
    this._elapsedRealSec = 0;
    this._elapsedSimSec = 0;
    this._speciationTimer = 0;
    this._kardashevPenalty = 0;
    this._cosmosIntegrity = 1;
    this._popImpact = 0;
    this._species = [];
    this._nextSpeciesNum = 1;
    this._prunedCount = 0;
    this._selectedSpeciesId = null;

    // Seed organic root at Era 0 and ancestral branches up to the preset's era.
    const rootGenes = cloneGenes(DEFAULT_ERA_GENE_TARGETS[0]);
    const root = this._createSpeciesRecord({
      eraIndex: 0,
      parent: null,
      genes: rootGenes,
      isRoot: true,
    });
    let current = root;
    for (let e = 1; e <= preset.eraIndex; e++) {
      const target = DEFAULT_ERA_GENE_TARGETS[e];
      const nextGenes = cloneGenes(current.genes);
      for (let i = 0; i < GENE_KEYS.length; i++) {
        const k = GENE_KEYS[i];
        nextGenes[k] = clamp(nextGenes[k] * 0.35 + target[k] * 0.65 + this._rng.range(-0.06, 0.06), 0, 1);
      }
      current = this._createSpeciesRecord({
        eraIndex: e,
        parent: current,
        genes: nextGenes,
      });
    }
    this._selectedSpeciesId = current.id;
    this._syncMetricsFromEraProgress();

    this._emit({
      type: 'preset_started',
      timeSec: this._elapsedSimSec,
      presetId: this._presetId,
      eraIndex: this._eraIndex,
      kardashev: this._effectiveKardashev,
      population: this._population,
      speciesId: current.id,
    });

    return this.getState();
  }

  reset(seed) {
    if (seed !== undefined) {
      this._initialSeed = normalizeSeed(seed);
    }
    this._seed = this._initialSeed;
    this._rng = createMulberry32(this._seed);
    this._timeScale = 1;
    this._events = [];
    return this.startPreset('oersoep');
  }

  setTimeScale(mult) {
    const n = Number(mult);
    if (!Number.isFinite(n)) return this._timeScale;
    this._timeScale = clamp(n, MIN_TIME_SCALE, MAX_TIME_SCALE);
    return this._timeScale;
  }

  getTimeScale() {
    return this._timeScale;
  }

  selectSpecies(speciesId) {
    const sp = this._findSpecies(speciesId);
    if (!sp) return null;
    this._selectedSpeciesId = sp.id;
    return cloneSpecies(sp);
  }

  setGene(speciesId, geneKey, value) {
    if (!GENE_META_BY_KEY[geneKey]) return null;
    const sp = this._findSpecies(speciesId) || this._findSpecies(this._selectedSpeciesId);
    if (!sp) return null;
    const num = Number(value);
    if (!Number.isFinite(num)) return null;
    const clamped = clamp(num, 0, 1);
    sp.genes[geneKey] = clamped;
    sp.fitness = computeSpeciesFitness(sp.genes, sp.eraIndex);
    this._recomputePopulationShares();
    return {
      ok: true,
      species: cloneSpecies(sp),
      geneKey,
      value: clamped,
    };
  }

  mutateSpecies(speciesId, geneOverrides = {}, worldDir = null) {
    const parent =
      this._findSpecies(speciesId) ||
      this._findSpecies(this._selectedSpeciesId) ||
      this._species[this._species.length - 1];
    if (!parent) return null;

    const overrides = geneOverrides && typeof geneOverrides === 'object' ? geneOverrides : {};
    const nextGenes = cloneGenes(parent.genes);
    const touched = new Set();
    const explicitChanged = new Set();

    // Apply explicit numeric overrides first (ignore null/undefined/empty values).
    for (let i = 0; i < GENE_KEYS.length; i++) {
      const k = GENE_KEYS[i];
      const rawVal = overrides[k];
      if (
        Object.prototype.hasOwnProperty.call(overrides, k)
        && rawVal !== null
        && rawVal !== undefined
        && rawVal !== ''
        && Number.isFinite(Number(rawVal))
      ) {
        const clamped = clamp(Number(rawVal), 0, 1);
        nextGenes[k] = clamped;
        touched.add(k);
        if (Math.abs(clamped - parent.genes[k]) >= 0.005) {
          explicitChanged.add(k);
        }
      }
    }

    // Apply seeded organic drift to 1..3 non-overridden genes.
    // If all 6 genes were passed unchanged, still organically drift 1..3 genes across all keys.
    let available = GENE_KEYS.filter((k) => !touched.has(k));
    if (available.length === 0 && explicitChanged.size === 0) {
      available = GENE_KEYS.slice();
    }
    if (available.length > 0) {
      const driftCount = Math.min(available.length, 1 + (this._rng.nextInt() % 3));
      const pool = available.slice();
      for (let i = 0; i < driftCount; i++) {
        const idx = this._rng.nextInt() % pool.length;
        const [geneKey] = pool.splice(idx, 1);
        const target = DEFAULT_ERA_GENE_TARGETS[this._eraIndex][geneKey];
        const pull = (target - nextGenes[geneKey]) * 0.2;
        const delta = this._rng.range(-0.18, 0.22) + pull;
        nextGenes[geneKey] = clamp(nextGenes[geneKey] + delta, 0, 1);
        touched.add(geneKey);
      }
    }

    // Guarantee at least one visible delta if random drift cancelled at a bound.
    let changedParts = [];
    for (let i = 0; i < GENE_KEYS.length; i++) {
      const k = GENE_KEYS[i];
      const deltaPct = Math.round((nextGenes[k] - parent.genes[k]) * 100);
      if (Math.abs(deltaPct) >= 1) {
        const sign = deltaPct > 0 ? '+' : '';
        changedParts.push(`${GENE_META_BY_KEY[k].label} ${sign}${deltaPct}%`);
      }
    }
    if (changedParts.length === 0) {
      const fallbackPool = available.length > 0 ? available : GENE_KEYS;
      const fallbackKey = this._rng.pick(fallbackPool) || GENE_KEYS[0];
      const nudge = nextGenes[fallbackKey] > 0.85 ? -0.12 : 0.12;
      nextGenes[fallbackKey] = clamp(nextGenes[fallbackKey] + nudge, 0, 1);
      const deltaPct = Math.round((nextGenes[fallbackKey] - parent.genes[fallbackKey]) * 100);
      changedParts = [`${GENE_META_BY_KEY[fallbackKey].label} ${deltaPct > 0 ? '+' : ''}${deltaPct}%`];
    }

    const child = this._createSpeciesRecord({
      eraIndex: this._eraIndex,
      parent,
      genes: nextGenes,
      originDir: worldDir,
    });
    this._selectedSpeciesId = child.id;
    this._recomputePopulationShares();

    const mutationSummary = changedParts.join(', ');
    this._emit({
      type: 'mutation',
      timeSec: this._elapsedSimSec,
      eraIndex: this._eraIndex,
      parentId: parent.id,
      childId: child.id,
      childName: child.name,
      mutationSummary,
      genes: cloneGenes(child.genes),
    });

    return {
      parent: cloneSpecies(parent),
      child: cloneSpecies(child),
      mutationSummary,
    };
  }

  advanceEra() {
    if (this._eraIndex >= EXPONENTIAL_ERAS.length - 1) {
      this._eraProgress = 1.0;
      this._syncMetricsFromEraProgress();
      return {
        advanced: false,
        eraIndex: this._eraIndex,
        era: this.getActiveEra(),
        species: null,
      };
    }

    this._eraIndex += 1;
    this._eraProgress = 0.04;
    this._speciationTimer = 0;
    const newSpecies = this._spawnEraSpeciation(this._eraIndex);
    this._syncMetricsFromEraProgress();

    const era = this.getActiveEra();
    this._emit({
      type: 'era_advance',
      timeSec: this._elapsedSimSec,
      eraIndex: this._eraIndex,
      eraId: era.id,
      eraName: era.name,
      icon: era.icon,
      kardashev: this._effectiveKardashev,
      population: this._population,
      speciesId: newSpecies.id,
      speciesName: newSpecies.name,
    });

    return {
      advanced: true,
      eraIndex: this._eraIndex,
      era,
      species: cloneSpecies(newSpecies),
    };
  }

  step(dt, env = {}) {
    const hasEnvPenalty = env && Object.prototype.hasOwnProperty.call(env, 'kardashevPenalty');
    const hasEnvIntegrity = env && Object.prototype.hasOwnProperty.call(env, 'cosmosIntegrity');
    const hasEnvPopImpact = env && Object.prototype.hasOwnProperty.call(env, 'popImpact');
    const nextPenalty = hasEnvPenalty ? env.kardashevPenalty : this._kardashevPenalty;
    const nextIntegrity = hasEnvIntegrity ? env.cosmosIntegrity : this._cosmosIntegrity;
    const nextPopImpact = hasEnvPopImpact ? env.popImpact : this._popImpact;
    const combinedPenalty = this._applyEnvironmentalPenalty(nextPenalty, nextIntegrity, nextPopImpact);

    const rawDt = Number(dt);
    if (!Number.isFinite(rawDt) || rawDt <= 0) {
      if (hasEnvPopImpact) this._recomputePopulationShares();
      return this.getState();
    }

    const safeDt = clamp(rawDt, 0, 5.0);
    const simDt = safeDt * this._timeScale;
    this._elapsedRealSec += safeDt;
    this._elapsedSimSec += simDt;

    const era = EXPONENTIAL_ERAS[this._eraIndex];
    const avgMetabolism = this._averageGene('metabolism');
    const avgIntelligence = this._averageGene('intelligence');
    const geneSpeedFactor = 0.65 + avgMetabolism * 0.45 + avgIntelligence * 0.35;
    const damageSlowdown = 1 - combinedPenalty * 0.7;

    const progressDelta = (simDt / era.eraDurationSec) * geneSpeedFactor * damageSlowdown;
    this._eraProgress += Math.max(0, progressDelta);

    // Organic era transition (at most one transition per step to keep frame timing smooth).
    if (this._eraProgress >= 1.0) {
      if (this._eraIndex < EXPONENTIAL_ERAS.length - 1) {
        const excess = clamp(this._eraProgress - 1.0, 0, 0.25);
        this._eraIndex += 1;
        this._eraProgress = excess;
        const newSpecies = this._spawnEraSpeciation(this._eraIndex);
        this._syncMetricsFromEraProgress();
        const nextEra = this.getActiveEra();
        this._emit({
          type: 'era_advance',
          timeSec: this._elapsedSimSec,
          eraIndex: this._eraIndex,
          eraId: nextEra.id,
          eraName: nextEra.name,
          icon: nextEra.icon,
          kardashev: this._effectiveKardashev,
          population: this._population,
          speciesId: newSpecies.id,
          speciesName: newSpecies.name,
        });
      } else {
        this._eraProgress = 1.0;
        this._syncMetricsFromEraProgress();
      }
    } else {
      this._syncMetricsFromEraProgress();
    }

    // Organic intra-era speciation (max 1 per step to stay spike-free at 1000x).
    const speciationInterval = 42 + this._eraIndex * 6;
    this._speciationTimer += simDt * (0.25 + avgMetabolism * 0.75);
    if (this._speciationTimer >= speciationInterval) {
      this._speciationTimer %= speciationInterval;
      const parent = this._getBestParentSpecies();
      if (parent) {
        this.mutateSpecies(parent.id);
      }
    }

    return this.getState();
  }

  getActiveEra() {
    return EXPONENTIAL_ERAS[clamp(this._eraIndex, 0, EXPONENTIAL_ERAS.length - 1)];
  }

  getSpeciesList() {
    return this._species.map((sp) => cloneSpecies(sp));
  }

  getSelectedSpecies() {
    const sp = this._findSpecies(this._selectedSpeciesId) || this._species[0] || null;
    return cloneSpecies(sp);
  }

  getPhylogeneticTree() {
    const nodeMap = new Map();
    let maxGeneration = 0;
    let extantSpecies = 0;

    for (let i = 0; i < this._species.length; i++) {
      const sp = this._species[i];
      if (!sp.isExtinct) extantSpecies++;
      if (sp.generation > maxGeneration) maxGeneration = sp.generation;
      nodeMap.set(sp.id, { ...cloneSpecies(sp), children: [] });
    }

    const roots = [];
    for (let i = 0; i < this._species.length; i++) {
      const sp = this._species[i];
      const node = nodeMap.get(sp.id);
      if (sp.parentId && nodeMap.has(sp.parentId)) {
        nodeMap.get(sp.parentId).children.push(node);
      } else {
        roots.push(node);
      }
    }

    return {
      roots,
      totalSpecies: this._species.length,
      extantSpecies,
      maxSpecies: MAX_SPECIES,
      selectedSpeciesId: this._selectedSpeciesId,
      generations: maxGeneration,
      prunedCount: this._prunedCount,
    };
  }

  getSynthTelemetry() {
    const era = this.getActiveEra();
    const avgBiolum = this._averageGene('biolum');
    const avgIntel = this._averageGene('intelligence');
    const avgSpeed = this._averageGene('speed');
    const nextEra = EXPONENTIAL_ERAS[Math.min(EXPONENTIAL_ERAS.length - 1, this._eraIndex + 1)];
    const t = clamp(this._eraProgress, 0, 1);

    const baseTension = era.harmonicTension + (nextEra.harmonicTension - era.harmonicTension) * t;
    const harmonicTension = clamp(
      baseTension + avgIntel * 0.08 + this._kardashevPenalty * 0.18 + (1 - this._cosmosIntegrity) * 0.10,
      0,
      1
    );

    const baseTempo = era.tempoBias + (nextEra.tempoBias - era.tempoBias) * t;
    const tempoBias = clamp(
      baseTempo + (avgSpeed - 0.5) * 0.14 + Math.log10(this._timeScale) * 0.04,
      0.5,
      2.0
    );

    const baseShimmer = era.shimmer + (nextEra.shimmer - era.shimmer) * t;
    const shimmer = clamp(
      baseShimmer * 0.72 + avgBiolum * 0.34 - this._kardashevPenalty * 0.15,
      0,
      1
    );

    return {
      eraIndex: this._eraIndex,
      rawKardashev: this._rawKardashev,
      kardashev: this._effectiveKardashev,
      harmonicTension,
      tempoBias,
      shimmer,
      paletteHint: era.paletteHint,
    };
  }

  getState() {
    const era = this.getActiveEra();
    return {
      seed: this._seed,
      presetId: this._presetId,
      eraIndex: this._eraIndex,
      eraId: era.id,
      eraName: era.name,
      eraIcon: era.icon,
      stage: era.stage,
      eraProgress: this._eraProgress,
      timeScale: this._timeScale,
      elapsedRealSec: this._elapsedRealSec,
      elapsedSimSec: this._elapsedSimSec,
      basePopulation: this._basePopulation,
      population: this._population,
      populationFormatted: formatMacroPopulation(this._population),
      popImpact: this._popImpact,
      energyWatts: this._energyWatts,
      energyFormatted: formatEnergyWatts(this._energyWatts),
      baseEnergyWatts: this._baseEnergyWatts,
      rawKardashev: this._rawKardashev,
      kardashev: this._effectiveKardashev,
      kardashevPenalty: this._kardashevPenalty,
      cosmosIntegrity: this._cosmosIntegrity,
      speciesCount: this._species.length,
      maxSpecies: MAX_SPECIES,
      selectedSpeciesId: this._selectedSpeciesId,
      selectedSpecies: this.getSelectedSpecies(),
      prunedCount: this._prunedCount,
      era,
      synthTelemetry: this.getSynthTelemetry(),
    };
  }

  popEvents() {
    if (this._events.length === 0) return [];
    const out = this._events.slice();
    this._events.length = 0;
    return out;
  }

  serialize() {
    return {
      version: 1,
      initialSeed: this._initialSeed,
      seed: this._seed,
      rngState: this._rng.getState(),
      presetId: this._presetId,
      eraIndex: this._eraIndex,
      eraProgress: this._eraProgress,
      timeScale: this._timeScale,
      elapsedRealSec: this._elapsedRealSec,
      elapsedSimSec: this._elapsedSimSec,
      speciationTimer: this._speciationTimer,
      rawKardashev: this._rawKardashev,
      kardashevPenalty: this._kardashevPenalty,
      cosmosIntegrity: this._cosmosIntegrity,
      popImpact: this._popImpact,
      basePopulation: this._basePopulation,
      population: this._population,
      baseEnergyWatts: this._baseEnergyWatts,
      energyWatts: this._energyWatts,
      nextSpeciesNum: this._nextSpeciesNum,
      prunedCount: this._prunedCount,
      selectedSpeciesId: this._selectedSpeciesId,
      species: this._species.map((sp) => cloneSpecies(sp)),
    };
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') {
      return this.getState();
    }

    if (data.initialSeed !== undefined) this._initialSeed = normalizeSeed(data.initialSeed);
    if (data.seed !== undefined) this._seed = normalizeSeed(data.seed);
    this._rng = createMulberry32(this._seed);
    if (data.rngState !== undefined) this._rng.setState(data.rngState);

    this._presetId = typeof data.presetId === 'string' && START_PRESETS[data.presetId]
      ? data.presetId
      : 'oersoep';
    this._eraIndex = Number.isFinite(Number(data.eraIndex))
      ? clamp(Math.floor(Number(data.eraIndex)), 0, EXPONENTIAL_ERAS.length - 1)
      : 0;
    this._eraProgress = Number.isFinite(Number(data.eraProgress))
      ? clamp(Number(data.eraProgress), 0, 1)
      : 0;
    this.setTimeScale(data.timeScale !== undefined ? data.timeScale : 1);
    this._elapsedRealSec = Number.isFinite(Number(data.elapsedRealSec)) ? Math.max(0, Number(data.elapsedRealSec)) : 0;
    this._elapsedSimSec = Number.isFinite(Number(data.elapsedSimSec)) ? Math.max(0, Number(data.elapsedSimSec)) : 0;
    this._speciationTimer = Number.isFinite(Number(data.speciationTimer)) ? Math.max(0, Number(data.speciationTimer)) : 0;
    this._kardashevPenalty = Number.isFinite(Number(data.kardashevPenalty)) ? clamp(Number(data.kardashevPenalty), 0, 0.95) : 0;
    this._cosmosIntegrity = Number.isFinite(Number(data.cosmosIntegrity)) ? clamp(Number(data.cosmosIntegrity), 0, 1) : 1;
    this._popImpact = Number.isFinite(Number(data.popImpact)) ? clamp(Number(data.popImpact), 0, 0.9) : 0;
    this._prunedCount = Number.isFinite(Number(data.prunedCount)) ? Math.max(0, Math.floor(Number(data.prunedCount))) : 0;

    if (Array.isArray(data.species) && data.species.length > 0) {
      const sanitized = [];
      const seenIds = new Set();
      let maxNum = 0;
      for (let i = 0; i < data.species.length && sanitized.length < MAX_SPECIES; i++) {
        const raw = data.species[i];
        if (!raw || typeof raw !== 'object' || !raw.id) continue;
        const id = String(raw.id);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        const eraIdx = Number.isFinite(Number(raw.eraIndex))
          ? clamp(Math.floor(Number(raw.eraIndex)), 0, EXPONENTIAL_ERAS.length - 1)
          : 0;
        const genes = cloneGenes(raw.genes);
        const m = /^sp_(\d+)$/.exec(id);
        if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
        sanitized.push({
          id,
          name: String(raw.name || 'Protocell'),
          scientificName: String(raw.scientificName || raw.name || 'Protocell primus'),
          parentId: raw.parentId ? String(raw.parentId) : null,
          childrenIds: Array.isArray(raw.childrenIds) ? raw.childrenIds.map(String) : [],
          eraIndex: eraIdx,
          generation: Number.isFinite(Number(raw.generation)) ? Math.max(0, Math.floor(Number(raw.generation))) : 0,
          createdAtSec: Number.isFinite(Number(raw.createdAtSec)) ? Math.max(0, Number(raw.createdAtSec)) : 0,
          populationShare: Number.isFinite(Number(raw.populationShare)) ? clamp(Number(raw.populationShare), 0, 1) : 0,
          population: Number.isFinite(Number(raw.population)) ? Math.max(0, Number(raw.population)) : 0,
          isExtinct: Boolean(raw.isExtinct),
          originDir: normalizeWorldDir(raw.originDir),
          color: typeof raw.color === 'string' ? raw.color : EXPONENTIAL_ERAS[eraIdx].paletteHint,
          icon: typeof raw.icon === 'string' ? raw.icon : EXPONENTIAL_ERAS[eraIdx].icon,
          genes,
          fitness: computeSpeciesFitness(genes, eraIdx),
          mutationCount: Number.isFinite(Number(raw.mutationCount)) ? Math.max(0, Math.floor(Number(raw.mutationCount))) : 0,
        });
      }
      // Clean any dangling child/parent refs caused by truncation or corrupted payloads.
      for (let i = 0; i < sanitized.length; i++) {
        const sp = sanitized[i];
        if (sp.parentId && !seenIds.has(sp.parentId)) sp.parentId = null;
        sp.childrenIds = sp.childrenIds.filter((cid) => seenIds.has(cid));
      }
      if (sanitized.length > 0) {
        this._species = sanitized;
        this._nextSpeciesNum = Number.isFinite(Number(data.nextSpeciesNum))
          ? Math.max(maxNum + 1, Math.floor(Number(data.nextSpeciesNum)))
          : maxNum + 1;
      }
    }

    const wantedSelected = data.selectedSpeciesId ? String(data.selectedSpeciesId) : null;
    this._selectedSpeciesId = this._findSpecies(wantedSelected)
      ? wantedSelected
      : (this._species[this._species.length - 1]?.id || null);

    this._syncMetricsFromEraProgress();
    return this.getState();
  }
}
