/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type DailyModifierId =
  | 'mirchi_turbo'
  | 'aandhi_toofan'
  | 'cylinder_fiesta'
  | 'andhera_ninja'
  | 'vip_baraat'
  | 'moon_gravity'
  | 'maha_kutai';

export interface DailyModifierSpec {
  id: DailyModifierId;
  emoji: string;
  title: string;
  subtitle: string;
  scoreMultiplier: number;
  exclusiveTitle: string;
  exclusiveProTitle: string;
  ruleSummary: string;
}

export const DAILY_MODIFIERS: DailyModifierSpec[] = [
  {
    id: 'mirchi_turbo',
    emoji: '🌶️',
    title: 'Mirchi Turbo Day',
    subtitle: 'Bheed 1.4x tez bhaagti hai, chappal dhamake tej!',
    scoreMultiplier: 1.75,
    exclusiveTitle: '🌶️ TEZ MIRCHI CHAPPALWALA',
    exclusiveProTitle: '🔥 MIRCHI MAHARAJ OF THE DAY',
    ruleSummary: '1.75x Score · Fast Crowd + Extra Speed Boosts',
  },
  {
    id: 'aandhi_toofan',
    emoji: '🌪️',
    title: 'Toofani Aandhi Special',
    subtitle: 'Lagatar hawa ke jhoke aur aasmani pakshi!',
    scoreMultiplier: 1.65,
    exclusiveTitle: '🪁 HAWABAWAZ CHAPPAL PLAYER',
    exclusiveProTitle: '🌪️ TOOFAN-E-MOHALLA CHAMPION',
    ruleSummary: '1.65x Score · Dynamic Wind + Sky Birds Challenge',
  },
  {
    id: 'cylinder_fiesta',
    emoji: '🛢️',
    title: 'Cylinder Blast Fiesta',
    subtitle: 'Har nukkad par extra Red LPG Cylinders!',
    scoreMultiplier: 1.85,
    exclusiveTitle: '💥 PATAKHA CHAPPAL PATROL',
    exclusiveProTitle: '🛢️ BAROOD CHAPPAL BADSHAH',
    ruleSummary: '1.85x Score · Double Red Cylinders + Chain Blasts',
  },
  {
    id: 'andhera_ninja',
    emoji: '🌑',
    title: 'Bijli Gul Ninja Night',
    subtitle: 'Achanak short circuit & andhera kutai alert!',
    scoreMultiplier: 2.0,
    exclusiveTitle: '🔦 ANDHERA SHIKARI',
    exclusiveProTitle: '🌑 KALIYUG CHAPPAL NINJA',
    ruleSummary: '2.0x Score · Frequent Blackout Waves + Double Risk',
  },
  {
    id: 'vip_baraat',
    emoji: '👑',
    title: 'VIP Baraat Lootera',
    subtitle: 'Map mein double VIPs & extra Golden Samosas!',
    scoreMultiplier: 1.6,
    exclusiveTitle: '🥟 SAMOSA PREMI HERO',
    exclusiveProTitle: '👑 BARAAT LOOTERA SAHAB',
    ruleSummary: '1.6x Score · Double VIP Targets + Samosa Drops',
  },
  {
    id: 'moon_gravity',
    emoji: '🪐',
    title: 'Chandrayaan Zero-G Day',
    subtitle: 'Low gravity flight aur unche udte chappal!',
    scoreMultiplier: 1.55,
    exclusiveTitle: '🛸 UDTA CHAPPAL YATRI',
    exclusiveProTitle: '🚀 CHANDRAYAAN CHAPPAL CAPTAIN',
    ruleSummary: '1.55x Score · Floaty Moon Gravity + Long Arcs',
  },
  {
    id: 'maha_kutai',
    emoji: '🥊',
    title: 'Maha Kutai Hardcore',
    subtitle: 'Tez Blue Zone aur heavy mob kutai — asli don test!',
    scoreMultiplier: 2.2,
    exclusiveTitle: '💢 KUTAI SURVIVOR',
    exclusiveProTitle: '🛡️ LOHA LATT MAHA-DON',
    ruleSummary: '2.2x Score · +4 Kutai Dmg + Fast Blue Zone',
  },
];

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyModifier(dateKey: string = getTodayDateKey()): DailyModifierSpec {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  return DAILY_MODIFIERS[hash % DAILY_MODIFIERS.length];
}

export function getExclusiveDailyDesiTitle(
  score: number,
  modifier: DailyModifierSpec
): string {
  if (score >= 15000) return modifier.exclusiveProTitle;
  return modifier.exclusiveTitle;
}
