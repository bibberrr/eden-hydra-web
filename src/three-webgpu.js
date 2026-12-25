import * as THREE from 'three/webgpu';

let lastBackendInfo = {
  backend: 'initializing',
  isWebGPU: false,
  adapterName: '',
  label: 'INIT',
  deviceLost: false,
  forcedWebGL: false,
};

const backendListeners = new Set();
const deviceLostListeners = new Set();
let runtimeForcedWebGL = false;

export function getBackendInfo() {
  return { ...lastBackendInfo };
}

export function onBackendChange(listener) {
  backendListeners.add(listener);
  return () => backendListeners.delete(listener);
}

export function onWebGpuDeviceLost(listener) {
  deviceLostListeners.add(listener);
  return () => deviceLostListeners.delete(listener);
}

function emitBackendInfo() {
  const snapshot = getBackendInfo();
  if (typeof window !== 'undefined') {
    window.__edenGpuBackend = snapshot;
  }
  for (const fn of backendListeners) {
    try {
      fn(snapshot);
    } catch {}
  }
}

export function isForceWebGLRequested() {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('webgl') === '1' || params.get('forceWebGL') === '1';
  } catch {
    return false;
  }
}

function makeRendererInstance(opts, forceWebGL) {
  const renderer = new THREE.WebGPURenderer({
    canvas: opts.canvas || undefined,
    antialias: opts.antialias !== false,
    alpha: opts.alpha !== undefined ? opts.alpha : true,
    powerPreference: opts.powerPreference || 'high-performance',
    forceWebGL,
    // Keep depth on by default; stencil off unless explicitly requested.
    stencil: !!opts.stencil,
  });
  return renderer;
}

const MAX_UNCAPTURED_WARNINGS = 10;
const UNCAPTURED_DEDUPE_MS = 2000;
const MAX_TRACKED_ERRORS = 32;

function attachWebGpuErrorHandlers(renderer) {
  try {
    const backend = renderer.backend;
    const device = backend && backend.device;
    if (!device || typeof device.addEventListener !== 'function') return;
    if (device.__edenHooksAttached) return;
    device.__edenHooksAttached = true;

    let loggedCount = 0;
    let suppressedNoticeSent = false;
    const lastSeen = new Map();

    device.addEventListener('uncapturederror', (ev) => {
      if (suppressedNoticeSent) return;
      const msg = ev && ev.error && ev.error.message ? ev.error.message : String(ev);
      const now = Date.now();
      const prev = lastSeen.get(msg);
      if (prev !== undefined && now - prev < UNCAPTURED_DEDUPE_MS) return;

      if (lastSeen.size >= MAX_TRACKED_ERRORS) {
        const oldestKey = lastSeen.keys().next().value;
        lastSeen.delete(oldestKey);
      }
      lastSeen.set(msg, now);

      loggedCount += 1;
      console.warn('[WebGPU] uncapturederror:', msg);
      if (loggedCount >= MAX_UNCAPTURED_WARNINGS) {
        suppressedNoticeSent = true;
        console.warn(
          `[WebGPU] uncapturederror warning cap reached (${MAX_UNCAPTURED_WARNINGS}); suppressing further warnings.`,
        );
      }
    });
    if (device.lost && typeof device.lost.then === 'function') {
      let handledLoss = false;
      device.lost.then((info) => {
        if (handledLoss) return;
        const reason = info && info.reason ? info.reason : 'unknown';
        const message = info && info.message ? info.message : '';
        if (reason !== 'destroyed') {
          handledLoss = true;
          console.error('[WebGPU] device lost:', reason, message);
          runtimeForcedWebGL = true;
          lastBackendInfo = {
            ...lastBackendInfo,
            deviceLost: true,
            label: 'FALLBACK',
          };
          emitBackendInfo();
          for (const fn of deviceLostListeners) {
            try {
              fn(info || { reason, message });
            } catch {}
          }
        }
      });
    }
  } catch {}
}

function attachWebGlContextHandlers(renderer) {
  try {
    const dom = renderer && renderer.domElement;
    if (!dom || typeof dom.addEventListener !== 'function') return;
    if (dom.__edenGlHooksAttached) return;
    dom.__edenGlHooksAttached = true;

    let lossWarned = false;
    dom.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      if (!lossWarned) {
        lossWarned = true;
        console.warn('[WebGL2] context lost; waiting for restoration.');
      }
      lastBackendInfo = {
        ...lastBackendInfo,
        deviceLost: true,
        label: 'FALLBACK',
      };
      emitBackendInfo();
    });
    dom.addEventListener('webglcontextrestored', () => {
      lossWarned = false;
      console.info('[WebGL2] context restored.');
      lastBackendInfo = {
        ...lastBackendInfo,
        deviceLost: false,
        label: 'WEBGL2',
      };
      emitBackendInfo();
    });
  } catch {}
}

function detectAdapterName(renderer) {
  try {
    const adapter = renderer.backend && renderer.backend.adapter;
    const info = adapter && (adapter.info || null);
    if (info) {
      const parts = [info.vendor, info.architecture, info.description].filter(Boolean);
      if (parts.length) return parts.join(' ');
    }
  } catch {}
  return '';
}

let lastGpuCapabilities = {
  backend: 'initializing',
  webgpu: false,
  computeSupported: false,
  indirectSupported: false,
  maxStorageBufferBindingSize: 0,
  maxTextureDimension2D: 0,
};

function probeGpuCapabilities(renderer, usedWebGpu) {
  const backendName = usedWebGpu ? 'WebGPU' : 'WebGL2';
  const caps = {
    backend: backendName,
    webgpu: Boolean(usedWebGpu),
    computeSupported: false,
    indirectSupported: false,
    maxStorageBufferBindingSize: 0,
    maxTextureDimension2D: 0,
  };
  try {
    const backend = renderer && renderer.backend;
    if (usedWebGpu && backend) {
      const device = backend.device || null;
      const adapter = backend.adapter || null;
      const limits = (device && device.limits) || (adapter && adapter.limits) || null;
      caps.computeSupported = Boolean(device && typeof device.createComputePipeline === 'function');
      caps.indirectSupported = Boolean(
        caps.computeSupported &&
          ((device && typeof device.queue?.writeBuffer === 'function') ||
            (adapter && adapter.features && adapter.features.has?.('indirect-first-instance'))),
      );
      if (limits) {
        caps.maxStorageBufferBindingSize = Number(limits.maxStorageBufferBindingSize) || 0;
        caps.maxTextureDimension2D = Number(limits.maxTextureDimension2D) || 0;
      }
    } else if (backend && backend.gl) {
      const gl = backend.gl;
      try {
        caps.maxTextureDimension2D = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
      } catch {}
    } else if (renderer && typeof renderer.getContext === 'function') {
      const gl = renderer.getContext();
      if (gl && typeof gl.getParameter === 'function') {
        try {
          caps.maxTextureDimension2D = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
        } catch {}
      }
    }
  } catch {}
  return caps;
}

/**
 * Safely query active GPU capabilities (zero errors on WebGL2 fallback or SSR).
 * @param {object|null} [renderer]
 * @returns {{ backend: string, webgpu: boolean, computeSupported: boolean, indirectSupported: boolean, maxStorageBufferBindingSize: number, maxTextureDimension2D: number }}
 */
export function getGpuCapabilities(renderer = null) {
  if (renderer && typeof renderer === 'object') {
    const usedWebGpu = Boolean(renderer.backend && renderer.backend.isWebGPUBackend);
    return probeGpuCapabilities(renderer, usedWebGpu);
  }
  if (typeof window === 'undefined' && lastGpuCapabilities.backend === 'initializing') {
    return {
      backend: 'ssr',
      webgpu: false,
      computeSupported: false,
      indirectSupported: false,
      maxStorageBufferBindingSize: 0,
      maxTextureDimension2D: 0,
    };
  }
  return { ...lastGpuCapabilities };
}

function replaceCanvasInPlace(oldCanvas) {
  if (!oldCanvas) return oldCanvas;
  try {
    if (typeof OffscreenCanvas !== 'undefined' && oldCanvas instanceof OffscreenCanvas) {
      return new OffscreenCanvas(oldCanvas.width || 300, oldCanvas.height || 150);
    }
    const doc = oldCanvas.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc || typeof doc.createElement !== 'function') return oldCanvas;

    const fresh = doc.createElement('canvas');
    if (oldCanvas.attributes && typeof oldCanvas.attributes.length === 'number') {
      for (let i = 0; i < oldCanvas.attributes.length; i++) {
        const attr = oldCanvas.attributes[i];
        if (attr && typeof attr.name === 'string') {
          try {
            fresh.setAttribute(attr.name, attr.value);
          } catch {}
        }
      }
    }
    if (oldCanvas.id) fresh.id = oldCanvas.id;
    if (typeof oldCanvas.className === 'string' && oldCanvas.className) {
      fresh.className = oldCanvas.className;
    }
    if (oldCanvas.style && typeof oldCanvas.style.cssText === 'string' && fresh.style) {
      fresh.style.cssText = oldCanvas.style.cssText;
    }
    if (typeof oldCanvas.width === 'number' && oldCanvas.width > 0) {
      fresh.width = oldCanvas.width;
    }
    if (typeof oldCanvas.height === 'number' && oldCanvas.height > 0) {
      fresh.height = oldCanvas.height;
    }

    if (oldCanvas.parentNode && typeof oldCanvas.parentNode.replaceChild === 'function') {
      oldCanvas.parentNode.replaceChild(fresh, oldCanvas);
    } else if (typeof oldCanvas.replaceWith === 'function') {
      oldCanvas.replaceWith(fresh);
    }
    return fresh;
  } catch {
    return oldCanvas;
  }
}

/**
 * Create and initialize the Three.js r187 WebGPURenderer for Planet Eden.
 * Automatically falls back to WebGL 2 backend when `?webgl=1` is passed,
 * WebGPU is unsupported, adapter/device acquisition fails, or init() throws.
 */
export async function createEdenWebGPURenderer(opts = {}) {
  const forcedWebGL = isForceWebGLRequested() || runtimeForcedWebGL;
  const hasWebGpuApi = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const powerPreference = opts.powerPreference || 'high-performance';

  let canTryWebGpu = !forcedWebGL && hasWebGpuApi;
  if (canTryWebGpu) {
    try {
      const probeAdapter = await navigator.gpu.requestAdapter({ powerPreference });
      if (!probeAdapter) canTryWebGpu = false;
    } catch {
      canTryWebGpu = false;
    }
  }

  let renderer = null;
  let usedWebGpu = false;
  let fallbackOpts = opts;

  if (canTryWebGpu) {
    try {
      renderer = makeRendererInstance(opts, false);
      await renderer.init();
      usedWebGpu = !!(renderer.backend && renderer.backend.isWebGPUBackend);
      if (usedWebGpu) {
        attachWebGpuErrorHandlers(renderer);
      } else {
        attachWebGlContextHandlers(renderer);
      }
    } catch (err) {
      console.warn('[Eden GPU] WebGPU init failed, falling back to WebGL 2 backend:', err);
      try {
        renderer?.dispose?.();
      } catch {}
      renderer = null;
      // A failed WebGPU init may have already acquired and permanently locked a 'webgpu' context
      // on opts.canvas; swap in a fresh cloned <canvas> in-place so WebGL2 fallback can bind cleanly.
      if (opts && opts.canvas) {
        const freshCanvas = replaceCanvasInPlace(opts.canvas);
        if (freshCanvas && freshCanvas !== opts.canvas) {
          try {
            opts.canvas = freshCanvas;
          } catch {}
          fallbackOpts = { ...opts, canvas: freshCanvas };
        }
      }
    }
  }

  if (!renderer) {
    try {
      renderer = makeRendererInstance(fallbackOpts, true);
      await renderer.init();
      usedWebGpu = !!(renderer.backend && renderer.backend.isWebGPUBackend);
      attachWebGlContextHandlers(renderer);
    } catch (glErr) {
      console.error('[Eden GPU] WebGL 2 fallback init failed:', glErr);
      throw glErr;
    }
  }

  // Three.js r186+ removed PCFSoftShadowMap on WebGPURenderer; PCFShadowMap is soft by default.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // VisualEffects RenderPipeline performs filmic grading & ACES blend.
  renderer.toneMapping = THREE.NoToneMapping;

  const adapterName = usedWebGpu ? detectAdapterName(renderer) : '';
  lastGpuCapabilities = probeGpuCapabilities(renderer, usedWebGpu);
  lastBackendInfo = {
    backend: usedWebGpu ? 'WebGPU' : 'WebGL2',
    isWebGPU: usedWebGpu,
    adapterName,
    label: usedWebGpu ? 'WEBGPU' : 'WEBGL2',
    deviceLost: false,
    forcedWebGL,
  };
  emitBackendInfo();

  console.info(
    `[EDEN // HYDRA] Three.js r${THREE.REVISION} ${lastBackendInfo.backend} backend active` +
      (adapterName
        ? ` (${adapterName})`
        : isForceWebGLRequested()
          ? ' (forced via ?webgl=1)'
          : runtimeForcedWebGL
            ? ' (WebGPU device-lost fallback)'
            : ''),
  );

  return renderer;
}
