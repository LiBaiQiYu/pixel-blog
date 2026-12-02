import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Sun,
  Moon,
  Monitor,
  Volume2,
  VolumeX,
  ChevronRight,
  CloudSun,
  CloudOff,
  Maximize2,
  Music,
  Music2,
} from 'lucide-react';
import {
  BlogPost,
  ContentPage,
  ThemeMode,
  ThemePreference,
  ViewMode,
} from '../types/blog';
import { PixelLogoMark } from './PixelArtwork';
import {
  GlassDrawParams,
  NavbarLiquidGlassEngine,
  Vec4,
} from '../lib/liquid-glass/engine';
import { ScrollBackdropProxy } from '../lib/liquid-glass/scroll-proxy';
import {
  clamp,
  LiquidButtonSpring,
  LiquidTabSpring,
} from '../lib/liquid-glass/spring';

const CONTENT_PAGES: { id: ContentPage; label: string }[] = [
  { id: 'home', label: '首页' },
  { id: 'gallery', label: '画廊' },
  { id: 'friends', label: '友链' },
  { id: 'about', label: '关于我' },
];

const CANVAS_PAD_CSS = 44;
const ACTION_COUNT = 5;

interface NavbarProps {
  viewMode: ViewMode;
  contentPage: ContentPage;
  onContentPageChange: (page: ContentPage) => void;
  theme?: ThemeMode;
  themePreference: ThemePreference;
  onThemeToggle: () => void;
  soundEnabled: boolean;
  onSoundToggle: () => void;
  musicEnabled: boolean;
  onMusicToggle: () => void;
  onResetHome: () => void;
  selectedPost?: BlogPost | null;
  weatherBgEnabled: boolean;
  onWeatherBgToggle: () => void;
  onImmersiveWeather: () => void;
  /** Anchor element where the flying back button docks when scrolling down */
  backDockAnchorRef?: React.RefObject<HTMLElement | null>;
  articleDocked?: boolean;
  /** Slide the whole navbar out of the screen (gallery photo preview) */
  concealed?: boolean;
}

function getBorderRadiusPx(el: HTMLElement, fallback: number): number {
  const raw = parseFloat(window.getComputedStyle(el).borderTopLeftRadius);
  return Number.isFinite(raw) ? raw : fallback;
}

function getVisibleNav(
  desktopNav: HTMLElement | null,
  mobileNav: HTMLElement | null
): HTMLElement | null {
  if (desktopNav) {
    const r = desktopNav.getBoundingClientRect();
    if (r.width > 12 && r.height > 12) return desktopNav;
  }
  if (mobileNav) {
    const r = mobileNav.getBoundingClientRect();
    if (r.width > 12 && r.height > 12) return mobileNav;
  }
  return null;
}

export const Navbar: React.FC<NavbarProps> = ({
  viewMode,
  contentPage,
  onContentPageChange,
  theme,
  themePreference,
  onThemeToggle,
  soundEnabled,
  onSoundToggle,
  musicEnabled,
  onMusicToggle,
  onResetHome,
  selectedPost,
  weatherBgEnabled,
  onWeatherBgToggle,
  onImmersiveWeather,
  backDockAnchorRef,
  articleDocked = false,
  concealed = false,
}) => {
  const activePageIndex = Math.max(
    0,
    CONTENT_PAGES.findIndex((page) => page.id === contentPage)
  );

  const shellRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const actionBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const actionIconRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const engineRef = useRef<NavbarLiquidGlassEngine | null>(null);
  const scrollProxyRef = useRef<ScrollBackdropProxy | null>(null);
  const tabSpringRef = useRef<LiquidTabSpring>(new LiquidTabSpring(activePageIndex));
  const buttonSpringsRef = useRef<LiquidButtonSpring[]>(
    Array.from({ length: ACTION_COUNT }, () => new LiquidButtonSpring())
  );

  const [glReady, setGlReady] = useState(false);

  // Refs synced with latest React props so the WebGL rAF loop never stales or restarts unnecessarily
  const stateRef = useRef({
    viewMode,
    contentPage,
    activePageIndex,
    isDark: theme === 'dark',
    themePreference,
    weatherBgEnabled,
    musicEnabled,
    soundEnabled,
    concealed,
    articleDocked,
    hoveredTabIndex: -1,
  });

  useEffect(() => {
    const resolvedDark =
      theme !== undefined
        ? theme === 'dark'
        : typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark');

    stateRef.current = {
      ...stateRef.current,
      viewMode,
      contentPage,
      activePageIndex,
      isDark: resolvedDark,
      themePreference,
      weatherBgEnabled,
      musicEnabled,
      soundEnabled,
      concealed,
      articleDocked,
    };

    tabSpringRef.current.setTargetIndex(activePageIndex, true);
    scrollDirtyRef.current = true;
    wakeLoopRef.current();
  }, [
    viewMode,
    contentPage,
    activePageIndex,
    theme,
    themePreference,
    weatherBgEnabled,
    musicEnabled,
    soundEnabled,
    concealed,
    articleDocked,
  ]);

  // Smooth mouse-parallax specular highlight angle (UISensor desktop mapping)
  const lightAngleRef = useRef({
    current: Math.PI / 4,
    target: Math.PI / 4,
  });

  // Demand-driven animation wakeup & scroll proxy invalidation
  const scrollDirtyRef = useRef(true);
  const layoutBurstUntilRef = useRef(0);
  const wakeLoopRef = useRef<() => void>(() => {});
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    downX: number;
    downSlot: number;
    moved: boolean;
    suppressNextClick: boolean;
  }>({
    active: false,
    pointerId: null,
    downX: 0,
    downSlot: 0,
    moved: false,
    suppressNextClick: false,
  });

  // Trigger brief layout tracking window when articleDocked animates backDockAnchorRef width
  useEffect(() => {
    layoutBurstUntilRef.current = performance.now() + 420;
    wakeLoopRef.current();
  }, [articleDocked, selectedPost, viewMode]);

  // Main WebGL2 Liquid Glass lifecycle & render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const shell = shellRef.current;
    if (!canvas || !shell) return;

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

    engineRef.current = engine;
    const proxy = new ScrollBackdropProxy();
    scrollProxyRef.current = proxy;

    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();
    let weatherCanvasEl: HTMLCanvasElement | null = null;
    let firstFrameRendered = false;

    const renderFrame = (now: number) => {
      if (disposed || !engine || !shellRef.current) return;
      const st = stateRef.current;
      if (st.concealed || document.hidden) return;

      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const shellRect = shellRef.current.getBoundingClientRect();
      if (shellRect.width < 16 || shellRect.height < 16) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const bandLeft = shellRect.left - CANVAS_PAD_CSS;
      const bandTop = shellRect.top - CANVAS_PAD_CSS;
      const bandWidth = shellRect.width + CANVAS_PAD_CSS * 2;
      const bandHeight = shellRect.height + CANVAS_PAD_CSS * 2;

      // Refresh live PixelWeatherBackground canvas reference
      if (st.weatherBgEnabled) {
        if (!weatherCanvasEl || !weatherCanvasEl.isConnected) {
          weatherCanvasEl = document.querySelector<HTMLCanvasElement>(
            'canvas[data-weather-bg-canvas="true"]'
          );
        }
      } else {
        weatherCanvasEl = null;
      }

      // Refresh scrolled <main> DOM strip proxy only when scroll/route/theme changed
      if (scrollDirtyRef.current) {
        scrollDirtyRef.current = false;
        const bandRect = new DOMRect(bandLeft, bandTop, bandWidth, bandHeight);
        proxy.capture(bandRect, st.isDark);
      }

      // Smooth specular angle toward cursor parallax target
      const la = lightAngleRef.current;
      la.current += (la.target - la.current) * Math.min(1, dt * 10);

      const isDark = st.isDark;
      const rootFontSizePx =
        parseFloat(window.getComputedStyle(document.documentElement).fontSize) ||
        16;

      // ---- Layer 1: Outer Navbar Capsule (Balanced Liquid Glass per SKILL.md LiquidBottomTabs) ----
      const isCompactBar = shellRect.width < 720 || shellRect.height > 72;
      const outerRadius = Math.min(
        getBorderRadiusPx(shellRef.current, shellRect.height * 0.5),
        shellRect.height * 0.5
      );
      // Keep bevel thickness proportional and bounded so tall 2-row mobile bars never
      // fold distant vertical card edges into a thick vertical refraction tube.
      const outerRefractionH = isCompactBar
        ? Math.min(13, outerRadius * 0.85, shellRect.height * 0.22)
        : Math.min(18, shellRect.height * 0.34);
      const outerRefractionAmt = isCompactBar ? 15 : 22;

      const outerGlass: GlassDrawParams = {
        centerCss: [
          CANVAS_PAD_CSS + shellRect.width * 0.5,
          CANVAS_PAD_CSS + shellRect.height * 0.5,
        ],
        sizeCss: [shellRect.width, shellRect.height],
        scale: [1, 1],
        rotation: 0,
        cornerRadiiCss: [outerRadius, outerRadius, outerRadius, outerRadius],
        refractionHeightCss: outerRefractionH,
        refractionAmountCss: outerRefractionAmt,
        depthEffect: 0, // Per SKILL.md LiquidBottomTabs: pure perpendicular bevel on wide bars
        chromaticAberration: 0, // Per SKILL.md LiquidBottomTabs 外栏: 0 avoids straight-edge rainbow stripes on 2-row mobile bars
        brightness: isDark ? 0.02 : 0.055,
        contrast: isDark ? 1.04 : 0.99,
        saturation: isDark ? 1.55 : 1.48,
        tintColor: [0, 0, 0, 0],
        surfaceColor: isDark
          ? [0.055, 0.088, 0.175, 0.4]
          : [0.985, 0.992, 1.0, 0.38],
        highlightType: 1, // Crisp diagonal additive specular rim
        highlightColor: isDark
          ? [0.82, 0.95, 1.0, 0.76]
          : [1.0, 1.0, 1.0, 0.94],
        highlightWidthCss: 1.25,
        highlightBlurCss: 0.95,
        highlightAngle: la.current,
        highlightFalloff: 1.05,
        highlightAlpha: isDark ? 0.82 : 0.88,
        shadowColor: isDark
          ? [0.01, 0.02, 0.06, 0.52]
          : [0.05, 0.1, 0.22, 0.11],
        shadowRadiusCss: isDark ? 18 : 16,
        shadowOffsetCss: [0, isDark ? 6 : 5],
        innerShadowColor: isDark
          ? [0.0, 0.02, 0.06, 0.2]
          : [0.06, 0.14, 0.28, 0.06],
        innerShadowRadiusCss: 4.5,
        innerShadowOffsetCss: [0, 1.8],
        pressProgress: 0,
        pressNormPos: [0.5, 0.5],
      };

      // ---- Layer 2A: Nested Liquid Glass Tabs (Track + Floating Refractive Capsule) ----
      let tabsPayload:
        | {
            trackRectCss: { left: number; top: number; width: number; height: number };
            trackRadiusCss: number;
            trackFill: Vec4;
            trackBorder: Vec4;
            capsuleGlass: GlassDrawParams;
            capsuleBlurCss: number;
          }
        | undefined;

      const visibleNav =
        st.viewMode !== 'terminal'
          ? getVisibleNav(desktopNavRef.current, mobileNavRef.current)
          : null;

      if (visibleNav) {
        const navRect = visibleNav.getBoundingClientRect();
        const trackRectCss = {
          left: navRect.left - bandLeft,
          top: navRect.top - bandTop,
          width: navRect.width,
          height: navRect.height,
        };
        const navStyle = window.getComputedStyle(visibleNav);
        const firstTabBtn = visibleNav.querySelector('button');
        const tabFontStyle = firstTabBtn
          ? window.getComputedStyle(firstTabBtn)
          : navStyle;
        const fontSizePx = parseFloat(tabFontStyle.fontSize) || 11;

        engine.syncTabLabels(
          {
            labels: CONTENT_PAGES.map((p) => p.label),
            trackRectCss,
            fontFamily: tabFontStyle.fontFamily || 'ui-monospace, monospace',
            fontSizePx,
            isDark,
            hoveredIndex: st.hoveredTabIndex,
            activeIndex: st.activePageIndex,
          },
          dpr
        );

        const tabPhys = prefersReducedMotion
          ? {
              index: st.activePageIndex,
              pressProgress: 0,
              scaleX: 1,
              scaleY: 1,
              isDragging: false,
            }
          : tabSpringRef.current.step(dt);

        const p = tabPhys.pressProgress;
        const inset = 3.5;
        const innerW = Math.max(8, trackRectCss.width - inset * 2);
        const slotW = innerW / CONTENT_PAGES.length;
        const capW = slotW;
        const capH = Math.max(8, trackRectCss.height - inset * 2);
        const capCenterX =
          trackRectCss.left + inset + slotW * (tabPhys.index + 0.5);
        const capCenterY = trackRectCss.top + trackRectCss.height * 0.5;
        const trackRadius = Math.min(
          getBorderRadiusPx(visibleNav, trackRectCss.height * 0.5),
          trackRectCss.height * 0.5
        );
        const capRadius = Math.max(4, Math.min(trackRadius - 2.5, capH * 0.5));

        // Crystal-clear sculpted glass magnifying lens over tabsAccentFBO:
        // taller capsule gives generous room above/below text for curved optical bevel!
        const restSurface: Vec4 = isDark
          ? [0.16, 0.5, 0.84, 0.085 * (1 - p) + 0.02 * p]
          : [0.05, 0.52, 0.92, 0.038 * (1 - p) + 0.01 * p];

        const capsuleGlass: GlassDrawParams = {
          centerCss: [capCenterX, capCenterY],
          sizeCss: [capW, capH],
          scale: [tabPhys.scaleX, tabPhys.scaleY],
          rotation: 0,
          cornerRadiiCss: [capRadius, capRadius, capRadius, capRadius],
          backdropScale: 1.03 + 0.08 * p,
          backdropOffsetCss: [0, 0],
          refractionHeightCss: Math.min(11, capH * 0.3) + 6 * p,
          refractionAmountCss: 14 + 13 * p,
          depthEffect: 0.24,
          chromaticAberration: 0.6 + 0.4 * p,
          brightness: isDark ? 0.035 : 0.025,
          contrast: 1.06,
          saturation: 1.45 + 0.25 * p,
          tintColor: [0, 0, 0, 0],
          surfaceColor: restSurface,
          highlightType: 1,
          highlightColor: isDark
            ? [0.78, 0.96, 1.0, 0.9]
            : [1.0, 1.0, 1.0, 0.95],
          highlightWidthCss: 1.25,
          highlightBlurCss: 0.85,
          highlightAngle: la.current,
          highlightFalloff: 0.95,
          highlightAlpha: 0.85 + 0.15 * p,
          shadowColor: isDark
            ? [0.01, 0.05, 0.14, 0.46 + 0.16 * p]
            : [0.03, 0.32, 0.68, 0.14 + 0.08 * p],
          shadowRadiusCss: 8 + 5 * p,
          shadowOffsetCss: [0, 2.5 + 2.5 * p],
          innerShadowColor: isDark
            ? [0.0, 0.02, 0.07, 0.24 + 0.24 * p]
            : [0.04, 0.16, 0.34, 0.09 + 0.12 * p],
          innerShadowRadiusCss: 4.5 + 4.5 * p,
          innerShadowOffsetCss: [0, 2.0 + 2.0 * p],
          pressProgress: p * (isDark ? 0.3 : 0.14),
          pressNormPos: [
            tabSpringRef.current.pressLocalX,
            tabSpringRef.current.pressLocalY,
          ],
        };

        tabsPayload = {
          trackRectCss,
          trackRadiusCss: trackRadius,
          trackFill: isDark
            ? [0.01, 0.025, 0.07, 0.18]
            : [0.05, 0.14, 0.3, 0.035],
          trackBorder: isDark
            ? [0.82, 0.95, 1.0, 0.16]
            : [1.0, 1.0, 1.0, 0.42],
          capsuleGlass,
          capsuleBlurCss: 0,
        };
      }

      // ---- Layer 2B: Nested Right-Side LiquidButtons ----
      const buttons: GlassDrawParams[] = [];
      for (let i = 0; i < ACTION_COUNT; i++) {
        const btn = actionBtnRefs.current[i];
        if (!btn) continue;
        const r = btn.getBoundingClientRect();
        if (r.width < 8 || r.height < 8) continue;

        const spring = buttonSpringsRef.current[i];
        const phys = prefersReducedMotion
          ? { pressProgress: 0, hoverProgress: 0, scaleX: 1, scaleY: 1 }
          : spring.step(dt);

        // Keep button DOM icon synced 1:1 with WebGL spring scale
        const iconWrap = actionIconRefs.current[i];
        if (iconWrap) {
          iconWrap.style.transform =
            Math.abs(phys.scaleX - 1) > 0.001 ||
            Math.abs(phys.scaleY - 1) > 0.001
              ? `scale(${phys.scaleX.toFixed(4)}, ${phys.scaleY.toFixed(4)})`
              : '';
        }

        const radius = Math.min(
          getBorderRadiusPx(btn, r.height * 0.5),
          r.height * 0.5
        );
        const h = phys.hoverProgress;
        const p = phys.pressProgress;

        // Subtle W3C BlendMode.Hue active tints (crystalline, never muddy)
        let tintColor: Vec4 = [0, 0, 0, 0];
        if (i === 0 && st.weatherBgEnabled) {
          tintColor = isDark
            ? [0.22, 0.74, 0.97, 0.12 + 0.12 * h]
            : [0.055, 0.65, 0.91, 0.09 + 0.1 * h];
        } else if (i === 1 && h > 0.01) {
          tintColor = [0.22, 0.74, 0.97, 0.14 * h];
        } else if (i === 2 && st.musicEnabled) {
          tintColor = isDark
            ? [0.91, 0.47, 0.98, 0.24 + 0.12 * h]
            : [0.75, 0.15, 0.83, 0.16 + 0.1 * h];
        } else if (i === 4) {
          if (st.themePreference === 'light') {
            tintColor = [0.96, 0.62, 0.04, 0.04 + 0.09 * h];
          } else if (st.themePreference === 'dark') {
            tintColor = [0.13, 0.83, 0.93, 0.08 + 0.12 * h];
          } else {
            tintColor = [0.22, 0.74, 0.97, 0.06 + 0.1 * h];
          }
        }

        buttons.push({
          centerCss: [
            r.left - bandLeft + r.width * 0.5,
            r.top - bandTop + r.height * 0.5,
          ],
          sizeCss: [r.width, r.height],
          scale: [phys.scaleX, phys.scaleY],
          rotation: 0,
          cornerRadiiCss: [radius, radius, radius, radius],
          refractionHeightCss: 9 + 4 * p,
          refractionAmountCss: 17 + 8 * p,
          depthEffect: 0.25,
          chromaticAberration: 0.35 + 0.55 * Math.max(h * 0.5, p),
          brightness: isDark ? 0.03 + 0.03 * h : 0.03 + 0.025 * h,
          contrast: 1.05,
          saturation: 1.55,
          tintColor,
          surfaceColor: isDark
            ? [0.08, 0.16, 0.3, 0.11 * (1 - p * 0.6) + 0.05 * h]
            : [1.0, 1.0, 1.0, 0.13 * (1 - p * 0.6) + 0.06 * h],
          highlightType: 1,
          highlightColor: isDark
            ? [0.84, 0.96, 1.0, 0.88]
            : [1.0, 1.0, 1.0, 0.96],
          highlightWidthCss: 1.2,
          highlightBlurCss: 0.8,
          highlightAngle: la.current,
          highlightFalloff: 0.95,
          highlightAlpha: 0.86 + 0.14 * Math.max(h, p),
          shadowColor: isDark
            ? [0.01, 0.02, 0.07, 0.44]
            : [0.05, 0.1, 0.24, 0.11 + 0.05 * h],
          shadowRadiusCss: 8 + 3 * h,
          shadowOffsetCss: [0, 2 + 1.5 * h],
          innerShadowColor: isDark
            ? [0.0, 0.02, 0.06, 0.16 + 0.22 * p]
            : [0.05, 0.12, 0.25, 0.06 + 0.12 * p],
          innerShadowRadiusCss: 3 + 4 * p,
          innerShadowOffsetCss: [0, 1.2 + 1.8 * p],
          pressProgress: p,
          pressNormPos: [spring.pressLocalX, spring.pressLocalY],
        });
      }

      engine.render({
        dpr,
        bandOriginCss: [bandLeft, bandTop],
        bandSizeCss: [bandWidth, bandHeight],
        viewportSizeCss: [window.innerWidth, window.innerHeight],
        rootFontSizePx,
        isDark,
        isTerminal: st.viewMode === 'terminal',
        timeSec: now * 0.001,
        weatherCanvas: weatherCanvasEl,
        scrollProxyCanvas: proxy.canvas,
        hasScrollProxy: proxy.hasContent,
        outerBlurCss: isDark ? 4.5 : 4.2,
        outerGlass,
        tabs: tabsPayload,
        buttons,
        buttonBackdropBlurCss: 0,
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
      if (!tabSpringRef.current.isSettled()) return true;
      for (let i = 0; i < buttonSpringsRef.current.length; i++) {
        if (!buttonSpringsRef.current[i].isSettled()) return true;
      }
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

    // Observe shell resize, scroll, pointer parallax, fonts & visibility
    const ro = new ResizeObserver(() => {
      scrollDirtyRef.current = true;
      engine?.invalidateTabLabels();
      wakeLoop();
    });
    ro.observe(shell);
    if (desktopNavRef.current) ro.observe(desktopNavRef.current);
    if (mobileNavRef.current) ro.observe(mobileNavRef.current);

    const onScroll = () => {
      scrollDirtyRef.current = true;
      wakeLoop();
    };

    const onResize = () => {
      scrollDirtyRef.current = true;
      engine?.invalidateTabLabels();
      wakeLoop();
    };

    const onPointerMoveWindow = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      // Subtle specular rim tilt around 45° like physical tilted glass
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
        engineRef.current = engine;
        firstFrameRendered = false;
        scrollDirtyRef.current = true;
        wakeLoop();
      } catch {
        setGlReady(false);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointermove', onPointerMoveWindow, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    // Redraw HiDPI tab labels once custom web fonts finish loading
    let fontCancelled = false;
    document.fonts?.ready.then(() => {
      if (fontCancelled || disposed) return;
      engine?.invalidateTabLabels();
      wakeLoop();
    });

    // Kick off initial render
    wakeLoop();

    return () => {
      disposed = true;
      fontCancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMoveWindow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      engine?.dispose();
      engineRef.current = null;
      scrollProxyRef.current = null;
    };
  }, []);

  // ---- Interactive pointer handlers for the 4-Tab Liquid Glass Segmented Control ----
  const handleTabNavPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;

      const count = CONTENT_PAGES.length;
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
      const slot = clamp(Math.floor(relX * count), 0, count - 1);

      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        downX: e.clientX,
        downSlot: slot,
        moved: false,
        suppressNextClick: false,
      };

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic events
      }

      const slotLocalX = clamp(relX * count - slot, 0, 1);
      tabSpringRef.current.beginPress(slotLocalX, clamp(relY, 0, 1));
      wakeLoopRef.current();
    },
    []
  );

  const handleTabNavPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const count = CONTENT_PAGES.length;
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);

      // Update hovered tab index for crisp hover text highlight
      const hoverIdx =
        relX >= 0 && relX <= 1
          ? clamp(Math.floor(relX * count), 0, count - 1)
          : -1;
      if (stateRef.current.hoveredTabIndex !== hoverIdx) {
        stateRef.current.hoveredTabIndex = hoverIdx;
        wakeLoopRef.current();
      }

      const drag = dragStateRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;

      if (!drag.moved && Math.abs(e.clientX - drag.downX) > 4) {
        drag.moved = true;
      }

      if (drag.moved) {
        // Continuous normalized index with subtle rubber-band overscroll at edges
        const raw = relX * count - 0.5;
        let targetIdx = raw;
        if (raw < 0) targetIdx = raw * 0.22;
        else if (raw > count - 1) targetIdx = count - 1 + (raw - (count - 1)) * 0.22;
        targetIdx = clamp(targetIdx, -0.22, count - 1 + 0.22);

        const localX = clamp(raw - targetIdx + 0.5, 0, 1);
        tabSpringRef.current.updateDrag(targetIdx, localX, clamp(relY, 0, 1));
        wakeLoopRef.current();
      }
    },
    []
  );

  const finishTabDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, commit: boolean) => {
      const drag = dragStateRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const count = CONTENT_PAGES.length;
      let targetSlot = drag.downSlot;
      if (drag.moved && rect.width > 0) {
        const relX = (e.clientX - rect.left) / rect.width;
        targetSlot = clamp(Math.round(relX * count - 0.5), 0, count - 1);
      }

      drag.active = false;
      drag.pointerId = null;

      if (commit) {
        drag.suppressNextClick = true;
        window.setTimeout(() => {
          dragStateRef.current.suppressNextClick = false;
        }, 0);

        const nextPage = CONTENT_PAGES[targetSlot];
        tabSpringRef.current.endPress(targetSlot);
        if (nextPage && nextPage.id !== stateRef.current.contentPage) {
          tabSpringRef.current.setTargetIndex(targetSlot, !drag.moved);
        }
        if (nextPage) {
          onContentPageChange(nextPage.id);
        }
      } else {
        tabSpringRef.current.endPress(stateRef.current.activePageIndex);
      }
      wakeLoopRef.current();
    },
    [onContentPageChange]
  );

  const handleTabNavPointerLeave = useCallback(() => {
    if (stateRef.current.hoveredTabIndex !== -1) {
      stateRef.current.hoveredTabIndex = -1;
      wakeLoopRef.current();
    }
  }, []);

  // ---- Interactive spring handlers for Layer-2 Right-Side LiquidButtons ----
  const bindActionButton = (index: number) => ({
    ref: (el: HTMLButtonElement | null) => {
      actionBtnRefs.current[index] = el;
    },
    onPointerEnter: () => {
      buttonSpringsRef.current[index]?.setHovered(true);
      wakeLoopRef.current();
    },
    onPointerLeave: () => {
      buttonSpringsRef.current[index]?.setHovered(false);
      buttonSpringsRef.current[index]?.setPressed(false);
      wakeLoopRef.current();
    },
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width);
      const ny = (e.clientY - r.top) / Math.max(1, r.height);
      buttonSpringsRef.current[index]?.setPressed(true, nx, ny);
      wakeLoopRef.current();
    },
    onPointerUp: () => {
      buttonSpringsRef.current[index]?.setPressed(false);
      wakeLoopRef.current();
    },
    onPointerCancel: () => {
      buttonSpringsRef.current[index]?.setPressed(false);
      wakeLoopRef.current();
    },
  });

  const renderContentNav = (mobile: boolean) => {
    if (viewMode === 'terminal') return null;

    return (
      <nav
        ref={mobile ? mobileNavRef : desktopNavRef}
        aria-label="主导航"
        onPointerDown={handleTabNavPointerDown}
        onPointerMove={handleTabNavPointerMove}
        onPointerUp={(e) => finishTabDrag(e, true)}
        onPointerCancel={(e) => finishTabDrag(e, false)}
        onPointerLeave={handleTabNavPointerLeave}
        className={`relative grid grid-cols-4 shrink-0 touch-none select-none rounded-full p-1 font-sans ${
          glReady
            ? 'border border-transparent bg-transparent'
            : 'border border-slate-300/50 bg-white/45 dark:border-white/10 dark:bg-slate-950/50'
        } ${
          mobile
            ? 'w-full text-[13px] md:hidden'
            : 'hidden w-[280px] text-[13.5px] md:grid lg:w-[328px]'
        }`}
      >
        {/* CSS Fallback Sliding Pill (hidden once WebGL2 Layer-2 capsule is active) */}
        {!glReady && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-1 z-0"
          >
            <span
              className="block h-full rounded-full bg-sky-500 shadow-[0_2px_12px_rgba(14,165,233,0.35)] transition-transform duration-[420ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] will-change-transform"
              style={{
                width: `${100 / CONTENT_PAGES.length}%`,
                transform: `translateX(${activePageIndex * 100}%)`,
              }}
            />
          </span>
        )}
        {CONTENT_PAGES.map((page) => {
          const active = contentPage === page.id;
          return (
            <button
              key={page.id}
              type="button"
              onClick={() => {
                if (dragStateRef.current.suppressNextClick) return;
                onContentPageChange(page.id);
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative z-10 flex w-full items-center justify-center whitespace-nowrap rounded-full px-1.5 text-center leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                mobile ? 'h-[42px]' : 'h-[44px]'
              } ${
                glReady
                  ? 'navbar-gl-tab text-transparent'
                  : `transition-colors duration-200 ${
                      active
                        ? 'font-semibold text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`
              }`}
            >
              {page.label}
            </button>
          );
        })}
      </nav>
    );
  };

  const actionBaseClass = glReady
    ? 'navbar-gl-btn relative flex items-center justify-center rounded-full transition-colors'
    : 'liquid-pill relative flex items-center justify-center rounded-full transition-colors';

  return (
    <header
      className={`${
        viewMode !== 'terminal'
          ? 'sticky top-[max(0.75rem,env(safe-area-inset-top))] sm:top-4'
          : 'relative'
      } mt-3 sm:mt-4 shrink-0 z-40 px-3 sm:px-6 lg:px-8 max-w-6xl w-full mx-auto transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
        concealed
          ? '-translate-y-[190%] opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}
    >
      <div
        ref={shellRef}
        className={`relative flex flex-col gap-2 sm:gap-2.5 rounded-2xl md:rounded-full px-3 py-2 sm:px-4 sm:py-2.5 ${
          glReady ? 'navbar-gl-shell' : 'liquid-glass-strong overflow-hidden'
        }`}
      >
        {/* WebGL2 Liquid Glass Canvas (extended 44px on each side so analytical outer shadow is never clipped) */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-[44px] z-0 h-[calc(100%+88px)] w-[calc(100%+88px)] transition-opacity duration-200 ${
            glReady ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Fallback CSS Top Specular Line (replaced by WebGL2 analytical erf rim highlight) */}
        {!glReady && (
          <div className="pointer-events-none absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-sky-400/40 via-white/60 to-pink-400/40" />
        )}

        <div className="relative z-10 flex w-full items-center justify-between gap-2 sm:gap-3">
          {/* Left: Brand Identity + Context Breadcrumb */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onResetHome}
              className="flex items-center gap-1.5 sm:gap-2.5 text-left group focus:outline-none shrink-0"
            >
              <div className="relative p-1 sm:p-1.5 rounded-xl bg-slate-900/90 dark:bg-slate-950/95 border border-sky-400/35 shadow-inner group-hover:scale-105 transition-transform">
                <PixelLogoMark className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className={`font-bold text-[13.5px] sm:text-base whitespace-nowrap tracking-wide text-slate-950 dark:text-white [text-shadow:0_0_10px_rgba(255,255,255,0.95),0_1px_3px_rgba(255,255,255,0.85)] dark:[text-shadow:0_1px_10px_rgba(2,6,23,0.9)] ${
                    articleDocked ? 'hidden sm:inline' : ''
                  }`}
                >
                  李白的白
                </span>
                <span className="text-[11px] font-mono text-slate-700 dark:text-slate-200/95 [text-shadow:0_0_8px_rgba(255,255,255,0.9),0_1px_2px_rgba(255,255,255,0.8)] dark:[text-shadow:0_1px_8px_rgba(2,6,23,0.85)] hidden sm:inline md:hidden lg:inline">
                  CarlosWhite · LV.7
                </span>
              </div>
            </button>

            {/* Dock anchor: the flying back button parks here when scrolling down */}
            <span
              ref={backDockAnchorRef}
              aria-hidden="true"
              className={`block h-9 sm:h-10 shrink-0 transition-[width] duration-300 ease-out ${
                articleDocked ? 'w-10 sm:w-[116px]' : 'w-0'
              }`}
            />

            {viewMode === 'standard' && selectedPost && !articleDocked && (
              <div className="hidden md:flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-400 pl-1 truncate max-w-[240px]">
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                <span className="text-sky-700 dark:text-cyan-300 truncate font-medium">
                  {selectedPost.title}
                </span>
              </div>
            )}

            {renderContentNav(false)}
          </div>

          {/* Right: Nested Layer-2 LiquidButton Actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              {...bindActionButton(0)}
              onClick={onWeatherBgToggle}
              className={`${actionBaseClass} h-8 w-8 sm:h-9 sm:w-9 ${
                weatherBgEnabled
                  ? 'text-sky-600 dark:text-cyan-300'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
              title={
                weatherBgEnabled
                  ? '天气动态背景：已开启 (点击关闭)'
                  : '天气动态背景：已关闭 (点击开启)'
              }
              aria-label="切换天气动态背景"
            >
              <span
                ref={(el) => {
                  actionIconRefs.current[0] = el;
                }}
                className="flex items-center justify-center will-change-transform"
              >
                {weatherBgEnabled ? (
                  <CloudSun className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <CloudOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </span>
            </button>

            <button
              type="button"
              {...bindActionButton(1)}
              onClick={onImmersiveWeather}
              className={`${actionBaseClass} h-8 w-8 sm:h-9 sm:w-9 text-sky-600 dark:text-cyan-300`}
              title="沉浸式天气：隐藏标题栏和内容"
              aria-label="开启沉浸式天气"
            >
              <span
                ref={(el) => {
                  actionIconRefs.current[1] = el;
                }}
                className="flex items-center justify-center will-change-transform"
              >
                <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
            </button>

            <button
              type="button"
              {...bindActionButton(2)}
              onClick={onMusicToggle}
              aria-pressed={musicEnabled}
              className={`${actionBaseClass} h-8 w-8 sm:h-9 sm:w-9 ${
                musicEnabled
                  ? 'text-fuchsia-600 dark:text-fuchsia-300'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
              title={musicEnabled ? '关闭背景音乐' : '播放 8bit 背景音乐'}
              aria-label={musicEnabled ? '关闭背景音乐' : '播放背景音乐'}
            >
              <span
                ref={(el) => {
                  actionIconRefs.current[2] = el;
                }}
                className="flex items-center justify-center will-change-transform"
              >
                {musicEnabled ? (
                  <Music2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <Music className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </span>
            </button>

            <button
              type="button"
              {...bindActionButton(3)}
              onClick={onSoundToggle}
              className={`${actionBaseClass} h-8 w-8 sm:h-9 sm:w-9 ${
                soundEnabled
                  ? 'text-slate-700 dark:text-slate-200'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
              title={soundEnabled ? '音效已开启' : '音效已静音'}
              aria-label="切换音效"
            >
              <span
                ref={(el) => {
                  actionIconRefs.current[3] = el;
                }}
                className="flex items-center justify-center will-change-transform"
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </span>
            </button>

            <button
              type="button"
              data-custom-sound
              {...bindActionButton(4)}
              onClick={onThemeToggle}
              className={`${actionBaseClass} h-8 w-8 px-0 sm:h-9 sm:w-auto sm:px-3.5 text-xs font-mono font-semibold text-slate-900 dark:text-white [text-shadow:0_1px_6px_rgba(255,255,255,0.65)] dark:[text-shadow:0_1px_8px_rgba(2,6,23,0.75)]`}
              title={`主题模式：${
                themePreference === 'auto'
                  ? '自动'
                  : themePreference === 'dark'
                    ? '深色'
                    : '浅色'
              }（点击切换）`}
            >
              <span
                ref={(el) => {
                  actionIconRefs.current[4] = el;
                }}
                className="flex items-center gap-1.5 will-change-transform"
              >
                {themePreference === 'auto' ? (
                  <>
                    <Monitor className="w-3.5 h-3.5 text-sky-500 dark:text-cyan-300" />
                    <span className="hidden sm:inline">自动</span>
                  </>
                ) : themePreference === 'dark' ? (
                  <>
                    <Moon className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="hidden sm:inline">深色</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span className="hidden sm:inline">浅色</span>
                  </>
                )}
              </span>
            </button>
          </div>
        </div>

        <div className="relative z-10 w-full md:hidden">
          {renderContentNav(true)}
        </div>
      </div>
    </header>
  );
};
