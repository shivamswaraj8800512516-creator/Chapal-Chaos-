/**
 * Versioned, Account-Scoped Personal Save System (Schema v2)
 * - Strict isolation between Guest Mode, Account A, Account B, and platforms
 * - Removes legacy/demo preview score contamination (never seeds 171725 into new accounts)
 * - Safe Guest -> Account merge on login (never copies Account A into Account B!)
 * - Backup snapshot + safe JSON corruption recovery + offline cloud sync queue
 * - Saves personal high score, best combo, totals, unlocked maps/levels, achievements,
 *   per-account leaderboard, player display name, and game settings.
 * - Zero passwords, tokens, or auth secrets stored anywhere.
 */

import {
  getPlatformStatus,
  platformDataGet,
  platformDataRemove,
  platformDataSet,
  PlatformId,
  PlatformUser,
} from './platformAdapter';
import { GameMode, GameStats, LeaderboardEntry, MAPS } from './types';

export const SAVE_SCHEMA_VERSION = 2;
const MIGRATION_FLAG_KEY = 'chappal_save_migration_v2_done';
const LEGACY_PROFILE_KEY = 'chappal_cg_profile_v1';
const LEGACY_BEST_KEY = 'chappal_best_score';
const LEGACY_LB_KEY = 'chappal_leaderboard_v1';
const LEGACY_NAME_KEY = 'chappal_player_name_v1';
const BLOCKED_LEGACY_PREVIEW_SCORE = 171725;
const MAX_LB_ENTRIES = 20;

export type UnlockedLevelsMap = Record<GameMode, number>;
export type SyncStatus = 'synced' | 'guest_local' | 'offline_queued' | 'sync_error' | 'syncing';

export interface PlayerSettings {
  graphicsQuality?: 'low' | 'medium' | 'high';
  memeEnabled: boolean;
  voiceEnabled: boolean;
}

export interface AchievementDef {
  id: string;
  title: string;
  icon: string;
}

export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  { id: 'first_hit', title: 'Pehli Chappal', icon: '🩴' },
  { id: 'combo_5', title: 'Combo King (5x)', icon: '🔥' },
  { id: 'score_5k', title: 'Mohalla Star (5k)', icon: '⭐' },
  { id: 'score_25k', title: 'Chappal Don (25k)', icon: '👑' },
  { id: 'mob_escape', title: 'Chhu Mantar', icon: '🚀' },
  { id: 'map_clear', title: 'Map Champion', icon: '🏆' },
  { id: 'all_maps', title: 'Bharat Vijeta', icon: '🌍' },
];

export interface PlayerSaveData {
  schemaVersion: number;
  ownerKey: string; // 'guest' or 'cg:<id>'
  platform: PlatformId;
  playerName: string;
  bestScore: number;
  bestCombo: number;
  totalScore: number;
  totalHits: number;
  totalMatches: number;
  mobEscapes: number;
  crashes: number;
  unlockedLevels: UnlockedLevelsMap;
  clearedMaps: Partial<Record<GameMode, boolean>>;
  selectedLevels: Partial<Record<GameMode, number>>;
  achievements: string[];
  leaderboard: LeaderboardEntry[];
  settings: PlayerSettings;
  updatedAt: number;
  dirtyCloud?: boolean;
}

export function defaultUnlockedLevels(): UnlockedLevelsMap {
  return {
    city: 1,
    village: 1,
    rainy: 1,
    night: 1,
    mela: 1,
  };
}

export function createFreshSave(platform: PlatformId, ownerKey: string, playerName?: string): PlayerSaveData {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    ownerKey,
    platform,
    playerName: (playerName || 'Chappal Hero').trim().slice(0, 24) || 'Chappal Hero',
    bestScore: 0,
    bestCombo: 0,
    totalScore: 0,
    totalHits: 0,
    totalMatches: 0,
    mobEscapes: 0,
    crashes: 0,
    unlockedLevels: defaultUnlockedLevels(),
    clearedMaps: {},
    selectedLevels: {},
    achievements: [],
    leaderboard: [],
    settings: {
      memeEnabled: true,
      voiceEnabled: true,
    },
    updatedAt: 0,
    dirtyCloud: false,
  };
}

function safeLocalGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeLocalRemove(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {}
}

function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

function safeNum(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : fallback;
}

function normalizeLeaderboard(raw: unknown): LeaderboardEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LeaderboardEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<LeaderboardEntry>;
    if (typeof e.score !== 'number' || !Number.isFinite(e.score) || e.score <= 0) continue;
    const id = typeof e.id === 'string' && e.id ? e.id : `r-${e.score}-${e.createdAt || 0}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const validMap = MAPS.some((m) => m.id === e.mapId) ? (e.mapId as GameMode) : 'city';
    out.push({
      id,
      playerName: typeof e.playerName === 'string' && e.playerName.trim() ? e.playerName.trim().slice(0, 24) : 'Chappal Hero',
      score: Math.floor(e.score),
      hits: safeNum(e.hits),
      mapId: validMap,
      level: Math.max(1, Math.min(5, safeNum(e.level, 1))),
      mobEscapes: safeNum(e.mobEscapes),
      rankTitle: typeof e.rankTitle === 'string' ? e.rankTitle.slice(0, 64) : 'Chappal Hero',
      isDaily: e.isDaily ? true : undefined,
      dailyModifierTitle: typeof e.dailyModifierTitle === 'string' ? e.dailyModifierTitle.slice(0, 48) : undefined,
      dailyMultiplier: typeof e.dailyMultiplier === 'number' && Number.isFinite(e.dailyMultiplier) ? e.dailyMultiplier : undefined,
      createdAt: safeNum(e.createdAt),
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, MAX_LB_ENTRIES);
}

export function sanitizeSaveData(
  raw: unknown,
  platform: PlatformId,
  expectedOwnerKey: string,
  fallbackName?: string
): PlayerSaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PlayerSaveData>;

  // Hard guard against cross-account bleed: reject saves tagged for a different owner!
  if (typeof r.ownerKey === 'string' && r.ownerKey && r.ownerKey !== expectedOwnerKey) {
    return null;
  }

  const fresh = createFreshSave(platform, expectedOwnerKey, fallbackName);
  if (typeof r.playerName === 'string' && r.playerName.trim()) {
    fresh.playerName = r.playerName.trim().slice(0, 24);
  }
  fresh.bestScore = safeNum(r.bestScore);
  fresh.bestCombo = safeNum(r.bestCombo);
  fresh.totalScore = safeNum(r.totalScore);
  fresh.totalHits = safeNum(r.totalHits);
  fresh.totalMatches = safeNum(r.totalMatches);
  fresh.mobEscapes = safeNum(r.mobEscapes);
  fresh.crashes = safeNum(r.crashes);

  if (r.unlockedLevels && typeof r.unlockedLevels === 'object') {
    MAPS.forEach((m) => {
      const v = r.unlockedLevels?.[m.id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        fresh.unlockedLevels[m.id] = Math.max(1, Math.min(5, Math.floor(v)));
      }
    });
  }
  if (r.clearedMaps && typeof r.clearedMaps === 'object') {
    MAPS.forEach((m) => {
      if (r.clearedMaps?.[m.id]) fresh.clearedMaps[m.id] = true;
    });
  }
  if (r.selectedLevels && typeof r.selectedLevels === 'object') {
    MAPS.forEach((m) => {
      const v = r.selectedLevels?.[m.id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        fresh.selectedLevels[m.id] = Math.max(1, Math.min(fresh.unlockedLevels[m.id], Math.floor(v)));
      }
    });
  }
  if (Array.isArray(r.achievements)) {
    const validIds = new Set(ACHIEVEMENT_DEFS.map((a) => a.id));
    fresh.achievements = Array.from(new Set(r.achievements.filter((id) => typeof id === 'string' && validIds.has(id))));
  }
  fresh.leaderboard = normalizeLeaderboard(r.leaderboard);

  if (r.settings && typeof r.settings === 'object') {
    const q = r.settings.graphicsQuality;
    if (q === 'low' || q === 'medium' || q === 'high') {
      fresh.settings.graphicsQuality = q;
    }
    if (typeof r.settings.memeEnabled === 'boolean') fresh.settings.memeEnabled = r.settings.memeEnabled;
    if (typeof r.settings.voiceEnabled === 'boolean') fresh.settings.voiceEnabled = r.settings.voiceEnabled;
  }

  fresh.updatedAt = safeNum(r.updatedAt);
  fresh.dirtyCloud = Boolean(r.dirtyCloud);
  return fresh;
}

export function hasMeaningfulProgress(save: PlayerSaveData): boolean {
  if (save.bestScore > 0 || save.totalHits > 0 || save.totalMatches > 0 || save.bestCombo > 0) return true;
  if (save.achievements.length > 0 || save.leaderboard.length > 0) return true;
  return MAPS.some((m) => save.unlockedLevels[m.id] > 1 || Boolean(save.clearedMaps[m.id]));
}

/** Merge two saves belonging to the SAME player (e.g., same account across 2 devices, or guest -> new login). */
export function mergeSamePlayerSaves(primary: PlayerSaveData, secondary: PlayerSaveData): PlayerSaveData {
  const newer = primary.updatedAt >= secondary.updatedAt ? primary : secondary;
  const mergedUnlocked = defaultUnlockedLevels();
  const mergedCleared: Partial<Record<GameMode, boolean>> = {};
  const mergedSelected: Partial<Record<GameMode, number>> = {};

  MAPS.forEach((m) => {
    mergedUnlocked[m.id] = Math.max(primary.unlockedLevels[m.id], secondary.unlockedLevels[m.id]);
    if (primary.clearedMaps[m.id] || secondary.clearedMaps[m.id]) {
      mergedCleared[m.id] = true;
    }
    const sel = newer.selectedLevels[m.id] ?? primary.selectedLevels[m.id] ?? secondary.selectedLevels[m.id];
    if (typeof sel === 'number') {
      mergedSelected[m.id] = Math.max(1, Math.min(mergedUnlocked[m.id], sel));
    }
  });

  const mergedLb = normalizeLeaderboard([...primary.leaderboard, ...secondary.leaderboard]);
  const topLb = mergedLb[0]?.score ?? 0;

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    ownerKey: primary.ownerKey,
    platform: primary.platform,
    playerName: primary.playerName !== 'Chappal Hero' ? primary.playerName : secondary.playerName,
    bestScore: Math.max(primary.bestScore, secondary.bestScore, topLb),
    bestCombo: Math.max(primary.bestCombo, secondary.bestCombo),
    totalScore: Math.max(primary.totalScore, secondary.totalScore),
    totalHits: Math.max(primary.totalHits, secondary.totalHits),
    totalMatches: Math.max(primary.totalMatches, secondary.totalMatches),
    mobEscapes: Math.max(primary.mobEscapes, secondary.mobEscapes),
    crashes: Math.max(primary.crashes, secondary.crashes),
    unlockedLevels: mergedUnlocked,
    clearedMaps: mergedCleared,
    selectedLevels: mergedSelected,
    achievements: Array.from(new Set([...primary.achievements, ...secondary.achievements])),
    leaderboard: mergedLb,
    settings: { ...secondary.settings, ...newer.settings },
    updatedAt: Math.max(primary.updatedAt, secondary.updatedAt),
    dirtyCloud: Boolean(primary.dirtyCloud || secondary.dirtyCloud),
  };
}

function getLocalKeys(platform: PlatformId, ownerKey: string): { main: string; backup: string } {
  const safeOwner = ownerKey === 'guest' ? 'guest' : `user:${ownerKey}`;
  const main = `chappal_save_v2:${platform}:${safeOwner}`;
  return { main, backup: `${main}:bak` };
}

function getCloudKey(ownerKey: string): string {
  return ownerKey === 'guest' ? 'chappal_save_v2:guest' : `chappal_save_v2:user:${ownerKey}`;
}

function parseSaveString(
  raw: string | null,
  platform: PlatformId,
  ownerKey: string,
  fallbackName?: string
): PlayerSaveData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return sanitizeSaveData(parsed, platform, ownerKey, fallbackName);
  } catch {
    return null;
  }
}

/**
 * One-time safe v1 -> v2 migration for standalone/guest legitimate saves ONLY.
 * NEVER copies the old preview/demo score (171725), and NEVER migrates into logged-in accounts!
 */
function runOneTimeLegacyGuestMigration(): void {
  if (safeLocalGet(MIGRATION_FLAG_KEY) === '1') return;
  safeLocalSet(MIGRATION_FLAG_KEY, '1');

  const { main } = getLocalKeys('standalone', 'guest');
  if (safeLocalGet(main)) return;

  const legacyProfRaw = safeLocalGet(LEGACY_PROFILE_KEY);
  const legacyBestRaw = safeLocalGet(LEGACY_BEST_KEY);
  const legacyLbRaw = safeLocalGet(LEGACY_LB_KEY);
  const legacyNameRaw = safeLocalGet(LEGACY_NAME_KEY);

  if (!legacyProfRaw && !legacyBestRaw && !legacyLbRaw) return;

  const migrated = createFreshSave('standalone', 'guest', legacyNameRaw || undefined);

  if (legacyBestRaw) {
    const n = parseInt(legacyBestRaw, 10) || 0;
    if (n > 0 && n !== BLOCKED_LEGACY_PREVIEW_SCORE) {
      migrated.bestScore = n;
    }
  }

  if (legacyProfRaw) {
    try {
      const p = JSON.parse(legacyProfRaw) as Partial<PlayerSaveData>;
      if (typeof p.bestScore === 'number' && Number.isFinite(p.bestScore)) {
        const b = Math.floor(p.bestScore);
        if (b > 0 && b !== BLOCKED_LEGACY_PREVIEW_SCORE) {
          migrated.bestScore = Math.max(migrated.bestScore, b);
        }
      }
      if (p.unlockedLevels && typeof p.unlockedLevels === 'object') {
        MAPS.forEach((m) => {
          const lv = p.unlockedLevels?.[m.id];
          if (typeof lv === 'number' && Number.isFinite(lv)) {
            migrated.unlockedLevels[m.id] = Math.max(1, Math.min(5, Math.floor(lv)));
          }
        });
      }
      if (p.clearedMaps && typeof p.clearedMaps === 'object') {
        MAPS.forEach((m) => {
          if (p.clearedMaps?.[m.id]) migrated.clearedMaps[m.id] = true;
        });
      }
    } catch {}
  }

  if (legacyLbRaw) {
    try {
      const parsedLb = JSON.parse(legacyLbRaw);
      if (Array.isArray(parsedLb)) {
        const filtered = parsedLb.filter(
          (e) => e && typeof e.score === 'number' && Math.floor(e.score) !== BLOCKED_LEGACY_PREVIEW_SCORE
        );
        migrated.leaderboard = normalizeLeaderboard(filtered);
        if (migrated.leaderboard[0]?.score) {
          migrated.bestScore = Math.max(migrated.bestScore, migrated.leaderboard[0].score);
        }
      }
    } catch {}
  }

  // Only persist migration if there is legitimate non-zero progress
  if (hasMeaningfulProgress(migrated)) {
    migrated.updatedAt = Date.now();
    safeLocalSet(main, JSON.stringify(migrated));
  }
}

function readLocalWithBackup(platform: PlatformId, ownerKey: string, fallbackName?: string): PlayerSaveData | null {
  const keys = getLocalKeys(platform, ownerKey);
  const mainParsed = parseSaveString(safeLocalGet(keys.main), platform, ownerKey, fallbackName);
  if (mainParsed) return mainParsed;
  // Fall back to backup snapshot if main save was corrupted
  const bakParsed = parseSaveString(safeLocalGet(keys.backup), platform, ownerKey, fallbackName);
  if (bakParsed) {
    safeLocalSet(keys.main, JSON.stringify(bakParsed));
    return bakParsed;
  }
  return null;
}

function writeLocalWithBackup(save: PlayerSaveData): void {
  const keys = getLocalKeys(save.platform, save.ownerKey);
  const existing = safeLocalGet(keys.main);
  if (existing && parseSaveString(existing, save.platform, save.ownerKey)) {
    safeLocalSet(keys.backup, existing);
  }
  safeLocalSet(keys.main, JSON.stringify(save));
}

// Active in-memory session state
let activePlatform: PlatformId = 'standalone';
let activeOwnerKey = 'guest';
let activeSave: PlayerSaveData = createFreshSave('standalone', 'guest');
let currentSyncStatus: SyncStatus = 'guest_local';
let saveListeners = new Set<(save: PlayerSaveData, status: SyncStatus) => void>();
let onlineListenerBound = false;

function notifySaveListeners(): void {
  saveListeners.forEach((fn) => {
    try {
      fn({ ...activeSave }, currentSyncStatus);
    } catch {}
  });
}

export function subscribeSaveState(cb: (save: PlayerSaveData, status: SyncStatus) => void): () => void {
  saveListeners.add(cb);
  return () => {
    saveListeners.delete(cb);
  };
}

export function getSyncStatus(): SyncStatus {
  return currentSyncStatus;
}

export function getActiveSave(): PlayerSaveData {
  return activeSave;
}

function bindOnlineReconnectListener(): void {
  if (onlineListenerBound || typeof window === 'undefined' || !window.addEventListener) return;
  onlineListenerBound = true;
  window.addEventListener('online', () => {
    flushPendingCloudSync();
  });
}

/** Attempt to push a dirty save to platform cloud storage when online & available. */
export function flushPendingCloudSync(): SyncStatus {
  const pStatus = getPlatformStatus();
  if (activeOwnerKey === 'guest' && !pStatus.dataAvailable) {
    currentSyncStatus = 'guest_local';
    notifySaveListeners();
    return currentSyncStatus;
  }
  if (!pStatus.sdkActive || !pStatus.dataAvailable) {
    currentSyncStatus = activeOwnerKey === 'guest' ? 'guest_local' : 'offline_queued';
    notifySaveListeners();
    return currentSyncStatus;
  }
  if (!isOnline()) {
    activeSave.dirtyCloud = true;
    writeLocalWithBackup(activeSave);
    currentSyncStatus = 'offline_queued';
    notifySaveListeners();
    return currentSyncStatus;
  }
  const ok = platformDataSet(getCloudKey(activeOwnerKey), JSON.stringify({ ...activeSave, dirtyCloud: false }));
  if (ok) {
    activeSave.dirtyCloud = false;
    writeLocalWithBackup(activeSave);
    currentSyncStatus = activeOwnerKey === 'guest' ? 'guest_local' : 'synced';
  } else {
    activeSave.dirtyCloud = true;
    writeLocalWithBackup(activeSave);
    currentSyncStatus = 'sync_error';
  }
  notifySaveListeners();
  return currentSyncStatus;
}

/**
 * Initialize or switch the active player account!
 * - First-time player (guest or new CG account): starts cleanly at bestScore = 0.
 * - Guest -> Logged-in account transition on SAME session: preserves & merges guest progress ONCE.
 * - Account A -> Account B transition: STRICT ISOLATION, zero cross-account bleed!
 * - Same account across 2 devices: merges local + cloud save for that exact account.
 */
export function activatePlayerSession(
  platform: PlatformId,
  user: PlatformUser | null,
  options?: { isUserLoginFromGuest?: boolean }
): PlayerSaveData {
  bindOnlineReconnectListener();
  runOneTimeLegacyGuestMigration();

  const prevOwnerKey = activeOwnerKey;
  const prevPlatform = activePlatform;
  const prevSave = activeSave;
  const nextOwnerKey = user ? user.accountKey : 'guest';
  const nextDisplayName = user?.username;

  // Detect true Guest -> Logged-In Account transition
  const shouldMergeGuest =
    Boolean(options?.isUserLoginFromGuest ?? (prevOwnerKey === 'guest' && nextOwnerKey !== 'guest')) &&
    hasMeaningfulProgress(prevSave) &&
    prevPlatform === platform;

  activePlatform = platform;
  activeOwnerKey = nextOwnerKey;

  const localSave = readLocalWithBackup(platform, nextOwnerKey, nextDisplayName);
  const pStatus = getPlatformStatus();
  let cloudSave: PlayerSaveData | null = null;
  if (pStatus.sdkActive && pStatus.dataAvailable && isOnline()) {
    const res = platformDataGet(getCloudKey(nextOwnerKey));
    if (res.ok && res.value) {
      cloudSave = parseSaveString(res.value, platform, nextOwnerKey, nextDisplayName);
    }
  }

  let resolved: PlayerSaveData;
  if (cloudSave && localSave) {
    resolved = mergeSamePlayerSaves(cloudSave, localSave);
  } else if (cloudSave) {
    resolved = cloudSave;
  } else if (localSave) {
    resolved = localSave;
  } else {
    resolved = createFreshSave(platform, nextOwnerKey, nextDisplayName);
  }

  if (nextDisplayName) {
    resolved.playerName = nextDisplayName;
  }

  // If a guest just logged into their account on this device, preserve & sync their guest progress!
  if (shouldMergeGuest) {
    const guestClone: PlayerSaveData = {
      ...prevSave,
      ownerKey: nextOwnerKey,
      platform,
      playerName: nextDisplayName || prevSave.playerName,
    };
    resolved = mergeSamePlayerSaves(resolved, guestClone);
    resolved.ownerKey = nextOwnerKey;
    resolved.platform = platform;
    resolved.updatedAt = Date.now();
    resolved.dirtyCloud = true;

    // Reset local & cloud guest slot so another person logging into Account B later does NOT inherit Account A's merged run!
    const guestKeys = getLocalKeys(prevPlatform, 'guest');
    safeLocalRemove(guestKeys.main);
    safeLocalRemove(guestKeys.backup);
    if (pStatus.sdkActive && pStatus.dataAvailable && isOnline()) {
      platformDataRemove(getCloudKey('guest'));
    }
  }

  // Ensure owner tags match cleanly
  resolved.ownerKey = nextOwnerKey;
  resolved.platform = platform;
  activeSave = resolved;
  writeLocalWithBackup(activeSave);

  if (nextOwnerKey !== 'guest' && pStatus.sdkActive && pStatus.dataAvailable) {
    if (isOnline()) {
      const needPush = shouldMergeGuest || resolved.dirtyCloud || (!cloudSave && hasMeaningfulProgress(resolved));
      if (needPush) {
        const pushed = platformDataSet(getCloudKey(nextOwnerKey), JSON.stringify({ ...activeSave, dirtyCloud: false }));
        if (pushed) {
          activeSave.dirtyCloud = false;
          writeLocalWithBackup(activeSave);
          currentSyncStatus = 'synced';
        } else {
          currentSyncStatus = 'sync_error';
        }
      } else {
        currentSyncStatus = 'synced';
      }
    } else {
      currentSyncStatus = 'offline_queued';
    }
  } else {
    currentSyncStatus = 'guest_local';
  }

  notifySaveListeners();
  return activeSave;
}

export function persistActiveSave(mutator: (draft: PlayerSaveData) => void): PlayerSaveData {
  const next: PlayerSaveData = {
    ...activeSave,
    unlockedLevels: { ...activeSave.unlockedLevels },
    clearedMaps: { ...activeSave.clearedMaps },
    selectedLevels: { ...activeSave.selectedLevels },
    achievements: [...activeSave.achievements],
    leaderboard: [...activeSave.leaderboard],
    settings: { ...activeSave.settings },
  };
  mutator(next);
  next.schemaVersion = SAVE_SCHEMA_VERSION;
  next.ownerKey = activeOwnerKey;
  next.platform = activePlatform;
  next.updatedAt = Date.now();

  const pStatus = getPlatformStatus();
  const shouldSyncCloud = pStatus.sdkActive && pStatus.dataAvailable && (activeOwnerKey !== 'guest' || pStatus.platform === 'crazygames');

  if (shouldSyncCloud) {
    if (isOnline()) {
      const ok = platformDataSet(getCloudKey(activeOwnerKey), JSON.stringify({ ...next, dirtyCloud: false }));
      next.dirtyCloud = !ok;
      currentSyncStatus = ok
        ? activeOwnerKey === 'guest'
          ? 'guest_local'
          : 'synced'
        : 'sync_error';
    } else {
      next.dirtyCloud = true;
      currentSyncStatus = 'offline_queued';
    }
  } else {
    next.dirtyCloud = activeOwnerKey !== 'guest';
    currentSyncStatus = activeOwnerKey === 'guest' ? 'guest_local' : 'offline_queued';
  }

  activeSave = next;
  writeLocalWithBackup(activeSave);
  notifySaveListeners();
  return activeSave;
}

function evaluateAchievements(save: PlayerSaveData, stats?: GameStats, clearedLevel?: number): void {
  const unlocked = new Set(save.achievements);
  if (save.totalHits >= 1 || (stats?.hits ?? 0) >= 1) unlocked.add('first_hit');
  if (save.bestCombo >= 5 || (stats?.combo ?? 0) >= 5) unlocked.add('combo_5');
  if (save.bestScore >= 5000) unlocked.add('score_5k');
  if (save.bestScore >= 25000) unlocked.add('score_25k');
  if (save.mobEscapes >= 1 || (stats?.mobEscapes ?? 0) >= 1) unlocked.add('mob_escape');
  if (clearedLevel && clearedLevel >= 5) unlocked.add('map_clear');
  if (MAPS.every((m) => Boolean(save.clearedMaps[m.id]))) unlocked.add('all_maps');
  save.achievements = Array.from(unlocked);
}

export function recordRunProgress(
  stats: GameStats,
  maxComboInRun: number,
  entry: LeaderboardEntry | null
): PlayerSaveData {
  return persistActiveSave((s) => {
    const runScore = Math.max(0, Math.floor(stats.score));
    s.bestScore = Math.max(s.bestScore, runScore);
    s.bestCombo = Math.max(s.bestCombo, safeNum(stats.combo), safeNum(maxComboInRun));
    s.totalScore += runScore;
    s.totalHits += safeNum(stats.hits);
    s.totalMatches += 1;
    s.mobEscapes += safeNum(stats.mobEscapes);
    s.crashes += safeNum(stats.crashes);
    if (entry && entry.score > 0) {
      s.leaderboard = normalizeLeaderboard([...s.leaderboard, entry]);
      s.bestScore = Math.max(s.bestScore, s.leaderboard[0]?.score ?? 0);
    }
    evaluateAchievements(s, stats);
  });
}

export function updateLiveBestScore(score: number, combo: number): void {
  const cleanScore = Math.max(0, Math.floor(score));
  const cleanCombo = Math.max(0, Math.floor(combo));
  if (cleanScore <= activeSave.bestScore && cleanCombo <= activeSave.bestCombo) return;
  persistActiveSave((s) => {
    s.bestScore = Math.max(s.bestScore, cleanScore);
    s.bestCombo = Math.max(s.bestCombo, cleanCombo);
    evaluateAchievements(s);
  });
}

export function unlockMapLevelInSave(mapId: GameMode, clearedLevel: number): PlayerSaveData {
  return persistActiveSave((s) => {
    const prevMax = s.unlockedLevels[mapId] ?? 1;
    s.unlockedLevels[mapId] = Math.min(5, Math.max(prevMax, clearedLevel + 1));
    if (clearedLevel >= 5) s.clearedMaps[mapId] = true;
    s.selectedLevels[mapId] = clearedLevel < 5 ? Math.min(5, clearedLevel + 1) : 5;
    evaluateAchievements(s, undefined, clearedLevel);
  });
}

export function saveSelectedLevelInSave(mapId: GameMode, level: number): PlayerSaveData {
  return persistActiveSave((s) => {
    const maxAllowed = s.unlockedLevels[mapId] ?? 1;
    s.selectedLevels[mapId] = Math.max(1, Math.min(maxAllowed, level));
  });
}

export function savePlayerDisplayName(name: string): string {
  const cleaned = name.trim().slice(0, 24) || 'Chappal Hero';
  persistActiveSave((s) => {
    s.playerName = cleaned;
  });
  return cleaned;
}

export function savePersonalSettings(partial: Partial<PlayerSettings>): PlayerSaveData {
  return persistActiveSave((s) => {
    s.settings = { ...s.settings, ...partial };
  });
}

export function clearPersonalLeaderboard(): LeaderboardEntry[] {
  const updated = persistActiveSave((s) => {
    s.leaderboard = [];
  });
  return updated.leaderboard;
}

// Initialize initial standalone guest session synchronously on first module import
runOneTimeLegacyGuestMigration();
activeSave = readLocalWithBackup('standalone', 'guest') ?? createFreshSave('standalone', 'guest');
currentSyncStatus = 'guest_local';
bindOnlineReconnectListener();

/** Test-only reset helper (never exposed in player UI). */
export function _resetSaveSystemForTest(): void {
  activePlatform = 'standalone';
  activeOwnerKey = 'guest';
  activeSave = createFreshSave('standalone', 'guest');
  currentSyncStatus = 'guest_local';
  saveListeners.clear();
}
