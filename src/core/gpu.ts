import * as THREE from 'three/webgpu';

export type GpuBackend = 'webgpu' | 'webgl';

export interface GpuContext {
  renderer: THREE.WebGPURenderer;
  backend: GpuBackend;
  /** Human-friendly adapter name for the system chip. */
  adapterName: string;
}

interface GpuAdapterInfoLike {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

function describeAdapter(info: GpuAdapterInfoLike | undefined, fallback: string): string {
  if (!info) return fallback;
  const description = (info.description ?? '').trim();
  if (description) return description.replace(/^ANGLE\s*\(/i, '').replace(/\)\s*$/, '').split(',')[0].trim() || fallback;
  const vendor = (info.vendor ?? '').trim().toLowerCase();
  const arch = (info.architecture ?? '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bRdna\b/g, 'RDNA')
    .replace(/\bCdna\b/g, 'CDNA')
    .replace(/\bGcn\b/g, 'GCN')
    .trim();
  const vendorName =
    vendor === 'amd' ? 'AMD' : vendor === 'nvidia' ? 'NVIDIA' : vendor === 'intel' ? 'Intel' : vendor === 'qualcomm' ? 'Qualcomm' : vendor === 'apple' ? 'Apple' : info.vendor?.trim() ?? '';
  if (vendorName) return [vendorName, arch, 'GPU'].filter(Boolean).join(' ');
  if (arch) return `${arch} GPU`;
  return info.device?.trim() || fallback;
}

/**
 * Boots the WebGPU-first renderer. `?webgl=1` forces three's WebGL 2 backend,
 * which is also what the renderer falls back to automatically on hosts where
 * WebGPU is unavailable. The same TSL graphs run on both backends.
 */
export async function createGpuContext(canvas: HTMLCanvasElement, opts: { forceWebGL?: boolean } = {}): Promise<GpuContext> {
  let adapterName = '';
  if (!opts.forceWebGL && 'gpu' in navigator && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        const info = (adapter as unknown as { info?: GpuAdapterInfoLike }).info;
        adapterName = describeAdapter(info, '');
      }
    } catch {
      /* requestAdapter can reject on blocked drivers; three decides the fallback. */
    }
  }

  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL: opts.forceWebGL === true,
  });

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  await renderer.init();

  const backendObj = renderer.backend as unknown as { isWebGPUBackend?: boolean; isWebGLBackend?: boolean };
  const backend: GpuBackend = backendObj.isWebGPUBackend ? 'webgpu' : 'webgl';

  if (!adapterName) {
    if (backend === 'webgl') {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        const clean = String(raw).replace(/^ANGLE\s*\(/i, '').replace(/\)\s*$/, '');
        const parts = clean.split(',').map((s) => s.trim()).filter(Boolean);
        const device = parts.length > 1 ? parts[1] : parts[0] ?? '';
        adapterName = device.replace(/\s*\(0x[0-9a-f]+\)/gi, '').replace(/ Direct3D.*$/i, '').trim() || clean;
      } catch {
        adapterName = 'WebGL 2 device';
      }
    } else {
      adapterName = 'WebGPU device';
    }
  }

  return { renderer, backend, adapterName: adapterName || (backend === 'webgpu' ? 'WebGPU device' : 'WebGL 2 device') };
}
