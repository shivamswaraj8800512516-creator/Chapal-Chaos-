/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import { GameWorld } from './GameWorld';
import { getVehicleRadarSpec, isVehicleType } from './types';
import {
  getVillageRoadPolylines,
  VILLAGE_BAGICHA,
  VILLAGE_BAZAAR,
  VILLAGE_CROP_FIELDS,
  VILLAGE_LAKE,
  VILLAGE_PLOWED_FIELDS,
} from './villageLayout';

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

      // Mode-specific patterned roads
      const roadColor =
        gameWorld.mode === 'village' || gameWorld.mode === 'rainy'
          ? '#b45309'
          : gameWorld.mode === 'mela'
          ? '#6b21a8'
          : '#475569';
      ctx.fillStyle = roadColor;
      ctx.strokeStyle = roadColor;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (gameWorld.mode === 'village' || gameWorld.mode === 'rainy') {
        if (gameWorld.mode === 'rainy') {
          // Wet flowing monsoon tint over green grass
          ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
          ctx.fillRect(0, 0, w, h);
        }

        const cropColors: Record<string, string> = {
          sarson: 'rgba(234, 179, 8, 0.45)',
          gehu: 'rgba(245, 158, 11, 0.42)',
          makka: 'rgba(132, 204, 22, 0.38)',
          ganna: 'rgba(22, 163, 74, 0.46)',
          dhan: 'rgba(34, 197, 94, 0.42)',
          kela: 'rgba(101, 163, 13, 0.48)',
        };
        VILLAGE_CROP_FIELDS.forEach((cf) => {
          ctx.fillStyle = cropColors[cf.kind] || 'rgba(34, 197, 94, 0.4)';
          ctx.fillRect(center + (cf.x - cf.w / 2) * scale, center + (cf.z - cf.d / 2) * scale, cf.w * scale, cf.d * scale);
        });

        VILLAGE_PLOWED_FIELDS.forEach((pf) => {
          ctx.fillStyle = 'rgba(120, 53, 15, 0.65)';
          ctx.fillRect(center + (pf.x - pf.w / 2) * scale, center + (pf.z - pf.d / 2) * scale, pf.w * scale, pf.d * scale);
        });

        ctx.fillStyle = 'rgba(21, 128, 61, 0.5)';
        ctx.fillRect(
          center + (VILLAGE_BAGICHA.x - VILLAGE_BAGICHA.w / 2) * scale,
          center + (VILLAGE_BAGICHA.z - VILLAGE_BAGICHA.d / 2) * scale,
          VILLAGE_BAGICHA.w * scale,
          VILLAGE_BAGICHA.d * scale
        );

        ctx.fillStyle = 'rgba(249, 115, 22, 0.62)';
        ctx.fillRect(
          center + (VILLAGE_BAZAAR.x - VILLAGE_BAZAAR.w / 2) * scale,
          center + (VILLAGE_BAZAAR.z - VILLAGE_BAZAAR.d / 2) * scale,
          VILLAGE_BAZAAR.w * scale,
          VILLAGE_BAZAAR.d * scale
        );

        // Gaon Jheel / Pakka Talab Lake
        ctx.fillStyle = 'rgba(56, 189, 248, 0.68)';
        ctx.beginPath();
        ctx.ellipse(
          center + VILLAGE_LAKE.x * scale,
          center + VILLAGE_LAKE.z * scale,
          VILLAGE_LAKE.rx * scale,
          VILLAGE_LAKE.rz * scale,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Winding (Tedhi-Medhi) Kachhi Sadak splines connecting every field & tola to Bazaar
        ctx.strokeStyle = roadColor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        getVillageRoadPolylines().forEach((road) => {
          ctx.lineWidth = Math.max(2.5, road.width * scale);
          ctx.beginPath();
          road.points.forEach((pt, idx) => {
            const rx = center + pt.x * scale;
            const ry = center + pt.z * scale;
            if (idx === 0) ctx.moveTo(rx, ry);
            else ctx.lineTo(rx, ry);
          });
          ctx.stroke();
        });
      } else if (gameWorld.mode === 'mela') {
        // Cross boulevards + Chowk ring + Square-ring inner & outer festival promenades
        ctx.fillRect(center - 8 * scale, 0, 16 * scale, h);
        ctx.fillRect(0, center - 8 * scale, w, 16 * scale);
        ctx.lineWidth = 10 * scale;
        ctx.strokeRect(center - 65 * scale, center - 65 * scale, 130 * scale, 130 * scale);
        ctx.lineWidth = 8 * scale;
        ctx.strokeRect(center - 112 * scale, center - 112 * scale, 224 * scale, 224 * scale);
        ctx.lineWidth = 8 * scale;
        ctx.beginPath();
        ctx.arc(center, center, 16 * scale, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // City / Night structured avenue grid + Chowk roundabout + junction plazas + Outer Ring
        ctx.fillRect(center - 7 * scale, 0, 14 * scale, h);
        ctx.fillRect(0, center - 7 * scale, w, 14 * scale);
        ctx.fillRect(center - 69 * scale, 0, 10 * scale, h);
        ctx.fillRect(center + 59 * scale, 0, 10 * scale, h);
        ctx.fillRect(0, center - 69 * scale, w, 10 * scale);
        ctx.fillRect(0, center + 59 * scale, w, 10 * scale);

        // Outer ring avenue
        ctx.lineWidth = 9 * scale;
        ctx.strokeRect(center - 114 * scale, center - 114 * scale, 228 * scale, 228 * scale);

        // Central Chowk roundabout & secondary corner roundabouts
        ctx.lineWidth = 10 * scale;
        ctx.beginPath();
        ctx.arc(center, center, 20 * scale, 0, Math.PI * 2);
        ctx.stroke();
        [
          [-64, -64],
          [64, -64],
          [-64, 64],
          [64, 64],
        ].forEach(([rx, rz]) => {
          ctx.lineWidth = 6 * scale;
          ctx.beginPath();
          ctx.arc(center + rx * scale, center + rz * scale, 10 * scale, 0, Math.PI * 2);
          ctx.stroke();
        });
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
          const isVeh = isVehicleType(npc.type);
          const vSpec = isVeh ? getVehicleRadarSpec(npc.type) : null;
          ctx.fillStyle = npc.isAngry
            ? '#ff0055'
            : vSpec
            ? vSpec.color
            : isCrowd
            ? 'rgba(245, 158, 11, 0.8)'
            : '#f59e0b';
          ctx.beginPath();
          ctx.arc(nx, ny, vSpec ? vSpec.radius : isCrowd ? 1.8 : 2.8, 0, Math.PI * 2);
          ctx.fill();
          if (vSpec) {
            ctx.strokeStyle = '#1a1423';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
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



  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75">
      <div className="w-full max-w-md bg-[#fff8e7] border-4 border-[#1a1423] rounded-2xl shadow-[0_12px_0_#1a1423] p-4 text-[#1a1423] text-center">
        <div className="flex items-center justify-between border-b-2 border-[#1a1423] pb-2 mb-2">
          <div className="text-lg font-black text-[#ff3b30] uppercase">
            🗺️ Live Mohalla Radar
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full border-2 border-[#1a1423] bg-[#ffd166] font-black text-xs hover:bg-[#ffbe0b] cursor-pointer"
          >
            ✕
          </button>
        </div>

        <p className="text-[11px] font-bold text-[#5c4d7d] mb-2">
          Live Radar View — Har jagah khud ud ke jaana hoga (No Teleport)!
        </p>

        <canvas
          ref={canvasRef}
          width={380}
          height={380}
          className="w-full aspect-square border-3 border-[#1a1423] rounded-xl cursor-default mx-auto shadow-inner bg-slate-900 select-none"
        />

        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-3 text-[10px] font-bold text-[#5c4d7d]">
          <span>🔵 Blue Zone (Bahar HP Kat-ti Hai)</span>
          <span>⚪ Safe Circle</span>
          <span>🥟 Samosa (+35 HP)</span>
        </div>

        {/* Landmarks Directory (Read-Only Fair Play) */}
        <div className="mt-2.5 max-h-28 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-0.5">
          {gameWorld.landmarks.map((lm) => (
            <div
              key={lm.id}
              title={lm.description}
              className="px-2 py-1 bg-white/90 border-2 border-[#1a1423]/75 rounded-lg text-[10.5px] font-black flex items-center gap-1 min-w-0 select-none"
            >
              <span className="shrink-0">{lm.icon}</span>
              <span className="truncate">{lm.name}</span>
            </div>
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
