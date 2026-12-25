/**
 * Mobile Touch FPS HUD + AI Portals FPS Quick Bar.
 *
 * - Virtual left thumbstick (independent pointerId, >82% radius = Sprint)
 * - Right-half drag-look zone (independent pointerId so move + aim work simultaneously)
 * - Right action cluster (>=48px touch targets, safe-area aware)
 * - Floating AI Portals FPS Quick Bar (shown on desktop AND mobile in Portals mode)
 */

const VISIBILITY_STORAGE_KEY = 'eden_mobile_hud_mode_v1';
const VALID_MODES = new Set(['auto', 'on', 'off']);
const JOYSTICK_DEADZONE = 0.18;
const JOYSTICK_SPRINT_THRESHOLD = 0.82;
const DOUBLE_TAP_MS = 320;
const BASE_LOOK_YAW = 0.0044;
const BASE_LOOK_PITCH = 0.0038;

function detectTouchQueryParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('touch') === '1';
  } catch {
    return false;
  }
}

function detectTouchCapable() {
  if (typeof window === 'undefined') return false;
  if (detectTouchQueryParam()) return true;
  try {
    if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  } catch {
    // ignore media query errors
  }
  return (navigator?.maxTouchPoints ?? 0) > 0;
}

function loadSavedVisibilityMode() {
  try {
    const stored = window.localStorage?.getItem(VISIBILITY_STORAGE_KEY);
    if (stored && VALID_MODES.has(stored)) return stored;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function vibrate(ms = 8) {
  try {
    navigator?.vibrate?.(ms);
  } catch {
    // ignore haptic errors
  }
}

export class MobileTouchFpsHud {
  constructor(options = {}) {
    this.pipeline = options.pipeline ?? null;
    this.modePanels = options.modePanels ?? null;
    this.toasts = options.toasts ?? null;
    this._isPortals =
      typeof options.isPortalsMode === 'function'
        ? !!options.isPortalsMode()
        : !!options.isPortalsMode;
    this._isPortalsModeFn =
      typeof options.isPortalsMode === 'function' ? options.isPortalsMode : null;
    this.onOpenGallery = options.onOpenGallery ?? null;
    this.onOpenPause = options.onOpenPause ?? null;
    this.onCycleVisor = options.onCycleVisor ?? null;
    this.onTogglePortalDial = options.onTogglePortalDial ?? null;
    this.onToggleVoxelDial = options.onToggleVoxelDial ?? null;
    this.onToggleArsenal = options.onToggleArsenal ?? null;
    this.onToggleWeaponWheel = options.onToggleWeaponWheel ?? null;
    this.onHoldPrimaryStart = options.onHoldPrimaryStart ?? null;
    this.onHoldPrimaryEnd = options.onHoldPrimaryEnd ?? null;
    this.onHoldAltStart = options.onHoldAltStart ?? null;
    this.onHoldAltEnd = options.onHoldAltEnd ?? null;
    this.onPopulateTargets = options.onPopulateTargets ?? null;
    this.onRestoreWorld = options.onRestoreWorld ?? null;

    this._visibilityMode = loadSavedVisibilityMode();
    this._visible = false;
    this._mounted = false;
    this._ac = null;
    this._syncTimerId = null;

    // Independent multi-touch pointer state
    this._joyPointerId = null;
    this._joyCenter = { x: 0, y: 0, radius: 56 };
    this._joySprinting = false;
    this._joyKeys = this._emptyKeys();

    this._lookPointerId = null;
    this._lookLast = { x: 0, y: 0 };

    // Hold-to-fire pointer state
    this._primaryHoldPointerId = null;
    this._primaryHoldActive = false;
    this._altHoldPointerId = null;
    this._altHoldActive = false;

    // Arsenal mode visual state
    this._arsenalActive = false;

    // Jump double-tap state
    this._lastJumpTapMs = 0;

    // DOM refs
    this._touchRoot = null;
    this._lookZone = null;
    this._joyBase = null;
    this._joyThumb = null;
    this._joySprintBadge = null;
    this._actionCluster = null;
    this._flyBtn = null;
    this._actBtn = null;
    this._altBtn = null;
    this._arsenalBtn = null;
    this._portalsBar = null;
    this._portalsRailFpsBtn = null;
    this._coarseMq = null;

    // Cached sync state to skip redundant DOM writes
    this._lastBarShown = null;
    this._lastWithTouch = null;
    this._lastFreeFly = null;
    this._lastLocMode = null;
  }

  _emptyKeys() {
    return {
      forward: false,
      back: false,
      backward: false,
      left: false,
      right: false,
      up: false,
      down: false,
      turbo: false,
      sprint: false,
      slow: false,
      jump: false,
      crouch: false,
    };
  }

  _resolveIsPortals() {
    if (this._isPortalsModeFn) {
      return !!this._isPortalsModeFn();
    }
    return this._isPortals;
  }

  _getActiveTarget() {
    const portalsMode = this._resolveIsPortals();
    if (portalsMode && this.pipeline?.portals) {
      return this.pipeline.portals;
    }
    if (this.pipeline?.planet) {
      return this.pipeline.planet;
    }
    return this.pipeline?.portals ?? null;
  }

  _getActiveSlot() {
    const portalsMode = this._resolveIsPortals();
    if (portalsMode && this.pipeline?.portals) {
      return this.pipeline.portals.getActiveSlot?.() ?? 0;
    }
    return this.pipeline?.planet?.fpsActiveSlot ?? 0;
  }

  _shouldShowTouchControls() {
    if (this._visibilityMode === 'on') return true;
    if (this._visibilityMode === 'off') return false;
    return detectTouchCapable();
  }

  mount() {
    if (this._mounted || typeof document === 'undefined') return this;
    this._mounted = true;
    this._ac = new AbortController();
    const signal = this._ac.signal;

    this._buildTouchHud();
    this._buildPortalsQuickBar();
    this._bindEvents(signal);

    // React when pointer media query changes (e.g., tablet keyboard detach / DevTools emulation)
    try {
      this._coarseMq = window.matchMedia?.('(pointer: coarse)') ?? null;
      this._coarseMq?.addEventListener?.('change', () => this._syncDom(), { signal });
    } catch {
      // ignore unsupported addEventListener on MediaQueryList
    }

    // Light periodic label sync for Rail/FPS toggle only while tab is visible and Portals bar/touch HUD is active
    this._syncTimerId = window.setInterval(() => {
      if (!this._mounted || document.hidden) return;
      const isPortals = this._resolveIsPortals();
      if (!isPortals && !this._visible && this._lastBarShown === false) return;
      this._syncPortalsBarState();
    }, 500);

    this._syncDom();
    return this;
  }

  dispose() {
    if (!this._mounted) return;
    this._mounted = false;

    this._clearStuckInputs();
    this._clearAllTargetsFlyKeys();

    if (this._syncTimerId !== null) {
      window.clearInterval(this._syncTimerId);
      this._syncTimerId = null;
    }

    this._ac?.abort();
    this._ac = null;

    this._touchRoot?.remove();
    this._portalsBar?.remove();

    this._touchRoot = null;
    this._lookZone = null;
    this._joyBase = null;
    this._joyThumb = null;
    this._joySprintBadge = null;
    this._actionCluster = null;
    this._flyBtn = null;
    this._actBtn = null;
    this._altBtn = null;
    this._arsenalBtn = null;
    this._portalsBar = null;
    this._portalsRailFpsBtn = null;
    this._coarseMq = null;
    this._lastBarShown = null;
    this._lastWithTouch = null;
    this._lastFreeFly = null;
    this._lastLocMode = null;
  }

  setMode({ visible, isPortals } = {}) {
    const prevPortals = this._lastResolvedPortals ?? this._resolveIsPortals();
    const prevVisible = this._visible;
    if (typeof visible === 'boolean') {
      this._visible = visible;
    }
    if (typeof isPortals === 'function') {
      this._isPortalsModeFn = isPortals;
      this._isPortals = !!isPortals();
    } else if (typeof isPortals === 'boolean') {
      this._isPortals = isPortals;
    }
    const nextPortals = this._resolveIsPortals();
    this._isPortals = nextPortals;
    this._lastResolvedPortals = nextPortals;
    if (prevPortals !== nextPortals || (prevVisible && !this._visible)) {
      // Prevent stuck movement keys or auto-fire when hopping worlds or hiding HUD
      this._clearStuckInputs();
      this._clearAllTargetsFlyKeys();
    }
    this._syncDom();
  }

  setArsenalActive(active) {
    const next = !!active;
    const changed = this._arsenalActive !== next;
    this._arsenalActive = next;
    if (changed) {
      // Ensure hold-to-fire ACT/ALT captures & firing state always release cleanly on loadout switch
      this._stopAllHolds();
    }
    this._touchRoot?.classList.toggle('is-arsenal-active', next);
    if (this._arsenalBtn) {
      this._arsenalBtn.classList.toggle('is-active', next);
      this._arsenalBtn.setAttribute('aria-pressed', String(next));
    }
    return next;
  }

  setVisibilityMode(mode) {
    const next = VALID_MODES.has(mode) ? mode : 'auto';
    this._visibilityMode = next;
    try {
      window.localStorage?.setItem(VISIBILITY_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (!this._shouldShowTouchControls()) {
      this._stopAllHolds();
      this._resetJoystick(false);
    }
    this._syncDom();
    return this._visibilityMode;
  }

  getVisibilityMode() {
    return this._visibilityMode;
  }

  _buildTouchHud() {
    const root = document.createElement('div');
    root.id = 'mobile-fps-hud';
    root.className = 'mobile-fps-hud hidden';
    root.setAttribute('aria-label', 'Touch FPS Controls');

    // Right-half drag-look zone (sits beneath action cluster buttons)
    const lookZone = document.createElement('div');
    lookZone.className = 'mobile-look-zone';
    lookZone.setAttribute('aria-hidden', 'true');
    root.appendChild(lookZone);

    // Left virtual joystick
    const joyWrap = document.createElement('div');
    joyWrap.className = 'mobile-joystick-wrap';
    joyWrap.innerHTML = `
      <div class="mobile-joystick" role="application" aria-label="Movement Joystick">
        <div class="mobile-joystick-ring" aria-hidden="true"></div>
        <div class="mobile-joystick-ticks" aria-hidden="true">
          <span></span><span></span><span></span><span></span>
        </div>
        <div class="mobile-joystick-thumb" aria-hidden="true"></div>
        <span class="mobile-joystick-sprint mono-num" aria-hidden="true">SPRINT</span>
      </div>
    `;
    root.appendChild(joyWrap);

    // Right action cluster (>=48px touch targets)
    const cluster = document.createElement('div');
    cluster.className = 'mobile-action-cluster';
    cluster.setAttribute('role', 'group');
    cluster.setAttribute('aria-label', 'FPS Touch Actions');
    cluster.innerHTML = `
      <div class="mobile-action-utility">
        <button type="button" class="m-btn m-btn-util mono-num" data-act="visor" title="Cycle Tactical Visor (X)" aria-label="Cycle Visor">VISOR</button>
        <button type="button" class="m-btn m-btn-util m-btn-q mono-num" data-act="portal-dial" title="Portal Gun Dial (Q)" aria-label="Portal Gun Dial">Q</button>
        <button type="button" class="m-btn m-btn-util m-btn-v mono-num" data-act="voxel-dial" title="Voxel Multi-Tool Dial (V)" aria-label="Voxel Tool Dial">V</button>
        <button type="button" class="m-btn m-btn-util mono-num" data-act="menu" title="Pause & Travel Menu (Tab)" aria-label="Open Menu">MENU</button>
      </div>
      <div class="mobile-action-main">
        <div class="mobile-action-combat">
          <button type="button" class="m-btn m-btn-arsenal mono-num" data-act="arsenal" title="Toggle Explorer / Destroy Arsenal" aria-label="Toggle Destroy Arsenal" aria-pressed="false">ARSENAL</button>
          <button type="button" class="m-btn m-btn-r mono-num" data-act="weapon-wheel" title="Weapon Wheel (R)" aria-label="Open Weapon Wheel">R</button>
        </div>
        <div class="mobile-action-primary-grid">
          <button type="button" class="m-btn m-btn-fly mono-num" data-act="fly" title="Toggle Walk / Fly (F)" aria-label="Toggle Walk or Fly">FLY</button>
          <button type="button" class="m-btn m-btn-alt mono-num" data-act="alt" title="Hold: Secondary Fire / Grapple / Voxel Erase" aria-label="Secondary Action">ALT</button>
          <button type="button" class="m-btn m-btn-jump mono-num" data-act="jump" title="Tap: Jump · Double-tap: Walk / Fly" aria-label="Jump or Toggle Fly">JUMP</button>
          <button type="button" class="m-btn m-btn-act mono-num" data-act="act" title="Hold: Primary Fire / Use Active Slot (1–8)" aria-label="Primary Action">ACT</button>
        </div>
      </div>
    `;
    root.appendChild(cluster);

    document.body.appendChild(root);

    this._touchRoot = root;
    this._lookZone = lookZone;
    this._joyBase = joyWrap.querySelector('.mobile-joystick');
    this._joyThumb = joyWrap.querySelector('.mobile-joystick-thumb');
    this._joySprintBadge = joyWrap.querySelector('.mobile-joystick-sprint');
    this._actionCluster = cluster;
    this._flyBtn = cluster.querySelector('[data-act="fly"]');
    this._actBtn = cluster.querySelector('[data-act="act"]');
    this._altBtn = cluster.querySelector('[data-act="alt"]');
    this._arsenalBtn = cluster.querySelector('[data-act="arsenal"]');
    this.setArsenalActive(this._arsenalActive);
  }

  _buildPortalsQuickBar() {
    const bar = document.createElement('nav');
    bar.id = 'portals-fps-bar';
    bar.className = 'portals-fps-bar hud-chrome hidden';
    bar.setAttribute('aria-label', 'AI Portals FPS Quick Controls');
    bar.innerHTML = `
      <button type="button" class="pfb-btn mono-num" data-pfb="next" title="Jump to next AI Portal world">
        <span class="pfb-ico" aria-hidden="true">⏭</span><span class="pfb-lbl">Next World</span>
      </button>
      <button type="button" class="pfb-btn mono-num" data-pfb="gallery" title="Browse 477 AI Portals &amp; Journeys (I)">
        <span class="pfb-ico" aria-hidden="true">◫</span><span class="pfb-lbl">Gallery (477)</span>
      </button>
      <button type="button" class="pfb-btn pfb-btn-eden mono-num" data-pfb="eden" title="Open &amp; travel through portal to Planet Eden">
        <span class="pfb-ico" aria-hidden="true">✦</span><span class="pfb-lbl">Portal → Eden</span>
      </button>
      <button type="button" class="pfb-btn pfb-btn-targets mono-num" data-pfb="targets" title="Spawn living targets and tribes in this AI Portal world">
        <span class="pfb-ico" aria-hidden="true">☠</span><span class="pfb-lbl">Targets</span>
      </button>
      <button type="button" class="pfb-btn pfb-btn-restore mono-num" data-pfb="restore" title="Restore world (reset destruction)">
        <span class="pfb-ico" aria-hidden="true">↺</span><span class="pfb-lbl">Restore</span>
      </button>
      <button type="button" class="pfb-btn pfb-btn-mode mono-num" data-pfb="rail-fps" title="Toggle between automatic Rail tour and free FPS mode">
        <span class="pfb-dot" aria-hidden="true"></span><span class="pfb-lbl">Rail / FPS</span>
      </button>
    `;
    document.body.appendChild(bar);

    this._portalsBar = bar;
    this._portalsRailFpsBtn = bar.querySelector('[data-pfb="rail-fps"]');
  }

  _bindEvents(signal) {
    // ── Left Virtual Joystick ──────────────────────────────────────────────
    const joy = this._joyBase;
    if (joy) {
      joy.addEventListener(
        'pointerdown',
        (ev) => {
          if (this._joyPointerId !== null) return;
          ev.preventDefault();
          ev.stopPropagation();
          this._joyPointerId = ev.pointerId;
          try {
            joy.setPointerCapture(ev.pointerId);
          } catch {
            // ignore capture errors
          }
          const rect = joy.getBoundingClientRect();
          this._joyCenter = {
            x: rect.left + rect.width * 0.5,
            y: rect.top + rect.height * 0.5,
            radius: Math.max(36, rect.width * 0.44),
          };
          joy.classList.add('is-active');
          this._updateJoystick(ev.clientX, ev.clientY);
        },
        { signal, passive: false },
      );

      joy.addEventListener(
        'pointermove',
        (ev) => {
          if (ev.pointerId !== this._joyPointerId) return;
          ev.preventDefault();
          this._updateJoystick(ev.clientX, ev.clientY);
        },
        { signal, passive: false },
      );

      const endJoy = (ev) => {
        if (ev.pointerId !== this._joyPointerId) return;
        this._resetJoystick();
      };
      joy.addEventListener('pointerup', endJoy, { signal });
      joy.addEventListener('pointercancel', endJoy, { signal });
      joy.addEventListener('lostpointercapture', endJoy, { signal });
    }

    // ── Right-Half Drag-Look Zone ──────────────────────────────────────────
    const look = this._lookZone;
    if (look) {
      look.addEventListener(
        'pointerdown',
        (ev) => {
          if (this._lookPointerId !== null) return;
          ev.preventDefault();
          this._lookPointerId = ev.pointerId;
          this._lookLast = { x: ev.clientX, y: ev.clientY };
          try {
            look.setPointerCapture(ev.pointerId);
          } catch {
            // ignore capture errors
          }
          look.classList.add('is-looking');
        },
        { signal, passive: false },
      );

      look.addEventListener(
        'pointermove',
        (ev) => {
          if (ev.pointerId !== this._lookPointerId) return;
          ev.preventDefault();
          const dx = ev.clientX - this._lookLast.x;
          const dy = ev.clientY - this._lookLast.y;
          this._lookLast = { x: ev.clientX, y: ev.clientY };
          if (dx === 0 && dy === 0) return;

          const sens = Number(this.pipeline?.getMouseSensitivity?.() ?? 1) || 1;
          const ySign = this.pipeline?.getInvertY?.() ? -1 : 1;
          const yaw = -dx * BASE_LOOK_YAW * sens;
          const pitch = -dy * BASE_LOOK_PITCH * sens * ySign;

          const target = this._getActiveTarget();
          target?.addFreeLookDelta?.(yaw, pitch);
        },
        { signal, passive: false },
      );

      const endLook = (ev) => {
        if (ev.pointerId !== this._lookPointerId) return;
        this._lookPointerId = null;
        look.classList.remove('is-looking');
      };
      look.addEventListener('pointerup', endLook, { signal });
      look.addEventListener('pointercancel', endLook, { signal });
      look.addEventListener('lostpointercapture', endLook, { signal });
    }

    // ── Right Action Cluster ───────────────────────────────────────────────
    this._actionCluster?.querySelectorAll('.m-btn').forEach((btn) => {
      const act = btn.dataset.act;
      const isHoldBtn = act === 'act' || act === 'alt';

      btn.addEventListener(
        'pointerdown',
        (ev) => {
          ev.preventDefault();
          ev.stopPropagation();

          if (act === 'act') {
            if (this._primaryHoldPointerId !== null) return;
            this._primaryHoldPointerId = ev.pointerId ?? -1;
            try {
              if (ev.pointerId !== undefined) btn.setPointerCapture?.(ev.pointerId);
            } catch {
              // ignore capture errors
            }
            btn.classList.add('is-pressed');
            vibrate(8);
            if (typeof this.onHoldPrimaryStart === 'function') {
              this._primaryHoldActive = true;
              this.onHoldPrimaryStart();
            } else {
              this._handleActionDown('act');
            }
            return;
          }

          if (act === 'alt') {
            if (this._altHoldPointerId !== null) return;
            this._altHoldPointerId = ev.pointerId ?? -1;
            try {
              if (ev.pointerId !== undefined) btn.setPointerCapture?.(ev.pointerId);
            } catch {
              // ignore capture errors
            }
            btn.classList.add('is-pressed');
            vibrate(8);
            if (typeof this.onHoldAltStart === 'function') {
              this._altHoldActive = true;
              this.onHoldAltStart();
            } else {
              this._handleActionDown('alt');
            }
            return;
          }

          btn.classList.add('is-pressed');
          vibrate(8);
          this._handleActionDown(act);
        },
        { signal, passive: false },
      );

      const release = (ev) => {
        if (act === 'act') {
          if (
            this._primaryHoldPointerId !== null &&
            ev?.pointerId !== undefined &&
            ev.pointerId !== this._primaryHoldPointerId
          ) {
            return;
          }
          this._stopPrimaryHold();
          return;
        }
        if (act === 'alt') {
          if (
            this._altHoldPointerId !== null &&
            ev?.pointerId !== undefined &&
            ev.pointerId !== this._altHoldPointerId
          ) {
            return;
          }
          this._stopAltHold();
          return;
        }
        btn.classList.remove('is-pressed');
        if (act === 'jump') {
          this._handleJumpRelease();
        }
      };
      btn.addEventListener('pointerup', release, { signal });
      btn.addEventListener('pointercancel', release, { signal });
      btn.addEventListener('pointerleave', release, { signal });
      if (isHoldBtn) {
        btn.addEventListener('lostpointercapture', release, { signal });
      }
    });

    // ── AI Portals FPS Quick Bar ───────────────────────────────────────────
    this._portalsBar?.querySelectorAll('.pfb-btn').forEach((btn) => {
      btn.addEventListener(
        'click',
        (ev) => {
          ev.stopPropagation();
          this._handlePortalsBarAction(btn.dataset.pfb);
        },
        { signal },
      );
    });

    // Prevent long-press context menus from swallowing pointerup during hold-to-fire on mobile
    this._touchRoot?.addEventListener(
      'contextmenu',
      (ev) => ev.preventDefault(),
      { signal },
    );

    // Clear stuck keys, captures, and holds when tab loses focus, hides, or unloads
    window.addEventListener('blur', () => this._clearStuckInputs(), { signal });
    window.addEventListener('pagehide', () => this._clearStuckInputs(), { signal });

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          this._clearStuckInputs();
        } else if (this._mounted) {
          this._syncPortalsBarState();
        }
      },
      { signal },
    );
  }

  _updateJoystick(clientX, clientY) {
    const { x, y, radius } = this._joyCenter;
    const rawDx = clientX - x;
    const rawDy = clientY - y;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, radius);
    const norm = dist > 0.001 ? clampedDist / radius : 0;
    const dirX = dist > 0.001 ? rawDx / dist : 0;
    const dirY = dist > 0.001 ? rawDy / dist : 0;

    const nx = dirX * norm;
    const ny = dirY * norm;

    if (this._joyThumb) {
      this._joyThumb.style.transform = `translate3d(${(dirX * clampedDist).toFixed(1)}px, ${(dirY * clampedDist).toFixed(1)}px, 0)`;
    }

    const sprinting = norm > JOYSTICK_SPRINT_THRESHOLD;
    if (sprinting !== this._joySprinting) {
      this._joySprinting = sprinting;
      this._joyBase?.classList.toggle('is-sprinting', sprinting);
      if (sprinting) vibrate(12);
    }

    const forward = ny < -JOYSTICK_DEADZONE;
    const back = ny > JOYSTICK_DEADZONE;
    const left = nx < -JOYSTICK_DEADZONE;
    const right = nx > JOYSTICK_DEADZONE;

    this._joyKeys.forward = forward;
    this._joyKeys.back = back;
    this._joyKeys.backward = back;
    this._joyKeys.left = left;
    this._joyKeys.right = right;
    this._joyKeys.turbo = sprinting;
    this._joyKeys.sprint = sprinting;

    this._pushFlyKeys();
  }

  _resetJoystick(preserveJump = true) {
    const pid = this._joyPointerId;
    this._joyPointerId = null;
    this._joySprinting = false;
    const keepJump = preserveJump && !!this._joyKeys.jump;
    const keepUp = preserveJump && !!this._joyKeys.up;
    this._joyKeys = this._emptyKeys();
    if (keepJump) this._joyKeys.jump = true;
    if (keepUp) this._joyKeys.up = true;
    this._joyBase?.classList.remove('is-active', 'is-sprinting');
    if (pid !== null && this._joyBase?.hasPointerCapture?.(pid)) {
      try {
        this._joyBase.releasePointerCapture(pid);
      } catch {
        // ignore release errors
      }
    }
    if (this._joyThumb) {
      this._joyThumb.style.transform = 'translate3d(0px, 0px, 0)';
    }
    if (keepJump || keepUp) {
      this._pushFlyKeys();
    } else {
      this._clearAllTargetsFlyKeys();
    }
  }

  _resetLook() {
    const pid = this._lookPointerId;
    this._lookPointerId = null;
    this._lookZone?.classList.remove('is-looking');
    if (pid !== null && this._lookZone?.hasPointerCapture?.(pid)) {
      try {
        this._lookZone.releasePointerCapture(pid);
      } catch {
        // ignore release errors
      }
    }
  }

  _clearStuckInputs() {
    this._stopAllHolds();
    this._resetJoystick(false);
    this._resetLook();
    this._actionCluster?.querySelectorAll('.m-btn.is-pressed').forEach((btn) => {
      btn.classList.remove('is-pressed');
    });
  }

  _pushFlyKeys() {
    const target = this._getActiveTarget();
    target?.setFlyKeys?.({ ...this._joyKeys });
  }

  _clearAllTargetsFlyKeys() {
    this.pipeline?.planet?.clearFlyKeys?.();
    this.pipeline?.portals?.clearFlyKeys?.();
  }

  _stopPrimaryHold() {
    const pid = this._primaryHoldPointerId;
    const wasActive = this._primaryHoldActive;
    this._primaryHoldPointerId = null;
    this._primaryHoldActive = false;
    this._actBtn?.classList.remove('is-pressed');
    if (pid !== null && pid !== -1 && this._actBtn?.hasPointerCapture?.(pid)) {
      try {
        this._actBtn.releasePointerCapture(pid);
      } catch {
        // ignore release errors
      }
    }
    if (wasActive) {
      this.onHoldPrimaryEnd?.();
    }
  }

  _stopAltHold() {
    const pid = this._altHoldPointerId;
    const wasActive = this._altHoldActive;
    this._altHoldPointerId = null;
    this._altHoldActive = false;
    this._altBtn?.classList.remove('is-pressed');
    if (pid !== null && pid !== -1 && this._altBtn?.hasPointerCapture?.(pid)) {
      try {
        this._altBtn.releasePointerCapture(pid);
      } catch {
        // ignore release errors
      }
    }
    if (wasActive) {
      this.onHoldAltEnd?.();
    }
  }

  _stopAllHolds() {
    this._stopPrimaryHold();
    this._stopAltHold();
  }

  _handleActionDown(act) {
    const target = this._getActiveTarget();
    const isPortals = this._resolveIsPortals();

    switch (act) {
      case 'act': {
        if (target?.triggerFpsPrimary) {
          target.triggerFpsPrimary();
        } else {
          target?.triggerFpsInteract?.();
        }
        break;
      }
      case 'alt': {
        const slot = this._getActiveSlot();
        if (slot === 2) {
          // Grapple toggle
          if (!isPortals && this.pipeline?.planet?.fpsGrappling) {
            this.pipeline.planet.releaseGrapple?.(true);
          } else if (target?.startGrapple) {
            const hit = target.startGrapple();
            if (!hit && isPortals) target.releaseGrapple?.(true);
          } else {
            target?.triggerFpsInteract?.();
          }
        } else if (slot === 6) {
          // Portal Gun secondary / mode cycle
          if (this.pipeline?.firePortalGunSecondary) {
            this.pipeline.firePortalGunSecondary();
          } else {
            target?.triggerFpsInteract?.();
          }
        } else if (slot === 7) {
          // Voxel Multi-Tool erase / secondary
          if (target?.fireVoxelToolSecondary) {
            target.fireVoxelToolSecondary();
          } else if (this.pipeline?.fireVoxelToolSecondary) {
            this.pipeline.fireVoxelToolSecondary();
          } else {
            target?.triggerFpsInteract?.();
          }
        } else {
          target?.triggerFpsInteract?.();
        }
        break;
      }
      case 'jump': {
        const now = performance.now();
        if (now - this._lastJumpTapMs <= DOUBLE_TAP_MS) {
          this._lastJumpTapMs = 0;
          this._toggleWalkFly();
          return;
        }
        this._lastJumpTapMs = now;
        this._joyKeys.jump = true;
        this._joyKeys.up = true;
        target?.triggerFpsJump?.();
        this._pushFlyKeys();
        break;
      }
      case 'fly': {
        this._toggleWalkFly();
        break;
      }
      case 'arsenal': {
        const res = this.onToggleArsenal?.();
        if (typeof res === 'boolean') {
          this.setArsenalActive(res);
        }
        break;
      }
      case 'weapon-wheel': {
        this.onToggleWeaponWheel?.();
        break;
      }
      case 'visor': {
        if (this.onCycleVisor) {
          this.onCycleVisor();
        } else {
          const next = target?.cycleVisor?.();
          if (next) this.toasts?.show?.(`Visor: ${String(next).toUpperCase()}`, 'info', 1400);
        }
        break;
      }
      case 'portal-dial': {
        if (this.onTogglePortalDial) {
          this.onTogglePortalDial();
        } else {
          this.modePanels?.togglePortalGunRadial?.();
        }
        break;
      }
      case 'voxel-dial': {
        if (this.onToggleVoxelDial) {
          this.onToggleVoxelDial();
        } else {
          this.modePanels?.toggleVoxelRadial?.();
        }
        break;
      }
      case 'menu': {
        if (this.onOpenPause) {
          this.onOpenPause();
        } else if (this.modePanels?.toggleFpsPauseMenu) {
          this.modePanels.toggleFpsPauseMenu();
        } else {
          this.modePanels?.openFpsPauseMenu?.();
        }
        break;
      }
      default:
        break;
    }
  }

  _handleJumpRelease() {
    this._joyKeys.jump = false;
    this._joyKeys.up = false;
    this._pushFlyKeys();
  }

  _toggleWalkFly() {
    const isPortals = this._resolveIsPortals();
    const target = this._getActiveTarget();
    if (!target) return;

    if (isPortals && target.state && !target.state.freeFly && target.setFreeFly) {
      target.setFreeFly(true);
      this._syncPortalsBarState();
      this._flyBtn?.classList.add('is-active');
      this.toasts?.show?.('✦ AI Portals FPS Fly Mode', 'ok', 1400);
      return;
    }

    const mode = target.toggleWalkFly?.();
    const isFly = mode === 'fly';
    this._flyBtn?.classList.toggle('is-active', isFly);
    this._syncPortalsBarState();
    if (mode) {
      this.toasts?.show?.(isFly ? 'Mode: 6DoF Fly' : 'Mode: FPS Walk', 'info', 1400);
    }
  }

  _handlePortalsBarAction(action) {
    const portals = this.pipeline?.portals;
    switch (action) {
      case 'next': {
        if (!portals) return;
        if (portals.state?.inEdenWorld) portals.exitEdenWorld?.();
        portals.next?.();
        this.toasts?.show?.('⏭ Traveling to next AI Portal world...', 'info', 1500);
        break;
      }
      case 'gallery': {
        if (this.onOpenGallery) {
          this.onOpenGallery();
        } else {
          this.pipeline?.ensurePortalsBooted?.();
          document.getElementById('btn-portals-gallery')?.click();
        }
        break;
      }
      case 'eden': {
        if (this.pipeline?.enterEdenDestination) {
          this.pipeline.enterEdenDestination();
        } else {
          portals?.summonEdenPortal?.();
          this.toasts?.show?.('✦ Golden Planet Eden portal opened ahead!', 'ok', 2000);
        }
        break;
      }
      case 'targets': {
        if (this.onPopulateTargets) {
          this.onPopulateTargets();
        } else if (typeof portals?.populateTargets === 'function') {
          portals.populateTargets(20);
          this.toasts?.show?.('☠ Targets spawned!', 'info', 1500);
        }
        break;
      }
      case 'restore': {
        if (this.onRestoreWorld) {
          this.onRestoreWorld();
        } else if (typeof portals?.restoreWorld === 'function') {
          portals.restoreWorld();
          this.toasts?.show?.('↺ World restored!', 'ok', 1600);
        }
        break;
      }
      case 'rail-fps': {
        if (!portals) return;
        if (typeof portals.toggleFreeFly === 'function') {
          portals.toggleFreeFly();
        } else if (typeof portals.setFreeFly === 'function') {
          portals.setFreeFly(!portals.state?.freeFly);
        }
        this._syncPortalsBarState();
        const freeFly = !!portals.state?.freeFly;
        this.toasts?.show?.(
          freeFly ? '▶ FPS Free-Fly Active' : '◉ Rail Tour Active',
          'info',
          1400,
        );
        break;
      }
      default:
        break;
    }
  }

  _syncPortalsBarState() {
    if (!this._portalsBar) return;
    const isPortals = this._resolveIsPortals();
    if (this._lastResolvedPortals !== undefined && this._lastResolvedPortals !== isPortals) {
      this._isPortals = isPortals;
      this._lastResolvedPortals = isPortals;
      this._clearStuckInputs();
      this._clearAllTargetsFlyKeys();
    } else {
      this._isPortals = isPortals;
      this._lastResolvedPortals = isPortals;
    }
    const shouldShowBar = isPortals && !!this.pipeline?.portals;
    const withTouch = shouldShowBar && this._visible && this._shouldShowTouchControls();

    if (shouldShowBar !== this._lastBarShown) {
      this._lastBarShown = shouldShowBar;
      this._portalsBar.classList.toggle('hidden', !shouldShowBar);
    }
    if (withTouch !== this._lastWithTouch) {
      this._lastWithTouch = withTouch;
      this._portalsBar.classList.toggle('with-touch-hud', withTouch);
    }

    if (this._portalsRailFpsBtn) {
      const freeFly = !!this.pipeline?.portals?.state?.freeFly;
      if (freeFly !== this._lastFreeFly) {
        this._lastFreeFly = freeFly;
        this._portalsRailFpsBtn.classList.toggle('is-fps', freeFly);
        const lbl = this._portalsRailFpsBtn.querySelector('.pfb-lbl');
        if (lbl) lbl.textContent = freeFly ? 'FPS Free-Fly' : 'Rail Tour';
        this._portalsRailFpsBtn.setAttribute('aria-pressed', String(freeFly));
      }
    }

    if (this._flyBtn) {
      const target = this._getActiveTarget();
      const locMode = target?.getLocomotionMode?.() ?? target?.state?.locomotionMode ?? 'fly';
      if (locMode !== this._lastLocMode) {
        this._lastLocMode = locMode;
        this._flyBtn.classList.toggle('is-active', locMode === 'fly');
      }
    }
  }

  _syncDom() {
    if (!this._mounted) return;
    const showTouch = this._visible && this._shouldShowTouchControls();
    this._touchRoot?.classList.toggle('hidden', !showTouch);
    document.body.classList.toggle('mobile-touch-hud-active', showTouch);
    this._syncPortalsBarState();
  }
}
