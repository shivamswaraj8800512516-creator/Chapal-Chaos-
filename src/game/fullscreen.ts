/**
 * Cross-browser & Platform-aware Fullscreen helper (never forced automatically!)
 */

import { tryPlatformExitFullscreen, tryPlatformRequestFullscreen } from './platformAdapter';

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDoc;
  const el = document.documentElement as FullscreenEl;
  return Boolean(
    doc.fullscreenEnabled ||
      doc.webkitFullscreenEnabled ||
      typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function'
  );
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDoc;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function enterGameFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;

  // Prefer official hosting platform fullscreen API when supported
  const handledByPlatform = await tryPlatformRequestFullscreen();
  if (handledByPlatform) return true;

  const el = document.documentElement as FullscreenEl;
  try {
    if (!isFullscreenActive()) {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      } else {
        return false;
      }
    }
    const orientation = (screen as Screen & {
      orientation?: { lock?: (mode: string) => Promise<void> };
    }).orientation;
    if (orientation?.lock && typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      await orientation.lock('landscape').catch(() => {});
    }
    return isFullscreenActive();
  } catch {
    return false;
  }
}

export async function exitGameFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const handledByPlatform = await tryPlatformExitFullscreen();
  if (handledByPlatform) return;

  const doc = document as FullscreenDoc;
  try {
    if (doc.exitFullscreen && doc.fullscreenElement) {
      await doc.exitFullscreen();
    } else if (doc.webkitExitFullscreen && doc.webkitFullscreenElement) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore when exit is blocked
  }
}

export async function toggleGameFullscreen(): Promise<boolean> {
  if (isFullscreenActive()) {
    await exitGameFullscreen();
    return false;
  }
  return enterGameFullscreen();
}
