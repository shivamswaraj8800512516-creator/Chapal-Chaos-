/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GameMode, INDIAN_MEME_SOUNDS, IndianMemeId, MEME_DIALOGUES, MemeDialogue } from '../game/types';

const FEMALE_VOICE_HINTS = [
  'female', 'woman', 'lekha', 'veena', 'heera', 'kalpana', 'swara',
  'priya', 'sangeeta', 'ananya', 'neerja', 'aditi', 'raveena', 'kajal',
  'zira', 'samantha', 'karen', 'moira', 'tessa', 'victoria', 'fiona',
  'kate', 'serena', 'susan', 'aria', 'jenny', 'sonia', 'libby',
];

const MALE_VOICE_HINTS = [
  'male', 'man', 'rishi', 'hemant', 'ravi', 'prabhat', 'madhur', 'amit',
  'kunal', 'rajesh', 'arjun', 'neil', 'david', 'daniel', 'alex', 'mark',
  'thomas', 'oliver', 'george', 'james', 'guy', 'ryan', 'lee', 'fred',
];

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private isMuted: boolean = false;
  private memeEnabled: boolean = true;
  private voiceEnabled: boolean = true;
  private activeMode: GameMode | null = null;

  // Per-event audio throttle gate to eliminate choppy overlapping bursts
  private throttleMap: Map<string, number> = new Map();
  private lastMemeTime: number = 0;
  private lastSpeechTime: number = 0;

  // Speech synthesis cache
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voicesBound: boolean = false;

  // Active ambience bus for smooth crossfade
  private ambienceGain: GainNode | null = null;
  private ambienceNodes: Array<AudioBufferSourceNode | OscillatorNode> = [];
  private ambienceIntervals: number[] = [];
  private transformerGain: GainNode | null = null;

  // Real MP3 Meme AudioBuffer Cache (zero-lag Web Audio playback!)
  private memeRawBytes: Map<string, ArrayBuffer> = new Map();
  private memeAudioBuffers: Map<string, AudioBuffer> = new Map();
  private memeAudioLoading: Map<string, Promise<AudioBuffer | null>> = new Map();
  private activeMemeVoiceSource: AudioBufferSourceNode | null = null;
  private activeMemeVoiceGain: GainNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeMemeVoiceEndsAt: number = 0;
  private activeVoiceUrl: string | null = null;
  private voiceRequestId: number = 0;
  private recentVoiceTimes: Map<number, number> = new Map();
  private recentVoiceHistory: number[] = [];
  private weirdWeights: Map<number, number> = new Map();
  private preloadStarted: boolean = false;
  private lastPickedHitId: number = -1;
  private lastPickedMissId: number = -1;
  private hitShuffleBag: number[] = [];
  private missShuffleBag: number[] = [];
  private nextHitGapMs: number = 880;
  private nextMissGapMs: number = 1400;

  public onMemePlayed?: (caption: string, id: IndianMemeId) => void;

  constructor() {
    try {
      const savedMeme = localStorage.getItem('chappal_meme_enabled');
      if (savedMeme === 'false') this.memeEnabled = false;
      const savedVoice = localStorage.getItem('chappal_voice_enabled');
      if (savedVoice === 'false') this.voiceEnabled = false;
    } catch {}
    this.bindVoices();
    this.prefetchRawMemeBytes();
  }

  private getOutputNode(): AudioNode | null {
    this.initContext();
    if (!this.ctx) return null;
    if (!this.masterGain || !this.compressor) {
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(8, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.92, this.ctx.currentTime);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }
    return this.masterGain;
  }

  private canPlay(key: string, minGapMs: number): boolean {
    const now = performance.now();
    const prev = this.throttleMap.get(key) ?? 0;
    if (now - prev < minGapMs) return false;
    this.throttleMap.set(key, now);
    return true;
  }

  private initContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private bindVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || this.voicesBound) {
      return;
    }
    this.voicesBound = true;
    const refresh = () => {
      try {
        this.cachedVoices = window.speechSynthesis.getVoices() || [];
      } catch {
        this.cachedVoices = [];
      }
    };
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
  }

  private pickBestVoice(gender: 'male' | 'female' | 'system', voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
    if (!voices || voices.length === 0) return null;
    const targetGender = gender === 'system' ? 'male' : gender;
    const hints = targetGender === 'female' ? FEMALE_VOICE_HINTS : MALE_VOICE_HINTS;
    const oppositeHints = targetGender === 'female' ? MALE_VOICE_HINTS : FEMALE_VOICE_HINTS;

    let bestVoice: SpeechSynthesisVoice | null = null;
    let bestScore = -999;

    for (const v of voices) {
      const lang = (v.lang || '').toLowerCase();
      const name = (v.name || '').toLowerCase();
      let score = 0;

      if (lang.startsWith('hi')) score += 70;
      else if (lang.includes('in')) score += 50;
      else if (lang.startsWith('en')) score += 15;

      if (name.includes('google') || name.includes('neural') || name.includes('natural')) score += 12;
      if (hints.some((h) => name.includes(h))) score += 45;
      if (oppositeHints.some((h) => name.includes(h))) score -= 30;

      if (score > bestScore) {
        bestScore = score;
        bestVoice = v;
      }
    }
    return bestVoice;
  }

  public unlock() {
    this.getOutputNode();
    this.bindVoices();
    this.preloadRealMemeClips();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch {}
    }
  }

  private prefetchRawMemeBytes() {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    MEME_DIALOGUES.forEach((m) => {
      if (m.enabled !== false && m.audioUrl && !this.memeRawBytes.has(m.audioUrl)) {
        const url = m.audioUrl;
        void fetch(url)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((buf) => {
            if (buf) this.memeRawBytes.set(url, buf);
          })
          .catch(() => {});
      }
    });
  }

  private preloadRealMemeClips() {
    if (this.preloadStarted) return;
    this.preloadStarted = true;
    MEME_DIALOGUES.forEach((m) => {
      if (m.enabled !== false && m.audioUrl) {
        void this.loadAudioBuffer(m.audioUrl);
      }
    });
  }

  private async loadAudioBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.memeAudioBuffers.get(url);
    if (cached) return cached;
    const inflight = this.memeAudioLoading.get(url);
    if (inflight) return inflight;

    const task = (async () => {
      try {
        this.initContext();
        if (!this.ctx) return null;
        let raw = this.memeRawBytes.get(url);
        if (!raw) {
          const res = await fetch(url);
          if (!res.ok) return null;
          raw = await res.arrayBuffer();
          this.memeRawBytes.set(url, raw);
        }
        // decodeAudioData detaches the ArrayBuffer, so pass a slice copy!
        const decoded = await this.ctx.decodeAudioData(raw.slice(0));
        this.memeAudioBuffers.set(url, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.memeAudioLoading.delete(url);
      }
    })();

    this.memeAudioLoading.set(url, task);
    return task;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(t);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.92, t, 0.05);
    }
    if (muted) {
      this.stopAmbience();
      this.stopActiveRealMemeVoice();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } else if (this.activeMode) {
      this.startModeAmbience(this.activeMode);
    }
  }

  private stopActiveRealMemeVoice() {
    if (this.activeMemeVoiceGain && this.ctx) {
      try {
        const t = this.ctx.currentTime;
        this.activeMemeVoiceGain.gain.cancelScheduledValues(t);
        this.activeMemeVoiceGain.gain.setTargetAtTime(0.0001, t, 0.015);
      } catch {}
    }
    const oldSrc = this.activeMemeVoiceSource;
    if (oldSrc) {
      window.setTimeout(() => {
        try {
          oldSrc.stop();
          oldSrc.disconnect();
        } catch {}
      }, 35);
      this.activeMemeVoiceSource = null;
      this.activeMemeVoiceGain = null;
    }
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.currentTime = 0;
      } catch {}
      this.activeHtmlAudio = null;
    }
    this.activeMemeVoiceEndsAt = 0;
    this.activeVoiceUrl = null;
  }

  public stopAllVoices() {
    this.voiceRequestId++;
    this.stopActiveRealMemeVoice();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }

  public getMemeEnabled(): boolean {
    return this.memeEnabled;
  }

  public setMemeEnabled(enabled: boolean) {
    this.memeEnabled = enabled;
    try {
      localStorage.setItem('chappal_meme_enabled', String(enabled));
    } catch {}
  }

  public getVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  public setVoiceEnabled(enabled: boolean) {
    this.voiceEnabled = enabled;
    try {
      localStorage.setItem('chappal_voice_enabled', String(enabled));
    } catch {}
    if (!enabled) {
      this.stopAllVoices();
    }
  }

  private playHtmlAudioFallback(url: string, volume: number = 0.95, reqId?: number) {
    if (typeof Audio === 'undefined' || this.isMuted || !this.voiceEnabled) return;
    if (reqId !== undefined && reqId !== this.voiceRequestId) return;
    try {
      this.stopActiveRealMemeVoice();
      const el = new Audio(url);
      el.volume = Math.max(0, Math.min(1, volume));
      this.activeHtmlAudio = el;
      this.activeVoiceUrl = url;
      this.lastSpeechTime = performance.now();
      this.activeMemeVoiceEndsAt = this.lastSpeechTime + 2600;
      el.onended = () => {
        if (this.activeHtmlAudio === el) {
          this.activeHtmlAudio = null;
          this.activeVoiceUrl = null;
          this.activeMemeVoiceEndsAt = 0;
        }
      };
      void el.play().catch(() => {});
    } catch {}
  }

  private playRealAudioClip(
    url: string,
    options?: {
      force?: boolean;
      cooldownMs?: number;
      volume?: number;
      text?: string;
      sting?: IndianMemeId;
      notifyMeme?: boolean;
      waitAndPlayIfLoading?: boolean;
    }
  ): boolean {
    if (this.isMuted || !this.voiceEnabled) return false;
    const now = performance.now();
    const cooldown = options?.cooldownMs ?? 950;
    const force = options?.force ?? false;

    // Never restart the exact same clip while it is actively playing
    if (this.activeVoiceUrl === url && now < this.activeMemeVoiceEndsAt) {
      return false;
    }

    if (!force && (now < this.activeMemeVoiceEndsAt || now - this.lastSpeechTime < cooldown)) {
      return false;
    }

    const reqId = ++this.voiceRequestId;
    const out = this.getOutputNode();
    if (!out || !this.ctx) {
      this.playHtmlAudioFallback(url, options?.volume ?? 0.95, reqId);
      return true;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const startBuffer = (buffer: AudioBuffer) => {
      if (reqId !== this.voiceRequestId || this.isMuted || !this.voiceEnabled || !this.ctx) return;
      const outNode = this.getOutputNode();
      if (!outNode) return;
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }

      this.stopActiveRealMemeVoice();

      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buffer;
      gain.gain.setValueAtTime(options?.volume ?? 1.12, this.ctx.currentTime);
      src.connect(gain);
      gain.connect(outNode);

      src.onended = () => {
        if (this.activeMemeVoiceSource === src) {
          this.activeMemeVoiceSource = null;
          this.activeMemeVoiceGain = null;
          this.activeVoiceUrl = null;
          this.activeMemeVoiceEndsAt = 0;
        }
      };

      this.activeMemeVoiceSource = src;
      this.activeMemeVoiceGain = gain;
      this.activeVoiceUrl = url;
      this.lastSpeechTime = performance.now();
      // Respect real clip duration (capped at 4.8s) so clips finish cleanly without restarting/overlapping
      this.activeMemeVoiceEndsAt = this.lastSpeechTime + Math.min(buffer.duration * 1000 + 250, 4800);
      src.start(0);

      if (options?.notifyMeme && options?.text && options?.sting) {
        this.onMemePlayed?.(options.text, options.sting);
      }
    };

    const cached = this.memeAudioBuffers.get(url);
    if (cached) {
      startBuffer(cached);
      return true;
    }

    // Reserve timing window cleanly while async decode completes
    this.activeVoiceUrl = url;
    this.lastSpeechTime = now;
    this.activeMemeVoiceEndsAt = now + 1800;
    void this.loadAudioBuffer(url).then((buf) => {
      if (reqId !== this.voiceRequestId) return;
      if (buf) {
        startBuffer(buf);
      } else {
        this.playHtmlAudioFallback(url, options?.volume ?? 0.95, reqId);
      }
    });
    return true;
  }

  private getWeirdWeight(id: number): number {
    let w = this.weirdWeights.get(id);
    if (w === undefined) {
      // Irregular ratio tiers: rare surprise (1), occasional (2), quirky (3), mid (5), punchy (7)
      const tiers = [1, 1, 2, 2, 3, 5, 7];
      w = tiers[Math.floor(Math.random() * tiers.length)];
      this.weirdWeights.set(id, w);
    }
    return w;
  }

  private pickWeirdWeightedMeme(
    candidates: MemeDialogue[],
    lastId: number
  ): MemeDialogue | null {
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    // Prefer clips not currently playing and not in recent history (last 5-6 triggers)
    const avoidRecent = candidates.filter(
      (c) =>
        c.id !== lastId &&
        c.audioUrl !== this.activeVoiceUrl &&
        !this.recentVoiceHistory.includes(c.id)
    );
    const pool =
      avoidRecent.length > 0
        ? avoidRecent
        : candidates.filter((c) => c.id !== lastId && c.audioUrl !== this.activeVoiceUrl);
    const finalPool = pool.length > 0 ? pool : candidates;

    // Roll irregular weight + small jitter so timing & distribution always feel unexpected
    const weights = finalPool.map((c) => this.getWeirdWeight(c.id) * (0.65 + Math.random() * 0.9));
    const total = weights.reduce((acc, v) => acc + v, 0);
    let r = Math.random() * total;
    for (let i = 0; i < finalPool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        const picked = finalPool[i];
        this.recentVoiceHistory.push(picked.id);
        if (this.recentVoiceHistory.length > 6) {
          this.recentVoiceHistory.shift();
        }
        return picked;
      }
    }
    return finalPool[finalPool.length - 1];
  }

  private drawFromShuffleBag(
    bag: number[],
    candidates: MemeDialogue[],
    lastId: number
  ): MemeDialogue | null {
    if (candidates.length === 0) return null;
    const now = performance.now();
    const validIds = new Set(candidates.map((c) => c.id));
    for (let i = bag.length - 1; i >= 0; i--) {
      if (!validIds.has(bag[i])) bag.splice(i, 1);
    }
    if (bag.length === 0) {
      const fresh = candidates.map((c) => c.id);
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
      }
      if (fresh.length > 1 && fresh[fresh.length - 1] === lastId) {
        [fresh[0], fresh[fresh.length - 1]] = [fresh[fresh.length - 1], fresh[0]];
      }
      bag.push(...fresh);
    }

    const nonRecentIdx = [...bag].reverse().findIndex((id) => {
      const prev = this.recentVoiceTimes.get(id) ?? 0;
      return id !== lastId && now - prev > 10000;
    });
    if (nonRecentIdx !== -1) {
      const bagIdx = bag.length - 1 - nonRecentIdx;
      const [pickedId] = bag.splice(bagIdx, 1);
      return candidates.find((c) => c.id === pickedId) || candidates[0];
    }

    const nextId = bag.pop()!;
    return candidates.find((c) => c.id === nextId) || candidates[0];
  }

  public playMemeDialogueById(
    id: number,
    options?: { force?: boolean; cooldownMs?: number; notifyMeme?: boolean; volume?: number }
  ): MemeDialogue | null {
    const picked = MEME_DIALOGUES.find((m) => m.id === id);
    // Strictly disable memes without a real audio clip
    if (!picked || picked.enabled === false || !picked.audioUrl) return null;

    const played = this.playRealAudioClip(picked.audioUrl, {
      force: options?.force ?? true,
      cooldownMs: options?.cooldownMs ?? 0,
      volume: options?.volume ?? 1.08,
      text: picked.text,
      sting: picked.sting,
      notifyMeme: options?.notifyMeme ?? false,
      waitAndPlayIfLoading: true,
    });
    if (played) {
      this.recentVoiceTimes.set(picked.id, performance.now());
    }
    return played ? picked : null;
  }

  public speakDialogueText(
    text: string,
    options?: {
      gender?: 'male' | 'female' | 'system';
      sting?: IndianMemeId;
      audioUrl?: string;
      force?: boolean;
      cooldownMs?: number;
      volume?: number;
      notifyMeme?: boolean;
    }
  ) {
    if (this.isMuted || !this.voiceEnabled || !options?.audioUrl) return;

    const now = performance.now();
    const cooldown = options?.cooldownMs ?? 1200;
    const force = options?.force ?? false;
    if (!force && (now - this.lastSpeechTime < cooldown || now < this.activeMemeVoiceEndsAt)) {
      return;
    }

    this.playRealAudioClip(options.audioUrl, {
      force,
      cooldownMs: cooldown,
      volume: options?.volume ?? 1.08,
      text,
      sting: options?.sting,
      notifyMeme: options?.notifyMeme ?? false,
      waitAndPlayIfLoading: force,
    });
  }

  public playHitMemeDialogue(npcGender?: 'male' | 'female', force: boolean = true): MemeDialogue | null {
    if (this.isMuted || !this.voiceEnabled) return null;
    const enabledHitPool = MEME_DIALOGUES.filter(
      (m) => m.enabled !== false && Boolean(m.audioUrl) && (m.role === 'hit' || m.role === 'both')
    );
    if (enabledHitPool.length === 0) return null;

    // Tiny 80ms debounce so a single triple-chappal spread hitting 2 NPCs same frame doesn't glitch
    if (!this.canPlay('hitMemeInstant', 80)) return null;

    const femalePool =
      npcGender === 'female' ? enabledHitPool.filter((m) => m.gender === 'female') : [];
    const useFemale = femalePool.length > 0 && Math.random() < 0.42;
    const picked = useFemale
      ? this.pickWeirdWeightedMeme(femalePool, this.lastPickedHitId)
      : this.pickWeirdWeightedMeme(enabledHitPool, this.lastPickedHitId);
    if (!picked || !picked.audioUrl) return null;

    // Immediately interrupt previous audio & play the new hit meme (previous NPC keeps its red text!)
    const played = this.playRealAudioClip(picked.audioUrl, {
      force,
      cooldownMs: 0,
      text: picked.text,
      sting: picked.sting,
      notifyMeme: false,
      waitAndPlayIfLoading: true,
    });
    if (played) {
      this.lastPickedHitId = picked.id;
      this.recentVoiceTimes.set(picked.id, performance.now());
    }
    return played ? picked : null;
  }

  public playMissSystemDialogue(force: boolean = true): MemeDialogue | null {
    if (this.isMuted || !this.voiceEnabled) {
      this.playMissTone();
      return null;
    }
    const enabledMissPool = MEME_DIALOGUES.filter(
      (m) => m.enabled !== false && Boolean(m.audioUrl) && (m.role === 'miss' || m.role === 'both')
    );
    if (enabledMissPool.length === 0) return null;

    if (!force) {
      const now = performance.now();
      if (now < this.activeMemeVoiceEndsAt || !this.canPlay('missSystem', this.nextMissGapMs)) {
        this.playMissTone();
        return null;
      }
      this.nextMissGapMs = 1100 + Math.floor(Math.random() * 900);
    } else if (!this.canPlay('missSystemInstant', 120)) {
      this.playMissTone();
      return null;
    }

    const picked = this.pickWeirdWeightedMeme(enabledMissPool, this.lastPickedMissId);
    if (!picked || !picked.audioUrl) return null;

    this.playMissTone();
    const played = this.playRealAudioClip(picked.audioUrl, {
      force: true,
      cooldownMs: 0,
      text: picked.text,
      sting: picked.sting,
      notifyMeme: false,
      waitAndPlayIfLoading: true,
    });
    if (played) {
      this.lastPickedMissId = picked.id;
      this.recentVoiceTimes.set(picked.id, performance.now());
      return picked;
    }
    return null;
  }

  private playVocalFormant(gender: 'male' | 'female' | 'system') {
    if (this.isMuted) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const isFemale = gender === 'female';
    const base = isFemale ? 360 : gender === 'system' ? 230 : 148;

    [0, 0.11].forEach((off, idx) => {
      const osc = this.ctx!.createOscillator();
      const f = this.ctx!.createBiquadFilter();
      const g = this.ctx!.createGain();
      osc.type = isFemale ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? base : base * 0.82, t + off);
      osc.frequency.exponentialRampToValueAtTime(base * 0.7, t + off + 0.09);
      f.type = 'bandpass';
      f.frequency.setValueAtTime(isFemale ? 1700 : 880, t + off);
      f.Q.setValueAtTime(2.6, t + off);
      g.gain.setValueAtTime(0.001, t + off);
      g.gain.linearRampToValueAtTime(0.11, t + off + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.1);
      osc.connect(f);
      f.connect(g);
      g.connect(out);
      osc.start(t + off);
      osc.stop(t + off + 0.11);
    });
  }

  private playMissTone() {
    if (this.isMuted) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(145, t + 0.22);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  // -------------------------------------------------------------
  // Indian Meme Sound Engine (Zero External Files, Zero-Lag!)
  // -------------------------------------------------------------
  public playMemeSound(
    id?: IndianMemeId,
    options?: { force?: boolean; cooldownMs?: number; notify?: boolean }
  ): string | null {
    if (this.isMuted || (!this.memeEnabled && !options?.force)) return null;

    const now = performance.now();
    const cooldown = options?.cooldownMs ?? 1500;
    if (!options?.force && now - this.lastMemeTime < cooldown) return null;

    const chosen =
      (id ? INDIAN_MEME_SOUNDS.find((m) => m.id === id) : undefined) ||
      INDIAN_MEME_SOUNDS[Math.floor(Math.random() * INDIAN_MEME_SOUNDS.length)];
    if (!chosen) return null;

    const out = this.getOutputNode();
    if (!out || !this.ctx) return null;

    this.lastMemeTime = now;
    const t = this.ctx.currentTime;

    switch (chosen.id) {
      case 'moye': {
        const notes = [659.25, 587.33, 523.25, 493.88, 440.0];
        notes.forEach((freq, idx) => {
          const offset = idx * 0.13;
          const osc = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t + offset);
          const lp = this.ctx!.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(1600, t + offset);
          g.gain.setValueAtTime(0.001, t + offset);
          g.gain.linearRampToValueAtTime(0.22, t + offset + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, t + offset + (idx === 4 ? 0.4 : 0.12));
          osc.connect(lp);
          lp.connect(g);
          g.connect(out);
          osc.start(t + offset);
          osc.stop(t + offset + (idx === 4 ? 0.42 : 0.14));
        });
        break;
      }

      case 'dhoom': {
        const hitTimes = [0, 0.15, 0.3];
        const chord = [293.66, 349.23, 440, 554.37];
        hitTimes.forEach((off, step) => {
          chord.forEach((f) => {
            const osc = this.ctx!.createOscillator();
            const g = this.ctx!.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(f * (step === 2 ? 1.12 : 1), t + off);
            const dur = step === 2 ? 0.42 : 0.1;
            g.gain.setValueAtTime(0.1, t + off);
            g.gain.exponentialRampToValueAtTime(0.001, t + off + dur);
            osc.connect(g);
            g.connect(out);
            osc.start(t + off);
            osc.stop(t + off + dur + 0.02);
          });
        });
        break;
      }

      case 'bonk': {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, t);
        osc.frequency.exponentialRampToValueAtTime(160, t + 0.08);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.2);
        g.gain.setValueAtTime(0.45, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.26);
        break;
      }

      case 'systummm': {
        const bass = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(135, t);
        bass.frequency.exponentialRampToValueAtTime(38, t + 0.45);
        bg.gain.setValueAtTime(0.55, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        bass.connect(bg);
        bg.connect(out);
        bass.start(t);
        bass.stop(t + 0.5);

        const lead = this.ctx.createOscillator();
        const lg = this.ctx.createGain();
        lead.type = 'sawtooth';
        lead.frequency.setValueAtTime(320, t + 0.05);
        lead.frequency.exponentialRampToValueAtTime(880, t + 0.32);
        lg.gain.setValueAtTime(0.18, t + 0.05);
        lg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        lead.connect(lg);
        lg.connect(out);
        lead.start(t + 0.05);
        lead.stop(t + 0.5);
        break;
      }

      case 'hein': {
        const osc = this.ctx.createOscillator();
        const f = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(195, t);
        osc.frequency.exponentialRampToValueAtTime(510, t + 0.2);
        f.type = 'bandpass';
        f.frequency.setValueAtTime(980, t);
        f.frequency.exponentialRampToValueAtTime(1650, t + 0.2);
        f.Q.setValueAtTime(3.0, t);
        g.gain.setValueAtTime(0.01, t);
        g.gain.linearRampToValueAtTime(0.3, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        osc.connect(f);
        f.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.27);
        break;
      }

      case 'uthaLe': {
        [0, 0.09, 0.18, 0.29].forEach((off, idx) => {
          const osc = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(idx % 2 === 0 ? 740 : 620, t + off);
          osc.frequency.exponentialRampToValueAtTime(520, t + off + 0.08);
          g.gain.setValueAtTime(0.15, t + off);
          g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.09);
          osc.connect(g);
          g.connect(out);
          osc.start(t + off);
          osc.stop(t + off + 0.1);
        });
        break;
      }

      case 'mauj': {
        const fanfare = [523.25, 659.25, 783.99, 1046.5];
        fanfare.forEach((freq, idx) => {
          const off = idx * 0.08;
          const osc = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t + off);
          g.gain.setValueAtTime(0.24, t + off);
          g.gain.exponentialRampToValueAtTime(0.001, t + off + (idx === 3 ? 0.34 : 0.11));
          osc.connect(g);
          g.connect(out);
          osc.start(t + off);
          osc.stop(t + off + (idx === 3 ? 0.36 : 0.13));
        });
        break;
      }

      case 'paisa': {
        const notes = [392, 369.99, 349.23, 329.63];
        notes.forEach((freq, idx) => {
          const off = idx * 0.2;
          const dur = idx === 3 ? 0.46 : 0.16;
          const osc = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t + off);
          if (idx === 3) osc.frequency.linearRampToValueAtTime(295, t + off + dur);
          g.gain.setValueAtTime(0.25, t + off);
          g.gain.exponentialRampToValueAtTime(0.001, t + off + dur);
          osc.connect(g);
          g.connect(out);
          osc.start(t + off);
          osc.stop(t + off + dur + 0.02);
        });
        break;
      }

      case 'chup': {
        const osc = this.ctx.createOscillator();
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(240, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.34);
        lfo.frequency.setValueAtTime(22, t);
        lfoGain.gain.setValueAtTime(65, t);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        g.gain.setValueAtTime(0.3, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(g);
        g.connect(out);
        lfo.start(t);
        osc.start(t);
        lfo.stop(t + 0.38);
        osc.stop(t + 0.38);
        break;
      }

      case 'gajab': {
        this.playDhol(true);
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(860, t + 0.06);
        osc.frequency.exponentialRampToValueAtTime(210, t + 0.32);
        g.gain.setValueAtTime(0.24, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(g);
        g.connect(out);
        osc.start(t + 0.06);
        osc.stop(t + 0.36);
        break;
      }
    }

    if (options?.notify !== false) {
      this.onMemePlayed?.(chosen.caption, chosen.id);
    }
    return chosen.caption;
  }

  // -------------------------------------------------------------
  // Rich Surroundings Ambience Engine (Crowded City & Indian Mela!)
  // -------------------------------------------------------------
  public startModeAmbience(mode: GameMode) {
    this.activeMode = mode;
    this.stopAmbience();
    if (this.isMuted) return;

    const out = this.getOutputNode();
    if (!out || !this.ctx) return;

    const ambGain = this.ctx.createGain();
    ambGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    ambGain.gain.linearRampToValueAtTime(1.0, this.ctx.currentTime + 0.65);
    ambGain.connect(out);
    this.ambienceGain = ambGain;

    if (mode === 'city') this.startCityAmbience(ambGain);
    else if (mode === 'village') this.startVillageAmbience(ambGain);
    else if (mode === 'rainy') this.startRainAmbience(ambGain);
    else if (mode === 'night') this.startNightAmbience(ambGain);
    else if (mode === 'mela') this.startMelaAmbience(ambGain);
  }

  public stopAmbience() {
    this.ambienceIntervals.forEach((id) => clearInterval(id));
    this.ambienceIntervals = [];

    const oldGain = this.ambienceGain;
    const oldNodes = [...this.ambienceNodes];
    this.ambienceGain = null;
    this.ambienceNodes = [];
    this.transformerGain = null;

    if (oldGain && this.ctx) {
      const t = this.ctx.currentTime;
      oldGain.gain.cancelScheduledValues(t);
      oldGain.gain.setValueAtTime(Math.max(0.001, oldGain.gain.value), t);
      oldGain.gain.linearRampToValueAtTime(0.0001, t + 0.35);
      window.setTimeout(() => {
        oldNodes.forEach((n) => {
          try {
            n.stop();
            n.disconnect();
          } catch {}
        });
        try {
          oldGain.disconnect();
        } catch {}
      }, 420);
    } else {
      oldNodes.forEach((n) => {
        try {
          n.stop();
          n.disconnect();
        } catch {}
      });
    }
  }

  private createNoiseBuffer(durationSec: number, type: 'white' | 'pink' | 'brown' = 'white'): AudioBuffer | null {
    if (!this.ctx) return null;
    const len = Math.floor(this.ctx.sampleRate * durationSec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);

    if (type === 'brown') {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        data[i] = ((last + 0.02 * w) / 1.02) * 2.4;
        last = data[i] / 2.4;
      }
    } else if (type === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.08;
        b6 = w * 0.115926;
      }
    } else {
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.4;
      }
    }
    return buf;
  }

  private attachLoopBed(bus: GainNode, type: 'white' | 'pink' | 'brown', filterFreq: number, filterType: BiquadFilterType, vol: number) {
    if (!this.ctx) return;
    const buf = this.createNoiseBuffer(3.2, type);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, this.ctx.currentTime);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, this.ctx.currentTime);

    src.connect(filter);
    filter.connect(g);
    g.connect(bus);
    src.start();
    this.ambienceNodes.push(src);
  }

  private attachCrowdMurmurBed(bus: GainNode, baseVol: number) {
    if (!this.ctx) return;
    const buf = this.createNoiseBuffer(3.6, 'pink');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(760, this.ctx.currentTime);
    bp.Q.setValueAtTime(1.4, this.ctx.currentTime);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(baseVol, this.ctx.currentTime);

    // LFO modulation makes the crowd noise rise and fall organically like bustling Indian market chatter!
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.setValueAtTime(2.6, this.ctx.currentTime);
    lfoGain.gain.setValueAtTime(baseVol * 0.45, this.ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);

    src.connect(bp);
    bp.connect(g);
    g.connect(bus);
    src.start();
    lfo.start();
    this.ambienceNodes.push(src, lfo);
  }

  // 1. CITY CHOWK: Crowded Bazaar Murmur + Urban Traffic + Frequent Auto/Scooter Horns!
  private startCityAmbience(bus: GainNode) {
    this.attachLoopBed(bus, 'brown', 320, 'lowpass', 0.19);
    this.attachCrowdMurmurBed(bus, 0.22);
    this.playCityHorn(0);

    const hornTimer = window.setInterval(() => {
      if (!this.isMuted && this.activeMode === 'city' && Math.random() > 0.2) {
        this.playCityHorn();
      }
    }, 1750);

    this.ambienceIntervals.push(hornTimer);
  }

  // 2. UP/BIHAR GAON: Field breeze + 7 bird voices + distant Mandir Ghanti!
  private startVillageAmbience(bus: GainNode) {
    this.attachLoopBed(bus, 'pink', 440, 'lowpass', 0.09);
    this.playBirdChirp(0);

    const birdTimer = window.setInterval(() => {
      if (!this.isMuted) {
        this.playBirdChirp();
        if (Math.random() > 0.55) {
          window.setTimeout(() => {
            if (!this.isMuted && this.activeMode === 'village') this.playBirdChirp();
          }, 550);
        }
      }
    }, 2100);

    const bellTimer = window.setInterval(() => {
      if (!this.isMuted && this.activeMode === 'village' && Math.random() > 0.35) {
        this.playTempleBell();
      }
    }, 6500);

    this.ambienceIntervals.push(birdTimer, bellTimer);
  }

  // 3. RAINY KICHAD: Lush monsoon baarish + pattering texture
  private startRainAmbience(bus: GainNode) {
    this.attachLoopBed(bus, 'pink', 1900, 'lowpass', 0.32);
    this.attachLoopBed(bus, 'white', 3400, 'bandpass', 0.07);
  }

  // 4. CITY NIGHT: Crickets + quiet night breeze + transformer hum
  private startNightAmbience(bus: GainNode) {
    this.attachLoopBed(bus, 'pink', 360, 'lowpass', 0.05);

    if (this.ctx) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(100, this.ctx.currentTime);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(210, this.ctx.currentTime);
      g.gain.setValueAtTime(0.035, this.ctx.currentTime);
      osc.connect(lp);
      lp.connect(g);
      g.connect(bus);
      osc.start();
      this.ambienceNodes.push(osc);
      this.transformerGain = g;
    }

    const cricketTimer = window.setInterval(() => {
      if (!this.isMuted) this.playCricketChirp();
    }, 2300);
    this.ambienceIntervals.push(cricketTimer);
  }

  // 5. INDIAN MELA: Bustling Fairground Crowd + Dholak/Dhol Rhythm + Festive Mela Bansuri Tune + Fireworks!
  private startMelaAmbience(bus: GainNode) {
    this.attachLoopBed(bus, 'brown', 380, 'lowpass', 0.12);
    this.attachCrowdMurmurBed(bus, 0.24);

    let beat = 0;
    const dholTimer = window.setInterval(() => {
      if (this.isMuted || this.activeMode !== 'mela') return;
      const pattern = [1, 0.45, 0.75, 0.5, 1, 0.6, 0.85, 0.4];
      const strength = pattern[beat % pattern.length];
      this.playDholPulse(beat % 4 === 0, strength * 0.26);
      beat++;
    }, 250);

    // Joyous Mela Bansuri / Shehnai pentatonic motif!
    let noteIdx = 0;
    const melaScale = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33];
    const fluteTimer = window.setInterval(() => {
      if (this.isMuted || this.activeMode !== 'mela') return;
      if (Math.random() > 0.18) {
        const freq = melaScale[noteIdx % melaScale.length];
        this.playMelaFluteNote(freq);
        noteIdx++;
      }
    }, 420);

    const fireworkTimer = window.setInterval(() => {
      if (!this.isMuted && this.activeMode === 'mela' && Math.random() > 0.35) {
        this.playFireworkPop();
      }
    }, 2200);

    this.ambienceIntervals.push(dholTimer, fluteTimer, fireworkTimer);
  }

  private playMelaFluteNote(freq: number) {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const vib = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    const g = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    vib.frequency.setValueAtTime(5.5, t);
    vibGain.gain.setValueAtTime(6, t);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

    osc.connect(g);
    g.connect(out);
    vib.start(t);
    osc.start(t);
    vib.stop(t + 0.38);
    osc.stop(t + 0.38);
  }

  private playDholPulse(isBig: boolean, vol: number) {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isBig ? 128 : 225, t);
    osc.frequency.exponentialRampToValueAtTime(isBig ? 42 : 110, t + 0.13);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  public playFireworkPop() {
    if (this.isMuted || !this.canPlay('firework', 220)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 + Math.random() * 60, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.24);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.28);

    const buf = this.createNoiseBuffer(0.28, 'white');
    if (buf) {
      const n = this.ctx.createBufferSource();
      n.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 + Math.random() * 1400, t);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      n.start(t);
    }
  }

  public playTempleBell() {
    if (this.isMuted || !this.canPlay('bell', 1200)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;

    [660, 1324, 1980].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const peak = i === 0 ? 0.14 : i === 1 ? 0.08 : 0.04;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 2.2 - i * 0.4);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 2.3);
    });
  }

  public playBirdChirp(forcedType?: number) {
    if (this.isMuted || !this.canPlay('bird', 180)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;

    const t = this.ctx.currentTime;
    const birdType = forcedType !== undefined ? forcedType : Math.floor(Math.random() * 7);

    if (birdType === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(780, t);
      osc.frequency.exponentialRampToValueAtTime(1620, t + 0.19);
      osc.frequency.setValueAtTime(920, t + 0.25);
      osc.frequency.exponentialRampToValueAtTime(1920, t + 0.48);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.58);
    } else if (birdType === 1) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2450, t);
      osc.frequency.exponentialRampToValueAtTime(3550, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(2050, t + 0.1);
      osc.frequency.exponentialRampToValueAtTime(3700, t + 0.16);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.26);
    } else if (birdType === 2) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1120, t);
      osc.frequency.exponentialRampToValueAtTime(1480, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.5);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.56);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.58);
    } else if (birdType === 3) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(270, t);
      osc.frequency.exponentialRampToValueAtTime(215, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(310, t + 0.28);
      osc.frequency.exponentialRampToValueAtTime(195, t + 0.45);
      gain.gain.setValueAtTime(0.01, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.55);
    } else if (birdType === 4) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(460, t);
      osc.frequency.linearRampToValueAtTime(790, t + 0.12);
      osc.frequency.linearRampToValueAtTime(980, t + 0.3);
      osc.frequency.exponentialRampToValueAtTime(610, t + 0.58);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.64);
    } else if (birdType === 5) {
      [0, 0.22].forEach((offset) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(520, t + offset);
        osc.frequency.exponentialRampToValueAtTime(340, t + offset + 0.16);
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1180, t + offset);
        gain.gain.setValueAtTime(0.001, t + offset);
        gain.gain.linearRampToValueAtTime(0.11, t + offset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.18);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(t + offset);
        osc.stop(t + offset + 0.2);
      });
    } else {
      [0, 0.12, 0.24].forEach((offset, i) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(2600 + i * 250, t + offset);
        osc.frequency.exponentialRampToValueAtTime(1950 + i * 180, t + offset + 0.09);
        gain.gain.setValueAtTime(0.001, t + offset);
        gain.gain.linearRampToValueAtTime(0.09, t + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.1);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t + offset);
        osc.stop(t + offset + 0.11);
      });
    }
  }

  public playCityHorn(forcedChoice?: number) {
    if (this.isMuted || !this.canPlay('cityHorn', 280)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;

    const t = this.ctx.currentTime;
    const c = forcedChoice !== undefined ? forcedChoice : Math.floor(Math.random() * 4);

    if (c === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const f = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(680, t);
      osc.frequency.setValueAtTime(740, t + 0.13);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1400, t);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.setValueAtTime(0.001, t + 0.08);
      gain.gain.setValueAtTime(0.08, t + 0.13);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(f);
      f.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.28);
    } else if (c === 1) {
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const f = this.ctx.createBiquadFilter();
      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.setValueAtTime(340, t);
      o2.frequency.setValueAtTime(450, t);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1250, t);
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o1.connect(f);
      o2.connect(f);
      f.connect(g);
      g.connect(out);
      o1.start(t);
      o2.start(t);
      o1.stop(t + 0.44);
      o2.stop(t + 0.44);
    } else if (c === 2) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const f = this.ctx.createBiquadFilter();
      osc.type = 'square';
      osc.frequency.setValueAtTime(490, t);
      f.type = 'bandpass';
      f.frequency.setValueAtTime(980, t);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(f);
      f.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    } else {
      [0, 0.14].forEach((offset) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2200, t + offset);
        g.gain.setValueAtTime(0.07, t + offset);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.18);
        osc.connect(g);
        g.connect(out);
        osc.start(t + offset);
        osc.stop(t + offset + 0.2);
      });
    }
  }

  private playCricketChirp() {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    [0, 0.08, 0.16].forEach((offset) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(4350 + (Math.random() - 0.5) * 300, t + offset);
      g.gain.setValueAtTime(0.001, t + offset);
      g.gain.linearRampToValueAtTime(0.032, t + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.065);
      osc.connect(g);
      g.connect(out);
      osc.start(t + offset);
      osc.stop(t + offset + 0.07);
    });
  }

  public setTransformerHumActive(active: boolean) {
    if (!this.transformerGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.transformerGain.gain.cancelScheduledValues(t);
    this.transformerGain.gain.setTargetAtTime(active ? 0.035 : 0.0001, t, 0.12);
  }

  public playBlackoutSound() {
    if (this.isMuted || !this.canPlay('blackout', 800)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;

    this.setTransformerHumActive(false);
    const t = this.ctx.currentTime;

    [0, 0.09, 0.19, 0.31].forEach((offset, idx) => {
      if (!this.ctx) return;
      const dur = idx === 3 ? 0.18 : 0.07;
      const buf = this.createNoiseBuffer(dur, 'white');
      if (!buf) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 + idx * 420, t + offset);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(idx === 3 ? 0.6 : 0.44, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(t + offset);
    });

    const snap = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    snap.type = 'square';
    snap.frequency.setValueAtTime(920, t + 0.33);
    snap.frequency.exponentialRampToValueAtTime(85, t + 0.42);
    sg.gain.setValueAtTime(0.45, t + 0.33);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    snap.connect(sg);
    sg.connect(out);
    snap.start(t + 0.33);
    snap.stop(t + 0.45);

    const down = this.ctx.createOscillator();
    const dlp = this.ctx.createBiquadFilter();
    const dg = this.ctx.createGain();
    down.type = 'sawtooth';
    down.frequency.setValueAtTime(160, t + 0.35);
    down.frequency.exponentialRampToValueAtTime(22, t + 1.45);
    dlp.type = 'lowpass';
    dlp.frequency.setValueAtTime(580, t + 0.35);
    dg.gain.setValueAtTime(0.32, t + 0.35);
    dg.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    down.connect(dlp);
    dlp.connect(dg);
    dg.connect(out);
    down.start(t + 0.35);
    down.stop(t + 1.52);

    window.setTimeout(() => {
      if (!this.isMuted) this.playMemeSound('dhoom', { cooldownMs: 1200 });
    }, 340);
  }

  public playPowerRestored() {
    if (this.isMuted) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(60, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.35);
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.58);
    this.setTransformerHumActive(true);
  }

  public playCrowdCommotion() {
    if (this.isMuted || !this.canPlay('commotion', 500)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const buf = this.createNoiseBuffer(0.9, 'white');
    if (buf) {
      const n = this.ctx.createBufferSource();
      n.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(800, t);
      bp.Q.setValueAtTime(2.8, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.88);
      n.connect(bp);
      bp.connect(g);
      g.connect(out);
      n.start(t);
    }
  }

  public playSurpriseCrash() {
    if (this.isMuted || !this.canPlay('crash', 400)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(720, t);
    osc.frequency.exponentialRampToValueAtTime(100, t + 0.45);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.52);
  }

  public playPowerUp() {
    if (this.isMuted || !this.canPlay('powerup', 120)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.055);
      g.gain.setValueAtTime(0.001, t + i * 0.055);
      g.gain.linearRampToValueAtTime(0.22, t + i * 0.055 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.2);
      osc.connect(g);
      g.connect(out);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.22);
    });
  }

  public playThrow(type: 'hawai' | 'rocket' | 'triple' | 'bomb') {
    if (this.isMuted || !this.canPlay('throw', 75)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (type === 'rocket') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(580, t + 0.18);
      g.gain.setValueAtTime(0.26, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    } else if (type === 'triple') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(450, t);
      osc.frequency.exponentialRampToValueAtTime(900, t + 0.1);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, t);
      osc.frequency.exponentialRampToValueAtTime(680, t + 0.08);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.16);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    }
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  public playHit(combo: number = 1) {
    if (this.isMuted || !this.canPlay('hit', 65)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;

    const t = this.ctx.currentTime;
    const buf = this.createNoiseBuffer(0.09, 'white');
    if (buf) {
      const n = this.ctx.createBufferSource();
      n.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600 + Math.min(combo * 140, 1400), t);
      bp.Q.setValueAtTime(2.4, t);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.42, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      n.start(t);
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220 + Math.min(combo * 28, 200), t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.14);
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playMobBeat(isDark: boolean = false) {
    if (this.isMuted || !this.canPlay('mobBeat', 140)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isDark ? 165 : 125, t);
    osc.frequency.linearRampToValueAtTime(isDark ? 42 : 58, t + 0.11);
    g.gain.setValueAtTime(isDark ? 0.52 : 0.36, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playEscape() {
    if (this.isMuted || !this.canPlay('escape', 250)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.45);
    g.gain.setValueAtTime(0.38, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.62);
    this.playDhol(true);
  }

  public playBomb() {
    if (this.isMuted || !this.canPlay('bomb', 120)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.5);
    g.gain.setValueAtTime(0.75, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.6);

    const buf = this.createNoiseBuffer(0.45, 'white');
    if (buf) {
      const n = this.ctx.createBufferSource();
      n.buffer = buf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(200, t + 0.45);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.55, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      n.connect(lp);
      lp.connect(ng);
      ng.connect(out);
      n.start(t);
    }
  }

  public playHorn() {
    if (this.isMuted || !this.canPlay('horn', 140)) return;
    this.playCityHorn(1);
  }

  public playDhol(isBig: boolean = false) {
    if (this.isMuted || !this.canPlay('dhol', 55)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isBig ? 130 : 95, t);
    osc.frequency.exponentialRampToValueAtTime(35, t + (isBig ? 0.3 : 0.2));
    g.gain.setValueAtTime(isBig ? 0.62 : 0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isBig ? 0.34 : 0.24));
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  public playThunder() {
    if (this.isMuted || !this.canPlay('thunder', 500)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;

    const crackBuf = this.createNoiseBuffer(0.16, 'white');
    if (crackBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = crackBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.72, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(t);
    }

    const len = Math.floor(this.ctx.sampleRate * 2.7);
    const rBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const rd = rBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;
      const p = i / len;
      rd[i] = last * 5.0 * Math.exp(-p * 2.5) * (0.72 + 0.28 * Math.sin(p * Math.PI * 6.5));
    }
    const rSrc = this.ctx.createBufferSource();
    rSrc.buffer = rBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(85, t + 2.5);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.01, t);
    rg.gain.linearRampToValueAtTime(0.75, t + 0.08);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 2.7);
    rSrc.connect(lp);
    lp.connect(rg);
    rg.connect(out);
    rSrc.start(t + 0.03);
  }

  public playMudSplash() {
    if (this.isMuted || !this.canPlay('mud', 180)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(80, t + 0.18);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  public playWaterSplash(intensity: number = 1.0) {
    if (this.isMuted || !this.canPlay('waterSplash', 110)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const vol = Math.max(0.14, Math.min(0.45, 0.26 * intensity));

    // 1. Crisp water spray noise burst
    const nBuf = this.createNoiseBuffer(0.22, 'white');
    if (nBuf) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = nBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1950, t);
      bp.frequency.exponentialRampToValueAtTime(520, t + 0.2);
      bp.Q.setValueAtTime(0.95, t);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      nSrc.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      nSrc.start(t);
      nSrc.stop(t + 0.22);
    }

    // 2. Resonant liquid bubble plink (chup-bloop!)
    const bubble = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bubble.type = 'sine';
    const baseF = 290 + Math.random() * 140;
    bubble.frequency.setValueAtTime(baseF, t + 0.02);
    bubble.frequency.exponentialRampToValueAtTime(baseF * 2.25, t + 0.13);
    bg.gain.setValueAtTime(0.001, t + 0.02);
    bg.gain.linearRampToValueAtTime(vol * 0.65, t + 0.045);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    bubble.connect(bg);
    bg.connect(out);
    bubble.start(t + 0.02);
    bubble.stop(t + 0.16);
  }

  public playBlueZoneTick() {
    if (this.isMuted || !this.canPlay('blueZone', 700)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.14);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  public playObstacleCrash() {
    if (this.isMuted || !this.canPlay('obsCrash', 260)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.26);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  public playBalloonPop() {
    if (this.isMuted || !this.canPlay('balloonPop', 40)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;

    // Snappy pitch-drop pop
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520 + Math.random() * 140, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.085);
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.1);

    // Crisp latex snap noise burst
    const nBuf = this.createNoiseBuffer(0.06, 'white');
    if (nBuf) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = nBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, t);
      bp.Q.setValueAtTime(1.1, t);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.36, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      nSrc.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      nSrc.start(t);
      nSrc.stop(t + 0.06);
    }
  }

  public playCartoonFallWhistle() {
    if (this.isMuted || !this.canPlay('fallWhistle', 900)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.72);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(12, t);
    lfoGain.gain.setValueAtTime(34, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.76);

    osc.connect(g);
    g.connect(out);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.78);
    lfo.stop(t + 0.78);
  }

  public playCartoonSplatBoing() {
    if (this.isMuted || !this.canPlay('splatBoing', 350)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t = this.ctx.currentTime;

    // Low slapstick thud
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(155, t);
    thud.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    tg.gain.setValueAtTime(0.55, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    thud.connect(tg);
    tg.connect(out);
    thud.start(t);
    thud.stop(t + 0.2);

    // Comic springy boing wobble
    const boing = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    const bg = this.ctx.createGain();
    boing.type = 'sine';
    boing.frequency.setValueAtTime(190, t + 0.06);
    boing.frequency.exponentialRampToValueAtTime(420, t + 0.16);
    boing.frequency.exponentialRampToValueAtTime(210, t + 0.44);
    lfo.frequency.setValueAtTime(22, t + 0.06);
    lg.gain.setValueAtTime(48, t + 0.06);
    lfo.connect(lg);
    lg.connect(boing.frequency);
    bg.gain.setValueAtTime(0.001, t + 0.06);
    bg.gain.linearRampToValueAtTime(0.28, t + 0.09);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    boing.connect(bg);
    bg.connect(out);
    boing.start(t + 0.06);
    lfo.start(t + 0.06);
    boing.stop(t + 0.5);
    lfo.stop(t + 0.5);
  }

  public playCartoonCrowdLaugh() {
    if (this.isMuted || !this.canPlay('crowdLaugh', 1400)) return;
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const baseT = this.ctx.currentTime + 0.08;

    // 3 overlapping playful cartoon chuckle voices (ha-ha-ha!)
    const voices = [
      { delay: 0, pitch: 440, count: 4, step: 0.11 },
      { delay: 0.14, pitch: 580, count: 4, step: 0.095 },
      { delay: 0.28, pitch: 310, count: 3, step: 0.13 },
    ];
    voices.forEach((v) => {
      for (let i = 0; i < v.count; i++) {
        const st = baseT + v.delay + i * v.step;
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = 'triangle';
        const p = v.pitch * (1 - i * 0.05) + (Math.random() - 0.5) * 35;
        osc.frequency.setValueAtTime(p, st);
        osc.frequency.exponentialRampToValueAtTime(p * 1.18, st + 0.035);
        osc.frequency.exponentialRampToValueAtTime(p * 0.85, st + 0.085);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.11, st + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
        osc.connect(g);
        g.connect(out);
        osc.start(st);
        osc.stop(st + 0.095);
      }
    });
  }
}

export const soundManager = new SoundManager();
