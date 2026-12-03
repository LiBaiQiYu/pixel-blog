import React, { useMemo, useState } from 'react';
import {
  CloudSun,
  Crosshair,
  Droplets,
  MapPin,
  SlidersHorizontal,
  Wind,
} from 'lucide-react';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { LiquidGlassButton, LiquidGlassTabs } from './LiquidGlassControls';
import {
  getWeatherKind,
  getIntensityLabel,
  WEATHER_INTENSITY_LEVELS,
  WEATHER_KIND_OPTIONS,
} from '../utils/weather';
import type { WeatherData, WeatherKind } from '../types/weather';
import type { WeatherStatus } from '../hooks/useWeather';
import { useLocale } from '../lib/i18n';

interface PixelWeatherIconProps {
  kind: WeatherKind;
  className?: string;
}

export const PixelWeatherIcon: React.FC<PixelWeatherIconProps> = ({
  kind,
  className = 'w-10 h-10',
}) => {
  const common = {
    viewBox: '0 0 16 16',
    shapeRendering: 'crispEdges' as const,
    className: `pixelated select-none ${className}`,
    fill: 'none',
  };

  if (kind === 'sun') {
    return (
      <svg {...common}>
        <rect x="6" y="6" width="4" height="4" fill="#FBBF24" />
        <rect x="5" y="5" width="6" height="6" fill="#F59E0B" />
        <rect x="6" y="6" width="4" height="4" fill="#FDE047" />
        <rect x="7" y="2" width="2" height="2" fill="#FBBF24" />
        <rect x="7" y="12" width="2" height="2" fill="#FBBF24" />
        <rect x="2" y="7" width="2" height="2" fill="#FBBF24" />
        <rect x="12" y="7" width="2" height="2" fill="#FBBF24" />
        <rect x="4" y="4" width="1" height="1" fill="#FCD34D" />
        <rect x="11" y="4" width="1" height="1" fill="#FCD34D" />
        <rect x="4" y="11" width="1" height="1" fill="#FCD34D" />
        <rect x="11" y="11" width="1" height="1" fill="#FCD34D" />
      </svg>
    );
  }

  if (kind === 'cloud') {
    return (
      <svg {...common}>
        <rect x="4" y="6" width="8" height="2" fill="#94A3B8" />
        <rect x="3" y="8" width="10" height="3" fill="#CBD5E1" />
        <rect x="5" y="5" width="5" height="2" fill="#E2E8F0" />
        <rect x="3" y="8" width="10" height="1" fill="#E2E8F0" />
        <rect x="4" y="10" width="8" height="1" fill="#64748B" />
      </svg>
    );
  }

  if (kind === 'partly') {
    return (
      <svg {...common}>
        <rect x="9" y="3" width="3" height="3" fill="#FBBF24" />
        <rect x="10" y="2" width="1" height="1" fill="#FCD34D" />
        <rect x="13" y="6" width="1" height="1" fill="#FCD34D" />
        <rect x="8" y="7" width="1" height="1" fill="#FCD34D" />
        <rect x="4" y="8" width="7" height="2" fill="#94A3B8" />
        <rect x="3" y="9" width="9" height="3" fill="#CBD5E1" />
        <rect x="5" y="7" width="4" height="2" fill="#E2E8F0" />
        <rect x="4" y="12" width="7" height="1" fill="#64748B" />
      </svg>
    );
  }

  if (kind === 'rain') {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="8" height="2" fill="#94A3B8" />
        <rect x="3" y="6" width="10" height="3" fill="#CBD5E1" />
        <rect x="5" y="3" width="5" height="2" fill="#E2E8F0" />
        <rect x="4" y="9" width="2" height="3" fill="#38BDF8" />
        <rect x="8" y="10" width="2" height="3" fill="#38BDF8" />
        <rect x="12" y="8" width="1" height="2" fill="#7DD3FC" />
      </svg>
    );
  }

  if (kind === 'snow') {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="8" height="2" fill="#94A3B8" />
        <rect x="3" y="6" width="10" height="3" fill="#CBD5E1" />
        <rect x="5" y="3" width="5" height="2" fill="#E2E8F0" />
        <rect x="3" y="10" width="2" height="2" fill="#F8FAFC" />
        <rect x="8" y="11" width="2" height="2" fill="#F8FAFC" />
        <rect x="12" y="9" width="1" height="1" fill="#E0F2FE" />
        <rect x="6" y="12" width="1" height="1" fill="#E0F2FE" />
      </svg>
    );
  }

  if (kind === 'thunder') {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="8" height="2" fill="#64748B" />
        <rect x="3" y="6" width="10" height="3" fill="#94A3B8" />
        <rect x="5" y="3" width="5" height="2" fill="#CBD5E1" />
        <rect x="8" y="9" width="2" height="2" fill="#FBBF24" />
        <rect x="7" y="11" width="2" height="2" fill="#FBBF24" />
        <rect x="6" y="13" width="2" height="1" fill="#FDE047" />
        <rect x="5" y="9" width="1" height="2" fill="#38BDF8" />
      </svg>
    );
  }

  if (kind === 'sleet') {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="8" height="2" fill="#94A3B8" />
        <rect x="3" y="6" width="10" height="3" fill="#CBD5E1" />
        <rect x="5" y="3" width="5" height="2" fill="#E2E8F0" />
        <rect x="4" y="10" width="2" height="3" fill="#38BDF8" />
        <rect x="11" y="9" width="1" height="2" fill="#7DD3FC" />
        <rect x="8" y="11" width="2" height="2" fill="#F8FAFC" />
        <rect x="6" y="13" width="1" height="1" fill="#E0F2FE" />
      </svg>
    );
  }

  if (kind === 'hail') {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="8" height="2" fill="#64748B" />
        <rect x="3" y="6" width="10" height="3" fill="#94A3B8" />
        <rect x="5" y="3" width="5" height="2" fill="#CBD5E1" />
        <rect x="4" y="10" width="2" height="2" fill="#E0F2FE" />
        <rect x="8" y="11" width="2" height="2" fill="#DBEAFE" />
        <rect x="12" y="9" width="1" height="1" fill="#F8FAFC" />
        <rect x="10" y="14" width="1" height="1" fill="#BAE6FD" />
      </svg>
    );
  }

  if (kind === 'haze') {
    return (
      <svg {...common}>
        <rect x="2" y="4" width="10" height="2" fill="#A8A29E" />
        <rect x="4" y="7" width="10" height="2" fill="#D6D3D1" />
        <rect x="2" y="10" width="9" height="2" fill="#A8A29E" />
        <rect x="6" y="13" width="8" height="1" fill="#78716C" />
      </svg>
    );
  }

  if (kind === 'sand') {
    return (
      <svg {...common}>
        <rect x="2" y="4" width="11" height="2" fill="#D97706" />
        <rect x="4" y="7" width="10" height="2" fill="#FBBF24" />
        <rect x="2" y="10" width="9" height="2" fill="#B45309" />
        <rect x="3" y="13" width="3" height="1" fill="#92400E" />
        <rect x="9" y="13" width="4" height="1" fill="#92400E" />
      </svg>
    );
  }

  if (kind === 'fog') {
    return (
      <svg {...common}>
        <rect x="2" y="4" width="10" height="2" fill="#94A3B8" />
        <rect x="4" y="7" width="10" height="2" fill="#CBD5E1" />
        <rect x="2" y="10" width="9" height="2" fill="#94A3B8" />
        <rect x="6" y="13" width="8" height="1" fill="#64748B" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <rect x="2" y="5" width="6" height="2" fill="#7DD3FC" />
      <rect x="4" y="8" width="8" height="2" fill="#38BDF8" />
      <rect x="2" y="11" width="5" height="2" fill="#7DD3FC" />
      <rect x="11" y="5" width="2" height="1" fill="#E0F2FE" />
      <rect x="13" y="8" width="2" height="1" fill="#E0F2FE" />
    </svg>
  );
};

const PREVIEW_HOURS = Array.from({ length: 24 }, (_, index) => index);

const WEATHER_KIND_EN: Record<WeatherKind, string> = {
  sun: 'Sunny',
  partly: 'Partly Cloudy',
  cloud: 'Cloudy',
  rain: 'Rain',
  thunder: 'Thunderstorm',
  snow: 'Snow',
  sleet: 'Sleet',
  hail: 'Hail',
  haze: 'Haze',
  sand: 'Sandstorm',
  fog: 'Fog',
  wind: 'Windy',
};

const INTENSITY_EN: Record<number, string> = {
  1: 'Light',
  2: 'Moderate',
  3: 'Heavy',
  4: 'Extreme',
};

const WEEKDAY_EN: Record<string, string> = {
  今天: 'Today',
  明天: 'Tmrw',
  后天: 'Day 3',
  周日: 'Sun',
  周一: 'Mon',
  周二: 'Tue',
  周三: 'Wed',
  周四: 'Thu',
  周五: 'Fri',
  周六: 'Sat',
};

interface WeatherWidgetProps {
  weather: WeatherData;
  status: WeatherStatus;
  hint: string | null;
  onRequestLocation: () => void;
  previewKind: WeatherKind | null;
  onSetPreviewKind: (kind: WeatherKind | null) => void;
  previewIntensity: number | null;
  onSetPreviewIntensity: (intensity: number | null) => void;
  previewHour: number | null;
  onSetPreviewHour: (hour: number | null) => void;
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({
  weather,
  status,
  hint,
  onRequestLocation,
  previewKind,
  onSetPreviewKind,
  previewIntensity,
  onSetPreviewIntensity,
  previewHour,
  onSetPreviewHour,
}) => {
  const { pick } = useLocale();
  const [showPreview, setShowPreview] = useState(false);
  const kind = useMemo(
    () => getWeatherKind(weather.current.code),
    [weather.current.code]
  );

  return (
    <TactileLiquidGlassCard
      accentRgb={[56, 189, 248]}
      radius={20}
      origin="left"
      opticalReveal
      revealOnView
      revealDelayMs={110}
      shockwave
    >
      <div className="p-4 sm:p-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Current Weather */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="shrink-0 p-2 rounded-xl bg-sky-500/10 dark:bg-cyan-400/10 border border-sky-400/25 dark:border-cyan-400/20">
            <PixelWeatherIcon kind={kind} className="w-10 h-10" />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl font-bold text-slate-900 dark:text-white font-mono">
                {weather.current.temp}
                <span className="text-base align-top">°C</span>
              </span>
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {pick(weather.current.text, WEATHER_KIND_EN[kind])}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <MapPin className="w-3 h-3 text-sky-500" />
                {weather.city}
              </span>
              {status === 'locating' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-600 dark:text-cyan-300">
                  <span className="w-1.5 h-1.5 bg-sky-400 animate-pulse inline-block" />
                  {pick('正在获取位置', 'Locating...')}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <CloudSun className="w-3 h-3 text-amber-500" />
                {pick('体感', 'Feels')} {weather.current.feelsLike}°
              </span>
              <span className="flex items-center gap-1">
                <Droplets className="w-3 h-3 text-sky-500" />
                {pick('湿度', 'Humidity')} {weather.current.humidity}%
              </span>
              <span className="flex items-center gap-1">
                <Wind className="w-3 h-3 text-emerald-500" />
                {pick(
                  `${weather.current.windDir} ${weather.current.windScale} 级`,
                  `Wind Lv.${weather.current.windScale}`
                )}
              </span>
            </div>
          </div>
        </div>

        {/* 3-Day Forecast */}
        <div className="flex items-stretch gap-2 sm:gap-3 overflow-x-auto">
          {weather.daily.map((day) => (
            <div
              key={day.date}
              className="flex-1 sm:flex-none min-w-[4.5rem] px-2.5 py-1.5 rounded-xl bg-white/45 dark:bg-slate-900/55 border border-slate-200/60 dark:border-white/10 text-center"
            >
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {pick(day.weekday, WEEKDAY_EN[day.weekday] ?? day.weekday)}
              </div>
              <PixelWeatherIcon
                kind={getWeatherKind(day.code)}
                className="w-6 h-6 mx-auto my-0.5"
              />
              <div className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200">
                {day.tempMax}°
                <span className="text-slate-400 dark:text-slate-500 font-normal">
                  {' '}
                  / {day.tempMin}°
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Attribution & Location Actions */}
      <div className="mt-3 pt-2 border-t border-slate-200/50 dark:border-white/10 flex flex-col gap-2 text-[10px] font-mono text-slate-400 dark:text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <a
          href={weather.attribution}
          target="_blank"
          rel="noreferrer"
          className="truncate transition-colors hover:text-sky-500 dark:hover:text-cyan-300"
        >
          {pick(`天气数据由 ${weather.source} 提供`, `Weather by ${weather.source}`)}
        </a>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:justify-end">
          {hint && (
            <span className="basis-full text-amber-500 sm:basis-auto dark:text-amber-400">
              {hint}
            </span>
          )}
          {(previewKind || previewHour !== null) && (
            <span className="basis-full text-pink-500 sm:basis-auto dark:text-pink-400">
              {pick('背景预览中', 'Previewing')}
              {previewKind
                ? ` (${pick(
                    WEATHER_KIND_OPTIONS.find((o) => o.kind === previewKind)
                      ?.label ?? previewKind,
                    WEATHER_KIND_EN[previewKind]
                  )}${
                    previewIntensity !== null
                      ? ` · ${pick(
                          getIntensityLabel(previewIntensity),
                          INTENSITY_EN[previewIntensity] ?? `Lv.${previewIntensity}`
                        )}`
                      : ''
                  })`
                : ''}
              {previewHour !== null
                ? ` · ${String(previewHour).padStart(2, '0')}:00`
                : ''}
            </span>
          )}
          <span className="whitespace-nowrap">
            {pick(`更新于 ${weather.updatedAt}`, `Updated ${weather.updatedAt}`)}
          </span>
          <LiquidGlassButton
            type="button"
            accent="sky"
            onClick={onRequestLocation}
            className="min-h-[34px] rounded-full px-3.5 py-1.5 font-mono text-[11px] text-slate-600 hover:text-sky-600 dark:text-slate-300 dark:hover:text-cyan-300"
            contentClassName="gap-1.5 whitespace-nowrap"
            title={pick('使用浏览器定位获取本地天气', 'Use browser location for local weather')}
          >
            <Crosshair className="w-3.5 h-3.5" />
            {status === 'live'
              ? pick('重新定位', 'Relocate')
              : pick('使用我的位置', 'My Location')}
          </LiquidGlassButton>
          <LiquidGlassButton
            type="button"
            accent="sky"
            active={Boolean(showPreview || previewKind)}
            onClick={() => setShowPreview((prev) => !prev)}
            className={`min-h-[34px] rounded-full px-3.5 py-1.5 font-mono text-[11px] ${
              showPreview || previewKind
                ? 'text-sky-600 dark:text-cyan-300'
                : 'text-slate-600 hover:text-sky-600 dark:text-slate-300 dark:hover:text-cyan-300'
            }`}
            contentClassName="gap-1.5 whitespace-nowrap"
            title={pick('临时预览所有天气背景效果', 'Preview weather background effects')}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {pick('效果预览', 'Preview')}
          </LiquidGlassButton>
        </div>
      </div>

      {/* Temporary Weather Background Preview Switcher */}
      {showPreview && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-200/50 dark:border-white/10 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mr-1">
            {pick('背景效果:', 'Backdrop:')}
          </span>
          <LiquidGlassButton
            type="button"
            accent="sky"
            active={!previewKind}
            onClick={() => onSetPreviewKind(null)}
            className={`min-h-[34px] px-3.5 py-1.5 rounded-full text-[11px] font-mono ${
              !previewKind
                ? 'text-sky-700 dark:text-cyan-200 font-semibold'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {pick('自动（实况）', 'Auto (Live)')}
          </LiquidGlassButton>
          {WEATHER_KIND_OPTIONS.map((option) => (
            <LiquidGlassButton
              key={option.kind}
              type="button"
              accent="sky"
              active={previewKind === option.kind}
              onClick={() => onSetPreviewKind(option.kind)}
              className={`min-h-[34px] px-3.5 py-1.5 rounded-full text-[11px] font-mono ${
                previewKind === option.kind
                  ? 'text-sky-700 dark:text-cyan-200 font-semibold'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {pick(option.label, WEATHER_KIND_EN[option.kind])}
            </LiquidGlassButton>
          ))}
        </div>
      )}

      {/* Preview Solar Time */}
      {showPreview && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-mono text-slate-400 dark:text-slate-500">
            {pick('太阳时:', 'Solar Time:')}
          </span>
          <select
            value={previewHour ?? ''}
            onChange={(event) =>
              onSetPreviewHour(
                event.target.value === '' ? null : Number(event.target.value)
              )
            }
            className="rounded-lg border border-slate-300/60 bg-white/40 px-2 py-0.5 font-mono text-[11px] text-slate-600 outline-none transition-colors hover:border-sky-400/50 focus:border-sky-400 dark:border-white/10 dark:bg-slate-900/50 dark:text-slate-300"
            aria-label={pick('预览太阳时', 'Preview solar time')}
            title={pick(
              '按当前位置经度计算的太阳时，用于预览日出、日落和夜间背景',
              'Solar time by longitude to preview sunrise, sunset, and night sky'
            )}
          >
            <option value="">{pick('自动（当前时间）', 'Auto (Current Time)')}</option>
            {PREVIEW_HOURS.map((hour) => (
              <option key={hour} value={hour}>
                {String(hour).padStart(2, '0')}:00
              </option>
            ))}
          </select>
          <span className="ml-1 text-[10px] font-mono text-slate-400 dark:text-slate-500">
            {pick('按经度模拟日出日落与月相', 'Simulates sunrise, sunset & moon phase')}
          </span>
        </div>
      )}

      {/* Preview Intensity Levels */}
      {showPreview && previewKind && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mr-1">
            {pick('强度:', 'Intensity:')}
          </span>
          <LiquidGlassTabs
            ariaLabel={pick('天气强度选择', 'Weather intensity')}
            accent="fuchsia"
            value={String(previewIntensity ?? 1)}
            onChange={(val) => onSetPreviewIntensity(Number(val))}
            options={WEATHER_INTENSITY_LEVELS.map((level) => ({
              id: String(level.value),
              label: pick(level.label, INTENSITY_EN[level.value] ?? `Lv.${level.value}`),
              title: pick(`强度 ${level.value}`, `Level ${level.value}`),
            }))}
            tabClassName="px-4 py-2 text-xs"
          />
          <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 ml-1">
            {pick('影响雨量、水花、雪花密度与积雪层次等', 'Controls rain density, splashes, snow & accumulation')}
          </span>
        </div>
      )}
      </div>
    </TactileLiquidGlassCard>
  );
};
