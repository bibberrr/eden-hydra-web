// EDEN // HYDRA — Exact 54-Tool MCP-Compatible Sandbox API & Rival-God AI Agent (Phase 3 + Exponential Evolution/Cosmos)
// Inspired by clean-room MCP/agent automation concepts (ethanwiegert/agent-inception MIT).

import { VOXEL_RIG_CATALOG } from './voxel-rigs.js';

const EVO_PRESETS = ['oersoep', 'stam', 'kardashev1'];
const COSMOS_BODY_IDS = ['eden', 'luna', 'ares', 'boreas', 'orbital_ring', 'dyson_swarm'];
const VALID_WEATHERS = ['clear', 'cloudy', 'rain', 'storm'];

function countActiveVec4(arr) {
  if (!Array.isArray(arr)) return 0;
  let count = 0;
  for (let i = 0; i < arr.length; i++) {
    if (Number(arr[i]?.w ?? 0) > 0.05) count++;
  }
  return count;
}

function computeFallbackDiagnostics(ctx) {
  const p = ctx.planet;
  const r = ctx.renderer ?? p?.renderer ?? null;
  const w = p?.wasm ?? null;
  const pd = ctx.planetDestruction ?? null;
  if (!p && !pd) return null;

  const s = p?.state ?? {};
  const vp = p?.getVisualParams?.() ?? {};
  const toNum = (v, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };
  const clampN = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const temp = toNum(vp.temperature ?? s.temperature, 0);
  const moist = toNum(vp.moisture ?? s.moisture, 0.08);
  const water = toNum(vp.water ?? s.waterLevel, 0.5);
  const biodiversity = toNum(vp.biodiversity ?? s.biodiversity, 1);
  const volcanoes = !!(vp.volcanoes ?? s.volcanoes);
  const craters = countActiveVec4(r?.terrainUniforms?.uCraters?.value);
  const hotspots = countActiveVec4(r?.terrainUniforms?.uHotspots?.value);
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

  let tempScore = 100;
  if (temp > 0.24) tempScore = clampN(Math.round(100 - ((temp - 0.24) / 0.61) * 95), 5, 100);
  else if (temp < -0.20) tempScore = clampN(Math.round(100 - ((-0.20 - temp) / 0.65) * 95), 5, 100);

  let moistScore = 100;
  if (moist < 0) moistScore = clampN(Math.round(100 - ((-moist) / 0.85) * 95), 5, 100);
  else if (moist > 0.52) moistScore = clampN(Math.round(100 - ((moist - 0.52) / 0.33) * 42), 50, 100);

  let waterScore = 100;
  if (water < 0.40) waterScore = clampN(Math.round(100 - ((0.40 - water) / 0.15) * 65), 25, 100);
  else if (water > 0.60) waterScore = clampN(Math.round(100 - ((water - 0.60) / 0.30) * 85), 10, 100);

  let bioScore = clampN(Math.round((biodiversity / 1.05) * 92 + (biodiversity > 1.05 ? Math.min(8, (biodiversity - 1.05) * 12) : 0)), 5, 100);
  if (plantData && floraCount === 0 && alive < 6) bioScore = Math.min(bioScore, 25);

  let stabilityScore = 100;
  if (volcanoes) stabilityScore -= 28;
  if (craters > 0) stabilityScore -= Math.min(48, craters * 12);
  if (hotspots > 1) stabilityScore -= Math.min(20, (hotspots - 1) * 5);
  if (fires > 0) stabilityScore -= Math.min(24, fires * 6);
  if (coreCracked) stabilityScore -= 42;
  stabilityScore = clampN(Math.round(stabilityScore), 0, 100);

  let lifeScore = tribes >= 2 && alive >= 16 ? 100 : tribes >= 1 && alive >= 8 ? 84 : tribes >= 1 ? 66 : alive >= 8 ? 54 : alive > 0 ? 38 : 18;
  if (wars >= 2) lifeScore -= 14;
  else if (wars === 1) lifeScore -= 5;
  lifeScore = clampN(Math.round(lifeScore), 0, 100);

  let score = Math.round(clampN(
    tempScore * 0.24 + moistScore * 0.18 + waterScore * 0.14 + bioScore * 0.16 + stabilityScore * 0.16 + lifeScore * 0.12,
    0,
    100,
  ));
  if (coreCracked) score = Math.min(score, 22);

  const grade = score < 42 ? 'Stagnant' : score < 62 ? 'Kwetsbaar' : score < 82 ? 'Stabiel' : 'Bloeiend';
  const tone = score < 42 ? 'crit' : score < 62 ? 'warn' : 'good';

  return {
    source: 'planet-fallback',
    score,
    grade,
    tone,
    seed: Number(s.seed ?? p?.currentSeed ?? 42071),
    epoch: clampN(toNum(s.epoch, 0), 0, 1),
    eraName: String(s.eraName ?? 'Stone'),
    summary: {
      temp,
      moist,
      water,
      biodiversity,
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

function createMulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getSafeWindow(deps) {
  if (deps && deps.windowRef !== undefined) return deps.windowRef;
  return typeof globalThis !== 'undefined' && globalThis.window ? globalThis.window : null;
}

function safeCloneSummary(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    return `{${keys.slice(0, 6).join(',')}${keys.length > 6 ? ',…' : ''}}`;
  }
  return String(value);
}

// Declarative MCP-compatible catalog — EXACTLY 54 tools across 9 categories.
const TOOL_DEFS = [
  // ── 1. Voxel Core (6) ──────────────────────────────────────────────
  {
    name: 'voxel.setMode',
    category: 'voxel',
    description: 'Set Planet Eden voxelization strength/mode (0 = smooth, 1 = full voxelized).',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', description: 'Optional mode label (e.g. "voxel", "hybrid", "smooth").' },
        strength: { type: 'number', minimum: 0, maximum: 1, description: 'Voxelization strength [0..1].' },
      },
      required: [],
    },
    handler(ctx, args) {
      const rawStrength = args?.strength;
      const hasStrength = rawStrength !== null && rawStrength !== undefined && rawStrength !== '' && Number.isFinite(Number(rawStrength));
      const modeStr = typeof args?.mode === 'string' ? args.mode.trim().toLowerCase() : null;
      let targetStrength;
      if (hasStrength) {
        targetStrength = Math.max(0, Math.min(1, Number(rawStrength)));
      } else if (modeStr === 'smooth' || modeStr === 'off' || modeStr === 'false') {
        targetStrength = 0;
      } else if (modeStr === 'hybrid') {
        targetStrength = 0.5;
      } else if (modeStr === 'voxel' || modeStr === 'on' || modeStr === 'true') {
        targetStrength = 1;
      } else if (typeof args?.mode === 'boolean') {
        targetStrength = args.mode ? 1 : 0;
      } else {
        targetStrength = 1;
      }

      if (typeof ctx.setVoxelStrength === 'function') {
        const applied = ctx.setVoxelStrength(targetStrength);
        const finalStrength = Number.isFinite(Number(applied)) ? Math.max(0, Math.min(1, Number(applied))) : targetStrength;
        return {
          ok: true,
          mode: finalStrength >= 0.5 ? 'voxel' : 'smooth',
          strength: finalStrength,
          result: applied,
        };
      }
      if (typeof ctx.setVoxelMode === 'function') {
        const res = ctx.setVoxelMode(targetStrength);
        return {
          ok: true,
          mode: targetStrength >= 0.5 ? 'voxel' : 'smooth',
          strength: targetStrength,
          result: res,
        };
      }
      if (ctx.planet && typeof ctx.planet.setVoxelStrength === 'function') {
        ctx.planet.setVoxelStrength(targetStrength);
        return { ok: true, mode: targetStrength >= 0.5 ? 'voxel' : 'smooth', strength: targetStrength };
      }
      if (ctx.voxelCore && typeof ctx.voxelCore.setMode === 'function') {
        const res = ctx.voxelCore.setMode(targetStrength);
        return { ok: true, mode: targetStrength >= 0.5 ? 'voxel' : 'smooth', strength: targetStrength, result: res };
      }
      return { ok: false, error: 'Voxel mode controller unavailable' };
    },
  },
  {
    name: 'voxel.getMode',
    category: 'voxel',
    description: 'Query current Planet Eden voxelization mode and strength.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (typeof ctx.getVoxelStrength === 'function') {
        const raw = Number(ctx.getVoxelStrength());
        const strength = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 1;
        return { ok: true, mode: strength >= 0.5 ? 'voxel' : 'smooth', strength };
      }
      if (typeof ctx.getVoxelMode === 'function') {
        const res = ctx.getVoxelMode();
        if (res && typeof res === 'object') {
          const rawS = Number(res.strength);
          const strength = Number.isFinite(rawS)
            ? Math.max(0, Math.min(1, rawS))
            : (res.mode === 'smooth' || res.mode === false ? 0 : 1);
          return { ok: true, mode: strength >= 0.5 ? 'voxel' : 'smooth', strength };
        }
        const strength = typeof res === 'number' && Number.isFinite(res)
          ? Math.max(0, Math.min(1, res))
          : (res === false || res === 'smooth' ? 0 : 1);
        return { ok: true, mode: strength >= 0.5 ? 'voxel' : 'smooth', strength };
      }
      if (ctx.planet && typeof ctx.planet.getVoxelStrength === 'function') {
        const raw = Number(ctx.planet.getVoxelStrength());
        const strength = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 1;
        return { ok: true, mode: strength >= 0.5 ? 'voxel' : 'smooth', strength };
      }
      if (ctx.voxelCore && typeof ctx.voxelCore.getMode === 'function') {
        const res = ctx.voxelCore.getMode();
        const strength = typeof res === 'number' && Number.isFinite(res)
          ? Math.max(0, Math.min(1, res))
          : (res === false || res === 'smooth' ? 0 : 1);
        return { ok: true, mode: strength >= 0.5 ? 'voxel' : 'smooth', strength };
      }
      return { ok: false, error: 'Voxel mode controller unavailable' };
    },
  },
  {
    name: 'voxel.carveSubvoxel',
    category: 'voxel',
    description: 'Carve a 1/8-block (2×2×2) micro-voxel octant inside a target voxel cell.',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' },
        sx: { type: 'number', minimum: 0, maximum: 1 },
        sy: { type: 'number', minimum: 0, maximum: 1 },
        sz: { type: 'number', minimum: 0, maximum: 1 },
      },
      required: ['x', 'y', 'z'],
    },
    handler(ctx, args) {
      const gx = Number(args.x ?? args.gx ?? 0) | 0;
      const gy = Number(args.y ?? args.gy ?? 0) | 0;
      const gz = Number(args.z ?? args.gz ?? 0) | 0;
      const subX = Number(args.sx ?? args.subX ?? 0) | 0;
      const subY = Number(args.sy ?? args.subY ?? 0) | 0;
      const subZ = Number(args.sz ?? args.subZ ?? 0) | 0;

      if (ctx.voxelCore && typeof ctx.voxelCore.carveSubvoxel === 'function') {
        const res = ctx.voxelCore.carveSubvoxel(gx, gy, gz, subX, subY, subZ);
        if (res === null || res === undefined || res?.ok === false) {
          return { ok: false, error: res?.error ?? 'Sub-voxel carve failed' };
        }
        return { ok: true, result: res };
      }
      if (ctx.portals && typeof ctx.portals.carveSubvoxel === 'function') {
        const res = ctx.portals.carveSubvoxel({ gx, gy, gz, subX, subY, subZ });
        if (res === null || res === undefined || res?.ok === false) {
          return { ok: false, error: res?.error ?? 'Sub-voxel carving unavailable (portals not booted)' };
        }
        return { ok: true, result: res };
      }
      return { ok: false, error: 'Sub-voxel carving subsystem unavailable' };
    },
  },
  {
    name: 'voxel.collapseMass',
    category: 'voxel',
    description: 'Run mass-conserving collapse on unsupported non-air voxels.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (ctx.voxelCore && typeof ctx.voxelCore.collapseMass === 'function') {
        const res = ctx.voxelCore.collapseMass();
        return { ok: true, result: res };
      }
      if (ctx.portals && typeof ctx.portals.collapseMass === 'function') {
        const res = ctx.portals.collapseMass();
        return { ok: true, result: res };
      }
      return { ok: false, error: 'Mass-conserving collapse subsystem unavailable' };
    },
  },
  {
    name: 'voxel.getStats',
    category: 'voxel',
    description: 'Return greedy meshing, sub-voxel, and LOD stats for the voxel core.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (ctx.voxelCore && typeof ctx.voxelCore.getStats === 'function') {
        return { ok: true, stats: ctx.voxelCore.getStats() };
      }
      if (ctx.portals && typeof ctx.portals.getPhase3DebugInfo === 'function') {
        return { ok: true, stats: ctx.portals.getPhase3DebugInfo() };
      }
      return { ok: false, error: 'Voxel stats subsystem unavailable' };
    },
  },
  {
    name: 'voxel.listEntities',
    category: 'voxel',
    description: 'List all registered greedy-meshed voxel entity kinds.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      const kinds = ctx.voxelCore?.VOXEL_ENTITY_KINDS ?? ctx.voxelCore?.entityKinds ?? null;
      if (Array.isArray(kinds)) {
        return { ok: true, count: kinds.length, entities: kinds.slice() };
      }
      if (ctx.voxelCore && typeof ctx.voxelCore.listEntities === 'function') {
        const entities = ctx.voxelCore.listEntities();
        return { ok: true, count: Array.isArray(entities) ? entities.length : 0, entities };
      }
      return { ok: false, error: 'Voxel entity catalog unavailable' };
    },
  },

  // ── 2. Mechanical Rigs (7) ─────────────────────────────────────────
  {
    name: 'rig.listCatalog',
    category: 'rig',
    description: 'List all voxelized mechanical rig blueprints and their joint definitions.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      const catalog = Object.values(VOXEL_RIG_CATALOG).map((entry) => ({
        id: entry.id,
        name: entry.name,
        description: entry.description,
        speed: entry.speed,
        hoverHeight: entry.hoverHeight,
        jointTypes: entry.jointTypes.slice(),
        jointsCount: entry.joints.length,
      }));
      return { ok: true, catalog, activeCount: ctx.rigManager?.listActive?.().length ?? 0 };
    },
  },
  {
    name: 'rig.spawn',
    category: 'rig',
    description: 'Spawn an articulated voxel rig aligned to Planet Eden sphere surface.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['voxel-rover', 'voxel-skiff', 'voxel-turret'] },
        worldPos: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } } },
        normal: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } } },
      },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.rigManager || typeof ctx.rigManager.spawnRig !== 'function') {
        return { ok: false, error: 'VoxelRigManager unavailable' };
      }
      const rig = ctx.rigManager.spawnRig(args?.kind ?? 'voxel-rover', args?.worldPos ?? null, args?.normal ?? null);
      if (!rig) return { ok: false, error: 'Failed to spawn rig (max cap reached or manager disposed)' };
      return { ok: true, rig };
    },
  },
  {
    name: 'rig.listActive',
    category: 'rig',
    description: 'List all currently spawned voxel rigs on Planet Eden.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.rigManager || typeof ctx.rigManager.listActive !== 'function') {
        return { ok: false, error: 'VoxelRigManager unavailable' };
      }
      const rigs = ctx.rigManager.listActive();
      return { ok: true, count: rigs.length, rigs };
    },
  },
  {
    name: 'rig.enter',
    category: 'rig',
    description: 'Enter and take manual driving control of an active voxel rig.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.rigManager || typeof ctx.rigManager.enterRig !== 'function') {
        return { ok: false, error: 'VoxelRigManager unavailable' };
      }
      const entered = ctx.rigManager.enterRig(args?.id ?? null);
      if (!entered) return { ok: false, error: 'Rig not found or no active rigs to enter' };
      return { ok: true, activeRig: ctx.rigManager.getActiveRig?.() ?? null };
    },
  },
  {
    name: 'rig.exit',
    category: 'rig',
    description: 'Exit the currently driven voxel rig.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.rigManager || typeof ctx.rigManager.exitRig !== 'function') {
        return { ok: false, error: 'VoxelRigManager unavailable' };
      }
      const exited = ctx.rigManager.exitRig();
      return { ok: true, exited };
    },
  },
  {
    name: 'rig.fireTurret',
    category: 'rig',
    description: 'Fire the turret muzzle emitter on a specified or active voxel rig.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.rigManager || typeof ctx.rigManager.fireTurret !== 'function') {
        return { ok: false, error: 'VoxelRigManager unavailable' };
      }
      return ctx.rigManager.fireTurret(args?.id ?? null);
    },
  },
  {
    name: 'rig.clearAll',
    category: 'rig',
    description: 'Remove all active voxel rigs from Planet Eden.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.rigManager || typeof ctx.rigManager.clearAll !== 'function') {
        return { ok: false, error: 'VoxelRigManager unavailable' };
      }
      const prev = ctx.rigManager.listActive?.().length ?? 0;
      ctx.rigManager.clearAll();
      return { ok: true, cleared: prev };
    },
  },

  // ── 3. Civilization & Language (7) ─────────────────────────────────
  {
    name: 'civ.listTribes',
    category: 'civ',
    description: 'List active tribes with archetype profiles and stats.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      const fromGenesis = typeof ctx.genesis?.getTribes === 'function' ? ctx.genesis.getTribes() : null;
      const fromWasm = typeof ctx.planet?.wasm?.getAllTribes === 'function' ? ctx.planet.wasm.getAllTribes(false) : null;
      const fromPlanet = typeof ctx.planet?.getTribes === 'function' ? ctx.planet.getTribes() : null;
      const fromGenesisState = Array.isArray(ctx.genesis?.getState?.()?.tribes) ? ctx.genesis.getState().tribes : null;
      const rawTribes = (Array.isArray(fromGenesis) ? fromGenesis : null)
        ?? (Array.isArray(fromWasm) ? fromWasm : null)
        ?? (Array.isArray(fromPlanet) ? fromPlanet : null)
        ?? fromGenesisState;
      if (!rawTribes && !ctx.civEngine?.getAllProfiles) {
        return { ok: false, error: 'Civilization/tribe subsystem unavailable' };
      }
      const list = Array.isArray(rawTribes) ? rawTribes : [];
      const seed = Number(ctx.planet?.state?.seed ?? ctx.planet?.currentSeed ?? 42071);
      const profiles = ctx.civEngine?.getAllProfiles ? ctx.civEngine.getAllProfiles(list, seed) : list;
      return { ok: true, count: profiles.length, tribes: profiles };
    },
  },
  {
    name: 'civ.getLanguage',
    category: 'civ',
    description: 'Generate or retrieve the deterministic procedural language for a tribe.',
    inputSchema: {
      type: 'object',
      properties: {
        tribeId: { type: ['number', 'string'] },
        seed: { type: 'number' },
      },
      required: ['tribeId'],
    },
    handler(ctx, args) {
      const eng = ctx.civEngine;
      if (!eng) return { ok: false, error: 'EmergentCivilizationEngine unavailable' };
      if (typeof eng.getTribeProfile === 'function') {
        const profile = eng.getTribeProfile(args.tribeId, args.seed);
        return { ok: true, language: profile?.language ?? profile };
      }
      if (typeof eng.generateLanguage === 'function') {
        return { ok: true, language: eng.generateLanguage(args.tribeId, args.seed) };
      }
      return { ok: false, error: 'Language generator unavailable' };
    },
  },
  {
    name: 'civ.blendLanguages',
    category: 'civ',
    description: 'Blend two tribe languages into a hybrid creole dialect with loanwords.',
    inputSchema: {
      type: 'object',
      properties: {
        idA: { type: ['number', 'string'] },
        idB: { type: ['number', 'string'] },
        seed: { type: 'number' },
        weight: { type: 'number', minimum: 0, maximum: 1 },
      },
      required: ['idA', 'idB'],
    },
    handler(ctx, args) {
      const eng = ctx.civEngine;
      if (!eng || typeof eng.blendTribes !== 'function') {
        return { ok: false, error: 'Language blending subsystem unavailable' };
      }
      const hybrid = eng.blendTribes(args.idA, args.idB, args.seed, args.weight ?? 0.5);
      return { ok: true, hybrid };
    },
  },
  {
    name: 'civ.whisper',
    category: 'civ',
    description: 'Send a divine or rival-god whisper to Planet Eden civilizations.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        kind: { type: 'string' },
      },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.genesis || typeof ctx.genesis.sendGodWhisper !== 'function') {
        return { ok: false, error: 'Genesis whisper subsystem unavailable' };
      }
      const res = ctx.genesis.sendGodWhisper(args?.text ?? args?.kind ?? 'peace');
      return { ok: true, message: args?.text ?? args?.kind ?? 'peace', result: res };
    },
  },
  {
    name: 'civ.runDeterminismSweep',
    category: 'civ',
    description: 'Execute a seeded multi-era determinism sweep returning a stable FNV-1a hex hash.',
    inputSchema: {
      type: 'object',
      properties: {
        seed: { type: 'number' },
        eras: { type: 'number', minimum: 1, maximum: 200 },
      },
      required: [],
    },
    handler(ctx, args) {
      const eras = Math.max(1, Math.min(200, Math.floor(Number(args?.eras) || 45)));
      const hasSeed = args?.seed !== null && args?.seed !== undefined && args?.seed !== '' && Number.isFinite(Number(args.seed));
      const seed = hasSeed ? Math.floor(Number(args.seed)) : undefined;
      if (ctx.genesis && typeof ctx.genesis.runSweep === 'function') {
        return { ok: true, sweep: ctx.genesis.runSweep(eras, seed) };
      }
      if (ctx.civEngine && typeof ctx.civEngine.runDeterminismSweep === 'function') {
        const fallbackSeed = seed ?? Number(ctx.planet?.state?.seed ?? ctx.planet?.currentSeed ?? 42071);
        return { ok: true, sweep: ctx.civEngine.runDeterminismSweep(fallbackSeed, eras) };
      }
      return { ok: false, error: 'Determinism sweep subsystem unavailable' };
    },
  },
  {
    name: 'civ.getChronicle',
    category: 'civ',
    description: 'Retrieve the Genesis Chronicle with witness-decay oral history clarity.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.genesis || typeof ctx.genesis.getChronicle !== 'function') {
        return { ok: false, error: 'Genesis Chronicle unavailable' };
      }
      const entries = ctx.genesis.getChronicle();
      return { ok: true, count: Array.isArray(entries) ? entries.length : 0, entries };
    },
  },
  {
    name: 'civ.getDynasties',
    category: 'civ',
    description: 'Retrieve ruling dynasties for all active tribes.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.genesis || typeof ctx.genesis.getDynasties !== 'function') {
        return { ok: false, error: 'Genesis Dynasties unavailable' };
      }
      return { ok: true, dynasties: ctx.genesis.getDynasties() };
    },
  },

  // ── 4. World & Genesis (6) ─────────────────────────────────────────
  {
    name: 'world.getDiagnostics',
    category: 'world',
    description: 'Compute live Planet Eden ecosystem, biome, and civilization diagnostics.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (ctx.genesis) {
        const diag = ctx.genesis.getDiagnostics?.() ?? ctx.genesis.computeDiagnostics?.();
        if (diag) return { ok: true, diagnostics: diag };
      }
      const fallback = computeFallbackDiagnostics(ctx);
      if (fallback) return { ok: true, diagnostics: fallback };
      return { ok: false, error: 'Diagnostics subsystem unavailable' };
    },
  },
  {
    name: 'world.setClimate',
    category: 'world',
    description: 'Adjust global planet temperature and moisture offsets.',
    inputSchema: {
      type: 'object',
      properties: {
        temp: { type: 'number', minimum: -1, maximum: 1 },
        moist: { type: 'number', minimum: -1, maximum: 1 },
      },
      required: ['temp', 'moist'],
    },
    handler(ctx, args) {
      if (!ctx.planet || typeof ctx.planet.setClimate !== 'function') {
        return { ok: false, error: 'Planet climate controller unavailable' };
      }
      ctx.planet.setClimate(Number(args.temp) || 0, Number(args.moist) || 0);
      return { ok: true, temp: Number(args.temp) || 0, moist: Number(args.moist) || 0 };
    },
  },
  {
    name: 'world.setWeather',
    category: 'world',
    description: 'Set Planet Eden weather state (clear, cloudy, rain, storm).',
    inputSchema: {
      type: 'object',
      properties: {
        weather: { type: 'string', enum: VALID_WEATHERS },
      },
      required: ['weather'],
    },
    handler(ctx, args) {
      if (!ctx.planet || typeof ctx.planet.setWeather !== 'function') {
        return { ok: false, error: 'Planet weather controller unavailable' };
      }
      const weather = String(args.weather || 'clear').trim().toLowerCase();
      if (!VALID_WEATHERS.includes(weather)) {
        return { ok: false, error: `Unsupported weather: ${weather}. Expected one of ${VALID_WEATHERS.join(', ')}.` };
      }
      ctx.planet.setWeather(weather);
      if (ctx.genesis) {
        ctx.genesis._weather = weather;
        if (ctx.genesis._refs?.weatherSel) ctx.genesis._refs.weatherSel.value = weather;
      }
      return { ok: true, weather };
    },
  },
  {
    name: 'world.setHour',
    category: 'world',
    description: 'Set solar hour of day on Planet Eden [0..24].',
    inputSchema: {
      type: 'object',
      properties: {
        hour: { type: 'number', minimum: 0, maximum: 24 },
      },
      required: ['hour'],
    },
    handler(ctx, args) {
      if (!ctx.planet || typeof ctx.planet.setHour !== 'function') {
        return { ok: false, error: 'Planet solar clock unavailable' };
      }
      const hour = ((Number(args.hour) || 0) % 24 + 24) % 24;
      ctx.planet.setHour(hour);
      return { ok: true, hour };
    },
  },
  {
    name: 'world.healCraters',
    category: 'world',
    description: 'Accelerate crater-to-lake land recovery across Planet Eden.',
    inputSchema: {
      type: 'object',
      properties: {
        amount: { type: 'number', minimum: 0.05, maximum: 1.0 },
      },
      required: [],
    },
    handler(ctx, args) {
      const amt = Number.isFinite(args?.amount) ? Number(args.amount) : 0.55;
      if (ctx.genesis && typeof ctx.genesis.triggerHealingPulse === 'function') {
        return { ok: true, result: ctx.genesis.triggerHealingPulse(amt) };
      }
      if (ctx.planetDestruction && typeof ctx.planetDestruction.accelerateHealing === 'function') {
        const res = ctx.planetDestruction.accelerateHealing(amt);
        return { ok: true, result: res };
      }
      return { ok: false, error: 'Crater healing subsystem unavailable' };
    },
  },
  {
    name: 'world.restore',
    category: 'world',
    description: 'Restore Planet Eden craters, fractures, fires, and active apocalypse effects.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.planetDestruction || typeof ctx.planetDestruction.restoreWorld !== 'function') {
        return { ok: false, error: 'PlanetDestruction subsystem unavailable' };
      }
      const restored = ctx.planetDestruction.restoreWorld();
      return { ok: true, restored };
    },
  },

  // ── 5. Arsenal & Apocalypse (7) ────────────────────────────────────
  {
    name: 'arsenal.setLoadout',
    category: 'arsenal',
    description: 'Switch the FPS arsenal loadout mode (explorer / arsenal; legacy aliases classic / extreme accepted).',
    inputSchema: {
      type: 'object',
      properties: { mode: { type: 'string', enum: ['explorer', 'arsenal', 'classic', 'extreme'] } },
      required: ['mode'],
    },
    handler(ctx, args) {
      if (!ctx.arsenal || typeof ctx.arsenal.setLoadout !== 'function') {
        return { ok: false, error: 'Arsenal subsystem unavailable' };
      }
      const raw = String(args?.mode ?? '').trim().toLowerCase();
      const normalized = raw === 'arsenal' || raw === 'extreme'
        ? 'arsenal'
        : (raw === 'explorer' || raw === 'classic' ? 'explorer' : null);
      if (!normalized) {
        return { ok: false, error: `Invalid loadout mode: ${args?.mode}. Expected "explorer" or "arsenal".` };
      }
      const applied = ctx.arsenal.setLoadout(normalized) ?? ctx.arsenal.loadout ?? normalized;
      return { ok: true, mode: applied };
    },
  },
  {
    name: 'arsenal.selectWeapon',
    category: 'arsenal',
    description: 'Select an active weapon index in the FPS arsenal.',
    inputSchema: {
      type: 'object',
      properties: { index: { type: 'number', minimum: 0 } },
      required: ['index'],
    },
    handler(ctx, args) {
      if (!ctx.arsenal || typeof ctx.arsenal.selectWeapon !== 'function') {
        return { ok: false, error: 'Arsenal subsystem unavailable' };
      }
      ctx.arsenal.selectWeapon(Number(args.index) | 0);
      return { ok: true, index: Number(args.index) | 0 };
    },
  },
  {
    name: 'arsenal.fire',
    category: 'arsenal',
    description: 'Fire a weapon from the Planet Destruction arsenal.',
    inputSchema: {
      type: 'object',
      properties: {
        weaponId: { type: 'string' },
        opts: { type: 'object' },
      },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.planetDestruction || typeof ctx.planetDestruction.fireWeapon !== 'function') {
        return { ok: false, error: 'PlanetDestruction firing subsystem unavailable' };
      }
      const weaponId = args?.weaponId ?? ctx.arsenal?.getWeapon?.()?.id ?? 'rocket';
      const res = ctx.planetDestruction.fireWeapon(weaponId, args?.opts ?? {});
      return { ok: true, weaponId, result: res };
    },
  },
  {
    name: 'arsenal.crackCore',
    category: 'arsenal',
    description: 'Trigger planetary core cracking apocalypse event.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.planetDestruction || typeof ctx.planetDestruction.crackPlanetCore !== 'function') {
        return { ok: false, error: 'PlanetDestruction subsystem unavailable' };
      }
      const res = ctx.planetDestruction.crackPlanetCore();
      return { ok: true, result: res };
    },
  },
  {
    name: 'arsenal.meteorSwarm',
    category: 'arsenal',
    description: 'Launch a meteor swarm toward Planet Eden.',
    inputSchema: {
      type: 'object',
      properties: { count: { type: 'number', minimum: 1, maximum: 24 } },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.planetDestruction || typeof ctx.planetDestruction.meteorSwarm !== 'function') {
        return { ok: false, error: 'PlanetDestruction subsystem unavailable' };
      }
      const count = Math.max(1, Math.min(24, Math.floor(Number(args?.count) || 7)));
      const res = ctx.planetDestruction.meteorSwarm(count);
      return { ok: true, count, result: res };
    },
  },
  {
    name: 'arsenal.orbitalNuke',
    category: 'arsenal',
    description: 'Detonate an orbital nuke at a world position on Planet Eden.',
    inputSchema: {
      type: 'object',
      properties: {
        worldPos: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } } },
        normal: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } } },
      },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.planetDestruction || typeof ctx.planetDestruction.orbitalNukeAt !== 'function') {
        return { ok: false, error: 'PlanetDestruction subsystem unavailable' };
      }
      const pos = args?.worldPos ?? { x: 0, y: 50, z: 0 };
      const res = ctx.planetDestruction.orbitalNukeAt(pos, args?.normal ?? null);
      return { ok: true, worldPos: pos, result: res };
    },
  },
  {
    name: 'arsenal.setTimeFrozen',
    category: 'arsenal',
    description: 'Freeze or unfreeze projectiles, blasts, meteors, and VFX mid-air.',
    inputSchema: {
      type: 'object',
      properties: { frozen: { type: 'boolean' } },
      required: ['frozen'],
    },
    handler(ctx, args) {
      const frozen = Boolean(args.frozen);
      if (typeof ctx.setTimeFrozen === 'function') {
        const applied = Boolean(ctx.setTimeFrozen(frozen));
        return { ok: true, frozen: applied };
      }
      if (ctx.planetDestruction && typeof ctx.planetDestruction.setTimeFrozen === 'function') {
        ctx.planetDestruction.setTimeFrozen(frozen);
        ctx.portals?.setTimeFrozen?.(frozen);
        return { ok: true, frozen };
      }
      return { ok: false, error: 'Time-Stop subsystem unavailable' };
    },
  },

  // ── 6. Camera, Visor & Logic (5) ───────────────────────────────────
  {
    name: 'cam.setObserverDirector',
    category: 'cam',
    description: 'Enable or disable the self-directing Observer Cinema Camera.',
    inputSchema: {
      type: 'object',
      properties: { enabled: { type: 'boolean' } },
      required: ['enabled'],
    },
    handler(ctx, args) {
      const enabled = Boolean(args.enabled);
      const obsCam = ctx.observerCamera ?? ctx.genesis?.getObserverCamera?.() ?? null;
      if (obsCam && typeof obsCam.setEnabled === 'function') {
        obsCam.setEnabled(enabled);
        ctx.genesis?._syncDirectorUi?.();
        ctx.genesis?._syncObserverTimer?.();
        return { ok: true, enabled: typeof obsCam.isEnabled === 'function' ? Boolean(obsCam.isEnabled()) : enabled };
      }
      if (ctx.genesis && typeof ctx.genesis.toggleObserverCamera === 'function') {
        const current = Boolean(ctx.genesis.getObserverCamera?.()?.isEnabled?.());
        if (current !== enabled) ctx.genesis.toggleObserverCamera();
        return { ok: true, enabled };
      }
      return { ok: false, error: 'ObserverCameraDirector unavailable' };
    },
  },
  {
    name: 'cam.getTelemetry',
    category: 'cam',
    description: 'Read current camera position, target, and active rig/observer telemetry.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (typeof ctx.getTelemetry === 'function') {
        return { ok: true, telemetry: ctx.getTelemetry() };
      }
      if (ctx.camera && ctx.camera.position) {
        return {
          ok: true,
          telemetry: {
            position: [ctx.camera.position.x, ctx.camera.position.y, ctx.camera.position.z],
            observerEnabled: Boolean(ctx.observerCamera?.isEnabled?.()),
            observerTarget: ctx.observerCamera?.getCurrentTarget?.() ?? null,
            drivingRig: ctx.rigManager?.getActiveRig?.() ?? null,
          },
        };
      }
      return { ok: false, error: 'Camera telemetry unavailable' };
    },
  },
  {
    name: 'visor.setMode',
    category: 'cam',
    description: 'Switch the post-pipeline visor shader (off, nvg, thermal, sonar, heatmap).',
    inputSchema: {
      type: 'object',
      properties: { mode: { type: 'string', enum: ['off', 'nvg', 'thermal', 'sonar', 'heatmap'] } },
      required: ['mode'],
    },
    handler(ctx, args) {
      const mode = String(args.mode || 'off').trim().toLowerCase();
      if (ctx.pipeline && typeof ctx.pipeline.setVisor === 'function') {
        const applied = ctx.pipeline.setVisor(mode) ?? mode;
        return { ok: true, mode: applied };
      }
      if (ctx.visualEffects && typeof ctx.visualEffects.setVisor === 'function') {
        const applied = ctx.visualEffects.setVisor(mode) ?? mode;
        return { ok: true, mode: applied };
      }
      return { ok: false, error: 'VisualEffects visor subsystem unavailable' };
    },
  },
  {
    name: 'logic.toggleBay',
    category: 'cam',
    description: 'Open, close, or toggle the Patchable Logic-to-Hydra Bay.',
    inputSchema: {
      type: 'object',
      properties: { open: { type: 'boolean' } },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.logicBay) return { ok: false, error: 'LogicHydraBay unavailable' };
      if (args?.open === true && typeof ctx.logicBay.open === 'function') ctx.logicBay.open();
      else if (args?.open === false && typeof ctx.logicBay.close === 'function') ctx.logicBay.close();
      else if (typeof ctx.logicBay.toggle === 'function') ctx.logicBay.toggle();
      else return { ok: false, error: 'LogicHydraBay toggle method unavailable' };
      return { ok: true, open: Boolean(ctx.logicBay.isOpen?.()) };
    },
  },
  {
    name: 'logic.loadPreset',
    category: 'cam',
    description: 'Load a preset circuit patch into the Logic-to-Hydra Bay.',
    inputSchema: {
      type: 'object',
      properties: { presetId: { type: 'string' } },
      required: ['presetId'],
    },
    handler(ctx, args) {
      if (!ctx.logicBay || typeof ctx.logicBay.loadPreset !== 'function') {
        return { ok: false, error: 'LogicHydraBay unavailable' };
      }
      const res = ctx.logicBay.loadPreset(args.presetId);
      return { ok: true, presetId: args.presetId, result: res };
    },
  },

  // ── 7. AI Portals & Blueprints (4) ─────────────────────────────────
  {
    name: 'portals.populateTargets',
    category: 'portals',
    description: 'Populate voxelized breakable targets inside the active AI Portal.',
    inputSchema: {
      type: 'object',
      properties: { count: { type: 'number', minimum: 1, maximum: 64 } },
      required: [],
    },
    handler(ctx, args) {
      if (!ctx.portals || typeof ctx.portals.populateTargets !== 'function') {
        return { ok: false, error: 'AI Portals bridge unavailable' };
      }
      const count = Math.max(1, Math.min(64, Math.floor(Number(args?.count) || 20)));
      const spawned = ctx.portals.populateTargets(count);
      return { ok: true, count: spawned };
    },
  },
  {
    name: 'portals.exportBlueprint',
    category: 'portals',
    description: 'Export the active AI Portal voxel structure as a shareable blueprint code.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      if (!ctx.portals || typeof ctx.portals.exportBlueprintCode !== 'function') {
        return { ok: false, error: 'AI Portals blueprint export unavailable' };
      }
      const code = ctx.portals.exportBlueprintCode();
      if (!code) return { ok: false, error: 'No blueprint code available' };
      return { ok: true, code };
    },
  },
  {
    name: 'portals.importBlueprint',
    category: 'portals',
    description: 'Import a voxel blueprint code into the active AI Portal.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string' } },
      required: ['code'],
    },
    handler(ctx, args) {
      if (!ctx.portals || typeof ctx.portals.importBlueprintCode !== 'function') {
        return { ok: false, error: 'AI Portals blueprint import unavailable' };
      }
      const res = ctx.portals.importBlueprintCode(String(args.code || ''));
      if (!res || res.ok === false) {
        return { ok: false, error: res?.error ?? 'Blueprint import failed', result: res ?? null };
      }
      return { ok: true, result: res };
    },
  },
  {
    name: 'portals.triggerSpell',
    category: 'portals',
    description: 'Trigger a hand-gesture spell inside the active AI Portal (open_palm, pinch, fist, point, victory).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', enum: ['open_palm', 'pinch', 'fist', 'point', 'victory'] },
        opts: { type: 'object' },
      },
      required: ['name'],
    },
    handler(ctx, args) {
      if (!ctx.portals || typeof ctx.portals.triggerSpellGesture !== 'function') {
        return { ok: false, error: 'AI Portals spell bridge unavailable' };
      }
      const res = ctx.portals.triggerSpellGesture(String(args.name), args?.opts);
      return { ok: true, name: String(args.name), result: res };
    },
  },

  // ── 8. Exponential Evolution & DNA (6) ─────────────────────────────
  {
    name: 'evo.getState',
    category: 'evo',
    description: 'Return current evolution era, Kardashev rating, population, energy, selected species, and synth telemetry.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      const evo = ctx.evolution;
      if (!evo) return { ok: false, error: 'ExponentialEvolutionEngine unavailable' };
      const state = typeof evo.getState === 'function' ? evo.getState() : null;
      const activeEra = typeof evo.getActiveEra === 'function' ? evo.getActiveEra() : null;
      const selectedSpecies = typeof evo.getSelectedSpecies === 'function'
        ? evo.getSelectedSpecies()
        : (state?.selectedSpecies ?? null);
      const synthTelemetry = typeof evo.getSynthTelemetry === 'function' ? evo.getSynthTelemetry() : null;
      return {
        ok: true,
        era: state?.era ?? state?.activeEra ?? activeEra ?? null,
        eraIndex: state?.eraIndex ?? activeEra?.index ?? null,
        kardashev: state?.kardashev ?? null,
        population: state?.population ?? null,
        energy: state?.energy ?? state?.energyWatts ?? null,
        energyWatts: state?.energyWatts ?? state?.energy ?? null,
        timeScale: state?.timeScale ?? (typeof evo.getTimeScale === 'function' ? evo.getTimeScale() : null),
        selectedSpecies,
        synthTelemetry,
        state,
      };
    },
  },
  {
    name: 'evo.startPreset',
    category: 'evo',
    description: 'Reset exponential evolution to a starting preset (oersoep, stam, or kardashev1).',
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: EVO_PRESETS },
      },
      required: ['preset'],
    },
    handler(ctx, args) {
      const evo = ctx.evolution;
      if (!evo || typeof evo.startPreset !== 'function') {
        return { ok: false, error: 'ExponentialEvolutionEngine unavailable' };
      }
      const preset = String(args?.preset ?? '');
      if (!EVO_PRESETS.includes(preset)) {
        return { ok: false, error: `Invalid evolution preset: ${preset}` };
      }
      const result = evo.startPreset(preset);
      return {
        ok: true,
        preset,
        state: typeof evo.getState === 'function' ? evo.getState() : null,
        result,
      };
    },
  },
  {
    name: 'evo.advanceEra',
    category: 'evo',
    description: 'Advance exponential evolution forward by one or more eras (clamped 1..9).',
    inputSchema: {
      type: 'object',
      properties: {
        count: { type: 'number', minimum: 1, maximum: 9 },
      },
      required: [],
    },
    handler(ctx, args) {
      const evo = ctx.evolution;
      if (!evo || typeof evo.advanceEra !== 'function') {
        return { ok: false, error: 'ExponentialEvolutionEngine unavailable' };
      }
      const rawCount = args?.count === undefined || args?.count === null ? 1 : Number(args.count);
      const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(9, Math.floor(rawCount))) : 1;
      const results = [];
      for (let i = 0; i < count; i++) {
        results.push(evo.advanceEra());
      }
      return {
        ok: true,
        count,
        steps: results.length,
        result: results[results.length - 1] ?? null,
        state: typeof evo.getState === 'function' ? evo.getState() : null,
      };
    },
  },
  {
    name: 'evo.setTimeScale',
    category: 'evo',
    description: 'Set exponential evolution simulation timescale multiplier (clamped 1..1000).',
    inputSchema: {
      type: 'object',
      properties: {
        scale: { type: 'number', minimum: 1, maximum: 1000 },
      },
      required: ['scale'],
    },
    handler(ctx, args) {
      const evo = ctx.evolution;
      if (!evo || typeof evo.setTimeScale !== 'function') {
        return { ok: false, error: 'ExponentialEvolutionEngine unavailable' };
      }
      const rawScale = Number(args?.scale);
      if (!Number.isFinite(rawScale)) {
        return { ok: false, error: 'Invalid time scale: expected a finite number' };
      }
      const scale = Math.max(1, Math.min(1000, rawScale));
      const result = evo.setTimeScale(scale);
      return { ok: true, scale, result };
    },
  },
  {
    name: 'evo.mutateSpecies',
    category: 'evo',
    description: 'Mutate a species branch in the phylogenetic tree with optional 6-gene DNA overrides.',
    inputSchema: {
      type: 'object',
      properties: {
        speciesId: { type: 'string' },
        genes: { type: 'object' },
      },
      required: [],
    },
    handler(ctx, args) {
      const evo = ctx.evolution;
      if (!evo || typeof evo.mutateSpecies !== 'function') {
        return { ok: false, error: 'ExponentialEvolutionEngine unavailable' };
      }
      const selected = typeof evo.getSelectedSpecies === 'function' ? evo.getSelectedSpecies() : null;
      const speciesId = args?.speciesId ?? selected?.id ?? null;
      const genes = args?.genes && typeof args.genes === 'object' ? args.genes : {};
      const result = evo.mutateSpecies(speciesId, genes);
      return { ok: true, speciesId, genes, result };
    },
  },
  {
    name: 'evo.getPhylogeneticTree',
    category: 'evo',
    description: 'Retrieve the full phylogenetic lineage tree of evolved species.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      const evo = ctx.evolution;
      if (!evo || typeof evo.getPhylogeneticTree !== 'function') {
        return { ok: false, error: 'ExponentialEvolutionEngine unavailable' };
      }
      const tree = evo.getPhylogeneticTree();
      const count = Array.isArray(tree)
        ? tree.length
        : (Number.isFinite(Number(tree?.totalSpecies))
          ? Number(tree.totalSpecies)
          : (Array.isArray(tree?.nodes) ? tree.nodes.length : (Array.isArray(tree?.roots) ? tree.roots.length : 0)));
      return { ok: true, count, tree };
    },
  },

  // ── 9. Cosmos, Megastructures & Great Filters (6) ──────────────────
  {
    name: 'cosmos.getState',
    category: 'cosmos',
    description: 'Return active celestial body, gravity, megastructure integrity counts, totalBlocksCarved, and kardashevPenalty.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      const cosmos = ctx.cosmos;
      if (!cosmos || typeof cosmos.getState !== 'function') {
        return { ok: false, error: 'CosmosSolarSystemManager unavailable' };
      }
      const state = cosmos.getState();
      const activeBody = typeof cosmos.getActiveBody === 'function' ? cosmos.getActiveBody() : null;
      return {
        ok: true,
        activeBody: activeBody ?? state?.activeBody ?? state?.activeBodyId ?? null,
        activeBodyId: state?.activeBodyId ?? activeBody?.id ?? null,
        gravity: state?.activeGravity ?? activeBody?.gravity ?? null,
        integrity: {
          overallIntegrity: state?.overallIntegrity ?? null,
          megacitiesIntact: state?.megacitiesIntact ?? null,
          megacitiesTotal: state?.megacitiesTotal ?? null,
          ringIntact: state?.ringIntact ?? null,
          ringTotal: state?.ringTotal ?? null,
          dysonIntact: state?.dysonIntact ?? null,
          dysonTotal: state?.dysonTotal ?? null,
          coloniesIntact: state?.coloniesIntact ?? null,
          coloniesTotal: state?.coloniesTotal ?? null,
          asteroidsIntact: state?.asteroidsIntact ?? null,
          asteroidsTotal: state?.asteroidsTotal ?? null,
          fleetsActive: state?.fleetsActive ?? null,
          destroyedStructures: state?.destroyedStructures ?? null,
        },
        totalBlocksCarved: state?.totalBlocksCarved ?? 0,
        kardashevPenalty: state?.kardashevPenalty ?? 0,
        state,
      };
    },
  },
  {
    name: 'cosmos.focusBody',
    category: 'cosmos',
    description: 'Smoothly focus the camera on one of the 6 solar system bodies or megastructures.',
    inputSchema: {
      type: 'object',
      properties: {
        bodyId: { type: 'string', enum: COSMOS_BODY_IDS },
      },
      required: ['bodyId'],
    },
    handler(ctx, args) {
      const cosmos = ctx.cosmos;
      if (!cosmos || typeof cosmos.focusBody !== 'function') {
        return { ok: false, error: 'CosmosSolarSystemManager unavailable' };
      }
      const bodyId = String(args?.bodyId ?? '');
      if (!COSMOS_BODY_IDS.includes(bodyId)) {
        return { ok: false, error: `Invalid bodyId: ${bodyId}` };
      }
      const ev = ctx.pipeline?.evaluator;
      if (ev && typeof ev.clearBinding === 'function') {
        ev.clearBinding('zoom');
        ev.clearBinding('orbit');
        ev.clearBinding('focus');
      }
      const result = cosmos.focusBody(bodyId, ctx.planet ?? ctx.renderer ?? null, ctx.renderer ?? null);
      if (result && typeof result === 'object' && result.ok === false) {
        return { ok: false, bodyId, error: result.error ?? 'Failed to focus body', result };
      }
      return { ok: true, bodyId, result };
    },
  },
  {
    name: 'cosmos.diveToBody',
    category: 'cosmos',
    description: 'Dive in FPS mode onto a celestial body or orbital megastructure deck with local gravity.',
    inputSchema: {
      type: 'object',
      properties: {
        bodyId: { type: 'string', enum: COSMOS_BODY_IDS },
      },
      required: ['bodyId'],
    },
    handler(ctx, args) {
      const cosmos = ctx.cosmos;
      if (!cosmos || typeof cosmos.diveToBody !== 'function') {
        return { ok: false, error: 'CosmosSolarSystemManager unavailable' };
      }
      const bodyId = String(args?.bodyId ?? '');
      if (!COSMOS_BODY_IDS.includes(bodyId)) {
        return { ok: false, error: `Invalid bodyId: ${bodyId}` };
      }
      const ev = ctx.pipeline?.evaluator;
      if (ev && typeof ev.clearBinding === 'function') {
        ev.clearBinding('zoom');
        ev.clearBinding('orbit');
        ev.clearBinding('focus');
      }
      const result = cosmos.diveToBody(bodyId, ctx.planet ?? ctx.renderer ?? null, ctx.renderer ?? null);
      if (result && typeof result === 'object' && result.ok === false) {
        return { ok: false, bodyId, error: result.error ?? 'Failed to dive to body', result };
      }
      return { ok: true, bodyId, gravity: result?.gravity ?? null, result };
    },
  },
  {
    name: 'cosmos.voxelBlast',
    category: 'cosmos',
    description: 'Apply a pure full-voxel blast carving blocks out of deployed megastructures, colonies, fleets, or asteroids.',
    inputSchema: {
      type: 'object',
      properties: {
        targetId: { type: 'string' },
        position: {
          type: 'array',
          items: { type: 'number' },
          minItems: 3,
          maxItems: 3,
        },
        radius: { type: 'number', minimum: 0.5 },
        damage: { type: 'number', minimum: 1 },
      },
      required: [],
    },
    handler(ctx, args) {
      const cosmos = ctx.cosmos;
      if (!cosmos || typeof cosmos.applyVoxelBlast !== 'function') {
        return { ok: false, error: 'CosmosSolarSystemManager unavailable' };
      }
      const posArg = args?.position;
      let worldPos;
      if (Array.isArray(posArg) && posArg.length >= 3) {
        worldPos = {
          x: Number(posArg[0]) || 0,
          y: Number(posArg[1]) || 0,
          z: Number(posArg[2]) || 0,
        };
      } else if (posArg && typeof posArg === 'object') {
        worldPos = {
          x: Number(posArg.x) || 0,
          y: Number(posArg.y) || 0,
          z: Number(posArg.z) || 0,
        };
      } else {
        worldPos = args?.targetId ? null : { x: 0, y: 66, z: 0 };
      }
      const radius = Number.isFinite(args?.radius) ? Math.max(0.5, Number(args.radius)) : 6;
      const damage = Number.isFinite(args?.damage) ? Math.max(1, Number(args.damage)) : 80;
      const opts = args?.targetId ? { targetId: String(args.targetId) } : {};
      const result = cosmos.applyVoxelBlast(worldPos, radius, damage, opts);
      return {
        ok: true,
        targetId: opts.targetId ?? null,
        position: worldPos ? [worldPos.x, worldPos.y, worldPos.z] : (result?.point ? [result.point.x, result.point.y, result.point.z] : null),
        radius,
        damage,
        result,
      };
    },
  },
  {
    name: 'cosmos.setGreatFilters',
    category: 'cosmos',
    description: 'Toggle Great Filters on/off, trigger a specific crisis filter, or activate Planetary Defense.',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
        trigger: { type: 'string' },
        defense: { type: 'boolean' },
      },
      required: [],
    },
    handler(ctx, args) {
      const geo = ctx.geopolitics;
      if (!geo) return { ok: false, error: 'GeopoliticsFiltersEngine unavailable' };
      let filtersEnabled = typeof geo.areFiltersEnabled === 'function' ? geo.areFiltersEnabled() : null;
      let triggered = null;
      let defense = null;
      let didSomething = false;

      if (typeof args?.enabled === 'boolean' && typeof geo.setFiltersEnabled === 'function') {
        filtersEnabled = geo.setFiltersEnabled(args.enabled);
        didSomething = true;
      }
      if (typeof args?.trigger === 'string' && args.trigger.length > 0 && typeof geo.triggerFilter === 'function') {
        triggered = geo.triggerFilter(args.trigger);
        didSomething = true;
      }
      if (args?.defense === true && typeof geo.activatePlanetaryDefense === 'function') {
        defense = geo.activatePlanetaryDefense();
        didSomething = true;
      }

      if (!didSomething) {
        return { ok: false, error: 'No valid Great Filters action requested or handler unavailable' };
      }
      if (typeof args?.trigger === 'string' && args.trigger.length > 0 && !triggered && typeof args?.enabled !== 'boolean' && args?.defense !== true) {
        return { ok: false, error: `Unknown Great Filter: ${args.trigger}` };
      }
      return {
        ok: true,
        filtersEnabled,
        triggered,
        defense,
        state: typeof geo.getState === 'function' ? geo.getState() : null,
      };
    },
  },
  {
    name: 'cosmos.restoreCosmos',
    category: 'cosmos',
    description: 'Losslessly restore all destructible voxel megastructures, colonies, asteroids, and fleets across the solar system.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler(ctx) {
      const cosmos = ctx.cosmos;
      if (!cosmos) return { ok: false, error: 'CosmosSolarSystemManager unavailable' };
      const fn = typeof cosmos.restoreAll === 'function'
        ? cosmos.restoreAll
        : (typeof cosmos.restoreCosmos === 'function' ? cosmos.restoreCosmos : null);
      if (!fn) return { ok: false, error: 'Cosmos restore method unavailable' };
      const result = fn.call(cosmos);
      return {
        ok: true,
        result,
        state: typeof cosmos.getState === 'function' ? cosmos.getState() : null,
      };
    },
  },
];

const TOOL_MAP = new Map(TOOL_DEFS.map((t) => [t.name, t]));

export class EdenSandboxApi {
  /**
   * @param {object} [deps]
   */
  constructor(deps = {}) {
    this._deps = { ...deps };
    this._historyLimit = Math.max(8, Math.min(512, Math.floor(Number(deps.historyLimit) || 128)));
    this._history = [];
    this._seq = 1;
  }

  attachDeps(deps = {}) {
    Object.assign(this._deps, deps);
    return this;
  }

  _resolveContext() {
    const win = getSafeWindow(this._deps);
    const phase3 = win?.__edenPhase3 ?? null;
    const phase2 = win?.__edenPhase2 ?? null;
    const settingsRt = win?.__edenSettings?.runtime ?? null;
    const destroyWin = win?.__edenDestroy ?? null;
    const expWin = win?.__edenGenesisExp ?? null;
    const genesis = this._deps.genesis ?? win?.__edenGenesis ?? settingsRt?.genesis ?? null;
    const pipeline = this._deps.pipeline ?? settingsRt?.pipeline ?? null;

    const evolution = this._deps.evolution
      ?? expWin?.evolution
      ?? genesis?.getEvolution?.()
      ?? win?.__edenGenesis?.getEvolution?.()
      ?? null;
    const cosmos = this._deps.cosmos
      ?? expWin?.cosmos
      ?? genesis?.getCosmos?.()
      ?? win?.__edenGenesis?.getCosmos?.()
      ?? null;
    const geopolitics = this._deps.geopolitics
      ?? expWin?.geopolitics
      ?? genesis?.getGeopolitics?.()
      ?? win?.__edenGenesis?.getGeopolitics?.()
      ?? null;

    const setVoxelStrength = this._deps.setVoxelStrength
      ?? (this._deps.setVoxelMode && this._deps.setVoxelMode !== phase3?.setVoxelMode ? null : phase3?.setVoxelStrength)
      ?? pipeline?.planet?.renderer?.setVoxelStrength
      ?? pipeline?.planet?.setVoxelStrength
      ?? null;
    const getVoxelStrength = this._deps.getVoxelStrength
      ?? (this._deps.getVoxelMode && this._deps.getVoxelMode !== phase3?.getVoxelMode ? null : phase3?.getVoxelStrength)
      ?? pipeline?.planet?.renderer?.getVoxelStrength
      ?? pipeline?.planet?.getVoxelStrength
      ?? null;

    return {
      pipeline,
      voxelCore: this._deps.voxelCore ?? phase3?.voxelCore ?? null,
      rigManager: this._deps.rigManager ?? phase3?.rigManager ?? null,
      civEngine: this._deps.civEngine ?? phase3?.civEngine ?? genesis?.getEmergentCiv?.() ?? null,
      genesis,
      evolution,
      cosmos,
      geopolitics,
      renderer: this._deps.renderer ?? pipeline?.planet?.renderer ?? pipeline?.renderer ?? null,
      planet: this._deps.planet ?? pipeline?.planet ?? null,
      planetDestruction: this._deps.planetDestruction ?? destroyWin?.planetDestruction ?? pipeline?.planetDestruction ?? null,
      arsenal: this._deps.arsenal ?? destroyWin?.arsenal ?? null,
      visualEffects: this._deps.visualEffects ?? pipeline?.planet?.renderer?.visualEffects ?? pipeline?.planet?.renderer?.vfx ?? pipeline ?? null,
      observerCamera: this._deps.observerCamera ?? phase3?.observerCamera ?? genesis?.getObserverCamera?.() ?? null,
      logicBay: this._deps.logicBay ?? phase2?.logicBay ?? null,
      portals: this._deps.portals ?? win?.__edenPortals ?? null,
      camera: this._deps.camera ?? pipeline?.camera ?? null,
      getTelemetry: this._deps.getTelemetry ?? null,
      setTimeFrozen: this._deps.setTimeFrozen ?? phase2?.setTimeFrozen ?? null,
      setVoxelStrength,
      getVoxelStrength,
      setVoxelMode: this._deps.setVoxelMode ?? null,
      getVoxelMode: this._deps.getVoxelMode ?? null,
    };
  }

  listTools() {
    return TOOL_DEFS.map((t) => ({
      name: t.name,
      category: t.category,
      description: t.description,
      inputSchema: t.inputSchema,
    }));
  }

  getToolSchema(name) {
    if (name !== undefined && name !== null && name !== '') {
      const def = TOOL_MAP.get(name);
      if (!def) return null;
      return {
        name: def.name,
        category: def.category,
        description: def.description,
        inputSchema: def.inputSchema,
      };
    }
    const all = {};
    for (const def of TOOL_DEFS) {
      all[def.name] = {
        name: def.name,
        category: def.category,
        description: def.description,
        inputSchema: def.inputSchema,
      };
    }
    return all;
  }

  invoke(name, args = {}) {
    const def = TOOL_MAP.get(name);
    let response;

    if (!def) {
      response = { ok: false, tool: name, error: `Unknown tool: ${name}` };
    } else {
      try {
        const ctx = this._resolveContext();
        const raw = def.handler(ctx, args ?? {});
        if (raw && typeof raw === 'object') {
          response = { ok: raw.ok !== false, tool: name, ...raw };
        } else {
          response = { ok: true, tool: name, result: raw };
        }
      } catch (err) {
        response = { ok: false, tool: name, error: err?.message || String(err) };
      }
    }

    this._history.push({
      seq: this._seq++,
      tool: name,
      ok: Boolean(response.ok),
      timestamp: Date.now(),
      args: args && typeof args === 'object' ? { ...args } : {},
      summary: response.ok ? safeCloneSummary(response.result ?? response.error ?? 'ok') : (response.error || 'error'),
    });
    if (this._history.length > this._historyLimit) {
      this._history.splice(0, this._history.length - this._historyLimit);
    }

    return response;
  }

  getHistory() {
    return this._history.slice();
  }

  clearHistory() {
    this._history.length = 0;
  }
}

const RIVAL_RIG_KINDS = ['voxel-rover', 'voxel-skiff', 'voxel-turret'];
const RIVAL_WEATHERS = ['clear', 'cloudy', 'rain', 'storm'];
const RIVAL_DNA_GENES = ['size', 'speed', 'armor', 'biolum', 'intelligence', 'metabolism'];
const RIVAL_WHISPERS = [
  'The Rival Architect claims the high plateau!',
  'Build faster, mortals — the iron sky is watching.',
  'A new storm rises beyond the voxel horizon.',
  'May your stone towers withstand the coming gale.',
  'Look upward: another hand reshapes Eden.',
];

export class RivalGodAgent {
  /**
   * @param {object} options
   * @param {EdenSandboxApi} options.api
   * @param {number} [options.intervalSec=6]
   * @param {number} [options.seed=9001]
   * @param {object|null} [options.genesis]
   * @param {number} [options.maxLog=64]
   * @param {boolean} [options.enabled=false]
   */
  constructor(options = {}) {
    this._api = options.api ?? null;
    this._intervalSec = Math.max(1, Number(options.intervalSec) || 6);
    this._seed = (Number(options.seed) || 9001) >>> 0;
    this._rand = createMulberry32(this._seed);
    this._genesis = options.genesis ?? null;
    this._maxLog = Math.max(8, Math.min(256, Math.floor(Number(options.maxLog) || 64)));
    this._enabled = Boolean(options.enabled);
    this._timer = 0;
    this._elapsed = 0;
    this._actionSeq = 1;
    this._actionLog = [];
  }

  setEnabled(on) {
    this._enabled = Boolean(on);
    if (this._enabled) this._timer = 0;
    return this._enabled;
  }

  isEnabled() {
    return this._enabled;
  }

  toggle() {
    return this.setEnabled(!this._enabled);
  }

  resetTimer() {
    this._timer = 0;
  }

  _pickAction() {
    const ctx = typeof this._api?._resolveContext === 'function' ? this._api._resolveContext() : null;
    const hasEvo = Boolean(ctx?.evolution && typeof ctx.evolution.mutateSpecies === 'function');
    const hasCosmos = Boolean(ctx?.cosmos && typeof ctx.cosmos.applyVoxelBlast === 'function');
    const roll = this._rand();

    let tRig = 0.28;
    let tWhisper = 0.50;
    let tWeather = 0.68;
    let tMeteor = 0.84;
    let tHeal = 1.0;
    let tMutate = 1.0;

    if (hasEvo && hasCosmos) {
      tRig = 0.20;
      tWhisper = 0.35;
      tWeather = 0.48;
      tMeteor = 0.60;
      tHeal = 0.70;
      tMutate = 0.85;
    } else if (hasEvo) {
      tRig = 0.24;
      tWhisper = 0.41;
      tWeather = 0.55;
      tMeteor = 0.69;
      tHeal = 0.82;
      tMutate = 1.0;
    } else if (hasCosmos) {
      tRig = 0.24;
      tWhisper = 0.41;
      tWeather = 0.55;
      tMeteor = 0.69;
      tHeal = 0.82;
      tMutate = 0.82;
    }

    if (roll < tRig) {
      const kind = RIVAL_RIG_KINDS[Math.floor(this._rand() * RIVAL_RIG_KINDS.length)];
      return {
        action: 'spawn_rig',
        icon: '🤖',
        label: `Rival God deployed a ${kind}`,
        tool: 'rig.spawn',
        args: { kind },
      };
    }
    if (roll < tWhisper) {
      const text = RIVAL_WHISPERS[Math.floor(this._rand() * RIVAL_WHISPERS.length)];
      return {
        action: 'whisper',
        icon: '👁️',
        label: `Rival God whispered: "${text}"`,
        tool: 'civ.whisper',
        args: { text, kind: 'rival' },
      };
    }
    if (roll < tWeather) {
      const weather = RIVAL_WEATHERS[Math.floor(this._rand() * RIVAL_WEATHERS.length)];
      return {
        action: 'shift_weather',
        icon: '⛈️',
        label: `Rival God shifted weather to ${weather}`,
        tool: 'world.setWeather',
        args: { weather },
      };
    }
    if (roll < tMeteor) {
      const count = 2 + Math.floor(this._rand() * 3);
      return {
        action: 'meteor_pulse',
        icon: '☄️',
        label: `Rival God summoned ${count} meteors`,
        tool: 'arsenal.meteorSwarm',
        args: { count },
      };
    }
    if (roll < tHeal) {
      const amount = 0.35 + Math.round(this._rand() * 30) / 100;
      return {
        action: 'heal_craters',
        icon: '💧',
        label: `Rival God mended craters (+${Math.round(amount * 100)}%)`,
        tool: 'world.healCraters',
        args: { amount },
      };
    }
    if (hasEvo && roll < tMutate) {
      const gene = RIVAL_DNA_GENES[Math.floor(this._rand() * RIVAL_DNA_GENES.length)];
      const value = Math.round((0.25 + this._rand() * 0.7) * 100) / 100;
      return {
        action: 'mutate_species',
        icon: '🧬',
        label: `Rival God mutated species DNA (${gene}→${Math.round(value * 100)}%)`,
        tool: 'evo.mutateSpecies',
        args: { genes: { [gene]: value } },
      };
    }
    const targetRing = this._rand() < 0.5;
    const angle = this._rand() * Math.PI * 2;
    const orbitR = targetRing ? 66 : 240;
    const px = Math.round(Math.cos(angle) * orbitR * 100) / 100;
    const py = Math.round((this._rand() - 0.5) * 6 * 100) / 100;
    const pz = Math.round(Math.sin(angle) * orbitR * 100) / 100;
    const radius = 5;
    const damage = 35;
    const targetLabel = targetRing ? 'orbital ring' : 'asteroid belt';
    return {
      action: 'cosmos_skirmish',
      icon: '💥',
      label: `Rival God struck the ${targetLabel} (r=${radius})`,
      tool: 'cosmos.voxelBlast',
      args: { position: [px, py, pz], radius, damage },
    };
  }

  _executeNextAction() {
    const plan = this._pickAction();
    const res = this._api && typeof this._api.invoke === 'function'
      ? this._api.invoke(plan.tool, plan.args)
      : { ok: false, error: 'EdenSandboxApi unavailable' };

    const entry = {
      seq: this._actionSeq++,
      timestamp: Date.now(),
      elapsed: this._elapsed,
      action: plan.action,
      tool: plan.tool,
      args: plan.args,
      ok: Boolean(res?.ok),
      label: plan.label,
      error: res?.ok ? null : (res?.error ?? 'failed'),
    };

    this._actionLog.push(entry);
    if (this._actionLog.length > this._maxLog) {
      this._actionLog.splice(0, this._actionLog.length - this._maxLog);
    }

    const genesis = this._genesis
      ?? (typeof this._api?._resolveContext === 'function' ? this._api._resolveContext().genesis : null);
    if (genesis && typeof genesis.logChronicle === 'function') {
      try {
        genesis.logChronicle(plan.icon, plan.label, res?.ok ? 'power' : 'info');
      } catch {
        // Non-fatal chronicle hook guard.
      }
    }

    return entry;
  }

  triggerNow() {
    return this._executeNextAction();
  }

  update(dt = 0.016) {
    if (!this._enabled) return null;
    const step = Math.max(0, Number(dt) || 0);
    if (step <= 0) return null;
    this._elapsed += step;
    this._timer += step;
    if (this._timer < this._intervalSec) return null;
    this._timer -= this._intervalSec;
    return this._executeNextAction();
  }

  getActionLog() {
    return this._actionLog.slice();
  }

  clearActionLog() {
    this._actionLog.length = 0;
  }
}
