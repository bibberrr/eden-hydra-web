// EDEN // Exponential Expansion — Geopolitics, Ideologies, Routes & Great Filters Engine
// Pure JS module: zero DOM deps, zero Three.js deps, zero raw GLSL.

const DEFAULT_SEED = 42071;
const MAX_EVENTS = 24;
const MAX_RESOLVED_HISTORY = 32;
const MAX_ERA = 9;

/**
 * Deterministic Mulberry32 PRNG (pure integer bit ops, zero Math.random).
 */
function createPrng(seed) {
  let state = (Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : DEFAULT_SEED) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return {
    getState() {
      return state >>> 0;
    },
    setState(s) {
      const next = (Number.isFinite(Number(s)) ? Math.floor(Number(s)) : DEFAULT_SEED) >>> 0;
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
    pick(arr) {
      if (!Array.isArray(arr) || arr.length === 0) return null;
      return arr[this.nextInt() % arr.length];
    },
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * 5 Ideologies / Religions with compatibility affinities (-1..1).
 */
export const IDEOLOGIES = Object.freeze([
  Object.freeze({
    id: 'harmonie',
    name: 'Harmonie',
    icon: '🕊',
    color: '#34d399',
    bonus: '+Diplomatie & lagere oorlogskans',
    desc: 'Evenwicht tussen volkeren, natuur en planetaire biosfeer.',
    affinity: Object.freeze({
      harmonie: 1.0,
      expansie: -0.75,
      wetenschap: 0.35,
      transhumanisme: -0.1,
      sterrengeloof: 0.55,
    }),
  }),
  Object.freeze({
    id: 'expansie',
    name: 'Expansie',
    icon: '⚔',
    color: '#ef4444',
    bonus: '+Vlootkracht & snellere kolonisatie',
    desc: 'Groei door ambitie, verovering en territoriale dominantie.',
    affinity: Object.freeze({
      harmonie: -0.75,
      expansie: 1.0,
      wetenschap: -0.15,
      transhumanisme: 0.3,
      sterrengeloof: -0.35,
    }),
  }),
  Object.freeze({
    id: 'wetenschap',
    name: 'Wetenschap',
    icon: '🔬',
    color: '#38bdf8',
    bonus: '+Filter-afweer & snellere technologie',
    desc: 'Empirische vooruitgang en rationele planetaire bescherming.',
    affinity: Object.freeze({
      harmonie: 0.35,
      expansie: -0.15,
      wetenschap: 1.0,
      transhumanisme: 0.65,
      sterrengeloof: -0.25,
    }),
  }),
  Object.freeze({
    id: 'transhumanisme',
    name: 'Transhumanisme',
    icon: '⚡',
    color: '#a78bfa',
    bonus: '+Kardashev-rendement & cyborg-evolutie',
    desc: 'Synthese van biologie, machine en collectief bewustzijn.',
    affinity: Object.freeze({
      harmonie: -0.1,
      expansie: 0.3,
      wetenschap: 0.65,
      transhumanisme: 1.0,
      sterrengeloof: 0.15,
    }),
  }),
  Object.freeze({
    id: 'sterrengeloof',
    name: 'Sterrengeloof',
    icon: '✨',
    color: '#facc15',
    bonus: '+Koloniemoraal & kosmische eenheid',
    desc: 'Spirituele roeping om licht en leven tussen de sterren te dragen.',
    affinity: Object.freeze({
      harmonie: 0.55,
      expansie: -0.35,
      wetenschap: -0.25,
      transhumanisme: 0.15,
      sterrengeloof: 1.0,
    }),
  }),
]);

const IDEOLOGY_MAP = new Map(IDEOLOGIES.map((item) => [item.id, item]));

/**
 * 4 Toggleable Great Filter Crisis Definitions.
 */
export const GREAT_FILTERS = Object.freeze([
  Object.freeze({
    id: 'climate_tipping',
    name: 'Klimaatkantelpunt',
    icon: '🌡',
    severity: 0.68,
    minEra: 5,
    color: '#f97316',
    desc: 'Ontregelde koolstofcyclus en extreme stormgordels bedreigen megasteden en oogsten.',
  }),
  Object.freeze({
    id: 'pandemic',
    name: 'Pandemie',
    icon: '☣',
    severity: 0.55,
    minEra: 3,
    color: '#84cc16',
    desc: 'Snel muterende biosfeerverwekker verspreidt zich langs handelskaravanen en havens.',
  }),
  Object.freeze({
    id: 'ai_uprising',
    name: 'AI-Opstand',
    icon: '🤖',
    severity: 0.84,
    minEra: 6,
    color: '#a855f7',
    desc: 'Autonome oorlogsnetwerken keren zich tegen hun scheppers in het orbitale grid.',
  }),
  Object.freeze({
    id: 'grey_goo',
    name: 'Nanoswarm (Grey Goo)',
    icon: '🕸',
    severity: 0.96,
    minEra: 8,
    color: '#ef4444',
    desc: 'Zelfreplicerende nanomachines verteren materie in een kettingreactie over werelden.',
  }),
]);

const FILTER_MAP = new Map(GREAT_FILTERS.map((item) => [item.id, item]));

const DEFAULT_FACTIONS = Object.freeze([
  Object.freeze({
    id: 'steenbouwers',
    name: 'Steenbouwers',
    archetypeId: 'steenbouwers',
    color: '#64748b',
    accentHex: '#f59e0b',
    ethos: 'Bouwers',
    ideologyId: 'wetenschap',
    aggression: 0.24,
    population: 120,
    alive: true,
  }),
  Object.freeze({
    id: 'zonnewandelaars',
    name: 'Zonnewandelaars',
    archetypeId: 'zonnewandelaars',
    color: '#eab308',
    accentHex: '#fef3c7',
    ethos: 'Vredig',
    ideologyId: 'harmonie',
    aggression: 0.18,
    population: 110,
    alive: true,
  }),
  Object.freeze({
    id: 'koraalwevers',
    name: 'Koraalwevers',
    archetypeId: 'koraalwevers',
    color: '#06b6d4',
    accentHex: '#6366f1',
    ethos: 'Geleerd',
    ideologyId: 'sterrengeloof',
    aggression: 0.22,
    population: 95,
    alive: true,
  }),
  Object.freeze({
    id: 'vuurmeesters',
    name: 'Vuurmeesters',
    archetypeId: 'vuurmeesters',
    color: '#dc2626',
    accentHex: '#1f232c',
    ethos: 'Krijgers',
    ideologyId: 'expansie',
    aggression: 0.82,
    population: 105,
    alive: true,
  }),
]);

const VALID_STANCES = new Set(['allied', 'neutral', 'tension', 'war']);

function stanceFromScore(score) {
  if (score >= 45) return 'allied';
  if (score >= -15) return 'neutral';
  if (score >= -50) return 'tension';
  return 'war';
}

function stanceLabelDutch(stance) {
  if (stance === 'allied') return 'bondgenootschap';
  if (stance === 'war') return 'oorlog';
  if (stance === 'tension') return 'spanning';
  return 'neutraliteit';
}

function getIdeologyAffinity(idA, idB) {
  const a = IDEOLOGY_MAP.get(idA);
  if (!a || !IDEOLOGY_MAP.has(idB)) return 0;
  return clamp(Number(a.affinity?.[idB]) || 0, -1, 1);
}

/**
 * Pure simulation engine for factions, ideologies, diplomatic stances,
 * trade/colony/war routes, Planetary Defense, and toggleable Great Filters.
 */
export class GeopoliticsFiltersEngine {
  constructor({ seed = DEFAULT_SEED } = {}) {
    this._seed = (Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : DEFAULT_SEED) >>> 0;
    this._rng = createPrng(this._seed);
    this._factions = [];
    this._relations = new Map();
    this._routes = [];
    this._events = [];
    this._resolvedFilters = [];
    this._defendedCrisisCount = 0;
    this._failedCrisisCount = 0;
    this._activeCrisis = null;
    this._filtersEnabled = true;
    this._shield = 25;
    this._armsRace = 18;
    this._era = 0;
    this._crisisCooldown = 20;
    this._stepCount = 0;
    this._initDefaults();
  }

  _initDefaults() {
    this._rng = createPrng(this._seed);
    this._factions = DEFAULT_FACTIONS.map((f) => ({
      id: f.id,
      name: f.name,
      archetypeId: f.archetypeId,
      color: f.color,
      accentHex: f.accentHex,
      ethos: f.ethos,
      ideologyId: f.ideologyId,
      aggression: f.aggression,
      population: f.population,
      alive: f.alive,
    }));
    this._relations.clear();
    for (let i = 0; i < this._factions.length; i++) {
      for (let j = i + 1; j < this._factions.length; j++) {
        const a = this._factions[i];
        const b = this._factions[j];
        const affinity = getIdeologyAffinity(a.ideologyId, b.ideologyId);
        const jitter = (this._rng.next() - 0.5) * 28;
        const aggPenalty = (a.aggression + b.aggression) * 14;
        const score = clamp(affinity * 68 + jitter - aggPenalty + 12, -100, 100);
        const stance = stanceFromScore(score);
        const first = a.id < b.id ? a.id : b.id;
        const second = a.id < b.id ? b.id : a.id;
        this._relations.set(pairKey(first, second), {
          a: first,
          b: second,
          score: round2(score),
          stance,
        });
      }
    }
    this._events = [];
    this._resolvedFilters = [];
    this._defendedCrisisCount = 0;
    this._failedCrisisCount = 0;
    this._activeCrisis = null;
    this._filtersEnabled = true;
    this._shield = 25;
    this._armsRace = this._computeBaselineArmsRace();
    this._era = 0;
    this._crisisCooldown = 20;
    this._stepCount = 0;
    this._rebuildRoutes();
  }

  _pushEvent(icon, text, kind = 'info') {
    if (this._events.length >= MAX_EVENTS) {
      this._events.shift();
    }
    this._events.push({
      icon: String(icon || '•'),
      text: String(text || ''),
      kind: String(kind || 'info'),
    });
  }

  _findFactionIndex(factionId) {
    if (factionId === null || factionId === undefined) return -1;
    const key = String(factionId).trim().toLowerCase();
    return this._factions.findIndex(
      (f) =>
        f.id.toLowerCase() === key ||
        f.archetypeId.toLowerCase() === key ||
        f.name.toLowerCase() === key
    );
  }

  _getRelation(idA, idB) {
    const key = pairKey(idA, idB);
    let rel = this._relations.get(key);
    if (!rel) {
      rel = { a: idA < idB ? idA : idB, b: idA < idB ? idB : idA, score: 0, stance: 'neutral' };
      this._relations.set(key, rel);
    }
    return rel;
  }

  _computeBaselineArmsRace() {
    let wars = 0;
    let tensions = 0;
    let expansie = 0;
    for (const f of this._factions) {
      if (f.alive && f.ideologyId === 'expansie') expansie++;
    }
    for (const rel of this._relations.values()) {
      if (rel.stance === 'war') wars++;
      else if (rel.stance === 'tension') tensions++;
    }
    return round2(clamp(10 + wars * 22 + tensions * 10 + expansie * 9, 0, 100));
  }

  _syncTribes(tribes) {
    if (!Array.isArray(tribes) || tribes.length === 0) return;
    for (let i = 0; i < tribes.length; i++) {
      const t = tribes[i];
      if (!t || typeof t !== 'object') continue;
      const archId = t.archetypeId ? String(t.archetypeId).toLowerCase() : '';
      const rawId = t.id !== undefined ? String(t.id).toLowerCase() : '';
      const rawName = t.name ? String(t.name).toLowerCase() : '';

      let idx = -1;
      if (archId) idx = this._factions.findIndex((f) => f.archetypeId === archId || f.id === archId);
      if (idx === -1 && rawId) idx = this._factions.findIndex((f) => f.id === rawId);
      if (idx === -1 && rawName) idx = this._factions.findIndex((f) => f.name.toLowerCase() === rawName);
      if (idx === -1 && i < this._factions.length) idx = i;

      if (idx >= 0) {
        const f = this._factions[idx];
        if (typeof t.name === 'string' && t.name.trim()) f.name = t.name.trim().slice(0, 40);
        if (typeof t.voxelColor === 'string' && t.voxelColor.startsWith('#')) f.color = t.voxelColor;
        else if (typeof t.color === 'string' && t.color.startsWith('#')) f.color = t.color;
        if (typeof t.ethos === 'string' && t.ethos.trim()) f.ethos = t.ethos.trim();
        const popVal = Number(t.memberCount ?? t.pop ?? t.population);
        if (Number.isFinite(popVal) && popVal >= 0) f.population = Math.round(popVal);
        if (typeof t.alive === 'boolean') f.alive = t.alive;
        if (Number.isFinite(Number(t.aggression))) f.aggression = clamp(Number(t.aggression), 0, 1);
      }
    }
  }

  _updateCrisisMetrics() {
    const c = this._activeCrisis;
    if (!c) return;
    const progressRatio = clamp(c.progress / 100, 0, 1);
    const mitigationRatio = clamp(c.defenseProgress / 100, 0, 1);
    const residual = 1 - mitigationRatio * 0.85;
    c.popImpact = round4(clamp(c.severity * (0.08 + 0.52 * progressRatio) * residual, 0, 0.85));
    c.kardashevPenalty = round4(clamp(c.severity * (0.12 + 0.58 * progressRatio) * residual, 0, 0.85));
  }

  _resolveActiveCrisis(viaDefense = true, outcome = null) {
    const c = this._activeCrisis;
    if (!c) return null;
    const finalOutcome = outcome || (viaDefense ? 'defended' : 'impact');
    const summary = {
      id: c.id,
      name: c.name,
      icon: c.icon,
      resolvedAtEra: this._era,
      viaDefense: Boolean(viaDefense),
      outcome: finalOutcome,
      failed: finalOutcome === 'impact',
      popImpact: c.popImpact ?? 0,
      kardashevPenalty: c.kardashevPenalty ?? 0,
    };
    this._resolvedFilters.push(summary);
    if (this._resolvedFilters.length > MAX_RESOLVED_HISTORY) {
      this._resolvedFilters.shift();
    }
    if (finalOutcome === 'impact') {
      this._failedCrisisCount += 1;
      const lossFactor = clamp(c.popImpact ?? (c.severity * 0.35), 0.08, 0.65);
      for (const f of this._factions) {
        if (f.alive !== false && f.population > 0) {
          f.population = Math.max(10, Math.round(f.population * (1 - lossFactor)));
        }
      }
      this._shield = round2(clamp(this._shield * 0.4, 0, 100));
      this._activeCrisis = null;
      this._crisisCooldown = 36;
      this._pushEvent(
        c.icon || '💥',
        `${c.name} bereikte 100% — beschavingsklap (-${Math.round(lossFactor * 100)}% pop).`,
        'crisis'
      );
    } else {
      this._defendedCrisisCount += 1;
      this._activeCrisis = null;
      this._crisisCooldown = 28;
      this._pushEvent('🛡', `${c.name} afgewend door planetaire verdediging.`, 'shield');
    }
    return summary;
  }

  _rebuildRoutes() {
    const routes = [];
    const living = this._factions.filter((f) => f.alive !== false);
    const era = this._era;

    if (era < 3 || living.length === 0) {
      this._routes = routes;
      return;
    }

    // Surface Eden caravans scaled by era and diplomacy
    const maxCaravans = era === 3 ? 3 : era === 4 ? 4 : 6;
    let caravanCount = 0;
    for (let i = 0; i < living.length && caravanCount < maxCaravans; i++) {
      for (let j = i + 1; j < living.length && caravanCount < maxCaravans; j++) {
        const a = living[i];
        const b = living[j];
        const rel = this._getRelation(a.id, b.id);
        let type = null;
        let color = a.color;
        if (rel.stance === 'war') {
          type = 'war';
          color = '#ef4444';
        } else if (rel.stance === 'allied') {
          type = 'trade';
          color = '#34d399';
        } else if (rel.stance === 'neutral' && (era >= 4 || caravanCount < 2)) {
          type = 'trade';
          color = a.color;
        }
        if (type) {
          routes.push({
            id: `caravan_${a.id}_${b.id}`,
            kind: 'caravan',
            fromBody: 'eden',
            toBody: 'eden',
            type,
            factionId: a.id,
            color,
          });
          caravanCount++;
        }
      }
    }

    // Ensure at least one trade caravan exists at Era 3+ if living >= 2 and all were tense
    if (caravanCount === 0 && living.length >= 2) {
      routes.push({
        id: `caravan_${living[0].id}_${living[1].id}`,
        kind: 'caravan',
        fromBody: 'eden',
        toBody: 'eden',
        type: 'trade',
        factionId: living[0].id,
        color: living[0].color,
      });
    }

    const warPair = Array.from(this._relations.values()).find((r) => r.stance === 'war');
    const fPick = (idx) => living[idx % living.length];

    // Orbital & Lunar fleets at Era 7+ (Kardashev I)
    if (era >= 7) {
      routes.push({
        id: 'fleet_eden_ring',
        kind: 'fleet',
        fromBody: 'eden',
        toBody: 'orbital_ring',
        type: 'trade',
        factionId: fPick(0).id,
        color: '#38bdf8',
      });
      routes.push({
        id: 'fleet_eden_luna',
        kind: 'fleet',
        fromBody: 'eden',
        toBody: 'luna',
        type: 'colony',
        factionId: fPick(1).id,
        color: fPick(1).color,
      });
      if (living.length >= 3) {
        routes.push({
          id: 'fleet_ring_luna',
          kind: 'fleet',
          fromBody: 'orbital_ring',
          toBody: 'luna',
          type: 'trade',
          factionId: fPick(2).id,
          color: '#34d399',
        });
      }
      if (warPair) {
        routes.push({
          id: 'fleet_war_luna',
          kind: 'fleet',
          fromBody: 'eden',
          toBody: 'luna',
          type: 'war',
          factionId: warPair.a,
          color: '#ef4444',
        });
      }
    }

    // Interplanetary fleets to Ares & Boreas at Era 8+
    if (era >= 8) {
      routes.push({
        id: 'fleet_eden_ares',
        kind: 'fleet',
        fromBody: 'eden',
        toBody: 'ares',
        type: 'colony',
        factionId: fPick(3).id,
        color: '#f97316',
      });
      routes.push({
        id: 'fleet_luna_ares',
        kind: 'fleet',
        fromBody: 'luna',
        toBody: 'ares',
        type: 'trade',
        factionId: fPick(0).id,
        color: '#fbbf24',
      });
      routes.push({
        id: 'fleet_eden_boreas',
        kind: 'fleet',
        fromBody: 'eden',
        toBody: 'boreas',
        type: 'colony',
        factionId: fPick(2).id,
        color: '#22d3ee',
      });
      if (warPair) {
        routes.push({
          id: 'fleet_war_ares',
          kind: 'fleet',
          fromBody: 'ares',
          toBody: 'boreas',
          type: 'war',
          factionId: warPair.b,
          color: '#ef4444',
        });
      }
    }

    // Kardashev II Dyson-Swarm fleets at Era 9
    if (era >= 9) {
      routes.push({
        id: 'fleet_ring_dyson',
        kind: 'fleet',
        fromBody: 'orbital_ring',
        toBody: 'dyson_swarm',
        type: 'trade',
        factionId: fPick(0).id,
        color: '#facc15',
      });
      routes.push({
        id: 'fleet_eden_dyson',
        kind: 'fleet',
        fromBody: 'eden',
        toBody: 'dyson_swarm',
        type: 'colony',
        factionId: fPick(1).id,
        color: '#fde047',
      });
      routes.push({
        id: 'fleet_ares_dyson',
        kind: 'fleet',
        fromBody: 'ares',
        toBody: 'dyson_swarm',
        type: 'trade',
        factionId: fPick(3).id,
        color: '#fb923c',
      });
      routes.push({
        id: 'fleet_boreas_dyson',
        kind: 'fleet',
        fromBody: 'boreas',
        toBody: 'dyson_swarm',
        type: 'trade',
        factionId: fPick(2).id,
        color: '#38bdf8',
      });
      if (warPair) {
        routes.push({
          id: 'fleet_war_dyson',
          kind: 'fleet',
          fromBody: 'dyson_swarm',
          toBody: 'orbital_ring',
          type: 'war',
          factionId: warPair.a,
          color: '#ef4444',
        });
      }
    }

    this._routes = routes;
  }

  setFiltersEnabled(on) {
    const next = Boolean(on);
    if (!next && this._activeCrisis) {
      const clearedName = this._activeCrisis.name;
      this._activeCrisis = null;
      this._crisisCooldown = Math.max(this._crisisCooldown, 20);
      this._pushEvent('🟢', `${clearedName} beëindigd (Great Filters uitgeschakeld).`, 'filter');
    }
    if (next !== this._filtersEnabled) {
      this._filtersEnabled = next;
      this._pushEvent(
        next ? '⚠️' : '🟢',
        next ? 'Great Filters ingeschakeld.' : 'Great Filters gepauzeerd.',
        'filter'
      );
    }
    return this._filtersEnabled;
  }

  areFiltersEnabled() {
    return this._filtersEnabled;
  }

  triggerFilter(filterId) {
    const filter = FILTER_MAP.get(String(filterId ?? '').trim());
    if (!filter) return null;

    this._activeCrisis = {
      id: filter.id,
      name: filter.name,
      icon: filter.icon,
      severity: filter.severity,
      progress: 8,
      defenseProgress: 0,
      popImpact: 0,
      kardashevPenalty: 0,
      startedAtEra: this._era,
    };
    this._updateCrisisMetrics();
    this._pushEvent(filter.icon, `Great Filter actief: ${filter.name}!`, 'crisis');
    return { ...this._activeCrisis };
  }

  activatePlanetaryDefense() {
    const prevShield = this._shield;
    this._shield = round2(clamp(this._shield + 35, 0, 100));
    let mitigated = false;
    let resolved = false;

    if (this._activeCrisis) {
      const scienceCount = this._factions.filter(
        (f) => f.alive !== false && f.ideologyId === 'wetenschap'
      ).length;
      const boost = 35 + (prevShield >= 35 ? 5 : 0) + Math.min(8, scienceCount * 2);
      this._activeCrisis.defenseProgress = round2(
        clamp(this._activeCrisis.defenseProgress + boost, 0, 100)
      );
      this._activeCrisis.progress = round2(Math.max(0, this._activeCrisis.progress - 6));
      this._updateCrisisMetrics();
      mitigated = true;

      if (this._activeCrisis.defenseProgress >= 100) {
        this._resolveActiveCrisis(true, 'defended');
        resolved = true;
      } else {
        this._pushEvent(
          '🛡',
          `Schild ${Math.round(this._shield)}% — ${this._activeCrisis.name} ${Math.round(
            this._activeCrisis.defenseProgress
          )}% afgeremd.`,
          'shield'
        );
      }
    } else {
      this._pushEvent(
        '🛡',
        `Planetaire verdediging opgeladen naar ${Math.round(this._shield)}%.`,
        'shield'
      );
    }

    return {
      shield: this._shield,
      mitigated,
      resolved,
      activeCrisis: this._activeCrisis ? { ...this._activeCrisis } : null,
    };
  }

  setIdeology(factionId, ideologyId) {
    const fIdx = this._findFactionIndex(factionId);
    const idKey = String(ideologyId ?? '').trim().toLowerCase();
    const ideology = IDEOLOGY_MAP.get(idKey);
    if (fIdx < 0 || !ideology) return false;

    const faction = this._factions[fIdx];
    const changed = faction.ideologyId !== ideology.id;
    faction.ideologyId = ideology.id;

    // Immediately nudge pairwise diplomacy toward new ideology compatibility
    for (const other of this._factions) {
      if (other.id === faction.id) continue;
      const rel = this._getRelation(faction.id, other.id);
      const aff = getIdeologyAffinity(faction.ideologyId, other.ideologyId);
      rel.score = round2(clamp(rel.score * 0.6 + aff * 40, -100, 100));
      const nextStance = stanceFromScore(rel.score);
      if (nextStance !== rel.stance) {
        rel.stance = nextStance;
        this._pushEvent(
          nextStance === 'war' ? '⚔' : nextStance === 'allied' ? '🤝' : '⚖',
          `${faction.name} en ${other.name}: ${stanceLabelDutch(nextStance)}.`,
          'diplomacy'
        );
      }
    }

    if (changed) {
      this._pushEvent(
        ideology.icon,
        `${faction.name} kiest ideologie: ${ideology.name}.`,
        'ideology'
      );
    }
    this._rebuildRoutes();
    return true;
  }

  step(dt, state = {}) {
    const safeDt = clamp(Number(dt) || 0, 0, 10);
    if (state && typeof state === 'object') {
      const nextEra = state.era ?? state.eraIndex;
      if (nextEra !== undefined && Number.isFinite(Number(nextEra))) {
        this._era = clamp(Math.floor(Number(nextEra)), 0, MAX_ERA);
      }
      if (Array.isArray(state.tribes)) {
        this._syncTribes(state.tribes);
      }
    }

    const hasExplicitScale = state && state.timeScale !== undefined && state.timeScale !== null && Number.isFinite(Number(state.timeScale));
    if (hasExplicitScale && Number(state.timeScale) <= 0) {
      this._rebuildRoutes();
      return this.getState();
    }
    const timeScale = hasExplicitScale ? clamp(Number(state.timeScale), 1, 1000) : 1;
    const timeFactor = clamp(1 + Math.log10(timeScale) * 0.85, 1, 3.6);
    const shieldScale = 1 + (timeFactor - 1) * 0.5;
    this._stepCount++;

    // Count ideologies & diplomacy
    let scienceCount = 0;
    let harmonyCount = 0;
    let expansieCount = 0;
    for (const f of this._factions) {
      if (f.alive === false) continue;
      if (f.ideologyId === 'wetenschap') scienceCount++;
      else if (f.ideologyId === 'harmonie') harmonyCount++;
      else if (f.ideologyId === 'expansie') expansieCount++;
    }

    let warPairs = 0;
    let tensionPairs = 0;
    let alliedPairs = 0;
    const activeCrisisSolidarity = this._activeCrisis ? 10 : 0;

    if (safeDt > 0) {
      // Update pairwise diplomacy toward ideology-driven equilibrium
      for (const rel of this._relations.values()) {
        const a = this._factions.find((f) => f.id === rel.a);
        const b = this._factions.find((f) => f.id === rel.b);
        if (!a || !b || a.alive === false || b.alive === false) continue;

        const aff = getIdeologyAffinity(a.ideologyId, b.ideologyId);
        const noise = (this._rng.next() - 0.5) * 14;
        const warPressure = (this._armsRace / 100) * 16 * (a.aggression + b.aggression) * 0.5;
        const target = clamp(aff * 82 + activeCrisisSolidarity - warPressure + noise, -100, 100);
        const driftRate = clamp(safeDt * 0.18 * timeFactor, 0, 0.35);
        rel.score = round2(clamp(rel.score + (target - rel.score) * driftRate, -100, 100));

        const nextStance = stanceFromScore(rel.score);
        if (nextStance !== rel.stance) {
          rel.stance = nextStance;
          this._pushEvent(
            nextStance === 'war' ? '⚔' : nextStance === 'allied' ? '🤝' : '⚖',
            `${a.name} en ${b.name} gaan naar ${stanceLabelDutch(nextStance)}.`,
            'diplomacy'
          );
        }

        if (rel.stance === 'war') warPairs++;
        else if (rel.stance === 'tension') tensionPairs++;
        else if (rel.stance === 'allied') alliedPairs++;
      }

      // Arms race dynamics
      const eraPressure = this._era >= 4 ? (this._era - 3) * 3.5 : 0;
      const armsTarget = clamp(
        8 + warPairs * 24 + tensionPairs * 10 + expansieCount * 9 + eraPressure - harmonyCount * 7 - alliedPairs * 5,
        0,
        100
      );
      this._armsRace = round2(
        clamp(this._armsRace + (armsTarget - this._armsRace) * clamp(safeDt * 0.25 * timeFactor, 0, 0.5), 0, 100)
      );

      // Crisis & Planetary Defense Shield lifecycle
      if (this._activeCrisis) {
        const c = this._activeCrisis;
        const shieldDecay = (1.15 + c.severity * 1.35) * safeDt * shieldScale;
        this._shield = round2(clamp(this._shield - shieldDecay, 0, 100));

        const scienceMitigation = 1 - Math.min(0.32, scienceCount * 0.08);
        const growthRate = (1.6 + c.severity * 2.4) * scienceMitigation * timeFactor;
        c.progress = round2(clamp(c.progress + safeDt * growthRate, 0, 100));

        if (this._shield >= 75) {
          const passiveDef = (1.8 + scienceCount * 0.5 + (this._shield - 75) * 0.08) * timeFactor;
          c.defenseProgress = round2(clamp(c.defenseProgress + safeDt * passiveDef, 0, 100));
        }
        this._updateCrisisMetrics();

        if (c.defenseProgress >= 100) {
          this._resolveActiveCrisis(true, 'defended');
        } else if (c.progress >= 100) {
          this._resolveActiveCrisis(false, 'impact');
        }
      } else {
        // Gentle shield decay in peacetime
        this._shield = round2(clamp(this._shield - safeDt * 0.12 * shieldScale, 0, 100));
        this._crisisCooldown = Math.max(0, this._crisisCooldown - safeDt * timeFactor);

        // Occasional automatic Great Filter roll ONLY when enabled, no crisis active, and era >= 3
        if (this._filtersEnabled && this._era >= 3 && this._crisisCooldown <= 0) {
          const eligible = GREAT_FILTERS.filter((f) => f.minEra <= this._era);
          if (eligible.length > 0) {
            const pressure = 0.0045 + (this._armsRace / 100) * 0.006 + (this._era >= 7 ? 0.003 : 0);
            const rollChance = clamp(pressure * safeDt * timeFactor, 0, 0.2);
            if (this._rng.next() < rollChance) {
              const picked = this._rng.pick(eligible);
              if (picked) this.triggerFilter(picked.id);
            }
          }
        }
      }
    }

    this._rebuildRoutes();
    return this.getState();
  }

  getActiveRoutes() {
    return this._routes.map((r) => ({ ...r }));
  }

  getState() {
    let warCount = 0;
    let allianceCount = 0;
    const diplomacy = [];
    for (const rel of this._relations.values()) {
      if (rel.stance === 'war') warCount++;
      else if (rel.stance === 'allied') allianceCount++;
      diplomacy.push({ a: rel.a, b: rel.b, score: rel.score, stance: rel.stance });
    }

    const routes = this.getActiveRoutes();
    let tradeCount = 0;
    let fleetCount = 0;
    let caravanCount = 0;
    for (const r of routes) {
      if (r.type === 'trade') tradeCount++;
      if (r.kind === 'fleet') fleetCount++;
      else caravanCount++;
    }

    const factions = this._factions.map((f) => {
      const ideo = IDEOLOGY_MAP.get(f.ideologyId) || IDEOLOGIES[0];
      return {
        ...f,
        ideologyName: ideo.name,
        ideologyIcon: ideo.icon,
        ideologyColor: ideo.color,
      };
    });

    return {
      era: this._era,
      factions,
      diplomacy,
      routes,
      tradeCount,
      warCount,
      allianceCount,
      fleetCount,
      caravanCount,
      armsRace: this._armsRace,
      shield: this._shield,
      filtersEnabled: this._filtersEnabled,
      activeCrisis: this._activeCrisis ? { ...this._activeCrisis } : null,
      resolvedFilters: this._resolvedFilters.map((x) => ({ ...x })),
      resolvedCount: this._resolvedFilters.length,
      defendedCount: this._defendedCrisisCount,
      failedCount: this._failedCrisisCount,
    };
  }

  popEvents() {
    if (this._events.length === 0) return [];
    const out = this._events.splice(0, this._events.length);
    return out;
  }

  serialize() {
    return {
      version: 1,
      seed: this._seed,
      rngState: this._rng.getState(),
      era: this._era,
      filtersEnabled: this._filtersEnabled,
      shield: this._shield,
      armsRace: this._armsRace,
      crisisCooldown: this._crisisCooldown,
      stepCount: this._stepCount,
      defendedCrisisCount: this._defendedCrisisCount,
      failedCrisisCount: this._failedCrisisCount,
      factions: this._factions.map((f) => ({ ...f })),
      relations: Array.from(this._relations.values()).map((r) => ({ ...r })),
      activeCrisis: this._activeCrisis ? { ...this._activeCrisis } : null,
      resolvedFilters: this._resolvedFilters.map((x) => ({ ...x })),
    };
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return false;
    try {
      if (Number.isFinite(Number(data.seed))) {
        this._seed = Math.floor(Number(data.seed)) >>> 0;
      }
      this._rng = createPrng(this._seed);
      if (Number.isFinite(Number(data.rngState))) {
        this._rng.setState(data.rngState);
      }
      this._era = clamp(Math.floor(Number(data.era) || 0), 0, MAX_ERA);
      this._filtersEnabled =
        typeof data.filtersEnabled === 'boolean' ? data.filtersEnabled : true;
      this._shield = Number.isFinite(Number(data.shield))
        ? round2(clamp(Number(data.shield), 0, 100))
        : 25;
      this._armsRace = Number.isFinite(Number(data.armsRace))
        ? round2(clamp(Number(data.armsRace), 0, 100))
        : 18;
      this._crisisCooldown = Math.max(0, Number(data.crisisCooldown) || 0);
      this._stepCount = Math.max(0, Math.floor(Number(data.stepCount) || 0));

      if (Array.isArray(data.factions) && data.factions.length > 0) {
        this._factions = data.factions
          .filter((f) => f && typeof f === 'object' && f.id)
          .map((f) => ({
            id: String(f.id),
            name: String(f.name || f.id),
            archetypeId: String(f.archetypeId || f.id),
            color: String(f.color || '#64748b'),
            accentHex: String(f.accentHex || '#f59e0b'),
            ethos: String(f.ethos || 'Bouwers'),
            ideologyId: IDEOLOGY_MAP.has(f.ideologyId) ? f.ideologyId : 'harmonie',
            aggression: clamp(Number(f.aggression) || 0.25, 0, 1),
            population: Math.max(0, Math.round(Number(f.population) || 0)),
            alive: f.alive !== false,
          }));
      }

      if (Array.isArray(data.relations) && data.relations.length > 0) {
        this._relations.clear();
        for (const r of data.relations) {
          if (!r || typeof r !== 'object' || !r.a || !r.b) continue;
          const a = String(r.a);
          const b = String(r.b);
          const score = round2(clamp(Number(r.score) || 0, -100, 100));
          const stance = VALID_STANCES.has(r.stance) ? r.stance : stanceFromScore(score);
          const key = pairKey(a, b);
          this._relations.set(key, {
            a: a < b ? a : b,
            b: a < b ? b : a,
            score,
            stance,
          });
        }
      }

      if (data.activeCrisis && typeof data.activeCrisis === 'object' && FILTER_MAP.has(data.activeCrisis.id)) {
        const base = FILTER_MAP.get(data.activeCrisis.id);
        this._activeCrisis = {
          id: base.id,
          name: String(data.activeCrisis.name || base.name),
          icon: String(data.activeCrisis.icon || base.icon),
          severity: clamp(Number(data.activeCrisis.severity) || base.severity, 0, 1),
          progress: round2(clamp(Number(data.activeCrisis.progress) || 0, 0, 100)),
          defenseProgress: round2(clamp(Number(data.activeCrisis.defenseProgress) || 0, 0, 100)),
          popImpact: round4(clamp(Number(data.activeCrisis.popImpact) || 0, 0, 0.85)),
          kardashevPenalty: round4(clamp(Number(data.activeCrisis.kardashevPenalty) || 0, 0, 0.85)),
          startedAtEra: clamp(Math.floor(Number(data.activeCrisis.startedAtEra) || 0), 0, MAX_ERA),
        };
      } else {
        this._activeCrisis = null;
      }

      if (Array.isArray(data.resolvedFilters)) {
        this._resolvedFilters = data.resolvedFilters
          .filter((x) => x && typeof x === 'object' && x.id)
          .slice(-MAX_RESOLVED_HISTORY)
          .map((x) => {
            const viaDefense = x.viaDefense !== false;
            const outcome = typeof x.outcome === 'string' ? x.outcome : (viaDefense ? 'defended' : 'impact');
            return {
              id: String(x.id),
              name: String(x.name || x.id),
              icon: String(x.icon || '🛡'),
              resolvedAtEra: clamp(Math.floor(Number(x.resolvedAtEra) || 0), 0, MAX_ERA),
              viaDefense,
              outcome,
              failed: Boolean(x.failed ?? outcome === 'impact'),
              popImpact: Number.isFinite(Number(x.popImpact)) ? round4(clamp(Number(x.popImpact), 0, 0.85)) : 0,
              kardashevPenalty: Number.isFinite(Number(x.kardashevPenalty)) ? round4(clamp(Number(x.kardashevPenalty), 0, 0.85)) : 0,
            };
          });
      } else {
        this._resolvedFilters = [];
      }

      this._defendedCrisisCount = Number.isFinite(Number(data.defendedCrisisCount))
        ? Math.max(0, Math.floor(Number(data.defendedCrisisCount)))
        : this._resolvedFilters.filter((x) => !x.failed).length;
      this._failedCrisisCount = Number.isFinite(Number(data.failedCrisisCount))
        ? Math.max(0, Math.floor(Number(data.failedCrisisCount)))
        : this._resolvedFilters.filter((x) => x.failed).length;

      this._events = [];
      this._rebuildRoutes();
      return true;
    } catch {
      return false;
    }
  }

  reset(seed) {
    if (seed !== undefined && Number.isFinite(Number(seed))) {
      this._seed = Math.floor(Number(seed)) >>> 0;
    }
    this._initDefaults();
    return this.getState();
  }
}

export { IDEOLOGIES as default };
