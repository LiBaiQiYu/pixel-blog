// 经典红白机 (Famicom / NES) 乐理与风格映射层：
// 将「早晚时刻（黎明 / 白天 / 黄昏 / 夜晚 / 深夜）× 12 种天气 × 强度」
// 映射成鲜明的红白机游戏关卡音乐原型（大地图冒险、RPG 城镇、黄昏王道进行、
// 洛克人/恶魔城风暴关卡、雨夜小镇、雪村八音盒、沙漠金字塔、飞空艇、迷雾森林、深夜精灵泉）。

import type { WeatherKind } from '../types/weather';
import type { PulseEnv } from './chiptune-synth';

export interface MusicContext {
  kind: WeatherKind;
  /** 0-24，可带小数 */
  hour: number;
  /** 天气强度，约 0-1.5 */
  intensity: number;
}

export type TimePeriod = 'dawn' | 'day' | 'dusk' | 'night' | 'midnight';

export type FamicomStyle =
  | 'overworld' // 超级马里奥 / 星之卡比 / 塞尔达大地图
  | 'town'      // 勇者斗恶龙 / Mother 城镇清晨漫步
  | 'sunset'    // JRPG 黄昏王道进行 / 通关尾声
  | 'fortress'  // 洛克人威利博士要塞 / 恶魔城雷暴关卡
  | 'rainTown'  // 雨夜像素小镇 / 下行线和声
  | 'snowBell'  // 雪村晶体八音盒 / 精灵泉琶音
  | 'lullaby'   // 深夜星光圣地 / 摇篮曲
  | 'desert'    // 马里奥3 沙漠世界 / 增二度异域
  | 'airship'   // 最终幻想飞空艇 / 疾风高空
  | 'mystery';  // 迷雾森林 / 塞尔达迷宫回声

export type Pulse2Role = 'harmony' | 'counter' | 'echo' | 'arp';
export type BassStyle =
  | 'marioBounce'
  | 'octaveGallop'
  | 'walking'
  | 'baroqueDesc'
  | 'desertSync'
  | 'pedalWarm';
export type DrumStyle = 'adventure' | 'town' | 'drive' | 'rainBrush' | 'desert' | 'minimal' | 'none';

export const SCALES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  majorPent: [0, 2, 4, 7, 9, 11, 12], // 大调五声倾向，辅以经过音
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11], // 恶魔城 / 洛克人标志导音
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygDom: [0, 1, 4, 5, 7, 8, 10], // 马里奥沙漠增二度
} as const;
export type ScaleName = keyof typeof SCALES;

/** 真实红白机和弦定义（支持借用和弦如马里奥 ♭VI-♭VII-I、和声小调属大三 V、斜线低音） */
export interface ChordSpec {
  /** 和弦根音相对主音的半音偏移 */
  rootSemi: number;
  /** 相对和弦根音的和弦内音（半音，例如大三 [0,4,7]、小三 [0,3,7]、属七 [0,4,7,10]） */
  tones: readonly number[];
  /** 可选转位/经过低音（相对主音半音），用于经典下行低音线 */
  bassSemi?: number;
}

export interface SectionChords {
  /** A 段 8 小节（前 4 问句 + 后 4 答句） */
  a: readonly ChordSpec[];
  /** B 段 8 小节（副歌抬升 / 桥段 + 回主属和弦） */
  b: readonly ChordSpec[];
}

// 常用红白机和弦快捷构造
const maj = (r: number, bass?: number): ChordSpec => ({ rootSemi: r, tones: [0, 4, 7], bassSemi: bass });
const maj7 = (r: number, bass?: number): ChordSpec => ({ rootSemi: r, tones: [0, 4, 7, 11], bassSemi: bass });
const min = (r: number, bass?: number): ChordSpec => ({ rootSemi: r, tones: [0, 3, 7], bassSemi: bass });
const min7 = (r: number, bass?: number): ChordSpec => ({ rootSemi: r, tones: [0, 3, 7, 10], bassSemi: bass });
const dom7 = (r: number, bass?: number): ChordSpec => ({ rootSemi: r, tones: [0, 4, 7, 10], bassSemi: bass });
const sus4 = (r: number, bass?: number): ChordSpec => ({ rootSemi: r, tones: [0, 5, 7], bassSemi: bass });

/**
 * 每种红白机风格配有多套 16 小节（A 8 小节 + B 8 小节）经典曲式和声模板：
 * 包含马里奥 ♭VI–♭VII–I 终止、日式王道 IV–V–iii–vi、恶魔城小调下行低音等标志性设计。
 */
export const STYLE_CHORDS: Record<FamicomStyle, readonly SectionChords[]> = {
  overworld: [
    {
      // 经典大地图冒险 + 马里奥 ♭VI - ♭VII - I 凯旋收束
      a: [maj(0), maj(7), min(9), maj(5), maj(0), maj(5), maj(8), maj(10)],
      b: [maj(5), maj(7), min(4), min(9), min(2), maj(5), maj(7), dom7(7)],
    },
    {
      // 塞尔达 / 卡比明快大调进行
      a: [maj(0), maj(5), maj(7), maj(0), min(9), min(2), maj(5), maj(7)],
      b: [maj(5), maj(0, 4), min(2), maj(7), maj(8), maj(10), maj(0), maj(7)],
    },
  ],
  town: [
    {
      // 清晨 RPG 城镇：温暖清澈
      a: [maj(0), maj(5), maj(7), maj(0), min(9), min(4), maj(5), maj(7)],
      b: [maj(5), maj(7), min(4), min(9), min(2), maj(5), sus4(7), maj(7)],
    },
    {
      // Mother / 勇者斗恶龙式转位低音城镇曲
      a: [maj(0), maj(7, 11), min(9), maj(5), maj(0, 4), min(2), maj(5), maj(7)],
      b: [min(9), min(4), maj(5), maj(0), min(2), min(9), maj(5), dom7(7)],
    },
  ],
  sunset: [
    {
      // 日式经典黄昏「王道进行」IV - V - iii - vi + 温暖大七和弦
      a: [maj7(5), maj(7), min7(4), min7(9), min7(2), maj(7), maj7(0), dom7(0)],
      b: [maj7(5), maj(7), min7(4), min7(9), maj(8), maj(10), maj(5), maj(7)],
    },
    {
      // 通关尾声怀旧进行
      a: [maj7(0), maj(7, 11), min7(9), min7(4), maj7(5), maj(0, 4), min7(2), maj(7)],
      b: [maj7(5), maj(7), maj7(0), min7(9), min7(2), maj(5), sus4(7), maj(7)],
    },
  ],
  fortress: [
    {
      // 洛克人 2 威利博士要塞 / 恶魔城：和声小调属大三 V7 强烈张力
      a: [min(0), min(0), maj(8), maj(10), min(0), min(5), maj(8), dom7(7)],
      b: [maj(8), maj(10), min(0), min(0), min(5), min(0, 3), maj(8), dom7(7)],
    },
    {
      // 恶魔城巴洛克下行低音（i - i/♭7 - ♭VI - V7）
      a: [min(0), min(0, 10), maj(8), dom7(7), min(5), min(0), maj(10), dom7(7)],
      b: [maj(3), maj(10), min(0), maj(7), maj(8), min(5), sus4(7), dom7(7)],
    },
  ],
  rainTown: [
    {
      // 雨夜小镇：下行低音 + 温暖关系大调桥段
      a: [min7(0), min7(0, 10), maj7(8), maj(7), min7(5), min7(0, 3), min7(2), dom7(7)],
      b: [maj7(8), maj(10), maj7(3), min7(0), min7(5), maj(10), sus4(7), maj(7)],
    },
    {
      // 多利亚细雨忧郁进行（i - IV 大三带来一丝微光）
      a: [min7(0), maj(5), min7(0), maj(10), maj(8), maj(5), min7(0), maj(7)],
      b: [maj(5), min7(0), maj(10), maj(3), min7(5), min7(0), maj(10), dom7(7)],
    },
  ],
  snowBell: [
    {
      // 雪村晶体八音盒：Lydian 梦幻升四度光晕
      a: [maj7(0), maj(2), maj7(0), maj(7), maj7(5), maj(7), min7(9), maj(7)],
      b: [maj7(5), maj(2), min7(4), min7(9), maj7(5), maj(7), maj7(0), maj(7)],
    },
    {
      // 精灵泉流水式静谧进行
      a: [maj7(0), min7(9), maj7(5), maj(7), min7(4), min7(9), min7(2), maj(7)],
      b: [maj7(5), maj(0, 4), min7(2), maj(7), maj7(5), maj(7), maj7(0), maj(0)],
    },
  ],
  lullaby: [
    {
      // 深夜圣地摇篮曲：舒缓、空灵、少冲突
      a: [maj7(0), min7(9), maj7(5), maj7(0), min7(4), min7(9), min7(2), maj(7)],
      b: [maj7(5), maj(7), min7(4), min7(9), maj7(5), maj(0, 4), min7(2), sus4(7)],
    },
    {
      // 星夜微忧梦幻进行
      a: [min7(0), maj7(8), maj7(3), maj(10), min7(5), maj7(3), min7(0), maj(7)],
      b: [maj7(8), maj(10), maj7(3), maj(10), min7(5), maj7(8), sus4(7), maj(7)],
    },
  ],
  desert: [
    {
      // 马里奥 3 沙漠世界：弗里吉亚属调（I 大三 - ♭II 大三标志性张力）
      a: [maj(0), maj(1), maj(0), min(10), maj(0), maj(1), min(5), maj(0)],
      b: [min(5), maj(1), maj(0), min(10), maj(1), maj(3), maj(1), maj(0)],
    },
  ],
  airship: [
    {
      // FF3 飞空艇 / 疾风高空：英雄式大步前进
      a: [min(0), maj(10), maj(8), maj(10), min(0), maj(5), maj(8), maj(10)],
      b: [maj(3), maj(10), maj(5), min(0), maj(8), maj(10), maj(0), maj(7)],
    },
  ],
  mystery: [
    {
      // 迷雾森林 / 塞尔达迷宫：空灵多利亚神秘动机
      a: [min7(0), maj(5), min7(0), maj(10), min7(0), maj(8), min7(5), maj(7)],
      b: [maj(8), min7(0), maj(5), min7(0), maj(10), min7(5), min7(0), maj(7)],
    },
  ],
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
  style: FamicomStyle;
  timePeriod: TimePeriod;
  scale: ScaleName;
  /** 主音 MIDI（中低音基准） */
  root: number;
  bpm: number;
  energy: number;
  brightness: number;
  melodyDensity: number;
  drumDensity: number;
  swing: number;
  echoMix: number;
  echoSteps: number;
  leadVolume: number;
  leadDuty: number;
  leadEnv: PulseEnv;
  vibratoCents: number;
  pulse2RoleA: Pulse2Role;
  pulse2RoleB: Pulse2Role;
  pulse2Duty: number;
  bassStyle: BassStyle;
  drumStyle: DrumStyle;
  ambience: Ambience;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function getTimePeriod(hourRaw: number): TimePeriod {
  const h = ((hourRaw % 24) + 24) % 24;
  if (h >= 5 && h < 9) return 'dawn';
  if (h >= 9 && h < 16) return 'day';
  if (h >= 16 && h < 20) return 'dusk';
  if (h >= 20 && h < 24) return 'night';
  return 'midnight';
}

interface StyleRecipe {
  scale: ScaleName;
  root: number;
  bpm: number;
  energy: number;
  melodyDensity: number;
  drumDensity: number;
  swing: number;
  echoMix: number;
  echoSteps: number;
  leadDuty: number;
  leadEnv: PulseEnv;
  vibratoCents: number;
  pulse2RoleA: Pulse2Role;
  pulse2RoleB: Pulse2Role;
  pulse2Duty: number;
  bassStyle: BassStyle;
  drumStyle: DrumStyle;
}

const STYLE_RECIPES: Record<FamicomStyle, StyleRecipe> = {
  overworld: {
    scale: 'ionian',
    root: 48, // C3
    bpm: 136,
    energy: 0.86,
    melodyDensity: 0.78,
    drumDensity: 0.88,
    swing: 0.04,
    echoMix: 0,
    echoSteps: 3,
    leadDuty: 0.25,
    leadEnv: 'lead',
    vibratoCents: 14,
    pulse2RoleA: 'counter',
    pulse2RoleB: 'harmony',
    pulse2Duty: 0.25,
    bassStyle: 'marioBounce',
    drumStyle: 'adventure',
  },
  town: {
    scale: 'ionian',
    root: 53, // F3
    bpm: 114,
    energy: 0.62,
    melodyDensity: 0.65,
    drumDensity: 0.6,
    swing: 0.06,
    echoMix: 0.16,
    echoSteps: 3,
    leadDuty: 0.25,
    leadEnv: 'lead',
    vibratoCents: 16,
    pulse2RoleA: 'arp',
    pulse2RoleB: 'harmony',
    pulse2Duty: 0.125,
    bassStyle: 'walking',
    drumStyle: 'town',
  },
  sunset: {
    scale: 'ionian',
    root: 50, // D3
    bpm: 102,
    energy: 0.56,
    melodyDensity: 0.62,
    drumDensity: 0.52,
    swing: 0.12,
    echoMix: 0.28,
    echoSteps: 3,
    leadDuty: 0.5,
    leadEnv: 'lead',
    vibratoCents: 20,
    pulse2RoleA: 'counter',
    pulse2RoleB: 'harmony',
    pulse2Duty: 0.25,
    bassStyle: 'walking',
    drumStyle: 'town',
  },
  fortress: {
    scale: 'harmonicMinor',
    root: 45, // A2
    bpm: 150,
    energy: 0.96,
    melodyDensity: 0.85,
    drumDensity: 0.96,
    swing: 0,
    echoMix: 0,
    echoSteps: 2,
    leadDuty: 0.25,
    leadEnv: 'lead',
    vibratoCents: 18,
    pulse2RoleA: 'counter',
    pulse2RoleB: 'harmony',
    pulse2Duty: 0.125,
    bassStyle: 'octaveGallop',
    drumStyle: 'drive',
  },
  rainTown: {
    scale: 'aeolian',
    root: 47, // B2
    bpm: 94,
    energy: 0.44,
    melodyDensity: 0.55,
    drumDensity: 0.46,
    swing: 0.1,
    echoMix: 0.42,
    echoSteps: 3,
    leadDuty: 0.5,
    leadEnv: 'lead',
    vibratoCents: 20,
    pulse2RoleA: 'echo',
    pulse2RoleB: 'counter',
    pulse2Duty: 0.25,
    bassStyle: 'baroqueDesc',
    drumStyle: 'rainBrush',
  },
  snowBell: {
    scale: 'lydian',
    root: 55, // G3
    bpm: 92,
    energy: 0.3,
    melodyDensity: 0.48,
    drumDensity: 0.2,
    swing: 0.08,
    echoMix: 0.45,
    echoSteps: 3,
    leadDuty: 0.125,
    leadEnv: 'pluck',
    vibratoCents: 10,
    pulse2RoleA: 'arp',
    pulse2RoleB: 'echo',
    pulse2Duty: 0.5,
    bassStyle: 'pedalWarm',
    drumStyle: 'minimal',
  },
  lullaby: {
    scale: 'ionian',
    root: 52, // E3
    bpm: 90,
    energy: 0.26,
    melodyDensity: 0.42,
    drumDensity: 0.08,
    swing: 0.1,
    echoMix: 0.5,
    echoSteps: 3,
    leadDuty: 0.5,
    leadEnv: 'pluck',
    vibratoCents: 14,
    pulse2RoleA: 'arp',
    pulse2RoleB: 'echo',
    pulse2Duty: 0.25,
    bassStyle: 'pedalWarm',
    drumStyle: 'none',
  },
  desert: {
    scale: 'phrygDom',
    root: 48, // C3
    bpm: 118,
    energy: 0.74,
    melodyDensity: 0.7,
    drumDensity: 0.78,
    swing: 0,
    echoMix: 0.18,
    echoSteps: 2,
    leadDuty: 0.125,
    leadEnv: 'lead',
    vibratoCents: 16,
    pulse2RoleA: 'counter',
    pulse2RoleB: 'arp',
    pulse2Duty: 0.25,
    bassStyle: 'desertSync',
    drumStyle: 'desert',
  },
  airship: {
    scale: 'dorian',
    root: 50, // D3
    bpm: 132,
    energy: 0.84,
    melodyDensity: 0.78,
    drumDensity: 0.84,
    swing: 0,
    echoMix: 0.1,
    echoSteps: 2,
    leadDuty: 0.25,
    leadEnv: 'lead',
    vibratoCents: 15,
    pulse2RoleA: 'counter',
    pulse2RoleB: 'harmony',
    pulse2Duty: 0.25,
    bassStyle: 'octaveGallop',
    drumStyle: 'drive',
  },
  mystery: {
    scale: 'dorian',
    root: 45, // A2
    bpm: 82,
    energy: 0.3,
    melodyDensity: 0.4,
    drumDensity: 0.22,
    swing: 0.12,
    echoMix: 0.55,
    echoSteps: 3,
    leadDuty: 0.5,
    leadEnv: 'pad',
    vibratoCents: 22,
    pulse2RoleA: 'echo',
    pulse2RoleB: 'arp',
    pulse2Duty: 0.125,
    bassStyle: 'pedalWarm',
    drumStyle: 'minimal',
  },
};

/** 结合「早晚时段 × 天气种类」选出最贴切的经典红白机游戏音乐风格 */
function resolveStyle(kind: WeatherKind, period: TimePeriod): FamicomStyle {
  // 极端或强特征天气主导舞台气质，同时受早晚影响速度与配器
  if (kind === 'thunder') return 'fortress';
  if (kind === 'hail') return period === 'midnight' ? 'rainTown' : 'fortress';
  if (kind === 'sand') return 'desert';
  if (kind === 'snow') return 'snowBell';
  if (kind === 'fog') return 'mystery';
  if (kind === 'rain' || kind === 'sleet') return 'rainTown';
  if (kind === 'wind') return period === 'midnight' ? 'mystery' : 'airship';

  // 晴 / 少云 / 阴天 / 霾：完全由「早晚时间叙事」主导红白机关卡切换！
  if (period === 'dawn') {
    return kind === 'cloud' || kind === 'haze' ? 'town' : 'town';
  }
  if (period === 'day') {
    if (kind === 'sun') return 'overworld';
    if (kind === 'partly') return 'overworld';
    return 'town'; // 阴天/霾白天像柔和的冒险城镇
  }
  if (period === 'dusk') {
    return 'sunset'; // 黄昏必定进入温暖怀旧 JRPG 王道进行！
  }
  if (period === 'night') {
    return kind === 'cloud' || kind === 'haze' ? 'mystery' : 'lullaby';
  }
  // midnight (00:00-04:59)
  return 'lullaby';
}

const WEATHER_AMBIENCE: Partial<Record<WeatherKind, Partial<Ambience>>> = {
  rain: { rain: 0.72 },
  thunder: { rain: 0.5, thunder: 0.75 },
  hail: { hail: 0.65, rain: 0.25 },
  snow: { sparkle: 0.78 },
  sleet: { rain: 0.45, hail: 0.3, sparkle: 0.25 },
  fog: { fog: 0.72, wind: 0.18 },
  haze: { fog: 0.42 },
  sand: { wind: 0.72 },
  wind: { wind: 0.8 },
};

const PERIOD_KEY_SHIFT: Record<TimePeriod, number> = {
  dawn: 5,     // 温暖升四度（F / C 清晨感）
  day: 0,      // 明快原调
  dusk: 2,     // 暖黄昏
  night: -3,   // 沉静降小三度
  midnight: -5, // 柔和低音区
};

export function deriveProfile(ctx: MusicContext): Profile {
  const hour = ((ctx.hour % 24) + 24) % 24;
  const period = getTimePeriod(hour);
  const style = resolveStyle(ctx.kind, period);
  const recipe = STYLE_RECIPES[style];

  const sun = hour >= 6 && hour <= 18 ? Math.sin((Math.PI * (hour - 6)) / 12) : 0;
  const inten = clamp(ctx.intensity, 0.2, 1.5);
  const ambScale = 0.55 + 0.45 * Math.min(inten, 1.2);

  // 早晚时段对速度、能量和鼓组密度的细腻雕琢
  const periodBpmFactor: Record<TimePeriod, number> = {
    dawn: 0.94,
    day: 1.03,
    dusk: 0.92,
    night: 0.84,
    midnight: 0.78,
  };
  const periodEnergyFactor: Record<TimePeriod, number> = {
    dawn: 0.82,
    day: 1.04,
    dusk: 0.86,
    night: 0.68,
    midnight: 0.54,
  };

  // 雷暴在夜间仍保持紧迫感，不会变得过于慵懒
  const tempoMul = style === 'fortress' ? 0.92 + 0.1 * sun : periodBpmFactor[period];
  const energyMul = style === 'fortress' ? 0.88 + 0.14 * sun : periodEnergyFactor[period];

  const energy = clamp(recipe.energy * energyMul * (0.9 + 0.12 * inten), 0.14, 1);
  const bpm = clamp(recipe.bpm * tempoMul * (0.96 + 0.05 * inten), 66, 166);

  // 音色占空比随早晚微妙变化：清晨/白天清亮 25%，黄昏/夜晚温润 50%，雪/深夜清脆 12.5%
  let leadDuty = recipe.leadDuty;
  if (period === 'night' && style !== 'fortress' && style !== 'snowBell') {
    leadDuty = 0.5;
  } else if (period === 'midnight' && style === 'lullaby') {
    leadDuty = ctx.kind === 'sun' ? 0.125 : 0.5;
  }

  // 深夜非风暴天气降低鼓点，保持安静陪伴阅读的氛围
  let drumStyle = recipe.drumStyle;
  let drumDensity = clamp(recipe.drumDensity * energyMul, 0, 1);
  if (period === 'midnight' && style !== 'fortress') {
    drumStyle = style === 'rainTown' ? 'minimal' : 'none';
    drumDensity = Math.min(drumDensity, 0.2);
  } else if (period === 'night' && (style === 'town' || style === 'overworld')) {
    drumStyle = 'minimal';
    drumDensity *= 0.55;
  }

  // 根据早晚调整主音位置（保持在最悦耳的红白机音域 43..57 MIDI）
  let root = recipe.root + PERIOD_KEY_SHIFT[period];
  while (root < 43) root += 12;
  while (root > 55) root -= 12;

  // 晴朗夜晚/清晨雪景增添星光八音盒闪烁
  const amb: Ambience = { rain: 0, thunder: 0, wind: 0, sparkle: 0, hail: 0, fog: 0 };
  for (const [k, v] of Object.entries(WEATHER_AMBIENCE[ctx.kind] ?? {})) {
    amb[k as keyof Ambience] = (v as number) * ambScale;
  }
  if ((period === 'night' || period === 'midnight') && ['sun', 'partly'].includes(ctx.kind)) {
    amb.sparkle = Math.max(amb.sparkle, 0.55);
  }
  if (period === 'dawn' && ctx.kind === 'sun') {
    amb.sparkle = Math.max(amb.sparkle, 0.25);
  }

  // 晴朗夜晚的 lullaby 保持纯净大调，阴天/雨夜偏温柔小调
  const scale: ScaleName =
    style === 'lullaby' && (ctx.kind === 'cloud' || ctx.kind === 'haze')
      ? 'aeolian'
      : style === 'overworld' && ctx.kind === 'partly'
        ? 'mixolydian'
        : recipe.scale;

  return {
    style,
    timePeriod: period,
    scale,
    root,
    bpm,
    energy,
    brightness: clamp(0.32 + 0.52 * sun + (ctx.kind === 'sun' ? 0.14 : 0), 0.15, 1),
    melodyDensity: clamp(recipe.melodyDensity * (0.78 + 0.25 * energyMul), 0.28, 0.95),
    drumDensity,
    swing: recipe.swing,
    echoMix: clamp(recipe.echoMix + (1 - sun) * 0.12, 0, 0.65),
    echoSteps: recipe.echoSteps,
    leadVolume: 0.085 + 0.032 * energy,
    leadDuty,
    leadEnv: period === 'midnight' && style !== 'fortress' ? 'pluck' : recipe.leadEnv,
    vibratoCents: recipe.vibratoCents,
    pulse2RoleA: recipe.pulse2RoleA,
    pulse2RoleB: recipe.pulse2RoleB,
    pulse2Duty: recipe.pulse2Duty,
    bassStyle: recipe.bassStyle,
    drumStyle,
    ambience: amb,
  };
}

const LERP_KEYS = [
  'bpm',
  'energy',
  'brightness',
  'melodyDensity',
  'drumDensity',
  'swing',
  'echoMix',
  'leadVolume',
  'vibratoCents',
] as const;

export function lerpProfile(cur: Profile, target: Profile, k: number): Profile {
  const next: Profile = { ...cur, ambience: { ...cur.ambience } };
  for (const key of LERP_KEYS) {
    next[key] = cur[key] + (target[key] - cur[key]) * k;
  }
  for (const key of Object.keys(next.ambience) as (keyof Ambience)[]) {
    next.ambience[key] = cur.ambience[key] + (target.ambience[key] - cur.ambience[key]) * k;
  }
  return next;
}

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
