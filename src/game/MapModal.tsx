/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import { GameWorld } from './GameWorld';
import { Landmark } from './types';

interface MapModalProps {
  isOpen: boolean;
  onClose: () => void;
  gameWorld: GameWorld | null;
}

export const MapModal: React.FC<MapModalProps> = ({ isOpen, onClose, gameWorld }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isOpen || !gameWorld) return;

    let animId = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderMap = () => {
      const w = canvas.width;
      const h = canvas.height;
      const center = w / 2;
      const worldSpan = gameWorld.mapBound * 2.15;
      const scale = w / worldSpan;

      // Background
      ctx.fillStyle =
        gameWorld.mode === 'village'
          ? '#15803d'
          : gameWorld.mode === 'mela'
          ? '#2e1045'
          : gameWorld.mode === 'rainy'
          ? '#334155'
          : '#0f172a';
      ctx.fillRect(0, 0, w, h);

      // Grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= w; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }

      // Expanded streets / cross roads
      ctx.fillStyle =
        gameWorld.mode === 'village' || gameWorld.mode === 'rainy'
          ? '#b45309'
          : gameWorld.mode === 'mela'
          ? '#6b21a8'
          : '#475569';
      ctx.fillRect(center - 7 * scale, 0, 14 * scale, h);
      ctx.fillRect(0, center - 7 * scale, w, 14 * scale);
      if (gameWorld.mode === 'city' || gameWorld.mode === 'night' || gameWorld.mode === 'mela') {
        ctx.fillRect(center - 69 * scale, 0, 10 * scale, h);
        ctx.fillRect(center + 59 * scale, 0, 10 * scale, h);
        ctx.fillRect(0, center - 69 * scale, w, 10 * scale);
        ctx.fillRect(0, center + 59 * scale, w, 10 * scale);
      }

      // Power-ups on map
      gameWorld.powerUps.forEach((pu) => {
        if (!pu.active) return;
        const px = center + pu.x * scale;
        const py = center + pu.z * scale;
        ctx.fillStyle = pu.color;
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      });

      // Red LPG Cylinders
      gameWorld.lpgCylinders.forEach((cyl) => {
        if (cyl.exploded) return;
        const cx = center + cyl.x * scale;
        const cy = center + cyl.z * scale;
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(cx - 4, cy - 4, 8, 8);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(cx - 4, cy - 4, 8, 8);
      });

      // Golden Samosas
      gameWorld.goldenSamosas.forEach((sam) => {
        if (!sam.active) return;
        const sx = center + sam.x * scale;
        const sy = center + sam.z * scale;
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 5.5);
        ctx.lineTo(sx + 5, sy);
        ctx.lineTo(sx, sy + 5.5);
        ctx.lineTo(sx - 5, sy);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1a1423';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      // NPCs across all 4 quadrants (220+ InstancedMesh crowd)
      gameWorld.npcs.forEach((npc) => {
        const nx = center + npc.x * scale;
        const ny = center + npc.z * scale;
        const isCrowd = npc.instIndex !== undefined;

        if (npc.isVip) {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(nx, ny, 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          ctx.fillStyle = npc.isAngry
            ? '#ff0055'
            : npc.type === 'auto'
            ? '#06d6a0'
            : isCrowd
            ? 'rgba(245, 158, 11, 0.8)'
            : '#f59e0b';
          ctx.beginPath();
          ctx.arc(nx, ny, npc.type === 'auto' ? 4.2 : isCrowd ? 1.8 : 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Landmarks
      gameWorld.landmarks.forEach((lm) => {
        const lx = center + lm.x * scale;
        const ly = center + lm.z * scale;

        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(lx, ly, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1a1423';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.font = '10.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lm.icon, lx, ly);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.font = 'bold 8.5px sans-serif';
        const tw = ctx.measureText(lm.name).width;
        ctx.fillRect(lx - tw / 2 - 3, ly + 8.5, tw + 6, 11);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(lm.name, lx, ly + 14);
      });

      // Player
      const px = center + gameWorld.playerPos.x * scale;
      const py = center + gameWorld.playerPos.z * scale;

      // Heading cone
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-gameWorld.playerRot.y);

      ctx.fillStyle = 'rgba(6, 214, 160, 0.35)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 24, -Math.PI / 2 - 0.4, -Math.PI / 2 + 0.4);
      ctx.closePath();
      ctx.fill();

      // Player dot
      ctx.fillStyle = '#06d6a0';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1a1423';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Heading needle
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -12);
      ctx.stroke();

      ctx.restore();

      // PUBG Blue Zone Outer Mask & Ring + White Safe Zone Target Ring
      const bzX = center + gameWorld.blueCenterX * scale;
      const bzY = center + gameWorld.blueCenterZ * scale;
      const bzR = Math.max(8, gameWorld.blueRadius * scale);
      ctx.save();
      ctx.fillStyle = 'rgba(14, 165, 233, 0.28)';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.arc(bzX, bzY, bzR, 0, Math.PI * 2, true);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(bzX, bzY, bzR, 0, Math.PI * 2);
      ctx.stroke();

      const szX = center + gameWorld.safeCenterX * scale;
      const szY = center + gameWorld.safeCenterZ * scale;
      const szR = Math.max(6, gameWorld.safeRadius * scale);
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(szX, szY, szR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      animId = requestAnimationFrame(renderMap);
    };

    renderMap();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [isOpen, gameWorld]);

  if (!isOpen || !gameWorld) return null;



  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const clickY = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const w = canvas.width;
    const center = w / 2;
    const scale = w / (gameWorld.mapBound * 2.15);

    const worldX = Math.max(-gameWorld.mapBound + 6, Math.min(gameWorld.mapBound - 6, (clickX - center) / scale));
    const worldZ = Math.max(-gameWorld.mapBound + 6, Math.min(gameWorld.mapBound - 6, (clickY - center) / scale));

    gameWorld.playerPos.x = worldX;
    gameWorld.playerPos.z = worldZ;
    gameWorld.playerPos.y = 8.5;
    gameWorld.onToast?.('Udd ke nai jagah pahunch gaye! ✈️');
    onClose();
  };

  const handleLandmarkClick = (lm: Landmark) => {
    gameWorld.flyToLandmark(lm.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75">
      <div className="w-full max-w-md bg-[#fff8e7] border-4 border-[#1a1423] rounded-2xl shadow-[0_12px_0_#1a1423] p-4 text-[#1a1423] text-center">
        <div className="flex items-center justify-between border-b-2 border-[#1a1423] pb-2 mb-2">
          <div className="text-lg font-black text-[#ff3b30] uppercase">
            🗺️ Live Mohalla Map
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full border-2 border-[#1a1423] bg-[#ffd166] font-black text-xs hover:bg-[#ffbe0b] cursor-pointer"
          >
            ✕
          </button>
        </div>

        <p className="text-[11px] font-bold text-[#5c4d7d] mb-2">
          Kisi bhi jagah click karo wahan udne ke liye (Teleport Flight)!
        </p>

        <canvas
          ref={canvasRef}
          width={380}
          height={380}
          onClick={handleCanvasClick}
          className="w-full aspect-square border-3 border-[#1a1423] rounded-xl cursor-crosshair mx-auto shadow-inner bg-slate-900"
        />

        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-3 text-[10px] font-bold text-[#5c4d7d]">
          <span>🔵 Blue Zone (Bahar HP Kat-ti Hai)</span>
          <span>⚪ Safe Circle</span>
          <span>🥟 Samosa (+35 HP)</span>
        </div>

        {/* Landmarks Quick Travel */}
        <div className="mt-2.5 max-h-28 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-0.5">
          {gameWorld.landmarks.map((lm) => (
            <button
              key={lm.id}
              onClick={() => handleLandmarkClick(lm)}
              className="px-2 py-1 bg-white border-2 border-[#1a1423] rounded-lg text-[10.5px] font-black shadow-[0_2px_0_#1a1423] hover:bg-[#ffd166] cursor-pointer flex items-center gap-1 min-w-0"
            >
              <span className="shrink-0">{lm.icon}</span>
              <span className="truncate">{lm.name}</span>
            </button>
          ))}
        </div>

        <button
          onClick={onClose}
          className="mt-3 px-6 py-1.5 bg-[#ffd166] text-[#1a1423] border-2 border-[#1a1423] rounded-xl font-black text-xs shadow-[0_3px_0_#1a1423] hover:bg-[#ffbe0b] cursor-pointer"
        >
          Band Karo [M]
        </button>
      </div>
    </div>
  );
};
