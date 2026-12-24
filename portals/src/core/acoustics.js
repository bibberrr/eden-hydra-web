/**
 * EDEN // HYDRA — BVH Spatial Acoustics & Procedural Foley Engine (Steam Audio-inspired)
 *
 * Uses the real 3D Triangle-BVH from fps-rig.js to measure room enclosure,
 * mean reflection distance (early reflections), and wall/underwater occlusion,
 * dynamically modulating reverb wetness, low-pass occlusion filtering, and
 * synthesizing material-aware footsteps, traversal SFX, crystal shatters, and
 * 3D HRTF-panned physics bounces.
 */

const PROBE_DIRS = (() => {
  // 10 Fibonacci-hemisphere + downward directions for acoustic room measurement
  const dirs = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const n = 10;
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 1.45; // bias upward & horizontal (sky vs ceiling/walls)
    const r = Math.sqrt(Math.max(0.01, 1 - y * y));
    const th = golden * i;
    const dx = Math.cos(th) * r;
    const dz = Math.sin(th) * r;
    const len = Math.hypot(dx, y, dz) || 1;
    dirs.push([dx / len, y / len, dz / len]);
  }
  return dirs;
})();

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createAcoustics(opts = {}) {
  let audioHandle = opts.audio || null;
  let noiseBuf = null;
  let lastProbeAt = 0;
  let lastProbeMs = 0;

  const state = {
    enclosure: 0, // 0 = open sky, 1 = enclosed cave/cathedral/interior
    reverb: 0.35, // current wet reverb gain
    occlusion: 0, // 0 = clear LOS, 1 = fully occluded / underwater
    meanFreePath: 28,
    cutoffHz: 18000,
    probeMs: 0,
    rays: [], // latest ray results for Shift+F3 3D Debug Draw
  };

  function setAudio(a) {
    audioHandle = a || null;
    noiseBuf = null;
  }

  function getNodes() {
    if (!audioHandle || typeof audioHandle.getAcousticNodes !== "function") return null;
    try {
      const n = audioHandle.getAcousticNodes();
      if (!n || !n.ctx || !n.isOn()) return null;
      return n;
    } catch {
      return null;
    }
  }

  function ensureNoiseBuffer(ctx) {
    if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
    const len = Math.floor(ctx.sampleRate * 0.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  /**
   * Update WebAudio listener orientation + run BVH room enclosure & portal occlusion probes (~9 Hz).
   */
  function update({ dt, pos, yaw = 0, pitch = 0, bvh, portalPos = null, swimming = false, force = false }) {
    const now = performance.now();
    const nodes = getNodes();

    // Update WebAudio HRTF listener pose
    if (nodes && pos) {
      try {
        const L = nodes.ctx.listener;
        const fx = -Math.sin(yaw) * Math.cos(pitch);
        const fy = Math.sin(pitch);
        const fz = -Math.cos(yaw) * Math.cos(pitch);
        if (L.positionX) {
          const t = nodes.ctx.currentTime;
          L.positionX.setTargetAtTime(pos.x, t, 0.02);
          L.positionY.setTargetAtTime(pos.y, t, 0.02);
          L.positionZ.setTargetAtTime(pos.z, t, 0.02);
          L.forwardX.setTargetAtTime(fx, t, 0.02);
          L.forwardY.setTargetAtTime(fy, t, 0.02);
          L.forwardZ.setTargetAtTime(fz, t, 0.02);
          L.upX.setTargetAtTime(0, t, 0.02);
          L.upY.setTargetAtTime(1, t, 0.02);
          L.upZ.setTargetAtTime(0, t, 0.02);
        }
      } catch {}
    }

    // Periodic BVH room acoustics raycast probe (~110ms)
    if (bvh && bvh.triCount > 0 && pos && (force || now - lastProbeAt >= 110)) {
      lastProbeAt = now;
      const t0 = performance.now();
      const maxRange = 36;
      let hitCount = 0;
      let distSum = 0;
      const rayLog = [];

      for (let i = 0; i < PROBE_DIRS.length; i++) {
        const d = PROBE_DIRS[i];
        const hit = bvh.raycast(pos.x, pos.y, pos.z, d[0], d[1], d[2], maxRange, {
          excludeWater: true,
          minDist: 0.35,
        });
        if (hit) {
          hitCount++;
          distSum += hit.dist;
          rayLog.push({
            ox: pos.x, oy: pos.y, oz: pos.z,
            hx: hit.x, hy: hit.y, hz: hit.z,
            hit: true,
          });
        } else {
          distSum += maxRange;
          rayLog.push({
            ox: pos.x, oy: pos.y, oz: pos.z,
            hx: pos.x + d[0] * 14, hy: pos.y + d[1] * 14, hz: pos.z + d[2] * 14,
            hit: false,
          });
        }
      }

      const rawEnclosure = hitCount / PROBE_DIRS.length;
      const meanDist = distSum / PROBE_DIRS.length;

      // Measure occlusion to portal/focal source if present
      let targetOccl = swimming ? 0.92 : 0;
      if (!swimming && portalPos) {
        const dx = portalPos.x - pos.x;
        const dy = portalPos.y - pos.y;
        const dz = portalPos.z - pos.z;
        const pDist = Math.hypot(dx, dy, dz);
        if (pDist > 1.5 && pDist < 90) {
          const los = bvh.raycast(pos.x, pos.y, pos.z, dx / pDist, dy / pDist, dz / pDist, pDist - 0.8, {
            excludeWater: true,
            minDist: 0.4,
          });
          if (los) {
            targetOccl = clamp(0.45 + rawEnclosure * 0.32, 0.4, 0.82);
          }
        }
      }

      const smooth = 1 - Math.exp(-(dt || 0.016) * 5.5);
      state.enclosure += (rawEnclosure - state.enclosure) * clamp(smooth * 3.5, 0.15, 0.65);
      state.meanFreePath += (meanDist - state.meanFreePath) * 0.35;
      state.occlusion += (targetOccl - state.occlusion) * 0.38;

      // Reverb wet gain rises smoothly in enclosed caves/cathedrals/naved halls
      const roomScaleFactor = clamp(state.meanFreePath / 18, 0.45, 1.35);
      const targetReverb = clamp(0.24 + state.enclosure * 0.85 * roomScaleFactor, 0.22, 1.25);
      state.reverb += (targetReverb - state.reverb) * 0.35;

      // Low-pass cutoff drops underwater (420 Hz) or when occluded behind solid architecture
      const targetCutoff = swimming
        ? 440
        : 18000 * Math.pow(0.08, state.occlusion);
      state.cutoffHz += (targetCutoff - state.cutoffHz) * 0.35;
      state.rays = rayLog;
      lastProbeMs = performance.now() - t0;
      state.probeMs = lastProbeMs;

      if (nodes) {
        try {
          const t = nodes.ctx.currentTime;
          nodes.reverbWetGain.gain.setTargetAtTime(state.reverb, t, 0.12);
          nodes.occlusionFilter.frequency.setTargetAtTime(
            clamp(state.cutoffHz, 320, 18000),
            t,
            0.09
          );
        } catch {}
      }
    }

    return state;
  }

  /**
   * Play a 3D HRTF-panned sound with real BVH wall occlusion from source (sx, sy, sz) to listener.
   */
  function route3D(ctx, nodes, srcPos, listenerPos, bvh, reverbSend = 0.35) {
    let occluded = false;
    if (bvh && bvh.triCount > 0 && srcPos && listenerPos) {
      const dx = srcPos.x - listenerPos.x;
      const dy = srcPos.y - listenerPos.y;
      const dz = srcPos.z - listenerPos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 1.0 && d < 65) {
        const hit = bvh.raycast(listenerPos.x, listenerPos.y, listenerPos.z, dx / d, dy / d, dz / d, d - 0.35, {
          excludeWater: true,
          minDist: 0.3,
        });
        if (hit) occluded = true;
      }
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = occluded ? 1150 : 14000;

    let outNode = filter;
    if (typeof ctx.createPanner === "function" && srcPos) {
      const panner = ctx.createPanner();
      panner.panningModel = "HRTF";
      panner.distanceModel = "inverse";
      panner.refDistance = 2.0;
      panner.maxDistance = 60.0;
      panner.rolloffFactor = 1.15;
      panner.positionX.value = srcPos.x;
      panner.positionY.value = srcPos.y;
      panner.positionZ.value = srcPos.z;
      filter.connect(panner);
      outNode = panner;
    }

    const wet = ctx.createGain();
    wet.gain.value = clamp(reverbSend * (0.45 + state.enclosure * 0.9), 0.08, 0.95);
    outNode.connect(nodes.dryBus);
    outNode.connect(wet);
    wet.connect(nodes.reverbBus);

    return { input: filter, occluded };
  }

  /**
   * Synthesize material-aware footstep / landing / traversal / fracture Foley SFX.
   */
  function playFoley(ev, listenerPos = null, bvh = null) {
    const nodes = getNodes();
    if (!nodes || !ev) return;
    const ctx = nodes.ctx;
    if (ctx.state === "suspended") return;
    const t = ctx.currentTime;
    const buf = ensureNoiseBuffer(ctx);

    try {
      if (ev.type === "footstep") {
        const surf = ev.surface || "portal";
        const vol = (ev.crouching ? 0.045 : ev.sprinting ? 0.12 : 0.08) * (ev.wallRunning ? 1.1 : 1);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const flt = ctx.createBiquadFilter();
        const g = ctx.createGain();

        if (surf === "water") {
          flt.type = "bandpass";
          flt.frequency.value = 650 + Math.random() * 280;
          flt.Q.value = 1.4;
          g.gain.setValueAtTime(vol * 1.15, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        } else if (surf === "energy") {
          // Crystalline synth tap on Energy Floor
          const osc = ctx.createOscillator();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(520 + Math.random() * 90, t);
          osc.frequency.exponentialRampToValueAtTime(220, t + 0.07);
          const og = ctx.createGain();
          og.gain.setValueAtTime(vol * 0.9, t);
          og.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
          osc.connect(og);
          og.connect(nodes.dryBus);
          og.connect(nodes.reverbBus);
          osc.start(t);
          osc.stop(t + 0.08);
          return;
        } else if (surf === "terrain") {
          flt.type = "lowpass";
          flt.frequency.value = 540 + Math.random() * 220;
          g.gain.setValueAtTime(vol, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        } else {
          // Stone / structure crisp heel click
          flt.type = "bandpass";
          flt.frequency.value = 1150 + Math.random() * 380;
          flt.Q.value = 1.1;
          g.gain.setValueAtTime(vol, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        }
        src.connect(flt);
        flt.connect(g);
        g.connect(nodes.dryBus);
        if (state.enclosure > 0.25) {
          const send = ctx.createGain();
          send.gain.value = state.enclosure * 0.45;
          g.connect(send);
          send.connect(nodes.reverbBus);
        }
        src.start(t);
        src.stop(t + 0.16);
      } else if (ev.type === "land") {
        const imp = clamp(ev.impact || 0.4, 0.15, 1);
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(115 + imp * 35, t);
        osc.frequency.exponentialRampToValueAtTime(36, t + 0.14);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.16 * imp, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(g);
        g.connect(nodes.dryBus);
        osc.start(t);
        osc.stop(t + 0.16);
      } else if (ev.type === "grapple_attach") {
        // Metallic sci-fi tether latch + rising harmonic zip
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(280, t);
        osc.frequency.exponentialRampToValueAtTime(920, t + 0.11);
        const flt = ctx.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.value = 1400;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(flt);
        flt.connect(g);
        g.connect(nodes.dryBus);
        g.connect(nodes.reverbBus);
        osc.start(t);
        osc.stop(t + 0.16);
      } else if (ev.type === "slide") {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const flt = ctx.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.setValueAtTime(1400, t);
        flt.frequency.exponentialRampToValueAtTime(420, t + 0.34);
        flt.Q.value = 1.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        src.connect(flt);
        flt.connect(g);
        g.connect(nodes.dryBus);
        src.start(t);
        src.stop(t + 0.38);
      } else if (ev.type === "mantle" || ev.type === "walljump") {
        const osc = ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(ev.type === "walljump" ? 190 : 140, t);
        osc.frequency.exponentialRampToValueAtTime(ev.type === "walljump" ? 410 : 260, t + 0.09);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(g);
        g.connect(nodes.dryBus);
        osc.start(t);
        osc.stop(t + 0.12);
      } else if (ev.type === "orb_bounce") {
        const spd = clamp((ev.speed || 4) / 16, 0.12, 1);
        const routed = route3D(ctx, nodes, ev.pos, listenerPos, bvh, 0.45);
        const osc = ctx.createOscillator();
        osc.type = "sine";
        const baseHz = 240 + Math.random() * 140 + spd * 180;
        osc.frequency.setValueAtTime(baseHz, t);
        osc.frequency.exponentialRampToValueAtTime(baseHz * 0.48, t + 0.09);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14 * spd, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(g);
        g.connect(routed.input);
        osc.start(t);
        osc.stop(t + 0.12);
      } else if (ev.type === "shatter") {
        // Crystalline OpenFracture glass/crystal chime cascade in 3D HRTF space!
        const routed = route3D(ctx, nodes, ev.pos, listenerPos, bvh, 0.72);
        const partials = [1180, 1690, 2340, 3120, 4180];
        for (let k = 0; k < partials.length; k++) {
          const osc = ctx.createOscillator();
          osc.type = "sine";
          const delay = k * 0.016 + Math.random() * 0.012;
          osc.frequency.setValueAtTime(partials[k] * (0.94 + Math.random() * 0.14), t + delay);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.075, t + delay);
          g.gain.exponentialRampToValueAtTime(0.0008, t + delay + 0.28 + Math.random() * 0.16);
          osc.connect(g);
          g.connect(routed.input);
          osc.start(t + delay);
          osc.stop(t + delay + 0.46);
        }
      }
    } catch {}
  }

  return {
    state,
    setAudio,
    update,
    playFoley,
  };
}
