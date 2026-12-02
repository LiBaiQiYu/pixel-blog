'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { setWebGLGlassClarity } from './liquid-glass/engine';

export type EffectsPreference = 'auto' | 'high' | 'low' | 'custom';
export type EffectsPresetTier = 'high' | 'low';
export type EffectsResolvedMode = 'high' | 'low' | 'custom';

export type CardWebGLMode = 'off' | '30fps' | '60fps';

export interface CustomEffectsConfig {
  /** WebGL2 liquid glass on Navbar */
  webglNavbar: boolean;
  /** Shared WebGL2 liquid glass on buttons, tabs, inputs, floating bars */
  webglControls: boolean;
  /** WebGL2 liquid glass translucency / clarity (0 = frosted, 50 = default, 100 = crystal clear) */
  webglGlassClarity: number;
  /** WebGL caustic rim + advancing pale-blue wavefront on cards & modals */
  cardWebGL: CardWebGLMode;
  /** SVG feDisplacementMap refraction lens during card/modal reveal (requires cardWebGL !== 'off') */
  cardSvgRefraction: boolean;
  /** Click shockwave ripple on glass cards (requires cardWebGL !== 'off') */
  cardShockwave: boolean;
  /** CSS backdrop-filter blur radius in px (0 = off, up to 24px) */
  backdropBlurPx: number;
  /** CSS glass card/panel background transparency (0 = solid opaque, 30 = default glass, 100 = fully transparent) */
  glassBgTransparency: number;
}

export interface MobileVisualConfig {
  webglGlassClarity: number;
  backdropBlurPx: number;
  glassBgTransparency: number;
}

export interface EffectsCapabilities {
  /** WebGL2 refractive liquid glass on Navbar */
  webglNavbar: boolean;
  /** Shared WebGL2 liquid glass on buttons, tabs, inputs, floating bars */
  webglControls: boolean;
  /** WebGL2 glass translucency / clarity scalar (0..100) */
  webglGlassClarity: number;
  /** WebGL caustic rim + advancing pale-blue wavefront on TactileLiquidGlassCard */
  cardWebGL: boolean;
  /** SVG feDisplacementMap refraction warp on TactileLiquidGlassCard & bloom modals */
  cardSvgRefraction: boolean;
  /** Click shockwave ripple on TactileLiquidGlassCard */
  cardShockwave: boolean;
  /** Active FPS cap for TactileLiquidGlassCard WebGL rendering (0 when off) */
  cardFpsCap: number;
  /** CSS backdrop-filter blur radius in px (0..24) */
  backdropBlurPx: number;
  /** CSS glass card/panel background transparency (0..100) */
  glassBgTransparency: number;
}

export const PRESET_CONFIGS: Record<EffectsPresetTier, CustomEffectsConfig> = {
  high: {
    webglNavbar: true,
    webglControls: true,
    webglGlassClarity: 50,
    cardWebGL: '60fps',
    cardSvgRefraction: true,
    cardShockwave: true,
    backdropBlurPx: 16,
    glassBgTransparency: 30,
  },
  low: {
    webglNavbar: false,
    webglControls: false,
    webglGlassClarity: 50,
    cardWebGL: 'off',
    cardSvgRefraction: false,
    cardShockwave: false,
    backdropBlurPx: 0,
    glassBgTransparency: 9,
  },
};

export const DEFAULT_CUSTOM_CONFIG: CustomEffectsConfig = {
  webglNavbar: true,
  webglControls: false,
  webglGlassClarity: 50,
  cardWebGL: '30fps',
  cardSvgRefraction: false,
  cardShockwave: true,
  backdropBlurPx: 10,
  glassBgTransparency: 30,
};

export const DEFAULT_MOBILE_VISUAL_CONFIG: MobileVisualConfig = {
  webglGlassClarity: 50,
  backdropBlurPx: 0,
  glassBgTransparency: 9,
};

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function configToCapabilities(
  config: CustomEffectsConfig
): EffectsCapabilities {
  const cardEnabled = config.cardWebGL !== 'off';
  return {
    webglNavbar: config.webglNavbar,
    webglControls: config.webglControls,
    webglGlassClarity: clampInt(config.webglGlassClarity, 0, 100),
    cardWebGL: cardEnabled,
    cardSvgRefraction: cardEnabled && config.cardSvgRefraction,
    cardShockwave: cardEnabled && config.cardShockwave,
    cardFpsCap:
      config.cardWebGL === '60fps'
        ? 60
        : config.cardWebGL === '30fps'
          ? 30
          : 0,
    backdropBlurPx: clampInt(config.backdropBlurPx, 0, 24),
    glassBgTransparency: clampInt(config.glassBgTransparency, 0, 100),
  };
}

export const EFFECTS_MODE_META: Record<
  EffectsResolvedMode,
  { label: string; shortLabel: string; description: string }
> = {
  high: {
    label: '极致特效',
    shortLabel: '极致',
    description: '全开 WebGL2 导航栏/控件折射、60fps 卡片光幕与 SVG 折射滤镜',
  },
  low: {
    label: '极速模式',
    shortLabel: '极速',
    description: '关闭所有 WebGL 与 SVG 滤镜，纯轻量 CSS 玻璃（不影响天气背景）',
  },
  custom: {
    label: '自定义模式',
    shortLabel: '自定义',
    description: '自由调节 WebGL2 通透度、背景模糊度及各项光学特效开关',
  },
};

const STORAGE_PREF_KEY = 'pixel-blog-effects-quality';
const STORAGE_CUSTOM_KEY = 'pixel-blog-effects-custom';
const STORAGE_MOBILE_VISUAL_KEY = 'pixel-blog-effects-mobile-visual';

function sanitizeCustomConfig(raw: unknown): CustomEffectsConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_CUSTOM_CONFIG;
  const obj = raw as Record<string, unknown>;
  const cardWebGL: CardWebGLMode =
    obj.cardWebGL === 'off' ||
    obj.cardWebGL === '30fps' ||
    obj.cardWebGL === '60fps'
      ? obj.cardWebGL
      : DEFAULT_CUSTOM_CONFIG.cardWebGL;

  let backdropBlurPx = DEFAULT_CUSTOM_CONFIG.backdropBlurPx;
  if (
    typeof obj.backdropBlurPx === 'number' &&
    Number.isFinite(obj.backdropBlurPx)
  ) {
    backdropBlurPx = clampInt(obj.backdropBlurPx, 0, 24);
  } else if (obj.backdropBlur === 'off') {
    backdropBlurPx = 0;
  } else if (obj.backdropBlur === 'light') {
    backdropBlurPx = 8;
  } else if (obj.backdropBlur === 'full') {
    backdropBlurPx = 16;
  }

  const webglGlassClarity =
    typeof obj.webglGlassClarity === 'number' &&
    Number.isFinite(obj.webglGlassClarity)
      ? clampInt(obj.webglGlassClarity, 0, 100)
      : DEFAULT_CUSTOM_CONFIG.webglGlassClarity;

  const glassBgTransparency =
    typeof obj.glassBgTransparency === 'number' &&
    Number.isFinite(obj.glassBgTransparency)
      ? clampInt(obj.glassBgTransparency, 0, 100)
      : DEFAULT_CUSTOM_CONFIG.glassBgTransparency;

  return {
    webglNavbar:
      typeof obj.webglNavbar === 'boolean'
        ? obj.webglNavbar
        : DEFAULT_CUSTOM_CONFIG.webglNavbar,
    webglControls:
      typeof obj.webglControls === 'boolean'
        ? obj.webglControls
        : DEFAULT_CUSTOM_CONFIG.webglControls,
    webglGlassClarity,
    cardWebGL,
    cardSvgRefraction:
      typeof obj.cardSvgRefraction === 'boolean'
        ? obj.cardSvgRefraction
        : DEFAULT_CUSTOM_CONFIG.cardSvgRefraction,
    cardShockwave:
      typeof obj.cardShockwave === 'boolean'
        ? obj.cardShockwave
        : DEFAULT_CUSTOM_CONFIG.cardShockwave,
    backdropBlurPx,
    glassBgTransparency,
  };
}

function sanitizeMobileVisualConfig(raw: unknown): MobileVisualConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_MOBILE_VISUAL_CONFIG;
  const obj = raw as Record<string, unknown>;
  return {
    webglGlassClarity:
      typeof obj.webglGlassClarity === 'number' &&
      Number.isFinite(obj.webglGlassClarity)
        ? clampInt(obj.webglGlassClarity, 0, 100)
        : DEFAULT_MOBILE_VISUAL_CONFIG.webglGlassClarity,
    backdropBlurPx:
      typeof obj.backdropBlurPx === 'number' &&
      Number.isFinite(obj.backdropBlurPx)
        ? clampInt(obj.backdropBlurPx, 0, 24)
        : DEFAULT_MOBILE_VISUAL_CONFIG.backdropBlurPx,
    glassBgTransparency:
      typeof obj.glassBgTransparency === 'number' &&
      Number.isFinite(obj.glassBgTransparency)
        ? clampInt(obj.glassBgTransparency, 0, 100)
        : DEFAULT_MOBILE_VISUAL_CONFIG.glassBgTransparency,
  };
}

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const smallViewport = window.innerWidth < 768;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return coarsePointer || smallViewport || mobileUa;
}

export function detectAutoEffectsTier(): EffectsPresetTier {
  if (typeof window === 'undefined') return 'low';

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return 'low';
  }

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };

  if (nav.connection?.saveData) {
    return 'low';
  }

  if (detectMobileDevice()) {
    return 'low';
  }

  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory;
  if (cores <= 2 || (memory !== undefined && memory <= 2)) {
    return 'low';
  }

  return 'high';
}

interface EffectsQualityContextValue {
  isMobile: boolean;
  preference: EffectsPreference;
  tier: EffectsResolvedMode;
  autoTier: EffectsPresetTier;
  customConfig: CustomEffectsConfig;
  mobileVisualConfig: MobileVisualConfig;
  capabilities: EffectsCapabilities;
  setPreference: (next: EffectsPreference) => void;
  updateCustomConfig: (patch: Partial<CustomEffectsConfig>) => void;
  updateMobileVisualConfig: (patch: Partial<MobileVisualConfig>) => void;
  resetCustomConfig: () => void;
  resetMobileVisualConfig: () => void;
  /** True when FPS watchdog detected sustained low FPS in high tier */
  lowFpsSuggested: boolean;
  dismissLowFpsSuggestion: () => void;
}

const DEFAULT_CONTEXT: EffectsQualityContextValue = {
  isMobile: false,
  preference: 'auto',
  tier: 'low',
  autoTier: 'low',
  customConfig: DEFAULT_CUSTOM_CONFIG,
  mobileVisualConfig: DEFAULT_MOBILE_VISUAL_CONFIG,
  capabilities: configToCapabilities(PRESET_CONFIGS.low),
  setPreference: () => {},
  updateCustomConfig: () => {},
  updateMobileVisualConfig: () => {},
  resetCustomConfig: () => {},
  resetMobileVisualConfig: () => {},
  lowFpsSuggested: false,
  dismissLowFpsSuggestion: () => {},
};

const EffectsQualityContext =
  createContext<EffectsQualityContextValue>(DEFAULT_CONTEXT);

export const EffectsQualityProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [isMobile, setIsMobile] = useState(false);
  const [preference, setPreferenceState] = useState<EffectsPreference>('auto');
  // Default to 'low' during SSR / initial boot so mobile never allocates heavy card/control WebGL contexts
  const [autoTier, setAutoTier] = useState<EffectsPresetTier>('low');
  const [customConfig, setCustomConfig] = useState<CustomEffectsConfig>(
    DEFAULT_CUSTOM_CONFIG
  );
  const [mobileVisualConfig, setMobileVisualConfig] =
    useState<MobileVisualConfig>(DEFAULT_MOBILE_VISUAL_CONFIG);
  const [lowFpsSuggested, setLowFpsSuggested] = useState(false);
  const [watchdogDismissed, setWatchdogDismissed] = useState(false);

  useEffect(() => {
    const syncEnv = () => {
      setIsMobile(detectMobileDevice());
      setAutoTier(detectAutoEffectsTier());
    };
    syncEnv();

    try {
      const saved = window.localStorage.getItem(STORAGE_PREF_KEY);
      if (
        saved === 'auto' ||
        saved === 'high' ||
        saved === 'low' ||
        saved === 'custom'
      ) {
        setPreferenceState(saved);
      } else if (saved === 'medium') {
        setPreferenceState('auto');
        window.localStorage.setItem(STORAGE_PREF_KEY, 'auto');
      }

      const savedCustom = window.localStorage.getItem(STORAGE_CUSTOM_KEY);
      if (savedCustom) {
        setCustomConfig(sanitizeCustomConfig(JSON.parse(savedCustom)));
      }

      const savedMobile = window.localStorage.getItem(
        STORAGE_MOBILE_VISUAL_KEY
      );
      if (savedMobile) {
        setMobileVisualConfig(
          sanitizeMobileVisualConfig(JSON.parse(savedMobile))
        );
      }
    } catch {
      // ignore storage restrictions
    }

    const reducedMotionMq = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    );
    const pointerMq = window.matchMedia('(pointer: coarse)');
    const viewportMq = window.matchMedia('(max-width: 767px)');
    reducedMotionMq.addEventListener?.('change', syncEnv);
    pointerMq.addEventListener?.('change', syncEnv);
    viewportMq.addEventListener?.('change', syncEnv);

    return () => {
      reducedMotionMq.removeEventListener?.('change', syncEnv);
      pointerMq.removeEventListener?.('change', syncEnv);
      viewportMq.removeEventListener?.('change', syncEnv);
    };
  }, []);

  const tier: EffectsResolvedMode = isMobile
    ? 'low'
    : preference === 'auto'
      ? autoTier
      : preference;

  const capabilities = useMemo<EffectsCapabilities>(() => {
    // Mobile guardrail: stay on low/fast baseline for cards & controls, keep ONLY Navbar WebGL2,
    // and let the user safely adjust clarity, backdrop blur, and glass transparency.
    if (isMobile) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      return {
        webglNavbar: !reducedMotion,
        webglControls: false,
        webglGlassClarity: clampInt(mobileVisualConfig.webglGlassClarity, 0, 100),
        cardWebGL: false,
        cardSvgRefraction: false,
        cardShockwave: false,
        cardFpsCap: 0,
        backdropBlurPx: clampInt(mobileVisualConfig.backdropBlurPx, 0, 24),
        glassBgTransparency: clampInt(
          mobileVisualConfig.glassBgTransparency,
          0,
          100
        ),
      };
    }

    const activeConfig =
      tier === 'custom' ? customConfig : PRESET_CONFIGS[tier];
    return configToCapabilities(activeConfig);
  }, [isMobile, tier, customConfig, mobileVisualConfig]);

  useEffect(() => {
    const root = document.documentElement;
    const bgAlpha = Math.max(
      0,
      Math.min(1, 1 - capabilities.glassBgTransparency / 100)
    );
    root.setAttribute('data-effects', tier);
    root.setAttribute('data-effects-mobile', isMobile ? 'true' : 'false');
    root.setAttribute(
      'data-glass-blur',
      capabilities.backdropBlurPx > 0 ? 'on' : 'off'
    );
    root.style.setProperty('--glass-blur-px', `${capabilities.backdropBlurPx}px`);
    root.style.setProperty('--glass-bg-alpha', bgAlpha.toFixed(3));
    root.setAttribute(
      'data-glass-transparency',
      String(capabilities.glassBgTransparency)
    );
    root.setAttribute(
      'data-webgl-clarity',
      String(capabilities.webglGlassClarity)
    );
    setWebGLGlassClarity(capabilities.webglGlassClarity);
  }, [
    isMobile,
    tier,
    capabilities.backdropBlurPx,
    capabilities.glassBgTransparency,
    capabilities.webglGlassClarity,
  ]);

  const setPreference = useCallback((next: EffectsPreference) => {
    setPreferenceState(next);
    setLowFpsSuggested(false);
    try {
      window.localStorage.setItem(STORAGE_PREF_KEY, next);
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const updateCustomConfig = useCallback(
    (patch: Partial<CustomEffectsConfig>) => {
      setCustomConfig((prev) => {
        const next = sanitizeCustomConfig({ ...prev, ...patch });
        try {
          window.localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(next));
        } catch {
          // ignore storage restrictions
        }
        return next;
      });
      setPreferenceState('custom');
      setLowFpsSuggested(false);
      try {
        window.localStorage.setItem(STORAGE_PREF_KEY, 'custom');
      } catch {
        // ignore storage restrictions
      }
    },
    []
  );

  const updateMobileVisualConfig = useCallback(
    (patch: Partial<MobileVisualConfig>) => {
      setMobileVisualConfig((prev) => {
        const next = sanitizeMobileVisualConfig({ ...prev, ...patch });
        try {
          window.localStorage.setItem(
            STORAGE_MOBILE_VISUAL_KEY,
            JSON.stringify(next)
          );
        } catch {
          // ignore storage restrictions
        }
        return next;
      });
    },
    []
  );

  const resetCustomConfig = useCallback(() => {
    setCustomConfig(DEFAULT_CUSTOM_CONFIG);
    try {
      window.localStorage.setItem(
        STORAGE_CUSTOM_KEY,
        JSON.stringify(DEFAULT_CUSTOM_CONFIG)
      );
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const resetMobileVisualConfig = useCallback(() => {
    setMobileVisualConfig(DEFAULT_MOBILE_VISUAL_CONFIG);
    try {
      window.localStorage.setItem(
        STORAGE_MOBILE_VISUAL_KEY,
        JSON.stringify(DEFAULT_MOBILE_VISUAL_CONFIG)
      );
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const dismissLowFpsSuggestion = useCallback(() => {
    setLowFpsSuggested(false);
    setWatchdogDismissed(true);
  }, []);

  // Lightweight FPS watchdog: only active in desktop 'high' tier to suggest downgrading if device struggles
  useEffect(() => {
    if (isMobile || tier !== 'high' || watchdogDismissed) {
      setLowFpsSuggested(false);
      return;
    }

    let rafId = 0;
    let frames = 0;
    let windowStart = performance.now();
    let consecutiveLowWindows = 0;
    let stopped = false;

    const startTimer = window.setTimeout(() => {
      windowStart = performance.now();
      frames = 0;

      const tick = (now: number) => {
        if (stopped) return;
        if (document.hidden) {
          windowStart = now;
          frames = 0;
          rafId = window.requestAnimationFrame(tick);
          return;
        }

        frames += 1;
        const elapsed = now - windowStart;
        if (elapsed >= 1500) {
          const fps = (frames * 1000) / elapsed;
          if (fps < 24) {
            consecutiveLowWindows += 1;
            if (consecutiveLowWindows >= 2) {
              setLowFpsSuggested(true);
              stopped = true;
              return;
            }
          } else {
            consecutiveLowWindows = 0;
          }
          windowStart = now;
          frames = 0;
        }
        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    }, 2500);

    return () => {
      stopped = true;
      window.clearTimeout(startTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isMobile, tier, watchdogDismissed]);

  const value = useMemo<EffectsQualityContextValue>(
    () => ({
      isMobile,
      preference,
      tier,
      autoTier,
      customConfig,
      mobileVisualConfig,
      capabilities,
      setPreference,
      updateCustomConfig,
      updateMobileVisualConfig,
      resetCustomConfig,
      resetMobileVisualConfig,
      lowFpsSuggested,
      dismissLowFpsSuggestion,
    }),
    [
      isMobile,
      preference,
      tier,
      autoTier,
      customConfig,
      mobileVisualConfig,
      capabilities,
      setPreference,
      updateCustomConfig,
      updateMobileVisualConfig,
      resetCustomConfig,
      resetMobileVisualConfig,
      lowFpsSuggested,
      dismissLowFpsSuggestion,
    ]
  );

  return (
    <EffectsQualityContext.Provider value={value}>
      {children}
    </EffectsQualityContext.Provider>
  );
};

export function useEffectsQuality(): EffectsQualityContextValue {
  return useContext(EffectsQualityContext);
}
