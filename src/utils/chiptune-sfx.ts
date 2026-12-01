// 8-bit 音效配方：每个音效都是一串「音高 + 时间 + 音量 + 波形」，运行时由振荡器合成。

type Wave = 'square' | 'triangle' | 'sine';

interface Step {
  f: number; // 起始频率 Hz
  to?: number; // 滑音目标频率 Hz
  at: number; // 相对起点的延迟（秒）
  d: number; // 时长（秒）
  v: number; // 音量
  w: Wave;
}

const seq = (freqs: number[], gap: number, d: number, v: number, w: Wave): Step[] =>
  freqs.map((f, i) => ({ f, at: i * gap, d, v, w }));

const UP = [523.25, 659.25, 783.99, 1046.5];
const DOWN = [1046.5, 783.99, 659.25, 523.25];

export const SFX = {
  click: [{ f: 660, to: 880, at: 0, d: 0.04, v: 0.03, w: 'square' }] as Step[],
  modeToTerminal: seq(UP, 0.04, 0.07, 0.045, 'triangle'),
  modeToDesktop: seq(DOWN, 0.04, 0.07, 0.045, 'triangle'),
  viewerOpen: seq([392, 523.25, 659.25], 0.045, 0.09, 0.028, 'triangle'),
  viewerClose: seq([659.25, 523.25, 392], 0.04, 0.08, 0.026, 'triangle'),
  infoOpen: seq([587.33, 880], 0.04, 0.06, 0.022, 'square'),
  infoClose: seq([880, 587.33], 0.04, 0.06, 0.022, 'triangle'),
  themeSwitch: [{ f: 440, to: 740, at: 0, d: 0.1, v: 0.04, w: 'sine' }] as Step[],
  commandRun: seq([480, 720], 0.03, 0.04, 0.025, 'square'),
  commentOpen: seq([440, 660], 0.045, 0.08, 0.03, 'triangle'),
  commentPost: seq(UP, 0.038, 0.08, 0.028, 'square'),
  commentError: seq([220, 164.81], 0.07, 0.1, 0.025, 'square'),
  reactionOn: seq(UP, 0.035, 0.07, 0.03, 'square'),
  reactionOff: seq([783.99, 659.25, 523.25, 392], 0.035, 0.07, 0.03, 'triangle'),
  heartOn: seq([659.25, 987.77], 0.055, 0.09, 0.035, 'square'),
  heartOff: seq([987.77, 659.25], 0.055, 0.09, 0.035, 'square'),
  camera: [
    { f: 1400, at: 0, d: 0.035, v: 0.028, w: 'square' },
    { f: 920, at: 0.045, d: 0.035, v: 0.028, w: 'square' },
  ] as Step[],
  copy: seq([880, 1174.66], 0.045, 0.08, 0.03, 'triangle'),
} satisfies Record<string, Step[]>;

export type SfxName = keyof typeof SFX;

export function playSfx(ctx: AudioContext, dest: AudioNode, name: SfxName) {
  const now = ctx.currentTime;
  for (const step of SFX[name]) {
    const start = now + step.at;
    const end = start + step.d;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = step.w;
    osc.frequency.setValueAtTime(step.f, start);
    if (step.to) osc.frequency.exponentialRampToValueAtTime(step.to, end - step.d * 0.1);
    gain.gain.setValueAtTime(step.v, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(end + 0.01);
  }
}
