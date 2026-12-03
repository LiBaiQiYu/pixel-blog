import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  CornerDownLeft,
  ExternalLink,
  Gamepad2,
  MapPin,
  Play,
  Swords,
  Terminal,
} from 'lucide-react';
import { AvatarVideoModal } from './AvatarVideoModal';
import { DotaMatchCard, TerminalDotaMatch } from './DotaMatchCard';
import {
  DomainOriginEgg,
  TerminalDomainOriginEgg,
} from './DomainOriginEgg';
import { GearShowcase, TerminalGearShowcase } from './GearShowcase';
import { LiquidGlassButton } from './LiquidGlassControls';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { useLocale } from '../lib/i18n';
import {
  PhotoStoryShowcase,
  TerminalPhotoStoryShowcase,
} from './PhotoStoryShowcase';
import { PixelHeroAvatar } from './PixelHeroAvatar';
import {
  ProjectShowcase,
  TerminalProjectShowcase,
} from './ProjectShowcase';
import {
  SteamProfileCard,
  TerminalSteamProfile,
} from './SteamProfileCard';
import type { ViewMode } from '../types/blog';

interface AboutViewProps {
  viewMode: ViewMode;
  onBackHome: () => void;
}

const DOTA_IMAGE = 'https://about.cwa1e.top/dota.png';
const DOTA_VIDEO = 'https://about.cwa1e.top/dota.mp4';

const OPEN_SOURCE_CREDITS = [
  {
    name: 'AndroidLiquidGlass',
    repo: 'Kyant0/AndroidLiquidGlass',
    url: 'https://github.com/Kyant0/AndroidLiquidGlass',
    license: 'Apache-2.0',
    note: '参考学习了液态玻璃的凸透镜折射、色散与高光渲染思路，并在本站以 WebGL2 独立实现。',
    noteEn:
      'Studied its convex-lens refraction, chromatic dispersion, and specular highlight approach, independently implemented in WebGL2.',
  },
  {
    name: 'tactile-glass-ui',
    repo: 'uixninja/tactile-glass-ui',
    url: 'https://github.com/uixninja/tactile-glass-ui',
    license: 'MIT',
    note: '参考学习了触感光学玻璃卡片的光幕展开、焦散边光与水波纹交互设计。',
    noteEn:
      'Studied its tactile optical glass reveal, caustic rim lighting, and click shockwave interactions.',
  },
  {
    name: 'ChronoFrame',
    repo: 'HoshinoSuzumi/chronoframe',
    url: 'https://github.com/HoshinoSuzumi/chronoframe',
    license: 'AGPL-3.0',
    note: '参考学习了摄影画廊的展示理念与 EXIF / 地图浏览体验（本站为独立实现）。',
    noteEn:
      'Studied its photo gallery presentation and EXIF / map browsing UX (independently implemented here).',
  },
] as const;

const SteamIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z" />
  </svg>
);

const BilibiliIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.765-.28-1.396-.786-1.894-.507-.497-1.134-.755-1.88-.773zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c0-.373.129-.689.386-.947.258-.257.574-.386.947-.386zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373Z" />
  </svg>
);

const DouyinIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
  </svg>
);

const SOCIAL_LINKS: {
  name: string;
  nameEn: string;
  Icon: React.FC<{ className?: string }>;
  href?: string;
}[] = [
  {
    name: 'Steam',
    nameEn: 'Steam',
    Icon: SteamIcon,
    href: 'https://steamcommunity.com/profiles/76561198070168584',
  },
  { name: '哔哩哔哩', nameEn: 'Bilibili', Icon: BilibiliIcon, href: 'https://b23.tv/FPpAu5c' },
  { name: '抖音', nameEn: 'Douyin', Icon: DouyinIcon, href: 'https://v.douyin.com/oE2yERum6bo' },
];

const SocialLinks: React.FC<{ terminal?: boolean }> = ({ terminal = false }) => {
  const { pick } = useLocale();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {SOCIAL_LINKS.map(({ name, nameEn, Icon, href }) => {
        const label = pick(name, nameEn);
        return terminal ? (
          <a
            key={name}
            href={href ?? '#'}
            target={href ? '_blank' : undefined}
            rel={href ? 'noreferrer' : undefined}
            onClick={(event) => {
              if (!href) event.preventDefault();
            }}
            title={href ? label : pick(`${label}（链接待补充）`, `${label} (coming soon)`)}
            aria-label={href ? label : pick(`${label}（链接待补充）`, `${label} (coming soon)`)}
            className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-white/40 px-2 py-1 font-mono text-[10px] text-emerald-700 transition-colors hover:bg-emerald-500/10 dark:bg-slate-950/40 dark:text-emerald-300"
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </a>
        ) : (
          <LiquidGlassButton
            key={name}
            as="a"
            accent="sky"
            href={href ?? '#'}
            target={href ? '_blank' : undefined}
            rel={href ? 'noreferrer' : undefined}
            onClick={(event) => {
              if (!href) event.preventDefault();
            }}
            title={href ? label : pick(`${label}（链接待补充）`, `${label} (coming soon)`)}
            aria-label={href ? label : pick(`${label}（链接待补充）`, `${label} (coming soon)`)}
            className="min-h-[36px] rounded-full px-4 py-2 font-mono text-[11px] text-slate-700 hover:text-sky-600 dark:text-slate-200 dark:hover:text-cyan-300"
            contentClassName="gap-1.5"
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </LiquidGlassButton>
        );
      })}
    </div>
  );
};

const CountUp: React.FC<{ value: number; suffix?: string }> = ({
  value,
  suffix = '',
}) => {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(value);
      return;
    }

    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 900);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <>
      {display}
      {suffix}
    </>
  );
};

const GameStat: React.FC<{
  game: string;
  hero: string;
  cnName: string;
  value: number;
  icon: React.ReactNode;
  avatar: React.ReactNode;
  delay: number;
}> = ({ game, hero, cnName, value, icon, avatar, delay }) => {
  const { pick } = useLocale();
  return (
    <div
      className="about-reveal group rounded-xl border border-violet-300/70 bg-white/70 p-3 transition-all hover:border-violet-400/70 hover:bg-white/90 hover:shadow-lg hover:shadow-violet-500/10 dark:border-violet-400/20 dark:bg-slate-950/40 dark:hover:border-violet-400/50 dark:hover:bg-violet-500/5"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center justify-between gap-2 font-mono text-[9px] text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
          {icon}
          {game}
        </span>
        <span className="transition-transform duration-300 group-hover:translate-x-0.5">
          {cnName}
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-violet-500/30 bg-slate-950 shadow-inner">
            {avatar}
          </span>
          <div className="min-w-0">
            <div className="truncate font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
              {hero}
            </div>
            <div className="mt-1 h-1 w-20 overflow-hidden rounded-full bg-violet-200/80 dark:bg-slate-700/40">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-400 transition-[width] duration-1000"
                style={{ width: `${Math.min(100, value / 10)}%` }}
              />
            </div>
          </div>
        </div>
        <div className="shrink-0 text-right font-mono text-xl font-bold leading-none text-violet-700 dark:text-violet-200">
          <CountUp value={value} suffix="+" />
          <div className="mt-1 text-[8px] font-normal tracking-wider text-slate-500 dark:text-slate-400">
            {pick('场次', 'GAMES')}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AboutView: React.FC<AboutViewProps> = ({
  viewMode,
  onBackHome,
}) => {
  const { locale, pick } = useLocale();
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoOrigin, setVideoOrigin] = useState<DOMRect | null>(null);

  const openAvatarVideo = (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    const image = event.currentTarget.querySelector('img');
    setVideoOrigin(
      image?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect()
    );
    setVideoOpen(true);
  };

  if (viewMode === 'terminal') {
    return (
      <>
        <div className="flex w-full flex-1 min-h-0 flex-col">
          <TactileLiquidGlassCard
            accentRgb={[52, 211, 153]}
            radius={20}
            origin="top"
            svgRefraction={false}
            className="flex-1 min-h-0 flex flex-col p-0 overflow-hidden"
            contentClassName="flex-1 min-h-0 flex flex-col"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-emerald-500/20 bg-slate-200/70 px-3 py-2.5 dark:border-emerald-400/15 dark:bg-slate-950/85 sm:px-4">
              <div className="flex min-w-0 items-center gap-2 font-mono text-[10px]">
                <span className="flex shrink-0 gap-1">
                  <span className="h-2 w-2 bg-rose-500" />
                  <span className="h-2 w-2 bg-amber-400" />
                  <span className="h-2 w-2 bg-emerald-500" />
                </span>
                <Terminal className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-emerald-300" />
                <span className="truncate text-emerald-700 dark:text-emerald-300">
                  carlos@libai:~/about
                </span>
              </div>
              <button
                type="button"
                onClick={onBackHome}
                className="flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/30 px-1.5 py-1 font-mono text-[9px] text-emerald-700 transition-colors hover:bg-emerald-500/10 dark:text-emerald-300"
                title="返回首页"
              >
                <CornerDownLeft className="h-3 w-3" />
                cd ~
              </button>
            </div>

            <div className="shrink-0 border-b border-emerald-500/15 px-3 py-2 font-mono text-[10px] text-slate-500 dark:text-slate-400 sm:px-4">
              <span className="text-slate-400 dark:text-slate-500">carlos@libai</span>
              <span className="text-slate-500">:</span>
              <span className="text-cyan-600 dark:text-cyan-300">~/about</span>
              <span className="text-slate-500">$ </span>
              <span className="text-emerald-700 dark:text-emerald-300">cat about.md</span>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 font-mono text-xs sm:p-6">
              <section className="about-reveal flex justify-center sm:justify-start">
                <button
                  type="button"
                  onClick={openAvatarVideo}
                  className="group relative w-40 shrink-0 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-1.5 text-left transition-all hover:border-emerald-300/70 hover:bg-emerald-500/10 sm:w-48"
                  title="播放虚拟形象视频"
                >
                  <span className="pointer-events-none absolute left-1 top-1 h-2 w-2 border-l border-t border-emerald-300/80" />
                  <span className="pointer-events-none absolute right-1 top-1 h-2 w-2 border-r border-t border-emerald-300/80" />
                  <span className="pointer-events-none absolute bottom-1 left-1 h-2 w-2 border-b border-l border-emerald-300/80" />
                  <span className="pointer-events-none absolute bottom-1 right-1 h-2 w-2 border-b border-r border-emerald-300/80" />
                  <span className="relative block overflow-hidden rounded-lg bg-slate-950">
                    <img
                      src={DOTA_IMAGE}
                      alt="CarlosWhite 虚拟形象"
                      className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 transition-colors duration-300 group-hover:bg-slate-950/25 group-focus-visible:bg-slate-950/25">
                      <span className="flex h-10 w-10 scale-90 items-center justify-center rounded-full border border-white/25 bg-slate-950/60 text-white opacity-0 shadow-xl backdrop-blur-md transition-all duration-300 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100">
                        <Play className="ml-0.5 h-4 w-4" fill="currentColor" />
                      </span>
                    </span>
                  </span>
                </button>
              </section>

              <section className="space-y-1">
                <p className="text-emerald-600 dark:text-emerald-300"># whoami</p>
                <h1 className="text-base font-bold text-slate-900 dark:text-white">
                  {pick('CarlosWhite — 前端开发者', 'CarlosWhite — Frontend Developer')}
                </h1>
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <MapPin className="h-3 w-3 text-cyan-500" />
                  {pick('现居乌鲁木齐', 'Based in Urumqi, China')}
                </p>
                <p className="pt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {pick(
                    '喜欢把界面、动效和像素细节打磨到刚刚好。',
                    'Craft interfaces, motion, and pixel details until they feel just right.'
                  )}
                </p>
              </section>

              <TerminalProjectShowcase />

              <TerminalDomainOriginEgg />

              <section className="space-y-2">
                <p className="text-emerald-600 dark:text-emerald-300"># interests</p>
                <div className="space-y-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  <p>
                    <span className="text-cyan-600 dark:text-cyan-300">DOTA2:</span>{' '}
                    {pick(
                      '游戏群里常用「黑鸟大神」这个昵称，最近沉迷 LOL 的海克斯大乱斗。',
                      'Usually goes by "OD Master" in gaming groups; lately hooked on League ARAM.'
                    )}
                  </p>
                  <p>
                    <span className="text-cyan-600 dark:text-cyan-300">
                      {pick('摄影:', 'Photo:')}
                    </span>{' '}
                    {pick(
                      '喜欢风景摄影，收集山川、云层和日落。',
                      'Landscape photography — collecting mountains, clouds, and sunsets.'
                    )}
                  </p>
                  <p>
                    <span className="text-cyan-600 dark:text-cyan-300">
                      {pick('设备:', 'Gear:')}
                    </span>{' '}
                    {pick('喜欢收集电子设备。', 'Collecting interesting tech & gadgets.')}
                  </p>
                </div>
              </section>

              <section className="space-y-2">
                <p className="text-emerald-600 dark:text-emerald-300"># game_stats</p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded border border-emerald-500/20 bg-white/40 p-2 dark:bg-slate-950/40">
                    <div className="text-[8px] text-slate-500">DOTA2</div>
                    <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      {pick('祈求者', 'INVOKER')}
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">1000+</div>
                  </div>
                  <div className="rounded border border-emerald-500/20 bg-white/40 p-2 dark:bg-slate-950/40">
                    <div className="text-[8px] text-slate-500">LOL</div>
                    <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      {pick('无极剑圣', 'MASTER YI')}
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">300+</div>
                  </div>
                  <div className="rounded border border-emerald-500/20 bg-white/40 p-2 dark:bg-slate-950/40">
                    <div className="text-[8px] text-slate-500">LOL</div>
                    <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      {pick('伊泽瑞尔', 'EZREAL')}
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">300+</div>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500">
                  {pick('很喜欢这种灵动飘逸的英雄角色。', 'Big fan of agile, high-mobility heroes.')}
                </p>
              </section>

              <TerminalDotaMatch />

              <TerminalSteamProfile />

              <section className="space-y-2 border-l-2 border-emerald-500/40 pl-3">
                <p className="text-emerald-600 dark:text-emerald-300"># dream</p>
                <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">
                  {pick(
                    '希望有一天能匹配到 Topson，来一场真正的中单博弈。',
                    'Hoping to queue into Topson someday for a proper mid-lane duel.'
                  )}
                </p>
              </section>

              <section className="space-y-2">
                <p className="text-emerald-600 dark:text-emerald-300">
                  # photography_and_gear
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TerminalPhotoStoryShowcase />
                  <TerminalGearShowcase />
                </div>
              </section>

              <section className="space-y-2">
                <p className="text-emerald-600 dark:text-emerald-300">
                  # open_source_credits
                </p>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {pick(
                    '本站部分视觉与交互效果参考、学习于以下开源项目，感谢开源社区：',
                    'Selected visual & interaction effects were studied from these open-source projects:'
                  )}
                </p>
                <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {OPEN_SOURCE_CREDITS.map((item) => (
                    <li key={item.repo} className="flex flex-wrap items-baseline gap-x-1.5">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-cyan-600 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-500 dark:text-cyan-300"
                      >
                        {item.repo}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1 py-0.2 text-[9px] text-emerald-700 dark:text-emerald-300">
                        {item.license}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        — {pick(item.note, item.noteEn)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/15 pt-3">
                <span className="text-[10px] text-slate-500"># social</span>
                <SocialLinks terminal />
              </section>
            </div>
          </TactileLiquidGlassCard>
        </div>
        {videoOpen && (
          <AvatarVideoModal
            open
            originRect={videoOrigin}
            imageUrl={DOTA_IMAGE}
            videoUrl={DOTA_VIDEO}
            onClose={() => setVideoOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="space-y-4 pb-16">
        <div className="flex items-center gap-2 px-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ChevronLeft className="h-3 w-3" />
            {pick('首页', 'Home')}
          </button>
          <span className="text-slate-400/60">/</span>
          <span className="text-sky-600 dark:text-cyan-300">
            {pick('关于我', 'About')}
          </span>
        </div>

        <TactileLiquidGlassCard
          accentRgb={[139, 92, 246]}
          radius={22}
          opticalReveal
          revealOnView
          revealDelayMs={0}
          shockwave
          className="about-reveal"
        >
          <div className="relative overflow-hidden p-5 sm:p-7">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-violet-500/15 blur-3xl animate-pulse-glow" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-cyan-500/10 blur-3xl" />

            <div className="relative grid items-center gap-6 lg:grid-cols-[260px_1fr]">
              <div className="mx-auto w-full max-w-[280px]">
                <button
                  type="button"
                  onClick={openAvatarVideo}
                  className="group relative block w-full rounded-2xl border border-violet-400/35 bg-violet-500/5 p-1.5 text-left shadow-lg shadow-violet-500/10 transition-all hover:-translate-y-1 hover:border-violet-300/70 hover:bg-violet-500/10 hover:shadow-xl hover:shadow-violet-500/20"
                  title={pick('播放虚拟形象视频', 'Play avatar video')}
                >
                  <span className="pointer-events-none absolute left-1 top-1 z-10 h-2.5 w-2.5 border-l-2 border-t-2 border-violet-300/80" />
                  <span className="pointer-events-none absolute right-1 top-1 z-10 h-2.5 w-2.5 border-r-2 border-t-2 border-violet-300/80" />
                  <span className="pointer-events-none absolute bottom-1 left-1 z-10 h-2.5 w-2.5 border-b-2 border-l-2 border-violet-300/80" />
                  <span className="pointer-events-none absolute bottom-1 right-1 z-10 h-2.5 w-2.5 border-b-2 border-r-2 border-violet-300/80" />
                  <span className="relative block overflow-hidden rounded-xl bg-slate-950">
                    <img
                      src={DOTA_IMAGE}
                      alt={pick('CarlosWhite 虚拟形象', 'CarlosWhite Avatar')}
                      className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 transition-colors duration-300 group-hover:bg-slate-950/25 group-focus-visible:bg-slate-950/25">
                      <span className="flex h-14 w-14 scale-90 items-center justify-center rounded-full border border-white/25 bg-slate-950/60 text-white opacity-0 shadow-xl backdrop-blur-md transition-all duration-300 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100">
                        <Play className="ml-0.5 h-5 w-5" fill="currentColor" />
                      </span>
                    </span>
                  </span>
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-1.5 font-mono text-[10px] text-violet-600 dark:text-violet-300">
                  <Terminal className="h-3 w-3" />
                  {pick('关于我', 'PROFILE')}
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                  CarlosWhite
                </h1>
                <p className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  <MapPin className="h-3 w-3 text-sky-500" />
                  {pick('前端开发者 · 乌鲁木齐', 'Frontend Developer · Urumqi')}
                </p>
                <p className="max-w-2xl text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {pick(
                    '我是一名前端开发者，现居乌鲁木齐。',
                    'I am a frontend developer based in Urumqi, China.'
                  )}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(locale === 'en'
                    ? ['Frontend Dev', 'DOTA2', 'Landscape Photo', 'Gadgets']
                    : ['前端开发', 'DOTA2', '风景摄影', '电子设备']
                  ).map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-700 transition-transform hover:-translate-y-0.5 dark:text-violet-200"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </TactileLiquidGlassCard>

        <ProjectShowcase />

        <DomainOriginEgg />

        <TactileLiquidGlassCard
          accentRgb={[232, 121, 249]}
          radius={20}
          opticalReveal
          revealOnView
          revealDelayMs={80}
          shockwave
          className="about-reveal"
        >
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="font-mono text-[9px] tracking-wider text-pink-600 dark:text-pink-300">
                  {pick('玩家档案', 'GAMER PROFILE')}
                </div>
                <h2 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {pick('黑鸟大神的主场', "Outworld Devourer's Turf")}
                </h2>
              </div>
              <span className="font-mono text-[9px] text-slate-500">
                {pick('灵动英雄爱好者', 'agile heroes enjoyer')}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <GameStat
                game="DOTA2"
                hero={pick('祈求者', 'Invoker')}
                cnName={pick('本命', 'MAIN')}
                value={1000}
                delay={80}
                icon={<Swords className="h-3 w-3" />}
                avatar={<PixelHeroAvatar kind="invoker" />}
              />
              <GameStat
                game="LOL"
                hero={pick('无极剑圣', 'Master Yi')}
                cnName="300+"
                value={300}
                delay={160}
                icon={<Gamepad2 className="h-3 w-3" />}
                avatar={<PixelHeroAvatar kind="yi" />}
              />
              <GameStat
                game="LOL"
                hero={pick('伊泽瑞尔', 'Ezreal')}
                cnName="300+"
                value={300}
                delay={240}
                icon={<Gamepad2 className="h-3 w-3" />}
                avatar={<PixelHeroAvatar kind="ezreal" />}
              />
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {pick(
                '游戏群里常用「黑鸟大神」这个昵称，最近沉迷 LOL 的海克斯大乱斗；很喜欢这种灵动飘逸的英雄角色。',
                'Usually goes by "OD Master" in gaming groups; lately hooked on League ARAM — big fan of agile, high-mobility heroes.'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border-l-2 border-violet-400/50 bg-violet-500/5 px-3 py-2 font-mono">
              <span className="text-[9px] font-bold text-violet-600 dark:text-violet-300">
                {pick('中单梦想', 'MID LANE DREAM')}
              </span>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                {pick(
                  '希望有一天能匹配到 Topson，来一场真正的中单博弈。',
                  'Hoping to queue into Topson someday for a proper mid-lane duel.'
                )}
              </span>
            </div>
          </div>
        </TactileLiquidGlassCard>

        <DotaMatchCard />

        <SteamProfileCard />

        <div className="grid gap-4 md:grid-cols-2">
          <PhotoStoryShowcase />
          <GearShowcase />
        </div>

        <TactileLiquidGlassCard
          accentRgb={[56, 189, 248]}
          radius={20}
          opticalReveal
          revealOnView
          revealDelayMs={100}
          shockwave
          className="about-reveal"
        >
          <div className="p-5 sm:p-6 space-y-4">
            <div className="space-y-1.5">
              <div className="font-mono text-[9px] tracking-wider text-sky-600 dark:text-cyan-300">
                {pick('开源致谢', 'OPEN SOURCE CREDITS')}
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {pick('开源项目参考与学习', 'Open Source References')}
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {pick(
                  '本站部分液态玻璃、触感光学卡片与画廊交互效果参考并学习于以下开源项目，遵循各项目开源协议，感谢开源社区。',
                  'Selected liquid glass, tactile optical card, and gallery interactions on this site were studied from the open-source projects below under their respective licenses.'
                )}
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {OPEN_SOURCE_CREDITS.map((item) => (
                <div
                  key={item.repo}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/55 p-3.5 dark:border-white/10 dark:bg-slate-950/40"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </span>
                      <span className="shrink-0 rounded-md border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[9px] font-medium text-sky-700 dark:text-cyan-300">
                        {item.license}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {pick(item.note, item.noteEn)}
                    </p>
                  </div>
                  <LiquidGlassButton
                    as="a"
                    accent="sky"
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[32px] w-fit rounded-full px-3.5 py-1 font-mono text-[10px] text-sky-700 dark:text-cyan-200"
                    contentClassName="gap-1.5"
                  >
                    {item.repo}
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </LiquidGlassButton>
                </div>
              ))}
            </div>
          </div>
        </TactileLiquidGlassCard>

        <div className="about-reveal flex flex-col gap-3 rounded-2xl border border-slate-300/50 bg-white/30 px-4 py-3 dark:border-white/10 dark:bg-slate-950/30 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            <Gamepad2 className="h-3.5 w-3.5 text-violet-500" />
            {pick('社交主页', 'FIND ME')}
          </div>
          <SocialLinks />
        </div>
      </div>
      {videoOpen && (
        <AvatarVideoModal
          open
          originRect={videoOrigin}
          imageUrl={DOTA_IMAGE}
          videoUrl={DOTA_VIDEO}
          onClose={() => setVideoOpen(false)}
        />
      )}
    </>
  );
};
