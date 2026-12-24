/**
 * Mobile Live Studio Toolbar + AI Portals Gallery Enhancements.
 *
 * - Floating touch toolbar when #code-overlay is open on narrow/touch viewports
 * - MutationObserver + IntersectionObserver upgrade on #portals-gallery-modal:
 *   lazy/async thumbnails and a direct "▶ Play FPS" button on every world card
 */

function isNarrowOrTouchViewport() {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(max-width: 980px)').matches) return true;
    if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  } catch {
    // ignore media query errors
  }
  return (navigator?.maxTouchPoints ?? 0) > 0;
}

export class MobileStudioUx {
  constructor(options = {}) {
    this.editor = options.editor ?? null;
    this.pipeline = options.pipeline ?? null;
    this.toasts = options.toasts ?? null;
    this.onOpenGallery = options.onOpenGallery ?? null;
    this.onToggleCode = options.onToggleCode ?? null;

    this._mounted = false;
    this._ac = null;
    this._toolbarEl = null;
    this._langBtn = null;
    this._codeOverlayEl = null;
    this._galleryModalEl = null;
    this._codeObserver = null;
    this._galleryObserver = null;
    this._thumbObserver = null;
    this._thumbObserverRoot = null;
    this._observedImgs = new WeakSet();
    this._galleryRafId = null;
    this._pulseTimerId = null;
    this._pulseTargetEl = null;
  }

  mount() {
    if (this._mounted || typeof document === 'undefined') return this;
    this._mounted = true;
    this._ac = new AbortController();
    const signal = this._ac.signal;

    this._codeOverlayEl = document.getElementById('code-overlay');
    this._galleryModalEl = document.getElementById('portals-gallery-modal');

    this._buildToolbar();
    this._bindEvents(signal);
    this._observeCodeOverlay();
    this._observeGallery();
    this.syncVisibility();

    return this;
  }

  dispose() {
    if (!this._mounted) return;
    this._mounted = false;

    if (this._galleryRafId !== null) {
      window.cancelAnimationFrame(this._galleryRafId);
      this._galleryRafId = null;
    }

    if (this._pulseTimerId !== null) {
      window.clearTimeout(this._pulseTimerId);
      this._pulseTimerId = null;
    }
    this._pulseTargetEl?.classList.remove('mct-highlight-pulse');
    this._pulseTargetEl = null;

    this._codeObserver?.disconnect();
    this._codeObserver = null;
    this._galleryObserver?.disconnect();
    this._galleryObserver = null;
    this._thumbObserver?.disconnect();
    this._thumbObserver = null;
    this._thumbObserverRoot = null;
    this._observedImgs = new WeakSet();

    this._ac?.abort();
    this._ac = null;

    this._toolbarEl?.remove();
    this._toolbarEl = null;
    this._langBtn = null;
    this._codeOverlayEl = null;
    this._galleryModalEl = null;
    document.body.classList.remove('mobile-code-toolbar-visible');
  }

  syncVisibility() {
    if (!this._toolbarEl) return;
    const overlay = this._codeOverlayEl || document.getElementById('code-overlay');
    this._codeOverlayEl = overlay;

    const launcher = document.getElementById('launcher-screen');
    let launcherOpen = false;
    if (launcher && !launcher.classList.contains('launcher-hidden') && !launcher.classList.contains('hidden')) {
      const style = window.getComputedStyle(launcher);
      launcherOpen = style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    }

    const overlayVisible =
      !!overlay &&
      !overlay.classList.contains('editor-collapsed') &&
      !overlay.classList.contains('hidden') &&
      !launcherOpen;

    const shouldShow = overlayVisible && isNarrowOrTouchViewport();
    this._toolbarEl.classList.toggle('hidden', !shouldShow);
    document.body.classList.toggle('mobile-code-toolbar-visible', shouldShow);
    this._syncLangButton();
  }

  _buildToolbar() {
    const bar = document.createElement('div');
    bar.id = 'mobile-code-toolbar';
    bar.className = 'mobile-code-toolbar hud-chrome hidden';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Mobile Live Coding Toolbar');
    bar.innerHTML = `
      <button type="button" class="mct-btn mct-run mono-num" data-mct="run-all" title="Run entire patch (Ctrl+Shift+Enter)">▶ Run All</button>
      <button type="button" class="mct-btn mono-num" data-mct="run-block" title="Evaluate current block (Ctrl+Enter)">▷ Block</button>
      <button type="button" class="mct-btn mono-num" data-mct="lang" title="Switch JS / Hydra and GLSL (s3)">JS / GLSL</button>
      <button type="button" class="mct-btn mono-num" data-mct="presets" title="Open Presets strip in Dock">Presets</button>
      <button type="button" class="mct-btn mono-num" data-mct="snippets" title="Open DSL Reference &amp; Snippets">Snippets</button>
      <button type="button" class="mct-btn mct-hide mono-num" data-mct="hide" title="Hide Code Editor (Ctrl+E)">Hide</button>
    `;
    document.body.appendChild(bar);
    this._toolbarEl = bar;
    this._langBtn = bar.querySelector('[data-mct="lang"]');
  }

  _bindEvents(signal) {
    this._toolbarEl?.querySelectorAll('.mct-btn').forEach((btn) => {
      btn.addEventListener(
        'click',
        (ev) => {
          ev.stopPropagation();
          this._handleToolbarAction(btn.dataset.mct);
        },
        { signal },
      );
    });

    // Single delegated click listener avoids accumulating 477+ listeners across gallery re-renders
    this._galleryModalEl?.addEventListener(
      'click',
      (ev) => {
        const playBtn = ev.target?.closest?.('.portals-card-play-fps');
        if (!playBtn) return;
        const card = playBtn.closest('[data-world-id]');
        const worldId = playBtn.dataset.playWorldId || card?.dataset?.worldId;
        if (!worldId) return;
        ev.preventDefault();
        ev.stopPropagation();
        const worldName =
          playBtn.dataset.playWorldName ||
          card?.querySelector?.('.portals-card-name')?.textContent?.trim() ||
          worldId;
        void this._playWorldInFps(worldId, worldName);
      },
      { signal },
    );

    window.addEventListener('resize', () => this.syncVisibility(), { signal });
    window.addEventListener('orientationchange', () => this.syncVisibility(), { signal });
  }

  _handleToolbarAction(action) {
    switch (action) {
      case 'run-all': {
        if (this.editor?.activeTab === 'glsl' && typeof this.editor.evalGlsl === 'function') {
          const ok = this.editor.evalGlsl();
          this.toasts?.show?.(ok ? '✓ GLSL compiled' : 'GLSL compile error', ok ? 'ok' : 'error', 1500);
        } else if (typeof this.editor?.evalAll === 'function') {
          const ok = this.editor.evalAll();
          this.toasts?.show?.(ok ? '▶ Patch evaluated' : 'Check syntax in patch', ok ? 'ok' : 'error', 1400);
        } else {
          document.getElementById('btn-eval-all')?.click();
        }
        break;
      }
      case 'run-block': {
        if (typeof this.editor?.evalSelectionOrBlock === 'function') {
          this.editor.evalSelectionOrBlock();
          this.toasts?.show?.('▷ Block evaluated', 'info', 1100);
        } else if (typeof this.editor?.evalAll === 'function') {
          this.editor.evalAll();
        }
        break;
      }
      case 'lang': {
        const nextTab = this.editor?.activeTab === 'glsl' ? 'js' : 'glsl';
        const tabBtn = document.getElementById(nextTab === 'glsl' ? 'btn-editor-glsl' : 'btn-editor-js');
        if (tabBtn) {
          tabBtn.click();
        } else {
          this.editor?.setTab?.(nextTab);
        }
        this._syncLangButton();
        break;
      }
      case 'presets': {
        const dock = document.getElementById('vj-dock');
        const collapseBtn = document.getElementById('btn-dock-collapse');
        if (dock && (document.body.classList.contains('dock-is-collapsed') || dock.classList.contains('collapsed'))) {
          collapseBtn?.click();
        }
        const presetGrid = document.getElementById('preset-grid');
        if (presetGrid) {
          presetGrid.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          presetGrid.classList.add('mct-highlight-pulse');
          if (this._pulseTimerId !== null) window.clearTimeout(this._pulseTimerId);
          this._pulseTargetEl?.classList.remove('mct-highlight-pulse');
          this._pulseTargetEl = presetGrid;
          this._pulseTimerId = window.setTimeout(() => {
            presetGrid.classList.remove('mct-highlight-pulse');
            if (this._pulseTargetEl === presetGrid) this._pulseTargetEl = null;
            this._pulseTimerId = null;
          }, 900);
        } else {
          this.toasts?.show?.('Open Dock to browse presets', 'info', 1400);
        }
        break;
      }
      case 'snippets': {
        const drawer = document.getElementById('cheatsheet-drawer');
        const isClosed = !drawer || drawer.classList.contains('drawer-closed');
        if (isClosed) {
          const trigger = document.getElementById('btn-cheatsheet');
          if (trigger) {
            trigger.click();
          } else {
            drawer?.classList.remove('drawer-closed');
          }
        }
        const recipesTab = document.getElementById('tab-recipes');
        recipesTab?.click();
        break;
      }
      case 'hide': {
        if (this.onToggleCode) {
          this.onToggleCode();
        } else if (typeof this.editor?.setVisible === 'function') {
          this.editor.setVisible(false);
        } else {
          document.getElementById('btn-close-editor')?.click();
        }
        this.syncVisibility();
        break;
      }
      default:
        break;
    }
  }

  _syncLangButton() {
    if (!this._langBtn) return;
    const isGlsl = this.editor?.activeTab === 'glsl';
    this._langBtn.textContent = isGlsl ? 'GLSL → JS' : 'JS → GLSL';
    this._langBtn.classList.toggle('is-active', isGlsl);
  }

  _observeCodeOverlay() {
    if (typeof MutationObserver === 'undefined') return;
    this._codeObserver = new MutationObserver(() => this.syncVisibility());

    if (this._codeOverlayEl) {
      this._codeObserver.observe(this._codeOverlayEl, {
        attributes: true,
        attributeFilter: ['class', 'style'],
      });
    }
    const launcher = document.getElementById('launcher-screen');
    if (launcher) {
      this._codeObserver.observe(launcher, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }
    const jsBtn = document.getElementById('btn-editor-js');
    const glslBtn = document.getElementById('btn-editor-glsl');
    if (jsBtn) {
      this._codeObserver.observe(jsBtn, { attributes: true, attributeFilter: ['class'] });
    }
    if (glslBtn) {
      this._codeObserver.observe(glslBtn, { attributes: true, attributeFilter: ['class'] });
    }
  }

  _observeGallery() {
    const modal = this._galleryModalEl;
    if (!modal || typeof MutationObserver === 'undefined') return;

    this._initThumbObserver(modal);
    if (!modal.classList.contains('hidden')) {
      this._enhanceGallery(modal);
    }

    this._galleryObserver = new MutationObserver(() => {
      if (!this._mounted || modal.classList.contains('hidden')) return;
      if (this._galleryRafId !== null) return;
      this._galleryRafId = window.requestAnimationFrame(() => {
        this._galleryRafId = null;
        if (!this._mounted || modal.classList.contains('hidden')) return;
        this._initThumbObserver(modal);
        this._enhanceGallery(modal);
      });
    });
    this._galleryObserver.observe(modal, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  _initThumbObserver(modal) {
    if (typeof IntersectionObserver === 'undefined') return;
    const grid = modal.querySelector('#portals-gallery-grid') ?? modal;
    if (this._thumbObserver && this._thumbObserverRoot === grid && grid.isConnected) {
      return;
    }
    this._thumbObserver?.disconnect();
    this._thumbObserverRoot = grid;
    this._observedImgs = new WeakSet();
    this._thumbObserver = new IntersectionObserver(
      (entries, observer) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const img = entry.target;
          const deferredSrc = img.dataset?.src;
          if (deferredSrc && img.getAttribute('src') !== deferredSrc) {
            img.setAttribute('src', deferredSrc);
          }
          observer.unobserve(img);
        }
      },
      {
        root: grid === modal ? null : grid,
        rootMargin: '240px 0px',
        threshold: 0.01,
      },
    );
  }

  _enhanceGallery(modal) {
    // 1. Upgrade all gallery thumbnails with lazy + async decoding (+ IntersectionObserver deferral for data-src)
    const images = modal.querySelectorAll('img');
    for (const img of images) {
      if (img.getAttribute('loading') !== 'lazy') {
        img.setAttribute('loading', 'lazy');
      }
      if (img.getAttribute('decoding') !== 'async') {
        img.setAttribute('decoding', 'async');
      }
      if (img.dataset?.src && this._thumbObserver && !this._observedImgs.has(img)) {
        this._observedImgs.add(img);
        this._thumbObserver.observe(img);
      }
    }

    // 2. Add a direct "▶ Play FPS" button to every world card (handled via single delegated click listener)
    const cards = modal.querySelectorAll('[data-world-id]');
    for (const card of cards) {
      if (card.querySelector('.portals-card-play-fps')) continue;
      const worldId = card.dataset?.worldId;
      if (!worldId) continue;

      const thumb = card.querySelector('.portals-card-thumb') ?? card;
      const nameEl = card.querySelector('.portals-card-name');
      const worldName = nameEl?.textContent?.trim() || worldId;

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'portals-card-play-fps mono-num';
      playBtn.dataset.playWorldId = worldId;
      playBtn.dataset.playWorldName = worldName;
      playBtn.textContent = '▶ Play FPS';
      playBtn.title = `Launch ${worldName} directly in FPS Free-Fly mode`;
      playBtn.setAttribute('aria-label', `Play ${worldName} in FPS mode`);

      thumb.appendChild(playBtn);
    }
  }

  async _playWorldInFps(worldId, worldName) {
    // Close gallery using its own close button so internal openState stays synced
    const closeBtn = document.getElementById('btn-portals-gallery-close');
    if (closeBtn) {
      closeBtn.click();
    } else if (this._galleryModalEl) {
      this._galleryModalEl.classList.add('hidden');
    }

    if (worldId === 'planet-eden') {
      if (this.pipeline?.enterEdenDestination) {
        await this.pipeline.enterEdenDestination();
      } else {
        this.pipeline?.setViewMode?.('planet');
        this.pipeline?.planet?.setFreeFly?.(true, { diveToSurface: true });
      }
      this.toasts?.show?.('▶ Planet Eden FPS Explorer', 'ok', 2000);
      return;
    }

    // Ensure AI Portals view is active and booted
    await this.pipeline?.ensurePortalsBooted?.();
    const portals = this.pipeline?.portals;
    if (!portals) {
      this.toasts?.show?.('AI Portals engine is unavailable in this mode', 'error', 2000);
      return;
    }

    if (portals.state?.inEdenWorld) {
      portals.exitEdenWorld?.();
    }

    if (this.pipeline?.viewMode !== 'portals') {
      const portalsTab = document.querySelector('#top-bar .seg-btn[data-view="portals"]');
      if (portalsTab && !portalsTab.classList.contains('hidden')) {
        portalsTab.click();
      } else {
        this.pipeline?.setViewMode?.('portals');
      }
    }

    await portals.jumpToWorld?.(worldId);
    portals.setFreeFly?.(true);
    this.toasts?.show?.(`▶ Play FPS — ${worldName}`, 'ok', 2000);
  }
}
