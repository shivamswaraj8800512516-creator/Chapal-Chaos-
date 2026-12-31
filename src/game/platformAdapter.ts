/**
 * Official Platform Adapter Layer for Chappal Chaos 3D
 * - CrazyGames: official HTML5 SDK v3 User, Data, and Game modules (only when genuinely available)
 * - Other hosting websites: clean adapter hook point (never assumes CrazyGames auth works elsewhere)
 * - Standalone browser: Guest Mode with isolated local storage
 *
 * Security notes:
 * - Never collects, stores, or transmits passwords, tokens, or auth secrets.
 * - Never shares player data between unrelated platforms without explicit account linking.
 */

export type PlatformId = 'crazygames' | 'standalone';

export interface PlatformUser {
  platform: PlatformId;
  /** Non-secret stable account identifier used strictly for local/cloud save namespacing */
  accountKey: string;
  username: string;
  profilePictureUrl?: string;
}

export interface CrazyGamesRawUser {
  userId?: string;
  id?: string;
  username: string;
  profilePictureUrl?: string;
}

interface CrazyGamesSDKv3 {
  environment?: 'crazygames' | 'local' | 'disabled' | string;
  init: () => Promise<void>;
  data?: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  };
  user?: {
    isUserAccountAvailable?: () => Promise<boolean> | boolean;
    getUser?: () => Promise<CrazyGamesRawUser | null>;
    showAuthPrompt?: () => Promise<CrazyGamesRawUser | null>;
    addAuthListener?: (listener: (user: CrazyGamesRawUser | null) => void) => void;
    removeAuthListener?: (listener: (user: CrazyGamesRawUser | null) => void) => void;
  };
  game?: {
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
    sdkGameLoadingStart?: () => void;
    sdkGameLoadingStop?: () => void;
  };
  fullscreen?: {
    requestFullscreen?: () => Promise<void> | void;
    exitFullscreen?: () => Promise<void> | void;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDKv3;
    };
  }
}

export interface PlatformStatus {
  platform: PlatformId;
  sdkActive: boolean;
  dataAvailable: boolean;
  accountAvailable: boolean;
  user: PlatformUser | null;
}

function sanitizeAccountSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48);
  return cleaned || 'player';
}

export function normalizeCrazyGamesUser(raw: CrazyGamesRawUser | null | undefined): PlatformUser | null {
  if (!raw || typeof raw.username !== 'string' || !raw.username.trim()) return null;
  const stableId =
    (typeof raw.userId === 'string' && raw.userId.trim()) ||
    (typeof raw.id === 'string' && raw.id.trim()) ||
    raw.username.trim();
  return {
    platform: 'crazygames',
    accountKey: `cg:${sanitizeAccountSlug(stableId)}`,
    username: raw.username.trim().slice(0, 24),
    profilePictureUrl: typeof raw.profilePictureUrl === 'string' ? raw.profilePictureUrl : undefined,
  };
}

let activeStatus: PlatformStatus = {
  platform: 'standalone',
  sdkActive: false,
  dataAvailable: false,
  accountAvailable: false,
  user: null,
};

let initPromise: Promise<PlatformStatus> | null = null;
let authListenerBound = false;
const userChangeSubscribers = new Set<(status: PlatformStatus) => void>();

function emitStatus(): void {
  userChangeSubscribers.forEach((fn) => {
    try {
      fn({ ...activeStatus });
    } catch {}
  });
}

export function getPlatformStatus(): PlatformStatus {
  return { ...activeStatus };
}

export function subscribePlatformStatus(cb: (status: PlatformStatus) => void): () => void {
  userChangeSubscribers.add(cb);
  return () => {
    userChangeSubscribers.delete(cb);
  };
}

function isCrazyGamesDomain(): boolean {
  if (typeof window === 'undefined') return false;
  const host = (window.location?.hostname || '').toLowerCase();
  return host.includes('crazygames') || host.includes('1001juegos');
}

/** Check whether the CrazyGames environment looks genuine (never assume CG works on unrelated hosts). */
function isCrazyGamesHostCandidate(): boolean {
  if (typeof window === 'undefined') return false;
  const sdk = window.CrazyGames?.SDK;
  if (!sdk || typeof sdk.init !== 'function') return false;
  const env = sdk.environment;
  if (env === 'disabled') return false;
  if (env === 'crazygames' || env === 'local') return true;
  const host = (window.location?.hostname || '').toLowerCase();
  return (
    isCrazyGamesDomain() ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

async function waitForAsyncSdkOnCrazyGames(): Promise<void> {
  if (typeof window === 'undefined' || window.CrazyGames?.SDK || !isCrazyGamesDomain()) return;
  await new Promise<void>((resolve) => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      if (window.CrazyGames?.SDK || Date.now() - start >= 1500) {
        window.clearInterval(timer);
        resolve();
      }
    }, 50);
  });
}

export async function initPlatformAdapter(): Promise<PlatformStatus> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    await waitForAsyncSdkOnCrazyGames();
    if (!isCrazyGamesHostCandidate()) {
      activeStatus = {
        platform: 'standalone',
        sdkActive: false,
        dataAvailable: false,
        accountAvailable: false,
        user: null,
      };
      emitStatus();
      return getPlatformStatus();
    }

    const sdk = window.CrazyGames!.SDK!;
    try {
      await Promise.race([
        sdk.init(),
        new Promise<void>((_, reject) => {
          window.setTimeout(() => reject(new Error('CrazyGames SDK init timeout')), 3500);
        }),
      ]);

      const env = sdk.environment;
      if (env === 'disabled') {
        activeStatus = {
          platform: 'standalone',
          sdkActive: false,
          dataAvailable: false,
          accountAvailable: false,
          user: null,
        };
        emitStatus();
        return getPlatformStatus();
      }

      const dataAvailable = Boolean(sdk.data && typeof sdk.data.getItem === 'function' && typeof sdk.data.setItem === 'function');
      let accountAvailable = false;
      let user: PlatformUser | null = null;

      if (sdk.user) {
        try {
          if (typeof sdk.user.isUserAccountAvailable === 'function') {
            const avail = await sdk.user.isUserAccountAvailable();
            accountAvailable = Boolean(avail);
          }
          if (accountAvailable && typeof sdk.user.getUser === 'function') {
            user = normalizeCrazyGamesUser(await sdk.user.getUser());
          }
        } catch {
          accountAvailable = false;
          user = null;
        }

        if (!authListenerBound && typeof sdk.user.addAuthListener === 'function') {
          authListenerBound = true;
          try {
            sdk.user.addAuthListener((rawUser) => {
              activeStatus = {
                ...activeStatus,
                user: normalizeCrazyGamesUser(rawUser),
              };
              emitStatus();
            });
          } catch {}
        }
      }

      activeStatus = {
        platform: 'crazygames',
        sdkActive: true,
        dataAvailable,
        accountAvailable,
        user,
      };
      emitStatus();
      return getPlatformStatus();
    } catch {
      activeStatus = {
        platform: 'standalone',
        sdkActive: false,
        dataAvailable: false,
        accountAvailable: false,
        user: null,
      };
      emitStatus();
      return getPlatformStatus();
    }
  })();

  return initPromise;
}

/** Optional user-initiated CrazyGames sign-in prompt (NEVER called automatically). */
export async function promptPlatformSignIn(): Promise<PlatformUser | null> {
  if (!activeStatus.sdkActive || activeStatus.platform !== 'crazygames' || !activeStatus.accountAvailable) {
    return null;
  }
  const sdk = typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined;
  if (!sdk?.user?.showAuthPrompt) return null;
  try {
    const raw = await sdk.user.showAuthPrompt();
    const normalized = normalizeCrazyGamesUser(raw);
    activeStatus = {
      ...activeStatus,
      user: normalized,
    };
    emitStatus();
    return normalized;
  } catch {
    return null;
  }
}

export function platformDataGet(key: string): { ok: boolean; value: string | null } {
  if (!activeStatus.sdkActive || !activeStatus.dataAvailable) {
    return { ok: false, value: null };
  }
  try {
    const val = window.CrazyGames?.SDK?.data?.getItem(key);
    return { ok: true, value: val === undefined ? null : val };
  } catch {
    return { ok: false, value: null };
  }
}

export function platformDataSet(key: string, value: string): boolean {
  if (!activeStatus.sdkActive || !activeStatus.dataAvailable) {
    return false;
  }
  try {
    window.CrazyGames?.SDK?.data?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function platformDataRemove(key: string): boolean {
  if (!activeStatus.sdkActive || !activeStatus.dataAvailable) {
    return false;
  }
  try {
    window.CrazyGames?.SDK?.data?.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function notifyPlatformGameplay(active: boolean): void {
  if (!activeStatus.sdkActive) return;
  try {
    if (active) window.CrazyGames?.SDK?.game?.gameplayStart?.();
    else window.CrazyGames?.SDK?.game?.gameplayStop?.();
  } catch {}
}

export function notifyPlatformHappyTime(): void {
  if (!activeStatus.sdkActive) return;
  try {
    window.CrazyGames?.SDK?.game?.happytime?.();
  } catch {}
}

/** Optional hosting-platform fullscreen hook (returns true if handled by SDK). */
export async function tryPlatformRequestFullscreen(): Promise<boolean> {
  if (!activeStatus.sdkActive) return false;
  try {
    const fn = window.CrazyGames?.SDK?.fullscreen?.requestFullscreen;
    if (typeof fn === 'function') {
      await fn();
      return true;
    }
  } catch {}
  return false;
}

export async function tryPlatformExitFullscreen(): Promise<boolean> {
  if (!activeStatus.sdkActive) return false;
  try {
    const fn = window.CrazyGames?.SDK?.fullscreen?.exitFullscreen;
    if (typeof fn === 'function') {
      await fn();
      return true;
    }
  } catch {}
  return false;
}

/** Test-only helper to reset singleton state cleanly in unit tests (never exposed in UI). */
export function _resetPlatformAdapterForTest(): void {
  initPromise = null;
  authListenerBound = false;
  activeStatus = {
    platform: 'standalone',
    sdkActive: false,
    dataAvailable: false,
    accountAvailable: false,
    user: null,
  };
  userChangeSubscribers.clear();
}
