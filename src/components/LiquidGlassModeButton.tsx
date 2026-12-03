import React, { useEffect, useRef, useState } from 'react';
import { LayoutGrid, Terminal } from 'lucide-react';
import type { ContentPage, ThemeMode, ViewMode } from '../types/blog';
import {
  GlassDrawParams,
  NavbarLiquidGlassEngine,
  subscribeWebGLGlassClarity,
  Vec4,
} from '../lib/liquid-glass/engine';
import { ScrollBackdropProxy } from '../lib/liquid-glass/scroll-proxy';
import { LiquidButtonSpring } from '../lib/liquid-glass/spring';
import { useEffectsQuality } from '../lib/effects-quality';
import { useLocale } from '../lib/i18n';

const CANVAS_PAD_CSS = 36;

interface LiquidGlassModeButtonProps {
  viewMode: ViewMode;
  theme: ThemeMode;
  contentPage: ContentPage;
  weatherBgEnabled: boolean;
  concealed: boolean;
  onClick: () => void;
}

export const LiquidGlassModeButton: React.FC<LiquidGlassModeButtonProps> = ({
  viewMode,
  theme,
  contentPage,
  weatherBgEnabled,
  concealed,
  onClick,
}) => {
  const { capabilities } = useEffectsQuality();
  const { pick } = useLocale();
  const enableWebGL = capabilities.webglControls;
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const contentRef = useRef<HTMLSpanElement | null>(null);

  const springRef = useRef(new LiquidButtonSpring());
  const lightAngleRef = useRef({ current: Math.PI / 4, target: Math.PI / 4 });
  const scrollDirtyRef = useRef(true);
  const layoutBurstUntilRef = useRef(0);
  const wakeLoopRef = useRef<() => void>(() => {});

  const [glReady, setGlReady] = useState(false);

  const stateRef = useRef({
    viewMode,
    isDark: theme === 'dark',
    weatherBgEnabled,
    concealed,
  });

  useEffect(() => {
    stateRef.current = {
      viewMode,
      isDark: theme === 'dark',
      weatherBgEnabled,
      concealed,
    };
    scrollDirtyRef.current = true;
    layoutBurstUntilRef.current = performance.now() + 450;
    wakeLoopRef.current();
  }, [viewMode, theme, contentPage, weatherBgEnabled, concealed]);

  useEffect(() => {
    if (!enableWebGL) {
      setGlReady(false);
      wakeLoopRef.current = () => {};
      if (contentRef.current) contentRef.current.style.transform = '';
      return;
    }

    const canvas = canvasRef.current;
    const button = buttonRef.current;
    if (!canvas || !button) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    let engine: NavbarLiquidGlassEngine | null = null;
    try {
      engine = new NavbarLiquidGlassEngine(canvas);
    } catch {
      setGlReady(false);
      return;
    }

    const proxy = new ScrollBackdropProxy();
    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();
    let weatherCanvasEl: HTMLCanvasElement | null = null;
    let firstFrameRendered = false;

    const renderFrame = (now: number) => {
      if (disposed || !engine || !buttonRef.current) return;
      const st = stateRef.current;
      if (st.concealed || document.hidden) return;

      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const rect = buttonRef.current.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const bandLeft = rect.left - CANVAS_PAD_CSS;
      const bandTop = rect.top - CANVAS_PAD_CSS;
      const bandWidth = rect.width + CANVAS_PAD_CSS * 2;
      const bandHeight = rect.height + CANVAS_PAD_CSS * 2;

      if (st.weatherBgEnabled) {
        if (!weatherCanvasEl || !weatherCanvasEl.isConnected) {
          weatherCanvasEl = document.querySelector<HTMLCanvasElement>(
            'canvas[data-weather-bg-canvas="true"]'
          );
        }
      } else {
        weatherCanvasEl = null;
      }

      if (scrollDirtyRef.current || now < layoutBurstUntilRef.current) {
        scrollDirtyRef.current = false;
        proxy.capture(
          new DOMRect(bandLeft, bandTop, bandWidth, bandHeight),
          st.isDark,
          true
        );
      }

      const la = lightAngleRef.current;
      la.current += (la.target - la.current) * Math.min(1, dt * 10);

      const spring = springRef.current;
      const phys = prefersReducedMotion
        ? { pressProgress: 0, hoverProgress: 0, scaleX: 1, scaleY: 1 }
        : spring.step(dt);

      // Sync inner icon + label scale 1:1 with the WebGL2 spring glass capsule
      if (contentRef.current) {
        contentRef.current.style.transform =
          Math.abs(phys.scaleX - 1) > 0.001 || Math.abs(phys.scaleY - 1) > 0.001
            ? `scale(${phys.scaleX.toFixed(4)}, ${phys.scaleY.toFixed(4)})`
            : '';
      }

      const isDark = st.isDark;
      const isTerminal = st.viewMode === 'terminal';
      const h = phys.hoverProgress;
      const p = phys.pressProgress;
      const radius = Math.min(rect.width, rect.height) * 0.5;

      // Subtle W3C BlendMode.Hue tint: emerald in standard (to terminal), sky in terminal (to standard)
      const tintColor: Vec4 = isTerminal
        ? [0.055, 0.65, 0.91, 0.06 + 0.15 * h + 0.1 * p]
        : [0.06, 0.72, 0.5, 0.05 + 0.14 * h + 0.1 * p];

      const outerGlass: GlassDrawParams = {
        centerCss: [
          CANVAS_PAD_CSS + rect.width * 0.5,
          CANVAS_PAD_CSS + rect.height * 0.5,
        ],
        sizeCss: [rect.width, rect.height],
        scale: [phys.scaleX, phys.scaleY],
        rotation: 0,
        cornerRadiiCss: [radius, radius, radius, radius],
        refractionHeightCss: Math.min(14, rect.height * 0.42) + 3 * p,
        refractionAmountCss: 24 + 9 * p,
        depthEffect: 0.2,
        chromaticAberration: 0.48 + 0.52 * Math.max(h * 0.5, p),
        brightness: isDark ? 0.03 + 0.03 * h : 0.035 + 0.02 * h,
        contrast: isDark ? 1.06 : 1.04,
        saturation: isDark ? 1.68 : 1.62,
        tintColor,
        surfaceColor: isDark
          ? [0.04, 0.08, 0.17, 0.15 * (1 - p * 0.6) + 0.05 * h]
          : [1.0, 1.0, 1.0, 0.13 * (1 - p * 0.6) + 0.05 * h],
        highlightType: 1,
        highlightColor: isDark
          ? [0.82, 0.96, 1.0, 0.86]
          : [1.0, 1.0, 1.0, 0.96],
        highlightWidthCss: 1.15,
        highlightBlurCss: 0.75,
        highlightAngle: la.current,
        highlightFalloff: 0.95,
        highlightAlpha: 0.86 + 0.14 * Math.max(h, p),
        shadowColor: isDark
          ? [0.01, 0.02, 0.06, 0.5]
          : [0.05, 0.1, 0.22, 0.13 + 0.05 * h],
        shadowRadiusCss: (isDark ? 15 : 13) + 3 * h,
        shadowOffsetCss: [0, 5 + 1.5 * h],
        innerShadowColor: isDark
          ? [0.0, 0.02, 0.06, 0.2 + 0.2 * p]
          : [0.05, 0.13, 0.26, 0.06 + 0.12 * p],
        innerShadowRadiusCss: 3.5 + 4 * p,
        innerShadowOffsetCss: [0, 1.5 + 1.8 * p],
        pressProgress: p,
        pressNormPos: [spring.pressLocalX, spring.pressLocalY],
      };

      const rootFontSizePx =
        parseFloat(window.getComputedStyle(document.documentElement).fontSize) ||
        16;

      engine.render({
        dpr,
        bandOriginCss: [bandLeft, bandTop],
        bandSizeCss: [bandWidth, bandHeight],
        viewportSizeCss: [window.innerWidth, window.innerHeight],
        rootFontSizePx,
        isDark,
        isTerminal,
        timeSec: now * 0.001,
        weatherCanvas: weatherCanvasEl,
        scrollProxyCanvas: proxy.canvas,
        hasScrollProxy: proxy.hasContent,
        outerBlurCss: isDark ? 1.0 : 0.9,
        outerGlass,
        buttons: [],
      });

      if (!firstFrameRendered) {
        firstFrameRendered = true;
        setGlReady(true);
      }
    };

    const needsNextFrame = (now: number): boolean => {
      if (disposed || document.hidden || stateRef.current.concealed) return false;
      if (prefersReducedMotion) return false;
      if (stateRef.current.weatherBgEnabled) return true;
      if (now < layoutBurstUntilRef.current) return true;
      if (scrollDirtyRef.current) return true;
      if (!springRef.current.isSettled()) return true;
      if (
        Math.abs(lightAngleRef.current.target - lightAngleRef.current.current) >
        0.003
      ) {
        return true;
      }
      return false;
    };

    const tick = (now: number) => {
      rafId = 0;
      if (disposed) return;
      renderFrame(now);
      if (needsNextFrame(now)) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const wakeLoop = () => {
      if (disposed || rafId) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };
    wakeLoopRef.current = wakeLoop;

    const ro = new ResizeObserver(() => {
      scrollDirtyRef.current = true;
      wakeLoop();
    });
    ro.observe(button);

    const onScroll = () => {
      scrollDirtyRef.current = true;
      wakeLoop();
    };
    const onResize = () => {
      scrollDirtyRef.current = true;
      wakeLoop();
    };
    const onPointerMoveWindow = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      lightAngleRef.current.target = Math.PI / 4 + nx * 0.36 - ny * 0.14;
      wakeLoop();
    };
    const onVisibilityChange = () => {
      if (!document.hidden) {
        scrollDirtyRef.current = true;
        wakeLoop();
      }
    };
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setGlReady(false);
    };
    const onContextRestored = () => {
      try {
        engine?.dispose();
        engine = new NavbarLiquidGlassEngine(canvas);
        firstFrameRendered = false;
        scrollDirtyRef.current = true;
        wakeLoop();
      } catch {
        setGlReady(false);
      }
    };

    proxy.setOnAssetReady(() => {
      scrollDirtyRef.current = true;
      wakeLoop();
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointermove', onPointerMoveWindow, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    const unsubClarity = subscribeWebGLGlassClarity(() => {
      scrollDirtyRef.current = true;
      wakeLoop();
    });

    wakeLoop();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      unsubClarity();
      proxy.dispose();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMoveWindow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      engine?.dispose();
    };
  }, [enableWebGL]);

  return (
    <button
      ref={buttonRef}
      type="button"
      data-custom-sound
      onClick={onClick}
      onPointerEnter={() => {
        if (!enableWebGL) return;
        springRef.current.setHovered(true);
        wakeLoopRef.current();
      }}
      onPointerLeave={() => {
        if (!enableWebGL) return;
        springRef.current.setHovered(false);
        springRef.current.setPressed(false);
        wakeLoopRef.current();
      }}
      onPointerDown={(e) => {
        if (!enableWebGL) return;
        const r = e.currentTarget.getBoundingClientRect();
        const nx = (e.clientX - r.left) / Math.max(1, r.width);
        const ny = (e.clientY - r.top) / Math.max(1, r.height);
        springRef.current.setPressed(true, nx, ny);
        wakeLoopRef.current();
      }}
      onPointerUp={() => {
        if (!enableWebGL) return;
        springRef.current.setPressed(false);
        wakeLoopRef.current();
      }}
      onPointerCancel={() => {
        if (!enableWebGL) return;
        springRef.current.setPressed(false);
        wakeLoopRef.current();
      }}
      title={
        viewMode === 'standard'
          ? pick('切换至终端模式', 'Switch to Terminal Mode')
          : pick('切换至普通博客风格', 'Switch to Standard Blog')
      }
      aria-label={
        viewMode === 'standard'
          ? pick('切换至终端模式', 'Switch to Terminal Mode')
          : pick('切换至普通博客风格', 'Switch to Standard Blog')
      }
      className={`fixed z-40 rounded-full flex items-center text-xs font-mono font-semibold p-2.5 sm:px-3.5 sm:py-2 transition-[opacity,transform] duration-300 ${
        glReady
          ? 'navbar-gl-btn text-slate-800 dark:text-slate-100'
          : 'lg-css-control shadow-lg text-slate-700 dark:text-slate-200'
      } ${
        concealed
          ? 'opacity-0 translate-y-6 pointer-events-none'
          : glReady
            ? 'opacity-100 translate-y-0'
            : 'opacity-95 hover:opacity-100 translate-y-0'
      } ${
        viewMode === 'terminal'
          ? 'bottom-[5rem] right-3 sm:bottom-[5rem] sm:right-5 min-[1440px]:bottom-5'
          : 'bottom-3 right-3 sm:bottom-5 sm:right-5'
      }`}
    >
      {enableWebGL && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-[36px] z-0 h-[calc(100%+72px)] w-[calc(100%+72px)] transition-opacity duration-200 ${
            glReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      <span
        ref={contentRef}
        className="relative z-10 flex items-center gap-2 will-change-transform [text-shadow:0_1px_6px_rgba(255,255,255,0.65)] dark:[text-shadow:0_1px_8px_rgba(2,6,23,0.8)]"
      >
        {viewMode === 'standard' ? (
          <>
            <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">{pick('终端模式', 'Terminal')}</span>
          </>
        ) : (
          <>
            <LayoutGrid className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-300" />
            <span className="hidden sm:inline">{pick('普通博客', 'Standard')}</span>
          </>
        )}
      </span>
    </button>
  );
};
