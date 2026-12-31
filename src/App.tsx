/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundManager } from './audio/SoundManager';
import {
  CrazyGamesProfileStatus,
  CrazyGamesUser,
  initCrazyGamesSDK,
  loadPlayerCloudProfile,
  notifyCrazyGamesGameplay,
  notifyCrazyGamesHappyTime,
  requestCrazyGamesSignIn,
  saveSelectedLevelForMap,
  SyncStatus,
  unlockMapLevelProgress,
  UnlockedLevelsMap,
} from './game/crazyGamesProfile';
import { isFullscreenActive, toggleGameFullscreen } from './game/fullscreen';
import { getActiveSave } from './game/saveSystem';
import { GameWorld } from './game/GameWorld';
import { GraphicsQuality, GRAPHICS_PRESETS, loadSavedGraphicsQuality } from './game/graphicsQuality';
import { HUD } from './game/HUD';
import {
  getFunnyRankTitle,
  getSavedPlayerName,
  recordLeaderboardScore,
  savePlayerName,
} from './game/leaderboard';
import { LeaderboardModal } from './game/LeaderboardModal';
import { LoadingScreen } from './game/LoadingScreen';
import { MapModal } from './game/MapModal';
import { MemeSoundModal } from './game/MemeSoundModal';
import { GameMode, GameStats, getLevelConfig, LevelConfig, MAPS } from './game/types';

class GameErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { errorMessage: string | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { errorMessage: null };
  }
  static getDerivedStateFromError(err: unknown) {
    return { errorMessage: err instanceof Error ? err.message : 'Unable to start game' };
  }
  render() {
    if (this.state.errorMessage) {
      return (
        <div className="fixed inset-0 flex items-center justify-center p-6 bg-[#101626] text-white text-center">
          <div className="max-w-md bg-[#fff8e7] text-[#1a1423] border-4 border-[#1a1423] rounded-3xl p-6 shadow-[0_10px_0_#1a1423]">
            <h1 className="font-display text-2xl font-extrabold text-[#ff3b30] mb-2">CHAPPAL CHAOS 3D</h1>
            <p className="text-sm font-bold text-[#5c4d7d] mb-4">
              Graphics context failed to start ({this.state.errorMessage}). Try enabling WebGL / hardware acceleration or opening in Chrome/Safari.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 bg-[#ffd166] border-2 border-[#1a1423] rounded-xl font-extrabold text-sm cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <GameErrorBoundary>
      <ChappalChaosApp />
    </GameErrorBoundary>
  );
}

function ChappalChaosApp() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const gameWorldRef = useRef<GameWorld | null>(null);
  const runSavedRef = useRef<boolean>(false);
  const loadingLockRef = useRef<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [loadingState, setLoadingState] = useState<{
    active: boolean;
    progress: number;
    label: string;
    mapId: GameMode;
  }>({
    active: true,
    progress: 6,
    label: '3D Engine taiyar ho raha hai...',
    mapId: 'city',
  });

  const initialSave = getActiveSave();
  const initialProfile = loadPlayerCloudProfile();

  const [gameState, setGameState] = useState<'title' | 'playing' | 'level_clear' | 'time_up' | 'game_over'>('title');
  const [selectedMap, setSelectedMap] = useState<GameMode>('city');
  const [unlockedLevels, setUnlockedLevels] = useState<UnlockedLevelsMap>(initialProfile.unlockedLevels);
  const [selectedLevelByMap, setSelectedLevelByMap] = useState<Record<GameMode, number>>(() => ({
    city: Math.min(initialProfile.unlockedLevels.city, initialProfile.selectedLevels?.city ?? 1),
    village: Math.min(initialProfile.unlockedLevels.village, initialProfile.selectedLevels?.village ?? 1),
    rainy: Math.min(initialProfile.unlockedLevels.rainy, initialProfile.selectedLevels?.rainy ?? 1),
    night: Math.min(initialProfile.unlockedLevels.night, initialProfile.selectedLevels?.night ?? 1),
    mela: Math.min(initialProfile.unlockedLevels.mela, initialProfile.selectedLevels?.mela ?? 1),
  }));
  const [clearedLevel, setClearedLevel] = useState<LevelConfig | null>(null);
  const [playerName, setPlayerName] = useState<string>(getSavedPlayerName());
  const [cgUser, setCgUser] = useState<CrazyGamesUser | null>(null);
  const [cgSynced, setCgSynced] = useState<boolean>(false);
  const [cgAccountAvailable, setCgAccountAvailable] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('guest_local');
  const [personalStats, setPersonalStats] = useState(() => ({
    bestCombo: initialSave.bestCombo,
    totalMatches: initialSave.totalMatches,
    achievementsCount: initialSave.achievements.length,
  }));
  const [topScore, setTopScore] = useState<number>(() =>
    Math.max(initialSave.bestScore, initialSave.leaderboard[0]?.score ?? 0)
  );

  const selectedLevel = selectedLevelByMap[selectedMap] ?? 1;

  const initialConfig = getLevelConfig('city', 1);
  const [stats, setStats] = useState<GameStats>({
    score: 0,
    bestScore: initialSave.bestScore,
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
    wastedChappals: 0,
    isDailyMode: false,
    dailyModifierTitle: undefined,
    dailyMultiplier: 1,
    blueZonePhase: 1,
    blueZoneTimer: 42,
    blueZoneShrinking: false,
    outsideBlueZone: false,
  });

  const [isMemeModalOpen, setIsMemeModalOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMuted, setIsMuted] = useState(() => soundManager.getMuted());
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() => loadSavedGraphicsQuality(false));

  useEffect(() => {
    const syncFs = () => setIsFullscreen(isFullscreenActive());
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const selectedMapInfo = MAPS.find((m) => m.id === selectedMap) || MAPS[0];

  const syncFromCloudProfile = useCallback((status: CrazyGamesProfileStatus) => {
    setCgSynced(status.sdkActive);
    setCgAccountAvailable(status.accountAvailable);
    setCgUser(status.cgUser);
    setSyncStatus(status.syncStatus);

    const activeSave = getActiveSave();
    if (status.cgUser?.username) {
      const cleaned = savePlayerName(status.cgUser.username);
      setPlayerName(cleaned);
    } else {
      setPlayerName(activeSave.playerName || getSavedPlayerName());
    }

    const refreshed = loadPlayerCloudProfile();
    setUnlockedLevels({ ...refreshed.unlockedLevels });
    setSelectedLevelByMap({
      city: Math.max(1, Math.min(refreshed.unlockedLevels.city, refreshed.selectedLevels?.city ?? 1)),
      village: Math.max(1, Math.min(refreshed.unlockedLevels.village, refreshed.selectedLevels?.village ?? 1)),
      rainy: Math.max(1, Math.min(refreshed.unlockedLevels.rainy, refreshed.selectedLevels?.rainy ?? 1)),
      night: Math.max(1, Math.min(refreshed.unlockedLevels.night, refreshed.selectedLevels?.night ?? 1)),
      mela: Math.max(1, Math.min(refreshed.unlockedLevels.mela, refreshed.selectedLevels?.mela ?? 1)),
    });

    const nextBest = Math.max(activeSave.bestScore, activeSave.leaderboard[0]?.score ?? 0);
    setTopScore(nextBest);
    setPersonalStats({
      bestCombo: activeSave.bestCombo,
      totalMatches: activeSave.totalMatches,
      achievementsCount: activeSave.achievements.length,
    });
    setStats((prev) => ({ ...prev, bestScore: activeSave.bestScore }));
    gameWorldRef.current?.syncAccountBestScore(activeSave.bestScore);

    if (activeSave.settings.graphicsQuality) {
      setGraphicsQuality(activeSave.settings.graphicsQuality);
      gameWorldRef.current?.setGraphicsQuality(activeSave.settings.graphicsQuality);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    initCrazyGamesSDK((updatedStatus) => {
      if (mounted) syncFromCloudProfile(updatedStatus);
    }).then((status) => {
      if (mounted) syncFromCloudProfile(status);
    });
    return () => {
      mounted = false;
    };
  }, [syncFromCloudProfile]);

  const saveScoreOnce = useCallback((finalStats: GameStats) => {
    if (runSavedRef.current || finalStats.score <= 0) return;
    runSavedRef.current = true;
    const maxCombo = gameWorldRef.current?.maxComboThisRun ?? finalStats.combo;
    recordLeaderboardScore(finalStats, getSavedPlayerName(), maxCombo);
    const updatedSave = getActiveSave();
    setTopScore(Math.max(updatedSave.bestScore, updatedSave.leaderboard[0]?.score ?? 0));
    setPersonalStats({
      bestCombo: updatedSave.bestCombo,
      totalMatches: updatedSave.totalMatches,
      achievementsCount: updatedSave.achievements.length,
    });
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

    let world: GameWorld;
    try {
      world = new GameWorld(canvas, 'city', 1, { deferInitialBuild: true });
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL initialization failed');
      setLoadingState((prev) => ({ ...prev, active: false }));
      if (container.contains(canvas)) {
        container.removeChild(canvas);
      }
      return;
    }
    gameWorldRef.current = world;
    setGraphicsQuality(world.getGraphicsQuality());
    world.onQualityChange = (q) => setGraphicsQuality(q);

    let cancelled = false;
    loadingLockRef.current = true;
    world
      .runInitialWarmup('city', 1, (progress, label) => {
        if (!cancelled) {
          setLoadingState({ active: true, progress, label, mapId: 'city' });
        }
      })
      .finally(() => {
        loadingLockRef.current = false;
        if (!cancelled) {
          window.setTimeout(() => {
            if (!cancelled) setLoadingState((prev) => ({ ...prev, active: false, progress: 100 }));
          }, 160);
        }
      });

    world.onStatsChange = (newStats) => {
      setStats({ ...newStats });
    };

    world.onLevelClear = (lvl, finalStats) => {
      setStats({ ...finalStats });
      saveScoreOnce(finalStats);
      const updatedProfile = unlockMapLevelProgress(lvl.mode, lvl.id);
      const updatedSave = getActiveSave();
      setUnlockedLevels({ ...updatedProfile.unlockedLevels });
      setPersonalStats({
        bestCombo: updatedSave.bestCombo,
        totalMatches: updatedSave.totalMatches,
        achievementsCount: updatedSave.achievements.length,
      });
      setSelectedLevelByMap((prev) => ({
        ...prev,
        [lvl.mode]: lvl.id < 5 ? Math.min(5, lvl.id + 1) : 5,
      }));
      notifyCrazyGamesHappyTime();
      notifyCrazyGamesGameplay(false);
      setClearedLevel(lvl);
      setGameState('level_clear');
      soundManager.playDhol(true);
    };

    world.onTimeUp = (finalStats) => {
      setStats({ ...finalStats });
      saveScoreOnce(finalStats);
      notifyCrazyGamesGameplay(false);
      setGameState('time_up');
      soundManager.playDhol(true);
    };

    world.onGameOver = (finalStats) => {
      setStats({ ...finalStats });
      saveScoreOnce(finalStats);
      notifyCrazyGamesGameplay(false);
      setGameState('game_over');
      soundManager.playThunder();
    };

    return () => {
      cancelled = true;
      world.destroy();
      gameWorldRef.current = null;
      if (container.contains(canvas)) {
        container.removeChild(canvas);
      }
    };
  }, [saveScoreOnce]);

  const runWorldLoad = useCallback(
    async (mapId: GameMode, targetLevel: number, startPlaying: boolean) => {
      const world = gameWorldRef.current;
      if (!world || loadingLockRef.current) return;
      loadingLockRef.current = true;
      setLoadingState({
        active: true,
        progress: 10,
        label: startPlaying ? 'Match taiyar ho raha hai...' : 'Map taiyar ho raha hai...',
        mapId,
      });
      try {
        await world.loadMapLevelAsync(mapId, targetLevel, startPlaying, false, false, (progress, label) => {
          setLoadingState({ active: true, progress, label, mapId });
        });
        if (startPlaying) {
          setClearedLevel(null);
          setGameState('playing');
          notifyCrazyGamesGameplay(true);
        }
      } finally {
        loadingLockRef.current = false;
        window.setTimeout(() => {
          setLoadingState((prev) => ({ ...prev, active: false, progress: 100 }));
          if (startPlaying) {
            gameWorldRef.current?.beginMatchAudio(true);
          }
        }, 140);
      }
    },
    []
  );

  const handleSelectMap = useCallback(
    (mapId: GameMode, startPlaying: boolean = false, requestedLevel?: number) => {
      if (loadingLockRef.current) return;
      const maxUnlocked = unlockedLevels[mapId] ?? 1;
      const targetLevel = Math.max(
        1,
        Math.min(maxUnlocked, requestedLevel ?? selectedLevelByMap[mapId] ?? 1)
      );
      setSelectedMap(mapId);
      setSelectedLevelByMap((prev) => ({ ...prev, [mapId]: targetLevel }));
      saveSelectedLevelForMap(mapId, targetLevel);

      if (startPlaying) {
        runSavedRef.current = false;
        soundManager.unlock();
      }
      const world = gameWorldRef.current;
      if (world) {
        const sameLoaded =
          !startPlaying && world.getCurrentMap() === mapId && world.getCurrentLevel() === targetLevel;
        if (!sameLoaded) {
          void runWorldLoad(mapId, targetLevel, startPlaying);
        }
      }
    },
    [unlockedLevels, selectedLevelByMap, runWorldLoad]
  );

  const handleModeChange = useCallback(
    (mode: GameMode) => {
      handleSelectMap(mode, gameState === 'playing');
    },
    [gameState, handleSelectMap]
  );

  const startGame = useCallback(() => {
    handleSelectMap(selectedMap, true, selectedLevel);
  }, [handleSelectMap, selectedMap, selectedLevel]);

  const restartGame = useCallback(() => {
    if (loadingLockRef.current) return;
    const maxUnlocked = unlockedLevels[selectedMap] ?? 1;
    const currentLevel = Math.max(1, Math.min(maxUnlocked, selectedLevel));
    runSavedRef.current = false;
    soundManager.unlock();
    setSelectedLevelByMap((prev) => ({ ...prev, [selectedMap]: currentLevel }));
    void runWorldLoad(selectedMap, currentLevel, true);
  }, [selectedMap, selectedLevel, unlockedLevels, runWorldLoad]);

  const startNextLevel = useCallback(() => {
    if (loadingLockRef.current) return;
    const currentId = clearedLevel?.id ?? selectedLevel;
    const mapId = clearedLevel?.mode ?? selectedMap;
    runSavedRef.current = false;
    setIsMapModalOpen(false);
    if (currentId < 5) {
      const nextLvl = currentId + 1;
      setSelectedMap(mapId);
      setSelectedLevelByMap((prev) => ({ ...prev, [mapId]: nextLvl }));
      saveSelectedLevelForMap(mapId, nextLvl);
      soundManager.unlock();
      void runWorldLoad(mapId, nextLvl, true);
    } else {
      const idx = MAPS.findIndex((m) => m.id === mapId);
      const nextMap = MAPS[(idx + 1) % MAPS.length].id;
      const nextMapLevel = Math.max(1, Math.min(unlockedLevels[nextMap] ?? 1, selectedLevelByMap[nextMap] ?? 1));
      setSelectedMap(nextMap);
      setSelectedLevelByMap((prev) => ({ ...prev, [nextMap]: nextMapLevel }));
      saveSelectedLevelForMap(nextMap, nextMapLevel);
      soundManager.unlock();
      void runWorldLoad(nextMap, nextMapLevel, true);
    }
  }, [clearedLevel, selectedLevel, selectedMap, unlockedLevels, selectedLevelByMap, runWorldLoad]);

  const handleBackToMenu = useCallback(() => {
    gameWorldRef.current?.stopToMenu();
    notifyCrazyGamesGameplay(false);
    setClearedLevel(null);
    setIsMapModalOpen(false);
    setIsMemeModalOpen(false);
    setGameState('title');
  }, []);

  // Keyboard shortcuts for website play (ignores typing inside inputs!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'KeyM') {
        setIsMapModalOpen((prev) => !prev);
      } else if (e.code === 'KeyL' && gameState === 'title') {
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
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#101626] select-none text-white">
      {/* 3D WebGL Canvas Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 z-0 pointer-events-auto" />

      {/* In-Game Responsive HUD Overlay */}
      {gameState === 'playing' && (
        <HUD
          gameWorld={gameWorldRef.current}
          stats={stats}
          mode={selectedMap}
          onBackToMenu={handleBackToMenu}
          onOpenMap={() => setIsMapModalOpen(true)}
          onSelectMode={handleModeChange}
          onRestart={restartGame}
        />
      )}

      {/* TITLE SCREEN MODAL (Responsive Website & Mobile Ready) */}
      {gameState === 'title' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/70 overflow-y-auto">
          <div className="w-full max-w-5xl max-h-[94vh] overflow-y-auto bg-[#fff8e7] border-4 border-[#1a1423] rounded-3xl shadow-[0_12px_0_#1a1423] p-4 sm:p-6 text-[#1a1423]">
            {/* Top Utility Bar: Player Profile + Top Score + Secondary Modals */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b-2 border-[#1a1423]/15 text-xs font-bold">
              <div className="flex flex-wrap items-center gap-2 text-[#5c4d7d]">
                {cgUser?.profilePictureUrl && (
                  <img
                    src={cgUser.profilePictureUrl}
                    alt={playerName}
                    className="w-6 h-6 rounded-full border-2 border-[#1a1423] object-cover"
                  />
                )}
                <div>
                  <span className="font-extrabold text-[#1a1423]">{playerName}</span>
                  <span
                    className={`ml-1.5 text-[10px] font-extrabold ${
                      syncStatus === 'synced'
                        ? 'text-[#059669]'
                        : syncStatus === 'offline_queued'
                        ? 'text-amber-600'
                        : syncStatus === 'sync_error'
                        ? 'text-rose-600'
                        : 'text-[#5c4d7d]'
                    }`}
                  >
                    {syncStatus === 'synced'
                      ? '· Cloud Synced'
                      : syncStatus === 'offline_queued'
                      ? '· Offline (Saved)'
                      : syncStatus === 'sync_error'
                      ? '· Sync Pending'
                      : syncStatus === 'syncing'
                      ? '· Syncing...'
                      : cgSynced
                      ? '· Guest Save'
                      : '· Local Save'}
                  </span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  Best:{' '}
                  <span className="font-extrabold text-[#ff3b30] tabular-nums">
                    {Math.max(topScore, stats.bestScore).toLocaleString()}
                  </span>
                  <span className="mx-1.5 hidden sm:inline" aria-hidden="true">·</span>
                  <span className="hidden sm:inline">
                    Combo:{' '}
                    <span className="font-extrabold text-[#1a1423] tabular-nums">
                      {personalStats.bestCombo}x
                    </span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Matches:{' '}
                    <span className="font-extrabold text-[#1a1423] tabular-nums">
                      {personalStats.totalMatches}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Badges:{' '}
                    <span className="font-extrabold text-[#1a1423] tabular-nums">
                      {personalStats.achievementsCount}
                    </span>
                  </span>
                </div>
                {cgAccountAvailable && !cgUser && (
                  <button
                    type="button"
                    onClick={() => { void requestCrazyGamesSignIn(); }}
                    className="px-2.5 py-1 rounded-lg border-2 border-[#1a1423] bg-[#06d6a0] text-[#1a1423] font-extrabold text-[10px] hover:brightness-105 cursor-pointer"
                  >
                    Sign In
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center rounded-xl border-2 border-[#1a1423] bg-white overflow-hidden"
                  title="Graphics Quality (Mobile Performance / Realism)"
                >
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setGraphicsQuality(q);
                        gameWorldRef.current?.setGraphicsQuality(q);
                      }}
                      className={`px-2 py-1 text-[10px] font-extrabold cursor-pointer transition-colors ${
                        graphicsQuality === q
                          ? 'bg-[#1a1423] text-[#ffd166]'
                          : 'text-[#5c4d7d] hover:bg-amber-50'
                      }`}
                    >
                      {GRAPHICS_PRESETS[q].shortLabel}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setIsMuted(soundManager.toggleMute())}
                  className={`px-3 py-1.5 rounded-xl border-2 border-[#1a1423] font-extrabold text-xs cursor-pointer ${
                    isMuted
                      ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                      : 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                  }`}
                  title="Enable / Disable Game Sound"
                >
                  {isMuted ? '🔇 Sound Off' : '🔊 Sound On'}
                </button>
                <button
                  onClick={() => { void toggleGameFullscreen(); }}
                  className="px-3 py-1.5 rounded-xl border-2 border-[#1a1423] bg-sky-200 text-[#1a1423] font-extrabold text-xs hover:bg-sky-300 cursor-pointer"
                  title="Toggle Fullscreen Mode"
                >
                  {isFullscreen ? '🗗 Exit Full' : '⛶ Fullscreen'}
                </button>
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
            <div className="text-center mb-3">
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-[#ff3b30] tracking-tight drop-shadow-[2px_3px_0_#ffd166]">
                CHAPPAL CHAOS 3D
              </h1>
              <p className="text-[11px] sm:text-xs font-bold text-[#5c4d7d] mt-0.5">
                5 Indian Worlds · Map Cards pe Level Chuno · Profile Save Active
              </p>
              {webglError && (
                <div className="mt-2 mx-auto max-w-lg px-3 py-2 rounded-xl border-2 border-[#ff3b30] bg-rose-50 text-[#b5173e] text-xs font-bold">
                  3D WebGL unavailable in this browser/iframe ({webglError}). Open directly in Chrome/Safari or enable WebGL.
                </div>
              )}
            </div>

            {/* Slim 5-Map Selector Grid: Logo + Name side-by-side + Level 1-5 Locks */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 mb-3.5">
              {MAPS.map((mp) => {
                const isSelected = selectedMap === mp.id;
                const maxUnlocked = unlockedLevels[mp.id] ?? 1;
                const activeMapLvl = Math.max(1, Math.min(maxUnlocked, selectedLevelByMap[mp.id] ?? 1));
                return (
                  <div
                    key={mp.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectMap(mp.id, false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectMap(mp.id, false);
                      }
                    }}
                    className={`px-2.5 py-2 rounded-xl border-2 border-[#1a1423] cursor-pointer transition-all text-left shadow-[0_3px_0_#1a1423] flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-[#ffd166] -translate-y-0.5 shadow-[0_4px_0_#1a1423]'
                        : 'bg-white hover:bg-amber-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-lg leading-none shrink-0">{mp.emoji}</span>
                          <span className="font-extrabold text-xs sm:text-[13px] text-[#1a1423] truncate">
                            {mp.title}
                          </span>
                        </div>
                        <span
                          className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded shrink-0 ${
                            isSelected ? 'bg-[#059669] text-white' : 'bg-[#1a1423]/10 text-[#5c4d7d]'
                          }`}
                        >
                          {isSelected ? `L${activeMapLvl}` : `${maxUnlocked}/5`}
                        </span>
                      </div>
                      <div className="text-[10px] font-semibold text-[#5c4d7d] truncate mt-0.5">
                        {mp.description}
                      </div>
                    </div>

                    {/* Slim Levels 1-5 Selector directly on the Map Card */}
                    <div
                      className="pt-1.5 border-t border-[#1a1423]/15"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="grid grid-cols-5 gap-1">
                        {[1, 2, 3, 4, 5].map((lvl) => {
                          const isUnlocked = lvl <= maxUnlocked;
                          const isPicked = activeMapLvl === lvl;
                          const isCompleted = lvl < maxUnlocked;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              disabled={!isUnlocked}
                              title={
                                isUnlocked
                                  ? `Select ${mp.shortTitle} Level ${lvl}`
                                  : `Level ${lvl - 1} poora karke unlock karo!`
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isUnlocked) handleSelectMap(mp.id, false, lvl);
                              }}
                              className={`py-0.5 rounded-md border font-extrabold text-[9.5px] leading-tight flex items-center justify-center transition-all ${
                                !isUnlocked
                                  ? 'border-[#1a1423]/20 bg-slate-200/85 text-slate-500 cursor-not-allowed'
                                  : isPicked && isSelected
                                  ? 'border-[#1a1423] bg-[#ff3b30] text-white cursor-pointer'
                                  : isPicked
                                  ? 'border-[#1a1423] bg-[#1a1423] text-[#ffd166] cursor-pointer'
                                  : isCompleted
                                  ? 'border-[#059669] bg-emerald-100 text-[#065f46] hover:bg-emerald-200 cursor-pointer'
                                  : 'border-[#1a1423]/60 bg-white text-[#1a1423] hover:bg-amber-100 cursor-pointer'
                              }`}
                            >
                              {isUnlocked ? `L${lvl}` : '🔒'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Single Dominant Play CTA */}
            <div className="text-center">
              <button
                onClick={startGame}
                className="w-full sm:w-auto px-10 py-3.5 bg-gradient-to-r from-[#06d6a0] to-[#12b886] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-base sm:text-lg uppercase shadow-[0_6px_0_#1a1423] hover:brightness-105 active:translate-y-1 cursor-pointer tracking-wide"
              >
                {selectedMapInfo.emoji} PLAY {selectedMapInfo.shortTitle.toUpperCase()} · LEVEL {selectedLevel} — START ✈️
              </button>
            </div>

            {/* Clean Non-Spoiler Controls Hint */}
            <div className="mt-4 pt-3 border-t-2 border-[#1a1423]/15 text-center text-[11px] font-bold text-[#5c4d7d]">
              Joystick / WASD: Fly & Turn · Tap / Click: Hit · Space: Boost · M: Map · L: Leaderboard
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
                {clearedLevel.id < 5 ? `Level ${clearedLevel.id + 1} Unlocked & Saved` : 'Next World Unlocked'}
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
                onClick={handleBackToMenu}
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
              {playerName} · {selectedMapInfo.emoji} {selectedMapInfo.title} · Level {stats.level}/5 · Saved to Profile!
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
                Retry Level {selectedLevel} 🔄
              </button>
              <button
                onClick={handleBackToMenu}
                className="px-5 py-3 bg-[#ffd166] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-sm uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                Main Menu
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
              {selectedMapInfo.emoji} {selectedMapInfo.title} (Lvl {stats.level}/5) · Score Saved!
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
                  onClick={() => handleSelectMap(mp.id, false)}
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
                Retry Level {selectedLevel} 🔄
              </button>
              <button
                onClick={handleBackToMenu}
                className="px-5 py-3 bg-[#ffd166] text-[#1a1423] border-4 border-[#1a1423] rounded-2xl font-extrabold text-sm uppercase shadow-[0_5px_0_#1a1423] cursor-pointer"
              >
                Main Menu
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

      <LoadingScreen
        active={loadingState.active}
        progress={loadingState.progress}
        label={loadingState.label}
        mapId={loadingState.mapId}
      />
    </div>
  );
}
