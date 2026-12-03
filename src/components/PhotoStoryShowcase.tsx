import React, { useEffect, useRef, useState } from 'react';
import { Camera, Sparkles, X } from 'lucide-react';
import { PixelBloom } from './PixelBloom';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { LiquidGlassButton } from './LiquidGlassControls';
import { TerminalPopup } from './TerminalPopup';
import { useLocale } from '../lib/i18n';

const STORY_IMAGE =
  'https://about.cwa1e.top/%E6%9A%AE%E8%89%B2%E5%85%AC%E8%B7%AF%E4%B8%8A%E7%9A%84%E6%9C%88%E4%B8%8E%E8%90%BD%E6%97%A5.png';

export const PhotoStoryShowcase: React.FC = () => {
  const { locale, pick } = useLocale();
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [originRect, setOriginRect] = useState<DOMRect | null>(null);
  const [sourceHidden, setSourceHidden] = useState(false);

  const openPopup = () => {
    if (!cardRef.current) return;
    setOriginRect(cardRef.current.getBoundingClientRect());
    setOpen(true);
  };

  const closePopup = () => {
    setOpen(false);
  };

  return (
    <>
      <button
        ref={cardRef}
        type="button"
        aria-expanded={open}
        onClick={openPopup}
        style={{ opacity: sourceHidden ? 0 : 1 }}
        className="group block h-full w-full text-left transition-opacity duration-200 focus:outline-none"
        title={pick('查看风景摄影故事', 'View landscape photography story')}
      >
        <TactileLiquidGlassCard
          accentRgb={[56, 189, 248]}
          radius={20}
          opticalReveal
          revealOnView
          revealDelayMs={60}
          shockwave
          className="about-reveal flex h-full flex-col transition-transform group-hover:-translate-y-0.5"
          contentClassName="flex h-full flex-col"
        >
          <div className="flex h-full flex-col gap-2 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[9px] tracking-wider text-sky-600 dark:text-cyan-300">
                  {pick('摄影手记', 'PHOTOGRAPHY / FIELD NOTES')}
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {pick('风景摄影', 'Landscape Photography')}
                </h3>
              </div>
              <span className="rounded border border-sky-500/30 bg-sky-500/10 p-1.5 text-sky-600 dark:text-cyan-300">
                <Camera className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="relative h-24 overflow-hidden rounded-lg border border-sky-500/20 bg-slate-950">
              <img
                src={STORY_IMAGE}
                alt={pick('暮色公路上的月亮与落日', 'Moon and sunset on a twilight highway')}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
              <span className="absolute bottom-1.5 left-2 font-mono text-[9px] text-cyan-100">
                {pick('01 / 日月同辉', '01 / Sun & Moon Together')}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {pick(
                '在旅途中收集山川、云层与光线，也记下那些来不及按快门的瞬间。',
                'Collecting mountains, clouds, and light on the road — plus moments too fleeting for the shutter.'
              )}
            </p>
            <span className="mt-auto inline-flex items-center gap-1 font-mono text-[9px] text-slate-400 transition-colors group-hover:text-sky-600 dark:group-hover:text-cyan-300">
              {pick('点击阅读故事 →', 'CLICK TO VIEW STORY →')}
            </span>
          </div>
        </TactileLiquidGlassCard>
      </button>

      <PixelBloom
        open={open}
        originRect={originRect}
        onClose={closePopup}
        ariaLabel={pick('风景摄影故事', 'Landscape Photography Story')}
        targetWidth={720}
        targetHeight={600}
        lockScroll
        zIndex={95}
        backdropClassName="bg-slate-950/45 backdrop-blur-[3px]"
        panelClassName="border border-sky-300/40 dark:border-cyan-300/20"
        tactileGlass={{
          accentRgb: [56, 189, 248],
          svgRefraction: true,
          shockwave: true,
        }}
        onSourceVisibilityChange={setSourceHidden}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-sky-500/15 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2 font-mono">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-cyan-300">
              <Camera className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[10px] font-bold text-sky-700 dark:text-cyan-300">
                {pick('风景摄影', 'FIELD NOTES')}
              </div>
              <div className="text-[9px] text-slate-500">
                {pick('故事 01 · 日月同辉', '01 STORY · Sun & Moon Together')}
              </div>
            </div>
          </div>
          <LiquidGlassButton
            type="button"
            accent="rose"
            onClick={closePopup}
            className="h-8 w-8 shrink-0 rounded-full text-slate-500 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-300"
            aria-label={pick('收起风景摄影故事', 'Close photography story')}
            title={pick('收起', 'Close')}
          >
            <X className="h-4 w-4" />
          </LiquidGlassButton>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
          <div className="group relative overflow-hidden rounded-xl border border-sky-500/20 bg-slate-950">
            <img
              src={STORY_IMAGE}
              alt={pick('暮色公路上的月亮与落日', 'Moon and sunset on a twilight highway')}
              loading="lazy"
              className="aspect-[4/3] w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
            <span className="absolute left-3 top-3 rounded border border-white/15 bg-slate-950/70 px-2 py-0.5 font-mono text-[9px] text-cyan-200 backdrop-blur-md">
              {pick('AI 复原画面', 'AI RECONSTRUCTION')}
            </span>
            <div className="absolute bottom-3 left-3 right-3">
              <div className="font-mono text-[9px] text-cyan-200/80">
                {pick('海拔 963M · 公路尽头', 'ALT. 963M · End of the Highway')}
              </div>
              <h2 className="mt-1 text-lg font-bold text-white">
                {pick('日月同辉', 'Sun & Moon Together')}
              </h2>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2 font-mono text-[9px] text-sky-600 dark:text-cyan-300">
              <Sparkles className="h-3 w-3" />
              {pick('一帧画面 · 一段记忆', 'ONE FRAME / ONE MEMORY')}
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {pick(
                '旅途中遇到了日月同辉的一幕。受限于车内空间和高速路况，当时很难拍出满意的照片，于是我用 AI 复原了那个画面：后视镜里，月亮低悬在空中；前方，夕阳正沉入地平线。',
                'On a road trip I witnessed the sun and moon sharing the sky. Trapped inside a moving car on the highway, I could not capture a clean shot — so I reconstructed the memory with AI: the moon hanging low in the rearview mirror, while the sunset sinks into the horizon ahead.'
              )}
            </p>
            <p className="border-l-2 border-sky-400/40 pl-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {pick(
                '像是周而复始的生命，绵绵不息。或许，这就是旅行的意义。',
                'Like an endless cycle of life. Perhaps that is what traveling is all about.'
              )}
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(locale === 'en'
                ? ['Road Trip', 'Sun & Moon', 'AI Reconstruction', 'Landscape']
                : ['旅途', '日月同辉', 'AI 复原', '风景摄影']
              ).map((tag) => (
                <span
                  key={tag}
                  className="rounded border border-sky-400/20 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[9px] text-sky-700 dark:text-cyan-200"
                >
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-sky-500/15 px-4 py-2 font-mono text-[9px] text-slate-500">
          <span>{pick('摄影手记 01', '[EOF] field note 01')}</span>
          <span>{pick('点击空白处关闭', 'click outside to close')}</span>
        </div>
      </PixelBloom>
    </>
  );
};

export const TerminalPhotoStoryShowcase: React.FC = () => {
  const { locale, pick } = useLocale();
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [originRect, setOriginRect] = useState<DOMRect | null>(null);
  const [sourceHidden, setSourceHidden] = useState(false);

  useEffect(
    () => () => {
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
    },
    []
  );

  const openPopup = () => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (cardRef.current) {
      setOriginRect(cardRef.current.getBoundingClientRect());
    }
    setSourceHidden(true);
    setOpen(true);
  };

  const closePopup = () => {
    setOpen(false);
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
    }
    revealTimerRef.current = window.setTimeout(() => {
      setSourceHidden(false);
      revealTimerRef.current = null;
    }, 200);
  };

  return (
    <>
      <button
        ref={cardRef}
        type="button"
        onClick={openPopup}
        style={{ opacity: sourceHidden ? 0 : 1 }}
        className="group flex h-full flex-col gap-2 rounded-xl border border-sky-500/30 bg-white/40 p-3 text-left transition-opacity duration-200 hover:border-sky-400/60 hover:bg-sky-500/5 dark:bg-slate-950/50"
        title={pick('查看风景摄影', 'View landscape photography')}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[9px] tracking-wider text-sky-700 dark:text-cyan-300">
              {pick('摄影手记', 'FIELD NOTES')}
            </div>
            <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {pick('风景摄影', 'Landscape Photography')}
            </h3>
          </div>
          <span className="rounded border border-sky-500/30 bg-sky-500/10 p-1.5 text-sky-600 dark:text-cyan-300">
            <Camera className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="relative h-24 overflow-hidden rounded-lg border border-sky-500/20 bg-slate-950">
          <img
            src={STORY_IMAGE}
            alt={pick('暮色公路上的月亮与落日', 'Moon and sunset on a twilight highway')}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
          <span className="absolute bottom-1.5 left-2 font-mono text-[9px] text-cyan-100">
            {pick('01 / 日月同辉', '01 / Sun & Moon Together')}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
          {pick(
            '在旅途中收集山川、云层与光线，也记下那些来不及按快门的瞬间。',
            'Collecting mountains, clouds, and light on the road — plus moments too fleeting for the shutter.'
          )}
        </p>
        <span className="mt-auto font-mono text-[9px] text-sky-600 transition-colors group-hover:text-sky-500 dark:text-cyan-300">
          $ cat field-note-01.md <span className="animate-pulse">_</span>
        </span>
      </button>

      <TerminalPopup
        open={open}
        originRect={originRect}
        onClose={closePopup}
        accent="sky"
        icon={<Camera className="h-3.5 w-3.5" />}
        title="carlos@libai:~/about/photography"
        subtitle={pick('故事 01 · 摄影手记', '01 STORY · FIELD NOTES')}
        footerLeft={pick('摄影手记 01', '[EOF] field note 01')}
        targetHeight={600}
      >
        <div className="group relative overflow-hidden rounded-lg border border-sky-500/25 bg-slate-950">
          <img
            src={STORY_IMAGE}
            alt={pick('暮色公路上的月亮与落日', 'Moon and sunset on a twilight highway')}
            loading="lazy"
            className="aspect-[4/3] w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
          <span className="absolute left-3 top-3 rounded border border-white/15 bg-slate-950/70 px-2 py-0.5 font-mono text-[9px] text-cyan-200 backdrop-blur-md">
            {pick('AI 复原画面', 'AI RECONSTRUCTION')}
          </span>
          <div className="absolute bottom-3 left-3 right-3">
            <div className="font-mono text-[9px] text-cyan-200/80">
              {pick('海拔 963M · 公路尽头', 'ALT. 963M · End of the Highway')}
            </div>
            <h2 className="mt-1 text-lg font-bold text-white">
              {pick('日月同辉', 'Sun & Moon Together')}
            </h2>
          </div>
        </div>

        <div className="mt-4 space-y-3 font-mono">
          <div className="flex items-center gap-2 text-[9px] text-sky-700 dark:text-cyan-300">
            <Sparkles className="h-3 w-3" />
            {pick('一帧画面 · 一段记忆', 'ONE FRAME / ONE MEMORY')}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {pick(
              '旅途中遇到了日月同辉的一幕。受限于车内空间和高速路况，当时很难拍出满意的照片，于是我用 AI 复原了那个画面：后视镜里，月亮低悬在空中；前方，夕阳正沉入地平线。',
              'On a road trip I witnessed the sun and moon sharing the sky. Trapped inside a moving car on the highway, I could not capture a clean shot — so I reconstructed the memory with AI: the moon hanging low in the rearview mirror, while the sunset sinks into the horizon ahead.'
            )}
          </p>
          <p className="border-l-2 border-sky-400/40 pl-3 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {pick(
              '像是周而复始的生命，绵绵不息。或许，这就是旅行的意义。',
              'Like an endless cycle of life. Perhaps that is what traveling is all about.'
            )}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(locale === 'en'
              ? ['Travel', 'Sun & Moon', 'AI Reconstruction', 'Landscape']
              : ['旅行', '日月同辉', 'AI 复原', '风景摄影']
            ).map((tag) => (
              <span
                key={tag}
                className="rounded border border-sky-400/20 bg-sky-500/10 px-1.5 py-0.5 text-[9px] text-sky-700 dark:text-cyan-200"
              >
                #{tag}
              </span>
            ))}
          </div>
        </div>
      </TerminalPopup>
    </>
  );
};
