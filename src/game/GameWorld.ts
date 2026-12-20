/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundManager } from '../audio/SoundManager';
import { DailyModifierSpec, getDailyModifier } from './dailyModifier';
import {
  createAutoRickshaw,
  createCartoonBanyanTree,
  createCartoonBullockCart,
  createCartoonGoat,
  createCartoonTemple,
  createCartoonWell,
  createChaiTapri,
  createChappalMesh,
  createDesiCow,
  createDesiHandpump,
  createFerrisWheel,
  createFloatingBalloon,
  createFlyingBird,
  createGoldenSamosa,
  createLPGCylinder,
  createMautKaKuan,
  createMelaActivityBooth,
  createMelaArch,
  createMerryGoRound,
  createMithaiStall,
  createMohallaHouse,
  createPerimeterFence,
  createPirateSwing,
  createPlayerGlider,
  createPowerUpMesh,
  createSarsonPatch,
  createSkyCloud,
  createStreetDog,
  createStreetLamp,
  createTransformerPole,
  createVillageHut,
  createVipHalo,
  getCartoonDirtTexture,
  getCartoonGrassTexture,
  getMudTexture,
  getPaverTexture,
} from './proceduralModels';
import {
  CameraMode,
  ChappalProjectile,
  FloatingText,
  GameMode,
  GameStats,
  getLevelConfig,
  GoldenSamosaEntity,
  Landmark,
  LevelConfig,
  LPGCylinderEntity,
  MEME_DIALOGUES,
  NPCEntity,
  PowerUpEntity,
  PowerUpType,
  sanitizeDialogueText,
  WeaponType,
  WorldParticle,
} from './types';

interface ObstacleCollider {
  id: string;
  kind: 'tree' | 'house' | 'cloud' | 'bird';
  x: number;
  y: number;
  z: number;
  radiusXZ: number;
  minY: number;
  maxY: number;
  mesh?: THREE.Group;
  vx?: number;
  vz?: number;
  baseY?: number;
  phase?: number;
}

interface ThrowTracker {
  remaining: number;
  anyHit: boolean;
  isBomb: boolean;
  isAutoStorm: boolean;
  x: number;
  z: number;
}

// Pre-allocated math helpers for zero-GC 60fps loop
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _targetVec = new THREE.Vector3();
const _mouseVec = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _dummy = new THREE.Object3D();
const _colorTmp = new THREE.Color();

export const MAP_BOUND = 125;

const KURTA_COLORS = [
  0xbe185d, 0xdc2626, 0x7c3aed, 0x059669, 0xe11d48, 0xd97706, 0x2563eb,
  0x0284c7, 0x16a34a, 0xca8a04, 0x9333ea, 0x0891b2, 0xf97316, 0x14b8a6,
];
const SKIN_COLORS = [0xc68642, 0xe0ac69, 0x8d5524, 0xd8a16b];

const POWERUP_SPECS: Array<{
  type: PowerUpType;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  duration: number;
}> = [
  { type: 'mega', label: 'MEGA CHAPPAL (8s)!', shortLabel: '⚡ MEGA CHAPPAL', icon: '⚡', color: '#facc15', duration: 8 },
  { type: 'shield', label: 'STEEL KAVACH SHIELD (8s)!', shortLabel: '🛡️ STEEL KAVACH', icon: '🛡️', color: '#38bdf8', duration: 8 },
  { type: 'storm', label: '360° CHAPPAL STORM (7s)!', shortLabel: '🔥 360° STORM', icon: '🔥', color: '#f97316', duration: 7 },
  { type: 'rapid', label: 'RAPID FIRE (8s)!', shortLabel: '🚀 RAPID FIRE', icon: '🚀', color: '#06d6a0', duration: 8 },
  { type: 'heal', label: 'HEAL SAMOSA (+30 HP)!', shortLabel: '🧲 HEAL SAMOSA', icon: '🧲', color: '#fb7185', duration: 0 },
];

export class GameWorld {
  public canvas: HTMLCanvasElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public clock: THREE.Clock;
  public raycaster: THREE.Raycaster;
  public readonly mapBound: number = MAP_BOUND;

  // Level & Mode State (5 Maps × 5 Levels Each!)
  public currentMap: GameMode = 'city';
  public currentLevel: number = 1;
  public levelConfig: LevelConfig = getLevelConfig('city', 1);
  public mode: GameMode = 'city';

  // Environment & Lighting
  public dirLight!: THREE.DirectionalLight;
  public hemiLight!: THREE.HemisphereLight;
  public groundMesh!: THREE.Mesh;
  public rainParticles: THREE.Points | null = null;
  public lightningTimer: number = 0;
  private streetLampBulbs: THREE.MeshStandardMaterial[] = [];
  private transformerPositions: THREE.Vector3[] = [];
  private blackoutSparkTimer: number = 0;

  // Authentic 3D Indian Mela Animated Attractions
  private melaFerris: { wheelGroup: THREE.Group; gondolas: THREE.Group[] } | null = null;
  private melaCarousel: { rotorGroup: THREE.Group; horses: THREE.Group[] } | null = null;
  private melaPirate: { swingPivot: THREE.Group } | null = null;
  private melaMaut: { bikePivot: THREE.Group } | null = null;
  private melaBalloons: Array<{
    mesh: THREE.Group;
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
    speed: number;
    colorHex: number;
    active: boolean;
    respawnTimer: number;
  }> = [];
  private melaRideClock: number = 0;

  // Unexpected Mid-Level Journey Flags & FX
  private journeyTriggered: boolean = false;
  private journeyTimer: number = 11.0;
  public isDustStorm: boolean = false;
  private dustStormTimer: number = 0;
  public isSlipperyFlood: boolean = false;
  private floodTimer: number = 0;
  public isZeroGravity: boolean = false;
  private zeroGravityTimer: number = 0;
  private windVec = new THREE.Vector2(0, 0);
  private fireworkTimer: number = 1.6;

  // InstancedMesh 220+ Crowd Engine (only 7 draw calls for 220+ animated 3D humans!)
  private crowdHumans: NPCEntity[] = [];
  private instBody: THREE.InstancedMesh | null = null;
  private instHead: THREE.InstancedMesh | null = null;
  private instArmL: THREE.InstancedMesh | null = null;
  private instArmR: THREE.InstancedMesh | null = null;
  private instLegL: THREE.InstancedMesh | null = null;
  private instLegR: THREE.InstancedMesh | null = null;
  private instWeapon: THREE.InstancedMesh | null = null;

  // Special non-human 3D entities
  public npcs: NPCEntity[] = [];
  public npcMeshes: Map<string, THREE.Group> = new Map();
  public lpgCylinders: LPGCylinderEntity[] = [];
  private lpgMeshes: Map<string, THREE.Group> = new Map();
  public goldenSamosas: GoldenSamosaEntity[] = [];
  private samosaMeshes: Map<string, THREE.Group> = new Map();

  // Daily Random Modifier Mode
  public isDailyMode: boolean = false;
  public dailyModifier: DailyModifierSpec = getDailyModifier();

  // PUBG-style Shrinking Blue Zone
  public blueCenterX: number = 0;
  public blueCenterZ: number = 0;
  public blueRadius: number = 148;
  public safeCenterX: number = 0;
  public safeCenterZ: number = 0;
  public safeRadius: number = 92;
  public blueZonePhase: number = 1;
  public blueZoneTimer: number = 24;
  public blueZoneShrinking: boolean = false;
  public outsideBlueZone: boolean = false;
  private blueStartX: number = 0;
  private blueStartZ: number = 0;
  private blueStartRadius: number = 148;
  private blueShrinkTotal: number = 18;
  private blueZoneWallMesh: THREE.Mesh | null = null;
  private blueZoneRingMesh: THREE.Mesh | null = null;
  private safeZoneRingMesh: THREE.Mesh | null = null;
  private blueZoneDamageAccum: number = 0;

  // Obstacle Colliders (Trees, Houses, Clouds, Flying Birds -> -40 HP)
  private obstacles: ObstacleCollider[] = [];
  private obstacleHitCooldown: number = 0;
  private spawnGraceTimer: number = 2.0;

  // Wasted Chappal Tracker (>10 wasted -> -5 HP per extra miss)
  private throwIdCounter: number = 1;
  private throwTrackers: Map<number, ThrowTracker> = new Map();

  // Player state & steering physics
  public playerGroup!: THREE.Group;
  public playerPos = new THREE.Vector3(0, 8.5, 10);
  public playerVel = new THREE.Vector3(0, 0, 0);
  public playerRot = new THREE.Euler(0, 0, 0, 'YXZ');
  public targetHeading = 0;
  public playerSpeed = 15.5;
  public playerHealth = 100;
  public maxHealth = 100;
  public isBeaten = false;
  public beatTimer = 0;
  public escapeMeter = 0;
  public attackersCount = 0;
  public activeWeapon: WeaponType = 'hawai';
  public bombCooldown = 0;
  public cameraMode: CameraMode = 'third';

  // 5 Collectible Power-Ups State
  public megaTimer = 0;
  public shieldTimer = 0;
  public stormTimer = 0;
  public rapidTimer = 0;
  public feverTimer = 0;
  public speedBoostTimer = 0;
  private stormShootTimer = 0;
  private rapidFireCd = 0;
  public activePowerLabel: string | null = null;
  public activePowerTime: number = 0;

  private shakeIntensity = 0;
  private mobShoutTimer = 0;
  private activeEventTimer = 0;

  // Entities & Projectiles
  public powerUps: PowerUpEntity[] = [];
  public powerUpMeshes: Map<string, THREE.Group> = new Map();
  public projectiles: ChappalProjectile[] = [];
  public projMeshes: Map<number, THREE.Group> = new Map();
  public particles: WorldParticle[] = [];
  public floatingTexts: FloatingText[] = [];
  public landmarks: Landmark[] = [];

  private particleMeshPool: THREE.Mesh[] = [];
  private particleGroup!: THREE.Group;
  private targetReticle!: THREE.Mesh;
  private reticleTimer = 0;

  // Input states
  public keys: Record<string, boolean> = {};
  public touchMove = { x: 0, y: 0 };
  public isBoosting = false;

  // Stats
  public stats: GameStats = {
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
    levelGoal: 50,
    kutaiDmg: 5,
    crowdCount: 220,
    matchTimeLeft: 300,
    wastedChappals: 0,
    isDailyMode: false,
    dailyModifierTitle: undefined,
    dailyMultiplier: 1,
    blueZonePhase: 1,
    blueZoneTimer: 24,
    blueZoneShrinking: false,
    outsideBlueZone: false,
  };

  // UI Callbacks
  public onStatsChange?: (stats: GameStats) => void;
  public onToast?: (msg: string, isAlert?: boolean) => void;
  public onMobState?: (isBeaten: boolean, meter: number, attackers?: number) => void;
  public onGameOver?: (stats: GameStats) => void;
  public onTimeUp?: (stats: GameStats) => void;
  public onLevelClear?: (level: LevelConfig, stats: GameStats) => void;
  public onZoneChange?: (zoneName: string) => void;
  public onLightning?: () => void;
  public onMudSplatter?: () => void;
  public onBlackout?: (isBlackout: boolean) => void;
  public onDustStorm?: (active: boolean) => void;
  public onEventBanner?: (text: string | null) => void;
  public onBlueZoneChange?: (outside: boolean) => void;

  public isBlackout: boolean = false;
  private blackoutTimer: number = 11.0;
  private blackoutDuration: number = 0;
  private surpriseCrashTimer: number = 28.0;
  private isSurpriseTumbling: boolean = false;
  private isPlaying: boolean = false;
  private isLevelCleared: boolean = false;

  private isSoftwareGl: boolean;
  private animFrameId: number = 0;
  private isDestroyed: boolean = false;
  private projectileIdCounter = 1;
  private floatingIdCounter = 1;
  private currentZone = '';
  private idleHoverTime = 0;
  private timerSyncAccum = 0;

  constructor(canvas: HTMLCanvasElement, initialMap: GameMode = 'city', initialLevel: number = 1) {
    this.canvas = canvas;
    this.currentMap = initialMap;
    this.currentLevel = initialLevel;
    this.levelConfig = getLevelConfig(initialMap, initialLevel);
    this.mode = this.levelConfig.mode;
    this.stats.mapId = this.currentMap;
    this.stats.level = this.currentLevel;
    this.stats.levelGoal = this.levelConfig.goalHits;
    this.stats.kutaiDmg = this.levelConfig.kutaiDmg;
    this.stats.crowdCount = this.levelConfig.crowdCount;
    this.stats.matchTimeLeft = 300;

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 900);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {}

    try {
      const savedBest = localStorage.getItem('chappal_best_score');
      if (savedBest) this.stats.bestScore = parseInt(savedBest, 10) || 0;
    } catch {}

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAnimationFrame(this.animFrameId);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.rebuildWorld(this.isPlaying);
      this.startLoop();
    });

    this.rebuildWorld(false);
    this.setupInputs();
    this.setupResize();

    this.tick = this.tick.bind(this);
    this.startLoop();
  }

  private registerObstacle(
    kind: ObstacleCollider['kind'],
    x: number,
    y: number,
    z: number,
    radiusXZ: number,
    minY: number,
    maxY: number,
    mesh?: THREE.Group
  ): ObstacleCollider {
    const obs: ObstacleCollider = {
      id: `${kind}-${this.obstacles.length}`,
      kind,
      x,
      y,
      z,
      radiusXZ,
      minY,
      maxY,
      mesh,
    };
    this.obstacles.push(obs);
    return obs;
  }

  private awardScore(basePoints: number): number {
    const mult = this.isDailyMode ? this.dailyModifier.scoreMultiplier : 1;
    const finalPts = Math.round(basePoints * mult);
    this.stats.score += finalPts;
    if (this.stats.score > this.stats.bestScore) {
      this.stats.bestScore = this.stats.score;
      try { localStorage.setItem('chappal_best_score', String(this.stats.bestScore)); } catch {}
    }
    return finalPts;
  }

  private rebuildWorld(startAudio: boolean) {
    this.streetLampBulbs = [];
    this.transformerPositions = [];
    this.particleMeshPool = [];
    this.obstacles = [];
    this.melaFerris = null;
    this.melaCarousel = null;
    this.melaPirate = null;
    this.melaMaut = null;
    this.melaBalloons = [];
    this.blueZoneWallMesh = null;
    this.blueZoneRingMesh = null;
    this.safeZoneRingMesh = null;
    this.instBody = this.instHead = this.instArmL = this.instArmR = this.instLegL = this.instLegR = this.instWeapon = null;

    this.initLightsAndSky();
    this.buildEnvironment();
    this.initFxObjects();
    this.buildBlueZoneMeshes();
    this.initPlayer();
    this.spawnSkyCloudsAndBirds();
    this.spawnInstancedCrowdAndEntities();
    this.spawnLPGAndSamosas();
    this.spawnPowerUps();

    if (startAudio) {
      soundManager.startModeAmbience(this.mode);
    }
  }

  private initLightsAndSky() {
    let skyCol = 0xbae6fd;
    let groundCol = 0x78716c;
    let fogCol = 0xbae6fd;
    let fogDensity = 0.003;

    if (this.mode === 'village') {
      skyCol = 0xa7f3d0;
      groundCol = 0x15803d;
      fogCol = 0xdcfce7;
      fogDensity = 0.0028;
    } else if (this.mode === 'night') {
      skyCol = 0x1e1b4b;
      groundCol = 0x0f172a;
      fogCol = 0x0b1120;
      fogDensity = 0.0072;
    } else if (this.mode === 'rainy') {
      skyCol = 0x64748b;
      groundCol = 0x334155;
      fogCol = 0x475569;
      fogDensity = 0.0085;
    } else if (this.mode === 'mela') {
      skyCol = 0x581c87;
      groundCol = 0x3b0764;
      fogCol = 0x1e1b4b;
      fogDensity = 0.0052;
    }

    this.scene.background = new THREE.Color(fogCol);
    this.scene.fog = new THREE.FogExp2(fogCol, fogDensity);

    this.hemiLight = new THREE.HemisphereLight(
      skyCol,
      groundCol,
      this.mode === 'night' ? 0.52 : this.mode === 'mela' ? 0.72 : 0.95
    );
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(
      this.mode === 'night' ? 0x93c5fd : this.mode === 'mela' ? 0xfde047 : 0xfffbeb,
      this.mode === 'night' ? 0.58 : this.mode === 'mela' ? 1.15 : 1.5
    );
    this.dirLight.position.set(55, 80, 45);
    this.scene.add(this.dirLight);

    const groundGeo = new THREE.PlaneGeometry(MAP_BOUND * 3.1, MAP_BOUND * 3.1, 20, 20);
    let groundTex = getPaverTexture();
    if (this.mode === 'village') groundTex = getCartoonGrassTexture();
    else if (this.mode === 'rainy') groundTex = getMudTexture();

    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      color: this.mode === 'mela' ? 0xfde68a : 0xffffff,
      roughness: this.mode === 'rainy' ? 0.16 : 0.82,
      metalness: this.mode === 'rainy' ? 0.38 : 0.05,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    this.rainParticles = null;
    if (this.mode === 'rainy') {
      const rainCount = 2200;
      const rainGeo = new THREE.BufferGeometry();
      const rainPos = new Float32Array(rainCount * 3);
      for (let i = 0; i < rainCount; i++) {
        rainPos[i * 3] = (Math.random() - 0.5) * 180;
        rainPos[i * 3 + 1] = Math.random() * 44;
        rainPos[i * 3 + 2] = (Math.random() - 0.5) * 180;
      }
      rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
      const rainMat = new THREE.PointsMaterial({ color: 0xbfdbfe, size: 0.28, transparent: true, opacity: 0.72 });
      this.rainParticles = new THREE.Points(rainGeo, rainMat);
      this.scene.add(this.rainParticles);
    }

    this.buildPerimeterBarriers();
  }

  private initFxObjects() {
    this.particleGroup = new THREE.Group();
    const sparkGeo = new THREE.SphereGeometry(0.24, 6, 6);
    for (let i = 0; i < 120; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
      const m = new THREE.Mesh(sparkGeo, mat);
      m.visible = false;
      this.particleGroup.add(m);
      this.particleMeshPool.push(m);
    }
    this.scene.add(this.particleGroup);

    const retGeo = new THREE.RingGeometry(0.9, 1.35, 24);
    const retMat = new THREE.MeshBasicMaterial({
      color: 0xff0055,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.targetReticle = new THREE.Mesh(retGeo, retMat);
    this.targetReticle.rotation.x = -Math.PI / 2;
    this.targetReticle.position.y = 0.08;
    this.targetReticle.visible = false;
    this.scene.add(this.targetReticle);
  }

  private buildPerimeterBarriers() {
    const span = MAP_BOUND * 2;
    const fN = createPerimeterFence(span); fN.position.set(0, 0, -MAP_BOUND); this.scene.add(fN);
    const fS = createPerimeterFence(span); fS.position.set(0, 0, MAP_BOUND); this.scene.add(fS);
    const fE = createPerimeterFence(span); fE.position.set(MAP_BOUND, 0, 0); fE.rotation.y = Math.PI / 2; this.scene.add(fE);
    const fW = createPerimeterFence(span); fW.position.set(-MAP_BOUND, 0, 0); fW.rotation.y = Math.PI / 2; this.scene.add(fW);

    for (let pos = -MAP_BOUND; pos <= MAP_BOUND; pos += 34) {
      const t1 = createCartoonBanyanTree(0.9); t1.position.set(pos, 0, -MAP_BOUND - 4); this.scene.add(t1);
      const t2 = createCartoonBanyanTree(0.9); t2.position.set(pos, 0, MAP_BOUND + 4); this.scene.add(t2);
      const t3 = createCartoonBanyanTree(0.9); t3.position.set(-MAP_BOUND - 4, 0, pos); this.scene.add(t3);
      const t4 = createCartoonBanyanTree(0.9); t4.position.set(MAP_BOUND + 4, 0, pos); this.scene.add(t4);
    }
  }

  private buildEnvironment() {
    this.landmarks = [];
    if (this.mode === 'village' || this.mode === 'rainy') {
      this.buildVillageGaon();
    } else if (this.mode === 'mela') {
      this.buildIndianMela();
    } else {
      this.buildCityStreets();
    }
  }

  private buildIndianMela() {
    this.landmarks = [
      { id: 'ferris', name: 'Bada Jhula', hindiName: 'बड़ा झूला', x: -46, z: -42, icon: '🎡', description: 'Giant spinning Ferris Wheel!' },
      { id: 'carousel', name: 'Chakri Carousel', hindiName: 'चक्री झूला', x: 46, z: -42, icon: '🎠', description: 'Colorful horses & festive canopy!' },
      { id: 'pirate', name: 'Naav Jhula', hindiName: 'नाव झूला', x: -48, z: 44, icon: '⛵', description: 'High swinging Colombus Naav!' },
      { id: 'maut', name: 'Maut Ka Kuan', hindiName: 'मौत का कुआं', x: 46, z: 44, icon: '🏍️', description: '3D stunt bike riding on the wall!' },
      { id: 'mithai', name: 'Mithai Bazaar', hindiName: 'मिठाई बाज़ार', x: 0, z: -26, icon: '🥨', description: 'Jalebi, Gulab Jamun, Rasgulla, Barfi!' },
      { id: 'activities', name: 'Khel Tamasha', hindiName: 'खेल तमाशा', x: 0, z: 32, icon: '🎈', description: 'Balloon Shoot, Ring Toss & Magic Show!' },
      { id: 'jalebi', name: 'Jalebi Corner', hindiName: 'जलेबी कॉर्नर', x: -18, z: -28, icon: '🟠', description: 'Garama garam desi jalebi!' },
      { id: 'gulab', name: 'Gulab Jamun', hindiName: 'गुलाब जामुन', x: 18, z: -28, icon: '🍯', description: 'Meethe garam gulab jamun!' },
      { id: 'rasgulla', name: 'Rasgulla Gate', hindiName: 'रसगुल्ला गेट', x: -18, z: -56, icon: '🍡', description: 'Spongy rasgulla & barfi lane' },
      { id: 'chaat', name: 'Chaat Gali', hindiName: 'चाट गली', x: -78, z: -16, icon: '🌶️', description: 'Tikhi pani puri & aloo tikki' },
      { id: 'kulfi', name: 'Kulfi Point', hindiName: 'कुल्फी पॉइंट', x: 78, z: -16, icon: '🍦', description: 'Matka malai kulfi adda' },
      { id: 'balloon_booth', name: 'Balloon Shoot', hindiName: 'गुब्बारा शूट', x: -18, z: 32, icon: '🎯', description: 'Gubbare phodo aur score kamao!' },
      { id: 'ring_toss', name: 'Ring Toss', hindiName: 'रिंग टॉस', x: 18, z: 32, icon: '⭕', description: 'Kismat aazmao mela stall' },
      { id: 'magic_show', name: 'Magic Show', hindiName: 'जादू का खेल', x: 0, z: 68, icon: '🎩', description: 'Asli desi jaadugar show!' },
    ];

    // Mela Plaza Cross Roads + Central Circular Chowk
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x581c87, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });

    const pNS = new THREE.Mesh(new THREE.PlaneGeometry(16, MAP_BOUND * 2 - 8), plazaMat);
    pNS.rotation.x = -Math.PI / 2; pNS.position.y = 0.02; this.scene.add(pNS);
    const pEW = new THREE.Mesh(new THREE.PlaneGeometry(MAP_BOUND * 2 - 8, 16), plazaMat);
    pEW.rotation.x = -Math.PI / 2; pEW.position.y = 0.03; this.scene.add(pEW);

    const centerRing = new THREE.Mesh(new THREE.RingGeometry(13, 15.5, 32), trimMat);
    centerRing.rotation.x = -Math.PI / 2; centerRing.position.y = 0.04; this.scene.add(centerRing);

    // 4 Festive Entrance Arches
    [
      { x: 0, z: -20, r: 0 },
      { x: 0, z: 20, r: 0 },
      { x: -22, z: 0, r: Math.PI / 2 },
      { x: 22, z: 0, r: Math.PI / 2 },
    ].forEach((a) => {
      const arch = createMelaArch();
      arch.position.set(a.x, 0, a.z);
      arch.rotation.y = a.r;
      this.scene.add(arch);
    });

    // 1. Giant Ferris Wheel (Bada Jhula)
    const ferris = createFerrisWheel();
    ferris.group.position.set(-46, 0, -42);
    ferris.group.rotation.y = Math.PI / 5;
    this.scene.add(ferris.group);
    this.registerObstacle('house', -46, 0, -42, 4.8, 0, 22);
    this.melaFerris = { wheelGroup: ferris.wheelGroup, gondolas: ferris.gondolas };

    // 2. Merry-Go-Round (Chakri Carousel)
    const carousel = createMerryGoRound();
    carousel.group.position.set(46, 0, -42);
    this.scene.add(carousel.group);
    this.registerObstacle('house', 46, 0, -42, 4.6, 0, 10);
    this.melaCarousel = { rotorGroup: carousel.rotorGroup, horses: carousel.horses };

    // 3. Colombus / Naav Jhula (Pirate Swing)
    const pirate = createPirateSwing();
    pirate.group.position.set(-48, 0, 44);
    pirate.group.rotation.y = -Math.PI / 6;
    this.scene.add(pirate.group);
    this.registerObstacle('house', -48, 0, 44, 4.6, 0, 14);
    this.melaPirate = { swingPivot: pirate.swingPivot };

    // 4. Maut Ka Kuan + 3D Stunt Bike!
    const maut = createMautKaKuan();
    maut.group.position.set(46, 0, 44);
    this.scene.add(maut.group);
    this.registerObstacle('house', 46, 0, 44, 5.2, 0, 10);
    this.melaMaut = { bikePivot: maut.bikePivot };

    // 5. 6 Authentic Mithai Stalls
    const mithaiDefs = [
      { label: 'JALEBI', x: -18, z: -28, r: 0.35, c: 0xf97316 },
      { label: 'GULAB JAMUN', x: 18, z: -28, r: -0.35, c: 0xdb2777 },
      { label: 'RASGULLA', x: -18, z: -56, r: 0.2, c: 0x0284c7 },
      { label: 'BARFI', x: 18, z: -56, r: -0.2, c: 0xeab308 },
      { label: 'CHAAT', x: -78, z: -16, r: Math.PI / 2, c: 0x16a34a },
      { label: 'KULFI', x: 78, z: -16, r: -Math.PI / 2, c: 0x9333ea },
    ];
    mithaiDefs.forEach((st) => {
      const stall = createMithaiStall(st.label, st.c);
      stall.position.set(st.x, 0, st.z);
      stall.rotation.y = st.r;
      this.scene.add(stall);
      this.registerObstacle('house', st.x, 0, st.z, 2.8, 0, 5.2);
    });

    // 6. 3 Activity Booths (Balloon Shoot, Ring Toss, Magic Show)
    const activityDefs: Array<{ label: string; kind: 'balloon' | 'ring' | 'magic'; x: number; z: number; r: number }> = [
      { label: 'BALLOON SHOOT', kind: 'balloon', x: -18, z: 32, r: Math.PI - 0.3 },
      { label: 'RING TOSS', kind: 'ring', x: 18, z: 32, r: Math.PI + 0.3 },
      { label: 'MAGIC SHOW', kind: 'magic', x: 0, z: 68, r: Math.PI },
    ];
    activityDefs.forEach((ab) => {
      const booth = createMelaActivityBooth(ab.label, ab.kind);
      booth.position.set(ab.x, 0, ab.z);
      booth.rotation.y = ab.r;
      this.scene.add(booth);
      this.registerObstacle('house', ab.x, 0, ab.z, 3.0, 0, 5.8);
    });

    // 7. Floating Poppable 3D Balloons across Mela Sky!
    const balloonColors = [0xff006e, 0xfacc15, 0x38bdf8, 0x4ade80, 0xf97316, 0xa855f7];
    for (let i = 0; i < 32; i++) {
      const colorHex = balloonColors[i % balloonColors.length];
      const b = createFloatingBalloon(colorHex);
      const bx = (Math.random() - 0.5) * 170;
      const bz = (Math.random() - 0.5) * 170;
      // Keep many balloons near glider & throw arc height so players can easily pop them!
      const baseY = i < 18 ? 4.2 + Math.random() * 6.5 : 8.5 + Math.random() * 7.5;
      b.position.set(bx, baseY, bz);
      this.scene.add(b);
      this.melaBalloons.push({
        mesh: b,
        baseX: bx,
        baseY,
        baseZ: bz,
        phase: Math.random() * Math.PI * 2,
        speed: 1.0 + Math.random() * 0.9,
        colorHex,
        active: true,
        respawnTimer: 0,
      });
    }

    // Lit Festive Street Lamps & Transformers
    for (let pos = -85; pos <= 85; pos += 42) {
      [
        { x: -10, z: pos, rot: 0 },
        { x: 10, z: pos + 14, rot: Math.PI },
      ].forEach((lp) => {
        const lamp = createStreetLamp(true);
        lamp.position.set(lp.x, 0, lp.z);
        lamp.rotation.y = lp.rot;
        this.scene.add(lamp);
        const bulb = lamp.getObjectByName('lampBulb') as THREE.Mesh | undefined;
        if (bulb && bulb.material instanceof THREE.MeshStandardMaterial) {
          this.streetLampBulbs.push(bulb.material);
        }
      });
    }
    [{ x: 24, z: 24 }, { x: -24, z: -24 }].forEach((ts) => {
      const pole = createTransformerPole();
      pole.position.set(ts.x, 0, ts.z);
      this.scene.add(pole);
      this.transformerPositions.push(new THREE.Vector3(ts.x, 5.2, ts.z));
    });
  }

  private buildCityStreets() {
    this.landmarks = [
      { id: 'chai', name: 'Chai Chowk', hindiName: 'चाय चौक', x: 0, z: -15, icon: '☕', description: 'Garam cutting chai adda' },
      { id: 'gali', name: 'Gali No. 420', hindiName: 'गली नं. ४२०', x: -62, z: 48, icon: '🏙️', description: 'Bada mohalla & colorful makan' },
      { id: 'kirana', name: 'Gupta Kirana', hindiName: 'गुप्ता किराना', x: 64, z: -58, icon: '🏪', description: 'Ration & namkeen bazaar' },
      { id: 'sharma', name: 'Sharma Colony', hindiName: 'शर्मा कॉलोनी', x: -68, z: -64, icon: '🏠', description: 'Fastest mob aunty area!' },
      { id: 'mod', name: 'Andhera Mod', hindiName: 'अंधेरा मोड़', x: 66, z: 62, icon: '⚡', description: 'Transformer short circuit hub' },
      { id: 'park', name: 'Central Chauraha', hindiName: 'सेंट्रल चौराहा', x: 0, z: 68, icon: '🌳', description: 'Evening street hub' },
      { id: 'verma', name: 'Verma Bakery', hindiName: 'वर्मा बेकरी', x: -94, z: -32, icon: '🥐', description: 'Patties, cream roll & chai!' },
      { id: 'metro', name: 'Metro Gate', hindiName: 'मेट्रो गेट', x: 0, z: -88, icon: '🚇', description: 'Rush hour bheed point' },
      { id: 'samosa', name: 'Samosa Adda', hindiName: 'समोसा अड्डा', x: 34, z: -14, icon: '🥟', description: 'Tez mirchi chutney corner' },
      { id: 'coaching', name: 'Coaching Lane', hindiName: 'कोचिंग लेन', x: -34, z: 32, icon: '📚', description: 'Cycle & scooty jam zone' },
      { id: 'rickshaw', name: 'Rickshaw Stand', hindiName: 'रिक्शा स्टैंड', x: 64, z: 12, icon: '🛺', description: 'Po-po horn wala chowk!' },
      { id: 'substation', name: 'Substation Chowk', hindiName: 'सबस्टेशन चौक', x: 92, z: -34, icon: '🔌', description: 'Bijli cut ka asali adda' },
      { id: 'panipuri', name: 'Panipuri Corner', hindiName: 'पानीपुरी कॉर्नर', x: -64, z: 0, icon: '🥣', description: 'Extra sukhi papdi ki jung' },
      { id: 'rooftop', name: 'Rooftop Bazaar', hindiName: 'रूफटॉप बाज़ार', x: 32, z: 86, icon: '🛍️', description: 'Late night shopping gali' },
    ];

    const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.5 });

    const addRoad = (w: number, d: number, x: number, z: number, vertical: boolean) => {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(x, 0.02, z);
      road.receiveShadow = true;
      this.scene.add(road);

      const stripeCount = Math.floor((vertical ? d : w) / 16);
      for (let i = 0; i < stripeCount; i++) {
        const offset = -((vertical ? d : w) / 2) + 8 + i * 16;
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? 0.45 : 4.5, vertical ? 4.5 : 0.45), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(vertical ? x : x + offset, 0.03, vertical ? z + offset : z);
        this.scene.add(stripe);
      }
    };

    addRoad(14, MAP_BOUND * 2 - 4, 0, 0, true);
    addRoad(MAP_BOUND * 2 - 4, 14, 0, 0, false);
    addRoad(10, MAP_BOUND * 2 - 4, -64, 0, true);
    addRoad(10, MAP_BOUND * 2 - 4, 64, 0, true);
    addRoad(MAP_BOUND * 2 - 4, 10, 0, -64, false);
    addRoad(MAP_BOUND * 2 - 4, 10, 0, 64, false);

    const colors = [0xfbcfe8, 0xfde047, 0xa7f3d0, 0xbae6fd, 0xfed7aa, 0xe2e8f0, 0xfca5a5, 0xc4b5fd];
    const blockCoords = [-92, -34, 34, 92];
    blockCoords.forEach((bx) => {
      blockCoords.forEach((bz) => {
        for (let k = 0; k < 2; k++) {
          const ox = bx + (k === 0 ? -9 : 9);
          const oz = bz + (Math.random() - 0.5) * 10;
          const col = colors[Math.floor(Math.random() * colors.length)];
          const h = 6 + Math.floor(Math.random() * 4) * 2;
          const house = createMohallaHouse(col, h);
          house.position.set(ox, 0, oz);
          house.rotation.y = bx > 0 ? Math.PI : 0;
          this.scene.add(house);
          this.registerObstacle('house', ox, 0, oz, 3.6, 0, h + 1.8);
        }
      });
    });

    [{ x: -11, z: -15 }, { x: 54, z: -54 }, { x: -54, z: 54 }].forEach((spot) => {
      const tapri = createChaiTapri();
      tapri.position.set(spot.x, 0, spot.z);
      this.scene.add(tapri);
      this.registerObstacle('house', spot.x, 0, spot.z, 1.8, 0, 3.2);
    });

    // City avenue trees for obstacle dodging
    [
      { x: -16, z: 42 }, { x: 16, z: -42 }, { x: -46, z: -16 },
      { x: 46, z: 16 }, { x: -82, z: 16 }, { x: 82, z: -16 },
    ].forEach((tr) => {
      const tree = createCartoonBanyanTree(0.95);
      tree.position.set(tr.x, 0, tr.z);
      this.scene.add(tree);
      this.registerObstacle('tree', tr.x, 0, tr.z, 3.1, 0, 10.5);
    });

    const isLit = this.mode === 'night' || this.mode === 'mela';
    for (let pos = -90; pos <= 90; pos += 36) {
      [
        { x: -9, z: pos, rot: 0 },
        { x: 9, z: pos + 14, rot: Math.PI },
        { x: pos, z: -9, rot: -Math.PI / 2 },
      ].forEach((lp) => {
        const lamp = createStreetLamp(isLit);
        lamp.position.set(lp.x, 0, lp.z);
        lamp.rotation.y = lp.rot;
        this.scene.add(lamp);
        const bulb = lamp.getObjectByName('lampBulb') as THREE.Mesh | undefined;
        if (bulb && bulb.material instanceof THREE.MeshStandardMaterial) {
          this.streetLampBulbs.push(bulb.material);
        }
      });
    }

    [{ x: 14, z: 14 }, { x: 66, z: 52 }, { x: -56, z: -56 }].forEach((ts) => {
      const pole = createTransformerPole();
      pole.position.set(ts.x, 0, ts.z);
      this.scene.add(pole);
      this.transformerPositions.push(new THREE.Vector3(ts.x, 5.2, ts.z));
    });
  }

  private buildVillageGaon() {
    this.landmarks = [
      { id: 'mandir', name: 'Gaon Mandir', hindiName: 'गाँव मंदिर', x: 0, z: -48, icon: '🛕', description: 'Shikhar mandir & ghanti' },
      { id: 'banyan', name: 'Bargad Adda', hindiName: 'बरगद चौपाल', x: 0, z: 32, icon: '🌳', description: 'Panchayat Chowk ambush!' },
      { id: 'handpump', name: 'Desi Handpump', hindiName: 'हैंडपंप', x: -52, z: -18, icon: '🚰', description: 'Thanda paani & baatein' },
      { id: 'kuaan', name: 'Purana Kuaan', hindiName: 'कुआं', x: 56, z: -22, icon: '🧱', description: 'Pathar ka kuaan' },
      { id: 'bailgadi', name: 'Bail-Gadi Stop', hindiName: 'बैल-गाड़ी', x: 58, z: 54, icon: '🐂', description: 'Sunhere bhoose ke dher' },
      { id: 'panchayat', name: 'Panchayat Ghar', hindiName: 'पंचायत घर', x: -64, z: 58, icon: '🏛️', description: 'Mukhiya ji ki baithak' },
      { id: 'sarson_nw', name: 'Sarson Khet W', hindiName: 'सरसों खेत पश्चिम', x: -84, z: -78, icon: '🌼', description: 'Peela sarson khet!' },
      { id: 'sarson_ne', name: 'Sarson Khet E', hindiName: 'सरसों खेत पूर्व', x: 84, z: -76, icon: '🌻', description: 'Gaon ka mast khet' },
      { id: 'chaupal', name: 'Chaupal Chabutara', hindiName: 'चौपाल चबूतरा', x: -24, z: -32, icon: '🪘', description: 'Shaam ki dholak baithak' },
      { id: 'talab', name: 'Pakka Talab', hindiName: 'पक्का तालाब', x: 84, z: 18, icon: '💧', description: 'Thandi hawa aur gaon ghat' },
      { id: 'bazaar', name: 'Chhota Bazaar', hindiName: 'छोटा बाज़ार', x: -30, z: 68, icon: '🧺', description: 'Haat bazaar & sabzi mandi' },
      { id: 'pashu', name: 'Pashu Haat', hindiName: 'पशु हाट', x: 34, z: 68, icon: '🐐', description: 'Bakra aur gaay ki toli' },
      { id: 'pipal', name: 'Pipal Mor', hindiName: 'पीपल मोड़', x: -82, z: -22, icon: '🍃', description: 'Gaon ka purana mod' },
    ];

    [
      { w: 48, d: 44, x: -84, z: -80 },
      { w: 50, d: 42, x: 84, z: -78 },
      { w: 46, d: 46, x: 86, z: 82 },
      { w: 48, d: 44, x: -86, z: 82 },
    ].forEach((f) => {
      const p = createSarsonPatch(f.w, f.d);
      p.position.set(f.x, 0.02, f.z);
      this.scene.add(p);
    });

    const pathMat = new THREE.MeshStandardMaterial({ map: getCartoonDirtTexture(), roughness: 0.9 });
    const pNS = new THREE.Mesh(new THREE.PlaneGeometry(11, MAP_BOUND * 2 - 8), pathMat);
    pNS.rotation.x = -Math.PI / 2; pNS.position.y = 0.03; this.scene.add(pNS);
    const pEW = new THREE.Mesh(new THREE.PlaneGeometry(MAP_BOUND * 2 - 8, 10), pathMat);
    pEW.rotation.x = -Math.PI / 2; pEW.position.set(0, 0.04, -4); this.scene.add(pEW);

    const mandir = createCartoonTemple(); mandir.position.set(0, 0, -48); this.scene.add(mandir);
    this.registerObstacle('house', 0, 0, -48, 4.0, 0, 12);
    const banyan = createCartoonBanyanTree(1.4); banyan.position.set(0, 0, 32); this.scene.add(banyan);
    this.registerObstacle('tree', 0, 0, 32, 4.4, 0, 14.5);
    const hp = createDesiHandpump(); hp.position.set(-52, 0, -18); this.scene.add(hp);
    const well = createCartoonWell(); well.position.set(56, 0, -22); this.scene.add(well);
    this.registerObstacle('house', 56, 0, -22, 2.2, 0, 4.2);
    const cart = createCartoonBullockCart(); cart.position.set(58, 0, 54); cart.rotation.y = -0.3; this.scene.add(cart);

    [
      { x: -24, z: -32, r: 0.2, c: 0xd97706 }, { x: 24, z: -34, r: -0.4, c: 0xf59e0b },
      { x: -58, z: -42, r: 0.5, c: 0xd97706 }, { x: 64, z: -42, r: -0.5, c: 0xb45309 },
      { x: -82, z: -22, r: 0.2, c: 0xf59e0b }, { x: 84, z: -18, r: -0.6, c: 0xd97706 },
      { x: -64, z: 58, r: 0.1, c: 0xf59e0b }, { x: -32, z: 68, r: 0.7, c: 0xd97706 },
      { x: 34, z: 68, r: -0.3, c: 0xd97706 }, { x: 76, z: 32, r: -0.8, c: 0xb45309 },
      { x: 28, z: -78, r: -0.2, c: 0xd97706 }, { x: -30, z: -84, r: 0.6, c: 0xf59e0b },
    ].forEach((h) => {
      const hut = createVillageHut(h.c);
      hut.position.set(h.x, 0, h.z);
      hut.rotation.y = h.r;
      this.scene.add(hut);
      this.registerObstacle('house', h.x, 0, h.z, 3.2, 0, 6.2);
    });

    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 28 + (i % 4) * 24;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      const sc = 0.85 + Math.random() * 0.35;
      const tree = createCartoonBanyanTree(sc);
      tree.position.set(tx, 0, tz);
      this.scene.add(tree);
      this.registerObstacle('tree', tx, 0, tz, 3.2 * sc, 0, 10.5 * sc);
    }
  }

  private buildBlueZoneMeshes() {
    const wallGeo = new THREE.CylinderGeometry(1, 1, 58, 64, 1, true);
    const wallMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.blueZoneWallMesh = new THREE.Mesh(wallGeo, wallMat);
    this.blueZoneWallMesh.position.set(this.blueCenterX, 29, this.blueCenterZ);
    this.blueZoneWallMesh.scale.set(this.blueRadius, 1, this.blueRadius);
    this.scene.add(this.blueZoneWallMesh);

    const blueRingGeo = new THREE.RingGeometry(0.985, 1.0, 64);
    const blueRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.blueZoneRingMesh = new THREE.Mesh(blueRingGeo, blueRingMat);
    this.blueZoneRingMesh.rotation.x = -Math.PI / 2;
    this.blueZoneRingMesh.position.set(this.blueCenterX, 0.16, this.blueCenterZ);
    this.blueZoneRingMesh.scale.set(this.blueRadius, this.blueRadius, 1);
    this.scene.add(this.blueZoneRingMesh);

    const safeRingGeo = new THREE.RingGeometry(0.988, 1.0, 64);
    const safeRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
    });
    this.safeZoneRingMesh = new THREE.Mesh(safeRingGeo, safeRingMat);
    this.safeZoneRingMesh.rotation.x = -Math.PI / 2;
    this.safeZoneRingMesh.position.set(this.safeCenterX, 0.19, this.safeCenterZ);
    this.safeZoneRingMesh.scale.set(this.safeRadius, this.safeRadius, 1);
    this.scene.add(this.safeZoneRingMesh);
  }

  private spawnSkyCloudsAndBirds() {
    const isStormy = this.mode === 'rainy' || this.mode === 'night';
    const cloudSpots = this.generateStratifiedPositions(14, 22);
    cloudSpots.forEach((p, i) => {
      let cx = p.x;
      let cz = p.z;
      if (Math.hypot(cx, cz - 10) < 20) cx += cx >= 0 ? 22 : -22;
      const cy = 8.4 + (i % 4) * 1.4;
      const cloud = createSkyCloud(isStormy);
      cloud.position.set(cx, cy, cz);
      this.scene.add(cloud);
      const obs = this.registerObstacle('cloud', cx, cy, cz, 2.35, cy - 1.5, cy + 1.5, cloud);
      obs.vx = (Math.random() > 0.5 ? 1 : -1) * (1.1 + Math.random() * 1.4);
      obs.vz = (Math.random() - 0.5) * 1.2;
      obs.baseY = cy;
      obs.phase = Math.random() * Math.PI * 2;
    });

    const birdCount = this.isDailyMode && this.dailyModifier.id === 'aandhi_toofan' ? 22 : 16;
    const birdSpots = this.generateStratifiedPositions(birdCount, 18);
    birdSpots.forEach((p, i) => {
      let bx = p.x;
      let bz = p.z;
      if (Math.hypot(bx, bz - 10) < 18) bz -= 20;
      const by = 6.8 + (i % 5) * 1.55;
      const bird = createFlyingBird();
      const ang = Math.random() * Math.PI * 2;
      const spd = 7.5 + Math.random() * 4.5;
      const vx = Math.sin(ang) * spd;
      const vz = Math.cos(ang) * spd;
      bird.position.set(bx, by, bz);
      bird.rotation.y = Math.atan2(vx, vz);
      this.scene.add(bird);
      const obs = this.registerObstacle('bird', bx, by, bz, 1.45, by - 1.35, by + 1.35, bird);
      obs.vx = vx;
      obs.vz = vz;
      obs.baseY = by;
      obs.phase = Math.random() * Math.PI * 2;
    });
  }

  private initPlayer() {
    this.playerGroup = createPlayerGlider();
    this.playerPos.set(0, 8.5, 10);
    this.playerGroup.position.copy(this.playerPos);
    this.scene.add(this.playerGroup);
  }

  private generateStratifiedPositions(count: number, minSpread = 12): Array<{ x: number; z: number }> {
    const positions: Array<{ x: number; z: number }> = [];
    const safeBound = MAP_BOUND - 14;
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const cellW = (safeBound * 2) / cols;
    const cellH = (safeBound * 2) / rows;
    const indices = Array.from({ length: cols * rows }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = indices[i]; indices[i] = indices[j]; indices[j] = tmp;
    }
    for (let k = 0; k < count; k++) {
      const slot = indices[k];
      const cx = slot % cols;
      const cz = Math.floor(slot / cols);
      let x = -safeBound + cx * cellW + (0.18 + Math.random() * 0.64) * cellW;
      let z = -safeBound + cz * cellH + (0.18 + Math.random() * 0.64) * cellH;
      if (Math.hypot(x, z - 10) < minSpread * 0.5) x += x >= 0 ? minSpread * 0.6 : -minSpread * 0.6;
      positions.push({ x, z });
    }
    return positions;
  }

  // -------------------------------------------------------------
  // 220+ LIVE 3D Animated Humans via InstancedMesh + Autos + Bakras + Cows!
  // -------------------------------------------------------------
  private spawnInstancedCrowdAndEntities() {
    this.npcs = [];
    this.crowdHumans = [];
    this.npcMeshes.clear();

    const humanCount = this.levelConfig.crowdCount; // 220 (or 240 in Level 5 Maha Mela!)
    const spots = this.generateStratifiedPositions(humanCount, 10);

    // 7 ultra-fast InstancedMesh layers for 220+ animated 3D people!
    const bodyGeo = new THREE.CylinderGeometry(0.32, 0.44, 1.05, 8);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    this.instBody = new THREE.InstancedMesh(bodyGeo, bodyMat, humanCount);

    const headGeo = new THREE.SphereGeometry(0.28, 8, 8);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
    this.instHead = new THREE.InstancedMesh(headGeo, headMat, humanCount);

    const limbGeo = new THREE.BoxGeometry(0.16, 0.58, 0.16);
    const armMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    this.instArmL = new THREE.InstancedMesh(limbGeo, armMat, humanCount);
    this.instArmR = new THREE.InstancedMesh(limbGeo, armMat, humanCount);

    const legGeo = new THREE.BoxGeometry(0.18, 0.6, 0.18);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    this.instLegL = new THREE.InstancedMesh(legGeo, legMat, humanCount);
    this.instLegR = new THREE.InstancedMesh(legGeo, legMat, humanCount);

    const weapGeo = new THREE.BoxGeometry(0.12, 0.95, 0.12);
    const weapMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.55 });
    this.instWeapon = new THREE.InstancedMesh(weapGeo, weapMat, humanCount);

    [this.instBody, this.instHead, this.instArmL, this.instArmR, this.instLegL, this.instLegR, this.instWeapon].forEach((m) => {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      this.scene.add(m);
    });

    const weapons: Array<'chappal' | 'laathi' | 'jhaadu'> = ['chappal', 'laathi', 'jhaadu'];
    const vipCount = this.isDailyMode && this.dailyModifier.id === 'vip_baraat' ? 8 : 4;
    const speedFactor = this.isDailyMode && this.dailyModifier.id === 'mirchi_turbo' ? 1.35 : 1.0;

    for (let i = 0; i < humanCount; i++) {
      const pos = spots[i];
      const isVip = i < vipCount;
      const gender: 'male' | 'female' = i % 3 === 0 ? 'female' : 'male';
      const isFemale = gender === 'female';
      const kurtaHex = isVip ? 0xf59e0b : KURTA_COLORS[i % KURTA_COLORS.length];
      const skinHex = SKIN_COLORS[i % SKIN_COLORS.length];
      const wKind = weapons[i % weapons.length];

      const entity: NPCEntity = {
        id: `crowd-${i}`,
        type: isFemale ? 'aunty' : 'uncle',
        name: isVip ? `👑 VIP ${isFemale ? 'Aunty' : 'Uncle'} #${i + 1}` : isFemale ? `Aunty #${i + 1}` : `Bhaiya #${i + 1}`,
        gender,
        isVip,
        instIndex: i,
        kurtaColorHex: kurtaHex,
        skinColorHex: skinHex,
        weaponKind: wKind,
        attackAngleOffset: (i / humanCount) * Math.PI * 2,
        x: pos.x,
        y: 0,
        z: pos.z,
        vx: 0,
        vz: 0,
        rotY: Math.random() * Math.PI * 2,
        targetRotY: Math.random() * Math.PI * 2,
        hp: isVip ? 150 : 90,
        maxHp: isVip ? 150 : 90,
        scoreValue: isVip ? 450 : 120,
        speed: (isVip ? 2.8 : 2.0 + Math.random() * 1.1) * speedFactor,
        isAngry: false,
        angryTimer: 0,
        dialogue: '',
        dialogueTimer: 0,
        walkCycle: Math.random() * Math.PI * 2,
        isHit: false,
        hitTimer: 0,
      };

      this.crowdHumans.push(entity);
      this.npcs.push(entity);

      // Set vibrant per-instance colors
      _colorTmp.setHex(kurtaHex);
      this.instBody.setColorAt(i, _colorTmp);
      this.instArmL.setColorAt(i, _colorTmp);
      this.instArmR.setColorAt(i, _colorTmp);

      _colorTmp.setHex(skinHex);
      this.instHead.setColorAt(i, _colorTmp);

      _colorTmp.setHex(wKind === 'chappal' ? 0x38bdf8 : wKind === 'jhaadu' ? 0xfbbf24 : 0x78350f);
      this.instWeapon.setColorAt(i, _colorTmp);

      // Add glowing VIP halo mesh only on the 4 golden VIP targets
      if (isVip) {
        const halo = createVipHalo();
        halo.position.set(pos.x, 0, pos.z);
        this.scene.add(halo);
        this.npcMeshes.set(entity.id, halo);
      }
    }

    if (this.instBody.instanceColor) this.instBody.instanceColor.needsUpdate = true;
    if (this.instArmL.instanceColor) this.instArmL.instanceColor.needsUpdate = true;
    if (this.instArmR.instanceColor) this.instArmR.instanceColor.needsUpdate = true;
    if (this.instHead.instanceColor) this.instHead.instanceColor.needsUpdate = true;
    if (this.instWeapon.instanceColor) this.instWeapon.instanceColor.needsUpdate = true;

    // Add real 3D Auto-Rickshaws, Bakras, Cows & Street Dogs across the map
    const extraDefs: Array<{ type: NPCEntity['type']; name: string }> = [
      ...Array.from({ length: 8 }, (_, i) => ({ type: 'auto' as const, name: `Auto #${i + 1}` })),
      ...Array.from({ length: 12 }, (_, i) => ({ type: 'bakra' as const, name: `Bakra #${i + 1}` })),
      ...Array.from({ length: 8 }, (_, i) => ({ type: 'cow' as const, name: `Gauri Gai #${i + 1}` })),
      ...Array.from({ length: 8 }, (_, i) => ({ type: 'tommy' as const, name: `Tommy #${i + 1}` })),
    ];
    const extraSpots = this.generateStratifiedPositions(extraDefs.length, 16);

    extraDefs.forEach((def, idx) => {
      const p = extraSpots[idx];
      let mesh: THREE.Group;
      let scoreVal = 120;
      if (def.type === 'auto') { mesh = createAutoRickshaw(); scoreVal = 220; }
      else if (def.type === 'bakra') { mesh = createCartoonGoat(); scoreVal = 140; }
      else if (def.type === 'cow') { mesh = createDesiCow(); scoreVal = 90; }
      else { mesh = createStreetDog(); scoreVal = 100; }

      mesh.position.set(p.x, 0, p.z);
      this.scene.add(mesh);

      const id = `sp-${idx}-${def.type}`;
      this.npcMeshes.set(id, mesh);
      this.npcs.push({
        id,
        type: def.type,
        name: def.name,
        gender: def.type === 'auto' || def.type === 'tommy' ? 'male' : 'female',
        x: p.x, y: 0, z: p.z, vx: 0, vz: 0,
        rotY: Math.random() * Math.PI * 2,
        targetRotY: Math.random() * Math.PI * 2,
        hp: def.type === 'auto' ? 240 : 120,
        maxHp: def.type === 'auto' ? 240 : 120,
        scoreValue: scoreVal,
        speed: def.type === 'auto' ? 7.5 : def.type === 'tommy' ? 4.8 : def.type === 'bakra' ? 3.2 : 1.5,
        isAngry: false,
        angryTimer: 0,
        dialogue: '',
        dialogueTimer: 0,
        walkCycle: Math.random() * Math.PI * 2,
        isHit: false,
        hitTimer: 0,
      });
    });

    this.stats.crowdCount = this.crowdHumans.length;
    this.syncCrowdMatrices();
  }

  private spawnLPGAndSamosas() {
    this.lpgCylinders = [];
    this.lpgMeshes.clear();
    this.goldenSamosas = [];
    this.samosaMeshes.clear();

    const lpgCount = this.isDailyMode && this.dailyModifier.id === 'cylinder_fiesta' ? 20 : 10;
    const lpgSpots = this.generateStratifiedPositions(lpgCount, 16);
    lpgSpots.forEach((p, i) => {
      const id = `lpg-${i}`;
      const mesh = createLPGCylinder();
      mesh.position.set(p.x, 0, p.z);
      this.scene.add(mesh);
      this.lpgCylinders.push({ id, x: p.x, y: 0, z: p.z, exploded: false, respawnTimer: 0 });
      this.lpgMeshes.set(id, mesh);
    });

    const samosaCount = this.isDailyMode && this.dailyModifier.id === 'vip_baraat' ? 22 : 18;
    const samosaSpots = this.generateStratifiedPositions(samosaCount, 13);
    samosaSpots.forEach((p, i) => {
      const id = `sam-${i}`;
      const mesh = createGoldenSamosa();
      const sy = 7.2 + (i % 3) * 1.2;
      mesh.position.set(p.x, sy, p.z);
      this.scene.add(mesh);
      this.goldenSamosas.push({
        id, x: p.x, y: sy, z: p.z,
        bobOffset: Math.random() * Math.PI * 2,
        active: true,
        respawnTimer: 0,
        relocateTimer: 22 + (i % 5) * 3,
      });
      this.samosaMeshes.set(id, mesh);
    });
  }

  private spawnPowerUps() {
    this.powerUps = [];
    this.powerUpMeshes.clear();
    const spots = this.generateStratifiedPositions(16, 16);
    const unlockedTypes: PowerUpType[] = ['mega'];
    if (this.currentLevel >= 2) unlockedTypes.push('shield');
    if (this.currentLevel >= 3) unlockedTypes.push('rapid');
    if (this.currentLevel >= 4) unlockedTypes.push('storm');
    unlockedTypes.push('heal');

    spots.forEach((spot, i) => {
      // Every 3rd beacon features the current level's flagship power!
      const chosenType: PowerUpType =
        i % 3 === 0
          ? this.levelConfig.unlockedPower
          : unlockedTypes[i % unlockedTypes.length];
      const spec = POWERUP_SPECS.find((s) => s.type === chosenType) || POWERUP_SPECS[0];
      const id = `pu-${i}`;
      const entity: PowerUpEntity = {
        id,
        type: spec.type,
        label: spec.label,
        shortLabel: spec.shortLabel,
        icon: spec.icon,
        color: spec.color,
        duration: spec.duration,
        x: spot.x,
        y: 8.2 + (i % 2) * 1.4,
        z: spot.z,
        bobOffset: Math.random() * Math.PI * 2,
        respawnTimer: 0,
        active: true,
      };
      const mesh = createPowerUpMesh(spec.color);
      mesh.position.set(entity.x, entity.y, entity.z);
      this.scene.add(mesh);
      this.powerUps.push(entity);
      this.powerUpMeshes.set(id, mesh);
    });
  }

  // Update all 220+ InstancedMesh humans in one blazingly fast loop!
  private syncCrowdMatrices() {
    if (!this.instBody || !this.instHead || !this.instArmL || !this.instArmR || !this.instLegL || !this.instLegR || !this.instWeapon) {
      return;
    }

    for (let i = 0; i < this.crowdHumans.length; i++) {
      const n = this.crowdHumans[i];
      const swing = Math.sin(n.walkCycle) * (n.isAngry ? 0.85 : 0.42);
      const bobY = n.y + (Math.abs(Math.sin(n.walkCycle)) * (n.isAngry ? 0.16 : 0.05));
      const sinR = Math.sin(n.rotY);
      const cosR = Math.cos(n.rotY);

      // Torso
      _dummy.position.set(n.x, bobY + 1.05, n.z);
      _dummy.rotation.set(n.isAngry ? 0.14 : 0, n.rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instBody.setMatrixAt(i, _dummy.matrix);

      // Head
      _dummy.position.set(n.x, bobY + 1.85, n.z);
      _dummy.rotation.set(0, n.rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instHead.setMatrixAt(i, _dummy.matrix);

      // Left Arm (side offset using facing vector)
      _dummy.position.set(n.x - cosR * 0.46, bobY + 1.15, n.z + sinR * 0.46);
      _dummy.rotation.set(swing, n.rotY, 0.15);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instArmL.setMatrixAt(i, _dummy.matrix);

      // Right Arm (raises high when angry/mobbing!)
      const armRX = n.isAngry ? -2.2 + Math.sin(n.walkCycle * 1.6) * 0.7 : -swing;
      _dummy.position.set(n.x + cosR * 0.46, bobY + (n.isAngry ? 1.48 : 1.15), n.z - sinR * 0.46);
      _dummy.rotation.set(armRX, n.rotY, -0.15);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instArmR.setMatrixAt(i, _dummy.matrix);

      // Right-hand Weapon (chappal / laathi / jhaadu) visible & swinging when angry!
      if (n.isAngry) {
        _dummy.position.set(
          n.x + cosR * 0.5 + sinR * 0.35,
          bobY + 2.0 + Math.sin(n.walkCycle * 1.8) * 0.25,
          n.z - sinR * 0.5 + cosR * 0.35
        );
        _dummy.rotation.set(-0.6 + Math.sin(n.walkCycle * 2.0) * 0.8, n.rotY, 0.2);
        const wScale = n.weaponKind === 'chappal' ? 0.55 : 1.1;
        _dummy.scale.set(1, wScale, 1);
      } else {
        _dummy.position.set(0, -50, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
      }
      _dummy.updateMatrix();
      this.instWeapon.setMatrixAt(i, _dummy.matrix);

      // Left & Right Legs
      _dummy.position.set(n.x - cosR * 0.2, bobY + 0.32, n.z + sinR * 0.2);
      _dummy.rotation.set(-swing * 0.85, n.rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instLegL.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(n.x + cosR * 0.2, bobY + 0.32, n.z - sinR * 0.2);
      _dummy.rotation.set(swing * 0.85, n.rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instLegR.setMatrixAt(i, _dummy.matrix);

      // Keep VIP halo aligned
      if (n.isVip) {
        const halo = this.npcMeshes.get(n.id);
        if (halo) {
          halo.position.set(n.x, bobY, n.z);
          halo.rotation.y += 0.04;
        }
      }
    }

    this.instBody.instanceMatrix.needsUpdate = true;
    this.instHead.instanceMatrix.needsUpdate = true;
    this.instArmL.instanceMatrix.needsUpdate = true;
    this.instArmR.instanceMatrix.needsUpdate = true;
    this.instLegL.instanceMatrix.needsUpdate = true;
    this.instLegR.instanceMatrix.needsUpdate = true;
    this.instWeapon.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------
  // Inputs
  // -------------------------------------------------------------
  private setupInputs() {
    this.canvas.style.cursor = 'crosshair';

    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      soundManager.unlock();
      this.keys[e.code] = true;
      this.keys[e.key.toLowerCase()] = true;

      if (e.code === 'Space') {
        e.preventDefault();
        if (this.isBeaten) this.mashEscape();
        else this.isBoosting = true;
      }
      if (e.key === '1') this.selectWeapon('hawai');
      if (e.key === '2') this.selectWeapon('rocket');
      if (e.key === '3') this.selectWeapon('triple');
      if (e.code === 'KeyE') this.throwBomb();
      if (e.code === 'KeyV') this.toggleCamera();
      if (e.code === 'KeyJ' || e.code === 'KeyF') this.throwActiveChappal();
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      this.keys[e.key.toLowerCase()] = false;
      if (e.code === 'Space') this.isBoosting = false;
    });

    window.addEventListener('blur', () => {
      this.keys = {};
      this.touchMove = { x: 0, y: 0 };
      this.isBoosting = false;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      soundManager.unlock();
      if (e.button === 0) {
        if (this.isBeaten) this.mashEscape();
        else this.throwAtTarget(e.clientX, e.clientY);
      }
    });
  }

  public selectWeapon(w: WeaponType) {
    this.activeWeapon = w;
    this.onToast?.(`Weapon: ${w.toUpperCase()} CHAPPAL!`);
  }

  public toggleCamera() {
    if (this.cameraMode === 'third') this.cameraMode = 'top';
    else if (this.cameraMode === 'top') this.cameraMode = 'chappal';
    else this.cameraMode = 'third';
    this.onToast?.(`Camera: ${this.cameraMode.toUpperCase()}`);
  }

  // -------------------------------------------------------------
  // Tap-to-Throw Ballistics (with Mega Chappal & Rapid Fire support!)
  // -------------------------------------------------------------
  public throwAtTarget(clientX: number, clientY: number) {
    if (this.isBeaten || this.isLevelCleared) return;

    _mouseVec.x = (clientX / window.innerWidth) * 2 - 1;
    _mouseVec.y = -(clientY / window.innerHeight) * 2 + 1;

    this.raycaster.setFromCamera(_mouseVec, this.camera);
    if (!this.raycaster.ray.intersectPlane(_groundPlane, _targetVec)) {
      _targetVec.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 40);
      _targetVec.y = Math.max(0.2, _targetVec.y);
    }

    if (this.targetReticle) {
      this.targetReticle.position.set(_targetVec.x, 0.08, _targetVec.z);
      this.targetReticle.scale.set(1.3, 1.3, 1.3);
      this.targetReticle.visible = true;
      this.reticleTimer = 0.45;
    }

    soundManager.playThrow(this.activeWeapon);

    const rapidMult = this.rapidTimer > 0 ? 1.35 : 1.0;
    const megaMult = this.megaTimer > 0 ? 2.4 : 1.0;
    const throwId = this.throwIdCounter++;
    const projCount = this.activeWeapon === 'triple' ? 3 : 1;
    this.throwTrackers.set(throwId, {
      remaining: projCount,
      anyHit: false,
      isBomb: false,
      isAutoStorm: false,
      x: _targetVec.x,
      z: _targetVec.z,
    });

    if (this.activeWeapon === 'hawai') {
      this.launchProjectileToTarget('hawai', _targetVec, 42 * rapidMult, 48 * megaMult, 1.35 * (this.megaTimer > 0 ? 2.1 : 1), false, throwId);
    } else if (this.activeWeapon === 'rocket') {
      this.launchProjectileToTarget('rocket', _targetVec, 54 * rapidMult, 95 * megaMult, 1.5 * (this.megaTimer > 0 ? 2.0 : 1), false, throwId);
    } else {
      this.launchProjectileToTarget('triple', _targetVec, 42 * rapidMult, 48 * megaMult, 1.05 * (this.megaTimer > 0 ? 2.0 : 1), false, throwId);
      this.launchProjectileToTarget('triple', _targetVec.clone().add(new THREE.Vector3(-3.0, 0, 0)), 42 * rapidMult, 48 * megaMult, 1.05, false, throwId);
      this.launchProjectileToTarget('triple', _targetVec.clone().add(new THREE.Vector3(3.0, 0, 0)), 42 * rapidMult, 48 * megaMult, 1.05, false, throwId);
    }
  }

  public throwActiveChappal() {
    if (this.isBeaten || this.isLevelCleared) return;
    this.playerGroup.getWorldDirection(_forward);
    _forward.negate();
    _targetVec.copy(this.playerPos).addScaledVector(_forward, 26);
    _targetVec.y = 0.5;
    soundManager.playThrow(this.activeWeapon);
    const rapidMult = this.rapidTimer > 0 ? 1.35 : 1.0;
    const megaMult = this.megaTimer > 0 ? 2.4 : 1.0;
    const throwId = this.throwIdCounter++;
    this.throwTrackers.set(throwId, {
      remaining: 1,
      anyHit: false,
      isBomb: false,
      isAutoStorm: false,
      x: _targetVec.x,
      z: _targetVec.z,
    });
    this.launchProjectileToTarget(this.activeWeapon, _targetVec, 42 * rapidMult, 48 * megaMult, 1.3 * (this.megaTimer > 0 ? 2.1 : 1), false, throwId);
  }

  public throwBomb() {
    if (this.isBeaten || this.isLevelCleared || this.bombCooldown > 0) return;
    this.bombCooldown = 4.2;
    soundManager.playThrow('bomb');
    this.playerGroup.getWorldDirection(_forward);
    _forward.negate();
    _targetVec.copy(this.playerPos).addScaledVector(_forward, 24);
    _targetVec.y = 0.2;
    const throwId = this.throwIdCounter++;
    this.throwTrackers.set(throwId, {
      remaining: 1,
      anyHit: true,
      isBomb: true,
      isAutoStorm: false,
      x: _targetVec.x,
      z: _targetVec.z,
    });
    this.launchProjectileToTarget('bomb', _targetVec, 28, 220, 2.3, false, throwId);
    this.onToast?.('💣 MASALA BOMB LAUNCHED!', true);
  }

  private launchProjectileToTarget(
    type: WeaponType | 'bomb',
    target: THREE.Vector3,
    speed: number = 40,
    damage: number = 45,
    radius: number = 1.25,
    isAutoStorm: boolean = false,
    throwId?: number
  ) {
    const id = this.projectileIdCounter++;
    const dx = target.x - this.playerPos.x;
    const dz = target.z - this.playerPos.z;
    const dy = target.y - (this.playerPos.y + 0.2);
    const horizDist = Math.hypot(dx, dz);
    const flightTime = Math.max(0.22, Math.min(horizDist / speed, 1.75));
    const gravity = (this.isZeroGravity ? 3.5 : 9.8) * (type === 'rocket' ? 0.2 : 0.6);

    const proj: ChappalProjectile = {
      id, throwId, type,
      x: this.playerPos.x, y: this.playerPos.y + 0.2, z: this.playerPos.z,
      vx: dx / flightTime,
      vy: dy / flightTime + 0.5 * gravity * flightTime,
      vz: dz / flightTime,
      rotX: 0, rotY: this.playerRot.y, rotZ: 0,
      spinSpeed: type === 'rocket' ? 22 : 30,
      life: 0, maxLife: flightTime + 0.75,
      damage, radius, isPlayer: true, isAutoStorm, bounces: 0,
    };

    const mesh = createChappalMesh(type);
    if (this.megaTimer > 0 && type !== 'bomb') {
      mesh.scale.setScalar(2.15);
    }
    mesh.position.set(proj.x, proj.y, proj.z);
    this.scene.add(mesh);
    this.projMeshes.set(id, mesh);
    this.projectiles.push(proj);
  }

  // -------------------------------------------------------------
  // Mob Beatdown & Escape Mashing
  // -------------------------------------------------------------
  private triggerMobBeatdown(customAlert?: string) {
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.playerPos.y = 8.5;
      this.playerVel.y = 14;
      this.shakeIntensity = 0.4;
      soundManager.playEscape();
      this.spawnSparks(this.playerPos.x, 3, this.playerPos.z, '#38bdf8', 22);
      this.onToast?.('🛡️ STEEL KAVACH SHIELD NE KUTAI SE BACHA LIYA!', false);
      return;
    }

    this.isBeaten = true;
    this.escapeMeter = 6;
    this.beatTimer = 0;
    this.mobShoutTimer = 0.15;
    this.shakeIntensity = 0.65;

    let alerted = 0;
    const enabledHitMemes = MEME_DIALOGUES.filter(
      (m) => m.enabled !== false && Boolean(m.audioUrl) && (m.role === 'hit' || m.role === 'both')
    );
    this.npcs.forEach((npc) => {
      if (Math.hypot(npc.x - this.playerPos.x, npc.z - this.playerPos.z) < 88 || npc.isAngry) {
        npc.isAngry = true;
        npc.angryTimer = 18;
        if (alerted < 2 && enabledHitMemes.length > 0) {
          const m = enabledHitMemes[Math.floor(Math.random() * enabledHitMemes.length)];
          npc.dialogue = sanitizeDialogueText(m.text);
          npc.dialogueId = m.id;
          npc.dialogueTimer = 2.4;
        }
        alerted++;
      }
    });
    this.attackersCount = alerted;

    const isDark = this.mode === 'night' || this.isBlackout;
    soundManager.playDhol(true);
    soundManager.playCrowdCommotion();
    soundManager.playMemeSound(isDark ? 'dhoom' : 'uthaLe', { force: true });
    const beatPool = [1, 3, 45, 46, 61, 74];
    soundManager.playMemeDialogueById(beatPool[Math.floor(Math.random() * beatPool.length)], {
      force: false,
      cooldownMs: 1100,
    });

    this.onToast?.(
      customAlert || (isDark ? `🌑 ANDHERA KUTAI! ${alerted} LOG (-${this.levelConfig.kutaiDmg} HP)!` : `🚨 ${alerted} LOG MILKE PEET RAHE HAIN (-${this.levelConfig.kutaiDmg} HP)!`),
      true
    );
    this.onMobState?.(true, this.escapeMeter, this.attackersCount);
  }

  public mashEscape() {
    if (!this.isBeaten) return;
    // Crowd slows down the fly/escape tap button: more attackers = slower escape progress!
    const crowdScale = Math.max(0.28, 1 - Math.max(0, this.attackersCount - 4) * 0.032);
    const stepGain = Math.max(3.0, 10.0 * crowdScale);
    this.escapeMeter = Math.min(100, this.escapeMeter + stepGain);
    this.shakeIntensity = 0.22;
    soundManager.playDhol(false);
    this.spawnSparks(this.playerPos.x, this.playerPos.y + 1, this.playerPos.z, '#ffd166', 10);

    if (this.escapeMeter >= 100) {
      this.isBeaten = false;
      this.isSurpriseTumbling = false;
      this.escapeMeter = 0;
      this.attackersCount = 0;
      this.playerRot.z = 0;
      this.playerRot.x = 0;
      this.stats.mobEscapes++;
      const escPts = this.awardScore(350);
      this.shakeIntensity = 0.55;
      soundManager.playEscape();
      const escapePool = [56, 71, 9];
      soundManager.playMemeDialogueById(escapePool[Math.floor(Math.random() * escapePool.length)], { force: true });

      this.playerVel.y = 14;
      this.playerPos.y += 2.6;

      // Immediately scatter & calm the entire mob clump so players can't farm easy hits after flying up!
      const scatterBound = MAP_BOUND - 8;
      this.npcs.forEach((npc) => {
        const dx = npc.x - this.playerPos.x;
        const dz = npc.z - this.playerPos.z;
        const d = Math.hypot(dx, dz);
        npc.isAngry = false;
        npc.angryTimer = 0;
        npc.dialogue = '';
        npc.dialogueTimer = 0;
        npc.y = 0;
        npc.vy = 0;
        npc.vx = 0;
        npc.vz = 0;
        npc.targetRotY = Math.random() * Math.PI * 2;
        if (d < 34) {
          const ang = d > 0.1 ? Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.9 : Math.random() * Math.PI * 2;
          const dist = 30 + Math.random() * 44;
          npc.x = Math.max(-scatterBound, Math.min(scatterBound, this.playerPos.x + Math.cos(ang) * dist));
          npc.z = Math.max(-scatterBound, Math.min(scatterBound, this.playerPos.z + Math.sin(ang) * dist));
        }
      });

      this.spawnSparks(this.playerPos.x, this.playerPos.y, this.playerPos.z, '#06d6a0', 26);
      this.addFloatingText(`🚀 CHHU MANTAR! +${escPts}`, this.playerPos.x, this.playerPos.y + 2.5, this.playerPos.z, '#06d6a0');
      this.onToast?.('🚀 KUTAI SE BACH GAYE! Bheed bikhar gayi!', false);
      this.onMobState?.(false, 0, 0);
      this.onStatsChange?.(this.stats);
    } else {
      this.onMobState?.(true, this.escapeMeter, this.attackersCount);
    }
  }

  // -------------------------------------------------------------
  // Main 60 FPS Render Loop (5:00 Match, PUBG Blue Zone, Mela & Obstacles!)
  // -------------------------------------------------------------
  private tick() {
    if (this.isDestroyed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.isPlaying && !this.isLevelCleared) {
      this.stats.matchTimeLeft = Math.max(0, this.stats.matchTimeLeft - dt);
      this.timerSyncAccum += dt;
      if (this.timerSyncAccum >= 0.45) {
        this.timerSyncAccum = 0;
        this.onStatsChange?.({ ...this.stats });
      }
      if (this.stats.matchTimeLeft <= 0) {
        this.triggerTimeUp();
      }
    }

    this.updateObstaclesAndHazards(dt);
    this.updateBlueZone(dt);
    this.updatePlayer(dt);
    this.updateNPCs(dt);
    this.syncCrowdMatrices();
    this.updateMelaRides(dt);
    this.updatePowerUpsAndSamosas(dt);
    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.updateFloatingTexts(dt);
    this.updateUnexpectedJourneys(dt);
    this.updateWeatherAndFireworks(dt);
    this.updateCamera(dt);

    if (this.reticleTimer > 0) {
      this.reticleTimer -= dt;
      const s = 0.8 + this.reticleTimer * 1.4;
      this.targetReticle.scale.set(s, s, s);
      if (this.reticleTimer <= 0) this.targetReticle.visible = false;
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.animFrameId = requestAnimationFrame(this.tick);
  }

  private updateMelaRides(dt: number) {
    if (this.mode !== 'mela') return;
    this.melaRideClock += dt;

    if (this.melaFerris) {
      this.melaFerris.wheelGroup.rotation.z += dt * 0.45;
      const wz = this.melaFerris.wheelGroup.rotation.z;
      this.melaFerris.gondolas.forEach((g) => {
        g.rotation.z = -wz; // Keep hanging cabins upright!
      });
    }
    if (this.melaCarousel) {
      this.melaCarousel.rotorGroup.rotation.y += dt * 1.35;
      this.melaCarousel.horses.forEach((h, idx) => {
        h.position.y = 2.0 + Math.sin(this.melaRideClock * 3.8 + idx * 0.9) * 0.45;
      });
    }
    if (this.melaPirate) {
      this.melaPirate.swingPivot.rotation.z = Math.sin(this.melaRideClock * 1.45) * 0.78;
    }
    if (this.melaMaut) {
      this.melaMaut.bikePivot.rotation.y += dt * 3.6;
    }
    if (this.melaBalloons.length > 0) {
      this.melaBalloons.forEach((b) => {
        if (!b.active) {
          b.respawnTimer -= dt;
          if (b.respawnTimer <= 0) {
            b.active = true;
            b.mesh.visible = true;
            b.mesh.position.set(b.baseX, b.baseY, b.baseZ);
          }
          return;
        }
        b.phase += dt * b.speed;
        b.mesh.position.y = b.baseY + Math.sin(b.phase) * 1.35;
        b.mesh.rotation.y += dt * 0.5;
      });
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) window.setTimeout(poll, 5);
      else { if (sync) gl.deleteSync(sync); window.setTimeout(cb, 60); }
    };
    window.setTimeout(poll, 5);
  }

  private startLoop() {
    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.animFrameId = requestAnimationFrame(this.tick);
  }

  // -------------------------------------------------------------
  // Unexpected Mid-Level Journeys (7 Events Across Levels & Maps!)
  // -------------------------------------------------------------
  private updateUnexpectedJourneys(dt: number) {
    if (this.activeEventTimer > 0) {
      this.activeEventTimer -= dt;
      if (this.activeEventTimer <= 0) this.onEventBanner?.(null);
    }

    if (this.isDustStorm) {
      this.dustStormTimer -= dt;
      if (this.dustStormTimer <= 0) {
        this.isDustStorm = false;
        this.windVec.set(0, 0);
        this.onDustStorm?.(false);
      }
    }

    if (this.isSlipperyFlood) {
      this.floodTimer -= dt;
      if (this.floodTimer <= 0) this.isSlipperyFlood = false;
    }

    if (this.isZeroGravity) {
      this.zeroGravityTimer -= dt;
      if (this.zeroGravityTimer <= 0) {
        this.isZeroGravity = false;
        this.onToast?.('🌍 Gravity wapas normal ho gayi!');
      }
    }

    if (!this.isPlaying || this.isLevelCleared || this.isBeaten) return;

    if (!this.journeyTriggered) {
      this.journeyTimer -= dt;
      const halfGoal = Math.max(4, Math.floor(this.levelConfig.goalHits * 0.45));
      if (this.journeyTimer <= 0 || this.stats.levelHits >= halfGoal) {
        this.journeyTriggered = true;
        this.triggerLevelJourneyEvent();
      }
    }
  }

  private triggerLevelJourneyEvent() {
    if (this.currentLevel === 1) {
      if (this.mode === 'village') {
        this.isDustStorm = true;
        this.dustStormTimer = 9;
        this.windVec.set(7.5, 3.0);
        this.onDustStorm?.(true);
        this.onEventBanner?.('🌪️ DESI AANDHI! GAON STAMPEDE!');
        this.activeEventTimer = 7;
        this.onToast?.('🌪️ DESI AANDHI! Hawa ke jhokon se sambhal ke udo!', true);
        soundManager.playMemeDialogueById(Math.random() > 0.5 ? 36 : 76, { force: false, cooldownMs: 900 });
      } else {
        this.onEventBanner?.('🪁 PATANG AMBUSH! CHOWK ME GIRO!');
        this.activeEventTimer = 6;
        this.triggerRandomSurpriseCrash('🪁 PATANG AMBUSH! Manje ne busy chowk me gira diya!');
      }
    } else if (this.currentLevel === 2) {
      this.isDustStorm = true;
      this.dustStormTimer = 10;
      this.windVec.set(9.0, 4.0);
      this.onDustStorm?.(true);
      this.onEventBanner?.('🌪️ DESI AANDHI + MEGA MOB RUSH!');
      this.activeEventTimer = 8;
      this.onToast?.('🌪️ DESI AANDHI! Bheed pagal ho ke bhaag rahi hai!', true);
      soundManager.playCrowdCommotion();
      soundManager.playMemeDialogueById(Math.random() > 0.5 ? 62 : 36, { force: false, cooldownMs: 900 });
      this.npcs.forEach((n, i) => {
        if (i % 4 === 0) { n.isAngry = true; n.angryTimer = 14; }
      });
    } else if (this.currentLevel === 3) {
      if (this.mode === 'rainy') {
        this.isSlipperyFlood = true;
        this.floodTimer = 12;
        this.triggerLightningStrike();
        this.onMudSplatter?.();
        this.onEventBanner?.('⛈️ BIJLI KADKI + KICHAD FLOOD!');
        this.activeEventTimer = 8;
        this.onToast?.('🌧️ MUD FLOOD! Road pe fisalne lage ho!', true);
        soundManager.playMemeDialogueById(38, { force: false, cooldownMs: 900 });
      } else {
        this.isZeroGravity = true;
        this.zeroGravityTimer = 10;
        this.playerVel.y = 11;
        this.onEventBanner?.('🚀 ZERO GRAVITY! HAWA ME TAIRNE LAGE!');
        this.activeEventTimer = 9;
        this.onToast?.('🪐 ZERO GRAVITY (10s)! Unche ud ke chappal barsao!', false);
        soundManager.playMemeDialogueById(Math.random() > 0.5 ? 38 : 67, { force: false, cooldownMs: 900 });
      }
    } else if (this.currentLevel === 4) {
      this.blackoutTimer = 0.01;
      this.isDustStorm = false;
      this.onEventBanner?.('⚡ BIJLI GUL + MEGA MOB RUSH!');
      this.activeEventTimer = 9;
      this.npcs.forEach((n, i) => {
        if (i % 3 === 0) { n.isAngry = true; n.angryTimer = 16; }
      });
      if (this.mode !== 'night' && this.mode !== 'mela') {
        soundManager.playBlackoutSound();
        soundManager.playMemeDialogueById(Math.random() > 0.5 ? 75 : 37, { force: false, cooldownMs: 900 });
        this.onToast?.('⚡ BIJLI GUL + MEGA MOB RUSH! Sab bhadak gaye!', true);
      }
    } else {
      // Level 5: Cylinder Barsaat + Mega Finale!
      this.feverTimer = 10;
      this.onEventBanner?.('🛢️ CYLINDER BARSAAT FINALE!!');
      this.activeEventTimer = 9;
      this.onToast?.('🛢️ CYLINDER BARSAAT! Red LPG cylinders har taraf gir rahe hain!', true);
      soundManager.playMemeDialogueById(Math.random() > 0.5 ? 17 : 73, { force: false, cooldownMs: 900 });
      this.spawnCylinderBarsaat();
      this.spawnFireworkBurst();
      this.npcs.forEach((n, i) => {
        if (i % 2 === 0) { n.isAngry = true; n.angryTimer = 16; }
      });
    }
  }

  private spawnCylinderBarsaat() {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cx = Math.max(-MAP_BOUND + 12, Math.min(MAP_BOUND - 12, this.playerPos.x + Math.cos(a) * (12 + Math.random() * 10)));
      const cz = Math.max(-MAP_BOUND + 12, Math.min(MAP_BOUND - 12, this.playerPos.z + Math.sin(a) * (12 + Math.random() * 10)));
      const id = `lpg-rain-${Date.now()}-${i}`;
      const mesh = createLPGCylinder();
      mesh.position.set(cx, 0, cz);
      this.scene.add(mesh);
      this.lpgCylinders.push({ id, x: cx, y: 0, z: cz, exploded: false, respawnTimer: 0 });
      this.lpgMeshes.set(id, mesh);
      this.spawnSparks(cx, 2.2, cz, '#ef4444', 10);
    }
  }

  private updateObstaclesAndHazards(dt: number) {
    const bound = MAP_BOUND - 10;
    const tClock = performance.now() * 0.008;
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      if (!obs.mesh) continue;
      if (obs.kind === 'cloud' || obs.kind === 'bird') {
        obs.x += (obs.vx || 0) * dt;
        obs.z += (obs.vz || 0) * dt;
        if (obs.x > bound) obs.x = -bound;
        else if (obs.x < -bound) obs.x = bound;
        if (obs.z > bound) obs.z = -bound;
        else if (obs.z < -bound) obs.z = bound;

        const phase = obs.phase || 0;
        const bob = obs.kind === 'bird' ? Math.sin(tClock * 0.7 + phase) * 0.55 : Math.sin(tClock * 0.2 + phase) * 0.3;
        obs.y = (obs.baseY ?? obs.y) + bob;
        obs.minY = obs.y - (obs.kind === 'bird' ? 1.35 : 1.5);
        obs.maxY = obs.y + (obs.kind === 'bird' ? 1.35 : 1.5);
        obs.mesh.position.set(obs.x, obs.y, obs.z);

        if (obs.kind === 'bird') {
          const flap = Math.sin(tClock * 2.2 + phase) * 0.65;
          const wL = obs.mesh.getObjectByName('wingL');
          const wR = obs.mesh.getObjectByName('wingR');
          if (wL) wL.rotation.z = flap;
          if (wR) wR.rotation.z = -flap;
        }
      }
    }
  }

  private updateBlueZone(dt: number) {
    if (!this.isPlaying || this.isLevelCleared) return;

    const isFastZone = this.isDailyMode && this.dailyModifier.id === 'maha_kutai';
    const isEndgame = this.stats.matchTimeLeft <= 150;
    const dailyFactor = isFastZone ? 0.8 : 1.0;

    // 5-Minute PUBG Blue Zone:
    // Phases 1-2 (~first 2.5-3 min): Slow wait & gentle shrink so players roam freely
    // Phases 3-5 (~final 2.5-3 min / matchTimeLeft <= 150s): Fast intense closing!
    const phaseSpecs = [
      { wait: Math.round(42 * dailyFactor), shrink: Math.round(45 * dailyFactor), nextR: 108, dmg: 1.4 },
      { wait: Math.round(35 * dailyFactor), shrink: Math.round(42 * dailyFactor), nextR: 76, dmg: 2.4 },
      { wait: Math.round(14 * dailyFactor), shrink: Math.round(22 * dailyFactor), nextR: 46, dmg: 5.0 },
      { wait: Math.round(10 * dailyFactor), shrink: Math.round(18 * dailyFactor), nextR: 22, dmg: 8.5 },
      { wait: Math.round(8 * dailyFactor), shrink: Math.round(14 * dailyFactor), nextR: 10, dmg: 12.5 },
    ];
    const spec = phaseSpecs[Math.min(phaseSpecs.length - 1, this.blueZonePhase - 1)];

    // If match enters final half (< 2:30 left) while still in slow early zone, speed up transition!
    if (isEndgame && this.blueZonePhase <= 2 && !this.blueZoneShrinking && this.blueZoneTimer > 12) {
      this.blueZoneTimer = 10;
      this.onToast?.('⚡ AAKHRI MINUTES! BLUE ZONE AB FAST SHRINK HOGA!', true);
    }
    const zoneTickDt = isEndgame && this.blueZonePhase <= 2 && this.blueZoneShrinking ? dt * 2.1 : dt;

    if (!this.blueZoneShrinking) {
      this.blueZoneTimer -= zoneTickDt;
      if (this.blueZoneTimer <= 0) {
        this.blueZoneShrinking = true;
        this.blueStartX = this.blueCenterX;
        this.blueStartZ = this.blueCenterZ;
        this.blueStartRadius = this.blueRadius;
        this.blueShrinkTotal = spec.shrink;
        this.blueZoneTimer = spec.shrink;
        this.onToast?.(
          this.blueZonePhase >= 3
            ? `⚡ FAST BLUE ZONE PHASE ${this.blueZonePhase}! Jaldi Safe Circle mein udo!`
            : `🔵 BLUE ZONE PHASE ${this.blueZonePhase} DHEERE SHRINK HO RAHA HAI!`,
          this.blueZonePhase >= 3
        );
        soundManager.playMemeDialogueById(62, { force: false, cooldownMs: 1600 });
      }
    } else {
      this.blueZoneTimer -= zoneTickDt;
      const progress = Math.min(1, Math.max(0, 1 - this.blueZoneTimer / Math.max(0.1, this.blueShrinkTotal)));
      this.blueCenterX = THREE.MathUtils.lerp(this.blueStartX, this.safeCenterX, progress);
      this.blueCenterZ = THREE.MathUtils.lerp(this.blueStartZ, this.safeCenterZ, progress);
      this.blueRadius = THREE.MathUtils.lerp(this.blueStartRadius, this.safeRadius, progress);

      if (this.blueZoneTimer <= 0) {
        this.blueZoneShrinking = false;
        if (this.blueZonePhase < 5) {
          this.blueZonePhase++;
          const nextSpec = phaseSpecs[this.blueZonePhase - 1];
          this.blueZoneTimer = nextSpec.wait;
          const maxShift = Math.max(5, (this.blueRadius - nextSpec.nextR) * 0.6);
          const ang = Math.random() * Math.PI * 2;
          this.safeCenterX = Math.max(-62, Math.min(62, this.blueCenterX + Math.cos(ang) * maxShift * 0.55));
          this.safeCenterZ = Math.max(-62, Math.min(62, this.blueCenterZ + Math.sin(ang) * maxShift * 0.55));
          this.safeRadius = nextSpec.nextR;
        } else {
          this.blueZoneTimer = 99;
        }
      }
    }

    if (this.blueZoneWallMesh) {
      this.blueZoneWallMesh.position.set(this.blueCenterX, 29, this.blueCenterZ);
      this.blueZoneWallMesh.scale.set(Math.max(1, this.blueRadius), 1, Math.max(1, this.blueRadius));
    }
    if (this.blueZoneRingMesh) {
      this.blueZoneRingMesh.position.set(this.blueCenterX, 0.16, this.blueCenterZ);
      this.blueZoneRingMesh.scale.set(Math.max(1, this.blueRadius), Math.max(1, this.blueRadius), 1);
    }
    if (this.safeZoneRingMesh) {
      this.safeZoneRingMesh.position.set(this.safeCenterX, 0.19, this.safeCenterZ);
      this.safeZoneRingMesh.scale.set(Math.max(1, this.safeRadius), Math.max(1, this.safeRadius), 1);
    }

    const dist = Math.hypot(this.playerPos.x - this.blueCenterX, this.playerPos.z - this.blueCenterZ);
    const outside = dist > this.blueRadius;
    if (outside !== this.outsideBlueZone) {
      this.outsideBlueZone = outside;
      this.onBlueZoneChange?.(outside);
      if (outside) {
        this.onToast?.('⚡ BLUE ZONE KE BAHAR HO! White Safe Circle mein aao!', true);
      } else {
        this.onToast?.('✅ Safe Zone ke andar aa gaye!');
      }
    }

    this.stats.blueZonePhase = this.blueZonePhase;
    this.stats.blueZoneTimer = Math.max(0, Math.ceil(this.blueZoneTimer));
    this.stats.blueZoneShrinking = this.blueZoneShrinking;
    this.stats.outsideBlueZone = outside;

    if (outside) {
      const dmgRate = spec.dmg;
      this.playerHealth = Math.max(0, this.playerHealth - dmgRate * dt);
      this.blueZoneDamageAccum += dt;
      if (this.blueZoneDamageAccum >= 0.9) {
        this.blueZoneDamageAccum = 0;
        soundManager.playBlueZoneTick();
        this.addFloatingText(`🔵 -${Math.round(dmgRate)} ZONE`, this.playerPos.x, this.playerPos.y + 1.8, this.playerPos.z, '#38bdf8');
      }
      if (this.playerHealth <= 0) {
        this.triggerGameOver();
      }
    }
  }

  private updatePlayer(dt: number) {
    if (this.bombCooldown > 0) this.bombCooldown = Math.max(0, this.bombCooldown - dt);
    if (this.rapidFireCd > 0) this.rapidFireCd = Math.max(0, this.rapidFireCd - dt);
    if (this.megaTimer > 0) this.megaTimer = Math.max(0, this.megaTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.stormTimer > 0) this.stormTimer = Math.max(0, this.stormTimer - dt);
    if (this.rapidTimer > 0) this.rapidTimer = Math.max(0, this.rapidTimer - dt);
    if (this.feverTimer > 0) this.feverTimer = Math.max(0, this.feverTimer - dt);
    if (this.speedBoostTimer > 0) this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    if (this.obstacleHitCooldown > 0) this.obstacleHitCooldown = Math.max(0, this.obstacleHitCooldown - dt);
    if (this.spawnGraceTimer > 0) this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - dt);

    // Sync primary active power display for HUD
    if (this.stormTimer > 0) {
      this.activePowerLabel = '🔥 360° STORM';
      this.activePowerTime = Math.ceil(this.stormTimer);
    } else if (this.megaTimer > 0) {
      this.activePowerLabel = '⚡ MEGA CHAPPAL';
      this.activePowerTime = Math.ceil(this.megaTimer);
    } else if (this.rapidTimer > 0) {
      this.activePowerLabel = '🚀 RAPID FIRE';
      this.activePowerTime = Math.ceil(this.rapidTimer);
    } else if (this.shieldTimer > 0) {
      this.activePowerLabel = '🛡️ STEEL KAVACH';
      this.activePowerTime = Math.ceil(this.shieldTimer);
    } else {
      this.activePowerLabel = null;
      this.activePowerTime = 0;
    }

    // 360° Chappal Storm auto-barrage!
    if (this.stormTimer > 0 && this.isPlaying && !this.isBeaten && !this.isLevelCleared) {
      this.stormShootTimer -= dt;
      if (this.stormShootTimer <= 0) {
        this.stormShootTimer = 0.48;
        const baseRot = Date.now() * 0.004;
        for (let s = 0; s < 6; s++) {
          const ang = baseRot + (s / 6) * Math.PI * 2;
          _targetVec.set(
            this.playerPos.x + Math.cos(ang) * 20,
            0.4,
            this.playerPos.z + Math.sin(ang) * 20
          );
          this.launchProjectileToTarget('triple', _targetVec, 38, 55, 1.45, true);
        }
        soundManager.playThrow('triple');
      }
    }

    if (this.stats.comboTimer > 0) {
      this.stats.comboTimer -= dt;
      if (this.stats.comboTimer <= 0) {
        this.stats.combo = 0;
        this.stats.comboMultiplier = 1;
        this.onStatsChange?.(this.stats);
      }
    }

    if (this.isBeaten) {
      this.beatTimer += dt;
      this.mobShoutTimer -= dt;

      let closeAttackers = 0;
      this.npcs.forEach((n) => {
        if (n.isAngry && Math.hypot(n.x - this.playerPos.x, n.z - this.playerPos.z) < 8.5) closeAttackers++;
      });
      this.attackersCount = Math.max(1, closeAttackers);

      // Gentle crowd resistance decay while getting mob-beaten (more crowd = harder escape)
      const resistanceDecay = 1.8 + Math.min(4.5, this.attackersCount * 0.14);
      this.escapeMeter = Math.max(0, this.escapeMeter - dt * resistanceDecay);

      // Escalating Harder Kutai per Level (+4 extra on Maha Kutai Daily Modifier)
      const kutaiInterval = this.levelConfig.kutaiInterval;
      if (this.beatTimer >= kutaiInterval) {
        this.beatTimer = 0;
        const isDark = this.mode === 'night' || this.isBlackout;
        soundManager.playMobBeat(isDark);
        this.shakeIntensity = Math.max(this.shakeIntensity, isDark ? 0.36 : 0.22);

        const dailyExtra = this.isDailyMode && this.dailyModifier.id === 'maha_kutai' ? 4 : 0;
        const dmg = this.levelConfig.kutaiDmg + dailyExtra + (isDark ? 2 : 0);
        this.playerHealth = Math.max(0, this.playerHealth - dmg);
        this.spawnSparks(this.playerPos.x, this.playerPos.y + 0.6, this.playerPos.z, isDark ? '#ff0055' : '#ff6b35', 6);
        this.onMobState?.(true, this.escapeMeter, this.attackersCount);
        if (this.playerHealth <= 0) {
          this.triggerGameOver();
          return;
        }
      }

      if (this.mobShoutTimer <= 0) {
        this.mobShoutTimer = 2.1 + Math.random() * 1.4;
        soundManager.playMemeSound(Math.random() > 0.5 ? 'moye' : 'uthaLe', { cooldownMs: 1800 });
        const shoutPool = [74, 37, 61, 45];
        soundManager.playMemeDialogueById(shoutPool[Math.floor(Math.random() * shoutPool.length)], {
          force: false,
          cooldownMs: 1800,
        });
      }

      this.playerGroup.position.set(
        this.playerPos.x + (Math.random() - 0.5) * 0.4,
        this.playerPos.y + (Math.random() - 0.5) * 0.18,
        this.playerPos.z + (Math.random() - 0.5) * 0.4
      );
      this.playerGroup.rotation.z = Math.sin(Date.now() * 0.025) * 0.32;
      return;
    }

    if (this.isPlaying && !this.isLevelCleared && !this.isSurpriseTumbling) {
      this.surpriseCrashTimer -= dt;
      if (this.surpriseCrashTimer <= 0) {
        this.surpriseCrashTimer = 26 + Math.random() * 16;
        this.triggerRandomSurpriseCrash();
      }
    }
    let inputX = 0, inputZ = 0, hasInput = false;
    const joyDist = Math.hypot(this.touchMove.x, this.touchMove.y);
    if (joyDist > 0.02) {
      inputX = this.touchMove.x;
      inputZ = this.touchMove.y;
      hasInput = true;
    } else {
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) inputX -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) inputX += 1;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) inputZ -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) inputZ += 1;
      if (inputX !== 0 || inputZ !== 0) {
        const len = Math.hypot(inputX, inputZ);
        inputX /= len; inputZ /= len; hasInput = true;
      }
    }

    // Direct world-space joystick / WASD flight & 360° turning (like before!)
    const damping = this.isSlipperyFlood ? 1.9 : 5.6;
    const boostMult =
      (this.isBoosting ? 1.18 : 1.0) *
      (this.speedBoostTimer > 0 ? 1.25 : 1.0) *
      (this.rapidTimer > 0 ? 1.18 : 1.0);
    const maxSpd = this.playerSpeed * boostMult;

    if (hasInput && !this.isSurpriseTumbling) {
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, inputX * maxSpd + this.windVec.x, damping, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, inputZ * maxSpd + this.windVec.y, damping, dt);
      this.targetHeading = Math.atan2(-inputX, -inputZ);
      this.playerRot.z = THREE.MathUtils.damp(this.playerRot.z, -inputX * 0.28, 7, dt);
      this.playerRot.x = THREE.MathUtils.damp(this.playerRot.x, inputZ * 0.2, 7, dt);
    } else if (!this.isSurpriseTumbling) {
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, this.windVec.x * 0.55, damping * 0.85, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, this.windVec.y * 0.55, damping * 0.85, dt);
      this.playerRot.z = THREE.MathUtils.damp(this.playerRot.z, 0, 5.5, dt);
      this.playerRot.x = THREE.MathUtils.damp(this.playerRot.x, 0, 5.5, dt);
      this.idleHoverTime += dt * 3;
    }

    // Smooth shortest-angle turn toward joystick/WASD heading
    let yawDiff = this.targetHeading - this.playerRot.y;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.playerRot.y += yawDiff * Math.min(1, dt * 8.5);

    const isMoonGrav = this.isZeroGravity || (this.isDailyMode && this.dailyModifier.id === 'moon_gravity');
    const cruiseAlt = isMoonGrav ? 13.5 : 8.5;
    if (this.isSurpriseTumbling) {
      this.playerVel.y -= 28 * dt;
      this.playerVel.y = Math.max(-18, this.playerVel.y);
      this.playerRot.z += 13 * dt;
      this.playerRot.x += 7 * dt;
      this.spawnSparks(this.playerPos.x, this.playerPos.y, this.playerPos.z, '#ff4500', 2);
    } else if (this.isBoosting || this.keys['ShiftLeft']) {
      // Slower vertical lift physics
      this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, isMoonGrav ? 5.6 : 4.2, 2.2, dt);
    } else if (this.playerPos.y > cruiseAlt + 0.4) {
      this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, isMoonGrav ? -1.0 : -2.2, 2.2, dt);
    } else if (this.playerPos.y < cruiseAlt - 0.4) {
      this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, 2.6, 2.5, dt);
    } else {
      this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, 0, 5, dt);
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.y += this.playerVel.y * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // Obstacle Collisions: Trees (Ped), Houses (Ghar), Clouds (Badal), Flying Birds -> -40 HP!
    if (
      this.isPlaying &&
      !this.isLevelCleared &&
      !this.isSurpriseTumbling &&
      this.obstacleHitCooldown <= 0 &&
      this.spawnGraceTimer <= 0
    ) {
      for (let i = 0; i < this.obstacles.length; i++) {
        const obs = this.obstacles[i];
        if (this.playerPos.y < obs.minY - 0.6 || this.playerPos.y > obs.maxY + 0.6) continue;
        const dx = this.playerPos.x - obs.x;
        const dz = this.playerPos.z - obs.z;
        const dist = Math.hypot(dx, dz);
        if (dist < obs.radiusXZ + 1.15) {
          this.obstacleHitCooldown = 1.8;
          const nx = dist > 0.01 ? dx / dist : 1;
          const nz = dist > 0.01 ? dz / dist : 0;
          this.playerPos.x = obs.x + nx * (obs.radiusXZ + 2.2);
          this.playerPos.z = obs.z + nz * (obs.radiusXZ + 2.2);
          this.playerVel.x = nx * 15;
          this.playerVel.z = nz * 15;
          this.shakeIntensity = 0.55;

          if (this.shieldTimer > 0) {
            this.shieldTimer = 0;
            soundManager.playEscape();
            this.spawnSparks(this.playerPos.x, this.playerPos.y, this.playerPos.z, '#38bdf8', 20);
            this.onToast?.('🛡️ STEEL KAVACH NE TAKKAR SE BACHA LIYA!');
          } else {
            this.playerHealth = Math.max(0, this.playerHealth - 25);
            soundManager.playObstacleCrash();
            soundManager.playMemeSound('bonk', { cooldownMs: 900 });
            soundManager.playMemeDialogueById(Math.random() > 0.5 ? 5 : 66, { force: false, cooldownMs: 1100 });
            this.spawnSparks(this.playerPos.x, this.playerPos.y, this.playerPos.z, '#ff3b30', 22);
            const msg =
              obs.kind === 'tree'
                ? '🌳 PED SE TAKKAR! -25 HP! Samosa khao!'
                : obs.kind === 'house'
                ? '🏠 GHAR SE TAKKAR! -25 HP! Samosa khao!'
                : obs.kind === 'cloud'
                ? '☁️ BADAL SE TAKKAR! -25 HP! Samosa khao!'
                : '🦅 BIRD SE TAKKAR! -25 HP! Samosa khao!';
            this.addFloatingText('💥 -25 HP!', this.playerPos.x, this.playerPos.y + 1.8, this.playerPos.z, '#ff3b30');
            this.onToast?.(msg, true);
            this.onStatsChange?.({ ...this.stats });
            if (this.playerHealth <= 0) {
              this.triggerGameOver();
              return;
            }
          }
          break;
        }
      }
    }

    const playBound = MAP_BOUND - 4;
    if (Math.abs(this.playerPos.x) > playBound) {
      this.playerPos.x = Math.sign(this.playerPos.x) * playBound;
      this.playerVel.x *= -0.45;
    }
    if (Math.abs(this.playerPos.z) > playBound) {
      this.playerPos.z = Math.sign(this.playerPos.z) * playBound;
      this.playerVel.z *= -0.45;
    }

    if (this.playerPos.y <= 1.2) {
      this.playerPos.y = 1.0;
      this.playerVel.y = 0;
      if (this.isSurpriseTumbling) {
        this.isSurpriseTumbling = false;
        soundManager.playMudSplash();
        this.spawnSparks(this.playerPos.x, 1.2, this.playerPos.z, '#ff0055', 24);
        this.triggerMobBeatdown();
      } else if (this.mode === 'rainy') {
        soundManager.playMudSplash();
        this.onMudSplatter?.();
      }
    }
    if (this.playerPos.y > 36) { this.playerPos.y = 36; this.playerVel.y = 0; }

    const hoverOffset = !hasInput && !this.isSurpriseTumbling ? Math.sin(this.idleHoverTime) * 0.14 : 0;
    this.playerGroup.position.set(this.playerPos.x, this.playerPos.y + hoverOffset, this.playerPos.z);
    this.playerGroup.rotation.set(this.playerRot.x, this.playerRot.y, this.playerRot.z);

    let closestLandmark = '';
    let minDist = 28;
    this.landmarks.forEach((lm) => {
      const d = Math.hypot(this.playerPos.x - lm.x, this.playerPos.z - lm.z);
      if (d < minDist) { minDist = d; closestLandmark = lm.name; }
    });
    if (closestLandmark && closestLandmark !== this.currentZone) {
      this.currentZone = closestLandmark;
      this.onZoneChange?.(closestLandmark);
    }
  }

  public triggerRandomSurpriseCrash(customMsg?: string) {
    if (this.isBeaten || this.isSurpriseTumbling) return;
    this.isSurpriseTumbling = true;
    this.shakeIntensity = 0.4;
    soundManager.playSurpriseCrash();
    soundManager.playMemeSound('moye', { force: true });
    const crashPool = [5, 61, 37];
    soundManager.playMemeDialogueById(crashPool[Math.floor(Math.random() * crashPool.length)], { force: true });
    this.onToast?.(customMsg || '🚨 SURPRISE CRASH! Mere to L lag gaye!', true);
    this.addFloatingText('💀 MERE TO L LAG GAYE!', this.playerPos.x, this.playerPos.y + 1.5, this.playerPos.z, '#ff0055');
  }

  // -------------------------------------------------------------
  // Power-Ups & Golden Samosas (Collect by flying OR hitting with chappal!)
  // -------------------------------------------------------------
  private applyPowerEffect(type: PowerUpType, duration: number) {
    if (type === 'mega') {
      this.megaTimer = Math.max(this.megaTimer, duration || 8);
    } else if (type === 'shield') {
      this.shieldTimer = Math.max(this.shieldTimer, duration || 8);
    } else if (type === 'storm') {
      this.stormTimer = Math.max(this.stormTimer, duration || 7);
      this.stormShootTimer = 0.05;
    } else if (type === 'rapid') {
      this.rapidTimer = Math.max(this.rapidTimer, duration || 8);
      this.speedBoostTimer = Math.max(this.speedBoostTimer, duration || 8);
    } else if (type === 'heal') {
      this.playerHealth = Math.min(this.maxHealth, this.playerHealth + 35);
      this.megaTimer = Math.max(this.megaTimer, 5);
      this.awardScore(250);
      this.onStatsChange?.(this.stats);
    }
  }

  private activatePowerUp(pu: PowerUpEntity, mesh: THREE.Group) {
    pu.active = false;
    pu.respawnTimer = 15;
    mesh.visible = false;
    soundManager.playPowerUp();
    if (pu.type === 'mega' || pu.type === 'storm') {
      soundManager.playMemeSound('systummm', { cooldownMs: 1200 });
      soundManager.playMemeDialogueById(Math.random() > 0.45 ? 73 : 17, { force: false, cooldownMs: 1200 });
    } else if (pu.type === 'heal' || pu.type === 'shield') {
      soundManager.playMemeSound('mauj', { cooldownMs: 1400 });
      soundManager.playMemeDialogueById(Math.random() > 0.5 ? 71 : 9, { force: false, cooldownMs: 1200 });
    } else {
      soundManager.playMemeSound('mauj', { cooldownMs: 1400 });
      soundManager.playMemeDialogueById(Math.random() > 0.5 ? 67 : 17, { force: false, cooldownMs: 1200 });
    }
    this.spawnSparks(pu.x, pu.y, pu.z, pu.color, 18);
    this.addFloatingText(`${pu.icon} ${pu.label}`, pu.x, pu.y + 1.5, pu.z, pu.color);
    this.onToast?.(`${pu.icon} ${pu.label}`, false);
    this.applyPowerEffect(pu.type, pu.duration);
  }

  private updatePowerUpsAndSamosas(dt: number) {
    this.powerUps.forEach((pu) => {
      const mesh = this.powerUpMeshes.get(pu.id);
      if (!mesh) return;
      if (!pu.active) {
        pu.respawnTimer -= dt;
        if (pu.respawnTimer <= 0) { pu.active = true; mesh.visible = true; }
        return;
      }
      pu.bobOffset += dt * 3;
      mesh.position.y = pu.y + Math.sin(pu.bobOffset) * 0.45;
      mesh.rotation.y += dt * 2.5;
      if (Math.hypot(pu.x - this.playerPos.x, pu.z - this.playerPos.z) < 4.2 && Math.abs(mesh.position.y - this.playerPos.y) < 4.2) {
        this.activatePowerUp(pu, mesh);
      }
    });

    const safeSpot = () => {
      const bound = MAP_BOUND - 14;
      for (let attempt = 0; attempt < 8; attempt++) {
        const rx = (Math.random() * 2 - 1) * bound;
        const rz = (Math.random() * 2 - 1) * bound;
        if (Math.hypot(rx - this.playerPos.x, rz - this.playerPos.z) > 16) {
          return { x: rx, z: rz };
        }
      }
      return { x: (Math.random() * 2 - 1) * bound, z: (Math.random() * 2 - 1) * bound };
    };

    this.goldenSamosas.forEach((s) => {
      const mesh = this.samosaMeshes.get(s.id);
      if (!mesh) return;
      if (!s.active) {
        s.respawnTimer -= dt;
        if (s.respawnTimer <= 0) {
          const spot = safeSpot();
          s.x = spot.x;
          s.z = spot.z;
          s.y = 7.2 + Math.random() * 2.4;
          s.relocateTimer = 30;
          s.active = true;
          mesh.position.set(s.x, s.y, s.z);
          mesh.visible = true;
        }
        return;
      }

      // Relocate Samosa after 30 seconds at one spot so players hunt for it!
      s.relocateTimer -= dt;
      if (s.relocateTimer <= 0) {
        this.spawnSparks(s.x, s.y, s.z, '#fde047', 10);
        const spot = safeSpot();
        s.x = spot.x;
        s.z = spot.z;
        s.y = 7.2 + Math.random() * 2.4;
        s.relocateTimer = 30;
        mesh.position.set(s.x, s.y, s.z);
        this.spawnSparks(s.x, s.y, s.z, '#facc15', 10);
      }

      // Gentle magnetic physics pull when glider flies close
      const dx = this.playerPos.x - s.x;
      const dz = this.playerPos.z - s.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.1 && dist < 7.2 && Math.abs(this.playerPos.y - s.y) < 5.0) {
        const pull = (1 - dist / 7.2) * 11 * dt;
        s.x += (dx / dist) * pull;
        s.z += (dz / dist) * pull;
        mesh.position.x = s.x;
        mesh.position.z = s.z;
      }

      s.bobOffset += dt * 3.5;
      mesh.position.y = s.y + Math.sin(s.bobOffset) * 0.4;
      mesh.rotation.y += dt * 2.6;
      if (Math.hypot(s.x - this.playerPos.x, s.z - this.playerPos.z) < 4.5 && Math.abs(mesh.position.y - this.playerPos.y) < 4.3) {
        this.collectSamosa(s, mesh);
      }
    });

    this.lpgCylinders.forEach((c) => {
      if (c.exploded) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.exploded = false;
          const m = this.lpgMeshes.get(c.id);
          if (m) m.visible = true;
        }
      }
    });
  }

  private collectSamosa(s: GoldenSamosaEntity, mesh: THREE.Group) {
    s.active = false;
    s.respawnTimer = 10;
    s.relocateTimer = 30;
    mesh.visible = false;
    const pts = this.awardScore(300);
    this.playerHealth = Math.min(this.maxHealth, this.playerHealth + 35);
    soundManager.playPowerUp();
    soundManager.playMemeSound('mauj', { cooldownMs: 1400 });
    this.spawnSparks(s.x, s.y, s.z, '#fde047', 22);
    this.addFloatingText(`🥟 GOLDEN SAMOSA! +35 HP +${pts}`, s.x, s.y + 1.5, s.z, '#fde047');
    this.onToast?.(`🥟 GOLDEN SAMOSA CLAIMED! +35 HP & +${pts} Score!`, false);
    this.onStatsChange?.(this.stats);
  }

  // -------------------------------------------------------------
  // AI Update for ALL 220+ Crowd Humans + Autos/Bakras/Cows/Dogs
  // -------------------------------------------------------------
  private updateNPCs(dt: number) {
    const npcBound = MAP_BOUND - 5;

    // Fast O(N) spatial cell hashing for crowd separation physics (handles 500+ crowd at 60fps!)
    const cellMap = new Map<number, number[]>();
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const gx = Math.floor(n.x / 3.2);
      const gz = Math.floor(n.z / 3.2);
      const key = ((gx + 256) << 10) | (gz + 256);
      const bucket = cellMap.get(key);
      if (bucket) {
        if (bucket.length < 4) bucket.push(i);
      } else {
        cellMap.set(key, [i]);
      }
    }

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];

      if (npc.dialogueTimer > 0) {
        npc.dialogueTimer -= dt;
        if (npc.dialogueTimer <= 0) {
          npc.dialogue = '';
          npc.dialogueTimer = 0;
        }
      }

      if (npc.isAngry && !this.isBeaten) {
        const distToPlayer = Math.hypot(this.playerPos.x - npc.x, this.playerPos.z - npc.z);
        npc.angryTimer -= dt * (distToPlayer > 16 ? 2.6 : 1.1);
        if (npc.angryTimer <= 0) npc.isAngry = false;
      }

      if (this.isBeaten && npc.isAngry) {
        const slotAngle = npc.attackAngleOffset ?? i * 0.7;
        const r = npc.type === 'auto' ? 6.0 : 2.3 + (i % 4) * 0.75;
        const tx = this.playerPos.x + Math.cos(slotAngle) * r;
        const tz = this.playerPos.z + Math.sin(slotAngle) * r;
        const dx = tx - npc.x;
        const dz = tz - npc.z;
        const dist = Math.hypot(dx, dz);
        npc.targetRotY = Math.atan2(this.playerPos.x - npc.x, this.playerPos.z - npc.z);

        if (dist > 0.7) {
          const spd = npc.type === 'auto' ? 10 : npc.type === 'tommy' ? 13 : 11;
          npc.vx = (dx / dist) * spd;
          npc.vz = (dz / dist) * spd;
        } else {
          npc.vx *= 0.85;
          npc.vz *= 0.85;
          if ((npc.vy ?? 0) <= 0.1) npc.y = Math.abs(Math.sin(npc.walkCycle * 1.4)) * 0.52;
        }
      } else if (npc.isAngry) {
        const dx = this.playerPos.x - npc.x;
        const dz = this.playerPos.z - npc.z;
        const ang = Math.atan2(dx, dz);
        npc.targetRotY = ang;
        npc.vx += (Math.sin(ang) * (npc.speed * 1.9) - npc.vx) * 4.5 * dt;
        npc.vz += (Math.cos(ang) * (npc.speed * 1.9) - npc.vz) * 4.5 * dt;
      } else {
        if (Math.random() < 0.012) npc.targetRotY = Math.random() * Math.PI * 2;
        const moveSpd = npc.type === 'auto' ? npc.speed : npc.speed * 0.7;
        npc.vx += (Math.sin(npc.targetRotY) * moveSpd - npc.vx) * 2.5 * dt;
        npc.vz += (Math.cos(npc.targetRotY) * moveSpd - npc.vz) * 2.5 * dt;
      }

      // Vertical knockback hop physics with gravity
      if ((npc.vy ?? 0) !== 0 || npc.y > 0.01) {
        npc.vy = (npc.vy ?? 0) - 22 * dt;
        npc.y += npc.vy * dt;
        if (npc.y <= 0) {
          npc.y = 0;
          npc.vy = 0;
        }
      }

      // Crowd separation physics from local spatial cell
      const gx = Math.floor(npc.x / 3.2);
      const gz = Math.floor(npc.z / 3.2);
      const bucket = cellMap.get(((gx + 256) << 10) | (gz + 256));
      if (bucket && bucket.length > 1) {
        const minSep = npc.type === 'auto' ? 2.6 : 1.35;
        for (let b = 0; b < bucket.length; b++) {
          const j = bucket[b];
          if (j === i) continue;
          const other = this.npcs[j];
          const sdx = npc.x - other.x;
          const sdz = npc.z - other.z;
          const sdSq = sdx * sdx + sdz * sdz;
          if (sdSq > 0.001 && sdSq < minSep * minSep) {
            const sd = Math.sqrt(sdSq);
            const push = (minSep - sd) * 8 * dt;
            npc.x += (sdx / sd) * push;
            npc.z += (sdz / sd) * push;
          }
        }
      }

      // Smooth heading interpolation
      let diff = npc.targetRotY - npc.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      npc.rotY += diff * Math.min(1, dt * 6);

      npc.x += npc.vx * dt;
      npc.z += npc.vz * dt;
      if (Math.abs(npc.x) > npcBound) {
        npc.x = Math.sign(npc.x) * npcBound;
        npc.vx *= -0.6;
        npc.targetRotY += Math.PI;
      }
      if (Math.abs(npc.z) > npcBound) {
        npc.z = Math.sign(npc.z) * npcBound;
        npc.vz *= -0.6;
        npc.targetRotY += Math.PI;
      }

      npc.walkCycle += dt * (this.isBeaten && npc.isAngry ? 16 : npc.isAngry ? 10 : 5);

      // Update non-instanced special entity meshes (Auto, Bakra, Cow, Tommy)
      if (npc.instIndex === undefined) {
        const mesh = this.npcMeshes.get(npc.id);
        if (mesh) {
          mesh.position.set(npc.x, npc.y, npc.z);
          mesh.rotation.y = npc.rotY;
        }
      }
    }
  }

  // -------------------------------------------------------------
  // Projectiles, Hits, LPG Chain Explosions & Level Clear!
  // -------------------------------------------------------------
  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const mesh = this.projMeshes.get(p.id);

      p.life += dt;
      const gAccel = (this.isZeroGravity ? 3.4 : 9.8) * (p.type === 'rocket' ? 0.22 : 0.72);
      p.vy -= gAccel * dt;
      // Subtle aerodynamic drag + wind drift physics
      p.vx = p.vx * (1 - 0.1 * dt) + this.windVec.x * 0.15 * dt;
      p.vz = p.vz * (1 - 0.1 * dt) + this.windVec.y * 0.15 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rotY += p.spinSpeed * dt;
      p.rotX += p.spinSpeed * 0.6 * dt;

      if (mesh) {
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.set(p.rotX, p.rotY, p.rotZ);
      }

      // Check LPG Cylinder hit for massive chain explosion!
      let hitLpg = false;
      for (const cyl of this.lpgCylinders) {
        if (!cyl.exploded && Math.hypot(p.x - cyl.x, p.z - cyl.z) < 2.2 + p.radius && p.y < 3.2) {
          this.explodeLPG(cyl);
          hitLpg = true;
          break;
        }
      }

      // Check Golden Samosa hit
      let hitCollectible = false;
      for (const s of this.goldenSamosas) {
        if (s.active && Math.hypot(p.x - s.x, p.z - s.z) < 2.6 + p.radius && Math.abs(p.y - s.y) < 3.2) {
          const m = this.samosaMeshes.get(s.id);
          if (m) this.collectSamosa(s, m);
          hitCollectible = true;
        }
      }

      // Check Power-Up Beacon hit (chappal maarke bhi power-up uthao!)
      for (const pu of this.powerUps) {
        if (pu.active && Math.hypot(p.x - pu.x, p.z - pu.z) < 2.6 + p.radius && Math.abs(p.y - pu.y) < 3.4) {
          const m = this.powerUpMeshes.get(pu.id);
          if (m) this.activatePowerUp(pu, m);
          hitCollectible = true;
        }
      }

      // Check Floating Mela Balloon Pop!
      if (this.mode === 'mela' && this.melaBalloons.length > 0) {
        for (const b of this.melaBalloons) {
          if (!b.active) continue;
          const bx = b.mesh.position.x;
          const by = b.mesh.position.y;
          const bz = b.mesh.position.z;
          if (Math.hypot(p.x - bx, p.z - bz) < 2.1 + p.radius && Math.abs(p.y - by) < 2.4) {
            b.active = false;
            b.respawnTimer = 16;
            b.mesh.visible = false;
            hitCollectible = true;
            soundManager.playBalloonPop();
            const hex = `#${b.colorHex.toString(16).padStart(6, '0')}`;
            this.spawnSparks(bx, by, bz, hex, 14);
            this.spawnSparks(bx, by, bz, '#fde047', 8);
            this.stats.combo++;
            this.stats.comboTimer = 4.0;
            this.stats.comboMultiplier = Math.min(8, 1 + Math.floor(this.stats.combo / 2));
            const feverMult = this.feverTimer > 0 ? 2 : 1;
            const pts = this.awardScore(180 * this.stats.comboMultiplier * feverMult);
            this.addFloatingText(`🎈 POP! +${pts}`, bx, by + 1.4, bz, '#fde047');
            this.onToast?.(`🎈 GUBBARA PHOD DIYA! +${pts}`, false);
            this.onStatsChange?.({ ...this.stats });
          }
        }
      }

      let hasHit = hitLpg;
      if (!hasHit) {
        for (let k = 0; k < this.npcs.length; k++) {
          const npc = this.npcs[k];
          if (Math.hypot(p.x - npc.x, p.z - npc.z) < 1.9 + p.radius && Math.abs(p.y - (npc.y + 1.2)) < 2.6) {
            hasHit = true;
            this.handleNpcHit(npc, p);
            break;
          }
        }
      }

      // Ground bounce physics for Hawai / Triple chappals before coming to rest
      if (!hasHit && p.y <= 0.16 && p.type !== 'bomb' && p.type !== 'rocket' && (p.bounces ?? 0) < 1 && Math.abs(p.vy) > 2.2) {
        p.y = 0.2;
        p.vy = Math.abs(p.vy) * 0.44;
        p.vx *= 0.65;
        p.vz *= 0.65;
        p.bounces = (p.bounces ?? 0) + 1;
        this.spawnSparks(p.x, 0.2, p.z, '#ffd166', 4);
        continue;
      }

      if (hasHit || p.y <= 0.1 || p.life >= p.maxLife) {
        if (p.throwId !== undefined) {
          const tracker = this.throwTrackers.get(p.throwId);
          if (tracker) {
            if (hasHit || hitCollectible) tracker.anyHit = true;
            tracker.remaining--;
            if (tracker.remaining <= 0) {
              this.throwTrackers.delete(p.throwId);
              if (
                !tracker.anyHit &&
                !tracker.isBomb &&
                !tracker.isAutoStorm &&
                this.isPlaying &&
                !this.isLevelCleared
              ) {
                this.stats.wastedChappals++;
                const missDlg = soundManager.playMissSystemDialogue(true);
                if (missDlg) {
                  const cleanMiss = sanitizeDialogueText(missDlg.text);
                  if (cleanMiss) {
                    this.addFloatingText(`😂 ${cleanMiss}`, p.x, 2.0, p.z, '#38bdf8');
                    this.onToast?.(`😂 ${cleanMiss}`, false);
                  }
                }
                if (this.stats.wastedChappals > 10) {
                  this.playerHealth = Math.max(0, this.playerHealth - 5);
                  soundManager.playMobBeat(false);
                  this.addFloatingText('🩴 WASTE! -5 HP', p.x, 2.5, p.z, '#ff3b30');
                  this.onToast?.(
                    `🩴 CHAPPAL WASTE (${this.stats.wastedChappals}/10+): -5 HP!`,
                    true
                  );
                  if (this.playerHealth <= 0) {
                    if (mesh) { this.scene.remove(mesh); this.projMeshes.delete(p.id); }
                    this.projectiles.splice(i, 1);
                    this.triggerGameOver();
                    return;
                  }
                } else if (this.stats.wastedChappals >= 7) {
                  this.onToast?.(
                    `⚠️ Sambhal ke! ${this.stats.wastedChappals}/10 Chappal waste (10 ke baad -5 HP!)`,
                    true
                  );
                }
                this.onStatsChange?.({ ...this.stats });
              }
            }
          }
        }

        if (p.type === 'bomb') {
          this.explodeBomb(p.x, p.y, p.z);
        } else if (!hitLpg) {
          this.spawnSparks(p.x, Math.max(0.2, p.y), p.z, p.type === 'rocket' ? '#f97316' : '#60a5fa', 6);
        }
        if (mesh) { this.scene.remove(mesh); this.projMeshes.delete(p.id); }
        this.projectiles.splice(i, 1);
      }
    }
  }

  private explodeLPG(cyl: LPGCylinderEntity) {
    cyl.exploded = true;
    cyl.respawnTimer = 25;
    const mesh = this.lpgMeshes.get(cyl.id);
    if (mesh) mesh.visible = false;

    soundManager.playBomb();
    soundManager.playMemeSound('gajab', { force: true });
    soundManager.playMemeDialogueById(66, { force: true });
    this.shakeIntensity = 0.78;
    this.spawnSparks(cyl.x, 1.5, cyl.z, '#ef4444', 32);
    this.spawnSparks(cyl.x, 1.5, cyl.z, '#fde047', 24);
    this.addFloatingText('💥 LPG BLAST!!', cyl.x, 3.6, cyl.z, '#ff3b30');
    this.onToast?.('💥 RED LPG CYLINDER BLAST! SAB UDD GAYE!', true);

    let blasted = 0;
    this.npcs.forEach((npc) => {
      const d = Math.hypot(npc.x - cyl.x, npc.z - cyl.z);
      if (d < 22) {
        blasted++;
        npc.isAngry = true;
        npc.angryTimer = 16;
        const f = (22 - d) * 1.4;
        npc.vx += ((npc.x - cyl.x) / (d + 0.1)) * f;
        npc.vz += ((npc.z - cyl.z) / (d + 0.1)) * f;
      }
    });
    if (blasted > 0) {
      const hitGain = Math.min(8, Math.max(2, Math.ceil(blasted / 2)));
      this.awardScore(blasted * 90);
      this.stats.levelHits += hitGain;
      this.stats.hits += hitGain;
      this.checkLevelGoal();
      this.onStatsChange?.(this.stats);
    }
  }

  private handleNpcHit(npc: NPCEntity, p: ChappalProjectile) {
    npc.hp -= p.damage;
    npc.isAngry = true;
    npc.angryTimer = 6.5;

    // Immediately switch to the new meme sound (previous NPC keeps its red flashing message!)
    const memeDlg = soundManager.playHitMemeDialogue(npc.gender, true);
    const visualDlg =
      memeDlg ??
      (() => {
        const hitPool = MEME_DIALOGUES.filter(
          (m) => m.enabled !== false && Boolean(m.audioUrl) && (m.role === 'hit' || m.role === 'both')
        );
        return hitPool.length > 0 ? hitPool[Math.floor(Math.random() * hitPool.length)] : null;
      })();
    const cleanHitText = visualDlg ? sanitizeDialogueText(visualDlg.text) : '';
    if (visualDlg && cleanHitText) {
      npc.dialogue = cleanHitText;
      npc.dialogueId = visualDlg.id;
      npc.dialogueTimer = 2.8;
    }

    this.stats.hits++;
    this.stats.levelHits++;
    this.stats.combo++;
    this.stats.comboTimer = 4.0;
    this.stats.comboMultiplier = Math.min(8, 1 + Math.floor(this.stats.combo / 2));

    const feverMult = this.feverTimer > 0 ? 2 : 1;
    const earned = this.awardScore(npc.scoreValue * this.stats.comboMultiplier * feverMult);

    soundManager.playHit(this.stats.combo);
    this.shakeIntensity = Math.max(this.shakeIntensity, npc.isVip ? 0.35 : 0.14);

    if (npc.type === 'auto') {
      soundManager.playHorn();
      this.onToast?.('📯 AUTO HORN BAJA DIYA!', false);
    } else if (npc.type === 'bakra') {
      this.onToast?.(`🐐 BAKRA UCHAL GAYA! +${earned}`, false);
    } else if (npc.isVip) {
      this.spawnSparks(npc.x, npc.y + 1.8, npc.z, '#fde047', 20);
      this.onToast?.(`👑 VIP HIT! ${cleanHitText} (+${earned})`, false);
      soundManager.playMemeSound('mauj', { force: true });
    }

    this.addFloatingText(
      this.stats.combo > 1 ? `💥 x${this.stats.comboMultiplier} +${earned}` : `+${earned}`,
      npc.x, npc.y + 2.4, npc.z, npc.isVip ? '#fde047' : '#ffd166'
    );

    const mass = npc.type === 'auto' ? 3.2 : npc.type === 'cow' ? 2.4 : 1.0;
    npc.vx += (p.vx * 0.28) / mass;
    npc.vz += (p.vz * 0.28) / mass;
    npc.vy = Math.max(npc.vy ?? 0, (p.type === 'rocket' || this.megaTimer > 0 ? 7.2 : 4.2) / Math.sqrt(mass));
    this.onStatsChange?.(this.stats);
    this.checkLevelGoal();
  }

  private checkLevelGoal() {
    if (this.isLevelCleared || !this.isPlaying) return;
    if (this.stats.levelHits >= this.levelConfig.goalHits) {
      this.isLevelCleared = true;
      this.isBeaten = false;
      this.onMobState?.(false, 0, 0);
      soundManager.playEscape();
      soundManager.playFireworkPop();
      soundManager.playMemeSound('systummm', { force: true });
      const clearPool = [68, 72, 9];
      soundManager.playMemeDialogueById(clearPool[Math.floor(Math.random() * clearPool.length)], { force: true });
      this.spawnFireworkBurst();
      this.onLevelClear?.(this.levelConfig, { ...this.stats });
    }
  }

  private explodeBomb(x: number, y: number, z: number) {
    soundManager.playBomb();
    this.shakeIntensity = 0.65;
    this.spawnSparks(x, y + 0.5, z, '#ff0055', 28);
    this.spawnSparks(x, y + 0.5, z, '#ffd166', 22);
    this.addFloatingText('💣 MASALA BLAST!', x, y + 3, z, '#ff3b30');

    let hitCount = 0;
    this.npcs.forEach((npc) => {
      const d = Math.hypot(npc.x - x, npc.z - z);
      if (d < 18) {
        hitCount++;
        npc.isAngry = true;
        npc.angryTimer = 16;
        const f = (18 - d) * 1.8;
        npc.vx += ((npc.x - x) / (d + 0.1)) * f;
        npc.vz += ((npc.z - z) / (d + 0.1)) * f;
        this.awardScore(75 * (this.feverTimer > 0 ? 2 : 1));
      }
    });
    if (hitCount > 0) {
      const hitGain = Math.min(6, Math.max(1, Math.ceil(hitCount / 2)));
      this.stats.levelHits += hitGain;
      this.stats.hits += hitGain;
      soundManager.playMemeSound('gajab', { force: true });
      soundManager.playMemeDialogueById(Math.random() > 0.5 ? 66 : 39, { force: false, cooldownMs: 1000 });
      this.checkLevelGoal();
    }
    this.onStatsChange?.(this.stats);
  }

  // -------------------------------------------------------------
  // Weather, Thunder, Short Circuit & Maha Mela Fireworks
  // -------------------------------------------------------------
  private triggerLightningStrike() {
    soundManager.playThunder();
    this.onLightning?.();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
    const orig = this.dirLight.intensity;
    this.dirLight.intensity = 3.8;
    window.setTimeout(() => {
      if (!this.isDestroyed && this.mode === 'rainy') this.dirLight.intensity = orig;
    }, 160);
  }

  private spawnFireworkBurst() {
    const colors = ['#facc15', '#fb7185', '#38bdf8', '#4ade80', '#e879f9', '#fb923c'];
    const fx = this.playerPos.x + (Math.random() - 0.5) * 65;
    const fz = this.playerPos.z + (Math.random() - 0.5) * 65;
    const fy = 18 + Math.random() * 14;
    soundManager.playFireworkPop();
    this.spawnSparks(fx, fy, fz, colors[Math.floor(Math.random() * colors.length)], 24);
    this.spawnSparks(fx, fy, fz, '#ffffff', 10);
  }

  private setStreetLampsLit(lit: boolean) {
    this.streetLampBulbs.forEach((mat) => {
      mat.color.setHex(lit ? 0xfef08a : 0x475569);
      mat.emissive.setHex(lit ? 0xfbbf24 : 0x000000);
      mat.emissiveIntensity = lit ? 2.4 : 0;
    });
  }

  private updateWeatherAndFireworks(dt: number) {
    if (this.mode === 'rainy') {
      if (this.rainParticles) {
        const arr = this.rainParticles.geometry.attributes.position.array as Float32Array;
        for (let i = 0; i < arr.length / 3; i++) {
          arr[i * 3 + 1] -= 42 * dt;
          if (arr[i * 3 + 1] < 0) {
            arr[i * 3 + 1] = 44;
            arr[i * 3] = this.playerPos.x + (Math.random() - 0.5) * 160;
            arr[i * 3 + 2] = this.playerPos.z + (Math.random() - 0.5) * 160;
          }
        }
        this.rainParticles.geometry.attributes.position.needsUpdate = true;
      }
      if (this.isPlaying) {
        this.lightningTimer += dt;
        if (this.lightningTimer > 5.5 + Math.random() * 4.5) {
          this.lightningTimer = 0;
          this.triggerLightningStrike();
        }
      }
    }

    if ((this.mode === 'night' || this.mode === 'mela') && this.isPlaying) {
      if (!this.isBlackout) {
        this.blackoutTimer -= dt;
        if (this.blackoutTimer <= 0) {
          this.isBlackout = true;
          this.blackoutDuration = this.mode === 'mela' ? 4.5 : 8.5;
          this.blackoutSparkTimer = 0;
          this.shakeIntensity = 0.4;
          soundManager.playBlackoutSound();
          const blackoutPool = [41, 75, 38];
          soundManager.playMemeDialogueById(blackoutPool[Math.floor(Math.random() * blackoutPool.length)], {
            force: false,
            cooldownMs: 1000,
          });
          if (this.dirLight) this.dirLight.intensity = 0.06;
          if (this.hemiLight) this.hemiLight.intensity = 0.08;
          this.setStreetLampsLit(false);
          this.transformerPositions.forEach((tp) => {
            this.spawnSparks(tp.x, tp.y, tp.z, '#38bdf8', 20);
            this.spawnSparks(tp.x, tp.y, tp.z, '#fef08a', 14);
          });
          this.onBlackout?.(true);
          this.onToast?.('⚡ SHORT CIRCUIT! BIJLI GUL HO GAYI! 🌑', true);
        }
      } else {
        this.blackoutSparkTimer -= dt;
        if (this.blackoutSparkTimer <= 0 && this.transformerPositions.length > 0) {
          this.blackoutSparkTimer = 1.6;
          const tp = this.transformerPositions[Math.floor(Math.random() * this.transformerPositions.length)];
          this.spawnSparks(tp.x, tp.y, tp.z, '#60a5fa', 10);
        }
        this.blackoutDuration -= dt;
        if (this.blackoutDuration <= 0) {
          this.isBlackout = false;
          this.blackoutTimer = this.mode === 'mela' ? 16 : 22;
          if (this.dirLight) this.dirLight.intensity = this.mode === 'mela' ? 1.15 : 0.58;
          if (this.hemiLight) this.hemiLight.intensity = this.mode === 'mela' ? 0.72 : 0.52;
          this.setStreetLampsLit(true);
          this.onBlackout?.(false);
          soundManager.playPowerRestored();
          this.onToast?.('💡 BIJLI WAPAS AA GAYI!');
        }
      }
    }

    if (this.mode === 'mela' && this.isPlaying) {
      this.fireworkTimer -= dt;
      if (this.fireworkTimer <= 0) {
        this.fireworkTimer = 1.9 + Math.random() * 1.4;
        this.spawnFireworkBurst();
      }
    }
  }

  private updateCamera(dt: number) {
    this.playerGroup.getWorldDirection(_forward);
    _forward.negate();
    if (this.cameraMode === 'top') {
      _vecA.set(this.playerPos.x, this.playerPos.y + 42, this.playerPos.z + 0.1);
      this.camera.position.lerp(_vecA, 8 * dt);
      this.camera.lookAt(this.playerPos.x, this.playerPos.y, this.playerPos.z);
    } else if (this.cameraMode === 'chappal') {
      _vecA.set(this.playerPos.x + _forward.x * 0.4, this.playerPos.y + 0.4, this.playerPos.z + _forward.z * 0.4);
      this.camera.position.lerp(_vecA, 14 * dt);
      _vecB.set(this.playerPos.x + _forward.x * 25, this.playerPos.y - 2, this.playerPos.z + _forward.z * 25);
      this.camera.lookAt(_vecB);
    } else {
      const backDist = this.isBeaten ? 10.5 : 14.5;
      const height = this.isBeaten ? 6.0 : 9.2;
      _vecA.set(this.playerPos.x - _forward.x * backDist, this.playerPos.y + height, this.playerPos.z - _forward.z * backDist);
      this.camera.position.lerp(_vecA, 6.5 * dt);
      _vecB.set(this.playerPos.x + _forward.x * 5.5, this.playerPos.y + 0.4, this.playerPos.z + _forward.z * 5.5);
      this.camera.lookAt(_vecB);
    }

    if (this.shakeIntensity > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 1.0;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.2);
    }
  }

  public spawnSparks(x: number, y: number, z: number, color: string, count: number = 8) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.particleMeshPool.length) break;
      this.particles.push({
        x, y, z,
        vx: (Math.random() - 0.5) * 14,
        vy: Math.random() * 9 + 2,
        vz: (Math.random() - 0.5) * 14,
        color,
        size: Math.random() * 0.25 + 0.14,
        life: 0, maxLife: Math.random() * 0.5 + 0.25,
        gravity: 16,
      });
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) { this.particles.splice(i, 1); continue; }
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
    }

    for (let i = 0; i < this.particleMeshPool.length; i++) {
      const mesh = this.particleMeshPool[i];
      const pt = this.particles[i];
      if (!pt) mesh.visible = false;
      else {
        mesh.visible = true;
        mesh.position.set(pt.x, pt.y, pt.z);
        const s = pt.size * 4 * (1 - pt.life / pt.maxLife);
        mesh.scale.set(s, s, s);
        (mesh.material as THREE.MeshBasicMaterial).color.set(pt.color);
      }
    }
  }

  public addFloatingText(text: string, x: number, y: number, z: number, color: string = '#ffd166') {
    this.floatingTexts.push({ id: this.floatingIdCounter++, text, x, y, z, color, life: 0, maxLife: 1.3 });
  }

  private updateFloatingTexts(dt: number) {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += dt;
      ft.y += 2.0 * dt;
      if (ft.life >= ft.maxLife) this.floatingTexts.splice(i, 1);
    }
  }

  public flyToLandmark(landmarkId: string) {
    const lm = this.landmarks.find((l) => l.id === landmarkId);
    if (!lm) return;
    this.playerPos.set(lm.x, 8.5, lm.z + 10);
    this.playerRot.y = Math.atan2(-lm.x, -lm.z);
    this.targetHeading = this.playerRot.y;
    this.onToast?.(`Udd ke pahunch gaye: ${lm.name}!`);
  }

  public loadMapLevel(
    mapId: GameMode,
    levelNumber: number = 1,
    startPlaying: boolean = true,
    preserveMatch: boolean = false,
    dailyModeOverride?: boolean
  ) {
    const clampedLevel = Math.max(1, Math.min(5, levelNumber));
    this.currentMap = mapId;
    this.currentLevel = clampedLevel;
    this.levelConfig = getLevelConfig(mapId, clampedLevel);
    this.mode = this.levelConfig.mode;

    if (dailyModeOverride !== undefined) {
      this.isDailyMode = dailyModeOverride;
    }
    this.dailyModifier = getDailyModifier();

    // Reset PUBG Blue Zone & steering only on fresh 5-minute match (keep shrinking across levels!)
    if (!preserveMatch) {
      this.targetHeading = 0;
      const isFastZone = this.isDailyMode && this.dailyModifier.id === 'maha_kutai';
      this.blueCenterX = 0;
      this.blueCenterZ = 0;
      this.blueRadius = 148;
      const safeOffsetAng = Math.random() * Math.PI * 2;
      this.safeCenterX = Math.cos(safeOffsetAng) * 18;
      this.safeCenterZ = Math.sin(safeOffsetAng) * 18;
      this.safeRadius = 108;
      this.blueZonePhase = 1;
      this.blueZoneTimer = isFastZone ? 34 : 42;
      this.blueZoneShrinking = false;
      this.outsideBlueZone = false;
      this.blueZoneDamageAccum = 0;
    }

    this.isBlackout = false;
    this.isDustStorm = false;
    this.isSlipperyFlood = false;
    this.isZeroGravity = this.isDailyMode && this.dailyModifier.id === 'moon_gravity';
    this.windVec.set(0, 0);
    if (this.isDailyMode && this.dailyModifier.id === 'aandhi_toofan') {
      this.windVec.set(5.5, 2.2);
    }
    this.isSurpriseTumbling = false;
    this.isBeaten = false;
    this.isLevelCleared = false;
    this.journeyTriggered = false;
    this.journeyTimer = this.mode === 'night' ? 9 : 11;
    this.blackoutTimer =
      this.isDailyMode && this.dailyModifier.id === 'andhera_ninja'
        ? 6
        : this.mode === 'mela'
        ? 12
        : 11;
    this.surpriseCrashTimer = 28;
    this.obstacleHitCooldown = 0;
    this.spawnGraceTimer = 2.0;
    this.throwTrackers.clear();
    this.isPlaying = startPlaying;

    while (this.scene.children.length > 0) this.scene.remove(this.scene.children[0]);
    this.projectiles = [];
    this.projMeshes.clear();
    this.melaBalloons = [];
    this.particles = [];
    this.floatingTexts = [];

    this.playerHealth = 100;
    this.escapeMeter = 0;
    this.attackersCount = 0;
    this.megaTimer = 0;
    this.shieldTimer = 0;
    this.stormTimer = 0;
    this.rapidTimer = 0;
    this.speedBoostTimer = this.isDailyMode && this.dailyModifier.id === 'mirchi_turbo' ? 10 : 0;
    this.feverTimer = 0;
    this.activePowerLabel = null;
    this.activePowerTime = 0;

    if (!preserveMatch) {
      this.stats.score = 0;
      this.stats.hits = 0;
      this.stats.mobEscapes = 0;
      this.stats.crashes = 0;
      this.stats.matchTimeLeft = 300;
      this.stats.wastedChappals = 0;
    }

    this.stats.mapId = this.currentMap;
    this.stats.level = this.currentLevel;
    this.stats.levelHits = 0;
    this.stats.levelGoal = this.levelConfig.goalHits;
    this.stats.kutaiDmg = this.levelConfig.kutaiDmg + (this.isDailyMode && this.dailyModifier.id === 'maha_kutai' ? 4 : 0);
    this.stats.crowdCount = this.levelConfig.crowdCount;
    this.stats.combo = 0;
    this.stats.comboMultiplier = 1;
    this.stats.isDailyMode = this.isDailyMode;
    this.stats.dailyModifierTitle = this.isDailyMode ? `${this.dailyModifier.emoji} ${this.dailyModifier.title}` : undefined;
    this.stats.dailyMultiplier = this.isDailyMode ? this.dailyModifier.scoreMultiplier : 1;
    this.stats.blueZonePhase = this.blueZonePhase;
    this.stats.blueZoneTimer = this.blueZoneTimer;
    this.stats.blueZoneShrinking = false;
    this.stats.outsideBlueZone = false;

    this.rebuildWorld(startPlaying);

    if (startPlaying) {
      this.applyPowerEffect(this.levelConfig.unlockedPower, 6);
      if (!preserveMatch) {
        soundManager.playMemeDialogueById(69, { force: true });
      }
    }

    this.onBlackout?.(false);
    this.onDustStorm?.(false);
    this.onBlueZoneChange?.(false);
    this.onMobState?.(false, 0, 0);
    this.onEventBanner?.(null);
    this.onStatsChange?.({ ...this.stats });
    this.onToast?.(
      this.isDailyMode
        ? `${this.dailyModifier.emoji} DAILY ${this.dailyModifier.scoreMultiplier}x: ${this.levelConfig.badgeText} · Blue Zone Active!`
        : `${this.levelConfig.badgeText} — Goal: ${this.levelConfig.goalHits} · Blue Zone Active!`
    );
  }

  public loadLevel(levelNumber: number, startPlaying: boolean = true) {
    this.loadMapLevel(this.currentMap, levelNumber, startPlaying, levelNumber > 1);
  }

  public setMode(newMode: GameMode) {
    this.loadMapLevel(newMode, 1, this.isPlaying, false);
  }

  public resetGame() {
    soundManager.unlock();
    this.loadMapLevel(this.currentMap, 1, true, false);
  }

  public stopToMenu() {
    this.isPlaying = false;
    this.isBeaten = false;
    this.isLevelCleared = false;
    this.isSurpriseTumbling = false;
    this.playerHealth = this.maxHealth;
    this.escapeMeter = 0;
    this.attackersCount = 0;
    this.keys = {};
    this.touchMove = { x: 0, y: 0 };
    this.isBoosting = false;
    this.shakeIntensity = 0;
    this.outsideBlueZone = false;
    this.blueZoneDamageAccum = 0;
    soundManager.stopAmbience();
    soundManager.stopAllVoices();
    this.onMobState?.(false, 0, 0);
    this.onBlackout?.(false);
    this.onDustStorm?.(false);
    this.onBlueZoneChange?.(false);
    this.onEventBanner?.(null);
  }

  private triggerTimeUp() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.isBeaten = false;
    soundManager.stopAmbience();
    soundManager.stopAllVoices();
    soundManager.playDhol(true);
    soundManager.playMemeSound('mauj', { force: true });
    soundManager.playMemeDialogueById(68, { force: true });
    this.onTimeUp?.({ ...this.stats });
  }

  private triggerGameOver() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.isBeaten = false;
    this.stats.crashes++;
    soundManager.stopAmbience();
    soundManager.stopAllVoices();
    soundManager.playMemeSound('paisa', { force: true });
    const overPool = [5, 12, 37];
    soundManager.playMemeDialogueById(overPool[Math.floor(Math.random() * overPool.length)], { force: true });
    this.onGameOver?.({ ...this.stats });
  }

  private setupResize() {
    window.addEventListener('resize', () => {
      if (this.isDestroyed) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  public destroy() {
    this.isDestroyed = true;
    soundManager.stopAmbience();
    cancelAnimationFrame(this.animFrameId);
    this.renderer.dispose();
  }
}
