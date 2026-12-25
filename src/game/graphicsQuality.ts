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
    shadowFrustum: 48,
    shadowRadius: 1,
    bloomEnabled: false,
    bloomScale: 0.5,
    colorGradingEnabled: false,
    volumetricRays: false,
    foliageMultiplier: 0.35,
    particlePoolSize: 100,
    terrainSegments: 28,
    waterWaveOctaves: 1,
  },
  medium: {
    id: 'medium',
    label: 'Medium (Mobile Balanced)',
    shortLabel: 'MED',
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowFrustum: 56,
    shadowRadius: 1.8,
    bloomEnabled: true,
    bloomScale: 0.5,
    colorGradingEnabled: true,
    volumetricRays: true,
    foliageMultiplier: 0.72,
    particlePoolSize: 180,
    terrainSegments: 42,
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
    shadowRadius: 2.2,
    bloomEnabled: true,
    bloomScale: 0.75,
    colorGradingEnabled: true,
    volumetricRays: true,
    foliageMultiplier: 1.0,
    particlePoolSize: 260,
    terrainSegments: 56,
    waterWaveOctaves: 3,
  },
};

const STORAGE_KEY = 'chappal_graphics_quality';

export function detectDefaultQuality(isSoftwareGl: boolean): GraphicsQuality {
  if (isSoftwareGl) return 'low';
  if (typeof window === 'undefined') return 'medium';

  const isMobile =
    window.matchMedia?.('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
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
