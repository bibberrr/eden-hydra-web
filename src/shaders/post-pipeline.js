// Port of EDEN // HYDRA's VisualEffects post-processing pipeline (legacy class t5)
// to Three.js r187 RenderPipeline + TSL pass().
// Matches legacy L4439-4686 1-to-1 including screen shake, 4-tap highlight bloom,
// sun god-rays, underwater caustics, Qualcomm SGSR v1 sharpening, ACES filmic blend,
// color grading, vignette, lightning flash, preserveAlpha cutout, and tactical visors.

import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  uniform,
  pass,
  uv,
  screenCoordinate,
  sRGBTransferOETF,
  float,
  vec2,
  vec3,
  vec4,
  mix,
  clamp,
  step,
  smoothstep,
  fract,
  abs,
  min,
  max,
  pow,
  exp,
  sqrt,
  sin,
  cos,
  dot,
  length,
  select,
} from 'three/tsl';

const { RenderPipeline, Color, Vector2, PointLight } = THREE;

function makeUniformShim(uNode) {
  const shim = {};
  Object.defineProperty(shim, 'value', {
    configurable: true,
    enumerable: true,
    get() {
      return uNode.value;
    },
    set(v) {
      uNode.value = v;
    },
  });
  return shim;
}

const edenAcesFilmic = Fn(([x]) => {
  const num = x.mul(x.mul(2.51).add(0.03));
  const den = x.mul(x.mul(2.43).add(0.59)).add(0.14);
  return clamp(num.div(den), float(0.0), float(1.0));
});

const edenLuma = Fn(([c]) => {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
});

const edenHash = Fn(([p]) => {
  const p3 = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
  p3.addAssign(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)));
  return fract(p3.x.add(p3.y).mul(p3.z));
});

const adjustSaturation = Fn(([color, sat]) => {
  const gray = dot(color, vec3(0.299, 0.587, 0.114));
  return mix(vec3(gray), color, sat);
});

const edenIronbow = Fn(([tIn]) => {
  const t = clamp(tIn, float(0.0), float(1.0)).toVar();
  const c0 = vec3(0.03, 0.02, 0.14);
  const c1 = vec3(0.26, 0.05, 0.44);
  const c2 = vec3(0.76, 0.11, 0.34);
  const c3 = vec3(0.98, 0.56, 0.08);
  const c4 = vec3(1.0, 0.98, 0.88);
  const out = mix(c3, c4, t.sub(0.78).div(0.22)).toVar();
  If(t.lessThan(0.25), () => {
    out.assign(mix(c0, c1, t.mul(4.0)));
  })
    .ElseIf(t.lessThan(0.5), () => {
      out.assign(mix(c1, c2, t.sub(0.25).mul(4.0)));
    })
    .ElseIf(t.lessThan(0.78), () => {
      out.assign(mix(c2, c3, t.sub(0.5).div(0.28)));
    });
  return out;
});

const edenInferno = Fn(([tIn]) => {
  const t = clamp(tIn, float(0.0), float(1.0)).toVar();
  const c0 = vec3(0.001, 0.000, 0.014);
  const c1 = vec3(0.160, 0.045, 0.340);
  const c2 = vec3(0.490, 0.115, 0.415);
  const c3 = vec3(0.835, 0.285, 0.250);
  const c4 = vec3(0.980, 0.625, 0.115);
  const c5 = vec3(0.988, 0.996, 0.650);
  const out = mix(c4, c5, t.sub(0.8).mul(5.0)).toVar();
  If(t.lessThan(0.2), () => {
    out.assign(mix(c0, c1, t.mul(5.0)));
  })
    .ElseIf(t.lessThan(0.4), () => {
      out.assign(mix(c1, c2, t.sub(0.2).mul(5.0)));
    })
    .ElseIf(t.lessThan(0.6), () => {
      out.assign(mix(c2, c3, t.sub(0.4).mul(5.0)));
    })
    .ElseIf(t.lessThan(0.8), () => {
      out.assign(mix(c3, c4, t.sub(0.6).mul(5.0)));
    });
  return out;
});

const sanitizeColor = Fn(([c]) => {
  const r = select(c.r.greaterThanEqual(0.0).and(c.r.lessThanEqual(65504.0)), c.r, float(0.0));
  const g = select(c.g.greaterThanEqual(0.0).and(c.g.lessThanEqual(65504.0)), c.g, float(0.0));
  const b = select(c.b.greaterThanEqual(0.0).and(c.b.lessThanEqual(65504.0)), c.b, float(0.0));
  return vec3(r, g, b);
});

export class VisualEffects {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    this.renderPipeline = null;
    this.scenePass = null;
    this.composer = null;
    this.colorGradingPass = null;
    this.screenShakePass = null;
    this.bloomPass = null;

    this._bloomEnabled = true;
    this._bloomStrength = 0.5;
    this._nodes = null;

    this.shakeIntensity = 0;
    this.shakeDuration = 0;
    this.shakeDecay = 5;
    this.shakeTime = 0;

    this.vignetteIntensity = 0;
    this.vignetteTargetIntensity = 0;
    this.vignetteTransitionSpeed = 2;

    this.colorGradingPresets = {
      normal: { brightness: 0, contrast: 1, saturation: 1, tint: new Color(1, 1, 1) },
      dawn: { brightness: 0.02, contrast: 1.1, saturation: 1.1, tint: new Color(1.1, 0.95, 0.85) },
      day: { brightness: 0.05, contrast: 1.05, saturation: 1.05, tint: new Color(1, 1, 1) },
      sunset: { brightness: 0.03, contrast: 1.15, saturation: 1.2, tint: new Color(1.2, 0.9, 0.7) },
      dusk: { brightness: -0.02, contrast: 1.1, saturation: 0.9, tint: new Color(0.9, 0.85, 1) },
      night: { brightness: -0.1, contrast: 1.2, saturation: 0.7, tint: new Color(0.7, 0.8, 1.1) },
      storm: { brightness: -0.15, contrast: 1.3, saturation: 0.6, tint: new Color(0.8, 0.85, 1) },
      combat: { brightness: 0.05, contrast: 1.2, saturation: 1.3, tint: new Color(1.1, 0.9, 0.9) },
    };

    this.currentGrading = {
      ...this.colorGradingPresets.normal,
      tint: this.colorGradingPresets.normal.tint.clone(),
    };
    this.targetGrading = {
      ...this.colorGradingPresets.normal,
      tint: this.colorGradingPresets.normal.tint.clone(),
    };
    this.gradingTransitionSpeed = 1;

    this.campfireLights = new Map();
    this.flashEffects = [];
    this._lightningTimers = new Set();
    this.aoEnabled = true;
    this.initialized = false;
    this.preserveAlpha = false;

    this.visorMode = 'off';
    this.sgsrEnabled = false;
    this.sgsrStrength = 0.85;
    this.visorPulse = 0;
    this.audioEnergy = 0;
    this._fxTime = 0;
    this.godRayStrength = 0;
    this.sunScreenX = 0.5;
    this.sunScreenY = 0.5;
    this.underwaterAmt = 0;
    this.surfaceBlend = 0;
    this.acesStrength = 0.72;
    this.fastPath = false;
  }

  get bloomEnabled() {
    return this._bloomEnabled;
  }
  set bloomEnabled(v) {
    this._bloomEnabled = !!v;
    if (this.bloomPass) this.bloomPass.enabled = this._bloomEnabled;
    if (this._nodes) {
      this._nodes.bloomStrength.value = this._bloomEnabled ? Math.max(0, this._bloomStrength) : 0;
    }
  }

  get bloomStrength() {
    return this._bloomStrength;
  }
  set bloomStrength(v) {
    this._bloomStrength = Number.isFinite(v) ? Math.max(0, v) : 0;
    this._bloomEnabled = this._bloomStrength > 0.01;
    if (this.bloomPass) {
      this.bloomPass._strength = this._bloomStrength;
      this.bloomPass.enabled = this._bloomEnabled;
    }
    if (this._nodes) {
      this._nodes.bloomStrength.value = this._bloomEnabled ? this._bloomStrength : 0;
    }
  }

  init() {
    const w = Math.max(320, Math.round(typeof window !== 'undefined' ? window.innerWidth : 1280));
    const h = Math.max(180, Math.round(typeof window !== 'undefined' ? window.innerHeight : 720));
    const pr =
      this.renderer && typeof this.renderer.getPixelRatio === 'function'
        ? Math.max(0.1, this.renderer.getPixelRatio() || 1)
        : typeof window !== 'undefined' && window.devicePixelRatio > 0
          ? window.devicePixelRatio
          : 1;

    const uBrightness = uniform(0);
    const uContrast = uniform(1);
    const uSaturation = uniform(1);
    const uTint = uniform(new Color(1, 1, 1));
    const uVignetteIntensity = uniform(0);
    const uVignetteRadius = uniform(0.8);
    const uVignetteSoftness = uniform(0.5);
    const uPreserveAlpha = uniform(0);
    const uBloomStrength = uniform(this._bloomEnabled ? this._bloomStrength : 0);
    const uTexelSize = uniform(new Vector2(1 / (w * pr), 1 / (h * pr)));
    const uTime = uniform(0);
    const uSgsrStrength = uniform(0);
    const uVisorMode = uniform(0);
    const uVisorPulse = uniform(0);
    const uAudioEnergy = uniform(0);
    const uSunScreenPos = uniform(new Vector2(0.5, 0.5));
    const uGodRayStrength = uniform(0);
    const uUnderwaterAmt = uniform(0);
    const uSurfaceBlend = uniform(0);
    const uAcesStrength = uniform(0.72);

    const uShakeOffsetX = uniform(0);
    const uShakeOffsetY = uniform(0);
    const uShakeIntensity = uniform(0);
    const uFastPath = uniform(this.fastPath ? 1 : 0);

    this._nodes = {
      brightness: uBrightness,
      contrast: uContrast,
      saturation: uSaturation,
      tint: uTint,
      vignetteIntensity: uVignetteIntensity,
      vignetteRadius: uVignetteRadius,
      vignetteSoftness: uVignetteSoftness,
      preserveAlpha: uPreserveAlpha,
      bloomStrength: uBloomStrength,
      texelSize: uTexelSize,
      time: uTime,
      sgsrStrength: uSgsrStrength,
      visorMode: uVisorMode,
      visorPulse: uVisorPulse,
      audioEnergy: uAudioEnergy,
      sunScreenPos: uSunScreenPos,
      godRayStrength: uGodRayStrength,
      underwaterAmt: uUnderwaterAmt,
      surfaceBlend: uSurfaceBlend,
      acesStrength: uAcesStrength,
      shakeOffsetX: uShakeOffsetX,
      shakeOffsetY: uShakeOffsetY,
      shakeIntensity: uShakeIntensity,
      fastPath: uFastPath,
    };

    const scenePass = pass(this.scene, this.camera);
    const sceneColorTex = scenePass.getTextureNode('output');

    const sampleScene = (sUv) => sceneColorTex.sample(clamp(sUv, float(0.0), float(1.0))).level(0);

    const softBloomSample = Fn(([sUv]) => {
      const c = sanitizeColor(sampleScene(sUv).rgb);
      const l = max(c.r, max(c.g, c.b));
      const mask = smoothstep(float(0.72), float(1.1), l);
      const rolloff = float(1.0).div(float(1.0).add(max(float(0.0), l.sub(1.0)).mul(0.38)));
      return c.mul(mask.mul(rolloff));
    });

    const outputNode = Fn(() => {
      const baseUv = uv().toVar();
      const fullPath = uFastPath.lessThan(0.5);

      // Screen-shake UV offset
      const shakeUv = clamp(
        baseUv.add(vec2(uShakeOffsetX, uShakeOffsetY).mul(uShakeIntensity)),
        float(0.0),
        float(1.0),
      ).toVar();

      // Underwater refraction ripple warp
      const sampleUv = shakeUv.toVar();
      const notCutout = uPreserveAlpha.lessThanEqual(0.5);
      If(fullPath.and(uUnderwaterAmt.greaterThan(0.01)).and(notCutout), () => {
        const wOff = vec2(
          sin(baseUv.y.mul(26.0).add(uTime.mul(3.1))).mul(0.0038),
          cos(baseUv.x.mul(22.0).add(uTime.mul(2.5))).mul(0.0032),
        ).mul(uUnderwaterAmt);
        sampleUv.assign(clamp(shakeUv.add(wOff), float(0.002), float(0.998)));
      });

      const texel = sampleScene(sampleUv).toVar();
      const rawCenter = sanitizeColor(texel.rgb).toVar();
      const color = rawCenter.toVar();
      const baseAlpha = select(
        texel.a.greaterThanEqual(0.0).and(texel.a.lessThanEqual(1.0)),
        texel.a,
        float(1.0),
      ).toVar();

      // Lightweight single-pass 4-tap diagonal soft highlight bloom
      If(fullPath.and(uBloomStrength.greaterThan(0.02)), () => {
        const o = uTexelSize.mul(3.5);
        const b = softBloomSample(sampleUv.add(vec2(o.x, o.y)))
          .add(softBloomSample(sampleUv.add(vec2(o.x.negate(), o.y))))
          .add(softBloomSample(sampleUv.add(vec2(o.x, o.y.negate()))))
          .add(softBloomSample(sampleUv.add(vec2(o.x.negate(), o.y.negate()))))
          .mul(0.25);
        color.addAssign(b.mul(uBloomStrength.mul(0.42)));
      });

      const maxRaw = max(color.r, max(color.g, color.b));
      const haloAlpha = smoothstep(float(0.014), float(0.36), maxRaw).mul(0.86);
      const outAlpha = select(
        uPreserveAlpha.greaterThan(0.5),
        clamp(max(baseAlpha, haloAlpha), float(0.0), float(1.0)),
        float(1.0),
      );

      // Color grading: brightness, contrast, saturation, tint
      const graded = color.add(uBrightness).toVar();
      graded.assign(graded.sub(0.5).mul(uContrast).add(0.5));
      graded.assign(adjustSaturation(graded, uSaturation));
      graded.assign(max(graded.mul(uTint), vec3(0.0)));

      // Vignette (opaque mode) or straight-alpha halo un-premultiply (Hydra cutout mode)
      If(notCutout, () => {
        const centeredUv = baseUv.sub(0.5);
        const dist = length(centeredUv);
        const vigInner = uVignetteRadius.sub(uVignetteSoftness);
        const vig = float(1.0).sub(smoothstep(vigInner, uVignetteRadius, dist));
        const vigMix = mix(float(1.0), vig, uVignetteIntensity);
        graded.mulAssign(vigMix);
      }).Else(() => {
        const haloUnpremul = clamp(
          color.div(max(outAlpha, float(0.18))).mul(uTint),
          float(0.0),
          float(1.0),
        );
        graded.assign(mix(haloUnpremul, graded, smoothstep(float(0.05), float(0.92), baseAlpha)));
        graded.assign(mix(vec3(0.0), graded, smoothstep(float(0.0), float(0.04), outAlpha)));
      });

      // Screen-space radial crepuscular sun god-rays (convert bottom-up NDC uvY to top-down screen UV)
      If(
        fullPath
          .and(uGodRayStrength.greaterThan(0.01))
          .and(notCutout)
          .and(uVisorMode.lessThan(0.5)),
        () => {
          const sunUv = vec2(uSunScreenPos.x, float(1.0).sub(uSunScreenPos.y));
          const delta = sampleUv.sub(sunUv).mul(0.085).toVar();
          const rUv = sampleUv.toVar();
          const decay = float(1.0).toVar();
          const shaft = vec3(0.0).toVar();
          Loop(8, () => {
            rUv.subAssign(delta);
            const sCol = min(
              sanitizeColor(sampleScene(clamp(rUv, float(0.002), float(0.998))).rgb),
              vec3(2.5),
            );
            const sLum = edenLuma(sCol);
            const mask = smoothstep(float(0.62), float(1.05), sLum);
            shaft.addAssign(sCol.mul(mask).mul(decay));
            decay.mulAssign(0.84);
          });
          const sunDist = length(sampleUv.sub(sunUv));
          const sunFall = exp(sunDist.mul(-2.15));
          graded.addAssign(
            shaft
              .mul(float(0.045).mul(uGodRayStrength).mul(float(0.45).add(sunFall.mul(0.55))))
              .mul(vec3(1.06, 0.95, 0.78)),
          );
        },
      );

      // Underwater caustics & turquoise depth scatter
      If(fullPath.and(uUnderwaterAmt.greaterThan(0.01)).and(notCutout), () => {
        const uwY = float(1.0).sub(sampleUv.y);
        const c1 = sin(
          sampleUv.x.mul(34.0).add(uTime.mul(2.3)).add(sin(uwY.mul(19.0).sub(uTime.mul(1.4)))),
        );
        const c2 = cos(
          uwY.mul(28.0).sub(uTime.mul(1.9)).add(sin(sampleUv.x.mul(23.0).add(uTime.mul(1.7)))),
        );
        const caust = pow(
          max(float(0.0001), clamp(float(0.5).add(c1.mul(c2).mul(0.5)), float(0.0), float(1.0))),
          float(4.0),
        ).mul(smoothstep(float(0.12), float(0.95), uwY));
        const uwTint = vec3(0.06, 0.42, 0.54);
        graded.assign(
          mix(
            graded,
            graded.mul(vec3(0.55, 0.92, 1.04)).add(uwTint.mul(0.24)),
            uUnderwaterAmt.mul(0.72),
          ),
        );
        graded.addAssign(vec3(0.32, 0.88, 0.96).mul(caust).mul(uUnderwaterAmt).mul(0.24));
      });

      // ACES Filmic tone mapping blend (Orbit <-> Walk) with adaptive peak protection
      // so explosions, lava, and sun glints retain hue gradients without dimming bioluminescence.
      If(uAcesStrength.greaterThan(0.01).and(notCutout), () => {
        const hdr = max(graded, vec3(0.0));
        const filmic = edenAcesFilmic(hdr.mul(1.12));
        const amt = clamp(
          uAcesStrength.mul(mix(float(0.28), float(0.78), uSurfaceBlend)),
          float(0.0),
          float(0.88),
        );
        const peak = max(hdr.r, max(hdr.g, hdr.b));
        const peakBoost = smoothstep(float(0.95), float(2.2), peak)
          .mul(float(1.0).sub(amt))
          .mul(0.75);
        graded.assign(mix(hdr, filmic, clamp(amt.add(peakBoost), float(0.0), float(0.96))));
      });

      // Qualcomm SGSR v1 edge-directed spatial sharpening with anti-ringing clamp
      // Computed on the linear source neighborhood so tone-mapped luminance never shifts.
      If(uSgsrStrength.greaterThan(0.01).and(notCutout), () => {
        const n = sanitizeColor(sampleScene(sampleUv.add(vec2(float(0.0), uTexelSize.y))).rgb);
        const s = sanitizeColor(sampleScene(sampleUv.sub(vec2(float(0.0), uTexelSize.y))).rgb);
        const e = sanitizeColor(sampleScene(sampleUv.add(vec2(uTexelSize.x, float(0.0)))).rgb);
        const wt = sanitizeColor(sampleScene(sampleUv.sub(vec2(uTexelSize.x, float(0.0)))).rgb);
        const lc = edenLuma(rawCenter);
        const ln = edenLuma(n);
        const ls = edenLuma(s);
        const le = edenLuma(e);
        const lw = edenLuma(wt);
        const wx = float(1.0).div(float(1.0).add(abs(le.sub(lw)).mul(8.0)));
        const wy = float(1.0).div(float(1.0).add(abs(ln.sub(ls)).mul(8.0)));
        const avg = e
          .add(wt)
          .mul(wx)
          .add(n.add(s).mul(wy))
          .div(max(float(0.001), float(2.0).mul(wx.add(wy))));
        const minL = min(lc, min(min(ln, ls), min(le, lw)));
        const maxL = max(lc, max(max(ln, ls), max(le, lw)));
        const edgeC = clamp(maxL.sub(minL).div(max(maxL, float(0.08))), float(0.0), float(1.0));
        const sharpGain = float(1.0).sub(edgeC.mul(0.45)).mul(uSgsrStrength).mul(0.68);
        const sharp = graded.add(rawCenter.sub(avg).mul(sharpGain));
        const lo = min(graded, graded.mul(0.92));
        const hi = max(graded, graded.mul(1.06));
        graded.assign(clamp(sharp, lo, hi));
      });

      // Convert graded linear HDR output to display sRGB once (outputColorTransform = false
      // avoids double tone-mapping or double sRGB encoding).
      graded.assign(sRGBTransferOETF(clamp(graded, float(0.0), float(1.0))));

      // Tactical Visor Modes (1: NVG, 2: Thermal FLIR, 3: 3D Bio-Sonar Pulse, 4: Thermal Heatmap)
      If(uVisorMode.greaterThan(0.5).and(notCutout), () => {
        const lum = edenLuma(graded).toVar();
        const rawLum = edenLuma(rawCenter).toVar();
        const fragCoord = screenCoordinate.xy;
        const gr = edenHash(fragCoord.add(fract(uTime).mul(311.7))).sub(0.5);

        If(uVisorMode.lessThan(1.5), () => {
          const boosted = pow(clamp(lum.mul(2.25).add(0.06), float(0.0001), float(1.0)), float(0.72));
          const scan = float(0.92).add(sin(fragCoord.y.mul(1.85).add(uTime.mul(10.0))).mul(0.08));
          const nvg = vec3(boosted.mul(0.18), boosted.mul(1.08), boosted.mul(0.34))
            .mul(scan)
            .add(vec3(0.08, 0.28, 0.1).mul(gr).mul(float(0.28).add(uAudioEnergy.mul(0.15))));
          const asp = vec2(1.77, 1.0);
          const bino = float(1.0).sub(
            smoothstep(
              float(0.44),
              float(0.54),
              min(
                length(baseUv.sub(vec2(0.32, 0.5)).mul(asp)),
                length(baseUv.sub(vec2(0.68, 0.5)).mul(asp)),
              ),
            ),
          );
          graded.assign(nvg.mul(mix(float(0.06), float(1.0), bino)));
        })
          .ElseIf(uVisorMode.lessThan(2.5), () => {
            const rx = sampleScene(sampleUv.add(vec2(uTexelSize.x.mul(1.6), float(0.0)))).rgb;
            const ry = sampleScene(sampleUv.add(vec2(float(0.0), uTexelSize.y.mul(1.6)))).rgb;
            const edge = clamp(
              abs(edenLuma(sanitizeColor(rx)).sub(rawLum)).add(
                abs(edenLuma(sanitizeColor(ry)).sub(rawLum)),
              ),
              float(0.0),
              float(1.0),
            );
            const flir = edenIronbow(
              clamp(lum.mul(0.85).add(edge.mul(0.9)).add(uAudioEnergy.mul(0.14)), float(0.0), float(1.0)),
            ).toVar();
            const dc = abs(baseUv.sub(0.5));
            const ret = step(dc.x, float(0.022))
              .mul(step(float(0.008), dc.x))
              .mul(step(dc.y, float(0.0018)))
              .add(
                step(dc.y, float(0.032))
                  .mul(step(float(0.012), dc.y))
                  .mul(step(dc.x, float(0.0012))),
              );
            graded.assign(mix(flir, vec3(0.95, 1.0, 0.92), clamp(ret.mul(0.7), float(0.0), float(0.7))));
          })
          .ElseIf(uVisorMode.lessThan(3.5), () => {
            const tx = uTexelSize.mul(1.5);
            const sampleLum = (ox, oy) =>
              edenLuma(sanitizeColor(sampleScene(sampleUv.add(vec2(ox, oy))).rgb));
            const tl = sampleLum(tx.x.negate(), tx.y);
            const tm = sampleLum(float(0.0), tx.y);
            const tr = sampleLum(tx.x, tx.y);
            const ml = sampleLum(tx.x.negate(), float(0.0));
            const mr = sampleLum(tx.x, float(0.0));
            const bl = sampleLum(tx.x.negate(), tx.y.negate());
            const bm = sampleLum(float(0.0), tx.y.negate());
            const br = sampleLum(tx.x, tx.y.negate());
            const gx = tl.negate().sub(ml.mul(2.0)).sub(bl).add(tr).add(mr.mul(2.0)).add(br);
            const gy = tl.negate().sub(tm.mul(2.0)).sub(tr).add(bl).add(bm.mul(2.0)).add(br);
            const sobel = clamp(sqrt(gx.mul(gx).add(gy.mul(gy))).mul(2.2), float(0.0), float(1.0));
            const rad = length(baseUv.sub(0.5).mul(vec2(1.6, 1.0)));
            const ringPos = fract(uTime.mul(0.42).add(uVisorPulse));
            const ring = float(1.0).sub(smoothstep(float(0.0), float(0.09), abs(rad.sub(ringPos.mul(0.95))))).mul(
              float(0.65).add(uAudioEnergy.mul(0.6)),
            );
            const pulseCol = mix(vec3(0.1, 0.85, 0.78), vec3(0.98, 0.72, 0.25), ring);
            graded.assign(
              vec3(0.01, 0.04, 0.07)
                .add(graded.mul(0.16))
                .add(pulseCol.mul(sobel.mul(float(0.85).add(ring.mul(1.45))).add(ring.mul(0.35)))),
            );
          })
          .Else(() => {
            // Mode 4: Scientific Inferno/Magma Thermal Heatmap with animated iso-thermal contours
            // and pulsing hotspot highlights (pure TSL, zero pow()).
            const rx = sampleScene(sampleUv.add(vec2(uTexelSize.x.mul(1.4), float(0.0)))).rgb;
            const ry = sampleScene(sampleUv.add(vec2(float(0.0), uTexelSize.y.mul(1.4)))).rgb;
            const edge = clamp(
              abs(edenLuma(sanitizeColor(rx)).sub(rawLum)).add(
                abs(edenLuma(sanitizeColor(ry)).sub(rawLum)),
              ),
              float(0.0),
              float(1.0),
            );
            const heat = clamp(
              lum.mul(0.95).add(edge.mul(0.48)).add(uAudioEnergy.mul(0.08)),
              float(0.0),
              float(1.0),
            ).toVar();
            const heatCol = edenInferno(heat).toVar();

            // Animated iso-thermal contour bands via fract(heat * 10.0)
            const contourPhase = fract(heat.mul(10.0).sub(uTime.mul(0.18)));
            const contourDist = min(contourPhase, float(1.0).sub(contourPhase));
            const contourLine = float(1.0).sub(smoothstep(float(0.014), float(0.062), contourDist));
            const contourTint = mix(vec3(0.94, 0.98, 1.0), vec3(0.24, 0.94, 1.0), step(float(0.65), heat));
            heatCol.assign(mix(heatCol, contourTint, contourLine.mul(0.44)));

            // Pulsing hotspot highlights (t*t avoids unguarded pow())
            const hotMask = smoothstep(float(0.72), float(0.98), heat);
            const hotSq = hotMask.mul(hotMask);
            const hotPulse = float(0.55).add(sin(uTime.mul(6.5).add(heat.mul(14.0))).mul(0.45));
            heatCol.addAssign(vec3(1.0, 0.96, 0.72).mul(hotSq.mul(hotPulse).mul(0.48)));

            // Subtle scanline + precision crosshair reticle
            const scan = float(0.95).add(sin(fragCoord.y.mul(1.5).add(uTime.mul(6.0))).mul(0.05));
            const dc = abs(baseUv.sub(0.5));
            const ret = step(dc.x, float(0.03))
              .mul(step(float(0.01), dc.x))
              .mul(step(dc.y, float(0.0016)))
              .add(
                step(dc.y, float(0.04))
                  .mul(step(float(0.012), dc.y))
                  .mul(step(dc.x, float(0.0012))),
              );
            const finalHeat = clamp(heatCol.mul(scan), float(0.0), float(1.0));
            graded.assign(mix(finalHeat, vec3(0.98, 1.0, 0.95), clamp(ret.mul(0.65), float(0.0), float(0.65))));
          });
      });

      return vec4(graded, outAlpha);
    })();

    const pipeline = new RenderPipeline(this.renderer, outputNode);
    pipeline.outputColorTransform = false;

    this.scenePass = scenePass;
    this.renderPipeline = pipeline;
    this.composer = pipeline;

    // External uniform shims preserving exact legacy Pass interface
    this.colorGradingPass = {
      enabled: true,
      uniforms: {
        tDiffuse: { value: null },
        brightness: makeUniformShim(uBrightness),
        contrast: makeUniformShim(uContrast),
        saturation: makeUniformShim(uSaturation),
        tint: makeUniformShim(uTint),
        vignetteIntensity: makeUniformShim(uVignetteIntensity),
        vignetteRadius: makeUniformShim(uVignetteRadius),
        vignetteSoftness: makeUniformShim(uVignetteSoftness),
        preserveAlpha: makeUniformShim(uPreserveAlpha),
        bloomStrength: makeUniformShim(uBloomStrength),
        texelSize: makeUniformShim(uTexelSize),
        time: makeUniformShim(uTime),
        sgsrStrength: makeUniformShim(uSgsrStrength),
        visorMode: makeUniformShim(uVisorMode),
        visorPulse: makeUniformShim(uVisorPulse),
        audioEnergy: makeUniformShim(uAudioEnergy),
        sunScreenPos: makeUniformShim(uSunScreenPos),
        godRayStrength: makeUniformShim(uGodRayStrength),
        underwaterAmt: makeUniformShim(uUnderwaterAmt),
        surfaceBlend: makeUniformShim(uSurfaceBlend),
        acesStrength: makeUniformShim(uAcesStrength),
        fastPath: makeUniformShim(uFastPath),
      },
    };

    this.screenShakePass = {
      enabled: false,
      uniforms: {
        offsetX: makeUniformShim(uShakeOffsetX),
        offsetY: makeUniformShim(uShakeOffsetY),
        intensity: makeUniformShim(uShakeIntensity),
      },
    };

    const self = this;
    this.bloomPass = {
      _strength: this._bloomStrength,
      enabled: this._bloomEnabled,
      get strength() {
        return this._strength;
      },
      set strength(v) {
        this._strength = v;
        self._bloomStrength = v;
        uBloomStrength.value = this.enabled ? Math.max(0, v) : 0;
      },
      setSize() {},
    };

    this.initialized = true;
    console.log('[VisualEffects] WebGPU TSL RenderPipeline initialized');
  }

  setPreserveAlpha(enabled) {
    this.preserveAlpha = !!enabled;
    if (this._nodes) {
      this._nodes.preserveAlpha.value = this.preserveAlpha ? 1 : 0;
    }
  }

  setFastPath(enabled) {
    this.fastPath = !!enabled;
    if (this._nodes) {
      this._nodes.fastPath.value = this.fastPath ? 1 : 0;
    }
    return this.fastPath;
  }

  triggerScreenShake(intensity = 1, duration = 0.5) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(this.shakeDuration, duration);
    this.shakeTime = 0;
  }

  triggerLightningFlash() {
    this.flashEffects.push({
      intensity: 1,
      duration: 0.3,
      elapsed: 0,
      color: new Color(0.9, 0.95, 1),
    });
    const tid = setTimeout(() => {
      this._lightningTimers.delete(tid);
      if (!this.initialized) return;
      this.triggerScreenShake(0.3, 0.2);
    }, 100 + Math.random() * 200);
    this._lightningTimers.add(tid);
  }

  setVignetteIntensity(intensity, immediate = false) {
    this.vignetteTargetIntensity = Math.max(0, Math.min(1, intensity));
    if (immediate) {
      this.vignetteIntensity = this.vignetteTargetIntensity;
    }
  }

  setColorGrading(presetName, lerpSpeed = 1) {
    const preset = this.colorGradingPresets[presetName];
    if (!preset) return;
    this.targetGrading = {
      brightness: preset.brightness,
      contrast: preset.contrast,
      saturation: preset.saturation,
      tint: preset.tint.clone(),
    };
    this.gradingTransitionSpeed = lerpSpeed;
  }

  setCustomGrading(brightness, contrast, saturation, tint) {
    this.targetGrading = {
      brightness: brightness !== undefined ? brightness : this.targetGrading.brightness,
      contrast: contrast !== undefined ? contrast : this.targetGrading.contrast,
      saturation: saturation !== undefined ? saturation : this.targetGrading.saturation,
      tint: tint !== undefined ? tint.clone() : this.targetGrading.tint,
    };
  }

  addCampfireGlow(id, pos, intensity = 1) {
    if (this.campfireLights.has(id)) {
      const existing = this.campfireLights.get(id);
      existing.position.copy(pos);
      existing.intensity = intensity * 2;
      return;
    }
    const light = new PointLight(0xff6600, intensity * 2, 15, 2);
    light.position.copy(pos);
    light.castShadow = false;
    light.userData.flickerPhase = Math.random() * Math.PI * 2;
    light.userData.baseIntensity = intensity * 2;
    this.scene.add(light);
    this.campfireLights.set(id, light);
  }

  removeCampfireGlow(id) {
    if (this.campfireLights.has(id)) {
      const light = this.campfireLights.get(id);
      this.scene.remove(light);
      this.campfireLights.delete(id);
    }
  }

  setBloomStrength(v) {
    this._bloomStrength = Number.isFinite(v) ? Math.max(0, v) : 0;
    this._bloomEnabled = this._bloomStrength > 0.01;
    if (this.bloomPass) {
      this.bloomPass.enabled = this._bloomEnabled;
      this.bloomPass.strength = this._bloomStrength;
    } else if (this._nodes) {
      this._nodes.bloomStrength.value = this._bloomEnabled ? this._bloomStrength : 0;
    }
  }

  update(dtMs) {
    if (!this.initialized) return;
    const dt = (Number.isFinite(dtMs) ? dtMs : 16.67) / 1000;
    this.updateScreenShake(dt);
    this.updateVignette(dt);
    this.updateColorGrading(dt);
    this.updateFlashEffects(dt);
    this.updateCampfireLights(dt);
    this.applyEffects(dt);
  }

  updateScreenShake(dt) {
    if (!this.screenShakePass) return;
    if (this.shakeDuration > 0) {
      this.shakeTime += dt;
      const t = Math.max(0, 1 - this.shakeTime / this.shakeDuration);
      const intensity = this.shakeIntensity * t * t;
      const ox = (Math.random() - 0.5) * 2 * intensity * 0.02;
      const oy = (Math.random() - 0.5) * 2 * intensity * 0.02;
      this.screenShakePass.uniforms.offsetX.value = ox;
      this.screenShakePass.uniforms.offsetY.value = oy;
      this.screenShakePass.uniforms.intensity.value = intensity;
      this.screenShakePass.enabled = intensity > 5e-4;
      if (this.shakeTime >= this.shakeDuration) {
        this.shakeDuration = 0;
        this.shakeIntensity = 0;
        this.screenShakePass.uniforms.intensity.value = 0;
        this.screenShakePass.enabled = false;
      }
    } else if (this.screenShakePass.enabled) {
      this.screenShakePass.uniforms.intensity.value = 0;
      this.screenShakePass.enabled = false;
    }
  }

  updateVignette(dt) {
    const diff = this.vignetteTargetIntensity - this.vignetteIntensity;
    this.vignetteIntensity += diff * Math.min(1, dt * this.vignetteTransitionSpeed * 3);
  }

  updateColorGrading(dt) {
    const k = Math.min(1, dt * this.gradingTransitionSpeed);
    this.currentGrading.brightness +=
      (this.targetGrading.brightness - this.currentGrading.brightness) * k;
    this.currentGrading.contrast +=
      (this.targetGrading.contrast - this.currentGrading.contrast) * k;
    this.currentGrading.saturation +=
      (this.targetGrading.saturation - this.currentGrading.saturation) * k;
    if (this.currentGrading.tint && this.targetGrading.tint) {
      this.currentGrading.tint.lerp(this.targetGrading.tint, k);
    }
  }

  updateFlashEffects(dt) {
    for (let i = this.flashEffects.length - 1; i >= 0; i--) {
      const f = this.flashEffects[i];
      f.elapsed += dt;
      if (f.elapsed >= f.duration) this.flashEffects.splice(i, 1);
    }
  }

  updateCampfireLights(dt) {
    for (const [, light] of this.campfireLights) {
      light.userData.flickerPhase += dt * 10;
      const flicker =
        Math.sin(light.userData.flickerPhase) * 0.2 +
        Math.sin(light.userData.flickerPhase * 2.3) * 0.15 +
        Math.random() * 0.1;
      light.intensity = light.userData.baseIntensity * (1 + flicker);
      const warm = 0.9 + flicker * 0.2;
      light.color.setRGB(1 * warm, 0.5 * warm, 0.2);
    }
  }

  applyEffects(dt = 0.016) {
    if (!this._nodes) return;
    const n = this._nodes;
    n.brightness.value = this.currentGrading.brightness;
    n.contrast.value = this.currentGrading.contrast;
    n.saturation.value = this.currentGrading.saturation;
    if (this.currentGrading.tint) n.tint.value.copy(this.currentGrading.tint);
    n.vignetteIntensity.value = this.vignetteIntensity;

    let flashBoost = 0;
    for (const f of this.flashEffects) {
      const t = f.elapsed / f.duration;
      flashBoost += f.intensity * (1 - t) * (1 - t) * 0.3;
    }
    n.brightness.value += flashBoost;

    const stepDt = Number.isFinite(dt) ? Math.min(0.1, Math.max(0.0, dt)) : 0.016;
    this._fxTime += stepDt;
    n.time.value = this._fxTime;
    n.sgsrStrength.value = this.sgsrEnabled ? this.sgsrStrength : 0;
    n.visorPulse.value = this.visorPulse;
    n.audioEnergy.value = this.audioEnergy;
    n.sunScreenPos.value.set(this.sunScreenX, this.sunScreenY);
    n.godRayStrength.value = this.godRayStrength;
    n.underwaterAmt.value = this.underwaterAmt;
    n.surfaceBlend.value = this.surfaceBlend;
    n.acesStrength.value = this.acesStrength;
  }

  setSunGodRays(x, y, strength) {
    this.sunScreenX = Number.isFinite(x) ? x : 0.5;
    this.sunScreenY = Number.isFinite(y) ? y : 0.5;
    this.godRayStrength = Number.isFinite(strength) ? Math.max(0, Math.min(2.5, strength)) : 0;
  }

  setUnderwater(amt) {
    this.underwaterAmt = Number.isFinite(amt) ? Math.max(0, Math.min(1, amt)) : 0;
  }

  setSurfaceBlend(b) {
    this.surfaceBlend = Number.isFinite(b) ? Math.max(0, Math.min(1, b)) : 0;
  }

  setAcesStrength(a) {
    this.acesStrength = Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 0.72;
  }

  setVisor(mode) {
    const map = {
      off: 0,
      none: 0,
      nvg: 1,
      night: 1,
      thermal: 2,
      flir: 2,
      sonar: 3,
      scan: 3,
      heatmap: 4,
      heat: 4,
      inferno: 4,
      magma: 4,
    };
    const arr = ['off', 'nvg', 'thermal', 'sonar', 'heatmap'];
    const idx = map[String(mode || 'off').toLowerCase()] ?? 0;
    this.visorMode = arr[idx];
    if (this._nodes) this._nodes.visorMode.value = idx;
    if (idx === 3) this.visorPulse = 0.01;
    return this.visorMode;
  }

  cycleVisor() {
    const arr = ['off', 'nvg', 'thermal', 'sonar', 'heatmap'];
    return this.setVisor(arr[(arr.indexOf(this.visorMode) + 1) % arr.length]);
  }

  getVisor() {
    return this.visorMode;
  }

  setSgsr(enabled, strength = 0.85) {
    this.sgsrEnabled = !!enabled;
    if (Number.isFinite(strength)) {
      this.sgsrStrength = Math.max(0, Math.min(1.5, strength));
    }
    if (this._nodes) {
      this._nodes.sgsrStrength.value = this.sgsrEnabled ? this.sgsrStrength : 0;
    }
    return this.sgsrEnabled;
  }

  getSgsr() {
    return this.sgsrEnabled;
  }

  triggerSonarPulse() {
    this.visorPulse = (this.visorPulse + 0.35) % 1;
  }

  setAudioEnergy(v) {
    this.audioEnergy = Math.max(0, Math.min(1.5, v || 0));
  }

  render() {
    if (!this.initialized || !this.renderPipeline) return false;
    this.renderPipeline.render();
    return true;
  }

  onResize(w, h, dpr) {
    const rw = Math.max(1, Math.round(w || 1));
    const rh = Math.max(1, Math.round(h || 1));
    const pr = typeof dpr === 'number' && dpr > 0 ? dpr : 1;
    const pw = Math.max(1, rw * pr);
    const ph = Math.max(1, rh * pr);
    if (this.scenePass && typeof this.scenePass.setSize === 'function') {
      this.scenePass.setSize(pw, ph);
    }
    if (this._nodes) {
      this._nodes.texelSize.value.set(1 / pw, 1 / ph);
    }
  }

  dispose() {
    if (this._lightningTimers) {
      for (const tid of this._lightningTimers) {
        clearTimeout(tid);
      }
      this._lightningTimers.clear();
    }
    this.flashEffects.length = 0;
    for (const [, light] of this.campfireLights) {
      this.scene.remove(light);
    }
    this.campfireLights.clear();
    if (this.scenePass && typeof this.scenePass.dispose === 'function') {
      this.scenePass.dispose();
    }
    if (this.renderPipeline && typeof this.renderPipeline.dispose === 'function') {
      this.renderPipeline.dispose();
    }
    this.scenePass = null;
    this.renderPipeline = null;
    this.composer = null;
    this._nodes = null;
    this.initialized = false;
  }
}
