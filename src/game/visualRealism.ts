/**
 * Visual Realism Engine for Chappal Chaos 3D
 * Implements:
 * - Noise Displacement outer terrain hills & ground micro-variation
 * - Animated GLSL Water Shader (ripples, Fresnel sky reflections, sun sparkle, shore shimmer)
 * - Lightweight Volumetric Sunlight Shafts (god rays)
 * - Instanced Foliage (grass tufts, flowering bushes, roadside plants with wind sway)
 * - Post-Processing Pipeline (subtle UnrealBloomPass + cinematic Colour Grading + OutputPass)
 * - Shockwave rings & soft radial particle helpers
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GraphicsQuality, GRAPHICS_PRESETS } from './graphicsQuality';
import {
  createRealFlowerPetalMaterial,
  createRealShrubLeafMaterial,
  getRealMultiPetalFlowerGeometry,
  getRealShrubLeafGeometry,
} from './proceduralModels';
import { GameMode } from './types';

// Reusable module-level helpers (zero per-frame GC)
const _dummy = new THREE.Object3D();
const _colorTmp = new THREE.Color();

// ---------------------------------------------------------------------------
// 1. Procedural Noise Engine (Deterministic Gradient Noise, FBM, Ridged & Domain Warp)
// ---------------------------------------------------------------------------
function hashInt2(ix: number, iz: number, seed: number = 1337): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function hash2(x: number, z: number): number {
  return hashInt2(Math.floor(x * 1024), Math.floor(z * 1024), 7919);
}

// Quintic C2-continuous interpolation curve: 6t^5 - 15t^4 + 10t^3
function quintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Unit-circle gradient dot product for artifact-free 2D Perlin-style gradient noise
function gradDot2(ix: number, iz: number, dx: number, dz: number, seed: number): number {
  const angle = hashInt2(ix, iz, seed) * Math.PI * 2;
  return Math.cos(angle) * dx + Math.sin(angle) * dz;
}

/** 2D Gradient (Perlin) noise normalized cleanly to [0, 1] without grid banding. */
export function gradientNoise2D(x: number, z: number, seed: number = 101): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = quintic(fx);
  const uz = quintic(fz);

  const n00 = gradDot2(ix, iz, fx, fz, seed);
  const n10 = gradDot2(ix + 1, iz, fx - 1, fz, seed);
  const n01 = gradDot2(ix, iz + 1, fx, fz - 1, seed);
  const n11 = gradDot2(ix + 1, iz + 1, fx - 1, fz - 1, seed);

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  const raw = nx0 + (nx1 - nx0) * uz; // roughly [-0.71, +0.71]
  return Math.max(0, Math.min(1, raw * 0.72 + 0.5));
}

export function fbm2D(x: number, z: number, octaves: number = 3, seed: number = 101): number {
  let value = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * gradientNoise2D(x * freq, z * freq, seed + i * 53);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return norm > 0 ? value / norm : 0.5;
}

/** Ridged multifractal noise [0, 1] for crisp natural Indian hill crests & eroded spurs. */
export function ridgedFbm2D(x: number, z: number, octaves: number = 3, seed: number = 307): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    const n = gradientNoise2D(x * freq, z * freq, seed + i * 71) * 2 - 1;
    let signal = 1 - Math.abs(n);
    signal = signal * signal * weight;
    weight = Math.max(0.15, Math.min(1, signal * 1.65));
    sum += signal * amp;
    norm += amp;
    freq *= 2.11;
    amp *= 0.5;
  }
  return norm > 0 ? Math.max(0, Math.min(1, sum / norm)) : 0.5;
}

/** Domain-warped FBM [0, 1] that bends contours organically like real geological landforms. */
export function domainWarpedNoise2D(x: number, z: number, warpStrength: number = 0.85, octaves: number = 3): number {
  const wx = (fbm2D(x + 1.7, z + 9.2, 2, 419) - 0.5) * warpStrength;
  const wz = (fbm2D(x + 8.3, z + 2.8, 2, 613) - 0.5) * warpStrength;
  return fbm2D(x + wx, z + wz, octaves, 823);
}

// ---------------------------------------------------------------------------
// 2. Noise Displacement Terrain Hills & Ground Detail (Zero Gameplay Conflict!)
//    Playfield inside [-mapBound, +mapBound] stays strictly flush at y=0 so
//    roads, huts, NPCs, vehicles & physics never float or clip underground.
// ---------------------------------------------------------------------------
export function createNoiseTerrainHills(
  mapBound: number,
  mode: GameMode,
  quality: GraphicsQuality
): THREE.Group {
  const group = new THREE.Group();
  const preset = GRAPHICS_PRESETS[quality];
  const outerSpan = mapBound * 2 + 240;
  const innerRadius = mapBound + 6;
  const segs = preset.terrainSegments;

  const geo = new THREE.PlaneGeometry(outerSpan, outerSpan, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const isNatural = mode === 'village' || mode === 'rainy';
  const isNight = mode === 'night';
  const isMela = mode === 'mela';

  const baseLow = new THREE.Color(
    isNatural
      ? mode === 'rainy' ? 0x1e3f23 : 0x3d6b28
      : isNight ? 0x131d2d : isMela ? 0x222030 : 0x4f614a
  );
  const midSlope = new THREE.Color(
    isNatural
      ? mode === 'rainy' ? 0x2e3f2e : 0x665c3b
      : isNight ? 0x1f2a3c : isMela ? 0x353244 : 0x69655d
  );
  const highRidge = new THREE.Color(
    isNatural
      ? mode === 'rainy' ? 0x3f4c54 : 0x80725a
      : isNight ? 0x2c384a : isMela ? 0x484459 : 0x80848a
  );

  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const edgeDist = Math.max(Math.abs(x), Math.abs(z)) - innerRadius;

    let h = -0.35; // Safely recessed beneath the flat arena ground plane
    let warpSample = 0.5;
    let ridgeSample = 0.5;
    if (edgeDist > 0) {
      const ramp = Math.min(1, edgeDist / 52);
      const smoothRamp = quintic(ramp);
      warpSample = domainWarpedNoise2D(x * 0.011 + 3.1, z * 0.011 - 1.7, 0.9, 3);
      ridgeSample = ridgedFbm2D(x * 0.013 - 2.4, z * 0.013 + 4.1, 3, 509);
      const detail = fbm2D(x * 0.036 - 5.4, z * 0.036 + 2.8, 2, 911);

      const hillScale = isNatural ? 34 : isMela ? 18 : 24;
      const blendedProfile = warpSample * 0.62 + ridgeSample * 0.38;
      // Gentle natural soil terracing on mid-hills
      const terraced = blendedProfile + Math.sin(blendedProfile * Math.PI * 4) * 0.025;
      const ridgeShape = Math.pow(Math.max(0, terraced), 1.25) * hillScale + (detail - 0.5) * 6.0;
      h = -0.15 + smoothRamp * Math.max(0.2, ridgeShape);

      // Gentle horizon amphitheater rise around the far perimeter
      const farRise = Math.max(0, edgeDist - 55) * (isNatural ? 0.14 : 0.08);
      h += farRise;
    }

    posAttr.setY(i, h);

    // Height, ridge & domain-warped biome coloring (lush base -> earthen slope -> stone crest)
    const tHeight = Math.max(0, Math.min(1, h / (isNatural ? 32 : 22)));
    if (tHeight < 0.52) {
      cTmp.copy(baseLow).lerp(midSlope, tHeight / 0.52);
    } else {
      cTmp.copy(midSlope).lerp(highRidge, (tHeight - 0.52) / 0.48);
    }
    const patch = (domainWarpedNoise2D(x * 0.038, z * 0.038, 0.65, 2) - 0.5) * 0.13;
    const crestHighlight = (ridgeSample - 0.5) * 0.06 * smoothstepJS(0.35, 0.85, tHeight);
    cTmp.offsetHSL(patch * 0.15, patch * 0.25, patch + crestHighlight);

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: mode === 'rainy' ? 0.72 : 0.94,
    metalness: mode === 'rainy' ? 0.06 : 0.02,
    flatShading: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  group.add(mesh);

  // Subtle displaced rock outcrops along outer berm using 3D-like multi-axis FBM strata
  const rockCount =
    quality === 'high' ? (isNatural ? 60 : 32) :
    quality === 'medium' ? (isNatural ? 38 : 18) :
    (isNatural ? 20 : 10);
  const rockGeo = new THREE.DodecahedronGeometry(1.8, quality === 'high' ? 2 : 1);
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const rx = rPos.getX(i);
    const ry = rPos.getY(i);
    const rz = rPos.getZ(i);
    const nLat = fbm2D(rx * 1.1 + ry * 0.65 + 2.3, rz * 1.1 - ry * 0.45 - 1.1, 2, 733);
    const crag = ridgedFbm2D(rx * 0.85 + 4.1, rz * 0.85 + 1.9, 2, 991);
    const d = 0.74 + nLat * 0.34 + crag * 0.16;
    rPos.setXYZ(i, rx * d * 1.16, ry * d * 0.68, rz * d * 1.06);
  }
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    color: mode === 'rainy' ? 0x57534e : isNight ? 0x3f4859 : 0x8b7e6d,
    roughness: mode === 'rainy' ? 0.58 : 0.92,
    metalness: 0.05,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  let placed = 0;
  for (let i = 0; i < rockCount; i++) {
    const side = i % 4;
    const t = ((i * 37.3) % 100) / 100;
    const along = (t * 2 - 1) * (mapBound + 8);
    const offset = mapBound + 11 + hash2(i, 7.1) * 14;
    let rx = along;
    let rz = offset;
    if (side === 1) { rx = along; rz = -offset; }
    else if (side === 2) { rx = offset; rz = along; }
    else if (side === 3) { rx = -offset; rz = along; }
    const sc = 0.9 + hash2(i, 19.7) * 2.1;
    _dummy.position.set(rx, sc * 0.25, rz);
    _dummy.rotation.set(hash2(i, 3.3) * 0.4, hash2(i, 5.1) * Math.PI * 2, hash2(i, 8.9) * 0.4);
    _dummy.scale.set(sc * 1.2, sc * 0.72, sc);
    _dummy.updateMatrix();
    rocks.setMatrixAt(placed, _dummy.matrix);
    _colorTmp.setHSL(0.08 + hash2(i, 11.4) * 0.04, 0.12, 0.42 + hash2(i, 2.2) * 0.18);
    rocks.setColorAt(placed, _colorTmp);
    placed++;
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  rocks.receiveShadow = true;
  group.add(rocks);

  return group;
}

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 2B. Procedural Macro Ground Noise Overlay (Zero-Tiling Breakup, 0 Extra Draw Calls)
 *     Injects multi-octave world-space GLSL FBM into the ground MeshStandardMaterial
 *     to vary soil moisture, foliage tint, and pavement wear across large maps.
 */
export function applyGroundMacroNoise(
  mat: THREE.MeshStandardMaterial,
  mode: GameMode,
  quality: GraphicsQuality
): void {
  if (quality === 'low') {
    mat.customProgramCacheKey = () => `ground-plain-${mode}-low`;
    mat.onBeforeCompile = () => {};
    mat.needsUpdate = true;
    return;
  }

  const isHigh = quality === 'high';
  const tintStrength =
    (mode === 'rainy' ? 0.17 : mode === 'village' ? 0.165 : mode === 'night' ? 0.12 : 0.115) *
    (isHigh ? 1.15 : 1.0);
  const roughSwing = (mode === 'rainy' ? 0.28 : 0.14) * (isHigh ? 1.2 : 1.0);
  const coolShift = mode === 'rainy' || mode === 'night' ? 1.0 : 0.0;

  mat.customProgramCacheKey = () => `ground-macro-noise-${mode}-${quality}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMacroTint = { value: tintStrength };
    shader.uniforms.uMacroRough = { value: roughSwing };
    shader.uniforms.uMacroCool = { value: coolShift };
    shader.uniforms.uMacroHigh = { value: isHigh ? 1.0 : 0.0 };

    shader.vertexShader = `varying vec3 vNoiseWorldPos;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vNoiseWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
    );

    shader.fragmentShader = `
      varying vec3 vNoiseWorldPos;
      uniform float uMacroTint;
      uniform float uMacroRough;
      uniform float uMacroCool;
      uniform float uMacroHigh;

      float macroHash2(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float macroNoise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = macroHash2(i);
        float b = macroHash2(i + vec2(1.0, 0.0));
        float c = macroHash2(i + vec2(0.0, 1.0));
        float d = macroHash2(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float macroFbm(vec2 p) {
        float base = 0.65 * macroNoise2(p) + 0.35 * macroNoise2(p * 2.13 + vec2(7.4, 3.1));
        if (uMacroHigh > 0.5) {
          base = base * 0.78 + 0.22 * macroNoise2(p * 4.71 - vec2(3.8, 11.2));
        }
        return base;
      }
      ${shader.fragmentShader}
    `;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       float macroN = macroFbm(vNoiseWorldPos.xz * 0.022);
       float microN = macroNoise2(vNoiseWorldPos.xz * 0.095 + vec2(4.2, 9.7));
       float fineN = uMacroHigh > 0.5 ? macroNoise2(vNoiseWorldPos.xz * 0.34 - vec2(8.1, 2.3)) : 0.5;
       float signedMacro = (macroN - 0.5) * 2.0;
       float signedMicro = (microN - 0.5) * 2.0;
       float signedFine = (fineN - 0.5) * 2.0;
       vec3 biomeTint = mix(
         vec3(1.0 + signedMacro * uMacroTint * 0.7, 1.0 + signedMacro * uMacroTint, 1.0 - signedMacro * uMacroTint * 0.35),
         vec3(1.0 - signedMacro * uMacroTint * 0.45, 1.0 + signedMacro * uMacroTint * 0.45, 1.0 + signedMacro * uMacroTint * 0.85),
         uMacroCool
       );
       diffuseColor.rgb *= biomeTint * (1.0 + signedMicro * uMacroTint * 0.48 + signedFine * uMacroTint * 0.22);`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       float dampPatch = smoothstep(0.4, 0.76, macroN);
       roughnessFactor = clamp(roughnessFactor - dampPatch * uMacroRough + signedMicro * 0.055 + signedFine * 0.035, 0.14, 1.0);`
    );
  };
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// 3. Real-Time Planar Water Reflector + PUBG-Level Animated GLSL Water Shader
// ---------------------------------------------------------------------------
export interface PlanarReflectorHandle {
  renderTarget: THREE.WebGLRenderTarget;
  textureMatrix: THREE.Matrix4;
  update: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    planeY: number,
    hiddenObjects?: THREE.Object3D[],
    clipOffset?: number
  ) => void;
  resize: (width: number, height: number, quality: GraphicsQuality) => void;
  dispose: () => void;
}

const _reflPlane = new THREE.Plane();
const _reflNormal = new THREE.Vector3(0, 1, 0);
const _reflPlanePos = new THREE.Vector3();
const _reflCamPos = new THREE.Vector3();
const _reflRotMat = new THREE.Matrix4();
const _reflLookAt = new THREE.Vector3();
const _reflView = new THREE.Vector3();
const _reflTarget = new THREE.Vector3();
const _reflClipPlane = new THREE.Vector4();
const _reflQ = new THREE.Vector4();

export function createPlanarWaterReflector(
  renderer: THREE.WebGLRenderer,
  initWidth: number,
  initHeight: number,
  quality: GraphicsQuality
): PlanarReflectorHandle {
  const getSizeFor = (w: number, h: number, q: GraphicsQuality) => {
    const scale = q === 'high' ? 0.56 : q === 'medium' ? 0.32 : 0.22;
    const maxDim = q === 'high' ? 768 : q === 'medium' ? 320 : 224;
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    let rw = Math.max(112, Math.round(safeW * scale));
    let rh = Math.max(112, Math.round(safeH * scale));
    if (Math.max(rw, rh) > maxDim) {
      const k = maxDim / Math.max(rw, rh);
      rw = Math.max(96, Math.round(rw * k));
      rh = Math.max(96, Math.round(rh * k));
    }
    return { rw, rh };
  };

  const { rw, rh } = getSizeFor(initWidth, initHeight, quality);
  const renderTarget = new THREE.WebGLRenderTarget(rw, rh, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: 0,
    depthBuffer: true,
  });
  renderTarget.texture.generateMipmaps = false;

  const reflectionCamera = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const savedVisibility: boolean[] = [];

  const update = (
    r: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    planeY: number,
    hiddenObjects: THREE.Object3D[] = [],
    clipOffset: number = -0.04
  ) => {
    camera.updateMatrixWorld();
    _reflCamPos.setFromMatrixPosition(camera.matrixWorld);
    if (_reflCamPos.y <= planeY + 0.08) return;

    _reflNormal.set(0, 1, 0);
    _reflPlanePos.set(_reflCamPos.x, planeY, _reflCamPos.z);

    _reflView.subVectors(_reflPlanePos, _reflCamPos);
    _reflView.reflect(_reflNormal).negate().add(_reflPlanePos);

    _reflRotMat.extractRotation(camera.matrixWorld);
    _reflLookAt.set(0, 0, -1).applyMatrix4(_reflRotMat).add(_reflCamPos);

    _reflTarget.subVectors(_reflPlanePos, _reflLookAt);
    _reflTarget.reflect(_reflNormal).negate().add(_reflPlanePos);

    reflectionCamera.position.copy(_reflView);
    reflectionCamera.up.set(0, 1, 0).applyMatrix4(_reflRotMat).reflect(_reflNormal);
    reflectionCamera.lookAt(_reflTarget);

    reflectionCamera.fov = camera.fov;
    reflectionCamera.aspect = camera.aspect;
    reflectionCamera.near = camera.near;
    reflectionCamera.far = camera.far;
    reflectionCamera.zoom = camera.zoom;
    reflectionCamera.updateMatrixWorld();
    reflectionCamera.projectionMatrix.copy(camera.projectionMatrix);

    // Mirror any asymmetric view offset horizontally
    reflectionCamera.projectionMatrix.elements[8] *= -1;
    reflectionCamera.projectionMatrix.elements[12] *= -1;

    // World-space reflection projective matrix (water shaders transform worldPos directly!)
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(reflectionCamera.projectionMatrix);
    textureMatrix.multiply(reflectionCamera.matrixWorldInverse);

    // Oblique near-clip plane along water surface so underwater beds/ground don't poke into mirror pass
    _reflPlanePos.set(_reflCamPos.x, planeY + clipOffset, _reflCamPos.z);
    _reflPlane.setFromNormalAndCoplanarPoint(_reflNormal, _reflPlanePos);
    _reflPlane.applyMatrix4(reflectionCamera.matrixWorldInverse);

    _reflClipPlane.set(
      _reflPlane.normal.x,
      _reflPlane.normal.y,
      _reflPlane.normal.z,
      _reflPlane.constant
    );
    const projMat = reflectionCamera.projectionMatrix;
    _reflQ.x = (Math.sign(_reflClipPlane.x) + projMat.elements[8]) / projMat.elements[0];
    _reflQ.y = (Math.sign(_reflClipPlane.y) + projMat.elements[9]) / projMat.elements[5];
    _reflQ.z = -1.0;
    _reflQ.w = (1.0 + projMat.elements[10]) / projMat.elements[14];

    const denom = _reflClipPlane.dot(_reflQ);
    if (Math.abs(denom) > 1e-5) {
      _reflClipPlane.multiplyScalar(2.0 / denom);
      projMat.elements[2] = _reflClipPlane.x;
      projMat.elements[6] = _reflClipPlane.y;
      projMat.elements[10] = _reflClipPlane.z + 1.0;
      projMat.elements[14] = _reflClipPlane.w;
    }

    // Temporarily hide water meshes, rain streaks & additive shafts during mirror render
    savedVisibility.length = hiddenObjects.length;
    for (let i = 0; i < hiddenObjects.length; i++) {
      savedVisibility[i] = hiddenObjects[i].visible;
      hiddenObjects[i].visible = false;
    }

    const prevTarget = r.getRenderTarget();
    const prevXr = r.xr.enabled;
    const prevShadowAuto = r.shadowMap.autoUpdate;

    r.xr.enabled = false;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(renderTarget);
    r.state.buffers.depth.setMask(true);
    r.clear();
    r.render(scene, reflectionCamera);

    r.xr.enabled = prevXr;
    r.shadowMap.autoUpdate = prevShadowAuto;
    r.setRenderTarget(prevTarget);

    for (let i = 0; i < hiddenObjects.length; i++) {
      hiddenObjects[i].visible = savedVisibility[i];
    }
  };

  const resize = (w: number, h: number, q: GraphicsQuality) => {
    const next = getSizeFor(w, h, q);
    if (renderTarget.width !== next.rw || renderTarget.height !== next.rh) {
      renderTarget.setSize(next.rw, next.rh);
    }
  };

  const dispose = () => {
    renderTarget.dispose();
  };

  return { renderTarget, textureMatrix, update, resize, dispose };
}

export interface WaterShaderHandle {
  material: THREE.ShaderMaterial;
  uniforms: Record<string, THREE.IUniform>;
}

export function createWaterSplashHitsUniform(): THREE.IUniform<THREE.Vector4[]> {
  return {
    value: [
      new THREE.Vector4(0, 0, -999, 0),
      new THREE.Vector4(0, 0, -999, 0),
      new THREE.Vector4(0, 0, -999, 0),
      new THREE.Vector4(0, 0, -999, 0),
    ],
  };
}

export function createAnimatedWaterMaterial(
  mode: GameMode,
  sunDir: THREE.Vector3,
  fogColor: THREE.Color,
  fogDensity: number,
  options?: {
    opacity?: number;
    scale?: number;
    shallowColor?: number;
    deepColor?: number;
    isRainSheet?: boolean;
    isPuddle?: boolean;
    flowSpeed?: number;
    splashStrength?: number;
    foamStrength?: number;
    waveAmp?: number;
    reflectStrength?: number;
    sharedTime?: THREE.IUniform<number>;
    sharedSplashHits?: THREE.IUniform<THREE.Vector4[]>;
  }
): WaterShaderHandle {
  const isRainy = mode === 'rainy';
  const isNight = mode === 'night';
  const isMela = mode === 'mela';

  const deepHex = options?.deepColor ?? (isRainy ? 0x0b2a36 : isNight ? 0x071d33 : isMela ? 0x10253d : 0x09455c);
  const shallowHex = options?.shallowColor ?? (isRainy ? 0x1f5668 : isNight ? 0x164c6b : isMela ? 0x1f5775 : 0x168ea8);
  const skyHex = isRainy ? 0x768fa3 : isNight ? 0x1b2c4d : isMela ? 0x2d4368 : 0x8cc8f5;
  const horizonHex = isRainy ? 0x8fa4b5 : isNight ? 0x2a4068 : isMela ? 0x4b5c82 : 0xcce4f7;
  const sunHex = isRainy ? 0xdbe8f2 : isNight ? 0xc2d5fa : isMela ? 0xf7dbb0 : 0xfff4d6;

  const waveAmp = options?.waveAmp ?? (options?.isRainSheet || options?.isPuddle ? 0.0 : 0.016);

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: options?.sharedTime ?? { value: 0 },
    uSplashHits: options?.sharedSplashHits ?? createWaterSplashHitsUniform(),
    uSunDir: { value: sunDir.clone().normalize() },
    uSunColor: { value: new THREE.Color(sunHex) },
    uSkyColor: { value: new THREE.Color(skyHex) },
    uHorizonColor: { value: new THREE.Color(horizonHex) },
    uDeepColor: { value: new THREE.Color(deepHex) },
    uShallowColor: { value: new THREE.Color(shallowHex) },
    uFogColor: { value: fogColor.clone() },
    uFogDensity: { value: fogDensity },
    uOpacity: { value: options?.opacity ?? (isRainy ? 0.9 : 0.9) },
    uScale: { value: options?.scale ?? 0.36 },
    uRainStrength: { value: isRainy ? 1.0 : 0.0 },
    uIsRainSheet: { value: options?.isRainSheet ? 1.0 : 0.0 },
    uIsPuddle: { value: options?.isPuddle ? 1.0 : 0.0 },
    uFlowSpeed: { value: options?.flowSpeed ?? 0.28 },
    uSplashStrength: { value: options?.splashStrength ?? 0.0 },
    uFoamStrength: { value: options?.foamStrength ?? 0.36 },
    uWaveAmp: { value: waveAmp },
    uReflectMap: { value: null },
    uReflectMatrix: { value: new THREE.Matrix4() },
    uHasReflect: { value: 0.0 },
    uReflectStrength: { value: options?.reflectStrength ?? (options?.isRainSheet ? 0.92 : 0.96) },
    uEncodeOutput: { value: 0.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: !options?.isRainSheet && !options?.isPuddle,
    side: THREE.DoubleSide,
    polygonOffset: Boolean(options?.isRainSheet || options?.isPuddle),
    polygonOffsetFactor: options?.isRainSheet || options?.isPuddle ? -2 : 0,
    polygonOffsetUnits: options?.isRainSheet || options?.isPuddle ? -2 : 0,
    vertexShader: `
      uniform float uTime;
      uniform vec4 uSplashHits[4];
      uniform float uScale;
      uniform float uIsRainSheet;
      uniform float uFlowSpeed;
      uniform float uSplashStrength;
      uniform float uWaveAmp;
      uniform mat4 uReflectMatrix;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWave;
      varying vec4 vReflCoord;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float flowShift = uTime * (1.2 + uFlowSpeed * 1.4);
        float w1 = sin(worldPos.x * (0.55 + uScale * 0.4) + flowShift) * cos(worldPos.z * (0.45 + uScale * 0.35) - uTime * 1.35);
        float w2 = sin((worldPos.x - worldPos.z) * 0.36 - uTime * 2.15);
        float centerDist = length(uv - vec2(0.5)) * 2.0;
        float splashWave = uSplashStrength * sin(centerDist * 18.0 - uTime * 9.5) * exp(-centerDist * 1.8) * 0.55;
        float hitWave = 0.0;
        for (int i = 0; i < 4; i++) {
          vec4 hit = uSplashHits[i];
          float age = uTime - hit.z;
          if (age >= 0.0 && age < 2.2 && hit.w > 0.01) {
            float d = length(worldPos.xz - hit.xy);
            if (d < 14.0) {
              float front = age * (4.2 + hit.w * 1.6);
              float band = exp(-abs(d - front) * 0.95) * (1.0 - age / 2.2);
              hitWave += sin((d - front) * 4.8) * band * hit.w * 1.4;
            }
          }
        }
        float wave = (w1 * 0.62 + w2 * 0.38 + splashWave) * (1.0 - uIsRainSheet);
        worldPos.y += wave * uWaveAmp + hitWave * 0.038 * (1.0 - uIsRainSheet);
        vWorldPos = worldPos.xyz;
        vWave = wave + hitWave;
        vReflCoord = uReflectMatrix * worldPos;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec4 uSplashHits[4];
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uOpacity;
      uniform float uScale;
      uniform float uRainStrength;
      uniform float uIsRainSheet;
      uniform float uIsPuddle;
      uniform float uFlowSpeed;
      uniform float uSplashStrength;
      uniform float uFoamStrength;
      uniform sampler2D uReflectMap;
      uniform float uHasReflect;
      uniform float uReflectStrength;
      uniform float uEncodeOutput;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWave;
      varying vec4 vReflCoord;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float smoothNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      // Streamlined mobile-friendly surface wave & capillary ripple height (~45% faster per pixel)
      float waveHeight(vec2 p, float t) {
        float w = sin(p.x * 1.85 + t * 1.55) * cos(p.y * 1.55 - t * 1.2) * 0.44;
        w += sin((p.x * 1.45 - p.y * 1.9) + t * 2.25) * 0.30;
        w += (smoothNoise(p * 3.6 + vec2(t * 0.72, -t * 0.52)) - 0.5) * 0.28;
        return w;
      }

      // Dual-layer animated underwater caustic light web
      float causticWeb(vec2 p, float t) {
        vec2 uv1 = p * 1.55 + vec2(t * 0.28, -t * 0.22);
        vec2 uv2 = p * 2.15 + vec2(-t * 0.24, t * 0.34);
        float c1 = abs(sin(uv1.x * 3.1 + sin(uv1.y * 2.7 + t)) + cos(uv1.y * 3.3 - cos(uv1.x * 2.4)));
        float c2 = abs(sin(uv2.x * 2.9 - cos(uv2.y * 3.1 - t * 1.2)) + cos(uv2.y * 2.6 + sin(uv2.x * 3.2)));
        float web = 1.0 - smoothstep(0.0, 1.35, min(c1, c2));
        return clamp(web, 0.0, 1.0);
      }

      // Concentric expanding raindrop splash rings
      float rainRipple(vec2 p, float t) {
        vec2 cell = floor(p);
        vec2 local = fract(p) - 0.5;
        float rnd = hash21(cell);
        float phase = fract(t * 1.05 + rnd * 13.7);
        vec2 jitter = (vec2(hash21(cell + 3.1), hash21(cell + 7.9)) - 0.5) * 0.38;
        float dist = length(local - jitter);
        float ring = smoothstep(0.055, 0.0, abs(dist - phase * 0.44)) * (1.0 - phase);
        float innerRing = smoothstep(0.04, 0.0, abs(dist - max(0.0, phase - 0.16) * 0.38)) * (1.0 - phase) * 0.65;
        return (ring + innerRing) * step(0.28, rnd);
      }

      // Analytical sky + cloud + sun reflection fallback when out of planar UV bounds
      vec3 evalAnalyticalEnv(vec3 R, vec3 L, float t) {
        float h = clamp(R.y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uSkyColor, smoothstep(0.0, 0.55, h));
        float sunDot = max(dot(normalize(R), L), 0.0);
        sky += uSunColor * (pow(sunDot, 18.0) * 0.22 + pow(sunDot, 128.0) * 0.45);
        vec2 cUv = R.xz / (R.y + 0.22) * 1.15 + vec2(t * 0.014, t * 0.004);
        float cMask = smoothstep(0.46, 0.78, smoothNoise(cUv) * 0.65 + smoothNoise(cUv * 2.1) * 0.35) * smoothstep(0.04, 0.26, h);
        vec3 cloudCol = mix(uHorizonColor, vec3(0.95, 0.98, 1.0), 0.55);
        sky = mix(sky, cloudCol, cMask * 0.42);
        return sky;
      }

      void main() {
        vec2 worldP = vWorldPos.xz * uScale;
        float isCanalFlow = step(0.75, uFlowSpeed) * (1.0 - max(uIsRainSheet, uIsPuddle));
        float bankProfile = 1.0 - pow(abs(vUv.x - 0.5) * 2.0, 1.8) * 0.45;
        vec2 flowUV = vec2(vUv.x * 3.2, vUv.y * 16.0 - uTime * uFlowSpeed * 1.55 * bankProfile);
        vec2 p = mix(worldP + vec2(uTime * uFlowSpeed * 0.22, uTime * uFlowSpeed * 0.14), flowUV, mix(0.28, 0.72, isCanalFlow));

        float puddleMask = 1.0;
        if (uIsRainSheet > 0.5) {
          float macroPuddle = smoothNoise(vWorldPos.xz * 0.062) * 0.64 + smoothNoise(vWorldPos.xz * 0.145 + vec2(5.1, 8.7)) * 0.36;
          puddleMask = smoothstep(0.42, 0.63, macroPuddle);
          p = worldP + vec2(uTime * 0.24, uTime * 0.14);
        } else if (uIsPuddle > 0.5) {
          p = worldP + vec2(uTime * 0.16, uTime * 0.1);
        }

        float e = 0.065;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(e, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, e), uTime);

        // Directional downstream V-chevron & longitudinal current ripples for irrigation canals (pA=0 -> pB=1)
        float canalStreak = 0.0;
        if (isCanalFlow > 0.5) {
          float uOff = abs(vUv.x - 0.5) * 2.0;
          float chevCoord = vUv.y * 22.0 + uOff * 1.65 - uTime * (uFlowSpeed * 2.15);
          float vWave = sin(chevCoord * 3.14159) * 0.5 + 0.5;
          float streamLine = smoothNoise(vec2(vUv.x * 11.0, vUv.y * 14.0 - uTime * uFlowSpeed * 2.4));
          canalStreak = smoothstep(0.56, 0.94, vWave * 0.52 + streamLine * 0.62) * (1.0 - smoothstep(0.75, 0.98, uOff));
          hC += canalStreak * 0.34;
          hZ -= sin(chevCoord * 3.14159) * 0.22;
        }

        // Concentric raindrop impact rings (standing water + lakes + rainy puddles)
        float ripple = 0.0;
        float rippleDX = 0.0;
        float rippleDZ = 0.0;
        if (uRainStrength > 0.1) {
          float r0 = rainRipple(vWorldPos.xz * 0.48, uTime) * 0.72 + rainRipple(vWorldPos.xz * 0.72 + vec2(4.2, 1.7), uTime + 0.43) * 0.52;
          float rx = rainRipple((vWorldPos.xz + vec2(0.04, 0.0)) * 0.48, uTime) * 0.72 + rainRipple((vWorldPos.xz + vec2(0.04, 0.0)) * 0.72 + vec2(4.2, 1.7), uTime + 0.43) * 0.52;
          float rz = rainRipple((vWorldPos.xz + vec2(0.0, 0.04)) * 0.48, uTime) * 0.72 + rainRipple((vWorldPos.xz + vec2(0.0, 0.04)) * 0.72 + vec2(4.2, 1.7), uTime + 0.43) * 0.52;
          ripple = r0;
          rippleDX = (r0 - rx) * 2.2;
          rippleDZ = (r0 - rz) * 2.2;
        }

        float centerDist = length(vUv - vec2(0.5)) * 2.0;
        float splashRipple = 0.0;
        float splashFroth = 0.0;
        if (uSplashStrength > 0.05) {
          float ring1 = sin(centerDist * 22.0 - uTime * 9.5) * exp(-centerDist * 1.65);
          float ring2 = sin(centerDist * 14.0 - uTime * 6.2 + 1.4) * exp(-centerDist * 1.25);
          splashRipple = (ring1 * 0.65 + ring2 * 0.45) * uSplashStrength;
          splashFroth = smoothstep(0.45, 0.0, centerDist) * (0.45 + 0.45 * smoothNoise(vUv * 12.0 - uTime * 2.2)) * uSplashStrength;
        }

        // Interactive world-space chappal & player splash ripple rings on Pond / Canal / Paddy surfaces!
        float hitDX = 0.0;
        float hitDZ = 0.0;
        float hitFoam = 0.0;
        for (int i = 0; i < 4; i++) {
          vec4 hit = uSplashHits[i];
          float age = uTime - hit.z;
          if (age >= 0.0 && age < 2.2 && hit.w > 0.01) {
            vec2 dv = vWorldPos.xz - hit.xy;
            float d = length(dv);
            if (d > 0.05 && d < 14.0) {
              float front = age * (4.2 + hit.w * 1.6);
              float band = exp(-abs(d - front) * 0.85) * (1.0 - age / 2.2);
              float waveCos = cos((d - front) * 5.2) * band * hit.w;
              vec2 rDir = dv / d;
              hitDX += rDir.x * waveCos * 0.95;
              hitDZ += rDir.y * waveCos * 0.95;
              float ringGlow = smoothstep(0.65, 0.0, abs(d - front)) * (1.0 - age / 2.2) * hit.w;
              float innerGlow = smoothstep(0.45, 0.0, abs(d - front * 0.58)) * (1.0 - age / 2.2) * hit.w * 0.65;
              hitFoam += (ringGlow + innerGlow) * 0.72;
            }
          }
        }

        // Standing puddles stay flatter so mirror silhouettes (trees, huts, umbrellas) reflect crisply!
        float normScale = (uIsRainSheet > 0.5 || uIsPuddle > 0.5) ? mix(1.85, 0.62, puddleMask) : 2.35;
        vec3 N = normalize(vec3(
          (hC - hX) * normScale + rippleDX - splashRipple * 0.28 + hitDX,
          1.0,
          (hC - hZ) * normScale + rippleDZ - splashRipple * 0.28 + hitDZ
        ));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // PUBG-style Schlick Fresnel (visibly reflects sky & real 3D geometry even from medium camera pitch)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.08 + 0.92 * pow(1.0 - ndotv, 3.1);

        // Sample Real-Time Mirrored 3D Scene Reflection + seamless border fade into analytical sky
        vec3 R = reflect(-V, N);
        R.y = max(R.y, 0.015);
        vec3 envRefl = evalAnalyticalEnv(R, L, uTime);
        vec3 sceneRefl = envRefl;
        if (uHasReflect > 0.5 && vReflCoord.w > 0.001) {
          float distortAmt = (uIsRainSheet > 0.5 || uIsPuddle > 0.5) ? mix(0.032, 0.014, puddleMask) : 0.036;
          vec2 projUv = vReflCoord.xy / vReflCoord.w + N.xz * distortAmt;
          float inBounds = smoothstep(0.0, 0.035, projUv.x) * smoothstep(1.0, 0.965, projUv.x)
                         * smoothstep(0.0, 0.045, projUv.y) * smoothstep(1.0, 0.955, projUv.y);
          vec3 planarCol = texture2D(uReflectMap, clamp(projUv, 0.003, 0.997)).rgb;
          sceneRefl = mix(envRefl, planarCol, inBounds);
        }

        // Shallow-to-deep water clarity tint + underwater sun caustics
        float caust = causticWeb(p * 0.72, uTime);
        float depthBand = mix(
          clamp(smoothstep(0.98, 0.2, centerDist) * 0.45 + 0.28, 0.0, 1.0),
          clamp(1.0 - abs(vUv.x - 0.5) * 1.4, 0.2, 0.88),
          isCanalFlow
        );
        vec3 baseTint = mix(uShallowColor, uDeepColor, depthBand);
        vec3 waterCol = baseTint + uShallowColor * (caust * 0.24 * (1.0 - max(uIsRainSheet, uIsPuddle) * 0.75));

        // Blend true planar scene + sky mirror reflection via Fresnel
        float reflWeight = (uIsRainSheet > 0.5 || uIsPuddle > 0.5)
          ? clamp(mix(0.32, 0.94, fresnel) * mix(0.65, 1.0, puddleMask) * uReflectStrength, 0.0, 0.95)
          : clamp(mix(0.28, 0.92, fresnel) * uReflectStrength, 0.0, 0.94);
        waterCol = mix(waterCol, sceneRefl, reflWeight);

        // Crisp sparkling sun glints + raindrop ring highlights
        float glintNoise = smoothNoise(p * 4.5 + vec2(uTime * 1.4, -uTime * 1.1));
        float specTight = pow(max(dot(N, H), 0.0), 148.0) * (uIsRainSheet > 0.5 ? 0.42 : 0.78) * (0.72 + glintNoise * 0.5);
        float specBroad = pow(max(dot(N, H), 0.0), 28.0) * (uIsRainSheet > 0.5 ? 0.07 : 0.14);
        waterCol += uSunColor * (specTight + specBroad);
        waterCol += vec3(0.75, 0.88, 0.98) * (ripple * 0.18 * uRainStrength);

        // Lacy shoreline/bank foam + flowing chevron current streaks + active splash bubbles
        float foamNoise = smoothNoise(p * 3.8 - vec2(0.0, uTime * (0.8 + uFlowSpeed)));
        float nonGroundMask = (1.0 - max(uIsRainSheet, uIsPuddle));
        float lakeEdgeMask = max(
          smoothstep(0.84, 0.995, centerDist),
          smoothstep(0.88, 0.995, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0)
        );
        float canalBankMask = max(
          smoothstep(0.78, 0.995, abs(vUv.x - 0.5) * 2.0),
          (1.0 - smoothstep(0.0, 0.045, vUv.y)) * 0.75 // intake turbulence froth at sluice gate / haudi mouth
        );
        float edgeMask = mix(lakeEdgeMask, canalBankMask, isCanalFlow);
        float edgeFoam = edgeMask * smoothstep(0.34, 0.74, foamNoise + hC * 0.32) * uFoamStrength * nonGroundMask;
        float flowCrest = (clamp(uFlowSpeed * 0.24, 0.0, 0.28) * smoothstep(0.62, 0.96, hC * 0.5 + foamNoise * 0.65) + canalStreak * 0.42) * nonGroundMask;
        float totalFoam = clamp(edgeFoam + flowCrest + splashFroth * 0.65 + hitFoam, 0.0, 0.92);
        waterCol = mix(waterCol, vec3(0.88, 0.95, 0.99), totalFoam);

        // Exponential distance fog matching scene.fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

        if (uEncodeOutput > 0.5) {
          vec3 mapped = (waterCol * (2.51 * waterCol + 0.03)) / (waterCol * (2.43 * waterCol + 0.59) + 0.14);
          waterCol = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));
        }

        float alpha = uOpacity;
        if (uIsRainSheet > 0.5) {
          // Real puddles: rich mirror opacity inside pools (0.82); subtle damp reflection sheen over grass (0.20..0.34)
          float dampSheen = 0.2 + 0.16 * fresnel + ripple * 0.14;
          float puddleAlpha = 0.76 + 0.16 * fresnel;
          alpha = clamp(mix(dampSheen, puddleAlpha, puddleMask) * uOpacity, 0.16, 0.88);
        } else if (uIsPuddle > 0.5) {
          // Organic feathered roadside rainwater puddles
          float wNoise = smoothNoise(vUv * 5.2 + vWorldPos.xz * 0.3) * 0.22;
          float puddleEdge = 1.0 - smoothstep(0.55, 0.98, centerDist + wNoise);
          alpha = clamp((0.72 + 0.2 * fresnel) * puddleEdge * uOpacity, 0.0, 0.9);
        } else {
          alpha = clamp(uOpacity * (0.84 + 0.14 * fresnel + totalFoam * 0.18), 0.72, 0.97);
        }

        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
  });

  return { material, uniforms };
}

/**
 * Animated vertical/parabolic gushing water-jet shader for handpumps & tubewell pipes
 * so pouring water streams visibly race downward with frothy white streaks.
 */
export function createAnimatedWaterJetMaterial(mode: GameMode): WaterShaderHandle {
  const isNight = mode === 'night' || mode === 'mela';
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uBaseColor: { value: new THREE.Color(isNight ? 0x67b8de : 0xbae6fd) },
    uFoamColor: { value: new THREE.Color(isNight ? 0xcfe9f7 : 0xf0f9ff) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform vec3 uFoamColor;
      varying vec2 vUv;
      void main() {
        float flow = sin(vUv.x * 26.0 - uTime * 19.0) * 0.5 + 0.5;
        float streak = sin(vUv.y * 18.0 + uTime * 7.5 + vUv.x * 8.0) * 0.5 + 0.5;
        float froth = smoothstep(0.38, 0.95, flow * 0.65 + streak * 0.45);
        vec3 col = mix(uBaseColor, uFoamColor, froth * 0.78);
        float alpha = mix(0.58, 0.92, froth);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  return { material, uniforms };
}

// ---------------------------------------------------------------------------
// 4. Lightweight Volumetric Sunlight Shafts (God Rays)
//    Soft additive shader planes angled along sunDir with smooth edge fade.
// ---------------------------------------------------------------------------
export interface VolumetricRaysHandle {
  group: THREE.Group;
  uniforms: Record<string, THREE.IUniform>;
}

export function createVolumetricSunShafts(
  mode: GameMode,
  sunDir: THREE.Vector3,
  mapBound: number
): VolumetricRaysHandle {
  const group = new THREE.Group();
  const isNight = mode === 'night';
  const isMela = mode === 'mela';
  const isRainy = mode === 'rainy';

  const rayHex =
    mode === 'village' ? 0xf5ebd0 :
    mode === 'city' ? 0xf7f2e4 :
    isMela ? 0xf2d19e :
    isNight ? 0x9ab8e8 :
    0x9eb7c9;

  const baseOpacity =
    mode === 'village' ? 0.02 :
    mode === 'city' ? 0.016 :
    isMela ? 0.014 :
    isNight ? 0.012 :
    0.009;

  const uniforms: Record<string, THREE.IUniform> = {
    uColor: { value: new THREE.Color(rayHex) },
    uTime: { value: 0 },
    uOpacity: { value: baseOpacity },
  };

  const rayMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        // Soft vertical taper + horizontal bell fade (no hard quad edges)
        float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.2, vUv.y);
        float hFade = pow(sin(vUv.x * 3.14159265), 2.2);
        // View-angle fade prevents harsh edge pops when camera rotates past plane
        float facing = abs(dot(normalize(vNormal), normalize(vViewPos)));
        float angleFade = smoothstep(0.08, 0.55, facing);
        // Gentle moving dust-shaft shimmer
        float shimmer = 0.78 + 0.22 * sin(vUv.x * 12.0 + uTime * 0.45 + vUv.y * 4.0);
        float a = vFade * hFade * angleFade * shimmer * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });

  const dirNorm = sunDir.clone().normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const shaftQuat = new THREE.Quaternion().setFromUnitVectors(up, dirNorm);

  const rayCount = isRainy ? 5 : 6;
  const spread = mapBound * 0.85;
  const shaftGeo = new THREE.PlaneGeometry(18, 92, 1, 1);

  for (let i = 0; i < rayCount; i++) {
    const angle = (i / rayCount) * Math.PI * 2 + 0.45;
    const dist = spread * (0.28 + (i % 3) * 0.24);
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;

    // Crossed soft-fade shaft pair for volumetric look from any camera azimuth
    const shaft = new THREE.Group();
    const p1 = new THREE.Mesh(shaftGeo, rayMat);
    const p2 = new THREE.Mesh(shaftGeo, rayMat);
    p2.rotation.y = Math.PI / 2;
    shaft.add(p1, p2);
    shaft.quaternion.copy(shaftQuat);
    shaft.position.set(rx, 38, rz);
    shaft.scale.set(0.85 + (i % 3) * 0.28, 1.0, 0.85 + (i % 3) * 0.28);
    group.add(shaft);
  }

  return { group, uniforms };
}

// ---------------------------------------------------------------------------
// 5. Optimized InstancedMesh Foliage (Wind-Swaying Grass, Bushes & Marigolds)
// ---------------------------------------------------------------------------
export interface InstancedFoliageHandle {
  group: THREE.Group;
  windUniforms: Array<{ value: number }>;
}

export function createInstancedFoliage(
  mapBound: number,
  mode: GameMode,
  quality: GraphicsQuality,
  isNearRoadOrCenter: (x: number, z: number) => boolean
): InstancedFoliageHandle {
  const group = new THREE.Group();
  const windUniforms: Array<{ value: number }> = [];
  const mult = GRAPHICS_PRESETS[quality].foliageMultiplier;
  const isNatural = mode === 'village' || mode === 'rainy';
  const isNight = mode === 'night';
  const isMela = mode === 'mela';

  // Helper to attach travelling wind-wave sway + PUBG-style smooth camera-distance GPU fade via onBeforeCompile
  const fadeStart = quality === 'high' ? 105 : quality === 'medium' ? 76 : 52;
  const fadeEnd = quality === 'high' ? 185 : quality === 'medium' ? 132 : 96;
  const attachWindSway = (
    mat: THREE.MeshStandardMaterial,
    swayAmp: number,
    phaseFreq: number,
    useDistFade: boolean = false
  ) => {
    const uTime = { value: 0 };
    windUniforms.push(uTime);
    mat.customProgramCacheKey = () =>
      `foliage-wind-${swayAmp.toFixed(3)}-${phaseFreq.toFixed(2)}-${useDistFade ? fadeEnd : 0}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uTime;
      shader.uniforms.uFadeStart = { value: fadeStart };
      shader.uniforms.uFadeEnd = { value: fadeEnd };
      shader.vertexShader = `uniform float uWindTime;\nuniform float uFadeStart;\nuniform float uFadeEnd;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float hMask = clamp(position.y * 1.35, 0.0, 1.0);
        #ifdef USE_INSTANCING
          vec3 instWPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float phase = instWPos.x * 0.17 + instWPos.z * 0.19;
          float wave = sin(uWindTime * 0.72 + instWPos.x * 0.055 - instWPos.z * 0.042);
          float gust = 0.62 + 0.38 * wave;
          ${useDistFade ? `
          float camDist = distance(cameraPosition, instWPos);
          float distScale = 1.0 - smoothstep(uFadeStart, uFadeEnd, camDist);
          transformed *= distScale;
          ` : ''}
        #else
          float phase = 0.0;
          float gust = 1.0;
        #endif
        transformed.x += sin(uWindTime * ${phaseFreq.toFixed(2)} + phase) * ${swayAmp.toFixed(3)} * hMask * gust;
        transformed.z += cos(uWindTime * ${(phaseFreq * 0.82).toFixed(2)} + phase) * ${(swayAmp * 0.7).toFixed(3)} * hMask * gust;
        `
      );
    };
  };

  // Build genuinely 3D upright-arching 7-blade meadow grass clump (stands proud off ground — never looks flat/stuck!)
  const makeGrassTuftGeo = (): THREE.BufferGeometry => {
    const pos: number[] = [];
    const norm: number[] = [];
    const col: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const blades = 7;
    let vBase = 0;

    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + (b % 2) * 0.24;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const px = -sa;
      const pz = ca;
      const isCenter = b % 3 === 0;
      const h = isCenter ? 1.12 + (b % 2) * 0.24 : 0.78 + (b % 3) * 0.16;
      const halfW = isCenter ? 0.115 : 0.095 + (b % 2) * 0.018;
      const lean = isCenter ? 0.28 : 0.44 + (b % 2) * 0.14;
      const offR = isCenter ? 0.04 : 0.14 + (b % 2) * 0.08;
      const ox = ca * offR;
      const oz = sa * offR;

      // 3-segment gracefully arching ribbon blade rising firmly from y=-0.02 (anchored into soil!)
      const segs = 3;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const y = -0.02 + h * (t - 0.12 * t * t * t);
        const arch = lean * t * t;
        const cx = ox + ca * arch;
        const cz = oz + sa * arch;
        // Deep soil-contact AO shadow at base -> crisp sunlit tip (strong 3D depth separation!)
        const shade = 0.22 + 0.78 * Math.pow(t, 0.72);
        // Upward-biased smooth normal catches sun naturally without harsh dark backfaces
        const nx = ca * 0.34;
        const ny = 0.88;
        const nz = sa * 0.34;
        const nl = Math.hypot(nx, ny, nz) || 1;
        if (s < segs) {
          const w = halfW * (1 - t * 0.72);
          pos.push(cx - px * w, y, cz - pz * w);
          pos.push(cx + px * w, y, cz + pz * w);
          norm.push(nx / nl, ny / nl, nz / nl);
          norm.push(nx / nl, ny / nl, nz / nl);
          col.push(shade * 0.82, shade * 0.96, shade * 0.74);
          col.push(shade * 0.94, shade * 1.05, shade * 0.8);
          uvs.push(0, t, 1, t);
        } else {
          pos.push(cx, y, cz);
          norm.push(nx / nl, ny / nl, nz / nl);
          col.push(shade * 1.08, shade * 1.12, shade * 0.84);
          uvs.push(0.5, 1);
        }
      }
      for (let s = 0; s < segs - 1; s++) {
        const a = vBase + s * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const topL = vBase + (segs - 1) * 2;
      idx.push(topL, topL + 1, topL + 2);
      vBase += segs * 2 + 1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    return geo;
  };

  // A. PUBG-Style Tall 3D Upright-Arching Grass Clumps (Zero flat stickers — real height, AO & travelling wind waves!)
  const grassCount = Math.round((isNatural ? 2600 : 280) * mult);
  if (grassCount > 0) {
    const bladeGeo = makeGrassTuftGeo();
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: mode === 'rainy' ? 0.64 : 0.82,
      metalness: 0.0,
      envMapIntensity: mode === 'rainy' ? 0.34 : 0.18,
      side: THREE.DoubleSide,
    });
    attachWindSway(grassMat, mode === 'rainy' ? 0.18 : 0.13, mode === 'rainy' ? 2.6 : 1.9, true);

    const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
    let idx = 0;
    for (let attempt = 0; attempt < grassCount * 4 && idx < grassCount; attempt++) {
      const gx = (hash2(attempt * 1.37, 4.91) * 2 - 1) * (mapBound - 4);
      const gz = (hash2(attempt * 2.13, 9.43) * 2 - 1) * (mapBound - 4);
      if (isNearRoadOrCenter(gx, gz)) continue;
      if (!isNatural && Math.abs(gx) < 28 && Math.abs(gz) < 28) continue;

      // Natural meadow clustering — lush dense patches separated by breathable bare soil/paths
      const biomeDensity = fbm2D(gx * 0.038 + 2.1, gz * 0.038 - 1.4, 2, 211);
      if (biomeDensity < 0.36 && hash2(attempt, 9.1) > 0.18) continue;

      const lushScale = 0.72 + biomeDensity * 0.68;
      const sc = (0.76 + hash2(attempt, 15.2) * 0.56) * lushScale;
      _dummy.position.set(gx, 0.0, gz);
      _dummy.rotation.set(0, hash2(attempt, 21.7) * Math.PI * 2, (hash2(attempt, 7.7) - 0.5) * 0.1);
      _dummy.scale.set(sc * (0.95 + hash2(attempt, 3.1) * 0.4), sc * (0.76 + hash2(attempt, 5.5) * 0.52), sc);
      _dummy.updateMatrix();
      grassMesh.setMatrixAt(idx, _dummy.matrix);

      // Rich natural color contrast against calmer earthy ground so upright blades pop cleanly in 3D
      const dryMix = hash2(attempt, 31.3);
      if (mode === 'rainy') {
        _colorTmp.setHSL(0.31 + biomeDensity * 0.045, 0.5, 0.25 + biomeDensity * 0.13);
      } else if (isNight || isMela) {
        _colorTmp.setHSL(0.3 + biomeDensity * 0.03, 0.35, 0.2 + biomeDensity * 0.1);
      } else if (dryMix > 0.8) {
        _colorTmp.setHSL(0.18 + biomeDensity * 0.04, 0.42, 0.38 + biomeDensity * 0.1);
      } else {
        _colorTmp.setHSL(0.255 + biomeDensity * 0.06, 0.48, 0.29 + biomeDensity * 0.14);
      }
      grassMesh.setColorAt(idx, _colorTmp);
      idx++;
    }
    grassMesh.count = idx;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    grassMesh.computeBoundingSphere();
    grassMesh.castShadow = quality === 'high' && isNatural;
    grassMesh.receiveShadow = true;
    group.add(grassMesh);
  }

  // B. Real 3D Individual-Leaf Flowering Shrubs + Sculpted Multi-Petal Fluttering-Petal Blossoms!
  const bushCount = Math.round((isNatural ? 128 : 66) * mult);
  if (bushCount > 0) {
    const bushGeo = getRealShrubLeafGeometry('full');
    const bushMat = createRealShrubLeafMaterial(mode === 'rainy');

    const bloomsPerBush = 8;
    const bloomGeo = getRealMultiPetalFlowerGeometry(7);
    const bloomMat = createRealFlowerPetalMaterial(0.052);
    const bloomPalette = [0xec4899, 0xf97316, 0xef4444, 0xfacc15, 0xffffff, 0xa855f7];

    const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
    const bloomMesh = new THREE.InstancedMesh(bloomGeo, bloomMat, bushCount * bloomsPerBush);
    let idx = 0;
    let bIdx = 0;
    for (let attempt = 0; attempt < bushCount * 8 && idx < bushCount; attempt++) {
      const bx = (hash2(attempt * 3.17, 2.71) * 2 - 1) * (mapBound - 6);
      const bz = (hash2(attempt * 1.91, 8.23) * 2 - 1) * (mapBound - 6);
      if (isNearRoadOrCenter(bx, bz)) continue;
      if (!isNatural && Math.abs(bx) < 38 && Math.abs(bz) < 38) continue;

      const bushNoise = fbm2D(bx * 0.032 - 3.3, bz * 0.032 + 5.7, 2, 439);
      if (bushNoise < 0.42 && hash2(attempt, 11.9) > 0.22) continue;

      const sc = 0.92 + bushNoise * 0.65;
      const bRot = hash2(attempt, 9.9) * Math.PI * 2;
      _dummy.position.set(bx, 0, bz);
      _dummy.rotation.set(0, bRot, 0);
      _dummy.scale.set(sc * 1.24, sc * 1.05, sc * 1.2);
      _dummy.updateMatrix();
      bushMesh.setMatrixAt(idx, _dummy.matrix);

      _colorTmp.setHSL(
        mode === 'rainy' ? 0.31 : 0.27 + bushNoise * 0.04,
        isNight ? 0.28 : 0.42,
        isNight ? 0.44 : 0.62 + bushNoise * 0.12
      );
      bushMesh.setColorAt(idx, _colorTmp);

      const primaryFlowerHex = bloomPalette[(idx + Math.floor(bushNoise * 7)) % bloomPalette.length];
      for (let f = 0; f < bloomsPerBush; f++) {
        const fa = bRot + (f / bloomsPerBush) * Math.PI * 2 + (idx % 3) * 0.3;
        const fr = (0.24 + (f % 3) * 0.2) * sc;
        const fy = (0.48 + (1 - (f % 3) * 0.25) * 0.24) * sc;
        _dummy.position.set(bx + Math.cos(fa) * fr, fy, bz + Math.sin(fa) * fr);
        // Tilt blossoms slightly outward along the dome so petals catch sunlight from every angle
        _dummy.rotation.set(0.32 + (f % 2) * 0.28, fa, (f % 3 - 1) * 0.22);
        const fSc = (0.82 + (f % 3) * 0.24) * sc;
        _dummy.scale.set(fSc, fSc, fSc);
        _dummy.updateMatrix();
        bloomMesh.setMatrixAt(bIdx, _dummy.matrix);
        _colorTmp.setHex(f === 0 ? 0xfacc15 : f === 3 ? bloomPalette[(idx + 2) % bloomPalette.length] : primaryFlowerHex);
        bloomMesh.setColorAt(bIdx, _colorTmp);
        bIdx++;
      }
      idx++;
    }
    bushMesh.count = idx;
    bloomMesh.count = bIdx;
    bushMesh.instanceMatrix.needsUpdate = true;
    bloomMesh.instanceMatrix.needsUpdate = true;
    if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
    if (bloomMesh.instanceColor) bloomMesh.instanceColor.needsUpdate = true;
    bushMesh.computeBoundingSphere();
    bloomMesh.computeBoundingSphere();
    bushMesh.castShadow = quality === 'high';
    bushMesh.receiveShadow = true;
    group.add(bushMesh, bloomMesh);
  }

  // C. Real Multi-Petal Wildflowers with Individual Petals Fluttering in the Breeze (with stems!)
  const flowerCount = Math.round((isNatural ? 155 : isMela ? 120 : 54) * mult);
  if (flowerCount > 0) {
    const stemGeo = new THREE.CylinderGeometry(0.015, 0.022, 0.52, 5);
    stemGeo.translate(0, 0.26, 0);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b7228, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.14 });
    attachWindSway(stemMat, 0.05, 1.7);

    const flGeo = getRealMultiPetalFlowerGeometry(7);
    const flMat = createRealFlowerPetalMaterial(0.06);

    const stemMesh = new THREE.InstancedMesh(stemGeo, stemMat, flowerCount);
    const flMesh = new THREE.InstancedMesh(flGeo, flMat, flowerCount);
    const palette = [0xf59e0b, 0xfbbf24, 0xf97316, 0xec4899, 0xef4444, 0xa855f7, 0xffffff];
    let idx = 0;
    for (let attempt = 0; attempt < flowerCount * 7 && idx < flowerCount; attempt++) {
      const fx = (hash2(attempt * 2.41, 6.13) * 2 - 1) * (mapBound - 6);
      const fz = (hash2(attempt * 3.73, 1.59) * 2 - 1) * (mapBound - 6);
      if (isNearRoadOrCenter(fx, fz)) continue;
      if (!isNatural && !isMela && Math.abs(fx) < 35 && Math.abs(fz) < 35) continue;

      const patchN = fbm2D(fx * 0.045 + 7.2, fz * 0.045 - 3.8, 2, 659);
      if (patchN < 0.44 && hash2(attempt, 16.3) > 0.2) continue;

      const sc = 0.8 + hash2(attempt, 18.6) * 0.65;
      _dummy.position.set(fx, 0, fz);
      _dummy.rotation.set(0, hash2(attempt, 2.7) * Math.PI * 2, 0);
      _dummy.scale.set(sc, sc * 0.9, sc);
      _dummy.updateMatrix();
      stemMesh.setMatrixAt(idx, _dummy.matrix);

      _dummy.position.set(fx, 0.46 * sc, fz);
      _dummy.rotation.set((hash2(attempt, 4.1) - 0.5) * 0.45, hash2(attempt, 9.2) * Math.PI * 2, (hash2(attempt, 6.6) - 0.5) * 0.45);
      _dummy.scale.setScalar(sc * 1.15);
      _dummy.updateMatrix();
      flMesh.setMatrixAt(idx, _dummy.matrix);
      _colorTmp.setHex(palette[(Math.floor(patchN * palette.length) + idx) % palette.length]);
      flMesh.setColorAt(idx, _colorTmp);
      idx++;
    }
    stemMesh.count = idx;
    flMesh.count = idx;
    stemMesh.instanceMatrix.needsUpdate = true;
    flMesh.instanceMatrix.needsUpdate = true;
    if (flMesh.instanceColor) flMesh.instanceColor.needsUpdate = true;
    stemMesh.computeBoundingSphere();
    flMesh.computeBoundingSphere();
    group.add(stemMesh, flMesh);
  }

  return { group, windUniforms };
}

// ---------------------------------------------------------------------------
// 6. Subtle Bloom + Cinematic Colour Grading Post-Processing Pipeline
// ---------------------------------------------------------------------------
const ColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.05 },
    uLift: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
    uGain: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uShadowTint: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
    uHighTint: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
    uVignette: { value: 0.1 },
    uSharpen: { value: 0.14 },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uLift;
    uniform vec3 uGain;
    uniform vec3 uShadowTint;
    uniform vec3 uHighTint;
    uniform float uVignette;
    uniform float uSharpen;
    uniform vec2 uTexelSize;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Crisp 4-tap unsharp micro-detail sharpening (AAA foliage/khanja brick/water clarity)
      if (uSharpen > 0.001) {
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
        vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
        vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;
        vec3 blur = (n + s + e + w) * 0.25;
        vec3 detail = clamp(col - blur, vec3(-0.22), vec3(0.22));
        col = max(vec3(0.0), col + detail * uSharpen);
      }

      // Subtle warm/cool lift & gain in linear space
      col = max(vec3(0.0), col * uGain + uLift);

      // Gentle filmic S-curve contrast around middle gray pivot (preserves shadow depth & highlight rolloff)
      float lumaPre = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);
      float shadowW = 1.0 - smoothstep(0.02, 0.42, lumaPre);
      float highW = smoothstep(0.38, 1.05, lumaPre);
      col = max(vec3(0.0), col + uShadowTint * shadowW + uHighTint * highW);

      // Selective vibrance so foliage, bricks, festival lights & sky pop naturally without clipping
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float satLevel = clamp((maxC - minC) / (maxC + 0.001), 0.0, 1.0);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float vibBoost = mix(uSaturation, 1.0 + (uSaturation - 1.0) * 0.38, satLevel);
      col = mix(vec3(luma), col, vibBoost);

      // Soft cinematic edge vignette framing action cleanly
      vec2 centered = (vUv - 0.5) * 1.45;
      float vig = 1.0 - smoothstep(0.56, 1.28, dot(centered, centered)) * uVignette;
      col *= vig;

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

export interface PostProcessHandle {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  resize: (w: number, h: number, quality: GraphicsQuality) => void;
  updateForMode: (mode: GameMode, quality: GraphicsQuality) => void;
  dispose: () => void;
}

export function createPostProcessingPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  mode: GameMode,
  quality: GraphicsQuality
): PostProcessHandle {
  const w = Math.max(1, window.innerWidth || 1280);
  const h = Math.max(1, window.innerHeight || 720);
  const preset = GRAPHICS_PRESETS[quality];

  // Use HalfFloat HDR + WebGL2 MSAA RenderTarget so edges remain razor-sharp through EffectComposer
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 && quality !== 'low' ? 4 : 0,
  });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(w * preset.bloomScale)), Math.max(1, Math.floor(h * preset.bloomScale))),
    0.12,
    0.22,
    1.18
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(ColorGradingShader);
  composer.addPass(gradePass);

  // Final OutputPass applies ACESFilmicToneMapping + sRGB conversion cleanly
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const updateForMode = (m: GameMode, q: GraphicsQuality) => {
    const p = GRAPHICS_PRESETS[q];
    const isHigh = q === 'high';
    bloomPass.enabled = p.bloomEnabled;
    gradePass.enabled = p.colorGradingEnabled;
    gradePass.uniforms.uSharpen.value = isHigh ? 0.24 : 0.1;

    if (m === 'night') {
      bloomPass.strength = isHigh ? 0.26 : 0.12;
      bloomPass.radius = isHigh ? 0.3 : 0.24;
      bloomPass.threshold = isHigh ? 0.96 : 1.06;
      gradePass.uniforms.uContrast.value = isHigh ? 1.13 : 1.09;
      gradePass.uniforms.uSaturation.value = isHigh ? 1.11 : 1.06;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(0.99, 1.01, 1.04);
      gradePass.uniforms.uShadowTint.value.set(-0.004, 0.002, isHigh ? 0.012 : 0.0);
      gradePass.uniforms.uHighTint.value.set(isHigh ? 0.012 : 0.0, isHigh ? 0.006 : 0.0, 0.0);
      gradePass.uniforms.uVignette.value = isHigh ? 0.18 : 0.14;
    } else if (m === 'mela') {
      bloomPass.strength = isHigh ? 0.25 : 0.11;
      bloomPass.radius = isHigh ? 0.28 : 0.22;
      bloomPass.threshold = isHigh ? 0.98 : 1.08;
      gradePass.uniforms.uContrast.value = isHigh ? 1.12 : 1.08;
      gradePass.uniforms.uSaturation.value = isHigh ? 1.13 : 1.06;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(1.02, 1.0, 0.99);
      gradePass.uniforms.uShadowTint.value.set(0.0, 0.0, isHigh ? 0.009 : 0.0);
      gradePass.uniforms.uHighTint.value.set(isHigh ? 0.014 : 0.0, isHigh ? 0.008 : 0.0, -0.004);
      gradePass.uniforms.uVignette.value = isHigh ? 0.16 : 0.12;
    } else if (m === 'rainy') {
      bloomPass.strength = isHigh ? 0.14 : 0.05;
      bloomPass.radius = isHigh ? 0.24 : 0.18;
      bloomPass.threshold = isHigh ? 1.12 : 1.24;
      gradePass.uniforms.uContrast.value = isHigh ? 1.13 : 1.09;
      gradePass.uniforms.uSaturation.value = isHigh ? 1.09 : 1.04;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(0.97, 1.01, 1.04);
      gradePass.uniforms.uShadowTint.value.set(-0.004, 0.002, isHigh ? 0.01 : 0.0);
      gradePass.uniforms.uHighTint.value.set(0.0, isHigh ? 0.004 : 0.0, isHigh ? 0.008 : 0.0);
      gradePass.uniforms.uVignette.value = isHigh ? 0.15 : 0.11;
    } else if (m === 'village') {
      bloomPass.strength = isHigh ? 0.15 : 0.06;
      bloomPass.radius = isHigh ? 0.23 : 0.18;
      bloomPass.threshold = isHigh ? 1.12 : 1.22;
      gradePass.uniforms.uContrast.value = isHigh ? 1.12 : 1.08;
      gradePass.uniforms.uSaturation.value = isHigh ? 1.11 : 1.07;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(1.02, 1.01, 0.97);
      gradePass.uniforms.uShadowTint.value.set(-0.003, 0.002, isHigh ? 0.007 : 0.0);
      gradePass.uniforms.uHighTint.value.set(isHigh ? 0.014 : 0.0, isHigh ? 0.008 : 0.0, -0.004);
      gradePass.uniforms.uVignette.value = isHigh ? 0.13 : 0.09;
    } else {
      // City daylight
      bloomPass.strength = isHigh ? 0.14 : 0.05;
      bloomPass.radius = isHigh ? 0.22 : 0.18;
      bloomPass.threshold = isHigh ? 1.14 : 1.24;
      gradePass.uniforms.uContrast.value = isHigh ? 1.12 : 1.08;
      gradePass.uniforms.uSaturation.value = isHigh ? 1.1 : 1.06;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(1.01, 1.01, 1.0);
      gradePass.uniforms.uShadowTint.value.set(-0.003, 0.001, isHigh ? 0.008 : 0.0);
      gradePass.uniforms.uHighTint.value.set(isHigh ? 0.012 : 0.0, isHigh ? 0.006 : 0.0, -0.003);
      gradePass.uniforms.uVignette.value = isHigh ? 0.13 : 0.09;
    }
  };

  const resize = (rw: number, rh: number, q: GraphicsQuality) => {
    const p = GRAPHICS_PRESETS[q];
    const safeW = Math.max(1, rw);
    const safeH = Math.max(1, rh);
    const dpr = Math.min(window.devicePixelRatio || 1, p.pixelRatioCap);
    composer.setPixelRatio(dpr);
    composer.setSize(safeW, safeH);
    gradePass.uniforms.uTexelSize.value.set(1 / (safeW * dpr), 1 / (safeH * dpr));
    bloomPass.resolution.set(
      Math.max(1, Math.floor(safeW * p.bloomScale)),
      Math.max(1, Math.floor(safeH * p.bloomScale))
    );
  };

  const dispose = () => {
    rt.dispose();
    bloomPass.dispose();
    composer.dispose();
  };

  updateForMode(mode, quality);

  return { composer, bloomPass, gradePass, resize, updateForMode, dispose };
}

// ---------------------------------------------------------------------------
// 7. Soft Radial Glow Texture for Enhanced Particle Effects (Sparks, Dust, Trails)
// ---------------------------------------------------------------------------
let _softParticleTex: THREE.CanvasTexture | null = null;
export function getSoftParticleTexture(): THREE.CanvasTexture {
  if (_softParticleTex) return _softParticleTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  _softParticleTex = new THREE.CanvasTexture(c);
  _softParticleTex.colorSpace = THREE.SRGBColorSpace;
  return _softParticleTex;
}
