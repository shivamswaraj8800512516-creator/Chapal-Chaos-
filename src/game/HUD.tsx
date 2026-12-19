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
  const [outsideBlueZone, setOutsideBlueZone] = useState(false);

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
      }, alert ? 2400 : 1700);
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
    gameWorld.onBlueZoneChange = (outside) => setOutsideBlueZone(outside);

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
      setOutsideBlueZone(gameWorld.outsideBlueZone);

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
          const sx = mCenter + sam.x * mScale;
          const sy = mCenter + sam.z * mScale;
          miniCtx.fillStyle = '#facc15';
          miniCtx.strokeStyle = '#ffffff';
          miniCtx.lineWidth = 1;
          miniCtx.beginPath();
          miniCtx.arc(sx, sy, 3.2, 0, Math.PI * 2);
          miniCtx.fill();
          miniCtx.stroke();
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

        // PUBG Blue Zone outer mask & White Safe Zone circle
        const bzX = mCenter + gameWorld.blueCenterX * mScale;
        const bzY = mCenter + gameWorld.blueCenterZ * mScale;
        const bzR = Math.max(4, gameWorld.blueRadius * mScale);
        miniCtx.save();
        miniCtx.fillStyle = 'rgba(14, 165, 233, 0.34)';
        miniCtx.beginPath();
        miniCtx.rect(0, 0, mw, mh);
        miniCtx.arc(bzX, bzY, bzR, 0, Math.PI * 2, true);
        miniCtx.fill();
        miniCtx.strokeStyle = '#38bdf8';
        miniCtx.lineWidth = 1.6;
        miniCtx.beginPath();
        miniCtx.arc(bzX, bzY, bzR, 0, Math.PI * 2);
        miniCtx.stroke();

        const szX = mCenter + gameWorld.safeCenterX * mScale;
        const szY = mCenter + gameWorld.safeCenterZ * mScale;
        const szR = Math.max(3, gameWorld.safeRadius * mScale);
        miniCtx.setLineDash([3, 2]);
        miniCtx.strokeStyle = '#ffffff';
        miniCtx.lineWidth = 1.3;
        miniCtx.beginPath();
        miniCtx.arc(szX, szY, szR, 0, Math.PI * 2);
        miniCtx.stroke();
        miniCtx.restore();
      }

      // Clamped, non-overlapping 3D speech bubbles (max 2, never blocking player center!)
      const cam = gameWorld.camera;
      const screenW = window.innerWidth;
      const screenH = window.innerHeight;
      const candidates: Array<{ id: string; text: string; x: number; y: number; isAngry: boolean; dist: number }> = [];

      gameWorld.npcs.forEach((npc) => {
        if (!npc.dialogue) return;
        const distToCam = Math.hypot(npc.x - gameWorld.playerPos.x, npc.z - gameWorld.playerPos.z);
        if (distToCam >= 30) return;

        projVector.set(npc.x, npc.y + (npc.type === 'auto' ? 2.8 : 2.3), npc.z);
        projVector.project(cam);

        if (projVector.z > -1 && projVector.z < 1) {
          const sx = (projVector.x * 0.5 + 0.5) * screenW;
          const sy = (-(projVector.y * 0.5) + 0.5) * screenH;

          // Keep outside HUD edges AND outside the center player character zone!
          const nearPlayerCenter = Math.hypot(sx - screenW * 0.5, sy - screenH * 0.62) < 90;
          if (!nearPlayerCenter && sx > 90 && sx < screenW - 90 && sy > 125 && sy < screenH - 135) {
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
        if (spacedBubbles.length >= 2) break;
        const tooClose = spacedBubbles.some((prev) => Math.hypot(prev.x - c.x, prev.y - c.y) < 135);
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
      const rect = joy.getBoundingClientRect();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const dist = Math.hypot(dx, dy);
      const maxDist = Math.max(40, rect.width * 0.36);
      const angle = Math.atan2(dy, dx);
      const clampedDist = Math.min(dist, maxDist);
      const rawNorm = clampedDist / maxDist;

      // Deadzone (0.18) + nonlinear response curve for rock-solid small movements
      const deadzone = 0.18;
      if (rawNorm <= deadzone) {
        knob.style.transform = `translate(${Math.cos(angle) * clampedDist * 0.35}px, ${Math.sin(angle) * clampedDist * 0.35}px)`;
        gameWorld.touchMove = { x: 0, y: 0 };
        return;
      }

      const scaled = Math.pow((rawNorm - deadzone) / (1 - deadzone), 1.65);
      const kx = Math.cos(angle) * clampedDist;
      const ky = Math.sin(angle) * clampedDist;

      knob.style.transform = `translate(${kx}px, ${ky}px)`;
      gameWorld.touchMove = {
        x: Math.cos(angle) * scaled,
        y: Math.sin(angle) * scaled,
      };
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
            className={`absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded-lg border font-extrabold text-[10px] whitespace-nowrap shadow max-w-[195px] truncate ${
              b.isAngry
                ? 'bg-rose-600/90 text-white border-white/80'
                : 'bg-[#0e0a1a]/80 text-[#ffd166] border-[#ffd166]/70'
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
      <div
        style={{ opacity: outsideBlueZone ? 0.85 : 0 }}
        className={`fixed inset-0 pointer-events-none z-20 bg-[radial-gradient(circle_at_50%_50%,transparent_52%,rgba(14,165,233,0.42)_82%,rgba(2,132,199,0.78)_100%)] transition-opacity duration-300 ${
          outsideBlueZone ? 'animate-pulse' : ''
        }`}
      />

      {/* Responsive Ultra-Clean Non-Blocking HUD Layer */}
      <div className="fixed inset-0 pointer-events-none z-30 flex flex-col justify-between p-2 sm:p-3 gap-1.5">
        {/* TOP BAR (Slim Stats Left + Compact Icons & Minimap Right) */}
        <div className="flex justify-between items-start gap-2 w-full">
          {/* Top-Left Cluster: Strictly 2 compact rows so 85%+ of 3D world stays visible! */}
          <div className="flex flex-col gap-1 min-w-0 flex-1 max-w-[calc(100%-108px)] sm:max-w-none">
            {/* Row 1: Unified Compact Stats + HP + Target Pill */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-2.5 py-1 bg-[#0e0a1a]/75 border border-white/75 rounded-xl text-white">
                <div className="flex items-baseline gap-1">
                  <span className="text-[8px] font-extrabold text-[#ffd166] uppercase">Score</span>
                  <span className="text-xs sm:text-sm font-extrabold tabular-nums">
                    {stats.score.toLocaleString()}
                  </span>
                </div>
                <div className="w-[1px] h-3.5 bg-white/20" />
                <div className="flex items-baseline gap-1">
                  <span className="text-[8px] font-extrabold text-[#ffd166] uppercase">Best</span>
                  <span className="text-xs sm:text-sm font-extrabold text-[#ffd166] tabular-nums">
                    {stats.bestScore.toLocaleString()}
                  </span>
                </div>
                <div className="w-[1px] h-3.5 bg-white/20" />
                <div className="flex items-baseline gap-1">
                  <span className="text-[8px] font-extrabold text-[#06d6a0] uppercase">⏱️</span>
                  <span
                    className={`text-xs sm:text-sm font-extrabold tabular-nums ${
                      stats.matchTimeLeft <= 30 ? 'text-[#ff3b30] animate-pulse' : 'text-[#06d6a0]'
                    }`}
                  >
                    {formatTimer(stats.matchTimeLeft)}
                  </span>
                </div>
                <div className="hidden sm:block w-[1px] h-3.5 bg-white/20" />
                <div className="flex items-center gap-1.5 min-w-[82px]">
                  <span className="text-[9px] font-extrabold text-rose-300">❤️ {hp}</span>
                  <div className="w-11 sm:w-14 h-1.5 bg-black/60 border border-white/60 rounded-full overflow-hidden">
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
                <div className="w-[1px] h-3.5 bg-white/20" />
                <div className="flex items-center gap-1.5 min-w-[92px]">
                  <span className="text-[9px] font-extrabold text-[#ffd166] tabular-nums">
                    🎯 {Math.min(stats.levelHits, stats.levelGoal)}/{stats.levelGoal}
                  </span>
                  <div className="w-11 sm:w-14 h-1.5 bg-black/60 border border-white/60 rounded-full overflow-hidden">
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

              {stats.combo > 1 && (
                <div className="px-2 py-0.5 bg-[#ff0055]/90 border border-white rounded-lg text-white font-extrabold text-[10px] sm:text-xs animate-pulse">
                  {stats.comboMultiplier}x COMBO
                </div>
              )}
            </div>

            {/* Row 2: Slim Map Badge + Active Power / Status Only */}
            <div className="flex flex-wrap items-center gap-1 pointer-events-auto">
              <button
                onClick={() => {
                  const modes: GameMode[] = ['city', 'village', 'rainy', 'night', 'mela'];
                  const nextIdx = (modes.indexOf(mode) + 1) % modes.length;
                  onSelectMode(modes[nextIdx]);
                }}
                className="px-2 py-0.5 bg-[#ff9f1c]/95 text-[#1a1423] border border-white/90 rounded-lg font-extrabold text-[9.5px] sm:text-[10.5px] shadow hover:bg-[#ffbe0b] cursor-pointer"
                title="Click to Switch Map"
              >
                {gameWorld?.levelConfig.badgeText || getModeLabel(mode)}
              </button>

              <span className="hidden sm:inline-block px-2 py-0.5 bg-[#0e0a1a]/75 text-[#ffd166] border border-white/40 rounded-lg font-bold text-[10px] truncate max-w-[140px]">
                📍 {zone}
              </span>

              <span
                className={`px-2 py-0.5 rounded-lg border font-extrabold text-[9.5px] tabular-nums ${
                  stats.outsideBlueZone
                    ? 'bg-sky-600 text-white border-white animate-pulse'
                    : stats.blueZoneShrinking
                    ? 'bg-sky-900/90 text-sky-200 border-sky-400'
                    : 'bg-[#0e0a1a]/75 text-sky-300 border-sky-400/60'
                }`}
                title="PUBG Blue Zone Phase & Timer"
              >
                {stats.outsideBlueZone
                  ? `⚡ ZONE BAHAR!`
                  : stats.blueZoneShrinking
                  ? `🔵 SHRINK Z${stats.blueZonePhase} ${stats.blueZoneTimer}s`
                  : `🔵 Z${stats.blueZonePhase} ${stats.blueZoneTimer}s`}
              </span>

              <span
                className={`px-2 py-0.5 rounded-lg border font-extrabold text-[9.5px] tabular-nums ${
                  stats.wastedChappals > 10
                    ? 'bg-rose-700 text-white border-white animate-pulse'
                    : stats.wastedChappals >= 7
                    ? 'bg-amber-600 text-white border-white'
                    : 'bg-[#0e0a1a]/75 text-slate-200 border-white/40'
                }`}
                title="Wasted Chappals (10 ke baad har miss par -5 HP)"
              >
                🩴 {stats.wastedChappals}/10{stats.wastedChappals > 10 ? ' (-5 HP)' : ''}
              </span>

              {activePowerLabel && activePowerTime > 0 && (
                <span className="px-2 py-0.5 bg-[#ffd166]/95 text-[#1a1423] border border-white rounded-lg font-extrabold text-[9.5px] animate-pulse">
                  {activePowerLabel} ({activePowerTime}s)
                </span>
              )}
              {isZeroGravity && (
                <span className="px-2 py-0.5 bg-indigo-700/90 text-cyan-200 border border-cyan-300 rounded-lg font-extrabold text-[9.5px]">
                  🪐 ZERO-G
                </span>
              )}
              {isDustStorm && (
                <span className="px-2 py-0.5 bg-amber-900/90 text-amber-200 border border-amber-400 rounded-lg font-extrabold text-[9.5px]">
                  🌪️ AANDHI
                </span>
              )}
              {isBlackout && (
                <span className="px-2 py-0.5 bg-black/90 text-amber-300 border border-amber-400 rounded-lg font-extrabold text-[9.5px]">
                  ⚡ BIJLI GUL
                </span>
              )}
              {speedTimer > 0 && (
                <span className="px-1.5 py-0.5 bg-amber-400/95 text-[#1a1423] rounded-lg font-extrabold text-[9.5px]">
                  ⚡ {speedTimer}s
                </span>
              )}
              {shieldTimer > 0 && (
                <span className="px-1.5 py-0.5 bg-sky-500/95 text-white rounded-lg font-extrabold text-[9.5px]">
                  🛡️ {shieldTimer}s
                </span>
              )}
              {feverTimer > 0 && (
                <span className="px-1.5 py-0.5 bg-orange-600/95 text-white rounded-lg font-extrabold text-[9.5px]">
                  🔥 2X {feverTimer}s
                </span>
              )}
            </div>
          </div>

          {/* Top-Right Cluster: Compact Action Grid + Translucent Minimap */}
          <div className="flex flex-col items-end gap-1 pointer-events-auto shrink-0">
            <div className="grid grid-cols-3 sm:flex items-center gap-1">
              <button
                onClick={onOpenLeaderboard}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#ffd166]/95 text-[#1a1423] flex items-center justify-center text-xs sm:text-sm shadow hover:scale-105 cursor-pointer"
                title="High Score Leaderboard [L]"
              >
                🏆
              </button>

              <button
                onClick={onOpenMemeBoard}
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-gradient-to-tr from-[#ff006e] to-[#ff9f1c] text-white flex items-center justify-center text-xs sm:text-sm shadow hover:scale-105 cursor-pointer ${
                  !memeEnabled ? 'opacity-50' : ''
                }`}
                title="Indian Meme Soundboard"
              >
                😂
              </button>

              <button
                onClick={() => gameWorld?.toggleCamera()}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/80 text-white flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                title={`Camera Angle: ${cameraMode.toUpperCase()} [V]`}
              >
                🎥
              </button>

              <button
                onClick={toggleSound}
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/80 text-white flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] cursor-pointer ${
                  isMuted ? 'opacity-45' : ''
                }`}
                title="Mute / Unmute All Audio"
              >
                {isMuted ? '🔇' : '🔊'}
              </button>

              <button
                onClick={onOpenMap}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/80 text-white flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                title="Full Map [M]"
              >
                🗺️
              </button>

              <button
                onClick={onRestart}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/80 text-white flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                title="Restart Match"
              >
                🔄
              </button>
            </div>

            {/* Compact Semi-Transparent Minimap */}
            <div
              onClick={onOpenMap}
              className="relative p-0.5 bg-[#0e0a1a]/70 border border-white/75 rounded-xl shadow cursor-pointer hover:border-[#ffd166] opacity-85"
              title="Click for Full Map [M]"
            >
              <canvas
                ref={minimapCanvasRef}
                width={100}
                height={100}
                className="w-14 h-14 sm:w-20 sm:h-20 rounded-lg block"
              />
              <div className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-[#ffd166] text-[7px] font-extrabold">
                MAP
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM SECTION: Non-Blocking Toast + Mob Escape + Compact Controls */}
        <div className="flex flex-col gap-1.5 w-full">
          {/* Sleek Toast / Event / System Miss Pill positioned safely near bottom above controls */}
          <div className="flex flex-col items-center gap-1 pointer-events-none w-full">
            {memeToast && (
              <div className="px-3 py-0.5 rounded-full bg-[#ffd166]/95 border border-[#1a1423] font-extrabold text-[11px] text-[#1a1423] shadow whitespace-nowrap">
                🔊 {memeToast}
              </div>
            )}
            {toast && (
              <div
                className={`px-3 py-0.5 rounded-full border font-extrabold text-[10.5px] sm:text-xs text-white shadow max-w-[90vw] truncate text-center ${
                  isToastAlert
                    ? 'bg-rose-700/90 border-white'
                    : toast.startsWith('🤖 SYSTEM:')
                    ? 'bg-slate-900/85 border-sky-400 text-sky-200'
                    : 'bg-[#0e0a1a]/80 border-[#ffd166]/80'
                }`}
              >
                {toast}
              </div>
            )}
            {eventBanner && !toast && (
              <div className="px-3 py-0.5 rounded-full bg-gradient-to-r from-[#ff5400]/90 to-[#ff006e]/90 border border-[#ffd166] font-extrabold text-[10.5px] sm:text-xs text-white shadow whitespace-nowrap">
                {eventBanner}
              </div>
            )}
          </div>

          {/* MOB ESCAPE MODAL BAR (Center-Bottom above controls) */}
          {isMobbed && (
            <div
              className={`self-center w-[90vw] max-w-sm border-2 rounded-2xl p-2.5 shadow-2xl text-center pointer-events-auto animate-pulse ${
                isBlackout
                  ? 'bg-rose-950/95 border-rose-500 shadow-[0_0_30px_rgba(255,0,0,0.9)]'
                  : 'bg-rose-700/95 border-white'
              }`}
            >
              <div className="text-white font-extrabold text-xs sm:text-sm tracking-wide">
                {isBlackout
                  ? `🌑 ANDHERA KUTAI! ${attackersCount} LOG (2X DAMAGE)!`
                  : `🚨 ${attackersCount} LOG MILKE PEET RAHE HAIN!`}
              </div>
              <div className="w-full h-3 bg-black/60 border border-white rounded-full overflow-hidden my-1.5">
                <div
                  style={{ width: `${escapeMeter}%` }}
                  className="h-full bg-gradient-to-r from-[#ffd166] to-[#06d6a0] transition-all duration-75"
                />
              </div>
              <button
                onClick={() => gameWorld?.mashEscape()}
                className="w-full py-1.5 bg-[#ffd166] text-[#1a1423] border-2 border-[#1a1423] rounded-xl font-extrabold text-xs sm:text-sm shadow-[0_2px_0_#1a1423] active:translate-y-0.5 cursor-pointer"
              >
                🚀 MASH TAP / SPACE (UDNE KE LIYE!)
              </button>
            </div>
          )}

          {/* BOTTOM CONTROLS ROW: Compact Virtual Joystick + Website Hint + Weapons & Bomb */}
          <div className="flex items-end justify-between gap-2 w-full">
            {/* Interactive Virtual Joystick (Larger thumb-friendly pad) */}
            <div className="pointer-events-auto flex flex-col items-center gap-1 select-none shrink-0">
              <div
                ref={joystickRef}
                className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#0e0a1a]/75 border-[3px] border-[#ffd166]/90 shadow-xl touch-none cursor-grab active:cursor-grabbing flex items-center justify-center"
                title="Drag joystick or use WASD / Arrows"
              >
                <div className="absolute w-full h-[1.5px] bg-white/20 pointer-events-none" />
                <div className="absolute h-full w-[1.5px] bg-white/20 pointer-events-none" />
                <div
                  ref={joyKnobRef}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#ffd166] border-2 border-[#1a1423] shadow-md pointer-events-none flex items-center justify-center text-base sm:text-lg"
                >
                  ✈️
                </div>
              </div>
              <div className="px-2 py-0.5 rounded bg-[#0e0a1a]/75 border border-white/40 text-[#ffd166] text-[9px] font-extrabold uppercase tracking-wider pointer-events-none">
                Move
              </div>
            </div>

            {/* Desktop Website Controls Bar */}
            <div className="hidden lg:flex items-center gap-3 px-3.5 py-1 rounded-xl bg-[#0e0a1a]/75 border border-white/25 text-[11px] font-bold text-white/90">
              <span>Joystick / WASD: Fly & Turn</span>
              <span className="text-white/40">·</span>
              <span>Tap / Click: Hit</span>
              <span className="text-white/40">·</span>
              <span>Space: Boost</span>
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

            {/* Compact Weapons & Bomb Cluster */}
            <div className="pointer-events-auto grid grid-cols-2 sm:flex sm:items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                onClick={() => gameWorld?.selectWeapon('hawai')}
                className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl border font-extrabold text-[10px] sm:text-xs cursor-pointer shadow transition-all ${
                  activeWeapon === 'hawai'
                    ? 'bg-[#06d6a0] text-[#1a1423] border-white'
                    : 'bg-[#0e0a1a]/80 text-white border-white/75 hover:bg-[#1a1423]'
                }`}
              >
                🩴 Hawai [1]
              </button>
              <button
                onClick={() => gameWorld?.selectWeapon('rocket')}
                className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl border font-extrabold text-[10px] sm:text-xs cursor-pointer shadow transition-all ${
                  activeWeapon === 'rocket'
                    ? 'bg-[#06d6a0] text-[#1a1423] border-white'
                    : 'bg-[#0e0a1a]/80 text-white border-white/75 hover:bg-[#1a1423]'
                }`}
              >
                🚀 Rocket [2]
              </button>
              <button
                onClick={() => gameWorld?.selectWeapon('triple')}
                className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl border font-extrabold text-[10px] sm:text-xs cursor-pointer shadow transition-all ${
                  activeWeapon === 'triple'
                    ? 'bg-[#06d6a0] text-[#1a1423] border-white'
                    : 'bg-[#0e0a1a]/80 text-white border-white/75 hover:bg-[#1a1423]'
                }`}
              >
                🔥 Triple [3]
              </button>
              <button
                onClick={() => gameWorld?.throwBomb()}
                disabled={bombCd > 0}
                className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-xl border border-white font-extrabold text-[10px] sm:text-xs text-white shadow cursor-pointer ${
                  bombCd > 0
                    ? 'bg-gray-700/80 opacity-60 cursor-not-allowed'
                    : 'bg-gradient-to-r from-[#ff5400] to-[#ff006e] hover:brightness-110 active:scale-95'
                }`}
              >
                💣 {bombCd > 0 ? `(${bombCd}s)` : 'BOMB [E]'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
