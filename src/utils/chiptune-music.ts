// 经典红白机 (Famicom / NES 2A03) 5 声道动态调度器：
// 逐小节从 Composer 获取 16 小节曲式数据，经温润主机母线驱动 Pulse 1/2、32 步三角波贝斯、
// 双模式 LFSR 鼓组与克制的 8-bit 天气点缀层。

import { Composer, type BarPlan } from './chiptune-composer';
import { ChiptuneSynth } from './chiptune-synth';
import { SCALES, deriveProfile, type MusicContext } from './chiptune-theory';

const LOOKAHEAD = 0.55; // 提前调度窗口（秒）
const TICK_MS = 90;
const MUSIC_LEVEL = 0.24;
const FADE_IN = 0.7;

interface Session {
  gain: GainNode;
  busInput: GainNode;
  disposeBus: () => void;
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
    this.stop(0.28);
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(MUSIC_LEVEL, now + FADE_IN);
    gain.connect(this.output);

    const bus = this.synth.createMasterBus(gain);

    const session: Session = {
      gain,
      busInput: bus.input,
      disposeBus: bus.dispose,
      composer: new Composer(deriveProfile(context)),
      nextBar: now + 0.06,
      timer: setInterval(() => this.tick(session), TICK_MS),
    };
    this.session = session;
    this.tick(session);
  }

  /** 天气/时间变化：更新作曲器目标，在最近 2 小节边界带过门平滑切换风格。 */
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
    setTimeout(() => {
      session.disposeBus();
      try {
        session.gain.disconnect();
      } catch {
        // ignore
      }
    }, (fade + 3.5) * 1000);
  }

  private tick(session: Session) {
    if (this.session !== session) return;
    while (session.nextBar < this.ctx.currentTime + LOOKAHEAD) {
      const plan = session.composer.nextBar();
      this.scheduleBar(session.busInput, plan, session.nextBar);
      session.nextBar += (60 / plan.profile.bpm) * 4;
    }
  }

  private scheduleBar(out: AudioNode, plan: BarPlan, t0: number) {
    const p = plan.profile;
    const synth = this.synth;
    const beat = 60 / p.bpm;
    const sx = beat / 4; // 十六分音符时长
    const barLen = beat * 4;
    const at = (s: number) => t0 + s * sx + (s % 2 === 1 ? p.swing * sx * 0.55 : 0);

    // 1) Channel 1: Pulse 1 主旋律（带包络、延迟颤音与滑音装饰）
    for (const n of plan.lead) {
      const dur = Math.max(sx * 0.85, n.len * sx * 0.9);
      const vol = p.leadVolume * n.vel;
      synth.pulseNote(out, at(n.step), dur, n.midi, vol, {
        duty: n.duty ?? p.leadDuty,
        env: n.env,
        vibratoCents: n.vibratoCents ?? 0,
        vibratoRate: p.bpm > 125 ? 6.4 : 5.4,
        slideFromMidi: n.slideFromMidi,
      });

      // 当 Pulse 2 担任和声/副旋律而非回声时，在雪/黄昏/雨夜可叠一缕极轻的立体回声尾巴
      const pulse2IsEcho =
        (plan.section === 'A1' || plan.section === 'A2')
          ? p.pulse2RoleA === 'echo'
          : p.pulse2RoleB === 'echo';
      if (!pulse2IsEcho && p.echoMix > 0.22 && n.len >= 3) {
        synth.pulseNote(
          out,
          at(n.step) + sx * p.echoSteps,
          dur * 0.72,
          n.midi,
          vol * p.echoMix * 0.34,
          {
            duty: 0.5,
            env: 'echo',
          }
        );
      }
    }

    // 2) Channel 2: Pulse 2（和声二重奏 / 问答副旋律 / 硬件延迟回声 / 精灵泉琶音）
    const p2Base = p.leadVolume * 0.76;
    for (const n of plan.pulse2) {
      const dur = Math.max(sx * 0.6, n.len * sx * 0.86);
      synth.pulseNote(out, at(n.step), dur, n.midi, p2Base * n.vel, {
        duty: n.duty ?? p.pulse2Duty,
        env: n.env,
        vibratoCents: n.vibratoCents ?? 0,
      });
    }

    // 3) Channel 3: NES 32 步阶梯量化三角波贝斯
    const bassVol = 0.14 + 0.065 * p.energy;
    for (const n of plan.bass) {
      synth.triangleBass(out, at(n.step), n.len * sx, n.midi, bassVol, Boolean(n.staccato));
    }

    // 4) Channel 4 & 5: NES LFSR 鼓组 + 三角波底鼓/过门通鼓
    const dv = 0.38 + 0.68 * p.energy;
    for (const s of plan.kicks) synth.kick(out, at(s), 0.3 * dv);
    for (const s of plan.snares) synth.snare(out, at(s), 0.135 * dv, p.drumStyle !== 'rainBrush');
    for (const s of plan.hats) synth.hat(out, at(s), 0.032 * dv, false, false);
    for (const s of plan.openHats) synth.hat(out, at(s), 0.052 * dv, true, false);
    for (const s of plan.metallicHats) synth.hat(out, at(s), 0.034 * dv, false, true);
    for (const tom of plan.toms) synth.tom(out, at(tom.step), 0.2 * dv, tom.pitch);

    // 5) 克制的 8-bit 天气点缀层（始终让位给主旋律）
    this.scheduleAmbience(out, plan, t0, barLen);
  }

  private scheduleAmbience(out: AudioNode, plan: BarPlan, t0: number, barLen: number) {
    const a = plan.profile.ambience;
    const synth = this.synth;

    if (a.rain > 0.06) {
      const drops = Math.round(a.rain * 18);
      for (let i = 0; i < drops; i++) {
        synth.noise(out, t0 + rand(0, barLen), rand(0.01, 0.024), rand(0.004, 0.012) * a.rain, 1);
      }
    }
    if (a.hail > 0.06) {
      const hits = Math.round(a.hail * 10);
      for (let i = 0; i < hits; i++) {
        synth.hat(out, t0 + rand(0, barLen), rand(0.014, 0.032) * a.hail, false, true);
      }
    }
    if (a.thunder > 0.08 && plan.phraseStart && Math.random() < a.thunder * 0.45) {
      const t = t0 + rand(0, barLen * 0.45);
      synth.filtered(out, t, 0.09, 0.11 * a.thunder, 'highpass', 1600, 1200, 0.7, 0.002, 0.08);
      synth.filtered(out, t + 0.04, rand(1.1, 1.8), 0.2 * a.thunder, 'lowpass', 240, 48, 0.9, 0.04, 0.85);
    }
    if (a.wind > 0.08 && plan.bar % 2 === 0) {
      const from = rand(340, 620);
      synth.filtered(
        out,
        t0,
        barLen * 1.4,
        0.026 * a.wind,
        'bandpass',
        from,
        from * rand(1.35, 2.2),
        2.6,
        barLen * 0.45,
        barLen * 0.55
      );
    }
    if (a.fog > 0.08 && plan.bar % 2 === 0) {
      synth.filtered(out, t0, barLen * 1.5, 0.02 * a.fog, 'lowpass', 620, 340, 0.8, barLen * 0.5, barLen * 0.5);
    }
    if (a.sparkle > 0.08) {
      const scale = SCALES[plan.profile.scale];
      const count = Math.max(1, Math.round(a.sparkle * 3));
      for (let i = 0; i < count; i++) {
        const midi = plan.profile.root + 36 + scale[Math.floor(Math.random() * scale.length)];
        synth.triangle(out, t0 + rand(0, barLen), rand(0.14, 0.28), midi, 0.022 * a.sparkle);
      }
    }
  }
}
