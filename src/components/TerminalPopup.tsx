import React from 'react';
import { X } from 'lucide-react';
import { PixelBloom } from './PixelBloom';
import { useLocale } from '../lib/i18n';

type Accent = 'sky' | 'emerald';

const ACCENTS: Record<
  Accent,
  {
    accentRgb: [number, number, number];
    panel: string;
    header: string;
    icon: string;
    title: string;
    close: string;
    shadow: string;
  }
> = {
  sky: {
    accentRgb: [56, 189, 248],
    panel:
      'border-sky-500/35 bg-white/95 text-slate-700 dark:border-sky-400/30 dark:bg-slate-950/95 dark:text-slate-300',
    header:
      'border-sky-500/20 bg-sky-50/75 dark:border-sky-400/20 dark:bg-sky-500/5',
    icon:
      'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:border-sky-400/30 dark:text-cyan-300',
    title: 'text-sky-800 dark:text-cyan-300',
    close:
      'border-sky-500/30 text-sky-700 hover:bg-sky-500/10 dark:border-sky-400/30 dark:text-cyan-300',
    shadow: 'shadow-sky-950/20 dark:shadow-sky-950/50',
  },
  emerald: {
    accentRgb: [52, 211, 153],
    panel:
      'border-emerald-500/35 bg-white/95 text-slate-700 dark:border-emerald-400/30 dark:bg-slate-950/95 dark:text-slate-300',
    header:
      'border-emerald-500/20 bg-emerald-50/75 dark:border-emerald-400/20 dark:bg-emerald-500/5',
    icon:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-300',
    title: 'text-emerald-800 dark:text-emerald-300',
    close:
      'border-emerald-500/30 text-emerald-700 hover:bg-emerald-500/10 dark:border-emerald-400/30 dark:text-emerald-300',
    shadow: 'shadow-emerald-950/20 dark:shadow-emerald-950/50',
  },
};

interface TerminalPopupProps {
  open: boolean;
  originRect: DOMRect | null;
  onClose: () => void;
  accent: Accent;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  footerLeft: string;
  targetHeight?: number;
  children: React.ReactNode;
}

export const TerminalPopup: React.FC<TerminalPopupProps> = ({
  open,
  originRect,
  onClose,
  accent,
  icon,
  title,
  subtitle,
  footerLeft,
  targetHeight = 600,
  children,
}) => {
  const { pick } = useLocale();
  const styles = ACCENTS[accent];

  return (
    <PixelBloom
      open={open}
      originRect={originRect}
      onClose={onClose}
      ariaLabel={title}
      targetHeight={targetHeight}
      lockScroll
      panelClassName={`border ${styles.panel} ${styles.shadow}`}
      tactileGlass={{
        accentRgb: styles.accentRgb,
        svgRefraction: false,
        shockwave: true,
      }}
    >
      <div
        className={`flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 ${styles.header}`}
      >
        <div className="flex min-w-0 items-center gap-2 font-mono">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${styles.icon}`}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <div className={`truncate text-[11px] font-bold ${styles.title}`}>
              {title}
            </div>
            {subtitle && (
              <div className="text-[9px] text-slate-500 dark:text-slate-500">
                {subtitle}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={`shrink-0 rounded border p-1.5 transition-colors ${styles.close}`}
          aria-label={pick(`关闭${title}`, `Close ${title}`)}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
        {children}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-300/60 px-4 py-2 font-mono text-[9px] text-slate-500 dark:border-white/10 dark:text-slate-500">
        <span>{footerLeft}</span>
        <span>{pick('按 ESC 或点击空白处关闭', 'ESC / click outside to close')}</span>
      </div>
    </PixelBloom>
  );
};
