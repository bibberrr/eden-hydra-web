/**
 * EDEN // HYDRA — Destroy Mode Arsenal Controller
 * Manages the 8-weapon dual-loadout arsenal, cooldowns, radial weapon wheel (R),
 * compact destruction counter pill, stats, and morphing 3D exosuit arm-cannon.
 * Safe to import and run headless in Node.js (DOM calls are guarded).
 */

export const ARSENAL_WEAPONS = Object.freeze([
  Object.freeze({
    id: 'chainsaw',
    slot: 0,
    name: 'Chainsaw Ripper',
    shortName: 'Ripper',
    icon: '🪚',
    color: 0xff3b30,
    cssColor: '#ff3b30',
    primaryName: 'Rapid Slash',
    altName: 'Gravity Slam',
    primaryCooldown: 0.11,
    altCooldown: 0.9,
    holdPrimary: true,
    holdAlt: false,
    primaryAudio: 'chainsaw_slash',
    altAudio: 'gravity_slam',
    barrelStyle: 'blade',
    summary: 'Hold for rapid Voronoi slicing · Alt for AoE gravity hammer slam.',
  }),
  Object.freeze({
    id: 'shotgun',
    slot: 1,
    name: 'Auto-Shotgun',
    shortName: 'Shotgun',
    icon: '💥',
    color: 0xff9500,
    cssColor: '#ff9500',
    primaryName: '8-Pellet Spread',
    altName: "Dragon's Breath",
    primaryCooldown: 0.42,
    altCooldown: 0.65,
    holdPrimary: true,
    holdAlt: false,
    primaryAudio: 'shotgun',
    altAudio: 'dragons_breath',
    barrelStyle: 'twin',
    summary: '8-pellet spread · Alt fires incendiary dragon-breath cone.',
  }),
  Object.freeze({
    id: 'minigun',
    slot: 2,
    name: 'Rotary Minigun',
    shortName: 'Minigun',
    icon: '⚡',
    color: 0xffcc00,
    cssColor: '#ffcc00',
    primaryName: 'Rapid Tracer',
    altName: 'Explosive Overdrive',
    primaryCooldown: 0.065,
    altCooldown: 0.14,
    holdPrimary: true,
    holdAlt: true,
    primaryAudio: 'minigun_shot',
    altAudio: 'rocket_explode',
    barrelStyle: 'rotary',
    summary: 'Hold for tracer hail · Alt fires explosive overdrive rounds.',
  }),
  Object.freeze({
    id: 'railgun',
    slot: 3,
    name: 'Hyper Railgun',
    shortName: 'Railgun',
    icon: '⌁',
    color: 0x38e8ff,
    cssColor: '#38e8ff',
    primaryName: 'Piercing Beam',
    altName: 'Overcharge Crater',
    primaryCooldown: 0.65,
    altCooldown: 1.3,
    holdPrimary: false,
    holdAlt: false,
    primaryAudio: 'railgun',
    altAudio: 'railgun_overcharge',
    barrelStyle: 'fork',
    summary: 'Instant piercing rail beam · Alt blasts wide overcharge crater.',
  }),
  Object.freeze({
    id: 'rocket',
    slot: 4,
    name: 'Rocket Launcher',
    shortName: 'Rocket',
    icon: '🚀',
    color: 0xff5f2e,
    cssColor: '#ff5f2e',
    primaryName: 'Crater Rocket',
    altName: '6× Cluster Mortar',
    primaryCooldown: 0.7,
    altCooldown: 1.3,
    holdPrimary: false,
    holdAlt: false,
    primaryAudio: 'rocket_fire',
    altAudio: 'cluster_bomb',
    barrelStyle: 'mortar',
    summary: 'Heavy crater rocket · Alt launches 6 sub-munition cluster mortar.',
  }),
  Object.freeze({
    id: 'flamethrower',
    slot: 5,
    name: 'Napalm Flamethrower',
    shortName: 'Napalm',
    icon: '🔥',
    color: 0xff6b1a,
    cssColor: '#ff6b1a',
    primaryName: 'Flame Cone',
    altName: 'Napalm Bomb',
    primaryCooldown: 0.07,
    altCooldown: 0.9,
    holdPrimary: true,
    holdAlt: false,
    primaryAudio: 'flamethrower',
    altAudio: 'napalm_splash',
    barrelStyle: 'twin',
    summary: 'Continuous flame cone · Alt drops lingering napalm fire pool.',
  }),
  Object.freeze({
    id: 'plasma',
    slot: 6,
    name: 'Plasma Disintegrator',
    shortName: 'Plasma',
    icon: '◉',
    color: 0xb066ff,
    cssColor: '#b066ff',
    primaryName: 'Melt Beam',
    altName: 'Singularity Vortex',
    primaryCooldown: 0.08,
    altCooldown: 2.2,
    holdPrimary: true,
    holdAlt: false,
    primaryAudio: 'plasma_beam',
    altAudio: 'singularity_open',
    barrelStyle: 'fork',
    summary: 'Continuous melt beam · Alt deploys pulling black-hole vortex.',
  }),
  Object.freeze({
    id: 'nuke',
    slot: 7,
    name: 'Tactical Mini-Nuke',
    shortName: 'Mini-Nuke',
    icon: '☢',
    color: 0xffe066,
    cssColor: '#ffe066',
    primaryName: 'Mushroom Nuke',
    altName: 'Orbital Ion-Beam',
    primaryCooldown: 3.5,
    altCooldown: 5.0,
    holdPrimary: false,
    holdAlt: false,
    primaryAudio: 'nuke_launch',
    altAudio: 'orbital_lock',
    barrelStyle: 'mortar',
    summary: 'Mega-crater mushroom nuke · Alt calls orbital sky ion-beam.',
  }),
]);

function nowSec() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now() / 1000;
  }
  return Date.now() / 1000;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class DestroyArsenalController {
  constructor() {
    this.loadout = 'explorer';
    this.activeWeapon = 0;

    this._lastFirePrimary = new Float64Array(ARSENAL_WEAPONS.length).fill(-999);
    this._lastFireAlt = new Float64Array(ARSENAL_WEAPONS.length).fill(-999);
    this._cooldownEndSec = 0;

    this._stats = {
      kills: 0,
      destroyed: 0,
    };

    this._goreMode = 'brutal';
    this._radialOpen = false;
    this._recoil = 0;
    this._muzzleFlash = 0;
    this._barrelSpin = 0;
    this._armCannon = null;

    this._callbacks = {
      onLoadoutChange: null,
      onWeaponSelect: null,
      onRestoreWorld: null,
      onToggleGore: null,
    };

    this._els = {
      radial: null,
      counterPill: null,
      loadoutToggle: null,
      killsVal: null,
      destroyedVal: null,
      weaponBadge: null,
      cooldownFill: null,
      goreBtn: null,
      restoreBtn: null,
    };
    this._radialSegments = [];
    this._boundKeyDown = null;
    this._rafId = 0;
    this._mounted = false;
  }

  getWeapon(index = this.activeWeapon) {
    const idx = clamp(Math.floor(Number(index) || 0), 0, ARSENAL_WEAPONS.length - 1);
    return ARSENAL_WEAPONS[idx];
  }

  setLoadout(mode) {
    const next = mode === 'arsenal' ? 'arsenal' : 'explorer';
    const changed = next !== this.loadout;
    this.loadout = next;
    if (next !== 'arsenal') {
      if (this._radialOpen) this.closeRadial();
      this._stopCooldownLoop();
    } else if (this._hasActiveCooldown()) {
      this._startCooldownLoop();
    }
    this._syncUI();
    if (changed && typeof this._callbacks.onLoadoutChange === 'function') {
      this._callbacks.onLoadoutChange(next);
    }
    return this.loadout;
  }

  toggleLoadout() {
    return this.setLoadout(this.loadout === 'arsenal' ? 'explorer' : 'arsenal');
  }

  selectWeapon(index) {
    const idx = clamp(Math.floor(Number(index) || 0), 0, ARSENAL_WEAPONS.length - 1);
    const changed = idx !== this.activeWeapon;
    this.activeWeapon = idx;
    const weapon = ARSENAL_WEAPONS[idx];
    this._syncUI();
    if (this.loadout === 'arsenal' && this._hasActiveCooldown()) {
      this._startCooldownLoop();
    }
    if (changed || this._radialOpen) {
      if (typeof this._callbacks.onWeaponSelect === 'function') {
        this._callbacks.onWeaponSelect(idx, weapon);
      }
    }
    return weapon;
  }

  getCooldownRemaining(index = this.activeWeapon, alt = false) {
    const idx = clamp(Math.floor(Number(index) || 0), 0, ARSENAL_WEAPONS.length - 1);
    const weapon = ARSENAL_WEAPONS[idx];
    const cd = alt ? weapon.altCooldown : weapon.primaryCooldown;
    const last = alt ? this._lastFireAlt[idx] : this._lastFirePrimary[idx];
    const elapsed = nowSec() - last;
    return Math.max(0, cd - elapsed);
  }

  getCooldownFraction(index = this.activeWeapon, alt = false) {
    const idx = clamp(Math.floor(Number(index) || 0), 0, ARSENAL_WEAPONS.length - 1);
    const weapon = ARSENAL_WEAPONS[idx];
    const cd = alt ? weapon.altCooldown : weapon.primaryCooldown;
    if (cd <= 0) return 0;
    return clamp(this.getCooldownRemaining(idx, alt) / cd, 0, 1);
  }

  _hasActiveCooldown(now = nowSec()) {
    return now < this._cooldownEndSec - 0.0005;
  }

  _noteCooldown(index, alt, now = nowSec()) {
    const weapon = ARSENAL_WEAPONS[index];
    const cd = alt ? weapon.altCooldown : weapon.primaryCooldown;
    const end = now + Math.max(0, cd);
    if (end > this._cooldownEndSec) this._cooldownEndSec = end;
  }

  recordFire(index = this.activeWeapon, alt = false) {
    const idx = clamp(Math.floor(Number(index) || 0), 0, ARSENAL_WEAPONS.length - 1);
    const isAlt = Boolean(alt);
    const t = nowSec();
    if (isAlt) this._lastFireAlt[idx] = t;
    else this._lastFirePrimary[idx] = t;
    this._noteCooldown(idx, isAlt, t);
    this._recoil = Math.min(1.4, this._recoil + (isAlt ? 1.0 : 0.65));
    this._muzzleFlash = 1.0;
    this._syncCooldownBar();
    if (this.loadout === 'arsenal' && this._hasActiveCooldown(t)) {
      this._startCooldownLoop();
    }
    return this.getCooldownRemaining(idx, isAlt);
  }

  tryFire(alt = false, fireHandler = null) {
    const idx = this.activeWeapon;
    const weapon = ARSENAL_WEAPONS[idx];
    const isAlt = Boolean(alt);
    const cooldown = isAlt ? weapon.altCooldown : weapon.primaryCooldown;
    const remaining = this.getCooldownRemaining(idx, isAlt);

    if (remaining > 0.0001) {
      return {
        fired: false,
        index: idx,
        weapon,
        alt: isAlt,
        remaining,
        cooldown,
      };
    }

    const t = nowSec();
    if (isAlt) this._lastFireAlt[idx] = t;
    else this._lastFirePrimary[idx] = t;
    this._noteCooldown(idx, isAlt, t);

    this._recoil = Math.min(1.4, this._recoil + (isAlt ? 1.0 : 0.65));
    this._muzzleFlash = 1.0;

    if (typeof fireHandler === 'function') {
      fireHandler({
        index: idx,
        weapon,
        alt: isAlt,
        cooldown,
      });
    }

    this._syncCooldownBar();
    if (this.loadout === 'arsenal' && this._hasActiveCooldown(t)) {
      this._startCooldownLoop();
    }
    return {
      fired: true,
      index: idx,
      weapon,
      alt: isAlt,
      remaining: cooldown,
      cooldown,
    };
  }

  recordKill(n = 1) {
    const add = Number(n);
    if (Number.isFinite(add) && add > 0) {
      this._stats.kills += Math.round(add);
      this._syncStatsUI();
    }
    return this._stats.kills;
  }

  recordDestroyed(n = 1) {
    const add = Number(n);
    if (Number.isFinite(add) && add > 0) {
      this._stats.destroyed += Math.round(add);
      this._syncStatsUI();
    }
    return this._stats.destroyed;
  }

  getStats() {
    return {
      kills: this._stats.kills,
      destroyed: this._stats.destroyed,
    };
  }

  resetStats() {
    this._stats.kills = 0;
    this._stats.destroyed = 0;
    this._syncStatsUI();
    return this.getStats();
  }

  setGoreModeLabel(mode) {
    this._goreMode = mode === 'stylized' || mode === 'off' ? mode : 'brutal';
    this._syncStatsUI();
  }

  openRadial() {
    this._radialOpen = true;
    if (this._els.radial) {
      this._els.radial.classList.add('is-open');
      this._els.radial.setAttribute('aria-hidden', 'false');
    }
    this._syncRadialHighlight();
  }

  closeRadial() {
    this._radialOpen = false;
    if (this._els.radial) {
      this._els.radial.classList.remove('is-open');
      this._els.radial.setAttribute('aria-hidden', 'true');
    }
  }

  toggleRadial() {
    if (this._radialOpen) this.closeRadial();
    else this.openRadial();
    return this._radialOpen;
  }

  isRadialOpen() {
    return this._radialOpen;
  }

  /**
   * Builds a lightweight WebGPU/WebGL2-safe morphing 3D Exosuit Arm-Cannon.
   * @param {typeof import('three')} THREE_NS
   */
  createMorphArmCannon(THREE_NS) {
    if (!THREE_NS) return null;
    const T = THREE_NS;
    const group = new T.Group();
    group.name = 'destroy-arm-cannon';

    const chassisMat = new T.MeshStandardMaterial({
      color: 0x1a2029,
      roughness: 0.36,
      metalness: 0.78,
    });
    const trimMat = new T.MeshStandardMaterial({
      color: 0x3b4452,
      roughness: 0.28,
      metalness: 0.86,
    });
    const coreMat = new T.MeshBasicMaterial({
      color: ARSENAL_WEAPONS[0].color,
    });
    const flashMat = new T.MeshBasicMaterial({
      color: 0xfff0b3,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });

    // Armored forearm housing
    const chassis = new T.Mesh(new T.BoxGeometry(0.18, 0.16, 0.44), chassisMat);
    chassis.position.set(0, -0.01, -0.18);
    group.add(chassis);

    const guardTop = new T.Mesh(new T.BoxGeometry(0.21, 0.04, 0.34), trimMat);
    guardTop.position.set(0, 0.085, -0.17);
    group.add(guardTop);

    // Side heat-sink fins
    const finGeo = new T.BoxGeometry(0.025, 0.11, 0.28);
    const finL = new T.Mesh(finGeo, trimMat);
    finL.position.set(-0.105, -0.01, -0.18);
    const finR = new T.Mesh(finGeo, trimMat);
    finR.position.set(0.105, -0.01, -0.18);
    group.add(finL, finR);

    // Glowing emissive energy core ring
    const coreRing = new T.Mesh(new T.TorusGeometry(0.068, 0.016, 8, 20), coreMat);
    coreRing.position.set(0, 0.01, -0.32);
    group.add(coreRing);

    // Barrel sub-assemblies
    const barrelsRoot = new T.Group();
    barrelsRoot.position.set(0, 0.01, -0.38);
    group.add(barrelsRoot);

    // 1. Blade (Chainsaw Ripper)
    const bladeGroup = new T.Group();
    const bladeBar = new T.Mesh(new T.BoxGeometry(0.032, 0.09, 0.48), trimMat);
    bladeBar.position.set(0, 0, -0.22);
    const sawDisc = new T.Mesh(new T.TorusGeometry(0.11, 0.022, 6, 12), coreMat);
    sawDisc.rotation.y = Math.PI * 0.5;
    sawDisc.position.set(0, 0, -0.38);
    bladeGroup.add(bladeBar, sawDisc);
    barrelsRoot.add(bladeGroup);

    // 2. Twin barrel (Shotgun / Flamethrower)
    const twinGroup = new T.Group();
    const cylGeo = new T.CylinderGeometry(0.032, 0.036, 0.42, 10);
    cylGeo.rotateX(Math.PI * 0.5);
    const twinL = new T.Mesh(cylGeo, trimMat);
    twinL.position.set(-0.045, 0, -0.18);
    const twinR = new T.Mesh(cylGeo, trimMat);
    twinR.position.set(0.045, 0, -0.18);
    const shotgunRib = new T.Mesh(new T.BoxGeometry(0.125, 0.024, 0.24), chassisMat);
    shotgunRib.position.set(0, 0.036, -0.2);
    const flamePilot = new T.Mesh(new T.TorusGeometry(0.048, 0.012, 8, 16), coreMat);
    flamePilot.position.set(0, -0.015, -0.39);
    const flameTank = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 0.24, 8).rotateX(Math.PI * 0.5), coreMat);
    flameTank.position.set(0, -0.068, -0.22);
    twinGroup.add(twinL, twinR, shotgunRib, flamePilot, flameTank);
    barrelsRoot.add(twinGroup);

    // 3. Rotary cluster (Minigun)
    const rotaryGroup = new T.Group();
    const rotGeo = new T.CylinderGeometry(0.018, 0.018, 0.5, 8);
    rotGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new T.Mesh(rotGeo, trimMat);
      b.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.22);
      rotaryGroup.add(b);
    }
    const rotClamp = new T.Mesh(new T.TorusGeometry(0.06, 0.012, 8, 16), coreMat);
    rotClamp.position.set(0, 0, -0.4);
    rotaryGroup.add(rotClamp);
    barrelsRoot.add(rotaryGroup);

    // 4. Fork rails (Railgun / Plasma)
    const forkGroup = new T.Group();
    const railGeo = new T.BoxGeometry(0.028, 0.032, 0.56);
    const railTop = new T.Mesh(railGeo, trimMat);
    railTop.position.set(0, 0.048, -0.26);
    const railBot = new T.Mesh(railGeo, trimMat);
    railBot.position.set(0, -0.048, -0.26);
    const railCore = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.5, 8).rotateX(Math.PI * 0.5), coreMat);
    railCore.position.set(0, 0, -0.25);
    const railFinGeo = new T.BoxGeometry(0.11, 0.012, 0.14);
    const railFinA = new T.Mesh(railFinGeo, coreMat);
    railFinA.position.set(0, 0, -0.2);
    const railFinB = new T.Mesh(railFinGeo, coreMat);
    railFinB.position.set(0, 0, -0.42);
    const plasmaHaloGeo = new T.TorusGeometry(0.072, 0.01, 8, 18);
    const plasmaHaloA = new T.Mesh(plasmaHaloGeo, coreMat);
    plasmaHaloA.position.set(0, 0, -0.18);
    const plasmaHaloB = new T.Mesh(plasmaHaloGeo, coreMat);
    plasmaHaloB.position.set(0, 0, -0.36);
    forkGroup.add(railTop, railBot, railCore, railFinA, railFinB, plasmaHaloA, plasmaHaloB);
    barrelsRoot.add(forkGroup);

    // 5. Wide mortar tube (Rocket / Mini-Nuke)
    const mortarGroup = new T.Group();
    const tube = new T.Mesh(
      new T.CylinderGeometry(0.095, 0.088, 0.44, 14).rotateX(Math.PI * 0.5),
      trimMat,
    );
    tube.position.set(0, 0.01, -0.18);
    const mouthGlow = new T.Mesh(new T.TorusGeometry(0.092, 0.016, 8, 16), coreMat);
    mouthGlow.position.set(0, 0.01, -0.4);
    const nukeCollar = new T.Mesh(new T.TorusGeometry(0.112, 0.018, 8, 18), coreMat);
    nukeCollar.position.set(0, 0.01, -0.14);
    const nukeShroud = new T.Mesh(
      new T.CylinderGeometry(0.118, 0.098, 0.14, 14).rotateX(Math.PI * 0.5),
      chassisMat,
    );
    nukeShroud.position.set(0, 0.01, -0.35);
    mortarGroup.add(tube, mouthGlow, nukeCollar, nukeShroud);
    barrelsRoot.add(mortarGroup);

    // Muzzle flash node
    const muzzleFlash = new T.Mesh(new T.OctahedronGeometry(0.11, 0), flashMat);
    muzzleFlash.position.set(0, 0.01, -0.92);
    muzzleFlash.scale.setScalar(0.001);
    group.add(muzzleFlash);

    const barrelGroups = {
      blade: bladeGroup,
      twin: twinGroup,
      rotary: rotaryGroup,
      fork: forkGroup,
      mortar: mortarGroup,
    };
    const barrelGroupEntries = [
      ['blade', bladeGroup],
      ['twin', twinGroup],
      ['rotary', rotaryGroup],
      ['fork', forkGroup],
      ['mortar', mortarGroup],
    ];
    for (let i = 0; i < barrelGroupEntries.length; i++) {
      const [style, grp] = barrelGroupEntries[i];
      const active = style === ARSENAL_WEAPONS[0].barrelStyle;
      grp.scale.setScalar(active ? 1 : 0.001);
      grp.visible = active;
    }

    const weaponAccents = [
      { id: 'shotgun', nodes: [shotgunRib] },
      { id: 'flamethrower', nodes: [flamePilot, flameTank] },
      { id: 'railgun', nodes: [railFinA, railFinB] },
      { id: 'plasma', nodes: [plasmaHaloA, plasmaHaloB] },
      { id: 'nuke', nodes: [nukeCollar, nukeShroud] },
    ];
    for (let i = 0; i < weaponAccents.length; i++) {
      const nodes = weaponAccents[i].nodes;
      for (let j = 0; j < nodes.length; j++) nodes[j].visible = false;
    }

    group.userData = {
      chassis,
      coreRing,
      coreMat,
      chassisMat,
      trimMat,
      muzzleFlash,
      flashMat,
      barrelsRoot,
      sawDisc,
      barrelGroups,
      barrelGroupEntries,
      weaponAccents,
      plasmaHalos: [plasmaHaloA, plasmaHaloB],
      nukeCollar,
      baseZ: null,
      currentColor: new T.Color(ARSENAL_WEAPONS[0].color),
      targetColor: new T.Color(ARSENAL_WEAPONS[0].color),
      whiteColor: new T.Color(0xffffff),
      altHex: 0xff4d6d,
      lastAccentId: '',
    };

    this._armCannon = group;
    return group;
  }

  /**
   * Disposes all unique geometries & materials owned by the morphing arm-cannon.
   */
  disposeMorphArmCannon(cannon = this._armCannon) {
    if (!cannon) return;
    if (cannon.parent && typeof cannon.parent.remove === 'function') {
      cannon.parent.remove(cannon);
    }
    const geoms = new Set();
    const mats = new Set();
    if (typeof cannon.traverse === 'function') {
      cannon.traverse((child) => {
        if (child.geometry) geoms.add(child.geometry);
        if (child.material) {
          if (Array.isArray(child.material)) {
            for (let i = 0; i < child.material.length; i++) {
              if (child.material[i]) mats.add(child.material[i]);
            }
          } else {
            mats.add(child.material);
          }
        }
      });
    }
    for (const g of geoms) {
      if (g && typeof g.dispose === 'function') g.dispose();
    }
    for (const m of mats) {
      if (m && typeof m.dispose === 'function') m.dispose();
    }
    if (cannon === this._armCannon) {
      this._armCannon = null;
    }
  }

  /**
   * Smoothly morphs the 3D arm-cannon for the active weapon, spin, recoil, and flash.
   * Zero per-frame heap allocations.
   */
  updateMorphArmCannon(dt, { weaponIndex = this.activeWeapon, firing = false, recoil = null, alt = false } = {}) {
    const cannon = this._armCannon;
    if (!cannon || !cannon.userData) return;

    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.1);
    const weapon = this.getWeapon(weaponIndex);
    const ud = cannon.userData;

    if (ud.baseZ === null) {
      ud.baseZ = cannon.position.z || 0;
    }

    // Color lerp
    ud.targetColor.setHex(alt ? ud.altHex : weapon.color);
    ud.currentColor.lerp(ud.targetColor, Math.min(1, step * 12));
    ud.coreMat.color.copy(ud.currentColor);

    // Toggle weapon-specific sub-silhouettes only when weapon changes
    if (ud.lastAccentId !== weapon.id && ud.weaponAccents) {
      ud.lastAccentId = weapon.id;
      for (let i = 0; i < ud.weaponAccents.length; i++) {
        const acc = ud.weaponAccents[i];
        const show = acc.id === weapon.id;
        const nodes = acc.nodes;
        for (let j = 0; j < nodes.length; j++) {
          nodes[j].visible = show;
        }
      }
    }

    // Smooth barrel morph by style (precomputed entry array, zero alloc)
    const targetStyle = weapon.barrelStyle;
    const lerpRate = Math.min(1, step * 14);
    const entries = ud.barrelGroupEntries;
    if (entries) {
      for (let i = 0; i < entries.length; i++) {
        const style = entries[i][0];
        const grp = entries[i][1];
        const targetScale = style === targetStyle ? 1 : 0.001;
        const s = grp.scale.x + (targetScale - grp.scale.x) * lerpRate;
        const clamped = s < 0.001 ? 0.001 : s;
        grp.scale.setScalar(clamped);
        grp.visible = clamped > 0.03;
      }
    }

    // Subtle silhouette length/width differentiation across paired weapon styles
    let targetLen = 1;
    let targetWid = 1;
    if (weapon.id === 'railgun') targetLen = 1.16;
    else if (weapon.id === 'plasma') { targetLen = 0.94; targetWid = 1.08; }
    else if (weapon.id === 'flamethrower') { targetLen = 0.92; targetWid = 1.06; }
    else if (weapon.id === 'nuke') { targetLen = 1.06; targetWid = 1.16; }
    const bs = ud.barrelsRoot.scale;
    bs.x += (targetWid - bs.x) * lerpRate;
    bs.y += (targetWid - bs.y) * lerpRate;
    bs.z += (targetLen - bs.z) * lerpRate;

    // Spin rotary barrel, chainsaw disc & accent coils
    const targetSpin = firing ? (weapon.id === 'chainsaw' ? 28 : 22) : weapon.id === 'chainsaw' ? 3.2 : 0.6;
    this._barrelSpin += (targetSpin - this._barrelSpin) * Math.min(1, step * 10);
    ud.barrelGroups.rotary.rotation.z += this._barrelSpin * step;
    ud.sawDisc.rotation.x += this._barrelSpin * 1.4 * step;
    ud.coreRing.rotation.z += (firing ? 9 : 1.5) * step;
    if (ud.plasmaHalos && weapon.id === 'plasma') {
      ud.plasmaHalos[0].rotation.z += (firing ? 11 : 2.6) * step;
      ud.plasmaHalos[1].rotation.z -= (firing ? 13 : 3.1) * step;
    }
    if (ud.nukeCollar && weapon.id === 'nuke') {
      ud.nukeCollar.rotation.z += (firing ? 8 : 1.8) * step;
    }

    // Recoil kickback (preserves resting baseZ placement)
    this._recoil = Math.max(0, this._recoil - step * 4.5);
    const kick = recoil !== null && Number.isFinite(recoil) ? recoil : this._recoil;
    cannon.position.z = ud.baseZ + kick * 0.085;
    cannon.rotation.x = kick * 0.07;

    // Muzzle flash
    this._muzzleFlash = Math.max(0, this._muzzleFlash - step * 14);
    const flashAmt = firing ? Math.max(this._muzzleFlash, 0.72) : this._muzzleFlash;
    ud.flashMat.color.copy(ud.currentColor).lerp(ud.whiteColor, 0.45);
    ud.flashMat.opacity = clamp(flashAmt, 0, 1);
    ud.muzzleFlash.scale.setScalar(Math.max(0.001, flashAmt * (alt ? 1.55 : 1.05)));
    ud.muzzleFlash.rotation.z += step * 25;
  }

  /**
   * Mounts radial weapon wheel, destruction counter pill, and loadout toggle.
   */
  mount({ onLoadoutChange, onWeaponSelect, onRestoreWorld, onToggleGore } = {}) {
    this._callbacks.onLoadoutChange = typeof onLoadoutChange === 'function' ? onLoadoutChange : null;
    this._callbacks.onWeaponSelect = typeof onWeaponSelect === 'function' ? onWeaponSelect : null;
    this._callbacks.onRestoreWorld = typeof onRestoreWorld === 'function' ? onRestoreWorld : null;
    this._callbacks.onToggleGore = typeof onToggleGore === 'function' ? onToggleGore : null;

    if (typeof document === 'undefined' || this._mounted) return this;
    this._mounted = true;

    this._buildRadialDOM();
    this._buildCounterPillDOM();

    this._boundKeyDown = (e) => {
      if (this.loadout !== 'arsenal') return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

      if (e.code === 'Escape' && this._radialOpen) {
        this.closeRadial();
        return;
      }
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey) {
        this.toggleRadial();
        return;
      }
      if (this._radialOpen && e.key >= '1' && e.key <= '8') {
        this.selectWeapon(Number(e.key) - 1);
        this.closeRadial();
      }
    };
    window.addEventListener('keydown', this._boundKeyDown);

    this._syncUI();
    this._startCooldownLoop();
    return this;
  }

  _buildRadialDOM() {
    const existing = document.getElementById('destroy-radial');
    if (existing) existing.remove();

    const radial = document.createElement('div');
    radial.id = 'destroy-radial';
    radial.className = 'destroy-radial';
    radial.setAttribute('role', 'dialog');
    radial.setAttribute('aria-label', 'Arsenal Weapon Wheel');
    radial.setAttribute('aria-hidden', 'true');

    const backdrop = document.createElement('div');
    backdrop.className = 'destroy-radial-backdrop';
    backdrop.addEventListener('click', () => this.closeRadial());
    radial.appendChild(backdrop);

    const ring = document.createElement('div');
    ring.className = 'destroy-radial-ring';

    const center = document.createElement('div');
    center.className = 'destroy-radial-center';
    center.innerHTML = `<div class="dr-center-icon" id="dr-center-icon"></div><div class="dr-center-name" id="dr-center-name"></div><div class="dr-center-sub" id="dr-center-sub"></div>`;
    ring.appendChild(center);

    this._radialSegments = [];
    const total = ARSENAL_WEAPONS.length;
    for (let i = 0; i < total; i++) {
      const w = ARSENAL_WEAPONS[i];
      const angleDeg = -90 + (i / total) * 360;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'destroy-radial-seg';
      btn.style.setProperty('--seg-angle', `${angleDeg}deg`);
      btn.style.setProperty('--seg-color', w.cssColor);
      btn.setAttribute('data-weapon-idx', String(i));
      btn.setAttribute('aria-label', `${i + 1} · ${w.name}`);
      btn.innerHTML = `
        <span class="dr-seg-key">${i + 1}</span>
        <span class="dr-seg-icon" aria-hidden="true">${w.icon}</span>
        <span class="dr-seg-label">${w.shortName}</span>
      `;
      btn.addEventListener('pointerenter', () => this._previewRadialWeapon(w));
      btn.addEventListener('focus', () => this._previewRadialWeapon(w));
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectWeapon(i);
        this.closeRadial();
      });
      ring.appendChild(btn);
      this._radialSegments.push(btn);
    }

    radial.appendChild(ring);
    document.body.appendChild(radial);
    this._els.radial = radial;
    this._previewRadialWeapon(this.getWeapon(this.activeWeapon));
  }

  _previewRadialWeapon(weapon) {
    if (!this._els.radial || !weapon) return;
    const iconEl = this._els.radial.querySelector('#dr-center-icon');
    const nameEl = this._els.radial.querySelector('#dr-center-name');
    const subEl = this._els.radial.querySelector('#dr-center-sub');
    if (iconEl) iconEl.textContent = weapon.icon;
    if (nameEl) {
      nameEl.textContent = weapon.name;
      nameEl.style.color = weapon.cssColor;
    }
    if (subEl) subEl.textContent = `${weapon.primaryName} · Alt: ${weapon.altName}`;
  }

  _buildCounterPillDOM() {
    const existing = document.getElementById('destroy-counter-pill');
    if (existing) existing.remove();

    const pill = document.createElement('div');
    pill.id = 'destroy-counter-pill';
    pill.className = 'destroy-counter-pill';
    pill.setAttribute('aria-label', 'Destruction Telemetry');

    const loadoutBtn = document.createElement('button');
    loadoutBtn.type = 'button';
    loadoutBtn.className = 'destroy-loadout-toggle';
    loadoutBtn.title = 'Switch Explorer ↔ Arsenal Loadout';
    loadoutBtn.addEventListener('click', () => this.toggleLoadout());

    const statsWrap = document.createElement('div');
    statsWrap.className = 'destroy-stats-wrap';
    statsWrap.innerHTML = `
      <span class="destroy-stat"><span class="ds-lbl">Kills</span><span class="ds-val mono-num" id="dc-kills">0</span></span>
      <span class="destroy-sep" aria-hidden="true"></span>
      <span class="destroy-stat"><span class="ds-lbl">Gesloopt</span><span class="ds-val mono-num" id="dc-destroyed">0</span></span>
    `;

    const weaponBadge = document.createElement('button');
    weaponBadge.type = 'button';
    weaponBadge.className = 'destroy-weapon-badge';
    weaponBadge.title = 'Open Radial Weapon Wheel (R)';
    weaponBadge.addEventListener('click', () => {
      if (this.loadout !== 'arsenal') this.setLoadout('arsenal');
      this.toggleRadial();
    });

    const cooldownBar = document.createElement('div');
    cooldownBar.className = 'destroy-cooldown-bar';
    const cooldownFill = document.createElement('div');
    cooldownFill.className = 'destroy-cooldown-fill';
    cooldownBar.appendChild(cooldownFill);

    const goreBtn = document.createElement('button');
    goreBtn.type = 'button';
    goreBtn.className = 'destroy-mini-btn';
    goreBtn.title = 'Cycle Gore Mode (Brutal / Stylized / Off)';
    goreBtn.addEventListener('click', () => {
      const order = ['brutal', 'stylized', 'off'];
      const next = order[(order.indexOf(this._goreMode) + 1) % order.length];
      this._goreMode = next;
      this._syncStatsUI();
      if (typeof this._callbacks.onToggleGore === 'function') {
        this._callbacks.onToggleGore(next);
      }
    });

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'destroy-mini-btn destroy-restore-btn';
    restoreBtn.textContent = '↺ Herstel';
    restoreBtn.title = 'Restore world terrain, structures & creatures';
    restoreBtn.addEventListener('click', () => {
      if (typeof this._callbacks.onRestoreWorld === 'function') {
        this._callbacks.onRestoreWorld();
      }
    });

    const weaponCol = document.createElement('div');
    weaponCol.className = 'destroy-weapon-col';
    weaponCol.appendChild(weaponBadge);
    weaponCol.appendChild(cooldownBar);

    pill.appendChild(loadoutBtn);
    pill.appendChild(statsWrap);
    pill.appendChild(weaponCol);
    pill.appendChild(goreBtn);
    pill.appendChild(restoreBtn);

    document.body.appendChild(pill);

    this._els.counterPill = pill;
    this._els.loadoutToggle = loadoutBtn;
    this._els.killsVal = pill.querySelector('#dc-kills');
    this._els.destroyedVal = pill.querySelector('#dc-destroyed');
    this._els.weaponBadge = weaponBadge;
    this._els.cooldownFill = cooldownFill;
    this._els.goreBtn = goreBtn;
    this._els.restoreBtn = restoreBtn;
  }

  _syncUI() {
    if (typeof document === 'undefined') return;
    const isArsenal = this.loadout === 'arsenal';
    const hotbar = document.getElementById('fps-hotbar');
    if (hotbar) hotbar.classList.toggle('is-arsenal', isArsenal);
    document.body.classList.toggle('destroy-arsenal-active', isArsenal);

    if (this._els.counterPill) {
      this._els.counterPill.classList.toggle('is-arsenal', isArsenal);
    }
    if (this._els.loadoutToggle) {
      this._els.loadoutToggle.textContent = isArsenal ? '⚔ Arsenal' : '✦ Explorer';
      this._els.loadoutToggle.setAttribute('aria-pressed', String(isArsenal));
    }

    const w = this.getWeapon(this.activeWeapon);
    if (this._els.weaponBadge) {
      this._els.weaponBadge.innerHTML = `<span aria-hidden="true">${w.icon}</span><span>${w.shortName}</span>`;
      this._els.weaponBadge.style.setProperty('--w-color', w.cssColor);
    }
    this._previewRadialWeapon(w);
    this._syncRadialHighlight();
    this._syncStatsUI();
    this._syncCooldownBar();
  }

  _syncStatsUI() {
    if (this._els.killsVal) this._els.killsVal.textContent = String(this._stats.kills);
    if (this._els.destroyedVal) this._els.destroyedVal.textContent = String(this._stats.destroyed);
    if (this._els.goreBtn) {
      const label = this._goreMode === 'brutal' ? '🩸 Brutal' : this._goreMode === 'stylized' ? '✨ Neon' : '○ Off';
      this._els.goreBtn.textContent = label;
    }
  }

  _syncRadialHighlight() {
    for (let i = 0; i < this._radialSegments.length; i++) {
      this._radialSegments[i].classList.toggle('is-active', i === this.activeWeapon);
    }
  }

  _syncCooldownBar() {
    const fill = this._els.cooldownFill;
    if (!fill) return;
    const pFrac = this.getCooldownFraction(this.activeWeapon, false);
    const aFrac = this.getCooldownFraction(this.activeWeapon, true);
    const frac = Math.max(pFrac, aFrac * 0.85);
    const ready = 1 - frac;
    fill.style.transform = `scaleX(${clamp(ready, 0, 1).toFixed(3)})`;
    fill.style.background = frac > 0.02 ? '#ff6b1a' : this.getWeapon(this.activeWeapon).cssColor;
  }

  _stopCooldownLoop() {
    if (this._rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(this._rafId);
    }
    this._rafId = 0;
  }

  _startCooldownLoop() {
    if (this._rafId) return;
    if (!this._mounted || this.loadout !== 'arsenal' || !this._hasActiveCooldown()) {
      this._syncCooldownBar();
      return;
    }
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    const tick = () => {
      if (!this._mounted || this.loadout !== 'arsenal') {
        this._rafId = 0;
        return;
      }
      this._syncCooldownBar();
      if (this._hasActiveCooldown()) {
        this._rafId = window.requestAnimationFrame(tick);
      } else {
        this._rafId = 0;
      }
    };
    this._rafId = window.requestAnimationFrame(tick);
  }

  dispose() {
    this._mounted = false;
    this._stopCooldownLoop();
    this.disposeMorphArmCannon();
    if (this._boundKeyDown && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._boundKeyDown);
      this._boundKeyDown = null;
    }
    if (typeof document !== 'undefined') {
      document.body.classList.remove('destroy-arsenal-active');
      const hotbar = document.getElementById('fps-hotbar');
      if (hotbar) hotbar.classList.remove('is-arsenal');
    }
    if (this._els.radial) {
      this._els.radial.remove();
      this._els.radial = null;
    }
    if (this._els.counterPill) {
      this._els.counterPill.remove();
      this._els.counterPill = null;
    }
    this._radialSegments = [];
  }
}
