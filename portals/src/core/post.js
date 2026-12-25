import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

export const POST_DEFAULTS = {
  exposure: 1,
  bloomStrength: 0.45,
  bloomRadius: 0.65,
  bloomThreshold: 0.9,
  saturation: 1.05,
  contrast: 1.04,
  tint: "#ffffff",
  shadowTint: "#000000",
  vignette: 0.32,
  grain: 0.025,
  aberration: 0,
  flat: 0,
  fov: 62,
};

export function normalizePost(s = {}) {
  const e = { ...POST_DEFAULTS, ...s };
  if (s.bloom) {
    e.bloomStrength = s.bloom.strength ?? e.bloomStrength;
    e.bloomRadius = s.bloom.radius ?? e.bloomRadius;
    e.bloomThreshold = s.bloom.threshold ?? e.bloomThreshold;
  }
  if (s.grade) Object.assign(e, s.grade);
  e.tint = new THREE.Color(e.tint);
  e.shadowTint = new THREE.Color(e.shadowTint);
  return e;
}

const BLEND_KEYS = [
  "exposure",
  "bloomStrength",
  "bloomRadius",
  "bloomThreshold",
  "saturation",
  "contrast",
  "vignette",
  "grain",
  "aberration",
  "flat",
  "fov",
];

export function blendPost(s, e, a, t) {
  for (const r of BLEND_KEYS) t[r] = s[r] + (e[r] - s[r]) * a;
  t.tint.copy(s.tint).lerp(e.tint, a);
  t.shadowTint.copy(s.shadowTint).lerp(e.shadowTint, a);
  return t;
}

const VISOR_TO_INT = {
  off: 0,
  none: 0,
  nvg: 1,
  night: 1,
  nightvision: 1,
  thermal: 2,
  flir: 2,
  sonar: 3,
  scan: 3,
  heatmap: 4,
  heat: 4,
  inferno: 4,
  magma: 4,
};

const INT_TO_VISOR = ["off", "nvg", "thermal", "sonar", "heatmap"];

const FINAL_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1 },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uShadowTint: { value: new THREE.Color(0, 0, 0) },
    uVignette: { value: 0.3 },
    uGrain: { value: 0.02 },
    uAberration: { value: 0 },
    uTime: { value: 0 },
    uFade: { value: 1 },
    uFlat: { value: 0 },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uSgsrStrength: { value: 0 },
    uVisorMode: { value: 0 },
    uVisorPulse: { value: 0 },
    uAudioEnergy: { value: 0 },
    uTrauma: { value: 0 },
  },
  vertexShader:
    "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uExposure, uSaturation, uContrast, uVignette, uGrain, uAberration, uTime, uFade, uFlat;
    uniform vec3 uTint, uShadowTint;
    uniform vec2 uTexel;
    uniform float uSgsrStrength, uVisorMode, uVisorPulse, uAudioEnergy, uTrauma;
    varying vec2 vUv;

    vec3 RRTAndODTFit(vec3 v){ vec3 a=v*(v+.0245786)-.000090537; vec3 b=v*(.983729*v+.4329510)+.238081; return a/b; }
    vec3 aces(vec3 c){
      const mat3 inM=mat3(vec3(.59719,.07600,.02840),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777));
      const mat3 outM=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));
      c=inM*c; c=RRTAndODTFit(c); c=outM*c; return clamp(c,0.,1.);
    }
    vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
    float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

    // Qualcomm SGSR v1-inspired single-pass edge-directed spatial upscaling / sharpening with anti-ringing clamp
    vec3 applySgsrV1(vec2 uv, vec3 center, float strength) {
      vec3 n = texture2D(tDiffuse, uv + vec2(0.0, uTexel.y)).rgb;
      vec3 s = texture2D(tDiffuse, uv - vec2(0.0, uTexel.y)).rgb;
      vec3 e = texture2D(tDiffuse, uv + vec2(uTexel.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, uv - vec2(uTexel.x, 0.0)).rgb;
      float lc = luma(center);
      float ln = luma(n), ls = luma(s), le = luma(e), lw = luma(w);
      float gx = abs(le - lw);
      float gy = abs(ln - ls);
      // Directional weights favor sampling along edges rather than across them
      float wx = 1.0 / (1.0 + gx * 8.0);
      float wy = 1.0 / (1.0 + gy * 8.0);
      vec3 avg = ((e + w) * wx + (n + s) * wy) / max(0.001, 2.0 * (wx + wy));
      float minL = min(lc, min(min(ln, ls), min(le, lw)));
      float maxL = max(lc, max(max(ln, ls), max(le, lw)));
      float edgeContrast = clamp((maxL - minL) / max(maxL, 0.08), 0.0, 1.0);
      float adapt = (1.0 - edgeContrast * 0.45) * strength * 0.68;
      vec3 sharp = center + (center - avg) * adapt;
      vec3 lo = min(center, min(min(n, s), min(e, w)));
      vec3 hi = max(center, max(max(n, s), max(e, w)));
      return clamp(sharp, lo * 0.92, hi * 1.06);
    }

    vec3 ironbow(float t) {
      t = clamp(t, 0.0, 1.0);
      vec3 c0 = vec3(0.03, 0.02, 0.14);
      vec3 c1 = vec3(0.26, 0.05, 0.44);
      vec3 c2 = vec3(0.76, 0.11, 0.34);
      vec3 c3 = vec3(0.98, 0.56, 0.08);
      vec3 c4 = vec3(1.00, 0.98, 0.88);
      if (t < 0.25) return mix(c0, c1, t * 4.0);
      if (t < 0.50) return mix(c1, c2, (t - 0.25) * 4.0);
      if (t < 0.78) return mix(c2, c3, (t - 0.50) / 0.28);
      return mix(c3, c4, (t - 0.78) / 0.22);
    }

    vec3 inferno(float t) {
      t = clamp(t, 0.0, 1.0);
      vec3 c0 = vec3(0.001, 0.000, 0.014);
      vec3 c1 = vec3(0.160, 0.045, 0.340);
      vec3 c2 = vec3(0.490, 0.115, 0.415);
      vec3 c3 = vec3(0.835, 0.285, 0.250);
      vec3 c4 = vec3(0.980, 0.625, 0.115);
      vec3 c5 = vec3(0.988, 0.996, 0.650);
      if (t < 0.2) return mix(c0, c1, t * 5.0);
      if (t < 0.4) return mix(c1, c2, (t - 0.2) * 5.0);
      if (t < 0.6) return mix(c2, c3, (t - 0.4) * 5.0);
      if (t < 0.8) return mix(c3, c4, (t - 0.6) * 5.0);
      return mix(c4, c5, (t - 0.8) * 5.0);
    }

    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      float totalAb = uAberration + uTrauma * uTrauma * 0.022;
      vec3 rawCenter = texture2D(tDiffuse, vUv).rgb;
      float rawLum = luma(max(rawCenter, 0.0));
      vec3 col;
      if (totalAb > 0.0001) {
        vec2 o = c * r2 * totalAb;
        col = vec3(
          texture2D(tDiffuse, vUv + o).r,
          rawCenter.g,
          texture2D(tDiffuse, vUv - o).b
        );
      } else {
        col = rawCenter;
      }

      if (uSgsrStrength > 0.01) {
        col = applySgsrV1(vUv, col, uSgsrStrength);
      }

      col = max(col, 0.0) * uExposure * uTint;
      col = mix(aces(col / 0.6), clamp(col, 0.0, 1.0), uFlat);
      float l = luma(col);
      col = mix(vec3(l), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      col += uShadowTint * (1.0 - smoothstep(0.0, 0.6, l)) * 0.5;
      col *= mix(1.0, smoothstep(0.95, 0.15, r2 * 1.9), clamp(uVignette + uTrauma * 0.22, 0.0, 1.0));
      col = toSRGB(clamp(col, 0.0, 1.0));

      float grainNoise = hash(gl_FragCoord.xy + fract(uTime) * 311.7) - 0.5;
      col += grainNoise * uGrain;

      // Tactical Visor Modes (1: NVG, 2: Thermal FLIR, 3: 3D Sonar Pulse, 4: Thermal Heatmap)
      if (uVisorMode > 0.5) {
        float lum = luma(col);
        if (uVisorMode < 1.5) {
          // 1: Night Vision (NVG) with dual-tube binocular mask & phosphor scanlines
          float boosted = pow(clamp(lum * 2.25 + 0.06, 0.0, 1.0), 0.72);
          float scan = 0.92 + 0.08 * sin(gl_FragCoord.y * 1.85 + uTime * 10.0);
          vec3 nvg = vec3(boosted * 0.18, boosted * 1.08, boosted * 0.34) * scan;
          nvg += vec3(0.08, 0.28, 0.10) * grainNoise * (0.28 + uAudioEnergy * 0.15);
          // Dual-lens binocular vignette mask
          vec2 asp = vec2(1.77, 1.0);
          float dL = length((vUv - vec2(0.32, 0.5)) * asp);
          float dR = length((vUv - vec2(0.68, 0.5)) * asp);
          float bino = smoothstep(0.54, 0.44, min(dL, dR));
          col = nvg * mix(0.06, 1.0, bino);
        } else if (uVisorMode < 2.5) {
          // 2: Thermal / FLIR ironbow heat-map with linear-space gradient contour highlight
          vec3 rx = max(texture2D(tDiffuse, vUv + vec2(uTexel.x * 1.6, 0.0)).rgb, 0.0);
          vec3 ry = max(texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y * 1.6)).rgb, 0.0);
          float edge = clamp(abs(luma(rx) - rawLum) + abs(luma(ry) - rawLum), 0.0, 1.0);
          float heat = clamp(lum * 0.85 + edge * 0.9 + uAudioEnergy * 0.14 + sin(vUv.y * 120.0 - uTime * 6.0) * 0.015, 0.0, 1.0);
          col = ironbow(heat);
          // Subtle central FLIR crosshair brackets
          vec2 dc = abs(vUv - 0.5);
          float ret = (step(dc.x, 0.022) * step(0.008, dc.x) * step(dc.y, 0.0018))
                    + (step(dc.y, 0.032) * step(0.012, dc.y) * step(dc.x, 0.0012));
          col = mix(col, vec3(0.95, 1.0, 0.92), clamp(ret * 0.7, 0.0, 0.7));
        } else if (uVisorMode < 3.5) {
          // 3: 3D Sonar Pulse — Sobel architectural edge detection + expanding scan ring
          vec2 tx = uTexel * 1.5;
          float tl = luma(texture2D(tDiffuse, vUv + vec2(-tx.x,  tx.y)).rgb);
          float tm = luma(texture2D(tDiffuse, vUv + vec2(  0.0,  tx.y)).rgb);
          float tr = luma(texture2D(tDiffuse, vUv + vec2( tx.x,  tx.y)).rgb);
          float ml = luma(texture2D(tDiffuse, vUv + vec2(-tx.x,   0.0)).rgb);
          float mr = luma(texture2D(tDiffuse, vUv + vec2( tx.x,   0.0)).rgb);
          float bl = luma(texture2D(tDiffuse, vUv + vec2(-tx.x, -tx.y)).rgb);
          float bm = luma(texture2D(tDiffuse, vUv + vec2(  0.0, -tx.y)).rgb);
          float br = luma(texture2D(tDiffuse, vUv + vec2( tx.x, -tx.y)).rgb);
          float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
          float gy = -tl - 2.0 * tm - tr + bl + 2.0 * bm + br;
          float sobel = clamp(sqrt(gx * gx + gy * gy) * 2.2, 0.0, 1.0);
          float rad = length(c * vec2(1.6, 1.0));
          float ringPos = fract(uTime * 0.42 + uVisorPulse);
          float ring = smoothstep(0.09, 0.0, abs(rad - ringPos * 0.95)) * (0.65 + uAudioEnergy * 0.6);
          vec3 baseDark = vec3(0.01, 0.04, 0.07) + col * 0.16;
          vec3 wireCol = mix(vec3(0.10, 0.85, 0.78), vec3(0.98, 0.72, 0.25), ring);
          col = baseDark + wireCol * (sobel * (0.85 + ring * 1.45) + ring * 0.35);
        } else {
          // 4: Scientific Inferno/Magma Thermal Heatmap with animated iso-thermal contours & hotspots
          vec3 rx = max(texture2D(tDiffuse, vUv + vec2(uTexel.x * 1.4, 0.0)).rgb, 0.0);
          vec3 ry = max(texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y * 1.4)).rgb, 0.0);
          float edge = clamp(abs(luma(rx) - rawLum) + abs(luma(ry) - rawLum), 0.0, 1.0);
          float heat = clamp(lum * 0.95 + edge * 0.48 + uAudioEnergy * 0.08, 0.0, 1.0);
          vec3 heatCol = inferno(heat);
          float contourPhase = fract(heat * 10.0 - uTime * 0.18);
          float contourDist = min(contourPhase, 1.0 - contourPhase);
          float contourLine = 1.0 - smoothstep(0.014, 0.062, contourDist);
          vec3 contourTint = mix(vec3(0.94, 0.98, 1.0), vec3(0.24, 0.94, 1.0), step(0.65, heat));
          heatCol = mix(heatCol, contourTint, contourLine * 0.44);
          float hotMask = smoothstep(0.72, 0.98, heat);
          float hotSq = hotMask * hotMask;
          float hotPulse = 0.55 + sin(uTime * 6.5 + heat * 14.0) * 0.45;
          heatCol += vec3(1.0, 0.96, 0.72) * (hotSq * hotPulse * 0.48);
          float scan = 0.95 + sin(gl_FragCoord.y * 1.5 + uTime * 6.0) * 0.05;
          vec2 dc = abs(vUv - 0.5);
          float ret = (step(dc.x, 0.03) * step(0.01, dc.x) * step(dc.y, 0.0016))
                    + (step(dc.y, 0.04) * step(0.012, dc.y) * step(dc.x, 0.0012));
          vec3 finalHeat = clamp(heatCol * scan, 0.0, 1.0);
          col = mix(finalHeat, vec3(0.98, 1.0, 0.95), clamp(ret * 0.65, 0.0, 0.65));
        }
      }

      gl_FragColor = vec4(col * uFade, 1.0);
    }`,
};

const GUARD_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
  },
  vertexShader:
    "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `precision highp float;
    uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv;
    bool badf(float x){ return isnan(x) || isinf(x) || (floatBitsToUint(x) & 0x7fffffffu) > 0x476a6000u; }
    vec4 clean(vec2 uv){
      vec3 c = textureLod(tDiffuse, uv, 0.).rgb;
      bool bad = badf(c.r) || badf(c.g) || badf(c.b);
      return bad ? vec4(0.) : vec4(clamp(c, -400., 400.), 1.);
    }
    void main(){
      vec4 c = clean(vUv);
      if (c.a < .5) {
        float r = 1.; vec2 d = uTexel * .7, e = vec2(uTexel.x, -uTexel.y) * .7;
        for (int i = 0; i < 6; i++) {
          c = clean(vUv + vec2(uTexel.x, 0.) * r) + clean(vUv - vec2(uTexel.x, 0.) * r) + clean(vUv + vec2(0., uTexel.y) * r) + clean(vUv - vec2(0., uTexel.y) * r)
            + clean(vUv + d * r) + clean(vUv - d * r) + clean(vUv + e * r) + clean(vUv - e * r);
          if (c.a > .5) break;
          r *= 3.;
        }
        c.rgb = c.a > .5 ? c.rgb / c.a : vec3(0.);
      }
      float a = textureLod(tDiffuse, vUv, 0.).a;
      gl_FragColor = vec4(c.rgb, badf(a) ? 1. : clamp(a, 0., 1.));
    }`,
};

export class Post {
  constructor(renderer, w, h, dpr, samples = 4, type = THREE.HalfFloatType) {
    this.renderer = renderer;
    const rt = new THREE.WebGLRenderTarget(w * dpr, h * dpr, {
      type,
      samples,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.renderPass = new RenderPass(
      new THREE.Scene(),
      new THREE.PerspectiveCamera(),
    );
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.6, 0.9);
    // r187 UnrealBloomPass uses bilinear-merged KERNEL_PAIRS/gaussianWeights natively (PR #31528).
    this.final = new ShaderPass(FINAL_SHADER);
    this.guard = new ShaderPass(GUARD_SHADER);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.guard);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.final);

    const tx = 1 / Math.max(1, w * dpr);
    const ty = 1 / Math.max(1, h * dpr);
    this.guard.uniforms.uTexel.value.set(tx, ty);
    this.final.uniforms.uTexel.value.set(tx, ty);
    if (type !== THREE.HalfFloatType) this.bloom.enabled = false;

    this.visorMode = "off";
    this.sgsrEnabled = false;
    this.sgsrStrength = 0.82;
    this.sonarPulse = 0;
  }

  prewarm(rt, cam) {
    const renderer = this.renderer;
    const geo = this.final._fsQuad._mesh.geometry;
    const jobs = [];
    const bloom = this.bloom;
    const compile = (mat, toScreen) => {
      if (mat) {
        renderer.setRenderTarget(toScreen ? null : rt);
        try {
          jobs.push(renderer.compileAsync(new THREE.Mesh(geo, mat), cam));
        } catch {}
      }
    };
    try {
      compile(this.guard.material, false);
      if (bloom.enabled) {
        compile(bloom.materialHighPassFilter, false);
        for (const m of bloom.separableBlurMaterials || []) compile(m, false);
        compile(bloom.compositeMaterial, false);
        compile(bloom.blendMaterial, false);
      }
      compile(this.final.material, false);
      compile(this.final.material, true);
    } finally {
      renderer.setRenderTarget(null);
    }
    return Promise.allSettled(jobs);
  }

  get bloomTexture() {
    return this.bloom.enabled
      ? this.bloom.renderTargetsHorizontal[0].texture
      : null;
  }

  setSize(w, h, dpr) {
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    const tx = 1 / Math.max(1, w * dpr);
    const ty = 1 / Math.max(1, h * dpr);
    this.guard.uniforms.uTexel.value.set(tx, ty);
    this.final.uniforms.uTexel.value.set(tx, ty);
  }

  setSamples(samples) {
    for (const rt of [
      this.composer.renderTarget1,
      this.composer.renderTarget2,
    ]) {
      rt.samples = samples;
      rt.dispose();
    }
  }

  setStylePass(pass) {
    if (this.stylePass) this.composer.removePass(this.stylePass);
    this.stylePass = pass || null;
    if (pass) this.composer.addPass(pass);
  }

  setVisor(mode) {
    const key = String(mode || "off").toLowerCase();
    const idx = VISOR_TO_INT[key] ?? 0;
    this.visorMode = INT_TO_VISOR[idx];
    this.final.uniforms.uVisorMode.value = idx;
    if (idx === 3) this.sonarPulse = 0.01;
    return this.visorMode;
  }

  cycleVisor() {
    const cur = VISOR_TO_INT[this.visorMode] ?? 0;
    return this.setVisor(INT_TO_VISOR[(cur + 1) % INT_TO_VISOR.length]);
  }

  getVisor() {
    return this.visorMode;
  }

  triggerSonarPulse() {
    this.sonarPulse = (this.sonarPulse + 0.35) % 1;
    this.final.uniforms.uVisorPulse.value = this.sonarPulse;
  }

  setSgsr(enabled, strength = 0.82) {
    this.sgsrEnabled = !!enabled;
    if (Number.isFinite(strength)) {
      this.sgsrStrength = Math.max(0, Math.min(1.5, strength));
    }
    this.final.uniforms.uSgsrStrength.value = this.sgsrEnabled
      ? this.sgsrStrength
      : 0;
    return this.sgsrEnabled;
  }

  getSgsr() {
    return this.sgsrEnabled;
  }

  setTrauma(trauma) {
    this.final.uniforms.uTrauma.value = Math.max(0, Math.min(1, trauma || 0));
  }

  setAudioEnergy(energy) {
    this.final.uniforms.uAudioEnergy.value = Math.max(
      0,
      Math.min(1.5, energy || 0),
    );
  }

  render(scene, cam, cfg, time, fade = 1) {
    this.renderPass.scene = scene;
    this.renderPass.camera = cam;
    this.bloom.strength = cfg.bloomStrength;
    this.bloom.radius = cfg.bloomRadius;
    this.bloom.threshold = cfg.bloomThreshold;
    const u = this.final.uniforms;
    u.uExposure.value = cfg.exposure;
    u.uSaturation.value = cfg.saturation;
    u.uContrast.value = cfg.contrast;
    u.uTint.value.copy(cfg.tint);
    u.uShadowTint.value.copy(cfg.shadowTint);
    u.uVignette.value = cfg.vignette;
    u.uGrain.value = cfg.grain;
    u.uAberration.value = cfg.aberration;
    u.uFlat.value = cfg.flat || 0;
    u.uTime.value = time;
    u.uFade.value = fade;
    u.uVisorPulse.value = this.sonarPulse;
    u.uSgsrStrength.value = this.sgsrEnabled ? this.sgsrStrength : 0;
    this.composer.render();
  }
}
