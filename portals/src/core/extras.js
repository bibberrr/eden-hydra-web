import * as d from "three";
import * as V from "../kit/core.js";
import { RIDES as j, COMPANIONS as M } from "../extras.js";
const { clamp: m, smoothstep: y, makeRng: Q, makeNoise: H, hashSeed: E } = V,
  D = new d.Vector3(0, 1, 0),
  _ = new d.Vector3(),
  N = new d.Vector3(),
  w = new d.Vector3(),
  x = new d.Vector3(),
  F = new d.Vector3(),
  I = new d.Vector3(),
  L = new d.Matrix4(),
  v = new d.Quaternion(),
  A = new d.Color();
function O(p) {
  const e = {
    has: !1,
    key: new d.Color(1, 1, 1),
    keyIntensity: 0,
    keyDir: new d.Vector3(0.4, 0.8, 0.4),
    ambient: new d.Color(0, 0, 0),
    level: 0,
  };
  p.traverse((t) => {
    !t.isLight ||
      !t.visible ||
      ((e.has = !0),
      t.isDirectionalLight && t.intensity > e.keyIntensity
        ? ((e.keyIntensity = t.intensity),
          e.key.copy(t.color),
          e.keyDir
            .copy(t.position)
            .sub(t.target ? t.target.position : _.set(0, 0, 0))
            .normalize())
        : t.isHemisphereLight
          ? e.ambient.add(
              A.copy(t.color)
                .lerp(t.groundColor, 0.5)
                .multiplyScalar(t.intensity),
            )
          : t.isAmbientLight &&
            e.ambient.add(A.copy(t.color).multiplyScalar(t.intensity)));
  });
  const i = (t) => 0.2126 * t.r + 0.7152 * t.g + 0.0722 * t.b;
  return ((e.level = i(e.ambient) + i(e.key) * e.keyIntensity * 0.5), e);
}
const b = (p, e) =>
  !p.media || !p.media.length || p.media.some((i) => e.includes(i));
class Y {
  constructor(e) {
    ((this.e = e),
      (this.ride = null),
      (this.comp = null),
      (this.rideQuat = new d.Quaternion()),
      (this.rideInit = !1),
      (this.fill = { value: new d.Color(0, 0, 0) }),
      (this._fillTarget = new d.Color(0, 0, 0)),
      (this.state = {
        speed: 0,
        turn: 0,
        u: 0,
        presence: 1,
        crossing: 0,
        remaining: 0,
        entered: 0,
        prev: null,
        portalColor: "#9fd0ff",
        camera: null,
        world: null,
        light: null,
        path: null,
        dist: 0,
        length: 1,
        ahead: null,
        fill: this.fill,
      }),
      (this.state.ahead = (i, t) => {
        const n = this.state;
        return n.path.posAtDist(m(n.dist + i, 0, n.length), t);
      }));
  }
  _chooseRide(e, i) {
    const t = this.e.settings.ride,
      n = e.media,
      s = e.xrng;
    if (
      t === "off" ||
      e.world.ride === "none" ||
      (t === "auto" && this.e.gentle)
    )
      return null;
    const r = j.filter((c) => b(c, n));
    if (t && t !== "auto") {
      const c = j.find((u) => u.id === t);
      return c && (this.e.opts.freeze || b(c, n)) ? c : null;
    }
    if (!r.length) return null;
    const l = r.find((c) => c.id === i);
    if (l && s.chance(0.5)) return l;
    const a = r.find((c) => c.id === e.world.ride);
    if (a && s.chance(0.8)) return a;
    if (!s.chance(Math.min(0.5, 0.08 * r.length))) return null;
    const o = r.filter((c) => c.id !== i);
    return s.pick(o.length ? o : r);
  }
  _chooseCompanion(e, i) {
    const t = this.e.settings.companion,
      n = e.xrng;
    if (t === "off" || e.world.companion === "none") return null;
    const s = M.filter((a) => b(a, e.media));
    if (t && t !== "auto") {
      const a = M.find((o) => o.id === t);
      return a && (this.e.opts.freeze || b(a, e.media)) ? a : null;
    }
    if (!s.length) return null;
    const r = s.find((a) => a.id === i);
    if (r && n.chance(0.5)) return r;
    if (!n.chance(Math.min(0.4, 0.08 * s.length))) return null;
    const l = s.filter((a) => a.id !== i);
    return n.pick(l.length ? l : s);
  }
  _ctx(e, i) {
    const t = E(e.seed + ":" + i),
      n = this.fill,
      s = (r) => {
        const l = r.onBeforeCompile;
        return (
          (r.onBeforeCompile = (a, o) => {
            (l && l(a, o),
              (a.uniforms.uExtraFill = n),
              (a.fragmentShader = a.fragmentShader
                .replace(
                  "#include <common>",
                  `#include <common>
uniform vec3 uExtraFill;`,
                )
                .replace(
                  "#include <emissivemap_fragment>",
                  `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * uExtraFill;`,
                )));
          }),
          r
        );
      };
    return {
      THREE: d,
      core: V,
      seed: t,
      rng: Q(t),
      noise: H(t ^ 625341585),
      renderer: this.e.renderer,
      yield: () => this.e._yield(),
      fill: n,
      lit: s,
      light: e.light,
      world: { id: e.def.id, category: e.def.category, media: e.media },
    };
  }
  async _make(e, i, t) {
    const n = e.build ? e : (await e.load()).default,
      s = await n.build(this._ctx(i, t + ":" + e.id));
    return (
      (s.object.userData.noCollide = !0),
      s.object.traverse((r) => {
        ((r.userData.noCollide = !0),
          (r.frustumCulled = !1),
          (r.castShadow = !1),
          (r.receiveShadow = !1));
      }),
      { def: { ...e, ...n }, inst: s, presence: 0, kind: t }
    );
  }
  async prepare(e, i) {
    ((e.xrng = Q(E(e.seed + ":extras"))),
      (e.light = O(e.scene)),
      (e.extras = { ride: null, comp: null }));
    const t = i ? i.extras?.ride : null,
      n = i ? i.extras?.comp : null,
      s = this._chooseRide(e, t?.def.id),
      r = this._chooseCompanion(e, n?.def.id);
    try {
      s &&
        (e.extras.ride =
          t && t.def.id === s.id ? t : await this._make(s, e, "ride"));
    } catch (l) {
      console.error("ride failed", s.id, l);
    }
    try {
      r &&
        (e.extras.comp =
          n && n.def.id === r.id ? n : await this._make(r, e, "companion"));
    } catch (l) {
      console.error("companion failed", r.id, l);
    }
    e.xwarm = [];
    for (const l of [e.extras.ride, e.extras.comp]) {
      if (!l) continue;
      if (l !== t && l !== n && this.e.opts.prepare !== !1) {
        (e.scene.add(l.inst.object), e.xwarm.push(l.inst.object));
        continue;
      }
      const a = this.e.renderer;
      let o = null;
      try {
        (a.setRenderTarget(this.e._warmRT),
          (o = a.compileAsync(l.inst.object, this.e.camera, e.scene)));
      } catch {
      } finally {
        a.setRenderTarget(null);
      }
      try {
        await o;
      } catch {}
    }
  }
  _fillFor(e) {
    const i = e.light,
      t = this._fillTarget;
    if (!i || !i.has) {
      const n = e.scene.fog;
      n
        ? t.copy(n.color).multiplyScalar(0.6).addScalar(0.08)
        : t.setScalar(0.45);
    } else t.setScalar(m(0.12 - i.level * 0.2, 0.015, 0.12));
  }
  enter(e, i) {
    const t = e.extras || { ride: null, comp: null };
    for (const [n, s] of [
      ["ride", t.ride],
      ["comp", t.comp],
    ]) {
      const r = this[n];
      (r && r !== s && (r.inst.object.removeFromParent(), this._free(r)),
        s &&
          (e.scene.add(s.inst.object),
          r !== s && (s.presence = this.e.opts.freeze ? 1 : 0)),
        (this[n] = s || null));
    }
    (this._fillFor(e),
      i || this.fill.value.copy(this._fillTarget),
      (this.state.entered = 0),
      (this.state.prev = i
        ? {
            id: i.def.id,
            category: i.def.category,
            color: i.portalSpec.color || "#9fd0ff",
          }
        : null),
      (this.state.portalColor = e.portalSpec.color || "#9fd0ff"));
  }
  onSwap(e, i) {
    if ((this.rideQuat.premultiply(e), this.comp && this.comp.inst.onSwap))
      try {
        this.comp.inst.onSwap(i);
      } catch (t) {
        console.warn(t);
      }
  }
  release(e) {
    const i = e.extras;
    if (i) {
      for (const t of ["ride", "comp"])
        i[t] &&
          i[t] !== this.ride &&
          i[t] !== this.comp &&
          !i[t].inst.object.parent &&
          this._free(i[t]);
      e.extras = null;
    }
  }
  _free(e) {
    if (!e.freed) {
      e.freed = !0;
      try {
        e.inst.dispose?.();
      } catch (i) {
        console.warn(i);
      }
      e.inst.object.traverse((i) => {
        i.geometry && i.geometry.dispose();
        const t = i.material
          ? Array.isArray(i.material)
            ? i.material
            : [i.material]
          : [];
        for (const n of t) {
          for (const s in n) {
            const r = n[s];
            r && r.isTexture && r.dispose();
          }
          if (n.uniforms)
            for (const s in n.uniforms) {
              const r = n.uniforms[s]?.value;
              r && r.isTexture && r.dispose();
            }
          n.dispose();
        }
      });
    }
  }
  near(e) {
    return this.ride ? Math.min(e, this.ride.def.near ?? 0.45) : e;
  }
  update(e, i, t, n, s, r, l, a) {
    const o = this.state,
      c = i.path,
      u = i.dist,
      g = !!this.e.opts.freeze;
    ((o.entered += e),
      (o.speed = l),
      (o.u = s),
      (o.remaining = r),
      (o.camera = n),
      (o.light = i.light),
      (o.path = c),
      (o.dist = u),
      (o.length = c.length),
      (o.world = i.def),
      (o.crossing = 1 - y(0, 40, r)),
      this.fill.value.lerp(this._fillTarget, g ? 1 : 1 - Math.exp(-e * 1.5)),
      c.tangentAtDist(u, w),
      c.tangentAtDist(Math.min(u + 14, c.length), x));
    const R = w.z * x.x - w.x * x.z;
    ((o.turn = R),
      _.copy(w).lerp(x, 0.35).normalize(),
      F.crossVectors(_, D).normalize(),
      I.copy(D)
        .addScaledVector(F, m(-R * 0.5, -0.3, 0.3))
        .normalize(),
      L.lookAt(N.set(0, 0, 0), _, I),
      v.setFromRotationMatrix(L),
      v.slerp(n.quaternion, this.ride ? (this.ride.def.gaze ?? 0.7) : 0.7),
      !this.rideInit || g
        ? (this.rideQuat.copy(v), (this.rideInit = !0))
        : this.rideQuat.slerp(v, 1 - Math.exp(-e * 3.2)));
    const f = this.ride;
    if (f) {
      const k = this.e.freeFly
        ? 0
        : t && t.extras && t.extras.ride !== f
          ? y(22, 70, r)
          : 1;
      ((f.presence = g
        ? this.e.freeFly
          ? 0
          : 1
        : f.presence + m(k - f.presence, -e * (this.e.freeFly ? 3.5 : 0.9), e * 0.45)),
        (o.presence = f.presence));
      const S = f.inst.object,
        C = f.def.stow || [0, -3.2, 0.6],
        z = 1 - y(0, 1, f.presence);
      if (
        (S.quaternion.copy(this.rideQuat),
        S.position
          .set(C[0] * z, C[1] * z, C[2] * z)
          .applyQuaternion(this.rideQuat)
          .add(n.position),
        (S.visible = !this.e.freeFly && f.presence > 0.002),
        !(a && f._ran))
      ) {
        f._ran = !0;
        try {
          f.inst.update?.(e, i.time, o);
        } catch (q) {
          f._err || ((f._err = 1), console.error(q));
        }
      }
    }
    const h = this.comp;
    if (h) {
      const T = t && t.extras && t.extras.comp !== h;
      if (
        ((h.presence = g
          ? 1
          : h.presence +
            m((T ? y(10, 60, r) : 1) - h.presence, -e * 0.8, e * 0.4)),
        (o.presence = h.presence),
        !(a && h._ran))
      ) {
        h._ran = !0;
        try {
          h.inst.update?.(e, i.time, o);
        } catch (k) {
          h._err || ((h._err = 1), console.error(k));
        }
      }
    }
  }
}
export { Y as Extras, O as scanLights };
