/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { soundManager } from '../audio/SoundManager';
import { INDIAN_MEME_SOUNDS, MEME_DIALOGUES, MemeDialogue } from './types';

interface MemeSoundModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type FilterTab = 'real' | 'hit' | 'miss' | 'pending' | 'sfx';

export const MemeSoundModal: React.FC<MemeSoundModalProps> = ({ isOpen, onClose }) => {
  const [memeEnabled, setMemeEnabled] = useState(soundManager.getMemeEnabled());
  const [voiceEnabled, setVoiceEnabled] = useState(soundManager.getVoiceEnabled());
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [tab, setTab] = useState<FilterTab>('real');
  const [search, setSearch] = useState('');
  const [activeCaption, setActiveCaption] = useState<string>('Tap any active meme clip to hear it!');

  useEffect(() => {
    if (isOpen) {
      soundManager.unlock();
      setMemeEnabled(soundManager.getMemeEnabled());
      setVoiceEnabled(soundManager.getVoiceEnabled());
      setIsMuted(soundManager.getMuted());
    }
  }, [isOpen]);

  const enabledMemes = useMemo(
    () => MEME_DIALOGUES.filter((m) => m.enabled !== false && Boolean(m.audioUrl)),
    []
  );
  const pendingMemes = useMemo(
    () => MEME_DIALOGUES.filter((m) => m.enabled === false || !m.audioUrl),
    []
  );

  const filteredMemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base =
      tab === 'pending'
        ? pendingMemes
        : tab === 'hit'
        ? enabledMemes.filter((m) => m.role === 'hit' || m.role === 'both')
        : tab === 'miss'
        ? enabledMemes.filter((m) => m.role === 'miss' || m.role === 'both')
        : enabledMemes;

    return base.filter(
      (m) => !q || m.text.toLowerCase().includes(q) || String(m.id).includes(q)
    );
  }, [tab, search, enabledMemes, pendingMemes]);

  if (!isOpen) return null;

  const toggleMeme = () => {
    const next = !memeEnabled;
    soundManager.setMemeEnabled(next);
    setMemeEnabled(next);
  };

  const toggleVoice = () => {
    const next = !voiceEnabled;
    soundManager.setVoiceEnabled(next);
    setVoiceEnabled(next);
  };

  const toggleMute = () => {
    const next = soundManager.toggleMute();
    setIsMuted(next);
  };

  const playMemeItem = (m: MemeDialogue) => {
    if (m.enabled === false || !m.audioUrl) return;
    soundManager.unlock();
    soundManager.playMemeDialogueById(m.id, { force: true, notifyMeme: false });
    setActiveCaption(
      voiceEnabled ? `🎵 ${m.text}` : `Turn 🗣️ Voice ON to hear meme audio`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75">
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-3.5 sm:p-5 text-[#1a1423]">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b-2 border-[#1a1423] pb-2.5 mb-2.5">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-extrabold text-[#ff3b30]">
              😂 Real Indian Meme Soundboard
            </h2>
            <p className="text-[11px] sm:text-xs font-semibold text-[#5c4d7d]">
              {enabledMemes.length} Active Real Clips (unexpected timing!) · {pendingMemes.length} Disabled (audio pending)
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl border-2 border-[#1a1423] bg-[#ffd166] font-extrabold text-sm hover:bg-[#ffbe0b] cursor-pointer shrink-0"
            aria-label="Close meme soundboard"
          >
            ✕
          </button>
        </div>

        {/* Audio Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={toggleVoice}
              className={`px-2.5 py-1 rounded-xl border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                voiceEnabled ? 'bg-[#06d6a0]' : 'bg-gray-200'
              }`}
            >
              {voiceEnabled ? '🗣️ Meme Voices: ON' : '🗣️ Meme Voices: OFF'}
            </button>
            <button
              onClick={toggleMeme}
              className={`px-2.5 py-1 rounded-xl border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                memeEnabled ? 'bg-[#ffd166]' : 'bg-gray-200'
              }`}
            >
              {memeEnabled ? '😂 Synth SFX: ON' : '😂 Synth SFX: OFF'}
            </button>
            <button
              onClick={toggleMute}
              className={`px-2.5 py-1 rounded-xl border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                !isMuted ? 'bg-sky-200' : 'bg-rose-200'
              }`}
            >
              {isMuted ? '🔇 Muted' : '🔊 Audio ON'}
            </button>
          </div>
          <span className="text-[11px] font-bold text-[#0b7285] truncate max-w-[260px]">
            {activeCaption}
          </span>
        </div>

        {/* Filter Tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setTab('real')}
              className={`px-2.5 py-1 rounded-lg border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                tab === 'real' ? 'bg-emerald-500 text-white' : 'bg-white'
              }`}
            >
              🎵 Active ({enabledMemes.length})
            </button>
            <button
              onClick={() => setTab('hit')}
              className={`px-2.5 py-1 rounded-lg border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                tab === 'hit' ? 'bg-rose-500 text-white' : 'bg-white'
              }`}
            >
              💥 Hit Clips
            </button>
            <button
              onClick={() => setTab('miss')}
              className={`px-2.5 py-1 rounded-lg border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                tab === 'miss' ? 'bg-sky-500 text-white' : 'bg-white'
              }`}
            >
              🤖 Miss (System)
            </button>
            <button
              onClick={() => setTab('pending')}
              className={`px-2.5 py-1 rounded-lg border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                tab === 'pending' ? 'bg-gray-700 text-white' : 'bg-white'
              }`}
            >
              🔒 Disabled ({pendingMemes.length})
            </button>
            <button
              onClick={() => setTab('sfx')}
              className={`px-2.5 py-1 rounded-lg border-2 border-[#1a1423] text-[11px] font-extrabold cursor-pointer ${
                tab === 'sfx' ? 'bg-purple-600 text-white' : 'bg-white'
              }`}
            >
              🎹 Synth SFX
            </button>
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search meme..."
            className="px-3 py-1 rounded-xl border-2 border-[#1a1423] bg-white text-xs font-bold outline-none focus:border-[#ff5400] sm:w-40"
          />
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto pr-1 flex-1 space-y-2 min-h-[220px]">
          {tab !== 'sfx' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredMemes.map((m) => {
                const isEnabled = m.enabled !== false && Boolean(m.audioUrl);
                return (
                  <button
                    key={m.id}
                    disabled={!isEnabled}
                    onClick={() => playMemeItem(m)}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border-2 border-[#1a1423] text-left transition-colors ${
                      isEnabled
                        ? 'bg-emerald-50 hover:bg-[#ffd166] active:translate-y-0.5 shadow-[0_3px_0_#1a1423] cursor-pointer'
                        : 'bg-gray-200/80 opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1 mb-0.5">
                        <span className="px-1.5 py-0.2 rounded bg-[#1a1423] text-[#ffd166] text-[9px] font-extrabold">
                          #{m.id}
                        </span>
                        {isEnabled ? (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                            🎵 ACTIVE MP3
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded bg-gray-600 text-white text-[9px] font-extrabold">
                            🔒 DISABLED (AUDIO PENDING)
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-extrabold ${
                            m.role === 'miss'
                              ? 'bg-sky-100 text-sky-800'
                              : m.role === 'hit'
                              ? 'bg-rose-100 text-rose-800'
                              : m.role === 'intro'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {m.role === 'miss'
                            ? '🤖 MISS'
                            : m.role === 'hit'
                            ? '💥 HIT'
                            : m.role === 'intro'
                            ? '🎬 INTRO'
                            : '🎭 BOTH'}
                        </span>
                      </div>
                      <div className="font-extrabold text-xs sm:text-sm text-[#1a1423] leading-snug">
                        {m.text}
                      </div>
                    </div>
                    <span
                      className={`w-7 h-7 rounded-full border-2 border-[#1a1423] flex items-center justify-center text-xs shrink-0 ${
                        isEnabled ? 'bg-[#06d6a0]' : 'bg-gray-300'
                      }`}
                    >
                      {isEnabled ? '▶' : '🔒'}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {INDIAN_MEME_SOUNDS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    soundManager.unlock();
                    const cap = soundManager.playMemeSound(m.id, { force: true, notify: false });
                    if (cap) setActiveCaption(cap);
                  }}
                  className="flex items-center gap-2 p-2.5 rounded-2xl border-2 border-[#1a1423] bg-white hover:bg-[#ffd166] text-left shadow-[0_2px_0_#1a1423] cursor-pointer"
                >
                  <span className="text-xl shrink-0">{m.emoji}</span>
                  <div className="min-w-0">
                    <div className="font-extrabold text-xs truncate">{m.title}</div>
                    <div className="text-[10px] font-semibold text-[#5c4d7d] truncate">
                      {m.triggerHint}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Surroundings SFX Quick Testers */}
        <div className="mt-2.5 pt-2 border-t-2 border-[#1a1423]/20">
          <div className="text-[10px] font-extrabold text-[#5c4d7d] mb-1.5">
            Map Surroundings SFX Preview (City Crowd · Gaon Birds · Rain · Night Cut · Mela Dhol/Flute)
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            <button onClick={() => { soundManager.unlock(); soundManager.playCityHorn(); }} className="px-2 py-1 rounded-xl border-2 border-[#1a1423] bg-amber-100 text-[10px] font-extrabold cursor-pointer">🏙️ Horn</button>
            <button onClick={() => { soundManager.unlock(); soundManager.playBirdChirp(); }} className="px-2 py-1 rounded-xl border-2 border-[#1a1423] bg-emerald-100 text-[10px] font-extrabold cursor-pointer">🦚 Bird</button>
            <button onClick={() => { soundManager.unlock(); soundManager.playTempleBell(); }} className="px-2 py-1 rounded-xl border-2 border-[#1a1423] bg-yellow-100 text-[10px] font-extrabold cursor-pointer">🔔 Bell</button>
            <button onClick={() => { soundManager.unlock(); soundManager.playThunder(); }} className="px-2 py-1 rounded-xl border-2 border-[#1a1423] bg-slate-200 text-[10px] font-extrabold cursor-pointer">⛈️ Thunder</button>
            <button onClick={() => { soundManager.unlock(); soundManager.playBlackoutSound(); }} className="px-2 py-1 rounded-xl border-2 border-[#1a1423] bg-indigo-100 text-[10px] font-extrabold cursor-pointer">⚡ Cut</button>
            <button onClick={() => { soundManager.unlock(); soundManager.playFireworkPop(); soundManager.playDhol(false); }} className="px-2 py-1 rounded-xl border-2 border-[#1a1423] bg-orange-100 text-[10px] font-extrabold cursor-pointer">🎪 Mela</button>
          </div>
        </div>

        <div className="flex justify-end mt-2.5 pt-2 border-t-2 border-[#1a1423]">
          <button
            onClick={onClose}
            className="px-6 py-1.5 bg-[#ffd166] text-[#1a1423] border-2 border-[#1a1423] rounded-xl font-extrabold text-sm shadow-[0_3px_0_#1a1423] hover:bg-[#ffbe0b] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
