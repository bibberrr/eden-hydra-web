// EDEN // HYDRA — 100% Voxelized Mechanical Joint Rigs (Phase 3 Moonshot)
// Inspired by clean-room articulated voxel concepts (leonardran/dirt-village MIT + ethanwiegert/agent-inception MIT).
// Self-contained: imports Three.js via 'three/webgpu' with zero circular dependency on voxel-world-core.js.
// Zero raw GLSL, zero ShaderMaterial, zero RawShaderMaterial.

import * as THREE from 'three/webgpu';

export const VOXEL_RIG_JOINT_TYPES = Object.freeze([
  'hinge',
  'axle',
  'motor',
  'spring',
  'piston',
  'emitter',
]);

export const MAX_ACTIVE_RIGS = 12;

export const VOXEL_RIG_CATALOG = Object.freeze({
  'voxel-rover': Object.freeze({
    id: 'voxel-rover',
    name: 'Voxel Rover',
    description: '4-wheel articulated voxel rover with spinning axles, suspension spring bounce, headlights, and rotating roof turret.',
    speed: 6.4,
    turnRate: 1.85,
    hoverHeight: 0.02,
    voxelSize: 0.14,
    jointTypes: Object.freeze(['axle', 'spring', 'motor', 'hinge', 'emitter']),
    joints: Object.freeze([
      Object.freeze({ id: 'chassis_spring', type: 'spring', axis: 'y', min: -0.06, max: 0.06, stiffness: 8.0 }),
      Object.freeze({ id: 'axle_fl', type: 'axle', axis: 'x', motor: 'drive_motor', wheelRadius: 0.28 }),
      Object.freeze({ id: 'axle_fr', type: 'axle', axis: 'x', motor: 'drive_motor', wheelRadius: 0.28 }),
      Object.freeze({ id: 'axle_rl', type: 'axle', axis: 'x', motor: 'drive_motor', wheelRadius: 0.28 }),
      Object.freeze({ id: 'axle_rr', type: 'axle', axis: 'x', motor: 'drive_motor', wheelRadius: 0.28 }),
      Object.freeze({ id: 'drive_motor', type: 'motor', axis: 'x', maxRpm: 320 }),
      Object.freeze({ id: 'turret_yaw', type: 'hinge', axis: 'y', min: -Math.PI, max: Math.PI }),
      Object.freeze({ id: 'turret_pitch', type: 'hinge', axis: 'x', min: -0.45, max: 0.25 }),
      Object.freeze({ id: 'barrel_recoil', type: 'spring', axis: 'z', min: -0.22, max: 0.0, stiffness: 14.0 }),
      Object.freeze({ id: 'headlights', type: 'emitter', color: 0xfff0b3, intensity: 1.0 }),
      Object.freeze({ id: 'muzzle_emitter', type: 'emitter', color: 0xffaa33, intensity: 1.8 }),
    ]),
  }),
  'voxel-skiff': Object.freeze({
    id: 'voxel-skiff',
    name: 'Voxel Grav-Skiff',
    description: 'Hovering voxel grav-skiff with twin plasma thruster rings, stabilizer pistons, and bobbing spring motion.',
    speed: 10.5,
    turnRate: 2.35,
    hoverHeight: 1.35,
    voxelSize: 0.14,
    jointTypes: Object.freeze(['spring', 'motor', 'hinge', 'piston', 'emitter']),
    joints: Object.freeze([
      Object.freeze({ id: 'hover_spring', type: 'spring', axis: 'y', min: -0.24, max: 0.24, stiffness: 4.5 }),
      Object.freeze({ id: 'bank_hinge', type: 'hinge', axis: 'z', min: -0.42, max: 0.42 }),
      Object.freeze({ id: 'thruster_ring_l', type: 'motor', axis: 'z', maxRpm: 420 }),
      Object.freeze({ id: 'thruster_ring_r', type: 'motor', axis: 'z', maxRpm: 420 }),
      Object.freeze({ id: 'fin_piston_l', type: 'piston', axis: 'y', stroke: 0.14 }),
      Object.freeze({ id: 'fin_piston_r', type: 'piston', axis: 'y', stroke: 0.14 }),
      Object.freeze({ id: 'turret_yaw', type: 'hinge', axis: 'y', min: -1.1, max: 1.1 }),
      Object.freeze({ id: 'plasma_emit_l', type: 'emitter', color: 0x33f0ff, intensity: 1.4 }),
      Object.freeze({ id: 'plasma_emit_r', type: 'emitter', color: 0x33f0ff, intensity: 1.4 }),
      Object.freeze({ id: 'muzzle_emitter', type: 'emitter', color: 0x66f7ff, intensity: 2.0 }),
    ]),
  }),
  'voxel-turret': Object.freeze({
    id: 'voxel-turret',
    name: 'Voxel Tripod Turret',
    description: 'Tripod voxel defense walker with oscillating piston legs and rotating voxel mortar barrel.',
    speed: 2.2,
    turnRate: 1.25,
    hoverHeight: 0.0,
    voxelSize: 0.15,
    jointTypes: Object.freeze(['piston', 'hinge', 'motor', 'spring', 'emitter']),
    joints: Object.freeze([
      Object.freeze({ id: 'leg_piston_0', type: 'piston', axis: 'y', stroke: 0.18, phase: 0 }),
      Object.freeze({ id: 'leg_piston_1', type: 'piston', axis: 'y', stroke: 0.18, phase: (Math.PI * 2) / 3 }),
      Object.freeze({ id: 'leg_piston_2', type: 'piston', axis: 'y', stroke: 0.18, phase: (Math.PI * 4) / 3 }),
      Object.freeze({ id: 'leg_hinge_0', type: 'hinge', axis: 'x', min: -0.24, max: 0.24 }),
      Object.freeze({ id: 'leg_hinge_1', type: 'hinge', axis: 'x', min: -0.24, max: 0.24 }),
      Object.freeze({ id: 'leg_hinge_2', type: 'hinge', axis: 'x', min: -0.24, max: 0.24 }),
      Object.freeze({ id: 'turret_motor', type: 'motor', axis: 'y', maxRpm: 45 }),
      Object.freeze({ id: 'mortar_hinge', type: 'hinge', axis: 'x', min: -0.65, max: 0.1 }),
      Object.freeze({ id: 'mortar_recoil', type: 'spring', axis: 'z', min: -0.26, max: 0.0, stiffness: 12.0 }),
      Object.freeze({ id: 'muzzle_emitter', type: 'emitter', color: 0xff6b2b, intensity: 2.1 }),
    ]),
  }),
});

// Face definitions with outward normals, CCW vertex corners, and 4-neighbor AO tangent offsets.
const VOXEL_FACES = [
  {
    dir: [1, 0, 0], // +X
    corners: [
      { p: [1, 0, 1], s1: [0, -1, 0], s2: [0, 0, 1], c: [0, -1, 1] },
      { p: [1, 0, 0], s1: [0, -1, 0], s2: [0, 0, -1], c: [0, -1, -1] },
      { p: [1, 1, 0], s1: [0, 1, 0], s2: [0, 0, -1], c: [0, 1, -1] },
      { p: [1, 1, 1], s1: [0, 1, 0], s2: [0, 0, 1], c: [0, 1, 1] },
    ],
  },
  {
    dir: [-1, 0, 0], // -X
    corners: [
      { p: [0, 0, 0], s1: [0, -1, 0], s2: [0, 0, -1], c: [0, -1, -1] },
      { p: [0, 0, 1], s1: [0, -1, 0], s2: [0, 0, 1], c: [0, -1, 1] },
      { p: [0, 1, 1], s1: [0, 1, 0], s2: [0, 0, 1], c: [0, 1, 1] },
      { p: [0, 1, 0], s1: [0, 1, 0], s2: [0, 0, -1], c: [0, 1, -1] },
    ],
  },
  {
    dir: [0, 1, 0], // +Y
    corners: [
      { p: [0, 1, 1], s1: [-1, 0, 0], s2: [0, 0, 1], c: [-1, 0, 1] },
      { p: [1, 1, 1], s1: [1, 0, 0], s2: [0, 0, 1], c: [1, 0, 1] },
      { p: [1, 1, 0], s1: [1, 0, 0], s2: [0, 0, -1], c: [1, 0, -1] },
      { p: [0, 1, 0], s1: [-1, 0, 0], s2: [0, 0, -1], c: [-1, 0, -1] },
    ],
  },
  {
    dir: [0, -1, 0], // -Y
    corners: [
      { p: [0, 0, 0], s1: [-1, 0, 0], s2: [0, 0, -1], c: [-1, 0, -1] },
      { p: [1, 0, 0], s1: [1, 0, 0], s2: [0, 0, -1], c: [1, 0, -1] },
      { p: [1, 0, 1], s1: [1, 0, 0], s2: [0, 0, 1], c: [1, 0, 1] },
      { p: [0, 0, 1], s1: [-1, 0, 0], s2: [0, 0, 1], c: [-1, 0, 1] },
    ],
  },
  {
    dir: [0, 0, 1], // +Z
    corners: [
      { p: [0, 0, 1], s1: [-1, 0, 0], s2: [0, -1, 0], c: [-1, -1, 0] },
      { p: [1, 0, 1], s1: [1, 0, 0], s2: [0, -1, 0], c: [1, -1, 0] },
      { p: [1, 1, 1], s1: [1, 0, 0], s2: [0, 1, 0], c: [1, 1, 0] },
      { p: [0, 1, 1], s1: [-1, 0, 0], s2: [0, 1, 0], c: [-1, 1, 0] },
    ],
  },
  {
    dir: [0, 0, -1], // -Z
    corners: [
      { p: [1, 0, 0], s1: [1, 0, 0], s2: [0, -1, 0], c: [1, -1, 0] },
      { p: [0, 0, 0], s1: [-1, 0, 0], s2: [0, -1, 0], c: [-1, -1, 0] },
      { p: [0, 1, 0], s1: [-1, 0, 0], s2: [0, 1, 0], c: [-1, 1, 0] },
      { p: [1, 1, 0], s1: [1, 0, 0], s2: [0, 1, 0], c: [1, 1, 0] },
    ],
  },
];

// Subtle AO brightness curve indexed by vertex AO score 0..3.
const AO_LEVELS = [0.52, 0.72, 0.87, 1.0];

function keyOf(x, y, z) {
  return `${x},${y},${z}`;
}

function createVoxelPartBuilder(voxelSize = 0.14) {
  const cells = new Map();

  function set(x, y, z, color) {
    cells.set(keyOf(x, y, z), { x: x | 0, y: y | 0, z: z | 0, color });
  }

  function addBox(x0, y0, z0, x1, y1, z1, color) {
    const ix0 = Math.min(x0, x1) | 0;
    const ix1 = Math.max(x0, x1) | 0;
    const iy0 = Math.min(y0, y1) | 0;
    const iy1 = Math.max(y0, y1) | 0;
    const iz0 = Math.min(z0, z1) | 0;
    const iz1 = Math.max(z0, z1) | 0;
    for (let x = ix0; x <= ix1; x++) {
      for (let y = iy0; y <= iy1; y++) {
        for (let z = iz0; z <= iz1; z++) {
          set(x, y, z, color);
        }
      }
    }
  }

  function has(x, y, z) {
    return cells.has(keyOf(x, y, z));
  }

  function buildGeometry(pivotX = 0, pivotY = 0, pivotZ = 0) {
    const positions = [];
    const normals = [];
    const colors = [];
    const tmpColor = new THREE.Color();

    for (const cell of cells.values()) {
      const { x, y, z, color } = cell;
      tmpColor.setHex(color);
      const baseR = tmpColor.r;
      const baseG = tmpColor.g;
      const baseB = tmpColor.b;

      for (let f = 0; f < VOXEL_FACES.length; f++) {
        const face = VOXEL_FACES[f];
        const nx = face.dir[0];
        const ny = face.dir[1];
        const nz = face.dir[2];

        // Cull interior shared faces.
        if (has(x + nx, y + ny, z + nz)) continue;

        const faceShade = ny > 0 ? 1.0 : ny < 0 ? 0.72 : nx !== 0 ? 0.88 : 0.93;
        const aoScores = [3, 3, 3, 3];
        const verts = [null, null, null, null];

        for (let i = 0; i < 4; i++) {
          const c = face.corners[i];
          const px = (x + c.p[0] - pivotX) * voxelSize;
          const py = (y + c.p[1] - pivotY) * voxelSize;
          const pz = (z + c.p[2] - pivotZ) * voxelSize;

          const s1 = has(x + nx + c.s1[0], y + ny + c.s1[1], z + nz + c.s1[2]) ? 1 : 0;
          const s2 = has(x + nx + c.s2[0], y + ny + c.s2[1], z + nz + c.s2[2]) ? 1 : 0;
          const cr = has(x + nx + c.c[0], y + ny + c.c[1], z + nz + c.c[2]) ? 1 : 0;
          const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + cr);
          aoScores[i] = ao;

          // Subtle edge bevel darkening on exposed borders for crisp voxel cube readability.
          const shade = AO_LEVELS[ao] * faceShade;
          verts[i] = [px, py, pz, baseR * shade, baseG * shade, baseB * shade];
        }

        // Flip quad diagonal to avoid AO interpolation anisotropy.
        const order = aoScores[0] + aoScores[2] > aoScores[1] + aoScores[3]
          ? [0, 1, 2, 0, 2, 3]
          : [1, 2, 3, 1, 3, 0];

        for (let t = 0; t < 6; t++) {
          const v = verts[order[t]];
          positions.push(v[0], v[1], v[2]);
          normals.push(nx, ny, nz);
          colors.push(v[3], v[4], v[5]);
        }
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  return { set, addBox, buildGeometry, size: () => cells.size };
}

function buildRoverGeometries(vs) {
  // Chassis body (armor slate + amber trim + dark frame).
  const chassis = createVoxelPartBuilder(vs);
  chassis.addBox(-3, 0, -4, 3, 1, 4, 0x3b4856); // Lower hull
  chassis.addBox(-3, 1, -4, 3, 1, 4, 0x4d5f70); // Deck plate
  chassis.addBox(-3, 1, -4, -3, 1, 4, 0xe89c31); // Left trim
  chassis.addBox(3, 1, -4, 3, 1, 4, 0xe89c31); // Right trim
  chassis.addBox(-3, 0, 5, 3, 0, 5, 0x262e36); // Front bumper
  chassis.addBox(-3, 0, -5, 3, 0, -5, 0x262e36); // Rear bumper
  chassis.addBox(-2, 2, 0, 2, 3, 3, 0x566b7d); // Cab armor
  chassis.addBox(-1, 2, 3, 1, 3, 3, 0x7fd8f5); // Voxel windshield
  chassis.addBox(-2, 2, -4, 2, 2, -1, 0x313d49); // Rear cargo/turret deck
  chassis.set(-2, 3, -4, 0xff5a36); // Taillight L
  chassis.set(2, 3, -4, 0xff5a36); // Taillight R

  // Wheel (voxel ring around axle along X axis).
  const wheel = createVoxelPartBuilder(vs);
  wheel.addBox(-1, -2, -1, 0, 2, 1, 0x1e2226);
  wheel.addBox(-1, -1, -2, 0, 1, 2, 0x1e2226);
  wheel.addBox(-1, -1, -1, 0, 1, 1, 0x4c5863); // Hub face
  wheel.set(-1, 0, 0, 0xe89c31); // Axle bolt outer
  wheel.set(0, 0, 0, 0xe89c31); // Axle bolt inner

  // Roof turret housing (yaw).
  const turretHead = createVoxelPartBuilder(vs);
  turretHead.addBox(-1, 0, -1, 1, 1, 1, 0x3f4e5c);
  turretHead.addBox(-1, 1, -2, 1, 1, 1, 0x62778a);
  turretHead.set(0, 2, -1, 0xe89c31); // Sensor beacon

  // Turret cannon barrel (pitch + recoil).
  const barrel = createVoxelPartBuilder(vs);
  barrel.addBox(0, 0, 0, 0, 0, 4, 0x263038);
  barrel.set(0, 0, 4, 0xe89c31); // Muzzle collar

  // Voxel headlight cube.
  const headlight = createVoxelPartBuilder(vs);
  headlight.set(0, 0, 0, 0xfff3b8);

  // Voxel muzzle flash cube cluster.
  const muzzle = createVoxelPartBuilder(vs * 0.9);
  muzzle.addBox(0, 0, 0, 0, 0, 1, 0xffc857);
  muzzle.set(1, 0, 0, 0xff6b2b);
  muzzle.set(-1, 0, 0, 0xff6b2b);
  muzzle.set(0, 1, 0, 0xff6b2b);
  muzzle.set(0, -1, 0, 0xff6b2b);

  return {
    chassis: chassis.buildGeometry(0.5, 0, 0.5),
    wheel: wheel.buildGeometry(0, 0.5, 0.5),
    turretHead: turretHead.buildGeometry(0.5, 0, 0.5),
    barrel: barrel.buildGeometry(0.5, 0.5, 0),
    headlight: headlight.buildGeometry(0.5, 0.5, 0.5),
    muzzle: muzzle.buildGeometry(0.5, 0.5, 0),
  };
}

function buildSkiffGeometries(vs) {
  // Streamlined hovering voxel hull.
  const hull = createVoxelPartBuilder(vs);
  hull.addBox(-2, 0, -4, 2, 1, 3, 0x304a63); // Main fuselage
  hull.addBox(-1, 0, 4, 1, 0, 6, 0x3f6282); // Tapered bow
  hull.addBox(-1, 1, -1, 1, 2, 2, 0x7be5ff); // Voxel canopy
  hull.addBox(-4, 0, -3, -3, 0, 2, 0x26394d); // Port nacelle bridge
  hull.addBox(3, 0, -3, 4, 0, 2, 0x26394d); // Starboard nacelle bridge
  hull.addBox(-2, 1, -4, 2, 1, -4, 0xe8f4fa); // Aft spoiler stripe
  hull.set(0, 0, 6, 0x33f0ff); // Bow core crystal

  // Twin voxel plasma thruster ring (rotates around Z).
  const ring = createVoxelPartBuilder(vs);
  const ringCoords = [
    [-2, -1], [-2, 0], [-2, 1],
    [2, -1], [2, 0], [2, 1],
    [-1, 2], [0, 2], [1, 2],
    [-1, -2], [0, -2], [1, -2],
  ];
  for (const [rx, ry] of ringCoords) {
    ring.set(rx, ry, 0, (Math.abs(rx) + Math.abs(ry)) % 2 === 0 ? 0x33f0ff : 0x7bf8ff);
  }

  // Stabilizer fin (oscillating piston).
  const fin = createVoxelPartBuilder(vs);
  fin.addBox(0, -1, -2, 0, 1, 1, 0x456b8e);
  fin.addBox(0, 1, -2, 0, 1, -1, 0xe0f7ff);

  // Bow gimbal pulse turret.
  const turret = createVoxelPartBuilder(vs);
  turret.addBox(0, 0, 0, 0, 0, 2, 0x26394d);
  turret.set(0, 0, 2, 0x66f7ff);

  const muzzle = createVoxelPartBuilder(vs * 0.9);
  muzzle.addBox(0, 0, 0, 0, 0, 2, 0x8efaff);
  muzzle.set(1, 0, 0, 0x33f0ff);
  muzzle.set(-1, 0, 0, 0x33f0ff);

  return {
    hull: hull.buildGeometry(0.5, 0.5, 0.5),
    ring: ring.buildGeometry(0.5, 0.5, 0.5),
    fin: fin.buildGeometry(0.5, 0.5, 0.5),
    turret: turret.buildGeometry(0.5, 0.5, 0),
    muzzle: muzzle.buildGeometry(0.5, 0.5, 0),
  };
}

function buildTurretGeometries(vs) {
  // Tripod base core.
  const base = createVoxelPartBuilder(vs);
  base.addBox(-2, 0, -2, 2, 1, 2, 0x3d3b42);
  base.addBox(-1, 1, -1, 1, 2, 1, 0x524f59);
  base.set(0, 0, 2, 0xff6b2b);

  // Upper articulated leg strut.
  const legUpper = createVoxelPartBuilder(vs);
  legUpper.addBox(0, -1, 0, 0, 0, 4, 0x5a5661);
  legUpper.set(0, 0, 4, 0xd48d3b); // Knee joint collar

  // Lower oscillating piston leg + footpad.
  const legPiston = createVoxelPartBuilder(vs);
  legPiston.addBox(0, -5, 0, 0, 0, 0, 0x9aa4ad); // Piston shaft
  legPiston.addBox(-1, -6, -1, 1, -6, 1, 0x2c2a30); // Wide voxel footpad

  // Rotating heavy mortar dome.
  const head = createVoxelPartBuilder(vs);
  head.addBox(-2, 0, -2, 2, 2, 2, 0x4b4754);
  head.addBox(-1, 2, -1, 1, 3, 1, 0x676273);
  head.set(0, 1, 2, 0xff5a36); // Targeting optic
  head.set(-2, 2, 0, 0xe89c31);
  head.set(2, 2, 0, 0xe89c31);

  // Heavy voxel mortar barrel.
  const barrel = createVoxelPartBuilder(vs);
  barrel.addBox(-1, -1, 0, 1, 1, 4, 0x312f36);
  barrel.addBox(-1, -1, 5, 1, 1, 5, 0xe89c31); // Heavy muzzle ring

  const muzzle = createVoxelPartBuilder(vs);
  muzzle.addBox(-1, -1, 0, 1, 1, 1, 0xffb347);
  muzzle.set(0, 0, 2, 0xff451a);

  return {
    base: base.buildGeometry(0.5, 0, 0.5),
    legUpper: legUpper.buildGeometry(0.5, 0.5, 0),
    legPiston: legPiston.buildGeometry(0.5, -6, 0.5),
    head: head.buildGeometry(0.5, 0, 0.5),
    barrel: barrel.buildGeometry(0.5, 0.5, 0),
    muzzle: muzzle.buildGeometry(0.5, 0.5, 0),
  };
}

export class VoxelRigManager {
  /**
   * @param {object} [options]
   * @param {THREE.Scene|THREE.Group|null} [options.scene]
   * @param {THREE.Object3D|null} [options.planetGroup]
   * @param {THREE.Vector3|{x:number,y:number,z:number}|null} [options.planetCenter]
   * @param {number} [options.planetRadius=50]
   * @param {((normal: THREE.Vector3) => number)|null} [options.getSurfaceRadius]
   * @param {((normal: THREE.Vector3, out?: THREE.Vector3) => THREE.Vector3|null)|null} [options.getSurfaceNormal]
   * @param {((normal: THREE.Vector3) => boolean)|null} [options.isLandAtDir]
   * @param {number} [options.maxRigs=12]
   * @param {((event: object) => void)|null} [options.onFire]
   * @param {((state: object) => void)|null} [options.onStateChange]
   */
  constructor(options = {}) {
    this._scene = options.scene ?? null;
    this._planetGroup = options.planetGroup ?? null;
    this._planetCenter = new THREE.Vector3(0, 0, 0);
    if (options.planetCenter) {
      this._planetCenter.set(
        Number.isFinite(options.planetCenter.x) ? options.planetCenter.x : 0,
        Number.isFinite(options.planetCenter.y) ? options.planetCenter.y : 0,
        Number.isFinite(options.planetCenter.z) ? options.planetCenter.z : 0,
      );
    }
    this._planetRadius = Number.isFinite(options.planetRadius) && options.planetRadius > 0
      ? options.planetRadius
      : 50;
    this._getSurfaceRadius = typeof options.getSurfaceRadius === 'function'
      ? options.getSurfaceRadius
      : null;
    this._getSurfaceNormal = typeof options.getSurfaceNormal === 'function'
      ? options.getSurfaceNormal
      : null;
    this._isLandAtDir = typeof options.isLandAtDir === 'function'
      ? options.isLandAtDir
      : null;
    this._maxRigs = Math.min(MAX_ACTIVE_RIGS, Math.max(1, Math.floor(Number(options.maxRigs) || MAX_ACTIVE_RIGS)));
    this._onFire = typeof options.onFire === 'function' ? options.onFire : null;
    this._onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : null;

    this._rigs = [];
    this._rigsById = new Map();
    this._activeId = null;
    this._nextSeq = 1;
    this._spawnCursor = 0;
    this._disposed = false;

    // Shared cached geometries & materials (disposed cleanly on dispose()).
    this._geomCache = new Map();
    this._bodyMat = null;
    this._emissiveMats = new Map();

    // Pre-allocated zero-GC scratch objects for update(dt, driveInput).
    this._tmpPos = new THREE.Vector3();
    this._tmpNorm = new THREE.Vector3();
    this._tmpFwd = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpRef = new THREE.Vector3(0, 0, 1);
    this._tmpAltRef = new THREE.Vector3(1, 0, 0);
    this._tmpOrigin = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpQuatYaw = new THREE.Quaternion();
    this._tmpInvQuat = new THREE.Quaternion();
    this._tmpMat4 = new THREE.Matrix4();
    this._tmpUp = new THREE.Vector3(0, 1, 0);
    this._tmpYAxis = new THREE.Vector3(0, 1, 0);
    this._tmpLocalPos = new THREE.Vector3();
    this._tmpPrevNorm = new THREE.Vector3();
    this._tmpPrevFwd = new THREE.Vector3();
    this._tmpBasisX = new THREE.Vector3();
    this._tmpBasisY = new THREE.Vector3();
    this._tmpBasisZ = new THREE.Vector3();
    this._tmpSlopeNorm = new THREE.Vector3();
    this._tmpTanComp = new THREE.Vector3();
    this._tmpSampleDir = new THREE.Vector3();
    this._tmpP0 = new THREE.Vector3();
    this._tmpP1 = new THREE.Vector3();
    this._tmpP2 = new THREE.Vector3();
    this._tmpE1 = new THREE.Vector3();
    this._tmpE2 = new THREE.Vector3();
    this._tmpCand = new THREE.Vector3();
  }

  _ensureMaterials() {
    if (!this._bodyMat) {
      this._bodyMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.18,
      });
    }
    return this._bodyMat;
  }

  _getEmissiveMat(hex) {
    let mat = this._emissiveMats.get(hex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color: hex,
      });
      this._emissiveMats.set(hex, mat);
    }
    return mat;
  }

  _getGeometriesForKind(kind) {
    let cached = this._geomCache.get(kind);
    if (cached) return cached;
    const spec = VOXEL_RIG_CATALOG[kind];
    if (kind === 'voxel-rover') {
      cached = buildRoverGeometries(spec.voxelSize);
    } else if (kind === 'voxel-skiff') {
      cached = buildSkiffGeometries(spec.voxelSize);
    } else if (kind === 'voxel-turret') {
      cached = buildTurretGeometries(spec.voxelSize);
    } else {
      throw new Error(`Unknown voxel rig kind: ${kind}`);
    }
    this._geomCache.set(kind, cached);
    return cached;
  }

  _resolveSurfaceRadius(normal) {
    if (this._getSurfaceRadius) {
      const r = Number(this._getSurfaceRadius(normal));
      if (Number.isFinite(r) && r > 0) return r;
    }
    return this._planetRadius;
  }

  _readFiniteVec3(input, out) {
    if (!input) return false;
    if (Array.isArray(input) || ArrayBuffer.isView(input)) {
      if (input.length < 3) return false;
      const x = input[0];
      const y = input[1];
      const z = input[2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
      out.set(x, y, z);
      return true;
    }
    if (Number.isFinite(input.x) && Number.isFinite(input.y) && Number.isFinite(input.z)) {
      out.set(input.x, input.y, input.z);
      return true;
    }
    return false;
  }

  _initTangentForward(normal, out) {
    if (Math.abs(normal.z) < 0.9) {
      out.set(0, 0, 1);
    } else {
      out.set(1, 0, 0);
    }
    out.addScaledVector(normal, -out.dot(normal));
    if (out.lengthSq() > 1e-8) {
      out.normalize();
    } else {
      out.set(1, 0, 0);
    }
    return out;
  }

  _sampleTerrainNormal(normal, forward, surfR, out) {
    if (this._getSurfaceNormal) {
      const res = this._getSurfaceNormal(normal, out);
      const src = res || out;
      if (
        src &&
        Number.isFinite(src.x) &&
        Number.isFinite(src.y) &&
        Number.isFinite(src.z)
      ) {
        out.set(src.x, src.y, src.z);
        if (out.lengthSq() > 1e-8) {
          out.normalize();
          if (out.dot(normal) < 0) out.negate();
          return out;
        }
      }
    }

    if (!this._getSurfaceRadius) {
      return out.copy(normal);
    }

    const eps = 0.014;
    // Right axis X = normal x forward (right-handed Y x Z = X)
    this._tmpRight.crossVectors(normal, forward);
    if (this._tmpRight.lengthSq() < 1e-8) {
      return out.copy(normal);
    }
    this._tmpRight.normalize();

    this._tmpP0.copy(normal).multiplyScalar(surfR);

    this._tmpSampleDir.copy(normal).addScaledVector(forward, eps).normalize();
    const r1 = this._resolveSurfaceRadius(this._tmpSampleDir);
    this._tmpP1.copy(this._tmpSampleDir).multiplyScalar(r1);

    this._tmpSampleDir.copy(normal).addScaledVector(this._tmpRight, eps).normalize();
    const r2 = this._resolveSurfaceRadius(this._tmpSampleDir);
    this._tmpP2.copy(this._tmpSampleDir).multiplyScalar(r2);

    this._tmpE1.subVectors(this._tmpP1, this._tmpP0);
    this._tmpE2.subVectors(this._tmpP2, this._tmpP0);
    // (+Z) x (+X) = +Y outward surface normal
    out.crossVectors(this._tmpE1, this._tmpE2);
    if (out.lengthSq() > 1e-10) {
      out.normalize();
      if (out.dot(normal) < 0) out.negate();
      return out;
    }
    return out.copy(normal);
  }

  _alignGroupToSphere(rig) {
    const { normal, group } = rig;
    const surfR = this._resolveSurfaceRadius(normal);
    const height = rig.spec.hoverHeight + rig.hoverOffset;
    group.position.copy(this._planetCenter).addScaledVector(normal, surfR + height);

    if (!rig.forward) {
      rig.forward = this._initTangentForward(normal, new THREE.Vector3());
    } else {
      rig.forward.addScaledVector(normal, -rig.forward.dot(normal));
      if (rig.forward.lengthSq() > 1e-8) {
        rig.forward.normalize();
      } else {
        this._initTangentForward(normal, rig.forward);
      }
    }

    // Blend gentle pitch/roll toward sampled terrain normal (capped <= 22 deg so terrace risers never flip rigs).
    this._tmpBasisY.copy(normal);
    this._sampleTerrainNormal(normal, rig.forward, surfR, this._tmpSlopeNorm);
    const cosTilt = Math.max(-1, Math.min(1, this._tmpSlopeNorm.dot(normal)));
    this._tmpTanComp.copy(this._tmpSlopeNorm).addScaledVector(normal, -cosTilt);
    const tanLen = this._tmpTanComp.length();
    if (tanLen > 1e-5) {
      const tiltBlend = rig.spec.hoverHeight > 0.25 ? 0.15 : 0.45;
      const maxTiltSin = 0.374606593415912; // sin(22 deg)
      const desiredSin = Math.min(maxTiltSin, tanLen * tiltBlend);
      const desiredCos = Math.sqrt(Math.max(0, 1 - desiredSin * desiredSin));
      this._tmpBasisY
        .copy(normal)
        .multiplyScalar(desiredCos)
        .addScaledVector(this._tmpTanComp, desiredSin / tanLen)
        .normalize();
    }

    // Build pole-singularity-free right-handed basis (X, Y, Z) from parallel-transported tangent forward.
    this._tmpBasisX.crossVectors(this._tmpBasisY, rig.forward);
    if (this._tmpBasisX.lengthSq() < 1e-8) {
      this._initTangentForward(this._tmpBasisY, rig.forward);
      this._tmpBasisX.crossVectors(this._tmpBasisY, rig.forward);
    }
    this._tmpBasisX.normalize();
    this._tmpBasisZ.crossVectors(this._tmpBasisX, this._tmpBasisY).normalize();
    this._tmpMat4.makeBasis(this._tmpBasisX, this._tmpBasisY, this._tmpBasisZ);
    group.quaternion.setFromRotationMatrix(this._tmpMat4);
  }

  _buildRigInstance(kind) {
    const spec = VOXEL_RIG_CATALOG[kind];
    const geoms = this._getGeometriesForKind(kind);
    const bodyMat = this._ensureMaterials();
    const vs = spec.voxelSize;

    const group = new THREE.Group();
    group.name = `rig_${kind}`;

    const parts = {};

    if (kind === 'voxel-rover') {
      const springBody = new THREE.Group();
      springBody.position.y = vs * 2.2;
      group.add(springBody);

      const chassisMesh = new THREE.Mesh(geoms.chassis, bodyMat);
      springBody.add(chassisMesh);

      const headlightMat = this._getEmissiveMat(0xfff0b3);
      const hlL = new THREE.Mesh(geoms.headlight, headlightMat);
      hlL.position.set(-vs * 2.0, vs * 0.8, vs * 4.7);
      const hlR = new THREE.Mesh(geoms.headlight, headlightMat);
      hlR.position.set(vs * 2.0, vs * 0.8, vs * 4.7);
      springBody.add(hlL, hlR);

      const turretYawGroup = new THREE.Group();
      turretYawGroup.position.set(0, vs * 3.0, -vs * 2.5);
      springBody.add(turretYawGroup);

      const turretMesh = new THREE.Mesh(geoms.turretHead, bodyMat);
      turretYawGroup.add(turretMesh);

      const barrelPitchGroup = new THREE.Group();
      barrelPitchGroup.position.set(0, vs * 1.1, vs * 1.1);
      turretYawGroup.add(barrelPitchGroup);

      const barrelMesh = new THREE.Mesh(geoms.barrel, bodyMat);
      barrelPitchGroup.add(barrelMesh);

      const muzzleMesh = new THREE.Mesh(geoms.muzzle, this._getEmissiveMat(0xffaa33));
      muzzleMesh.position.set(0, 0, vs * 5.0);
      muzzleMesh.visible = false;
      barrelPitchGroup.add(muzzleMesh);

      const wheelPositions = [
        [-vs * 4.1, vs * 2.1, vs * 2.9],
        [vs * 4.1, vs * 2.1, vs * 2.9],
        [-vs * 4.1, vs * 2.1, -vs * 2.9],
        [vs * 4.1, vs * 2.1, -vs * 2.9],
      ];
      const axles = [];
      for (let i = 0; i < 4; i++) {
        const axle = new THREE.Group();
        axle.position.set(wheelPositions[i][0], wheelPositions[i][1], wheelPositions[i][2]);
        const wMesh = new THREE.Mesh(geoms.wheel, bodyMat);
        axle.add(wMesh);
        group.add(axle);
        axles.push(axle);
      }

      parts.springBody = springBody;
      parts.axles = axles;
      parts.turretYaw = turretYawGroup;
      parts.barrelPitch = barrelPitchGroup;
      parts.barrelMesh = barrelMesh;
      parts.muzzle = muzzleMesh;
    } else if (kind === 'voxel-skiff') {
      const bankGroup = new THREE.Group();
      group.add(bankGroup);

      const hullMesh = new THREE.Mesh(geoms.hull, bodyMat);
      bankGroup.add(hullMesh);

      const ringMat = this._getEmissiveMat(0x33f0ff);
      const ringL = new THREE.Mesh(geoms.ring, ringMat);
      ringL.position.set(-vs * 5.2, 0, -vs * 2.2);
      const ringR = new THREE.Mesh(geoms.ring, ringMat);
      ringR.position.set(vs * 5.2, 0, -vs * 2.2);
      bankGroup.add(ringL, ringR);

      const finL = new THREE.Mesh(geoms.fin, bodyMat);
      finL.position.set(-vs * 4.2, vs * 1.4, -vs * 1.6);
      const finR = new THREE.Mesh(geoms.fin, bodyMat);
      finR.position.set(vs * 4.2, vs * 1.4, -vs * 1.6);
      bankGroup.add(finL, finR);

      const turretYawGroup = new THREE.Group();
      turretYawGroup.position.set(0, -vs * 0.6, vs * 5.2);
      bankGroup.add(turretYawGroup);

      const turretMesh = new THREE.Mesh(geoms.turret, bodyMat);
      turretYawGroup.add(turretMesh);

      const muzzleMesh = new THREE.Mesh(geoms.muzzle, this._getEmissiveMat(0x8efaff));
      muzzleMesh.position.set(0, 0, vs * 3.0);
      muzzleMesh.visible = false;
      turretYawGroup.add(muzzleMesh);

      parts.bankGroup = bankGroup;
      parts.ringL = ringL;
      parts.ringR = ringR;
      parts.finL = finL;
      parts.finR = finR;
      parts.turretYaw = turretYawGroup;
      parts.muzzle = muzzleMesh;
    } else if (kind === 'voxel-turret') {
      const baseMesh = new THREE.Mesh(geoms.base, bodyMat);
      baseMesh.position.y = vs * 6.0;
      group.add(baseMesh);

      const legHinges = [];
      const legPistons = [];
      for (let i = 0; i < 3; i++) {
        const legRoot = new THREE.Group();
        legRoot.position.y = vs * 6.5;
        legRoot.rotation.y = (i * Math.PI * 2) / 3;
        group.add(legRoot);

        const hinge = new THREE.Group();
        legRoot.add(hinge);

        const upperMesh = new THREE.Mesh(geoms.legUpper, bodyMat);
        hinge.add(upperMesh);

        const pistonGroup = new THREE.Group();
        pistonGroup.position.set(0, 0, vs * 4.2);
        hinge.add(pistonGroup);

        const pistonMesh = new THREE.Mesh(geoms.legPiston, bodyMat);
        pistonMesh.position.y = -vs * 6.6;
        pistonGroup.add(pistonMesh);

        legHinges.push(hinge);
        legPistons.push(pistonGroup);
      }

      const turretYawGroup = new THREE.Group();
      turretYawGroup.position.set(0, vs * 7.8, 0);
      group.add(turretYawGroup);

      const headMesh = new THREE.Mesh(geoms.head, bodyMat);
      turretYawGroup.add(headMesh);

      const barrelPitchGroup = new THREE.Group();
      barrelPitchGroup.position.set(0, vs * 1.5, vs * 1.6);
      barrelPitchGroup.rotation.x = -0.35;
      turretYawGroup.add(barrelPitchGroup);

      const barrelMesh = new THREE.Mesh(geoms.barrel, bodyMat);
      barrelPitchGroup.add(barrelMesh);

      const muzzleMesh = new THREE.Mesh(geoms.muzzle, this._getEmissiveMat(0xff6b2b));
      muzzleMesh.position.set(0, 0, vs * 6.0);
      muzzleMesh.visible = false;
      barrelPitchGroup.add(muzzleMesh);

      parts.baseMesh = baseMesh;
      parts.legHinges = legHinges;
      parts.legPistons = legPistons;
      parts.turretYaw = turretYawGroup;
      parts.barrelPitch = barrelPitchGroup;
      parts.barrelMesh = barrelMesh;
      parts.muzzle = muzzleMesh;
    }

    return { group, parts, spec };
  }

  _serializeRig(rig) {
    return {
      id: rig.id,
      kind: rig.kind,
      name: rig.spec.name,
      position: [rig.group.position.x, rig.group.position.y, rig.group.position.z],
      normal: [rig.normal.x, rig.normal.y, rig.normal.z],
      yaw: rig.yaw,
      turretYaw: rig.turretYaw,
      speed: rig.speed,
      isDriving: rig.id === this._activeId,
      jointTypes: rig.spec.jointTypes.slice(),
      jointsCount: rig.spec.joints.length,
      muzzleFlash: rig.muzzleTimer,
    };
  }

  spawnRig(kind = 'voxel-rover', worldPos = null, normal = null, opts = null) {
    if (this._disposed) return null;
    if (this._rigs.length >= this._maxRigs) return null;

    const resolvedKind = VOXEL_RIG_CATALOG[kind] ? kind : 'voxel-rover';
    const { group, parts, spec } = this._buildRigInstance(resolvedKind);

    const parent = this._planetGroup || this._scene;
    const localSpace = Boolean(opts && opts.localSpace);
    const outNormal = new THREE.Vector3(0, 1, 0);

    if (this._readFiniteVec3(normal, outNormal)) {
      if (!localSpace && parent) {
        parent.updateMatrixWorld?.(true);
        if (typeof parent.getWorldQuaternion === 'function') {
          parent.getWorldQuaternion(this._tmpInvQuat);
          this._tmpInvQuat.invert();
          outNormal.applyQuaternion(this._tmpInvQuat);
        } else if (parent.quaternion && typeof parent.quaternion.clone === 'function') {
          this._tmpInvQuat.copy(parent.quaternion).invert();
          outNormal.applyQuaternion(this._tmpInvQuat);
        }
      }
      if (outNormal.lengthSq() > 1e-6) outNormal.normalize();
      else outNormal.set(0, 1, 0);
    } else if (this._readFiniteVec3(worldPos, this._tmpLocalPos)) {
      if (!localSpace && parent) {
        parent.updateMatrixWorld?.(true);
        if (typeof parent.worldToLocal === 'function') {
          parent.worldToLocal(this._tmpLocalPos);
        } else {
          if (parent.position && Number.isFinite(parent.position.x)) {
            this._tmpLocalPos.sub(parent.position);
          }
          if (parent.quaternion && typeof parent.quaternion.clone === 'function') {
            this._tmpInvQuat.copy(parent.quaternion).invert();
            this._tmpLocalPos.applyQuaternion(this._tmpInvQuat);
          }
        }
      }
      outNormal.subVectors(this._tmpLocalPos, this._planetCenter);
      if (outNormal.lengthSq() > 1e-6) outNormal.normalize();
      else outNormal.set(0, 1, 0);
    } else {
      // Deterministic spiral spread (filtered onto dry land when optional isLandAtDir callback is set).
      const startIdx = this._spawnCursor;
      let chosenIdx = startIdx;
      let foundLand = false;
      const maxTries = this._isLandAtDir ? 48 : 1;
      for (let attempt = 0; attempt < maxTries; attempt++) {
        const idx = startIdx + attempt;
        const angle = idx * 2.399963229728653; // golden angle
        const polar = attempt < 6
          ? 0.22 + (idx % 6) * 0.14
          : Math.acos(1 - (2 * ((attempt - 6 + 0.5) / Math.max(1, maxTries - 6))));
        this._tmpCand
          .set(
            Math.sin(polar) * Math.cos(angle),
            Math.cos(polar),
            Math.sin(polar) * Math.sin(angle),
          )
          .normalize();
        if (!this._isLandAtDir) {
          outNormal.copy(this._tmpCand);
          chosenIdx = idx;
          foundLand = true;
          break;
        }
        try {
          if (this._isLandAtDir(this._tmpCand)) {
            outNormal.copy(this._tmpCand);
            chosenIdx = idx;
            foundLand = true;
            break;
          }
        } catch {
          // Non-fatal land callback guard; fall back to default spiral point.
        }
      }
      if (!foundLand) {
        const angle = startIdx * 2.399963229728653;
        const polar = 0.22 + (startIdx % 6) * 0.14;
        outNormal
          .set(
            Math.sin(polar) * Math.cos(angle),
            Math.cos(polar),
            Math.sin(polar) * Math.sin(angle),
          )
          .normalize();
        chosenIdx = startIdx;
      }
      this._spawnCursor = chosenIdx + 1;
    }

    const id = `rig-${this._nextSeq++}`;
    group.name = id;

    const rig = {
      id,
      kind: resolvedKind,
      spec,
      group,
      parts,
      normal: outNormal,
      forward: this._initTangentForward(outNormal, new THREE.Vector3()),
      yaw: 0,
      turretYaw: 0,
      speed: 0,
      wheelAngle: 0,
      phase: (this._nextSeq * 0.73) % (Math.PI * 2),
      hoverOffset: 0,
      recoil: 0,
      muzzleTimer: 0,
      bankAngle: 0,
    };

    this._alignGroupToSphere(rig);
    if (this._scene && typeof this._scene.add === 'function') {
      this._scene.add(group);
    }

    this._rigs.push(rig);
    this._rigsById.set(id, rig);
    this._emitStateChange();
    return this._serializeRig(rig);
  }

  /**
   * Re-seat all active rigs onto the current terrain surface (call whenever
   * `uRelief`, `uVoxelStrength`, `uCraters`, or planet seed changes).
   * @returns {number} Number of active rigs re-seated
   */
  reseatRigs() {
    if (this._disposed) return 0;
    for (let i = 0; i < this._rigs.length; i++) {
      this._alignGroupToSphere(this._rigs[i]);
    }
    return this._rigs.length;
  }

  listActive() {
    return this._rigs.map((rig) => this._serializeRig(rig));
  }

  enterRig(id = null) {
    if (this._disposed || this._rigs.length === 0) return false;
    const target = id ? this._rigsById.get(id) : this._rigs[0];
    if (!target) return false;
    this._activeId = target.id;
    this._emitStateChange();
    return true;
  }

  exitRig() {
    if (this._activeId === null) return false;
    this._activeId = null;
    this._emitStateChange();
    return true;
  }

  isDriving() {
    return this._activeId !== null && this._rigsById.has(this._activeId);
  }

  getActiveRig() {
    if (!this.isDriving()) return null;
    const rig = this._rigsById.get(this._activeId);
    return rig ? this._serializeRig(rig) : null;
  }

  fireTurret(id = null) {
    if (this._disposed || this._rigs.length === 0) {
      return { ok: false, error: 'No active voxel rigs' };
    }
    const rig = id
      ? this._rigsById.get(id)
      : (this._activeId ? this._rigsById.get(this._activeId) : this._rigs[0]);
    if (!rig) {
      return { ok: false, error: `Rig not found: ${id}` };
    }

    rig.recoil = 1.0;
    rig.muzzleTimer = 0.14;
    if (rig.parts.muzzle) rig.parts.muzzle.visible = true;

    rig.group.updateMatrixWorld?.(true);
    if (rig.parts.muzzle && typeof rig.parts.muzzle.getWorldPosition === 'function') {
      rig.parts.muzzle.getWorldPosition(this._tmpOrigin);
    } else {
      this._tmpOrigin.copy(rig.group.position);
    }
    this._tmpDir.set(0, 0, 1);
    const dirSource = rig.parts.barrelPitch || rig.parts.turretYaw || rig.group;
    if (typeof dirSource.getWorldQuaternion === 'function') {
      dirSource.getWorldQuaternion(this._tmpQuat);
      this._tmpDir.applyQuaternion(this._tmpQuat).normalize();
    } else {
      this._tmpDir.applyQuaternion(rig.group.quaternion).normalize();
    }

    const payload = {
      ok: true,
      id: rig.id,
      kind: rig.kind,
      origin: [this._tmpOrigin.x, this._tmpOrigin.y, this._tmpOrigin.z],
      direction: [this._tmpDir.x, this._tmpDir.y, this._tmpDir.z],
    };

    if (this._onFire) {
      try {
        this._onFire(payload);
      } catch {
        // Keep firing robust even if consumer callback throws.
      }
    }
    return payload;
  }

  removeRig(id) {
    const idx = this._rigs.findIndex((r) => r.id === id);
    if (idx < 0) return false;
    const [rig] = this._rigs.splice(idx, 1);
    this._rigsById.delete(id);
    if (this._activeId === id) this._activeId = null;
    if (this._scene && typeof this._scene.remove === 'function') {
      this._scene.remove(rig.group);
    }
    this._emitStateChange();
    return true;
  }

  update(dt = 0.016, driveInput = null) {
    if (this._disposed || this._rigs.length === 0) return;
    const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
    if (step <= 0) return;

    const inputFwd = driveInput ? Number(driveInput.forward) || 0 : 0;
    const inputTurn = driveInput ? Number(driveInput.turn) || 0 : 0;
    const inputTurret = driveInput ? Number(driveInput.turretYaw) || 0 : 0;
    const inputFire = Boolean(driveInput && driveInput.fire);

    for (let i = 0; i < this._rigs.length; i++) {
      const rig = this._rigs[i];
      const driving = rig.id === this._activeId;
      const vs = rig.spec.voxelSize;
      rig.phase += step;

      if (driving) {
        const clampedFwd = Math.max(-1, Math.min(1, inputFwd));
        const clampedTurn = Math.max(-1, Math.min(1, inputTurn));
        const targetSpeed = clampedFwd * rig.spec.speed;
        rig.speed += (targetSpeed - rig.speed) * Math.min(1, step * 8.0);
        const dYaw = clampedTurn * rig.spec.turnRate * step;
        rig.yaw += dYaw;
        rig.turretYaw += inputTurret * step * 1.9;
        rig.bankAngle += (-clampedTurn * 0.34 - rig.bankAngle) * Math.min(1, step * 7.0);

        if (!rig.forward) {
          rig.forward = this._initTangentForward(rig.normal, new THREE.Vector3());
        }
        if (Math.abs(dYaw) > 1e-7) {
          this._tmpQuatYaw.setFromAxisAngle(rig.normal, dYaw);
          rig.forward.applyQuaternion(this._tmpQuatYaw);
          rig.forward.addScaledVector(rig.normal, -rig.forward.dot(rig.normal));
          if (rig.forward.lengthSq() > 1e-8) rig.forward.normalize();
          else this._initTangentForward(rig.normal, rig.forward);
        }

        if (Math.abs(rig.speed) > 0.001) {
          // Exact great-circle parallel transport along Planet Eden's sphere (zero-GC, pole-singularity-free).
          const surfR = this._resolveSurfaceRadius(rig.normal);
          const arcAngle = (rig.speed * step) / surfR;
          const cosA = Math.cos(arcAngle);
          const sinA = Math.sin(arcAngle);
          this._tmpPrevNorm.copy(rig.normal);
          this._tmpPrevFwd.copy(rig.forward);
          rig.normal
            .copy(this._tmpPrevNorm)
            .multiplyScalar(cosA)
            .addScaledVector(this._tmpPrevFwd, sinA)
            .normalize();
          rig.forward
            .copy(this._tmpPrevFwd)
            .multiplyScalar(cosA)
            .addScaledVector(this._tmpPrevNorm, -sinA);
          rig.forward.addScaledVector(rig.normal, -rig.forward.dot(rig.normal));
          if (rig.forward.lengthSq() > 1e-8) rig.forward.normalize();
          else this._initTangentForward(rig.normal, rig.forward);
        }

        if (inputFire && rig.muzzleTimer <= 0) {
          this.fireTurret(rig.id);
        }
      } else {
        rig.speed *= Math.max(0, 1 - step * 6.0);
        rig.bankAngle *= Math.max(0, 1 - step * 5.0);
        rig.turretYaw += step * (rig.kind === 'voxel-turret' ? 0.55 : 0.22);
      }

      // Decay muzzle flash & spring recoil.
      if (rig.muzzleTimer > 0) {
        rig.muzzleTimer = Math.max(0, rig.muzzleTimer - step);
        if (rig.parts.muzzle && rig.muzzleTimer === 0) {
          rig.parts.muzzle.visible = false;
        }
      }
      if (rig.recoil > 0) {
        rig.recoil = Math.max(0, rig.recoil - step * 5.2);
      }

      // Articulated joint animation per rig kind (zero-GC).
      if (rig.kind === 'voxel-rover') {
        const wheelSpin = (rig.speed / Math.max(0.1, vs * 2.0)) * step;
        rig.wheelAngle += wheelSpin;
        const axles = rig.parts.axles;
        for (let a = 0; a < axles.length; a++) {
          axles[a].rotation.x = rig.wheelAngle;
        }
        const bounce = Math.sin(rig.phase * 7.5) * (0.012 + Math.min(0.05, Math.abs(rig.speed) * 0.008));
        rig.parts.springBody.position.y = vs * 2.2 + bounce;
        rig.parts.turretYaw.rotation.y = rig.turretYaw;
        rig.parts.barrelMesh.position.z = -rig.recoil * vs * 1.4;
        rig.hoverOffset = 0;
      } else if (rig.kind === 'voxel-skiff') {
        const bob = Math.sin(rig.phase * 3.1) * 0.16;
        rig.hoverOffset = bob;
        const ringSpin = step * (4.2 + Math.abs(rig.speed) * 0.5);
        rig.parts.ringL.rotation.z += ringSpin;
        rig.parts.ringR.rotation.z -= ringSpin;
        const finStroke = Math.sin(rig.phase * 4.6) * 0.07;
        rig.parts.finL.position.y = vs * 1.4 + finStroke;
        rig.parts.finR.position.y = vs * 1.4 - finStroke;
        rig.parts.bankGroup.rotation.z = rig.bankAngle;
        rig.parts.turretYaw.rotation.y = Math.sin(rig.turretYaw) * 0.65;
        rig.parts.turretYaw.position.z = vs * 5.2 - rig.recoil * vs * 0.9;
      } else if (rig.kind === 'voxel-turret') {
        const moveRatio = Math.min(1, Math.abs(rig.speed) / Math.max(0.1, rig.spec.speed));
        const strideAmp = moveRatio * 0.14;
        const legHinges = rig.parts.legHinges;
        const legPistons = rig.parts.legPistons;
        for (let l = 0; l < 3; l++) {
          const p = rig.phase * (1.8 + Math.abs(rig.speed) * 2.2) + (l * Math.PI * 2) / 3;
          const sinP = Math.sin(p);
          if (strideAmp > 1e-4) {
            // Only lift a leg during its 120-deg swing window (sinP > 0.5) so >= 2 stance legs always stay grounded.
            const swing = Math.max(0, (sinP - 0.5) * 2.0);
            const hingeRot = Math.cos(p) * (strideAmp * 0.55);
            legHinges[l].rotation.x = hingeRot;
            if (swing > 0) {
              legPistons[l].position.y = swing * strideAmp;
            } else {
              // Compensate upward knee displacement so stance feet never lift above y = 0.
              const kneeLift = -(vs * 4.2) * Math.sin(hingeRot);
              legPistons[l].position.y = -Math.max(0, Math.min(0.08, kneeLift));
            }
          } else {
            // Idle stance: keep all 3 feet planted at y <= 0 (subtle downward hydraulic compression only).
            legHinges[l].rotation.x = 0;
            legPistons[l].position.y = -Math.max(0, sinP) * 0.008;
          }
        }
        rig.parts.turretYaw.rotation.y = rig.turretYaw;
        rig.parts.barrelMesh.position.z = -rig.recoil * vs * 1.8;
        rig.hoverOffset = 0;
      }

      this._alignGroupToSphere(rig);
    }
  }

  _emitStateChange() {
    if (this._onStateChange) {
      try {
        this._onStateChange({
          count: this._rigs.length,
          driving: this.isDriving(),
          activeId: this._activeId,
        });
      } catch {
        // Non-fatal UI listener guard.
      }
    }
  }

  clearAll() {
    while (this._rigs.length > 0) {
      const rig = this._rigs.pop();
      if (this._scene && typeof this._scene.remove === 'function') {
        this._scene.remove(rig.group);
      }
    }
    this._rigsById.clear();
    this._activeId = null;
    this._emitStateChange();
  }

  dispose() {
    if (this._disposed) return;
    this.clearAll();
    this._disposed = true;

    for (const partMap of this._geomCache.values()) {
      for (const geom of Object.values(partMap)) {
        if (geom && typeof geom.dispose === 'function') {
          geom.dispose();
        }
      }
    }
    this._geomCache.clear();

    if (this._bodyMat && typeof this._bodyMat.dispose === 'function') {
      this._bodyMat.dispose();
    }
    this._bodyMat = null;

    for (const mat of this._emissiveMats.values()) {
      if (mat && typeof mat.dispose === 'function') {
        mat.dispose();
      }
    }
    this._emissiveMats.clear();
  }
}
