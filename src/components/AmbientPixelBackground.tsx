import React from 'react';
import { ViewMode } from '../types/blog';

interface AmbientPixelBackgroundProps {
  mode: ViewMode;
}

export const AmbientPixelBackground: React.FC<AmbientPixelBackgroundProps> = ({
  mode,
}) => {
  const isTerminal = mode === 'terminal';

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none">
      {/* Base Pixel Grid Matrix */}
      <div className="absolute inset-0 bg-pixel-matrix opacity-90" />

      {/* Liquid Glass Iridescent Orbs: pure radial-gradient (visually identical to 120px blur with 0 GPU blur passes on iOS Safari) */}
      <div
        className="absolute -top-48 -left-44 w-[44rem] h-[44rem] rounded-full transition-opacity duration-700 animate-pulse-glow"
        style={{
          background: isTerminal
            ? 'radial-gradient(circle, rgba(16, 185, 129, 0.22) 0%, rgba(16, 185, 129, 0.08) 42%, transparent 72%)'
            : 'radial-gradient(circle, rgba(56, 189, 248, 0.25) 0%, rgba(6, 182, 212, 0.09) 42%, transparent 72%)',
        }}
      />
      <div
        className="absolute top-1/4 -right-48 w-[42rem] h-[42rem] rounded-full transition-opacity duration-700 animate-float-slow"
        style={{
          background: isTerminal
            ? 'radial-gradient(circle, rgba(6, 182, 212, 0.2) 0%, rgba(14, 165, 233, 0.07) 42%, transparent 72%)'
            : 'radial-gradient(circle, rgba(244, 114, 182, 0.2) 0%, rgba(217, 70, 239, 0.08) 42%, transparent 72%)',
        }}
      />
      <div
        className="absolute -bottom-52 left-1/4 w-[46rem] h-[38rem] rounded-full transition-opacity duration-700"
        style={{
          background: isTerminal
            ? 'radial-gradient(circle, rgba(99, 102, 241, 0.16) 0%, rgba(20, 184, 166, 0.06) 44%, transparent 72%)'
            : 'radial-gradient(circle, rgba(139, 92, 246, 0.18) 0%, rgba(251, 191, 36, 0.07) 44%, transparent 72%)',
        }}
      />

      {/* Floating Decorative 8-bit Pixel Clusters */}
      <div className="hidden md:block absolute top-28 left-[8%] w-3 h-3 bg-sky-400/35 dark:bg-cyan-400/40 shadow-[12px_12px_0_0_rgba(244,114,182,0.35)] animate-float-slow" />
      <div className="hidden md:block absolute top-64 right-[9%] w-2.5 h-2.5 bg-pink-400/35 dark:bg-pink-400/40 shadow-[-10px_14px_0_0_rgba(56,189,248,0.35)] animate-pulse-glow" />
      <div className="hidden md:block absolute bottom-24 left-[12%] w-2 h-2 bg-emerald-400/40 shadow-[8px_-8px_0_0_rgba(251,191,36,0.35)]" />

      {/* Subtle Scanline Overlay when in Terminal Mode */}
      {isTerminal && (
        <div className="absolute inset-0 crt-scanlines opacity-55" />
      )}
    </div>
  );
};
