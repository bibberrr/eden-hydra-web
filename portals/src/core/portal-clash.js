/* EDEN // HYDRA — Portal-Dimension Clash Engine (AI Portals Three.js r170)
   Physically collides 1-2 additional live 3D AI Portal worlds into the active AI Portal world!
   Supports 3 live switchable styles:
     - "sphere": Rift Sphere (localized 3D dimensional tear bubble erupting at Portal Gun impact)
     - "fusion": Full World Fusion (2-3 complete 3D AI Portal worlds overlapping in real time)
     - "split":  Glitch / Split-Reality (animated audio-reactive diagonal tear plane + shimmering edge)
*/
import * as THREE from "three";
import * as kt from "../kit/core.js";

function makeClipPlanesForBox(center, halfSize) {
  const cx = center.x;
  const cy = center.y;
  const cz = center.z;
  return [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), cx + halfSize),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -cx + halfSize),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), cy + halfSize),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -cy + halfSize),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), cz + halfSize),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -cz + halfSize),
  ];
}

function makeRiftBubble(center, radius, colorHex) {
  const g = new THREE.Group();
  g.name = "eden-portal-clash-bubble";
  g.position.copy(center);
  g.userData.noCollide = true;

  const shellMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    wireframe: true,
  });
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 2), shellMat);
  shell.userData.noCollide = true;

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.96, 0.14, 8, 48), ringMat);
  ring1.userData.noCollide = true;
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.88, 0.11, 8, 40), ringMat);
  ring2.rotation.x = Math.PI * 0.5;
  ring2.userData.noCollide = true;

  g.add(shell, ring1, ring2);
  return { group: g, shell, shellMat, ring1, ring2, ringMat };
}

function makeSplitCurtain(center, colorHex) {
  const g = new THREE.Group();
  g.name = "eden-portal-clash-split-curtain";
  g.position.copy(center);
  g.userData.noCollide = true;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uKick: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uKick;
      varying vec2 vUv;
      void main() {
        float edge = abs(vUv.x - 0.5) * 2.0;
        float band = smoothstep(0.98, 0.72, edge);
        float scan = 0.55 + 0.45 * sin(vUv.y * 42.0 - uTime * 6.5);
        float glitch = step(0.84, fract(sin(floor(vUv.y * 28.0) * 19.7 + floor(uTime * 8.0) * 3.1) * 43758.5));
        vec3 col = mix(uColor, vec3(0.92, 0.98, 1.0), glitch * 0.6 + uKick * 0.4);
        float alpha = (0.06 + band * 0.11 * scan + glitch * 0.25) * smoothstep(1.0, 0.85, abs(vUv.y - 0.5) * 2.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(76, 44), mat);
  mesh.userData.noCollide = true;
  g.add(mesh);
  return { group: g, mesh, mat };
}

export class PortalDimensionClash {
  constructor(engine) {
    this.engine = engine;
    this.style = "sphere"; // "sphere" | "fusion" | "split"
    this.entries = []; // Active collided secondary 3D worlds (max 2 desktop, 1 VR/smooth)
    this.time = 0;
    this._baseScene = null;
    this._savedFogColor = null;
    this._savedBgColor = null;
    this._splitPlane = new THREE.Plane(new THREE.Vector3(1, 0.15, 0.2).normalize(), 0);
    this._splitCurtain = null;
    this._splitAnchor = new THREE.Vector3();
    this._loadSeq = 0;
  }

  setStyle(style) {
    const s = style === "fusion" || style === "split" ? style : "sphere";
    this.style = s;
    this._applyClippingForAll();
    this._syncVisualHelpers();
    return this.style;
  }

  _isQuest3() {
    if (typeof window === "undefined") return false;
    try {
      if (new URLSearchParams(window.location.search).get("quest3") === "1") return true;
      if (window.parent && window.parent !== window) {
        if (new URLSearchParams(window.parent.location.search).get("quest3") === "1") return true;
      }
    } catch {}
    return /OculusBrowser|Quest/i.test(navigator.userAgent || "");
  }

  _maxAllowed() {
    const vr = !!this.engine?.renderer?.xr?.isPresenting;
    const q = this.engine?.tier || this.engine?.quality?.tier;
    return vr || this._isQuest3() || q === "low" || q === "medium" ? 1 : 2;
  }

  _makeSixPlanes() {
    return [
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6),
      new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e6),
      new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e6),
    ];
  }

  _updateEntryClipPlanes(entry) {
    if (!entry.clipPlanes) {
      entry.clipPlanes = this._makeSixPlanes();
      this._applyMaterialClipping(entry.holder, entry.clipPlanes);
    }
    const p = entry.clipPlanes;
    if (this.style === "sphere") {
      const cx = entry.center.x;
      const cy = entry.center.y;
      const cz = entry.center.z;
      const h = entry.radius * 0.92;
      p[0].set(p[0].normal.set(-1, 0, 0), cx + h);
      p[1].set(p[1].normal.set(1, 0, 0), -cx + h);
      p[2].set(p[2].normal.set(0, -1, 0), cy + h);
      p[3].set(p[3].normal.set(0, 1, 0), -cy + h);
      p[4].set(p[4].normal.set(0, 0, -1), cz + h);
      p[5].set(p[5].normal.set(0, 0, 1), -cz + h);
    } else if (this.style === "split") {
      p[0].copy(this._splitPlane);
      for (let i = 1; i < 6; i++) p[i].constant = 1e6;
    } else {
      for (let i = 0; i < 6; i++) p[i].constant = 1e6;
    }
  }

  _applyMaterialClipping(root, planes) {
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || typeof m !== "object") continue;
        if (!m.userData) m.userData = {};
        m.clippingPlanes = planes && planes.length ? planes : null;
        m.clipShadows = false;
      }
    });
  }

  _applyClippingForAll() {
    const renderer = this.engine?.renderer;
    if (!renderer) return;
    renderer.localClippingEnabled = this.entries.length > 0;
    for (const entry of this.entries) {
      this._updateEntryClipPlanes(entry);
    }
  }

  _syncVisualHelpers() {
    const curScene = this.engine?.cur?.scene;
    if (!curScene) return;
    for (const entry of this.entries) {
      if (entry.bubble) {
        entry.bubble.group.visible = this.style === "sphere";
      }
    }
    if (this._splitCurtain) {
      this._splitCurtain.group.visible = this.style === "split" && this.entries.length > 0;
    } else if (this.style === "split" && this.entries.length > 0) {
      this._splitAnchor.copy(this.entries[0].center);
      this._splitCurtain = makeSplitCurtain(this._splitAnchor, 0x22d3ee);
      curScene.add(this._splitCurtain.group);
    }
  }

  async addClashWorld(worldId, impactPos, opts = {}) {
    const engine = this.engine;
    const catalog = engine?.registry || engine?.catalog;
    if (!engine || !Array.isArray(catalog)) return null;
    for (let w = 0; w < 40 && !engine.cur?.scene; w++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    const cur = engine?.cur;
    if (!cur?.scene) return null;

    if (opts.style) this.style = opts.style === "fusion" || opts.style === "split" ? opts.style : "sphere";

    if (this._baseScene && this._baseScene !== cur.scene) {
      this.clear();
    }
    this._baseScene = cur.scene;

    // Resolve target world definition from the 471-world catalog (never colliding with itself!)
    const pool = catalog.filter(
      (w) => w && w.id && w.available !== false && !w.antechamber && w.id !== cur.def?.id && !this.entries.some((e) => e.worldId === w.id),
    );
    if (!pool.length) return null;

    let def = null;
    if (worldId && worldId !== "random") {
      const q = String(worldId).trim().toLowerCase();
      def =
        pool.find((w) => w.id.toLowerCase() === q) ||
        pool.find((w) => (w.name || "").toLowerCase().includes(q)) ||
        pool.find((w) => (w.category || "").toLowerCase() === q);
    }
    if (!def) {
      def = pool[Math.floor(Math.random() * pool.length)];
    }

    // Enforce Quest 3 / FPS cap by evicting oldest clash entry
    const cap = this._maxAllowed();
    while (this.entries.length >= cap) {
      this._removeEntry(this.entries.shift());
    }

    const seq = ++this._loadSeq;
    try {
      let buildDef = def;
      if (!buildDef.build && typeof buildDef.load === "function") {
        const mod = await buildDef.load();
        buildDef = { ...buildDef, ...(mod.default || {}) };
      }
      if (seq !== this._loadSeq || engine.cur !== cur) return null;
      if (typeof buildDef.build !== "function") return null;

      // Build lightweight compatible world context matching Engine._load()
      const baseCtx = cur.ctx || {};
      const seed = ((baseCtx.seed || 1337) ^ (this.entries.length * 9973 + 42)) >>> 0;
      const deferQ = [];
      const clashCtx = {
        ...baseCtx,
        THREE,
        core: kt,
        seed,
        rng: kt.makeRng(seed),
        noise: kt.makeNoise(seed ^ 1540483477),
        renderer: engine.renderer,
        aspect: (engine.w || 1280) / Math.max(1, engine.h || 720),
        yield: async () => {},
        frame: async () => {},
        through: false,
        quality: {
          level: "low",
          detail: this._isQuest3() ? 0.35 : 0.48,
          mobile: true,
        },
        flight: { rate: 1 },
        from: null,
        suite: null,
        vary: { hour: "any", rare: false, density: this._isQuest3() ? 0.5 : 0.65, mood: 0.5 },
      };

      const prevDefer = engine.renderer.kitDefer;
      engine.renderer.kitDefer = deferQ;
      let built;
      try {
        built = await buildDef.build(clashCtx);
        let guard = 0;
        while (deferQ.length && guard++ < 600) {
          if (deferQ[0](guard > 250) !== false) deferQ.shift();
        }
      } finally {
        if (engine.renderer.kitDefer === deferQ) engine.renderer.kitDefer = prevDefer || null;
      }

      if (!built?.scene || engine.cur !== cur) {
        built?.dispose?.();
        this._disposeObjectTree(built?.scene);
        return null;
      }

      // Mount secondary world's scene children cleanly into a transformable clash holder aligned to impactPos
      const holder = new THREE.Group();
      holder.name = `eden-portal-clash-world-${def.id}`;
      holder.userData.noCollide = true;

      const center = impactPos ? impactPos.clone() : engine.camera.position.clone().add(new THREE.Vector3(0, 0, -10));
      let worldOrigin = new THREE.Vector3(0, 0, 0);
      try {
        if (built.path?.frameAt) {
          const fr = built.path.frameAt(0.12);
          if (fr?.isMatrix4) worldOrigin.setFromMatrixPosition(fr);
          else if (fr?.pos) worldOrigin.copy(fr.pos);
        }
      } catch {}

      const inner = new THREE.Group();
      inner.userData.noCollide = true;
      inner.position.copy(center).sub(worldOrigin);
      const children = [...built.scene.children];
      for (const ch of children) {
        if (!ch || ch.isCamera) continue;
        // Skip duplicate lights that would recompile every PBR shader in the base world!
        if (ch.isLight) continue;
        inner.add(ch);
      }
      inner.traverse((obj) => {
        obj.userData.noCollide = true;
        if (obj.isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
      });
      holder.add(inner);

      const paletteHex =
        built.scene.fog?.color?.getHex?.() ??
        built.scene.background?.getHex?.() ??
        (this.entries.length % 2 === 0 ? 0x22d3ee : 0xd946ef);
      const radius = 17.5;
      const bubble = makeRiftBubble(center, radius, paletteHex);
      bubble.group.visible = this.style === "sphere";
      cur.scene.add(holder);
      cur.scene.add(bubble.group);

      // Save base fog/bg colors once so clear() restores 100% original world atmosphere
      if (!this._savedFogColor && cur.scene.fog?.color) {
        this._savedFogColor = cur.scene.fog.color.clone();
      }
      if (!this._savedBgColor && cur.scene.background?.isColor) {
        this._savedBgColor = cur.scene.background.clone();
      }

      const entry = {
        worldId: def.id,
        worldName: def.name || def.id,
        category: def.displayCategory || def.category || "multiverse",
        accentHex: "#" + new THREE.Color(paletteHex).getHexString(),
        fogColor: built.scene.fog?.color ? built.scene.fog.color.clone() : new THREE.Color(paletteHex),
        world: built,
        holder,
        inner,
        bubble,
        center,
        radius,
        openAnim: 0,
        clipPlanes: null,
      };
      this.entries.push(entry);
      this._applyClippingForAll();
      this._syncVisualHelpers();
      return this.getState();
    } catch (err) {
      console.warn("PortalDimensionClash load failed:", def?.id, err);
      return null;
    }
  }

  _disposeObjectTree(root) {
    if (!root) return;
    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    try {
      root.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === "function") {
          geos.add(obj.geometry);
        }
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of list) {
            if (!m || typeof m !== "object") continue;
            mats.add(m);
            for (const val of Object.values(m)) {
              if (val && val.isTexture && !val.userData?.sharedVoxelTex) texs.add(val);
            }
            if (m.uniforms && typeof m.uniforms === "object") {
              for (const u of Object.values(m.uniforms)) {
                const uv = u && u.value;
                if (uv && uv.isTexture && !uv.userData?.sharedVoxelTex) texs.add(uv);
              }
            }
          }
        }
      });
    } catch {}
    for (const tex of texs) {
      try {
        tex.dispose();
      } catch {}
    }
    for (const mat of mats) {
      try {
        mat.dispose();
      } catch {}
    }
    for (const geo of geos) {
      try {
        geo.dispose();
      } catch {}
    }
  }

  _removeEntry(entry) {
    if (!entry) return;
    if (this._baseScene) {
      this._baseScene.remove(entry.holder);
      if (entry.bubble) this._baseScene.remove(entry.bubble.group);
    } else {
      entry.holder?.parent?.remove?.(entry.holder);
      entry.bubble?.group?.parent?.remove?.(entry.bubble.group);
    }
    try {
      entry.world?.dispose?.();
    } catch {}
    this._disposeObjectTree(entry.holder);
    this._disposeObjectTree(entry.world?.scene);
    if (entry.bubble) {
      entry.bubble.shell.geometry.dispose();
      entry.bubble.shellMat.dispose();
      entry.bubble.ring1.geometry.dispose();
      entry.bubble.ring2.geometry.dispose();
      entry.bubble.ringMat.dispose();
    }
  }

  clear() {
    this._loadSeq++;
    while (this.entries.length) this._removeEntry(this.entries.pop());
    if (this._splitCurtain) {
      if (this._baseScene) this._baseScene.remove(this._splitCurtain.group);
      else this._splitCurtain.group?.parent?.remove?.(this._splitCurtain.group);
      this._splitCurtain.mesh.geometry.dispose();
      this._splitCurtain.mat.dispose();
    }
    this._splitCurtain = null;
    if (this._baseScene) {
      if (this._savedFogColor && this._baseScene.fog?.color) {
        this._baseScene.fog.color.copy(this._savedFogColor);
      }
      if (this._savedBgColor && this._baseScene.background?.isColor) {
        this._baseScene.background.copy(this._savedBgColor);
      }
    }
    this._savedFogColor = null;
    this._savedBgColor = null;
    this._baseScene = null;
    if (this.engine?.renderer) this.engine.renderer.localClippingEnabled = false;
  }

  dispose() {
    this.clear();
  }

  update(dt, camera, audioKick = 0) {
    const curScene = this.engine?.cur?.scene;
    if (!this.entries.length) return;
    if (this._baseScene && curScene && this._baseScene !== curScene) {
      // Base AI Portal world changed — clear old clash cleanly!
      this.clear();
      return;
    }
    const d = Math.max(0.001, Math.min(0.05, dt || 0.016));
    this.time += d;

    let strongestMix = 0;
    let strongestFog = null;

    for (const entry of this.entries) {
      entry.openAnim = Math.min(1, entry.openAnim + d * 1.45);
      const ease = 1 - Math.pow(1 - entry.openAnim, 3);
      if (entry.bubble) {
        entry.bubble.group.scale.setScalar(Math.max(0.05, ease));
        entry.bubble.shell.rotation.y += d * 0.25;
        entry.bubble.ring1.rotation.z += d * 0.65;
        entry.bubble.ring2.rotation.y -= d * 0.8;
      }
      try {
        entry.world?.update?.(d, this.time, camera, 0.2);
      } catch {}

      if (camera?.position) {
        const dist = camera.position.distanceTo(entry.center);
        const mix =
          this.style === "fusion"
            ? 0.42 * ease
            : this.style === "split"
              ? 0.34 * ease
              : Math.max(0, 1 - dist / (entry.radius * 1.1)) * 0.72 * ease;
        if (mix > strongestMix) {
          strongestMix = mix;
          strongestFog = entry.fogColor;
        }
      }
    }

    // Animate Glitch / Split-Reality plane + curtain
    if (this.style === "split" && this._splitCurtain) {
      const ang = this.time * 0.28 + audioKick * 0.22;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      const wobble = Math.sin(this.time * 0.9) * 5.0;
      const px = this._splitAnchor.x + nx * wobble;
      const pz = this._splitAnchor.z + nz * wobble;
      this._splitPlane.normal.set(nx, 0.12, nz).normalize();
      this._splitPlane.constant = -(this._splitPlane.normal.x * px + this._splitPlane.normal.y * this._splitAnchor.y + this._splitPlane.normal.z * pz);
      this._splitCurtain.group.position.set(px, this._splitAnchor.y, pz);
      this._splitCurtain.group.lookAt(px + nx, this._splitAnchor.y, pz + nz);
      this._splitCurtain.mat.uniforms.uTime.value = this.time;
      this._splitCurtain.mat.uniforms.uKick.value = audioKick;
      for (const entry of this.entries) {
        if (entry.clipPlanes?.[0]) entry.clipPlanes[0].copy(this._splitPlane);
      }
    }

    // Smoothly blend base world fog/sky with collided AI Portal's atmosphere!
    if (strongestFog && curScene) {
      if (this._savedFogColor && curScene.fog?.color) {
        curScene.fog.color.copy(this._savedFogColor).lerp(strongestFog, strongestMix);
      }
      if (this._savedBgColor && curScene.background?.isColor) {
        curScene.background.copy(this._savedBgColor).lerp(strongestFog, strongestMix * 0.8);
      }
    }
  }

  getState() {
    return {
      active: this.entries.length > 0,
      style: this.style,
      count: this.entries.length,
      worlds: this.entries.map((e) => ({
        id: e.worldId,
        name: e.worldName,
        category: e.category,
        accentHex: e.accentHex,
      })),
    };
  }
}
