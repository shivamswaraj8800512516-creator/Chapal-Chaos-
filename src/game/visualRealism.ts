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
import { GameMode } from './types';

// Reusable module-level helpers (zero per-frame GC)
const _dummy = new THREE.Object3D();
const _colorTmp = new THREE.Color();

// ---------------------------------------------------------------------------
// 1. Noise Utilities (Deterministic value noise & FBM for terrain displacement)
// ---------------------------------------------------------------------------
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves: number = 3): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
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
    if (edgeDist > 0) {
      const ramp = Math.min(1, edgeDist / 52);
      const smoothRamp = ramp * ramp * (3 - 2 * ramp);
      const n1 = fbm2D(x * 0.012 + 3.1, z * 0.012 - 1.7, 3);
      const n2 = fbm2D(x * 0.032 - 5.4, z * 0.032 + 2.8, 2);
      const hillScale = isNatural ? 34 : isMela ? 18 : 24;
      const ridgeShape = Math.pow(n1, 1.35) * hillScale + (n2 - 0.5) * 6.5;
      h = -0.15 + smoothRamp * Math.max(0.2, ridgeShape);

      // Gentle horizon amphitheater rise around the far perimeter
      const farRise = Math.max(0, edgeDist - 55) * (isNatural ? 0.14 : 0.08);
      h += farRise;
    }

    posAttr.setY(i, h);

    // Height & noise driven vertex coloring (lush base -> earthen slope -> stone crest)
    const tHeight = Math.max(0, Math.min(1, h / (isNatural ? 32 : 22)));
    if (tHeight < 0.55) {
      cTmp.copy(baseLow).lerp(midSlope, tHeight / 0.55);
    } else {
      cTmp.copy(midSlope).lerp(highRidge, (tHeight - 0.55) / 0.45);
    }
    const patch = (valueNoise2D(x * 0.045, z * 0.045) - 0.5) * 0.1;
    cTmp.offsetHSL(0, patch * 0.25, patch);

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

  // Subtle displaced rock outcrops along outer berm for added foreground silhouette realism
  const rockCount = isNatural ? 38 : 18;
  const rockGeo = new THREE.DodecahedronGeometry(1.8, 1);
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const rx = rPos.getX(i);
    const ry = rPos.getY(i);
    const rz = rPos.getZ(i);
    const d = 0.8 + valueNoise2D(rx * 1.4 + 2, rz * 1.4 - 1) * 0.42;
    rPos.setXYZ(i, rx * d * 1.15, ry * d * 0.68, rz * d * 1.05);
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

// ---------------------------------------------------------------------------
// 3. Animated GLSL Water Shader (Reflections, Ripples, Specular Glints, Rain Rings)
// ---------------------------------------------------------------------------
export interface WaterShaderHandle {
  material: THREE.ShaderMaterial;
  uniforms: Record<string, THREE.IUniform>;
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
  }
): WaterShaderHandle {
  const isRainy = mode === 'rainy';
  const isNight = mode === 'night';
  const isMela = mode === 'mela';

  const deepHex = options?.deepColor ?? (isRainy ? 0x113240 : isNight ? 0x0b2239 : isMela ? 0x16283f : 0x0c4f6b);
  const shallowHex = options?.shallowColor ?? (isRainy ? 0x285463 : isNight ? 0x1d4d6e : isMela ? 0x2a5375 : 0x1e8ba3);
  const skyHex = isRainy ? 0x5c7385 : isNight ? 0x1c2b4a : isMela ? 0x2b3e5e : 0x88bfeb;
  const sunHex = isRainy ? 0xcad8e6 : isNight ? 0xb8c9f0 : isMela ? 0xf5d6a3 : 0xf5ebd0;

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir.clone().normalize() },
    uSunColor: { value: new THREE.Color(sunHex) },
    uSkyColor: { value: new THREE.Color(skyHex) },
    uDeepColor: { value: new THREE.Color(deepHex) },
    uShallowColor: { value: new THREE.Color(shallowHex) },
    uFogColor: { value: fogColor.clone() },
    uFogDensity: { value: fogDensity },
    uOpacity: { value: options?.opacity ?? (isRainy ? 0.88 : 0.86) },
    uScale: { value: options?.scale ?? 0.34 },
    uRainStrength: { value: isRainy ? 1.0 : 0.0 },
    uIsRainSheet: { value: options?.isRainSheet ? 1.0 : 0.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: !options?.isRainSheet,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      uniform float uScale;
      uniform float uIsRainSheet;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWave;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float w1 = sin(worldPos.x * 0.45 + uTime * 1.6) * cos(worldPos.z * 0.38 + uTime * 1.2);
        float w2 = sin((worldPos.x + worldPos.z) * 0.28 - uTime * 1.9);
        float wave = (w1 * 0.65 + w2 * 0.35) * (1.0 - uIsRainSheet * 0.75);
        worldPos.y += wave * 0.035;
        vWorldPos = worldPos.xyz;
        vWave = wave;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uOpacity;
      uniform float uScale;
      uniform float uRainStrength;
      uniform float uIsRainSheet;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWave;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float waveHeight(vec2 p, float t) {
        float w = 0.0;
        w += sin(p.x * 1.9 + t * 1.35) * cos(p.y * 1.5 - t * 1.05) * 0.45;
        w += sin((p.x * 1.3 - p.y * 1.7) + t * 1.85) * 0.32;
        w += cos((p.x * 2.9 + p.y * 2.3) - t * 2.4) * 0.16;
        return w;
      }

      // Lightweight expanding concentric raindrop ripples
      float rainRipple(vec2 p, float t) {
        vec2 cell = floor(p);
        vec2 local = fract(p) - 0.5;
        float rnd = hash21(cell);
        float phase = fract(t * 0.85 + rnd);
        float dist = length(local);
        float ring = smoothstep(0.06, 0.0, abs(dist - phase * 0.48)) * (1.0 - phase);
        return ring;
      }

      void main() {
        vec2 p = vWorldPos.xz * uScale;
        if (uIsRainSheet > 0.5) {
          p += vec2(uTime * 0.55, uTime * 0.34);
        }

        // Finite-difference ripple normal
        float e = 0.08;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(e, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, e), uTime);

        float ripple = 0.0;
        if (uRainStrength > 0.1) {
          ripple = rainRipple(vWorldPos.xz * 0.32, uTime) * 0.65
                 + rainRipple(vWorldPos.xz * 0.46 + vec2(4.2, 1.7), uTime + 0.45) * 0.45;
        }

        vec3 N = normalize(vec3((hC - hX) * 2.2 - ripple * 0.25, 1.0, (hC - hZ) * 2.2 - ripple * 0.25));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // Fresnel reflection blend (sky vs deep water)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 3.2);

        // Shallow/deep tint + subtle animated caustic shimmer
        float caustic = smoothstep(-0.25, 0.72, hC + vWave * 0.35);
        vec3 waterCol = mix(uDeepColor, uShallowColor, caustic * 0.65 + 0.15);

        // Sky reflection + restrained directional specular sun glints (never triggers full-screen bloom)
        float reflWeight = uIsRainSheet > 0.5
          ? clamp(fresnel * 0.28 + 0.04, 0.0, 0.34)
          : clamp(fresnel * 0.52 + 0.08, 0.0, 0.62);
        waterCol = mix(waterCol, uSkyColor, reflWeight);
        float specTight = pow(max(dot(N, H), 0.0), 96.0) * (uIsRainSheet > 0.5 ? 0.36 : 0.48);
        float specBroad = pow(max(dot(N, H), 0.0), 22.0) * (uIsRainSheet > 0.5 ? 0.05 : 0.08);
        waterCol += uSunColor * (specTight + specBroad);

        // Subtle shore foam / crisp rain ripple ring highlight
        float edgeDist = length(vUv - 0.5) * 2.0;
        float foam = smoothstep(0.86, 0.99, edgeDist) * (0.18 + 0.14 * caustic) * (1.0 - uIsRainSheet);
        waterCol += vec3(0.76, 0.85, 0.92) * (foam + ripple * 0.12 * uRainStrength);

        // Distance exponential fog matching scene.fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = uOpacity;
        if (uIsRainSheet > 0.5) {
          float streamMask = smoothstep(-0.35, 0.65, hC);
          alpha = clamp(uOpacity * (0.34 + 0.34 * streamMask + fresnel * 0.18 + ripple * 0.2), 0.05, 0.34);
        } else {
          alpha = clamp(uOpacity * (0.78 + 0.18 * fresnel + foam * 0.2), 0.45, 0.94);
        }

        gl_FragColor = vec4(waterCol, alpha);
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

  // Helper to attach lightweight wind-sway vertex shader via onBeforeCompile
  const attachWindSway = (mat: THREE.MeshStandardMaterial, swayAmp: number, phaseFreq: number) => {
    const uTime = { value: 0 };
    windUniforms.push(uTime);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uTime;
      shader.vertexShader = `uniform float uWindTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float hMask = clamp(position.y * 1.4, 0.0, 1.0);
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.19;
        #else
          float phase = 0.0;
        #endif
        transformed.x += sin(uWindTime * ${phaseFreq.toFixed(2)} + phase) * ${swayAmp.toFixed(3)} * hMask;
        transformed.z += cos(uWindTime * ${(phaseFreq * 0.82).toFixed(2)} + phase) * ${(swayAmp * 0.7).toFixed(3)} * hMask;
        `
      );
    };
  };

  // A. Wild Grass Blade Clusters (InstancedMesh)
  const grassCount = Math.round((isNatural ? 640 : 210) * mult);
  if (grassCount > 0) {
    const bladeGeo = new THREE.ConeGeometry(0.14, 0.72, 4, 1);
    bladeGeo.translate(0, 0.36, 0);
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: mode === 'rainy' ? 0.68 : 0.88,
      metalness: 0.01,
    });
    attachWindSway(grassMat, mode === 'rainy' ? 0.13 : 0.08, mode === 'rainy' ? 2.8 : 1.9);

    const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
    let idx = 0;
    for (let attempt = 0; attempt < grassCount * 4 && idx < grassCount; attempt++) {
      const gx = (hash2(attempt * 1.37, 4.91) * 2 - 1) * (mapBound - 5);
      const gz = (hash2(attempt * 2.13, 9.43) * 2 - 1) * (mapBound - 5);
      if (isNearRoadOrCenter(gx, gz)) continue;
      // Keep grass along parks/perimeter/edges in urban maps
      if (!isNatural && Math.abs(gx) < 28 && Math.abs(gz) < 28) continue;

      const sc = 0.78 + hash2(attempt, 15.2) * 0.65;
      _dummy.position.set(gx, 0, gz);
      _dummy.rotation.set(0, hash2(attempt, 21.7) * Math.PI * 2, (hash2(attempt, 7.7) - 0.5) * 0.16);
      _dummy.scale.set(sc * (1.0 + hash2(attempt, 3.1) * 0.35), sc * (0.85 + hash2(attempt, 5.5) * 0.55), sc);
      _dummy.updateMatrix();
      grassMesh.setMatrixAt(idx, _dummy.matrix);

      if (mode === 'rainy') {
        _colorTmp.setHSL(0.32 + hash2(attempt, 12.1) * 0.06, 0.58, 0.24 + hash2(attempt, 6.3) * 0.14);
      } else if (isNight || isMela) {
        _colorTmp.setHSL(0.31 + hash2(attempt, 12.1) * 0.05, 0.42, 0.19 + hash2(attempt, 6.3) * 0.1);
      } else {
        _colorTmp.setHSL(0.24 + hash2(attempt, 12.1) * 0.09, 0.52, 0.3 + hash2(attempt, 6.3) * 0.16);
      }
      grassMesh.setColorAt(idx, _colorTmp);
      idx++;
    }
    grassMesh.count = idx;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    grassMesh.computeBoundingSphere();
    grassMesh.receiveShadow = true;
    group.add(grassMesh);
  }

  // B. Lush Indian Bushes / Shrubs (InstancedMesh)
  const bushCount = Math.round((isNatural ? 110 : 54) * mult);
  if (bushCount > 0) {
    const bushGeo = new THREE.DodecahedronGeometry(0.95, 1);
    bushGeo.translate(0, 0.62, 0);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: mode === 'rainy' ? 0.62 : 0.88,
      metalness: 0.02,
    });
    attachWindSway(bushMat, 0.05, 1.35);

    const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
    let idx = 0;
    for (let attempt = 0; attempt < bushCount * 6 && idx < bushCount; attempt++) {
      const bx = (hash2(attempt * 3.17, 2.71) * 2 - 1) * (mapBound - 6);
      const bz = (hash2(attempt * 1.91, 8.23) * 2 - 1) * (mapBound - 6);
      if (isNearRoadOrCenter(bx, bz)) continue;
      if (!isNatural && Math.abs(bx) < 38 && Math.abs(bz) < 38) continue;

      const sc = 0.72 + hash2(attempt, 14.3) * 0.68;
      _dummy.position.set(bx, 0, bz);
      _dummy.rotation.set(0, hash2(attempt, 9.9) * Math.PI * 2, 0);
      _dummy.scale.set(sc * 1.25, sc * 0.78, sc * 1.18);
      _dummy.updateMatrix();
      bushMesh.setMatrixAt(idx, _dummy.matrix);

      _colorTmp.setHSL(
        mode === 'rainy' ? 0.34 : 0.29 + hash2(attempt, 4.4) * 0.06,
        isNight ? 0.35 : 0.5,
        isNight ? 0.16 : 0.22 + hash2(attempt, 7.2) * 0.11
      );
      bushMesh.setColorAt(idx, _colorTmp);
      idx++;
    }
    bushMesh.count = idx;
    bushMesh.instanceMatrix.needsUpdate = true;
    if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
    bushMesh.computeBoundingSphere();
    bushMesh.castShadow = quality === 'high';
    bushMesh.receiveShadow = true;
    group.add(bushMesh);
  }

  // C. Vibrant Indian Marigold / Wildflower Blooms (InstancedMesh)
  const flowerCount = Math.round((isNatural ? 150 : isMela ? 120 : 48) * mult);
  if (flowerCount > 0) {
    const flGeo = new THREE.SphereGeometry(0.18, 6, 5);
    flGeo.translate(0, 0.55, 0);
    const flMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.02,
      emissive: isMela ? 0x552200 : 0x000000,
      emissiveIntensity: isMela ? 0.25 : 0.0,
    });
    attachWindSway(flMat, 0.09, 2.1);

    const flMesh = new THREE.InstancedMesh(flGeo, flMat, flowerCount);
    const palette = [0xf59e0b, 0xfbbf24, 0xf97316, 0xec4899, 0xfef08a];
    let idx = 0;
    for (let attempt = 0; attempt < flowerCount * 5 && idx < flowerCount; attempt++) {
      const fx = (hash2(attempt * 2.41, 6.13) * 2 - 1) * (mapBound - 6);
      const fz = (hash2(attempt * 3.73, 1.59) * 2 - 1) * (mapBound - 6);
      if (isNearRoadOrCenter(fx, fz)) continue;
      if (!isNatural && !isMela && Math.abs(fx) < 35 && Math.abs(fz) < 35) continue;

      const sc = 0.75 + hash2(attempt, 18.6) * 0.6;
      _dummy.position.set(fx, 0, fz);
      _dummy.scale.set(sc, sc * 0.85, sc);
      _dummy.updateMatrix();
      flMesh.setMatrixAt(idx, _dummy.matrix);
      _colorTmp.setHex(palette[idx % palette.length]);
      flMesh.setColorAt(idx, _colorTmp);
      idx++;
    }
    flMesh.count = idx;
    flMesh.instanceMatrix.needsUpdate = true;
    if (flMesh.instanceColor) flMesh.instanceColor.needsUpdate = true;
    flMesh.computeBoundingSphere();
    group.add(flMesh);
  }

  return { group, windUniforms };
}

// ---------------------------------------------------------------------------
// 6. Subtle Bloom + Cinematic Colour Grading Post-Processing Pipeline
// ---------------------------------------------------------------------------
const ColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.05 },
    uSaturation: { value: 1.02 },
    uLift: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
    uGain: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uVignette: { value: 0.12 },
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
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle warm/cool lift & gain in linear space (keeps highlights natural)
      col = max(vec3(0.0), col * uGain + uLift);

      // Gentle contrast pivot around mid-grey
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Balanced cinematic saturation
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Soft vignette framing center action without darkening HUD edges
      vec2 centered = (vUv - 0.5) * 1.45;
      float vig = 1.0 - smoothstep(0.55, 1.25, dot(centered, centered)) * uVignette;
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
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const preset = GRAPHICS_PRESETS[quality];

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(w * preset.bloomScale)), Math.max(1, Math.floor(h * preset.bloomScale))),
    0.1,
    0.2,
    1.28
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(ColorGradingShader);
  composer.addPass(gradePass);

  // Final OutputPass applies ACESFilmicToneMapping + sRGB conversion cleanly
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const updateForMode = (m: GameMode, q: GraphicsQuality) => {
    const p = GRAPHICS_PRESETS[q];
    bloomPass.enabled = p.bloomEnabled;
    gradePass.enabled = p.colorGradingEnabled;

    // High bloom threshold so ONLY truly bright emissives/effects glow — zero whole-screen washout or blur!
    // Neutral, natural color grading preserving the vibrant Indian low-poly palette without pink/purple/yellow casts.
    if (m === 'night') {
      bloomPass.strength = q === 'high' ? 0.2 : 0.13;
      bloomPass.radius = 0.24;
      bloomPass.threshold = 1.06;
      gradePass.uniforms.uContrast.value = 1.07;
      gradePass.uniforms.uSaturation.value = 1.02;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(0.99, 1.0, 1.02);
      gradePass.uniforms.uVignette.value = 0.16;
    } else if (m === 'mela') {
      bloomPass.strength = q === 'high' ? 0.18 : 0.12;
      bloomPass.radius = 0.22;
      bloomPass.threshold = 1.08;
      gradePass.uniforms.uContrast.value = 1.06;
      gradePass.uniforms.uSaturation.value = 1.03;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(1.01, 1.0, 0.99);
      gradePass.uniforms.uVignette.value = 0.14;
    } else if (m === 'rainy') {
      bloomPass.strength = q === 'high' ? 0.08 : 0.05;
      bloomPass.radius = 0.18;
      bloomPass.threshold = 1.32;
      gradePass.uniforms.uContrast.value = 1.08;
      gradePass.uniforms.uSaturation.value = 1.0;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(0.98, 1.0, 1.01);
      gradePass.uniforms.uVignette.value = 0.12;
    } else if (m === 'village') {
      bloomPass.strength = q === 'high' ? 0.09 : 0.06;
      bloomPass.radius = 0.18;
      bloomPass.threshold = 1.34;
      gradePass.uniforms.uContrast.value = 1.06;
      gradePass.uniforms.uSaturation.value = 1.02;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(1.0, 1.0, 0.99);
      gradePass.uniforms.uVignette.value = 0.1;
    } else {
      // City daylight
      bloomPass.strength = q === 'high' ? 0.08 : 0.05;
      bloomPass.radius = 0.18;
      bloomPass.threshold = 1.36;
      gradePass.uniforms.uContrast.value = 1.06;
      gradePass.uniforms.uSaturation.value = 1.01;
      gradePass.uniforms.uLift.value.set(0.0, 0.0, 0.0);
      gradePass.uniforms.uGain.value.set(1.0, 1.0, 1.0);
      gradePass.uniforms.uVignette.value = 0.1;
    }
  };

  const resize = (rw: number, rh: number, q: GraphicsQuality) => {
    const p = GRAPHICS_PRESETS[q];
    composer.setSize(Math.max(1, rw), Math.max(1, rh));
    bloomPass.resolution.set(
      Math.max(1, Math.floor(rw * p.bloomScale)),
      Math.max(1, Math.floor(rh * p.bloomScale))
    );
  };

  const dispose = () => {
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
