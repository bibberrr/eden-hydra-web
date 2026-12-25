// Port of EDEN // HYDRA's 11 custom GLSL shaders (BiomeEcosystem, PortalGun,
// PlanetPortalGate, XR comfort vignette, LiquidVortex, VoxelSurface, VoxelDDA)
// to Three.js r187 three/webgpu + three/tsl.

import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  Break,
  Discard,
  Var,
  uniform,
  attribute,
  varying,
  varyingProperty,
  referenceAttribute,
  texture,
  texture3D,
  instancedBufferAttribute,
  uv,
  positionLocal,
  positionWorld,
  normalLocal,
  normalView,
  cameraPosition,
  cameraViewMatrix,
  modelWorldMatrix,
  modelViewProjection,
  modelViewMatrix,
  float,
  int,
  vec2,
  vec3,
  vec4,
  ivec3,
  mat2,
  mix,
  clamp,
  step,
  smoothstep,
  fract,
  floor,
  round,
  abs,
  sign,
  min,
  max,
  pow,
  exp,
  sin,
  cos,
  atan,
  dot,
  cross,
  length,
  normalize,
  select,
  lessThan,
  diffuseColor,
  emissive,
} from 'three/tsl';

const {
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshStandardNodeMaterial,
  SpriteNodeMaterial,
  FrontSide,
  BackSide,
  DoubleSide,
  AdditiveBlending,
  Color,
  Vector3,
  Vector4,
  Matrix4,
  DataTexture,
  Data3DTexture,
  RGBAFormat,
  UnsignedByteType,
  NearestFilter,
  LinearFilter,
} = THREE;

// Shared fallback textures so WebGPU never encounters null texture bindings.
let _dummy2D = null;
function getDummy2DTexture() {
  if (!_dummy2D) {
    const data = new Uint8Array([0, 0, 0, 255]);
    _dummy2D = new DataTexture(data, 1, 1, RGBAFormat, UnsignedByteType);
    _dummy2D.minFilter = LinearFilter;
    _dummy2D.magFilter = LinearFilter;
    _dummy2D.needsUpdate = true;
  }
  return _dummy2D;
}

let _dummy3D = null;
function getDummy3DTexture() {
  if (!_dummy3D) {
    const data = new Uint8Array([0, 0, 0, 0]);
    _dummy3D = new Data3DTexture(data, 1, 1, 1);
    _dummy3D.format = RGBAFormat;
    _dummy3D.type = UnsignedByteType;
    _dummy3D.minFilter = NearestFilter;
    _dummy3D.magFilter = NearestFilter;
    _dummy3D.needsUpdate = true;
  }
  return _dummy3D;
}

// WeakMap cache keyed by the `{ value }` wrapper object so shared uniforms
// (e.g. BiomeEcosystem.uniforms.uTime) share a single GPU UniformNode and stay
// synchronized across all materials when mutated via `dict.uFoo.value = ...`.
const _uniformNodeCache = new WeakMap();

export function toUniformNode(dict, key, fallback) {
  if (!dict) {
    return fallback && fallback.isNode ? fallback : uniform(fallback);
  }
  let entry = dict[key];
  if (entry && entry.isNode) return entry;

  if (entry === undefined || entry === null) {
    entry = { value: fallback };
    dict[key] = entry;
  } else if (typeof entry !== 'object' || !('value' in entry)) {
    entry = { value: entry };
    dict[key] = entry;
  }

  const cached = _uniformNodeCache.get(entry);
  if (cached) return cached;

  const initialVal = entry.value !== undefined && entry.value !== null ? entry.value : fallback;
  const uNode = uniform(initialVal);

  try {
    Object.defineProperty(entry, 'value', {
      configurable: true,
      enumerable: true,
      get() {
        return uNode.value;
      },
      set(nextVal) {
        uNode.value = nextVal;
      },
    });
  } catch {
    // Wrapper may be frozen; still return node bound to initial value.
  }

  _uniformNodeCache.set(entry, uNode);
  return uNode;
}

// Reactive TextureNode wrapper: preserves logical `null` when unset while
// binding a valid dummy texture on the GPU and swapping immediately on write.
function createReactiveTextureUniform(dict, key, initialTex, is3D = false) {
  const fallback = is3D ? getDummy3DTexture() : getDummy2DTexture();
  let entry = dict[key];
  if (entry === undefined || entry === null) {
    entry = { value: initialTex !== undefined ? initialTex : null };
    dict[key] = entry;
  } else if (entry.isNode) {
    return entry;
  }

  const cached = _uniformNodeCache.get(entry);
  if (cached) return cached;

  let logicalTex = entry.value !== undefined ? entry.value : initialTex ?? null;
  const gpuTex = logicalTex || fallback;
  const texNode = is3D ? texture3D(gpuTex) : texture(gpuTex);

  try {
    Object.defineProperty(entry, 'value', {
      configurable: true,
      enumerable: true,
      get() {
        return logicalTex;
      },
      set(nextTex) {
        logicalTex = nextTex || null;
        texNode.value = nextTex || fallback;
        if (typeof texNode.updateTexture === 'function') {
          texNode.updateTexture();
        }
      },
    });
  } catch {
    // Non-configurable wrapper.
  }

  _uniformNodeCache.set(entry, texNode);
  return texNode;
}

// Safe helper to check whether a geometry can use referenceAttribute('instanceMatrix').
function canRefInstanceMatrix(object, geometry) {
  if (!object || !object.isInstancedMesh || !geometry || !geometry.attributes) return false;
  const instanceBuffers = 1 + (object.instanceColor ? 1 : 0);
  return Object.keys(geometry.attributes).length + instanceBuffers <= 8;
}

// Strips custom shader flag properties before passing baseOpts into a Three.js NodeMaterial.
function sanitizeMaterialOpts(opts, extraKeys = []) {
  const clean = { ...(opts || {}) };
  const strip = [
    'kind',
    'species',
    'isIceberg',
    'isBiolum',
    'isCoral',
    'isTemperate',
    'isBoreal',
    'isDesert',
    'isRain',
    'hasSway',
    'sway',
    'uniforms',
    ...extraKeys,
  ];
  for (const k of strip) {
    if (k in clean) delete clean[k];
  }
  return clean;
}

// ============================================================================
// 1. BiomeEcosystem Surface Instanced Material (trees / flora / rocks)
//    Legacy: L5270-5469
// ============================================================================
export function createSurfaceInstancedMaterial(baseOpts = {}, uniforms = {}) {
  const kind = baseOpts.kind || baseOpts.species || '';
  const isIceberg = baseOpts.isIceberg ?? (kind === 'iceberg');
  const isBiolum = baseOpts.isBiolum ?? (kind === 'biolum');
  const isCoral = baseOpts.isCoral ?? (kind === 'coral');
  const isTemperate = baseOpts.isTemperate ?? (kind === 'temperate');
  const isBoreal = baseOpts.isBoreal ?? (kind === 'boreal');
  const isDesert = baseOpts.isDesert ?? (kind === 'desert');
  const isRain = baseOpts.isRain ?? (kind === 'rainforest');
  const hasSway =
    baseOpts.hasSway ??
    baseOpts.sway ??
    (kind === 'rainforest' ||
      kind === 'temperate' ||
      kind === 'boreal' ||
      kind === 'palm' ||
      kind === 'biolum');

  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uRelief = toUniformNode(uniforms, 'uRelief', 1);
  const uWaterHeight = toUniformNode(uniforms, 'uWaterHeight', 0.3);
  const uSunDir = toUniformNode(uniforms, 'uSunDir', new Vector3(0.6, 0.75, 0.3).normalize());
  const uSeason = toUniformNode(uniforms, 'uSeason', 0);
  const uBiolum = toUniformNode(uniforms, 'uBiolum', 1);
  const uEclipse = toUniformNode(uniforms, 'uEclipse', 0);
  const uWind = toUniformNode(uniforms, 'uWind', 0.5);
  const uPlayerLocalPos = toUniformNode(uniforms, 'uPlayerLocalPos', new Vector4(0, 0, 0, 0));
  const uRainWetness = toUniformNode(uniforms, 'uRainWetness', 0);
  const uSurfaceBlend = toUniformNode(uniforms, 'uSurfaceBlend', 0);
  const uSkyHorizonCol = toUniformNode(uniforms, 'uSkyHorizonCol', new Color(0x88bbee));
  const uFogIntensity = toUniformNode(uniforms, 'uFogIntensity', 1);
  const uFastPath = toUniformNode(uniforms, 'uFastPath', 0.0);
  const uCpuExactSeated = toUniformNode(uniforms, 'uCpuExactSeated', 0.0);

  const aCanopy = attribute('aCanopy', 'float');
  const aBaseH = attribute('aBaseH', 'float');
  const aSurfDir = attribute('aSurfDir', 'vec3');
  const aPhase = attribute('aPhase', 'float');

  const vEcoCanopy = varyingProperty('float', 'vEcoCanopy');
  const vEcoPhase = varyingProperty('float', 'vEcoPhase');
  const vEcoLocalY = varyingProperty('float', 'vEcoLocalY');
  const vEcoWorldNorm = varyingProperty('vec3', 'vEcoWorldNorm');
  const vEcoWorldPos = varyingProperty('vec3', 'vEcoWorldPos');
  const vEcoFaceNorm = varyingProperty('vec3', 'vEcoFaceNorm');

  const matOpts = sanitizeMaterialOpts(baseOpts);
  if (matOpts.vertexColors === undefined) matOpts.vertexColors = true;
  if (matOpts.flatShading === undefined) matOpts.flatShading = Boolean(isIceberg || isDesert);

  const mat = new MeshLambertNodeMaterial(matOpts);
  mat.uniforms = uniforms;
  mat.name = kind ? `EdenEco_${kind}` : 'EdenEco_surface';

  const baseSetupPosition = MeshLambertNodeMaterial.prototype.setupPosition;
  mat.setupPosition = function (builder) {
    // Pre-instance local vertex attributes & wind sway (#include <begin_vertex>)
    vEcoCanopy.assign(aCanopy);
    vEcoPhase.assign(aPhase);
    vEcoLocalY.assign(positionLocal.y);

    if (hasSway) {
      const windAmp = float(0.55).add(uWind.mul(0.45));
      const swayX = sin(
        uTime.mul(float(1.8).add(uWind.mul(0.9))).add(aPhase).add(positionLocal.y.mul(2.0)),
      )
        .mul(0.068)
        .mul(aCanopy)
        .mul(windAmp);
      const swayZ = cos(uTime.mul(1.45).add(aPhase.mul(1.3)))
        .mul(0.048)
        .mul(aCanopy)
        .mul(windAmp);
      const flutterScale = float(1.0)
        .sub(clamp(uFastPath, float(0.0), float(1.0)))
        .mul(aCanopy.mul(aCanopy))
        .mul(windAmp);
      const flutterPhase = uTime
        .mul(float(4.2).add(uWind.mul(1.8)))
        .add(aPhase.mul(2.3))
        .add(positionLocal.x.mul(7.5))
        .add(positionLocal.z.mul(6.8));
      const flutterY = sin(flutterPhase).mul(0.016).mul(flutterScale);
      const flutterX = cos(flutterPhase.mul(1.17).add(positionLocal.y.mul(5.2)))
        .mul(0.014)
        .mul(flutterScale);
      positionLocal.x.addAssign(swayX.add(flutterX));
      positionLocal.y.addAssign(flutterY);
      positionLocal.z.addAssign(swayZ);
    }

    // Standard instancing / morphing / skinning (transforms positionLocal & normalLocal by instanceMatrix)
    baseSetupPosition.call(this, builder);

    // Post-instance terrain relief / iceberg waterline offset (#include <project_vertex>)
    if (isIceberg) {
      positionLocal.addAssign(aSurfDir.mul(uWaterHeight.sub(0.3)));
    } else {
      const legacyReliefScale = float(1.0).sub(clamp(uCpuExactSeated, float(0.0), float(1.0)));
      positionLocal.addAssign(aSurfDir.mul(aBaseH.mul(uRelief.sub(1.0)).mul(legacyReliefScale)));
    }

    if (hasSway) {
      If(uPlayerLocalPos.w.greaterThan(0.01).and(aCanopy.greaterThan(0.15)), () => {
        const toV = positionLocal.sub(uPlayerLocalPos.xyz).toVar();
        const d = length(toV).toVar();
        If(d.lessThan(uPlayerLocalPos.w), () => {
          const p = float(1.0).sub(d.div(uPlayerLocalPos.w)).toVar();
          const tan = toV.sub(aSurfDir.mul(dot(toV, aSurfDir))).toVar();
          const tl = length(tan).toVar();
          If(tl.greaterThan(0.001), () => {
            positionLocal.addAssign(tan.div(tl).mul(p.mul(p).mul(0.62).mul(aCanopy)));
          });
        });
      });
    }

    vEcoWorldNorm.assign(modelWorldMatrix.mul(vec4(aSurfDir, 0.0)).xyz.normalize());
    vEcoWorldPos.assign(modelWorldMatrix.mul(vec4(positionLocal, 1.0)).xyz);
    vEcoFaceNorm.assign(modelWorldMatrix.mul(vec4(normalLocal, 0.0)).xyz.normalize());

    return positionLocal;
  };

  const baseSetupDiffuseColor = MeshLambertNodeMaterial.prototype.setupDiffuseColor;
  mat.setupDiffuseColor = function (builder) {
    baseSetupDiffuseColor.call(this, builder);

    const sCycle = fract(uSeason).toVar();
    const sMin = min(sCycle, float(1.0).sub(sCycle)).mul(5.2);
    const spring = exp(sMin.mul(sMin).negate()).toVar();
    const sAut = sCycle.sub(0.5).mul(5.2);
    const autumn = exp(sAut.mul(sAut).negate()).toVar();
    const sWin = sCycle.sub(0.78).mul(4.8);
    const winter = exp(sWin.mul(sWin).negate()).toVar();

    // Grounded root / base contact-AO
    const rootAo = smoothstep(float(-0.02), float(0.24), vEcoLocalY);
    diffuseColor.rgb.mulAssign(mix(float(0.56), float(1.0), rootAo));

    // Subtle organic bark & foliage mottling
    const leafVar = float(0.9).add(
      sin(vEcoWorldPos.x.mul(5.4).add(vEcoWorldPos.z.mul(4.9)).add(vEcoPhase.mul(2.0))).mul(0.2),
    );
    diffuseColor.rgb.mulAssign(leafVar);

    If(uRainWetness.greaterThan(0.01), () => {
      diffuseColor.rgb.mulAssign(mix(float(1.0), float(0.78), uRainWetness));
    });

    if (isTemperate) {
      If(vEcoCanopy.greaterThan(0.35), () => {
        const springMix = smoothstep(
          float(0.65),
          float(0.96),
          sin(vEcoPhase.mul(12.0)).mul(0.5).add(0.5),
        );
        const springCol = mix(vec3(0.46, 0.84, 0.38), vec3(0.96, 0.72, 0.82), springMix);
        const autumnCol = mix(
          vec3(0.92, 0.58, 0.14),
          vec3(0.84, 0.22, 0.12),
          fract(vEcoPhase.mul(3.7)),
        );
        const winterCol = vec3(0.76, 0.82, 0.88);
        diffuseColor.rgb.assign(mix(diffuseColor.rgb, springCol, spring.mul(0.62)));
        diffuseColor.rgb.assign(mix(diffuseColor.rgb, autumnCol, autumn.mul(0.86)));
        diffuseColor.rgb.assign(mix(diffuseColor.rgb, winterCol, winter.mul(0.74)));
      });
    }

    if (isBoreal) {
      If(vEcoCanopy.greaterThan(0.55), () => {
        diffuseColor.rgb.assign(
          mix(diffuseColor.rgb, vec3(0.9, 0.95, 1.0), winter.mul(0.72).mul(vEcoCanopy)),
        );
      });
    }
  };

  mat.emissiveNode = Fn(() => {
    const outEmissive = vec3(0.0).toVar();
    const sDir = normalize(uSunDir).toVar();
    const wNorm = normalize(vEcoWorldNorm).toVar();
    const fNorm = normalize(vEcoFaceNorm).toVar();
    const sunDot = dot(wNorm, sDir).toVar();
    const nightMask = max(float(1.0).sub(smoothstep(float(-0.22), float(0.16), sunDot)), uEclipse.mul(0.82)).toVar();
    const dayMask = smoothstep(float(-0.08), float(0.36), sunDot)
      .mul(float(1.0).sub(uEclipse.mul(0.82)))
      .toVar();
    const eView = normalize(cameraPosition.sub(vEcoWorldPos)).toVar();

    // Crisp greedy-voxel face bevel highlight + subtle 1-bounce ground GI tint (scaled via uFastPath)
    If(uFastPath.lessThan(0.5), () => {
      const nv = abs(dot(fNorm, eView));
      const bevelOmv = clamp(float(1.0).sub(nv), float(0.0), float(1.0));
      const bevelRim = bevelOmv.mul(bevelOmv).mul(bevelOmv);
      const faceSun = max(float(0.0), dot(fNorm, sDir));
      const bevelHi = bevelRim
        .mul(float(0.18).add(faceSun.mul(0.32)))
        .mul(float(0.28).add(dayMask.mul(0.72)));
      outEmissive.addAssign(diffuseColor.rgb.mul(vec3(1.12, 1.08, 0.96)).mul(bevelHi));

      // Subtle 1-bounce ground GI on downward-facing voxel faces (warm sunlit bounce or cool biolum at night)
      const downFace = clamp(dot(fNorm, wNorm.negate()).mul(0.65).add(0.35), float(0.0), float(1.0));
      const nearGround = float(1.0).sub(smoothstep(float(0.05), float(0.95), vEcoLocalY));
      const warmGi = vec3(0.42, 0.36, 0.22).mul(dayMask).mul(0.16);
      const bioGi = vec3(0.06, 0.36, 0.34).mul(nightMask).mul(uBiolum).mul(0.18);
      outEmissive.addAssign(diffuseColor.rgb.mul(warmGi.add(bioGi)).mul(downFace).mul(nearGround));
    });

    // Subsurface sunlight translucency through leafy canopies (wrapped backlight + forward scatter)
    If(uFastPath.lessThan(0.5).and(vEcoCanopy.greaterThan(0.28)).and(dayMask.greaterThan(0.01)), () => {
      const backDot = dot(eView, sDir.negate());
      const backLit = pow(clamp(backDot, float(0.0001), float(1.0)), float(2.6));
      const wrapBackRaw = clamp(backDot.mul(0.52).add(0.48), float(0.0), float(1.0));
      const wrapBack = wrapBackRaw.mul(wrapBackRaw);
      const topRim = smoothstep(float(0.42), float(1.18), vEcoLocalY);
      const canopyWeight = vEcoCanopy.mul(float(0.45).add(vEcoCanopy.mul(0.55)));
      outEmissive.addAssign(
        diffuseColor.rgb
          .mul(vec3(1.26, 1.18, 0.58))
          .mul(backLit.mul(0.48).add(wrapBack.mul(0.22)).add(topRim.mul(0.14)))
          .mul(dayMask)
          .mul(canopyWeight),
      );
    });

    If(uFastPath.lessThan(0.5).and(uRainWetness.greaterThan(0.02)), () => {
      const wFres = pow(
        clamp(float(1.0).sub(abs(dot(wNorm, eView))), float(0.0001), float(1.0)),
        float(3.0),
      );
      outEmissive.addAssign(uSkyHorizonCol.mul(wFres).mul(0.28).mul(uRainWetness));
    });

    if (isRain) {
      If(
        uFastPath
          .lessThan(0.5)
          .and(vEcoCanopy.greaterThan(0.55))
          .and(nightMask.greaterThan(0.02))
          .and(uBiolum.greaterThan(0.02)),
        () => {
          const rPulse = float(0.55).add(
            sin(uTime.mul(1.9).add(vEcoPhase.mul(4.0))).mul(0.45),
          );
          outEmissive.addAssign(
            vec3(0.06, 0.78, 0.72).mul(nightMask).mul(0.26).mul(rPulse).mul(uBiolum).mul(vEcoCanopy),
          );
        },
      );
    }

    if (isBiolum) {
      If(vEcoCanopy.greaterThan(0.4).and(uBiolum.greaterThan(0.01)), () => {
        const pulse = float(0.68).add(sin(uTime.mul(2.2).add(vEcoPhase.mul(3.0))).mul(0.32));
        const glowCol = mix(
          vec3(0.1, 0.98, 0.88),
          vec3(0.56, 0.38, 1.0),
          fract(vEcoPhase.mul(2.17)),
        );
        outEmissive.addAssign(
          glowCol
            .mul(float(0.18).add(nightMask.mul(1.85)))
            .mul(pulse)
            .mul(uBiolum)
            .mul(vEcoCanopy),
        );
      });
    }

    if (isCoral) {
      If(vEcoCanopy.greaterThan(0.5).and(uBiolum.greaterThan(0.01)), () => {
        const cPulse = float(0.72).add(sin(uTime.mul(1.7).add(vEcoPhase.mul(4.0))).mul(0.28));
        const cCol = mix(
          vec3(0.12, 0.92, 0.86),
          vec3(0.96, 0.36, 0.72),
          fract(vEcoPhase.mul(1.61)),
        );
        outEmissive.addAssign(cCol.mul(nightMask).mul(0.92).mul(cPulse).mul(uBiolum));
      });
    }

    return outEmissive;
  })();

  const baseSetupOutput = MeshLambertNodeMaterial.prototype.setupOutput;
  mat.setupOutput = function (builder, outputNode) {
    let out = baseSetupOutput.call(this, builder, outputNode);
    const eDist = length(cameraPosition.sub(vEcoWorldPos));
    const eFog = float(1.0)
      .sub(exp(eDist.mul(-0.024).mul(uFogIntensity)))
      .mul(uSurfaceBlend);
    const fogMask = select(
      uSurfaceBlend.greaterThan(0.01).and(uFogIntensity.greaterThan(0.01)),
      clamp(eFog.mul(0.82), float(0.0), float(0.85)),
      float(0.0),
    );
    return vec4(mix(out.rgb, uSkyHorizonCol, fogMask), out.a);
  };

  return mat;
}

// ============================================================================
// 2. BiomeEcosystem Bird Flock Material (wing flapping)
//    Legacy: L5519-5541
// ============================================================================
export function createBirdFlockMaterial(baseOpts = {}, uniforms = {}) {
  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const aCanopy = attribute('aCanopy', 'float');
  const aPhase = attribute('aPhase', 'float');

  const mat = new MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.05,
    side: DoubleSide,
    ...sanitizeMaterialOpts(baseOpts),
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenEco_birds';

  const baseSetupPosition = MeshStandardNodeMaterial.prototype.setupPosition;
  mat.setupPosition = function (builder) {
    positionLocal.y.addAssign(sin(uTime.mul(11.5).add(aPhase)).mul(0.22).mul(aCanopy));
    baseSetupPosition.call(this, builder);
    return positionLocal;
  };

  return mat;
}

// ============================================================================
// 3. BiomeEcosystem Ocean Manta Material (swim undulation + biolum emissive)
//    Legacy: L5586-5636
// ============================================================================
export function createOceanMantaMaterial(baseOpts = {}, uniforms = {}) {
  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uSunDir = toUniformNode(uniforms, 'uSunDir', new Vector3(0.6, 0.75, 0.3).normalize());
  const uBiolum = toUniformNode(uniforms, 'uBiolum', 1);
  const uEclipse = toUniformNode(uniforms, 'uEclipse', 0);

  const aCanopy = attribute('aCanopy', 'float');
  const aPhase = attribute('aPhase', 'float');
  const vMantaWorldNorm = varyingProperty('vec3', 'vMantaWorldNorm');

  const mat = new MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.35,
    metalness: 0.1,
    side: DoubleSide,
    ...sanitizeMaterialOpts(baseOpts),
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenEco_mantas';

  const baseSetupPosition = MeshStandardNodeMaterial.prototype.setupPosition;
  mat.setupPosition = function (builder) {
    positionLocal.y.addAssign(
      sin(uTime.mul(3.8).add(aPhase).sub(positionLocal.z.mul(3.0)))
        .mul(0.14)
        .mul(aCanopy),
    );
    baseSetupPosition.call(this, builder);

    if (canRefInstanceMatrix(builder.object, builder.geometry)) {
      const instOrigin = referenceAttribute('instanceMatrix', 'mat4').mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      vMantaWorldNorm.assign(modelWorldMatrix.mul(vec4(instOrigin, 0.0)).xyz.normalize());
    } else if (builder.object && builder.object.isInstancedMesh) {
      vMantaWorldNorm.assign(modelWorldMatrix.mul(vec4(positionLocal, 0.0)).xyz.normalize());
    } else {
      vMantaWorldNorm.assign(vec3(0.0, 1.0, 0.0));
    }

    return positionLocal;
  };

  mat.emissiveNode = Fn(() => {
    const mn = max(
      float(1.0).sub(smoothstep(float(-0.22), float(0.15), dot(normalize(vMantaWorldNorm), normalize(uSunDir)))),
      uEclipse.mul(0.78),
    );
    return vec3(0.12, 0.94, 0.92).mul(float(0.12).add(mn.mul(1.15))).mul(uBiolum);
  })();

  return mat;
}

// ============================================================================
// 4. BiomeEcosystem Firefly Material (SpriteNodeMaterial, additive, WebGPU-safe)
//    Legacy: L5708-5765
// ============================================================================
export function createFireflyMaterial(uniforms = {}, planetRadius = 40.0, attrs = null) {
  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uRelief = toUniformNode(uniforms, 'uRelief', 1);
  const uSunDir = toUniformNode(uniforms, 'uSunDir', new Vector3(0.6, 0.75, 0.3).normalize());
  const uBiolum = toUniformNode(uniforms, 'uBiolum', 1);
  const uEclipse = toUniformNode(uniforms, 'uEclipse', 0);
  const rVal =
    uniforms && uniforms.uPlanetRadius
      ? toUniformNode(uniforms, 'uPlanetRadius', planetRadius)
      : float(planetRadius);

  const aSurfDir = attrs?.aSurfDir ? instancedBufferAttribute(attrs.aSurfDir, 'vec3') : attribute('aSurfDir', 'vec3');
  const aBaseH = attrs?.aBaseH ? instancedBufferAttribute(attrs.aBaseH, 'float') : attribute('aBaseH', 'float');
  const aPhase = attrs?.aPhase ? instancedBufferAttribute(attrs.aPhase, 'float') : attribute('aPhase', 'float');
  const aTint = attrs?.aTint ? instancedBufferAttribute(attrs.aTint, 'float') : attribute('aTint', 'float');

  const rise = fract(uTime.mul(0.14).add(aPhase.mul(0.159)));
  const refUp = select(
    abs(aSurfDir.y).lessThan(0.9),
    vec3(0.0, 1.0, 0.0),
    vec3(1.0, 0.0, 0.0),
  );
  const tanA = normalize(cross(aSurfDir, refUp));
  const tanB = cross(aSurfDir, tanA);
  const driftA = sin(uTime.mul(0.9).add(aPhase.mul(3.0))).mul(0.42);
  const driftB = cos(uTime.mul(0.75).add(aPhase.mul(2.1))).mul(0.42);

  const pos = aSurfDir
    .mul(rVal.add(aBaseH.mul(uRelief)).add(0.35).add(rise.mul(2.2)))
    .add(tanA.mul(driftA))
    .add(tanB.mul(driftB));

  const worldNorm = modelWorldMatrix.mul(vec4(aSurfDir, 0.0)).xyz.normalize();
  const sunDot = dot(worldNorm, normalize(uSunDir));
  const night = max(float(1.0).sub(smoothstep(float(-0.22), float(0.18), sunDot)), uEclipse.mul(0.85));
  const lifeEnv = sin(rise.mul(3.14159));
  const twinkle = float(0.65).add(sin(uTime.mul(4.5).add(aPhase.mul(7.0))).mul(0.35));

  const vAlpha = varying(night.mul(lifeEnv).mul(twinkle).mul(clamp(uBiolum, float(0.0), float(2.0))), 'vFfAlpha');
  const vTint = varying(aTint, 'vFfTint');

  const mat = new SpriteNodeMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenEco_fireflies';
  mat.positionNode = pos;
  const s = float(0.22).mul(float(0.7).add(lifeEnv.mul(0.65)));
  mat.scaleNode = vec2(s, s);

  mat.fragmentNode = Fn(() => {
    If(vAlpha.lessThan(0.02), () => {
      Discard();
    });
    const c = uv().sub(0.5);
    const d = length(c);
    If(d.greaterThan(0.5), () => {
      Discard();
    });
    const glow = pow(max(float(0.0001), float(1.0).sub(d.mul(2.0))), float(2.0));
    const col = mix(
      vec3(0.18, 0.98, 0.88),
      vec3(1.0, 0.86, 0.42),
      smoothstep(float(0.45), float(0.85), vTint),
    );
    return vec4(col, clamp(glow.mul(vAlpha).mul(0.92), float(0.0), float(0.95)));
  })();

  return mat;
}

// ============================================================================
// 5. BiomeEcosystem Ground Carpet Grass Material (wind, parting, clash, fog)
//    Legacy: L6248-6400
// ============================================================================
export function createGroundCarpetMaterial(baseOpts = {}, uniforms = {}) {
  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uWind = toUniformNode(uniforms, 'uWind', 0.5);
  const uSunDir = toUniformNode(uniforms, 'uSunDir', new Vector3(0.6, 0.75, 0.3).normalize());
  const uBiolum = toUniformNode(uniforms, 'uBiolum', 1);
  const uEclipse = toUniformNode(uniforms, 'uEclipse', 0);
  const uRainWetness = toUniformNode(uniforms, 'uRainWetness', 0);
  const uPlayerLocalPos = toUniformNode(uniforms, 'uPlayerLocalPos', new Vector4(0, 0, 0, 0));
  const uCarpetCenter = toUniformNode(uniforms, 'uCarpetCenter', new Vector4(0, 0, 0, 12));
  const uSurfaceBlend = toUniformNode(uniforms, 'uSurfaceBlend', 0);
  const uSkyHorizonCol = toUniformNode(uniforms, 'uSkyHorizonCol', new Color(0x88bbee));
  const uFogIntensity = toUniformNode(uniforms, 'uFogIntensity', 1);
  const uClashColor = toUniformNode(uniforms, 'uClashColor', new Color(0x39ff14));
  const uClashAccent = toUniformNode(uniforms, 'uClashAccent', new Color(0xa855f7));
  const uClashMix = toUniformNode(uniforms, 'uClashMix', 0);
  const uFastPath = toUniformNode(uniforms, 'uFastPath', 0.0);

  const aTip = attribute('aTip', 'float');
  const aCarpetMeta = attribute('aCarpetMeta', 'vec4');

  const vGrassTip = varyingProperty('float', 'vGrassTip');
  const vGrassGlow = varyingProperty('float', 'vGrassGlow');
  const vGrassPhase = varyingProperty('float', 'vGrassPhase');
  const vGrassWorldPos = varyingProperty('vec3', 'vGrassWorldPos');
  const vGrassSurfNorm = varyingProperty('vec3', 'vGrassSurfNorm');

  const mat = new MeshLambertNodeMaterial({
    color: 0xffffff,
    side: DoubleSide,
    ...sanitizeMaterialOpts(baseOpts),
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenGroundCarpet';

  const baseSetupPosition = MeshLambertNodeMaterial.prototype.setupPosition;
  mat.setupPosition = function (builder) {
    vGrassTip.assign(aTip);
    vGrassPhase.assign(aCarpetMeta.x);
    vGrassGlow.assign(aCarpetMeta.z);

    const gWind = float(0.45).add(uWind.mul(0.75));
    const tip2 = aTip.mul(aTip);
    const gSway = sin(uTime.mul(float(2.3).add(uWind.mul(1.1))).add(aCarpetMeta.x))
      .mul(0.036)
      .mul(aCarpetMeta.y)
      .mul(gWind)
      .mul(tip2);
    const gCross = cos(uTime.mul(1.7).add(aCarpetMeta.x.mul(1.3)))
      .mul(0.02)
      .mul(aCarpetMeta.y)
      .mul(gWind)
      .mul(tip2);
    positionLocal.x.addAssign(gSway);
    positionLocal.z.addAssign(gCross);

    const isInst = canRefInstanceMatrix(builder.object, builder.geometry);
    if (isInst) {
      const instMat = referenceAttribute('instanceMatrix', 'mat4');
      const instOrigin = instMat.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz.toVar();
      const instUp = normalize(instOrigin).toVar();
      const distFromCenter = length(instOrigin.sub(uCarpetCenter.xyz));
      const edgeShrink = float(1.0).sub(
        smoothstep(uCarpetCenter.w.mul(0.7), uCarpetCenter.w, distFromCenter),
      );
      const nearFade = smoothstep(float(0.32), float(0.72), distFromCenter);
      positionLocal.mulAssign(
        max(float(0.001), edgeShrink.mul(float(0.25).add(nearFade.mul(0.75)))),
      );

      baseSetupPosition.call(this, builder);

      // Interactive footstep parting
      If(uPlayerLocalPos.w.greaterThan(0.01).and(aTip.greaterThan(0.05)), () => {
        const toG = positionLocal.sub(uPlayerLocalPos.xyz).toVar();
        const pd = length(toG).toVar();
        const pRad = min(uPlayerLocalPos.w, float(1.25)).toVar();
        If(pd.lessThan(pRad), () => {
          const pushRaw = float(1.0).sub(pd.div(pRad));
          const push = pushRaw.mul(pushRaw).mul(aTip).toVar();
          const tan = toG.sub(instUp.mul(dot(toG, instUp))).toVar();
          const tl = length(tan).toVar();
          If(tl.greaterThan(0.001), () => {
            positionLocal.addAssign(
              tan.div(tl).mul(push.mul(0.16)).sub(instUp.mul(push.mul(0.08))),
            );
          });
        });
      });

      vGrassSurfNorm.assign(modelWorldMatrix.mul(vec4(instUp, 0.0)).xyz.normalize());
    } else {
      baseSetupPosition.call(this, builder);
      vGrassSurfNorm.assign(vec3(0.0, 1.0, 0.0));
    }

    vGrassWorldPos.assign(modelWorldMatrix.mul(vec4(positionLocal, 1.0)).xyz);
    return positionLocal;
  };

  const baseSetupDiffuseColor = MeshLambertNodeMaterial.prototype.setupDiffuseColor;
  mat.setupDiffuseColor = function (builder) {
    baseSetupDiffuseColor.call(this, builder);
    diffuseColor.rgb.mulAssign(
      mix(float(0.46), float(1.18), smoothstep(float(0.0), float(0.85), vGrassTip)),
    );
    If(uClashMix.greaterThan(0.005), () => {
      const clashTint = mix(
        uClashColor,
        uClashAccent,
        smoothstep(float(0.25), float(0.95), vGrassTip),
      );
      diffuseColor.rgb.assign(
        mix(diffuseColor.rgb, clashTint, clamp(uClashMix.mul(0.78), float(0.0), float(0.85))),
      );
    });
    If(uRainWetness.greaterThan(0.01), () => {
      diffuseColor.rgb.mulAssign(mix(float(1.0), float(0.8), uRainWetness));
    });
  };

  mat.emissiveNode = Fn(() => {
    const outEm = vec3(0.0).toVar();
    const gs = normalize(uSunDir).toVar();
    const gSunDot = dot(normalize(vGrassSurfNorm), gs).toVar();
    const gDay = smoothstep(float(-0.08), float(0.35), gSunDot)
      .mul(float(1.0).sub(uEclipse.mul(0.82)))
      .toVar();
    const gNight = max(float(1.0).sub(smoothstep(float(-0.22), float(0.16), gSunDot)), uEclipse.mul(0.82)).toVar();

    If(uFastPath.lessThan(0.5).and(gDay.greaterThan(0.01)), () => {
      const gv = normalize(cameraPosition.sub(vGrassWorldPos));
      const sss = pow(clamp(dot(gv, gs.negate()), float(0.0001), float(1.0)), float(2.5));
      outEm.addAssign(
        diffuseColor.rgb
          .mul(vec3(1.22, 1.14, 0.56))
          .mul(sss.mul(0.55).add(0.14))
          .mul(gDay)
          .mul(vGrassTip),
      );
    });

    If(uFastPath.lessThan(0.5).and(gNight.greaterThan(0.02)), () => {
      outEm.addAssign(
        diffuseColor.rgb
          .mul(vec3(0.16, 0.34, 0.4))
          .mul(gNight)
          .mul(float(0.45).add(vGrassTip.mul(0.55))),
      );
    });

    If(uClashMix.greaterThan(0.05), () => {
      const cp = float(0.55).add(sin(uTime.mul(2.8).add(vGrassPhase.mul(2.4))).mul(0.45));
      outEm.addAssign(
        uClashAccent
          .mul(uClashMix)
          .mul(cp)
          .mul(smoothstep(float(0.42), float(1.0), vGrassTip))
          .mul(0.65),
      );
    });

    If(
      vGrassGlow
        .greaterThan(0.05)
        .and(gNight.greaterThan(0.02))
        .and(uBiolum.greaterThan(0.02)),
      () => {
        const gp = float(0.62).add(sin(uTime.mul(2.4).add(vGrassPhase.mul(3.0))).mul(0.38));
        const gCol = mix(
          vec3(0.1, 0.96, 0.86),
          vec3(0.72, 0.44, 1.0),
          fract(vGrassPhase.mul(1.37)),
        );
        outEm.addAssign(
          gCol
            .mul(vGrassGlow)
            .mul(gNight)
            .mul(gp)
            .mul(uBiolum)
            .mul(smoothstep(float(0.25), float(1.0), vGrassTip))
            .mul(1.55),
        );
      },
    );

    return outEm;
  })();

  const baseSetupOutput = MeshLambertNodeMaterial.prototype.setupOutput;
  mat.setupOutput = function (builder, outputNode) {
    let out = baseSetupOutput.call(this, builder, outputNode);
    const gd = length(cameraPosition.sub(vGrassWorldPos));
    const gf = float(1.0)
      .sub(exp(gd.mul(-0.024).mul(uFogIntensity)))
      .mul(uSurfaceBlend);
    const fogMask = select(
      uSurfaceBlend.greaterThan(0.01).and(uFogIntensity.greaterThan(0.01)),
      clamp(gf.mul(0.8), float(0.0), float(0.85)),
      float(0.0),
    );
    return vec4(mix(out.rgb, uSkyHorizonCol, fogMask), out.a);
  };

  return mat;
}

// ============================================================================
// 6. Portal Gun Bubbling / Sloshing Fluid Chamber Material (C-137)
//    Legacy: L7691-7734
// ============================================================================
export function createPortalGunFluidMaterial(uniforms = {}) {
  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uFluidCol = toUniformNode(uniforms, 'uFluidCol', new Color(0x39ff14));
  const uFluidBright = toUniformNode(uniforms, 'uFluidBright', new Color(0xb8ff70));
  const uCharge = toUniformNode(uniforms, 'uCharge', 0);
  const uSlosh = toUniformNode(uniforms, 'uSlosh', 0);

  const vPos = varying(positionLocal, 'vPgPos');
  const vNorm = varying(normalView.normalize(), 'vPgNorm');

  const pgHash = Fn(([p]) => {
    return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
  });

  const mat = new MeshBasicNodeMaterial();
  mat.uniforms = uniforms;
  mat.name = 'EdenPortalGunFluid';

  mat.colorNode = Fn(() => {
    const yNorm = clamp(
      vPos.y
        .mul(18.0)
        .add(0.55)
        .add(sin(vPos.x.mul(45.0).add(uTime.mul(3.8))).mul(float(0.08).add(uSlosh.mul(0.18)))),
      float(0.0),
      float(1.0),
    );
    const cell = vec2(
      atan(vPos.z, vPos.x).mul(3.5),
      vPos.y.mul(42.0).sub(uTime.mul(2.6)),
    );
    const gid = floor(cell);
    const f = fract(cell).sub(0.5);
    const rnd = pgHash(gid);
    const bub = float(1.0)
      .sub(
        smoothstep(
          float(0.08),
          float(0.32),
          length(f.sub(vec2(rnd.sub(0.5)).mul(0.35))),
        ),
      )
      .mul(step(float(0.45), rnd));
    const fres = pow(float(1.0).sub(abs(vNorm.z)).max(0.0001), float(1.8));
    const baseCol = mix(
      uFluidCol.mul(0.62),
      uFluidBright,
      bub.mul(0.85).add(fres.mul(0.55)).add(uCharge.mul(0.45)),
    );
    const topCap = float(1.0).sub(smoothstep(float(0.72), float(0.95), yNorm));
    return mix(uFluidCol.mul(0.25), baseCol.mul(float(1.25).add(uCharge.mul(0.8))), topCap);
  })();

  return mat;
}

// ============================================================================
// 7. 3D Walk-Through Planet Portal Gate Aperture Material
//    Legacy: L9181-9229
// ============================================================================
export function createPlanetPortalGateMaterial(uniforms = {}) {
  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uTexNode = createReactiveTextureUniform(uniforms, 'uTex', uniforms.uTex?.value ?? null, false);
  const uAccent = toUniformNode(uniforms, 'uAccent', new Color(0x24f2da));
  const uAccent2 = toUniformNode(uniforms, 'uAccent2', new Color(0xa855f7));
  const uOpen = toUniformNode(uniforms, 'uOpen', 0);

  const vUv = uv();

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenPortalAperture';

  mat.fragmentNode = Fn(() => {
    const p = vUv.mul(2.0).sub(1.0);
    const r = length(p);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const ang = atan(p.y, p.x);
    const swirl = float(1.0).sub(r).mul(0.42).mul(sin(uTime.mul(1.9).add(r.mul(6.5))));
    const ca = cos(swirl);
    const sa = sin(swirl);
    const sp = vec2(p.x.mul(ca).sub(p.y.mul(sa)), p.x.mul(sa).add(p.y.mul(ca)));
    const tuv = clamp(sp.mul(0.48).add(0.5), float(0.01), float(0.99));
    const texCol = uTexNode.sample(tuv).level(0).rgb;
    const wave = float(0.5).add(sin(ang.mul(5.0).sub(uTime.mul(3.6)).add(r.mul(9.0))).mul(0.5));
    const rim = smoothstep(float(0.68), float(0.98), r);
    const innerGlow = smoothstep(float(0.84), float(1.0), r);
    const rimCol = mix(uAccent, uAccent2, wave);
    const col = mix(texCol.mul(1.08), rimCol.mul(1.35), rim.mul(0.72)).add(
      rimCol.mul(innerGlow).mul(0.9),
    );
    const alpha = float(1.0).sub(smoothstep(float(0.91), float(1.0), r))
      .mul(float(0.86).add(rim.mul(0.14)))
      .mul(clamp(uOpen, float(0.0), float(1.0)));
    return vec4(col, alpha);
  })();

  return mat;
}

// ============================================================================
// 8. XR Comfort Vignette Material (clip-space fullscreen quad)
//    Legacy: L10452-10477
// ============================================================================
export function createXrComfortVignetteMaterial(uniforms = {}) {
  const uStrength = toUniformNode(uniforms, 'uStrength', 0);
  const vUv = uv();

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenPlanetComfortVignette';
  mat.vertexNode = vec4(positionLocal.xy, float(-0.999), float(1.0));

  mat.fragmentNode = Fn(() => {
    const p = vUv.mul(2.0).sub(1.0);
    const r = length(p);
    const inner = mix(float(1.26), float(0.44), uStrength);
    const outer = mix(float(1.46), float(0.9), uStrength);
    const a = smoothstep(inner, outer, r).mul(uStrength).mul(0.88);
    If(a.lessThan(0.002), () => {
      Discard();
    });
    return vec4(0.01, 0.016, 0.028, a);
  })();

  return mat;
}

// ============================================================================
// 9. Portal Gun Liquid Vortex + Twin Spatial A<->B Live RT Peek-Through
//    Legacy: L11523-11630
// ============================================================================
export function createLiquidVortexMaterial(
  primaryHex,
  secondaryHex,
  previewTex = null,
  hasLiveRt = false,
) {
  const uniforms = {
    uTime: { value: 0 },
    uOpen: { value: 0 },
    uColA: { value: new Color(primaryHex || 0x39ff14) },
    uColB: { value: new Color(secondaryHex || 0xbaff66) },
    uTex: { value: previewTex },
    uHasTex: { value: previewTex ? 1.0 : 0.0 },
    uLiveRt: { value: hasLiveRt ? 1.0 : 0.0 },
    uFastPath: { value: 0.0 },
  };

  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uOpen = toUniformNode(uniforms, 'uOpen', 0);
  const uColA = toUniformNode(uniforms, 'uColA', new Color(0x39ff14));
  const uColB = toUniformNode(uniforms, 'uColB', new Color(0xbaff66));
  const uTexNode = createReactiveTextureUniform(uniforms, 'uTex', previewTex, false);
  const uHasTex = toUniformNode(uniforms, 'uHasTex', previewTex ? 1.0 : 0.0);
  const uLiveRt = toUniformNode(uniforms, 'uLiveRt', hasLiveRt ? 1.0 : 0.0);
  const uFastPath = toUniformNode(uniforms, 'uFastPath', 0.0);

  const vUv = uv();
  const vClipPos = varying(modelViewProjection, 'vLvClipPos');

  const lvHash = Fn(([p]) => {
    return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123));
  });

  const lvNoise = Fn(([p]) => {
    const i = floor(p).toVar();
    const f = fract(p).toVar();
    const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0))).toVar();
    const a = mix(lvHash(i), lvHash(i.add(vec2(1.0, 0.0))), u.x);
    const b = mix(lvHash(i.add(vec2(0.0, 1.0))), lvHash(i.add(vec2(1.0, 1.0))), u.x);
    return mix(a, b, u.y);
  });

  const lvFbm = Fn(([pIn]) => {
    const p = vec2(pIn).toVar();
    const v = float(0.0).toVar();
    const a = float(0.5).toVar();
    const rot = mat2(0.8, 0.6, -0.6, 0.8);
    const maxOct = select(uFastPath.greaterThan(0.5), int(2), int(4));
    Loop({ start: 0, end: 4, type: 'int' }, ({ i }) => {
      If(i.greaterThanEqual(maxOct), () => {
        Break();
      });
      v.addAssign(a.mul(lvNoise(p)));
      p.assign(rot.mul(p).mul(2.05));
      a.mulAssign(0.5);
    });
    return v;
  });

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenLiquidVortex';

  mat.fragmentNode = Fn(() => {
    const p = vUv.mul(2.0).sub(1.0).toVar();
    const r = length(p).toVar();
    const ang = atan(p.y, p.x).toVar();

    // Jagged organic liquid splat edge silhouette
    const edgeWave = sin(ang.mul(7.0).add(uTime.mul(3.1)))
      .mul(0.07)
      .add(sin(ang.mul(13.0).sub(uTime.mul(4.7))).mul(0.045))
      .add(
        lvFbm(vec2(cos(ang), sin(ang)).mul(3.2).add(uTime.mul(0.6)))
          .sub(0.5)
          .mul(0.04),
      );
    const rad = r.add(edgeWave).toVar();
    If(rad.greaterThan(1.0), () => {
      Discard();
    });

    // Domain-warped swirling liquid vortex
    const twist = float(1.0).sub(r).mul(3.2).sub(uTime.mul(2.4));
    const ca = cos(twist);
    const sa = sin(twist);
    const sp = vec2(p.x.mul(ca).sub(p.y.mul(sa)), p.x.mul(sa).add(p.y.mul(ca))).toVar();
    const q = lvFbm(sp.mul(3.0).add(vec2(uTime.mul(0.45), uTime.mul(-0.35)))).toVar();
    const w = lvFbm(
      sp
        .mul(4.5)
        .add(vec2(q.mul(2.1), q.mul(-1.7)))
        .add(uTime.mul(0.25)),
    ).toVar();

    const fluid = mix(uColA.mul(0.32), uColA, smoothstep(float(0.18), float(0.65), w)).toVar();
    fluid.assign(mix(fluid, uColB.mul(1.35), smoothstep(float(0.58), float(0.92), w)));
    fluid.addAssign(vec3(0.95, 1.0, 0.92).mul(smoothstep(float(0.82), float(0.98), w)).mul(0.55));

    const rim = smoothstep(float(0.64), float(0.96), rad).toVar();
    const col = fluid.toVar();

    If(uHasTex.greaterThan(0.5), () => {
      const ndc = vClipPos.xy.div(max(float(0.0001), vClipPos.w)).mul(0.5).add(0.5);
      const liveUv = clamp(ndc.add(q.sub(0.5).mul(0.015).mul(rim)), float(0.01), float(0.99));
      const thumbUv = clamp(p.mul(0.46).add(0.5).add(q.sub(0.5).mul(0.05)), float(0.01), float(0.99));
      const sampleUv = select(uLiveRt.greaterThan(0.5), liveUv, thumbUv);
      const peek = uTexNode.sample(sampleUv).level(0).rgb;
      const windowMask = float(1.0).sub(smoothstep(float(0.38), float(0.82), rad));
      const peekBlend = select(uLiveRt.greaterThan(0.5), float(0.92), float(0.72));
      col.assign(mix(fluid.mul(1.25), peek.mul(1.08), windowMask.mul(peekBlend)));
    });

    col.assign(mix(col, uColB.mul(1.45), rim.mul(0.75)));
    const alpha = float(1.0).sub(smoothstep(float(0.88), float(1.0), rad)).mul(clamp(uOpen, float(0.0), float(1.0)));
    return vec4(col, alpha);
  })();

  return { mat, uniforms };
}

// ============================================================================
// 10. Greedy-Meshed Voxel Surface Material (with live Hydra o0 projection)
//     Legacy: L13258-13345
// ============================================================================
export function createVoxelSurfaceMaterial(translucent = false, hydraTex = null) {
  const uniforms = {
    uTime: { value: 0 },
    uAudio: { value: 0 },
    uSunDir: { value: new Vector3(0.6, 0.75, 0.3).normalize() },
    uHydraTex: { value: hydraTex },
    uHasHydra: { value: hydraTex ? 1.0 : 0.0 },
    uTrans: { value: translucent ? 1.0 : 0.0 },
  };

  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uAudio = toUniformNode(uniforms, 'uAudio', 0);
  const uSunDir = toUniformNode(uniforms, 'uSunDir', new Vector3(0.6, 0.75, 0.3).normalize());
  const uHydraTexNode = createReactiveTextureUniform(uniforms, 'uHydraTex', hydraTex, false);
  const uHasHydra = toUniformNode(uniforms, 'uHasHydra', hydraTex ? 1.0 : 0.0);
  const uTrans = toUniformNode(uniforms, 'uTrans', translucent ? 1.0 : 0.0);

  const vColor = varying(attribute('color', 'vec3'), 'vVxColor');
  const vNormal = varying(modelWorldMatrix.mul(vec4(normalLocal, 0.0)).xyz.normalize(), 'vVxNormal');
  const vWorldPos = varying(positionWorld, 'vVxWorldPos');
  const vUv = uv();
  const vEmit = varying(attribute('aEmit', 'float'), 'vVxEmit');
  const vHydra = varying(attribute('aHydra', 'float'), 'vVxHydra');

  const mat = new MeshBasicNodeMaterial({
    transparent: Boolean(translucent),
    depthWrite: !translucent,
    side: translucent ? DoubleSide : FrontSide,
    vertexColors: false,
  });
  mat.uniforms = uniforms;
  mat.name = translucent ? 'EdenVoxelSurfaceTranslucent' : 'EdenVoxelSurfaceOpaque';

  mat.fragmentNode = Fn(() => {
    const N = normalize(vNormal).toVar();
    const V = normalize(cameraPosition.sub(vWorldPos)).toVar();
    const L = normalize(uSunDir).toVar();
    const ndl = max(float(0.0), dot(N, L));
    const wrap = max(float(0.0), dot(N, L).mul(0.55).add(0.45));
    const H = normalize(L.add(V));
    const spec = pow(max(float(0.0001), dot(N, H)), float(28.0));
    const fres = pow(max(float(0.0001), float(1.0).sub(max(float(0.0), dot(N, V)))), float(3.2));

    // Micro-voxel bevel edge crispness, seam contrast & 2D corner AO along greedy tiled UV
    const f = fract(vUv);
    const ex = min(f.x, float(1.0).sub(f.x));
    const ey = min(f.y, float(1.0).sub(f.y));
    const minEdge = min(ex, ey);
    const maxEdge = max(ex, ey);
    const edge = smoothstep(float(0.0), float(0.075), minEdge);
    const cornerAo = mix(
      float(0.76),
      float(1.0),
      smoothstep(float(0.0), float(0.24), ex.add(ey)),
    ).mul(mix(float(0.88), float(1.0), smoothstep(float(0.0), float(0.18), maxEdge)));
    const bevelHi = smoothstep(float(0.055), float(0.11), minEdge)
      .mul(float(1.0).sub(smoothstep(float(0.11), float(0.2), minEdge)))
      .mul(max(float(0.0), ndl));
    const base = vColor
      .mul(float(0.78).add(edge.mul(0.22)))
      .mul(cornerAo)
      .toVar();

    // Subtle crater-rim moisture darkening & slumped-sand shading accents (pure TSL)
    const rimField = sin(vWorldPos.x.mul(0.55).add(vWorldPos.z.mul(0.48)))
      .mul(cos(vWorldPos.z.mul(0.37).sub(vWorldPos.x.mul(0.41))))
      .mul(0.5)
      .add(0.5)
      .toVar();
    const slope = clamp(float(1.0).sub(abs(N.y)), float(0.0), float(1.0)).toVar();
    const seamMoist = float(1.0).sub(smoothstep(float(0.0), float(0.24), minEdge));
    const moistureMask = seamMoist
      .mul(smoothstep(float(0.32), float(0.82), rimField))
      .mul(float(1.0).sub(clamp(vEmit.mul(2.0), float(0.0), float(1.0))))
      .mul(float(1.0).sub(vHydra))
      .mul(select(uTrans.greaterThan(0.5), float(0.0), float(0.16)));
    base.mulAssign(float(1.0).sub(moistureMask));

    const sandSlumpMask = slope
      .mul(smoothstep(float(0.45), float(0.92), rimField))
      .mul(float(1.0).sub(clamp(vEmit.mul(2.0), float(0.0), float(1.0))))
      .mul(float(1.0).sub(vHydra))
      .mul(select(uTrans.greaterThan(0.5), float(0.0), float(0.12)));
    base.assign(mix(base, base.mul(vec3(1.08, 0.99, 0.84)), sandSlumpMask));

    // Live Hydra o0 texture projection on Hydra Shader Blocks (ID 13)
    If(vHydra.greaterThan(0.5).and(uHasHydra.greaterThan(0.5)), () => {
      const huv = fract(vUv.mul(0.25).add(vec2(uTime.mul(0.04), float(0.0))));
      const hcol = uHydraTexNode.sample(huv).level(0).rgb;
      base.assign(mix(base, hcol.mul(1.25), float(0.84)));
    });

    const hemi = mix(vec3(0.14, 0.19, 0.28), vec3(0.88, 0.94, 1.0), N.y.mul(0.5).add(0.5));
    const lit = base
      .mul(hemi.mul(0.48).add(vec3(1.05, 0.99, 0.9).mul(ndl.mul(0.72).add(wrap.mul(0.24)))))
      .toVar();
    lit.addAssign(
      vec3(0.96, 0.97, 0.92)
        .mul(bevelHi)
        .mul(select(uTrans.greaterThan(0.5), float(0.18), float(0.14))),
    );
    lit.addAssign(
      vec3(0.32, 0.42, 0.52)
        .mul(spec)
        .mul(select(uTrans.greaterThan(0.5), float(0.95), float(0.26))),
    );
    lit.addAssign(
      vec3(0.2, 0.75, 0.95)
        .mul(fres)
        .mul(select(uTrans.greaterThan(0.5), float(0.65), float(0.12))),
    );

    // Audio-reactive emissive glow (Lava, Fire, Biolum, Hydra, Plasma)
    If(vEmit.greaterThan(0.05), () => {
      const pulse = float(1.0)
        .add(uAudio.mul(0.55))
        .add(sin(uTime.mul(4.2).add(vWorldPos.x.mul(2.0)).add(vWorldPos.z.mul(2.0))).mul(0.12));
      lit.addAssign(base.mul(vEmit).mul(0.75).mul(pulse));
    });

    const alpha = select(
      uTrans.greaterThan(0.5),
      clamp(float(0.56).add(fres.mul(0.34)), float(0.38), float(0.92)),
      float(1.0),
    );
    return vec4(lit, alpha);
  })();

  return { mat, uniforms };
}

// ============================================================================
// 11. Single-Draw-Call Amanatides-Woo 3D-Texture DDA Voxel Raymarcher
//     Legacy: L13465-13626
//     Uses explicit LOD 0 (`texture3D(vol, uvw, 0)`) inside Loops so WGSL
//     uniform control flow rules are never violated.
// ============================================================================
export function createVoxelDdaMaterial(uniforms = {}, tex3d = null, dummyHydraTex = null) {
  const uVolNode = createReactiveTextureUniform(uniforms, 'uVol', tex3d ?? uniforms.uVol?.value ?? null, true);
  const uSize = toUniformNode(uniforms, 'uSize', 32);
  const uTime = toUniformNode(uniforms, 'uTime', 0);
  const uAudio = toUniformNode(uniforms, 'uAudio', 0);
  const uSunDir = toUniformNode(uniforms, 'uSunDir', new Vector3(0.6, 0.75, 0.3).normalize());
  const uHydraTexNode = createReactiveTextureUniform(
    uniforms,
    'uHydraTex',
    uniforms.uHydraTex?.value ?? dummyHydraTex ?? null,
    false,
  );
  const uHasHydra = toUniformNode(uniforms, 'uHasHydra', 0);
  const uMaxSteps = toUniformNode(uniforms, 'uMaxSteps', 96);
  const uInvModel = toUniformNode(uniforms, 'uInvModel', new Matrix4());

  const vLocalPos = varying(positionLocal, 'vDdaLocalPos');

  const sampleMat = Fn(([p, sz, szF]) => {
    const res = int(0).toVar();
    const oob = p.x
      .lessThan(0)
      .or(p.y.lessThan(0))
      .or(p.z.lessThan(0))
      .or(p.x.greaterThanEqual(sz))
      .or(p.y.greaterThanEqual(sz))
      .or(p.z.greaterThanEqual(sz));
    If(oob.not(), () => {
      const uvw = vec3(p).add(0.5).div(szF);
      const texel = uVolNode.sample(uvw).level(0).r;
      res.assign(int(texel.mul(255.0).add(0.5)));
    });
    return res;
  });

  const matProps = Fn(([m]) => {
    const props = vec4(0.5, 0.5, 0.5, 0.0).toVar();
    If(m.equal(1), () => { props.assign(vec4(0.39, 0.45, 0.55, 0.0)); })
      .ElseIf(m.equal(2), () => { props.assign(vec4(0.24, 0.58, 0.36, 0.0)); })
      .ElseIf(m.equal(3), () => { props.assign(vec4(0.9, 0.76, 0.48, 0.0)); })
      .ElseIf(m.equal(4), () => { props.assign(vec4(0.14, 0.74, 0.88, 0.14)); })
      .ElseIf(m.equal(5), () => { props.assign(vec4(1.0, 0.34, 0.06, 1.6)); })
      .ElseIf(m.equal(6), () => { props.assign(vec4(1.0, 0.68, 0.14, 1.85)); })
      .ElseIf(m.equal(7), () => { props.assign(vec4(0.74, 0.8, 0.86, 0.08)); })
      .ElseIf(m.equal(8), () => { props.assign(vec4(0.18, 0.12, 0.28, 0.08)); })
      .ElseIf(m.equal(9), () => { props.assign(vec4(0.14, 0.96, 0.86, 1.45)); })
      .ElseIf(m.equal(10), () => { props.assign(vec4(0.66, 0.94, 1.0, 0.28)); })
      .ElseIf(m.equal(11), () => { props.assign(vec4(0.55, 0.35, 0.2, 0.0)); })
      .ElseIf(m.equal(12), () => { props.assign(vec4(0.6, 0.68, 0.78, 0.06)); })
      .ElseIf(m.equal(13), () => { props.assign(vec4(0.86, 0.28, 0.96, 1.35)); })
      .ElseIf(m.equal(14), () => { props.assign(vec4(0.22, 1.0, 0.12, 1.85)); });
    return props;
  });

  const intersectBox = Fn(([ro, invRd]) => {
    const t0 = vec3(-0.5).sub(ro).mul(invRd);
    const t1 = vec3(0.5).sub(ro).mul(invRd);
    const tmin = min(t0, t1);
    const tmax = max(t0, t1);
    return vec2(max(max(tmin.x, tmin.y), tmin.z), min(min(tmax.x, tmax.y), tmax.z));
  });

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: true,
    side: BackSide, // BackSide so camera can walk cleanly inside the DDA volume
  });
  mat.uniforms = uniforms;
  mat.name = 'EdenVoxelDdaVolume';

  mat.fragmentNode = Fn(() => {
    const camLocal = uInvModel.mul(vec4(cameraPosition, 1.0)).xyz.toVar();
    const rd = normalize(vLocalPos.sub(camLocal)).toVar();
    const safeRd = select(lessThan(abs(rd), vec3(1e-5)), vec3(1e-5), rd).toVar();
    const invRd = vec3(1.0).div(safeRd).toVar();
    const boxT = intersectBox(camLocal, invRd).toVar();

    If(boxT.y.lessThan(0.0).or(boxT.x.greaterThan(boxT.y)), () => {
      Discard();
    });

    const tStart = max(float(0.0005), boxT.x);
    const szF = uSize.toVar();
    const sz = int(szF).toVar();
    const startPos = camLocal.add(rd.mul(tStart)).add(0.5).mul(szF).toVar();
    const mapPos = clamp(ivec3(floor(startPos)), ivec3(0), ivec3(sz.sub(1))).toVar();

    const deltaDist = abs(invRd).toVar();
    const signRd = sign(safeRd).toVar();
    const stepDir = ivec3(signRd).toVar();
    const sideDist = signRd
      .mul(vec3(mapPos).sub(startPos))
      .add(signRd.mul(0.5).add(0.5))
      .mul(deltaDist)
      .toVar();

    const hitMat = int(0).toVar();
    const mask = vec3(0.0, 1.0, 0.0).toVar();
    const maxStepsI = int(uMaxSteps).toVar();

    Loop(128, ({ i }) => {
      If(i.greaterThanEqual(maxStepsI), () => {
        Break();
      });
      const oob = mapPos.x
        .lessThan(0)
        .or(mapPos.y.lessThan(0))
        .or(mapPos.z.lessThan(0))
        .or(mapPos.x.greaterThanEqual(sz))
        .or(mapPos.y.greaterThanEqual(sz))
        .or(mapPos.z.greaterThanEqual(sz));
      If(oob, () => {
        Break();
      });
      const m = sampleMat(mapPos, sz, szF).toVar();
      If(m.greaterThan(0), () => {
        hitMat.assign(m);
        Break();
      });
      const cmp = step(sideDist.xyz, sideDist.yzx)
        .mul(step(sideDist.xyz, sideDist.zxy))
        .toVar();
      mask.assign(cmp);
      sideDist.addAssign(cmp.mul(deltaDist));
      mapPos.addAssign(ivec3(cmp).mul(stepDir));
    });

    If(hitMat.equal(0), () => {
      Discard();
    });

    const nLocal = mask.negate().mul(vec3(stepDir)).toVar();
    If(dot(nLocal, nLocal).lessThan(0.5), () => {
      nLocal.assign(signRd.negate());
    });
    const N = normalize(nLocal).toVar();
    const L = normalize(uInvModel.mul(vec4(uSunDir, 0.0)).xyz).toVar();
    const V = rd.negate().toVar();

    // Analytic 12-step shadow ray + 6-neighbor corner AO (skipped when uMaxSteps < 40)
    const shadow = float(1.0).toVar();
    const ao = float(1.0).toVar();
    If(maxStepsI.greaterThanEqual(40), () => {
      const sp = vec3(mapPos).add(0.5).add(N.mul(0.65)).toVar();
      Loop({ start: 1, end: 13, type: 'int', condition: '<' }, ({ i: s }) => {
        const q = ivec3(floor(sp.add(L.mul(float(s).mul(0.85))))).toVar();
        const qOob = q.x
          .lessThan(0)
          .or(q.y.lessThan(0))
          .or(q.z.lessThan(0))
          .or(q.x.greaterThanEqual(sz))
          .or(q.y.greaterThanEqual(sz))
          .or(q.z.greaterThanEqual(sz));
        If(qOob, () => {
          Break();
        });
        const sm = sampleMat(q, sz, szF).toVar();
        If(
          sm
            .greaterThan(0)
            .and(sm.notEqual(4))
            .and(sm.notEqual(6))
            .and(sm.notEqual(7))
            .and(sm.notEqual(10)),
          () => {
            shadow.assign(0.34);
            Break();
          },
        );
      });

      const airCell = mapPos.add(ivec3(round(N))).toVar();
      const occ = float(0.0).toVar();
      If(sampleMat(airCell.add(ivec3(1, 0, 0)), sz, szF).greaterThan(0), () => { occ.addAssign(0.16); });
      If(sampleMat(airCell.add(ivec3(-1, 0, 0)), sz, szF).greaterThan(0), () => { occ.addAssign(0.16); });
      If(sampleMat(airCell.add(ivec3(0, 1, 0)), sz, szF).greaterThan(0), () => { occ.addAssign(0.16); });
      If(sampleMat(airCell.add(ivec3(0, -1, 0)), sz, szF).greaterThan(0), () => { occ.addAssign(0.16); });
      If(sampleMat(airCell.add(ivec3(0, 0, 1)), sz, szF).greaterThan(0), () => { occ.addAssign(0.16); });
      If(sampleMat(airCell.add(ivec3(0, 0, -1)), sz, szF).greaterThan(0), () => { occ.addAssign(0.16); });
      ao.assign(clamp(float(1.0).sub(occ), float(0.3), float(1.0)));
    });

    // Exact hit-voxel face UV for crisp micro-voxel seam & sunlit bevel edge highlight
    const planeCorner = vec3(mapPos).add(select(lessThan(stepDir, ivec3(0)), vec3(1.0), vec3(0.0)));
    const planeP = planeCorner.div(szF).sub(0.5);
    const rdDotN = dot(rd, N);
    const safeRdDotN = select(abs(rdDotN).lessThan(float(0.0001)), float(-0.0001), rdDotN);
    const tPlane = dot(planeP.sub(camLocal), N).div(safeRdDotN);
    const hitVoxFrac = fract(camLocal.add(rd.mul(max(float(0.0), tPlane))).add(0.5).mul(szF));
    const hEx = min(hitVoxFrac.x, float(1.0).sub(hitVoxFrac.x));
    const hEy = min(hitVoxFrac.y, float(1.0).sub(hitVoxFrac.y));
    const hEz = min(hitVoxFrac.z, float(1.0).sub(hitVoxFrac.z));
    const faceEdge = select(
      mask.x.greaterThan(0.5),
      min(hEy, hEz),
      select(mask.y.greaterThan(0.5), min(hEx, hEz), min(hEx, hEy)),
    );
    const ddaSeam = smoothstep(float(0.0), float(0.08), faceEdge);
    const ddaBevel = smoothstep(float(0.055), float(0.115), faceEdge).mul(
      float(1.0).sub(smoothstep(float(0.115), float(0.21), faceEdge)),
    );

    const props = matProps(hitMat).toVar();
    const base = props.rgb.mul(float(0.8).add(ddaSeam.mul(0.2))).toVar();

    // Subtle crater-rim moisture darkening in concave AO creases + slumped-sand slope tint
    const isGranular = hitMat.equal(1).or(hitMat.equal(2)).or(hitMat.equal(3));
    If(isGranular, () => {
      const mpF = vec3(mapPos);
      const rimWave = sin(mpF.x.mul(0.45).add(mpF.z.mul(0.38)))
        .mul(cos(mpF.z.mul(0.29).sub(mpF.x.mul(0.34))))
        .mul(0.5)
        .add(0.5);
      const moist = float(1.0)
        .sub(smoothstep(float(0.45), float(0.95), ao))
        .mul(float(0.14).add(rimWave.mul(0.1)));
      base.mulAssign(float(1.0).sub(moist));

      const sideSlope = float(1.0).sub(abs(N.y));
      const slump = sideSlope.mul(smoothstep(float(0.4), float(0.92), rimWave)).mul(0.12);
      base.assign(mix(base, base.mul(vec3(1.08, 0.98, 0.82)), slump));
    });

    If(hitMat.equal(13).and(uHasHydra.greaterThan(0.5)), () => {
      const huv = fract(
        vec2(float(mapPos.x.add(mapPos.z)), float(mapPos.y))
          .div(szF)
          .mul(1.5)
          .add(vec2(uTime.mul(0.06), float(0.0))),
      );
      base.assign(mix(base, uHydraTexNode.sample(huv).level(0).rgb.mul(1.3), float(0.88)));
    });

    const ndl = max(float(0.0), dot(N, L)).mul(shadow);
    const H = normalize(L.add(V));
    const spec = pow(max(float(0.0001), dot(N, H)), float(32.0)).mul(shadow);
    const fres = pow(max(float(0.0001), float(1.0).sub(max(float(0.0), dot(N, V)))), float(3.0));

    const col = base
      .mul(ao)
      .mul(float(0.34).add(ndl.mul(0.78)))
      .add(vec3(0.96, 0.98, 0.94).mul(ddaBevel).mul(float(0.04).add(ndl.mul(0.14))))
      .add(vec3(0.35, 0.55, 0.7).mul(spec).mul(0.45))
      .add(base.mul(fres).mul(0.25))
      .toVar();

    If(props.a.greaterThan(0.05), () => {
      const pulse = float(1.0)
        .add(uAudio.mul(0.6))
        .add(sin(uTime.mul(4.5).add(float(mapPos.x.add(mapPos.y)))).mul(0.14));
      col.addAssign(base.mul(props.a).mul(0.72).mul(pulse));
    });

    const isTranslucentMat = hitMat.equal(4).or(hitMat.equal(10)).or(hitMat.equal(7));
    const alpha = select(isTranslucentMat, float(0.72), float(1.0));
    return vec4(col, alpha);
  })();

  return mat;
}
