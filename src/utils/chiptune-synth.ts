// 8-bit 合成器底层：脉冲波 / 三角波 / LFSR 噪声 / 踢鼓。
// 不依赖任何音频文件，所有波形都由代码生成。

export const midiToFreq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class ChiptuneSynth {
  private pulseWaves = new Map<number, PeriodicWave>();
  private noiseBuffer: AudioBuffer | null = null;

  constructor(private readonly ctx: AudioContext) {}

  /** 任意占空比的方波，用傅里叶级数构造 PeriodicWave。 */
  private getPulseWave(duty: number): PeriodicWave {
    const cached = this.pulseWaves.get(duty);
    if (cached) return cached;
    const harmonics = 48;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) {
      real[n] = (2 * Math.sin(2 * Math.PI * n * duty)) / (Math.PI * n);
      imag[n] = (2 * (1 - Math.cos(2 * Math.PI * n * duty))) / (Math.PI * n);
    }
    const wave = this.ctx.createPeriodicWave(real, imag);
    this.pulseWaves.set(duty, wave);
    return wave;
  }

  /** 15 位 LFSR 噪声，模拟 NES 噪声通道。 */
  private getNoiseBuffer(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, rate, rate);
    const data = buffer.getChannelData(0);
    let lfsr = 1;
    for (let i = 0; i < data.length; i++) {
      const bit = (lfsr ^ (lfsr >> 1)) & 1;
      lfsr = (lfsr >> 1) | (bit << 14);
      data[i] = lfsr & 1 ? 1 : -1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private envelope(
    dest: AudioNode,
    start: number,
    dur: number,
    volume: number,
    attack: number,
    release: number
  ): GainNode {
    const gain = this.ctx.createGain();
    const end = start + dur;
    const rel = Math.min(release, dur * 0.6);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.setValueAtTime(volume, Math.max(start + attack, end - rel));
    gain.gain.linearRampToValueAtTime(0, end);
    gain.connect(dest);
    return gain;
  }

  private tone(
    dest: AudioNode,
    type: OscillatorType,
    wave: PeriodicWave | null,
    start: number,
    dur: number,
    midi: number,
    volume: number,
    attack: number,
    release: number
  ) {
    const osc = this.ctx.createOscillator();
    if (wave) osc.setPeriodicWave(wave);
    else osc.type = type;
    osc.frequency.setValueAtTime(midiToFreq(midi), start);
    osc.connect(this.envelope(dest, start, dur, volume, attack, release));
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  pulse(dest: AudioNode, start: number, dur: number, midi: number, volume: number, duty: number) {
    this.tone(dest, 'square', this.getPulseWave(duty), start, dur, midi, volume, 0.006, 0.055);
  }

  triangle(dest: AudioNode, start: number, dur: number, midi: number, volume: number) {
    this.tone(dest, 'triangle', null, start, dur, midi, volume, 0.008, 0.08);
  }

  /** 噪声打击：hold 越大音色越低沉（模拟噪声通道的周期寄存器）。 */
  noise(dest: AudioNode, start: number, dur: number, volume: number, hold = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer();
    src.loop = true;
    src.playbackRate.setValueAtTime(1 / Math.max(0.5, hold), start);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1800, start);
    src.connect(filter);
    filter.connect(this.envelope(dest, start, dur, volume, 0.002, 0.06));
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  }

  kick(dest: AudioNode, start: number, volume: number) {
    const dur = 0.16;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(170, start);
    osc.frequency.exponentialRampToValueAtTime(42, start + 0.1);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  /** 滤波噪声：低通做雷声，带通扫频做风声。freqTo 不同于 freqFrom 时做扫频。 */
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
    src.buffer = this.getNoiseBuffer();
    src.loop = true;
    src.playbackRate.setValueAtTime(0.5, start);
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(freqFrom, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), start + dur);
    src.connect(filter);
    filter.connect(this.envelope(dest, start, dur, volume, attack, release));
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  }
}
