import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Sparkles,
  SlidersHorizontal,
  RotateCcw,
  Zap,
  Check,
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
  subscribeWebGLGlassClarity,
  Vec4,
} from '../lib/liquid-glass/engine';
import { ScrollBackdropProxy } from '../lib/liquid-glass/scroll-proxy';
import {
  clamp,
  LiquidButtonSpring,
  LiquidTabSpring,
} from '../lib/liquid-glass/spring';
import {
  EFFECTS_MODE_META,
  type CardWebGLMode,
  type EffectsPreference,
  useEffectsQuality,
} from '../lib/effects-quality';
import { localizePost, useLocale } from '../lib/i18n';

const CONTENT_PAGES: { id: ContentPage; label: string; labelEn: string }[] = [
  { id: 'home', label: '首页', labelEn: 'Home' },
  { id: 'gallery', label: '画廊', labelEn: 'Gallery' },
  { id: 'friends', label: '友链', labelEn: 'Friends' },
  { id: 'about', label: '关于我', labelEn: 'About' },
];

const CANVAS_PAD_CSS = 44;
const ACTION_COUNT = 7;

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

  const {
    isMobile: isMobileEffects,
    preference: effectsPreference,
    tier: effectsTier,
    autoTier: effectsAutoTier,
    customConfig,
    mobileVisualConfig,
    capabilities: effectsCapabilities,
    setPreference: setEffectsPreference,
    updateCustomConfig,
    updateMobileVisualConfig,
    resetCustomConfig,
    resetMobileVisualConfig,
  } = useEffectsQuality();
  const enableNavbarWebGL = effectsCapabilities.webglNavbar;
  const [effectsMenuOpen, setEffectsMenuOpen] = useState(false);
  const [effectsMenuPos, setEffectsMenuPos] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const effectsMenuRef = useRef<HTMLDivElement | null>(null);
  const effectsPortalRef = useRef<HTMLDivElement | null>(null);

  const updateEffectsMenuPos = useCallback(() => {
    const anchor = effectsMenuRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const shellRect = shellRef.current?.getBoundingClientRect();
    const width = Math.min(316, window.innerWidth - 24);
    const left = Math.min(
      Math.max(rect.right - width, 12),
      Math.max(12, window.innerWidth - width - 12)
    );
    const top = (shellRect ? shellRect.bottom : rect.bottom) + 8;
    const maxHeight = Math.max(240, window.innerHeight - top - 16);
    setEffectsMenuPos({ left, top, width, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!effectsMenuOpen) return;
    updateEffectsMenuPos();
  }, [effectsMenuOpen, updateEffectsMenuPos]);

  useEffect(() => {
    if (!effectsMenuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (effectsMenuRef.current?.contains(target)) return;
      if (effectsPortalRef.current?.contains(target)) return;
      setEffectsMenuOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEffectsMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', updateEffectsMenuPos);
    window.addEventListener('scroll', updateEffectsMenuPos, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', updateEffectsMenuPos);
      window.removeEventListener('scroll', updateEffectsMenuPos, true);
    };
  }, [effectsMenuOpen, updateEffectsMenuPos]);

  const { locale, isEn, setLocale, toggleLocale, pick } = useLocale();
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
    isEn,
  });

  useEffect(() => {
    const resolvedDark =
      theme !== undefined
        ? theme === 'dark'
        : typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark');

    const localeChanged = stateRef.current.isEn !== isEn;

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
      isEn,
    };

    if (localeChanged) {
      engineRef.current?.invalidateTabLabels();
    }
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
    isEn,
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
    if (!enableNavbarWebGL) {
      setGlReady(false);
      wakeLoopRef.current = () => {};
      for (const iconEl of actionIconRefs.current) {
        if (iconEl) iconEl.style.transform = '';
      }
      return;
    }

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
    let lastRenderAt = 0;
    let lastWeatherUploadAt = 0;
    let scrollActiveUntil = 0;
    let lastCapturedScrollY = -1;
    let weatherCanvasEl: HTMLCanvasElement | null = null;
    let firstFrameRendered = false;

    const isMobileDevice =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;

    // Cache static computed styles (font size, border radii) so renderFrame never calls
    // getComputedStyle() 10+ times per frame (prevents forced reflows on iOS Safari).
    const styleCache = {
      dirty: true,
      rootFontSizePx: 16,
      outerRadius: 24,
      trackRadius: 22,
      tabFontFamily: 'ui-monospace, monospace',
      tabFontSizePx: 11,
      buttonRadii: new Array<number>(ACTION_COUNT).fill(18),
    };

    const refreshStyleCache = (
      shellEl: HTMLElement,
      shellH: number,
      navEl: HTMLElement | null
    ) => {
      styleCache.dirty = false;
      styleCache.rootFontSizePx =
        parseFloat(window.getComputedStyle(document.documentElement).fontSize) ||
        16;
      styleCache.outerRadius = Math.min(
        getBorderRadiusPx(shellEl, shellH * 0.5),
        shellH * 0.5
      );
      if (navEl) {
        const navH = navEl.clientHeight || 44;
        styleCache.trackRadius = Math.min(
          getBorderRadiusPx(navEl, navH * 0.5),
          navH * 0.5
        );
        const firstTabBtn = navEl.querySelector('button');
        const tabFontStyle = window.getComputedStyle(firstTabBtn ?? navEl);
        styleCache.tabFontFamily =
          tabFontStyle.fontFamily || 'ui-monospace, monospace';
        styleCache.tabFontSizePx = parseFloat(tabFontStyle.fontSize) || 11;
      }
      for (let i = 0; i < ACTION_COUNT; i++) {
        const btn = actionBtnRefs.current[i];
        if (!btn) continue;
        const bh = btn.clientHeight || 36;
        styleCache.buttonRadii[i] = Math.min(
          getBorderRadiusPx(btn, bh * 0.5),
          bh * 0.5
        );
      }
    };

    const renderFrame = (now: number) => {
      if (disposed || !engine || !shellRef.current) return;
      const st = stateRef.current;
      if (st.concealed || document.hidden) return;

      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // ---- Pure DOM READ phase (all getBoundingClientRect before any style writes) ----
      const shellRect = shellRef.current.getBoundingClientRect();
      if (shellRect.width < 16 || shellRect.height < 16) return;

      const visibleNav =
        st.viewMode !== 'terminal'
          ? getVisibleNav(desktopNavRef.current, mobileNavRef.current)
          : null;
      const navRect = visibleNav ? visibleNav.getBoundingClientRect() : null;

      const btnRects: (DOMRect | null)[] = new Array(ACTION_COUNT);
      for (let i = 0; i < ACTION_COUNT; i++) {
        const btn = actionBtnRefs.current[i];
        btnRects[i] = btn ? btn.getBoundingClientRect() : null;
      }

      if (styleCache.dirty) {
        refreshStyleCache(shellRef.current, shellRect.height, visibleNav);
      }

      // Cap mobile DPR at 1.75 (sharp on 3x Retina while ~2x less fill-rate than 2.5)
      const dpr = isMobileDevice
        ? Math.min(window.devicePixelRatio || 1, 1.75)
        : Math.min(window.devicePixelRatio || 1, 2.25);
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

      // Refresh scrolled <main> DOM strip proxy whenever scrollY moved or scrollDirty was raised.
      // Checking live window.scrollY catches momentum scroll frames even when iOS coalesces scroll events.
      const currentScrollY = window.scrollY;
      const scrollMoved =
        lastCapturedScrollY < 0 ||
        Math.abs(currentScrollY - lastCapturedScrollY) > 0.25;
      let scrollProxyUploaded = false;
      if (scrollDirtyRef.current || scrollMoved) {
        if (scrollMoved) {
          scrollActiveUntil = Math.max(scrollActiveUntil, now + 500);
        }
        scrollDirtyRef.current = false;
        lastCapturedScrollY = currentScrollY;
        const bandRect = new DOMRect(bandLeft, bandTop, bandWidth, bandHeight);
        proxy.capture(bandRect, st.isDark);
        scrollProxyUploaded = true;
      }

      // Throttle synchronous 2D->WebGL2 weather canvas upload on mobile (~10fps)
      const weatherMinInterval = isMobileDevice ? 100 : 33;
      const shouldUploadWeather =
        !firstFrameRendered || now - lastWeatherUploadAt >= weatherMinInterval;
      if (shouldUploadWeather && weatherCanvasEl) {
        lastWeatherUploadAt = now;
      }

      // Smooth specular angle toward cursor parallax target
      const la = lightAngleRef.current;
      la.current += (la.target - la.current) * Math.min(1, dt * 10);

      const isDark = st.isDark;
      const rootFontSizePx = styleCache.rootFontSizePx;

      // ---- Layer 1: Outer Navbar Capsule (Balanced Liquid Glass per SKILL.md LiquidBottomTabs) ----
      const isCompactBar = shellRect.width < 720 || shellRect.height > 72;
      const outerRadius = Math.min(
        styleCache.outerRadius,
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

      if (visibleNav && navRect) {
        const trackRectCss = {
          left: navRect.left - bandLeft,
          top: navRect.top - bandTop,
          width: navRect.width,
          height: navRect.height,
        };

        engine.syncTabLabels(
          {
            labels: CONTENT_PAGES.map((p) => (st.isEn ? p.labelEn : p.label)),
            trackRectCss,
            fontFamily: styleCache.tabFontFamily,
            fontSizePx: styleCache.tabFontSizePx,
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
          styleCache.trackRadius,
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

      // ---- Layer 2B: Nested Right-Side LiquidButtons (pure write + GPU params; rects pre-read above) ----
      const buttons: GlassDrawParams[] = [];
      for (let i = 0; i < ACTION_COUNT; i++) {
        const r = btnRects[i];
        if (!r || r.width < 8 || r.height < 8) continue;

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

        const radius = Math.min(styleCache.buttonRadii[i], r.height * 0.5);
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
        weatherDirty: shouldUploadWeather,
        scrollProxyCanvas: proxy.canvas,
        hasScrollProxy: proxy.hasContent,
        scrollProxyDirty: scrollProxyUploaded,
        outerBlurCss: isDark ? 4.5 : 4.2,
        outerGlass,
        tabs: tabsPayload,
        buttons,
        buttonBackdropBlurCss: 0,
      });

      lastRenderAt = now;
      if (!firstFrameRendered) {
        firstFrameRendered = true;
        setGlReady(true);
      }
    };

    const hasActiveInteraction = (now: number): boolean => {
      if (now < layoutBurstUntilRef.current) return true;
      if (now < scrollActiveUntil) return true;
      if (scrollDirtyRef.current) return true;
      if (
        lastCapturedScrollY >= 0 &&
        Math.abs(window.scrollY - lastCapturedScrollY) > 0.25
      ) {
        return true;
      }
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

    const needsNextFrame = (now: number): boolean => {
      if (disposed || document.hidden || stateRef.current.concealed) return false;
      if (prefersReducedMotion) return false;
      if (hasActiveInteraction(now)) return true;
      if (stateRef.current.weatherBgEnabled) return true;
      return false;
    };

    const tick = (now: number) => {
      rafId = 0;
      if (disposed) return;

      const active = hasActiveInteraction(now);
      // When completely idle (only slowly drifting weather behind the bar), throttle WebGL2
      // redraws to ~24fps on mobile and ~20fps on desktop to balance smoothness & thermals.
      // During active scroll/touch/drag, run at full refresh rate for silky refraction.
      const minInterval = active ? 0 : isMobileDevice ? 42 : 50;

      if (!firstFrameRendered || minInterval === 0 || now - lastRenderAt >= minInterval) {
        renderFrame(now);
      }
      if (needsNextFrame(now)) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const wakeLoop = () => {
      if (disposed) return;
      const now = performance.now();
      // If loop was idling in low-FPS weather mode, reset timers so first touch/scroll frame is instant
      if (now - lastTime > 36) {
        lastTime = now;
      }
      lastRenderAt = 0;
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };
    wakeLoopRef.current = wakeLoop;

    // Observe shell resize, scroll, pointer parallax, fonts & visibility
    const ro = new ResizeObserver(() => {
      styleCache.dirty = true;
      scrollDirtyRef.current = true;
      engine?.invalidateTabLabels();
      wakeLoop();
    });
    ro.observe(shell);
    if (desktopNavRef.current) ro.observe(desktopNavRef.current);
    if (mobileNavRef.current) ro.observe(mobileNavRef.current);

    const onScroll = () => {
      scrollActiveUntil = performance.now() + 500;
      scrollDirtyRef.current = true;
      wakeLoop();
    };

    const onTouchActivity = () => {
      scrollActiveUntil = performance.now() + 500;
      wakeLoop();
    };

    let lastResizeWidth = window.innerWidth;
    const onResize = () => {
      const nextWidth = window.innerWidth;
      // On iPhone Safari, collapsing/expanding the bottom address bar during scroll
      // fires a height-only resize. Skip style reflows & Tab texture rebuilds when width is unchanged.
      if (nextWidth !== lastResizeWidth) {
        lastResizeWidth = nextWidth;
        styleCache.dirty = true;
        engine?.invalidateTabLabels();
      }
      scrollDirtyRef.current = true;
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

    const onMediaLoad = (e: Event) => {
      if (e.target instanceof HTMLImageElement && window.scrollY > 1) {
        scrollDirtyRef.current = true;
        wakeLoop();
      }
    };

    proxy.setOnAssetReady(() => {
      scrollDirtyRef.current = true;
      wakeLoop();
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('touchstart', onTouchActivity, { passive: true });
    window.addEventListener('touchmove', onTouchActivity, { passive: true });
    window.addEventListener('touchend', onTouchActivity, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointermove', onPointerMoveWindow, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('load', onMediaLoad, true);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    const unsubClarity = subscribeWebGLGlassClarity(() => {
      scrollDirtyRef.current = true;
      wakeLoop();
    });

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
      unsubClarity();
      proxy.dispose();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', onTouchActivity);
      window.removeEventListener('touchmove', onTouchActivity);
      window.removeEventListener('touchend', onTouchActivity);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMoveWindow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('load', onMediaLoad, true);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      engine?.dispose();
      engineRef.current = null;
      scrollProxyRef.current = null;
    };
  }, [enableNavbarWebGL]);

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
        aria-label={pick('主导航', 'Main navigation')}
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
              {isEn ? page.labelEn : page.label}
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
    <>
      <header
        className={`${
          viewMode !== 'terminal'
            ? 'fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] sm:top-4'
            : 'relative mt-3 sm:mt-4'
        } shrink-0 z-40 px-3 sm:px-6 lg:px-8 max-w-6xl w-full mx-auto transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          concealed
            ? '-translate-y-[190%] opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
      <div
        ref={shellRef}
        className={`relative flex flex-col gap-2 sm:gap-2.5 rounded-2xl md:rounded-full px-3 py-2 sm:px-4 sm:py-2.5 ${
          glReady ? 'navbar-gl-shell' : 'liquid-glass-strong'
        }`}
      >
        {/* WebGL2 Liquid Glass Canvas (extended 44px on each side so analytical outer shadow is never clipped) */}
        {enableNavbarWebGL && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-[44px] z-0 h-[calc(100%+88px)] w-[calc(100%+88px)] transition-opacity duration-200 ${
              glReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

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
              <PixelLogoMark className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 drop-shadow-[0_2px_8px_rgba(56,189,248,0.28)] group-hover:scale-105 transition-transform" />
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
                  {localizePost(selectedPost, locale).title}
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
                  ? pick('天气动态背景：已开启 (点击关闭)', 'Weather Background: On (click to disable)')
                  : pick('天气动态背景：已关闭 (点击开启)', 'Weather Background: Off (click to enable)')
              }
              aria-label={pick('切换天气动态背景', 'Toggle weather background')}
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
              title={pick('沉浸式天气：隐藏标题栏和内容', 'Immersive Weather: hide navbar and content')}
              aria-label={pick('开启沉浸式天气', 'Enter immersive weather mode')}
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
              title={musicEnabled ? pick('关闭背景音乐', 'Stop background music') : pick('播放 8bit 背景音乐', 'Play 8-bit background music')}
              aria-label={musicEnabled ? pick('关闭背景音乐', 'Stop background music') : pick('播放背景音乐', 'Play background music')}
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
              title={soundEnabled ? pick('音效已开启', 'Sound effects: On') : pick('音效已静音', 'Sound effects: Muted')}
              aria-label={pick('切换音效', 'Toggle sound effects')}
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

            <div ref={effectsMenuRef} className="relative">
              <button
                type="button"
                {...bindActionButton(5)}
                onClick={() => setEffectsMenuOpen((prev) => !prev)}
                aria-expanded={effectsMenuOpen}
                aria-haspopup="menu"
                className={`${actionBaseClass} h-8 w-8 sm:h-9 sm:w-9 ${
                  isMobileEffects
                    ? 'text-sky-600 dark:text-cyan-300'
                    : effectsTier === 'high'
                      ? 'text-sky-600 dark:text-cyan-300'
                      : effectsTier === 'custom'
                        ? 'text-violet-600 dark:text-violet-300'
                        : 'text-emerald-600 dark:text-emerald-300'
                }`}
                title={
                  isMobileEffects
                    ? pick('移动端视觉设置（通透度 / 模糊 / 透明度）', 'Mobile Visual Settings (Clarity / Blur / Opacity)')
                    : pick(
                        `特效档位：${
                          effectsPreference === 'auto'
                            ? `自动（${EFFECTS_MODE_META[effectsTier].shortLabel}）`
                            : EFFECTS_MODE_META[effectsTier].label
                        }`,
                        `Effects Quality: ${
                          effectsPreference === 'auto'
                            ? `Auto (${effectsTier.toUpperCase()})`
                            : effectsTier.toUpperCase()
                        }`
                      )
                }
                aria-label={pick('切换页面特效档位', 'Effects quality settings')}
              >
                <span
                  ref={(el) => {
                    actionIconRefs.current[5] = el;
                  }}
                  className="flex items-center justify-center will-change-transform"
                >
                  {isMobileEffects ? (
                    <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : effectsTier === 'high' ? (
                    <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : effectsTier === 'custom' ? (
                    <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : (
                    <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  )}
                </span>
              </button>

              {effectsMenuOpen &&
                effectsMenuPos &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    ref={effectsPortalRef}
                    role="menu"
                    aria-label="页面特效档位"
                    style={{
                      left: effectsMenuPos.left,
                      top: effectsMenuPos.top,
                      width: effectsMenuPos.width,
                      maxHeight: effectsMenuPos.maxHeight,
                    }}
                    className="fixed z-[95] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200/85 dark:border-white/15 bg-white/95 dark:bg-slate-900/95 p-2.5 shadow-2xl backdrop-blur-md space-y-1.5"
                  >
                    {/* Language switcher (always accessible on mobile & desktop) */}
                    <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5 border-b border-slate-200/70 dark:border-white/10">
                      <span className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
                        {pick('语言', 'Language')}
                      </span>
                      <div className="inline-flex rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-100/80 dark:bg-slate-950/60 p-0.5 text-[10px] font-mono">
                        <button
                          type="button"
                          onClick={() => setLocale('zh')}
                          className={`px-2 py-0.5 rounded-md transition-colors ${
                            locale === 'zh'
                              ? 'bg-sky-500 text-white font-semibold shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          中文
                        </button>
                        <button
                          type="button"
                          onClick={() => setLocale('en')}
                          className={`px-2 py-0.5 rounded-md transition-colors ${
                            locale === 'en'
                              ? 'bg-sky-500 text-white font-semibold shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          EN
                        </button>
                      </div>
                    </div>

                    {isMobileEffects ? (
                      <>
                        <div className="flex items-center justify-between px-1.5 py-1 border-b border-slate-200/70 dark:border-white/10">
                          <span className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
                            {pick('移动端视觉设置', 'Mobile Visuals')}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                              {pick('极速 · 导航栏玻璃', 'Fast · Navbar Glass')}
                            </span>
                            <button
                              type="button"
                              onClick={resetMobileVisualConfig}
                              className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-mono text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 transition-colors"
                              title={pick('恢复移动端默认视觉设置', 'Reset mobile visual defaults')}
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              <span>{pick('重置', 'Reset')}</span>
                            </button>
                          </div>
                        </div>

                        <p className="px-1.5 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {pick(
                            '移动端默认极速模式，仅保留导航栏 WebGL2 液态玻璃，已禁用卡片/控件 WebGL 与 SVG 滤镜以保障流畅不发热。',
                            'Fast mode on mobile keeps only the Navbar WebGL2 Liquid Glass while disabling heavy card WebGL & SVG filters for smooth thermals.'
                          )}
                        </p>

                        <div className="rounded-xl border border-sky-400/20 bg-slate-50/80 dark:bg-slate-950/60 p-2.5 space-y-3">
                          {/* Mobile Slider 1: WebGL2 Navbar Clarity */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                  {pick('导航栏 WebGL2 通透度', 'Navbar WebGL2 Clarity')}
                                </div>
                                <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                  {pick('调节顶栏液态玻璃雾面透明度与清澈感', 'Adjust frost clarity of topbar liquid glass')}
                                </div>
                              </div>
                              <span className="shrink-0 rounded-md bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 dark:text-cyan-300">
                                {mobileVisualConfig.webglGlassClarity}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              aria-label={pick('WebGL2 玻璃通透度', 'WebGL2 glass clarity')}
                              value={mobileVisualConfig.webglGlassClarity}
                              onChange={(e) =>
                                updateMobileVisualConfig({
                                  webglGlassClarity: Number(e.target.value),
                                })
                              }
                              className="effects-range-slider w-full"
                            />
                            <div className="flex items-center justify-between font-mono text-[9px] text-slate-400 dark:text-slate-500">
                              <span>{pick('磨砂厚实', 'Frosted')}</span>
                              <span>{pick('默认 50%', 'Default 50%')}</span>
                              <span>{pick('清澈水晶', 'Crystal')}</span>
                            </div>
                          </div>

                          {/* Mobile Slider 2: Glass Backdrop Blur */}
                          <div className="space-y-1.5 pt-2 border-t border-slate-200/60 dark:border-white/10">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                  {pick('玻璃背景模糊度', 'Glass Backdrop Blur')}
                                </div>
                                <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                  {pick('卡片与弹窗磨砂半径（默认关闭最省电）', 'Card & modal blur radius (Off saves battery)')}
                                </div>
                              </div>
                              <span className="shrink-0 rounded-md bg-violet-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                                {mobileVisualConfig.backdropBlurPx === 0
                                  ? pick('关闭', 'Off')
                                  : `${mobileVisualConfig.backdropBlurPx}px`}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={24}
                              step={1}
                              aria-label={pick('玻璃背景模糊度', 'Glass backdrop blur')}
                              value={mobileVisualConfig.backdropBlurPx}
                              onChange={(e) =>
                                updateMobileVisualConfig({
                                  backdropBlurPx: Number(e.target.value),
                                })
                              }
                              className="effects-range-slider w-full"
                            />
                            <div className="flex items-center justify-between font-mono text-[9px] text-slate-400 dark:text-slate-500">
                              <span>{pick('关闭 0px', 'Off 0px')}</span>
                              <span>12px</span>
                              <span>24px</span>
                            </div>
                          </div>

                          {/* Mobile Slider 3: Glass Background Transparency */}
                          <div className="space-y-1.5 pt-2 border-t border-slate-200/60 dark:border-white/10">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                  {pick('玻璃背景透明度', 'Glass Transparency')}
                                </div>
                                <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                  {pick('调节卡片与弹窗玻璃底色的透明程度', 'Adjust transparency of card & modal glass fill')}
                                </div>
                              </div>
                              <span className="shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                {mobileVisualConfig.glassBgTransparency}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              aria-label={pick('玻璃背景透明度', 'Glass background transparency')}
                              value={mobileVisualConfig.glassBgTransparency}
                              onChange={(e) =>
                                updateMobileVisualConfig({
                                  glassBgTransparency: Number(e.target.value),
                                })
                              }
                              className="effects-range-slider w-full"
                            />
                            <div className="flex items-center justify-between font-mono text-[9px] text-slate-400 dark:text-slate-500">
                              <span>{pick('不透明 0%', 'Opaque 0%')}</span>
                              <span>{pick('默认 9%', 'Default 9%')}</span>
                              <span>{pick('全透明 100%', 'Clear 100%')}</span>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                    <div className="flex items-center justify-between px-2 py-1 border-b border-slate-200/70 dark:border-white/10">
                      <span className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
                        {pick('液态玻璃特效档位', 'Effects Quality')}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                          effectsTier === 'custom'
                            ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300'
                            : effectsTier === 'low'
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              : 'bg-sky-500/12 text-sky-700 dark:text-cyan-300'
                        }`}
                      >
                        {pick(
                          `当前：${EFFECTS_MODE_META[effectsTier].shortLabel}`,
                          `Active: ${effectsTier.toUpperCase()}`
                        )}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {(
                        [
                          {
                            id: 'auto' as EffectsPreference,
                            label: pick(
                              `自动（${EFFECTS_MODE_META[effectsAutoTier].shortLabel}）`,
                              `Auto (${effectsAutoTier === 'high' ? 'Ultra' : 'Fast'})`
                            ),
                            desc: pick(
                              '按设备性能自动开关 WebGL/SVG 特效，移动端默认极速',
                              'Auto-adapts WebGL/SVG effects by device; Fast on mobile'
                            ),
                          },
                          {
                            id: 'high' as EffectsPreference,
                            label: pick(EFFECTS_MODE_META.high.label, 'Ultra Quality'),
                            desc: pick(
                              EFFECTS_MODE_META.high.description,
                              'Full WebGL2 refraction, optical light curtains & shockwaves'
                            ),
                          },
                          {
                            id: 'low' as EffectsPreference,
                            label: pick(EFFECTS_MODE_META.low.label, 'Fast Mode'),
                            desc: pick(
                              EFFECTS_MODE_META.low.description,
                              'Lightweight CSS glass for lower-power devices'
                            ),
                          },
                          {
                            id: 'custom' as EffectsPreference,
                            label: pick(EFFECTS_MODE_META.custom.label, 'Custom'),
                            desc: pick(
                              EFFECTS_MODE_META.custom.description,
                              'Fine-tune WebGL, blur radius & glass transparency'
                            ),
                          },
                        ] as const
                      ).map((item) => {
                        const selected = effectsPreference === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            onClick={() => {
                              setEffectsPreference(item.id);
                              if (item.id !== 'custom') {
                                setEffectsMenuOpen(false);
                              }
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-xl transition-colors ${
                              selected
                                ? item.id === 'custom'
                                  ? 'bg-violet-500/12 dark:bg-violet-400/15 text-violet-700 dark:text-violet-200'
                                  : 'bg-sky-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-200'
                                : 'hover:bg-slate-100/80 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                              <span>{item.label}</span>
                              {selected && (
                                <Check
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    item.id === 'custom'
                                      ? 'text-violet-600 dark:text-violet-300'
                                      : 'text-sky-600 dark:text-cyan-300'
                                  }`}
                                />
                              )}
                            </div>
                            <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                              {item.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {effectsPreference === 'custom' && (
                      <div className="mt-1.5 rounded-xl border border-violet-400/25 bg-slate-50/80 dark:bg-slate-950/60 p-2.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-mono font-bold tracking-wide text-violet-700 dark:text-violet-300">
                            {pick('细粒度特效配置', 'CUSTOM CONTROLS')}
                          </span>
                          <button
                            type="button"
                            onClick={resetCustomConfig}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-mono text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 transition-colors"
                            title={pick('恢复自定义默认配置', 'Reset custom defaults')}
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>{pick('重置', 'Reset')}</span>
                          </button>
                        </div>

                        {/* 1. 导航栏液态玻璃 WebGL2 */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                              {pick('导航栏 WebGL2 折射', 'Navbar WebGL2 Refraction')}
                            </div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">
                              {pick('顶栏色散与滚动背景实时采样', 'Topbar dispersion & live scroll backdrop')}
                            </div>
                          </div>
                          <div className="inline-flex shrink-0 rounded-lg bg-slate-200/75 dark:bg-white/10 p-0.5 text-[10px] font-mono">
                            {(
                              [
                                { val: false, label: pick('关', 'Off') },
                                { val: true, label: pick('开', 'On') },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={String(opt.val)}
                                type="button"
                                onClick={() =>
                                  updateCustomConfig({ webglNavbar: opt.val })
                                }
                                className={`px-2 py-0.5 rounded-md transition-colors ${
                                  customConfig.webglNavbar === opt.val
                                    ? 'bg-white dark:bg-sky-500/30 text-sky-700 dark:text-cyan-200 font-semibold shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 2. 控件共享 WebGL2 */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                              {pick('控件 WebGL2 液态玻璃', 'Controls WebGL2 Glass')}
                            </div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">
                              {pick('关闭后回退轻量 CSS 液态胶囊', 'Falls back to lightweight CSS pills when off')}
                            </div>
                          </div>
                          <div className="inline-flex shrink-0 rounded-lg bg-slate-200/75 dark:bg-white/10 p-0.5 text-[10px] font-mono">
                            {(
                              [
                                { val: false, label: pick('关', 'Off') },
                                { val: true, label: pick('开', 'On') },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={String(opt.val)}
                                type="button"
                                onClick={() =>
                                  updateCustomConfig({ webglControls: opt.val })
                                }
                                className={`px-2 py-0.5 rounded-md transition-colors ${
                                  customConfig.webglControls === opt.val
                                    ? 'bg-white dark:bg-sky-500/30 text-sky-700 dark:text-cyan-200 font-semibold shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 3. 卡片 & 弹窗光学玻璃级别 */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                              {pick('卡片 / 弹窗光幕 WebGL', 'Card & Modal Optical WebGL')}
                            </div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">
                              {pick('焦散边光与推进光幕帧率上限', 'Caustic rim & light curtain FPS cap')}
                            </div>
                          </div>
                          <div className="inline-flex shrink-0 rounded-lg bg-slate-200/75 dark:bg-white/10 p-0.5 text-[10px] font-mono">
                            {(
                              [
                                { val: 'off' as CardWebGLMode, label: pick('关', 'Off') },
                                { val: '30fps' as CardWebGLMode, label: '30' },
                                { val: '60fps' as CardWebGLMode, label: '60' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() =>
                                  updateCustomConfig({ cardWebGL: opt.val })
                                }
                                className={`px-2 py-0.5 rounded-md transition-colors ${
                                  customConfig.cardWebGL === opt.val
                                    ? 'bg-white dark:bg-sky-500/30 text-sky-700 dark:text-cyan-200 font-semibold shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 4. SVG 液态折射滤镜 */}
                        <div
                          className={`flex items-center justify-between gap-2 transition-opacity ${
                            customConfig.cardWebGL === 'off'
                              ? 'opacity-45'
                              : 'opacity-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                              {pick('SVG 光学折射滤镜', 'SVG Refraction Filter')}
                            </div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">
                              {customConfig.cardWebGL === 'off'
                                ? pick('需先开启卡片光幕 WebGL', 'Requires Card Optical WebGL')
                                : pick('展开时的液态透镜扭曲（较吃性能）', 'Liquid lens warp on reveal (GPU intensive)')}
                            </div>
                          </div>
                          <div className="inline-flex shrink-0 rounded-lg bg-slate-200/75 dark:bg-white/10 p-0.5 text-[10px] font-mono">
                            {(
                              [
                                { val: false, label: pick('关', 'Off') },
                                { val: true, label: pick('开', 'On') },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={String(opt.val)}
                                type="button"
                                disabled={customConfig.cardWebGL === 'off'}
                                onClick={() =>
                                  updateCustomConfig({
                                    cardSvgRefraction: opt.val,
                                  })
                                }
                                className={`px-2 py-0.5 rounded-md transition-colors disabled:cursor-not-allowed ${
                                  customConfig.cardSvgRefraction === opt.val &&
                                  customConfig.cardWebGL !== 'off'
                                    ? 'bg-white dark:bg-sky-500/30 text-sky-700 dark:text-cyan-200 font-semibold shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 5. 卡片点击水波纹 */}
                        <div
                          className={`flex items-center justify-between gap-2 transition-opacity ${
                            customConfig.cardWebGL === 'off'
                              ? 'opacity-45'
                              : 'opacity-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                              {pick('卡片点击水波纹', 'Card Click Shockwave')}
                            </div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400">
                              {customConfig.cardWebGL === 'off'
                                ? pick('需先开启卡片光幕 WebGL', 'Requires Card Optical WebGL')
                                : pick('点击液态表面时的涟漪与四壁回弹', 'Ripple & wall rebound on click')}
                            </div>
                          </div>
                          <div className="inline-flex shrink-0 rounded-lg bg-slate-200/75 dark:bg-white/10 p-0.5 text-[10px] font-mono">
                            {(
                              [
                                { val: false, label: pick('关', 'Off') },
                                { val: true, label: pick('开', 'On') },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={String(opt.val)}
                                type="button"
                                disabled={customConfig.cardWebGL === 'off'}
                                onClick={() =>
                                  updateCustomConfig({ cardShockwave: opt.val })
                                }
                                className={`px-2 py-0.5 rounded-md transition-colors disabled:cursor-not-allowed ${
                                  customConfig.cardShockwave === opt.val &&
                                  customConfig.cardWebGL !== 'off'
                                    ? 'bg-white dark:bg-sky-500/30 text-sky-700 dark:text-cyan-200 font-semibold shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 6. WebGL2 液态玻璃通透度（滑条） */}
                        <div
                          className={`space-y-1.5 pt-1 border-t border-slate-200/60 dark:border-white/10 transition-opacity ${
                            !customConfig.webglNavbar &&
                            !customConfig.webglControls
                              ? 'opacity-45'
                              : 'opacity-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                {pick('WebGL2 玻璃通透度', 'WebGL2 Glass Clarity')}
                              </div>
                              <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                {!customConfig.webglNavbar &&
                                !customConfig.webglControls
                                  ? pick('需先开启导航栏或控件 WebGL2', 'Requires Navbar or Controls WebGL2')
                                  : pick('调节液态玻璃雾面透明度与清澈感', 'Adjust frost clarity of liquid glass')}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 dark:text-cyan-300">
                              {customConfig.webglGlassClarity}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            disabled={
                              !customConfig.webglNavbar &&
                              !customConfig.webglControls
                            }
                            aria-label={pick('WebGL2 玻璃通透度', 'WebGL2 glass clarity')}
                            value={customConfig.webglGlassClarity}
                            onChange={(e) =>
                              updateCustomConfig({
                                webglGlassClarity: Number(e.target.value),
                              })
                            }
                            className="effects-range-slider w-full"
                          />
                          <div className="flex items-center justify-between font-mono text-[9px] text-slate-400 dark:text-slate-500">
                            <span>{pick('磨砂厚实', 'Frosted')}</span>
                            <span>{pick('默认 50%', 'Default 50%')}</span>
                            <span>{pick('清澈水晶', 'Crystal')}</span>
                          </div>
                        </div>

                        {/* 7. 玻璃背景模糊度（滑条） */}
                        <div className="space-y-1.5 pt-1 border-t border-slate-200/60 dark:border-white/10">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                {pick('玻璃背景模糊度', 'Glass Backdrop Blur')}
                              </div>
                              <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                {pick('背景实时磨砂半径（0px 即关闭）', 'Live backdrop blur radius (0px = Off)')}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md bg-violet-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                              {customConfig.backdropBlurPx === 0
                                ? pick('关闭', 'Off')
                                : `${customConfig.backdropBlurPx}px`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={24}
                            step={1}
                            aria-label={pick('玻璃背景模糊度', 'Glass backdrop blur')}
                            value={customConfig.backdropBlurPx}
                            onChange={(e) =>
                              updateCustomConfig({
                                backdropBlurPx: Number(e.target.value),
                              })
                            }
                            className="effects-range-slider w-full"
                          />
                          <div className="flex items-center justify-between font-mono text-[9px] text-slate-400 dark:text-slate-500">
                            <span>{pick('关闭 0px', 'Off 0px')}</span>
                            <span>12px</span>
                            <span>24px</span>
                          </div>
                        </div>

                        {/* 8. 玻璃背景透明度（滑条） */}
                        <div className="space-y-1.5 pt-1 border-t border-slate-200/60 dark:border-white/10">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                {pick('玻璃背景透明度', 'Glass Transparency')}
                              </div>
                              <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                {pick('调节卡片与弹窗玻璃底色的透明程度', 'Adjust transparency of card & modal glass fill')}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              {customConfig.glassBgTransparency}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            aria-label={pick('玻璃背景透明度', 'Glass background transparency')}
                            value={customConfig.glassBgTransparency}
                            onChange={(e) =>
                              updateCustomConfig({
                                glassBgTransparency: Number(e.target.value),
                              })
                            }
                            className="effects-range-slider w-full"
                          />
                          <div className="flex items-center justify-between font-mono text-[9px] text-slate-400 dark:text-slate-500">
                            <span>{pick('不透明 0%', 'Opaque 0%')}</span>
                            <span>{pick('默认 30%', 'Default 30%')}</span>
                            <span>{pick('全透明 100%', 'Clear 100%')}</span>
                          </div>
                        </div>
                      </div>
                    )}
                      </>
                    )}
                  </div>,
                  document.body
                )}
            </div>

            <button
              type="button"
              data-custom-sound
              {...bindActionButton(6)}
              onClick={toggleLocale}
              className={`${actionBaseClass} hidden sm:flex h-9 px-2.5 text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 [text-shadow:0_1px_6px_rgba(255,255,255,0.65)] dark:[text-shadow:0_1px_8px_rgba(2,6,23,0.75)]`}
              title={pick('切换为英文 (Switch to English)', '切换为中文 (Switch to Chinese)')}
              aria-label={pick('切换语言为英文', 'Switch language to Chinese')}
            >
              <span
                ref={(el) => {
                  actionIconRefs.current[6] = el;
                }}
                className="flex items-center justify-center will-change-transform leading-none"
              >
                {isEn ? '中' : 'EN'}
              </span>
            </button>

            <button
              type="button"
              data-custom-sound
              {...bindActionButton(4)}
              onClick={onThemeToggle}
              className={`${actionBaseClass} h-8 w-8 px-0 sm:h-9 sm:w-auto sm:px-3.5 text-xs font-mono font-semibold text-slate-900 dark:text-white [text-shadow:0_1px_6px_rgba(255,255,255,0.65)] dark:[text-shadow:0_1px_8px_rgba(2,6,23,0.75)]`}
              title={pick(
                `主题模式：${
                  themePreference === 'auto'
                    ? '自动'
                    : themePreference === 'dark'
                      ? '深色'
                      : '浅色'
                }（点击切换）`,
                `Theme: ${
                  themePreference === 'auto'
                    ? 'Auto'
                    : themePreference === 'dark'
                      ? 'Dark'
                      : 'Light'
                } (click to switch)`
              )}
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
                    <span className="hidden sm:inline">{pick('自动', 'Auto')}</span>
                  </>
                ) : themePreference === 'dark' ? (
                  <>
                    <Moon className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="hidden sm:inline">{pick('深色', 'Dark')}</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span className="hidden sm:inline">{pick('浅色', 'Light')}</span>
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
      {viewMode !== 'terminal' && (
        <div
          aria-hidden="true"
          className="shrink-0 pointer-events-none h-[calc(112px+max(0.75rem,env(safe-area-inset-top)))] sm:h-[136px] md:h-[88px]"
        />
      )}
    </>
  );
};
