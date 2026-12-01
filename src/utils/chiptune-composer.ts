// 经典红白机 (Famicom / NES) 曲式作曲器：
// - 完整 16 小节红白机关卡曲式（A1 问句 4 小节 → A2 答句收束 4 小节 → B1 副歌抬升 4 小节 → B2 高潮过门回主 4 小节）
// - 以「2 小节记忆动机 (Hook Motif)」为核心进行模进、再现与高潮抬升，绝非无目的随机游走
// - 和弦内音实时替换冲突音阶音（完美支持马里奥 ♭VI-♭VII-I 终止、和声小调导音 V7、日式王道与巴洛克下行低音）
// - Pulse 2 按乐段在「三/六度和声二重奏」「问答副旋律」「NES 硬件延迟回声」「精灵泉/晶莹琶音」间切换
// - 6 种经典 NES 三角波贝斯律动 + 乐句尾通鼓/军鼓经典过门

import {
  SCALES,
  STYLE_CHORDS,
  createRng,
  lerpProfile,
  type ChordSpec,
  type FamicomStyle,
  type Profile,
  type Pulse2Role,
  type SectionChords,
} from './chiptune-theory';
import type { PulseEnv } from './chiptune-synth';

export interface PulseEvent {
  step: number;
  len: number; // 十六分音符步数
  midi: number;
  vel: number; // 0..1 相对力度
  env: PulseEnv;
  duty?: number;
  vibratoCents?: number;
  slideFromMidi?: number;
}

export interface BassEvent {
  step: number;
  len: number;
  midi: number;
  staccato?: boolean;
}

export interface TomEvent {
  step: number;
  pitch: 'hi' | 'mid' | 'low';
}

export interface BarPlan {
  lead: PulseEvent[];
  pulse2: PulseEvent[];
  bass: BassEvent[];
  kicks: number[];
  snares: number[];
  hats: number[];
  openHats: number[];
  metallicHats: number[];
  toms: TomEvent[];
  profile: Profile;
  section: 'A1' | 'A2' | 'B1' | 'B2';
  phraseStart: boolean;
  sectionStart: boolean;
  bar: number;
}

interface RhythmCell {
  onsets: readonly number[];
  /** 相对步进轮廓（以音阶步为单位） */
  contour: readonly number[];
}

/** 经典红白机节奏与轮廓原型库（按风格分类，每条都有鲜明游戏音乐辨识度） */
const MOTIF_CELLS: Record<FamicomStyle, readonly RhythmCell[]> = {
  overworld: [
    // 马里奥切分跳跃（附点八分 + 十六分回弹）
    { onsets: [0, 3, 6, 8, 10, 12], contour: [0, 2, 1, 3, 2, 4] },
    // 塞尔达 / 卡比号角上扬
    { onsets: [0, 4, 6, 8, 12, 14], contour: [0, 3, 2, 4, 3, 2] },
    // 轻快大步跑动
    { onsets: [0, 2, 4, 8, 10, 12, 14], contour: [0, 1, 2, 4, 3, 2, 1] },
  ],
  town: [
    // 勇者斗恶龙 / Mother 城镇温暖歌唱型
    { onsets: [0, 4, 6, 8, 12], contour: [0, 2, 3, 2, 1] },
    { onsets: [0, 3, 4, 8, 10, 12], contour: [0, 1, 2, 4, 3, 2] },
    { onsets: [0, 6, 8, 10, 14], contour: [2, 3, 4, 2, 1] },
  ],
  sunset: [
    // 日式 RPG 黄昏抒情长弧线
    { onsets: [0, 6, 8, 12, 14], contour: [2, 4, 3, 2, 1] },
    { onsets: [0, 4, 8, 10, 12], contour: [0, 2, 4, 3, 1] },
    { onsets: [0, 3, 6, 10, 12], contour: [3, 2, 1, 2, 0] },
  ],
  fortress: [
    // 洛克人 2 威利博士要塞：紧凑十六分驱动 + 大跳
    { onsets: [0, 2, 4, 6, 8, 11, 12, 14], contour: [0, 0, 2, 1, 4, 3, 2, 1] },
    // 恶魔城戏剧化下行切分
    { onsets: [0, 3, 4, 6, 8, 10, 12], contour: [4, 3, 2, 3, 1, 2, 0] },
    { onsets: [0, 2, 4, 8, 10, 12, 14], contour: [0, 2, 4, 3, 5, 4, 2] },
  ],
  rainTown: [
    // 雨夜小镇：如雨滴落下的温柔级进下行
    { onsets: [0, 4, 6, 10, 12], contour: [4, 3, 2, 1, 0] },
    { onsets: [0, 6, 8, 12], contour: [2, 1, 3, 2] },
    { onsets: [0, 3, 6, 8, 12], contour: [3, 4, 2, 1, 0] },
  ],
  snowBell: [
    // 雪村八音盒：晶莹留白 + 向上泛音跳跃
    { onsets: [0, 4, 8, 10, 12], contour: [0, 4, 2, 3, 4] },
    { onsets: [0, 6, 8, 12], contour: [4, 2, 3, 0] },
    { onsets: [0, 4, 6, 12], contour: [0, 2, 4, 3] },
  ],
  lullaby: [
    // 深夜摇篮曲：舒缓呼吸，少音多留白
    { onsets: [0, 6, 10, 12], contour: [0, 2, 1, 0] },
    { onsets: [0, 4, 8, 12], contour: [2, 4, 3, 1] },
    { onsets: [0, 8, 12], contour: [0, 3, 2] },
  ],
  desert: [
    // 马里奥 3 沙漠：标志性增二度装饰快音
    { onsets: [0, 2, 3, 6, 8, 10, 12], contour: [0, 1, 2, 1, 0, 2, 1] },
    { onsets: [0, 3, 6, 8, 11, 12, 14], contour: [2, 3, 2, 1, 0, 1, 0] },
  ],
  airship: [
    // 最终幻想飞空艇：英勇附点推进
    { onsets: [0, 3, 4, 8, 10, 12, 14], contour: [0, 2, 4, 3, 4, 5, 4] },
    { onsets: [0, 2, 4, 6, 8, 12, 14], contour: [0, 1, 2, 4, 5, 4, 3] },
  ],
  mystery: [
    // 迷雾森林：空灵回声式短促问句
    { onsets: [0, 4, 6, 12], contour: [0, 2, 1, 3] },
    { onsets: [0, 6, 10], contour: [3, 1, 2] },
    { onsets: [0, 3, 8, 12], contour: [0, 1, 3, 2] },
  ],
};

interface MotifNote {
  step: number;
  len: number;
  /** 相对当前和弦中心位置的音阶索引偏移 */
  relStep: number;
  accent: boolean;
}

function buildChordMidis(root: number, chord: ChordSpec, lo: number, hi: number): number[] {
  const pcs = new Set(chord.tones.map((t) => ((chord.rootSemi + t) % 12 + 12) % 12));
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) {
    const pc = (((m - root) % 12) + 12) % 12;
    if (pcs.has(pc)) out.push(m);
  }
  return out;
}

/**
 * 构建当前小节的「和弦感知音阶池」：
 * 以当前调式为基础，用当前和弦的真实音色（如马里奥 ♭VI / ♭VII 或和声小调 V7 的升导音）
 * 自动替换相差半音的冲突音，彻底杜绝刺耳小二度打架！
 */
function buildScaleMidis(
  root: number,
  scaleIntervals: readonly number[],
  chord: ChordSpec,
  lo: number,
  hi: number
): number[] {
  const chordPcs = new Set(chord.tones.map((t) => ((chord.rootSemi + t) % 12 + 12) % 12));
  const merged = new Set<number>(chordPcs);

  for (const s of scaleIntervals) {
    const pc = ((s % 12) + 12) % 12;
    // 若与和弦内音只差半音，优先保留和弦内音以保持红白机级纯净和声
    const clashUp = chordPcs.has((pc + 1) % 12);
    const clashDown = chordPcs.has((pc + 11) % 12);
    if (!clashUp && !clashDown) {
      merged.add(pc);
    }
  }

  const out: number[] = [];
  for (let m = lo; m <= hi; m++) {
    const pc = (((m - root) % 12) + 12) % 12;
    if (merged.has(pc)) out.push(m);
  }
  return out;
}

function nearestMidi(pool: number[], target: number): number {
  if (pool.length === 0) return target;
  let best = pool[0];
  let bestDist = Math.abs(best - target);
  for (let i = 1; i < pool.length; i++) {
    const d = Math.abs(pool[i] - target);
    if (d < bestDist) {
      best = pool[i];
      bestDist = d;
    }
  }
  return best;
}

function nearestIndex(pool: number[], target: number): number {
  if (pool.length === 0) return 0;
  let bestIdx = 0;
  let bestDist = Math.abs(pool[0] - target);
  for (let i = 1; i < pool.length; i++) {
    const d = Math.abs(pool[i] - target);
    if (d < bestDist) {
      bestIdx = i;
      bestDist = d;
    }
  }
  return bestIdx;
}

export class Composer {
  private rng: () => number;
  private profile: Profile;
  private target: Profile;
  private bar = 0;
  private cycleBar = 0; // 0..15（完整 16 小节 A1-A2-B1-B2 曲式）
  private loopCount = 0;
  private pendingStyleReset = false;

  private chords: SectionChords;
  private motifA0: MotifNote[] = [];
  private motifA1: MotifNote[] = [];
  private motifB0: MotifNote[] = [];
  private lastLeadMidi = 67;

  constructor(initial: Profile, seed = (Math.random() * 2 ** 32) >>> 0) {
    this.rng = createRng(seed);
    this.profile = initial;
    this.target = initial;
    this.chords = this.pickChords(initial.style);
    this.buildMotifs(initial.style);
  }

  setTarget(p: Profile) {
    const styleChanged =
      p.style !== this.target.style ||
      p.timePeriod !== this.target.timePeriod ||
      p.scale !== this.target.scale;
    this.target = p;
    if (styleChanged) {
      this.pendingStyleReset = true;
    }
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng() * list.length)];
  }

  private pickChords(style: FamicomStyle): SectionChords {
    return this.pick(STYLE_CHORDS[style]);
  }

  private cellToMotif(cell: RhythmCell, invert = false): MotifNote[] {
    const out: MotifNote[] = [];
    for (let i = 0; i < cell.onsets.length; i++) {
      const step = cell.onsets[i];
      const next = cell.onsets[i + 1] ?? 16;
      const gap = next - step;
      const len = gap >= 4 ? gap - 1 : gap >= 2 ? gap : 1;
      const raw = cell.contour[i] ?? 0;
      out.push({
        step,
        len: Math.max(1, len),
        relStep: invert ? 3 - raw : raw,
        accent: step === 0 || step === 8,
      });
    }
    return out;
  }

  /** 为当前红白机主题生成有记忆点的 A 段（2 小节核心钩子）与 B 段对比动机 */
  private buildMotifs(style: FamicomStyle) {
    const cells = MOTIF_CELLS[style];
    const idx0 = Math.floor(this.rng() * cells.length);
    const idx1 = cells.length > 1 ? (idx0 + 1 + Math.floor(this.rng() * (cells.length - 1))) % cells.length : 0;
    const idxB = cells.length > 2 ? (idx1 + 1) % cells.length : idx1;
    this.motifA0 = this.cellToMotif(cells[idx0], false);
    this.motifA1 = this.cellToMotif(cells[idx1], this.rng() < 0.45);
    this.motifB0 = this.cellToMotif(cells[idxB], false);
  }

  private adoptTargetStructure() {
    const t = this.target;
    const styleChanged = t.style !== this.profile.style || t.timePeriod !== this.profile.timePeriod;
    this.profile = {
      ...this.profile,
      style: t.style,
      timePeriod: t.timePeriod,
      scale: t.scale,
      root: t.root,
      leadDuty: t.leadDuty,
      leadEnv: t.leadEnv,
      pulse2RoleA: t.pulse2RoleA,
      pulse2RoleB: t.pulse2RoleB,
      pulse2Duty: t.pulse2Duty,
      bassStyle: t.bassStyle,
      drumStyle: t.drumStyle,
      echoSteps: t.echoSteps,
    };
    if (styleChanged) {
      this.chords = this.pickChords(t.style);
      this.buildMotifs(t.style);
      this.cycleBar = 0;
      this.loopCount = 0;
    }
  }

  /** 将抽象动机锚定到当前和弦与红白机旋律音域，生成富有歌唱性与终止感的主旋律 */
  private realizeLead(
    motif: MotifNote[],
    chord: ChordSpec,
    nextChord: ChordSpec,
    p: Profile,
    section: 'A1' | 'A2' | 'B1' | 'B2',
    barInSection: number
  ): PulseEvent[] {
    const isB = section === 'B1' || section === 'B2';
    const lo = p.root + (isB ? 15 : 12);
    const hi = p.root + (isB ? 33 : 29);

    const scalePool = buildScaleMidis(p.root, SCALES[p.scale], chord, lo, hi);
    const chordPool = buildChordMidis(p.root, chord, lo, hi);
    const tonicMidis = [p.root + 12, p.root + 24, p.root + 36].filter((m) => m >= lo && m <= hi);
    const dominantMidis = [p.root + 19, p.root + 31].filter((m) => m >= lo && m <= hi);

    // 根据小节位置决定旋律中心基准：
    // barInSection === 2 做向上模进 (+2/+3 半音)，B 段整体抬升营造副歌起飞感！
    const seqLift = barInSection === 2 ? (section === 'A2' || section === 'B2' ? 3 : 2) : 0;
    const baseTarget = p.root + (isB ? 24 : 19) + seqLift;
    const anchorMidi = nearestMidi(chordPool, barInSection === 0 ? baseTarget : (baseTarget + this.lastLeadMidi) * 0.5);
    const anchorIdx = nearestIndex(scalePool, anchorMidi);

    const isHalfCadence = section === 'A1' && barInSection === 3;
    const isFullCadence = section === 'A2' && barInSection === 3;
    const isTurnaround = section === 'B2' && barInSection === 3;

    const events: PulseEvent[] = [];
    const env = p.leadEnv;
    const isStaccatoStyle = p.style === 'overworld' && p.energy > 0.72;

    for (let i = 0; i < motif.length; i++) {
      const m = motif[i];
      const isLast = i === motif.length - 1;

      // 低密度静谧风格偶发优雅呼吸留白（始终保留第 0 拍与终止音）
      if (m.step > 0 && !isLast && p.melodyDensity < 0.52 && this.rng() > p.melodyDensity + 0.35) {
        continue;
      }

      let targetIdx = Math.max(0, Math.min(scalePool.length - 1, anchorIdx + m.relStep));
      let midi = scalePool[targetIdx] ?? anchorMidi;

      // 强拍与首音优先吸附到当前和弦内音（经典红白机旋律极强和声指向性的关键！）
      if (m.step === 0 || m.step === 8) {
        midi = nearestMidi(chordPool, midi);
      }

      // 问句尾（A1 第 4 小节）落在属音/开放和弦音，制造期待感
      if (isLast && isHalfCadence && dominantMidis.length > 0) {
        midi = nearestMidi(dominantMidis, midi);
      }
      // 答句尾（A2 第 4 小节）稳稳落在主音，获得红白机凯旋归属感
      if (isLast && isFullCadence && tonicMidis.length > 0) {
        midi = nearestMidi(tonicMidis, midi);
      }

      // 限制大跳超过八度，保持可哼唱性
      if (Math.abs(midi - this.lastLeadMidi) > 12) {
        midi = midi > this.lastLeadMidi ? midi - 12 : midi + 12;
        midi = nearestMidi(scalePool, midi);
      }

      // 经典 Koji Kondo / 洛克人装饰音：强拍偶发半音上滑起音
      let slideFromMidi: number | undefined;
      if (
        m.step === 0 &&
        (p.style === 'overworld' || p.style === 'sunset' || p.style === 'fortress' || p.style === 'desert') &&
        this.rng() < 0.32
      ) {
        slideFromMidi = midi - 1;
      }

      const len = isLast && (isHalfCadence || isFullCadence) ? Math.max(4, 16 - m.step) : m.len;
      const noteEnv: PulseEnv =
        isStaccatoStyle && len <= 2 ? 'staccato' : env;

      events.push({
        step: m.step,
        len,
        midi,
        vel: m.accent ? 1.0 : 0.86,
        env: noteEnv,
        duty: p.leadDuty,
        vibratoCents: len >= 4 ? p.vibratoCents : 0,
        slideFromMidi,
      });
      this.lastLeadMidi = midi;
    }

    // B2 最后一拍（step 12..15）：经典红白机上行十六分过门引出下一轮 A 段！
    if (isTurnaround && p.energy > 0.42) {
      const trimmed = events.filter((e) => e.step < 12);
      const nextRootMidi = p.root + 12 + nextChord.rootSemi;
      const runTarget = nearestIndex(scalePool, nextRootMidi + 12);
      for (let k = 0; k < 4; k++) {
        const idx = Math.max(0, Math.min(scalePool.length - 1, runTarget - (4 - k)));
        trimmed.push({
          step: 12 + k,
          len: 1,
          midi: scalePool[idx] ?? this.lastLeadMidi,
          vel: 0.78 + k * 0.06,
          env: 'staccato',
          duty: p.leadDuty,
        });
      }
      this.lastLeadMidi = trimmed[trimmed.length - 1]?.midi ?? this.lastLeadMidi;
      return trimmed;
    }

    return events;
  }

  /**
   * Pulse 2 副声道编配：
   * 彻底告别单调机械十六分琶音，按乐段在「三/六度和声」「问答副旋律」「NES 延迟回声」「精灵泉/晶莹琶音」间切换。
   */
  private buildPulse2(
    role: Pulse2Role,
    lead: PulseEvent[],
    chord: ChordSpec,
    p: Profile,
    isB: boolean
  ): PulseEvent[] {
    const lo = p.root + 7;
    const hi = p.root + 26;
    const scalePool = buildScaleMidis(p.root, SCALES[p.scale], chord, lo, hi);
    const chordPool = buildChordMidis(p.root, chord, lo, hi);
    const out: PulseEvent[] = [];

    if (role === 'harmony') {
      // 经典马里奥/塞尔达/洛克人副歌双脉冲和声：在主旋律下方配三度或六度和弦音
      for (const n of lead) {
        const idx = nearestIndex(scalePool, n.midi);
        const harmIdx = Math.max(0, idx - 2); // 音阶下行三度
        let hMidi = scalePool[harmIdx] ?? n.midi - 4;
        // 若刚好是强拍则微调到下方最近和弦音
        if (n.step % 8 === 0) {
          const lowerChord = chordPool.filter((m) => m <= n.midi - 3 && m >= n.midi - 9);
          if (lowerChord.length > 0) hMidi = lowerChord[lowerChord.length - 1];
        }
        out.push({
          step: n.step,
          len: n.len,
          midi: hMidi,
          vel: 0.62,
          env: n.env,
          duty: p.pulse2Duty,
          vibratoCents: n.len >= 4 ? p.vibratoCents * 0.6 : 0,
        });
      }
      return out;
    }

    if (role === 'echo') {
      // 经典红白机硬件延迟回声（无混响芯片时代，直接用 Pulse 2 错拍轻声跟唱！）
      const delay = p.echoSteps;
      for (const n of lead) {
        const s = n.step + delay;
        if (s >= 16) continue;
        out.push({
          step: s,
          len: Math.min(n.len, 16 - s),
          midi: n.midi,
          vel: 0.42,
          env: 'echo',
          duty: p.pulse2Duty,
        });
      }
      return out;
    }

    if (role === 'counter') {
      // 问答式副旋律：填补主旋律休止与长音空隙，营造复调趣味
      const occupied = new Set(lead.map((n) => n.step));
      const slots = isB ? [2, 6, 10, 14] : [4, 6, 12, 14];
      const base = p.root + 12 + chord.rootSemi;
      let cursor = nearestIndex(chordPool, base);
      for (let i = 0; i < slots.length; i++) {
        const step = slots[i];
        if (occupied.has(step)) continue;
        const midi = chordPool[(cursor + (i % 3)) % Math.max(1, chordPool.length)] ?? base;
        out.push({
          step,
          len: 2,
          midi,
          vel: 0.5,
          env: p.energy > 0.65 ? 'staccato' : 'pluck',
          duty: p.pulse2Duty,
        });
      }
      return out;
    }

    // 'arp'：塞尔达精灵泉流动琶音（雪/深夜）或清脆和弦切分扫弦（白天/城镇）
    const arpPool = buildChordMidis(p.root, chord, p.root + 12, p.root + 28);
    if (arpPool.length === 0) return out;

    if (p.style === 'snowBell' || p.style === 'lullaby' || p.style === 'mystery') {
      // 精灵泉 / FF 序曲式柔美波浪琶音：慢速时用轻盈十六分流水，中速用八分呼吸
      const stride = p.bpm <= 92 && p.style !== 'mystery' ? 1 : 2;
      const pattern = [0, 1, 2, 3, 4, 3, 2, 1];
      for (let s = 0, i = 0; s < 16; s += stride, i++) {
        const midi = arpPool[pattern[i % pattern.length] % arpPool.length];
        out.push({
          step: s,
          len: stride,
          midi,
          vel: (stride === 1 ? 0.27 : 0.36) + (i % 4 === 0 ? 0.09 : 0),
          env: 'pluck',
          duty: p.pulse2Duty,
        });
      }
    } else {
      // 轻快反拍和弦点缀（经典红白机城镇 / 冒险反拍伴奏）
      const pattern = [2, 6, 10, 14];
      for (let i = 0; i < pattern.length; i++) {
        const midi = arpPool[(i + (isB ? 1 : 0)) % arpPool.length];
        out.push({
          step: pattern[i],
          len: 1,
          midi,
          vel: 0.44,
          env: 'arp',
          duty: 0.125,
        });
      }
    }
    return out;
  }

  /** 6 种经典红白机 32 步量化三角波贝斯律动 */
  private buildBass(
    chord: ChordSpec,
    nextChord: ChordSpec,
    p: Profile,
    barInSection: number
  ): BassEvent[] {
    const bassSemi = chord.bassSemi ?? chord.rootSemi;
    let r = p.root - 12 + bassSemi;
    while (r < 31) r += 12; // 保持在 NES 三角波最饱满的 G1..G3 区间
    while (r > 47) r -= 12;

    const third = r + (chord.tones[1] ?? 4);
    const fifth = r + (chord.tones[2] ?? 7);
    const oct = r + 12;
    let nextR = p.root - 12 + (nextChord.bassSemi ?? nextChord.rootSemi);
    while (nextR < 31) nextR += 12;
    while (nextR > 47) nextR -= 12;
    const leadIn =
      nextR === r
        ? p.style === 'fortress' || p.style === 'desert'
          ? r - 1
          : fifth
        : nextR > r
          ? nextR - 1
          : nextR + 2;

    const style = p.bassStyle;

    if (style === 'octaveGallop') {
      // 洛克人 / Sunsoft 标志性八度奔跑贝斯
      const notes = [r, oct, r, fifth, r, oct, fifth, barInSection === 3 ? leadIn : oct];
      return notes.map((midi, i) => ({
        step: i * 2,
        len: 2,
        midi,
        staccato: i % 2 === 1,
      }));
    }

    if (style === 'marioBounce') {
      // 超级马里奥弹跳切分低音线 + 末拍引音
      return [
        { step: 0, len: 3, midi: r, staccato: true },
        { step: 3, len: 3, midi: fifth, staccato: true },
        { step: 6, len: 2, midi: oct, staccato: true },
        { step: 8, len: 3, midi: r, staccato: true },
        { step: 11, len: 3, midi: third, staccato: true },
        { step: 14, len: 2, midi: leadIn, staccato: true },
      ];
    }

    if (style === 'walking') {
      // 城镇/黄昏爵士行走低音
      return [
        { step: 0, len: 4, midi: r, staccato: false },
        { step: 4, len: 4, midi: third, staccato: false },
        { step: 8, len: 4, midi: fifth, staccato: false },
        { step: 12, len: 4, midi: leadIn, staccato: false },
      ];
    }

    if (style === 'baroqueDesc') {
      // 雨夜 / 恶魔城深情呼吸低音
      return [
        { step: 0, len: 6, midi: r, staccato: false },
        { step: 6, len: 2, midi: fifth, staccato: true },
        { step: 8, len: 6, midi: oct, staccato: false },
        { step: 14, len: 2, midi: fifth, staccato: true },
      ];
    }

    if (style === 'desertSync') {
      // 马里奥 3 沙漠异域切分低音
      const flat2 = r + 1;
      return [
        { step: 0, len: 3, midi: r, staccato: true },
        { step: 3, len: 3, midi: fifth, staccato: true },
        { step: 6, len: 2, midi: flat2, staccato: true },
        { step: 8, len: 4, midi: r, staccato: true },
        { step: 12, len: 2, midi: fifth, staccato: true },
        { step: 14, len: 2, midi: flat2, staccato: true },
      ];
    }

    // 'pedalWarm'：雪村 / 深夜 / 迷雾温暖宽广低音
    return [
      { step: 0, len: 8, midi: r, staccato: false },
      { step: 8, len: 8, midi: barInSection % 2 === 1 ? fifth : r, staccato: false },
    ];
  }

  /** 经典红白机 LFSR 鼓组编排 + 乐段末尾经典通鼓/军鼓过门 */
  private buildDrums(
    p: Profile,
    section: 'A1' | 'A2' | 'B1' | 'B2',
    barInSection: number,
    isMiniTurnaround: boolean
  ) {
    const kicks: number[] = [];
    const snares: number[] = [];
    const hats: number[] = [];
    const openHats: number[] = [];
    const metallicHats: number[] = [];
    const toms: TomEvent[] = [];

    if (p.drumStyle === 'none' || p.drumDensity < 0.08) {
      return { kicks, snares, hats, openHats, metallicHats, toms };
    }

    const isBigFill = (section === 'A2' || section === 'B2') && barInSection === 3;
    const isSmallFill = ((section === 'A1' || section === 'B1') && barInSection === 3) || isMiniTurnaround;
    const isSectionDownbeat = barInSection === 0 && (section === 'A1' || section === 'B1');

    if (p.drumStyle === 'drive') {
      // 洛克人 / 飞空艇摇滚驱动鼓组
      kicks.push(0, 6, 8, 10);
      snares.push(4, 12);
      for (let s = 0; s < 16; s += 2) {
        if (s === 0 && isSectionDownbeat) openHats.push(0);
        else if (s % 4 === 2 && (section === 'B1' || section === 'B2')) metallicHats.push(s);
        else hats.push(s);
      }
    } else if (p.drumStyle === 'adventure') {
      // 超级马里奥 / 大地图明快鼓组
      kicks.push(0, 8, 10);
      snares.push(4, 12);
      for (let s = 0; s < 16; s += 2) {
        if (s === 0 && isSectionDownbeat) openHats.push(0);
        else hats.push(s);
      }
    } else if (p.drumStyle === 'town') {
      // RPG 城镇 / 黄昏柔和律动
      kicks.push(0, 8);
      snares.push(4, 12);
      for (let s = 0; s < 16; s += 4) hats.push(s);
      if (section === 'B1' || section === 'B2') hats.push(2, 6, 10, 14);
    } else if (p.drumStyle === 'rainBrush') {
      // 雨夜轻柔边击与细镲
      kicks.push(0, 10);
      snares.push(4, 12);
      hats.push(0, 4, 8, 12);
      if (p.energy > 0.35) hats.push(6, 14);
    } else if (p.drumStyle === 'desert') {
      // 沙漠打击乐：通鼓 + 金属镲异域律动
      kicks.push(0, 6, 8);
      snares.push(4, 12);
      toms.push({ step: 3, pitch: 'mid' }, { step: 11, pitch: 'low' });
      for (let s = 0; s < 16; s += 2) metallicHats.push(s);
    } else {
      // 'minimal'：雪村 / 迷雾极简晶莹轻敲
      kicks.push(0);
      metallicHats.push(4, 12);
      if (isSectionDownbeat) openHats.push(0);
    }

    // 经典红白机 4/8 小节过门：高→中→低三角波通鼓连击 + 军鼓滚奏！
    if (isBigFill && p.drumStyle !== 'minimal') {
      toms.push(
        { step: 12, pitch: 'hi' },
        { step: 13, pitch: 'hi' },
        { step: 14, pitch: 'mid' },
        { step: 15, pitch: 'low' }
      );
      snares.push(14, 15);
    } else if (isSmallFill && p.drumStyle !== 'minimal') {
      toms.push({ step: 14, pitch: 'hi' }, { step: 15, pitch: 'low' });
      snares.push(15);
    }

    return { kicks, snares, hats, openHats, metallicHats, toms };
  }

  nextBar(): BarPlan {
    // 响应实时天气/时刻切换：在最近 2 小节边界干净过渡，无需干等 16 小节
    const isMiniBoundary = this.bar % 2 === 0;
    const isCycleStart = this.cycleBar === 0;

    if (this.pendingStyleReset && isMiniBoundary) {
      this.pendingStyleReset = false;
      this.adoptTargetStructure();
    } else if (isCycleStart && this.bar > 0) {
      this.loopCount++;
      this.adoptTargetStructure();
      // 每 2 个完整 16 小节周期（32 小节）自然演化一套新动机，常听常新
      if (this.loopCount % 2 === 0) {
        this.chords = this.pickChords(this.profile.style);
        this.buildMotifs(this.profile.style);
      }
    }

    this.profile = lerpProfile(this.profile, this.target, 0.42);
    const p = this.profile;

    const cBar = this.cycleBar; // 0..15
    const section: 'A1' | 'A2' | 'B1' | 'B2' =
      cBar < 4 ? 'A1' : cBar < 8 ? 'A2' : cBar < 12 ? 'B1' : 'B2';
    const barInSection = cBar % 4;
    const isB = section === 'B1' || section === 'B2';
    const phraseStart = barInSection === 0;
    const sectionStart = cBar === 0 || cBar === 8;

    // 读取当前与下一小节的和弦（用于低音引音与 B2 过门）
    const chord = isB ? this.chords.b[cBar - 8] : this.chords.a[cBar];
    const nextCycleBar = (cBar + 1) % 16;
    const nextChord =
      nextCycleBar >= 8 ? this.chords.b[nextCycleBar - 8] : this.chords.a[nextCycleBar];

    // 选出本小节的主旋律动机（A1/A2 共有 2 小节核心 Hook，B 段用高昂副歌动机）
    const motif = isB
      ? barInSection % 2 === 0
        ? this.motifB0
        : this.motifA1
      : barInSection % 2 === 0
        ? this.motifA0
        : this.motifA1;

    const lead = this.realizeLead(motif, chord, nextChord, p, section, barInSection);

    // 第 2 轮循环（loopCount 奇数）时让 A2 升级为二重奏和声，丰富层次感！
    let pulse2Role: Pulse2Role = isB ? p.pulse2RoleB : p.pulse2RoleA;
    if (section === 'A2' && this.loopCount % 2 === 1 && p.style !== 'lullaby') {
      pulse2Role = 'harmony';
    }
    const pulse2 = this.buildPulse2(pulse2Role, lead, chord, p, isB);

    const bass = this.buildBass(chord, nextChord, p, barInSection);

    // 若下一小节即将切换天气/时间风格，提前打一个精致小过门衔接
    const isMiniTurnaround = this.pendingStyleReset && this.bar % 2 === 1;
    const drums = this.buildDrums(p, section, barInSection, isMiniTurnaround);

    const barIndex = this.bar;
    this.bar++;
    this.cycleBar = (this.cycleBar + 1) % 16;

    return {
      lead,
      pulse2,
      bass,
      ...drums,
      profile: p,
      section,
      phraseStart,
      sectionStart,
      bar: barIndex,
    };
  }
}
