/**
 * EDEN // HYDRA — NativeVoxel (Three.js r187 · WebGPU · TSL)
 *
 * A self-contained, native voxel editor: one InstancedMesh (<= 4096 cubes by default) driven by a
 * MeshStandardNodeMaterial / TSL graph, a 14-entry palette with per-voxel roughness/metalness/
 * emissive strength, a TSL hover preview, undo/redo, snapshots and .vox-text / .glb export.
 * No legacy runtime, no WebGLRenderer, no iframe and no UI.
 *
 * ── Usage ────────────────────────────────────────────────────────────────────────────────────────
 *   const voxel = new NativeVoxelSystem({ voxelSize: 0.5 });
 *   scene.add(voxel.group);
 *   // pointer move (origin/direction in the local frame of `group`, see below):
 *   voxel.updateHover(origin, dir, groundY);
 *   // click:
 *   voxel.placeFromRay(origin, dir, groundY);        // left click
 *   voxel.removeFromRay(origin, dir, 40);            // right click
 *
 * ── Coordinate contract ──────────────────────────────────────────────────────────────────────────
 *  • `group` is meant to stay at the scene origin (identity). In that case local space == world space
 *    and all ray inputs (`origin`, `direction`) plus `groundY` are plain world coordinates.
 *  • If `group` is transformed, rays/groundY are still LOCAL to the group. Convert with:
 *      localOrigin.copy(worldOrigin).applyMatrix4(group.matrixWorld.clone().invert());
 *      localDir.copy(worldDir).transformDirection(group.matrixWorld).normalize();
 *      localGroundY = worldGroundY - group.position.y;   // only valid for an unscaled, Y-up group
 *  • Grid cells are integers. Cell (x,y,z) is the axis-aligned cube
 *      [x*s,(x+1)*s] × [y*s,(y+1)*s] × [z*s,(z+1)*s],  s = voxelSize, Y up.
 *  • `groundY` is the terrain height (local Y) under the landing point. Placement DDA-marches from the
 *    ray origin to that plane, stops on the face of an existing voxel first (building onto blocks),
 *    and never accepts a cube whose top is lower than groundY - maxUnderground (default: one cell).
 *    A ray that does not point downwards / does not reach groundY within maxPlaceDistance is rejected.
 *
 * ── API ──────────────────────────────────────────────────────────────────────────────────────────
 *   group, mesh, preview, voxelSize, maxVoxels, palette (VOXEL_PALETTE, 14 entries)
 *   get/set: count, color (getter), brush (getter), canUndo, canRedo, setColor(index), cycleColor(),
 *            setBrush(1 | 3)
 *   editing: placeFromRay(origin, direction, groundY), removeFromRay(origin, direction, maxDistance=40),
 *            updateHover(origin, direction, groundY), clearHover(), undo(), redo(), clear(),
 *            clearHistory()
 *   data:    serialize(), restore(snapshot), exportVox(): string, exportGlb(): Promise<ArrayBuffer>
 *   life:    dispose()
 *
 * Palette indices (setColor wraps modulo 14): 0 Basalt Stone, 1 Eden Soil, 2 Falling Sand,
 * 3 Liquid Water, 4 Molten Lava, 5 Fire Ember, 6 Steam Smoke, 7 Obsidian Glass, 8 Biolum Crystal
 * (default), 9 Prism Glass, 10 Ancient Wood, 11 Exo Titanium, 12 Hydra Shader, 13 Plasma Charge.
 */

import * as THREE from 'three/webgpu';
import {
  abs,
  attribute,
  float,
  instanceColor,
  max,
  min,
  positionLocal,
  sin,
  smoothstep,
  time,
} from 'three/tsl';

const EMPTY = -1;
const CELL_LIMIT = 32768;
const _WHITE = new THREE.Color(0xffffff);
const _dir = new THREE.Vector3();
const _originW = new THREE.Vector3();
const _dirW = new THREE.Vector3();
const _hitL = new THREE.Vector3();
const _inv = new THREE.Matrix4();

export interface VoxelPaletteEntry {
  readonly name: string;
  /** sRGB hex colour. */
  readonly hex: string;
  readonly roughness: number;
  readonly metalness: number;
  /** Linear emission multiplier (TSL emissiveNode = palette colour × this × bevel × pulse). */
  readonly emissive: number;
}

/** The 14 legacy material slots, rebuilt as native palette entries. Index 8 = Biolum Crystal. */
export const VOXEL_PALETTE: readonly VoxelPaletteEntry[] = [
  { name: 'Basalt Stone', hex: '#64748b', roughness: 0.88, metalness: 0.05, emissive: 0.0 },
  { name: 'Eden Soil', hex: '#3c8c5c', roughness: 0.92, metalness: 0.0, emissive: 0.0 },
  { name: 'Falling Sand', hex: '#e5c17b', roughness: 0.85, metalness: 0.02, emissive: 0.0 },
  { name: 'Liquid Water', hex: '#22b8cf', roughness: 0.12, metalness: 0.05, emissive: 0.08 },
  { name: 'Molten Lava', hex: '#ff5511', roughness: 0.35, metalness: 0.0, emissive: 1.65 },
  { name: 'Fire Ember', hex: '#ffaa22', roughness: 0.4, metalness: 0.0, emissive: 1.9 },
  { name: 'Steam Smoke', hex: '#b8c7d4', roughness: 1.0, metalness: 0.0, emissive: 0.05 },
  { name: 'Obsidian Glass', hex: '#281b38', roughness: 0.22, metalness: 0.38, emissive: 0.06 },
  { name: 'Biolum Crystal', hex: '#24f2da', roughness: 0.18, metalness: 0.1, emissive: 1.45 },
  { name: 'Prism Glass', hex: '#9cecff', roughness: 0.06, metalness: 0.12, emissive: 0.18 },
  { name: 'Ancient Wood', hex: '#8b5a34', roughness: 0.84, metalness: 0.0, emissive: 0.0 },
  { name: 'Exo Titanium', hex: '#94a9be', roughness: 0.24, metalness: 0.88, emissive: 0.04 },
  { name: 'Hydra Shader', hex: '#d946ef', roughness: 0.18, metalness: 0.3, emissive: 1.25 },
  { name: 'Plasma Charge', hex: '#39ff14', roughness: 0.15, metalness: 0.2, emissive: 1.85 },
];

export type VoxelBrush = 1 | 3;

export interface NativeVoxelOptions {
  /** Edge length of one cube in local units (default 0.5). */
  voxelSize?: number;
  /** Instance capacity (default 4096, clamped to 1..65536). */
  maxVoxels?: number;
  /** Initial palette index (default 8, Biolum Crystal). */
  color?: number;
  /** Initial brush, 1 or 3 cells per axis (default 1). */
  brush?: VoxelBrush;
  /** Undo depth (default 64). */
  maxHistory?: number;
  /** Placement reach in local units (default 48). */
  maxPlaceDistance?: number;
  /** A cube's top may sit at most this far below groundY (default voxelSize). */
  maxUnderground?: number;
}

/** JSON-safe snapshot; `voxels` is a list of [cellX, cellY, cellZ, paletteIndex]. */
export interface NativeVoxelSnapshot {
  format: 'eden-native-voxel';
  version: 1;
  voxelSize: number;
  color: number;
  brush: VoxelBrush;
  voxels: [number, number, number, number][];
}

interface VoxelCell {
  x: number;
  y: number;
  z: number;
  color: number;
}

interface CellPos {
  x: number;
  y: number;
  z: number;
}

/** One reversible cell change: prev/next are palette indices, EMPTY (-1) means "no voxel". */
interface VoxelEdit extends CellPos {
  prev: number;
  next: number;
}

type VoxelCommand = VoxelEdit[];

function intOption(value: number | undefined, fallback: number, lo: number, hi: number): number {
  const n = value === undefined ? fallback : Math.floor(value);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

function positiveOption(value: number | undefined, fallback: number, maxValue: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(maxValue, value) : fallback;
}

export class NativeVoxelSystem {
  /** Add this to a Three.js scene; it holds the instanced block mesh and the hover preview. */
  readonly group = new THREE.Group();
  /** The one InstancedMesh that renders every block (raycast target for removal). */
  readonly mesh: THREE.InstancedMesh;
  /** Separate additive, transparent hover-preview box (TSL opacityNode pulse). */
  readonly preview: THREE.Mesh;
  readonly voxelSize: number;
  readonly maxVoxels: number;
  readonly maxHistory: number;
  readonly maxPlaceDistance: number;
  readonly maxUnderground: number;
  readonly palette = VOXEL_PALETTE;

  private readonly paletteColors: THREE.Color[] = VOXEL_PALETTE.map((p) => new THREE.Color(p.hex));
  private readonly geometry: THREE.BoxGeometry;
  private readonly previewGeometry: THREE.BoxGeometry;
  private readonly material: THREE.MeshStandardNodeMaterial;
  private readonly previewMaterial: THREE.MeshBasicNodeMaterial;
  private readonly colorAttr: THREE.InstancedBufferAttribute;
  private readonly propsAttr: THREE.InstancedBufferAttribute;
  private readonly cells = new Map<string, VoxelCell>();
  /** Snapshot of the cells in instance order; must match what the GPU/raycaster currently sees. */
  private order: VoxelCell[] = [];
  private undoStack: VoxelCommand[] = [];
  private redoStack: VoxelCommand[] = [];
  private brushSize: VoxelBrush = 1;
  private colorIndex = 0;
  private hoverRay: { origin: THREE.Vector3; direction: THREE.Vector3; groundY: number } | null = null;
  private readonly raycaster = new THREE.Raycaster();

  constructor(options: NativeVoxelOptions = {}) {
    const vs = positiveOption(options.voxelSize, 0.5, 50);
    this.voxelSize = Math.max(0.01, vs);
    this.maxVoxels = intOption(options.maxVoxels, 4096, 1, 65536);
    this.maxHistory = intOption(options.maxHistory, 64, 1, 512);
    this.maxPlaceDistance = positiveOption(options.maxPlaceDistance, 48, 4096);
    const under = options.maxUnderground;
    this.maxUnderground = typeof under === 'number' && Number.isFinite(under) && under >= 0 ? Math.min(1024, under) : this.voxelSize;

    this.group.name = 'native-voxel-system';
    this.geometry = new THREE.BoxGeometry(this.voxelSize, this.voxelSize, this.voxelSize);
    this.propsAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxVoxels * 3), 3);
    this.propsAttr.setUsage(THREE.DynamicDrawUsage);
    // Per-instance PBR props read by TSL: x = roughness, y = metalness, z = emissive strength.
    this.geometry.setAttribute('aVoxelProps', this.propsAttr);

    // ── TSL block material ────────────────────────────────────────────────────────────────────
    const mat = new THREE.MeshStandardNodeMaterial();
    mat.name = 'native-voxel-tsl';
    mat.color.set(0xffffff);
    const props = attribute('aVoxelProps', 'vec3');
    const rel = abs(positionLocal).div(this.voxelSize);
    const hi = max(max(rel.x, rel.y), rel.z);
    const lo = min(min(rel.x, rel.y), rel.z);
    const mid = rel.x.add(rel.y).add(rel.z).sub(hi).sub(lo); // second-largest |axis| → bevel/edge mask
    const edge = smoothstep(0.4, 0.495, mid);
    const pulse = sin(time.mul(1.9).add(props.x.mul(4.0))).mul(0.12).add(0.88);
    mat.roughnessNode = props.x;
    mat.metalnessNode = props.y;
    // Greyscale body/bevel modulation; NodeMaterial multiplies this by the per-instance palette colour.
    mat.colorNode = float(0.88).add(edge.mul(0.2));
    mat.emissiveNode = instanceColor.mul(props.z).mul(edge.mul(0.75).add(0.35)).mul(pulse);
    this.material = mat;

    this.mesh = new THREE.InstancedMesh(this.geometry, mat, this.maxVoxels);
    this.mesh.name = 'native-voxel-instances';
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, _WHITE); // allocates the per-instance colour attribute
    this.colorAttr = this.mesh.instanceColor as THREE.InstancedBufferAttribute;
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.mesh);

    // ── TSL hover preview (separate box, additive & transparent) ─────────────────────────────
    this.previewGeometry = new THREE.BoxGeometry(this.voxelSize * 1.04, this.voxelSize * 1.04, this.voxelSize * 1.04);
    const pm = new THREE.MeshBasicNodeMaterial();
    pm.name = 'native-voxel-hover-tsl';
    pm.transparent = true;
    pm.depthWrite = false;
    pm.toneMapped = false;
    pm.blending = THREE.AdditiveBlending;
    pm.opacity = 1;
    pm.opacityNode = sin(time.mul(3.4)).mul(0.07).add(0.32);
    this.previewMaterial = pm;
    this.preview = new THREE.Mesh(this.previewGeometry, pm);
    this.preview.name = 'native-voxel-hover';
    this.preview.visible = false;
    this.preview.frustumCulled = false;
    this.preview.renderOrder = 10;
    this.group.add(this.preview);

    this.setColor(options.color ?? 8);
    this.setBrush(options.brush === 3 ? 3 : 1);
    this.sync();
  }

  // ── getters ────────────────────────────────────────────────────────────────────────────────
  get count(): number { return this.cells.size; }
  get color(): number { return this.colorIndex; }
  get brush(): VoxelBrush { return this.brushSize; }
  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  /** Selects a palette slot; any integer is accepted and wrapped modulo 14. Returns the used index. */
  setColor(index: number): number {
    const n = VOXEL_PALETTE.length;
    const i = Number.isFinite(index) ? Math.trunc(index) : 0;
    this.colorIndex = ((i % n) + n) % n;
    this.previewMaterial.color.copy(this.paletteColors[this.colorIndex]).lerp(_WHITE, 0.45);
    return this.colorIndex;
  }

  cycleColor(): number { return this.setColor(this.colorIndex + 1); }

  /** 1 = single cube, 3 = 3×3×3 brush centred on the target cell (other values fall back to 1). */
  setBrush(size: VoxelBrush): VoxelBrush {
    this.brushSize = size === 3 ? 3 : 1;
    this.refreshHover();
    return this.brushSize;
  }

  // ── editing ────────────────────────────────────────────────────────────────────────────────
  /**
   * Places the active colour at the first free cell along the ray before groundY (on the face of a
   * voxel when one is hit first, otherwise the ground cell; a 3-brush over open ground rises one
   * cell so its base rests on the ground cell). Returns false when nothing could be placed.
   */
  placeFromRay(origin: THREE.Vector3, direction: THREE.Vector3, groundY: number): boolean {
    const pos = this.findPlacement(origin, direction, groundY);
    if (!pos) return false;
    const edits = this.placementEdits(pos, groundY);
    if (!edits) return false;
    this.commit(edits);
    return true;
  }

  /**
   * Removes the nearest voxel hit by a THREE.Raycaster along the ray (within maxDistance, measured
   * in local units). With brush 3 the 3×3×3 neighbourhood around that voxel is removed.
   */
  removeFromRay(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance = 40): boolean {
    if (this.cells.size === 0 || !(maxDistance > 0)) return false;
    const d = _dir.copy(direction);
    if (!this.isFiniteRay(origin, direction) || d.lengthSq() < 1e-18) return false;
    d.normalize();

    // Raycaster works in world space; the public ray is local. Convert and measure in local units.
    this.group.updateMatrixWorld(true);
    const mw = this.mesh.matrixWorld;
    if (mw.determinant() === 0) return false;
    _inv.copy(mw).invert();
    _originW.copy(origin).applyMatrix4(mw);
    _dirW.copy(d).transformDirection(mw);
    this.raycaster.set(_originW, _dirW);
    this.raycaster.near = 0;
    this.raycaster.far = Infinity;

    const hits = this.raycaster.intersectObject(this.mesh, false);
    let best: VoxelCell | null = null;
    let bestDist = maxDistance;
    for (const hit of hits) {
      if (hit.instanceId === undefined) continue;
      _hitL.copy(hit.point).applyMatrix4(_inv);
      const dist = _hitL.distanceTo(origin);
      if (dist <= bestDist) {
        bestDist = dist;
        best = this.order[hit.instanceId] ?? null;
      }
    }
    if (!best) return false;

    const r = this.brushSize === 3 ? 1 : 0;
    const edits: VoxelEdit[] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const x = best.x + dx, y = best.y + dy, z = best.z + dz;
      const cell = this.cells.get(this.key(x, y, z));
      if (cell) edits.push({ x, y, z, prev: cell.color, next: EMPTY });
    }
    if (edits.length === 0) return false;
    this.commit(edits);
    return true;
  }

  /** Re-evaluates the hover preview for the given local-space ray; returns whether placement is valid. */
  updateHover(origin: THREE.Vector3, direction: THREE.Vector3, groundY: number): boolean {
    if (!this.hoverRay) this.hoverRay = { origin: new THREE.Vector3(), direction: new THREE.Vector3(), groundY };
    this.hoverRay.origin.copy(origin);
    this.hoverRay.direction.copy(direction);
    this.hoverRay.groundY = groundY;
    return this.refreshHover();
  }

  clearHover(): void {
    this.hoverRay = null;
    this.preview.visible = false;
  }

  undo(): boolean {
    const cmd = this.undoStack.pop();
    if (!cmd) return false;
    this.redoStack.push(cmd);
    this.applyEdits(cmd, false);
    return true;
  }

  redo(): boolean {
    const cmd = this.redoStack.pop();
    if (!cmd) return false;
    this.undoStack.push(cmd);
    this.applyEdits(cmd, true);
    return true;
  }

  /** Removes every voxel as one undoable command. Returns how many voxels were removed. */
  clear(): number {
    if (this.cells.size === 0) return 0;
    const edits: VoxelEdit[] = [];
    for (const c of this.cells.values()) edits.push({ x: c.x, y: c.y, z: c.z, prev: c.color, next: EMPTY });
    this.commit(edits);
    return edits.length;
  }

  clearHistory(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  // ── persistence ────────────────────────────────────────────────────────────────────────────
  serialize(): NativeVoxelSnapshot {
    const voxels: [number, number, number, number][] = this.order.map((c) => [c.x, c.y, c.z, c.color]);
    voxels.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    return {
      format: 'eden-native-voxel',
      version: 1,
      voxelSize: this.voxelSize,
      color: this.colorIndex,
      brush: this.brushSize,
      voxels,
    };
  }

  /**
   * Rebuilds the volume from an unknown/JSON-parsed snapshot. Malformed rows are skipped, colours
   * wrap modulo 14 and excess voxels beyond maxVoxels are dropped. History is reset. The system's
   * own voxelSize is kept (the snapshot's value is informational). Returns false if no voxel list.
   */
  restore(snapshot: unknown): boolean {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const src = snapshot as { voxels?: unknown; color?: unknown; brush?: unknown };
    if (!Array.isArray(src.voxels)) return false;
    const n = VOXEL_PALETTE.length;
    const next = new Map<string, VoxelCell>();
    for (const raw of src.voxels as unknown[]) {
      if (!Array.isArray(raw) || raw.length < 4) continue;
      const x = Math.trunc(Number(raw[0])), y = Math.trunc(Number(raw[1])), z = Math.trunc(Number(raw[2]));
      const ci = Math.trunc(Number(raw[3]));
      if (!Number.isFinite(x + y + z + ci)) continue;
      if (Math.abs(x) > CELL_LIMIT || Math.abs(y) > CELL_LIMIT || Math.abs(z) > CELL_LIMIT) continue;
      const key = this.key(x, y, z);
      if (next.has(key)) continue;
      if (next.size >= this.maxVoxels) break;
      next.set(key, { x, y, z, color: ((ci % n) + n) % n });
    }
    this.cells.clear();
    for (const [key, cell] of next) this.cells.set(key, cell);
    this.clearHistory();
    if (typeof src.color === 'number') this.setColor(src.color);
    if (src.brush === 1 || src.brush === 3) this.setBrush(src.brush);
    this.sync();
    this.refreshHover();
    return true;
  }

  /** Plain-text voxel format: `#` comment header, one `x y z paletteIndex` row per voxel. */
  exportVox(): string {
    const lines = [
      '# EDEN // HYDRA native voxel text export',
      `# voxelSize ${this.voxelSize}`,
      '# columns: x y z paletteIndex (grid cell coordinates, Y up)',
    ];
    for (const c of this.cells.values()) lines.push(`${c.x} ${c.y} ${c.z} ${c.color}`);
    return lines.join('\n') + '\n';
  }

  /**
   * Binary glTF export built from plain, portable vertex-coloured geometry (one merged mesh, PBR
   * material) so the file is readable by any glTF viewer. GLTFExporter is imported lazily.
   * Coordinates are voxel-local. Rejects when the volume is empty.
   */
  async exportGlb(): Promise<ArrayBuffer> {
    if (this.cells.size === 0) throw new Error('NativeVoxelSystem.exportGlb(): there are no voxels to export');
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const cells = Array.from(this.cells.values());
    const s = this.voxelSize;
    const base = new THREE.BoxGeometry(s, s, s);
    const bp = base.getAttribute('position') as THREE.BufferAttribute;
    const bn = base.getAttribute('normal') as THREE.BufferAttribute;
    const bi = base.getIndex() as THREE.BufferAttribute;
    const vc = bp.count, ic = bi.count;
    const positions = new Float32Array(cells.length * vc * 3);
    const normals = new Float32Array(cells.length * vc * 3);
    const colors = new Float32Array(cells.length * vc * 3);
    const indices = new Uint32Array(cells.length * ic);
    let v = 0, k = 0;
    for (const c of cells) {
      const ox = (c.x + 0.5) * s, oy = (c.y + 0.5) * s, oz = (c.z + 0.5) * s;
      const col = this.paletteColors[c.color];
      for (let j = 0; j < vc; j++, v++) {
        positions[v * 3] = bp.getX(j) + ox; positions[v * 3 + 1] = bp.getY(j) + oy; positions[v * 3 + 2] = bp.getZ(j) + oz;
        normals[v * 3] = bn.getX(j); normals[v * 3 + 1] = bn.getY(j); normals[v * 3 + 2] = bn.getZ(j);
        colors[v * 3] = col.r; colors[v * 3 + 1] = col.g; colors[v * 3 + 2] = col.b;
      }
      for (let j = 0; j < ic; j++) indices[k++] = v - vc + bi.getX(j);
    }
    base.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 });
    material.name = 'EdenVoxelPBR';
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'EdenNativeVoxel';
    try {
      const result = await new GLTFExporter().parseAsync(mesh, { binary: true });
      if (!(result instanceof ArrayBuffer)) throw new Error('NativeVoxelSystem.exportGlb(): expected binary glTF output');
      return result;
    } finally {
      geometry.dispose();
      material.dispose();
    }
  }

  /** Releases GPU resources and detaches the group from its parent. The instance is final afterwards. */
  dispose(): void {
    this.clearHover();
    this.group.remove(this.mesh);
    this.group.remove(this.preview);
    this.group.parent?.remove(this.group);
    this.mesh.dispose();
    this.geometry.dispose();
    this.previewGeometry.dispose();
    this.material.dispose();
    this.previewMaterial.dispose();
    this.cells.clear();
    this.order = [];
    this.mesh.count = 0;
    this.clearHistory();
  }

  // ── internals ──────────────────────────────────────────────────────────────────────────────
  private key(x: number, y: number, z: number): string { return x + ',' + y + ',' + z; }

  private isFiniteRay(origin: THREE.Vector3, direction: THREE.Vector3): boolean {
    const v = origin.x + origin.y + origin.z + direction.x + direction.y + direction.z;
    return Number.isFinite(v);
  }

  /** DDA ("Amanatides & Woo") ray-march through the dense occupancy grid up to the ground plane. */
  private findPlacement(origin: THREE.Vector3, direction: THREE.Vector3, groundY: number): CellPos | null {
    if (!Number.isFinite(groundY) || !this.isFiniteRay(origin, direction)) return null;
    const d = _dir.copy(direction);
    if (d.lengthSq() < 1e-18) return null;
    d.normalize();
    if (!(d.y < 0)) return null; // ground is below: only downward rays can reach it
    const tGround = (groundY - origin.y) / d.y;
    if (!(tGround >= 0) || tGround > this.maxPlaceDistance) return null;

    const s = this.voxelSize, ox = origin.x, oy = origin.y, oz = origin.z;
    let ix = Math.floor(ox / s), iy = Math.floor(oy / s), iz = Math.floor(oz / s);
    const sx = d.x > 0 ? 1 : d.x < 0 ? -1 : 0;
    const sy = -1; // d.y < 0
    const sz = d.z > 0 ? 1 : d.z < 0 ? -1 : 0;
    const dtx = sx === 0 ? Infinity : Math.abs(s / d.x);
    const dty = Math.abs(s / d.y);
    const dtz = sz === 0 ? Infinity : Math.abs(s / d.z);
    let tx = sx === 0 ? Infinity : ((sx > 0 ? ix + 1 : ix) * s - ox) / d.x;
    let ty = (iy * s - oy) / d.y;
    let tz = sz === 0 ? Infinity : ((sz > 0 ? iz + 1 : iz) * s - oz) / d.z;

    const steps = Math.ceil(tGround / s * 2) + 8;
    let px = 0, py = 0, pz = 0, hasPrev = false;
    for (let i = 0; i < steps; i++) {
      if (this.cells.has(this.key(ix, iy, iz))) {
        // Hit an existing cube: build against the empty neighbour the ray came from.
        return hasPrev ? { x: px, y: py, z: pz } : null;
      }
      const tNext = Math.min(tx, ty, tz);
      if (tNext >= tGround) {
        // Ground cell reached. A wide brush rises one cell so its base rests on the ground cell.
        return { x: ix, y: iy + (this.brushSize === 3 ? 1 : 0), z: iz };
      }
      px = ix; py = iy; pz = iz; hasPrev = true;
      if (tx <= ty && tx <= tz) { ix += sx; tx += dtx; }
      else if (ty <= tz) { iy += sy; ty += dty; }
      else { iz += sz; tz += dtz; }
    }
    return null;
  }

  /** Empty, in-bounds, not-too-deep cells of the brush; null if nothing (or not everything) fits. */
  private placementEdits(pos: CellPos, groundY: number): VoxelEdit[] | null {
    const r = this.brushSize === 3 ? 1 : 0;
    const s = this.voxelSize;
    const minTop = groundY - this.maxUnderground - 1e-6;
    const edits: VoxelEdit[] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const x = pos.x + dx, y = pos.y + dy, z = pos.z + dz;
      if (Math.abs(x) > CELL_LIMIT || Math.abs(y) > CELL_LIMIT || Math.abs(z) > CELL_LIMIT) continue;
      if ((y + 1) * s < minTop) continue;
      if (this.cells.has(this.key(x, y, z))) continue;
      edits.push({ x, y, z, prev: EMPTY, next: this.colorIndex });
    }
    if (edits.length === 0 || this.cells.size + edits.length > this.maxVoxels) return null;
    return edits;
  }

  private refreshHover(): boolean {
    const h = this.hoverRay;
    const pos = h ? this.findPlacement(h.origin, h.direction, h.groundY) : null;
    const edits = pos && h ? this.placementEdits(pos, h.groundY) : null;
    if (!pos || !edits) {
      this.preview.visible = false;
      return false;
    }
    const s = this.voxelSize;
    this.preview.position.set((pos.x + 0.5) * s, (pos.y + 0.5) * s, (pos.z + 0.5) * s);
    this.preview.scale.setScalar(this.brushSize);
    this.preview.visible = true;
    return true;
  }

  /** Applies a new command (already in its "next" state), records it for undo and drops redo. */
  private commit(edits: VoxelEdit[]): void {
    this.applyEdits(edits, true);
    this.undoStack.push(edits);
    if (this.undoStack.length > this.maxHistory) this.undoStack.splice(0, this.undoStack.length - this.maxHistory);
    this.redoStack.length = 0;
  }

  private applyEdits(edits: VoxelEdit[], forward: boolean): void {
    for (const e of edits) {
      const key = this.key(e.x, e.y, e.z);
      const color = forward ? e.next : e.prev;
      if (color < 0) this.cells.delete(key);
      else this.cells.set(key, { x: e.x, y: e.y, z: e.z, color });
    }
    this.sync();
    this.refreshHover();
  }

  /** Rebuilds the dense instance arrays (matrices, palette colours, PBR props) from the Map. */
  private sync(): void {
    const list = Array.from(this.cells.values());
    this.order = list;
    const n = list.length, s = this.voxelSize;
    const matrix = this.mesh.instanceMatrix.array as Float32Array;
    const col = this.colorAttr.array as Float32Array;
    const pr = this.propsAttr.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const c = list[i], m = i * 16, c3 = i * 3;
      matrix.fill(0, m, m + 16);
      matrix[m] = s; matrix[m + 5] = s; matrix[m + 10] = s; matrix[m + 15] = 1;
      matrix[m + 12] = (c.x + 0.5) * s; matrix[m + 13] = (c.y + 0.5) * s; matrix[m + 14] = (c.z + 0.5) * s;
      const pc = this.paletteColors[c.color], pe = VOXEL_PALETTE[c.color];
      col[c3] = pc.r; col[c3 + 1] = pc.g; col[c3 + 2] = pc.b;
      pr[c3] = pe.roughness; pr[c3 + 1] = pe.metalness; pr[c3 + 2] = pe.emissive;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
    this.propsAttr.needsUpdate = true;
    this.mesh.computeBoundingSphere(); // keeps InstancedMesh.raycast() accurate after every edit
  }
}
