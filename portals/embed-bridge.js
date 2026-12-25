import * as K from "three";
import { Engine as ie } from "./src/core/engine.js";
import { createXrController as ae } from "./src/core/xr.js";
import {
  createEdenWorld3D as se,
  createEdenPortalGate as le,
} from "./src/core/eden-world.js";
import { createWorldFx as ce } from "./src/core/world-fx.js";
import { createFpsRig as de } from "./src/core/fps-rig.js";
import { createPortalsDestructionSystem } from "./src/core/destroy-portals.js";
import { WORLDS as k, SUITES as z } from "./src/worlds/index.js";
import { RIDES as ue, COMPANIONS as fe, STYLES as pe } from "./src/extras.js";
import { byline as H } from "./src/ui/share.js";
const b = (e, r, o) => (e < r ? r : e > o ? o : e),
  ye = new Set([
    "wilderness",
    "prehistoric",
    "ocean",
    "sky",
    "city",
    "interior",
    "domestic",
    "alien",
    "bizarre",
    "ai-in-jokes",
    "wonders",
    "artists",
    "media",
    "books",
  ]);
function ge(e) {
  return e.after
    ? "artists"
    : !e.after && e.book
      ? "books"
      : !e.after && !e.book && (e.screen || e.music || e.category === "screen")
        ? "media"
        : e.wonder
          ? "wonders"
          : e.set && ye.has(e.set)
            ? e.set
            : e.category || "wilderness";
}
function me() {
  const e = new Set(k.map((n) => n.id)),
    r = k.map((n) => {
      const u = {
        id: n.id,
        name: n.name || n.id,
        category: n.category || "wilderness",
        displayCategory: ge(n),
        weirdness: typeof n.weirdness == "number" ? n.weirdness : 0,
        line: n.line || "",
        band: typeof n.band == "number" ? n.band : 3,
        tone:
          Array.isArray(n.tone) && n.tone.length >= 2
            ? [n.tone[0], n.tone[1]]
            : [0.4, 0],
        byline: H(n),
        available: !0,
      };
      if (
        (n.after && (u.after = n.after),
        n.book && (u.book = n.book),
        n.author && (u.author = n.author),
        n.screen && (u.screen = n.screen),
        n.screenYear != null)
      ) {
        const h = Number(n.screenYear);
        Number.isFinite(h) && (u.screenYear = h);
      }
      return (
        n.screenKind && (u.screenKind = n.screenKind),
        n.place && (u.place = n.place),
        n.year && (u.year = n.year),
        n.wonder && (u.wonder = !0),
        n.set && (u.set = n.set),
        n.calm && (u.calm = !0),
        n.opener && (u.opener = !0),
        u
      );
    }),
    o = (z || []).map((n) => {
      const u = {
        id: n.id,
        title: n.title || n.id,
        line: n.line || "",
        worlds: Array.isArray(n.worlds) ? n.worlds.slice() : [],
        availableWorlds: Array.isArray(n.worlds)
          ? n.worlds.filter((h) => e.has(h))
          : [],
      };
      return (
        n.hours && (u.hours = { ...n.hours }),
        n.mood && (u.mood = !0),
        n.ring && (u.ring = !0),
        u
      );
    }),
    c = [
      { id: "auto", name: "Auto" },
      { id: "off", name: "Off" },
      ...ue.map((n) => ({ id: n.id, name: n.name })),
    ],
    g = [
      { id: "auto", name: "Auto" },
      { id: "off", name: "Off" },
      ...fe.map((n) => ({ id: n.id, name: n.name })),
    ],
    i = [
      { id: "auto", name: "Auto" },
      { id: "off", name: "Off" },
      ...pe.map((n) => ({ id: n.id, name: n.name })),
    ];
  return { worlds: r, journeys: o, rides: c, companions: g, styles: i };
}
function he() {
  let e = document.getElementById("portals-canvas");
  return (
    e ||
      ((e = document.createElement("canvas")),
      (e.id = "portals-canvas"),
      document.body.appendChild(e)),
    (e.style.cssText =
      "position:fixed;inset:0;width:100vw;height:100vh;display:block;background:#000;touch-action:none;outline:none;"),
    e
  );
}
const m = he(),
  ve =
    typeof window < "u" &&
    (window.__PORTALS_RUNTIME_MODE__ === "inline" ||
      location.protocol === "about:" ||
      location.href === "about:srcdoc")
      ? "inline"
      : "http",
  we = me();
let t = null,
  s = null,
  p = null,
  a = null,
  y = null,
  d = null,
  L = null,
  v = !1,
  D = 1,
  Q = { z: 1 },
  _ = { kick: 0, bass: 0, energy: 0 },
  O = 0,
  N = 0;
const W = new K.Vector3(),
  x = new K.Vector3();
let S = {
    hrtf: !0,
    haptics: !0,
    warpIntensity: 0.72,
    particles: !0,
    touchWorld: !0,
    inertia: !0,
    titleCard: !0,
    kinesthetic: !1,
    edenFrequency: "rare",
    vrOrbs: !1,
    vrTheremin: !1,
    zenAutoHide: !1,
  },
  R = [0, 0],
  X = !0,
  f = null,
  M = null,
  F = !1,
  C = !1,
  V = !1,
  A = -1,
  Y = 0,
  j = 0;
const I = 0.0042,
  I_LOCK = 0.0026;
let _rmbGrapple = !1;
let _eHoldTimer = null;
let _eGrappled = !1;
let _cachedHydraCanvas = null;
let _destroy = null;
let _arsenalHoldPrimary = !1;
let _arsenalHoldAlt = !1;
const stopArsenalHold = () => {
  _arsenalHoldPrimary = !1;
  _arsenalHoldAlt = !1;
};
const J = (e) => {
    if (!t) return;
    if (_destroy?.isArsenalMode?.() && (e.button === 0 || e.button === 2)) {
      if (e.button === 2) e.preventDefault();
      if (document.pointerLockElement === m || !t.freeFly) {
        const isAlt = e.button === 2;
        if (isAlt) _arsenalHoldAlt = !0;
        else _arsenalHoldPrimary = !0;
        const res = _destroy.fireWeapon(null, { alt: isAlt });
        if (res?.fired) {
          try { t?.exosuitRig?.triggerArsenalFire?.(res.index, isAlt); } catch {}
        }
        return;
      }
      if (e.button === 0) {
        try { m.requestPointerLock?.(); } catch {}
        return;
      }
    }
    if (t.freeFly) {
      const _curSlot = t.getActiveSlot?.() ?? 0;
      const _pgSlot = _curSlot === 6;
      const _vxSlot = _curSlot === 7;
      if (e.button === 0) {
        if (document.pointerLockElement === m) {
          if (_pgSlot) {
            try {
              (window.parent?.__edenHydraPipeline || window.parent?.__edenHydra?.pipeline)?.firePortalGun?.(!1);
            } catch {}
          } else if (_vxSlot) {
            try {
              const _pipe = window.parent?.__edenHydraPipeline || window.parent?.__edenHydra?.pipeline;
              if (_pipe?.fireVoxelTool) _pipe.fireVoxelTool(!1);
              else l.fireVoxelTool({});
            } catch {
              l.fireVoxelTool({});
            }
          } else {
            l.triggerFpsPrimary();
          }
          return;
        }
        try {
          m.requestPointerLock?.();
        } catch {}
        return;
      }
      if (e.button === 1) {
        e.preventDefault();
        if (_pgSlot) {
          try {
            window.parent?.__edenHydra?.modePanels?.togglePortalGunRadial?.();
          } catch {}
        } else if (_vxSlot) {
          try {
            window.parent?.__edenHydra?.modePanels?.toggleVoxelRadial?.();
          } catch {}
        } else {
          _rmbGrapple = !!t.startGrapple?.();
        }
        return;
      }
      if (e.button === 2) {
        e.preventDefault();
        if (document.pointerLockElement === m) {
          if (_pgSlot) {
            try {
              (window.parent?.__edenHydraPipeline || window.parent?.__edenHydra?.pipeline)?.firePortalGunSecondary?.();
            } catch {}
          } else if (_vxSlot) {
            try {
              const _pipe = window.parent?.__edenHydraPipeline || window.parent?.__edenHydra?.pipeline;
              if (_pipe?.fireVoxelToolSecondary) _pipe.fireVoxelToolSecondary();
              else l.fireVoxelToolSecondary({});
            } catch {
              l.fireVoxelToolSecondary({});
            }
          } else {
            _rmbGrapple = !!t.startGrapple?.();
          }
          return;
        }
        V = !0;
        A = e.pointerId;
        Y = e.clientX;
        j = e.clientY;
        R[0] = e.clientX;
        R[1] = e.clientY;
        try {
          m.setPointerCapture?.(e.pointerId);
        } catch {}
        return;
      }
      return;
    }
    if (e.button !== 0 && e.button !== 2) return;
    if (
      ((R[0] = e.clientX),
      (R[1] = e.clientY),
      e.button === 0 && e.shiftKey && y && S.touchWorld)
    ) {
      const r = m.getBoundingClientRect(),
        o = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1,
        c = -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1),
        g = v && p ? p.scene : t.cur?.scene;
      if (g && y.touchFromScreen(o, c, g, t.camera)) {
        e.preventDefault();
        return;
      }
    }
    ((V = !0), (A = e.pointerId), (Y = e.clientX), (j = e.clientY));
    try {
      m.setPointerCapture?.(e.pointerId);
    } catch {}
  };
let _invertY = !1;
const U = (e) => {
    if (!t) return;
    const ySign = _invertY ? -1 : 1;
    if (document.pointerLockElement === m) {
      const c = e.movementX || 0,
        g = e.movementY || 0;
      (c || g) && t.addLookDelta(-c * I_LOCK, -g * I_LOCK * ySign);
      return;
    }
    if (!V || e.pointerId !== A) return;
    const r = e.clientX - Y,
      o = e.clientY - j;
    ((Y = e.clientX),
      (j = e.clientY),
      (r || o) && t.addLookDelta(-r * I, -o * I * ySign));
  },
  B = (e) => {
    if (e.type === "pointercancel") stopArsenalHold();
    else {
      if (e.button === 0) _arsenalHoldPrimary = !1;
      if (e.button === 2) _arsenalHoldAlt = !1;
    }
    if (_rmbGrapple && (e.button === 2 || e.button === 1)) {
      _rmbGrapple = !1;
      t?.releaseGrapple?.(!0);
    }
    if (e.pointerId !== A) return;
    const r = Math.hypot(e.clientX - R[0], e.clientY - R[1]);
    ((V = !1), (A = -1));
    try {
      m.releasePointerCapture?.(e.pointerId);
    } catch {}
    if (e.button === 0 && !t?.freeFly && r < 5 && y && S.touchWorld && t) {
      const o = m.getBoundingClientRect(),
        c = ((e.clientX - o.left) / Math.max(1, o.width)) * 2 - 1,
        g = -(((e.clientY - o.top) / Math.max(1, o.height)) * 2 - 1),
        i = v && p ? p.scene : t.cur?.scene;
      i && y.touchFromScreen(c, g, i, t.camera);
    }
  },
  CTX = (e) => {
    if (t?.freeFly) e.preventDefault();
  },
  G = () => {
    t?.resetLook();
  },
  Z = (e) => {
    if (!t || !t.freeFly) return;
    e.preventDefault();
    const r = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    t.flySpeed = b(t.flySpeed * r, 0.15, 8);
  },
  $ = {
    KeyW: "forward",
    ArrowUp: "forward",
    KeyS: "back",
    ArrowDown: "back",
    KeyA: "left",
    ArrowLeft: "left",
    KeyD: "right",
    ArrowRight: "right",
    KeyQ: "down",
    KeyC: "crouch",
    ShiftLeft: "turbo",
    ShiftRight: "turbo",
    ControlLeft: "crouch",
    ControlRight: "crouch",
  },
  ee = (e) => {
    if (t) {
      if (e.code === "KeyX" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        l.cycleVisor();
        return;
      }
      if (e.code === "F3" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (e.shiftKey) {
          l.toggleDebugBvh();
        } else {
          try {
            window.parent?.__edenHydra?.modePanels?.toggleProfiler?.();
          } catch {}
        }
        return;
      }
      if (e.code === "Backquote" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        try {
          window.parent?.__edenHydra?.modePanels?.toggleDevConsole?.();
        } catch {}
        return;
      }
      if (e.code === "KeyT" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.shiftKey ? l.spawnBreakableCrystal(1) : l.throwPhysicsOrb(23);
        return;
      }
      if (t.freeFly) {
        if (e.code === "Space") {
          if ((e.preventDefault(), !e.repeat)) {
            const o = performance.now();
            o - O <= 300
              ? ((O = 0), l.toggleWalkFly())
              : ((O = o), l.triggerFpsJump());
          }
          ((t.flyKeys.jump = !0), (t.flyKeys.up = !0));
          return;
        }
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          if (e.code === "KeyZ" && !e.repeat) {
            e.preventDefault();
            try {
              const _pipe = window.parent?.__edenHydraPipeline || window.parent?.__edenHydra?.pipeline;
              if (e.shiftKey) {
                if (_pipe?.redoVoxel) _pipe.redoVoxel();
                else l.redoVoxel();
              } else {
                if (_pipe?.undoVoxel) _pipe.undoVoxel();
                else l.undoVoxel();
              }
            } catch {
              e.shiftKey ? l.redoVoxel() : l.undoVoxel();
            }
            return;
          }
          if (e.code === "KeyY" && !e.repeat) {
            e.preventDefault();
            try {
              const _pipe = window.parent?.__edenHydraPipeline || window.parent?.__edenHydra?.pipeline;
              if (_pipe?.redoVoxel) _pipe.redoVoxel();
              else l.redoVoxel();
            } catch {
              l.redoVoxel();
            }
            return;
          }
        }
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          if ((e.code === "KeyF" || e.code === "KeyJ") && !e.repeat) {
            (e.preventDefault(), l.toggleWalkFly());
            return;
          }
          if (e.code === "KeyN" && !e.repeat) {
            (e.preventDefault(), l.toggleNoclip());
            return;
          }
          if (e.code === "KeyG" && !e.repeat) {
            (e.preventDefault(), l.toggleEnergyFloor());
            return;
          }
          if (e.code === "KeyL" && !e.repeat) {
            (e.preventDefault(), l.toggleFlashlight());
            return;
          }
          if (/^Digit[1-8]$/.test(e.code) && !e.repeat) {
            (e.preventDefault(), l.setActiveSlot(Number(e.code.slice(5)) - 1));
            return;
          }
          if (e.code === "KeyM" && !e.repeat) {
            e.preventDefault();
            try {
              window.parent?.__edenHydra?.modePanels?.togglePortalGunRadial?.();
            } catch {}
            return;
          }
          if (e.code === "KeyR" && !e.repeat && _destroy?.isArsenalMode?.()) {
            e.preventDefault();
            try {
              if (window.parent?.__edenDestroy?.arsenal?.toggleRadial) {
                window.parent.__edenDestroy.arsenal.toggleRadial();
              } else {
                window.parent?.__edenMobileHud?.onToggleWeaponWheel?.();
              }
            } catch {}
            return;
          }
          if (e.code === "KeyR" && !e.repeat && (t.getActiveSlot?.() ?? 0) === 6) {
            e.preventDefault();
            try {
              window.parent?.__edenHydra?.pipeline?.cyclePortalGunMode?.();
            } catch {}
            return;
          }
          if (e.code === "KeyR" && !e.repeat && (t.getActiveSlot?.() ?? 0) === 7) {
            e.preventDefault();
            try {
              (window.parent?.__edenHydraPipeline || window.parent?.__edenHydra?.pipeline)?.cycleVoxelMode?.();
            } catch {}
            return;
          }
          if (e.code === "KeyV" && !e.repeat) {
            e.preventDefault();
            if (e.shiftKey) {
              t.summonPortal();
              return;
            }
            if (window.__vxVTimer) clearTimeout(window.__vxVTimer);
            window.__vxVHeld = !1;
            window.__vxVTimer = setTimeout(() => {
              window.__vxVTimer = null;
              window.__vxVHeld = !0;
              try {
                const mp = window.parent?.__edenHydra?.modePanels;
                if (mp?.openVoxelRadial) mp.openVoxelRadial();
                else mp?.toggleVoxelRadial?.();
              } catch {}
            }, 220);
            return;
          }
          if (e.code === "KeyQ" && !e.repeat && (d ? d.state.mode : "fly") !== "fly") {
            e.preventDefault();
            if (window.__pgQTimer) clearTimeout(window.__pgQTimer);
            window.__pgQHeld = !1;
            window.__pgQTimer = setTimeout(() => {
              window.__pgQTimer = null;
              window.__pgQHeld = !0;
              try {
                window.parent?.__edenHydra?.modePanels?.openPortalGunRadial?.();
              } catch {}
            }, 240);
            return;
          }
          if (e.code === "Tab" && !e.repeat) {
            e.preventDefault();
            try {
              window.parent?.__edenHydra?.modePanels?.toggleFpsPauseMenu?.();
            } catch {}
            return;
          }
          if (e.code === "KeyE" && !e.repeat) {
            e.preventDefault();
            _eGrappled = !1;
            if (_eHoldTimer) clearTimeout(_eHoldTimer);
            _eHoldTimer = setTimeout(() => {
              _eHoldTimer = null;
              _eGrappled = !!t?.startGrapple?.();
            }, 150);
            return;
          }
        }
        const r = $[e.code];
        if (r) {
          ((t.flyKeys[r] = !0),
            r === "crouch" && (t.flyKeys.down = !0),
            e.preventDefault());
          return;
        }
      }
      e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        ((e.code === "KeyF" || e.code === "KeyJ") && !e.repeat
          ? (l.setLocomotionMode("walk"), e.preventDefault())
          : e.code === "KeyR" && _destroy?.isArsenalMode?.()
            ? (e.preventDefault(), (() => {
                try {
                  if (window.parent?.__edenDestroy?.arsenal?.toggleRadial) {
                    window.parent.__edenDestroy.arsenal.toggleRadial();
                  } else {
                    window.parent?.__edenMobileHud?.onToggleWeaponWheel?.();
                  }
                } catch {}
              })())
            : e.code === "KeyR"
              ? (t.setFreeFly(!1), t.resetLook(), e.preventDefault())
              : e.code === "KeyV"
                ? (t.summonPortal(), e.preventDefault())
                : e.code === "Space" &&
                  ((t.settings.paused = !t.settings.paused), e.preventDefault()));
    }
  },
  clearHoldTimers = () => {
    if (_eHoldTimer) {
      clearTimeout(_eHoldTimer);
      _eHoldTimer = null;
    }
    if (_eGrappled) {
      _eGrappled = !1;
      t?.releaseGrapple?.(!0);
    }
    if (window.__pgQTimer) {
      clearTimeout(window.__pgQTimer);
      window.__pgQTimer = null;
    }
    window.__pgQHeld = !1;
    if (window.__vxVTimer) {
      clearTimeout(window.__vxVTimer);
      window.__vxVTimer = null;
    }
    window.__vxVHeld = !1;
  },
  te = (e) => {
    if (!t) return;
    if (e.code === "KeyQ" && window.__pgQTimer) {
      clearTimeout(window.__pgQTimer);
      window.__pgQTimer = null;
      if (!window.__pgQHeld) {
        l.setActiveSlot(6);
      }
      window.__pgQHeld = !1;
      return;
    }
    if (e.code === "KeyV" && window.__vxVTimer) {
      clearTimeout(window.__vxVTimer);
      window.__vxVTimer = null;
      if (!window.__vxVHeld) {
        l.setActiveSlot(7);
      }
      window.__vxVHeld = !1;
      return;
    }
    if (e.code === "KeyE") {
      if (_eHoldTimer) {
        clearTimeout(_eHoldTimer);
        _eHoldTimer = null;
        if (!_eGrappled && t.freeFly) l.triggerFpsInteract();
      }
      if (_eGrappled) {
        _eGrappled = !1;
        t.releaseGrapple?.(!0);
      }
      return;
    }
    if (e.code === "Space") {
      ((t.flyKeys.jump = !1), (t.flyKeys.up = !1));
      return;
    }
    const r = $[e.code];
    r && ((t.flyKeys[r] = !1), r === "crouch" && (t.flyKeys.down = !1));
  },
  re = () => {
    stopArsenalHold();
    clearHoldTimers();
    if (((V = !1), (A = -1), !!t))
      for (const e of Object.keys(t.flyKeys)) t.flyKeys[e] = !1;
  },
  onVisChange = () => {
    if (document.hidden) re();
  },
  onPtrLockChange = () => {
    if (document.pointerLockElement !== m) stopArsenalHold();
  };
(m.addEventListener("pointerdown", J),
  m.addEventListener("pointermove", U),
  m.addEventListener("pointerup", B),
  m.addEventListener("pointercancel", B),
  m.addEventListener("contextmenu", CTX),
  m.addEventListener("dblclick", G),
  m.addEventListener("wheel", Z, { passive: !1 }),
  window.addEventListener("keydown", ee),
  window.addEventListener("keyup", te),
  window.addEventListener("blur", re),
  document.addEventListener("visibilitychange", onVisChange),
  document.addEventListener("pointerlockchange", onPtrLockChange));
function ne(e) {
  const r = String(e || "auto").toLowerCase();
  return r === "med"
    ? "medium"
    : r === "low" ||
        r === "medium" ||
        r === "high" ||
        r === "ultra" ||
        r === "auto"
      ? r
      : "auto";
}
function P() {
  const e = t?.cur || null,
    r = e?.def || null,
    o = t?.settings || {
      speed: 1,
      strangeness: 0.5,
      paused: !1,
      camera: "sweeping",
      ride: "auto",
      companion: "auto",
      style: "auto",
      hour: "any",
    },
    c = t?.activeJourney || null,
    g = e?.path?.length || 0,
    i = t?.freeFly ? (d ? d.state.mode : "fly") : "rail";
  return {
    worldId: r?.id || "",
    worldName: r?.name || r?.id || "",
    category: r?.category || "",
    weirdness: typeof r?.weirdness == "number" ? r.weirdness : 0.5,
    tone:
      Array.isArray(r?.tone) && r.tone.length >= 2
        ? [Number(r.tone[0]) || 0.45, Number(r.tone[1]) || 0]
        : [0.45, 0],
    after: r ? H(r, e?.world) : "",
    line: r?.line || "",
    band: typeof r?.band == "number" ? r.band : 3,
    progress: g > 0 ? b((e.dist || 0) / g, 0, 1) : 0,
    speed: o.speed,
    effectiveSpeed: t?.effectiveSpeed ?? o.speed,
    strangeness: o.strangeness,
    active: t ? !t._sleeping && !t._disposed : !1,
    paused: !!o.paused,
    audioEnabled: !!F,
    totalWorlds: k.length,
    loadedWorlds: k.length,
    freeFly: !!t?.freeFly,
    locomotionMode: i,
    grounded: !!(t?.freeFly && d?.state.grounded),
    crouching: !!(t?.freeFly && d?.state.crouching),
    sprinting: !!(t?.freeFly && d?.state.sprinting),
    swimming: !!(t?.freeFly && d?.state.swimming),
    sliding: !!(t?.freeFly && d?.state.sliding),
    mantling: !!(t?.freeFly && d?.state.mantling),
    wallRunning: !!(t?.freeFly && d?.state.wallRunning),
    wallRunSide: t?.freeFly && d ? d.state.wallRunSide : 0,
    grappling: !!(t?.freeFly && d?.state.grappling),
    grappleDist: t?.freeFly && d ? d.state.grappleDist : 0,
    trauma: d ? d.state.trauma : 0,
    noclip: !!d?.state.noclip,
    energyFloor: !!d?.state.energyFloor,
    isVoidWorld: !!d?.state.isVoidWorld,
    colliding: !!(t?.freeFly && d?.state.colliding),
    bvhTriCount: d?.state.bvhTriCount ?? 0,
    floorY: d?.state.lastFloorY ?? null,
    altitude: d ? d.state.altitude : 0,
    surface: d ? (d.state.surface || "portal") : "portal",
    aimTarget: t?.freeFly && d ? d.state.aimTarget : null,
    activeSlot: t?.getActiveSlot?.() ?? 0,
    flashlight: !!t?.getFlashlight?.(),
    bodyVisible: t ? !!t.getBodyVisible?.() : !0,
    exosuit: t?.getExosuitDebugInfo?.() ?? null,
    visor: t?.getVisor?.() || "off",
    sgsr: !!t?.getSgsr?.(),
    debugBvh: !!t?.getDebugBvh?.(),
    reverb: t?.acoustics?.state?.reverb ?? 0.35,
    enclosure: t?.acoustics?.state?.enclosure ?? 0,
    occlusion: t?.acoustics?.state?.occlusion ?? 0,
    orbs: t?.physicsFx?.stats?.activeOrbs ?? 0,
    shards: t?.physicsFx?.stats?.activeShards ?? 0,
    crystals: t?.physicsFx?.stats?.activeCrystals ?? 0,
    decals: t?.physicsFx?.stats?.activeDecals ?? 0,
    shatteredProps: t?.physicsFx?.stats?.shatteredProps ?? 0,
    perfStats: t?.stats || null,
    flySpeed: t?.flySpeed ?? 1,
    lookYaw: t?.lookYaw ?? 0,
    lookPitch: t?.lookPitch ?? 0,
    portalDist: t?.portalDist ?? 0,
    portalBearing: t?.portalBearing ?? 0,
    portalPitch: t?.portalPitch ?? 0,
    portalInFront: t ? !!t.portalInFront : !0,
    camPos: t ? [t.camPos[0], t.camPos[1], t.camPos[2]] : [0, 0, 0],
    worldCount: t?.worldCount ?? 0,
    frameCount: t?.frameCount ?? 0,
    camera: o.camera === "steady" ? "steady" : "sweeping",
    quality: t?.qualitySetting || "auto",
    ride: o.ride || "auto",
    companion: o.companion || "auto",
    style: o.style || "auto",
    hour: o.hour || "any",
    journeyId: c ? c.id : null,
    journeyName: c ? c.title : null,
    journeyIndex: c ? c.index : -1,
    journeyTotal: c ? c.worlds.length : 0,
    inEdenWorld: !!(v || s?.getState()?.inEdenWorld),
    edenPortalActive: !!a?.group?.visible,
    spatial: Ee(),
    voxel: t?.getVoxelState?.() ?? null,
    arsenalMode: !!_destroy?.isArsenalMode?.(),
    destruction: _destroy ? _destroy.getStats() : null,
    vr: s ? s.getState() : void 0,
  };
}
function Ee() {
  const e = Array.isArray(t?.portalRel)
    ? t.portalRel
    : [0, 0, -(t?.portalDist ?? 20)];
  let r = null,
    o = 999;
  if (a && a.group.visible && t?.camera) {
    const c = t.camera.quaternion.clone().invert(),
      g = a.group.position.clone().sub(t.camera.position).applyQuaternion(c);
    ((o = g.length()), (r = [g.x, g.y, g.z]));
  }
  return {
    portalRel: [e[0], e[1], e[2]],
    portalDist: t?.portalDist ?? 20,
    edenRel: r,
    edenDist: o,
    inEdenWorld: !!(v || s?.getState()?.inEdenWorld),
  };
}
async function oe() {
  return (
    f ||
    (M ||
      (M = import("./src/core/audio.js").then(
        (e) => ((f = e.createAudio()), t?.acoustics?.setAudio?.(f), f),
      )),
    M)
  );
}
const l = {
  get canvas() {
    return m;
  },
  get mode() {
    return ve;
  },
  get totalWorlds() {
    return k.length;
  },
  get loadedWorlds() {
    return k.length;
  },
  onWorldChange: void 0,
  onWorldEnter: void 0,
  onFpsEvent: void 0,
  onVrStateChange: void 0,
  onVrCommand: void 0,
  onWorldTouch: void 0,
  onEdenPortalEnter: void 0,
  onEdenPortalExit: void 0,
  onPortalCrossing: void 0,
  onKinestheticData: void 0,
  onPortalGunHop: void 0,
  onVrPortalGunFire: void 0,
  onVrVoxelToolFire: void 0,
  onDestructionStats: void 0,
  getCatalog() {
    return we;
  },
  start(e = {}) {
    return (
      L ||
      ((L = (async () => {
        const r = Math.max(2, Math.round(e.width || window.innerWidth || 640)),
          o = Math.max(2, Math.round(e.height || window.innerHeight || 360)),
          c = ne(e.quality || "auto");
        ((t = new ie(m, k, {
          width: r,
          height: o,
          dpr: e.dpr > 0 ? e.dpr : 0,
          quality: c,
          suites: z,
          preserveDrawingBuffer: !0,
          checkShaders: !1,
        })),
          f && t.acoustics?.setAudio?.(f),
          (p = se()),
          (a = le()),
          (d = de({
            onEvent: (i) => {
              try {
                t?.acoustics?.playFoley?.(i, t.camera?.position, d?.getBvh?.());
                if (i.type === "footstep" && !i.wallRunning && i.surface !== "water" && Number.isFinite(i.x)) {
                  t?.physicsFx?.addDecal?.("footprint", i.x, i.y, i.z, 0, 1, 0, 0.34, i.yaw || 0);
                } else if (i.type === "grapple_attach" && Number.isFinite(i.x)) {
                  t?.physicsFx?.addDecal?.("anchor", i.x, i.y, i.z, i.nx, i.ny, i.nz, 0.72, 0);
                  t?.post?.triggerSonarPulse?.();
                } else if (i.type === "land" && i.impact > 0.35 && Number.isFinite(i.x)) {
                  t?.physicsFx?.addDecal?.("impact", i.x, i.y, i.z, 0, 1, 0, 0.52 + i.impact * 0.35, 0);
                }
                l.onFpsEvent?.(i);
              } catch {}
            },
          })),
          (t.fpsRig = d),
          (t._edenWorldRef = p),
          (t.onPortalGunHop = (portalObj) => {
            try {
              l.onPortalGunHop?.({
                targetId: portalObj?.targetId || "random",
                title: portalObj?.title || "",
                code: portalObj?.code || "C-137",
              });
            } catch {}
          }),
          (t.onPortalGunTwinTp = (from, to) => {
            try {
              l.onFpsEvent?.({ type: "portal_twin_tp", from, to });
            } catch {}
          }),
          d.ensureViewModelAnchor(t.camera),
          (y = ce({
            onWorldTouch: (i) => {
              try {
                l.onWorldTouch?.(i);
              } catch (n) {
                console.warn("onWorldTouch", n);
              }
            },
            onKinesthetic: (i) => {
              try {
                l.onKinestheticData?.(i);
              } catch (n) {
                console.warn("onKinestheticData", n);
              }
            },
          })),
          y.updateSettings(S),
          (t.inertiaEnabled = S.inertia),
          (_destroy = createPortalsDestructionSystem({
            getScene: () => (v && p ? p.scene : t?.cur?.scene),
            getCamera: () => t?.camera,
            getRig: () => d,
            getBvh: () => d?.getBvh?.(),
            getVoxel: () => t?.voxelPortals,
            getPhysicsFx: () => t?.physicsFx,
            getPost: () => t?.post,
            getAcoustics: () => t?.acoustics,
            getQuality: () => t?.qualitySetting || "auto",
            onStats: (st) => {
              try { l.onDestructionStats?.(st); } catch {}
            },
          })),
          (t._desktopHook = {
            preRender(i, n, u, h) {
              const w = b(u || 0.016, 0.001, 0.08);
              if (_destroy) {
                if (_destroy.isArsenalMode() && (_arsenalHoldPrimary || _arsenalHoldAlt)) {
                  const curW = _destroy.getArsenalWeapon();
                  if (curW?.hold) {
                    const res = _destroy.fireWeapon(curW.id, { alt: _arsenalHoldAlt });
                    if (res?.fired) {
                      try { t?.exosuitRig?.triggerArsenalFire?.(res.index, _arsenalHoldAlt); } catch {}
                    }
                  }
                }
                _destroy.update(w);
              }
              if (
                ((t._desktopInEden = v),
                t.freeFly && d && ((N += w), N >= 0.068))
              ) {
                ((N = 0), h.getWorldDirection(W).normalize());
                const E = v && p ? p.scene : i?.scene;
                let T = null;
                (!v &&
                  i?.exit &&
                  (x.set(
                    i.exit.elements[12],
                    i.exit.elements[13],
                    i.exit.elements[14],
                  ),
                  (T = x)),
                  d.raycastAim(h.position, W, E, T, 28));
              }
              if (v && p) {
                if (
                  (p.setMixedRealityMode(!1),
                  p.update(w, _),
                  !d &&
                    p.clampToSurface &&
                    t.freePos &&
                    p.clampToSurface(t.freePos, 0.28) &&
                    h.position.copy(t.freePos),
                  y.update(w, p.scene, h, _),
                  p.checkExitTraversal(h.position, Q))
                ) {
                  ((v = !1), (t._desktopInEden = !1), y.triggerWarp(0.95, !1));
                  try {
                    l.onPortalCrossing?.({ isEden: !1 });
                  } catch {}
                  try {
                    l.onEdenPortalExit?.();
                  } catch {}
                  try {
                    l.onWorldChange?.(P());
                  } catch {}
                  return null;
                }
                return p.scene;
              }
              if (i && i.scene) {
                if (
                  (a.group.parent !== i.scene &&
                    (a.group.parent && a.group.parent.remove(a.group),
                    i.scene.add(a.group)),
                  a.group.visible)
                ) {
                  a.update(w, _);
                  const E = a.group.worldToLocal(h.position.clone());
                  if (Math.hypot(E.x, E.y) < 1.15 && D > 0 && E.z <= 0.35) {
                    ((D = -1), (a.group.visible = !1), y.triggerWarp(1, !0));
                    try {
                      l.onPortalCrossing?.({ isEden: !0 });
                    } catch {}
                    try {
                      l.onEdenPortalEnter?.({ inVr: !1 });
                    } catch {}
                    try {
                      l.onWorldChange?.(P());
                    } catch {}
                  } else D = E.z;
                }
                y.update(w, i.scene, h, _);
              }
              return null;
            },
          }),
          (s = ae(t, {
            edenWorld: p,
            edenGate: a,
            worldFx: y,
            fpsRig: d,
            onStateChange: (i) => {
              try {
                l.onVrStateChange?.(i);
              } catch (n) {
                console.warn("onVrStateChange", n);
              }
            },
            onCommand: (i) => {
              try {
                l.onVrCommand?.(i);
              } catch (n) {
                console.warn("onVrCommand", n);
              }
            },
            onEdenEnter: (i) => {
              try {
                l.onEdenPortalEnter?.(i);
              } catch {}
            },
            onEdenExit: () => {
              try {
                l.onEdenPortalExit?.();
              } catch {}
            },
            onPortalCrossing: (i) => {
              try {
                l.onPortalCrossing?.(i);
              } catch {}
            },
            onSpellGesture: (name, meta) => _destroy?.triggerSpellGesture?.(name, meta),
          })),
          _cachedHydraCanvas &&
            (s?.setHydraCanvas?.(_cachedHydraCanvas),
            t?.setHydraCanvas?.(_cachedHydraCanvas)),
          (t.events.world = (i) => {
            stopArsenalHold();
            _destroy?.onWorldChange?.(i?.scene || null);
            F && f && f.world(i);
            const n = S.edenFrequency || "rare",
              u = n === "frequent" ? 0.2 : n === "rare" ? 0.1 : 0;
            if (
              u > 0 &&
              i &&
              i.scene &&
              !i.def?.antechamber &&
              t.worldCount > 1 &&
              Math.random() < u
            ) {
              const h = new K.Vector3(0, 0, -1).applyQuaternion(
                  t.camera.quaternion,
                ),
                w = new K.Vector3(1, 0, 0).applyQuaternion(t.camera.quaternion),
                E = t.camera.position
                  .clone()
                  .addScaledVector(h, 26)
                  .addScaledVector(w, 6.5);
              (a.group.parent && a.group.parent.remove(a.group),
                i.scene.add(a.group),
                a.group.position.copy(E),
                a.group.scale.setScalar(3.4),
                a.group.lookAt(t.camera.position),
                (a.group.visible = !0),
                (D = 1));
            } else a && (a.group.visible = !1);
            try {
              l.onWorldChange?.(P());
            } catch (h) {
              console.warn("onWorldChange", h);
            }
          }),
          (t.events.worldEnter = (i, n, u) => {
            if (!u) {
              y?.triggerWarp(0.95, !1);
              try {
                l.onPortalCrossing?.({ isEden: !1 });
              } catch {}
            }
            const h = P();
            try {
              l.onWorldEnter?.(h, { isInitial: !!u });
            } catch (w) {
              console.warn("onWorldEnter", w);
            }
            try {
              window.dispatchEvent(
                new CustomEvent("world-enter", {
                  detail: { ...h, isInitial: !!u },
                }),
              );
            } catch {}
          }));
        const g =
          (e.worldId && t.findWorldDef(e.worldId)) || t._first(k) || k[0];
        (await t.start(g),
          t && !t._disposed && (t.frame(0.016), X || t.setActive(!1)));
      })()),
      L)
    );
  },
  setActive(e) {
    const r = !!e;
    if (!r) stopArsenalHold();
    ((X = r),
      t?.setActive(r),
      r
        ? C &&
          F &&
          f &&
          !f.isOn?.() &&
          ((C = !1), t?.cur && f.world(t.cur), f.toggle())
        : f && f.isOn?.() && ((C = !0), f.toggle()));
  },
  resize(e, r, o) {
    t?.resize(e, r, o);
  },
  dispose() {
    if (
      (m.removeEventListener("pointerdown", J),
      m.removeEventListener("pointermove", U),
      m.removeEventListener("pointerup", B),
      m.removeEventListener("pointercancel", B),
      m.removeEventListener("contextmenu", CTX),
      m.removeEventListener("dblclick", G),
      m.removeEventListener("wheel", Z),
      window.removeEventListener("keydown", ee),
      window.removeEventListener("keyup", te),
      window.removeEventListener("blur", re),
      document.removeEventListener("visibilitychange", onVisChange),
      document.removeEventListener("pointerlockchange", onPtrLockChange),
      (F = !1),
      (C = !1),
      f)
    ) {
      try {
        f.dispose ? f.dispose() : f.isOn?.() && f.toggle();
      } catch {}
      f = null;
    }
    if (((M = null), s)) {
      try {
        s.dispose();
      } catch {}
      s = null;
    }
    if (y) {
      try {
        y.dispose();
      } catch {}
      y = null;
    }
    if (a) {
      try {
        a.dispose();
      } catch {}
      a = null;
    }
    if (p) {
      try {
        p.dispose();
      } catch {}
      p = null;
    }
    if (_destroy) {
      try {
        _destroy.dispose();
      } catch {}
      _destroy = null;
    }
    stopArsenalHold();
    clearHoldTimers();
    ((v = !1), t && (t.dispose(), (t = null)), (L = null));
  },
  async jumpToWorld(e, r) {
    if (!t) return !1;
    stopArsenalHold();
    if (v) {
      v = !1;
      t._desktopInEden = !1;
    }
    const ok = await t.jumpToWorld(e, r);
    if (ok) {
      v = !1;
      t._desktopInEden = !1;
      _destroy?.onWorldChange?.(t.cur?.scene || null);
    }
    return ok;
  },
  preloadWorld(e) {
    return t?.preloadWorld ? t.preloadWorld(e) : !1;
  },
  next() {
    t?.nextWorld();
  },
  hurry() {
    t?.skip();
  },
  async startJourney(e) {
    return t ? t.startJourney(e) : !1;
  },
  setSpeed(e) {
    t && (t.settings.speed = b(Number(e) || 1, 0.4, 2.5));
  },
  setAudioMod(e = {}) {
    !t ||
      !e ||
      (e.speedMult !== void 0 &&
        Number.isFinite(+e.speedMult) &&
        (t.audioSpeedMult = b(+e.speedMult, 0.2, 4)),
      e.fovPulse !== void 0 &&
        Number.isFinite(+e.fovPulse) &&
        (t.audioFovPulse = b(+e.fovPulse, -8, 12)),
      e.kick !== void 0 &&
        Number.isFinite(+e.kick) &&
        ((t.audioKick = b(+e.kick, 0, 1)), (_.kick = t.audioKick)),
      e.bass !== void 0 &&
        Number.isFinite(+e.bass) &&
        ((_.bass = b(+e.bass, 0, 1)), (t.audioBass = _.bass)),
      e.energy !== void 0 &&
        Number.isFinite(+e.energy) &&
        ((_.energy = b(+e.energy, 0, 1)), (t.audioEnergy = _.energy)),
      (t._audioState = { ..._ }));
  },
  setStrangeness(e) {
    t && ((t.settings.strangeness = b(Number(e), 0, 1)), t.refresh());
  },
  setCamera(e) {
    t && (t.settings.camera = e === "steady" ? "steady" : "sweeping");
  },
  setRide(e) {
    t && ((t.settings.ride = String(e || "auto")), t.refresh());
  },
  setCompanion(e) {
    t && ((t.settings.companion = String(e || "auto")), t.refresh());
  },
  setStyle(e) {
    if (!t) return;
    const r = String(e || "auto");
    ((t.settings.style = r),
      r === "off"
        ? t.cur && ((t.cur.styleId = null), (t.cur.styleManual = !1))
        : r === "auto"
          ? t.cur && (t.cur.styleManual = !1)
          : t.style
              ._pass(r)
              .then((o) => {
                o &&
                  t &&
                  t.cur &&
                  t.settings.style === r &&
                  ((t.cur.styleId = r), (t.cur.styleManual = !0));
              })
              .catch(() => {}),
      t.refresh());
  },
  setHour(e) {
    t && ((t.settings.hour = String(e || "any")), t.refresh());
  },
  setQuality(e) {
    t && t.setQuality(ne(e));
  },
  setPaused(e) {
    t && (t.settings.paused = !!e);
  },
  async setAudioEnabled(e) {
    const r = !!e;
    if (((F = r), (C = !1), !r)) return (f && f.isOn?.() && f.toggle(), !1);
    try {
      const o = await oe();
      return !F || t?._disposed
        ? (o.isOn?.() && o.toggle(), !1)
        : (t?.cur && o.world(t.cur),
          t?._sleeping ? ((C = !0), !0) : (o.isOn?.() || o.toggle(), !0));
    } catch (o) {
      return (console.warn("Portals ambient audio failed", o), (F = !1), !1);
    }
  },
  setFreeLookDelta(e, r) {
    t?.addLookDelta(e, r);
  },
  resetLook() {
    t?.resetLook();
  },
  setFreeFly(e, r = null) {
    if (!t) return;
    const o = !!e;
    t.setFreeFly(o);
    if (o && d) {
      const c = v && p ? p.scene : t.cur?.scene;
      const g = r?.mode === "walk" ? "walk" : "fly";
      if (g === "walk") {
        d.state.mode = "walk";
        !v && c && d.findSafeSpawn?.(c, t.freePos, t.cur?.path);
      } else {
        d.setMode("fly", t.freeVel || null, t.freePos, c);
        !v && c && d.refreshColliders?.(c, !0);
      }
    }
  },
  setLocomotionMode(e) {
    if (!t) return;
    if (e === "rail") {
      t.setFreeFly(!1);
      return;
    }
    const r = !t.freeFly;
    const o = v && p ? p.scene : t.cur?.scene;
    if (r) t.setFreeFly(!0);
    if (d) {
      if (e === "fly") {
        d.setMode("fly", t.freeVel, t.freePos, o);
        !v && o && d.refreshColliders?.(o, !0);
      } else if (r || !d.state.grounded) {
        d.state.mode = "walk";
        if (!v && o) {
          d.findSafeSpawn?.(o, t.freePos, t.cur?.path);
        } else {
          d.setMode("walk", t.freeVel, t.freePos, o);
        }
      } else {
        d.setMode("walk", t.freeVel, t.freePos, o);
      }
    }
  },
  toggleWalkFly() {
    if (!t) return "fly";
    const e = v && p ? p.scene : t.cur?.scene;
    if (!t.freeFly) {
      this.setLocomotionMode("walk");
      return d ? d.state.mode : "walk";
    }
    return d ? d.toggleWalkFly(t.freeVel, t.freePos, e) : "fly";
  },
  setNoclip(e) {
    return d ? d.setNoclip(!!e) : !1;
  },
  toggleNoclip() {
    return d ? d.toggleNoclip() : !1;
  },
  setEnergyFloor(e) {
    const r = v && p ? p.scene : t?.cur?.scene;
    return d ? d.setEnergyFloor(!!e, t?.freePos || null, r || null) : !1;
  },
  toggleEnergyFloor() {
    const e = v && p ? p.scene : t?.cur?.scene;
    return d ? d.toggleEnergyFloor(t?.freePos || null, e || null) : !1;
  },
  getEngine() {
    return t;
  },
  getFpsRig() {
    return d;
  },
  triggerFpsJump() {
    return !t || !t.freeFly || !d ? !1 : d.triggerJump();
  },
  triggerFpsInteract() {
    if (!t || !t.freeFly || !d) return null;
    const e = t.camera;
    e.getWorldDirection(W).normalize();
    const r = v && p ? p.scene : t.cur?.scene;
    let o = null;
    !v &&
      t.cur?.exit &&
      (x.set(
        t.cur.exit.elements[12],
        t.cur.exit.elements[13],
        t.cur.exit.elements[14],
      ),
      (o = x));
    const c = d.raycastAim(e.position, W, r, o, 28);
    (d.triggerRecoil(0.032),
      c && c.kind === "portal" && c.distance <= 8.5
        ? t.nextWorld?.()
        : r && y && S.touchWorld && y.touchFromScreen(0, 0, r, e));
    try {
      l.onFpsEvent?.({
        type: "interact",
        hit: !!c?.hit,
        surface: c?.kind || "portal",
      });
    } catch {}
    return c;
  },
  triggerFpsPrimary() {
    if (!t || !t.freeFly || !d) return null;
    const e = t.camera;
    e.getWorldDirection(W).normalize();
    const r = v && p ? p.scene : t.cur?.scene;
    let o = null;
    !v &&
      t.cur?.exit &&
      (x.set(
        t.cur.exit.elements[12],
        t.cur.exit.elements[13],
        t.cur.exit.elements[14],
      ),
      (o = x));
    const c = d.raycastAim(e.position, W, r, o, 36);
    const slot = t.getActiveSlot?.() ?? 0;
    if (slot === 0) {
      t.exosuitRig?.triggerInteract?.();
      return l.triggerFpsInteract();
    }
    if (slot === 1) {
      d.triggerRecoil(0.052);
      t.throwPhysicsOrb?.(23);
      r && y && S.touchWorld && y.touchFromScreen(0, 0, r, e);
      try {
        l.onFpsEvent?.({ type: "orb_throw", hit: !!c?.hit, surface: c?.kind || "portal" });
      } catch {}
      return { ...(c || {}), action: "orb" };
    }
    if (slot === 2) {
      if (d.state.grappling) {
        t.releaseGrapple?.(!0);
        try { l.onFpsEvent?.({ type: "grapple_release" }); } catch {}
        return { ...(c || {}), action: "grapple_release" };
      }
      const gHit = t.startGrapple?.();
      try { l.onFpsEvent?.({ type: "grapple_attach", hit: !!gHit }); } catch {}
      return { ...(c || {}), action: "grapple", hit: !!gHit, grapple: gHit };
    }
    if (slot === 3) {
      const fl = l.toggleFlashlight();
      try { l.onFpsEvent?.({ type: "scanner_ping", hit: !!c?.hit, flashlight: fl }); } catch {}
      return { ...(c || {}), action: "scan", flashlight: fl };
    }
    if (slot === 4) {
      if (d.state.isVoidWorld && !d.state.energyFloor) {
        l.toggleEnergyFloor();
        t.exosuitRig?.triggerPlaceCrystal?.();
        try { l.onFpsEvent?.({ type: "crystal_spawn", count: 1 }); } catch {}
        return { ...(c || {}), action: "energy_floor" };
      }
      d.triggerRecoil(0.04);
      const cr = t.spawnBreakableCrystal?.(1) || [];
      try { l.onFpsEvent?.({ type: "crystal_spawn", count: cr.length }); } catch {}
      return { ...(c || {}), action: "crystal", count: cr.length };
    }
    if (slot === 5) {
      const mode = l.cycleVisor();
      l.triggerSonarPulse();
      return { ...(c || {}), action: "visor", visor: mode };
    }
    if (slot === 6) {
      try { l.onVrPortalGunFire?.(!1); } catch {}
      return { ...(c || {}), action: "portal-gun" };
    }
    if (slot === 7) {
      try {
        if (typeof l.onVrVoxelToolFire === "function") l.onVrVoxelToolFire(!1);
        else t.fireVoxelTool?.({});
      } catch {
        t.fireVoxelTool?.({});
      }
      return { ...(c || {}), action: "voxel" };
    }
    d.triggerRecoil(0.052);
    t.throwPhysicsOrb?.(23);
    return c;
  },
  setFlySpeed(e) {
    t && (t.flySpeed = b(Number(e) || 1, 0.1, 10));
  },
  setFlyKeys(e) {
    if (!(!t || !e))
      for (const r of [
        "forward",
        "back",
        "left",
        "right",
        "up",
        "down",
        "turbo",
        "slow",
        "jump",
        "crouch",
      ])
        r in e && (t.flyKeys[r] = !!e[r]);
  },
  summonPortal(e) {
    return t ? t.summonPortal(e) : !1;
  },
  async enableWorldAudioTap(e) {
    const r = !!e;
    if (((F = r), (C = !1), !r)) return (f && f.isOn?.() && f.toggle(), null);
    try {
      const o = await oe();
      return (
        o.setDirectOutput?.(!1),
        t?.cur && o.world(t.cur),
        o.isOn?.() || o.toggle(),
        o.getStream ? o.getStream() : null
      );
    } catch (o) {
      return (console.warn("World audio tap failed", o), null);
    }
  },
  getAudioStream() {
    return f?.getStream ? f.getStream() : null;
  },
  async detectVrSupport() {
    return s ? s.detectSupport() : null;
  },
  async enterVR(e) {
    return s ? s.enterVR(e) : !1;
  },
  async enterAR() {
    return s ? s.enterAR() : !1;
  },
  async exitVR() {
    s && (await s.exitVR());
  },
  setVrMode(e) {
    s?.setVrMode(e);
  },
  setVrComfort(e) {
    s?.setComfort(e);
  },
  setVrSnapTurn(e) {
    return s?.setSnapTurn ? s.setSnapTurn(e) : !0;
  },
  enableVrSimulation(on = !0, mode = "immersive-vr") {
    return s?.enableVrSimulation ? s.enableVrSimulation(on, mode) : !1;
  },
  stepSimulatedVr(dt = 0.016, fake = {}) {
    return s?.stepSimulatedVr ? s.stepSimulatedVr(dt, fake) : null;
  },
  setVrRailFallback(e) {
    s?.setRailFallback(e);
  },
  setVrFpsLocomotion(e) {
    s?.setFpsLocomotion(e);
  },
  setVrQualityProfile(e) {
    s?.setQualityProfile(e);
  },
  setHydraCanvas(e) {
    _cachedHydraCanvas = e || null;
    s?.setHydraCanvas(e);
    t?.setHydraCanvas?.(e);
  },
  setVrHudState(e) {
    s?.setHudState(e);
  },
  getVrState() {
    return s ? s.getState() : null;
  },
  summonEdenPortal(e) {
    if (s?.getState()?.presenting) return s.summonEdenPortal(e);
    if (!t || !a || !t.cur?.scene) return !1;
    const r = new K.Vector3(0, 0, -1).applyQuaternion(t.camera.quaternion);
    (a.group.parent && a.group.parent.remove(a.group),
      t.cur.scene.add(a.group),
      a.placeAhead(t.camera.position, r, e || 16, 3.3),
      (D = 1));
    try {
      l.onWorldChange?.(P());
    } catch {}
    return !0;
  },
  enterEdenWorld() {
    stopArsenalHold();
    if (s?.getState()?.presenting) return s.enterEdenWorld();
    if (!t || !p) return !1;
    ((v = !0),
      a && (a.group.visible = !1),
      t.setFreeFly?.(!0),
      t.freePos?.set(0, 8, 36),
      (t.freeYaw = 0),
      (t.freePitch = -0.18),
      (Q.z = 1),
      y?.triggerWarp(1, !0));
    try {
      l.onPortalCrossing?.({ isEden: !0 });
    } catch {}
    try {
      l.onWorldChange?.(P());
    } catch {}
    return !0;
  },
  exitEdenWorld() {
    stopArsenalHold();
    if (s?.getState()?.presenting) return s.exitEdenWorld();
    if (!v) return !1;
    ((v = !1), y?.triggerWarp(0.95, !1));
    try {
      l.onPortalCrossing?.({ isEden: !1 });
    } catch {}
    try {
      l.onWorldChange?.(P());
    } catch {}
    return !0;
  },
  setPlanetCanvas(e) {
    a?.setPlanetCanvas(e || null);
  },
  setBiomapCanvas(e) {
    p?.setBiomapCanvas(e || null);
  },
  setImmersionSettings(e) {
    !e ||
      typeof e != "object" ||
      ((S = { ...S, ...e }),
      t && typeof e.inertia == "boolean" && (t.inertiaEnabled = e.inertia),
      y?.updateSettings(S),
      typeof e.vrOrbs == "boolean" && s?.setOrbsEnabled(e.vrOrbs),
      typeof e.vrTheremin == "boolean" && s?.setThereminEnabled(e.vrTheremin),
      typeof e.haptics == "boolean" && s?.setHapticsEnabled(e.haptics));
  },
  triggerWarp(e = 1) {
    y?.triggerWarp(e, v);
  },
  triggerHaptic(e = "both", r = 0.5, o = 35) {
    s?.pulseHaptic(e, r, o);
  },
  requestPointerLock() {
    try {
      m.requestPointerLock?.();
    } catch {}
  },
  setVisor(e) {
    const r = t?.setVisor?.(e) || "off";
    try { l.onWorldChange?.(P()); } catch {}
    return r;
  },
  cycleVisor() {
    const r = t?.cycleVisor?.() || "off";
    try { l.onWorldChange?.(P()); } catch {}
    return r;
  },
  getVisor() {
    return t?.getVisor?.() || "off";
  },
  setSgsr(e, r = 0.85) {
    const o = !!t?.setSgsr?.(e, r);
    try { l.onWorldChange?.(P()); } catch {}
    return o;
  },
  getSgsr() {
    return !!t?.getSgsr?.();
  },
  setDebugBvh(e) {
    const r = !!t?.setDebugBvh?.(e);
    try { l.onWorldChange?.(P()); } catch {}
    return r;
  },
  toggleDebugBvh() {
    const r = !!t?.toggleDebugBvh?.();
    try { l.onWorldChange?.(P()); } catch {}
    return r;
  },
  getDebugBvh() {
    return !!t?.getDebugBvh?.();
  },
  startGrapple() {
    return t?.startGrapple?.() || null;
  },
  releaseGrapple(e = !0) {
    return !!t?.releaseGrapple?.(e);
  },
  throwPhysicsOrb(e = 23) {
    return t?.throwPhysicsOrb?.(e) || null;
  },
  spawnBreakableCrystal(e = 1) {
    return t?.spawnBreakableCrystal?.(e) || [];
  },
  addCameraTrauma(e = 0.3) {
    return t?.addCameraTrauma?.(e) || 0;
  },
  setGravity(e = 21) {
    return t?.setGravity?.(e) ?? 21;
  },
  teleportTo(x, y, z) {
    if (!t || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return !1;
    if (!t.freeFly) t.setFreeFly(!0);
    t.freePos.set(x, y, z);
    t.freeVel.set(0, 0, 0);
    t.camera.position.set(x, y, z);
    return !0;
  },
  setActiveSlot(e) {
    const r = t?.setActiveSlot ? t.setActiveSlot(e) : 0;
    try {
      l.onFpsEvent?.({ type: "slot_switch", slot: r });
      l.onWorldChange?.(P());
    } catch {}
    return r;
  },
  getActiveSlot() {
    return t?.getActiveSlot ? t.getActiveSlot() : 0;
  },
  setFlashlight(e) {
    const r = t?.setFlashlight ? t.setFlashlight(e) : !1;
    try {
      l.onFpsEvent?.({ type: "flashlight", on: r });
      l.onWorldChange?.(P());
    } catch {}
    return r;
  },
  toggleFlashlight() {
    const r = t?.toggleFlashlight ? t.toggleFlashlight() : !1;
    try {
      l.onFpsEvent?.({ type: "flashlight", on: r });
      l.onWorldChange?.(P());
    } catch {}
    return r;
  },
  getFlashlight() {
    return !!t?.getFlashlight?.();
  },
  triggerSonarPulse() {
    const r = !!t?.triggerSonarPulse?.();
    try {
      l.onFpsEvent?.({ type: "visor_pulse", visor: t?.getVisor?.() || "off" });
    } catch {}
    return r;
  },
  setBodyVisible(e) {
    const r = t?.setBodyVisible ? t.setBodyVisible(e) : !0;
    try { l.onWorldChange?.(P()); } catch {}
    return r;
  },
  getBodyVisible() {
    return t?.getBodyVisible ? !!t.getBodyVisible() : !0;
  },
  setHeadBobEnabled(e) {
    return t?.setHeadBobEnabled ? t.setHeadBobEnabled(e) : !0;
  },
  setBaseFov(e) {
    return t?.setBaseFov ? t.setBaseFov(e) : null;
  },
  setInvertY(e) {
    return (_invertY = !!e);
  },
  getInvertY() {
    return !!_invertY;
  },
  setPortalGunVisual(spec) {
    t?.setPortalGunVisual?.(spec);
  },
  firePortalGun(opts) {
    return t?.firePortalGun ? t.firePortalGun(opts) : null;
  },
  setPortalClash(worlds, style) {
    return t?.setPortalClash ? t.setPortalClash(worlds, style) : Promise.resolve(null);
  },
  setPortalClashStyle(style) {
    return t?.setPortalClashStyle ? t.setPortalClashStyle(style) : "sphere";
  },
  clearPortalGun() {
    t?.clearPortalGun?.();
  },
  getPortalGunState() {
    return t?.getPortalGunState ? t.getPortalGunState() : null;
  },
  setVoxelToolVisual(spec) {
    t?.setVoxelToolVisual?.(spec);
  },
  fireVoxelTool(opts) {
    return t?.fireVoxelTool ? t.fireVoxelTool(opts) : null;
  },
  fireVoxelToolSecondary(opts) {
    return t?.fireVoxelToolSecondary ? t.fireVoxelToolSecondary(opts) : null;
  },
  undoVoxel() {
    return t?.undoVoxel ? t.undoVoxel() : !1;
  },
  redoVoxel() {
    return t?.redoVoxel ? t.redoVoxel() : !1;
  },
  clearVoxels() {
    t?.clearVoxels?.();
  },
  setVoxelCustomStamp(voxObj) {
    return t?.setVoxelCustomStamp ? t.setVoxelCustomStamp(voxObj) : null;
  },
  exportVoxelVox() {
    return t?.exportVoxelVox ? t.exportVoxelVox() : null;
  },
  exportVoxelGlb() {
    return t?.exportVoxelGlb ? t.exportVoxelGlb() : null;
  },
  captureVoxelSnapshot() {
    return t?.captureVoxelSnapshot ? t.captureVoxelSnapshot() : null;
  },
  restoreVoxelSnapshot(snap) {
    return t?.restoreVoxelSnapshot ? t.restoreVoxelSnapshot(snap) : !1;
  },
  getVoxelState() {
    return t?.getVoxelState ? t.getVoxelState() : null;
  },
  exportBlueprintCode() {
    return t?.voxelPortals?.exportBlueprintCode?.() ?? null;
  },
  importBlueprintCode(code) {
    return t?.voxelPortals?.importBlueprintCode
      ? t.voxelPortals.importBlueprintCode(code)
      : { ok: !1, error: "not-ready" };
  },
  setKitGhostEnabled(on) {
    return t?.voxelPortals?.setKitGhostEnabled
      ? t.voxelPortals.setKitGhostEnabled(on)
      : !1;
  },
  getPhase1DebugInfo() {
    return {
      voxel: t?.voxelPortals?.getPhase1DebugInfo?.() ?? null,
      destruction: _destroy?.getDebugInfo?.() ?? null,
    };
  },
  setTimeFrozen(frozen) {
    return _destroy?.setTimeFrozen ? _destroy.setTimeFrozen(frozen) : !1;
  },
  isTimeFrozen() {
    return !!_destroy?.isTimeFrozen?.();
  },
  toggleTimeFrozen() {
    return _destroy?.toggleTimeFrozen ? _destroy.toggleTimeFrozen() : !1;
  },
  triggerSpellGesture(name, opts) {
    return _destroy?.triggerSpellGesture
      ? _destroy.triggerSpellGesture(name, opts)
      : { ok: !1, reason: "not-ready" };
  },
  getPhase2DebugInfo() {
    return {
      voxel: t?.voxelPortals?.getPhase2DebugInfo?.() ?? null,
      destruction: _destroy?.getDebugInfo?.() ?? null,
      timeFrozen: !!_destroy?.isTimeFrozen?.(),
      xrHasSpellHandler: !!s?.getState?.()?.spellHandlerAttached,
    };
  },
  carveSubvoxel(opts) {
    return t?.voxelPortals?.carveSubvoxel
      ? t.voxelPortals.carveSubvoxel(opts)
      : { ok: !1, reason: "not-ready" };
  },
  collapseMass() {
    return t?.voxelPortals?.collapseMass
      ? t.voxelPortals.collapseMass()
      : { moved: 0, beforeCount: 0, afterCount: 0 };
  },
  getPhase3DebugInfo() {
    return {
      voxel: t?.voxelPortals?.getPhase3DebugInfo?.() ?? null,
      destruction: _destroy?.getDebugInfo?.() ?? null,
    };
  },
  setArsenalMode(bool) {
    const on = !!bool;
    if (!on) stopArsenalHold();
    const res = _destroy ? _destroy.setArsenalMode(on) : !1;
    try {
      t?.exosuitRig?.setArsenalMode?.(res);
      if (res && _destroy) {
        const w = _destroy.getArsenalWeapon();
        if (w) t?.exosuitRig?.setArsenalWeapon?.(w.index);
      }
    } catch {}
    try { l.onWorldChange?.(P()); } catch {}
    return res;
  },
  setArsenalWeapon(indexOrId) {
    const w = _destroy ? _destroy.setArsenalWeapon(indexOrId) : null;
    if (w) {
      try { t?.exosuitRig?.setArsenalWeapon?.(w.index); } catch {}
    }
    return w;
  },
  setGoreMode(mode) {
    return _destroy ? _destroy.setGoreMode(mode) : "brutal";
  },
  fireArsenalWeapon(weaponId, opts) {
    const res = _destroy ? _destroy.fireWeapon(weaponId, opts) : { fired: !1, reason: "not-ready" };
    if (res?.fired) {
      try { t?.exosuitRig?.triggerArsenalFire?.(res.index, !!res.alt); } catch {}
    }
    return res;
  },
  populateTargets(count = 20) {
    return _destroy ? _destroy.populateTargets(count) : 0;
  },
  restoreWorld() {
    return _destroy ? _destroy.restoreWorld() : { restored: 0 };
  },
  getDestructionStats() {
    return _destroy ? _destroy.getStats() : { kills: 0, destroyed: 0, targetsAlive: 0, fracturedCount: 0 };
  },
  getExosuitDebugInfo() {
    return t?.getExosuitDebugInfo ? t.getExosuitDebugInfo() : null;
  },
  getPerfStats() {
    return t?.stats || null;
  },
  getTelemetry: P,
};
((window.__portalsBridge = l),
  typeof window.__resolvePortalsBridgeReady == "function"
    ? window.__resolvePortalsBridgeReady(l)
    : window.__portalsBridgeReady ||
      (window.__portalsBridgeReady = Promise.resolve(l)));
try {
  window.__onPortalsBridgeReady?.(l);
} catch (e) {
  console.warn("__onPortalsBridgeReady", e);
}
window.dispatchEvent(new CustomEvent("portals-bridge-ready", { detail: l }));
