import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { GlassDrawParams, TabSlotIconSpec, Vec4 } from '../lib/liquid-glass/engine';
import {
  getSharedLiquidGlass,
  type SharedGlassClient,
} from '../lib/liquid-glass/shared-renderer';
import {
  clamp,
  DampedSpring,
  LiquidButtonSpring,
} from '../lib/liquid-glass/spring';
import { useEffectsQuality } from '../lib/effects-quality';

export type LiquidAccent =
  | 'neutral'
  | 'sky'
  | 'emerald'
  | 'fuchsia'
  | 'amber'
  | 'rose'
  | 'violet';

const ACCENT_RGB: Record<LiquidAccent, [number, number, number]> = {
  neutral: [0.3, 0.56, 0.85],
  sky: [0.055, 0.65, 0.91],
  emerald: [0.06, 0.72, 0.5],
  fuchsia: [0.85, 0.27, 0.94],
  amber: [0.96, 0.62, 0.04],
  rose: [0.96, 0.25, 0.37],
  violet: [0.55, 0.36, 0.96],
};

const ACCENT_TAB_COLORS: Record<
  LiquidAccent,
  { light: string; lightTop: string; dark: string; darkGlow: string; svgActive: string }
> = {
  neutral: {
    light: '#0284c7',
    lightTop: '#0369a1',
    dark: '#e0f2fe',
    darkGlow: 'rgba(56, 189, 248, 0.92)',
    svgActive: '[&_svg]:text-sky-700 dark:[&_svg]:text-cyan-200',
  },
  sky: {
    light: '#0284c7',
    lightTop: '#0369a1',
    dark: '#e0f2fe',
    darkGlow: 'rgba(56, 189, 248, 0.92)',
    svgActive: '[&_svg]:text-sky-700 dark:[&_svg]:text-cyan-200',
  },
  emerald: {
    light: '#059669',
    lightTop: '#047857',
    dark: '#d1fae5',
    darkGlow: 'rgba(16, 185, 129, 0.9)',
    svgActive: '[&_svg]:text-emerald-700 dark:[&_svg]:text-emerald-300',
  },
  fuchsia: {
    light: '#c026d3',
    lightTop: '#a21caf',
    dark: '#fae8ff',
    darkGlow: 'rgba(232, 121, 249, 0.9)',
    svgActive: '[&_svg]:text-fuchsia-700 dark:[&_svg]:text-fuchsia-300',
  },
  amber: {
    light: '#d97706',
    lightTop: '#b45309',
    dark: '#fef3c7',
    darkGlow: 'rgba(251, 191, 36, 0.9)',
    svgActive: '[&_svg]:text-amber-700 dark:[&_svg]:text-amber-300',
  },
  rose: {
    light: '#e11d48',
    lightTop: '#be123c',
    dark: '#ffe4e6',
    darkGlow: 'rgba(251, 113, 133, 0.9)',
    svgActive: '[&_svg]:text-rose-700 dark:[&_svg]:text-rose-300',
  },
  violet: {
    light: '#7c3aed',
    lightTop: '#6d28d9',
    dark: '#ede9fe',
    darkGlow: 'rgba(167, 139, 250, 0.9)',
    svgActive: '[&_svg]:text-violet-700 dark:[&_svg]:text-violet-300',
  },
};

function measureButtonVisibleText(
  btn: HTMLElement,
  trackLeft: number
): { text: string; centerX: number } {
  const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
  let text = '';
  let minX = Infinity;
  let maxX = -Infinity;
  const range = document.createRange();
  let node: Node | null = walker.nextNode();
  while (node) {
    const val = node.nodeValue?.trim() ?? '';
    if (val) {
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0.5 && rect.height > 0.5) {
        text = text ? `${text} ${val}` : val;
        if (rect.left < minX) minX = rect.left;
        if (rect.right > maxX) maxX = rect.right;
      }
    }
    node = walker.nextNode();
  }
  if (!text || !Number.isFinite(minX)) {
    const br = btn.getBoundingClientRect();
    return { text: '', centerX: br.left - trackLeft + br.width * 0.5 };
  }
  return { text, centerX: (minX + maxX) * 0.5 - trackLeft };
}

const PAD_CSS = 22;

function getRadiusPx(el: HTMLElement, fallback: number): number {
  const raw = parseFloat(window.getComputedStyle(el).borderTopLeftRadius);
  return Number.isFinite(raw) ? raw : fallback;
}

function isInViewport(r: DOMRect, vw: number, vh: number): boolean {
  return r.width > 4 && r.height > 4 && r.bottom > -40 && r.top < vh + 40 && r.right > -40 && r.left < vw + 40;
}

export interface LiquidGlassButtonBaseProps {
  accent?: LiquidAccent;
  /** Highlighted / selected pill state (stronger W3C Hue crystal tint) */
  active?: boolean;
  /** Capture & refract real scrolling <main> content behind floating/sticky buttons */
  refractPage?: boolean;
  /** Optional blur sigma in CSS px (default 0.9 for crystal-clear liquid glass) */
  blurCss?: number;
  /** Optional ref to underlying element (e.g. for FlyingBackButton originRef) */
  elementRef?: React.Ref<HTMLElement>;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

export type LiquidGlassButtonProps =
  | (LiquidGlassButtonBaseProps & { as?: 'button' } & Omit<
        React.ButtonHTMLAttributes<HTMLButtonElement>,
        'className' | 'children'
      >)
  | (LiquidGlassButtonBaseProps & { as: 'a' } & Omit<
        React.AnchorHTMLAttributes<HTMLAnchorElement>,
        'className' | 'children'
      >);

/**
 * Canonical WebGL2 Liquid Glass button / link pill backed by the singleton
 * offscreen WebGL2 renderer (zero WebGL context limit risk, native DOM stacking).
 */
export const LiquidGlassButton: React.FC<LiquidGlassButtonProps> = (props) => {
  const {
    accent = 'neutral',
    active = false,
    refractPage = false,
    blurCss = 0.9,
    elementRef,
    className = '',
    contentClassName = '',
    children,
    ...rest
  } = props;

  const isAnchor = props.as === 'a';
  const { capabilities } = useEffectsQuality();
  const enableWebGL = capabilities.webglControls;
  const hostRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const contentRef = useRef<HTMLSpanElement | null>(null);
  const springRef = useRef(new LiquidButtonSpring());
  const readyRef = useRef(false);
  const [glReady, setGlReady] = useState(false);

  const optsRef = useRef({ accent, active, refractPage, blurCss });
  useEffect(() => {
    optsRef.current = { accent, active, refractPage, blurCss };
    if (enableWebGL) {
      getSharedLiquidGlass().markDirty();
    }
  }, [accent, active, refractPage, blurCss, enableWebGL]);

  const setMergedRef = useCallback(
    (node: HTMLElement | null) => {
      hostRef.current = node;
      if (!elementRef) return;
      if (typeof elementRef === 'function') elementRef(node);
      else (elementRef as React.MutableRefObject<HTMLElement | null>).current = node;
    },
    [elementRef]
  );

  useEffect(() => {
    if (!enableWebGL) {
      readyRef.current = false;
      setGlReady(false);
      if (contentRef.current) contentRef.current.style.transform = '';
      return;
    }

    const manager = getSharedLiquidGlass();
    const client: SharedGlassClient = {
      isActive: () => {
        const el = hostRef.current;
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return isInViewport(r, window.innerWidth, window.innerHeight);
      },
      needsHighFps: () => !springRef.current.isSettled(),
      getTargetCanvas: () => canvasRef.current,
      onReadyChange: (ready) => {
        if (readyRef.current !== ready) {
          readyRef.current = ready;
          setGlReady(ready);
        }
      },
      renderInto: (engine, ctx) => {
        const el = hostRef.current;
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (!isInViewport(r, ctx.viewportW, ctx.viewportH)) return false;

        const spring = springRef.current;
        const phys = ctx.prefersReducedMotion
          ? { pressProgress: 0, hoverProgress: 0, scaleX: 1, scaleY: 1 }
          : spring.step(ctx.dt);

        if (contentRef.current) {
          contentRef.current.style.transform =
            Math.abs(phys.scaleX - 1) > 0.001 || Math.abs(phys.scaleY - 1) > 0.001
              ? `scale(${phys.scaleX.toFixed(4)}, ${phys.scaleY.toFixed(4)})`
              : '';
        }

        const {
          accent: acc,
          active: isActive,
          refractPage: shouldRefractPage,
          blurCss: blur,
        } = optsRef.current;
        const rgb = ACCENT_RGB[acc];
        const h = phys.hoverProgress;
        const p = phys.pressProgress;
        const isDark = ctx.isDark;
        const radius = Math.min(
          getRadiusPx(el, r.height * 0.5),
          r.width * 0.5,
          r.height * 0.5
        );

        const tintAlpha = isActive
          ? (isDark ? 0.16 : 0.11) + 0.08 * h + 0.07 * p
          : acc === 'neutral'
            ? 0.05 * h + 0.07 * p
            : 0.025 + 0.11 * h + 0.08 * p;

        const tintColor: Vec4 =
          tintAlpha > 0.005 ? [rgb[0], rgb[1], rgb[2], tintAlpha] : [0, 0, 0, 0];

        const baseSurfaceAlpha = shouldRefractPage
          ? isDark
            ? isActive
              ? 0.44
              : 0.38
            : isActive
              ? 0.42
              : 0.36
          : isActive
            ? 0.14
            : 0.1;

        const bandLeft = r.left - PAD_CSS;
        const bandTop = r.top - PAD_CSS;
        const bandWidth = r.width + PAD_CSS * 2;
        const bandHeight = r.height + PAD_CSS * 2;

        const proxyCapture = shouldRefractPage
          ? ctx.capturePageBackdrop(
              new DOMRect(bandLeft, bandTop, bandWidth, bandHeight),
              isDark
            )
          : null;

        const outerGlass: GlassDrawParams = {
          centerCss: [PAD_CSS + r.width * 0.5, PAD_CSS + r.height * 0.5],
          sizeCss: [r.width, r.height],
          scale: [phys.scaleX, phys.scaleY],
          rotation: 0,
          cornerRadiiCss: [radius, radius, radius, radius],
          refractionHeightCss: Math.min(10, r.height * 0.32) + 3 * p,
          refractionAmountCss: (shouldRefractPage ? 14 : 15) + 7 * p,
          depthEffect: shouldRefractPage ? 0.2 : 0.18,
          chromaticAberration: (shouldRefractPage ? 0.32 : 0.34) + 0.5 * Math.max(h * 0.5, p),
          brightness: isDark ? 0.025 + 0.03 * h : 0.03 + 0.02 * h,
          contrast: isDark ? 1.05 : 1.03,
          saturation: isDark ? 1.55 : 1.48,
          tintColor,
          surfaceColor: isDark
            ? [0.06, 0.11, 0.22, baseSurfaceAlpha * (1 - p * 0.35) + 0.05 * h]
            : [1.0, 1.0, 1.0, baseSurfaceAlpha * (1 - p * 0.35) + 0.06 * h],
          highlightType: 1,
          highlightColor: isDark
            ? [0.84, 0.96, 1.0, 0.88]
            : [1.0, 1.0, 1.0, 0.96],
          highlightWidthCss: 1.2,
          highlightBlurCss: 0.8,
          highlightAngle: ctx.lightAngle,
          highlightFalloff: 0.95,
          highlightAlpha: 0.85 + 0.15 * Math.max(h, p, isActive ? 0.4 : 0),
          shadowColor: isDark
            ? [0.01, 0.02, 0.06, 0.42]
            : [0.05, 0.1, 0.24, 0.1 + 0.05 * h],
          shadowRadiusCss: (isDark ? 9 : 8) + 2.5 * h,
          shadowOffsetCss: [0, 2.2 + 1.5 * h],
          innerShadowColor: isDark
            ? [0.0, 0.02, 0.06, 0.16 + 0.2 * p]
            : [0.05, 0.12, 0.25, 0.06 + 0.12 * p],
          innerShadowRadiusCss: 3 + 3.5 * p,
          innerShadowOffsetCss: [0, 1.2 + 1.5 * p],
          pressProgress: p,
          pressNormPos: [spring.pressLocalX, spring.pressLocalY],
        };

        engine.render({
          dpr: ctx.dpr,
          bandOriginCss: [bandLeft, bandTop],
          bandSizeCss: [bandWidth, bandHeight],
          viewportSizeCss: [ctx.viewportW, ctx.viewportH],
          rootFontSizePx: ctx.rootFontSizePx,
          isDark,
          isTerminal: ctx.isTerminal,
          timeSec: ctx.now * 0.001,
          weatherCanvas: ctx.weatherCanvas,
          scrollProxyCanvas: proxyCapture?.canvas ?? null,
          hasScrollProxy: Boolean(proxyCapture?.hasContent),
          outerBlurCss: shouldRefractPage ? (isDark ? 4.5 : 4.2) : blur,
          outerGlass,
          buttons: [],
        });

        return true;
      },
    };

    manager.register(client);
    const el = hostRef.current;
    const ro = el
      ? new ResizeObserver(() => {
          manager.markDirty();
        })
      : null;
    if (el && ro) ro.observe(el);

    return () => {
      ro?.disconnect();
      manager.unregister(client);
    };
  }, [enableWebGL]);

  const pointerHandlers = {
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
      if (enableWebGL) {
        springRef.current.setHovered(true);
        getSharedLiquidGlass().wake();
      }
      (rest as { onPointerEnter?: React.PointerEventHandler<HTMLElement> }).onPointerEnter?.(e);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
      if (enableWebGL) {
        springRef.current.setHovered(false);
        springRef.current.setPressed(false);
        getSharedLiquidGlass().wake();
      }
      (rest as { onPointerLeave?: React.PointerEventHandler<HTMLElement> }).onPointerLeave?.(e);
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (enableWebGL) {
        const r = e.currentTarget.getBoundingClientRect();
        const nx = (e.clientX - r.left) / Math.max(1, r.width);
        const ny = (e.clientY - r.top) / Math.max(1, r.height);
        springRef.current.setPressed(true, nx, ny);
        getSharedLiquidGlass().wake();
      }
      (rest as { onPointerDown?: React.PointerEventHandler<HTMLElement> }).onPointerDown?.(e);
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (enableWebGL) {
        springRef.current.setPressed(false);
        getSharedLiquidGlass().wake();
      }
      (rest as { onPointerUp?: React.PointerEventHandler<HTMLElement> }).onPointerUp?.(e);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => {
      if (enableWebGL) {
        springRef.current.setPressed(false);
        getSharedLiquidGlass().wake();
      }
      (rest as { onPointerCancel?: React.PointerEventHandler<HTMLElement> }).onPointerCancel?.(e);
    },
  };

  const hasPositionClass = /\b(fixed|absolute|sticky)\b/.test(className);
  const hasDisplayClass =
    /\b(flex|inline-flex|grid|inline-grid|block|inline-block|hidden)\b/.test(
      className
    );
  const hasLeadingClass =
    /\bleading-/.test(contentClassName) || /\bleading-/.test(className);
  const mergedClass = `${hasPositionClass ? '' : 'relative '}${
    hasDisplayClass ? '' : 'inline-flex '
  }items-center justify-center ${
    glReady
      ? 'navbar-gl-btn'
      : `lg-css-control ${active ? 'lg-css-control-active' : ''}`
  } ${className}`;

  const innerContent = (
    <>
      {enableWebGL && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-[22px] z-0 h-[calc(100%+44px)] w-[calc(100%+44px)] transition-opacity duration-200 ${
            glReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      <span
        ref={contentRef}
        className={`relative z-10 inline-flex items-center justify-center gap-1.5 ${
          hasLeadingClass ? '' : 'leading-none '
        }will-change-transform ${contentClassName}`}
      >
        {children}
      </span>
    </>
  );

  if (isAnchor) {
    const { as: _as, ...anchorProps } = rest as React.AnchorHTMLAttributes<HTMLAnchorElement> & { as?: 'a' };
    return (
      <a
        ref={setMergedRef as React.Ref<HTMLAnchorElement>}
        {...anchorProps}
        {...(pointerHandlers as React.DOMAttributes<HTMLAnchorElement>)}
        className={mergedClass}
      >
        {innerContent}
      </a>
    );
  }

  const { as: _as, type = 'button', ...buttonProps } = rest as React.ButtonHTMLAttributes<HTMLButtonElement> & { as?: 'button' };
  return (
    <button
      ref={setMergedRef as React.Ref<HTMLButtonElement>}
      type={type}
      {...buttonProps}
      {...(pointerHandlers as React.DOMAttributes<HTMLButtonElement>)}
      className={mergedClass}
    >
      {innerContent}
    </button>
  );
};

// =============================================================================
// LiquidGlassTabs — Reusable Segmented Control with Spring-Sliding Glass Capsule
// =============================================================================

export interface LiquidTabOption<T extends string> {
  id: T;
  label: React.ReactNode;
  title?: string;
  ariaLabel?: string;
}

export interface LiquidGlassTabsProps<T extends string> {
  options: readonly LiquidTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  accent?: LiquidAccent;
  className?: string;
  tabClassName?: string;
}

const TAB_PAD_CSS = 20;

export function LiquidGlassTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  accent = 'sky',
  className = '',
  tabClassName = '',
}: LiquidGlassTabsProps<T>) {
  const navRef = useRef<HTMLDivElement | null>(null);
  const { capabilities } = useEffectsQuality();
  const enableWebGL = capabilities.webglControls;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const readyRef = useRef(false);
  const [glReady, setGlReady] = useState(false);

  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.id === value)
  );

  // Smooth springs for capsule center X, width, press progress, and jelly scale
  const xSpring = useRef(new DampedSpring(0, 0.88, 620, 0.05));
  const wSpring = useRef(new DampedSpring(48, 0.9, 620, 0.05));
  const pSpring = useRef(new DampedSpring(0, 1.0, 900, 1e-3));
  const velSpring = useRef(new DampedSpring(0, 0.5, 300, 1e-3));
  const sxSpring = useRef(new DampedSpring(1, 0.6, 250, 1e-4));
  const sySpring = useRef(new DampedSpring(1, 0.7, 250, 1e-4));
  const lastXRef = useRef(0);
  const snappedInitRef = useRef(false);
  const pulseTimerRef = useRef(0);
  const hoveredIdxRef = useRef(-1);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    downX: number;
    moved: boolean;
    pressNormX: number;
    pressNormY: number;
    suppressClick: boolean;
  }>({
    active: false,
    pointerId: null,
    downX: 0,
    moved: false,
    pressNormX: 0.5,
    pressNormY: 0.5,
    suppressClick: false,
  });

  const optsRef = useRef({ activeIdx, accent, options });
  useEffect(() => {
    const prevIdx = optsRef.current.activeIdx;
    optsRef.current = { activeIdx, accent, options };
    if (prevIdx !== activeIdx && snappedInitRef.current && !dragRef.current.active) {
      pulseTimerRef.current = 0.22;
    }
    if (enableWebGL) {
      getSharedLiquidGlass().markDirty();
    }
  }, [activeIdx, accent, options, enableWebGL]);

  const measureSlot = useCallback((idx: number) => {
    const nav = navRef.current;
    const btn = btnRefs.current[idx];
    if (!nav || !btn) return null;
    const nr = nav.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    if (nr.width < 8 || br.width < 4) return null;
    return {
      cx: br.left - nr.left + br.width * 0.5,
      w: br.width,
      h: br.height,
    };
  }, []);

  useEffect(() => {
    if (!enableWebGL) {
      readyRef.current = false;
      setGlReady(false);
      return;
    }

    const manager = getSharedLiquidGlass();
    const client: SharedGlassClient = {
      isActive: () => {
        const el = navRef.current;
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return isInViewport(r, window.innerWidth, window.innerHeight);
      },
      needsHighFps: () =>
        dragRef.current.active ||
        pulseTimerRef.current > 0 ||
        !xSpring.current.isSettled() ||
        !wSpring.current.isSettled() ||
        !pSpring.current.isSettled() ||
        !sxSpring.current.isSettled() ||
        !sySpring.current.isSettled(),
      getTargetCanvas: () => canvasRef.current,
      onReadyChange: (ready) => {
        if (readyRef.current !== ready) {
          readyRef.current = ready;
          setGlReady(ready);
        }
      },
      renderInto: (engine, ctx) => {
        const nav = navRef.current;
        if (!nav) return false;
        const nr = nav.getBoundingClientRect();
        if (!isInViewport(nr, ctx.viewportW, ctx.viewportH)) return false;

        const slot = measureSlot(optsRef.current.activeIdx);
        if (!slot) return false;

        if (!snappedInitRef.current) {
          xSpring.current.snap(slot.cx);
          wSpring.current.snap(slot.w);
          lastXRef.current = slot.cx;
          snappedInitRef.current = true;
        } else if (!dragRef.current.active) {
          xSpring.current.target = slot.cx;
          wSpring.current.target = slot.w;
        }

        const dt = ctx.dt;
        if (pulseTimerRef.current > 0) {
          pulseTimerRef.current = Math.max(0, pulseTimerRef.current - dt);
        }
        pSpring.current.target =
          dragRef.current.active || pulseTimerRef.current > 0 ? 0.9 : 0;

        const cx = ctx.prefersReducedMotion ? slot.cx : xSpring.current.step(dt);
        const cw = ctx.prefersReducedMotion ? slot.w : wSpring.current.step(dt);
        const p = ctx.prefersReducedMotion ? 0 : clamp(pSpring.current.step(dt), 0, 1);

        const instVel = (cx - lastXRef.current) / Math.max(0.001, dt);
        lastXRef.current = cx;
        velSpring.current.target = clamp(instVel * 0.00055, -0.32, 0.32);
        const smoothVel = ctx.prefersReducedMotion ? 0 : velSpring.current.step(dt);
        const vAbs = Math.abs(smoothVel);

        const baseSX = 1 + 0.055 * p;
        const baseSY = 1 + 0.08 * p;
        sxSpring.current.target = baseSX / (1 - clamp(vAbs * 0.75, 0, 0.18));
        sySpring.current.target = baseSY * (1 - clamp(vAbs * 0.25, 0, 0.14));

        const sx = ctx.prefersReducedMotion ? 1 : sxSpring.current.step(dt);
        const sy = ctx.prefersReducedMotion ? 1 : sySpring.current.step(dt);

        const isDark = ctx.isDark;
        const acc = optsRef.current.accent;
        const tabPalette = ACCENT_TAB_COLORS[acc];
        const trackRadius = Math.min(getRadiusPx(nav, nr.height * 0.5), nr.height * 0.5);
        const capH = Math.max(8, slot.h);
        const capRadius = Math.min(Math.max(4, trackRadius - 2), capH * 0.5);

        const trackRectCss = {
          left: TAB_PAD_CSS,
          top: TAB_PAD_CSS,
          width: nr.width,
          height: nr.height,
        };

        // Measure visible text + SVG icons for each tab so the Layer-2 refractive capsule
        // physically refracts, magnifies & chromatically disperses BOTH the icons and the text!
        const labels: string[] = [];
        const slotCentersCss: number[] = [];
        const slotIcons: (TabSlotIconSpec | null)[] = [];
        let sampleBtn: HTMLButtonElement | null = null;
        for (let i = 0; i < optsRef.current.options.length; i++) {
          const btn = btnRefs.current[i];
          if (btn) {
            if (!sampleBtn) sampleBtn = btn;
            const measured = measureButtonVisibleText(btn, nr.left);
            labels.push(measured.text);
            slotCentersCss.push(measured.centerX);
            const svg = btn.querySelector<SVGSVGElement>('svg');
            if (svg) {
              const sr = svg.getBoundingClientRect();
              slotIcons.push(
                sr.width > 1 && sr.height > 1
                  ? {
                      svg,
                      left: sr.left - nr.left,
                      top: sr.top - nr.top,
                      width: sr.width,
                      height: sr.height,
                    }
                  : null
              );
            } else {
              slotIcons.push(null);
            }
          } else {
            labels.push('');
            slotCentersCss.push(nr.width * ((i + 0.5) / Math.max(1, optsRef.current.options.length)));
            slotIcons.push(null);
          }
        }
        const computedBtn = sampleBtn ? window.getComputedStyle(sampleBtn) : null;
        const fontSizePx = computedBtn ? parseFloat(computedBtn.fontSize) || 12 : 12;
        const fontFamily =
          computedBtn?.fontFamily ||
          '"JetBrains Mono", "PingFang SC", "Microsoft YaHei", sans-serif';

        engine.syncTabLabels(
          {
            labels,
            slotCentersCss,
            slotIcons,
            trackRectCss,
            fontFamily,
            fontSizePx,
            isDark,
            hoveredIndex: hoveredIdxRef.current,
            activeIndex: optsRef.current.activeIdx,
            accentLightColor: tabPalette.light,
            accentLightTopColor: tabPalette.lightTop,
            accentDarkColor: tabPalette.dark,
            accentDarkGlow: tabPalette.darkGlow,
          },
          ctx.dpr
        );

        // Layer-1: subtle recessed frosted glass track
        const outerGlass: GlassDrawParams = {
          centerCss: [TAB_PAD_CSS + nr.width * 0.5, TAB_PAD_CSS + nr.height * 0.5],
          sizeCss: [nr.width, nr.height],
          scale: [1, 1],
          rotation: 0,
          cornerRadiiCss: [trackRadius, trackRadius, trackRadius, trackRadius],
          refractionHeightCss: Math.min(10, nr.height * 0.28),
          refractionAmountCss: 12,
          depthEffect: 0,
          chromaticAberration: 0,
          brightness: isDark ? -0.02 : 0.01,
          contrast: 1.0,
          saturation: 1.35,
          tintColor: [0, 0, 0, 0],
          surfaceColor: isDark
            ? [0.02, 0.04, 0.1, 0.38]
            : [0.06, 0.14, 0.28, 0.06],
          highlightType: 1,
          highlightColor: isDark
            ? [0.8, 0.94, 1.0, 0.34]
            : [1.0, 1.0, 1.0, 0.72],
          highlightWidthCss: 1.0,
          highlightBlurCss: 0.8,
          highlightAngle: ctx.lightAngle,
          highlightFalloff: 1.1,
          highlightAlpha: 0.65,
          shadowColor: [0, 0, 0, 0],
          shadowRadiusCss: 0,
          shadowOffsetCss: [0, 0],
          innerShadowColor: isDark
            ? [0.0, 0.01, 0.04, 0.24]
            : [0.05, 0.12, 0.25, 0.07],
          innerShadowRadiusCss: 4,
          innerShadowOffsetCss: [0, 1.5],
          pressProgress: 0,
          pressNormPos: [0.5, 0.5],
        };

        // Layer-2: crystal-clear floating refractive Tab Capsule over tabsAccentFBO
        // Keep bevel tight at rest (p=0) so compact tabs stay razor-sharp, then bloom into
        // full optical lens magnification + 7-band chromatic dispersion while pressing/dragging!
        const rgb = ACCENT_RGB[acc];
        const compactScale = clamp((capH - 22) / 18, 0.55, 1.0);
        const capsuleGlass: GlassDrawParams = {
          centerCss: [TAB_PAD_CSS + cx, TAB_PAD_CSS + nr.height * 0.5],
          sizeCss: [cw, capH],
          scale: [sx, sy],
          rotation: 0,
          cornerRadiiCss: [capRadius, capRadius, capRadius, capRadius],
          backdropScale: 1.0 + 0.02 * compactScale + 0.09 * p,
          backdropOffsetCss: [0, 0],
          refractionHeightCss: Math.min(7.5 * compactScale, capH * 0.24) + 6.5 * p,
          refractionAmountCss: 9 * compactScale + 15 * p,
          depthEffect: 0.16 + 0.14 * p,
          chromaticAberration: 0.36 + 0.64 * p,
          brightness: isDark ? 0.035 : 0.025,
          contrast: 1.05,
          saturation: 1.45 + 0.28 * p,
          tintColor: [0, 0, 0, 0],
          surfaceColor: isDark
            ? [rgb[0] * 0.45 + 0.1, rgb[1] * 0.55 + 0.15, rgb[2] * 0.7 + 0.2, 0.09 * (1 - p) + 0.02 * p]
            : [rgb[0], rgb[1], rgb[2], 0.045 * (1 - p) + 0.01 * p],
          highlightType: 1,
          highlightColor: isDark
            ? [0.78, 0.96, 1.0, 0.9]
            : [1.0, 1.0, 1.0, 0.96],
          highlightWidthCss: 1.25,
          highlightBlurCss: 0.85,
          highlightAngle: ctx.lightAngle,
          highlightFalloff: 0.95,
          highlightAlpha: 0.86 + 0.14 * p,
          shadowColor: isDark
            ? [0.01, 0.04, 0.1, 0.46 + 0.14 * p]
            : [0.03, 0.28, 0.6, 0.14 + 0.08 * p],
          shadowRadiusCss: 8 + 4 * p,
          shadowOffsetCss: [0, 2.2 + 2.2 * p],
          innerShadowColor: isDark
            ? [0.0, 0.02, 0.07, 0.22 + 0.22 * p]
            : [0.04, 0.14, 0.3, 0.08 + 0.12 * p],
          innerShadowRadiusCss: 4 + 4 * p,
          innerShadowOffsetCss: [0, 1.8 + 1.8 * p],
          pressProgress: p * (isDark ? 0.3 : 0.14),
          pressNormPos: [dragRef.current.pressNormX, dragRef.current.pressNormY],
        };

        engine.render({
          dpr: ctx.dpr,
          bandOriginCss: [nr.left - TAB_PAD_CSS, nr.top - TAB_PAD_CSS],
          bandSizeCss: [nr.width + TAB_PAD_CSS * 2, nr.height + TAB_PAD_CSS * 2],
          viewportSizeCss: [ctx.viewportW, ctx.viewportH],
          rootFontSizePx: ctx.rootFontSizePx,
          isDark,
          isTerminal: ctx.isTerminal,
          timeSec: ctx.now * 0.001,
          weatherCanvas: ctx.weatherCanvas,
          scrollProxyCanvas: null,
          hasScrollProxy: false,
          outerBlurCss: 1.2,
          outerGlass,
          tabs: {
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
          },
          buttons: [],
          buttonBackdropBlurCss: 0,
        });

        return true;
      },
    };

    manager.register(client);
    const nav = navRef.current;
    const ro = nav
      ? new ResizeObserver(() => {
          snappedInitRef.current = false;
          manager.wake();
        })
      : null;
    if (nav && ro) ro.observe(nav);

    return () => {
      ro?.disconnect();
      manager.unregister(client);
    };
  }, [measureSlot, enableWebGL]);

  const findNearestSlotIndex = (clientX: number): number => {
    let best = activeIdx;
    let bestDist = Infinity;
    for (let i = 0; i < options.length; i++) {
      const btn = btnRefs.current[i];
      if (!btn) continue;
      const r = btn.getBoundingClientRect();
      const d = Math.abs(clientX - (r.left + r.width * 0.5));
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enableWebGL || e.button !== 0) return;
    const nr = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      downX: e.clientX,
      moved: false,
      pressNormX: clamp((e.clientX - nr.left) / Math.max(1, nr.width), 0, 1),
      pressNormY: clamp((e.clientY - nr.top) / Math.max(1, nr.height), 0, 1),
      suppressClick: false,
    };
    getSharedLiquidGlass().wake();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enableWebGL) return;
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    if (!drag.moved && Math.abs(e.clientX - drag.downX) > 4) {
      drag.moved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    if (drag.moved && navRef.current) {
      const nr = navRef.current.getBoundingClientRect();
      const nearest = findNearestSlotIndex(e.clientX);
      const slot = measureSlot(nearest);
      if (slot) {
        const localX = clamp(e.clientX - nr.left, slot.w * 0.45, nr.width - slot.w * 0.45);
        xSpring.current.target = localX;
        wSpring.current.target = slot.w;
      }
      drag.pressNormX = clamp((e.clientX - nr.left) / Math.max(1, nr.width), 0, 1);
      drag.pressNormY = clamp((e.clientY - nr.top) / Math.max(1, nr.height), 0, 1);
      getSharedLiquidGlass().wake();
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    if (!enableWebGL) return;
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const moved = drag.moved;
    drag.active = false;
    drag.pointerId = null;

    if (commit && moved) {
      drag.suppressClick = true;
      window.setTimeout(() => {
        dragRef.current.suppressClick = false;
      }, 0);
      const targetIdx = findNearestSlotIndex(e.clientX);
      const targetOpt = options[targetIdx];
      if (targetOpt && targetOpt.id !== value) {
        onChange(targetOpt.id);
      }
    }
    getSharedLiquidGlass().wake();
  };

  return (
    <div
      ref={navRef}
      role="tablist"
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e, true)}
      onPointerCancel={(e) => finishDrag(e, false)}
      className={`relative inline-flex items-center p-1.5 rounded-full touch-none select-none ${
        glReady
          ? 'border border-transparent bg-transparent'
          : 'border border-slate-300/60 bg-white/75 dark:border-white/15 dark:bg-slate-900/75'
      } ${className}`}
    >
      {enableWebGL && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-[20px] z-0 h-[calc(100%+40px)] w-[calc(100%+40px)] transition-opacity duration-200 ${
            glReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {options.map((opt, idx) => {
        const isActive = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={opt.title}
            aria-label={opt.ariaLabel}
            onPointerEnter={() => {
              hoveredIdxRef.current = idx;
              getSharedLiquidGlass().markDirty();
            }}
            onPointerLeave={() => {
              if (hoveredIdxRef.current === idx) {
                hoveredIdxRef.current = -1;
                getSharedLiquidGlass().markDirty();
              }
            }}
            onClick={() => {
              if (dragRef.current.suppressClick) return;
              onChange(opt.id);
            }}
            className={`relative z-10 inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 font-mono text-xs transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              glReady
                ? 'navbar-gl-tab text-transparent select-none [&_svg]:opacity-0'
                : isActive
                  ? 'bg-sky-500 font-semibold text-white shadow-sm shadow-sky-500/20'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            } ${tabClassName}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

// =============================================================================
// LiquidGlassFieldShell — Shared WebGL2 Recessed Liquid Glass Input/Textarea
// =============================================================================

const FIELD_PAD_CSS = 18;

interface LiquidGlassFieldShellProps {
  accent?: LiquidAccent;
  focused: boolean;
  hovered: boolean;
  className?: string;
  children: React.ReactNode;
}

const LiquidGlassFieldShell: React.FC<LiquidGlassFieldShellProps> = ({
  accent = 'sky',
  focused,
  hovered,
  className = '',
  children,
}) => {
  const { capabilities } = useEffectsQuality();
  const enableWebGL = capabilities.webglControls;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const focusSpringRef = useRef(new DampedSpring(0, 0.9, 520, 1e-3));
  const hoverSpringRef = useRef(new DampedSpring(0, 1.0, 420, 1e-3));
  const readyRef = useRef(false);
  const [glReady, setGlReady] = useState(false);

  const optsRef = useRef({ accent, focused, hovered });
  useEffect(() => {
    optsRef.current = { accent, focused, hovered };
    focusSpringRef.current.target = focused ? 1 : 0;
    hoverSpringRef.current.target = hovered ? 1 : 0;
    if (enableWebGL) {
      getSharedLiquidGlass().wake();
    }
  }, [accent, focused, hovered, enableWebGL]);

  useEffect(() => {
    if (!enableWebGL) {
      readyRef.current = false;
      setGlReady(false);
      return;
    }

    const manager = getSharedLiquidGlass();
    const client: SharedGlassClient = {
      isActive: () => {
        const el = hostRef.current;
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return isInViewport(r, window.innerWidth, window.innerHeight);
      },
      needsHighFps: () =>
        !focusSpringRef.current.isSettled() || !hoverSpringRef.current.isSettled(),
      getTargetCanvas: () => canvasRef.current,
      onReadyChange: (ready) => {
        if (readyRef.current !== ready) {
          readyRef.current = ready;
          setGlReady(ready);
        }
      },
      renderInto: (engine, ctx) => {
        const el = hostRef.current;
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (!isInViewport(r, ctx.viewportW, ctx.viewportH)) return false;

        const f = ctx.prefersReducedMotion
          ? optsRef.current.focused
            ? 1
            : 0
          : clamp(focusSpringRef.current.step(ctx.dt), 0, 1);
        const h = ctx.prefersReducedMotion
          ? optsRef.current.hovered
            ? 1
            : 0
          : clamp(hoverSpringRef.current.step(ctx.dt), 0, 1);

        const isDark = ctx.isDark;
        const rgb = ACCENT_RGB[optsRef.current.accent];
        const radius = Math.min(
          getRadiusPx(el, Math.min(14, r.height * 0.5)),
          r.width * 0.5,
          r.height * 0.5
        );

        const tintAlpha = 0.03 + 0.07 * h + 0.16 * f;
        const outerGlass: GlassDrawParams = {
          centerCss: [FIELD_PAD_CSS + r.width * 0.5, FIELD_PAD_CSS + r.height * 0.5],
          sizeCss: [r.width, r.height],
          scale: [1, 1],
          rotation: 0,
          cornerRadiiCss: [radius, radius, radius, radius],
          refractionHeightCss: Math.min(10, r.height * 0.28) + 2.5 * f,
          refractionAmountCss: 13 + 7 * f,
          depthEffect: 0.14,
          chromaticAberration: 0.26 + 0.48 * Math.max(h * 0.45, f),
          brightness: isDark ? 0.015 + 0.03 * f : 0.025 + 0.02 * f,
          contrast: isDark ? 1.04 : 1.02,
          saturation: isDark ? 1.45 : 1.38,
          tintColor: [rgb[0], rgb[1], rgb[2], tintAlpha],
          surfaceColor: isDark
            ? [0.03, 0.06, 0.14, 0.34 - 0.08 * f]
            : [1.0, 1.0, 1.0, 0.34 - 0.06 * f],
          highlightType: 1,
          highlightColor: isDark
            ? [0.78, 0.94, 1.0, 0.72 + 0.22 * f]
            : [1.0, 1.0, 1.0, 0.88 + 0.1 * f],
          highlightWidthCss: 1.05 + 0.35 * f,
          highlightBlurCss: 0.8,
          highlightAngle: ctx.lightAngle,
          highlightFalloff: 1.0,
          highlightAlpha: 0.74 + 0.26 * Math.max(h * 0.5, f),
          shadowColor: isDark
            ? [0.01, 0.03, 0.08, 0.32 + 0.14 * f]
            : [0.04, 0.14, 0.3, 0.06 + 0.08 * f],
          shadowRadiusCss: 6 + 5 * f,
          shadowOffsetCss: [0, 1.5 + 1.5 * f],
          innerShadowColor: isDark
            ? [0.0, 0.01, 0.04, 0.32 + 0.12 * f]
            : [0.05, 0.12, 0.25, 0.1 + 0.06 * f],
          innerShadowRadiusCss: 4.5 + 2 * f,
          innerShadowOffsetCss: [0, 1.8],
          pressProgress: f * 0.18,
          pressNormPos: [0.5, 0.5],
        };

        engine.render({
          dpr: ctx.dpr,
          bandOriginCss: [r.left - FIELD_PAD_CSS, r.top - FIELD_PAD_CSS],
          bandSizeCss: [r.width + FIELD_PAD_CSS * 2, r.height + FIELD_PAD_CSS * 2],
          viewportSizeCss: [ctx.viewportW, ctx.viewportH],
          rootFontSizePx: ctx.rootFontSizePx,
          isDark,
          isTerminal: ctx.isTerminal,
          timeSec: ctx.now * 0.001,
          weatherCanvas: ctx.weatherCanvas,
          scrollProxyCanvas: null,
          hasScrollProxy: false,
          outerBlurCss: 1.6,
          outerGlass,
          buttons: [],
        });

        return true;
      },
    };

    manager.register(client);
    const el = hostRef.current;
    const ro = el
      ? new ResizeObserver(() => {
          manager.markDirty();
        })
      : null;
    if (el && ro) ro.observe(el);

    return () => {
      ro?.disconnect();
      manager.unregister(client);
    };
  }, [enableWebGL]);

  return (
    <div
      ref={hostRef}
      className={`relative flex items-center ${
        glReady
          ? 'border border-transparent bg-transparent'
          : 'border border-slate-300/70 bg-white/80 dark:border-white/15 dark:bg-slate-900/75'
      } ${className}`}
    >
      {enableWebGL && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-[18px] z-0 h-[calc(100%+36px)] w-[calc(100%+36px)] transition-opacity duration-200 ${
            glReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {children}
    </div>
  );
};

export interface LiquidGlassInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> {
  accent?: LiquidAccent;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
  inputClassName?: string;
}

export const LiquidGlassInput: React.FC<LiquidGlassInputProps> = ({
  accent = 'sky',
  leftIcon,
  rightSlot,
  inputRef,
  className = '',
  inputClassName = '',
  onFocus,
  onBlur,
  ...inputProps
}) => {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      className="w-full"
    >
      <LiquidGlassFieldShell
        accent={accent}
        focused={focused}
        hovered={hovered}
        className={`min-h-[40px] rounded-full ${className}`}
      >
        {leftIcon && (
          <span className="relative z-10 flex shrink-0 items-center pl-3.5 text-slate-400">
            {leftIcon}
          </span>
        )}
        <input
          ref={inputRef}
          {...inputProps}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          className={`relative z-10 w-full min-w-0 bg-transparent outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
            leftIcon ? 'pl-2' : 'pl-4'
          } ${rightSlot ? 'pr-2' : 'pr-4'} py-2 font-mono text-xs text-slate-800 dark:text-slate-100 ${inputClassName}`}
        />
        {rightSlot && (
          <span className="relative z-10 flex shrink-0 items-center pr-3">
            {rightSlot}
          </span>
        )}
      </LiquidGlassFieldShell>
    </div>
  );
};

export interface LiquidGlassTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> {
  accent?: LiquidAccent;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
  className?: string;
  textareaClassName?: string;
}

export const LiquidGlassTextarea: React.FC<LiquidGlassTextareaProps> = ({
  accent = 'sky',
  textareaRef,
  className = '',
  textareaClassName = '',
  onFocus,
  onBlur,
  ...textareaProps
}) => {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      className="w-full"
    >
      <LiquidGlassFieldShell
        accent={accent}
        focused={focused}
        hovered={hovered}
        className={`rounded-2xl items-stretch ${className}`}
      >
        <textarea
          ref={textareaRef}
          {...textareaProps}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          className={`relative z-10 w-full min-w-0 bg-transparent px-3.5 py-2 font-mono text-xs text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500 ${textareaClassName}`}
        />
      </LiquidGlassFieldShell>
    </div>
  );
};

// =============================================================================
// LiquidGlassBar — Floating WebGL2 Liquid Glass Toolbar Shell (Navbar Material)
// =============================================================================

const BAR_PAD_CSS = 28;

export interface LiquidGlassBarProps {
  className?: string;
  children: React.ReactNode;
}

export const LiquidGlassBar: React.FC<LiquidGlassBarProps> = ({
  className = '',
  children,
}) => {
  const { capabilities } = useEffectsQuality();
  const enableWebGL = capabilities.webglControls;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const readyRef = useRef(false);
  const [glReady, setGlReady] = useState(false);

  useEffect(() => {
    if (!enableWebGL) {
      readyRef.current = false;
      setGlReady(false);
      return;
    }

    const manager = getSharedLiquidGlass();
    const client: SharedGlassClient = {
      isActive: () => {
        const el = hostRef.current;
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return isInViewport(r, window.innerWidth, window.innerHeight);
      },
      needsHighFps: () => false,
      getTargetCanvas: () => canvasRef.current,
      onReadyChange: (ready) => {
        if (readyRef.current !== ready) {
          readyRef.current = ready;
          setGlReady(ready);
        }
      },
      renderInto: (engine, ctx) => {
        const el = hostRef.current;
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (!isInViewport(r, ctx.viewportW, ctx.viewportH)) return false;

        const isDark = ctx.isDark;
        const isCompact = r.width < 720;
        const radius = Math.min(getRadiusPx(el, r.height * 0.5), r.height * 0.5);

        const outerGlass: GlassDrawParams = {
          centerCss: [BAR_PAD_CSS + r.width * 0.5, BAR_PAD_CSS + r.height * 0.5],
          sizeCss: [r.width, r.height],
          scale: [1, 1],
          rotation: 0,
          cornerRadiiCss: [radius, radius, radius, radius],
          refractionHeightCss: isCompact ? Math.min(13, r.height * 0.24) : Math.min(18, r.height * 0.32),
          refractionAmountCss: isCompact ? 15 : 22,
          depthEffect: 0,
          chromaticAberration: 0,
          brightness: isDark ? 0.015 : 0.03,
          contrast: isDark ? 1.03 : 1.02,
          saturation: isDark ? 1.35 : 1.28,
          tintColor: [0, 0, 0, 0],
          surfaceColor: isDark
            ? [0.04, 0.07, 0.16, 0.4]
            : [1.0, 1.0, 1.0, 0.38],
          highlightType: 1,
          highlightColor: isDark
            ? [0.8, 0.94, 1.0, 0.78]
            : [1.0, 1.0, 1.0, 0.94],
          highlightWidthCss: 1.2,
          highlightBlurCss: 0.85,
          highlightAngle: ctx.lightAngle,
          highlightFalloff: 1.0,
          highlightAlpha: 0.84,
          shadowColor: isDark
            ? [0.01, 0.02, 0.07, 0.42]
            : [0.06, 0.12, 0.26, 0.11],
          shadowRadiusCss: isDark ? 14 : 12,
          shadowOffsetCss: [0, 4],
          innerShadowColor: isDark
            ? [0.0, 0.01, 0.05, 0.22]
            : [0.05, 0.12, 0.25, 0.06],
          innerShadowRadiusCss: 4,
          innerShadowOffsetCss: [0, 1.5],
          pressProgress: 0,
          pressNormPos: [0.5, 0.5],
        };

        engine.render({
          dpr: ctx.dpr,
          bandOriginCss: [r.left - BAR_PAD_CSS, r.top - BAR_PAD_CSS],
          bandSizeCss: [r.width + BAR_PAD_CSS * 2, r.height + BAR_PAD_CSS * 2],
          viewportSizeCss: [ctx.viewportW, ctx.viewportH],
          rootFontSizePx: ctx.rootFontSizePx,
          isDark,
          isTerminal: ctx.isTerminal,
          timeSec: ctx.now * 0.001,
          weatherCanvas: ctx.weatherCanvas,
          scrollProxyCanvas: null,
          hasScrollProxy: false,
          outerBlurCss: isDark ? 4.5 : 4.2,
          outerGlass,
          buttons: [],
        });

        return true;
      },
    };

    manager.register(client);
    const el = hostRef.current;
    const ro = el
      ? new ResizeObserver(() => {
          manager.markDirty();
        })
      : null;
    if (el && ro) ro.observe(el);

    return () => {
      ro?.disconnect();
      manager.unregister(client);
    };
  }, [enableWebGL]);

  return (
    <div
      ref={hostRef}
      className={`relative rounded-2xl md:rounded-full ${
        glReady ? 'navbar-gl-shell' : 'liquid-glass-strong'
      } ${className}`}
    >
      {enableWebGL && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-[28px] z-0 h-[calc(100%+56px)] w-[calc(100%+56px)] transition-opacity duration-200 ${
            glReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      <div className="relative z-10 flex w-full items-center justify-between gap-2">
        {children}
      </div>
    </div>
  );
};
