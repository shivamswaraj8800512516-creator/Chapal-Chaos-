/**
 * Graphics Quality Preset Manager (Low / Medium / High)
 * Optimized for smooth Android mobile browsers and desktop GPUs.
 */

import { getActiveSave, savePersonalSettings } from './saveSystem';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface QualityPreset {
  id: GraphicsQuality;
  label: string;
  shortLabel: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowFrustum: number;
  shadowRadius: number;
  bloomEnabled: boolean;
  bloomScale: number;
  colorGradingEnabled: boolean;
  volumetricRays: boolean;
  foliageMultiplier: number;
  particlePoolSize: number;
  terrainSegments: number;
  waterWaveOctaves: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, QualityPreset> = {
  low: {
    id: 'low',
    label: 'Low (Battery / Smooth)',
    shortLabel: 'LOW',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowFrustum: 44,
    shadowRadius: 1,
    bloomEnabled: false,
    bloomScale: 0.25,
    colorGradingEnabled: false,
    volumetricRays: false,
    foliageMultiplier: 0.36,
    particlePoolSize: 90,
    terrainSegments: 22,
    waterWaveOctaves: 1,
  },
  medium: {
    id: 'medium',
    label: 'Medium (Mobile Balanced)',
    shortLabel: 'MED',
    pixelRatioCap: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowFrustum: 54,
    shadowRadius: 1.5,
    bloomEnabled: false,
    bloomScale: 0.25,
    colorGradingEnabled: true,
    volumetricRays: true,
    foliageMultiplier: 0.62,
    particlePoolSize: 145,
    terrainSegments: 32,
    waterWaveOctaves: 2,
  },
  high: {
    id: 'high',
    label: 'High (Ultra Realistic)',
    shortLabel: 'HIGH',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowFrustum: 76,
    shadowRadius: 1.95,
    bloomEnabled: true,
    bloomScale: 0.32,
    colorGradingEnabled: true,
    volumetricRays: true,
    foliageMultiplier: 1.15,
    particlePoolSize: 260,
    terrainSegments: 54,
    waterWaveOctaves: 4,
  },
};

export function isMobileBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
  );
}

const STORAGE_KEY = 'chappal_graphics_quality';

export function detectDefaultQuality(isSoftwareGl: boolean): GraphicsQuality {
  if (isSoftwareGl) return 'low';
  if (typeof window === 'undefined') return 'medium';

  const isMobile = isMobileBrowser();
  const lowMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;

  if (isMobile) {
    if ((lowMem !== undefined && lowMem <= 3) || cores <= 4) return 'low';
    return 'medium';
  }
  return 'high';
}

export function loadSavedGraphicsQuality(isSoftwareGl: boolean): GraphicsQuality {
  try {
    const accountQ = getActiveSave().settings.graphicsQuality;
    if (accountQ === 'low' || accountQ === 'medium' || accountQ === 'high') {
      return accountQ;
    }
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'low' || saved === 'medium' || saved === 'high') {
      return saved;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return detectDefaultQuality(isSoftwareGl);
}

export function saveGraphicsQuality(quality: GraphicsQuality): void {
  try {
    savePersonalSettings({ graphicsQuality: quality });
    localStorage.setItem(STORAGE_KEY, quality);
  } catch {
    // Ignore storage access restrictions
  }
}

export function nextGraphicsQuality(current: GraphicsQuality): GraphicsQuality {
  if (current === 'low') return 'medium';
  if (current === 'medium') return 'high';
  return 'low';
}
