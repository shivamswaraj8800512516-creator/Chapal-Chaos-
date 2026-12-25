/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Facade bridging existing GameWorld/App imports cleanly onto the new
 * platformAdapter + versioned account-scoped saveSystem.
 */

import {
  getPlatformStatus,
  initPlatformAdapter,
  notifyPlatformGameplay,
  notifyPlatformHappyTime,
  PlatformStatus,
  PlatformUser,
  promptPlatformSignIn,
  subscribePlatformStatus,
} from './platformAdapter';
import {
  activatePlayerSession,
  getActiveSave,
  getSyncStatus,
  PlayerSaveData,
  saveSelectedLevelInSave,
  SyncStatus,
  unlockMapLevelInSave,
  UnlockedLevelsMap,
} from './saveSystem';
import { GameMode } from './types';

export type CrazyGamesUser = PlatformUser;
export type { UnlockedLevelsMap, SyncStatus, PlayerSaveData };

export interface CrazyGamesProfileStatus {
  sdkActive: boolean;
  accountAvailable: boolean;
  cgUser: CrazyGamesUser | null;
  platform: PlatformStatus['platform'];
  syncStatus: SyncStatus;
}

export type PlayerCloudProfile = {
  unlockedLevels: UnlockedLevelsMap;
  clearedMaps: Partial<Record<GameMode, boolean>>;
  bestScore: number;
  selectedLevels?: Partial<Record<GameMode, number>>;
};

export function loadPlayerCloudProfile(): PlayerCloudProfile {
  const s = getActiveSave();
  return {
    unlockedLevels: { ...s.unlockedLevels },
    clearedMaps: { ...s.clearedMaps },
    bestScore: s.bestScore,
    selectedLevels: { ...s.selectedLevels },
  };
}

export function unlockMapLevelProgress(mapId: GameMode, clearedLevel: number): PlayerCloudProfile {
  const s = unlockMapLevelInSave(mapId, clearedLevel);
  return {
    unlockedLevels: { ...s.unlockedLevels },
    clearedMaps: { ...s.clearedMaps },
    bestScore: s.bestScore,
    selectedLevels: { ...s.selectedLevels },
  };
}

export function saveSelectedLevelForMap(mapId: GameMode, level: number): void {
  saveSelectedLevelInSave(mapId, level);
}

/** Compatibility wrappers for legacy reads/writes (now scoped to active save). */
export function readProfileStorage(key: string): string | null {
  if (key === 'chappal_best_score') return String(getActiveSave().bestScore);
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeProfileStorage(key: string, value: string): void {
  if (key === 'chappal_best_score') return; // Handled safely by saveSystem per account!
  try {
    localStorage.setItem(key, value);
  } catch {}
}

let unsubAuth: (() => void) | null = null;

export async function initCrazyGamesSDK(
  onUserChange?: (status: CrazyGamesProfileStatus) => void
): Promise<CrazyGamesProfileStatus> {
  if (unsubAuth) {
    unsubAuth();
    unsubAuth = null;
  }

  let prevUser: PlatformUser | null = getPlatformStatus().user;
  if (onUserChange) {
    unsubAuth = subscribePlatformStatus((ps) => {
      const wasGuest = !prevUser;
      const nowLoggedIn = Boolean(ps.user);
      prevUser = ps.user;
      activatePlayerSession(ps.platform, ps.user, {
        isUserLoginFromGuest: wasGuest && nowLoggedIn,
      });
      onUserChange({
        sdkActive: ps.sdkActive,
        accountAvailable: ps.accountAvailable,
        cgUser: ps.user,
        platform: ps.platform,
        syncStatus: getSyncStatus(),
      });
    });
  }

  const ps = await initPlatformAdapter();
  const hadGuestProgressBeforeLogin = !prevUser && Boolean(ps.user);
  prevUser = ps.user;
  activatePlayerSession(ps.platform, ps.user, {
    isUserLoginFromGuest: hadGuestProgressBeforeLogin,
  });

  return {
    sdkActive: ps.sdkActive,
    accountAvailable: ps.accountAvailable,
    cgUser: ps.user,
    platform: ps.platform,
    syncStatus: getSyncStatus(),
  };
}

export async function requestCrazyGamesSignIn(): Promise<CrazyGamesUser | null> {
  return promptPlatformSignIn();
}

export function notifyCrazyGamesGameplay(active: boolean): void {
  notifyPlatformGameplay(active);
}

export function notifyCrazyGamesHappyTime(): void {
  notifyPlatformHappyTime();
}
