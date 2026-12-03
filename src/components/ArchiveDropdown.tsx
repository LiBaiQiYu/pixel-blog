import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Check, ChevronDown } from 'lucide-react';
import { LiquidGlassButton } from './LiquidGlassControls';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { useLocale } from '../lib/i18n';

export interface ArchiveBucket {
  ym: string;
  label: string;
  count: number;
}

export interface ArchiveGroup {
  year: string;
  total: number;
  months: ArchiveBucket[];
}

interface ArchiveDropdownProps {
  value: string;
  total: number;
  groups: ArchiveGroup[];
  activeLabel: string;
  onChange: (value: string) => void;
}

interface MenuLayout {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  opensUpward: boolean;
}

export const ArchiveDropdown: React.FC<ArchiveDropdownProps> = ({
  value,
  total,
  groups,
  activeLabel,
  onChange,
}) => {
  const { locale, pick } = useLocale();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [layout, setLayout] = useState<MenuLayout | null>(null);

  const updateLayout = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(
      Math.max(rect.width, 280),
      Math.min(350, viewportWidth - 24)
    );
    const left = Math.min(
      Math.max(rect.left, 12),
      Math.max(12, viewportWidth - width - 12)
    );
    let top = rect.bottom + 8;
    let maxHeight = Math.min(340, viewportHeight - top - 12);
    let opensUpward = false;

    if (maxHeight < 180) {
      opensUpward = true;
      maxHeight = Math.min(340, rect.top - 20);
      top = Math.max(12, rect.top - maxHeight - 8);
    }

    setLayout({ left, top, width, maxHeight, opensUpward });
  }, []);

  const openMenu = () => {
    setMounted(true);
    setOpen(true);
    updateLayout();
  };

  const closeMenu = () => {
    setOpen(false);
  };

  const toggleMenu = () => {
    if (open) closeMenu();
    else openMenu();
  };

  const select = (next: string) => {
    onChange(next);
    closeMenu();
  };

  useEffect(() => {
    if (!mounted) return;

    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      closeMenu();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateLayout);
    window.addEventListener('scroll', updateLayout, true);

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('scroll', updateLayout, true);
    };
  }, [mounted, updateLayout]);

  useLayoutEffect(() => {
    if (mounted) updateLayout();
  }, [mounted, updateLayout]);

  return (
    <>
      <LiquidGlassButton
        elementRef={triggerRef}
        type="button"
        accent="sky"
        active={open}
        onClick={toggleMenu}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex min-h-[38px] min-w-[200px] max-w-[260px] rounded-full px-4 py-2 font-mono text-xs ${
          open
            ? 'text-sky-700 font-semibold dark:text-cyan-200'
            : 'text-slate-700 dark:text-slate-200'
        }`}
        contentClassName="w-full justify-between gap-2"
        title="展开年月归档"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Calendar className="h-3 w-3 shrink-0 text-sky-500" />
          <span className="truncate">{activeLabel}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-sky-500' : ''
          }`}
        />
      </LiquidGlassButton>

      {mounted &&
        layout &&
        createPortal(
          <div
            ref={panelRef}
            role="listbox"
            aria-label="年月归档"
            className={`fixed z-[70] ${open ? '' : 'pointer-events-none'}`}
            style={{
              left: layout.left,
              top: layout.top,
              width: layout.width,
              maxHeight: layout.maxHeight,
            }}
          >
            <TactileLiquidGlassCard
              visible={open}
              onAfterLeave={() => setMounted(false)}
              accentRgb={[56, 189, 248]}
              radius={20}
              origin={layout.opensUpward ? 'bottom' : 'top'}
              opticalReveal
              shockwave
            >
              <div className="p-3">
                <div className="mb-2 flex items-center justify-between px-1 font-mono text-[10px] text-slate-400 dark:text-slate-400">
                  <span>{pick('年月归档', 'ARCHIVE')}</span>
                  <span>{pick(`${total} 篇`, `${total} POSTS`)}</span>
                </div>

                <div
                  className="space-y-2 overflow-y-auto pr-1"
                  style={{ maxHeight: Math.max(0, layout.maxHeight - 44) }}
                >
                  <button
                    type="button"
                    onClick={() => select('ALL')}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs transition-colors ${
                      value === 'ALL'
                        ? 'border-sky-400/45 bg-sky-500/12 font-semibold text-sky-700 dark:border-cyan-300/35 dark:bg-cyan-400/12 dark:text-cyan-200'
                        : 'border-transparent bg-white/30 text-slate-600 hover:border-sky-400/30 hover:bg-white/55 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {value === 'ALL' ? (
                        <Check className="h-3.5 w-3.5 text-sky-500 dark:text-cyan-300" />
                      ) : (
                        <span className="h-3.5 w-3.5" />
                      )}
                      {pick('全部归档', 'All Archives')}
                    </span>
                    <span className="text-[11px] text-slate-400">{total}</span>
                  </button>

                  {groups.map((group) => (
                    <div
                      key={group.year}
                      className="border-t border-sky-400/15 pt-2 first:border-t-0 first:pt-0 dark:border-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => select(group.year)}
                        className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                          value === group.year
                            ? 'bg-sky-500/15 font-semibold text-sky-700 dark:bg-cyan-400/15 dark:text-cyan-200'
                            : 'text-slate-600 hover:bg-white/45 dark:text-slate-300 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="font-bold">
                          {pick(`${group.year} 年`, group.year)}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {pick(`全年 ${group.total} 篇`, `${group.total} posts`)}
                        </span>
                      </button>

                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {group.months.map((bucket) => {
                          const monthIdx = Number(bucket.ym.slice(5)) - 1;
                          const enMonths = [
                            'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                            'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
                          ];
                          const monthLabel =
                            locale === 'en'
                              ? (enMonths[monthIdx] ?? bucket.ym.slice(5))
                              : `${monthIdx + 1} 月`;
                          const active = value === bucket.ym;
                          return (
                            <button
                              key={bucket.ym}
                              type="button"
                              onClick={() => select(bucket.ym)}
                              className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                                active
                                  ? 'border-sky-400/50 bg-sky-500/15 font-semibold text-sky-700 dark:border-cyan-300/40 dark:bg-cyan-400/15 dark:text-cyan-200'
                                  : 'border-slate-300/50 bg-white/35 text-slate-600 hover:border-sky-400/35 hover:bg-white/60 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]'
                              }`}
                            >
                              <span>{monthLabel}</span>
                              <span className="text-[10px] text-slate-400">
                                {bucket.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </TactileLiquidGlassCard>
          </div>,
          document.body
        )}
    </>
  );
};
