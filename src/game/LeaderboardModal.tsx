/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (isOpen) {
      setEntries(getLeaderboard());
      setPlayerName(getSavedPlayerName());
      setConfirmClear(false);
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75">
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-4 sm:p-6 text-[#1a1423]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#1a1423] pb-3 mb-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#ff3b30] tracking-tight">
              🏆 Mohalla High Score Leaderboard
            </h2>
            <p className="text-xs font-semibold text-[#5c4d7d] mt-0.5">
              Saved locally in your browser · Score badhao, funny Desi Rank unlock karo!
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

        {/* Player Nickname & Current Rank Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white border-2 border-[#1a1423] rounded-2xl p-3 mb-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5c4d7d]">
              Highest Rank Unlocked
            </div>
            <div className="text-sm sm:text-base font-extrabold text-[#1a1423] truncate">
              {topRank}
            </div>
          </div>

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
              className="w-36 sm:w-40 px-2.5 py-1.5 rounded-xl border-2 border-[#1a1423] bg-[#fff8e7] text-xs font-bold text-[#1a1423] focus:outline-none focus:ring-2 focus:ring-[#ff9f1c]"
            />
            <button
              onClick={handleSaveName}
              className="px-3 py-1.5 rounded-xl border-2 border-[#1a1423] bg-[#06d6a0] text-[#1a1423] text-xs font-extrabold cursor-pointer hover:brightness-105"
            >
              Save Name
            </button>
          </div>
        </div>

        {/* Leaderboard Entries */}
        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-[180px]">
          {entries.length === 0 ? (
            <div className="py-10 text-center bg-white border-2 border-dashed border-[#1a1423]/40 rounded-2xl px-4">
              <div className="text-3xl mb-1">🩴</div>
              <div className="font-extrabold text-sm text-[#1a1423]">Abhi koi score record nahi hua!</div>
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
                    <div className="text-[10px] font-semibold text-[#5c4d7d]">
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

        {/* Funny Rank Titles Guide */}
        <details className="mt-3 pt-2.5 border-t-2 border-[#1a1423]/20 text-left">
          <summary className="text-xs font-extrabold text-[#5c4d7d] cursor-pointer hover:text-[#1a1423]">
            🎭 Saare Funny Rank Titles Dekho ({FUNNY_RANK_TIERS.length} Tiers)
          </summary>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2 max-h-36 overflow-y-auto pr-1">
            {FUNNY_RANK_TIERS.map((tier) => (
              <div
                key={tier.title}
                className="p-2 rounded-xl bg-white border border-[#1a1423]/30 text-[11px]"
              >
                <div className="font-extrabold text-[#1a1423]">{tier.title}</div>
                <div className="text-[10px] text-[#5c4d7d] font-semibold">
                  {tier.minScore.toLocaleString()}+ pts · {tier.tagline}
                </div>
              </div>
            ))}
          </div>
        </details>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t-2 border-[#1a1423]">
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
            <span className="text-xs font-semibold text-[#5c4d7d]">Local Storage Ready</span>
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
