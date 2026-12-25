/* EDEN // HYDRA — Dimensional Portal Gun Engine (AI Portals · Three.js r170)
   Plasma Bolts + Rick & Morty Fluid-Vortex GLSL + Oblique Live Render-Target Twin Portals (A↔B) +
   Momentum & Orb Pass-Through + Portal-Dimension Clash Integration + 5 Reality Anomalies + 4× Cluster Burst */
import * as THREE from "three";

function createLiquidVortexMatR170(primaryHex, secondaryHex, tex = null, hasLiveRt = false) {
  const uniforms = {
    uTime: { value: 0 },
    uOpen: { value: 0 },
    uColA: { value: new THREE.Color(primaryHex || "#39ff14") },
    uColB: { value: new THREE.Color(secondaryHex || "#ccff88") },
    uTex: { value: tex },
    uHasTex: { value: tex ? 1.0 : 0.0 },
    uLiveRt: { value: hasLiveRt ? 1.0 : 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec4 vClipPos;
      void main() {
        vUv = uv;
        vec4 cp = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vClipPos = cp;
        gl_Position = cp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpen;
      uniform vec3 uColA;
      uniform vec3 uColB;
      uniform sampler2D uTex;
      uniform float uHasTex;
      uniform float uLiveRt;
      varying vec2 vUv;
      varying vec4 vClipPos;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) { v += a * noise(p); p = rot * p * 2.05; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float edgeWave = 0.07 * sin(ang * 7.0 + uTime * 3.1)
                       + 0.045 * sin(ang * 13.0 - uTime * 4.7)
                       + 0.04 * (fbm(vec2(cos(ang), sin(ang)) * 3.2 + uTime * 0.6) - 0.5);
        float rad = r + edgeWave;
        if (rad > 1.0) discard;

        float twist = (1.0 - r) * 3.2 - uTime * 2.4;
        float ca = cos(twist), sa = sin(twist);
        vec2 sp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
        float q = fbm(sp * 3.0 + vec2(uTime * 0.45, -uTime * 0.35));
        float w = fbm(sp * 4.5 + vec2(q * 2.1, -q * 1.7) + uTime * 0.25);

        vec3 fluid = mix(uColA * 0.32, uColA, smoothstep(0.18, 0.65, w));
        fluid = mix(fluid, uColB * 1.35, smoothstep(0.58, 0.92, w));
        fluid += vec3(0.95, 1.0, 0.92) * smoothstep(0.82, 0.98, w) * 0.55;
        float rim = smoothstep(0.64, 0.96, rad);
        vec3 col = fluid;

        if (uHasTex > 0.5) {
          vec2 sampleUv;
          if (uLiveRt > 0.5) {
            vec2 ndc = (vClipPos.xy / max(0.0001, vClipPos.w)) * 0.5 + 0.5;
            sampleUv = clamp(ndc + (q - 0.5) * 0.015 * rim, 0.01, 0.99);
          } else {
            sampleUv = clamp(p * 0.46 + 0.5 + (q - 0.5) * 0.05, 0.01, 0.99);
          }
          vec3 peek = texture2D(uTex, sampleUv).rgb;
          float windowMask = smoothstep(0.82, 0.38, rad);
          col = mix(fluid * 1.25, peek * 1.08, windowMask * (uLiveRt > 0.5 ? 0.92 : 0.72));
        }
        col = mix(col, uColB * 1.45, rim * 0.75);
        float alpha = smoothstep(1.0, 0.88, rad) * clamp(uOpen, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  return { mat, uniforms };
}

export class PortalsPortalGun {
  constructor(engine, clashManager) {
    this.engine = engine;
    this.clash = clashManager;
    this.root = new THREE.Group();
    this.root.name = "eden-portals-portalgun-root";
    this.root.userData.noCollide = true;
    this._attachedScene = null;

    this.time = 0;
    this.bolts = [];
    this.splats = [];
    this.hopPortals = [];
    this.twinA = null;
    this.twinB = null;
    this.anomaly = null;
    this._tpCooldown = 0;
    this._rtToggle = 0;

    this.isQuest3 = (() => {
      if (typeof window === "undefined") return false;
      try {
        if (new URLSearchParams(window.location.search).get("quest3") === "1") return true;
        if (window.parent && window.parent !== window) {
          if (new URLSearchParams(window.parent.location.search).get("quest3") === "1") return true;
        }
      } catch {}
      return /OculusBrowser|Quest/i.test(navigator.userAgent || "");
    })();
    this.rtSize = 384;
    this.maxAniso = Math.min(8, this.engine?.renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    this.rtA = new THREE.WebGLRenderTarget(this.rtSize, this.rtSize, { depthBuffer: true, stencilBuffer: false });
    this.rtB = new THREE.WebGLRenderTarget(this.rtSize, this.rtSize, { depthBuffer: true, stencilBuffer: false });
    this.rtA.texture.anisotropy = this.maxAniso;
    this.rtB.texture.anisotropy = this.maxAniso;
    this.portalCam = new THREE.PerspectiveCamera(72, 1, 0.1, 280);

    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._vPlayerWorld = new THREE.Vector3();
    this._vCamPos = new THREE.Vector3();
    this._lastProxHaptic = 0;
    this._m1 = new THREE.Matrix4();
    this._m2 = new THREE.Matrix4();
    this._m3 = new THREE.Matrix4();
    this._mRotY = new THREE.Matrix4().makeRotationY(Math.PI);
    this._plane = new THREE.Plane();
    this._clipVec = new THREE.Vector4();
    this._clipQ = new THREE.Vector4();
  }

  _ensureScene() {
    const sc = this.engine?.cur?.scene;
    if (!sc) return null;
    if (this._attachedScene !== sc) {
      this.clearAll();
      if (this._attachedScene) this._attachedScene.remove(this.root);
      sc.add(this.root);
      this._attachedScene = sc;
    }
    return sc;
  }

  _makeLabel(code, title, accentHex) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "rgba(4, 12, 10, 0.9)";
    ctx.fillRect(8, 8, 496, 112);
    ctx.strokeStyle = accentHex || "#39ff14";
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = accentHex || "#39ff14";
    ctx.font = "bold 34px monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(code || "C-137").slice(0, 14), 256, 52);
    ctx.fillStyle = "#ecfff5";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText(String(title || "MULTIVERSE").slice(0, 26), 256, 96);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = this.maxAniso || 1;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), mat);
    mesh.userData.noCollide = true;
    return { mesh, tex, mat };
  }

  _makePreviewTex(colorA, colorB, worldId) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    g.addColorStop(0, colorB || "#d4ff96");
    g.addColorStop(0.5, colorA || "#39ff14");
    g.addColorStop(1, "#041609");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = this.maxAniso || 1;
    const id = String(worldId || "");
    if (id && id !== "random" && !id.startsWith("eden:")) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          ctx.drawImage(img, 0, 0, 256, 256);
          tex.needsUpdate = true;
        } catch {}
      };
      img.src = `./thumbs/${id}.jpg`;
    }
    return tex;
  }

  _spawnSplat(pos, colorHex) {
    this._ensureScene();
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex || "#39ff14",
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.35, 1.0, 24), mat);
    mesh.position.copy(pos);
    mesh.lookAt(this.engine.camera.position);
    mesh.userData.noCollide = true;
    this.root.add(mesh);
    this.splats.push({ mesh, mat, age: 0, maxAge: 0.45 });
  }

  _createPortal(opts) {
    this._ensureScene();
    const {
      pos,
      facingDir,
      colorA = "#39ff14",
      colorB = "#ccff88",
      code = "C-137",
      title = "AI Portal",
      targetId = "random",
      liveTex = null,
      kind = "hop",
      pairSlot = null,
    } = opts;

    const group = new THREE.Group();
    group.name = `eden-portals-pg-${kind}`;
    group.userData.noCollide = true;
    const rx = 1.45;
    const ry = 2.05;

    const tex = liveTex || this._makePreviewTex(colorA, colorB, targetId);
    const { mat: apMat, uniforms } = createLiquidVortexMatR170(colorA, colorB, tex, !!liveTex);
    const apGeo = new THREE.CircleGeometry(1, 48);
    apGeo.scale(rx, ry, 1);
    const aperture = new THREE.Mesh(apGeo, apMat);
    aperture.userData.noCollide = true;
    group.add(aperture);

    const haloGeo = new THREE.RingGeometry(0.95, 1.15, 40);
    haloGeo.scale(rx, ry, 1);
    const haloMat = new THREE.MeshBasicMaterial({
      color: colorA,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.z = 0.03;
    halo.userData.noCollide = true;
    group.add(halo);

    const label = this._makeLabel(code, title, colorA);
    label.mesh.position.set(0, ry + 0.5, 0);
    group.add(label.mesh);

    const fDir = (facingDir || new THREE.Vector3(0, 0, 1)).clone();
    fDir.y = 0;
    if (fDir.lengthSq() < 1e-4) fDir.set(0, 0, 1);
    fDir.normalize();
    group.position.copy(pos);
    group.lookAt(pos.x + fDir.x, pos.y, pos.z + fDir.z);
    this.root.add(group);

    return {
      kind,
      pairSlot,
      group,
      aperture,
      apMat,
      uniforms,
      halo,
      haloMat,
      label,
      ownTex: liveTex ? null : tex,
      pos: pos.clone(),
      facingDir: fDir,
      targetId,
      code,
      title,
      openAnim: 0,
      prevZ: null,
      consumed: false,
      consumeAnim: 0,
    };
  }

  _disposePortal(p) {
    if (!p) return;
    this.root.remove(p.group);
    p.aperture?.geometry?.dispose?.();
    p.apMat?.dispose?.();
    p.halo?.geometry?.dispose?.();
    p.haloMat?.dispose?.();
    p.label?.mesh?.geometry?.dispose?.();
    p.label?.mat?.dispose?.();
    p.label?.tex?.dispose?.();
    p.ownTex?.dispose?.();
  }

  fireAction(opts = {}) {
    this._ensureScene();
    const cam = this.engine.camera;
    const mode = opts.mode || "hop";
    const colorHex = opts.colorHex || "#39ff14";
    const brightHex = opts.brightHex || "#ccff88";

    this.engine.exosuitRig?.triggerPortalGunFire?.(colorHex);

    const isVr = !!this.engine._xrHook?.isVrActive?.();
    const vrHand = isVr ? this.engine._xrHook.getVrHandInput?.() : null;
    const camWorldPos = new THREE.Vector3();
    const camWorldDir = new THREE.Vector3();
    if (isVr && vrHand?.headPos) {
      camWorldPos.copy(vrHand.headPos);
      camWorldDir.copy(vrHand.vrRightDir || new THREE.Vector3(0, 0, -1)).normalize();
    } else {
      cam.getWorldPosition(camWorldPos);
      cam.getWorldDirection(camWorldDir).normalize();
    }
    const origin =
      (isVr && vrHand?.vrRightPos ? vrHand.vrRightPos.clone() : null) ||
      this.engine.exosuitRig?.getPortalGunMuzzleWorldPos?.() ||
      camWorldPos.clone().add(new THREE.Vector3(0, -0.15, 0));
    const dir = camWorldDir.clone();

    const executeImpact = (hitPos, facing) => {
      this._spawnSplat(hitPos, colorHex);
      if (mode === "hop") {
        if (!opts.keepCluster) {
          while (this.hopPortals.length) this._disposePortal(this.hopPortals.pop());
        } else if (this.hopPortals.length >= 4) {
          this._disposePortal(this.hopPortals.shift());
        }
        const p = this._createPortal({
          pos: hitPos,
          facingDir: facing,
          colorA: colorHex,
          colorB: brightHex,
          code: opts.code || "C-137",
          title: opts.targetName || opts.targetId || "Random World",
          targetId: opts.targetId || "random",
          kind: "hop",
        });
        this.hopPortals.push(p);
      } else if (mode === "twin") {
        const slot = opts.secondary ? "B" : "A";
        const isB = slot === "B";
        if (isB && this.twinB) this._disposePortal(this.twinB);
        if (!isB && this.twinA) this._disposePortal(this.twinA);
        const p = this._createPortal({
          pos: hitPos,
          facingDir: facing,
          colorA: isB ? "#ff7b00" : "#39ff14",
          colorB: isB ? "#ffe066" : "#aaff66",
          code: isB ? "PORTAL B" : "PORTAL A",
          title: isB ? "LINKED EXIT ↔ A" : "LINKED ENTRY ↔ B",
          liveTex: isB ? this.rtB.texture : this.rtA.texture,
          kind: "twin",
          pairSlot: slot,
        });
        if (isB) this.twinB = p;
        else this.twinA = p;
      } else if (mode === "portal-clash" || mode === "planet-clash") {
        void this.clash?.addClashWorld(opts.targetId || "random", hitPos, {
          style: opts.clashStyle || "sphere",
        });
      } else if (mode === "anomaly") {
        this.spawnAnomaly(opts.anomaly || "zero-g", hitPos);
      }
    };

    if (opts.instant) {
      const dist = Number.isFinite(opts.distAhead) ? opts.distAhead : (isVr ? 5.2 : 7.5);
      const yaw = Number(opts.yawOffset) || 0;
      const d = dir.clone();
      d.y = 0;
      if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
      d.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const hitPos = camWorldPos.clone().addScaledVector(d, dist);
      hitPos.y = camWorldPos.y - 0.1;
      executeImpact(hitPos, d.clone().negate());
      return { fired: true, instant: true };
    }

    // Launch fast glowing plasma bolt in 3D space!
    const boltGrp = new THREE.Group();
    boltGrp.userData.noCollide = true;
    const coreMat = new THREE.MeshBasicMaterial({ color: brightHex });
    const glowMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    boltGrp.add(
      new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), coreMat),
      new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), glowMat),
    );
    boltGrp.position.copy(origin);
    this.root.add(boltGrp);

    let boltMaxDist = opts.maxDist || (isVr ? 5.8 : 8.5);
    const bvh = this.engine.fpsRig?.getBvh?.();
    if (bvh && bvh.triCount > 0) {
      const bHit = bvh.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, boltMaxDist);
      if (bHit && Number.isFinite(bHit.dist) && bHit.dist > 1.35) {
        boltMaxDist = Math.max(1.35, bHit.dist - 0.55);
      }
    }

    this.bolts.push({
      mesh: boltGrp,
      coreMat,
      glowMat,
      pos: origin.clone(),
      dir,
      refEyeY: camWorldPos.y,
      traveled: 0,
      maxDist: boltMaxDist,
      speed: 52,
      onImpact: executeImpact,
    });
    return { fired: true, instant: false };
  }

  spawnAnomaly(type, pos) {
    this._ensureScene();
    this.clearAnomaly();
    const presets = {
      "zero-g": { label: "ZERO-G RIFT", color: "#38bdf8", radius: 14 },
      "slow-mo": { label: "BULLET-TIME RIFT", color: "#fbbf24", radius: 14 },
      hyper: { label: "HYPER-SPEED RIFT", color: "#4ade80", radius: 14 },
      scale: { label: "SCALE WARP RIFT", color: "#f472b6", radius: 14 },
      glitch: { label: "HYDRA REALITY BLEED", color: "#c084fc", radius: 15 },
    };
    const cfg = presets[type] || presets["zero-g"];
    const group = new THREE.Group();
    group.position.copy(pos);
    group.userData.noCollide = true;
    const sphMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: true,
    });
    const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(cfg.radius, 2), sphMat);
    sphere.userData.noCollide = true;
    const ringMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius * 0.72, 0.12, 8, 36), ringMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.userData.noCollide = true;
    const label = this._makeLabel(cfg.label, "REALITY MODULATION", cfg.color);
    label.mesh.position.set(0, 3.2, 0);
    group.add(sphere, ring, label.mesh);
    this.root.add(group);
    this.anomaly = {
      type: presets[type] ? type : "zero-g",
      label: cfg.label,
      color: cfg.color,
      radius: cfg.radius,
      pos: pos.clone(),
      group,
      sphere,
      sphMat,
      ring,
      ringMat,
      label,
    };
    return this.anomaly;
  }

  clearAnomaly() {
    if (!this.anomaly) return;
    const a = this.anomaly;
    this.root.remove(a.group);
    a.sphere.geometry.dispose();
    a.sphMat.dispose();
    a.ring.geometry.dispose();
    a.ringMat.dispose();
    a.label.mesh.geometry.dispose();
    a.label.mat.dispose();
    a.label.tex.dispose();
    this.anomaly = null;
    this.engine.setGravity?.(21);
  }

  clearAll() {
    while (this.hopPortals.length) this._disposePortal(this.hopPortals.pop());
    if (this.twinA) {
      this._disposePortal(this.twinA);
      this.twinA = null;
    }
    if (this.twinB) {
      this._disposePortal(this.twinB);
      this.twinB = null;
    }
    this.clearAnomaly();
    this.engine?.setGravity?.(21);
    this.clash?.clear?.();
  }

  _applyObliqueClipPlane(cam, clipPlaneCamSpace) {
    const m = cam.projectionMatrix.elements;
    const c = this._clipVec.set(
      clipPlaneCamSpace.normal.x,
      clipPlaneCamSpace.normal.y,
      clipPlaneCamSpace.normal.z,
      clipPlaneCamSpace.constant,
    );
    const q = this._clipQ;
    q.x = (Math.sign(c.x) + m[8]) / m[0];
    q.y = (Math.sign(c.y) + m[9]) / m[5];
    q.z = -1.0;
    q.w = (1.0 + m[10]) / m[14];
    const scale = 2.0 / (c.x * q.x + c.y * q.y + c.z * q.z + c.w * q.w);
    if (!Number.isFinite(scale)) return;
    m[2] = c.x * scale;
    m[6] = c.y * scale;
    m[10] = c.z * scale + 1.0;
    m[14] = c.w * scale;
  }

  renderTwinTextures() {
    if (!this.twinA || !this.twinB) return;
    const renderer = this.engine.renderer;
    const curScene = this.engine.cur?.scene;
    const mainCam = this.engine.camera;
    if (!renderer || !curScene || !mainCam) return;
    const isXr = !!renderer.xr?.isPresenting;
    this._rtToggle = (this._rtToggle + 1) & 3;
    if ((this.isQuest3 || isXr) && (this._rtToggle & 1) !== 0) return;

    const viewCam = isXr ? renderer.xr.getCamera() : mainCam;
    if (!viewCam) return;
    this._vCamPos.setFromMatrixPosition(viewCam.matrixWorld);

    const renderOne = (src, dst, rt) => {
      src.aperture.updateWorldMatrix(true, false);
      dst.aperture.updateWorldMatrix(true, false);
      if (src.pos.distanceTo(this._vCamPos) > 75) return;

      const invSrc = this._m1.copy(src.aperture.matrixWorld).invert();
      const rel = this._m2.copy(dst.aperture.matrixWorld).multiply(this._mRotY).multiply(invSrc);
      const vCamMat = this._m3.copy(rel).multiply(viewCam.matrixWorld);

      this.portalCam.fov = isXr ? 86 : (mainCam.fov || 72);
      this.portalCam.aspect = 1;
      this.portalCam.near = 0.1;
      this.portalCam.far = 260;
      this.portalCam.updateProjectionMatrix();
      this.portalCam.matrixWorld.copy(vCamMat);
      this.portalCam.matrixWorldInverse.copy(vCamMat).invert();
      this.portalCam.position.setFromMatrixPosition(vCamMat);
      this.portalCam.quaternion.setFromRotationMatrix(vCamMat);

      const dstFwd = this._v1.set(0, 0, 1).transformDirection(dst.aperture.matrixWorld).normalize();
      this._plane.setFromNormalAndCoplanarPoint(dstFwd, dst.pos);
      this._plane.applyMatrix4(this.portalCam.matrixWorldInverse);
      if (this._plane.constant < -0.05) {
        this._applyObliqueClipPlane(this.portalCam, this._plane);
      }

      const prevA = this.twinA.aperture.visible;
      const prevB = this.twinB.aperture.visible;
      const prevRig = this.engine.exosuitRig?.rigRoot?.visible;
      this.twinA.aperture.visible = false;
      this.twinB.aperture.visible = false;
      if (this.engine.exosuitRig?.rigRoot) this.engine.exosuitRig.rigRoot.visible = false;

      const prevRt = renderer.getRenderTarget();
      const prevXrEnabled = renderer.xr?.enabled;
      if (isXr) renderer.xr.enabled = false;
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(curScene, this.portalCam);
      renderer.setRenderTarget(prevRt);
      if (isXr) renderer.xr.enabled = prevXrEnabled;

      this.twinA.aperture.visible = prevA;
      this.twinB.aperture.visible = prevB;
      if (this.engine.exosuitRig?.rigRoot && prevRig !== undefined) {
        this.engine.exosuitRig.rigRoot.visible = prevRig;
      }
    };

    const pickA = (this.isQuest3 || isXr) ? (this._rtToggle & 2) === 0 : (this._rtToggle & 1) === 0;
    if (pickA) renderOne(this.twinA, this.twinB, this.rtA);
    else renderOne(this.twinB, this.twinA, this.rtB);
  }

  update(dt, opts = {}) {
    const curScene = this.engine?.cur?.scene;
    if (!curScene) return;
    if (this._attachedScene && this._attachedScene !== curScene) {
      this.clearAll();
      this._attachedScene = null;
    }
    const d = Math.max(0.001, Math.min(0.05, dt || 0.016));
    this.time += d;
    if (this._tpCooldown > 0) this._tpCooldown = Math.max(0, this._tpCooldown - d);

    // 1. Advance bolts (snap landing height near walkable eye height for near-horizontal shots so portals never float out of reach!)
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      const step = b.speed * d;
      b.pos.addScaledVector(b.dir, step);
      b.traveled += step;
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.y += d * 10;
      if (b.traveled >= b.maxDist) {
        this.root.remove(b.mesh);
        b.coreMat.dispose();
        b.glowMat.dispose();
        this.bolts.splice(i, 1);
        const landPos = b.pos.clone();
        if (Number.isFinite(b.refEyeY) && Math.abs(b.dir.y) < 0.42) {
          landPos.y = Math.max(b.refEyeY - 0.55, Math.min(b.refEyeY + 0.55, landPos.y));
        }
        b.onImpact?.(landPos, b.dir.clone().negate());
      }
    }

    // 2. Animate splats
    for (let i = this.splats.length - 1; i >= 0; i--) {
      const s = this.splats[i];
      s.age += d;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        this.root.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mat.dispose();
        this.splats.splice(i, 1);
      } else {
        s.mesh.scale.setScalar(0.5 + t * 3.5);
        s.mat.opacity = (1 - t) * (1 - t) * 0.88;
      }
    }

    // 3. Animate portals & detect TRUE WORLD-SPACE player walk-through (Desktop + WebXR VR 6DoF HMD!)
    const isVr = !!this.engine._xrHook?.isVrActive?.();
    let playerPos = null;
    if (isVr) {
      const xrCam = this.engine.renderer?.xr?.isPresenting
        ? this.engine.renderer.xr.getCamera()
        : this.engine.camera;
      xrCam.getWorldPosition(this._vPlayerWorld);
      playerPos = this._vPlayerWorld;
    } else if (this.engine.freeFly) {
      playerPos = this.engine.freePos;
    } else {
      this.engine.camera.getWorldPosition(this._vPlayerWorld);
      playerPos = this._vPlayerWorld;
    }

    const tickP = (p) => {
      if (!p) return false;
      if (p.consumed) {
        p.consumeAnim = Math.min(1, p.consumeAnim + d * 4.8);
        p.group.scale.setScalar(1 + p.consumeAnim * 0.55);
        p.uniforms.uTime.value = this.time;
        p.uniforms.uOpen.value = Math.max(0.01, 1 - p.consumeAnim);
        p.haloMat.opacity = Math.max(0, (1 - p.consumeAnim) * 0.65);
        return false;
      }
      p.openAnim = Math.min(1, p.openAnim + d * 3.8);
      const ease = 1 - Math.pow(1 - p.openAnim, 3);
      p.group.scale.setScalar(Math.max(0.01, ease));
      p.uniforms.uTime.value = this.time;
      p.uniforms.uOpen.value = ease;
      p.halo.rotation.z = this.time * (p.pairSlot === "B" ? -1.4 : 1.4);

      if (playerPos && this._tpCooldown <= 0 && p.openAnim > 0.3) {
        const rel = this._v1.copy(playerPos).sub(p.pos);
        const lz = rel.dot(p.facingDir);
        const right = this._v2.set(-p.facingDir.z, 0, p.facingDir.x);
        if (right.lengthSq() > 1e-6) right.normalize();
        const lx = rel.dot(right);
        const ly = rel.y;
        const inside = (lx * lx) / (2.25 * 2.25) + (ly * ly) / (2.95 * 2.95) < 1.0;
        const dist3d = rel.length();
        if (isVr && inside && lz > 0.2 && lz < 3.6) {
          const nowMs = performance.now();
          if (nowMs - this._lastProxHaptic > 140) {
            this._lastProxHaptic = nowMs;
            const prox = Math.max(0.12, Math.min(0.55, (3.6 - lz) / 3.6 * 0.55));
            this.engine._xrHook?.pulseHaptic?.("both", prox, 22);
          }
        }
        const sweptSignFlip = p.prevZ !== null && p.prevZ * lz <= 0 && Math.abs(lz) < 2.4;
        const crossed =
          (inside && (sweptSignFlip || (Math.abs(lz) < 1.45 && (p.prevZ === null || Math.abs(lz) < 1.0)))) ||
          dist3d < 1.42;
        p.prevZ = lz;
        return crossed;
      }
      return false;
    };

    for (let hi = this.hopPortals.length - 1; hi >= 0; hi--) {
      const p = this.hopPortals[hi];
      if (p.consumed && p.consumeAnim >= 1) {
        this._disposePortal(p);
        this.hopPortals.splice(hi, 1);
        continue;
      }
      if (tickP(p)) {
        p.consumed = true;
        p.consumeAnim = 0.01;
        this._tpCooldown = 1.6;
        this._spawnSplat(p.pos, "#ccff88");
        this.engine._xrHook?.pulseHaptic?.("both", 0.95, 130);
        opts.onHopCrossed?.(p);
        break;
      }
    }

    const cA = tickP(this.twinA);
    const cB = tickP(this.twinB);
    if (this.twinA && this.twinB && (cA || cB)) {
      this._tpCooldown = 0.85;
      const dst = cA ? this.twinB : this.twinA;
      const exitPos = dst.pos.clone().addScaledVector(dst.facingDir, 2.2);
      if (isVr) {
        this.engine._xrHook?.teleportRig?.(exitPos, dst.facingDir);
      }
      if (this.engine.freeFly) {
        const spd = Math.max(4, this.engine.freeVel.length());
        this.engine.freePos.copy(exitPos);
        this.engine.freeVel.copy(dst.facingDir).multiplyScalar(spd);
        if (!isVr) this.engine.camera.position.copy(exitPos);
        const yaw = Math.atan2(-dst.facingDir.x, -dst.facingDir.z);
        if (typeof this.engine.freeYaw === "number") this.engine.freeYaw = yaw;
      }
      this.engine._xrHook?.pulseHaptic?.("both", 0.85, 95);
      opts.onTwinTeleport?.(cA ? "A" : "B", dst.pairSlot);
    }

    // Twin A↔B Energy Orb pass-through
    const orbs = this.engine.physicsFx?.orbs;
    if (this.twinA && this.twinB && Array.isArray(orbs)) {
      for (const orb of orbs) {
        if (!orb?.pos || (orb._pgCd && orb._pgCd > this.time)) continue;
        for (const [src, dst] of [
          [this.twinA, this.twinB],
          [this.twinB, this.twinA],
        ]) {
          if (orb.pos.distanceTo(src.pos) < 1.85) {
            orb._pgCd = this.time + 0.5;
            const spd = orb.vel ? orb.vel.length() : 14;
            orb.pos.copy(dst.pos).addScaledVector(dst.facingDir, 2.0);
            if (orb.vel) orb.vel.copy(dst.facingDir).multiplyScalar(Math.max(8, spd));
            break;
          }
        }
      }
    }

    // 4. Anomaly sphere animation + live gravity/speed modulation
    if (this.anomaly) {
      this.anomaly.sphere.rotation.y += d * 0.4;
      this.anomaly.ring.rotation.z -= d * 1.1;
      const inside = playerPos && playerPos.distanceTo(this.anomaly.pos) <= this.anomaly.radius;
      if (inside) {
        if (this.anomaly.type === "zero-g") this.engine.setGravity?.(4.5);
        else this.engine.setGravity?.(21);
      } else {
        this.engine.setGravity?.(21);
      }
    }
  }

  getState() {
    return {
      hopCount: this.hopPortals.length,
      twinA: !!this.twinA,
      twinB: !!this.twinB,
      twinLinked: !!(this.twinA && this.twinB),
      rtSize: this.rtSize,
      anomaly: this.anomaly ? { type: this.anomaly.type, label: this.anomaly.label } : null,
      portalClash: this.clash?.getState?.() || { active: false, style: "sphere", count: 0, worlds: [] },
    };
  }

  dispose() {
    this.clearAll();
    for (const b of this.bolts) {
      this.root.remove(b.mesh);
      b.coreMat?.dispose?.();
      b.glowMat?.dispose?.();
    }
    this.bolts = [];
    for (const s of this.splats) {
      this.root.remove(s.mesh);
      s.mesh?.geometry?.dispose?.();
      s.mat?.dispose?.();
    }
    this.splats = [];
    this.rtA?.dispose?.();
    this.rtB?.dispose?.();
    if (this._attachedScene) {
      this._attachedScene.remove(this.root);
      this._attachedScene = null;
    }
  }
}
