/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundManager } from './audio/SoundManager';
import { GameWorld } from './game/GameWorld';
import { HUD } from './game/HUD';
import {
  getFunnyRankTitle,
  getLeaderboard,
  getSavedPlayerName,
  recordLeaderboardScore,
} from './game/leaderboard';
import { LeaderboardModal } from './game/LeaderboardModal';
import { MapModal } from './game/MapModal';
import { MemeSoundModal } from './game/MemeSoundModal';
import { GameMode, GameStats, getLevelConfig, LevelConfig, LEVEL_SPECS, MAPS } from './game/types';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const gameWorldRef = useRef<GameWorld | null>(null);
  const runSavedRef = useRef<boolean>(false);

  const [gameState, setGameState] = useState<'title' | 'playing' | 'level_clear' | 'time_up' | 'game_over'>('title');
  const [selectedMap, setSelectedMap] = useState<GameMode>('city');
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [clearedLevel, setClearedLevel] = useState<LevelConfig | null>(null);
  const [playerName, setPlayerName] = useState<string>(getSavedPlayerName());
  const [topScore, setTopScore] = useState<number>(() => getLeaderboard()[0]?.score ?? 0);

  const initialConfig = getLevelConfig('city', 1);
  const [stats, setStats] = useState<GameStats>({
    score: 0,
    bestScore: 0,
    hits: 0,
    mobEscapes: 0,
    crashes: 0,
    combo: 0,
    comboTimer: 0,
    comboMultiplier: 1,
    mapId: 'city',
    level: 1,
    levelHits: 0,
    levelGoal: initialConfig.goalHits,
    kutaiDmg: initialConfig.kutaiDmg,
    crowdCount: initialConfig.crowdCount,
    matchTimeLeft: 300,
  });

  const [isMemeModalOpen, setIsMemeModalOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);

  const selectedMapInfo = MAPS.find((m) => m.id === selectedMap) || MAPS[0];

  const saveScoreOnce = useCallback((finalStats: GameStats) => {
    if (runSavedRef.current || finalStats.score <= 0) return;
    runSavedRef.current = true;
    const updated = recordLeaderboardScore(finalStats, getSavedPlayerName());
    setTopScore(updated[0]?.score ?? finalStats.score);
  }, []);

  // Initialize Canvas & GameWorld once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const canvas = document.createElement('canvas');
    canvas.id = 'gameCanvas';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const world = new GameWorld(canvas, 'city', 1);
    gameWorldRef.current = world;

    world.onStatsChange = (newStats) => {
      setStats({ ...newStats });
    };

    world.onLevelClear = (lvl, finalStats) => {
      setStats({ ...finalStats });
      setClearedLevel(lvl);
      setGameState('level_clear');
      soundManager.playDhol(true);
    };

    world.onTimeUp = (finalStats) => {
      setStats({ ...finalStats });
      saveScoreOnce(finalStats);
      setGameState('time_up');
      soundManager.playDhol(true);
    };

    world.onGameOver = (finalStats) => {
      setStats({ ...finalStats });
      saveScoreOnce(finalStats);
      setGameState('game_over');
      soundManager.playThunder();
    };

    return () => {
      world.destroy();
      gameWorldRef.current = null;
      if (container.contains(canvas)) {
        container.removeChild(canvas);
      }
    };
  }, [saveScoreOnce]);

  const handleSelectMap = useCallback(
    (mapId: GameMode, startPlaying: boolean = false, levelNum: number = 1) => {
      setSelectedMap(mapId);
      setSelectedLevel(levelNum);
      if (startPlaying) {
        runSavedRef.current = false;
      }
      if (gameWorldRef.current) {
        gameWorldRef.current.loadMapLevel(mapId, levelNum, startPlaying, false);
      }
      if (startPlaying) {
        soundManager.unlock();
        soundManager.playDhol(true);
        setClearedLevel(null);
        setGameState('playing');
      }
    },
    []
  );

  const handleModeChange = useCallback(
    (mode: GameMode) => {
      handleSelectMap(mode, gameState === 'playing', 1);
    },
    [gameState, handleSelectMap]
  );

  const startGame = useCallback(() => {
    handleSelectMap(selectedMap, true, 1);
  }, [handleSelectMap, selectedMap]);

  const restartGame = useCallback(() => {
    runSavedRef.current = false;
    soundManager.unlock();
    soundManager.playDhol(true);
    setClearedLevel(null);
    setSelectedLevel(1);
    setGameState('playing');
    if (gameWorldRef.current) {
      gameWorldRef.current.loadMapLevel(selectedMap, 1, true, false);
    }
  }, [selectedMap]);

  const startNextLevel = useCallback(() => {
    const currentId = clearedLevel?.id ?? selectedLevel;
    const mapId = clearedLevel?.mode ?? selectedMap;
    if (currentId < 5) {
      const nextLvl = currentId + 1;
      setSelectedLevel(nextLvl);
      soundManager.unlock();
      soundManager.playDhol(true);
      setClearedLevel(null);
      setGameState('playing');
      if (gameWorldRef.current) {
        gameWorldRef.current.loadMapLevel(mapId, nextLvl, true, true);
      }
    } else {
      const idx = MAPS.findIndex((m) => m.id === mapId);
      const nextMap = MAPS[(idx + 1) % MAPS.length].id;
      setSelectedMap(nextMap);
      setSelectedLevel(1);
      soundManager.unlock();
      soundManager.playDhol(true);
      setClearedLevel(null);
      setGameState('playing');
      if (gameWorldRef.current) {
        gameWorldRef.current.loadMapLevel(nextMap, 1, true, true);
      }
    }
  }, [clearedLevel, selectedLevel, selectedMap]);

  // Keyboard shortcuts for website play (ignores typing inside inputs!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'KeyM') {
        setIsMapModalOpen((prev) => !prev);
      } else if (e.code === 'KeyL') {
        setIsLeaderboardOpen((prev) => !prev);
      }
      if (isLeaderboardOpen || isMemeModalOpen || isMapModalOpen) return;

      if (gameState === 'title' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        startGame();
      } else if (gameState === 'level_clear' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        startNextLevel();
      } else if ((gameState === 'game_over' || gameState === 'time_up') && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        restartGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, isLeaderboardOpen, isMemeModalOpen, isMapModalOpen, startGame, startNextLevel, restartGame]);

  const nextLevelPreview = clearedLevel
    ? clearedLevel.id < 5
      ? getLevelConfig(clearedLevel.mode, clearedLevel.id + 1)
      : getLevelConfig(MAPS[(MAPS.findIndex((m) => m.id === clearedLevel.mode) + 1) % MAPS.length].id, 1)
    : null;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#101626] select-none text-white">
      {/* 3D WebGL Canvas Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 z-0 pointer-events-auto" />

      {/* In-Game Responsive HUD Overlay */}
      {gameState === 'playing' && (
        <HUD
          gameWorld={gameWorldRef.current}
          stats={stats}
          mode={selectedMap}
          onOpenMemeBoard={() => setIsMemeModalOpen(true)}
          onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
          onOpenMap={() => setIsMapModalOpen(true)}
          onSelectMode={handleModeChange}
          onRestart={restartGame}
        />
      )}

      {/* TITLE SCREEN MODAL (Responsive Website & Mobile Ready) */}
      {gameState === 'title' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/70 overflow-y-auto">
          <div className="w-full max-w-4xl max-h-[94vh] overflow-y-auto bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-4 sm:p-6 text-[#1a1423]">
            {/* Top Utility Bar: Player Name + Top Score + Secondary Modals */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b-2 border-[#1a1423]/15 text-xs font-bold">
              <div className="text-[#5c4d7d]">
                Player: <span className="font-extrabold text-[#1a1423]">{playerName}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                High Score: <span className="font-extrabold text-[#ff3b30] tabular-nums">{Math.max(topScore, stats.bestScore).toLocaleString()}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsLeaderboardOpen(true)}
                  className="px-3 py-1.5 rounded-xl border-2 border-[#1a1423] bg-[#ffd166] font-extrabold text-xs hover:bg-[#ffbe0b] cursor-pointer"
                >
                  🏆 Leaderboard
                </button>
                <button
                  onClick={() => setIsMemeModalOpen(true)}
                  className="px-3 py-1.5 rounded-xl border-2 border-[#1a1423] bg-white font-extrabold text-xs hover:bg-amber-50 cursor-pointer"
                >
                  😂 Indian Meme Sounds
                </button>
              </div>
            </div>

            {/* Hero Title */}
            <div className="text-center mb-4">
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-[#ff3b30] tracking-tight drop-shadow-[2px_3px_0_#ffd166]">
                CHAPPAL CHAOS 3D
              </h1>
              <p className="text-xs sm:text-sm font-bold text-[#5c4d7d] mt-1">
                5 Indian Worlds · Min Target 50 Hits · Har Level Nayi Power · Indian Meme SFX
              </p>
            </div>

            {/* 5-Map Selector Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 mb-4">
              {MAPS.map((mp) => {
                const isSelected = selectedMap === mp.id;
                return (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() => handleSelectMap(mp.id, false, 1)}
                    className={`p-3 rounded-2xl border-3 border-[#1a1423] cursor-pointer transition-all text-left shadow-[0_4px_0_#1a1423] flex flex-col justify-between ${
                      isSelected
                        ? 'bg-[#ffd166] -translate-y-0.5 shadow-[0_6px_0_#1a1423]'
                        : 'bg-white hover:bg-amber-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-2xl">{mp.emoji}</span>
                        <span className="text-[10px] font-extrabold text-[#059669]">
                          {mp.crowdCount}+ log
                        </span>
                      </div>
                      <div className="font-extrabold text-sm text-[#1a1423] mt-1.5">
                        {mp.title}
                      </div>
                      <div className="text-[11px] font-semibold text-[#5c4d7d] leading-snug mt-1">
                        {mp.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Level Targets & Powers Preview Strip */}
            <div className="bg-white border-2 border-[#1a1423] rounded-2xl p-3 mb-4">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5c4d7d] mb-2 text-center">
                5 Levels Progression: Next Target & Next Power
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                {LEVEL_SPECS.map((sp) => (
                  <div key={sp.level} className="p-2 rounded-xl bg-[#fff8e7] border border-[#1a1423]/25">
                    <div className="text-[10px] font-extrabold text-[#5c4d7d]">
                      LEVEL {sp.level} · 🎯 {sp.goalHits} Hits
                    </div>
                    <div className="text-xs font-extrabold text-[#1a1423] mt-0.5 truncate">
                      {sp.powerName}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Single Dominant Play CTA */}
            <div className="text-center">
              <button
                onClick={startGame}
                className="w-full sm:w-auto px-10 py-3.5 bg-gradient-to-r from-[#06d6a0] to-[#12b886] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-base sm:text-lg uppercase shadow-[0_6px_0_#1a1423] hover:brightness-105 active:translate-y-1 cursor-pointer tracking-wide"
              >
                {selectedMapInfo.emoji} PLAY {selectedMapInfo.shortTitle.toUpperCase()} — START LEVEL 1 ✈️
              </button>
            </div>

            {/* Controls Hint */}
            <div className="mt-4 pt-3 border-t-2 border-[#1a1423]/15 text-center text-[11px] font-bold text-[#5c4d7d]">
              WASD / Arrows or Joystick: Move · Click / Tap: Throw Chappal · 1 / 2 / 3: Weapons · E: Bomb · Space: Boost / Escape · L: Leaderboard
            </div>
          </div>
        </div>
      )}

      {/* LEVEL CLEAR MODAL */}
      {gameState === 'level_clear' && clearedLevel && nextLevelPreview && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-black/80 overflow-y-auto">
          <div className="w-full max-w-md bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-5 sm:p-6 text-center text-[#1a1423]">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#059669] mb-1">
              {clearedLevel.emoji} {clearedLevel.title} · Level {clearedLevel.id}/5
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#059669] uppercase tracking-tight">
              LEVEL {clearedLevel.id} CLEAR!
            </h1>

            {/* Next Target & Next Power Showcase */}
            <div className="mt-3 mb-4 p-3 rounded-2xl bg-white border-2 border-[#1a1423] text-left">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5c4d7d]">
                {clearedLevel.id < 5 ? 'Next Level Unlocked' : 'Next World Unlocked'}
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="font-extrabold text-sm text-[#1a1423]">
                  🎯 Target: {nextLevelPreview.goalHits} Hits
                </span>
                <span className="font-extrabold text-xs text-rose-600">
                  💢 Kutai: -{nextLevelPreview.kutaiDmg} HP
                </span>
              </div>
              <div className="mt-1.5 text-xs font-extrabold text-[#059669]">
                New Power: {nextLevelPreview.powerName} — {nextLevelPreview.powerDesc}
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-2.5 mb-5">
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-xl font-extrabold text-[#ff3b30] tabular-nums">{stats.score.toLocaleString()}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Score</div>
              </div>
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-xl font-extrabold text-[#06d6a0] tabular-nums">{stats.hits}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Hits</div>
              </div>
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-xl font-extrabold text-[#ff9f1c] tabular-nums">
                  {Math.floor(stats.matchTimeLeft / 60)}:{String(Math.ceil(stats.matchTimeLeft) % 60).padStart(2, '0')}
                </div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Time Left</div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              <button
                onClick={startNextLevel}
                className="px-7 py-3 bg-gradient-to-r from-[#06d6a0] to-[#12b886] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-base uppercase shadow-[0_5px_0_#1a1423] hover:brightness-105 active:translate-y-1 cursor-pointer"
              >
                {clearedLevel.id < 5 ? `PLAY LEVEL ${clearedLevel.id + 1} ▶️` : 'PLAY NEXT MAP ▶️'}
              </button>
              <button
                onClick={() => setGameState('title')}
                className="px-5 py-3 bg-[#ffd166] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-sm uppercase shadow-[0_5px_0_#1a1423] hover:brightness-105 cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TIME UP / MATCH VICTORY MODAL */}
      {gameState === 'time_up' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-black/80 overflow-y-auto">
          <div className="w-full max-w-lg bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-5 sm:p-6 text-center text-[#1a1423]">
            <div className="text-xs font-extrabold text-[#b5173e] uppercase mb-1">
              {getFunnyRankTitle(stats.score)}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#059669] uppercase">
              ⏱️ TIME UP — MATCH COMPLETE!
            </h1>
            <p className="text-xs font-bold text-[#5c4d7d] mt-1 mb-4">
              {playerName} · {selectedMapInfo.emoji} {selectedMapInfo.title} · Level {stats.level}/5 · Saved to Leaderboard!
            </p>

            <div className="grid grid-cols-3 gap-2.5 mb-4">
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-2xl font-extrabold text-[#ff3b30] tabular-nums">{stats.score.toLocaleString()}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Final Score</div>
              </div>
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-2xl font-extrabold text-[#06d6a0] tabular-nums">{stats.hits}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Total Hits</div>
              </div>
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-2xl font-extrabold text-[#ff9f1c] tabular-nums">{stats.mobEscapes}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Escapes</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 justify-center">
              <button
                onClick={restartGame}
                className="px-7 py-3 bg-gradient-to-r from-[#06d6a0] to-[#12b886] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-base uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                Play Again 🔄
              </button>
              <button
                onClick={() => setIsLeaderboardOpen(true)}
                className="px-5 py-3 bg-[#ffd166] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-sm uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                🏆 Leaderboard
              </button>
              <button
                onClick={() => setGameState('title')}
                className="px-5 py-3 bg-white text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-sm uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER SCREEN MODAL */}
      {gameState === 'game_over' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-black/80 overflow-y-auto">
          <div className="w-full max-w-lg bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-5 sm:p-6 text-center text-[#1a1423]">
            <div className="text-xs font-extrabold text-[#b5173e] uppercase mb-1">
              {getFunnyRankTitle(stats.score)}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#ff3b30] uppercase">
              KUTAI HO GAYI! 💀
            </h1>
            <p className="text-xs font-bold text-[#5c4d7d] mt-1 mb-4">
              {selectedMapInfo.emoji} {selectedMapInfo.title} (Lvl {stats.level}/5) · Score Leaderboard mein save ho gaya!
            </p>

            <div className="grid grid-cols-3 gap-2.5 mb-4">
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-2xl font-extrabold text-[#ff3b30] tabular-nums">{stats.score.toLocaleString()}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Score</div>
              </div>
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-2xl font-extrabold text-[#06d6a0] tabular-nums">{stats.hits}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Hits</div>
              </div>
              <div className="bg-white border-2 border-[#1a1423] rounded-xl p-2.5">
                <div className="text-2xl font-extrabold text-[#ff9f1c] tabular-nums">{stats.mobEscapes}</div>
                <div className="text-[10px] font-bold text-[#5c4d7d] uppercase">Escapes</div>
              </div>
            </div>

            {/* Quick Map Switcher */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 mb-4 text-left">
              {MAPS.map((mp) => (
                <button
                  key={mp.id}
                  onClick={() => handleSelectMap(mp.id, false, 1)}
                  className={`p-2 rounded-xl border-2 border-[#1a1423] font-extrabold text-[11px] flex items-center gap-1 cursor-pointer ${
                    selectedMap === mp.id ? 'bg-[#ffd166]' : 'bg-white hover:bg-amber-50'
                  }`}
                >
                  <span>{mp.emoji}</span>
                  <span className="truncate">{mp.shortTitle}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 justify-center">
              <button
                onClick={restartGame}
                className="px-7 py-3 bg-gradient-to-r from-[#06d6a0] to-[#12b886] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-base uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                Play Again 🔄
              </button>
              <button
                onClick={() => setIsLeaderboardOpen(true)}
                className="px-5 py-3 bg-[#ffd166] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-sm uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                🏆 Leaderboard
              </button>
              <button
                onClick={() => setGameState('title')}
                className="px-5 py-3 bg-white text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-sm uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* High Score Leaderboard Modal */}
      <LeaderboardModal
        isOpen={isLeaderboardOpen}
        onClose={() => setIsLeaderboardOpen(false)}
        currentScore={Math.max(stats.score, stats.bestScore)}
        onPlayerNameChange={(name) => setPlayerName(name)}
      />

      {/* Indian Meme Soundboard Modal */}
      <MemeSoundModal
        isOpen={isMemeModalOpen}
        onClose={() => setIsMemeModalOpen(false)}
      />

      {/* Full Live Map Modal */}
      <MapModal
        isOpen={isMapModalOpen}
        onClose={() => setIsMapModalOpen(false)}
        gameWorld={gameWorldRef.current}
      />
    </div>
  );
}
