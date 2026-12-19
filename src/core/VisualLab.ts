import * as THREE from 'three/webgpu';
import {
  abs,
  atan,
  cos,
  exp,
  float,
  fract,
  length,
  max,
  mix,
  mod,
  mx_fractal_noise_float,
  mx_noise_float,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

export interface VisualPreset {
  id: string;
  name: string;
  subtitle: string;
  accent: string;
  accentRgb: string;
  /** base sRGB hex palette: deep, primary, secondary, highlight */
  palette: [string, string, string, string];
}

export const VISUAL_PRESETS: VisualPreset[] = [
  {
    id: 'aurora-drift',
    name: 'Aurora Drift',
    subtitle: 'A flowing curtain of ionised light, computed live in Three Shading Language.',
    accent: '#ff8bd8',
    accentRgb: '255, 139, 216',
    palette: ['#020613', '#1dffcb', '#7e7bff', '#ff8df0'],
  },
  {
    id: 'ion-storm',
    name: 'Ion Storm',
    subtitle: 'A storm of electric filaments orbiting a white-hot singularity.',
    accent: '#ffc46b',
    accentRgb: '255, 196, 107',
    palette: ['#080818', '#ffd36e', '#ff6a9d', '#73e8ff'],
  },
  {
    id: 'neon-tunnel',
    name: 'Neon Tunnel',
    subtitle: 'Endless chromatic rings falling toward a pulsing neon core.',
    accent: '#63d8ff',
    accentRgb: '99, 216, 255',
    palette: ['#030711', '#40d9ff', '#ff4fd8', '#f1ffff'],
  },
  {
    id: 'liquid-mirror',
    name: 'Liquid Mirror',
    subtitle: 'Glossy domain-warped tides with pearlescent highlights and oil-slick edges.',
    accent: '#8fffc8',
    accentRgb: '143, 255, 200',
    palette: ['#031414', '#29f2c2', '#e995ff', '#fff3c4'],
  },
  {
    id: 'event-horizon',
    name: 'Event Horizon',
    subtitle: 'A tilted accretion disc bending light around a perfectly dark heart.',
    accent: '#ffb86b',
    accentRgb: '255, 184, 107',
    palette: ['#05040a', '#ff8c2e', '#ffd890', '#8ad8ff'],
  },
  {
    id: 'kaleido-bloom',
    name: 'Kaleido Bloom',
    subtitle: 'A six-fold chromatic flower growing from mirrored polar coordinates.',
    accent: '#b59cff',
    accentRgb: '181, 156, 255',
    palette: ['#0a0418', '#c55bff', '#56ffdc', '#ffe382'],
  },
];

type TSLNode = ReturnType<typeof float>;

function colorUniform(css: string) {
  return uniform(new THREE.Color(css));
}

interface HueColor {
  u: ReturnType<typeof colorUniform>;
  h: number;
  s: number;
  l: number;
}

/**
 * The Visual Lab: a single full-screen orthographic quad whose TSL material is
 * rebuilt when a preset changes. Every pixel is computed from the shared
 * time / energy / speed / audio / hue / pointer uniforms.
 */
export class VisualLab {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly mesh: THREE.Mesh;

  private material: THREE.MeshBasicNodeMaterial;
  private palette: HueColor[] = [];
  private presetIndex = 0;
  private hueShift = 0;

  private readonly uTime = uniform(0);
  private readonly uAudio = uniform(0);
  private readonly uEnergy = uniform(0.58);
  private readonly uSpeed = uniform(1.05);
  private readonly uAspect = uniform(1.6);
  private readonly uMouse = uniform(new THREE.Vector2(0, 0));
  private readonly mouseTarget = new THREE.Vector2(0, 0);

  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2);
    this.material = new THREE.MeshBasicNodeMaterial();
    this.material.depthTest = false;
    this.material.depthWrite = false;
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.buildPreset(0);
  }

  getPresetIndex(): number {
    return this.presetIndex;
  }

  getPreset(): VisualPreset {
    return VISUAL_PRESETS[this.presetIndex];
  }

  setPreset(index: number): void {
    const next = ((index % VISUAL_PRESETS.length) + VISUAL_PRESETS.length) % VISUAL_PRESETS.length;
    if (next === this.presetIndex) return;
    this.presetIndex = next;
    this.buildPreset(next);
  }

  setViewport(aspect: number): void {
    this.uAspect.value = aspect;
  }

  setEnergy(value01: number): void {
    this.uEnergy.value = THREE.MathUtils.clamp(value01, 0, 1);
  }

  setSpeed(value01: number): void {
    // 0..1 → 0.18..2.35× speed
    this.uSpeed.value = 0.18 + THREE.MathUtils.clamp(value01, 0, 1) * 2.17;
  }

  setHue(deg: number): void {
    this.hueShift = ((deg % 360) + 360) % 360;
    for (const c of this.palette) {
      c.u.value.setHSL((c.h + this.hueShift / 360) % 1, c.s, c.l);
    }
  }

  setPointer(nx: number, ny: number): void {
    this.mouseTarget.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1));
  }

  setAudioLevel(level: number): void {
    this.uAudio.value = Math.max(0, level);
  }

  update(dt: number, time: number): void {
    this.uTime.value = time;
    this.uMouse.value.lerp(this.mouseTarget, 1 - Math.exp(-dt * 2.2));
  }

  // ------------------------------------------------------------------ palette

  private registerPalette(colors: string[]): HueColor[] {
    const out: HueColor[] = [];
    for (const css of colors) {
      const u = colorUniform(css);
      const hsl = { h: 0, s: 0, l: 0 };
      u.value.getHSL(hsl);
      out.push({ u, h: hsl.h, s: hsl.s, l: hsl.l });
    }
    this.palette = out;
    if (this.hueShift !== 0) {
      for (const c of this.palette) c.u.value.setHSL((c.h + this.hueShift / 360) % 1, c.s, c.l);
    }
    return out;
  }

  private finish(col: any, boost: any): any {
    return col.mul(boost);
  }

  private buildPreset(index: number): void {
    const preset = VISUAL_PRESETS[index];
    const [uDeep, uA, uB, uHi] = this.registerPalette(preset.palette) as [HueColor, HueColor, HueColor, HueColor];
    const deep = uDeep.u;
    const A = uA.u;
    const B = uB.u;
    const HI = uHi.u;
    const nextMat = new THREE.MeshBasicNodeMaterial();
    nextMat.depthTest = false;
    nextMat.depthWrite = false;
    nextMat.toneMapped = true;

    const uv0 = uv();
    const p = vec2(uv0.x.sub(0.5).mul(this.uAspect), uv0.y.sub(0.5));
    const t = this.uTime.mul(this.uSpeed);
    const boost: TSLNode = this.uEnergy.mul(0.88).add(this.uAudio.mul(0.32)).add(0.12) as unknown as TSLNode;
    const steer: any = this.uMouse;

    let col: any;

    if (index === 0) {
      // ------------------------------------------------ AURORA DRIFT
      const pp = p.add(vec2(steer.x.mul(0.22), steer.y.mul(0.16)));
      const n1 = mx_fractal_noise_float(vec3(pp.x.mul(1.05), pp.y.mul(1.7).sub(t.mul(0.16)), t.mul(0.05)), 4, 2.03, 0.54);
      const n2 = mx_fractal_noise_float(vec3(pp.x.mul(2.5).add(4.2), pp.y.mul(1.2).add(t.mul(0.1)), 1.7), 3, 2.1, 0.5);
      const curtain = sin(pp.x.mul(3.3).add(n1.mul(5.6)).add(t.mul(0.44))).mul(0.5).add(0.5);
      const ribbonA = pow(curtain, 6.0);
      const ribbonB = pow(abs(sin(pp.x.mul(7.2).sub(n2.mul(3.6)).add(t.mul(0.25)).add(1.2))), 11.0);
      const verticalFade = smoothstep(-0.58, -0.2, pp.y).mul(float(1).sub(smoothstep(0.06, 0.58, pp.y)));
      const baseGlow = smoothstep(-0.62, 0.5, pp.y.add(n1.mul(0.14)));
      col = mix(deep.mul(0.3), B.mul(0.25), baseGlow.mul(0.6));
      col = col.add(A.mul(ribbonA.mul(verticalFade).mul(1.45)));
      col = col.add(B.mul(ribbonB.mul(verticalFade).mul(0.85)));
      col = col.add(HI.mul(pow(ribbonA.mul(ribbonB), 1.6).mul(verticalFade).mul(1.45)));
      col = col.add(A.mul(exp(abs(pp.y.add(0.34)).mul(-9.0)).mul(0.16)));
      // faint cold star dust
      const dust = pow(abs(sin(pp.x.mul(330.0).add(sin(pp.y.mul(141.0)))).mul(sin(pp.y.mul(290.0).sub(t.mul(0.4))))), 36.0);
      col = col.add(HI.mul(dust.mul(0.2)));
    } else if (index === 1) {
      // ------------------------------------------------ ION STORM
      const cx = ppShiftX(p, steer, 0.25);
      const cy = ppShiftY(p, steer, 0.18);
      const r = length(vec2(cx, cy));
      const a = atan(cy, cx);
      const storm = mx_fractal_noise_float(vec3(cx.mul(2.2).add(t.mul(0.12)), cy.mul(2.2).sub(t.mul(0.09)), 3.3), 4, 2.1, 0.55);
      const bolts = pow(abs(sin(a.mul(5.0).add(storm.mul(8.0)).add(t.mul(0.22)))), 16.0);
      const forks = pow(abs(sin(a.mul(13.0).sub(storm.mul(5.0)).add(r.mul(12.0)).sub(t.mul(0.5)))), 22.0);
      const core = exp(r.mul(-5.5));
      const ring = exp(abs(r.sub(float(0.44).add(sin(t.mul(0.45)).mul(0.06)))).mul(-48.0));
      col = deep.mul(0.85);
      col = col.add(A.mul(bolts.mul(exp(r.mul(-1.15))).mul(1.5)));
      col = col.add(B.mul(forks.mul(bolts.mul(0.9).add(0.12))).mul(1.25));
      col = col.add(HI.mul(core.mul(1.9)));
      col = col.add(A.mul(ring).mul(0.75));
      col = col.add(B.mul(exp(r.mul(-2.4)).mul(0.16)));
    } else if (index === 2) {
      // ------------------------------------------------ NEON TUNNEL
      const cx = ppShiftX(p, steer, 0.22);
      const cy = ppShiftY(p, steer, 0.2);
      const r = length(vec2(cx, cy));
      const a = atan(cy, cx);
      const swirl = mx_fractal_noise_float(vec3(cos(a).mul(1.5).add(t.mul(0.1)), sin(a).mul(1.5), r.mul(2.0)), 3, 2.0, 0.5);
      const loop = r.mul(13.0).sub(t.mul(3.3)).add(sin(a.mul(3.0).add(t.mul(0.4))).mul(1.55)).add(swirl.mul(2.2));
      const bands = pow(abs(sin(loop)), 5.0);
      const fineBands = pow(abs(sin(loop.mul(3.0).add(t.mul(0.8)))), 18.0);
      const spokes = pow(abs(sin(a.mul(8.0).add(r.mul(5.0)).sub(t.mul(0.7)))), 4.0);
      const core = exp(r.mul(-7.0));
      col = deep.mul(0.3).add(B.mul(bands.mul(0.55)));
      col = col.add(mix(B, A, smoothstep(0.15, 0.85, fract(loop.mul(0.24)))).mul(bands).mul(1.0));
      col = col.add(A.mul(fineBands).mul(1.5));
      col = col.add(B.mul(spokes.mul(0.12)));
      col = col.add(HI.mul(core.mul(2.3)));
      col = col.mul(exp(r.mul(-0.75)).mul(0.82).add(0.18));
    } else if (index === 3) {
      // ------------------------------------------------ LIQUID MIRROR
      const qx = p.x.mul(1.45).add(p.y.mul(0.35)).add(steer.x.mul(0.18)).add(t.mul(0.045));
      const qy = p.y.mul(1.7).sub(steer.y.mul(0.13)).add(sin(t.mul(0.07)).mul(0.25));
      const f1 = mx_fractal_noise_float(vec3(qx.mul(1.25), qy.mul(1.25), t.mul(0.12)), 4, 2.05, 0.55);
      const f2 = mx_fractal_noise_float(vec3(qx.mul(2.1).add(f1.mul(1.8)), qy.mul(2.1).sub(f1.mul(1.2)).add(4.0), t.mul(0.16)), 4, 2.1, 0.5);
      const body = f2.mul(0.62).add(f1.mul(0.38)).add(0.5);
      const ridges = smoothstep(0.16, 0.78, body);
      const highlight = pow(max(f2.mul(0.5).add(0.5), 0.0), 7.0);
      col = mix(deep.mul(0.5), A.mul(0.82), ridges);
      col = mix(col, B.mul(0.9), smoothstep(0.45, 0.9, f1.mul(0.5).add(0.5)).mul(0.55));
      col = col.add(HI.mul(highlight.mul(1.35)));
      // metallic contour lines
      const contour = pow(abs(sin(f2.mul(35.0).add(f1.mul(9.0)))), 16.0);
      col = col.add(HI.mul(contour.mul(0.42)));
    } else if (index === 4) {
      // ------------------------------------------------ EVENT HORIZON
      const cx = ppShiftX(p, steer, 0.24);
      const cy = ppShiftY(p, steer, 0.2);
      const r = length(vec2(cx, cy));
      const a = atan(cy, cx);
      const tiltedX = cx;
      const tiltedY = cy.mul(2.85);
      const rd = length(vec2(tiltedX, tiltedY));
      const da = atan(tiltedY, tiltedX);
      const spin = sin(da.mul(2.0).add(rd.mul(15.0)).sub(t.mul(1.9)));
      const grain = mx_fractal_noise_float(vec3(tiltedX.mul(4.5), tiltedY.mul(4.5), t.mul(0.2)), 3, 2.0, 0.5);
      const discMask = exp(abs(rd.sub(0.32)).mul(-26.0));
      const hotBand = exp(abs(rd.sub(0.287)).mul(-110.0));
      const shadow = smoothstep(0.195, 0.245, r);
      const halo = exp(r.mul(-4.2));
      const lens = exp(abs(r.sub(0.263)).mul(-75.0));
      const warpX = cx.add(sin(cy.mul(23.0).add(t.mul(0.03))).mul(0.13));
      const warpY = cy.add(sin(cx.mul(19.0)).mul(0.11));
      const stars = pow(abs(sin(warpX.mul(215.0)).mul(sin(warpY.mul(247.0)))), 30.0);
      let diskColor = mix(A, HI, smoothstep(-0.2, 0.85, spin).mul(0.75));
      diskColor = diskColor.add(B.mul(smoothstep(0.2, 0.8, grain.mul(0.5).add(0.5)).mul(0.23)));
      col = deep.mul(0.95).add(HI.mul(stars.mul(0.5)));
      col = col.add(diskColor.mul(discMask).mul(shadow).mul(1.55));
      col = col.add(HI.mul(hotBand).mul(shadow).mul(1.35));
      col = col.add(A.mul(halo).mul(0.45));
      col = col.add(B.mul(lens.mul(0.22)));
    } else {
      // ------------------------------------------------ KALEIDO BLOOM
      const cx = ppShiftX(p, steer, 0.18);
      const cy = ppShiftY(p, steer, 0.16);
      const r = length(vec2(cx, cy));
      const a = atan(cy, cx);
      const mirror = sin(a.mul(6.0).add(sin(r.mul(7.0).sub(t.mul(0.55))).mul(1.35))).mul(0.5).add(0.5);
      const petals = pow(mirror, 2.3);
      const rings = sin(r.mul(19.0).sub(t.mul(1.5)).add(petals.mul(3.2))).mul(0.5).add(0.5);
      const pattern = pow(rings, 5.0);
      const fine = pow(abs(sin(r.mul(42.0).add(a.mul(18.0)).sub(t.mul(0.8)))), 18.0);
      const falloff = exp(r.mul(-1.95));
      const hueMix = sin(a.mul(3.0).add(r.mul(6.0)).add(t.mul(0.22))).mul(0.5).add(0.5);
      col = deep.mul(0.38);
      col = col.add(mix(B, A, hueMix).mul(petals).mul(pattern).mul(falloff).mul(2.1));
      col = col.add(mix(A, B, hueMix).mul(petals).mul(0.22).mul(falloff));
      col = col.add(HI.mul(fine).mul(petals).mul(falloff).mul(1.35));
      col = col.add(HI.mul(exp(r.mul(-7.5)).mul(1.5)));
    }

    nextMat.colorNode = this.finish(col, boost);
    this.material = nextMat;
    this.mesh.material = nextMat;
  }
}

function ppShiftX(p: any, steer: any, amount: number): any {
  return p.x.add(steer.x.mul(amount));
}

function ppShiftY(p: any, steer: any, amount: number): any {
  return p.y.add(steer.y.mul(amount));
}

void mod;
