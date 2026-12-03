import React, { useMemo, useState } from 'react';
import {
  Search,
  Clock,
  Eye,
  ArrowUpRight,
  X,
  Dices,
  Hash,
  Check,
  ListFilter,
  LayoutGrid,
} from 'lucide-react';
import { ArchiveDropdown } from './ArchiveDropdown';
import { AuthorProfile, BlogPost, PostCategory } from '../types/blog';
import type { WeatherData, WeatherKind } from '../types/weather';
import type { WeatherStatus } from '../hooks/useWeather';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { LiquidGlassButton, LiquidGlassInput, LiquidGlassTabs } from './LiquidGlassControls';
import {
  PixelAvatar,
  PixelHeart,
  PixelPostCover,
  generateRandomSeed,
  normalizeSeed,
} from './PixelArtwork';
import { ArticleModal } from './ArticleModal';
import { WeatherWidget } from './WeatherWidget';
import {
  formatMonthGroup,
  localizePost,
  translateCategory,
  useLocale,
} from '../lib/i18n';

const POST_ACCENT_RGB: Record<BlogPost['accent'], [number, number, number]> = {
  cyan: [56, 189, 248],
  magenta: [232, 121, 249],
  emerald: [16, 185, 129],
  amber: [245, 158, 11],
  violet: [139, 92, 246],
};

interface StandardBlogViewProps {
  posts: BlogPost[];
  author: AuthorProfile;
  selectedPost: BlogPost | null;
  onSelectPost: (post: BlogPost | null) => void;
  likedPostIds: string[];
  onToggleLike: (id: string) => void;
  onUpdateSeed: (id: string, newSeed: number) => void;
  onRandomizeAllSeeds: (customBaseSeed?: number) => void;
  onSwitchToTerminal: (initialCmd?: string) => void;
  weather: WeatherData;
  weatherStatus: WeatherStatus;
  weatherHint: string | null;
  onWeatherRelocate: () => void;
  weatherPreviewKind: WeatherKind | null;
  onSetWeatherPreview: (kind: WeatherKind | null) => void;
  weatherPreviewIntensity: number | null;
  onSetWeatherPreviewIntensity: (intensity: number | null) => void;
  weatherPreviewHour: number | null;
  onSetWeatherPreviewHour: (hour: number | null) => void;
  backOriginRef?: React.RefObject<HTMLButtonElement | null>;
}

function formatYearMonthLabel(ym: string, locale: 'zh' | 'en' = 'zh'): string {
  return formatMonthGroup(ym, locale);
}

export const StandardBlogView: React.FC<StandardBlogViewProps> = ({
  posts,
  author,
  selectedPost,
  onSelectPost,
  likedPostIds,
  onToggleLike,
  onUpdateSeed,
  onRandomizeAllSeeds,
  onSwitchToTerminal,
  weather,
  weatherStatus,
  weatherHint,
  onWeatherRelocate,
  weatherPreviewKind,
  onSetWeatherPreview,
  weatherPreviewIntensity,
  onSetWeatherPreviewIntensity,
  weatherPreviewHour,
  onSetWeatherPreviewHour,
  backOriginRef,
}) => {
  const { locale, pick } = useLocale();
  const [activeCategory, setActiveCategory] = useState<PostCategory>('ALL');
  const [activeYearMonth, setActiveYearMonth] = useState<string>('ALL');
  const [layoutStyle, setLayoutStyle] = useState<'timeline' | 'grid'>(
    'timeline'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showGlobalSeedInput, setShowGlobalSeedInput] = useState(false);
  const [globalSeedInput, setGlobalSeedInput] = useState('');
  const [editingSeedPostId, setEditingSeedPostId] = useState<string | null>(
    null
  );
  const [cardSeedDraft, setCardSeedDraft] = useState<string>('');

  const localizedPosts = useMemo(
    () => posts.map((post) => localizePost(post, locale)),
    [posts, locale]
  );

  // Dynamically derive categories from existing posts
  const categories = useMemo(() => {
    const set = new Set<string>(['ALL']);
    posts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [posts]);

  // Extract all Year-Month buckets with article counts
  const yearMonthBuckets = useMemo(() => {
    const map = new Map<string, number>();
    const sorted = [...posts].sort((a, b) => b.date.localeCompare(a.date));
    sorted.forEach((p) => {
      const ym = p.date.slice(0, 7); // YYYY-MM
      map.set(ym, (map.get(ym) || 0) + 1);
    });
    return Array.from(map.entries()).map(([ym, count]) => ({
      ym,
      label:
        locale === 'en' ? formatMonthGroup(ym, 'en') : formatYearMonthLabel(ym),
      count,
    }));
  }, [posts, locale]);

  const yearMonthGroups = useMemo(() => {
    const groups = new Map<
      string,
      { year: string; total: number; months: typeof yearMonthBuckets }
    >();

    for (const bucket of yearMonthBuckets) {
      const year = bucket.ym.slice(0, 4);
      let group = groups.get(year);
      if (!group) {
        group = { year, total: 0, months: [] };
        groups.set(year, group);
      }
      group.total += bucket.count;
      group.months.push(bucket);
    }

    return Array.from(groups.values());
  }, [yearMonthBuckets]);

  const activeArchiveLabel =
    activeYearMonth === 'ALL'
      ? pick(`全部归档 (${posts.length})`, `All Archives (${posts.length})`)
      : /^\d{4}$/.test(activeYearMonth)
        ? pick(`${activeYearMonth} 全年`, `${activeYearMonth} (All)`)
        : yearMonthBuckets.find((bucket) => bucket.ym === activeYearMonth)
            ?.label ?? activeYearMonth;

  const filteredPosts = useMemo(() => {
    return [...localizedPosts]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((post) => {
        const matchesCat =
          activeCategory === 'ALL' || post.category === activeCategory;
        const matchesYM =
          activeYearMonth === 'ALL' || post.date.startsWith(activeYearMonth);
        const q = searchQuery.trim().toLowerCase();
        const matchesSearch =
          !q ||
          post.title.toLowerCase().includes(q) ||
          post.subtitle.toLowerCase().includes(q) ||
          post.excerpt.toLowerCase().includes(q) ||
          String(post.coverSeed).includes(q) ||
          post.tags.some((t) => t.toLowerCase().includes(q));
        return matchesCat && matchesYM && matchesSearch;
      });
  }, [localizedPosts, activeCategory, activeYearMonth, searchQuery]);

  // Group filteredPosts by YYYY-MM for the Timeline Archive
  const groupedByYearMonth = useMemo(() => {
    const groups: { ym: string; label: string; items: typeof filteredPosts }[] =
      [];
    for (const post of filteredPosts) {
      const ym = post.date.slice(0, 7);
      let existing = groups.find((g) => g.ym === ym);
      if (!existing) {
        existing = {
          ym,
          label:
            locale === 'en'
              ? formatMonthGroup(ym, 'en')
              : formatYearMonthLabel(ym),
          items: [],
        };
        groups.push(existing);
      }
      existing.items.push(post);
    }
    return groups;
  }, [filteredPosts, locale]);

  if (selectedPost) {
    const related = posts
      .filter((p) => p.id !== selectedPost.id)
      .slice(0, 3);
    return (
      <ArticleModal
        post={selectedPost}
        isLiked={likedPostIds.includes(selectedPost.id)}
        onToggleLike={onToggleLike}
        onUpdateSeed={onUpdateSeed}
        onClose={() => onSelectPost(null)}
        onOpenInTerminal={(p) => onSwitchToTerminal(`cat ${p.id}`)}
        onSelectPost={(p) => {
          onSelectPost(p);
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
        relatedPosts={related}
        backOriginRef={backOriginRef}
      />
    );
  }

  const handleApplyGlobalSeed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalSeedInput.trim()) {
      onRandomizeAllSeeds();
      return;
    }
    const parsed = normalizeSeed(globalSeedInput);
    onRandomizeAllSeeds(parsed);
    setShowGlobalSeedInput(false);
  };

  const renderSeedOverlay = (post: BlogPost) => {
    const isEditingThisSeed = editingSeedPostId === post.id;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex items-center gap-1 bg-slate-950/80 border border-white/15 backdrop-blur-md rounded-md px-1.5 py-0.5 text-[10px] font-mono transition-opacity duration-200 ${
          isEditingThisSeed
            ? 'opacity-100'
            : 'opacity-95 sm:opacity-0 sm:group-hover:opacity-100'
        }`}
      >
        {isEditingThisSeed ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (cardSeedDraft.trim()) {
                onUpdateSeed(post.id, normalizeSeed(cardSeedDraft));
              }
              setEditingSeedPostId(null);
            }}
            className="flex items-center gap-1"
          >
            <input
              type="text"
              value={cardSeedDraft}
              onChange={(e) => setCardSeedDraft(e.target.value)}
              placeholder={pick('种子', 'Seed')}
              autoFocus
              className="w-14 bg-slate-900 text-cyan-300 px-1 rounded border border-cyan-400/50 focus:outline-none text-center"
            />
            <button
              type="submit"
              className="text-emerald-400 hover:text-emerald-300"
            >
              <Check className="w-3 h-3" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setEditingSeedPostId(post.id);
              setCardSeedDraft(String(post.coverSeed));
            }}
            className="text-slate-300 hover:text-cyan-300"
            title={pick('点击输入特定种子序号', 'Click to enter a custom cover seed')}
          >
            #{post.coverSeed}
          </button>
        )}
        <button
          type="button"
          onClick={() => onUpdateSeed(post.id, generateRandomSeed())}
          className="text-emerald-400 hover:text-emerald-300 pl-0.5"
          title={pick('随机重绘封面', 'Randomize cover art')}
        >
          <Dices className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Tactile Liquid Glass Author Profile & Unified Content Control Deck */}
      <TactileLiquidGlassCard
        accentRgb={[56, 189, 248]}
        radius={22}
        origin="left"
        opticalReveal
        shockwave
      >
        <div className="p-4 sm:p-6 space-y-4">
          {/* Zone 1: Identity + Cover Seed & Layout Toolbar */}
          <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative p-1 rounded-2xl bg-slate-950/95 border border-amber-400/50 shadow-sm shrink-0">
                <PixelAvatar size={50} />
                <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 text-[9px] font-pixel bg-gradient-to-r from-amber-500 to-pink-500 text-slate-950 font-bold rounded">
                  LV.{author.level}
                </span>
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white tracking-tight">
                    {author.name}
                  </h1>
                  <span className="text-xs font-mono text-sky-600 dark:text-cyan-300">
                    {pick('前端工程师', 'Frontend Engineer')}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/80 border border-white/15"
                    title="Quas · Wex · Exort"
                  >
                    <span className="w-1.5 h-1.5 bg-sky-400 inline-block" />
                    <span className="w-1.5 h-1.5 bg-fuchsia-400 inline-block" />
                    <span className="w-1.5 h-1.5 bg-amber-400 inline-block" />
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {pick(
                    '我的像素自留地，只留爱与热爱、隐与光影。',
                    'My pixel sanctuary — keeping only love and passion, solitude and light.'
                  )}
                </p>
              </div>
            </div>

            {/* Cover Seed & Layout Controls: single balanced row on mobile & desktop */}
            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start lg:justify-end shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {showGlobalSeedInput ? (
                  <form
                    onSubmit={handleApplyGlobalSeed}
                    className="flex items-center gap-1.5 animate-fadeIn"
                  >
                    <div className="w-28 sm:w-32">
                      <LiquidGlassInput
                        type="text"
                        accent="sky"
                        value={globalSeedInput}
                        onChange={(e) => setGlobalSeedInput(e.target.value)}
                        placeholder={pick('种子序号...', 'Seed #...')}
                        autoFocus
                        leftIcon={<Hash className="w-3 h-3 text-sky-500" />}
                        inputClassName="py-1 text-xs text-slate-800 dark:text-cyan-300"
                      />
                    </div>
                    <LiquidGlassButton
                      type="submit"
                      accent="sky"
                      className="min-h-[38px] px-3 py-1.5 rounded-full text-xs font-mono font-semibold text-sky-700 dark:text-cyan-300"
                    >
                      {pick('确定', 'Apply')}
                    </LiquidGlassButton>
                    <LiquidGlassButton
                      type="button"
                      accent="neutral"
                      onClick={() => setShowGlobalSeedInput(false)}
                      className="p-2 rounded-full text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white"
                      aria-label={pick('关闭种子输入', 'Close seed input')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </LiquidGlassButton>
                  </form>
                ) : (
                  <LiquidGlassButton
                    type="button"
                    accent="sky"
                    onClick={() => setShowGlobalSeedInput(true)}
                    className="min-h-[38px] px-3.5 sm:px-4 py-2 rounded-full text-xs font-mono text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white"
                    title={pick('输入特定种子序号生成封面', 'Enter a cover art seed')}
                  >
                    <Hash className="w-3.5 h-3.5 text-sky-500" />
                    <span>{pick('种子号', 'Seed')}</span>
                  </LiquidGlassButton>
                )}

                <LiquidGlassButton
                  type="button"
                  accent="emerald"
                  onClick={() => onRandomizeAllSeeds()}
                  className="min-h-[38px] px-3.5 sm:px-4 py-2 rounded-full text-xs font-mono text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-300"
                  title={pick('随机刷新全部文章的像素封面种子', 'Randomize all cover seeds')}
                >
                  <Dices className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{pick('随机封面', 'Shuffle')}</span>
                </LiquidGlassButton>
              </div>

              <LiquidGlassTabs
                ariaLabel={pick('文章布局切换', 'Layout Switcher')}
                value={layoutStyle}
                onChange={setLayoutStyle}
                options={[
                  {
                    id: 'timeline',
                    title: pick('时间轴列表布局', 'Timeline View'),
                    label: (
                      <>
                        <ListFilter className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {pick('时间轴', 'Timeline')}
                        </span>
                      </>
                    ),
                  },
                  {
                    id: 'grid',
                    title: pick('卡片网格布局', 'Grid View'),
                    label: (
                      <>
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {pick('网格', 'Grid')}
                        </span>
                      </>
                    ),
                  },
                ]}
                tabClassName="px-3.5 sm:px-4 py-2 text-xs"
              />
            </div>
          </div>

          {/* Zone 2: Unified Category, Archive & Search Dock */}
          <div className="pt-3.5 border-t border-sky-400/20 dark:border-cyan-300/15 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <LiquidGlassTabs
                ariaLabel={pick('文章分类筛选', 'Filter by Category')}
                value={activeCategory}
                onChange={setActiveCategory}
                options={categories.map((cat) => ({
                  id: cat,
                  label:
                    cat === 'ALL'
                      ? pick('全部', 'All')
                      : translateCategory(cat, locale),
                }))}
                tabClassName="px-4 py-2 text-xs"
              />

              <ArchiveDropdown
                value={activeYearMonth}
                total={posts.length}
                groups={yearMonthGroups}
                activeLabel={activeArchiveLabel}
                onChange={setActiveYearMonth}
              />

              <span className="inline-flex items-center rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] text-sky-700 dark:border-cyan-300/20 dark:bg-cyan-400/10 dark:text-cyan-200 whitespace-nowrap">
                {pick(`${filteredPosts.length} 篇`, `${filteredPosts.length} posts`)}
              </span>
            </div>

            <div className="w-full lg:w-64 xl:w-72 shrink-0">
              <LiquidGlassInput
                type="text"
                accent="sky"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={pick('搜索文章或标签...', 'Search posts or tags...')}
                leftIcon={<Search className="w-3.5 h-3.5 text-slate-400" />}
                rightSlot={
                  searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-white"
                      aria-label={pick('清空搜索', 'Clear search')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : undefined
                }
              />
            </div>
          </div>
        </div>
      </TactileLiquidGlassCard>

      {/* Live Weather Strip (QWeather, embedded at build time) */}
      <WeatherWidget
        weather={weather}
        status={weatherStatus}
        hint={weatherHint}
        onRequestLocation={onWeatherRelocate}
        previewKind={weatherPreviewKind}
        onSetPreviewKind={onSetWeatherPreview}
        previewIntensity={weatherPreviewIntensity}
        onSetPreviewIntensity={onSetWeatherPreviewIntensity}
        previewHour={weatherPreviewHour}
        onSetPreviewHour={onSetWeatherPreviewHour}
      />

      {/* Year-Month Timeline Archive Content */}
      {groupedByYearMonth.length === 0 ? (
        <TactileLiquidGlassCard
          accentRgb={[56, 189, 248]}
          radius={20}
          origin="left"
          opticalReveal
          revealOnView
          shockwave
        >
          <div className="p-12 text-center space-y-2">
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {pick('404 // 未找到匹配的归档文章', '404 // No matching archived posts')}
            </p>
            <button
              onClick={() => {
                setActiveCategory('ALL');
                setActiveYearMonth('ALL');
                setSearchQuery('');
              }}
              className="text-xs font-mono text-sky-500 hover:underline"
            >
              {pick('重置筛选条件', 'Reset Filters')}
            </button>
          </div>
        </TactileLiquidGlassCard>
      ) : (
        <div className="relative pl-5 sm:pl-7 space-y-10 before:content-[''] before:absolute before:left-[7px] sm:before:left-[11px] before:top-3 before:bottom-3 before:w-[2px] before:bg-gradient-to-b before:from-sky-400/70 before:via-pink-400/40 before:to-emerald-400/20">
          {(() => {
            let runningPostIndex = 0;
            return groupedByYearMonth.map((group) => {
              const groupStartIdx = runningPostIndex;
              runningPostIndex += group.items.length;
              return (
            <section key={group.ym} className="relative space-y-4">
              {/* Year-Month Timeline Node Header */}
              <div className="flex items-center gap-3">
                {/* Stepped Pixel Node Dot on Axis */}
                <span className="absolute -left-[20px] sm:-left-[24px] w-4 h-4 bg-sky-500 dark:bg-cyan-400 border-[3px] border-slate-100 dark:border-slate-950 shadow-[0_0_12px_rgba(56,189,248,0.6)]" />

                <div className="inline-flex items-center gap-2.5 px-3.5 py-1 rounded-xl liquid-glass">
                  <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                    {group.label}
                  </span>
                  <span className="px-1.5 py-0.2 rounded text-[11px] font-mono bg-sky-500/15 text-sky-600 dark:text-cyan-300">
                    {pick(`${group.items.length} 篇`, `${group.items.length} posts`)}
                  </span>
                </div>
              </div>

              {/* Posts under this Year-Month */}
              {layoutStyle === 'timeline' ? (
                <div className="space-y-4">
                  {group.items.map((post, postIdx) => {
                    const globalIdx = groupStartIdx + postIdx;
                    const timelineRevealDelay =
                      globalIdx < 3 ? 220 + globalIdx * 110 : (globalIdx % 3) * 90;
                    const isLiked = likedPostIds.includes(post.id);
                    const dayStr = post.date.slice(5, 10); // MM-DD

                    return (
                      <div key={post.id} className="relative group">
                        {/* Small Pixel Tick on Axis */}
                        <span className="absolute -left-[16px] sm:-left-[20px] top-7 w-2 h-2 bg-slate-300 dark:bg-slate-700 group-hover:bg-pink-400 transition-colors" />

                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            onSelectPost(post);
                            window.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectPost(post);
                              window.scrollTo({ top: 0, behavior: 'auto' });
                            }
                          }}
                          className="cursor-pointer transition-transform duration-300 hover:-translate-y-0.5"
                        >
                          <TactileLiquidGlassCard
                            accentRgb={POST_ACCENT_RGB[post.accent]}
                            radius={20}
                            origin="left"
                            opticalReveal
                            revealOnView
                            revealDelayMs={timelineRevealDelay}
                            shockwave
                          >
                            <div className="flex flex-col sm:flex-row items-stretch">
                              {/* Left Pixel Cover Thumbnail */}
                              <div className="relative sm:w-52 h-36 sm:h-auto shrink-0 overflow-hidden border-b sm:border-b-0 sm:border-r border-slate-200/50 dark:border-white/10">
                                <PixelPostCover
                                  type={post.coverType}
                                  seed={post.coverSeed}
                                  className="w-full h-full group-hover:scale-105 transition-transform duration-500"
                                />
                                <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-950/75 text-cyan-300 backdrop-blur-md">
                                    {dayStr}
                                  </span>
                                  {renderSeedOverlay(post)}
                                </div>
                              </div>

                              {/* Right Content */}
                              <div className="flex-1 p-4 sm:p-5 flex flex-col justify-between gap-3">
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                    <span className="text-sky-600 dark:text-cyan-300 font-semibold">
                                      {post.categoryLabel}
                                    </span>
                                    <span>·</span>
                                    <span>{post.date}</span>
                                    <span>·</span>
                                    <span className="flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-sky-500" />
                                      {post.readTime}
                                    </span>
                                  </div>

                                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-cyan-300 transition-colors leading-snug">
                                    {post.title}
                                  </h2>

                                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                                    {post.excerpt}
                                  </p>
                                </div>

                                <div className="pt-2 border-t border-slate-200/40 dark:border-white/5 flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400">
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      data-custom-sound
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleLike(post.id);
                                      }}
                                      className={`flex items-center gap-1 transition-colors ${
                                        isLiked
                                          ? 'text-rose-500 font-semibold'
                                          : 'hover:text-rose-500'
                                      }`}
                                    >
                                      <PixelHeart
                                        filled={isLiked}
                                        className="w-3.5 h-3.5"
                                      />
                                      <span>{post.likes}</span>
                                    </button>

                                    <span className="flex items-center gap-1">
                                      <Eye className="w-3.5 h-3.5" />
                                      {post.views}
                                    </span>

                                    <div className="hidden md:flex items-center gap-1.5">
                                      {post.tags.slice(0, 3).map((tag) => (
                                        <span
                                          key={tag}
                                          className="text-[10px] px-1.5 py-0.2 rounded bg-sky-500/10 dark:bg-white/5 text-sky-700 dark:text-cyan-300"
                                        >
                                          #{tag}
                                        </span>
                                      ))}
                                    </div>
                                  </div>

                                  <a
                                    href={`/posts/${post.id}`}
                                    onClick={(event) => event.stopPropagation()}
                                    className="text-sky-600 dark:text-cyan-300 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform"
                                  >
                                    <span>{pick('阅读', 'Read')}</span>
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  </a>
                                </div>
                              </div>
                            </div>
                          </TactileLiquidGlassCard>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {group.items.map((post, postIdx) => {
                    const globalIdx = groupStartIdx + postIdx;
                    const gridRevealDelay =
                      globalIdx < 3 ? 220 + globalIdx * 90 : (globalIdx % 3) * 90;
                    const isLiked = likedPostIds.includes(post.id);
                    return (
                      <div
                        key={post.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          onSelectPost(post);
                          window.scrollTo({ top: 0, behavior: 'auto' });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectPost(post);
                            window.scrollTo({ top: 0, behavior: 'auto' });
                          }
                        }}
                        className="cursor-pointer group h-full transition-transform duration-300 hover:-translate-y-0.5"
                      >
                        <TactileLiquidGlassCard
                          accentRgb={POST_ACCENT_RGB[post.accent]}
                          radius={20}
                          origin="left"
                          opticalReveal
                          revealOnView
                          revealDelayMs={gridRevealDelay}
                          shockwave
                          className="h-full flex flex-col"
                          contentClassName="flex-1 flex flex-col"
                        >
                          <div className="flex-1 flex flex-col justify-between">
                            <div>
                              <div className="relative h-40 w-full overflow-hidden border-b border-white/15">
                                <PixelPostCover
                                  type={post.coverType}
                                  seed={post.coverSeed}
                                  className="w-full h-full group-hover:scale-105 transition-transform duration-500"
                                />
                                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-950/70 text-cyan-300 border border-white/10 backdrop-blur-md">
                                    {post.categoryLabel}
                                  </span>
                                  {renderSeedOverlay(post)}
                                </div>
                              </div>

                              <div className="p-5 space-y-2.5">
                                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  <span>{post.date}</span>
                                  <span className="flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-sky-500" />
                                    {post.readTime}
                                  </span>
                                </div>

                                <h2 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-cyan-300 transition-colors line-clamp-2 leading-snug">
                                  {post.title}
                                </h2>

                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                                  {post.excerpt}
                                </p>
                              </div>
                            </div>

                            <div className="px-5 py-3 border-t border-slate-200/50 dark:border-white/10 flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  data-custom-sound
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleLike(post.id);
                                  }}
                                  className={`flex items-center gap-1 transition-colors ${
                                    isLiked
                                      ? 'text-rose-500 font-semibold'
                                      : 'hover:text-rose-500'
                                  }`}
                                >
                                  <PixelHeart
                                    filled={isLiked}
                                    className="w-3.5 h-3.5"
                                  />
                                  <span>{post.likes}</span>
                                </button>

                                <span className="flex items-center gap-1">
                                  <Eye className="w-3.5 h-3.5" />
                                  {post.views}
                                </span>
                              </div>

                              <a
                                href={`/posts/${post.id}`}
                                onClick={(event) => event.stopPropagation()}
                                className="text-sky-600 dark:text-cyan-300 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform"
                              >
                                <span>{pick('阅读', 'Read')}</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        </TactileLiquidGlassCard>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
              );
            });
          })()}
        </div>
      )}
    </div>
  );
};
