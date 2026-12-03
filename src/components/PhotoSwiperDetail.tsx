'use client';

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Zoom } from 'swiper/modules';
import type { Swiper as SwiperClass } from 'swiper';
import 'swiper/css';
import 'swiper/css/zoom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Info,
  Maximize,
  MessageSquare,
  Minus,
  Plus,
  Share2,
  Smile,
  X,
} from 'lucide-react';
import type { GalleryPhoto } from '../types/gallery';
import type { ThemeMode } from '../types/blog';
import { recordPhotoView } from '../lib/photo-engagement';
import { PhotoReactions } from './PhotoReactions';
import {
  PhotoSlideContent,
  type PhotoReadyState,
} from './PhotoSlideContent';
import { PhotoCommentsModal } from './PhotoCommentsModal';
import { PhotoInfoPanel } from './PhotoInfoPanel';
import { LiquidGlassBar, LiquidGlassButton } from './LiquidGlassControls';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { pixelAudio } from '../utils/sound';
import { localizePhoto, useLocale } from '../lib/i18n';

interface PhotoSwiperDetailProps {
  photo: GalleryPhoto;
  photos: GalleryPhoto[];
  theme: ThemeMode;
  onClose: () => void;
  onActiveChange?: (id: string) => void;
}

export const PhotoSwiperDetail: React.FC<PhotoSwiperDetailProps> = ({
  photo,
  photos,
  theme,
  onClose,
  onActiveChange,
}) => {
  const { locale, pick } = useLocale();
  const initialIndex = Math.max(
    0,
    photos.findIndex((item) => item.id === photo.id)
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomReady, setZoomReady] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const [infoClosing, setInfoClosing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [reactionsClosing, setReactionsClosing] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<'copied' | 'failed' | null>(null);
  const [photoViews, setPhotoViews] = useState<number | null>(null);
  const [photoCommentCount, setPhotoCommentCount] = useState(0);
  const swiperRef = useRef<SwiperClass | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const infoTimerRef = useRef<number | null>(null);
  const reactionTimerRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const reactionDockRef = useRef<HTMLDivElement | null>(null);
  const closingRef = useRef(false);
  const activePhoto = photos[activeIndex] ?? photo;

  const closeViewer = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    pixelAudio.playViewerClose();
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(onClose, 340);
  };

  useEffect(() => {
    if (photos.length < 2) return;

    const previous = photos[(activeIndex - 1 + photos.length) % photos.length];
    const next = photos[(activeIndex + 1) % photos.length];
    [previous, next].forEach((item) => {
      if (!item?.medium) return;
      const image = new Image();
      image.decoding = 'async';
      image.src = item.medium;
    });
  }, [activeIndex, photos]);

  const handleSlideReady = useCallback(
    (index: number, state: PhotoReadyState) => {
      if (index !== activeIndex) return;
      setZoomReady(state.original || (state.failed && state.medium));
    },
    [activeIndex]
  );

  useEffect(() => {
    const swiper = swiperRef.current;
    if (!swiper) return;
    if (zoomReady) {
      swiper.zoom.enable();
      return;
    }
    if (swiper.zoom.scale > 1) swiper.zoom.out();
    swiper.zoom.disable();
  }, [zoomReady]);

  const zoomAtPoint = (next: number, pageX: number, pageY: number) => {
    const swiper = swiperRef.current;
    if (!swiper || !zoomReady) return;
    if (next <= 1.01) {
      swiper.zoom.out();
      return;
    }

    const slide = swiper.slides[swiper.activeIndex];
    const wrap = slide?.querySelector<HTMLElement>('.swiper-zoom-container');
    const image = wrap?.querySelector<HTMLElement>(
      'picture, img, svg, canvas, .swiper-zoom-target'
    );
    if (!wrap || !image) return;

    const slideRect = slide.getBoundingClientRect();
    const imageTransform = window.getComputedStyle(image).transform;
    const imageMatrix =
      imageTransform === 'none'
        ? new DOMMatrix()
        : new DOMMatrix(imageTransform);
    const wrapTransform = window.getComputedStyle(wrap).transform;
    const wrapMatrix =
      wrapTransform === 'none'
        ? new DOMMatrix()
        : new DOMMatrix(wrapTransform);
    const currentScale = imageMatrix.a || 1;
    const baseWidth = image.offsetWidth;
    const baseHeight = image.offsetHeight;
    if (!baseWidth || !baseHeight) return;

    const cursorX =
      pageX - (slideRect.left + window.scrollX) - slideRect.width / 2;
    const cursorY =
      pageY - (slideRect.top + window.scrollY) - slideRect.height / 2;
    const ratio = next / currentScale;
    let targetX = cursorX * (1 - ratio) + wrapMatrix.e * ratio;
    let targetY = cursorY * (1 - ratio) + wrapMatrix.f * ratio;

    const minX = Math.min(
      slideRect.width / 2 - (baseWidth * next) / 2,
      0
    );
    const minY = Math.min(
      slideRect.height / 2 - (baseHeight * next) / 2,
      0
    );
    targetX = Math.max(minX, Math.min(-minX, targetX));
    targetY = Math.max(minY, Math.min(-minY, targetY));

    const previousRatio = wrap.getAttribute('data-swiper-zoom');
    wrap.setAttribute('data-swiper-zoom', String(next));
    try {
      const zoomIn = swiper.zoom.in as unknown as (event: {
        target: Element;
        pageX: number;
        pageY: number;
      }) => void;
      zoomIn({ target: image, pageX, pageY });
      wrap.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`;
    } finally {
      if (previousRatio === null) {
        wrap.removeAttribute('data-swiper-zoom');
      } else {
        wrap.setAttribute('data-swiper-zoom', previousRatio);
      }
    }
  };

  const zoomBy = (delta: number) => {
    const swiper = swiperRef.current;
    if (!swiper || !zoomReady) return;
    const current = swiper.zoom.scale || zoomScale;
    const next = Math.min(6, Math.max(1, current + delta));
    const slide = swiper.slides[swiper.activeIndex];
    if (!slide) return;
    const rect = slide.getBoundingClientRect();
    zoomAtPoint(
      next,
      rect.left + rect.width / 2 + window.scrollX,
      rect.top + rect.height / 2 + window.scrollY
    );
  };

  const resetZoom = () => {
    swiperRef.current?.zoom.out();
  };

  const closeReactions = () => {
    if (!reactionsOpen || reactionsClosing) return;
    setReactionsClosing(true);
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => {
      setReactionsOpen(false);
      setReactionsClosing(false);
    }, 160);
  };

  const toggleReactions = () => {
    pixelAudio.playClick();
    if (reactionsOpen) {
      closeReactions();
    } else {
      setReactionsClosing(false);
      setReactionsOpen(true);
    }
  };

  useEffect(() => {
    pixelAudio.playViewerOpen();
    return () => {
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    };
  }, []);

  const finishInfoClose = useCallback(() => {
    if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
    infoTimerRef.current = null;
    setInfoOpen(false);
    setInfoClosing(false);
  }, []);

  const toggleInfo = () => {
    if (infoOpen && !infoClosing) {
      setInfoClosing(true);
      pixelAudio.playInfoClose();
      if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
      infoTimerRef.current = window.setTimeout(finishInfoClose, 260);
    } else {
      if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
      setInfoClosing(false);
      setInfoOpen(true);
      pixelAudio.playInfoOpen();
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    let copied = false;

    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      try {
        const field = document.createElement('textarea');
        field.value = url;
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        copied = document.execCommand('copy');
        field.remove();
      } catch {
        copied = false;
      }
    }

    if (copied) {
      pixelAudio.playCopy();
      setShareFeedback('copied');
    } else {
      pixelAudio.playCommentError();
      setShareFeedback('failed');
    }

    if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current);
    shareTimerRef.current = window.setTimeout(
      () => setShareFeedback(null),
      2000
    );
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (event: WheelEvent) => {
      const swiper = swiperRef.current;
      if (!swiper) return;
      event.preventDefault();
      if (!zoomReady) return;
      const current = swiper.zoom.scale || 1;
      const next = Math.min(
        6,
        Math.max(1, current + (event.deltaY < 0 ? 0.25 : -0.25))
      );
      zoomAtPoint(next, event.pageX, event.pageY);
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [zoomReady]);

  useEffect(() => {
    const controller = new AbortController();
    setCommentsOpen(false);
    setPhotoViews(null);
    setPhotoCommentCount(0);

    recordPhotoView(activePhoto.id, controller.signal)
      .then((stats) => {
        setPhotoViews(stats.views);
        setPhotoCommentCount(stats.comments);
      })
      .catch(() => {
        // Keep counters hidden when the stats API is unavailable.
      });

    return () => controller.abort();
  }, [activePhoto.id]);

  useEffect(() => {
    if (zoomScale > 1.01) closeReactions();
  }, [zoomScale]);

  useEffect(() => {
    if (commentsOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && reactionsOpen) {
        event.preventDefault();
        closeReactions();
        return;
      }
      if (event.key === 'Escape' && infoOpen && !infoClosing) {
        event.preventDefault();
        toggleInfo();
        return;
      }
      if (reactionsOpen) return;
      if (event.key === 'Escape') {
        closeViewer();
        return;
      }
      if (event.key === 'ArrowLeft') {
        swiperRef.current?.slidePrev();
      } else if (event.key === 'ArrowRight') {
        swiperRef.current?.slideNext();
      } else if (event.key === '+' || event.key === '=') {
        zoomBy(0.25);
      } else if (event.key === '-' || event.key === '_') {
        zoomBy(-0.25);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commentsOpen, infoClosing, infoOpen, onClose, reactionsOpen, zoomReady]);

  const handleViewportClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const swiper = swiperRef.current;
    const target = event.target as Element;
    if (
      reactionsOpen ||
      !swiper ||
      swiper.zoom.scale > 1 ||
      swiper.allowClick === false ||
      event.detail > 1 ||
      target.closest('button, a, input, textarea, video')
    ) {
      return;
    }

    const rect = swiper.el.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x < rect.width * 0.22) {
      swiper.slidePrev();
    } else if (x > rect.width * 0.78) {
      swiper.slideNext();
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[70] flex flex-col backdrop-blur-2xl ${
        closing ? 'photo-viewer-exit' : 'photo-viewer-enter'
      } ${
        theme === 'dark' ? 'bg-slate-950/95' : 'bg-slate-50/95'
      }`}
    >
      <div className="shrink-0 px-3 pt-3 sm:px-4 sm:pt-3">
        <LiquidGlassBar className="px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <LiquidGlassButton
              type="button"
              accent="rose"
              onClick={closeViewer}
              className="h-9 w-9 shrink-0 rounded-full text-slate-700 hover:text-rose-500 dark:text-slate-200 dark:hover:text-rose-300"
              title={pick('关闭 (Esc)', 'Close (Esc)')}
              aria-label={pick('关闭 (Esc)', 'Close (Esc)')}
            >
              <X className="h-4 w-4" />
            </LiquidGlassButton>
            <span className="whitespace-nowrap rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-700 dark:border-cyan-300/20 dark:bg-cyan-400/10 dark:text-cyan-200">
              {activeIndex + 1} / {photos.length}
            </span>
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-300"
              title={pick('查看次数', 'Views')}
            >
              <Eye className="h-3.5 w-3.5 text-sky-500 dark:text-cyan-300" />
              <span className="tabular-nums">
                {photoViews === null
                  ? '--'
                  : photoViews.toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN')}
              </span>
            </span>
            <span className="hidden truncate font-mono text-xs font-medium text-slate-700 dark:text-slate-200 md:block">
              {localizePhoto(activePhoto, locale).title}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LiquidGlassButton
              type="button"
              accent="neutral"
              onClick={() => zoomBy(-0.25)}
              disabled={!zoomReady}
              className="hidden h-9 w-9 rounded-full text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 sm:inline-flex"
              title={pick('缩小 (-)', 'Zoom Out (-)')}
              aria-label={pick('缩小', 'Zoom out')}
            >
              <Minus className="h-4 w-4" />
            </LiquidGlassButton>
            <LiquidGlassButton
              type="button"
              accent="neutral"
              onClick={resetZoom}
              className="h-9 min-w-[4.5rem] rounded-full px-3.5 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200"
              contentClassName="gap-1.5"
              title={pick('重置缩放 (双击)', 'Reset Zoom (double-click)')}
            >
              <Maximize className="h-3.5 w-3.5" />
              {Math.round(zoomScale * 100)}%
            </LiquidGlassButton>
            <LiquidGlassButton
              type="button"
              accent="neutral"
              onClick={() => zoomBy(0.25)}
              disabled={!zoomReady}
              className="hidden h-9 w-9 rounded-full text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 sm:inline-flex"
              title={pick('放大 (+)', 'Zoom In (+)')}
              aria-label={pick('放大', 'Zoom in')}
            >
              <Plus className="h-4 w-4" />
            </LiquidGlassButton>

            <LiquidGlassButton
              type="button"
              data-custom-sound
              accent={
                shareFeedback === 'copied'
                  ? 'emerald'
                  : shareFeedback === 'failed'
                    ? 'rose'
                    : 'sky'
              }
              active={Boolean(shareFeedback)}
              onClick={() => void handleShare()}
              className={`h-9 rounded-full px-3 font-mono text-xs ${
                shareFeedback === 'copied'
                  ? 'share-button-copied text-emerald-600 dark:text-emerald-200'
                  : shareFeedback === 'failed'
                    ? 'share-button-copied text-rose-600 dark:text-rose-200'
                    : 'text-slate-700 hover:text-sky-600 dark:text-slate-200 dark:hover:text-cyan-300'
              }`}
              contentClassName="gap-1.5"
              title={
                shareFeedback === 'copied'
                  ? pick('图片链接已复制', 'Photo link copied')
                  : shareFeedback === 'failed'
                    ? pick('复制失败，请手动复制地址栏', 'Copy failed, please copy URL manually')
                    : pick('分享图片', 'Share photo')
              }
              aria-label={
                shareFeedback === 'copied'
                  ? pick('图片链接已复制', 'Photo link copied')
                  : shareFeedback === 'failed'
                    ? pick('复制失败', 'Copy failed')
                    : pick('分享图片', 'Share photo')
              }
            >
              {shareFeedback === 'copied' ? (
                <Check className="share-copy-icon h-4 w-4" />
              ) : shareFeedback === 'failed' ? (
                <X className="share-copy-icon h-4 w-4" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
              <span
                className={`share-copy-label overflow-hidden whitespace-nowrap text-[11px] ${
                  shareFeedback ? 'share-copy-label-visible' : ''
                }`}
              >
                {shareFeedback === 'copied'
                  ? pick('已复制', 'Copied')
                  : shareFeedback === 'failed'
                    ? pick('复制失败', 'Failed')
                    : ''}
              </span>
              <span className="sr-only" role="status" aria-live="polite">
                {shareFeedback === 'copied'
                  ? pick('图片链接已复制', 'Photo link copied')
                  : shareFeedback === 'failed'
                    ? pick('复制失败', 'Copy failed')
                    : ''}
              </span>
            </LiquidGlassButton>

            <LiquidGlassButton
              type="button"
              accent="sky"
              active={infoOpen && !infoClosing}
              onClick={toggleInfo}
              className={`h-9 w-9 rounded-full ${
                infoOpen && !infoClosing
                  ? 'text-sky-600 dark:text-cyan-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title={pick('照片信息', 'Photo info')}
              aria-label={pick('照片信息', 'Photo info')}
            >
              <Info className="h-4 w-4" />
            </LiquidGlassButton>
          </div>
        </LiquidGlassBar>
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          ref={stageRef}
          className="group relative min-h-0 flex-1 overflow-hidden"
          onClick={handleViewportClick}
        >
          <Swiper
            modules={[Zoom]}
            onSwiper={(swiper) => {
              swiperRef.current = swiper;
              swiper.zoom.disable();
            }}
            initialSlide={initialIndex}
            loop={photos.length > 1}
            slidesPerView={1}
            speed={320}
            zoom={{
              maxRatio: 6,
              minRatio: 1,
              toggle: true,
            }}
            onSlideChange={(swiper) => {
              if (closingRef.current) return;
              const nextIndex = swiper.realIndex;
              setActiveIndex(nextIndex);
              setZoomScale(1);
              setZoomReady(false);
              setReactionsOpen(false);
              onActiveChange?.(photos[nextIndex]?.id ?? photo.id);
            }}
            onZoomChange={(_, scale) => setZoomScale(scale)}
            className="h-full w-full"
          >
            {photos.map((item, index) => (
              <SwiperSlide key={item.id} className="!h-full">
                <PhotoSlideContent
                  photo={item}
                  active={index === activeIndex}
                  highQuality={
                    index === activeIndex ||
                    index === (activeIndex + 1) % photos.length ||
                    index === (activeIndex - 1 + photos.length) % photos.length
                  }
                  controlsVisible={zoomScale <= 1.01}
                  onReadyChange={(state) => handleSlideReady(index, state)}
                />
              </SwiperSlide>
            ))}
          </Swiper>

          {zoomScale <= 1 && (
            <>
              <div className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-20 items-center justify-start bg-gradient-to-r from-slate-950/15 to-transparent pl-2 opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:from-slate-950/35 sm:flex">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/55 text-white shadow-lg backdrop-blur">
                  <ChevronLeft className="h-5 w-5" />
                </span>
              </div>
              <div className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden w-20 items-center justify-end bg-gradient-to-l from-slate-950/15 to-transparent pr-2 opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:from-slate-950/35 sm:flex">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/55 text-white shadow-lg backdrop-blur">
                  <ChevronRight className="h-5 w-5" />
                </span>
              </div>
            </>
          )}

          {reactionsOpen && zoomScale <= 1.01 && (
            <div
              className="absolute inset-0 z-20"
              onClick={(event) => {
                event.stopPropagation();
                closeReactions();
              }}
              aria-hidden="true"
            />
          )}

          <div
            ref={reactionDockRef}
            className={`photo-reaction-dock absolute bottom-4 right-4 z-30 ${
              zoomScale > 1.01 ? 'pointer-events-none' : ''
            }`}
            aria-hidden={zoomScale > 1.01}
            onClick={(event) => event.stopPropagation()}
          >
            {reactionsOpen && (
              <div
                role="dialog"
                aria-label="图片表态"
                className="absolute bottom-[calc(100%+12px)] right-0 w-[308px] max-w-[calc(100vw-2rem)]"
              >
                <TactileLiquidGlassCard
                  visible={!reactionsClosing}
                  accentRgb={[236, 72, 153]}
                  radius={20}
                  origin="right"
                  opticalReveal
                  shockwave
                >
                  <div className="p-3.5">
                    <PhotoReactions photoId={activePhoto.id} />
                  </div>
                </TactileLiquidGlassCard>
              </div>
            )}

            <div className="flex items-end justify-end gap-2.5">
              <div
                className={`photo-action-dock-item ${
                  zoomScale <= 1.01
                    ? 'photo-action-dock-enter'
                    : 'photo-action-dock-exit'
                }`}
                style={{
                  '--action-delay':
                    zoomScale <= 1.01 ? '0ms' : '90ms',
                } as React.CSSProperties}
              >
                <LiquidGlassButton
                  type="button"
                  data-custom-sound
                  accent="sky"
                  active={commentsOpen}
                  onClick={() => {
                    pixelAudio.playCommentOpen();
                    closeReactions();
                    setCommentsOpen(true);
                  }}
                  className={`min-h-[38px] rounded-full px-3.5 sm:px-4 py-2 font-mono text-xs font-semibold text-sky-700 dark:text-cyan-200 transition-opacity duration-150 ${
                    commentsOpen
                      ? 'opacity-100'
                      : 'opacity-90 hover:opacity-100 focus-visible:opacity-100'
                  }`}
                  contentClassName="gap-1.5"
                  title={pick('查看评价', 'View reviews')}
                  aria-label={pick('查看评价', 'View reviews')}
                  tabIndex={zoomScale > 1.01 ? -1 : undefined}
                >
                  <MessageSquare className="h-4 w-4" />
                  <span className="hidden sm:inline">{pick('评价', 'Reviews')}</span>
                  {photoCommentCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-sky-500 px-1.5 py-0.5 font-mono text-[9px] leading-none text-white dark:bg-cyan-400 dark:text-slate-950">
                      {photoCommentCount > 99 ? '99+' : photoCommentCount}
                    </span>
                  )}
                </LiquidGlassButton>
              </div>

              <div
                className={`photo-action-dock-item ${
                  zoomScale <= 1.01
                    ? 'photo-action-dock-enter'
                    : 'photo-action-dock-exit'
                }`}
                style={{
                  '--action-delay':
                    zoomScale <= 1.01 ? '120ms' : '0ms',
                } as React.CSSProperties}
              >
                <LiquidGlassButton
                  type="button"
                  data-custom-sound
                  accent="fuchsia"
                  active={reactionsOpen && !reactionsClosing}
                  onClick={toggleReactions}
                  className={`min-h-[38px] rounded-full px-3.5 sm:px-4 py-2 font-mono text-xs font-semibold text-pink-700 dark:text-fuchsia-200 transition-opacity duration-150 ${
                    reactionsOpen
                      ? 'opacity-100'
                      : 'opacity-90 hover:opacity-100 focus-visible:opacity-100'
                  }`}
                  contentClassName="gap-1.5"
                  title={pick('选择表态', 'React')}
                  aria-label={pick('选择表态', 'React')}
                  aria-expanded={reactionsOpen}
                  tabIndex={zoomScale > 1.01 ? -1 : undefined}
                >
                  <Smile className="h-4 w-4" />
                  <span className="hidden sm:inline">{pick('表态', 'React')}</span>
                </LiquidGlassButton>
              </div>
            </div>
          </div>
        </div>

        {infoOpen && isDesktop && (
          <>
            <div
              className="absolute inset-0 z-30"
              onClick={() => {
                if (!infoClosing) toggleInfo();
              }}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-label={pick('照片信息', 'Photo info')}
              className={`absolute inset-y-3 right-4 z-40 flex w-[388px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border backdrop-blur-2xl shadow-xl ${
                infoClosing ? 'photo-info-exit' : 'photo-info-enter'
              } ${
                theme === 'dark'
                  ? 'border-white/15 bg-slate-950/78 shadow-black/45'
                  : 'border-slate-200/80 bg-white/80 shadow-slate-900/12'
              }`}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-5 py-3 dark:border-white/10">
                <span className="font-pixel text-[10px] text-sky-600 dark:text-cyan-300">
                  {pick('照片信息', 'PHOTO INFO')}
                </span>
                <LiquidGlassButton
                  type="button"
                  accent="rose"
                  onClick={toggleInfo}
                  className="h-8 w-8 rounded-full text-slate-600 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-300"
                  title={pick('关闭照片信息 (Esc)', 'Close photo info (Esc)')}
                  aria-label={pick('关闭照片信息', 'Close photo info')}
                >
                  <X className="h-4 w-4" />
                </LiquidGlassButton>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
                <PhotoInfoPanel photo={activePhoto} theme={theme} />
              </div>
            </aside>
          </>
        )}
      </div>

      {infoOpen && !isDesktop && (
        <div
          role="dialog"
          aria-label={pick('照片信息', 'Photo info')}
          className={`absolute inset-x-3 bottom-3 top-[4.75rem] z-20 flex flex-col overflow-hidden rounded-2xl border backdrop-blur-2xl shadow-xl ${
            infoClosing ? 'photo-info-exit' : 'photo-info-enter'
          } ${
            theme === 'dark'
              ? 'border-white/15 bg-slate-950/88 shadow-black/50'
              : 'border-slate-200/80 bg-white/88 shadow-slate-900/15'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-4 py-3 dark:border-white/10">
            <span className="font-pixel text-[10px] text-sky-600 dark:text-cyan-300">
              {pick('照片信息', 'PHOTO INFO')}
            </span>
            <LiquidGlassButton
              type="button"
              accent="rose"
              onClick={toggleInfo}
              className="h-8 w-8 rounded-full text-slate-600 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-300"
              title={pick('关闭照片信息', 'Close photo info')}
              aria-label={pick('关闭照片信息', 'Close photo info')}
            >
              <X className="h-4 w-4" />
            </LiquidGlassButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <PhotoInfoPanel photo={activePhoto} theme={theme} />
          </div>
        </div>
      )}

      {commentsOpen && (
        <PhotoCommentsModal
          photoId={activePhoto.id}
          initialTotal={photoCommentCount}
          onClose={() => setCommentsOpen(false)}
          onTotalChange={setPhotoCommentCount}
        />
      )}
    </div>,
    document.body
  );
};
