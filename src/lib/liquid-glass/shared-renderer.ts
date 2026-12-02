// Singleton offscreen WebGL2 Liquid Glass renderer shared by all LiquidGlassButton &
// LiquidGlassTabs instances across the application.
// Keeps total WebGL2 contexts strictly bounded (1 shared context for all page controls)
// while blitting each control into its own local 2D <canvas> so native DOM stacking,
// modals, cards, and sticky Navbar z-ordering remain 100% exact.

import {
  NavbarLiquidGlassEngine,
  subscribeWebGLGlassClarity,
  type NavbarRenderFrame,
} from './engine';
import { ScrollBackdropProxy } from './scroll-proxy';

export interface SharedGlassClient {
  /** Return false when hidden/unmounted/offscreen so idle offscreen elements cost 0 GPU. */
  isActive: (now: number) => boolean;
  /** Return true when spring/hover/press/drag animation needs full 60fps. */
  needsHighFps: (now: number) => boolean;
  /** Render into the shared engine and return true if a frame was drawn. */
  renderInto: (
    engine: NavbarLiquidGlassEngine,
    ctx: SharedRenderContext
  ) => boolean;
  /** Destination local 2D canvas receiving the GPU blit. */
  getTargetCanvas: () => HTMLCanvasElement | null;
  /** Called once WebGL2 has successfully painted the first frame (or lost context). */
  onReadyChange?: (ready: boolean) => void;
}

export interface SharedRenderContext {
  now: number;
  dt: number;
  dpr: number;
  isDark: boolean;
  isTerminal: boolean;
  rootFontSizePx: number;
  viewportW: number;
  viewportH: number;
  lightAngle: number;
  weatherCanvas: HTMLCanvasElement | null;
  prefersReducedMotion: boolean;
  /** Capture live <main> DOM strip behind a floating/sticky glass control */
  capturePageBackdrop: (
    bandRect: DOMRect,
    isDark: boolean
  ) => { canvas: HTMLCanvasElement; hasContent: boolean };
}

class SharedLiquidGlassManager {
  private offscreen: HTMLCanvasElement | null = null;
  private engine: NavbarLiquidGlassEngine | null = null;
  private scrollProxy: ScrollBackdropProxy | null = null;
  private clients = new Set<SharedGlassClient>();
  private rafId = 0;
  private lastTime = 0;
  private lastAmbientTick = 0;
  private lightAngle = Math.PI / 4;
  private lightAngleTarget = Math.PI / 4;
  private dirtyAll = true;
  private initialized = false;
  private failed = false;
  private listenersBound = false;
  private weatherCanvasEl: HTMLCanvasElement | null = null;
  private themeObserver: MutationObserver | null = null;
  private prefersReducedMotion = false;

  private ensureInit(): boolean {
    if (typeof window === 'undefined' || this.failed) return false;
    if (this.initialized && this.engine && !this.engine.gl.isContextLost()) {
      return true;
    }

    this.prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 4;
      const engine = new NavbarLiquidGlassEngine(canvas);

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        for (const c of this.clients) c.onReadyChange?.(false);
      });
      canvas.addEventListener('webglcontextrestored', () => {
        try {
          this.engine?.dispose();
          this.engine = new NavbarLiquidGlassEngine(canvas);
          this.dirtyAll = true;
          this.wake();
        } catch {
          this.failed = true;
        }
      });

      this.offscreen = canvas;
      this.engine = engine;
      this.initialized = true;
      this.bindGlobalListeners();
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  private bindGlobalListeners() {
    if (this.listenersBound) return;
    this.listenersBound = true;

    const markDirtyAndWake = () => {
      this.dirtyAll = true;
      this.wake();
    };

    window.addEventListener('scroll', markDirtyAndWake, { passive: true });
    window.addEventListener('resize', markDirtyAndWake, { passive: true });
    window.addEventListener(
      'pointermove',
      (e: PointerEvent) => {
        if (this.prefersReducedMotion) return;
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
        this.lightAngleTarget = Math.PI / 4 + nx * 0.34 - ny * 0.14;
        this.wake();
      },
      { passive: true }
    );
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) markDirtyAndWake();
    });

    this.themeObserver = new MutationObserver(() => {
      markDirtyAndWake();
    });
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    subscribeWebGLGlassClarity(markDirtyAndWake);
  }

  register(client: SharedGlassClient) {
    this.clients.add(client);
    if (!this.ensureInit()) {
      client.onReadyChange?.(false);
      return;
    }
    this.dirtyAll = true;
    this.wake();
  }

  unregister(client: SharedGlassClient) {
    this.clients.delete(client);
    if (this.clients.size === 0 && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  wake() {
    if (this.failed || this.rafId || this.clients.size === 0) return;
    if (!this.ensureInit()) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  markDirty() {
    this.dirtyAll = true;
    this.wake();
  }

  private tick = (now: number) => {
    this.rafId = 0;
    if (this.failed || this.clients.size === 0 || document.hidden) return;
    if (!this.engine || !this.offscreen || this.engine.gl.isContextLost()) return;

    const dt = Math.min(0.032, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Smooth global specular light angle
    const angleDiff = Math.abs(this.lightAngleTarget - this.lightAngle);
    this.lightAngle += (this.lightAngleTarget - this.lightAngle) * Math.min(1, dt * 10);

    // Locate live PixelWeatherBackground canvas once
    if (!this.weatherCanvasEl || !this.weatherCanvasEl.isConnected) {
      this.weatherCanvasEl = document.querySelector<HTMLCanvasElement>(
        'canvas[data-weather-bg-canvas="true"]'
      );
    }

    const isDark = document.documentElement.classList.contains('dark');
    const rootFontSizePx =
      parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const ambientDue = Boolean(this.weatherCanvasEl) && now - this.lastAmbientTick >= 85;
    if (ambientDue) this.lastAmbientTick = now;

    const forceAll = this.dirtyAll || angleDiff > 0.004 || ambientDue;
    this.dirtyAll = false;

    const sharedCtx: SharedRenderContext = {
      now,
      dt,
      dpr,
      isDark,
      isTerminal: false,
      rootFontSizePx,
      viewportW,
      viewportH,
      lightAngle: this.lightAngle,
      weatherCanvas: this.weatherCanvasEl,
      prefersReducedMotion: this.prefersReducedMotion,
      capturePageBackdrop: (bandRect: DOMRect, dark: boolean) => {
        if (!this.scrollProxy) {
          this.scrollProxy = new ScrollBackdropProxy();
        }
        this.scrollProxy.capture(bandRect, dark, true);
        return {
          canvas: this.scrollProxy.canvas,
          hasContent: this.scrollProxy.hasContent,
        };
      },
    };

    let anyHighFps = angleDiff > 0.004;

    for (const client of this.clients) {
      if (!client.isActive(now)) continue;
      const highFps = client.needsHighFps(now);
      if (highFps) anyHighFps = true;
      if (!highFps && !forceAll) continue;

      const targetCanvas = client.getTargetCanvas();
      if (!targetCanvas) continue;

      const drew = client.renderInto(this.engine, sharedCtx);
      if (!drew) continue;

      const w = this.offscreen.width;
      const h = this.offscreen.height;
      if (w <= 1 || h <= 1) continue;

      if (targetCanvas.width !== w || targetCanvas.height !== h) {
        targetCanvas.width = w;
        targetCanvas.height = h;
      }
      const ctx2d = targetCanvas.getContext('2d');
      if (ctx2d) {
        ctx2d.clearRect(0, 0, w, h);
        ctx2d.drawImage(this.offscreen, 0, 0);
        client.onReadyChange?.(true);
      }
    }

    if (
      !this.prefersReducedMotion &&
      (anyHighFps || Boolean(this.weatherCanvasEl))
    ) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };
}

let singleton: SharedLiquidGlassManager | null = null;

export function getSharedLiquidGlass(): SharedLiquidGlassManager {
  if (!singleton) {
    singleton = new SharedLiquidGlassManager();
  }
  return singleton;
}

export type { NavbarRenderFrame };
