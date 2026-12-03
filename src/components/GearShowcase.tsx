import React, { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Keyboard,
  Laptop,
  Monitor,
  Mouse,
  Smartphone,
  X,
  Zap,
} from 'lucide-react';
import { PixelBloom } from './PixelBloom';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import { LiquidGlassButton } from './LiquidGlassControls';
import { TerminalPopup } from './TerminalPopup';
import { useLocale } from '../lib/i18n';

type BrandKey =
  | 'apple'
  | 'intel'
  | 'logitech'
  | 'razer'
  | 'hisense'
  | 'keychron'
  | 'royal-kludge'
  | 'cuktech'
  | 'ugreen'
  | 'unknown';

const BRAND_META: Record<
  BrandKey,
  { label: string; badge: string }
> = {
  apple: {
    label: 'APPLE',
    badge:
      'border-slate-400/40 bg-slate-900 text-white dark:border-white/20',
  },
  intel: {
    label: 'INTEL',
    badge: 'border-sky-300/50 bg-sky-600 text-white',
  },
  logitech: {
    label: 'LOGITECH',
    badge: 'border-cyan-300/50 bg-cyan-500 text-slate-950',
  },
  razer: {
    label: 'RAZER',
    badge: 'border-lime-300/50 bg-lime-500 text-slate-950',
  },
  hisense: {
    label: 'HISENSE',
    badge: 'border-rose-300/50 bg-rose-500 text-white',
  },
  keychron: {
    label: 'KEYCHRON',
    badge: 'border-slate-400/40 bg-slate-800 text-white',
  },
  'royal-kludge': {
    label: 'ROYAL KLUDGE',
    badge: 'border-violet-300/50 bg-violet-600 text-white',
  },
  cuktech: {
    label: 'CUKTECH',
    badge: 'border-orange-300/50 bg-orange-500 text-slate-950',
  },
  ugreen: {
    label: 'UGREEN',
    badge: 'border-emerald-300/50 bg-emerald-500 text-slate-950',
  },
  unknown: {
    label: 'OTHER',
    badge:
      'border-dashed border-amber-400/60 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  },
};

const BrandLogo: React.FC<{ brand: BrandKey }> = ({ brand }) => {
  const meta = BRAND_META[brand] ?? BRAND_META.unknown;

  return (
    <span
      className={`flex h-[18px] w-[18px] items-center justify-center rounded-[4px] border shadow-sm ${meta.badge}`}
      title={meta.label}
      aria-label={`${meta.label} 品牌`}
    >
      {brand === 'apple' ? (
        <svg
          viewBox="0 0 24 24"
          className="h-3 w-3"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.08ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
        </svg>
      ) : brand === 'razer' ? (
        <svg
          viewBox="0 0 18 18"
          className="h-3 w-3"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M2 4h4l8 10H9L2 4Zm6 0h4l4 5h-4L8 4Z" />
        </svg>
      ) : brand === 'intel' ? (
        <span className="text-[6px] font-black leading-none tracking-tighter">
          in
        </span>
      ) : brand === 'logitech' ? (
        <span className="text-[9px] font-black leading-none">G</span>
      ) : brand === 'hisense' ? (
        <span className="text-[7px] font-black leading-none">H</span>
      ) : brand === 'keychron' ? (
        <span className="text-[9px] font-black leading-none">K</span>
      ) : brand === 'royal-kludge' ? (
        <span className="text-[6px] font-black leading-none tracking-tighter">
          RK
        </span>
      ) : brand === 'cuktech' ? (
        <span className="text-[8px] font-black leading-none">C</span>
      ) : brand === 'ugreen' ? (
        <span className="text-[6px] font-black leading-none tracking-tighter">
          UG
        </span>
      ) : (
        <span className="font-mono text-[10px] font-bold leading-none">?</span>
      )}
    </span>
  );
};

interface DeviceColor {
  zh: string;
  en: string;
  hex: string;
  hex2?: string;
}

interface Device {
  category: string;
  brand: BrandKey;
  nameZh: string;
  nameEn: string;
  detail: string;
  detailEn?: string;
  color?: DeviceColor;
  icon: React.ReactNode;
}

const CATEGORY_ZH: Record<string, string> = {
  PHONE: '手机',
  LAPTOP: '笔记本',
  DESKTOP: '主机',
  DISPLAY: '显示器',
  MOUSE: '鼠标',
  KEYBOARD: '键盘',
  CHARGER: '充电器',
};

const ColorInfo: React.FC<{ color?: DeviceColor }> = ({ color }) => {
  const { pick } = useLocale();
  if (!color) return null;
  const label = pick(color.zh, color.en);

  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[9px] text-slate-500 dark:text-slate-400">
      <span>{label}</span>
      <span
        className={`h-2.5 shrink-0 rounded-[2px] border border-slate-400/60 shadow-inner dark:border-white/30 ${
          color.hex2 ? 'w-3.5' : 'w-2.5'
        }`}
        style={{
          background: color.hex2
            ? `linear-gradient(to right, ${color.hex} 0 50%, ${color.hex2} 50% 100%)`
            : color.hex,
        }}
        title={label}
      />
    </div>
  );
};

const DEVICES: Device[] = [
  {
    category: 'PHONE',
    brand: 'apple',
    nameZh: 'iPhone 17',
    nameEn: 'iPhone 17',
    detail: '256GB',
    color: { zh: '白色', en: 'White', hex: '#f8fafc' },
    icon: <Smartphone className="h-4 w-4" />,
  },
  {
    category: 'LAPTOP',
    brand: 'apple',
    nameZh: 'MacBook Neo',
    nameEn: 'MacBook Neo',
    detail: '512GB',
    color: { zh: '柑橘黄色', en: 'Citrus', hex: '#d6d96a' },
    icon: <Laptop className="h-4 w-4" />,
  },
  {
    category: 'LAPTOP',
    brand: 'apple',
    nameZh: 'MacBook Pro（M1 Max）',
    nameEn: 'MacBook Pro (M1 Max)',
    detail: '32GB 统一内存 · 512GB',
    detailEn: '32GB Unified Memory · 512GB',
    color: { zh: '银色', en: 'Silver', hex: '#e5e7eb' },
    icon: <Laptop className="h-4 w-4" />,
  },
  {
    category: 'DESKTOP',
    brand: 'intel',
    nameZh: 'Intel NUC13 Extreme 猛禽峡谷',
    nameEn: 'Intel NUC 13 Extreme Raptor Canyon',
    detail: 'i9-13900K · 64GB DDR5 · 3×1TB · RTX 4080 FE 16G 公版',
    detailEn: 'i9-13900K · 64GB DDR5 · 3×1TB · RTX 4080 FE 16GB',
    color: { zh: '黑色', en: 'Black', hex: '#111827' },
    icon: <Cpu className="h-4 w-4" />,
  },
  {
    category: 'DISPLAY',
    brand: 'hisense',
    nameZh: '海信 GX 27 英寸 2027 款 Mini LED 显示器',
    nameEn: 'Hisense GX 27-inch (2027) Mini LED Monitor',
    detail: 'XDR2000 · 2304 分区 · 玻璃基',
    detailEn: 'XDR2000 · 2304 Zones · Glass Substrate',
    color: {
      zh: '正面黑色 / 背面白色',
      en: 'Front Black / Back White',
      hex: '#111827',
      hex2: '#f8fafc',
    },
    icon: <Monitor className="h-4 w-4" />,
  },
  {
    category: 'MOUSE',
    brand: 'logitech',
    nameZh: '罗技 G102 Prodigy 游戏鼠标',
    nameEn: 'Logitech G102 Prodigy Gaming Mouse',
    detail: '第一代',
    detailEn: '1st Gen',
    color: { zh: '黑色', en: 'Black', hex: '#111827' },
    icon: <Mouse className="h-4 w-4" />,
  },
  {
    category: 'MOUSE',
    brand: 'logitech',
    nameZh: '罗技 G102 Prodigy 游戏鼠标',
    nameEn: 'Logitech G102 Prodigy Gaming Mouse',
    detail: '第一代',
    detailEn: '1st Gen',
    color: { zh: '白色', en: 'White', hex: '#f8fafc' },
    icon: <Mouse className="h-4 w-4" />,
  },
  {
    category: 'MOUSE',
    brand: 'logitech',
    nameZh: '罗技 G102 LIGHTSYNC 游戏鼠标',
    nameEn: 'Logitech G102 LIGHTSYNC Gaming Mouse',
    detail: '第二代',
    detailEn: '2nd Gen',
    color: { zh: '蓝色', en: 'Blue', hex: '#3b82f6' },
    icon: <Mouse className="h-4 w-4" />,
  },
  {
    category: 'MOUSE',
    brand: 'logitech',
    nameZh: '罗技 MX Master 3S',
    nameEn: 'Logitech MX Master 3S',
    detail: '办公',
    detailEn: 'Office',
    color: { zh: '黑色', en: 'Black', hex: '#111827' },
    icon: <Mouse className="h-4 w-4" />,
  },
  {
    category: 'KEYBOARD',
    brand: 'razer',
    nameZh: '雷蛇黑寡妇蜘蛛 V4 75% 键盘',
    nameEn: 'Razer BlackWidow V4 75%',
    detail: '75% 配列 · 热插拔',
    detailEn: '75% Layout · Hot-Swap',
    color: { zh: '白色', en: 'White', hex: '#f8fafc' },
    icon: <Keyboard className="h-4 w-4" />,
  },
  {
    category: 'KEYBOARD',
    brand: 'keychron',
    nameZh: 'Keychron 京东京造版 K2',
    nameEn: 'Keychron K2 (JD Edition)',
    detail: '84 配列 · 热插拔 · Gateron G Silver Pro · 办公',
    detailEn: '84-Key · Hot-Swap · Gateron G Silver Pro · Office',
    icon: <Keyboard className="h-4 w-4" />,
  },
  {
    category: 'KEYBOARD',
    brand: 'royal-kludge',
    nameZh: 'RK R98',
    nameEn: 'Royal Kludge R98',
    detail: '98 配列 · 热插拔 · 风铃轴 · Razer PBT 白色键帽',
    detailEn: '98-Key · Hot-Swap · Wind Chime Switches · Razer White PBT',
    color: { zh: '白色', en: 'White', hex: '#f8fafc' },
    icon: <Keyboard className="h-4 w-4" />,
  },
  {
    category: 'KEYBOARD',
    brand: 'royal-kludge',
    nameZh: 'RK R75',
    nameEn: 'Royal Kludge R75',
    detail: '75% 配列 · 热插拔 · 烟雨轴 · Pixel XDA 键帽',
    detailEn: '75% Layout · Hot-Swap · Misty Rain Switches · Pixel XDA',
    color: { zh: '白色', en: 'White', hex: '#f8fafc' },
    icon: <Keyboard className="h-4 w-4" />,
  },
  {
    category: 'CHARGER',
    brand: 'cuktech',
    nameZh: '酷态科 65W 氮化镓充电器 AD653C',
    nameEn: 'CUKTECH 65W GaN Charger AD653C',
    detail: '65W · GaN',
    color: {
      zh: '灰色 / 黑色',
      en: 'Gray / Black',
      hex: '#6b7280',
      hex2: '#111827',
    },
    icon: <Zap className="h-4 w-4" />,
  },
  {
    category: 'CHARGER',
    brand: 'cuktech',
    nameZh: '酷态科 30 号 Ultra 充电器',
    nameEn: 'CUKTECH 30 Ultra Charger',
    detail: '300W · 屏幕 · 5525 电源口',
    detailEn: '300W · Display · DC 5525 Port',
    icon: <Zap className="h-4 w-4" />,
  },
  {
    category: 'CHARGER',
    brand: 'cuktech',
    nameZh: '酷态科 10 号 Ultra 充电器',
    nameEn: 'CUKTECH 10 Ultra Charger',
    detail: '屏幕 · 支持米家',
    detailEn: 'Display · Mi Home',
    icon: <Zap className="h-4 w-4" />,
  },
  {
    category: 'CHARGER',
    brand: 'cuktech',
    nameZh: '酷态科 6 号 Ultra 充电器',
    nameEn: 'CUKTECH 6 Ultra Charger',
    detail: '屏幕 · 支持 AVS',
    detailEn: 'Display · AVS Support',
    icon: <Zap className="h-4 w-4" />,
  },
  {
    category: 'CHARGER',
    brand: 'ugreen',
    nameZh: '绿联 45W 屏显充电器 X740',
    nameEn: 'UGREEN 45W Display Charger X740',
    detail: '45W · 屏幕显示',
    detailEn: '45W · Smart Display',
    icon: <Zap className="h-4 w-4" />,
  },
];

export const GearShowcase: React.FC = () => {
  const { pick } = useLocale();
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
        title={pick('查看我的电子产品柜', 'Open gear cabinet')}
      >
        <TactileLiquidGlassCard
          accentRgb={[16, 185, 129]}
          radius={20}
          opticalReveal
          revealOnView
          revealDelayMs={200}
          shockwave
          className="about-reveal flex h-full flex-col transition-transform group-hover:-translate-y-0.5"
          contentClassName="flex h-full flex-col"
        >
          <div className="flex h-full flex-col gap-2 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[9px] tracking-wider text-emerald-600 dark:text-emerald-300">
                  {pick('数码装备', 'GEAR / CABINET')}
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {pick('我的电子产品柜', 'My Gear Cabinet')}
                </h3>
              </div>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] text-emerald-700 dark:text-emerald-300">
                {DEVICES.length.toString().padStart(2, '0')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-sky-600 dark:text-cyan-300">
              <Cpu className="h-3.5 w-3.5" />
              {pick('设备与外设', 'GADGETS / HARDWARE')}
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {pick(
                '正在服役的手机、电脑、显示器与外设，以及那些留下深刻印象的设备。',
                'Daily-driver phones, computers, monitors, peripherals, and memorable hardware.'
              )}
            </p>
            <span className="mt-auto inline-flex items-center gap-1 font-mono text-[9px] text-slate-400 transition-colors group-hover:text-emerald-600 dark:group-hover:text-emerald-300">
              {pick('点击打开清单 →', 'CLICK TO OPEN →')}
            </span>
          </div>
        </TactileLiquidGlassCard>
      </button>

      <PixelBloom
        open={open}
        originRect={originRect}
        onClose={closePopup}
        ariaLabel={pick('我的电子产品柜', 'My Gear Cabinet')}
        targetWidth={720}
        targetHeight={570}
        lockScroll
        zIndex={95}
        backdropClassName="bg-slate-950/45 backdrop-blur-[3px]"
        panelClassName="border border-emerald-300/40 dark:border-emerald-300/20"
        tactileGlass={{
          accentRgb: [16, 185, 129],
          svgRefraction: true,
          shockwave: true,
        }}
        onSourceVisibilityChange={setSourceHidden}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-emerald-500/20 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2 font-mono">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
              <Cpu className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                {pick('我的电子产品柜', 'GEAR CABINET')}
              </div>
              <div className="text-[9px] text-slate-500">
                {pick(`${DEVICES.length} 件设备 · 正在服役`, `${DEVICES.length} DEVICES · ACTIVE`)}
              </div>
            </div>
          </div>
          <LiquidGlassButton
            type="button"
            accent="rose"
            onClick={closePopup}
            className="h-8 w-8 shrink-0 rounded-full text-slate-500 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-300"
            aria-label={pick('收起我的电子产品柜', 'Close gear cabinet')}
            title={pick('收起', 'Close')}
          >
            <X className="h-4 w-4" />
          </LiquidGlassButton>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
          <div className="mb-2 flex items-center gap-2 font-mono text-[9px] text-slate-500">
            <span className="h-1.5 w-1.5 bg-emerald-400" />
            {pick('正在服役', 'CURRENTLY IN SERVICE')}
          </div>
          <div className="space-y-2">
            {DEVICES.map((device, index) => (
              <div
                key={`${device.category}-${device.nameEn}-${device.detail}-${device.color?.en ?? 'none'}`}
                className="about-reveal flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-white/10 dark:bg-white/[0.035]"
                style={{ animationDelay: `${index * 35}ms` }}
              >
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-slate-950 text-emerald-300">
                  {device.icon}
                  <span className="absolute -bottom-1 -right-1">
                    <BrandLogo brand={device.brand} />
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-[11px] font-semibold text-slate-900 dark:text-white">
                      {pick(device.nameZh, device.nameEn)}
                    </span>
                    <span className="font-mono text-[8px] text-slate-400">
                      {BRAND_META[device.brand].label} ·{' '}
                      {pick(CATEGORY_ZH[device.category] ?? device.category, device.category)}
                    </span>
                  </div>
                  <ColorInfo color={device.color} />
                </div>
                <div className="max-w-[46%] shrink-0 text-right">
                  <div className="font-mono text-[9px] leading-relaxed text-slate-500">
                    {pick(device.detail, device.detailEn ?? device.detail)}
                  </div>
                  <div className="mt-1 font-mono text-[8px] text-emerald-600 dark:text-emerald-400">
                    {pick('服役中', 'ACTIVE')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-emerald-500/15 px-4 py-2 font-mono text-[9px] text-slate-500">
          <span>{pick('装备清单', '[EOF] gear inventory')}</span>
          <span>{pick('点击空白处关闭', 'click outside to close')}</span>
        </div>
      </PixelBloom>
    </>
  );
};

export const TerminalGearShowcase: React.FC = () => {
  const { pick } = useLocale();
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
        className="group flex h-full flex-col gap-2 rounded-xl border border-emerald-500/30 bg-white/40 p-3 text-left transition-opacity duration-200 hover:border-emerald-400/60 hover:bg-emerald-500/5 dark:bg-slate-950/50"
        title={pick('查看电子产品柜', 'View gear cabinet')}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[9px] tracking-wider text-emerald-700 dark:text-emerald-300">
              {pick('数码装备', 'GEAR CABINET')}
            </div>
            <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {pick('我的电子产品柜', 'My Gear Cabinet')}
            </h3>
          </div>
          <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] text-emerald-700 dark:text-emerald-300">
            {DEVICES.length.toString().padStart(2, '0')}
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px] text-cyan-700 dark:text-cyan-300">
          <Cpu className="h-3.5 w-3.5" />
          {pick('设备与外设', 'gadgets / hardware')}
        </div>
        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
          {pick(
            '正在服役的手机、电脑、显示器与外设，以及那些留下深刻印象的设备。',
            'Daily-driver phones, computers, monitors, peripherals, and memorable hardware.'
          )}
        </p>
        <span className="mt-auto font-mono text-[9px] text-emerald-600 transition-colors group-hover:text-emerald-500 dark:text-emerald-300">
          $ cat gear.log <span className="animate-pulse">_</span>
        </span>
      </button>

      <TerminalPopup
        open={open}
        originRect={originRect}
        onClose={closePopup}
        accent="emerald"
        icon={<Cpu className="h-3.5 w-3.5" />}
        title="carlos@libai:~/about/gear"
        subtitle={pick(`${DEVICES.length} 件设备 · 正在服役`, `${DEVICES.length} DEVICES · ACTIVE`)}
        footerLeft={pick('装备清单', '[EOF] gear inventory')}
        targetHeight={570}
      >
        <div className="space-y-2">
          <div className="mb-1 font-mono text-[10px] text-slate-500">
            <span className="text-emerald-700 dark:text-emerald-400">$</span>{' '}
            ls -la ~/devices
          </div>
          {DEVICES.map((device) => (
            <div
              key={`${device.category}-${device.nameEn}-${device.detail}-${device.color?.en ?? 'none'}`}
              className="flex items-center gap-3 rounded-lg border border-emerald-500/15 bg-emerald-500/[0.03] p-2.5"
            >
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded border border-emerald-500/25 bg-slate-900 text-emerald-300">
                {device.icon}
                <span className="absolute -bottom-1 -right-1">
                  <BrandLogo brand={device.brand} />
                </span>
              </span>
              <div className="min-w-0 flex-1 font-mono">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                    {pick(device.nameZh, device.nameEn)}
                  </span>
                  <span className="text-[8px] text-emerald-700 dark:text-emerald-400">
                    {BRAND_META[device.brand].label} ·{' '}
                    {pick(CATEGORY_ZH[device.category] ?? device.category, device.category)}
                  </span>
                </div>
                <ColorInfo color={device.color} />
              </div>
              <div className="max-w-[46%] shrink-0 text-right font-mono text-[9px] leading-relaxed text-slate-500 dark:text-slate-400">
                {pick(device.detail, device.detailEn ?? device.detail)}
              </div>
            </div>
          ))}
        </div>
      </TerminalPopup>
    </>
  );
};
