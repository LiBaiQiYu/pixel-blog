'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Link2,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { FriendAvatar } from './FriendAvatar';
import { TactileLiquidGlassCard } from './TactileLiquidGlassCard';
import {
  LiquidGlassButton,
  LiquidGlassInput,
  LiquidGlassTextarea,
} from './LiquidGlassControls';
import {
  generateFriendSeed,
  submitFriendApplication,
} from '../lib/friends';
import { pixelAudio } from '../utils/sound';
import { useLocale } from '../lib/i18n';

interface FriendApplyModalProps {
  onClose: () => void;
}

const MAX_TAGS = 6;
const MAX_TAG_LENGTH = 16;
const MAX_SEED = 2147483647;

const PixelArrow: React.FC<{ direction: 'up' | 'down' }> = ({
  direction,
}) => (
  <svg
    viewBox="0 0 9 5"
    className="h-2.5 w-3.5"
    shapeRendering="crispEdges"
    aria-hidden="true"
  >
    <g transform={direction === 'down' ? 'rotate(180 4.5 2.5)' : undefined}>
      <rect x="4" y="0" width="1" height="1" fill="currentColor" />
      <rect x="3" y="1" width="3" height="1" fill="currentColor" />
      <rect x="2" y="2" width="5" height="1" fill="currentColor" />
      <rect x="1" y="3" width="7" height="1" fill="currentColor" />
      <rect x="0" y="4" width="9" height="1" fill="currentColor" />
    </g>
  </svg>
);

export const FriendApplyModal: React.FC<FriendApplyModalProps> = ({
  onClose,
}) => {
  const { pick } = useLocale();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagsInput, setTagsInput] = useState('');
  const [removingTags, setRemovingTags] = useState<string[]>([]);
  const [seedInput, setSeedInput] = useState(() =>
    String(generateFriendSeed())
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const removalTimersRef = useRef<Record<string, number>>({});
  const nameRef = useRef<HTMLInputElement | null>(null);

  const seed = Number(seedInput);
  const validSeed =
    Number.isInteger(seed) && seed >= 1 && seed <= MAX_SEED;

  useEffect(() => {
    const timer = window.setTimeout(() => nameRef.current?.focus(), 120);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const timers = removalTimersRef.current;
    return () => {
      Object.values(timers).forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const close = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    pixelAudio.playInfoClose();
    closeTimerRef.current = window.setTimeout(onClose, 340);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const appendTags = (values: string[]) => {
    const next = [...tags];
    let nextError: string | null = null;

    for (const value of values) {
      const tag = value.trim();
      if (!tag) continue;
      if (tag.length > MAX_TAG_LENGTH) {
        nextError = pick(`单个标签最多 ${MAX_TAG_LENGTH} 个字符`, `Max ${MAX_TAG_LENGTH} chars per tag`);
        continue;
      }
      if (next.length >= MAX_TAGS) {
        nextError = pick(`最多添加 ${MAX_TAGS} 个标签`, `Up to ${MAX_TAGS} tags allowed`);
        break;
      }
      if (!next.includes(tag) && !removingTags.includes(tag)) {
        next.push(tag);
      }
    }

    if (next.length !== tags.length) setTags(next);
    setError(nextError);
  };

  const handleTagsChange = (value: string) => {
    if (!/[,，、\n]/.test(value)) {
      setTagsInput(value);
      setError(null);
      return;
    }

    const parts = value.split(/[,，、\n]/);
    const remainder = parts.pop() ?? '';
    appendTags(parts);
    setTagsInput(remainder);
  };

  const removeTag = (tag: string) => {
    if (removingTags.includes(tag)) return;
    setRemovingTags((current) =>
      current.includes(tag) ? current : [...current, tag]
    );
    const timer = window.setTimeout(() => {
      setTags((current) => current.filter((item) => item !== tag));
      setRemovingTags((current) =>
        current.filter((item) => item !== tag)
      );
      delete removalTimersRef.current[tag];
    }, 180);
    removalTimersRef.current[tag] = timer;
  };

  const handleTagsKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && tagsInput.trim()) {
      event.preventDefault();
      appendTags([tagsInput]);
      setTagsInput('');
      return;
    }
    if (
      event.key === 'Backspace' &&
      !tagsInput &&
      tags.length > 0
    ) {
      event.preventDefault();
      removeTag(tags[tags.length - 1]);
    }
  };

  const stepSeed = (delta: number) => {
    const current = Number(seedInput);
    const base = Number.isFinite(current) ? Math.floor(current) : 0;
    const next = Math.min(
      MAX_SEED,
      Math.max(1, (base || 0) + delta)
    );
    setSeedInput(String(next));
    setError(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const nextName = name.trim();
    const nextUrl = url.trim();
    if (!nextName) {
      setError(pick('请填写友链名称', 'Please enter site name'));
      pixelAudio.playCommentError();
      return;
    }
    if (!nextUrl) {
      setError(pick('请填写友链网址', 'Please enter site URL'));
      pixelAudio.playCommentError();
      return;
    }
    try {
      const parsed = new URL(nextUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('invalid protocol');
      }
    } catch {
      setError(pick('请输入以 http:// 或 https:// 开头的完整网址', 'Please enter a valid http:// or https:// URL'));
      pixelAudio.playCommentError();
      return;
    }
    if (!validSeed) {
      setError(pick('种子需要是 1 - 2147483647 的整数', 'Seed must be an integer between 1 and 2147483647'));
      pixelAudio.playCommentError();
      return;
    }

    const pendingTag = tagsInput.trim();
    if (pendingTag.length > MAX_TAG_LENGTH) {
      setError(pick(`单个标签最多 ${MAX_TAG_LENGTH} 个字符`, `Max ${MAX_TAG_LENGTH} chars per tag`));
      pixelAudio.playCommentError();
      return;
    }
    const finalTags = tags.filter((tag) => !removingTags.includes(tag));
    if (pendingTag && !finalTags.includes(pendingTag)) {
      if (finalTags.length >= MAX_TAGS) {
        setError(pick(`最多添加 ${MAX_TAGS} 个标签`, `Up to ${MAX_TAGS} tags allowed`));
        pixelAudio.playCommentError();
        return;
      }
      finalTags.push(pendingTag);
    }

    setSubmitting(true);
    setError(null);
    try {
      await submitFriendApplication({
        name: nextName,
        url: nextUrl,
        seed,
        description: description.trim(),
        tags: finalTags,
      });
      setSubmitted(true);
      pixelAudio.playCommentPost();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : pick('提交失败，请稍后重试', 'Submission failed, please try again')
      );
      pixelAudio.playCommentError();
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 px-2 py-2 backdrop-blur-[3px] sm:p-4 ${
        closing
          ? 'photo-comments-backdrop-exit'
          : 'photo-comments-backdrop-enter'
      }`}
      onClick={close}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="friend-apply-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full sm:max-w-[600px]"
      >
        <TactileLiquidGlassCard
          visible={!closing}
          accentRgb={[139, 92, 246]}
          radius={22}
          origin="top"
          opticalReveal
          exitDurationMs={320}
          shockwave
          className="flex max-h-[calc(100dvh-1rem)] w-full flex-col border border-violet-300/40 text-slate-900 dark:border-violet-300/20 dark:text-slate-100 sm:max-h-[88vh]"
          contentClassName="flex min-h-0 flex-1 flex-col"
        >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-violet-400/20 bg-white/30 px-4 py-3 dark:border-white/10 dark:bg-slate-950/35">
          <div className="flex min-w-0 items-center gap-2">
            <Link2 className="h-4 w-4 text-violet-500 dark:text-violet-300" />
            <div className="min-w-0">
              <div
                id="friend-apply-title"
                className="font-pixel text-[10px] tracking-wider text-violet-700 dark:text-violet-200"
              >
                {submitted
                  ? pick('友链申请已提交', 'APPLICATION SUBMITTED')
                  : pick('申请友链', 'APPLY FRIEND LINK')}
              </div>
              <div className="mt-1 font-mono text-[9px] text-slate-500 dark:text-slate-400">
                {submitted
                  ? pick('等待站长审核', 'Pending review')
                  : pick('填写信息，生成专属像素头像', 'Fill in your site info and pick a pixel avatar seed')}
              </div>
            </div>
          </div>
          <LiquidGlassButton
            type="button"
            data-custom-sound
            accent="rose"
            onClick={close}
            className="h-8 w-8 shrink-0 rounded-full text-slate-500 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-300"
            title={pick('关闭申请', 'Close')}
            aria-label={pick('关闭申请', 'Close')}
          >
            <X className="h-4 w-4" />
          </LiquidGlassButton>
        </header>

        {submitted ? (
          <div className="flex min-h-[360px] flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
            <div className="h-24 w-24 overflow-hidden rounded-2xl border-2 border-violet-400/50 bg-violet-50 p-1 shadow-[5px_5px_0_0_rgba(124,58,237,0.15)] dark:border-violet-300/30 dark:bg-slate-900">
              <FriendAvatar seed={seed} title={pick('你的友链头像', 'Your pixel avatar')} />
            </div>
            <div>
              <div className="font-pixel text-sm tracking-wider text-violet-700 dark:text-violet-200">
                {pick('申请已收到', 'APPLICATION RECEIVED')}
              </div>
              <p className="mt-3 max-w-sm font-mono text-xs leading-6 text-slate-600 dark:text-slate-300">
                {pick(
                  '申请已经送达。审核通过后，你的网站会出现在友链列表中。',
                  'Your application has been received. Once approved, your site will appear in the friends list.'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px] text-emerald-600 dark:text-emerald-300">
              <Check className="h-4 w-4" />
              {pick(`种子 #${seed}`, `Seed #${seed}`)}
            </div>
            <LiquidGlassButton
              type="button"
              data-custom-sound
              accent="violet"
              active
              onClick={close}
              className="rounded-full px-5 py-2 font-mono text-[11px] font-semibold text-violet-700 dark:text-violet-200"
            >
              {pick('返回友链', 'Back to Friends')}
            </LiquidGlassButton>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
              <form
                id="friend-apply-form"
                onSubmit={(event) => void submit(event)}
                className="space-y-3"
              >
                <div className="flex flex-col gap-3 rounded-xl border-2 border-violet-300/40 bg-violet-50/50 p-3 dark:border-violet-300/15 dark:bg-violet-400/5 sm:flex-row sm:items-center">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 border-violet-400/40 bg-white/70 shadow-[4px_4px_0_0_rgba(124,58,237,0.12)] dark:border-violet-300/25 dark:bg-slate-900">
                    <FriendAvatar
                      seed={validSeed ? seed : 1}
                      title={pick('像素头像预览', 'Pixel avatar preview')}
                      className={validSeed ? '' : 'opacity-35'}
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="friend-seed"
                        className="font-mono text-[10px] font-semibold text-violet-700 dark:text-violet-200"
                      >
                        {pick('头像种子', 'AVATAR SEED')}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setSeedInput(String(generateFriendSeed()))
                        }
                        className="flex items-center gap-1 font-mono text-[10px] text-violet-600 underline-offset-2 hover:underline dark:text-violet-300"
                      >
                        <Sparkles className="h-3 w-3" />
                        {pick('随机换一个', 'Randomize')}
                      </button>
                    </div>
                    <LiquidGlassInput
                      id="friend-seed"
                      accent="violet"
                      type="number"
                      min={1}
                      max={MAX_SEED}
                      value={seedInput}
                      onChange={(event) => {
                        setSeedInput(event.target.value);
                        setError(null);
                      }}
                      className="rounded-xl"
                      inputClassName="pixel-number-input py-2 text-base sm:text-xs"
                      placeholder={pick('例如 20261029', 'e.g. 20261029')}
                      aria-label={pick('头像种子', 'Avatar seed')}
                      rightSlot={
                        <div className="flex w-7 flex-col border-l border-slate-300/60 pl-1 dark:border-white/15">
                          <button
                            type="button"
                            data-custom-sound
                            disabled={validSeed && seed >= MAX_SEED}
                            onClick={() => stepSeed(1)}
                            className="friend-seed-step flex h-3.5 items-center justify-center text-violet-700 disabled:cursor-not-allowed disabled:opacity-35 dark:text-violet-300"
                            aria-label={pick('种子增加', 'Increment seed')}
                            title={pick('增加种子', 'Increment seed')}
                          >
                            <PixelArrow direction="up" />
                          </button>
                          <button
                            type="button"
                            data-custom-sound
                            disabled={validSeed && seed <= 1}
                            onClick={() => stepSeed(-1)}
                            className="friend-seed-step flex h-3.5 items-center justify-center text-violet-700 disabled:cursor-not-allowed disabled:opacity-35 dark:text-violet-300"
                            aria-label={pick('种子减少', 'Decrement seed')}
                            title={pick('减少种子', 'Decrement seed')}
                          >
                            <PixelArrow direction="down" />
                          </button>
                        </div>
                      }
                    />
                    <p className="font-mono text-[9px] leading-4 text-slate-500 dark:text-slate-400">
                      {pick(
                        '种子只决定头像样式，不公开你的其他信息。',
                        'Seed only determines the pixel avatar style.'
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="friend-name"
                      className="mb-1.5 block font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      {pick('友链名称', 'Site Name')}
                    </label>
                    <LiquidGlassInput
                      inputRef={nameRef}
                      id="friend-name"
                      accent="violet"
                      type="text"
                      value={name}
                      maxLength={48}
                      onChange={(event) => {
                        setName(event.target.value);
                        setError(null);
                      }}
                      className="rounded-xl"
                      inputClassName="py-2 text-base sm:text-xs"
                      placeholder={pick('你的网站名称', 'Your website name')}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="friend-url"
                      className="mb-1.5 block font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      {pick('友链网址', 'Site URL')}
                    </label>
                    <LiquidGlassInput
                      id="friend-url"
                      accent="violet"
                      type="url"
                      value={url}
                      maxLength={500}
                      onChange={(event) => {
                        setUrl(event.target.value);
                        setError(null);
                      }}
                      className="rounded-xl"
                      inputClassName="py-2 text-base sm:text-xs"
                      placeholder="https://example.com"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="friend-description"
                    className="mb-1.5 block font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {pick('一句话介绍', 'Tagline')}{' '}
                    <span className="font-normal text-slate-400">
                      {pick('(可选)', '(optional)')}
                    </span>
                  </label>
                  <LiquidGlassTextarea
                    id="friend-description"
                    accent="violet"
                    value={description}
                    maxLength={240}
                    rows={2}
                    onChange={(event) => {
                      setDescription(event.target.value);
                      setError(null);
                    }}
                    textareaClassName="resize-none text-base sm:text-xs"
                    placeholder={pick('你的网站主要分享什么？', 'What is your site about?')}
                  />
                  <div className="mt-1 text-right font-mono text-[9px] text-slate-400">
                    {description.length}/240
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="friend-tags"
                      className="block font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      {pick('标签', 'Tags')}{' '}
                      <span className="font-normal text-slate-400">
                        {pick('(可选)', '(optional)')}
                      </span>
                    </label>
                    <span className="font-mono text-[9px] text-slate-400">
                      {tags.length}/{MAX_TAGS}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {tags.length > 0 && (
                      <div
                        className="flex flex-wrap gap-2"
                        aria-live="polite"
                      >
                        {tags.map((tag) => {
                          const removing = removingTags.includes(tag);
                          return (
                            <span
                              key={tag}
                              className={`friend-tag-chip flex items-center gap-1 border-2 border-violet-500/60 bg-violet-100 px-2 py-1 font-mono text-[10px] text-violet-700 shadow-[2px_2px_0_0_rgba(124,58,237,0.18)] dark:border-violet-300/40 dark:bg-violet-400/10 dark:text-violet-200 dark:shadow-[2px_2px_0_0_rgba(167,139,250,0.14)] ${
                                removing
                                  ? 'friend-tag-chip-exit'
                                  : ''
                              }`}
                            >
                              <span
                                className="h-1.5 w-1.5 bg-violet-500 dark:bg-violet-300"
                                aria-hidden="true"
                              />
                              <span>{tag}</span>
                              <button
                                type="button"
                                data-custom-sound
                                onClick={() => removeTag(tag)}
                                className="friend-tag-close -mr-1 ml-0.5 flex h-4 w-4 items-center justify-center border border-violet-400/50 bg-white/50 text-violet-600 dark:border-violet-300/30 dark:bg-slate-950/40 dark:text-violet-300"
                                aria-label={pick(`移除标签 ${tag}`, `Remove tag ${tag}`)}
                                title={pick(`移除标签 ${tag}`, `Remove tag ${tag}`)}
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <LiquidGlassInput
                      id="friend-tags"
                      accent="violet"
                      type="text"
                      value={tagsInput}
                      onChange={(event) =>
                        handleTagsChange(event.target.value)
                      }
                      onKeyDown={handleTagsKeyDown}
                      className="rounded-xl"
                      inputClassName="py-2 text-base sm:text-xs"
                      placeholder={pick('输入生活，按逗号生成标签', 'Type a tag and press comma or Enter')}
                      aria-describedby="friend-tags-help"
                    />
                  </div>
                  <p
                    id="friend-tags-help"
                    className="mt-1.5 font-mono text-[9px] leading-4 text-slate-500 dark:text-slate-400"
                  >
                    {pick(
                      '输入后按逗号或回车生成标签，退格可移除最后一个。',
                      'Press comma or Enter to add a tag, Backspace to remove the last one.'
                    )}
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 font-mono text-[10px] leading-5 text-rose-600 dark:text-rose-300"
                  >
                    {error}
                  </div>
                )}
              </form>
            </div>

            <div className="shrink-0 border-t border-violet-400/20 bg-white/30 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 dark:border-white/10 dark:bg-slate-950/35 sm:p-4">
              <LiquidGlassButton
                type="submit"
                form="friend-apply-form"
                data-custom-sound
                accent="violet"
                active
                disabled={submitting}
                className="flex w-full rounded-full px-3 py-2.5 font-mono text-[11px] font-semibold text-violet-700 disabled:opacity-50 dark:text-violet-200"
                contentClassName="gap-2"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {submitting
                  ? pick('正在提交…', 'Submitting...')
                  : pick('提交友链申请', 'Submit Application')}
              </LiquidGlassButton>
            </div>
          </>
        )}
        </TactileLiquidGlassCard>
      </div>
    </div>,
    document.body
  );
};
