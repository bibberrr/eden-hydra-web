/**
 * EDEN // HYDRA — Autonomous Wildlife Steering (Yuka wrapper)
 * Projects Yuka flocking, wander, and crater-hazard evasion behaviors cleanly
 * onto Planet Eden's spherical tangent plane with a bounded zero-GC pool.
 */

import {
  AlignmentBehavior,
  CohesionBehavior,
  EntityManager,
  EvadeBehavior,
  SeparationBehavior,
  Vector3,
  Vehicle,
  WanderBehavior,
} from 'yuka';

const HARD_MAX_VEHICLES = 96;
const MAX_HAZARDS = 24;
const MAX_PANIC_BURSTS = 12;

function _readPos(input, out) {
  if (!input) return false;
  if (Array.isArray(input) || ArrayBuffer.isView(input)) {
    if (input.length < 3) return false;
    const x = input[0];
    const y = input[1];
    const z = input[2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    out.x = x;
    out.y = y;
    out.z = z;
    return true;
  }
  if (Number.isFinite(input.x) && Number.isFinite(input.y) && Number.isFinite(input.z)) {
    out.x = input.x;
    out.y = input.y;
    out.z = input.z;
    return true;
  }
  return false;
}

function _writePos(target, x, y, z) {
  if (!target || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  if (Array.isArray(target) || ArrayBuffer.isView(target)) {
    target[0] = x;
    target[1] = y;
    target[2] = z;
  } else {
    target.x = x;
    target.y = y;
    target.z = z;
  }
}

export class WildlifeSteeringController {
  constructor(options = {}) {
    this.maxVehicles = Math.max(1, Math.min(HARD_MAX_VEHICLES, (options.maxVehicles | 0) || HARD_MAX_VEHICLES));
    this.planetRadius = Number.isFinite(options.planetRadius) && options.planetRadius > 0
      ? options.planetRadius
      : 100;
    this.baseMaxSpeed = Number.isFinite(options.maxSpeed) && options.maxSpeed > 0
      ? options.maxSpeed
      : 4.5;
    this.panicSpeedMultiplier = Number.isFinite(options.panicSpeedMultiplier)
      ? Math.max(1.2, options.panicSpeedMultiplier)
      : 2.1;
    this.neighborhoodRadius = Number.isFinite(options.neighborhoodRadius) && options.neighborhoodRadius > 0
      ? options.neighborhoodRadius
      : 14;
    this.lockRadius = Boolean(options.lockRadius);

    this._centerX = Number.isFinite(options.planetCenter?.x) ? options.planetCenter.x : 0;
    this._centerY = Number.isFinite(options.planetCenter?.y) ? options.planetCenter.y : 0;
    this._centerZ = Number.isFinite(options.planetCenter?.z) ? options.planetCenter.z : 0;

    this.entityManager = new EntityManager();
    this._pool = [];
    this._hazards = [];
    this._panicBursts = [];
    this._activeCount = 0;
    this._panickedCount = 0;
    this._nextHazardId = 1;
    this._hazardCursor = 0;
    this._panicCursor = 0;
    this._disposed = false;

    // Pre-allocated scratch vectors (zero-GC hot path in update()).
    this._tmpA = new Vector3();
    this._tmpNormal = new Vector3();
    this._tmpVel = new Vector3();
    this._tmpThreat = new Vector3();

    // Pre-allocate pooled crater-hazard pursuer slots (NOT registered in entityManager
    // so hazards never pollute creature flocking neighbor lists).
    for (let i = 0; i < MAX_HAZARDS; i++) {
      const pursuer = new Vehicle();
      pursuer.active = false;
      this._hazards.push({
        active: false,
        id: 0,
        radius: 0,
        pursuer,
      });
    }

    for (let i = 0; i < MAX_PANIC_BURSTS; i++) {
      this._panicBursts.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        radius: 0,
        remaining: 0,
      });
    }

    // Pre-allocate bounded Yuka Vehicle pool (<= 96).
    for (let i = 0; i < this.maxVehicles; i++) {
      const vehicle = new Vehicle();
      vehicle.active = false;
      vehicle.updateOrientation = false;
      vehicle.updateNeighborhood = true;
      vehicle.neighborhoodRadius = this.neighborhoodRadius;
      vehicle.maxSpeed = this.baseMaxSpeed;
      vehicle.maxForce = this.baseMaxSpeed * 2.8;
      vehicle.mass = 1;

      const wander = new WanderBehavior(1.4, 2.2, 1.8);
      wander.weight = 0.75;
      const alignment = new AlignmentBehavior();
      alignment.weight = 0.8;
      const cohesion = new CohesionBehavior();
      cohesion.weight = 0.55;
      const separation = new SeparationBehavior();
      separation.weight = 1.4;

      // Single dynamic evade behavior retargeted to the nearest active hazard/panic burst.
      const dummyPursuer = new Vehicle();
      const evade = new EvadeBehavior(dummyPursuer, 12, 0.35);
      evade.active = false;
      evade.weight = 3.2;

      vehicle.steering.add(wander);
      vehicle.steering.add(alignment);
      vehicle.steering.add(cohesion);
      vehicle.steering.add(separation);
      vehicle.steering.add(evade);

      this.entityManager.add(vehicle);
      this._pool.push({
        vehicle,
        evade,
        pursuer: dummyPursuer,
        panic: 0,
      });
    }
  }

  registerCraterHazard(localPos, radius = 8) {
    if (this._disposed || !_readPos(localPos, this._tmpA)) return -1;
    const r = Math.max(0.5, Number.isFinite(radius) ? radius : 8);

    let slot = null;
    for (let i = 0; i < this._hazards.length; i++) {
      if (!this._hazards[i].active) {
        slot = this._hazards[i];
        break;
      }
    }
    if (!slot) {
      slot = this._hazards[this._hazardCursor];
      this._hazardCursor = (this._hazardCursor + 1) % this._hazards.length;
    }

    slot.active = true;
    slot.id = this._nextHazardId++;
    slot.radius = r;
    slot.pursuer.position.set(this._tmpA.x, this._tmpA.y, this._tmpA.z);
    slot.pursuer.velocity.set(0, 0, 0);
    return slot.id;
  }

  clearCraterHazards() {
    for (let i = 0; i < this._hazards.length; i++) {
      this._hazards[i].active = false;
      this._hazards[i].id = 0;
      this._hazards[i].radius = 0;
    }
    for (let i = 0; i < this._panicBursts.length; i++) {
      this._panicBursts[i].active = false;
      this._panicBursts[i].remaining = 0;
    }
    for (let i = 0; i < this._pool.length; i++) {
      this._pool[i].evade.active = false;
      this._pool[i].panic = 0;
    }
  }

  triggerPanicBurst(localPos, radius = 18, durationSec = 2.6) {
    if (this._disposed || !_readPos(localPos, this._tmpA)) return false;
    const r = Math.max(1, Number.isFinite(radius) ? radius : 18);
    const dur = Math.max(0.2, Number.isFinite(durationSec) ? durationSec : 2.6);

    let slot = null;
    for (let i = 0; i < this._panicBursts.length; i++) {
      if (!this._panicBursts[i].active) {
        slot = this._panicBursts[i];
        break;
      }
    }
    if (!slot) {
      slot = this._panicBursts[this._panicCursor];
      this._panicCursor = (this._panicCursor + 1) % this._panicBursts.length;
    }

    slot.active = true;
    slot.x = this._tmpA.x;
    slot.y = this._tmpA.y;
    slot.z = this._tmpA.z;
    slot.radius = r;
    slot.remaining = dur;
    return true;
  }

  _projectToTangent(slot, preserveRadius, targetRadius) {
    const v = slot.vehicle;
    if (
      !Number.isFinite(v.position.x) ||
      !Number.isFinite(v.position.y) ||
      !Number.isFinite(v.position.z)
    ) {
      return;
    }
    if (
      !Number.isFinite(v.velocity.x) ||
      !Number.isFinite(v.velocity.y) ||
      !Number.isFinite(v.velocity.z)
    ) {
      v.velocity.set(0, 0, 0);
    }

    const dx = v.position.x - this._centerX;
    const dy = v.position.y - this._centerY;
    const dz = v.position.z - this._centerZ;
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (!Number.isFinite(lenSq) || lenSq < 1e-8) return;

    const invLen = 1 / Math.sqrt(lenSq);
    const nx = dx * invLen;
    const ny = dy * invLen;
    const nz = dz * invLen;

    // Remove radial velocity component so steering stays on the spherical tangent plane.
    const dot = v.velocity.x * nx + v.velocity.y * ny + v.velocity.z * nz;
    v.velocity.x -= nx * dot;
    v.velocity.y -= ny * dot;
    v.velocity.z -= nz * dot;

    if (preserveRadius) {
      const r = Number.isFinite(targetRadius) && targetRadius > 0 ? targetRadius : this.planetRadius;
      v.position.x = this._centerX + nx * r;
      v.position.y = this._centerY + ny * r;
      v.position.z = this._centerZ + nz * r;
    }
  }

  _assignNearestThreat(slot, dt) {
    const pos = slot.vehicle.position;
    let bestScore = Infinity;
    let bestX = 0;
    let bestY = 0;
    let bestZ = 0;
    let bestRadius = 0;
    let found = false;
    let panicBoost = 0;

    for (let i = 0; i < this._hazards.length; i++) {
      const hz = this._hazards[i];
      if (!hz.active) continue;
      const hx = hz.pursuer.position.x;
      const hy = hz.pursuer.position.y;
      const hzPos = hz.pursuer.position.z;
      const ddx = pos.x - hx;
      const ddy = pos.y - hy;
      const ddz = pos.z - hzPos;
      const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      const avoidR = hz.radius * 2.25;
      if (d < avoidR && d < bestScore) {
        bestScore = d;
        bestX = hx;
        bestY = hy;
        bestZ = hzPos;
        bestRadius = avoidR;
        found = true;
        panicBoost = Math.max(panicBoost, 1 - d / avoidR);
      }
    }

    for (let i = 0; i < this._panicBursts.length; i++) {
      const pb = this._panicBursts[i];
      if (!pb.active) continue;
      const ddx = pos.x - pb.x;
      const ddy = pos.y - pb.y;
      const ddz = pos.z - pb.z;
      const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      if (d < pb.radius) {
        const urgency = 1 - d / pb.radius;
        panicBoost = Math.max(panicBoost, Math.min(1, 0.55 + urgency * 0.45));
        if (d * 0.6 < bestScore) {
          bestScore = d * 0.6;
          bestX = pb.x;
          bestY = pb.y;
          bestZ = pb.z;
          bestRadius = pb.radius * 1.35;
          found = true;
        }
      }
    }

    if (found) {
      slot.pursuer.position.set(bestX, bestY, bestZ);
      slot.pursuer.velocity.set(0, 0, 0);
      slot.evade.panicDistance = bestRadius;
      slot.evade.active = true;
      slot.panic = Math.max(slot.panic, panicBoost);
    } else {
      slot.evade.active = false;
      slot.panic = Math.max(0, slot.panic - dt * 0.75);
    }

    slot.vehicle.maxSpeed = this.baseMaxSpeed * (1 + slot.panic * (this.panicSpeedMultiplier - 1));
  }

  /**
   * Step steering for creatures.
   * Accepts either:
   *  - Array of objects `{ position, velocity?, panic? }`
   *  - Flat typed array `Float32Array` / `Float64Array` (stride-3 positions)
   *  - Object `{ positions, velocities?, panics?, count? }`
   */
  update(dt = 0.016, creatures = null) {
    if (this._disposed || !creatures) return 0;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0.016;

    // Tick panic burst lifetimes.
    for (let i = 0; i < this._panicBursts.length; i++) {
      const pb = this._panicBursts[i];
      if (!pb.active) continue;
      pb.remaining -= safeDt;
      if (pb.remaining <= 0) {
        pb.active = false;
        pb.remaining = 0;
      }
    }

    let count = 0;
    let isFlatArray = false;
    let isSoA = false;
    let positions = null;
    let velocities = null;
    let panics = null;

    if (ArrayBuffer.isView(creatures)) {
      isFlatArray = true;
      positions = creatures;
      count = Math.min(this.maxVehicles, (creatures.length / 3) | 0);
    } else if (Array.isArray(creatures)) {
      count = Math.min(this.maxVehicles, creatures.length);
    } else if (ArrayBuffer.isView(creatures.positions)) {
      isSoA = true;
      positions = creatures.positions;
      velocities = ArrayBuffer.isView(creatures.velocities) ? creatures.velocities : null;
      panics = ArrayBuffer.isView(creatures.panics) ? creatures.panics : null;
      const maxFromLen = (positions.length / 3) | 0;
      count = Math.min(this.maxVehicles, Number.isFinite(creatures.count) ? Math.min(creatures.count | 0, maxFromLen) : maxFromLen);
    }

    // Sync input states -> pooled vehicles.
    for (let i = 0; i < this.maxVehicles; i++) {
      const slot = this._pool[i];
      if (i >= count) {
        slot.vehicle.active = false;
        slot.evade.active = false;
        continue;
      }

      const v = slot.vehicle;
      v.active = true;

      if (isFlatArray || isSoA) {
        const o = i * 3;
        const px = positions[o];
        const py = positions[o + 1];
        const pz = positions[o + 2];
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
          v.active = false;
          slot.evade.active = false;
          continue;
        }
        v.position.set(px, py, pz);
        if (velocities) {
          const vx = velocities[o];
          const vy = velocities[o + 1];
          const vz = velocities[o + 2];
          if (Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz)) {
            v.velocity.set(vx, vy, vz);
          } else {
            v.velocity.set(0, 0, 0);
          }
        }
        if (panics) {
          const pVal = panics[i];
          if (Number.isFinite(pVal)) {
            slot.panic = Math.max(slot.panic, Math.min(1, Math.max(0, pVal)));
          }
        }
      } else {
        const c = creatures[i];
        if (!c || !_readPos(c.position, this._tmpA)) {
          v.active = false;
          slot.evade.active = false;
          continue;
        }
        v.position.set(this._tmpA.x, this._tmpA.y, this._tmpA.z);
        if (c.velocity) {
          if (_readPos(c.velocity, this._tmpVel)) {
            v.velocity.set(this._tmpVel.x, this._tmpVel.y, this._tmpVel.z);
          } else {
            v.velocity.set(0, 0, 0);
          }
        }
        if (Number.isFinite(c.panic)) {
          slot.panic = Math.max(slot.panic, Math.min(1, Math.max(0, c.panic)));
        }
      }

      this._assignNearestThreat(slot, safeDt);
    }

    // Step Yuka steering manager.
    this.entityManager.update(safeDt);

    // Project onto spherical tangent plane & sync back out.
    let activeCount = 0;
    let panickedCount = 0;
    for (let i = 0; i < count; i++) {
      const slot = this._pool[i];
      const v = slot.vehicle;
      if (!v.active) continue;
      if (
        !Number.isFinite(v.position.x) ||
        !Number.isFinite(v.position.y) ||
        !Number.isFinite(v.position.z)
      ) {
        v.active = false;
        slot.evade.active = false;
        continue;
      }
      activeCount++;
      if (slot.panic > 0.15) panickedCount++;

      // Remember original radial distance when lockRadius is false so terrain height is preserved.
      let targetR = this.planetRadius;
      if (isFlatArray || isSoA) {
        const o = i * 3;
        const ox = positions[o] - this._centerX;
        const oy = positions[o + 1] - this._centerY;
        const oz = positions[o + 2] - this._centerZ;
        const or = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (Number.isFinite(or) && or > 1e-4) targetR = or;
      } else if (creatures[i] && _readPos(creatures[i].position, this._tmpA)) {
        const ox = this._tmpA.x - this._centerX;
        const oy = this._tmpA.y - this._centerY;
        const oz = this._tmpA.z - this._centerZ;
        const or = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (Number.isFinite(or) && or > 1e-4) targetR = or;
      }

      this._projectToTangent(slot, this.lockRadius || targetR > 1e-4, this.lockRadius ? this.planetRadius : targetR);

      if (
        !Number.isFinite(v.position.x) ||
        !Number.isFinite(v.position.y) ||
        !Number.isFinite(v.position.z)
      ) {
        continue;
      }

      if (isFlatArray || isSoA) {
        const o = i * 3;
        positions[o] = v.position.x;
        positions[o + 1] = v.position.y;
        positions[o + 2] = v.position.z;
        if (velocities) {
          velocities[o] = Number.isFinite(v.velocity.x) ? v.velocity.x : 0;
          velocities[o + 1] = Number.isFinite(v.velocity.y) ? v.velocity.y : 0;
          velocities[o + 2] = Number.isFinite(v.velocity.z) ? v.velocity.z : 0;
        }
        if (panics) {
          panics[i] = Number.isFinite(slot.panic) ? slot.panic : 0;
        }
      } else {
        const c = creatures[i];
        _writePos(c.position, v.position.x, v.position.y, v.position.z);
        if (c.velocity) {
          _writePos(
            c.velocity,
            Number.isFinite(v.velocity.x) ? v.velocity.x : 0,
            Number.isFinite(v.velocity.y) ? v.velocity.y : 0,
            Number.isFinite(v.velocity.z) ? v.velocity.z : 0,
          );
        }
        c.panic = Number.isFinite(slot.panic) ? slot.panic : 0;
      }
    }

    this._activeCount = activeCount;
    this._panickedCount = panickedCount;
    return activeCount;
  }

  getDebugInfo() {
    let hazardCount = 0;
    for (let i = 0; i < this._hazards.length; i++) {
      if (this._hazards[i].active) hazardCount++;
    }
    let panicBurstCount = 0;
    for (let i = 0; i < this._panicBursts.length; i++) {
      if (this._panicBursts[i].active) panicBurstCount++;
    }
    return {
      vehicleCount: this._pool.length,
      maxVehicles: this.maxVehicles,
      activeCount: this._activeCount,
      hazardCount,
      panicBurstCount,
      panickedCount: this._panickedCount,
      planetRadius: this.planetRadius,
    };
  }

  dispose() {
    this._disposed = true;
    this.clearCraterHazards();
    this.entityManager.clear();
    this._pool.length = 0;
    this._hazards.length = 0;
    this._panicBursts.length = 0;
    this._activeCount = 0;
    this._panickedCount = 0;
  }
}
