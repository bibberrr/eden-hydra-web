/**
 * Adaptive performance profile presets, hardware heuristic detector, and
 * live dynamic resolution governor for EDEN // HYDRA (WebGPU).
 */

import * as detectGpuMod from 'detect-gpu';

const _defaultGetGPUTier =
  typeof detectGpuMod.getGPUTier === 'function'
    ? detectGpuMod.getGPUTier
    : typeof detectGpuMod.default?.getGPUTier === 'function'
      ? detectGpuMod.default.getGPUTier
      : null;

const STORAGE_KEY = 'eden_perf_profile_v1';
const GPU_PROBE_TIMEOUT_MS = 1500;
const MIN_DYNAMIC_SCALE = 0.45;
const SCALE_STEP_DOWN = 0.1;
const SCALE_STEP_UP = 0.05;
const EMA_WINDOW_FRAMES = 30;
const EMA_ALPHA = 2 / (EMA_WINDOW_FRAMES + 1);
const OVER_BUDGET_FACTOR = 1.18;
const UNDER_BUDGET_FACTOR = 0.72;
const OVER_BUDGET_HOLD_MS = 2500;
const UNDER_BUDGET_HOLD_MS = 5000;
const COOLDOWN_MS = 2500;
const MAX_FRAME_SAMPLE_MS = 250;
const IGNORE_FRAME_OVER_MS = 250;
const DYNAMIC_SGSR_STRENGTH = 0.88;

function _syncDestroyPerfConfig(profileId) {
  if (typeof window !== 'undefined') {
    try {
      window.__edenDestroy?.vfx?.setPerfConfig?.(profileId);
    } catch {
      // Ignore transient teardown / non-browser errors.
    }
  }
}

export const PROFILE_ORDER = Object.freeze([
  'ultra-low',
  'low-spec',
  'balanced',
  'high',
  'ultra',
  'quest-3',
]);

const LAUNCHER_TIER_IDS = ['ultra-low', 'low-spec', 'balanced', 'high', 'ultra'];

export const PERF_PROFILES = Object.freeze({
  'ultra-low': Object.freeze({
    id: 'ultra-low',
    label: 'Ultra-Low / Mobile',
    shortLabel: 'Ultra-Low',
    detailLevel: 'low',
    fastPath: true,
    resolutionScale: 0.6,
    dprCap: 1.0,
    shadows: false,
    grassDensity: 0.35,
    godRays: 0,
    fogDensity: 0.7,
    sgsrEnabled: true,
    sgsrStrength: 0.9,
    performanceMode: 'smooth',
    portalsQuality: 'low',
    voxelDdaSteps: 36,
    wasmMaxOrganisms: 180,
    cloudLayers: 1,
    targetFps: 30,
    voxelStrength: 1.0,
    brickGi: false,
    lodRings: Object.freeze({ near: 18, mid: 38, far: 72 }),
  }),
  'low-spec': Object.freeze({
    id: 'low-spec',
    label: 'Low-Spec / Laptop',
    shortLabel: 'Low-Spec',
    detailLevel: 'low',
    fastPath: false,
    resolutionScale: 0.75,
    dprCap: 1.0,
    shadows: false,
    grassDensity: 0.6,
    godRays: 0.25,
    fogDensity: 0.85,
    sgsrEnabled: true,
    sgsrStrength: 0.85,
    performanceMode: 'smooth',
    portalsQuality: 'low',
    voxelDdaSteps: 48,
    wasmMaxOrganisms: 260,
    cloudLayers: 1,
    targetFps: 35,
    voxelStrength: 1.0,
    brickGi: false,
    lodRings: Object.freeze({ near: 26, mid: 56, far: 105 }),
  }),
  balanced: Object.freeze({
    id: 'balanced',
    label: 'Balanced',
    shortLabel: 'Balanced',
    detailLevel: 'med',
    fastPath: false,
    resolutionScale: 0.85,
    dprCap: 1.25,
    shadows: true,
    grassDensity: 1.0,
    godRays: 0.6,
    fogDensity: 1.0,
    sgsrEnabled: false,
    sgsrStrength: 0.8,
    performanceMode: 'quality',
    portalsQuality: 'medium',
    voxelDdaSteps: 72,
    wasmMaxOrganisms: 400,
    cloudLayers: 2,
    targetFps: 50,
    voxelStrength: 1.0,
    brickGi: true,
    lodRings: Object.freeze({ near: 38, mid: 82, far: 150 }),
  }),
  high: Object.freeze({
    id: 'high',
    label: 'High',
    shortLabel: 'High',
    detailLevel: 'high',
    fastPath: false,
    resolutionScale: 1.0,
    dprCap: 1.5,
    shadows: true,
    grassDensity: 1.25,
    godRays: 0.85,
    fogDensity: 1.0,
    sgsrEnabled: false,
    sgsrStrength: 0.75,
    performanceMode: 'quality',
    portalsQuality: 'high',
    voxelDdaSteps: 96,
    wasmMaxOrganisms: 500,
    cloudLayers: 2,
    targetFps: 55,
    voxelStrength: 1.0,
    brickGi: true,
    lodRings: Object.freeze({ near: 52, mid: 112, far: 210 }),
  }),
  ultra: Object.freeze({
    id: 'ultra',
    label: 'Ultra',
    shortLabel: 'Ultra',
    detailLevel: 'ultra',
    fastPath: false,
    resolutionScale: 1.0,
    dprCap: 2.0,
    shadows: true,
    grassDensity: 1.6,
    godRays: 1.2,
    fogDensity: 1.0,
    sgsrEnabled: false,
    sgsrStrength: 0.65,
    performanceMode: 'quality',
    portalsQuality: 'ultra',
    voxelDdaSteps: 112,
    wasmMaxOrganisms: 500,
    cloudLayers: 2,
    targetFps: 55,
    voxelStrength: 1.0,
    brickGi: true,
    lodRings: Object.freeze({ near: 68, mid: 148, far: 280 }),
  }),
  'quest-3': Object.freeze({
    id: 'quest-3',
    label: 'Meta Quest 3 VR',
    shortLabel: 'Quest 3',
    detailLevel: 'med',
    fastPath: false,
    resolutionScale: 0.85,
    dprCap: 1.15,
    shadows: false,
    grassDensity: 0.75,
    godRays: 0.35,
    fogDensity: 0.9,
    sgsrEnabled: true,
    sgsrStrength: 0.92,
    performanceMode: 'smooth',
    portalsQuality: 'high',
    voxelDdaSteps: 48,
    wasmMaxOrganisms: 300,
    cloudLayers: 1,
    targetFps: 72,
    voxelStrength: 1.0,
    brickGi: false,
    lodRings: Object.freeze({ near: 28, mid: 60, far: 118 }),
  }),
});

let _cachedGpuRenderer = undefined;
const _barCleanups = new WeakMap();

function _roundScale(value) {
  return Math.round(value * 100) / 100;
}

function _isValidProfileId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PERF_PROFILES, id);
}

function _getDefaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Probe the WebGL renderer string once and immediately lose the temporary
 * context so no GPU context slot is leaked.
 */
function _probeGpuRenderer() {
  if (_cachedGpuRenderer !== undefined) return _cachedGpuRenderer;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    _cachedGpuRenderer = '';
    return _cachedGpuRenderer;
  }

  let gl = null;
  let rendererStr = '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const attrs = {
      antialias: false,
      depth: false,
      stencil: false,
      alpha: false,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: false,
    };
    gl = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg && typeof dbg.UNMASKED_RENDERER_WEBGL === 'number') {
        rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
      if (!rendererStr) {
        rendererStr = String(gl.getParameter(gl.RENDERER) || '');
      }
    }
  } catch {
    rendererStr = '';
  } finally {
    if (gl) {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // Ignore cleanup failures in restricted WebGL implementations.
      }
    }
  }

  _cachedGpuRenderer = rendererStr;
  return _cachedGpuRenderer;
}

const LOW_END_GPU_RE =
  /swiftshader|llvmpipe|software rasterizer|mesa offscreen|microsoft basic render|intel(?:\(r\))?\s+(?:hd|uhd)(?:\s+graphics)?|mali-[4t]|adreno\s*[1-5]\d\d/i;
const QUEST_UA_RE = /OculusBrowser|Quest/i;
const PHONE_UA_RE = /iPhone|iPod|Android.*Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i;
const TABLET_UA_RE = /iPad|Tablet|PlayBook|Silk/i;

function _getDeviceFlags() {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const win = typeof window !== 'undefined' ? window : null;

  const ua = String(nav?.userAgent || '');
  const isQuest = QUEST_UA_RE.test(ua);
  const isPhoneUa = PHONE_UA_RE.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isTabletUa = TABLET_UA_RE.test(ua) || (isAndroid && !/Mobile/i.test(ua));
  const isCoarsePointer = Boolean(win?.matchMedia?.('(pointer: coarse)')?.matches);
  const isMobileLike = isPhoneUa || isTabletUa || isCoarsePointer;

  const innerW = Number(win?.innerWidth) || 0;
  const innerH = Number(win?.innerHeight) || 0;
  const hasViewport = innerW > 0 && innerH > 0;
  const minDim = hasViewport ? Math.min(innerW, innerH) : 0;
  const maxDim = hasViewport ? Math.max(innerW, innerH) : 0;
  const isSmallViewport = hasViewport && (innerW <= 900 || minDim <= 640);

  const rawMemory = Number(nav?.deviceMemory);
  const hasMemory = Number.isFinite(rawMemory) && rawMemory > 0;
  const deviceMemory = hasMemory ? rawMemory : 0;

  const rawCores = Number(nav?.hardwareConcurrency);
  const hasCores = Number.isFinite(rawCores) && rawCores > 0;
  const hardwareConcurrency = hasCores ? rawCores : 0;

  const isLowMemoryMobile =
    isMobileLike && (isPhoneUa || isSmallViewport || (hasMemory && deviceMemory <= 4));

  return {
    isQuest,
    isPhoneUa,
    isTabletUa,
    isCoarsePointer,
    isMobileLike,
    isLowMemoryMobile,
    maxDim,
    hasMemory,
    deviceMemory,
    hasCores,
    hardwareConcurrency,
  };
}

/**
 * Map a detect-gpu numeric tier (0–3) into a profile ID while respecting
 * Meta Quest 3 and mobile/tablet thermal caps.
 */
function _mapGpuTierToProfile(tier, flags = _getDeviceFlags()) {
  if (flags.isQuest) return 'quest-3';

  const t = Number(tier);
  if (!Number.isFinite(t)) return null;

  if (flags.isLowMemoryMobile) {
    if (t <= 1) return 'ultra-low';
    if (t === 2) return 'low-spec';
    return 'balanced';
  }

  if (flags.isTabletUa || flags.isMobileLike) {
    if (t <= 1) return 'low-spec';
    return 'balanced';
  }

  if (t <= 1) return 'low-spec';
  if (t === 2) return 'balanced';
  return 'high';
}

/**
 * Recommend an initial performance profile from user agent, viewport, memory,
 * CPU core count, and (cached) GPU renderer string.
 * @returns {'ultra-low'|'low-spec'|'balanced'|'high'|'ultra'|'quest-3'}
 */
export function detectRecommendedProfile() {
  const flags = _getDeviceFlags();
  if (flags.isQuest) {
    return 'quest-3';
  }

  if (flags.isLowMemoryMobile) {
    return 'ultra-low';
  }

  const gpuRenderer = _probeGpuRenderer();
  const isLowEndGpu = gpuRenderer ? LOW_END_GPU_RE.test(gpuRenderer) : false;

  if (!flags.isMobileLike) {
    if (
      (flags.hasMemory && flags.deviceMemory <= 4) ||
      (flags.hasCores && flags.hardwareConcurrency <= 4) ||
      isLowEndGpu
    ) {
      return 'low-spec';
    }
  }

  if (
    flags.isTabletUa ||
    (flags.isCoarsePointer && flags.maxDim >= 640) ||
    (flags.hasCores && flags.hardwareConcurrency <= 6) ||
    (flags.hasMemory && flags.deviceMemory <= 6) ||
    (!flags.hasCores && !flags.hasMemory && !gpuRenderer)
  ) {
    return 'balanced';
  }

  return 'high';
}

export class AdaptivePerfManager {
  /**
   * @param {{
   *   storage?: Storage | null,
   *   autoProbeGpu?: boolean,
   *   gpuProbeTimeoutMs?: number,
   *   gpuProbe?: (opts?: object) => Promise<object>,
   * }} [options]
   */
  constructor(options = {}) {
    this._storage = options.storage !== undefined ? options.storage : _getDefaultStorage();
    this._detectedProfileId = detectRecommendedProfile();
    this._mode = 'auto';
    this._autoDynamicRes = true;
    this._listeners = new Set();

    this._gpuProbeFn =
      typeof options.gpuProbe === 'function' ? options.gpuProbe : _defaultGetGPUTier;
    this._gpuProbeTimeoutMs =
      Number.isFinite(options.gpuProbeTimeoutMs) && options.gpuProbeTimeoutMs > 0
        ? Math.min(options.gpuProbeTimeoutMs, 5000)
        : GPU_PROBE_TIMEOUT_MS;
    this._gpuProbePromise = null;
    this._gpuProbeInfo = {
      status: 'idle',
      source: 'heuristic',
      tier: null,
      type: null,
      gpu: null,
      fps: null,
      isMobile: null,
      renderer: _probeGpuRenderer(),
      recommendedProfileId: this._detectedProfileId,
      applied: false,
    };

    // Dynamic resolution governor state.
    this._emaMs = null;
    this._sampleCount = 0;
    this._overBudgetMs = 0;
    this._underBudgetMs = 0;
    this._cooldownRemainingMs = 0;
    this._sgsrForcedByGovernor = false;

    this._loadState();
    this._currentScale = this.getActiveConfig().resolutionScale;

    const shouldAutoProbe =
      options.autoProbeGpu !== undefined
        ? Boolean(options.autoProbeGpu)
        : typeof window !== 'undefined' && typeof document !== 'undefined';
    if (shouldAutoProbe) {
      void this.probeGpuTier();
    }
  }

  _loadState() {
    if (!this._storage) return;
    try {
      const raw = this._storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.mode === 'auto' || _isValidProfileId(parsed.mode)) {
          this._mode = parsed.mode;
        }
        if (typeof parsed.autoDynamicRes === 'boolean') {
          this._autoDynamicRes = parsed.autoDynamicRes;
        }
      }
    } catch {
      // Ignore malformed storage entries.
    }
  }

  _saveState() {
    if (!this._storage) return;
    try {
      this._storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: this._mode,
          autoDynamicRes: this._autoDynamicRes,
        }),
      );
    } catch {
      // Ignore quota / private-mode storage errors.
    }
  }

  _resetGovernorTimers() {
    this._emaMs = null;
    this._sampleCount = 0;
    this._overBudgetMs = 0;
    this._underBudgetMs = 0;
    this._cooldownRemainingMs = 0;
    this._sgsrForcedByGovernor = false;
  }

  _buildSnapshot(reason = 'update') {
    const profileId = this.getActiveProfileId();
    return {
      reason,
      mode: this._mode,
      profileId,
      detectedProfileId: this._detectedProfileId,
      config: this.getActiveConfig(),
      autoDynamicRes: this._autoDynamicRes,
      currentScale: this._currentScale,
    };
  }

  _emit(reason) {
    if (this._listeners.size === 0) return;
    const snapshot = this._buildSnapshot(reason);
    for (const listener of this._listeners) {
      try {
        listener(snapshot);
      } catch {
        // Keep other listeners running if one throws.
      }
    }
  }

  getMode() {
    return this._mode;
  }

  setMode(mode) {
    const nextMode = mode === 'auto' || _isValidProfileId(mode) ? mode : 'auto';
    this._mode = nextMode;
    this._resetGovernorTimers();
    this._currentScale = this.getActiveConfig().resolutionScale;
    this._saveState();
    const activeId = this.getActiveProfileId();
    _syncDestroyPerfConfig(activeId);
    this._emit('mode');
    return activeId;
  }

  getActiveProfileId() {
    if (this._mode === 'auto') {
      return _isValidProfileId(this._detectedProfileId) ? this._detectedProfileId : 'balanced';
    }
    return _isValidProfileId(this._mode) ? this._mode : 'balanced';
  }

  getActiveConfig() {
    const id = this.getActiveProfileId();
    const base = PERF_PROFILES[id];
    return { ...base, lodRings: { ...base.lodRings } };
  }

  isAutoDynamicRes() {
    return this._autoDynamicRes;
  }

  setAutoDynamicRes(enabled) {
    const next = Boolean(enabled);
    if (this._autoDynamicRes === next) return next;
    this._autoDynamicRes = next;
    this._resetGovernorTimers();
    this._saveState();
    this._emit('autoDynamicRes');
    return this._autoDynamicRes;
  }

  getCurrentScale() {
    return this._currentScale;
  }

  /**
   * Return a copy of the latest GPU probe metadata (heuristic fallback or
   * asynchronous `detect-gpu` tier result).
   */
  getGpuProbeInfo() {
    return { ...this._gpuProbeInfo };
  }

  /**
   * Asynchronously probe the GPU tier via `detect-gpu` inside a strict 1.5s
   * race timeout and offline-safe try/catch. Never throws, never emits console
   * errors offline/headless, and never overrides an explicit manual profile.
   *
   * @param {{ timeoutMs?: number, benchmarksURL?: string, force?: boolean }} [options]
   * @returns {Promise<object>}
   */
  probeGpuTier(options = {}) {
    if (this._gpuProbePromise && !options.force) {
      return this._gpuProbePromise;
    }

    const renderer = _probeGpuRenderer();
    const timeoutMs =
      Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? Math.min(options.timeoutMs, 5000)
        : this._gpuProbeTimeoutMs;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    if (isOffline) {
      this._gpuProbeInfo = {
        status: 'offline',
        source: 'heuristic',
        tier: null,
        type: 'OFFLINE',
        gpu: null,
        fps: null,
        isMobile: null,
        renderer,
        recommendedProfileId: this._detectedProfileId,
        applied: false,
      };
      this._gpuProbePromise = Promise.resolve(this.getGpuProbeInfo());
      return this._gpuProbePromise;
    }

    if (typeof this._gpuProbeFn !== 'function') {
      this._gpuProbeInfo = {
        status: 'fallback',
        source: 'heuristic',
        tier: null,
        type: 'UNAVAILABLE',
        gpu: null,
        fps: null,
        isMobile: null,
        renderer,
        recommendedProfileId: this._detectedProfileId,
        applied: false,
      };
      this._gpuProbePromise = Promise.resolve(this.getGpuProbeInfo());
      return this._gpuProbePromise;
    }

    this._gpuProbeInfo = {
      ...this._gpuProbeInfo,
      status: 'probing',
      renderer,
    };

    const run = async () => {
      let timerId = null;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const benchmarksURL =
        typeof options.benchmarksURL === 'string' && options.benchmarksURL
          ? options.benchmarksURL
          : 'https://unpkg.com/detect-gpu@5.0.70/dist/benchmarks';

      const loadBenchmarks = async (file) => {
        if (typeof fetch !== 'function') {
          throw new Error('fetch unavailable');
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('offline');
        }
        const res = await fetch(`${benchmarksURL}/${file}`, {
          signal: controller ? controller.signal : undefined,
        });
        if (!res || !res.ok) {
          throw new Error('benchmark fetch failed');
        }
        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('empty benchmark data');
        }
        const ver = String(data.shift() ?? '');
        if (parseInt(ver.split('.')[0], 10) < 4) {
          throw new Error('unsupported benchmark version');
        }
        return data;
      };

      const override = { loadBenchmarks };
      if (renderer) {
        override.renderer = renderer;
      }

      const probeOpts = {
        failIfMajorPerformanceCaveat: false,
        benchmarksURL,
        override,
      };

      try {
        const timeoutPromise = new Promise((_, reject) => {
          timerId = setTimeout(() => {
            if (controller) {
              try {
                controller.abort();
              } catch {
                // Ignore abort errors.
              }
            }
            const err = new Error('gpu-probe-timeout');
            err.name = 'TimeoutError';
            reject(err);
          }, timeoutMs);
        });

        const probePromise = Promise.resolve().then(() => this._gpuProbeFn(probeOpts));
        // Prevent unhandled rejections if the probe finishes after timeout.
        probePromise.catch(() => {});

        const result = await Promise.race([probePromise, timeoutPromise]);
        const tier = Number.isFinite(Number(result?.tier)) ? Number(result.tier) : null;
        const type = typeof result?.type === 'string' ? result.type : null;
        const gpu = typeof result?.gpu === 'string' ? result.gpu : null;
        const fps = Number.isFinite(Number(result?.fps)) ? Number(result.fps) : null;
        const isMobile = typeof result?.isMobile === 'boolean' ? result.isMobile : null;

        const isAuthoritativeHit = type === 'BENCHMARK' || type === 'BLOCKLISTED';
        const mapped = isAuthoritativeHit && tier !== null ? _mapGpuTierToProfile(tier) : null;
        const shouldApply = Boolean(mapped && _isValidProfileId(mapped) && this._mode === 'auto');

        let applied = false;
        let profileChanged = false;
        if (shouldApply) {
          const prevId = this._detectedProfileId;
          this._detectedProfileId = mapped;
          applied = true;
          profileChanged = prevId !== mapped;
          if (profileChanged) {
            this._resetGovernorTimers();
            this._currentScale = this.getActiveConfig().resolutionScale;
            _syncDestroyPerfConfig(mapped);
          }
        }

        this._gpuProbeInfo = {
          status: isAuthoritativeHit ? 'done' : 'fallback',
          source: isAuthoritativeHit ? 'detect-gpu' : 'heuristic',
          tier,
          type,
          gpu,
          fps,
          isMobile,
          renderer,
          recommendedProfileId: mapped || this._detectedProfileId,
          applied,
        };

        if (profileChanged) {
          this._emit('gpu-probe');
        }
      } catch (err) {
        const isTimeout = err && err.name === 'TimeoutError';
        this._gpuProbeInfo = {
          status: isTimeout ? 'timeout' : 'fallback',
          source: 'heuristic',
          tier: null,
          type: isTimeout ? 'TIMEOUT' : 'ERROR',
          gpu: null,
          fps: null,
          isMobile: null,
          renderer,
          recommendedProfileId: this._detectedProfileId,
          applied: false,
        };
      } finally {
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
      }

      return this.getGpuProbeInfo();
    };

    this._gpuProbePromise = run();
    return this._gpuProbePromise;
  }

  onChange(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  resetDynamicScale(pipeline) {
    const cfg = this.getActiveConfig();
    this._resetGovernorTimers();
    this._currentScale = cfg.resolutionScale;
    if (pipeline) {
      pipeline.setRenderScale?.(this._currentScale);
      pipeline.setSgsr?.(cfg.sgsrEnabled, cfg.sgsrStrength);
    }
    this._emit('reset-scale');
    return this._currentScale;
  }

  /**
   * Apply the active profile and current dynamic resolution scale to a pipeline
   * object. Every call is optional-chained so partial pipelines work safely.
   */
  applyToPipeline(pipeline) {
    const cfg = this.getActiveConfig();
    _syncDestroyPerfConfig(cfg.id);
    if (!pipeline) return cfg;

    if (typeof pipeline.setDprCap === 'function') {
      pipeline.setDprCap(cfg.dprCap);
    } else if (Number.isFinite(cfg.dprCap) && 'dprCap' in pipeline) {
      pipeline.dprCap = cfg.dprCap;
    }
    pipeline.setPerformanceMode?.(cfg.performanceMode);
    pipeline.setRenderScale?.(this._currentScale);
    pipeline.setDetailLevel?.(cfg.detailLevel);
    pipeline.setGrassDensity?.(cfg.grassDensity);
    pipeline.setGodRays?.(cfg.godRays);
    pipeline.setFogDensity?.(cfg.fogDensity);
    pipeline.setShadows?.(cfg.shadows);
    pipeline.setSgsr?.(
      cfg.sgsrEnabled || this._sgsrForcedByGovernor,
      this._sgsrForcedByGovernor ? DYNAMIC_SGSR_STRENGTH : cfg.sgsrStrength,
    );
    pipeline.setFastPath?.(cfg.fastPath);
    pipeline.setCloudLayers?.(cfg.cloudLayers);
    pipeline.setVoxelDdaSteps?.(cfg.voxelDdaSteps);
    if (typeof pipeline.setVoxelStrength === 'function') {
      pipeline.setVoxelStrength(cfg.voxelStrength);
    } else if (typeof pipeline.planet?.setVoxelStrength === 'function') {
      pipeline.planet.setVoxelStrength(cfg.voxelStrength);
    } else if (typeof pipeline.planet?.renderer?.setVoxelStrength === 'function') {
      pipeline.planet.renderer.setVoxelStrength(cfg.voxelStrength);
    }
    pipeline.setBrickGi?.(cfg.brickGi);
    pipeline.setLodRings?.(cfg.lodRings);
    pipeline.portals?.setQuality?.(cfg.portalsQuality);

    return cfg;
  }

  /**
   * Feed a rendered frame duration (in ms) into the rolling 30-frame EMA
   * dynamic-resolution governor.
   *
   * - Ignores background-tab frames and spikes > 250ms so returning to a tab
   *   never crushes resolution scale.
   * - Steps scale down by 0.1 (floor 0.45) and enables SGSR (0.88) when EMA
   *   stays above (1000 / targetFps) * 1.18 continuously for 2.5s.
   * - Steps scale back up by 0.05 (ceiling = profile resolutionScale) when EMA
   *   stays below (1000 / targetFps) * 0.72 continuously for 5s.
   * - Enforces a 2.5s cooldown after every adjustment to prevent oscillation.
   *
   * @param {number} frameMs
   * @param {object} [pipeline]
   * @returns {{ action: 'scale-down' | 'scale-up', scale: number, emaMs: number, targetMs: number } | null}
   */
  recordFrameMs(frameMs, pipeline) {
    if (!this._autoDynamicRes) return null;
    if (typeof document !== 'undefined' && document.hidden) return null;
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > IGNORE_FRAME_OVER_MS) {
      return null;
    }

    const dtMs = Math.min(MAX_FRAME_SAMPLE_MS, frameMs);
    if (this._emaMs === null) {
      this._emaMs = dtMs;
    } else {
      this._emaMs += EMA_ALPHA * (dtMs - this._emaMs);
    }
    this._sampleCount += 1;

    if (this._cooldownRemainingMs > 0) {
      this._cooldownRemainingMs = Math.max(0, this._cooldownRemainingMs - dtMs);
      this._overBudgetMs = 0;
      this._underBudgetMs = 0;
      return null;
    }

    const cfg = this.getActiveConfig();
    const targetMs = 1000 / Math.max(1, cfg.targetFps);
    const highThresholdMs = targetMs * OVER_BUDGET_FACTOR;
    const lowThresholdMs = targetMs * UNDER_BUDGET_FACTOR;

    if (this._emaMs > highThresholdMs) {
      this._overBudgetMs += dtMs;
      this._underBudgetMs = 0;

      if (this._overBudgetMs >= OVER_BUDGET_HOLD_MS) {
        this._overBudgetMs = 0;
        this._underBudgetMs = 0;
        if (this._currentScale > MIN_DYNAMIC_SCALE + 1e-4) {
          this._currentScale = _roundScale(Math.max(MIN_DYNAMIC_SCALE, this._currentScale - SCALE_STEP_DOWN));
          this._sgsrForcedByGovernor = true;
          this._cooldownRemainingMs = COOLDOWN_MS;
          pipeline?.setRenderScale?.(this._currentScale);
          pipeline?.setSgsr?.(true, DYNAMIC_SGSR_STRENGTH);
          this._emit('scale-down');
          return {
            action: 'scale-down',
            scale: this._currentScale,
            emaMs: this._emaMs,
            targetMs,
          };
        }
        this._cooldownRemainingMs = COOLDOWN_MS;
      }
      return null;
    }

    if (this._emaMs < lowThresholdMs) {
      this._underBudgetMs += dtMs;
      this._overBudgetMs = 0;

      if (this._underBudgetMs >= UNDER_BUDGET_HOLD_MS) {
        this._underBudgetMs = 0;
        this._overBudgetMs = 0;
        if (this._currentScale < cfg.resolutionScale - 1e-4) {
          this._currentScale = _roundScale(Math.min(cfg.resolutionScale, this._currentScale + SCALE_STEP_UP));
          const restoredToBase = this._currentScale >= cfg.resolutionScale - 1e-4;
          if (restoredToBase) {
            this._sgsrForcedByGovernor = false;
          }
          this._cooldownRemainingMs = COOLDOWN_MS;
          pipeline?.setRenderScale?.(this._currentScale);
          if (restoredToBase) {
            pipeline?.setSgsr?.(cfg.sgsrEnabled, cfg.sgsrStrength);
          }
          this._emit('scale-up');
          return {
            action: 'scale-up',
            scale: this._currentScale,
            emaMs: this._emaMs,
            targetMs,
          };
        }
        this._cooldownRemainingMs = COOLDOWN_MS;
      }
      return null;
    }

    // Within healthy dead-band: decay hold timers to avoid spurious switches.
    this._overBudgetMs = 0;
    this._underBudgetMs = 0;
    return null;
  }

  /**
   * Render a compact launcher quality selector strip into `container`.
   * @param {HTMLElement} container
   * @param {(snapshot: object) => void} [onSelect]
   * @returns {HTMLElement | null}
   */
  renderLauncherBar(container, onSelect) {
    if (!container || typeof document === 'undefined') return null;

    const prevCleanup = _barCleanups.get(container);
    if (prevCleanup) {
      prevCleanup();
      _barCleanups.delete(container);
    }

    container.innerHTML = '';

    const bar = document.createElement('div');
    bar.className = 'eden-perf-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Graphics quality profile');
    bar.style.cssText = [
      'display:flex',
      'align-items:center',
      'flex-wrap:wrap',
      'gap:5px',
      'padding:5px 8px',
      'border-radius:10px',
      'border:1px solid var(--border-mid, rgba(148,196,232,0.28))',
      'background:var(--glass-bg-strong, rgba(10,18,28,0.88))',
      'font-family:var(--font-ui, system-ui, sans-serif)',
      'font-size:11px',
      'line-height:1.2',
      'color:var(--text-primary, #dff3ff)',
    ].join(';');

    const title = document.createElement('span');
    title.textContent = 'QUALITY';
    title.style.cssText =
      'font-size:9.5px;font-weight:700;letter-spacing:0.08em;color:#7ca4bf;margin:0 4px 0 2px;user-select:none;';
    bar.appendChild(title);

    const detected = PERF_PROFILES[this._detectedProfileId] || PERF_PROFILES.balanced;
    const modeButtons = new Map();

    const makeBtn = (label, titleText) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.title = titleText;
      btn.style.cssText = [
        'appearance:none',
        'cursor:pointer',
        'padding:4px 8px',
        'border-radius:6px',
        'border:1px solid rgba(148,196,232,0.2)',
        'background:rgba(16,28,44,0.72)',
        'color:#b8d4e8',
        'font:600 10.5px/1.2 var(--font-ui, system-ui, sans-serif)',
        'white-space:nowrap',
        'transition:border-color 0.13s ease,background-color 0.13s ease,color 0.13s ease',
      ].join(';');
      return btn;
    };

    const setBtnActive = (btn, active, accent = 'cyan') => {
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) {
        if (accent === 'amber') {
          btn.style.borderColor = 'rgba(242,190,84,0.75)';
          btn.style.background = 'rgba(54,40,14,0.92)';
          btn.style.color = '#ffe5a3';
        } else {
          btn.style.borderColor = 'var(--accent-cyan, #48ffe6)';
          btn.style.background = 'var(--accent-cyan-soft, rgba(36,242,218,0.18))';
          btn.style.color = '#e8fffb';
        }
      } else {
        btn.style.borderColor = 'rgba(148,196,232,0.2)';
        btn.style.background = 'rgba(16,28,44,0.72)';
        btn.style.color = '#b8d4e8';
      }
    };

    const autoBtn = makeBtn(
      `Auto (${detected.shortLabel})`,
      `Auto-detected profile: ${detected.label} (${detected.targetFps} fps target, ${Math.round(detected.resolutionScale * 100)}% scale)`,
    );
    autoBtn.dataset.perfMode = 'auto';
    autoBtn.addEventListener('click', () => {
      this.setMode('auto');
      onSelect?.(this._buildSnapshot('mode'));
    });
    modeButtons.set('auto', autoBtn);
    bar.appendChild(autoBtn);

    const tierIds = [...LAUNCHER_TIER_IDS];
    if (this._mode === 'quest-3' || this._detectedProfileId === 'quest-3') {
      tierIds.push('quest-3');
    }

    for (const id of tierIds) {
      const p = PERF_PROFILES[id];
      const btn = makeBtn(
        p.shortLabel,
        `${p.label} — ${p.targetFps} fps target, ${Math.round(p.resolutionScale * 100)}% scale, shadows ${p.shadows ? 'on' : 'off'}`,
      );
      btn.dataset.perfMode = id;
      btn.addEventListener('click', () => {
        this.setMode(id);
        onSelect?.(this._buildSnapshot('mode'));
      });
      modeButtons.set(id, btn);
      bar.appendChild(btn);
    }

    const divider = document.createElement('span');
    divider.setAttribute('aria-hidden', 'true');
    divider.style.cssText = 'width:1px;height:16px;background:rgba(148,196,232,0.22);margin:0 2px;';
    bar.appendChild(divider);

    const dprBtn = makeBtn(
      'Auto-DPR',
      'Automatically adjust render resolution scale to hold target frame rate',
    );
    dprBtn.dataset.perfToggle = 'auto-dpr';
    dprBtn.addEventListener('click', () => {
      this.setAutoDynamicRes(!this._autoDynamicRes);
      onSelect?.(this._buildSnapshot('autoDynamicRes'));
    });
    bar.appendChild(dprBtn);

    const syncUi = () => {
      const curDetected = PERF_PROFILES[this._detectedProfileId] || PERF_PROFILES.balanced;
      autoBtn.textContent = `Auto (${curDetected.shortLabel})`;
      autoBtn.title = `Auto-detected profile: ${curDetected.label} (${curDetected.targetFps} fps target, ${Math.round(curDetected.resolutionScale * 100)}% scale)`;
      for (const [id, btn] of modeButtons.entries()) {
        setBtnActive(btn, this._mode === id, 'cyan');
      }
      setBtnActive(dprBtn, this._autoDynamicRes, 'amber');
      const pct = Math.round(this._currentScale * 100);
      dprBtn.textContent = this._autoDynamicRes ? `Auto-DPR ${pct}%` : 'Auto-DPR Off';
    };

    syncUi();
    container.appendChild(bar);

    const unsub = this.onChange(syncUi);
    _barCleanups.set(container, unsub);

    return bar;
  }
}
