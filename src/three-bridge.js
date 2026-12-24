// Bridge mapping legacy minified Three.js r159 identifiers to Three.js r187 three/webgpu.
// Verified 100% by TypeScript AST free-variable analysis over the v6.3.0 app code.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Core math & containers
export const Q = THREE.Vector3;
export const St = THREE.Vector2;
export const Wi = THREE.Vector4;
export const dt = THREE.Color;
export const Ci = THREE.Matrix4;
export const bs = THREE.Quaternion;
export const Kl = THREE.Euler;
export const hh = THREE.Spherical;
export const va = THREE.Plane;
export const N3 = THREE.Raycaster;
export const pd = THREE.MathUtils;

// Scene graph & cameras
export const v3 = THREE.Scene;
export const en = THREE.Group;
export const xn = THREE.Object3D;
export const at = THREE.Mesh;
export const gd = THREE.InstancedMesh;
export const hf = THREE.Points;
export const lm = THREE.Line;
export const gs = THREE.PerspectiveCamera;
export const m0 = THREE.OrthographicCamera;
export const v0 = THREE.FogExp2;

// Lights
export const I3 = THREE.AmbientLight;
export const L3 = THREE.HemisphereLight;
export const FS = THREE.DirectionalLight;
export const Ld = THREE.PointLight;

// Geometries & attributes
export const Gi = THREE.BufferGeometry;
export const Si = THREE.BufferAttribute;
export const Pi = THREE.Float32BufferAttribute;
export const fo = THREE.InstancedBufferAttribute;
export const Zi = THREE.BoxGeometry;
export const Li = THREE.SphereGeometry;
export const go = THREE.PlaneGeometry;
export const Ti = THREE.CylinderGeometry;
export const dn = THREE.ConeGeometry;
export const Pa = THREE.DodecahedronGeometry;
export const Or = THREE.IcosahedronGeometry;
export const Kc = THREE.CapsuleGeometry;
export const x0 = THREE.CircleGeometry;
export const ya = THREE.RingGeometry;
export const O0 = THREE.TorusGeometry;

// Materials (standard materials run as node materials natively in WebGPURenderer)
export const $s = THREE.MeshBasicMaterial;
export const $t = THREE.MeshStandardMaterial;
export const dm = THREE.MeshPhongMaterial;
export const gO = THREE.MeshLambertMaterial;
export const cf = THREE.PointsMaterial;
export const vd = THREE.LineBasicMaterial;

// Textures & render targets
export const CS = THREE.CanvasTexture;
export const y2 = THREE.Data3DTexture;
export const Jr = THREE.RenderTarget;

// Controls
export const G3 = OrbitControls;

// Constants
export const Ps = THREE.FrontSide;
export const ts = THREE.BackSide;
export const fn = THREE.DoubleSide;
export const qr = THREE.NoBlending;
export const nr = THREE.AdditiveBlending;
export const oh = THREE.RepeatWrapping;
export const Cs = THREE.ClampToEdgeWrapping;
export const ls = THREE.NearestFilter;
export const zn = THREE.LinearFilter;
export const Zr = THREE.UnsignedByteType;
export const Ul = THREE.HalfFloatType;
export const zs = THREE.RGBAFormat;
export const Nb = '300 es';

export { THREE };
