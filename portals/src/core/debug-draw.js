import * as THREE from "three";

/**
 * EDEN // HYDRA — 3D BVH / Collision / Acoustics Debug Draw Visualizer (Debug Draw 3D-inspired)
 *
 * Toggled via Shift+F3 or the F3 Tracy Profiler button.
 * Renders a real-time color-coded wireframe of local BVH collision triangles
 * around the player:
 *   - Teal/Green (#38d9c0): Walkable floors (|ny| >= 0.62)
 *   - Amber (#f2a93b):      Steep walls & obstacles
 *   - Cyan/Blue (#4aa8ff):  Water surfaces (kind === 3)
 *   - Magenta (#ff64c8):    Acoustic room probe rays (hit vs open sky)
 * All debug geometries carry `userData.noCollide = true` so they never pollute the BVH.
 */

const MAX_DEBUG_TRIS = 650;
const MAX_LINE_VERTS = MAX_DEBUG_TRIS * 6 + 128; // 3 edges * 2 verts per tri + rays & capsule

export function createDebugDraw() {
  let enabled = false;
  let lastRebuildAt = 0;

  const positions = new Float32Array(MAX_LINE_VERTS * 3);
  const colors = new Float32Array(MAX_LINE_VERTS * 3);
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", posAttr);
  geo.setAttribute("color", colAttr);
  geo.setDrawRange(0, 0);

  const mat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthTest: true,
    depthWrite: false,
  });

  const lines = new THREE.LineSegments(geo, mat);
  lines.name = "__eden-bvh-debug-draw";
  lines.userData.noCollide = true;
  lines.frustumCulled = false;
  lines.renderOrder = 8;
  lines.visible = false;

  const candBuf = new Int32Array(MAX_DEBUG_TRIS);
  let shownTris = 0;

  function setEnabled(v) {
    enabled = !!v;
    lines.visible = enabled;
    if (!enabled) {
      geo.setDrawRange(0, 0);
      shownTris = 0;
    } else {
      lastRebuildAt = 0;
    }
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  function pushSeg(outIdx, x0, y0, z0, x1, y1, z1, r, g, b) {
    if (outIdx + 2 > MAX_LINE_VERTS) return outIdx;
    const p = outIdx * 3;
    positions[p] = x0; positions[p + 1] = y0; positions[p + 2] = z0;
    positions[p + 3] = x1; positions[p + 4] = y1; positions[p + 5] = z1;
    colors[p] = r; colors[p + 1] = g; colors[p + 2] = b;
    colors[p + 3] = r; colors[p + 4] = g; colors[p + 5] = b;
    return outIdx + 2;
  }

  function update({ scene, bvh, pos, acousticsRays = null, grappleAnchor = null }) {
    if (!enabled || !scene || !pos) {
      lines.visible = false;
      return;
    }
    if (lines.parent !== scene) scene.add(lines);
    lines.visible = true;

    const now = performance.now();
    if (now - lastRebuildAt < 65) return; // ~15 Hz refresh keeps zero frame overhead
    lastRebuildAt = now;

    let vCount = 0;
    shownTris = 0;

    if (bvh && bvh.triCount > 0) {
      const r = 9.5;
      const n = bvh.queryAABB(
        pos.x - r, pos.y - 5.0, pos.z - r,
        pos.x + r, pos.y + 5.5, pos.z + r,
        candBuf
      );
      const verts = bvh.verts;
      const normals = bvh.normals;
      const kinds = bvh.kinds;
      const step = n > MAX_DEBUG_TRIS ? Math.ceil(n / MAX_DEBUG_TRIS) : 1;

      for (let i = 0; i < n && shownTris < MAX_DEBUG_TRIS; i += step) {
        const tid = candBuf[i];
        const v = tid * 9;
        const ny = Math.abs(normals[tid * 3 + 1]);
        const kind = kinds[tid];

        let cr = 0.95, cg = 0.66, cb = 0.23; // amber = steep wall / obstacle
        if (kind === 3) {
          cr = 0.28; cg = 0.68; cb = 1.0; // cyan-blue = water
        } else if (ny >= 0.62) {
          cr = 0.22; cg = 0.86; cb = 0.75; // teal = walkable floor
        }

        const ax = verts[v], ay = verts[v + 1], az = verts[v + 2];
        const bx = verts[v + 3], by = verts[v + 4], bz = verts[v + 5];
        const cx = verts[v + 6], cy = verts[v + 7], cz = verts[v + 8];
        vCount = pushSeg(vCount, ax, ay, az, bx, by, bz, cr, cg, cb);
        vCount = pushSeg(vCount, bx, by, bz, cx, cy, cz, cr, cg, cb);
        vCount = pushSeg(vCount, cx, cy, cz, ax, ay, az, cr, cg, cb);
        shownTris++;
      }
    }

    // Draw player collision capsule base & head rings (radius 0.36m)
    const segs = 12;
    const rad = 0.36;
    const feetY = pos.y - 1.65;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      vCount = pushSeg(
        vCount,
        pos.x + Math.cos(a0) * rad, feetY + 0.05, pos.z + Math.sin(a0) * rad,
        pos.x + Math.cos(a1) * rad, feetY + 0.05, pos.z + Math.sin(a1) * rad,
        1, 1, 1
      );
    }

    // Draw acoustic probe rays (magenta = hit wall/ceiling, dim blue = open sky)
    if (Array.isArray(acousticsRays)) {
      for (let i = 0; i < acousticsRays.length; i++) {
        const ray = acousticsRays[i];
        const r = ray.hit ? 1.0 : 0.2;
        const g = ray.hit ? 0.38 : 0.45;
        const b = ray.hit ? 0.78 : 0.9;
        vCount = pushSeg(vCount, ray.ox, ray.oy - 0.15, ray.oz, ray.hx, ray.hy, ray.hz, r, g, b);
      }
    }

    if (grappleAnchor) {
      vCount = pushSeg(vCount, pos.x, pos.y - 0.2, pos.z, grappleAnchor.x, grappleAnchor.y, grappleAnchor.z, 1, 0.95, 0.3);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geo.setDrawRange(0, vCount);
  }

  function dispose() {
    enabled = false;
    lines.visible = false;
    geo.setDrawRange(0, 0);
    shownTris = 0;
    if (lines.parent) lines.parent.remove(lines);
    geo.dispose();
    mat.dispose();
  }

  return {
    setEnabled,
    toggle,
    isEnabled: () => enabled,
    getShownTris: () => shownTris,
    update,
    dispose,
  };
}
