import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Terminal,
  Copy,
  Check,
  Clock,
  Eye,
  Calendar,
  Share2,
  Dices,
  Hash,
  FileCode,
  BookOpen,
  Download,
} from 'lucide-react';
import { BlogPost } from '../types/blog';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { LiquidGlassButton, LiquidGlassInput } from './LiquidGlassControls';
import {
  PixelHeart,
  PixelPostCover,
  generateRandomSeed,
  normalizeSeed,
} from './PixelArtwork';
import { MarkdownRenderer, extractMarkdownToc } from './MarkdownRenderer';
import {
  downloadMarkdownPostFile,
  serializePostToMarkdownFile,
} from '../data/posts';
import { pixelAudio } from '../utils/sound';
import { localizePost, useLocale } from '../lib/i18n';

const POST_ACCENT_RGB: Record<BlogPost['accent'], [number, number, number]> = {
  cyan: [56, 189, 248],
  magenta: [232, 121, 249],
  emerald: [16, 185, 129],
  amber: [245, 158, 11],
  violet: [139, 92, 246],
};

interface ArticleModalProps {
  post: BlogPost;
  isLiked: boolean;
  onToggleLike: (id: string) => void;
  onUpdateSeed: (id: string, newSeed: number) => void;
  onClose: () => void;
  onOpenInTerminal: (post: BlogPost) => void;
  onSelectPost: (post: BlogPost) => void;
  relatedPosts: BlogPost[];
  backOriginRef?: React.RefObject<HTMLButtonElement | null>;
}

export const ArticleModal: React.FC<ArticleModalProps> = ({
  post,
  isLiked,
  onToggleLike,
  onUpdateSeed,
  onClose,
  onOpenInTerminal,
  onSelectPost,
  relatedPosts,
  backOriginRef,
}) => {
  const { locale, pick } = useLocale();
  const localizedPost = useMemo(() => localizePost(post, locale), [post, locale]);
  const [shareFeedback, setShareFeedback] = useState<
    'copied' | 'failed' | null
  >(null);
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [viewRawMd, setViewRawMd] = useState(false);
  const [seedDraft, setSeedDraft] = useState<string>(String(post.coverSeed));
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSeedDraft(String(post.coverSeed));
  }, [post.id, post.coverSeed]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const toc = useMemo(
    () => extractMarkdownToc(localizedPost.markdown),
    [localizedPost.markdown]
  );

  const fullMarkdownFile = useMemo(
    () => serializePostToMarkdownFile(localizedPost),
    [localizedPost]
  );

  const showShareFeedback = (next: 'copied' | 'failed') => {
    if (shareTimerRef.current) {
      window.clearTimeout(shareTimerRef.current);
    }
    setShareFeedback(next);
    shareTimerRef.current = window.setTimeout(
      () => setShareFeedback(null),
      2000
    );
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      pixelAudio.playCopy();
      showShareFeedback('copied');
    } catch {
      showShareFeedback('failed');
    }
  };

  const handleCopyRawMarkdown = () => {
    navigator.clipboard.writeText(fullMarkdownFile);
    pixelAudio.playCopy();
    setCopiedRaw(true);
    setTimeout(() => setCopiedRaw(false), 1800);
  };

  const handleSeedInputChange = (val: string) => {
    setSeedDraft(val);
    if (val.trim() !== '') {
      onUpdateSeed(post.id, normalizeSeed(val));
    }
  };

  const handleRandomSeed = () => {
    const next = generateRandomSeed();
    setSeedDraft(String(next));
    onUpdateSeed(post.id, next);
  };

  return (
    <div className="animate-fadeIn space-y-6 pb-16">
      {/* Sticky Scroll-Following Action Bar (back button flies to the navbar on scroll) */}
      <div className="sticky top-[8.5rem] md:top-[6.75rem] z-30 flex items-center justify-between gap-2 pointer-events-none">
        <button
          ref={backOriginRef}
          onClick={onClose}
          aria-hidden="true"
          tabIndex={-1}
          className="pointer-events-none invisible h-9 sm:h-10 px-3 sm:px-4 rounded-full flex items-center gap-1.5 text-xs sm:text-[13px] font-mono font-semibold shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-sky-500" />
          <span>返回列表</span>
        </button>

        <div className="pointer-events-auto flex items-center gap-2">
          {/* Toggle Rendered Markdown vs Raw .MD Source */}
          <LiquidGlassButton
            type="button"
            accent={viewRawMd ? 'fuchsia' : 'sky'}
            active={viewRawMd}
            refractPage
            onClick={() => setViewRawMd((prev) => !prev)}
            className={`min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-full text-xs font-mono font-semibold ${
              viewRawMd
                ? 'text-pink-600 dark:text-pink-300'
                : 'text-sky-700 dark:text-cyan-300'
            }`}
            contentClassName="gap-1.5"
          >
            {viewRawMd ? (
              <>
                <BookOpen className="w-3.5 h-3.5" />
                <span>{pick('渲染', 'Rendered')}</span>
              </>
            ) : (
              <>
                <FileCode className="w-3.5 h-3.5" />
                <span>{pick('源码', 'Raw .md')}</span>
              </>
            )}
          </LiquidGlassButton>

          <LiquidGlassButton
            type="button"
            accent="emerald"
            refractPage
            onClick={() => onOpenInTerminal(post)}
            className="min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-full text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-300"
            contentClassName="gap-1.5"
            title={pick('在终端打开', 'Open in Terminal')}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {pick('终端打开', 'Terminal')}
            </span>
          </LiquidGlassButton>

          <LiquidGlassButton
            type="button"
            data-custom-sound
            accent={shareFeedback === 'copied' ? 'emerald' : 'neutral'}
            active={shareFeedback === 'copied'}
            refractPage
            onClick={handleShare}
            className="min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-full text-xs font-mono text-slate-700 dark:text-slate-200"
            contentClassName="gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">
              {shareFeedback === 'copied'
                ? pick('已复制', 'Copied')
                : shareFeedback === 'failed'
                  ? pick('复制失败', 'Failed')
                  : pick('分享', 'Share')}
            </span>
          </LiquidGlassButton>
        </div>
      </div>

      {shareFeedback &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed bottom-6 left-1/2 z-[90] -translate-x-1/2 animate-fadeIn rounded-xl border px-4 py-2.5 font-mono text-xs shadow-2xl backdrop-blur-xl ${
              shareFeedback === 'copied'
                ? 'border-emerald-400/40 bg-emerald-50/95 text-emerald-700 dark:border-emerald-300/25 dark:bg-emerald-950/90 dark:text-emerald-200'
                : 'border-rose-400/40 bg-rose-50/95 text-rose-700 dark:border-rose-300/25 dark:bg-rose-950/90 dark:text-rose-200'
            }`}
          >
            {shareFeedback === 'copied'
              ? pick('文章链接已复制', 'Article link copied')
              : pick('复制失败，请手动复制地址栏', 'Copy failed, please copy URL manually')}
          </div>,
          document.body
        )}

      {/* Hero Article Header Card: Pure Cover Art + Clearly Separated Title Panel */}
      <TactileLiquidGlassCard
        accentRgb={POST_ACCENT_RGB[post.accent]}
        radius={22}
        origin="left"
        opticalReveal
        revealOnView
        revealDelayMs={0}
        shockwave
      >
        <div>
          {/* Cover Artwork Section (No gradient overlay) */}
          <div className="relative h-40 sm:h-56 w-full overflow-hidden">
            <PixelPostCover
              type={post.coverType}
              seed={post.coverSeed}
              className="absolute inset-0 w-full h-full"
            />

            {/* Top Floating Metadata & Interactive Seed Generator */}
            <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-mono font-bold bg-white/90 text-sky-700 border border-sky-400/50 dark:bg-slate-950/80 dark:text-cyan-300 dark:border-cyan-400/40 backdrop-blur-md truncate max-w-[180px] sm:max-w-none">
                {post.id}_{post.slug}.md
              </span>

              {/* Interactive Cover Seed Controller */}
              <div className="flex items-center gap-1.5 text-xs font-mono">
                <div className="w-24 sm:w-28">
                  <LiquidGlassInput
                    type="text"
                    accent="sky"
                    value={seedDraft}
                    onChange={(e) => handleSeedInputChange(e.target.value)}
                    aria-label={pick('封面种子序号', 'Cover seed number')}
                    leftIcon={<Hash className="w-3 h-3 text-sky-600 dark:text-cyan-400" />}
                    inputClassName="py-1 text-center text-[11px] sm:text-xs font-bold text-sky-700 dark:text-cyan-300"
                  />
                </div>
                <LiquidGlassButton
                  type="button"
                  accent="emerald"
                  onClick={handleRandomSeed}
                  className="px-2.5 py-1 rounded-full text-[11px] sm:text-xs text-emerald-700 dark:text-emerald-300"
                  contentClassName="gap-1"
                  title={pick('随机生成新的封面种子', 'Generate random cover seed')}
                >
                  <Dices className="w-3 h-3" />
                  <span>{pick('随机', 'Random')}</span>
                </LiquidGlassButton>
              </div>
            </div>
          </div>

          {/* Title & Subtitle Panel (Distinct solid glass layer, separated by border) */}
          <div className="relative z-10 px-5 sm:px-8 py-5 sm:py-7 border-t-2 border-sky-400/30 dark:border-cyan-400/25 bg-white/55 dark:bg-slate-950/45 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {localizedPost.tags.map((tag) => (
                <span
                  key={tag}
                  className="text-[10px] sm:text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-700 border border-sky-400/30 dark:bg-white/10 dark:text-cyan-200 dark:border-white/20"
                >
                  #{tag}
                </span>
              ))}
              {localizedPost.isFallbackLocale && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/12 text-amber-700 border border-amber-400/35 dark:text-amber-300">
                  Original in Chinese
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight leading-snug">
              {localizedPost.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
              {localizedPost.subtitle}
            </p>
          </div>

          {/* Sub-bar Telemetry */}
          <div className="px-5 sm:px-8 py-3.5 border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 bg-white/30 dark:bg-slate-900/40">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-500" />
                {post.date}
              </span>
              <span className="flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-pink-500" />
                {pick(`${post.views.toLocaleString()} 次阅读`, `${post.views.toLocaleString()} READS`)}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-500" />
                {localizedPost.readTime}
              </span>
            </div>

            <LiquidGlassButton
              type="button"
              data-custom-sound
              accent="rose"
              active={isLiked}
              onClick={() => onToggleLike(post.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-bold ${
                isLiked
                  ? 'text-rose-600 dark:text-rose-300'
                  : 'text-slate-700 dark:text-slate-200'
              }`}
              contentClassName="gap-2"
            >
              <PixelHeart filled={isLiked} className="w-4 h-4" />
              <span>{pick(`${post.likes} 赞`, `${post.likes} HEARTS`)}</span>
            </LiquidGlassButton>
          </div>
        </div>
      </TactileLiquidGlassCard>

      {/* Main Content + Optional Sticky Liquid Glass Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Article Body */}
        <TactileLiquidGlassCard
          accentRgb={POST_ACCENT_RGB[post.accent]}
          radius={22}
          origin="left"
          opticalReveal
          revealOnView
          revealDelayMs={120}
          svgRefraction={false}
          shockwave
          className={
            toc.length > 0 || relatedPosts.length > 0
              ? 'lg:col-span-8'
              : 'lg:col-span-12'
          }
        >
          <div className="p-6 sm:p-8 space-y-6">
            {viewRawMd ? (
              <div className="rounded-xl overflow-hidden border border-slate-300/80 dark:border-white/15 bg-slate-950 text-slate-100 shadow-lg">
                <div className="px-4 py-2.5 bg-slate-900 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-cyan-300 font-bold">
                    blog/{post.id}/
                    {locale === 'en' && localizedPost.hasEnTranslation
                      ? 'post.en.md'
                      : 'post.md'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      data-custom-sound
                      onClick={handleCopyRawMarkdown}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
                    >
                      {copiedRaw ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">
                            {pick('已复制', 'Copied')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{pick('复制源码', 'Copy')}</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => downloadMarkdownPostFile(localizedPost)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 text-cyan-300 border border-cyan-400/30 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{pick('下载 .md', 'Download .md')}</span>
                    </button>
                  </div>
                </div>
                <pre className="p-5 text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed text-emerald-200 whitespace-pre-wrap">
                  <code>{fullMarkdownFile}</code>
                </pre>
              </div>
            ) : (
              <MarkdownRenderer
                content={localizedPost.markdown}
                variant="gui"
                imageBaseUrl={post.assetBaseUrl}
              />
            )}
          </div>
        </TactileLiquidGlassCard>

        {/* Right Sticky Sidebar: Only shown when TOC or Related Posts exist */}
        {(toc.length > 0 || relatedPosts.length > 0) && (
          <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-[10rem]">
            {toc.length > 0 && (
              <TactileLiquidGlassCard
                accentRgb={[56, 189, 248]}
                radius={20}
                origin="left"
                opticalReveal
                revealOnView
                revealDelayMs={180}
                shockwave
              >
                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-white/10 pb-2.5">
                    <span className="font-pixel text-[11px] text-sky-600 dark:text-cyan-400">
                      {pick('章节大纲', 'TABLE OF CONTENTS')}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {pick(`${toc.length} 节`, `${toc.length} HEADINGS`)}
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-xs sm:text-sm font-mono">
                    {toc.map((item) => (
                      <li
                        key={item.id}
                        style={{ paddingLeft: `${(item.level - 1) * 10}px` }}
                      >
                        <a
                          href={`#${item.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            setViewRawMd(false);
                            const target = document.getElementById(item.id);
                            if (target) {
                              target.scrollIntoView({
                                behavior: 'smooth',
                                block: 'start',
                              });
                              try {
                                window.history.replaceState(
                                  null,
                                  '',
                                  `#${item.id}`
                                );
                              } catch {
                                // ignore history restrictions
                              }
                            }
                          }}
                          className="block px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-cyan-300 hover:translate-x-0.5 transition-all duration-200 truncate"
                        >
                          {item.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </TactileLiquidGlassCard>
            )}

            {relatedPosts.length > 0 && (
              <TactileLiquidGlassCard
                accentRgb={[232, 121, 249]}
                radius={20}
                origin="left"
                opticalReveal
                revealOnView
                revealDelayMs={260}
                shockwave
              >
                <div className="p-5 space-y-3.5">
                  <span className="font-pixel text-[11px] text-pink-600 dark:text-pink-400 block">
                    {pick('邻近文章', 'RELATED POSTS')}
                  </span>
                  <div className="space-y-2.5">
                    {relatedPosts.map((rel) => {
                      const locRel = localizePost(rel, locale);
                      return (
                        <button
                          key={rel.id}
                          onClick={() => onSelectPost(rel)}
                          className="w-full text-left p-3 rounded-xl bg-white/40 dark:bg-slate-900/50 hover:bg-sky-500/15 border border-slate-200/60 dark:border-white/10 transition-all group"
                        >
                          <div className="text-[10px] font-mono text-sky-600 dark:text-cyan-400 mb-0.5">
                            #{rel.id} · {locRel.categoryLabel}
                          </div>
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-sky-500 dark:group-hover:text-cyan-300 line-clamp-1">
                            {locRel.title}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </TactileLiquidGlassCard>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
