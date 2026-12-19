import * as THREE from 'three/webgpu';
import {
  abs,
  atan,
  cameraPosition,
  dot,
  float,
  fract,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { SkyDome } from './sky';
import { EDEN_WORLD, makeTheme, type WorldTheme } from './themes';

const ORBIT_THEME: WorldTheme = makeTheme(EDEN_WORLD);

/**
 * The hero object: a fully procedural, TSL-shaded planet with a luminous
 * atmosphere shell, neo-brutalist ring system and parallax star dome.
 * It backs the launcher, the Atlas and the Planet Synth.
 */
export class OrbitalScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly theme: WorldTheme = ORBIT_THEME;

  private readonly sky: SkyDome;
  private readonly world = new THREE.Group();
  private readonly planet: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly sun: THREE.DirectionalLight;
  private readonly fill: THREE.HemisphereLight;
  private readonly rimLight: THREE.PointLight;

  private readonly uTime = uniform(0);
  private readonly uAudio = uniform(0);

  private readonly uOceanAbyss = uniform(new THREE.Color('#02141b'));
  private readonly uOcean = uniform(new THREE.Color('#0a6f79'));
  private readonly uLand = uniform(new THREE.Color('#19a58c'));
  private readonly uHighland = uniform(new THREE.Color('#a6e6bd'));
  private readonly uPeak = uniform(new THREE.Color('#f8e7b0'));
  private readonly uVein = uniform(new THREE.Color('#6fffe0'));
  private readonly uAccentB = uniform(new THREE.Color('#ffb86b'));
  private readonly uAtmo = uniform(new THREE.Color('#53ffe0'));
  private readonly uRingA = uniform(new THREE.Color('#8bffdf'));
  private readonly uRingB = uniform(new THREE.Color('#ffd18a'));
  private readonly uHaze = uniform(new THREE.Color('#7cd9c5'));

  private readonly basePos = new THREE.Vector3(7.8, 1.5, 0);
  private readonly pointer = new THREE.Vector2();
  private pointerTarget = new THREE.Vector2(0, 0);
  private elapsed = 0;
  private audioLevel = 0;
  private viewportAspect = 1.6;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 700);
    this.camera.position.set(0, 0, 38);
    this.camera.lookAt(0, 0, 0);

    this.scene.background = new THREE.Color('#02070a');

    this.sky = new SkyDome(260, 780, 0x51a7);
    this.sky.setTheme(ORBIT_THEME);
    this.scene.add(this.sky.group);

    this.scene.add(this.world);

    // ---------------------------------------------------------------- planet
    const planetGeo = new THREE.SphereGeometry(8.4, 160, 112);
    const planetMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.2,
    });
    planetMat.name = 'orbital-planet';

    const p = positionLocal;
    const spin = this.uTime.mul(0.04);
    const nLarge = mx_fractal_noise_float(p.mul(0.26).add(vec3(spin.mul(0.55), 0, spin.mul(0.2))), 5, 2.07, 0.55);
    const nMid = mx_fractal_noise_float(p.mul(0.62).add(vec3(4.2, spin.mul(0.3), -1.8)), 4, 2.15, 0.5);
    const nFine = mx_noise_float(p.mul(1.65).add(vec3(1.3, 2.7, spin.mul(0.8))));
    const relief = nLarge.add(nMid.mul(0.34)).add(nFine.mul(0.07));

    const landMask = smoothstep(-0.018, 0.19, relief);
    const highMask = smoothstep(0.16, 0.5, relief);
    const peakMask = smoothstep(0.38, 0.62, relief);
    const polar = smoothstep(0.63, 0.98, abs(p.y).div(8.4));

    // Ocean depths ripple with a second, slow noise.
    const depthNoise = mx_noise_float(p.mul(0.72).add(vec3(spin.mul(-0.8), 1.4, 2.2)));
    const ocean = mix(this.uOceanAbyss, this.uOcean, smoothstep(-0.35, 0.3, depthNoise.add(relief.mul(0.8))));
    let land = mix(this.uLand, this.uHighland, highMask);
    land = mix(land, this.uPeak, peakMask.mul(0.72));

    let col = mix(ocean, land, landMask);
    // Ice caps.
    col = mix(col, this.uHaze.mul(1.35).add(0.15), polar.mul(0.74).mul(landMask.add(0.25)));

    // Glowing continental veins for that unmistakable EDEN bioluminescence.
    const veinBase = smoothstep(0.22, 0.68, nLarge.mul(0.8).add(nMid.mul(0.6)));
    const veinLines = pow(max(sin(relief.mul(19.0).add(nMid.mul(10.0))), 0.0), 8.0);
    const vein = veinLines.mul(landMask).mul(veinBase);
    col = col.add(this.uVein.mul(vein.mul(0.55)));
    // A touch of warm updraft over the highlands.
    const warm = smoothstep(0.2, 0.58, relief).mul(0.12);
    col = mix(col, this.uAccentB, warm.mul(landMask).mul(0.42));

    planetMat.colorNode = col;
    planetMat.emissiveNode = this.uVein.mul(vein.mul(0.45)).add(this.uVein.mul(0.025));

    this.planet = new THREE.Mesh(planetGeo, planetMat);
    this.planet.name = 'procedural-planet';
    this.world.add(this.planet);

    // ---------------------------------------------------------------- atmosphere halo
    const haloGeo = new THREE.SphereGeometry(8.75, 80, 48);
    const haloMat = new THREE.MeshBasicNodeMaterial();
    haloMat.transparent = true;
    haloMat.depthWrite = false;
    haloMat.side = THREE.BackSide;
    haloMat.blending = THREE.AdditiveBlending;
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const rim = float(1).sub(abs(dot(normalize(normalWorld), viewDir)));
    const haloStrength = pow(rim, float(2.8));
    haloMat.colorNode = this.uAtmo.mul(haloStrength.mul(1.35));
    haloMat.opacityNode = haloStrength.mul(0.85);
    this.halo = new THREE.Mesh(haloGeo, haloMat);
    this.halo.name = 'atmosphere-halo';
    this.halo.renderOrder = 2;
    this.world.add(this.halo);

    // ---------------------------------------------------------------- ring system
    const ringGeo = new THREE.RingGeometry(11.8, 17.35, 220, 1);
    const ringMat = new THREE.MeshBasicNodeMaterial();
    ringMat.transparent = true;
    ringMat.depthWrite = false;
    ringMat.side = THREE.DoubleSide;
    ringMat.blending = THREE.NormalBlending;
    const rp = positionLocal;
    const r = length(vec2(rp.x, rp.y));
    const ang = atan(rp.y, rp.x);
    const ringT = this.uTime.mul(0.09);
    const bandA = sin(r.mul(3.6).add(ringT)).mul(0.5).add(0.5);
    const bandB = sin(r.mul(13.0).sub(this.uTime.mul(0.22)).add(sin(ang.mul(5.0)).mul(0.6))).mul(0.5).add(0.5);
    const bandC = sin(r.mul(45.0).add(this.uTime.mul(0.3))).mul(0.5).add(0.5);
    const gaps = smoothstep(0.07, 0.22, abs(fract(r.mul(0.115).add(0.11)).sub(0.5)));
    const startFade = smoothstep(11.8, 12.6, r);
    const endFade = float(1).sub(smoothstep(16.4, 17.35, r));
    const ringDensity = startFade.mul(endFade).mul(mix(0.38, 1.0, bandA)).mul(mix(0.55, 1.0, bandB)).mul(gaps);
    let ringCol = mix(this.uRingA, this.uRingB, bandA.mul(0.72).add(bandC.mul(0.28)));
    ringCol = ringCol.mul(0.75).add(this.uRingA.mul(bandC.mul(0.3)));
    ringMat.colorNode = ringCol;
    ringMat.opacityNode = ringDensity.mul(0.7);
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.name = 'ring-system';
    this.ring.rotation.x = -1.17;
    this.ring.rotation.z = 0.25;
    this.ring.renderOrder = 1;
    this.world.add(this.ring);

    // ---------------------------------------------------------------- lights
    this.sun = new THREE.DirectionalLight(0xfff2d6, 4.1);
    this.sun.position.set(-14, 18, 22);
    this.world.add(this.sun);
    this.world.add(this.sun.target);

    this.fill = new THREE.HemisphereLight(0x67e3d0, 0x0b1a22, 0.72);
    this.world.add(this.fill);

    this.rimLight = new THREE.PointLight(0xffb86b, 150, 60, 2);
    this.rimLight.position.set(15, -5, 12);
    this.world.add(this.rimLight);

    this.setTheme(ORBIT_THEME);
    this.setViewport(1.6);
  }

  setTheme(theme: WorldTheme): void {
    this.setColor(this.uOceanAbyss, theme.zenith);
    this.setColor(this.uOcean, theme.waterShallow);
    this.setColor(this.uLand, theme.groundMid);
    this.setColor(this.uHighland, theme.groundHigh);
    this.setColor(this.uPeak, theme.sunTint);
    this.setColor(this.uVein, theme.crystalA);
    this.setColor(this.uAccentB, theme.crystalB);
    this.setColor(this.uAtmo, theme.accentCss);
    this.setColor(this.uRingA, theme.crystalA);
    this.setColor(this.uRingB, theme.sunTint);
    this.setColor(this.uHaze, theme.horizon);

    this.sun.color.set(theme.sunColor);
    this.sun.intensity = 2.95;
    this.fill.color.set(theme.horizon);
    this.fill.groundColor.set(theme.zenith);
    this.fill.intensity = 0.48;
    this.rimLight.color.set(theme.crystalB);
    this.rimLight.intensity = 95;

    // The orbital backdrop sits behind glass UI: keep its atmosphere deep and
    // let the planet, ring sparkle and accents carry the light.
    this.sky.setTheme({
      ...theme,
      zenith: shadeColor(theme.zenith, 0.55),
      horizon: shadeColor(theme.horizon, 0.32),
      skyLow: shadeColor(theme.skyLow, 0.45),
      sunTint: shadeColor(theme.sunTint, 0.9),
    });
  }

  private setColor(target: { value: THREE.Color }, css: string): void {
    target.value.set(css);
  }

  setViewport(aspect: number): void {
    this.viewportAspect = aspect;
    this.camera.aspect = aspect;
    if (aspect >= 1.28) {
      this.basePos.set(7.9, 1.45, 0);
      this.camera.position.z = 38;
    } else if (aspect >= 0.9) {
      this.basePos.set(5.6, 2.2, 0);
      this.camera.position.z = 41;
    } else {
      this.basePos.set(0, 4.8, 0);
      this.camera.position.z = 40;
    }
    this.camera.updateProjectionMatrix();
    this.applyTransform(0);
  }

  private applyTransform(_dt: number): void {
    this.world.position.set(
      this.basePos.x + this.pointer.x * 0.55,
      this.basePos.y - this.pointer.y * 0.38,
      this.basePos.z,
    );
    this.world.rotation.z = -0.035 + this.pointer.x * 0.015;
    this.camera.position.x = this.pointer.x * -0.6;
    this.camera.position.y = this.pointer.y * 0.35;
    this.camera.lookAt(0, 0, 0);
  }

  setPointer(nx: number, ny: number): void {
    this.pointerTarget.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1));
  }

  setAudioLevel(level: number): void {
    this.audioLevel = level;
  }

  update(dt: number, time: number): void {
    this.elapsed = time;
    this.uTime.value = time;
    this.pointer.lerp(this.pointerTarget, 1 - Math.exp(-dt * 2.4));
    this.uAudio.value += (this.audioLevel - this.uAudio.value) * Math.min(1, dt * 5.0);
    this.applyTransform(dt);

    // Slow rotation plus a little audio-driven breathing.
    this.planet.rotation.y += dt * 0.028;
    this.planet.rotation.z = Math.sin(time * 0.05) * 0.035;
    this.halo.rotation.y -= dt * 0.01;
    this.ring.rotation.z += dt * 0.013;

    const pulse = 1 + this.uAudio.value * 0.42;
    this.rimLight.intensity = 86 * pulse + Math.sin(time * 0.42) * 8;
    this.halo.scale.setScalar(1 + this.uAudio.value * 0.018 + Math.sin(time * 0.7) * 0.002);
    this.sun.intensity = 2.95 + this.uAudio.value * 0.55;

    this.sky.follow(this.camera);
  }
}

function shadeColor(css: string, factor: number): string {
  const c = new THREE.Color(css);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}
