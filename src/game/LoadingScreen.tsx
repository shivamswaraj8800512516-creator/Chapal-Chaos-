/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { GameMode, MAPS } from './types';

interface LoadingScreenProps {
  active: boolean;
  progress: number;
  label: string;
  mapId: GameMode;
}

const TIPS = [
  'Tip: Joystick chhodne par woh usi direction me seedha ho jata hai!',
  'Tip: Gaon ke talab me mor, machhliya aur chalti ship dekho!',
  'Tip: Rocket aur Triple Chappal se bada combo banta hai!',
  'Tip: Blue zone ke andar raho, bahar jaane se health ghatti hai!',
  'Tip: Pedon ke paas se tezi se guzro — asli hawa aur physics dekho!',
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  active,
  progress,
  label,
  mapId,
}) => {
  const [closing, setClosing] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    if (active) {
      setClosing(false);
      setTipIndex(Math.floor(Math.random() * TIPS.length));
      return;
    }
    setClosing(true);
    const timer = window.setTimeout(() => setClosing(false), 320);
    return () => window.clearTimeout(timer);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      setTipIndex((prev) => (prev + 1) % TIPS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, [active]);

  if (!active && !closing) return null;

  const pct = Math.max(0, Math.min(100, Math.round(progress)));
  const mapInfo = MAPS.find((m) => m.id === mapId) || MAPS[0];

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-5 select-none transition-opacity duration-300 ${
        active ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 24%, #25406b 0%, #14223d 52%, #0b1323 100%)',
      }}
      role="status"
      aria-live="polite"
      aria-label="Game loading"
    >
      {/* Subtle warm radial glow behind emblem */}
      <div
        className="absolute w-72 h-72 rounded-full opacity-25 pointer-events-none"
        style={{ background: 'radial-gradient(circle, #ffd166 0%, #f97316 48%, transparent 72%)' }}
      />

      <div className="relative w-full max-w-sm bg-[#fff8e7] text-[#1a1423] border-4 border-[#1a1423] rounded-3xl px-6 py-7 shadow-[0_12px_0_#1a1423] text-center">
        {/* Animated Chappal Badge */}
        <div className="mx-auto mb-3 w-16 h-16 rounded-2xl bg-gradient-to-br from-[#ffd166] via-[#fb923c] to-[#ef4444] border-[3px] border-[#1a1423] shadow-[0_4px_0_#1a1423] flex items-center justify-center animate-bounce">
          <span className="text-3xl leading-none" aria-hidden="true">
            🩴
          </span>
        </div>

        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1a1423] leading-tight">
          CHAPPAL <span className="text-[#ef4444]">CHAOS</span> 3D
        </h2>

        {/* Current Map Pill */}
        <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1a1423] text-[#ffd166] text-xs font-extrabold tracking-wide uppercase">
          <span aria-hidden="true">{mapInfo.emoji}</span>
          <span>{mapInfo.title}</span>
        </div>

        {/* Real Progress Bar */}
        <div className="mt-5 text-left">
          <div className="flex items-center justify-between text-xs font-extrabold text-[#473862] mb-1.5">
            <span className="truncate pr-2">{label}</span>
            <span className="tabular-nums text-[#1a1423]">{pct}%</span>
          </div>
          <div className="w-full h-4 rounded-full bg-[#e5dcc5] border-[3px] border-[#1a1423] overflow-hidden p-[2px]">
            <div
              className="h-full rounded-full transition-all duration-200 ease-out"
              style={{
                width: `${Math.max(4, pct)}%`,
                background:
                  'linear-gradient(90deg, #06d6a0 0%, #ffd166 55%, #f97316 100%)',
              }}
            />
          </div>
        </div>

        {/* Rotating Playful Tip */}
        <p className="mt-4 text-xs font-bold text-[#5c4d7d] min-h-[2rem] flex items-center justify-center leading-snug">
          {TIPS[tipIndex]}
        </p>
      </div>
    </div>
  );
};
