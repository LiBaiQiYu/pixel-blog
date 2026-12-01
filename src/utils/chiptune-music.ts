// 8-bit 动态配乐调度器：向 Composer 逐小节要音符，用 ChiptuneSynth 播放，并叠加天气氛围层。
// 没有音频文件，也没有固定曲谱；天气/时间变化时只更新作曲器的目标参数，音乐平滑过渡。

import { Composer, type BarPlan } from './chiptune-composer';
import { ChiptuneSynth } from './chiptune-synth';
import { SCALES, deriveProfile, type MusicContext } from './chiptune-theory';

const LOOKAHEAD = 0.5; // 提前调度的时间窗（秒）
const TICK_MS = 100;
const MUSIC_LEVEL = 0.2;
const FADE_IN = 0.8;

interface Session {
  gain: GainNode;
  timer: ReturnType<typeof setInterval>;
  composer: Composer;
  nextBar: number;
}

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export class ChiptuneMusic {
  private session: Session | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly synth: ChiptuneSynth,
    private readonly output: AudioNode
  ) {}

  get playing(): boolean {
    return this.session !== null;
  }

  start(context: MusicContext) {
    this.stop(0.3);
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(MUSIC_LEVEL, now + FADE_IN);
    gain.connect(this.output);

    const session: Session = {
      gain,
      composer: new Composer(deriveProfile(context)),
      nextBar: now + 0.06,
      timer: setInterval(() => this.tick(session), TICK_MS),
    };
    this.session = session;
    this.tick(session);
  }

  /** 天气/时间变化：只更新目标，调式在下一个乐句边界切换，速度与密度平滑过渡。 */
  update(context: MusicContext) {
    this.session?.composer.setTarget(deriveProfile(context));
  }

  stop(fade = 0.3) {
    const session = this.session;
    if (!session) return;
    this.session = null;
    clearInterval(session.timer);

    const now = this.ctx.currentTime;
    const g = session.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(g.value, 0.0001), now);
    g.exponentialRampToValueAtTime(0.0001, now + fade);
    // 已预调度的音符被淡出静音，稍后断开节点（雷声最长约 2 秒）。
    setTimeout(() => session.gain.disconnect(), (fade + 4) * 1000);
  }

  private tick(session: Session) {
    if (this.session !== session) return;
    while (session.nextBar < this.ctx.currentTime + LOOKAHEAD) {
      const plan = session.composer.nextBar();
      this.scheduleBar(session.gain, plan, session.nextBar);
      session.nextBar += (60 / plan.profile.bpm) * 4;
    }
  }

  private scheduleBar(out: AudioNode, plan: BarPlan, t0: number) {
    const p = plan.profile;
    const synth = this.synth;
    const beat = 60 / p.bpm;
    const sx = beat / 4; // 十六分音符
    const barLen = beat * 4;
    const at = (s: number) => t0 + s * sx + (s % 2 === 1 ? p.swing * sx * 0.6 : 0);

    for (const n of plan.lead) {
      const dur = Math.max(sx * 0.9, n.len * sx * 0.85);
      synth.pulse(out, at(n.step), dur, n.midi, p.leadVolume, p.leadDuty);
      if (p.echo > 0.15) {
        synth.pulse(out, at(n.step) + sx * 3, dur * 0.8, n.midi, p.leadVolume * p.echo * 0.45, p.leadDuty);
      }
    }
    const arpVol = 0.016 + 0.024 * p.energy;
    for (const n of plan.arp) synth.pulse(out, at(n.step), n.len * sx * 0.6, n.midi, arpVol, 0.125);
    const bassVol = 0.12 + 0.07 * p.energy;
    for (const n of plan.bass) synth.triangle(out, at(n.step), n.len * sx * 0.9, n.midi, bassVol);

    const dv = 0.4 + 0.8 * p.energy;
    for (const s of plan.kicks) synth.kick(out, at(s), 0.4 * dv);
    for (const s of plan.snares) synth.noise(out, at(s), 0.13, 0.15 * dv, 2);
    for (const s of plan.hats) synth.noise(out, at(s), 0.035, 0.03 * dv, 1);

    this.scheduleAmbience(out, plan, t0, barLen);
  }

  /** 天气氛围层：雨滴、雷声、风、冰雹、雾、星光，全部由噪声和振荡器合成。 */
  private scheduleAmbience(out: AudioNode, plan: BarPlan, t0: number, barLen: number) {
    const a = plan.profile.ambience;
    const synth = this.synth;

    if (a.rain > 0.05) {
      const drops = Math.round(a.rain * 28);
      for (let i = 0; i < drops; i++) {
        synth.noise(out, t0 + rand(0, barLen), rand(0.012, 0.03), rand(0.008, 0.022) * a.rain, 1);
      }
    }
    if (a.hail > 0.05) {
      const hits = Math.round(a.hail * 14);
      for (let i = 0; i < hits; i++) {
        synth.noise(out, t0 + rand(0, barLen), 0.02, rand(0.03, 0.07) * a.hail, 1);
      }
    }
    if (a.thunder > 0.05 && Math.random() < a.thunder * 0.4) {
      const t = t0 + rand(0, barLen * 0.7);
      synth.filtered(out, t, 0.12, 0.2 * a.thunder, 'highpass', 1200, 1200, 0.7, 0.002, 0.1); // 闪电爆裂
      synth.filtered(out, t + 0.05, rand(1.4, 2.2), 0.32 * a.thunder, 'lowpass', 260, 45, 0.9, 0.05, 1.0); // 隆隆声
    }
    if (a.wind > 0.05) {
      const from = rand(300, 700);
      synth.filtered(out, t0, barLen, 0.05 * a.wind, 'bandpass', from, from * rand(1.5, 2.8), 2.5, barLen * 0.4, barLen * 0.4);
    }
    if (a.fog > 0.05) {
      synth.filtered(out, t0, barLen, 0.035 * a.fog, 'lowpass', 700, 380, 0.8, barLen * 0.4, barLen * 0.4);
    }
    if (a.sparkle > 0.05) {
      const scale = SCALES[plan.profile.scale];
      const count = Math.round(a.sparkle * 4);
      for (let i = 0; i < count; i++) {
        const midi = plan.profile.root + 36 + scale[Math.floor(Math.random() * 7)];
        synth.triangle(out, t0 + rand(0, barLen), rand(0.12, 0.25), midi, 0.03 * a.sparkle);
      }
    }
  }
}
