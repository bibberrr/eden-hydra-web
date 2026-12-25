/**
 * EDEN // HYDRA — Local Webcam Hand-Tracking Spells
 * 100% offline-safe & opt-in (inspired by marginsystems/wizard-game MIT).
 *
 * - NEVER auto-opens webcam on boot or mount.
 * - Zero external CDNs; built-in real-time Canvas Optical-Flow / Motion-Region
 *   gesture classifier with optional lazy hook for `window.HandLandmarker`.
 * - Sleek compact bottom-left gesture badge (hidden unless enabled or briefly
 *   flashed for ~2.5s on `triggerGesture()`).
 */

export const HAND_SPELLS = Object.freeze({
  open_palm: Object.freeze({
    id: 'open_palm',
    label: 'Shockwave Push',
    icon: '✋',
    color: '#38d9c0',
    description: 'Radial shockwave push impulse',
  }),
  pinch: Object.freeze({
    id: 'pinch',
    label: 'Gravity Singularity',
    icon: '🤌',
    color: '#a78bfa',
    description: 'Localized gravity singularity vortex',
  }),
  fist: Object.freeze({
    id: 'fist',
    label: 'Meteor / Hammer Slam',
    icon: '✊',
    color: '#f2a93b',
    description: 'Kinetic meteor or hammer slam',
  }),
  point: Object.freeze({
    id: 'point',
    label: 'Railgun Beam',
    icon: '☝️',
    color: '#60a5fa',
    description: 'Precision railgun beam shot',
  }),
  victory: Object.freeze({
    id: 'victory',
    label: 'Time-Stop Freeze Toggle',
    icon: '✌️',
    color: '#67e8f9',
    description: 'Toggle Time-Stop projectile & debris freeze',
  }),
});

const ANALYSIS_W = 64;
const ANALYSIS_H = 48;
const BADGE_FLASH_MS = 2500;
const COOLDOWN_MS = 650;

export class HandGestureSpellsController {
  constructor(options = {}) {
    this._onSpell = typeof options.onSpell === 'function' ? options.onSpell : null;
    this._onStatus = typeof options.onStatus === 'function' ? options.onStatus : null;
    this._badgeDurationMs = Number.isFinite(options.badgeDurationMs) ? options.badgeDurationMs : BADGE_FLASH_MS;
    this._cooldownMs = Number.isFinite(options.cooldownMs) ? options.cooldownMs : COOLDOWN_MS;

    this._enabled = false;
    this._sessionId = 0;
    this._startingPromise = null;
    this._stream = null;
    this._video = null;
    this._workCanvas = null;
    this._workCtx = null;
    this._prevLuma = new Float32Array(ANALYSIS_W * ANALYSIS_H);
    this._hasPrevFrame = false;
    this._prevArea = 0;
    this._rafId = 0;
    this._lastTriggerMs = 0;
    this._lastGesture = null;
    this._statusMessage = 'Webcam idle (opt-in)';
    this._disposed = false;

    this._badgeEl = null;
    this._badgeIconEl = null;
    this._badgeTextEl = null;
    this._badgeSubEl = null;
    this._badgeTimer = null;
    this._mountHost = null;
  }

  mount(container = null) {
    if (this._disposed || typeof document === 'undefined') return this;
    this._mountHost = container || document.body;
    if (this._badgeEl) return this;

    const badge = document.createElement('div');
    badge.className = 'eden-gesture-badge';
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    badge.hidden = true;
    badge.style.cssText = [
      'position:fixed',
      'left:max(12px,env(safe-area-inset-left,0px))',
      'bottom:max(14px,env(safe-area-inset-bottom,0px))',
      'z-index:670',
      'display:inline-flex',
      'align-items:center',
      'gap:9px',
      'max-width:min(280px,calc(100vw - 24px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)))',
      'padding:7px 12px',
      'border-radius:999px',
      'border:1px solid rgba(148,184,214,0.28)',
      'background:rgba(7,11,17,0.9)',
      'backdrop-filter:blur(16px) saturate(140%)',
      '-webkit-backdrop-filter:blur(16px) saturate(140%)',
      'box-shadow:0 14px 36px rgba(0,0,0,0.58),inset 0 1px 0 rgba(255,255,255,0.08)',
      'color:#eef4f8',
      'font:600 11.5px/1.2 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
      'pointer-events:none',
      'opacity:0',
      'transform:translateY(8px)',
      'transition:opacity 180ms ease,transform 180ms ease,border-color 180ms ease',
    ].join(';');

    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.style.cssText = 'font-size:17px;line-height:1;flex-shrink:0;';

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;min-inline-size:0;';

    const text = document.createElement('span');
    text.style.cssText = 'font-weight:700;letter-spacing:0.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';

    const sub = document.createElement('span');
    sub.style.cssText = 'font-size:9.5px;font-weight:500;color:rgba(206,222,236,0.72);letter-spacing:0.04em;text-transform:uppercase;';

    wrap.append(text, sub);
    badge.append(icon, wrap);
    (this._mountHost || document.body).appendChild(badge);

    this._badgeEl = badge;
    this._badgeIconEl = icon;
    this._badgeTextEl = text;
    this._badgeSubEl = sub;
    return this;
  }

  _showBadge(icon, title, subtitle, accentColor = '#38d9c0', autoHide = false) {
    if (typeof document === 'undefined' || this._disposed) return;
    if (!this._badgeEl) this.mount(this._mountHost);
    if (!this._badgeEl) return;

    if (this._badgeTimer) {
      clearTimeout(this._badgeTimer);
      this._badgeTimer = null;
    }

    this._badgeIconEl.textContent = icon;
    this._badgeTextEl.textContent = title;
    this._badgeSubEl.textContent = subtitle;
    this._badgeEl.style.borderColor = accentColor;
    this._badgeEl.hidden = false;
    this._badgeEl.style.opacity = '1';
    this._badgeEl.style.transform = 'translateY(0)';

    if (autoHide && !this._enabled) {
      this._badgeTimer = setTimeout(() => {
        this._badgeTimer = null;
        if (!this._enabled) this._hideBadge();
      }, this._badgeDurationMs);
    }
  }

  _hideBadge() {
    if (!this._badgeEl) return;
    if (this._badgeTimer) {
      clearTimeout(this._badgeTimer);
      this._badgeTimer = null;
    }
    this._badgeEl.style.opacity = '0';
    this._badgeEl.style.transform = 'translateY(8px)';
    this._badgeEl.hidden = true;
  }

  _setStatus(message, toastAccent = null) {
    this._statusMessage = message;
    if (this._onStatus) {
      try {
        this._onStatus(message);
      } catch {
        // Ignore observer errors.
      }
    }
    if (toastAccent && typeof document !== 'undefined' && !this._disposed) {
      this._showBadge('✋', 'Hand Spells', message, toastAccent, true);
    }
  }

  isEnabled() {
    return this._enabled;
  }

  getLastGesture() {
    return this._lastGesture ? { ...this._lastGesture } : null;
  }

  getStatus() {
    return {
      enabled: this._enabled,
      status: this._statusMessage,
      lastGesture: this.getLastGesture(),
      spells: Object.keys(HAND_SPELLS),
    };
  }

  _stopStreamTracks(stream) {
    if (!stream || typeof stream.getTracks !== 'function') return;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors.
      }
    }
  }

  async enableWebcam() {
    if (this._disposed) {
      return { ok: false, mode: 'disposed', reason: 'Controller disposed' };
    }
    if (this._enabled) {
      return { ok: true, mode: this._hasHandLandmarker() ? 'landmarker' : 'optical-flow' };
    }
    if (this._startingPromise) {
      return this._startingPromise;
    }

    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      this._enabled = false;
      this._setStatus('Camera unavailable (offline fallback ready)', 'rgba(242,169,59,0.72)');
      return { ok: false, mode: 'unavailable', reason: 'navigator.mediaDevices.getUserMedia unavailable' };
    }

    const sessionId = ++this._sessionId;
    const startWork = (async () => {
      let stream = null;
      try {
        stream = await mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 320 },
            height: { ideal: 240 },
          },
          audio: false,
        });
      } catch (err) {
        const reason = err && err.message ? err.message : 'Camera permission denied';
        if (!this._disposed && this._sessionId === sessionId) {
          this._enabled = false;
          this._setStatus('Camera denied — use gesture API', 'rgba(251,113,133,0.72)');
        }
        return { ok: false, mode: 'denied', reason };
      }

      if (this._disposed || this._sessionId !== sessionId) {
        this._stopStreamTracks(stream);
        return {
          ok: false,
          mode: this._disposed ? 'disposed' : 'cancelled',
          reason: this._disposed ? 'Controller disposed during camera start' : 'Camera start cancelled',
        };
      }

      this._stream = stream;
      this._hasPrevFrame = false;

      let video = null;
      let workCanvas = null;
      let workCtx = null;

      if (typeof document !== 'undefined') {
        video = document.createElement('video');
        video.playsInline = true;
        video.muted = true;
        video.autoplay = true;
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Autoplay might defer until user gesture; still keep stream attached.
        }

        if (this._disposed || this._sessionId !== sessionId) {
          try {
            video.srcObject = null;
          } catch {
            // Ignore cleanup errors.
          }
          this._stopStreamTracks(stream);
          if (this._stream === stream) this._stream = null;
          return {
            ok: false,
            mode: this._disposed ? 'disposed' : 'cancelled',
            reason: this._disposed ? 'Controller disposed during video start' : 'Camera start cancelled during video start',
          };
        }

        workCanvas = document.createElement('canvas');
        workCanvas.width = ANALYSIS_W;
        workCanvas.height = ANALYSIS_H;
        workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      }

      this._video = video;
      this._workCanvas = workCanvas;
      this._workCtx = workCtx;
      this._enabled = true;

      const mode = this._hasHandLandmarker() ? 'landmarker' : 'optical-flow';
      this._setStatus(`Active (${mode})`);
      this._showBadge('✋', 'Hand Spells Active', mode === 'landmarker' ? 'Landmarker ready' : 'Local optical flow', '#38d9c0', false);
      this._startLoop();
      return { ok: true, mode };
    })();

    this._startingPromise = startWork;
    try {
      return await startWork;
    } finally {
      if (this._startingPromise === startWork) {
        this._startingPromise = null;
      }
    }
  }

  disable() {
    this._sessionId += 1;
    this._startingPromise = null;
    this._enabled = false;
    this._stopLoop();
    if (this._stream) {
      this._stopStreamTracks(this._stream);
      this._stream = null;
    }
    if (this._video) {
      try {
        this._video.srcObject = null;
      } catch {
        // Ignore cleanup errors.
      }
      this._video = null;
    }
    this._workCanvas = null;
    this._workCtx = null;
    this._hasPrevFrame = false;
    this._setStatus('Webcam disabled');
    this._hideBadge();
    return this;
  }

  async toggle() {
    if (this._enabled || this._startingPromise) {
      this.disable();
      return { ok: true, enabled: false };
    }
    const res = await this.enableWebcam();
    return { ...res, enabled: this._enabled };
  }

  /**
   * Deterministic API/test entry point to fire any of the 5 recognized spells.
   */
  triggerGesture(name, confidence = 1) {
    const key = String(name || '').trim().toLowerCase();
    const spell = HAND_SPELLS[key];
    if (!spell) return null;

    const conf = Math.max(0, Math.min(1, Number.isFinite(Number(confidence)) ? Number(confidence) : 1));
    const event = {
      name: spell.id,
      label: spell.label,
      icon: spell.icon,
      color: spell.color,
      confidence: conf,
      timestamp: Date.now(),
    };
    this._lastGesture = event;
    this._lastTriggerMs = event.timestamp;

    this._showBadge(
      spell.icon,
      spell.label,
      `${spell.id.replace('_', ' ')} · ${Math.round(conf * 100)}%`,
      spell.color,
      !this._enabled
    );

    if (this._onSpell) {
      try {
        this._onSpell(event);
      } catch {
        // Ignore subscriber errors.
      }
    }
    return event;
  }

  _hasHandLandmarker() {
    return typeof window !== 'undefined' && Boolean(window.HandLandmarker);
  }

  _startLoop() {
    if (this._rafId || typeof requestAnimationFrame === 'undefined' || !this._enabled) return;
    const tick = () => {
      if (!this._enabled || this._disposed) {
        this._rafId = 0;
        return;
      }
      this._analyzeFrame();
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this._rafId && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
    }
    this._rafId = 0;
  }

  _analyzeFrame() {
    const video = this._video;
    const ctx = this._workCtx;
    if (!video || video.readyState < 2 || !ctx) return;

    const now = Date.now();
    if (now - this._lastTriggerMs < this._cooldownMs) return;

    // Optional auto-hook if a local `window.HandLandmarker` instance is present.
    if (this._hasHandLandmarker()) {
      const detector = window.HandLandmarker;
      if (typeof detector.detectForVideo === 'function') {
        try {
          const res = detector.detectForVideo(video, now);
          const classified = this._classifyLandmarks(res?.landmarks?.[0]);
          if (classified) {
            this.triggerGesture(classified.name, classified.confidence);
            return;
          }
        } catch {
          // Fall back cleanly to optical-flow classifier.
        }
      }
    }

    // Built-in zero-CDN Canvas Optical-Flow / Motion-Region Gesture Classifier
    ctx.drawImage(video, 0, 0, ANALYSIS_W, ANALYSIS_H);
    const frame = ctx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data;

    let activeCount = 0;
    let sumX = 0;
    let sumY = 0;
    let minX = ANALYSIS_W;
    let maxX = 0;
    let minY = ANALYSIS_H;
    let maxY = 0;
    let topLeftHits = 0;
    let topRightHits = 0;
    let topCenterHits = 0;

    for (let y = 0; y < ANALYSIS_H; y++) {
      for (let x = 0; x < ANALYSIS_W; x++) {
        const idx = y * ANALYSIS_W + x;
        const p = idx * 4;
        const luma = frame[p] * 0.299 + frame[p + 1] * 0.587 + frame[p + 2] * 0.114;
        const diff = this._hasPrevFrame ? Math.abs(luma - this._prevLuma[idx]) : 0;
        this._prevLuma[idx] = luma;

        if (diff > 24) {
          activeCount++;
          sumX += x;
          sumY += y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (y < ANALYSIS_H * 0.45) {
            if (x < ANALYSIS_W * 0.36) topLeftHits++;
            else if (x > ANALYSIS_W * 0.64) topRightHits++;
            else topCenterHits++;
          }
        }
      }
    }
    this._hasPrevFrame = true;

    const total = ANALYSIS_W * ANALYSIS_H;
    const areaRatio = activeCount / total;
    const prevArea = this._prevArea;
    this._prevArea = areaRatio;

    if (areaRatio < 0.035) return;

    const bw = Math.max(1, maxX - minX + 1);
    const bh = Math.max(1, maxY - minY + 1);
    const aspect = bw / bh;
    const fill = activeCount / (bw * bh);
    const deltaArea = areaRatio - prevArea;

    // Heuristics separating 5 distinct motion signatures cleanly.
    if (areaRatio > 0.24 && deltaArea > 0.045) {
      this.triggerGesture('open_palm', Math.min(0.95, 0.58 + areaRatio));
    } else if (topLeftHits > 14 && topRightHits > 14 && topCenterHits < (topLeftHits + topRightHits) * 0.35) {
      this.triggerGesture('victory', 0.78);
    } else if (areaRatio < 0.095 && fill > 0.52) {
      this.triggerGesture('pinch', 0.72);
    } else if (aspect < 0.72 && sumY / activeCount < ANALYSIS_H * 0.56) {
      this.triggerGesture('point', 0.74);
    } else if (areaRatio > 0.14 && deltaArea < -0.035 && fill > 0.42) {
      this.triggerGesture('fist', 0.76);
    }
  }

  _classifyLandmarks(lm) {
    if (!Array.isArray(lm) || lm.length < 21) return null;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const wrist = lm[0];
    const indexUp = lm[8].y < lm[6].y;
    const middleUp = lm[12].y < lm[10].y;
    const ringUp = lm[16].y < lm[14].y;
    const pinkyUp = lm[20].y < lm[18].y;
    const palmScale = Math.max(0.05, dist(wrist, lm[9]));
    const pinchDist = dist(lm[4], lm[8]) / palmScale;

    if (pinchDist < 0.34 && !middleUp && !ringUp) {
      return { name: 'pinch', confidence: 0.92 };
    }
    if (indexUp && middleUp && ringUp && pinkyUp) {
      return { name: 'open_palm', confidence: 0.9 };
    }
    if (indexUp && middleUp && !ringUp && !pinkyUp) {
      return { name: 'victory', confidence: 0.88 };
    }
    if (indexUp && !middleUp && !ringUp && !pinkyUp) {
      return { name: 'point', confidence: 0.88 };
    }
    if (!indexUp && !middleUp && !ringUp && !pinkyUp) {
      return { name: 'fist', confidence: 0.9 };
    }
    return null;
  }

  dispose() {
    this._disposed = true;
    this.disable();
    if (this._badgeTimer) {
      clearTimeout(this._badgeTimer);
      this._badgeTimer = null;
    }
    if (this._badgeEl && this._badgeEl.parentNode) {
      this._badgeEl.parentNode.removeChild(this._badgeEl);
    }
    this._badgeEl = null;
    this._badgeIconEl = null;
    this._badgeTextEl = null;
    this._badgeSubEl = null;
  }
}
