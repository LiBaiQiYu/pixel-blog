'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import {
  getLiquidLensDisplacementMap,
  renderTactileGlassFrame,
} from '../lib/liquid-glass/tactileGlassEngine';
import { useEffectsQuality } from '../lib/effects-quality';

export interface TactileLiquidGlassCardProps {
  /** Controlled visibility for popup/dropdown enter (780ms) & reverse exit (560ms) */
  visible?: boolean;
  /** Fired after reverse exit animation completes so parent can unmount safely */
  onAfterLeave?: () => void;
  /** Accent RGB tuple (0..255) for caustic rim & refraction glow */
  accentRgb?: [number, number, number];
  /** Corner radius in px (default 22) */
  radius?: number;
  /** Wavefront origin side for initial/keyed optical reveal */
  origin?: 'left' | 'right' | 'top' | 'bottom';
  /** Enable optical reveal wavefront on mount / visible / revealKey change */
  opticalReveal?: boolean;
  /** Optional custom reverse-exit duration in ms (defaults to 560) */
  exitDurationMs?: number;
  /** Enable SVG feDisplacementMap warp during reveal (set false on tall scrollable drawers to avoid CPU software rasterization) */
  svgRefraction?: boolean;
  /** Optional stagger delay (ms) before optical reveal starts */
  revealDelayMs?: number;
  /** Wait until the card enters the viewport before playing its optical reveal */
  revealOnView?: boolean;
  /** Change to trigger a fresh optical liquid reveal wave across the card */
  revealKey?: string | number;
  /** Enable fluid meniscus click shockwave + 4-wall rebound */
  shockwave?: boolean;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

interface ActiveWave {
  x: number;
  y: number;
  startTime: number;
  duration: number;
}

const ENTER_DURATION_MS = 780;
const EXIT_DURATION_MS = 560;

export const TactileLiquidGlassCard: React.FC<TactileLiquidGlassCardProps> = ({
  visible = true,
  onAfterLeave,
  accentRgb = [56, 189, 248],
  radius = 22,
  origin = 'left',
  opticalReveal = true,
  exitDurationMs = EXIT_DURATION_MS,
  svgRefraction = true,
  revealDelayMs = 0,
  revealOnView = false,
  revealKey,
  shockwave = true,
  className = '',
  contentClassName = '',
  children,
}) => {
  const rawId = useId().replace(/:/g, '');
  const filterId = `tg-chroma-${rawId}`;
  const { capabilities } = useEffectsQuality();
  const effectiveWebGL = capabilities.cardWebGL;
  const effectiveOpticalReveal = opticalReveal && capabilities.cardWebGL;
  const effectiveSvgRefraction = svgRefraction && capabilities.cardSvgRefraction;
  const effectiveShockwave = shockwave && capabilities.cardShockwave;
  const effectiveFpsCap = capabilities.cardFpsCap;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const feImageRef = useRef<SVGFEImageElement | null>(null);
  const feDispGRef = useRef<SVGFEDisplacementMapElement | null>(null);
  const feBlurRef = useRef<SVGFEGaussianBlurElement | null>(null);

  const [lensMapUrl, setLensMapUrl] = useState('');
  const [usingWebGL, setUsingWebGL] = useState(effectiveWebGL);

  const onAfterLeaveRef = useRef(onAfterLeave);
  useEffect(() => {
    onAfterLeaveRef.current = onAfterLeave;
  }, [onAfterLeave]);

  const animRef = useRef({
    pointerX: 0.5,
    pointerY: 0.35,
    hoverTarget: 0,
    hoverMix: 0,
    animMode: 'idle' as 'idle' | 'enter' | 'exit',
    pendingReveal: false,
    hasRevealedOnce: false,
    revealStart: 0,
    revealFrom: 0,
    currentNorm: effectiveOpticalReveal ? 0 : 1,
    filterAttached: false,
    waves: [] as ActiveWave[],
    lastFrameAt: 0,
    inView: true,
    accentRgb,
    radius,
    origin,
    opticalReveal: effectiveOpticalReveal,
    exitDurationMs,
    svgRefraction: effectiveSvgRefraction,
    revealDelayMs,
    revealOnView,
    shockwave: effectiveShockwave,
    fpsCap: effectiveFpsCap,
    lensMapUrl: '',
  });

  useEffect(() => {
    animRef.current.accentRgb = accentRgb;
    animRef.current.radius = radius;
    animRef.current.origin = origin;
    animRef.current.opticalReveal = effectiveOpticalReveal;
    animRef.current.exitDurationMs = exitDurationMs;
    animRef.current.svgRefraction = effectiveSvgRefraction;
    animRef.current.revealDelayMs = revealDelayMs;
    animRef.current.revealOnView = revealOnView;
    animRef.current.shockwave = effectiveShockwave;
    animRef.current.fpsCap = effectiveFpsCap;
  }, [
    accentRgb,
    radius,
    origin,
    effectiveOpticalReveal,
    exitDurationMs,
    effectiveSvgRefraction,
    revealDelayMs,
    revealOnView,
    effectiveShockwave,
    effectiveFpsCap,
  ]);

  useEffect(() => {
    if (!effectiveSvgRefraction) return;
    const url = getLiquidLensDisplacementMap();
    animRef.current.lensMapUrl = url;
    setLensMapUrl(url);
  }, [effectiveSvgRefraction]);

  // Trigger optical enter / reverse exit on mount, visible flip, or revealKey change
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!effectiveOpticalReveal || reduced) {
      animRef.current.currentNorm = visible ? 1 : 0;
      animRef.current.animMode = 'idle';
      animRef.current.pendingReveal = false;
      if (rootRef.current) rootRef.current.style.opacity = '';
      if (!visible) onAfterLeaveRef.current?.();
      return;
    }

    if (visible) {
      if (revealOnView && !animRef.current.hasRevealedOnce && revealKey === undefined) {
        animRef.current.pendingReveal = true;
        animRef.current.currentNorm = 0;
        animRef.current.animMode = 'idle';
        if (rootRef.current) rootRef.current.style.opacity = '0';
        return;
      }
      const from =
        animRef.current.animMode === 'exit'
          ? animRef.current.currentNorm
          : revealKey !== undefined
            ? 0.04
            : 0;
      animRef.current.pendingReveal = false;
      animRef.current.hasRevealedOnce = true;
      animRef.current.animMode = 'enter';
      animRef.current.revealFrom = from;
      animRef.current.revealStart = performance.now() + revealDelayMs;
      if (revealDelayMs > 0 && from === 0 && rootRef.current) {
        rootRef.current.style.opacity = '0';
      }
    } else {
      animRef.current.pendingReveal = false;
      animRef.current.animMode = 'exit';
      animRef.current.revealFrom = animRef.current.currentNorm;
      animRef.current.revealStart = performance.now();
    }
  }, [visible, effectiveOpticalReveal, revealKey, revealDelayMs, revealOnView]);

  useEffect(() => {
    const clearOpticalStyles = () => {
      const root = rootRef.current;
      const content = contentRef.current;
      if (root) {
        root.style.clipPath = '';
        root.style.maskImage = '';
        root.style.webkitMaskImage = '';
        root.style.opacity = '';
      }
      if (content) {
        content.style.maskImage = '';
        content.style.webkitMaskImage = '';
        content.style.filter = '';
      }
      animRef.current.filterAttached = false;
    };

    if (!effectiveWebGL) {
      setUsingWebGL(false);
      clearOpticalStyles();
      return;
    }

    setUsingWebGL(true);
    let rafId = 0;
    let disposed = false;
    let webglFailed = false;
    const startEpoch = performance.now();

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const applyOpticalDOM = (norm: number) => {
      const root = rootRef.current;
      const content = contentRef.current;
      if (!root || !content) return;

      const w = root.clientWidth || 340;
      const h = root.clientHeight || 200;
      const waveR = 4 + norm * 144;
      const orig = animRef.current.origin;
      const isTop = orig === 'top';
      const isBottom = orig === 'bottom';
      const isVertical = isTop || isBottom;
      const originXNorm = isVertical ? 0.5 : orig === 'right' ? 1.04 : -0.04;
      const originYNorm = isTop ? -0.04 : isBottom ? 1.04 : 0.5;

      // 1) Outer shell clip-path (NEVER breaks backdrop-filter: blur() in Chromium!)
      const rad = `${animRef.current.radius}px`;
      const safeNorm = Math.max(0, Math.min(1, norm));
      const clipPct = Math.max(0, (1 - safeNorm) * 100);
      if (isTop) {
        root.style.clipPath = `inset(0px 0px ${clipPct.toFixed(2)}% 0px round ${rad})`;
      } else if (isBottom) {
        root.style.clipPath = `inset(${clipPct.toFixed(2)}% 0px 0px 0px round ${rad})`;
      } else if (orig === 'right') {
        root.style.clipPath = `inset(0px 0px 0px ${clipPct.toFixed(2)}% round ${rad})`;
      } else {
        root.style.clipPath = `inset(0px ${clipPct.toFixed(2)}% 0px 0px round ${rad})`;
      }
      root.style.opacity =
        animRef.current.animMode === 'exit' && safeNorm < 0.16
          ? Math.max(0, safeNorm / 0.16).toFixed(3)
          : '';

      // 2) Lagging content reveal mask (aligned to 28px bleed local coordinate space)
      const cx = originXNorm * w - content.offsetLeft;
      const cy = originYNorm * h - content.offsetTop;
      const cSolid = Math.max(0, waveR - 38);
      const cSoft = Math.max(0, waveR - 14);
      const cFade = Math.max(2, waveR + 4);
      const ellRx = isVertical ? w * 1.28 : w;
      const ellRy = isVertical ? h : h * 1.28;
      const contentMask = `radial-gradient(ellipse ${ellRx.toFixed(1)}px ${ellRy.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px, rgba(0,0,0,1) ${cSolid.toFixed(1)}%, rgba(0,0,0,0.78) ${cSoft.toFixed(1)}%, rgba(0,0,0,0) ${cFade.toFixed(1)}%)`;
      content.style.webkitMaskImage = contentMask;
      content.style.maskImage = contentMask;

      // 3) Optional single-pass Snell liquid refraction (skipped on tall drawers for 60fps GPU compositing)
      if (!animRef.current.svgRefraction) {
        return;
      }
      const midPeak = Math.sin(safeNorm * Math.PI);
      const defocus = Math.pow(Math.max(0, 1 - safeNorm), 1.55);
      const dispBase = midPeak * 22 + defocus * 14;
      const blurVal = defocus * 2.8 + midPeak * 0.7;

      const feImg = feImageRef.current;
      const feDispG = feDispGRef.current;
      const feBlur = feBlurRef.current;

      if (animRef.current.lensMapUrl && feImg && feDispG && feBlur) {
        if (!animRef.current.filterAttached) {
          content.style.filter = `url(#${filterId})`;
          animRef.current.filterAttached = true;
        }
        const rx = ((waveR / 100) * ellRx) / 0.66;
        const ry = ((waveR / 100) * ellRy) / 0.66;
        feImg.setAttribute('x', (cx - rx).toFixed(1));
        feImg.setAttribute('y', (cy - ry).toFixed(1));
        feImg.setAttribute('width', Math.max(16, rx * 2).toFixed(1));
        feImg.setAttribute('height', Math.max(16, ry * 2).toFixed(1));
        feDispG.setAttribute('scale', dispBase.toFixed(2));
        feBlur.setAttribute('stdDeviation', blurVal.toFixed(2));
      } else {
        content.style.filter = `blur(${blurVal.toFixed(2)}px)`;
      }
    };

    const drawFallback2D = (
      canvas: HTMLCanvasElement,
      w: number,
      h: number,
      r: number,
      isDark: boolean,
      waves: ActiveWave[],
      now: number
    ) => {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      // Subtle bevel rim fallback
      ctx.save();
      ctx.strokeStyle = isDark
        ? 'rgba(125, 211, 252, 0.35)'
        : 'rgba(14, 165, 233, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(1, 1, w - 2, h - 2, r);
      } else {
        ctx.rect(1, 1, w - 2, h - 2);
      }
      ctx.stroke();

      for (const wave of waves) {
        const prog = (now - wave.startTime) / wave.duration;
        if (prog >= 1) continue;
        const ease = 1 - Math.pow(1 - prog, 1.65);
        const rad = Math.hypot(w, h) * 1.1 * ease;
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - prog) * 0.38})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(wave.x * w, wave.y * h, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);

      if (document.hidden) return;
      const root = rootRef.current;
      const canvas = canvasRef.current;
      if (!root || !canvas) return;

      const st = animRef.current;
      // Pause WebGL/2D rendering completely when scrolled outside viewport or waiting to enter view
      if (st.pendingReveal) return;
      if (!st.inView && st.animMode === 'idle') return;

      // Prune completed shockwaves
      st.waves = st.waves.filter((w) => now - w.startTime < w.duration);

      // Hold hidden while waiting for staggered revealDelayMs
      if (st.animMode === 'enter' && now < st.revealStart) {
        if (root.style.opacity !== '0') root.style.opacity = '0';
        return;
      }

      const isActiveMotion =
        st.animMode !== 'idle' ||
        st.waves.length > 0 ||
        Math.abs(st.hoverTarget - st.hoverMix) > 0.008;

      // Dynamic throttling: capped by tier FPS during active motion, ~15fps during calm breathing
      const minActiveInterval =
        st.fpsCap > 0 && st.fpsCap < 55 ? 1000 / st.fpsCap : 0;
      if (!isActiveMotion && now - st.lastFrameAt < 66) {
        return;
      }
      if (isActiveMotion && minActiveInterval > 0 && now - st.lastFrameAt < minActiveInterval) {
        return;
      }
      st.lastFrameAt = now;

      // Smooth hover mix
      st.hoverMix += (st.hoverTarget - st.hoverMix) * 0.14;

      // Advance optical enter / reverse exit
      if (st.animMode === 'enter') {
        const rawT = Math.max(0, Math.min(1, (now - st.revealStart) / ENTER_DURATION_MS));
        const eased = 1 - Math.pow(1 - rawT, 3);
        st.currentNorm = st.revealFrom + (1 - st.revealFrom) * eased;
        if (rawT >= 1) {
          st.animMode = 'idle';
          st.currentNorm = 1;
          clearOpticalStyles();
        } else {
          applyOpticalDOM(st.currentNorm);
        }
      } else if (st.animMode === 'exit') {
        const exitDur = Math.max(120, st.exitDurationMs);
        const rawT = Math.max(0, Math.min(1, (now - st.revealStart) / exitDur));
        const eased = Math.pow(rawT, 1.85);
        st.currentNorm = st.revealFrom * (1 - eased);
        if (rawT >= 1) {
          st.animMode = 'idle';
          st.currentNorm = 0;
          applyOpticalDOM(0);
          onAfterLeaveRef.current?.();
          return;
        } else {
          applyOpticalDOM(st.currentNorm);
        }
      }

      const cssW = root.clientWidth;
      const cssH = root.clientHeight;
      if (cssW < 16 || cssH < 16) return;

      const isDark = document.documentElement.classList.contains('dark');
      const scaleRatio = Math.min(0.65, 384 / Math.max(cssW, cssH));
      const renderW = Math.max(64, Math.round(cssW * scaleRatio));
      const renderH = Math.max(48, Math.round(cssH * scaleRatio));
      const scaledRadius = st.radius * scaleRatio;

      const w1 = st.waves[0];
      const w2 = st.waves[1];
      const w1Prog = w1 ? Math.min(1, (now - w1.startTime) / w1.duration) : 1;
      const w2Prog = w2 ? Math.min(1, (now - w2.startTime) / w2.duration) : 1;

      if (!webglFailed && !prefersReducedMotion) {
        const ok = renderTactileGlassFrame(canvas, {
          width: renderW,
          height: renderH,
          radius: scaledRadius,
          time: (now - startEpoch) * 0.001,
          accentRgb: st.accentRgb,
          pointerX: st.pointerX,
          pointerY: st.pointerY,
          hoverMix: st.hoverMix,
          reveal: st.currentNorm,
          originX:
            st.origin === 'top' || st.origin === 'bottom'
              ? 0.5
              : st.origin === 'right'
                ? 1.04
                : -0.04,
          originY:
            st.origin === 'top' ? -0.04 : st.origin === 'bottom' ? 1.04 : 0.5,
          waveX: w1 ? w1.x : 0.5,
          waveY: w1 ? w1.y : 0.5,
          waveProgress: w1Prog,
          wave2X: w2 ? w2.x : 0.5,
          wave2Y: w2 ? w2.y : 0.5,
          wave2Progress: w2Prog,
          isDark,
        });
        if (!ok) {
          webglFailed = true;
          setUsingWebGL(false);
        }
      } else {
        drawFallback2D(canvas, renderW, renderH, scaledRadius, isDark, st.waves, now);
      }
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && rootRef.current) {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          animRef.current.inView = entry.isIntersecting;
          if (entry.isIntersecting && animRef.current.pendingReveal) {
            animRef.current.pendingReveal = false;
            animRef.current.hasRevealedOnce = true;
            animRef.current.animMode = 'enter';
            animRef.current.revealFrom = 0;
            animRef.current.revealStart =
              performance.now() + animRef.current.revealDelayMs;
          }
        },
        { rootMargin: '80px' }
      );
      io.observe(rootRef.current);
    }

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      io?.disconnect();
      cancelAnimationFrame(rafId);
      clearOpticalStyles();
    };
  }, [filterId, effectiveWebGL]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!effectiveWebGL) return;
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    animRef.current.pointerX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    animRef.current.pointerY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
  };

  const handlePointerEnter = () => {
    animRef.current.hoverTarget = 1;
  };

  const handlePointerLeave = () => {
    animRef.current.hoverTarget = 0;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!effectiveShockwave || !effectiveWebGL || e.button !== 0) return;
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const diag = Math.hypot(rect.width, rect.height);
    const duration = Math.max(1900, Math.min(2600, 1650 + diag * 0.78));

    const waves = animRef.current.waves;
    waves.push({ x, y, startTime: performance.now(), duration });
    if (waves.length > 2) {
      waves.shift();
    }
  };

  return (
    <div
      ref={rootRef}
      onPointerMove={effectiveWebGL ? handlePointerMove : undefined}
      onPointerEnter={effectiveWebGL ? handlePointerEnter : undefined}
      onPointerLeave={effectiveWebGL ? handlePointerLeave : undefined}
      onPointerDown={effectiveWebGL && effectiveShockwave ? handlePointerDown : undefined}
      style={{ '--tg-radius': `${radius}px` } as React.CSSProperties}
      className={`tg-surface ${effectiveOpticalReveal && effectiveSvgRefraction ? 'has-optical-reveal' : ''} ${
        usingWebGL ? 'tg-webgl' : 'tg-fallback'
      } ${className}`}
    >
      {/* Hidden SVG Snell refraction filter (omitted when svgRefraction={false} or downgraded) */}
      {effectiveOpticalReveal && effectiveSvgRefraction && (
        <svg className="tg-svg-defs" width="0" height="0" aria-hidden="true">
          <defs>
            <filter
              id={filterId}
              colorInterpolationFilters="sRGB"
              filterUnits="objectBoundingBox"
              primitiveUnits="userSpaceOnUse"
              x="-20%"
              y="-20%"
              width="140%"
              height="140%"
            >
              <feFlood floodColor="rgb(128, 128, 128)" result="neutral" />
              <feImage
                ref={feImageRef}
                href={lensMapUrl || undefined}
                x="0"
                y="0"
                width="100"
                height="100"
                preserveAspectRatio="none"
                result="lensImg"
              />
              <feComposite in="lensImg" in2="neutral" operator="over" result="dispMap" />

              <feDisplacementMap
                ref={feDispGRef}
                in="SourceGraphic"
                in2="dispMap"
                scale="0"
                xChannelSelector="R"
                yChannelSelector="G"
                result="warped"
              />
              <feGaussianBlur ref={feBlurRef} in="warped" stdDeviation="0" />
            </filter>
          </defs>
        </svg>
      )}

      {/* Optical Caustics & Shockwave Surface Canvas (omitted in low tier) */}
      {effectiveWebGL && (
        <canvas ref={canvasRef} aria-hidden="true" className="tg-caustics-canvas" />
      )}

      {/* Content Layer with 28px optical bleed buffer */}
      <div className={`tg-content ${contentClassName}`} ref={contentRef}>
        {children}
      </div>
    </div>
  );
};
