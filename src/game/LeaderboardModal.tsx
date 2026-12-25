/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  clearLeaderboard,
  FUNNY_RANK_TIERS,
  getFunnyRankTitle,
  getLeaderboard,
  getSavedPlayerName,
  savePlayerName,
} from './leaderboard';
import { LeaderboardEntry, MAPS } from './types';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentScore?: number;
  onPlayerNameChange?: (name: string) => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  onClose,
  currentScore = 0,
  onPlayerNameChange,
}) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [playerName, setPlayerName] = useState<string>(getSavedPlayerName());
  const [confirmClear, setConfirmClear] = useState(false);

  // Rank Titles Top Drawdown & Drag-Up Overlay Drawer State
  const [isRanksDrawerOpen, setIsRanksDrawerOpen] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const dragStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEntries(getLeaderboard());
      setPlayerName(getSavedPlayerName());
      setConfirmClear(false);
      setIsRanksDrawerOpen(false);
      setDragOffsetY(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const topScore = Math.max(currentScore, entries[0]?.score ?? 0);
  const topRank = getFunnyRankTitle(topScore);

  const handleSaveName = () => {
    const saved = savePlayerName(playerName);
    setPlayerName(saved);
    onPlayerNameChange?.(saved);
  };

  const getMapLabel = (mapId: LeaderboardEntry['mapId']) => {
    const m = MAPS.find((item) => item.id === mapId);
    return m ? `${m.emoji} ${m.shortTitle}` : '🏙️ City';
  };

  const formatMedal = (idx: number) => {
    if (idx === 0) return '🥇';
    if (idx === 1) return '🥈';
    if (idx === 2) return '🥉';
    return `#${idx + 1}`;
  };

  // Smooth touch/pointer Drag-Up gesture handlers on Drawdown Drawer
  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    setDragOffsetY(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = e.clientY - dragStartYRef.current;
    // Allow upward drag (negative Y) up to drawer close
    if (deltaY < 0) {
      setDragOffsetY(deltaY);
    } else {
      setDragOffsetY(0);
    }
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = e.clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (deltaY < -35 || Math.abs(deltaY) < 6) {
      // Dragged up OR tapped handle cleanly -> close drawer back up
      setIsRanksDrawerOpen(false);
    }
    setDragOffsetY(0);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-4 sm:p-5 text-[#1a1423]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#1a1423] pb-2.5 mb-2.5 shrink-0">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-extrabold text-[#ff3b30] tracking-tight">
              🏆 Mohalla High Score Leaderboard
            </h2>
            <p className="text-[11px] font-semibold text-[#5c4d7d] mt-0.5">
              Rank Title par tap karein sabhi funny ranks dekhne ke liye!
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl border-2 border-[#1a1423] bg-[#ffd166] font-extrabold text-sm hover:bg-[#ffbe0b] cursor-pointer shrink-0"
            aria-label="Close leaderboard"
          >
            ✕
          </button>
        </div>

        {/* Clickable Rank Title Trigger + Player Nickname Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border-2 border-[#1a1423] rounded-2xl p-2.5 mb-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setDragOffsetY(0);
              setIsRanksDrawerOpen((prev) => !prev);
            }}
            className="min-w-0 text-left group cursor-pointer rounded-xl px-2 py-1 -mx-1 hover:bg-[#ffd166]/35 transition-colors"
            title="Click to drawdown all Funny Rank Titles"
          >
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#b5173e]">
              <span>Highest Rank Unlocked</span>
              <span className="px-1.5 py-0.5 rounded bg-[#ffd166] border border-[#1a1423]/40 text-[#1a1423] text-[9px]">
                🎭 {isRanksDrawerOpen ? 'Band Karein ▲' : 'Ranks Dekhein ▼'}
              </span>
            </div>
            <div className="text-sm sm:text-base font-extrabold text-[#1a1423] truncate mt-0.5">
              {topRank}
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <input
              type="text"
              maxLength={18}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              onBlur={handleSaveName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveName();
              }}
              placeholder="Apna naam likho..."
              className="w-32 sm:w-36 px-2.5 py-1.5 rounded-xl border-2 border-[#1a1423] bg-[#fff8e7] text-xs font-bold text-[#1a1423] focus:outline-none focus:ring-2 focus:ring-[#ff9f1c]"
            />
            <button
              onClick={handleSaveName}
              className="px-3 py-1.5 rounded-xl border-2 border-[#1a1423] bg-[#06d6a0] text-[#1a1423] text-xs font-extrabold cursor-pointer hover:brightness-105"
            >
              Save
            </button>
          </div>
        </div>

        {/* Main Content Area: Leaderboard List Immediately Visible + Overlay Drawdown Drawer */}
        <div className="relative flex-1 min-h-[220px] overflow-hidden flex flex-col">
          {/* Leaderboard Entries List (Always Primary Screen First!) */}
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {entries.length === 0 ? (
              <div className="py-10 text-center bg-white border-2 border-dashed border-[#1a1423]/40 rounded-2xl px-4">
                <div className="text-3xl mb-1">🩴</div>
                <div className="font-extrabold text-sm text-[#1a1423]">
                  Abhi koi score record nahi hua!
                </div>
                <div className="text-xs font-semibold text-[#5c4d7d] mt-1">
                  Ek round khelo — match khatam hote hi aapka score aur funny rank title yahan save ho jayega!
                </div>
              </div>
            ) : (
              entries.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl border-2 border-[#1a1423] ${
                    idx === 0 ? 'bg-[#ffd166]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 text-center font-extrabold text-sm shrink-0">
                      {formatMedal(idx)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-xs sm:text-sm text-[#1a1423] truncate">
                        {entry.playerName}
                      </div>
                      <div className="text-[11px] font-bold text-[#b5173e] truncate">
                        {entry.rankTitle}
                      </div>
                      <div className="text-[10px] font-semibold text-[#5c4d7d] truncate">
                        {getMapLabel(entry.mapId)} · Lvl {entry.level}/5 · {entry.hits} hits
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-extrabold text-base sm:text-lg text-[#1a1423] tabular-nums">
                      {entry.score.toLocaleString()}
                    </div>
                    <div className="text-[10px] font-bold text-[#5c4d7d]">POINTS</div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Click Backdrop to Close Drawdown Drawer */}
          {isRanksDrawerOpen && (
            <div
              onClick={() => {
                setIsRanksDrawerOpen(false);
                setDragOffsetY(0);
              }}
              className="absolute inset-0 z-10 bg-black/45 rounded-2xl transition-opacity"
            />
          )}

          {/* Top Drawdown & Drag-Up Funny Rank Titles Drawer (Drops over Leaderboard!) */}
          <div
            style={{
              transform: isRanksDrawerOpen
                ? `translateY(${dragOffsetY}px)`
                : 'translateY(-110%)',
            }}
            className={`absolute inset-x-0 top-0 z-20 max-h-[92%] flex flex-col bg-[#fff8e7] border-3 border-[#1a1423] rounded-2xl shadow-[0_10px_25px_rgba(0,0,0,0.45)] overflow-hidden ${
              dragStartYRef.current !== null ? '' : 'transition-transform duration-300 ease-out'
            } ${isRanksDrawerOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
          >
            <div className="px-3 py-2 bg-[#ffd166] border-b-2 border-[#1a1423] flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#1a1423]">
                🎭 Funny Rank Titles ({FUNNY_RANK_TIERS.length} Tiers)
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsRanksDrawerOpen(false);
                  setDragOffsetY(0);
                }}
                className="px-2 py-0.5 rounded-lg bg-white border border-[#1a1423] text-[10px] font-extrabold cursor-pointer"
              >
                ✕ Close
              </button>
            </div>

            <div className="p-2.5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {FUNNY_RANK_TIERS.map((tier) => {
                const unlocked = topScore >= tier.minScore;
                return (
                  <div
                    key={tier.title}
                    className={`p-2 rounded-xl border-2 text-left ${
                      unlocked
                        ? 'bg-[#ffd166]/45 border-[#1a1423] text-[#1a1423]'
                        : 'bg-white border-[#1a1423]/25 text-[#5c4d7d]'
                    }`}
                  >
                    <div className="font-extrabold text-xs">
                      {unlocked ? '✅ ' : '🔒 '}
                      {tier.title}
                    </div>
                    <div className="text-[10px] font-semibold mt-0.5">
                      {tier.minScore.toLocaleString()}+ pts · {tier.tagline}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Drag-Up Handle Bar */}
            <div
              onPointerDown={onHandlePointerDown}
              onPointerMove={onHandlePointerMove}
              onPointerUp={onHandlePointerUp}
              onPointerCancel={onHandlePointerUp}
              className="py-2 px-3 bg-[#1a1423] text-[#ffd166] flex flex-col items-center justify-center gap-1 cursor-ns-resize touch-none select-none shrink-0"
              title="Upar drag karein ya tap karein band karne ke liye"
            >
              <div className="w-12 h-1 rounded-full bg-[#ffd166]/80" />
              <div className="text-[10px] font-extrabold tracking-wide uppercase">
                ▲ Drag Up / Tap Band Karne Ke Liye
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t-2 border-[#1a1423] shrink-0">
          {entries.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setEntries(clearLeaderboard());
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#ff3b30] text-white border-2 border-[#1a1423] text-xs font-extrabold cursor-pointer"
                >
                  Confirm Reset
                </button>
                <button
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-white border-2 border-[#1a1423] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmClear(true)}
                className="px-3 py-1.5 rounded-xl bg-red-50 text-red-700 border-2 border-red-300 text-xs font-extrabold hover:bg-red-100 cursor-pointer"
              >
                Clear Board
              </button>
            )
          ) : (
            <span className="text-xs font-semibold text-[#5c4d7d]">Personal Save Active</span>
          )}

          <button
            onClick={onClose}
            className="px-6 py-2 bg-[#ffd166] text-[#1a1423] border-2 border-[#1a1423] rounded-xl font-extrabold text-sm shadow-[0_3px_0_#1a1423] hover:bg-[#ffbe0b] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
