/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundManager } from '../audio/SoundManager';
import { isFullscreenActive, toggleGameFullscreen } from './fullscreen';
import { GameWorld } from './GameWorld';
import { CameraMode, GameMode, GameStats, getVehicleRadarSpec, isVehicleType, MAPS, WeaponType } from './types';
import {
  getVillageRoadPolylines,
  VILLAGE_BAGICHA,
  VILLAGE_BAZAAR,
  VILLAGE_CROP_FIELDS,
  VILLAGE_LAKE,
  VILLAGE_PLOWED_FIELDS,
} from './villageLayout';

interface HUDProps {
  gameWorld: GameWorld | null;
  stats: GameStats;
  mode: GameMode;
  onBackToMenu: () => void;
  onOpenMap: () => void;
  onSelectMode: (mode: GameMode) => void;
  onRestart: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  gameWorld,
  stats,
  mode,
  onBackToMenu,
  onOpenMap,
  onSelectMode,
  onRestart,
}) => {
  const [hp, setHp] = useState(100);
  const [zone, setZone] = useState('CHAI CHOWK');
  const [toast, setToast] = useState<string | null>('Chappal barsao!');
  const [isToastAlert, setIsToastAlert] = useState(false);
  const [isMobbed, setIsMobbed] = useState(false);
  const [escapeMeter, setEscapeMeter] = useState(0);
  const [attackersCount, setAttackersCount] = useState(0);
  const [eventBanner, setEventBanner] = useState<string | null>(null);
  const [speedTimer, setSpeedTimer] = useState(0);
  const [shieldTimer, setShieldTimer] = useState(0);
  const [feverTimer, setFeverTimer] = useState(0);
  const [activeWeapon, setActiveWeapon] = useState<WeaponType>('hawai');
  const [bombCd, setBombCd] = useState(0);
  const [bombVisibleTime, setBombVisibleTime] = useState(0);
  const [rocketUses, setRocketUses] = useState(0);
  const [rocketDisabled, setRocketDisabled] = useState(0);
  const [tripleUses, setTripleUses] = useState(0);
  const [tripleDisabled, setTripleDisabled] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(isFullscreenActive());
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
  const joyIconRef = useRef<HTMLSpanElement | null>(null);
  const joyHeadingRef = useRef<HTMLDivElement | null>(null);
  const joyFlashTimerRef = useRef<number | null>(null);
  const [joyStraightened, setJoyStraightened] = useState(false);
  const toastTimeoutRef = useRef<number | null>(null);

  // Track browser fullscreen changes
  useEffect(() => {
    const syncFs = () => setIsFullscreen(isFullscreenActive());
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  // Sync callbacks with GameWorld & SoundManager
  useEffect(() => {
    soundManager.onMemePlayed = undefined;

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

  // Minimap & 3D Projector Animation Loop (throttled state diffs to prevent 60fps React re-render storms)
  useEffect(() => {
    if (!gameWorld) return;

    let animId = 0;
    const miniCanvas = minimapCanvasRef.current;
    const miniCtx = miniCanvas?.getContext('2d');
    const projVector = new THREE.Vector3();
    let lastOverlaySync = 0;
    let lastBubbleSig = '';
    let lastPopupSig = '';
    let lastHeadingText = '';

    const prev = {
      hp: -1,
      bombCd: -1,
      bombVis: -1,
      rUses: -1,
      rDis: -1,
      tUses: -1,
      tDis: -1,
      weapon: '' as string,
      cam: '' as string,
      blackout: false,
      dust: false,
      spd: -1,
      shd: -1,
      fev: -1,
      powLbl: null as string | null,
      powTime: -1,
      zg: false,
      outBz: false,
    };

    const loop = (now: number = performance.now()) => {
      const nextHp = Math.ceil(gameWorld.playerHealth);
      if (nextHp !== prev.hp) { prev.hp = nextHp; setHp(nextHp); }
      const nextBombCd = Math.ceil(gameWorld.bombCooldown);
      if (nextBombCd !== prev.bombCd) { prev.bombCd = nextBombCd; setBombCd(nextBombCd); }
      const nextBombVis = Math.ceil(gameWorld.bombVisibleTimer);
      if (nextBombVis !== prev.bombVis) { prev.bombVis = nextBombVis; setBombVisibleTime(nextBombVis); }
      if (gameWorld.rocketUses !== prev.rUses) { prev.rUses = gameWorld.rocketUses; setRocketUses(gameWorld.rocketUses); }
      const nextRDis = Math.ceil(gameWorld.rocketDisabledTimer);
      if (nextRDis !== prev.rDis) { prev.rDis = nextRDis; setRocketDisabled(nextRDis); }
      if (gameWorld.tripleUses !== prev.tUses) { prev.tUses = gameWorld.tripleUses; setTripleUses(gameWorld.tripleUses); }
      const nextTDis = Math.ceil(gameWorld.tripleDisabledTimer);
      if (nextTDis !== prev.tDis) { prev.tDis = nextTDis; setTripleDisabled(nextTDis); }
      if (gameWorld.activeWeapon !== prev.weapon) { prev.weapon = gameWorld.activeWeapon; setActiveWeapon(gameWorld.activeWeapon); }
      if (gameWorld.cameraMode !== prev.cam) { prev.cam = gameWorld.cameraMode; setCameraMode(gameWorld.cameraMode); }
      if (gameWorld.isBlackout !== prev.blackout) { prev.blackout = gameWorld.isBlackout; setIsBlackout(gameWorld.isBlackout); }
      if (gameWorld.isDustStorm !== prev.dust) { prev.dust = gameWorld.isDustStorm; setIsDustStorm(gameWorld.isDustStorm); }
      const nextSpd = Math.ceil(gameWorld.speedBoostTimer);
      if (nextSpd !== prev.spd) { prev.spd = nextSpd; setSpeedTimer(nextSpd); }
      const nextShd = Math.ceil(gameWorld.shieldTimer);
      if (nextShd !== prev.shd) { prev.shd = nextShd; setShieldTimer(nextShd); }
      const nextFev = Math.ceil(gameWorld.feverTimer);
      if (nextFev !== prev.fev) { prev.fev = nextFev; setFeverTimer(nextFev); }
      if (gameWorld.activePowerLabel !== prev.powLbl) { prev.powLbl = gameWorld.activePowerLabel; setActivePowerLabel(gameWorld.activePowerLabel); }
      const nextPowT = Math.ceil(gameWorld.activePowerTime);
      if (nextPowT !== prev.powTime) { prev.powTime = nextPowT; setActivePowerTime(nextPowT); }
      if (gameWorld.isZeroGravity !== prev.zg) { prev.zg = gameWorld.isZeroGravity; setIsZeroGravity(gameWorld.isZeroGravity); }
      if (gameWorld.outsideBlueZone !== prev.outBz) { prev.outBz = gameWorld.outsideBlueZone; setOutsideBlueZone(gameWorld.outsideBlueZone); }

      // Update live compass heading directly on DOM ref (only writes on change)
      const hEl = joyHeadingRef.current;
      if (hEl && !hEl.dataset.flash) {
        const deg = Math.round(((gameWorld.currentHeadingDeg % 360) + 360) % 360);
        const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const cardinal = dirs[Math.round(deg / 45) % 8];
        const nextText = `▲ ${cardinal} · ${deg}°`;
        if (nextText !== lastHeadingText) {
          lastHeadingText = nextText;
          hEl.textContent = nextText;
        }
      }

      if (now - lastOverlaySync < 50) {
        animId = requestAnimationFrame(loop);
        return;
      }
      lastOverlaySync = now;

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

        miniCtx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        miniCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        if (gameWorld.mode === 'village' || gameWorld.mode === 'rainy') {
          if (gameWorld.mode === 'rainy') {
            miniCtx.fillStyle = 'rgba(16, 185, 129, 0.2)';
            miniCtx.fillRect(0, 0, mw, mh);
          }

          // 5 Crop fields + 2 Plowed Hal fields + Bagicha orchard + Gaon Bazaar
          const fieldColors: Record<string, string> = {
            sarson: 'rgba(234, 179, 8, 0.48)',
            gehu: 'rgba(245, 158, 11, 0.45)',
            makka: 'rgba(132, 204, 22, 0.42)',
            ganna: 'rgba(22, 163, 74, 0.48)',
            dhan: 'rgba(34, 197, 94, 0.45)',
            kela: 'rgba(101, 163, 13, 0.5)',
          };
          VILLAGE_CROP_FIELDS.forEach((cf) => {
            miniCtx.fillStyle = fieldColors[cf.kind] || 'rgba(34, 197, 94, 0.4)';
            miniCtx.fillRect(mCenter + (cf.x - cf.w / 2) * mScale, mCenter + (cf.z - cf.d / 2) * mScale, cf.w * mScale, cf.d * mScale);
          });
          VILLAGE_PLOWED_FIELDS.forEach((pf) => {
            miniCtx.fillStyle = 'rgba(120, 53, 15, 0.65)';
            miniCtx.fillRect(mCenter + (pf.x - pf.w / 2) * mScale, mCenter + (pf.z - pf.d / 2) * mScale, pf.w * mScale, pf.d * mScale);
          });
          miniCtx.fillStyle = 'rgba(21, 128, 61, 0.52)';
          miniCtx.fillRect(
            mCenter + (VILLAGE_BAGICHA.x - VILLAGE_BAGICHA.w / 2) * mScale,
            mCenter + (VILLAGE_BAGICHA.z - VILLAGE_BAGICHA.d / 2) * mScale,
            VILLAGE_BAGICHA.w * mScale,
            VILLAGE_BAGICHA.d * mScale
          );
          miniCtx.fillStyle = 'rgba(249, 115, 22, 0.62)';
          miniCtx.fillRect(
            mCenter + (VILLAGE_BAZAAR.x - VILLAGE_BAZAAR.w / 2) * mScale,
            mCenter + (VILLAGE_BAZAAR.z - VILLAGE_BAZAAR.d / 2) * mScale,
            VILLAGE_BAZAAR.w * mScale,
            VILLAGE_BAZAAR.d * mScale
          );

          // Pakka Talab Lake
          miniCtx.fillStyle = 'rgba(56, 189, 248, 0.68)';
          miniCtx.beginPath();
          miniCtx.ellipse(
            mCenter + VILLAGE_LAKE.x * mScale,
            mCenter + VILLAGE_LAKE.z * mScale,
            VILLAGE_LAKE.rx * mScale,
            VILLAGE_LAKE.rz * mScale,
            0,
            0,
            Math.PI * 2
          );
          miniCtx.fill();

          // Winding (Tedhi-Medhi) Kachhi Sadak splines
          miniCtx.strokeStyle = gameWorld.mode === 'rainy' ? 'rgba(180, 122, 74, 0.8)' : 'rgba(217, 159, 92, 0.82)';
          miniCtx.lineCap = 'round';
          miniCtx.lineJoin = 'round';
          getVillageRoadPolylines().forEach((road) => {
            miniCtx.lineWidth = Math.max(2, road.width * mScale);
            miniCtx.beginPath();
            road.points.forEach((pt, idx) => {
              const rx = mCenter + pt.x * mScale;
              const ry = mCenter + pt.z * mScale;
              if (idx === 0) miniCtx.moveTo(rx, ry);
              else miniCtx.lineTo(rx, ry);
            });
            miniCtx.stroke();
          });
        } else if (gameWorld.mode === 'mela') {
          miniCtx.fillRect(mCenter - 7 * mScale, 0, 14 * mScale, mh);
          miniCtx.fillRect(0, mCenter - 7 * mScale, mw, 14 * mScale);
          miniCtx.lineWidth = Math.max(2.5, 8 * mScale);
          miniCtx.strokeRect(mCenter - 65 * mScale, mCenter - 65 * mScale, 130 * mScale, 130 * mScale);
          miniCtx.strokeRect(mCenter - 112 * mScale, mCenter - 112 * mScale, 224 * mScale, 224 * mScale);
          miniCtx.beginPath();
          miniCtx.arc(mCenter, mCenter, 16 * mScale, 0, Math.PI * 2);
          miniCtx.stroke();
        } else {
          miniCtx.fillRect(mCenter - 7 * mScale, 0, 14 * mScale, mh);
          miniCtx.fillRect(0, mCenter - 7 * mScale, mw, 14 * mScale);
          miniCtx.fillRect(mCenter - 69 * mScale, 0, 10 * mScale, mh);
          miniCtx.fillRect(mCenter + 59 * mScale, 0, 10 * mScale, mh);
          miniCtx.fillRect(0, mCenter - 69 * mScale, mw, 10 * mScale);
          miniCtx.fillRect(0, mCenter + 59 * mScale, mw, 10 * mScale);
          miniCtx.lineWidth = Math.max(2.5, 8 * mScale);
          miniCtx.strokeRect(mCenter - 114 * mScale, mCenter - 114 * mScale, 228 * mScale, 228 * mScale);
          miniCtx.beginPath();
          miniCtx.arc(mCenter, mCenter, 20 * mScale, 0, Math.PI * 2);
          miniCtx.stroke();
        }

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
          const isVeh = isVehicleType(npc.type);
          const vSpec = isVeh ? getVehicleRadarSpec(npc.type) : null;
          miniCtx.fillStyle = npc.isVip
            ? '#fde047'
            : npc.isAngry
            ? '#ff0055'
            : vSpec
            ? vSpec.color
            : isCrowd
            ? 'rgba(245, 158, 11, 0.72)'
            : '#f59e0b';
          miniCtx.beginPath();
          miniCtx.arc(
            nx,
            ny,
            npc.isVip ? 2.6 : npc.isAngry ? 1.9 : vSpec ? Math.max(2.0, vSpec.radius * 0.45) : isCrowd ? 1.1 : 1.8,
            0,
            Math.PI * 2
          );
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

      // Red flashing hit dialogues right above hit NPC heads (max 3 visible)
      const cam = gameWorld.camera;
      const screenW = window.innerWidth;
      const screenH = window.innerHeight;
      const candidates: Array<{ id: string; text: string; x: number; y: number; isAngry: boolean; dist: number }> = [];

      gameWorld.npcs.forEach((npc) => {
        if (!npc.dialogue) return;
        const distToCam = Math.hypot(npc.x - gameWorld.playerPos.x, npc.z - gameWorld.playerPos.z);
        if (distToCam >= 48) return;

        const yOff = isVehicleType(npc.type) ? getVehicleRadarSpec(npc.type).labelHeight : 3.0;
        projVector.set(npc.x, npc.y + yOff, npc.z);
        projVector.project(cam);

        if (projVector.z > -1 && projVector.z < 1) {
          const sx = (projVector.x * 0.5 + 0.5) * screenW;
          const sy = (-(projVector.y * 0.5) + 0.5) * screenH;

          if (sx > 55 && sx < screenW - 55 && sy > 95 && sy < screenH - 110) {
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
        const tooClose = spacedBubbles.some((prev) => Math.hypot(prev.x - c.x, prev.y - c.y) < 110);
        if (!tooClose) spacedBubbles.push(c);
      }
      const nextBubbleSig = spacedBubbles.map((b) => `${b.id}:${Math.round(b.x)},${Math.round(b.y)}:${b.text}`).join('|');
      if (nextBubbleSig !== lastBubbleSig) {
        lastBubbleSig = nextBubbleSig;
        setBubbles(spacedBubbles);
      }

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
      const slicedPopups = activePopups.slice(0, 8);
      const nextPopupSig = slicedPopups.map((p) => `${p.id}:${Math.round(p.x)},${Math.round(p.y)}`).join('|');
      if (nextPopupSig !== lastPopupSig) {
        lastPopupSig = nextPopupSig;
        setPopups(slicedPopups);
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [gameWorld]);

  // Interactive Virtual Joystick (Heading-Aligned, Multi-Touch & Auto-Straighten on Release)
  useEffect(() => {
    const joy = joystickRef.current;
    const knob = joyKnobRef.current;
    const icon = joyIconRef.current;
    if (!joy || !knob || !gameWorld) return;

    let activePointerId: number | null = null;
    let centerX = 0;
    let centerY = 0;
    let maxDist = 48;
    let didSteerTurn = false;

    const resetKnobStraight = (flashStraight: boolean) => {
      knob.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
      knob.style.transform = 'translate(0px, 0px)';
      if (icon) {
        icon.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
        icon.style.transform = 'rotate(0deg)';
      }

      if (flashStraight) {
        setJoyStraightened(true);
        const hEl = joyHeadingRef.current;
        if (hEl) {
          hEl.dataset.flash = '1';
          hEl.textContent = '✓ STRAIGHT';
        }
        if (joyFlashTimerRef.current !== null) window.clearTimeout(joyFlashTimerRef.current);
        joyFlashTimerRef.current = window.setTimeout(() => {
          setJoyStraightened(false);
          const el = joyHeadingRef.current;
          if (el) delete el.dataset.flash;
          joyFlashTimerRef.current = null;
        }, 700);
      }
    };

    const updateFromPointer = (clientX: number, clientY: number) => {
      const dx = clientX - centerX;
      const dy = clientY - centerY;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const clampedDist = Math.min(dist, maxDist);
      const rawNorm = clampedDist / maxDist;

      // Rotate knob arrow to match thumb drag direction (0deg = straight ahead / up)
      const deg = (angle * 180) / Math.PI + 90;

      // Wide deadzone (0.16) + smooth 1.85 exponent curve prevents twitchy overshooting
      const deadzone = 0.16;
      if (rawNorm <= deadzone) {
        knob.style.transition = 'none';
        knob.style.transform = `translate(${Math.cos(angle) * clampedDist * 0.25}px, ${Math.sin(angle) * clampedDist * 0.25}px)`;
        if (icon) {
          icon.style.transition = 'none';
          icon.style.transform = 'rotate(0deg)';
        }
        gameWorld.touchMove = { x: 0, y: 0 };
        return;
      }

      const norm = (rawNorm - deadzone) / (1 - deadzone);
      const scaled = Math.pow(norm, 1.85) * 0.92;
      const kx = Math.cos(angle) * clampedDist;
      const ky = Math.sin(angle) * clampedDist;

      const moveX = Math.cos(angle) * scaled;
      const moveY = Math.sin(angle) * scaled;
      if (Math.abs(moveX) > 0.12) didSteerTurn = true;

      knob.style.transition = 'none';
      knob.style.transform = `translate(${kx}px, ${ky}px)`;
      if (icon) {
        icon.style.transition = 'none';
        icon.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      }
      gameWorld.touchMove = { x: moveX, y: moveY };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (activePointerId !== null) return;
      soundManager.unlock();
      activePointerId = e.pointerId;
      didSteerTurn = false;
      setJoyStraightened(false);
      const hEl = joyHeadingRef.current;
      if (hEl) delete hEl.dataset.flash;
      if (joyFlashTimerRef.current !== null) {
        window.clearTimeout(joyFlashTimerRef.current);
        joyFlashTimerRef.current = null;
      }
      try { joy.setPointerCapture(e.pointerId); } catch {}
      const rect = joy.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
      maxDist = Math.max(46, rect.width * 0.42);
      gameWorld.setJoystickActive(true);
      updateFromPointer(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      updateFromPointer(e.clientX, e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      try { joy.releasePointerCapture(e.pointerId); } catch {}
      gameWorld.setJoystickActive(false);
      resetKnobStraight(didSteerTurn);
      didSteerTurn = false;
    };

    joy.addEventListener('pointerdown', onPointerDown);
    joy.addEventListener('pointermove', onPointerMove);
    joy.addEventListener('pointerup', onPointerUp);
    joy.addEventListener('pointercancel', onPointerUp);

    return () => {
      if (joyFlashTimerRef.current !== null) {
        window.clearTimeout(joyFlashTimerRef.current);
        joyFlashTimerRef.current = null;
      }
      joy.removeEventListener('pointerdown', onPointerDown);
      joy.removeEventListener('pointermove', onPointerMove);
      joy.removeEventListener('pointerup', onPointerUp);
      joy.removeEventListener('pointercancel', onPointerUp);
    };
  }, [gameWorld]);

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
      {/* 3D World Projected Red Flashing Hit Dialogues */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-10">
        {bubbles.map((b) => (
          <div
            key={b.id}
            style={{ left: `${b.x}px`, top: `${b.y}px` }}
            className="absolute -translate-x-1/2 -translate-y-full px-2.5 py-0.5 rounded-lg border-2 border-red-200 bg-[#ff1e2d]/95 text-white font-extrabold text-[11px] sm:text-xs whitespace-nowrap shadow-[0_0_14px_rgba(255,30,45,0.9)] max-w-[220px] truncate animate-pulse"
          >
            {b.text}
          </div>
        ))}

        {/* 3D Floating Score & Blue System Poke Popups */}
        {popups.map((p) => {
          const isSystemBlue = p.color === '#38bdf8';
          return (
            <div
              key={p.id}
              style={{ left: `${p.x}px`, top: `${p.y}px`, color: isSystemBlue ? '#ffffff' : p.color }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 font-extrabold text-xs sm:text-sm whitespace-nowrap ${
                isSystemBlue
                  ? 'px-2.5 py-0.5 rounded-lg bg-[#0284c7]/95 border border-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.85)]'
                  : 'drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)]'
              }`}
            >
              {p.text}
            </div>
          );
        })}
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
      <div className="fixed inset-0 pointer-events-none z-30 flex flex-col justify-between px-2 sm:px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] gap-1.5">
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

          {/* Top-Right Cluster: Clean Match-Only Actions + Translucent Minimap */}
          <div className="flex flex-col items-end gap-1 pointer-events-auto shrink-0">
            <div className="flex items-center gap-1">
              <button
                onClick={onBackToMenu}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/85 text-[#ffd166] flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] hover:scale-105 cursor-pointer"
                title="Main Menu"
                aria-label="Main Menu"
              >
                🏠
              </button>

              <button
                onClick={() => gameWorld?.toggleCamera()}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/80 text-white flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                title={`Camera Angle: ${cameraMode.toUpperCase()} [V]`}
              >
                🎥
              </button>

              <button
                onClick={onOpenMap}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/80 text-white flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                title="Full Map [M]"
              >
                🗺️
              </button>

              <button
                onClick={() => { void toggleGameFullscreen(); }}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/85 bg-[#0e0a1a]/80 text-white flex items-center justify-center text-xs sm:text-sm shadow hover:bg-[#1a1423] cursor-pointer"
                title={isFullscreen ? 'Exit Fullscreen' : 'Play Fullscreen'}
              >
                {isFullscreen ? '🗗' : '⛶'}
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
            {toast && (
              <div
                className={`px-3 py-0.5 rounded-full border font-extrabold text-[10.5px] sm:text-xs shadow max-w-[90vw] truncate text-center ${
                  isToastAlert
                    ? 'bg-rose-700/90 border-white text-white'
                    : toast.startsWith('😂 ')
                    ? 'bg-sky-700/95 border-sky-200 text-white'
                    : 'bg-[#0e0a1a]/80 border-[#ffd166]/80 text-white'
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

          {/* BOTTOM CONTROLS ROW: Raised Virtual Joystick + Non-Clipped Action Buttons */}
          <div className="flex items-end justify-between gap-2 w-full min-w-0">
            {/* Interactive Virtual Joystick (Heading-aligned straight ahead with auto-straighten on release!) */}
            <div className="pointer-events-auto flex flex-col items-center gap-1 select-none shrink-0 mb-12 ml-1 sm:mb-0 sm:ml-0">
              <div
                ref={joystickRef}
                className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#0e0a1a]/75 border-[3px] shadow-xl touch-none cursor-grab active:cursor-grabbing flex items-center justify-center transition-colors duration-200 ${
                  joyStraightened
                    ? 'border-[#38bdf8] shadow-[0_0_16px_rgba(56,189,248,0.65)]'
                    : 'border-[#ffd166]/90'
                }`}
                title="Drag to steer · Release to lock straight ahead"
              >
                {/* Forward alignment guide arrow (always represents straight ahead along your current direction) */}
                <span
                  className={`absolute -top-2.5 text-[11px] font-black pointer-events-none transition-colors duration-200 drop-shadow ${
                    joyStraightened ? 'text-[#38bdf8]' : 'text-[#ffd166]'
                  }`}
                >
                  ▲
                </span>
                <div className="absolute w-full h-[1.5px] bg-white/15 pointer-events-none" />
                <div className="absolute h-full w-[1.5px] bg-white/15 pointer-events-none" />
                <div className="absolute top-0 bottom-1/2 w-[2px] bg-gradient-to-t from-[#ffd166]/45 to-transparent pointer-events-none" />
                <div
                  ref={joyKnobRef}
                  className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 border-[#1a1423] shadow-md pointer-events-none flex items-center justify-center transition-colors duration-200 ${
                    joyStraightened ? 'bg-[#38bdf8]' : 'bg-[#ffd166]'
                  }`}
                >
                  <span
                    ref={joyIconRef}
                    className="text-[#1a1423] font-black text-lg sm:text-xl leading-none select-none inline-block"
                  >
                    ▲
                  </span>
                </div>
              </div>
              <div
                ref={joyHeadingRef}
                className={`px-2 py-0.5 rounded bg-[#0e0a1a]/80 border text-[9px] font-extrabold uppercase tracking-wider pointer-events-none transition-colors duration-200 ${
                  joyStraightened
                    ? 'border-[#38bdf8]/80 text-[#38bdf8]'
                    : 'border-white/40 text-[#ffd166]'
                }`}
              >
                ▲ N · 0°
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
              <span>M: Map</span>
            </div>

            {/* Compact Weapons & Skill Timers Cluster (Wraps cleanly so no button clips on mobile) */}
            <div className="pointer-events-auto flex-1 min-w-0 sm:flex-none flex flex-wrap justify-end items-center gap-1.5 mb-2 sm:mb-0">
              <button
                onClick={() => gameWorld?.selectWeapon('hawai')}
                className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl border font-extrabold text-[10px] sm:text-xs whitespace-nowrap cursor-pointer shadow transition-all ${
                  activeWeapon === 'hawai'
                    ? 'bg-[#06d6a0] text-[#1a1423] border-white'
                    : 'bg-[#0e0a1a]/85 text-white border-white/75 hover:bg-[#1a1423]'
                }`}
              >
                🩴 Hawai<span className="hidden sm:inline"> [1]</span>
              </button>
              <button
                onClick={() => gameWorld?.selectWeapon('rocket')}
                disabled={rocketDisabled > 0}
                title={
                  rocketDisabled > 0
                    ? `Rocket cooldown: ${rocketDisabled}s`
                    : `Rocket remaining before 15s cooldown: ${Math.max(0, 10 - rocketUses)}/10`
                }
                className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl border font-extrabold text-[10px] sm:text-xs whitespace-nowrap shadow transition-all tabular-nums ${
                  rocketDisabled > 0
                    ? 'bg-slate-800/90 text-rose-300 border-rose-400/70 opacity-85 cursor-not-allowed'
                    : activeWeapon === 'rocket'
                    ? 'bg-[#06d6a0] text-[#1a1423] border-white cursor-pointer'
                    : 'bg-[#0e0a1a]/85 text-white border-white/75 hover:bg-[#1a1423] cursor-pointer'
                }`}
              >
                {rocketDisabled > 0 ? (
                  <>🚀 Rocket ⏳{rocketDisabled}s</>
                ) : (
                  <>
                    🚀 Rocket<span className="hidden sm:inline"> [2]</span> ({Math.max(0, 10 - rocketUses)}
                    <span className="hidden sm:inline">/10</span>)
                  </>
                )}
              </button>
              <button
                onClick={() => gameWorld?.selectWeapon('triple')}
                disabled={tripleDisabled > 0}
                title={
                  tripleDisabled > 0
                    ? `Triple cooldown: ${tripleDisabled}s`
                    : `Triple remaining before 20s cooldown: ${Math.max(0, 10 - tripleUses)}/10`
                }
                className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl border font-extrabold text-[10px] sm:text-xs whitespace-nowrap shadow transition-all tabular-nums ${
                  tripleDisabled > 0
                    ? 'bg-slate-800/90 text-amber-300 border-amber-400/70 opacity-85 cursor-not-allowed'
                    : activeWeapon === 'triple'
                    ? 'bg-[#06d6a0] text-[#1a1423] border-white cursor-pointer'
                    : 'bg-[#0e0a1a]/85 text-white border-white/75 hover:bg-[#1a1423] cursor-pointer'
                }`}
              >
                {tripleDisabled > 0 ? (
                  <>🔥 Triple ⏳{tripleDisabled}s</>
                ) : (
                  <>
                    🔥 Triple<span className="hidden sm:inline"> [3]</span> ({Math.max(0, 10 - tripleUses)}
                    <span className="hidden sm:inline">/10</span>)
                  </>
                )}
              </button>
              {bombVisibleTime > 0 && (
                <button
                  onClick={() => gameWorld?.throwBomb()}
                  disabled={bombCd > 0}
                  className={`px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-xl border-2 border-yellow-300 font-extrabold text-[10px] sm:text-xs whitespace-nowrap text-white shadow-lg tabular-nums ${
                    bombCd > 0
                      ? 'bg-gray-700/85 opacity-70 cursor-not-allowed'
                      : 'bg-gradient-to-r from-[#ff5400] to-[#ff006e] hover:brightness-110 active:scale-95 animate-pulse cursor-pointer'
                  }`}
                >
                  {bombCd > 0 ? (
                    <>💣 {bombCd}s · {bombVisibleTime}s</>
                  ) : (
                    <>
                      💣 BOMB<span className="hidden sm:inline"> [E]</span> · {bombVisibleTime}s
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
