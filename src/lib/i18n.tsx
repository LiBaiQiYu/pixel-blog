'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { BlogPost } from '../types/blog';
import type { GalleryPhoto } from '../types/gallery';

export type Locale = 'zh' | 'en';

export const LOCALE_STORAGE_KEY = 'pixel_blog_locale_v1';

export function detectDeviceLocale(): Locale {
  if (typeof navigator === 'undefined') return 'zh';
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
  const primary = (candidates[0] || '').trim().toLowerCase();
  return primary.startsWith('zh') ? 'zh' : 'en';
}

export function readInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'zh';
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // Ignore storage read errors
  }
  return detectDeviceLocale();
}

export interface LocaleContextValue {
  locale: Locale;
  isEn: boolean;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  pick: <T>(zh: T, en: T) => T;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'zh',
  isEn: false,
  setLocale: () => {},
  toggleLocale: () => {},
  pick: <T,>(zh: T) => zh,
});

export const LocaleProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [locale, setLocaleState] = useState<Locale>('zh');

  useEffect(() => {
    const initial = readInitialLocale();
    setLocaleState(initial);
    document.documentElement.lang = initial === 'en' ? 'en' : 'zh-CN';
    document.documentElement.dataset.locale = initial;
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN';
      document.documentElement.dataset.locale = next;
    }
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'zh' ? 'en' : 'zh');
  }, [locale, setLocale]);

  const pick = useCallback(
    <T,>(zh: T, en: T): T => (locale === 'en' ? en : zh),
    [locale]
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      isEn: locale === 'en',
      setLocale,
      toggleLocale,
      pick,
    }),
    [locale, setLocale, toggleLocale, pick]
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
};

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

// ---- Content Localization Helpers ----

const CATEGORY_EN_MAP: Record<string, string> = {
  全部: 'All',
  技术: 'Tech',
  前端: 'Frontend',
  开发: 'Dev',
  工程: 'Engineering',
  随笔: 'Essays',
  思考: 'Thoughts',
  散文: 'Prose',
  生活: 'Life',
  日常: 'Daily',
  旅行: 'Travel',
  游记: 'Travel',
  摄影: 'Photography',
  风景: 'Landscape',
  街头: 'Street',
  建筑: 'Architecture',
  人像: 'Portrait',
  美食: 'Food',
  夜景: 'Night',
  游戏: 'Gaming',
  工具: 'Tools',
  笔记: 'Notes',
  设计: 'Design',
  复盘: 'Review',
  杂谈: 'Notes',
};

export function translateCategory(category: string, locale: Locale): string {
  if (locale !== 'en') return category;
  return CATEGORY_EN_MAP[category.trim()] ?? category;
}

export function translateReadTime(readTime: string, locale: Locale): string {
  if (locale !== 'en') return readTime;
  const match = readTime.match(/(\d+)/);
  if (match && /分钟|分/.test(readTime)) {
    return `${match[1]} min read`;
  }
  return readTime;
}

export function formatMonthGroup(monthKey: string, locale: Locale): string {
  if (locale !== 'en') return monthKey;
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const names = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return monthIdx >= 0 && monthIdx < 12 ? `${names[monthIdx]} ${year}` : monthKey;
}

export interface LocalizedBlogPost extends BlogPost {
  /** True when the post has a dedicated English translation */
  hasEnTranslation: boolean;
  /** True when viewing in English and falling back to the original Chinese body */
  isFallbackLocale: boolean;
  /** Localized category display label (keep post.category intact for filtering) */
  categoryLabel: string;
}

export function localizePost(
  post: BlogPost,
  locale: Locale
): LocalizedBlogPost {
  const en = post.en;
  const hasEnTranslation = Boolean(en && (en.title || en.markdown));

  if (locale === 'en' && en && hasEnTranslation) {
    return {
      ...post,
      title: en.title || post.title,
      subtitle: en.subtitle ?? post.subtitle,
      tags: en.tags && en.tags.length > 0 ? en.tags : post.tags,
      readTime: en.readTime || translateReadTime(post.readTime, 'en'),
      excerpt: en.excerpt ?? post.excerpt,
      markdown: en.markdown || post.markdown,
      hasEnTranslation: true,
      isFallbackLocale: false,
      categoryLabel: translateCategory(en.category || post.category, 'en'),
    };
  }

  return {
    ...post,
    readTime: translateReadTime(post.readTime, locale),
    hasEnTranslation,
    isFallbackLocale: locale === 'en' && !hasEnTranslation,
    categoryLabel: translateCategory(post.category, locale),
  };
}

export interface LocalizedGalleryPhoto extends GalleryPhoto {
  categoryLabel: string;
}

export function localizePhoto(
  photo: GalleryPhoto,
  locale: Locale
): LocalizedGalleryPhoto {
  if (locale !== 'en') {
    return {
      ...photo,
      categoryLabel: photo.category,
    };
  }

  return {
    ...photo,
    title: photo.titleEn || photo.title,
    description: photo.descriptionEn || photo.description,
    area: photo.areaEn || photo.area,
    place: photo.placeEn || photo.place,
    locationName: photo.locationNameEn || photo.locationName,
    categoryLabel: translateCategory(photo.category, 'en'),
  };
}

const EXIF_LABEL_EN_MAP: Record<string, string> = {
  拍摄时间: 'Captured',
  相机: 'Camera',
  机身: 'Body',
  镜头: 'Lens',
  焦距: 'Focal Length',
  等效焦距: '35mm Equiv.',
  '35mm 等效': '35mm Equiv.',
  光圈: 'Aperture',
  快门: 'Shutter',
  曝光时间: 'Exposure',
  曝光补偿: 'Exp. Bias',
  曝光程序: 'Exp. Program',
  曝光模式: 'Exp. Mode',
  感光度: 'ISO',
  亮度: 'Brightness',
  分辨率: 'Resolution',
  像素: 'Pixels',
  尺寸: 'Dimensions',
  文件名: 'Filename',
  文件大小: 'File Size',
  格式: 'Format',
  时区: 'Time Zone',
  软件: 'Software',
  色彩空间: 'Color Space',
  白平衡: 'White Balance',
  测光模式: 'Metering',
  场景捕捉类型: 'Scene Type',
  闪光灯: 'Flash',
  海拔: 'Altitude',
  地点: 'Location',
  经纬度: 'Coordinates',
  实况照片: 'Live Photo',
  基础信息: 'BASIC INFO',
  基本信息: 'BASIC INFO',
  拍摄参数: 'EXIF PARAMETERS',
  设备信息: 'EQUIPMENT',
  拍摄模式: 'SHOOTING MODE',
  技术参数: 'TECHNICAL',
  地理信息: 'LOCATION',
  图像信息: 'IMAGE INFO',
  'BASIC // 基本信息': 'BASIC INFO',
  'EXIF // 拍摄参数': 'EXIF PARAMETERS',
  'DEVICE // 设备信息': 'EQUIPMENT',
  'MODE // 拍摄模式': 'SHOOTING MODE',
  'TECH // 技术参数': 'TECHNICAL',
};

const EXIF_SECTION_ZH_MAP: Record<string, string> = {
  'BASIC // 基本信息': '基本信息',
  'EXIF // 拍摄参数': '拍摄参数',
  'DEVICE // 设备信息': '设备信息',
  'MODE // 拍摄模式': '拍摄模式',
  'TECH // 技术参数': '技术参数',
};

export function translateExifLabel(label: string, locale: Locale): string {
  const trimmed = label.trim();
  if (locale !== 'en') {
    return EXIF_SECTION_ZH_MAP[trimmed] ?? trimmed;
  }
  return EXIF_LABEL_EN_MAP[trimmed] ?? trimmed;
}
