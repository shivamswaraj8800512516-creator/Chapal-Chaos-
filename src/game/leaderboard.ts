/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getDailyModifier, getExclusiveDailyDesiTitle } from './dailyModifier';
import {
  clearPersonalLeaderboard,
  getActiveSave,
  recordRunProgress,
  savePlayerDisplayName,
} from './saveSystem';
import { GameStats, LeaderboardEntry } from './types';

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
  return getActiveSave().playerName || 'Chappal Hero';
}

export function savePlayerName(name: string): string {
  return savePlayerDisplayName(name);
}

export function getLeaderboard(): LeaderboardEntry[] {
  return [...getActiveSave().leaderboard];
}

export function recordLeaderboardScore(
  stats: GameStats,
  playerName?: string,
  maxComboInRun: number = 0
): LeaderboardEntry[] {
  const name = playerName ? savePlayerDisplayName(playerName) : getSavedPlayerName();
  const dailyMod = stats.isDailyMode ? getDailyModifier() : null;
  const rankTitle = dailyMod
    ? getExclusiveDailyDesiTitle(stats.score, dailyMod)
    : getFunnyRankTitle(stats.score);

  const entry: LeaderboardEntry | null =
    stats.score > 0
      ? {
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
        }
      : null;

  const updatedSave = recordRunProgress(stats, maxComboInRun, entry);
  return [...updatedSave.leaderboard];
}

export function clearLeaderboard(): LeaderboardEntry[] {
  return clearPersonalLeaderboard();
}
