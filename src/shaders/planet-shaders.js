/**
 * EDEN // HYDRA v7.0 — Planet Eden WebGPU / TSL Shader Library
 *
 * Faithful 1-to-1 port of all 14 custom GLSL shaders from legacy EDEN // HYDRA v6.3.0
 * into Three.js r187 `three/webgpu` + `three/tsl`.
 *
 * Zero ShaderMaterial / RawShaderMaterial / onBeforeCompile / raw GLSL.
 */
import {
  MeshPhongNodeMaterial,
  MeshStandardNodeMaterial,
  MeshBasicNodeMaterial,
  SpriteNodeMaterial,
  AdditiveBlending,
  FrontSide,
  BackSide,
  DoubleSide,
  CanvasTexture,
  DataTexture,
  RGBAFormat,
  UnsignedByteType,
  Vector3,
  Vector4,
  Color,
} from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  Break,
  Discard,
  uniform,
  uniformArray,
  attribute,
  instancedBufferAttribute,
  varying,
  property,
  texture,
  uv,
  positionGeometry,
  normalGeometry,
  normalViewGeometry,
  modelWorldMatrix,
  modelViewMatrix,
  cameraPosition,
  cameraViewMatrix,
  materialOpacity,
  frontFacing,
  negateOnBackSide,
  output,
  dFdx,
  dFdy,
  float,
  int,
  vec2,
  vec3,
  vec4,
  mat3,
  abs,
  acos,
  asin,
  atan,
  clamp,
  cos,
  cross,
  dot,
  exp,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  pow,
  select,
  sin,
  smoothstep,
} from 'three/tsl';

const PLANET_RADIUS = 50.0;
const MIN_BASE_H = -3.2;
const MIN_DISP_H = -2.2;
const TERRACE_STEP = 0.38;
const RING_INNER_RADIUS = PLANET_RADIUS * 1.32;
const RING_OUTER_RADIUS = PLANET_RADIUS * 2.26;

// WeakMap cache so shared `{ value }` wrapper objects (e.g. waterUniforms.uTime === terrainUniforms.uTime)
// automatically bind to the exact same live TSL UniformNode.
const _uniformCache = new WeakMap();
const _uniformArrayCache = new WeakMap();

/**
 * Wrap or reuse an existing `{ value: x }` uniform entry as a live TSL `UniformNode`.
 * Mutating `entry.value = next` immediately updates the GPU uniform node, and mutating
 * Vector/Color instances in place (`entry.value.set(...)` / `.copy(...)`) mutates `node.value`
 * directly because the same reference is held by both.
 */
export function bindUniformNode(entry, fallback = 0, explicitType = null) {
  if (entry && (entry.isUniformNode || entry.isArrayBufferNode)) return entry;
  if (entry && typeof entry === 'object' && 'value' in entry) {
    const cachedArray = _uniformArrayCache.get(entry);
    if (cachedArray) return cachedArray;
    const cached = _uniformCache.get(entry);
    if (cached) return cached;
    const initial = entry.value !== undefined && entry.value !== null ? entry.value : fallback;
    const node = explicitType ? uniform(initial, explicitType) : uniform(initial);
    _uniformCache.set(entry, node);
    Object.defineProperty(entry, 'value', {
      configurable: true,
      enumerable: true,
      get() {
        return node.value;
      },
      set(v) {
        node.value = v;
      },
    });
    return node;
  }
  const initial = entry !== undefined && entry !== null ? entry : fallback;
  return explicitType ? uniform(initial, explicitType) : uniform(initial);
}

function toUniformNode(dict, key, fallback, explicitType = null) {
  if (dict && dict[key] !== undefined && dict[key] !== null) {
    const entry = dict[key];
    if (entry.isUniformNode || entry.isArrayBufferNode) return entry;
    if (typeof entry === 'object' && 'value' in entry) {
      return bindUniformNode(entry, fallback, explicitType);
    }
    const wrapped = { value: entry };
    dict[key] = wrapped;
    return bindUniformNode(wrapped, fallback, explicitType);
  }
  const node = explicitType ? uniform(fallback, explicitType) : uniform(fallback);
  if (dict) dict[key] = node;
  return node;
}

function toUniformArrayNode(dict, key, count, makeDefault, elementType = 'vec4') {
  const entry = dict && dict[key];
  if (entry && entry.isArrayBufferNode) return entry;
  if (entry && typeof entry === 'object' && 'value' in entry) {
    const cached = _uniformArrayCache.get(entry);
    if (cached) return cached;
    let arr = Array.isArray(entry.value) ? entry.value : null;
    if (!arr || arr.length < count) {
      arr = Array.from({ length: count }, (_, i) => (arr && arr[i] ? arr[i] : makeDefault()));
    }
    const node = uniformArray(arr, elementType);
    _uniformArrayCache.set(entry, node);
    Object.defineProperty(entry, 'value', {
      configurable: true,
      enumerable: true,
      get() {
        return node.array;
      },
      set(v) {
        if (Array.isArray(v)) node.array = v;
      },
    });
    return node;
  }
  const arr = Array.from({ length: count }, () => makeDefault());
  const node = uniformArray(arr, elementType);
  if (dict) dict[key] = node;
  return node;
}

// WGSL-safe reversed smoothstep: smoothstep(hi, lo, x) where hi > lo.
const revSmooth = (hi, lo, x) => float(1.0).sub(smoothstep(lo, hi, x));

// WGSL-safe pow base guard (avoids NaN when base <= 0).
const safePow = (x, y) => pow(max(x, float(0.0001)), y);

// WGSL-safe unit vector normalization.
const safeNormalize = (v) => v.div(max(length(v), float(0.0001)));

function makePlaceholderTexture() {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 1, 1);
    }
    const tex = new CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }
  const tex = new DataTexture(
    new Uint8Array([0, 0, 0, 255]),
    1,
    1,
    RGBAFormat,
    UnsignedByteType,
  );
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Shared procedural noise & swirling trade-wind cloud helpers (port of `ym`)
// ---------------------------------------------------------------------------

const _bHash3 = Fn(([pIn]) => {
  const p = fract(pIn.mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  p.addAssign(dot(p, p.yxz.add(33.33)));
  return fract(p.x.add(p.y).mul(p.z));
});

const _bVnoise3 = Fn(([x]) => {
  const i = floor(x).toVar();
  const f = fract(x).toVar();
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0))).toVar();

  const n000 = _bHash3(i.add(vec3(0.0, 0.0, 0.0)));
  const n100 = _bHash3(i.add(vec3(1.0, 0.0, 0.0)));
  const n010 = _bHash3(i.add(vec3(0.0, 1.0, 0.0)));
  const n110 = _bHash3(i.add(vec3(1.0, 1.0, 0.0)));
  const n001 = _bHash3(i.add(vec3(0.0, 0.0, 1.0)));
  const n101 = _bHash3(i.add(vec3(1.0, 0.0, 1.0)));
  const n011 = _bHash3(i.add(vec3(0.0, 1.0, 1.0)));
  const n111 = _bHash3(i.add(vec3(1.0, 1.0, 1.0)));

  const nx00 = mix(n000, n100, u.x);
  const nx10 = mix(n010, n110, u.x);
  const nx01 = mix(n001, n101, u.x);
  const nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
});

const _bCloudFieldFast = Fn(([d, t, cover]) => {
  const lat = d.y;
  const windAngle = t
    .mul(float(0.042).add(float(0.032).mul(cos(lat.mul(3.14159)))))
    .add(sin(lat.mul(6.28318)).mul(0.22));
  const ca = cos(windAngle);
  const sa = sin(windAngle);
  const wd = vec3(d.x.mul(ca).sub(d.z.mul(sa)), d.y, d.x.mul(sa).add(d.z.mul(ca)));
  const w = _bVnoise3(wd.mul(2.4).add(vec3(t.mul(0.025), 1.3, t.mul(-0.02)))).sub(0.5);
  const raw = _bVnoise3(wd.mul(3.6).add(vec3(w.mul(1.15), w.mul(-0.85), w.mul(0.95))));
  const thresh = mix(float(0.67), float(0.37), clamp(cover, 0.0, 1.2));
  return smoothstep(thresh, thresh.add(0.22), raw);
});

const _bCloudField = Fn(([d, t, cover]) => {
  const lat = d.y;
  const windAngle = t
    .mul(float(0.042).add(float(0.032).mul(cos(lat.mul(3.14159)))))
    .add(sin(lat.mul(6.28318)).mul(0.22));
  const ca = cos(windAngle);
  const sa = sin(windAngle);
  const wd = vec3(d.x.mul(ca).sub(d.z.mul(sa)), d.y, d.x.mul(sa).add(d.z.mul(ca))).toVar();

  // 2 swirling mid-latitude cyclone vortices via sphere-tangent Rodrigues rotation
  const c1 = normalize(vec3(0.76, 0.44, 0.48));
  const c2 = normalize(vec3(-0.68, -0.46, 0.57));
  const d1 = length(wd.sub(c1));
  const d2 = length(wd.sub(c2));
  const swirl1 = exp(d1.mul(d1).mul(-10.5)).mul(2.55);
  const swirl2 = exp(d2.mul(d2).mul(-9.5)).mul(-2.35);

  const p1 = wd.sub(c1);
  wd.assign(
    safeNormalize(
      c1
        .add(p1.mul(cos(swirl1)))
        .add(cross(c1, p1).mul(sin(swirl1)))
        .add(c1.mul(dot(c1, p1).mul(float(1.0).sub(cos(swirl1))))),
    ),
  );
  const p2 = wd.sub(c2);
  wd.assign(
    safeNormalize(
      c2
        .add(p2.mul(cos(swirl2)))
        .add(cross(c2, p2).mul(sin(swirl2)))
        .add(c2.mul(dot(c2, p2).mul(float(1.0).sub(cos(swirl2))))),
    ),
  );

  // Single-sample domain warp + 2-octave cumulus/cirrus bands
  const w1 = _bVnoise3(wd.mul(2.4).add(vec3(t.mul(0.025), 1.3, t.mul(-0.02)))).sub(0.5);
  const warp = vec3(w1.mul(1.15), w1.mul(-0.85), w1.mul(0.95));
  const base = _bVnoise3(wd.mul(3.4).add(warp));
  const detail = _bVnoise3(wd.mul(7.6).add(warp.mul(1.35)));
  const cycloneEye = smoothstep(0.035, 0.13, d1).mul(smoothstep(0.035, 0.13, d2));
  const raw = base
    .mul(0.66)
    .add(detail.mul(0.34))
    .mul(mix(float(0.86), float(1.16), smoothstep(0.15, 0.65, abs(lat))));
  const thresh = mix(float(0.67), float(0.37), clamp(cover, 0.0, 1.2));
  return smoothstep(thresh, thresh.add(0.21), raw).mul(cycloneEye);
});

const _edenMicroHeight = Fn(([d, isDesert, isRock, closeFade]) => {
  const grain = sin(d.x.mul(84.0).add(d.z.mul(71.0)))
    .mul(cos(d.y.mul(79.0).sub(d.x.mul(53.0))))
    .mul(0.5)
    .add(0.5);
  const dunes = sin(d.x.mul(92.0).add(d.z.mul(68.0)).add(sin(d.y.mul(24.0)).mul(1.6)))
    .mul(0.5)
    .add(0.5);
  const strata = sin(d.y.mul(110.0).add(sin(d.x.mul(32.0).add(d.z.mul(28.0))).mul(1.5)))
    .mul(0.5)
    .add(0.5);
  const h = mix(grain, dunes, isDesert.mul(0.65)).toVar();
  h.assign(mix(h, strata.mul(0.6).add(grain.mul(0.4)), isRock.mul(0.7)));
  If(closeFade.greaterThan(0.01), () => {
    const f1 = sin(d.x.mul(340.0).add(d.z.mul(290.0))).mul(
      cos(d.y.mul(310.0).sub(d.z.mul(260.0))),
    );
    const f2 = sin(d.x.mul(680.0).sub(d.y.mul(590.0)).add(d.z.mul(510.0)));
    const sandRip = sin(d.x.mul(420.0).add(d.z.mul(310.0)).add(f1.mul(2.1)));
    const rockCrack = abs(sin(d.y.mul(520.0).add(f1.mul(2.8))));
    const micro = mix(f1.mul(0.55).add(f2.mul(0.45)), sandRip, isDesert.mul(0.75)).toVar();
    micro.assign(mix(micro, rockCrack.mul(2.0).sub(1.0), isRock.mul(0.65)));
    h.addAssign(micro.mul(0.24).mul(closeFade));
  });
  return h;
});

// ---------------------------------------------------------------------------
// 1. Soft Cloud Material (WeatherSystem fallback puffs — L4410-4415)
// ---------------------------------------------------------------------------
export function createSoftCloudMaterial() {
  const mat = new MeshStandardNodeMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.64,
    roughness: 0.98,
    metalness: 0,
    depthWrite: false,
  });

  mat.opacityNode = Fn(() => {
    const cEdge = abs(dot(safeNormalize(normalViewGeometry), vec3(0.0, 0.0, 1.0)));
    const cFeather = smoothstep(0.12, 0.72, cEdge);
    return materialOpacity.mul(cFeather.mul(cFeather));
  })();

  mat.customProgramCacheKey = () => 'eden-soft-cloud-v3';
  return mat;
}

// ---------------------------------------------------------------------------
// 2. Planet Terrain Material (L16550-16965)
// ---------------------------------------------------------------------------
export function createPlanetTerrainMaterial(terrainUniforms = {}) {
  const uRelief = toUniformNode(terrainUniforms, 'uRelief', 1.15, 'float');
  const uTime = toUniformNode(terrainUniforms, 'uTime', 0.0, 'float');
  const uSunDir = toUniformNode(terrainUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));
  const uWaterHeight = toUniformNode(terrainUniforms, 'uWaterHeight', 0.3, 'float');
  const uNightGlow = toUniformNode(terrainUniforms, 'uNightGlow', 1.0, 'float');
  const uCivGlow = toUniformNode(terrainUniforms, 'uCivGlow', 0.55, 'float');
  const uEclipse = toUniformNode(terrainUniforms, 'uEclipse', 0.0, 'float');
  const uCloudShadow = toUniformNode(terrainUniforms, 'uCloudShadow', 0.48, 'float');
  const uCloudCover = toUniformNode(terrainUniforms, 'uCloudCover', 0.48, 'float');
  const uCloudOpacity = toUniformNode(terrainUniforms, 'uCloudOpacity', 0.88, 'float');
  const uSeason = toUniformNode(terrainUniforms, 'uSeason', 0.25, 'float');
  const uTempOffset = toUniformNode(terrainUniforms, 'uTempOffset', 0.0, 'float');
  const uMoistOffset = toUniformNode(terrainUniforms, 'uMoistOffset', 0.0, 'float');
  const uBiolum = toUniformNode(terrainUniforms, 'uBiolum', 1.0, 'float');
  const uSurfaceBlend = toUniformNode(terrainUniforms, 'uSurfaceBlend', 0.0, 'float');
  const uFogIntensity = toUniformNode(terrainUniforms, 'uFogIntensity', 1.0, 'float');
  const uRainWetness = toUniformNode(terrainUniforms, 'uRainWetness', 0.0, 'float');
  const uSkyHorizonCol = toUniformNode(
    terrainUniforms,
    'uSkyHorizonCol',
    new Color(0.56, 0.8, 0.94),
  );
  const uHotspots = toUniformArrayNode(
    terrainUniforms,
    'uHotspots',
    16,
    () => new Vector4(0, 1, 0, 0),
    'vec4',
  );
  const uCraters = toUniformArrayNode(
    terrainUniforms,
    'uCraters',
    8,
    () => new Vector4(0, 1, 0, 0),
    'vec4',
  );
  const uCraterCenters = toUniformArrayNode(
    terrainUniforms,
    'uCraterCenters',
    32,
    () => new Vector4(0, 1, 0, 0),
    'vec4',
  );
  const uCraterCount = toUniformNode(terrainUniforms, 'uCraterCount', 0, 'int');
  const uFastPath = toUniformNode(terrainUniforms, 'uFastPath', 0.0, 'float');
  const uVoxelStrength = toUniformNode(terrainUniforms, 'uVoxelStrength', 1.0, 'float');

  const aHeight = attribute('aHeight', 'float');
  const aLat = attribute('aLat', 'float');
  const aTemp = attribute('aTemp', 'float');
  const aMoist = attribute('aMoist', 'float');
  const aRiver = attribute('aRiver', 'float');
  const aVolcanic = attribute('aVolcanic', 'float');

  // Shared fragment-stage properties written once in colorNode and reused in normalNode, emissiveNode & outputNode
  const pLdir = property('vec3', 'edenT_ldir');
  const pWorldNorm = property('vec3', 'edenT_worldNorm');
  const pDisplacedWN = property('vec3', 'edenT_displacedWN');
  const pRealSlope = property('float', 'edenT_realSlope');
  const pSunDirN = property('vec3', 'edenT_sunDirN');
  const pSunDot = property('float', 'edenT_sunDot');
  const pSunDotRad = property('float', 'edenT_sunDotRad');
  const pRelH = property('float', 'edenT_relH');
  const pCloseFade = property('float', 'edenT_closeFade');
  const pTemp = property('float', 'edenT_temp');
  const pMoist = property('float', 'edenT_moist');
  const pMicroF = property('float', 'edenT_microF');
  const pFineF = property('float', 'edenT_fineF');
  const pVolcMask = property('float', 'edenT_volcMask');
  const pIsDry = property('float', 'edenT_isDry');
  const pRiverMask = property('float', 'edenT_riverMask');
  const pBankMask = property('float', 'edenT_bankMask');
  const pIceFinal = property('float', 'edenT_iceFinal');
  const pCraterGlow = property('float', 'edenT_craterGlow');
  const pCraterSlopeN = property('vec3', 'edenT_craterSlopeN');
  const pCraterWet = property('float', 'edenT_craterWet');
  const pVoxNormTilt = property('vec3', 'edenT_voxNormTilt');
  const pVoxBrickGi = property('vec3', 'edenT_voxBrickGi');
  const pVoxBevel = property('float', 'edenT_voxBevel');

  const mat = new MeshPhongNodeMaterial({
    color: 0xffffff,
    specular: 0x222830,
    shininess: 18,
  });

  // Vertex relief displacement + tidewright-inspired angle-of-repose crater-rim slumping
  // + Total Core Voxelization terrace quantization (shared by positionNode, vEdenWorldPos & vEdenBioB.w)
  const edenLen = max(float(0.0001), length(positionGeometry));
  const edenDir = positionGeometry.div(edenLen);
  const edenH = max(float(MIN_BASE_H), edenLen.sub(float(PLANET_RADIUS)));
  const edenR = float(PLANET_RADIUS).add(edenH.mul(uRelief));

  const rFinal = Fn(() => {
    const r = edenR.toVar();
    const moistVert = clamp(aMoist.add(uMoistOffset), 0.0, 1.0);
    // Dry regolith has a shallower angle of repose and slumps further than wet cohesive earth.
    const reposeVert = mix(float(0.58), float(0.9), moistVert);
    const slumpVert = float(1.0).sub(reposeVert.mul(0.45));
    const craterDisp = float(0.0).toVar();

    Loop({ start: 0, end: 8, type: 'int' }, ({ i }) => {
      const cr = uCraters.element(i);
      If(cr.w.greaterThan(0.01), () => {
        const cd = length(edenDir.sub(cr.xyz));
        If(cd.lessThan(0.185), () => {
          const rn = cd.div(0.068);
          const bowl = exp(rn.mul(rn).mul(-1.95)).mul(-0.56);
          const rimD = rn.sub(1.0);
          const rimBase = exp(rimD.mul(rimD).mul(-12.5)).mul(0.42);
          // Antisymmetric angle-of-repose slumping: shave steep rim crest into inner talus + outer apron.
          const coolAge = clamp(float(1.0).sub(cr.w), 0.0, 1.0);
          const slumpK = slumpVert.mul(float(0.58).add(coolAge.mul(0.42)));
          const crestShave = exp(rimD.mul(rimD).mul(-22.0)).mul(-0.18).mul(slumpK);
          const innerD = rn.sub(0.68);
          const innerTalus = exp(innerD.mul(innerD).mul(-14.0)).mul(0.12).mul(slumpK);
          const outerD = rn.sub(1.48);
          const outerApron = exp(outerD.mul(outerD).mul(-5.2)).mul(0.16).mul(slumpK);
          const asym = float(1.0).add(edenDir.y.sub(cr.y).mul(1.35).mul(slumpK));
          const fadeW = min(float(1.0), cr.w.mul(2.2));
          craterDisp.addAssign(
            bowl.add(rimBase).add(crestShave).add(innerTalus).add(outerApron).mul(asym).mul(fadeW),
          );
        });
      });
    });

    r.assign(max(float(PLANET_RADIUS + MIN_DISP_H), r.add(craterDisp)));

    // Total Core Voxelization: quantize radial relief into crisp stepped spherical voxel terraces.
    If(uVoxelStrength.greaterThan(0.01), () => {
      const hDisp = r.sub(float(PLANET_RADIUS));
      const terraceStep = float(TERRACE_STEP);
      const hQuant = floor(hDisp.div(terraceStep).add(0.5)).mul(terraceStep);
      const voxH = mix(hDisp, hQuant, clamp(uVoxelStrength, float(0.0), float(1.0)));
      r.assign(max(float(PLANET_RADIUS + MIN_DISP_H), float(PLANET_RADIUS).add(voxH)));
    });

    return r;
  })();

  const displaced = edenDir.mul(rFinal);

  // Analytical relief-scaled smooth vertex normal: decomposes baked uRelief=1 normalGeometry
  // into radial + tangential gradient and scales the slope proportionally with live uRelief.
  const nOrig = safeNormalize(normalGeometry);
  const nRad = edenDir.mul(dot(nOrig, edenDir));
  const nTan = nOrig.sub(nRad);
  const nReliefLocal = safeNormalize(nRad.add(nTan.mul(max(float(0.1), uRelief))));
  const scaledVertexSlope = float(1.0).sub(clamp(dot(edenDir, nReliefLocal), 0.0, 1.0));

  const localTan = safeNormalize(
    cross(
      edenDir,
      select(abs(edenDir.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0)),
    ),
  );
  const localBit = cross(edenDir, localTan);
  const mv3 = mat3(modelViewMatrix);
  const mw3 = mat3(modelWorldMatrix);

  // Pack scalar attributes into two vec4 varyings (10 total @location slots, well under WebGPU's 16 limit)
  const vEdenLocalDir = varying(edenDir, 'vEdenLocalDir');
  const vEdenWorldPos = varying(modelWorldMatrix.mul(vec4(displaced, 1.0)).xyz, 'vEdenWorldPos');
  const vEdenWorldNorm = varying(safeNormalize(mw3.mul(nReliefLocal)), 'vEdenWorldNorm');
  const vEdenWorldRad = varying(safeNormalize(mw3.mul(edenDir)), 'vEdenWorldRad');
  const vEdenBioA = varying(vec4(aHeight, aLat, aTemp, aMoist), 'vEdenBioA');
  const vEdenBioB = varying(
    vec4(aRiver, aVolcanic, scaledVertexSlope, rFinal.sub(float(PLANET_RADIUS))),
    'vEdenBioB',
  );
  const vEdenLocalTan = varying(localTan, 'vEdenLocalTan');
  const vEdenLocalBit = varying(localBit, 'vEdenLocalBit');
  const vEdenViewTan = varying(safeNormalize(mv3.mul(localTan)), 'vEdenViewTan');
  const vEdenViewBit = varying(safeNormalize(mv3.mul(localBit)), 'vEdenViewBit');

  mat.positionNode = displaced;

  // Shared fragment factor computation helper (plain JS returning TSL nodes — called inside Fn blocks)
  const computeTerrainFactors = (realSlope) => {
    const ldir = safeNormalize(vEdenLocalDir);
    const vEdenHeight = vEdenBioA.x;
    const vEdenLat = vEdenBioA.y;
    const vEdenTemp = vEdenBioA.z;
    const vEdenMoist = vEdenBioA.w;
    const vEdenRiver = vEdenBioB.x;
    const vEdenVolcanic = vEdenBioB.y;

    const reliefScale = max(float(0.55), uRelief);
    const h = vEdenHeight.mul(uRelief);
    const relH = h.sub(uWaterHeight);
    // Relief-normalized altitude keeps alpine rock & snow zones sculpted rather than whitewashed at high uRelief.
    const relHNorm = relH.div(mix(float(1.0), reliefScale, float(0.62)));
    const absLat = abs(vEdenLat);
    const latNorm = absLat.div(1.5708);
    const camDist = length(cameraPosition.sub(vEdenWorldPos));
    const closeFade = float(1.0).sub(smoothstep(4.5, 28.0, camDist)).mul(uSurfaceBlend);

    const sCycle = fract(uSeason);
    const spT = min(sCycle, float(1.0).sub(sCycle)).mul(5.0);
    const auT = sCycle.sub(0.5).mul(5.0);
    const wiT = sCycle.sub(0.78).mul(4.5);
    const spring = exp(spT.mul(spT).negate());
    const autumn = exp(auT.mul(auT).negate());
    const winter = exp(wiT.mul(wiT).negate());

    const temp = clamp(vEdenTemp.add(uTempOffset).sub(winter.mul(0.16)), 0.0, 1.0);
    const moist = clamp(vEdenMoist.add(uMoistOffset), 0.0, 1.0);
    const microF = _bVnoise3(ldir.mul(26.0));
    const fineF = _bVnoise3(ldir.mul(76.0));

    const volcMask = smoothstep(0.35, 0.78, vEdenVolcanic).mul(smoothstep(0.8, 2.0, relHNorm));
    const cliffMask = smoothstep(0.055, 0.28, realSlope).mul(smoothstep(0.28, 1.05, relH));
    const isDry = float(1.0)
      .sub(smoothstep(0.28, 0.48, moist))
      .mul(smoothstep(0.44, 0.72, temp));

    const riverMask = smoothstep(0.16, 0.56, vEdenRiver)
      .mul(smoothstep(0.04, 0.22, relH))
      .mul(float(1.0).sub(smoothstep(0.78, 0.94, latNorm)));
    const bankMask = smoothstep(0.04, 0.28, vEdenRiver)
      .mul(float(1.0).sub(riverMask))
      .mul(smoothstep(0.08, 0.35, relH));

    // Scale alpine snowline with uRelief and shed snow off steep rock faces so jagged ridges stay crisp & dark
    const snowLine = mix(
      float(4.15),
      float(0.88),
      smoothstep(0.45, 1.05, latNorm.add(float(0.45).sub(temp).mul(0.55))),
    ).sub(winter.mul(0.85));
    const snowMask = smoothstep(
      snowLine.sub(0.5),
      snowLine.add(0.55),
      relHNorm.add(microF.mul(0.55)).sub(realSlope.mul(2.15)),
    );
    const polarIce = revSmooth(0.19, 0.06, temp)
      .mul(smoothstep(-0.05, 0.25, relH))
      .mul(float(1.0).sub(smoothstep(0.18, 0.48, realSlope).mul(0.62)));
    const iceFinal = clamp(max(snowMask, polarIce), 0.0, 1.0);

    return {
      ldir,
      relH,
      relHNorm,
      latNorm,
      camDist,
      closeFade,
      spring,
      autumn,
      winter,
      temp,
      moist,
      microF,
      fineF,
      volcMask,
      cliffMask,
      isDry,
      riverMask,
      bankMask,
      iceFinal,
    };
  };

  // Biome albedo + true displaced geometric normals + crater cutouts + cloud shadows + eclipse umbra
  // Computes screen-space derivatives in UNIFORM control flow (before Discard) and stores results
  // in module-scoped WGSL `var<private>` properties for normalNode & emissiveNode.
  mat.colorNode = Fn(() => {
    const ldir = safeNormalize(vEdenLocalDir).toVar();
    pLdir.assign(ldir);

    // True post-displacement geometric normal (captures uRelief, voxel terraces & crater rims)
    // Evaluated in UNIFORM control flow BEFORE any conditional Discard() for strict Dawn/Tint WGSL compliance.
    const dPosX = dFdx(vEdenWorldPos);
    const dPosY = dFdy(vEdenWorldPos);
    const rawGeoN = cross(dPosX, dPosY);
    const rawGeoLen = length(rawGeoN);
    const wRad = safeNormalize(vEdenWorldRad);
    const smoothWN = safeNormalize(vEdenWorldNorm);
    const unitGeoN = rawGeoN.div(max(rawGeoLen, float(0.000001)));
    // Radial heightfields always face outward (dot(N, wRad) > 0), guaranteeing identical sign on WebGPU & WebGL2.
    const orientedGeoN = select(dot(unitGeoN, wRad).lessThan(0.0), unitGeoN.negate(), unitGeoN);
    const validGeo = smoothstep(float(0.00001), float(0.00012), rawGeoLen);
    const vsGeo = clamp(uVoxelStrength, float(0.0), float(1.0));
    const geoBlend = mix(float(0.45), float(0.78), vsGeo).mul(validGeo);
    const displacedWN = safeNormalize(mix(smoothWN, orientedGeoN, geoBlend));
    const geoSlope = float(1.0).sub(clamp(dot(wRad, displacedWN), 0.0, 1.0));
    const realSlope = max(vEdenBioB.z, geoSlope);
    pDisplacedWN.assign(displacedWN);
    pRealSlope.assign(realSlope);

    const voxCraterRim = float(0.0).toVar();
    const craterGlow = float(0.0).toVar();

    If(uCraterCount.greaterThan(int(0)), () => {
      Loop({ start: 0, end: 32, type: 'int' }, ({ i }) => {
        If(i.greaterThanEqual(uCraterCount), () => {
          Break();
        });
        const vc = uCraterCenters.element(i);
        If(vc.w.greaterThan(0.0001), () => {
          const vAng = acos(clamp(dot(ldir, vc.xyz), -1.0, 1.0));
          If(vAng.lessThan(vc.w.mul(0.9)), () => {
            Discard();
          });
          If(vAng.lessThan(vc.w.mul(1.24)), () => {
            const vRim = float(1.0).sub(smoothstep(vc.w.mul(0.9), vc.w.mul(1.24), vAng));
            voxCraterRim.assign(max(voxCraterRim, vRim));
            craterGlow.addAssign(vRim.mul(0.35));
          });
        });
      });
    });

    const f = computeTerrainFactors(realSlope);
    pRelH.assign(f.relH);
    pCloseFade.assign(f.closeFade);
    pTemp.assign(f.temp);
    pMoist.assign(f.moist);
    pMicroF.assign(f.microF);
    pFineF.assign(f.fineF);
    pVolcMask.assign(f.volcMask);
    pIsDry.assign(f.isDry);
    pRiverMask.assign(f.riverMask);
    pBankMask.assign(f.bankMask);
    pIceFinal.assign(f.iceFinal);

    const vEdenDispH = vEdenBioB.w;
    const strata = sin(pRelH.mul(7.5).add(pMicroF.mul(3.4))).mul(0.5).add(0.5);
    const dunes = sin(pLdir.x.mul(86.0).add(pLdir.z.mul(64.0)).add(pMicroF.mul(4.2)))
      .mul(0.5)
      .add(0.5);

    // 9 Naturalistic Living Biomes Palette
    const seafloor = vec3(0.05, 0.12, 0.17);
    const coralBed = mix(
      vec3(0.14, 0.66, 0.62),
      vec3(0.88, 0.44, 0.52),
      smoothstep(0.45, 0.82, pFineF),
    );
    const wetSand = vec3(0.52, 0.46, 0.33);
    const beach = vec3(0.82, 0.75, 0.55);

    const desertSand = mix(vec3(0.78, 0.62, 0.36), vec3(0.88, 0.74, 0.46), dunes);
    const redMesa = mix(vec3(0.54, 0.21, 0.12), vec3(0.76, 0.38, 0.19), strata);
    const desert = mix(
      desertSand,
      redMesa,
      clamp(
        smoothstep(0.55, 1.9, f.relHNorm)
          .mul(0.72)
          .add(smoothstep(0.07, 0.24, realSlope).mul(0.62)),
        0.0,
        1.0,
      ),
    );

    const savannah = mix(vec3(0.56, 0.56, 0.21), vec3(0.41, 0.49, 0.18), pMicroF);
    const rainforest = mix(vec3(0.048, 0.26, 0.105), vec3(0.11, 0.4, 0.15), pMicroF);
    const temperateBase = mix(vec3(0.16, 0.44, 0.15), vec3(0.25, 0.55, 0.19), pMicroF);
    const springTint = mix(
      vec3(0.28, 0.62, 0.22),
      vec3(0.82, 0.6, 0.7),
      smoothstep(0.68, 0.92, pFineF).mul(0.45),
    );
    const autumnTint = mix(
      vec3(0.78, 0.44, 0.11),
      vec3(0.72, 0.16, 0.09),
      smoothstep(0.32, 0.75, pMicroF),
    );
    const temperate = mix(temperateBase, springTint, f.spring.mul(0.45)).toVar();
    temperate.assign(mix(temperate, autumnTint, f.autumn.mul(0.78)));
    temperate.assign(mix(temperate, vec3(0.54, 0.59, 0.63), f.winter.mul(0.48)));

    const boreal = mix(vec3(0.095, 0.24, 0.17), vec3(0.16, 0.31, 0.21), pMicroF).toVar();
    boreal.assign(mix(boreal, vec3(0.6, 0.68, 0.73), f.winter.mul(0.45)));
    const tundra = mix(vec3(0.38, 0.41, 0.36), vec3(0.5, 0.48, 0.41), pMicroF);
    const rock = mix(
      vec3(0.17, 0.16, 0.18),
      vec3(0.41, 0.38, 0.35),
      strata.mul(0.65).add(pMicroF.mul(0.35)),
    );
    const volcanicBasalt = mix(vec3(0.08, 0.075, 0.085), vec3(0.2, 0.14, 0.12), pMicroF);
    // Keep snow albedo slightly below 1.0 so sunlit ridges pop against cool glacial slate shadows
    const glacier = mix(
      vec3(0.66, 0.78, 0.89),
      vec3(0.86, 0.9, 0.95),
      smoothstep(0.22, 0.78, pMicroF),
    );

    // Smooth temperature x moisture biome blending
    const warmZone = mix(desert, savannah, smoothstep(0.26, 0.44, pMoist)).toVar();
    warmZone.assign(mix(warmZone, rainforest, smoothstep(0.48, 0.68, pMoist)));

    const mildZone = mix(desert, savannah, smoothstep(0.22, 0.38, pMoist)).toVar();
    mildZone.assign(mix(mildZone, temperate, smoothstep(0.42, 0.6, pMoist)));

    const coolZone = mix(tundra, boreal, smoothstep(0.32, 0.52, pMoist));

    const landCol = mix(coolZone, mildZone, smoothstep(0.36, 0.54, pTemp)).toVar();
    landCol.assign(mix(landCol, warmZone, smoothstep(0.6, 0.78, pTemp)));
    landCol.assign(mix(tundra, landCol, smoothstep(0.18, 0.34, pTemp)));

    // Coral shelves -> wet sand -> beaches -> living land
    const coralMask = smoothstep(-1.15, -0.15, pRelH)
      .mul(float(1.0).sub(smoothstep(-0.08, 0.16, pRelH)))
      .mul(smoothstep(0.46, 0.72, pTemp));
    const col = mix(seafloor, coralBed, coralMask.mul(0.85)).toVar();
    col.assign(mix(col, wetSand, smoothstep(-0.55, -0.02, pRelH)));
    col.assign(mix(col, beach, smoothstep(-0.02, 0.24, pRelH)));
    col.assign(mix(col, landCol, smoothstep(0.18, 0.68, pRelH)));

    // Volcanic basalt plateaus & obsidian slopes
    col.assign(mix(col, volcanicBasalt, pVolcMask.mul(0.88)));

    // Steep rocky mountain cliffs & alpine peak arêtes
    const cliffCol = mix(rock, redMesa, pIsDry.mul(0.76));
    const alpineRockMask = max(f.cliffMask.mul(0.9), smoothstep(2.1, 3.7, f.relHNorm).mul(0.88));
    col.assign(mix(col, cliffCol, alpineRockMask));

    // Emerald riverbanks & meandering rivers
    col.assign(mix(col, vec3(0.14, 0.48, 0.18), pBankMask.mul(0.62)));
    const riverCol = mix(vec3(0.07, 0.44, 0.68), vec3(0.14, 0.72, 0.84), pMicroF);
    col.assign(mix(col, riverCol, pRiverMask.mul(0.94)));

    // Alpine snow & polar glaciers (sheds cleanly off steep cliffs so ridges read crisply)
    col.assign(mix(col, glacier, pIceFinal));

    // Close-up organic ground micro-detail
    If(pCloseFade.greaterThan(0.01).and(pRelH.greaterThan(-0.35)), () => {
      const cPatA = sin(pLdir.x.mul(360.0).add(pLdir.z.mul(290.0))).mul(
        cos(pLdir.y.mul(320.0).sub(pLdir.x.mul(240.0))),
      );
      const cPatB = sin(pLdir.x.mul(740.0).sub(pLdir.y.mul(620.0)).add(pLdir.z.mul(580.0)));
      const cBlend = cPatA.mul(0.6).add(cPatB.mul(0.4));
      const mossSoil = mix(
        vec3(0.11, 0.17, 0.08),
        vec3(0.24, 0.44, 0.14),
        smoothstep(-0.35, 0.55, cBlend),
      );
      const vegGround = smoothstep(0.16, 0.55, pRelH)
        .mul(float(1.0).sub(pIsDry))
        .mul(float(1.0).sub(f.cliffMask))
        .mul(float(1.0).sub(pIceFinal))
        .mul(float(1.0).sub(pRiverMask));
      col.assign(
        mix(col, col.mul(0.72).add(mossSoil.mul(0.38)), vegGround.mul(pCloseFade).mul(0.42)),
      );
      col.mulAssign(float(1.0).add(cBlend.mul(0.095).mul(pCloseFade)));
    });

    // Rain wetness darkening
    If(uRainWetness.greaterThan(0.01), () => {
      const wetDark = mix(
        float(1.0),
        float(0.72),
        uRainWetness
          .mul(float(1.0).sub(pIceFinal.mul(0.85)))
          .mul(smoothstep(-0.05, 0.15, pRelH)),
      );
      col.mulAssign(wetDark);
    });

    // Scorched basalt meteor crater scars + tidewright-inspired rim slumping,
    // moisture-darkened bowls, wet shoreline bands & hot ejecta/scorch falloff (single 8-step loop).
    const craterSlopeN = vec3(0.0).toVar();
    const craterWet = float(0.0).toVar();
    const lTanN = safeNormalize(vEdenLocalTan);
    const lBitN = safeNormalize(vEdenLocalBit);
    const vTanN = safeNormalize(vEdenViewTan);
    const vBitN = safeNormalize(vEdenViewBit);
    const localWetBase = clamp(
      max(pMoist.mul(0.85), uRainWetness).add(revSmooth(0.85, -0.15, pRelH).mul(0.65)),
      0.0,
      1.0,
    ).mul(float(1.0).sub(pIceFinal.mul(0.85)));
    const reposeK = mix(float(0.56), float(0.88), pMoist);

    Loop({ start: 0, end: 8, type: 'int' }, ({ i }) => {
      const cr = uCraters.element(i);
      If(cr.w.greaterThan(0.01), () => {
        const rad = pLdir.sub(cr.xyz);
        const cd = length(rad);
        If(cd.lessThan(0.185), () => {
          const radDir = rad.div(max(cd, float(0.0001)));
          const rn = cd.div(0.068);
          const coolAge = clamp(float(1.0).sub(cr.w), 0.0, 1.0);
          const slumpAmt = float(1.0).sub(reposeK.mul(0.52)).mul(float(0.68).add(coolAge.mul(0.32)));
          const lobe = float(0.82).add(
            float(0.18).mul(
              sin(radDir.x.mul(11.0).add(radDir.y.mul(7.0)).sub(radDir.z.mul(9.0)).add(pMicroF.mul(3.8))),
            ),
          );

          // 1. Slumped outer ejecta apron softened by angle-of-repose relaxation
          const apronReach = float(0.145).add(slumpAmt.mul(0.036));
          const slumpApron = smoothstep(0.056, 0.082, cd)
            .mul(float(1.0).sub(smoothstep(0.09, apronReach, cd)))
            .mul(lobe);
          const ejectaCol = mix(vec3(0.34, 0.28, 0.22), vec3(0.22, 0.18, 0.16), pMoist);
          col.assign(mix(col, ejectaCol, slumpApron.mul(0.58)));

          // 2. Inner slumped talus scree collar inside the steep crater wall
          const innerTalus = smoothstep(0.024, 0.048, cd).mul(
            float(1.0).sub(smoothstep(0.052, 0.072, cd)),
          );
          col.assign(mix(col, vec3(0.24, 0.2, 0.18), innerTalus.mul(slumpAmt).mul(0.42)));

          // 3. Scorched basalt floor & hot ejecta/scorch rim falloff
          const scar = float(1.0).sub(smoothstep(0.032, 0.115, cd));
          const rimD = cd.sub(0.068).mul(36.0);
          const rim = exp(rimD.mul(rimD).negate());
          const scorchCol = mix(vec3(0.08, 0.07, 0.07), vec3(0.19, 0.1, 0.06), rim.mul(cr.w));
          col.assign(mix(col, scorchCol, scar.mul(0.86)));
          const scorchHalo = rim.mul(float(0.55).add(cr.w.mul(0.45)));
          col.assign(mix(col, vec3(0.14, 0.085, 0.065), scorchHalo.mul(0.52)));

          // 4. Moisture-darkened crater bowl & glistening wet shoreline meniscus band
          const bowlMask = float(1.0).sub(smoothstep(0.015, 0.056, cd));
          const shoreDist = cd.sub(0.038).mul(48.0);
          const wetBand = exp(shoreDist.mul(shoreDist).negate());
          const cooledWet = clamp(float(1.0).sub(cr.w.mul(0.55)), 0.0, 1.0);
          const bowlWet = clamp(
            bowlMask.mul(0.65).add(wetBand.mul(0.85)).mul(localWetBase).mul(cooledWet),
            0.0,
            1.0,
          );
          col.mulAssign(float(1.0).sub(bowlWet.mul(0.32)));
          const shoreWetMix = clamp(
            wetBand.mul(localWetBase).mul(clamp(float(1.0).sub(cr.w.mul(0.7)), 0.0, 1.0)).mul(0.38),
            0.0,
            1.0,
          );
          col.assign(mix(col, vec3(0.05, 0.1, 0.13), shoreWetMix));
          craterWet.assign(max(craterWet, bowlWet));

          // 5. Hot molten core, incandescent rim & cooling outer ejecta embers
          const ejectaGlow = slumpApron.mul(0.24).mul(cr.w).mul(cr.w);
          craterGlow.addAssign(
            exp(cd.mul(cd).mul(-520.0)).mul(1.45).add(rim.mul(0.68)).add(ejectaGlow).mul(cr.w),
          );

          // 6. Analytical slumped rim slope perturbation (view-space normal tilt)
          const dRim = rn.sub(1.0);
          const dInner = rn.sub(0.62);
          const dOuter = rn.sub(1.42);
          const slopeR = dRim
            .mul(exp(dRim.mul(dRim).mul(-9.5)))
            .mul(-1.15)
            .add(dInner.mul(exp(dInner.mul(dInner).mul(-10.0))).mul(-0.42).mul(slumpAmt))
            .add(dOuter.mul(exp(dOuter.mul(dOuter).mul(-4.8))).mul(-0.55).mul(slumpAmt));
          const fadeN = min(float(1.0), cr.w.mul(2.2));
          const tComp = dot(radDir, lTanN);
          const bComp = dot(radDir, lBitN);
          craterSlopeN.addAssign(
            vTanN.mul(tComp).add(vBitN.mul(bComp)).mul(slopeR).mul(fadeN).mul(0.55),
          );
        });
      });
    });
    pCraterGlow.assign(craterGlow);
    pCraterSlopeN.assign(craterSlopeN);
    pCraterWet.assign(craterWet);

    If(voxCraterRim.greaterThan(0.01), () => {
      col.assign(mix(col, vec3(0.14, 0.12, 0.13), voxCraterRim.mul(0.78)));
    });

    // True displaced relief self-shading & synchronized swirling cloud shadows
    const wn = displacedWN;
    const sunDirN = safeNormalize(uSunDir);
    const sunDotCol = dot(wn, sunDirN);
    const sunDotRad = dot(wRad, sunDirN);
    pWorldNorm.assign(wn);
    pSunDirN.assign(sunDirN);
    pSunDot.assign(sunDotCol);
    pSunDotRad.assign(sunDotRad);

    // Hypsometric relief shading: accentuates sunlit mountain slopes vs cool alpine back-slopes
    // and darkens steep cliff crevices so mountains read unmistakably in 3D from any orbit angle.
    const landReliefMask = smoothstep(-0.15, 0.45, pRelH);
    const reliefDelta = clamp(sunDotCol.sub(sunDotRad), float(-0.75), float(0.75));
    const shadowFaceAmt = clamp(reliefDelta.negate().mul(0.85), float(0.0), float(0.48)).mul(landReliefMask);
    const litFaceAmt = clamp(reliefDelta.mul(0.3), float(0.0), float(0.22)).mul(landReliefMask);
    const slopeCreviceAo = mix(
      float(1.0),
      float(0.84),
      smoothstep(0.14, 0.56, realSlope).mul(landReliefMask),
    );
    col.assign(mix(col, col.mul(vec3(0.58, 0.65, 0.78)), shadowFaceAmt));
    col.mulAssign(float(1.0).add(litFaceAmt).mul(slopeCreviceAo));

    If(
      uFastPath
        .lessThan(0.5)
        .and(uCloudShadow.greaterThan(0.01))
        .and(uCloudOpacity.greaterThan(0.01))
        .and(sunDotRad.greaterThan(-0.05))
        .and(pRelH.greaterThan(-0.3)),
      () => {
        const cShade = _bCloudFieldFast(
          safeNormalize(pLdir.add(sunDirN.mul(0.016))),
          uTime,
          uCloudCover,
        )
          .mul(smoothstep(-0.05, 0.35, sunDotRad))
          .mul(uCloudShadow)
          .mul(clamp(uCloudOpacity, 0.0, 1.2));
        col.mulAssign(float(1.0).sub(cShade.mul(0.42)));
      },
    );

    // Solar eclipse umbral shadow
    If(uEclipse.greaterThan(0.01), () => {
      const umbra = smoothstep(0.55, 0.96, sunDotRad).mul(uEclipse);
      col.mulAssign(float(1.0).sub(umbra.mul(0.68)));
    });

    // Total Core Voxelization: 3D micro-voxel blocks, beveled seams, corner AO,
    // Minerust-inspired Brick-DF soft shadow & 1-bounce warm/biolum GI approximation.
    pVoxNormTilt.assign(vec3(0.0));
    pVoxBrickGi.assign(vec3(0.0));
    pVoxBevel.assign(float(0.0));
    If(uVoxelStrength.greaterThan(0.01), () => {
      const vs = clamp(uVoxelStrength, float(0.0), float(1.0));
      const voxPos = pLdir.mul(float(PLANET_RADIUS).add(vEdenDispH)).mul(1.75);
      const voxId = floor(voxPos);
      const voxFrac = fract(voxPos);
      const ap = abs(pLdir);
      const fxy = min(
        min(voxFrac.x, float(1.0).sub(voxFrac.x)),
        min(voxFrac.y, float(1.0).sub(voxFrac.y)),
      );
      const fxz = min(
        min(voxFrac.x, float(1.0).sub(voxFrac.x)),
        min(voxFrac.z, float(1.0).sub(voxFrac.z)),
      );
      const fyz = min(
        min(voxFrac.y, float(1.0).sub(voxFrac.y)),
        min(voxFrac.z, float(1.0).sub(voxFrac.z)),
      );
      const isYFace = ap.y.greaterThanEqual(ap.x).and(ap.y.greaterThanEqual(ap.z));
      const isXFace = ap.x.greaterThanEqual(ap.z);
      const edgeDist = select(isYFace, fxz, select(isXFace, fyz, fxy));

      // Spherical terrace riser seams matching positionNode step (0.38) and half-step phase (+0.19)
      const tFrac = fract(vEdenDispH.add(float(TERRACE_STEP * 0.5)).div(float(TERRACE_STEP)));
      const tEdge = min(tFrac, float(1.0).sub(tFrac));
      const terraceRiserDark = mix(float(0.62), float(1.0), smoothstep(float(0.0), float(0.2), tEdge));
      const seam = smoothstep(float(0.0), float(0.09), edgeDist).mul(terraceRiserDark);
      const bevelHi = smoothstep(float(0.065), float(0.13), edgeDist).mul(
        float(1.0).sub(smoothstep(float(0.13), float(0.24), edgeDist)),
      );
      pVoxBevel.assign(bevelHi.mul(vs));

      // Subtle per-voxel lightness jitter + terrace riser corner AO
      const voxJitter = _bHash3(voxId).sub(0.5).mul(0.13);
      const cornerAo = mix(float(0.76), float(1.0), smoothstep(float(0.0), float(0.2), edgeDist)).mul(
        mix(float(0.7), float(1.0), smoothstep(float(0.0), float(0.28), tFrac)),
      );
      const voxColMul = float(1.0)
        .add(voxJitter)
        .mul(mix(float(0.8), float(1.0), seam))
        .mul(cornerAo);
      col.mulAssign(mix(float(1.0), voxColMul, vs));

      // Flat-voxel stepped micro-normal tilt + beveled edge chamfer in view space
      const cellCenter = voxFrac.sub(0.5);
      const stepU = floor(dot(cellCenter, lTanN).mul(2.0).add(0.5)).mul(0.16);
      const stepV = floor(dot(cellCenter, lBitN).mul(2.0).add(0.5)).mul(0.16);
      const bevelSlope = float(1.0).sub(seam).mul(0.38);
      pVoxNormTilt.assign(
        vTanN
          .mul(stepU.add(cellCenter.x.mul(bevelSlope)))
          .add(vBitN.mul(stepV.add(cellCenter.z.mul(bevelSlope))))
          .mul(vs),
      );

      // Minerust-inspired Brick-DF soft shadow & 1-bounce warm sunlight / bioluminescent GI
      If(uFastPath.lessThan(0.5), () => {
        const sunTan = safeNormalize(sunDirN.sub(wn.mul(sunDotCol)));
        const hCurr = _bVnoise3(floor(pLdir.mul(42.0)).mul(0.45));
        const hTap1 = _bVnoise3(floor(safeNormalize(pLdir.add(sunTan.mul(0.018))).mul(42.0)).mul(0.45));
        const hTap2 = _bVnoise3(floor(safeNormalize(pLdir.add(sunTan.mul(0.044))).mul(42.0)).mul(0.45));
        const occ1 = max(float(0.0), hTap1.sub(hCurr).sub(0.08)).mul(1.8);
        const occ2 = max(float(0.0), hTap2.sub(hCurr).sub(0.14)).mul(1.1);
        const sunUpVis = smoothstep(float(-0.08), float(0.28), sunDotCol);
        const brickShadow = mix(
          float(1.0),
          clamp(float(1.0).sub(occ1.add(occ2).mul(0.42)), float(0.54), float(1.0)),
          sunUpVis.mul(vs),
        );
        col.mulAssign(brickShadow);

        // 1-bounce warm sunlight GI in occluded crevices + night bioluminescent GI
        const bounceAo = float(1.0).sub(cornerAo).mul(0.55).add(float(1.0).sub(brickShadow).mul(0.7));
        const warmBounce = mix(vec3(0.42, 0.3, 0.16), col.mul(1.1), float(0.42))
          .mul(sunUpVis)
          .mul(bounceAo)
          .mul(0.12);
        const nightGiVis = max(revSmooth(0.14, -0.22, sunDotRad), uEclipse.mul(0.75));
        const bioMask = smoothstep(float(0.42), float(0.74), pMoist)
          .mul(smoothstep(float(0.38), float(0.72), pTemp))
          .add(pBankMask.mul(0.65));
        const bioBounce = vec3(0.08, 0.88, 0.82)
          .mul(nightGiVis)
          .mul(clamp(bioMask, float(0.0), float(1.0)))
          .mul(bounceAo)
          .mul(uBiolum)
          .mul(0.22);
        pVoxBrickGi.assign(warmBounce.add(bioBounce).mul(vs));
      });
    });

    col.mulAssign(float(0.91).add(pFineF.mul(0.16)));
    return clamp(col, 0.0, 1.0);
  })();

  // True post-displacement view-space normal + analytical tangent-space micro-normal perturbation
  mat.normalNode = Fn(() => {
    const viewDispN = mat3(cameraViewMatrix).mul(pDisplacedWN);
    const n = safeNormalize(negateOnBackSide(viewDispN)).toVar();
    If(uFastPath.lessThan(0.5).and(pRelH.greaterThan(-0.25)), () => {
      const bIsRock = clamp(
        smoothstep(0.055, 0.24, pRealSlope).add(smoothstep(2.2, 3.8, pRelH)),
        0.0,
        1.0,
      );
      const bRiverSmooth = float(1.0).sub(smoothstep(0.18, 0.55, vEdenBioB.x));
      const lT = safeNormalize(vEdenLocalTan);
      const lB = safeNormalize(vEdenLocalBit);
      const eps = mix(float(0.0045), float(0.00085), pCloseFade);
      const h0 = _edenMicroHeight(pLdir, pIsDry, bIsRock, pCloseFade);
      const hT = _edenMicroHeight(safeNormalize(pLdir.add(lT.mul(eps))), pIsDry, bIsRock, pCloseFade);
      const hB = _edenMicroHeight(safeNormalize(pLdir.add(lB.mul(eps))), pIsDry, bIsRock, pCloseFade);
      const vBump = safeNormalize(vEdenViewTan)
        .mul(hT.sub(h0))
        .add(safeNormalize(vEdenViewBit).mul(hB.sub(h0)));
      const bumpPower = mix(float(0.22), float(0.52), max(bIsRock, pIsDry.mul(0.8)))
        .mul(mix(float(1.0), float(1.48), pCloseFade))
        .mul(bRiverSmooth);
      n.assign(safeNormalize(n.sub(vBump.mul(bumpPower.mul(4.2)))));
    });
    // Flat-voxel stepped normal tilt + chamfered bevel slope
    n.assign(safeNormalize(n.add(pVoxNormTilt)));
    // Always apply analytical slumped crater-rim slope tilt (single vector op, zero extra loops).
    n.assign(safeNormalize(n.sub(pCraterSlopeN)));
    return n;
  })();

  // Emissive: river spec glint, rain wet sheen, crater bowl wetness, magma veins, night settlements/campfires, bioluminescence, craters
  mat.emissiveNode = Fn(() => {
    const wn = pWorldNorm;
    const sunDirN = pSunDirN;
    const sunDot = pSunDot;
    // Use planet-wide radial sun elevation (pSunDotRad) so daytime mountain shadow faces never trigger night glow
    const nightMask = max(revSmooth(0.14, -0.24, pSunDotRad), uEclipse.mul(0.78));
    const em = vec3(0.0).toVar();

    // Minerust Brick-DF 1-bounce GI + sunlit micro-voxel bevel highlight
    em.addAssign(pVoxBrickGi);
    If(pVoxBevel.greaterThan(0.005), () => {
      const bSunLit = smoothstep(float(0.05), float(0.45), sunDot).mul(
        float(1.0).sub(uEclipse.mul(0.72)),
      );
      em.addAssign(vec3(0.95, 0.96, 0.92).mul(pVoxBevel).mul(bSunLit).mul(0.048));
    });

    // Sparkling specular sunlight reflection on meandering rivers
    If(pRiverMask.greaterThan(0.05).and(sunDot.greaterThan(-0.05)), () => {
      const rView = safeNormalize(cameraPosition.sub(vEdenWorldPos));
      const rHalf = safeNormalize(sunDirN.add(rView));
      const rSpec = safePow(clamp(dot(wn, rHalf), 0.0001, 1.0), 48.0);
      em.addAssign(
        vec3(0.85, 0.96, 1.0)
          .mul(rSpec)
          .mul(pRiverMask)
          .mul(smoothstep(-0.05, 0.3, sunDot))
          .mul(float(1.0).sub(uEclipse.mul(0.8)))
          .mul(0.75),
      );
    });

    // Rain-slicked wet ground specular sheen
    If(
      uRainWetness
        .greaterThan(0.02)
        .and(pRelH.greaterThan(-0.05))
        .and(pIceFinal.lessThan(0.65)),
      () => {
        const wView = safeNormalize(cameraPosition.sub(vEdenWorldPos));
        const wFres = safePow(clamp(float(1.0).sub(abs(dot(wn, wView))), 0.0001, 1.0), 3.4);
        const wHalf = safeNormalize(sunDirN.add(wView));
        const wSpec = safePow(clamp(dot(wn, wHalf), 0.0001, 1.0), 38.0).mul(
          smoothstep(-0.05, 0.25, sunDot),
        );
        const puddle = smoothstep(0.32, 0.78, pFineF);
        em.addAssign(
          uSkyHorizonCol
            .mul(wFres.mul(0.34))
            .add(vec3(0.88, 0.95, 1.0).mul(wSpec.mul(0.42)))
            .mul(uRainWetness)
            .mul(float(0.45).add(puddle.mul(0.55)))
            .mul(float(1.0).sub(pIceFinal)),
        );
      },
    );

    // Damp crater bowl & wet shoreline meniscus Fresnel/specular glint
    If(pCraterWet.greaterThan(0.02), () => {
      const cwView = safeNormalize(cameraPosition.sub(vEdenWorldPos));
      const cwHalf = safeNormalize(sunDirN.add(cwView));
      const cwSpec = safePow(clamp(dot(wn, cwHalf), 0.0001, 1.0), 42.0).mul(
        smoothstep(-0.05, 0.25, sunDot),
      );
      const cwOmv = clamp(float(1.0).sub(abs(dot(wn, cwView))), 0.0, 1.0);
      const cwFres3 = cwOmv.mul(cwOmv).mul(cwOmv);
      em.addAssign(
        uSkyHorizonCol
          .mul(cwFres3.mul(0.28))
          .add(vec3(0.88, 0.96, 1.0).mul(cwSpec.mul(0.45)))
          .mul(pCraterWet)
          .mul(float(1.0).sub(uEclipse.mul(0.75))),
      );
    });

    // Volcanic magma veins along active tectonic ridges
    If(pVolcMask.greaterThan(0.15), () => {
      const vein = smoothstep(0.72, 0.92, pFineF);
      em.addAssign(
        vec3(1.0, 0.32, 0.05)
          .mul(pVolcMask)
          .mul(vein)
          .mul(float(0.45).add(nightMask.mul(0.85))),
      );
    });

    // Night-side terminator & eclipse illumination
    If(nightMask.greaterThan(0.002).and(pRelH.greaterThan(-0.2)), () => {
      const nightEmit = vec3(0.0).toVar();

      If(uNightGlow.greaterThan(0.002), () => {
        const sparkle = float(0.65).add(
          float(0.35)
            .mul(sin(pLdir.x.mul(130.0).add(pLdir.y.mul(95.0))))
            .mul(cos(pLdir.z.mul(115.0))),
        );
        const flicker = float(0.88).add(
          float(0.12).mul(sin(uTime.mul(5.2).add(pLdir.x.mul(31.0)).add(pLdir.z.mul(27.0)))),
        );
        If(uHotspots.element(int(0)).w.greaterThan(0.01), () => {
          const maxHotspots = select(uFastPath.greaterThan(0.5), int(6), int(16));
          Loop({ start: 0, end: 16, type: 'int' }, ({ i }) => {
            If(i.greaterThanEqual(maxHotspots), () => {
              Break();
            });
            const hs = uHotspots.element(i);
            If(hs.w.greaterThan(0.01), () => {
              const d = length(pLdir.sub(hs.xyz));
              const core = exp(d.mul(d).mul(-340.0));
              const halo = exp(d.mul(d).mul(-58.0));
              const hsCol = select(
                hs.w.greaterThan(1.25),
                vec3(1.0, 0.42, 0.1),
                vec3(1.0, 0.74, 0.34),
              );
              nightEmit.addAssign(
                hsCol
                  .mul(core.mul(1.4).add(halo.mul(0.48).mul(sparkle)))
                  .mul(min(float(2.0), hs.w))
                  .mul(flicker),
              );
            });
          });
        });

        const habitable = smoothstep(0.08, 0.42, pRelH)
          .mul(float(1.0).sub(smoothstep(1.8, 3.2, pRelH)))
          .mul(smoothstep(0.24, 0.55, pTemp));
        const cluster = smoothstep(0.46, 0.86, pMicroF);
        const dots = smoothstep(0.58, 0.92, pFineF.mul(sparkle));
        nightEmit.addAssign(
          vec3(1.0, 0.72, 0.32)
            .mul(habitable)
            .mul(cluster.add(pBankMask.mul(0.7)))
            .mul(dots)
            .mul(float(0.45).add(uCivGlow.mul(0.95)))
            .mul(uNightGlow),
        );
      });

      // Avatar-style living rainforest & river bioluminescence
      If(uBiolum.greaterThan(0.005), () => {
        const lushBio = smoothstep(0.46, 0.76, pMoist)
          .mul(smoothstep(0.42, 0.74, pTemp))
          .mul(smoothstep(0.05, 0.38, pRelH))
          .mul(float(1.0).sub(smoothstep(2.0, 3.2, pRelH)));
        const bioVeins = smoothstep(0.5, 0.86, pFineF);
        const bioPulse = float(0.62).add(
          float(0.38).mul(sin(uTime.mul(1.85).add(pLdir.x.mul(18.0)).add(pLdir.z.mul(15.0)))),
        );
        const bioCol = mix(
          vec3(0.08, 0.96, 0.86),
          vec3(0.46, 0.36, 1.0),
          smoothstep(0.35, 0.8, pMicroF),
        );
        const groundBioBoost = float(1.0).add(pCloseFade.mul(0.65));
        nightEmit.addAssign(
          bioCol
            .mul(
              lushBio
                .mul(bioVeins)
                .mul(0.48)
                .add(pRiverMask.mul(0.38))
                .add(pBankMask.mul(0.26)),
            )
            .mul(bioPulse)
            .mul(groundBioBoost)
            .mul(uBiolum),
        );
      });

      em.addAssign(nightEmit.mul(nightMask));
    });

    // Molten meteor & voxel crater glow (accumulated once in colorNode loops)
    If(pCraterGlow.greaterThan(0.005), () => {
      const magmaCol = mix(
        vec3(1.0, 0.24, 0.04),
        vec3(1.0, 0.84, 0.36),
        clamp(pCraterGlow.mul(0.75), 0.0, 1.0),
      );
      em.addAssign(magmaCol.mul(pCraterGlow.mul(1.5)));
    });

    return em;
  })();

  // Bruneton-inspired Rayleigh + Mie aerial perspective haze (three-geospatial MIT concept)
  mat.outputNode = Fn(() => {
    const outCol = output.rgb.toVar();
    If(uSurfaceBlend.greaterThan(0.01).and(uFogIntensity.greaterThan(0.005)), () => {
      const camDist = length(cameraPosition.sub(vEdenWorldPos));
      const altDecay = exp(max(float(0.0), pRelH).mul(-0.18));
      const optDepth = max(float(0.0), camDist.sub(5.0)).mul(0.024).mul(uFogIntensity).mul(
        mix(float(0.62), float(1.0), altDecay),
      );
      const hazeAmt = float(1.0).sub(exp(optDepth.negate())).mul(uSurfaceBlend);
      const hRay = safeNormalize(vEdenWorldPos.sub(cameraPosition));
      const sunDirN = pSunDirN;
      const cosTheta = dot(hRay, sunDirN);
      const rayleighPhase = float(0.75).mul(float(1.0).add(cosTheta.mul(cosTheta)));
      const hMie = safePow(clamp(cosTheta, 0.0, 1.0), 5.0);
      const hSunElev = dot(safeNormalize(cameraPosition), sunDirN);
      const hSunVis = smoothstep(-0.16, 0.24, hSunElev);
      const twT = hSunElev.sub(0.02).mul(5.0);
      const twilight = exp(twT.mul(twT).negate()).mul(float(1.0).sub(uEclipse.mul(0.7)));
      const rayleighTint = mix(uSkyHorizonCol, vec3(0.42, 0.72, 1.0), clamp(rayleighPhase.mul(0.28), 0.0, 0.45));
      const mieTint = mix(vec3(1.0, 0.84, 0.56), vec3(1.0, 0.48, 0.18), twilight);
      const hCol = rayleighTint.add(
        mieTint
          .mul(hMie.mul(0.36).add(twilight.mul(0.14)))
          .mul(hSunVis)
          .mul(float(1.0).sub(uRainWetness.mul(0.65))),
      );
      outCol.assign(mix(outCol, hCol, clamp(hazeAmt.mul(0.82), 0.0, 0.88)));
    });
    return vec4(outCol, output.a);
  })();

  mat.uniforms = terrainUniforms;
  mat.customProgramCacheKey = () => 'eden-living-biomes-v11';
  return mat;
}

// ---------------------------------------------------------------------------
// 3. Planet Water Material (L17025-17235) — Poseidon-inspired TSL/WebGPU ocean
// ---------------------------------------------------------------------------
export function createPlanetWaterMaterial(waterUniforms = {}) {
  const uTime = toUniformNode(waterUniforms, 'uTime', 0.0, 'float');
  const uSunDir = toUniformNode(waterUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));
  const uRelief = toUniformNode(waterUniforms, 'uRelief', 1.15, 'float');
  const uWaterHeight = toUniformNode(waterUniforms, 'uWaterHeight', 0.3, 'float');
  const uNightGlow = toUniformNode(waterUniforms, 'uNightGlow', 1.0, 'float');
  const uEclipse = toUniformNode(waterUniforms, 'uEclipse', 0.0, 'float');
  const uCloudShadow = toUniformNode(waterUniforms, 'uCloudShadow', 0.48, 'float');
  const uCloudCover = toUniformNode(waterUniforms, 'uCloudCover', 0.48, 'float');
  const uCloudOpacity = toUniformNode(waterUniforms, 'uCloudOpacity', 0.88, 'float');
  const uSeason = toUniformNode(waterUniforms, 'uSeason', 0.25, 'float');
  const uTempOffset = toUniformNode(waterUniforms, 'uTempOffset', 0.0, 'float');
  const uBiolum = toUniformNode(waterUniforms, 'uBiolum', 1.0, 'float');
  const uSurfaceBlend = toUniformNode(waterUniforms, 'uSurfaceBlend', 0.0, 'float');
  const uFogIntensity = toUniformNode(waterUniforms, 'uFogIntensity', 1.0, 'float');
  const uSkyHorizonCol = toUniformNode(
    waterUniforms,
    'uSkyHorizonCol',
    new Color(0.56, 0.8, 0.94),
  );
  const uSkyZenithCol = toUniformNode(
    waterUniforms,
    'uSkyZenithCol',
    new Color(0.09, 0.32, 0.65),
  );
  // Keep bound so callers can mutate them without throwing
  toUniformNode(waterUniforms, 'uUnderwater', 0.0, 'float');
  toUniformNode(waterUniforms, 'uSeedOffset', new Vector3(0, 0, 0));
  toUniformNode(waterUniforms, 'uSeedFreq', 1.0, 'float');
  const uFastPath = toUniformNode(waterUniforms, 'uFastPath', 0.0, 'float');
  const uVoxelStrength = toUniformNode(waterUniforms, 'uVoxelStrength', 1.0, 'float');

  const aTerrainH = attribute('aTerrainH', 'float');

  // Shared fragment-stage properties written once in colorNode and reused in opacityNode, normalNode & emissiveNode
  const pDepth = property('float', 'edenW_depth');
  const pW1 = property('float', 'edenW_w1');
  const pW2 = property('float', 'edenW_w2');
  const pW3 = property('float', 'edenW_w3');
  const pW4 = property('float', 'edenW_w4');
  const pW5 = property('float', 'edenW_w5');
  const pRipple = property('float', 'edenW_ripple');
  const pSeaIce = property('float', 'edenW_seaIce');
  const pSwellCrest = property('float', 'edenW_swellCrest');
  const pGradU = property('float', 'edenW_gradU');
  const pGradV = property('float', 'edenW_gradV');
  const pFoamMask = property('float', 'edenW_foamMask');
  const pWTemp = property('float', 'edenW_temp');

  const mat = new MeshPhongNodeMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.93,
    specular: 0x334455,
    shininess: 32,
    side: DoubleSide,
  });

  const wld = safeNormalize(positionGeometry);
  const wTan = safeNormalize(
    cross(wld, select(abs(wld.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))),
  );
  const wBit = cross(wld, wTan);
  const mv3 = mat3(modelViewMatrix);
  const mw3 = mat3(modelWorldMatrix);

  // Apply identical terrain relief floor clamp (-3.2 / -2.2) + 0.38m uVoxelStrength terrace
  // quantization so shoreline foam, shallow water alpha & wave damping match the rendered coast.
  const waterBaseH = max(float(MIN_BASE_H), aTerrainH);
  const waterRawH = max(float(MIN_DISP_H), waterBaseH.mul(uRelief));
  const waterQuantStepH = floor(waterRawH.div(float(TERRACE_STEP)).add(0.5)).mul(float(TERRACE_STEP));
  const waterVoxWeight = select(
    uVoxelStrength.greaterThan(0.01),
    clamp(uVoxelStrength, float(0.0), float(1.0)),
    float(0.0),
  );
  const waterTerrainQuantH = max(float(MIN_DISP_H), mix(waterRawH, waterQuantStepH, waterVoxWeight));

  const vWaterLocalDir = varying(wld, 'vWaterLocalDir');
  const vWaterWorldPos = varying(
    modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz,
    'vWaterWorldPos',
  );
  const vWaterWorldNorm = varying(safeNormalize(mw3.mul(normalGeometry)), 'vWaterWorldNorm');
  const vWaterLocalTan = varying(wTan, 'vWaterLocalTan');
  const vWaterLocalBit = varying(wBit, 'vWaterLocalBit');
  const vWaterViewTan = varying(safeNormalize(mv3.mul(wTan)), 'vWaterViewTan');
  const vWaterViewBit = varying(safeNormalize(mv3.mul(wBit)), 'vWaterViewBit');
  const vWaterTerrainQuantH = varying(waterTerrainQuantH, 'vWaterTerrainQuantH');

  // Non-collinear directional swell & chop wave vectors (unit-sphere projection avoids pole pinch)
  const kSwell1 = vec3(0.84, 0.22, 0.49);
  const kSwell2 = vec3(-0.56, 0.62, 0.55);
  const kChop1 = vec3(0.31, -0.78, 0.54);
  const kChop2 = vec3(-0.74, -0.35, -0.57);
  const kCap1 = vec3(0.67, 0.52, -0.53);
  const kCap2 = vec3(-0.42, 0.71, -0.56);

  // Subtle shoreline-safe stepped voxel wave elevation displacement
  mat.positionNode = Fn(() => {
    const p = positionGeometry.toVar();
    const vDepth = max(float(0.0), uWaterHeight.sub(waterTerrainQuantH));
    If(uVoxelStrength.greaterThan(0.01), () => {
      const vs = clamp(uVoxelStrength, float(0.0), float(1.0));
      const deepMask = smoothstep(float(0.08), float(0.5), vDepth);
      const qDir = floor(wld.mul(float(PLANET_RADIUS)).mul(1.55)).div(float(PLANET_RADIUS).mul(1.55));
      const wElev = sin(dot(qDir, kSwell1).mul(38.0).add(uTime.mul(1.48)))
        .mul(0.6)
        .add(sin(dot(qDir, kSwell2).mul(62.0).sub(uTime.mul(1.88))).mul(0.4));
      const wStep = floor(wElev.mul(3.0).add(0.5)).div(3.0);
      p.addAssign(wld.mul(wStep.mul(0.065).mul(deepMask).mul(vs)));
    });
    return p;
  })();

  mat.colorNode = Fn(() => {
    const wDir = safeNormalize(vWaterLocalDir);
    const lTan = safeNormalize(vWaterLocalTan);
    const lBit = safeNormalize(vWaterLocalBit);
    const depth = max(float(0.0), uWaterHeight.sub(vWaterTerrainQuantH)).toVar();
    const latNorm = abs(asin(clamp(wDir.y, -1.0, 1.0))).div(1.5708);

    const wCycle = fract(uSeason);
    const wWinT = wCycle.sub(0.78).mul(4.5);
    const wWinter = exp(wWinT.mul(wWinT).negate());
    const wTemp = clamp(
      float(1.0)
        .sub(safePow(latNorm, 1.15).mul(1.04))
        .add(uTempOffset)
        .sub(wWinter.mul(0.16)),
      0.0,
      1.0,
    );

    // Multi-spectrum directional ocean swells with deep-water dispersion speeds
    const ph1 = dot(wDir, kSwell1).mul(38.0).add(uTime.mul(1.48));
    const ph2 = dot(wDir, kSwell2).mul(62.0).sub(uTime.mul(1.88));
    const ph3 = dot(wDir, kChop1).mul(104.0).add(uTime.mul(2.52));
    const w1 = sin(ph1);
    const w2 = sin(ph2);
    const w3 = sin(ph3);
    const d1 = cos(ph1);
    const d2 = cos(ph2);
    const d3 = cos(ph3);

    // Analytical tangent-frame slope perturbation (zero axis-aligned grid artifacts)
    const gradU = d1
      .mul(dot(kSwell1, lTan))
      .mul(0.55)
      .add(d2.mul(dot(kSwell2, lTan)).mul(0.38))
      .add(d3.mul(dot(kChop1, lTan)).mul(0.24))
      .toVar();
    const gradV = d1
      .mul(dot(kSwell1, lBit))
      .mul(0.55)
      .add(d2.mul(dot(kSwell2, lBit)).mul(0.38))
      .add(d3.mul(dot(kChop1, lBit)).mul(0.24))
      .toVar();

    // Extra secondary chop band skipped on uFastPath for Mobile / Quest 3 / Low-Spec
    const chopExtra = float(0.0).toVar();
    If(uFastPath.lessThan(0.5), () => {
      const ph4 = dot(wDir, kChop2).mul(148.0).sub(uTime.mul(3.12));
      const c4 = sin(ph4);
      const dc4 = cos(ph4);
      chopExtra.assign(c4.mul(0.14));
      gradU.addAssign(dc4.mul(dot(kChop2, lTan)).mul(0.16));
      gradV.addAssign(dc4.mul(dot(kChop2, lBit)).mul(0.16));
    });

    // Domain-warped capillary ripples riding atop swell slopes (surface mode & underwater view)
    const w4 = float(0.0).toVar();
    const w5 = float(0.0).toVar();
    If(uSurfaceBlend.greaterThan(0.01).or(frontFacing.not()), () => {
      const capWarp = w1.mul(0.55).add(w2.mul(0.45));
      const pCap1 = dot(wDir, kCap1).mul(235.0).add(uTime.mul(3.25)).add(capWarp.mul(1.15));
      w4.assign(cos(pCap1));
      const dCap1 = sin(pCap1).negate();
      gradU.addAssign(dCap1.mul(dot(kCap1, lTan)).mul(0.28).mul(uSurfaceBlend));
      gradV.addAssign(dCap1.mul(dot(kCap1, lBit)).mul(0.28).mul(uSurfaceBlend));
      If(uFastPath.lessThan(0.5), () => {
        const pCap2 = dot(wDir, kCap2).mul(340.0).sub(uTime.mul(2.95)).sub(capWarp.mul(0.85));
        w5.assign(sin(pCap2));
        const dCap2 = cos(pCap2);
        gradU.addAssign(dCap2.mul(dot(kCap2, lTan)).mul(0.18).mul(uSurfaceBlend));
        gradV.addAssign(dCap2.mul(dot(kCap2, lBit)).mul(0.18).mul(uSurfaceBlend));
      });
    });

    const rippleRaw = w1
      .mul(0.38)
      .add(w2.mul(0.28))
      .add(w3.mul(0.18))
      .add(chopExtra)
      .add(w4.add(w5).mul(0.09).mul(uSurfaceBlend));
    const vsW = clamp(uVoxelStrength, float(0.0), float(1.0));
    const waveBlockP = wDir.mul(float(PLANET_RADIUS)).mul(1.55);
    const waveCellFrac = fract(waveBlockP);
    const wAp = abs(wDir);
    const wFxy = min(
      min(waveCellFrac.x, float(1.0).sub(waveCellFrac.x)),
      min(waveCellFrac.y, float(1.0).sub(waveCellFrac.y)),
    );
    const wFxz = min(
      min(waveCellFrac.x, float(1.0).sub(waveCellFrac.x)),
      min(waveCellFrac.z, float(1.0).sub(waveCellFrac.z)),
    );
    const wFyz = min(
      min(waveCellFrac.y, float(1.0).sub(waveCellFrac.y)),
      min(waveCellFrac.z, float(1.0).sub(waveCellFrac.z)),
    );
    const wIsY = wAp.y.greaterThanEqual(wAp.x).and(wAp.y.greaterThanEqual(wAp.z));
    const wIsX = wAp.x.greaterThanEqual(wAp.z);
    const wEdgeDist = select(wIsY, wFxz, select(wIsX, wFyz, wFxy));
    const wVoxSeam = smoothstep(float(0.0), float(0.085), wEdgeDist);
    const wVoxBevel = smoothstep(float(0.055), float(0.12), wEdgeDist).mul(
      float(1.0).sub(smoothstep(float(0.12), float(0.22), wEdgeDist)),
    );
    const rippleQuant = floor(rippleRaw.mul(5.0).add(0.5)).div(5.0);
    const ripple = mix(rippleRaw, rippleQuant, vsW);
    const depthStep = floor(depth.mul(2.5).add(0.5)).div(2.5);
    const effDepth = mix(depth, depthStep, vsW.mul(0.55));

    const seaIce = float(0.0).toVar();
    const iceNoise = float(0.5).toVar();
    If(latNorm.greaterThan(0.46).or(wTemp.lessThan(0.28)), () => {
      iceNoise.assign(_bVnoise3(wDir.mul(16.0)));
      seaIce.assign(
        revSmooth(0.18, 0.06, wTemp.add(iceNoise.sub(0.5).mul(0.12))).mul(
          smoothstep(0.58, 0.78, latNorm.add(wWinter.mul(0.12)).sub(uTempOffset.mul(0.35))),
        ),
      );
    });

    // Gerstner-inspired sharpened wave crest mask (t*t, zero pow(x, 2.0))
    const c1 = w1.mul(0.5).add(0.5);
    const c2 = w2.mul(0.5).add(0.5);
    const c3 = w3.mul(0.5).add(0.5);
    const swellSharp = c1.mul(c2).mul(float(0.75).add(c3.mul(0.35)));
    const swellCrest = swellSharp
      .mul(swellSharp)
      .mul(smoothstep(0.04, 0.36, depth))
      .mul(float(1.0).sub(seaIce));

    // Store shared water state once for opacityNode, normalNode, and emissiveNode
    pDepth.assign(depth);
    pW1.assign(w1);
    pW2.assign(w2);
    pW3.assign(w3);
    pW4.assign(w4);
    pW5.assign(w5);
    pRipple.assign(ripple);
    pSeaIce.assign(seaIce);
    pSwellCrest.assign(swellCrest);
    pGradU.assign(gradU);
    pGradV.assign(gradV);
    pWTemp.assign(wTemp);

    // Beer-Lambert exponential depth absorption blended with EDEN palette
    const abyss = vec3(0.014, 0.10, 0.26);
    const midSea = vec3(0.036, 0.31, 0.56);
    const shallow = vec3(0.08, 0.74, 0.8);
    const absorb = vec3(
      exp(effDepth.mul(-1.12)),
      exp(effDepth.mul(-0.36)),
      exp(effDepth.mul(-0.18)),
    );
    const oceanBase = mix(shallow, midSea, smoothstep(0.1, 1.4, effDepth)).toVar();
    oceanBase.assign(mix(oceanBase, abyss, smoothstep(1.3, 3.8, effDepth)));
    const beerTint = mix(abyss, vec3(0.1, 0.76, 0.84), absorb);
    const oceanCol = mix(oceanBase, beerTint, 0.38).toVar();

    // Subtle stepped voxel water block bevel & seam contrast
    oceanCol.mulAssign(mix(float(1.0), float(0.9).add(wVoxSeam.mul(0.1)), vsW));
    oceanCol.addAssign(vec3(0.16, 0.52, 0.62).mul(wVoxBevel).mul(vsW).mul(0.16).mul(float(1.0).sub(seaIce)));

    // Warm shallow coral reef beds (skipped on uFastPath > 0.5)
    const reefZone = float(1.0)
      .sub(smoothstep(0.08, 1.15, pDepth))
      .mul(smoothstep(0.46, 0.72, wTemp));
    If(uFastPath.lessThan(0.5).and(reefZone.greaterThan(0.01)), () => {
      const reefPat = _bVnoise3(wDir.mul(72.0));
      const coralTint = mix(
        vec3(0.16, 0.8, 0.72),
        vec3(0.92, 0.48, 0.56),
        smoothstep(0.55, 0.88, reefPat),
      );
      oceanCol.assign(
        mix(oceanCol, coralTint, reefZone.mul(smoothstep(0.32, 0.78, reefPat)).mul(0.46)),
      );
    });

    // Animated lacy shoreline foam + breaking secondary surf line
    const shoreBand = float(1.0).sub(smoothstep(0.02, 0.54, pDepth));
    const foamWave = smoothstep(
      0.26,
      0.82,
      float(0.5).add(
        float(0.5).mul(sin(pDepth.mul(26.0).sub(uTime.mul(2.4)).add(pRipple.mul(3.4)))),
      ),
    ).toVar();
    If(uFastPath.lessThan(0.5), () => {
      const surf2 = smoothstep(
        0.58,
        0.92,
        float(0.5).add(
          float(0.5).mul(sin(pDepth.mul(42.0).sub(uTime.mul(3.15)).add(pRipple.mul(4.8)))),
        ),
      );
      foamWave.assign(max(foamWave, surf2.mul(0.72)));
    });
    const shoreFoam = shoreBand
      .mul(float(0.42).add(foamWave.mul(0.58)))
      .mul(smoothstep(0.0, 0.06, pDepth.add(0.04)));

    // Dynamic steep-wave crest foam (whitecaps) broken up by frothy lace
    const crestMask = smoothstep(0.46, 0.84, swellCrest.add(chopExtra.mul(0.45))).toVar();
    If(crestMask.greaterThan(0.01), () => {
      const lace = float(0.65).toVar();
      If(uFastPath.lessThan(0.5), () => {
        lace.assign(
          smoothstep(
            0.28,
            0.78,
            _bVnoise3(wDir.mul(135.0).add(vec3(uTime.mul(0.28), uTime.mul(-0.18), 0.0))),
          ),
        );
      }).Else(() => {
        lace.assign(
          float(0.55).add(
            float(0.45).mul(sin(dot(wDir, kCap1).mul(160.0).add(uTime.mul(2.1)))),
          ),
        );
      });
      crestMask.mulAssign(lace).mulAssign(float(0.62).add(uSurfaceBlend.mul(0.32)));
    });
    const foamSmooth = clamp(max(shoreFoam, crestMask.mul(0.82)), 0.0, 1.0);
    // Crisp blocky shoreline & crest whitecap foam when uVoxelStrength > 0.01
    const foamBlock = smoothstep(float(0.32), float(0.48), foamSmooth);
    const foam = mix(foamSmooth, foamBlock, vsW);
    pFoamMask.assign(foam);
    oceanCol.assign(mix(oceanCol, vec3(0.89, 0.97, 1.0), foam.mul(0.82)));

    // Polar sea-ice floes
    If(pSeaIce.greaterThan(0.001), () => {
      const iceCol = mix(
        vec3(0.76, 0.9, 0.98),
        vec3(0.94, 0.98, 1.0),
        smoothstep(0.3, 0.8, iceNoise),
      );
      oceanCol.assign(mix(oceanCol, iceCol, pSeaIce));
    });

    // Cloud shadows & eclipse umbra (cloud shadow skipped on uFastPath > 0.5)
    const sunDirN = safeNormalize(uSunDir);
    const wSunDot = dot(safeNormalize(vWaterWorldNorm), sunDirN);
    If(
      uFastPath
        .lessThan(0.5)
        .and(uCloudShadow.greaterThan(0.01))
        .and(uCloudOpacity.greaterThan(0.01))
        .and(wSunDot.greaterThan(-0.05)),
      () => {
        const wc = _bCloudFieldFast(
          safeNormalize(wDir.add(sunDirN.mul(0.016))),
          uTime,
          uCloudCover,
        )
          .mul(smoothstep(-0.05, 0.35, wSunDot))
          .mul(uCloudShadow)
          .mul(clamp(uCloudOpacity, 0.0, 1.2));
        oceanCol.mulAssign(float(1.0).sub(wc.mul(0.36)));
      },
    );
    If(uEclipse.greaterThan(0.01), () => {
      oceanCol.mulAssign(float(1.0).sub(smoothstep(0.52, 0.95, wSunDot).mul(uEclipse).mul(0.65)));
    });

    return clamp(
      oceanCol.mul(float(0.94).add(float(0.07).mul(pRipple).mul(float(1.0).sub(pSeaIce)))),
      0.0,
      1.0,
    );
  })();

  mat.opacityNode = Fn(() => {
    const baseAlpha = mix(float(0.58), float(0.94), smoothstep(0.0, 1.15, pDepth));
    const foamyAlpha = max(baseAlpha, pFoamMask.mul(0.92));
    const frontAlpha = mix(foamyAlpha, float(0.98), pSeaIce);
    return select(frontFacing, frontAlpha, float(0.76));
  })();

  mat.normalNode = Fn(() => {
    const n = safeNormalize(negateOnBackSide(normalViewGeometry)).toVar();
    If(pSeaIce.lessThan(0.55), () => {
      const wBump = safeNormalize(vWaterViewTan)
        .mul(pGradU)
        .add(safeNormalize(vWaterViewBit).mul(pGradV));
      const foamCalm = float(1.0).sub(pFoamMask.mul(0.45));
      const amp = float(0.075)
        .add(uSurfaceBlend.mul(0.135))
        .mul(float(1.0).sub(pSeaIce))
        .mul(foamCalm);
      n.assign(safeNormalize(n.add(wBump.mul(amp))));
    });
    return n;
  })();

  mat.emissiveNode = Fn(() => {
    const wNorm = safeNormalize(vWaterWorldNorm);
    const wView = safeNormalize(cameraPosition.sub(vWaterWorldPos));
    const wSun = safeNormalize(uSunDir);
    const sunDot = dot(wNorm, wSun);
    const sunLit = smoothstep(-0.08, 0.32, sunDot).mul(float(1.0).sub(uEclipse.mul(0.85)));
    const em = vec3(0.0).toVar();

    If(frontFacing, () => {
      const foamCalm = float(1.0).sub(pFoamMask.mul(0.72));
      const halfVec = safeNormalize(wSun.add(wView));
      const ndoth = clamp(
        dot(wNorm, halfVec).add(pRipple.mul(float(0.04).add(uSurfaceBlend.mul(0.036)))),
        0.0001,
        1.0,
      );
      const glint = safePow(ndoth, 76.0)
        .mul(sunLit)
        .mul(float(1.0).sub(pSeaIce))
        .mul(foamCalm)
        .mul(float(0.72).add(uSurfaceBlend.mul(0.48)));
      const broadSpec = safePow(ndoth, 18.0)
        .mul(sunLit)
        .mul(float(1.0).sub(pSeaIce))
        .mul(foamCalm)
        .mul(0.18);

      // Schlick Fresnel (5th power via multiplications, zero pow()) for deep-water sky scattering
      const omv = clamp(float(1.0).sub(abs(dot(wNorm, wView))), 0.0, 1.0);
      const omv2 = omv.mul(omv);
      const fresSchlick = float(0.02).add(omv2.mul(omv2).mul(omv).mul(0.98));
      const orbitFres = mix(vec3(0.07, 0.25, 0.46), vec3(0.32, 0.76, 0.98), sunLit);
      const surfFres = mix(uSkyZenithCol, uSkyHorizonCol, 0.68);
      const fresCol = mix(orbitFres, surfFres, uSurfaceBlend)
        .mul(fresSchlick)
        .mul(float(0.36).add(uSurfaceBlend.mul(0.46)))
        .mul(float(1.0).sub(pSeaIce.mul(0.75)))
        .mul(foamCalm);

      // Poseidon-inspired subsurface forward-scatter glow on sunlit wave crests (turquoise/teal backlight)
      const backCos = clamp(dot(wView.negate(), wSun), 0.0, 1.0);
      const back2 = backCos.mul(backCos);
      const backFocus = float(0.28).add(back2.mul(back2).mul(0.72));
      const sssShallow = float(1.0).sub(smoothstep(0.15, 2.8, pDepth)).mul(0.35);
      const sssAmt = pSwellCrest
        .mul(float(0.55).add(uSurfaceBlend.mul(0.65)))
        .add(sssShallow.mul(float(0.4).add(pSwellCrest.mul(0.6))))
        .mul(backFocus)
        .mul(sunLit)
        .mul(float(1.0).sub(pSeaIce))
        .mul(float(1.0).sub(pFoamMask.mul(0.55)));
      const sssTint = mix(vec3(0.04, 0.62, 0.68), vec3(0.1, 0.92, 0.8), pWTemp);
      const sssGlow = sssTint.mul(sssAmt).mul(select(uFastPath.greaterThan(0.5), float(0.28), float(0.48)));

      const wNight = max(revSmooth(0.12, -0.25, sunDot), uEclipse.mul(0.74));
      const bioTide = float(1.0)
        .sub(smoothstep(0.04, 0.85, pDepth))
        .mul(float(0.52).add(pRipple.mul(0.48)))
        .mul(wNight)
        .mul(float(0.5).add(uBiolum.mul(0.65)))
        .mul(float(1.0).sub(pSeaIce));

      em.assign(
        vec3(1.0, 0.95, 0.84)
          .mul(glint.add(broadSpec))
          .add(fresCol)
          .add(sssGlow)
          .add(vec3(0.08, 0.94, 0.88).mul(bioTide.mul(0.46))),
      );
    }).Else(() => {
      // Underwater underside: Snell's window + sunlit wave caustics
      const upLook = abs(dot(wNorm, wView));
      const snell = smoothstep(0.28, 0.72, upLook);
      const caustic = safePow(
        clamp(float(0.5).add(float(0.5).mul(pW3.mul(0.55).add(pW4.mul(0.45)))), 0.0, 1.0),
        3.0,
      );
      const snellCol = mix(vec3(0.04, 0.36, 0.48), uSkyHorizonCol.mul(1.12), snell);
      em.assign(
        snellCol
          .mul(float(0.38).add(sunLit.mul(0.48)))
          .add(vec3(0.28, 0.92, 0.96).mul(caustic).mul(float(0.25).add(sunLit.mul(0.45)))),
      );
    });

    return em;
  })();

  mat.outputNode = Fn(() => {
    const outCol = output.rgb.toVar();
    If(
      uSurfaceBlend
        .greaterThan(0.01)
        .and(uFogIntensity.greaterThan(0.005))
        .and(frontFacing),
      () => {
        const wCamDist = length(cameraPosition.sub(vWaterWorldPos));
        const wHaze = float(1.0)
          .sub(exp(max(float(0.0), wCamDist.sub(5.0)).mul(-0.024).mul(uFogIntensity)))
          .mul(uSurfaceBlend);
        outCol.assign(mix(outCol, uSkyHorizonCol, clamp(wHaze.mul(0.78), 0.0, 0.86)));
      },
    );
    return vec4(outCol, output.a);
  })();

  mat.uniforms = waterUniforms;
  mat.customProgramCacheKey = () => 'eden-living-water-v12';
  return mat;
}

// ---------------------------------------------------------------------------
// 4. Swirling Cloud Deck Material (L17245-17350)
// ---------------------------------------------------------------------------
export function createSwirlingCloudDeckMaterial(cloudUniforms = {}, layerIndex = 0) {
  const uTime = toUniformNode(cloudUniforms, 'uTime', 0.0, 'float');
  const uSunDir = toUniformNode(cloudUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));
  const uCover = toUniformNode(cloudUniforms, 'uCover', 0.48, 'float');
  const uOpacity = toUniformNode(cloudUniforms, 'uOpacity', 0.88, 'float');
  const uEclipse = toUniformNode(cloudUniforms, 'uEclipse', 0.0, 'float');
  const uStormFlash = toUniformNode(cloudUniforms, 'uStormFlash', 0.0, 'float');
  const uSurfaceBlend = toUniformNode(cloudUniforms, 'uSurfaceBlend', 0.0, 'float');
  const uSkyHorizonCol = toUniformNode(
    cloudUniforms,
    'uSkyHorizonCol',
    new Color(0.56, 0.8, 0.94),
  );
  const uFastPath = toUniformNode(cloudUniforms, 'uFastPath', 0.0, 'float');
  // Each cloud layer gets its own uLayer uniform node (0 = cumulus, 1 = high cirrus).
  const uLayer = uniform(float(layerIndex), 'float');

  const vLocalDir = varying(safeNormalize(positionGeometry), 'vCloudLocalDir');
  const vWorldNorm = varying(
    safeNormalize(mat3(modelWorldMatrix).mul(normalGeometry)),
    'vCloudWorldNorm',
  );
  const vWorldPos = varying(
    modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz,
    'vCloudWorldPos',
  );

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

  mat.fragmentNode = Fn(() => {
    If(uOpacity.lessThanEqual(0.005), () => {
      Discard();
    });
    const d = safeNormalize(vLocalDir);
    const sun = safeNormalize(uSunDir);
    const wn = safeNormalize(vWorldNorm);
    const viewDir = safeNormalize(cameraPosition.sub(vWorldPos));

    const density = float(0.0).toVar();
    const selfShade = float(1.0).toVar();

    If(uLayer.lessThan(0.5), () => {
      If(uFastPath.greaterThan(0.5), () => {
        density.assign(_bCloudFieldFast(d, uTime, uCover));
      }).Else(() => {
        density.assign(_bCloudField(d, uTime, uCover));
      });
      If(density.lessThan(0.015), () => {
        Discard();
      });
      If(uFastPath.lessThan(0.5), () => {
        const sunSample = _bCloudFieldFast(safeNormalize(d.add(sun.mul(0.022))), uTime, uCover);
        selfShade.assign(clamp(float(1.0).sub(sunSample.sub(density).mul(0.85)), 0.56, 1.08));
      });
    }).Else(() => {
      const cd = vec3(d.x.mul(1.45), d.y.mul(2.4), d.z.mul(1.45));
      const w = _bVnoise3(cd.mul(2.1).add(vec3(uTime.mul(0.055), 0.0, uTime.mul(-0.04))));
      const wispy = _bVnoise3(
        cd.mul(4.6).add(vec3(w.mul(1.8).sub(uTime.mul(0.06)), 2.1, w.mul(1.2))),
      );
      density.assign(
        smoothstep(0.64, 0.88, wispy).mul(0.36).mul(clamp(uCover.add(0.2), 0.25, 1.1)),
      );
      If(density.lessThan(0.015), () => {
        Discard();
      });
    });

    const sunDot = dot(wn, sun);
    const dayLit = smoothstep(-0.22, 0.38, sunDot).mul(float(1.0).sub(uEclipse.mul(0.78)));
    const twilight = exp(sunDot.mul(sunDot).mul(-10.5)).mul(float(1.0).sub(uEclipse.mul(0.6)));

    const dayCol = vec3(0.88, 0.91, 0.96).mul(selfShade);
    const sunsetCol = vec3(1.0, 0.58, 0.3);
    const nightCol = vec3(0.08, 0.13, 0.24);

    const col = mix(nightCol, dayCol, dayLit).toVar();
    col.assign(mix(col, sunsetCol, twilight.mul(float(0.62).add(uSurfaceBlend.mul(0.24)))));

    If(uSurfaceBlend.greaterThan(0.01), () => {
      const silver = safePow(clamp(dot(viewDir.negate(), sun), 0.0, 1.0), 5.0)
        .mul(smoothstep(-0.14, 0.32, sunDot))
        .mul(float(1.0).sub(uEclipse.mul(0.8)));
      col.addAssign(
        mix(vec3(1.0, 0.94, 0.8), vec3(1.0, 0.68, 0.38), twilight)
          .mul(silver)
          .mul(float(1.0).sub(density.mul(0.55)))
          .mul(0.68)
          .mul(uSurfaceBlend),
      );
      const elevFade = float(1.0).sub(smoothstep(0.06, 0.42, abs(dot(wn, viewDir))));
      col.assign(mix(col, uSkyHorizonCol, elevFade.mul(0.42).mul(uSurfaceBlend)));
    });

    If(uFastPath.lessThan(0.5).and(uStormFlash.greaterThan(0.01)).and(uLayer.lessThan(0.5)), () => {
      const flashCell = smoothstep(0.76, 0.96, _bVnoise3(d.mul(8.0).add(floor(uTime.mul(6.0)))));
      col.addAssign(vec3(0.76, 0.9, 1.0).mul(flashCell).mul(uStormFlash).mul(1.4));
    });

    const ndotv = abs(dot(wn, viewDir));
    const limbFade = smoothstep(0.04, 0.28, ndotv);
    const alpha = clamp(
      density
        .mul(uOpacity)
        .mul(select(uLayer.lessThan(0.5), float(0.74), float(0.44)))
        .mul(limbFade),
      0.0,
      0.84,
    );
    If(alpha.lessThan(0.01), () => {
      Discard();
    });
    return vec4(clamp(col, 0.0, 1.0), alpha);
  })();

  mat.uniforms = { ...cloudUniforms, uLayer };
  return mat;
}

// ---------------------------------------------------------------------------
// 5. Outer Atmosphere Material (L17355-17405)
// ---------------------------------------------------------------------------
export function createAtmosphereOuterMaterial(atmosphereUniforms = {}) {
  const uIntensity = toUniformNode(atmosphereUniforms, 'uIntensity', 0.58, 'float');
  const uColor = toUniformNode(atmosphereUniforms, 'uColor', new Color(0.36, 0.74, 1.0));
  const uSunDir = toUniformNode(atmosphereUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));
  const uSurfaceBlend = toUniformNode(atmosphereUniforms, 'uSurfaceBlend', 0.0, 'float');
  const uFastPath = toUniformNode(atmosphereUniforms, 'uFastPath', 0.0, 'float');

  const vNormal = varying(safeNormalize(mat3(modelWorldMatrix).mul(normalGeometry)), 'vAtmoOutN');
  const vWorldPos = varying(
    modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz,
    'vAtmoOutWP',
  );

  const mat = new MeshBasicNodeMaterial({
    side: BackSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  mat.fragmentNode = Fn(() => {
    const orbitFade = float(1.0).sub(smoothstep(0.05, 0.85, uSurfaceBlend));
    If(orbitFade.lessThan(0.01), () => {
      Discard();
    });
    const n = safeNormalize(vNormal);
    const viewDir = safeNormalize(cameraPosition.sub(vWorldPos));
    const sunDirN = safeNormalize(uSunDir);
    const ndotv = abs(dot(n, viewDir));
    const rim = clamp(float(1.0).sub(ndotv), 0.0001, 1.0);

    const sunDot = dot(n, sunDirN);
    const dayFactor = smoothstep(-0.35, 0.45, sunDot);
    const twilight = exp(sunDot.mul(sunDot).mul(-10.5));

    // Rayleigh + Mie limb scattering (Bruneton-inspired horizon contrast & warm golden-amber twilight)
    const cosTheta = dot(viewDir.negate(), sunDirN);
    const rayleighP = float(0.75).mul(float(1.0).add(cosTheta.mul(cosTheta)));
    const mieBoost = float(0.0).toVar();
    If(uFastPath.lessThan(0.5), () => {
      mieBoost.assign(safePow(clamp(cosTheta, 0.0, 1.0), 5.0).mul(0.58));
    });
    const goldenAmber = vec3(1.0, 0.56, 0.22);
    const sunsetTint = mix(vec3(1.0, 0.42, 0.16), goldenAmber, clamp(rayleighP.mul(0.55), 0.0, 1.0));
    const nightTint = mix(uColor.mul(0.32), vec3(0.12, 0.42, 0.68), 0.5);
    const rayleighCol = mix(nightTint, uColor.mul(float(0.92).add(rayleighP.mul(0.22))), dayFactor).toVar();
    rayleighCol.assign(mix(rayleighCol, sunsetTint, twilight.mul(0.58)));
    rayleighCol.addAssign(goldenAmber.mul(mieBoost).mul(float(0.32).add(twilight.mul(0.75))));

    const edgeFade = smoothstep(0.02, 0.42, ndotv);
    const crispHorizon = smoothstep(0.0, 0.18, rim);
    const orbitGlow = safePow(rim, 2.35)
      .mul(edgeFade)
      .mul(edgeFade)
      .mul(float(0.65).add(crispHorizon.mul(0.35)))
      .mul(float(0.48).add(dayFactor.mul(0.88)).add(twilight.mul(0.48)).add(mieBoost.mul(0.35)));
    const alpha = clamp(orbitGlow.mul(uIntensity).mul(1.72).mul(orbitFade), 0.0, 0.92);
    return vec4(rayleighCol, alpha);
  })();

  mat.uniforms = atmosphereUniforms;
  return mat;
}

// ---------------------------------------------------------------------------
// 6. Inner Atmosphere Material (L17406-17438)
// ---------------------------------------------------------------------------
export function createAtmosphereInnerMaterial(atmosphereUniforms = {}) {
  const uIntensity = toUniformNode(atmosphereUniforms, 'uIntensity', 0.58, 'float');
  const uColor = toUniformNode(atmosphereUniforms, 'uColor', new Color(0.36, 0.74, 1.0));
  const uSunDir = toUniformNode(atmosphereUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));
  const uFastPath = toUniformNode(atmosphereUniforms, 'uFastPath', 0.0, 'float');

  const vNormal = varying(safeNormalize(mat3(modelWorldMatrix).mul(normalGeometry)), 'vAtmoInN');
  const vWorldPos = varying(
    modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz,
    'vAtmoInWP',
  );

  const mat = new MeshBasicNodeMaterial({
    side: FrontSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  mat.fragmentNode = Fn(() => {
    const camFade = smoothstep(52.8, 56.5, length(cameraPosition));
    If(camFade.lessThan(0.01), () => {
      Discard();
    });
    const n = safeNormalize(vNormal);
    const viewDir = safeNormalize(cameraPosition.sub(vWorldPos));
    const sunDirN = safeNormalize(uSunDir);
    const ndotv = clamp(dot(n, viewDir), 0.0, 1.0);
    const rim = clamp(float(1.0).sub(ndotv), 0.0001, 1.0);
    const sunDot = dot(n, sunDirN);
    const dayFactor = smoothstep(-0.25, 0.55, sunDot);
    const twilight = exp(sunDot.mul(sunDot).mul(-11.0));
    const mieForward = float(0.0).toVar();
    If(uFastPath.lessThan(0.5), () => {
      mieForward.assign(safePow(clamp(dot(viewDir.negate(), sunDirN), 0.0, 1.0), 4.0).mul(0.45));
    });
    const col = mix(uColor, vec3(1.0, 0.62, 0.28), twilight.mul(0.5)).toVar();
    col.addAssign(vec3(1.0, 0.72, 0.36).mul(mieForward).mul(float(0.25).add(twilight.mul(0.65))));
    const alpha = clamp(
      safePow(rim, 3.6)
        .mul(uIntensity)
        .mul(float(0.16).add(dayFactor.mul(0.44)).add(twilight.mul(0.24)))
        .mul(camFade),
      0.0,
      0.58,
    );
    return vec4(col, alpha);
  })();

  mat.uniforms = atmosphereUniforms;
  return mat;
}

// ---------------------------------------------------------------------------
// 7. Surface Sky Dome Material (Rayleigh + Mie + Aurora — L17440-17538)
// ---------------------------------------------------------------------------
export function createSurfaceSkyDomeMaterial(atmosphereUniforms = {}) {
  const uSunDir = toUniformNode(atmosphereUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));
  const uSkyHorizonCol = toUniformNode(
    atmosphereUniforms,
    'uSkyHorizonCol',
    new Color(0.56, 0.8, 0.94),
  );
  const uSkyZenithCol = toUniformNode(
    atmosphereUniforms,
    'uSkyZenithCol',
    new Color(0.09, 0.32, 0.65),
  );
  const uTime = toUniformNode(atmosphereUniforms, 'uTime', 0.0, 'float');
  const uSurfaceBlend = toUniformNode(atmosphereUniforms, 'uSurfaceBlend', 0.0, 'float');
  const uBiolum = toUniformNode(atmosphereUniforms, 'uBiolum', 1.0, 'float');
  const uEclipse = toUniformNode(atmosphereUniforms, 'uEclipse', 0.0, 'float');
  const uRainWetness = toUniformNode(atmosphereUniforms, 'uRainWetness', 0.0, 'float');

  const vWorldPos = varying(
    modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz,
    'vSkyWorldPos',
  );

  const mat = new MeshBasicNodeMaterial({
    side: BackSide,
    transparent: true,
    depthWrite: false,
  });

  mat.fragmentNode = Fn(() => {
    If(uSurfaceBlend.lessThan(0.005), () => {
      Discard();
    });
    const camUp = safeNormalize(cameraPosition);
    const ray = safeNormalize(vWorldPos.sub(cameraPosition));
    const sun = safeNormalize(uSunDir);

    const elev = dot(ray, camUp);
    const sunElev = dot(sun, camUp);
    const sunCos = dot(ray, sun);

    const twT = sunElev.sub(0.03).mul(5.2);
    const twilight = exp(twT.mul(twT).negate()).mul(
      float(1.0).sub(uEclipse.mul(0.65)),
    );
    const nightFac = max(revSmooth(0.1, -0.22, sunElev), uEclipse.mul(0.78));

    // Rayleigh zenith-to-horizon scattering curve
    const hCurve = safePow(clamp(float(1.0).sub(max(float(0.0), elev)), 0.0, 1.0), 2.35);
    const sky = mix(uSkyZenithCol, uSkyHorizonCol, hCurve).toVar();

    // Warm horizon band at sunset / dawn
    const horBand = exp(abs(elev).mul(-6.5));
    const goldenBand = vec3(1.0, 0.46, 0.16)
      .mul(twilight)
      .mul(horBand)
      .mul(float(0.45).add(clamp(sunCos.mul(0.5).add(0.5), 0.0, 1.0).mul(0.55)));
    sky.addAssign(goldenBand.mul(float(1.0).sub(uRainWetness.mul(0.65))));

    // Mie scattering halo + crisp solar disc
    const clearSky = float(1.0)
      .sub(uRainWetness.mul(0.72))
      .mul(float(1.0).sub(uEclipse.mul(0.88)));
    const sunAbove = smoothstep(-0.08, 0.05, sunElev).mul(smoothstep(-0.08, 0.04, elev));
    const mieWide = safePow(clamp(sunCos, 0.0, 1.0), 5.0).mul(0.34);
    const mieTight = safePow(clamp(sunCos, 0.0, 1.0), 48.0).mul(0.85);
    const sunDisc = smoothstep(0.9982, 0.9994, sunCos).mul(2.4);
    const sunTint = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.58, 0.22), twilight);
    sky.addAssign(sunTint.mul(mieWide.add(mieTight).add(sunDisc)).mul(sunAbove).mul(clearSky));

    // Below-horizon soft ground haze match
    const below = revSmooth(0.02, -0.22, elev);
    sky.assign(mix(sky, uSkyHorizonCol.mul(0.58), below.mul(0.72)));

    // Sweeping dual-layer Aurora Borealis curtains
    const auroraVis = nightFac
      .mul(smoothstep(0.06, 0.28, elev))
      .mul(float(1.0).sub(smoothstep(0.76, 0.96, elev)))
      .mul(float(0.45).add(clamp(uBiolum, 0.0, 2.0).mul(0.55)))
      .mul(float(1.0).sub(uRainWetness.mul(0.75)));
    const auroraBoost = float(0.0).toVar();

    If(auroraVis.greaterThan(0.005), () => {
      const eTan = safeNormalize(
        cross(
          camUp,
          select(abs(camUp.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0)),
        ),
      );
      const eBit = cross(camUp, eTan);
      const az = atan(dot(ray, eBit), dot(ray, eTan));
      const wA = sin(
        az
          .mul(2.5)
          .add(uTime.mul(0.24))
          .add(sin(az.mul(6.0).sub(uTime.mul(0.18))).mul(0.75)),
      );
      const wB = cos(
        az
          .mul(4.0)
          .sub(uTime.mul(0.31))
          .add(sin(az.mul(9.0).add(uTime.mul(0.22))).mul(0.45)),
      );

      const baseEl1 = float(0.22).add(wA.mul(0.08)).add(wB.mul(0.03));
      const d1 = elev.sub(baseEl1);
      const c1 = smoothstep(-0.022, 0.018, d1).mul(exp(max(float(0.0), d1).mul(-5.2)));
      const rays1 = float(0.45).add(
        float(0.55).mul(sin(az.mul(38.0).add(uTime.mul(0.9)).add(wA.mul(4.5)))),
      );
      const rays1b = float(0.65).add(
        float(0.35).mul(cos(az.mul(74.0).sub(uTime.mul(1.2)).add(wB.mul(3.0)))),
      );
      const env1 = smoothstep(-0.3, 0.55, sin(az.mul(1.5).add(0.8).add(wB.mul(0.4))));
      const band1 = c1.mul(rays1).mul(rays1b).mul(env1);

      const baseEl2 = float(0.38).add(wB.mul(0.075)).sub(wA.mul(0.04));
      const d2 = elev.sub(baseEl2);
      const c2 = smoothstep(-0.025, 0.02, d2).mul(exp(max(float(0.0), d2).mul(-6.0)));
      const rays2 = float(0.5).add(
        float(0.5).mul(sin(az.mul(46.0).sub(uTime.mul(1.1)).add(wB.mul(5.0)))),
      );
      const band2 = c2.mul(rays2).mul(0.68);

      auroraBoost.assign(clamp(band1.mul(1.35).add(band2).mul(auroraVis), 0.0, 1.35));
      const aCol1 = mix(
        vec3(0.08, 0.98, 0.64),
        vec3(0.18, 0.78, 0.98),
        clamp(d1.mul(3.8), 0.0, 1.0),
      );
      const aCol2 = mix(
        vec3(0.16, 0.92, 0.78),
        vec3(0.64, 0.28, 1.0),
        clamp(d2.mul(4.2).add(0.25), 0.0, 1.0),
      );
      sky.addAssign(aCol1.mul(band1.mul(1.35)).add(aCol2.mul(band2)).mul(auroraVis));
    });

    const baseAlpha = mix(float(1.0), mix(float(0.24), float(0.56), hCurve), nightFac);
    const finalAlpha = clamp(max(baseAlpha, auroraBoost.mul(0.85)), 0.0, 1.0).mul(uSurfaceBlend);
    return vec4(sky, finalAlpha);
  })();

  mat.uniforms = atmosphereUniforms;
  return mat;
}

// ---------------------------------------------------------------------------
// 8. Local Atmosphere FX Sprite Material (L17565-17686) — WebGPU-safe SpriteNodeMaterial
// ---------------------------------------------------------------------------
export function createLocalAtmoFxMaterial(localFxUniforms = {}, attrs = null) {
  const uTime = toUniformNode(localFxUniforms, 'uTime', 0.0, 'float');
  const uCenter = toUniformNode(localFxUniforms, 'uCenter', new Vector3(0, PLANET_RADIUS + 2, 0));
  const uRight = toUniformNode(localFxUniforms, 'uRight', new Vector3(1, 0, 0));
  const uUp = toUniformNode(localFxUniforms, 'uUp', new Vector3(0, 1, 0));
  const uFwd = toUniformNode(localFxUniforms, 'uFwd', new Vector3(0, 0, 1));
  const uSurfaceBlend = toUniformNode(localFxUniforms, 'uSurfaceBlend', 0.0, 'float');
  const uRainAmt = toUniformNode(localFxUniforms, 'uRainAmt', 0.0, 'float');
  const uSnowAmt = toUniformNode(localFxUniforms, 'uSnowAmt', 0.0, 'float');
  const uNightAmt = toUniformNode(localFxUniforms, 'uNightAmt', 0.0, 'float');
  const uUnderwater = toUniformNode(localFxUniforms, 'uUnderwater', 0.0, 'float');
  const uBiolum = toUniformNode(localFxUniforms, 'uBiolum', 1.0, 'float');

  const aSeed = attrs?.aSeed ? instancedBufferAttribute(attrs.aSeed, 'vec3') : attribute('aSeed', 'vec3');
  const aRand = attrs?.aRand ? instancedBufferAttribute(attrs.aRand, 'vec2') : attribute('aRand', 'vec2');

  const mat = new SpriteNodeMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  // Shared wrapping-box vertex computation
  const boxSize = vec3(24.0, 15.0, 24.0);
  const worldBase = aSeed.mul(boxSize);

  const fallSpeed = mix(
    mix(float(0.18), float(12.5), uRainAmt),
    float(1.35),
    uSnowAmt.mul(float(1.0).sub(uRainAmt)),
  );
  const dirSign = select(
    uUnderwater.greaterThan(0.25),
    float(1.0),
    select(uRainAmt.greaterThan(0.15).or(uSnowAmt.greaterThan(0.15)), float(-1.0), float(0.22)),
  );
  const driftY = uTime
    .mul(select(uUnderwater.greaterThan(0.25), float(0.85).add(aRand.x.mul(0.75)), fallSpeed))
    .mul(dirSign);

  const swirlX = sin(uTime.mul(float(0.65).add(aRand.x.mul(0.7))).add(aSeed.z.mul(18.0))).mul(
    mix(float(0.85), float(0.18), uRainAmt),
  );
  const swirlZ = cos(uTime.mul(float(0.55).add(aRand.y.mul(0.6))).add(aSeed.x.mul(16.0))).mul(
    mix(float(0.85), float(0.18), uRainAmt),
  );
  const windSlant = uRainAmt.mul(uTime).mul(2.4);

  const camCoord = vec3(dot(uCenter, uRight), dot(uCenter, uUp), dot(uCenter, uFwd));
  const p = vec3(
    fract(worldBase.x.add(swirlX).add(windSlant).sub(camCoord.x).div(boxSize.x)).sub(0.5),
    fract(worldBase.y.add(driftY).sub(camCoord.y).div(boxSize.y)).sub(0.5),
    fract(worldBase.z.add(swirlZ).sub(camCoord.z).div(boxSize.z)).sub(0.5),
  ).mul(boxSize);

  const wPos = uCenter.add(uRight.mul(p.x)).add(uUp.mul(p.y)).add(uFwd.mul(p.z));
  const dist = length(p);
  const edgeFade = float(1.0).sub(smoothstep(8.0, 12.5, dist)).mul(smoothstep(0.45, 1.4, dist));
  const twinkle = float(0.62).add(
    float(0.38).mul(sin(uTime.mul(float(2.6).add(aRand.y.mul(3.4))).add(aRand.x.mul(24.0)))),
  );

  const kind = select(
    uUnderwater.greaterThan(0.25),
    float(4.0),
    select(
      uRainAmt.greaterThan(0.25),
      float(2.0),
      select(
        uSnowAmt.greaterThan(0.25),
        float(3.0),
        select(uNightAmt.greaterThan(0.35), float(1.0), float(0.0)),
      ),
    ),
  );
  const baseAlpha = select(
    uRainAmt.greaterThan(0.25),
    float(0.62),
    select(
      uUnderwater.greaterThan(0.25),
      float(0.72),
      select(uNightAmt.greaterThan(0.35), float(0.88), float(0.52)),
    ),
  );

  const vAlpha = varying(edgeFade.mul(twinkle).mul(baseAlpha).mul(uSurfaceBlend), 'vFxAlpha');
  const vKind = varying(kind, 'vFxKind');
  const vTint = varying(aRand.x, 'vFxTint');

  const sizeMul = float(0.7).add(aRand.y.mul(0.65));
  const baseSz = select(
    uRainAmt.greaterThan(0.25),
    vec2(0.055, 0.55).mul(sizeMul),
    select(
      uNightAmt.greaterThan(0.35).or(uUnderwater.greaterThan(0.25)),
      vec2(0.14, 0.14).mul(sizeMul),
      vec2(0.095, 0.095).mul(sizeMul),
    ),
  );

  mat.positionNode = wPos;
  mat.scaleNode = baseSz;

  mat.fragmentNode = Fn(() => {
    If(vAlpha.lessThan(0.015), () => {
      Discard();
    });
    const c = uv().sub(0.5);
    const outColor = vec4(0.0).toVar();

    If(vKind.greaterThan(1.5).and(vKind.lessThan(2.5)), () => {
      // Elongated translucent rain streak
      const sx = c.x.mul(14.0);
      const streak = exp(sx.mul(sx).negate()).mul(
        float(1.0).sub(smoothstep(0.18, 0.5, abs(c.y))),
      );
      If(streak.lessThan(0.03), () => {
        Discard();
      });
      outColor.assign(
        vec4(vec3(0.76, 0.88, 0.98), clamp(streak.mul(vAlpha).mul(0.78), 0.0, 0.82)),
      );
    }).Else(() => {
      const d = length(c);
      If(d.greaterThan(0.5), () => {
        Discard();
      });
      If(vKind.greaterThan(3.5), () => {
        // Underwater shimmering air bubble
        const rim = smoothstep(0.18, 0.42, d).mul(float(1.0).sub(smoothstep(0.42, 0.5, d)));
        const core = safePow(max(float(0.0), float(1.0).sub(d.mul(2.0))), 2.5).mul(0.45);
        outColor.assign(
          vec4(vec3(0.68, 0.96, 1.0), clamp(rim.add(core).mul(vAlpha), 0.0, 0.9)),
        );
      }).Else(() => {
        const glow = safePow(max(float(0.0), float(1.0).sub(d.mul(2.0))), 2.1).toVar();
        const col = vec3(1.0, 0.94, 0.74).toVar();
        If(vKind.greaterThan(2.5), () => {
          // Soft snow crystal
          col.assign(vec3(0.92, 0.97, 1.0));
        })
          .ElseIf(vKind.greaterThan(0.5), () => {
            // Night Avatar bioluminescent spores & golden fireflies
            col.assign(
              mix(vec3(0.14, 0.98, 0.86), vec3(1.0, 0.84, 0.36), smoothstep(0.45, 0.82, vTint)),
            );
            glow.mulAssign(float(0.75).add(clamp(uBiolum, 0.0, 2.0).mul(0.45)));
          })
          .Else(() => {
            // Daytime warm golden sun-motes & forest pollen
            col.assign(
              mix(vec3(1.0, 0.95, 0.74), vec3(0.74, 0.96, 0.62), smoothstep(0.55, 0.9, vTint)),
            );
          });
        outColor.assign(vec4(col, clamp(glow.mul(vAlpha), 0.0, 0.92)));
      });
    });

    return outColor;
  })();

  mat.uniforms = localFxUniforms;
  mat.userData.uniforms = localFxUniforms;
  return mat;
}

// ---------------------------------------------------------------------------
// 9. Sun Glow Material (L17718-17752)
// ---------------------------------------------------------------------------
export function createSunGlowMaterial() {
  const glowColor = uniform(new Color(0xffdd88));
  const c = uniform(0.2, 'float');
  const p = uniform(2.5, 'float');

  const mat = new MeshBasicNodeMaterial({
    side: FrontSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  mat.fragmentNode = Fn(() => {
    const ndotv = clamp(dot(safeNormalize(normalViewGeometry), vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
    const rim = clamp(float(1.0).sub(ndotv), 0.0001, 1.0);
    const intensity = safePow(rim, max(float(0.5), p)).mul(clamp(c.add(ndotv), 0.0, 1.0));
    return vec4(glowColor, clamp(intensity, 0.0, 0.85));
  })();

  mat.uniforms = { glowColor, c, p };
  return mat;
}

// ---------------------------------------------------------------------------
// 10. Moon Glow Material (L17767-17799)
// ---------------------------------------------------------------------------
export function createMoonGlowMaterial() {
  const glowColor = uniform(new Color(0x8899bb));
  const c = uniform(0.3, 'float');
  const p = uniform(2.0, 'float');

  const mat = new MeshBasicNodeMaterial({
    side: FrontSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  mat.fragmentNode = Fn(() => {
    const ndotv = clamp(dot(safeNormalize(normalViewGeometry), vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
    const rim = clamp(float(1.0).sub(ndotv), 0.0001, 1.0);
    const intensity = safePow(rim, max(float(0.5), p)).mul(clamp(c.add(ndotv), 0.0, 1.0));
    return vec4(glowColor, clamp(intensity.mul(0.5), 0.0, 0.6));
  })();

  mat.uniforms = { glowColor, c, p };
  return mat;
}

// ---------------------------------------------------------------------------
// 11. Hydra Aurora Overlay Material (L17857-17916)
// ---------------------------------------------------------------------------
export function createHydraOverlayMaterial(overlayUniforms = {}) {
  const placeholder = makePlaceholderTexture();
  const initialMap =
    overlayUniforms && overlayUniforms.uMap && overlayUniforms.uMap.value
      ? overlayUniforms.uMap.value
      : placeholder;
  const mapNode = texture(initialMap);

  const uOpacity = toUniformNode(overlayUniforms, 'uOpacity', 0.72, 'float');
  const uTime = toUniformNode(overlayUniforms, 'uTime', 0.0, 'float');
  const uSunDir = toUniformNode(overlayUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));

  // Keep `overlayUniforms.uMap.value` reactive so swapping textures swaps `mapNode.value`
  if (overlayUniforms) {
    if (!overlayUniforms.uMap || typeof overlayUniforms.uMap !== 'object') {
      overlayUniforms.uMap = { value: initialMap };
    }
    if (!overlayUniforms.uMap.isUniformNode) {
      Object.defineProperty(overlayUniforms.uMap, 'value', {
        configurable: true,
        enumerable: true,
        get() {
          return mapNode.value === placeholder ? null : mapNode.value;
        },
        set(tex) {
          mapNode.value = tex || placeholder;
        },
      });
    }
  }

  const vUv = varying(uv(), 'vHydraUv');
  const vLocalDir = varying(safeNormalize(positionGeometry), 'vHydraLocalDir');
  const vWorldNormal = varying(
    safeNormalize(mat3(modelWorldMatrix).mul(normalGeometry)),
    'vHydraWorldNormal',
  );
  const vWorldPos = varying(
    modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz,
    'vHydraWorldPos',
  );

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: FrontSide,
  });

  mat.fragmentNode = Fn(() => {
    const n = safeNormalize(vWorldNormal);
    const viewDir = safeNormalize(cameraPosition.sub(vWorldPos));
    const ndotv = clamp(abs(dot(n, viewDir)), 0.0, 1.0);
    const fresnel = safePow(clamp(float(1.0).sub(ndotv), 0.0001, 1.0), 1.65);
    const outerFade = smoothstep(0.02, 0.38, ndotv);

    const curtain = sin(
      vUv.x
        .mul(18.8495)
        .add(uTime.mul(0.75))
        .add(sin(vUv.y.mul(9.42)).mul(1.4)),
    ).mul(0.014);
    const waveY = cos(vUv.x.mul(12.566).sub(uTime.mul(0.52))).mul(0.01);
    const sampleUv = vec2(fract(vUv.x.add(curtain)), clamp(vUv.y.add(waveY), 0.01, 0.99));

    const tex = mapNode.sample(sampleUv);
    const luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));

    const absLat = abs(vLocalDir.y);
    const polarRibbon = smoothstep(0.18, 0.72, absLat).mul(
      float(1.0).sub(smoothstep(0.86, 0.99, absLat)),
    );
    const nightBoost = mix(
      float(0.82),
      float(1.38),
      revSmooth(0.25, -0.35, dot(n, safeNormalize(uSunDir))),
    );
    const mask = float(0.34)
      .add(fresnel.mul(0.95))
      .add(polarRibbon.mul(0.38))
      .mul(outerFade)
      .mul(smoothstep(0.03, 0.25, luma));

    const col = tex.rgb.mul(mask).mul(nightBoost);
    const alpha = clamp(uOpacity.mul(mask).mul(tex.a), 0.0, 0.95);
    return vec4(col, alpha);
  })();

  mat.syncMap = (tex) => {
    mapNode.value = tex || placeholder;
  };
  mat.userData.mapNode = mapNode;
  mat.uniforms = overlayUniforms;
  return mat;
}

// ---------------------------------------------------------------------------
// 12. Planetary Rings Material (L20993-21077)
// ---------------------------------------------------------------------------
export function createPlanetaryRingsMaterial(ringUniforms = {}) {
  const uTime = toUniformNode(ringUniforms, 'uTime', 0.0, 'float');
  const uSunDir = toUniformNode(ringUniforms, 'uSunDir', new Vector3(1, 0.5, 0.5));
  const uOpacity = toUniformNode(ringUniforms, 'uOpacity', 0.0, 'float');
  const uAudioReact = toUniformNode(ringUniforms, 'uAudioReact', 0.65, 'float');
  const uAudioPulse = toUniformNode(ringUniforms, 'uAudioPulse', 0.0, 'float');
  const uEclipse = toUniformNode(ringUniforms, 'uEclipse', 0.0, 'float');

  const rLen = length(positionGeometry.xy);
  const vRingR = varying(
    clamp(rLen.sub(RING_INNER_RADIUS).div(RING_OUTER_RADIUS - RING_INNER_RADIUS), 0.0, 1.0),
    'vRingR',
  );
  const vAngle = varying(atan(positionGeometry.y, positionGeometry.x), 'vRingAngle');
  const vWorldPos = varying(
    modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz,
    'vRingWorldPos',
  );

  const mat = new MeshBasicNodeMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  mat.fragmentNode = Fn(() => {
    If(uOpacity.lessThanEqual(0.005), () => {
      Discard();
    });

    const edgeFade = smoothstep(0.0, 0.12, vRingR).mul(
      float(1.0).sub(smoothstep(0.84, 1.0, vRingR)),
    );

    const cassini = float(1.0).sub(
      smoothstep(0.54, 0.575, vRingR)
        .mul(float(1.0).sub(smoothstep(0.625, 0.66, vRingR)))
        .mul(0.9),
    );
    const fineBands = float(0.58)
      .add(float(0.24).mul(sin(vRingR.mul(36.0).sub(uTime.mul(0.22)))))
      .add(float(0.14).mul(cos(vRingR.mul(74.0).add(uTime.mul(0.35)))));

    const wave = sin(vRingR.mul(28.0).sub(uTime.mul(4.5))).mul(0.5).add(0.5);
    const audioBoost = uAudioPulse.mul(uAudioReact).mul(float(0.45).add(wave.mul(0.55)));

    const innerCol = vec3(0.92, 0.8, 0.62);
    const outerCol = vec3(0.58, 0.78, 0.92);
    const audioTint = vec3(0.24, 0.94, 0.84);
    const col = mix(innerCol, outerCol, smoothstep(0.18, 0.82, vRingR)).toVar();
    col.assign(mix(col, audioTint, clamp(audioBoost.mul(0.45), 0.0, 0.55)));

    const shimmer = float(0.92).add(
      float(0.08).mul(sin(vAngle.mul(14.0).sub(uTime.mul(0.8)).add(vRingR.mul(24.0)))),
    );
    col.mulAssign(shimmer);

    // Real analytical sphere shadow cast by the planet onto the rings
    const sunDir = safeNormalize(uSunDir);
    const proj = dot(vWorldPos, sunDir);
    const shadow = float(1.0).toVar();
    If(proj.lessThan(0.0), () => {
      const closest = vWorldPos.sub(sunDir.mul(proj));
      const distToAxis = length(closest);
      shadow.assign(smoothstep(PLANET_RADIUS * 0.96, PLANET_RADIUS * 1.06, distToAxis));
    });
    const lit = mix(float(0.14), float(1.12), shadow).mul(float(1.0).sub(uEclipse.mul(0.55)));
    col.mulAssign(lit);
    col.addAssign(audioTint.mul(audioBoost.mul(0.26)));

    const density = clamp(
      fineBands.mul(cassini).mul(edgeFade).mul(float(0.78).add(audioBoost.mul(0.35))),
      0.0,
      1.0,
    );
    const alpha = clamp(density.mul(uOpacity), 0.0, 0.94);
    If(alpha.lessThan(0.01), () => {
      Discard();
    });
    return vec4(clamp(col, 0.0, 1.0), alpha);
  })();

  mat.uniforms = ringUniforms;
  return mat;
}

// ---------------------------------------------------------------------------
// 13. Volcano Caldera Material (L21118-21143)
// ---------------------------------------------------------------------------
export function createVolcanoCalderaMaterial(volcanoUniforms = {}) {
  const uTime = toUniformNode(volcanoUniforms, 'uTime', 0.0, 'float');
  const uEruption = toUniformNode(volcanoUniforms, 'uEruption', 0.0, 'float');

  const vUv = varying(uv(), 'vVolcUv');

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

  mat.fragmentNode = Fn(() => {
    const d = length(vUv.sub(0.5)).mul(2.0);
    const pulse = float(0.72).add(float(0.28).mul(sin(uTime.mul(3.8).sub(d.mul(6.0)))));
    const glow = float(1.0)
      .sub(smoothstep(0.1, 1.0, d))
      .mul(float(1.0).add(uEruption.mul(1.4)));
    const col = mix(
      vec3(0.95, 0.22, 0.02),
      vec3(1.0, 0.9, 0.42),
      clamp(glow.mul(pulse), 0.0, 1.0),
    );
    return vec4(col.mul(float(1.15).add(uEruption.mul(1.2))), revSmooth(1.0, 0.25, d));
  })();

  mat.uniforms = volcanoUniforms;
  return mat;
}

// ---------------------------------------------------------------------------
// 14. Eclipse Corona Material (L21237-21275)
// ---------------------------------------------------------------------------
export function createEclipseCoronaMaterial(uniforms = {}) {
  const uEclipse = toUniformNode(uniforms, 'uEclipse', 0.0, 'float');
  const uTime = toUniformNode(uniforms, 'uTime', 0.0, 'float');

  const vUv = varying(uv(), 'vCoronaUv');

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

  mat.fragmentNode = Fn(() => {
    const p = vUv.sub(0.5).mul(2.0);
    const r = length(p);
    const ang = atan(p.y, p.x);
    const ringD = r.sub(0.42).mul(8.5);
    const ring = exp(ringD.mul(ringD).negate());
    const rays = float(0.68).add(
      float(0.32)
        .mul(sin(ang.mul(12.0).add(uTime.mul(1.2))))
        .mul(cos(ang.mul(7.0).sub(uTime.mul(0.8)))),
    );
    const outer = exp(max(float(0.0), r.sub(0.42)).mul(-4.5)).mul(smoothstep(0.36, 0.43, r));
    const intensity = ring.mul(1.35).add(outer.mul(0.65)).mul(rays).mul(uEclipse);
    const col = mix(vec3(1.0, 0.48, 0.14), vec3(1.0, 0.94, 0.78), clamp(ring, 0.0, 1.0));
    const alpha = clamp(intensity.mul(revSmooth(1.0, 0.65, r)), 0.0, 0.95);
    If(alpha.lessThan(0.01), () => {
      Discard();
    });
    return vec4(col.mul(intensity), alpha);
  })();

  mat.uniforms = { uEclipse, uTime };
  return mat;
}
