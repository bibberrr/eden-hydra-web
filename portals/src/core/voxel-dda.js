/* EDEN // HYDRA v6.3.0 — Single-Draw-Call GLSL 300 es 3D-Texture DDA Voxel Raymarcher
   (AI Portals · Three.js r170 ESM · WebGL2 · MIT/Apache-2.0 clean-room)
   Renders up to 96^3 voxel volumes in 1 draw-call using Amanatides-Woo 3D DDA,
   strict GLSL 300 es scalar-safe ray math, soft shadows, 6-neighbor AO, Fresnel crystal sheen,
   emissive audio pulse, live Hydra o0 projection, Portal Clash clipping, fog, ACES & sRGB output! */

import * as THREE from "three";
import { getDummyBlackTexture } from "./voxel-core.js";

export class VoxelDdaVolume {
  constructor(size = 48, worldExtent = 3.2, opts = {}) {
    this.size = Math.max(16, Math.min(96, size | 0));
    this.worldExtent = worldExtent;
    this.isQuest3 = !!opts.isQuest3;
    this.grid = new Uint8Array(this.size * this.size * this.size);

    this.tex3d = new THREE.Data3DTexture(this.grid, this.size, this.size, this.size);
    this.tex3d.format = THREE.RedFormat;
    this.tex3d.type = THREE.UnsignedByteType;
    this.tex3d.minFilter = THREE.NearestFilter;
    this.tex3d.magFilter = THREE.NearestFilter;
    this.tex3d.wrapS = THREE.ClampToEdgeWrapping;
    this.tex3d.wrapT = THREE.ClampToEdgeWrapping;
    this.tex3d.wrapR = THREE.ClampToEdgeWrapping;
    this.tex3d.unpackAlignment = 1;
    this.tex3d.needsUpdate = true;

    const dummyTex = getDummyBlackTexture();
    const sunDir = opts.sunDir instanceof THREE.Vector3
      ? opts.sunDir.clone().normalize()
      : new THREE.Vector3(0.58, 0.78, 0.35).normalize();

    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      {
        uVol: { value: this.tex3d },
        uSize: { value: this.size },
        uTime: { value: 0 },
        uAudio: { value: 0 },
        uSunDir: { value: sunDir },
        uHydraTex: { value: opts.hydraTex || dummyTex },
        uHasHydra: { value: opts.hydraTex ? 1.0 : 0.0 },
        uMaxSteps: { value: this.isQuest3 ? 48 : 96 },
        uModel: { value: new THREE.Matrix4() },
        uInvModel: { value: new THREE.Matrix4() },
      },
    ]);

    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: this.uniforms,
      clipping: true,
      fog: true,
      transparent: true,
      depthWrite: true,
      side: THREE.BackSide,
      vertexShader: `
        out vec3 vLocalPos;
        out vec3 vWorldPos;
        #include <clipping_planes_pars_vertex>
        #include <fog_pars_vertex>
        void main() {
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <clipping_planes_vertex>
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        precision highp float;
        precision highp sampler3D;

        uniform sampler3D uVol;
        uniform float uSize;
        uniform float uTime;
        uniform float uAudio;
        uniform vec3 uSunDir;
        uniform sampler2D uHydraTex;
        uniform float uHasHydra;
        uniform int uMaxSteps;
        uniform mat4 uModel;
        uniform mat4 uInvModel;

        in vec3 vLocalPos;
        in vec3 vWorldPos;
        out vec4 fragColor;

        #include <clipping_planes_pars_fragment>
        #include <fog_pars_fragment>

        vec3 makeSafeRd(vec3 d) {
          return vec3(
            abs(d.x) < 1e-5 ? (d.x < 0.0 ? -1e-5 : 1e-5) : d.x,
            abs(d.y) < 1e-5 ? (d.y < 0.0 ? -1e-5 : 1e-5) : d.y,
            abs(d.z) < 1e-5 ? (d.z < 0.0 ? -1e-5 : 1e-5) : d.z
          );
        }

        int sampleMat(ivec3 p, int sz) {
          if (p.x < 0 || p.y < 0 || p.z < 0 || p.x >= sz || p.y >= sz || p.z >= sz) return 0;
          return int(texelFetch(uVol, p, 0).r * 255.0 + 0.5);
        }

        vec4 matProps(int m) {
          // vec4(r, g, b, emissive)
          if (m == 1) return vec4(0.39, 0.45, 0.55, 0.0);
          if (m == 2) return vec4(0.24, 0.58, 0.36, 0.0);
          if (m == 3) return vec4(0.90, 0.76, 0.48, 0.0);
          if (m == 4) return vec4(0.14, 0.74, 0.88, 0.14);
          if (m == 5) return vec4(1.00, 0.34, 0.06, 1.60);
          if (m == 6) return vec4(1.00, 0.68, 0.14, 1.85);
          if (m == 7) return vec4(0.74, 0.80, 0.86, 0.08);
          if (m == 8) return vec4(0.18, 0.12, 0.28, 0.08);
          if (m == 9) return vec4(0.14, 0.96, 0.86, 1.45);
          if (m == 10) return vec4(0.66, 0.94, 1.00, 0.28);
          if (m == 11) return vec4(0.55, 0.35, 0.20, 0.0);
          if (m == 12) return vec4(0.60, 0.68, 0.78, 0.06);
          if (m == 13) return vec4(0.86, 0.28, 0.96, 1.35);
          if (m == 14) return vec4(0.22, 1.00, 0.12, 1.85);
          return vec4(0.5, 0.5, 0.5, 0.0);
        }

        vec2 intersectBox(vec3 ro, vec3 invRd, out vec3 entryMask) {
          vec3 t0 = (vec3(-0.5) - ro) * invRd;
          vec3 t1 = (vec3(0.5) - ro) * invRd;
          vec3 tmin = min(t0, t1);
          vec3 tmax = max(t0, t1);
          float tNear = max(max(tmin.x, tmin.y), tmin.z);
          float tFar = min(min(tmax.x, tmax.y), tmax.z);
          if (tmin.x >= tmin.y && tmin.x >= tmin.z) {
            entryMask = vec3(1.0, 0.0, 0.0);
          } else if (tmin.y >= tmin.z) {
            entryMask = vec3(0.0, 1.0, 0.0);
          } else {
            entryMask = vec3(0.0, 0.0, 1.0);
          }
          return vec2(tNear, tFar);
        }

        void main() {
          vec3 camLocal = (uInvModel * vec4(cameraPosition, 1.0)).xyz;
          vec3 rawRd = vLocalPos - camLocal;
          float rdLen = length(rawRd);
          if (rdLen < 1e-6) discard;
          vec3 rd = rawRd / rdLen;
          vec3 safeRd = makeSafeRd(rd);
          vec3 invRd = 1.0 / safeRd;

          vec3 entryMask = vec3(0.0, 1.0, 0.0);
          vec2 boxT = intersectBox(camLocal, invRd, entryMask);
          if (boxT.y < 0.0 || boxT.x > boxT.y) discard;

          float tStart = max(0.0005, boxT.x);
          vec3 startPos = (camLocal + rd * tStart + vec3(0.5)) * uSize;
          int sz = int(uSize);
          ivec3 mapPos = clamp(ivec3(floor(startPos)), ivec3(0), ivec3(sz - 1));

          vec3 deltaDist = abs(invRd);
          vec3 sgnRd = vec3(
            safeRd.x < 0.0 ? -1.0 : 1.0,
            safeRd.y < 0.0 ? -1.0 : 1.0,
            safeRd.z < 0.0 ? -1.0 : 1.0
          );
          ivec3 stepDir = ivec3(sgnRd);
          vec3 sideDist = (sgnRd * (vec3(mapPos) - startPos) + (sgnRd * 0.5 + 0.5)) * deltaDist;

          int hitMat = 0;
          vec3 mask = entryMask;
          float stepT = 0.0;

          for (int i = 0; i < 128; i++) {
            if (i >= uMaxSteps) break;
            if (mapPos.x < 0 || mapPos.y < 0 || mapPos.z < 0 || mapPos.x >= sz || mapPos.y >= sz || mapPos.z >= sz) break;
            int m = sampleMat(mapPos, sz);
            if (m > 0) {
              hitMat = m;
              break;
            }
            vec3 cmp;
            if (sideDist.x <= sideDist.y && sideDist.x <= sideDist.z) {
              cmp = vec3(1.0, 0.0, 0.0);
            } else if (sideDist.y <= sideDist.z) {
              cmp = vec3(0.0, 1.0, 0.0);
            } else {
              cmp = vec3(0.0, 0.0, 1.0);
            }
            mask = cmp;
            stepT = dot(sideDist, cmp);
            sideDist += cmp * deltaDist;
            mapPos += ivec3(cmp) * stepDir;
          }

          if (hitMat == 0) discard;

          vec3 hitLocal = camLocal + rd * (tStart + stepT / max(1.0, uSize));

          // Portal x Portal Clash clipping at the exact raymarched voxel hit surface
          #if NUM_CLIPPING_PLANES > 0
            vec3 hitClipPos = -(viewMatrix * (uModel * vec4(hitLocal, 1.0))).xyz;
            for (int ci = 0; ci < UNION_CLIPPING_PLANES; ci++) {
              vec4 cPlane = clippingPlanes[ci];
              if (dot(hitClipPos, cPlane.xyz) > cPlane.w) discard;
            }
            #if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
              bool cClipped = true;
              for (int ci = UNION_CLIPPING_PLANES; ci < NUM_CLIPPING_PLANES; ci++) {
                vec4 cPlane = clippingPlanes[ci];
                cClipped = (dot(hitClipPos, cPlane.xyz) > cPlane.w) && cClipped;
              }
              if (cClipped) discard;
            #endif
          #endif

          vec3 nLocal = -mask * sgnRd;
          if (dot(nLocal, nLocal) < 0.5) nLocal = -sgnRd;
          vec3 N = normalize(nLocal);
          vec3 rawSunL = (uInvModel * vec4(uSunDir, 0.0)).xyz;
          float sunLen = length(rawSunL);
          vec3 L = sunLen > 1e-5 ? (rawSunL / sunLen) : vec3(0.58, 0.78, 0.24);
          vec3 safeL = normalize(makeSafeRd(L));
          vec3 V = -rd;

          // Analytic 14-step soft shadow ray along safeL
          float shadow = 1.0;
          vec3 sp = vec3(mapPos) + vec3(0.5) + N * 0.65;
          for (int s = 1; s <= 14; s++) {
            ivec3 q = ivec3(floor(sp + safeL * (float(s) * 0.85)));
            if (q.x < 0 || q.y < 0 || q.z < 0 || q.x >= sz || q.y >= sz || q.z >= sz) break;
            int sm = sampleMat(q, sz);
            if (sm > 0 && sm != 4 && sm != 6 && sm != 7 && sm != 10) {
              shadow = min(shadow, mix(0.32, 0.68, float(s) / 14.0));
              if (s <= 4) break;
            }
          }

          // 6-neighbor corner AO using integer-rounded normal step
          ivec3 airCell = mapPos + ivec3(round(N));
          float occ = 0.0;
          if (sampleMat(airCell + ivec3(1, 0, 0), sz) > 0) occ += 0.14;
          if (sampleMat(airCell + ivec3(-1, 0, 0), sz) > 0) occ += 0.14;
          if (sampleMat(airCell + ivec3(0, 1, 0), sz) > 0) occ += 0.14;
          if (sampleMat(airCell + ivec3(0, -1, 0), sz) > 0) occ += 0.14;
          if (sampleMat(airCell + ivec3(0, 0, 1), sz) > 0) occ += 0.14;
          if (sampleMat(airCell + ivec3(0, 0, -1), sz) > 0) occ += 0.14;
          float ao = clamp(1.0 - occ, 0.38, 1.0);

          vec4 props = matProps(hitMat);
          vec3 base = props.rgb;
          if (hitMat == 13 && uHasHydra > 0.5) {
            vec2 huv = fract((vec2(float(mapPos.x + mapPos.z), float(mapPos.y)) / uSize) * 1.5 + vec2(uTime * 0.06, 0.0));
            base = mix(base, texture(uHydraTex, huv).rgb * 1.3, 0.88);
          }

          float ndl = max(0.0, dot(N, safeL)) * shadow;
          vec3 H = normalize(safeL + V);
          float spec = pow(max(0.0, dot(N, H)), 32.0) * shadow;
          float fres = pow(1.0 - max(0.0, dot(N, V)), 3.0);

          vec3 hemi = mix(vec3(0.16, 0.20, 0.32), vec3(0.86, 0.94, 1.0), N.y * 0.5 + 0.5);
          vec3 col = base * ao * (hemi * 0.42 + vec3(1.02, 0.98, 0.92) * (0.24 + 0.78 * ndl));
          col += vec3(0.42, 0.72, 0.96) * spec * (hitMat == 10 || hitMat == 9 ? 0.92 : 0.44);
          col += mix(base, vec3(0.55, 0.92, 1.0), 0.45) * fres * (hitMat == 10 ? 0.65 : 0.28);

          if (props.a > 0.05) {
            float pulse = 1.0 + uAudio * 0.6 + 0.14 * sin(uTime * 4.5 + float(mapPos.x + mapPos.y));
            col += base * props.a * 0.74 * pulse;
          }

          col = clamp(col, vec3(0.0), vec3(18.0));

          #ifdef USE_FOG
            float hitFogDepth = -(viewMatrix * (uModel * vec4(hitLocal, 1.0))).z;
            #ifdef FOG_EXP2
              float ddaFogFactor = 1.0 - exp(-fogDensity * fogDensity * hitFogDepth * hitFogDepth);
            #else
              float ddaFogFactor = smoothstep(fogNear, fogFar, hitFogDepth);
            #endif
            col = mix(col, fogColor, clamp(ddaFogFactor, 0.0, 1.0));
          #endif

          float alpha = (hitMat == 4 || hitMat == 10 || hitMat == 7) ? 0.74 : 1.0;
          fragColor = vec4(col, alpha);

          #if defined( TONE_MAPPING )
            fragColor.rgb = toneMapping( fragColor.rgb );
          #endif
          fragColor = linearToOutputTexel( fragColor );
        }
      `,
    });

    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = "EdenVoxelDdaVolume";
    this.mesh.scale.setScalar(worldExtent);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noCollide = true;
    this.mesh.userData.isVoxel = true;
  }

  uploadGrid(srcU8) {
    if (srcU8 && srcU8.length >= this.grid.length) {
      this.grid.set(srcU8.subarray(0, this.grid.length));
    }
    this.tex3d.needsUpdate = true;
  }

  setHydraTexture(tex) {
    this.uniforms.uHydraTex.value = tex || getDummyBlackTexture();
    this.uniforms.uHasHydra.value = tex ? 1.0 : 0.0;
  }

  update(dt, opts = {}) {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
    this.uniforms.uTime.value += step;
    if (opts.audio !== undefined) this.uniforms.uAudio.value = Number(opts.audio) || 0;
    if (opts.sunDir) this.uniforms.uSunDir.value.copy(opts.sunDir).normalize();
    if (opts.isVr !== undefined) {
      this.uniforms.uMaxSteps.value = opts.isVr || this.isQuest3 ? 48 : 96;
    }
    this.mesh.updateWorldMatrix(true, false);
    this.uniforms.uModel.value.copy(this.mesh.matrixWorld);
    this.uniforms.uInvModel.value.copy(this.mesh.matrixWorld).invert();
  }

  dispose() {
    this.geo?.dispose?.();
    this.mat?.dispose?.();
    this.tex3d?.dispose?.();
  }
}
