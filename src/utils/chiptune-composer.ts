// 运行时作曲器：每次调用 nextBar() 生成一小节（16 个十六分音符步）的音符数据。
// 只产出数据，不碰 Web Audio；音色与调度见 chiptune-music.ts。

import {
  PROGRESSIONS,
  SCALES,
  createRng,
  lerpProfile,
  type Profile,
} from './chiptune-theory';

export interface NoteEvent {
  step: number;
  len: number; // 以十六分音符为单位
  midi: number;
}

export interface BarPlan {
  lead: NoteEvent[];
  arp: NoteEvent[];
  bass: NoteEvent[];
  kicks: number[];
  snares: number[];
  hats: number[];
  profile: Profile;
  /** 本小节是否是乐句的第一小节 */
  phraseStart: boolean;
  bar: number;
}

/** 每个乐句 4 小节；每 2 个乐句（8 小节）会重新生成动机。 */
const PHRASE = 4;

const RHYTHMS = {
  sparse: [[0, 8], [0, 6, 10], [0, 4, 8], [2, 8]],
  medium: [[0, 4, 8, 12], [0, 3, 6, 8, 12], [0, 4, 6, 8, 12], [0, 2, 4, 8, 10]],
  dense: [[0, 2, 4, 6, 8, 10, 12, 14], [0, 2, 4, 6, 8, 12, 14], [0, 3, 4, 6, 8, 11, 12, 14]],
};

type LeadNote = { step: number; len: number; degree: number };

export class Composer {
  private rng: () => number;
  private profile: Profile;
  private target: Profile;
  private bar = 0;
  private chordDegrees: number[] = [0, 4, 5, 3];
  private motif: LeadNote[] = [];
  private lastDegree = 7;

  constructor(initial: Profile, seed = (Math.random() * 2 ** 32) >>> 0) {
    this.rng = createRng(seed);
    this.profile = initial;
    this.target = initial;
    this.pickProgression();
  }

  setTarget(p: Profile) {
    this.target = p;
  }

  private pick<T>(list: T[]): T {
    return list[Math.floor(this.rng() * list.length)];
  }

  private pickProgression() {
    this.chordDegrees = this.pick(PROGRESSIONS[this.profile.mood]);
  }

  /** 音阶级数转 MIDI（degree 可为负，每 7 级升一个八度）。 */
  private note(degree: number, octave = 0): number {
    const scale = SCALES[this.profile.scale];
    const oct = Math.floor(degree / 7);
    const idx = ((degree % 7) + 7) % 7;
    return this.profile.root + 12 * (oct + octave) + scale[idx];
  }

  private makeRhythm(): number[] {
    const d = this.profile.melodyDensity;
    const set = d < 0.4 ? RHYTHMS.sparse : d < 0.7 ? RHYTHMS.medium : RHYTHMS.dense;
    return this.pick(set);
  }

  /** 随机游走旋律：强拍偏向和弦音，乐句末尾落在和弦音上。 */
  private makeMelody(chord: number, resolve: boolean): LeadNote[] {
    const onsets = this.makeRhythm();
    const chordTones = [chord, chord + 2, chord + 4].flatMap((d) => [d, d + 7, d + 14]);
    const out: LeadNote[] = [];
    let cur = this.lastDegree;
    onsets.forEach((step, i) => {
      const next = onsets[i + 1] ?? 16;
      const last = i === onsets.length - 1;
      if (last && resolve) {
        cur = chordTones.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a));
      } else {
        const move = this.pick([-2, -1, -1, 0, 1, 1, 2, 3]);
        cur = Math.max(2, Math.min(16, cur + move));
        if (step % 8 === 0) {
          cur = chordTones.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a));
        }
      }
      out.push({ step, len: Math.max(1, next - step - (next - step > 2 ? 1 : 0)), degree: cur });
    });
    this.lastDegree = cur;
    return out;
  }

  nextBar(): BarPlan {
    const barInPhrase = this.bar % PHRASE;
    const phraseStart = barInPhrase === 0;

    // 乐句边界：采纳目标的调式/调性/情绪，并重新抽取和弦进行；每 8 小节换动机。
    if (phraseStart) {
      const t = this.target;
      this.profile = {
        ...this.profile,
        scale: t.scale,
        mood: t.mood,
        root: t.root,
        leadDuty: t.leadDuty,
      };
      this.pickProgression();
      if (this.bar % (PHRASE * 2) === 0) this.motif = [];
    }
    this.profile = lerpProfile(this.profile, this.target, 0.35);
    const p = this.profile;

    const chord = this.chordDegrees[barInPhrase];
    const resolve = barInPhrase === PHRASE - 1;

    // 旋律：第 1 小节生成动机，第 3 小节带变奏地重现，其余小节自由发展。
    let melody: LeadNote[];
    if (barInPhrase === 0 && this.motif.length === 0) {
      melody = this.makeMelody(chord, false);
      this.motif = melody;
    } else if (barInPhrase === 2 && this.motif.length > 0 && this.rng() < 0.75) {
      const shift = this.pick([0, 0, 1, 2, -1]);
      melody = this.motif.map((n) => ({ ...n, degree: n.degree + shift }));
    } else {
      melody = this.makeMelody(chord, resolve);
    }
    // 低密度时随机留白
    const lead = melody
      .filter((n) => n.step === 0 || this.rng() < 0.5 + p.melodyDensity * 0.5)
      .map((n) => ({ step: n.step, len: n.len, midi: this.note(n.degree, 1) }));

    // 琶音：和弦音在十六分音符上循环，密度决定步长。
    const tones = [chord, chord + 2, chord + 4, chord + 7];
    const arpStride = p.arpDensity > 0.65 ? 1 : p.arpDensity > 0.35 ? 2 : 4;
    const order = this.pick([[0, 1, 2, 3], [0, 2, 1, 3], [0, 1, 2, 1], [3, 2, 1, 0]]);
    const arp: NoteEvent[] = [];
    for (let s = 0, i = 0; s < 16; s += arpStride, i++) {
      arp.push({ step: s, len: Math.max(1, arpStride - 1), midi: this.note(tones[order[i % 4]], 2) });
    }

    // 贝斯：能量高时用八分律动，低时只在拍头长音。
    const bassRoot = this.note(chord, -1);
    const bass: NoteEvent[] = [];
    if (p.energy > 0.55) {
      for (let s = 0; s < 16; s += 2) {
        const up = s % 8 === 4 ? 7 : s % 8 === 6 ? 12 : 0;
        bass.push({ step: s, len: 2, midi: bassRoot + (s % 4 === 2 ? 0 : up) });
      }
    } else {
      bass.push({ step: 0, len: 8, midi: bassRoot });
      bass.push({ step: 8, len: 8, midi: bassRoot + (this.rng() < 0.5 ? 7 : 0) });
    }

    // 鼓：密度为 0 时完全静音。
    const kicks: number[] = [];
    const snares: number[] = [];
    const hats: number[] = [];
    const dd = p.drumDensity;
    if (dd > 0.1) {
      kicks.push(0);
      if (dd > 0.4) kicks.push(8);
      if (dd > 0.7 && this.rng() < 0.6) kicks.push(this.pick([6, 10, 14]));
      if (dd > 0.35) snares.push(4, 12);
      if (resolve && dd > 0.5) snares.push(14, 15);
      const stride = dd > 0.7 ? 2 : dd > 0.35 ? 4 : 8;
      for (let s = 0; s < 16; s += stride) hats.push(s);
    }

    this.bar++;
    return { lead, arp, bass, kicks, snares, hats, profile: p, phraseStart, bar: this.bar - 1 };
  }
}
