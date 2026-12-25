import * as f from "three";
import {
  Post as qt,
  normalizePost as Tt,
  blendPost as Nt,
  POST_DEFAULTS as Pt,
} from "./post.js";
import { Portal as vt } from "./portal.js";
import { installSafeMath as jt } from "./safemath.js";
import {
  TIERS as yt,
  QUALITY_LEVELS as ft,
  Governor as Wt,
  guessTier as Ot,
  ratioFor as Xt,
  fovFor as Zt,
  isMobile as Gt,
} from "./quality.js";
import * as kt from "../kit/core.js";
import { setFloraPlayerPos } from "../kit/flora.js";
import { Extras as Ht } from "./extras.js";
import { StyleLens as Jt } from "./style.js";
import { Perf as Ut } from "./perf.js";
import { createAcoustics } from "./acoustics.js";
import { createPhysicsFx } from "./physics-fx.js";
import { createDebugDraw } from "./debug-draw.js";
import { createFpsExosuitRig } from "./fps-exosuit-rig.js";
import { PortalDimensionClash } from "./portal-clash.js";
import { PortalsPortalGun } from "./portal-gun-portals.js";
import { VoxelPortalsManager } from "./voxel-portals.js";
import {
  tierOf as Kt,
  poolOf as Bt,
  pickNext as $t,
  tourNext as Rt,
  seriesNext as St,
  lastUnseen as te,
  firstWorld as ee,
} from "./pick.js";
const {
    clamp: _,
    smoothstep: O,
    bell: se,
    makeRng: _t,
    makeNoise: ie,
    hashSeed: ct,
  } = kt,
  gt = new f.Vector3(),
  K = new f.Vector3(),
  A = new f.Vector3(),
  xt = new f.Vector3(),
  ot = new f.Vector3(),
  Ft = new f.Vector3(),
  zt = new f.Vector3(),
  pt = new f.Matrix4(),
  tt = new f.Quaternion(),
  G = new f.Vector3(),
  re = new f.Matrix4(),
  dt = new f.Matrix4(),
  ae = new f.Quaternion(),
  et = new f.Matrix4(),
  It = new f.Euler(),
  N = new f.Vector4(),
  ut = new f.Vector3(),
  Mt = new f.Vector3(0, 1, 0),
  D = new f.Euler(0, 0, 0, "YXZ"),
  X = new f.Vector3(),
  nt = new f.Vector3(),
  H = new f.Vector3(),
  ht = new f.Vector3(),
  lt = new f.Vector3(),
  st = new f.Vector3(),
  it = new f.Vector3(),
  Lt = new f.Quaternion(),
  Et = new f.Matrix4();
function oe(B, t, s, e = 1.15) {
  const i = (B?.hx || 7) * e,
    r = (B?.hy || 7) * e;
  if (B?.shape === "rect") return Math.abs(t) <= i && Math.abs(s) <= r;
  if (B?.shape === "arch") {
    const a = r - i;
    return s <= a ? Math.abs(t) <= i && s >= -r : Math.hypot(t, s - a) <= i;
  }
  return Math.hypot(t, s) <= i;
}
const ne = (30 * Math.PI) / 180,
  he = (60 * Math.PI) / 180,
  mt = new f.Quaternion(),
  le = (60 * Math.PI) / 180,
  fe = 12,
  bt = new f.Vector3(),
  Vt = new f.Quaternion(),
  Dt = new f.Matrix4(),
  ce = new f.Vector3(),
  Yt = (150 * Math.PI) / 180,
  Ct = 1,
  Qt = 4,
  At = 0.15;
function pe(B) {
  const s = new Float32Array(65);
  let e = 0;
  for (let r = 0; r <= 64; r++) {
    let a;
    try {
      a = +B(r / 64);
    } catch {
      a = 1;
    }
    s[r] = Number.isFinite(a) ? _(a, 0.35, 2.5) : 1;
  }
  for (let r = 0; r < 64; r++) e += 2 / (s[r] + s[r + 1]);
  const i = e / 64;
  return (r) => {
    const a = _(r, 0, 1) * 64,
      n = Math.min(63, Math.floor(a));
    return (s[n] + (s[n + 1] - s[n]) * (a - n)) * i;
  };
}
class de {
  constructor(t) {
    ((this.rect = new f.Vector4(0, 0, 1, 1)),
      (this.matrix = new f.Matrix4()),
      (this.gain = new f.Vector3(1, 1, 1)),
      (this.used = !1),
      (this._blank = this._tex = t),
      (this._live = !1));
  }
  get texture() {
    return ((this.used = !0), this._tex);
  }
  get live() {
    return ((this.used = !0), this._live);
  }
  set(t) {
    ((this._tex = t || this._blank),
      (this._live = !!t),
      t || this.gain.set(1, 1, 1));
  }
}
class ve {
  constructor(t, s, e = {}) {
    ((this.registry = s),
      (this.opts = e),
      (this.settings = {
        speed: 1,
        strangeness: 0.5,
        paused: !1,
        ride: "auto",
        companion: "auto",
        style: "auto",
        styleStrength: 1,
        kinds: null,
        calmOnly: !1,
        hour: "any",
        order: "new",
        camera: e.camera === "steady" ? "steady" : "sweeping",
      }),
      (this.calm = this.settings.camera === "steady" ? 1 : 0),
      (this.events = { world: () => {}, status: () => {}, quality: () => {} }));
    const i = (this.renderer = new f.WebGLRenderer({
      canvas: t,
      antialias: !1,
      alpha: !0,
      stencil: !1,
      powerPreference: "high-performance",
      preserveDrawingBuffer: e.preserveDrawingBuffer !== !1,
      xrCompatible: !0,
    }));
    if (
      (i.setClearColor(0, 1),
      jt(i, e.safeMath),
      (i.toneMapping = f.NoToneMapping),
      (i.shadowMap.enabled = !0),
      (i.shadowMap.type = f.PCFShadowMap),
      e.provoking !== !1)
    )
      try {
        const a = i.getContext(),
          n = a.getExtension("WEBGL_provoking_vertex");
        ((this.firstCorner = !!n),
          n && n.provokingVertexWEBGL(n.FIRST_VERTEX_CONVENTION_WEBGL));
      } catch {}
    ((i.info.autoReset = !1),
      (i.debug.checkShaderErrors = e.checkShaders === !0),
      (this.perf = new Ut()),
      (this._dprCap = e.dpr > 0 ? +e.dpr : 0),
      (this.w = Math.max(2, Math.round(e.width || window.innerWidth || 2))),
      (this.h = Math.max(2, Math.round(e.height || window.innerHeight || 2))),
      (this.fixedPR = e.pixelRatio || 0),
      (this.fixedSamples = e.samples),
      (this.autoGuess = e.freeze || this.fixedPR ? "high" : Ot(i)),
      (this.qualitySetting = ft.includes(e.quality) ? e.quality : "auto"),
      (this.tier =
        this.qualitySetting === "auto"
          ? ft.includes(e.autoTier)
            ? e.autoTier
            : this.autoGuess
          : this.qualitySetting),
      (this.mobile = Gt()),
      (this.gov = new Wt()),
      this._limits(),
      (this.pr = this.maxPR));
    const r = i.extensions;
    ((this.rtType =
      r.has("EXT_color_buffer_float") || r.has("EXT_color_buffer_half_float")
        ? f.HalfFloatType
        : f.UnsignedByteType),
      (this.floatLinear = r.has("OES_texture_float_linear")),
      i.setPixelRatio(this.pr),
      i.setSize(this.w, this.h, !1),
      (this.camera = new f.PerspectiveCamera(
        Pt.fov,
        this.w / this.h,
        0.3,
        4e3,
      )),
      (this.portalCam = new f.PerspectiveCamera(
        Pt.fov,
        this.w / this.h,
        0.3,
        4e3,
      )),
      (this.portalCam.matrixAutoUpdate = !1),
      (this.samples = this._samplesFor(this.tier)),
      (this.post = new qt(
        i,
        this.w,
        this.h,
        this.pr,
        this.samples,
        this.rtType,
      )),
      (this.portalRT = this._makePortalRT()),
      (this._blank = new f.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)),
      (this._blank.needsUpdate = !0),
      (this._warmRT = new f.WebGLRenderTarget(16, 16, { type: this.rtType })),
      (this._warmCam = new f.PerspectiveCamera(60, 1, 0.3, 4e3)),
      this._warmCam.layers.set(31),
      (this._postReady =
        e.prepare === !1 ? null : this.post.prewarm(this._warmRT, this.camera)),
      (this.postNow = Tt()),
      (this.camQuat = new f.Quaternion()),
      (this.camInit = !1),
      (this.arrived = 1 / 0),
      (this.time = 0),
      (this.speed = 0),
      (this.blend = 0),
      (this.reveal = 0),
      (this.fade = 0),
      (this.cur = null),
      (this.next = null),
      (this.count = 0),
      (this._waiters = []),
      (this._trash = []),
      (this._slice = -1e9),
      (this.session = e.seed ?? Math.floor(Math.random() * 1e9)),
      (this.pickRng = _t(ct("pick:" + this.session))),
      (this.bags = [[], [], []]),
      (this.visits = {}),
      (this.lastId = null),
      (this.recent = []),
      (this.boost = 0),
      (this.series = null),
      (this.seriesFailed = new Set()),
      (this.seen = e.seen || null),
      (this.extras = new Ht(this)),
      (this.style = new Jt(this)),
      (this.stats = {}),
      (this.fps = 0),
      (this.frameCount = 0),
      (this.worldCount = 0),
      (this.audioSpeedMult = 1),
      (this.audioFovPulse = 0),
      (this.effectiveSpeed = this.settings.speed),
      (this._wantBoost = !1),
      (this._urgentLoad = !1),
      (this._jumpSeq = 0),
      (this._sleeping = !1),
      (this._disposed = !1),
      (this._rafId = 0),
      (this._queueTimer = 0),
      (this.activeJourney = null),
      (this.lookYaw = 0),
      (this.lookPitch = 0),
      (this.targetLookYaw = 0),
      (this.targetLookPitch = 0),
      (this.freeFly = !1),
      (this.flySpeed = 1),
      (this.flyKeys = {
        forward: !1,
        back: !1,
        left: !1,
        right: !1,
        up: !1,
        down: !1,
        turbo: !1,
        slow: !1,
        jump: !1,
        crouch: !1,
      }),
      (this.freePos = new f.Vector3()),
      (this.freeVel = new f.Vector3()),
      (this.freeQuat = new f.Quaternion()),
      (this.freeYaw = 0),
      (this.freePitch = 0),
      (this.prevPortalZ = null),
      (this.fpsRig = null),
      (this._edenWorldRef = null),
      (this._desktopInEden = !1),
      (this.acoustics = createAcoustics()),
      (this.physicsFx = createPhysicsFx({
        onEvent: (ev) => {
          if (ev.type === "shatter") {
            this.fpsRig?.addTrauma?.(0.32);
            this.post?.triggerSonarPulse?.();
          }
          this.acoustics?.playFoley?.(ev, this.camera?.position, this.fpsRig?.getBvh?.());
        },
      })),
      (this.debugDraw = createDebugDraw()),
      (this.exosuitRig = createFpsExosuitRig()),
      (this.portalClash = new PortalDimensionClash(this)),
      (this.portalGun = new PortalsPortalGun(this, this.portalClash)),
      (this.voxelPortals = new VoxelPortalsManager(this)),
      (this._isQuest3 = !!this.voxelPortals.isQuest3),
      (this.audioKick = 0),
      (this.audioBass = 0),
      (this.audioEnergy = 0),
      (this._audioState = { kick: 0, bass: 0, energy: 0 }),
      (this.fpsHeadBobEnabled = !0),
      (this.fpsCustomFov = null),
      (this._perfSub = { physicsMs: 0, acousticsMs: 0, renderMs: 0, frameMs: 16.6 }),
      (this.portalDist = 0),
      (this.portalBearing = 0),
      (this.portalPitch = 0),
      (this.portalInFront = !0),
      (this.camPos = [0, 0, 0]),
      (this._onResize = () => this._resize()),
      (this._onContextLost = (a) => {
        (a.preventDefault(),
          (this.lost = !0),
          this.events.status({ lost: !0 }));
      }),
      (this._onContextRestored = () => {
        ((this.lost = !1), this.events.status({ restored: !0 }));
      }),
      window.addEventListener("resize", this._onResize),
      t.addEventListener("webglcontextlost", this._onContextLost),
      t.addEventListener("webglcontextrestored", this._onContextRestored),
      (this._last = performance.now()),
      (this._tick = this._tick.bind(this)),
      (this._rafId = requestAnimationFrame(this._tick)));
  }
  _makePortalRT() {
    const t = new f.WebGLRenderTarget(
      Math.max(2, Math.floor(this.w * this.pr)),
      Math.max(2, Math.floor(this.h * this.pr)),
      { type: this.rtType, samples: this.samples },
    );
    return ((t.scissorTest = !0), t);
  }
  _feedBuf(t) {
    return t.feedRT && !t.full ? t.feedRT : this.portalRT;
  }
  _fitFeed(t) {
    const s = t.feedRT,
      e = Math.max(2, Math.round(this.portalRT.width * t.feedScale)),
      i = Math.max(2, Math.round(this.portalRT.height * t.feedScale));
    ((s.width !== e || s.height !== i) && s.setSize(e, i),
      s.samples !== this.samples && ((s.samples = this.samples), s.dispose()));
  }
  _own(t) {
    return (
      t === this.portalRT.texture ||
      t === this._blank ||
      !!t?.userData?.sharedVoxelTex ||
      (this.voxelPortals && t === this.voxelPortals.hydraTex)
    );
  }
  _samplesFor(t) {
    return (
      this.fixedSamples ??
      (this.mobile && (t === "low" || t === "medium") ? 0 : yt[t].samples)
    );
  }
  _limits() {
    const t = yt[this.tier],
      s = this._dprCap > 0 ? this._dprCap : 1 / 0;
    ((this.maxPR = Math.min(s, this.fixedPR || Xt(this.tier, this.w, this.h))),
      (this.minPR = Math.min(
        this.maxPR,
        this.fixedPR || Math.max(0.35, this.maxPR * t.floor),
      )),
      (this.adaptive = !this.fixedPR && !this.opts.freeze && t.adapt));
  }
  resize(t, s, e) {
    if (this._disposed) return;
    const i = Math.max(2, Math.round(t || window.innerWidth || this.w || 2)),
      r = Math.max(2, Math.round(s || window.innerHeight || this.h || 2));
    e > 0 && (this._dprCap = +e);
    const a = this.maxPR || 1,
      n = _((this.pr || a) / a, 0.35, 1);
    ((this.w = i),
      (this.h = r),
      this._limits(),
      (this.pr = _(this.maxPR * n, this.minPR, this.maxPR)),
      this.renderer.setPixelRatio(this.pr),
      this.renderer.setSize(i, r, !1),
      this.post.setSize(i, r, this.pr),
      this.portalRT.setSize(
        Math.max(2, Math.floor(i * this.pr)),
        Math.max(2, Math.floor(r * this.pr)),
      ),
      (this.camera.aspect = this.portalCam.aspect = i / r),
      this.camera.updateProjectionMatrix(),
      this.portalCam.updateProjectionMatrix());
  }
  _resize(t) {
    if (this._disposed) return;
    const s = window.innerWidth || this.w,
      e = window.innerHeight || this.h;
    if (!(!t && s === this.w && e === this.h) && !(s < 2 || e < 2)) {
      if (s !== this.w || e !== this.h) {
        const i = this.maxPR || 1,
          r = _((this.pr || i) / i, 0.35, 1);
        ((this.w = s),
          (this.h = e),
          this._limits(),
          (this.pr = _(this.maxPR * r, this.minPR, this.maxPR)));
      }
      (this.renderer.setPixelRatio(this.pr),
        this.renderer.setSize(s, e, !1),
        this.post.setSize(s, e, this.pr),
        this.portalRT.setSize(
          Math.max(2, Math.floor(s * this.pr)),
          Math.max(2, Math.floor(e * this.pr)),
        ),
        (this.camera.aspect = this.portalCam.aspect = s / e),
        this.camera.updateProjectionMatrix(),
        this.portalCam.updateProjectionMatrix());
    }
  }
  setActive(t) {
    if (this._disposed) return;
    if (!!t) {
      if (!this._sleeping && this._rafId) return;
      ((this._sleeping = !1),
        (this._last = performance.now()),
        (this.perf.skip = 3),
        this._resize(!0),
        this._rafId || (this._rafId = requestAnimationFrame(this._tick)));
    } else {
      if (this._sleeping) return;
      ((this._sleeping = !0),
        this._rafId && (cancelAnimationFrame(this._rafId), (this._rafId = 0)));
    }
  }
  dispose() {
    if (this._disposed) return;
    ((this._disposed = !0),
      (this._sleeping = !0),
      this._rafId && (cancelAnimationFrame(this._rafId), (this._rafId = 0)),
      this._queueTimer &&
        (clearTimeout(this._queueTimer), (this._queueTimer = 0)),
      window.removeEventListener("resize", this._onResize));
    const t = this.renderer?.domElement;
    t &&
      (t.removeEventListener("webglcontextlost", this._onContextLost),
      t.removeEventListener("webglcontextrestored", this._onContextRestored));
    try {
      this.perf?.dispose?.();
    } catch {}
    try {
      this.voxelPortals?.detachFromScene?.();
    } catch {}
    if (this.cur) {
      try {
        this._dispose(this.cur);
      } catch {}
      this.cur = null;
    }
    if (this.next && this.next.ready)
      try {
        this._dispose(this.next);
      } catch {}
    this.next = null;
    for (const s of this._trash)
      try {
        if (s.list) for (; s.list.length;) this._free(s.list.pop());
        else s.W && this._dispose(s.W);
      } catch {}
    if (((this._trash.length = 0), this.extras)) {
      for (const s of ["ride", "comp"])
        if (this.extras[s]) {
          try {
            this.extras._free(this.extras[s]);
          } catch {}
          this.extras[s] = null;
        }
    }
    if (this.style && this.style.passes) {
      for (const s of this.style.passes.values())
        try {
          (s.material?.dispose(), s._fsQuad?.dispose?.());
        } catch {}
      this.style.passes.clear();
    }
    if (this.post)
      try {
        (this.post.composer?.renderTarget1?.dispose(),
          this.post.composer?.renderTarget2?.dispose(),
          this.post.bloom?.dispose?.(),
          this.post.final?.material?.dispose(),
          this.post.final?._fsQuad?.dispose?.(),
          this.post.guard?.material?.dispose(),
          this.post.guard?._fsQuad?.dispose?.());
      } catch {}
    try {
      this.voxelPortals?.dispose?.();
    } catch {}
    try {
      this.portalGun?.dispose?.();
    } catch {}
    try {
      this.portalClash?.dispose ? this.portalClash.dispose() : this.portalClash?.clear?.();
    } catch {}
    try {
      this.physicsFx?.dispose?.();
    } catch {}
    try {
      this.debugDraw?.dispose?.();
    } catch {}
    try {
      this.exosuitRig?.dispose?.();
    } catch {}
    try {
      this.fpsRig?.dispose?.();
    } catch {}
    try {
      this.acoustics?.dispose?.();
      this.acoustics?.setAudio?.(null);
    } catch {}
    try {
      this.portalRT?.dispose();
    } catch {}
    try {
      this._warmRT?.dispose();
    } catch {}
    try {
      this._badRT?.dispose();
    } catch {}
    try {
      this._blank?.dispose();
    } catch {}
    try {
      this.renderer?.dispose();
    } catch {}
    this._waiters.length = 0;
  }
  _yield(t) {
    const s = this.cur,
      isFpsOrVr = !!(this.freeFly || (this.renderer.xr && this.renderer.xr.isPresenting)),
      rawBudget = this._budget(),
      e =
        s && s.def.antechamber
          ? this._anteMs()
          : this._urgentLoad
            ? Math.min(18, rawBudget)
            : isFpsOrVr
              ? Math.min(2.2, Math.max(0.8, rawBudget * 0.45))
              : Math.min(6, rawBudget);
    if (performance.now() - this._slice < e) return Promise.resolve();
    const i = this._sleeping
      ? new Promise((r) => setTimeout(r, 0))
      : new Promise((r) => this._waiters.push(r));
    return t && t.length
      ? i.then(() => {
          const r = t[0];
          r && r() !== !1 && t.shift();
        })
      : i;
  }
  _frame() {
    return this._sleeping
      ? new Promise((t) => setTimeout(t, 0))
      : new Promise((t) => this._waiters.push(t));
  }
  _anteMs() {
    return Math.max(12, (this._gap || 16.7) * 0.5);
  }
  _tier(t) {
    return Kt(t);
  }
  _pool() {
    return Bt(this);
  }
  _pick() {
    return $t(this);
  }
  _complete(t) {
    const s = this._saidAll ? 0 : te(this, t);
    s && ((this._saidAll = !0), this.events.allSeen?.(s, t));
  }
  _first(t) {
    const s = ee(this, t || this.registry);
    return (s && this._complete(s), s);
  }
  async _load(t, s, e = !1) {
    const i = {
      def: t,
      seed: s,
      ready: !1,
      time: 0,
      dist: 0,
      view: new de(this._blank),
      flight: { rate: 1 },
    };
    let r = performance.now();
    const a = [],
      n = {
        THREE: f,
        core: kt,
        seed: s,
        rng: _t(s),
        noise: ie(s ^ 1540483477),
        renderer: this.renderer,
        index: this.count,
        aspect: this.w / this.h,
        yield: () => this._yield(a),
        frame: () => this._frame(),
        portalView: i.view,
        through: e ? !1 : !!this.cur,
        quality: {
          level: this.tier,
          detail: yt[this.tier].detail,
          mobile: this.mobile,
        },
        flight: i.flight,
        from:
          this.cur && !this.cur.def.antechamber
            ? { id: this.cur.def.id, def: this.cur.def, world: this.cur.world }
            : null,
        suite: Array.isArray(t.suite)
          ? { id: t.suite[0], part: t.suite[1], of: t.suite[2] }
          : null,
        getHydraTexture: () => this.getHydraTexture(),
        getAudio: () => this._audioState || { kick: 0, bass: 0, energy: 0 },
        isQuest3: !!this._isQuest3,
      },
      l = _t(ct(s + ":vary"));
    let x =
      (this.opts && this.opts.tourHours ? this.opts.tourHours[t.id] : void 0) ||
      this.settings.hour ||
      "any";
    if (x === "clock") {
      const o = new Date().getHours();
      x =
        o < 5
          ? "night"
          : o < 8
            ? "dawn"
            : o < 16
              ? "day"
              : o < 20
                ? "golden"
                : "night";
    }
    n.vary = {
      hour: x,
      rare: l.chance(0.125),
      density: l.range(0.7, 1.3),
      mood: l(),
    };
    const p = this.perf,
      y = (o) => p.setPhase(o ? o + ":" + t.id : "");
    if (!t.build) {
      y("fetch");
      const o = await t.load();
      ((t = i.def =
        {
          ...t,
          ...o.default,
          name: t.name || o.default.name,
          ownName: o.default.name,
          suite: t.suite,
          next: t.next,
          member: t.member,
        }),
        (r = performance.now()));
    }
    if (
      (this._flora ||
        (this._flora = import("../kit/flora.js")
          .then((o) => (this._floraKit = o))
          .catch(() => null)),
      !this._leafDrawn)
    ) {
      const o = performance.now();
      if (
        (this._floraKit || (await new Promise((w) => setTimeout(w, 0))),
        this._floraKit)
      ) {
        y("leaf");
        try {
          this._leafDrawn = await this._floraKit.prepareLeafTexture(
            {},
            () => this._yield(),
            2,
          );
        } catch (w) {
          ((this._leafDrawn = !0), console.warn("leaf picture", w));
        }
      }
      r += performance.now() - o;
    }
    y("build");
    const S = p.longs.length;
    i.ctx = n;
    let v;
    this.renderer.kitDefer = a;
    try {
      v = await t.build(n);
      for (let o = 0; a.length;)
        (await this._frame(), a[0](o > 300) === !1 ? o++ : a.shift());
    } finally {
      (y(""), this.renderer.kitDefer === a && (this.renderer.kitDefer = null));
    }
    ((i.jsMs = performance.now() - r),
      (i.stepMs = p.longs.slice(S).reduce((o, w) => Math.max(o, w.ms), 0)),
      (i.world = v),
      (i.scene = v.scene),
      (i.path = v.path),
      (i.duration = v.duration ?? 40),
      (i.pace = typeof v.pace == "function" ? pe(v.pace) : null),
      (i.post = Tt(v.post)));
    const m = v.camera || {};
    if (
      ((i.cam = {
        nearThrough:
          m.nearThrough > 0
            ? +m.nearThrough
            : t.nearThrough > 0
              ? +t.nearThrough
              : null,
        near: m.near ?? 0.3,
        far: m.far ?? 4e3,
        fov: m.fov ?? i.post.fov,
        ahead: m.lookAhead ?? _(i.path.length * 0.05, 8, 40),
        sway: m.sway ?? 1,
        bank: m.bank ?? 1,
        lookArc: m.lookArc === !0,
      }),
      (i.post.fov = i.cam.fov),
      (i.pois = v.pois || []),
      (i.entry = i.path.frameAt(0)),
      (i.exit = i.path.frameAt(1, void 0, v.portal?.tilt === !0)),
      (i.exitInv = i.exit.clone().invert()),
      (i.portalSpec = { ...(v.portal || {}) }),
      this.opts.portalStyle
        ? (i.portalSpec.style = this.opts.portalStyle)
        : !i.portalSpec.style &&
          vt.pickStyle &&
          !this.opts.freeze &&
          !this.opts.single &&
          (i.portalSpec.style = vt.pickStyle(_t(ct(s + ":portal")), t)),
      (i.portal = new vt(i.portalSpec)),
      i.portal.place(i.exit),
      i.scene.add(i.portal.group),
      (i.feed = !!i.portalSpec.feed),
      (i.feedScale = _(+i.portalSpec.feedScale || 0.5, 0.1, 1)),
      i.feed)
    ) {
      i.feedScale < 1 &&
        ((i.feedRT = new f.WebGLRenderTarget(2, 2, {
          type: this.rtType,
          samples: this.samples,
        })),
        this._fitFeed(i));
      try {
        (i.feedRT && this.renderer.initRenderTarget(i.feedRT),
          this.renderer.initRenderTarget(this.portalRT),
          this.renderer.setRenderTarget(null));
      } catch {}
    }
    (i.portal.setTexture((i.feedRT || this.portalRT).texture),
      (i.revealDist =
        i.portalSpec.revealDistance ?? Math.min(i.path.length * 0.5, 320)),
      (i.drawWithin =
        !i.feed &&
        typeof i.portalSpec.drawWithin == "number" &&
        isFinite(i.portalSpec.drawWithin)
          ? i.portalSpec.drawWithin
          : null),
      i.drawWithin != null &&
        (i.portal.group.visible = i.path.length <= i.drawWithin),
      (i.drawIn =
        i.drawWithin != null && i.path.length > i.drawWithin
          ? typeof i.portalSpec.drawIn == "number" &&
            isFinite(i.portalSpec.drawIn)
            ? Math.max(0, Math.min(14, i.portalSpec.drawIn))
            : Math.max(1, Math.min(14, i.drawWithin * 0.25))
          : 0),
      (i.media = v.media || t.media || ["air"]),
      this._fit(i.scene));
    try {
      await this.extras.prepare(i, this.cur);
    } catch (o) {
      console.warn("extras", o);
    }
    try {
      t.antechamber || (await this.style.prepare(i));
    } catch (o) {
      console.warn("style", o);
    }
    if ((await this._frame(), this.opts.prepare === !1)) {
      y("compile");
      try {
        await this.renderer.compileAsync(i.scene, this.camera);
      } catch (o) {
        console.warn("compile", o);
      }
      y("");
    } else
      try {
        await this._prepare(i);
      } catch (o) {
        console.warn("prepare", o);
      } finally {
        y("");
      }
    for (const o of i.xwarm || []) o.removeFromParent();
    return (
      (i.buildMs = performance.now() - r),
      (i.ready = !0),
      p.load(
        (i.loadRec = {
          id: t.id,
          build: Math.round(i.jsMs),
          step: i.stepMs,
          compile: Math.round(i.compileMs || 0),
          programs: i.programs || 0,
          warm: Math.round(i.warmMs || 0),
          objects: i.objects || 0,
          late: (i.late || []).length,
        }),
      ),
      i
    );
  }
  _budget() {
    const t = this.cur;
    if (
      !t ||
      this._urgentLoad ||
      this._wantBoost ||
      this.opts.freeze ||
      this.opts.hold ||
      this.settings.paused
    )
      return 1e9;
    if (t.def.antechamber) return this._gap > 100 ? 1e9 : this._anteMs();
    const s = this.freeFly ? this.portalDist : t.path.length - t.dist,
      e = Math.max(
        1,
        this.freeFly ? Math.max(this.freeVel.length(), 10) : this.speed,
      ),
      i = (s - 45) / e;
    return s < 25 || i < 1.5 ? 1e9 : s < t.revealDist * 1.2 || i < 6 ? 10 : 4;
  }
  async _prepare(t) {
    const s = this.renderer,
      e = t.scene,
      i = this.perf,
      r = t.def.id,
      a = [],
      n = [];
    (e.updateMatrixWorld(!0),
      e.traverse((h) => {
        (h.isMesh || h.isPoints || h.isLine || h.isSprite) && a.push(h);
      }),
      e.traverseVisible((h) => {
        h.isLight && n.push(h);
      }));
    const l = (h) =>
      h.onBeforeRender !== f.Object3D.prototype.onBeforeRender ? 1 : 0;
    a.sort((h, u) => l(h) - l(u));
    const R = n
      .filter((h) => h.shadow && h.shadow.autoUpdate === !1)
      .map((h) => [h.shadow, h.shadow.needsUpdate]);
    ((t.objects = a.length), i.setPhase("compile:" + r));
    let x = performance.now(),
      p = 0;
    const y = new Set(s.info.programs),
      S = {
        traverseVisible() {},
        traverse: (h) => {
          const u = performance.now(),
            z = this._budget();
          for (; p < a.length;) {
            try {
              h(a[p++]);
            } catch (b) {
              console.warn("compile", r, b);
            }
            if (performance.now() - u > z) break;
          }
        },
      };
    for (; p < a.length;) {
      s.setRenderTarget(this._warmRT);
      try {
        s.compile(S, this.camera, e);
      } finally {
        s.setRenderTarget(null);
      }
      p < a.length && (await this._frame());
    }
    await this._shadowPrograms(t, a, n);
    const v = s.info.programs.filter((h) => !y.has(h));
    t.programs = v.length;
    for (let h = 0; h < 2400; h++) {
      if (this._disposed) return;
      let u = 0;
      for (const z of v)
        try {
          z.isReady() || u++;
        } catch {}
      if (!u) break;
      await new Promise((z) => setTimeout(z, 25));
    }
    ((t.compileMs = performance.now() - x),
      i.setPhase("warm:" + r),
      (x = performance.now()));
    const m = new Set(),
      o = (h) => {
        if (h) {
          if (Array.isArray(h)) {
            for (const u of h) o(u);
            return;
          }
          h.isTexture &&
            !h.isRenderTargetTexture &&
            !h.isDepthTexture &&
            !h.isFramebufferTexture &&
            !h.isVideoTexture &&
            h.image &&
            h !== this.portalRT.texture &&
            m.add(h);
        }
      };
    for (const h of a)
      for (const u of Array.isArray(h.material) ? h.material : [h.material])
        if (u) {
          for (const z in u) {
            const b = u[z];
            b && b.isTexture && o(b);
          }
          if (u.uniforms) for (const z in u.uniforms) o(u.uniforms[z]?.value);
        }
    (o(e.background), o(e.environment));
    let w = 0,
      F = performance.now();
    for (const h of m) {
      const u = Array.isArray(h.image) ? h.image[0] : h.image,
        z =
          ((u && u.width) || 1) *
          ((u && u.height) || 1) *
          (h.isCubeTexture ? 6 : 1) *
          ((u && u.depth) || 1);
      w &&
        this._budget() < 1e6 &&
        (w + z > 12e5 || performance.now() - F > this._budget()) &&
        (await this._frame(), (w = 0), (F = performance.now()));
      try {
        s.initTexture(h);
      } catch {}
      w += z;
    }
    w && (await this._frame());
    const d = this._warmCam;
    (t.entry.decompose(d.position, d.quaternion, d.scale),
      d.scale.set(1, 1, 1),
      (d.near = t.cam.near),
      (d.far = t.cam.far),
      d.updateProjectionMatrix(),
      d.updateMatrixWorld(!0));
    const g = (h) => {
        const u = h.geometry;
        return (
          (u
            ? u.index
              ? u.index.count
              : u.attributes?.position?.count || 0
            : 0) * (h.isInstancedMesh ? Math.min(Math.max(1, h.count), 64) : 1)
        );
      },
      Q = (h) => {
        const u = Array.isArray(h.material) ? h.material[0] : h.material;
        return (h.name || (u && (u.name || u.type)) || h.type || "").slice(
          0,
          40,
        );
      };
    let k = 0,
      L = 4;
    for (; k < a.length;) {
      const h = this._budget(),
        u = h < 1e6;
      F = performance.now();
      const z = n.map((b) => b.layers.mask);
      for (const b of n) b.layers.enable(31);
      try {
        do {
          const b = [],
            Y = performance.now();
          let q = 0;
          for (
            ;
            k < a.length && b.length < (u ? Math.min(L, 3) : L) && q < 15e4;
          ) {
            const W = a[k++];
            (b.push(W), (q += g(W)));
          }
          (u && i.setPhase("warm:" + r + ":" + Q(b[0])),
            this._warmDraw(e, d, b));
          const U = performance.now() - Y;
          L =
            U > h * 2
              ? Math.max(1, L >> 1)
              : U < h * 0.5
                ? Math.min(8, L + 1)
                : L;
        } while (!u && k < a.length && performance.now() - F < h);
      } finally {
        n.forEach((b, Y) => {
          b.layers.mask = z[Y];
        });
        for (const [b, Y] of R) b.needsUpdate = Y;
      }
      u ? await this._gpuIdle() : k < a.length && (await this._frame());
    }
    ((t.warmMs = performance.now() - x),
      (t.late = s.info.programs
        .filter((h) => !y.has(h) && !v.includes(h))
        .map((h) => h.name || "?")),
      i.setPhase(""));
  }
  async _shadowPrograms(t, s, e) {
    const i = this.renderer,
      r = (t.depthMats = []);
    if (!i.shadowMap.enabled) return;
    const a = e.some((o) => o.castShadow && !o.isPointLight),
      n = e.some((o) => o.castShadow && o.isPointLight);
    if (!a && !n) return;
    const l = i.shadowMap.type === f.VSMShadowMap,
      R = {
        [f.FrontSide]: f.BackSide,
        [f.BackSide]: f.FrontSide,
        [f.DoubleSide]: f.DoubleSide,
      },
      x = [],
      p = new Set(),
      y = (o) => (o ? o.uuid : 0);
    for (const o of s) {
      if (
        !(o.isMesh || o.isLine || o.isPoints) ||
        !(o.castShadow || (o.receiveShadow && l))
      )
        continue;
      const w = o.geometry;
      if (!w || !w.attributes) continue;
      const F = [
        o.type,
        o.isInstancedMesh ? 1 : 0,
        o.instanceColor ? 1 : 0,
        o.morphTexture ? 1 : 0,
        o.isSkinnedMesh ? 1 : 0,
        o.isBatchedMesh ? 1 : 0,
        Object.keys(w.attributes).sort().join(","),
        w.attributes.color ? w.attributes.color.itemSize : 0,
        Object.keys(w.morphAttributes || {})
          .sort()
          .join(","),
        w.morphTargetsRelative ? 1 : 0,
      ].join("|");
      for (const d of Array.isArray(o.material) ? o.material : [o.material])
        if (d)
          for (const g of [!1, !0]) {
            if (g ? !n : !a) continue;
            const Q = g ? o.customDistanceMaterial : o.customDepthMaterial,
              k =
                d.shadowSide !== null && d.shadowSide !== void 0
                  ? d.shadowSide
                  : l
                    ? d.side
                    : R[d.side],
              L = [
                F,
                g ? 1 : 0,
                y(Q),
                k,
                d.wireframe ? 1 : 0,
                y(d.alphaMap),
                d.alphaTest > 0 ? 1 : 0,
                y(d.map),
                d.clipShadows ? 1 : 0,
                y(d.displacementMap),
                d.displacementScale !== 0 ? 1 : 0,
              ].join("|");
            if (p.has(L)) continue;
            p.add(L);
            const h =
              Q !== void 0
                ? Q
                : g
                  ? new f.MeshDistanceMaterial()
                  : new f.MeshDepthMaterial({
                      depthPacking: f.RGBADepthPacking,
                    });
            (Q === void 0 && r.push(h),
              (h.wireframe = d.wireframe),
              (h.side = k),
              (h.alphaMap = d.alphaMap),
              (h.alphaTest = d.alphaTest),
              (h.map = d.map),
              (h.clipShadows = d.clipShadows),
              (h.clippingPlanes = d.clippingPlanes),
              (h.clipIntersection = d.clipIntersection),
              (h.displacementMap = d.displacementMap),
              (h.displacementScale = d.displacementScale),
              (h.displacementBias = d.displacementBias),
              (h.wireframeLinewidth = d.wireframeLinewidth),
              (h.linewidth = d.linewidth),
              x.push(Object.create(o, { material: { value: h } })));
          }
    }
    if (!x.length) return;
    const S = this._noScene || (this._noScene = new f.Scene());
    let v = 0;
    const m = {
      traverseVisible: (o) => {
        for (const w of e) o(w);
      },
      traverse: (o) => {
        const w = performance.now(),
          F = this._budget();
        for (; v < x.length;) {
          try {
            o(x[v++]);
          } catch (d) {
            console.warn("compile depth", t.def.id, d);
          }
          if (performance.now() - w > F) break;
        }
      },
    };
    for (; v < x.length;) {
      i.setRenderTarget(this._warmRT);
      try {
        i.compile(m, this.camera, S);
      } catch (o) {
        (console.warn("compile depth", t.def.id, o), (v = x.length));
      } finally {
        i.setRenderTarget(null);
      }
      v < x.length && (await this._frame());
    }
    try {
      i.compile({ traverseVisible() {}, traverse() {} }, this.camera, S);
    } catch {}
  }
  async _gpuIdle() {
    const t = this.renderer.getContext();
    if (!t.fenceSync) return this._frame();
    const s = t.fenceSync(t.SYNC_GPU_COMMANDS_COMPLETE, 0);
    t.flush();
    try {
      for (
        let e = 0;
        e < 900 &&
        (await this._frame(),
        !(
          this._budget() >= 1e6 ||
          t.clientWaitSync(s, 0, 0) !== t.TIMEOUT_EXPIRED
        ));
        e++
      );
    } finally {
      t.deleteSync(s);
    }
  }
  _warmDraw(t, s, e) {
    const i = this.renderer,
      r = [],
      a = [];
    for (const n of e) {
      (r.push(n.layers.mask, n.frustumCulled),
        n.layers.enable(31),
        (n.frustumCulled = !1));
      for (let l = n; l; l = l.parent)
        l.visible === !1 && ((l.visible = !0), a.push(l));
    }
    i.setRenderTarget(this._warmRT);
    try {
      i.render(t, s);
    } catch (n) {
      console.warn("warm", n);
    }
    (i.setRenderTarget(null),
      e.forEach((n, l) => {
        ((n.layers.mask = r[l * 2]), (n.frustumCulled = r[l * 2 + 1]));
      }));
    for (const n of a) n.visible = !1;
  }
  _fit(t) {
    const s = yt[this.tier].shadow,
      e = this.floatLinear,
      i = (r) => {
        r &&
          r.isTexture &&
          r.type === f.FloatType &&
          (r.magFilter !== f.NearestFilter ||
            r.minFilter !== f.NearestFilter) &&
          ((r.magFilter = r.minFilter = f.NearestFilter),
          (r.generateMipmaps = !1),
          (r.needsUpdate = !0));
      };
    t.traverse((r) => {
      if (r.isLight && r.shadow && r.castShadow) {
        const a = r.shadow.mapSize,
          n = Math.max(a.x, a.y);
        n > s &&
          (a.multiplyScalar(s / n).round(),
          r.shadow.map && (r.shadow.map.dispose(), (r.shadow.map = null)));
      }
      if (!e && r.material)
        for (const a of Array.isArray(r.material) ? r.material : [r.material]) {
          for (const n in a) i(a[n]);
          if (a.uniforms) for (const n in a.uniforms) i(a.uniforms[n]?.value);
        }
    });
  }
  _queueNext(t) {
    ((t = t || Rt(this) || St(this) || this._pick()), this._complete(t));
    const s = (this.visits[t.id] = (this.visits[t.id] || 0) + 1),
      e = this.opts.fixedSeed ?? ct(this.session + ":" + t.id + ":" + s),
      i = (this.next = { ready: !1, def: t, _promise: null });
    const p = this._load(t, e)
      .then((r) => {
        if (!this._disposed && this.next === i) {
          this.next = r;
          return r;
        }
        this._dispose(r);
        return null;
      })
      .catch((r) => {
        if (!this._disposed) {
          console.error("world failed", t.id, r);
          this.events.status({ error: t.id + ": " + r.message });
          this.tourDef === t && (this.tourDef = null);
          this.seriesFailed.add(t.id);
          this.next === i &&
            ((this.next = null),
            this.opts.freeze ||
              setTimeout(() => {
                this._disposed || this._queueNext();
              }, 200));
        }
        return null;
      });
    i._promise = p;
    return p;
  }
  preloadWorld(t) {
    if (this._disposed || !t) return !1;
    const e = this.findWorldDef(t);
    if (!e) return !1;
    if (this.cur?.def?.id === e.id) return !0;
    if (this.next?.def?.id === e.id) return !0;
    this._queueTimer &&
      (clearTimeout(this._queueTimer), (this._queueTimer = 0));
    if (this.next && this.next.ready) this._dispose(this.next);
    this.next = null;
    this._queueNext(e);
    return !0;
  }
  async start(t, s) {
    const e = t || this._pick(),
      i = !!e.antechamber;
    i || ((this.lastId = e.id), (this.visits[e.id] = 1));
    const r = this.opts.fixedSeed ?? ct(this.session + ":" + e.id + ":1"),
      a = await this._load(e, r);
    try {
      await this._postReady;
    } catch {}
    const n = i ? s : e;
    return (
      n && ((this.lastId = n.id), this.recent.push(n.id)),
      this.voxelPortals?.attachToScene?.(a.scene, a.def?.id),
      (this.cur = a),
      (this.count = i ? 0 : 1),
      i || this.worldCount++,
      (this.speed = i ? 2 : a.path.length / a.duration),
      this.extras.enter(a, null),
      this.style.enter(a),
      i
        ? this.events.antechamber?.(a)
        : (this.events.world(a, this.count),
          this.events.worldEnter?.(a, this.count, !0)),
      s !== null && this._queueNext(s),
      a
    );
  }
  findWorldDef(t) {
    if (!t) return null;
    const s = String(t).trim();
    if (!s) return null;
    const e = s.toLowerCase();
    return (
      this.registry.find((i) => i.id === s) ||
      this.registry.find(
        (i) => i.id.toLowerCase() === e || (i.name || "").toLowerCase() === e,
      ) ||
      this.registry.find(
        (i) =>
          i.id.toLowerCase().includes(e) ||
          (i.name || "").toLowerCase().includes(e),
      ) ||
      null
    );
  }
  _syncJourneyOnEnter(t) {
    const s = this.activeJourney;
    if (!s) return;
    const e = s.index + 1;
    if (e < s.worlds.length && s.worlds[e] === t) s.index = e;
    else {
      const i = s.worlds.indexOf(t);
      if (i >= 0) s.index = i;
      else {
        ((this.activeJourney = null), (this.opts.tourHours = null));
        return;
      }
    }
    s.index >= s.worlds.length - 1 &&
      (!this.opts.tour || !this.opts.tour.length) &&
      !this.tourDef &&
      (this.opts.tourHours = null);
  }
  async jumpToWorld(t, s = {}) {
    if (this._disposed) return !1;
    const e = this.findWorldDef(t);
    if (!e) return !1;
    const i = ++this._jumpSeq;
    if (
      (s.keepJourney ||
        ((this.activeJourney = null),
        (this.opts.tour = null),
        (this.opts.tourHours = null),
        (this.tourDef = null),
        (this.series = null)),
      s.smooth && this.cur)
    )
      return this.next && this.next.def?.id === e.id
        ? (this.skip(), !0)
        : (this.next && this.next.ready && this._dispose(this.next),
          (this.next = null),
          this._queueNext(e),
          (this._wantBoost = !0),
          !0);
    this._queueTimer &&
      (clearTimeout(this._queueTimer), (this._queueTimer = 0));
    if (
      !s.forceReload &&
      this.cur &&
      this.cur.ready &&
      this.cur.scene &&
      this.cur.def?.id === e.id &&
      !this._desktopInEden
    ) {
      this.voxelPortals?.attachToScene?.(this.cur.scene, this.cur.def?.id);
      this.fade = 1;
      return !0;
    }
    let r = null;
    if (this.next && this.next.ready && this.next.def?.id === e.id)
      ((r = this.next), (this.next = null));
    else if (this.next && !this.next.ready && this.next.def?.id === e.id && this.next._promise) {
      this._urgentLoad = !0;
      try {
        r = await this.next._promise;
      } finally {
        this._urgentLoad = !1;
      }
      if (this.next === r) this.next = null;
      if (this._disposed || i !== this._jumpSeq) return (r && this._dispose(r), !1);
    }
    if (!r) {
      (this.next && this.next.ready && this._dispose(this.next),
        (this.next = null));
      const n = (this.visits[e.id] = (this.visits[e.id] || 0) + 1),
        l = this.opts.fixedSeed ?? ct(this.session + ":" + e.id + ":" + n);
      this._urgentLoad = !0;
      try {
        r = await this._load(e, l, !0);
      } finally {
        this._urgentLoad = !1;
      }
      if (this._disposed || i !== this._jumpSeq) return (this._dispose(r), !1);
    }
    try {
      await this._postReady;
    } catch {}
    if (this._disposed || i !== this._jumpSeq) return (this._dispose(r), !1);
    const a = this.cur;
    return (
      this.voxelPortals?.attachToScene?.(r.scene, r.def?.id),
      a &&
        (a.view.set(null),
        (a.shown = null),
        this._trash.push({ W: a, at: performance.now() + 200 })),
      (r.ctx.through = !1),
      (r.dist = 0),
      (this.cur = r),
      this.count++,
      this.worldCount++,
      (this.speed = r.path.length / r.duration),
      (this.blend = 0),
      (this.reveal = 0),
      (this.boost = 0),
      (this._wantBoost = !1),
      (this.arrived = 1 / 0),
      (this.camInit = !1),
      (this.fade = s.portalHop ? 0.88 : 0),
      (this.lastId = e.id),
      this.recent.push(e.id),
      this.recent.length > 24 && this.recent.shift(),
      (this.lookYaw =
        this.lookPitch =
        this.targetLookYaw =
        this.targetLookPitch =
          0),
      this.fpsRig && this.fpsRig.invalidateColliders?.(),
      this.freeFly
        ? (r.entry.decompose(this.freePos, this.freeQuat, G),
          D.setFromQuaternion(this.freeQuat, "YXZ"),
          (this.freeYaw = D.y),
          (this.freePitch = _(D.x, -1.4835, 1.4835)),
          this.freeQuat.setFromEuler(
            D.set(this.freePitch, this.freeYaw, 0, "YXZ"),
          ),
          this.freeVel.set(0, 0, 0),
          (this.prevPortalZ = null),
          this.fpsRig &&
            (this.fpsRig.state.mode === "walk"
              ? this.fpsRig.findSafeSpawn?.(r.scene, this.freePos, r.path)
              : this.fpsRig.refreshColliders?.(r.scene, !0)),
          this._xrHook?.isVrActive?.() ||
            (this.camera.position.copy(this.freePos),
            this.camera.quaternion.copy(this.freeQuat)))
        : r.path &&
          !this._xrHook?.isVrActive?.() &&
          (this._pose(r, 0, this.camera.position, this.camera.quaternion),
          this.camQuat.copy(this.camera.quaternion)),
      this.extras.enter(r, null),
      this.style.enter(r),
      s.keepJourney &&
        this.activeJourney &&
        (this.activeJourney.index = Math.max(
          0,
          this.activeJourney.worlds.indexOf(e.id),
        )),
      this.events.world(r, this.count),
      this.events.worldEnter?.(r, this.count, !1),
      this._xrHook?.onSwap(r),
      this.opts.single ||
        (this._queueTimer = setTimeout(() => {
          ((this._queueTimer = 0), this._disposed || this._queueNext());
        }, 150)),
      !0
    );
  }
  async startJourney(t) {
    const s = this.opts.suites || [],
      e = String(t || "")
        .trim()
        .toLowerCase(),
      i = s.find(
        (a) =>
          a.id === t ||
          a.id.toLowerCase() === e ||
          (a.title || "").toLowerCase() === e,
      );
    if (!i || !Array.isArray(i.worlds)) return !1;
    const r = i.worlds.filter((a) => {
      const n = this.registry.find((l) => l.id === a);
      return !!n && (!this.settings.calmOnly || !!n.calm);
    });
    return r.length < 1
      ? !1
      : ((this.opts.tour = r.slice(1)),
        (this.tourDef = null),
        (this.opts.tourHours = i.hours || null),
        (this.series = null),
        (this.activeJourney = {
          id: i.id,
          title: i.title || i.id,
          worlds: r,
          index: 0,
        }),
        this.jumpToWorld(r[0], { smooth: !1, keepJourney: !0 }));
  }
  nextWorld() {
    if (this._disposed) return;
    if (this.next && this.next.ready) {
      const s = this.next.def.id;
      this.jumpToWorld(s, { smooth: !1, keepJourney: !!this.activeJourney });
      return;
    }
    if (this.next && this.next.def) {
      this.freeFly || this.settings.paused
        ? this.jumpToWorld(this.next.def.id, {
            smooth: !1,
            keepJourney: !!this.activeJourney,
          })
        : (this._wantBoost = !0);
      return;
    }
    const t = Rt(this) || St(this) || this._pick();
    t &&
      this.jumpToWorld(t.id, { smooth: !1, keepJourney: !!this.activeJourney });
  }
  addLookDelta(t, s) {
    const e = Number.isFinite(t) ? t : 0,
      i = Number.isFinite(s) ? s : 0;
    if (this.freeFly) {
      ((this.freeYaw += e),
        (this.freePitch = _(this.freePitch + i, -1.4835, 1.4835)));
      return;
    }
    ((this.targetLookYaw += e),
      (this.targetLookPitch = _(
        this.targetLookPitch + i,
        -1.3962634,
        1.3962634,
      )));
  }
  resetLook() {
    ((this.targetLookYaw = 0),
      (this.targetLookPitch = 0),
      this.freeFly &&
        this.cur &&
        ((this.freePitch = 0),
        lt.set(
          this.cur.exit.elements[12],
          this.cur.exit.elements[13],
          this.cur.exit.elements[14],
        ),
        st.subVectors(lt, this.freePos),
        Math.hypot(st.x, st.z) > 0.1 &&
          (this.freeYaw = Math.atan2(-st.x, -st.z))));
  }
  setFreeFly(t) {
    const s = !!t;
    if (s === this.freeFly) return;
    const e = this.cur,
      i = this.camera;
    if (s)
      ((this.freeFly = !0),
        !this.camInit && e && e.path
          ? this._pose(e, e.dist || 0, this.freePos, this.freeQuat)
          : (this.freePos.copy(i.position), this.freeQuat.copy(i.quaternion)),
        D.setFromQuaternion(this.freeQuat, "YXZ"),
        (this.freeYaw = D.y),
        (this.freePitch = _(D.x, -1.4835, 1.4835)),
        this.freeQuat.setFromEuler(
          D.set(this.freePitch, this.freeYaw, 0, "YXZ"),
        ),
        this.freeVel.set(0, 0, 0),
        (this.lookYaw =
          this.lookPitch =
          this.targetLookYaw =
          this.targetLookPitch =
            0),
        e && e.exitInv
          ? (ht.copy(this.freePos).applyMatrix4(e.exitInv),
            (this.prevPortalZ = ht.z))
          : (this.prevPortalZ = null));
    else if (
      ((this.freeFly = !1),
      this.freeVel.set(0, 0, 0),
      (this.prevPortalZ = null),
      (this.lookYaw =
        this.lookPitch =
        this.targetLookYaw =
        this.targetLookPitch =
          0),
      e && e.path)
    ) {
      const r = e.path.nearestXZ(this.freePos.x, this.freePos.z);
      (r &&
        Number.isFinite(r.u) &&
        (e.dist = _(r.u * e.path.length, 0, Math.max(0, e.path.length - 1.5))),
        this._pose(e, e.dist || 0, this.camera.position, this.camera.quaternion),
        this.camQuat.copy(this.camera.quaternion),
        (this.camInit = !0),
        (this.arrived = 0));
    }
  }
  summonPortal(t = 14) {
    const s = this.cur;
    if (!s || s.def.antechamber) return !1;
    const e = _(Number.isFinite(+t) ? +t : 14, 4, 80),
      i = this.camera;
    (X.set(0, 0, -1).applyQuaternion(i.quaternion).normalize(),
      lt.copy(i.position).addScaledVector(X, e));
    const a =
        Math.hypot(X.x, X.z) > 0.05
          ? Math.atan2(-X.x, -X.z)
          : this.freeFly
            ? this.freeYaw
            : D.setFromQuaternion(i.quaternion, "YXZ").y,
      n = _(Math.asin(_(X.y, -1, 1)), -1.1, 1.1);
    return (
      s.exit.makeRotationY(a),
      Math.abs(n) > 0.02 && (Et.makeRotationX(n), s.exit.multiply(Et)),
      s.exit.setPosition(lt),
      s.exitInv.copy(s.exit).invert(),
      s.portal.place(s.exit),
      (s.drawWithin = null),
      (s.drawIn = 0),
      (s.portal.group.visible = !0),
      s.portal.setGrow?.(1),
      s.feed && s.world?.portal && (s.world.portal.show = !0),
      (this.prevPortalZ = e),
      this.next &&
        this.next.ready &&
        (this.reveal = Math.max(this.reveal, 0.85)),
      !this.next && !this.opts.single && this._queueNext(),
      !0
    );
  }
  _clear() {
    const t = this._trash[0],
      s = performance.now(),
      e = t.W;
    if (s < t.at && this._trash.length < 2) return;
    const i =
      this._trash.length > 2 || this.opts.freeze
        ? 1e9
        : this._trash.length > 1
          ? 6
          : 1.5;
    if (!t.list) {
      this.extras.release(e);
      try {
        e.world.dispose?.();
      } catch (r) {
        console.warn(r);
      }
      if ((e.portal?.dispose(), e.feedRT?.dispose(), e.depthMats)) {
        for (const r of e.depthMats) r.dispose();
        e.depthMats = null;
      }
      (e.ctx && (e.ctx.from = null),
        (t.list = []),
        e.scene.traverse((r) => {
          (r.geometry || r.material || (r.isLight && r.shadow?.map)) &&
            t.list.push(r);
        }));
    }
    for (; t.list.length && performance.now() - s < i;)
      this._free(t.list.pop());
    if (!t.list.length) {
      (e.scene.background?.isTexture && e.scene.background.dispose(),
        e.scene.environment?.isTexture && e.scene.environment.dispose());
      for (const r of [this.cur, this.next]) {
        const a = r?.ctx?.from;
        a && a.world === e.world && (a.world = null);
      }
      this._trash.shift();
    }
    this.perf.mark("clear", performance.now() - s);
  }
  _free(t) {
    t.geometry && t.geometry.dispose();
    const s = t.material
      ? Array.isArray(t.material)
        ? t.material
        : [t.material]
      : [];
    for (const e of s) {
      for (const i in e) {
        const r = e[i];
        r && r.isTexture && !this._own(r) && r.dispose();
      }
      if (e.uniforms)
        for (const i in e.uniforms) {
          const r = e.uniforms[i]?.value;
          r && r.isTexture && !this._own(r) && r.dispose();
        }
      e.dispose();
    }
    t.isLight && t.shadow?.map && t.shadow.map.dispose();
  }
  _dispose(t) {
    this.extras.release(t);
    try {
      t.world.dispose?.();
    } catch (s) {
      console.warn(s);
    }
    if (
      (t.ctx && (t.ctx.from = null),
      t.portal?.dispose(),
      t.feedRT?.dispose(),
      t.depthMats)
    ) {
      for (const s of t.depthMats) s.dispose();
      t.depthMats = null;
    }
    (t.scene.traverse((s) => {
      s.geometry && s.geometry.dispose();
      const e = s.material
        ? Array.isArray(s.material)
          ? s.material
          : [s.material]
        : [];
      for (const i of e) {
        for (const r in i) {
          const a = i[r];
          a && a.isTexture && !this._own(a) && a.dispose();
        }
        if (i.uniforms)
          for (const r in i.uniforms) {
            const a = i.uniforms[r]?.value;
            a && a.isTexture && !this._own(a) && a.dispose();
          }
        i.dispose();
      }
      s.isLight && s.shadow?.map && s.shadow.map.dispose();
    }),
      t.scene.background?.isTexture && t.scene.background.dispose(),
      t.scene.environment?.isTexture && t.scene.environment.dispose());
  }
  get gentle() {
    return this.settings.camera === "steady" || !!this.settings.calmOnly;
  }
  _turn(t, s, e) {
    const i = this.calm,
      r = this.arrived < Ct ? O(0, Ct, this.arrived) : 1;
    if ((mt.copy(t), !(i > 0)))
      return (
        t.slerp(s, 1 - Math.exp(-e * (2.6 - 1.5 * this.calm) * r)),
        mt.angleTo(t) > e * Yt && t.copy(mt).rotateTowards(s, e * Yt),
        t
      );
    t.slerp(s, 1 - Math.exp(-e * (2.6 - 1.5 * i) * r));
    const a =
      (e * Math.min(le, ne + 1.1 * Math.max(0, mt.angleTo(s) - he))) / i;
    return (
      mt.angleTo(t) > a && t.copy(mt).rotateTowards(s, a),
      bt.set(0, 0, -1).applyQuaternion(t),
      Math.abs(bt.y) < 0.985 &&
        (Dt.lookAt(ce, bt, Mt),
        Vt.setFromRotationMatrix(Dt),
        t.slerp(Vt, i * (1 - Math.exp(-e * fe)))),
      t
    );
  }
  _pose(t, s, e, i) {
    const r = t.path,
      a = r.length,
      n = _(s / a, 0, 1),
      l = this.calm,
      R = Math.min(
        t.cam.ahead * (1 + 2.4 * l),
        Math.max(t.cam.ahead, a * 0.22),
      );
    (r.posAtDist(s, e),
      r.posAtDist(s + R, K),
      A.subVectors(K, e).normalize(),
      l > 0 && ((A.y *= 1 - 0.45 * l), A.normalize()));
    const x = O(0, 0.04, n) * (1 - O(0.93, 0.985, n));
    for (const m of t.pois) {
      const o =
        se(n, m.from ?? 0, m.to ?? 1, m.fade ?? 0.3) *
        (m.weight ?? 0.5) *
        x *
        (m.steady ? 1 : 1 - 0.65 * l);
      if (o <= 0.001) continue;
      const w = typeof m.at == "function" ? m.at(t.time, n) : m.at;
      if (
        (w.isVector3 ? ut.copy(w) : ut.set(w[0], w[1], w[2]),
        ut.sub(e).normalize(),
        m.arc ?? t.cam.lookArc)
      ) {
        const F = Math.acos(_(A.dot(ut), -1, 1));
        F > 1e-4 &&
          (G.crossVectors(A, ut),
          G.lengthSq() < 1e-8 ? G.copy(Mt) : G.normalize(),
          A.applyAxisAngle(G, F * Math.min(1, o)).normalize());
      } else
        A.multiplyScalar(1 - o)
          .addScaledVector(ut, o)
          .normalize();
    }
    (r.tangentAtDist(s, xt), r.tangentAtDist(s + t.cam.ahead, ot));
    const p = xt.z * ot.x - xt.x * ot.z,
      y = _(-p * 0.55, -0.28, 0.28) * t.cam.bank * (1 - l);
    (Ft.crossVectors(A, Mt).normalize(),
      zt.copy(Mt).addScaledVector(Ft, y).normalize(),
      pt.lookAt(e, K.copy(e).add(A), zt),
      i.setFromRotationMatrix(pt));
    const S = this.time,
      v = t.cam.sway * (this.opts.freeze ? 0 : 1) * (1 - l);
    (It.set(
      v * (0.011 * Math.sin(S * 0.31 + 0.7) + 0.006 * Math.sin(S * 0.73)),
      v * (0.018 * Math.sin(S * 0.23) + 0.009 * Math.sin(S * 0.47 + 1.3)),
      v * 0.008 * Math.sin(S * 0.19 + 2.1),
    ),
      i.multiply(ae.setFromEuler(It)));
  }
  _swap() {
    const t = this.cur,
      s = this.next;
    if (
      (et.multiplyMatrices(s.entry, t.exitInv),
      et.decompose(gt, tt, G),
      this.camQuat.premultiply(tt),
      this.fpsRig && this.fpsRig.invalidateColliders?.(),
      this.freeFly
        ? (this.freePos.applyMatrix4(et),
          this.freeQuat.premultiply(tt),
          D.setFromQuaternion(this.freeQuat, "YXZ"),
          (this.freeYaw = D.y),
          (this.freePitch = _(D.x, -1.4835, 1.4835)),
          this.freeQuat.setFromEuler(
            D.set(this.freePitch, this.freeYaw, 0, "YXZ"),
          ),
          this.freeVel.applyQuaternion(tt),
          (s.dist = 0),
          (this.prevPortalZ = null),
          this.fpsRig &&
            (this.fpsRig.state.mode === "walk"
              ? this.fpsRig.findSafeSpawn?.(s.scene, this.freePos, s.path)
              : this.fpsRig.refreshColliders?.(s.scene, !0)))
        : (s.dist = Math.max(0, t.dist - t.path.length)),
      this.boost)
    ) {
      const r = (t.path.length / t.duration) * this.settings.speed;
      this.speed = Math.min(
        this.speed,
        r * (t.pace ? t.pace(1) : 1),
        Math.max(
          (s.path.length / s.duration) *
            this.settings.speed *
            (s.pace ? s.pace(0) : 1),
          At * r,
        ),
      );
    }
    ((this.cur = s),
      (this.next = null),
      this.count++,
      this.worldCount++,
      (this.blend = 0),
      (this.reveal = 0),
      (this.boost = 0),
      (this._wantBoost = !1),
      (this.arrived = 0),
      t.view.set(null),
      (t.shown = null),
      (s.ctx.through = !1));
    const e = performance.now(),
      i = !!t.def.antechamber;
    (i && this.gov.reset(performance.now()),
      this.extras.onSwap(tt, et),
      this.extras.enter(s, i ? null : t),
      this.style.enter(s),
      this.voxelPortals?.attachToScene?.(s.scene, s.def?.id),
      this._trash.push({ W: t, at: performance.now() + 700 }),
      this._syncJourneyOnEnter(s.def.id),
      this.events.world(s, this.count),
      this.events.worldEnter?.(s, this.count, !1),
      this._xrHook?.onSwap(s),
      this.perf.mark("swap", performance.now() - e),
      this.opts.single ||
        (this._queueTimer && clearTimeout(this._queueTimer),
        (this._queueTimer = setTimeout(() => {
          ((this._queueTimer = 0), this._disposed || this._queueNext());
        }, 1200))));
  }
  _renderPortal(t, s, e) {
    const i = this.camera,
      r = t.portal,
      a = r.rim,
      n = r.group.matrixWorld,
      l = t.feed;
    let R = 1,
      x = -1,
      p = 1,
      y = -1,
      S = 1 / 0,
      v = !1,
      m = 0,
      o = 0,
      w = 0,
      F = 1 / 0;
    for (let T = a.length - 1; T >= 0; T--) {
      const V = a[T];
      N.set(V.x, V.y, V.z, 1)
        .applyMatrix4(n)
        .applyMatrix4(i.matrixWorldInverse);
      const M = -N.z;
      if ((M < S && (S = M), N.applyMatrix4(i.projectionMatrix), N.w <= 1e-4)) {
        v = !0;
        continue;
      }
      const P = N.x / N.w,
        j = N.y / N.w;
      if (
        (P < R && (R = P),
        P > x && (x = P),
        j < p && (p = j),
        j > y && (y = j),
        T === a.length - 1)
      )
        ((o = P), (w = j));
      else {
        const wt = Math.max(Math.abs(P), Math.abs(j));
        wt < F && (F = wt);
        const $ = P - o,
          at = j - w;
        m = Math.max(
          m,
          $ > 0 ? $ / Math.max(1e-4, 1 - o) : $ / Math.min(-1e-4, -1 - o),
          at > 0 ? at / Math.max(1e-4, 1 - w) : at / Math.min(-1e-4, -1 - w),
        );
      }
    }
    if (((this.rimIn = F), v)) {
      if (S < -r.boundR * 2 && !l) return !1;
      ((R = p = -1), (x = y = 1));
    }
    if (!l && (x < -1 || R > 1 || y < -1 || p > 1)) return !1;
    const d = this.freeFly
        ? i.position.distanceTo(
            lt.set(
              t.exit.elements[12],
              t.exit.elements[13],
              t.exit.elements[14],
            ),
          )
        : t.path.length - t.dist,
      g = this.portalCam,
      Q = l && d < 3;
    (l &&
      t.feedRT &&
      !t.full &&
      (t.goFull =
        Q ||
        Math.max(
          Math.min(x, 1) - Math.max(R, -1),
          Math.min(y, 1) - Math.max(p, -1),
        ) >
          t.feedScale * 2),
      et.multiplyMatrices(s.entry, t.exitInv));
    const k = l && !Q ? t.world.portal : null,
      L = k && k.feedPose && k.feedPose.isMatrix4 ? k.feedPose : null,
      h = this.opts.lens ?? t.portalSpec.lens ?? 1;
    let u = 1;
    if (!L && h > 0 && !v && Math.abs(o) < 1 && Math.abs(w) < 1) {
      gt.setFromMatrixPosition(i.matrixWorld).applyMatrix4(re.copy(n).invert());
      const T = gt.length(),
        V = r.boundR * 1.5,
        M = Math.pow(1 + (T / V) * (T / V), -0.225 * h);
      u = Math.min(1, Math.max(M, m * 1.12));
    }
    if (
      (L
        ? g.matrixWorld.multiplyMatrices(et, L)
        : u < 0.999
          ? (dt
              .copy(i.matrixWorld)
              .setPosition(gt.multiplyScalar(u).applyMatrix4(n)),
            g.matrixWorld.multiplyMatrices(et, dt))
          : g.matrixWorld.multiplyMatrices(et, i.matrixWorld),
      !L && !l && s.cam.nearThrough != null)
    ) {
      (K.setFromMatrixPosition(s.entry),
        A.setFromMatrixPosition(g.matrixWorld).sub(K));
      const T = Math.hypot(A.x, A.z),
        V = Math.hypot(T, A.y);
      if (A.y < 0 && T > 0.001 && V > 3) {
        const M = _((V - 3) / 7, 0, 1),
          P = Math.atan2(-A.y, T) * M * M * (3 - 2 * M);
        (xt.set(-A.z / T, 0, A.x / T),
          pt.makeRotationAxis(xt, P).setPosition(0, 0, 0),
          ot.copy(K).applyMatrix4(pt),
          pt.setPosition(K.x - ot.x, K.y - ot.y, K.z - ot.z),
          g.matrixWorld.premultiply(pt));
      }
    }
    if (
      (g.matrixWorld.decompose(g.position, g.quaternion, g.scale),
      g.matrix.copy(g.matrixWorld),
      g.matrixWorldInverse.copy(g.matrixWorld).invert(),
      dt.multiplyMatrices(g.matrixWorldInverse, s.entry),
      u < 0.999)
    ) {
      ((R = p = 1), (x = y = -1), (S = 1 / 0));
      for (const T of a) {
        N.set(T.x, T.y, T.z, 1).applyMatrix4(dt);
        const V = -N.z;
        if (
          (V < S && (S = V), N.applyMatrix4(i.projectionMatrix), N.w <= 1e-4)
        ) {
          ((R = p = -1), (x = y = 1));
          continue;
        }
        const M = N.x / N.w,
          P = N.y / N.w;
        (M < R && (R = M),
          M > x && (x = M),
          P < p && (p = P),
          P > y && (y = P));
      }
    }
    ((g.fov = k && k.feedFov > 0 ? _(k.feedFov, 5, 170) : i.fov),
      (g.aspect = i.aspect),
      (g.far = s.cam.far),
      (g.near = L
        ? s.cam.near
        : s.cam.nearThrough != null
          ? s.cam.nearThrough
          : Math.max(s.cam.near, S * 0.96)),
      g.updateProjectionMatrix(),
      r.setNextView(dt.premultiply(g.projectionMatrix)));
    const z = t.view.used ? t.view : null;
    if (
      (z && z.matrix.multiplyMatrices(dt, t.exitInv),
      (this.lensNow = u),
      (s.time += e),
      !(s._ran && this.settings.paused && !this.opts.freeze))
    ) {
      s._ran = !0;
      try {
        s.world.update?.(e, s.time, g, 0);
      } catch (T) {
        s._err || ((s._err = 1), console.error(T));
      }
    }
    s.feed && (s.portal.group.visible = s.world.portal.show !== !1);
    const b = this._feedBuf(t);
    b === t.feedRT && this._fitFeed(t);
    const Y = b.width,
      q = b.height,
      U = 3;
    let W = 0,
      rt = Y,
      Z = 0,
      J = q;
    if (!l) {
      const T = U + Math.ceil(0.017 * Y + 0.03 * (x - R) * 0.5 * Y),
        V = U + Math.ceil(0.017 * q + 0.03 * (y - p) * 0.5 * q);
      if (
        ((W = _(Math.floor((R * 0.5 + 0.5) * Y) - T, 0, Y)),
        (rt = _(Math.ceil((x * 0.5 + 0.5) * Y) + T, 0, Y)),
        (Z = _(Math.floor((p * 0.5 + 0.5) * q) - V, 0, q)),
        (J = _(Math.ceil((y * 0.5 + 0.5) * q) + V, 0, q)),
        rt - W < 1 || J - Z < 1)
      )
        return !1;
    }
    (b.scissor.set(W, Z, rt - W, J - Z),
      z && z.rect.set(W / Y, Z / q, (rt - W) / Y, (J - Z) / q));
    const c = !s.drawn,
      E = c ? this.renderer.info.programs.length : 0,
      I = c ? performance.now() : 0,
      C = this.renderer.xr && this.renderer.xr.enabled;
    return (
      C && (this.renderer.xr.enabled = !1),
      this.renderer.setRenderTarget(b),
      this.renderer.render(s.scene, g),
      this.renderer.setRenderTarget(null),
      C && (this.renderer.xr.enabled = !0),
      c &&
        ((s.drawn = !0),
        s.loadRec && (s.loadRec.late = this.renderer.info.programs.length - E),
        this.perf.mark("first-draw:" + s.def.id, performance.now() - I)),
      !0
    );
  }
  _tick(t) {
    if (
      this._sleeping ||
      this._disposed ||
      (this.renderer.xr && this.renderer.xr.isPresenting)
    ) {
      this._rafId = 0;
      return;
    }
    this._rafId = requestAnimationFrame(this._tick);
    const s = t - this._last,
      e = Math.min(Math.max(0.1, this.opts.maxDt || 0), s / 1e3);
    ((this._last = t),
      (this._gap =
        this._gap == null
          ? 16.7
          : this._gap + (Math.min(s, 1e3) - this._gap) * 0.2),
      this.opts.hold ||
        (this.cur &&
          this.perf.frame(t, s, {
            id: this.cur.def.id,
            u: this.stats.u || 0,
            paused:
              this.settings.paused ||
              !!this.opts.freeze ||
              !!this.cur.def.antechamber,
          }),
        this.frame(e)));
    const i = this._waiters;
    this._waiters = [];
    for (const r of i)
      setTimeout(() => {
        this._disposed || ((this._slice = performance.now()), r());
      }, 0);
  }
  frame(t, s) {
    const e = this.cur;
    if (!e || this.lost) return;
    const i = !!this.opts.freeze,
      r = s != null,
      a = r
        ? s
        : i
          ? (this.opts.stepDt ?? 0)
          : this.settings.paused
            ? 0
            : Math.min(t, this.opts.maxDt || 0.05);
    r || (this.time += a);
    const n = e.path.length,
      l = this.next && this.next.ready ? this.next : null;
    this._wantBoost && l && ((this.boost = 1), (this._wantBoost = !1));
    const R = _(this.settings.speed * (this.audioSpeedMult || 1), 0.1, 6);
    this.effectiveSpeed = R;
    const x = Math.min(Math.max(t, 0), 0.05);
    if (!i && !r)
      if (this.freeFly) {
        const c = this.flyKeys,
          E = this.inertiaEnabled !== !1 && this.settings.camera !== "steady",
          I = (c.right ? 1 : 0) - (c.left ? 1 : 0),
          C =
            (this.freeYaw - (this._prevFreeYaw ?? this.freeYaw)) /
            Math.max(0.004, x);
        this._prevFreeYaw = this.freeYaw;
        const T =
            this.fpsRig && this.fpsRig.state.mode === "walk" ? 0 : 0.11,
          V =
            E && T > 0
              ? _(-I * T + _(C * (T * 0.5), -0.14, 0.14), -0.22, 0.22)
              : 0;
        if (
          ((this._flyRoll =
            (this._flyRoll || 0) +
            (V - (this._flyRoll || 0)) * (1 - Math.exp(-x * 8))),
          this.freeQuat.setFromEuler(
            D.set(this.freePitch, this.freeYaw, this._flyRoll, "YXZ"),
          ),
          this.fpsRig)
        )
          if (this._desktopInEden && this._edenWorldRef)
            (X.set(0, 0, -1).applyQuaternion(this.freeQuat),
              nt.set(1, 0, 0).applyQuaternion(this.freeQuat),
              this.fpsRig.stepEdenSphere({
                dt: x,
                pos: this.freePos,
                vel: this.freeVel,
                forwardDir: X,
                rightDir: nt,
                keys: c,
                edenWorld: this._edenWorldRef,
                flySpeedMult: this.flySpeed * (this.audioSpeedMult || 1),
                isVr: !1,
              }));
          else {
            const M = e.path.nearestXZ(this.freePos.x, this.freePos.z),
              P = M && Number.isFinite(M.y) ? M.y - 1.65 : null,
              j = Math.max(4.5, n / Math.max(1, e.duration));
            this.fpsRig.stepPortalWorld({
              dt: x,
              pos: this.freePos,
              vel: this.freeVel,
              yaw: this.freeYaw,
              pitch: this.freePitch,
              keys: c,
              scene: e.scene,
              baseWorldSpeed: j,
              flySpeedMult: this.flySpeed * (this.audioSpeedMult || 1),
              pathFallbackY: P,
              allowInertia: E,
              isVr: !1,
            });
            if (!this._desktopInEden && !this.fpsRig.state.noclip) {
              this.voxelPortals?.resolvePlayerCollision?.(
                this.freePos,
                this.freeVel,
                this.fpsRig.state,
              );
            }
          }
        else {
          (X.set(0, 0, -1).applyQuaternion(this.freeQuat),
            nt.set(1, 0, 0).applyQuaternion(this.freeQuat),
            H.set(0, 0, 0),
            c.forward && H.add(X),
            c.back && H.sub(X),
            c.right && H.add(nt),
            c.left && H.sub(nt),
            c.up && (H.y += 1),
            c.down && (H.y -= 1),
            H.lengthSq() > 1e-6 && H.normalize());
          const M = Math.max(
              2,
              (n / Math.max(1, e.duration)) *
                this.flySpeed *
                (this.audioSpeedMult || 1),
            ),
            P = c.turbo ? 3 : c.slow ? 0.35 : 1;
          H.multiplyScalar(M * P);
          const j = E ? 3.8 : 12;
          (this.freeVel.lerp(H, 1 - Math.exp(-x * j)),
            this.freePos.addScaledVector(this.freeVel, x));
        }
        if (!this._desktopInEden) {
          if (
            (ht.copy(this.freePos).applyMatrix4(e.exitInv),
            l &&
              l.ready &&
              this.prevPortalZ !== null &&
              this.prevPortalZ > 0 &&
              ht.z <= 0.35 &&
              oe(e.portal, ht.x, ht.y, 1.15))
          )
            return (this._swap(), this.frame(t, a));
          this.prevPortalZ = ht.z;
          const M = e.path.nearestXZ(this.freePos.x, this.freePos.z);
          M &&
            Number.isFinite(M.u) &&
            (e.dist +=
              (_(M.u * n, 0, n * 0.99) - e.dist) * (1 - Math.exp(-x * 4)));
        }
      } else {
        let c = (n / e.duration) * R * (this.boost ? (this.gentle ? 2 : 5) : 1);
        e.pace && (c *= e.pace(e.dist / n));
        const E = n - e.dist;
        if (e.def.antechamber) {
          if (!l) {
            const I = _((E - 14) / 30, 0, 1);
            c *= I * I;
          }
        } else if (!l) ((c *= O(1, 45, E)), E < 30 && this.perf.wait(a * 1e3));
        else {
          const I = (n / e.duration) * R,
            C = Math.max(
              (l.path.length / l.duration) * R * (l.pace ? l.pace(0) : 1),
              At * I,
            );
          (C < c && (c = C + (c - C) * O(I * 0.4, I * 2.5, E)),
            this.blend < 0.98 &&
              (c = Math.min(c, (Math.max(E, 0.5) * 0.72) / (1 - this.blend))));
        }
        if (
          ((this.speed +=
            (c - this.speed) *
            (1 -
              Math.exp(
                -a *
                  (this.arrived < Qt && c > this.speed
                    ? 0.45 + 0.95 * O(0, Qt, this.arrived)
                    : 1.4),
              ))),
          (e.dist += this.speed * a),
          l && e.dist >= n - 0.45)
        )
          return (this._swap(), this.frame(t, a));
        !l && e.dist > n - 1 && (e.dist = n - 1);
      }
    const p = this.camera,
      y = _(e.dist / n, 0, 1),
      S = n - e.dist,
      v = this.settings.camera === "steady" || this.settings.calmOnly ? 1 : 0;
    if (
      ((this.calm = i ? v : this.calm + _(v - this.calm, -t * 0.7, t * 0.7)),
      this.freeFly)
    ) {
      const juice = this.fpsRig?.getCameraJuice?.(this.time) || {
        pitchOff: 0,
        yawOff: 0,
        rollOff: 0,
        fovOff: 0,
        trauma: 0,
      };
      this.freeQuat.setFromEuler(
        D.set(
          this.freePitch + juice.pitchOff,
          this.freeYaw + juice.yawOff,
          (this._flyRoll || 0) + juice.rollOff,
          "YXZ",
        ),
      );
      p.position.copy(this.freePos);
      if (this.fpsRig) {
        const bScale = this.fpsHeadBobEnabled ? 1 : 0;
        nt.set(1, 0, 0).applyQuaternion(this.freeQuat);
        p.position.addScaledVector(nt, this.fpsRig.state.bobX * bScale);
        p.position.y +=
          this.fpsRig.state.bobY * bScale +
          this.fpsRig.state.landingDip * (0.4 + 0.6 * bScale) +
          (this.fpsRig.state.stepSmoothY || 0);
      }
      p.quaternion.copy(this.freeQuat);
      this.camQuat.copy(this.freeQuat);
      this._juiceFovOff = juice.fovOff;
      this.post?.setTrauma?.(juice.trauma);
    } else {
      this._juiceFovOff = 0;
      this.post?.setTrauma?.(0);
      (this._pose(e, e.dist, p.position, tt),
        !this.camInit || i
          ? (this.camQuat.copy(tt), (this.camInit = !0))
          : ((this.arrived += a), this._turn(this.camQuat, tt, a)),
        p.quaternion.copy(this.camQuat));
      const c = 1 - Math.exp(-x * 16);
      if (
        ((this.lookYaw += (this.targetLookYaw - this.lookYaw) * c),
        (this.lookPitch += (this.targetLookPitch - this.lookPitch) * c),
        Math.abs(this.targetLookYaw) < 1e-5 &&
          Math.abs(this.lookYaw) < 1e-4 &&
          (this.lookYaw = 0),
        Math.abs(this.targetLookPitch) < 1e-5 &&
          Math.abs(this.lookPitch) < 1e-4 &&
          (this.lookPitch = 0),
        Math.abs(this.lookYaw) > 1e-5 || Math.abs(this.lookPitch) > 1e-5)
      ) {
        D.setFromQuaternion(this.camQuat, "YXZ");
        const E = D.y + this.lookYaw,
          I = _(D.x + this.lookPitch, -1.3962634, 1.3962634),
          C = D.z * Math.max(0, 1 - Math.abs(this.lookYaw) / 0.8);
        (D.set(I, E, C, "YXZ"), p.quaternion.setFromEuler(D));
      }
    }
    // Global interactive bending grass & foliage across all 471 AI Portals (flora.js uFloraPlayer)
    setFloraPlayerPos(
      p.position.x,
      p.position.y - (this.fpsRig ? this.fpsRig.state.eyeHeight : 1.65) + 0.55,
      p.position.z,
      this.freeFly ? 2.15 : 0,
    );
    (lt.set(e.exit.elements[12], e.exit.elements[13], e.exit.elements[14]),
      st.subVectors(lt, p.position),
      (this.portalDist = st.length()),
      Lt.copy(p.quaternion).invert(),
      it.copy(st).applyQuaternion(Lt),
      (this.portalBearing = Math.atan2(it.x, -it.z)),
      (this.portalPitch = Math.asin(
        _(it.y / Math.max(0.001, this.portalDist), -1, 1),
      )),
      (this.portalInFront = it.z < 0),
      (this.portalRel = [it.x, it.y, it.z]),
      (this.camPos[0] = p.position.x),
      (this.camPos[1] = p.position.y),
      (this.camPos[2] = p.position.z));
    const m = this.freeFly ? this.portalDist : S,
      o = l ? (e.feed ? 1 : 1 - O(e.revealDist * 0.6, e.revealDist, m)) : 0,
      w = e.post.flat > 0.5 || (l && l.post.flat > 0.5),
      F = e.portalSpec.blendDistance,
      d = F != null ? Math.max(1, +F || 0) : Math.min(n * 0.22, w ? 25 : 140),
      g = l ? 1 - O(0, d, m) : 0;
    if (i)
      ((this.reveal =
        this.opts.forceReveal != null && l ? this.opts.forceReveal : o),
        (this.blend = g));
    else {
      const c = this.freeFly ? x : a,
        E = 1 - Math.exp(-c * 2.2);
      this.reveal += (o - this.reveal) * E;
      const I = this.freeFly
          ? Math.max(this.freeVel.length(), 1)
          : Math.max(this.speed, 1),
        C = l ? Math.max(g, 1 - O(0, 2.2, m / I)) : 0;
      ((this.blend += _(
        C - this.blend,
        -c * 0.8,
        c *
          Math.max(0.8, l ? (1 - this.blend) / Math.max(m / I, c || 0.016) : 0),
      )),
        m < 3 && l && (this.blend = Math.max(this.blend, g)));
    }
    (e.feed && !e.portal.group.visible && (this.reveal = o),
      Nt(e.post, l ? l.post : e.post, l ? this.blend : 0, this.postNow));
    const Q = l
      ? (this.opts.dewash ?? e.portalSpec.dewash ?? (e.feed ? 0 : 0.85))
      : 0;
    if ((e.portal.setDewash(this.post.bloomTexture, Q), l)) {
      const c = this.postNow,
        E = l.post.exposure / Math.max(0.001, c.exposure),
        I = (C) => _(C, 0.45, 2.2);
      e.portal.setGain(
        I((E * l.post.tint.r) / Math.max(0.05, c.tint.r)),
        I((E * l.post.tint.g) / Math.max(0.05, c.tint.g)),
        I((E * l.post.tint.b) / Math.max(0.05, c.tint.b)),
      );
    }
    const k = this.calm > 0.5 ? 0 : 1 - this.calm * 2,
      L = _(this.audioFovPulse || 0, -8, 12) * k + (this._juiceFovOff || 0),
      baseFov =
        this.freeFly && Number.isFinite(this.fpsCustomFov)
          ? this.fpsCustomFov
          : Zt(this.postNow.fov, p.aspect);
    ((p.fov = _(baseFov + L, 25, 118)),
      (p.far = e.cam.far));
    {
      const c = this.freeFly
          ? Math.min(0.055, this.extras.near(e.cam.near))
          : this.extras.near(e.cam.near),
        E = e.portal.boundR || 12;
      let I = 1 / 0;
      const C = Math.tan((p.fov * Math.PI) / 360),
        T = C * p.aspect,
        V = 1.2 * c * Math.hypot(1, T, C);
      if (m < Math.max(4 * c, V) + 1 + E) {
        const M = e.exitInv.elements,
          P = p.position,
          j = M[2] * P.x + M[6] * P.y + M[10] * P.z + M[14],
          wt = Math.max(
            0,
            Math.hypot(
              M[0] * P.x + M[4] * P.y + M[8] * P.z + M[12],
              M[1] * P.x + M[5] * P.y + M[9] * P.z + M[13],
            ) - E,
          );
        if (j * j + wt * wt < V * V)
          for (let $ = 0; $ < 4; $++) {
            G.set($ & 1 ? T : -T, $ & 2 ? C : -C, -1).applyQuaternion(
              p.quaternion,
            );
            const at = -j / (M[2] * G.x + M[6] * G.y + M[10] * G.z);
            at > 0 && at < I && (I = at);
          }
      }
      p.near = Math.min(c, Math.max(0.02, I * 0.9));
    }
    if (
      (p.updateProjectionMatrix(),
      p.updateMatrixWorld(!0),
      e.goFull &&
        !e.full &&
        ((e.full = !0), e.portal.setTexture(this.portalRT.texture)),
      e.view.used)
    ) {
      const c = e.view;
      (c.set(l && (e.feed || e.shown === l) ? this._feedBuf(e).texture : null),
        l && c.gain.copy(e.portal._shared.uGain.value));
    }
    ((e.time += a),
      (e.flight.rate =
        i || e.def.antechamber
          ? 1
          : this.speed /
            Math.max(1e-6, (n / e.duration) * (e.pace ? e.pace(y) : 1))));
    const h = this.settings.paused && !i;
    if (!(h && e._ran)) {
      e._ran = !0;
      const guardFpsCam = !!this.freeFly;
      let savedPos = null,
        savedQuat = null,
        savedUp = null;
      if (guardFpsCam) {
        if (e.world?.controls && "enabled" in e.world.controls) {
          e.world.controls.enabled = !1;
        }
        savedPos = p.position.clone();
        savedQuat = p.quaternion.clone();
        savedUp = p.up.clone();
      }
      try {
        e.world.update?.(a, e.time, p, y);
      } catch (c) {
        e._err ||
          ((e._err = 1),
          console.error(c),
          this.events.status({ error: e.def.id + " update: " + c.message }));
      }
      if (guardFpsCam && savedPos && savedQuat && savedUp) {
        p.position.copy(savedPos);
        p.quaternion.copy(savedQuat);
        p.up.copy(savedUp);
        p.updateMatrixWorld(!0);
      }
    }
    (e.feed
      ? (e.portal.group.visible = m < 3 || e.world.portal.show !== !1)
      : e.drawWithin != null &&
        ((e.portal.group.visible = m <= e.drawWithin),
        e.drawIn &&
          e.portal.setGrow(0.04 + 0.96 * O(0, e.drawIn, e.drawWithin - m))),
      e.portal.setTime(this.time),
      e.portal.setReveal(this.reveal),
      e.portal.setNear?.(1 - O(4, 30, m)),
      this.extras.update(
        a,
        e,
        l,
        p,
        y,
        m,
        this.freeFly ? this.freeVel.length() : this.speed,
        h,
      ),
      this.style.update(a, e, y, i),
      this.renderer.info.reset());
    const u = this._known || (this._known = new WeakSet()),
      z = this.renderer.info.programs;
    for (const c of z) u.add(c);
    // Update BVH Physics/Fractures/Decals, BVH Spatial Acoustics, and 3D BVH Debug Draw
    const _bvh = this.fpsRig?.getBvh?.() || null;
    if (this.physicsFx && !this._desktopInEden) {
      this.physicsFx.update({
        dt: x,
        scene: e.scene,
        bvh: _bvh,
        playerPos: this.freeFly ? this.freePos : null,
        playerSliding: !!this.fpsRig?.state?.sliding,
        playerGrappling: !!this.fpsRig?.state?.grappling,
        gravity: this.fpsRig?.state?.gravity ?? 21,
      });
    }
    if (this.acoustics && !this._desktopInEden) {
      this.acoustics.update({
        dt: x,
        pos: p.position,
        yaw: this.freeYaw,
        pitch: this.freePitch,
        bvh: _bvh,
        portalPos: lt,
        swimming: !!this.fpsRig?.state?.swimming,
      });
    }
    if (this.debugDraw && !this._desktopInEden) {
      this.debugDraw.update({
        scene: e.scene,
        bvh: _bvh,
        pos: p.position,
        acousticsRays: this.acoustics?.state?.rays,
        grappleAnchor: this.fpsRig?.getGrappleAnchor?.(),
      });
    }
    const _vrActive = !!(
      (this.renderer.xr && this.renderer.xr.isPresenting) ||
      this._xrHook?.isVrActive?.()
    );
    if (this.exosuitRig) {
      const showExo = !!(
        (this.freeFly || _vrActive) &&
        !this._desktopInEden
      );
      let wallProx = 0;
      if (showExo && !_vrActive && this.fpsRig?.state?.aimTarget?.hit && this.fpsRig.state.aimTarget.distance < 1.15) {
        wallProx = Math.max(0, Math.min(1, 1 - (this.fpsRig.state.aimTarget.distance - 0.35) / 0.8));
      }
      const fs = this.fpsRig?.state;
      const vrHand = _vrActive ? this._xrHook?.getVrHandInput?.() : null;
      this.exosuitRig.update(x, {
        active: showExo,
        scene: e.scene,
        camera: p,
        playerPos: _vrActive && vrHand?.headPos ? vrHand.headPos : this.freePos,
        yaw: _vrActive && Number.isFinite(vrHand?.yaw) ? vrHand.yaw : this.freeYaw,
        pitch: this.freePitch,
        eyeHeight: fs?.eyeHeight ?? 1.65,
        mode: fs?.mode ?? "fly",
        grounded: !!fs?.grounded,
        sprinting: !!fs?.sprinting,
        crouching: !!fs?.crouching,
        swimming: !!fs?.swimming,
        sliding: !!fs?.sliding,
        mantling: !!fs?.mantling,
        wallRunning: !!fs?.wallRunning,
        wallRunSide: fs?.wallRunSide ?? 0,
        grappling: !!fs?.grappling,
        speed: this.freeVel.length(),
        altitude: fs?.altitude ?? 0,
        visor: this.post?.getVisor?.() || "off",
        bobX: _vrActive ? 0 : (fs?.bobX ?? 0),
        bobY: _vrActive ? 0 : (fs?.bobY ?? 0),
        landingDip: _vrActive ? 0 : (fs?.landingDip ?? 0),
        recoilZ: fs?.recoilZ ?? 0,
        wallProximity: wallProx,
        bvhRaycast: this.fpsRig?.bvhRaycast,
        vrLeftCurl: vrHand?.vrLeftCurl,
        vrRightCurl: vrHand?.vrRightCurl,
        vrRightPos: vrHand?.vrRightPos,
        vrRightDir: vrHand?.vrRightDir,
      });
    }
    this.post?.setAudioEnergy?.(this.audioEnergy || this.audioKick || 0);
    if (this.voxelPortals && !this._desktopInEden) {
      this.voxelPortals.update(x, {
        audio: this.audioEnergy || this.audioKick || 0,
        kick: this.audioKick || 0,
        bass: this.audioBass || 0,
        isVr: _vrActive,
        bvh: _bvh,
      });
    }

    const b = performance.now();
    let Y = 0,
      q = 0,
      U = !1;
    const _exoArmsVis = !!this.exosuitRig?.armsRoot?.visible;
    const _exoBodyVis = !!this.exosuitRig?.bodyRoot?.visible;
    const _exoLVis = !!this.exosuitRig?.leftArm?.root?.visible;
    const _exoRVis = !!this.exosuitRig?.rightArm?.root?.visible;
    const _voxPrevVis = !!this.voxelPortals?.previewMesh?.visible;
    if (_exoArmsVis) this.exosuitRig.armsRoot.visible = !1;
    if (_exoBodyVis) this.exosuitRig.bodyRoot.visible = !1;
    if (_vrActive && _exoLVis) this.exosuitRig.leftArm.root.visible = !1;
    if (_vrActive && _exoRVis) this.exosuitRig.rightArm.root.visible = !1;
    if (_voxPrevVis) this.voxelPortals.previewMesh.visible = !1;
    (l &&
      (e.feed || this.reveal > 0.002) &&
      ((U = this._renderPortal(e, l, a)),
      U &&
        Q > 0 &&
        e.portal.setDewash(
          this.post.bloomTexture,
          Q * (1 - O(0.8, 1.2, this.rimIn)),
        ),
      (Y = this.renderer.info.render.triangles),
      (q = this.renderer.info.render.calls)),
      e.view.used && (e.shown = U ? l : null));
    if (_exoArmsVis) this.exosuitRig.armsRoot.visible = !0;
    if (_exoBodyVis) this.exosuitRig.bodyRoot.visible = !0;
    if (_vrActive && _exoLVis) this.exosuitRig.leftArm.root.visible = !0;
    if (_vrActive && _exoRVis) this.exosuitRig.rightArm.root.visible = !0;
    if (this.portalClash) this.portalClash.update(t, p, this.audioKick || 0);
    if (this.portalGun) {
      this.portalGun.update(t, {
        onHopCrossed: (portalObj) => {
          this.onPortalGunHop?.(portalObj);
        },
        onTwinTeleport: (from, to) => {
          this.onPortalGunTwinTp?.(from, to);
        },
      });
      this.portalGun.renderTwinTextures();
    }
    if (_voxPrevVis) this.voxelPortals.previewMesh.visible = !0;
    const W = performance.now();
    if (
      ((this.fade = Math.min(1, this.fade + (i ? 1 : t * 0.6))),
      this.audioKick > 0.01 &&
        (this.postNow.exposure *= 1 + _(this.audioKick, 0, 1) * 0.12),
      _vrActive && this._xrHook)
    )
      this._xrHook.render(e, l, t);
    else {
      const c = this._desktopHook
        ? this._desktopHook.preRender(e, l, t, p)
        : null;
      c
        ? (this.renderer.setClearColor(198159, 1), this.renderer.render(c, p))
        : this.post.render(e.scene, p, this.postNow, this.time, this.fade);
    }
    this.frameCount++;
    const rt = performance.now();
    this._perfSub.renderMs = rt - b;
    this._perfSub.physicsMs = this.physicsFx?.stats?.stepMs || 0;
    this._perfSub.acousticsMs = this.acoustics?.state?.probeMs || 0;
    this._perfSub.frameMs = t * 1000;

    let Z = null;
    for (const c of z)
      u.has(c) ||
        (u.add(c),
        (Z || (Z = [])).push((c.type || "?") + (c.name ? ":" + c.name : "")));
    Z
      ? this.perf.shaders(e.def.id, y, Z, rt - b)
      : (this.perf.mark("portal-draw", W - b), this.perf.mark("draw", rt - W));
    const J = this.renderer.info;
    ((this.stats = {
      id: e.def.id,
      seed: e.seed,
      u: y,
      triangles: J.render.triangles - Y,
      tris: J.render.triangles - Y,
      calls: J.render.calls - q,
      portalTris: Y,
      portalCalls: q,
      ride: this.extras.ride?.def.id,
      companion: this.extras.comp?.def.id,
      style: this.style.activeId,
      buildMs: Math.round(e.buildMs),
      jsMs: Math.round(e.jsMs),
      renderMs: Math.round(this._perfSub.renderMs * 100) / 100,
      physicsMs: Math.round(this._perfSub.physicsMs * 100) / 100,
      acousticsMs: Math.round(this._perfSub.acousticsMs * 100) / 100,
      frameMs: Math.round(this._perfSub.frameMs * 100) / 100,
      bvhTris: this.fpsRig?.state?.bvhTriCount || 0,
      orbs: this.physicsFx?.stats?.activeOrbs || 0,
      shards: this.physicsFx?.stats?.activeShards || 0,
      crystals: this.physicsFx?.stats?.activeCrystals || 0,
      decals: this.physicsFx?.stats?.activeDecals || 0,
      shatteredProps: this.physicsFx?.stats?.shatteredProps || 0,
      enclosure: Math.round((this.acoustics?.state?.enclosure || 0) * 100) / 100,
      reverb: Math.round((this.acoustics?.state?.reverb || 0.35) * 100) / 100,
      occlusion: Math.round((this.acoustics?.state?.occlusion || 0) * 100) / 100,
      visor: this.post?.getVisor?.() || "off",
      sgsr: !!this.post?.getSgsr?.(),
      debugBvh: !!this.debugDraw?.isEnabled?.(),
      geometries: J.memory.geometries,
      textures: J.memory.textures,
      programs: J.programs?.length,
      pr: Math.round(this.pr * 100) / 100,
      quality: this.tier,
      fps: Math.round(this.fps),
      size: Math.floor(this.w * this.pr) + "x" + Math.floor(this.h * this.pr),
      aa: this.samples,
      next: l?.def.id,
      lens: Math.round((this.lensNow ?? 1) * 100) / 100,
      view: e.view.used ? +e.view._live : void 0,
    }),
      this._trash.length && this._clear(),
      this.adaptive &&
        a > 0 &&
        !this.boost &&
        !e.def.antechamber &&
        this._adapt(t));
  }
  setVisor(mode) {
    return this.post ? this.post.setVisor(mode) : "off";
  }
  cycleVisor() {
    return this.post ? this.post.cycleVisor() : "off";
  }
  getVisor() {
    return this.post ? this.post.getVisor() : "off";
  }
  setSgsr(enabled, strength = 0.85) {
    return this.post ? this.post.setSgsr(enabled, strength) : !1;
  }
  getSgsr() {
    return this.post ? this.post.getSgsr() : !1;
  }
  setDebugBvh(enabled) {
    return this.debugDraw ? this.debugDraw.setEnabled(enabled) : !1;
  }
  toggleDebugBvh() {
    return this.debugDraw ? this.debugDraw.toggle() : !1;
  }
  getDebugBvh() {
    return this.debugDraw ? this.debugDraw.isEnabled() : !1;
  }
  _getAimDirection() {
    if (this.freeFly) {
      return new f.Vector3(0, 0, -1)
        .applyEuler(new f.Euler(this.freePitch || 0, this.freeYaw || 0, 0, "YXZ"))
        .normalize();
    }
    return new f.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
  }
  startGrapple() {
    if (!this.cur || !this.fpsRig || !this.freeFly) return null;
    const dir = this._getAimDirection();
    return this.fpsRig.startGrapple(this.freePos, dir, this.cur.scene, 64);
  }
  releaseGrapple(catapult = !0) {
    return this.fpsRig ? this.fpsRig.releaseGrapple(this.freeVel, catapult) : !1;
  }
  throwPhysicsOrb(speed = 23) {
    if (!this.cur || !this.physicsFx) return null;
    const dir = this._getAimDirection();
    const origin = this.freeFly ? this.freePos : this.camera.position;
    this.fpsRig?.addTrauma?.(0.08);
    this.fpsRig?.triggerRecoil?.(0.045);
    this.exosuitRig?.triggerThrow?.();
    return this.physicsFx.throwOrb(origin, dir, this.cur.scene, this.freeFly ? this.freeVel : null, speed);
  }
  spawnBreakableCrystal(count = 1) {
    if (!this.cur || !this.physicsFx) return [];
    const dir = this._getAimDirection();
    const origin = this.freeFly ? this.freePos : this.camera.position;
    this.exosuitRig?.triggerPlaceCrystal?.();
    return this.physicsFx.spawnCrystal(origin, dir, this.cur.scene, this.fpsRig?.getBvh?.(), count);
  }
  setActiveSlot(slot) {
    const s = this.exosuitRig ? this.exosuitRig.setActiveSlot(slot) : 0;
    if (s === 3 && this.exosuitRig && !this.exosuitRig.state.flashlightOn) {
      this.exosuitRig.setFlashlight(!0);
    }
    return s;
  }
  getActiveSlot() {
    return this.exosuitRig ? this.exosuitRig.state.activeSlot : 0;
  }
  setFlashlight(on) {
    return this.exosuitRig ? this.exosuitRig.setFlashlight(on) : !1;
  }
  toggleFlashlight() {
    return this.exosuitRig ? this.exosuitRig.toggleFlashlight() : !1;
  }
  getFlashlight() {
    return !!this.exosuitRig?.state?.flashlightOn;
  }
  triggerSonarPulse() {
    this.post?.triggerSonarPulse?.();
    this.exosuitRig?.triggerVisorTap?.(this.freeFly ? this.freePos : this.camera.position);
    return !0;
  }
  setBodyVisible(on) {
    this.exosuitRig?.setUserVisible?.(on);
    return !!this.exosuitRig?.state?.userVisible;
  }
  getBodyVisible() {
    return this.exosuitRig ? !!this.exosuitRig.state.userVisible : !0;
  }
  setHeadBobEnabled(on) {
    this.fpsHeadBobEnabled = !!on;
    return this.fpsHeadBobEnabled;
  }
  setBaseFov(fov) {
    const v = Number(fov);
    this.fpsCustomFov = Number.isFinite(v) ? _(v, 55, 110) : null;
    return this.fpsCustomFov;
  }
  getExosuitDebugInfo() {
    return this.exosuitRig ? this.exosuitRig.getDebugInfo() : null;
  }
  addCameraTrauma(amount = 0.3) {
    return this.fpsRig ? this.fpsRig.addTrauma(amount) : 0;
  }
  setGravity(g) {
    return this.fpsRig ? this.fpsRig.setGravity(g) : 21;
  }
  setPortalGunVisual(spec) {
    this.exosuitRig?.setPortalGunVisual?.(spec);
  }
  firePortalGun(opts = {}) {
    return this.portalGun ? this.portalGun.fireAction(opts) : null;
  }
  async setPortalClash(worlds, style = "sphere") {
    if (!this.portalClash) return null;
    this.portalClash.clear();
    this.portalClash.setStyle(style);
    const list = Array.isArray(worlds) ? worlds : [worlds];
    const camPos = this.camera?.position?.clone?.() || new f.Vector3();
    const dir = this._getAimDirection ? this._getAimDirection() : new f.Vector3(0, 0, -1);
    for (let i = 0; i < Math.min(2, list.length); i++) {
      const impact = camPos.clone().addScaledVector(dir, 10 + i * 6);
      await this.portalClash.addClashWorld(list[i], impact, { style });
    }
    return this.portalClash.getState();
  }
  setPortalClashStyle(style) {
    return this.portalClash ? this.portalClash.setStyle(style) : "sphere";
  }
  clearPortalGun() {
    this.portalGun?.clearAll?.();
  }
  getPortalGunState() {
    return this.portalGun ? this.portalGun.getState() : null;
  }
  setHydraCanvas(canvas) {
    this.voxelPortals?.setHydraCanvas?.(canvas);
  }
  getHydraTexture() {
    return this.voxelPortals ? this.voxelPortals.getHydraTexture() : null;
  }
  setVoxelToolVisual(spec) {
    this.exosuitRig?.setVoxelToolVisual?.(spec);
    this.voxelPortals?.setToolPreviewStyle?.(spec);
  }
  fireVoxelTool(opts = {}) {
    return this.voxelPortals ? this.voxelPortals.fireAction(opts) : null;
  }
  fireVoxelToolSecondary(opts = {}) {
    return this.voxelPortals ? this.voxelPortals.fireSecondary(opts) : null;
  }
  undoVoxel() {
    return this.voxelPortals ? this.voxelPortals.undo() : !1;
  }
  redoVoxel() {
    return this.voxelPortals ? this.voxelPortals.redo() : !1;
  }
  clearVoxels() {
    this.voxelPortals?.clearAll?.();
  }
  setVoxelCustomStamp(voxObj) {
    return this.voxelPortals ? this.voxelPortals.setCustomStamp(voxObj) : null;
  }
  exportVoxelVox() {
    return this.voxelPortals ? this.voxelPortals.exportActiveVox() : null;
  }
  exportVoxelGlb() {
    return this.voxelPortals ? this.voxelPortals.exportActiveGlb() : null;
  }
  captureVoxelSnapshot() {
    return this.voxelPortals ? this.voxelPortals.captureSnapshot() : null;
  }
  restoreVoxelSnapshot(snap) {
    return this.voxelPortals ? this.voxelPortals.restoreSnapshot(snap) : !1;
  }
  getVoxelState() {
    return this.voxelPortals ? this.voxelPortals.getState() : null;
  }
  badPixels(t = 400, s = 225) {
    const e = this.renderer,
      i = this.cur,
      r =
        this._badRT ||
        (this._badRT = new f.WebGLRenderTarget(t, s, { type: f.FloatType })),
      a = e.getRenderTarget();
    (e.setRenderTarget(r),
      e.clear(),
      e.render(i.scene, this.camera),
      e.setRenderTarget(a));
    const n = new Float32Array(t * s * 4);
    e.readRenderTargetPixels(r, 0, 0, t, s, n);
    let l = 0,
      R = 0,
      x = 0,
      p = 0,
      y = 0,
      S = t,
      v = s,
      m = -1,
      o = -1;
    for (let w = 0; w < t * s; w++) {
      const F = n[w * 4],
        d = n[w * 4 + 1],
        g = n[w * 4 + 2];
      let Q = !1;
      if (F !== F || d !== d || g !== g) (l++, (Q = !0));
      else if (!isFinite(F) || !isFinite(d) || !isFinite(g)) (R++, (Q = !0));
      else {
        const k = Math.max(F, d, g);
        (k > y && (y = k),
          k > 400 && (p++, (Q = !0)),
          Math.min(F, d, g) < -0.01 && x++);
      }
      if (Q) {
        const k = w % t,
          L = (w / t) | 0;
        (k < S && (S = k),
          k > m && (m = k),
          L < v && (v = L),
          L > o && (o = L));
      }
    }
    return {
      nan: l,
      inf: R,
      big: p,
      neg: x,
      max: Math.round(y * 10) / 10,
      box: m >= 0 ? [S, v, m, o] : null,
    };
  }
  refresh() {
    const t = this.next;
    !t ||
      this.reveal > 0.01 ||
      this.opts.single ||
      ((this.next = null),
      t.ready && this._dispose(t),
      this.recent.pop(),
      (this.lastId = this.cur?.def.id),
      this._queueNext());
  }
  setQuality(t, s) {
    this.qualitySetting = ft.includes(t) ? t : "auto";
    const e =
      this.qualitySetting === "auto"
        ? ft.includes(s)
          ? s
          : this.autoGuess
        : this.qualitySetting;
    this._setTier(e);
  }
  _setTier(t) {
    ((this.tier = t),
      this._limits(),
      (this.pr = this.maxPR),
      this.gov.reset(performance.now()));
    const s = this._samplesFor(t);
    (s !== this.samples &&
      ((this.samples = s),
      this.post.setSamples(s),
      (this.portalRT.samples = s),
      this.portalRT.dispose()),
      this._resize(!0),
      this.events.quality(this.tier, this.qualitySetting));
  }
  skip() {
    this.next && this.next.ready
      ? ((this.boost = 1), (this._wantBoost = !1))
      : ((this._wantBoost = !0),
        !this.next &&
          !this.opts.single &&
          !this._disposed &&
          this._queueNext());
  }
  _adapt(t) {
    const s = this.gov,
      e = s.tick(t, performance.now(), {
        pr: this.pr,
        minPR: this.minPR,
        maxPR: this.maxPR,
        canDown: this.qualitySetting === "auto" && this.tier !== "low",
      });
    if (((this.fps = s.fps), !e)) return;
    const i = performance.now();
    (e.down
      ? this._setTier(ft[ft.indexOf(this.tier) - 1])
      : Math.abs(e.pr - this.pr) > 0.005 &&
        ((this.pr = e.pr), this._resize(!0)),
      this.perf.mark("resize", performance.now() - i + 1));
  }
}
export { ve as Engine };
