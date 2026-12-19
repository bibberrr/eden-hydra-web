import * as THREE from 'three/webgpu';
import {
  abs,
  dot,
  exp,
  float,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  smoothstep,
  uniform,
} from 'three/tsl';
import type { WorldTheme } from './themes';
import { mulberry32 } from './noise';

/**
 * A procedural TSL sky dome: vertical atmosphere gradient, horizon band, sun
 * disc + bloom-friendly halo, and a fixed field of stars. Each scene owns one
 * and simply calls setTheme() when a portal changes the world.
 */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly group = new THREE.Group();
  private readonly material: THREE.MeshBasicNodeMaterial;
  private readonly starsMaterial: THREE.PointsMaterial | null = null;

  private readonly uZenith = uniform(new THREE.Color('#02090d'));
  private readonly uHorizon = uniform(new THREE.Color('#1d766f'));
  private readonly uLow = uniform(new THREE.Color('#061417'));
  private readonly uSunTint = uniform(new THREE.Color('#ffe6a8'));
  private readonly uSunDir = uniform(new THREE.Vector3(0.3, 0.5, -0.8).normalize());

  constructor(radius = 700, starCount = 900, seed = 4242) {
    this.group.name = 'sky-dome';
    this.group.renderOrder = -10;

    const geometry = new THREE.SphereGeometry(radius, 48, 32);
    const material = new THREE.MeshBasicNodeMaterial();
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.depthTest = true;
    material.fog = false;

    const dir = normalize(positionLocal);
    const h = dir.y;

    // Below the horizon we fade into the low sky haze; above it the zenith takes over.
    const above = mix(this.uHorizon, this.uZenith, pow(smoothstep(-0.02, 1.0, h), float(0.52)));
    const below = mix(this.uLow, this.uHorizon, smoothstep(-0.65, 0.01, h));
    let col = mix(below, above, smoothstep(-0.03, 0.08, h));

    // Soft horizon glow belt.
    col = col.add(this.uHorizon.mul(exp(abs(h).mul(-11.0)).mul(0.22)));

    // Sun: compact HDR disc, a wide halo, and a very broad warm wash.
    const sunDot = max(dot(dir, this.uSunDir), 0.0);
    col = col.add(this.uSunTint.mul(pow(sunDot, 3000.0).mul(7.0)));
    col = col.add(this.uSunTint.mul(pow(sunDot, 110.0).mul(0.55)));
    col = col.add(this.uSunTint.mul(pow(sunDot, 9.0).mul(0.11)));

    material.colorNode = col;
    this.material = material;

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.group.add(this.mesh);

    if (starCount > 0) {
      const starGeo = new THREE.BufferGeometry();
      const positions = new Float32Array(starCount * 3);
      const colors = new Float32Array(starCount * 3);
      const rand = mulberry32(seed);
      for (let i = 0; i < starCount; i++) {
        // Distribute on the upper sky, slightly weighted toward the horizon.
        const theta = rand() * Math.PI * 2;
        const y = 0.03 + Math.pow(rand(), 0.72) * 0.94;
        const rr = Math.sqrt(Math.max(0, 1 - y * y));
        const r = radius * 0.94;
        positions[i * 3] = Math.cos(theta) * rr * r;
        positions[i * 3 + 1] = y * r;
        positions[i * 3 + 2] = Math.sin(theta) * rr * r;
        const warmth = rand();
        const brightness = 0.45 + Math.pow(rand(), 2.2) * 0.55;
        colors[i * 3] = (warmth > 0.78 ? 1.0 : 0.68) * brightness;
        colors[i * 3 + 1] = (warmth > 0.78 ? 0.85 : 0.9) * brightness;
        colors[i * 3 + 2] = (warmth > 0.78 ? 0.66 : 1.0) * brightness;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const starMat = new THREE.PointsMaterial({
        size: Math.max(0.75, radius * 0.0022),
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const stars = new THREE.Points(starGeo, starMat);
      stars.frustumCulled = false;
      stars.renderOrder = -9;
      stars.name = 'star-field';
      this.group.add(stars);
      this.starsMaterial = starMat;
    }
  }

  setTheme(theme: WorldTheme): void {
    this.uZenith.value.set(theme.zenith);
    this.uHorizon.value.set(theme.horizon);
    this.uLow.value.set(theme.skyLow);
    this.uSunTint.value.set(theme.sunTint);
    const d = theme.sunDir;
    this.uSunDir.value.set(d[0], d[1], d[2]).normalize();
    if (this.starsMaterial) this.starsMaterial.opacity = theme.isPortal ? 0.92 : 0.92;
  }

  /** Sky follows the camera so it behaves like an infinite, parallax-free dome. */
  follow(camera: THREE.Camera): void {
    this.group.position.copy(camera.position);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.group.traverse((o) => {
      if (o instanceof THREE.Points) {
        (o.geometry as THREE.BufferGeometry).dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
