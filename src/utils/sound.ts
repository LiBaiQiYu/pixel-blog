// Web Audio API 8-bit 合成引擎：背景音乐和所有音效都由代码实时合成，不使用任何音频文件。
// 配乐：chiptune-theory.ts（天气/时间 → 音乐参数）、chiptune-composer.ts（运行时作曲）、
// chiptune-music.ts（调度与天气氛围层）；音色见 chiptune-synth.ts，音效配方见 chiptune-sfx.ts。

import { ChiptuneMusic } from './chiptune-music';
import { playSfx, type SfxName } from './chiptune-sfx';
import { ChiptuneSynth } from './chiptune-synth';
import type { MusicContext } from './chiptune-theory';

export type { MusicContext };

const DEFAULT_CONTEXT: MusicContext = { kind: 'sun', hour: 12, intensity: 1 };

class PixelAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: ChiptuneMusic | null = null;
  private musicContext: MusicContext = DEFAULT_CONTEXT;
  private lastClickAt = 0;
  public enabled: boolean = true;
  public musicEnabled: boolean = false;

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    return this.ensureAudioContext();
  }

  private sfx(name: SfxName) {
    const ctx = this.getContext();
    if (!ctx || !this.master) return;
    playSfx(ctx, this.master, name);
  }

  private startMusic(): boolean {
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.master) {
      this.musicEnabled = false;
      return false;
    }
    if (!this.music) {
      this.music = new ChiptuneMusic(ctx, new ChiptuneSynth(ctx), this.master);
    }
    try {
      this.music.start(this.musicContext);
      return true;
    } catch (error) {
      console.warn('[pixel-audio] Failed to start background music', error);
      this.musicEnabled = false;
      this.music.stop(0.1);
      return false;
    }
  }

  async setMusicEnabled(
    enabled: boolean,
    context: MusicContext = this.musicContext
  ): Promise<boolean> {
    this.musicContext = context;
    this.musicEnabled = enabled;

    if (!enabled) {
      this.music?.stop();
      // If SFX is also muted, suspend AudioContext after fade-out so the audio thread sleeps
      if (!this.enabled && this.ctx && this.ctx.state === 'running') {
        const ctxRef = this.ctx;
        window.setTimeout(() => {
          if (!this.musicEnabled && !this.enabled && ctxRef.state === 'running') {
            ctxRef.suspend().catch(() => {});
          }
        }, 420);
      }
      return false;
    }
    return this.startMusic();
  }

  /** 天气/时间/强度变化：不重启播放，音乐平滑过渡到新的氛围。 */
  updateMusic(context: MusicContext) {
    this.musicContext = context;
    if (!this.musicEnabled) return;
    this.music?.update(context);
  }

  playClick() {
    const now = performance.now();
    if (now - this.lastClickAt < 45) return;
    this.lastClickAt = now;
    this.sfx('click');
  }

  playModeSwitch(toTerminal: boolean) {
    this.sfx(toTerminal ? 'modeToTerminal' : 'modeToDesktop');
  }

  playViewerOpen() {
    this.sfx('viewerOpen');
  }

  playViewerClose() {
    this.sfx('viewerClose');
  }

  playInfoOpen() {
    this.sfx('infoOpen');
  }

  playInfoClose() {
    this.sfx('infoClose');
  }

  playThemeSwitch() {
    this.sfx('themeSwitch');
  }

  playCommandRun() {
    this.sfx('commandRun');
  }

  playCommentOpen() {
    this.sfx('commentOpen');
  }

  playCommentPost() {
    this.sfx('commentPost');
  }

  playCommentError() {
    this.sfx('commentError');
  }

  playReaction(selected: boolean) {
    this.sfx(selected ? 'reactionOn' : 'reactionOff');
  }

  playHeart(liked: boolean) {
    this.sfx(liked ? 'heartOn' : 'heartOff');
  }

  playCamera() {
    this.sfx('camera');
  }

  playCopy() {
    this.sfx('copy');
  }
}

export const pixelAudio = new PixelAudioEngine();
