import * as THREE from 'three/webgpu';
import {
  abs,
  atan,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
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
  cos,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { AtlasWorld } from '../data/atlas';
import { clamp as clampNum, mulberry32, Noise2D, smoothstep as smoothstepNum } from './noise';
import { SkyDome } from './sky';
import { EDEN_WORLD, makeTheme, type WorldTheme } from './themes';

export type CinemaShot = 'orbit' | 'dolly' | 'ridge' | 'dawn';

export interface ExplorerInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
}

export interface ExplorerTelemetry {
  world: string;
  biome: string;
  alt: number;
  speed: number;
  headingDeg: number;
  timeLabel: string;
}

export interface ExplorerView {
  headingDeg: number;
  nearGate: boolean;
  speed: number;
}

const TERRAIN_SIZE = 340;
const TERRAIN_SEGMENTS = 240;
const EYE_HEIGHT = 1.72;
const WORLD_RADIUS = 142;
const GATE_DISTANCE = 24;
const GATE_RADIUS = 4.4;
const SPAWN_X = 0;
const SPAWN_Z = 44;
const SPAWN_LEVEL = 12.2;
const GATE_Z = 20;
const STAGE_LEVEL = 9.8;

/**
 * Planet Eden and every Atlas seed: one procedural terrain mesh, animated TSL
 * water, luminous crystal groves, a particle field, volumetric-ish sky and a
 * live shader gate. applyTheme() can rebuild the world in place.
 */
export class PlanetScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private theme: WorldTheme = makeTheme(EDEN_WORLD);
  private noise = new Noise2D(this.theme.seed);
  private offsetX = 0;
  private offsetZ = 0;
  private waterLevel = this.theme.waterLevel;

  private readonly sky: SkyDome;
  private readonly terrain: THREE.Mesh;
  private readonly terrainMat: THREE.MeshStandardNodeMaterial;
  private readonly water: THREE.Mesh;
  private readonly waterMat: THREE.MeshStandardNodeMaterial;
  private readonly sun: THREE.DirectionalLight;
  private readonly fill: THREE.HemisphereLight;
  private readonly ambient: THREE.AmbientLight;
  private readonly decor = new THREE.Group();
  private readonly gate = new THREE.Group();
  private readonly gateDisc: THREE.Mesh;
  private readonly gateOuter: THREE.Mesh;
  private readonly gateFrameMat: THREE.MeshStandardNodeMaterial;
  private readonly gateOuterMat: THREE.MeshStandardNodeMaterial;
  private readonly gateDiscMat: THREE.MeshBasicNodeMaterial;
  private readonly gateGroundRing: THREE.Mesh;
  private readonly gateGroundMat: THREE.MeshBasicNodeMaterial;

  private readonly uTime = uniform(0);
  private readonly uMin = uniform(-10);
  private readonly uMax = uniform(30);
  private readonly uGroundLow = uniform(new THREE.Color('#12291f'));
  private readonly uGroundMid = uniform(new THREE.Color('#246247'));
  private readonly uGroundHigh = uniform(new THREE.Color('#86c7a1'));
  private readonly uGroundPeak = uniform(new THREE.Color('#f0edc0'));
  private readonly uRock = uniform(new THREE.Color('#293a3c'));
  private readonly uDry = uniform(new THREE.Color('#8e7d52'));
  private readonly uCrystalA = uniform(new THREE.Color('#6fffe0'));
  private readonly uCrystalB = uniform(new THREE.Color('#ff9bd5'));
  private readonly uWaterDeep = uniform(new THREE.Color('#05272c'));
  private readonly uWaterShallow = uniform(new THREE.Color('#17979a'));
  private readonly uWaterHighlight = uniform(new THREE.Color('#c3fff0'));

  // Player state
  private yaw = 0;
  private pitch = -0.03;
  private feetY = 0;
  private velocityX = 0;
  private velocityZ = 0;
  private velocityY = 0;
  private onGround = true;
  private bobPhase = 0;
  private currentSpeed = 0;
  private baseFov = 71;
  private spawnPoint = new THREE.Vector3(0, 0, 44);
  private gateCenter = new THREE.Vector3(0, 8, 20);
  private forwardX = 0;
  private forwardZ = -1;
  private elapsedTime = 0;
  private cinemaTime = 0;
  private lastCinemaShot: CinemaShot = 'orbit';

  constructor() {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, 1.6, 0.08, 1500);
    this.camera.rotation.order = 'YXZ';

    this.scene.background = new THREE.Color('#04090b');
    this.scene.fog = new THREE.FogExp2(new THREE.Color('#0a2323'), 0.0032);

    this.sky = new SkyDome(950, 1300, 0x5eed1);
    this.scene.add(this.sky.group);

    // ------------------------------------------------------------- lights
    this.sun = new THREE.DirectionalLight(0xffefd0, 3.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 260;
    this.sun.shadow.camera.left = -62;
    this.sun.shadow.camera.right = 62;
    this.sun.shadow.camera.top = 62;
    this.sun.shadow.camera.bottom = -62;
    this.sun.shadow.bias = -0.0007;
    this.sun.shadow.normalBias = 0.16;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.fill = new THREE.HemisphereLight(0x8be8d3, 0x11221d, 1.05);
    this.scene.add(this.fill);
    this.ambient = new THREE.AmbientLight(0xa0d3c4, 0.16);
    this.scene.add(this.ambient);

    // ------------------------------------------------------------- terrain
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
    geo.rotateX(-Math.PI / 2);
    this.terrainMat = new THREE.MeshStandardNodeMaterial();
    this.terrainMat.roughness = 0.86;
    this.terrainMat.metalness = 0.04;
    this.terrainMat.name = 'terrain-node-material';
    this.buildTerrainShader();
    this.terrain = new THREE.Mesh(geo, this.terrainMat);
    this.terrain.name = 'terrain';
    this.terrain.receiveShadow = true;
    this.terrain.frustumCulled = true;
    this.scene.add(this.terrain);

    // ------------------------------------------------------------- water
    const waterGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardNodeMaterial();
    this.waterMat.transparent = true;
    this.waterMat.opacity = 0.84;
    this.waterMat.depthWrite = false;
    this.waterMat.roughness = 0.18;
    this.waterMat.metalness = 0.25;
    this.waterMat.name = 'water-node-material';
    this.buildWaterShader();
    this.water = new THREE.Mesh(waterGeo, this.waterMat);
    this.water.name = 'water';
    this.water.renderOrder = 3;
    this.scene.add(this.water);

    // ------------------------------------------------------------- portal gate
    this.gateFrameMat = new THREE.MeshStandardNodeMaterial();
    this.gateFrameMat.roughness = 0.28;
    this.gateFrameMat.metalness = 0.72;
    this.gateOuterMat = new THREE.MeshStandardNodeMaterial();
    this.gateOuterMat.roughness = 0.22;
    this.gateOuterMat.metalness = 0.5;

    const frameGeo = new THREE.TorusGeometry(GATE_RADIUS, 0.2, 28, 128);
    const frame = new THREE.Mesh(frameGeo, this.gateFrameMat);
    frame.castShadow = true;
    frame.name = 'gate-frame';
    this.gate.add(frame);

    const outerGeo = new THREE.TorusGeometry(GATE_RADIUS + 0.56, 0.055, 14, 128);
    this.gateOuter = new THREE.Mesh(outerGeo, this.gateOuterMat);
    this.gateOuter.name = 'gate-outer-ring';
    this.gate.add(this.gateOuter);

    const discGeo = new THREE.CircleGeometry(GATE_RADIUS - 0.2, 96);
    this.gateDiscMat = new THREE.MeshBasicNodeMaterial();
    this.gateDiscMat.side = THREE.DoubleSide;
    const groundRingGeo = new THREE.TorusGeometry(GATE_RADIUS + 0.3, 0.06, 10, 128);
    this.gateGroundMat = new THREE.MeshBasicNodeMaterial();
    this.gateGroundMat.transparent = true;
    this.gateGroundMat.depthWrite = false;
    this.gateGroundMat.side = THREE.DoubleSide;
    this.gateGroundMat.blending = THREE.AdditiveBlending;
    this.buildPortalShader();
    this.gateDisc = new THREE.Mesh(discGeo, this.gateDiscMat);
    this.gateDisc.name = 'gate-vortex';
    this.gate.add(this.gateDisc);

    this.gateGroundRing = new THREE.Mesh(groundRingGeo, this.gateGroundMat);
    this.gateGroundRing.rotation.x = Math.PI / 2;
    this.gateGroundRing.position.y = -GATE_RADIUS - 0.28;
    this.gateGroundRing.name = 'gate-ground-ring';
    this.gate.add(this.gateGroundRing);

    this.gate.visible = true;
    this.scene.add(this.gate);
    this.scene.add(this.decor);

    this.applyTheme(this.theme);
  }

  // ================================================================ shaders

  private buildTerrainShader(): void {
    const n = vec2(positionWorld.x, positionWorld.z);
    const hN = clamp(positionWorld.y.sub(this.uMin).div(this.uMax.sub(this.uMin)), 0.0, 1.0);

    let base = mix(this.uGroundLow, this.uGroundMid, smoothstep(0.02, 0.36, hN));
    base = mix(base, this.uGroundHigh, smoothstep(0.36, 0.74, hN));
    base = mix(base, this.uGroundPeak, smoothstep(0.82, 0.99, hN).mul(0.58));

    // Broad, soft colour drift makes the ground feel painted rather than banded.
    const drift = mx_noise_float(n.mul(0.065).add(vec2(1.4, 2.7)));
    base = base.mul(drift.mul(0.15).add(0.95));

    const dryPatch = smoothstep(0.15, 0.55, mx_fractal_noise_float(n.mul(0.03).add(vec2(5.2, 1.1)), 3, 2.0, 0.5));
    base = mix(base, this.uDry, dryPatch.mul(0.34));

    const rockMask = float(1).sub(smoothstep(0.58, 0.86, normalWorld.y));
    base = mix(base, this.uRock, rockMask.mul(0.86));

    const fine = mx_noise_float(n.mul(0.52).add(vec2(2.1, 4.7)));
    base = base.mul(fine.mul(0.09).add(0.95));

    // Bioluminescent ground veins — thin, slow-pulsing TSL cracks.
    const veinN = mx_noise_float(n.mul(0.29).add(vec2(7.3, 2.2)));
    const cracks = pow(float(1).sub(abs(veinN)), 22.0);
    const pulse = sin(this.uTime.mul(0.7).add(veinN.mul(4.0))).mul(0.18).add(0.82);
    const glow = cracks.mul(pulse).mul(float(1).sub(rockMask.mul(0.55)));

    this.terrainMat.colorNode = base.add(this.uCrystalA.mul(glow.mul(0.42)));
    this.terrainMat.emissiveNode = this.uCrystalA.mul(glow.mul(0.5));
  }

  private buildWaterShader(): void {
    const wx = positionWorld.x;
    const wz = positionWorld.z;
    const t = this.uTime;
    const wave = sin(wx.mul(0.36).add(t.mul(0.72))).mul(cos(wz.mul(0.3).sub(t.mul(0.55))));
    const wave2 = mx_noise_float(vec2(wx.mul(0.2).add(t.mul(0.055)), wz.mul(0.21).sub(t.mul(0.04))));
    const surface = smoothstep(-0.6, 0.85, wave.mul(0.52).add(wave2.mul(0.85)));
    let wc = mix(this.uWaterDeep, this.uWaterShallow, surface);
    const viewV = normalize(cameraPosition.sub(positionWorld));
    const fres = pow(float(1).sub(max(dot(vec3(0.0, 1.0, 0.0), viewV), 0.0)), 3.0);
    wc = wc.add(this.uWaterHighlight.mul(fres.mul(0.28)));
    const glint = abs(sin(wx.mul(1.35).add(t.mul(1.15))).mul(sin(wz.mul(1.21).sub(t.mul(0.92)))));
    const sparkle = pow(glint, 26.0).mul(smoothstep(-0.1, 0.55, wave2).mul(0.7).add(0.3));
    wc = wc.add(this.uWaterHighlight.mul(sparkle.mul(1.35)));
    this.waterMat.colorNode = wc;
    this.waterMat.emissiveNode = this.uWaterHighlight.mul(sparkle.mul(0.5));
  }

  private buildPortalShader(): void {
    const p = uv().sub(0.5).mul(2.0);
    const r = length(p);
    const a = atan(p.y, p.x);
    const t = this.uTime;
    const swirl = sin(a.mul(5.0).add(r.mul(10.0)).sub(t.mul(1.9))).mul(0.5).add(0.5);
    const swirl2 = sin(a.mul(3.0).sub(r.mul(17.0)).add(t.mul(1.25)).add(swirl.mul(2.3))).mul(0.5).add(0.5);
    const energy = swirl.mul(0.45).add(swirl2.mul(0.55)).mul(swirl2.mul(0.7).add(0.3));
    const glow = pow(max(float(1).sub(r), 0.0), 0.58);

    let pc = mix(this.uWaterDeep.mul(0.85), this.uCrystalA.mul(0.66), smoothstep(0.12, 0.86, energy));
    pc = pc.add(this.uCrystalB.mul(pow(energy, 4.0).mul(0.92)));
    pc = pc.add(this.uCrystalA.mul(pow(swirl, 10.0).mul(0.22)));
    pc = pc.add(this.uCrystalA.mul(exp(r.mul(-5.5)).mul(0.3)));
    pc = pc.mul(glow.mul(1.05));

    this.gateDiscMat.colorNode = pc;
    const ringGlow = pow(swirl.mul(0.6).add(0.4), 2.0).mul(0.65).add(0.35);
    const ringPulse = sin(this.uTime.mul(1.3)).mul(0.15).add(0.85);
    this.gateGroundMat.colorNode = this.uCrystalA.mul(ringGlow).mul(ringPulse).mul(1.6);
    this.gateGroundMat.opacityNode = float(0.72);
  }

  // ================================================================ heightfield

  private rawHeight(x: number, z: number): number {
    const t = this.theme;
    const n = this.noise;
    const xo = x + this.offsetX;
    const zo = z + this.offsetZ;
    const f = t.frequency;

    // Soft domain warp gives ridgelines a less "Perlin" silhouette.
    const warpX = n.fbm(xo * 0.011 + 4.3, zo * 0.011 - 5.1, 2) * 18;
    const warpZ = n.fbm(xo * 0.011 - 8.7, zo * 0.011 + 3.9, 2) * 18;

    const hills = n.fbm((xo + warpX) * f, (zo + warpZ) * f, 4, 2.03, 0.52) * t.hillAmount;
    const ridgeBase = n.ridged((xo + warpX * 0.5) * f * 1.74 + 11.3, (zo + warpZ * 0.5) * f * 1.74 - 7.9, 4, 2.08, 0.52);
    const ridge = Math.pow(ridgeBase, 1.55) * t.ridgeAmount;
    const detail = n.fbm(xo * 0.105, zo * 0.105, 3, 2.0, 0.5) * t.detailAmount;
    const micro = n.noise(xo * 0.42, zo * 0.42) * 0.16;

    const natural = hills + ridge + detail + micro - t.ridgeAmount * 0.17;

    // A sculpted valley floor gives every world a guaranteed hero vista:
    // the player wakes on a gentle rise and looks straight down a wide
    // corridor towards the gate, with the natural terrain rolling in beyond.
    const zCap = z < 6 ? 6 - z : z > 54 ? z - 54 : 0;
    const lateral = Math.sqrt(x * x + zCap * zCap);
    const corridor = 1 - smoothstepNum(8, 27, lateral);
    const t0 = clampNum((SPAWN_Z - z) / (SPAWN_Z - GATE_Z), 0, 1);
    const pathLevel = SPAWN_LEVEL + (STAGE_LEVEL - SPAWN_LEVEL) * t0;
    return natural + (pathLevel - natural) * corridor;
  }

  heightAt(x: number, z: number): number {
    return this.rawHeight(x, z);
  }

  // ================================================================ theme apply

  applyTheme(theme: WorldTheme): void {
    this.theme = theme;
    this.noise = new Noise2D(theme.seed ^ 0x9e3779b9);
    this.offsetX = (((theme.seed >>> 0) % 4096) / 4096 - 0.5) * 90;
    this.offsetZ = ((((theme.seed >>> 12) >>> 0) % 4096) / 4096 - 0.5) * 90;

    // Every world shares the same composed stage; the sculpted corridor in
    // rawHeight() guarantees a clear view of the gate from the landing spot.
    const spawnX = SPAWN_X;
    const spawnZ = SPAWN_Z;
    const spawnH = this.rawHeight(spawnX, spawnZ);

    // If a seed's chosen landing spot happens to be underwater, lower the sea
    // rather than drowning the camera — lakes stay where they are lower still.
    this.waterLevel = Math.min(theme.waterLevel, spawnH - 2.8);

    // Recompute the terrain grid.
    const geo = this.terrain.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    let minH = Infinity;
    let maxH = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.rawHeight(x, z);
      pos.setY(i, y);
      if (y < minH) minH = y;
      if (y > maxH) maxH = y;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    this.uMin.value = minH;
    this.uMax.value = maxH;
    this.uTime.value = this.elapsedTime;

    // Colours.
    const setU = (u: { value: THREE.Color }, css: string) => u.value.set(css);
    setU(this.uGroundLow, theme.groundLow);
    setU(this.uGroundMid, theme.groundMid);
    setU(this.uGroundHigh, theme.groundHigh);
    setU(this.uGroundPeak, theme.sunTint);
    setU(this.uRock, theme.rock);
    setU(this.uDry, theme.dry);
    setU(this.uCrystalA, theme.crystalA);
    setU(this.uCrystalB, theme.crystalB);
    setU(this.uWaterDeep, theme.waterDeep);
    setU(this.uWaterShallow, theme.waterShallow);
    setU(this.uWaterHighlight, theme.waterHighlight);

    // Sky + atmosphere.
    this.sky.setTheme(theme);
    this.sun.color.set(theme.sunColor);
    this.sun.intensity = 3.0 + (1 - Math.min(1, theme.bloomStrength)) * 0.7;
    this.fill.color.set(theme.horizon);
    this.fill.groundColor.set(theme.groundLow);
    this.fill.intensity = 1.02;
    this.ambient.color.set(theme.ambient);
    this.ambient.intensity = 0.2;
    this.scene.fog = new THREE.FogExp2(new THREE.Color(theme.fog), theme.isPortal ? 0.0044 : 0.0035);

    // Water plane.
    this.water.position.y = this.waterLevel;
    this.water.visible = true;

    // Gate material palette.
    this.gateFrameMat.color.set(theme.zenith);
    this.gateFrameMat.emissive.set(theme.crystalA);
    this.gateFrameMat.emissiveIntensity = 1.65;
    this.gateOuterMat.color.set(theme.zenith);
    this.gateOuterMat.emissive.set(theme.crystalB);
    this.gateOuterMat.emissiveIntensity = 1.35;

    // Spawn and gate placement.
    this.spawnPoint.set(spawnX, spawnH + EYE_HEIGHT, spawnZ);
    this.yaw = Math.atan2(spawnX, spawnZ);
    this.pitch = -0.035;
    this.forwardX = -Math.sin(this.yaw);
    this.forwardZ = -Math.cos(this.yaw);
    this.feetY = spawnH;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.onGround = true;
    this.currentSpeed = 0;
    this.bobPhase = 0;
    this.camera.fov = this.baseFov;
    this.camera.position.set(spawnX, spawnH + EYE_HEIGHT, spawnZ);
    this.camera.up.set(0, 1, 0);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.updateProjectionMatrix();

    const gx = spawnX + this.forwardX * GATE_DISTANCE;
    const gz = spawnZ + this.forwardZ * GATE_DISTANCE;
    const gh = this.rawHeight(gx, gz);
    const centerY = gh + GATE_RADIUS + 0.42;
    this.gateCenter.set(gx, centerY, gz);
    this.gate.position.set(gx, centerY, gz);
    this.gate.rotation.set(0, this.yaw, 0);
    this.gate.visible = true;

    this.sun.target.position.set(spawnX, spawnH, spawnZ);
    const sd = theme.sunDir;
    this.sun.position.set(spawnX + sd[0] * 105, spawnH + sd[1] * 105, spawnZ + sd[2] * 105);
    this.sun.target.updateMatrixWorld();

    this.buildDecor(theme, spawnX, spawnZ, gx, gz);
    this.cinemaTime = 0;
    this.lastCinemaShot = 'orbit';
    this.elapsedTime = 0;
    this.uTime.value = 0;
  }

  // ================================================================ decoration

  private clearDecor(): void {
    for (const child of [...this.decor.children]) {
      this.decor.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
  }

  private buildDecor(theme: WorldTheme, spawnX: number, spawnZ: number, gateX: number, gateZ: number): void {
    this.clearDecor();
    const rng = mulberry32(theme.seed ^ 0x51f15e);
    const total = theme.crystalCount;
    const mainCount = Math.round(total * 0.76);
    const secondCount = total - mainCount;
    const crystalGeo = new THREE.OctahedronGeometry(0.55, 0);
    crystalGeo.scale(1, 1.0, 1);

    const makeMat = (css: string, emissive: number, rough: number): THREE.MeshStandardNodeMaterial => {
      const m = new THREE.MeshStandardNodeMaterial();
      m.color.set(css);
      m.roughness = rough;
      m.metalness = 0.26;
      m.emissive.set(css);
      m.emissiveIntensity = emissive;
      return m;
    };
    const matA = makeMat(theme.crystalA, 0.85 + theme.weirdness * 0.45, 0.17);
    const matB = makeMat(theme.crystalB, 0.78 + theme.weirdness * 0.42, 0.2);

    // Path corridor mask: keep the gate sightline readable.
    const pdx = gateX - spawnX;
    const pdz = gateZ - spawnZ;
    const pLen = Math.hypot(pdx, pdz) || 1;
    const nx = pdx / pLen;
    const nz = pdz / pLen;
    const tooCloseToPath = (x: number, z: number, width = 4.1): boolean => {
      const relX = x - spawnX;
      const relZ = z - spawnZ;
      const along = relX * nx + relZ * nz;
      const perp = Math.abs(relX * nz - relZ * nx);
      return along > -3 && along < 31 && perp < width;
    };

    const used: Array<{ x: number; z: number; r: number }> = [];
    const canPlace = (x: number, z: number, minDist: number): boolean => {
      if (Math.hypot(x - spawnX, z - spawnZ) < 3.7) return false;
      if (Math.hypot(x - gateX, z - gateZ) < GATE_RADIUS + 2.2) return false;
      if (tooCloseToPath(x, z)) return false;
      for (const u of used) if (Math.hypot(u.x - x, u.z - z) < minDist) return false;
      const h = this.rawHeight(x, z);
      if (h < this.waterLevel + 0.45) return false;
      return true;
    };

    const matricesA: THREE.Matrix4[] = [];
    const matricesB: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const clusters = Math.max(8, Math.round(total / 7));
    let guard = 0;

    const addCrystal = (x: number, z: number, big = 1): boolean => {
      if (matricesA.length + matricesB.length >= total) return false;
      if (!canPlace(x, z, 1.25)) return false;
      const h = this.rawHeight(x, z);
      const sy = (1.9 + Math.pow(rng(), 1.5) * 3.8) * big;
      const sxz = 0.62 + rng() * 1.15;
      const leanX = (rng() - 0.5) * 0.34;
      const leanZ = (rng() - 0.5) * 0.34;
      dummy.position.set(x, h + 0.55 * sy * 0.64, z);
      dummy.rotation.set(leanX, rng() * Math.PI * 2, leanZ);
      dummy.scale.set(sxz, sy, sxz);
      dummy.updateMatrix();
      const isMain = rng() < 0.76 && matricesA.length < mainCount;
      if (isMain) matricesA.push(dummy.matrix.clone());
      else matricesB.push(dummy.matrix.clone());
      used.push({ x, z, r: 1.2 });
      return true;
    };

    // Anchor a few hero crystals in front of the spawn — the signature vista.
    const rx = -this.forwardZ;
    const rz = this.forwardX;
    const heroAttempts: Array<[number, number, number]> = [
      [spawnX + this.forwardX * 11 + rx * 7.2, spawnZ + this.forwardZ * 11 + rz * 7.2, 1.55],
      [spawnX + this.forwardX * 13 - rx * 8.2, spawnZ + this.forwardZ * 13 - rz * 8.2, 1.75],
      [spawnX + this.forwardX * 20 + rx * 9.5, spawnZ + this.forwardZ * 20 + rz * 9.5, 1.45],
      [spawnX + this.forwardX * 19 - rx * 11, spawnZ + this.forwardZ * 19 - rz * 11, 1.4],
      [spawnX - this.forwardX * 7 + rx * 9, spawnZ - this.forwardZ * 7 + rz * 9, 1.25],
    ];
    for (const [hx, hz, big] of heroAttempts) addCrystal(hx, hz, big);

    for (let c = 0; c < clusters && matricesA.length + matricesB.length < total && guard < 900; c++) {
      const ang = rng() * Math.PI * 2;
      const dist = 7 + Math.sqrt(rng()) * 78;
      const cx = spawnX + Math.cos(ang) * dist;
      const cz = spawnZ + Math.sin(ang) * dist;
      const members = 2 + Math.floor(rng() * 5);
      for (let j = 0; j < members && matricesA.length + matricesB.length < total; j++) {
        guard++;
        const a2 = rng() * Math.PI * 2;
        const rr = 0.8 + rng() * 4.4;
        addCrystal(cx + Math.cos(a2) * rr, cz + Math.sin(a2) * rr, 0.85 + rng() * 0.5);
      }
    }
    while (matricesA.length + matricesB.length < total && guard < 1400) {
      guard++;
      const ang = rng() * Math.PI * 2;
      const dist = 8 + Math.sqrt(rng()) * 95;
      addCrystal(spawnX + Math.cos(ang) * dist, spawnZ + Math.sin(ang) * dist, 0.8 + rng() * 0.6);
    }

    const makeInstances = (mats: THREE.Matrix4[], material: THREE.MeshStandardNodeMaterial, name: string): void => {
      if (mats.length === 0) return;
      const mesh = new THREE.InstancedMesh(crystalGeo, material, mats.length);
      mesh.name = name;
      for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.computeBoundingSphere();
      this.decor.add(mesh);
    };
    makeInstances(matricesA, matA, 'crystal-grove-primary');
    makeInstances(matricesB, matB, 'crystal-grove-secondary');

    // Firefly motes / spores: additive points, seeded around the spawn basin.
    const moteCount = 420;
    const mpos = new Float32Array(moteCount * 3);
    const mcol = new Float32Array(moteCount * 3);
    const ca = new THREE.Color(theme.crystalA);
    const cb = new THREE.Color(theme.crystalB);
    const cw = new THREE.Color('#ffffff');
    const tmp = new THREE.Color();
    for (let i = 0; i < moteCount; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 4 + Math.sqrt(rng()) * 70;
      const x = spawnX + Math.cos(ang) * dist;
      const z = spawnZ + Math.sin(ang) * dist;
      const h = this.rawHeight(x, z);
      const mh = Math.max(h, this.waterLevel);
      mpos[i * 3] = x;
      mpos[i * 3 + 1] = mh + 0.5 + Math.pow(rng(), 1.7) * 11;
      mpos[i * 3 + 2] = z;
      tmp.copy(rng() < 0.6 ? ca : cb).lerp(cw, rng() * 0.5);
      const bright = 0.45 + rng() * 0.65;
      mcol[i * 3] = tmp.r * bright;
      mcol[i * 3 + 1] = tmp.g * bright;
      mcol[i * 3 + 2] = tmp.b * bright;
    }
    const mgeo = new THREE.BufferGeometry();
    mgeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
    mgeo.setAttribute('color', new THREE.BufferAttribute(mcol, 3));
    const mmat = new THREE.PointsMaterial({
      size: 0.42,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const motes = new THREE.Points(mgeo, mmat);
    motes.name = 'firefly-motes';
    motes.frustumCulled = false;
    this.decor.add(motes);

    // A second, nearer swarm for depth: brighter, slightly larger.
    const nearCount = 110;
    const npos = new Float32Array(nearCount * 3);
    const ncol = new Float32Array(nearCount * 3);
    for (let i = 0; i < nearCount; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 3 + Math.sqrt(rng()) * 24;
      const x = spawnX + Math.cos(ang) * dist;
      const z = spawnZ + Math.sin(ang) * dist;
      const h = this.rawHeight(x, z);
      npos[i * 3] = x;
      npos[i * 3 + 1] = Math.max(h, this.waterLevel) + 0.4 + rng() * 5.5;
      npos[i * 3 + 2] = z;
      tmp.copy(rng() < 0.65 ? ca : cw).lerp(cb, rng() * 0.35);
      const bright = 0.65 + rng() * 0.55;
      ncol[i * 3] = tmp.r * bright;
      ncol[i * 3 + 1] = tmp.g * bright;
      ncol[i * 3 + 2] = tmp.b * bright;
    }
    const ngeo = new THREE.BufferGeometry();
    ngeo.setAttribute('position', new THREE.BufferAttribute(npos, 3));
    ngeo.setAttribute('color', new THREE.BufferAttribute(ncol, 3));
    const nmat = new THREE.PointsMaterial({
      size: 0.75,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const near = new THREE.Points(ngeo, nmat);
    near.name = 'firefly-motes-near';
    near.frustumCulled = false;
    near.renderOrder = 4;
    this.decor.add(near);

  }

  // ================================================================ explorer input / camera

  onPointerLook(dx: number, dy: number): void {
    this.yaw -= dx * 0.00215;
    this.pitch = clampNum(this.pitch - dy * 0.00215, -1.38, 1.38);
  }

  resetToSpawn(): void {
    this.feetY = this.spawnPoint.y - EYE_HEIGHT;
    this.yaw = Math.atan2(this.spawnPoint.x, this.spawnPoint.z);
    this.pitch = -0.035;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.onGround = true;
    this.forwardX = -Math.sin(this.yaw);
    this.forwardZ = -Math.cos(this.yaw);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  /** Teleport the explorer to ground level at an X/Z position (native tool portals). */
  teleportTo(x: number, z: number): void {
    const floor = Math.max(this.rawHeight(x, z), this.waterLevel - 0.28);
    this.feetY = floor;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.onGround = true;
    this.camera.position.x = x;
    this.camera.position.z = z;
    this.camera.position.y = floor + EYE_HEIGHT;
  }

  updateExplorer(dt: number, time: number, input: ExplorerInput): void {
    this.elapsedTime = time;
    this.uTime.value = time;
    const step = Math.min(dt, 0.05);

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    let wishX = 0;
    let wishZ = 0;
    if (input.forward) {
      wishX += fx;
      wishZ += fz;
    }
    if (input.back) {
      wishX -= fx;
      wishZ -= fz;
    }
    if (input.right) {
      wishX += rx;
      wishZ += rz;
    }
    if (input.left) {
      wishX -= rx;
      wishZ -= rz;
    }
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const sprinting = input.sprint && wishLen > 0.01;
    const targetSpeed = sprinting ? 12.4 : 6.6;
    const accel = this.onGround ? 12 : 4.5;
    const blend = 1 - Math.exp(-accel * step);
    this.velocityX += (wishX * targetSpeed - this.velocityX) * blend;
    this.velocityZ += (wishZ * targetSpeed - this.velocityZ) * blend;

    // Horizontal integration with a shoreline check (terrain below sea = blocked).
    const nextX = this.camera.position.x + this.velocityX * step;
    const nextZ = this.camera.position.z + this.velocityZ * step;
    const radius = Math.hypot(nextX, nextZ);
    const groundNext = this.rawHeight(nextX, nextZ);
    const blockedByWater = groundNext < this.waterLevel - 0.28;
    if (radius < WORLD_RADIUS && !blockedByWater) {
      this.camera.position.x = nextX;
      this.camera.position.z = nextZ;
    } else {
      this.velocityX *= 0.25;
      this.velocityZ *= 0.25;
    }

    // Vertical movement: snap to terrain while grounded, otherwise integrate gravity.
    const groundHere = this.rawHeight(this.camera.position.x, this.camera.position.z);
    const floor = Math.max(groundHere, this.waterLevel - 0.28);
    if (this.onGround && input.jump) {
      this.velocityY = 8.9;
      this.onGround = false;
    } else if (this.onGround) {
      if (this.feetY - floor > 0.9) {
        this.onGround = false;
        this.velocityY = 0;
      } else {
        this.feetY = floor;
        this.velocityY = 0;
      }
    }
    if (!this.onGround) {
      this.velocityY -= 23.5 * step;
      this.feetY += this.velocityY * step;
      if (this.feetY <= floor) {
        this.feetY = floor;
        this.velocityY = 0;
        this.onGround = true;
      }
    }

    // Camera.
    const hSpeed = Math.hypot(this.velocityX, this.velocityZ);
    this.currentSpeed = hSpeed;
    if (hSpeed > 0.2 && this.onGround) this.bobPhase += step * (sprinting ? 13.5 : 9.3);
    const bob = this.onGround ? Math.sin(this.bobPhase) * Math.min(0.055, hSpeed * 0.006) : 0;
    this.camera.position.y = this.feetY + EYE_HEIGHT + bob;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    const targetFov = this.baseFov + (sprinting ? 7 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, step * 5.5);
    this.camera.updateProjectionMatrix();

    // Sun shadow volume follows the player so shadows never "run out".
    const tx = this.camera.position.x;
    const tz = this.camera.position.z;
    this.sun.target.position.set(tx, this.feetY, tz);
    const sd = this.theme.sunDir;
    this.sun.position.set(tx + sd[0] * 105, this.feetY + sd[1] * 105, tz + sd[2] * 105);
    this.sun.target.updateMatrixWorld();

    this.sky.follow(this.camera);
    this.updateAtmosphere(time, step);
  }

  private updateAtmosphere(time: number, _dt: number): void {
    // Subtle breathing gate visuals.
    const breathe = 1 + Math.sin(time * 1.15) * 0.006;
    this.gateDisc.scale.setScalar(breathe);
    this.gateOuter.rotation.z = time * 0.055;
    const glow = 0.75 + Math.sin(time * 1.4) * 0.15;
    this.gateFrameMat.emissiveIntensity = 1.55 + glow * 0.25;
    // Gentle sprite drift for the near swarm (rotation only, cheap and smooth).
    const near = this.decor.getObjectByName('firefly-motes-near');
    if (near) near.position.y = Math.sin(time * 0.33) * 0.45;
    const far = this.decor.getObjectByName('firefly-motes');
    if (far) far.position.y = Math.sin(time * 0.19 + 1.2) * 0.3;
  }

  isNearGate(): boolean {
    const dx = this.camera.position.x - this.gateCenter.x;
    const dz = this.camera.position.z - this.gateCenter.z;
    return Math.hypot(dx, dz) < 10.5;
  }

  getTelemetry(): ExplorerTelemetry {
    const heading = ((-this.yaw * 180) / Math.PI % 360 + 360) % 360;
    return {
      world: this.theme.name,
      biome: this.theme.biome,
      alt: this.feetY,
      speed: this.currentSpeed,
      headingDeg: heading,
      timeLabel: this.theme.isPortal ? 'Portal twilight' : 'Golden hour',
    };
  }

  getTheme(): WorldTheme {
    return this.theme;
  }

  getSpawn(): THREE.Vector3 {
    return this.spawnPoint.clone();
  }

  getGateCenter(): THREE.Vector3 {
    return this.gateCenter.clone();
  }

  // ================================================================ cinema director

  beginCinema(): void {
    this.cinemaTime = 0;
    this.lastCinemaShot = 'orbit';
  }

  setCinemaShot(shot: CinemaShot): void {
    if (shot !== this.lastCinemaShot) {
      this.lastCinemaShot = shot;
      this.cinemaTime = 0;
    }
  }

  updateCinema(dt: number, time: number, shot: CinemaShot, paused: boolean): void {
    this.elapsedTime = time;
    this.uTime.value = time;
    if (!paused) this.cinemaTime += Math.min(dt, 0.05);
    const ct = this.cinemaTime;
    const t = time;
    const focus = this.gateCenter;
    const sp = this.spawnPoint;
    const fwdX = this.forwardX;
    const fwdZ = this.forwardZ;
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const groundAt = (x: number, z: number) => this.rawHeight(x, z);

    let px = focus.x;
    let py = focus.y;
    let pz = focus.z;
    let lookX = focus.x;
    let lookY = focus.y;
    let lookZ = focus.z;
    let fov = 48;
    let roll = 0;

    if (shot === 'orbit') {
      const ang = ct * 0.105 + 0.55;
      const radius = 22.5;
      px = focus.x + Math.cos(ang) * radius;
      pz = focus.z + Math.sin(ang) * radius;
      py = focus.y + 4.2 + Math.sin(ang * 1.4) * 2.4;
      py = Math.max(py, groundAt(px, pz) + 2.2);
      lookX = focus.x;
      lookY = focus.y - 0.6;
      lookZ = focus.z;
      fov = 48;
    } else if (shot === 'dolly') {
      const k = 0.5 - 0.5 * Math.cos(ct * 0.14);
      const p0x = sp.x + rightX * 4.8 + fwdX * 1.5;
      const p0z = sp.z + rightZ * 4.8 + fwdZ * 1.5;
      const p0y = Math.max(this.feetY, this.spawnPoint.y - EYE_HEIGHT) + 1.0;
      const p1x = sp.x + fwdX * 11 + rightX * 11.5;
      const p1z = sp.z + fwdZ * 11 + rightZ * 11.5;
      const p1y = p0y + 9.0;
      const p2x = focus.x - fwdX * 1.5 + rightX * 1.2;
      const p2z = focus.z - fwdZ * 1.5 + rightZ * 1.2;
      const p2y = focus.y - 1.6;
      const inv = 1 - k;
      px = inv * inv * p0x + 2 * inv * k * p1x + k * k * p2x;
      py = inv * inv * p0y + 2 * inv * k * p1y + k * k * p2y;
      pz = inv * inv * p0z + 2 * inv * k * p1z + k * k * p2z;
      py = Math.max(py, groundAt(px, pz) + 1.8);
      lookX = focus.x;
      lookY = focus.y - 0.4;
      lookZ = focus.z;
      fov = 62 - k * 14;
    } else if (shot === 'ridge') {
      const ang = 0.52 + ct * 0.041;
      const radius = 48;
      px = focus.x + Math.cos(ang) * radius;
      pz = focus.z + Math.sin(ang) * radius;
      py = groundAt(px, pz) + 15 + Math.sin(ang * 1.1) * 3.5;
      lookX = focus.x;
      lookY = focus.y + 1.5;
      lookZ = focus.z;
      fov = 37;
    } else {
      // 'dawn' — a low, breathing arc from the spawn side with the sun behind the gate.
      const sway = Math.sin(ct * 0.12) * 0.16;
      const ang = this.yaw + Math.PI + sway;
      const radius = 31;
      px = focus.x + Math.sin(ang) * radius;
      pz = focus.z + Math.cos(ang) * radius;
      py = Math.max(groundAt(px, pz) + 2.0, focus.y - 2.0);
      lookX = focus.x;
      lookY = focus.y - 0.8;
      lookZ = focus.z;
      fov = 40;
      roll = Math.sin(ct * 0.2) * 0.014;
    }

    this.camera.position.set(px, py, pz);
    this.camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    this.camera.lookAt(lookX, lookY, lookZ);
    this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3.2);
    this.camera.updateProjectionMatrix();

    // Follow the cinematic camera with the sun shadow frustum as well.
    this.sun.target.position.set(lookX, lookY, lookZ);
    const sd = this.theme.sunDir;
    this.sun.position.set(lookX + sd[0] * 105, lookY + sd[1] * 105, lookZ + sd[2] * 105);
    this.sun.target.updateMatrixWorld();

    this.sky.follow(this.camera);
    this.updateAtmosphere(t, dt);
  }

  endCinema(): void {
    this.camera.up.set(0, 1, 0);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.resetToSpawn();
  }

  applyWorld(world: AtlasWorld): WorldTheme {
    const theme = makeTheme(world);
    this.applyTheme(theme);
    return theme;
  }
}
