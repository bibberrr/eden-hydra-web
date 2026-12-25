/**
 * EDEN // HYDRA — Single-Source-of-Truth CPU Terrain Surface Radius Math
 *
 * Pure JS (zero DOM, zero Three.js, zero GLSL dependencies).
 * Matches `src/shaders/planet-shaders.js` (`createPlanetTerrainMaterial.positionNode`)
 * bit-for-bit so CPU surface samplers, instanced flora/buildings/megacities,
 * voxel rigs, and GPU terrain vertices agree to 0.000mm.
 */

export const PLANET_RADIUS = 50.0;
export const MIN_BASE_H = -3.2;
export const MIN_DISP_H = -2.2;
export const TERRACE_STEP = 0.38;

/**
 * Quantize displaced radial height into spherical voxel terrace steps,
 * blended by `voxelStrength` (`0..1`), matching `planet-shaders.js:496-502`.
 *
 * @param {number} hDisp Displaced height relative to `PLANET_RADIUS`
 * @param {number} [voxelStrength=1.0] Blend factor in `[0, 1]`
 * @returns {number}
 */
export function quantizeTerrainHeight(hDisp, voxelStrength = 1.0) {
  const h = Number.isFinite(hDisp) ? hDisp : 0;
  const vs = Math.max(0, Math.min(1, Number.isFinite(voxelStrength) ? voxelStrength : 1));
  if (vs <= 0.01) return h;
  const hQuant = Math.floor(h / TERRACE_STEP + 0.5) * TERRACE_STEP;
  return h + (hQuant - h) * vs;
}

/**
 * Evaluate the 8-crater angle-of-repose slumping radial displacement at unit
 * local sphere direction `(dx, dy, dz)`, matching `planet-shaders.js:461-491`.
 * Fast-paths to `0` when no crater has `w > 0.01`.
 *
 * @param {number} dx Unit local direction X
 * @param {number} dy Unit local direction Y
 * @param {number} dz Unit local direction Z
 * @param {number} [moist=0.5] Vertex moisture attribute (`aMoist`)
 * @param {number} [moistOffset=0] Uniform moisture offset (`uMoistOffset`)
 * @param {Array<{x:number,y:number,z:number,w:number}>|{value:Array<{x:number,y:number,z:number,w:number}>}|null} [craters=null]
 * @returns {number}
 */
export function evalCraterDisp(dx, dy, dz, moist = 0.5, moistOffset = 0, craters = null) {
  const list = Array.isArray(craters)
    ? craters
    : craters && Array.isArray(craters.value)
      ? craters.value
      : null;
  if (!list || list.length === 0) return 0;

  const count = list.length < 8 ? list.length : 8;
  let anyActive = false;
  for (let i = 0; i < count; i++) {
    const cr = list[i];
    if (cr && Number.isFinite(cr.w) && cr.w > 0.01) {
      anyActive = true;
      break;
    }
  }
  if (!anyActive) return 0;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) return 0;

  const m0 = Number.isFinite(moist) ? moist : 0.5;
  const mOff = Number.isFinite(moistOffset) ? moistOffset : 0;
  const moistVert = Math.max(0.0, Math.min(1.0, m0 + mOff));
  // Dry regolith has a shallower angle of repose and slumps further than wet cohesive earth.
  const reposeVert = 0.58 + (0.9 - 0.58) * moistVert;
  const slumpVert = 1.0 - reposeVert * 0.45;
  let craterDisp = 0.0;

  for (let i = 0; i < count; i++) {
    const cr = list[i];
    if (!cr) continue;
    const cw = cr.w;
    if (!Number.isFinite(cw) || cw <= 0.01) continue;
    const cx = cr.x;
    const cy = cr.y;
    const cz = cr.z;
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) continue;

    const ex = dx - cx;
    const ey = dy - cy;
    const ez = dz - cz;
    const cd = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (cd < 0.185) {
      const rn = cd / 0.068;
      const bowl = Math.exp(rn * rn * -1.95) * -0.56;
      const rimD = rn - 1.0;
      const rimBase = Math.exp(rimD * rimD * -12.5) * 0.42;
      // Antisymmetric angle-of-repose slumping: shave steep rim crest into inner talus + outer apron.
      const coolAge = Math.max(0.0, Math.min(1.0, 1.0 - cw));
      const slumpK = slumpVert * (0.58 + coolAge * 0.42);
      const crestShave = Math.exp(rimD * rimD * -22.0) * -0.18 * slumpK;
      const innerD = rn - 0.68;
      const innerTalus = Math.exp(innerD * innerD * -14.0) * 0.12 * slumpK;
      const outerD = rn - 1.48;
      const outerApron = Math.exp(outerD * outerD * -5.2) * 0.16 * slumpK;
      const asym = 1.0 + (dy - cy) * 1.35 * slumpK;
      const fadeW = Math.min(1.0, cw * 2.2);
      craterDisp += (bowl + rimBase + crestShave + innerTalus + outerApron) * asym * fadeW;
    }
  }

  return craterDisp;
}

/**
 * Evaluate exact displaced vertex terrain radius matching `planet-shaders.js:positionNode`.
 *
 * @param {number} baseH Base terrain height (`aHeight`, clamped to `>= MIN_BASE_H`)
 * @param {number} dx Unit local direction X
 * @param {number} dy Unit local direction Y
 * @param {number} dz Unit local direction Z
 * @param {number} [moist=0.5] Vertex moisture attribute (`aMoist`)
 * @param {{relief?:number,voxelStrength?:number,moistOffset?:number,craters?:Array|object|null,uRelief?:{value:number},uVoxelStrength?:{value:number},uMoistOffset?:{value:number},uCraters?:{value:Array}}} [uniforms={}]
 * @returns {number}
 */
export function evalVertexTerrainRadius(baseH, dx, dy, dz, moist = 0.5, uniforms = {}) {
  const u = uniforms || {};
  const rawRelief = u.relief !== undefined ? u.relief : u.uRelief?.value;
  const rawVoxel = u.voxelStrength !== undefined ? u.voxelStrength : u.uVoxelStrength?.value;
  const rawMoistOff = u.moistOffset !== undefined ? u.moistOffset : u.uMoistOffset?.value;
  const craters = u.craters !== undefined ? u.craters : (u.uCraters?.value ?? null);

  const relief = Number.isFinite(rawRelief) ? rawRelief : 1.15;
  const voxelStrength = Number.isFinite(rawVoxel) ? rawVoxel : 1.0;
  const moistOffset = Number.isFinite(rawMoistOff) ? rawMoistOff : 0;

  const bH = Math.max(MIN_BASE_H, Number.isFinite(baseH) ? baseH : 0);
  const rRaw = Math.max(
    PLANET_RADIUS + MIN_DISP_H,
    PLANET_RADIUS + bH * relief + evalCraterDisp(dx, dy, dz, moist, moistOffset, craters),
  );
  const hDisp = rRaw - PLANET_RADIUS;
  return Math.max(
    PLANET_RADIUS + MIN_DISP_H,
    PLANET_RADIUS + quantizeTerrainHeight(hDisp, voxelStrength),
  );
}
