// 8-bit 动态配乐的「乐理层」：把 天气 + 时刻 + 强度 连续映射成音乐参数。
// 不含任何固定曲谱；具体音符由 chiptune-music.ts 在运行时随机生成。

import type { WeatherKind } from '../types/weather';

export interface MusicContext {
  kind: WeatherKind;
  /** 0-24，可带小数 */
  hour: number;
  /** 天气强度，约 0-1.5 */
  intensity: number;
}

export const SCALES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygDom: [0, 1, 4, 5, 7, 8, 10],
} as const;
export type ScaleName = keyof typeof SCALES;

export type Mood = 'bright' | 'mellow' | 'dark' | 'tense';

/** 和弦进行池：每项是 4 个和弦的音阶级数（0 = 主和弦）。 */
export const PROGRESSIONS: Record<Mood, number[][]> = {
  bright: [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 3], [0, 2, 3, 4]],
  mellow: [[0, 5, 3, 4], [0, 2, 5, 3], [3, 0, 4, 5], [0, 3, 0, 4]],
  dark: [[0, 5, 2, 6], [0, 6, 5, 6], [0, 3, 6, 5], [0, 5, 6, 4]],
  tense: [[0, 1, 0, 6], [0, 1, 5, 4], [0, 6, 1, 0], [0, 4, 1, 0]],
};

export interface Ambience {
  rain: number;
  thunder: number;
  wind: number;
  sparkle: number;
  hail: number;
  fog: number;
}

export interface Profile {
  scale: ScaleName;
  mood: Mood;
  /** 主音 MIDI */
  root: number;
  bpm: number;
  energy: number;
  brightness: number;
  melodyDensity: number;
  arpDensity: number;
  drumDensity: number;
  swing: number;
  echo: number;
  leadVolume: number;
  leadDuty: number;
  ambience: Ambience;
}

interface Base {
  scale: ScaleName;
  mood: Mood;
  bpm: number;
  energy: number;
  md: number;
  ad: number;
  dd: number;
  swing: number;
  echo: number;
  amb?: Partial<Ambience>;
}

const BASE: Record<WeatherKind, Base> = {
  sun: { scale: 'ionian', mood: 'bright', bpm: 124, energy: 0.8, md: 0.8, ad: 0.7, dd: 0.9, swing: 0, echo: 0.15 },
  partly: { scale: 'mixolydian', mood: 'bright', bpm: 112, energy: 0.65, md: 0.7, ad: 0.6, dd: 0.8, swing: 0.05, echo: 0.2 },
  cloud: { scale: 'dorian', mood: 'mellow', bpm: 100, energy: 0.5, md: 0.55, ad: 0.5, dd: 0.6, swing: 0.1, echo: 0.3 },
  rain: { scale: 'aeolian', mood: 'mellow', bpm: 92, energy: 0.45, md: 0.5, ad: 0.6, dd: 0.55, swing: 0.12, echo: 0.4, amb: { rain: 0.8 } },
  thunder: { scale: 'phrygian', mood: 'dark', bpm: 146, energy: 0.95, md: 0.8, ad: 0.8, dd: 1, swing: 0, echo: 0.3, amb: { rain: 0.6, thunder: 0.7 } },
  hail: { scale: 'phrygDom', mood: 'tense', bpm: 132, energy: 0.8, md: 0.7, ad: 0.8, dd: 0.8, swing: 0, echo: 0.25, amb: { hail: 0.8, rain: 0.3 } },
  snow: { scale: 'lydian', mood: 'mellow', bpm: 76, energy: 0.25, md: 0.4, ad: 0.5, dd: 0.2, swing: 0.15, echo: 0.55, amb: { sparkle: 0.8 } },
  sleet: { scale: 'aeolian', mood: 'dark', bpm: 88, energy: 0.4, md: 0.45, ad: 0.5, dd: 0.5, swing: 0.1, echo: 0.4, amb: { rain: 0.5, hail: 0.3 } },
  fog: { scale: 'dorian', mood: 'mellow', bpm: 70, energy: 0.2, md: 0.3, ad: 0.4, dd: 0.15, swing: 0.2, echo: 0.6, amb: { fog: 0.9, wind: 0.2 } },
  haze: { scale: 'mixolydian', mood: 'mellow', bpm: 82, energy: 0.3, md: 0.4, ad: 0.4, dd: 0.3, swing: 0.15, echo: 0.5, amb: { fog: 0.5 } },
  sand: { scale: 'phrygDom', mood: 'dark', bpm: 108, energy: 0.7, md: 0.6, ad: 0.7, dd: 0.7, swing: 0, echo: 0.3, amb: { wind: 0.8 } },
  wind: { scale: 'dorian', mood: 'tense', bpm: 104, energy: 0.6, md: 0.6, ad: 0.6, dd: 0.6, swing: 0, echo: 0.3, amb: { wind: 0.9 } },
};

const KEYS = [0, 7, 2, 9, 4, 5]; // 按时段在五度圈上游走，听感不会总停在同一个调
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const DUTIES = [0.125, 0.25, 0.5];

export function deriveProfile(ctx: MusicContext): Profile {
  const base = BASE[ctx.kind] ?? BASE.sun;
  const hour = ((ctx.hour % 24) + 24) % 24;
  const sun = hour >= 6 && hour <= 18 ? Math.sin((Math.PI * (hour - 6)) / 12) : 0;
  const twilight = (hour >= 5 && hour < 8) || (hour >= 17 && hour < 20) ? 1 : 0;
  const inten = clamp(ctx.intensity, 0, 1.5);
  const amt = 0.6 + 0.4 * Math.min(inten, 1);

  const energy = clamp(base.energy * (0.55 + 0.45 * sun + 0.1 * twilight) * (0.9 + 0.1 * inten), 0.05, 1);
  const rawDuty = 0.125 + 0.375 * sun;
  const leadDuty = DUTIES.reduce((a, b) => (Math.abs(b - rawDuty) < Math.abs(a - rawDuty) ? b : a));

  const amb: Ambience = { rain: 0, thunder: 0, wind: 0, sparkle: 0, hail: 0, fog: 0 };
  for (const [k, v] of Object.entries(base.amb ?? {})) amb[k as keyof Ambience] = (v as number) * amt;
  // 夜晚在晴/少云时多一点星光闪烁
  if (sun < 0.2 && ['sun', 'partly', 'cloud'].includes(ctx.kind)) amb.sparkle = 0.5;

  return {
    scale: base.scale,
    mood: base.mood,
    root: 45 + KEYS[Math.floor(hour / 4) % 6],
    bpm: base.bpm * (0.82 + 0.18 * sun) * (1 + (clamp(inten, 0, 1.5) - 1) * 0.05),
    energy,
    brightness: clamp(0.35 + 0.5 * sun + (ctx.kind === 'sun' ? 0.15 : 0), 0, 1),
    melodyDensity: clamp(base.md * (0.6 + 0.4 * sun), 0.1, 1),
    arpDensity: clamp(base.ad * (0.5 + 0.5 * energy), 0.1, 1),
    drumDensity: clamp(base.dd * (0.45 + 0.55 * sun), 0, 1),
    swing: base.swing,
    echo: clamp(base.echo + (1 - sun) * 0.2, 0, 0.8),
    leadVolume: 0.07 + 0.04 * energy,
    leadDuty,
    ambience: amb,
  };
}

const NUM_KEYS = [
  'root', 'bpm', 'energy', 'brightness', 'melodyDensity', 'arpDensity',
  'drumDensity', 'swing', 'echo', 'leadVolume',
] as const;

/** 数值参数向目标平滑靠拢；调式/调性/和弦情绪由调用方在乐句边界切换。 */
export function lerpProfile(cur: Profile, target: Profile, k: number): Profile {
  const next: Profile = { ...cur, ambience: { ...cur.ambience } };
  for (const key of NUM_KEYS) {
    if (key === 'root') continue;
    next[key] = cur[key] + (target[key] - cur[key]) * k;
  }
  for (const key of Object.keys(next.ambience) as (keyof Ambience)[]) {
    next.ambience[key] = cur.ambience[key] + (target.ambience[key] - cur.ambience[key]) * k;
  }
  return next;
}

/** mulberry32：可播种的随机数，便于复现。 */
export function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
