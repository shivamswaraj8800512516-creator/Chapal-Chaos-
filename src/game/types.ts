/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameMode = 'city' | 'village' | 'rainy' | 'night' | 'mela';

export type WeaponType = 'hawai' | 'rocket' | 'triple';

export type CameraMode = 'third' | 'top' | 'chappal';

export interface MapConfig {
  id: GameMode;
  emoji: string;
  title: string;
  shortTitle: string;
  description: string;
  crowdCount: number;
}

export const MAPS: MapConfig[] = [
  {
    id: 'city',
    emoji: '🏙️',
    title: 'City Chowk',
    shortTitle: 'City',
    description: 'Patang Ambush, Auto-Rickshaws & Hindi banter!',
    crowdCount: 300,
  },
  {
    id: 'village',
    emoji: '🌾',
    title: 'Gaon',
    shortTitle: 'Gaon',
    description: 'Sarson khet, Desi Aandhi & Bhojpuri banter!',
    crowdCount: 250,
  },
  {
    id: 'rainy',
    emoji: '🌧️',
    title: 'Rainy Kichad',
    shortTitle: 'Rainy',
    description: 'Tej baarish, Bijli kadak & Slippery Mud Flood!',
    crowdCount: 220,
  },
  {
    id: 'night',
    emoji: '🌃',
    title: 'City Night',
    shortTitle: 'Night',
    description: 'Achanak Bijli Gul short circuit & heavy kutai!',
    crowdCount: 220,
  },
  {
    id: 'mela',
    emoji: '🎡',
    title: 'Indian Mela',
    shortTitle: 'Mela',
    description: 'Bada Jhula, Maut Ka Kuan, Mithai & Dhol!',
    crowdCount: 500,
  },
];

export type PowerUpType = 'mega' | 'shield' | 'storm' | 'rapid' | 'heal';

export interface LevelSpec {
  level: number; // 1..5
  goalHits: number; // Balanced for ~4 min out of 5 min match: 220 -> 250 -> 280 -> 310 -> 340
  kutaiDmg: number; // 5 -> 7 -> 10 -> 13 -> 16
  kutaiInterval: number; // 0.58s -> 0.48s -> 0.38s -> 0.30s -> 0.24s
  eventTitle: string;
  unlockedPower: PowerUpType;
  powerName: string;
  powerDesc: string;
}

export const LEVEL_SPECS: LevelSpec[] = [
  {
    level: 1,
    goalHits: 220,
    kutaiDmg: 5,
    kutaiInterval: 0.58,
    eventTitle: 'PATANG AMBUSH',
    unlockedPower: 'mega',
    powerName: '⚡ MEGA CHAPPAL',
    powerDesc: 'Badi chappal + double impact blast!',
  },
  {
    level: 2,
    goalHits: 250,
    kutaiDmg: 7,
    kutaiInterval: 0.48,
    eventTitle: 'DESI AANDHI',
    unlockedPower: 'shield',
    powerName: '🛡️ STEEL KAVACH',
    powerDesc: 'Mob kutai aur crash se shield!',
  },
  {
    level: 3,
    goalHits: 280,
    kutaiDmg: 10,
    kutaiInterval: 0.38,
    eventTitle: 'ZERO GRAVITY / FLOOD',
    unlockedPower: 'rapid',
    powerName: '🚀 RAPID FIRE',
    powerDesc: 'Tez chappal barsaat + turbo flight!',
  },
  {
    level: 4,
    goalHits: 310,
    kutaiDmg: 13,
    kutaiInterval: 0.30,
    eventTitle: 'BIJLI GUL & MOB RUSH',
    unlockedPower: 'storm',
    powerName: '🔥 360° STORM',
    powerDesc: 'Charo taraf auto-chappal cyclone!',
  },
  {
    level: 5,
    goalHits: 340,
    kutaiDmg: 16,
    kutaiInterval: 0.24,
    eventTitle: 'CYLINDER BARSAAT FINALE',
    unlockedPower: 'heal',
    powerName: '👑 MAHA TANDAV',
    powerDesc: 'Heal Samosa + Sabhi 5 Powers unlocked!',
  },
];

export interface LevelConfig {
  id: number;
  mode: GameMode;
  emoji: string;
  shortTitle: string;
  title: string;
  badgeText: string;
  description: string;
  goalHits: number;
  crowdCount: number;
  kutaiDmg: number;
  kutaiInterval: number;
  journeyEventName: string;
  unlockedPower: PowerUpType;
  powerName: string;
  powerDesc: string;
}

export function getLevelConfig(mode: GameMode, levelNum: number): LevelConfig {
  const map = MAPS.find((m) => m.id === mode) || MAPS[0];
  const spec = LEVEL_SPECS[Math.max(0, Math.min(LEVEL_SPECS.length - 1, levelNum - 1))];
  return {
    id: spec.level,
    mode: map.id,
    emoji: map.emoji,
    shortTitle: map.shortTitle,
    title: map.title,
    badgeText: `${map.shortTitle.toUpperCase()} • LVL ${spec.level}/5`,
    description: map.description,
    goalHits: spec.goalHits,
    crowdCount: map.crowdCount,
    kutaiDmg: spec.kutaiDmg,
    kutaiInterval: spec.kutaiInterval,
    journeyEventName: spec.eventTitle,
    unlockedPower: spec.unlockedPower,
    powerName: spec.powerName,
    powerDesc: spec.powerDesc,
  };
}

export interface DesiDialogue {
  id: number; // 1..25
  category: 'city' | 'village' | 'mela';
  tagLabel: string;
  text: string;
  gender: 'male' | 'female';
}

export const DESI_DIALOGUES: DesiDialogue[] = [
  // #1 - #9: City Hindi Comedy Banter
  { id: 1, category: 'city', tagLabel: 'CITY', text: 'Oye! Meri cutting chai gira di!', gender: 'male' },
  { id: 2, category: 'city', tagLabel: 'CITY', text: 'Sharma ji ka chashma toot gaya!', gender: 'female' },
  { id: 3, category: 'city', tagLabel: 'CITY', text: 'Bhaiya dekh ke, aasman se chappal giri!', gender: 'male' },
  { id: 4, category: 'city', tagLabel: 'CITY', text: 'Haye! Mera naya dupatta kharab kiya!', gender: 'female' },
  { id: 5, category: 'city', tagLabel: 'CITY', text: 'Auto roko! Is shaitaan ko pakdo!', gender: 'male' },
  { id: 6, category: 'city', tagLabel: 'CITY', text: 'Belan leke aati hoon, ruk tu!', gender: 'female' },
  { id: 7, category: 'city', tagLabel: 'CITY', text: 'Gali mein traffic jam laga diya!', gender: 'male' },
  { id: 8, category: 'city', tagLabel: 'CITY', text: 'Police bulao, hawai chappal attack!', gender: 'female' },
  { id: 9, category: 'city', tagLabel: 'CITY', text: 'Neeche utar hero, abhi batate hain!', gender: 'male' },

  // #10 - #18: Village / Rainy Bhojpuri Comedy Banter
  { id: 10, category: 'village', tagLabel: 'GAON', text: 'Arey maiya re! Ke chappal feklas?', gender: 'female' },
  { id: 11, category: 'village', tagLabel: 'GAON', text: 'Hamra dhoti pe kichad laga delas!', gender: 'male' },
  { id: 12, category: 'village', tagLabel: 'GAON', text: 'E ka tamasha lagawale baada re?', gender: 'male' },
  { id: 13, category: 'village', tagLabel: 'GAON', text: 'Sarson khet mein chappal kahe girawla?', gender: 'female' },
  { id: 14, category: 'village', tagLabel: 'GAON', text: 'Pakad re babua, laathi leke aaw!', gender: 'male' },
  { id: 15, category: 'village', tagLabel: 'GAON', text: 'Kaahe hamra bhains bhadkawle ba?', gender: 'female' },
  { id: 16, category: 'village', tagLabel: 'GAON', text: 'Aisan kutai hoyi ki yaad rakhba!', gender: 'male' },
  { id: 17, category: 'village', tagLabel: 'GAON', text: 'Jhaadu se marab, bhaag mat re!', gender: 'female' },
  { id: 18, category: 'village', tagLabel: 'GAON', text: 'Gaon ke log bhaag ke aaw, chhorna mat!', gender: 'male' },

  // #19 - #25: Mela Hindi + Bhojpuri Mix
  { id: 19, category: 'mela', tagLabel: 'MELA', text: 'Arey mela mein bhagdad macha di!', gender: 'male' },
  { id: 20, category: 'mela', tagLabel: 'MELA', text: 'Mera garma-garam jalebi gir gaya re!', gender: 'female' },
  { id: 21, category: 'mela', tagLabel: 'MELA', text: 'Bada jhula pe chappal kaun maara?', gender: 'male' },
  { id: 22, category: 'mela', tagLabel: 'MELA', text: 'Maut ke kuan mein gir jaayega babua!', gender: 'female' },
  { id: 23, category: 'mela', tagLabel: 'MELA', text: 'Balloon phod diya re shaitaan!', gender: 'male' },
  { id: 24, category: 'mela', tagLabel: 'MELA', text: 'Chhodna mat, mela ka dhol band karwaya!', gender: 'female' },
  { id: 25, category: 'mela', tagLabel: 'MELA', text: 'Sab milke kuto isko, chhootne na paaye!', gender: 'male' },
];

export interface MemeDialogue {
  id: number; // 1..76
  text: string;
  role: 'hit' | 'miss' | 'both' | 'intro';
  gender: 'male' | 'female' | 'system';
  sting: IndianMemeId;
  audioUrl?: string;
  enabled?: boolean;
}

export function sanitizeDialogueText(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const MEME_DIALOGUES: MemeDialogue[] = [
  { id: 1, text: 'अबे तू है कौन बे?!', role: 'hit', gender: 'male', sting: 'hein', audioUrl: './sounds/memes/abe_tu_hai_kaun.mp3', enabled: true },
  { id: 2, text: 'औकात में रहो!', role: 'hit', gender: 'female', sting: 'dhoom', audioUrl: './sounds/memes/aukat_me_raho.mp3', enabled: true },
  { id: 3, text: 'हट बे, कौन है बे तू?', role: 'hit', gender: 'male', sting: 'bonk', audioUrl: './sounds/memes/hat_be_kaun_hai.mp3', enabled: true },
  { id: 4, text: 'अरे ओ भाई, ओये!', role: 'hit', gender: 'male', sting: 'hein', audioUrl: './sounds/memes/are_o_bhai_oye.mp3', enabled: true },
  { id: 5, text: 'मेरे तो एल लग गए!', role: 'both', gender: 'male', sting: 'moye', audioUrl: './sounds/memes/tere_l_lag_gaye.mp3', enabled: true },
  { id: 6, text: 'ये क्या बकवास है?', role: 'miss', gender: 'system', sting: 'paisa', enabled: false },
  { id: 7, text: 'दिमाग खराब हो जाएगा!', role: 'hit', gender: 'male', sting: 'uthaLe', enabled: false },
  { id: 8, text: 'अब बताता हूँ तुझे!', role: 'hit', gender: 'male', sting: 'dhoom', enabled: false },
  { id: 9, text: 'शाबाश बेटा, बहुत बढ़िया!', role: 'both', gender: 'male', sting: 'mauj', audioUrl: './sounds/memes/shabash_beta.mp3', enabled: true },
  { id: 10, text: 'वाह शैम्पी वाह!', role: 'both', gender: 'male', sting: 'mauj', enabled: false },
  { id: 11, text: 'ये लड़की तुम बहुत बोलती हो, चपड़-चपड़!', role: 'hit', gender: 'male', sting: 'chup', enabled: false },
  { id: 12, text: 'रहने दे भाई, तुझसे ना हो पाएगा!', role: 'miss', gender: 'system', sting: 'paisa', audioUrl: './sounds/memes/tujhse_na_ho_payega.mp3', enabled: true },
  { id: 13, text: 'अरे कहना क्या चाहते हो?', role: 'miss', gender: 'system', sting: 'hein', enabled: false },
  { id: 14, text: 'ज्यादा होशियार मत बन!', role: 'both', gender: 'male', sting: 'chup', enabled: false },
  { id: 15, text: 'तेरी ऐसी की तैसी!', role: 'hit', gender: 'male', sting: 'gajab', enabled: false },
  { id: 16, text: 'रुक जा, सब्र कर!', role: 'hit', gender: 'male', sting: 'bonk', enabled: false },
  { id: 17, text: 'अभी मज़ा आएगा ना भिड़ू!', role: 'both', gender: 'male', sting: 'systummm', audioUrl: './sounds/memes/abhi_maza_aayega.mp3', enabled: true },
  { id: 18, text: 'झुकेगा नहीं साला!', role: 'hit', gender: 'male', sting: 'systummm', enabled: false },
  { id: 19, text: 'डॉन को पकड़ना मुश्किल ही नहीं, नामुमकिन है!', role: 'miss', gender: 'system', sting: 'dhoom', enabled: false },
  { id: 20, text: 'रिश्ते में तो हम तुम्हारे बाप लगते हैं!', role: 'hit', gender: 'male', sting: 'systummm', enabled: false },
  { id: 21, text: 'मोगैम्बो खुश हुआ!', role: 'miss', gender: 'system', sting: 'mauj', enabled: false },
  { id: 22, text: 'कंट्रोल उदय, कंट्रोल!', role: 'hit', gender: 'male', sting: 'chup', enabled: false },
  { id: 23, text: 'ये तो धोती खोल रहा है!', role: 'hit', gender: 'male', sting: 'gajab', enabled: false },
  { id: 24, text: 'अरे बाप रे!', role: 'hit', gender: 'female', sting: 'uthaLe', enabled: false },
  { id: 25, text: 'भाई तू रहने दे!', role: 'miss', gender: 'system', sting: 'paisa', enabled: false },
  { id: 26, text: 'हम नहीं सुधरेंगे!', role: 'both', gender: 'male', sting: 'mauj', enabled: false },
  { id: 27, text: 'खामोश!', role: 'hit', gender: 'male', sting: 'dhoom', enabled: false },
  { id: 28, text: 'बच्चा है तू मेरा!', role: 'miss', gender: 'system', sting: 'chup', enabled: false },
  { id: 29, text: 'आपको क्या?', role: 'hit', gender: 'female', sting: 'hein', enabled: false },
  { id: 30, text: 'कौन है ये लोग, कहाँ से आते हैं?', role: 'miss', gender: 'system', sting: 'hein', enabled: false },
  { id: 31, text: 'आएँ?', role: 'both', gender: 'system', sting: 'hein', enabled: false },
  { id: 32, text: 'क्या बात कर रहा है!', role: 'hit', gender: 'male', sting: 'hein', enabled: false },
  { id: 33, text: 'अबे साले!', role: 'hit', gender: 'male', sting: 'bonk', enabled: false },
  { id: 34, text: 'ओ तेरी!', role: 'hit', gender: 'male', sting: 'bonk', enabled: false },
  { id: 35, text: 'पीछे तो देखो!', role: 'both', gender: 'male', sting: 'dhoom', enabled: false },
  { id: 36, text: 'कैमरा मैन, जल्दी फोकस करो!', role: 'both', gender: 'male', sting: 'systummm', audioUrl: './sounds/memes/cameraman_focus.mp3', enabled: true },
  { id: 37, text: 'हे भगवान, क्या ज़ुल्म है!', role: 'hit', gender: 'female', sting: 'uthaLe', audioUrl: './sounds/memes/hey_bhagwan_zulm.mp3', enabled: true },
  { id: 38, text: 'हे प्रभु, हे हरि राम!', role: 'both', gender: 'male', sting: 'moye', audioUrl: './sounds/memes/hey_prabhu.mp3', enabled: true },
  { id: 39, text: 'ये सब क्या देखना पड़ रहा है? अच्छा है मैं अंधा हूँ!', role: 'both', gender: 'male', sting: 'moye', audioUrl: './sounds/memes/ye_sab_kya_dekhna.mp3', enabled: true },
  { id: 40, text: 'अरे भाई भाई भाई!', role: 'hit', gender: 'male', sting: 'bonk', enabled: false },
  { id: 41, text: 'एक मिनट, यहाँ कुछ तो गड़बड़ लग रहा है!', role: 'miss', gender: 'system', sting: 'dhoom', audioUrl: './sounds/memes/kuch_to_gadbad_hai.mp3', enabled: true },
  { id: 42, text: 'लेकिन ये साला कर क्या रहा है यहाँ पे?', role: 'miss', gender: 'system', sting: 'hein', enabled: false },
  { id: 43, text: 'ओ मांची!', role: 'hit', gender: 'male', sting: 'gajab', enabled: false },
  { id: 44, text: 'अच्छा आमिर खान!', role: 'miss', gender: 'system', sting: 'chup', enabled: false },
  { id: 45, text: 'अभी बताता हूँ भाई, अभी बताता हूँ!', role: 'hit', gender: 'male', sting: 'dhoom', audioUrl: './sounds/memes/abhi_batata_hu.mp3', enabled: true },
  { id: 46, text: 'हट बे! कौन है बे तू?', role: 'hit', gender: 'male', sting: 'bonk', audioUrl: './sounds/memes/hat_be_kaun_tu_2.mp3', enabled: true },
  { id: 47, text: 'बाप रे बाप!', role: 'hit', gender: 'female', sting: 'uthaLe', enabled: false },
  { id: 48, text: 'अरे ये क्या हो गया!', role: 'hit', gender: 'female', sting: 'moye', enabled: false },
  { id: 49, text: 'भाई साहब!', role: 'hit', gender: 'male', sting: 'hein', enabled: false },
  { id: 50, text: 'ये कौन सा तरीका है!', role: 'hit', gender: 'female', sting: 'gajab', enabled: false },
  { id: 51, text: 'अम्मा बहन पे आ जाऊँगा!', role: 'hit', gender: 'male', sting: 'gajab', enabled: false },
  { id: 52, text: 'तारा माँ का Roast!', role: 'hit', gender: 'male', sting: 'systummm', enabled: false },
  { id: 53, text: 'Emotional Damage!', role: 'miss', gender: 'system', sting: 'moye', enabled: false },
  { id: 54, text: 'Hacker है भाई Hacker!', role: 'both', gender: 'male', sting: 'systummm', enabled: false },
  { id: 55, text: 'अलग Level का बंदा!', role: 'both', gender: 'male', sting: 'mauj', enabled: false },
  { id: 56, text: 'चलो!', role: 'miss', gender: 'system', sting: 'bonk', audioUrl: './sounds/memes/chalo.mp3', enabled: true },
  { id: 57, text: 'बैंगन!', role: 'miss', gender: 'system', sting: 'hein', audioUrl: './sounds/memes/baigan.mp3', enabled: true },
  { id: 58, text: 'अभी मज़ा आएगा!', role: 'both', gender: 'male', sting: 'systummm', enabled: false },
  { id: 59, text: 'शाबाश बेटा!', role: 'miss', gender: 'system', sting: 'mauj', enabled: false },
  { id: 60, text: 'क्या रे!', role: 'hit', gender: 'male', sting: 'chup', audioUrl: './sounds/memes/kya_haal_hai.mp3', enabled: true },
  { id: 61, text: 'ओ तेरी बहन की लग गई!', role: 'hit', gender: 'male', sting: 'moye', audioUrl: './sounds/memes/o_teri_lag_gayi.mp3', enabled: true },
  { id: 62, text: 'रुक ज़रा, सब्र कर!', role: 'both', gender: 'male', sting: 'chup', audioUrl: './sounds/memes/ruko_zara_sabar.mp3', enabled: true },
  { id: 63, text: 'ले बेटा, Krrish का गाना सुनेगा?', role: 'both', gender: 'male', sting: 'mauj', enabled: false },
  { id: 64, text: 'घुमा-घुमा के मारूँगी!', role: 'hit', gender: 'female', sting: 'dhoom', enabled: false },
  { id: 65, text: 'No hitting bro, no cap bro!', role: 'both', gender: 'male', sting: 'bonk', enabled: false },
  { id: 66, text: 'अरे भाई, ये तूने क्या कर दिया?', role: 'both', gender: 'male', sting: 'gajab', audioUrl: './sounds/memes/arre_bhai_kya_kar_diya.mp3', enabled: true },
  { id: 67, text: 'वाह क्या सीन है!', role: 'both', gender: 'male', sting: 'mauj', audioUrl: './sounds/memes/wah_kya_scene_hai.mp3', enabled: true },
  { id: 68, text: 'मज़ा आ गया भाई, एकदम पैसा वसूल!', role: 'hit', gender: 'male', sting: 'mauj', audioUrl: './sounds/memes/paisa_vasool.mp3', enabled: true },
  { id: 69, text: 'नमस्ते दोस्तों, स्वागत है आपका एक और मज़ेदार वीडियो में!', role: 'intro', gender: 'male', sting: 'systummm', audioUrl: './sounds/memes/namaste_dosto.mp3', enabled: true },
  { id: 70, text: 'Seriously? Are you kidding me right now?', role: 'miss', gender: 'system', sting: 'hein', audioUrl: './sounds/memes/are_you_kidding_me.mp3', enabled: true },
  { id: 71, text: 'टेंशन मत ले यार, सब ठीक हो जाएगा!', role: 'miss', gender: 'system', sting: 'paisa', audioUrl: './sounds/memes/tension_mat_le.mp3', enabled: true },
  { id: 72, text: 'वाह वाह वाह! क्या बात है!', role: 'hit', gender: 'male', sting: 'mauj', audioUrl: './sounds/memes/wah_wah_kya_baat_hai.mp3', enabled: true },
  { id: 73, text: 'रोम रोम भाइयों, सिस्टम फाड़ देंगे!', role: 'both', gender: 'male', sting: 'systummm', audioUrl: './sounds/memes/systumm_phaad_denge.mp3', enabled: true },
  { id: 74, text: 'अम्मी! अरे बचा ले!', role: 'hit', gender: 'female', sting: 'uthaLe', audioUrl: './sounds/memes/ammi_bacha_le.mp3', enabled: true },
  { id: 75, text: 'कुछ तो गड़बड़ है दया!', role: 'miss', gender: 'system', sting: 'dhoom', audioUrl: './sounds/memes/kuch_to_gadbad_daya.mp3', enabled: true },
  { id: 76, text: 'ये क्या है?!', role: 'both', gender: 'male', sting: 'hein', audioUrl: './sounds/memes/yeh_kya_hai.mp3', enabled: true },
];

export type IndianMemeId =
  | 'moye'
  | 'dhoom'
  | 'bonk'
  | 'systummm'
  | 'hein'
  | 'uthaLe'
  | 'mauj'
  | 'paisa'
  | 'chup'
  | 'gajab';

export interface IndianMemeSound {
  id: IndianMemeId;
  emoji: string;
  title: string;
  caption: string;
  triggerHint: string;
}

export const INDIAN_MEME_SOUNDS: IndianMemeSound[] = [
  { id: 'bonk', emoji: '🔨', title: 'Chhatak Bonk', caption: 'BONK! CHHATAK! 🔨', triggerHint: 'Combo chappal hit' },
  { id: 'hein', emoji: '🤨', title: 'Hein?! Shock', caption: 'HEIN?! KYA HUA?! 🤨', triggerHint: 'Surprise hit / event' },
  { id: 'systummm', emoji: '🔥', title: 'Systummm Bass', caption: 'SYSTUMMM HANG! 🔥', triggerHint: 'Power-Up & Level Clear' },
  { id: 'mauj', emoji: '🎉', title: 'Mauj Kardi Fanfare', caption: 'WAH BETE MAUJ KARDI! 🎉', triggerHint: 'VIP / Samosa / Victory' },
  { id: 'dhoom', emoji: '😱', title: 'Dhoom Tana Serial', caption: 'DHOOM TANA NA!! 😱', triggerHint: 'Bijli Gul / Surprise Twist' },
  { id: 'uthaLe', emoji: '🙏', title: 'Utha Le Re Baba', caption: 'UTHA LE RE BABA! 🙏', triggerHint: 'Mob encirclement' },
  { id: 'moye', emoji: '💀', title: 'Moye Moye', caption: 'MOYE MOYE! 💀', triggerHint: 'Crash / Kutai beatdown' },
  { id: 'paisa', emoji: '💸', title: 'Paisa Barbad Flute', caption: 'SAARA PAISA BARBAD! 💸', triggerHint: 'Miss / Game Over' },
  { id: 'chup', emoji: '🤫', title: 'Bheem Boing', caption: 'SHANT GADADHARI! 🤫', triggerHint: 'Auto / Bakra chaos' },
  { id: 'gajab', emoji: '💥', title: 'Gajab Beizzati', caption: 'GAJAB BEIZZATI HAI! 💥', triggerHint: 'LPG / Masala Bomb blast' },
];

export interface Landmark {
  id: string;
  name: string;
  hindiName: string;
  x: number;
  z: number;
  icon: string;
  description: string;
}

export type VehicleNPCType =
  | 'auto'
  | 'bike'
  | 'car'
  | 'bus'
  | 'truck'
  | 'tractor'
  | 'bailgadi'
  | 'tanga'
  | 'cycle';

export const VEHICLE_TYPE_SET = new Set<string>([
  'auto',
  'bike',
  'car',
  'bus',
  'truck',
  'tractor',
  'bailgadi',
  'tanga',
  'cycle',
]);

export function isVehicleType(type: NPCEntity['type']): boolean {
  return VEHICLE_TYPE_SET.has(type);
}

export function getVehicleRadarSpec(type: NPCEntity['type']): { color: string; radius: number; labelHeight: number } {
  switch (type) {
    case 'bus':
      return { color: '#ef4444', radius: 5.5, labelHeight: 4.3 };
    case 'truck':
      return { color: '#f97316', radius: 5.6, labelHeight: 4.4 };
    case 'tractor':
      return { color: '#22c55e', radius: 5.0, labelHeight: 3.9 };
    case 'bailgadi':
      return { color: '#d97706', radius: 4.7, labelHeight: 3.6 };
    case 'tanga':
      return { color: '#ec4899', radius: 4.4, labelHeight: 3.6 };
    case 'car':
      return { color: '#38bdf8', radius: 4.5, labelHeight: 3.2 };
    case 'auto':
      return { color: '#06d6a0', radius: 4.2, labelHeight: 3.5 };
    case 'bike':
      return { color: '#a855f7', radius: 3.4, labelHeight: 3.0 };
    case 'cycle':
      return { color: '#eab308', radius: 3.1, labelHeight: 2.9 };
    default:
      return { color: '#f59e0b', radius: 2.8, labelHeight: 3.0 };
  }
}

export interface NPCEntity {
  id: string;
  type: 'aunty' | 'uncle' | 'rowdy' | 'chaiwala' | 'tommy' | 'cow' | 'bakra' | VehicleNPCType;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy?: number;
  vz: number;
  rotY: number;
  targetRotY: number;
  hp: number;
  maxHp: number;
  scoreValue: number;
  speed: number;
  isAngry: boolean;
  angryTimer: number;
  dialogue: string;
  dialogueId?: number;
  dialogueTimer: number;
  walkCycle: number;
  isHit: boolean;
  hitTimer: number;
  gender?: 'male' | 'female';
  isVip?: boolean;
  attackAngleOffset?: number;
  instIndex?: number;
  kurtaColorHex?: number;
  skinColorHex?: number;
  weaponKind?: 'chappal' | 'laathi' | 'jhaadu';
  slapstickKind?: 'laugh' | 'point' | 'bounce' | 'bonk' | 'wave';
  actualSpeed?: number;
  dodgeCooldown?: number;
  bankTilt?: number;
}

export interface LPGCylinderEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  exploded: boolean;
  respawnTimer: number;
}

export interface GoldenSamosaEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  bobOffset: number;
  active: boolean;
  respawnTimer: number;
  relocateTimer: number;
}

export interface PowerUpEntity {
  id: string;
  type: PowerUpType;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  duration: number;
  x: number;
  y: number;
  z: number;
  bobOffset: number;
  respawnTimer: number;
  active: boolean;
}

export interface ChappalProjectile {
  id: number;
  throwId?: number;
  type: WeaponType | 'bomb';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinSpeed: number;
  life: number;
  maxLife: number;
  damage: number;
  radius: number;
  isPlayer: boolean;
  isAutoStorm?: boolean;
  bounces?: number;
}

export interface WorldParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface FloatingText {
  id: number;
  text: string;
  x: number;
  y: number;
  z: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  hits: number;
  mapId: GameMode;
  level: number;
  mobEscapes: number;
  rankTitle: string;
  isDaily?: boolean;
  dailyModifierTitle?: string;
  dailyMultiplier?: number;
  createdAt: number;
}

export interface GameStats {
  score: number;
  bestScore: number;
  hits: number;
  mobEscapes: number;
  crashes: number;
  combo: number;
  comboTimer: number;
  comboMultiplier: number;
  mapId: GameMode;
  level: number;
  levelHits: number;
  levelGoal: number;
  kutaiDmg: number;
  crowdCount: number;
  matchTimeLeft: number; // 300s (05:00)
  wastedChappals: number;
  isDailyMode: boolean;
  dailyModifierTitle?: string;
  dailyMultiplier: number;
  blueZonePhase: number;
  blueZoneTimer: number;
  blueZoneShrinking: boolean;
  outsideBlueZone: boolean;
}
