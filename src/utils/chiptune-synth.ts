// 经典红白机 (Famicom / NES 2A03 APU) 5 声道底层合成引擎：
// - Pulse 1 & 2：精确 12.5% / 25% / 50% 占空比方波 + NES 软件音量包络 + 延迟颤音 + 滑音装饰
// - Triangle：真实 32 步 4-bit 阶梯量化三角波（含经典 NES 贝斯微颗粒谐波）+ 三角波速降底鼓/通鼓
// - Noise：双模式 15-bit 白噪声 LFSR + 93 步短周期金属 LFSR（经典军鼓 / 踩镲 / 吊镲）
// - Master Bus：温和红白机 AV 输出低通滤波 + 动态保护压缩，长时间收听温润不刺耳

export const midiToFreq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export type PulseEnv = 'lead' | 'pluck' | 'staccato' | 'pad' | 'arp' | 'echo';

export interface PulseOptions {
  duty: number;
  env?: PulseEnv;
  /** 延迟颤音深度（音分，0 关闭） */
  vibratoCents?: number;
  /** 颤音速度 Hz */
  vibratoRate?: number;
  /** 起音滑音起始 MIDI（如 Koji Kondo 半音上滑装饰） */
  slideFromMidi?: number;
}

export class ChiptuneSynth {
  private pulseWaves = new Map<number, PeriodicWave>();
  private nesTriangleWave: PeriodicWave | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private metallicNoiseBuffer: AudioBuffer | null = null;

  constructor(private readonly ctx: AudioContext) {}

  /**
   * 构造温润的红白机主机输出母线：
   * 轻微削去 10.5kHz 以上尖锐数字锯齿，配合轻度限幅避免密集和弦破音。
   */
  createMasterBus(dest: AudioNode): { input: GainNode; dispose: () => void } {
    const input = this.ctx.createGain();
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 10500;
    lpf.Q.value = 0.65;

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.006;
    comp.release.value = 0.14;

    input.connect(lpf);
    lpf.connect(comp);
    comp.connect(dest);

    return {
      input,
      dispose: () => {
        try {
          input.disconnect();
          lpf.disconnect();
          comp.disconnect();
        } catch {
          // ignore disconnect errors
        }
      },
    };
  }

  /** 精确占空比脉冲波（0.125 / 0.25 / 0.5），傅里叶级数合成。 */
  private getPulseWave(duty: number): PeriodicWave {
    const key = Math.round(duty * 1000) / 1000;
    const cached = this.pulseWaves.get(key);
    if (cached) return cached;
    const harmonics = 44;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) {
      // 温和的 Lanczos sigma 抑制吉布斯振铃，还原硬件模拟输出听感
      const x = (Math.PI * n) / (harmonics + 1);
      const sigma = Math.sin(x) / x;
      real[n] = ((2 * Math.sin(2 * Math.PI * n * key)) / (Math.PI * n)) * sigma;
      imag[n] = ((2 * (1 - Math.cos(2 * Math.PI * n * key))) / (Math.PI * n)) * sigma;
    }
    const wave = this.ctx.createPeriodicWave(real, imag);
    this.pulseWaves.set(key, wave);
    return wave;
  }

  /**
   * 真实 NES 2A03 32 步 4-bit 量化阶梯三角波：
   * 相比光滑正弦感三角波，带有标志性的细微高次泛音颗粒，小音箱/手机也能听清贝斯线条。
   */
  private getNesTriangleWave(): PeriodicWave {
    if (this.nesTriangleWave) return this.nesTriangleWave;
    const steps = 32;
    const seq: number[] = [];
    for (let i = 15; i >= 0; i--) seq.push((i / 7.5) - 1);
    for (let i = 0; i <= 15; i++) seq.push((i / 7.5) - 1);

    const harmonics = 31;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let k = 1; k <= harmonics; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0; n < steps; n++) {
        const angle = (2 * Math.PI * k * n) / steps;
        re += seq[n] * Math.cos(angle);
        im -= seq[n] * Math.sin(angle);
      }
      real[k] = (2 * re) / steps;
      imag[k] = (2 * im) / steps;
    }
    this.nesTriangleWave = this.ctx.createPeriodicWave(real, imag);
    return this.nesTriangleWave;
  }

  /** 15-bit 标准白噪声 LFSR（NES Noise Mode 0：军鼓、踩镲、雨声、雷声）。 */
  private getWhiteNoiseBuffer(): AudioBuffer {
    if (this.whiteNoiseBuffer) return this.whiteNoiseBuffer;
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, rate, rate);
    const data = buffer.getChannelData(0);
    let lfsr = 1;
    for (let i = 0; i < data.length; i++) {
      const bit = (lfsr ^ (lfsr >> 1)) & 1;
      lfsr = (lfsr >> 1) | (bit << 14);
      data[i] = lfsr & 1 ? 1 : -1;
    }
    this.whiteNoiseBuffer = buffer;
    return buffer;
  }

  /** 93 步短周期金属 LFSR（NES Noise Mode 1，bit-6 反馈：复古金属镲与冰晶打击感）。 */
  private getMetallicNoiseBuffer(): AudioBuffer {
    if (this.metallicNoiseBuffer) return this.metallicNoiseBuffer;
    const rate = this.ctx.sampleRate;
    // 以 ~12kHz 采样步进生成循环金属序列，保留标志性金属音高色彩
    const length = Math.floor(rate * 0.5);
    const buffer = this.ctx.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    const stepSamples = Math.max(2, Math.floor(rate / 11000));
    let lfsr = 1;
    let cur = 1;
    for (let i = 0; i < length; i++) {
      if (i % stepSamples === 0) {
        const bit = (lfsr ^ (lfsr >> 6)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        cur = lfsr & 1 ? 1 : -1;
      }
      data[i] = cur;
    }
    this.metallicNoiseBuffer = buffer;
    return buffer;
  }

  /** NES 软件驱动风格的多形态脉冲波通道（含包络、延迟颤音、滑音装饰）。 */
  pulseNote(
    dest: AudioNode,
    start: number,
    dur: number,
    midi: number,
    volume: number,
    opts: PulseOptions
  ) {
    if (dur <= 0.008 || volume <= 0.0005) return;
    const env = opts.env ?? 'lead';
    const osc = this.ctx.createOscillator();
    osc.setPeriodicWave(this.getPulseWave(opts.duty));

    const targetFreq = midiToFreq(midi);
    if (opts.slideFromMidi !== undefined && opts.slideFromMidi !== midi) {
      osc.frequency.setValueAtTime(midiToFreq(opts.slideFromMidi), start);
      osc.frequency.exponentialRampToValueAtTime(targetFreq, start + Math.min(0.032, dur * 0.35));
    } else {
      osc.frequency.setValueAtTime(targetFreq, start);
    }

    // 经典红白机延迟颤音（长音在起音 ~110ms 后轻轻荡开，洛克人/恶魔城/FF 标志听感）
    let lfo: OscillatorNode | null = null;
    if ((opts.vibratoCents ?? 0) > 1 && dur >= 0.2) {
      const vibDelay = Math.min(0.12, dur * 0.35);
      lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(opts.vibratoRate ?? 5.8, start);
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(0, start);
      lfoGain.gain.setValueAtTime(0, start + vibDelay);
      lfoGain.gain.linearRampToValueAtTime(opts.vibratoCents!, start + vibDelay + 0.09);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.detune);
      lfo.start(start);
      lfo.stop(start + dur + 0.05);
    }

    const gain = this.ctx.createGain();
    const end = start + dur;

    if (env === 'pluck') {
      // 八音盒 / 铃铛 / 雪夜竖琴：清脆起音 + 指数自然衰减
      const tAtk = start + 0.004;
      const tMid = Math.max(tAtk + 0.006, start + Math.min(0.14, dur * 0.55));
      const tEnd = Math.max(tMid + 0.012, end + 0.03);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, tAtk);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * 0.24), tMid);
      gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);
    } else if (env === 'staccato') {
      // 马里奥跳跃 / 轻快断奏：利落收尾
      const tAtk = start + 0.004;
      const cut = Math.max(tAtk + 0.004, start + Math.min(dur * 0.72, 0.12));
      const tEnd = Math.max(cut + 0.006, end);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, tAtk);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * 0.65), cut);
      gain.gain.linearRampToValueAtTime(0.0001, tEnd);
    } else if (env === 'arp') {
      const tAtk = start + 0.003;
      const tEnd = Math.max(tAtk + 0.01, end + 0.015);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, tAtk);
      gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);
    } else if (env === 'pad') {
      const atk = Math.min(0.018, dur * 0.25);
      const rel = Math.min(0.08, dur * 0.4);
      const tHold = Math.max(start + atk + 0.002, end - rel);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, start + atk);
      gain.gain.setValueAtTime(volume * 0.88, tHold);
      gain.gain.linearRampToValueAtTime(0.0001, Math.max(tHold + 0.01, end + 0.02));
    } else if (env === 'echo') {
      const tAtk = start + 0.008;
      const tEnd = Math.max(tAtk + 0.015, end + 0.04);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, tAtk);
      gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);
    } else {
      // 'lead'：经典 Capcom/Konami 驱动，起音冲力 + 稳态平台 + 自然回落
      const tAtk = start + 0.004;
      const decayEnd = Math.max(tAtk + 0.006, start + Math.min(0.055, dur * 0.35));
      const rel = Math.min(0.045, dur * 0.3);
      const tRelStart = Math.max(decayEnd + 0.002, end - rel);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume * 1.12, tAtk);
      gain.gain.linearRampToValueAtTime(volume * 0.78, decayEnd);
      gain.gain.setValueAtTime(volume * 0.74, tRelStart);
      gain.gain.linearRampToValueAtTime(0.0001, Math.max(tRelStart + 0.01, end + 0.015));
    }

    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(end + 0.05);
  }

  /** 兼容旧调用签名 */
  pulse(dest: AudioNode, start: number, dur: number, midi: number, volume: number, duty: number) {
    this.pulseNote(dest, start, dur, midi, volume, { duty, env: 'lead' });
  }

  /** NES 32 步阶梯三角波贝斯（固定电平门控，利落切分）。 */
  triangleBass(
    dest: AudioNode,
    start: number,
    dur: number,
    midi: number,
    volume: number,
    staccato = false
  ) {
    if (dur <= 0.008 || volume <= 0.0005) return;
    const osc = this.ctx.createOscillator();
    osc.setPeriodicWave(this.getNesTriangleWave());
    osc.frequency.setValueAtTime(midiToFreq(midi), start);

    const gateDur = staccato ? Math.max(0.04, dur * 0.68) : Math.max(0.04, dur * 0.92);
    const end = start + gateDur;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.003);
    gain.gain.setValueAtTime(volume, Math.max(start + 0.004, end - 0.008));
    gain.gain.linearRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(end + 0.015);
  }

  /** 柔和三角波高音点缀（星光/雪花八音盒泛音）。 */
  triangle(dest: AudioNode, start: number, dur: number, midi: number, volume: number) {
    if (dur <= 0.008 || volume <= 0.0005) return;
    const osc = this.ctx.createOscillator();
    osc.setPeriodicWave(this.getNesTriangleWave());
    osc.frequency.setValueAtTime(midiToFreq(midi), start);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  /** 经典 Sunsoft/Nintendo 三角波速降底鼓（清脆有弹性，不轰头）。 */
  kick(dest: AudioNode, start: number, volume: number) {
    const dur = 0.095;
    const osc = this.ctx.createOscillator();
    osc.setPeriodicWave(this.getNesTriangleWave());
    osc.frequency.setValueAtTime(215, start);
    osc.frequency.exponentialRampToValueAtTime(44, start + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  /** 经典红白机过门通鼓（高/中/低三档三角波下滑，用于 4/8 小节过门）。 */
  tom(dest: AudioNode, start: number, volume: number, pitch: 'hi' | 'mid' | 'low') {
    const dur = 0.11;
    const startHz = pitch === 'hi' ? 310 : pitch === 'mid' ? 230 : 165;
    const endHz = pitch === 'hi' ? 140 : pitch === 'mid' ? 105 : 72;
    const osc = this.ctx.createOscillator();
    osc.setPeriodicWave(this.getNesTriangleWave());
    osc.frequency.setValueAtTime(startHz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, start + 0.075);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  /** NES 军鼓：15-bit LFSR 脆响 + 短促三角波鼓腔颗粒。 */
  snare(dest: AudioNode, start: number, volume: number, crisp = true) {
    // 噪声沙沙声
    const src = this.ctx.createBufferSource();
    src.buffer = this.getWhiteNoiseBuffer();
    src.loop = true;
    src.playbackRate.setValueAtTime(crisp ? 0.58 : 0.42, start);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(crisp ? 2600 : 1900, start);
    filter.Q.setValueAtTime(0.85, start);

    const dur = crisp ? 0.11 : 0.085;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.015);

    // 极短鼓腔体
    const body = this.ctx.createOscillator();
    body.setPeriodicWave(this.getNesTriangleWave());
    body.frequency.setValueAtTime(240, start);
    body.frequency.exponentialRampToValueAtTime(115, start + 0.035);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(volume * 0.55, start);
    bg.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);
    body.connect(bg);
    bg.connect(dest);
    body.start(start);
    body.stop(start + 0.055);
  }

  /** NES 踩镲 / 吊镲：支持标准白噪声或 93 步金属 LFSR。 */
  hat(dest: AudioNode, start: number, volume: number, open = false, metallic = false) {
    const src = this.ctx.createBufferSource();
    src.buffer = metallic ? this.getMetallicNoiseBuffer() : this.getWhiteNoiseBuffer();
    src.loop = true;
    src.playbackRate.setValueAtTime(metallic ? 1.15 : 0.9, start);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(metallic ? 3600 : 5200, start);

    const dur = open ? 0.22 : 0.032;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(start, Math.random() * 0.35);
    src.stop(start + dur + 0.02);
  }

  /** 噪声短脉冲（用于雨滴/冰雹等 8-bit 氛围点缀）。 */
  noise(dest: AudioNode, start: number, dur: number, volume: number, hold = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.getWhiteNoiseBuffer();
    src.loop = true;
    src.playbackRate.setValueAtTime(1 / Math.max(0.5, hold), start);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2200, start);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  }

  /** 滤波噪声（雷声、风声、雾气轻拂）。 */
  filtered(
    dest: AudioNode,
    start: number,
    dur: number,
    volume: number,
    type: BiquadFilterType,
    freqFrom: number,
    freqTo: number,
    q = 1,
    attack = 0.02,
    release = 0.3
  ) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.getWhiteNoiseBuffer();
    src.loop = true;
    src.playbackRate.setValueAtTime(0.5, start);
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(freqFrom, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), start + dur);

    const end = start + dur;
    const rel = Math.min(release, dur * 0.6);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.setValueAtTime(volume, Math.max(start + attack, end - rel));
    gain.gain.linearRampToValueAtTime(0.0001, end);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(start, Math.random() * 0.5);
    src.stop(end + 0.02);
  }
}
