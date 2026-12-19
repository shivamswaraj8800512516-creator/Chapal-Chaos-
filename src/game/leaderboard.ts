/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getDailyModifier, getExclusiveDailyDesiTitle } from './dailyModifier';
import { GameMode, GameStats, LeaderboardEntry } from './types';

const LEADERBOARD_KEY = 'chappal_leaderboard_v1';
const PLAYER_NAME_KEY = 'chappal_player_name_v1';
const LEGACY_BEST_KEY = 'chappal_best_score';
const MAX_ENTRIES = 20;

export interface FunnyRankTier {
  minScore: number;
  title: string;
  tagline: string;
}

export const FUNNY_RANK_TIERS: FunnyRankTier[] = [
  { minScore: 100000, title: '👑 CHAPPAL CHAKRAVARTI MAHARAJ', tagline: 'Poore Bharat ke mohallon mein khauf!' },
  { minScore: 50000, title: '🔥 ASLI GALI KA DON', tagline: 'Bheed dekh ke khud chappal chhupa leti hai!' },
  { minScore: 20000, title: '🚀 ISRO CHAPPAL COMMANDER', tagline: 'Chappal seedha orbit mein launch hoti hai!' },
  { minScore: 8000, title: '⚡ SYSTUMMM HANG KARNE WALA', tagline: 'Bijli gul ho ya aandhi, chappal non-stop!' },
  { minScore: 3500, title: '🩴 PRO HAWAI CHAPPAL SNIPER', tagline: 'Sharma ji ka chashma 500m door se toot-ta hai!' },
  { minScore: 1500, title: '🥟 GOLDEN SAMOSA CHOR', tagline: 'Chappal kam, samosa aur jalebi pe zyada dhyan!' },
  { minScore: 500, title: '💥 SHARMA JI KA TOOFANI BETA', tagline: 'Thoda aur udo, mohalla abhi garam ho raha hai!' },
  { minScore: 0, title: '🏃 CHAPPAL KHA KE BHAGNE WALA', tagline: 'Abhi toh shuruat hai bhai, jhuk ke mat girna!' },
];

export function getFunnyRankTitle(score: number): string {
  for (const tier of FUNNY_RANK_TIERS) {
    if (score >= tier.minScore) return tier.title;
  }
  return FUNNY_RANK_TIERS[FUNNY_RANK_TIERS.length - 1].title;
}

export function getSavedPlayerName(): string {
  try {
    const saved = localStorage.getItem(PLAYER_NAME_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 18);
  } catch {}
  return 'Chappal Hero';
}

export function savePlayerName(name: string): string {
  const cleaned = name.trim().slice(0, 18) || 'Chappal Hero';
  try {
    localStorage.setItem(PLAYER_NAME_KEY, cleaned);
  } catch {}
  return cleaned;
}

export function getLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((e) => e && typeof e.score === 'number')
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_ENTRIES);
      }
    }

    // Migrate legacy best score on first load if present
    const legacyBest = parseInt(localStorage.getItem(LEGACY_BEST_KEY) || '0', 10);
    if (legacyBest > 0) {
      const seeded: LeaderboardEntry[] = [
        {
          id: `legacy-${Date.now()}`,
          playerName: getSavedPlayerName(),
          score: legacyBest,
          hits: Math.max(10, Math.round(legacyBest / 120)),
          mapId: 'city' as GameMode,
          level: 1,
          mobEscapes: 0,
          rankTitle: getFunnyRankTitle(legacyBest),
          createdAt: Date.now(),
        },
      ];
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(seeded));
      return seeded;
    }
  } catch {}
  return [];
}

export function recordLeaderboardScore(stats: GameStats, playerName?: string): LeaderboardEntry[] {
  if (stats.score <= 0) return getLeaderboard();

  const name = savePlayerName(playerName || getSavedPlayerName());
  const current = getLeaderboard();

  const dailyMod = stats.isDailyMode ? getDailyModifier() : null;
  const rankTitle = dailyMod
    ? getExclusiveDailyDesiTitle(stats.score, dailyMod)
    : getFunnyRankTitle(stats.score);

  const entry: LeaderboardEntry = {
    id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    playerName: name,
    score: Math.round(stats.score),
    hits: stats.hits,
    mapId: stats.mapId,
    level: stats.level,
    mobEscapes: stats.mobEscapes,
    rankTitle,
    isDaily: stats.isDailyMode || undefined,
    dailyModifierTitle: stats.isDailyMode ? stats.dailyModifierTitle || dailyMod?.title : undefined,
    dailyMultiplier: stats.isDailyMode ? stats.dailyMultiplier : undefined,
    createdAt: Date.now(),
  };

  const updated = [...current, entry]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ENTRIES);

  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(updated));
    const topScore = updated[0]?.score ?? 0;
    const prevBest = parseInt(localStorage.getItem(LEGACY_BEST_KEY) || '0', 10) || 0;
    if (topScore > prevBest) {
      localStorage.setItem(LEGACY_BEST_KEY, String(topScore));
    }
  } catch {}

  return updated;
}

export function clearLeaderboard(): LeaderboardEntry[] {
  try {
    localStorage.removeItem(LEADERBOARD_KEY);
  } catch {}
  return [];
}
