import React from 'react';
import { ExternalLink, X } from 'lucide-react';
import { PixelBloom } from './PixelBloom';
import { LiquidGlassButton } from './LiquidGlassControls';
import { MiniStat, SectionHeader, StatTile } from './PanelParts';
import {
  formatMatchDuration,
  formatMatchTime,
  matchModeLabel,
  type DotaMatch,
  type DotaSummary,
} from '../lib/dota';
import { useLocale } from '../lib/i18n';

interface DotaMatchModalProps {
  open: boolean;
  originRect: DOMRect | null;
  summary: DotaSummary;
  onClose: () => void;
  onSourceVisibilityChange?: (hidden: boolean) => void;
}

const matchKda = (match: DotaMatch): string => {
  const deaths = match.deaths || 1;
  return ((match.kills + match.assists) / deaths).toFixed(2);
};

const ResultChip: React.FC<{ win: boolean; compact?: boolean; locale: 'zh' | 'en' }> = ({
  win,
  compact = false,
  locale,
}) => (
  <span
    className={`inline-flex shrink-0 items-center justify-center rounded font-mono font-bold leading-none ${
      compact ? 'h-4 w-4 text-[8px]' : 'h-4 px-1 text-[9px]'
    } ${
      win
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
    }`}
  >
    {locale === 'en' ? (win ? 'W' : 'L') : win ? '胜' : '负'}
  </span>
);

const MatchRow: React.FC<{ index: number; match: DotaMatch; locale: 'zh' | 'en' }> = ({
  index,
  match,
  locale,
}) => (
  <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 odd:bg-slate-100/50 dark:odd:bg-white/[0.04]">
    <span className="w-5 shrink-0 text-right font-mono text-[9px] text-slate-400 dark:text-slate-500">
      {index}
    </span>
    {match.heroImage ? (
      <img
        src={match.heroImage}
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="h-8 w-14 shrink-0 rounded object-cover"
        onError={(event) => {
          event.currentTarget.style.visibility = 'hidden';
        }}
      />
    ) : (
      <span className="h-8 w-14 shrink-0 rounded bg-slate-300/60 dark:bg-slate-700/60" />
    )}
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-1.5">
        <span className="truncate text-[11px] font-medium text-slate-800 dark:text-slate-100">
          {match.heroName}
        </span>
        <ResultChip win={match.win} compact locale={locale} />
        <span className="shrink-0 font-mono text-[9px] text-slate-400 dark:text-slate-500">
          {matchModeLabel(match.lobbyType, match.gameMode, locale)}
        </span>
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[9px] text-slate-400 dark:text-slate-500">
        <span>{formatMatchDuration(match.duration)}</span>
        <span>·</span>
        <span>{match.gpm} GPM</span>
        <span>·</span>
        <span>{formatMatchTime(match.startTime, locale)}</span>
      </div>
    </div>
    <div className="shrink-0 text-right">
      <div className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
        {match.kills} / {match.deaths} / {match.assists}
      </div>
      <div className="font-mono text-[9px] text-slate-400 dark:text-slate-500">
        KDA {matchKda(match)}
      </div>
    </div>
  </div>
);

export const DotaMatchModal: React.FC<DotaMatchModalProps> = ({
  open,
  originRect,
  summary,
  onClose,
  onSourceVisibilityChange,
}) => {
  const { locale, pick } = useLocale();
  const { profile, overall, recent, heroes } = summary;
  const rank = profile?.rankLabel;

  return (
    <PixelBloom
      open={open}
      originRect={originRect}
      onClose={onClose}
      ariaLabel={pick('Dota 2 战绩', 'Dota 2 Matches')}
      targetWidth={960}
      targetHeight={700}
      lockScroll
      zIndex={95}
      backdropClassName="bg-slate-950/45 backdrop-blur-[3px]"
      panelClassName="border border-rose-300/40 dark:border-rose-300/20"
      tactileGlass={{
        accentRgb: [244, 63, 94],
        svgRefraction: true,
        shockwave: true,
      }}
      onSourceVisibilityChange={onSourceVisibilityChange}
    >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-rose-400/20 px-4 py-2.5 dark:border-white/10">
          <div className="flex min-w-0 items-center gap-2 font-mono text-[9px] tracking-[0.18em] text-rose-600 dark:text-rose-300">
            <span className="h-1.5 w-1.5 bg-rose-500" />
            {pick('DOTA 2 战绩档案', 'DOTA 2 ARCHIVE')}
          </div>
          <LiquidGlassButton
            type="button"
            accent="rose"
            onClick={onClose}
            aria-label={pick('关闭', 'Close')}
            className="h-8 w-8 rounded-full text-slate-500 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-300"
          >
            <X className="h-3.5 w-3.5" />
          </LiquidGlassButton>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 sm:py-5">
        <section className="space-y-2.5">
          <SectionHeader
            index="01"
            title={pick('概况', 'Overview')}
            hint={rank ?? undefined}
          />
          {profile && (
            <div className="flex items-center gap-3">
              {profile.avatar && (
                <img
                  src={profile.avatar}
                  alt={profile.name}
                  className="h-12 w-12 rounded-lg border border-rose-400/30 object-cover"
                />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {profile.name}
                  </span>
                  {rank && (
                    <span className="rounded bg-rose-500/10 px-1.5 py-0.5 font-mono text-[9px] leading-none text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">
                      {rank}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-[9px] text-slate-400 dark:text-slate-500">
                  account_id {profile.accountId}
                </div>
              </div>
              <LiquidGlassButton
                as="a"
                accent="rose"
                href={`https://www.opendota.com/players/${profile.accountId}`}
                target="_blank"
                rel="noreferrer"
                className="ml-auto shrink-0 rounded-full px-3 py-1 font-mono text-[9px] text-rose-700 dark:text-rose-200"
                contentClassName="gap-1.5"
              >
                OpenDota
                <ExternalLink className="h-2.5 w-2.5" />
              </LiquidGlassButton>
            </div>
          )}

          {overall && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatTile
                label={pick('总场次', 'MATCHES')}
                value={overall.matches.toLocaleString('en-US')}
                hint={pick(
                  `${overall.wins} 胜 / ${overall.losses} 负`,
                  `${overall.wins}W / ${overall.losses}L`
                )}
              />
              <StatTile
                label={pick('胜率', 'WIN RATE')}
                value={`${overall.winRate.toFixed(1)}%`}
                hint={
                  recent
                    ? pick(
                        `近 20 场 ${recent.wins} 胜 ${recent.losses} 负`,
                        `Last 20: ${recent.wins}W ${recent.losses}L`
                      )
                    : '—'
                }
                tone={overall.winRate >= 50 ? 'emerald' : 'rose'}
              />
              <StatTile
                label={pick('场均 KDA', 'AVG KDA')}
                value={overall.kda.toFixed(2)}
                hint={`${overall.kills.toFixed(1)} / ${overall.deaths.toFixed(
                  1
                )} / ${overall.assists.toFixed(1)}`}
              />
              <StatTile
                label={pick('场均 GPM', 'AVG GPM')}
                value={String(Math.round(overall.gpm))}
                hint={`XPM ${Math.round(overall.xpm)}`}
              />
            </div>
          )}

          {overall && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniStat label={pick('场均补刀', 'AVG LH')} value={String(Math.round(overall.lastHits))} />
              <MiniStat
                label={pick('场均英雄伤害', 'AVG HERO DMG')}
                value={Math.round(overall.heroDamage).toLocaleString('en-US')}
              />
              <MiniStat
                label={pick('场均击杀', 'AVG KILLS')}
                value={overall.kills.toFixed(1)}
              />
              <MiniStat
                label={pick('场均助攻', 'AVG ASSISTS')}
                value={overall.assists.toFixed(1)}
              />
            </div>
          )}
        </section>

        {recent && (
          <section className="space-y-2">
            <SectionHeader
              index="02"
              title={pick('最近 20 场', 'Last 20 Matches')}
              hint={pick(`${recent.wins} 胜 ${recent.losses} 负`, `${recent.wins}W ${recent.losses}L`)}
            />
            <div className="flex flex-wrap gap-1">
              {recent.form.map((result, index) => (
                <span
                  key={`${result}-${index}`}
                  title={result === 'W' ? pick('胜', 'Win') : pick('负', 'Loss')}
                  className={`h-2.5 w-2.5 rounded-sm ${
                    result === 'W' ? 'bg-emerald-500' : 'bg-rose-500/80'
                  }`}
                />
              ))}
            </div>
            <div className="space-y-0.5">
              {recent.matches.map((match, index) => (
                <MatchRow
                  key={match.matchId}
                  index={index + 1}
                  match={match}
                  locale={locale}
                />
              ))}
            </div>
          </section>
        )}

        {heroes.length > 0 && (
          <section className="space-y-2">
            <SectionHeader
              index="03"
              title={pick('这 20 场用过的英雄', 'Heroes in Last 20')}
              hint={pick(`${heroes.length} 个`, `${heroes.length} heroes`)}
            />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {heroes.map((hero) => (
                <div
                  key={hero.heroId}
                  className="flex items-center gap-2 rounded-lg border border-slate-200/70 bg-white/40 px-2 py-1.5 dark:border-white/10 dark:bg-slate-950/40"
                >
                  {hero.heroImage ? (
                    <img
                      src={hero.heroImage}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      className="h-7 w-12 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <span className="h-7 w-12 shrink-0 rounded bg-slate-300/60 dark:bg-slate-700/60" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-medium text-slate-700 dark:text-slate-200">
                      {hero.heroName}
                    </div>
                    <div className="font-mono text-[9px] text-slate-400 dark:text-slate-500">
                      {pick(
                        `${hero.games} 场 · ${Math.round((hero.wins / hero.games) * 100)}% 胜`,
                        `${hero.games}g · ${Math.round((hero.wins / hero.games) * 100)}% WR`
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="border-t border-slate-200/60 pt-3 font-mono text-[9px] text-slate-400 dark:border-white/10 dark:text-slate-500">
          {pick('数据来源 OpenDota API · 浏览器直连 · @', 'Data from OpenDota API · Direct fetch · @')}
          {new Date(summary.updatedAt).toLocaleTimeString(locale === 'en' ? 'en-US' : 'zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>
    </PixelBloom>
  );
};
