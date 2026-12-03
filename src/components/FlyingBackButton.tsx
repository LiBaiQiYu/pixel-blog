import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { LiquidGlassButton } from './LiquidGlassControls';
import { useLocale } from '../lib/i18n';
import { getSharedLiquidGlass } from '../lib/liquid-glass/shared-renderer';

interface FlyingBackButtonProps {
  visible: boolean;
  docked: boolean;
  originRef: React.RefObject<HTMLElement | null>;
  dockRef: React.RefObject<HTMLElement | null>;
  onClick: () => void;
}

/**
 * Single elastic back button that flies between the article action bar
 * (origin) and the left side of the sticky navbar (dock), with a
 * spring-like overshoot easing. Scroll down = merge into navbar,
 * scroll back to top = return to its original spot.
 */
export const FlyingBackButton: React.FC<FlyingBackButtonProps> = ({
  visible,
  docked,
  originRef,
  dockRef,
  onClick,
}) => {
  const { pick } = useLocale();
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);
  const rafRef = useRef(0);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const update = useCallback(() => {
    const el = docked ? dockRef.current : originRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 && rect.height < 2) return;
    const btnHeight = buttonRef.current?.offsetHeight ?? 40;
    const y = rect.top + (rect.height - btnHeight) / 2;

    setPos((prev) => {
      if (
        prev &&
        Math.abs(prev.x - rect.left) < 0.5 &&
        Math.abs(prev.y - y) < 0.5
      ) {
        return prev;
      }
      return { x: rect.left, y };
    });
  }, [docked, dockRef, originRef]);

  // First measure happens without transition so the button does not fly in from 0,0
  useLayoutEffect(() => {
    if (!visible) {
      setReady(false);
      return;
    }
    rafRef.current = requestAnimationFrame(() => {
      update();
      setReady(true);
    });
    return () => cancelAnimationFrame(rafRef.current);
  }, [visible, update]);

  // Keep glued to the anchor while scrolling / resizing
  useLayoutEffect(() => {
    if (!visible) return;
    let ticking = false;
    const measure = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        update();
      });
    };
    const onResize = () => {
      setReady(false);
      requestAnimationFrame(() => {
        update();
        setReady(true);
      });
    };
    update();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', onResize);
    };
  }, [visible, update]);

  // Re-measure when dock state flips and keep WebGL backdrop fresh during the 460ms flight
  useLayoutEffect(() => {
    if (!visible) return;
    update();
  }, [docked, visible, update]);

  useEffect(() => {
    if (!visible || !ready) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      getSharedLiquidGlass().markDirty();
      if (now - start < 520) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [docked, visible, ready]);

  if (!visible || !pos) return null;

  return (
    <div
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        transition: ready
          ? 'transform 460ms cubic-bezier(0.34, 1.56, 0.64, 1)'
          : 'none',
      }}
      className="fixed left-0 top-0 z-50 will-change-transform"
    >
      <LiquidGlassButton
        elementRef={buttonRef}
        type="button"
        accent="sky"
        refractPage
        onClick={onClick}
        title={pick('返回文章列表', 'Back to Posts')}
        className={`h-9 sm:h-10 px-3 sm:px-4 rounded-full text-xs sm:text-[13px] font-mono font-semibold ${
          docked
            ? 'text-slate-800 dark:text-slate-100 [text-shadow:0_1px_6px_rgba(255,255,255,0.7)] dark:[text-shadow:0_1px_8px_rgba(2,6,23,0.75)]'
            : 'text-slate-800 dark:text-slate-100'
        } hover:text-sky-600 dark:hover:text-cyan-300`}
        contentClassName="gap-1.5 whitespace-nowrap"
      >
        <ArrowLeft className="w-4 h-4 text-sky-500 dark:text-cyan-300 shrink-0" />
        <span className={docked ? 'hidden sm:inline' : ''}>
          {pick('返回列表', 'Back')}
        </span>
      </LiquidGlassButton>
    </div>
  );
};
