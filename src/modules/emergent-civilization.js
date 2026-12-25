// EDEN // Phase 3 — Emergent Civilization Engine
// Procedural languages, 4 archetypal voxel peoples, self-directing observer camera
// & bit-deterministic 45-era civilization sweeps (MIT concepts: thehumanbox + mundarium).

const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

/**
 * Deterministic 32-bit FNV-1a hash returning unsigned uint32.
 */
function fnv1aUpdate(h, str) {
  const s = String(str ?? '');
  let out = h >>> 0;
  for (let i = 0; i < s.length; i++) {
    out ^= s.charCodeAt(i);
    out = Math.imul(out, FNV_PRIME) >>> 0;
  }
  return out >>> 0;
}

function fnv1aHash(str) {
  return fnv1aUpdate(FNV_OFFSET_BASIS, str);
}

function toHex8(u32) {
  return (u32 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deterministic Mulberry32 PRNG (pure integer bit ops, zero Math.random).
 */
function createPrng(seed) {
  let state = (Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : 42071) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return {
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
      return min + (this.nextInt() % Math.max(1, max - min + 1));
    },
    pick(arr) {
      if (!Array.isArray(arr) || arr.length === 0) return '';
      return arr[this.nextInt() % arr.length];
    },
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function capitalize(str) {
  const s = String(str ?? '');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

function normalizeAngleDiff(target, current) {
  let d = (target - current) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * 4 Distinct Archetypal Voxel Civilizations
 */
export const ARCHETYPE_PEOPLES = Object.freeze([
  Object.freeze({
    id: 'steenbouwers',
    name: 'Steenbouwers',
    title: 'Stone Voxel Architects',
    voxelColor: '#64748b',
    accentHex: '#f59e0b',
    ethos: 'Bouwers',
    techAffinity: 0.78,
    buildAffinity: 0.96,
    aggression: 0.24,
    motto: 'Blok voor blok dragen wij de eeuwigheid.',
  }),
  Object.freeze({
    id: 'zonnewandelaars',
    name: 'Zonnewandelaars',
    title: 'Solar Nomads',
    voxelColor: '#eab308',
    accentHex: '#fef3c7',
    ethos: 'Vredig',
    techAffinity: 0.84,
    buildAffinity: 0.62,
    aggression: 0.18,
    motto: 'Waar het licht valt, daar rust onze haard.',
  }),
  Object.freeze({
    id: 'koraalwevers',
    name: 'Koraalwevers',
    title: 'Biolum Reef Mystics',
    voxelColor: '#06b6d4',
    accentHex: '#6366f1',
    ethos: 'Geleerd',
    techAffinity: 0.94,
    buildAffinity: 0.74,
    aggression: 0.22,
    motto: 'In het diepe licht weven wij herinnering.',
  }),
  Object.freeze({
    id: 'vuurmeesters',
    name: 'Vuurmeesters',
    title: 'Magma Forgers',
    voxelColor: '#dc2626',
    accentHex: '#1f232c',
    ethos: 'Krijgers',
    techAffinity: 0.76,
    buildAffinity: 0.82,
    aggression: 0.82,
    motto: 'Uit as en obsidian smeden wij de wil.',
  }),
]);

const ARCHETYPE_MAP = new Map(ARCHETYPE_PEOPLES.map((p) => [p.id, p]));

const PHONOLOGY_PROFILES = {
  steenbouwers: {
    consonants: ['k', 'g', 't', 'd', 'r', 'b', 'm', 'n', 'br', 'kr', 'gr', 'st', 'dr'],
    vowels: ['a', 'o', 'u', 'e', 'oa', 'au'],
    diacritics: ['á', 'ó', 'ú', 'ë', 'ō'],
    syllablePatterns: ['CVC', 'CV', 'CVCV', 'VC', 'CVR'],
    codas: ['k', 'r', 'n', 't', 'g', 'm', 'd'],
    capitalSuffixes: ['holm', 'burcht', 'tor', 'gron', 'stein', 'karn'],
  },
  zonnewandelaars: {
    consonants: ['s', 'l', 'n', 'm', 'v', 'h', 'r', 'y', 'sl', 'al', 'el', 'sh', 'th'],
    vowels: ['a', 'e', 'i', 'o', 'ae', 'ei', 'ia'],
    diacritics: ['é', 'á', 'í', 'î', 'ā'],
    syllablePatterns: ['CV', 'CVV', 'VCV', 'CVC', 'V'],
    codas: ['l', 'n', 's', 'r', 'h', 'm'],
    capitalSuffixes: ['sol', 'aris', 'aen', 'ora', 'iel', 'var'],
  },
  koraalwevers: {
    consonants: ['l', 'w', 'n', 'v', 'y', 'm', 'sh', 'th', 'ph', 'ny', 'ly', 's'],
    vowels: ['i', 'e', 'u', 'o', 'ui', 'io', 'ea', 'ai'],
    diacritics: ['ï', 'é', 'î', 'ū', 'ë'],
    syllablePatterns: ['CV', 'V', 'CVV', 'CVC', 'VC'],
    codas: ['l', 'n', 'm', 'w', 's', 'y'],
    capitalSuffixes: ['lis', 'ven', 'ora', 'lyn', 'mar', 'thi'],
  },
  vuurmeesters: {
    consonants: ['k', 'z', 'v', 'r', 'x', 'd', 't', 'kr', 'dr', 'zr', 'vr', 'sk', 'kh'],
    vowels: ['a', 'o', 'u', 'e', 'aa', 'or', 'ur'],
    diacritics: ['â', 'ó', 'ú', 'ê', 'ā'],
    syllablePatterns: ['CVC', 'CV', 'VC', 'CVR', 'CVCV'],
    codas: ['k', 'x', 'z', 'r', 't', 'd', 'v'],
    capitalSuffixes: ['gath', 'mor', 'rak', 'vorn', 'kal', 'zûr'],
  },
};

function getArchetypeOrDefault(archetypeId, tribeId = 0, seed = 42071) {
  if (archetypeId && ARCHETYPE_MAP.has(archetypeId)) {
    return ARCHETYPE_MAP.get(archetypeId);
  }
  const idx = fnv1aHash(`${Math.floor(Number(seed) || 42071)}:${Math.floor(Number(tribeId) || 0)}:archetype`) % ARCHETYPE_PEOPLES.length;
  return ARCHETYPE_PEOPLES[idx];
}

function uniqueMerge(arrA = [], arrB = [], weight = 0.5, rng = null) {
  const out = [];
  const seen = new Set();
  const maxLen = Math.max(arrA.length, arrB.length);
  for (let i = 0; i < maxLen; i++) {
    const pickA = rng ? rng.next() < weight : i % 2 === 0;
    const primary = pickA ? arrA[i % Math.max(1, arrA.length)] : arrB[i % Math.max(1, arrB.length)];
    const secondary = pickA ? arrB[i % Math.max(1, arrB.length)] : arrA[i % Math.max(1, arrA.length)];
    if (primary && !seen.has(primary)) {
      seen.add(primary);
      out.push(primary);
    }
    if (secondary && !seen.has(secondary) && (!rng || rng.next() < 0.65)) {
      seen.add(secondary);
      out.push(secondary);
    }
  }
  return out;
}

/**
 * Deterministic procedural language generator & dialect blender.
 */
export class ProceduralLanguageEngine {
  constructor() {
    this._cache = new Map();
  }

  _buildSyllable(rng, phonemes, allowDiacritic = true) {
    const pat = rng.pick(phonemes.syllablePatterns) || 'CV';
    const c = () => rng.pick(phonemes.consonants) || 'k';
    const coda = () => rng.pick(phonemes.codas || phonemes.consonants) || 'n';
    const v = () => {
      if (allowDiacritic && phonemes.diacritics?.length && rng.next() < 0.24) {
        return rng.pick(phonemes.diacritics);
      }
      return rng.pick(phonemes.vowels) || 'a';
    };
    let s = '';
    for (let i = 0; i < pat.length; i++) {
      const ch = pat[i];
      if (ch === 'C') s += c();
      else if (ch === 'V') s += v();
      else if (ch === 'R') s += coda();
    }
    return s || `${c()}${v()}`;
  }

  _buildWord(rng, phonemes, minSyl = 1, maxSyl = 2) {
    const count = rng.range(minSyl, maxSyl);
    let w = '';
    for (let i = 0; i < count; i++) {
      w += this._buildSyllable(rng, phonemes, i === 0);
    }
    return w.slice(0, 14);
  }

  generateLanguage(tribeId = 0, seed = 42071, archetypeId = null) {
    const tid = Number.isFinite(Number(tribeId)) ? Math.floor(Number(tribeId)) : 0;
    const s = Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : 42071;
    const arch = getArchetypeOrDefault(archetypeId, tid, s);
    const cacheKey = `${arch.id}:${tid}:${s}`;
    if (this._cache.has(cacheKey)) {
      return this._cloneLanguage(this._cache.get(cacheKey));
    }

    const langSeed = fnv1aHash(`lang:${arch.id}:${tid}:${s}`);
    const rng = createPrng(langSeed);
    const base = PHONOLOGY_PROFILES[arch.id] || PHONOLOGY_PROFILES.steenbouwers;

    // Derive deterministic subset so every tribe ID speaks a unique dialect
    const consonants = [];
    const vowels = [];
    const diacritics = [];
    const syllablePatterns = [...base.syllablePatterns];

    for (let i = 0; i < base.consonants.length; i++) {
      if (i < 5 || rng.next() < 0.72) consonants.push(base.consonants[i]);
    }
    for (let i = 0; i < base.vowels.length; i++) {
      if (i < 3 || rng.next() < 0.78) vowels.push(base.vowels[i]);
    }
    for (let i = 0; i < base.diacritics.length; i++) {
      if (i < 2 || rng.next() < 0.65) diacritics.push(base.diacritics[i]);
    }

    const phonemes = {
      consonants,
      vowels,
      diacritics,
      syllablePatterns,
      codas: [...base.codas],
    };

    const name = capitalize(this._buildWord(rng, phonemes, 2, 3));
    const lexicon = {
      sun: this._buildWord(rng, phonemes, 1, 2),
      water: this._buildWord(rng, phonemes, 1, 2),
      stone: this._buildWord(rng, phonemes, 1, 2),
      fire: this._buildWord(rng, phonemes, 1, 2),
      peace: this._buildWord(rng, phonemes, 1, 2),
      war: this._buildWord(rng, phonemes, 1, 2),
    };
    const greetWord = capitalize(this._buildWord(rng, phonemes, 1, 2));
    const greeting = `${greetWord} ${lexicon.sun}`;
    const cryA = this._buildWord(rng, phonemes, 1, 1).toUpperCase();
    const cryB = lexicon.fire.toUpperCase();
    const warCry = `${cryA}! ${cryB}-${lexicon.war.toUpperCase()}!`;
    const capStem = capitalize(this._buildWord(rng, phonemes, 1, 2));
    const capSuffix = rng.pick(base.capitalSuffixes) || 'tor';
    const capital = `${capStem}${capSuffix}`;

    const lang = {
      id: cacheKey,
      tribeId: tid,
      seed: s,
      archetypeId: arch.id,
      name,
      greeting,
      warCry,
      capital,
      lexicon,
      phonemes,
      loanwords: [],
      parents: null,
    };

    this._cache.set(cacheKey, lang);
    return this._cloneLanguage(lang);
  }

  blendLanguages(langA, langB, weight = 0.5) {
    if (!langA && !langB) return this.generateLanguage(0, 42071);
    if (!langA) return this._cloneLanguage(langB);
    if (!langB) return this._cloneLanguage(langA);

    const w = clamp(Number.isFinite(Number(weight)) ? Number(weight) : 0.5, 0, 1);
    const blendSeed = fnv1aHash(`blend:${langA.name}:${langB.name}:${Math.round(w * 1000)}`);
    const rng = createPrng(blendSeed);

    const phonemes = {
      consonants: uniqueMerge(langA.phonemes?.consonants, langB.phonemes?.consonants, w, rng),
      vowels: uniqueMerge(langA.phonemes?.vowels, langB.phonemes?.vowels, w, rng),
      diacritics: uniqueMerge(langA.phonemes?.diacritics, langB.phonemes?.diacritics, w, rng),
      syllablePatterns: uniqueMerge(langA.phonemes?.syllablePatterns, langB.phonemes?.syllablePatterns, w, rng),
      codas: uniqueMerge(langA.phonemes?.codas, langB.phonemes?.codas, w, rng),
    };

    const concepts = ['sun', 'water', 'stone', 'fire', 'peace', 'war'];
    const lexicon = {};
    const loanwords = [];
    let fromA = 0;
    let fromB = 0;

    for (let i = 0; i < concepts.length; i++) {
      const concept = concepts[i];
      const wordA = langA.lexicon?.[concept] ?? '';
      const wordB = langB.lexicon?.[concept] ?? '';
      let takeA;
      // Guarantee both parents contribute at least one loanword when blended strictly (0 < w < 1)
      if (w > 0 && w < 1 && i === concepts.length - 1 && fromA === 0) takeA = true;
      else if (w > 0 && w < 1 && i === concepts.length - 1 && fromB === 0) takeA = false;
      else if (w > 0 && w < 1 && i === concepts.length - 2 && fromA === 0) takeA = true;
      else if (w > 0 && w < 1 && i === concepts.length - 2 && fromB === 0) takeA = false;
      else takeA = rng.next() < w;

      if (takeA && wordA) {
        lexicon[concept] = wordA;
        loanwords.push({ concept, word: wordA, from: langA.name });
        fromA++;
      } else if (wordB) {
        lexicon[concept] = wordB;
        loanwords.push({ concept, word: wordB, from: langB.name });
        fromB++;
      } else {
        const invented = this._buildWord(rng, phonemes, 1, 2);
        lexicon[concept] = invented;
        loanwords.push({ concept, word: invented, from: 'hybrid' });
      }
    }

    const halfA = langA.name.slice(0, Math.max(2, Math.ceil(langA.name.length * 0.55)));
    const halfB = langB.name.slice(Math.floor(langB.name.length * 0.45));
    const name = capitalize(`${halfA}${halfB}`.slice(0, 16));

    const gA = String(langA.greeting || '').split(/\s+/)[0] || capitalize(lexicon.sun);
    const gB = String(langB.greeting || '').split(/\s+/)[1] || lexicon.peace;
    const greeting = `${gA} ${gB}`.trim();

    const warCry = `${String(lexicon.fire).toUpperCase()}! ${String(lexicon.war).toUpperCase()}!`;
    const capA = String(langA.capital || langA.name).slice(0, Math.max(3, Math.ceil(String(langA.capital || langA.name).length * 0.5)));
    const capB = String(langB.capital || langB.name).slice(Math.floor(String(langB.capital || langB.name).length * 0.45));
    const capital = capitalize(`${capA}${capB}`.slice(0, 16));

    return {
      id: `blend:${toHex8(blendSeed)}`,
      tribeId: null,
      seed: blendSeed,
      archetypeId: w >= 0.5 ? langA.archetypeId : langB.archetypeId,
      name,
      greeting,
      warCry,
      capital,
      lexicon,
      phonemes,
      loanwords,
      parents: [langA.name, langB.name],
      blendWeight: w,
    };
  }

  _cloneLanguage(lang) {
    return {
      ...lang,
      lexicon: { ...lang.lexicon },
      phonemes: {
        consonants: [...(lang.phonemes?.consonants || [])],
        vowels: [...(lang.phonemes?.vowels || [])],
        diacritics: [...(lang.phonemes?.diacritics || [])],
        syllablePatterns: [...(lang.phonemes?.syllablePatterns || [])],
        codas: [...(lang.phonemes?.codas || [])],
      },
      loanwords: Array.isArray(lang.loanwords) ? lang.loanwords.map((lw) => ({ ...lw })) : [],
      parents: Array.isArray(lang.parents) ? [...lang.parents] : null,
    };
  }
}

const HOTSPOT_BASE_WEIGHTS = {
  blast: 100,
  crater: 95,
  war: 86,
  tribe: 72,
  rig: 68,
  city: 60,
  event: 50,
};

/**
 * Self-directing cinema camera that scores live hotspots and yields cleanly to manual pointer drag.
 */
export class ObserverCameraDirector {
  constructor({ dwellSeconds = 5.5, slewRate = 2.4 } = {}) {
    this._enabled = false;
    this._disposed = false;
    this._yieldRemaining = 0;
    this._dwellSeconds = Math.max(1, Number(dwellSeconds) || 5.5);
    this._slewRate = Math.max(0.2, Number(slewRate) || 2.4);
    this._timeOnTarget = 0;
    this._currentTarget = null;
    this._cameraState = {
      azimuth: 0,
      polar: Math.PI * 0.42,
      distance: 118,
    };
    this._orbitPhase = 0;
    this._listeners = [];
  }

  setEnabled(on) {
    if (this._disposed) return false;
    const next = !!on;
    this._enabled = next;
    if (next) {
      this._yieldRemaining = 0;
      this._timeOnTarget = this._dwellSeconds;
    }
    return this._enabled;
  }

  isEnabled() {
    return this._enabled && !this._disposed;
  }

  toggle() {
    return this.setEnabled(!this._enabled);
  }

  yieldToUser(duration = 6) {
    const dur = Math.max(0, Number(duration) || 0);
    this._yieldRemaining = Math.max(this._yieldRemaining, dur);
    return this._yieldRemaining;
  }

  isYielding() {
    return this._yieldRemaining > 0;
  }

  getCurrentTarget() {
    return this._currentTarget ? { ...this._currentTarget } : null;
  }

  getCameraState() {
    return { ...this._cameraState };
  }

  _collectHotspots(ctx = {}) {
    const candidates = [];

    if (Array.isArray(ctx.hotspots)) {
      for (let i = 0; i < ctx.hotspots.length; i++) {
        const h = ctx.hotspots[i];
        if (!h || typeof h !== 'object') continue;
        const kind = String(h.kind || 'event');
        const base = HOTSPOT_BASE_WEIGHTS[kind] ?? 50;
        const score = Number.isFinite(Number(h.score)) ? Number(h.score) : base;
        candidates.push({
          id: String(h.id ?? `${kind}-${i}`),
          kind,
          label: String(h.label ?? kind),
          score,
          azimuth: Number.isFinite(Number(h.azimuth)) ? Number(h.azimuth) : 0,
          polar: clamp(Number.isFinite(Number(h.polar)) ? Number(h.polar) : Math.PI * 0.42, 0.28, Math.PI - 0.28),
          distance: clamp(Number.isFinite(Number(h.distance)) ? Number(h.distance) : 108, 60, 220),
        });
      }
    }

    if (ctx.recentBlast) {
      const b = ctx.recentBlast;
      candidates.push({
        id: String(b.id ?? 'recent-blast'),
        kind: 'blast',
        label: String(b.label ?? 'Recente Inslag'),
        score: Number.isFinite(Number(b.intensity)) ? 90 + clamp(Number(b.intensity), 0, 2) * 15 : HOTSPOT_BASE_WEIGHTS.blast,
        azimuth: Number.isFinite(Number(b.azimuth)) ? Number(b.azimuth) : this._orbitPhase,
        polar: clamp(Number.isFinite(Number(b.polar)) ? Number(b.polar) : Math.PI * 0.4, 0.28, Math.PI - 0.28),
        distance: clamp(Number.isFinite(Number(b.distance)) ? Number(b.distance) : 88, 62, 180),
      });
    }

    const craters = ctx.craters ?? ctx.renderer?.terrainUniforms?.uCraters?.value;
    if (Array.isArray(craters)) {
      for (let i = 0; i < craters.length; i++) {
        const c = craters[i];
        const w = Number(c?.w ?? 0);
        if (w <= 0.15) continue;
        const x = Number(c?.x ?? 0);
        const y = Number(c?.y ?? 0);
        const z = Number(c?.z ?? 1);
        const len = Math.hypot(x, y, z) || 1;
        const nx = x / len;
        const ny = clamp(y / len, -1, 1);
        const nz = z / len;
        candidates.push({
          id: `crater-${i}`,
          kind: 'crater',
          label: `Krater #${i + 1}`,
          score: HOTSPOT_BASE_WEIGHTS.crater * clamp(w, 0.4, 1.4),
          azimuth: Math.atan2(nz, nx),
          polar: Math.acos(ny),
          distance: 92,
        });
      }
    }

    const wars = Number(ctx.activeWars ?? ctx.wars ?? ctx.planet?.state?.wars ?? 0);
    if (wars > 0) {
      candidates.push({
        id: 'active-war',
        kind: 'war',
        label: `Actieve Oorlog (${wars})`,
        score: HOTSPOT_BASE_WEIGHTS.war + Math.min(20, wars * 5),
        azimuth: this._orbitPhase + 1.1,
        polar: Math.PI * 0.38,
        distance: 96,
      });
    }

    const tribes = Array.isArray(ctx.tribes) ? ctx.tribes : [];
    if (tribes.length > 0) {
      let best = tribes[0];
      for (let i = 1; i < tribes.length; i++) {
        if ((Number(tribes[i]?.memberCount) || 0) > (Number(best?.memberCount) || 0)) {
          best = tribes[i];
        }
      }
      const members = Number(best?.memberCount ?? 0);
      candidates.push({
        id: `tribe-${best?.id ?? 0}`,
        kind: 'tribe',
        label: `Stam #${(Number(best?.id) || 0) + 1}`,
        score: HOTSPOT_BASE_WEIGHTS.tribe + Math.min(18, members * 0.6),
        azimuth: Number.isFinite(Number(best?.azimuth)) ? Number(best.azimuth) : ((Number(best?.id) || 0) * 1.47 + 0.4),
        polar: clamp(Number.isFinite(Number(best?.polar)) ? Number(best.polar) : Math.PI * 0.44, 0.3, Math.PI - 0.3),
        distance: 84,
      });
    }

    const rigs = Array.isArray(ctx.rigs)
      ? ctx.rigs
      : (typeof ctx.rigManager?.listActive === 'function' ? ctx.rigManager.listActive() : []);
    if (rigs.length > 0) {
      const r = rigs[0];
      candidates.push({
        id: `rig-${r?.id ?? 0}`,
        kind: 'rig',
        label: String(r?.name ?? r?.kind ?? 'Voxel Rig'),
        score: HOTSPOT_BASE_WEIGHTS.rig + Math.min(12, rigs.length * 2),
        azimuth: Number.isFinite(Number(r?.azimuth)) ? Number(r.azimuth) : (this._orbitPhase + 2.2),
        polar: clamp(Number.isFinite(Number(r?.polar)) ? Number(r.polar) : Math.PI * 0.46, 0.3, Math.PI - 0.3),
        distance: 78,
      });
    }

    const buildings = Number(ctx.buildings ?? ctx.planet?.state?.buildings ?? 0);
    if (buildings > 0) {
      candidates.push({
        id: 'city-expansion',
        kind: 'city',
        label: `Stedelijke Groei (${buildings})`,
        score: HOTSPOT_BASE_WEIGHTS.city + Math.min(18, buildings * 0.4),
        azimuth: this._orbitPhase * 0.7 + 0.6,
        polar: Math.PI * 0.43,
        distance: 102,
      });
    }

    if (candidates.length === 0) {
      candidates.push({
        id: 'orbital-sweep',
        kind: 'event',
        label: 'Orbitaal Overzicht',
        score: 20,
        azimuth: this._orbitPhase,
        polar: Math.PI * 0.41,
        distance: 122,
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates;
  }

  update(dt, ctx = {}) {
    if (this._disposed) {
      return { active: false, yielding: false, target: null, cameraState: this.getCameraState(), changed: false };
    }
    const step = clamp(Number.isFinite(Number(dt)) ? Number(dt) : 0, 0, 0.25);

    if (ctx.userDragging || (Number(ctx.manualDelta) || 0) > 0) {
      this.yieldToUser(Number(ctx.yieldDuration) || 6);
    }

    if (this._yieldRemaining > 0) {
      this._yieldRemaining = Math.max(0, this._yieldRemaining - step);
    }

    if (!this._enabled) {
      return {
        active: false,
        yielding: this._yieldRemaining > 0,
        target: this.getCurrentTarget(),
        cameraState: this.getCameraState(),
        changed: false,
      };
    }

    if (this._yieldRemaining > 0) {
      return {
        active: false,
        yielding: true,
        target: this.getCurrentTarget(),
        cameraState: this.getCameraState(),
        changed: false,
      };
    }

    // Sync starting state from external cameraState if provided
    if (ctx.cameraState && typeof ctx.cameraState === 'object') {
      if (Number.isFinite(Number(ctx.cameraState.azimuth))) this._cameraState.azimuth = Number(ctx.cameraState.azimuth);
      if (Number.isFinite(Number(ctx.cameraState.polar))) this._cameraState.polar = Number(ctx.cameraState.polar);
      if (Number.isFinite(Number(ctx.cameraState.distance))) this._cameraState.distance = Number(ctx.cameraState.distance);
    }

    this._orbitPhase += step * 0.16;
    this._timeOnTarget += step;

    const candidates = this._collectHotspots(ctx);
    const best = candidates[0];
    const shouldSwitch =
      !this._currentTarget
      || this._timeOnTarget >= this._dwellSeconds
      || best.score >= (this._currentTarget.score ?? 0) + 16;

    if (shouldSwitch && best) {
      this._currentTarget = { ...best };
      this._timeOnTarget = 0;
    }

    const target = this._currentTarget || best;
    const alpha = 1 - Math.exp(-this._slewRate * step);

    const prevAz = this._cameraState.azimuth;
    const prevPol = this._cameraState.polar;
    const prevDist = this._cameraState.distance;

    const azGoal = target.azimuth + this._orbitPhase * 0.08;
    this._cameraState.azimuth += normalizeAngleDiff(azGoal, prevAz) * alpha;
    this._cameraState.polar = clamp(prevPol + (target.polar - prevPol) * alpha, 0.28, Math.PI - 0.28);
    this._cameraState.distance = clamp(prevDist + (target.distance - prevDist) * alpha, 60, 220);

    const changed =
      Math.abs(this._cameraState.azimuth - prevAz) > 1e-5
      || Math.abs(this._cameraState.polar - prevPol) > 1e-5
      || Math.abs(this._cameraState.distance - prevDist) > 1e-4;

    if (ctx.cameraState && typeof ctx.cameraState === 'object') {
      ctx.cameraState.azimuth = this._cameraState.azimuth;
      ctx.cameraState.polar = this._cameraState.polar;
      ctx.cameraState.distance = this._cameraState.distance;
    }

    if (typeof ctx.onCameraUpdate === 'function') {
      ctx.onCameraUpdate(this.getCameraState(), this.getCurrentTarget());
    } else if (ctx.planet && typeof ctx.planet.setFocus === 'function') {
      const latDeg = clamp((Math.PI * 0.5 - this._cameraState.polar) * (180 / Math.PI), -80, 80);
      const lonDeg = this._cameraState.azimuth * (180 / Math.PI);
      ctx.planet.setFocus(latDeg, lonDeg);
      if (typeof ctx.planet.setZoom === 'function') {
        ctx.planet.setZoom(this._cameraState.distance);
      }
    }

    return {
      active: true,
      yielding: false,
      target: this.getCurrentTarget(),
      cameraState: this.getCameraState(),
      changed,
    };
  }

  bindPointerYield(element, duration = 6) {
    if (!element || typeof element.addEventListener !== 'function') return () => {};
    const onPointerDown = () => {
      if (this._enabled) this.yieldToUser(duration);
    };
    element.addEventListener('pointerdown', onPointerDown, { passive: true });
    const entry = { element, event: 'pointerdown', handler: onPointerDown };
    this._listeners.push(entry);
    return () => {
      element.removeEventListener('pointerdown', onPointerDown);
      const idx = this._listeners.indexOf(entry);
      if (idx >= 0) this._listeners.splice(idx, 1);
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._enabled = false;
    this._yieldRemaining = 0;
    this._currentTarget = null;
    for (const l of this._listeners) {
      l.element?.removeEventListener?.(l.event, l.handler);
    }
    this._listeners.length = 0;
  }
}

/**
 * Pure integer/fixed-point seeded 45-era civilization simulation sweep.
 * Guaranteed bit-identical FNV-1a hex hash for identical (seed, eras).
 */
export function runDeterminismSweep(seed = 42071, eras = 45) {
  const s = Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : 42071;
  const totalEras = clamp(Number.isFinite(Number(eras)) ? Math.floor(Number(eras)) : 45, 1, 500);
  const rng = createPrng(fnv1aHash(`sweep:${s}:${totalEras}`));
  const langEngine = new ProceduralLanguageEngine();

  const tribes = ARCHETYPE_PEOPLES.map((arch, idx) => ({
    id: idx,
    archetype: arch,
    alive: true,
    pop: 18 + rng.range(0, 14),
    food: 120 + rng.range(0, 40),
    tech: Math.round(arch.techAffinity * 10),
    buildings: 2 + Math.round(arch.buildAffinity * 3),
    aggr: Math.round(arch.aggression * 100),
    language: langEngine.generateLanguage(idx, s, arch.id),
  }));

  let peakPopulation = tribes.reduce((acc, t) => acc + t.pop, 0);
  let languagesFormed = tribes.length;
  let warsFought = 0;
  let hash = fnv1aUpdate(FNV_OFFSET_BASIS, `eden-sweep-v1:${s}:${totalEras}`);
  const eraLog = [];

  for (let era = 1; era <= totalEras; era++) {
    const climateShift = rng.range(-18, 22); // integer environmental modifier
    const aliveTribes = tribes.filter((t) => t.alive);
    let eraEvent = 'groei';
    let eraWars = 0;

    for (let i = 0; i < aliveTribes.length; i++) {
      const t = aliveTribes[i];
      const harvest = 20 + Math.round(t.archetype.buildAffinity * 12) + climateShift + rng.range(-6, 12);
      t.food = Math.max(0, t.food + harvest - Math.floor(t.pop / 2));

      if (t.food > t.pop * 2) {
        t.pop += rng.range(3, 9) + Math.floor(t.tech / 20);
      } else if (t.food < 15) {
        t.pop = Math.max(0, t.pop - rng.range(4, 11));
      } else {
        t.pop += rng.range(-2, 4);
      }

      if (t.pop > 0 && era % 3 === 0) {
        t.tech += 1 + Math.round(t.archetype.techAffinity * 2);
      }
      if (t.pop >= 20 && rng.range(0, 100) < Math.round(t.archetype.buildAffinity * 70)) {
        t.buildings += 1;
      }

      if (t.pop <= 0) {
        t.alive = false;
        t.pop = 0;
        eraEvent = `${t.archetype.name} gevallen`;
      }
    }

    // Deterministic wars or language hybridization between living tribes
    const living = tribes.filter((t) => t.alive);
    if (living.length >= 2) {
      const a = living[rng.range(0, living.length - 1)];
      let b = living[rng.range(0, living.length - 1)];
      if (a.id === b.id) b = living[(living.indexOf(a) + 1) % living.length];

      const warChance = Math.floor((a.aggr + b.aggr) / 4);
      const roll = rng.range(0, 99);
      if (roll < warChance) {
        warsFought++;
        eraWars++;
        const powerA = a.pop + a.tech * 2 + rng.range(0, 20);
        const powerB = b.pop + b.tech * 2 + rng.range(0, 20);
        const loser = powerA >= powerB ? b : a;
        const winner = powerA >= powerB ? a : b;
        const losses = Math.min(loser.pop, rng.range(5, 14));
        loser.pop -= losses;
        winner.food += 24;
        if (loser.pop <= 0) {
          loser.alive = false;
          eraEvent = `${winner.archetype.name} overwint ${loser.archetype.name}`;
        } else {
          eraEvent = `conflict: ${a.archetype.name} vs ${b.archetype.name}`;
        }
      } else if (roll > 74) {
        const dialect = langEngine.blendLanguages(a.language, b.language, 0.5);
        a.language = dialect;
        languagesFormed++;
        eraEvent = `nieuw dialect: ${dialect.name}`;
      }
    }

    const totalPop = tribes.reduce((acc, t) => acc + (t.alive ? t.pop : 0), 0);
    const survivingNow = tribes.reduce((acc, t) => acc + (t.alive ? 1 : 0), 0);
    if (totalPop > peakPopulation) peakPopulation = totalPop;

    // Feed deterministic integer snapshot into FNV-1a state hash
    const eraSig = `${era}|${totalPop}|${survivingNow}|${eraWars}|${languagesFormed}|${tribes.map((t) => `${t.pop}:${t.tech}:${t.buildings}:${t.food}`).join(',')}`;
    hash = fnv1aUpdate(hash, eraSig);

    eraLog.push({
      era,
      population: totalPop,
      tribes: survivingNow,
      wars: eraWars,
      languages: languagesFormed,
      event: eraEvent,
    });
  }

  return {
    seed: s,
    eras: totalEras,
    hash: toHex8(hash),
    peakPopulation,
    survivingTribes: tribes.reduce((acc, t) => acc + (t.alive ? 1 : 0), 0),
    languagesFormed,
    warsFought,
    eraLog,
  };
}

/**
 * Convenience facade caching archetypes & procedural languages per tribe.
 */
export class EmergentCivilizationEngine {
  constructor() {
    this.languageEngine = new ProceduralLanguageEngine();
    this._profileCache = new Map();
  }

  getArchetype(tribeId = 0, seed = 42071) {
    return getArchetypeOrDefault(null, tribeId, seed);
  }

  getTribeProfile(tribeId = 0, seed = 42071) {
    const tid = Number.isFinite(Number(tribeId)) ? Math.floor(Number(tribeId)) : 0;
    const s = Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : 42071;
    const key = `${s}:${tid}`;
    if (this._profileCache.has(key)) {
      return this._profileCache.get(key);
    }
    const archetype = this.getArchetype(tid, s);
    const language = this.languageEngine.generateLanguage(tid, s, archetype.id);
    const profile = { tribeId: tid, seed: s, archetype, language };
    this._profileCache.set(key, profile);
    return profile;
  }

  blendTribes(idA, idB, seed = 42071, weight = 0.5) {
    const profA = this.getTribeProfile(idA, seed);
    const profB = this.getTribeProfile(idB, seed);
    const dialect = this.languageEngine.blendLanguages(profA.language, profB.language, weight);
    return {
      tribeA: profA,
      tribeB: profB,
      dialect,
    };
  }

  getAllProfiles(tribes = [], seed = 42071) {
    if (!Array.isArray(tribes)) return [];
    const out = [];
    for (let i = 0; i < tribes.length; i++) {
      const item = tribes[i];
      const tid = typeof item === 'number' ? item : (item?.id ?? i);
      out.push(this.getTribeProfile(tid, seed));
    }
    return out;
  }

  runDeterminismSweep(seed = 42071, eras = 45) {
    return runDeterminismSweep(seed, eras);
  }

  clearCache() {
    this._profileCache.clear();
  }
}

export { ARCHETYPE_PEOPLES as default };
