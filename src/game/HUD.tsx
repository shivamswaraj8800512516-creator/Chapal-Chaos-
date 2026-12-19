/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundManager } from '../audio/SoundManager';
import { GameWorld } from './GameWorld';
import { CameraMode, GameMode, GameStats, MAPS, WeaponType } from './types';

interface HUDProps {
  gameWorld: GameWorld | null;
  stats: GameStats;
  mode: GameMode;
  onOpenMemeBoard: () => void;
  onOpenLeaderboard: () => void;
  onOpenMap: () => void;
  onSelectMode: (mode: GameMode) => void;
  onRestart: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  gameWorld,
  stats,
  mode,
  onOpenMemeBoard,
  onOpenLeaderboard,
  onOpenMap,
  onSelectMode,
  onRestart,
}) => {
  const [hp, setHp] = useState(100);
  const [zone, setZone] = useState('CHAI CHOWK');
  const [toast, setToast] = useState<string | null>('Chappal barsao!');
  const [isToastAlert, setIsToastAlert] = useState(false);
  const [memeToast, setMemeToast] = useState<string | null>(null);
  const [isMobbed, setIsMobbed] = useState(false);
  const [escapeMeter, setEscapeMeter] = useState(0);
  const [attackersCount, setAttackersCount] = useState(0);
  const [eventBanner, setEventBanner] = useState<string | null>(null);
  const [speedTimer, setSpeedTimer] = useState(0);
  const [shieldTimer, setShieldTimer] = useState(0);
  const [feverTimer, setFeverTimer] = useState(0);
  const [activeWeapon, setActiveWeapon] = useState<WeaponType>('hawai');
  const [bombCd, setBombCd] = useState(0);
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [memeEnabled, setMemeEnabled] = useState(soundManager.getMemeEnabled());
  const [voiceEnabled, setVoiceEnabled] = useState(soundManager.getVoiceEnabled());
  const [cameraMode, setCameraMode] = useState<CameraMode>('third');
  const [activePowerLabel, setActivePowerLabel] = useState<string | null>(null);
  const [activePowerTime, setActivePowerTime] = useState(0);
  const [isZeroGravity, setIsZeroGravity] = useState(false);

  // Screen effect overlays
  const [flashOpacity, setFlashOpacity] = useState(0);
  const [lightningOpacity, setLightningOpacity] = useState(0);
  const [mudOpacity, setMudOpacity] = useState(0);
  const [isBlackout, setIsBlackout] = useState(false);
  const [isDustStorm, setIsDustStorm] = useState(false);

  // 3D world projected bubbles & popups
  const [bubbles, setBubbles] = useState<Array<{ id: string; text: string; x: number; y: number; isAngry: boolean }>>([]);
  const [popups, setPopups] = useState<Array<{ id: number; text: string; x: number; y: number; color: string }>>([]);

  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);
  const memeTimeoutRef = useRef<number | null>(null);

  // Sync callbacks with GameWorld & SoundManager
  useEffect(() => {
    soundManager.onMemePlayed = (caption) => {
      setMemeToast(caption);
      if (memeTimeoutRef.current) clearTimeout(memeTimeoutRef.current);
      memeTimeoutRef.current = window.setTimeout(() => setMemeToast(null), 1900);
    };

    if (!gameWorld) return;

    gameWorld.onToast = (msg, alert = false) => {
      setToast(msg);
      setIsToastAlert(alert);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = window.setTimeout(() => {
        setToast(null);
      }, 2800);
    };

    gameWorld.onMobState = (beaten, meter, attackers = 0) => {
      setIsMobbed(beaten);
      setEscapeMeter(meter);
      setAttackersCount(attackers);
      if (beaten) {
        setFlashOpacity(0.5);
        window.setTimeout(() => setFlashOpacity(0), 120);
      }
    };

    gameWorld.onEventBanner = (text) => setEventBanner(text);
    gameWorld.onZoneChange = (zoneName) => setZone(zoneName);
    gameWorld.onLightning = () => {
      setLightningOpacity(0.85);
      window.setTimeout(() => setLightningOpacity(0), 150);
    };
    gameWorld.onMudSplatter = () => {
      setMudOpacity(0.8);
      window.setTimeout(() => setMudOpacity(0), 800);
    };
    gameWorld.onBlackout = (blackout) => setIsBlackout(blackout);
    gameWorld.onDustStorm = (active) => setIsDustStorm(active);

    return () => {
      soundManager.onMemePlayed = undefined;
    };
  }, [gameWorld]);

  // Minimap & 3D Projector Animation Loop
  useEffect(() => {
    if (!gameWorld) return;

    let animId = 0;
    const miniCanvas = minimapCanvasRef.current;
    const miniCtx = miniCanvas?.getContext('2d');
    const projVector = new THREE.Vector3();

    const loop = () => {
      setHp(Math.ceil(gameWorld.playerHealth));
      setBombCd(Math.ceil(gameWorld.bombCooldown));
      setActiveWeapon(gameWorld.activeWeapon);
      setCameraMode(gameWorld.cameraMode);
      setIsBlackout(gameWorld.isBlackout);
      setIsDustStorm(gameWorld.isDustStorm);
      setSpeedTimer(Math.ceil(gameWorld.speedBoostTimer));
      setShieldTimer(Math.ceil(gameWorld.shieldTimer));
      setFeverTimer(Math.ceil(gameWorld.feverTimer));
      setActivePowerLabel(gameWorld.activePowerLabel);
      setActivePowerTime(Math.ceil(gameWorld.activePowerTime));
      setIsZeroGravity(gameWorld.isZeroGravity);

      // Minimap
      if (miniCanvas && miniCtx) {
        const mw = miniCanvas.width;
        const mh = miniCanvas.height;
        const mCenter = mw / 2;
        const mScale = mw / (gameWorld.mapBound * 2.15);

        miniCtx.fillStyle =
          gameWorld.mode === 'village'
            ? 'rgba(21, 128, 61, 0.92)'
            : gameWorld.mode === 'mela'
            ? 'rgba(46, 16, 69, 0.92)'
            : gameWorld.mode === 'rainy'
            ? 'rgba(30, 41, 59, 0.92)'
            : 'rgba(15, 23, 42, 0.92)';
        miniCtx.fillRect(0, 0, mw, mh);

        miniCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        miniCtx.fillRect(mCenter - 7 * mScale, 0, 14 * mScale, mh);
        miniCtx.fillRect(0, mCenter - 7 * mScale, mw, 14 * mScale);

        gameWorld.powerUps.forEach((pu) => {
          if (!pu.active) return;
          miniCtx.fillStyle = pu.color;
          miniCtx.beginPath();
          miniCtx.arc(mCenter + pu.x * mScale, mCenter + pu.z * mScale, 2.8, 0, Math.PI * 2);
          miniCtx.fill();
        });

        gameWorld.lpgCylinders.forEach((cyl) => {
          if (cyl.exploded) return;
          const cx = mCenter + cyl.x * mScale;
          const cy = mCenter + cyl.z * mScale;
          miniCtx.fillStyle = '#ef4444';
          miniCtx.fillRect(cx - 2, cy - 2, 4, 4);
        });

        gameWorld.goldenSamosas.forEach((sam) => {
          if (!sam.active) return;
          miniCtx.fillStyle = '#facc15';
          miniCtx.beginPath();
          miniCtx.arc(mCenter + sam.x * mScale, mCenter + sam.z * mScale, 2.5, 0, Math.PI * 2);
          miniCtx.fill();
        });

        gameWorld.npcs.forEach((npc) => {
          const nx = mCenter + npc.x * mScale;
          const ny = mCenter + npc.z * mScale;
          const isCrowd = npc.instIndex !== undefined;
          miniCtx.fillStyle = npc.isVip
            ? '#fde047'
            : npc.isAngry
            ? '#ff0055'
            : npc.type === 'auto'
            ? '#06d6a0'
            : isCrowd
            ? 'rgba(245, 158, 11, 0.72)'
            : '#f59e0b';
          miniCtx.beginPath();
          miniCtx.arc(nx, ny, npc.isVip ? 2.6 : npc.isAngry ? 1.9 : isCrowd ? 1.1 : 1.8, 0, Math.PI * 2);
          miniCtx.fill();
        });

        const px = mCenter + gameWorld.playerPos.x * mScale;
        const py = mCenter + gameWorld.playerPos.z * mScale;
        miniCtx.save();
        miniCtx.translate(px, py);
        miniCtx.rotate(-gameWorld.playerRot.y);
        miniCtx.fillStyle = '#06d6a0';
        miniCtx.beginPath();
        miniCtx.arc(0, 0, 4.2, 0, Math.PI * 2);
        miniCtx.fill();
        miniCtx.strokeStyle = '#ffffff';
        miniCtx.lineWidth = 2;
        miniCtx.beginPath();
        miniCtx.moveTo(0, 0);
        miniCtx.lineTo(0, -8.5);
        miniCtx.stroke();
        miniCtx.restore();
      }

      // Clamped, non-overlapping 3D speech bubbles (max 3!)
      const cam = gameWorld.camera;
      const screenW = window.innerWidth;
      const screenH = window.innerHeight;
      const candidates: Array<{ id: string; text: string; x: number; y: number; isAngry: boolean; dist: number }> = [];

      gameWorld.npcs.forEach((npc) => {
        if (!npc.dialogue) return;
        const distToCam = Math.hypot(npc.x - gameWorld.playerPos.x, npc.z - gameWorld.playerPos.z);
        if (distToCam >= 32) return;

        projVector.set(npc.x, npc.y + (npc.type === 'auto' ? 2.6 : 2.2), npc.z);
        projVector.project(cam);

        if (projVector.z > -1 && projVector.z < 1) {
          const sx = (projVector.x * 0.5 + 0.5) * screenW;
          const sy = (-(projVector.y * 0.5) + 0.5) * screenH;

          // Keep strictly inside safe gameplay viewport area away from HUD!
          if (sx > 85 && sx < screenW - 85 && sy > 155 && sy < screenH - 135) {
            candidates.push({
              id: npc.id,
              text: npc.dialogue,
              x: sx,
              y: sy,
              isAngry: npc.isAngry,
              dist: distToCam,
            });
          }
        }
      });

      candidates.sort((a, b) => (a.isAngry === b.isAngry ? a.dist - b.dist : a.isAngry ? -1 : 1));
      const spacedBubbles: typeof candidates = [];
      for (const c of candidates) {
        if (spacedBubbles.length >= 3) break;
        const tooClose = spacedBubbles.some((prev) => Math.hypot(prev.x - c.x, prev.y - c.y) < 105);
        if (!tooClose) spacedBubbles.push(c);
      }
      setBubbles(spacedBubbles);

      // 3D Floating Score Popups (clamped safely)
      const activePopups: Array<{ id: number; text: string; x: number; y: number; color: string }> = [];
      gameWorld.floatingTexts.forEach((ft) => {
        projVector.set(ft.x, ft.y, ft.z);
        projVector.project(cam);
        if (projVector.z > -1 && projVector.z < 1) {
          const sx = Math.max(60, Math.min(screenW - 60, (projVector.x * 0.5 + 0.5) * screenW));
          const sy = Math.max(120, Math.min(screenH - 110, (-(projVector.y * 0.5) + 0.5) * screenH));
          activePopups.push({ id: ft.id, text: ft.text, x: sx, y: sy, color: ft.color });
        }
      });
      setPopups(activePopups.slice(0, 8));

      animId = requestAnimationFrame(loop);
    };

    loop();
    return () => cancelAnimationFrame(animId);
  }, [gameWorld]);

  // Interactive Virtual Joystick (Touch & Mouse Drag)
  useEffect(() => {
    const joy = joystickRef.current;
    const knob = joyKnobRef.current;
    if (!joy || !knob || !gameWorld) return;

    let isDragging = false;
    let startX = 0;
    let startY = 0;

    const onPointerDown = (e: PointerEvent) => {
      soundManager.unlock();
      isDragging = true;
      try { joy.setPointerCapture(e.pointerId); } catch {}
      const rect = joy.getBoundingClientRect();
      startX = rect.left + rect.width / 2;
      startY = rect.top + rect.height / 2;
      onPointerMove(e);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const dist = Math.hypot(dx, dy);
      const maxDist = 30;
      const angle = Math.atan2(dy, dx);
      const clampedDist = Math.min(dist, maxDist);

      const kx = Math.cos(angle) * clampedDist;
      const ky = Math.sin(angle) * clampedDist;

      knob.style.transform = `translate(${kx}px, ${ky}px)`;
      gameWorld.touchMove = { x: kx / maxDist, y: ky / maxDist };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try { joy.releasePointerCapture(e.pointerId); } catch {}
      knob.style.transform = 'translate(0px, 0px)';
      gameWorld.touchMove = { x: 0, y: 0 };
    };

    joy.addEventListener('pointerdown', onPointerDown);
    joy.addEventListener('pointermove', onPointerMove);
    joy.addEventListener('pointerup', onPointerUp);
    joy.addEventListener('pointercancel', onPointerUp);

    return () => {
      joy.removeEventListener('pointerdown', onPointerDown);
      joy.removeEventListener('pointermove', onPointerMove);
      joy.removeEventListener('pointerup', onPointerUp);
      joy.removeEventListener('pointercancel', onPointerUp);
    };
  }, [gameWorld]);

  const toggleSound = () => {
    const next = soundManager.toggleMute();
    setIsMuted(next);
  };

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

  const formatTimer = (sec: number) => {
    const clamped = Math.max(0, Math.ceil(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const getModeLabel = (m: GameMode) => {
    const found = MAPS.find((mp) => mp.id === m);
    if (found) return `${found.emoji} ${found.shortTitle.toUpperCase()} · L${stats.level}/5`;
    return '🏙️ CITY · L1/5';
  };

  return (
    <>
      {/* 3D World Projected Speech Bubbles */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-10">
        {bubbles.map((b) => (
          <div
            key={b.id}
            style={{ left: `${b.x}px`, top: `${b.y}px` }}
            className={`absolute -translate-x-1/2 -translate-y-full px-2.5 py-0.5 rounded-lg border-2 border-[#1a1423] font-extrabold text-[10.5px] whitespace-nowrap shadow-[0_2px_0_rgba(0,0,0,0.3)] max-w-[175px] truncate ${
              b.isAngry ? 'bg-rose-600 text-white' : 'bg-white/95 text-[#b5173e]'
            }`}
          >
            {b.text}
          </div>
        ))}

        {/* 3D Floating Score Popups */}
        {popups.map((p) => (
          <div
            key={p.id}
            style={{ left: `${p.x}px`, top: `${p.y}px`, color: p.color }}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-extrabold text-xs sm:text-sm drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)] whitespace-nowrap"
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* Screen Effects Overlays */}
      <div
        style={{ opacity: flashOpacity }}
        className="fixed inset-0 pointer-events-none z-20 bg-[radial-gradient(circle,transparent_40%,rgba(239,68,68,0.85)_100%)] transition-opacity duration-75"
      />
      <div
        style={{ opacity: lightningOpacity }}
        className="fixed inset-0 pointer-events-none z-20 bg-white/90 transition-opacity duration-75"
      />
      <div
        style={{ opacity: mudOpacity }}
        className="fixed inset-0 pointer-events-none z-20 bg-[radial-gradient(circle_at_20%_80%,rgba(92,64,51,0.8)_0%,transparent_20%),radial-gradient(circle_at_80%_80%,rgba(92,64,51,0.8)_0%,transparent_20%)] transition-opacity duration-300"
      />
      <div
        style={{ opacity: isDustStorm ? 0.62 : 0 }}
        className="fixed inset-0 pointer-events-none z-20 bg-[radial-gradient(circle_at_50%_45%,rgba(217,119,6,0.18)_0%,rgba(146,64,14,0.68)_65%,rgba(69,26,3,0.88)_100%)] transition-opacity duration-500"
      />
      <div
        style={{ opacity: isBlackout ? 0.94 : 0 }}
        className="fixed inset-0 pointer-events-none z-20 bg-[radial-gradient(circle_at_50%_48%,transparent_10%,rgba(4,6,18,0.92)_38%,rgba(0,0,0,0.98)_100%)] transition-opacity duration-300"
      />

      {/* Responsive Non-Clipping HUD Layer */}
      <div className="fixed inset-0 pointer-events-none z-30 flex flex-col justify-between p-2 sm:p-3.5 gap-2">
        {/* TOP SECTION (Stats Left + Actions & Minimap Right + Non-Overlapping Toast Below) */}
        <div className="flex flex-col gap-1.5 w-full">
          <div className="flex justify-between items-start gap-2 w-full">
            {/* Top-Left Cluster */}
            <div className="flex flex-col gap-1.5 min-w-0 flex-1 max-w-[calc(100%-130px)] sm:max-w-none">
              {/* Row 1: Score / Best / Time / Crowd */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3 py-1 bg-[#0e0a1a]/90 border-2 border-white/90 rounded-xl text-white">
                  <div>
                    <div className="text-[8px] sm:text-[9px] font-extrabold tracking-wider text-[#ffd166] uppercase">
                      Score
                    </div>
                    <div className="text-sm sm:text-base font-extrabold leading-none tabular-nums">
                      {stats.score.toLocaleString()}
                    </div>
                  </div>
                  <div className="w-[1px] h-5 bg-white/25" />
                  <div>
                    <div className="text-[8px] sm:text-[9px] font-extrabold tracking-wider text-[#ffd166] uppercase">
                      Best
                    </div>
                    <div className="text-sm sm:text-base font-extrabold leading-none text-[#ffd166] tabular-nums">
                      {stats.bestScore.toLocaleString()}
                    </div>
                  </div>
                  <div className="w-[1px] h-5 bg-white/25" />
                  <div>
                    <div className="text-[8px] sm:text-[9px] font-extrabold tracking-wider text-[#06d6a0] uppercase">
                      Time
                    </div>
                    <div
                      className={`text-sm sm:text-base font-extrabold leading-none tabular-nums ${
                        stats.matchTimeLeft <= 30 ? 'text-[#ff3b30] animate-pulse' : 'text-[#06d6a0]'
                      }`}
                    >
                      {formatTimer(stats.matchTimeLeft)}
                    </div>
                  </div>
                  <div className="hidden sm:block w-[1px] h-5 bg-white/25" />
                  <div className="hidden sm:block">
                    <div className="text-[9px] font-extrabold tracking-wider text-sky-300 uppercase">
                      Crowd
                    </div>
                    <div className="text-base font-extrabold leading-none text-sky-300 tabular-nums">
                      {stats.crowdCount}
                    </div>
                  </div>
                </div>

                {stats.combo > 1 && (
                  <div className="px-2 py-1 bg-[#ff0055] border-2 border-white rounded-xl text-white font-extrabold text-[11px] sm:text-xs animate-pulse">
                    {stats.comboMultiplier}x COMBO
                  </div>
                )}
              </div>

              {/* Row 2: HP & Target Bars */}
              <div className="flex items-center gap-1.5 w-full max-w-[320px]">
                <div className="flex-1 px-2 py-1 bg-[#0e0a1a]/90 border-2 border-white/90 rounded-xl text-white">
                  <div className="flex justify-between items-center text-[9px] font-extrabold text-[#ffd166]">
                    <span>❤️ HP</span>
                    <span className="tabular-nums">{hp}</span>
                  </div>
                  <div className="w-full h-2 bg-black/60 border border-white/80 rounded-full overflow-hidden mt-0.5">
                    <div
                      style={{ width: `${Math.max(0, hp)}%` }}
                      className={`h-full transition-all duration-150 ${
                        hp > 35
                          ? 'bg-gradient-to-r from-[#06d6a0] to-[#ffd166]'
                          : 'bg-gradient-to-r from-[#ff0055] to-[#ff3b30]'
                      }`}
                    />
                  </div>
                </div>

                <div className="flex-1 px-2 py-1 bg-[#0e0a1a]/90 border-2 border-[#ffd166]/90 rounded-xl text-white">
                  <div className="flex justify-between items-center text-[9px] font-extrabold text-[#ffd166]">
                    <span>🎯 TARGET</span>
                    <span className="tabular-nums">
                      {Math.min(stats.levelHits, stats.levelGoal)}/{stats.levelGoal}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-black/60 border border-white/80 rounded-full overflow-hidden mt-0.5">
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          stats.levelGoal > 0 ? (stats.levelHits / stats.levelGoal) * 100 : 0
                        )}%`,
                      }}
                      className="h-full bg-gradient-to-r from-[#ff9f1c] via-[#ffd166] to-[#06d6a0] transition-all duration-150"
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Map Switcher, Level Power & Status */}
              <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                <button
                  onClick={() => {
                    const modes: GameMode[] = ['city', 'village', 'rainy', 'night', 'mela'];
                    const nextIdx = (modes.indexOf(mode) + 1) % modes.length;
                    onSelectMode(modes[nextIdx]);
                  }}
                  className="px-2.5 py-0.5 bg-[#ff9f1c] text-[#1a1423] border-2 border-white rounded-lg font-extrabold text-[10px] sm:text-[11px] shadow hover:bg-[#ffbe0b] cursor-pointer"
                  title="Click to Switch Map"
                >
                  {gameWorld?.levelConfig.badgeText || getModeLabel(mode)}
                </button>

                <span className="px-2 py-0.5 bg-[#0e0a1a]/85 text-[#ffd166] border border-white/60 rounded-lg font-bold text-[10px] truncate max-w-[140px]">
                  📍 {zone} · 💢 -{stats.kutaiDmg}
                </span>

                {gameWorld?.levelConfig.powerName && (
                  <span className="hidden sm:inline-block px-2 py-0.5 bg-[#0e0a1a]/85 text-[#06d6a0] border border-[#06d6a0]/60 rounded-lg font-bold text-[10px]">
                    Lvl Power: {gameWorld.levelConfig.powerName}
                  </span>
                )}

                {activePowerLabel && activePowerTime > 0 && (
                  <span className="px-2 py-0.5 bg-[#ffd166] text-[#1a1423] border-2 border-white rounded-lg font-extrabold text-[10px] animate-pulse">
                    {activePowerLabel} ({activePowerTime}s)
                  </span>
                )}
                {isZeroGravity && (
                  <span className="px-2 py-0.5 bg-indigo-700 text-cyan-200 border border-cyan-300 rounded-lg font-extrabold text-[10px]">
                    🪐 ZERO GRAVITY
                  </span>
                )}
                {isDustStorm && (
                  <span className="px-2 py-0.5 bg-amber-900 text-amber-200 border border-amber-400 rounded-lg font-extrabold text-[10px]">
                    🌪️ AANDHI
                  </span>
                )}
                {isBlackout && (
                  <span className="px-2 py-0.5 bg-black text-amber-300 border border-amber-400 rounded-lg font-extrabold text-[10px]">
                    ⚡ BIJLI GUL
                  </span>
                )}
                {speedTimer > 0 && (
                  <span className="px-2 py-0.5 bg-amber-400 text-[#1a1423] rounded-lg font-extrabold text-[10px]">
                    ⚡ {speedTimer}s
                  </span>
                )}
                {shieldTimer > 0 && (
                  <span className="px-2 py-0.5 bg-sky-500 text-white rounded-lg font-extrabold text-[10px]">
                    🛡️ {shieldTimer}s
                  </span>
                )}
                {feverTimer > 0 && (
                  <span className="px-2 py-0.5 bg-orange-600 text-white rounded-lg font-extrabold text-[10px]">
                    🔥 2X {feverTimer}s
                  </span>
                )}
              </div>
            </div>

            {/* Top-Right Cluster: Wrapped Icon Grid + Compact Minimap (NEVER clips on 360px!) */}
            <div className="flex flex-col items-end gap-1.5 pointer-events-auto shrink-0">
              <div className="grid grid-cols-3 sm:flex items-center gap-1">
                <button
                  onClick={onOpenLeaderboard}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border-2 border-white/90 bg-[#ffd166] text-[#1a1423] flex items-center justify-center text-sm shadow hover:scale-105 cursor-pointer"
                  title="High Score Leaderboard [L]"
                >
                  🏆
                </button>

                <button
                  onClick={onOpenMemeBoard}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border-2 border-white/90 bg-gradient-to-tr from-[#ff006e] to-[#ff9f1c] text-white flex items-center justify-center text-sm shadow hover:scale-105 cursor-pointer ${
                    !memeEnabled ? 'opacity-50' : ''
                  }`}
                  title="Indian Meme Soundboard"
                >
                  😂
                </button>

                <button
                  onClick={() => gameWorld?.toggleCamera()}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border-2 border-white/90 bg-[#0e0a1a]/90 text-white flex items-center justify-center text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                  title={`Camera Angle: ${cameraMode.toUpperCase()} [V]`}
                >
                  🎥
                </button>

                <button
                  onClick={toggleSound}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border-2 border-white/90 bg-[#0e0a1a]/90 text-white flex items-center justify-center text-sm shadow hover:bg-[#1a1423] cursor-pointer ${
                    isMuted ? 'opacity-45' : ''
                  }`}
                  title="Mute / Unmute All Audio"
                >
                  {isMuted ? '🔇' : '🔊'}
                </button>

                <button
                  onClick={onOpenMap}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border-2 border-white/90 bg-[#0e0a1a]/90 text-white flex items-center justify-center text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                  title="Full Map [M]"
                >
                  🗺️
                </button>

                <button
                  onClick={onRestart}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border-2 border-white/90 bg-[#0e0a1a]/90 text-white flex items-center justify-center text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                  title="Restart Match"
                >
                  🔄
                </button>
              </div>

              {/* Compact Minimap */}
              <div
                onClick={onOpenMap}
                className="relative p-0.5 bg-[#0e0a1a]/90 border-2 border-white/90 rounded-xl shadow cursor-pointer hover:border-[#ffd166]"
                title="Click for Full Map [M]"
              >
                <canvas
                  ref={minimapCanvasRef}
                  width={100}
                  height={100}
                  className="w-16 h-16 sm:w-24 sm:h-24 rounded-lg block"
                />
                <div className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/75 text-[#ffd166] text-[7px] sm:text-[8px] font-extrabold">
                  MAP
                </div>
              </div>
            </div>
          </div>

          {/* Dedicated Non-Overlapping Toast / Meme / Event Row BELOW Top Bar */}
          <div className="flex flex-col items-center gap-1 pointer-events-none w-full">
            {memeToast && (
              <div className="px-3.5 py-1 rounded-full bg-[#ffd166] border-2 border-[#1a1423] font-extrabold text-xs text-[#1a1423] shadow-lg animate-bounce whitespace-nowrap">
                🔊 {memeToast}
              </div>
            )}
            {toast && (
              <div
                className={`px-3.5 py-1 rounded-full border-2 font-extrabold text-[11px] sm:text-xs text-white shadow-lg max-w-[92vw] truncate text-center ${
                  isToastAlert
                    ? 'bg-rose-700 border-white'
                    : toast.startsWith('🤖 SYSTEM:')
                    ? 'bg-slate-900/95 border-sky-400 text-sky-200'
                    : 'bg-[#0e0a1a]/90 border-[#ffd166]'
                }`}
              >
                {toast}
              </div>
            )}
            {eventBanner && !toast && (
              <div className="px-3.5 py-1 rounded-full bg-gradient-to-r from-[#ff5400] to-[#ff006e] border-2 border-[#ffd166] font-extrabold text-[11px] sm:text-xs text-white shadow-lg whitespace-nowrap">
                {eventBanner}
              </div>
            )}
          </div>
        </div>

        {/* MOB ESCAPE MODAL BAR (Center-Bottom above controls) */}
        {isMobbed && (
          <div
            className={`self-center w-[92vw] max-w-sm border-3 rounded-2xl p-3 shadow-2xl text-center pointer-events-auto animate-pulse ${
              isBlackout
                ? 'bg-rose-950 border-rose-500 shadow-[0_0_35px_rgba(255,0,0,0.9)]'
                : 'bg-rose-700 border-white'
            }`}
          >
            <div className="text-white font-extrabold text-xs sm:text-sm tracking-wide">
              {isBlackout
                ? `🌑 ANDHERA KUTAI! ${attackersCount} LOG (2X DAMAGE)!`
                : `🚨 ${attackersCount} LOG MILKE PEET RAHE HAIN!`}
            </div>
            <div className="w-full h-3.5 bg-black/60 border-2 border-white rounded-full overflow-hidden my-2">
              <div
                style={{ width: `${escapeMeter}%` }}
                className="h-full bg-gradient-to-r from-[#ffd166] to-[#06d6a0] transition-all duration-75"
              />
            </div>
            <button
              onClick={() => gameWorld?.mashEscape()}
              className="w-full py-2 bg-[#ffd166] text-[#1a1423] border-2 border-[#1a1423] rounded-xl font-extrabold text-sm shadow-[0_3px_0_#1a1423] active:translate-y-1 cursor-pointer"
            >
              🚀 MASH TAP / SPACE (UDNE KE LIYE!)
            </button>
          </div>
        )}

        {/* BOTTOM CONTROLS ROW: Virtual Joystick (Left) + Website Key Hint (Center) + Weapons & Bomb (Right) */}
        <div className="flex items-end justify-between gap-2 w-full">
          {/* Interactive Virtual Joystick */}
          <div className="pointer-events-auto flex flex-col items-center gap-1 select-none shrink-0">
            <div
              ref={joystickRef}
              className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#0e0a1a]/85 border-2 border-[#ffd166] shadow-xl touch-none cursor-grab active:cursor-grabbing flex items-center justify-center"
              title="Drag joystick or use WASD / Arrows"
            >
              <div className="absolute w-full h-[1px] bg-white/20 pointer-events-none" />
              <div className="absolute h-full w-[1px] bg-white/20 pointer-events-none" />
              <div
                ref={joyKnobRef}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#ffd166] border-2 border-[#1a1423] shadow-md pointer-events-none flex items-center justify-center text-xs"
              >
                ✈️
              </div>
            </div>
            <div className="px-2 py-0.5 rounded-md bg-[#0e0a1a]/85 border border-white/50 text-[#ffd166] text-[9px] font-extrabold uppercase tracking-wider pointer-events-none">
              Move
            </div>
          </div>

          {/* Desktop Website Controls Bar */}
          <div className="hidden lg:flex items-center gap-3 px-4 py-1.5 rounded-xl bg-[#0e0a1a]/80 border border-white/30 text-[11px] font-bold text-white/90">
            <span>WASD / Arrows: Fly</span>
            <span className="text-white/40">·</span>
            <span>Click Anywhere: Throw Chappal</span>
            <span className="text-white/40">·</span>
            <span>Space: Boost / Escape</span>
            <span className="text-white/40">·</span>
            <button
              type="button"
              onClick={toggleMeme}
              className="pointer-events-auto text-[#ffd166] hover:underline cursor-pointer"
            >
              😂 Memes: {memeEnabled ? 'ON' : 'OFF'}
            </button>
            <span className="text-white/40">·</span>
            <button
              type="button"
              onClick={toggleVoice}
              className="pointer-events-auto text-[#06d6a0] hover:underline cursor-pointer"
            >
              🗣️ Voice: {voiceEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Weapons & Bomb Cluster (2x2 on narrow phones, 1 row on desktop — zero right-edge clipping!) */}
          <div className="pointer-events-auto grid grid-cols-2 sm:flex sm:items-center gap-1.5 shrink-0">
            <button
              onClick={() => gameWorld?.selectWeapon('hawai')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl border-2 font-extrabold text-[11px] sm:text-xs cursor-pointer shadow transition-all ${
                activeWeapon === 'hawai'
                  ? 'bg-[#06d6a0] text-[#1a1423] border-white'
                  : 'bg-[#0e0a1a]/90 text-white border-white/80 hover:bg-[#1a1423]'
              }`}
            >
              🩴 Hawai [1]
            </button>
            <button
              onClick={() => gameWorld?.selectWeapon('rocket')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl border-2 font-extrabold text-[11px] sm:text-xs cursor-pointer shadow transition-all ${
                activeWeapon === 'rocket'
                  ? 'bg-[#06d6a0] text-[#1a1423] border-white'
                  : 'bg-[#0e0a1a]/90 text-white border-white/80 hover:bg-[#1a1423]'
              }`}
            >
              🚀 Rocket [2]
            </button>
            <button
              onClick={() => gameWorld?.selectWeapon('triple')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl border-2 font-extrabold text-[11px] sm:text-xs cursor-pointer shadow transition-all ${
                activeWeapon === 'triple'
                  ? 'bg-[#06d6a0] text-[#1a1423] border-white'
                  : 'bg-[#0e0a1a]/90 text-white border-white/80 hover:bg-[#1a1423]'
              }`}
            >
              🔥 Triple [3]
            </button>
            <button
              onClick={() => gameWorld?.throwBomb()}
              disabled={bombCd > 0}
              className={`px-3 sm:px-4 py-1.5 rounded-xl border-2 border-white font-extrabold text-[11px] sm:text-xs text-white shadow cursor-pointer ${
                bombCd > 0
                  ? 'bg-gray-700/85 opacity-60 cursor-not-allowed'
                  : 'bg-gradient-to-r from-[#ff5400] to-[#ff006e] hover:brightness-110 active:scale-95'
              }`}
            >
              💣 {bombCd > 0 ? `(${bombCd}s)` : 'BOMB [E]'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
